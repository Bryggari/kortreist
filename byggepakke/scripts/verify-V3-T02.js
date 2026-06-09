#!/usr/bin/env node
/**
 * verify-V3-T02.js — Ordreutkast-kontrakt: per-linje selger_av_rekord + mva_sats.
 *
 * Verifiserer at ordrelinje-tabellen bærer:
 *   - selger_av_rekord ∈ {'produsent','kortreist'}
 *   - mva_sats ∈ {0.150, 0.250}
 *   - vare-linjer (linjetype='vare'): mva_sats = 0.150 (matvarer)
 *   - tjeneste-linjer (linjetype in ('levering','provisjon')): mva_sats = 0.250
 *   - SUM(vare + levering linjebeløp) ≈ ordre.belop_brutto (innen 0.01 kr for avrunding)
 *
 * Flyt (slutt-til-slutt på Karis konto):
 *   1. signIn kari@kunde.no
 *   2. Rydd Karis åpne kurv (sett status='forlatt') for å starte rent
 *   3. Hent 2 partier (status='pakket', mengde_tilgjengelig>3)
 *   4. legg_i_kurv x2 (1 stk per parti) → kurv.linjer.length=2
 *   5. reserver_for_kurv for hver linje
 *   6. ordre_betalt_hendelse_b(p_kurv_id, p_vipps_ref, 49, true, 0.1)
 *   7. Hent ordrelinje for ny ordre og asserter kontrakten
 *   8. Konsistens-assert: linjesum ≈ ordre.belop_brutto
 *
 * Dokumentert begrensning: nåværende seed har alle pakkede partier fra én
 * produsent (Huseby Gård etter purge). «Mikset kurv på tvers av 2 produsenter»
 * er ikke mulig i nåværende seed-tilstand. Vi fortsetter med 2 partier fra
 * samme produsent — det er tilstrekkelig for å verifisere per-linje-kontrakten.
 *
 * Exit 0 kun ved full pass. Ved fail: skriver ut feilende rad eksplisitt.
 */
require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PASSORD = "Kortreist!2026";
const EPOST_KARI = "kari@kunde.no";

const LEVERINGSGEBYR = 49;
const PROVISJONSATS = 0.1;
const AVRUND_OPPOVER = true;

function logg(prefiks, melding) {
	console.log(`[verify-V3-T02] ${prefiks} ${melding}`);
}

