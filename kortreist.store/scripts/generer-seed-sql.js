#!/usr/bin/env node
/**
 * generer-seed-sql.js — WEB-T00: genererer supabase/seed.sql fra appens
 * kanoniske seed-kilde, slik at `supabase db reset` reseeder LOKAL stack med
 * NØYAKTIG samme datasett som den hostede instansen (samme produkter, priser,
 * produsenter og forsøkspersoner) — uten manuell seed-kjøring.
 *
 * Kilder (porteres trofast, endres IKKE):
 *   - byggepakke/scripts/seed-data.js   (130 varer, 13 kategorier × 10,
 *     PRISER per produkt, TEMP_SONE, produsent-/kunde-metadata — selv
 *     dokumentert fra Kortreist_Seed_varer.md / spec/04-seed-varer.md)
 *   - apps/mobil/assets/seed/_metadata.jsonl (bilde→produkt-kobling +
 *     Pexels-attribusjon, skrevet av byggepakke/scripts/hent-seed-bilder.js)
 *   - scripts/lokal-forsokspersoner.js  (faste auth-UUID-er + LOKALT
 *     test-passord-fixture — aldri hosted-passordet)
 *
 * Trofast portering av byggepakke/scripts/seed.js sin oppførsel:
 *   - partier opprettes via SAMME DB-RPC `pakk_signer_hendelse_a` som appen
 *     bruker (parti + sporingspost sekvens 1 + HACCP + salgsbilag-mal atomisk),
 *     med request.jwt.claims satt per bonde slik at eierskaps-sjekken i RPC-en
 *     håndheves — ingen klientside-/SQL-reimplementasjon av Hendelse A.
 *   - mengde = 10 + ((i*3) % 21) per produkt (i = bondens produktindeks).
 *   - pris fra PRISER-tabellen (kaster hvis oppslag mangler).
 *   - holdbarhet = current_date + 90, temp-sone fra TEMP_SONE, signatur 'seed',
 *     mva 0.150, selger_av_rekord 'produsent'.
 *   - kvalitetsklasse: reddet_mat → E + rescue_story; Oles 3 første
 *     syltetøy + 3 første frukt/bær → B; resten A. (seed.js settOleKvalitetsklasser)
 *   - bilde_url → delt Storage-bucket «seed» (lastes automatisk fra
 *     apps/mobil/assets/seed via supabase/seed-bilder ved db reset);
 *     bilde_meta = {kilde, er_demo, fotograf, fotograf_url, lisens} som
 *     hent-seed-bilder.js skrev til hosted.
 *
 * WEB-T29 (re-klynging til ett nedslagsfelt, kanon §18.5 / byggespec §10):
 *   - seeder Larvik/iVekst-feltet fra packages/core/geo/felt-seed.ts
 *     (LARVIK_FELT_SEED transpileres og leses — verdiene dupliseres ALDRI
 *     her, så seed.sql-raden og felt-seed.ts ikke kan drifte hver sin vei).
 *   - re-lokaliserer ALLE seed-produsenter til Larvik-feltet:
 *     sted/nedslagsfelt_id/lokasjon_geo per produsent + hentested/
 *     lokasjon_geo per parti (= lokale REKO-/iVekst-punkt). Koordinater og
 *     punktnavn er web-mockens Larvik-klynge (packages/core/web/data.ts) —
 *     Stavern Skalldyr (reell) + klyngen flyttes hit per ordren; navn/
 *     historier/id-er/priser/varematrise er UENDRET.
 *
 * Kjør: node scripts/generer-seed-sql.js   (skriver supabase/seed.sql)
 * Les-only mot kildene: ingen filer i assets/seed endres.
 */

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");

const ROT = path.resolve(__dirname, "..");
const SEED_DATA_STI =
	process.env.KORTREIST_SEED_DATA ||
	path.resolve(ROT, "..", "byggepakke", "scripts", "seed-data.js");
const ASSETS_DIR = path.join(ROT, "apps", "mobil", "assets", "seed");
const META_FIL = path.join(ASSETS_DIR, "_metadata.jsonl");
const UT_FIL = path.join(ROT, "supabase", "seed.sql");

