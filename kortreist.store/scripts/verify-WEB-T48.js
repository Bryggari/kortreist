#!/usr/bin/env node
/**
 * verify-WEB-T48.js — selv-verifisering for WEB-T48 (apps/json: appstillas +
 * lese-flate med content-negotiation + ACP-justert produktfeed, spec/06
 * §M1b/§M2/§M3/§M5/§M11). Alt kjører mot LOKAL Supabase-stack (byggespec
 * §11) — aldri hosted. Nøkler hentes runtime fra `supabase status` og
 * skrives ALDRI til logg/fil.
 *
 * Krav (ordre WEB-T48 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  lese-flate-lås: apps/json-rutene eksporterer KUN GET (ingen
 *       POST/PUT/PATCH/DELETE — skrivende handlinger er T49); rutene kaller
 *       @kortreist/core (adapter — ingen ny domenelogikk); core/agent-
 *       modulene (lesing/feed/jsonld/manifest) finnes og kaller core-
 *       funksjonene (prisInklMva/kjopbarMengde/angrerettStatus/avstandKm).
 *  (a)  RUNTIME  curl /katalog (rå HTTP, UTEN JS) → 200 application/json med
 *       FLATE poster der ALT er ferdig utregnet og == DB-avledning:
 *       pris inkl. 15 % mva, enhetspris (verdi + unitCode, kr/kg|L|stk),
 *       tilgjengelig (= mengde_tilgjengelig − mengde_reservert),
 *       proveny_andel/-prosent, angrerett-status (§22b/§§20–21 + jsonb-
 *       override), kanonisk kvalitetsklasse (A/B/E), maks_mengde, rabatt-%,
 *       selges_av, rik bilde_alt + illustrasjonsfoto-flagg, lovpålagt
 *       merking (Allergener alltid), verifikasjonsmetadata == DB-settet.
 *  (b)  RUNTIME  avstand ferdig utregnet for valgt felt: /katalog?felt=<id>
 *       gir avstand_km == haversine(feltets senterpunkt → hentested/
 *       produsentposisjon) avrundet til 1 desimal; ukjent felt → 400
 *       maskinlesbar feil med gyldige_felt.
 *  (c)  RUNTIME  /vare/{parti_id}: flat post == katalogposten; content-
 *       negotiation: Accept: application/ld+json → Product JSON-LD med
 *       hasMerchantReturnPolicy (NotPermitted for ferskvare), eligibleQuantity
 *       (maxValue == tilgjengelig) og UN/CEFACT unitCode.
 *  (d)  RUNTIME  /produsent/{id} (navn/sted/region == produsent_katalog-
 *       viewet; varer == DB-settet) og /sporing/{sporings_id} (poster ==
 *       sporingspost-tabellen, vare koblet) svarer flatt og ferdigberegnet.
 *  (e)  RUNTIME  ACP-feed: /feed.jsonl har én post per katalogvare; HVER
 *       linje validerer mot skjemaet servert på /feed.skjema.json; item_id-
 *       settet == DB-katalogen; pris i ISO-4217-format == DB-avledet;
 *       gzip-komprimerbar (Accept-Encoding: gzip → Content-Encoding: gzip,
 *       dekodet == ukomprimert).
 *  (f)  RUNTIME  stabile parti_id: to kall mot /katalog gir identisk
 *       parti_id-sekvens.
 *  (g)  RUNTIME  felles base: /katalog parti_id-sett == anon-RLS-DB-settet
 *       (NØYAKTIG samme join som app/web-katalogen — jf. verify-WEB-T05 (b)
 *       som beviser web == samme DB-sett → app == web == json).
 *  (h)  RUNTIME  tier-deklarasjon eksponert på /: tiers gulv→frontier,
 *       nivå T2 «aktiv» (handlingslaget finnes fra WEB-T49), T3 «aktiv»
 *       (MCP-adapteret finnes fra WEB-T50; §M9 holdt — /mcp svarer på
 *       samme origin), controlled vocabulary == core-enumene,
 *       endepunkt-listen == reelle ruter.
 *
 * SPEILING: format-/avlednings-repliker (prisInklMva, enhetspris-
 * normalisering, kanonisk klasse, angrerett-default, haversine, EWKB-parser)
 * er duplisert fra packages/core (domene/format/validering/geo/lesemodell)
 * slik at skriptet kjører under ren Node (CJS). Endres logikken i core, MÅ
 * speilingen her endres (samme konvensjon som verify-V3-T04).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T48.js
 * (Gjenbruk av kjørende server: VERIFY_JSON_URL=http://127.0.0.1:PORT
 *  hopper over build+start.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");

const ROT = path.resolve(__dirname, "..");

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
// curl — rå HTTP uten JS-kjøring (ordrekrav: «curl … uten JS»).
// Headere fanges via -D til temp-fil (Accept/Accept-Encoding støttes).
// ------------------------------------------------------------------
function curl(url, opts = {}) {
	const headerFil = path.join(
		os.tmpdir(),
		`t48-h-${process.pid}-${Math.random().toString(36).slice(2)}`,
	);
	const args = ["-s", "-S", "--max-time", "60", "-D", headerFil];
	for (const [k, v] of Object.entries(opts.headers || {})) {
		args.push("-H", `${k}: ${v}`);
	}
	if (opts.compressed) args.push("--compressed");
	args.push("-w", "\n__HTTP_STATUS__:%{http_code}", url);
	const r = spawnSync("curl", args, {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	let headere = {};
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
		fs.unlinkSync(headerFil);
	} catch {
		headere = {};
	}
	return {
		ok: r.status === 0 && m !== null,
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
		headere,
		feil: r.stderr || "",
	};
}

function curlJson(url, opts = {}) {
	const r = curl(url, opts);
	let data = null;
	try {
		data = JSON.parse(r.body);
	} catch (e) {
		return { ...r, data: null, parsefeil: String(e.message || e) };
	}
	return { ...r, data };
}

// ------------------------------------------------------------------
// SPEILING av core-avledninger (se filhodet).
// ------------------------------------------------------------------
const MVA_VARE = 0.15;
const prisInklMva = (grunnlag) => Math.round(Number(grunnlag) * (1 + MVA_VARE));

const UNITCODE_FOR_ENHET = {
	kg: "KGM",
	g: "GRM",
	l: "LTR",
	ml: "MLT",
	stk: "H87",
};

function enhetsprisNormalisert(belop, enhet) {
	let verdi;
	let per;
	switch (enhet) {
		case "kg":
			verdi = belop;
			per = "kg";
			break;
		case "g":
			verdi = belop * 1000;
			per = "kg";
			break;
		case "l":
			verdi = belop;
			per = "L";
			break;
		case "ml":
			verdi = belop * 1000;
			per = "L";
			break;
		default:
			verdi = belop;
			per = "stk";
	}
	const unit_code = per === "kg" ? "KGM" : per === "L" ? "LTR" : "H87";
	return { verdi: Math.round(verdi * 100) / 100, per, unit_code };
}

function kanoniskKlasse(klasse) {
	if (klasse === "A" || klasse === "1_kurant") return "A";
	if (klasse === "B") return "B";
	if (klasse === "E" || klasse === "2_ukurant") return "E";
	return null;
}

const FERSKVARE_KATEGORIER = [
	"gronnsaker",
	"frukt_baer",
	"egg",
	"fisk_sjomat",
	"kjott",
	"meieri_ost",
	"reddet_mat",
];
const ANGRERETT_STATUSER = ["unntatt_ferskvare", "angrerett_14_dager"];

function angrerettStatus(kategori, juridiskStatusJson) {
	let override;
	if (
		juridiskStatusJson &&
		typeof juridiskStatusJson === "object" &&
		!Array.isArray(juridiskStatusJson) &&
		typeof juridiskStatusJson.angrerett === "string"
	) {
		override = juridiskStatusJson.angrerett;
	}
	if (override && ANGRERETT_STATUSER.includes(override)) return override;
	return FERSKVARE_KATEGORIER.includes(kategori)
		? "unntatt_ferskvare"
		: "angrerett_14_dager";
}

function kjopbarMengde(parti) {
	return Math.max(
		0,
		Number(parti.mengde_tilgjengelig) - Number(parti.mengde_reservert),
	);
}

function rabattProsent(parti) {
	const o = parti.ordinaer_pris === null ? null : Number(parti.ordinaer_pris);
	const g = Number(parti.pris_grunnlag);
	if (!o || o <= g) return null;
	return Math.round((1 - g / o) * 100);
}

function allergenTekst(allergener) {
	const rensket = (allergener || [])
		.map((a) => String(a).trim())
		.filter((a) => a.length > 0);
	const reelle = rensket.filter((a) => a.toLowerCase() !== "ingen");
	if (reelle.length > 0) return `Inneholder: ${reelle.join(", ")}`;
	if (rensket.length > 0)
		return "Ingen merkepliktige allergener (bekreftet av produsent)";
	return "Ikke oppgitt av produsent — har du allergi, kontakt produsenten før kjøp";
}

// hex-EWKB → {lat, lon} (speil av lesemodell.lokasjonTilLatLon).
function lokasjonTilLatLon(geo) {
	if (typeof geo !== "string" || !/^[0-9a-fA-F]{42,}$/.test(geo)) return null;
	const bytes = Buffer.from(geo, "hex");
	const syn = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	const littleEndian = bytes[0] === 1;
	const type = syn.getUint32(1, littleEndian);
	const harSrid = (type & 0x20000000) !== 0;
	if ((type & 0xff) !== 1) return null;
	const start = harSrid ? 9 : 5;
	if (bytes.length < start + 16) return null;
	const lon = syn.getFloat64(start, littleEndian);
	const lat = syn.getFloat64(start + 8, littleEndian);
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
	return { lat, lon };
}

// Haversine (speil av geo/avstand.ts).
const JORDRADIUS_KM = 6371.0088;
function avstandKm(lat1, lon1, lat2, lon2) {
	const rad = Math.PI / 180;
	const dLat = (lat2 - lat1) * rad;
	const dLon = (lon2 - lon1) * rad;
	const a =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
	return 2 * JORDRADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

// ------------------------------------------------------------------
// Mini JSON-Schema-validator (delsettet skjemaet bruker: type/required/
// properties/enum/pattern/items). Returnerer liste av feil med sti.
// ------------------------------------------------------------------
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
	if (verdi === null) return; // null godkjent av type-sjekken over
	if (skjema.enum && !skjema.enum.some((e) => e === verdi)) {
		feil.push(`${sti}: verdi ${JSON.stringify(verdi)} ikke i enum`);
	}
	if (skjema.pattern && typeof verdi === "string") {
		if (!new RegExp(skjema.pattern).test(verdi))
			feil.push(`${sti}: «${verdi}» matcher ikke ${skjema.pattern}`);
	}
	if (skjema.required && typeof verdi === "object" && !Array.isArray(verdi)) {
		for (const navn of skjema.required) {
			if (!(navn in verdi)) feil.push(`${sti}: mangler påkrevd felt ${navn}`);
		}
	}
	if (skjema.properties && typeof verdi === "object" && !Array.isArray(verdi)) {
		for (const [navn, undersSkjema] of Object.entries(skjema.properties)) {
			if (navn in verdi)
				validerMotSkjema(verdi[navn], undersSkjema, `${sti}.${navn}`, feil);
		}
	}
	if (skjema.items && Array.isArray(verdi)) {
		verdi.forEach((el, i) =>
			validerMotSkjema(el, skjema.items, `${sti}[${i}]`, feil),
		);
	}
}

// ------------------------------------------------------------------
// Lokal stack (runtime-nøkler) + anon-DB-snapshot (samme join som app/web).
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
	const [produktRes, partiRes, feltRes, verifRes] = await Promise.all([
		sb.from("produkt").select("*, produsent:produsent_katalog(*)"),
		sb.from("parti").select("*").eq("status", "pakket"),
		sb.from("nedslagsfelt").select("*"),
		sb.from("verifikasjonsmetadata").select("*"),
	]);
	for (const [navn, res] of [
		["produkt", produktRes],
		["parti", partiRes],
		["nedslagsfelt", feltRes],
		["verifikasjonsmetadata", verifRes],
	]) {
		if (res.error) throw new Error(`${navn}: ${res.error.message}`);
	}
	// Join-speil av core hentBerikedePartier: kun partier med produkt OG
	// produsent i katalog-viewet (samme regel som app/web — kanon §18.5).
	const produktPerId = new Map();
	for (const p of produktRes.data || []) {
		if (p.produsent && p.produsent.id && p.produsent.navn)
			produktPerId.set(p.id, p);
	}
	const katalog = (partiRes.data || [])
		.filter((t) => produktPerId.has(t.produkt_id))
		.map((t) => ({ parti: t, produkt: produktPerId.get(t.produkt_id) }));
	return {
		sb,
		katalog,
		felter: feltRes.data || [],
		verifikasjoner: verifRes.data || [],
	};
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4500) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4410–4500"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

// ------------------------------------------------------------------
// (s1) STATISK: lese-flate-lås + adapter-disiplin
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];

	// apps/json-stillaset finnes.
	const stillas = [
		"apps/json/package.json",
		"apps/json/next.config.ts",
		"apps/json/tsconfig.json",
		"apps/json/src/lib/klient.ts",
		"apps/json/src/lib/svar.ts",
	];
	for (const rel of stillas) {
		if (!fs.existsSync(path.join(ROT, rel))) feil.push(`${rel}: mangler`);
	}

	// Lese-ruter: KUN GET; kaller core/agent eller lokale lib-adaptere.
	const ruteFiler = [
		"apps/json/src/app/route.ts",
		"apps/json/src/app/katalog/route.ts",
		"apps/json/src/app/vare/[parti_id]/route.ts",
		"apps/json/src/app/produsent/[produsent_id]/route.ts",
		"apps/json/src/app/sporing/[sporings_id]/route.ts",
		"apps/json/src/app/feed.jsonl/route.ts",
		"apps/json/src/app/feed.skjema.json/route.ts",
	];
	const SKRIVEVERB = /export\s+(async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/;
	for (const rel of ruteFiler) {
		const sti = path.join(ROT, rel);
		if (!fs.existsSync(sti)) {
			feil.push(`${rel}: mangler`);
			continue;
		}
		const innhold = fs.readFileSync(sti, "utf8");
		if (SKRIVEVERB.test(innhold))
			feil.push(`${rel}: eksporterer skrivende HTTP-verb (scope-lås: T49)`);
		if (!/export\s+(async\s+)?function\s+GET\b/.test(innhold))
			feil.push(`${rel}: mangler GET-handler`);
		if (
			rel !== "apps/json/src/app/route.ts" &&
			!innhold.includes("@kortreist/core/agent/")
		)
			feil.push(`${rel}: kaller ikke @kortreist/core/agent (adapter-krav)`);
	}

	// Core/agent-modulene finnes og KALLER core (ingen ny domenelogikk):
	// flat serialisering skal bruke core-funksjonene, ikke egen regning.
	const lesingSti = path.join(ROT, "packages/core/agent/lesing.ts");
	if (!fs.existsSync(lesingSti)) {
		feil.push("packages/core/agent/lesing.ts: mangler");
	} else {
		const lesing = fs.readFileSync(lesingSti, "utf8");
		for (const fn of [
			"prisInklMva",
			"kjopbarMengde",
			"angrerettStatus",
			"allergenVisning",
			"lovpaalagtMerking",
			"rabattProsent",
			"avstandKm",
			"senterpunktFor",
			"hentBerikedePartier",
			"hentBeriketParti",
			"hentProdusentMedPartier",
			"hentSporing",
		]) {
			if (!lesing.includes(fn))
				feil.push(`core/agent/lesing.ts: bruker ikke core-${fn}`);
		}
	}
	for (const rel of [
		"packages/core/agent/feed.ts",
		"packages/core/agent/jsonld.ts",
		"packages/core/agent/manifest.ts",
	]) {
		if (!fs.existsSync(path.join(ROT, rel))) feil.push(`${rel}: mangler`);
	}

	if (feil.length) {
		logg(
			"STATISK",
			false,
			"(s1) lese-flate-lås + adapter-disiplin",
			feil.join(" | "),
		);
		return false;
	}
	logg(
		"STATISK",
		true,
		"(s1) lese-flate-lås + adapter-disiplin",
		`${ruteFiler.length} ruter kun GET via @kortreist/core/agent; core/agent kaller core-funksjonene`,
	);
	return true;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = {
		s1: true,
		a: true,
		b: true,
		c: true,
		d: true,
		e: true,
		f: true,
		g: true,
		h: true,
	};
	let jsonProsess = null;

	krav.s1 = sjekkStatisk();

	// ---------- lokal stack + DB-snapshot ----------
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	const altFeil = () =>
		oppsummerOgAvslutt({
			...krav,
			a: false,
			b: false,
			c: false,
			d: false,
			e: false,
			f: false,
			g: false,
			h: false,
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

	let db = null;
	try {
		db = await hentDbSnapshot(apiUrl, anonNøkkel);
	} catch (e) {
		logg("RUNTIME", false, "DB-snapshot (anon-RLS)", String(e.message || e));
		altFeil();
		return;
	}
	if (db.katalog.length === 0) {
		logg(
			"RUNTIME",
			false,
			"DB-katalog",
			"0 pakkede partier — reseed lokal stack",
		);
		altFeil();
		return;
	}

	try {
		// ---------- server: gjenbruk (VERIFY_JSON_URL) eller build+start ----------
		let basisUrl = process.env.VERIFY_JSON_URL || null;
		if (!basisUrl) {
			const jsonEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "json", "build"], {
				env: jsonEnv,
			});
			if (bygg.kode !== 0) {
				logg("RUNTIME", false, "next build (apps/json)", bygg.ut.slice(-2500));
				altFeil();
				return;
			}
			const port = await ledigPort(4410);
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

		// Vent på server.
		const frist = Date.now() + 90 * 1000;
		let klar = false;
		while (Date.now() < frist) {
			const r = curl(`${basisUrl}/`);
			if (r.ok && r.status === 200) {
				klar = true;
				break;
			}
			await pause(1500);
		}
		if (!klar) {
			logg("RUNTIME", false, "apps/json svarer", `${basisUrl}/ ga ikke 200`);
			altFeil();
			return;
		}

		// Verifikasjons-oppslag per eier (til (a)).
		const verifPerEier = new Map();
		for (const v of db.verifikasjoner) {
			const liste = verifPerEier.get(v.eier_id) || [];
			liste.push(v);
			verifPerEier.set(v.eier_id, liste);
		}
		const verifNøkkel = (v) => `${v.ordning}|${v.ekstern_id ?? ""}|${v.status}`;

		// ---------- (a) /katalog: flate, ferdigberegnede poster == DB ----------
		const katSvar = curlJson(`${basisUrl}/katalog`);
		const aFeil = [];
		let postPerParti = new Map();
		if (!katSvar.ok || katSvar.status !== 200 || !katSvar.data) {
			aFeil.push(
				`curl /katalog → status=${katSvar.status} ${katSvar.parsefeil || ""}`,
			);
		} else {
			if (!/application\/json/.test(katSvar.headere["content-type"] || ""))
				aFeil.push(
					`content-type=${katSvar.headere["content-type"]} != application/json`,
				);
			if (/<script|<html/i.test(katSvar.body))
				aFeil.push("svaret inneholder HTML/JS — ikke ren JSON");
			const poster = katSvar.data.varer || [];
			postPerParti = new Map(poster.map((p) => [p.parti_id, p]));
			if (katSvar.data.antall !== db.katalog.length)
				aFeil.push(`antall=${katSvar.data.antall} != DB=${db.katalog.length}`);

			let okPoster = 0;
			let eksempel = "";
			for (const { parti, produkt } of db.katalog) {
				const post = postPerParti.get(parti.id);
				if (!post) {
					aFeil.push(`parti ${parti.id.slice(0, 8)}…: mangler i /katalog`);
					continue;
				}
				const mangler = [];
				const inkl = prisInklMva(parti.pris_grunnlag);
				if (post.pris_inkl_mva !== inkl)
					mangler.push(`pris_inkl_mva ${post.pris_inkl_mva}!=${inkl}`);
				if (post.pris_eks_mva !== Number(parti.pris_grunnlag))
					mangler.push(
						`pris_eks_mva ${post.pris_eks_mva}!=${parti.pris_grunnlag}`,
					);
				if (post.mva_sats !== MVA_VARE) mangler.push("mva_sats");
				if (post.valuta !== "NOK") mangler.push("valuta");
				const enh = enhetsprisNormalisert(inkl, produkt.enhet);
				if (
					!post.enhetspris ||
					post.enhetspris.verdi !== enh.verdi ||
					post.enhetspris.per !== enh.per ||
					post.enhetspris.unit_code !== enh.unit_code
				)
					mangler.push(
						`enhetspris ${JSON.stringify(post.enhetspris)}!=${JSON.stringify(enh)}`,
					);
				if (post.salgsenhet_unit_code !== UNITCODE_FOR_ENHET[produkt.enhet])
					mangler.push("salgsenhet_unit_code");
				const ledig = kjopbarMengde(parti);
				if (post.tilgjengelig !== ledig)
					mangler.push(`tilgjengelig ${post.tilgjengelig}!=${ledig}`);
				if (post.maks_mengde !== ledig) mangler.push("maks_mengde");
				if (post.proveny_andel !== Number(parti.proveny_andel))
					mangler.push("proveny_andel");
				if (
					post.proveny_prosent !== Math.round(Number(parti.proveny_andel) * 100)
				)
					mangler.push("proveny_prosent");
				const angre = angrerettStatus(
					produkt.kategori,
					produkt.juridisk_status,
				);
				if (post.angrerett !== angre)
					mangler.push(`angrerett ${post.angrerett}!=${angre}`);
				if (!post.angrerett_etikett || !post.angrerett_forklaring)
					mangler.push("angrerett-etikett/forklaring");
				if (post.kvalitetsklasse !== kanoniskKlasse(parti.kvalitetsklasse))
					mangler.push("kvalitetsklasse");
				if (post.rabatt_prosent !== rabattProsent(parti))
					mangler.push("rabatt_prosent");
				const forventetSelges =
					parti.selger_av_rekord === "kortreist"
						? "Kortreist (næringsdrivende)"
						: `${produkt.produsent.navn}${produkt.produsent.naeringsdrivende ? " (næringsdrivende)" : ""}`;
				if (post.selges_av !== forventetSelges) mangler.push("selges_av");
				if (post.allergener_tekst !== allergenTekst(produkt.allergener))
					mangler.push("allergener_tekst");
				if (
					!Array.isArray(post.merking) ||
					!post.merking.some((m) => m.etikett === "Allergener")
				)
					mangler.push("merking (Allergener-etikett)");
				if (produkt.bilde_url) {
					if (!post.bilde_alt || post.bilde_alt.length < 20)
						mangler.push("bilde_alt (rik beskrivelse)");
					const erDemo =
						!!produkt.bilde_meta &&
						typeof produkt.bilde_meta === "object" &&
						produkt.bilde_meta.er_demo === true;
					if (post.illustrasjonsfoto !== erDemo)
						mangler.push("illustrasjonsfoto-flagg");
					if (erDemo && !/Illustrasjonsfoto/.test(post.bilde_alt || ""))
						mangler.push("bilde_alt mangler illustrasjonsfoto-merking");
				}
				const forventetVerif = [
					...(verifPerEier.get(produkt.produsent.id) || []),
					...(verifPerEier.get(produkt.id) || []),
				]
					.map(verifNøkkel)
					.sort();
				const faktiskVerif = (post.verifikasjoner || [])
					.map(verifNøkkel)
					.sort();
				if (JSON.stringify(forventetVerif) !== JSON.stringify(faktiskVerif))
					mangler.push("verifikasjoner != DB-settet");
				if (post.sporings_id !== parti.sporings_id) mangler.push("sporings_id");
				if (!post.kjops_url || !post.kjops_url.includes(parti.id))
					mangler.push("kjops_url");

				if (mangler.length) {
					aFeil.push(
						`«${produkt.navn}» (${parti.id.slice(0, 8)}…): ${mangler.join(", ")}`,
					);
				} else {
					okPoster++;
					if (!eksempel)
						eksempel = `«${produkt.navn}»: ${post.pris_inkl_mva} NOK inkl. mva, ${post.enhetspris.verdi} kr/${post.enhetspris.per}, ${post.tilgjengelig} tilgjengelig, ${post.proveny_prosent} % proveny, ${post.angrerett}`;
				}
			}
			if (aFeil.length === 0 && okPoster > 0) {
				logg(
					"RUNTIME",
					true,
					"(a) /katalog: flate, ferdigberegnede poster == DB-avledning",
					`${okPoster}/${db.katalog.length} poster verifisert (f.eks. ${eksempel})`,
				);
			}
		}
		if (aFeil.length) {
			logg(
				"RUNTIME",
				false,
				"(a) /katalog: flate, ferdigberegnede poster == DB-avledning",
				`${aFeil.length} avvik; første 5: ${aFeil.slice(0, 5).join(" | ")}`,
			);
			krav.a = false;
		}

		// ---------- (b) avstand for valgt felt + maskinlesbar felt-feil ----------
		const bFeil = [];
		const feltMedSenter = db.felter.find(
			(f) => lokasjonTilLatLon(f.senterpunkt) !== null,
		);
		if (!feltMedSenter) {
			bFeil.push("ingen nedslagsfelt med senterpunkt i DB (seed mangler?)");
		} else {
			const senter = lokasjonTilLatLon(feltMedSenter.senterpunkt);
			const feltSvar = curlJson(`${basisUrl}/katalog?felt=${feltMedSenter.id}`);
			if (!feltSvar.ok || feltSvar.status !== 200 || !feltSvar.data) {
				bFeil.push(`?felt=… → status=${feltSvar.status}`);
			} else {
				if (!feltSvar.data.felt || feltSvar.data.felt.id !== feltMedSenter.id)
					bFeil.push("felt-objektet mangler/feil i svaret");
				let medAvstand = 0;
				for (const { parti, produkt } of db.katalog) {
					const post = (feltSvar.data.varer || []).find(
						(p) => p.parti_id === parti.id,
					);
					if (!post) {
						bFeil.push(
							`parti ${parti.id.slice(0, 8)}…: mangler i felt-katalog`,
						);
						continue;
					}
					const til =
						lokasjonTilLatLon(parti.lokasjon_geo) ||
						lokasjonTilLatLon(produkt.produsent.lokasjon_geo);
					const forventet = til
						? Math.round(
								avstandKm(senter.lat, senter.lon, til.lat, til.lon) * 10,
							) / 10
						: null;
					if (post.avstand_km !== forventet) {
						bFeil.push(
							`«${produkt.navn}»: avstand_km ${post.avstand_km} != ${forventet}`,
						);
					} else if (forventet !== null) {
						medAvstand++;
					}
					if (
						forventet !== null &&
						post.avstand_fra_felt !== feltMedSenter.navn
					)
						bFeil.push(`«${produkt.navn}»: avstand_fra_felt`);
				}
				if (medAvstand === 0)
					bFeil.push("ingen vare fikk utregnet avstand (geo-data mangler?)");
				if (bFeil.length === 0) {
					logg(
						"RUNTIME",
						true,
						"(b) avstand ferdig utregnet for valgt felt",
						`${medAvstand}/${db.katalog.length} varer med avstand_km == haversine(${feltMedSenter.navn}-senter → hentested), 1 desimal`,
					);
				}
			}
		}
		const ukjentFelt = curlJson(
			`${basisUrl}/katalog?felt=00000000-0000-0000-0000-000000000000`,
		);
		if (
			ukjentFelt.status !== 400 ||
			!ukjentFelt.data ||
			ukjentFelt.data.feil !== "ukjent_felt" ||
			!Array.isArray(ukjentFelt.data.gyldige_felt)
		) {
			bFeil.push(
				`ukjent felt ga ikke maskinlesbar 400 ukjent_felt+gyldige_felt (status=${ukjentFelt.status})`,
			);
		}
		if (bFeil.length) {
			logg(
				"RUNTIME",
				false,
				"(b) avstand ferdig utregnet for valgt felt",
				`${bFeil.length} avvik; første 5: ${bFeil.slice(0, 5).join(" | ")}`,
			);
			krav.b = false;
		}

		// ---------- (c) /vare/{id} + content-negotiation ----------
		const cFeil = [];
		const prøver = [
			db.katalog[0],
			db.katalog[Math.floor(db.katalog.length / 2)],
			db.katalog[db.katalog.length - 1],
		];
		for (const { parti, produkt } of prøver) {
			const flat = curlJson(`${basisUrl}/vare/${parti.id}`);
			if (!flat.ok || flat.status !== 200 || !flat.data) {
				cFeil.push(`/vare/${parti.id.slice(0, 8)}… → status=${flat.status}`);
				continue;
			}
			const katalogPost = postPerParti.get(parti.id);
			// Samme ferdigberegnede post som i katalogen (avstandsfeltene er
			// kontekst — null uten ?felt begge steder). Verifikasjons-listen
			// sorteres før sammenligning: katalogen batch-laster (produsent-
			// så produkt-eide), enkeltoppslaget leser begge i én ordnet
			// spørring — samme SETT, rekkefølge er ikke kontrakt.
			const normaliser = (p) => ({
				...p,
				verifikasjoner: [...(p.verifikasjoner || [])].sort((x, y) =>
					verifNøkkel(x).localeCompare(verifNøkkel(y)),
				),
			});
			if (
				katalogPost &&
				JSON.stringify(normaliser(flat.data)) !==
					JSON.stringify(normaliser(katalogPost))
			)
				cFeil.push(`/vare/${parti.id.slice(0, 8)}…: post != katalogposten`);

			const ld = curlJson(`${basisUrl}/vare/${parti.id}`, {
				headers: { Accept: "application/ld+json" },
			});
			if (!ld.ok || ld.status !== 200 || !ld.data) {
				cFeil.push(`ld+json /vare/${parti.id.slice(0, 8)}… → ${ld.status}`);
				continue;
			}
			if (!/application\/ld\+json/.test(ld.headere["content-type"] || ""))
				cFeil.push("ld+json: feil content-type (content-neg virker ikke)");
			if (ld.data["@type"] !== "Product")
				cFeil.push(`ld+json: @type=${ld.data["@type"]}`);
			const offers = ld.data.offers || {};
			const angre = angrerettStatus(produkt.kategori, produkt.juridisk_status);
			const forventetPolicy =
				angre === "unntatt_ferskvare"
					? "https://schema.org/MerchantReturnNotPermitted"
					: "https://schema.org/MerchantReturnFiniteReturnWindow";
			if (
				!offers.hasMerchantReturnPolicy ||
				offers.hasMerchantReturnPolicy.returnPolicyCategory !== forventetPolicy
			)
				cFeil.push(
					`«${produkt.navn}»: hasMerchantReturnPolicy != ${forventetPolicy}`,
				);
			if (
				!offers.eligibleQuantity ||
				offers.eligibleQuantity.maxValue !== kjopbarMengde(parti) ||
				offers.eligibleQuantity.unitCode !== UNITCODE_FOR_ENHET[produkt.enhet]
			)
				cFeil.push(`«${produkt.navn}»: eligibleQuantity maxValue/unitCode`);
			if (offers.price !== prisInklMva(parti.pris_grunnlag))
				cFeil.push(`«${produkt.navn}»: Offer.price != pris inkl. mva`);
		}
		const ukjentVare = curlJson(
			`${basisUrl}/vare/00000000-0000-0000-0000-000000000000`,
		);
		if (
			ukjentVare.status !== 404 ||
			(ukjentVare.data || {}).feil !== "ukjent_vare"
		)
			cFeil.push("ukjent vare ga ikke maskinlesbar 404 ukjent_vare");
		logg(
			"RUNTIME",
			cFeil.length === 0,
			"(c) /vare: flat post + content-neg (ld+json m/ returpolicy, eligibleQuantity, unitCode)",
			cFeil.length
				? cFeil.slice(0, 5).join(" | ")
				: `${prøver.length} varer: flat == katalogpost; ld+json med hasMerchantReturnPolicy/eligibleQuantity/unitCode == DB-avledning; 404 maskinlesbar`,
		);
		if (cFeil.length) krav.c = false;

		// ---------- (d) /produsent + /sporing ----------
		const dFeil = [];
		const prøveProdusenter = [
			...new Map(
				db.katalog.map(({ produkt }) => [
					produkt.produsent.id,
					produkt.produsent,
				]),
			).values(),
		].slice(0, 2);
		for (const produsent of prøveProdusenter) {
			const svar = curlJson(`${basisUrl}/produsent/${produsent.id}`);
			if (!svar.ok || svar.status !== 200 || !svar.data) {
				dFeil.push(`/produsent/${produsent.id.slice(0, 8)}… → ${svar.status}`);
				continue;
			}
			if (svar.data.navn !== produsent.navn) dFeil.push("produsent.navn");
			if (svar.data.sted !== (produsent.sted ?? ""))
				dFeil.push("produsent.sted");
			if (svar.data.region !== (produsent.region ?? ""))
				dFeil.push("produsent.region");
			const dbVarer = db.katalog.filter(
				({ produkt }) => produkt.produsent.id === produsent.id,
			);
			if (
				svar.data.antall_varer !== dbVarer.length ||
				(svar.data.varer || []).length !== dbVarer.length
			)
				dFeil.push(
					`produsent ${produsent.navn}: antall_varer ${svar.data.antall_varer} != DB ${dbVarer.length}`,
				);
			const forventetVerif = (verifPerEier.get(produsent.id) || [])
				.map(verifNøkkel)
				.sort();
			const faktiskVerif = (svar.data.verifikasjoner || [])
				.map(verifNøkkel)
				.sort();
			if (JSON.stringify(forventetVerif) !== JSON.stringify(faktiskVerif))
				dFeil.push(`produsent ${produsent.navn}: verifikasjoner != DB`);
		}
		// Sporing: én vare med kjent sporings_id + DB-kjeden.
		const sporParti = db.katalog[0].parti;
		const sporSvar = curlJson(`${basisUrl}/sporing/${sporParti.sporings_id}`);
		if (!sporSvar.ok || sporSvar.status !== 200 || !sporSvar.data) {
			dFeil.push(`/sporing/${sporParti.sporings_id} → ${sporSvar.status}`);
		} else {
			if (sporSvar.data.parti_id !== sporParti.id)
				dFeil.push("sporing.parti_id != DB");
			const posterRes = await db.sb
				.from("sporingspost")
				.select("sekvens, hendelse")
				.eq("parti_id", sporParti.id)
				.order("tid_server", { ascending: true })
				.order("sekvens", { ascending: true });
			if (posterRes.error) {
				dFeil.push(`sporingspost: ${posterRes.error.message}`);
			} else {
				const dbPoster = posterRes.data || [];
				if (sporSvar.data.antall_poster !== dbPoster.length)
					dFeil.push(
						`sporing.antall_poster ${sporSvar.data.antall_poster} != DB ${dbPoster.length}`,
					);
				dbPoster.forEach((p, i) => {
					const api = (sporSvar.data.poster || [])[i];
					if (!api || api.hendelse !== p.hendelse)
						dFeil.push(`sporing.poster[${i}].hendelse`);
				});
			}
			if (!sporSvar.data.vare || sporSvar.data.vare.parti_id !== sporParti.id)
				dFeil.push("sporing.vare ikke koblet til partiet");
			if (typeof sporSvar.data.kjolekjede_ubrutt !== "boolean")
				dFeil.push("sporing.kjolekjede_ubrutt mangler");
		}
		const ukjentSporing = curlJson(`${basisUrl}/sporing/finnes-ikke-123`);
		if (
			ukjentSporing.status !== 404 ||
			(ukjentSporing.data || {}).feil !== "ukjent_sporing"
		)
			dFeil.push("ukjent sporing ga ikke maskinlesbar 404");
		logg(
			"RUNTIME",
			dFeil.length === 0,
			"(d) /produsent + /sporing: flate poster == DB",
			dFeil.length
				? dFeil.slice(0, 5).join(" | ")
				: `${prøveProdusenter.length} produsenter (navn/sted/region/varer/verifikasjoner == view/DB) + sporing (kjede == sporingspost, vare koblet)`,
		);
		if (dFeil.length) krav.d = false;

		// ---------- (e) ACP-feed: skjema-validering + gzip ----------
		const eFeil = [];
		const skjemaSvar = curlJson(`${basisUrl}/feed.skjema.json`);
		const feedSvar = curl(`${basisUrl}/feed.jsonl`);
		if (!skjemaSvar.ok || skjemaSvar.status !== 200 || !skjemaSvar.data) {
			eFeil.push(`/feed.skjema.json → ${skjemaSvar.status}`);
		}
		if (!feedSvar.ok || feedSvar.status !== 200) {
			eFeil.push(`/feed.jsonl → ${feedSvar.status}`);
		}
		if (eFeil.length === 0) {
			if (!/application\/jsonl/.test(feedSvar.headere["content-type"] || ""))
				eFeil.push(`feed content-type=${feedSvar.headere["content-type"]}`);
			const linjer = feedSvar.body.split("\n").filter((l) => l.trim());
			if (linjer.length !== db.katalog.length)
				eFeil.push(`feed-linjer ${linjer.length} != DB ${db.katalog.length}`);
			const feedIder = new Set();
			linjer.forEach((linje, i) => {
				let post;
				try {
					post = JSON.parse(linje);
				} catch {
					eFeil.push(`linje ${i + 1}: parser ikke som JSON`);
					return;
				}
				feedIder.add(post.item_id);
				const skjemaFeil = [];
				validerMotSkjema(post, skjemaSvar.data, `linje ${i + 1}`, skjemaFeil);
				eFeil.push(...skjemaFeil);
			});
			// item_id-sett == DB-katalogen + pris == DB-avledet (stikkprøver alle).
			const partiPerId = new Map(db.katalog.map((k) => [k.parti.id, k]));
			for (const id of feedIder)
				if (!partiPerId.has(id)) eFeil.push(`feed-id ikke i DB: ${id}`);
			for (const { parti } of db.katalog)
				if (!feedIder.has(parti.id))
					eFeil.push(`DB-parti mangler i feed: ${parti.id.slice(0, 8)}…`);
			for (const linje of linjer) {
				let post;
				try {
					post = JSON.parse(linje);
				} catch {
					continue;
				}
				const k = partiPerId.get(post.item_id);
				if (!k) continue;
				const ordinaer =
					k.parti.ordinaer_pris === null ? null : Number(k.parti.ordinaer_pris);
				const rabatt = rabattProsent(k.parti);
				const forventetPris =
					rabatt !== null && ordinaer !== null
						? `${prisInklMva(ordinaer).toFixed(2)} NOK`
						: `${prisInklMva(k.parti.pris_grunnlag).toFixed(2)} NOK`;
				if (post.price !== forventetPris)
					eFeil.push(
						`feed «${post.title}»: price ${post.price} != ${forventetPris}`,
					);
				if (rabatt !== null) {
					const forventetSale = `${prisInklMva(k.parti.pris_grunnlag).toFixed(2)} NOK`;
					if (post.sale_price !== forventetSale)
						eFeil.push(`feed «${post.title}»: sale_price != ${forventetSale}`);
				}
				const ledig = kjopbarMengde(k.parti);
				const forventetTilgjengelig = ledig > 0 ? "in_stock" : "out_of_stock";
				if (post.availability !== forventetTilgjengelig)
					eFeil.push(`feed «${post.title}»: availability`);
				if (post.kortreist.tilgjengelig !== ledig)
					eFeil.push(`feed «${post.title}»: kortreist.tilgjengelig`);
			}
			// gzip-komprimerbar.
			const gz = curl(`${basisUrl}/feed.jsonl`, {
				headers: { "Accept-Encoding": "gzip" },
				compressed: true,
			});
			if (!/gzip/.test(gz.headere["content-encoding"] || ""))
				eFeil.push(
					`gzip: content-encoding=${gz.headere["content-encoding"] || "(mangler)"}`,
				);
			else if (gz.body !== feedSvar.body)
				eFeil.push("gzip: dekodet innhold != ukomprimert feed");
		}
		logg(
			"RUNTIME",
			eFeil.length === 0,
			"(e) ACP-feed (.jsonl) validerer mot servert skjema + gzip",
			eFeil.length
				? `${eFeil.length} avvik; første 5: ${eFeil.slice(0, 5).join(" | ")}`
				: `${db.katalog.length} linjer skjema-validert; item_id-sett == DB; ISO-4217-pris == DB-avledet; gzip dekodet == ukomprimert`,
		);
		if (eFeil.length) krav.e = false;

		// ---------- (f) stabile parti_id over to kall ----------
		const kall1 = curlJson(`${basisUrl}/katalog`);
		await pause(300);
		const kall2 = curlJson(`${basisUrl}/katalog`);
		const fFeil = [];
		if (!kall1.data || !kall2.data) {
			fFeil.push("to kall mot /katalog feilet");
		} else {
			const ider1 = (kall1.data.varer || []).map((p) => p.parti_id).join(",");
			const ider2 = (kall2.data.varer || []).map((p) => p.parti_id).join(",");
			if (!ider1) fFeil.push("tomt id-sett");
			if (ider1 !== ider2)
				fFeil.push("parti_id-sekvensen endret seg mellom kall");
		}
		logg(
			"RUNTIME",
			fFeil.length === 0,
			"(f) stabile parti_id over to kall",
			fFeil.length
				? fFeil.join(" | ")
				: `${(kall1.data.varer || []).length} id-er identiske (og == DB-uuid-er)`,
		);
		if (fFeil.length) krav.f = false;

		// ---------- (g) felles base: samme katalog som app/web ----------
		const gFeil = [];
		if (postPerParti.size > 0) {
			const dbIder = new Set(db.katalog.map(({ parti }) => parti.id));
			for (const id of postPerParti.keys())
				if (!dbIder.has(id)) gFeil.push(`json-vare ikke i DB-settet: ${id}`);
			for (const id of dbIder)
				if (!postPerParti.has(id))
					gFeil.push(`DB-vare mangler i json: ${id.slice(0, 8)}…`);
		} else {
			gFeil.push("ingen poster å sammenligne");
		}
		logg(
			"RUNTIME",
			gFeil.length === 0,
			"(g) felles base: /katalog == anon-RLS-DB-settet (samme join som app/web)",
			gFeil.length
				? gFeil.slice(0, 5).join(" | ")
				: `${postPerParti.size} parti_id identiske med DB-katalogen (web == samme sett, jf. verify-WEB-T05 (b))`,
		);
		if (gFeil.length) krav.g = false;

		// ---------- (h) tier-deklarasjon + manifest ----------
		const hFeil = [];
		const man = curlJson(`${basisUrl}/`);
		if (!man.ok || man.status !== 200 || !man.data) {
			hFeil.push(`/ → status=${man.status}`);
		} else {
			const tierIder = (man.data.tiers || []).map((t) => t.id);
			for (const id of ["gulv", "lav_mid", "mid", "frontier"])
				if (!tierIder.includes(id)) hFeil.push(`tier ${id} mangler`);
			const nivåer = man.data.nivaer || [];
			// T2 «aktiv» fra WEB-T49 (handlingslaget finnes); T3 (MCP) «aktiv»
			// fra WEB-T50 (/mcp svarer på samme origin — §M9 holdt: kun reelle
			// endepunkt annonseres).
			for (const [id, status] of [
				["T0", "aktiv"],
				["T1", "aktiv"],
				["T2", "aktiv"],
				["T3", "aktiv"],
			]) {
				const n = nivåer.find((x) => x.id === id);
				if (!n || n.status !== status) hFeil.push(`nivå ${id} != ${status}`);
				if (n && status === "planlagt" && n.url)
					hFeil.push(`nivå ${id} annonserer url før den finnes (§M9)`);
			}
			const stier = (man.data.endepunkt || []).map((e) => e.sti);
			for (const sti of [
				"/katalog",
				"/vare/{parti_id}",
				"/produsent/{produsent_id}",
				"/sporing/{sporings_id}",
				"/feed.jsonl",
				"/feed.skjema.json",
			])
				if (!stier.includes(sti)) hFeil.push(`endepunkt ${sti} mangler`);
			const vok = man.data.vokabular || {};
			if (!Array.isArray(vok.kategorier) || vok.kategorier.length !== 13)
				hFeil.push("vokabular.kategorier != 13 kanoniske");
			if (
				JSON.stringify(vok.kvalitetsklasser_kanonisk) !==
				JSON.stringify(["A", "B", "E"])
			)
				hFeil.push("vokabular.kvalitetsklasser_kanonisk != A/B/E");
			if (!vok.mva || vok.mva.vare !== MVA_VARE)
				hFeil.push("vokabular.mva.vare != 0.15");
			if (
				JSON.stringify(vok.angrerett_statuser) !==
				JSON.stringify(ANGRERETT_STATUSER)
			)
				hFeil.push("vokabular.angrerett_statuser != core-enum");
			if (!Array.isArray(man.data.felt) || man.data.felt.length === 0)
				hFeil.push("felt-listen (til ?felt=) mangler i manifestet");
		}
		logg(
			"RUNTIME",
			hFeil.length === 0,
			"(h) tier-deklarasjon (8B→frontier) + controlled vocabulary eksponert på /",
			hFeil.length
				? hFeil.slice(0, 5).join(" | ")
				: "tiers gulv/lav_mid/mid/frontier; T2 aktiv (T49), T3 aktiv (T50); enums == core; endepunktliste == reelle ruter; felt-liste fra DB",
		);
		if (hFeil.length) krav.h = false;
	} finally {
		if (jsonProsess && jsonProsess.pid) {
			try {
				process.kill(-jsonProsess.pid, "SIGTERM");
			} catch {
				try {
					jsonProsess.kill("SIGTERM");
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
		`\n[verify-WEB-T48] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T48] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
