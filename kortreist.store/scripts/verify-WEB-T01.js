#!/usr/bin/env node
/**
 * verify-WEB-T01.js — selv-verifisering for WEB-T01 (monorepo + @kortreist/core + lokal Supabase).
 *
 * Sjekker (exit 0 KUN hvis alle passerer):
 *  (a) RUNTIME  apps/web OG apps/mobil bygger (next build / expo export --platform web)
 *  (b) STATISK  packages/core symbol-diff tom mot frosset kildesnapshot (scripts/.web-t01-kilde/)
 *  (c) STATISK  apps/web/src/lib (og apps/mobil/lib) inneholder kun re-eksport — ingen duplisert logikk
 *  (d) RUNTIME  `supabase db reset` appliserer ALLE migrasjoner uten manuelt steg og DB svarer
 *  (e) RUNTIME  gjentatt reset gir identisk tilstand (skjema-fingeravtrykk sha256 x2)
 *  (+) STATISK  hemmelighetskontroll: ingen .env-fil tracked, ingen nøkkelprefiks i kildetreet
 *
 * Robusthet (d)/(e): supabase-CLI v2.x har en kjent oppstartsrace i `db reset` — etter at
 * alle migrasjoner er applisert restartes storage-containeren, og CLI-en kaller
 * GET /storage/v1/bucket gjennom Kong før storage-api er ferdig bootet. På treg Docker
 * (colima) gir det «Error status 502» og exit != 0 selv om databasen er korrekt migrert.
 * Skriptet retrier derfor HELE `supabase db reset` (maks 3 forsøk) KUN når feilen matcher
 * nettopp denne signaturen OG alle migrasjoner ble applisert i forsøket, med helse-venting
 * (poll til HTTP 200 gjennom Kong) mellom forsøkene. Kravene svekkes ikke: forsøket som
 * godkjennes må selv exite 0, og fingeravtrykk-sammenligningen i (e) er uendret.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T01.js
 */

const { execSync, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROT = path.resolve(__dirname, "..");
const REPO = path.resolve(ROT, "..");
const SNAP = path.join(ROT, "scripts", ".web-t01-kilde");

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
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 10 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

// ---------- symbolparser (kun formene som finnes i kildene: const/function/async function/type) ----------
function eksporterteSymboler(fil) {
	const tekst = fs.readFileSync(fil, "utf8");
	const symboler = new Set();
	const mønstre = [
		/^export\s+(?:async\s+)?function\s+([A-Za-z0-9_$]+)/gm,
		/^export\s+(?:const|let|var)\s+([A-Za-z0-9_$]+)/gm,
		/^export\s+(?:type|interface|class|enum)\s+([A-Za-z0-9_$]+)/gm,
	];
	for (const m of mønstre) {
		let t;
		while ((t = m.exec(tekst)) !== null) symboler.add(t[1]);
	}
	// export { A, B as C } (uten from) — finnes ikke i dag, men fang for fremtidssikkerhet
	const blokk = /^export\s*\{([^}]*)\}\s*;?\s*$/gm;
	let b;
	while ((b = blokk.exec(tekst)) !== null) {
		for (const del of b[1].split(",")) {
			const navn = del
				.split(/\s+as\s+/)
				.pop()
				.trim();
			if (navn) symboler.add(navn);
		}
	}
	if (/^export\s+default\b/m.test(tekst)) symboler.add("default");
	return symboler;
}

function symbolDiff(kildeFil, coreFil) {
	const kilde = eksporterteSymboler(kildeFil);
	const core = eksporterteSymboler(coreFil);
	const mangler = [...kilde].filter((s) => !core.has(s));
	const tillegg = [...core].filter((s) => !kilde.has(s));
	return { mangler, tillegg };
}

// ---------- pg-hjelpere ----------
async function medPg(fn) {
	const { Client } = require("pg");
	const klient = new Client({
		connectionString:
			process.env.LOKAL_DB_URL ||
			"postgresql://postgres:postgres@127.0.0.1:54322/postgres",
	});
	await klient.connect();
	try {
		return await fn(klient);
	} finally {
		await klient.end();
	}
}