const {
	LOKAL_TEST_PASSORD,
	AUTH_BRUKERE,
	STORAGE_BUCKET,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

if (!fs.existsSync(SEED_DATA_STI)) {
	console.error(
		`[generer-seed] FEIL: finner ikke seed-kilden ${SEED_DATA_STI}.\n` +
			"Sett KORTREIST_SEED_DATA til full sti for byggepakke/scripts/seed-data.js.",
	);
	process.exit(1);
}
const { PRODUSENTER, PRODUKTER, prisFor, TEMP_SONE } = require(SEED_DATA_STI);

// ============================================================
// Hjelpere
// ============================================================
function sqlStr(s) {
	return `'${String(s).replace(/'/g, "''")}'`;
}
function sqlJsonb(obj) {
	return `'${JSON.stringify(obj).replace(/'/g, "''")}'::jsonb`;
}
function sqlTextArray(liste) {
	if (!liste || liste.length === 0) return "'{}'::text[]";
	return `array[${liste.map(sqlStr).join(", ")}]::text[]`;
}
function sqlNullableStr(s) {
	return s === null || s === undefined ? "null" : sqlStr(s);
}

// Deterministisk UUID fra navnerom-nøkkel (md5 → 8-4-4-4-12; gyldig
// Postgres-uuid uavhengig av versjonsbits).
function detUuid(nokkel) {
	const h = crypto
		.createHash("md5")
		.update(`kortreist-seed:${nokkel}`)
		.digest("hex");
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

// Slug-funksjon — identisk semantikk som byggepakke/scripts/hent-seed-bilder.js
// (lagSlug): NFD + strip kombinerende tegn, æ→ae/ø→o/å→a, ikke-alfanum → '-'.
function lagSlug(navn, indeks) {
	const ren = String(navn)
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/æ/g, "ae")
		.replace(/ø/g, "o")
		.replace(/å/g, "a")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return `${ren || "vare"}-${String(indeks).padStart(2, "0")}`;
}

// ============================================================
// 0b. Lovpålagt merking — produkt.juridisk_status (jsonb, 0018)
//
// Varematrise §5 håndheves i packages/core/validering.ts; seeden populerer
// feltene mot ENDELIG skjema (WEB-T31 «seed-konsekvens», WEB-T06 leser fra
// DB — aldri mock). Verdiene utledes DETERMINISTISK av den kanoniske
// seed-kilden (navn/opprinnelse i seed-data.js) — ingen nye varer, ingen
// endrede priser:
//   fisk_sjomat: art (navn før komma/parentes), villfanget (fra opprinnelse),
//                fangstomrade (sted i opprinnelse), fangstdato (relativ —
//                settes i SQL som current_date - 2, fersk ved hver reseed)
//   honning:     geografisk_opphav = opprinnelse (gårds-/stedsangivelse)
//   egg:         vektklasse fra navnet (str. L/M, blandet → Blandet str.,
//                ellers Usortert) + opprinnelsesland Norge
//   gronnsaker/frukt_baer: opprinnelsesland Norge (alle seed-varer er norske)
//   øvrige kategorier: ingen §5-matrise ennå (byggespec §10) → null
// ============================================================
function juridiskStatusFor(p) {
	switch (p.kategori) {
		case "fisk_sjomat": {
			const art = p.navn.split(/[,(]/)[0].trim();
			const villfanget = /villfanget/i.test(p.opprinnelse || "");
			const fangstomrade = (p.opprinnelse || "").split(",")[0].trim();
			// fangstdato er relativ (som holdbarhet i RPC-kallet) → SQL-uttrykk.
			return {
				sql: `${sqlJsonb({ art, villfanget, fangstomrade })} || jsonb_build_object('fangstdato', (current_date - 2)::text)`,
			};
		}
		case "honning":
			return { sql: sqlJsonb({ geografisk_opphav: p.opprinnelse }) };
		case "egg": {
			let vektklasse = "Usortert";
			if (/blandet/i.test(p.navn)) vektklasse = "Blandet str.";
			else if (/\bL\b/.test(p.navn)) vektklasse = "L";
			else if (/\bM\b/.test(p.navn)) vektklasse = "M";
			return { sql: sqlJsonb({ vektklasse, opprinnelsesland: "Norge" }) };
		}
		case "gronnsaker":
		case "frukt_baer":
			return { sql: sqlJsonb({ opprinnelsesland: "Norge" }) };
		default:
			return { sql: "null" };
	}
}

// ============================================================
// 0c. Verifikasjonsmetadata (0014) — {ordning, ekstern_id, verifisert_dato}
// per produsent, lest av Product/Offer JSON-LD (kanon §3/§17, WEB-T06).
// Alle produsenter: KSL-egenrevisjon som status 'selvdeklarert' (ikke
// register-verifisert — skilles eksplisitt fra 'verifisert', kanon §3).
// Ole (Huseby Gård): Debio-demo som 'verifisert' (økologiske egg-varer) slik
// at begge statusene finnes i datasettet. ekstern_id er tydelig DEMO-merket.
// ============================================================
function verifikasjonerFor(nokkel) {
	const rader = [
		{
			ordning: "ksl",
			ekstern_id: `KSL-DEMO-${nokkel.toUpperCase()}`,
			status: "selvdeklarert",
			kilde_url: null,
			dato_sql: "(current_date - 30)",
		},
	];
	if (nokkel === "ole") {
		rader.push({
			ordning: "debio",
			ekstern_id: "DEBIO-DEMO-963",
			status: "verifisert",
			kilde_url: "https://debio.no",
			dato_sql: "(current_date - 90)",
		});
	}
	return rader;
}

// ============================================================
// 1. Les bilde-metadata (fil → attribusjon)
// ============================================================
const metaPerFil = new Map();
for (const linje of fs.readFileSync(META_FIL, "utf8").split("\n")) {
	if (!linje.trim()) continue;
	const m = JSON.parse(linje);
	metaPerFil.set(m.fil, m);
}

// ============================================================
// 2. Koble hvert produkt til bildefil (samme tellelogikk som
//    hent-seed-bilder.js: per-kategori teller i PRODUKTER-rekkefølge)
// ============================================================
const teller = {};
const bildePerProdukt = new Map(); // `${produsent_nokkel}|${navn}` → {relFil, lagringssti, meta}
const manglendeFiler = [];
for (const p of PRODUKTER) {
	teller[p.kategori] = (teller[p.kategori] || 0) + 1;
	const slug = lagSlug(p.navn, teller[p.kategori]);
	const filNavn = `${slug}.jpg`;
	const relFil = `./assets/seed/${p.kategori}/${filNavn}`;
	const diskSti = path.join(ASSETS_DIR, p.kategori, filNavn);
	if (!fs.existsSync(diskSti)) {
		manglendeFiler.push(diskSti);
		continue;
	}
	bildePerProdukt.set(`${p.produsent_nokkel}|${p.navn}`, {
		lagringssti: `${p.kategori}/${filNavn}`,
		meta: metaPerFil.get(relFil) || null,
	});
}
if (manglendeFiler.length > 0) {
	console.error(
		`[generer-seed] FEIL: ${manglendeFiler.length} forventede bildefiler mangler i ${ASSETS_DIR}:`,
	);
	for (const f of manglendeFiler.slice(0, 10)) console.error(`  - ${f}`);
	process.exit(1);
}

// ============================================================
// 3. Bygg SQL
// ============================================================
const KARI = AUTH_BRUKERE.find((b) => b.nokkel === "kari");
const authPerNokkel = new Map(AUTH_BRUKERE.map((b) => [b.nokkel, b]));

// ============================================================
// WEB-T29: Larvik-feltet + geografisk re-klynging av produsentene
// ============================================================
// Felt-raden leses fra packages/core/geo/felt-seed.ts (LARVIK_FELT_SEED) —
// transpilert med repoets typescript (samme mønster som verify-WEB-T26).
// Eneste kilde; seed.sql-raden og core-konstanten KAN ikke drifte.
function lastFeltSeed() {
	const ts = require(path.join(ROT, "node_modules", "typescript"));
	const kilde = fs.readFileSync(
		path.join(ROT, "packages", "core", "geo", "felt-seed.ts"),
		"utf8",
	);
	const utTekst = ts.transpileModule(kilde, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2020,
		},
		fileName: "felt-seed.ts",
	}).outputText;
	const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "generer-seed-felt-"));
	const mål = path.join(tmp, "felt-seed.js");
	fs.writeFileSync(mål, utTekst);
	const { LARVIK_FELT_SEED } = require(mål);
	fs.rmSync(tmp, { recursive: true, force: true });
	return LARVIK_FELT_SEED;
}
const FELT_SEED = lastFeltSeed();
// Felt-id-en havner i region-cookien (T26) og valideres der med z.uuid()
// (strikt RFC 4122: versjons-/variantbits). detUuid er kun Postgres-gyldig;
// for feltet justeres derfor versjon→4 og variant→8 deterministisk.
// Eksisterende produsent-/produkt-id-er røres IKKE (behold id-er, T29).
function detUuidV4(nokkel) {
	const u = detUuid(nokkel);
	return `${u.slice(0, 14)}4${u.slice(15, 19)}8${u.slice(20)}`;
}
const FELT_ID = detUuidV4("nedslagsfelt:larvik");

