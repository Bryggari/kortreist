#!/usr/bin/env node
/**
 * verify-WEB-T23.js — selv-verifisering for WEB-T23 (nyhetsbrev-påmelding
 * med GDPR-samtykkelogg og dobbel-opt-in-datamodell, migrasjon 0026).
 *
 * Krav (ordre WEB-T23 — exit 0 KUN hvis alle passerer):
 *  (s) STATISK  migrasjon 0026_nyhetsbrev.sql (epost + samtykke + tidsstempel
 *      + bekreftelsestoken + status), NyhetsbrevSkjema.tsx (checkbox UTEN
 *      checked/defaultChecked — aldri forhåndskrysset; lenke til /personvern;
 *      delt SAMTYKKE_TEKST), API-rute med zod-validering (literal true for
 *      samtykke) og CSRF-vern, Footer rendrer skjemaet (delt layout →
 *      presentasjonssidene dekkes).
 *  (d) DB       som anon: RPC nyhetsbrev_meld_pa lagrer rad med status
 *      venter_bekreftelse + samtykke_tidspunkt + samtykke_tekst +
 *      bekreftelsestoken; ugyldig e-post avvises (22023); direkte SELECT på
 *      tabellen avvises (42501); RLS er på og tabellen har INGEN policyer
 *      (lukket — kun service_role/RPC).
 *  (r) RUNTIME  servert HTML (rå curl) har skjemaet i footer med
 *      samtykke-checkbox UTEN checked-attributt og lenke til /personvern;
 *      POST gyldig e-post → 200 og DB-rad med samtykke-tidsstempel;
 *      POST ugyldig e-post → 400; POST uten samtykke → 400 og ingen rad.
 *
 * DB-tilkobling: kun fra env (LOKAL_DB_URL), ev. lastet fra gitignored
 * .env.local — ingen tilkoblingsstreng i kildekode (T34-mønster).
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T23.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start.)
 */

const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	const status = ok ? "PASS" : "FAIL";
	resultater.push({ klasse, ok, navn, detalj });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
}

function lesDbUrl() {
	if (process.env.LOKAL_DB_URL) return process.env.LOKAL_DB_URL;
	const envSti = path.join(ROT, ".env.local");
	if (fs.existsSync(envSti)) {
		const linje = fs
			.readFileSync(envSti, "utf8")
			.split("\n")
			.find((l) => l.startsWith("LOKAL_DB_URL="));
		if (linje) return linje.slice("LOKAL_DB_URL=".length).trim();
	}
	console.error(
		"[verify-WEB-T23] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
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
// curl — rå HTTP uten JS-kjøring (T19-mønster) + JSON-POST.
// ------------------------------------------------------------------
function curl(url, ekstraArgs = []) {
	const args = ["-s", "-S", "--max-time", "30", ...ekstraArgs];
	args.push("-w", "\n__HTTP_STATUS__:%{http_code}", url);
	const r = spawnSync("curl", args, {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0,
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
		feil: r.stderr || "",
	};
}

function postJson(url, body) {
	return curl(url, [
		"-X",
		"POST",
		"-H",
		"Content-Type: application/json",
		"--data",
		JSON.stringify(body),
	]);
}

function normaliserHtml(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/&amp;/g, "&")
		.replace(/&#x27;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/ /g, " ");
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4900) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4810–4900"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

async function hentSupabaseStatus() {
	const r = spawnSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		timeout: 120 * 1000,
	});
	const ut = r.stdout || "";
	const start = ut.indexOf("{");
	const slutt = ut.lastIndexOf("}");
	if (r.status === 0 && start !== -1 && slutt > start) {
		try {
			return JSON.parse(ut.slice(start, slutt + 1));
		} catch {
			return null;
		}
	}
	return null;
}

/** Fjern kommentarer fra TS/TSX før attributt-grep (ord som «checked» i
 *  kommentarer skal ikke gi falsk positiv/negativ). */
function utenKommentarer(kode) {
	return kode
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "")
		.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");
}

