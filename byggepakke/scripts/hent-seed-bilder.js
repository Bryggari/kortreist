#!/usr/bin/env node
/**
 * hent-seed-bilder.js — M3: Henter illustrasjonsfoto fra Pexels for alle seed-
 * produkter + tre dyrevelferd-illustrasjoner. Skriver bilder til
 * `assets/seed/<kategori>/<slug>.jpg`, metadata til `_metadata.jsonl`, og
 * fotograf-attribusjon til `ATTRIBUSJON.md`.
 *
 * Etter download oppdateres Supabase produkt-rader (kun de der bilde_url er
 * tom eller ikke peker til en lokal seed-asset) med ny bilde_url +
 * bilde_meta. Vi logger inn som ole eller den respektive bonde for å
 * passere RLS.
 *
 * Krav:
 *   - PEXELS_API_KEY i .env (også EXPO_PUBLIC_PEXELS_API_KEY aksepteres)
 *   - EXPO_PUBLIC_SUPABASE_URL + EXPO_PUBLIC_SUPABASE_ANON_KEY i .env
 *   - Node 18+ (innebygd fetch)
 *
 * Idempotent:
 *   - Hvis fil eksisterer lokalt: ikke last ned på nytt.
 *   - Hvis produkt har bilde_meta->>'er_demo' = 'false': ikke overskriv.
 *
 * Kjør: node scripts/hent-seed-bilder.js
 */

const fs = require("node:fs");
const path = require("node:path");

require("dotenv").config({
	path: path.resolve(__dirname, "..", ".env"),
});

const ROT = path.resolve(__dirname, "..");
const ASSETS_DIR = path.join(ROT, "assets", "seed");
const META_FIL = path.join(ASSETS_DIR, "_metadata.jsonl");
const ATTR_FIL = path.join(ASSETS_DIR, "ATTRIBUSJON.md");

const PEXELS_KEY =
	process.env.PEXELS_API_KEY || process.env.EXPO_PUBLIC_PEXELS_API_KEY;
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PASSORD = "Kortreist!2026";

// ============================================================
// Søketermer per kategori (norsk → engelsk for Pexels).
// Kjøtt: BEVISST «farm meat»/«cow grass field» — ikke skåret kjøtt.
// ============================================================
const SOKETERMER = {
	gronnsaker: "fresh vegetables",
	frukt_baer: "berries fresh fruit",
	egg: "fresh eggs farm",
	honning: "honey jar",
	fisk_sjomat: "fresh fish norwegian",
	kjott: "farm meat",
	meieri_ost: "artisan cheese dairy",
	bakst_korn: "fresh bread bakery",
	syltetoy_konserves: "homemade jam jar",
	drikke: "natural juice bottle",
	palegg_spekevarer: "cured meat charcuterie",
	urter_krydder: "fresh herbs garden",
	reddet_mat: "ugly vegetables imperfect produce",
};

// ============================================================
// Dyrevelferd-bilder: 3 motiver, levende dyr.
// ============================================================
const VELFERD_BILDER = [
	{ fil: "storfe-beite.jpg", sok: "cattle grazing pasture" },
	{ fil: "honer-frittgaaende.jpg", sok: "free range chickens" },
	{ fil: "gris-utmark.jpg", sok: "pigs outdoor farm" },
];

// ============================================================
// Hjelpere.
// ============================================================
function logg(prefiks, melding) {
	console.log(`[bilder] ${prefiks} ${melding}`);
}

function feilUtgang(steg, melding, ekstra) {
	console.error(`[bilder] FEIL ved ${steg}: ${melding}`);
	if (ekstra) console.error("  Detalj:", JSON.stringify(ekstra, null, 2));
	process.exit(1);
}

function lagSlug(navn, indeks) {
	const ren = String(navn)
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/æ/g, "ae")
		.replace(/ø/g, "o")
		.replace(/å/g, "a")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return `${ren || "vare"}-${String(indeks).padStart(2, "0")}`;
}