// Geografisk plassering per produsent-nøkkel (T29). ALLE seed-produsenter
// ligger i Larvik-feltet. Kilder (ingen web-oppslag, ingen estimering):
//   * sted/lat/lon/hentested: web-mockens Larvik-klynge
//     (packages/core/web/data.ts — produsent-lat/lon + parti-hentested med
//     hentested_lat/lon), som per ordren/kanon §18.5 flyttes til delt seed.
//   * ole → Tjølling: spec/04-seed-varer.md (produsent-tilordning:
//     «Huseby Gård (Ole) — Husebyveien 70, 3280 Tjølling») + mock-identiteten
//     Huseby Gård (identisk navn) med REKO-punktet Tjøllingvollen.
//   * fisk → Stavern: mock-identiteten Stavern Skalldyr (reell kilde,
//     flyttes eksplisitt per ordren) — klyngens sjømat-punkt, hentested
//     Dampskipskaia.
//   * kjott → Helgeroa: klyngens kjøtt-identitet (Haugen Sauegård,
//     Brunlanesheia ved Helgeroa).
//   * meieri → Hvarnes: klyngens meieri-identitet (Sæter Seterysteri).
//   * bakeri → Kvelde: ingen bakst-identitet i mocken; Kvelde-punktet er
//     ledig (mockens honning-identitet dekkes av ole i seeden).
//   * drikke → Larvik (torg): siste ledige klyngepunkt (Myrvang-posisjonen).
// Hentested = lokalt REKO-/iVekst-punkt; parti.lokasjon_geo = punktets
// koordinat (hentested_lat/lon avledes i core fra lokasjon_geo, 0017/§18.3).
// Mock-navn/-historier flyttes IKKE: seed-produsentenes navn/historier/id-er
// beholdes uendret (kun geografien re-plasseres).
const GEO_PER_NOKKEL = {
	ole: {
		sted: "Tjølling",
		lat: 59.066,
		lon: 10.116,
		hentested: "REKO Larvik — Tjøllingvollen",
		hentested_lat: 59.066,
		hentested_lon: 10.116,
	},
	fisk: {
		sted: "Stavern",
		lat: 59.001,
		lon: 10.035,
		hentested: "Dampskipskaia, Stavern",
		hentested_lat: 59.001,
		hentested_lon: 10.035,
	},
	kjott: {
		sted: "Helgeroa",
		lat: 58.99,
		lon: 9.86,
		hentested: "REKO Larvik — Helgeroa",
		hentested_lat: 58.99,
		hentested_lon: 9.86,
	},
	meieri: {
		sted: "Hvarnes",
		lat: 59.32,
		lon: 9.93,
		hentested: "REKO Larvik — Hvarnes",
		hentested_lat: 59.32,
		hentested_lon: 9.93,
	},
	bakeri: {
		sted: "Kvelde",
		lat: 59.232,
		lon: 10.001,
		hentested: "REKO Larvik — Kvelde",
		hentested_lat: 59.232,
		hentested_lon: 10.001,
	},
	drikke: {
		sted: "Larvik",
		lat: 59.054,
		lon: 10.029,
		hentested: "REKO Larvik — Larvik torg",
		hentested_lat: 59.054,
		hentested_lon: 10.029,
	},
};

