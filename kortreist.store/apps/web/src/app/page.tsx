// Forside (/) — posisjon (matsvinn → ressurs), proveny-løfte, utvalgte partier,
// CTA til butikk. Organization JSON-LD (§3.1). SSR.

import Link from "next/link";
import { JsonLd } from "@/components/JsonLd";
import { KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import { PartiKort } from "@/components/PartiKort";
import { alleBerikedePartier, snittVurdering } from "@/lib/data";
import { kjopbarMengde } from "@/lib/domene";
import { organizationJsonLd } from "@/lib/jsonld";

export default function Forside() {
	const utvalgte = alleBerikedePartier()
		.filter((b) => kjopbarMengde(b.parti) > 0)
		.slice(0, 6);

	return (
		<>
			<JsonLd data={organizationJsonLd()} />

			{/* Hero */}
			<section className="border-b border-border bg-gradient-to-b from-subtle/70 to-canvas">
				<div className="kr-container grid gap-10 py-16 md:grid-cols-2 md:items-center md:py-24">
					<div className="kr-enter">
						<Merkelapp tone="proveny" className="mb-5">
							Overskuddsmat → ressurs
						</Merkelapp>
						<h1 className="serif text-4xl leading-[1.1] text-ink md:text-5xl">
							Kortreist mat, rett fra bonden — med synlig proveny.
						</h1>
						<p className="mt-5 max-w-prose text-lg text-ink-2">
							Vi kobler deg direkte til lokale bønder og fiskere. Mikset kurv på
							tvers av gårder, verifisert opphav, og en stor andel av prisen
							rett i bondens lomme. Matsvinn blir måltid.
						</p>
						<div className="mt-8 flex flex-wrap gap-3">
							<KnappLenke href="/butikk" variant="primary">
								Til butikken
							</KnappLenke>
							<KnappLenke href="/slik-fungerer-det" variant="secondary">
								Slik fungerer det
							</KnappLenke>
						</div>
						<dl className="mt-10 grid grid-cols-3 gap-4 border-t border-border pt-6">
							<div>
								<dt className="text-sm text-ink-3">Til bonden</dt>
								<dd className="serif text-2xl text-primary">opptil 88 %</dd>
							</div>
							<div>
								<dt className="text-sm text-ink-3">Produsenter</dt>
								<dd className="serif text-2xl text-primary">6 gårder</dd>
							</div>
							<div>
								<dt className="text-sm text-ink-3">Sporbart</dt>
								<dd className="serif text-2xl text-primary">krok→kjøkken</dd>
							</div>
						</dl>
					</div>

					<div className="grid grid-cols-2 gap-4">
						{utvalgte.slice(0, 2).map((b) => (
							<PartiKort
							key={b.parti.id}
							b={b}
							vurdering={snittVurdering(b.produkt.id)}
						/>
						))}
					</div>
				</div>
			</section>

			{/* Verdiløfte */}
			<section className="kr-container py-16">
				<div className="grid gap-8 md:grid-cols-3">
					{[
						{
							tittel: "Proveny du kan se",
							tekst:
								"Hvert produkt viser hvor stor andel som går til bonden. Ingen skjulte mellomledd — vi tar vekk gjettingen.",
						},
						{
							tittel: "Verifisert opphav",
							tekst:
								"Mattilsynet, Brønnøysund og Debio følger med i dataen. Du kan slå opp, ikke bare tro.",
						},
						{
							tittel: "Mikset kurv",
							tekst:
								"Handle fra flere bønder i samme kurv og hent på ett sted. Vi løser REKO-logistikken for deg.",
						},
					].map((kort) => (
						<div
							key={kort.tittel}
							className="rounded-lg border border-border bg-surface p-6 shadow-[var(--shadow-sm)]"
						>
							<h2 className="serif text-xl text-ink">{kort.tittel}</h2>
							<p className="mt-2 text-ink-2">{kort.tekst}</p>
						</div>
					))}
				</div>
			</section>

			{/* Utvalgte partier */}
			<section className="kr-container pb-16">
				<div className="mb-6 flex items-end justify-between">
					<h2 className="serif text-2xl text-ink">Ferskt akkurat nå</h2>
					<Link href="/butikk" className="text-sm font-medium text-primary">
						Se alt i butikken →
					</Link>
				</div>
				<div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
					{utvalgte.map((b) => (
						<PartiKort
							key={b.parti.id}
							b={b}
							vurdering={snittVurdering(b.produkt.id)}
						/>
					))}
				</div>
			</section>

			{/* For bønder CTA */}
			<section className="border-t border-border bg-primary text-on-primary">
				<div className="kr-container flex flex-col items-start gap-6 py-14 md:flex-row md:items-center md:justify-between">
					<div>
						<h2 className="serif text-3xl">Er du bonde eller fisker?</h2>
						<p className="mt-2 max-w-prose text-on-primary/85">
							Legg ut overskudd og restparti på minutter. Gratis å være med,
							compliance på kjøpet, oppgjør samlet ett sted.
						</p>
					</div>
					<KnappLenke href="/for-bonder" variant="accent">
						Bli produsent
					</KnappLenke>
				</div>
			</section>
		</>
	);
}
