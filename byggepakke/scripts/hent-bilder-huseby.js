#!/usr/bin/env node
// hent-bilder-huseby.js — Henter Pexels-bilder for Huseby Gård sine produkter
// som mangler bilde_url. Oppdaterer via authenticated Supabase som ole@bonde.no
// (eier av sine produkter via RLS).

const path = require("node:path");
require("dotenv").config({ path: path.resolve(__dirname, "..", ".env") });
const { createClient } = require("@supabase/supabase-js");

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PEXELS =
	process.env.PEXELS_API_KEY || process.env.EXPO_PUBLIC_PEXELS_API_KEY;
const PASSORD = process.env.KORTREIST_TEST_PASSORD || "";

if (!URL || !KEY || !PEXELS || !PASSORD) {
	console.error("Mangler .env eller KORTREIST_TEST_PASSORD.");
	process.exit(1);
}

const sb = createClient(URL, KEY);

// Søk-term per produktnavn (norsk → engelsk Pexels-søk).
const SOK = {
	"Norske gulrøtter": "fresh carrots farm",
	Mandelpotet: "potatoes harvest",
	Rødbete: "fresh beetroot",
	Kålrot: "rutabaga vegetable",
	"Gul løk": "yellow onions",
	"Frittgående gårdsegg L": "fresh brown eggs",
	"Økologiske egg M": "organic eggs basket",
	"Jordbær, friske": "fresh strawberries bowl",
	"Bringebær, friske": "fresh raspberries",
	"Sommerhonning, flytende": "honey jar wooden",
	Lynghonning: "heather honey",
	"Eplemost, naturlig": "apple juice bottle",
	"Reddede gulrøtter (krokete)": "ugly carrots imperfect",
	"Reddet eplemost (kort dato)": "apple juice bottle rustic",
	"Overskuddsegg fra gård": "eggs in carton",
};

async function pexelsSok(term) {
	try {
		const r = await fetch(
			`https://api.pexels.com/v1/search?query=${encodeURIComponent(term)}&per_page=1&orientation=landscape`,
			{ headers: { Authorization: PEXELS } },
		);
		if (!r.ok) return null;
		const j = await r.json();
		return j.photos?.[0]?.src?.large ?? null;
	} catch {
		return null;
	}
}

async function main() {
	const innlogg = await sb.auth.signInWithPassword({
		email: "ole@bonde.no",
		password: PASSORD,
	});
	if (!innlogg.data?.session) {
		console.error("Login feilet:", innlogg.error?.message);
		process.exit(1);
	}

	const { data: prod } = await sb.from("produkt").select("id, navn, bilde_url");

	let oppdatert = 0;
	let hoppet = 0;
	for (const p of prod ?? []) {
		if (p.bilde_url) {
			hoppet++;
			console.log(`  SKIP  ${p.navn} (har allerede bilde)`);
			continue;
		}
		const term = SOK[p.navn];
		if (!term) {
			console.log(`  SKIP  ${p.navn} (ingen søke-term definert)`);
			continue;
		}
		const url = await pexelsSok(term);
		if (!url) {
			console.log(`  FAIL  ${p.navn} (ingen Pexels-treff for «${term}»)`);
			continue;
		}
		const { error } = await sb
			.from("produkt")
			.update({
				bilde_url: url,
				bilde_meta: { kilde: "pexels", soketerm: term, er_demo: true },
			})
			.eq("id", p.id);
		if (error) {
			console.log(`  FAIL  ${p.navn}: ${error.message}`);
			continue;
		}
		oppdatert++;
		console.log(`  OK    ${p.navn} ← ${url.slice(0, 60)}…`);
	}

	console.log(`\nFerdig. Oppdatert: ${oppdatert}, hoppet over: ${hoppet}.`);
}

main().catch((e) => {
	console.error("FEIL:", e.message);
	process.exit(1);
});