/** PostGIS-geography-punkt på etablert innsettingsform (samme mønster som
 *  verify-WEB-T25: st_setsrid(st_makepoint(lon, lat), 4326)::geography). */
function sqlGeoPunkt(lat, lon) {
	return `st_setsrid(st_makepoint(${lon}, ${lat}), 4326)::geography`;
}

const linjer = [];
function ut(s) {
	linjer.push(s);
}

ut(`-- supabase/seed.sql — GENERERT av scripts/generer-seed-sql.js (WEB-T00).
-- IKKE rediger for hånd — regenerer med: node scripts/generer-seed-sql.js
--
-- Gjenskaper appens seed-datasett LOKALT (samme som hosted instans):
--   * ${PRODUKTER.length} produkter i ${Object.keys(teller).length} kategorier (Kortreist_Seed_varer.md / spec/04-seed-varer.md)
--   * ${PRODUSENTER.length} produsenter: Huseby Gård (ole@bonde.no) + 5 syntetiske *@seed.kortreist.test
--   * 1 nedslagsfelt «${FELT_SEED.navn}» (${FELT_SEED.kopano_partner}) fra packages/core/geo/felt-seed.ts —
--     ALLE produsenter i feltet med sted/nedslagsfelt_id/lokasjon_geo, og
--     hvert parti med hentested (lokalt REKO-/iVekst-punkt) + lokasjon_geo
--     (WEB-T29, kanon §18.5: lokal matching — ikke spredning over fylker)
--   * kunde kari@kunde.no
--   * 1 parti per produkt via DB-RPC pakk_signer_hendelse_a (Hendelse A: parti +
--     sporingspost + HACCP + salgsbilag-mal atomisk) — klasse A/B/E + rescue_story
--   * produkt.bilde_url → delt Storage-bucket «${STORAGE_BUCKET}» (seedes automatisk fra
--     apps/mobil/assets/seed via supabase/seed-bilder, config.toml [storage.buckets.${STORAGE_BUCKET}])
--
-- KUN LOKAL UTVIKLING: kjøres av \`supabase db reset\` (config.toml [db.seed]).
-- Passordet under er et lokalt test-fixture (scripts/lokal-forsokspersoner.js),
-- IKKE hosted-passordet. Idempotensvakt: hopper over alt hvis ole@bonde.no finnes.

do $seed$
begin
  -- Idempotensvakt: kjør aldri dobbelt (og aldri mot en database som allerede
  -- har forsøkspersonene — f.eks. hosted).
  if exists (select 1 from auth.users where email = 'ole@bonde.no') then
    raise notice '[seed] ole@bonde.no finnes allerede — hopper over seeding';
    return;
  end if;

  -- ==========================================================
  -- 1. Forsøkspersoner: auth.users + auth.identities
  --    (trigger trg_handle_new_auth_user oppretter public.bruker)
  -- ==========================================================
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values`);

