#!/usr/bin/env node
/**
 * verify-WEB-T18.js — selv-verifisering for WEB-T18 (presentasjonssider
 * /om, /for-bonder, /slik-fungerer-det + READ-ONLY-verifisering av
 * Organization JSON-LD på forsiden).
 *
 * SCOPE-DEMARKASJON (plan-fil 2026-06-10): «presentasjonssidene» i WEB-T18
 * er /om, /for-bonder og /slik-fungerer-det. Forsiden (apps/web/src/app/
 * page.tsx) er IKKE del av WEB-T18-leveransen — den eies av WEB-T30 i et
 * parallelt spor og er READ-ONLY her. Dette scriptet verifiserer forsiden
 * kun lesende (curl + parse) på de to punktene ordren eksplisitt krever:
 * gyldig Organization JSON-LD og fravær av eksplisitte statlig-backing-
 * påstander. Tekstlig innholdsansvar for forsiden (inkl. implisitte
 * tilknytningsformuleringer) ligger hos WEB-T30; funn der meldes videre,
 * ikke håndheves her.
 *
 * Krav (ordre WEB-T18 — exit 0 KUN hvis alle passerer):
 *  (s) STATISK  de tre sidene finnes under apps/web/src/app/{om,for-bonder,
 *      slik-fungerer-det}/page.tsx, er server-komponenter (ingen
 *      "use client") og gjenbruker organizationJsonLd fra @/lib/jsonld
 *      (ingen egen JSON-LD-logikk i sidene).
 *  (r) RUNTIME  alle fire ruter (/, /om, /for-bonder, /slik-fungerer-det)
 *      svarer 200 på rå curl (ingen JS-kjøring) og innholdet — overskrifter
 *      og kjernebudskap fra funksjonsspec §3.1 — står i servert HTML (SSR).
 *  (j) JSON-LD  forsiden har <script type="application/ld+json"> med
 *      @context https://schema.org, @type Organization og obligatoriske
 *      felt (name, url, description) — validert READ-ONLY mot servert HTML.
 *      De tre presentasjonssidene har samme Organization JSON-LD (§3.1).
 *  (t) TEKST    ingen påstand om statlig backing / forskningstilknytning i
 *      servert HTML på noen av de fire rutene (rapport-disiplin §11);
 *      i tillegg ingen implisitte tilknytningsformuleringer (offentlig
 *      aktør som aktiv deltaker) på de tre sidene WEB-T18 eier. Ingen
 *      pris-først uten proveny: «proveny» nevnes på forsiden.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T18.js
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
		.replace(/&rarr;|&#x2192;/g, "→")
		.replace(/ /g, " ");
}

function lesLdJson(html) {
	const blokker = [];
	const re = /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g;
	let m;
	while ((m = re.exec(html)) !== null) {
		try {
			blokker.push(JSON.parse(m[1]));
		} catch (e) {
			blokker.push({ __parsefeil: String(e.message || e) });
		}
	}
	return blokker;
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4800) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4710–4800"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

// Lokal Supabase-stack (valgfri her — sidene under test leser ikke DB, men
// next build prerendrer andre ruter; gi env når stacken er oppe).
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
// (s) STATISK — sidene finnes, er SSR og gjenbruker @/lib/jsonld.
// ------------------------------------------------------------------
const SIDER = ["om", "for-bonder", "slik-fungerer-det"];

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
		if (!/from\s+["']@\/lib\/jsonld["']/.test(innhold))
			feil.push(`${navn}/page.tsx gjenbruker ikke @/lib/jsonld`);
		if (!innhold.includes("organizationJsonLd"))
			feil.push(`${navn}/page.tsx bruker ikke organizationJsonLd`);
		if (/"@context"\s*:/.test(innhold) || /"@type"\s*:/.test(innhold))
			feil.push(
				`${navn}/page.tsx har inline JSON-LD-logikk (skal gjenbruke lib)`,
			);
		if (!/export const metadata/.test(innhold))
			feil.push(`${navn}/page.tsx mangler metadata-eksport`);
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s) tre presentasjonssider er SSR og gjenbruker @/lib/jsonld",
		feil.length ? feil.join(" | ") : SIDER.map((s) => `/${s}`).join(", "),
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (r)+(j)+(t) RUNTIME — curl mot servert HTML.
// ------------------------------------------------------------------

// Kjernebudskap per rute (funksjonsspec §3.1) som MÅ stå i rå HTML:
const FORVENTET_INNHOLD = {
	"/": [
		"Kortreist mat, rett fra bonden", // posisjon
		"proveny", // proveny-løfte (aldri pris-først uten proveny)
		"/butikk", // CTA til butikk
	],
	"/om": [
		"Vi gjør matsvinn til måltid", // konsept (matsvinn → ressurs)
		"Verdikjeden, snudd", // verdikjede
		"midtledd", // motpart = midtledd (rapport §20)
	],
	"/for-bonder": [
		"Ingen forhåndsavgift", // gratis (§9)
		"minutter", // sparer tid
		"Compliance på kjøpet", // compliance gratis
		"Bli produsent", // CTA
	],
	"/slik-fungerer-det": [
		"Slik fungerer Kortreist", // kjøperflyt forklart
		"Mikset kurv",
		"Bilen er plukkelageret", // bil-som-plukkelager
		"kjølen ligger i emballasjen", // kjøl i emballasjen
		"Hent", // henteflyt
	],
};

// Rapport-disiplin §11: ingen overselt statlig/forskningstilknytning.
const FORBUDTE_PÅSTANDER = [
	/statlig/i,
	/statsstøtt/i,
	/støttet av (staten|det offentlige|regjeringen)/i,
	/offentlig (støtte|finansiering|backing)/i,
	/innovasjon norge/i,
	/forskningsråd/i,
	/\bSIVA\b/,
	/forskningsprosjekt/i,
	/i samarbeid med (staten|mattilsynet|brønnøysund|debio)/i,
	/godkjent av (staten|mattilsynet)/i,
	/finansiert av/i,
];

// Implisitte tilknytningsformuleringer (gate-funn 2026-06-10): offentlige
// aktører/sertifiseringsaktører skal ikke fremstilles som aktive deltakere
// («følger med», «kobles automatisk», «verifisert av» osv.). Håndheves på
// de tre sidene WEB-T18 eier; forsiden eies av WEB-T30 (READ-ONLY her) og
// dekkes kun av de eksplisitte mønstrene over.
const OFFENTLIG_AKTØR =
	"(mattilsynet|brønnøysund\\w*|debio|skatteetaten|altinn|tolletaten|staten)";
const FORBUDTE_IMPLISITTE = [
	new RegExp(
		`${OFFENTLIG_AKTØR}[^.<]{0,80}(følger med|kobles automatisk|kobles opp|er med oss|samarbeider|støtter|godkjenner oss|backer)`,
		"i",
	),
	new RegExp(
		`(verifisert av|godkjent av|sertifisert av|bekreftet av|kobles automatisk til|i samarbeid med)[^.<]{0,40}${OFFENTLIG_AKTØR}`,
		"i",
	),
];
const IMPLISITT_SJEKK_RUTER = ["/om", "/for-bonder", "/slik-fungerer-det"];

function validerOrganization(ld) {
	const feil = [];
	const org = ld.find((b) => b && b["@type"] === "Organization");
	if (!org) {
		feil.push("ingen JSON-LD-blokk med @type Organization");
		return feil;
	}
	if (org["@context"] !== "https://schema.org")
		feil.push(`@context er ${JSON.stringify(org["@context"])}`);
	if (typeof org.name !== "string" || org.name.trim() === "")
		feil.push("name mangler/tom");
	if (typeof org.url !== "string" || !/^https:\/\//.test(org.url))
		feil.push(`url mangler/ugyldig: ${JSON.stringify(org.url)}`);
	if (typeof org.description !== "string" || org.description.trim() === "")
		feil.push("description mangler/tom");
	return feil;
}

async function hoved() {
	const krav = { s: true, r: true, j: true, t: true };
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
				oppsummerOgAvslutt({ ...krav, r: false, j: false, t: false });
				return;
			}
			const port = await ledigPort(4710);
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
				const r = curl(`${basisUrl}/om`);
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
					"serveren svarte ikke på /om innen 90s",
				);
				oppsummerOgAvslutt({ ...krav, r: false, j: false, t: false });
				return;
			}
		}

		const rFeil = [];
		const jFeil = [];
		const tFeil = [];
		const htmlPerRute = new Map();

		for (const [rute, forventninger] of Object.entries(FORVENTET_INNHOLD)) {
			const res = curl(`${basisUrl}${rute}`);
			if (!res.ok) {
				rFeil.push(`${rute} → HTTP ${res.status} ${res.feil}`.trim());
				continue;
			}
			htmlPerRute.set(rute, res.body);
			const html = normaliserHtml(res.body);
			for (const tekst of forventninger) {
				if (!html.includes(tekst))
					rFeil.push(`${rute}: «${tekst}» ikke i servert HTML (SSR-brudd)`);
			}
		}

		// (j) Organization JSON-LD — forsiden READ-ONLY + de tre sidene.
		for (const rute of ["/", "/om", "/for-bonder", "/slik-fungerer-det"]) {
			const body = htmlPerRute.get(rute);
			if (!body) {
				jFeil.push(`${rute}: ingen HTML å validere (curl feilet)`);
				continue;
			}
			const ld = lesLdJson(body);
			const parsefeil = ld.filter((b) => b.__parsefeil);
			if (parsefeil.length > 0)
				jFeil.push(`${rute}: JSON-LD parsefeil: ${parsefeil[0].__parsefeil}`);
			for (const f of validerOrganization(ld)) jFeil.push(`${rute}: ${f}`);
		}

		// (t) ingen statlig/forsknings-påstand i servert tekst.
		for (const rute of Object.keys(FORVENTET_INNHOLD)) {
			const body = htmlPerRute.get(rute);
			if (!body) {
				tFeil.push(`${rute}: ingen HTML å sjekke (curl feilet)`);
				continue;
			}
			// Strip script/style — sjekk synlig tekst + meta-innhold.
			const tekst = normaliserHtml(
				body
					.replace(/<script[\s\S]*?<\/script>/g, "")
					.replace(/<style[\s\S]*?<\/style>/g, ""),
			);
			for (const mønster of FORBUDTE_PÅSTANDER) {
				const m = tekst.match(mønster);
				if (m)
					tFeil.push(`${rute}: forbudt påstand «${m[0]}» (mønster ${mønster})`);
			}
			if (IMPLISITT_SJEKK_RUTER.includes(rute)) {
				for (const mønster of FORBUDTE_IMPLISITTE) {
					const m = tekst.match(mønster);
					if (m)
						tFeil.push(
							`${rute}: implisitt tilknytningspåstand «${m[0]}» (mønster ${mønster})`,
						);
				}
			}
		}

		logg(
			"RUNTIME",
			rFeil.length === 0,
			"(r) fire ruter curl-lesbare med §3.1-innhold server-rendret",
			rFeil.length
				? rFeil.join(" | ")
				: "/, /om, /for-bonder, /slik-fungerer-det OK",
		);
		krav.r = rFeil.length === 0;

		logg(
			"JSONLD",
			jFeil.length === 0,
			"(j) Organization JSON-LD gyldig (forside READ-ONLY + tre sider)",
			jFeil.length
				? jFeil.join(" | ")
				: "@type Organization med @context/name/url/description på alle fire",
		);
		krav.j = jFeil.length === 0;

		logg(
			"TEKST",
			tFeil.length === 0,
			"(t) ingen statlig backing / forskningstilknytning påstått",
			tFeil.length ? tFeil.join(" | ") : "ingen forbudte påstander funnet",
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
		console.log("verify-WEB-T18: ALLE KRAV PASSERER (s, r, j, t) — exit 0");
		process.exit(0);
	}
	console.log(`verify-WEB-T18: FEILENDE KRAV: ${feilende.join(", ")} — exit 1`);
	process.exit(1);
}

hoved().catch((e) => {
	console.error("verify-WEB-T18: uventet feil:", e);
	process.exit(1);
});
