// /om — selskap/konsept/verdikjede (§3.1). For REKO/investor/søknad. Organization JSON-LD.

import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { organizationJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
	title: "Om Kortreist",
	description:
		"Kortreist gjør overskuddsmat til ressurs. Vi er motparten til midtleddet: kort vei, synlig proveny, og en større andel til bonden.",
	alternates: { canonical: "https://kortreist.store/om" },
};

export default function Om() {
	return (
		<div>
			<JsonLd data={organizationJsonLd()} />
			<section className="border-b border-border bg-gradient-to-b from-subtle/60 to-canvas">
				<div className="kr-container py-16">
					<h1 className="serif text-4xl text-ink md:text-5xl">
						Vi gjør matsvinn til måltid
					</h1>
					<p className="mt-4 max-w-2xl text-lg text-ink-2">
						En tredjedel av maten som produseres, kastes. Samtidig sitter bonden
						igjen med en stadig mindre andel av kroken du betaler. Kortreist
						løser begge deler i samme grep.
					</p>
				</div>
			</section>

			<section className="kr-container grid gap-8 py-14 md:grid-cols-3">
				{[
					{
						tittel: "Proveny, ikke pris alene",
						tekst:
							"Vi viser hvor mye som går til bonden på hvert produkt. Verdi skapes i åpenhet — ikke ved å skjule mellomleddet.",
					},
					{
						tittel: "Overskudd som ressurs",
						tekst:
							"Klasse 2 og restparti er ikke avfall — det er god mat til riktig pris. Vi matcher overskudd med etterspørsel.",
					},
					{
						tittel: "Verifisert, ikke påstått",
						tekst:
							"Hver verifikasjon vises med ordning, referanse og dato, slik at du kan slå opp i offentlige registre selv. Maskiner og mennesker kan sjekke, ikke bare tro.",
					},
				].map((k) => (
					<div
						key={k.tittel}
						className="rounded-lg border border-border bg-surface p-6"
					>
						<h2 className="serif text-xl text-ink">{k.tittel}</h2>
						<p className="mt-2 text-ink-2">{k.tekst}</p>
					</div>
				))}
			</section>

			<section className="border-t border-border bg-subtle/50">
				<div className="kr-container max-w-3xl py-14">
					<h2 className="serif text-2xl text-ink">Verdikjeden, snudd</h2>
					<p className="mt-3 text-ink-2">
						I dagens kjede beveger maten seg gjennom mange ledd før den når deg
						— hvert ledd tar sitt, og ferskheten faller. Kortreist kobler deg
						direkte til produsenten, samordner henting lokalt, og lar sporingen
						følge varen hele veien. Resultatet er ferskere mat, lavere avtrykk
						og mer til bonden.
					</p>
					<p className="mt-3 text-ink-2">
						Vi fører ikke regnskap på vegne av bonden — bilag og MVA eksporteres
						til etablerte systemer (Visma, Tripletex, Fiken). Kortreist er en
						flate på toppen av bondens egen drift, ikke en ny administrativ
						byrde.
					</p>
				</div>
			</section>
		</div>
	);
}