const userRows = AUTH_BRUKERE.map(
	(b) =>
		`    ('00000000-0000-0000-0000-000000000000', '${b.auth_uuid}', 'authenticated', 'authenticated', ${sqlStr(b.epost)}, extensions.crypt(${sqlStr(LOKAL_TEST_PASSORD)}, extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now(), '', '', '', '')`,
);
ut(userRows.join(",\n") + ";");

ut(`
  insert into auth.identities (
    provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at
  ) values`);
const identRows = AUTH_BRUKERE.map(
	(b) =>
		`    ('${b.auth_uuid}', '${b.auth_uuid}', ${sqlJsonb({
			sub: b.auth_uuid,
			email: b.epost,
			email_verified: true,
			phone_verified: false,
		})}, 'email', now(), now(), now())`,
);
ut(identRows.join(",\n") + ";");

ut(`
  -- Roller + er_seed på bruker-radene (speiler seed.js: sett_min_rolle + er_seed)`);
for (const b of AUTH_BRUKERE) {
	ut(
		`  update public.bruker set rolle = ${sqlTextArray(b.roller)}, er_seed = ${b.er_seed} where auth_user_id = '${b.auth_uuid}';`,
	);
}

// ----------------------------------------------------------
// WEB-T29: nedslagsfeltet Larvik/iVekst (0016) — FØR produsentene
// (produsent.nedslagsfelt_id er FK hit). Verdier fra LARVIK_FELT_SEED
// (packages/core/geo/felt-seed.ts) — aldri duplisert her.
// ----------------------------------------------------------
ut(`
  -- ==========================================================
  -- Nedslagsfelt: ${FELT_SEED.navn}/${FELT_SEED.kopano_partner} (T29 — kilde:
  -- packages/core/geo/felt-seed.ts LARVIK_FELT_SEED; alle seed-produsenter
  -- plasseres i dette feltet, kanon §18.5 / byggespec §10)
  -- ==========================================================
  insert into public.nedslagsfelt (
    id, navn, kopano_partner, region, kommuner, postnr_prefiks,
    senterpunkt, radius_km
  ) values (
    '${FELT_ID}',
    ${sqlStr(FELT_SEED.navn)},
    ${sqlNullableStr(FELT_SEED.kopano_partner)},
    ${sqlNullableStr(FELT_SEED.region)},
    ${sqlTextArray(FELT_SEED.kommuner)},
    ${sqlTextArray(FELT_SEED.postnr_prefiks)},
    ${FELT_SEED.senterpunkt === null ? "null" : `${sqlStr(FELT_SEED.senterpunkt)}::geography`},
    ${FELT_SEED.radius_km === null ? "null" : FELT_SEED.radius_km}
  );`);

