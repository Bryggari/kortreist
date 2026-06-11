// /baerekraft — svinn reddet / CO2 spart (impact, design-kanon §1). Aggregert fra
// sporingsdata. Full impact-motor er Fase 2; her vises MVP-tall fra datasettet.

// T29: skallet @/lib/data er pensjonert (kanon §18.5). KUN import-stien er
// endret her — /baerekraft bygges om til DB-lesing av B-sporet.
import { sporinger } from "@kortreist/core/web/data";
import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { organizationJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
	title: "Bærekraft og impact",
	description:
		"Hvor mye matsvinn redder vi, og hvor mye CO₂ sparer kortreist henting? Vi viser tallene åpent.",
	alternates: { canonical: "https://kortreist.store/baerekraft" },
};

export default function Baerekraft() {
	const alle = Object.values(sporinger);
	const co2 = alle.reduce((s, x) => s + x.co2_spart_kg, 0);
	const svinn = alle.reduce((s, x) => s + x.svinn_reddet_kg, 0);

	const tall = [
		{ verdi: `${svinn} kg`, etikett: "Matsvinn reddet (sporede partier)" },
		{ verdi: `${co2.toFixed(1)} kg`, etikett: "CO₂ spart vs. lang transport" },
		{ verdi: "opptil 88 %", etikett: "Andel av prisen til bonden" },
	];

	return (
		<div>
			<JsonLd data={organizationJsonLd()} />
			<section className="border-b border-border bg-gradient-to-b from-subtle/60 to-canvas">
				<div className="kr-container py-16">
					<h1 className="serif text-4xl text-ink md:text-5xl">
						Impact, åpent regnskap
					</h1>
					<p className="mt-4 max-w-2xl text-lg text-ink-2">
						Bærekraft er ikke en påstand hos oss — det er et tall vi kan vise.
						Hver sporet vare bærer sitt eget klima- og svinnregnskap.
					</p>
				</div>
			</section>

			<section className="kr-container py-14">
				<dl className="grid gap-6 sm:grid-cols-3">
					{tall.map((t) => (
						<div
							key={t.etikett}
							className="rounded-lg border border-border bg-surface p-8 text-center"
						>
							<dd className="serif text-4xl text-primary">{t.verdi}</dd>
							<dt className="mt-2 text-sm text-ink-2">{t.etikett}</dt>
						</div>
					))}
				</dl>
				<p className="mt-8 max-w-prose text-sm text-ink-3">
					Tallene over er aggregert fra partier med komplett sporingskjede i
					denne demoen. Den fulle impact-motoren — med CSRD-felter for B2B — er
					under utvikling.
				</p>
			</section>
		</div>
	);
}
