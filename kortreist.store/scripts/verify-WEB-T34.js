#!/usr/bin/env node
/**
 * verify-WEB-T34.js — selv-verifisering for WEB-T34 (RLS-justeringer 0023–0025,
 * juridisk funn #20: produsent-persondata, husholdning_ref, art.17-anonymisering).
 *
 * Sjekker (exit 0 KUN hvis alle fire passerer):
 *  (a) RUNTIME  innlogget bruker B leser IKKE produsent A's telefon/epost/matrikkel/
 *               kontaktperson (0 rader på public.produsent); katalog-viewet
 *               produsent_katalog gir kun ikke-personlige felt (kolonnesett verifisert
 *               mot information_schema; geo grovkornet til 2 desimaler ~1 km, ikke
 *               eksakt posisjon) og er lesbart for anon+authenticated; eier ser
 *               egen rad med persondata; admin ser alle; den åpne policyen
 *               produsent_select_offentlig_navn finnes ikke lenger
 *  (b) RUNTIME  voucher/husholdning_ref: bruker uten kobling/rolle får 0 rader; anon
 *               har ingen tilgang (42501); eier (egen kurv → voucher_id) ser egen;
 *               admin ser alle; ingen skrivepolicy/skrivegrant for authenticated;
 *               SELF-LINK-VERN: bruker B kan IKKE inserte/oppdatere egen kurv med
 *               fremmed voucher_id (42501, kolonne-granulær grant) — og forblir på
 *               0 voucher-rader
 *  (c) RUNTIME  anonymiseringskall (anonymiser_sporingspost_aktor) fjerner aktør-
 *               persondata (aktor_id, signatur, tid_enhet, sted) mens kjeden består:
 *               samme antall rader, byte-identisk parti_id/sekvens/hendelse/tid_server/
 *               prev_hash/post_hash; uautorisert kall avvises (42501); append-only
 *               består (update/delete fra authenticated = 0 rader; ingen UPDATE/
 *               DELETE-policy i pg_policies)
 *  (d) RUNTIME  idempotent: `supabase db reset` x2 gir identisk skjema-fingeravtrykk
 *               (sha256) og 0023/0024/0025 er registrert i schema_migrations
 *
 * RLS-matrise som bevises i (a)/(b): anon, bruker A (eier), bruker B (uten kobling),
 * admin C, service/superuser (oppsett kjøres som superuser via DB_URL).
 *
 * Robusthet: gjenbruker storage-oppstartsrace-retry fra verify-WEB-T31.js.
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T34.js
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROT = path.resolve(__dirname, "..");

// DB-tilkobling: kun fra env (LOKAL_DB_URL), ev. lastet fra gitignored
// .env.local — ingen tilkoblingsstreng i kildekode. Finn lokal verdi med
// `supabase status` (Database URL).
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
		"[verify-WEB-T34] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
}
const DB_URL = lesDbUrl();

const krav = { a: true, b: true, c: true, d: true };
function logg(bokstav, ok, navn, detalj) {
	if (!ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
}

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 10 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

// ---------- pg-hjelpere ----------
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

async function skjemaFingeravtrykk() {
	return medPg(async (k) => {
		const deler = {};
		deler.kolonner = (
			await k.query(
				`select table_name, column_name, data_type, is_nullable, coalesce(column_default,'') as col_default
				 from information_schema.columns where table_schema='public'
				 order by table_name, column_name`,
			)
		).rows;
		deler.views = (
			await k.query(
				`select viewname, definition from pg_views where schemaname='public'
				 order by viewname`,
			)
		).rows;
		deler.funksjoner = (
			await k.query(
				`select p.proname, md5(pg_get_functiondef(p.oid)) as def
				 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
				 where n.nspname='public' and p.prokind='f'
				 order by p.proname, def`,
			)
		).rows;
		deler.policies = (
			await k.query(
				`select tablename, policyname, cmd, coalesce(qual,'') as qual, coalesce(with_check,'') as with_check, roles::text
				 from pg_policies where schemaname='public'
				 order by tablename, policyname`,
			)
		).rows;
		deler.grants = (
			await k.query(
				`select table_name, grantee, privilege_type
				 from information_schema.role_table_grants
				 where table_schema='public' and table_name in ('voucher','produsent_katalog','produsent','sporingspost')
				 order by table_name, grantee, privilege_type`,
			)
		).rows;
		deler.constraints = (
			await k.query(
				`select table_name, constraint_name, constraint_type from information_schema.table_constraints
				 where table_schema='public' order by table_name, constraint_name`,
			)
		).rows;
		const tabeller = (
			await k.query(
				`select tablename from pg_tables where schemaname='public' order by tablename`,
			)
		).rows.map((r) => r.tablename);
		deler.radtall = {};
		for (const t of tabeller) {
			const c = await k.query(`select count(*)::int as n from public."${t}"`);
			deler.radtall[t] = c.rows[0].n;
		}
		const json = JSON.stringify(deler);
		return {
			hash: crypto.createHash("sha256").update(json).digest("hex"),
			antallTabeller: tabeller.length,
		};
	});
}

async function migrasjonsVersjoner() {
	return medPg(async (k) => {
		const r = await k.query(
			`select version from supabase_migrations.schema_migrations order by version`,
		);
		return r.rows.map((x) => x.version);
	});
}

// ---------- storage-helse (samme mønster som verify-WEB-T31.js) ----------
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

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

async function ventPåStorageKlar(maksMs) {
	const status = hentSupabaseStatus();
	if (!status) return false;
	const apiUrl = status.API_URL || "http://127.0.0.1:54321";
	const nøkkel =
		status.SERVICE_ROLE_KEY || status.SECRET_KEY || status.ANON_KEY;
	if (!nøkkel) return false;
	const frist = Date.now() + maksMs;
	while (Date.now() < frist) {
		try {
			const res = await fetch(`${apiUrl}/storage/v1/bucket`, {
				headers: { apikey: nøkkel, Authorization: `Bearer ${nøkkel}` },
				signal: AbortSignal.timeout(5000),
			});
			if (res.ok) return true;
		} catch {
			// oppstart pågår — fortsett å polle
		}
		await pause(2000);
	}
	return false;
}

const STORAGE_RACE_MØNSTER =
	/Error status 502|invalid response was received from the upstream server|storage\/v1\/bucket|supabase_storage_\S+ container is not ready/i;

const MAKS_RESET_FORSØK = 3;

async function reset(navn, forventetApplisert) {
	let siste = null;
	for (let forsøk = 1; forsøk <= MAKS_RESET_FORSØK; forsøk++) {
		const r = kjør(["pnpm", "exec", "supabase", "db", "reset"], {
			timeout: 8 * 60 * 1000,
		});
		const applisert = [
			...r.ut.matchAll(/Applying migration ([^\s.]+\.sql)/g),
		].map((m) => m[1]);
		siste = { ...r, applisert, forsøk };
		if (r.kode === 0) return siste;
		const alleApplisert = applisert.length === forventetApplisert;
		const erStorageRace = alleApplisert && STORAGE_RACE_MØNSTER.test(r.ut);
		if (!erStorageRace || forsøk === MAKS_RESET_FORSØK) return siste;
		console.log(
			`[INFO] ${navn} forsøk ${forsøk}/${MAKS_RESET_FORSØK}: storage-oppstartsrace — venter og retrier`,
		);
		await ventPåStorageKlar(120 * 1000);
		await pause(3000);
	}
	return siste;
}

// ---------- RLS-testhjelpere ----------
/** Kjør fn som gitt auth-bruker (rolle authenticated) i egen transaksjon. */
async function somBruker(k, authUserId, fn) {
	await k.query("begin");
	try {
		await k.query(
			`select set_config('request.jwt.claims', json_build_object('sub', $1::text, 'role', 'authenticated')::text, true)`,
			[authUserId],
		);
		await k.query("set local role authenticated");
		const res = await fn();
		await k.query("commit");
		await k.query("reset role");
		return res;
	} catch (e) {
		await k.query("rollback").catch(() => {});
		await k.query("reset role").catch(() => {});
		throw e;
	}
}

