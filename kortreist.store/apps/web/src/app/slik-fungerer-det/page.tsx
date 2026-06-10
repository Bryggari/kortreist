// /slik-fungerer-det — kjøper- og henteflyt forklart (§3.1). SSR.

import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { KnappLenke } from "@/components/Knapp";
import { organizationJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
	title: "Slik fungerer det",
	description:
		"Fra gård til deg i fire steg: oppdag, mikset kurv, betal med Vipps, hent kortreist. Bilen er plukkelageret, kjølen ligger i emballasjen.",
	alternates: { canonical: "https://kortreist.store/slik-fungerer-det" },
};

const steg = [
	{
		n: "1",
		tittel: "Oppdag",
		tekst:
			"Bla i katalogen og se hva lokale bønder og fiskere har akkurat nå — med kvalitetsklasse, proveny og verifisert opphav synlig på hvert kort.",
	},
	{
		n: "2",
		tittel: "Mikset kurv",
		tekst:
			"Legg varer fra flere produsenter i samme kurv. Vi samordner logistikken slik at du henter alt på ett REKO-punkt.",
	},
	{
		n: "3",
		tittel: "Betal med Vipps",
		tekst:
			"Kort vei til kassen — ingen tvungen konto. Totalpris inkl. mva vises før du betaler. Rund gjerne opp til matsvinn-stiftelsen.",
	},
	{
		n: "4",
		tittel: "Hent kortreist",
		tekst:
			"Bilen er plukkelageret og kjølen ligger i emballasjen. Du henter ferskt på avtalt punkt, og kan spore hele veien fra krok til kjøkken.",
	},
];

export default function SlikFungererDet() {
	return (
		<div>
			<JsonLd data={organizationJsonLd()} />
			<section className="border-b border-border bg-gradient-to-b from-subtle/60 to-canvas">
				<div className="kr-container py-16">
					<h1 className="serif text-4xl text-ink md:text-5xl">
						Slik fungerer Kortreist
					</h1>
					<p className="mt-4 max-w-prose text-lg text-ink-2">
						Vi er ikke enda en lokalmat-katalog. Vi er motoren som gjør
						overskuddsmat til måltid — med kort vei, lav friksjon og synlig
						proveny.
					</p>
				</div>
			</section>

			<section className="kr-container py-14">
				<ol className="grid gap-6 md:grid-cols-2">
					{steg.map((s) => (
						<li
							key={s.n}
							className="rounded-lg border border-border bg-surface p-6 shadow-[var(--shadow-sm)]"
						>
							<span className="serif grid h-12 w-12 place-items-center rounded-full bg-primary text-xl text-on-primary">
								{s.n}
							</span>
							<h2 className="serif mt-4 text-xl text-ink">{s.tittel}</h2>
							<p className="mt-2 text-ink-2">{s.tekst}</p>
						</li>
					))}
				</ol>

				<div className="mt-12 rounded-lg border border-border bg-subtle/50 p-8">
					<h2 className="serif text-2xl text-ink">Hvorfor henting?</h2>
					<p className="mt-3 max-w-prose text-ink-2">
						Henting på REKO-punkt holder kostnaden — og klimaavtrykket — nede,
						og lar en større andel av prisen gå rett til bonden. Trenger du
						hjemlevering, tilbyr vi det innenfor sonen mot et lite gebyr.
					</p>
					<div className="mt-6">
						<KnappLenke href="/butikk">Begynn å handle</KnappLenke>
					</div>
				</div>
			</section>
		</div>
	);
}
