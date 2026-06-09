#!/usr/bin/env node
/**
 * verify-T03.js — Beviser auth + roller + RLS-binding for T03.
 *
 * Forutsetter:
 *   - .env med EXPO_PUBLIC_SUPABASE_URL og EXPO_PUBLIC_SUPABASE_ANON_KEY
 *   - Migrasjonene 0001_kjerne.sql + 0002_rls.sql + 0003_roller.sql er kjørt
 *   - Supabase Auth: "Confirm email" er DISABLED
 *
 * Tester:
 *   1. Auto-bruker: trigger handle_new_auth_user oppretter bruker-rad m/ default rolle.
 *   2. sett_min_rolle: RPC legger til 'produsent' i rolle-array.
 *   3. RLS via rolle: A's parti er usynlig for B.
 *   4. Ugyldig rolle: sett_min_rolle('admin') skal feile.
 *
 * Exit 0 KUN hvis alle 4 tester passerer.
 */

require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

function die(steg, melding, ekstra) {
	console.error(`[verify-T03] FEIL ved ${steg}: ${melding}`);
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
			'Gå til Supabase Dashboard → Authentication → Providers → Email → slå AV "Confirm email".',
		);
	}
	return data.user;
}

async function loggInn(klient, epost, passord) {
	const { data, error } = await klient.auth.signInWithPassword({
		email: epost,
		password: passord,
	});
	if (error) die(`signIn(${epost})`, error.message, error);
	return data.user;
}

