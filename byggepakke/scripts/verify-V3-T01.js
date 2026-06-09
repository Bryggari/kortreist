#!/usr/bin/env node
/**
 * verify-V3-T01.js — Bekrefter at 0014_verifikasjonsmetadata.sql er applied.
 *
 * Krav:
 *  1. SELECT fra verifikasjonsmetadata returnerer uten "relation does not exist".
 *  2. produsent.matrikkel og produkt.produksjonsmetode kan velges uten kolonne-feil.
 *  3. RLS-test som ole@bonde.no:
 *       - INSERT eier_type='produsent', eier_id=Oles produsent-id → OK.
 *       - INSERT eier_type='produsent', eier_id=fremmed uuid → må feile (RLS).
 *  4. INSERT uten status-feltet → status defaulter til 'selvdeklarert'.
 *     Re-select og bekreft.
 *
 * Mønster: dotenv + @supabase/supabase-js, exit 0 kun hvis alle assert passerer.
 */
require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PASSORD = "Kortreist!2026";
const EPOST_OLE = "ole@bonde.no";

function logg(prefiks, melding) {
	console.log(`[verify-V3-T01] ${prefiks} ${melding}`);
}

function die(steg, melding, ekstra) {
	console.error(`[verify-V3-T01] FEIL ved ${steg}: ${melding}`);
	if (ekstra) console.error("  Detalj:", JSON.stringify(ekstra, null, 2));
	process.exit(1);
}

function lagKlient() {
	return createClient(URL, KEY, {
		auth: {
			autoRefreshToken: false,
			persistSession: false,
			detectSessionInUrl: false,
		},
	});
}

async function signIn(klient, epost) {
	const { data, error } = await klient.auth.signInWithPassword({
		email: epost,
		password: PASSORD,
	});
	if (error) die(`signIn ${epost}`, error.message, error);
	if (!data.session) die(`signIn ${epost}`, "ingen session");
	return data.user.id;
}

async function hentOlesProdusentId(klient) {
	const { data: bruker, error: bErr } = await klient
		.from("bruker")
		.select("id")
		.maybeSingle();
	if (bErr) die("select bruker", bErr.message, bErr);
	if (!bruker) die("bruker", "ingen bruker-rad for Ole");

	const { data: prod, error: pErr } = await klient
		.from("produsent")
		.select("id, navn")
		.eq("bruker_id", bruker.id)
		.maybeSingle();
	if (pErr) die("select produsent (Ole)", pErr.message, pErr);
	if (!prod) die("produsent (Ole)", "ingen produsent funnet");
	return prod;
}

