// app/velg-sted/index.tsx — MOB-T06: region-velger-skjerm, paritet med webs
// /velg-sted (WEB-T26, funcspec §3.0: geografi-først). Bruker velger by/
// kommune/postnummer → nedslagsfelt via core byTilFelt over rader LEST fra
// `nedslagsfelt`-tabellen (offentlig select-RLS, 0016) — hele valg-kodeveien
// bor i components/ui/region.ts (velgRegionForBy): validering, felt-treff og
// persistens i basen (bruker.samtykker.kr_region, RLS bruker_update_self)
// + lokal AsyncStorage-fallback, så valget følger kontoen på tvers av
// kanaler. Ingen tvang (design-kanon): skjermen blokkerer ingenting, den
// forklarer og spør. Tilgjengelige felt vises fra basen (aldri hardkodet
// liste — byggespec §10-invariant).

import type { Nedslagsfelt } from "@kortreist/core/geo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import {
	type RegionFeilkode,
	RegionVelger,
} from "../../components/ui/RegionVelger";
import {
	fjernRegionValg,
	hentFelter,
	lesRegionValg,
	type RegionValg,
	velgRegionForBy,
} from "../../components/ui/region";
import { Skjelett } from "../../components/ui/Skjelett";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

type Status = null | "valgt" | "fjernet";

export default function VelgStedSkjerm() {
	const [gjeldende, setGjeldende] = useState<RegionValg | null>(null);
	const [felter, setFelter] = useState<Nedslagsfelt[]>([]);
	const [feilkode, setFeilkode] = useState<RegionFeilkode | null>(null);
	const [status, setStatus] = useState<Status>(null);
	const [laster, setLaster] = useState(true);
	const [lagrer, setLagrer] = useState(false);

	const last = useCallback(async () => {
		setLaster(true);
		// Feiler felt-lesingen vises ærlig tom-tilstand (samme som web);
		// selve valget valideres uansett på nytt i velgRegionForBy.
		try {
			setFelter(await hentFelter(supabase));
		} catch {
			setFelter([]);
		}
		setGjeldende(await lesRegionValg(supabase, AsyncStorage));
		setLaster(false);
	}, []);

	useEffect(() => {
		void last();
	}, [last]);

	async function velg(by: string) {
		setLagrer(true);
		setStatus(null);
		const resultat = await velgRegionForBy(supabase, AsyncStorage, by);
		if (resultat.ok) {
			setFeilkode(null);
			setGjeldende(resultat.valg);
			setStatus("valgt");
		} else {
			setFeilkode(resultat.feil);
		}
		setLagrer(false);
	}

	async function fjern() {
		setLagrer(true);
		setStatus(null);
		const resultat = await fjernRegionValg(supabase, AsyncStorage);
		if (resultat.ok) {
			setFeilkode(null);
			setGjeldende(null);
			setStatus("fjernet");
		} else {
			setFeilkode("teknisk");
		}
		setLagrer(false);
	}

	return (
		<SkjermSkall tittel="Velg sted" tilbakeTil="/katalog">
			<Text style={styles.tittel}>Velg sted</Text>
			<Text style={styles.ingress}>
				Kortreist viser bare mat fra ditt eget nedslagsfelt — produsenter i
				nærheten av deg. Fortell oss hvor du er, så avgrenser vi katalogen.
				Valget lagres på kontoen din og kan byttes når som helst fra
				region-merket i butikken.
			</Text>

			{status === "valgt" && gjeldende ? (
				<Text accessibilityRole="alert" style={styles.status}>
					{`Sted lagret. Din region: ${gjeldende.navn}.`}
				</Text>
			) : null}

			{status === "fjernet" && !gjeldende ? (
				<Text accessibilityRole="alert" style={styles.status}>
					Stedsvalget er fjernet fra kontoen og enheten. Vi setter ikke noe nytt
					før du selv velger sted igjen.
				</Text>
			) : null}

			{laster ? (
				<View style={styles.lasteblokk}>
					<Skjelett høyde={220} radius={theme.radius.lg} />
					<Skjelett bredde="60%" høyde={20} />
				</View>
			) : (
				<RegionVelger
					gjeldende={gjeldende}
					felter={felter}
					feilkode={feilkode}
					lagrer={lagrer}
					onVelg={(by) => void velg(by)}
					onFjern={() => void fjern()}
				/>
			)}

			{gjeldende ? (
				<View style={styles.videre}>
					<Knapp
						tittel="Til butikken"
						variant="sekundaer"
						onPress={() => router.push("/katalog")}
						fullbredde
					/>
				</View>
			) : null}
		</SkjermSkall>
	);
}

const styles = StyleSheet.create({
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.display,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	ingress: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
		lineHeight: theme.font.size.body * theme.font.lineHeight.normal,
		marginBottom: 16,
	},
	status: {
		borderRadius: theme.radius.md,
		borderWidth: 1,
		borderColor: theme.color.border,
		backgroundColor: theme.color.subtle,
		color: theme.color.textPrimary,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		paddingHorizontal: 16,
		paddingVertical: 12,
		marginBottom: 16,
	},
	lasteblokk: {
		marginTop: 8,
	},
	videre: {
		marginTop: 16,
	},
});
