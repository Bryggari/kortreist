#!/usr/bin/env node
/**
 * verify-T05.js — Beviser T05: Atomisk pakk_signer_hendelse_a + deterministisk QR.
 *
 * Forutsetter:
 *   - .env med EXPO_PUBLIC_SUPABASE_URL og EXPO_PUBLIC_SUPABASE_ANON_KEY
 *   - Migrasjonene 0001_kjerne.sql + 0002_rls.sql + 0003_roller.sql + 0004_pakk_signer.sql er kjørt
 *   - Supabase Auth: "Confirm email" er DISABLED
 *
 * Tester:
 *   1. Normal signer:  RPC oppretter parti + sporingspost (sekvens=1) + haccp + salgsbilag-mal.
 *                      QR-URL matcher kr-{32hex}-mønster og samsvarer med lib/qr.ts.
 *   2. Rollback:       RPC med p_test_indusert_feil='etter_haccp' kaster feil.
 *                      Ingen ny rad i parti/sporingspost/haccp/salgsbilag.
 *   3. Determinisme:   qrUrlFraSporingsId(sporings_id) gir identisk URL ved gjentakelse,
 *                      og matcher RPC-svaret.
 *
 * Exit 0 KUN hvis alle 3 tester passerer.
 */

require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const SPORINGS_ID_REGEX = /^kr-[a-f0-9]{32}$/;
const FORVENTET_URL_BASIS = "https://kortreist.app/sporing/";

