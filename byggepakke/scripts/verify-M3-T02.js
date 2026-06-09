#!/usr/bin/env node
/**
 * verify-M3-T02.js — Bekrefter at seed.js har kjørt og produsert forventet data.
 *
 * Sjekker via innlogget kari@kunde.no (forbruker har ikke RLS-tilgang til produkt
 * og parti uten katalog-view, så vi sjekker via Ole sin egen konto — han ser
 * sine egne produkter og partier).
 *
 * Krav:
 *   - SELECT count(*) FROM produkt → ≥130 (sett som Ole + syntetiske)
 *   - SELECT count(*) FROM produsent WHERE er_seed=true → 5
 *   - SELECT count(*) FROM produsent WHERE er_seed=false AND navn ILIKE '%Ole%' → ≥1
 *   - Ole har minst 3 parti med klasse A, 3 med B, 1 med E (rescue_story not null)
 *
 * Exit 0 hvis alle OK; ellers exit 1 med detaljert feilmelding.
 */
require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PASSORD = "Kortreist!2026";

const PRODUSENTER_AUTH = [
	{ epost: "ole@bonde.no", nokkel: "ole" },
	{ epost: "fisk@seed.kortreist.test", nokkel: "fisk" },
	{ epost: "kjott@seed.kortreist.test", nokkel: "kjott" },
	{ epost: "meieri@seed.kortreist.test", nokkel: "meieri" },
	{ epost: "bakeri@seed.kortreist.test", nokkel: "bakeri" },
	{ epost: "drikke@seed.kortreist.test", nokkel: "drikke" },
];

function logg(prefiks, melding) {
	console.log(`[verify-M3-T02] ${prefiks} ${melding}`);
}