// ------------------------------------------------------------------
// (s) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];

	const migSti = path.join(
		ROT,
		"supabase",
		"migrations",
		"0026_nyhetsbrev.sql",
	);
	if (!fs.existsSync(migSti)) {
		feil.push("0026_nyhetsbrev.sql mangler");
	} else {
		const mig = fs.readFileSync(migSti, "utf8");
		for (const krav of [
			"nyhetsbrev_pamelding",
			"epost",
			"samtykke_tidspunkt",
			"samtykke_tekst",
			"bekreftelsestoken",
			"venter_bekreftelse",
			"enable row level security",
			"security definer",
			"nyhetsbrev_meld_pa",
		]) {
			if (!mig.includes(krav)) feil.push(`0026: mangler «${krav}»`);
		}
	}

	const skjemaSti = path.join(
		ROT,
		"apps",
		"web",
		"src",
		"components",
		"NyhetsbrevSkjema.tsx",
	);
	if (!fs.existsSync(skjemaSti)) {
		feil.push("NyhetsbrevSkjema.tsx mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(skjemaSti, "utf8"));
		if (!/type="checkbox"/.test(kode))
			feil.push("NyhetsbrevSkjema: ingen samtykke-checkbox");
		if (/defaultChecked|checked=\{|\bchecked\b/.test(kode))
			feil.push(
				"NyhetsbrevSkjema: checked/defaultChecked i markup (forhåndskryssing forbudt, GDPR)",
			);
		if (!kode.includes('href="/personvern"'))
			feil.push("NyhetsbrevSkjema: mangler lenke til /personvern");
		if (!kode.includes("SAMTYKKE_TEKST"))
			feil.push(
				"NyhetsbrevSkjema: bruker ikke delt SAMTYKKE_TEKST (samtykkelogg må matche UI)",
			);
	}

	const ruteSti = path.join(
		ROT,
		"apps",
		"web",
		"src",
		"app",
		"api",
		"nyhetsbrev",
		"route.ts",
	);
	if (!fs.existsSync(ruteSti)) {
		feil.push("api/nyhetsbrev/route.ts mangler");
	} else {
		const kode = fs.readFileSync(ruteSti, "utf8");
		if (!/from "zod"/.test(kode)) feil.push("route.ts: validerer ikke med zod");
		if (!/z\.literal\(true\)/.test(kode))
			feil.push("route.ts: samtykke er ikke zod-låst til literal true");
		if (!/sammeOpphav/.test(kode)) feil.push("route.ts: mangler CSRF-vern");
		if (!/nyhetsbrev_meld_pa/.test(kode))
			feil.push("route.ts: kaller ikke RPC nyhetsbrev_meld_pa");
	}

	const footerSti = path.join(
		ROT,
		"apps",
		"web",
		"src",
		"components",
		"Footer.tsx",
	);
	const footer = fs.existsSync(footerSti)
		? fs.readFileSync(footerSti, "utf8")
		: "";
	if (!footer.includes("NyhetsbrevSkjema"))
		feil.push("Footer.tsx rendrer ikke NyhetsbrevSkjema");

	logg(
		"STATISK",
		feil.length === 0,
		"(s) migrasjon 0026 + skjema (aldri forhåndskrysset, personvern-lenke) + zod-rute + footer",
		feil.length ? feil.join(" | ") : "alle filer OK",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (d) DB — RPC-kontrakt og lukket tabell, som anon.
// ------------------------------------------------------------------
async function sjekkDb(dbUrl) {
	const feil = [];
	const { Client } = require("pg");
	const klient = new Client({ connectionString: dbUrl });
	await klient.connect();
	const testEpost = `verify-t23-${crypto.randomBytes(6).toString("hex")}@example.test`;
	try {
		// RLS på + ingen policyer (lukket tabell).
		const rls = await klient.query(
			`select relrowsecurity from pg_class
			 where oid = 'public.nyhetsbrev_pamelding'::regclass`,
		);
		if (!rls.rows[0] || rls.rows[0].relrowsecurity !== true)
			feil.push("RLS er ikke aktivert på nyhetsbrev_pamelding");
		const pol = await klient.query(
			`select count(*)::int as n from pg_policies
			 where schemaname = 'public' and tablename = 'nyhetsbrev_pamelding'`,
		);
		if (pol.rows[0].n !== 0)
			feil.push(
				`tabellen har ${pol.rows[0].n} policy(er) — skal være lukket (0)`,
			);

		// Gyldig påmelding som anon → rad med samtykkelogg.
		await klient.query("begin");
		await klient.query("set local role anon");
		await klient.query("select public.nyhetsbrev_meld_pa($1, $2)", [
			testEpost,
			"verify-T23 samtykketekst",
		]);
		await klient.query("reset role");
		const rad = await klient.query(
			`select status, samtykke_tidspunkt, samtykke_tekst,
			        bekreftelsestoken, bekreftet_tidspunkt
			 from public.nyhetsbrev_pamelding where epost = $1`,
			[testEpost],
		);
		if (rad.rowCount !== 1) {
			feil.push("gyldig e-post ga ikke nøyaktig 1 rad");
		} else {
			const r = rad.rows[0];
			if (r.status !== "venter_bekreftelse")
				feil.push(`status «${r.status}» ≠ venter_bekreftelse (dobbel opt-in)`);
			if (!r.samtykke_tidspunkt) feil.push("samtykke_tidspunkt mangler");
			if (!r.samtykke_tekst) feil.push("samtykke_tekst mangler");
			if (!r.bekreftelsestoken) feil.push("bekreftelsestoken mangler");
			if (r.bekreftet_tidspunkt !== null)
				feil.push("bekreftet_tidspunkt satt før bekreftelse");
		}
		await klient.query("rollback");

		// Ugyldig e-post som anon → avvist (22023).
		await klient.query("begin");
		await klient.query("set local role anon");
		try {
			await klient.query("select public.nyhetsbrev_meld_pa($1, $2)", [
				"ikke-en-epost",
				"tekst",
			]);
			feil.push("ugyldig e-post ble AKSEPTERT av RPC");
		} catch (e) {
			if (e.code !== "22023")
				feil.push(`ugyldig e-post ga feilkode ${e.code} (forventet 22023)`);
		}
		await klient.query("rollback");

		// Direkte SELECT som anon → permission denied (42501).
		await klient.query("begin");
		await klient.query("set local role anon");
		try {
			await klient.query("select * from public.nyhetsbrev_pamelding");
			feil.push("anon kan lese tabellen direkte (token-lekkasje)");
		} catch (e) {
			if (e.code !== "42501")
				feil.push(`anon-SELECT ga feilkode ${e.code} (forventet 42501)`);
		}
		await klient.query("rollback");
	} finally {
		try {
			await klient.query("rollback");
		} catch {}
		await klient.end();
	}

	logg(
		"DB",
		feil.length === 0,
		"(d) anon-RPC lagrer samtykkelogg (venter_bekreftelse + tidsstempel + token); ugyldig avvist; tabell lukket",
		feil.length ? feil.join(" | ") : "alle DB-krav OK",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (r) RUNTIME — servert HTML + POST mot kjørende server, DB-rad etter POST.
// ------------------------------------------------------------------
async function sjekkRuntime(dbUrl) {
	const feil = [];
	let webProsess = null;

	try {
		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const status = await hentSupabaseStatus();
			const webEnv = {};
			if (
				status &&
				status.API_URL &&
				(status.ANON_KEY || status.PUBLISHABLE_KEY)
			) {
				webEnv.NEXT_PUBLIC_SUPABASE_URL = status.API_URL;
				webEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY =
					status.ANON_KEY || status.PUBLISHABLE_KEY;
			}
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				logg("RUNTIME", false, "next build", bygg.ut.slice(-2500));
				return false;
			}
			const port = await ledigPort(4810);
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
			const frist = Date.now() + 90 * 1000;
			let oppe = false;
			while (Date.now() < frist) {
				const r = curl(`${basisUrl}/personvern`);
				if (r.ok && r.status === 200) {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) {
				logg("RUNTIME", false, "next start", "serveren svarte ikke innen 90s");
				return false;
			}
		}

		// Markup: skjema i footer på presentasjonsside, ingen forhåndskryssing.
		const side = curl(`${basisUrl}/personvern`);
		if (side.status !== 200) {
			feil.push(`/personvern → HTTP ${side.status}`);
		} else {
			const html = normaliserHtml(side.body);
			const checkboxTag = html.match(/<input[^>]*name="samtykke"[^>]*>/);
			if (!checkboxTag) {
				feil.push("samtykke-checkbox ikke i servert HTML");
			} else {
				if (!/type="checkbox"/.test(checkboxTag[0]))
					feil.push("samtykke-input er ikke checkbox");
				if (/\schecked(\s|=|\/|>)/.test(checkboxTag[0]))
					feil.push(
						`checkbox er FORHÅNDSKRYSSET i servert HTML: ${checkboxTag[0]}`,
					);
			}
			// React 19 SSR kan flytte name-attributtet sist i taggen —
			// attributtrekkefølge er ikke garantert; sjekk begge i samme tag.
			const epostTag = html.match(/<input[^>]*name="epost"[^>]*>/);
			if (!epostTag || !/type="email"/.test(epostTag[0]))
				feil.push("e-post-felt (type=email) ikke i servert HTML");
			if (!html.includes('href="/personvern"'))
				feil.push("personvern-lenke ikke i servert HTML");
			if (!/action="\/api\/nyhetsbrev"/.test(html))
				feil.push("skjemaet poster ikke til /api/nyhetsbrev (no-JS-fallback)");
		}

		// POST gyldig → 200 + DB-rad med samtykke-tidsstempel.
		const { Client } = require("pg");
		const klient = new Client({ connectionString: dbUrl });
		await klient.connect();
		const testEpost = `verify-t23-rt-${crypto.randomBytes(6).toString("hex")}@example.test`;
		try {
			const gyldig = postJson(`${basisUrl}/api/nyhetsbrev`, {
				epost: testEpost,
				samtykke: true,
			});
			if (gyldig.status !== 200 || !/"ok"\s*:\s*true/.test(gyldig.body)) {
				feil.push(
					`POST gyldig → HTTP ${gyldig.status} ${gyldig.body.slice(0, 200)}`,
				);
			} else {
				const rad = await klient.query(
					`select status, samtykke_tidspunkt from public.nyhetsbrev_pamelding
					 where epost = $1`,
					[testEpost],
				);
				if (rad.rowCount !== 1) {
					feil.push("POST gyldig: ingen DB-rad etter 200-svar");
				} else if (
					rad.rows[0].status !== "venter_bekreftelse" ||
					!rad.rows[0].samtykke_tidspunkt
				) {
					feil.push(
						`POST gyldig: rad uten samtykkelogg (status=${rad.rows[0].status})`,
					);
				}
			}

			// POST ugyldig e-post → 400.
			const ugyldig = postJson(`${basisUrl}/api/nyhetsbrev`, {
				epost: "ikke-en-epost",
				samtykke: true,
			});
			if (ugyldig.status !== 400)
				feil.push(
					`POST ugyldig e-post → HTTP ${ugyldig.status} (forventet 400)`,
				);

			// POST uten samtykke → 400 og ingen rad.
			const utenEpost = `verify-t23-us-${crypto.randomBytes(6).toString("hex")}@example.test`;
			const utenSamtykke = postJson(`${basisUrl}/api/nyhetsbrev`, {
				epost: utenEpost,
				samtykke: false,
			});
			if (utenSamtykke.status !== 400)
				feil.push(
					`POST uten samtykke → HTTP ${utenSamtykke.status} (forventet 400)`,
				);
			const ingenRad = await klient.query(
				"select 1 from public.nyhetsbrev_pamelding where epost = $1",
				[utenEpost],
			);
			if (ingenRad.rowCount !== 0)
				feil.push("POST uten samtykke lagret likevel en rad");
		} finally {
			// Rydd opp testdata (superuser via LOKAL_DB_URL).
			await klient.query(
				"delete from public.nyhetsbrev_pamelding where epost like 'verify-t23-%@example.test'",
			);
			await klient.end();
		}
	} finally {
		if (webProsess && webProsess.pid) {
			try {
				process.kill(-webProsess.pid, "SIGTERM");
			} catch {
				try {
					webProsess.kill("SIGTERM");
				} catch {}
			}
		}
	}

	logg(
		"RUNTIME",
		feil.length === 0,
		"(r) skjema i servert HTML uten forhåndskryssing; gyldig POST lagres med samtykke-tidsstempel; ugyldig/uten samtykke → 400",
		feil.length ? feil.join(" | ") : "alle runtime-krav OK",
	);
	return feil.length === 0;
}

async function hoved() {
	const dbUrl = lesDbUrl();
	const krav = { s: true, d: true, r: true };

	krav.s = sjekkStatisk();
	krav.d = await sjekkDb(dbUrl);
	krav.r = await sjekkRuntime(dbUrl);

	const feilende = Object.entries(krav)
		.filter(([, ok]) => !ok)
		.map(([navn]) => navn);
	console.log("");
	if (feilende.length === 0) {
		console.log("verify-WEB-T23: ALLE KRAV PASSERER (s, d, r) — exit 0");
		process.exit(0);
	}
	console.log(`verify-WEB-T23: FEILENDE KRAV: ${feilende.join(", ")} — exit 1`);
	process.exit(1);
}

hoved().catch((e) => {
	console.error("verify-WEB-T23: uventet feil:", e);
	process.exit(1);
});
