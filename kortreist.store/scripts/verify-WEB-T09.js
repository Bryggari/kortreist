#!/usr/bin/env node
/**
 * verify-WEB-T09.js — selv-verifisering for WEB-T09 (SEO-infrastruktur:
 * sitemap, robots, metadata/OG, llms.txt — kanon §17.1 / funksjonsspec §5).
 * Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted. Nøkler
 * hentes runtime fra `supabase status` og skrives ALDRI til logg/fil.
 *
 * Krav (ordre WEB-T09 — exit 0 KUN hvis alle passerer):
 *  (i)   RUNTIME /sitemap.xml: velformet XML (deklarasjon + urlset-namespace,
 *        <url>-antall == <loc>-antall); inneholder ALLE statiske offentlige
 *        ruter (/, /butikk, /om, /for-bonder, /slik-fungerer-det, /baerekraft,
 *        /sok, /velg-sted, /personvern, /vilkar, /slik-rangerer-vi (WEB-T41),
 *        /tilgjengelighetserklaering);
 *        URL-settene for /vare/*, /produsent/*, /sporing/* er IDENTISKE med
 *        DB-settene (anon-RLS-katalog, produsent_katalog-view, katalogens
 *        sporings_id ∪ offentlige qr_ref) — antall per type logges. Ingen
 *        hardkodede forventningslister: alt dynamisk leses fra DB her.
 *  (ii)  RUNTIME ingen private ruter i sitemap: /portal, /checkout, /ordre,
 *        /min-side, /kurv, /login, /api.
 *  (iii) RUNTIME /robots.txt curl-bar: User-Agent: * + Allow: / +
 *        Disallow-sett == private ruter + Sitemap-peker til sitemap.xml.
 *  (iv)  RUNTIME OG-metadata i servert HTML (curl, uten JS): forsiden og en
 *        EKTE produktside (parti fra DB) har og:title + og:description +
 *        og:url + og:site_name + og:locale + <link rel="canonical">; og:image
 *        på produktsiden når produktet har bilde_url (innholdet sammenlignes
 *        mot DB-verdier, inkl. pris-tall i og:description).
 *  (v)   RUNTIME /llms.txt curl-bar ren tekst med DB-forankret innhold: hver
 *        kjøpbar katalogvare står som eksakt linje (navn, produsent, sted,
 *        pris inkl. 15 % mva, /vare- og /sporing-URL); antall varelinjer ==
 *        DB-antall; ingen /vare-URL-er utenfor DB-settet; sitemap-peker.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T09.js
 * (Gjenbruk av kjørende server: sett VERIFY_WEB_URL=http://127.0.0.1:PORT for
 *  å hoppe over build+start — default bygger og starter selv.)
 */

const { spawn, spawnSync } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const SITE = "https://kortreist.store";

// Offentlige statiske ruter (ordre WEB-T09 + funksjonsspec §3 sidekart).
const STATISKE_RUTER = [
	"",
	"/butikk",
	"/om",
	"/for-bonder",
	"/slik-fungerer-det",
	"/baerekraft",
	"/sok",
	"/velg-sted",
	"/personvern",
	"/vilkar",
	"/slik-rangerer-vi", // WEB-T41: lovpålagt rangeringsforklaring (angrl. § 9a)
	"/tilgjengelighetserklaering",
];

// Private ruter — skal ALDRI i sitemap, og skal stå i robots-disallow.
const PRIVATE_RUTER = [
	"/portal",
	"/checkout",
	"/ordre",
	"/min-side",
	"/kurv",
	"/login",
	"/api",
];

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
// curl — rå HTTP uten JS-kjøring (E2: det agenter/crawlere faktisk ser).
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
			"\n__HTTP_STATUS__:%{http_code}\t%{content_type}",
			url,
		],
		{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
	);
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\t([^\n]*)$/);
	return {
		ok: r.status === 0 && m && m[1] === "200",
		status: m ? Number(m[1]) : 0,
		contentType: m ? m[2] : "",
		body: m ? ut.slice(0, m.index) : ut,
		feil: r.stderr || "",
	};
}

// ------------------------------------------------------------------
// Format-repliker (samme avrunding/Intl som packages/core/web — nb-NO på
// samme Node/ICU som serveren → byte-identisk streng). MVA_VARE = 0.15.
// ------------------------------------------------------------------
const MVA_VARE = 0.15;
const prisInklMva = (grunnlag) => Math.round(Number(grunnlag) * (1 + MVA_VARE));
const krFormat = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 0,
	maximumFractionDigits: 0,
});
const kjopbarMengde = (t) =>
	Math.max(0, Number(t.mengde_tilgjengelig) - Number(t.mengde_reservert));

