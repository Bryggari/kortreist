#!/usr/bin/env node
/**
 * verify-T07.js — Beviser T07: checkout + Vipps (test) + Hendelse B + avrunding → depot.
 *
 * Forutsetter:
 *   - .env med EXPO_PUBLIC_SUPABASE_URL og EXPO_PUBLIC_SUPABASE_ANON_KEY
 *   - Migrasjonene 0001..0007 er kjørt
 *   - Supabase Auth: "Confirm email" er DISABLED
 *
 * Tester:
 *   1. To-bilag (agent + prinsipal): kjøp parti fra produsent A (selger='produsent')
 *      og parti fra produsent B (selger='kortreist'). Verifiser at det opprettes
 *      ett salgsbilag med utsteder='produsent' (kun A-linje) og ett med
 *      utsteder='kortreist' (B-linje + levering + provisjon).
 *   2. MVA per linje (§7): vare-linjer 0.150, levering+provisjon 0.250.
 *   3. Avrunding til stiftelse (§14-R6): brutto = 328.30 → ceil = 329.00,
 *      avrunding = 0.70. Verifiseres på ordre + betaling.
 *
 * Exit 0 KUN hvis alle 3 tester passerer.
 */

require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

function die(steg, melding, ekstra) {
	console.error(`[verify-T07] FEIL ved ${steg}: ${melding}`);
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

async function pakkParti(klient, produktId, mengde, pris, selger) {
	const { data, error } = await klient.rpc("pakk_signer_hendelse_a", {
		p_produkt_id: produktId,
		p_kvalitetsklasse: selger === "kortreist" ? "2_ukurant" : "1_kurant",
		p_mengde_tilgjengelig: mengde,
		p_selger_av_rekord: selger,
		p_holdbarhet: "2027-12-31",
		p_pris_grunnlag: pris,
		p_temp_sone: "kjøl",
		p_signatur: "T07",
		p_mva_sats: 0.15,
	});
	if (error)
		die(`pakk_signer_hendelse_a (produkt ${produktId})`, error.message, error);
	return data;
}

/**
 * Setter spread_grunnlag direkte på parti — krever eier-klient (RLS).
 * (Spread settes utenfor pakk_signer for å unngå utvidet RPC-signatur i T05.)
 */
async function settSpread(klient, partiId, spread) {
	const { error } = await klient
		.from("parti")
		.update({ spread_grunnlag: spread })
		.eq("id", partiId);
	if (error) die(`update parti spread (${partiId})`, error.message, error);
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
	selger,
	spread,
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
	const parti = await pakkParti(klient, produkt.id, mengde, pris, selger);
	if (selger === "kortreist" && spread !== undefined) {
		await settSpread(klient, parti.parti_id, spread);
	}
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

async function hentSalgsbilagForOrdre(forbrukerKlient, ordreId) {
	// RLS salgsbilag_select_forbruker tillater forbruker å se egne ordres bilag.
	const { data, error } = await forbrukerKlient
		.from("salgsbilag")
		.select("id, utsteder, linjer, er_mal, ordre_id")
		.eq("ordre_id", ordreId)
		.eq("er_mal", false);
	if (error) die(`hent salgsbilag (ordre ${ordreId})`, error.message, error);
	return data ?? [];
}

async function hentOrdrelinjerSomForbruker(forbrukerKlient, ordreId) {
	// RLS ordrelinje_select_forbruker tillater forbruker å se egne linjer.
	const { data, error } = await forbrukerKlient
		.from("ordrelinje")
		.select(
			"id, parti_id, mengde, enhetspris, linjetype, selger_av_rekord, mva_sats, take_rate_belop, spread_belop",
		)
		.eq("ordre_id", ordreId);
	if (error) die(`hent ordrelinjer (ordre ${ordreId})`, error.message, error);
	return data ?? [];
}

async function hentOrdre(forbrukerKlient, ordreId) {
	const { data, error } = await forbrukerKlient
		.from("ordre")
		.select("id, status, belop_brutto, avrunding_til_stiftelse, leveringsgebyr")
		.eq("id", ordreId)
		.single();
	if (error) die(`hent ordre (${ordreId})`, error.message, error);
	return data;
}

async function hentBetaling(forbrukerKlient, ordreId) {
	const { data, error } = await forbrukerKlient
		.from("betaling")
		.select(
			"id, belop, take_rate, spread, leveringsgebyr, avrunding_til_stiftelse, status",
		)
		.eq("ordre_id", ordreId)
		.single();
	if (error) die(`hent betaling (ordre ${ordreId})`, error.message, error);
	return data;
}

async function reserverOgKjop(forbrukerKlient, kurvId, parti, vippsRef) {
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
		p_vipps_ref: vippsRef,
		p_leveringsgebyr: 49.0,
		p_avrund_oppover: true,
		p_provisjonsats: 0.1,
	});
	if (error) die("ordre_betalt_hendelse_b", error.message, error);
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

function naer(a, b, toleranse = 0.01) {
	return Math.abs(Number(a) - Number(b)) <= toleranse;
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

	console.log(`[verify-T07] Run-ID: ${sid}`);

	// ============================================================
	// Test 1 — to-bilag (agent + prinsipal)
	// ============================================================
	console.log("[verify-T07] Test 1: to-bilag (agent + prinsipal)");

	const epostA = `kortreistest.t07.A.${sid}@gmail.com`;
	const epostB = `kortreistest.t07.B.${sid}@gmail.com`;
	const epostC = `kortreistest.t07.C.${sid}@gmail.com`;

	// Produsent A: pris 100 kr × 2 = 200 (agent — selger=produsent)
	const A = await lagProdusentMedParti(
		epostA,
		passord,
		`Produsent-A-${sid}`,
		`Honning-A-${sid}`,
		"honning",
		"kg",
		10.0,
		100.0,
		"produsent",
	);
	// Produsent B: pris 80 kr × 1 = 80 (prinsipal — selger=kortreist, spread=20)
	const B = await lagProdusentMedParti(
		epostB,
		passord,
		`Produsent-B-${sid}`,
		`Egg-B-${sid}`,
		"egg",
		"stk",
		12.0,
		80.0,
		"kortreist",
		20.0,
	);

	const partiAId = A.parti.parti_id;
	const partiBId = B.parti.parti_id;
	if (!partiAId || !partiBId)
		die("Test 1 — pakk", "parti_id mangler fra pakk_signer", { A, B });

	const C = await lagForbruker(epostC, passord);

	await leggLinjerIKurv(C.klient, [
		{ parti_id: partiAId, mengde: 2 },
		{ parti_id: partiBId, mengde: 1 },
	]);
	const kurv = await hentAktivKurv(C.klient);
	if (!kurv) die("Test 1 — kurv mangler", "Forbruker har ikke kurv.");

	const svar = await reserverOgKjop(
		C.klient,
		kurv.id,
		[
			{ parti_id: partiAId, mengde: 2 },
			{ parti_id: partiBId, mengde: 1 },
		],
		`vipps-test-ref-${sid}-1`,
	);
	if (!svar || !svar.ordre_id)
		die("Test 1 — hendelse B svar", "Mangler ordre_id i svaret.", svar);

	const ordre1Id = svar.ordre_id;

	const ordre1 = await hentOrdre(C.klient, ordre1Id);
	if (ordre1.status !== "betalt")
		die(
			"Test 1 — ordre.status",
			`Forventet 'betalt', fant '${ordre1.status}'.`,
			ordre1,
		);

	const bilag1 = await hentSalgsbilagForOrdre(C.klient, ordre1Id);
	if (bilag1.length !== 2)
		die(
			"Test 1 — antall salgsbilag",
			`Forventet 2 (produsent + kortreist), fant ${bilag1.length}.`,
			bilag1,
		);

	const bilagProdusent = bilag1.find((b) => b.utsteder === "produsent");
	const bilagKortreist = bilag1.find((b) => b.utsteder === "kortreist");
	if (!bilagProdusent)
		die(
			"Test 1 — produsent-bilag mangler",
			"Forventet bilag med utsteder='produsent'.",
			bilag1,
		);
	if (!bilagKortreist)
		die(
			"Test 1 — kortreist-bilag mangler",
			"Forventet bilag med utsteder='kortreist'.",
			bilag1,
		);

	const linjerProdusent = bilagProdusent.linjer ?? [];
	if (!Array.isArray(linjerProdusent) || linjerProdusent.length !== 1)
		die(
			"Test 1 — produsent-bilag linjer",
			`Forventet 1 linje (P_A), fant ${linjerProdusent.length}.`,
			linjerProdusent,
		);
	if (String(linjerProdusent[0].parti_id) !== String(partiAId))
		die(
			"Test 1 — produsent-bilag parti_id",
			`Forventet ${partiAId}, fant ${linjerProdusent[0].parti_id}.`,
			linjerProdusent[0],
		);

	const linjerKortreist = bilagKortreist.linjer ?? [];
	const partiIderIKortreistBilag = linjerKortreist
		.map((l) => (l.parti_id ? String(l.parti_id) : null))
		.filter(Boolean);
	if (!partiIderIKortreistBilag.includes(String(partiBId)))
		die(
			"Test 1 — kortreist-bilag mangler P_B",
			`Forventet parti_id ${partiBId} blant linjene.`,
			linjerKortreist,
		);
	const harLevering = linjerKortreist.some((l) => l.linjetype === "levering");
	if (!harLevering)
		die(
			"Test 1 — kortreist-bilag mangler levering",
			"Forventet linjetype='levering' i kortreist-bilag.",
			linjerKortreist,
		);

	console.log(
		`[verify-T07] Test 1 OK: 2 bilag (produsent har P_A, kortreist har P_B + levering${linjerKortreist.some((l) => l.linjetype === "provisjon") ? " + provisjon" : ""}).`,
	);

	// ============================================================
	// Test 2 — MVA per linje
	// ============================================================
	console.log("[verify-T07] Test 2: MVA per linje");

	const ordrelinjer = await hentOrdrelinjerSomForbruker(C.klient, ordre1Id);
	if (ordrelinjer.length < 3)
		die(
			"Test 2 — antall ordrelinjer",
			`Forventet >=3 (vare-A, vare-B, levering), fant ${ordrelinjer.length}.`,
			ordrelinjer,
		);

	const linjeA = ordrelinjer.find(
		(l) => l.linjetype === "vare" && String(l.parti_id) === String(partiAId),
	);
	const linjeB = ordrelinjer.find(
		(l) => l.linjetype === "vare" && String(l.parti_id) === String(partiBId),
	);
	const linjeLevering = ordrelinjer.find((l) => l.linjetype === "levering");
	const linjeProvisjon = ordrelinjer.find((l) => l.linjetype === "provisjon");

	if (!linjeA || Number(linjeA.mva_sats) !== 0.15)
		die(
			"Test 2 — vare-linje A MVA",
			`Forventet 0.150 på vare-linje for P_A, fant ${linjeA ? linjeA.mva_sats : "ingen linje"}.`,
			linjeA,
		);
	if (!linjeB || Number(linjeB.mva_sats) !== 0.15)
		die(
			"Test 2 — vare-linje B MVA",
			`Forventet 0.150 på vare-linje for P_B, fant ${linjeB ? linjeB.mva_sats : "ingen linje"}.`,
			linjeB,
		);
	if (!linjeLevering || Number(linjeLevering.mva_sats) !== 0.25)
		die(
			"Test 2 — leveringslinje MVA",
			`Forventet 0.250 på leveringslinje, fant ${linjeLevering ? linjeLevering.mva_sats : "ingen linje"}.`,
			linjeLevering,
		);
	if (linjeProvisjon && Number(linjeProvisjon.mva_sats) !== 0.25)
		die(
			"Test 2 — provisjonslinje MVA",
			`Forventet 0.250 på provisjonslinje, fant ${linjeProvisjon.mva_sats}.`,
			linjeProvisjon,
		);

	// Verifiser selger_av_rekord
	if (linjeA.selger_av_rekord !== "produsent")
		die(
			"Test 2 — linje A selger_av_rekord",
			`Forventet 'produsent', fant '${linjeA.selger_av_rekord}'.`,
		);
	if (linjeB.selger_av_rekord !== "kortreist")
		die(
			"Test 2 — linje B selger_av_rekord",
			`Forventet 'kortreist', fant '${linjeB.selger_av_rekord}'.`,
		);

	console.log(
		`[verify-T07] Test 2 OK: vare=0.150, levering=0.250${linjeProvisjon ? ", provisjon=0.250" : ""}; selger_av_rekord korrekt per linje.`,
	);

	// ============================================================
	// Test 3 — avrunding til depot
	// ============================================================
	console.log("[verify-T07] Test 3: avrunding til depot (stiftelse)");

	const epostD = `kortreistest.t07.D.${sid}@gmail.com`;
	const epostE = `kortreistest.t07.E.${sid}@gmail.com`;
	const epostF = `kortreistest.t07.F.${sid}@gmail.com`;

	// P_D pris=99.50 × 2 = 199.00 (agent)
	const D = await lagProdusentMedParti(
		epostD,
		passord,
		`Produsent-D-${sid}`,
		`Honning-D-${sid}`,
		"honning",
		"kg",
		10.0,
		99.5,
		"produsent",
	);
	// P_E pris=80.30 × 1 = 80.30 (prinsipal, spread=10)
	const E = await lagProdusentMedParti(
		epostE,
		passord,
		`Produsent-E-${sid}`,
		`Egg-E-${sid}`,
		"egg",
		"stk",
		12.0,
		80.3,
		"kortreist",
		10.0,
	);

	const partiDId = D.parti.parti_id;
	const partiEId = E.parti.parti_id;

	const F = await lagForbruker(epostF, passord);

	await leggLinjerIKurv(F.klient, [
		{ parti_id: partiDId, mengde: 2 },
		{ parti_id: partiEId, mengde: 1 },
	]);
	const kurvF = await hentAktivKurv(F.klient);
	if (!kurvF) die("Test 3 — kurv mangler", "F har ikke kurv.");

	const svar2 = await reserverOgKjop(
		F.klient,
		kurvF.id,
		[
			{ parti_id: partiDId, mengde: 2 },
			{ parti_id: partiEId, mengde: 1 },
		],
		`vipps-test-ref-${sid}-2`,
	);
	const ordre2Id = svar2.ordre_id;

	// Forventet:
	// varer: 99.50*2 + 80.30*1 = 199.00 + 80.30 = 279.30
	// + levering 49.00 = 328.30
	// ceil(328.30) = 329.00
	// avrunding = 329.00 - 328.30 = 0.70
	const forventetBruttoFørAvrund = 99.5 * 2 + 80.3 * 1 + 49.0; // 328.30
	const forventetEtterAvrund = Math.ceil(forventetBruttoFørAvrund); // 329
	const forventetAvrunding = forventetEtterAvrund - forventetBruttoFørAvrund; // 0.70

	const ordre2 = await hentOrdre(F.klient, ordre2Id);
	if (!naer(ordre2.belop_brutto, forventetEtterAvrund, 0.01))
		die(
			"Test 3 — ordre.belop_brutto",
			`Forventet ${forventetEtterAvrund}, fant ${ordre2.belop_brutto}.`,
			ordre2,
		);
	if (!naer(ordre2.avrunding_til_stiftelse, forventetAvrunding, 0.01))
		die(
			"Test 3 — ordre.avrunding_til_stiftelse",
			`Forventet ${forventetAvrunding.toFixed(2)}, fant ${ordre2.avrunding_til_stiftelse}.`,
			ordre2,
		);

	const betaling2 = await hentBetaling(F.klient, ordre2Id);
	if (!naer(betaling2.belop, forventetEtterAvrund, 0.01))
		die(
			"Test 3 — betaling.belop",
			`Forventet ${forventetEtterAvrund}, fant ${betaling2.belop}.`,
			betaling2,
		);
	if (!naer(betaling2.avrunding_til_stiftelse, forventetAvrunding, 0.01))
		die(
			"Test 3 — betaling.avrunding_til_stiftelse",
			`Forventet ${forventetAvrunding.toFixed(2)}, fant ${betaling2.avrunding_til_stiftelse}.`,
			betaling2,
		);

	// Verifiser at avrunding IKKE er bokført som take_rate (§14-R6, separat regnskaps-tag).
	const ordrelinjer2 = await hentOrdrelinjerSomForbruker(F.klient, ordre2Id);
	const agentLinjeD = ordrelinjer2.find(
		(l) => l.linjetype === "vare" && String(l.parti_id) === String(partiDId),
	);
	if (!agentLinjeD)
		die("Test 3 — fant ikke agent-linje for D", "Mangler vare-linje for P_D.");
	// take_rate på agent-linje D: 99.50 * 2 * 0.10 = 19.90
	const forventetTakeRate = Math.round(99.5 * 2 * 0.1 * 100) / 100;
	if (!naer(agentLinjeD.take_rate_belop, forventetTakeRate, 0.01))
		die(
			"Test 3 — take_rate på agent-linje",
			`Forventet ${forventetTakeRate.toFixed(2)} (= 99.50*2*0.10), fant ${agentLinjeD.take_rate_belop}.`,
			agentLinjeD,
		);
	// Take_rate skal IKKE inneholde avrundingsbeløpet.
	if (
		naer(
			agentLinjeD.take_rate_belop,
			forventetTakeRate + forventetAvrunding,
			0.001,
		)
	)
		die(
			"Test 3 — take_rate skal IKKE inkludere avrunding",
			`Avrundingsbeløpet (${forventetAvrunding.toFixed(2)}) skal ikke være i take_rate.`,
			agentLinjeD,
		);

	console.log(
		`[verify-T07] Test 3 OK: brutto=${forventetBruttoFørAvrund.toFixed(2)} → ceil=${forventetEtterAvrund}.00, avrunding=${forventetAvrunding.toFixed(2)} på ordre+betaling. Take_rate er separat fra avrunding.`,
	);

	// ============================================================
	// Logg ut forbrukere (best-effort). Produsent-klienter beholdes
	// av RLS-årsaker (kan tape session, men de er ikke gjenbrukt).
	// ============================================================
	await Promise.all([C.klient.auth.signOut(), F.klient.auth.signOut()]);

	console.log("\n[verify-T07] VERIFY-T07 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-T07] Uventet feil:", e);
	process.exit(1);
});
