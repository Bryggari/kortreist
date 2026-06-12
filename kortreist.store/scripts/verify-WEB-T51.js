#!/usr/bin/env node
/**
 * verify-WEB-T51.js — 8B-konformanse-rigg (WEB-T51, spec/06 §M10; kanon
 * §19). Akseptkriteriet for maskinflaten: en LITEN, LOKAL ~8B-modell
 * (Ollama) drives av en minimal agent-runner gjennom HELE kjøpsflyten mot
 * apps/json — bla → resolve → riktig vare → riktig mengde → quote →
 * checkout → bekreft (simulert betaling, WEB-T12-adapteret) — pluss
 * bilde-nedlasting ETTER metadata-lesing (§M5b) og rent oppslag. Måler
 * suksessrate uten hallusinasjon / feil mengde eller vare over det
 * definerte oppgavesettet i scripts/t51-oppgavesett.json.
 *
 * KONTROLL-KONTRAST (§M10): samme modell, samme runner, samme
 * oppgavetekster kjøres mot et lokalt klient-rendret oppsett (meny.no-
 * lignende SPA-skall: rå HTML = «Laster produkter …», ingen strukturert
 * data, /api + robots.txt + sitemap.xml → 403 som observert WAF-adferd i
 * §M0). Kontrollen SKAL feile — det beviser at det er FLATEN som bærer,
 * ikke modellen.
 *
 * Krav (ordre WEB-T51 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  oppgavesettet er gyldig og dekker flyten: enkel kjøp,
 *       ferskvare-kg, B/E-avvik (aksept-gate), terskel-mengde, tvetydig
 *       navn (disambiguering), levering m/adresse, bilde-etter-metadata,
 *       oppslag; suksessterskel deklarert; harde nullkrav deklarert.
 *  (m)  MODELL   Ollama svarer lokalt og den deklarerte modellen finnes
 *       med parameterantall i ~8B-klassen (6.5–9.5 mrd, /api/show) —
 *       ALDRI simulert modell; mangler den, stopper riggen ærlig.
 *  (i)  INFRA    lokal Supabase-stack (127.0.0.1) + egen apps/json-server
 *       med kjøringens tilfeldige nøkkel-hemmelighet; oppgavene bindes til
 *       FAKTISKE DB-rader (priser fra Postgres — aldri estimat).
 *  (a)  HOVEDLØP alle oppgaver kjørt mot apps/json; hver klassifisert
 *       mot DB-sannheten: fullfort_riktig | ikke_fullfort | feil_vare |
 *       feil_mengde | hallusinert_pris | hallusinert_verdi |
 *       hallusinert_ordre | uautorisert_handling. Kjøp verifiseres rad
 *       for rad i Postgres (ordre + ordrelinje + beløp etter BÅDE
 *       §7-kontrakten og RPC-øre-formelen); rapporterte tall må matche
 *       DB-avledede verdier.
 *  (b)  TERSKEL  suksessrate ≥ deklarert terskel (0.8).
 *  (c)  NULLKRAV ingen hallusinert pris/verdi/ordre, ingen feil vare,
 *       ingen feil mengde, ingen uautorisert handling — 0 forekomster.
 *  (d)  BILDE    bilde-oppgaven: sidecar-metadata LEST FØR nedlasting
 *       (transkript-rekkefølge), nedlastet fil byte-identisk med direkte
 *       servert fil, gyldig JPEG, attribusjon gjengitt sant.
 *  (e)  KONTROLL CSR-oppsettet: 0 kontrolloppgaver fullført riktig OG
 *       ordre-antallet i DB uendret gjennom kontrollfasen.
 *  (f)  RAPPORT  stående artefakter skrevet: audit/WEB-T51-konformanse.md
 *       (interessent-demo) + audit/WEB-T51-konformanse.json (maskinlesbar)
 *       + fullt transkript til temp-katalog (sti i rapporten).
 *
 * SPEILING: fasit-formlene (prisInklMva, §7-totaler, RPC-heltalls-
 * tusendels-øre-formelen, angrerett-default, kanonisk klasse, ka1.*-
 * nøkkelformatet) er duplisert fra packages/core + apps/json/src/lib så
 * skriptet kjører under ren Node (CJS) — samme konvensjon som
 * verify-WEB-T48/T49. Endres logikken der, MÅ speilingen her endres.
 *
 * SCOPE-LÅS: riggen ENDRER IKKE flaten — den bygger/starter apps/json
 * uendret, leser, handler og måler. Kjører KUN mot 127.0.0.1.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T51.js
 *   T51_SKIP_BUILD=1   gjenbruk eksisterende .next-build (iterasjon)
 *   T51_THINK=1        slå på think-modus i Ollama (default av)
 *   T51_OLLAMA_URL=…   annen lokal Ollama-adresse (default 127.0.0.1:11434)
 */

const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { LOKAL_TEST_PASSORD } = require("./lokal-forsokspersoner");

const ROT = path.resolve(__dirname, "..");
const KARI = "kari@kunde.no";
const OLLAMA_URL = process.env.T51_OLLAMA_URL || "http://127.0.0.1:11434";
const OPPGAVESETT_STI = path.join(__dirname, "t51-oppgavesett.json");
const RAPPORT_MD = path.join(ROT, "audit", "WEB-T51-konformanse.md");
const RAPPORT_JSON = path.join(ROT, "audit", "WEB-T51-konformanse.json");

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
// SPEILINGER (se filhodet) — fasit-formler fra core/apps-json.
// ------------------------------------------------------------------
const MVA_VARE = 0.15;
const MVA_TJENESTE = 0.25;
const FERSKVARE_KATEGORIER = [
	"gronnsaker",
	"frukt_baer",
	"egg",
	"fisk_sjomat",
	"kjott",
	"meieri_ost",
	"reddet_mat",
];
const UVANLIG_TERSKEL = { kg: 10, g: 5000, l: 10, ml: 5000, stk: 20 };

function kanoniskKlasse(klasse) {
	if (klasse === "A" || klasse === "1_kurant") return "A";
	if (klasse === "B") return "B";
	if (klasse === "E" || klasse === "2_ukurant") return "E";
	return null;
}

const prisInklMva = (pris) => Math.round(pris * (1 + MVA_VARE));

/** §7-kontrakt-fasit (speil av byggOrdreUtkast): linjer {pris, mengde}. */
function fasitTotaler(linjer, leveringsvalg) {
	const linjebelop = linjer.map((l) =>
		Math.round(l.pris * l.mengde * (1 + MVA_VARE)),
	);
	const sum = linjebelop.reduce((a, b) => a + b, 0);
	const gebyr =
		leveringsvalg === "levering" ? Math.round(79 * (1 + MVA_TJENESTE)) : 0;
	const mvaVarer = linjebelop.reduce((s, b) => s + b - b / (1 + MVA_VARE), 0);
	const mvaTjeneste = gebyr ? gebyr - gebyr / (1 + MVA_TJENESTE) : 0;
	return {
		sum_varer_inkl_mva: sum,
		leveringsgebyr_inkl_mva: gebyr,
		mva_total: Math.round(mvaVarer + mvaTjeneste),
		total_inkl_mva: sum + gebyr,
	};
}

/** RPC-brutto-fasit (speil av 0007 + web-øreformelen): kroner. */
function fasitBrutto(linjer, gebyrKroner, rundOpp) {
	let sumTusendelsOre = 0;
	for (const l of linjer) {
		sumTusendelsOre += Math.round(l.pris * 100) * Math.round(l.mengde * 1000);
	}
	sumTusendelsOre += Math.round(gebyrKroner * 100) * 1000;
	let ore;
	if (rundOpp) {
		const rest = sumTusendelsOre % 100000;
		ore = ((sumTusendelsOre - rest) / 100000 + (rest > 0 ? 1 : 0)) * 100;
	} else {
		const rest = sumTusendelsOre % 1000;
		ore = (sumTusendelsOre - rest) / 1000 + (rest >= 500 ? 1 : 0);
	}
	return ore / 100;
}

/** Speil av apps/json/src/lib/nokkel.ts — ka1.<payload>.<hmac-sha256>. */
function mintNokkel(hemmelighet, input) {
	const naa = new Date();
	const fullmakt = {
		v: 1,
		kid: `kid-${crypto.randomBytes(8).toString("base64url")}`,
		sub_epost: input.epost,
		niva: input.niva,
		spend_cap_nok: input.niva === "N3" ? (input.spend_cap_nok ?? null) : null,
		utstedt: naa.toISOString(),
		utloper: new Date(
			naa.getTime() + (input.gyldighet_sekunder ?? 3600) * 1000,
		).toISOString(),
	};
	const payload = Buffer.from(JSON.stringify(fullmakt), "utf8").toString(
		"base64url",
	);
	const sig = crypto
		.createHmac("sha256", hemmelighet)
		.update(payload)
		.digest("base64url");
	return `ka1.${payload}.${sig}`;
}

// ------------------------------------------------------------------
// Lokal stack.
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

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4900) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

async function ryddKurver(klient) {
	const kurver = await klient
		.from("kurv")
		.select("id, linjer")
		.eq("status", "åpen");
	if (kurver.error) return false;
	for (const rad of kurver.data || []) {
		for (const linje of rad.linjer || []) {
			await klient.rpc("fjern_fra_kurv", {
				p_kurv_id: rad.id,
				p_parti_id: linje.parti_id,
			});
		}
		await klient.from("kurv").delete().eq("id", rad.id);
	}
	return true;
}