function die(steg, melding, ekstra) {
	console.error(`[verify-M3-T02] FEIL ved ${steg}: ${melding}`);
	if (ekstra) console.error("  Detalj:", JSON.stringify(ekstra, null, 2));
	console.error(
		"\n[verify-M3-T02] Hint: Har du kjørt 'node scripts/seed.js' først?",
	);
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

async function signIn(klient, epost, etikett) {
	const { data, error } = await klient.auth.signInWithPassword({
		email: epost,
		password: PASSORD,
	});
	if (error) {
		die(`signIn ${etikett}`, `${error.message}. Har seed.js kjørt?`, error);
	}
	if (!data.session) die(`signIn ${etikett}`, "ingen session");
	return data.user.id;
}

async function tellProdusentEgenProdukt(klient, etikett) {
	const { count, error } = await klient
		.from("produkt")
		.select("id", { count: "exact", head: true });
	if (error) die(`count produkt (${etikett})`, error.message, error);
	return count || 0;
}

async function tellProdusentEgenParti(klient, etikett) {
	const { count, error } = await klient
		.from("parti")
		.select("id", { count: "exact", head: true });
	if (error) die(`count parti (${etikett})`, error.message, error);
	return count || 0;
}

async function hentProdusentForInnlogget(klient, etikett) {
	// Hent bruker-rad først (RLS: kun egen), så filtrer produsent på bruker_id.
	// Etter T06 ser alle authenticated produsent-rader (offentlig katalog-policy),
	// derfor må vi filtrere manuelt.
	const { data: bruker, error: bErr } = await klient
		.from("bruker")
		.select("id")
		.maybeSingle();
	if (bErr) die(`select bruker (${etikett})`, bErr.message, bErr);
	if (!bruker) die(`bruker (${etikett})`, "ingen bruker-rad");
	const { data, error } = await klient
		.from("produsent")
		.select("id, navn, er_seed")
		.eq("bruker_id", bruker.id)
		.maybeSingle();
	if (error) die(`select produsent (${etikett})`, error.message, error);
	if (!data) die(`select produsent (${etikett})`, "ingen produsent funnet");
	return data;
}

async function sjekkOleKvalitetsklasser(klient) {
	const { data, error } = await klient
		.from("parti")
		.select("id, kvalitetsklasse, rescue_story");
	if (error) die("select parti (Ole)", error.message, error);

	const tellinger = { A: 0, B: 0, E: 0, andre: 0 };
	let eMedRescue = 0;
	for (const r of data || []) {
		if (r.kvalitetsklasse === "A") tellinger.A++;
		else if (r.kvalitetsklasse === "B") tellinger.B++;
		else if (r.kvalitetsklasse === "E") {
			tellinger.E++;
			if (r.rescue_story) eMedRescue++;
		} else tellinger.andre++;
	}
	return { tellinger, eMedRescue, totalt: (data || []).length };
}

async function main() {
	if (!URL || !KEY) {
		die(
			"env",
			"EXPO_PUBLIC_SUPABASE_URL eller EXPO_PUBLIC_SUPABASE_ANON_KEY mangler i .env",
		);
	}

	console.log("[verify-M3-T02] === M3-T02 verifikasjon startet ===");
	console.log(`[verify-M3-T02] Supabase: ${URL}`);
	console.log("");

	// 1. Sjekk pr produsent: tell egne produkter + partier via RLS.
	let totalProdukter = 0;
	let totalPartier = 0;
	let antallSeed = 0;
	let antallOle = 0;
	let oleData = null;

	for (const p of PRODUSENTER_AUTH) {
		const klient = lagKlient();
		await signIn(klient, p.epost, p.nokkel);

		const prod = await hentProdusentForInnlogget(klient, p.nokkel);
		const antProd = await tellProdusentEgenProdukt(klient, p.nokkel);
		const antPart = await tellProdusentEgenParti(klient, p.nokkel);

		logg(
			`bonde:${p.nokkel}`,
			`navn="${prod.navn}", er_seed=${prod.er_seed}, produkter=${antProd}, partier=${antPart}`,
		);

		totalProdukter += antProd;
		totalPartier += antPart;
		if (prod.er_seed) antallSeed++;
		if (!prod.er_seed && /ole/i.test(prod.navn)) {
			antallOle++;
			oleData = { klient, prod };
		}
	}

	console.log("");
	logg("totalt", `produkter=${totalProdukter}, partier=${totalPartier}`);
	logg("er_seed-fordeling", `syntetiske=${antallSeed}, Ole-konti=${antallOle}`);

	// 2. Krav: ≥130 produkter.
	if (totalProdukter < 130) {
		die(
			"krav: produkter",
			`forventet ≥130, fant ${totalProdukter}. Har seed.js kjørt ferdig?`,
		);
	}
	logg("OK", `produkter ≥ 130 (${totalProdukter})`);

	// 3. Krav: 5 syntetiske produsenter.
	if (antallSeed !== 5) {
		die(
			"krav: syntetiske produsenter",
			`forventet 5 produsenter med er_seed=true, fant ${antallSeed}.`,
		);
	}
	logg("OK", `5 syntetiske produsenter (er_seed=true)`);

	// 4. Krav: minst 1 Ole-konto med er_seed=false.
	if (antallOle < 1) {
		die(
			"krav: Ole-konto",
			`forventet minst 1 produsent med er_seed=false og navn ILIKE '%Ole%', fant ${antallOle}.`,
		);
	}
	logg("OK", `Ole-konto finnes (er_seed=false, ${antallOle} match)`);

	// 5. Krav: Ole har minst 3 A, 3 B, 1 E (med rescue_story).
	if (!oleData) die("Ole-data", "ingen Ole-klient opprettet");
	const ole = await sjekkOleKvalitetsklasser(oleData.klient);
	logg(
		"ole-klasser",
		`A=${ole.tellinger.A}, B=${ole.tellinger.B}, E=${ole.tellinger.E}, andre=${ole.tellinger.andre} (E-m/rescue=${ole.eMedRescue})`,
	);

	if (ole.tellinger.A < 3) {
		die(
			"krav: Ole klasse A",
			`forventet ≥3 partier med klasse A, fant ${ole.tellinger.A}`,
		);
	}
	if (ole.tellinger.B < 3) {
		die(
			"krav: Ole klasse B",
			`forventet ≥3 partier med klasse B, fant ${ole.tellinger.B}`,
		);
	}
	if (ole.tellinger.E < 1) {
		die(
			"krav: Ole klasse E",
			`forventet ≥1 parti med klasse E, fant ${ole.tellinger.E}`,
		);
	}
	if (ole.eMedRescue < 1) {
		die(
			"krav: Ole klasse E rescue_story",
			`forventet ≥1 klasse E-parti med rescue_story, fant ${ole.eMedRescue}`,
		);
	}
	logg("OK", "Ole har ≥3 A, ≥3 B, ≥1 E (m/rescue_story)");

	// 6. Krav: ≥130 partier totalt (én per produkt).
	if (totalPartier < 130) {
		die("krav: partier", `forventet ≥130 partier, fant ${totalPartier}.`);
	}
	logg("OK", `partier ≥ 130 (${totalPartier})`);

	console.log("");
	console.log("[verify-M3-T02] VERIFY-M3-T02 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-M3-T02] Uventet feil:", e);
	process.exit(1);
});
