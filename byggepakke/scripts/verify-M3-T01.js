#!/usr/bin/env node
/**
 * verify-M3-T01.js — Bekrefter at 0009_handleopplevelse.sql er applied:
 * - Nye kategorier (gronnsaker, frukt_baer, reddet_mat) godtas.
 * - parti.kvalitetsklasse E + rescue_story finnes.
 * - produsent.tags/er_seed/medlem_siden finnes.
 * - bruker.er_seed/medlem_siden finnes.
 */
require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const crypto = require("crypto");

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

function die(steg, melding, ekstra) {
	console.error(`[verify-M3-T01] FEIL ved ${steg}: ${melding}`);
	if (ekstra) console.error("  Detalj:", JSON.stringify(ekstra, null, 2));
	process.exit(1);
}

async function main() {
	if (!URL || !KEY) die("env", "EXPO_PUBLIC_* mangler i .env");
	const klient = createClient(URL, KEY, {
		auth: {
			autoRefreshToken: false,
			persistSession: false,
			detectSessionInUrl: false,
		},
	});

	const sid = crypto.randomBytes(4).toString("hex");
	const epost = `kortreistest.m3t01.${sid}@gmail.com`;
	const passord = crypto.randomBytes(12).toString("hex");

	const { data: sign, error: sErr } = await klient.auth.signUp({
		email: epost,
		password: passord,
	});
	if (sErr) die("signUp", sErr.message, sErr);
	if (!sign.session)
		die("signUp", "Ingen session — disable Confirm email i Supabase Auth.");

	// Sett produsent-rolle
	const { error: rErr } = await klient.rpc("sett_min_rolle", {
		ny_rolle: "produsent",
	});
	if (rErr) die("sett_min_rolle", rErr.message, rErr);

	// Hent bruker-rad (auto-opprettet) og sjekk medlem_siden + er_seed
	const { data: bruker, error: bErr } = await klient
		.from("bruker")
		.select("id, medlem_siden, er_seed")
		.eq("auth_user_id", sign.user.id)
		.maybeSingle();
	if (bErr) die("select bruker", bErr.message, bErr);
	if (!bruker) die("bruker", "Bruker-rad ikke auto-opprettet.");
	if (!bruker.medlem_siden) die("bruker.medlem_siden", "felt mangler");
	if (typeof bruker.er_seed !== "boolean")
		die("bruker.er_seed", "felt mangler eller feil type");
	console.log(
		`[verify-M3-T01] Bruker OK: medlem_siden=${bruker.medlem_siden}, er_seed=${bruker.er_seed}`,
	);

	// Opprett produsent med nye felt
	const { data: prod, error: pErr } = await klient
		.from("produsent")
		.insert({
			bruker_id: bruker.id,
			navn: `M3T01 Test Gård ${sid}`,
			mattilsynet_registrert: true,
			tags: ["Familiegård", "Ung bonde"],
			historie: "Vi er en familiegård i Hallingdal.",
			bilde_url: "https://example.com/gaard.jpg",
		})
		.select()
		.single();
	if (pErr) die("insert produsent", pErr.message, pErr);
	if (!prod.tags || prod.tags.length !== 2)
		die("produsent.tags", "tags ikke lagret", prod);
	if (!prod.medlem_siden) die("produsent.medlem_siden", "felt mangler", prod);
	if (typeof prod.er_seed !== "boolean")
		die("produsent.er_seed", "felt mangler", prod);
	console.log(
		`[verify-M3-T01] Produsent OK: tags=${prod.tags.join("/")}, medlem_siden=${prod.medlem_siden}`,
	);

	// Opprett produkter i ny kategori (gronnsaker)
	const { data: prodGronn, error: pgErr } = await klient
		.from("produkt")
		.insert({
			produsent_id: prod.id,
			navn: "Gulrot, norsk",
			kategori: "gronnsaker",
			enhet: "kg",
			naering: {
				energi_kj: 107,
				energi_kcal: 25,
				fett: 0.0,
				mettet_fett: 0,
				karbo: 5.3,
				sukker: 5.3,
				protein: 0,
				salt: 0,
			},
			allergener: [],
			oppbevaring: "Kjøl 0–4 °C",
			opprinnelse: "Hallingdal, Norge",
		})
		.select()
		.single();
	if (pgErr) die("insert produkt(gronnsaker)", pgErr.message, pgErr);
	if (!prodGronn.naering || prodGronn.naering.energi_kj !== 107)
		die("produkt.naering", "ikke lagret korrekt", prodGronn);
	console.log(`[verify-M3-T01] Produkt(gronnsaker) OK: id=${prodGronn.id}`);

	// Reddet mat-produkt (kategori=reddet_mat)
	const { data: prodReddet, error: prErr } = await klient
		.from("produkt")
		.insert({
			produsent_id: prod.id,
			navn: "Reddet eple-blanding",
			kategori: "reddet_mat",
			enhet: "kg",
			naering: { energi_kj: 210, energi_kcal: 50 },
		})
		.select()
		.single();
	if (prErr) die("insert produkt(reddet_mat)", prErr.message, prErr);
	console.log(`[verify-M3-T01] Produkt(reddet_mat) OK: id=${prodReddet.id}`);

	// Parti med klasse E + rescue_story
	const { data: partiE, error: peErr } = await klient
		.from("parti")
		.insert({
			produkt_id: prodReddet.id,
			kvalitetsklasse: "E",
			mengde_tilgjengelig: 5,
			selger_av_rekord: "produsent",
			sporings_id: `kr-M3T01-${sid}-${Date.now()}`,
			rescue_story: "Plukket for sent — kort dato.",
			pris_grunnlag: 30,
		})
		.select()
		.single();
	if (peErr) die("insert parti(E)", peErr.message, peErr);
	if (partiE.kvalitetsklasse !== "E")
		die("parti.kvalitetsklasse", "ikke E", partiE);
	if (!partiE.rescue_story) die("parti.rescue_story", "ikke lagret", partiE);
	console.log(`[verify-M3-T01] Parti(E) OK: story="${partiE.rescue_story}"`);

	// Frukt_baer-test
	const { data: prodFrukt, error: pfErr } = await klient
		.from("produkt")
		.insert({
			produsent_id: prod.id,
			navn: "Eple, Rød Aroma",
			kategori: "frukt_baer",
			enhet: "kg",
		})
		.select()
		.single();
	if (pfErr) die("insert produkt(frukt_baer)", pfErr.message, pfErr);
	console.log(`[verify-M3-T01] Produkt(frukt_baer) OK: id=${prodFrukt.id}`);

	console.log("\n[verify-M3-T01] VERIFY-M3-T01 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-M3-T01] Uventet feil:", e);
	process.exit(1);
});