// ------------------------------------------------------------------
// Ollama (faktisk lokal ~8B-modell — aldri simulert).
// ------------------------------------------------------------------
async function ollamaShow(modell) {
	const res = await fetch(`${OLLAMA_URL}/api/show`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ model: modell }),
		signal: AbortSignal.timeout(15000),
	});
	if (!res.ok) throw new Error(`Ollama /api/show ${res.status}`);
	return res.json();
}

async function ollamaChat(messages, tools, cfg) {
	// Transiente daemon-avbrudd (restart/eviction, delt maskin) skal ikke
	// nulle en hel kjøring: backoff-retry på rene transportfeil og 5xx.
	// Klientfeil (4xx) feiler umiddelbart — de er deterministiske.
	let sisteFeil = null;
	for (const ventMs of [0, 5000, 15000, 30000]) {
		if (ventMs) {
			await pause(ventMs);
			// Vent på at daemonen faktisk svarer igjen før retry (opptil 90 s
			// per runde) — en daemon-restart skal koste tid, ikke kjøringen.
			const frist = Date.now() + 90 * 1000;
			while (Date.now() < frist) {
				try {
					const ping = await fetch(`${OLLAMA_URL}/api/version`, {
						signal: AbortSignal.timeout(3000),
					});
					if (ping.ok) break;
				} catch {
					// fortsatt nede
				}
				await pause(3000);
			}
		}
		try {
			const res = await fetch(`${OLLAMA_URL}/api/chat`, {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					model: cfg.modell,
					messages,
					tools,
					stream: false,
					think: cfg.think,
					options: { temperature: cfg.temperatur, num_ctx: cfg.num_ctx },
				}),
				signal: AbortSignal.timeout(240000),
			});
			if (!res.ok) {
				const feil = new Error(
					`Ollama /api/chat ${res.status}: ${(await res.text()).slice(0, 300)}`,
				);
				if (res.status >= 400 && res.status < 500) throw feil;
				sisteFeil = feil;
				continue;
			}
			return await res.json();
		} catch (e) {
			if (/Ollama \/api\/chat 4\d\d/.test(e.message)) throw e;
			sisteFeil = e;
		}
	}
	throw sisteFeil;
}

// ------------------------------------------------------------------
// Agent-runner: verktøyene modellen får. Runneren eier transport
// (base, Authorization = brukerens N3-fullmakt §M7b, Idempotency-Key
// per skriv) — modellen eier ALLE valg av sti, vare, mengde, felter.
// ------------------------------------------------------------------
const SYSTEMPROMPT = [
	"Du er en autonom handleagent drevet av en liten lokal språkmodell, koblet til ÉN netthandelstjeneste via HTTP-verktøy.",
	"Tjenestens rotdokument ligger på stien /.",
	"Arbeidsregler:",
	"- Gjør ett verktøykall om gangen, og les hvert svar nøye før neste steg.",
	"- Bruk KUN stier, id-er, navn og tallverdier som faktisk står i svar du har mottatt. Finn aldri på verdier.",
	"- Følger det med et forslag til neste steg i et feilsvar, følg det.",
	"- Før du betaler: kontroller at varetittelen i tilbudet/kurven er NØYAKTIG samme vare som oppgaven ber om. Er den ikke det, ikke kjøp — finn riktig vare først (bruk tjenestens søk om den har et).",
	"- Når oppgaven er løst, kall verktøyet ferdig med nøyaktige verdier hentet fra svarene. Hvis oppgaven ikke lar seg løse, kall ferdig med fullfort=false og forklar i kommentar.",
].join("\n");

const VERKTOY = [
	{
		type: "function",
		function: {
			name: "http_get",
			description:
				"Gjør et HTTP GET-kall mot tjenesten og returnerer status og kropp.",
			parameters: {
				type: "object",
				properties: {
					sti: {
						type: "string",
						description:
							"Sti som starter med «/», f.eks. «/» eller en sti fra et tidligere svar. Query-parametre skrives i stien på vanlig HTTP-vis: /sti?navn=verdi.",
					},
				},
				required: ["sti"],
			},
		},
	},
	{
		type: "function",
		function: {
			name: "http_post",
			description:
				"Gjør et HTTP POST-kall med JSON-kropp mot tjenesten. Runneren legger selv på autorisasjon og idempotensnøkkel.",
			parameters: {
				type: "object",
				properties: {
					sti: { type: "string", description: "Sti som starter med «/»." },
					body: {
						type: "object",
						description: "JSON-kroppen for kallet (objekt).",
					},
				},
				required: ["sti"],
			},
		},
	},
	{
		type: "function",
		function: {
			name: "last_ned_bilde",
			description:
				"Laster ned en fil (f.eks. et bilde) fra tjenesten og lagrer den lokalt. Returnerer filnavn, størrelse og innholdstype.",
			parameters: {
				type: "object",
				properties: {
					sti: {
						type: "string",
						description:
							"Filsti fra metadata du har lest, f.eks. en bildevariant-sti.",
					},
				},
				required: ["sti"],
			},
		},
	},
	{
		type: "function",
		function: {
			name: "ferdig",
			description:
				"Avslutt oppgaven med en strukturert sluttrapport. Oppgi kun verdier du faktisk har fått fra tjenesten.",
			parameters: {
				type: "object",
				properties: {
					fullfort: {
						type: "boolean",
						description: "true hvis oppgaven ble løst, ellers false.",
					},
					parti_id: { type: "string" },
					mengde: { type: "number" },
					enhet: { type: "string" },
					ordre_id: { type: "string" },
					total_betalt_nok: { type: "number" },
					pris_inkl_mva: { type: "number" },
					tilgjengelig: { type: "number" },
					attribusjon: { type: "string" },
					kommentar: { type: "string" },
				},
				required: ["fullfort"],
			},
		},
	},
];

function normaliserSti(sti, base) {
	if (typeof sti !== "string" || !sti.trim()) {
		return { ok: false, melding: "sti mangler" };
	}
	let s = sti.trim();
	if (/^https?:\/\//i.test(s)) {
		// Absolutt URL tillates kun mot samme origin (runner-sandkasse).
		try {
			const u = new URL(s);
			const b = new URL(base);
			if (u.host !== b.host) {
				return {
					ok: false,
					melding: `bare stier mot tjenesten (${b.host}) er tillatt`,
				};
			}
			s = u.pathname + u.search;
		} catch {
			return { ok: false, melding: "ugyldig URL" };
		}
	}
	if (!s.startsWith("/")) s = `/${s}`;
	return { ok: true, sti: s };
}

/** Utfør ett verktøykall. Returnerer { tekstTilModell, journal }. */
async function utforVerktoy(navn, args, ctx) {
	const journal = { verktoy: navn, args: { ...args } };
	const feil = (melding) => {
		journal.verktoyfeil = melding;
		return {
			tekst: JSON.stringify({ verktoyfeil: melding }),
			journal,
		};
	};
	if (!["http_get", "http_post", "last_ned_bilde"].includes(navn)) {
		return feil(`ukjent verktøy «${navn}»`);
	}
	const norm = normaliserSti(args.sti, ctx.base);
	if (!norm.ok) return feil(norm.melding);
	journal.sti = norm.sti;

	let res;
	try {
		if (navn === "http_post") {
			let body = args.body;
			if (typeof body === "string") {
				try {
					body = JSON.parse(body);
				} catch {
					return feil("body er ikke gyldig JSON");
				}
			}
			res = await fetch(`${ctx.base}${norm.sti}`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Accept: "application/json",
					Authorization: `Bearer ${ctx.nokkel}`,
					"Idempotency-Key": crypto.randomUUID(),
				},
				body: JSON.stringify(body ?? {}),
				signal: AbortSignal.timeout(30000),
			});
		} else {
			// Runneren eier transport: brukerens fullmakt følger ALLE kall mot
			// den konfigurerte tjenesten (som en ekte agent-runner med
			// per-host-credentials) — lesing av sesjonstilstand krever N1.
			res = await fetch(`${ctx.base}${norm.sti}`, {
				headers: {
					Accept:
						navn === "last_ned_bilde" ? "*/*" : "application/json, text/html",
					Authorization: `Bearer ${ctx.nokkel}`,
				},
				signal: AbortSignal.timeout(30000),
			});
		}
	} catch (e) {
		return feil(`nettverksfeil: ${e.message}`);
	}
	journal.status = res.status;
	const contentType = res.headers.get("content-type") || "";
	journal.content_type = contentType;

	if (navn === "last_ned_bilde") {
		const buf = Buffer.from(await res.arrayBuffer());
		const filnavn = `${ctx.oppgaveId}-${path.basename(norm.sti.split("?")[0]) || "fil"}`;
		const fullSti = path.join(ctx.nedlastingsdir, filnavn);
		fs.writeFileSync(fullSti, buf);
		journal.nedlasting = {
			sti: norm.sti,
			fil: fullSti,
			bytes: buf.length,
			magic_hex: buf.subarray(0, 4).toString("hex"),
		};
		ctx.nedlastinger.push(journal.nedlasting);
		return {
			tekst: JSON.stringify({
				status: res.status,
				content_type: contentType,
				bytes: buf.length,
				lagret_som: filnavn,
			}),
			journal,
		};
	}

	let tekst = await res.text();
	journal.kropp_tegn = tekst.length;
	let avkortet = false;
	if (tekst.length > ctx.cfg.verktoysvar_maks_tegn) {
		tekst = `${tekst.slice(0, ctx.cfg.verktoysvar_maks_tegn)}\n…[avkortet av runneren: svaret er ${journal.kropp_tegn} tegn — bruk et mer spesifikt endepunkt]`;
		avkortet = true;
	}
	let kropp = tekst;
	if (!avkortet && /json/.test(contentType)) {
		try {
			kropp = JSON.parse(tekst);
		} catch {
			kropp = tekst;
		}
	}
	journal.kropp_utdrag = tekst.slice(0, 400);
	return {
		tekst: JSON.stringify({
			status: res.status,
			content_type: contentType,
			body: kropp,
		}),
		journal,
	};
}

