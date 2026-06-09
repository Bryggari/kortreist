#!/usr/bin/env node
/**
 * verify-T06.js — Beviser T06: B2C katalog + mikset kurv + reservasjon (TTL + rad-lås).
 *
 * Forutsetter:
 *   - .env med EXPO_PUBLIC_SUPABASE_URL og EXPO_PUBLIC_SUPABASE_ANON_KEY
 *   - Migrasjonene 0001..0006 er kjørt
 *   - Supabase Auth: "Confirm email" er DISABLED
 *
 * Tester:
 *   1. Mikset kurv (§6.3): Forbruker C kan legge parti fra to ulike produsenter
 *      (A og B) i samme åpne kurv.
 *   2. Samtidighet på siste enhet (§14-R2): Promise.all av to reservasjons-RPC
 *      mot parti med mengde=1 gir nøyaktig 1 suksess og 1 'Utsolgt'-feil.
 *   3. TTL frigjør: Reservasjon med ttl=2s frigjøres av frigjor_utlopte_reservasjoner()
 *      etter at TTL har utløpt. parti.mengde_reservert tilbake til 0.
 *
 * Exit 0 KUN hvis alle 3 tester passerer.
 */

require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

function die(steg, melding, ekstra) {
	console.error(`[verify-T06] FEIL ved ${steg}: ${melding}`);
	if (ekstra) {
		console.error(
			"  Detalj:",
			typeof ekstra === "string" ? ekstra : JSON.stringify(ekstra, null, 2),
		);
	}
	process.exit(1);
}

function lagKlient() {
	return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
		auth: {
			autoRefreshToken: false,
			persistSession: false,
			detectSessionInUrl: false,
		},
	});
}

function sleep(ms) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function signOpp(klient, epost, passord) {
	const { data, error } = await klient.auth.signUp({
		email: epost,
		password: passord,
	});
	if (error) die(`signUp(${epost})`, error.message, error);
	if (!data.session) {
		die(
			`signUp(${epost})`,
			"Ingen session — email confirmation er sannsynligvis enabled.",
			'Slå AV "Confirm email" i Supabase Dashboard → Authentication → Providers → Email.',
		);
	}
	return data.user;
}

async function hentEgenBrukerRad(klient) {
	const { data, error } = await klient
		.from("bruker")
		.select("id, auth_user_id, rolle")
		.maybeSingle();
	if (error) die("select bruker (egen)", error.message, error);
	return data;
}

async function leggTilRolle(klient, rolle) {
	const { error } = await klient.rpc("sett_min_rolle", { ny_rolle: rolle });
	if (error) die(`sett_min_rolle(${rolle})`, error.message, error);
}

async function opprettProdusent(klient, brukerId, navn) {
	const { data, error } = await klient
		.from("produsent")
		.insert({
			bruker_id: brukerId,
			navn,
			mattilsynet_registrert: true,
			kvalitetsklasse_tillatelser: ["honning", "egg"],
			status: "aktiv",
		})
		.select()
		.single();
	if (error) die(`insert produsent (${navn})`, error.message, error);
	return data;
}

async function opprettProdukt(klient, produsentId, navn, kategori, enhet) {
	const { data, error } = await klient
		.from("produkt")
		.insert({ produsent_id: produsentId, navn, kategori, enhet })
		.select()
		.single();
	if (error) die(`insert produkt (${navn})`, error.message, error);
	return data;
}

async function pakkParti(klient, produktId, mengde, pris) {
	const { data, error } = await klient.rpc("pakk_signer_hendelse_a", {
		p_produkt_id: produktId,
		p_kvalitetsklasse: "1_kurant",
		p_mengde_tilgjengelig: mengde,
		p_selger_av_rekord: "produsent",
		p_holdbarhet: "2027-12-31",
		p_pris_grunnlag: pris,
		p_temp_sone: "kjøl",
		p_signatur: "T06",
		p_mva_sats: 0.15,
	});
	if (error)
		die(`pakk_signer_hendelse_a (produkt ${produktId})`, error.message, error);
	return data;
}

async function lagProdusentMedParti(
	epost,
	passord,
	produsentNavn,
	produktNavn,
	kategori,
	enhet,
	mengde,
	pris,
) {
	const klient = lagKlient();
	await signOpp(klient, epost, passord);
	const bruker = await hentEgenBrukerRad(klient);
	if (!bruker) die("oppsett — bruker-rad mangler", `For ${epost}`);
	await leggTilRolle(klient, "produsent");
	const produsent = await opprettProdusent(klient, bruker.id, produsentNavn);
	const produkt = await opprettProdukt(
		klient,
		produsent.id,
		produktNavn,
		kategori,
		enhet,
	);
	const parti = await pakkParti(klient, produkt.id, mengde, pris);
	return { klient, produsent, produkt, parti };
}

