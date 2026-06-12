#!/usr/bin/env node
/**
 * verify-WEB-T52.js — selv-verifisering for WEB-T52 (branded bilde-pipeline +
 * C2PA/EXIF + agent-levering + rik alt/sidecar, spec/06 §M5b, kanon §19).
 * Alt kjører mot LOKAL Supabase-stack; nøkler hentes runtime fra
 * `supabase status` og skrives ALDRI til logg/fil.
 *
 * Krav (ordre WEB-T52 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  én kilde + scope-lås: core/agent/bilde.ts finnes og eier
 *       attribusjon/stempel/EXIF/XMP/C2PA/sidecar/feed-bilde; pipeline-
 *       scriptet importerer core (ingen egen tekstkilde); apps/json
 *       /bilde-ruta er KUN GET og serverer pregenerert (ingen sharp/
 *       generering i appen — §M5b: aldri per forespørsel); pipelinen rører
 *       aldri originaler (ingen storage-skriving); .bilder/ er gitignored.
 *  (p)  PIPELINE kjører grønt mot lokal stack (cache-idempotent).
 *  (a)  RUNTIME  feed: HVER katalogvare med bilde har kortreist.bilde med
 *       absolutt URL + FAKTISKE bredde/høyde, tre varianter inkl.
 *       thumbnail, sidecar-URL-er, attribusjonssetning == DB-avledet
 *       template, og image_url == branded URL; alle linjer validerer
 *       fortsatt mot servert /feed.skjema.json.
 *  (b)  RUNTIME  levering: hver variant-URL svarer 200 image/jpeg med
 *       cache-headere, uautentisert, rå curl (JS-fri); to kall gir
 *       identiske bytes (stabil); servert bilde har de dimensjonene
 *       feeden oppgir; ukjent fil → maskinlesbar 404 med remediation;
 *       path-traversal avvises.
 *  (c)  RUNTIME  merke i pikslene: servert bilde avviker kraftig fra
 *       ustemplet nedskalering i bunnbåndet (brand-/proveny-stempel) og
 *       i topphjørnet for illustrasjonsfoto (disclaimer-merket), mens
 *       midten av motivet er uendret (smakfullt — kun jpeg-støy).
 *  (d)  RUNTIME  proveny i fila: EXIF (Artist/Copyright «Kortreist») +
 *       XMP (kortreist:partiId == parti_id, WebStatement == kjøps-URL,
 *       Credit) + C2PA content credentials (claim_generator Kortreist-
 *       bilde-pipeline; assertion no.kortreist.proveny med parti_id/
 *       produsent/kilde_url/lisens == DB-avledet; demo-signering
 *       klassifisert som faktum) — lest fra faktisk serverte bytes.
 *  (e)  RUNTIME  tekst-speilet: sidecar {parti_id}.json (200, felter ==
 *       DB-avledet, attribusjon == template, verifikasjoner == DB-settet)
 *       + {parti_id}.md (200 text/markdown, attribusjon + merknad) for
 *       ALLE varer med bilde; rik alt finnes i feeden.
 *  (f)  RUNTIME  sann attribusjon: er_demo-bilder er merket
 *       «Illustrasjonsfoto» i alt/sidecar/XMP/C2PA/feed med Pexels-
 *       fotograf fra DB (aldri presentert som ekte gårdsfoto); XMP
 *       photoshop:Source for demo starter med «Illustrasjonsfoto».
 *
 * SPEILING (samme konvensjon som verify-WEB-T48): attribusjons-template,
 * foto-merknad, kanonisk klasse og bånd-formelen er duplisert fra
 * packages/core/agent/bilde.ts slik at skriptet kjører under ren Node
 * (CJS). Endres core, MÅ speilingen her endres.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T52.js
 * (Gjenbruk av kjørende server: VERIFY_JSON_URL=http://127.0.0.1:PORT
 *  hopper over build+start. VERIFY_T52_HOPP_PIPELINE=1 hopper over
 *  pipeline-kjøringen når cachen alt er generert.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const BILDE_DIR =
	process.env.KORTREIST_BILDE_DIR || path.join(ROT, "apps", "json", ".bilder");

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
		timeout: opts.timeout || 15 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------
// curl — rå HTTP uten JS (samme rigg som verify-WEB-T48). Binærtrygg:
// body skrives til fil (-o), headere til egen fil (-D).
// ------------------------------------------------------------------
function curlRaw(url, opts = {}) {
	const id = `t52-${process.pid}-${Math.random().toString(36).slice(2)}`;
	const bodyFil = path.join(os.tmpdir(), `${id}.body`);
	const headerFil = path.join(os.tmpdir(), `${id}.head`);
	const args = [
		"-s",
		"-S",
		"--max-time",
		"120",
		"-D",
		headerFil,
		"-o",
		bodyFil,
		"-w",
		"%{http_code}",
	];
	if (opts.head) args.push("-I");
	for (const [k, v] of Object.entries(opts.headers || {}))
		args.push("-H", `${k}: ${v}`);
	args.push(url);
	const r = spawnSync("curl", args, { encoding: "utf8" });
	let body = Buffer.alloc(0);
	let headere = {};
	try {
		body = fs.readFileSync(bodyFil);
	} catch {
		body = Buffer.alloc(0);
	}
	try {
		const rå = fs.readFileSync(headerFil, "utf8");
		for (const linje of rå.split(/\r?\n/)) {
			const i = linje.indexOf(":");
			if (i > 0) {
				const navn = linje.slice(0, i).trim().toLowerCase();
				const verdi = linje.slice(i + 1).trim();
				headere[navn] = headere[navn] ? `${headere[navn]}, ${verdi}` : verdi;
			}
		}
	} catch {
		headere = {};
	}
	try {
		fs.unlinkSync(bodyFil);
	} catch {}
	try {
		fs.unlinkSync(headerFil);
	} catch {}
	return {
		ok: r.status === 0,
		status: Number((r.stdout || "0").trim()) || 0,
		body,
		headere,
	};
}

function curlJson(url, opts = {}) {
	const r = curlRaw(url, opts);
	let data = null;
	try {
		data = JSON.parse(r.body.toString("utf8"));
	} catch (e) {
		return { ...r, data: null, parsefeil: String(e.message || e) };
	}
	return { ...r, data };
}

// ------------------------------------------------------------------
// SPEILING av core/agent/bilde.ts (se filhodet).
// ------------------------------------------------------------------
function kanoniskKlasse(klasse) {
	if (klasse === "A" || klasse === "1_kurant") return "A";
	if (klasse === "B") return "B";
	if (klasse === "E" || klasse === "2_ukurant") return "E";
	return null;
}

const KANONISK_BASE = "https://kortreist.store";

function stedTekst(produsent) {
	return produsent.sted || produsent.region || "";
}

function attribusjonsTemplate({ tittel, produsent, reddet, prosent, partiId }) {
	const sted = stedTekst(produsent);
	const hvem = sted ? `${produsent.navn}, ${sted}` : produsent.navn;
	const hva =
		reddet && !/^reddet\b/i.test(tittel)
			? `Reddet ${tittel.toLowerCase()}`
			: tittel;
	return `${hva} fra ${hvem} — ${prosent} % av prisen går til bonden — ${KANONISK_BASE}/vare/${partiId}`;
}

function fotoMerknadTemplate(erDemo, meta) {
	if (erDemo) {
		const kilde = meta.kilde === "pexels" ? "Pexels" : meta.kilde || "arkiv";
		const fotograf = meta.fotograf ? ` Foto: ${meta.fotograf}.` : "";
		return `Illustrasjonsfoto fra ${kilde} — ikke foto av selve varen eller gården.${fotograf}`;
	}
	if (meta.fotograf) return `Foto: ${meta.fotograf}.`;
	return null;
}

/** Bånd-høyden i stempelet (speil av stempelSvg). */
function baandHoyde(bredde) {
	return Math.max(24, Math.round(bredde * 0.052));
}