/** Kjør fn som anon (uinnlogget) i egen transaksjon. */
async function somAnon(k, fn) {
	await k.query("begin");
	try {
		await k.query(
			`select set_config('request.jwt.claims', '{"role":"anon"}', true)`,
		);
		await k.query("set local role anon");
		const res = await fn();
		await k.query("commit");
		await k.query("reset role");
		return res;
	} catch (e) {
		await k.query("rollback").catch(() => {});
		await k.query("reset role").catch(() => {});
		throw e;
	}
}

// ---------- hovedløp ----------
async function hoved() {
	const migrasjonsFiler = fs
		.readdirSync(path.join(ROT, "supabase", "migrations"))
		.filter((f) => f.endsWith(".sql"))
		.sort();
	for (const m of [
		"0023_rls_produsent_katalogview.sql",
		"0024_rls_husholdning_ref.sql",
		"0025_sporingspost_aktor_anonymisering.sql",
	]) {
		if (!migrasjonsFiler.includes(m)) {
			logg("a", false, "migrasjonsfil mangler", m);
			avslutt();
		}
	}

	await ventPåStorageKlar(60 * 1000); // stabil starttilstand (best effort)

	// ============================================================
	// Reset #1 — fingeravtrykk + alle runtime-tester
	// ============================================================
	const reset1 = await reset("full reset #1", migrasjonsFiler.length);
	if (reset1.kode !== 0) {
		logg("a", false, "supabase db reset #1", reset1.ut.slice(-3000));
		logg("b", false, "hoppet over", "reset #1 feilet");
		logg("c", false, "hoppet over", "reset #1 feilet");
		logg("d", false, "hoppet over", "reset #1 feilet");
		avslutt();
	}
	const v1 = await migrasjonsVersjoner();
	const fp1 = await skjemaFingeravtrykk();

	// ---------- testdata (som superuser = service-perspektiv) ----------
	const A = "aaaaaaaa-0000-4000-8000-0000000000a1"; // produsent-eier
	const B = "bbbbbbbb-0000-4000-8000-0000000000b1"; // vanlig bruker uten kobling/rolle
	const C = "cccccccc-0000-4000-8000-0000000000c1"; // admin
	const S = "dddddddd-0000-4000-8000-0000000000d1"; // sjåfør/aktør i sporingspost
	const V = "eeeeeeee-0000-4000-8000-0000000000e1"; // voucher-eier (kurv → voucher)

	const TLF = "+47 99 88 77 66";
	const EPOST = "anna@t34-gard.no";
	const MATRIKKEL = "3805-101/2";
	const KONTAKT = "Anna T34 Gård";
	const HUSH = "HUSH-T34-001";

	const ider = await medPg(async (k) => {
		await k.query(
			`insert into auth.users (instance_id, id, aud, role, email) values
			 ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', 'a@t34.no'),
			 ('00000000-0000-0000-0000-000000000000', $2, 'authenticated', 'authenticated', 'b@t34.no'),
			 ('00000000-0000-0000-0000-000000000000', $3, 'authenticated', 'authenticated', 'c@t34.no'),
			 ('00000000-0000-0000-0000-000000000000', $4, 'authenticated', 'authenticated', 's@t34.no'),
			 ('00000000-0000-0000-0000-000000000000', $5, 'authenticated', 'authenticated', 'v@t34.no')`,
			[A, B, C, S, V],
		);
		const bid = {};
		for (const r of (
			await k.query(
				`select id, auth_user_id from public.bruker where auth_user_id = any($1::uuid[])`,
				[[A, B, C, S, V]],
			)
		).rows)
			bid[r.auth_user_id] = r.id;
		await k.query(
			`update public.bruker set rolle = '{forbruker,admin}' where auth_user_id = $1`,
			[C],
		);
		await k.query(
			`update public.bruker set rolle = '{forbruker,sjafor}' where auth_user_id = $1`,
			[S],
		);

		const felt = (
			await k.query(
				`insert into public.nedslagsfelt (navn, kopano_partner, region, kommuner, postnr_prefiks)
				 values ('T34-Larvik', 'iVekst', 'Vestfold', '{Larvik}', '{32}') returning id`,
			)
		).rows[0].id;
		const prod = (
			await k.query(
				`insert into public.produsent
				   (bruker_id, navn, kontaktperson, telefon, epost, orgnr, matrikkel,
				    sted, grunnlagt, historie, bilde_url, tags, nedslagsfelt_id, lokasjon_geo)
				 values ($1, 'T34 Testgård', $2, $3, $4, '999888777', $5,
				    'Tjøllingvollen, Larvik', '1998-05-01', 'Familiegård siden 1998.',
				    'https://example.test/t34.jpg', '{Familiegård}', $6,
				    st_geographyfromtext('SRID=4326;POINT(10.0567 59.0543)'))
				 returning id`,
				[bid[A], KONTAKT, TLF, EPOST, MATRIKKEL, felt],
			)
		).rows[0].id;
		const produkt = (
			await k.query(
				`insert into public.produkt (produsent_id, navn, kategori, enhet)
				 values ($1, 'T34 Egg', 'egg', 'stk') returning id`,
				[prod],
			)
		).rows[0].id;
		const parti = (
			await k.query(
				`insert into public.parti (produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord, pris_grunnlag, sporings_id)
				 values ($1, 'A', 10, 'produsent', 60, 'T34-S1') returning id`,
				[produkt],
			)
		).rows[0].id;
		// Sporingsposter med eksplisitt hash-kjede (lagrede, opake verdier).
		await k.query(
			`insert into public.sporingspost
			   (parti_id, sekvens, hendelse, aktor_id, tid_enhet, sted, signatur, prev_hash, post_hash, qr_ref)
			 values
			   ($1, 1, 'pakket',  $2, now(), st_geographyfromtext('SRID=4326;POINT(10.05 59.05)'), 'sign-S-1', null,     'h1-t34', 'T34-S1'),
			   ($1, 2, 'i_bil',   $2, now(), st_geographyfromtext('SRID=4326;POINT(10.10 59.10)'), 'sign-S-2', 'h1-t34', 'h2-t34', 'T34-S1'),
			   ($1, 3, 'levert',  $2, now(), st_geographyfromtext('SRID=4326;POINT(10.20 59.20)'), 'sign-S-3', 'h2-t34', 'h3-t34', 'T34-S1')`,
			[parti, bid[S]],
		);
		const voucher = (
			await k.query(
				`insert into public.voucher (husholdning_ref, verdi, binding, status)
				 values ($1, 500, 'grønt_forward', 'utstedt') returning id`,
				[HUSH],
			)
		).rows[0].id;
		await k.query(
			`insert into public.kurv (forbruker_id, voucher_id, status)
			 values ($1, $2, 'åpen')`,
			[bid[V], voucher],
		);
		return { bid, felt, prod, produkt, parti, voucher };
	});

	await medPg(async (k) => {
		// ============================================================
		// (a) produsent-persondata + katalog-view
		// ============================================================
		const aFeil = [];
		// a1: gammel åpen policy finnes ikke; eier+admin-policy finnes
		const polProd = (
			await k.query(
				`select policyname, cmd from pg_policies
				 where schemaname='public' and tablename='produsent' and cmd='SELECT'`,
			)
		).rows.map((r) => r.policyname);
		if (polProd.includes("produsent_select_offentlig_navn"))
			aFeil.push("a1: produsent_select_offentlig_navn finnes fortsatt");
		for (const p of ["produsent_select_eier", "produsent_select_admin"])
			if (!polProd.includes(p)) aFeil.push(`a1: policy mangler: ${p}`);
		// a2: B (innlogget, uten eierskap) leser 0 rader fra produsent
		const rB = await somBruker(k, B, () =>
			k.query(`select id, telefon, epost, matrikkel from public.produsent`),
		);
		if (rB.rows.length !== 0)
			aFeil.push(`a2: B ser ${rB.rows.length} produsent-rader (skal være 0)`);
		// a3: anon leser 0 rader fra produsent
		const rAnonProd = await somAnon(k, () =>
			k.query(`select count(*)::int as n from public.produsent`),
		);
		if (rAnonProd.rows[0].n !== 0)
			aFeil.push(`a3: anon ser ${rAnonProd.rows[0].n} produsent-rader`);
		// a4: B leser katalog-view — får raden, med navn/sted/region men UTEN persondata-kolonner
		const rKatB = await somBruker(k, B, () =>
			k.query(`select * from public.produsent_katalog where id = $1`, [
				ider.prod,
			]),
		);
		if (rKatB.rows.length !== 1)
			aFeil.push(`a4: B ser ${rKatB.rows.length} rader i produsent_katalog`);
		else {
			const rad = rKatB.rows[0];
			if (
				rad.navn !== "T34 Testgård" ||
				rad.sted !== "Tjøllingvollen, Larvik" ||
				rad.region !== "Vestfold"
			)
				aFeil.push(`a4: kataloglinje feil innhold: ${JSON.stringify(rad)}`);
			for (const felt of [
				"telefon",
				"epost",
				"matrikkel",
				"kontaktperson",
				"orgnr",
				"bruker_id",
			])
				if (felt in rad)
					aFeil.push(`a4: persondata-felt ${felt} i view-resultat`);
		}
		// a5: view-kolonnesett inneholder ingen persondata-kolonner
		const viewKol = (
			await k.query(
				`select column_name from information_schema.columns
				 where table_schema='public' and table_name='produsent_katalog'`,
			)
		).rows.map((r) => r.column_name);
		const forbudt = [
			"telefon",
			"epost",
			"matrikkel",
			"kontaktperson",
			"orgnr",
			"bruker_id",
			"mattilsynet_registrert",
			"reko_ring",
			"kvalitetsklasse_tillatelser",
		];
		for (const f of forbudt)
			if (viewKol.includes(f)) aFeil.push(`a5: forbudt kolonne i view: ${f}`);
		for (const f of [
			"navn",
			"sted",
			"region",
			"historie",
			"bilde_url",
			"lokasjon_geo",
		])
			if (!viewKol.includes(f))
				aFeil.push(`a5: forventet kolonne mangler i view: ${f}`);
		// a6: anon leser katalog-view
		const rKatAnon = await somAnon(k, () =>
			k.query(
				`select count(*)::int as n from public.produsent_katalog where id=$1`,
				[ider.prod],
			),
		);
		if (rKatAnon.rows[0].n !== 1)
			aFeil.push(`a6: anon ser ${rKatAnon.rows[0].n} i katalog-view`);
		// a9: geo i viewet er GROVKORNET (avrundet til 2 desimaler, ~1 km) —
		// IKKE den eksakte posisjonen fra basistabellen (inn: 10.0567 59.0543).
		const rGeo = await somBruker(k, B, () =>
			k.query(
				`select st_x(lokasjon_geo::geometry) as lon, st_y(lokasjon_geo::geometry) as lat
				 from public.produsent_katalog where id=$1`,
				[ider.prod],
			),
		);
		const eksakt = (
			await k.query(
				`select st_x(lokasjon_geo::geometry) as lon, st_y(lokasjon_geo::geometry) as lat
				 from public.produsent where id=$1`,
				[ider.prod],
			)
		).rows[0];
		const grov = rGeo.rows[0];
		if (!grov || grov.lon !== 10.06 || grov.lat !== 59.05)
			aFeil.push(
				`a9: view-geo ikke avrundet til 2 desimaler: ${JSON.stringify(grov)}`,
			);
		if (grov && grov.lon === eksakt.lon && grov.lat === eksakt.lat)
			aFeil.push(
				`a9: view-geo er identisk med eksakt posisjon (${eksakt.lon}, ${eksakt.lat}) — ingen dataminimering`,
			);
		// a7: eier A ser egen rad med persondata
		const rA = await somBruker(k, A, () =>
			k.query(
				`select telefon, epost, matrikkel, kontaktperson from public.produsent where id=$1`,
				[ider.prod],
			),
		);
		if (
			rA.rows.length !== 1 ||
			rA.rows[0].telefon !== TLF ||
			rA.rows[0].epost !== EPOST ||
			rA.rows[0].matrikkel !== MATRIKKEL
		)
			aFeil.push(
				`a7: eier ser ikke egne persondata: ${JSON.stringify(rA.rows)}`,
			);
		// a8: admin C ser A's rad
		const rC = await somBruker(k, C, () =>
			k.query(`select telefon from public.produsent where id=$1`, [ider.prod]),
		);
		if (rC.rows.length !== 1 || rC.rows[0].telefon !== TLF)
			aFeil.push(
				`a8: admin ser ikke produsent-raden: ${JSON.stringify(rC.rows)}`,
			);
		logg(
			"a",
			aFeil.length === 0,
			"produsent-persondata lukket; katalog-view avgrenset",
			aFeil.length === 0
				? "B/anon: 0 rader på produsent; katalog-view (anon+B) gir navn/sted/region/historie/foto/grovkornet geo (2 desimaler ~1 km, ikke eksakt posisjon) uten telefon/epost/matrikkel/kontaktperson/orgnr/bruker_id; eier ser egne; admin ser alle; åpen policy fjernet"
				: aFeil.join(" | "),
		);

		// ============================================================
		// (b) voucher / husholdning_ref
		// ============================================================
		const bFeil = [];
		// b1: B (uten rolle/kobling) → 0 rader
		const vB = await somBruker(k, B, () =>
			k.query(`select id, husholdning_ref from public.voucher`),
		);
		if (vB.rows.length !== 0)
			bFeil.push(`b1: B ser ${vB.rows.length} voucher-rader (skal være 0)`);
		// b2: anon → ingen tilgang i det hele tatt (grant revoked → 42501)
		try {
			await somAnon(k, () => k.query(`select count(*) from public.voucher`));
			bFeil.push("b2: anon fikk lese voucher (skal være permission denied)");
		} catch (feil) {
			if (feil.code !== "42501")
				bFeil.push(`b2: uventet feilkode ${feil.code}`);
		}
		// b3: eier V (egen kurv → voucher_id) ser egen voucher med husholdning_ref
		const vV = await somBruker(k, V, () =>
			k.query(`select husholdning_ref from public.voucher`),
		);
		if (vV.rows.length !== 1 || vV.rows[0].husholdning_ref !== HUSH)
			bFeil.push(`b3: eier ser ikke egen voucher: ${JSON.stringify(vV.rows)}`);
		// b4: admin C ser voucheren
		const vC = await somBruker(k, C, () =>
			k.query(`select count(*)::int as n from public.voucher`),
		);
		if (vC.rows[0].n !== 1)
			bFeil.push(`b4: admin ser ${vC.rows[0].n} vouchere`);
		// b5: authenticated kan ikke skrive (grant revoked → 42501)
		try {
			await somBruker(k, V, () =>
				k.query(`update public.voucher set status='innløst' where id=$1`, [
					ider.voucher,
				]),
			);
			bFeil.push(
				"b5: eier fikk oppdatere voucher (skal være permission denied)",
			);
		} catch (feil) {
			if (feil.code !== "42501")
				bFeil.push(`b5: uventet feilkode ${feil.code}`);
		}
		try {
			await somBruker(k, B, () =>
				k.query(
					`insert into public.voucher (husholdning_ref, verdi) values ('HACK', 1)`,
				),
			);
			bFeil.push("b5: B fikk inserte voucher");
		} catch (feil) {
			if (feil.code !== "42501")
				bFeil.push(`b5: uventet insert-feilkode ${feil.code}`);
		}
		// b6: ingen skrivepolicyer på voucher
		const vPol = (
			await k.query(
				`select policyname, cmd from pg_policies where schemaname='public' and tablename='voucher'`,
			)
		).rows;
		if (vPol.some((r) => r.cmd !== "SELECT"))
			bFeil.push(`b6: skrivepolicy finnes: ${JSON.stringify(vPol)}`);
		// b7: SELF-LINK-VERN — B kan ikke koble egen kurv til fremmed voucher_id
		// b7.1: insert av egen kurv MED voucher_id avvises (kolonne-grant)
		try {
			await somBruker(k, B, () =>
				k.query(
					`insert into public.kurv (forbruker_id, status, voucher_id) values ($1, 'åpen', $2)`,
					[ider.bid[B], ider.voucher],
				),
			);
			bFeil.push("b7.1: B fikk inserte kurv med fremmed voucher_id");
		} catch (feil) {
			if (feil.code !== "42501")
				bFeil.push(`b7.1: uventet feilkode ${feil.code}`);
		}
		// b7.2: insert av egen kurv UTEN voucher_id går fortsatt fint
		let bKurvId = null;
		try {
			const rIns = await somBruker(k, B, () =>
				k.query(
					`insert into public.kurv (forbruker_id, status) values ($1, 'åpen') returning id`,
					[ider.bid[B]],
				),
			);
			bKurvId = rIns.rows[0].id;
		} catch (feil) {
			bFeil.push(`b7.2: B fikk ikke opprette vanlig kurv: ${feil.message}`);
		}
		// b7.3: update av egen kurv som setter voucher_id avvises (kolonne-grant)
		if (bKurvId) {
			try {
				await somBruker(k, B, () =>
					k.query(`update public.kurv set voucher_id=$1 where id=$2`, [
						ider.voucher,
						bKurvId,
					]),
				);
				bFeil.push("b7.3: B fikk sette voucher_id på egen kurv");
			} catch (feil) {
				if (feil.code !== "42501")
					bFeil.push(`b7.3: uventet feilkode ${feil.code}`);
			}
			// b7.4: vanlig update av egen kurv (uten voucher_id) går fortsatt fint
			try {
				await somBruker(k, B, () =>
					k.query(
						`update public.kurv set hentepunkt='T34-hentested' where id=$1`,
						[bKurvId],
					),
				);
			} catch (feil) {
				bFeil.push(`b7.4: B fikk ikke oppdatere egen kurv: ${feil.message}`);
			}
		}
		// b7.5: B ser fortsatt 0 voucher-rader etter forsøkene
		const vB2 = await somBruker(k, B, () =>
			k.query(`select count(*)::int as n from public.voucher`),
		);
		if (vB2.rows[0].n !== 0)
			bFeil.push(
				`b7.5: B ser ${vB2.rows[0].n} voucher-rader etter self-link-forsøk`,
			);
		logg(
			"b",
			bFeil.length === 0,
			"husholdning_ref lukket (default deny; kun eier + admin)",
			bFeil.length === 0
				? "B: 0 rader; anon: 42501 (grant revoked); eier via egen kurv ser husholdning_ref; admin ser; skriving avvist (42501) og ingen skrivepolicy; self-link-vern: B's insert/update av kurv.voucher_id avvist (42501), vanlig kurv-skriving OK, fortsatt 0 voucher-rader"
				: bFeil.join(" | "),
		);

		// ============================================================
		// (c) art.17-anonymisering på append-only sporingspost
		// ============================================================
		const cFeil = [];
		const før = (
			await k.query(
				`select id, parti_id, sekvens, hendelse, tid_server, coalesce(prev_hash,'') as prev_hash,
				        coalesce(post_hash,'') as post_hash, qr_ref, aktor_id, signatur,
				        tid_enhet, sted::text as sted
				 from public.sporingspost where parti_id=$1 order by sekvens`,
				[ider.parti],
			)
		).rows;
		if (
			før.length !== 3 ||
			!før.every(
				(r) =>
					r.aktor_id === ider.bid[S] &&
					r.signatur !== null &&
					r.tid_enhet !== null &&
					r.sted !== null,
			)
		)
			cFeil.push(`c0: uventet utgangstilstand: ${JSON.stringify(før)}`);
		// c1: uautorisert: B kan ikke anonymisere S
		try {
			await somBruker(k, B, () =>
				k.query(`select public.anonymiser_sporingspost_aktor($1)`, [
					ider.bid[S],
				]),
			);
			cFeil.push("c1: B fikk anonymisere S' poster");
		} catch (feil) {
			if (feil.code !== "42501")
				cFeil.push(`c1: uventet feilkode ${feil.code}`);
		}
		// c2: brukeren selv anonymiserer
		const rAnon = await somBruker(k, S, () =>
			k.query(`select public.anonymiser_sporingspost_aktor($1) as res`, [
				ider.bid[S],
			]),
		);
		const res = rAnon.rows[0].res;
		if (res.anonymisert_antall !== 3)
			cFeil.push(
				`c2: anonymisert_antall=${res.anonymisert_antall} (forventet 3)`,
			);
		// c3: aktør-persondata borte; kjedefelter byte-identiske; ingen rad slettet
		const etter = (
			await k.query(
				`select id, parti_id, sekvens, hendelse, tid_server, coalesce(prev_hash,'') as prev_hash,
				        coalesce(post_hash,'') as post_hash, qr_ref, aktor_id, signatur,
				        tid_enhet, sted::text as sted
				 from public.sporingspost where parti_id=$1 order by sekvens`,
				[ider.parti],
			)
		).rows;
		if (etter.length !== før.length)
			cFeil.push(`c3: radtall endret ${før.length}→${etter.length}`);
		for (let i = 0; i < etter.length; i++) {
			const f = før[i],
				e = etter[i];
			if (e.aktor_id !== null)
				cFeil.push(`c3: sekvens ${e.sekvens}: aktor_id ikke null`);
			if (e.signatur !== null)
				cFeil.push(`c3: sekvens ${e.sekvens}: signatur ikke null`);
			if (e.tid_enhet !== null)
				cFeil.push(`c3: sekvens ${e.sekvens}: tid_enhet ikke null`);
			if (e.sted !== null)
				cFeil.push(`c3: sekvens ${e.sekvens}: sted ikke null`);
			for (const felt of [
				"id",
				"parti_id",
				"sekvens",
				"hendelse",
				"prev_hash",
				"post_hash",
				"qr_ref",
			])
				if (String(e[felt]) !== String(f[felt]))
					cFeil.push(
						`c3: kjedefelt ${felt} endret på sekvens ${f.sekvens}: ${f[felt]} → ${e[felt]}`,
					);
			if (e.tid_server.getTime() !== f.tid_server.getTime())
				cFeil.push(`c3: tid_server endret på sekvens ${f.sekvens}`);
		}
		// c4: kjede-rekkefølgen verifiserbar etter anonymisering: post_hash(n) = prev_hash(n+1)
		for (let i = 0; i + 1 < etter.length; i++)
			if (etter[i].post_hash !== etter[i + 1].prev_hash)
				cFeil.push(
					`c4: kjedebrudd ${etter[i].sekvens}→${etter[i + 1].sekvens}`,
				);
		// c5: idempotent gjenkjøring → 0 rader
		const rAnon2 = await somBruker(k, S, () =>
			k.query(`select public.anonymiser_sporingspost_aktor($1) as res`, [
				ider.bid[S],
			]),
		);
		if (rAnon2.rows[0].res.anonymisert_antall !== 0)
			cFeil.push(
				`c5: gjenkjøring ga ${rAnon2.rows[0].res.anonymisert_antall} (forventet 0)`,
			);
		// c6: append-only består — direkte update/delete fra authenticated biter ikke (0 rader)
		const updS = await somBruker(k, A, () =>
			k.query(
				`update public.sporingspost set hendelse='mottatt' where parti_id=$1 and sekvens=1`,
				[ider.parti],
			),
		);
		if (updS.rowCount !== 0)
			cFeil.push(`c6: update traff ${updS.rowCount} rader (RLS skulle gi 0)`);
		const delS = await somBruker(k, A, () =>
			k.query(`delete from public.sporingspost where parti_id=$1`, [
				ider.parti,
			]),
		);
		if (delS.rowCount !== 0)
			cFeil.push(`c6: delete traff ${delS.rowCount} rader (RLS skulle gi 0)`);
		const spPol = (
			await k.query(
				`select cmd from pg_policies where schemaname='public' and tablename='sporingspost'`,
			)
		).rows.map((r) => r.cmd);
		if (spPol.includes("UPDATE") || spPol.includes("DELETE"))
			cFeil.push(`c6: UPDATE/DELETE-policy finnes på sporingspost: ${spPol}`);
		logg(
			"c",
			cFeil.length === 0,
			"art.17-anonymisering uten kjedebrudd (append-only beholdt)",
			cFeil.length === 0
				? "uautorisert kall 42501; selv-kall anonymiserte 3 poster (aktor_id+signatur+tid_enhet+sted=null); id/parti_id/sekvens/hendelse/tid_server/prev_hash/post_hash/qr_ref byte-identiske; post_hash(n)=prev_hash(n+1) består; gjenkjøring=0; direkte update/delete=0 rader; ingen UPDATE/DELETE-policy"
				: cFeil.join(" | "),
		);
	});

	// ============================================================
	// (d) idempotens: reset #2 → identisk fingeravtrykk + 0023–0025 registrert
	// ============================================================
	const dFeil = [];
	if (v1.length !== migrasjonsFiler.length)
		dFeil.push(`migrasjoner i db=${v1.length}/${migrasjonsFiler.length}`);
	for (const ny of ["0023", "0024", "0025"])
		if (!v1.includes(ny))
			dFeil.push(`versjon ${ny} mangler i schema_migrations`);
	const reset2 = await reset("full reset #2", migrasjonsFiler.length);
	if (reset2.kode !== 0) {
		dFeil.push(`reset #2 feilet: ${reset2.ut.slice(-2000)}`);
	} else {
		const v2 = await migrasjonsVersjoner();
		const fp2 = await skjemaFingeravtrykk();
		if (fp2.hash !== fp1.hash)
			dFeil.push(`fingeravtrykk avviker: ${fp1.hash} vs ${fp2.hash}`);
		if (v2.length !== v1.length)
			dFeil.push(`versjonstall ${v1.length} vs ${v2.length}`);
		if (dFeil.length === 0)
			logg(
				"d",
				true,
				"idempotent db reset",
				`fingeravtrykk #1 ${fp1.hash.slice(0, 16)}… == #2 ${fp2.hash.slice(0, 16)}… (sha256, inkl. views/policies/grants); ${v1.length}/${migrasjonsFiler.length} migrasjoner, 0023–0025 registrert`,
			);
	}
	if (dFeil.length > 0)
		logg("d", false, "idempotent db reset", dFeil.join(" | "));

	avslutt();
}

function avslutt() {
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T34 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
