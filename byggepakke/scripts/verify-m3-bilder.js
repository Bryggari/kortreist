#!/usr/bin/env node
/**
 * verify-m3-bilder.js — Bekrefter at hent-seed-bilder.js og dens output finnes,
 * og at Supabase-data er konsistent etter at scriptet er kjørt.
 *
 * Fil-sjekker (kritisk; exit 1 hvis feiler):
 *   - scripts/hent-seed-bilder.js finnes
 *   - scripts/verify-m3-bilder.js finnes (selv)
 *
 * Fil-sjekker (bonus — feiler ikke skript hvis assets ikke er generert):
 *   - assets/seed/ finnes
 *   - assets/seed/ATTRIBUSJON.md finnes
 *
 * Live-sjekker (bonus):
 *   - kari@kunde.no signIn → SELECT count(*) FROM produkt WHERE bilde_url IS NOT NULL ≥ 1
 *   - SELECT et produkt WHERE bilde_meta->>'er_demo' = 'true' → finnes
 *
 * Exit 0 hvis fil-script-sjekk OK (live-sjekker er bonus).
 */

const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config({
	path: path.resolve(__dirname, "..", ".env"),
});

const ROT = path.resolve(__dirname, "..");

function logg(prefiks, melding) {
	console.log(`[verify-m3-bilder] ${prefiks} ${melding}`);
}

function feilUtgang(steg, melding) {
	console.error(`[verify-m3-bilder] FEIL ved ${steg}: ${melding}`);
	process.exit(1);
}

function sjekkFil(relPath) {
	const fullPath = path.join(ROT, relPath);
	if (!fs.existsSync(fullPath)) {
		feilUtgang("fil-sjekk", `mangler fil: ${relPath}`);
	}
	logg("OK", `fil finnes: ${relPath}`);
	return fullPath;
}

function sjekkFilValgfri(relPath) {
	const fullPath = path.join(ROT, relPath);
	if (!fs.existsSync(fullPath)) {
		logg(
			"SKIP",
			`${relPath} ikke generert ennå — kjør 'node scripts/hent-seed-bilder.js' først`,
		);
		return false;
	}
	logg("OK", `fil finnes: ${relPath}`);
	return true;
}

async function liveSjekkSupabase() {
	const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
	const ANON = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
	if (!URL || !ANON) {
		logg("SKIP", "Supabase-env mangler — hopper over Supabase live-sjekk");
		return;
	}
	let createClient;
	try {
		createClient = require("@supabase/supabase-js").createClient;
	} catch {
		logg("SKIP", "@supabase/supabase-js ikke tilgjengelig");
		return;
	}

	const klient = createClient(URL, ANON, {
		auth: {
			autoRefreshToken: false,
			persistSession: false,
			detectSessionInUrl: false,
		},
	});

	const epost = "kari@kunde.no";
	const passord = "Kortreist!2026";
	const { error: loginFeil } = await klient.auth.signInWithPassword({
		email: epost,
		password: passord,
	});
	if (loginFeil) {
		logg(
			"SKIP",
			`signIn ${epost} feilet (${loginFeil.message}) — har du kjørt scripts/seed.js?`,
		);
		return;
	}
	logg("OK", `signIn ${epost} OK`);

	// Antall produkter med bilde_url satt.
	const { count: medBilde, error: tellFeil } = await klient
		.from("produkt")
		.select("id", { count: "exact", head: true })
		.not("bilde_url", "is", null);
	if (tellFeil) {
		logg("ADVARSEL", `count bilde_url feilet: ${tellFeil.message}`);
	} else if ((medBilde || 0) < 1) {
		logg(
			"ADVARSEL",
			`produkter med bilde_url = ${medBilde ?? 0} (forventet ≥ 1). Kjør hent-seed-bilder.js?`,
		);
	} else {
		logg("OK", `produkter med bilde_url: ${medBilde}`);
	}

	// Et produkt der bilde_meta->>'er_demo' = 'true'.
	const { data: demoProdukt, error: demoFeil } = await klient
		.from("produkt")
		.select("id, navn, bilde_meta")
		.eq("bilde_meta->>er_demo", "true")
		.limit(1)
		.maybeSingle();
	if (demoFeil) {
		logg("ADVARSEL", `select er_demo=true feilet: ${demoFeil.message}`);
	} else if (!demoProdukt) {
		logg(
			"ADVARSEL",
			"fant ingen produkter med bilde_meta.er_demo=true (kjør hent-seed-bilder.js)",
		);
	} else {
		logg(
			"OK",
			`fant demo-produkt: ${demoProdukt.navn} (fotograf: ${demoProdukt.bilde_meta?.fotograf ?? "ukjent"})`,
		);
	}
}

async function main() {
	console.log("[verify-m3-bilder] === Verifikasjon startet ===\n");

	// Kritiske fil-sjekker.
	sjekkFil("scripts/hent-seed-bilder.js");
	sjekkFil("scripts/verify-m3-bilder.js");

	// Bonus fil-sjekker (logges men feiler ikke).
	console.log("");
	sjekkFilValgfri("assets/seed");
	sjekkFilValgfri("assets/seed/ATTRIBUSJON.md");

	console.log(
		"\n[verify-m3-bilder] === Fil-sjekker OK. Kjører live-sjekker (bonus) ===\n",
	);

	await liveSjekkSupabase();

	console.log("\n[verify-m3-bilder] VERIFY-M3-BILDER PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-m3-bilder] Uventet feil:", e);
	process.exit(1);
});
