#!/usr/bin/env node
/**
 * verify-WEB-T40.js — selv-verifisering for WEB-T40 (allergener synlige FØR
 * kjøp for alle varer; juridisk funn #19).
 *
 * Rettsgrunnlag (matinformasjonsforskriften FOR-2014-11-28-1497, jf.
 * forordning (EU) nr. 1169/2011 — kildeverifisert mot Lovdata-speil,
 * canonical sha256:fa4ef66dada4fba86927dc6fcebe7ccfec576e555a64555cb5da66
 * 41b2e4eeb8): art. 9 nr. 1 c (vedlegg II-allergener obligatorisk), art. 14
 * nr. 1 a jf. nr. 2 (fjernsalg: «skal foreligge før kjøpet avsluttes», også
 * ikke-ferdigpakket via art. 44), art. 44 nr. 1 a (ikke-ferdigpakket:
 * bokstav c-opplysningen obligatorisk), art. 21 nr. 1 (uten ingrediensliste:
 * ordet «inneholder» + vedlegg II-betegnelse).
 *
 * §5-håndteringsregel (core/validering.ts): tom allergener-array = IKKE
 * OPPGITT → ærlig «ikke oppgitt»-tekst, ALDRI implisitt allergenfri;
 * bekreftet fravær = eksplisitt sentinel «ingen»; nye publiseringer
 * håndheves med validerAllergener (portal-ruta avviser uten stilling).
 *
 * Alt måles på RÅ curl-HTML (uten JS-kjøring) mot lokal stack, og ALLE
 * fasiter kommer fra Postgres-rader + core-funksjonene kjørt fra TS-kilden
 * (T06-mønsteret — logikken dupliseres aldri her). Ingen gjettede tekster.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s) STATISK  core/validering eksporterer validerAllergener/allergen-
 *      Visning/ALLERGEN_INGEN/ALLERGENER_VEDLEGG_II; vare-siden bruker
 *      allergenVisning og rendrer data-allergener-blokken FØR
 *      VippsExpress/LeggIKurv i kilden; portal-produktruta håndhever
 *      validerAllergener (avviser !ok); portal-skjemaet har obligatorisk
 *      allergen_status-stilling; core/merking bruker allergenVisning og
 *      har ingen «Ingen kjente»-fallback.
 *  (v) VALIDERINGSREGEL (runtime-core, §4.2 «håndheves ved opprettelse»):
 *      validerAllergener([]) avvises (ikke_oppgitt); liste → ok inneholder;
 *      ["ingen"] → ok ingen_bekreftet; ["ingen","melk"] → avvist tvetydig;
 *      allergenVisning gir tre ærlige tilstander (reelle allergener vinner
 *      over sentinel); vedlegg II-vokabularet har 14 stoffer.
 *  (a) MED ALLERGENER  testprodukt med reelle vedlegg II-verdier (melk, egg,
 *      gluten) i Postgres → curl-HTML viser «Inneholder: …» i data-
 *      allergener-blokken FØR kjøpsknapp-markøren (posisjon i HTML-strengen).
 *  (b) UTEN DATA  testprodukt med tom array → «ikke oppgitt»-tilstanden
 *      synlig i curl-HTML FØR kjøp — aldri taus (den rendrede teksten vises).
 *  (c) SENTINEL  testprodukt med ['ingen'] → «ingen merkepliktige
 *      allergener (bekreftet av produsent)»-visningen FØR kjøp.
 *  (d) DB==HTML  allergen-settet i HTML == Postgres-raden for testproduktene
 *      (eksakt liste for (a); tilstand+tekst for (b)/(c)).
 *  (h) HELDEKNING  ALLE anon-synlige varesider (hele katalogen + test) har
 *      data-allergener-blokk FØR kjøpsmarkøren, og teksten == core-fasit av
 *      produktets DB-rad — ingen vare er taus om allergener.
 *  (r) OPPRYDDING  VERIFY-T40-rader slettet; produkt/parti/produsent tilbake
 *      til baseline (seed: 130 produkter).
 *
 * DB-tilkobling: kun env LOKAL_DB_URL (ev. gitignored .env.local) — aldri i
 * kildekode, logges aldri. Anon-nøkkel runtime fra `supabase status`.
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T40.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT —
 *  serveren må peke på samme lokale DB.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web", "src");
const TESTMERKE = "VERIFY-T40-";

const krav = {
	s: true,
	v: true,
	a: true,
	b: true,
	c: true,
	d: true,
	h: true,
	r: true,
};
function logg(bokstav, ok, navn, detalj) {
	if (!ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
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
		"[verify-WEB-T40] Mangler LOKAL_DB_URL (env eller .env.local). " +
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
// curl — rå HTTP uten JS-kjøring (T05/T27-mønster).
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
			"\n__HTTP_STATUS__:%{http_code}",
			url,
		],
		{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
	);
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0 && m && m[1] === "200",
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
		feil: r.stderr || "",
	};
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4990) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

function hentSupabaseStatus() {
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

/** Fjern kommentarer fra TS/TSX før grep (T23/T27-mønster). */
function utenKommentarer(kode) {
	return kode
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "")
		.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");
}

