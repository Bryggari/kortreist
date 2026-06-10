#!/usr/bin/env node
/**
 * verify-WEB-T32.js — selv-verifisering for WEB-T32 (genererte typer som eneste
 * type-kilde, kanon §18.1.3/§18.4-G4/§18.5).
 *
 * Sjekker (exit 0 KUN hvis alle fire passerer):
 *  (a) STATISK   packages/core/db.types.ts finnes og dekker T31-tilstanden:
 *                nedslagsfelt- og anmeldelse-tabell, produkt.juridisk_status som
 *                Json (jsonb), parti.proveny_andel/ordinaer_pris/hentested,
 *                produsent.sted/grunnlagt/nedslagsfelt_id.
 *  (b) RUNTIME   drift-gate: `supabase db reset` (m/ storage-race-retry) →
 *                scripts/check-types-drift.js gir exit 0 mot committet fil og
 *                exit ≠ 0 mot mutert TEMP-KOPI (committet fil røres aldri).
 *                I tillegg: verdiregel-listene i packages/core/domene.ts
 *                (KATEGORIER, ENHETER, …) drift-testes mot DB CHECK-constraints
 *                (pg_constraint) — regel-unioner kan heller ikke drive.
 *  (c) STATISK   ingen håndskrevne parallelle row-typer i web-domene-kjeden:
 *                apps/web lib/domene.ts → re-eksport @kortreist/core;
 *                core/web/domene.ts → re-eksport ../domene (ingen typedeklarasjoner);
 *                core/domene.ts henter DB-form fra ./db.types (Tables<>-alias,
 *                visningstyper refererer rad-typene); pensjonerte typenavn
 *                re-deklareres ikke som håndskrevne objekter noe sted i web.
 *  (d) STATISK+RUNTIME begge kanaler importerer typer fra @kortreist/core
 *                (db.types): web via lib/domene-kjeden, mobil via typet klient
 *                (createClient<Database>) + direkte type-import; ingen egen
 *                genererte-typer-fil i noen app; begge kanaler typesjekker grønt.
 *
 * Robusthet: gjenbruker storage-oppstartsrace-retry fra verify-WEB-T01/T31
 * (supabase-CLI kan gi 502 mot storage rett etter «Restarting containers»).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T32.js
 */

const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const DB_URL =
	process.env.LOKAL_DB_URL ||
	"postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const DB_TYPES = path.join(ROT, "packages", "core", "db.types.ts");
const CORE_DOMENE = path.join(ROT, "packages", "core", "domene.ts");
const CORE_WEB_DOMENE = path.join(ROT, "packages", "core", "web", "domene.ts");
const CORE_SUPABASE = path.join(ROT, "packages", "core", "supabase.ts");
const WEB_LIB_DOMENE = path.join(ROT, "apps", "web", "src", "lib", "domene.ts");
const MOBIL_LIB_SUPABASE = path.join(
	ROT,
	"apps",
	"mobil",
	"lib",
	"supabase.ts",
);

