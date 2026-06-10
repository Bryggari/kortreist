#!/usr/bin/env node
/**
 * check-types-drift.js — CI drift-gate for genererte typer (kanon §18.4-G4, WEB-T32).
 *
 * Regenererer typer MOT LOKAL STACK (`supabase gen types typescript --local`)
 * og feiler (exit 1) hvis committet `packages/core/db.types.ts` ≠ nygenerert.
 * Skjema og typer kan dermed ikke drive fra hverandre: endrer en migrasjon
 * skjemaet, MÅ `pnpm gen:types` kjøres og resultatet committes.
 *
 * Kjøres ALDRI mot prod: kommandoen er hardlåst til `--local` (lokal container
 * fra supabase/config.toml). Ingen --db-url/prosjekt-ref aksepteres.
 *
 * Bruk:
 *   node scripts/check-types-drift.js            sammenlign committet fil (CI-steget)
 *   node scripts/check-types-drift.js --reset    `supabase db reset` først (m/ retry)
 *   node scripts/check-types-drift.js --skriv    skriv nygenerert til committet sti
 *                                                (= `pnpm gen:types` sammen med --reset)
 *   node scripts/check-types-drift.js --fil <p>  sammenlign mot annen fil (test-hook)
 *
 * Forutsetning uten --reset: lokal stack kjører (`pnpm db:start`) med alle
 * migrasjoner applisert. CI kjører: db start → reset → dette skriptet.
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const COMMITTET = path.join(ROT, "packages", "core", "db.types.ts");

// Hardlåst kommando — KUN lokal stack. Aldri prod (kanon §18.4-G4 / SCOPE-LÅS T32).
const GEN_KOMMANDO = [
	"pnpm",
	"exec",
	"supabase",
	"gen",
	"types",
	"typescript",
	"--local",
	"--schema",
	"public",
];

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 10 * 60 * 1000,
	});
	return {
		kode: r.status,
		stdout: r.stdout || "",
		stderr: r.stderr || "",
		ut: (r.stdout || "") + (r.stderr || ""),
	};
}

// ---------- storage-oppstartsrace-retry (samme mønster som verify-WEB-T01/T31) ----------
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

async function resetMedRetry() {
	const antallMigrasjoner = fs
		.readdirSync(path.join(ROT, "supabase", "migrations"))
		.filter((f) => f.endsWith(".sql")).length;
	let siste = null;
	for (let forsøk = 1; forsøk <= MAKS_RESET_FORSØK; forsøk++) {
		const r = kjør(["pnpm", "exec", "supabase", "db", "reset"], {
			timeout: 8 * 60 * 1000,
		});
		const applisert = [...r.ut.matchAll(/Applying migration ([^\s.]+\.sql)/g)]
			.length;
		siste = r;
		if (r.kode === 0) return r;
		const erStorageRace =
			applisert === antallMigrasjoner && STORAGE_RACE_MØNSTER.test(r.ut);
		if (!erStorageRace || forsøk === MAKS_RESET_FORSØK) return r;
		console.log(
			`[INFO] db reset forsøk ${forsøk}/${MAKS_RESET_FORSØK}: storage-oppstartsrace — venter og retrier`,
		);
		await ventPåStorageKlar(120 * 1000);
		await pause(3000);
	}
	return siste;
}

// ---------- diff-utskrift ----------
function skrivDiff(committet, nygenerert, maksLinjer = 30) {
	const a = committet.split("\n");
	const b = nygenerert.split("\n");
	const maks = Math.max(a.length, b.length);
	let vist = 0;
	for (let i = 0; i < maks && vist < maksLinjer; i++) {
		if (a[i] !== b[i]) {
			console.log(`  linje ${i + 1}:`);
			console.log(`    committet:  ${a[i] === undefined ? "<mangler>" : a[i]}`);
			console.log(`    nygenerert: ${b[i] === undefined ? "<mangler>" : b[i]}`);
			vist++;
		}
	}
	if (vist === maksLinjer) console.log("  … (flere avvik utelatt)");
}

// ---------- hovedløp ----------
async function hoved() {
	const argv = process.argv.slice(2);
	const skriv = argv.includes("--skriv");
	const reset = argv.includes("--reset");
	const filIdx = argv.indexOf("--fil");
	const målFil =
		filIdx !== -1 && argv[filIdx + 1]
			? path.resolve(argv[filIdx + 1])
			: COMMITTET;

	if (reset) {
		console.log(
			"[check-types-drift] supabase db reset (lokal stack, med retry) …",
		);
		const r = await resetMedRetry();
		if (r.kode !== 0) {
			console.error("[check-types-drift] db reset feilet:");
			console.error(r.ut.slice(-2000));
			process.exit(1);
		}
	}

	console.log(
		`[check-types-drift] regenererer mot LOKAL stack: ${GEN_KOMMANDO.join(" ")}`,
	);
	const gen = kjør(GEN_KOMMANDO, { timeout: 3 * 60 * 1000 });
	if (gen.kode !== 0 || !gen.stdout.includes("export type Database")) {
		console.error(
			"[check-types-drift] type-generering feilet (kjører lokal stack? `pnpm db:start`):",
		);
		console.error(gen.stderr.slice(-2000) || gen.stdout.slice(-2000));
		process.exit(1);
	}
	const nygenerert = gen.stdout;

	if (skriv) {
		fs.writeFileSync(COMMITTET, nygenerert);
		console.log(
			`[check-types-drift] skrev ${path.relative(ROT, COMMITTET)} (${nygenerert.split("\n").length} linjer). Commit fila.`,
		);
		process.exit(0);
	}

	if (!fs.existsSync(målFil)) {
		console.error(`[check-types-drift] FEIL: ${målFil} finnes ikke.`);
		console.error("Kjør `pnpm gen:types` og commit resultatet.");
		process.exit(1);
	}
	const committet = fs.readFileSync(målFil, "utf8");

	if (committet === nygenerert) {
		console.log(
			`[check-types-drift] OK — ${path.relative(ROT, målFil)} er identisk med nygenerert (${nygenerert.length} bytes). Ingen drift.`,
		);
		process.exit(0);
	}

	console.error(
		`[check-types-drift] DRIFT — ${path.relative(ROT, målFil)} ≠ nygenerert fra lokal stack:`,
	);
	skrivDiff(committet, nygenerert);
	console.error(
		"\nSkjema og typer har drevet fra hverandre. Kjør `pnpm gen:types` og commit `packages/core/db.types.ts` sammen med migrasjonen.",
	);
	process.exit(1);
}

hoved().catch((e) => {
	console.error("[check-types-drift] uventet feil:", e);
	process.exit(1);
});
