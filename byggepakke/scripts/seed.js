#!/usr/bin/env node
/**
 * seed.js — M3-T02: Seed Supabase med ole, kari, 5 syntetiske konti og 130 produkter.
 *
 * Forutsetter at migrasjonene 0001–0009 er applied. Bruker EXPO_PUBLIC_SUPABASE_URL +
 * EXPO_PUBLIC_SUPABASE_ANON_KEY (publishable). Auth via supabase-js signUp/signIn —
 * ingen service_role nødvendig.
 *
 * Idempotent: kan kjøres flere ganger uten å duplisere data.
 *
 * Krav:
 *   - 0009_handleopplevelse.sql applied (kategori-13, kvalitetsklasse A/B/E,
 *     rescue_story, er_seed, naering jsonb).
 *   - "Confirm email" disabled i Supabase Auth (ellers feiler signUp uten session).
 *
 * Kjør: node scripts/seed.js
 */
require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");
const {
	PRODUSENTER,
	KUNDE,
	PRODUKTER,
	PRIS_ESTIMAT,
	TEMP_SONE,
	MVA_VARE,
} = require("./seed-data");

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PASSORD = "Kortreist!2026";

function logg(prefiks, melding) {
	console.log(`[seed] ${prefiks} ${melding}`);
}

function die(steg, melding, ekstra) {
	console.error(`[seed] FEIL ved ${steg}: ${melding}`);
	if (ekstra) console.error("  Detalj:", JSON.stringify(ekstra, null, 2));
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

// ============================================================
// Auth: signUp eller signIn — idempotent.
// Returnerer auth_user_id eller exiter.
// ============================================================
async function signUpEllerInn(klient, epost, passord, etikett) {
	const { data: signData, error: signErr } = await klient.auth.signUp({
		email: epost,
		password: passord,
	});

	// Hvis konto finnes: signIn istedet.
	if (signErr) {
		const erEksisterende =
			signErr.message?.toLowerCase().includes("already") ||
			signErr.message?.toLowerCase().includes("registered") ||
			signErr.code === "email_address_already_exists" ||
			signErr.code === "user_already_exists";

		if (!erEksisterende) {
			die(`signUp ${etikett}`, signErr.message, signErr);
		}

		// Konto finnes — logg inn.
		const { data: innData, error: innErr } =
			await klient.auth.signInWithPassword({
				email: epost,
				password: passord,
			});
		if (innErr) die(`signIn ${etikett}`, innErr.message, innErr);
		if (!innData.session)
			die(`signIn ${etikett}`, "ingen session etter signIn");
		logg(etikett, `signIn OK (eksisterende konto) — ${epost}`);
		return innData.user.id;
	}

	if (!signData.session) {
		die(
			`signUp ${etikett}`,
			"ingen session — disable 'Confirm email' i Supabase Auth eller bruk eksisterende konto.",
		);
	}
	logg(etikett, `signUp OK (ny konto) — ${epost}`);
	return signData.user.id;
}

// ============================================================
// Hent bruker-rad (auto-opprettet av trigger handle_new_auth_user)
// ============================================================
async function hentBrukerRad(klient, auth_user_id, etikett) {
	const { data, error } = await klient
		.from("bruker")
		.select("id, rolle, er_seed, medlem_siden")
		.eq("auth_user_id", auth_user_id)
		.maybeSingle();
	if (error) die(`hent bruker ${etikett}`, error.message, error);
	if (!data) die(`hent bruker ${etikett}`, "bruker-rad ikke funnet");
	return data;
}

// ============================================================
// Sett er_seed på bruker-rad (kun for syntetiske).
// ============================================================
async function settErSeedPaBruker(klient, bruker_id, erSeed) {
	const { error } = await klient
		.from("bruker")
		.update({ er_seed: erSeed })
		.eq("id", bruker_id);
	if (error) die("update bruker.er_seed", error.message, error);
}

// ============================================================
// Sett rolle via RPC.
// ============================================================
async function settRolle(klient, rolle) {
	const { error } = await klient.rpc("sett_min_rolle", { ny_rolle: rolle });
	if (error) die(`sett_min_rolle(${rolle})`, error.message, error);
}

// ============================================================
// Upsert produsent (matcher på bruker_id — én produsent per bruker i seed).
// Returnerer produsent_id.
// ============================================================
async function upsertProdusent(klient, bruker_id, produsent_meta) {
	// Sjekk om finnes.
	const { data: eks, error: selErr } = await klient
		.from("produsent")
		.select("id")
		.eq("bruker_id", bruker_id)
		.maybeSingle();
	if (selErr)
		die(`select produsent ${produsent_meta.navn}`, selErr.message, selErr);

	if (eks) {
		// Oppdater eksisterende.
		const { error: oppErr } = await klient
			.from("produsent")
			.update({
				navn: produsent_meta.navn,
				historie: produsent_meta.historie,
				tags: produsent_meta.tags,
				er_seed: produsent_meta.er_seed,
				mattilsynet_registrert: true,
				kvalitetsklasse_tillatelser: ["A", "B", "E"],
				status: "aktiv",
			})
			.eq("id", eks.id);
		if (oppErr)
			die(`update produsent ${produsent_meta.navn}`, oppErr.message, oppErr);
		return eks.id;
	}

	// Opprett ny.
	const { data: ny, error: insErr } = await klient
		.from("produsent")
		.insert({
			bruker_id,
			navn: produsent_meta.navn,
			historie: produsent_meta.historie,
			tags: produsent_meta.tags,
			er_seed: produsent_meta.er_seed,
			mattilsynet_registrert: true,
			kvalitetsklasse_tillatelser: ["A", "B", "E"],
			status: "aktiv",
		})
		.select("id")
		.single();
	if (insErr)
		die(`insert produsent ${produsent_meta.navn}`, insErr.message, insErr);
	return ny.id;
}

// ============================================================
// Upsert produkt (idempotent på (produsent_id, navn)).
// Returnerer produkt_id.
// ============================================================
async function upsertProdukt(klient, produsent_id, p) {
	const { data: eks, error: selErr } = await klient
		.from("produkt")
		.select("id")
		.eq("produsent_id", produsent_id)
		.eq("navn", p.navn)
		.maybeSingle();
	if (selErr) die(`select produkt ${p.navn}`, selErr.message, selErr);

	const felter = {
		produsent_id,
		navn: p.navn,
		kategori: p.kategori,
		enhet: p.enhet,
		naering: p.naering,
		allergener: p.allergener || [],
		oppbevaring: p.oppbevaring,
		opprinnelse: p.opprinnelse,
	};

	if (eks) {
		const { error: oppErr } = await klient
			.from("produkt")
			.update(felter)
			.eq("id", eks.id);
		if (oppErr) die(`update produkt ${p.navn}`, oppErr.message, oppErr);
		return { id: eks.id, ny: false };
	}

	const { data: ny, error: insErr } = await klient
		.from("produkt")
		.insert(felter)
		.select("id")
		.single();
	if (insErr) die(`insert produkt ${p.navn}`, insErr.message, insErr);
	return { id: ny.id, ny: true };
}

// ============================================================
// Sjekk om produkt allerede har parti (idempotens).
// ============================================================
async function harParti(klient, produkt_id) {
	const { count, error } = await klient
		.from("parti")
		.select("id", { count: "exact", head: true })
		.eq("produkt_id", produkt_id);
	if (error) die(`count parti for ${produkt_id}`, error.message, error);
	return (count || 0) > 0;
}

// ============================================================
// Opprett parti via RPC pakk_signer_hendelse_a.
// RPC tar IKKE kvalitetsklasse-overstyring eller rescue_story —
// vi setter de via UPDATE etter at parti er opprettet.
// ============================================================
async function oprettParti(klient, produkt_id, p, kategori, indeks) {
	const holdbarhet = new Date();
	holdbarhet.setDate(holdbarhet.getDate() + 90);
	const holdbarhetIso = holdbarhet.toISOString().slice(0, 10);

	const mengde = 10 + ((indeks * 3) % 21); // 10..30
	const pris = PRIS_ESTIMAT[kategori] || 50;
	const temp = TEMP_SONE[kategori] || "kjøl";

	// RPC krever kvalitetsklasse-verdi som passerer constraint. Vi bruker
	// 'A' initielt og overstyrer etterpå for de partiene som skal være B eller E.
	const { data, error } = await klient.rpc("pakk_signer_hendelse_a", {
		p_produkt_id: produkt_id,
		p_kvalitetsklasse: "A",
		p_mengde_tilgjengelig: mengde,
		p_selger_av_rekord: "produsent",
		p_holdbarhet: holdbarhetIso,
		p_pris_grunnlag: pris,
		p_temp_sone: temp,
		p_signatur: "seed",
		p_mva_sats: MVA_VARE,
	});
	if (error) die(`pakk_signer_hendelse_a (${p.navn})`, error.message, error);

	return { parti_id: data.parti_id, sporings_id: data.sporings_id };
}

// ============================================================
// Overstyr parti.kvalitetsklasse (+ rescue_story for klasse E).
// ============================================================
async function settKvalitetsklasse(klient, parti_id, klasse, rescue_story) {
	const patch = { kvalitetsklasse: klasse };
	if (rescue_story) patch.rescue_story = rescue_story;

	const { error } = await klient.from("parti").update(patch).eq("id", parti_id);
	if (error)
		die(`update parti.kvalitetsklasse ${parti_id}`, error.message, error);
}

// ============================================================
// Hovedflyt — seed én bonde + alle dens produkter + partier.
// ============================================================
async function seedBonde(produsent_meta) {
	const klient = lagKlient();
	const epost = produsent_meta.epost;

	// 1. Auth: signUp/signIn.
	const auth_user_id = await signUpEllerInn(
		klient,
		epost,
		PASSORD,
		`bonde:${produsent_meta.nokkel}`,
	);

	// 2. Hent bruker-rad og sett er_seed.
	const bruker = await hentBrukerRad(
		klient,
		auth_user_id,
		produsent_meta.nokkel,
	);
	await settErSeedPaBruker(klient, bruker.id, produsent_meta.er_seed);

	// 3. Sett produsent-rolle.
	await settRolle(klient, "produsent");

	// 4. Upsert produsent.
	const produsent_id = await upsertProdusent(klient, bruker.id, produsent_meta);
	logg(
		`bonde:${produsent_meta.nokkel}`,
		`produsent_id=${produsent_id} (er_seed=${produsent_meta.er_seed})`,
	);

	// 5. Filtrer produkter som tilhører denne bonden.
	const mineProdukter = PRODUKTER.filter(
		(p) => p.produsent_nokkel === produsent_meta.nokkel,
	);
	logg(
		`bonde:${produsent_meta.nokkel}`,
		`har ${mineProdukter.length} produkter å seede`,
	);

	// 6. Per produkt: upsert + opprett parti om mangler.
	const partier_per_produkt = []; // for klasseoverstyring senere
	let nyeProdukter = 0;
	let eksProdukter = 0;
	let nyeBarter = 0;

	for (let i = 0; i < mineProdukter.length; i++) {
		const p = mineProdukter[i];
		const { id: produkt_id, ny } = await upsertProdukt(klient, produsent_id, p);
		if (ny) nyeProdukter++;
		else eksProdukter++;

		const finnesParti = await harParti(klient, produkt_id);
		if (!finnesParti) {
			const { parti_id, sporings_id } = await oprettParti(
				klient,
				produkt_id,
				p,
				p.kategori,
				i,
			);
			nyeBarter++;
			partier_per_produkt.push({
				produkt_id,
				parti_id,
				sporings_id,
				navn: p.navn,
				kategori: p.kategori,
				rescue_story: p.rescue_story || null,
			});
		}
	}

	logg(
		`bonde:${produsent_meta.nokkel}`,
		`produkter: nye=${nyeProdukter}, eksisterende=${eksProdukter}, nye partier=${nyeBarter}`,
	);

	return { produsent_id, partier_per_produkt };
}

// ============================================================
// Ole spesielt: overstyr kvalitetsklasse på partier.
// - Reddet mat: ALLE klasse E + rescue_story.
// - Minst 3 produkter klasse A (default).
// - Minst 3 produkter klasse B.
// ============================================================
async function settOleKvalitetsklasser(klient, partier_for_ole) {
	// Reddet mat → klasse E.
	const reddet = partier_for_ole.filter((x) => x.kategori === "reddet_mat");
	for (const x of reddet) {
		await settKvalitetsklasse(klient, x.parti_id, "E", x.rescue_story);
	}
	logg("ole-klasser", `klasse E (reddet mat): ${reddet.length} partier`);

	// Klasse B på første 3 produkter i syltetøy + første 3 i frukt_baer hvis
	// vi har dem (gir minst 3 B). Klasse A er default for resten.
	const syltetoy = partier_for_ole
		.filter((x) => x.kategori === "syltetoy_konserves")
		.slice(0, 3);
	const fruktbaer = partier_for_ole
		.filter((x) => x.kategori === "frukt_baer")
		.slice(0, 3);
	const bKandidater = [...syltetoy, ...fruktbaer];
	for (const x of bKandidater) {
		await settKvalitetsklasse(klient, x.parti_id, "B", null);
	}
	logg("ole-klasser", `klasse B: ${bKandidater.length} partier`);

	// Klasse A er allerede satt av RPC; ingen overstyring nødvendig.
	logg("ole-klasser", `klasse A (default fra RPC): resterende partier`);
}

// ============================================================
// Seed kundekonto kari@kunde.no.
// ============================================================
async function seedKunde() {
	const klient = lagKlient();
	const auth_user_id = await signUpEllerInn(
		klient,
		KUNDE.epost,
		PASSORD,
		"kunde:kari",
	);
	const bruker = await hentBrukerRad(klient, auth_user_id, "kari");
	await settErSeedPaBruker(klient, bruker.id, KUNDE.er_seed);
	await settRolle(klient, "forbruker");
	logg("kunde:kari", `bruker_id=${bruker.id} (er_seed=false)`);
}

// ============================================================
// Pre-flight: sjekk at 0009-migrasjonen er applied.
// ============================================================
async function sjekkMigrasjon() {
	const klient = lagKlient();
	// Vi kan ikke uten auth gjøre stort med RLS på, men vi kan prøve å selecte
	// produkt med kategori='gronnsaker' filter. Hvis constraint ikke finnes,
	// får vi annet feilbilde. Enklere: vi kjører videre og fanger feilen om
	// kategorien avvises.
	void klient;
}

// ============================================================
// Main.
// ============================================================
async function main() {
	if (!URL || !KEY) {
		die(
			"env",
			"EXPO_PUBLIC_SUPABASE_URL eller EXPO_PUBLIC_SUPABASE_ANON_KEY mangler i .env",
		);
	}

	console.log("[seed] === M3-T02 seed startet ===");
	console.log(`[seed] Supabase: ${URL}`);
	console.log(`[seed] Test-passord: ${PASSORD}`);
	console.log("[seed] Forventning: 130 produkter, 13 kategorier × 10.");
	console.log("");

	await sjekkMigrasjon();

	// 1. Seed alle bønder.
	const bonde_resultater = [];
	for (const meta of PRODUSENTER) {
		const res = await seedBonde(meta);
		bonde_resultater.push({ ...res, meta });
	}

	// 2. Overstyr Oles partier (klasse B/E + rescue_story).
	const ole_res = bonde_resultater.find((x) => x.meta.nokkel === "ole");
	if (ole_res && ole_res.partier_per_produkt.length > 0) {
		// Logg inn som ole for å oppdatere via RLS.
		const oleKlient = lagKlient();
		await signUpEllerInn(
			oleKlient,
			"ole@bonde.no",
			PASSORD,
			"ole-klasse-update",
		);
		await settOleKvalitetsklasser(oleKlient, ole_res.partier_per_produkt);
	}

	// 3. Seed kunde.
	await seedKunde();

	// 4. Logg fordeling per kategori.
	console.log("");
	console.log("[seed] === Kategori-fordeling (planlagt) ===");
	const tellinger = {};
	for (const p of PRODUKTER) {
		tellinger[p.kategori] = (tellinger[p.kategori] || 0) + 1;
	}
	for (const [kat, antall] of Object.entries(tellinger)) {
		console.log(`[seed]   ${kat}: ${antall}`);
	}
	console.log(`[seed]   TOTALT: ${PRODUKTER.length} produkter`);

	console.log("");
	console.log("[seed] === SEED FERDIG ===");
	console.log("[seed] Kjør 'node scripts/verify-M3-T02.js' for å bekrefte.");
	process.exit(0);
}

main().catch((e) => {
	console.error("[seed] Uventet feil:", e);
	process.exit(1);
});
