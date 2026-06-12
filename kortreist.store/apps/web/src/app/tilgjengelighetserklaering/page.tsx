// /tilgjengelighetserklaering — frivillig erklæring (LDL § 18 + IKT-forskriften gjelder; erklæringsplikt kun off. sektor).
// Tekst fra juridisk/leveranser/tilgjengelighetserklaering.md. Samsvarsstatus (punkt 3) fylt fra gjennomført
// tilgjengelighetstest WEB-T46 (12. juni 2026); auditrapport audit/wcag-rapport-2026-06-12.md.
// Kildebelegg: juridisk/KRAVREGISTER.md rad C1–C7 + KILDELOGG.md (hash-verifiserte speil-kilder + uutilsynet-/EAA-webkilder
// med URL og lesedato). Endres tekst her, oppdater leveransefilen.

import type { Metadata } from "next";
import { Seksjon, TekstSide } from "@/components/TekstSide";

export const metadata: Metadata = {
	title: "Tilgjengelighetserklæring",
	description:
		"Hvilke tilgjengelighetskrav som gjelder for kortreist.store, hva vi har forpliktet oss til utover kravene, og hvor du kan si fra.",
	alternates: {
		canonical: "https://kortreist.store/tilgjengelighetserklaering",
	},
};

export default function Tilgjengelighet() {
	return (
		<TekstSide
			tittel="Tilgjengelighetserklæring"
			ingress="Kortreist skal kunne brukes av alle. Her står hvilke krav som gjelder for oss, hva vi har forpliktet oss til utover kravene, hvordan det faktisk står til, og hvor du kan si fra."
			oppdatert="12. juni 2026"
		>
			<Seksjon tittel="1. Hvorfor vi publiserer denne erklæringen">
				<p>
					Som privat virksomhet rettet mot allmennheten har Kortreist plikt til
					universell utforming av nettstedet etter likestillings- og
					diskrimineringsloven § 18 og forskrift om universell utforming av
					IKT-løsninger. Private virksomheter er i dag ikke pålagt å publisere
					en tilgjengelighetserklæring — det kravet gjelder offentlig sektor. Vi
					publiserer denne frivillig, fordi tilgjengelighet er en del av det
					Kortreist skal være, og fordi du fortjener å vite hvordan det faktisk
					står til.
				</p>
			</Seksjon>

			<Seksjon tittel="2. Hvilke krav vi følger">
				<ul>
					<li>
						<strong>Lovkravet for private nettsteder</strong> er WCAG 2.0 nivå A
						og AA, med unntak for suksesskriteriene 1.2.3, 1.2.4 og 1.2.5 (35
						suksesskriterier).
					</li>
					<li>
						<strong>Vår egen standard er strengere:</strong> vi bygger mot WCAG
						2.1 nivå AA (kravene i EN 301 549). Dette er forankret i
						designgrunnlaget vårt og håndheves automatisk i utviklingen — hver
						endring i brukergrensesnittet kontrolleres maskinelt for blant annet
						kontrast, skriftstørrelse, bevegelse (prefers-reduced-motion),
						blinkende innhold og berøringsflater.
					</li>
				</ul>
			</Seksjon>

			<Seksjon tittel="3. Status">
				<p>
					<strong>
						Samsvarsstatus: kortreist.store er delvis i samsvar med WCAG 2.1 AA.
					</strong>{" "}
					Tilgjengelighetstest ble gjennomført 12. juni 2026 med automatisk
					kontroll (axe-core mot faktisk publiserte sider) supplert med manuelle
					sjekker av tastaturnavigasjon, synlig fokus, berøringsflater,
					bevegelse (prefers-reduced-motion) og blinkende innhold. Alle kritiske
					og alvorlige funn ble utbedret, med ett dokumentert unntak.
				</p>
				<p>Kjente avvik:</p>
				<ul>
					<li>
						<strong>Betalingsknappen «Hurtigkjøp med Vipps»</strong> har hvit
						tekst på Vipps&#39; merkevarefarge (oransje), som gir en
						tekstkontrast på 3,1:1 der kravet for normal tekst er 4,5:1 (WCAG
						1.4.3). Fargen og knappeutformingen er fastsatt av Vipps&#39; egen
						merkevarespesifikasjon for betalingsknappen, og vi kan ikke endre
						den uten å bryte betalingsleverandørens designkrav. Knappen
						identifiseres ikke ved farge alene — Vipps-ordmerket og
						«Hurtigkjøp»-teksten gir tekstlig identifikasjon — og samme kjøp kan
						fullføres via den ordinære «Legg i kurv»-flyten, som tilfredsstiller
						kravet. Vi tar dette opp som en merkevarekonflikt med Vipps og
						oppdaterer når en tilgjengelig knappvariant er tilgjengelig.
					</li>
				</ul>
				<p>
					Erklæringen oppdateres etter hver tilgjengelighetstest og minst én
					gang i året.
				</p>
			</Seksjon>

			<Seksjon tittel="4. Si fra — tilbakemelding og klage">
				<p>
					Møter du noe på kortreist.store som er vanskelig eller umulig å bruke?
				</p>
				<ul>
					<li>
						<strong>Si fra til oss:</strong>{" "}
						<a href="mailto:uu@kortreist.store">uu@kortreist.store</a>. Vi
						svarer normalt innen tre uker, og tilbakemeldingene brukes direkte i
						utbedringsarbeidet.
					</li>
					<li>
						<strong>Klage:</strong> du kan klage på manglende universell
						utforming til{" "}
						<a href="https://www.diskrimineringsnemnda.no">
							Diskrimineringsnemnda
						</a>
						, som fatter vedtak etter likestillings- og diskrimineringsloven.
						Tilsynet med IKT-kravene føres av{" "}
						<a href="https://www.uutilsynet.no">
							Tilsynet for universell utforming av IKT
						</a>
						, som kan gi pålegg om retting.
					</li>
				</ul>
			</Seksjon>

			<Seksjon tittel="5. Regelverket fremover (EAA)">
				<p>
					EUs tilgjengelighetsdirektiv (EAA, direktiv (EU) 2019/882) stiller
					krav til netthandel og gjelder i EU fra 28. juni 2025. Direktivet er
					foreløpig ikke tatt inn i EØS-avtalen eller norsk rett, så det finnes
					ingen norsk frist ennå. Kortreist bygger likevel allerede mot WCAG 2.1
					AA / EN 301 549 — standarden EAA-kravene ventes å bygge på — og følger
					med på norsk gjennomføring.
				</p>
			</Seksjon>
		</TekstSide>
	);
}