async function skjemaFingeravtrykk() {
	return medPg(async (k) => {
		const deler = {};
		deler.kolonner = (
			await k.query(
				`select table_name, column_name, data_type, is_nullable, coalesce(column_default,'') as col_default
				 from information_schema.columns where table_schema='public'
				 order by table_name, column_name`,
			)
		).rows;
		deler.funksjoner = (
			await k.query(
				`select p.proname, md5(pg_get_functiondef(p.oid)) as def
				 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
				 where n.nspname='public' and p.prokind='f'
				 order by p.proname, def`,
			)
		).rows;
		deler.policies = (
			await k.query(
				`select tablename, policyname, cmd, coalesce(qual,'') as qual, coalesce(with_check,'') as with_check, roles::text
				 from pg_policies where schemaname='public'
				 order by tablename, policyname`,
			)
		).rows;
		deler.indekser = (
			await k.query(
				`select tablename, indexname, indexdef from pg_indexes where schemaname='public'
				 order by tablename, indexname`,
			)
		).rows;
		deler.constraints = (
			await k.query(
				`select table_name, constraint_name, constraint_type from information_schema.table_constraints
				 where table_schema='public' order by table_name, constraint_name`,
			)
		).rows;
		deler.triggere = (
			await k.query(
				`select event_object_schema, event_object_table, trigger_name, action_statement
				 from information_schema.triggers where trigger_schema in ('public','auth')
				 order by 1,2,3`,
			)
		).rows;
		deler.utvidelser = (
			await k.query(`select extname from pg_extension order by extname`)
		).rows;
		const tabeller = (
			await k.query(
				`select tablename from pg_tables where schemaname='public' order by tablename`,
			)
		).rows.map((r) => r.tablename);
		deler.radtall = {};
		for (const t of tabeller) {
			const c = await k.query(`select count(*)::int as n from public."${t}"`);
			deler.radtall[t] = c.rows[0].n;
		}
		const json = JSON.stringify(deler);
		return {
			hash: crypto.createHash("sha256").update(json).digest("hex"),
			antallTabeller: tabeller.length,
		};
	});
}

async function migrasjonsTelling() {
	return medPg(async (k) => {
		const r = await k.query(
			`select version from supabase_migrations.schema_migrations order by version`,
		);
		return r.rows.map((x) => x.version);
	});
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

/**
 * Poller GET /storage/v1/bucket gjennom Kong til HTTP 200 (samme kall som CLI-en
 * feiler på). Nøkkelen hentes runtime fra `supabase status` og skrives aldri til fil.
 * Returnerer false uten å vente hvis stacken ikke kjører.
 */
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
			if (res.ok) return true; // Kong → storage-api svarer ende-til-ende
		} catch {
			// nettverksfeil/timeout under oppstart — fortsett å polle til fristen
		}
		await pause(2000);
	}
	return false;
}

// Signatur for oppstartsracen: Kong-502 mot storage-endepunktet etter «Restarting
// containers...», eller storage-container som ikke rakk å bli klar innen CLI-ens
// hardkodede 30s-vindu (samme rotårsak — treg storage-boot etter DB-wipe).
const STORAGE_RACE_MØNSTER =
	/Error status 502|invalid response was received from the upstream server|storage\/v1\/bucket|supabase_storage_\S+ container is not ready/i;

