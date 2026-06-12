// lesemodell.ts (core-rot) — rad → read-model med visningsgarantier og ærlige
// fallbacks. Promotert fra core/web/db.ts (MOB-T01, spec/07 §P1b/§P6:
// kjerne-i-rot): mapperne er plattformnøytrale og deles av alle tre skall.
// §18.3-avledninger (slug, region, kort_historie, lat/lon) gjøres HER i core —
// DB lagrer dem ikke. Ingen klient-oppretting her (det er kanal-adapterens
// ansvar: core/web/db.ts for web-env, core/supabase.ts for mobil).

import type { Database } from "./db.types";
import {
	type Enhet,
	juridiskStatus,
	type Kategori,
	type Kvalitetsklasse,
	type Parti,
	type PartiStatus,
	type Produkt,
	type Produsent,
	type SelgerAvRekord,
	type Tables,
	type Verifikasjon,
	type VerifikasjonStatus,
} from "./domene";

export type ProduktRad = Tables<"produkt">;
export type PartiRad = Tables<"parti">;
export type VerifikasjonsmetadataRad = Tables<"verifikasjonsmetadata">;
// 0023 (WEB-T34): produsent-basistabellen er lukket for katalogen (persondata,
// GDPR art. 5/25). Offentlig lesing skjer via viewet `produsent_katalog` —
// kun ikke-personlige felt (navn, sted, region, historie, foto, grov geo).
export type ProdusentKatalogRad =
	Database["public"]["Views"]["produsent_katalog"]["Row"];

/** Deterministisk slug av produsentnavn (§18.3-avledning, stabil SEO-URL). */
function slugifyNavn(navn: string): string {
	return navn
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/æ/g, "ae")
		.replace(/ø/g, "o")
		.replace(/å/g, "a")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

function kortHistorie(historie: string): string {
	if (historie.length <= 140) return historie;
	const kutt = historie.slice(0, 140);
	const sistePunktum = kutt.lastIndexOf(". ");
	return sistePunktum > 60
		? kutt.slice(0, sistePunktum + 1)
		: `${kutt.trim()}…`;
}

/**
 * §18.3-avledning (WEB-T07): lat/lon fra `lokasjon_geo`. PostgREST
 * serialiserer PostGIS geography som hex-EWKB-streng, f.eks.
 * "0101000020E6100000…": byte 0 = byterekkefølge (01 = little endian),
 * uint32 geometritype med SRID-flagg (0x20000000), uint32 SRID, deretter
 * x (lon) og y (lat) som float64. Kun Point støttes — alt annet → null
 * (ærlig fallback, ingen gjetting).
 */
export function lokasjonTilLatLon(
	geo: unknown,
): { lat: number; lon: number } | null {
	if (typeof geo !== "string" || !/^[0-9a-fA-F]{42,}$/.test(geo)) return null;
	const bytes = new Uint8Array(geo.length / 2);
	for (let i = 0; i < bytes.length; i++) {
		bytes[i] = Number.parseInt(geo.slice(i * 2, i * 2 + 2), 16);
	}
	const syn = new DataView(bytes.buffer);
	const littleEndian = bytes[0] === 1;
	const type = syn.getUint32(1, littleEndian);
	const harSrid = (type & 0x20000000) !== 0;
	if ((type & 0xff) !== 1) return null; // ikke Point
	const start = harSrid ? 9 : 5; // 1 (endian) + 4 (type) [+ 4 (srid)]
	if (bytes.length < start + 16) return null;
	const lon = syn.getFloat64(start, littleEndian);
	const lat = syn.getFloat64(start + 8, littleEndian);
	if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
	return { lat, lon };
}

/**
 * Katalog-view-rad → Produsent-read-model. Persondata-feltene (orgnr,
 * kontaktperson, matrikkel, reko_ring, mattilsynet_registrert) finnes IKKE i
 * viewet (0023) og settes derfor ikke — read-modellen har dem som optional.
 * Returnerer null hvis raden mangler id/navn (view-typer er nullable).
 */
