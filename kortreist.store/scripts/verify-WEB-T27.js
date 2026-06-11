#!/usr/bin/env node
/**
 * verify-WEB-T27.js — selv-verifisering for WEB-T27 (katalog: nedslagsfelt-
 * filter + sortering avstand/sted/produsent/pris + avstand per kort;
 * funcspec §3.2/§4.1/§4.1b, byggespec §10-invariant).
 *
 * Alt måles på RÅ curl-HTML (uten JS-kjøring) mot lokal stack (byggespec
 * §11). Fasit-avstander regnes i scriptet med SAMME core-funksjon
 * (geo/avstand.ts, transpilert — aldri duplisert formel) på DB-koordinater;
 * fasit-priser er DB pris_grunnlag × 1,15 (T05-kjeden). Ingen gjettede tall.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s) STATISK  butikk/page.tsx leser kr_region server-side (lesRegionValg +
 *      cookies()) og avgrenser via CORE produsenterIFelt/senterpunktFor/
 *      avstandKm (@kortreist/core/geo) — ingen egen felt-/avstandslogikk i
 *      flaten; SorteringsVelger.tsx er ren lenke-SSR (ingen "use client",
 *      butikkLenke, min-h-11); PartiKort har valgfri avstand-prop
 *      (bakoverkompatibel for /sok).
 *  (a) RUNTIME  UTEN cookie: /butikk viser HELE anon-RLS-katalogen
 *      (T05-oppførselen bevart — ItemList == DB-helsettet INKLUDERT
 *      VERIFY-T27-testpartiet utenfor feltet, som beviser at testdata er
 *      synlig i katalogen i det hele tatt), CTA «Velg sted» → /velg-sted i
 *      HTML-en, og INGEN «km fra deg».
 *  (b) RUNTIME  MED felt=Larvik (kr_region-cookie): ItemList-settet ==
 *      anon-RLS-settet for produsenter med nedslagsfelt_id=Larvik (0016
 *      FK-settet); VERIFY-T27-produsenten (annet felt, geo utenfor) er
 *      FRAVÆRENDE i alle paginerte sider og i JSON-LD.
 *  (c) RUNTIME  default-sortering (ingen ?sort) = avstand: hvert kort over
 *      ALLE sider har km-tall; km-sekvensen er ikke-synkende; hvert korts
 *      km-tekst == fasit (avstandKm(feltsenter → parti.lokasjon_geo, ellers
 *      produsentens grovkornede view-geo), nb-NO 1 desimal); /vare-id-
 *      sekvensen == fasit-sorteringen.
 *  (d) RUNTIME  ?sort=produsent: id-sekvensen == fasit (produsentnavn nb →
 *      produktnavn nb → parti-id), og produsentnavn-sekvensen målt fra
 *      HTML-en danner SAMMENHENGENDE grupper i alfabetisk rekkefølge.
 *  (e) RUNTIME  ?sort=pris: id-sekvensen == DB-prisrekkefølgen
 *      (pris_grunnlag stigende); hvert korts hovedpris == DB pris_grunnlag
 *      × 1,15 (T05-formatreplika), og prisene er ikke-synkende.
 *  (f) RUNTIME  ?sort=sted: id-sekvensen == fasit (hentested/sted nb).
 *  (g) RUNTIME  ItemList JSON-LD med cookie schema-validerer (T05-validator)
 *      og består av NØYAKTIG feltets varer.
 *  (r) OPPRYDDING  VERIFY-T27-testdata (parti/produkt/produsent/felt)
 *      slettet; radtall i alle fire tabeller tilbake til baseline.
 *
 * Testdata («produsent utenfor felt», alle seed-produsenter er i Larvik):
 * scriptet oppretter selv VERIFY-T27-Testfelt + VERIFY-T27-produsent (FK →
 * testfeltet, lokasjon_geo nær Hamar — utenfor Larvik-radius 35 km) med
 * pakket parti, direkte i Postgres (T22/T26-mønster), og rydder i finally.
 *
 * DB-tilkobling: kun env LOKAL_DB_URL (ev. gitignored .env.local) — aldri i
 * kildekode, logges aldri. Anon-nøkkel runtime fra `supabase status`.
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T27.js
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
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "verify-web-t27-"));
const TESTMERKE = "VERIFY-T27-";

const krav = {
	s: true,
	a: true,
	b: true,
	c: true,
	d: true,
	e: true,
	f: true,
	g: true,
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
		"[verify-WEB-T27] Mangler LOKAL_DB_URL (env eller .env.local). " +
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
// curl — rå HTTP uten JS-kjøring (T05/T26-mønster), med valgfri cookie.
// ------------------------------------------------------------------
function curl(url, cookie) {
	const args = ["-s", "-S", "--max-time", "30"];
	if (cookie) args.push("-b", cookie);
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

/** Fjern kommentarer fra TS/TSX før grep (T23/T26-mønster). */
function utenKommentarer(kode) {
	return kode
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "")
		.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");
}

