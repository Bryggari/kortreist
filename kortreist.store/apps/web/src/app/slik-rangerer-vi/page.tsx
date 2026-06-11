// /slik-rangerer-vi — lovpålagt rangeringsforklaring (WEB-T41, juridisk
// funn #14): angrerettloven § 9 a (1) a krever at markedsplassen gir
// «generelle opplysninger om hovedparametrene som avgjør rangeringen av
// tilbud som presenteres for forbrukeren i søkeresultatet, og den relative
// betydningen av disse parametrene i forhold til andre parametrer», og
// § 9 a (2) at opplysningene gis i «en særskilt del av det nettbaserte
// grensesnittet som er direkte og enkelt tilgjengelig fra siden der
// tilbudene presenteres» — derfor lenkes denne siden fra /butikk og /sok
// (KatalogFilter + Footer).
// Kildeanker: angrerettloven (LOV-2014-06-20-27) § 9 a, lest 11. juni 2026
// via hash-verifisert speil av lovdata.no/pro/document/NL/lov/2014-06-20-27
// (canonical sha256:0259b0ae82438014826a9795bbba907286652f7f31fb0ead090c1f51f92bf245).
// Innholdet beskriver den FAKTISKE logikken i apps/web/src/app/butikk/page.tsx
// (T27) og /sok + @kortreist/core/web/sok (T20) — endres sorteringen, må
// denne siden oppdateres. Jf. vilkår § 2 (juridisk/leveranser/vilkar.md).

import type { Metadata } from "next";
import Link from "next/link";
import { Seksjon, TekstSide } from "@/components/TekstSide";

export const metadata: Metadata = {
	title: "Slik rangerer vi varer",
	description:
		"Hvordan varer rangeres og sorteres i butikken og søket på kortreist.store: avstand, pris, sted, produsent og tilgjengelighet — og hvorfor ingen kan betale for plassering.",
	alternates: { canonical: "https://kortreist.store/slik-rangerer-vi" },
};

