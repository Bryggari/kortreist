import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { TekstFelt } from "../../components/ui/TekstFelt";
import { hentSesjon, loggInn, lyttPåAuth } from "../../lib/auth";
import { hentOgNullstillHandoffMaal } from "../../lib/linking";
import { theme } from "../../theme";

/** MOB-T11 (§P5): etter innlogging returneres brukeren til handoff-målet
 *  (f.eks. /kurv fra en agent-lenke) — basen eier tilstanden, så skjermen
 *  der leser samme delte kurv under RLS. Uten mål: hjem som før. */
function tilbakeEtterInnlogging() {
	router.replace(
		(hentOgNullstillHandoffMaal() ?? "/") as Parameters<
			typeof router.replace
		>[0],
	);
}

export default function LoginSkjerm() {
	const [epost, setEpost] = useState("");
	const [passord, setPassord] = useState("");
	const [feil, setFeil] = useState<string | null>(null);
	const [laster, setLaster] = useState(false);

	useEffect(() => {
		let aktiv = true;
		(async () => {
			const sesjon = await hentSesjon();
			if (aktiv && sesjon.ok && sesjon.sesjon) {
				tilbakeEtterInnlogging();
			}
		})();
		const sub = lyttPåAuth((sesjon) => {
			if (sesjon) {
				tilbakeEtterInnlogging();
			}
		});
		return () => {
			aktiv = false;
			sub.unsubscribe();
		};
	}, []);

	async function håndterLogin() {
		setFeil(null);
		if (!epost.trim() || !passord) {
			setFeil("Fyll inn epost og passord.");
			return;
		}
		setLaster(true);
		const res = await loggInn(epost.trim(), passord);
		setLaster(false);
		if (!res.ok) {
			setFeil(res.feil);
			return;
		}
		tilbakeEtterInnlogging();
	}

	return (
		<SkjermSkall visHeader={false}>
			<Text style={styles.tittel}>Logg inn</Text>
			<Text style={styles.ingress}>Velkommen tilbake.</Text>

			<TekstFelt
				etikett="Epost"
				value={epost}
				onChangeText={setEpost}
				placeholder="navn@eksempel.no"
				autoCapitalize="none"
				keyboardType="email-address"
				autoComplete="email"
				textContentType="emailAddress"
			/>

			<TekstFelt
				etikett="Passord"
				value={passord}
				onChangeText={setPassord}
				placeholder="Minst 6 tegn"
				secureTextEntry
				autoCapitalize="none"
				autoComplete="password"
				textContentType="password"
			/>

			{feil ? <Text style={styles.feil}>{feil}</Text> : null}

			<View style={styles.knapprad}>
				<Knapp
					tittel={laster ? "Logger inn..." : "Logg inn"}
					onPress={håndterLogin}
					disabled={laster}
					fullbredde
				/>
			</View>

			<View style={styles.lenkerad}>
				<Knapp
					tittel="Ny bruker? Registrer deg"
					variant="sekundaer"
					onPress={() => router.replace("/registrer")}
					fullbredde
				/>
			</View>
		</SkjermSkall>
	);
}

const styles = StyleSheet.create({
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.display,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	ingress: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
		marginBottom: 32,
	},
	feil: {
		marginTop: 8,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	knapprad: {
		marginTop: 16,
	},
	lenkerad: {
		marginTop: 12,
	},
});