/**
 * avstandKm lastes fra packages/core/geo/avstand.ts (transpilert med repoets
 * typescript — T25/T26-mønster). Formelen dupliseres ALDRI her: core er
 * eneste kilde, så side og fasit ikke kan drifte hver sin vei.
 */
function lastAvstandKm() {
	const ts = require(path.join(ROT, "node_modules", "typescript"));
	const kilde = fs.readFileSync(
		path.join(ROT, "packages", "core", "geo", "avstand.ts"),
		"utf8",
	);
	const ut = ts.transpileModule(kilde, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2020,
		},
		fileName: "avstand.ts",
	}).outputText;
	const mål = path.join(TMP, "avstand.js");
	fs.writeFileSync(mål, ut);
	return require(mål).avstandKm;
}

// ------------------------------------------------------------------
// Format-repliker (samme Intl på samme Node/ICU som serveren — T05-mønster).
// ------------------------------------------------------------------
const MVA_VARE = 0.15;
const krFormat = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 0,
	maximumFractionDigits: 0,
});
const kmFormat = new Intl.NumberFormat("nb-NO", {
	minimumFractionDigits: 1,
	maximumFractionDigits: 1,
});
const prisInklMva = (grunnlag) => Math.round(Number(grunnlag) * (1 + MVA_VARE));
const hovedpris = (grunnlag, enhet) =>
	`${krFormat.format(prisInklMva(grunnlag))}/${enhet}`;

// ------------------------------------------------------------------
// HTML/JSON-LD-hjelpere (T05-mønster)
// ------------------------------------------------------------------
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

function finnRelNext(html) {
	const anker = html.match(/<a\b[^>]*\brel="next"[^>]*>/);
	if (!anker) return null;
	const href = anker[0].match(/href="([^"]+)"/);
	return href ? href[1].replace(/&amp;/g, "&") : null;
}

/** Varekort-blokker avgrenset til </article>, uten React-kommentarskiller. */
function lesVarekort(html) {
	return html
		.split("<article")
		.slice(1)
		.map((a) => a.split("</article>")[0].replace(/<!--[\s\S]*?-->/g, ""));
}

/** Følg rel=next fra første side; returner alle varekort + side-1-HTML. */
function hentAlleKort(basisUrl, sti, cookie) {
	const første = curl(`${basisUrl}${sti}`, cookie);
	if (!første.ok) {
		return { feil: `${sti} → status=${første.status}`, kort: [], html1: "" };
	}
	const kort = lesVarekort(første.body);
	let neste = finnRelNext(første.body);
	let sider = 1;
	while (neste && sider < 30) {
		sider++;
		const res = curl(new URL(neste, basisUrl).href, cookie);
		if (!res.ok) {
			return {
				feil: `paginering ${neste} → status=${res.status}`,
				kort,
				html1: første.body,
			};
		}
		kort.push(...lesVarekort(res.body));
		neste = finnRelNext(res.body);
	}
	return { feil: null, kort, html1: første.body, sider };
}

/** /vare/<id> fra ett kort (første lenke = kortets parti). */
function kortPartiId(kort) {
	const m = kort.match(/\/vare\/([0-9a-f-]{36})/);
	return m ? m[1] : null;
}

