#!/usr/bin/env node
/**
 * verify-WEB-T07.js — selv-verifisering for WEB-T07 (produsentside SSR
 * /produsent/[id] med progressiv proveny). Alt kjører mot LOKAL
 * Supabase-stack (byggespec §11) — aldri hosted. Nøkler hentes runtime fra
 * `supabase status` og skrives ALDRI til logg/fil.
 *
 * Krav (ordre WEB-T07 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  mock pensjonert på produsent-stien: page.tsx importerer
 *       IKKE lib/data / core/web/data og har ikke generateStaticParams;
 *       leser via @kortreist/core/web/db; components/ProvenyHistorie.tsx
 *       finnes (web) med <details>-basert progressiv avsløring (maks 2
 *       nivå, design-kanon) og brukes av siden sammen med Kart.
 *  (p)  PROVENY-DATA  idempotent LOKAL utfylling av T31-felt der de er
 *       NULL (kjent seed-avvik, meldt): nedslagsfelt «Larvik» (Kopano-
 *       partner iVekst, region Vestfold — pilotfakta byggespec §10),
 *       produsent.nedslagsfelt_id, sted, grovkornet lokasjon_geo rundt
 *       Larvik. Satte verdier overskrives ALDRI. Kun lokal DB via
 *       LOKAL_DB_URL (T31-konvensjonen) — aldri hosted.
 *  (g)  RUNTIME-CORE  lokasjonTilLatLon (kjørt fra TS-kilden i
 *       packages/core/web/db.ts, Node type-stripping) parser de FAKTISKE
 *       hex-EWKB-verdiene PostgREST leverer for produsent_katalog.
 *       lokasjon_geo til samme lat/lon som PostGIS st_y/st_x (±1e-9).
 *  (a)  RUNTIME  for HVER produsent i katalog-viewet: curl
 *       /produsent/<id> (rå HTTP uten JS) → 200, og gårdsnavn + sted +
 *       region (== nedslagsfelt.region via viewet) + FULL historie står i
 *       rå HTML.
 *  (b)  RUNTIME  partiliste: hvert anon-synlig pakket parti (samme RLS som
 *       siden) → produktnavn + /vare/<parti_id>-lenke i HTML; produsent
 *       uten synlige partier → «Ingen aktive partier akkurat nå.»
 *  (c)  RUNTIME  kart-pin: når lokasjon_geo er satt → lat/lon avledet i
 *       core (toFixed(3)) står i HTML og LocalBusiness JSON-LD har
 *       GeoCoordinates + addressRegion; når geo IKKE er satt → ingen
 *       GeoCoordinates (aldri gjettet posisjon).
 *  (d)  RUNTIME  SEO-URL via core-slug: canonical = /produsent/
 *       <slug>--<id>; curl på slug-formen → 200 med samme gårdsnavn;
 *       mock-id («prod-stikle») → 404 (ingen lesing fra mock).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T07.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const DB_URL =
	process.env.LOKAL_DB_URL ||
	"postgresql://postgres:postgres@127.0.0.1:54322/postgres";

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
function curl(url, forventetStatus = "200") {
	const args = ["-s", "-S", "--max-time", "30"];
	args.push("-w", "\n__HTTP_STATUS__:%{http_code}", url);
	const r = spawnSync("curl", args, {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0 && m && m[1] === forventetStatus,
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

// ------------------------------------------------------------------
// Format-/avlednings-repliker (samme algoritme som packages/core/web/db.ts —
// byte-identisk forventning mot servert HTML).
// ------------------------------------------------------------------
function slugifyNavn(navn) {
	return navn
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/æ/g, "ae")
		.replace(/ø/g, "o")
		.replace(/å/g, "a")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

function kortHistorie(historie) {
	if (historie.length <= 140) return historie;
	const kutt = historie.slice(0, 140);
	const sistePunktum = kutt.lastIndexOf(". ");
	return sistePunktum > 60
		? kutt.slice(0, sistePunktum + 1)
		: `${kutt.trim()}…`;
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4700) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4610–4700"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

// ------------------------------------------------------------------
// Lokal stack (runtime-nøkler)
// ------------------------------------------------------------------
async function hentSupabaseStatus() {
	for (let forsøk = 1; forsøk <= 3; forsøk++) {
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
				/* retry */
			}
		}
		if (forsøk < 3) await pause(5000);
	}
	return null;
}