async function hentEgenBrukerRad(klient) {
	const { data, error } = await klient
		.from("bruker")
		.select("id, auth_user_id, rolle, samtykker, opprettet")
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

	const passord = crypto.randomBytes(12).toString("hex");
	const sid = crypto.randomBytes(4).toString("hex");
	const epostA = `kortreistest.t03.a.${sid}@gmail.com`;
	const epostB = `kortreistest.t03.b.${sid}@gmail.com`;

	console.log(`[verify-T03] Test-bruker A: ${epostA}`);
	console.log(`[verify-T03] Test-bruker B: ${epostB}`);

	// === Sett opp A og B ===
	const klientA = lagKlient();
	const authA = await signOpp(klientA, epostA, passord);
	const klientB = lagKlient();
	const authB = await signOpp(klientB, epostB, passord);

	// ============================================================
	// Test 1: Auto-bruker-trigger
	// ============================================================
	// Etter signUp er klienten allerede innlogget som A. Sjekk at bruker-raden
	// er auto-opprettet av trg_handle_new_auth_user.
	const brukerA1 = await hentEgenBrukerRad(klientA);
	if (!brukerA1) {
		die(
			"Test 1 — auto-bruker",
			"Bruker-rad ble IKKE auto-opprettet etter signUp.",
			"Kjør 0003_roller.sql i SQL Editor først (trigger trg_handle_new_auth_user mangler).",
		);
	}
	if (brukerA1.auth_user_id !== authA.id) {
		die(
			"Test 1 — auto-bruker",
			"bruker.auth_user_id matcher ikke auth.users.id.",
			{ funnet: brukerA1.auth_user_id, forventet: authA.id },
		);
	}
	if (
		!Array.isArray(brukerA1.rolle) ||
		brukerA1.rolle.length !== 1 ||
		brukerA1.rolle[0] !== "forbruker"
	) {
		die("Test 1 — auto-bruker", "Default rolle skal være ['forbruker'].", {
			funnet: brukerA1.rolle,
		});
	}
	console.log(
		`[verify-T03] Test 1 OK: bruker-rad auto-opprettet med rolle ['forbruker'].`,
	);

	// ============================================================
	// Test 2: sett_min_rolle('produsent') — A blir produsent
	// ============================================================
	const { error: rpcErr } = await klientA.rpc("sett_min_rolle", {
		ny_rolle: "produsent",
	});
	if (rpcErr) {
		die("Test 2 — sett_min_rolle('produsent')", rpcErr.message, rpcErr);
	}
	const brukerA2 = await hentEgenBrukerRad(klientA);
	if (!brukerA2 || !brukerA2.rolle.includes("produsent")) {
		die(
			"Test 2 — sett_min_rolle('produsent')",
			"Rolle 'produsent' ble ikke lagt til.",
			{ funnet: brukerA2 ? brukerA2.rolle : null },
		);
	}
	if (!brukerA2.rolle.includes("forbruker")) {
		die(
			"Test 2 — sett_min_rolle('produsent')",
			"Tidligere rolle 'forbruker' ble fjernet — array-merge feil.",
			{ funnet: brukerA2.rolle },
		);
	}
	console.log(
		`[verify-T03] Test 2 OK: A har nå roller ${JSON.stringify(brukerA2.rolle)}.`,
	);

	// ============================================================
	// Test 3: RLS via rolle — A oppretter produsent+produkt+parti,
	// B skal IKKE se A's parti.
	// ============================================================
	// A er allerede innlogget. Opprett produsent-tenant og parti.
	const { data: prodA, error: prodAErr } = await klientA
		.from("produsent")
		.insert({
			bruker_id: brukerA2.id,
			navn: `Test-A-${sid}`,
			mattilsynet_registrert: true,
		})
		.select()
		.single();
	if (prodAErr) die("Test 3 — insert produsent A", prodAErr.message, prodAErr);

	const { data: produktA, error: prAErr } = await klientA
		.from("produkt")
		.insert({
			produsent_id: prodA.id,
			navn: `Honning T03-A-${sid}`,
			kategori: "honning",
			enhet: "kg",
		})
		.select()
		.single();
	if (prAErr) die("Test 3 — insert produkt A", prAErr.message, prAErr);

	const { data: partiA, error: paAErr } = await klientA
		.from("parti")
		.insert({
			produkt_id: produktA.id,
			kvalitetsklasse: "1_kurant",
			mengde_tilgjengelig: 5,
			selger_av_rekord: "produsent",
			sporings_id: `T03-A-${sid}`,
		})
		.select()
		.single();
	if (paAErr) die("Test 3 — insert parti A", paAErr.message, paAErr);

	console.log(`[verify-T03] A's parti opprettet: ${partiA.id}`);

	// B forsøker å MUTERE A's parti (tenant-mutation isolation).
	// MERK: Etter T06 (parti_select_offentlig_katalog) ser alle authenticated brukere
	// pakkede partis med ledig mengde i B2C-katalog. Tenant-isolasjon = ingen mutasjon.
	const { data: updRes, error: updErr } = await klientB
		.from("parti")
		.update({ status: "kassert" })
		.eq("id", partiA.id)
		.select();
	if (updRes && updRes.length > 0) {
		die(
			"Test 3 — RLS via rolle",
			`ISOLATION BROKEN: B klarte å UPDATE A's parti (${updRes.length} rader).`,
			updRes,
		);
	}
	if (updErr && !/row-level security|permission denied/i.test(updErr.message)) {
		die(
			"Test 3 — B UPDATE A's parti",
			`Uventet feil: ${updErr.message}`,
			updErr,
		);
	}
	console.log(
		`[verify-T03] Test 3 OK: B kan ikke UPDATE A's parti (tenant-mutation isolasjon).`,
	);

	// ============================================================
	// Test 4: sett_min_rolle('admin') skal feile
	// ============================================================
	const { error: admErr } = await klientA.rpc("sett_min_rolle", {
		ny_rolle: "admin",
	});
	if (!admErr) {
		die(
			"Test 4 — sett_min_rolle('admin')",
			"RPC tillot 'admin' — whitelist feilet.",
			"Migrasjon 0003 skal kaste exception ved 'admin'.",
		);
	}
	const brukerA3 = await hentEgenBrukerRad(klientA);
	if (brukerA3 && brukerA3.rolle.includes("admin")) {
		die(
			"Test 4 — sett_min_rolle('admin')",
			"Rolle 'admin' ble likevel lagt til.",
			{ funnet: brukerA3.rolle },
		);
	}
	console.log(
		`[verify-T03] Test 4 OK: 'admin' avvist av RPC (melding: ${admErr.message}).`,
	);

	await klientA.auth.signOut();
	await klientB.auth.signOut();

	console.log("\n[verify-T03] VERIFY-T03 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-T03] Uventet feil:", e);
	process.exit(1);
});
