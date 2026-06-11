/**
 * jsonld.ts — V3-T04 JSON-LD-assembler (fundament for M7 SSR).
 *
 * Bygger schema.org Offer-JSON-LD fra et parti (via sporings_id), inkludert
 * tilknyttet produkt, produsent og verifikasjonsmetadata.
 *
 * SPEILING: Logikken her er duplisert i `scripts/verify-V3-T04.js` slik at
 * verify-skriptet kan kjøre under ren Node (CommonJS) uten transpilering.
 * Endrer du logikken her (felter, mapping, struktur), MÅ du speile det i
 * `scripts/verify-V3-T04.js`. Verify-skriptet er sannhetskilde for at
 * strukturen virker; denne fila speiler for fremtidig SSR-bruk.
 */

import { hentAktivKlient } from "./supabase";

// ============================================================
// Typer
// ============================================================

type Organization = {
	"@type": "Organization";
	name: string;
	identifier?: string;
};

type PropertyValue = {
	"@type": "PropertyValue";
	name: string;
	value: string | number;
};

type Certification = {
	"@type": "Certification";
	name: string;
	identifier?: string;
	validFrom?: string;
	certificationStatus: string;
};

type ProductJsonLd = {
	"@type": "Product";
	name: string;
	category?: string;
	description?: string;
	brand?: Organization;
	manufacturer?: Organization;
	additionalProperty?: PropertyValue[];
	hasCertification?: Certification[];
};

export type OfferJsonLd = {
	"@context": "https://schema.org";
	"@type": "Offer";
	price?: number;
	priceCurrency?: "NOK";
	availability?: string;
	sku?: string;
	url?: string;
	itemOffered?: ProductJsonLd;
};

// ============================================================
// Helpers
// ============================================================

/**
 * Fjerner null/undefined verdier (top-level) og tomme arrays.
 * Beholder 0, false og tomme strenger.
 */
function compact<T extends Record<string, unknown>>(obj: T): T {
	const ut: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(obj)) {
		if (v === null || v === undefined) continue;
		if (Array.isArray(v) && v.length === 0) continue;
		ut[k] = v;
	}
	return ut as T;
}

/**
 * Mapper parti.status til schema.org availability-verdi.
 * Returnerer undefined ved ukjent status (utelates fra JSON-LD).
 */
function availabilityFraStatus(status: string | null): string | undefined {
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

// ============================================================
// Assembler
// ============================================================

/**
 * Bygg Offer-JSON-LD for et parti identifisert av sporings_id.
 *
 * Returnerer null hvis parti ikke finnes. Manglende felt fra DB utelates
 * fra resultatobjektet (ingen null/0/«ukjent»-placeholdere).
 */
export async function byggOfferJsonLd(
	sporings_id: string,
): Promise<OfferJsonLd | null> {
	// Klienten resolves ved kall-tid (kanon §18.4-G2: app-skallet eier instansen).
	const supabase = hentAktivKlient();
	// 1. Hent parti + produkt + produsent (nested join)
	const { data: partiRad, error: partiErr } = await supabase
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
		throw new Error(
			`byggOfferJsonLd: parti-oppslag feilet: ${partiErr.message}`,
		);
	}
	if (!partiRad) return null;

	// Supabase returnerer nested select som object eller null (ikke array når FK er 1:1).
	type ProdusentRad = {
		id: string;
		navn: string;
		matrikkel: string | null;
	};
	type ProduktRad = {
		id: string;
		navn: string;
		kategori: string;
		beskrivelse: string | null;
		opphavshistorie: string | null;
		produksjonsmetode: string | null;
		produsent: ProdusentRad | null;
	};
	type PartiRad = {
		id: string;
		sporings_id: string;
		status: string | null;
		pris_grunnlag: number | string | null;
		kvalitetsklasse: string | null;
		hoste_pakkedato: string | null;
		produkt: ProduktRad | null;
	};

	const parti = partiRad as unknown as PartiRad;
	const produkt = parti.produkt;
	const produsent = produkt?.produsent ?? null;

	// 2. Hent verifikasjonsmetadata for produkt + produsent
	type VerifRad = {
		ordning: string;
		ekstern_id: string | null;
		verifisert_dato: string | null;
		status: string;
		eier_type: string;
		eier_id: string;
	};

	let verifRader: VerifRad[] = [];
	if (produkt) {
		const eierFilter: string[] = [
			`and(eier_type.eq.produkt,eier_id.eq.${produkt.id})`,
		];
		if (produsent) {
			eierFilter.push(`and(eier_type.eq.produsent,eier_id.eq.${produsent.id})`);
		}
		const { data: vData, error: vErr } = await supabase
			.from("verifikasjonsmetadata")
			.select(
				"ordning, ekstern_id, verifisert_dato, status, eier_type, eier_id",
			)
			.or(eierFilter.join(","));
		if (vErr) {
			throw new Error(
				`byggOfferJsonLd: verifikasjonsmetadata-oppslag feilet: ${vErr.message}`,
			);
		}
		verifRader = (vData ?? []) as unknown as VerifRad[];
	}

	// 3. Bygg Offer-rotnivå
	const prisTall =
		parti.pris_grunnlag === null || parti.pris_grunnlag === undefined
			? undefined
			: typeof parti.pris_grunnlag === "string"
				? Number(parti.pris_grunnlag)
				: parti.pris_grunnlag;

	const priceCurrency: "NOK" | undefined =
		prisTall !== undefined && !Number.isNaN(prisTall) ? "NOK" : undefined;

	const availability = availabilityFraStatus(parti.status);

	// 4. Bygg itemOffered (Product) hvis produkt finnes
	let itemOffered: ProductJsonLd | undefined;
	if (produkt) {
		// description: opphavshistorie ?? beskrivelse
		const description =
			produkt.opphavshistorie ?? produkt.beskrivelse ?? undefined;

		// brand / manufacturer fra produsent
		let brand: Organization | undefined;
		let manufacturer: Organization | undefined;
		if (produsent) {
			const org = compact({
				"@type": "Organization" as const,
				name: produsent.navn,
				identifier: produsent.matrikkel ?? undefined,
			}) as Organization;
			brand = org;
			manufacturer = org;
		}

		// additionalProperty
		const props: PropertyValue[] = [];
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

		// hasCertification
		const certs: Certification[] = verifRader.map(
			(v) =>
				compact({
					"@type": "Certification" as const,
					name: v.ordning,
					identifier: v.ekstern_id ?? undefined,
					validFrom: v.verifisert_dato ?? undefined,
					certificationStatus: v.status,
				}) as Certification,
		);

		itemOffered = compact({
			"@type": "Product" as const,
			name: produkt.navn,
			category: produkt.kategori ?? undefined,
			description,
			brand,
			manufacturer,
			additionalProperty: props.length > 0 ? props : undefined,
			hasCertification: certs.length > 0 ? certs : undefined,
		}) as ProductJsonLd;
	}

	const offer: OfferJsonLd = compact({
		"@context": "https://schema.org" as const,
		"@type": "Offer" as const,
		price: prisTall,
		priceCurrency,
		availability,
		sku: parti.sporings_id,
		url: `https://kortreist.no/sporing/${parti.sporings_id}`,
		itemOffered,
	}) as OfferJsonLd;

	return offer;
}
