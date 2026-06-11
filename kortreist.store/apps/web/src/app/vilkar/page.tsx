// /vilkar — lovpålagt. Tekst fra juridisk/leveranser/vilkar.md.
// Kildebelegg: juridisk/KRAVREGISTER.md rad B1–B16 + KILDELOGG.md. Endres tekst her, oppdater leveransefilen.

import type { Metadata } from "next";
import { Seksjon, TekstSide } from "@/components/TekstSide";

export const metadata: Metadata = {
	title: "Kjøps- og brukervilkår",
	description:
		"Vilkår for kjøp på kortreist.store: hvem du handler med, angrerett for ferskvarer, reklamasjon, priser og levering.",
	alternates: { canonical: "https://kortreist.store/vilkar" },
};

export default function Vilkar() {
	return (
		<TekstSide
			tittel="Kjøps- og brukervilkår"
			ingress="Kortreist er en markedsplass for kortreist mat. Her står hvem du handler med, hva som gjelder for ferskvarer, og hvilke rettigheter du har. Vilkårene kan ikke gi deg dårligere rettigheter enn norsk lov."
			oppdatert="10. juni 2026"
		>
			<p>
				<strong>UTKAST — til juristgjennomgang.</strong> Punkter merket
				TODO-jurist fylles ut når selskapet er formelt registrert eller juristen
				har avklart dem.
			</p>

			<Seksjon tittel="1. Om Kortreist">
				<p>
					Kortreist [TODO-jurist: selskapsform], org.nr. [TODO-jurist: utfylles
					ved registrering], [TODO-jurist: forretningsadresse]. E-post:{" "}
					<a href="mailto:hei@kortreist.store">hei@kortreist.store</a>. Vi er
					registrert i [TODO-jurist: foretaksregister] og er
					merverdiavgiftspliktig [TODO-jurist: bekreftes ved registrering].
				</p>
			</Seksjon>

			<Seksjon tittel="2. Hva Kortreist er — formidler og selger">
				<p>
					Kortreist er en markedsplass der lokale matprodusenter selger varene
					sine. For hver vare i butikken er det oppgitt hvem som er selger:
				</p>
				<ul>
					<li>
						<strong>«Selges av [produsentens navn]»</strong> — produsenten er
						selger og din avtalepart. Kortreist formidler handelen, tar betaling
						på vegne av produsenten og hjelper deg med praktiske spørsmål.
					</li>
					<li>
						<strong>«Selges av Kortreist»</strong> — Kortreist har kjøpt inn
						varen (typisk overskuddsvare) og er selv selger og din avtalepart.
					</li>
				</ul>
				<p>
					Alle produsenter på Kortreist er næringsdrivende. De bekrefter dette
					ved registrering, og du har fullt forbrukervern uansett hvilken selger
					du handler av.
				</p>
				<p>
					Slik fordeles oppgavene: selgeren er ansvarlig for varens kvalitet,
					merking og at den stemmer med beskrivelsen. Kortreist er ansvarlig for
					nettbutikken, betalingsformidlingen og kjøpsflyten, og er ditt
					kontaktpunkt for alle henvendelser (punkt 8).
				</p>
				<p>
					Hvordan varer rangeres og sorteres i søk og lister er forklart på
					siden «Slik rangerer vi varer» [TODO-jurist: siden må opprettes —
					lovkrav, se beslutningslisten].
				</p>
			</Seksjon>

			<Seksjon tittel="3. Én handlekurv — flere selgere">
				<p>
					Kurven din kan inneholde varer fra flere selgere. Da inngår du én
					kjøpsavtale per selger, selv om du betaler samlet. Ordrebekreftelsen
					viser tydelig hvem som er selger for hver vare. Rettighetene dine er
					de samme uansett; forskjellen er hvem som er ansvarlig part for den
					enkelte varen.
				</p>
			</Seksjon>

			<Seksjon tittel="4. Når avtalen er bindende">
				<p>
					Avtalen er bindende når du har bekreftet bestillingen i kassen og vi
					har sendt deg ordrebekreftelse. Før du bestiller ser du totalprisen
					med alle avgifter og leveringskostnader, du kan endre og rette
					innholdet i kurven, og bestillingsknappen er tydelig merket med at
					bestillingen forplikter deg til å betale. Du får ordrebekreftelse
					[TODO-jurist: på e-post — funksjonen må bygges før lansering, se
					beslutningslisten] med alle opplysninger om kjøpet.
				</p>
			</Seksjon>

			<Seksjon tittel="5. Angrerett — og når den ikke gjelder">
				<p>
					<strong>Ferske matvarer er unntatt angrerett.</strong> Angrerettloven
					§ 22 bokstav b unntar varer som forringes eller raskt går ut på dato.
					Det gjelder det meste av det som selges på Kortreist: grønnsaker,
					frukt, kjøtt, meieri, ferskt bakverk og lignende — uavhengig av om du
					får varen levert eller henter den selv.
				</p>
				<p>
					<strong>Varer med lang holdbarhet</strong> (for eksempel honning, mel,
					hermetikk) har vanlig angrerett: 14 dager fra du mottok varen, uten
					begrunnelse. Angreskjema følger ordrebekreftelsen. Returkostnaden
					bærer du selv.
				</p>
				<p>
					<strong>Hver vare er merket før du kjøper:</strong> står det «Ingen
					angrerett — ferskvare» på varen, er kjøpet endelig når du bekrefter
					bestillingen. Det er fordi produsenten plukker og pakker varen
					spesielt for din bestilling.
				</p>
				<p>
					Angrerett og reklamasjon er to forskjellige ting: at en ferskvare ikke
					kan angres, betyr aldri at du må godta feil eller dårligere vare enn
					avtalt (punkt 8).
				</p>
			</Seksjon>

			<Seksjon tittel="6. Bestillingen din er din — også når en assistent bestiller">
				<p>
					Bestillinger fra din konto er bindende for deg. Det gjelder også når
					bestillingen legges inn av programvare du bruker — for eksempel en
					digital handleassistent. Du er ansvarlig for verktøyene du setter til
					å handle for deg, og for å kontrollere bestillingen før den bekreftes.
				</p>
				<p>
					For uvanlig store mengder ber vi deg bekrefte særskilt før kjøpet
					gjennomføres («Du bestiller 50 kg gulrot — bekreft»). Denne
					bekreftelsen lagres som en del av avtalen.
				</p>
				<p>
					Dette punktet begrenser aldri rettighetene dine ved feil fra vår eller
					selgers side — åpenbart uriktige priser, tekniske feil hos oss eller
					mangler ved varen håndteres etter punkt 8 og norsk lov.
				</p>
			</Seksjon>

			<Seksjon tittel="7. Kvalitetsklasser — du vet hva du kjøper">
				<p>
					Kortreist selger mye mat som ellers ville blitt kastet. Varer merket
					<strong> «Reddet»</strong> (kvalitetsklasse 2) har et opplyst avvik —
					for eksempel uvanlig fasong, kort holdbarhet eller overskuddsparti.
					Avviket står på varen før du legger den i kurven, og ved å bestille
					aksepterer du uttrykkelig akkurat dette avviket.
				</p>
				<p>
					Det du <strong>ikke</strong> må akseptere: at varen er dårligere enn
					det opplyste avviket. En «Reddet»-gulrot kan være skjev — men den skal
					være spisbar og ellers som beskrevet. Er den ikke det, er det en
					mangel (punkt 8).
				</p>
				<p>
					For alle matvarer finner du ingrediensliste, allergener,
					næringsinnhold og opprinnelse (der loven krever det) på varesiden før
					kjøp. Holdbarhetsdato står på varen når du mottar den. Opplysningene
					kommer fra produsenten, som er ansvarlig for at de stemmer; Kortreist
					er ansvarlig for å gjengi dem riktig.
				</p>
			</Seksjon>

			<Seksjon tittel="8. Reklamasjon — hvis noe er galt">
				<p>
					Er varen forsinket, feil eller mangelfull, gjelder
					forbrukerkjøpsloven.
				</p>
				<ul>
					<li>
						<strong>Meld fra til Kortreist</strong> (
						<a href="mailto:hei@kortreist.store">hei@kortreist.store</a>) — vi
						er kontaktpunkt for alle reklamasjoner og sørger for at kravet
						havner hos riktig selger. Det koster ingenting og svekker aldri
						rettighetene dine.
					</li>
					<li>
						Reklamer innen rimelig tid etter at du oppdaget feilen — du har
						alltid minst to måneder fra du oppdaget den. Ytterste frist er to år
						etter levering. For ferskvarer: si fra raskt, helst ved mottak — da
						er det lettest å dokumentere med foto.
					</li>
					<li>
						Du kan kreve retting, omlevering (ny vare), prisavslag, heving
						(pengene tilbake) eller erstatning etter lovens regler. Kravet
						retter seg mot selgeren av varen (punkt 2); for varer solgt av
						Kortreist svarer Kortreist fullt ut som selger.
					</li>
				</ul>
			</Seksjon>

			<Seksjon tittel="9. Priser og betaling">
				<p>
					Alle priser vises inkludert merverdiavgift (15 % på matvarer).
					Eventuelle leverings- eller tjenestegebyr (25 % mva) vises separat og
					er med i totalprisen før du bekrefter bestillingen. Uopplyste
					kostnader kan vi ikke kreve.
				</p>
				<p>
					Betaling skjer med Vipps. Vipps er selv ansvarlig for behandlingen av
					betalingsopplysningene dine; Kortreist lagrer aldri kortdata.
				</p>
				<p>
					<strong>I pilotperioden er betalingen simulert</strong> — det trekkes
					ikke ekte penger, og dette vises tydelig i kassen. Disse vilkårene
					gjelder fullt ut fra det øyeblikket ekte betaling skrus på.
				</p>
			</Seksjon>

			<Seksjon tittel="10. Frivillig øreavrunding">
				<p>
					I kassen kan du velge å runde opp beløpet. Differansen går uavkortet
					til [TODO-jurist: stiftelsens navn — utfylles], som bruker midlene til
					at flere får tilgang til god mat. Valget er alltid frivillig og aldri
					forhåndsutfylt, det vises som egen linje på kvitteringen, og beløpet
					er ikke inntekt for Kortreist. Velger du det ved en feil, tilbakefører
					vi beløpet — si fra til{" "}
					<a href="mailto:hei@kortreist.store">hei@kortreist.store</a>.
				</p>
			</Seksjon>

			<Seksjon tittel="11. Levering og henting">
				<p>
					Du velger levering eller henting på hentested i kassen. For henting
					gjelder: varen er levert når du har hentet den, og fra da går risikoen
					over på deg. Hentetid og -sted står i ordrebekreftelsen.
				</p>
				<p>
					Hvis du ikke henter en ferskvare innen hentevinduet, kan ikke
					produsenten holde den tilbake for deg — varen regnes som levert til
					avtalt tid, og du har ikke krav på refusjon. Produsenten kan donere
					varen videre. Får du ikke hentet, si fra før hentevinduet — da finner
					vi en løsning sammen med produsenten der det er mulig.
				</p>
				<p>Ved hjemlevering går risikoen over når varen er levert hos deg.</p>
			</Seksjon>

			<Seksjon tittel="12. Brukerkonto og anmeldelser">
				<p>
					Du er ansvarlig for å holde innloggingen din privat og for aktivitet
					på kontoen din (jf. punkt 6).
				</p>
				<p>
					Anmeldelser skal handle om varen og handleopplevelsen. Det er ikke
					tillatt å poste innhold som er ulovlig, sjikanerende, villedende eller
					som gjelder andre forhold enn kjøpet. Anmeldelser er offentlige, og
					«verifisert kjøper»-merket viser at kontoen har kjøpt varen (se
					personvernerklæringen). Vi kan fjerne innhold som bryter med reglene,
					og ved gjentatte eller grove brudd stenge kontoen. Du kan når som
					helst slette egne anmeldelser.
				</p>
			</Seksjon>

			<Seksjon tittel="13. Endringer, lovvalg og tvister">
				<p>
					Vi kan endre disse vilkårene; vesentlige endringer varsles på
					nettsiden og gjelder ikke kjøp som alt er gjennomført.
				</p>
				<p>
					Avtalen reguleres av norsk rett. Tvister kan bringes inn for
					Forbrukerrådet/Forbrukertilsynet for mekling, eller for de alminnelige
					domstolene. Som forbruker kan du alltid reise sak ved ditt eget
					hjemting.
				</p>
			</Seksjon>
		</TekstSide>
	);
}
