#!/usr/bin/env node
/**
 * verify-WEB-T28.js — selv-verifisering for WEB-T28 (seed-bilder inn:
 * illustrasjonsfoto + attribusjon). Alt kjører mot LOKAL Supabase-stack
 * (byggespec §11) — aldri hosted. Nøkler hentes runtime fra `supabase status`
 * og skrives ALDRI til logg/fil; DB-URL hentes KUN fra env LOKAL_DB_URL eller
 * gitignored .env.local (fail-fast hvis mangler, verdien logges aldri).
 *
 * Krav (ordre WEB-T28 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  delt supabase/seed.sql (kanon §18.5 — én seed-kilde app+web):
 *       HVER produkt-insert har ikke-tom bilde_url mot delt Storage-bucket
 *       «seed», URL-en peker på EKSISTERENDE fil under supabase/seed-bilder/,
 *       og bildet er KATEGORIMATCHET: URL-ens kategorisegment == insertens
 *       kategori-kolonne (dokumentert per kategori i loggen).
 *  (s2) STATISK  seed-storage-mekanisme + attribusjon på plass: config.toml
 *       [storage.buckets.seed] med objects_path=./seed-bilder; katalogen
 *       løses (symlink → apps/mobil/assets/seed) med ATTRIBUSJON.md og
 *       _metadata.jsonl; hvert produktfoto har metadata-oppføring med
 *       fotograf/fotograf_url/lisens (Pexels — KUN lokale metadata, ingen
 *       nett-oppslag); web-attribusjon apps/web/public/bilder/seed/
 *       ATTRIBUSJON.md finnes; KrBilde.tsx bærer illustrasjonsmerket.
 *  (r1) RUNTIME  live-DB er i seed-tilstand for bildefeltet: per produkt-id
 *       fra seed.sql har DB identisk, ikke-tom bilde_url, og DB-kategori ==
 *       URL-ens kategorisegment (kategorimatch per produkt mot LIVE data).
 *  (r2) RUNTIME  delt Storage-bucket serverer HVER av de 130 bilde_url-ene
 *       (HTTP 200 + image/*-innholdstype) + ATTRIBUSJON.md i bucketen → 200.
 *  (r3) RUNTIME  katalog (/butikk, rå curl UTEN JS, alle paginerte sider):
 *       HVERT varekort rendrer <img> (ikke SVG-fallback) der src løses til
 *       produktets EKSAKTE bilde_url, alt-tekst sier «(illustrasjonsfoto)»,
 *       og «Illustrasjonsfoto»-merket står i kortets DOM. Alle seed-produkter
 *       med pakket parti (anon-RLS-settet) er dekket.
 *  (r4) RUNTIME  ALLE produktsider (/vare/<parti> for hvert pakket parti i
 *       anon-settet — full dekning, ikke smoke): samme img/alt/merke-krav,
 *       ingen SVG-fallback, og HVER sides optimizer-URL (<img src>) svarer
 *       200 med image/*-innholdstype (bildet serveres reelt, ikke brutt).
 *  (r5) RUNTIME  attribusjon tilgjengelig via web-appen: GET
 *       /bilder/seed/ATTRIBUSJON.md → 200 med Pexels-/fotografinnhold og
 *       «ikke ekte produktfoto»-formuleringen.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T28.js
 * (Gjenbruk av kjørende server: sett VERIFY_WEB_URL=http://127.0.0.1:PORT for
 *  å hoppe over build+start — default bygger og starter selv.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const SEED_SQL = path.join(ROT, "supabase", "seed.sql");
const SEED_BILDER = path.join(ROT, "supabase", "seed-bilder");
const BUCKET_PREFIKS = "/storage/v1/object/public/seed/";
const FALLBACK_SIGNATUR = 'viewBox="0 0 400 300"'; // KrBilde SVG-plassholder

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	const status = ok ? "PASS" : "FAIL";
	resultater.push({ klasse, ok, navn, detalj });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
}

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: opts.cwd || ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0", ...(opts.env || {}) },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 10 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------
// curl — rå HTTP uten JS-kjøring (samme mønster som verify-WEB-T05).
// ------------------------------------------------------------------
function curl(url) {
	const r = spawnSync(
		"curl",
		[
			"-s",
			"-S",
			"--max-time",
			"30",
			"-w",
			"\n__HTTP_STATUS__:%{http_code}",
			url,
		],
		{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
	);
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0 && m && m[1] === "200",
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
		feil: r.stderr || "",
	};
}

// ------------------------------------------------------------------
// LOKAL_DB_URL — KUN env eller gitignored .env.local. Aldri logget/hardkodet.
// ------------------------------------------------------------------
function hentLokalDbUrl() {
	if (process.env.LOKAL_DB_URL) return process.env.LOKAL_DB_URL;
	const envFil = path.join(ROT, ".env.local");
	if (fs.existsSync(envFil)) {
		for (const linje of fs.readFileSync(envFil, "utf8").split("\n")) {
			const m = linje.match(/^LOKAL_DB_URL=(.+)$/);
			if (m) return m[1].trim();
		}
	}
	return null;
}

function hentSupabaseStatus() {
	const r = spawnSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		timeout: 60 * 1000,
	});
	if (r.status !== 0 || !r.stdout) return null;
	const start = r.stdout.indexOf("{");
	const slutt = r.stdout.lastIndexOf("}");
	if (start === -1 || slutt <= start) return null;
	try {
		return JSON.parse(r.stdout.slice(start, slutt + 1));
	} catch {
		return null;
	}
}

// ------------------------------------------------------------------
// seed.sql-parser: (produkt-id, navn, kategori, bilde_url) per insert.
// SQL-strenger escaper apostrof som '' — fanges av [^']*(?:''[^']*)*.
// ------------------------------------------------------------------
function lesSeedProdukter() {
	const sql = fs.readFileSync(SEED_SQL, "utf8");
	const inserts = sql.split("insert into public.produkt").slice(1);
	const produkter = [];
	const re =
		/values\s*\(\s*'([0-9a-f-]{36})',\s*'[0-9a-f-]{36}',\s*'([^']*(?:''[^']*)*)',\s*'([a-z_]+)'/;
	for (const blokk of inserts) {
		const m = blokk.match(re);
		const url = blokk.match(
			/'(https?:\/\/[^']*\/storage\/v1\/object\/public\/seed\/[^']+)'/,
		);
		produkter.push({
			id: m ? m[1] : null,
			navn: m ? m[2].replace(/''/g, "'") : null,
			kategori: m ? m[3] : null,
			bilde_url: url ? url[1] : "",
		});
	}
	return produkter;
}

function kategoriSegment(bildeUrl) {
	const i = bildeUrl.indexOf(BUCKET_PREFIKS);
	if (i === -1) return null;
	return bildeUrl.slice(i + BUCKET_PREFIKS.length).split("/")[0] || null;
}

function relativFil(bildeUrl) {
	const i = bildeUrl.indexOf(BUCKET_PREFIKS);
	if (i === -1) return null;
	return bildeUrl.slice(i + BUCKET_PREFIKS.length);
}

// ------------------------------------------------------------------
// HTML-hjelpere (samme avgrensning som verify-WEB-T05: </article>-kutt,
// React-SSR-kommentarer normaliseres bort, &amp; → &).
// ------------------------------------------------------------------
function lesVarekort(html) {
	return html
		.split("<article")
		.slice(1)
		.map((a) => a.split("</article>")[0].replace(/<!--[\s\S]*?-->/g, ""));
}

function finnRelNext(html) {
	const anker = html.match(/<a\b[^>]*\brel="next"[^>]*>/);
	if (!anker) return null;
	const href = anker[0].match(/href="([^"]+)"/);
	return href ? href[1].replace(/&amp;/g, "&") : null;
}

/** Første <img>-tagg i en HTML-bit → { src, alt, opploest } der opploest er
 *  kilde-URL-en etter ev. /_next/image?url=…-utpakking. */
