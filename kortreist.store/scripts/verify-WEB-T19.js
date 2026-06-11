#!/usr/bin/env node
/**
 * verify-WEB-T19.js — selv-verifisering for WEB-T19 (juridiske sider
 * /personvern, /vilkar, /tilgjengelighetserklaering).
 *
 * Sidene er synket mot jurist-leveransene i
 * ../juridisk/leveranser/{personvern,vilkar,tilgjengelighetserklaering}.md
 * (leveransen er fasit). Åpne punkter fra BESLUTNINGSLISTE.md skal stå som
 * [TODO-jurist: ...]-markører på sidene — aldri fylles med fabrikkert
 * innhold (lorem, «fyll inn», fiktive org.nr).
 *
 * Krav (ordre WEB-T19 — exit 0 KUN hvis alle passerer):
 *  (s) STATISK  de tre sidene finnes under apps/web/src/app/{personvern,
 *      vilkar,tilgjengelighetserklaering}/page.tsx, er server-komponenter
 *      (ingen "use client") og har metadata-eksport.
 *  (r) RUNTIME  de tre rutene svarer 200 på rå curl (ingen JS-kjøring) og
 *      kjerneinnholdet står i servert HTML (SSR):
 *      - /personvern: EU/EØS-datajurisdiksjon, samtykke, dataminimering,
 *        rettigheter, Datatilsynet
 *      - /vilkar: selger-identitet, angrerett/ferskvare-unntak,
 *        forbrukerkjøpsloven, norsk rett
 *      - /tilgjengelighetserklaering: WCAG 2.1 nivå AA og EN 301 549
 *  (t) TODO-JURIST-REGEL  åpne jurist-punkter er merket TODO-jurist:
 *      - så lenge siden er merket UTKAST skal minst én TODO-jurist-markør
 *        finnes (åpne punkter eksisterer per BESLUTNINGSLISTE.md)
 *      - ingen åpen klamme-plassholder uten TODO-jurist-prefiks
 *      - ingen fabrikkerte plassholdere: lorem/ipsum, «fyll inn»,
 *        placeholder/TBD, eller utfylt org.nr (venter på registrering)
 *      - ingen voucher-vilkår (B1-blokkert, utenfor scope)
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T19.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start.)
 */

