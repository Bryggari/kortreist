#!/usr/bin/env node
/**
 * verify-WEB-T31.js — selv-verifisering for WEB-T31 (skjemadrift-migrasjoner 0015–0019, kanon §18.3).
 *
 * Sjekker (exit 0 KUN hvis alle seks passerer):
 *  (a) RUNTIME  etter `supabase db reset` finnes alle nye kolonner/tabeller med riktig type
 *               (produsent.sted/grunnlagt/nedslagsfelt_id, nedslagsfelt, parti.hentested/
 *               proveny_andel/ordinaer_pris, produkt.juridisk_status er jsonb IKKE text,
 *               anmeldelse + RLS/policies/trigger)
 *  (b) RUNTIME  gjentatt `db reset` gir identisk tilstand (skjema-fingeravtrykk sha256 x2)
 *  (c) RUNTIME  jsonb-cast bevarer eksisterende juridisk_status-innhold (ingen rad mistet):
 *               staged reset til 0016 → sett inn text-verdier → `migration up` → innhold bevart
 *  (d) RUNTIME  parti.proveny_andel er ikke-null for alle eksisterende partier (backfill fra
 *               selger_av_rekord/pris_grunnlag/spread_grunnlag), med riktige verdier
 *  (e) RUNTIME  anmeldelse-RLS: bruker UTEN betalt ordrelinje på varen får IKKE skrive;
 *               bruker MED får skrive og verifisert_kjoper settes UTLEDET (klient-input
 *               ignoreres ved insert OG update, også når RLS bypasses); alle kan lese (anon)
 *  (f) RUNTIME  produsent.nedslagsfelt_id er FK som peker til nedslagsfelt (katalog + fysisk
 *               FK-brudd på ukjent id)
 *
 * Robusthet: gjenbruker storage-oppstartsrace-retry fra verify-WEB-T01.js — supabase-CLI
 * v2.x kan gi «Error status 502» mot /storage/v1/bucket gjennom Kong rett etter «Restarting
 * containers» på treg Docker (colima), selv om alle migrasjoner ble applisert. KUN den
 * signaturen retries (maks 3 forsøk per reset), med helse-venting mellom forsøkene.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T31.js
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROT = path.resolve(__dirname, "..");
const DB_URL =
	process.env.LOKAL_DB_URL ||
	"postgresql://postgres:postgres@127.0.0.1:54322/postgres";

const krav = { a: true, b: true, c: true, d: true, e: true, f: true };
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
		deler.indekser = (
			await k.query(
				`select tablename, indexname, indexdef from pg_indexes where schemaname='public'
				 order by tablename, indexname`,
			)
		).rows;
		deler.constraints = (
			await k.query(
				`select table_name, constraint_name, constraint_type from information_schema.table_constraints
				 where table_schema='public' order by table_name, constraint_name`,
			)
		).rows;
		deler.triggere = (
			await k.query(
				`select event_object_schema, event_object_table, trigger_name, action_statement
				 from information_schema.triggers where trigger_schema in ('public','auth')
				 order by 1,2,3`,
			)
		).rows;
		deler.utvidelser = (
			await k.query(`select extname from pg_extension order by extname`)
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

// ---------- storage-helse (oppstartsrace etter container-restart under db reset) ----------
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

/** Kjør `supabase db reset` (evt. --version) med storage-race-retry. */
async function reset(navn, ekstraArgs, forventetApplisert) {
	let siste = null;
	for (let forsøk = 1; forsøk <= MAKS_RESET_FORSØK; forsøk++) {
		const r = kjør(["pnpm", "exec", "supabase", "db", "reset", ...ekstraArgs], {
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
			`[INFO] ${navn} forsøk ${forsøk}/${MAKS_RESET_FORSØK}: storage-oppstartsrace etter ${applisert.length} appliserte migrasjoner — venter på storage og retrier hele resetten`,
		);
		await ventPåStorageKlar(120 * 1000);
		await pause(3000);
	}
	return siste;
}

// ---------- RLS-testhjelpere ----------
/** Kjør fn som gitt auth-bruker (rolle authenticated) i egen transaksjon. Commit ved suksess. */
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

// ---------- hovedløp ----------
async function hoved() {
	const migrasjonsFiler = fs
		.readdirSync(path.join(ROT, "supabase", "migrations"))
		.filter((f) => f.endsWith(".sql"))
		.sort();
	const stagedFiler = migrasjonsFiler.filter((f) => f.slice(0, 4) <= "0016");
	for (const m of [
		"0015_produsent_sted_grunnlagt.sql",
		"0016_nedslagsfelt.sql",
		"0017_parti_hentested_proveny_ordinaer.sql",
		"0018_juridisk_status_jsonb.sql",
		"0019_anmeldelse.sql",
	]) {
		if (!migrasjonsFiler.includes(m)) {
			logg("a", false, "migrasjonsfil mangler", m);
			avslutt();
		}
	}

	await ventPåStorageKlar(60 * 1000); // stabil starttilstand (best effort)

	// ============================================================
	// FASE 1 — staged reset til 0016, pre-data, migration up → (c),(d),(e),(f)
	// ============================================================
	const stagedReset = await reset(
		"staged reset (--version 0016)",
		["--version", "0016"],
		stagedFiler.length,
	);
	if (stagedReset.kode !== 0) {
		logg(
			"c",
			false,
			"staged reset --version 0016",
			stagedReset.ut.slice(-3000),
		);
		logg("d", false, "hoppet over", "staged reset feilet");
		logg("e", false, "hoppet over", "staged reset feilet");
		logg("f", false, "hoppet over", "staged reset feilet");
	} else {
		const vStaged = await migrasjonsVersjoner();
		if (vStaged.length !== stagedFiler.length || vStaged.at(-1) !== "0016") {
			logg(
				"c",
				false,
				"staged tilstand",
				`forventet ${stagedFiler.length} t.o.m. 0016, fant ${vStaged.length} (siste ${vStaged.at(-1)})`,
			);
		}

		// --- pre-data mot skjema 0016 (juridisk_status er fortsatt text; parti mangler proveny-kolonner) ---
		const A = "aaaaaaaa-0000-4000-8000-00000000000a"; // kjøper MED betalt ordrelinje
		const B = "bbbbbbbb-0000-4000-8000-00000000000b"; // bruker UTEN
		const P = "cccccccc-0000-4000-8000-00000000000c"; // produsent-eier
		const PROSE = "Villfanget skrei, Nordsjøen, fangstdato 2026-05-30";
		const OBJEKT = { vektklasse: "L", opprinnelsesland: "Norge" };

		const ider = await medPg(async (k) => {
			await k.query(
				`insert into auth.users (instance_id, id, aud, role, email) values
				 ('00000000-0000-0000-0000-000000000000', $1, 'authenticated', 'authenticated', 'a@t31.no'),
				 ('00000000-0000-0000-0000-000000000000', $2, 'authenticated', 'authenticated', 'b@t31.no'),
				 ('00000000-0000-0000-0000-000000000000', $3, 'authenticated', 'authenticated', 'p@t31.no')`,
				[A, B, P],
			);
			const bid = {};
			for (const r of (
				await k.query(`select id, auth_user_id from public.bruker`)
			).rows)
				bid[r.auth_user_id] = r.id;

			const felt = (
				await k.query(
					`insert into public.nedslagsfelt (navn, kopano_partner, region, kommuner, postnr_prefiks)
					 values ('Larvik', 'iVekst', 'Vestfold', '{Larvik}', '{32}') returning id`,
				)
			).rows[0].id;
			const prod = (
				await k.query(
					`insert into public.produsent (bruker_id, navn, nedslagsfelt_id, sted, grunnlagt)
					 values ($1, 'T31 Testgård', $2, 'Tjøllingvollen, Larvik', '1998-05-01') returning id`,
					[bid[P], felt],
				)
			).rows[0].id;
			const pr1 = (
				await k.query(
					`insert into public.produkt (produsent_id, navn, kategori, enhet, juridisk_status)
					 values ($1, 'T31 Torsk', 'fisk_sjomat', 'kg', $2) returning id`,
					[prod, PROSE],
				)
			).rows[0].id;
			const pr2 = (
				await k.query(
					`insert into public.produkt (produsent_id, navn, kategori, enhet, juridisk_status)
					 values ($1, 'T31 Egg', 'egg', 'stk', $2) returning id`,
					[prod, JSON.stringify(OBJEKT)],
				)
			).rows[0].id;
			await k.query(
				`insert into public.produkt (produsent_id, navn, kategori, enhet, juridisk_status)
				 values ($1, 'T31 Gulrot', 'gronnsaker', 'kg', null)`,
				[prod],
			);
			const pa1 = (
				await k.query(
					`insert into public.parti (produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord, pris_grunnlag, sporings_id)
					 values ($1, 'A', 10, 'produsent', 100, 'T31-S1') returning id`,
					[pr1],
				)
			).rows[0].id;
			const pa2 = (
				await k.query(
					`insert into public.parti (produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord, pris_grunnlag, spread_grunnlag, sporings_id)
					 values ($1, 'B', 10, 'kortreist', 100, 30, 'T31-S2') returning id`,
					[pr1],
				)
			).rows[0].id;
			const pa3 = (
				await k.query(
					`insert into public.parti (produkt_id, kvalitetsklasse, mengde_tilgjengelig, selger_av_rekord, pris_grunnlag, sporings_id)
					 values ($1, 'A', 10, 'produsent', 50, 'T31-S3') returning id`,
					[pr2],
				)
			).rows[0].id;
			const kurv = (
				await k.query(
					`insert into public.kurv (forbruker_id, status) values ($1, 'bestilt') returning id`,
					[bid[A]],
				)
			).rows[0].id;
			const ordre = (
				await k.query(
					`insert into public.ordre (kurv_id, type, status) values ($1, 'b2c', 'betalt') returning id`,
					[kurv],
				)
			).rows[0].id;
			await k.query(
				`insert into public.ordrelinje (ordre_id, parti_id, produsent_id, mengde, enhetspris, linjetype, selger_av_rekord, mva_sats)
				 values ($1, $2, $3, 1, 100, 'vare', 'produsent', 0.150)`,
				[ordre, pa1, prod],
			);
			const antallProduktFør = (
				await k.query(`select count(*)::int as n from public.produkt`)
			).rows[0].n;
			return { bid, felt, prod, pr1, pr2, pa1, pa2, pa3, antallProduktFør };
		});

		// --- migration up: appliserer 0017, 0018, 0019 på eksisterende data ---
		const up = kjør(["pnpm", "exec", "supabase", "migration", "up"], {
			timeout: 5 * 60 * 1000,
		});
		const vEtterUp = up.kode === 0 ? await migrasjonsVersjoner() : [];
		if (up.kode !== 0 || vEtterUp.length !== migrasjonsFiler.length) {
			logg(
				"c",
				false,
				"supabase migration up (0017–0019 på eksisterende data)",
				`exit=${up.kode} versjoner=${vEtterUp.length}/${migrasjonsFiler.length}\n${up.ut.slice(-3000)}`,
			);
			logg("d", false, "hoppet over", "migration up feilet");
			logg("e", false, "hoppet over", "migration up feilet");
			logg("f", false, "hoppet over", "migration up feilet");
		} else {
			await medPg(async (k) => {
				// ---------- (c) jsonb-cast tap-fri ----------
				const typ = (
					await k.query(
						`select data_type from information_schema.columns
						 where table_schema='public' and table_name='produkt' and column_name='juridisk_status'`,
					)
				).rows[0];
				const rader = (
					await k.query(
						`select navn, juridisk_status from public.produkt order by navn`,
					)
				).rows;
				const antallEtter = rader.length;
				const torsk = rader.find((r) => r.navn === "T31 Torsk");
				const egg = rader.find((r) => r.navn === "T31 Egg");
				const gulrot = rader.find((r) => r.navn === "T31 Gulrot");
				const castOk =
					typ.data_type === "jsonb" &&
					antallEtter === ider.antallProduktFør &&
					torsk &&
					torsk.juridisk_status &&
					torsk.juridisk_status.tekst === PROSE &&
					egg &&
					JSON.stringify(egg.juridisk_status) === JSON.stringify(OBJEKT) &&
					gulrot &&
					gulrot.juridisk_status === null;
				logg(
					"c",
					castOk,
					"jsonb-cast bevarer juridisk_status uten datatap",
					castOk
						? `type=jsonb, ${antallEtter}/${ider.antallProduktFør} rader; prose → {"tekst": …} (identisk), JSON-objekt castet direkte, null forblir null`
						: `type=${typ.data_type} rader=${antallEtter}/${ider.antallProduktFør} torsk=${JSON.stringify(torsk && torsk.juridisk_status)} egg=${JSON.stringify(egg && egg.juridisk_status)} gulrot=${JSON.stringify(gulrot && gulrot.juridisk_status)}`,
				);

				// ---------- (d) proveny_andel backfill ikke-null ----------
				const nullRader = (
					await k.query(
						`select count(*)::int as n from public.parti where proveny_andel is null`,
					)
				).rows[0].n;
				const verdier = {};
				for (const r of (
					await k.query(
						`select sporings_id, proveny_andel::float8 as p from public.parti`,
					)
				).rows)
					verdier[r.sporings_id] = r.p;
				const backfillOk =
					nullRader === 0 &&
					verdier["T31-S1"] === 0.9 && // produsent-selger → 1 − take rate 0.10
					verdier["T31-S2"] === 0.7 && // kortreist-selger → (100 − 30) / 100
					verdier["T31-S3"] === 0.9;
				logg(
					"d",
					backfillOk,
					"parti.proveny_andel ikke-null for alle partier (backfill fra spread/pris-grunnlag)",
					backfillOk
						? `0 null-rader; produsent→0.90, kortreist (pris 100, spread 30)→0.70`
						: `null-rader=${nullRader} verdier=${JSON.stringify(verdier)}`,
				);

				// ---------- (e) anmeldelse-RLS ----------
				const eFeil = [];
				// e1: B uten betalt ordrelinje får IKKE skrive
				try {
					await somBruker(k, B, () =>
						k.query(
							`insert into public.anmeldelse (parti_id, bruker_id, rating, tekst) values ($1, $2, 4, 'x')`,
							[ider.pa1, ider.bid[B]],
						),
					);
					eFeil.push("e1: B (uten kjøp) fikk skrive");
				} catch (feil) {
					if (feil.code !== "42501")
						eFeil.push(`e1: uventet feilkode ${feil.code}`);
				}
				// e2: B kan ikke skrive som A (bruker_id-spoof)
				try {
					await somBruker(k, B, () =>
						k.query(
							`insert into public.anmeldelse (parti_id, bruker_id, rating) values ($1, $2, 4)`,
							[ider.pa1, ider.bid[A]],
						),
					);
					eFeil.push("e2: B fikk skrive med bruker_id=A");
				} catch (feil) {
					if (feil.code !== "42501")
						eFeil.push(`e2: uventet feilkode ${feil.code}`);
				}
				// e3: A MED betalt ordrelinje får skrive; klient sender verifisert_kjoper=false → lagres utledet true
				try {
					const r3 = await somBruker(k, A, () =>
						k.query(
							`insert into public.anmeldelse (parti_id, bruker_id, rating, tekst, verifisert_kjoper)
							 values ($1, $2, 5, 'Nydelig skrei', false) returning verifisert_kjoper`,
							[ider.pa1, ider.bid[A]],
						),
					);
					if (r3.rows[0].verifisert_kjoper !== true)
						eFeil.push(
							`e3: verifisert_kjoper=${r3.rows[0].verifisert_kjoper} (skulle utledes true)`,
						);
				} catch (feil) {
					eFeil.push(`e3: A (med kjøp) ble avvist: ${feil.message}`);
				}
				// e4: A får IKKE skrive på vare A ikke har kjøpt (parti3/produkt2)
				try {
					await somBruker(k, A, () =>
						k.query(
							`insert into public.anmeldelse (parti_id, bruker_id, rating) values ($1, $2, 3)`,
							[ider.pa3, ider.bid[A]],
						),
					);
					eFeil.push("e4: A fikk skrive på ukjøpt vare");
				} catch (feil) {
					if (feil.code !== "42501")
						eFeil.push(`e4: uventet feilkode ${feil.code}`);
				}
				// e5: produkt-nivå: A kjøpte parti av produkt pr1 → får skrive på produktet
				try {
					const r5 = await somBruker(k, A, () =>
						k.query(
							`insert into public.anmeldelse (produkt_id, bruker_id, rating) values ($1, $2, 4) returning verifisert_kjoper`,
							[ider.pr1, ider.bid[A]],
						),
					);
					if (r5.rows[0].verifisert_kjoper !== true)
						eFeil.push("e5: produkt-nivå verifisert_kjoper ikke utledet true");
				} catch (feil) {
					eFeil.push(`e5: produkt-nivå insert avvist: ${feil.message}`);
				}
				// e6: egen rad redigerbar; forsøk på å sette verifisert_kjoper=false re-utledes til true
				try {
					const r6 = await somBruker(k, A, () =>
						k.query(
							`update public.anmeldelse set tekst='Oppdatert', verifisert_kjoper=false
							 where bruker_id=$1 and parti_id=$2 returning verifisert_kjoper, tekst`,
							[ider.bid[A], ider.pa1],
						),
					);
					if (
						r6.rowCount !== 1 ||
						r6.rows[0].verifisert_kjoper !== true ||
						r6.rows[0].tekst !== "Oppdatert"
					)
						eFeil.push(`e6: egen-rad-redigering: ${JSON.stringify(r6.rows)}`);
				} catch (feil) {
					eFeil.push(`e6: update egen rad avvist: ${feil.message}`);
				}
				// e7: alle kan lese (anon)
				try {
					await k.query("begin");
					await k.query("set local role anon");
					const r7 = await k.query(
						`select count(*)::int as n from public.anmeldelse`,
					);
					await k.query("commit");
					await k.query("reset role");
					if (r7.rows[0].n < 2)
						eFeil.push(`e7: anon ser ${r7.rows[0].n} rader (< 2)`);
				} catch (feil) {
					await k.query("rollback").catch(() => {});
					await k.query("reset role").catch(() => {});
					eFeil.push(`e7: anon-lesing feilet: ${feil.message}`);
				}
				// e8: selv med RLS bypasset (superuser) og klient-input true → utledes false for ikke-kjøper
				try {
					const r8 = await k.query(
						`insert into public.anmeldelse (parti_id, bruker_id, rating, verifisert_kjoper)
						 values ($1, $2, 2, true) returning verifisert_kjoper`,
						[ider.pa1, ider.bid[B]],
					);
					if (r8.rows[0].verifisert_kjoper !== false)
						eFeil.push("e8: trigger lot klient-true stå for ikke-kjøper");
				} catch (feil) {
					eFeil.push(`e8: superuser-insert feilet: ${feil.message}`);
				}
				// e9: update kan IKKE flytte egen anmeldelse til ukjøpt vare (omgåelse av insert-gaten)
				try {
					await somBruker(k, A, () =>
						k.query(
							`update public.anmeldelse set parti_id=$1, produkt_id=null
							 where bruker_id=$2 and parti_id=$3`,
							[ider.pa3, ider.bid[A], ider.pa1],
						),
					);
					eFeil.push("e9: A fikk flytte anmeldelse til ukjøpt parti");
				} catch (feil) {
					if (feil.code !== "42501")
						eFeil.push(`e9: uventet feilkode ${feil.code}`);
				}
				// e10: inkonsistent parti_id+produkt_id (parti tilhører annet produkt) avvises
				try {
					await somBruker(k, A, () =>
						k.query(
							`insert into public.anmeldelse (parti_id, produkt_id, bruker_id, rating)
							 values ($1, $2, $3, 4)`,
							[ider.pa1, ider.pr2, ider.bid[A]],
						),
					);
					eFeil.push("e10: mismatched parti_id/produkt_id slapp inn");
				} catch (feil) {
					if (feil.code !== "23514")
						eFeil.push(`e10: uventet feilkode ${feil.code}`);
				}
				// e11: konsistensvernet gjelder også med RLS bypasset (superuser)
				try {
					await k.query("begin");
					await k.query(
						`insert into public.anmeldelse (parti_id, produkt_id, bruker_id, rating)
						 values ($1, $2, $3, 4)`,
						[ider.pa1, ider.pr2, ider.bid[B]],
					);
					await k.query("rollback");
					eFeil.push("e11: mismatched parti/produkt slapp inn via superuser");
				} catch (feil) {
					await k.query("rollback").catch(() => {});
					if (feil.code !== "23514")
						eFeil.push(`e11: uventet feilkode ${feil.code}`);
				}
				logg(
					"e",
					eFeil.length === 0,
					"anmeldelse-RLS + utledet verifisert_kjoper",
					eFeil.length === 0
						? "uten kjøp avvist (42501, også spoof); med kjøp OK; verifisert_kjoper utledes ved insert/update/bypass; update kan ikke retarget til ukjøpt vare; parti/produkt-mismatch avvises (23514); anon leser"
						: eFeil.join(" | "),
				);

				// ---------- (f) FK produsent.nedslagsfelt_id → nedslagsfelt ----------
				const fk = (
					await k.query(
						`select confrelid::regclass::text as ref
						 from pg_constraint
						 where conrelid = 'public.produsent'::regclass and contype = 'f'
						   and 'nedslagsfelt_id' = any(
						     select attname from pg_attribute
						     where attrelid = conrelid and attnum = any(conkey))`,
					)
				).rows;
				const fkKatalog = fk.length === 1 && fk[0].ref === "nedslagsfelt";
				const peker = (
					await k.query(
						`select count(*)::int as n from public.produsent p
						 join public.nedslagsfelt n on n.id = p.nedslagsfelt_id
						 where p.id = $1`,
						[ider.prod],
					)
				).rows[0].n;
				let fkBrudd = false;
				try {
					await k.query("begin");
					await k.query(
						`insert into public.produsent (bruker_id, navn, nedslagsfelt_id)
						 values ($1, 'T31 FK-brudd', gen_random_uuid())`,
						[ider.bid[P]],
					);
					await k.query("rollback");
				} catch (feil) {
					await k.query("rollback").catch(() => {});
					fkBrudd = feil.code === "23503";
				}
				logg(
					"f",
					fkKatalog && peker === 1 && fkBrudd,
					"produsent.nedslagsfelt_id FK peker til nedslagsfelt",
					fkKatalog && peker === 1 && fkBrudd
						? "pg_constraint → nedslagsfelt; join treffer; ukjent id avvises (23503)"
						: `katalog=${JSON.stringify(fk)} join=${peker} fk-brudd-fanget=${fkBrudd}`,
				);
			});
		}
	}

	// ============================================================
	// FASE 2 — full reset x2 → (a) skjema + (b) idempotens
	// ============================================================
	const reset1 = await reset("full reset #1", [], migrasjonsFiler.length);
	if (reset1.kode !== 0) {
		logg("a", false, "supabase db reset #1", reset1.ut.slice(-3000));
		logg("b", false, "hoppet over", "reset #1 feilet");
	} else {
		const v1 = await migrasjonsVersjoner();
		const fp1 = await skjemaFingeravtrykk();

		const aFeil = [];
		if (v1.length !== migrasjonsFiler.length)
			aFeil.push(`migrasjoner i db=${v1.length}/${migrasjonsFiler.length}`);
		for (const ny of ["0015", "0016", "0017", "0018", "0019"])
			if (!v1.includes(ny))
				aFeil.push(`versjon ${ny} mangler i schema_migrations`);

		await medPg(async (k) => {
			async function kol(tabell, kolonne) {
				const r = await k.query(
					`select data_type, is_nullable, coalesce(column_default,'') as col_default
					 from information_schema.columns
					 where table_schema='public' and table_name=$1 and column_name=$2`,
					[tabell, kolonne],
				);
				return r.rows[0] || null;
			}
			const forventninger = [
				["produsent", "sted", "text", "YES"],
				["produsent", "grunnlagt", "date", "YES"],
				["produsent", "nedslagsfelt_id", "uuid", "YES"],
				["nedslagsfelt", "navn", "text", "NO"],
				["nedslagsfelt", "kopano_partner", "text", "YES"],
				["nedslagsfelt", "region", "text", "YES"],
				["nedslagsfelt", "kommuner", "ARRAY", "NO"],
				["nedslagsfelt", "postnr_prefiks", "ARRAY", "NO"],
				["nedslagsfelt", "senterpunkt", "USER-DEFINED", "YES"], // geography
				["nedslagsfelt", "radius_km", "numeric", "YES"],
				["parti", "hentested", "text", "YES"],
				["parti", "proveny_andel", "numeric", "NO"],
				["parti", "ordinaer_pris", "numeric", "YES"],
				["produkt", "juridisk_status", "jsonb", "YES"],
				["anmeldelse", "parti_id", "uuid", "YES"],
				["anmeldelse", "produkt_id", "uuid", "YES"],
				["anmeldelse", "bruker_id", "uuid", "NO"],
				["anmeldelse", "rating", "integer", "NO"],
				["anmeldelse", "tekst", "text", "YES"],
				["anmeldelse", "verifisert_kjoper", "boolean", "NO"],
				["anmeldelse", "opprettet", "timestamp with time zone", "NO"],
			];
			for (const [t, c, typ, nullbar] of forventninger) {
				const r = await kol(t, c);
				if (!r) aFeil.push(`${t}.${c} mangler`);
				else if (r.data_type !== typ || r.is_nullable !== nullbar)
					aFeil.push(
						`${t}.${c}: ${r.data_type}/${r.is_nullable} (forventet ${typ}/${nullbar})`,
					);
			}
			// eksplisitt: juridisk_status skal IKKE være text lenger
			const js = await kol("produkt", "juridisk_status");
			if (js && js.data_type === "text")
				aFeil.push("juridisk_status er fortsatt text");
			// proveny_andel default 0.90
			const pv = await kol("parti", "proveny_andel");
			if (pv && !/0\.9/.test(pv.col_default))
				aFeil.push(`proveny_andel default=${pv.col_default} (forventet 0.90)`);

			// RLS aktiv + policies + trigger + funksjon
			const rls = await k.query(
				`select relname, relrowsecurity from pg_class
				 where oid in ('public.nedslagsfelt'::regclass, 'public.anmeldelse'::regclass)`,
			);
			for (const r of rls.rows)
				if (!r.relrowsecurity) aFeil.push(`RLS av på ${r.relname}`);
			const pol = await k.query(
				`select tablename, policyname, cmd from pg_policies
				 where schemaname='public' and tablename in ('nedslagsfelt','anmeldelse')`,
			);
			const polNavn = pol.rows.map(
				(r) => `${r.tablename}:${r.policyname}:${r.cmd}`,
			);
			for (const kreves of [
				"nedslagsfelt:nedslagsfelt_select_offentlig:SELECT",
				"anmeldelse:anmeldelse_select_offentlig:SELECT",
				"anmeldelse:anmeldelse_insert_verifisert_kjoper:INSERT",
				"anmeldelse:anmeldelse_update_egen:UPDATE",
			])
				if (!polNavn.includes(kreves)) aFeil.push(`policy mangler: ${kreves}`);
			if (
				pol.rows.some((r) => r.tablename === "anmeldelse" && r.cmd === "DELETE")
			)
				aFeil.push("anmeldelse har DELETE-policy (skal ikke)");
			const trg = await k.query(
				`select 1 from information_schema.triggers
				 where trigger_schema='public' and event_object_table='anmeldelse'
				   and trigger_name='trg_anmeldelse_verifisert_kjoper'`,
			);
			if (trg.rows.length < 1)
				aFeil.push("trigger trg_anmeldelse_verifisert_kjoper mangler");
			const fn = await k.query(
				`select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
				 where n.nspname='public' and p.proname='er_verifisert_kjoper'`,
			);
			if (fn.rows.length !== 1)
				aFeil.push("funksjon er_verifisert_kjoper mangler");
			// proveny-intervall-constraint
			const ck = await k.query(
				`select 1 from information_schema.table_constraints
				 where table_schema='public' and table_name='parti'
				   and constraint_name='parti_proveny_andel_intervall'`,
			);
			if (ck.rows.length !== 1)
				aFeil.push("constraint parti_proveny_andel_intervall mangler");
		});
		logg(
			"a",
			aFeil.length === 0,
			"alle nye kolonner/tabeller finnes med riktig type etter db reset",
			aFeil.length === 0
				? `${v1.length}/${migrasjonsFiler.length} migrasjoner; ${fp1.antallTabeller} public-tabeller; juridisk_status=jsonb; RLS/policies/trigger på plass (reset-forsøk=${reset1.forsøk})`
				: aFeil.join(" | "),
		);

		// ---------- (b) idempotens: reset #2 → identisk fingeravtrykk ----------
		const reset2 = await reset("full reset #2", [], migrasjonsFiler.length);
		if (reset2.kode !== 0) {
			logg("b", false, "supabase db reset #2", reset2.ut.slice(-3000));
		} else {
			const v2 = await migrasjonsVersjoner();
			const fp2 = await skjemaFingeravtrykk();
			const identisk = fp2.hash === fp1.hash && v2.length === v1.length;
			logg(
				"b",
				identisk,
				"gjentatt db reset gir identisk tilstand",
				identisk
					? `fingeravtrykk #1 ${fp1.hash.slice(0, 16)}… == #2 ${fp2.hash.slice(0, 16)}… (sha256 identisk)`
					: `fp1=${fp1.hash} fp2=${fp2.hash} v1=${v1.length} v2=${v2.length}`,
			);
		}
	}

	avslutt();
}

function avslutt() {
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T31 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
