#!/usr/bin/env node
/**
 * verify-V3-T03.js — Bonde parti-flyt: produksjonsmetode + sertifisering.
 *
 * Forutsetninger:
 *   - V3-T01 PASS (verifikasjonsmetadata-tabellen + produkt.produksjonsmetode finnes).
 *   - Ole (ole@bonde.no) eksisterer som produsent.
 *
 * Krav:
 *   1. signIn ole@bonde.no
 *   2. Hent Oles produsent.id.
 *   3. Insert et test-produkt (navn=V3-T03-test-${ts}, kategori=gronnsaker, enhet=kg).
 *   4. UPDATE produkt SET produksjonsmetode='økologisk uten sprøyting' WHERE id=...
 *      Re-select og ASSERT verdien lagret.
 *   5. INSERT verifikasjonsmetadata UTEN status:
 *        eier_type='produkt', eier_id=<test-id>, ordning='debio',
 *        ekstern_id='DEB-12345', verifisert_dato='2026-06-01'.
 *   6. Re-select og ASSERT eier_type='produkt', ordning='debio',
 *      ekstern_id='DEB-12345', status='selvdeklarert' (default).
 *   7. Rydd: slett verifikasjonsmetadata-rad(er) for test-produktet, deretter produktet.
 *
 * Exit 0 kun hvis alle assert passerer.
 *
 * Cleanup-merknad: Test-produktet opprettes med unikt navn (timestamp-suffiks) og
 * eies av Oles produsent. Verifikasjonsmetadata-raden(e) er kun knyttet til dette
 * test-produktet. Begge slettes på slutten — ingen reelle brukerdata berøres.
 */
require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PASSORD = "Kortreist!2026";
const EPOST_OLE = "ole@bonde.no";

function logg(prefiks, melding) {
	console.log(`[verify-V3-T03] ${prefiks} ${melding}`);
}