// ------------------------------------------------------------------
// HTML-hjelpere — meta/link uavhengig av attributtrekkefølge.
// ------------------------------------------------------------------
function lesMeta(html, property) {
	const re1 = new RegExp(
		`<meta\\s+property="${property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"\\s+content="([^"]*)"`,
	);
	const re2 = new RegExp(
		`<meta\\s+content="([^"]*)"\\s+property="${property.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`,
	);
	const m = html.match(re1) || html.match(re2);
	return m ? avEscape(m[1]) : null;
}

function lesCanonical(html) {
	const m =
		html.match(/<link\s+rel="canonical"\s+href="([^"]*)"/) ||
		html.match(/<link\s+href="([^"]*)"\s+rel="canonical"/);
	return m ? avEscape(m[1]) : null;
}

/** HTML-attributt-unescape for sammenligning mot DB-strenger. */
function avEscape(s) {
	return s
		.replace(/&amp;/g, "&")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&quot;/g, '"')
		.replace(/&#x27;/g, "'")
		.replace(/&#39;/g, "'");
}

/** Sammenlign to streng-sett; returner avvikslinjer (begge retninger). */
function settAvvik(navn, webSett, dbSett) {
	const feil = [];
	for (const v of webSett)
		if (!dbSett.has(v)) feil.push(`${navn} i sitemap men ikke i DB: ${v}`);
	for (const v of dbSett)
		if (!webSett.has(v)) feil.push(`${navn} i DB men ikke i sitemap: ${v}`);
	return feil;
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
// Lokal stack (runtime-nøkler) + DB-sett (anon-RLS — samme spørringer som
// sitemap/llms-flatene: hentBerikedePartier-mønsteret, produsent_katalog-
// viewet (0023), offentlig sporingspost.qr_ref (0008 Del A)).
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

async function hentDbSett(apiUrl, anonNøkkel) {
	const { createClient } = require("@supabase/supabase-js");
	const sb = createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
	const [produktRes, partiRes, produsentRes, qrRes] = await Promise.all([
		sb
			.from("produkt")
			.select(
				"id, navn, enhet, bilde_url, produsent:produsent_katalog(id, navn, sted)",
			)
			.order("navn", { ascending: true }),
		sb
			.from("parti")
			.select(
				"id, produkt_id, sporings_id, pris_grunnlag, mengde_tilgjengelig, mengde_reservert, hentested",
			)
			.eq("status", "pakket"),
		sb.from("produsent_katalog").select("id, navn"),
		sb.from("sporingspost").select("qr_ref").not("qr_ref", "is", null),
	]);
	for (const [navn, res] of [
		["produkt", produktRes],
		["parti", partiRes],
		["produsent_katalog", produsentRes],
		["sporingspost", qrRes],
	]) {
		if (res.error) throw new Error(`${navn}: ${res.error.message}`);
	}

	// Katalog = partier med produkt OG katalog-produsent (paritet med
	// hentBerikedePartier i packages/core/web/db.ts — /vare-siden svarer 200
	// nøyaktig for dette settet).
	const produktPerId = new Map();
	for (const p of produktRes.data || []) {
		if (p.produsent) produktPerId.set(p.id, p);
	}
	const katalog = (partiRes.data || [])
		.filter((t) => produktPerId.has(t.produkt_id))
		.map((t) => ({ parti: t, produkt: produktPerId.get(t.produkt_id) }));

	const sporingSett = new Set(katalog.map((k) => k.parti.sporings_id));
	for (const r of qrRes.data || []) if (r.qr_ref) sporingSett.add(r.qr_ref);

	return {
		katalog,
		produsentIder: new Set((produsentRes.data || []).map((p) => p.id)),
		sporingSett,
	};
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { i: true, ii: true, iii: true, iv: true, v: true };
	let webProsess = null;

	// ---------- lokal stack + DB-sett ----------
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
		oppsummerOgAvslutt({
			i: false,
			ii: false,
			iii: false,
			iv: false,
			v: false,
		});
		return;
	}

	let db = null;
	try {
		db = await hentDbSett(apiUrl, anonNøkkel);
	} catch (e) {
		logg("RUNTIME", false, "DB-sett (anon-RLS)", String(e.message || e));
		oppsummerOgAvslutt({
			i: false,
			ii: false,
			iii: false,
			iv: false,
			v: false,
		});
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
				oppsummerOgAvslutt({
					i: false,
					ii: false,
					iii: false,
					iv: false,
					v: false,
				});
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

		// Vent på server via sitemap-ruta selv.
		const frist = Date.now() + 90 * 1000;
		let smRes = null;
		while (Date.now() < frist) {
			smRes = curl(`${basisUrl}/sitemap.xml`);
			if (smRes.ok) break;
			await pause(1500);
		}

		// ---------- (i) sitemap.xml: velformet + statiske + DB-sett ----------
		const iFeil = [];
		let locs = [];
		if (!smRes || !smRes.ok) {
			iFeil.push(
				`/sitemap.xml → status=${smRes ? smRes.status : "ingen svar"}`,
			);
		} else {
			const xml = smRes.body;
			if (!/^<\?xml\b[^>]*\?>/.test(xml.trim()))
				iFeil.push("mangler XML-deklarasjon");
			if (
				!/<urlset[^>]*xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9"/.test(
					xml,
				)
			)
				iFeil.push("mangler <urlset> med sitemaps.org-namespace");
			if (!/<\/urlset>\s*$/.test(xml.trim())) iFeil.push("uavsluttet <urlset>");
			if (!/xml/.test(smRes.contentType))
				iFeil.push(`content-type=${smRes.contentType} er ikke XML`);
			const antallUrl = (xml.match(/<url>/g) || []).length;
			locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) =>
				avEscape(m[1]),
			);
			if (antallUrl !== locs.length)
				iFeil.push(`<url>-antall=${antallUrl} != <loc>-antall=${locs.length}`);

			// Statiske ruter til stede (eksakt URL).
			const locSett = new Set(locs);
			for (const sti of STATISKE_RUTER) {
				if (!locSett.has(`${SITE}${sti}`))
					iFeil.push(`statisk rute mangler: ${SITE}${sti}`);
			}

			// Dynamiske sett == DB-settene (begge retninger).
			const vareIder = new Set(
				locs
					.filter((u) => u.startsWith(`${SITE}/vare/`))
					.map((u) => u.slice(`${SITE}/vare/`.length)),
			);
			const produsentIder = new Set(
				locs
					.filter((u) => u.startsWith(`${SITE}/produsent/`))
					.map((u) => {
						const m = u.match(
							/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
						);
						return m ? m[0].toLowerCase() : u;
					}),
			);
			const sporingIder = new Set(
				locs
					.filter((u) => u.startsWith(`${SITE}/sporing/`))
					.map((u) => u.slice(`${SITE}/sporing/`.length)),
			);
			const dbVareIder = new Set(db.katalog.map((k) => k.parti.id));
			iFeil.push(...settAvvik("/vare", vareIder, dbVareIder));
			iFeil.push(...settAvvik("/produsent", produsentIder, db.produsentIder));
			iFeil.push(...settAvvik("/sporing", sporingIder, db.sporingSett));

			// Ingen andre URL-er enn statiske + de tre dynamiske typene.
			const kjente =
				STATISKE_RUTER.length +
				vareIder.size +
				produsentIder.size +
				sporingIder.size;
			if (locs.length !== kjente)
				iFeil.push(`totalt ${locs.length} URL-er != forventet ${kjente}`);

			if (iFeil.length === 0) {
				logg(
					"RUNTIME",
					true,
					"(i) sitemap.xml velformet og dekker offentlige ruter == DB-settene",
					`${STATISKE_RUTER.length} statiske + ${vareIder.size} /vare (== DB ${dbVareIder.size}) + ${produsentIder.size} /produsent (== DB ${db.produsentIder.size}) + ${sporingIder.size} /sporing (== DB ${db.sporingSett.size}) = ${locs.length} URL-er`,
				);
			}
		}
		if (iFeil.length) {
			logg(
				"RUNTIME",
				false,
				"(i) sitemap.xml velformet og dekker offentlige ruter == DB-settene",
				`${iFeil.length} avvik; første 5: ${iFeil.slice(0, 5).join(" | ")}`,
			);
			krav.i = false;
		}

		// ---------- (ii) ingen private ruter i sitemap ----------
		const iiFeil = [];
		for (const u of locs) {
			let sti;
			try {
				sti = new URL(u).pathname;
			} catch {
				iiFeil.push(`ugyldig URL i sitemap: ${u}`);
				continue;
			}
			for (const p of PRIVATE_RUTER) {
				if (sti === p || sti.startsWith(`${p}/`))
					iiFeil.push(`privat rute i sitemap: ${u}`);
			}
		}
		logg(
			"RUNTIME",
			iiFeil.length === 0 && locs.length > 0,
			"(ii) ingen private ruter i sitemap",
			iiFeil.length
				? iiFeil.slice(0, 5).join(" | ")
				: `${locs.length} URL-er sjekket mot ${PRIVATE_RUTER.join(", ")}`,
		);
		if (iiFeil.length || locs.length === 0) krav.ii = false;

		// ---------- (iii) robots.txt: peker + disallow-sett ----------
		const robots = curl(`${basisUrl}/robots.txt`);
		const iiiFeil = [];
		if (!robots.ok) {
			iiiFeil.push(`/robots.txt → status=${robots.status}`);
		} else {
			const txt = robots.body;
			if (!/User-?Agent:\s*\*/i.test(txt))
				iiiFeil.push("mangler User-Agent: *");
			if (!/^Allow:\s*\/\s*$/m.test(txt)) iiiFeil.push("mangler Allow: /");
			for (const p of PRIVATE_RUTER) {
				const re = new RegExp(
					`^Disallow:\\s*${p.replace(/\//g, "\\/")}\\s*$`,
					"m",
				);
				if (!re.test(txt)) iiiFeil.push(`mangler Disallow: ${p}`);
			}
			if (!txt.includes(`Sitemap: ${SITE}/sitemap.xml`))
				iiiFeil.push(`mangler Sitemap: ${SITE}/sitemap.xml`);
		}
		logg(
			"RUNTIME",
			iiiFeil.length === 0,
			"(iii) robots.txt curl-bar med sitemap-peker + disallow-sett",
			iiiFeil.length
				? iiiFeil.join(" | ")
				: `200 OK; Allow: /; Disallow: ${PRIVATE_RUTER.join(", ")}; Sitemap-peker OK`,
		);
		if (iiiFeil.length) krav.iii = false;

		// ---------- (iv) OG-metadata: forside + ekte produktside ----------
		const ivFeil = [];

		// Forside.
		const forside = curl(`${basisUrl}/`);
		if (!forside.ok) {
			ivFeil.push(`/ → status=${forside.status}`);
		} else {
			const h = forside.body;
			const ogTittel = lesMeta(h, "og:title");
			const ogBeskr = lesMeta(h, "og:description");
			const ogUrl = lesMeta(h, "og:url");
			const ogSite = lesMeta(h, "og:site_name");
			const ogLocale = lesMeta(h, "og:locale");
			const kanonisk = lesCanonical(h);
			if (ogTittel !== "Kortreist — kortreist mat, rett fra bonden")
				ivFeil.push(`forside og:title=«${ogTittel}»`);
			if (!ogBeskr || !ogBeskr.includes("proveny"))
				ivFeil.push(`forside og:description=«${ogBeskr}»`);
			if (!ogUrl || !/^https:\/\/kortreist\.store\/?$/.test(ogUrl))
				ivFeil.push(`forside og:url=«${ogUrl}»`);
			if (ogSite !== "Kortreist")
				ivFeil.push(`forside og:site_name=«${ogSite}»`);
			if (ogLocale !== "nb_NO") ivFeil.push(`forside og:locale=«${ogLocale}»`);
			if (!kanonisk || !/^https:\/\/kortreist\.store\/?$/.test(kanonisk))
				ivFeil.push(`forside canonical=«${kanonisk}»`);
		}

		// Produktside — EKTE parti fra DB; foretrekk ett med produktbilde slik
		// at og:image-kravet («hvis bilde finnes») faktisk testes.
		const medBilde = db.katalog.find((k) => k.produkt.bilde_url);
		const testKatalog = medBilde || db.katalog[0];
		if (!testKatalog) {
			ivFeil.push("ingen partier i anon-katalogen å teste produktside med");
		} else {
			const { parti, produkt } = testKatalog;
			const vare = curl(`${basisUrl}/vare/${parti.id}`);
			if (!vare.ok) {
				ivFeil.push(`/vare/${parti.id} → status=${vare.status}`);
			} else {
				const h = vare.body;
				const ogTittel = lesMeta(h, "og:title");
				const ogBeskr = lesMeta(h, "og:description");
				const ogUrl = lesMeta(h, "og:url");
				const ogBilde = lesMeta(h, "og:image");
				const kanonisk = lesCanonical(h);
				const forventetTittel = `${produkt.navn} fra ${produkt.produsent.navn}`;
				const forventetPris = krFormat.format(prisInklMva(parti.pris_grunnlag));
				if (ogTittel !== forventetTittel)
					ivFeil.push(
						`vare og:title=«${ogTittel}» != «${forventetTittel}» (DB)`,
					);
				if (!ogBeskr || !ogBeskr.includes("inkl. mva."))
					ivFeil.push(`vare og:description=«${(ogBeskr || "").slice(0, 80)}»`);
				if (ogBeskr && !ogBeskr.includes(forventetPris))
					ivFeil.push(`vare og:description mangler DB-pris «${forventetPris}»`);
				if (ogUrl !== `${SITE}/vare/${parti.id}`)
					ivFeil.push(`vare og:url=«${ogUrl}»`);
				if (kanonisk !== `${SITE}/vare/${parti.id}`)
					ivFeil.push(`vare canonical=«${kanonisk}»`);
				if (produkt.bilde_url && ogBilde !== produkt.bilde_url)
					ivFeil.push(
						`vare og:image=«${ogBilde}» != produkt.bilde_url (DB) «${produkt.bilde_url}»`,
					);
				if (!ivFeil.length) {
					logg(
						"RUNTIME",
						true,
						"(iv) OG-metadata på forside + produktside (DB-verdier)",
						`forside OK; «${forventetTittel}»: og:title/og:description (pris ${forventetPris})/og:url/canonical OK${produkt.bilde_url ? "; og:image == DB bilde_url" : " (produkt uten bilde — og:image utelatt)"}`,
					);
				}
			}
		}
		if (ivFeil.length) {
			logg(
				"RUNTIME",
				false,
				"(iv) OG-metadata på forside + produktside (DB-verdier)",
				`${ivFeil.length} avvik; første 5: ${ivFeil.slice(0, 5).join(" | ")}`,
			);
			krav.iv = false;
		}

		// ---------- (v) llms.txt: DB-forankret innhold ----------
		const llms = curl(`${basisUrl}/llms.txt`);
		const vFeil = [];
		if (!llms.ok) {
			vFeil.push(`/llms.txt → status=${llms.status}`);
		} else {
			const txt = llms.body;
			if (!/text\/plain/.test(llms.contentType))
				vFeil.push(`content-type=${llms.contentType} er ikke text/plain`);
			if (!txt.startsWith("# Kortreist (kortreist.store)"))
				vFeil.push("mangler tittellinje «# Kortreist (kortreist.store)»");
			if (!txt.includes(`${SITE}/sitemap.xml`))
				vFeil.push("mangler sitemap-peker");

			// Hver kjøpbar katalogvare som EKSAKT linje med DB-verdier.
			const kjopbare = db.katalog.filter((k) => kjopbarMengde(k.parti) > 0);
			let linjerOk = 0;
			let eksempel = "";
			for (const { parti, produkt } of kjopbare) {
				const linje = `- ${produkt.navn} (${produkt.produsent.navn}, ${produkt.produsent.sted ?? ""}): ${prisInklMva(parti.pris_grunnlag)} NOK/${produkt.enhet} inkl. mva. ${SITE}/vare/${parti.id} — sporing: ${SITE}/sporing/${parti.sporings_id}`;
				if (!txt.includes(linje)) {
					vFeil.push(
						`varelinje mangler/avviker fra DB: «${linje.slice(0, 90)}…»`,
					);
				} else {
					linjerOk++;
					if (!eksempel) eksempel = linje.slice(2, 80);
				}
			}
			// Antall varelinjer == DB-antall, og ingen /vare-URL utenfor DB-settet.
			// Varelinje = «- …» med EKTE parti-UUID — «Slik leser du oss»-malen
			// (/vare/{parti_id}) er dokumentasjon, ikke en vare.
			const varelinjer = txt
				.split("\n")
				.filter((l) => l.startsWith("- ") && /\/vare\/[0-9a-f-]{36}/i.test(l));
			if (varelinjer.length !== kjopbare.length)
				vFeil.push(
					`antall varelinjer=${varelinjer.length} != DB kjøpbare=${kjopbare.length}`,
				);
			const dbVareIder = new Set(db.katalog.map((k) => k.parti.id));
			for (const m of txt.matchAll(
				/https:\/\/kortreist\.store\/vare\/([0-9a-f-]{36})/gi,
			)) {
				if (!dbVareIder.has(m[1].toLowerCase()))
					vFeil.push(`/vare-URL utenfor DB-settet: ${m[1]}`);
			}
			if (vFeil.length === 0) {
				logg(
					"RUNTIME",
					true,
					"(v) llms.txt curl-bar med DB-forankret innhold",
					`200 OK text/plain; ${linjerOk}/${kjopbare.length} varelinjer byte-identiske med DB (f.eks. «${eksempel}…»)`,
				);
			}
		}
		if (vFeil.length) {
			logg(
				"RUNTIME",
				false,
				"(v) llms.txt curl-bar med DB-forankret innhold",
				`${vFeil.length} avvik; første 5: ${vFeil.slice(0, 5).join(" | ")}`,
			);
			krav.v = false;
		}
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
		`\n[verify-WEB-T09] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T09] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