// ------------------------------------------------------------------
// (s1) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const MOCK_IMPORT =
		/from\s+["'](?:@\/lib\/data|\.\/data|@kortreist\/core\/web\/data)["']/;
	const feil = [];

	const side = path.join(
		ROT,
		"apps",
		"web",
		"src",
		"app",
		"produsent",
		"[id]",
		"page.tsx",
	);
	if (!fs.existsSync(side)) feil.push("produsent/[id]/page.tsx mangler");
	else {
		const innhold = fs.readFileSync(side, "utf8");
		const importLinjer = innhold
			.split("\n")
			.filter((l) => /^\s*(import|export)\b/.test(l) || /\bfrom\s+["']/.test(l))
			.filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"));
		if (importLinjer.some((l) => MOCK_IMPORT.test(l)))
			feil.push("page.tsx importerer mock-katalogen (lib/data)");
		if (!innhold.includes("@kortreist/core/web/db"))
			feil.push("page.tsx leser ikke via @kortreist/core/web/db");
		if (innhold.includes("generateStaticParams"))
			feil.push("page.tsx har generateStaticParams (mock-rest)");
		if (!innhold.includes("ProvenyHistorie"))
			feil.push("page.tsx bruker ikke ProvenyHistorie");
		if (!/<Kart\b/.test(innhold)) feil.push("page.tsx bruker ikke Kart-pin");
	}

	const komponent = path.join(
		ROT,
		"apps",
		"web",
		"src",
		"components",
		"ProvenyHistorie.tsx",
	);
	if (!fs.existsSync(komponent)) feil.push("ProvenyHistorie.tsx mangler");
	else {
		const innhold = fs.readFileSync(komponent, "utf8");
		if (!innhold.includes("<details") || !innhold.includes("<summary"))
			feil.push(
				"ProvenyHistorie.tsx mangler <details>/<summary> (progressiv avsløring uten JS)",
			);
		if (innhold.includes('"use client"') || innhold.includes("'use client'"))
			feil.push("ProvenyHistorie.tsx er klientkomponent (skal være SSR)");
	}

	logg(
		"STATISK",
		feil.length === 0,
		"(s1) mock pensjonert + ProvenyHistorie (SSR, <details>) på plass",
		feil.length
			? feil.join(" | ")
			: "page→core/web/db; ProvenyHistorie + Kart i bruk",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// pg-hjelper (T31-konvensjonen: LOKAL_DB_URL, kun lokal stack)
// ------------------------------------------------------------------
async function medPg(fn) {
	const { Client } = require("pg");
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();
	try {
		return await fn(klient);
	} finally {
		await klient.end();
	}
}

// ------------------------------------------------------------------
// (p) PROVENY-DATA — idempotent utfylling KUN der felt er NULL.
// Pilotfakta (byggespec §10): nedslagsfelt Larvik / iVekst / Vestfold;
// alle seed-produsenter ligger i feltet. Grov geo rundt Larvik sentrum
// (59.05 N, 10.03 Ø) — katalog-viewet (0023) runder uansett til 2 desimaler.
// ------------------------------------------------------------------
async function sikreProvenyData() {
	if (!/127\.0\.0\.1|localhost/.test(DB_URL)) {
		logg("DATA", false, "(p) proveny-testdata", "LOKAL_DB_URL er ikke lokal");
		return false;
	}
	try {
		const sammendrag = await medPg(async (pg) => {
			await pg.query(
				`insert into public.nedslagsfelt (navn, kopano_partner, region, kommuner)
				 values ('Larvik', 'iVekst', 'Vestfold', array['Larvik'])
				 on conflict (navn) do nothing`,
			);
			const felt = await pg.query(
				`update public.produsent p set nedslagsfelt_id = n.id
				 from public.nedslagsfelt n
				 where n.navn = 'Larvik' and p.nedslagsfelt_id is null`,
			);
			const sted = await pg.query(
				`update public.produsent set sted = 'Larvik'
				 where sted is null or sted = ''`,
			);
			const geo = await pg.query(
				`with nummerert as (
				   select id, row_number() over (order by id) as rn
				   from public.produsent where lokasjon_geo is null
				 )
				 update public.produsent p
				 set lokasjon_geo = st_setsrid(st_makepoint(
				       10.03 + (n.rn % 7) * 0.01,
				       59.05 + (n.rn % 5) * 0.01), 4326)::geography
				 from nummerert n where p.id = n.id`,
			);
			return `felt:${felt.rowCount} sted:${sted.rowCount} geo:${geo.rowCount} rader utfylt (kun NULL)`;
		});
		logg(
			"DATA",
			true,
			"(p) T31-proveny-felt utfylt lokalt der NULL",
			sammendrag,
		);
		return true;
	} catch (e) {
		logg("DATA", false, "(p) proveny-testdata", String(e.message || e));
		return false;
	}
}

// ------------------------------------------------------------------
// (g) RUNTIME-CORE — lokasjonTilLatLon fra TS-kilden mot faktiske hexverdier
// ------------------------------------------------------------------
function kjørCoreGeo(hexListe) {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t07-"));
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
	const dbSti = path
		.join(ROT, "packages", "core", "web", "db.ts")
		.replace(/\\/g, "/");
	const harness = `
import { lokasjonTilLatLon } from ${JSON.stringify(dbSti)};
const inn = ${JSON.stringify(hexListe)};
const ut = inn.map((h) => lokasjonTilLatLon(h));
ut.push(lokasjonTilLatLon(null), lokasjonTilLatLon("ikke-hex"));
console.log("__T07__" + JSON.stringify(ut));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{ cwd: ROT, encoding: "utf8", timeout: 120 * 1000 },
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__T07__(\[[\s\S]*\])/);
	if (!m) {
		return {
			feil: `core-geo kjørte ikke: ${(r.stderr || r.stdout || "").slice(-800)}`,
		};
	}
	return { data: JSON.parse(m[1]) };
}

// ------------------------------------------------------------------
// DB-lesning (anon, samme RLS som SSR-siden)
// ------------------------------------------------------------------
async function hentTestdata(apiUrl, anonNøkkel) {
	const { createClient } = require("@supabase/supabase-js");
	const sb = createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
	const [katalogRes, produktRes, partiRes] = await Promise.all([
		sb.from("produsent_katalog").select("*").order("navn"),
		sb.from("produkt").select("id, navn, produsent_id"),
		sb.from("parti").select("id, produkt_id, status").eq("status", "pakket"),
	]);
	if (katalogRes.error)
		throw new Error(`produsent_katalog: ${katalogRes.error.message}`);
	if (produktRes.error) throw new Error(`produkt: ${produktRes.error.message}`);
	if (partiRes.error) throw new Error(`parti: ${partiRes.error.message}`);
	return {
		produsenter: katalogRes.data || [],
		produkter: produktRes.data || [],
		partier: partiRes.data || [],
	};
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = {
		s1: true,
		p: true,
		g: true,
		a: true,
		b: true,
		c: true,
		d: true,
	};
	let webProsess = null;

	krav.s1 = sjekkStatisk();
	krav.p = await sikreProvenyData();

	// ---------- lokal stack ----------
	const status = await hentSupabaseStatus();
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
			...krav,
			g: false,
			a: false,
			b: false,
			c: false,
			d: false,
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
					...krav,
					g: false,
					a: false,
					b: false,
					c: false,
					d: false,
				});
				return;
			}
			const port = await ledigPort(4610);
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
				const r = curl(`${basisUrl}/butikk`);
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
					"serveren svarte ikke på /butikk innen 90s",
				);
				oppsummerOgAvslutt({
					...krav,
					g: false,
					a: false,
					b: false,
					c: false,
					d: false,
				});
				return;
			}
		}

		// ---------- DB-testdata (ETTER serverstart — ferske id-er) ----------
		let data = null;
		try {
			data = await hentTestdata(apiUrl, anonNøkkel);
		} catch (e) {
			logg("RUNTIME", false, "DB-testdata (anon-RLS)", String(e.message || e));
			oppsummerOgAvslutt({
				...krav,
				g: false,
				a: false,
				b: false,
				c: false,
				d: false,
			});
			return;
		}
		if (data.produsenter.length === 0) {
			logg(
				"RUNTIME",
				false,
				"katalog-produsenter",
				"produsent_katalog er tom (seed?)",
			);
			oppsummerOgAvslutt({
				...krav,
				g: false,
				a: false,
				b: false,
				c: false,
				d: false,
			});
			return;
		}

		// ---------- (g) core-geo mot faktiske hexverdier + PostGIS-fasit ----------
		const medGeo = data.produsenter.filter(
			(p) => typeof p.lokasjon_geo === "string" && p.lokasjon_geo.length > 0,
		);
		const geoPerId = new Map();
		{
			const gFeil = [];
			if (medGeo.length === 0)
				gFeil.push("ingen produsent har lokasjon_geo etter (p) — uventet");
			else {
				const fasit = await medPg(async (pg) => {
					const r = await pg.query(
						`select id,
						        st_y(lokasjon_geo::geometry)::float8 as lat,
						        st_x(lokasjon_geo::geometry)::float8 as lon
						 from public.produsent_katalog
						 where lokasjon_geo is not null`,
					);
					return new Map(r.rows.map((rad) => [rad.id, rad]));
				});
				const res = kjørCoreGeo(medGeo.map((p) => p.lokasjon_geo));
				if (res.feil) gFeil.push(res.feil);
				else {
					medGeo.forEach((p, i) => {
						const parsed = res.data[i];
						const f = fasit.get(p.id);
						if (!parsed || !f)
							gFeil.push(`${p.navn}: parse=null eller mangler fasit`);
						else if (
							Math.abs(parsed.lat - f.lat) > 1e-9 ||
							Math.abs(parsed.lon - f.lon) > 1e-9
						)
							gFeil.push(
								`${p.navn}: core (${parsed.lat},${parsed.lon}) != PostGIS (${f.lat},${f.lon})`,
							);
						else geoPerId.set(p.id, parsed);
					});
					const [nullRes, søppelRes] = res.data.slice(-2);
					if (nullRes !== null || søppelRes !== null)
						gFeil.push(
							"null/ikke-hex input gir ikke null (ærlig fallback brutt)",
						);
				}
			}
			logg(
				"CORE",
				gFeil.length === 0,
				"(g) lokasjonTilLatLon == PostGIS st_y/st_x for faktiske view-hexverdier",
				gFeil.length
					? gFeil.join(" | ")
					: `${medGeo.length} produsenter verifisert (±1e-9); null-input → null`,
			);
			krav.g = gFeil.length === 0;
		}

		// ---------- (a)+(b)+(c)+(d) per produsent ----------
		const produktPerId = new Map(data.produkter.map((p) => [p.id, p]));
		const partierPerProdusent = new Map();
		for (const parti of data.partier) {
			const produkt = produktPerId.get(parti.produkt_id);
			if (!produkt) continue;
			if (!partierPerProdusent.has(produkt.produsent_id))
				partierPerProdusent.set(produkt.produsent_id, []);
			partierPerProdusent.get(produkt.produsent_id).push({ parti, produkt });
		}

		const aFeil = [];
		const bFeil = [];
		const cFeil = [];
		const dFeil = [];

		for (const p of data.produsenter) {
			const res = curl(`${basisUrl}/produsent/${p.id}`);
			if (!res.ok) {
				const melding = `${p.navn}: /produsent/${p.id} → HTTP ${res.status}`;
				aFeil.push(melding);
				bFeil.push(melding);
				cFeil.push(melding);
				dFeil.push(melding);
				continue;
			}
			const html = normaliserHtml(res.body);

			// (a) gårdsnavn + sted + region + historie i rå HTML
			if (!html.includes(p.navn))
				aFeil.push(`${p.navn}: gårdsnavn ikke i HTML`);
			if (p.sted && !html.includes(p.sted))
				aFeil.push(`${p.navn}: sted «${p.sted}» ikke i HTML`);
			if (!p.region)
				aFeil.push(
					`${p.navn}: region mangler i viewet (nedslagsfelt ikke knyttet)`,
				);
			else if (!html.includes(p.region))
				aFeil.push(
					`${p.navn}: region «${p.region}» (fra nedslagsfelt) ikke i HTML`,
				);
			const historie = (p.historie || "").trim();
			if (!historie) aFeil.push(`${p.navn}: historie mangler i DB (seed)`);
			else {
				if (!html.includes(historie))
					aFeil.push(`${p.navn}: full historie ikke i HTML`);
				const kort = kortHistorie(historie).trim();
				if (!html.includes(kort))
					aFeil.push(`${p.navn}: avledet kort_historie ikke i HTML`);
			}
			if (p.grunnlagt) {
				const år = String(new Date(p.grunnlagt).getFullYear());
				if (!html.includes(`siden ${år}`))
					aFeil.push(`${p.navn}: «siden ${år}» (grunnlagt) ikke i HTML`);
			}

			// (b) partiliste (samme anon-RLS-utvalg som siden)
			const partier = partierPerProdusent.get(p.id) || [];
			if (partier.length === 0) {
				if (!html.includes("Ingen aktive partier akkurat nå."))
					bFeil.push(`${p.navn}: tom-tilstand for partiliste mangler`);
			} else {
				for (const { parti, produkt } of partier) {
					if (!html.includes(`/vare/${parti.id}`))
						bFeil.push(`${p.navn}: lenke /vare/${parti.id} mangler`);
					if (!html.includes(produkt.navn))
						bFeil.push(`${p.navn}: produktnavn «${produkt.navn}» mangler`);
				}
			}

			// (c) kart-pin + JSON-LD-geo
			const ld = lesLdJson(res.body);
			const lokal = ld.find((x) => x && x["@type"] === "LocalBusiness");
			if (!lokal) cFeil.push(`${p.navn}: LocalBusiness JSON-LD mangler`);
			const geo = geoPerId.get(p.id);
			if (geo) {
				const pin = `${geo.lat.toFixed(3)}, ${geo.lon.toFixed(3)}`;
				if (!html.includes(pin))
					cFeil.push(`${p.navn}: kart-pin «${pin}» (core-avledet) ikke i HTML`);
				if (lokal) {
					const g = lokal.geo || {};
					if (g.latitude !== geo.lat || g.longitude !== geo.lon)
						cFeil.push(
							`${p.navn}: JSON-LD GeoCoordinates != core-avledet lat/lon`,
						);
					if (
						p.region &&
						lokal.address &&
						lokal.address.addressRegion !== p.region
					)
						cFeil.push(`${p.navn}: JSON-LD addressRegion != ${p.region}`);
				}
			} else if (lokal && lokal.geo) {
				cFeil.push(
					`${p.navn}: JSON-LD har geo uten lokasjon_geo i DB (gjettet)`,
				);
			}

			// (d) SEO-URL via core-slug
			const slug = slugifyNavn(p.navn);
			const kanonisk = `https://kortreist.store/produsent/${slug}--${p.id}`;
			if (!res.body.includes(`rel="canonical" href="${kanonisk}"`))
				dFeil.push(`${p.navn}: canonical != ${kanonisk}`);
			const slugRes = curl(`${basisUrl}/produsent/${slug}--${p.id}`);
			if (!slugRes.ok)
				dFeil.push(`${p.navn}: slug-URL → HTTP ${slugRes.status}`);
			else if (!normaliserHtml(slugRes.body).includes(p.navn))
				dFeil.push(`${p.navn}: slug-URL viser ikke gårdsnavnet`);
		}

		// (d) ingen mock: mock-katalogens id-er svarer 404
		const mockRes = curl(`${basisUrl}/produsent/prod-stikle`, "404");
		if (!mockRes.ok)
			dFeil.push(
				`mock-id prod-stikle → HTTP ${mockRes.status} (forventet 404)`,
			);

		logg(
			"RUNTIME",
			aFeil.length === 0,
			"(a) gårdsnavn + sted + region (nedslagsfelt) + historie/kort_historie i curl-HTML",
			aFeil.length
				? aFeil.join(" | ")
				: `${data.produsenter.length} produsenter OK`,
		);
		krav.a = aFeil.length === 0;

		logg(
			"RUNTIME",
			bFeil.length === 0,
			"(b) partiliste matcher anon-RLS-utvalget (lenker + produktnavn)",
			bFeil.length
				? bFeil.slice(0, 12).join(" | ") +
						(bFeil.length > 12 ? ` … +${bFeil.length - 12}` : "")
				: `${data.partier.length} pakkede partier dekket`,
		);
		krav.b = bFeil.length === 0;

		logg(
			"RUNTIME",
			cFeil.length === 0,
			"(c) kart-pin (core-avledet lat/lon) + LocalBusiness JSON-LD geo/region",
			cFeil.length
				? cFeil.join(" | ")
				: `${geoPerId.size} produsenter med geo verifisert`,
		);
		krav.c = cFeil.length === 0;

		logg(
			"RUNTIME",
			dFeil.length === 0,
			"(d) SEO-URL via core-slug (canonical + slug-rute) + mock-id → 404",
			dFeil.length
				? dFeil.join(" | ")
				: "canonical/slug-rute OK; ingen mock-lesing",
		);
		krav.d = dFeil.length === 0;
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
		console.log(
			"verify-WEB-T07: ALLE KRAV PASSERER (s1, p, g, a, b, c, d) — exit 0",
		);
		process.exit(0);
	}
	console.log(`verify-WEB-T07: FEILENDE KRAV: ${feilende.join(", ")} — exit 1`);
	process.exit(1);
}

hoved().catch((e) => {
	console.error("verify-WEB-T07: uventet feil:", e);
	process.exit(1);
});
