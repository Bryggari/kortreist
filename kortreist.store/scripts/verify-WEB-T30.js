#!/usr/bin/env node
/**
 * verify-WEB-T30.js — selv-verifisering for WEB-T30 (forside: «lokale bønder
 * i ditt nedslagsfelt»-seksjon + geografi-CTA; funcspec §3.0/§3.1/§4.1b,
 * byggespec §10-invariant, design-kanon §5 ingen karusell).
 *
 * Alt måles på RÅ curl-HTML (uten JS-kjøring) mot lokal stack. Fasit-tall er
 * ALDRI gjettet: avstander regnes i scriptet med SAMME core-funksjon
 * (geo/avstand.ts, transpilert) på DB-koordinater; priser er DB
 * pris_grunnlag × 1,15 (T05-kjeden); produsent-/parti-settene leses via
 * anon-RLS (samme klient-vei som siden).
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s) STATISK  page.tsx leser kr_region server-side (lesRegionValg +
 *      cookies()), felt-avgrenser via CORE produsenterIFelt/senterpunktFor/
 *      avstandKm (@kortreist/core/geo — ingen egen geo-logikk), rendrer
 *      LokaleBonder og har «Velg din by»-CTA → /velg-sted; mock-importen
 *      fra core/web/data er FJERNET fra forsiden; LokaleBonder.tsx er
 *      server-komponent med /produsent/[id]-lenker og ≥44px klikkflate;
 *      ingen karusell-markør i apps/web/src (kode, uten kommentarer).
 *  (a) RUNTIME  UTEN cookie: forsiden viser «Velg din by»-CTA med
 *      href="/velg-sted", INGEN «Lokale bønder i …»-seksjon, INGEN «km fra
 *      deg»; posisjon (matsvinn → ressurs) + proveny-løfte står i HTML;
 *      utvalgte partier kommer fra hele anon-katalogen (testpartiet, som
 *      sorterer først, ER synlig — beviser DB-lesing og at testdata finnes
 *      i katalogen i det hele tatt); produsenttallet i hero == anon-DB.
 *  (b) RUNTIME  MED felt=Larvik (kr_region-cookie): «Lokale bønder i
 *      Larvik» med ALLE feltets produsenter fra DB (settene vises), hver med
 *      fasit-avstand (core avstandKm på feltsenter → view-geo, nb-NO
 *      1 desimal) og lenke /produsent/[id]; HTML-settet ⊆ DB-settet;
 *      utvalgte partier ⊆ feltets anon-RLS-partier med fasit-pris
 *      (pris_grunnlag × 1,15) og fasit-km per kort; «se alle» → /butikk;
 *      «Velg din by»-CTA borte; hero-tallene (gårder, opptil-%) == DB-fasit.
 *  (c) RUNTIME  testprodusent UTENFOR feltet (eget felt, geo ~Hamar) er
 *      FRAVÆRENDE i forside-HTML med Larvik-cookie (navn, /produsent-lenke,
 *      /vare-lenke) — mens (a) beviste at samme testdata er anon-synlig.
 *  (d) JSON-LD  Organization JSON-LD parser og validerer (@context/@type/
 *      name/url/description) i BEGGE tilstander (uten og med cookie).
 *  (e) KARUSELL ingen karusell-markør (carousel/swiper/slick/embla/splide/
 *      keen-slider/karusell) i servert HTML i noen av tilstandene.
 *  (r) OPPRYDDING VERIFY-T30-testdata slettet; radtall tilbake til baseline.
 *
 * Testdata («produsent utenfor felt» — alle seed-produsenter er i Larvik):
 * scriptet oppretter selv VERIFY-T30-Testfelt + VERIFY-T30-Utenforgården
 * (FK → testfeltet, lokasjon_geo nær Hamar, langt utenfor Larvik-radius
 * 35 km) med pakket parti på produktet «Aaa-VERIFY-T30-testvare» (sorterer
 * FØRST i basisordenen → synlig i forsidens utvalg uten felt), direkte i
 * Postgres (T27-mønster), og rydder i finally.
 *
 * DB-tilkobling: kun env LOKAL_DB_URL (ev. gitignored .env.local) — aldri i
 * kildekode, logges aldri. Anon-nøkkel runtime fra `supabase status`.
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T30.js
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
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), "verify-web-t30-"));
const TESTMERKE = "VERIFY-T30-";
// Produktnavnet sorterer FØRST i basisordenen (produktnavn nb) slik at
// testpartiet beviselig står i forsidens utvalg UTEN felt valgt.
// (IKKE «Aaa…»: nb-collation behandler «aa» som «å», som sorterer SIST.)
const TESTPRODUKTNAVN = `Ab-${TESTMERKE}testvare`;

const krav = { s: true, a: true, b: true, c: true, d: true, e: true, r: true };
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
		"[verify-WEB-T30] Mangler LOKAL_DB_URL (env eller .env.local). " +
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
// curl — rå HTTP uten JS-kjøring (T05/T27-mønster), med valgfri cookie.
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

/** Fjern kommentarer fra TS/TSX før grep (T23/T27-mønster). */
function utenKommentarer(kode) {
	return kode
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "")
		.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");
}