/** Lokal schema-validering av ItemList (T05-replika). */
function validerItemList(il) {
	const feil = [];
	if (!il) return ["fant ingen ItemList JSON-LD i dokumentet"];
	if (il.__parsefeil) return [`JSON-LD parser ikke: ${il.__parsefeil}`];
	if (il["@context"] !== "https://schema.org")
		feil.push(`@context=${il["@context"]} != https://schema.org`);
	if (il["@type"] !== "ItemList") feil.push(`@type=${il["@type"]} != ItemList`);
	if (typeof il.name !== "string" || !il.name.trim())
		feil.push("name mangler/tom");
	if (!Number.isInteger(il.numberOfItems))
		feil.push(`numberOfItems=${il.numberOfItems} er ikke heltall`);
	if (!Array.isArray(il.itemListElement)) {
		feil.push("itemListElement er ikke en liste");
		return feil;
	}
	if (il.numberOfItems !== il.itemListElement.length)
		feil.push(
			`numberOfItems=${il.numberOfItems} != antall elementer=${il.itemListElement.length}`,
		);
	il.itemListElement.forEach((el, i) => {
		if (el["@type"] !== "ListItem")
			feil.push(`element ${i}: @type=${el["@type"]} != ListItem`);
		if (el.position !== i + 1)
			feil.push(`element ${i}: position=${el.position} != ${i + 1}`);
		if (typeof el.url !== "string" || !/^https?:\/\/\S+$/.test(el.url))
			feil.push(`element ${i}: url mangler/ugyldig (${el.url})`);
		if (typeof el.name !== "string" || !el.name.trim())
			feil.push(`element ${i}: name mangler/tom`);
	});
	return feil;
}