// ------------------------------------------------------------------
// HTML-hjelpere: allergen-blokken og kjøpsmarkøren i RÅ HTML.
// ------------------------------------------------------------------

/** Første data-allergener-blokk: posisjon, tilstand og synlig tekst. */
function lesAllergenBlokk(html) {
	const attr = html.match(/data-allergener="([^"]+)"/);
	if (!attr) return null;
	const start = attr.index;
	// Blokkens synlige tekst: fra attributt-elementet til blokken lukkes.
	const etter = html.slice(start, start + 2000);
	const tekstM = etter.match(
		/Allergener:\s*<\/span><span[^>]*>([\s\S]*?)<\/span>/,
	);
	return {
		posisjon: start,
		tilstand: attr[1],
		tekst: tekstM
			? tekstM[1]
					.replace(/<[^>]+>/g, "")
					.replace(/&amp;/g, "&")
					.replace(/&#x27;/g, "'")
					.replace(/<!--[\s\S]*?-->/g, "")
					.trim()
			: null,
	};
}

/**
 * Kjøpsmarkør = første forekomst av en kjøpshandling i HTML-strengen
 * (VippsExpress «Hurtigkjøp med», LeggIKurv «Legg i kurv», eller utsolgt-
 * knappens «Utsolgt»). Allergener skal stå FØR denne (art. 14 nr. 1 a).
 */
function kjopsMarkorPosisjon(html) {
	const kandidater = ["Hurtigkjøp med", "Legg i kurv", ">Utsolgt<"];
	const treff = kandidater
		.map((k) => ({ k, i: html.indexOf(k) }))
		.filter((t) => t.i !== -1);
	if (treff.length === 0) return null;
	treff.sort((x, y) => x.i - y.i);
	return treff[0];
}

