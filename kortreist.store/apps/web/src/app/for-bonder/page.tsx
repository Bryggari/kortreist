// /for-bonder — verdiløfte tilbudssiden (gratis, sparer tid, compliance gratis, §9).
// CTA «Bli produsent». Organization JSON-LD.

import type { Metadata } from "next";
import { JsonLd } from "@/components/JsonLd";
import { KnappLenke } from "@/components/Knapp";
import { organizationJsonLd } from "@/lib/jsonld";

export const metadata: Metadata = {
	title: "For bønder og fiskere",
	description:
		"Legg ut overskudd og restparti på minutter. Gratis å være med, ingen forhåndsavgift, compliance og oppgjør samlet ett sted.",
	alternates: { canonical: "https://kortreist.store/for-bonder" },
};

const fordeler = [
	{
		tittel: "Ingen forhåndsavgift",
		tekst:
			"Du betaler aldri for å være med. Vi tar en andel kun når du selger.",
	},
	{
		tittel: "Pakk → signer på minutter",
		tekst:
			"Registrer parti, pakk i kjøl-sone og signer. Sporing, merking, HACCP-logg og bilag-mal lages automatisk i samme grep.",
	},
	{
		tittel: "Compliance på kjøpet",
		tekst:
			"Lovpålagt merking per kategori håndheves ved opprettelse. Orgnr-oppslag fyller firmadata, og du bekrefter selv Mattilsynet-registrering og kategorier.",
	},
	{
		tittel: "Oppgjør samlet",
		tekst:
			"Salgsbilag og oppgjør per selger-av-rekord, eksporterbart til Visma, Tripletex og Fiken. Du beholder ditt eget regnskap.",
	},
	{
		tittel: "Restparti uten svinn",
		tekst:
			"Legg ut klasse 2 og ukurant raskt. Vi matcher overskuddet ditt med kjøpere som vil ha det.",
	},
	{
		tittel: "Din historie, synlig",
		tekst:
			"Egen produsentprofil med kart, historie og proveny — kjøpere ser hvem de handler av.",
	},
];

export default function ForBonder() {
	return (
		<div>
			<JsonLd data={organizationJsonLd()} />
			<section className="border-b border-border bg-primary text-on-primary">
				<div className="kr-container py-16">
					<h1 className="serif text-4xl md:text-5xl">
						Mer til deg. Mindre styr.
					</h1>
					<p className="mt-4 max-w-2xl text-lg text-on-primary/85">
						Kortreist er bygget for bønder og fiskere som vil selge direkte —
						uten mellomledd som spiser marginen og uten et nytt papirvelde.
					</p>
					<div className="mt-8">
						<KnappLenke href="/portal/onboarding" variant="accent">
							Bli produsent
						</KnappLenke>
					</div>
				</div>
			</section>

			<section className="kr-container py-14">
				<div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
					{fordeler.map((f) => (
						<div
							key={f.tittel}
							className="rounded-lg border border-border bg-surface p-6"
						>
							<h2 className="serif text-lg text-ink">{f.tittel}</h2>
							<p className="mt-2 text-sm text-ink-2">{f.tekst}</p>
						</div>
					))}
				</div>

				<div className="mt-12 flex flex-col items-start gap-4 rounded-lg border border-border bg-subtle/50 p-8 md:flex-row md:items-center md:justify-between">
					<div>
						<h2 className="serif text-2xl text-ink">Klar til å legge ut?</h2>
						<p className="mt-2 text-ink-2">
							Onboarding tar noen minutter. Orgnr fyller resten automatisk.
						</p>
					</div>
					<KnappLenke href="/portal">Logg inn i bondeportalen</KnappLenke>
				</div>
			</section>
		</div>
	);
}