// ----------------------------------------------------------
// Per produsent: produsent-rad + produkter + partier via RPC
// ----------------------------------------------------------
const olePartiplan = { syltetoy: [], frukt_baer: [], reddet: [] };

for (const meta of PRODUSENTER) {
	const auth = authPerNokkel.get(meta.nokkel);
	if (!auth) {
		console.error(
			`[generer-seed] FEIL: produsent-nøkkel «${meta.nokkel}» mangler i lokal-forsokspersoner.js`,
		);
		process.exit(1);
	}
	if (auth.epost !== meta.epost) {
		console.error(
			`[generer-seed] FEIL: e-post-avvik for «${meta.nokkel}»: ${auth.epost} ≠ ${meta.epost}`,
		);
		process.exit(1);
	}
	const produsentId = detUuid(`produsent:${meta.nokkel}`);
	const geo = GEO_PER_NOKKEL[meta.nokkel];
	if (!geo) {
		console.error(
			`[generer-seed] FEIL: produsent-nøkkel «${meta.nokkel}» mangler i GEO_PER_NOKKEL (T29: alle seed-produsenter SKAL ligge i Larvik-feltet)`,
		);
		process.exit(1);
	}

	ut(`
  -- ==========================================================
  -- Produsent: ${meta.navn} (${meta.nokkel} → ${meta.epost})
  -- T29: ${geo.sted} (Larvik-feltet) — hentested «${geo.hentested}»
  -- ==========================================================
  perform set_config('request.jwt.claims', ${sqlStr(
		JSON.stringify({ sub: auth.auth_uuid, role: "authenticated" }),
	)}, false);

  insert into public.produsent (
    id, bruker_id, navn, historie, tags, er_seed,
    mattilsynet_registrert, kvalitetsklasse_tillatelser, status, sted,
    nedslagsfelt_id, lokasjon_geo
  ) values (
    '${produsentId}',
    (select id from public.bruker where auth_user_id = '${auth.auth_uuid}'),
    ${sqlStr(meta.navn)},
    ${sqlStr(meta.historie)},
    ${sqlTextArray(meta.tags)},
    ${meta.er_seed},
    true,
    '{A,B,E}'::text[],
    'aktiv',
    ${sqlStr(geo.sted)},
    '${FELT_ID}',
    ${sqlGeoPunkt(geo.lat, geo.lon)}
  );`);

	// Verifikasjonsmetadata (0014): {ordning, ekstern_id, verifisert_dato}
	// per produsent — agent-lesbar attributtgraf (§3/§17, WEB-T06).
	for (const v of verifikasjonerFor(meta.nokkel)) {
		ut(`  insert into public.verifikasjonsmetadata (
    id, eier_type, eier_id, ordning, ekstern_id, verifisert_dato, kilde_url, status
  ) values (
    '${detUuid(`verif:${meta.nokkel}:${v.ordning}`)}', 'produsent', '${produsentId}',
    ${sqlStr(v.ordning)}, ${sqlStr(v.ekstern_id)}, ${v.dato_sql},
    ${sqlNullableStr(v.kilde_url)}, ${sqlStr(v.status)}
  );`);
	}

	const mineProdukter = PRODUKTER.filter(
		(p) => p.produsent_nokkel === meta.nokkel,
	);
	for (let i = 0; i < mineProdukter.length; i++) {
		const p = mineProdukter[i];
		const produktId = detUuid(`produkt:${meta.nokkel}:${p.kategori}:${p.navn}`);
		const bilde = bildePerProdukt.get(`${meta.nokkel}|${p.navn}`);
		const bildeUrl = `${LOKAL_API_URL}/storage/v1/object/public/${STORAGE_BUCKET}/${bilde.lagringssti}`;
		const bildeMeta = {
			kilde: "pexels",
			er_demo: true,
			fotograf: (bilde.meta && bilde.meta.fotograf) || "Ukjent",
			fotograf_url: (bilde.meta && bilde.meta.fotograf_url) || null,
			lisens: "Pexels",
		};
		const mengde = 10 + ((i * 3) % 21); // seed.js: oprettParti(..., indeks)
		const pris = prisFor(p); // kaster hvis PRISER mangler oppslag
		const temp = TEMP_SONE[p.kategori] || "kjøl";

		const juridisk = juridiskStatusFor(p);
		ut(`
  -- ${p.navn} (${p.kategori}, ${pris} kr/${p.enhet})
  insert into public.produkt (
    id, produsent_id, navn, kategori, enhet, naering, allergener,
    oppbevaring, opprinnelse, bilde_url, bilde_meta, juridisk_status
  ) values (
    '${produktId}', '${produsentId}', ${sqlStr(p.navn)}, ${sqlStr(p.kategori)}, ${sqlStr(p.enhet)},
    ${sqlJsonb(p.naering || {})}, ${sqlTextArray(p.allergener || [])},
    ${sqlNullableStr(p.oppbevaring ?? null)}, ${sqlNullableStr(p.opprinnelse ?? null)},
    ${sqlStr(bildeUrl)}, ${sqlJsonb(bildeMeta)}, ${juridisk.sql}
  );
  perform public.pakk_signer_hendelse_a(
    '${produktId}'::uuid, 'A', ${mengde}, 'produsent',
    (current_date + 90), ${pris}, ${sqlStr(temp)}, 'seed', 0.150, null
  );`);

		// Klasseplan for Ole (samme utvalg som seed.js settOleKvalitetsklasser).
		if (meta.nokkel === "ole") {
			if (p.kategori === "reddet_mat") {
				olePartiplan.reddet.push({ produktId, rescue_story: p.rescue_story });
			} else if (
				p.kategori === "syltetoy_konserves" &&
				olePartiplan.syltetoy.length < 3
			) {
				olePartiplan.syltetoy.push(produktId);
			} else if (
				p.kategori === "frukt_baer" &&
				olePartiplan.frukt_baer.length < 3
			) {
				olePartiplan.frukt_baer.push(produktId);
			}
		}
	}

	// T29: hentested (lesbart lokalt REKO-/iVekst-punkt, 0017) + lokasjon_geo
	// (punktets koordinat — hentested_lat/lon avledes i core, §18.3) på alle
	// bondens partier. RPC-en eier parti-opprettelsen; hentested settes
	// etterpå med samme UPDATE-mønster som kvalitetsklassene.
	ut(`
  -- T29: hentested for ${meta.navn} sine partier → «${geo.hentested}»
  update public.parti p
     set hentested = ${sqlStr(geo.hentested)},
         lokasjon_geo = ${sqlGeoPunkt(geo.hentested_lat, geo.hentested_lon)}
    from public.produkt k
   where k.id = p.produkt_id and k.produsent_id = '${produsentId}';`);
}