function die(steg, melding, ekstra) {
	console.error(`[verify-T05] FEIL ved ${steg}: ${melding}`);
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

/**
 * Inline gjenimplementasjon av lib/qr.ts qrUrlFraSporingsId — samme regex,
 * samme retur-format. Holder verify uavhengig av TS-toolchain.
 */
function qrUrlFraSporingsId(sporingsId) {
	if (!SPORINGS_ID_REGEX.test(sporingsId)) {
		throw new Error(`Ugyldig sporings_id: ${sporingsId}`);
	}
	return `${FORVENTET_URL_BASIS}${sporingsId}`;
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
			'Gå til Supabase Dashboard → Authentication → Providers → Email → slå AV "Confirm email".',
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

async function tellRader(klient, tabell, filterKolonne, filterVerdi) {
	const { count, error } = await klient
		.from(tabell)
		.select("id", { count: "exact", head: true })
		.eq(filterKolonne, filterVerdi);
	if (error) die(`count ${tabell}`, error.message, error);
	return count ?? 0;
}

async function migrasjonInfo() {
	console.error(
		"[verify-T05] HINT: hvis tester feiler med 'function ... does not exist' eller " +
			"'column ... does not exist', sannsynligvis er 0004_pakk_signer.sql ikke kjørt. " +
			"Åpne Supabase SQL Editor og kjør migrasjonen.",
	);
}

/**
 * Kilde-forsegling: leser lib/qr.ts og bekrefter at den inneholder eksakt samme
 * regex (kr-[a-f0-9]{32}) og samme URL-basis (https://kortreist.app/sporing/)
 * som verify-skriptet bruker. Hvis disse divergerer, er testene meningsløse.
 *
 * Dette er V2-mitigering: sikrer at inline-implementasjonen i denne filen
 * faktisk speiler produksjonskoden i lib/qr.ts.
 */
function verifiserKildeForsegling() {
	const qrFil = path.join(__dirname, "..", "lib", "qr.ts");
	let kilde;
	try {
		kilde = fs.readFileSync(qrFil, "utf8");
	} catch (e) {
		die(
			"kilde-forsegling",
			`Kunne ikke lese lib/qr.ts (${e && e.message ? e.message : e}).`,
			"Sjekk at filen finnes og at rettigheter er OK.",
		);
	}
	if (!kilde.includes("/^kr-[a-f0-9]{32}$/")) {
		die(
			"kilde-forsegling — regex",
			"lib/qr.ts inneholder ikke forventet regex /^kr-[a-f0-9]{32}$/.",
			"Hvis du har endret formatet, oppdater også scripts/verify-T05.js.",
		);
	}
	if (!kilde.includes("https://kortreist.app/sporing/")) {
		die(
			"kilde-forsegling — URL",
			"lib/qr.ts inneholder ikke forventet URL-basis https://kortreist.app/sporing/.",
			"Hvis URL-basisen er endret, oppdater også scripts/verify-T05.js.",
		);
	}
	if (!kilde.includes("export function qrUrlFraSporingsId")) {
		die(
			"kilde-forsegling — eksport",
			"lib/qr.ts eksporterer ikke qrUrlFraSporingsId.",
			"Funksjonsnavn må stemme — sjekk lib/qr.ts og bruksstedene.",
		);
	}
	console.log(
		"[verify-T05] Kilde-forsegling OK: lib/qr.ts samsvarer med inline regex/URL i verify.",
	);
}

async function main() {
	if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
		die(
			"env",
			"EXPO_PUBLIC_SUPABASE_URL eller EXPO_PUBLIC_SUPABASE_ANON_KEY mangler i .env",
		);
	}

	verifiserKildeForsegling();

	const passord = crypto.randomBytes(12).toString("hex");
	const sid = crypto.randomBytes(4).toString("hex");
	const epost = `kortreistest.t05.${sid}@gmail.com`;
	console.log(`[verify-T05] Test-bruker: ${epost}`);

	const klient = lagKlient();
	const auth = await signOpp(klient, epost, passord);

	const brukerRad = await hentEgenBrukerRad(klient);
	if (!brukerRad) {
		die(
			"oppsett — bruker-rad",
			"Bruker-rad ble ikke auto-opprettet av T03-trigger.",
			"Sjekk at migrasjon 0003_roller.sql er kjørt.",
		);
	}
	if (brukerRad.auth_user_id !== auth.id) {
		die("oppsett — bruker-binding", "auth_user_id matcher ikke.", {
			funnet: brukerRad.auth_user_id,
			forventet: auth.id,
		});
	}

	const { error: rpcRolleErr } = await klient.rpc("sett_min_rolle", {
		ny_rolle: "produsent",
	});
	if (rpcRolleErr)
		die("oppsett — sett_min_rolle", rpcRolleErr.message, rpcRolleErr);

	const { data: prodRad, error: prodErr } = await klient
		.from("produsent")
		.insert({
			bruker_id: brukerRad.id,
			navn: `Test-produsent-T05-${sid}`,
			mattilsynet_registrert: true,
			kvalitetsklasse_tillatelser: ["honning"],
			status: "aktiv",
		})
		.select()
		.single();
	if (prodErr) {
		await migrasjonInfo();
		die("oppsett — insert produsent", prodErr.message, prodErr);
	}

	const { data: produktRad, error: produktErr } = await klient
		.from("produkt")
		.insert({
			produsent_id: prodRad.id,
			navn: `Honning-T05-${sid}`,
			kategori: "honning",
			enhet: "kg",
		})
		.select()
		.single();
	if (produktErr)
		die("oppsett — insert produkt", produktErr.message, produktErr);

	console.log(`[verify-T05] Oppsett OK: produkt.id=${produktRad.id}.`);

	// ============================================================
	// Test 1 — Normal signer
	// ============================================================
	console.log("[verify-T05] Test 1: pakk_signer_hendelse_a (normal flyt)");
	const { data: rpc1, error: rpc1Err } = await klient.rpc(
		"pakk_signer_hendelse_a",
		{
			p_produkt_id: produktRad.id,
			p_kvalitetsklasse: "1_kurant",
			p_mengde_tilgjengelig: 12.5,
			p_selger_av_rekord: "produsent",
			p_holdbarhet: "2026-12-31",
			p_pris_grunnlag: 79.0,
			p_temp_sone: "kjøl",
			p_signatur: "StianB",
			p_mva_sats: 0.15,
		},
	);
	if (rpc1Err) {
		await migrasjonInfo();
		die("Test 1 — RPC", rpc1Err.message, rpc1Err);
	}
	if (!rpc1) die("Test 1 — RPC", "Ingen data returnert.", rpc1);
	const svar = rpc1;
	for (const felt of [
		"parti_id",
		"sporings_id",
		"sporingspost_id",
		"haccp_id",
		"salgsbilag_id",
		"qr_url",
	]) {
		if (!svar[felt]) {
			die("Test 1 — RPC-svar", `Mangler felt '${felt}' i RPC-svar.`, svar);
		}
	}
	if (!SPORINGS_ID_REGEX.test(svar.sporings_id)) {
		die(
			"Test 1 — sporings_id",
			`Ugyldig format: '${svar.sporings_id}'. Forventet kr-{32hex}.`,
			svar,
		);
	}
	const forventetUrl = `${FORVENTET_URL_BASIS}${svar.sporings_id}`;
	if (svar.qr_url !== forventetUrl) {
		die("Test 1 — QR-URL", "qr_url stemmer ikke med forventet format.", {
			funnet: svar.qr_url,
			forventet: forventetUrl,
		});
	}

	// Verifiser at alle 4 rad-typer eksisterer i DB.
	const { data: partiRad, error: partiErr } = await klient
		.from("parti")
		.select(
			"id, produkt_id, mengde_tilgjengelig, status, sporings_id, merking_navn, merking_produsent",
		)
		.eq("id", svar.parti_id)
		.single();
	if (partiErr || !partiRad)
		die("Test 1 — parti", partiErr?.message ?? "ikke funnet", partiErr);
	if (partiRad.sporings_id !== svar.sporings_id) {
		die(
			"Test 1 — parti.sporings_id",
			"Sporings-ID mismatch mellom RPC og parti.",
		);
	}
	if (!partiRad.merking_navn || !partiRad.merking_produsent) {
		die(
			"Test 1 — merking",
			"merking_navn eller merking_produsent er NULL — RPC lagret ikke merking.",
			partiRad,
		);
	}
	if (partiRad.status !== "pakket") {
		die(
			"Test 1 — parti.status",
			`Forventet 'pakket', fikk '${partiRad.status}'.`,
		);
	}

	const { data: sporingspostRad, error: sporingspostErr } = await klient
		.from("sporingspost")
		.select("id, parti_id, sekvens, hendelse, qr_ref")
		.eq("id", svar.sporingspost_id)
		.single();
	if (sporingspostErr || !sporingspostRad)
		die(
			"Test 1 — sporingspost",
			sporingspostErr?.message ?? "ikke funnet",
			sporingspostErr,
		);
	if (sporingspostRad.sekvens !== 1)
		die(
			"Test 1 — sporingspost.sekvens",
			`Forventet 1, fikk ${sporingspostRad.sekvens}.`,
		);
	if (sporingspostRad.hendelse !== "pakket")
		die(
			"Test 1 — sporingspost.hendelse",
			`Forventet 'pakket', fikk '${sporingspostRad.hendelse}'.`,
		);
	if (sporingspostRad.qr_ref !== svar.sporings_id)
		die("Test 1 — sporingspost.qr_ref", "qr_ref matcher ikke sporings_id.");

	const { data: haccpRad, error: haccpErr } = await klient
		.from("haccp")
		.select("id, parti_id, temp_sone, signatur")
		.eq("id", svar.haccp_id)
		.single();
	if (haccpErr || !haccpRad)
		die("Test 1 — haccp", haccpErr?.message ?? "ikke funnet", haccpErr);
	if (haccpRad.temp_sone !== "kjøl")
		die(
			"Test 1 — haccp.temp_sone",
			`Forventet 'kjøl', fikk '${haccpRad.temp_sone}'.`,
		);

	const { data: salgsbilagRad, error: salgsbilagErr } = await klient
		.from("salgsbilag")
		.select("id, parti_id, utsteder, er_mal, linjer")
		.eq("id", svar.salgsbilag_id)
		.single();
	if (salgsbilagErr || !salgsbilagRad)
		die(
			"Test 1 — salgsbilag",
			salgsbilagErr?.message ?? "ikke funnet",
			salgsbilagErr,
		);
	if (salgsbilagRad.er_mal !== true)
		die("Test 1 — salgsbilag.er_mal", "er_mal skal være true ved mal.");
	if (salgsbilagRad.utsteder !== "produsent")
		die(
			"Test 1 — salgsbilag.utsteder",
			`Forventet 'produsent', fikk '${salgsbilagRad.utsteder}'.`,
		);
	if (!Array.isArray(salgsbilagRad.linjer) || salgsbilagRad.linjer.length !== 1)
		die("Test 1 — salgsbilag.linjer", "Forventet nøyaktig én linje i mal.");

	console.log(
		`[verify-T05] Test 1 OK: alle 5 artefakter opprettet (sporings_id=${svar.sporings_id}).`,
	);

	// Lagre sporings_id for Test 3.
	const test1SporingsId = svar.sporings_id;

	// ============================================================
	// Test 2 — Rollback ved indusert feil
	// ============================================================
	console.log(
		"[verify-T05] Test 2: rollback ved p_test_indusert_feil='etter_haccp'",
	);

	// Tell rader for produktet vårt PLUSS globalt for sporingspost (siden RLS-policy
	// for SELECT på sporingspost krever join via produkt — vi har eier-tilgang her).
	// Vi henter eksisterende parti-IDer for produktet, slik at sporingspost-/haccp-
	// telling kan filtreres på relevante parti-IDer (bredt nok, men målrettet).
	const førParti = await tellRader(
		klient,
		"parti",
		"produkt_id",
		produktRad.id,
	);
	const { data: partiIderFør, error: idFørErr } = await klient
		.from("parti")
		.select("id")
		.eq("produkt_id", produktRad.id);
	if (idFørErr) die("Test 2 — parti-IDer (før)", idFørErr.message);
	const idListeFør = (partiIderFør ?? []).map((r) => r.id);
	let sporingspostFør = 0;
	let haccpFør = 0;
	if (idListeFør.length > 0) {
		const { count: sp, error: spErr } = await klient
			.from("sporingspost")
			.select("id", { count: "exact", head: true })
			.in("parti_id", idListeFør);
		if (spErr) die("Test 2 — count sporingspost (før)", spErr.message);
		sporingspostFør = sp ?? 0;
		const { count: hc, error: hcErr } = await klient
			.from("haccp")
			.select("id", { count: "exact", head: true })
			.in("parti_id", idListeFør);
		if (hcErr) die("Test 2 — count haccp (før)", hcErr.message);
		haccpFør = hc ?? 0;
	}

	const { data: rpc2, error: rpc2Err } = await klient.rpc(
		"pakk_signer_hendelse_a",
		{
			p_produkt_id: produktRad.id,
			p_kvalitetsklasse: "1_kurant",
			p_mengde_tilgjengelig: 5.0,
			p_selger_av_rekord: "produsent",
			p_holdbarhet: "2026-12-31",
			p_pris_grunnlag: 50.0,
			p_temp_sone: "kjøl",
			p_signatur: null,
			p_mva_sats: 0.15,
			p_test_indusert_feil: "etter_haccp",
		},
	);
	if (!rpc2Err) {
		die(
			"Test 2 — RPC (indusert feil)",
			"RPC returnerte uten feil — forventet exception.",
			rpc2,
		);
	}
	if (
		!rpc2Err.message.toLowerCase().includes("test_indusert_feil") &&
		!rpc2Err.message.toLowerCase().includes("etter_haccp")
	) {
		die(
			"Test 2 — feilmelding",
			"Feilmelding inneholder ikke TEST_INDUSERT_FEIL/etter_haccp.",
			rpc2Err,
		);
	}

	const etterParti = await tellRader(
		klient,
		"parti",
		"produkt_id",
		produktRad.id,
	);
	const { data: partiIderEtter, error: idEtterErr } = await klient
		.from("parti")
		.select("id")
		.eq("produkt_id", produktRad.id);
	if (idEtterErr) die("Test 2 — parti-IDer (etter)", idEtterErr.message);
	const idListeEtter = (partiIderEtter ?? []).map((r) => r.id);
	let sporingspostEtter = 0;
	let haccpEtter = 0;
	if (idListeEtter.length > 0) {
		const { count: sp, error: spErr } = await klient
			.from("sporingspost")
			.select("id", { count: "exact", head: true })
			.in("parti_id", idListeEtter);
		if (spErr) die("Test 2 — count sporingspost (etter)", spErr.message);
		sporingspostEtter = sp ?? 0;
		const { count: hc, error: hcErr } = await klient
			.from("haccp")
			.select("id", { count: "exact", head: true })
			.in("parti_id", idListeEtter);
		if (hcErr) die("Test 2 — count haccp (etter)", hcErr.message);
		haccpEtter = hc ?? 0;
	}

	if (førParti !== etterParti) {
		die(
			"Test 2 — rollback parti",
			`Forventet ingen ny parti-rad. før=${førParti}, etter=${etterParti}.`,
		);
	}
	if (haccpFør !== haccpEtter) {
		die(
			"Test 2 — rollback haccp",
			`Forventet ingen ny haccp-rad. før=${haccpFør}, etter=${haccpEtter}.`,
		);
	}
	if (sporingspostFør !== sporingspostEtter) {
		die(
			"Test 2 — rollback sporingspost",
			`Forventet ingen ny sporingspost. før=${sporingspostFør}, etter=${sporingspostEtter}.`,
		);
	}

	// Salgsbilag-INSERT skjer ETTER 'etter_haccp'-test-hook, så den ble aldri
	// forsøkt. Vi verifiserer likevel at det ikke ble persistert noe nytt
	// salgsbilag for våre parti-IDer (sikker kontroll).
	if (idListeEtter.length > 0) {
		const { count: salgsbilagEtter, error: salErr } = await klient
			.from("salgsbilag")
			.select("id", { count: "exact", head: true })
			.in("parti_id", idListeEtter);
		if (salErr) die("Test 2 — count salgsbilag (etter)", salErr.message);
		// Det skal finnes nøyaktig ett salgsbilag-mal — det fra Test 1.
		if ((salgsbilagEtter ?? 0) !== 1) {
			die(
				"Test 2 — salgsbilag-uendret",
				`Forventet 1 salgsbilag (fra Test 1), fant ${salgsbilagEtter}.`,
			);
		}
	}

	console.log(
		`[verify-T05] Test 2 OK: indusert feil rullet tilbake parti/sporingspost/haccp; salgsbilag aldri forsøkt (insert skjer etter test-hook).`,
	);

	// ============================================================
	// Test 3 — Determinisme: qrUrlFraSporingsId
	// ============================================================
	console.log("[verify-T05] Test 3: deterministisk QR-URL fra sporings_id");

	const url1 = qrUrlFraSporingsId(test1SporingsId);
	const url2 = qrUrlFraSporingsId(test1SporingsId);
	if (url1 !== url2) {
		die(
			"Test 3 — determinisme",
			"To kall til qrUrlFraSporingsId med samme input gir ulike URL-er.",
			{ url1, url2 },
		);
	}
	if (url1 !== `${FORVENTET_URL_BASIS}${test1SporingsId}`) {
		die(
			"Test 3 — format",
			"qrUrlFraSporingsId returnerte ikke forventet format.",
			{ url1 },
		);
	}
	// Match mot RPC-svar fra Test 1.
	const { data: partiSjekk, error: partiSjekkErr } = await klient
		.from("parti")
		.select("sporings_id")
		.eq("id", svar.parti_id)
		.single();
	if (partiSjekkErr || !partiSjekk)
		die("Test 3 — re-les parti", partiSjekkErr?.message ?? "ikke funnet");
	const url3 = qrUrlFraSporingsId(partiSjekk.sporings_id);
	if (url3 !== svar.qr_url) {
		die(
			"Test 3 — RPC-match",
			"Klientgenerert URL fra re-lest sporings_id matcher ikke RPC-svaret.",
			{ url3, rpcUrl: svar.qr_url },
		);
	}
	// Sanity: ugyldig sporings_id må kaste.
	let kastet = false;
	try {
		qrUrlFraSporingsId("ikke-gyldig");
	} catch {
		kastet = true;
	}
	if (!kastet) {
		die(
			"Test 3 — input-validering",
			"qrUrlFraSporingsId kastet ikke ved ugyldig input.",
		);
	}

	console.log(
		`[verify-T05] Test 3 OK: deterministisk URL (${url1}) matcher RPC-svar og er stabil.`,
	);

	await klient.auth.signOut();

	console.log("\n[verify-T05] VERIFY-T05 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-T05] Uventet feil:", e);
	process.exit(1);
});