function lesImg(htmlBit) {
	const tag = htmlBit.match(/<img\b[^>]*>/);
	if (!tag) return null;
	const attr = (navn) => {
		const m = tag[0].match(new RegExp(`\\b${navn}="([^"]*)"`));
		return m ? m[1].replace(/&amp;/g, "&") : "";
	};
	const src = attr("src");
	let opploest = src;
	if (src.startsWith("/_next/image")) {
		const u = src.match(/[?&]url=([^&]+)/);
		if (u) opploest = decodeURIComponent(u[1]);
	}
	return { src, alt: attr("alt"), opploest };
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4700) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4610–4700"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

/** HEAD (fallback GET) mot storage — returnerer { status, contentType }. */
async function probe(url) {
	for (const metode of ["HEAD", "GET"]) {
		try {
			const res = await fetch(url, {
				method: metode,
				signal: AbortSignal.timeout(10000),
			});
			if (metode === "HEAD" && !res.ok) continue; // enkelte servere avviser HEAD
			return {
				status: res.status,
				contentType: res.headers.get("content-type") || "",
			};
		} catch {
			// prøv neste metode / rapporter 0 til slutt
		}
	}
	return { status: 0, contentType: "" };
}

async function medGrense(oppgaver, grense) {
	const ut = [];
	let i = 0;
	async function arbeider() {
		while (i < oppgaver.length) {
			const min = i++;
			ut[min] = await oppgaver[min]();
		}
	}
	await Promise.all(
		Array.from({ length: Math.min(grense, oppgaver.length) }, arbeider),
	);
	return ut;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = {
		s1: true,
		s2: true,
		r1: true,
		r2: true,
		r3: true,
		r4: true,
		r5: true,
	};
	let webProsess = null;

	// ---------- (s1) STATISK: seed.sql → ikke-tom bilde_url → fil + kategorimatch ----------
	const seedProdukter = lesSeedProdukter();
	const s1Feil = [];
	const perKategori = {};
	for (const p of seedProdukter) {
		if (!p.id || !p.kategori) {
			s1Feil.push("produkt-insert lot seg ikke parse (id/kategori)");
			continue;
		}
		if (!p.bilde_url) {
			s1Feil.push(
				`«${p.navn}» (${p.id.slice(0, 8)}…): bilde_url mangler/tom i seed.sql`,
			);
			continue;
		}
		const seg = kategoriSegment(p.bilde_url);
		const rel = relativFil(p.bilde_url);
		const fil = rel && path.join(SEED_BILDER, rel);
		const k =
			perKategori[p.kategori] ||
			(perKategori[p.kategori] = { ok: 0, totalt: 0 });
		k.totalt++;
		if (seg !== p.kategori) {
			s1Feil.push(
				`«${p.navn}»: URL-kategori «${seg}» != produktkategori «${p.kategori}»`,
			);
		} else if (!fil || !fs.existsSync(fil)) {
			s1Feil.push(
				`«${p.navn}»: filen ${rel} finnes ikke under supabase/seed-bilder/`,
			);
		} else {
			k.ok++;
		}
	}
	const kategoriOppsummering = Object.keys(perKategori)
		.sort()
		.map((k) => `${k} ${perKategori[k].ok}/${perKategori[k].totalt}`)
		.join(", ");
	if (seedProdukter.length === 0)
		s1Feil.push("fant ingen produkt-inserts i seed.sql");
	logg(
		"STATISK",
		s1Feil.length === 0,
		"(s1) seed.sql: ikke-tom bilde_url → eksisterende fil, kategorimatchet",
		s1Feil.length
			? `${s1Feil.length} avvik; første 5: ${s1Feil.slice(0, 5).join(" | ")}`
			: `${seedProdukter.length} produkter; kategorimatch per kategori: ${kategoriOppsummering}`,
	);
	if (s1Feil.length) krav.s1 = false;

	// ---------- (s2) STATISK: seed-storage-mekanisme + attribusjon ----------
	const s2Feil = [];
	const configToml = fs.readFileSync(
		path.join(ROT, "supabase", "config.toml"),
		"utf8",
	);
	if (!/\[storage\.buckets\.seed\]/.test(configToml))
		s2Feil.push("config.toml mangler [storage.buckets.seed]");
	if (!/objects_path\s*=\s*"\.\/seed-bilder"/.test(configToml))
		s2Feil.push("config.toml mangler objects_path=./seed-bilder");
	let bilderIKatalog = [];
	try {
		// fs.realpath løser symlinken supabase/seed-bilder → apps/mobil/assets/seed
		const reell = fs.realpathSync(SEED_BILDER);
		bilderIKatalog = fs
			.readdirSync(reell, { recursive: true })
			.filter((f) => /\.(jpe?g|png|webp)$/i.test(String(f)));
		if (bilderIKatalog.length === 0)
			s2Feil.push("ingen bildefiler i seed-bilder/");
	} catch (e) {
		s2Feil.push(`seed-bilder/ løses ikke: ${e.message}`);
	}
	for (const fil of ["ATTRIBUSJON.md", "_metadata.jsonl"]) {
		if (!fs.existsSync(path.join(SEED_BILDER, fil)))
			s2Feil.push(`${fil} mangler i seed-bilder/ (bucket-innhold)`);
	}
	// Hvert produktfoto skal ha attribusjonsmetadata (fotograf + lisens) —
	// KUN fra lokale metadata (_metadata.jsonl), ingen nett-oppslag.
	const metaPerBasenavn = {};
	try {
		for (const linje of fs
			.readFileSync(path.join(SEED_BILDER, "_metadata.jsonl"), "utf8")
			.split("\n")
			.filter(Boolean)) {
			const o = JSON.parse(linje);
			metaPerBasenavn[path.basename(o.fil || "")] = o;
		}
		for (const p of seedProdukter) {
			const rel = p.bilde_url && relativFil(p.bilde_url);
			if (!rel) continue;
			const meta = metaPerBasenavn[path.basename(rel)];
			if (!meta || !meta.fotograf || !meta.fotograf_url || !meta.lisens)
				s2Feil.push(`metadata (fotograf/lisens) mangler for ${rel}`);
		}
	} catch (e) {
		s2Feil.push(`_metadata.jsonl leses ikke: ${e.message}`);
	}
	const webAttribusjon = path.join(
		ROT,
		"apps",
		"web",
		"public",
		"bilder",
		"seed",
		"ATTRIBUSJON.md",
	);
	if (!fs.existsSync(webAttribusjon)) {
		s2Feil.push("apps/web/public/bilder/seed/ATTRIBUSJON.md mangler");
	} else {
		const innhold = fs.readFileSync(webAttribusjon, "utf8");
		if (!/Pexels/.test(innhold) || !/## Fotografer/.test(innhold))
			s2Feil.push("web-ATTRIBUSJON.md mangler Pexels-/fotografinnhold");
	}
	const krBilde = fs.readFileSync(
		path.join(ROT, "apps", "web", "src", "components", "KrBilde.tsx"),
		"utf8",
	);
	if (!/Illustrasjonsfoto/.test(krBilde))
		s2Feil.push("KrBilde.tsx mangler «Illustrasjonsfoto»-merket");
	if (!krBilde.includes(BUCKET_PREFIKS))
		s2Feil.push("KrBilde.tsx detekterer ikke seed-bucket-stien");
	logg(
		"STATISK",
		s2Feil.length === 0,
		"(s2) seed-storage-mekanisme + attribusjon + KrBilde-merke",
		s2Feil.length
			? `${s2Feil.length} avvik; første 5: ${s2Feil.slice(0, 5).join(" | ")}`
			: `config.toml-bucket ok; ${bilderIKatalog.length} bildefiler; metadata med fotograf/lisens for alle ${seedProdukter.length} produktfoto; web-ATTRIBUSJON.md på plass`,
	);
	if (s2Feil.length) krav.s2 = false;

	// ---------- (r1) RUNTIME: live-DB == seed.sql (bilde_url + kategorimatch) ----------
	const dbUrl = hentLokalDbUrl();
	if (!dbUrl) {
		console.error(
			"[RUNTIME] FAIL LOKAL_DB_URL mangler (sett env eller .env.local) — avbryter. Verdien logges aldri.",
		);
		process.exit(1);
	}
	try {
		const { Client } = require("pg");
		const klient = new Client({ connectionString: dbUrl });
		await klient.connect();
		try {
			const r = await klient.query(
				"select id, navn, kategori, coalesce(bilde_url,'') as bilde_url from public.produkt",
			);
			const dbPerId = new Map(r.rows.map((rad) => [rad.id, rad]));
			const r1Feil = [];
			let identiske = 0;
			for (const p of seedProdukter) {
				const rad = dbPerId.get(p.id);
				if (!rad) {
					r1Feil.push(
						`«${p.navn}»: seed-produktet finnes ikke i DB (reseed: supabase db reset)`,
					);
					continue;
				}
				if (!rad.bilde_url) {
					r1Feil.push(`«${p.navn}»: bilde_url tom i DB`);
				} else if (rad.bilde_url !== p.bilde_url) {
					r1Feil.push(
						`«${p.navn}»: DB-bilde_url avviker fra seed.sql (reseed nødvendig)`,
					);
				} else if (kategoriSegment(rad.bilde_url) !== rad.kategori) {
					r1Feil.push(
						`«${p.navn}»: DB-kategori «${rad.kategori}» != URL-kategori «${kategoriSegment(rad.bilde_url)}»`,
					);
				} else {
					identiske++;
				}
			}
			logg(
				"RUNTIME",
				r1Feil.length === 0,
				"(r1) live-DB i seed-tilstand: bilde_url identisk med seed.sql + kategorimatch",
				r1Feil.length
					? `${r1Feil.length} avvik; første 5: ${r1Feil.slice(0, 5).join(" | ")}`
					: `${identiske}/${seedProdukter.length} produkter med identisk, kategorimatchet bilde_url i live DB (${dbPerId.size} produkter totalt i DB)`,
			);
			if (r1Feil.length) krav.r1 = false;
		} finally {
			await klient.end();
		}
	} catch (e) {
		logg("RUNTIME", false, "(r1) DB-tilkobling", String(e.message || e));
		krav.r1 = false;
	}

	// ---------- (r2) RUNTIME: storage serverer alle bilde_url-er + bucket-attribusjon ----------
	{
		const unike = [
			...new Set(seedProdukter.map((p) => p.bilde_url).filter(Boolean)),
		];
		const svar = await medGrense(
			unike.map((url) => () => probe(url)),
			10,
		);
		const r2Feil = [];
		svar.forEach((s, i) => {
			if (s.status !== 200)
				r2Feil.push(`${relativFil(unike[i])}: HTTP ${s.status}`);
			else if (!s.contentType.startsWith("image/"))
				r2Feil.push(`${relativFil(unike[i])}: content-type ${s.contentType}`);
		});
		// Attribusjon følger med i selve bucketen (offentlig lesbar)
		const bucketAttribusjon =
			unike.length > 0
				? unike[0].slice(
						0,
						unike[0].indexOf(BUCKET_PREFIKS) + BUCKET_PREFIKS.length,
					) + "ATTRIBUSJON.md"
				: null;
		if (bucketAttribusjon) {
			const a = await probe(bucketAttribusjon);
			if (a.status !== 200)
				r2Feil.push(`bucket-ATTRIBUSJON.md: HTTP ${a.status}`);
		}
		logg(
			"RUNTIME",
			r2Feil.length === 0,
			"(r2) delt Storage-bucket serverer alle seed-foto + ATTRIBUSJON.md",
			r2Feil.length
				? `${r2Feil.length} avvik; første 5: ${r2Feil.slice(0, 5).join(" | ")}`
				: `${unike.length}/${unike.length} bilde_url-er → 200 image/*; bucket-ATTRIBUSJON.md → 200`,
		);
		if (r2Feil.length) krav.r2 = false;
	}

	// ---------- lokal stack + anon-katalog (for SSR-sjekkene) ----------
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (!apiUrl || !anonNøkkel || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
		logg(
			"RUNTIME",
			false,
			"lokal Supabase-stack",
			"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm exec supabase start`)",
		);
		oppsummerOgAvslutt({ ...krav, r3: false, r4: false, r5: false });
		return;
	}

	let partier = [];
	let produktPerId = new Map();
	try {
		const { createClient } = require("@supabase/supabase-js");
		const sb = createClient(apiUrl, anonNøkkel, {
			auth: {
				persistSession: false,
				autoRefreshToken: false,
				detectSessionInUrl: false,
			},
		});
		const [produktRes, partiRes] = await Promise.all([
			sb.from("produkt").select("id, navn, kategori, bilde_url"),
			sb.from("parti").select("id, produkt_id, status").eq("status", "pakket"),
		]);
		if (produktRes.error)
			throw new Error(`produkt: ${produktRes.error.message}`);
		if (partiRes.error) throw new Error(`parti: ${partiRes.error.message}`);
		produktPerId = new Map((produktRes.data || []).map((p) => [p.id, p]));
		partier = partiRes.data || [];
		if (partier.length === 0)
			throw new Error("anon-katalogen er tom (0 pakkede partier)");
	} catch (e) {
		logg("RUNTIME", false, "DB-katalog (anon-RLS)", String(e.message || e));
		oppsummerOgAvslutt({ ...krav, r3: false, r4: false, r5: false });
		return;
	}

	try {
		// ---------- web-server: gjenbruk (VERIFY_WEB_URL) eller build+start ----------
		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				logg("RUNTIME", false, "next build", bygg.ut.slice(-2500));
				oppsummerOgAvslutt({ ...krav, r3: false, r4: false, r5: false });
				return;
			}
			const port = await ledigPort(4610);
			const nextBin = path.join(
				ROT,
				"node_modules",
				"next",
				"dist",
				"bin",
				"next",
			);
			webProsess = spawn(
				process.execPath,
				[nextBin, "start", "-p", String(port)],
				{
					cwd: path.join(ROT, "apps", "web"),
					env: { ...process.env, ...webEnv, CI: "1", FORCE_COLOR: "0" },
					detached: true,
					stdio: "ignore",
				},
			);
			basisUrl = `http://127.0.0.1:${port}`;
		}

		// ---------- (r3) katalog: alle sider, hvert kort → img + merke, ikke fallback ----------
		const frist = Date.now() + 90 * 1000;
		let side = null;
		while (Date.now() < frist) {
			side = curl(`${basisUrl}/butikk`);
			if (side.ok) break;
			await pause(1500);
		}
		if (!side || !side.ok) {
			logg(
				"RUNTIME",
				false,
				"(r3) curl /butikk → 200",
				`status=${side ? side.status : "ingen svar"} ${side ? side.feil : ""}`,
			);
			oppsummerOgAvslutt({ ...krav, r3: false, r4: false, r5: false });
			return;
		}
		const artikler = lesVarekort(side.body);
		let nesteHref = finnRelNext(side.body);
		let sideTeller = 1;
		const r3Feil = [];
		while (nesteHref && sideTeller < 30) {
			sideTeller++;
			const res = curl(new URL(nesteHref, basisUrl).href);
			if (!res.ok) {
				r3Feil.push(`paginering: ${nesteHref} → status=${res.status}`);
				break;
			}
			artikler.push(...lesVarekort(res.body));
			nesteHref = finnRelNext(res.body);
		}
		const setteProdukter = new Set();
		let kortOk = 0;
		let eksempel = "";
		for (const kort of artikler) {
			const lenke = kort.match(/\/vare\/([0-9a-f-]{36})/);
			const parti = lenke && partier.find((t) => t.id === lenke[1]);
			const produkt = parti && produktPerId.get(parti.produkt_id);
			const hvem = produkt
				? `«${produkt.navn}»`
				: `kort uten gjenkjent /vare-lenke`;
			if (!produkt) {
				r3Feil.push(`${hvem}: fant ikke produkt for kortet`);
				continue;
			}
			const img = lesImg(kort);
			const mangler = [];
			if (!img) mangler.push("<img> mangler (rendrer fallback?)");
			else {
				if (img.opploest !== produkt.bilde_url)
					mangler.push(
						`img-src løses til «${img.opploest.slice(0, 80)}» != DB-bilde_url`,
					);
				if (!/illustrasjonsfoto/i.test(img.alt))
					mangler.push("alt uten «(illustrasjonsfoto)»");
			}
			if (kort.includes(FALLBACK_SIGNATUR))
				mangler.push("SVG-fallback rendret");
			if (!kort.includes("Illustrasjonsfoto"))
				mangler.push("«Illustrasjonsfoto»-merke mangler i DOM");
			if (mangler.length) {
				r3Feil.push(`${hvem}: ${mangler.join(", ")}`);
			} else {
				kortOk++;
				setteProdukter.add(produkt.id);
				if (!eksempel)
					eksempel = `${hvem} → ${relativFil(produkt.bilde_url)} + merke`;
			}
		}
		// Dekning: hvert seed-produkt i anon-katalogen skal være rendret med bilde
		const katalogProdukter = new Set(partier.map((t) => t.produkt_id));
		for (const pid of katalogProdukter) {
			if (!setteProdukter.has(pid)) {
				const p = produktPerId.get(pid);
				r3Feil.push(`«${p ? p.navn : pid}»: ikke funnet med img i katalogen`);
			}
		}
		logg(
			"RUNTIME",
			r3Feil.length === 0,
			"(r3) katalog rendrer img (ikke SVG-fallback) + «Illustrasjonsfoto»-merke for hvert seed-produkt",
			r3Feil.length
				? `${r3Feil.length} avvik; første 5: ${r3Feil.slice(0, 5).join(" | ")}`
				: `${kortOk} varekort over ${sideTeller} sider; ${setteProdukter.size}/${katalogProdukter.size} seed-produkter dekket (f.eks. ${eksempel})`,
		);
		if (r3Feil.length) krav.r3 = false;

		// ---------- (r4) ALLE produktsider: img + merke, ikke fallback; optimizer image/* ----------
		// Full dekning (ikke smoke): hver produktside i anon-katalogen hentes og
		// sjekkes mot produktets eksakte bilde_url, OG hver sides faktiske
		// <img src> (optimizer-URL) probes — bildet skal serveres 200 + image/*
		// for hver eneste produktside, ikke bare første.
		const r4Feil = [];
		let r4Ok = 0;
		let r4Eksempel = "";
		let optimizerOk = 0;
		const sjekkVareside = async (parti) => {
			const produkt = produktPerId.get(parti.produkt_id);
			const hvem = produkt ? `«${produkt.navn}»` : parti.id;
			let res;
			try {
				res = await fetch(`${basisUrl}/vare/${parti.id}`, {
					signal: AbortSignal.timeout(30000),
				});
			} catch (e) {
				return `${hvem}: /vare/${parti.id} feilet (${e.message})`;
			}
			if (res.status !== 200)
				return `${hvem}: /vare/${parti.id} → status=${res.status}`;
			const html = (await res.text()).replace(/<!--[\s\S]*?-->/g, "");
			const img = lesImg(html);
			const mangler = [];
			if (!img) mangler.push("<img> mangler");
			else {
				if (img.opploest !== produkt.bilde_url)
					mangler.push(
						`img-src løses til «${img.opploest.slice(0, 80)}» != DB-bilde_url`,
					);
				if (!/illustrasjonsfoto/i.test(img.alt))
					mangler.push("alt uten «(illustrasjonsfoto)»");
				// Selve bildeleveransen: sidens optimizer-/src-URL skal svare 200 image/*
				const bildeSvar = await probe(new URL(img.src, basisUrl).href);
				if (
					bildeSvar.status !== 200 ||
					!bildeSvar.contentType.startsWith("image/")
				)
					mangler.push(
						`img-src serveres ikke: HTTP ${bildeSvar.status} content-type ${bildeSvar.contentType}`,
					);
				else optimizerOk++;
			}
			if (html.includes(FALLBACK_SIGNATUR))
				mangler.push("SVG-fallback rendret");
			if (!html.includes("Illustrasjonsfoto"))
				mangler.push("«Illustrasjonsfoto»-merke mangler i DOM");
			if (mangler.length) return `${hvem}: ${mangler.join(", ")}`;
			r4Ok++;
			if (!r4Eksempel)
				r4Eksempel = `${hvem} (/vare/${parti.id.slice(0, 8)}…) → ${relativFil(produkt.bilde_url)}`;
			return null;
		};
		const r4Svar = await medGrense(
			partier.map((parti) => () => sjekkVareside(parti)),
			6,
		);
		for (const feil of r4Svar) if (feil) r4Feil.push(feil);
		logg(
			"RUNTIME",
			r4Feil.length === 0,
			"(r4) ALLE produktsider rendrer img (ikke SVG-fallback) + merke; hvert bilde serveres som image/*",
			r4Feil.length
				? `${r4Feil.length} avvik; første 5: ${r4Feil.slice(0, 5).join(" | ")}`
				: `${r4Ok}/${partier.length} produktsider verifisert (f.eks. ${r4Eksempel}); optimizer-probe 200 image/* på ${optimizerOk}/${partier.length} sider`,
		);
		if (r4Feil.length) krav.r4 = false;

		// ---------- (r5) ATTRIBUSJON.md tilgjengelig via web-appen ----------
		const attribusjon = curl(`${basisUrl}/bilder/seed/ATTRIBUSJON.md`);
		const r5Feil = [];
		if (!attribusjon.ok)
			r5Feil.push(
				`GET /bilder/seed/ATTRIBUSJON.md → status=${attribusjon.status}`,
			);
		else {
			if (!/Pexels/.test(attribusjon.body))
				r5Feil.push("innholdet nevner ikke Pexels");
			if (!/## Fotografer/.test(attribusjon.body))
				r5Feil.push("fotograflisten mangler");
			if (!/IKKE foto av faktiske/.test(attribusjon.body))
				r5Feil.push("«ikke ekte produktfoto»-formuleringen mangler");
		}
		logg(
			"RUNTIME",
			r5Feil.length === 0,
			"(r5) ATTRIBUSJON.md tilgjengelig via web (/bilder/seed/ATTRIBUSJON.md)",
			r5Feil.length
				? r5Feil.join(" | ")
				: `200 OK; Pexels-lisens + fotografliste + «ikke ekte produktfoto» dokumentert`,
		);
		if (r5Feil.length) krav.r5 = false;
	} finally {
		if (webProsess && webProsess.pid) {
			try {
				process.kill(-webProsess.pid, "SIGTERM");
			} catch {
				try {
					webProsess.kill("SIGTERM");
				} catch {
					// allerede død
				}
			}
		}
	}

	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const alle = Object.entries(krav);
	const feilet = alle.filter(([, ok]) => !ok).map(([k]) => k);
	console.log(
		`\n[verify-WEB-T28] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T28] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