// ---------- sjekkene ----------
async function hoved() {
	let altOk = true;
	const krav = { a: true, b: true, c: true, d: true, e: true, secrets: true };

	// ---------- (b) STATISK: symbol-diff core vs snapshot ----------
	const mapping = [];
	for (const fil of fs.readdirSync(path.join(SNAP, "mobil-lib"))) {
		mapping.push({
			kilde: path.join(SNAP, "mobil-lib", fil),
			core: path.join(ROT, "packages", "core", fil),
			navn: `mobil-lib/${fil}`,
		});
	}
	for (const fil of fs.readdirSync(path.join(SNAP, "web-src-lib"))) {
		mapping.push({
			kilde: path.join(SNAP, "web-src-lib", fil),
			core: path.join(ROT, "packages", "core", "web", fil),
			navn: `web-src-lib/${fil}`,
		});
	}
	let totaltSymboler = 0;
	for (const m of mapping) {
		if (!fs.existsSync(m.core)) {
			logg("STATISK", false, `(b) ${m.navn}`, `mangler i core: ${m.core}`);
			krav.b = false;
			continue;
		}
		const d = symbolDiff(m.kilde, m.core);
		totaltSymboler += eksporterteSymboler(m.kilde).size;
		if (d.mangler.length || d.tillegg.length) {
			logg(
				"STATISK",
				false,
				`(b) ${m.navn}`,
				`mangler=[${d.mangler}] tillegg=[${d.tillegg}]`,
			);
			krav.b = false;
		}
	}
	if (krav.b)
		logg(
			"STATISK",
			true,
			"(b) symbol-diff tom",
			`${mapping.length} filer, ${totaltSymboler} symboler, 0 avvik`,
		);

	// ---------- (c) STATISK: kun re-eksport i adapterflatene ----------
	const reeksportLinje =
		/^export \* from "@kortreist\/core(?:\/[a-zA-Z0-9_-]+)+";$/;
	function kunReeksport(dir, filer) {
		const feil = [];
		for (const fil of filer) {
			const linjer = fs
				.readFileSync(path.join(dir, fil), "utf8")
				.split("\n")
				.map((l) => l.trim())
				.filter((l) => l && !l.startsWith("//"));
			if (
				!(linjer.length >= 1 && linjer.every((l) => reeksportLinje.test(l)))
			) {
				feil.push(fil);
			}
		}
		return feil;
	}
	const webLibDir = path.join(ROT, "apps", "web", "src", "lib");
	const webLibFiler = fs
		.readdirSync(webLibDir)
		.filter((f) => f.endsWith(".ts"));
	const webFeil = kunReeksport(webLibDir, webLibFiler);
	const snapWebFiler = fs.readdirSync(path.join(SNAP, "web-src-lib")).sort();
	const sammeFilsett =
		JSON.stringify(webLibFiler.slice().sort()) === JSON.stringify(snapWebFiler);
	if (webFeil.length || !sammeFilsett) {
		logg(
			"STATISK",
			false,
			"(c) apps/web/src/lib kun re-eksport",
			webFeil.length
				? `logikk igjen i: ${webFeil}`
				: "filsett avviker fra snapshot",
		);
		krav.c = false;
	} else {
		logg(
			"STATISK",
			true,
			"(c) apps/web/src/lib kun re-eksport",
			`${webLibFiler.length} filer er rene re-eksportflater`,
		);
	}
	const mobilLibDir = path.join(ROT, "apps", "mobil", "lib");
	const mobilFeil = kunReeksport(
		mobilLibDir,
		fs.readdirSync(mobilLibDir).filter((f) => f.endsWith(".ts")),
	).concat(kunReeksport(path.join(ROT, "apps", "mobil"), ["theme.ts"]));
	if (mobilFeil.length) {
		logg(
			"STATISK",
			false,
			"(c) apps/mobil/lib kun re-eksport",
			`logikk igjen i: ${mobilFeil}`,
		);
		krav.c = false;
	} else {
		logg(
			"STATISK",
			true,
			"(c) apps/mobil/lib + theme.ts kun re-eksport",
			"10 filer",
		);
	}

	// ---------- (+) STATISK: hemmelighetskontroll ----------
	try {
		const tracked = execSync("git ls-files", { cwd: REPO, encoding: "utf8" })
			.split("\n")
			.filter(Boolean);
		const envTracked = tracked.filter(
			(f) => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith(".env.example"),
		);
		// Nøkkelprefiks bygges av deler så dette skriptet ikke selv inneholder literalen.
		const nøkkelPrefiks = ["sb", "publishable", ""].join("_");
		let nøkkelTreff = "";
		try {
			nøkkelTreff = execSync(
				`git grep -l '${nøkkelPrefiks}' -- . ':!*.env.example' || true`,
				{ cwd: REPO, encoding: "utf8" },
			).trim();
		} catch {
			nøkkelTreff = "";
		}
		// og i utracket kildetre (det som vil bli committet):
		const grepUtracket = spawnSync(
			"grep",
			[
				"-rl",
				nøkkelPrefiks,
				"apps",
				"packages",
				"supabase",
				"scripts",
				"--include=*.ts",
				"--include=*.tsx",
				"--include=*.js",
				"--include=*.json",
				"--include=*.sql",
				"--include=*.toml",
				"--include=*.yaml",
			],
			{ cwd: ROT, encoding: "utf8" },
		);
		const utracketTreff = (grepUtracket.stdout || "")
			.split("\n")
			.filter((l) => l && !l.includes(".web-t01-kilde"));
		if (envTracked.length || nøkkelTreff || utracketTreff.length) {
			logg(
				"STATISK",
				false,
				"(+) hemmelighetskontroll",
				`env-tracked=[${envTracked}] git-grep=[${nøkkelTreff}] kildetre=[${utracketTreff}]`,
			);
			krav.secrets = false;
		} else {
			logg(
				"STATISK",
				true,
				"(+) hemmelighetskontroll",
				"ingen .env tracked, ingen nøkkelprefiks i kildetre",
			);
		}
	} catch (e) {
		logg("STATISK", false, "(+) hemmelighetskontroll", String(e.message || e));
		krav.secrets = false;
	}

	// ---------- (a) RUNTIME: begge apper bygger ----------
	const webBygg = kjør(["pnpm", "--filter", "web", "build"]);
	const webArtefakt = fs.existsSync(
		path.join(ROT, "apps", "web", ".next", "BUILD_ID"),
	);
	if (webBygg.kode === 0 && webArtefakt) {
		logg(
			"RUNTIME",
			true,
			"(a) apps/web bygger",
			"next build exit 0, .next/BUILD_ID finnes",
		);
	} else {
		logg(
			"RUNTIME",
			false,
			"(a) apps/web bygger",
			`exit=${webBygg.kode} artefakt=${webArtefakt}\n${webBygg.ut.slice(-3000)}`,
		);
		krav.a = false;
	}

	const mobilBygg = kjør(["pnpm", "--filter", "mobil", "build"]);
	const mobilArtefakt = fs.existsSync(
		path.join(ROT, "apps", "mobil", "dist", "index.html"),
	);
	if (mobilBygg.kode === 0 && mobilArtefakt) {
		logg(
			"RUNTIME",
			true,
			"(a) apps/mobil bygger",
			"expo export --platform web exit 0, dist/index.html finnes",
		);
	} else {
		logg(
			"RUNTIME",
			false,
			"(a) apps/mobil bygger",
			`exit=${mobilBygg.kode} artefakt=${mobilArtefakt}\n${mobilBygg.ut.slice(-3000)}`,
		);
		krav.a = false;
	}

	// ---------- (d)+(e) RUNTIME: db reset x2, migrasjonstelling, fingeravtrykk ----------
	const migrasjonsFiler = fs
		.readdirSync(path.join(ROT, "supabase", "migrations"))
		.filter((f) => f.endsWith(".sql"))
		.sort();

	const MAKS_RESET_FORSØK = 3;

	async function reset(n) {
		let siste = null;
		for (let forsøk = 1; forsøk <= MAKS_RESET_FORSØK; forsøk++) {
			const r = kjør(["pnpm", "exec", "supabase", "db", "reset"], {
				timeout: 8 * 60 * 1000,
			});
			const applisert = [
				...r.ut.matchAll(/Applying migration ([^\s.]+\.sql)/g),
			].map((m) => m[1]);
			siste = { ...r, applisert, n, forsøk };
			if (r.kode === 0) return siste;
			const alleApplisert = applisert.length === migrasjonsFiler.length;
			const erStorageRace = alleApplisert && STORAGE_RACE_MØNSTER.test(r.ut);
			// Reelle feil (migrasjonsfeil, stack nede, ukjent årsak) retries ALDRI.
			if (!erStorageRace || forsøk === MAKS_RESET_FORSØK) return siste;
			console.log(
				`[RUNTIME] INFO reset #${n} forsøk ${forsøk}/${MAKS_RESET_FORSØK}: storage-oppstartsrace etter at alle ${applisert.length} migrasjoner var applisert — venter på storage gjennom Kong og kjører hele resetten på nytt`,
			);
			const klar = await ventPåStorageKlar(120 * 1000);
			console.log(
				`[RUNTIME] INFO reset #${n}: storage ${klar ? "svarer 200" : "ikke klar innen fristen — prøver likevel"}`,
			);
			await pause(3000); // la Kong/healthcheck stabilisere seg før nytt forsøk
		}
		return siste;
	}

	// Stabil starttilstand: ikke start reset mens storage fortsatt booter etter en
	// tidligere restart (best-effort; returnerer straks hvis stacken ikke kjører).
	await ventPåStorageKlar(60 * 1000);

	const reset1 = await reset(1);
	if (reset1.kode !== 0) {
		logg("RUNTIME", false, "(d) supabase db reset #1", reset1.ut.slice(-3000));
		krav.d = false;
	}
	let fp1 = null;
	let versjoner1 = [];
	if (reset1.kode === 0) {
		try {
			versjoner1 = await migrasjonsTelling();
			fp1 = await skjemaFingeravtrykk();
			const alleApplisert =
				versjoner1.length === migrasjonsFiler.length &&
				reset1.applisert.length === migrasjonsFiler.length;
			if (alleApplisert) {
				logg(
					"RUNTIME",
					true,
					"(d) alle migrasjoner applisert + DB svarer",
					`${versjoner1.length}/${migrasjonsFiler.length} migrasjoner i schema_migrations, ${fp1.antallTabeller} public-tabeller, fingeravtrykk ${fp1.hash.slice(0, 16)}…, reset-forsøk=${reset1.forsøk}`,
				);
			} else {
				logg(
					"RUNTIME",
					false,
					"(d) alle migrasjoner applisert",
					`filer=${migrasjonsFiler.length} applisert=${reset1.applisert.length} i-db=${versjoner1.length}`,
				);
				krav.d = false;
			}
		} catch (e) {
			logg("RUNTIME", false, "(d) DB svarer", String(e.message || e));
			krav.d = false;
		}
	}

	if (krav.d) {
		const reset2 = await reset(2);
		if (reset2.kode !== 0) {
			logg(
				"RUNTIME",
				false,
				"(e) supabase db reset #2",
				reset2.ut.slice(-3000),
			);
			krav.e = false;
		} else {
			try {
				const versjoner2 = await migrasjonsTelling();
				const fp2 = await skjemaFingeravtrykk();
				const identisk =
					fp1 &&
					fp2.hash === fp1.hash &&
					versjoner2.length === versjoner1.length;
				if (identisk) {
					logg(
						"RUNTIME",
						true,
						"(e) gjentatt reset idempotent",
						`fingeravtrykk #1 ${fp1.hash.slice(0, 16)}… == #2 ${fp2.hash.slice(0, 16)}… (sha256 identisk)`,
					);
				} else {
					logg(
						"RUNTIME",
						false,
						"(e) gjentatt reset idempotent",
						`fp1=${fp1 && fp1.hash} fp2=${fp2.hash}`,
					);
					krav.e = false;
				}
			} catch (e) {
				logg("RUNTIME", false, "(e) idempotens", String(e.message || e));
				krav.e = false;
			}
		}
	} else {
		logg("RUNTIME", false, "(e) hoppet over", "(d) feilet");
		krav.e = false;
	}

	altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T01 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
