// HjerteToggle (native) — MOB-T12: lagre/fjerne favoritt-produkt/-produsent,
// paritet med web HjerteToggle (WEB-T22). Optimistisk UI (design-kanon §1/§3:
// respons < 400 ms — hjertet skifter UMIDDELBART ved trykk, og reverteres kun
// hvis DB-skrivingen feiler). Skrivingen går via core-transporten
// settFavorittStatus (favoritt-tabellen 0027 under RLS, bruker_id fra
// kolonne-default — klienten sender den aldri; 23505 = toggle-idempotens).
// FEIL ER ALDRI STILLE: lagrefeil reverterer optimistisk tilstand OG viser
// synlig feilmelding med handlingsråd («Prøv igjen») ved knappen.
// Del 8/WCAG: ≥44 px target (theme.touchTargetMin), accessibilityRole +
// accessibilityState.selected + tekstlig etikett — tilstanden bæres av FORM
// (fylt ♥ vs. kontur ♡) og etikett, aldri farge alene. Trykkrespons:
// Animated-skala via varighet() — reduced-motion-håndtert (skalar 0 → 0 ms).

import {
	type FavorittType,
	settFavorittStatus,
} from "@kortreist/core/favoritt";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useReducedMotion, varighet } from "../../lib/motion";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

type Props = {
	type: FavorittType;
	malId: string;
	navn: string;
	/** Starttilstand fra call-site (skjermen har alt lest favoritt-settet). */
	aktivStart: boolean;
	/** Varsles ETTER vellykket DB-skriv (skjermen kan re-lese/oppdatere). */
	onEndret?: (aktiv: boolean) => void;
};

export function HjerteToggle({
	type,
	malId,
	navn,
	aktivStart,
	onEndret,
}: Props) {
	const [aktiv, setAktiv] = useState(aktivStart);
	const [feil, setFeil] = useState<string | null>(null);
	const travel = useRef(false);
	const feilTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const reduced = useReducedMotion();
	const skala = useRef(new Animated.Value(1)).current;

	useEffect(() => {
		return () => {
			if (feilTimer.current !== null) clearTimeout(feilTimer.current);
		};
	}, []);

	function visFeil(melding: string) {
		setFeil(melding);
		if (feilTimer.current !== null) clearTimeout(feilTimer.current);
		feilTimer.current = setTimeout(() => setFeil(null), 8000);
	}

	function tilSkala(v: number) {
		Animated.timing(skala, {
			toValue: v,
			duration: varighet(theme.motion.duration.fast, reduced),
			useNativeDriver: true,
		}).start();
	}

	async function trykk() {
		if (travel.current) return;
		travel.current = true;
		setFeil(null);
		const ny = !aktiv;
		setAktiv(ny); // optimistisk — umiddelbar respons
		try {
			await settFavorittStatus(supabase, type, malId, ny);
			onEndret?.(ny);
		} catch {
			setAktiv(!ny); // revert ved feil (ærlig tilstand) — aldri stille:
			visFeil(
				ny
					? "Favoritten ble ikke lagret. Prøv igjen."
					: "Favoritten ble ikke fjernet. Prøv igjen.",
			);
		} finally {
			travel.current = false;
		}
	}

	const etikett = aktiv
		? `Fjern ${navn} fra favoritter`
		: `Lagre ${navn} som favoritt`;

	return (
		<View style={styles.holder}>
			<Animated.View style={{ transform: [{ scale: skala }] }}>
				<Pressable
					onPress={trykk}
					onPressIn={() => tilSkala(0.94)}
					onPressOut={() => tilSkala(1)}
					accessibilityRole="button"
					accessibilityLabel={etikett}
					accessibilityState={{ selected: aktiv }}
					style={({ pressed }) => [
						styles.knapp,
						pressed ? { backgroundColor: theme.color.subtle } : null,
					]}
				>
					<Text
						style={[
							styles.hjerte,
							{
								color: aktiv ? theme.color.accent : theme.color.textSecondary,
							},
						]}
					>
						{aktiv ? "♥" : "♡"}
					</Text>
				</Pressable>
			</Animated.View>
			{feil ? (
				<Text accessibilityRole="alert" style={styles.feil}>
					{feil}
				</Text>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	holder: {
		alignItems: "flex-end",
	},
	knapp: {
		minHeight: theme.touchTargetMin,
		minWidth: theme.touchTargetMin,
		alignItems: "center",
		justifyContent: "center",
		borderRadius: theme.radius.pill,
		borderWidth: 1,
		borderColor: theme.color.border,
		backgroundColor: theme.color.surface,
	},
	hjerte: {
		fontSize: theme.font.size.h2,
		lineHeight: theme.font.size.h2 * theme.font.lineHeight.tight,
	},
	feil: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
		marginTop: 4,
		maxWidth: 180,
		textAlign: "right",
	},
});