/**
 * avstandKm lastes fra packages/core/geo/avstand.ts (transpilert med repoets
 * typescript — T25/T27-mønster). Formelen dupliseres ALDRI her: core er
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
// HTML-hjelpere (T05/T27-mønster)
// ------------------------------------------------------------------
function normaliserHtml(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/&amp;/g, "&")
		.replace(/&#x27;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&rarr;|&#x2192;/g, "→")
		.replace(/&nbsp;/g, " ");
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

/** Kort-blokker avgrenset til </article>, uten React-kommentarskiller. */
function lesKortBlokker(html) {
	return html
		.split("<article")
		.slice(1)
		.map((a) => a.split("</article>")[0].replace(/<!--[\s\S]*?-->/g, ""));
}

function unikeIder(html, prefiks) {
	const re = new RegExp(`/${prefiks}/([0-9a-f-]{36})`, "g");
	return [...new Set([...html.matchAll(re)].map((m) => m[1]))];
}

/** Organization JSON-LD-validator (T18-replika). */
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
	const parsefeil = ld.filter((b) => b.__parsefeil);
	if (parsefeil.length > 0)
		feil.push(`JSON-LD parsefeil: ${parsefeil[0].__parsefeil}`);
	return feil;
}

// Karusell-markører (design-kanon §5 / funcspec §4.1: ingen karusell).
const KARUSELL_RE =
	/(carousel|karusell|swiper|slick|embla|keen-slider|splide|flickity|glider)/i;

