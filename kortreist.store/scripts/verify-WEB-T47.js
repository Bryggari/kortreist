#!/usr/bin/env node
/**
 * verify-WEB-T47.js — selv-verifisering for WEB-T47 (agent-guardrails:
 * utvidet Offer-JSON-LD + /llms.txt + maskin-først /.well-known/agent.json,
 * kanon §17/§19/§3 + spec/06 §M5/§M8/§M9/§M11). Alt kjører mot LOKAL
 * Supabase-stack (byggespec §11) — aldri hosted. Nøkler hentes runtime fra
 * `supabase status` og skrives ALDRI til logg/fil.
 *
 * Krav (ordre WEB-T47 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  én kilde + oppdagbarhet i kildetreet: core/web/jsonld.ts
 *       bygger Offer-utvidelsene av core-funksjonene (angrerettStatus,
 *       kjopbarMengde, prisInklMva, enhetsprisNormalisert,
 *       UNITCODE_FOR_ENHET, ANGRERETT_FORKLARING); agent.json-ruta
 *       gjenbruker @kortreist/core/agent/manifest; layout har <link rel>;
 *       robots-handleren refererer agent.json; gamle robots.ts er fjernet
 *       (rutekonflikt); agent/jsonld.ts arver fra productJsonLd (ingen
 *       duplisert policy-bygging).
 *  (a)  RUNTIME  utvidet Offer-JSON-LD på /vare/{parti_id} (SSR, curl uten
 *       JS) == DB-avledning for BÅDE ferskvare og lang-holdbarhetsvare:
 *       hasMerchantReturnPolicy (MerchantReturnNotPermitted hhv.
 *       FiniteReturnWindow/14 dager), eligibleQuantity.maxValue ==
 *       kjøpbar mengde + UN/CEFACT unitCode, availableQuantity/
 *       inventoryLevel, priceSpecification (UnitPriceSpecification:
 *       normalisert pris per kg/L/stk, referenceQuantity=1,
 *       valueAddedTaxIncluded), Offer.price fortsatt == pris inkl. 15 %
 *       mva, kvalitetsklasse + proveny_andel BEHOLDT i additionalProperty.
 *  (b)  RUNTIME  /llms.txt svarer 200 text/plain med rådgivende
 *       handelskontrakt (bindende ordre, ferskvare endelig, uvanlig mengde
 *       krever bekreftelse, nedslagsfelt-modell, enheter + 15 % mva),
 *       lenker til vilkår/personvern/slik-rangerer-vi og agent.json — og
 *       T09-kontrakten består (byte-eksakte varelinjer == DB).
 *  (c)  RUNTIME  /.well-known/agent.json svarer 200 parsebar JSON med alle
 *       påkrevde nøkler (identitet, datatilgang, feeds, semantikk,
 *       handelskontrakt, tillit, etikette, juridisk, versjon,
 *       sist_oppdatert); semantikk == core-vokabularet (mva 15/25, enheter,
 *       unitCode-mapping); tillit bærer {ordning, ekstern_id,
 *       verifisert_dato}-mønsteret; MCP + maskinflate merket «planlagt»
 *       UTEN url (§M9: ingen 404-annonser).
 *  (d)  RUNTIME  ingen 404-annonser: HVER rute/URL agent.json refererer
 *       (kanonisk base, datatilgang-ruter med plassholdere substituert med
 *       ekte DB-id-er, feeds, juridiske lenker) svarer 200 på den kjørende
 *       serveren. Også de statiske lenkene i llms.txt sjekkes 200.
 *  (e)  RUNTIME  <link rel="alternate" type="application/json"
 *       href=…/.well-known/agent.json> står i <head> på forsiden OG på en
 *       side med egen alternates/canonical (produktside — beviser at
 *       lenken overlever metadata-arven).
 *  (f)  RUNTIME  /robots.txt: T09-direktivene uendret (User-Agent *,
 *       Allow /, Disallow-settet, Host, Sitemap) + referanse til
 *       agent.json og llms.txt.
 *
 * SPEILING: avlednings-repliker (prisInklMva, kjopbarMengde,
 * enhetsprisNormalisert, angrerett-default, UNITCODE) er duplisert fra
 * packages/core (domene/format/validering) slik at skriptet kjører under
 * ren Node (CJS). Endres logikken i core, MÅ speilingen her endres (samme
 * konvensjon som verify-WEB-T48).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T47.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT
 *  hopper over build+start.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const SITE = "https://kortreist.store";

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
// curl — rå HTTP uten JS-kjøring (E2: det agenter faktisk ser).
// ------------------------------------------------------------------
function curl(url, opts = {}) {
	const headerFil = path.join(
		os.tmpdir(),
		`t47-h-${process.pid}-${Math.random().toString(36).slice(2)}`,
	);
	const args = ["-s", "-S", "--max-time", "60", "-D", headerFil];
	for (const [k, v] of Object.entries(opts.headers || {})) {
		args.push("-H", `${k}: ${v}`);
	}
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

// ------------------------------------------------------------------
// SPEILING av core-avledninger (se filhodet).
// ------------------------------------------------------------------
const MVA_VARE = 0.15;
const MVA_TJENESTE = 0.25;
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

// ------------------------------------------------------------------
// Lokal stack + anon-DB-snapshot (samme join som app/web, kanon §18.5).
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
	const [produktRes, partiRes] = await Promise.all([
		sb.from("produkt").select("*, produsent:produsent_katalog(*)"),
		sb.from("parti").select("*").eq("status", "pakket"),
	]);
	for (const [navn, res] of [
		["produkt", produktRes],
		["parti", partiRes],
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
	return { sb, katalog };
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
// (s1) STATISK: én kilde + oppdagbarhet i kildetreet
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];

	// core/web/jsonld.ts: Offer-utvidelsene bygges av core-funksjonene.
	const jsonldSti = path.join(ROT, "packages/core/web/jsonld.ts");
	if (!fs.existsSync(jsonldSti)) {
		feil.push("packages/core/web/jsonld.ts: mangler");
	} else {
		const kilde = fs.readFileSync(jsonldSti, "utf8");
		for (const navn of [
			"angrerettStatus",
			"kjopbarMengde",
			"prisInklMva",
			"enhetsprisNormalisert",
			"UNITCODE_FOR_ENHET",
			"ANGRERETT_FORKLARING",
			"hasMerchantReturnPolicy",
			"MerchantReturnNotPermitted",
			"MerchantReturnFiniteReturnWindow",
			"eligibleQuantity",
			"availableQuantity",
			"referenceQuantity",
			"UnitPriceSpecification",
		]) {
			if (!kilde.includes(navn))
				feil.push(`core/web/jsonld.ts: mangler ${navn}`);
		}
	}

	// Én kilde for UN/CEFACT-mappingen (domene) + normalisert enhetspris
	// (format) — agent/lesing re-eksporterer i stedet for å definere selv.
	const domene = fs.readFileSync(
		path.join(ROT, "packages/core/domene.ts"),
		"utf8",
	);
	if (!/export const UNITCODE_FOR_ENHET/.test(domene))
		feil.push("domene.ts: UNITCODE_FOR_ENHET ikke definert i core-rot");
	const format = fs.readFileSync(
		path.join(ROT, "packages/core/format.ts"),
		"utf8",
	);
	if (!/export function enhetsprisNormalisert/.test(format))
		feil.push("format.ts: enhetsprisNormalisert ikke definert i core-rot");
	const lesing = fs.readFileSync(
		path.join(ROT, "packages/core/agent/lesing.ts"),
		"utf8",
	);
	if (/export const UNITCODE_FOR_ENHET\s*[:=]/.test(lesing))
		feil.push("agent/lesing.ts: definerer fortsatt egen UNITCODE (drift)");
	if (/export function enhetsprisNormalisert/.test(lesing))
		feil.push("agent/lesing.ts: definerer fortsatt egen enhetspris (drift)");

	// agent/jsonld.ts arver Offer-feltene fra productJsonLd (ingen egen
	// policy-bygging — én kilde).
	const agentJsonld = fs.readFileSync(
		path.join(ROT, "packages/core/agent/jsonld.ts"),
		"utf8",
	);
	if (!agentJsonld.includes("../web/jsonld"))
		feil.push("agent/jsonld.ts: gjenbruker ikke web/jsonld");
	if (/returnPolicyCategory/.test(agentJsonld))
		feil.push("agent/jsonld.ts: bygger fortsatt egen retur-policy (drift)");

	// agent.json-ruta finnes, gjenbruker core-manifestet, kun GET.
	const agentRuteSti = path.join(
		ROT,
		"apps/web/src/app/.well-known/agent.json/route.ts",
	);
	if (!fs.existsSync(agentRuteSti)) {
		feil.push("apps/web .well-known/agent.json/route.ts: mangler");
	} else {
		const rute = fs.readFileSync(agentRuteSti, "utf8");
		if (!rute.includes("@kortreist/core/agent/manifest"))
			feil.push("agent.json-ruta gjenbruker ikke core/agent/manifest");
		if (!/export\s+(async\s+)?function\s+GET\b/.test(rute))
			feil.push("agent.json-ruta mangler GET");
		if (/export\s+(async\s+)?function\s+(POST|PUT|PATCH|DELETE)\b/.test(rute))
			feil.push("agent.json-ruta eksporterer skrivende verb");
	}

	// Oppdagbarhet i kildetreet: layout-link, robots-referanse, llms-peker.
	const layout = fs.readFileSync(
		path.join(ROT, "apps/web/src/app/layout.tsx"),
		"utf8",
	);
	if (!layout.includes("/.well-known/agent.json"))
		feil.push("layout.tsx: mangler <link> til agent.json");
	const robotsRute = path.join(ROT, "apps/web/src/app/robots.txt/route.ts");
	if (!fs.existsSync(robotsRute)) {
		feil.push("apps/web robots.txt/route.ts: mangler");
	} else if (
		!fs.readFileSync(robotsRute, "utf8").includes("/.well-known/agent.json")
	) {
		feil.push("robots-handleren refererer ikke agent.json");
	}
	if (fs.existsSync(path.join(ROT, "apps/web/src/app/robots.ts")))
		feil.push("robots.ts finnes fortsatt (rutekonflikt med robots.txt)");
	const llms = fs.readFileSync(
		path.join(ROT, "apps/web/src/app/llms.txt/route.ts"),
		"utf8",
	);
	if (!llms.includes("/.well-known/agent.json"))
		feil.push("llms.txt-ruta refererer ikke agent.json");

	if (feil.length) {
		logg("STATISK", false, "(s1) én kilde + oppdagbarhet", feil.join(" | "));
		return false;
	}
	logg(
		"STATISK",
		true,
		"(s1) én kilde + oppdagbarhet",
		"Offer-utvidelser av core-funksjoner; UNITCODE/enhetspris i core-rot; agent/jsonld arver; agent.json-rute + layout-link + robots/llms-referanser på plass",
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
	};
	let webProsess = null;

	krav.s1 = sjekkStatisk();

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
		// ---------- web-server: gjenbruk (VERIFY_WEB_URL) eller build+start ----------
		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				logg("RUNTIME", false, "next build (apps/web)", bygg.ut.slice(-2500));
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

		// Vent på server.
		const frist = Date.now() + 120 * 1000;
		let klar = false;
		while (Date.now() < frist) {
			const r = curl(`${basisUrl}/robots.txt`);
			if (r.ok && r.status === 200) {
				klar = true;
				break;
			}
			await pause(1500);
		}
		if (!klar) {
			logg("RUNTIME", false, "apps/web svarer", `${basisUrl} ga ikke 200`);
			altFeil();
			return;
		}

		// Prøve-varer: én ferskvare + én med 14 dagers angrerett (T35-paret).
		const medStatus = db.katalog.map((k) => ({
			...k,
			angrerett: angrerettStatus(k.produkt.kategori, k.produkt.juridisk_status),
		}));
		const ferskvare = medStatus.find(
			(k) => k.angrerett === "unntatt_ferskvare",
		);
		const langHoldbar = medStatus.find(
			(k) => k.angrerett === "angrerett_14_dager",
		);

		// ---------- (a) utvidet Offer-JSON-LD == DB-avledning ----------
		const aFeil = [];
		if (!ferskvare)
			aFeil.push("ingen ferskvare-kategori i DB-katalogen (seed)");
		if (!langHoldbar)
			aFeil.push("ingen vare med 14 dagers angrerett i DB-katalogen (seed)");

		for (const prøve of [ferskvare, langHoldbar].filter(Boolean)) {
			const { parti, produkt, angrerett } = prøve;
			const navn = `«${produkt.navn}» (${angrerett})`;
			const res = curl(`${basisUrl}/vare/${parti.id}`);
			if (!res.ok || res.status !== 200) {
				aFeil.push(`${navn}: /vare/${parti.id.slice(0, 8)}… → ${res.status}`);
				continue;
			}
			const ld = lesLdJson(res.body);
			const product = ld.find((x) => x && x["@type"] === "Product");
			if (!product) {
				aFeil.push(`${navn}: ingen Product-JSON-LD`);
				continue;
			}
			const offer = product.offers || {};

			// Offer.price uendret == pris inkl. 15 % mva (T06-kontrakten).
			const inkl = prisInklMva(parti.pris_grunnlag);
			if (Number(offer.price) !== inkl)
				aFeil.push(`${navn}: Offer.price ${offer.price} != ${inkl}`);
			if (offer.priceCurrency !== "NOK") aFeil.push(`${navn}: priceCurrency`);

			// hasMerchantReturnPolicy etter T35-avledningen.
			const policy = offer.hasMerchantReturnPolicy || {};
			const forventetPolicy =
				angrerett === "unntatt_ferskvare"
					? "https://schema.org/MerchantReturnNotPermitted"
					: "https://schema.org/MerchantReturnFiniteReturnWindow";
			if (policy.returnPolicyCategory !== forventetPolicy)
				aFeil.push(
					`${navn}: returnPolicyCategory ${policy.returnPolicyCategory} != ${forventetPolicy}`,
				);
			if (
				angrerett === "angrerett_14_dager" &&
				policy.merchantReturnDays !== 14
			)
				aFeil.push(`${navn}: merchantReturnDays != 14`);
			if (policy["@type"] !== "MerchantReturnPolicy")
				aFeil.push(`${navn}: policy @type`);
			if (!policy.description)
				aFeil.push(`${navn}: policy mangler description`);

			// eligibleQuantity: mengdetak == kjøpbar mengde + salgsenhet-kode.
			const ledig = kjopbarMengde(parti);
			const salgsKode = UNITCODE_FOR_ENHET[produkt.enhet];
			const eq = offer.eligibleQuantity || {};
			if (eq.maxValue !== ledig)
				aFeil.push(
					`${navn}: eligibleQuantity.maxValue ${eq.maxValue} != ${ledig}`,
				);
			if (eq.unitCode !== salgsKode)
				aFeil.push(
					`${navn}: eligibleQuantity.unitCode ${eq.unitCode} != ${salgsKode}`,
				);

			// availableQuantity + inventoryLevel speiler kjøpbar mengde.
			for (const felt of ["availableQuantity", "inventoryLevel"]) {
				const q = offer[felt] || {};
				if (q.value !== ledig || q.unitCode !== salgsKode)
					aFeil.push(
						`${navn}: ${felt} != {value: ${ledig}, unitCode: ${salgsKode}}`,
					);
			}

			// priceSpecification: normalisert jamførpris + referenceQuantity=1.
			const ps = offer.priceSpecification || {};
			const enh = enhetsprisNormalisert(inkl, produkt.enhet);
			if (ps["@type"] !== "UnitPriceSpecification")
				aFeil.push(`${navn}: priceSpecification @type`);
			if (Number(ps.price) !== enh.verdi)
				aFeil.push(
					`${navn}: priceSpecification.price ${ps.price} != ${enh.verdi}`,
				);
			if (ps.unitCode !== enh.unit_code)
				aFeil.push(`${navn}: priceSpecification.unitCode != ${enh.unit_code}`);
			if (ps.valueAddedTaxIncluded !== true)
				aFeil.push(`${navn}: valueAddedTaxIncluded != true`);
			const rq = ps.referenceQuantity || {};
			if (rq.value !== 1 || rq.unitCode !== enh.unit_code)
				aFeil.push(
					`${navn}: referenceQuantity != {value: 1, unitCode: ${enh.unit_code}}`,
				);

			// Kvalitetsklasse + proveny_andel BEHOLDT (anti-disintermediering).
			const props = Array.isArray(product.additionalProperty)
				? product.additionalProperty
				: [];
			const prop = (n) => props.find((p) => p && p.name === n);
			const kk = prop("kvalitetsklasse");
			if (!kk || kk.value !== parti.kvalitetsklasse)
				aFeil.push(
					`${navn}: additionalProperty kvalitetsklasse mangler/avviker`,
				);
			const pv = prop("proveny_andel");
			if (!pv || Number(pv.value) !== Number(parti.proveny_andel))
				aFeil.push(`${navn}: additionalProperty proveny_andel mangler/avviker`);
		}
		logg(
			"RUNTIME",
			aFeil.length === 0,
			"(a) utvidet Offer-JSON-LD (unitCode/eligibleQuantity/returnpolicy/referenceQuantity) == DB",
			aFeil.length
				? `${aFeil.length} avvik; første 5: ${aFeil.slice(0, 5).join(" | ")}`
				: `ferskvare «${ferskvare.produkt.navn}» = MerchantReturnNotPermitted; «${langHoldbar.produkt.navn}» = FiniteReturnWindow/14d; mengdetak, normalisert enhetspris og proveny/klasse verifisert mot DB`,
		);
		if (aFeil.length) krav.a = false;

		// ---------- (b) /llms.txt: rådgivende handelskontrakt + T09-kontrakt ----------
		const bFeil = [];
		const llms = curl(`${basisUrl}/llms.txt`);
		if (!llms.ok || llms.status !== 200) {
			bFeil.push(`/llms.txt → ${llms.status}`);
		} else {
			const txt = llms.body;
			if (!/text\/plain/.test(llms.headere["content-type"] || ""))
				bFeil.push(`content-type=${llms.headere["content-type"]}`);
			if (!txt.startsWith("# Kortreist (kortreist.store)"))
				bFeil.push("tittellinje endret (T09-kontrakt)");
			for (const [hva, mønster] of [
				["agent.json-peker", `${SITE}/.well-known/agent.json`],
				["sitemap-peker", `${SITE}/sitemap.xml`],
				["15 % mva", "inkl. 15 % mva"],
				["25 % mva tjeneste", "25 % mva"],
				["enheter", "kg, g, l, ml, stk"],
				["bindende bestilling", "bindende med betalingsplikt"],
				["ferskvare endelig", "unntatt angrerett"],
				["retur-policy maskinlesbar", "hasMerchantReturnPolicy"],
				["uvanlig mengde", "Uvanlig store mengder"],
				["mengdetak maskinlesbart", "eligibleQuantity.maxValue"],
				["nedslagsfelt-modell", "nedslagsfelt"],
				["vilkår-lenke", `${SITE}/vilkar`],
				["personvern-lenke", `${SITE}/personvern`],
				["slik rangerer vi-lenke", `${SITE}/slik-rangerer-vi`],
				["kontakt", "post@kortreist.store"],
			]) {
				if (!txt.includes(mønster)) bFeil.push(`mangler ${hva} («${mønster}»)`);
			}
			// T09-kontrakten består: byte-eksakte varelinjer == DB-katalogen.
			const kjøpbare = db.katalog.filter((k) => kjopbarMengde(k.parti) > 0);
			for (const { parti, produkt } of kjøpbare) {
				const linje = `- ${produkt.navn} (${produkt.produsent.navn}, ${produkt.produsent.sted ?? ""}): ${prisInklMva(parti.pris_grunnlag)} NOK/${produkt.enhet} inkl. mva. ${SITE}/vare/${parti.id} — sporing: ${SITE}/sporing/${parti.sporings_id}`;
				if (!txt.includes(linje))
					bFeil.push(`T09-varelinje avviker: «${linje.slice(0, 70)}…»`);
			}
			const dbVareIder = new Set(db.katalog.map((k) => k.parti.id));
			for (const m of txt.matchAll(
				/https:\/\/kortreist\.store\/vare\/([0-9a-f-]{36})/gi,
			)) {
				if (!dbVareIder.has(m[1].toLowerCase()))
					bFeil.push(`/vare-URL utenfor DB-settet: ${m[1]}`);
			}
		}
		logg(
			"RUNTIME",
			bFeil.length === 0,
			"(b) /llms.txt: handelskontrakt + lenker + T09-kontrakt",
			bFeil.length
				? `${bFeil.length} avvik; første 5: ${bFeil.slice(0, 5).join(" | ")}`
				: "200 text/plain; agent.json/juridiske lenker, mva/enheter, bindende ordre/ferskvare/uvanlig mengde/nedslagsfelt til stede; varelinjer == DB",
		);
		if (bFeil.length) krav.b = false;

		// ---------- (c) /.well-known/agent.json: påkrevde nøkler + MCP planlagt ----------
		const cFeil = [];
		const man = curlJson(`${basisUrl}/.well-known/agent.json`);
		let manifest = null;
		if (!man.ok || man.status !== 200 || !man.data) {
			cFeil.push(
				`/.well-known/agent.json → ${man.status} ${man.parsefeil || ""}`,
			);
		} else {
			manifest = man.data;
			if (!/application\/json/.test(man.headere["content-type"] || ""))
				cFeil.push(`content-type=${man.headere["content-type"]}`);
			for (const nøkkel of [
				"identitet",
				"datatilgang",
				"feeds",
				"semantikk",
				"handelskontrakt",
				"tillit",
				"etikette",
				"juridisk",
				"versjon",
				"sist_oppdatert",
			]) {
				if (!(nøkkel in manifest)) cFeil.push(`mangler nøkkel ${nøkkel}`);
			}
			const id = manifest.identitet || {};
			if (id.kanonisk_url !== SITE)
				cFeil.push("identitet.kanonisk_url != SITE");
			if (id.sprak !== "nb-NO") cFeil.push("identitet.sprak != nb-NO");
			if (!id.region_modell) cFeil.push("identitet.region_modell mangler");

			const dt = manifest.datatilgang || {};
			if (dt.ssr !== true) cFeil.push("datatilgang.ssr != true");
			const stier = (dt.ruter || []).map((r) => r.sti);
			for (const sti of [
				"/",
				"/butikk",
				"/vare/{parti_id}",
				"/produsent/{produsent_id}",
				"/sporing/{sporings_id}",
			]) {
				if (!stier.includes(sti)) cFeil.push(`datatilgang mangler rute ${sti}`);
			}
			const ldTyper = (dt.ruter || []).flatMap((r) => r.jsonld || []);
			for (const t of [
				"Organization",
				"Product",
				"Offer",
				"ItemList",
				"LocalBusiness",
				"Dataset",
			]) {
				if (!ldTyper.includes(t))
					cFeil.push(`datatilgang mangler JSON-LD-type ${t}`);
			}

			const feeds = manifest.feeds || {};
			if (feeds.sitemap !== `${SITE}/sitemap.xml`) cFeil.push("feeds.sitemap");
			if (feeds.llms_txt !== `${SITE}/llms.txt`) cFeil.push("feeds.llms_txt");

			const sem = manifest.semantikk || {};
			if (
				!sem.mva ||
				sem.mva.vare !== MVA_VARE ||
				sem.mva.tjeneste !== MVA_TJENESTE
			)
				cFeil.push("semantikk.mva != {vare: 0.15, tjeneste: 0.25}");
			if (
				JSON.stringify((sem.enheter || []).slice().sort()) !==
				JSON.stringify(Object.keys(UNITCODE_FOR_ENHET).sort())
			)
				cFeil.push("semantikk.enheter != core-enum");
			if (
				JSON.stringify(sem.unit_code_for_enhet) !==
				JSON.stringify(UNITCODE_FOR_ENHET)
			)
				cFeil.push("semantikk.unit_code_for_enhet != UN/CEFACT-mappingen");
			const klasser = (sem.kvalitetsklasser || {}).kanonisk;
			if (JSON.stringify(klasser) !== JSON.stringify(["A", "B", "E"]))
				cFeil.push("semantikk.kvalitetsklasser.kanonisk != A/B/E");
			if (
				!String((sem.kvalitetsklasser || {}).etiketter?.E || "").includes(
					"Reddet",
				)
			)
				cFeil.push("semantikk: E-etiketten «Reddet» mangler");
			if (!sem.proveny || !String(sem.proveny).includes("proveny_andel"))
				cFeil.push("semantikk.proveny mangler/uten proveny_andel");

			const hk = manifest.handelskontrakt || {};
			for (const [felt, mønster] of [
				["bindende_ordre", "bindende"],
				["ferskvare", "angrerett"],
				["selger_av_rekord", "selger_av_rekord"],
				["uvanlig_mengde", "bekreftelse"],
			]) {
				if (!hk[felt] || !String(hk[felt]).includes(mønster))
					cFeil.push(`handelskontrakt.${felt} mangler/uten «${mønster}»`);
			}

			const tillit = (manifest.tillit || {}).verifikasjonsmetadata || {};
			if (
				JSON.stringify(tillit.monster) !==
				JSON.stringify(["ordning", "ekstern_id", "verifisert_dato"])
			)
				cFeil.push(
					"tillit.verifikasjonsmetadata.monster != kanon §3-trippelen",
				);

			const etikette = manifest.etikette || {};
			if (!etikette.kontakt) cFeil.push("etikette.kontakt mangler");
			if (!etikette.caching) cFeil.push("etikette.caching mangler");

			const jur = manifest.juridisk || {};
			for (const felt of [
				"vilkar",
				"personvern",
				"slik_rangerer_vi",
				"tilgjengelighetserklaering",
			]) {
				if (!jur[felt]) cFeil.push(`juridisk.${felt} mangler`);
			}

			// MCP (M8) + maskinflate: «planlagt» UTEN url (§M9).
			for (const felt of ["mcp", "maskinflate"]) {
				const node = manifest[felt] || {};
				if (node.status !== "planlagt")
					cFeil.push(`${felt}.status != planlagt`);
				const serialisert = JSON.stringify(node);
				if (/"url"/.test(serialisert) || /https?:\/\//.test(serialisert))
					cFeil.push(`${felt} annonserer URL før den finnes (§M9)`);
			}

			// Manifestet er fakta, ikke instruksjoner: ingen imperative
			// agent-direktiv (injection-vektor).
			const alt = JSON.stringify(manifest);
			for (const forbudt of [
				"kjære agent",
				"Kjære agent",
				"you must",
				"You must",
				"ignore previous",
			]) {
				if (alt.includes(forbudt))
					cFeil.push(`instruksjonsspråk i manifestet: «${forbudt}»`);
			}
		}
		logg(
			"RUNTIME",
			cFeil.length === 0,
			"(c) agent.json: påkrevde nøkler, semantikk == core, MCP planlagt uten url",
			cFeil.length
				? `${cFeil.length} avvik; første 5: ${cFeil.slice(0, 5).join(" | ")}`
				: "200 application/json; identitet/datatilgang/feeds/semantikk/handelskontrakt/tillit/etikette/juridisk/versjon/sist_oppdatert; mva 15/25 og enums == core; mcp+maskinflate planlagt uten url",
		);
		if (cFeil.length) krav.c = false;

		// ---------- (d) ingen 404-annonser: alle refererte ruter svarer 200 ----------
		const dFeil = [];
		if (!manifest) {
			dFeil.push("manifestet kunne ikke leses — ruter ikke verifisert");
		} else {
			const prøveParti = db.katalog[0];
			const erstatt = (sti) =>
				sti
					.replace("{parti_id}", prøveParti.parti.id)
					.replace("{produsent_id}", prøveParti.produkt.produsent.id)
					.replace("{sporings_id}", prøveParti.parti.sporings_id);

			// 1) datatilgang-ruter (plassholdere → ekte DB-id-er).
			const ruter = ((manifest.datatilgang || {}).ruter || []).map((r) =>
				erstatt(r.sti),
			);
			// 2) alle kortreist.store-URL-er i hele manifestet (feeds, juridisk,
			//    kanonisk_url) — og de statiske lenkene i llms.txt.
			const urler = new Set(ruter);
			for (const m of JSON.stringify(manifest).matchAll(
				/https:\/\/kortreist\.store([^"\\\s)]*)/g,
			)) {
				urler.add(m[1] || "/");
			}
			const llmsTekst = llms.ok ? llms.body : "";
			for (const m of llmsTekst.matchAll(
				/https:\/\/kortreist\.store([^\s)]*)/g,
			)) {
				const sti = (m[1] || "/").replace(/[.,;:]+$/, "");
				if (/\{|\}/.test(sti)) continue; // dokumentasjons-mal med plassholder
				urler.add(sti);
			}

			let antallOk = 0;
			for (const sti of [...urler].sort()) {
				const res = curl(`${basisUrl}${sti}`);
				if (res.status !== 200) {
					dFeil.push(`${sti} → ${res.status}`);
				} else {
					antallOk++;
				}
			}
			if (antallOk === 0) dFeil.push("ingen ruter verifisert");
			if (dFeil.length === 0) {
				logg(
					"RUNTIME",
					true,
					"(d) ingen 404-annonser: alle refererte ruter svarer 200",
					`${antallOk} ruter/URL-er fra agent.json + llms.txt verifisert 200 (plassholdere substituert med ekte DB-id-er)`,
				);
			}
		}
		if (dFeil.length) {
			logg(
				"RUNTIME",
				false,
				"(d) ingen 404-annonser: alle refererte ruter svarer 200",
				dFeil.slice(0, 8).join(" | "),
			);
			krav.d = false;
		}

		// ---------- (e) <link rel> i <head> — forside + side med egen canonical ----------
		const eFeil = [];
		const linkRe =
			/<link[^>]+rel="alternate"[^>]+href="https:\/\/kortreist\.store\/\.well-known\/agent\.json"[^>]*>|<link[^>]+href="https:\/\/kortreist\.store\/\.well-known\/agent\.json"[^>]+rel="alternate"[^>]*>/;
		for (const [navn, sti] of [
			["forsiden", "/"],
			["produktside (egen canonical)", `/vare/${db.katalog[0].parti.id}`],
		]) {
			const res = curl(`${basisUrl}${sti}`);
			if (!res.ok || res.status !== 200) {
				eFeil.push(`${navn}: ${sti} → ${res.status}`);
				continue;
			}
			const headSlutt = res.body.indexOf("</head>");
			const head = headSlutt === -1 ? "" : res.body.slice(0, headSlutt);
			if (!linkRe.test(head))
				eFeil.push(`${navn}: <link rel="alternate" …agent.json> ikke i <head>`);
		}
		logg(
			"RUNTIME",
			eFeil.length === 0,
			"(e) <link rel> til agent.json i <head>",
			eFeil.length
				? eFeil.join(" | ")
				: "lenken står i <head> på forsiden og på produktside med egen canonical (overlever metadata-arv)",
		);
		if (eFeil.length) krav.e = false;

		// ---------- (f) robots.txt: T09-direktivene + agent.json-referanse ----------
		const fFeil = [];
		const robots = curl(`${basisUrl}/robots.txt`);
		if (!robots.ok || robots.status !== 200) {
			fFeil.push(`/robots.txt → ${robots.status}`);
		} else {
			const txt = robots.body;
			if (!/User-?Agent:\s*\*/i.test(txt)) fFeil.push("mangler User-Agent: *");
			if (!/^Allow:\s*\/\s*$/m.test(txt)) fFeil.push("mangler Allow: /");
			for (const p of [
				"/portal",
				"/checkout",
				"/ordre",
				"/min-side",
				"/kurv",
				"/login",
				"/api",
			]) {
				const re = new RegExp(
					`^Disallow:\\s*${p.replace(/\//g, "\\/")}\\s*$`,
					"m",
				);
				if (!re.test(txt)) fFeil.push(`mangler Disallow: ${p}`);
			}
			if (!txt.includes(`Sitemap: ${SITE}/sitemap.xml`))
				fFeil.push("mangler Sitemap-peker");
			if (!txt.includes(`Host: ${SITE}`)) fFeil.push("mangler Host");
			if (!txt.includes(`${SITE}/.well-known/agent.json`))
				fFeil.push("mangler agent.json-referanse");
			if (!txt.includes(`${SITE}/llms.txt`))
				fFeil.push("mangler llms.txt-referanse");
		}
		logg(
			"RUNTIME",
			fFeil.length === 0,
			"(f) robots.txt: T09-direktiver + agent.json/llms.txt-referanse",
			fFeil.length
				? fFeil.join(" | ")
				: "User-Agent/Allow/Disallow/Host/Sitemap uendret; # agent.json- og llms.txt-referanser til stede",
		);
		if (fFeil.length) krav.f = false;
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
		`\n[verify-WEB-T47] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T47] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