function sikreMappe(dir) {
	if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function appendMeta(meta) {
	fs.appendFileSync(META_FIL, JSON.stringify(meta) + "\n");
}

// ============================================================
// Pexels-API: søk + last ned bilder.
// ============================================================
async function pexelsSok(sokTerm, antall) {
	const res = await fetch(
		`https://api.pexels.com/v1/search?query=${encodeURIComponent(sokTerm)}&per_page=${antall}&orientation=landscape`,
		{ headers: { Authorization: PEXELS_KEY } },
	);
	if (res.status !== 200) {
		throw new Error(`Pexels-API status ${res.status} for «${sokTerm}»`);
	}
	const data = await res.json();
	return data.photos || [];
}

async function lastNedBilde(url, malFil) {
	const res = await fetch(url);
	if (!res.ok) throw new Error(`download status ${res.status}`);
	const buf = Buffer.from(await res.arrayBuffer());
	fs.writeFileSync(malFil, buf);
}

// ============================================================
// Last seed-data (fallback til hardkodet kategori-liste).
// ============================================================
function lastProdukter() {
	try {
		const { PRODUKTER } = require("./seed-data");
		return PRODUKTER;
	} catch (e) {
		logg(
			"ADVARSEL",
			`kunne ikke laste scripts/seed-data.js (${e.message}) — bruker fallback`,
		);
		// Fallback: én syntetisk «vare» per kategori.
		return Object.keys(SOKETERMER).map((kat) => ({
			produsent_nokkel: "ole",
			navn: `Demovare ${kat}`,
			kategori: kat,
		}));
	}
}

// ============================================================
// Per kategori: hent 10 Pexels-bilder. Returnerer foto-array.
// Caches per kategori for å unngå dobbeltkall.
// ============================================================
const KATEGORI_CACHE = new Map();

async function hentFotoForKategori(kat) {
	if (KATEGORI_CACHE.has(kat)) return KATEGORI_CACHE.get(kat);
	const sok = SOKETERMER[kat];
	if (!sok) {
		logg("SKIP", `ukjent kategori «${kat}» (ingen søketerm)`);
		KATEGORI_CACHE.set(kat, []);
		return [];
	}
	logg("INFO", `henter 10 Pexels-bilder for «${kat}» (${sok})`);
	const foto = await pexelsSok(sok, 10);
	KATEGORI_CACHE.set(kat, foto);
	return foto;
}

// ============================================================
// Hovedflyt — last ned bilder per produkt.
// ============================================================
async function lastNedProduktbilder(produkter) {
	const resultater = []; // for Supabase-update
	const teller = {}; // per-kategori indeks → roterer Pexels-foto

	for (const p of produkter) {
		const kat = p.kategori;
		if (!SOKETERMER[kat]) continue;
		const kategoriDir = path.join(ASSETS_DIR, kat);
		sikreMappe(kategoriDir);

		teller[kat] = (teller[kat] || 0) + 1;
		const idx = teller[kat];
		const slug = lagSlug(p.navn, idx);
		const filNavn = `${slug}.jpg`;
		const fullFil = path.join(kategoriDir, filNavn);
		const relFil = `./assets/seed/${kat}/${filNavn}`;

		if (fs.existsSync(fullFil)) {
			logg("SKIP", `eksisterer: ${relFil}`);
			// Vi har ikke fotograf-info i sjekken — last metadata fra eksisterende
			// jsonl hvis tilgjengelig, ellers bare hopp over Supabase-oppdatering.
			resultater.push({
				produsent_nokkel: p.produsent_nokkel,
				navn: p.navn,
				kategori: kat,
				rel_fil: relFil,
				fotograf: null,
				fotograf_url: null,
			});
			continue;
		}

		const foto = await hentFotoForKategori(kat);
		if (foto.length === 0) {
			logg("SKIP", `ingen foto-treff for kategori ${kat}`);
			continue;
		}
		const f = foto[(idx - 1) % foto.length];
		const bildeUrl = f.src?.large || f.src?.medium || f.src?.original;
		if (!bildeUrl) {
			logg("SKIP", `ingen bilde-URL for ${p.navn}`);
			continue;
		}

		try {
			await lastNedBilde(bildeUrl, fullFil);
		} catch (e) {
			logg("ADVARSEL", `download feilet for ${p.navn}: ${e.message}`);
			continue;
		}

		const meta = {
			fil: relFil,
			kategori: kat,
			kilde: "pexels",
			fotograf: f.photographer || "Ukjent",
			fotograf_url: f.photographer_url || f.url || "https://www.pexels.com",
			lisens: "CC0 / Pexels License",
			soketerm: SOKETERMER[kat],
		};
		appendMeta(meta);
		logg("OK", `lastet ned: ${relFil} (foto av ${meta.fotograf})`);

		resultater.push({
			produsent_nokkel: p.produsent_nokkel,
			navn: p.navn,
			kategori: kat,
			rel_fil: relFil,
			fotograf: meta.fotograf,
			fotograf_url: meta.fotograf_url,
		});
	}
	return resultater;
}

// ============================================================
// Last ned dyrevelferd-bildene til assets/seed/velferd/.
// ============================================================
async function lastNedVelferdsbilder() {
	const velferdDir = path.join(ASSETS_DIR, "velferd");
	sikreMappe(velferdDir);
	for (const vb of VELFERD_BILDER) {
		const fullFil = path.join(velferdDir, vb.fil);
		const relFil = `./assets/seed/velferd/${vb.fil}`;
		if (fs.existsSync(fullFil)) {
			logg("SKIP", `velferd eksisterer: ${relFil}`);
			continue;
		}
		try {
			const foto = await pexelsSok(vb.sok, 1);
			if (foto.length === 0) {
				logg("ADVARSEL", `ingen treff for velferd-søk «${vb.sok}»`);
				continue;
			}
			const f = foto[0];
			const url = f.src?.large || f.src?.medium || f.src?.original;
			if (!url) {
				logg("ADVARSEL", `ingen URL for velferd «${vb.sok}»`);
				continue;
			}
			await lastNedBilde(url, fullFil);
			appendMeta({
				fil: relFil,
				kategori: "velferd",
				kilde: "pexels",
				fotograf: f.photographer || "Ukjent",
				fotograf_url: f.photographer_url || f.url || "https://www.pexels.com",
				lisens: "CC0 / Pexels License",
				soketerm: vb.sok,
			});
			logg("OK", `velferd: ${relFil} (foto av ${f.photographer})`);
		} catch (e) {
			logg("ADVARSEL", `velferd-download feilet for «${vb.sok}»: ${e.message}`);
		}
	}
}

// ============================================================
// Skriv ATTRIBUSJON.md med fotograf-liste + Pexels-lenker.
// ============================================================
function skrivAttribusjon() {
	if (!fs.existsSync(META_FIL)) {
		logg("SKIP", "_metadata.jsonl finnes ikke — hopper over ATTRIBUSJON.md");
		return;
	}
	const linjer = fs
		.readFileSync(META_FIL, "utf8")
		.split("\n")
		.filter(Boolean)
		.map((l) => {
			try {
				return JSON.parse(l);
			} catch {
				return null;
			}
		})
		.filter(Boolean);

	const fotografer = new Map(); // navn → { url, antall }
	for (const r of linjer) {
		const k = r.fotograf || "Ukjent";
		const eks = fotografer.get(k) || { url: r.fotograf_url, antall: 0 };
		eks.antall++;
		fotografer.set(k, eks);
	}

	let md = "# Bildeattribusjon — seed-bilder\n\n";
	md +=
		"Alle illustrasjonsfoto i `assets/seed/` er hentet fra [Pexels](https://www.pexels.com)\n";
	md +=
		"under Pexels-lisensen (gratis bruk, attribusjon ikke påkrevd men gitt her).\n\n";
	md +=
		"Bildene er IKKE foto av faktiske Kortreist-produkter eller -produsenter.\n";
	md +=
		"De vises i appen kun som illustrasjon, med tydelig merke i UI om at det\n";
	md += "er illustrasjonsfoto (ikke ekte produktbilde).\n\n";
	md += "## Fotografer\n\n";
	const sortert = Array.from(fotografer.entries()).sort((a, b) =>
		a[0].localeCompare(b[0], "nb"),
	);
	for (const [navn, info] of sortert) {
		const lenke = info.url || "https://www.pexels.com";
		md += `- [${navn}](${lenke}) — ${info.antall} foto\n`;
	}
	md += `\n_Generert ${new Date().toISOString().slice(0, 10)} av scripts/hent-seed-bilder.js._\n`;
	fs.writeFileSync(ATTR_FIL, md);
	logg("OK", `skrev ATTRIBUSJON.md (${sortert.length} fotografer)`);
}

// ============================================================
// Supabase-oppdatering: sett bilde_url + bilde_meta på produkt.
// Logger inn som bonde-konto (per produsent_nokkel) for å passere RLS.
// ============================================================
function lagKlient() {
	const { createClient } = require("@supabase/supabase-js");
	return createClient(SUPABASE_URL, SUPABASE_KEY, {
		auth: {
			autoRefreshToken: false,
			persistSession: false,
			detectSessionInUrl: false,
		},
	});
}

const EPOST_PER_NOKKEL = {
	ole: "ole@bonde.no",
	fisk: "fisk@seed.kortreist.test",
	kjott: "kjott@seed.kortreist.test",
	meieri: "meieri@seed.kortreist.test",
	bakeri: "bakeri@seed.kortreist.test",
	drikke: "drikke@seed.kortreist.test",
};

async function loggInn(klient, epost) {
	const { error } = await klient.auth.signInWithPassword({
		email: epost,
		password: PASSORD,
	});
	if (error) throw new Error(`signIn ${epost}: ${error.message}`);
}

async function oppdaterProdukter(produktResultater) {
	if (!SUPABASE_URL || !SUPABASE_KEY) {
		logg(
			"SKIP",
			"Supabase-env mangler — hopper over DB-oppdatering. Bilder ligger lokalt.",
		);
		return { oppdatert: 0, hoppet: 0 };
	}

	// Grupper per bonde for ett login per bonde.
	const perBonde = new Map();
	for (const r of produktResultater) {
		const lst = perBonde.get(r.produsent_nokkel) || [];
		lst.push(r);
		perBonde.set(r.produsent_nokkel, lst);
	}

	let totOppdatert = 0;
	let totHoppet = 0;

	for (const [nokkel, rader] of perBonde) {
		const epost = EPOST_PER_NOKKEL[nokkel];
		if (!epost) {
			logg("SKIP", `ukjent produsent_nokkel «${nokkel}» — hopper over`);
			continue;
		}

		const klient = lagKlient();
		try {
			await loggInn(klient, epost);
		} catch (e) {
			logg(
				"SKIP",
				`kunne ikke logge inn som ${epost} (${e.message}) — har du kjørt scripts/seed.js?`,
			);
			continue;
		}

		// Hent produsent_id for denne bonden (vi har bruker_id via auth).
		const { data: brukerData } = await klient
			.from("bruker")
			.select("id")
			.maybeSingle();
		if (!brukerData) {
			logg("SKIP", `fant ikke bruker-rad for ${epost}`);
			continue;
		}
		const { data: produsentData } = await klient
			.from("produsent")
			.select("id")
			.eq("bruker_id", brukerData.id)
			.maybeSingle();
		if (!produsentData) {
			logg("SKIP", `fant ikke produsent for bruker ${epost}`);
			continue;
		}
		const produsentId = produsentData.id;

		for (const r of rader) {
			// Finn produktet i DB.
			const { data: pr, error: prFeil } = await klient
				.from("produkt")
				.select("id, bilde_url, bilde_meta")
				.eq("produsent_id", produsentId)
				.eq("navn", r.navn)
				.maybeSingle();
			if (prFeil) {
				logg("ADVARSEL", `select produkt ${r.navn}: ${prFeil.message}`);
				continue;
			}
			if (!pr) {
				logg("SKIP", `produkt ikke funnet i DB: ${r.navn}`);
				totHoppet++;
				continue;
			}

			// Idempotens 1: hvis produkt har bilde_url og det IKKE peker til en
			// lokal seed-asset, hopp over (eksempel: kunden har lastet opp egen).
			const eksUrl = pr.bilde_url;
			const eksMeta = pr.bilde_meta || {};
			if (
				eksUrl &&
				!eksUrl.startsWith("./assets/seed/") &&
				!eksUrl.startsWith("assets/seed/")
			) {
				logg("SKIP", `${r.navn}: har ikke-seed bilde_url, ikke overskriv`);
				totHoppet++;
				continue;
			}
			// Idempotens 2: hvis produkt har er_demo=false, ikke overskriv.
			if (eksMeta.er_demo === false) {
				logg("SKIP", `${r.navn}: bilde_meta.er_demo=false, ikke overskriv`);
				totHoppet++;
				continue;
			}

			const nyMeta = {
				kilde: "pexels",
				er_demo: true,
				fotograf: r.fotograf || eksMeta.fotograf || "Ukjent",
				fotograf_url: r.fotograf_url || eksMeta.fotograf_url || null,
				lisens: "Pexels",
			};
			const { error: oppErr } = await klient
				.from("produkt")
				.update({ bilde_url: r.rel_fil, bilde_meta: nyMeta })
				.eq("id", pr.id);
			if (oppErr) {
				logg("ADVARSEL", `update ${r.navn}: ${oppErr.message}`);
				continue;
			}
			totOppdatert++;
		}

		await klient.auth.signOut();
		logg("OK", `bonde ${nokkel}: behandlet ${rader.length} produkter`);
	}
	return { oppdatert: totOppdatert, hoppet: totHoppet };
}

// ============================================================
// Main.
// ============================================================
async function main() {
	if (!PEXELS_KEY) {
		feilUtgang(
			"env",
			"PEXELS_API_KEY (eller EXPO_PUBLIC_PEXELS_API_KEY) mangler i .env",
		);
	}

	console.log("[bilder] === Henter seed-bilder fra Pexels ===");
	console.log(`[bilder] Output: ${ASSETS_DIR}`);

	sikreMappe(ASSETS_DIR);

	const produkter = lastProdukter();
	logg("INFO", `${produkter.length} produkter å vurdere`);

	// 1. Last ned produktbilder.
	const resultater = await lastNedProduktbilder(produkter);

	// 2. Last ned dyrevelferd-bilder.
	await lastNedVelferdsbilder();

	// 3. Skriv attribusjon.
	skrivAttribusjon();

	// 4. Oppdater Supabase.
	const { oppdatert, hoppet } = await oppdaterProdukter(resultater);

	console.log("");
	console.log("[bilder] === FERDIG ===");
	console.log(`[bilder] Produkter med ny lokal asset: ${resultater.length}`);
	console.log(`[bilder] Supabase oppdatert: ${oppdatert}`);
	console.log(`[bilder] Supabase hoppet over (eksisterende): ${hoppet}`);
	console.log(
		"[bilder] Kjør 'node scripts/verify-m3-bilder.js' for å bekrefte.",
	);
	process.exit(0);
}

main().catch((e) => {
	console.error("[bilder] Uventet feil:", e);
	process.exit(1);
});
