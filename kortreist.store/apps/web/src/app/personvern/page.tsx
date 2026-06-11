// /personvern — lovpålagt (GDPR art. 13, §8). Tekst fra juridisk/leveranser/personvern.md.
// Kildebelegg: juridisk/KRAVREGISTER.md rad A1–A18 + KILDELOGG.md. Endres tekst her, oppdater leveransefilen.

import type { Metadata } from "next";
import { Seksjon, TekstSide } from "@/components/TekstSide";

export const metadata: Metadata = {
	title: "Personvernerklæring",
	description:
		"Hvordan Kortreist behandler personopplysninger: rettslig grunnlag, lagring i EU/EØS, dine rettigheter og kontaktinfo.",
	alternates: { canonical: "https://kortreist.store/personvern" },
};

export default function Personvern() {
	return (
		<TekstSide
			tittel="Personvernerklæring"
			ingress="Vi samler inn så lite som mulig om deg, og forteller deg her nøyaktig hva vi har, hvorfor vi har det, og hvor lenge vi beholder det. Alt lagres i EU."
			oppdatert="11. juni 2026"
		>
			<p>
				<strong>UTKAST — til juristgjennomgang.</strong> Punkter merket
				TODO-jurist fylles ut når selskapet er formelt registrert eller juristen
				har avklart dem.
			</p>

			<Seksjon tittel="1. Hvem er ansvarlig">
				<p>
					Kortreist [TODO-jurist: selskapsform], org.nr. [TODO-jurist: utfylles
					ved registrering], er behandlingsansvarlig for personopplysningene på
					kortreist.store. Kontakt:{" "}
					<a href="mailto:personvern@kortreist.store">
						personvern@kortreist.store
					</a>
					.
				</p>
				<p>
					Vi har ikke personvernombud. Loven krever ombud bare for offentlige
					organer og virksomheter som driver overvåking eller behandler
					sensitive opplysninger i stort omfang — det gjør ikke vi. Vurderingen
					er dokumentert internt.
				</p>
			</Seksjon>

			<Seksjon tittel="2. Hvem tjenesten er for">
				<p>
					Kortreist retter seg mot voksne. Du må være 18 år for å opprette konto
					og handle.
				</p>
			</Seksjon>

			<Seksjon tittel="3. Hva vi behandler, hvorfor og med hvilket grunnlag">
				<ul>
					<li>
						<strong>Konto:</strong> e-postadresse og passord — for innlogging og
						kontosikkerhet (avtale, GDPR art. 6 nr. 1 b).
					</li>
					<li>
						<strong>Kjøp:</strong> navn, kontaktinformasjon og leverings- eller
						henteadresse — for å levere bestillingen din (avtale).
					</li>
					<li>
						<strong>Ordre:</strong> ordrelinjer, beløp, betalingsstatus og
						hente-/leveringsvalg — for å gjennomføre handelen, vise
						ordrehistorikk og håndtere reklamasjon (avtale).
					</li>
					<li>
						<strong>Bokføring:</strong> ordre- og bilagsdata — lovpålagt
						(rettslig forpliktelse, bokføringsloven).
					</li>
					<li>
						<strong>Betaling:</strong> bekreftelse fra Vipps på at betalingen er
						gjennomført. Vi lagrer aldri kortdata (avtale).
					</li>
					<li>
						<strong>Valgt område:</strong> området du handler i lagres bare i
						din egen nettleser, ikke hos oss (berettiget interesse: vise
						produsenter nær deg).
					</li>
					<li>
						<strong>Anmeldelser:</strong> din bruker-ID, vurdering og tekst —
						for å vise anmeldelser til andre kunder (avtale, se punkt 6).
					</li>
					<li>
						<strong>Favoritter:</strong> produkter og produsenter du lagrer —
						for å vise dem til deg neste gang (avtale).
					</li>
					<li>
						<strong>Nyhetsbrev:</strong> e-post og tidspunkt for påmelding —
						bare hvis du melder deg på (samtykke, art. 6 nr. 1 a).
					</li>
					<li>
						<strong>Produsenter:</strong> org.nr., kontaktperson, telefon,
						e-post og registreringer — for å drive markedsplassen (avtale og
						rettslig forpliktelse).
					</li>
				</ul>
				<p>
					Opplysningene merket «avtale» er nødvendige for å handle hos oss —
					uten dem kan vi ikke levere. Nyhetsbrev er alltid frivillig. Der
					grunnlaget er berettiget interesse kan du protestere (punkt 8).
				</p>
			</Seksjon>

			<Seksjon tittel="4. Hvem vi deler med">
				<p>Vi selger aldri opplysningene dine. De deles bare med:</p>
				<ul>
					<li>
						<strong>Supabase</strong> (database og innlogging) — databehandler
						med avtale. Dataene lagres i EU [TODO-jurist: region bekreftes —
						Paris/Frankfurt]. Enkelte støttefunksjoner (f.eks. support og
						feilhåndtering) kan innebære tilgang fra land utenfor EØS; det er
						regulert med EU-kommisjonens standardkontrakter (SCC).
					</li>
					<li>
						<strong>Hosting-leverandør</strong> [TODO-jurist: utfylles når
						hosting er valgt — leverandør + databehandleravtale + EU-region, se
						beslutningslisten].
					</li>
					<li>
						<strong>Vipps MobilePay</strong> — når du betaler, sendes du til
						Vipps, som er selvstendig ansvarlig for betalingsopplysningene dine
						etter sin egen personvernerklæring (vipps.no). Vi mottar
						betalingsbekreftelse og kontaktopplysninger du velger å dele.
					</li>
					<li>
						<strong>Produsenten du handler av</strong> — får navnet ditt og
						nødvendige leveringsopplysninger for å plukke, pakke og levere.
					</li>
				</ul>
				<p>
					Frivillig øreavrunding (punkt 6) registreres som beløp på ordren;
					stiftelsen mottar ikke personopplysninger om deg.
				</p>
			</Seksjon>

			<Seksjon tittel="5. Hvor lenge vi lagrer">
				<ul>
					<li>
						Ordre, bilag og betalingsbekreftelser: 5 år etter regnskapsårets
						slutt (bokføringsloven § 13). Lagres atskilt og brukes ikke til
						andre formål.
					</li>
					<li>
						Kontoopplysninger: til du sletter kontoen, eller etter 3 år uten
						aktivitet (du varsles først).
					</li>
					<li>
						Anmeldelser: til du sletter dem eller kontoen din — da anonymiseres
						de (vurdering og tekst beholdes uten kobling til deg).
					</li>
					<li>
						Nyhetsbrev-samtykke: til du melder deg av; selve avmeldingen
						dokumenteres.
					</li>
					<li>
						Valgt område: i din nettleser i inntil 1 år — fjern det når som
						helst med «Fjern stedsvalg» på velg sted-siden, eller slett
						informasjonskapselen i nettleseren.
					</li>
				</ul>
				<p>
					Sletter du kontoen, slettes opplysningene også fra sikkerhetskopier
					innen rotasjonsperioden. Det vi har lovpålagt plikt til å beholde,
					beholdes ut lovens frist og slettes deretter.
				</p>
			</Seksjon>

			<Seksjon tittel="6. Anmeldelser, nyhetsbrev og øreavrunding">
				<p>
					<strong>Anmeldelser er offentlige.</strong> Vurderingen og teksten din
					vises åpent på kortreist.store, også for besøkende uten konto. Merket
					«verifisert kjøper» settes automatisk ved at vi sjekker om kontoen din
					faktisk har kjøpt varen — en anmeldelse bekrefter altså utad at du har
					handlet produktet. Ikke skriv personlige detaljer i anmeldelser.
				</p>
				<p>
					<strong>Nyhetsbrev</strong> sender vi bare med ditt samtykke
					(påmelding med bekreftelse i to trinn). Du kan melde deg av gratis i
					hvert nyhetsbrev. Vi sporer ikke åpning eller klikk.
				</p>
				<p>
					<strong>Øreavrunding til stiftelse</strong> er frivillig og krever et
					aktivt valg fra deg i kassen — aldri forhåndsvalgt. Beløpet går
					uavkortet til stiftelsen og er ikke inntekt for Kortreist.
				</p>
			</Seksjon>

			<Seksjon tittel="7. Informasjonskapsler og lokal lagring">
				<p>
					Vi setter <strong>ingen informasjonskapsler (cookies)</strong> når du
					bare besøker og leser på kortreist.store, og vi bruker ingen sporings-
					eller analyseverktøy. Én kapsel finnes — og den settes bare når du
					selv ber om det:
				</p>
				<ul>
					<li>
						<strong>kr_region</strong> — settes først når du aktivt lagrer et
						stedsvalg på <a href="/velg-sted">velg sted-siden</a>, etter at du
						har fått informasjon om lagringen i selve skjemaet. Kapselen
						inneholder området du valgte (navn og intern id), brukes utelukkende
						til å vise varer og produsenter fra ditt nedslagsfelt, leses bare av
						kortreist.store og deles ikke med noen. Levetid: inntil 1 år. Å
						lagre stedsvalget er ditt samtykke til denne kapselen (ekomloven §
						3-15 første ledd). Du trekker samtykket like enkelt som du ga det:
						knappen «Fjern stedsvalg» på samme side sletter kapselen med ett
						trykk — eller du sletter den selv i nettleseren.
					</li>
				</ul>
				<p>
					Logger du inn, settes i tillegg innloggingskapsler som er strengt
					nødvendige for å holde deg innlogget i tjenesten du selv har bedt om.
					De krever ikke samtykke (ekomloven § 3-15 andre ledd) og settes aldri
					før du logger inn.
				</p>
				<p>
					Nettleseren din lagrer handlekurven og ordrebekreftelsen din lokalt på
					din egen enhet (localStorage), slik at kurven ikke forsvinner mens du
					handler. Dette er strengt nødvendig for tjenesten du selv bruker og
					krever ikke samtykke (ekomloven § 3-15 andre ledd). Innholdet sendes
					ikke til oss før du bestiller, og du fjerner det ved å tømme
					nettleserdata.
				</p>
				<p>
					Tar vi i bruk kapsler eller verktøy som krever samtykke utover dette —
					for eksempel analyseverktøy — innfører vi egen samtykkeløsning først
					og oppdaterer denne erklæringen.
				</p>
			</Seksjon>

			<Seksjon tittel="8. Dine rettigheter">
				<ul>
					<li>Innsyn i opplysningene vi har om deg.</li>
					<li>Retting av uriktige opplysninger.</li>
					<li>Sletting («retten til å bli glemt») og begrensning.</li>
					<li>Protest mot behandling basert på berettiget interesse.</li>
					<li>Dataportabilitet — få dataene dine i maskinlesbart format.</li>
					<li>
						Trekke samtykke når som helst, uten at det påvirker det som alt er
						gjort.
					</li>
				</ul>
				<p>
					Skriv til{" "}
					<a href="mailto:personvern@kortreist.store">
						personvern@kortreist.store
					</a>
					. Vi svarer senest innen én måned, gratis. Du kan klage til{" "}
					<a href="https://www.datatilsynet.no">Datatilsynet</a> hvis du mener
					vi behandler opplysningene dine feil.
				</p>
			</Seksjon>

			<Seksjon tittel="9. Automatiserte avgjørelser">
				<p>
					Vi tar ingen automatiserte avgjørelser med rettsvirkning eller
					tilsvarende betydning for deg, og vi driver ikke profilering. Skulle
					det endre seg, gjør vi en full personvernvurdering først og oppdaterer
					denne erklæringen.
				</p>
			</Seksjon>

			<Seksjon tittel="10. Endringer">
				<p>
					Vesentlige endringer varsles på nettsiden og, hvis du har konto, på
					e-post. Datoen øverst viser siste versjon.
				</p>
			</Seksjon>
		</TekstSide>
	);
}
