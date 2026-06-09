#!/usr/bin/env node
// seed-huseby.js — Curated seed for M2+ B2C-løft.
// Kjøres ETTER purge-m2plus.sql. Logger inn som ole@bonde.no og:
//   1) Omdøper hans produsent til «Huseby Gård» + sett historie/opprinnelse.
//   2) Oppretter 15 curated produkter med varierte priser, klasser og enheter.
//   3) Oppretter ett parti per produkt via pakk_signer_hendelse_a.
//   4) Overstyrer kvalitetsklasse til E (med rescue_story) for reddet-varer.
//
// Bilder hentes med hent-seed-bilder.js etterpå (samme Pexels-pipeline).

const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });
const { createClient } = require("@supabase/supabase-js");

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PASSORD = process.env.KORTREIST_TEST_PASSORD || "";
const MVA_VARE = 0.15;

if (!URL || !KEY) {
	console.error("Mangler EXPO_PUBLIC_SUPABASE_URL / ANON_KEY i .env.");
	process.exit(1);
}
if (!PASSORD) {
	console.error("Mangler KORTREIST_TEST_PASSORD-miljøvariabel.");
	process.exit(1);
}

const sb = createClient(URL, KEY);

// ============================================================
// Curated sortiment — 15 produkter
// ============================================================
const PRODUKTER = [
	{
		navn: "Norske gulrøtter",
		kategori: "gronnsaker",
		enhet: "kg",
		pris: 35,
		klasse: "A",
		oppbevaring: "Kjølig 0–4 °C",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 167,
			energi_kcal: 41,
			fett: 0.2,
			karbo: 9.6,
			sukker: 4.7,
			protein: 0.9,
			salt: 0.07,
		},
		temp: "kjøl",
	},
	{
		navn: "Mandelpotet",
		kategori: "gronnsaker",
		enhet: "kg",
		pris: 49,
		klasse: "A",
		oppbevaring: "Mørkt og kjølig",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 322,
			energi_kcal: 77,
			fett: 0.1,
			karbo: 17,
			sukker: 0.8,
			protein: 2,
		},
		temp: "kjøl",
	},
	{
		navn: "Rødbete",
		kategori: "gronnsaker",
		enhet: "kg",
		pris: 39,
		klasse: "A",
		oppbevaring: "Kjølig 0–4 °C",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 180,
			energi_kcal: 43,
			fett: 0.2,
			karbo: 9.6,
			sukker: 6.8,
			protein: 1.6,
			salt: 0.18,
		},
		temp: "kjøl",
	},
	{
		navn: "Kålrot",
		kategori: "gronnsaker",
		enhet: "stk",
		pris: 25,
		klasse: "A",
		oppbevaring: "Kjølig 0–4 °C",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 159,
			energi_kcal: 38,
			fett: 0.2,
			karbo: 8.6,
			sukker: 4.5,
			protein: 1.1,
		},
		temp: "kjøl",
	},
	{
		navn: "Gul løk",
		kategori: "gronnsaker",
		enhet: "kg",
		pris: 29,
		klasse: "A",
		oppbevaring: "Tørt og luftig",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 167,
			energi_kcal: 40,
			fett: 0.1,
			karbo: 9.3,
			sukker: 4.2,
			protein: 1.1,
		},
		temp: "ambient",
	},
	{
		navn: "Frittgående gårdsegg L",
		kategori: "egg",
		enhet: "stk",
		pris: 6,
		klasse: "A",
		oppbevaring: "Kjøl 0–4 °C",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 605,
			energi_kcal: 145,
			fett: 9.9,
			mettet_fett: 3.2,
			karbo: 0.5,
			protein: 13,
			salt: 0.4,
		},
		temp: "kjøl",
	},
	{
		navn: "Økologiske egg M",
		kategori: "egg",
		enhet: "stk",
		pris: 7.5,
		klasse: "A",
		oppbevaring: "Kjøl 0–4 °C",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 595,
			energi_kcal: 142,
			fett: 9.5,
			mettet_fett: 3,
			karbo: 0.5,
			protein: 12.8,
			salt: 0.4,
		},
		temp: "kjøl",
	},
	{
		navn: "Jordbær, friske",
		kategori: "frukt_baer",
		enhet: "kg",
		pris: 149,
		klasse: "A",
		oppbevaring: "Kjøl 0–4 °C, spises raskt",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 136,
			energi_kcal: 32,
			fett: 0.3,
			karbo: 7.7,
			sukker: 4.9,
			protein: 0.7,
		},
		temp: "kjøl",
	},
	{
		navn: "Bringebær, friske",
		kategori: "frukt_baer",
		enhet: "kg",
		pris: 169,
		klasse: "A",
		oppbevaring: "Kjøl 0–4 °C",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 220,
			energi_kcal: 52,
			fett: 0.7,
			karbo: 11.9,
			sukker: 4.4,
			protein: 1.2,
		},
		temp: "kjøl",
	},
	{
		navn: "Sommerhonning, flytende",
		kategori: "honning",
		enhet: "stk",
		pris: 89,
		klasse: "A",
		oppbevaring: "Tørt, romtemp",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 1272,
			energi_kcal: 304,
			fett: 0,
			karbo: 82.4,
			sukker: 82.1,
			protein: 0.3,
		},
		temp: "ambient",
	},
	{
		navn: "Lynghonning",
		kategori: "honning",
		enhet: "stk",
		pris: 119,
		klasse: "A",
		oppbevaring: "Tørt, romtemp",
		opprinnelse: "Huseby Gård, Hallingdal (lyngbeite)",
		naering: {
			energi_kj: 1272,
			energi_kcal: 304,
			fett: 0,
			karbo: 82.4,
			sukker: 82.1,
			protein: 0.3,
		},
		temp: "ambient",
	},
	{
		navn: "Eplemost, naturlig",
		kategori: "drikke",
		enhet: "l",
		pris: 65,
		klasse: "A",
		oppbevaring: "Kjøl etter åpning",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 191,
			energi_kcal: 46,
			fett: 0.1,
			karbo: 11.3,
			sukker: 10.4,
			protein: 0.1,
		},
		temp: "kjøl",
	},
	// ===== Reddet-varer (klasse E) =====
	{
		navn: "Reddede gulrøtter (krokete)",
		kategori: "reddet_mat",
		enhet: "kg",
		pris: 19,
		klasse: "E",
		rescue_story:
			"Krokete fasong som ikke passer butikk-spec. Like sprø som de pene.",
		oppbevaring: "Kjølig 0–4 °C",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 167,
			energi_kcal: 41,
			fett: 0.2,
			karbo: 9.6,
			sukker: 4.7,
			protein: 0.9,
			salt: 0.07,
		},
		temp: "kjøl",
	},
	{
		navn: "Reddet eplemost (kort dato)",
		kategori: "reddet_mat",
		enhet: "l",
		pris: 35,
		klasse: "E",
		rescue_story:
			"3 dager igjen av holdbarheten. Smaker like friskt — frys hvis du ikke rekker å drikke den.",
		oppbevaring: "Kjøl, drikk raskt",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 191,
			energi_kcal: 46,
			fett: 0.1,
			karbo: 11.3,
			sukker: 10.4,
			protein: 0.1,
		},
		temp: "kjøl",
	},
	{
		navn: "Overskuddsegg fra gård",
		kategori: "reddet_mat",
		enhet: "stk",
		pris: 3,
		klasse: "E",
		rescue_story:
			"Overproduksjon denne uka. Halv pris fordi ingen butikkavtale tar dem.",
		oppbevaring: "Kjøl 0–4 °C",
		opprinnelse: "Huseby Gård, Hallingdal",
		naering: {
			energi_kj: 605,
			energi_kcal: 145,
			fett: 9.9,
			mettet_fett: 3.2,
			karbo: 0.5,
			protein: 13,
			salt: 0.4,
		},
		temp: "kjøl",
	},
];

