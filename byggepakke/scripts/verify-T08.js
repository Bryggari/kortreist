#!/usr/bin/env node
/**
 * verify-T08.js — Beviser T08: sporingsside-policy + sjåfør-bekreftelse + unntakskø.
 *
 * Forutsetter:
 *   - .env med EXPO_PUBLIC_SUPABASE_URL og EXPO_PUBLIC_SUPABASE_ANON_KEY
 *   - Migrasjonene 0001..0008 er kjørt
 *   - Supabase Auth: "Confirm email" er DISABLED
 *
 * Tester:
 *   1. Sporingsside viser hel kjede i tid_server-rekkefølge — pakket+i_bil+levert.
 *   2. Append-only — UPDATE/DELETE på sporingspost blokkeres av RLS.
 *   3. Leveringsbekreftelse på kansellert ordre → unntakskø (§14-R5).
 *
 * Exit 0 KUN hvis alle 3 tester passerer.
 */

require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

function die(steg, melding, ekstra) {
	console.error(`[verify-T08] FEIL ved ${steg}: ${melding}`);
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
		p_signatur: "T08",
		p_mva_sats: 0.15,
	});
	if (error)
		die(`pakk_signer_hendelse_a (produkt ${produktId})`, error.message, error);
	return data;
}

async function appendSporingspost(
	klient,
	partiId,
	sekvens,
	hendelse,
	sporingsId,
) {
	// Tid_enhet litt etter "nå" — gir en deterministisk rekkefølge i tid_server også
	// fordi DB setter tid_server = now() ved hvert insert.
	const tidEnhet = new Date(Date.now() + sekvens * 10).toISOString();
	const { data, error } = await klient
		.from("sporingspost")
		.insert({
			parti_id: partiId,
			sekvens,
			hendelse,
			tid_enhet: tidEnhet,
			qr_ref: sporingsId,
			signatur: `T08-${hendelse}`,
		})
		.select()
		.single();
	if (error)
		die(
			`insert sporingspost (parti ${partiId}, sekvens ${sekvens})`,
			error.message,
			error,
		);
	return data;
}

