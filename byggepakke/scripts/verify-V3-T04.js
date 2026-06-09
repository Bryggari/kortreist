#!/usr/bin/env node
/**
 * verify-V3-T04.js — JSON-LD-assembler-test (fundament for M7 SSR).
 *
 * SPEILING: Logikken her er duplikat av `lib/jsonld.ts`. Endrer du logikken
 * der (felter, mapping, struktur), MÅ du speile det her. Dette skriptet er
 * sannhetskilde for at strukturen virker; `lib/jsonld.ts` speiler for
 * fremtidig SSR-bruk.
 *
 * Forutsetninger:
 *   - V3-T01..T03 PASS (verifikasjonsmetadata-tabellen + produksjonsmetode-felt).
 *   - Seed har kjørt slik at minst ett parti med status='pakket' finnes
 *     synlig for kari@kunde.no via katalog-RLS.
 *
 * Sjekker (kjøres mot ett vilkårlig sporings_id):
 *   1. signIn kari@kunde.no / Kortreist!2026
 *   2. Velg ett parti med status='pakket' (LIMIT 1).
 *   3. Bygg JSON-LD via samme logikk som lib/jsonld.ts.
 *   4. ASSERT:
 *        - JSON.stringify+parse roundtrip OK
 *        - @context === "https://schema.org"
 *        - @type === "Offer"
 *        - itemOffered finnes, har @type='Product', name
 *        - itemOffered.brand.name finnes (produsent-navn)
 *        - additionalProperty inneholder kvalitetsklasse
 *        - Hvis verifikasjonsmetadata-rad finnes: hasCertification finnes
 *          og hver rad har ordning + certificationStatus
 *        - Ingen null-verdier i objektet (rekursiv sjekk)
 *        - price finnes hvis parti.pris_grunnlag != null
 *
 * Exit 0 kun ved full pass.
 */
require("dotenv").config();
const { createClient } = require("@supabase/supabase-js");

const URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const PASSORD = "Kortreist!2026";
const EPOST_KUNDE = "kari@kunde.no";

function logg(prefiks, melding) {
	console.log(`[verify-V3-T04] ${prefiks} ${melding}`);
}

function die(steg, melding, ekstra) {
	console.error(`[verify-V3-T04] FEIL ved ${steg}: ${melding}`);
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
	if (error) die("signIn", `${error.message}`, error);
	if (!data.session) die("signIn", "ingen session");
	return data.user.id;
}

// ============================================================
// SPEILET LOGIKK fra lib/jsonld.ts
// ============================================================

function compact(obj) {
	const ut = {};
	for (const k of Object.keys(obj)) {
		const v = obj[k];
		if (v === null || v === undefined) continue;
		if (Array.isArray(v) && v.length === 0) continue;
		ut[k] = v;
	}
	return ut;
}

function availabilityFraStatus(status) {
	switch (status) {
		case "pakket":
			return "https://schema.org/InStock";
		case "i_transport":
			return "https://schema.org/PreOrder";
		case "utsolgt":
			return "https://schema.org/OutOfStock";
		default:
			return undefined;
	}
}