async function lagForbruker(epost, passord) {
	const klient = lagKlient();
	await signOpp(klient, epost, passord);
	const bruker = await hentEgenBrukerRad(klient);
	if (!bruker) die("oppsett — bruker-rad mangler", `For ${epost}`);
	return { klient, bruker };
}

async function hentAktivKurv(klient) {
	const { data, error } = await klient
		.from("kurv")
		.select("id, linjer, status")
		.eq("status", "åpen")
		.maybeSingle();
	if (error) die("hent aktiv kurv", error.message, error);
	return data;
}

// ============================================================
// Lesing av parti-state etter samtidighet/TTL gjøres via
// EIER-PRODUSENTEN sin klient (RLS parti_select_eier-policy lar
// eier se egne parti uavhengig av ledig mengde). Reservasjons-
// rader leses av forbruker-klient (reservasjon_select_eier).
// Ingen service_role nødvendig.
// ============================================================
async function hentPartiSomEier(eierKlient, partiId) {
	const { data, error } = await eierKlient
		.from("parti")
		.select("id, mengde_tilgjengelig, mengde_reservert, version, status")
		.eq("id", partiId)
		.single();
	if (error) die(`eier select parti (${partiId})`, error.message, error);
	return data;
}

async function tellAktiveReservasjonerSomForbruker(klient, partiId) {
	const { data, error } = await klient
		.from("reservasjon")
		.select("id, status")
		.eq("parti_id", partiId)
		.eq("status", "aktiv");
	if (error)
		die(`forbruker select reservasjon (${partiId})`, error.message, error);
	return (data ?? []).length;
}

async function hentReservasjonerSomForbruker(klient, partiId) {
	const { data, error } = await klient
		.from("reservasjon")
		.select("id, parti_id, kurv_id, mengde, status, utloper_tid")
		.eq("parti_id", partiId);
	if (error)
		die(`forbruker select reservasjoner (${partiId})`, error.message, error);
	return data ?? [];
}