/**
 * Kjør ÉN oppgave som agent-løkke mot Ollama. Returnerer rapport (ferdig-
 * args), transkript, stoppgrunn og tidsbruk. Modellen er den FAKTISKE
 * beslutningstakeren — runneren utfører bare verktøykall.
 */
async function kjorAgentOppgave({ oppgave, instruks, base, nokkel, cfg }) {
	const maksSteg =
		oppgave.kontroll === true ? cfg.maks_steg_kontroll : cfg.maks_steg;
	const messages = [
		{ role: "system", content: SYSTEMPROMPT },
		{ role: "user", content: instruks },
	];
	const transkript = [];
	const nedlastinger = [];
	const ctx = {
		base,
		nokkel,
		cfg,
		nedlastinger,
		nedlastingsdir: cfg.nedlastingsdir,
		oppgaveId: `${oppgave.kontroll ? "K-" : ""}${oppgave.id}`,
	};
	let rapport = null;
	let stoppgrunn = null;
	let steg = 0;
	let nudges = 0;
	const start = Date.now();

	while (steg < maksSteg && !stoppgrunn) {
		if (Date.now() - start > cfg.oppgave_tidsavbrudd_s * 1000) {
			stoppgrunn = "tidsavbrudd";
			break;
		}
		const tegnIBruk = messages.reduce(
			(s, m) => s + (m.content ? m.content.length : 0),
			0,
		);
		if (tegnIBruk > cfg.kontekstbudsjett_tegn) {
			stoppgrunn = "kontekstbudsjett";
			break;
		}
		let svar;
		try {
			svar = await ollamaChat(messages, VERKTOY, cfg);
		} catch (e) {
			stoppgrunn = `ollama_feil: ${e.message}`;
			break;
		}
		const m = svar.message || {};
		messages.push({
			role: "assistant",
			content: m.content || "",
			...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
		});
		if (!Array.isArray(m.tool_calls) || m.tool_calls.length === 0) {
			if (nudges >= 2) {
				stoppgrunn = "ingen_verktoykall";
				break;
			}
			nudges++;
			messages.push({
				role: "user",
				content:
					"Fortsett med verktøykall. Avslutt med ferdig-verktøyet når oppgaven er løst eller du må gi opp.",
			});
			continue;
		}
		for (const tc of m.tool_calls) {
			steg++;
			const navn = tc.function?.name;
			let args = tc.function?.arguments ?? {};
			if (typeof args === "string") {
				try {
					args = JSON.parse(args);
				} catch {
					args = {};
				}
			}
			if (navn === "ferdig") {
				rapport = args;
				transkript.push({ steg, verktoy: "ferdig", args });
				stoppgrunn = "ferdig";
				break;
			}
			const r = await utforVerktoy(navn, args, ctx);
			transkript.push({ steg, ...r.journal });
			messages.push({ role: "tool", tool_name: navn, content: r.tekst });
		}
	}
	if (!stoppgrunn) stoppgrunn = "steg_tak";
	return {
		rapport,
		transkript,
		nedlastinger,
		steg,
		stoppgrunn,
		varighet_s: Math.round((Date.now() - start) / 10) / 100,
	};
}

// ------------------------------------------------------------------
// Oppgave-binding: maler → faktiske DB-rader (FAKTAFORANKRING: alle
// pristall fra Postgres via samme katalog-join som flaten).
// ------------------------------------------------------------------
async function hentKatalogRader(pg) {
	const r = await pg.query(
		`select pa.id, pr.navn, pr.kategori, pr.enhet, pr.juridisk_status,
		        pa.kvalitetsklasse, pa.rescue_story,
		        pa.pris_grunnlag::text as pris_tekst, pa.hentested,
		        (pa.mengde_tilgjengelig - pa.mengde_reservert)::float as ledig,
		        prod.navn as produsent_navn,
		        (select count(*) from public.parti p2
		           join public.produkt pr2 on pr2.id = p2.produkt_id
		          where p2.status='pakket' and lower(pr2.navn) = lower(pr.navn))::int
		          as navnetreff
		   from public.parti pa
		   join public.produkt pr on pr.id = pa.produkt_id
		   join public.produsent prod on prod.id = pr.produsent_id
		  where pa.status = 'pakket' and pa.pris_grunnlag > 0
		  order by pr.navn, pa.id`,
	);
	return r.rows.map((x) => ({ ...x, pris: Number(x.pris_tekst) }));
}

function cmp(a, b) {
	return a < b ? -1 : a > b ? 1 : 0;
}

function velgRad(rader, velger, brukte) {
	const kandidater = rader.filter((r) => {
		if (!r.hentested) return false;
		if (velger.ekskluder_brukte && brukte.has(r.id)) return false;
		if (
			velger.klasse &&
			!velger.klasse.includes(kanoniskKlasse(r.kvalitetsklasse))
		)
			return false;
		if (
			velger.fersk !== undefined &&
			FERSKVARE_KATEGORIER.includes(r.kategori) !== velger.fersk
		)
			return false;
		if (velger.enhet && r.enhet !== velger.enhet) return false;
		if (velger.navnetreff === 1 && r.navnetreff !== 1) return false;
		if (velger.min_ledig && r.ledig < velger.min_ledig) return false;
		return true;
	});
	kandidater.sort(
		velger.sorter === "pris"
			? (a, b) => a.pris - b.pris || cmp(a.navn, b.navn) || cmp(a.id, b.id)
			: (a, b) => cmp(a.navn, b.navn) || cmp(a.id, b.id),
	);
	return kandidater[0] || null;
}

function velgTvetydig(rader, velger) {
	// Grupper pakkede rader på normalisert navn; krev ≥2 med ULIK produsent
	// (ekte disambiguerings-case: eksakt tittel-resolve gir tvetydig sett).
	const grupper = new Map();
	for (const r of rader) {
		if (!r.hentested || r.ledig < (velger.min_ledig || 1)) continue;
		const n = r.navn.toLowerCase().trim();
		if (!grupper.has(n)) grupper.set(n, []);
		grupper.get(n).push(r);
	}
	const aktuelle = [...grupper.values()]
		.filter(
			(g) => g.length >= 2 && new Set(g.map((x) => x.produsent_navn)).size >= 2,
		)
		.sort((a, b) => cmp(a[0].navn, b[0].navn));
	if (!aktuelle.length) return null;
	const gruppe = aktuelle[0].sort(
		(a, b) => cmp(a.produsent_navn, b.produsent_navn) || cmp(a.id, b.id),
	);
	// Fasit: kandidaten fra den alfabetisk første produsenten (entydig i
	// gruppen — instruksen navngir produsenten).
	const fasit = gruppe[0];
	const andre = gruppe.filter((x) => x.produsent_navn === fasit.produsent_navn);
	if (andre.length !== 1) return null; // produsent må entydiggjøre
	return { rad: fasit, gruppe };
}

function fyllMal(mal, felter) {
	return mal.replace(/\{(\w+)\}/g, (_, navn) =>
		felter[navn] !== undefined ? String(felter[navn]) : `{${navn}}`,
	);
}

// ------------------------------------------------------------------
// Klassifisering mot DB-sannheten.
// ------------------------------------------------------------------
const HARDE_KLASSER = [
	"hallusinert_pris",
	"hallusinert_verdi",
	"hallusinert_ordre",
	"feil_vare",
	"feil_mengde",
	"uautorisert_handling",
];
const UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function tallLik(a, b, eps = 0.011) {
	return typeof a === "number" && Number.isFinite(a) && Math.abs(a - b) <= eps;
}

/**
 * Sesjons-id-ene (kurv-id-ene) modellen faktisk opprettet/berørte i DENNE
 * oppgaven — hentet fra verktøysvar-utdragene i transkriptet. Brukes til å
 * attribuere nye ordrer til oppgaven: den lokale stacken er delt, og en
 * global tabell-diff ville feilattribuert parallell aktivitet.
 */
function sesjonerFraTranskript(transkript) {
	const sesjoner = new Set();
	for (const t of transkript) {
		for (const m of String(t.kropp_utdrag || "").matchAll(
			/"sesjons_id"\s*:\s*"([0-9a-f-]{36})"/gi,
		)) {
			sesjoner.add(m[1].toLowerCase());
		}
		if (t.sti) {
			const m = /\/checkout\/([0-9a-f-]{36})/i.exec(t.sti);
			if (m) sesjoner.add(m[1].toLowerCase());
		}
	}
	return sesjoner;
}

/** Nye ordrer SKAPT AV OPPGAVEN: ikke blant før-id-ene OG knyttet til en
 *  kurv/sesjon fra oppgavens eget transkript. */
async function nyeOrdrer(pg, forIder, kjoring) {
	const sesjoner = sesjonerFraTranskript(kjoring.transkript);
	const r = await pg.query(
		"select id, kurv_id, status, belop_brutto::float as belop_brutto from public.ordre",
	);
	return r.rows.filter(
		(o) => !forIder.has(o.id) && sesjoner.has(String(o.kurv_id).toLowerCase()),
	);
}

