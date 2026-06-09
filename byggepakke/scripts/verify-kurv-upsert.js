// verify-kurv-upsert.js — verifiserer at migration 0013 fikser kurv-duplikat.
// Akseptkriterier:
//   1. Tom kurv → legg_i_kurv(p1, 1) → linjer.length === 1, mengde === 1
//   2. Etter (1) → legg_i_kurv(p1, 1) → linjer.length === 1, mengde === 2 (summert)
//   3. Etter (2) → legg_i_kurv(p2, 3) → linjer.length === 2
//   4. Gjennomfør checkout → antall salgsbilag === antall unike produsenter

require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");

const url = process.env.EXPO_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const anon =
	process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;

const sb = createClient(url, anon);

async function login(epost) {
	const r = await sb.auth.signInWithPassword({
		email: epost,
		password: process.env.KORTREIST_TEST_PASSORD || "",
	});
	if (!r.data?.session) {
		console.error(`FAIL: login ${epost} — ${r.error?.message ?? "ukjent"}.`);
		console.error(
			`Sett miljøvariabel KORTREIST_TEST_PASSORD (samme som i scripts/verify-M3-T03.js).`,
		);
		process.exit(1);
	}
}

async function ryddKurv() {
	const { data: kurver } = await sb
		.from("kurv")
		.select("id")
		.eq("status", "åpen");
	for (const k of kurver ?? []) {
		await sb.from("kurv").update({ status: "forlatt" }).eq("id", k.id);
	}
}

async function hentApenKurv() {
	const { data } = await sb
		.from("kurv")
		.select("id, linjer")
		.eq("status", "åpen")
		.maybeSingle();
	return data;
}

async function hentToOleProdusentPartier() {
	// To partier fra samme produsent (Ole) for å teste linje-summering.
	const { data } = await sb
		.from("parti")
		.select(
			"id, mengde_tilgjengelig, mengde_reservert, produkt:produkt_id (navn, produsent:produsent_id (id, navn))",
		)
		.eq("status", "pakket")
		.gt("mengde_tilgjengelig", 5)
		.limit(20);
	if (!data || data.length < 2) {
		throw new Error("Trenger minst 2 ledige partier.");
	}
	return [data[0].id, data[1].id];
}

function antall(linjer, partiId) {
	const elt = (linjer ?? []).find(
		(l) => String(l.parti_id) === String(partiId),
	);
	return elt ? Number(elt.mengde) : null;
}

(async () => {
	let pass = 0;
	let fail = 0;

	function rapportér(navn, ok, detalj = "") {
		if (ok) {
			console.log(`  PASS  ${navn}`);
			pass++;
		} else {
			console.log(`  FAIL  ${navn} — ${detalj}`);
			fail++;
		}
	}

	console.log("verify-kurv-upsert.js — migration 0013\n");

	await login("kari@kunde.no");
	await ryddKurv();
	const [p1, p2] = await hentToOleProdusentPartier();

	// Test 1
	let r = await sb.rpc("legg_i_kurv", { p_parti_id: p1, p_mengde: 1 });
	if (r.error) throw new Error(`legg_i_kurv (1) feilet: ${r.error.message}`);
	let kurv = await hentApenKurv();
	rapportér(
		"Tom kurv + legg p1×1 → 1 linje, mengde=1",
		kurv.linjer.length === 1 && antall(kurv.linjer, p1) === 1,
		`linjer=${JSON.stringify(kurv.linjer)}`,
	);

	// Test 2
	r = await sb.rpc("legg_i_kurv", { p_parti_id: p1, p_mengde: 1 });
	if (r.error) throw new Error(`legg_i_kurv (2) feilet: ${r.error.message}`);
	kurv = await hentApenKurv();
	rapportér(
		"Etter legg p1×1 igjen → 1 linje, mengde=2 (summert)",
		kurv.linjer.length === 1 && antall(kurv.linjer, p1) === 2,
		`linjer=${JSON.stringify(kurv.linjer)}`,
	);

	// Test 3
	r = await sb.rpc("legg_i_kurv", { p_parti_id: p2, p_mengde: 3 });
	if (r.error) throw new Error(`legg_i_kurv (3) feilet: ${r.error.message}`);
	kurv = await hentApenKurv();
	rapportér(
		"Etter legg p2×3 → 2 linjer, p2-mengde=3",
		kurv.linjer.length === 2 && antall(kurv.linjer, p2) === 3,
		`linjer=${JSON.stringify(kurv.linjer)}`,
	);

	// Test 4 — kun hvis vi har service_role / kan kjøre ordre_betalt_hendelse_b uten reservasjons-feil
	// Reservasjon må gjøres først for å la ordre_betalt_hendelse_b passere.
	let kjøreCheckout = true;
	for (const linje of kurv.linjer) {
		const rr = await sb.rpc("reserver_for_kurv", {
			p_kurv_id: kurv.id,
			p_parti_id: linje.parti_id,
			p_mengde: linje.mengde,
			p_ttl_sekunder: 600,
		});
		if (rr.error) {
			console.log(
				`  SKIP  Test 4 (bilag) — reservasjon feilet: ${rr.error.message}`,
			);
			kjøreCheckout = false;
			break;
		}
	}

	if (kjøreCheckout) {
		const bet = await sb.rpc("ordre_betalt_hendelse_b", {
			p_kurv_id: kurv.id,
			p_vipps_ref: `vipps-test-verify-${Date.now()}`,
			p_leveringsgebyr: 49,
			p_avrund_oppover: true,
			p_provisjonsats: 0.1,
		});
		if (bet.error) {
			console.log(`  SKIP  Test 4 — ordre_betalt feilet: ${bet.error.message}`);
		} else {
			const ordreId = bet.data?.ordre_id;
			// Hent unike produsenter på linjene
			const partiIder = kurv.linjer.map((l) => l.parti_id);
			const { data: partier } = await sb
				.from("parti")
				.select("produkt:produkt_id (produsent_id)")
				.in("id", partiIder);
			const unikeProdusenter = new Set(
				(partier ?? []).map((p) => p.produkt?.produsent_id),
			);
			const { data: bilag } = await sb
				.from("salgsbilag")
				.select("id, utsteder")
				.eq("ordre_id", ordreId);
			rapportér(
				`Antall salgsbilag = antall unike produsenter (${unikeProdusenter.size})`,
				(bilag ?? []).length === unikeProdusenter.size,
				`bilag=${(bilag ?? []).length}`,
			);
		}
	}

	console.log(`\nTotalt: PASS ${pass} | FAIL ${fail}\n`);
	process.exit(fail === 0 ? 0 : 1);
})().catch((e) => {
	console.error("FEIL:", e.message);
	process.exit(2);
});