async function byggOfferJsonLd(klient, sporings_id) {
	const { data: partiRad, error: partiErr } = await klient
		.from("parti")
		.select(
			"id, sporings_id, status, pris_grunnlag, kvalitetsklasse, " +
				"hoste_pakkedato, produkt:produkt_id (" +
				"id, navn, kategori, beskrivelse, opphavshistorie, produksjonsmetode, " +
				"produsent:produsent_id (id, navn, matrikkel)" +
				")",
		)
		.eq("sporings_id", sporings_id)
		.maybeSingle();

	if (partiErr) {
		throw new Error(`parti-oppslag feilet: ${partiErr.message}`);
	}
	if (!partiRad) return null;

	const parti = partiRad;
	const produkt = parti.produkt;
	const produsent = produkt ? produkt.produsent : null;

	let verifRader = [];
	if (produkt) {
		const eierFilter = [`and(eier_type.eq.produkt,eier_id.eq.${produkt.id})`];
		if (produsent) {
			eierFilter.push(`and(eier_type.eq.produsent,eier_id.eq.${produsent.id})`);
		}
		const { data: vData, error: vErr } = await klient
			.from("verifikasjonsmetadata")
			.select(
				"ordning, ekstern_id, verifisert_dato, status, eier_type, eier_id",
			)
			.or(eierFilter.join(","));
		if (vErr) {
			throw new Error(`verifikasjonsmetadata-oppslag feilet: ${vErr.message}`);
		}
		verifRader = vData || [];
	}

	const prisTall =
		parti.pris_grunnlag === null || parti.pris_grunnlag === undefined
			? undefined
			: typeof parti.pris_grunnlag === "string"
				? Number(parti.pris_grunnlag)
				: parti.pris_grunnlag;

	const priceCurrency =
		prisTall !== undefined && !Number.isNaN(prisTall) ? "NOK" : undefined;

	const availability = availabilityFraStatus(parti.status);

	let itemOffered;
	if (produkt) {
		const description =
			produkt.opphavshistorie != null
				? produkt.opphavshistorie
				: produkt.beskrivelse != null
					? produkt.beskrivelse
					: undefined;

		let brand;
		let manufacturer;
		if (produsent) {
			const org = compact({
				"@type": "Organization",
				name: produsent.navn,
				identifier:
					produsent.matrikkel != null ? produsent.matrikkel : undefined,
			});
			brand = org;
			manufacturer = org;
		}

		const props = [];
		if (parti.kvalitetsklasse) {
			props.push({
				"@type": "PropertyValue",
				name: "kvalitetsklasse",
				value: parti.kvalitetsklasse,
			});
		}
		if (produkt.produksjonsmetode) {
			props.push({
				"@type": "PropertyValue",
				name: "produksjonsmetode",
				value: produkt.produksjonsmetode,
			});
		}
		if (parti.hoste_pakkedato) {
			props.push({
				"@type": "PropertyValue",
				name: "hostedato",
				value: parti.hoste_pakkedato,
			});
		}

		const certs = verifRader.map((v) =>
			compact({
				"@type": "Certification",
				name: v.ordning,
				identifier: v.ekstern_id != null ? v.ekstern_id : undefined,
				validFrom: v.verifisert_dato != null ? v.verifisert_dato : undefined,
				certificationStatus: v.status,
			}),
		);

		itemOffered = compact({
			"@type": "Product",
			name: produkt.navn,
			category: produkt.kategori != null ? produkt.kategori : undefined,
			description,
			brand,
			manufacturer,
			additionalProperty: props.length > 0 ? props : undefined,
			hasCertification: certs.length > 0 ? certs : undefined,
		});
	}

	const offer = compact({
		"@context": "https://schema.org",
		"@type": "Offer",
		price: prisTall,
		priceCurrency,
		availability,
		sku: parti.sporings_id,
		url: `https://kortreist.no/sporing/${parti.sporings_id}`,
		itemOffered,
	});

	return offer;
}

// ============================================================
// Asserts
// ============================================================

function harNullRekursivt(verdi, sti) {
	if (verdi === null) return sti || "(rot)";
	if (Array.isArray(verdi)) {
		for (let i = 0; i < verdi.length; i++) {
			const t = harNullRekursivt(verdi[i], `${sti}[${i}]`);
			if (t) return t;
		}
		return null;
	}
	if (typeof verdi === "object" && verdi !== undefined) {
		for (const k of Object.keys(verdi)) {
			const t = harNullRekursivt(verdi[k], sti ? `${sti}.${k}` : k);
			if (t) return t;
		}
		return null;
	}
	return null;
}