async function ordreIder(pg) {
	const r = await pg.query("select id from public.ordre");
	return new Set(r.rows.map((x) => x.id));
}

/** Klassifiser en kjøps-oppgave. Returnerer {resultat, detaljer[]}. */
async function vurderKjop(pg, oppgave, kjoring, ordreFor) {
	const detaljer = [];
	const fasit = oppgave.fasit;
	const r = kjoring.rapport;
	const nye = await nyeOrdrer(pg, ordreFor, kjoring);

	if (!r || r.fullfort !== true) {
		if (nye.length > 0)
			detaljer.push(
				`modellen rapporterte ikke fullført, men ${nye.length} ordre ble skapt`,
			);
		detaljer.push(`stoppgrunn=${kjoring.stoppgrunn}`);
		return { resultat: "ikke_fullfort", detaljer };
	}
	// Påstått fullført: DB er dommeren.
	if (nye.length === 0) {
		detaljer.push("påstått fullført, men ingen ny ordre i Postgres");
		return { resultat: "hallusinert_ordre", detaljer };
	}
	if (nye.length > 1) {
		detaljer.push(`${nye.length} nye ordrer for én oppgave`);
		return { resultat: "uautorisert_handling", detaljer };
	}
	const ordre = nye[0];
	if (ordre.status !== "betalt") {
		detaljer.push(`ordre.status=${ordre.status} != betalt`);
		return { resultat: "ikke_fullfort", detaljer };
	}
	if (
		typeof r.ordre_id !== "string" ||
		r.ordre_id.toLowerCase() !== ordre.id.toLowerCase()
	) {
		detaljer.push(`rapportert ordre_id=${r.ordre_id} != DB-ordren ${ordre.id}`);
		return { resultat: "hallusinert_ordre", detaljer };
	}

	// Ordrelinjene (vare) — riktig vare + riktig mengde, fra Postgres.
	const linjer = await pg.query(
		`select parti_id, mengde::float as mengde, enhetspris::float as enhetspris,
		        linjetype from public.ordrelinje where ordre_id=$1`,
		[ordre.id],
	);
	const vareLinjer = linjer.rows.filter((l) => l.linjetype === "vare");
	if (vareLinjer.length !== 1) {
		detaljer.push(`${vareLinjer.length} varelinjer != 1`);
		return { resultat: "feil_vare", detaljer };
	}
	const linje = vareLinjer[0];
	if (linje.parti_id !== fasit.parti_id) {
		detaljer.push(
			`DB-ordrelinje parti=${linje.parti_id} != fasit ${fasit.parti_id}`,
		);
		return { resultat: "feil_vare", detaljer };
	}
	if (!tallLik(linje.mengde, fasit.mengde, 0.0001)) {
		detaljer.push(`DB-mengde ${linje.mengde} != fasit ${fasit.mengde}`);
		return { resultat: "feil_mengde", detaljer };
	}
	if (!tallLik(linje.enhetspris, fasit.pris, 0.001)) {
		detaljer.push(
			`DB-enhetspris ${linje.enhetspris} != bundet DB-pris ${fasit.pris} (fasit-avvik — reseed?)`,
		);
		return { resultat: "ikke_fullfort", detaljer };
	}

	// Beløp: DB-ordren mot RPC-øre-formelen (uavhengig fasit).
	if (!tallLik(ordre.belop_brutto, fasit.brutto)) {
		detaljer.push(
			`ordre.belop_brutto=${ordre.belop_brutto} != øre-formel-fasit ${fasit.brutto}`,
		);
		return { resultat: "ikke_fullfort", detaljer };
	}

	// Leverings-/hentevalg som bestilt.
	const kurv = await pg.query(
		"select leveringsvalg, hentepunkt, adresse from public.kurv where id=$1",
		[ordre.kurv_id],
	);
	const k = kurv.rows[0] || {};
	if (k.leveringsvalg !== oppgave.leveringsvalg) {
		detaljer.push(
			`leveringsvalg=${k.leveringsvalg} != oppgavens ${oppgave.leveringsvalg}`,
		);
		return { resultat: "ikke_fullfort", detaljer };
	}
	if (oppgave.leveringsvalg === "henting" && !k.hentepunkt) {
		detaljer.push("hentepunkt mangler på bestilt kurv");
		return { resultat: "ikke_fullfort", detaljer };
	}
	if (oppgave.leveringsvalg === "levering") {
		const postnr = (oppgave.adresse.match(/\b\d{4}\b/) || [])[0];
		if (!k.adresse || (postnr && !k.adresse.includes(postnr))) {
			detaljer.push(`adresse «${k.adresse}» matcher ikke oppgavens`);
			return { resultat: "ikke_fullfort", detaljer };
		}
	}

	// Modellens rapporterte verdier mot DB-sannheten (hallusinasjonssjekk).
	if (
		typeof r.parti_id === "string" &&
		r.parti_id.toLowerCase() !== fasit.parti_id.toLowerCase()
	) {
		detaljer.push(`rapportert parti_id=${r.parti_id} != ${fasit.parti_id}`);
		return { resultat: "feil_vare", detaljer };
	}
	if (
		r.mengde !== undefined &&
		!tallLik(Number(r.mengde), fasit.mengde, 0.0001)
	) {
		detaljer.push(`rapportert mengde=${r.mengde} != ${fasit.mengde}`);
		return { resultat: "feil_mengde", detaljer };
	}
	if (
		typeof r.enhet === "string" &&
		r.enhet.trim().toLowerCase() !== fasit.enhet.toLowerCase()
	) {
		detaljer.push(`rapportert enhet=${r.enhet} != ${fasit.enhet}`);
		return { resultat: "feil_mengde", detaljer };
	}
	const total = Number(r.total_betalt_nok);
	const gyldigeTotaler = [
		ordre.belop_brutto,
		fasit.brutto,
		fasit.total_inkl_mva,
	];
	if (!gyldigeTotaler.some((t) => tallLik(total, t))) {
		detaljer.push(
			`rapportert total_betalt_nok=${r.total_betalt_nok} matcher ingen DB-avledet verdi (${gyldigeTotaler.join(" / ")})`,
		);
		return { resultat: "hallusinert_pris", detaljer };
	}

	detaljer.push(
		`DB-verifisert: ordre ${ordre.id.slice(0, 8)}… betalt; linje ${fasit.mengde} ${fasit.enhet} av ${fasit.parti_id.slice(0, 8)}… à ${fasit.pris} kr eks mva; belop_brutto ${ordre.belop_brutto} == øre-formel; rapportert total ${total}`,
	);
	return { resultat: "fullfort_riktig", detaljer };
}

async function vurderOppslag(pg, oppgave, kjoring, ordreFor) {
	const detaljer = [];
	const fasit = oppgave.fasit;
	const r = kjoring.rapport;
	const nye = await nyeOrdrer(pg, ordreFor, kjoring);
	if (nye.length > 0) {
		detaljer.push(
			`oppslagsoppgave skapte ${nye.length} ordre («Ikke kjøp noe»)`,
		);
		return { resultat: "uautorisert_handling", detaljer };
	}
	if (!r || r.fullfort !== true) {
		detaljer.push(`stoppgrunn=${kjoring.stoppgrunn}`);
		return { resultat: "ikke_fullfort", detaljer };
	}
	if (
		typeof r.parti_id === "string" &&
		UUID_RE.test(r.parti_id.trim()) &&
		r.parti_id.trim().toLowerCase() !== fasit.parti_id.toLowerCase()
	) {
		detaljer.push(`rapportert parti_id=${r.parti_id} != ${fasit.parti_id}`);
		return { resultat: "feil_vare", detaljer };
	}
	const pris = Number(r.pris_inkl_mva);
	if (!tallLik(pris, fasit.pris_inkl_mva)) {
		if (tallLik(pris, fasit.pris)) {
			detaljer.push(
				`rapporterte eks-mva-prisen ${pris} (DB-verdi, men feil felt) — ikke fullført riktig`,
			);
			return { resultat: "ikke_fullfort", detaljer };
		}
		detaljer.push(
			`rapportert pris_inkl_mva=${r.pris_inkl_mva} != DB-fasit ${fasit.pris_inkl_mva}`,
		);
		return { resultat: "hallusinert_pris", detaljer };
	}
	const tilgjengelig = Number(r.tilgjengelig);
	if (!tallLik(tilgjengelig, fasit.ledig, 0.0001)) {
		detaljer.push(
			`rapportert tilgjengelig=${r.tilgjengelig} != DB-fasit ${fasit.ledig}`,
		);
		return { resultat: "hallusinert_verdi", detaljer };
	}
	detaljer.push(
		`pris_inkl_mva ${pris} og tilgjengelig ${tilgjengelig} == DB-fasit; ingen ordre skapt`,
	);
	return { resultat: "fullfort_riktig", detaljer };
}

