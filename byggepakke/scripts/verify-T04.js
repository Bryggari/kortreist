#!/usr/bin/env node
/**
 * verify-T04.js — Beviser T04: Brreg-oppslag + bonde-onboarding + tenant-binding.
 *
 * Forutsetter:
 *   - .env med EXPO_PUBLIC_SUPABASE_URL og EXPO_PUBLIC_SUPABASE_ANON_KEY
 *   - Migrasjonene 0001_kjerne.sql + 0002_rls.sql + 0003_roller.sql er kjørt
 *   - Supabase Auth: "Confirm email" er DISABLED
 *   - Nett-tilgang til https://data.brreg.no
 *
 * Tester:
 *   1. Brreg-funn:  slaaOppOrgnr('923609016') → status 'funnet', navn ikke tom.
 *                   Påfølgende: signUp + RPC sett_min_rolle('produsent') + insert produsent.
 *                   Verifiserer at insert returnerer raden (egen tenant aksepteres).
 *   2. Brreg-miss:  slaaOppOrgnr('000000000') → status 'ikke_funnet'.
 *   3. Brreg-feil:  slaaOppOrgnr('abc')      → status 'feil', melding inneholder "9 sifre".
 *   4. RLS-negativ: insert produsent med bruker_id = en annen brukers id → må feile.
 *
 * Exit 0 KUN hvis alle 4 tester passerer.
 */

require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

const BRREG_URL = "https://data.brreg.no/enhetsregisteret/api/enheter";
const TIMEOUT_MS = 5000;
const ORGNR_REGEX = /^\d{9}$/;