const krav = { a: true, b: true, c: true, d: true };
function logg(bokstav, ok, navn, detalj) {
	if (!ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
}

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 10 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

async function medPg(fn) {
	const { Client } = require("pg");
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();
	try {
		return await fn(klient);
	} finally {
		await klient.end();
	}
}

// ---------- storage-helse (oppstartsrace etter container-restart under db reset) ----------
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function ventPåStorageKlar(maksMs) {
	const status = hentSupabaseStatus();
	if (!status) return false;
	const apiUrl = status.API_URL || "http://127.0.0.1:54321";
	const nøkkel =
		status.SERVICE_ROLE_KEY || status.SECRET_KEY || status.ANON_KEY;
	if (!nøkkel) return false;
	const frist = Date.now() + maksMs;
	while (Date.now() < frist) {
		try {
			const res = await fetch(`${apiUrl}/storage/v1/bucket`, {
				headers: { apikey: nøkkel, Authorization: `Bearer ${nøkkel}` },
				signal: AbortSignal.timeout(5000),
			});
			if (res.ok) return true;
		} catch {
			// oppstart pågår — fortsett å polle
		}
		await pause(2000);
	}
	return false;
}

const STORAGE_RACE_MØNSTER =
	/Error status 502|invalid response was received from the upstream server|storage\/v1\/bucket|supabase_storage_\S+ container is not ready/i;
const MAKS_RESET_FORSØK = 3;

async function reset(navn, forventetApplisert) {
	let siste = null;
	for (let forsøk = 1; forsøk <= MAKS_RESET_FORSØK; forsøk++) {
		const r = kjør(["pnpm", "exec", "supabase", "db", "reset"], {
			timeout: 8 * 60 * 1000,
		});
		const applisert = [...r.ut.matchAll(/Applying migration ([^\s.]+\.sql)/g)]
			.length;
		siste = { ...r, applisert, forsøk };
		if (r.kode === 0) return siste;
		const erStorageRace =
			applisert === forventetApplisert && STORAGE_RACE_MØNSTER.test(r.ut);
		if (!erStorageRace || forsøk === MAKS_RESET_FORSØK) return siste;
		console.log(
			`[INFO] ${navn} forsøk ${forsøk}/${MAKS_RESET_FORSØK}: storage-oppstartsrace — venter på storage og retrier`,
		);
		await ventPåStorageKlar(120 * 1000);
		await pause(3000);
	}
	return siste;
}

// ---------- hjelpere for statisk analyse ----------

/** Hent Row-blokken for en tabell ut av db.types.ts-teksten. */
function radBlokk(tekst, tabell) {
	const start = tekst.indexOf(`      ${tabell}: {`);
	if (start === -1) return null;
	const rowStart = tekst.indexOf("        Row: {", start);
	if (rowStart === -1) return null;
	const slutt = tekst.indexOf("\n        }", rowStart);
	if (slutt === -1) return null;
	return tekst.slice(rowStart, slutt);
}

/** Hent `export const NAVN = [ … ] as const`-listen fra domene.ts. */
function konstListe(tekst, navn) {
	const m = tekst.match(
		new RegExp(`export const ${navn} = \\[([\\s\\S]*?)\\] as const`),
	);
	if (!m) return null;
	return [...m[1].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
}

/** Trekk verdiliste ut av en CHECK-def: `… = ANY (ARRAY['a'::text, 'b'::text])`. */
function checkVerdier(def) {
	return [...def.matchAll(/'((?:[^']|'')*)'::text/g)].map((x) =>
		x[1].replace(/''/g, "'"),
	);
}

function settLike(a, b) {
	if (!a || !b || a.length !== b.length) return false;
	const sa = new Set(a);
	return b.every((v) => sa.has(v));
}

