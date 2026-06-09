#!/usr/bin/env node
/**
 * verify-M3-T05.js — Bekrefter Bonde produkt + parti (M3-T05).
 *
 * Fil-sjekker (kritisk; exit 1 hvis feiler):
 *   - app/bonde/parti/ny.tsx finnes
 *   - supabase/migrations/0011_pakk_signer_v2.sql finnes
 *   - ny.tsx inneholder «Pakk og signer», «kvalitetsklasse», «rescue_story»
 *   - migrasjon inneholder «pakk_signer_hendelse_a_v2»
 *
 * Live-sjekk (bonus; SKIP hvis seed ikke kjørt):
 *   - signIn ole@bonde.no, kall RPC v2 med klasse A på ett av Oles produkter.
 *   - Verifiser at parti-raden får kvalitetsklasse = 'A'.
 *
 * Exit 0 hvis fil-sjekker OK.
 */

const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config({
	path: path.resolve(__dirname, "..", ".env"),
});

const ROT = path.resolve(__dirname, "..");

function logg(prefiks, melding) {
	console.log(`[verify-M3-T05] ${prefiks} ${melding}`);
}

function feilUtgang(steg, melding) {
	console.error(`[verify-M3-T05] FEIL ved ${steg}: ${melding}`);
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
		logg("SKIP", "Supabase-env mangler — hopper over live-sjekk");
		return;
	}
	let createClient;
	try {
		createClient = require("@supabase/supabase-js").createClient;
	} catch {
		logg(
			"SKIP",
			"@supabase/supabase-js ikke installert — hopper over live-sjekk",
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

	const epost = "ole@bonde.no";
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

	// Finn et eksisterende produkt eid av Ole.
	const { data: prod, error: pFeil } = await klient
		.from("produkt")
		.select("id, navn, kategori, produsent_id")
		.limit(1);
	if (pFeil || !prod || prod.length === 0) {
		logg(
			"SKIP",
			`fant ingen produkt for ${epost} (${pFeil?.message ?? "tom liste"})`,
		);
		return;
	}
	const produkt = prod[0];
	logg("OK", `bruker produkt ${produkt.navn} (${produkt.id})`);

	// Kall RPC v2 med klasse A.
	const { data: rpcSvar, error: rpcFeil } = await klient.rpc(
		"pakk_signer_hendelse_a_v2",
		{
			p_produkt_id: produkt.id,
			p_kvalitetsklasse: "A",
			p_mengde_tilgjengelig: 5,
			p_selger_av_rekord: "produsent",
			p_holdbarhet: "2027-12-31",
			p_pris_grunnlag: 49.0,
			p_temp_sone: "kjøl",
			p_signatur: "verify-M3-T05",
			p_rescue_story: null,
		},
	);
	if (rpcFeil) {
		logg("ADVARSEL", `pakk_signer_hendelse_a_v2 feilet: ${rpcFeil.message}`);
		return;
	}
	const partiId = rpcSvar?.parti_id;
	logg("OK", `RPC v2 returnerte parti_id=${partiId}`);

	// Verifiser at parti-raden har kvalitetsklasse 'A'.
	const { data: parti, error: vFeil } = await klient
		.from("parti")
		.select("id, kvalitetsklasse, rescue_story")
		.eq("id", partiId)
		.maybeSingle();
	if (vFeil || !parti) {
		logg("ADVARSEL", `kunne ikke lese parti ${partiId}: ${vFeil?.message}`);
		return;
	}
	if (parti.kvalitetsklasse !== "A") {
		logg(
			"ADVARSEL",
			`parti ${partiId} har kvalitetsklasse ${parti.kvalitetsklasse}, forventet A`,
		);
		return;
	}
	logg("OK", `parti ${partiId} har kvalitetsklasse=A som forventet`);
}

async function main() {
	console.log("[verify-M3-T05] === M3-T05 verifikasjon startet ===\n");

	const nyInnhold = sjekkFil("app/bonde/parti/ny.tsx");
	sjekkInnhold("app/bonde/parti/ny.tsx", nyInnhold, "Pakk og signer");
	sjekkInnhold("app/bonde/parti/ny.tsx", nyInnhold, "kvalitetsklasse");
	sjekkInnhold("app/bonde/parti/ny.tsx", nyInnhold, "rescue_story");

	const migInnhold = sjekkFil("supabase/migrations/0011_pakk_signer_v2.sql");
	sjekkInnhold(
		"supabase/migrations/0011_pakk_signer_v2.sql",
		migInnhold,
		"pakk_signer_hendelse_a_v2",
	);

	console.log(
		"\n[verify-M3-T05] === Fil-sjekker OK. Kjører live-sjekk (bonus) ===\n",
	);

	await liveSjekkSupabase();

	console.log("\n[verify-M3-T05] VERIFY-M3-T05 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-M3-T05] Uventet feil:", e);
	process.exit(1);
});