// ------------------------------------------------------------------
// (s) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];

	const valideringSti = path.join(ROT, "packages", "core", "validering.ts");
	if (!fs.existsSync(valideringSti)) {
		feil.push("packages/core/validering.ts mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(valideringSti, "utf8"));
		for (const navn of [
			"export function validerAllergener",
			"export function allergenVisning",
			"export const ALLERGEN_INGEN",
			"export const ALLERGENER_VEDLEGG_II",
		]) {
			if (!kode.includes(navn)) feil.push(`validering.ts: mangler «${navn}»`);
		}
	}

	const sideSti = path.join(WEB, "app", "vare", "[parti_id]", "page.tsx");
	if (!fs.existsSync(sideSti)) {
		feil.push("vare/[parti_id]/page.tsx mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(sideSti, "utf8"));
		if (!/allergenVisning/.test(kode))
			feil.push("vare-siden bruker ikke core allergenVisning");
		const blokk = kode.indexOf("data-allergener");
		const vipps = kode.indexOf("<VippsExpress");
		const kurv = kode.indexOf("<LeggIKurv");
		if (blokk === -1) feil.push("vare-siden mangler data-allergener-blokken");
		if (vipps === -1 || kurv === -1)
			feil.push("vare-siden mangler kjøpshandlingene (VippsExpress/LeggIKurv)");
		if (blokk !== -1 && vipps !== -1 && blokk > vipps)
			feil.push("kilden: allergen-blokken står ETTER VippsExpress");
		if (blokk !== -1 && kurv !== -1 && blokk > kurv)
			feil.push("kilden: allergen-blokken står ETTER LeggIKurv");
	}

	const ruteSti = path.join(
		WEB,
		"app",
		"portal",
		"parti",
		"ny",
		"produkt",
		"route.ts",
	);
	if (!fs.existsSync(ruteSti)) {
		feil.push("portal/parti/ny/produkt/route.ts mangler (publiseringsvei)");
	} else {
		const kode = utenKommentarer(fs.readFileSync(ruteSti, "utf8"));
		if (!/validerAllergener\(/.test(kode))
			feil.push("produkt-ruta håndhever ikke core validerAllergener");
		if (!/allergenResultat\.ok/.test(kode) || !/p_allergener/.test(kode))
			feil.push("produkt-ruta avviser ikke manglende allergen-stilling");
	}

	const skjemaSti = path.join(WEB, "app", "portal", "parti", "ny", "page.tsx");
	if (!fs.existsSync(skjemaSti)) {
		feil.push("portal/parti/ny/page.tsx mangler (publiseringsskjema)");
	} else {
		const kode = utenKommentarer(fs.readFileSync(skjemaSti, "utf8"));
		if (!/name="allergen_status"/.test(kode))
			feil.push("skjemaet mangler allergen_status-stillingen");
		if (!/name="allergener"/.test(kode))
			feil.push("skjemaet mangler allergener-feltet");
	}

	const merkingSti = path.join(ROT, "packages", "core", "merking.ts");
	if (!fs.existsSync(merkingSti)) {
		feil.push("packages/core/merking.ts mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(merkingSti, "utf8"));
		if (!/allergenVisning\(/.test(kode))
			feil.push("core/merking bruker ikke allergenVisning for allergen-feltet");
		if (/Ingen kjente/.test(kode))
			feil.push(
				"core/merking har fortsatt implisitt-allergenfri «Ingen kjente»",
			);
	}

	logg(
		"s",
		feil.length === 0,
		"core-eksporter + vare-side (blokk før kjøp i kilden) + portal-håndhevelse + merking uten «Ingen kjente»",
		feil.length === 0 ? "alle statiske krav OK" : feil.join(" | "),
	);
}

// ------------------------------------------------------------------
// (v) RUNTIME-CORE: kjør validerAllergener/allergenVisning fra TS-kilden
// (Node type-stripping; resolver-hook for extensionless imports — T06).
// Fasit-visninger for ALLE distinkte DB-arrays hentes fra SAMME kjøring,
// så HTML-fasiten i (a)–(h) alltid er core selv — aldri en replika her.
// ------------------------------------------------------------------
function kjørCoreAllergener(distinkteArrays) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t40-"));
	const hook = path.join(dir, "hook.mjs");
	const boot = path.join(dir, "boot.mjs");
	fs.writeFileSync(
		hook,
		`export async function resolve(specifier, context, nextResolve) {
  try { return await nextResolve(specifier, context); }
  catch (feil) {
    if (/^\\.{1,2}\\//.test(specifier) && !/\\.[cm]?[jt]sx?$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    throw feil;
  }
}
`,
	);
	fs.writeFileSync(
		boot,
		`import { register } from "node:module";
register(new URL("./hook.mjs", import.meta.url));
`,
	);
	const valideringSti = path
		.join(ROT, "packages", "core", "validering.ts")
		.replace(/\\/g, "/");
	const harness = `
import {
  ALLERGEN_INGEN,
  ALLERGENER_VEDLEGG_II,
  allergenVisning,
  validerAllergener,
} from ${JSON.stringify(valideringSti)};
const distinkt = JSON.parse(process.env.T40_DISTINKT || "[]");
const ut = {
  sentinel: ALLERGEN_INGEN,
  vedleggII: [...ALLERGENER_VEDLEGG_II],
  valider: {
    tom: validerAllergener([]),
    whitespace: validerAllergener(["   "]),
    medListe: validerAllergener(["melk", "gluten"]),
    bekreftetIngen: validerAllergener([ALLERGEN_INGEN]),
    tvetydig: validerAllergener([ALLERGEN_INGEN, "melk"]),
  },
  visning: {
    medListe: allergenVisning(["melk", "egg", "gluten"]),
    tom: allergenVisning([]),
    sentinel: allergenVisning([ALLERGEN_INGEN]),
    blandet: allergenVisning([ALLERGEN_INGEN, "melk"]),
  },
  distinkt: distinkt.map((a) => allergenVisning(a)),
};
console.log("__T40__" + JSON.stringify(ut));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{
			cwd: ROT,
			encoding: "utf8",
			timeout: 120 * 1000,
			env: {
				...process.env,
				T40_DISTINKT: JSON.stringify(distinkteArrays),
			},
		},
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__T40__(\{[\s\S]*\})/);
	if (!m) {
		return {
			feil: `core-allergenregler kjørte ikke: ${(r.stderr || r.stdout || "").slice(-800)}`,
		};
	}
	return { data: JSON.parse(m[1]) };
}

function sjekkValideringsregel(core) {
	const feil = [];
	const v = core.valider;
	const vis = core.visning;

	if (core.vedleggII.length !== 14)
		feil.push(
			`ALLERGENER_VEDLEGG_II har ${core.vedleggII.length} stoffer != 14 (vedlegg II)`,
		);

	if (!(v.tom.ok === false && v.tom.grunn === "allergener_ikke_oppgitt"))
		feil.push(
			`validerAllergener([]) → ${JSON.stringify(v.tom)} (skal avvises som ikke_oppgitt)`,
		);
	if (
		!(
			v.whitespace.ok === false &&
			v.whitespace.grunn === "allergener_ikke_oppgitt"
		)
	)
		feil.push(
			`validerAllergener(["   "]) → ${JSON.stringify(v.whitespace)} (whitespace skal avvises)`,
		);
	if (
		!(
			v.medListe.ok === true &&
			v.medListe.status === "inneholder" &&
			JSON.stringify(v.medListe.allergener) ===
				JSON.stringify(["melk", "gluten"])
		)
	)
		feil.push(
			`validerAllergener(["melk","gluten"]) → ${JSON.stringify(v.medListe)}`,
		);
	if (
		!(
			v.bekreftetIngen.ok === true &&
			v.bekreftetIngen.status === "ingen_bekreftet"
		)
	)
		feil.push(
			`validerAllergener(["${core.sentinel}"]) → ${JSON.stringify(v.bekreftetIngen)}`,
		);
	if (!(v.tvetydig.ok === false && v.tvetydig.grunn === "allergener_tvetydig"))
		feil.push(
			`validerAllergener(["${core.sentinel}","melk"]) → ${JSON.stringify(v.tvetydig)} (selvmotsigelse skal avvises)`,
		);

	if (
		!(
			vis.tom.tilstand === "ikke_oppgitt" &&
			typeof vis.tom.tekst === "string" &&
			vis.tom.tekst.length > 0
		)
	)
		feil.push(
			`allergenVisning([]) → ${JSON.stringify(vis.tom)} (skal være ærlig «ikke oppgitt»-tekst, aldri tom/taus)`,
		);
	if (/ingen kjente/i.test(vis.tom.tekst || ""))
		feil.push(
			"allergenVisning([]) bruker implisitt-allergenfri «Ingen kjente»",
		);
	if (vis.sentinel.tilstand !== "ingen_bekreftet")
		feil.push(
			`allergenVisning(["${core.sentinel}"]) → ${JSON.stringify(vis.sentinel)}`,
		);
	if (
		!(
			vis.medListe.tilstand === "inneholder" &&
			/inneholder/i.test(vis.medListe.tekst)
		)
	)
		feil.push(
			`allergenVisning(liste) → ${JSON.stringify(vis.medListe)} (art. 21: «inneholder» + betegnelse)`,
		);
	if (vis.blandet.tilstand !== "inneholder")
		feil.push(
			`allergenVisning(["${core.sentinel}","melk"]) → ${JSON.stringify(vis.blandet)} (reelle allergener skal vinne over sentinelen)`,
		);

	logg(
		"v",
		feil.length === 0,
		"core-håndhevelse bevist: tom→avvist(ikke_oppgitt); liste→inneholder; sentinel→ingen_bekreftet; blandet→avvist(tvetydig); visning aldri taus",
		feil.length === 0
			? `[]→${JSON.stringify(v.tom)}; ["melk","gluten"]→ok/${v.medListe.status}; ["${core.sentinel}"]→ok/${v.bekreftetIngen.status}; ["${core.sentinel}","melk"]→${JSON.stringify({ ok: v.tvetydig.ok, grunn: v.tvetydig.grunn })}; visning([])=«${vis.tom.tekst}»`
			: feil.join(" | "),
	);
}

// ------------------------------------------------------------------
// hovedløp
// ------------------------------------------------------------------
async function hoved() {
	const DB_URL = lesDbUrl();
	sjekkStatisk();

	const { Client } = require("pg");
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();

	const radtall = async () => {
		const r = await klient.query(
			`select (select count(*)::int from public.parti)     as parti,
			        (select count(*)::int from public.produkt)   as produkt,
			        (select count(*)::int from public.produsent) as produsent`,
		);
		return r.rows[0];
	};

	// Pre-rydding (T22/T27-mønster): rester fra krasjede kjøringer fjernes FØR
	// baseline, så baseline = ren seed-tilstand.
	const ryddTestdata = async () => {
		await klient.query(
			`delete from public.parti where sporings_id like $1
			    or produkt_id in (select id from public.produkt where navn like $1)`,
			[`${TESTMERKE}%`],
		);
		await klient.query("delete from public.produkt where navn like $1", [
			`${TESTMERKE}%`,
		]);
		await klient.query("delete from public.produsent where navn like $1", [
			`${TESTMERKE}%`,
		]);
	};
	await ryddTestdata();
	const baseline = await radtall();
	if (baseline.produkt !== 130) {
		console.error(
			`[verify-WEB-T40] baseline produkt=${baseline.produkt} != 130 (seed) — kjør \`pnpm exec supabase db reset\` først.`,
		);
		await klient.end();
		process.exit(1);
	}

	let webProsess = null;
	try {
		// ----------------------------------------------------------
		// Testdata: egen produsent + tre produkter som dekker §5-tilstandene,
		// alle med pakket kjøpbart parti (anon-RLS-synlige).
		// ----------------------------------------------------------
		const brukerId = (
			await klient.query(
				"select id from public.bruker order by opprettet limit 1",
			)
		).rows[0]?.id;
		if (!brukerId) throw new Error("ingen bruker-rad i DB (er seeden kjørt?)");
		const produsent = (
			await klient.query(
				`insert into public.produsent (bruker_id, navn, sted, status, historie, bilde_url)
				 values ($1, $2, $3, 'aktiv', '', '') returning id`,
				[brukerId, `${TESTMERKE}Allergengården`, `${TESTMERKE}Sted`],
			)
		).rows[0];

		// Reelle vedlegg II-verdier (forordningens pkt. 7, 3 og 1).
		const MED_ALLERGENER = ["melk", "egg", "gluten"];
		const testprodukter = [
			{
				nokkel: "A",
				navn: `${TESTMERKE}vare-med-allergener`,
				allergener: MED_ALLERGENER,
			},
			{ nokkel: "B", navn: `${TESTMERKE}vare-uten-data`, allergener: [] },
			{
				nokkel: "C",
				navn: `${TESTMERKE}vare-bekreftet-fri`,
				allergener: ["ingen"],
			},
		];
		const parti = {};
		for (const t of testprodukter) {
			const produkt = (
				await klient.query(
					`insert into public.produkt (produsent_id, navn, kategori, enhet, allergener)
					 values ($1, $2, 'kjott', 'stk', $3) returning id, allergener`,
					[produsent.id, t.navn, t.allergener],
				)
			).rows[0];
			t.produktId = produkt.id;
			t.dbAllergener = produkt.allergener;
			parti[t.nokkel] = (
				await klient.query(
					`insert into public.parti
					   (produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord,
					    sporings_id, status, pris_grunnlag, hentested)
					 values ($1, '1_kurant', 5, 'produsent', $2, 'pakket', 10, $3)
					 returning id`,
					[
						produkt.id,
						`${TESTMERKE}${t.nokkel}-${Date.now()}`,
						`${TESTMERKE}Hentested`,
					],
				)
			).rows[0].id;
		}
		console.log(
			`[setup] ${TESTMERKE}Allergengården med 3 pakkede partier: A=${JSON.stringify(MED_ALLERGENER)}, B=[] (ikke oppgitt), C=["ingen"] (sentinel)`,
		);

		// ----------------------------------------------------------
		// Anon-katalog (samme RLS som siden): alle synlige partier + deres
		// produkts allergener — fasitgrunnlag for (h).
		// ----------------------------------------------------------
		const status = hentSupabaseStatus();
		const apiUrl = status && status.API_URL;
		const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
		if (!apiUrl || !anonNøkkel || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
			throw new Error(
				"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm exec supabase start`)",
			);
		}
		const { createClient } = require("@supabase/supabase-js");
		const sb = createClient(apiUrl, anonNøkkel, {
			auth: {
				persistSession: false,
				autoRefreshToken: false,
				detectSessionInUrl: false,
			},
		});
		const [produktRes, partiRes] = await Promise.all([
			sb.from("produkt").select("id, navn, allergener"),
			sb.from("parti").select("id, produkt_id").eq("status", "pakket"),
		]);
		if (produktRes.error)
			throw new Error(`produkt: ${produktRes.error.message}`);
		if (partiRes.error) throw new Error(`parti: ${partiRes.error.message}`);
		const produktPerId = new Map(produktRes.data.map((p) => [p.id, p]));
		const varesider = partiRes.data
			.filter((p) => produktPerId.has(p.produkt_id))
			.map((p) => ({
				partiId: p.id,
				produkt: produktPerId.get(p.produkt_id),
			}));
		for (const n of ["A", "B", "C"]) {
			if (!varesider.some((v) => v.partiId === parti[n]))
				throw new Error(
					`testparti ${n} er ikke anon-RLS-synlig — kan ikke måle visningen`,
				);
		}

		// Core-fasit for ALLE distinkte allergen-arrays i katalogen (én
		// runtime-kjøring; (v) bevises fra samme kjøring).
		const distinkteNokler = [];
		const distinkteArrays = [];
		for (const v of varesider) {
			const nokkel = JSON.stringify(v.produkt.allergener || []);
			if (!distinkteNokler.includes(nokkel)) {
				distinkteNokler.push(nokkel);
				distinkteArrays.push(v.produkt.allergener || []);
			}
		}
		const coreRes = kjørCoreAllergener(distinkteArrays);
		if (coreRes.feil) {
			logg(
				"v",
				false,
				"core-allergenregler kjørbare fra TS-kilden",
				coreRes.feil,
			);
			throw new Error("uten core-fasit kan ingen runtime-krav måles");
		}
		const core = coreRes.data;
		sjekkValideringsregel(core);
		const fasitPerNokkel = new Map(
			distinkteNokler.map((n, i) => [n, core.distinkt[i]]),
		);
		const fasitFor = (allergener) =>
			fasitPerNokkel.get(JSON.stringify(allergener || []));

		// ----------------------------------------------------------
		// Server: VERIFY_WEB_URL eller build+start (T05/T27-mønster).
		// ----------------------------------------------------------
		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0)
				throw new Error(`next build feilet:\n${bygg.ut.slice(-2500)}`);
			const port = await ledigPort(4440);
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
			const frist = Date.now() + 120 * 1000;
			let oppe = false;
			while (Date.now() < frist) {
				const r = curl(`${basisUrl}/butikk`);
				if (r.ok) {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) throw new Error("next start: serveren svarte ikke innen 120s");
		}

		// ----------------------------------------------------------
		// (a)/(b)/(c)/(d): de tre §5-tilstandene målt i RÅ curl-HTML.
		// ----------------------------------------------------------
		const målt = {};
		for (const t of testprodukter) {
			const res = curl(`${basisUrl}/vare/${parti[t.nokkel]}`);
			if (!res.ok) {
				målt[t.nokkel] = {
					feil: `/vare/${parti[t.nokkel]} → status=${res.status}`,
				};
				continue;
			}
			målt[t.nokkel] = {
				blokk: lesAllergenBlokk(res.body),
				kjop: kjopsMarkorPosisjon(res.body),
			};
		}

		// (a) MED allergener: «Inneholder: …» FØR kjøpsmarkøren.
		{
			const aFeil = [];
			const m = målt.A;
			const fasit = fasitFor(MED_ALLERGENER);
			if (m.feil) aFeil.push(m.feil);
			else {
				if (!m.blokk) aFeil.push("data-allergener-blokken mangler i HTML");
				else {
					if (m.blokk.tilstand !== "inneholder")
						aFeil.push(`tilstand=${m.blokk.tilstand} != inneholder`);
					if (m.blokk.tekst !== fasit.tekst)
						aFeil.push(
							`HTML-tekst «${m.blokk.tekst}» != core-fasit «${fasit.tekst}»`,
						);
				}
				if (!m.kjop)
					aFeil.push(
						"fant ingen kjøpsmarkør i HTML (Vipps/Legg i kurv/Utsolgt)",
					);
				if (m.blokk && m.kjop && !(m.blokk.posisjon < m.kjop.i))
					aFeil.push(
						`allergen-blokken (pos ${m.blokk.posisjon}) står ETTER kjøpsmarkøren «${m.kjop.k}» (pos ${m.kjop.i})`,
					);
			}
			logg(
				"a",
				aFeil.length === 0,
				"vare MED vedlegg II-allergener: «Inneholder: …» i rå HTML FØR kjøpsknappen",
				aFeil.length === 0
					? `«${målt.A.blokk.tekst}» på pos ${målt.A.blokk.posisjon} < kjøpsmarkør «${målt.A.kjop.k}» pos ${målt.A.kjop.i}`
					: aFeil.join(" | "),
			);
		}

		// (b) UTEN data: ærlig «ikke oppgitt» — aldri taus, aldri allergenfri.
		{
			const bFeil = [];
			const m = målt.B;
			const fasit = fasitFor([]);
			if (m.feil) bFeil.push(m.feil);
			else {
				if (!m.blokk)
					bFeil.push(
						"vare uten allergen-data er TAUS (ingen data-allergener-blokk)",
					);
				else {
					if (m.blokk.tilstand !== "ikke_oppgitt")
						bFeil.push(`tilstand=${m.blokk.tilstand} != ikke_oppgitt`);
					if (m.blokk.tekst !== fasit.tekst)
						bFeil.push(
							`HTML-tekst «${m.blokk.tekst}» != core-fasit «${fasit.tekst}»`,
						);
					if (/ingen kjente/i.test(m.blokk.tekst || ""))
						bFeil.push("viser implisitt-allergenfri «Ingen kjente»");
				}
				if (m.blokk && m.kjop && !(m.blokk.posisjon < m.kjop.i))
					bFeil.push("«ikke oppgitt»-blokken står ETTER kjøpsmarkøren");
			}
			logg(
				"b",
				bFeil.length === 0,
				"vare UTEN allergen-data: «ikke oppgitt»-håndtering synlig FØR kjøp — aldri skjult",
				bFeil.length === 0
					? `rendrer faktisk: «${målt.B.blokk.tekst}» (tilstand=${målt.B.blokk.tilstand}, pos ${målt.B.blokk.posisjon} < kjøp pos ${målt.B.kjop.i})`
					: bFeil.join(" | "),
			);
		}

		// (c) SENTINEL: bekreftet allergenfri-visning.
		{
			const cFeil = [];
			const m = målt.C;
			const fasit = fasitFor(["ingen"]);
			if (m.feil) cFeil.push(m.feil);
			else {
				if (!m.blokk) cFeil.push("data-allergener-blokken mangler i HTML");
				else {
					if (m.blokk.tilstand !== "ingen_bekreftet")
						cFeil.push(`tilstand=${m.blokk.tilstand} != ingen_bekreftet`);
					if (m.blokk.tekst !== fasit.tekst)
						cFeil.push(
							`HTML-tekst «${m.blokk.tekst}» != core-fasit «${fasit.tekst}»`,
						);
				}
				if (m.blokk && m.kjop && !(m.blokk.posisjon < m.kjop.i))
					cFeil.push("sentinel-blokken står ETTER kjøpsmarkøren");
			}
			logg(
				"c",
				cFeil.length === 0,
				"vare med ALLERGEN_INGEN-sentinel: «bekreftet av produsent»-visning FØR kjøp",
				cFeil.length === 0
					? `«${målt.C.blokk.tekst}» (tilstand=${målt.C.blokk.tilstand})`
					: cFeil.join(" | "),
			);
		}

		// (d) DB==HTML for testproduktene: settet i HTML == Postgres-raden.
		{
			const dFeil = [];
			// A: eksakt liste — parse «Inneholder: x, y, z» og sammenlign mot
			// DB-raden lest TILBAKE fra Postgres (ikke insert-parameteren).
			const dbA = (
				await klient.query(
					"select allergener from public.produkt where id=$1",
					[testprodukter[0].produktId],
				)
			).rows[0].allergener;
			const htmlListe =
				målt.A.blokk && målt.A.blokk.tekst
					? (målt.A.blokk.tekst.match(/^Inneholder:\s*(.+)$/) || [, ""])[1]
							.split(",")
							.map((s) => s.trim())
							.filter(Boolean)
					: [];
			if (JSON.stringify(htmlListe) !== JSON.stringify(dbA))
				dFeil.push(
					`HTML-settet ${JSON.stringify(htmlListe)} != DB-raden ${JSON.stringify(dbA)}`,
				);
			// B/C: DB-tilstanden (tom / sentinel) lest tilbake → samme tilstand i HTML.
			const dbB = (
				await klient.query(
					"select allergener from public.produkt where id=$1",
					[testprodukter[1].produktId],
				)
			).rows[0].allergener;
			const dbC = (
				await klient.query(
					"select allergener from public.produkt where id=$1",
					[testprodukter[2].produktId],
				)
			).rows[0].allergener;
			if (
				!(
					dbB.length === 0 &&
					målt.B.blokk &&
					målt.B.blokk.tilstand === "ikke_oppgitt"
				)
			)
				dFeil.push(
					`B: DB=${JSON.stringify(dbB)} men HTML-tilstand=${målt.B.blokk && målt.B.blokk.tilstand}`,
				);
			if (
				!(
					JSON.stringify(dbC) === JSON.stringify(["ingen"]) &&
					målt.C.blokk &&
					målt.C.blokk.tilstand === "ingen_bekreftet"
				)
			)
				dFeil.push(
					`C: DB=${JSON.stringify(dbC)} men HTML-tilstand=${målt.C.blokk && målt.C.blokk.tilstand}`,
				);
			logg(
				"d",
				dFeil.length === 0,
				"DB-sett == HTML-sett for testproduktene",
				dFeil.length === 0
					? `A: DB ${JSON.stringify(dbA)} == HTML ${JSON.stringify(htmlListe)}; B: tom→ikke_oppgitt; C: ["ingen"]→ingen_bekreftet`
					: dFeil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (h) HELDEKNING: hver anon-synlig vareside viser allergen-blokken FØR
		// kjøpsmarkøren med core-fasit-tekst av produktets DB-rad.
		// ----------------------------------------------------------
		{
			const hFeil = [];
			let kontrollert = 0;
			const tilstander = { inneholder: 0, ingen_bekreftet: 0, ikke_oppgitt: 0 };
			for (const v of varesider) {
				const res = curl(`${basisUrl}/vare/${v.partiId}`);
				if (!res.ok) {
					hFeil.push(
						`/vare/${v.partiId} («${v.produkt.navn}») → status=${res.status}`,
					);
					continue;
				}
				const blokk = lesAllergenBlokk(res.body);
				const kjop = kjopsMarkorPosisjon(res.body);
				const fasit = fasitFor(v.produkt.allergener);
				if (!blokk) {
					hFeil.push(`«${v.produkt.navn}»: TAUS om allergener (ingen blokk)`);
					continue;
				}
				if (!fasit) {
					hFeil.push(`«${v.produkt.navn}»: mangler core-fasit (intern feil)`);
					continue;
				}
				if (blokk.tilstand !== fasit.tilstand) {
					hFeil.push(
						`«${v.produkt.navn}»: tilstand=${blokk.tilstand} != core-fasit=${fasit.tilstand} (DB ${JSON.stringify(v.produkt.allergener)})`,
					);
					continue;
				}
				if (blokk.tekst !== fasit.tekst) {
					hFeil.push(
						`«${v.produkt.navn}»: tekst «${blokk.tekst}» != core-fasit «${fasit.tekst}»`,
					);
					continue;
				}
				if (!kjop) {
					hFeil.push(`«${v.produkt.navn}»: ingen kjøpsmarkør i HTML`);
					continue;
				}
				if (!(blokk.posisjon < kjop.i)) {
					hFeil.push(
						`«${v.produkt.navn}»: allergen-blokk (pos ${blokk.posisjon}) ETTER kjøpsmarkør (pos ${kjop.i})`,
					);
					continue;
				}
				tilstander[blokk.tilstand]++;
				kontrollert++;
			}
			logg(
				"h",
				hFeil.length === 0 && kontrollert === varesider.length,
				"ALLE anon-synlige varesider viser allergener FØR kjøp == core-fasit av DB-raden",
				hFeil.length === 0
					? `${kontrollert}/${varesider.length} varesider OK (inneholder=${tilstander.inneholder}, ingen_bekreftet=${tilstander.ingen_bekreftet}, ikke_oppgitt=${tilstander.ikke_oppgitt}) — ingen taus`
					: `${kontrollert}/${varesider.length} OK | ` +
							hFeil.slice(0, 6).join(" | "),
			);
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
		// (r) opprydding: VERIFY-T40-rader slettes; radtall == baseline (130).
		try {
			await ryddTestdata();
			const etter = await radtall();
			const lik =
				etter.parti === baseline.parti &&
				etter.produkt === baseline.produkt &&
				etter.produsent === baseline.produsent;
			logg(
				"r",
				lik && etter.produkt === 130,
				"testdata slettet — produkt/parti/produsent tilbake til baseline (130 produkter)",
				`baseline=${JSON.stringify(baseline)} → etter=${JSON.stringify(etter)}`,
			);
		} catch (ryddefeil) {
			logg("r", false, "opprydding feilet", String(ryddefeil));
		}
		await klient.end();
	}
}

(async () => {
	let uventet = null;
	try {
		await hoved();
	} catch (feil) {
		uventet = feil;
	}
	if (uventet) {
		console.error("verify-WEB-T40: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T40 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