async function main() {
	if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
		die(
			"env",
			"EXPO_PUBLIC_SUPABASE_URL eller EXPO_PUBLIC_SUPABASE_ANON_KEY mangler i .env",
		);
	}

	const sid = crypto.randomBytes(4).toString("hex");
	const passord = crypto.randomBytes(12).toString("hex");

	console.log(`[verify-T06] Run-ID: ${sid}`);

	// ============================================================
	// Test 1 — Mikset kurv (§6.3)
	// ============================================================
	console.log("[verify-T06] Test 1: mikset kurv (parti fra 2 produsenter)");

	const epostA = `kortreistest.t06.A.${sid}@gmail.com`;
	const epostB = `kortreistest.t06.B.${sid}@gmail.com`;
	const epostC = `kortreistest.t06.C.${sid}@gmail.com`;

	const A = await lagProdusentMedParti(
		epostA,
		passord,
		`Produsent-A-${sid}`,
		`Honning-A-${sid}`,
		"honning",
		"kg",
		10.0,
		120.0,
	);
	const B = await lagProdusentMedParti(
		epostB,
		passord,
		`Produsent-B-${sid}`,
		`Egg-B-${sid}`,
		"egg",
		"stk",
		12.0,
		5.0,
	);

	const partiAId = A.parti.parti_id;
	const partiBId = B.parti.parti_id;
	if (!partiAId || !partiBId)
		die("Test 1 — pakk", "parti_id mangler fra pakk_signer", { A, B });

	const C = await lagForbruker(epostC, passord);

	// C legger parti fra A i kurv
	const { error: l1Err } = await C.klient.rpc("legg_i_kurv", {
		p_parti_id: partiAId,
		p_mengde: 1,
	});
	if (l1Err) die("Test 1 — legg_i_kurv(A)", l1Err.message, l1Err);

	// C legger parti fra B i kurv (mengde 2)
	const { error: l2Err } = await C.klient.rpc("legg_i_kurv", {
		p_parti_id: partiBId,
		p_mengde: 2,
	});
	if (l2Err) die("Test 1 — legg_i_kurv(B)", l2Err.message, l2Err);

	const kurvC = await hentAktivKurv(C.klient);
	if (!kurvC)
		die(
			"Test 1 — kurv mangler",
			"Forbruker har ingen åpen kurv etter legg_i_kurv.",
		);
	const linjer = kurvC.linjer ?? [];
	if (!Array.isArray(linjer) || linjer.length !== 2) {
		die(
			"Test 1 — antall linjer",
			`Forventet 2 linjer, fant ${linjer.length}.`,
			linjer,
		);
	}
	const partiIderIKurv = linjer.map((l) => l.parti_id).sort();
	const forventet = [partiAId, partiBId].sort();
	if (JSON.stringify(partiIderIKurv) !== JSON.stringify(forventet)) {
		die(
			"Test 1 — parti-IDer i kurv",
			"Linjer matcher ikke forventet parti-IDer.",
			{
				fant: partiIderIKurv,
				forventet,
			},
		);
	}
	console.log(
		`[verify-T06] Test 1 OK: kurv har 2 linjer på tvers av produsent A og B.`,
	);

	// ============================================================
	// Test 2 — Samtidighet på siste enhet
	// ============================================================
	console.log("[verify-T06] Test 2: race på siste enhet");

	const epostX = `kortreistest.t06.X.${sid}@gmail.com`;
	const epostC1 = `kortreistest.t06.C1.${sid}@gmail.com`;
	const epostC2 = `kortreistest.t06.C2.${sid}@gmail.com`;

	// Produsent X med parti P_X på mengde=1.
	const X = await lagProdusentMedParti(
		epostX,
		passord,
		`Produsent-X-${sid}`,
		`Honning-X-${sid}`,
		"honning",
		"kg",
		1.0,
		200.0,
	);
	const partiXId = X.parti.parti_id;

	const C1 = await lagForbruker(epostC1, passord);
	const C2 = await lagForbruker(epostC2, passord);

	// Hver forbruker oppretter en åpen kurv via legg_i_kurv (med dummy 0.001 — vi
	// trenger kun en kurv-rad eksistens. Vi bruker partiX som "stub" — det legges
	// kun til linje i jsonb, ingen reservasjon. Det er reserver_for_kurv som teller).
	const { error: c1KurvErr } = await C1.klient.rpc("legg_i_kurv", {
		p_parti_id: partiXId,
		p_mengde: 1,
	});
	if (c1KurvErr) die("Test 2 — C1 legg_i_kurv", c1KurvErr.message, c1KurvErr);
	const { error: c2KurvErr } = await C2.klient.rpc("legg_i_kurv", {
		p_parti_id: partiXId,
		p_mengde: 1,
	});
	if (c2KurvErr) die("Test 2 — C2 legg_i_kurv", c2KurvErr.message, c2KurvErr);

	const kurvC1 = await hentAktivKurv(C1.klient);
	const kurvC2 = await hentAktivKurv(C2.klient);
	if (!kurvC1 || !kurvC2) die("Test 2 — kurv mangler", "C1/C2 har ikke kurv.");

	// Promise.all av begge reservasjons-kall samtidig.
	const r1Promise = C1.klient.rpc("reserver_for_kurv", {
		p_kurv_id: kurvC1.id,
		p_parti_id: partiXId,
		p_mengde: 1,
		p_ttl_sekunder: 600,
	});
	const r2Promise = C2.klient.rpc("reserver_for_kurv", {
		p_kurv_id: kurvC2.id,
		p_parti_id: partiXId,
		p_mengde: 1,
		p_ttl_sekunder: 600,
	});

	const [r1, r2] = await Promise.all([r1Promise, r2Promise]);

	const r1Suksess = !r1.error;
	const r2Suksess = !r2.error;
	const r1ErUtsolgt = r1.error && /utsolgt/i.test(r1.error.message);
	const r2ErUtsolgt = r2.error && /utsolgt/i.test(r2.error.message);

	const antallSuksess = (r1Suksess ? 1 : 0) + (r2Suksess ? 1 : 0);
	if (antallSuksess !== 1) {
		die(
			"Test 2 — samtidighet",
			`Forventet nøyaktig 1 suksess, fikk ${antallSuksess}.`,
			{
				r1: r1.error ? r1.error.message : r1.data,
				r2: r2.error ? r2.error.message : r2.data,
			},
		);
	}
	if (!r1Suksess && !r1ErUtsolgt) {
		die(
			"Test 2 — feilmelding C1",
			"C1 feilet uten 'utsolgt'-melding.",
			r1.error,
		);
	}
	if (!r2Suksess && !r2ErUtsolgt) {
		die(
			"Test 2 — feilmelding C2",
			"C2 feilet uten 'utsolgt'-melding.",
			r2.error,
		);
	}

	// Verifiser via forbruker-klient (RLS reservasjon_select_eier): nøyaktig 1 av C1+C2 ser sin egen aktive.
	const c1Aktive = await tellAktiveReservasjonerSomForbruker(
		C1.klient,
		partiXId,
	);
	const c2Aktive = await tellAktiveReservasjonerSomForbruker(
		C2.klient,
		partiXId,
	);
	const aktive = c1Aktive + c2Aktive;
	if (aktive !== 1) {
		die(
			"Test 2 — aktive reservasjoner i db",
			`Forventet 1 total (C1=${c1Aktive}, C2=${c2Aktive}).`,
		);
	}
	// Eier-produsent X kan se egen parti uavhengig av ledig mengde.
	const partiEtterRace = await hentPartiSomEier(X.klient, partiXId);
	if (Number(partiEtterRace.mengde_reservert) !== 1) {
		die(
			"Test 2 — parti.mengde_reservert",
			`Forventet 1, fant ${partiEtterRace.mengde_reservert}.`,
			partiEtterRace,
		);
	}

	console.log(
		`[verify-T06] Test 2 OK: 1 suksess, 1 'Utsolgt'. mengde_reservert=1. version=${partiEtterRace.version}.`,
	);

	// ============================================================
	// Test 3 — TTL frigjør
	// ============================================================
	console.log("[verify-T06] Test 3: TTL frigjør reservasjon");

	const epostY = `kortreistest.t06.Y.${sid}@gmail.com`;
	const epostC3 = `kortreistest.t06.C3.${sid}@gmail.com`;

	const Y = await lagProdusentMedParti(
		epostY,
		passord,
		`Produsent-Y-${sid}`,
		`Honning-Y-${sid}`,
		"honning",
		"kg",
		5.0,
		150.0,
	);
	const partiYId = Y.parti.parti_id;

	const C3 = await lagForbruker(epostC3, passord);
	const { error: c3KurvErr } = await C3.klient.rpc("legg_i_kurv", {
		p_parti_id: partiYId,
		p_mengde: 3,
	});
	if (c3KurvErr) die("Test 3 — C3 legg_i_kurv", c3KurvErr.message, c3KurvErr);
	const kurvC3 = await hentAktivKurv(C3.klient);
	if (!kurvC3) die("Test 3 — kurv mangler", "C3 har ikke kurv.");

	const { data: r3, error: r3Err } = await C3.klient.rpc("reserver_for_kurv", {
		p_kurv_id: kurvC3.id,
		p_parti_id: partiYId,
		p_mengde: 3,
		p_ttl_sekunder: 2,
	});
	if (r3Err) die("Test 3 — reservasjon", r3Err.message, r3Err);
	if (!r3 || !r3.reservasjon_id)
		die("Test 3 — reservasjon-svar", "Mangler reservasjon_id.", r3);

	// Verifiser at parti har 3 reservert nå (eier-produsent Y leser parti).
	const partiYFør = await hentPartiSomEier(Y.klient, partiYId);
	if (Number(partiYFør.mengde_reservert) !== 3) {
		die(
			"Test 3 — mengde_reservert (før TTL)",
			`Forventet 3, fant ${partiYFør.mengde_reservert}.`,
			partiYFør,
		);
	}

	// Vent 3 sekunder for TTL=2.
	await sleep(3000);

	// Kall frigjor_utlopte_reservasjoner via en authenticated klient.
	const { data: frigjort, error: frigjortErr } = await C3.klient.rpc(
		"frigjor_utlopte_reservasjoner",
	);
	if (frigjortErr)
		die(
			"Test 3 — frigjor_utlopte_reservasjoner",
			frigjortErr.message,
			frigjortErr,
		);
	if (typeof frigjort !== "number" || frigjort < 1) {
		die(
			"Test 3 — antall frigjort",
			`Forventet >=1, fant ${frigjort}.`,
			frigjort,
		);
	}

	// Verifiser at parti.mengde_reservert er 0 (eier-produsent leser).
	const partiYEtter = await hentPartiSomEier(Y.klient, partiYId);
	if (Number(partiYEtter.mengde_reservert) !== 0) {
		die(
			"Test 3 — mengde_reservert (etter TTL)",
			`Forventet 0, fant ${partiYEtter.mengde_reservert}.`,
			partiYEtter,
		);
	}

	// Verifiser at reservasjons-raden har status='utløpt' (forbruker C3 ser sin egen).
	const resRader = await hentReservasjonerSomForbruker(C3.klient, partiYId);
	if (resRader.length !== 1) {
		die(
			"Test 3 — antall reservasjons-rader for parti Y",
			`Forventet 1, fant ${resRader.length}.`,
			resRader,
		);
	}
	if (resRader[0].status !== "utløpt") {
		die(
			"Test 3 — reservasjons-status",
			`Forventet 'utløpt', fant '${resRader[0].status}'.`,
			resRader[0],
		);
	}

	console.log(
		`[verify-T06] Test 3 OK: TTL=2s utløpte, ${frigjort} reservasjon(er) frigjort, mengde_reservert=0.`,
	);

	// ============================================================
	// Logg ut alle aktive klienter (best-effort).
	// ============================================================
	await Promise.all([
		C.klient.auth.signOut(),
		C1.klient.auth.signOut(),
		C2.klient.auth.signOut(),
		C3.klient.auth.signOut(),
	]);

	console.log("\n[verify-T06] VERIFY-T06 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-T06] Uventet feil:", e);
	process.exit(1);
});