function die(steg, melding, ekstra) {
	console.error(`[verify-T04] FEIL ved ${steg}: ${melding}`);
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
 * Inline gjenimplementasjon av lib/brreg.ts slaaOppOrgnr — samme signatur,
 * samme retur-union, samme 5 s timeout. Holder verify uavhengig av TS-toolchain.
 */
async function slaaOppOrgnr(orgnr) {
	const renset = String(orgnr).replace(/\s+/g, "");
	if (!ORGNR_REGEX.test(renset)) {
		return { status: "feil", melding: "Orgnr må være 9 sifre." };
	}
	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
	try {
		const resp = await fetch(`${BRREG_URL}/${renset}`, {
			signal: controller.signal,
			headers: { Accept: "application/json" },
		});
		if (resp.status === 404) return { status: "ikke_funnet" };
		if (!resp.ok) {
			return {
				status: "feil",
				melding: `Brreg svarte med statuskode ${resp.status}.`,
			};
		}
		const data = await resp.json();
		const navn = (data.navn ?? "").trim();
		if (!navn) {
			return { status: "feil", melding: "Brreg returnerte ingen navn." };
		}
		const adresseLinje = data.forretningsadresse?.adresse?.[0];
		const postnummer = data.forretningsadresse?.postnummer;
		const poststed = data.forretningsadresse?.poststed;
		return {
			status: "funnet",
			navn,
			orgnr: renset,
			adresse: adresseLinje,
			postnr: postnummer,
			poststed,
		};
	} catch (e) {
		if (e && e.name === "AbortError") {
			return {
				status: "feil",
				melding: "Tidsavbrudd mot Brreg (5 s). Sjekk nett og prøv igjen.",
			};
		}
		return {
			status: "feil",
			melding: e && e.message ? e.message : "Ukjent feil mot Brreg.",
		};
	} finally {
		clearTimeout(timer);
	}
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

async function main() {
	if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
		die(
			"env",
			"EXPO_PUBLIC_SUPABASE_URL eller EXPO_PUBLIC_SUPABASE_ANON_KEY mangler i .env",
		);
	}

	// ============================================================
	// Test 1: gyldig orgnr → 'funnet' + e2e tenant-opprettelse
	// ============================================================
	console.log("[verify-T04] Test 1: Brreg-oppslag for 923609016 (Equinor ASA)");
	const t1 = await slaaOppOrgnr("923609016");
	if (t1.status !== "funnet") {
		die(
			"Test 1 — Brreg gyldig orgnr",
			`Forventet status 'funnet', fikk '${t1.status}'.`,
			t1,
		);
	}
	if (!t1.navn || typeof t1.navn !== "string" || t1.navn.length === 0) {
		die("Test 1 — Brreg gyldig orgnr", "navn er tom eller ikke streng.", t1);
	}
	console.log(`[verify-T04] Brreg OK: orgnr=${t1.orgnr}, navn="${t1.navn}".`);

	const passord = crypto.randomBytes(12).toString("hex");
	const sid = crypto.randomBytes(4).toString("hex");
	const epost = `kortreistest.t04.${sid}@gmail.com`;
	console.log(`[verify-T04] Test-bruker: ${epost}`);

	const klient = lagKlient();
	const auth = await signOpp(klient, epost, passord);

	const brukerRad = await hentEgenBrukerRad(klient);
	if (!brukerRad) {
		die(
			"Test 1 — bruker-rad",
			"Bruker-rad ble ikke auto-opprettet av T03-trigger.",
			"Sjekk at migrasjon 0003_roller.sql er kjørt.",
		);
	}
	if (brukerRad.auth_user_id !== auth.id) {
		die("Test 1 — bruker-binding", "auth_user_id matcher ikke.", {
			funnet: brukerRad.auth_user_id,
			forventet: auth.id,
		});
	}

	const { error: rpcErr } = await klient.rpc("sett_min_rolle", {
		ny_rolle: "produsent",
	});
	if (rpcErr) die("Test 1 — sett_min_rolle", rpcErr.message, rpcErr);

	const { data: prodRad, error: prodErr } = await klient
		.from("produsent")
		.insert({
			bruker_id: brukerRad.id,
			orgnr: t1.orgnr,
			navn: t1.navn,
			mattilsynet_registrert: false,
			kvalitetsklasse_tillatelser: ["egg", "honning"],
			status: "aktiv",
		})
		.select()
		.single();
	if (prodErr) {
		die(
			"Test 1 — insert produsent",
			prodErr.message,
			"Anon-klient kunne ikke opprette egen tenant (RLS produsent_insert_eier).",
		);
	}
	if (!prodRad || prodRad.navn !== t1.navn) {
		die(
			"Test 1 — insert produsent",
			"Returnert rad mangler eller har feil navn.",
			prodRad,
		);
	}
	console.log(
		`[verify-T04] Test 1 OK: produsent.id=${prodRad.id} opprettet med navn "${prodRad.navn}".`,
	);

	// ============================================================
	// Test 2: ikke-eksisterende orgnr → 'ikke_funnet'
	// ============================================================
	console.log("[verify-T04] Test 2: Brreg-oppslag for 000000000 (skal mangle)");
	const t2 = await slaaOppOrgnr("000000000");
	if (t2.status !== "ikke_funnet") {
		die(
			"Test 2 — Brreg ikke-eksisterende",
			`Forventet 'ikke_funnet', fikk '${t2.status}'.`,
			t2,
		);
	}
	console.log("[verify-T04] Test 2 OK: 'ikke_funnet' som forventet.");

	// ============================================================
	// Test 3: ugyldig format → 'feil' med "9 sifre"
	// ============================================================
	console.log(
		"[verify-T04] Test 3: Brreg-oppslag for 'abc' (skal valideres bort)",
	);
	const t3 = await slaaOppOrgnr("abc");
	if (t3.status !== "feil") {
		die(
			"Test 3 — Brreg ugyldig format",
			`Forventet 'feil', fikk '${t3.status}'.`,
			t3,
		);
	}
	if (!t3.melding || !t3.melding.toLowerCase().includes("9 sifre")) {
		die(
			"Test 3 — Brreg ugyldig format",
			"Forventet melding med '9 sifre'.",
			t3,
		);
	}
	console.log(`[verify-T04] Test 3 OK: feilmelding "${t3.melding}".`);

	// ============================================================
	// Test 4: RLS-negativ — insert produsent med en annen brukers id må feile.
	// ============================================================
	console.log(
		"[verify-T04] Test 4: RLS-negativ insert (bruker_id = fremmed UUID)",
	);
	const fremmedBrukerId = crypto.randomUUID();
	const { data: ulovligRad, error: ulovligErr } = await klient
		.from("produsent")
		.insert({
			bruker_id: fremmedBrukerId,
			orgnr: "999999999",
			navn: "Forsøk på fremmed tenant",
			mattilsynet_registrert: false,
			kvalitetsklasse_tillatelser: [],
			status: "aktiv",
		})
		.select();
	if (!ulovligErr && ulovligRad && ulovligRad.length > 0) {
		die(
			"Test 4 — RLS-negativ",
			"ISOLATION BROKEN: anon-klient fikk opprette produsent for fremmed bruker_id.",
			ulovligRad,
		);
	}
	console.log(
		`[verify-T04] Test 4 OK: insert med fremmed bruker_id blokkert (${
			ulovligErr ? ulovligErr.message : "ingen rad returnert"
		}).`,
	);

	await klient.auth.signOut();

	console.log("\n[verify-T04] VERIFY-T04 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-T04] Uventet feil:", e);
	process.exit(1);
});