export default function SlikRangererVi() {
	return (
		<TekstSide
			tittel="Slik rangerer vi varer"
			ingress="Her forklarer vi hvilke parametre som avgjør rekkefølgen på varene i butikken og i søket, hva som veier mest — og at rekkefølgen aldri kan kjøpes. Forklaringen gjelder alle lister der varer presenteres for deg."
			oppdatert="11. juni 2026"
		>
			<Seksjon tittel="1. Ingen betalt plassering">
				<p>
					<strong>Det finnes ikke betalt plassering på Kortreist.</strong> Ingen
					produsent eller selger kan betale for å vises høyere i butikken, i
					søkeresultater eller i andre lister, og Kortreist mottar ingen
					provisjon, annonseinntekt eller annen godtgjørelse som påvirker
					rekkefølgen. Plasseringen kan ikke kjøpes — den følger utelukkende de
					åpne parametrene nedenfor. Det finnes heller ingen skjulte faktorer:
					vi bruker ikke popularitet, kjøpshistorikk, profilering eller annen
					personalisering når listene sorteres.
				</p>
			</Seksjon>

			<Seksjon tittel="2. Hva som vises: ditt nedslagsfelt">
				<p>
					Før noe rangeres, avgjøres hvilke varer du ser. Har du valgt sted (
					<Link href="/velg-sted">Velg sted</Link>), viser butikken kun varer
					fra produsenter i ditt eget nedslagsfelt — det lokale området rundt
					stedet du valgte. Det er ikke en rangering, men en avgrensing:
					«kortreist» er selve produktet. Har du ikke valgt sted, ser du hele
					katalogen.
				</p>
			</Seksjon>

			<Seksjon tittel="3. Hovedparameteren: avstand">
				<p>
					<strong>Med valgt sted er avstand standardrangeringen</strong> og den
					parameteren som veier mest: varene sorteres etter avstanden fra
					senterpunktet i nedslagsfeltet ditt til varens hentested, med nærmeste
					vare først. Avstanden i kilometer vises på hvert varekort. Mangler en
					vare kjent posisjon, gjetter vi aldri — den legges sist i listen. Står
					to varer like langt unna, sorteres de alfabetisk på produktnavn.
				</p>
				<p>
					Har du ikke valgt sted, vet vi ikke hvor du er. Da kan avstand ikke
					beregnes ærlig, og den vises ikke. I stedet sorteres katalogen etter{" "}
					<strong>tilgjengelighet</strong>: varer som kan kjøpes nå står først,
					utsolgte varer sist, og innenfor hver gruppe står varene alfabetisk på
					produktnavn.
				</p>
			</Seksjon>

			<Seksjon tittel="4. Sorteringer du velger selv">
				<p>
					Over vareoversikten kan du når som helst overstyre
					standardrangeringen. Velger du en sortering, bestemmer den alene
					rekkefølgen — det finnes ingen vekting mot andre parametre:
				</p>
				<ul>
					<li>
						<strong>Avstand</strong> — nærmeste hentested først (standard når
						sted er valgt, se punkt 3).
					</li>
					<li>
						<strong>Sted</strong> — alfabetisk på varens hentested.
					</li>
					<li>
						<strong>Produsent</strong> — alfabetisk på produsentnavn, slik at
						varer fra samme gård står samlet.
					</li>
					<li>
						<strong>Pris</strong> — laveste pris først.
					</li>
				</ul>
				<p>
					Ved likhet brukes alltid samme nøytrale regel: alfabetisk på
					produktnavn. Listene er delt opp i sider med 24 varer; rekkefølgen
					fortsetter uendret fra side til side.
				</p>
			</Seksjon>

			<Seksjon tittel="5. Søket">
				<p>
					Søket finner varer ved ren tekstmatch i databasen: søkeordene dine
					matches mot produktnavn, produsentnavn og kategori. Alle treff er
					likeverdige — det er ingen relevansvekting, ingen sponsede treff og
					ingen personalisering. Treffene vises med tilgjengelige varer først og
					utsolgte sist, deretter alfabetisk på produktnavn.
				</p>
			</Seksjon>

			<Seksjon tittel="6. Filtre rangerer ikke">
				<p>
					Filtrene over vareoversikten — kategori, kvalitetsklasse, nærhet/sted
					og ukurant-rabatt — avgrenser bare hvilke varer som vises. De endrer
					aldri rekkefølgen på varene som er igjen.
				</p>
				<p>
					<strong>Kvalitetsklasse</strong> (for eksempel klasse 1, klasse 2 —
					ukurant, eller «Reddet») påvirker ikke plasseringen i listen: en vare
					i klasse 2 rangeres ikke lavere enn en vare i klasse 1. Klassen står
					alltid på varekortet, og du kan selv filtrere på den. Det samme
					gjelder rabatt: nedsatte varer løftes ikke frem — du velger selv
					filteret «Ukurant-rabatt» hvis du vil se kun dem.
				</p>
			</Seksjon>

			<Seksjon tittel="7. Lovgrunnlag">
				<p>
					Denne forklaringen gis fordi angrerettloven § 9 a (1) bokstav a
					pålegger tilbydere av nettbaserte markedsplasser å opplyse om
					hovedparametrene som avgjør rangeringen av tilbud, og den relative
					betydningen av parametrene. Siden er derfor lenket direkte fra{" "}
					<Link href="/butikk">butikken</Link> og <Link href="/sok">søket</Link>
					, jf. § 9 a (2). Kilde: angrerettloven (LOV-2014-06-20-27) § 9 a, lest
					på Lovdata 11. juni 2026. Se også våre{" "}
					<Link href="/vilkar">kjøps- og brukervilkår</Link>.
				</p>
			</Seksjon>
		</TekstSide>
	);
}