async function leggLinjerIKurv(forbrukerKlient, linjer) {
	for (const l of linjer) {
		const { error } = await forbrukerKlient.rpc("legg_i_kurv", {
			p_parti_id: l.parti_id,
			p_mengde: l.mengde,
		});
		if (error) die(`legg_i_kurv (${l.parti_id})`, error.message, error);
	}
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

async function reserverOgKjop(forbrukerKlient, kurvId, parti) {
	for (const p of parti) {
		const { error } = await forbrukerKlient.rpc("reserver_for_kurv", {
			p_kurv_id: kurvId,
			p_parti_id: p.parti_id,
			p_mengde: p.mengde,
			p_ttl_sekunder: 600,
		});
		if (error) die(`reserver_for_kurv (${p.parti_id})`, error.message, error);
	}
	const { data, error } = await forbrukerKlient.rpc("ordre_betalt_hendelse_b", {
		p_kurv_id: kurvId,
		p_vipps_ref: `vipps-test-ref-T08-${crypto.randomBytes(2).toString("hex")}`,
		p_leveringsgebyr: 49.0,
		p_avrund_oppover: true,
		p_provisjonsats: 0.1,
	});
	if (error) die("ordre_betalt_hendelse_b", error.message, error);
	return data;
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

	console.log(`[verify-T08] Run-ID: ${sid}`);

	// ============================================================
	// Oppsett: produsent A med ett parti
	// ============================================================
	const epostA = `kortreistest.t08.A.${sid}@gmail.com`;
	const klientA = lagKlient();
	await signOpp(klientA, epostA, passord);
	const brukerA = await hentEgenBrukerRad(klientA);
	if (!brukerA) die("oppsett A — bruker-rad mangler", `For ${epostA}`);
	await leggTilRolle(klientA, "produsent");
	const produsentA = await opprettProdusent(
		klientA,
		brukerA.id,
		`Produsent-A-${sid}`,
	);
	const produktA = await opprettProdukt(
		klientA,
		produsentA.id,
		`Honning-A-${sid}`,
		"honning",
		"kg",
	);
	const partiA = await pakkParti(klientA, produktA.id, 10.0, 100.0);
	if (!partiA || !partiA.parti_id || !partiA.sporings_id)
		die("oppsett A — parti", "Mangler parti_id eller sporings_id", partiA);

	// ============================================================
	// Test 1 — sporingsside viser hel kjede i tid_server-rekkefølge
	// ============================================================
	console.log("[verify-T08] Test 1: hel kjede i tid_server-rekkefølge");

	// Pakket (sekvens 1) er allerede satt av pakk_signer_hendelse_a.
	// Vi legger til sekvens 2 (i_bil) og sekvens 3 (levert) via produsent (har INSERT-rett).
	// Liten pause mellom inserts for å sikre at tid_server også har monoton rekkefølge.
	await appendSporingspost(
		klientA,
		partiA.parti_id,
		2,
		"i_bil",
		partiA.sporings_id,
	);
	await new Promise((r) => setTimeout(r, 50));
	await appendSporingspost(
		klientA,
		partiA.parti_id,
		3,
		"levert",
		partiA.sporings_id,
	);

	// Hent alle sporingsposter for parti i tid_server-rekkefølge.
	const { data: kjede, error: kjedeErr } = await klientA
		.from("sporingspost")
		.select("id, sekvens, hendelse, tid_server")
		.eq("parti_id", partiA.parti_id)
		.order("tid_server", { ascending: true });
	if (kjedeErr) die("Test 1 — hent kjede", kjedeErr.message, kjedeErr);
	if (!kjede || kjede.length !== 3)
		die(
			"Test 1 — antall sporingsposter",
			`Forventet 3 (pakket, i_bil, levert), fant ${kjede ? kjede.length : 0}.`,
			kjede,
		);

	const forventetRekkefølge = ["pakket", "i_bil", "levert"];
	for (let i = 0; i < forventetRekkefølge.length; i++) {
		if (kjede[i].hendelse !== forventetRekkefølge[i]) {
			die(
				`Test 1 — hendelse på indeks ${i}`,
				`Forventet '${forventetRekkefølge[i]}', fant '${kjede[i].hendelse}'.`,
				kjede,
			);
		}
		if (Number(kjede[i].sekvens) !== i + 1) {
			die(
				`Test 1 — sekvens på indeks ${i}`,
				`Forventet ${i + 1}, fant ${kjede[i].sekvens}.`,
				kjede,
			);
		}
	}
	console.log(
		"[verify-T08] Test 1 OK: pakket(1) → i_bil(2) → levert(3) i tid_server-rekkefølge.",
	);

	// ============================================================
	// Test 2 — append-only (UPDATE/DELETE blokkert av RLS)
	// ============================================================
	console.log("[verify-T08] Test 2: append-only (UPDATE/DELETE blokkert)");

	// Forsøk UPDATE av en sporingspost — RLS har ingen UPDATE-policy så 0 rader skal påvirkes.
	const målPost = kjede[0];
	const { data: oppdaterte, error: updErr } = await klientA
		.from("sporingspost")
		.update({ signatur: "forfalsket" })
		.eq("id", målPost.id)
		.select("id");
	// Vi godtar både feilmelding og tom resultatliste — viktig at ingen rad er endret.
	if (!updErr) {
		if (oppdaterte && oppdaterte.length > 0)
			die(
				"Test 2 — UPDATE lyktes",
				`Forventet 0 oppdaterte rader, fant ${oppdaterte.length}.`,
				oppdaterte,
			);
	}
	// Verifiser at signatur ikke er endret.
	const { data: postEtterUpdate, error: postErr1 } = await klientA
		.from("sporingspost")
		.select("id, signatur")
		.eq("id", målPost.id)
		.maybeSingle();
	if (postErr1)
		die("Test 2 — hent post etter UPDATE", postErr1.message, postErr1);
	if (postEtterUpdate && postEtterUpdate.signatur === "forfalsket")
		die(
			"Test 2 — UPDATE endret rad",
			"Signatur ble faktisk endret — append-only er brutt!",
			postEtterUpdate,
		);

	// Forsøk DELETE.
	const { data: slettede, error: delErr } = await klientA
		.from("sporingspost")
		.delete()
		.eq("id", målPost.id)
		.select("id");
	if (!delErr) {
		if (slettede && slettede.length > 0)
			die(
				"Test 2 — DELETE lyktes",
				`Forventet 0 slettede rader, fant ${slettede.length}.`,
				slettede,
			);
	}
	const { data: postEtterDel, error: postErr2 } = await klientA
		.from("sporingspost")
		.select("id")
		.eq("id", målPost.id)
		.maybeSingle();
	if (postErr2)
		die("Test 2 — hent post etter DELETE", postErr2.message, postErr2);
	if (!postEtterDel)
		die(
			"Test 2 — DELETE fjernet rad",
			"Raden eksisterer ikke lenger — append-only er brutt!",
		);

	console.log(
		"[verify-T08] Test 2 OK: UPDATE og DELETE blokkert av RLS (ingen policy).",
	);

	// ============================================================
	// Test 3 — leveringsbekreftelse på kansellert ordre → unntakskø
	// ============================================================
	console.log(
		"[verify-T08] Test 3: bekreftelse på kansellert ordre → unntakskø",
	);

	// Lag nytt parti dedikert til test 3 (uten manuell ekstra-rader).
	const produktA2 = await opprettProdukt(
		klientA,
		produsentA.id,
		`Honning-A2-${sid}`,
		"honning",
		"kg",
	);
	const partiA2 = await pakkParti(klientA, produktA2.id, 5.0, 100.0);
	if (!partiA2 || !partiA2.parti_id)
		die("Test 3 — pakk", "parti_id mangler", partiA2);

	// Forbruker C: legg i kurv, reserver, kjøp
	const epostC = `kortreistest.t08.C.${sid}@gmail.com`;
	const klientC = lagKlient();
	await signOpp(klientC, epostC, passord);
	const brukerC = await hentEgenBrukerRad(klientC);
	if (!brukerC) die("Test 3 — forbruker C", `bruker-rad mangler for ${epostC}`);

	await leggLinjerIKurv(klientC, [{ parti_id: partiA2.parti_id, mengde: 1 }]);
	const kurvC = await hentAktivKurv(klientC);
	if (!kurvC) die("Test 3 — kurv mangler for C", "Forventet åpen kurv.");

	const ordreSvar = await reserverOgKjop(klientC, kurvC.id, [
		{ parti_id: partiA2.parti_id, mengde: 1 },
	]);
	if (!ordreSvar || !ordreSvar.ordre_id)
		die("Test 3 — ordre", "Mangler ordre_id fra hendelse B", ordreSvar);
	const ordreId = ordreSvar.ordre_id;

	// Forbruker C kansellerer ordren (RLS-policy ordre_update_forbruker tillater dette).
	const { error: kansellerErr, data: kansellertRader } = await klientC
		.from("ordre")
		.update({ status: "kansellert" })
		.eq("id", ordreId)
		.select("id, status");
	if (kansellerErr)
		die("Test 3 — kanseller ordre", kansellerErr.message, kansellerErr);
	if (!kansellertRader || kansellertRader.length === 0)
		die(
			"Test 3 — kansellering oppdaterte 0 rader",
			"Forventet 1 rad — RLS-policy mangler kanskje.",
			kansellertRader,
		);
	if (kansellertRader[0].status !== "kansellert")
		die(
			"Test 3 — ordre.status etter kansellering",
			`Forventet 'kansellert', fant '${kansellertRader[0].status}'.`,
			kansellertRader[0],
		);

	// Sett opp sjåfør-bruker S.
	const epostS = `kortreistest.t08.S.${sid}@gmail.com`;
	const klientS = lagKlient();
	await signOpp(klientS, epostS, passord);
	const brukerS = await hentEgenBrukerRad(klientS);
	if (!brukerS) die("Test 3 — sjåfør S", `bruker-rad mangler for ${epostS}`);
	await leggTilRolle(klientS, "sjafor");

	// Tell sporingsposter med hendelse='levert' for partiet før kallet.
	const { data: leverteFør, error: leverteFørErr } = await klientA
		.from("sporingspost")
		.select("id")
		.eq("parti_id", partiA2.parti_id)
		.eq("hendelse", "levert");
	if (leverteFørErr)
		die(
			"Test 3 — tell levert-poster før",
			leverteFørErr.message,
			leverteFørErr,
		);
	const antallLeverteFør = (leverteFør ?? []).length;

	// Kall sjafor_bekreft_levering som sjåføren.
	const { data: bekreftSvar, error: bekreftErr } = await klientS.rpc(
		"sjafor_bekreft_levering",
		{
			p_ordre_id: ordreId,
			p_parti_id: partiA2.parti_id,
			p_bekreftelse: "QR_skann",
		},
	);
	if (bekreftErr)
		die("Test 3 — sjafor_bekreft_levering RPC", bekreftErr.message, bekreftErr);
	if (!bekreftSvar)
		die("Test 3 — sjafor_bekreft_levering respons", "Tom respons", bekreftSvar);
	if (bekreftSvar.auto_anvendt !== false)
		die(
			"Test 3 — auto_anvendt",
			`Forventet false (ordre er kansellert), fant ${bekreftSvar.auto_anvendt}.`,
			bekreftSvar,
		);
	if (bekreftSvar.havnet_i_unntakskø !== true)
		die(
			"Test 3 — havnet_i_unntakskø",
			`Forventet true, fant ${bekreftSvar.havnet_i_unntakskø}.`,
			bekreftSvar,
		);
	if (!bekreftSvar.unntak_id)
		die("Test 3 — unntak_id", "Forventet unntak_id i respons.", bekreftSvar);
	if (bekreftSvar.grunn !== "kansellert")
		die(
			"Test 3 — grunn",
			`Forventet 'kansellert', fant '${bekreftSvar.grunn}'.`,
			bekreftSvar,
		);

	// Verifiser at INGEN ny 'levert' sporingspost ble laget for partiet.
	const { data: leverteEtter, error: leverteEtterErr } = await klientA
		.from("sporingspost")
		.select("id")
		.eq("parti_id", partiA2.parti_id)
		.eq("hendelse", "levert");
	if (leverteEtterErr)
		die(
			"Test 3 — tell levert-poster etter",
			leverteEtterErr.message,
			leverteEtterErr,
		);
	const antallLeverteEtter = (leverteEtter ?? []).length;
	if (antallLeverteEtter !== antallLeverteFør)
		die(
			"Test 3 — ny sporingspost ble opprettet",
			`Forventet ${antallLeverteFør} levert-poster, fant ${antallLeverteEtter}. Bekreftelsen skulle ikke auto-anvendes.`,
		);

	// Verifiser at ordre.status forblir 'kansellert'.
	const { data: ordreEtter, error: ordreEtterErr } = await klientC
		.from("ordre")
		.select("id, status")
		.eq("id", ordreId)
		.maybeSingle();
	if (ordreEtterErr)
		die("Test 3 — hent ordre etter", ordreEtterErr.message, ordreEtterErr);
	if (!ordreEtter || ordreEtter.status !== "kansellert")
		die(
			"Test 3 — ordre.status etter bekreftelse",
			`Forventet 'kansellert', fant '${ordreEtter ? ordreEtter.status : "ingen rad"}'.`,
			ordreEtter,
		);

	console.log(
		`[verify-T08] Test 3 OK: bekreftelse havnet i unntakskø (id=${bekreftSvar.unntak_id}), grunn=${bekreftSvar.grunn}, ingen ny 'levert'-post, ordre forblir kansellert.`,
	);

	// ============================================================
	// Logg ut (best-effort).
	// ============================================================
	await Promise.all([
		klientA.auth.signOut(),
		klientC.auth.signOut(),
		klientS.auth.signOut(),
	]);

	console.log("\n[verify-T08] VERIFY-T08 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-T08] Uventet feil:", e);
	process.exit(1);
});
