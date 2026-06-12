#!/usr/bin/env tsx
/**
 * bilde-pipeline.ts — branded bilde-pipeline (WEB-T52, spec/06 §M5b).
 *
 * Genererer, for hver kjøpbar vare med bilde, fra ÉN kilde (core):
 *   1. tre varianter (stor/medium/thumbnail) med innbrent, smakfullt
 *      brand-/proveny-stempel («Kortreist · gård, sted» + proveny-% +
 *      REDDET-pill for klasse E) komponert med «Illustrasjonsfoto»-merket
 *      (T28-disclaimeren) når kilden er Pexels-seed — SANN attribusjon:
 *      illustrasjonsfoto presenteres aldri som ekte gårdsfoto;
 *   2. innebygd EXIF + XMP (IPTC Core-felter) i hver fil;
 *   3. C2PA content credentials (creator=Kortreist, kilde-URL, produsent,
 *      parti_id, lisens) signert per fil. DEMO-KLASSIFISERING: signeres med
 *      c2pa-node sitt test-sertifikat (IKKE produksjons-PKI) med mindre
 *      KORTREIST_C2PA_CERT/KORTREIST_C2PA_KEY peker på ekte sert/nøkkel;
 *      klassifiseringen ligger som FAKTUM i selve assertions/sidecar/feed;
 *   4. sidecar-dokumenter {parti_id}.json + {parti_id}.md (tekst-speilet
 *      proveny + sann, sitat-vennlig attribusjonssetning);
 *   5. index.json med FAKTISKE dimensjoner/bytes per variant — leses av
 *      apps/json (feed-bildeblokk + /bilde-levering).
 *
 * ORIGINALER RØRES ALDRI: kildebilder leses med HTTP GET fra produkt.
 * bilde_url (delt Storage-bucket) og skrives aldri tilbake; all output går
 * til cache-katalogen (default apps/json/.bilder, gitignored). Kjøres ved
 * seed/opplasting — apps/json genererer ALDRI per forespørsel (§M5b).
 *
 * Idempotent cache: et parti hoppes over når index-posten har samme
 * kilde-sha256 og alle filer finnes (overstyr med --force).
 *
 * Kjøring (monorepo-rot, lokal stack oppe):
 *   pnpm exec tsx scripts/bilde-pipeline.ts [--force]
 * Nøkler: NEXT_PUBLIC_SUPABASE_URL/-ANON_KEY i env, ellers hentes de
 * runtime fra `supabase status` (aldri logget, aldri skrevet til fil).
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import {
	createC2pa,
	createTestSigner,
	ManifestBuilder,
	type Signer,
	SigningAlgorithm,
} from "c2pa-node";
import sharp from "sharp";
import {
	BILDE_VARIANTER,
	type BildeIndeks,
	type BildeIndeksPost,
	type BildeVariantInfo,
	bildeFilnavn,
	c2paManifestDefinisjon,
	eksifIfd0,
	sidecarFilnavn,
	stedTekst,
	stempelSvg,
	tilSidecarJson,
	tilSidecarMd,
	xmpPakke,
} from "../packages/core/agent/bilde";
import {
	type BildeMeta,
	type FlatVarePost,
	hentAgentKatalog,
} from "../packages/core/agent/lesing";
import type { Database } from "../packages/core/db.types";

const ROT = path.resolve(__dirname, "..");
const UT_KATALOG =
	process.env.KORTREIST_BILDE_DIR || path.join(ROT, "apps", "json", ".bilder");
const FORCE = process.argv.includes("--force");

const JPEG_KVALITET: Record<string, number> = {
	stor: 82,
	medium: 80,
	thumbnail: 78,
};

function sha256(buf: Buffer): string {
	return createHash("sha256").update(buf).digest("hex");
}

// ------------------------------------------------------------------
// Lokal stack-nøkler (samme mønster som verify-WEB-T48 — aldri logget).
// ------------------------------------------------------------------
function hentStackNokler(): { url: string; anon: string } {
	const envUrl =
		process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
	const envAnon =
		process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
	if (envUrl && envAnon) return { url: envUrl, anon: envAnon };

	const r = spawnSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		timeout: 60_000,
	});
	const start = (r.stdout || "").indexOf("{");
	const slutt = (r.stdout || "").lastIndexOf("}");
	if (r.status !== 0 || start === -1 || slutt <= start) {
		throw new Error(
			"Fant ikke Supabase-nøkler: sett NEXT_PUBLIC_SUPABASE_URL/-ANON_KEY eller start lokal stack (pnpm exec supabase start).",
		);
	}
	const status = JSON.parse(r.stdout.slice(start, slutt + 1)) as {
		API_URL?: string;
		ANON_KEY?: string;
		PUBLISHABLE_KEY?: string;
	};
	const url = status.API_URL;
	const anon = status.ANON_KEY || status.PUBLISHABLE_KEY;
	if (!url || !anon)
		throw new Error("supabase status ga ikke API_URL/ANON_KEY.");
	return { url, anon };
}

// ------------------------------------------------------------------
// Signer: ekte sert via env, ellers c2pa-node test-signer (DEMO).
// ------------------------------------------------------------------
async function lagSigner(): Promise<{ signer: Signer; demo: boolean }> {
	const certSti = process.env.KORTREIST_C2PA_CERT;
	const keySti = process.env.KORTREIST_C2PA_KEY;
	if (certSti && keySti) {
		const [certificate, privateKey] = await Promise.all([
			readFile(certSti),
			readFile(keySti),
		]);
		return {
			signer: {
				type: "local",
				certificate,
				privateKey,
				algorithm: SigningAlgorithm.ES256,
			},
			demo: false,
		};
	}
	return { signer: await createTestSigner(), demo: true };
}

// ------------------------------------------------------------------
// Kilde-henting (HTTP GET — originalen røres aldri), cachet per URL.
// ------------------------------------------------------------------
const kildeCache = new Map<string, Promise<Buffer>>();

function hentKilde(url: string): Promise<Buffer> {
	let p = kildeCache.get(url);
	if (!p) {
		p = (async () => {
			const res = await fetch(url);
			if (!res.ok) throw new Error(`kildebilde ${url} → HTTP ${res.status}`);
			return Buffer.from(await res.arrayBuffer());
		})();
		kildeCache.set(url, p);
	}
	return p;
}

async function skrivAtomisk(sti: string, innhold: Buffer | string) {
	const tmp = `${sti}.tmp-${process.pid}`;
	await writeFile(tmp, innhold);
	await rename(tmp, sti);
}

// ------------------------------------------------------------------
// Én vare → varianter + metadata + sidecars.
// ------------------------------------------------------------------
type C2paInstans = ReturnType<typeof createC2pa>;

async function genererForVare(
	post: FlatVarePost,
	meta: BildeMeta,
	c2pa: C2paInstans,
	eksisterende: BildeIndeksPost | undefined,
): Promise<{ indeks: BildeIndeksPost; hoppetOver: boolean }> {
	if (!post.bilde_url) throw new Error("kalles kun for varer med bilde_url");
	const kilde = await hentKilde(post.bilde_url);
	const kildeHash = sha256(kilde);

	// Cache-treff: samme kilde + alle filer finnes → hopp over (idempotens).
	if (
		!FORCE &&
		eksisterende &&
		eksisterende.kilde_sha256 === kildeHash &&
		eksisterende.kilde_url === post.bilde_url &&
		eksisterende.varianter.length === BILDE_VARIANTER.length &&
		eksisterende.varianter.every((v) =>
			existsSync(path.join(UT_KATALOG, v.filnavn)),
		) &&
		existsSync(path.join(UT_KATALOG, sidecarFilnavn(post.parti_id, "json"))) &&
		existsSync(path.join(UT_KATALOG, sidecarFilnavn(post.parti_id, "md")))
	) {
		return { indeks: eksisterende, hoppetOver: true };
	}

	const eksif = eksifIfd0(post, meta);
	const xmp = xmpPakke(post, meta);
	const varianter: BildeVariantInfo[] = [];

	for (const variant of BILDE_VARIANTER) {
		// 1) nedskaler (aldri oppskaler) — orientering bakes inn først.
		const { data: nedskalert, info } = await sharp(kilde)
			.rotate()
			.resize({ width: variant.maksBredde, withoutEnlargement: true })
			.toBuffer({ resolveWithObject: true });

		// 2) komponer stempel (theme-farger; sann Illustrasjonsfoto-merking).
		const svg = stempelSvg({
			bredde: info.width,
			hoyde: info.height,
			produsent: post.produsent_navn,
			sted: stedTekst(post),
			provenyProsent: post.proveny_prosent,
			reddet: post.reddet,
			illustrasjonsfoto: post.illustrasjonsfoto,
			fotoKilde: meta.kilde ?? null,
		});

		// 3) EXIF + XMP innebygd; jpeg-komprimert per variant.
		const stemplet = await sharp(nedskalert)
			.composite([{ input: Buffer.from(svg) }])
			.withExifMerge({ IFD0: eksif })
			.withXmp(xmp)
			.jpeg({ quality: JPEG_KVALITET[variant.navn] ?? 80, mozjpeg: true })
			.toBuffer();

		// 4) C2PA content credentials per fil.
		const filnavn = bildeFilnavn(post.parti_id, variant.navn);
		const def = c2paManifestDefinisjon(post, meta, filnavn);
		const manifest = new ManifestBuilder(
			{
				claim_generator: "Kortreist-bilde-pipeline/0.1.0",
				format: "image/jpeg",
				title: def.tittel,
				assertions: def.assertions,
			},
			{ vendor: "kortreist" },
		);
		const { signedAsset } = await c2pa.sign({
			asset: { buffer: stemplet, mimeType: "image/jpeg" },
			manifest,
		});

		await skrivAtomisk(path.join(UT_KATALOG, filnavn), signedAsset.buffer);
		varianter.push({
			navn: variant.navn,
			filnavn,
			bredde: info.width,
			hoyde: info.height,
			bytes: signedAsset.buffer.length,
		});
	}

	const indeks: BildeIndeksPost = {
		parti_id: post.parti_id,
		kilde_url: post.bilde_url,
		kilde_sha256: kildeHash,
		generert: new Date().toISOString(),
		illustrasjonsfoto: post.illustrasjonsfoto,
		varianter,
	};

	// 5) sidecar-paret — samme fakta-kilde (core) som fil-metadataen.
	const sidecar = tilSidecarJson(post, meta, indeks);
	await skrivAtomisk(
		path.join(UT_KATALOG, sidecarFilnavn(post.parti_id, "json")),
		`${JSON.stringify(sidecar, null, 2)}\n`,
	);
	await skrivAtomisk(
		path.join(UT_KATALOG, sidecarFilnavn(post.parti_id, "md")),
		tilSidecarMd(sidecar),
	);

	return { indeks, hoppetOver: false };
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const { url, anon } = hentStackNokler();
	const sb = createClient<Database>(url, anon, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});

	const katalog = await hentAgentKatalog(sb);
	if ("feil" in katalog) throw new Error(katalog.melding);

	const medBilde = katalog.varer.filter((v) => v.bilde_url);
	console.log(
		`[bilde-pipeline] ${katalog.antall} varer i katalogen, ${medBilde.length} med bilde. Output: ${UT_KATALOG}`,
	);
	console.log(
		"[bilde-pipeline] originaler røres aldri (HTTP-lesing av produkt.bilde_url; all output til cache-katalogen).",
	);

	const { signer, demo } = await lagSigner();
	console.log(
		demo
			? "[bilde-pipeline] C2PA-signering: DEMO-/testsertifikat (c2pa-node) — IKKE produksjons-PKI. Klassifiseringen følger med som faktum i assertions/sidecar/feed."
			: "[bilde-pipeline] C2PA-signering: sertifikat fra KORTREIST_C2PA_CERT/KORTREIST_C2PA_KEY.",
	);
	// c2pa-node-thumbnail slås av: variantene ER leveringsstørrelsene.
	const c2pa = createC2pa({ signer, thumbnail: false });

	await mkdir(UT_KATALOG, { recursive: true });

	// Eksisterende indeks (idempotent cache over kjøringer).
	const indeksSti = path.join(UT_KATALOG, "index.json");
	let gammel: BildeIndeks | null = null;
	try {
		gammel = JSON.parse(await readFile(indeksSti, "utf8")) as BildeIndeks;
		if (gammel?.versjon !== 1) gammel = null;
	} catch {
		gammel = null;
	}

	const poster: Record<string, BildeIndeksPost> = {};
	let generert = 0;
	let hoppet = 0;
	let feilet = 0;

	const KONKURRANSE = 4;
	for (let i = 0; i < medBilde.length; i += KONKURRANSE) {
		const gruppe = medBilde.slice(i, i + KONKURRANSE);
		const resultater = await Promise.allSettled(
			gruppe.map((post) =>
				genererForVare(
					post,
					katalog.bilde_meta.get(post.produkt_id) ?? {},
					c2pa,
					gammel?.poster[post.parti_id],
				),
			),
		);
		resultater.forEach((res, j) => {
			const post = gruppe[j];
			if (res.status === "fulfilled") {
				poster[post.parti_id] = res.value.indeks;
				if (res.value.hoppetOver) hoppet++;
				else {
					generert++;
					console.log(
						`[bilde-pipeline] ✓ ${post.tittel} (${post.parti_id.slice(0, 8)}…) — ${res.value.indeks.varianter.map((v) => `${v.navn} ${v.bredde}×${v.hoyde}`).join(", ")}`,
					);
				}
			} else {
				feilet++;
				console.error(
					`[bilde-pipeline] ✗ ${post.tittel} (${post.parti_id.slice(0, 8)}…): ${res.reason}`,
				);
			}
		});
	}

	const indeks: BildeIndeks = {
		versjon: 1,
		generert: new Date().toISOString(),
		poster,
	};
	await skrivAtomisk(indeksSti, `${JSON.stringify(indeks, null, 2)}\n`);

	console.log(
		`[bilde-pipeline] ferdig: ${generert} generert, ${hoppet} cache-treff, ${feilet} feilet — indeks: ${Object.keys(poster).length} partier.`,
	);
	if (feilet > 0) process.exit(1);
}

hoved().catch((e) => {
	console.error(`[bilde-pipeline] uventet feil: ${e?.stack || e}`);
	process.exit(1);
});