async function main() {
	if (!URL || !KEY) {
		die(
			"env",
			"EXPO_PUBLIC_SUPABASE_URL eller EXPO_PUBLIC_SUPABASE_ANON_KEY mangler i .env",
		);
	}

	console.log("[verify-V3-T01] === V3-T01 verifikasjon startet ===");
	console.log(`[verify-V3-T01] Supabase: ${URL}`);
	console.log("");

	const klient = lagKlient();
	await signIn(klient, EPOST_OLE);
	logg("auth", `innlogget som ${EPOST_OLE}`);

	// ============================================================
	// Krav 1: SELECT fra verifikasjonsmetadata uten relation-feil
	// ============================================================
	{
		const { error } = await klient
			.from("verifikasjonsmetadata")
			.select("id, eier_type, eier_id, ordning, status")
			.limit(1);
		if (error) {
			if (/does not exist/i.test(error.message)) {
				die(
					"select verifikasjonsmetadata",
					`tabellen finnes ikke — kjør 0014_verifikasjonsmetadata.sql i Supabase Studio. ${error.message}`,
					error,
				);
			}
			die("select verifikasjonsmetadata", error.message, error);
		}
		logg("OK", "verifikasjonsmetadata-tabellen finnes og er lesbar");
	}

	// ============================================================
	// Krav 2: produsent.matrikkel og produkt.produksjonsmetode
	// ============================================================
	{
		const { error } = await klient
			.from("produsent")
			.select("matrikkel")
			.limit(1);
		if (error) {
			if (/column .* does not exist/i.test(error.message)) {
				die(
					"select produsent.matrikkel",
					`kolonnen mangler — kjør 0014. ${error.message}`,
					error,
				);
			}
			die("select produsent.matrikkel", error.message, error);
		}
		logg("OK", "produsent.matrikkel finnes");
	}
	{
		const { error } = await klient
			.from("produkt")
			.select("produksjonsmetode")
			.limit(1);
		if (error) {
			if (/column .* does not exist/i.test(error.message)) {
				die(
					"select produkt.produksjonsmetode",
					`kolonnen mangler — kjør 0014. ${error.message}`,
					error,
				);
			}
			die("select produkt.produksjonsmetode", error.message, error);
		}
		logg("OK", "produkt.produksjonsmetode finnes");
	}

	// ============================================================
	// Krav 3a: INSERT som eier → må OK
	// ============================================================
	const ole = await hentOlesProdusentId(klient);
	logg("ole", `produsent.id=${ole.id} navn="${ole.navn}"`);

	const sid = crypto.randomBytes(4).toString("hex");
	const eksternIdEier = `KSL-${sid}-eier`;

	{
		const { data, error } = await klient
			.from("verifikasjonsmetadata")
			.insert({
				eier_type: "produsent",
				eier_id: ole.id,
				ordning: "ksl",
				ekstern_id: eksternIdEier,
				verifisert_dato: "2026-06-01",
				kilde_url: "https://eksempel.test/ksl",
				status: "verifisert",
			})
			.select()
			.single();
		if (error)
			die(
				"insert verifikasjonsmetadata (eier)",
				`forventet OK, fikk feil: ${error.message}`,
				error,
			);
		if (!data || data.status !== "verifisert")
			die(
				"insert verifikasjonsmetadata (eier)",
				"forventet status='verifisert'",
				data,
			);
		logg("OK", `insert som eier OK (id=${data.id}, status=${data.status})`);
	}

	// ============================================================
	// Krav 3b: INSERT med fremmed eier_id → må feile (RLS)
	// ============================================================
	const fremmedUuid = crypto.randomUUID();
	{
		const { data, error } = await klient
			.from("verifikasjonsmetadata")
			.insert({
				eier_type: "produsent",
				eier_id: fremmedUuid,
				ordning: "debio",
				ekstern_id: `DEBIO-${sid}-fremmed`,
				status: "verifisert",
			})
			.select();
		if (!error && data && data.length > 0) {
			die(
				"insert fremmed eier_id",
				`forventet RLS-blokk, men INSERT lyktes (id=${data[0].id})`,
				data,
			);
		}
		if (!error) {
			die("insert fremmed eier_id", "forventet RLS-feil, ingen feil returnert");
		}
		// Forventet: row-level security violation eller liknende.
		logg(
			"OK",
			`insert med fremmed eier_id ble blokkert som forventet: ${error.message}`,
		);
	}

	// ============================================================
	// Krav 4: INSERT uten status → defaulter til 'selvdeklarert'
	// ============================================================
	const eksternIdDefault = `NYT-${sid}-default`;
	let defaultRowId;
	{
		const { data, error } = await klient
			.from("verifikasjonsmetadata")
			.insert({
				eier_type: "produsent",
				eier_id: ole.id,
				ordning: "nyt_norge",
				ekstern_id: eksternIdDefault,
			})
			.select()
			.single();
		if (error)
			die(
				"insert uten status",
				`forventet OK med default, fikk feil: ${error.message}`,
				error,
			);
		if (!data) die("insert uten status", "ingen data returnert");
		defaultRowId = data.id;
		if (data.status !== "selvdeklarert") {
			die(
				"default status",
				`forventet 'selvdeklarert', fikk '${data.status}'`,
				data,
			);
		}
		logg("OK", `insert uten status defaulter til 'selvdeklarert'`);
	}

	// Re-select og bekreft default.
	{
		const { data, error } = await klient
			.from("verifikasjonsmetadata")
			.select("id, status, ordning, ekstern_id")
			.eq("id", defaultRowId)
			.maybeSingle();
		if (error) die("re-select default-rad", error.message, error);
		if (!data) die("re-select default-rad", "rad ikke funnet");
		if (data.status !== "selvdeklarert")
			die(
				"re-select default-rad",
				`forventet 'selvdeklarert' etter persist, fikk '${data.status}'`,
				data,
			);
		if (data.ekstern_id !== eksternIdDefault)
			die("re-select default-rad", `ekstern_id mismatch`, data);
		logg("OK", `re-select bekrefter status='selvdeklarert' (id=${data.id})`);
	}

	console.log("");
	console.log("[verify-V3-T01] VERIFY-V3-T01 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-V3-T01] Uventet feil:", e);
	process.exit(1);
});