function die(steg, melding, ekstra) {
	console.error(`[verify-V3-T03] FEIL ved ${steg}: ${melding}`);
	if (ekstra !== undefined)
		console.error("  Detalj:", JSON.stringify(ekstra, null, 2));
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

async function ryddOpp(klient, produktId, label) {
	if (!produktId) return;
	// Slett først verifikasjonsmetadata-rader knyttet til test-produktet.
	// Merk: 0014 har INGEN DELETE-policy på verifikasjonsmetadata.
	// Forsøk likevel — hvis RLS blokkerer, logg som ikke-fatal advarsel.
	const { error: vErr } = await klient
		.from("verifikasjonsmetadata")
		.delete()
		.eq("eier_type", "produkt")
		.eq("eier_id", produktId);
	if (vErr) {
		logg(
			"opprydding",
			`advarsel: kunne ikke slette verifikasjonsmetadata (${vErr.message}). RLS har trolig ingen DELETE-policy — service_role kreves for full cleanup.`,
		);
	} else {
		logg(
			"opprydding",
			`verifikasjonsmetadata for test-produkt slettet (${label})`,
		);
	}

	const { error: pErr } = await klient
		.from("produkt")
		.delete()
		.eq("id", produktId);
	if (pErr) {
		logg(
			"opprydding",
			`advarsel: kunne ikke slette produkt ${produktId}: ${pErr.message}. Test-rad kan måtte slettes manuelt av service_role.`,
		);
	} else {
		logg("opprydding", `test-produkt slettet (${label} id=${produktId})`);
	}
}

async function main() {
	if (!URL || !KEY) {
		die(
			"env",
			"EXPO_PUBLIC_SUPABASE_URL eller EXPO_PUBLIC_SUPABASE_ANON_KEY mangler i .env",
		);
	}

	console.log("[verify-V3-T03] === V3-T03 verifikasjon startet ===");
	console.log(`[verify-V3-T03] Supabase: ${URL}`);
	console.log("");

	const klient = lagKlient();
	await signIn(klient, EPOST_OLE);
	logg("auth", `innlogget som ${EPOST_OLE}`);

	const ole = await hentOlesProdusentId(klient);
	logg("ole", `produsent.id=${ole.id} navn="${ole.navn}"`);

	// ============================================================
	// Krav 3: opprett test-produkt
	// ============================================================
	const testNavn = `V3-T03-test-${Date.now()}`;
	let testProduktId = null;
	{
		const { data, error } = await klient
			.from("produkt")
			.insert({
				produsent_id: ole.id,
				navn: testNavn,
				kategori: "gronnsaker",
				enhet: "kg",
			})
			.select("id, navn, kategori, enhet, produksjonsmetode")
			.single();
		if (error) die("insert test-produkt", error.message, error);
		if (!data) die("insert test-produkt", "ingen data returnert");
		testProduktId = data.id;
		logg(
			"OK",
			`test-produkt opprettet: id=${data.id} navn="${data.navn}" produksjonsmetode=${JSON.stringify(data.produksjonsmetode)}`,
		);
	}

	// Wrap resten i try/catch slik at rydding alltid kjører.
	try {
		// ========================================================
		// Krav 4: UPDATE produkt SET produksjonsmetode, re-select og assert
		// ========================================================
		const forventetMetode = "økologisk uten sprøyting";
		{
			const { error } = await klient
				.from("produkt")
				.update({ produksjonsmetode: forventetMetode })
				.eq("id", testProduktId);
			if (error) die("update produksjonsmetode", error.message, error);
			logg("OK", `UPDATE produksjonsmetode utført`);
		}
		{
			const { data, error } = await klient
				.from("produkt")
				.select("id, produksjonsmetode")
				.eq("id", testProduktId)
				.maybeSingle();
			if (error) die("re-select produksjonsmetode", error.message, error);
			if (!data) die("re-select produksjonsmetode", "rad ikke funnet");
			if (data.produksjonsmetode !== forventetMetode) {
				die(
					"assert produksjonsmetode",
					`forventet "${forventetMetode}", fikk "${data.produksjonsmetode}"`,
					data,
				);
			}
			logg(
				"OK",
				`re-select bekrefter produksjonsmetode="${data.produksjonsmetode}"`,
			);
		}

		// ========================================================
		// Krav 5: INSERT verifikasjonsmetadata UTEN status-feltet
		// ========================================================
		let sertId = null;
		{
			const { data, error } = await klient
				.from("verifikasjonsmetadata")
				.insert({
					eier_type: "produkt",
					eier_id: testProduktId,
					ordning: "debio",
					ekstern_id: "DEB-12345",
					verifisert_dato: "2026-06-01",
				})
				.select("id")
				.single();
			if (error)
				die(
					"insert verifikasjonsmetadata (produkt)",
					`forventet OK, fikk feil: ${error.message}`,
					error,
				);
			if (!data || !data.id)
				die("insert verifikasjonsmetadata (produkt)", "ingen id returnert");
			sertId = data.id;
			logg("OK", `verifikasjonsmetadata insert OK (id=${sertId})`);
		}

		// ========================================================
		// Krav 6: Re-select og assert eier_type, ordning, ekstern_id, status='selvdeklarert'
		// ========================================================
		{
			const { data, error } = await klient
				.from("verifikasjonsmetadata")
				.select(
					"id, eier_type, eier_id, ordning, ekstern_id, verifisert_dato, status",
				)
				.eq("eier_id", testProduktId);
			if (error) die("re-select verifikasjonsmetadata", error.message, error);
			if (!data || data.length === 0)
				die(
					"re-select verifikasjonsmetadata",
					"ingen rad funnet for eier_id=" + testProduktId,
				);
			const rad = data.find((r) => r.id === sertId);
			if (!rad)
				die(
					"re-select verifikasjonsmetadata",
					`forventet rad id=${sertId} mangler`,
					data,
				);

			if (rad.eier_type !== "produkt")
				die(
					"assert eier_type",
					`forventet 'produkt', fikk '${rad.eier_type}'`,
					rad,
				);
			if (rad.ordning !== "debio")
				die("assert ordning", `forventet 'debio', fikk '${rad.ordning}'`, rad);
			if (rad.ekstern_id !== "DEB-12345")
				die(
					"assert ekstern_id",
					`forventet 'DEB-12345', fikk '${rad.ekstern_id}'`,
					rad,
				);
			if (rad.status !== "selvdeklarert")
				die(
					"assert status default",
					`forventet 'selvdeklarert' (default), fikk '${rad.status}'`,
					rad,
				);
			logg(
				"OK",
				`re-select bekrefter eier_type=produkt, ordning=debio, ekstern_id=DEB-12345, status=selvdeklarert (default)`,
			);
		}
	} finally {
		// ============================================================
		// Krav 7: rydd opp (alltid, også ved feil over)
		// ============================================================
		await ryddOpp(klient, testProduktId, testNavn);
	}

	console.log("");
	console.log("[verify-V3-T03] VERIFY-V3-T03 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-V3-T03] Uventet feil:", e);
	if (e && e.stack) console.error(e.stack);
	process.exit(1);
});
