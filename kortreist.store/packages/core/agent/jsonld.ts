// agent/jsonld.ts — JSON-LD-representasjonen for maskinflatens content-
// negotiation (WEB-T48, spec/06 §M5/§M11). GJENBRUKER de eksisterende
// schema.org-byggerne i ../web/jsonld (én kilde — R-W4: ingen drift).
// Etter WEB-T47 bærer productJsonLd selv hele §M5-utvidelsen på Offer:
//   - hasMerchantReturnPolicy (MerchantReturnNotPermitted for ferskvare,
//     angrl. § 22 b; MerchantReturnFiniteReturnWindow/14 dager ellers)
//   - eligibleQuantity (maxValue = kjøpbar mengde, UN/CEFACT unitCode)
//   - priceSpecification (UnitPriceSpecification med referenceQuantity =
//     normalisert pris per kg/L/stk, valueAddedTaxIncluded)
//   - availableQuantity/inventoryLevel
// — avledet av samme core-funksjoner som den flate posten (tilFlatVarePost),
// så agent-kanalen arver feltene uten egen bygging. Eneste agent-tillegg
// her er bildet med sann attribusjon (§M5b).

import type { BeriketParti } from "../domene";
import { productJsonLd } from "../web/jsonld";
import type { FlatVarePost } from "./lesing";

export {
	itemListJsonLd,
	organizationJsonLd,
	produsentJsonLd,
	sporingJsonLd,
} from "../web/jsonld";

type Json = Record<string, unknown>;

/**
 * Product + Offer JSON-LD for én vare, beriket for agenter. `post` er den
 * ferdigberegnede flate posten for SAMME parti — eneste tallkilde for
 * bilde-attribusjonen; Offer-feltene kommer ferdig fra productJsonLd.
 */
export function vareJsonLd(b: BeriketParti, post: FlatVarePost): Json {
	const ld = productJsonLd(b) as Json;

	// Bilde med sann attribusjon (§M5b): kun når varen har bilde.
	if (post.bilde_url) {
		ld.image = {
			"@type": "ImageObject",
			contentUrl: post.bilde_url,
			description: post.bilde_alt ?? undefined,
			creditText: post.bilde_kreditt ?? undefined,
		};
	}

	return ld;
}
