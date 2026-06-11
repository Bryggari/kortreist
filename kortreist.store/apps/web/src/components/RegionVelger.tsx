// RegionVelger — by-/sted-spørring for region-onboarding (WEB-T26, funcspec
// §3.0). Ren HTML-form (POST → /velg-sted/velg → 303, PRG) — server-rendret,
// fungerer uten JavaScript (KatalogFilter-/login-mønsteret). Ingen tvang
// (design-kanon): brukeren kan navigere videre uten å velge; headeren viser
// «Velg sted»-oppfordringen til valget er gjort. By→felt-utledningen skjer i
// route-handleren via core (byTilFelt) — denne komponenten er kun flate.
// WCAG: label+input+button er native elementer (tastaturnavigerbare),
// targets ≥ 44px (min-h-11), feilmelding med role="alert" og konkret råd.
//
// WEB-T44 (samtykke, ekomloven § 3-15 — klassifisering i lib/region-cookie.ts):
// kr_region er samtykkepliktig. Infoteksten i skjemaet (hva som lagres,
// formål, hvem som leser, levetid, hvordan trekke) står FØR submit-knappen og
// er koblet til feltet med aria-describedby — den aktive, informerte
// innsendingen er samtykkehandlingen. Ingenting er forhåndsavkrysset.
// «Fjern stedsvalg» (egen form, fjern=1) trekker samtykket like lett.

import type { Nedslagsfelt } from "@kortreist/core/geo";
import { Knapp } from "@/components/Knapp";
import type { RegionValg } from "@/lib/region-cookie";

/** Minste felt-form flaten trenger for å vise tilgjengelige områder. */
export type FeltTilVisning = Pick<Nedslagsfelt, "id" | "navn" | "kommuner">;

const FELT =
	"min-h-11 w-full rounded-md border border-border-strong bg-surface px-4 text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-primary";

/** Ærlige feilmeldinger med konkret handlingsråd (PRG-feilkoder). */
function feilmelding(
	feilkode: string | undefined,
	forsoktBy: string | undefined,
	felter: readonly FeltTilVisning[],
): string | null {
	if (!feilkode) return null;
	if (feilkode === "ukjent") {
		const hvor = forsoktBy ? `«${forsoktBy}»` : "stedet du skrev";
		const alternativ =
			felter.length > 0
				? ` Prøv et postnummer, eller velg blant områdene under: ${felter
						.map((f) => f.navn)
						.join(", ")}.`
				: " Ingen områder er åpnet ennå.";
		return `Vi har ikke kommet til ${hvor} ennå.${alternativ}`;
	}
	if (feilkode === "validering") {
		return "Skriv inn en by, kommune eller et 4-sifret postnummer (1–80 tegn).";
	}
	return "Noe gikk galt. Prøv igjen om litt.";
}

export function RegionVelger({
	gjeldende,
	felter,
	feilkode,
	forsoktBy,
}: {
	/** Gjeldende valg fra cookien (server-lest), eller null. */
	gjeldende: RegionValg | null;
	/** Felt-rader lest fra `nedslagsfelt`-tabellen (aldri hardkodet). */
	felter: readonly FeltTilVisning[];
	/** PRG-feilkode fra ?feil= (ukjent | validering | teknisk). */
	feilkode?: string;
	/** Byen brukeren forsøkte (?by=) — forhåndsutfylles for retting. */
	forsoktBy?: string;
}) {
	const melding = feilmelding(feilkode, forsoktBy, felter);

	return (
		<section
			aria-label="Velg sted"
			className="rounded-lg border border-border bg-surface p-6"
		>
			{gjeldende && (
				<p className="mb-4 rounded-md bg-subtle px-4 py-3 text-sm text-ink">
					{`Din region: ${gjeldende.navn}`}
					<span className="block text-ink-2">
						Du kan bytte sted under — katalogen følger valget ditt.
					</span>
				</p>
			)}

			{melding && (
				<p
					role="alert"
					className="mb-4 rounded-md border border-error px-4 py-3 text-sm text-error"
				>
					{melding}
				</p>
			)}

			<form method="post" action="/velg-sted/velg">
				<label htmlFor="by" className="mb-1 block text-sm font-medium text-ink">
					By, kommune eller postnummer
				</label>
				<input
					id="by"
					name="by"
					type="text"
					required
					maxLength={80}
					defaultValue={forsoktBy ?? ""}
					placeholder="F.eks. Larvik eller 3280"
					aria-describedby="kapsel-samtykke"
					className={FELT}
				/>
				<p id="kapsel-samtykke" className="mt-3 text-sm text-ink-2">
					Når du lagrer et sted her, samtykker du til at valget (områdets navn
					og id) lagres i informasjonskapselen kr_region i nettleseren din i
					inntil ett år, slik at vi kan vise varer fra ditt nedslagsfelt.
					Kapselen leses bare av kortreist.store og brukes ikke til sporing.
					Trekk samtykket når som helst: «Fjern stedsvalg» her på siden sletter
					kapselen, eller slett den selv i nettleseren. Mer i{" "}
					<a href="/personvern" className="underline">
						personvernerklæringen
					</a>
					.
				</p>
				<Knapp type="submit" full className="mt-4">
					{gjeldende ? "Bytt sted" : "Velg sted"}
				</Knapp>
			</form>

			{gjeldende && (
				<form method="post" action="/velg-sted/velg" className="mt-3">
					<input type="hidden" name="fjern" value="1" />
					<Knapp type="submit" variant="secondary" full>
						Fjern stedsvalg
					</Knapp>
				</form>
			)}

			<div className="mt-6 border-t border-border pt-4 text-sm text-ink-2">
				{felter.length > 0 ? (
					<>
						<p className="font-medium text-ink">Vi er i gang her:</p>
						<ul className="mt-1 list-inside list-disc">
							{felter.map((felt) => (
								<li key={felt.id}>
									{felt.navn}
									{felt.kommuner.length > 0 && ` (${felt.kommuner.join(", ")})`}
								</li>
							))}
						</ul>
					</>
				) : (
					<p>
						Ingen områder er åpnet ennå — vi utvider sted for sted, sammen med
						lokale partnere.
					</p>
				)}
			</div>
		</section>
	);
}
