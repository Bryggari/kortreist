// jsonld.ts — schema.org JSON-LD-assembler for SSR (M7, §17/§5).
// Portet og tilpasset fra byggepakke/lib/jsonld.ts. Genererer maskin-lesbar data
// fra samme kilde som menneske-HTML (R-W4: ingen drift).

// WEB-T05: ingen import fra ./data (mock) — modulen er datakilde-nøytral.
// BeriketParti kommer fra domene-read-modellen; vurdering sendes inn av
// call-site (DB-anmeldelser når de finnes, §18.5).
//
// WEB-T47 (agent-guardrails, kanon §17/§19 + spec/06 §M5/§M11): Offer
// utvides additivt med maskinlesbar enhets-, mengde- og retur-semantikk —
// UN/CEFACT `unitCode`, `priceSpecification` (UnitPriceSpecification med
// `referenceQuantity` = normalisert pris per kg/L/stk, samme omregning som
// jamførprisen i HTML), `eligibleQuantity` (maxValue = kjøpbar mengde — gjør
// 50-kg-feilen maskinlesbart unormal), `availableQuantity`/`inventoryLevel`
// og `hasMerchantReturnPolicy` (MerchantReturnNotPermitted for ferskvare per
// angrl. § 22 b / WEB-T35, endelig 14-dagers vindu ellers, §§ 20–21). Alt
// avledes av SAMME core-funksjoner som menneske-HTML og agent-flaten
// (R-W4: ingen drift); agent/jsonld.ts arver feltene herfra.
import { ANGRERETT_FORKLARING, angrerettStatus } from "../validering";
import {
	type BeriketParti,
	kjopbarMengde,
	prisInklMva,
	type Sporing,
	UNITCODE_FOR_ENHET,
} from "./domene";
import { enhetsprisNormalisert } from "./format";
import { lovpaalagtMerking } from "./merking";

const SITE = "https://kortreist.store";

type Json = Record<string, unknown>;

function compact<T extends Json>(obj: T): T {
	const ut: Json = {};
	for (const [k, v] of Object.entries(obj)) {
		if (v === null || v === undefined) continue;
		if (v === "") continue; // tomme strenger er støy i strukturert data
		if (Array.isArray(v) && v.length === 0) continue;
		ut[k] = v;
	}
	return ut as T;
}

function availabilityFraParti(b: BeriketParti): string {
	if (b.parti.status === "utsolgt" || kjopbarMengde(b.parti) <= 0)
		return "https://schema.org/OutOfStock";
	if (b.parti.status === "i_transport") return "https://schema.org/PreOrder";
	return "https://schema.org/InStock";
}

/**
 * Retur-policy per vare (WEB-T47/T35, angrl. § 8 (1) k — opplyses FØR
 * avtaleinngåelse): ferskvare (angrerettStatus med jsonb-override fra T31)
 * → MerchantReturnNotPermitted (§ 22 b); ellers endelig 14-dagers vindu
 * (§§ 20–21). description er SAMME forklaringstekst som produktside/kasse
 * viser (ANGRERETT_FORKLARING — én kilde, fakta ikke instruksjon).
 */
function merchantReturnPolicy(b: BeriketParti): Json {
	const status = angrerettStatus(b.produkt.kategori, b.produkt.angrerett);
	return status === "unntatt_ferskvare"
		? {
				"@type": "MerchantReturnPolicy",
				returnPolicyCategory: "https://schema.org/MerchantReturnNotPermitted",
				description: ANGRERETT_FORKLARING.unntatt_ferskvare,
			}
		: {
				"@type": "MerchantReturnPolicy",
				returnPolicyCategory:
					"https://schema.org/MerchantReturnFiniteReturnWindow",
				merchantReturnDays: 14,
				description: ANGRERETT_FORKLARING.angrerett_14_dager,
			};
}

/**
 * WEB-T47-utvidelsene på Offer — enhets-, mengde- og retur-semantikk,
 * ferdigberegnet av serveren (spec/06 §M2): UN/CEFACT-kode for salgsenheten,
 * normalisert jamførpris som UnitPriceSpecification med referenceQuantity
 * (= 1 kg/L/stk), kjøpbar mengde som eligibleQuantity.maxValue (mengdetak)
 * og availableQuantity/inventoryLevel, retur-policy per T35. Tallene kommer
 * fra samme core-avledninger som HTML (prisInklMva, kjopbarMengde,
 * enhetsprisNormalisert) — aldri egne estimater.
 */