// Mini JSON-Schema-validator (samme delsett som verify-WEB-T48).
function validerMotSkjema(verdi, skjema, sti, feil) {
	if (skjema.type) {
		const typer = Array.isArray(skjema.type) ? skjema.type : [skjema.type];
		const faktisk =
			verdi === null
				? "null"
				: Array.isArray(verdi)
					? "array"
					: typeof verdi === "number"
						? "number"
						: typeof verdi;
		if (!typer.includes(faktisk)) {
			feil.push(`${sti}: type ${faktisk} != ${typer.join("|")}`);
			return;
		}
	}
	if (verdi === null) return;
	if (skjema.enum && !skjema.enum.some((e) => e === verdi))
		feil.push(`${sti}: verdi ${JSON.stringify(verdi)} ikke i enum`);
	if (skjema.pattern && typeof verdi === "string") {
		if (!new RegExp(skjema.pattern).test(verdi))
			feil.push(`${sti}: «${verdi}» matcher ikke ${skjema.pattern}`);
	}
	if (skjema.required && typeof verdi === "object" && !Array.isArray(verdi)) {
		for (const navn of skjema.required)
			if (!(navn in verdi)) feil.push(`${sti}: mangler påkrevd felt ${navn}`);
	}
	if (skjema.properties && typeof verdi === "object" && !Array.isArray(verdi)) {
		for (const [navn, undersSkjema] of Object.entries(skjema.properties))
			if (navn in verdi)
				validerMotSkjema(verdi[navn], undersSkjema, `${sti}.${navn}`, feil);
	}
	if (skjema.items && Array.isArray(verdi))
		verdi.forEach((el, i) =>
			validerMotSkjema(el, skjema.items, `${sti}[${i}]`, feil),
		);
}

// ------------------------------------------------------------------
// Lokal stack + anon-DB-snapshot (samme join som verify-WEB-T48).
// ------------------------------------------------------------------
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