// ------------------------------------------------------------------
// (s) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];

	const sideSti = path.join(WEB, "app", "page.tsx");
	if (!fs.existsSync(sideSti)) {
		feil.push("app/page.tsx mangler");
	} else {
		const rå = fs.readFileSync(sideSti, "utf8");
		const kode = utenKommentarer(rå);
		if (/@kortreist\/core\/web\/data|@\/lib\/data/.test(kode))
			feil.push("page: mock-importen (core/web/data) er IKKE fjernet");
		if (!/lesRegionValg/.test(kode) || !/await cookies\(\)/.test(kode))
			feil.push("page: leser ikke kr_region server-side");
		if (!/produsenterIFelt/.test(kode) || !/@kortreist\/core\/geo/.test(kode))
			feil.push("page: felt-avgrenser ikke via core produsenterIFelt");
		if (!/senterpunktFor/.test(kode) || !/avstandKm/.test(kode))
			feil.push("page: avstand regnes ikke med core senterpunktFor/avstandKm");
		if (/Math\.(sin|cos|asin|sqrt)/.test(kode))
			feil.push("page: egen avstandsformel i flaten (skal KUN bruke core)");
		if (!/LokaleBonder/.test(kode))
			feil.push("page: rendrer ikke LokaleBonder");
		if (!/Velg din by/.test(kode) || !/\/velg-sted/.test(kode))
			feil.push("page: mangler «Velg din by»-CTA → /velg-sted");
		if (!/organizationJsonLd/.test(kode) || !/JsonLd/.test(kode))
			feil.push("page: mangler Organization JSON-LD via @/lib/jsonld");
		if (!/hentBerikedePartier/.test(kode))
			feil.push("page: leser ikke partier fra @kortreist/core/web/db");
	}

	const bonderSti = path.join(WEB, "components", "LokaleBonder.tsx");
	if (!fs.existsSync(bonderSti)) {
		feil.push("components/LokaleBonder.tsx mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(bonderSti, "utf8"));
		if (/"use client"|'use client'/.test(kode))
			feil.push("LokaleBonder: klient-komponent (skal være ren SSR)");
		if (!/\/produsent\/\$\{/.test(kode))
			feil.push("LokaleBonder: lenker ikke til /produsent/[id]");
		if (!/min-h-\[44px\]|min-h-11/.test(kode))
			feil.push("LokaleBonder: mangler ≥44px klikkflate (kanon §7)");
		if (!/km fra deg/.test(kode))
			feil.push("LokaleBonder: mangler avstandsvisning («km fra deg»)");
	}

	// Karusell-fravær i hele web-kildetreet (kode uten kommentarer).
	const kodeTreff = [];
	(function vandre(dir) {
		if (!fs.existsSync(dir)) return;
		for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
			if (e.name === "node_modules" || e.name.startsWith(".")) continue;
			const p = path.join(dir, e.name);
			if (e.isDirectory()) vandre(p);
			else if (/\.(tsx?|jsx?|css)$/.test(e.name)) {
				const innhold = utenKommentarer(fs.readFileSync(p, "utf8"));
				const m = innhold.match(KARUSELL_RE);
				if (m) kodeTreff.push(`${path.relative(ROT, p)}: «${m[0]}»`);
			}
		}
	})(WEB);
	if (kodeTreff.length > 0)
		feil.push(`karusell-markør i kildekoden: ${kodeTreff.join(" | ")}`);

	logg(
		"s",
		feil.length === 0,
		"page leser cookie + core-geo + DB (mock fjernet); LokaleBonder SSR med /produsent-lenker; ingen karusell i koden",
		feil.length === 0 ? "alle statiske krav OK" : feil.join(" | "),
	);
}

