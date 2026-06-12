// /llms.txt — agent-/LLM-lesbar oversikt over nettstedet (§17.1: «evt.
// /llms.txt»; maskinflate-kanon §M8: høflighets-inngang, aldri bærende
// funksjon; §M9: kun reelle endepunkt — ingen 404-annonser).
// Stabil, curl-bar ren tekst som peker agenter til strukturert data.
//
// WEB-T09: DB-lesing via @kortreist/core/web/db (kanon §18.5 — mocken er
// pensjonert her). force-static → force-dynamic: «Tilgjengelige varer nå»
// skal speile anon-RLS-katalogen ved lesetidspunktet, ikke byggetidspunktet —
// og `next build` skal ikke kreve kjørende stack (db.ts-kontrakten).
//
// WEB-T47 (rådgivende handelskontrakt for agenter, llmstxt.org-konvensjon):
// seksjoner for enheter/mva, bindende ordre + ferskvare uten angrerett
// (T35/T36-semantikk), terskel-bekreftelse for uvanlige mengder (T37/vilkår
// §6), nedslagsfelt-modellen, juridiske lenker og pekeren til det maskin-
// først manifestet /.well-known/agent.json. Alt er deklarative fakta fra
// vilkår/core — enforcement ligger i server-gatene, aldri i denne teksten.

import { hentBerikedePartier } from "@kortreist/core/web/db";
import { kjopbarMengde, prisInklMva } from "@/lib/domene";

const SITE = "https://kortreist.store";

export const dynamic = "force-dynamic";

export async function GET() {
	const katalog = await hentBerikedePartier();
	const varer = katalog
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
- Agent-manifest (maskin-først, les denne først): ${SITE}/.well-known/agent.json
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

## Enheter og pris
- Salgsenheter: kg, g, l, ml, stk. I JSON-LD bærer Offer UN/CEFACT unitCode
  (KGM, GRM, LTR, MLT, H87).
- Alle varepriser er inkl. 15 % mva; leveringstjeneste har 25 % mva.
- Offer.priceSpecification gir normalisert jamførpris per kg/L/stk
  (referenceQuantity = 1).

## Handelsregler (sammendrag av vilkårene)
- En bekreftet bestilling er bindende med betalingsplikt (vilkår §4). Det
  gjelder også bestillinger lagt inn av programvare/handleassistent på vegne
  av kontoeier (vilkår §6).
- Ferskvarer er unntatt angrerett — kjøpet er endelig når bestillingen
  bekreftes (angrerettloven § 22 b, vilkår §5). Øvrige varer har 14 dagers
  angrerett. Maskinlesbart per vare: Offer.hasMerchantReturnPolicy.
- Uvanlig store mengder krever en særskilt bekreftelse før kjøpet
  gjennomføres, og bekreftelsen lagres som del av avtalen (vilkår §6).
  Mengdetak per vare står i Offer.eligibleQuantity.maxValue.
- «Reddet»-varer har et opplyst avvik som aksepteres uttrykkelig per vare i
  kjøpsflyten (vilkår §7).

## Lokal modell (nedslagsfelt)
- Oppdagelse er organisert i geografiske nedslagsfelt: kjøper velger sted på
  ${SITE}/velg-sted, og katalog/avstander beregnes mot feltets senterpunkt.
- Varer hentes hos produsent eller hentested i feltet; avstand er
  ferdigberegnet der felt er valgt.

## Juridisk
- Vilkår: ${SITE}/vilkar
- Personvern: ${SITE}/personvern
- Slik rangerer vi: ${SITE}/slik-rangerer-vi
- Tilgjengelighetserklæring: ${SITE}/tilgjengelighetserklaering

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
