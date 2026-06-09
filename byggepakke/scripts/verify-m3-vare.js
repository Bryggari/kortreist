#!/usr/bin/env node
/**
 * verify-m3-vare.js — Utvidet verifikasjon av Vareside (M3-T03 + M3 Revisor).
 *
 * Inneholder samme fil-sjekker som verify-M3-T03.js + ekstra sjekk på at
 * vare-skjermen rendrer «Velferd og flokk», «Illustrasjonsfoto»-merket og
 * bruker bilde_meta + er_demo. Brukes etter at Revisor-utvidelsene er
 * implementert.
 *
 * Fil-sjekker (kritisk; exit 1 hvis feiler):
 *   - app/vare/[produkt_id].tsx finnes
 *   - app/vare/[produkt_id].tsx inneholder:
 *       - «useLocalSearchParams»
 *       - «Velferd og flokk»
 *       - «Illustrasjonsfoto»
 *       - «er_demo»
 *       - «bilde_meta»
 *   - app/katalog/index.tsx inneholder «Handle» og «Kategorier»
 *   - lib/pexels.ts inneholder «hentBilde» og «EXPO_PUBLIC_PEXELS_API_KEY»
 *
 * Live-sjekker (bonus):
 *   - Pexels API-nøkkel test
 *   - kari@kunde.no signIn + SELECT produkt count > 0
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
	console.log(`[verify-m3-vare] ${prefiks} ${melding}`);
}

function feilUtgang(steg, melding) {
	console.error(`[verify-m3-vare] FEIL ved ${steg}: ${melding}`);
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
	const KEY =
		process.env.EXPO_PUBLIC_PEXELS_API_KEY || process.env.PEXELS_API_KEY;
	if (!KEY) {
		logg("SKIP", "PEXELS_API_KEY ikke satt — hopper over Pexels live-sjekk");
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
			"@supabase/supabase-js ikke tilgjengelig — hopper over Supabase live-sjekk",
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
}

async function main() {
	console.log("[verify-m3-vare] === Verifikasjon startet ===\n");

	// Fil-sjekker (kritiske).
	const varesideInnhold = sjekkFil("app/vare/[produkt_id].tsx");
	sjekkInnhold(
		"app/vare/[produkt_id].tsx",
		varesideInnhold,
		"useLocalSearchParams",
	);
	sjekkInnhold(
		"app/vare/[produkt_id].tsx",
		varesideInnhold,
		"Velferd og flokk",
	);
	sjekkInnhold(
		"app/vare/[produkt_id].tsx",
		varesideInnhold,
		"Illustrasjonsfoto",
	);
	sjekkInnhold("app/vare/[produkt_id].tsx", varesideInnhold, "er_demo");
	sjekkInnhold("app/vare/[produkt_id].tsx", varesideInnhold, "bilde_meta");

	const katalogInnhold = sjekkFil("app/katalog/index.tsx");
	sjekkInnhold("app/katalog/index.tsx", katalogInnhold, "Handle");
	sjekkInnhold("app/katalog/index.tsx", katalogInnhold, "Kategorier");

	const pexelsInnhold = sjekkFil("lib/pexels.ts");
	sjekkInnhold("lib/pexels.ts", pexelsInnhold, "hentBilde");
	sjekkInnhold("lib/pexels.ts", pexelsInnhold, "EXPO_PUBLIC_PEXELS_API_KEY");

	console.log(
		"\n[verify-m3-vare] === Fil-sjekker OK. Kjører live-sjekker (bonus) ===\n",
	);

	await liveSjekkPexels();
	await liveSjekkSupabase();

	console.log("\n[verify-m3-vare] VERIFY-M3-VARE PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-m3-vare] Uventet feil:", e);
	process.exit(1);
});