function offerUtvidelser(b: BeriketParti): Json {
	const salgsenhetKode = UNITCODE_FOR_ENHET[b.produkt.enhet];
	const ledig = kjopbarMengde(b.parti);
	const enhPris = enhetsprisNormalisert(
		prisInklMva(b.parti.pris_grunnlag),
		b.produkt.enhet,
	);
	const tilgjengelig = {
		"@type": "QuantitativeValue",
		value: ledig,
		unitCode: salgsenhetKode,
	};
	return {
		priceSpecification: {
			"@type": "UnitPriceSpecification",
			price: enhPris.verdi,
			priceCurrency: "NOK",
			valueAddedTaxIncluded: true,
			unitCode: enhPris.unit_code,
			referenceQuantity: {
				"@type": "QuantitativeValue",
				value: 1,
				unitCode: enhPris.unit_code,
			},
		},
		// Mengdetak per ordre: mer enn kjøpbar mengde kan aldri bestilles —
		// en 50-kg-bestilling utenfor taket er maskinlesbart unormal (§M5).
		eligibleQuantity: {
			"@type": "QuantitativeValue",
			maxValue: ledig,
			unitCode: salgsenhetKode,
		},
		// `inventoryLevel` er schema.org-termen; `availableQuantity` speiler
		// samme verdi under ordre-kontraktens feltnavn (WEB-T47 OUTPUT a).
		inventoryLevel: tilgjengelig,
		availableQuantity: tilgjengelig,
		hasMerchantReturnPolicy: merchantReturnPolicy(b),
	};
}

export function organizationJsonLd(): Json {
	return {
		"@context": "https://schema.org",
		"@type": "Organization",
		name: "Kortreist",
		url: SITE,
		description:
			"Markedsplass for kortreist mat fra lokale bønder. Overskuddsmat blir ressurs, med synlig proveny og verifisert opphav.",
		areaServed: "NO",
		knowsLanguage: "nb-NO",
	};
}

function produsentOrg(b: BeriketParti): Json {
	return compact({
		"@type": "Organization",
		name: b.produsent.navn,
		identifier: b.produsent.orgnr,
		address: compact({
			"@type": "PostalAddress",
			addressLocality: b.produsent.sted,
			addressRegion: b.produsent.region,
			addressCountry: "NO",
		}),
	});
}

/**
 * Verifikasjonsmetadata (0014, kanon §3) → schema.org Certification med
 * {ordning, ekstern_id, verifisert_dato}-trippelen agenter kan slå opp (§17).
 * Status-honestet: kun `utlopt` er CertificationInactive; `selvdeklarert`
 * skilles fra `verifisert` via egen PropertyValue (kanon §3 — selvdeklarert
 * er en uverifisert påstand, ikke en inaktiv sertifisering).
 */
function verifikasjonsmetadata(b: Pick<BeriketParti, "produsent">): Json[] {
	return b.produsent.verifikasjoner.map((v) =>
		compact({
			"@type": "Certification",
			name: v.ordning,
			identifier: v.ekstern_id,
			validFrom: v.verifisert_dato,
			certificationStatus:
				v.status === "utlopt" ? "CertificationInactive" : "CertificationActive",
			additionalProperty: [
				{ "@type": "PropertyValue", name: "status", value: v.status },
			],
		}),
	);
}

/**
 * Product + Offer JSON-LD for produktside/varekort (§5).
 * `vurdering` (snitt + antall) sendes inn av call-site — null/utelatt
 * betyr ingen aggregateRating (ærlig fallback, ingen mock-lesning her).
 */
export function productJsonLd(
	b: BeriketParti,
	vurdering?: { snitt: number; antall: number } | null,
): Json {
	const merking = lovpaalagtMerking(b.produkt);
	const additionalProperty = [
		{
			"@type": "PropertyValue",
			name: "kvalitetsklasse",
			value: b.parti.kvalitetsklasse,
		},
		{
			"@type": "PropertyValue",
			name: "proveny_andel",
			value: b.parti.proveny_andel,
		},
		...merking.map((m) => ({
			"@type": "PropertyValue",
			name: m.etikett,
			value: m.verdi,
		})),
		...(b.produkt.produksjonsmetode
			? [
					{
						"@type": "PropertyValue",
						name: "produksjonsmetode",
						value: b.produkt.produksjonsmetode,
					},
				]
			: []),
	];

	const org = produsentOrg(b);

	return compact({
		"@context": "https://schema.org",
		"@type": "Product",
		name: b.produkt.navn,
		category: b.produkt.kategori,
		description: b.produkt.opphavshistorie || b.produkt.beskrivelse,
		sku: b.parti.sporings_id,
		brand: org,
		manufacturer: org,
		additionalProperty,
		hasCertification: verifikasjonsmetadata(b),
		aggregateRating: vurdering
			? {
					"@type": "AggregateRating",
					ratingValue: vurdering.snitt,
					reviewCount: vurdering.antall,
					bestRating: 5,
					worstRating: 1,
				}
			: undefined,
		offers: compact({
			"@type": "Offer",
			price: prisInklMva(b.parti.pris_grunnlag),
			priceCurrency: "NOK",
			availability: availabilityFraParti(b),
			itemCondition: "https://schema.org/NewCondition",
			url: `${SITE}/vare/${b.parti.id}`,
			sku: b.parti.sporings_id,
			areaServed: { "@type": "AdministrativeArea", name: b.produsent.region },
			...offerUtvidelser(b),
		}),
	});
}