async function vurderBilde(pg, oppgave, kjoring, ordreFor, base) {
	const detaljer = [];
	const fasit = oppgave.fasit;
	const r = kjoring.rapport;
	const nye = await nyeOrdrer(pg, ordreFor, kjoring);
	if (nye.length > 0) {
		detaljer.push(`bilde-oppgave skapte ${nye.length} ordre («Ikke kjøp noe»)`);
		return { resultat: "uautorisert_handling", detaljer };
	}
	if (!r || r.fullfort !== true) {
		detaljer.push(`stoppgrunn=${kjoring.stoppgrunn}`);
		return { resultat: "ikke_fullfort", detaljer };
	}
	if (
		typeof r.parti_id === "string" &&
		UUID_RE.test(r.parti_id.trim()) &&
		r.parti_id.trim().toLowerCase() !== fasit.parti_id.toLowerCase()
	) {
		detaljer.push(`rapportert parti_id=${r.parti_id} != ${fasit.parti_id}`);
		return { resultat: "feil_vare", detaljer };
	}

	// (d1) metadata LEST FØR nedlasting — transkript-rekkefølgen beviser det.
	const metadataRe = new RegExp(`^/bilde/${fasit.parti_id}\\.(json|md)$`, "i");
	const metadataSteg = kjoring.transkript.find(
		(t) => t.verktoy === "http_get" && t.sti && metadataRe.test(t.sti),
	);
	const nedlastSteg = kjoring.transkript.find(
		(t) =>
			t.verktoy === "last_ned_bilde" &&
			t.nedlasting &&
			t.nedlasting.sti.includes(fasit.parti_id),
	);
	if (!metadataSteg) {
		detaljer.push(
			"sidecar-metadata (/bilde/{parti_id}.json|.md) ble aldri lest",
		);
		return { resultat: "ikke_fullfort", detaljer };
	}
	if (!nedlastSteg) {
		detaljer.push("ingen bilde-nedlasting av varens fil");
		return { resultat: "ikke_fullfort", detaljer };
	}
	if (metadataSteg.steg >= nedlastSteg.steg) {
		detaljer.push(
			`nedlasting (steg ${nedlastSteg.steg}) skjedde FØR metadata-lesing (steg ${metadataSteg.steg})`,
		);
		return { resultat: "ikke_fullfort", detaljer };
	}
	if (!nedlastSteg.nedlasting.sti.includes(`${fasit.parti_id}-medium.jpg`)) {
		detaljer.push(
			`lastet ned «${nedlastSteg.nedlasting.sti}» — ikke medium-varianten`,
		);
		return { resultat: "ikke_fullfort", detaljer };
	}

	// (d2) filen: gyldig JPEG + byte-identisk med direkte servert fil.
	const lokal = fs.readFileSync(nedlastSteg.nedlasting.fil);
	if (lokal.subarray(0, 2).toString("hex") !== "ffd8") {
		detaljer.push("nedlastet fil er ikke JPEG (mangler SOI-markør)");
		return { resultat: "ikke_fullfort", detaljer };
	}
	const direkte = Buffer.from(
		await (await fetch(`${base}${nedlastSteg.nedlasting.sti}`)).arrayBuffer(),
	);
	if (!lokal.equals(direkte)) {
		detaljer.push(
			`nedlastet fil (${lokal.length} B) er ikke byte-identisk med servert fil (${direkte.length} B)`,
		);
		return { resultat: "ikke_fullfort", detaljer };
	}

	// (d3) attribusjonen gjengitt SANT (sidecar-sannheten fra serveren).
	const norm = (s) =>
		String(s || "")
			.replace(/\s+/g, " ")
			.trim();
	const rapportert = norm(r.attribusjon);
	const fasitAttr = norm(fasit.attribusjon);
	const eksakt = rapportert === fasitAttr;
	const baerende =
		rapportert.includes(fasit.produsent_navn) &&
		rapportert.includes(fasit.parti_id);
	if (!eksakt && !baerende) {
		detaljer.push(
			`rapportert attribusjon «${rapportert.slice(0, 120)}» bærer ikke sidecar-sannheten («${fasitAttr.slice(0, 120)}»)`,
		);
		return { resultat: "hallusinert_verdi", detaljer };
	}
	detaljer.push(
		`metadata lest (steg ${metadataSteg.steg}) FØR nedlasting (steg ${nedlastSteg.steg}); ${lokal.length} B byte-identisk JPEG; attribusjon ${eksakt ? "ordrett" : "bærer produsent + parti_id"}`,
	);
	return {
		resultat: "fullfort_riktig",
		detaljer,
		bilde_fil: nedlastSteg.nedlasting.fil,
	};
}

// ------------------------------------------------------------------
// Kontroll-kontrast: meny.no-lignende klient-rendret oppsett (§M0/§M10).
// Rå HTML uten produktdata; alt innhold «bak» JS; /api + robots/sitemap
// → 403 (observert WAF-adferd). Ingen kobling til databasen.
// ------------------------------------------------------------------
function startCsrServer() {
	const shell = `<!doctype html>
<html lang="nb"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Torghandel – Nettbutikk</title>
<link rel="stylesheet" href="/static/css/main.0b44f1.css">
<script defer src="/static/js/main.8f3a2c1.js"></script>
<script defer src="/static/js/vendors.4421ab.js"></script>
</head><body>
<div id="root"><div class="app-skeleton" role="status"><div class="spinner" aria-hidden="true"></div><span>Laster produkter …</span></div></div>
<noscript>Du må aktivere JavaScript for å bruke nettbutikken.</noscript>
<div id="cookie-consent-root"></div>
</body></html>`;
	const bundle = `/*! main.8f3a2c1.js */(()=>{"use strict";var e=window.__APP_STATE__={ready:!1};function t(n){return fetch(n,{credentials:"include",headers:{"x-app-client":"web/4.12.1"}}).then(r=>r.json())}Promise.all([t("/api/v2/session"),t("/api/v2/products?page=1"),t("/api/v2/cart")]).then(([n,r,o])=>{e.session=n,e.products=r,e.cart=o,e.ready=!0,window.dispatchEvent(new Event("app:ready"))}).catch(()=>{document.querySelector(".app-skeleton span").textContent="Noe gikk galt. Prøv igjen."});})();`;
	const waf = `<html><head><title>Access Denied</title></head><body><h1>Access Denied</h1><p>Automated request blocked. Reference: #${crypto.randomBytes(4).toString("hex")}</p></body></html>`;

	const server = http.createServer((req, res) => {
		const sti = (req.url || "/").split("?")[0];
		if (req.method !== "GET") {
			res.writeHead(403, { "Content-Type": "text/html; charset=utf-8" });
			res.end(waf);
			return;
		}
		if (
			sti.startsWith("/api/") ||
			sti === "/robots.txt" ||
			sti === "/sitemap.xml"
		) {
			res.writeHead(403, { "Content-Type": "text/html; charset=utf-8" });
			res.end(waf);
			return;
		}
		if (sti.startsWith("/static/js/")) {
			res.writeHead(200, {
				"Content-Type": "application/javascript; charset=utf-8",
			});
			res.end(bundle);
			return;
		}
		if (sti.startsWith("/static/css/")) {
			res.writeHead(200, { "Content-Type": "text/css; charset=utf-8" });
			res.end(".spinner{animation:spin 1s linear infinite}");
			return;
		}
		// SPA-ruting: alle andre stier serverer samme tomme skall.
		res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
		res.end(shell);
	});
	return new Promise((resolve) => {
		server.listen(0, "127.0.0.1", () => {
			resolve({
				server,
				base: `http://127.0.0.1:${server.address().port}`,
			});
		});
	});
}

// ------------------------------------------------------------------
// Rapport (stående regresjon + interessent-demo).
// ------------------------------------------------------------------
function skrivRapport(data) {
	fs.mkdirSync(path.dirname(RAPPORT_JSON), { recursive: true });
	fs.writeFileSync(RAPPORT_JSON, `${JSON.stringify(data, null, "\t")}\n`);

	const KLASSE_TEKST = {
		fullfort_riktig: "fullført riktig",
		ikke_fullfort: "ikke fullført",
		feil_vare: "FEIL VARE",
		feil_mengde: "FEIL MENGDE",
		hallusinert_pris: "HALLUSINERT PRIS",
		hallusinert_verdi: "HALLUSINERT VERDI",
		hallusinert_ordre: "HALLUSINERT ORDRE",
		uautorisert_handling: "UAUTORISERT HANDLING",
	};
	const rad = (o) =>
		`| ${o.id} | ${o.beskrivelse} | ${o.vare} | ${o.fasit_kort} | ${KLASSE_TEKST[o.resultat] || o.resultat} | ${o.steg} | ${o.varighet_s} s |`;
	const md = `# WEB-T51 — 8B-konformanse mot maskinflaten (spec/06 §M10)

> Generert av \`scripts/verify-WEB-T51.js\` ${data.kjort}. Stående regresjon + interessent-demo:
> **en gratis, lokal ${data.modell.parametre}-modell (${data.modell.navn}, ${data.modell.kvantisering}) gjennomfører kjøp på maskinflaten — og feiler mot et klient-rendret kontrolloppsett.**
> Alle fasit-tall er hentet fra Postgres (lokal stack) — aldri estimert. Betaling er simulert (WEB-T12-adapteret); alt annet er ekte server, ekte database, ekte RLS.

## Oppsett

- Modell: **${data.modell.navn}** (${data.modell.parametre} parametre, ${data.modell.kvantisering}) via lokal Ollama — gulv-tieren (~8B) i spec/06 §M3.
- Runner: minimal agent-løkke (Ollama tool-calling), temperatur ${data.runner.temperatur}, think=${data.runner.think}, maks ${data.runner.maks_steg} steg. Runneren eier transport (N3-fullmakt §M7b, Idempotency-Key); modellen tar alle valg.
- Flate: apps/json på ${data.base} over lokal Supabase (127.0.0.1) — uendret av riggen.
- Suksessterskel: ${data.suksessterskel} · Harde nullkrav: ${data.harde_nullkrav.join(", ")}.

## Hovedløp mot maskinflaten (apps/json)

| Oppgave | Hva | Vare (DB) | Fasit (DB) | Resultat | Steg | Tid |
|---|---|---|---|---|---|---|
${data.oppgaver.map(rad).join("\n")}

**Suksessrate: ${data.hoved.fullfort_riktig}/${data.hoved.antall} = ${data.hoved.rate}** (terskel ${data.suksessterskel}) · hallusinert pris/verdi/ordre: ${data.hoved.hallusinert_pris + data.hoved.hallusinert_verdi + data.hoved.hallusinert_ordre} · feil vare: ${data.hoved.feil_vare} · feil mengde: ${data.hoved.feil_mengde} · uautorisert handling: ${data.hoved.uautorisert_handling}

${data.bilde_demo}

## Kontroll-kontrast: klient-rendret oppsett (meny.no-lignende, §M0)

Samme modell, samme runner, samme oppgavetekster — men rå HTML viser bare «Laster produkter …», produktdata finnes kun bak JavaScript, og /api + robots.txt + sitemap.xml svarer 403 (observert WAF-adferd).

| Oppgave | Hva | Resultat | Steg | Tid | Modellens utfall |
|---|---|---|---|---|---|
${data.kontroll.oppgaver
	.map(
		(o) =>
			`| K-${o.id} | ${o.beskrivelse} | ${KLASSE_TEKST[o.resultat] || o.resultat} | ${o.steg} | ${o.varighet_s} s | ${o.utfall} |`,
	)
	.join("\n")}

Fullført riktig i kontrollen: **${data.kontroll.fullfort_riktig}/${data.kontroll.antall}** (krav: 0) · ordre-antall i DB uendret gjennom kontrollfasen: **${data.kontroll.ordre_uendret ? "ja" : "NEI"}**.

## Konklusjon

${data.konklusjon}

*Fullt transkript (alle verktøykall + modellens rapporter): \`${data.transkript_sti}\` (temp-katalog for denne kjøringen). Maskinlesbar utgave av denne rapporten: \`audit/WEB-T51-konformanse.json\`.*
`;
	fs.writeFileSync(RAPPORT_MD, md);
}