// ------------------------------------------------------------------
// Anon-DB-fasit (RLS-paritet med siden — T27-mønster).
// ------------------------------------------------------------------
async function hentAnonFasit(apiUrl, anonNøkkel) {
	const { createClient } = require("@supabase/supabase-js");
	const sb = createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
	const [produktRes, partiRes, produsentRes] = await Promise.all([
		sb
			.from("produkt")
			.select("id, navn, enhet, produsent:produsent_katalog (id, navn)")
			.order("navn", { ascending: true }),
		sb
			.from("parti")
			.select(
				"id, produkt_id, pris_grunnlag, proveny_andel, mengde_tilgjengelig, mengde_reservert",
			)
			.eq("status", "pakket"),
		sb
			.from("produsent_katalog")
			.select("id, navn, sted, nedslagsfelt_id")
			.order("navn", { ascending: true }),
	]);
	if (produktRes.error) throw new Error(`produkt: ${produktRes.error.message}`);
	if (partiRes.error) throw new Error(`parti: ${partiRes.error.message}`);
	if (produsentRes.error)
		throw new Error(`produsent_katalog: ${produsentRes.error.message}`);

	const produktPerId = new Map((produktRes.data || []).map((p) => [p.id, p]));
	const beriket = [];
	for (const parti of partiRes.data || []) {
		const produkt = produktPerId.get(parti.produkt_id);
		if (!produkt || !produkt.produsent) continue;
		beriket.push({
			id: parti.id,
			pris_grunnlag: Number(parti.pris_grunnlag),
			proveny_andel: Number(parti.proveny_andel),
			kjopbar:
				Number(parti.mengde_tilgjengelig) - Number(parti.mengde_reservert),
			produktNavn: produkt.navn,
			enhet: produkt.enhet,
			produsentId: produkt.produsent.id,
			produsentNavn: produkt.produsent.navn,
		});
	}
	// Sidens basisorden (produktnavn nb, parti-id) — db.ts-replika.
	beriket.sort(
		(a, b) =>
			a.produktNavn.localeCompare(b.produktNavn, "nb") ||
			a.id.localeCompare(b.id),
	);
	return { katalog: beriket, produsenter: produsentRes.data || [] };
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

	// Pre-rydding (T27-mønster): rester fra krasjede kjøringer fjernes FØR
	// baseline, så baseline = ren seed-tilstand.
	const ryddTestdata = async () => {
		await klient.query(
			`delete from public.parti where sporings_id like $1
			    or produkt_id in (select id from public.produkt where navn like $2)`,
			[`${TESTMERKE}%`, `%${TESTMERKE}%`],
		);
		await klient.query("delete from public.produkt where navn like $1", [
			`%${TESTMERKE}%`,
		]);
		await klient.query("delete from public.produsent where navn like $1", [
			`%${TESTMERKE}%`,
		]);
		await klient.query("delete from public.nedslagsfelt where navn like $1", [
			`%${TESTMERKE}%`,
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
			`select id, navn,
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
		const senter = { lat: Number(larvik.lat), lon: Number(larvik.lon) };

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
		// Testdata: produsent UTENFOR Larvik-feltet (eget felt + geo ~Hamar)
		// med pakket, kjøpbart parti som sorterer FØRST i basisordenen.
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
				[testprodusent.id, TESTPRODUKTNAVN],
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
			`[setup] Larvik-felt fra DB-seed (senter ${senter.lat.toFixed(3)}N ${senter.lon.toFixed(3)}Ø); testprodusent ${TESTMERKE}Utenforgården (eget felt, geo 60.79N 11.07Ø — ${avstandKm(senter.lat, senter.lon, 60.79, 11.07).toFixed(0)} km fra Larvik-senteret) med pakket parti «${TESTPRODUKTNAVN}» (sorterer først)`,
		);

		// ----------------------------------------------------------
		// Server: VERIFY_WEB_URL eller build+start (T05/T27-mønster).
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
			const port = await ledigPort(4430);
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
				const r = curl(`${basisUrl}/`);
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

		// DB-fasit via anon-RLS (samme klient-vei som siden).
		const { katalog: helKatalog, produsenter: alleProdusenter } =
			await hentAnonFasit(apiUrl, anonNøkkel);
		const feltProdusenter = alleProdusenter.filter(
			(p) => p.nedslagsfelt_id === larvik.id,
		);
		const feltProdusentIder = new Set(feltProdusenter.map((p) => p.id));
		const feltKatalog = helKatalog.filter((b) =>
			feltProdusentIder.has(b.produsentId),
		);
		const perPartiId = new Map(helKatalog.map((b) => [b.id, b]));
		if (!helKatalog.some((b) => b.id === testparti.id))
			throw new Error(
				"testpartiet er ikke synlig i anon-RLS-katalogen — kan ikke bevise fravær",
			);
		if (!alleProdusenter.some((p) => p.id === testprodusent.id))
			throw new Error(
				"testprodusenten er ikke synlig i anon produsent_katalog — kan ikke bevise fravær",
			);

		// Fasit-avstander: feltsenter → parti.lokasjon_geo, ellers produsentens
		// grovkornede view-geo (SAMME regel som siden, T27).
		const fasitPartiKm = (b) => {
			const til = partiGeo.get(b.id) || produsentGeo.get(b.produsentId) || null;
			return til ? avstandKm(senter.lat, senter.lon, til.lat, til.lon) : null;
		};
		const fasitProdusentKm = (id) => {
			const til = produsentGeo.get(id) || null;
			return til ? avstandKm(senter.lat, senter.lon, til.lat, til.lon) : null;
		};

		// Sidens utvalg (replika): kjøpbare i basisorden, 8 stk (2 hero + 6 grid).
		const utvalgFasit = (liste) =>
			liste.filter((b) => b.kjopbar > 0).slice(0, 8);
		const heleUtvalget = utvalgFasit(helKatalog);
		const feltUtvalget = utvalgFasit(feltKatalog);

		// Hero-tall-fasit (samme avledning som siden).
		const maksProsent = (liste) =>
			liste.length
				? Math.round(Math.max(...liste.map((b) => b.proveny_andel)) * 100)
				: null;
		const antallProdusenterAlle = new Set(helKatalog.map((b) => b.produsentId))
			.size;

		// ----------------------------------------------------------
		// (a) UTEN cookie: CTA, ingen felt-seksjon, ingen km, posisjon+proveny,
		//     utvalg fra hele anon-katalogen (testpartiet synlig), hero-tall.
		// ----------------------------------------------------------
		let htmlUten = "";
		{
			const aFeil = [];
			const res = curl(`${basisUrl}/`);
			if (!res.ok) {
				aFeil.push(`/ → status=${res.status}`);
			} else {
				htmlUten = res.body;
				const html = normaliserHtml(res.body);
				if (!/Velg din by/.test(html))
					aFeil.push("«Velg din by»-CTA mangler uten cookie");
				if (!/href="\/velg-sted"/.test(html))
					aFeil.push("CTA-lenke til /velg-sted mangler uten cookie");
				if (/Lokale bønder i /.test(html))
					aFeil.push(
						"felt-seksjonen «Lokale bønder i …» vises UTEN valgt felt",
					);
				if (/km fra deg/.test(html))
					aFeil.push("«km fra deg» vises UTEN valgt felt (skal aldri gjettes)");
				if (!html.includes("Kortreist mat, rett fra bonden"))
					aFeil.push("posisjonen (hero-tittel) mangler i SSR-HTML");
				if (!/proveny/i.test(html))
					aFeil.push("proveny-løftet mangler i SSR-HTML");
				if (!/Matsvinn blir måltid/.test(html))
					aFeil.push("matsvinn→ressurs-posisjonen mangler i SSR-HTML");
				if (!/href="\/butikk"/.test(html))
					aFeil.push("CTA/lenke til /butikk mangler");
				const vareIder = unikeIder(html, "vare");
				if (vareIder.length === 0)
					aFeil.push("ingen /vare-lenker uten cookie (DB-utvalget mangler)");
				if (!vareIder.includes(testparti.id))
					aFeil.push(
						"testpartiet (sorterer først i basisordenen) mangler i utvalget uten cookie — fraværsbeviset i (c) ville vært tomt",
					);
				const utenforUtvalg = vareIder.filter(
					(id) => !heleUtvalget.some((b) => b.id === id),
				);
				if (utenforUtvalg.length > 0)
					aFeil.push(
						`/vare-lenker utenfor fasit-utvalget (hele katalogen): ${utenforUtvalg.join(", ")}`,
					);
				const gFasit = `${antallProdusenterAlle} ${antallProdusenterAlle === 1 ? "gård" : "gårder"}`;
				if (!html.includes(gFasit))
					aFeil.push(
						`hero-tallet «${gFasit}» (anon-DB inkl. testprodusent) mangler`,
					);
				const pFasit = maksProsent(helKatalog);
				if (pFasit !== null && !html.includes(`opptil ${pFasit} %`))
					aFeil.push(
						`hero-tallet «opptil ${pFasit} %» (maks proveny_andel i anon-DB) mangler`,
					);
			}
			logg(
				"a",
				aFeil.length === 0,
				"uten cookie: «Velg din by»-CTA, ingen felt-seksjon/km; posisjon+proveny; DB-utvalg (testparti synlig); hero-tall == anon-DB",
				aFeil.length === 0
					? `CTA → /velg-sted; ${unikeIder(normaliserHtml(htmlUten), "vare").length} varekort fra anon-katalogen inkl. «${TESTPRODUKTNAVN}»; «${antallProdusenterAlle} gårder», «opptil ${maksProsent(helKatalog)} %»`
					: aFeil.slice(0, 8).join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (b) MED Larvik-cookie: bonde-seksjon med DB-settet + fasit-km;
		//     utvalgte partier ⊆ feltets varer med fasit-pris/-km; «se alle».
		// ----------------------------------------------------------
		let htmlMed = "";
		{
			const bFeil = [];
			const res = curl(`${basisUrl}/`, larvikCookie);
			if (!res.ok) {
				bFeil.push(`/ (cookie) → status=${res.status}`);
			} else {
				htmlMed = res.body;
				const html = normaliserHtml(res.body);
				if (!html.includes(`Lokale bønder i ${larvik.navn}`))
					bFeil.push(`«Lokale bønder i ${larvik.navn}» mangler`);
				if (/Velg din by/.test(html))
					bFeil.push("«Velg din by»-CTA vises fortsatt MED valgt felt");

				// Produsent-settene (vises i loggen): DB-fasit vs HTML.
				const htmlProdusentIder = unikeIder(html, "produsent");
				const dbNavn = feltProdusenter.map((p) => p.navn).sort();
				const htmlNavn = feltProdusenter
					.filter((p) => htmlProdusentIder.includes(p.id))
					.map((p) => p.navn)
					.sort();
				console.log(
					`    DB-settet (nedslagsfelt=${larvik.navn}): [${dbNavn.join(", ")}]`,
				);
				console.log(
					`    HTML-settet (/produsent-lenker): [${htmlNavn.join(", ")}]`,
				);
				if (htmlProdusentIder.length === 0)
					bFeil.push("ingen /produsent-lenker i bonde-seksjonen");
				for (const p of feltProdusenter) {
					if (!htmlProdusentIder.includes(p.id))
						bFeil.push(
							`felt-produsent mangler: «${p.navn}» (${p.id.slice(0, 8)}…)`,
						);
				}
				const fremmede = htmlProdusentIder.filter(
					(id) => !feltProdusentIder.has(id),
				);
				if (fremmede.length > 0)
					bFeil.push(
						`/produsent-lenker UTENFOR feltets DB-sett: ${fremmede.join(", ")}`,
					);

				// Per bonde-kort: navn + fasit-km i samme <article>-blokk.
				const blokker = lesKortBlokker(normaliserHtml(htmlMed));
				for (const p of feltProdusenter) {
					const blokk = blokker.find((k) => k.includes(`/produsent/${p.id}`));
					if (!blokk) {
						bFeil.push(`bonde-kort mangler for «${p.navn}»`);
						continue;
					}
					if (!blokk.includes(p.navn))
						bFeil.push(
							`bonde-kortet for ${p.id.slice(0, 8)}… mangler navnet «${p.navn}»`,
						);
					const fasit = fasitProdusentKm(p.id);
					if (fasit != null) {
						const forventet = `${kmFormat.format(fasit)} km fra deg`;
						if (!blokk.includes(forventet))
							bFeil.push(
								`bonde-kort «${p.navn}»: fasit-avstand «${forventet}» (core avstandKm på DB-koordinater) ikke funnet`,
							);
					}
				}

				// Utvalgte partier ⊆ feltets anon-RLS-sett + fasit-pris/-km per kort.
				const vareIder = unikeIder(html, "vare");
				if (vareIder.length === 0)
					bFeil.push("ingen /vare-lenker (utvalgte partier mangler)");
				const feltIder = new Set(feltKatalog.map((b) => b.id));
				for (const id of vareIder) {
					if (!feltIder.has(id))
						bFeil.push(`utvalgt parti UTENFOR feltets DB-sett: ${id}`);
				}
				const fasitUtvalgIder = new Set(feltUtvalget.map((b) => b.id));
				for (const id of vareIder) {
					if (!fasitUtvalgIder.has(id))
						bFeil.push(
							`utvalgt parti utenfor fasit-utvalget (basisorden): ${id}`,
						);
				}
				let prisKontrollert = 0;
				let kmKontrollert = 0;
				for (const id of vareIder) {
					const rad = perPartiId.get(id);
					const blokk = blokker.find((k) => k.includes(`/vare/${id}`));
					if (!rad || !blokk) continue;
					const forventetPris = hovedpris(rad.pris_grunnlag, rad.enhet);
					if (!blokk.includes(forventetPris))
						bFeil.push(
							`varekort «${rad.produktNavn}»: fasit-pris «${forventetPris}» (DB ${rad.pris_grunnlag} × 1,15) ikke funnet`,
						);
					else prisKontrollert++;
					const fasitKm = fasitPartiKm(rad);
					if (fasitKm != null) {
						const forventetKm = `${kmFormat.format(fasitKm)} km fra deg`;
						if (!blokk.includes(forventetKm))
							bFeil.push(
								`varekort «${rad.produktNavn}»: fasit-km «${forventetKm}» ikke funnet`,
							);
						else kmKontrollert++;
					}
				}

				// «Se alle» → /butikk (paginering bor i butikken — aldri karusell).
				if (!/href="\/butikk"/.test(html))
					bFeil.push("«se alle»-lenke til /butikk mangler");

				// Hero-tall == felt-fasit.
				const gFasit = `${feltProdusenter.length} ${feltProdusenter.length === 1 ? "gård" : "gårder"}`;
				if (!html.includes(gFasit))
					bFeil.push(`hero-tallet «${gFasit}» (feltets produsenter) mangler`);
				const pFasit = maksProsent(feltKatalog);
				if (pFasit !== null && !html.includes(`opptil ${pFasit} %`))
					bFeil.push(
						`hero-tallet «opptil ${pFasit} %» (feltets maks proveny) mangler`,
					);

				if (bFeil.length === 0) {
					logg(
						"b",
						true,
						`felt=${larvik.navn}: bonde-seksjon == DB-settet med fasit-km; utvalg ⊆ feltets varer med fasit-pris`,
						`${feltProdusenter.length} produsent-kort (alle i HTML-settet); ${vareIder.length} varekort (${prisKontrollert} pris-, ${kmKontrollert} km-verifisert); «${feltProdusenter.length} gårder», «opptil ${pFasit} %»`,
					);
				}
			}
			if (bFeil.length > 0)
				logg(
					"b",
					false,
					`felt=${larvik.navn}: bonde-seksjon/utvalg`,
					bFeil.slice(0, 8).join(" | "),
				);
		}

		// ----------------------------------------------------------
		// (c) testprodusent utenfor felt FRAVÆRENDE med Larvik-cookie.
		// ----------------------------------------------------------
		{
			const cFeil = [];
			if (!htmlMed) {
				cFeil.push("ingen HTML med cookie å sjekke (curl feilet i (b))");
			} else {
				const html = normaliserHtml(htmlMed);
				if (html.includes(`${TESTMERKE}Utenforgården`))
					cFeil.push(
						"testprodusentens NAVN står i forside-HTML med Larvik-cookie",
					);
				if (html.includes(`/produsent/${testprodusent.id}`))
					cFeil.push(
						"lenke til testprodusenten (utenfor felt) i HTML med cookie",
					);
				if (html.includes(`/vare/${testparti.id}`))
					cFeil.push("testpartiet (utenfor felt) i utvalget med cookie");
				if (html.includes(TESTPRODUKTNAVN))
					cFeil.push("testvarenavnet står i HTML med cookie");
			}
			logg(
				"c",
				cFeil.length === 0,
				"produsent utenfor felt fraværende i forside-HTML med Larvik-cookie",
				cFeil.length === 0
					? `${TESTMERKE}Utenforgården (anon-synlig per (a), ~${avstandKm(senter.lat, senter.lon, 60.79, 11.07).toFixed(0)} km unna) ikke i navn/lenker`
					: cFeil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (d) Organization JSON-LD i begge tilstander.
		// ----------------------------------------------------------
		{
			const dFeil = [];
			for (const [navn, html] of [
				["uten cookie", htmlUten],
				["med cookie", htmlMed],
			]) {
				if (!html) {
					dFeil.push(`${navn}: ingen HTML`);
					continue;
				}
				for (const f of validerOrganization(lesLdJson(html)))
					dFeil.push(`${navn}: ${f}`);
			}
			logg(
				"d",
				dFeil.length === 0,
				"Organization JSON-LD parser og validerer (begge tilstander)",
				dFeil.length === 0
					? "@type Organization med @context/name/url/description"
					: dFeil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (e) ingen karusell-markør i servert HTML.
		// ----------------------------------------------------------
		{
			const eFeil = [];
			for (const [navn, html] of [
				["uten cookie", htmlUten],
				["med cookie", htmlMed],
			]) {
				if (!html) {
					eFeil.push(`${navn}: ingen HTML`);
					continue;
				}
				const m = html.match(KARUSELL_RE);
				if (m) eFeil.push(`${navn}: karusell-markør «${m[0]}» i HTML`);
			}
			logg(
				"e",
				eFeil.length === 0,
				"ingen karusell-markør (carousel/swiper/slick o.l.) i servert HTML",
				eFeil.length === 0 ? "begge tilstander rene" : eFeil.join(" | "),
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
		// (r) opprydding: VERIFY-T30-rader slettes; radtall == baseline.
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
		console.error("verify-WEB-T30: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T30 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
