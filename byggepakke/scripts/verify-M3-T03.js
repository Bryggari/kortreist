#!/usr/bin/env node
/**
 * verify-M3-T03.js — Bekrefter Handle-skjerm refaktor + Vareside (M3-T03).
 *
 * Fil-sjekker (kritisk; exit 1 hvis feiler):
 *   - app/vare/[produkt_id].tsx finnes
 *   - app/katalog/index.tsx inneholder «Handle» og «Kategorier»
 *   - lib/pexels.ts inneholder «hentBilde»
 *   - scripts/verify-M3-T03.js finnes
 *
 * Live-sjekker (bonus; logges men feiler ikke skript hvis env mangler):
 *   - Hvis EXPO_PUBLIC_PEXELS_API_KEY satt: én test-fetch på «carrot» → 200
 *   - Hvis seed kjørt: kari@kunde.no signIn, SELECT produkt count > 0
 *
 * Exit 0 hvis alle fil-sjekker OK (live-sjekker er bonus).
 */

const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config({
	path: path.resolve(__dirname, "..", ".env"),
});

const ROT = path.resolve(__dirname, "..");

function logg(prefiks, melding) {
	console.log(`[verify-M3-T03] ${prefiks} ${melding}`);
}

function feilUtgang(steg, melding) {
	console.error(`[verify-M3-T03] FEIL ved ${steg}: ${melding}`);
	process.exit(1);
}

function sjekkFil(relPath) {
	const fullPath = path.join(ROT, relPath);
	if (!fs.existsSync(fullPath)) {
		feilUtgang("fil-sjekk", `mangler fil: ${relPath}`);
	}
	logg("OK", `fil finnes: ${relPath}`);
	return fs.readFileSync(fullPath, "utf8");
}

function sjekkInnhold(relPath, innhold, sokTerm) {
	if (!innhold.includes(sokTerm)) {
		feilUtgang("innhold-sjekk", `${relPath} mangler «${sokTerm}»`);
	}
	logg("OK", `${relPath} inneholder «${sokTerm}»`);
}

async function liveSjekkPexels() {
	const KEY = process.env.EXPO_PUBLIC_PEXELS_API_KEY;
	if (!KEY) {
		logg(
			"SKIP",
			"EXPO_PUBLIC_PEXELS_API_KEY ikke satt — hopper over Pexels live-sjekk",
		);
		return;
	}
	try {
		const res = await fetch(
			"https://api.pexels.com/v1/search?query=carrot&per_page=1&orientation=landscape",
			{ headers: { Authorization: KEY } },
		);
		if (res.status !== 200) {
			logg(
				"ADVARSEL",
				`Pexels-fetch returnerte ${res.status} (forventet 200) — sjekk API-nøkkel`,
			);
			return;
		}
		const data = await res.json();
		const url = data.photos?.[0]?.src?.large ?? null;
		if (!url) {
			logg("ADVARSEL", "Pexels-fetch 200 men ingen foto i respons");
			return;
		}
		logg("OK", `Pexels live-fetch carrot → 200 (foto: ${url.slice(0, 60)}...)`);
	} catch (e) {
		logg("ADVARSEL", `Pexels-fetch feilet: ${e.message}`);
	}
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
		logg(
			"SKIP",
			"@supabase/supabase-js ikke installert i scripts — hopper over Supabase live-sjekk",
		);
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

	const { count, error: tellFeil } = await klient
		.from("produkt")
		.select("id", { count: "exact", head: true });
	if (tellFeil) {
		logg("ADVARSEL", `SELECT produkt feilet: ${tellFeil.message}`);
		return;
	}
	if (!count || count <= 0) {
		logg("ADVARSEL", `SELECT produkt count = ${count ?? 0} (forventet > 0)`);
		return;
	}
	logg("OK", `SELECT produkt count = ${count}`);

	// Bonus: sjekk at minst ett produkt har joinet produsent og at parti-data
	// finnes for lager-status (ledig = mengde_tilgjengelig - mengde_reservert).
	const { data: stikkprove, error: prFeil } = await klient
		.from("produkt")
		.select("id, navn, kategori, produsent:produsent_id(id, navn)")
		.limit(1);
	if (!prFeil && stikkprove?.[0]?.produsent) {
		logg(
			"OK",
			`stikkprøve produkt: ${stikkprove[0].navn} (${stikkprove[0].kategori}) hos ${stikkprove[0].produsent.navn}`,
		);
	}

	const { count: partiCount } = await klient
		.from("parti")
		.select("id", { count: "exact", head: true })
		.eq("status", "pakket");
	if (partiCount && partiCount > 0) {
		logg("OK", `pakkede partier (lager-status): ${partiCount}`);
	}
}

async function main() {
	console.log("[verify-M3-T03] === M3-T03 verifikasjon startet ===\n");

	// Fil-sjekker (kritiske).
	const varesideInnhold = sjekkFil("app/vare/[produkt_id].tsx");
	if (!varesideInnhold.includes("useLocalSearchParams")) {
		feilUtgang(
			"fil-sjekk",
			"app/vare/[produkt_id].tsx mangler «useLocalSearchParams» (expo-router dynamic route)",
		);
	}
	logg("OK", "Vareside bruker useLocalSearchParams (dynamic route)");

	const katalogInnhold = sjekkFil("app/katalog/index.tsx");
	sjekkInnhold("app/katalog/index.tsx", katalogInnhold, "Handle");
	sjekkInnhold("app/katalog/index.tsx", katalogInnhold, "Kategorier");

	const pexelsInnhold = sjekkFil("lib/pexels.ts");
	sjekkInnhold("lib/pexels.ts", pexelsInnhold, "hentBilde");
	sjekkInnhold("lib/pexels.ts", pexelsInnhold, "EXPO_PUBLIC_PEXELS_API_KEY");

	console.log(
		"\n[verify-M3-T03] === Fil-sjekker OK. Kjører live-sjekker (bonus) ===\n",
	);

	// Live-sjekker (bonus — feiler ikke skript).
	await liveSjekkPexels();
	await liveSjekkSupabase();

	console.log("\n[verify-M3-T03] VERIFY-M3-T03 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-M3-T03] Uventet feil:", e);
	process.exit(1);
});