// ---------- hovedløp ----------
async function hoved() {
	// ============================================================
	// (a) db.types.ts finnes og dekker T31-skjemaet
	// ============================================================
	const aFeil = [];
	if (!fs.existsSync(DB_TYPES)) {
		logg("a", false, "packages/core/db.types.ts mangler");
	} else {
		const t = fs.readFileSync(DB_TYPES, "utf8");
		if (!t.includes("export type Database"))
			aFeil.push("mangler `export type Database`");
		if (!t.includes("export type Tables<"))
			aFeil.push("mangler `Tables<>`-hjelpetypen");

		const forventninger = [
			[
				"nedslagsfelt",
				[
					"navn: string",
					"kommuner: string[]",
					"region: string | null",
					"kopano_partner: string | null",
				],
			],
			[
				"anmeldelse",
				[
					"rating: number",
					"verifisert_kjoper: boolean",
					"parti_id: string | null",
					"produkt_id: string | null",
					"bruker_id: string",
				],
			],
			["produkt", ["juridisk_status: Json | null"]],
			[
				"parti",
				[
					"proveny_andel: number",
					"ordinaer_pris: number | null",
					"hentested: string | null",
				],
			],
			[
				"produsent",
				[
					"sted: string | null",
					"grunnlagt: string | null",
					"nedslagsfelt_id: string | null",
				],
			],
		];
		for (const [tabell, kolonner] of forventninger) {
			const blokk = radBlokk(t, tabell);
			if (!blokk) {
				aFeil.push(`tabell ${tabell} mangler i db.types.ts`);
				continue;
			}
			for (const k of kolonner)
				if (!blokk.includes(k)) aFeil.push(`${tabell}.Row mangler \`${k}\``);
		}
		// jsonb skal være Json — eksplisitt: juridisk_status er IKKE text/string
		const produktBlokk = radBlokk(t, "produkt") || "";
		if (/juridisk_status: string/.test(produktBlokk))
			aFeil.push("juridisk_status er typet som string (forventet Json | null)");
		logg(
			"a",
			aFeil.length === 0,
			"db.types.ts dekker T31-tabeller/-kolonner",
			aFeil.length === 0
				? "nedslagsfelt + anmeldelse + juridisk_status: Json | null + parti.proveny_andel/ordinaer_pris/hentested + produsent.sted/grunnlagt/nedslagsfelt_id"
				: aFeil.join(" | "),
		);
	}

	// ============================================================
	// (b) drift-gate kjørbar: reset → identisk fil; mutert temp-kopi → exit ≠ 0;
	//     verdiregel-unioner == DB CHECK-constraints
	// ============================================================
	const antallMigrasjoner = fs
		.readdirSync(path.join(ROT, "supabase", "migrations"))
		.filter((f) => f.endsWith(".sql")).length;

	await ventPåStorageKlar(60 * 1000); // stabil starttilstand (best effort)
	const r1 = await reset("db reset (drift-gate)", antallMigrasjoner);
	if (r1.kode !== 0) {
		logg("b", false, "supabase db reset", r1.ut.slice(-2000));
	} else {
		const shaFør = crypto
			.createHash("sha256")
			.update(fs.readFileSync(DB_TYPES))
			.digest("hex");

		// b1 — positiv: committet fil == nygenerert
		const positiv = kjør(["node", "scripts/check-types-drift.js"], {
			timeout: 5 * 60 * 1000,
		});
		logg(
			"b",
			positiv.kode === 0,
			"check-types-drift.js exit 0 mot committet db.types.ts (etter db reset)",
			positiv.kode === 0
				? `identisk fil (reset-forsøk=${r1.forsøk})`
				: positiv.ut.slice(-1500),
		);

		// b2 — negativ: mutert TEMP-KOPI gir exit ≠ 0; committet fil røres aldri
		const tmp = path.join(
			fs.mkdtempSync(path.join(os.tmpdir(), "t32-drift-")),
			"db.types.mutert.ts",
		);
		fs.copyFileSync(DB_TYPES, tmp);
		fs.appendFileSync(tmp, "\n// drift-markør (negativ test WEB-T32)\n");
		const negativ = kjør(
			["node", "scripts/check-types-drift.js", "--fil", tmp],
			{ timeout: 5 * 60 * 1000 },
		);
		fs.rmSync(path.dirname(tmp), { recursive: true, force: true });
		const shaEtter = crypto
			.createHash("sha256")
			.update(fs.readFileSync(DB_TYPES))
			.digest("hex");
		logg(
			"b",
			negativ.kode !== 0 && shaFør === shaEtter,
			"check-types-drift.js exit ≠ 0 ved committet≠nygenerert (mutert temp-kopi)",
			negativ.kode !== 0
				? shaFør === shaEtter
					? `exit=${negativ.kode}; committet fil uendret (sha256 ${shaFør.slice(0, 12)}…)`
					: "MEN committet db.types.ts ble endret av testen"
				: "drift-gaten slapp gjennom en mutert fil",
		);

		// b3 — verdiregler i domene.ts == DB CHECK-constraints (regel-drift-test)
		const domene = fs.readFileSync(CORE_DOMENE, "utf8");
		const bindinger = [
			["produkt", "kategori", "KATEGORIER"],
			["produkt", "enhet", "ENHETER"],
			["parti", "kvalitetsklasse", "KVALITETSKLASSER"],
			["parti", "selger_av_rekord", "SELGERE_AV_REKORD"],
			["parti", "status", "PARTI_STATUSER"],
			["ordrelinje", "linjetype", "LINJETYPER"],
			["ordrelinje", "selger_av_rekord", "SELGERE_AV_REKORD"],
			["sporingspost", "hendelse", "SPORING_HENDELSER"],
			["verifikasjonsmetadata", "status", "VERIFIKASJON_STATUSER"],
		];
		const b3Feil = [];
		await medPg(async (k) => {
			const checks = (
				await k.query(
					`select conrelid::regclass::text as tabell, conname,
					        pg_get_constraintdef(oid) as def
					 from pg_constraint
					 where contype = 'c' and connamespace = 'public'::regnamespace`,
				)
			).rows;
			for (const [tabell, kolonne, konst] of bindinger) {
				const c = checks.find(
					(x) =>
						x.tabell === tabell &&
						x.def.includes("= ANY") &&
						new RegExp(`\\(?${kolonne}[\\s)]`).test(x.def),
				);
				if (!c) {
					b3Feil.push(`fant ikke CHECK for ${tabell}.${kolonne}`);
					continue;
				}
				const dbVerdier = checkVerdier(c.def);
				const regelVerdier = konstListe(domene, konst);
				if (!regelVerdier) {
					b3Feil.push(`fant ikke \`${konst}\` i core/domene.ts`);
					continue;
				}
				if (!settLike(dbVerdier, regelVerdier))
					b3Feil.push(
						`${konst} ≠ ${tabell}.${kolonne}-CHECK: regel=[${regelVerdier}] db=[${dbVerdier}]`,
					);
			}
		});
		logg(
			"b",
			b3Feil.length === 0,
			"verdiregel-lister i domene.ts identiske med DB CHECK-constraints",
			b3Feil.length === 0
				? `${bindinger.length} bindinger verifisert mot pg_constraint`
				: b3Feil.join(" | "),
		);
	}

	// ============================================================
	// (c) ingen håndskrevne parallelle row-typer i web-domene-kjeden
	// ============================================================
	const cFeil = [];
	const webLib = fs.readFileSync(WEB_LIB_DOMENE, "utf8");
	if (!/export \* from "@kortreist\/core/.test(webLib))
		cFeil.push("apps/web lib/domene.ts re-eksporterer ikke @kortreist/core");
	if (/(^|\n)\s*(export\s+)?(type|interface)\s+\w+/.test(webLib))
		cFeil.push("apps/web lib/domene.ts deklarerer egne typer");

	const coreWeb = fs.readFileSync(CORE_WEB_DOMENE, "utf8");
	if (!coreWeb.includes('export * from "../domene"'))
		cFeil.push("core/web/domene.ts re-eksporterer ikke ../domene");
	if (/(^|\n)\s*(export\s+)?(type|interface)\s+\w+\s*=?\s*\{/.test(coreWeb))
		cFeil.push("core/web/domene.ts deklarerer egne objekt-typer");

	const domene = fs.readFileSync(CORE_DOMENE, "utf8");
	if (!/from "\.\/db\.types"/.test(domene))
		cFeil.push("core/domene.ts importerer ikke fra ./db.types");
	if (/\binterface\b/.test(domene))
		cFeil.push("core/domene.ts bruker interface (skal være avledede typer)");
	for (const [alias, tabell] of [
		["BrukerRad", "bruker"],
		["ProdusentRad", "produsent"],
		["ProduktRad", "produkt"],
		["PartiRad", "parti"],
		["AnmeldelseRad", "anmeldelse"],
		["NedslagsfeltRad", "nedslagsfelt"],
		["SporingspostRad", "sporingspost"],
		["VerifikasjonsmetadataRad", "verifikasjonsmetadata"],
	]) {
		if (!domene.includes(`export type ${alias} = Tables<"${tabell}">;`))
			cFeil.push(`rad-alias ${alias} = Tables<"${tabell}"> mangler`);
	}
	// Visningstyper med tabellnavn skal være AVLEDET av rad-typene, ikke frittstående:
	for (const [navn, radRef] of [
		["Produsent", "ProdusentRad"],
		["Produkt", "ProduktRad"],
		["Parti", "PartiRad"],
		["Anmeldelse", "AnmeldelseRad"],
		["SporingHendelse", "SporingspostRad"],
	]) {
		const m = domene.match(
			new RegExp(`export type ${navn} = ([\\s\\S]*?)\\n\\n`),
		);
		if (!m) {
			cFeil.push(`visningstype ${navn} mangler i core/domene.ts`);
		} else if (!m[1].includes(radRef)) {
			cFeil.push(`${navn} refererer ikke ${radRef} (frittstående felt-liste?)`);
		}
	}
	// Pensjonerte typenavn skal ikke re-deklareres som håndskrevne objekter i web:
	const webRot = [
		path.join(ROT, "apps", "web", "src"),
		path.join(ROT, "packages", "core", "web"),
	];
	const forbudt =
		/(type|interface)\s+(Produsent|Produkt|Parti|Anmeldelse|Sporing|SporingHendelse|Verifikasjon)\s*(=\s*\{|\{)/;
	const gåGjennom = (dir) => {
		for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
			const p = path.join(dir, f.name);
			if (f.isDirectory()) {
				if (f.name === "node_modules" || f.name.startsWith(".")) continue;
				gåGjennom(p);
			} else if (/\.(ts|tsx)$/.test(f.name)) {
				const innhold = fs.readFileSync(p, "utf8");
				const m = innhold.match(forbudt);
				if (m)
					cFeil.push(
						`${path.relative(ROT, p)}: håndskrevet \`${m[1]} ${m[2]}\` (skal komme fra @kortreist/core)`,
					);
			}
		}
	};
	for (const d of webRot) gåGjennom(d);
	logg(
		"c",
		cFeil.length === 0,
		"web-domene-kjeden re-eksporterer fra db.types uten parallelle row-typer",
		cFeil.length === 0
			? "lib/domene → core/web/domene → core/domene → Tables<> fra db.types; ingen håndskrevne tabell-typer i web"
			: cFeil.join(" | "),
	);

	// ============================================================
	// (d) begge kanaler importerer typer fra @kortreist/core (db.types)
	// ============================================================
	const dFeil = [];
	const coreSupabase = fs.readFileSync(CORE_SUPABASE, "utf8");
	if (!/from "\.\/db\.types"/.test(coreSupabase))
		dFeil.push("core/supabase.ts importerer ikke Database fra ./db.types");
	if (!coreSupabase.includes("createClient<Database>"))
		dFeil.push("core/supabase.ts typer ikke klienten med <Database>");

	const mobilSupabase = fs.readFileSync(MOBIL_LIB_SUPABASE, "utf8");
	if (!/export \* from "@kortreist\/core\/supabase"/.test(mobilSupabase))
		dFeil.push("mobil lib/supabase.ts re-eksporterer ikke @kortreist/core");
	const mobilTypeImport = kjør([
		"grep",
		"-rl",
		'from "@kortreist/core/domene"',
		"apps/mobil/app",
	]);
	if (mobilTypeImport.kode !== 0)
		dFeil.push("ingen fil i apps/mobil/app importerer @kortreist/core/domene");

	// Ingen egen genererte-typer-fil i noen kanal:
	const egneTypeFiler = kjør([
		"find",
		"apps",
		"-name",
		"node_modules",
		"-prune",
		"-o",
		"-type",
		"f",
		"(",
		"-name",
		"db.types.ts",
		"-o",
		"-name",
		"database.types.ts",
		")",
		"-print",
	]);
	if (egneTypeFiler.ut.trim().length > 0)
		dFeil.push(`egen type-generert fil i app: ${egneTypeFiler.ut.trim()}`);

	// Kompilerings-bevis: begge kanaler typesjekker grønt mot delt kilde.
	const webTsc = kjør(
		["pnpm", "exec", "tsc", "--noEmit", "-p", "apps/web/tsconfig.json"],
		{ timeout: 5 * 60 * 1000 },
	);
	if (webTsc.kode !== 0)
		dFeil.push(`web tsc --noEmit feilet:\n${webTsc.ut.slice(-1200)}`);
	const mobilTsc = kjør(["pnpm", "--filter", "mobil", "run", "typecheck"], {
		timeout: 5 * 60 * 1000,
	});
	if (mobilTsc.kode !== 0)
		dFeil.push(`mobil typecheck feilet:\n${mobilTsc.ut.slice(-1200)}`);

	logg(
		"d",
		dFeil.length === 0,
		"begge kanaler henter typer fra @kortreist/core (db.types) og typesjekker grønt",
		dFeil.length === 0
			? "web: lib/domene-kjede + tsc OK; mobil: createClient<Database> + @kortreist/core/domene-import + tsc OK; ingen egne db.types-filer i apps/"
			: dFeil.join(" | "),
	);

	avslutt();
}

function avslutt() {
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T32 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
