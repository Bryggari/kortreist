// /velg-sted — dedikert by-onboarding-side (WEB-T26, funcspec §3.0:
// geografi-først). Spør om by/sted ved første besøk og ved bytte (badge i
// header lenker hit). Server-rendret: gjeldende valg leses fra cookien
// server-side, tilgjengelige felt leses fra `nedslagsfelt`-tabellen (RLS:
// offentlig select, 0016) — alt fungerer uten JavaScript. Ingen tvang
// (design-kanon): siden blokkerer ingenting, den forklarer og spør.
// Valgt sted → ?ok=1 (PRG) viser bekreftelse + vei videre til butikken.

import { lagWebServerKlient } from "@kortreist/core/web/db";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { KnappLenke } from "@/components/Knapp";
import { RegionVelger } from "@/components/RegionVelger";
import { lesRegionValg } from "@/lib/region-cookie";

export const metadata: Metadata = {
	title: "Velg sted — se varer fra ditt nedslagsfelt",
	description:
		"Velg by, kommune eller postnummer for å se kortreist mat fra produsenter i ditt eget nedslagsfelt.",
	alternates: { canonical: "https://kortreist.store/velg-sted" },
};

export default async function VelgStedSide({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const sp = await searchParams;
	const feilkode = typeof sp.feil === "string" ? sp.feil : undefined;
	const forsoktBy = typeof sp.by === "string" ? sp.by : undefined;
	const nettoppValgt = sp.ok === "1";
	const nettoppFjernet = sp.fjernet === "1";

	const gjeldende = lesRegionValg(await cookies());

	// Felt-rader fra DB (aldri hardkodet liste — byggespec §10-invariant).
	// Feiler lesingen vises ærlig tom-tilstand; selve valget valideres uansett
	// på nytt i route-handleren.
	const { data } = await lagWebServerKlient()
		.from("nedslagsfelt")
		.select("id, navn, kommuner")
		.order("navn");
	const felter = data ?? [];

	return (
		<div className="kr-container py-10">
			<div className="mx-auto max-w-md">
				<h1 className="serif text-3xl text-ink">Velg sted</h1>
				<p className="mt-2 text-ink-2">
					Kortreist viser bare mat fra ditt eget nedslagsfelt — produsenter i
					nærheten av deg. Fortell oss hvor du er, så avgrenser vi katalogen.
					Valget lagres i en informasjonskapsel og kan byttes når som helst fra
					merket i toppen av siden.
				</p>

				{nettoppValgt && gjeldende && (
					<p
						role="status"
						className="mt-6 rounded-md border border-border bg-subtle px-4 py-3 text-sm text-ink"
					>
						{`Sted lagret. Din region: ${gjeldende.navn}.`}
					</p>
				)}

				{nettoppFjernet && !gjeldende && (
					<p
						role="status"
						className="mt-6 rounded-md border border-border bg-subtle px-4 py-3 text-sm text-ink"
					>
						Stedsvalget er fjernet og informasjonskapselen slettet. Vi setter
						ingen ny før du selv velger sted igjen.
					</p>
				)}

				<div className="mt-6">
					<RegionVelger
						gjeldende={gjeldende}
						felter={felter}
						feilkode={feilkode}
						forsoktBy={forsoktBy}
					/>
				</div>

				{gjeldende && (
					<div className="mt-6">
						<KnappLenke href="/butikk" variant="secondary" full>
							Til butikken
						</KnappLenke>
					</div>
				)}
			</div>
		</div>
	);
}