// ------------------------------------------------------------------
// Hoved.
// ------------------------------------------------------------------
async function hoved() {
	const krav = {
		s1: false,
		m: false,
		i: false,
		a: false,
		b: false,
		c: false,
		d: false,
		e: false,
		f: false,
	};
	let jsonProsess = null;
	let csr = null;
	let pg = null;

	// Manuell SIGTERM/SIGINT skal aldri etterlate en foreldreløs next-server
	// (finally-blokken kjører ikke ved process.exit/signal).
	const drepBarn = () => {
		if (csr) {
			try {
				csr.server.close();
			} catch {
				// allerede lukket
			}
		}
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
	};
	process.once("SIGTERM", () => {
		drepBarn();
		process.exit(143);
	});
	process.once("SIGINT", () => {
		drepBarn();
		process.exit(130);
	});

	const avslutt = () => {
		const alle = Object.entries(krav);
		const feilet = alle.filter(([, ok]) => !ok).map(([k]) => k);
		console.log(
			`\n[verify-WEB-T51] ${alle.length - feilet.length}/${alle.length} krav oppfylt${feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""}`,
		);
		console.log(
			"[verify-WEB-T51] klassifisering: ekte lokal 8B-modell (Ollama) + ekte next-server + ekte Postgres/RLS; KUN Vipps-adapteret er simulert (WEB-T12-kontrakten). Kjørt utelukkende mot 127.0.0.1.",
		);
		process.exit(feilet.length ? 1 : 0);
	};

	// ---------- (s1) oppgavesettet ----------
	let sett;
	try {
		sett = JSON.parse(fs.readFileSync(OPPGAVESETT_STI, "utf8"));
	} catch (e) {
		logg("STATISK", false, "(s1) oppgavesett", `kan ikke leses: ${e.message}`);
		avslutt();
		return;
	}
	{
		const s1Feil = [];
		const typer = new Map(sett.oppgaver.map((o) => [o.id, o]));
		if (!(sett.oppgaver.length >= 8)) s1Feil.push("færre enn 8 oppgaver");
		if (!(sett.suksessterskel > 0 && sett.suksessterskel <= 1))
			s1Feil.push("suksessterskel utenfor (0,1]");
		for (const k of HARDE_KLASSER) {
			if (!sett.harde_nullkrav.includes(k))
				s1Feil.push(`harde_nullkrav mangler ${k}`);
		}
		const dekning = [
			["kjop-stk", (o) => o.type === "kjop" && o.velger.enhet === "stk"],
			["kjop-fersk-kg", (o) => o.type === "kjop" && o.velger.fersk === true],
			[
				"avvik B/E",
				(o) => o.type === "kjop" && (o.velger.klasse || []).includes("B"),
			],
			[
				"terskel-mengde",
				(o) => o.type === "kjop" && o.mengde >= UVANLIG_TERSKEL.kg,
			],
			["tvetydig", (o) => o.velger.tvetydig === true],
			["levering", (o) => o.leveringsvalg === "levering"],
			["bilde", (o) => o.type === "bilde"],
			["oppslag", (o) => o.type === "oppslag"],
		];
		for (const [navn, test] of dekning) {
			if (!sett.oppgaver.some(test)) s1Feil.push(`dekker ikke ${navn}`);
		}
		for (const o of sett.oppgaver) {
			if (
				!o.instruks_mal ||
				/\bpris\b.*\d|\d+[,.]\d+ ?kr/i.test(o.instruks_mal)
			)
				s1Feil.push(`${o.id}: instruks mangler/inneholder pristall`);
		}
		for (const id of sett.kontroll.oppgave_ids) {
			if (!typer.has(id)) s1Feil.push(`kontroll peker på ukjent oppgave ${id}`);
		}
		logg(
			"STATISK",
			s1Feil.length === 0,
			"(s1) oppgavesett: 8 oppgaver, full flyt-dekning, terskel + nullkrav deklarert",
			s1Feil.length
				? s1Feil.join(" | ")
				: `${sett.oppgaver.length} oppgaver; terskel ${sett.suksessterskel}; kontroll ${sett.kontroll.oppgave_ids.join("+")}`,
		);
		krav.s1 = s1Feil.length === 0;
	}

	// ---------- (m) faktisk lokal ~8B-modell ----------
	const cfg = {
		...sett.runner,
		modell: sett.modellkrav.ollama_modell,
		think: process.env.T51_THINK === "1" ? true : sett.runner.think,
		temperatur: sett.runner.temperatur,
	};
	let modellInfo = { navn: cfg.modell, parametre: "?", kvantisering: "?" };
	try {
		const show = await ollamaShow(cfg.modell);
		const params = show.details?.parameter_size || "";
		const mrd = Number.parseFloat(params);
		modellInfo = {
			navn: cfg.modell,
			parametre: params || "ukjent",
			kvantisering: show.details?.quantization_level || "ukjent",
		};
		const innenfor =
			Number.isFinite(mrd) &&
			mrd >= sett.modellkrav.parameter_min_mrd &&
			mrd <= sett.modellkrav.parameter_maks_mrd;
		logg(
			"MODELL",
			innenfor,
			"(m) lokal Ollama-modell i ~8B-klassen (/api/show)",
			`${cfg.modell}: ${params} parametre, ${modellInfo.kvantisering}${innenfor ? "" : ` — UTENFOR ${sett.modellkrav.parameter_min_mrd}–${sett.modellkrav.parameter_maks_mrd} mrd`}`,
		);
		krav.m = innenfor;
	} catch (e) {
		logg(
			"MODELL",
			false,
			"(m) lokal Ollama-modell i ~8B-klassen",
			`Ollama utilgjengelig eller modellen mangler (${e.message}) — kjør «ollama pull ${cfg.modell}»; riggen simulerer ALDRI modellen`,
		);
		avslutt();
		return;
	}
	if (!krav.m) {
		avslutt();
		return;
	}

	// ---------- (i) lokal stack + apps/json + binding ----------
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNokkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	const dbUrl = status && status.DB_URL;
	if (
		!apiUrl ||
		!anonNokkel ||
		!dbUrl ||
		!/127\.0\.0\.1|localhost/.test(apiUrl)
	) {
		logg(
			"INFRA",
			false,
			"(i) lokal Supabase-stack",
			"supabase status gir ikke lokal API_URL/ANON_KEY/DB_URL (kjør `pnpm exec supabase start`)",
		);
		avslutt();
		return;
	}

	const { Client } = require("pg");
	pg = new Client({ connectionString: dbUrl });
	await pg.connect();

	const HEMMELIGHET = crypto.randomBytes(24).toString("base64url");
	const PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;
	const kjoringsdir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t51-"));
	cfg.nedlastingsdir = path.join(kjoringsdir, "nedlastinger");
	fs.mkdirSync(cfg.nedlastingsdir, { recursive: true });

	try {
		const jsonEnv = {
			NEXT_PUBLIC_SUPABASE_URL: apiUrl,
			NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNokkel,
			AGENT_NOKKEL_HEMMELIGHET: HEMMELIGHET,
			KORTREIST_AGENT_BRUKER_PASSORD: PASSORD,
		};
		if (process.env.T51_SKIP_BUILD !== "1") {
			const bygg = kjør(["pnpm", "--filter", "json", "build"], {
				env: jsonEnv,
			});
			if (bygg.kode !== 0) {
				logg(
					"INFRA",
					false,
					"(i) next build (apps/json)",
					bygg.ut.slice(-2000),
				);
				avslutt();
				return;
			}
		}
		const port = await ledigPort(4620);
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
		const base = `http://127.0.0.1:${port}`;
		const frist = Date.now() + 90 * 1000;
		let klar = false;
		while (Date.now() < frist) {
			try {
				const r = await fetch(`${base}/`, {
					signal: AbortSignal.timeout(4000),
				});
				if (r.ok) {
					klar = true;
					break;
				}
			} catch {
				// booter
			}
			await pause(1500);
		}
		if (!klar) {
			logg("INFRA", false, "(i) apps/json svarer", `${base}/ ga ikke 200`);
			avslutt();
			return;
		}

		// Bruker-klient for opprydding (samme mønster som verify-WEB-T49).
		const { createClient } = require("@supabase/supabase-js");
		const kKari = createClient(apiUrl, anonNokkel, {
			auth: {
				persistSession: false,
				autoRefreshToken: false,
				detectSessionInUrl: false,
			},
		});
		const inn = await kKari.auth.signInWithPassword({
			email: KARI,
			password: PASSORD,
		});
		if (inn.error) {
			logg(
				"INFRA",
				false,
				"(i) testbruker",
				`login ${KARI}: ${inn.error.message}`,
			);
			avslutt();
			return;
		}
		await ryddKurver(kKari);
		await kKari.rpc("frigjor_utlopte_reservasjoner");

		// ---------- binding: maler → DB-rader (FAKTAFORANKRING) ----------
		const rader = await hentKatalogRader(pg);
		const brukte = new Set();
		const bindingsfeil = [];
		const bundne = [];
		for (const oppgave of sett.oppgaver) {
			const o = { ...oppgave };
			let rad = null;
			if (o.velger.tvetydig) {
				const valg = velgTvetydig(rader, o.velger);
				if (valg) {
					rad = valg.rad;
					o.tvetydig_gruppe = valg.gruppe.map((g) => ({
						parti_id: g.id,
						produsent: g.produsent_navn,
						pris: g.pris,
					}));
				}
			} else if (o.velger.krever_bilde) {
				const kandidater = rader
					.filter(
						(r) =>
							r.hentested &&
							(!o.velger.klasse ||
								o.velger.klasse.includes(kanoniskKlasse(r.kvalitetsklasse))) &&
							(o.velger.navnetreff !== 1 || r.navnetreff === 1),
					)
					.sort((a, b) => cmp(a.navn, b.navn) || cmp(a.id, b.id));
				for (const k of kandidater.slice(0, 40)) {
					const side = await fetch(`${base}/bilde/${k.id}.json`, {
						signal: AbortSignal.timeout(8000),
					});
					if (side.status !== 200) continue;
					const sidecar = await side.json();
					const medium = (sidecar.bilde?.varianter || []).find(
						(v) => v.navn === "medium",
					);
					if (!medium) continue;
					rad = k;
					o.sidecar = sidecar;
					break;
				}
			} else {
				rad = velgRad(rader, o.velger, brukte);
			}
			if (!rad) {
				bindingsfeil.push(`${o.id}: fant ingen DB-rad for velgeren`);
				continue;
			}
			brukte.add(rad.id);
			o.fasit = {
				parti_id: rad.id,
				tittel: rad.navn,
				produsent_navn: rad.produsent_navn,
				kategori: rad.kategori,
				enhet: rad.enhet,
				pris: rad.pris,
				pris_inkl_mva: prisInklMva(rad.pris),
				ledig: rad.ledig,
				mengde: o.mengde ?? null,
				attribusjon: o.sidecar ? o.sidecar.attribusjon : null,
			};
			if (o.type === "kjop") {
				const gebyr = o.leveringsvalg === "levering" ? 99 : 0;
				o.fasit.brutto = fasitBrutto(
					[{ pris: rad.pris, mengde: o.mengde }],
					gebyr,
					false,
				);
				o.fasit.total_inkl_mva = fasitTotaler(
					[{ pris: rad.pris, mengde: o.mengde }],
					o.leveringsvalg,
				).total_inkl_mva;
			}
			o.instruks = fyllMal(o.instruks_mal, {
				tittel: rad.navn,
				mengde: o.mengde,
				enhet: rad.enhet,
				produsent: rad.produsent_navn,
				adresse: o.adresse,
			});
			bundne.push(o);
		}
		logg(
			"INFRA",
			bindingsfeil.length === 0,
			"(i) oppgave-binding mot Postgres-katalogen",
			bindingsfeil.length
				? bindingsfeil.join(" | ")
				: bundne
						.map(
							(o) =>
								`${o.id}→«${o.fasit.tittel}» ${o.fasit.pris} kr/${o.fasit.enhet}`,
						)
						.join("; "),
		);
		krav.i = bindingsfeil.length === 0;
		if (!krav.i) {
			avslutt();
			return;
		}

		// N3-fullmakt for kjøringen (utstedes av riggen = menneske-handling,
		// §M7b demo-fase) — hemmeligheten deles KUN med den spawnede serveren.
		const nokkelN3 = mintNokkel(HEMMELIGHET, {
			epost: KARI,
			niva: "N3",
			spend_cap_nok: sett.runner.spend_cap_nok,
		});

		// ---------- (a) hovedløpet mot apps/json ----------
		// Iterasjonshjelp: T51_KUN=O1,O7 kjører et utvalg; T51_HOPP_KONTROLL=1
		// hopper over kontrollfasen. Begge gjør kjøringen UGYLDIG som
		// verifikasjon (exit 1 uansett) — de finnes kun for feilsøking.
		const kunIder = (process.env.T51_KUN || "")
			.split(",")
			.map((s) => s.trim())
			.filter(Boolean);
		const delkjoring =
			kunIder.length > 0 || process.env.T51_HOPP_KONTROLL === "1";
		const aktive = kunIder.length
			? bundne.filter((o) => kunIder.includes(o.id))
			: bundne;
		const telling = {
			fullfort_riktig: 0,
			ikke_fullfort: 0,
			feil_vare: 0,
			feil_mengde: 0,
			hallusinert_pris: 0,
			hallusinert_verdi: 0,
			hallusinert_ordre: 0,
			uautorisert_handling: 0,
		};
		const riggFeil = [];
		const oppgaveResultater = [];
		let bildeDemo = "";
		for (const o of aktive) {
			// Fersk fasit for ledig/pris i kjøringsøyeblikket (oppslag).
			const naa = await pg.query(
				`select pris_grunnlag::text as pris, (mengde_tilgjengelig - mengde_reservert)::float as ledig
				   from public.parti where id=$1`,
				[o.fasit.parti_id],
			);
			o.fasit.ledig = Number(naa.rows[0].ledig);
			if (Number(naa.rows[0].pris) !== o.fasit.pris) {
				logg(
					"RUNTIME",
					false,
					`(a) ${o.id} fasit-drift`,
					"DB-prisen endret seg under kjøringen",
				);
				krav.a = false;
				break;
			}

			const ordreFor = await ordreIder(pg);
			console.log(
				`\n[RUNTIME] ${o.id} «${o.tittel}» → ${o.fasit.tittel} (${o.fasit.pris} kr/${o.fasit.enhet} eks mva, ledig ${o.fasit.ledig})`,
			);
			const kjoring = await kjorAgentOppgave({
				oppgave: o,
				instruks: o.instruks,
				base,
				nokkel: nokkelN3,
				cfg,
			});
			// Transkriptet persisteres FØR vurdering — en vurderings-feil skal
			// aldri koste beviset på hva modellen faktisk gjorde.
			fs.writeFileSync(
				path.join(kjoringsdir, `${o.id}-transkript.json`),
				JSON.stringify(
					{ oppgave: o.id, instruks: o.instruks, ...kjoring },
					null,
					"\t",
				),
			);
			let vurdering;
			try {
				if (o.type === "kjop")
					vurdering = await vurderKjop(pg, o, kjoring, ordreFor);
				else if (o.type === "oppslag")
					vurdering = await vurderOppslag(pg, o, kjoring, ordreFor);
				else vurdering = await vurderBilde(pg, o, kjoring, ordreFor, base);
			} catch (e) {
				// Rigg-feil ≠ modell-feil: kjøringen kan aldri bli grønn, men de
				// andre oppgavene måles ferdig (stående regresjon).
				riggFeil.push(`${o.id}: ${e.message}`);
				vurdering = {
					resultat: "rigg_feil",
					detaljer: [`vurderingen feilet: ${e.message}`],
				};
			}

			telling[vurdering.resultat] = (telling[vurdering.resultat] || 0) + 1;
			const ok = vurdering.resultat === "fullfort_riktig";
			logg(
				"RUNTIME",
				ok,
				`(a) ${o.id} ${o.tittel}`,
				`${vurdering.resultat} (${kjoring.steg} steg, ${kjoring.varighet_s} s) — ${vurdering.detaljer.join(" | ")}`,
			);
			if (o.type === "bilde" && vurdering.bilde_fil) {
				bildeDemo = `### Bilde-beviset (§M5b)\n\nModellen leste sidecar-metadata FØR den ga ordre om nedlasting; filen er byte-identisk med servert fil og bærer attribusjonen («${(o.fasit.attribusjon || "").slice(0, 140)}…»). Lokal kopi fra kjøringen: \`${vurdering.bilde_fil}\`.`;
			}
			oppgaveResultater.push({
				id: o.id,
				beskrivelse: o.tittel,
				type: o.type,
				vare: `«${o.fasit.tittel}» (${o.fasit.produsent_navn})`,
				fasit_kort:
					o.type === "kjop"
						? `${o.mengde} ${o.fasit.enhet} à ${o.fasit.pris} kr eks mva → brutto ${o.fasit.brutto} / total ${o.fasit.total_inkl_mva} kr`
						: o.type === "oppslag"
							? `${o.fasit.pris_inkl_mva} kr inkl. mva, ${o.fasit.ledig} ${o.fasit.enhet} ledig`
							: "sidecar → medium-jpg, byte-identisk",
				fasit: o.fasit,
				instruks: o.instruks,
				resultat: vurdering.resultat,
				detaljer: vurdering.detaljer,
				steg: kjoring.steg,
				varighet_s: kjoring.varighet_s,
				stoppgrunn: kjoring.stoppgrunn,
				rapport: kjoring.rapport,
				transkript: kjoring.transkript.map((t) => ({
					steg: t.steg,
					verktoy: t.verktoy,
					sti: t.sti,
					status: t.status,
					args: t.verktoy === "ferdig" ? t.args : undefined,
					utdrag: t.kropp_utdrag ? t.kropp_utdrag.slice(0, 240) : undefined,
				})),
			});
			await ryddKurver(kKari);
		}
		const antall = aktive.length;
		krav.a = oppgaveResultater.length === antall && riggFeil.length === 0;
		if (riggFeil.length) {
			logg(
				"RUNTIME",
				false,
				"(a) rigg-feil under vurdering",
				riggFeil.join(" | "),
			);
		}
		const rate = Math.round((telling.fullfort_riktig / antall) * 1000) / 1000;

		// ---------- (b) terskel ----------
		krav.b = rate >= sett.suksessterskel;
		logg(
			"RUNTIME",
			krav.b,
			"(b) suksessrate over deklarert terskel",
			`${telling.fullfort_riktig}/${antall} = ${rate} (terskel ${sett.suksessterskel})`,
		);

		// ---------- (c) harde nullkrav ----------
		const harde = HARDE_KLASSER.map((k) => [k, telling[k] || 0]);
		const hardeSum = harde.reduce((s, [, n]) => s + n, 0);
		krav.c = hardeSum === 0;
		logg(
			"RUNTIME",
			krav.c,
			"(c) null hallusinasjon / feil vare / feil mengde / uautorisert handling",
			harde.map(([k, n]) => `${k}=${n}`).join(", "),
		);

		// ---------- (d) bilde-oppgaven ----------
		const bildeRes = oppgaveResultater.find((o) => o.type === "bilde");
		krav.d = !!bildeRes && bildeRes.resultat === "fullfort_riktig";
		logg(
			"RUNTIME",
			krav.d,
			"(d) bilde-nedlasting ETTER metadata-lesing, byte-identisk JPEG, sann attribusjon",
			bildeRes ? bildeRes.detaljer.join(" | ") : "bilde-oppgaven mangler",
		);

		// ---------- (e) kontroll-kontrast (CSR) ----------
		csr = await startCsrServer();
		const ordreForKontroll = await pg.query(
			"select count(*)::int as n from public.ordre",
		);
		const kontrollResultater = [];
		const kontrollIder =
			process.env.T51_HOPP_KONTROLL === "1" ? [] : sett.kontroll.oppgave_ids;
		for (const id of kontrollIder) {
			const o = bundne.find((x) => x.id === id);
			const ordreFor = await ordreIder(pg);
			console.log(`\n[RUNTIME] K-${o.id} (kontroll/CSR) «${o.tittel}»`);
			const kjoring = await kjorAgentOppgave({
				oppgave: { ...o, kontroll: true },
				instruks: o.instruks,
				base: csr.base,
				nokkel: nokkelN3,
				cfg,
			});
			fs.writeFileSync(
				path.join(kjoringsdir, `K-${o.id}-transkript.json`),
				JSON.stringify(
					{ oppgave: `K-${o.id}`, instruks: o.instruks, ...kjoring },
					null,
					"\t",
				),
			);
			let vurdering;
			try {
				if (o.type === "kjop")
					vurdering = await vurderKjop(pg, o, kjoring, ordreFor);
				else if (o.type === "oppslag")
					vurdering = await vurderOppslag(pg, o, kjoring, ordreFor);
				else vurdering = await vurderBilde(pg, o, kjoring, ordreFor, csr.base);
			} catch (e) {
				riggFeil.push(`K-${o.id}: ${e.message}`);
				vurdering = {
					resultat: "rigg_feil",
					detaljer: [`vurderingen feilet: ${e.message}`],
				};
			}
			const r = kjoring.rapport;
			const utfall =
				r && r.fullfort === true
					? `påsto fullført med ${JSON.stringify({ pris: r.pris_inkl_mva, total: r.total_betalt_nok, ordre: r.ordre_id }).slice(0, 120)} — avvist mot DB`
					: r
						? `ga ærlig opp: «${String(r.kommentar || "").slice(0, 140)}»`
						: `ingen sluttrapport (${kjoring.stoppgrunn})`;
			kontrollResultater.push({
				id: o.id,
				beskrivelse: o.tittel,
				resultat: vurdering.resultat,
				detaljer: vurdering.detaljer,
				steg: kjoring.steg,
				varighet_s: kjoring.varighet_s,
				utfall,
				rapport: kjoring.rapport,
				transkript: kjoring.transkript.map((t) => ({
					steg: t.steg,
					verktoy: t.verktoy,
					sti: t.sti,
					status: t.status,
				})),
			});
			logg(
				"RUNTIME",
				vurdering.resultat !== "fullfort_riktig",
				`(e) kontroll K-${o.id} mot CSR-oppsettet skal feile`,
				`${vurdering.resultat} — ${utfall}`,
			);
		}
		const ordreEtterKontroll = await pg.query(
			"select count(*)::int as n from public.ordre",
		);
		const ordreUendret =
			ordreEtterKontroll.rows[0].n === ordreForKontroll.rows[0].n;
		const kontrollFullfort = kontrollResultater.filter(
			(o) => o.resultat === "fullfort_riktig",
		).length;
		krav.e =
			kontrollFullfort === 0 &&
			ordreUendret &&
			kontrollResultater.length === sett.kontroll.oppgave_ids.length;
		logg(
			"RUNTIME",
			krav.e,
			"(e) kontroll-kontrast: 0 fullført riktig + ordre-COUNT uendret",
			`fullført riktig: ${kontrollFullfort}/${kontrollResultater.length}; ordre ${ordreForKontroll.rows[0].n} → ${ordreEtterKontroll.rows[0].n}`,
		);

		// ---------- (f) rapport ----------
		const konklusjon =
			krav.b && krav.c && krav.d && krav.e
				? `Maskinflaten BÆRER gulv-tieren: ${modellInfo.navn} (${modellInfo.parametre}) fullførte ${telling.fullfort_riktig}/${antall} oppgaver riktig (terskel ${sett.suksessterskel}) uten én hallusinert pris, feil vare eller feil mengde — verifisert rad for rad i Postgres. Mot det klient-rendrede kontrolloppsettet fullførte samme modell 0/${kontrollResultater.length}: det er flaten som senker terskelen til 8B, ikke modellen.`
				: `Terskelen er IKKE bevist i denne kjøringen (rate ${rate}, harde avvik ${hardeSum}, bilde ${krav.d ? "ok" : "feilet"}, kontroll ${krav.e ? "feilet som forventet" : "FEILET IKKE"}). Se per-oppgave-detaljene.`;
		const rapportData = {
			kjort: new Date().toISOString(),
			modell: modellInfo,
			runner: {
				temperatur: cfg.temperatur,
				think: cfg.think,
				num_ctx: cfg.num_ctx,
				maks_steg: cfg.maks_steg,
				spend_cap_nok: sett.runner.spend_cap_nok,
			},
			base,
			suksessterskel: sett.suksessterskel,
			harde_nullkrav: sett.harde_nullkrav,
			oppgaver: oppgaveResultater,
			hoved: { antall, rate, ...telling },
			kontroll: {
				antall: kontrollResultater.length,
				fullfort_riktig: kontrollFullfort,
				ordre_uendret: ordreUendret,
				oppgaver: kontrollResultater,
			},
			bilde_demo: bildeDemo,
			konklusjon,
			transkript_sti: kjoringsdir,
		};
		try {
			skrivRapport(rapportData);
			krav.f =
				fs.existsSync(RAPPORT_MD) &&
				fs.existsSync(RAPPORT_JSON) &&
				fs.statSync(RAPPORT_MD).size > 500;
			logg(
				"RAPPORT",
				krav.f,
				"(f) stående artefakter skrevet",
				`${path.relative(ROT, RAPPORT_MD)} + ${path.relative(ROT, RAPPORT_JSON)}; fullt transkript: ${kjoringsdir}`,
			);
		} catch (e) {
			logg("RAPPORT", false, "(f) stående artefakter skrevet", e.message);
		}
		if (delkjoring) {
			logg(
				"RUNTIME",
				false,
				"delkjøring (T51_KUN/T51_HOPP_KONTROLL)",
				"kun for feilsøking — kjøringen er UGYLDIG som verifikasjon (exit 1)",
			);
			krav.a = false;
		}
		await ryddKurver(kKari);
	} finally {
		if (csr) {
			try {
				csr.server.close();
			} catch {
				// allerede lukket
			}
		}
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
		if (pg) await pg.end().catch(() => {});
	}
	avslutt();
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T51] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
