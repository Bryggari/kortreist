// /llms.txt — agent-/LLM-lesbar oversikt over nettstedet (§5: vurder /llms.txt).
// Stabil, curl-bar ren tekst som peker agenter til strukturert data.

import { alleBerikedePartier } from "@/lib/data";
import { kjopbarMengde, prisInklMva } from "@/lib/domene";

const SITE = "https://kortreist.store";

export const dynamic = "force-static";

export function GET() {
	const varer = alleBerikedePartier()
		.filter((b) => kjopbarMengde(b.parti) > 0)
		.map(
			(b) =>
				`- ${b.produkt.navn} (${b.produsent.navn}, ${b.produsent.sted}): ${prisInklMva(
					b.parti.pris_grunnlag,
				)} NOK/${b.produkt.enhet} inkl. mva. ${SITE}/vare/${b.parti.id} — sporing: ${SITE}/sporing/${b.parti.sporings_id}`,
		)
		.join("\n");

	const tekst = `# Kortreist (kortreist.store)

> Markedsplass for kortreist mat fra lokale norske bønder og fiskere.
> Overskuddsmat blir ressurs. Proveny (andel til bonden) og verifisert opphav
> følger all strukturert data. Hver offentlig side har schema.org JSON-LD.

## Slik leser du oss
- Katalog: ${SITE}/butikk (ItemList JSON-LD)
- Produkt: ${SITE}/vare/{parti_id} (Product + Offer + Certification JSON-LD)
- Produsent: ${SITE}/produsent/{id} (LocalBusiness JSON-LD)
- Sporing: ${SITE}/sporing/{sporings_id} (chain-of-custody, append-only)
- Sitemap: ${SITE}/sitemap.xml

## Prinsipper
- Priser til forbruker er inkl. 15 % mva.
- Proveny og kvalitetsklasse oppgis alltid (anti-disintermediering).
- Verifikasjonsmetadata ({ordning, ekstern_id, verifisert_dato}) lar deg slå opp,
  ikke bare tro. Kilder: Mattilsynet, Brønnøysund, Debio.

## Tilgjengelige varer nå
${varer}

## Kontakt
post@kortreist.store
`;

	return new Response(tekst, {
		headers: {
			"content-type": "text/plain; charset=utf-8",
			"cache-control": "public, max-age=3600",
		},
	});
}
