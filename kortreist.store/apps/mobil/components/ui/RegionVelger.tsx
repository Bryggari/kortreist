// RegionVelger (native) — MOB-T06: by-/sted-spørring for region-onboarding,
// paritet med webs RegionVelger (WEB-T26, funcspec §3.0). Ingen tvang
// (design-kanon): brukeren kan navigere videre uten å velge. by→felt-
// utledningen og persistensen skjer i skjermen via ./region (core byTilFelt
// over `nedslagsfelt`-rader fra basen) — denne komponenten er kun flate.
// Samme ærlige feilkoder som webs PRG-handler (ukjent | validering |
// teknisk) med konkret handlingsråd. Infotekst forklarer lagringen FØR
// innsending: valget lagres på kontoen (bruker.samtykker, RLS) og følger
// brukeren på tvers av app og nettbutikk — mobil-ekvivalenten av webs
// cookie-samtykke vurderes separat (SCOPE-LÅS: ikke T44 her).
// WCAG: TekstFelt+Knapp er ≥44px-targets, feilmelding med
// accessibilityRole="alert" og konkret råd.

import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { theme } from "../../theme";
import { Knapp } from "./Knapp";
import type { RegionValg } from "./region";
import { TekstFelt } from "./TekstFelt";

/** Minste felt-form flaten trenger — samme som webs FeltTilVisning. */
export type FeltTilVisning = {
	id: string;
	navn: string;
	kommuner: string[];
};

export type RegionFeilkode = "ukjent" | "validering" | "teknisk";

/** Ærlige feilmeldinger med konkret handlingsråd — samme tekster som web. */
function feilmelding(
	feilkode: RegionFeilkode | null,
	forsoktBy: string,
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

type Props = {
	/** Gjeldende valg (basen/lokalt via lesRegionValg), eller null. */
	gjeldende: RegionValg | null;
	/** Felt-rader lest fra `nedslagsfelt`-tabellen (aldri hardkodet). */
	felter: readonly FeltTilVisning[];
	/** Feilkode fra forrige forsøk (skjermen eier valg-kodeveien). */
	feilkode: RegionFeilkode | null;
	/** Pågående lagring — deaktiverer knappene. */
	lagrer: boolean;
	/** Send valgt by/postnr til skjermens valg-kodevei (velgRegionForBy). */
	onVelg: (by: string) => void;
	/** Fjern stedsvalget (fjernRegionValg) — like lett som å velge. */
	onFjern: () => void;
};

export function RegionVelger({
	gjeldende,
	felter,
	feilkode,
	lagrer,
	onVelg,
	onFjern,
}: Props) {
	const [by, setBy] = useState("");
	const melding = feilmelding(feilkode, by.trim(), felter);

	return (
		<View style={styles.kort} accessibilityLabel="Velg sted">
			{gjeldende ? (
				<View style={styles.gjeldende}>
					<Text style={styles.gjeldendeTekst}>
						{`Din region: ${gjeldende.navn}`}
					</Text>
					<Text style={styles.gjeldendeUnder}>
						Du kan bytte sted under — katalogen følger valget ditt.
					</Text>
				</View>
			) : null}

			{melding ? (
				<Text accessibilityRole="alert" style={styles.feil}>
					{melding}
				</Text>
			) : null}

			<TekstFelt
				etikett="By, kommune eller postnummer"
				placeholder="F.eks. Larvik eller 3280"
				value={by}
				onChangeText={setBy}
				autoCapitalize="words"
				autoCorrect={false}
				maxLength={80}
			/>
			<Text style={styles.info}>
				Når du lagrer et sted her, knyttes valget (områdets navn og id) til
				Kortreist-kontoen din, slik at vi kan vise varer fra ditt nedslagsfelt —
				i appen og i nettbutikken. Valget brukes ikke til sporing, og du kan
				fjerne det når som helst med «Fjern stedsvalg» her på siden.
			</Text>
			<Knapp
				tittel={gjeldende ? "Bytt sted" : "Velg sted"}
				onPress={() => onVelg(by)}
				disabled={lagrer}
				fullbredde
			/>

			{gjeldende ? (
				<View style={styles.fjernRad}>
					<Knapp
						tittel="Fjern stedsvalg"
						variant="sekundaer"
						onPress={onFjern}
						disabled={lagrer}
						fullbredde
					/>
				</View>
			) : null}

			<View style={styles.feltListe}>
				{felter.length > 0 ? (
					<>
						<Text style={styles.feltTittel}>Vi er i gang her:</Text>
						{felter.map((felt) => (
							<Text key={felt.id} style={styles.feltRad}>
								{`• ${felt.navn}${
									felt.kommuner.length > 0
										? ` (${felt.kommuner.join(", ")})`
										: ""
								}`}
							</Text>
						))}
					</>
				) : (
					<Text style={styles.feltRad}>
						Ingen områder er åpnet ennå — vi utvider sted for sted, sammen med
						lokale partnere.
					</Text>
				)}
			</View>
		</View>
	);
}

const styles = StyleSheet.create({
	kort: {
		borderRadius: theme.radius.lg,
		borderWidth: 1,
		borderColor: theme.color.border,
		backgroundColor: theme.color.surface,
		padding: 16,
	},
	gjeldende: {
		borderRadius: theme.radius.md,
		backgroundColor: theme.color.subtle,
		paddingHorizontal: 16,
		paddingVertical: 12,
		marginBottom: 16,
	},
	gjeldendeTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	gjeldendeUnder: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginTop: 2,
	},
	feil: {
		borderRadius: theme.radius.md,
		borderWidth: 1,
		borderColor: theme.color.error,
		color: theme.color.error,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		paddingHorizontal: 16,
		paddingVertical: 12,
		marginBottom: 16,
	},
	info: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		lineHeight: theme.font.size.small * theme.font.lineHeight.normal,
		marginBottom: 16,
	},
	fjernRad: {
		marginTop: 12,
	},
	feltListe: {
		borderTopWidth: 1,
		borderTopColor: theme.color.border,
		marginTop: 16,
		paddingTop: 12,
	},
	feltTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	feltRad: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginTop: 2,
	},
});