export function tilProdusent(r: ProdusentKatalogRad): Produsent | null {
	if (!r.id || !r.navn) return null;
	const historie = r.historie ?? "";
	const punkt = lokasjonTilLatLon(r.lokasjon_geo);
	return {
		id: r.id,
		navn: r.navn,
		grunnlagt: r.grunnlagt,
		sted: r.sted ?? "",
		bilde_url: r.bilde_url ?? "",
		historie,
		slug: slugifyNavn(r.navn),
		// §18.3-avledning: region leveres av viewet (join mot nedslagsfelt i
		// 0023). Tom streng = ikke felt-plassert ennå (ærlig fallback); selve
		// felt-LOGIKKEN (byTilFelt) er T25.
		region: r.region ?? "",
		// FK-en fra 0016 (viewet eksponerer den) — felt-avgrenset oppdagelse
		// (WEB-T27) filtrerer på denne via core produsenterIFelt. null = ikke
		// felt-plassert (vises ikke i felt-avgrenset katalog, 0016-kommentar).
		nedslagsfelt_id: r.nedslagsfelt_id ?? null,
		// Lat/lon avledes av grovkornet lokasjon_geo (0023, ~1 km-presisjon)
		// når geo er satt; 0 = ukjent (kart-pin vises da ikke).
		lat: punkt?.lat ?? 0,
		lon: punkt?.lon ?? 0,
		// WEB-T42 (angrl. § 9 a (1) b): §9a-flagget fra viewet (0028) — true
		// kun ved lagret egenerklæring. null/mangler → false (ærlig fallback:
		// uten erklæring påstås aldri «næringsdrivende» i visningen).
		naeringsdrivende: r.naeringsdrivende ?? false,
		kort_historie: kortHistorie(historie),
		verifikasjoner: [],
	};
}

export function tilProdukt(r: ProduktRad): Produkt {
	return {
		id: r.id,
		produsent_id: r.produsent_id,
		navn: r.navn,
		allergener: r.allergener,
		kategori: r.kategori as Kategori & ProduktRad["kategori"],
		enhet: r.enhet as Enhet & ProduktRad["enhet"],
		beskrivelse: r.beskrivelse ?? "",
		opphavshistorie: r.opphavshistorie ?? r.opprinnelse ?? "",
		bilde_url: r.bilde_url ?? "",
		produksjonsmetode: r.produksjonsmetode,
		...juridiskStatus(r),
	};
}

export function tilParti(r: PartiRad): Parti {
	// §18.3-avledning (0017): hentested_lat/lon avledes av parti.lokasjon_geo
	// (= hentestedets koordinat) via den ENE delte parseren. 0 = ukjent
	// (ærlig fallback — avstand vises/regnes da ikke fra dette punktet).
	const hentestedPunkt = lokasjonTilLatLon(r.lokasjon_geo);
	return {
		id: r.id,
		produkt_id: r.produkt_id,
		mengde_tilgjengelig: r.mengde_tilgjengelig,
		mengde_reservert: r.mengde_reservert,
		sporings_id: r.sporings_id,
		proveny_andel: r.proveny_andel,
		kvalitetsklasse: r.kvalitetsklasse as Kvalitetsklasse &
			PartiRad["kvalitetsklasse"],
		selger_av_rekord: r.selger_av_rekord as SelgerAvRekord &
			PartiRad["selger_av_rekord"],
		status: r.status as PartiStatus & PartiRad["status"],
		hoste_pakkedato: r.hoste_pakkedato ?? "",
		holdbarhet: r.holdbarhet ?? "",
		pris_grunnlag: r.pris_grunnlag ?? 0,
		hentested: r.hentested ?? "",
		ordinaer_pris: r.ordinaer_pris,
		// WEB-T38: avvikstekst-kilden (fkjl. § 15 (2)) følger read-modellen.
		rescue_story: r.rescue_story,
		hentested_lat: hentestedPunkt?.lat ?? 0,
		hentested_lon: hentestedPunkt?.lon ?? 0,
	};
}

/** Verifikasjonsmetadata-rad (0014) → read-model (§17-kontrakten). */
export function tilVerifikasjon(r: VerifikasjonsmetadataRad): Verifikasjon {
	return {
		ordning: r.ordning,
		ekstern_id: r.ekstern_id,
		verifisert_dato: r.verifisert_dato,
		status: r.status as VerifikasjonStatus & VerifikasjonsmetadataRad["status"],
	};
}