// ----------------------------------------------------------
// Oles kvalitetsklasser (seed.js settOleKvalitetsklasser):
// reddet mat → E + rescue_story; 3 syltetøy + 3 frukt/bær → B; resten A.
// ----------------------------------------------------------
ut(`
  -- ==========================================================
  -- Oles kvalitetsklasser (klasse E for reddet mat, B for 3+3, A ellers)
  -- ==========================================================`);
for (const r of olePartiplan.reddet) {
	ut(
		`  update public.parti set kvalitetsklasse = 'E', rescue_story = ${sqlStr(r.rescue_story)} where produkt_id = '${r.produktId}';`,
	);
}
const bListe = [...olePartiplan.syltetoy, ...olePartiplan.frukt_baer];
ut(
	`  update public.parti set kvalitetsklasse = 'B' where produkt_id in (${bListe.map((id) => `'${id}'`).join(", ")});`,
);

// Rabatt-referanse (0017/WEB-T06): klasse B/E er ukurant/reddet — selges med
// rabatt mot ordinær pris (kanon §3 Parti: «Klasse 2 (ukurant) → rabatt …
// driver matsvinn-motoren»). ordinaer_pris = pris/0,75 → 25 % utledet rabatt
// i core (rabattProsent). Klasse A beholder null (ingen rabattvisning).
ut(`
  -- Ordinær pris (rabatt-referanse) for ukurant/reddet (klasse B/E)
  update public.parti
     set ordinaer_pris = round(pris_grunnlag / 0.75, 2)
   where kvalitetsklasse in ('B', 'E') and pris_grunnlag is not null;`);