const { spawn, spawnSync } = require("node:child_process");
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
// curl — rå HTTP uten JS-kjøring (SSR-krav).
// ------------------------------------------------------------------
function curl(url) {
	const args = ["-s", "-S", "--max-time", "30"];
	args.push("-w", "\n__HTTP_STATUS__:%{http_code}", url);
	const r = spawnSync("curl", args, {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0 && m && m[1] === "200",
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
		feil: r.stderr || "",
	};
}

// HTML-tekstmatch: React SSR legger inn kommentar-skiller (<!-- -->) og
// HTML-entiteter; normaliser før søk.
function normaliserHtml(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/&amp;/g, "&")
		.replace(/&#x27;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&sect;|&#xa7;/gi, "§")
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

// Lokal Supabase-stack (valgfri her — de juridiske sidene leser ikke DB,
// men next build prerendrer andre ruter; gi env når stacken er oppe).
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

// ------------------------------------------------------------------
// (s) STATISK — sidene finnes, er SSR og har metadata.
// ------------------------------------------------------------------
const SIDER = ["personvern", "vilkar", "tilgjengelighetserklaering"];

function sjekkStatisk() {
	const feil = [];
	for (const navn of SIDER) {
		const sti = path.join(ROT, "apps", "web", "src", "app", navn, "page.tsx");
		if (!fs.existsSync(sti)) {
			feil.push(`${navn}/page.tsx mangler`);
			continue;
		}
		const innhold = fs.readFileSync(sti, "utf8");
		if (innhold.includes('"use client"') || innhold.includes("'use client'"))
			feil.push(`${navn}/page.tsx er klientkomponent (skal være SSR)`);
		if (!/export const metadata/.test(innhold))
			feil.push(`${navn}/page.tsx mangler metadata-eksport`);
		if (!/juridisk\/leveranser/.test(innhold))
			feil.push(
				`${navn}/page.tsx mangler kildehenvisning til juridisk/leveranser`,
			);
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s) tre juridiske sider er SSR med metadata og leveranse-henvisning",
		feil.length ? feil.join(" | ") : SIDER.map((s) => `/${s}`).join(", "),
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (r) RUNTIME — kjerneinnhold som MÅ stå i rå (server-rendret) HTML.
// Strengene er hentet ordrett fra jurist-leveransene i juridisk/leveranser/.
// ------------------------------------------------------------------
const FORVENTET_INNHOLD = {
	"/personvern": [
		"Personvernerklæring",
		"Alt lagres i EU", // datajurisdiksjon EU (§8.2)
		"land utenfor EØS", // EØS + SCC-regulering
		"standardkontrakter (SCC)",
		"samtykke", // rettslig grunnlag art. 6 nr. 1 a
		"Vi samler inn så lite som mulig", // dataminimering
		"retten til å bli glemt", // rettigheter
		"Datatilsynet", // klageadgang
		"behandlingsansvarlig",
	],
	"/vilkar": [
		"Kjøps- og brukervilkår",
		"Selges av", // selger-identitet per vare
		"angrerett", // angrerettregime
		"Ferske matvarer er unntatt angrerett",
		"forbrukerkjøpsloven", // reklamasjon
		"norsk rett", // lovvalg
		"merverdiavgift", // prisopplysning
	],
	"/tilgjengelighetserklaering": [
		"Tilgjengelighetserklæring",
		"WCAG 2.1 nivå AA", // egen standard (design-kanon §8.1/§6)
		"EN 301 549", // europeisk standard (EAA)
		"likestillings- og diskrimineringsloven",
		"Diskrimineringsnemnda", // klageadgang
		"uu@kortreist.store", // tilbakemeldingskanal
	],
};

// ------------------------------------------------------------------
// (t) TODO-jurist-regel — åpne punkter merket, ingenting fabrikkert.
// ------------------------------------------------------------------

// Fabrikkerte plassholdere (skal ALDRI stå i servert HTML):
const FABRIKKERT = [
	/lorem/i,
	/\bipsum\b/i,
	/fyll inn/i,
	/\bplaceholder\b/i,
	/\bTBD\b/,
	// org.nr. venter på selskapsregistrering — sifre rett etter «org.nr.»
	// betyr et fabrikkert nummer:
	/org\.?\s?nr\.?\s*:?\s*\d/i,
];

// Klamme-plassholdere for åpne punkter skal ha TODO-jurist-prefiks.
// («[produsentens navn]» i selger-merkingen er malebeskrivelse, ikke åpent
// punkt, og unntas.)
const UMERKET_PLASSHOLDER =
	/\[(?!TODO-jurist)[^\]]*(utfylles|bekreftes|fylles|erstattes|må opprettes|må bygges|selskapsform|foretaksregister|forretningsadresse|stiftelsens navn)[^\]]*\]/i;

// SCOPE-LÅS: voucher-vilkår er B1-blokkert og skal ikke publiseres her.
const VOUCHER = /voucher/i;

function sjekkTodoRegel(rute, html) {
	const feil = [];
	const tekst = normaliserHtml(
		html
			.replace(/<script[\s\S]*?<\/script>/g, "")
			.replace(/<style[\s\S]*?<\/style>/g, ""),
	);
	for (const mønster of FABRIKKERT) {
		const m = tekst.match(mønster);
		if (m) feil.push(`${rute}: fabrikkert plassholder «${m[0]}»`);
	}
	const umerket = tekst.match(UMERKET_PLASSHOLDER);
	if (umerket)
		feil.push(
			`${rute}: åpent punkt uten TODO-jurist-merking «${umerket[0].slice(0, 60)}»`,
		);
	// Så lenge siden er UTKAST finnes åpne punkter (BESLUTNINGSLISTE.md) —
	// da SKAL minst én TODO-jurist-markør stå i servert tekst. Leverer
	// juristen komplett tekst (UTKAST fjernes), bortfaller kravet.
	if (tekst.includes("UTKAST") && !tekst.includes("TODO-jurist"))
		feil.push(`${rute}: merket UTKAST men ingen TODO-jurist-markør`);
	const v = tekst.match(VOUCHER);
	if (v) feil.push(`${rute}: voucher-vilkår i tekst (B1-blokkert) «${v[0]}»`);
	return feil;
}

async function hoved() {
	const krav = { s: true, r: true, t: true };
	let webProsess = null;

	krav.s = sjekkStatisk();

	try {
		// ---------- web-server: gjenbruk (VERIFY_WEB_URL) eller build+start ----------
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
				oppsummerOgAvslutt({ ...krav, r: false, t: false });
				return;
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
				if (r.ok) {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) {
				logg(
					"RUNTIME",
					false,
					"next start",
					"serveren svarte ikke på /personvern innen 90s",
				);
				oppsummerOgAvslutt({ ...krav, r: false, t: false });
				return;
			}
		}

		const rFeil = [];
		const tFeil = [];

		for (const [rute, forventninger] of Object.entries(FORVENTET_INNHOLD)) {
			const res = curl(`${basisUrl}${rute}`);
			if (!res.ok) {
				rFeil.push(`${rute} → HTTP ${res.status} ${res.feil}`.trim());
				tFeil.push(`${rute}: ingen HTML å sjekke (curl feilet)`);
				continue;
			}
			const html = normaliserHtml(res.body);
			for (const tekstkrav of forventninger) {
				if (!html.includes(tekstkrav))
					rFeil.push(`${rute}: «${tekstkrav}» ikke i servert HTML (SSR-brudd)`);
			}
			for (const f of sjekkTodoRegel(rute, res.body)) tFeil.push(f);
		}

		logg(
			"RUNTIME",
			rFeil.length === 0,
			"(r) tre ruter curl-lesbare; jurist-leveransens kjerneinnhold server-rendret (inkl. WCAG 2.1 AA + EN 301 549 og EU/EØS)",
			rFeil.length
				? rFeil.join(" | ")
				: Object.keys(FORVENTET_INNHOLD).join(", ") + " OK",
		);
		krav.r = rFeil.length === 0;

		logg(
			"TODOJURIST",
			tFeil.length === 0,
			"(t) åpne punkter merket TODO-jurist; ingen fabrikkerte plassholdere/org.nr; ingen voucher-vilkår",
			tFeil.length ? tFeil.join(" | ") : "alle tre ruter OK",
		);
		krav.t = tFeil.length === 0;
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

	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const feilende = Object.entries(krav)
		.filter(([, ok]) => !ok)
		.map(([navn]) => navn);
	console.log("");
	if (feilende.length === 0) {
		console.log("verify-WEB-T19: ALLE KRAV PASSERER (s, r, t) — exit 0");
		process.exit(0);
	}
	console.log(`verify-WEB-T19: FEILENDE KRAV: ${feilende.join(", ")} — exit 1`);
	process.exit(1);
}

hoved().catch((e) => {
	console.error("verify-WEB-T19: uventet feil:", e);
	process.exit(1);
});