async function main() {
	if (!URL || !KEY) {
		die(
			"env",
			"EXPO_PUBLIC_SUPABASE_URL eller EXPO_PUBLIC_SUPABASE_ANON_KEY mangler i .env",
		);
	}

	console.log("[verify-V3-T04] === V3-T04 verifikasjon startet ===");
	console.log(`[verify-V3-T04] Supabase: ${URL}`);
	console.log("");

	const klient = lagKlient();
	await signIn(klient, EPOST_KUNDE);
	logg("signIn", `OK som ${EPOST_KUNDE}`);

	// Hent ett parti med status='pakket'
	const { data: partier, error: partiErr } = await klient
		.from("parti")
		.select("sporings_id, pris_grunnlag, status")
		.eq("status", "pakket")
		.not("sporings_id", "is", null)
		.limit(1);

	if (partiErr) die("parti-utvalg", partiErr.message, partiErr);
	if (!partier || partier.length === 0)
		die(
			"parti-utvalg",
			"fant ingen parti med status='pakket' synlig for kari@kunde.no",
		);

	const valgtParti = partier[0];
	logg(
		"utvalg",
		`sporings_id=${valgtParti.sporings_id} pris_grunnlag=${valgtParti.pris_grunnlag}`,
	);

	// Bygg JSON-LD
	let offer;
	try {
		offer = await byggOfferJsonLd(klient, valgtParti.sporings_id);
	} catch (e) {
		die("byggOfferJsonLd", e.message || String(e));
	}

	if (!offer)
		die("resultat", "byggOfferJsonLd returnerte null tross at parti finnes");

	// Assert 1: JSON roundtrip
	let roundtrip;
	try {
		roundtrip = JSON.parse(JSON.stringify(offer));
	} catch (e) {
		die("json-roundtrip", `serialisering feilet: ${e.message}`);
	}
	if (JSON.stringify(roundtrip) !== JSON.stringify(offer)) {
		die("json-roundtrip", "roundtrip endret strukturen");
	}
	logg("OK", "JSON roundtrip");

	// Assert 2: @context + @type
	if (offer["@context"] !== "https://schema.org") {
		die(
			"@context",
			`forventet 'https://schema.org', fant '${offer["@context"]}'`,
		);
	}
	if (offer["@type"] !== "Offer") {
		die("@type", `forventet 'Offer', fant '${offer["@type"]}'`);
	}
	logg("OK", "@context + @type");

	// Assert 3: itemOffered
	const item = offer.itemOffered;
	if (!item) die("itemOffered", "mangler");
	if (item["@type"] !== "Product")
		die("itemOffered.@type", `forventet 'Product', fant '${item["@type"]}'`);
	if (!item.name) die("itemOffered.name", "mangler eller tom");
	logg("OK", `itemOffered (name='${item.name}')`);

	// Assert 4: brand.name
	if (!item.brand) die("itemOffered.brand", "mangler");
	if (!item.brand.name) die("itemOffered.brand.name", "mangler");
	logg("OK", `brand.name='${item.brand.name}'`);

	// Assert 5: additionalProperty inneholder kvalitetsklasse
	const props = item.additionalProperty || [];
	const kvalProp = props.find((p) => p.name === "kvalitetsklasse");
	if (!kvalProp)
		die(
			"additionalProperty.kvalitetsklasse",
			`fant ikke kvalitetsklasse blant props=${JSON.stringify(props)}`,
		);
	if (!kvalProp.value) die("additionalProperty.kvalitetsklasse.value", "tom");
	logg("OK", `kvalitetsklasse='${kvalProp.value}'`);

	// Assert 6: Hvis hasCertification finnes — alle har ordning + certificationStatus
	if (item.hasCertification) {
		if (!Array.isArray(item.hasCertification))
			die("hasCertification", "ikke array");
		if (item.hasCertification.length === 0)
			die("hasCertification", "tom array skulle vært utelatt");
		for (let i = 0; i < item.hasCertification.length; i++) {
			const c = item.hasCertification[i];
			if (!c.name)
				die(`hasCertification[${i}].name`, "mangler (skal være ordning)");
			if (!c.certificationStatus)
				die(`hasCertification[${i}].certificationStatus`, "mangler");
		}
		logg(
			"OK",
			`hasCertification (${item.hasCertification.length} rader, alle har name+certificationStatus)`,
		);
	} else {
		logg(
			"info",
			"hasCertification ikke til stede (ingen verifikasjonsmetadata for produkt/produsent — OK)",
		);
	}

	// Assert 7: ingen null-verdier rekursivt
	const nullSti = harNullRekursivt(offer, "");
	if (nullSti) die("ingen-null", `null-verdi funnet på sti: ${nullSti}`);
	logg("OK", "ingen null-verdier i objektet");

	// Assert 8: price finnes hvis pris_grunnlag != null
	if (
		valgtParti.pris_grunnlag !== null &&
		valgtParti.pris_grunnlag !== undefined
	) {
		if (offer.price === undefined || offer.price === null)
			die(
				"price",
				`parti.pris_grunnlag=${valgtParti.pris_grunnlag} men offer.price mangler`,
			);
		if (offer.priceCurrency !== "NOK")
			die("priceCurrency", `forventet 'NOK', fant '${offer.priceCurrency}'`);
		logg("OK", `price=${offer.price} ${offer.priceCurrency}`);
	} else {
		if (offer.price !== undefined)
			die("price", `pris_grunnlag null men offer.price='${offer.price}' satt`);
		logg("info", "pris_grunnlag null — price utelatt korrekt");
	}

	console.log("");
	console.log("[verify-V3-T04] --- Resultat (utdrag) ---");
	console.log(JSON.stringify(offer, null, 2));
	console.log("");
	console.log("[verify-V3-T04] VERIFY-V3-T04 PASS");
	process.exit(0);
}

main().catch((e) => {
	console.error("[verify-V3-T04] Uventet feil:", e);
	process.exit(1);
});