async function hentDbSnapshot(apiUrl, anonNøkkel) {
	const { createClient } = require("@supabase/supabase-js");
	const sb = createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
	const [produktRes, partiRes, verifRes] = await Promise.all([
		sb.from("produkt").select("*, produsent:produsent_katalog(*)"),
		sb.from("parti").select("*").eq("status", "pakket"),
		sb.from("verifikasjonsmetadata").select("*"),
	]);
	for (const [navn, res] of [
		["produkt", produktRes],
		["parti", partiRes],
		["verifikasjonsmetadata", verifRes],
	]) {
		if (res.error) throw new Error(`${navn}: ${res.error.message}`);
	}
	const produktPerId = new Map();
	for (const p of produktRes.data || []) {
		if (p.produsent && p.produsent.id && p.produsent.navn)
			produktPerId.set(p.id, p);
	}
	const katalog = (partiRes.data || [])
		.filter((t) => produktPerId.has(t.produkt_id))
		.map((t) => ({ parti: t, produkt: produktPerId.get(t.produkt_id) }));
	return { sb, katalog, verifikasjoner: verifRes.data || [] };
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

// ------------------------------------------------------------------
// (s1) STATISK: én kilde, scope-lås, originaler urørt, gitignore.
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];
	const les = (rel) => {
		const sti = path.join(ROT, rel);
		if (!fs.existsSync(sti)) {
			feil.push(`${rel}: mangler`);
			return null;
		}
		return fs.readFileSync(sti, "utf8");
	};

	// Core-modulen eier all bilde-metadata-tekst (én kilde).
	const bilde = les("packages/core/agent/bilde.ts");
	if (bilde) {
		for (const fn of [
			"attribusjonssetning",
			"fotoMerknad",
			"stempelSvg",
			"eksifIfd0",
			"xmpPakke",
			"c2paManifestDefinisjon",
			"tilSidecarJson",
			"tilSidecarMd",
			"feedBilde",
			"BILDE_VARIANTER",
		]) {
			if (!bilde.includes(fn))
				feil.push(`core/agent/bilde.ts: mangler ${fn} (én-kilde-kravet)`);
		}
		if (!/escapeXml/.test(bilde))
			feil.push("core/agent/bilde.ts: mangler XML-escaping av DB-tekst");
	}

	// Feed bruker core-bildetypen + deklarerer bilde i skjemaet.
	const feed = les("packages/core/agent/feed.ts");
	if (feed) {
		if (!feed.includes("FeedBilde"))
			feil.push("core/agent/feed.ts: bruker ikke core FeedBilde");
		if (!/bilde:\s*\{\s*\n?\s*type:\s*"object"/.test(feed))
			feil.push("core/agent/feed.ts: skjema deklarerer ikke bilde-blokken");
	}

	// Pipeline: importerer core/agent/bilde (ingen egen tekstkilde);
	// originaler røres aldri (ingen storage-skriving / upload).
	const pipeline = les("scripts/bilde-pipeline.ts");
	if (pipeline) {
		if (!pipeline.includes("packages/core/agent/bilde"))
			feil.push("bilde-pipeline.ts: importerer ikke core/agent/bilde");
		for (const fn of [
			"stempelSvg",
			"xmpPakke",
			"eksifIfd0",
			"c2paManifestDefinisjon",
			"tilSidecarJson",
			"tilSidecarMd",
		]) {
			if (!pipeline.includes(fn))
				feil.push(`bilde-pipeline.ts: bruker ikke core-${fn}`);
		}
		if (/\.storage\b|\.upload\(|storage\/v1\/object\/(?!public)/.test(pipeline))
			feil.push(
				"bilde-pipeline.ts: ser ut til å skrive til Storage (originaler skal aldri røres)",
			);
		if (!/createTestSigner|KORTREIST_C2PA_CERT/.test(pipeline))
			feil.push("bilde-pipeline.ts: mangler signer-oppsett");
	}

	// apps/json: /bilde-ruta er KUN GET og serverer pregenerert; ingen
	// bildegenerering i appen (§M5b: aldri per forespørsel).
	const rute = les("apps/json/src/app/bilde/[fil]/route.ts");
	if (rute) {
		if (/export\s+(async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/.test(rute))
			feil.push("bilde-ruta: eksporterer skrivende HTTP-verb");
		if (!/export\s+(async\s+)?function\s+GET\b/.test(rute))
			feil.push("bilde-ruta: mangler GET");
	}
	const libBilder = les("apps/json/src/lib/bilder.ts");
	if (libBilder && !/@kortreist\/core\/agent\/bilde/.test(libBilder))
		feil.push("apps/json lib/bilder.ts: bruker ikke core/agent/bilde");
	const grep = spawnSync(
		"grep",
		["-rn", "--include=*.ts", 'from "sharp"', "apps/json/src"],
		{ cwd: ROT, encoding: "utf8" },
	);
	if (grep.status === 0 && grep.stdout.trim())
		feil.push(
			"apps/json importerer sharp — generering skal skje i pipeline, ikke per forespørsel",
		);

	// Cache-katalogen er gitignored (genererte artefakter, ikke historikk).
	const gitignore =
		(fs.existsSync(path.join(ROT, ".gitignore"))
			? fs.readFileSync(path.join(ROT, ".gitignore"), "utf8")
			: "") +
		(fs.existsSync(path.join(ROT, "..", ".gitignore"))
			? fs.readFileSync(path.join(ROT, "..", ".gitignore"), "utf8")
			: "");
	if (!gitignore.includes(".bilder/"))
		feil.push(".gitignore: mangler .bilder/ (pipeline-cache)");

	if (feil.length) {
		logg("STATISK", false, "(s1) én kilde + scope-lås", feil.join(" | "));
		return false;
	}
	logg(
		"STATISK",
		true,
		"(s1) én kilde + scope-lås",
		"core/agent/bilde.ts eier metadata; pipeline+apps/json kaller core; kun GET; ingen generering per forespørsel; originaler urørt; cache gitignored",
	);
	return true;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = {
		s1: true,
		p: true,
		a: true,
		b: true,
		c: true,
		d: true,
		e: true,
		f: true,
	};
	let jsonProsess = null;

	krav.s1 = sjekkStatisk();

	// ---------- lokal stack + DB ----------
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	const altFeil = () =>
		oppsummerOgAvslutt({
			...krav,
			p: false,
			a: false,
			b: false,
			c: false,
			d: false,
			e: false,
			f: false,
		});
	if (!apiUrl || !anonNøkkel || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
		logg(
			"RUNTIME",
			false,
			"lokal Supabase-stack",
			"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm exec supabase start`)",
		);
		altFeil();
		return;
	}

	let db;
	try {
		db = await hentDbSnapshot(apiUrl, anonNøkkel);
	} catch (e) {
		logg("RUNTIME", false, "DB-snapshot (anon-RLS)", String(e.message || e));
		altFeil();
		return;
	}
	const medBilde = db.katalog.filter(({ produkt }) => produkt.bilde_url);
	if (db.katalog.length === 0 || medBilde.length === 0) {
		logg(
			"RUNTIME",
			false,
			"DB-katalog",
			"ingen pakkede partier med bilde — reseed lokal stack",
		);
		altFeil();
		return;
	}

	// ---------- (p) pipeline ----------
	if (process.env.VERIFY_T52_HOPP_PIPELINE === "1") {
		const harIndeks = fs.existsSync(path.join(BILDE_DIR, "index.json"));
		logg(
			"PIPELINE",
			harIndeks,
			"(p) bilde-pipeline (hoppet over — eksisterende cache)",
			harIndeks ? BILDE_DIR : "index.json mangler",
		);
		if (!harIndeks) krav.p = false;
	} else {
		const r = kjør(["pnpm", "exec", "tsx", "scripts/bilde-pipeline.ts"], {
			env: {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			},
		});
		const oppsummering = (r.ut.match(/\[bilde-pipeline\] ferdig:.*$/m) || [
			r.ut.slice(-400),
		])[0];
		logg(
			"PIPELINE",
			r.kode === 0,
			"(p) bilde-pipeline kjører grønt",
			oppsummering,
		);
		if (r.kode !== 0) {
			altFeil();
			return;
		}
	}

	let indeks = null;
	try {
		indeks = JSON.parse(
			fs.readFileSync(path.join(BILDE_DIR, "index.json"), "utf8"),
		);
	} catch {
		indeks = null;
	}
	if (!indeks || indeks.versjon !== 1) {
		logg("PIPELINE", false, "indeksfil", "index.json mangler/ugyldig");
		altFeil();
		return;
	}

	try {
		// ---------- server: gjenbruk eller build+start (T48-rigg) ----------
		let basisUrl = process.env.VERIFY_JSON_URL || null;
		if (!basisUrl) {
			const jsonEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
				KORTREIST_BILDE_DIR: BILDE_DIR,
			};
			const bygg = kjør(["pnpm", "--filter", "json", "build"], {
				env: jsonEnv,
			});
			if (bygg.kode !== 0) {
				logg("RUNTIME", false, "next build (apps/json)", bygg.ut.slice(-2500));
				altFeil();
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
			jsonProsess = spawn(
				process.execPath,
				[nextBin, "start", "-p", String(port)],
				{
					cwd: path.join(ROT, "apps", "json"),
					env: { ...process.env, ...jsonEnv, CI: "1", FORCE_COLOR: "0" },
					detached: true,
					stdio: "ignore",
				},
			);
			basisUrl = `http://127.0.0.1:${port}`;
		}

		// Identitets-sjekk i tillegg til 200: rot-manifestet skal være
		// maskinflatens (navn-feltet). En fremmed server på porten (f.eks.
		// stale apps/web fra tidligere økt — wildcard-bind + SO_REUSEADDR
		// kan lure port-sonderingen på macOS) skal gi FAIL, ikke 404-støy.
		const frist = Date.now() + 90 * 1000;
		let klar = false;
		let fremmed = null;
		while (Date.now() < frist) {
			const r = curlJson(`${basisUrl}/`);
			if (r.ok && r.status === 200) {
				if (r.data && r.data.navn === "Kortreist maskinflate") {
					klar = true;
				} else {
					fremmed = `svaret på ${basisUrl}/ er ikke maskinflatens manifest (fremmed server på porten? content-type=${r.headere["content-type"]})`;
				}
				break;
			}
			await pause(1500);
		}
		if (!klar) {
			logg(
				"RUNTIME",
				false,
				"apps/json svarer som maskinflaten",
				fremmed || `${basisUrl}/ ga ikke 200`,
			);
			altFeil();
			return;
		}

		// Forventnings-oppslag fra DB.
		const verifPerEier = new Map();
		for (const v of db.verifikasjoner) {
			const liste = verifPerEier.get(v.eier_id) || [];
			liste.push(v);
			verifPerEier.set(v.eier_id, liste);
		}
		const verifNøkkel = (v) => `${v.ordning}|${v.ekstern_id ?? ""}|${v.status}`;
		const forventningFor = ({ parti, produkt }) => {
			const meta =
				produkt.bilde_meta && typeof produkt.bilde_meta === "object"
					? produkt.bilde_meta
					: {};
			const reddet = kanoniskKlasse(parti.kvalitetsklasse) === "E";
			const prosent = Math.round(Number(parti.proveny_andel) * 100);
			return {
				meta,
				erDemo: meta.er_demo === true,
				reddet,
				prosent,
				attribusjon: attribusjonsTemplate({
					tittel: produkt.navn,
					produsent: produkt.produsent,
					reddet,
					prosent,
					partiId: parti.id,
				}),
				fotoMerknad: fotoMerknadTemplate(meta.er_demo === true, meta),
			};
		};

		// ---------- (a) feed: bilde-blokk for hver vare med bilde ----------
		const aFeil = [];
		const skjemaSvar = curlJson(`${basisUrl}/feed.skjema.json`);
		const feedSvar = curlRaw(`${basisUrl}/feed.jsonl`);
		const feedPerId = new Map();
		if (!skjemaSvar.ok || skjemaSvar.status !== 200 || !skjemaSvar.data)
			aFeil.push(`/feed.skjema.json → ${skjemaSvar.status}`);
		if (!feedSvar.ok || feedSvar.status !== 200)
			aFeil.push(`/feed.jsonl → ${feedSvar.status}`);
		if (aFeil.length === 0) {
			const linjer = feedSvar.body
				.toString("utf8")
				.split("\n")
				.filter((l) => l.trim());
			linjer.forEach((linje, i) => {
				let post;
				try {
					post = JSON.parse(linje);
				} catch {
					aFeil.push(`linje ${i + 1}: parser ikke som JSON`);
					return;
				}
				feedPerId.set(post.item_id, post);
				const skjemaFeil = [];
				validerMotSkjema(post, skjemaSvar.data, `linje ${i + 1}`, skjemaFeil);
				aFeil.push(...skjemaFeil);
			});
			for (const k of medBilde) {
				const post = feedPerId.get(k.parti.id);
				if (!post) {
					aFeil.push(`parti ${k.parti.id.slice(0, 8)}…: mangler i feed`);
					continue;
				}
				const b = post.kortreist && post.kortreist.bilde;
				if (!b) {
					aFeil.push(`«${post.title}»: kortreist.bilde mangler`);
					continue;
				}
				const fv = forventningFor(k);
				const mangler = [];
				if (!/^https?:\/\//.test(b.url || ""))
					mangler.push("url ikke absolutt");
				if (!(b.bredde > 0) || !(b.hoyde > 0)) mangler.push("bredde/høyde");
				if (!/^https?:\/\//.test(b.thumbnail_url || ""))
					mangler.push("thumbnail_url");
				const navnSett = (b.varianter || [])
					.map((v) => v.navn)
					.sort()
					.join(",");
				if (navnSett !== "medium,stor,thumbnail")
					mangler.push(`varianter=${navnSett}`);
				if ((b.varianter || []).some((v) => !(v.bredde > 0 && v.hoyde > 0)))
					mangler.push("variant-dimensjoner");
				if (b.attribusjon !== fv.attribusjon)
					mangler.push(
						`attribusjon «${b.attribusjon}» != template «${fv.attribusjon}»`,
					);
				if (b.illustrasjonsfoto !== fv.erDemo)
					mangler.push("illustrasjonsfoto-flagg");
				if (fv.fotoMerknad !== (b.foto_merknad ?? null))
					mangler.push("foto_merknad != template");
				if (!b.sidecar_json_url || !b.sidecar_json_url.includes(k.parti.id))
					mangler.push("sidecar_json_url");
				if (!b.sidecar_md_url || !b.sidecar_md_url.includes(k.parti.id))
					mangler.push("sidecar_md_url");
				if (post.image_url !== b.url)
					mangler.push("image_url != branded bilde.url");
				if (!post.kortreist.bilde_alt || post.kortreist.bilde_alt.length < 20)
					mangler.push("rik bilde_alt");
				if (mangler.length)
					aFeil.push(`«${post.title}»: ${mangler.join(", ")}`);
			}
		}
		logg(
			"RUNTIME",
			aFeil.length === 0,
			"(a) feed: bilde-blokk (absolutt URL + bredde/høyde + thumbnail + attribusjon) for hver vare med bilde",
			aFeil.length
				? `${aFeil.length} avvik; første 5: ${aFeil.slice(0, 5).join(" | ")}`
				: `${medBilde.length}/${db.katalog.length} varer med komplett kortreist.bilde; alle linjer skjema-validert`,
		);
		if (aFeil.length) krav.a = false;

		// ---------- (b) levering: stabile, uautentiserte, JS-frie URL-er ----------
		const bFeil = [];
		// Bredde: HEAD på HVER variant-URL fra feeden.
		let headTalt = 0;
		for (const k of medBilde) {
			const b = (feedPerId.get(k.parti.id) || {}).kortreist?.bilde;
			if (!b) continue;
			for (const v of b.varianter) {
				const r = curlRaw(v.url, { head: true });
				headTalt++;
				if (r.status !== 200) bFeil.push(`HEAD ${v.url} → ${r.status}`);
				else if (!/image\/jpeg/.test(r.headere["content-type"] || ""))
					bFeil.push(`${v.url}: content-type=${r.headere["content-type"]}`);
			}
		}
		// Dybde: 3 prøver (først/midt/sist) — bytes, cache, stabilitet, dims.
		const sharp = require("sharp");
		const prøver = [
			medBilde[0],
			medBilde[Math.floor(medBilde.length / 2)],
			medBilde[medBilde.length - 1],
		];
		for (const k of prøver) {
			const b = (feedPerId.get(k.parti.id) || {}).kortreist?.bilde;
			if (!b) {
				bFeil.push(`prøve ${k.parti.id.slice(0, 8)}…: ingen bilde-blokk`);
				continue;
			}
			for (const v of b.varianter) {
				const r1 = curlRaw(v.url);
				const r2 = curlRaw(v.url);
				if (r1.status !== 200 || r2.status !== 200) {
					bFeil.push(`${v.url} → ${r1.status}/${r2.status}`);
					continue;
				}
				if (!r1.body.equals(r2.body))
					bFeil.push(`${v.url}: to kall ga ulike bytes (ustabil)`);
				if (!(r1.headere["cache-control"] || "").includes("max-age"))
					bFeil.push(`${v.url}: mangler cache-control`);
				if (
					r1.headere["content-length"] &&
					Number(r1.headere["content-length"]) !== r1.body.length
				)
					bFeil.push(`${v.url}: content-length != body`);
				const m = await sharp(r1.body).metadata();
				if (m.width !== v.bredde || m.height !== v.hoyde)
					bFeil.push(
						`${v.url}: servert ${m.width}×${m.height} != feed ${v.bredde}×${v.hoyde}`,
					);
				if (m.format !== "jpeg") bFeil.push(`${v.url}: format=${m.format}`);
			}
			const thumb = b.varianter.find((v) => v.navn === "thumbnail");
			if (thumb && thumb.bredde > 320)
				bFeil.push(`thumbnail ${thumb.bredde}px > 320px`);
		}
		// Anti-vakuum: bredde- og dybdesjekkene må faktisk ha sett bilder.
		if (headTalt === 0)
			bFeil.push(
				"0 variant-URL-er funnet i feeden — leveringen er ikke bevist",
			);
		// Maskinlesbar 404 + traversal-vern.
		const ukjent = curlJson(
			`${basisUrl}/bilde/00000000-0000-0000-0000-000000000000.jpg`,
		);
		if (
			ukjent.status !== 404 ||
			!ukjent.data ||
			ukjent.data.feil !== "bilde_ikke_generert" ||
			!ukjent.data.remediation
		)
			bFeil.push(
				`ukjent bilde → ${ukjent.status} ${(ukjent.data || {}).feil} (forventet 404 bilde_ikke_generert + remediation)`,
			);
		const rar = curlJson(`${basisUrl}/bilde/..%2Findex.json`);
		if (rar.status !== 404)
			bFeil.push(`traversal-forsøk → ${rar.status} (forventet 404)`);
		logg(
			"RUNTIME",
			bFeil.length === 0,
			"(b) levering: 200 image/jpeg + cache-headere, stabile bytes, dims == feed, maskinlesbar 404",
			bFeil.length
				? `${bFeil.length} avvik; første 5: ${bFeil.slice(0, 5).join(" | ")}`
				: `${headTalt} variant-URL-er HEAD-verifisert; ${prøver.length}×3 dybde-verifisert (bytes/cache/dims); 404+traversal maskinlesbart`,
		);
		if (bFeil.length) krav.b = false;

		// ---------- (c) merke i pikslene (delta mot ustemplet nedskalering) ----------
		const cFeil = [];
		const middelDiff = async (a, b, region) => {
			const [ra, rb] = await Promise.all([
				sharp(a).extract(region).greyscale().raw().toBuffer(),
				sharp(b).extract(region).greyscale().raw().toBuffer(),
			]);
			const n = Math.min(ra.length, rb.length);
			let sum = 0;
			for (let i = 0; i < n; i++) sum += Math.abs(ra[i] - rb[i]);
			return sum / n;
		};
		let cSjekket = 0;
		for (const k of prøver) {
			const b = (feedPerId.get(k.parti.id) || {}).kortreist?.bilde;
			if (!b) {
				cFeil.push(
					`prøve ${k.parti.id.slice(0, 8)}…: ingen bilde-blokk i feed`,
				);
				continue;
			}
			const stor = b.varianter.find((v) => v.navn === "stor");
			const servert = curlRaw(stor.url).body;
			// Ustemplet referanse: samme nedskalering av samme kilde.
			const kildeRes = curlRaw(k.produkt.bilde_url);
			if (kildeRes.status !== 200) {
				cFeil.push(`kildebilde ${k.produkt.bilde_url} → ${kildeRes.status}`);
				continue;
			}
			const referanse = await sharp(kildeRes.body)
				.rotate()
				.resize({ width: 1280, withoutEnlargement: true })
				.jpeg()
				.toBuffer();
			const m = await sharp(servert).metadata();
			const bh = baandHoyde(m.width);
			const baand = { left: 0, top: m.height - bh, width: m.width, height: bh };
			const midt = {
				left: Math.round(m.width * 0.25),
				top: Math.round(m.height * 0.3),
				width: Math.round(m.width * 0.5),
				height: Math.round(m.height * 0.3),
			};
			cSjekket++;
			const dBaand = await middelDiff(servert, referanse, baand);
			const dMidt = await middelDiff(servert, referanse, midt);
			if (dBaand < 15)
				cFeil.push(
					`«${k.produkt.navn}»: bunnbånd-delta ${dBaand.toFixed(1)} < 15 — stempel ikke synlig i pikslene`,
				);
			if (dMidt > 8)
				cFeil.push(
					`«${k.produkt.navn}»: midt-delta ${dMidt.toFixed(1)} > 8 — motivet er endret (ikke smakfullt)`,
				);
			const fv = forventningFor(k);
			if (fv.erDemo) {
				const hjorneB = Math.min(Math.round(m.width * 0.4), 460);
				const hjorne = {
					left: m.width - hjorneB,
					top: 0,
					width: hjorneB,
					height: Math.max(24, Math.round(bh * 1.4)),
				};
				const dHjorne = await middelDiff(servert, referanse, hjorne);
				if (dHjorne < 4)
					cFeil.push(
						`«${k.produkt.navn}»: illustrasjonsfoto-merket ikke målbart i topphjørnet (delta ${dHjorne.toFixed(1)})`,
					);
			}
		}
		if (cSjekket === 0)
			cFeil.push("0 prøver piksel-verifisert — stempelet er ikke bevist");
		logg(
			"RUNTIME",
			cFeil.length === 0,
			"(c) brand-/proveny-merke synlig i pikslene; motivet urørt; illustrasjonsfoto-merke komponert",
			cFeil.length
				? cFeil.slice(0, 5).join(" | ")
				: `${cSjekket} prøver: bunnbånd-delta >> jpeg-støy; midt-delta ≈ jpeg-støy; demo-merke målbart`,
		);
		if (cFeil.length) krav.c = false;

		// ---------- (d) proveny i fila: EXIF + XMP + C2PA fra serverte bytes ----------
		const dFeil = [];
		const { createC2pa } = require("c2pa-node");
		const c2pa = createC2pa();
		let dSjekket = 0;
		for (const k of prøver) {
			const b = (feedPerId.get(k.parti.id) || {}).kortreist?.bilde;
			if (!b) {
				dFeil.push(
					`prøve ${k.parti.id.slice(0, 8)}…: ingen bilde-blokk i feed`,
				);
				continue;
			}
			const fv = forventningFor(k);
			for (const navn of ["stor", "thumbnail"]) {
				dSjekket++;
				const v = b.varianter.find((x) => x.navn === navn);
				const servert = curlRaw(v.url).body;
				const meta = await sharp(servert).metadata();
				const eksif = (meta.exif || Buffer.alloc(0)).toString("latin1");
				if (!eksif.includes("Kortreist"))
					dFeil.push(`${v.url}: EXIF mangler Kortreist (Artist/Copyright)`);
				const xmp = (meta.xmp || Buffer.alloc(0)).toString("utf8");
				if (
					!xmp.includes(`<kortreist:partiId>${k.parti.id}</kortreist:partiId>`)
				)
					dFeil.push(`${v.url}: XMP mangler kortreist:partiId == parti_id`);
				if (!xmp.includes(`${KANONISK_BASE}/vare/${k.parti.id}`))
					dFeil.push(`${v.url}: XMP mangler WebStatement/kjøps-URL`);
				if (!xmp.includes("photoshop:Credit"))
					dFeil.push(`${v.url}: XMP mangler photoshop:Credit`);
				const lest = await c2pa.read({
					buffer: servert,
					mimeType: "image/jpeg",
				});
				const aktiv = lest && lest.active_manifest;
				if (!aktiv) {
					dFeil.push(`${v.url}: ingen C2PA-manifest i fila`);
					continue;
				}
				if (
					!String(aktiv.claim_generator || "").includes(
						"Kortreist-bilde-pipeline",
					)
				)
					dFeil.push(`${v.url}: claim_generator=${aktiv.claim_generator}`);
				const prov = (aktiv.assertions || []).find(
					(x) => x.label === "no.kortreist.proveny",
				);
				if (!prov) {
					dFeil.push(`${v.url}: mangler no.kortreist.proveny-assertion`);
					continue;
				}
				const pd = prov.data || {};
				if (pd.creator !== "Kortreist") dFeil.push(`${v.url}: c2pa creator`);
				if (pd.parti_id !== k.parti.id) dFeil.push(`${v.url}: c2pa parti_id`);
				if (pd.produsent !== k.produkt.produsent.navn)
					dFeil.push(`${v.url}: c2pa produsent != DB`);
				if (pd.kilde_url !== `${KANONISK_BASE}/vare/${k.parti.id}`)
					dFeil.push(`${v.url}: c2pa kilde_url`);
				if (typeof pd.lisens !== "string" || pd.lisens.length < 10)
					dFeil.push(`${v.url}: c2pa lisens mangler`);
				if (pd.illustrasjonsfoto !== fv.erDemo)
					dFeil.push(`${v.url}: c2pa illustrasjonsfoto-flagg != DB`);
				if (pd.attribusjon !== fv.attribusjon)
					dFeil.push(`${v.url}: c2pa attribusjon != template`);
				if (
					!String(pd.signering || "").includes("demo") &&
					!process.env.KORTREIST_C2PA_CERT
				)
					dFeil.push(`${v.url}: demo-signering ikke klassifisert som faktum`);
				const cw = (aktiv.assertions || []).find(
					(x) => x.label === "stds.schema-org.CreativeWork",
				);
				if (!cw || !JSON.stringify(cw.data || {}).includes('"Kortreist"'))
					dFeil.push(`${v.url}: CreativeWork-assertion uten Kortreist-author`);
			}
		}
		logg(
			"RUNTIME",
			dFeil.length === 0,
			"(d) innebygd EXIF + XMP + C2PA content credentials == DB-avledet (lest fra serverte bytes)",
			dFeil.length
				? `${dFeil.length} avvik; første 5: ${dFeil.slice(0, 5).join(" | ")}`
				: `${dSjekket} varianter: EXIF Artist/Copyright, XMP partiId/WebStatement/Credit, C2PA claim+proveny-assertion (demo-signering klassifisert)`,
		);
		if (dSjekket === 0) {
			logg(
				"RUNTIME",
				false,
				"(d) anti-vakuum",
				"0 varianter metadata-verifisert",
			);
			krav.d = false;
		}
		if (dFeil.length) krav.d = false;

		// ---------- (e) tekst-speilet: sidecar JSON+MD for ALLE varer ----------
		const eFeil = [];
		let sidecarTalt = 0;
		for (const k of medBilde) {
			const fv = forventningFor(k);
			const js = curlJson(`${basisUrl}/bilde/${k.parti.id}.json`);
			if (js.status !== 200 || !js.data) {
				eFeil.push(`/bilde/${k.parti.id.slice(0, 8)}….json → ${js.status}`);
				continue;
			}
			sidecarTalt++;
			const s = js.data;
			const mangler = [];
			if (!/application\/json/.test(js.headere["content-type"] || ""))
				mangler.push("content-type");
			if (s.parti_id !== k.parti.id) mangler.push("parti_id");
			if (s.tittel !== k.produkt.navn) mangler.push("tittel");
			if (s.attribusjon !== fv.attribusjon)
				mangler.push("attribusjon != template");
			if (s.creator !== "Kortreist") mangler.push("creator");
			if (s.produsent?.navn !== k.produkt.produsent.navn)
				mangler.push("produsent.navn != DB");
			if (s.proveny_prosent !== fv.prosent)
				mangler.push("proveny_prosent != DB");
			if (!s.kjops_url || !s.kjops_url.includes(k.parti.id))
				mangler.push("kjops_url");
			if (!s.sporing_url || !s.sporing_url.includes(k.parti.sporings_id))
				mangler.push("sporing_url");
			if (s.foto?.illustrasjonsfoto !== fv.erDemo)
				mangler.push("foto.illustrasjonsfoto != DB");
			if (fv.erDemo && s.foto?.fotograf !== (fv.meta.fotograf ?? null))
				mangler.push("foto.fotograf != DB bilde_meta");
			if ((s.foto?.merknad ?? null) !== fv.fotoMerknad)
				mangler.push("foto.merknad != template");
			const forventetVerif = [
				...(verifPerEier.get(k.produkt.produsent.id) || []),
				...(verifPerEier.get(k.produkt.id) || []),
			]
				.map(verifNøkkel)
				.sort();
			const faktiskVerif = (s.verifikasjoner || []).map(verifNøkkel).sort();
			if (JSON.stringify(forventetVerif) !== JSON.stringify(faktiskVerif))
				mangler.push("verifikasjoner != DB-settet");
			if (
				!Array.isArray(s.bilde?.varianter) ||
				s.bilde.varianter.length !== 3 ||
				s.bilde.varianter.some((v) => !(v.bredde > 0 && v.hoyde > 0))
			)
				mangler.push("bilde.varianter");
			if (!String(s.innebygd_metadata?.c2pa_signering || "").includes("demo"))
				mangler.push("c2pa_signering-klassifisering");
			if (mangler.length)
				eFeil.push(`«${k.produkt.navn}»: ${mangler.join(", ")}`);
		}
		// MD-sidecar: 3 prøver (innholds-speiling).
		for (const k of prøver) {
			const fv = forventningFor(k);
			const md = curlRaw(`${basisUrl}/bilde/${k.parti.id}.md`);
			const tekst = md.body.toString("utf8");
			if (md.status !== 200)
				eFeil.push(`/bilde/${k.parti.id.slice(0, 8)}….md → ${md.status}`);
			else {
				if (!/text\/markdown/.test(md.headere["content-type"] || ""))
					eFeil.push(`${k.parti.id.slice(0, 8)}….md: content-type`);
				if (!tekst.includes(fv.attribusjon))
					eFeil.push(
						`${k.parti.id.slice(0, 8)}….md: mangler attribusjonssetning`,
					);
				if (fv.erDemo && !tekst.includes("Illustrasjonsfoto"))
					eFeil.push(
						`${k.parti.id.slice(0, 8)}….md: demo uten Illustrasjonsfoto-merknad`,
					);
			}
		}
		logg(
			"RUNTIME",
			eFeil.length === 0,
			"(e) sidecar {parti_id}.json/.md == DB-avledet for alle varer med bilde",
			eFeil.length
				? `${eFeil.length} avvik; første 5: ${eFeil.slice(0, 5).join(" | ")}`
				: `${sidecarTalt} JSON-sidecars verifisert (attribusjon/proveny/foto/verifikasjoner == DB); ${prøver.length} MD-sidecars speiler innholdet`,
		);
		if (eFeil.length) krav.e = false;

		// ---------- (f) sann attribusjon for illustrasjonsfoto ----------
		const fFeil = [];
		const demoVarer = medBilde.filter(
			({ produkt }) =>
				produkt.bilde_meta &&
				typeof produkt.bilde_meta === "object" &&
				produkt.bilde_meta.er_demo === true,
		);
		if (demoVarer.length === 0)
			fFeil.push(
				"ingen er_demo-varer i katalogen — kan ikke bevise sann merking",
			);
		let fSjekket = 0;
		for (const k of demoVarer) {
			const post = feedPerId.get(k.parti.id);
			const b = post && post.kortreist && post.kortreist.bilde;
			if (!post || !b) {
				fFeil.push(
					`demo-vare ${k.parti.id.slice(0, 8)}…: mangler feed-post/bilde-blokk`,
				);
				continue;
			}
			fSjekket++;
			if (!/Illustrasjonsfoto/.test(post.kortreist.bilde_alt || ""))
				fFeil.push(`«${post.title}»: alt uten Illustrasjonsfoto-merking`);
			if (!b.illustrasjonsfoto)
				fFeil.push(`«${post.title}»: feed-bilde.illustrasjonsfoto != true`);
			if (!/ikke foto av selve varen/.test(b.foto_merknad || ""))
				fFeil.push(
					`«${post.title}»: foto_merknad sier ikke at det ikke er varens foto`,
				);
			if (!/Pexels|arkiv/.test(b.lisens || ""))
				fFeil.push(`«${post.title}»: lisens nevner ikke fotokilden`);
		}
		// XMP-Source for demo-prøver: aldri produsentnavn som foto-kilde.
		for (const k of prøver) {
			const fv = forventningFor(k);
			if (!fv.erDemo) continue;
			const b = (feedPerId.get(k.parti.id) || {}).kortreist?.bilde;
			if (!b) continue;
			const stor = b.varianter.find((v) => v.navn === "stor");
			const meta = await sharp(curlRaw(stor.url).body).metadata();
			const xmp = (meta.xmp || Buffer.alloc(0)).toString("utf8");
			if (!/<photoshop:Source>Illustrasjonsfoto:/.test(xmp))
				fFeil.push(
					`«${k.produkt.navn}»: XMP photoshop:Source markerer ikke Illustrasjonsfoto`,
				);
			if (fv.meta.fotograf && !xmp.includes(fv.meta.fotograf))
				fFeil.push(
					`«${k.produkt.navn}»: XMP uten Pexels-fotografkreditt fra DB`,
				);
		}
		logg(
			"RUNTIME",
			fFeil.length === 0,
			"(f) illustrasjonsfoto korrekt merket i alt/feed/sidecar/XMP — aldri som ekte gårdsfoto",
			fFeil.length
				? `${fFeil.length} avvik; første 5: ${fFeil.slice(0, 5).join(" | ")}`
				: `${fSjekket} er_demo-varer merket sant i alle representasjoner (Pexels-kreditt fra DB)`,
		);
		if (fFeil.length) krav.f = false;
	} finally {
		if (jsonProsess && jsonProsess.pid) {
			try {
				process.kill(-jsonProsess.pid, "SIGTERM");
			} catch {
				try {
					jsonProsess.kill("SIGTERM");
				} catch {}
			}
		}
	}

	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const alle = Object.entries(krav);
	const feilet = alle.filter(([, ok]) => !ok).map(([k]) => k);
	console.log(
		`\n[verify-WEB-T52] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T52] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