// ------------------------------------------------------------------
// (s) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];

	const sideSti = path.join(WEB, "app", "butikk", "page.tsx");
	if (!fs.existsSync(sideSti)) {
		feil.push("butikk/page.tsx mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(sideSti, "utf8"));
		if (!/lesRegionValg/.test(kode) || !/await cookies\(\)/.test(kode))
			feil.push("page: leser ikke kr_region server-side");
		if (!/produsenterIFelt/.test(kode) || !/@kortreist\/core\/geo/.test(kode))
			feil.push("page: felt-avgrenser ikke via core produsenterIFelt");
		if (!/senterpunktFor/.test(kode) || !/avstandKm/.test(kode))
			feil.push("page: avstand regnes ikke med core senterpunktFor/avstandKm");
		if (/Math\.(sin|cos|asin|sqrt)/.test(kode))
			feil.push("page: egen avstandsformel i flaten (skal KUN bruke core)");
		if (!/SorteringsVelger/.test(kode))
			feil.push("page: rendrer ikke SorteringsVelger");
	}

	const velgerSti = path.join(WEB, "components", "SorteringsVelger.tsx");
	if (!fs.existsSync(velgerSti)) {
		feil.push("components/SorteringsVelger.tsx mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(velgerSti, "utf8"));
		if (/"use client"/.test(kode))
			feil.push("SorteringsVelger: klient-komponent (skal virke uten JS)");
		if (!/butikkLenke/.test(kode))
			feil.push("SorteringsVelger: bruker ikke butikkLenke (rene GET-lenker)");
		if (!/min-h-11/.test(kode))
			feil.push("SorteringsVelger: mangler min-h-11 (44px-target, kanon §7)");
		for (const s of ["avstand", "sted", "produsent", "pris"]) {
			if (!kode.includes(`"${s}"`))
				feil.push(`SorteringsVelger: mangler sort-verdien «${s}»`);
		}
	}

	const kortSti = path.join(WEB, "components", "PartiKort.tsx");
	if (!fs.existsSync(kortSti)) {
		feil.push("components/PartiKort.tsx mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(kortSti, "utf8"));
		if (!/avstandKm\?:/.test(kode))
			feil.push(
				"PartiKort: avstandKm-prop er ikke valgfri (bakoverkompatibilitet /sok)",
			);
		if (!/km fra deg/.test(kode))
			feil.push("PartiKort: mangler km-visning («km fra deg»)");
	}

	logg(
		"s",
		feil.length === 0,
		"page leser cookie + core-geo (ingen egen felt-/avstandslogikk); SorteringsVelger SSR-lenker; PartiKort valgfri avstand-prop",
		feil.length === 0 ? "alle statiske krav OK" : feil.join(" | "),
	);
}

// ------------------------------------------------------------------
// Anon-DB-katalog (RLS-paritet med siden — T05-mønster, utvidet med
// produsent_katalog-viewet slik siden selv leser produsent).
// ------------------------------------------------------------------
async function hentDbKatalog(apiUrl, anonNøkkel) {
	const { createClient } = require("@supabase/supabase-js");
	const sb = createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
	const [produktRes, partiRes] = await Promise.all([
		sb
			.from("produkt")
			.select(
				"id, navn, enhet, produsent:produsent_katalog (id, navn, sted, nedslagsfelt_id)",
			)
			.order("navn", { ascending: true }),
		sb
			.from("parti")
			.select("id, produkt_id, pris_grunnlag, hentested")
			.eq("status", "pakket"),
	]);
	if (produktRes.error) throw new Error(`produkt: ${produktRes.error.message}`);
	if (partiRes.error) throw new Error(`parti: ${partiRes.error.message}`);
	const produktPerId = new Map((produktRes.data || []).map((p) => [p.id, p]));
	// Beriket liste i sidens basisorden (produktnavn nb, parti-id).
	const beriket = [];
	for (const parti of partiRes.data || []) {
		const produkt = produktPerId.get(parti.produkt_id);
		if (!produkt || !produkt.produsent) continue;
		beriket.push({
			id: parti.id,
			pris_grunnlag: Number(parti.pris_grunnlag),
			hentested: parti.hentested || "",
			produktNavn: produkt.navn,
			enhet: produkt.enhet,
			produsentId: produkt.produsent.id,
			produsentNavn: produkt.produsent.navn,
			produsentSted: produkt.produsent.sted || "",
			nedslagsfeltId: produkt.produsent.nedslagsfelt_id || null,
		});
	}
	beriket.sort(
		(a, b) =>
			a.produktNavn.localeCompare(b.produktNavn, "nb") ||
			a.id.localeCompare(b.id),
	);
	return beriket;
}

// ------------------------------------------------------------------
// hovedløp
// ------------------------------------------------------------------
async function hoved() {
	const DB_URL = lesDbUrl();
	sjekkStatisk();

	const avstandKm = lastAvstandKm();
	const { Client } = require("pg");
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();

	const radtall = async () => {
		const r = await klient.query(
			`select (select count(*)::int from public.parti)        as parti,
			        (select count(*)::int from public.produkt)      as produkt,
			        (select count(*)::int from public.produsent)    as produsent,
			        (select count(*)::int from public.nedslagsfelt) as felt`,
		);
		return r.rows[0];
	};

	// Pre-rydding (T22-mønster): rester fra krasjede kjøringer fjernes FØR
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
		await klient.query("delete from public.nedslagsfelt where navn like $1", [
			`${TESTMERKE}%`,
		]);
	};
	await ryddTestdata();
	const baseline = await radtall();

	let webProsess = null;
	try {
		// ----------------------------------------------------------
		// Larvik-feltet MÅ være seedet (T29). Fasit-koordinater fra DB.
		// ----------------------------------------------------------
		const larvikRes = await klient.query(
			`select id, navn, radius_km,
			        st_y(senterpunkt::geometry) as lat,
			        st_x(senterpunkt::geometry) as lon
			   from public.nedslagsfelt where navn = 'Larvik'`,
		);
		const larvik = larvikRes.rows[0];
		if (!larvik || larvik.lat == null) {
			throw new Error(
				"Larvik-feltet (med senterpunkt) mangler i DB — kjør `pnpm exec supabase db reset` (seed.sql/T29) først.",
			);
		}

		// Koordinat-fasit per parti (hentested-geo) + per produsent (view-geo,
		// grovkornet ~1 km — SAMME kilde som siden leser).
		const partiGeo = new Map(
			(
				await klient.query(
					`select id, st_y(lokasjon_geo::geometry) lat, st_x(lokasjon_geo::geometry) lon
					   from public.parti where lokasjon_geo is not null`,
				)
			).rows.map((r) => [r.id, { lat: Number(r.lat), lon: Number(r.lon) }]),
		);
		const produsentGeo = new Map(
			(
				await klient.query(
					`select id, st_y(lokasjon_geo::geometry) lat, st_x(lokasjon_geo::geometry) lon
					   from public.produsent_katalog where lokasjon_geo is not null`,
				)
			).rows.map((r) => [r.id, { lat: Number(r.lat), lon: Number(r.lon) }]),
		);

		// ----------------------------------------------------------
		// Testdata: produsent UTENFOR Larvik-feltet (eget felt + geo ~Hamar,
		// langt utenfor 35 km-radiusen) med pakket, kjøpbart parti.
		// ----------------------------------------------------------
		const testfelt = (
			await klient.query(
				`insert into public.nedslagsfelt
				   (navn, kopano_partner, region, kommuner, postnr_prefiks)
				 values ($1, null, $2, $3, $4) returning id`,
				[
					`${TESTMERKE}Testfelt`,
					`${TESTMERKE}Region`,
					[`${TESTMERKE}Sted`],
					["97"],
				],
			)
		).rows[0];
		const brukerId = (
			await klient.query(
				"select id from public.bruker order by opprettet limit 1",
			)
		).rows[0]?.id;
		if (!brukerId) throw new Error("ingen bruker-rad i DB (er seeden kjørt?)");
		const testprodusent = (
			await klient.query(
				`insert into public.produsent
				   (bruker_id, navn, sted, status, nedslagsfelt_id, lokasjon_geo, historie, bilde_url)
				 values ($1, $2, $3, 'aktiv', $4,
				         'SRID=4326;POINT(11.07 60.79)'::geography, '', '')
				 returning id`,
				[
					brukerId,
					`${TESTMERKE}Utenforgården`,
					`${TESTMERKE}Sted`,
					testfelt.id,
				],
			)
		).rows[0];
		const testprodukt = (
			await klient.query(
				`insert into public.produkt (produsent_id, navn, kategori, enhet)
				 values ($1, $2, 'gronnsaker', 'stk') returning id`,
				[testprodusent.id, `${TESTMERKE}testvare`],
			)
		).rows[0];
		const testparti = (
			await klient.query(
				`insert into public.parti
				   (produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord,
				    sporings_id, status, pris_grunnlag, hentested, lokasjon_geo)
				 values ($1, '1_kurant', 5, 'produsent', $2, 'pakket', 10,
				         $3, 'SRID=4326;POINT(11.07 60.79)'::geography)
				 returning id`,
				[testprodukt.id, `${TESTMERKE}${Date.now()}`, `${TESTMERKE}Hentested`],
			)
		).rows[0];
		console.log(
			`[setup] Larvik-felt fra DB-seed; testprodusent ${TESTMERKE}Utenforgården (eget felt, geo 60.79N 11.07Ø — ${avstandKm(Number(larvik.lat), Number(larvik.lon), 60.79, 11.07).toFixed(0)} km fra Larvik-senteret) med pakket parti`,
		);

		// ----------------------------------------------------------
		// Server: VERIFY_WEB_URL eller build+start (T05/T26-mønster).
		// ----------------------------------------------------------
		const status = hentSupabaseStatus();
		const apiUrl = status && status.API_URL;
		const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
		if (!apiUrl || !anonNøkkel || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
			throw new Error(
				"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm exec supabase start`)",
			);
		}

		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0)
				throw new Error(`next build feilet:\n${bygg.ut.slice(-2500)}`);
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

		// Region-cookie for Larvik (kontrakten fra lib/region-cookie.ts:
		// URL-enkodet JSON {feltId, navn} — feltId fra DB runtime).
		const larvikCookie = `kr_region=${encodeURIComponent(
			JSON.stringify({ feltId: larvik.id, navn: larvik.navn }),
		)}`;

		// DB-fasit via anon-RLS (samme spørringer/assemblering som siden).
		const helKatalog = await hentDbKatalog(apiUrl, anonNøkkel);
		const feltKatalog = helKatalog.filter(
			(b) => b.nedslagsfeltId === larvik.id,
		);
		const testIKatalog = helKatalog.find((b) =>
			b.produktNavn.startsWith(TESTMERKE),
		);
		if (!testIKatalog)
			throw new Error(
				"testpartiet er ikke synlig i anon-RLS-katalogen — kan ikke bevise fravær",
			);

		// Fasit-avstand per parti: feltsenter → parti.lokasjon_geo, ellers
		// produsentens grovkornede view-geo, ellers null (SAMME regel som siden).
		const senter = { lat: Number(larvik.lat), lon: Number(larvik.lon) };
		const fasitAvstand = new Map(
			feltKatalog.map((b) => {
				const til =
					partiGeo.get(b.id) || produsentGeo.get(b.produsentId) || null;
				return [
					b.id,
					til ? avstandKm(senter.lat, senter.lon, til.lat, til.lon) : null,
				];
			}),
		);
		const tie = (a, b) =>
			a.produktNavn.localeCompare(b.produktNavn, "nb") ||
			a.id.localeCompare(b.id);
		const fasitSekvens = {
			avstand: [...feltKatalog]
				.sort(
					(a, b) =>
						(fasitAvstand.get(a.id) ?? Number.POSITIVE_INFINITY) -
							(fasitAvstand.get(b.id) ?? Number.POSITIVE_INFINITY) || tie(a, b),
				)
				.map((b) => b.id),
			sted: [...feltKatalog]
				.sort(
					(a, b) =>
						(a.hentested || a.produsentSted).localeCompare(
							b.hentested || b.produsentSted,
							"nb",
						) || tie(a, b),
				)
				.map((b) => b.id),
			produsent: [...feltKatalog]
				.sort(
					(a, b) =>
						a.produsentNavn.localeCompare(b.produsentNavn, "nb") || tie(a, b),
				)
				.map((b) => b.id),
			pris: [...feltKatalog]
				.sort((a, b) => a.pris_grunnlag - b.pris_grunnlag || tie(a, b))
				.map((b) => b.id),
		};
		const perId = new Map(feltKatalog.map((b) => [b.id, b]));

		// ----------------------------------------------------------
		// (a) UTEN cookie: T05-oppførsel bevart + testdata synlig + CTA, ingen km
		// ----------------------------------------------------------
		{
			const aFeil = [];
			const res = curl(`${basisUrl}/butikk`);
			if (!res.ok) {
				aFeil.push(`/butikk → status=${res.status}`);
			} else {
				const il = lesLdJson(res.body).find(
					(b) => b && b["@type"] === "ItemList",
				);
				const n = il ? il.numberOfItems : NaN;
				if (n !== helKatalog.length)
					aFeil.push(
						`ItemList uten cookie=${n} != anon-DB-helsettet=${helKatalog.length}`,
					);
				const urlIder = il
					? new Set(
							il.itemListElement.map((el) => String(el.url).split("/").pop()),
						)
					: new Set();
				if (!urlIder.has(testparti.id))
					aFeil.push(
						"testpartiet (utenfor felt) mangler i ItemList UTEN cookie — fraværsbeviset i (b) ville vært tomt",
					);
				if (!/href="\/velg-sted"/.test(res.body))
					aFeil.push("CTA-lenke til /velg-sted mangler uten cookie");
				if (!/Velg sted/.test(res.body))
					aFeil.push("«Velg sted»-oppfordring mangler uten cookie");
				if (/km fra deg/.test(res.body))
					aFeil.push("«km fra deg» vises UTEN valgt felt (skal aldri gjettes)");
			}
			logg(
				"a",
				aFeil.length === 0,
				"uten cookie: hele anon-katalogen (T05 bevart, testparti synlig) + «Velg sted»-CTA, ingen km",
				aFeil.length === 0
					? `ItemList=${helKatalog.length} == DB-helsettet (inkl. testpartiet); CTA i HTML; ingen km-tall`
					: aFeil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (b) MED Larvik-cookie: kun feltets produsenter; testprodusent fraværende
		// ----------------------------------------------------------
		let larvikKort = [];
		let larvikHtml1 = "";
		{
			const bFeil = [];
			const r = hentAlleKort(basisUrl, "/butikk", larvikCookie);
			if (r.feil) bFeil.push(r.feil);
			larvikKort = r.kort;
			larvikHtml1 = r.html1;
			const ider = larvikKort.map(kortPartiId);
			const iderSett = new Set(ider);
			if (ider.length !== feltKatalog.length)
				bFeil.push(
					`varekort over alle sider=${ider.length} != felt-DB-settet=${feltKatalog.length}`,
				);
			for (const b of feltKatalog)
				if (!iderSett.has(b.id))
					bFeil.push(
						`felt-vare mangler: «${b.produktNavn}» (${b.id.slice(0, 8)}…)`,
					);
			if (iderSett.has(testparti.id))
				bFeil.push("testpartiet UTENFOR feltet vises MED Larvik-cookie");
			if (larvikKort.some((k) => k.includes(`${TESTMERKE}testvare`)))
				bFeil.push("testvarenavnet står i et varekort med Larvik-cookie");
			if (!/i nedslagsfeltet Larvik/.test(larvikHtml1))
				bFeil.push("siden sier ikke at katalogen er avgrenset til Larvik");
			logg(
				"b",
				bFeil.length === 0,
				"felt=Larvik: kun Larvik-produsentenes varer; produsent utenfor felt fraværende",
				bFeil.length === 0
					? `${ider.length} kort over ${r.sider} sider == FK-settet (0016); ${TESTMERKE}Utenforgården (eget felt, ~${avstandKm(senter.lat, senter.lon, 60.79, 11.07).toFixed(0)} km unna) ikke i HTML`
					: bFeil.slice(0, 6).join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (c) default = avstand: km per kort, fasit-km, ikke-synkende, fasit-orden
		// ----------------------------------------------------------
		{
			const cFeil = [];
			const ider = larvikKort.map(kortPartiId);
			// id-sekvens == fasit (avstand → produktnavn → id)
			if (ider.join() !== fasitSekvens.avstand.join())
				cFeil.push(
					`id-sekvensen != fasit-avstandssortering (første avvik på posisjon ${ider.findIndex((id, i) => id !== fasitSekvens.avstand[i])})`,
				);
			// km-tall per kort + fasit-tekst + ikke-synkende
			let forrige = -1;
			let kontrollert = 0;
			for (const kort of larvikKort) {
				const id = kortPartiId(kort);
				const m = kort.match(/(\d+,\d) km fra deg/);
				if (!m) {
					cFeil.push(`kort ${id ? id.slice(0, 8) : "?"}…: mangler km-tall`);
					continue;
				}
				const vist = Number.parseFloat(m[1].replace(",", "."));
				if (vist < forrige - 1e-9)
					cFeil.push(`km-sekvensen synker: ${forrige} → ${vist}`);
				forrige = vist;
				const fasit = fasitAvstand.get(id);
				if (fasit == null) {
					cFeil.push(`kort ${id}: km vises men fasit-koordinat mangler`);
					continue;
				}
				const forventet = `${kmFormat.format(fasit)} km fra deg`;
				if (!kort.includes(forventet))
					cFeil.push(
						`kort «${perId.get(id)?.produktNavn}»: viser «${m[0]}» != fasit «${forventet}» (avstandKm på DB-koordinater)`,
					);
				else kontrollert++;
			}
			logg(
				"c",
				cFeil.length === 0,
				"default-sortering = avstand: km-tall på hvert kort == core-fasit fra DB-koordinater, ikke-synkende",
				cFeil.length === 0
					? `${kontrollert}/${feltKatalog.length} kort med fasit-km (feltsenter → parti.lokasjon_geo); rekkefølge == fasit; maks ${kmFormat.format(Math.max(...[...fasitAvstand.values()].filter((v) => v != null)))} km`
					: cFeil.slice(0, 6).join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (d) sort=produsent: fasit-orden + sammenhengende alfabetiske grupper
		// ----------------------------------------------------------
		{
			const dFeil = [];
			const r = hentAlleKort(basisUrl, "/butikk?sort=produsent", larvikCookie);
			if (r.feil) dFeil.push(r.feil);
			const ider = r.kort.map(kortPartiId);
			if (ider.join() !== fasitSekvens.produsent.join())
				dFeil.push(
					"id-sekvensen != fasit (produsentnavn nb → produktnavn → id)",
				);
			// Gruppering målt fra HTML: navnesekvensen (via id→DB-navn) skal danne
			// sammenhengende grupper i alfabetisk rekkefølge.
			const navnSekvens = ider.map((id) => perId.get(id)?.produsentNavn || "?");
			const grupper = [];
			for (const navn of navnSekvens) {
				if (grupper[grupper.length - 1] !== navn) grupper.push(navn);
			}
			const unike = new Set(grupper);
			if (unike.size !== grupper.length)
				dFeil.push(
					`produsent-gruppene er ikke sammenhengende: ${grupper.join(" → ")}`,
				);
			const sortert = [...grupper].sort((a, b) => a.localeCompare(b, "nb"));
			if (grupper.join() !== sortert.join())
				dFeil.push(`gruppene er ikke alfabetiske: ${grupper.join(" → ")}`);
			logg(
				"d",
				dFeil.length === 0,
				"sort=produsent: gruppert (sammenhengende klynger) i alfabetisk rekkefølge",
				dFeil.length === 0
					? `${grupper.length} produsentgrupper i nb-alfabetisk orden: ${grupper.join(" → ")}`
					: dFeil.slice(0, 4).join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (e) sort=pris: DB-prisrekkefølgen + viste priser == DB×1,15, ikke-synkende
		// ----------------------------------------------------------
		{
			const eFeil = [];
			const r = hentAlleKort(basisUrl, "/butikk?sort=pris", larvikCookie);
			if (r.feil) eFeil.push(r.feil);
			const ider = r.kort.map(kortPartiId);
			if (ider.join() !== fasitSekvens.pris.join())
				eFeil.push(
					"id-sekvensen != DB-prisrekkefølgen (pris_grunnlag stigende)",
				);
			let forrige = -1;
			let kontrollert = 0;
			for (const kort of r.kort) {
				const id = kortPartiId(kort);
				const rad = perId.get(id);
				if (!rad) continue;
				const forventet = hovedpris(rad.pris_grunnlag, rad.enhet);
				if (!kort.includes(forventet)) {
					eFeil.push(
						`kort «${rad.produktNavn}»: hovedpris «${forventet}» (DB ${rad.pris_grunnlag} × 1,15) ikke funnet`,
					);
					continue;
				}
				const inkl = prisInklMva(rad.pris_grunnlag);
				if (inkl < forrige) eFeil.push(`prisene synker: ${forrige} → ${inkl}`);
				forrige = inkl;
				kontrollert++;
			}
			logg(
				"e",
				eFeil.length === 0,
				"sort=pris: rekkefølge == DB-prisrekkefølgen; viste priser == pris_grunnlag × 1,15",
				eFeil.length === 0
					? `${kontrollert}/${feltKatalog.length} kort prisverifisert mot DB, ikke-synkende (billigst ${hovedpris(perId.get(fasitSekvens.pris[0]).pris_grunnlag, perId.get(fasitSekvens.pris[0]).enhet)})`
					: eFeil.slice(0, 5).join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (f) sort=sted: alfabetisk på hentested/sted
		// ----------------------------------------------------------
		{
			const fFeil = [];
			const r = hentAlleKort(basisUrl, "/butikk?sort=sted", larvikCookie);
			if (r.feil) fFeil.push(r.feil);
			const ider = r.kort.map(kortPartiId);
			if (ider.join() !== fasitSekvens.sted.join())
				fFeil.push("id-sekvensen != fasit (hentested/sted nb-alfabetisk)");
			const steder = [];
			for (const id of ider) {
				const rad = perId.get(id);
				const sted = rad ? rad.hentested || rad.produsentSted : "?";
				if (steder[steder.length - 1] !== sted) steder.push(sted);
			}
			const sortert = [...steder].sort((a, b) => a.localeCompare(b, "nb"));
			if (steder.join() !== sortert.join())
				fFeil.push(`stedene er ikke alfabetiske: ${steder.join(" → ")}`);
			logg(
				"f",
				fFeil.length === 0,
				"sort=sted: alfabetisk på hentested/sted",
				fFeil.length === 0
					? `${steder.length} steder i nb-alfabetisk orden (${steder[0]} → ${steder[steder.length - 1]})`
					: fFeil.slice(0, 4).join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (g) ItemList JSON-LD med cookie: validerer + nøyaktig feltets varer
		// ----------------------------------------------------------
		{
			const gFeil = [];
			const il = lesLdJson(larvikHtml1).find(
				(b) => b && b["@type"] === "ItemList",
			);
			gFeil.push(...validerItemList(il));
			if (gFeil.length === 0) {
				const webIder = new Set(
					il.itemListElement.map((el) => String(el.url).split("/").pop()),
				);
				const dbIder = new Set(feltKatalog.map((b) => b.id));
				if (il.numberOfItems !== feltKatalog.length)
					gFeil.push(
						`numberOfItems=${il.numberOfItems} != feltets DB-sett=${feltKatalog.length}`,
					);
				for (const id of webIder)
					if (!dbIder.has(id)) gFeil.push(`JSON-LD-vare ikke i feltet: ${id}`);
				for (const id of dbIder)
					if (!webIder.has(id))
						gFeil.push(`felt-vare mangler i JSON-LD: ${id}`);
				if (webIder.has(testparti.id))
					gFeil.push("testpartiet utenfor feltet står i JSON-LD");
			}
			logg(
				"g",
				gFeil.length === 0,
				"ItemList JSON-LD (med felt) schema-validert == feltets varer",
				gFeil.length === 0
					? `ItemList gyldig; ${feltKatalog.length} varer == Larvik-feltets DB-sett; testpartiet fraværende`
					: gFeil.slice(0, 5).join(" | "),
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
		// (r) opprydding: VERIFY-T27-rader slettes; radtall == baseline.
		try {
			await ryddTestdata();
			const etter = await radtall();
			const lik =
				etter.parti === baseline.parti &&
				etter.produkt === baseline.produkt &&
				etter.produsent === baseline.produsent &&
				etter.felt === baseline.felt;
			logg(
				"r",
				lik,
				"testdata slettet — parti/produkt/produsent/nedslagsfelt tilbake til baseline",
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
	} finally {
		fs.rmSync(TMP, { recursive: true, force: true });
	}
	if (uventet) {
		console.error("verify-WEB-T27: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T27 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