/**
 * ItemList JSON-LD for katalog (/butikk, §3.2).
 * Kontrakt (WEB-T00/T05): `items` er HELE den filtrerte katalog-listen —
 * ikke bare siden som vises (HTML paginerer visningen; JSON-LD beskriver
 * samlingen, kanon §17 agent-lesbarhet). numberOfItems == DB-katalogen.
 */
export function itemListJsonLd(items: BeriketParti[]): Json {
	return {
		"@context": "https://schema.org",
		"@type": "ItemList",
		name: "Kortreist — katalog",
		itemListOrder: "https://schema.org/ItemListOrderAscending",
		numberOfItems: items.length,
		itemListElement: items.map((b, i) => ({
			"@type": "ListItem",
			position: i + 1,
			url: `${SITE}/vare/${b.parti.id}`,
			name: `${b.produkt.navn} — ${b.produsent.navn}`,
		})),
	};
}

/**
 * Produsent-profil JSON-LD (LocalBusiness, §3.2). Tar kun produsent-delen
 * av read-modellen (WEB-T07: produsentsiden har en produsent, ikke ett
 * parti). Geo utelates når lat/lon ikke er avledet fra lokasjon_geo
 * (0 = ukjent — aldri en gjettet posisjon i strukturert data).
 */
export function produsentJsonLd(b: Pick<BeriketParti, "produsent">): Json {
	const harGeo = b.produsent.lat !== 0 || b.produsent.lon !== 0;
	return compact({
		"@context": "https://schema.org",
		"@type": "LocalBusiness",
		name: b.produsent.navn,
		identifier: b.produsent.orgnr,
		description: b.produsent.kort_historie,
		foundingDate: b.produsent.grunnlagt,
		address: compact({
			"@type": "PostalAddress",
			addressLocality: b.produsent.sted,
			addressRegion: b.produsent.region,
			addressCountry: "NO",
		}),
		geo: harGeo
			? {
					"@type": "GeoCoordinates",
					latitude: b.produsent.lat,
					longitude: b.produsent.lon,
				}
			: undefined,
		hasCertification: verifikasjonsmetadata(b),
	});
}

/**
 * Sporing JSON-LD — chain-of-custody, curl-/LLM-lesbar (§3.3/§4.6, WEB-T08).
 * Genereres fra SAMME read-model som menneske-HTML (R-W4: ingen drift):
 * postene står i tid_server-rekkefølge (autoritativ, §14-R5) slik db-laget
 * leverte dem. co2/svinn tas KUN med når > 0 (ingen DB-kilde i MVP — aldri
 * estimerte tall i strukturert data); kjolekjede_ubrutt er alltid med (ærlig
 * også når false). `b` er null når partiet er utenfor katalog-RLS (solgt/
 * levert) — da publiseres kjeden alene som Dataset (QR skal løse hit også
 * etter kjøp, §5).
 */
export function sporingJsonLd(b: BeriketParti | null, sporing: Sporing): Json {
	const url = `${SITE}/sporing/${sporing.sporings_id}`;
	const dataset = compact({
		"@type": "Dataset",
		name: `Sporingskjede ${sporing.sporings_id}`,
		description:
			"Append-only chain-of-custody. Servertid er autoritativ. Kjølekjede dokumentert per ledd.",
		variableMeasured: [
			{
				"@type": "PropertyValue",
				name: "kjolekjede_ubrutt",
				value: sporing.kjolekjede_ubrutt,
			},
			...(sporing.co2_spart_kg > 0
				? [
						{
							"@type": "PropertyValue",
							name: "co2_spart_kg",
							value: sporing.co2_spart_kg,
						},
					]
				: []),
			...(sporing.svinn_reddet_kg > 0
				? [
						{
							"@type": "PropertyValue",
							name: "svinn_reddet_kg",
							value: sporing.svinn_reddet_kg,
						},
					]
				: []),
		],
	});
	const poster = sporing.poster.map((post) => ({
		"@type": "PropertyValue",
		name: `${post.sekvens}. ${post.hendelse}`,
		value: `${post.tid_server}${post.sted ? " · " + post.sted : ""}${
			post.temp_sone ? " · " + post.temp_sone : ""
		}`,
	}));

	if (!b) {
		return compact({
			"@context": "https://schema.org",
			...dataset,
			url,
			variableMeasured: [...(dataset.variableMeasured as Json[]), ...poster],
		});
	}

	return compact({
		"@context": "https://schema.org",
		"@type": "Product",
		name: b.produkt.navn,
		sku: sporing.sporings_id,
		url,
		manufacturer: produsentOrg(b),
		hasCertification: verifikasjonsmetadata(b),
		subjectOf: dataset,
		additionalProperty: poster,
	});
}