ut(`
  -- Rydd auth-kontekst etter seeding.
  perform set_config('request.jwt.claims', '', false);

  raise notice '[seed] OK: % produkter, % produsenter, % forsøkspersoner, % nedslagsfelt',
    (select count(*) from public.produkt),
    (select count(*) from public.produsent),
    (select count(*) from public.bruker),
    (select count(*) from public.nedslagsfelt);
end
$seed$;
`);

// ============================================================
// 4. Skriv fil + oppsummering
// ============================================================
const sql = linjer.join("\n");
if (sql.includes("$seed$", sql.indexOf("$seed$") + 6)) {
	// kun sanity: dollar-quoting kan ikke kollidere med innholdet
	const forekomster = sql.split("$seed$").length - 1;
	if (forekomster !== 2) {
		console.error(
			`[generer-seed] FEIL: dollar-quote-tag $seed$ forekommer ${forekomster} ganger (forventet 2)`,
		);
		process.exit(1);
	}
}
fs.writeFileSync(UT_FIL, sql);

const perKategori = {};
for (const p of PRODUKTER)
	perKategori[p.kategori] = (perKategori[p.kategori] || 0) + 1;

console.log(`[generer-seed] skrev ${UT_FIL}`);
console.log(
	`[generer-seed] ${PRODUKTER.length} produkter, ${PRODUSENTER.length} produsenter + kari, bucket «${STORAGE_BUCKET}»`,
);
console.log(
	`[generer-seed] nedslagsfelt «${FELT_SEED.navn}» (${FELT_SEED.kopano_partner}), radius ${FELT_SEED.radius_km} km — produsent-plassering: ${Object.entries(
		GEO_PER_NOKKEL,
	)
		.map(([n, g]) => `${n}→${g.sted}`)
		.join(", ")}`,
);
for (const [kat, n] of Object.entries(perKategori))
	console.log(`[generer-seed]   ${kat}: ${n}`);
console.log(
	`[generer-seed] klasse-plan: E=${olePartiplan.reddet.length}, B=${bListe.length}, A=${PRODUKTER.length - olePartiplan.reddet.length - bListe.length}`,
);
console.log(`[generer-seed] kari: ${KARI.epost} (rolle forbruker)`);
