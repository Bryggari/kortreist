#!/usr/bin/env node
/**
 * verify-M3-T04.js — Bekrefter Handlekurv-refaktor + kurv-actions RPC (M3-T04).
 *
 * Fil-sjekker (kritisk; exit 1 hvis feiler):
 *   - app/kurv/index.tsx finnes og inneholder «Handlekurv», «Fortsett å handle»,
 *     «Til kassen», «Fjern»
 *   - supabase/migrations/0010_kurv_actions.sql finnes og inneholder
 *     «fjern_fra_kurv» og «oppdater_kurv_mengde»
 *
 * Live-sjekker (bonus; logges men feiler ikke skript hvis env mangler):
 *   - Hvis seed kjørt: signIn kari, kall rpc fjern_fra_kurv med dummy uuid.
 *     Forvent «Kurv finnes ikke» eller RLS-feil → bekrefter at RPC eksisterer.
 *
 * Exit 0 hvis alle fil-sjekker OK.
 */

const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config({
	path: path.resolve(__dirname, "..", ".env"),
});

const ROT = path.resolve(__dirname, "..");

function logg(prefiks, melding) {
	console.log(`[verify-M3-T04] ${prefiks} ${melding}`);
}

function feilUtgang(steg, melding) {
	console.error(`[verify-M3-T04] FEIL ved ${steg}: ${melding}`);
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

	const DUMMY_KURV = "00000000-0000-0000-0000-000000000001";
	const DUMMY_PARTI = "00000000-0000-0000-0000-000000000002";

	// fjern_fra_kurv
	{
		const { error } = await klient.rpc("fjern_fra_kurv", {
			p_kurv_id: DUMMY_KURV,
			p_parti_id: DUMMY_PARTI,
		});
		if (!error) {
			logg(
				"ADVARSEL",
				"fjern_fra_kurv med dummy uuid returnerte ingen feil — uventet",
			);
		} else {
			const m = error.message.toLowerCase();
			if (
				m.includes("kurv finnes ikke") ||
				m.includes("ikke eier") ||
				m.includes("permission") ||
				m.includes("policy") ||
				m.includes("rls")
			) {
				logg(
					"OK",
					`fjern_fra_kurv eksisterer (returnerte forventet feil: ${error.message})`,
				);
			} else {
				logg(
					"ADVARSEL",
					`fjern_fra_kurv returnerte uventet feil: ${error.message}`,
				);
			}
		}
	}

	// oppdater_kurv_mengde
	{
		const { error } = await klient.rpc("oppdater_kurv_mengde", {
			p_kurv_id: DUMMY_KURV,
			p_parti_id: DUMMY_PARTI,
			p_ny_mengde: 1,
		});
		if (!error) {
			logg(
				"ADVARSEL",
				"oppdater_kurv_mengde med dummy uuid returnerte ingen feil — uventet",
			);
		} else {
			const m = error.message.toLowerCase();
			if (
				m.includes("kurv finnes ikke") ||
				m.includes("ikke eier") ||
				m.includes("permission") ||
				m.includes("policy") ||
				m.includes("rls")
			) {
				logg(
					"OK",
					`oppdater_kurv_mengde eksisterer (returnerte forventet feil: ${error.message})`,
				);
			} else {
				logg(
					"ADVARSEL",
					`oppdater_kurv_mengde returnerte uventet feil: ${error.message}`,
				);
			}
		}
	}
}

async function main() {
	console.log("[verify-M3-T04] === M3-T04 verifikasjon startet ===\n");

	// Fil-sjekker (kritiske).
	const kurvInnhold = sjekkFil("app/kurv/index.tsx");
	sjekkInnhold("app/kurv/index.tsx", kurvInnhold, "Handlekurv");
	sjekkInnhold("app/kurv/index.tsx", kurvInnhold, "Fortsett å handle");
	sjekkInnhold("app/kurv/index.tsx", kurvInnhold, "Til kassen");
	sjekkInnhold("app/kurv/index.tsx", kurvInnhold, "Fjern");

	const migInnhold = sjekkFil("supabase/migrations/0010_kurv_actions.sql");
	sjekkInnhold(
		"supabase/migrations/0010_kurv_actions.sql",
		migInnhold,
		"fjern_fra_kurv",
	);
	sjekkInnhold(
		"supabase/migrations/0010_kurv_actions.sql",
		migInnhold,
		"oppdater_kurv_mengde",
	);

	console.log(
		"\n[verify-M3-T04] === Fil-sjekker OK. Kjører live-sjekker (bonus) ===\n",
	);

	await liveSjekkSupabase();

	console.log("\n[verify-M3-T04] VERIFY-M3-T04 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-M3-T04] Uventet feil:", e);
	process.exit(1);
});