function die(steg, melding, ekstra) {
	console.error(`[verify-V3-T02] FEIL ved ${steg}: ${melding}`);
	if (ekstra !== undefined)
		console.error("  Detalj:", JSON.stringify(ekstra, null, 2));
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

async function signIn(klient, epost) {
	const { data, error } = await klient.auth.signInWithPassword({
		email: epost,
		password: PASSORD,
	});
	if (error) die(`signIn ${epost}`, error.message, error);
	if (!data.session) die(`signIn ${epost}`, "ingen session");
	return data.user.id;
}

// Avrund til 2 desimaler (lik PG numeric(12,2)).
function rund2(n) {
	return Math.round(Number(n) * 100) / 100;
}

async function ryddKarisKurv(klient) {
	// Sett alle åpne kurver til 'forlatt' så legg_i_kurv oppretter en ny ren kurv.
	// kurv-statuser per 0001: 'åpen' | 'bestilt'. 'forlatt' er ikke en gyldig status,
	// så vi bruker 'bestilt' — det signaliserer "ikke åpen lenger" og lar legg_i_kurv
	// opprette ny åpen kurv. Hvis det feiler pga. constraint, prøver vi alternativ.
	const { data: apneKurver, error: selErr } = await klient
		.from("kurv")
		.select("id, status, linjer")
		.eq("status", "åpen");
	if (selErr) die("select åpne kurver", selErr.message, selErr);

	if (!apneKurver || apneKurver.length === 0) {
		logg("opprydding", "ingen åpne kurver å rydde");
		return;
	}

	logg(
		"opprydding",
		`fant ${apneKurver.length} åpen(e) kurv(er), markerer som 'bestilt' for å starte rent`,
	);

	// Strategi: oppdater til 'bestilt' (gyldig per check-constraint i 0001).
	// Dette tar dem ut av "åpen kurv"-utvalget uten å trigge ordrelogikk.
	const { error: updErr } = await klient
		.from("kurv")
		.update({ status: "bestilt" })
		.eq("status", "åpen");
	if (updErr) {
		die(
			"rydd kurv (bestilt)",
			`kunne ikke markere åpen kurv som bestilt: ${updErr.message}. Test krever ren start.`,
			updErr,
		);
	}

	// Bekreft at det ikke finnes flere åpne kurver.
	const { data: igjen, error: bekreftErr } = await klient
		.from("kurv")
		.select("id")
		.eq("status", "åpen");
	if (bekreftErr) die("bekreft rydd kurv", bekreftErr.message, bekreftErr);
	if (igjen && igjen.length > 0)
		die("rydd kurv", `${igjen.length} åpne kurver gjenstår etter opprydding`);

	logg("opprydding", "OK — ingen åpne kurver gjenstår");
}

async function hentTilgjengeligePartier(klient) {
	const { data, error } = await klient
		.from("parti")
		.select(
			"id, mengde_tilgjengelig, mengde_reservert, status, pris_grunnlag, " +
				"selger_av_rekord, produkt:produkt_id (produsent_id, navn)",
		)
		.eq("status", "pakket")
		.gt("mengde_tilgjengelig", 3)
		.limit(20);
	if (error) die("select parti", error.message, error);
	if (!data || data.length < 2)
		die(
			"hent partier",
			`fant kun ${data ? data.length : 0} partier med status='pakket' og mengde_tilgjengelig>3 — krever ≥2. Har seed.js kjørt?`,
		);

	// Velg første 2.
	const valgt = data.slice(0, 2);

	const produsentIder = new Set(
		valgt.map((p) => p.produkt && p.produkt.produsent_id),
	);
	if (produsentIder.size === 1) {
		logg(
			"begrensning",
			"dokumentert: begge valgte partier er fra samme produsent (nåværende seed har kun én produsent med pakkede partier etter purge). Per-linje-kontrakten verifiseres uansett — selger_av_rekord settes per parti, ikke per produsent.",
		);
	} else {
		logg("partier", `2 produsenter i utvalget (mikset kurv på tvers)`);
	}

	for (const p of valgt) {
		logg(
			"parti-valgt",
			`id=${p.id} pris_grunnlag=${p.pris_grunnlag} selger_av_rekord=${p.selger_av_rekord} produkt="${p.produkt && p.produkt.navn}"`,
		);
	}
	return valgt;
}

async function leggIKurv(klient, partiId, mengde) {
	const { data, error } = await klient.rpc("legg_i_kurv", {
		p_parti_id: partiId,
		p_mengde: mengde,
	});
	if (error) die("legg_i_kurv", error.message, error);
	if (!data) die("legg_i_kurv", "ingen data returnert");
	return data;
}

async function reserverForKurv(klient, kurvId, partiId, mengde) {
	const { data, error } = await klient.rpc("reserver_for_kurv", {
		p_kurv_id: kurvId,
		p_parti_id: partiId,
		p_mengde: mengde,
		p_ttl_sekunder: 600,
	});
	if (error) die("reserver_for_kurv", error.message, error);
	if (!data) die("reserver_for_kurv", "ingen data returnert");
	return data;
}

async function hentApenKurv(klient) {
	const { data, error } = await klient
		.from("kurv")
		.select("id, linjer, status")
		.eq("status", "åpen")
		.maybeSingle();
	if (error) die("hent åpen kurv", error.message, error);
	if (!data) die("hent åpen kurv", "ingen åpen kurv funnet etter legg_i_kurv");
	return data;
}

async function ordreBetaltHendelseB(klient, kurvId) {
	const vippsRef = `vipps-test-verifyV3T02-${Date.now()}`;
	const { data, error } = await klient.rpc("ordre_betalt_hendelse_b", {
		p_kurv_id: kurvId,
		p_vipps_ref: vippsRef,
		p_leveringsgebyr: LEVERINGSGEBYR,
		p_avrund_oppover: AVRUND_OPPOVER,
		p_provisjonsats: PROVISJONSATS,
	});
	if (error) die("ordre_betalt_hendelse_b", error.message, error);
	if (!data) die("ordre_betalt_hendelse_b", "ingen data returnert");
	return data;
}

async function hentOrdrelinjer(klient, ordreId) {
	const { data, error } = await klient
		.from("ordrelinje")
		.select(
			"id, ordre_id, parti_id, produsent_id, mengde, enhetspris, linjetype, selger_av_rekord, mva_sats, take_rate_belop, spread_belop",
		)
		.eq("ordre_id", ordreId);
	if (error) die("select ordrelinje", error.message, error);
	if (!data || data.length === 0)
		die("select ordrelinje", `ingen ordrelinjer funnet for ordre ${ordreId}`);
	return data;
}

async function hentOrdre(klient, ordreId) {
	const { data, error } = await klient
		.from("ordre")
		.select("id, status, belop_brutto, leveringsgebyr, avrunding_til_stiftelse")
		.eq("id", ordreId)
		.maybeSingle();
	if (error) die("select ordre", error.message, error);
	if (!data) die("select ordre", `ordre ${ordreId} ikke funnet`);
	return data;
}

function assertOrdrelinjeKontrakt(linjer) {
	const SELGER_GYLDIG = new Set(["produsent", "kortreist"]);
	const MVA_GYLDIG = new Set([0.15, 0.25]); // numeric(4,3) parses to JS number
	const TJENESTE_TYPER = new Set(["levering", "provisjon"]);

	for (const l of linjer) {
		// Domene-sjekk: selger_av_rekord
		if (!SELGER_GYLDIG.has(l.selger_av_rekord)) {
			console.error(
				"[verify-V3-T02] FEILENDE RAD:",
				JSON.stringify(l, null, 2),
			);
			die(
				"assert selger_av_rekord",
				`linje ${l.id}: selger_av_rekord='${l.selger_av_rekord}' utenfor {'produsent','kortreist'}`,
			);
		}

		// Domene-sjekk: mva_sats. Numeric(4,3) → JS number 0.15 eller 0.25.
		const sats = Number(l.mva_sats);
		if (!MVA_GYLDIG.has(sats)) {
			console.error(
				"[verify-V3-T02] FEILENDE RAD:",
				JSON.stringify(l, null, 2),
			);
			die(
				"assert mva_sats",
				`linje ${l.id}: mva_sats=${l.mva_sats} utenfor {0.150, 0.250}`,
			);
		}

		// Forretningsregel: vare-linjer = 15 % (matvarer)
		if (l.linjetype === "vare" && sats !== 0.15) {
			console.error(
				"[verify-V3-T02] FEILENDE RAD:",
				JSON.stringify(l, null, 2),
			);
			die(
				"assert vare-mva",
				`linje ${l.id} (linjetype=vare): mva_sats=${l.mva_sats}, forventet 0.150`,
			);
		}

		// Forretningsregel: tjeneste-linjer = 25 %
		if (TJENESTE_TYPER.has(l.linjetype) && sats !== 0.25) {
			console.error(
				"[verify-V3-T02] FEILENDE RAD:",
				JSON.stringify(l, null, 2),
			);
			die(
				"assert tjeneste-mva",
				`linje ${l.id} (linjetype=${l.linjetype}): mva_sats=${l.mva_sats}, forventet 0.250`,
			);
		}
	}
	logg("OK", `per-linje kontrakt OK for ${linjer.length} linjer`);
}

function assertKonsistens(linjer, ordre) {
	// SUM(linjebeløp for vare + levering) = før-avrunding-brutto.
	// Provisjon påvirker IKKE brutto for forbruker (intern bokføring per 0007).
	let sumVareOgLevering = 0;
	for (const l of linjer) {
		if (l.linjetype === "vare" || l.linjetype === "levering") {
			sumVareOgLevering += Number(l.enhetspris) * Number(l.mengde);
		}
	}
	sumVareOgLevering = rund2(sumVareOgLevering);

	const brutto = Number(ordre.belop_brutto);
	const avrund = Number(ordre.avrunding_til_stiftelse);

	// ordre.belop_brutto = før-avrunding-brutto + avrunding-opp.
	// → sum-før-avrund = brutto - avrund.
	const forventetSum = rund2(brutto - avrund);
	const diff = Math.abs(sumVareOgLevering - forventetSum);

	logg(
		"konsistens",
		`SUM(vare+levering)=${sumVareOgLevering.toFixed(2)} kr, ordre.brutto=${brutto.toFixed(2)} kr, avrund=${avrund.toFixed(2)} kr, sum-før-avrund=${forventetSum.toFixed(2)} kr, diff=${diff.toFixed(4)} kr`,
	);

	if (diff > 0.01) {
		console.error("[verify-V3-T02] LINJER:", JSON.stringify(linjer, null, 2));
		console.error("[verify-V3-T02] ORDRE:", JSON.stringify(ordre, null, 2));
		die(
			"assert konsistens",
			`SUM(vare+levering)=${sumVareOgLevering} ≠ (brutto-avrund)=${forventetSum} (diff=${diff} > 0.01)`,
		);
	}
	logg("OK", `linjesum stemmer med ordre.belop_brutto (innen 0.01 kr)`);
}

async function main() {
	if (!URL || !KEY) {
		die(
			"env",
			"EXPO_PUBLIC_SUPABASE_URL eller EXPO_PUBLIC_SUPABASE_ANON_KEY mangler i .env",
		);
	}

	console.log("[verify-V3-T02] === V3-T02 verifikasjon startet ===");
	console.log(`[verify-V3-T02] Supabase: ${URL}`);
	console.log("");

	// 1. signIn kari@kunde.no
	const klient = lagKlient();
	await signIn(klient, EPOST_KARI);
	logg("auth", `innlogget som ${EPOST_KARI}`);

	// 2. Rydd Karis åpne kurv for å starte rent
	await ryddKarisKurv(klient);

	// 3. Hent 2 partier
	const partier = await hentTilgjengeligePartier(klient);
	const [p1, p2] = partier;

	// 4. legg_i_kurv x2 (1 stk per parti)
	await leggIKurv(klient, p1.id, 1);
	await leggIKurv(klient, p2.id, 1);

	const kurv = await hentApenKurv(klient);
	const linjerIKurv = Array.isArray(kurv.linjer) ? kurv.linjer : [];
	if (linjerIKurv.length !== 2) {
		die(
			"kurv.linjer.length",
			`forventet 2 linjer, fant ${linjerIKurv.length}`,
			kurv,
		);
	}
	logg("OK", `kurv ${kurv.id} har 2 linjer som forventet`);

	// 5. reserver_for_kurv for hver linje
	await reserverForKurv(klient, kurv.id, p1.id, 1);
	await reserverForKurv(klient, kurv.id, p2.id, 1);
	logg("OK", `reservasjon opprettet for begge linjer`);

	// 6. ordre_betalt_hendelse_b
	const ordreResultat = await ordreBetaltHendelseB(klient, kurv.id);
	const ordreId = ordreResultat.ordre_id;
	if (!ordreId)
		die("ordre_betalt_hendelse_b", "ingen ordre_id i resultat", ordreResultat);
	logg(
		"OK",
		`ordre opprettet: ${ordreId} (belop_brutto=${ordreResultat.belop_brutto}, avrund=${ordreResultat.avrunding_til_stiftelse})`,
	);

	// 7. Hent og asserter ordrelinjer
	const ordrelinjer = await hentOrdrelinjer(klient, ordreId);
	logg(
		"ordrelinjer",
		`fant ${ordrelinjer.length} linjer: ${ordrelinjer.map((l) => l.linjetype).join(", ")}`,
	);

	for (const l of ordrelinjer) {
		logg(
			"linje",
			`id=${l.id.slice(0, 8)} type=${l.linjetype} selger=${l.selger_av_rekord} mva=${l.mva_sats} mengde=${l.mengde} enhetspris=${l.enhetspris}`,
		);
	}

	// Minst 2 vare-linjer + 1 levering forventes; provisjon hvis sum>0
	const vareLinjer = ordrelinjer.filter((l) => l.linjetype === "vare");
	const leveringsLinjer = ordrelinjer.filter((l) => l.linjetype === "levering");
	if (vareLinjer.length !== 2)
		die(
			"vare-linjer-antall",
			`forventet 2 vare-linjer (én per parti), fant ${vareLinjer.length}`,
		);
	if (leveringsLinjer.length !== 1)
		die(
			"levering-linje-antall",
			`forventet 1 leveringslinje, fant ${leveringsLinjer.length}`,
		);
	logg("OK", `2 vare-linjer + 1 leveringslinje som forventet`);

	// Domene + forretningsregel-assert
	assertOrdrelinjeKontrakt(ordrelinjer);

	// 8. Konsistens-assert mot ordre.belop_brutto
	const ordre = await hentOrdre(klient, ordreId);
	assertKonsistens(ordrelinjer, ordre);

	console.log("");
	console.log("[verify-V3-T02] VERIFY-V3-T02 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-V3-T02] Uventet feil:", e);
	if (e && e.stack) console.error(e.stack);
	process.exit(1);
});