function die(steg, melding, ekstra) {
	console.error(`FEIL i ${steg}: ${melding}`);
	if (ekstra) console.error(ekstra);
	process.exit(1);
}

async function main() {
	// 1) Logg inn som Ole
	const innlogg = await sb.auth.signInWithPassword({
		email: "ole@bonde.no",
		password: PASSORD,
	});
	if (!innlogg.data?.session) {
		die("login", innlogg.error?.message ?? "ukjent");
	}
	const bruker_auth_id = innlogg.data.user.id;

	// 2) Finn Ole's bruker-rad + produsent
	const { data: brukerRad } = await sb
		.from("bruker")
		.select("id")
		.eq("auth_user_id", bruker_auth_id)
		.maybeSingle();
	if (!brukerRad) die("hent bruker", "Bruker-rad ikke funnet for ole");

	const { data: produsent } = await sb
		.from("produsent")
		.select("id, navn")
		.eq("bruker_id", brukerRad.id)
		.maybeSingle();
	if (!produsent) die("hent produsent", "Produsent ikke funnet for ole");

	console.log(`Logget inn. Produsent «${produsent.navn}» → «Huseby Gård».`);

	// 3) Omdøp produsent til «Huseby Gård»
	const { error: oppErr } = await sb
		.from("produsent")
		.update({
			navn: "Huseby Gård",
			historie:
				"Småskala gård i Hallingdal. Drives av Ole og familien. " +
				"Vi dyrker grønnsaker og bær, holder frittgående høns, " +
				"og samler honning fra egne bikuber i lyngbeite.",
			tags: ["småskala", "Hallingdal", "frittgående"],
		})
		.eq("id", produsent.id);
	if (oppErr) die("update produsent", oppErr.message);

	// 4) Opprett produkter + partier
	let antallProdukter = 0;
	let antallPartier = 0;
	for (const p of PRODUKTER) {
		const { data: nyttProdukt, error: prodErr } = await sb
			.from("produkt")
			.insert({
				produsent_id: produsent.id,
				navn: p.navn,
				kategori: p.kategori,
				enhet: p.enhet,
				naering: p.naering ?? {},
				oppbevaring: p.oppbevaring ?? null,
				opprinnelse: p.opprinnelse ?? null,
			})
			.select("id")
			.single();
		if (prodErr) die(`insert produkt ${p.navn}`, prodErr.message);
		antallProdukter++;

		const holdbarhet = new Date();
		holdbarhet.setDate(
			holdbarhet.getDate() + (p.kategori === "reddet_mat" ? 7 : 60),
		);
		const mengde =
			p.enhet === "kg"
				? 15 + Math.floor(Math.random() * 20)
				: p.enhet === "l"
					? 20 + Math.floor(Math.random() * 25)
					: 30 + Math.floor(Math.random() * 50);

		const { data: partiData, error: partiErr } = await sb.rpc(
			"pakk_signer_hendelse_a",
			{
				p_produkt_id: nyttProdukt.id,
				p_kvalitetsklasse: "A",
				p_mengde_tilgjengelig: mengde,
				p_selger_av_rekord: "produsent",
				p_holdbarhet: holdbarhet.toISOString().slice(0, 10),
				p_pris_grunnlag: p.pris,
				p_temp_sone: p.temp ?? "kjøl",
				p_signatur: "seed-huseby",
				p_mva_sats: MVA_VARE,
			},
		);
		if (partiErr) die(`pakk_signer ${p.navn}`, partiErr.message);
		antallPartier++;

		// Overstyr kvalitetsklasse for E-partier
		if (p.klasse === "E") {
			const { error: kvErr } = await sb
				.from("parti")
				.update({
					kvalitetsklasse: "E",
					rescue_story: p.rescue_story,
				})
				.eq("id", partiData.parti_id);
			if (kvErr) die(`update klasse E ${p.navn}`, kvErr.message);
		}

		console.log(
			`  + ${p.navn.padEnd(35)} ${String(p.pris).padStart(4)} kr/${p.enhet}, klasse ${p.klasse}, ${mengde} ${p.enhet}`,
		);
	}

	console.log(
		`\nOK. Huseby Gård har ${antallProdukter} produkter og ${antallPartier} partier.`,
	);
	console.log(
		"Kjør neste: node scripts/hent-seed-bilder.js (henter Pexels-foto).",
	);
}

main().catch((e) => {
	console.error("FEIL:", e.message);
	process.exit(1);
});
