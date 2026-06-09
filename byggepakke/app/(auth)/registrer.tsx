import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { TekstFelt } from "../../components/ui/TekstFelt";
import { settMinRolle, signUpMedEpost } from "../../lib/auth";
import { theme } from "../../theme";

type Steg = "skjema" | "velg-rolle";

export default function RegistrerSkjerm() {
	const [steg, setSteg] = useState<Steg>("skjema");
	const [epost, setEpost] = useState("");
	const [passord, setPassord] = useState("");
	const [feil, setFeil] = useState<string | null>(null);
	const [laster, setLaster] = useState(false);

	async function håndterRegistrer() {
		setFeil(null);
		if (!epost.trim() || !passord) {
			setFeil("Fyll inn epost og passord.");
			return;
		}
		if (passord.length < 6) {
			setFeil("Passordet må være minst 6 tegn.");
			return;
		}
		setLaster(true);
		const res = await signUpMedEpost(epost.trim(), passord);
		setLaster(false);
		if (!res.ok) {
			setFeil(res.feil);
			return;
		}
		setSteg("velg-rolle");
	}

	async function håndterVelgRolle(rolle: "produsent" | "forbruker") {
		setFeil(null);
		setLaster(true);
		const res = await settMinRolle(rolle);
		setLaster(false);
		if (!res.ok) {
			setFeil(`Kunne ikke sette rolle: ${res.feil}`);
			return;
		}
		router.replace("/");
	}

	if (steg === "velg-rolle") {
		return (
			<SkjermSkall tilbakeTil="/login">
				<Text style={styles.tittel}>Velg rolle</Text>
				<Text style={styles.ingress}>
					Hva slags konto er dette? Du kan endre senere.
				</Text>

				{feil ? <Text style={styles.feil}>{feil}</Text> : null}

				<View style={styles.knapprad}>
					<Knapp
						tittel="Jeg er bonde"
						onPress={() => håndterVelgRolle("produsent")}
						disabled={laster}
						fullbredde
					/>
				</View>
				<View style={styles.knapprad}>
					<Knapp
						tittel="Jeg er kunde"
						variant="sekundaer"
						onPress={() => håndterVelgRolle("forbruker")}
						disabled={laster}
						fullbredde
					/>
				</View>
			</SkjermSkall>
		);
	}

	return (
		<SkjermSkall tilbakeTil="/login">
			<Text style={styles.tittel}>Registrer</Text>
			<Text style={styles.ingress}>Kom i gang på et halvt minutt.</Text>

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
				autoComplete="password-new"
				textContentType="newPassword"
			/>

			{feil ? <Text style={styles.feil}>{feil}</Text> : null}

			<View style={styles.knapprad}>
				<Knapp
					tittel={laster ? "Oppretter..." : "Registrer"}
					onPress={håndterRegistrer}
					disabled={laster}
					fullbredde
				/>
			</View>
			<View style={styles.knapprad}>
				<Knapp
					tittel="Har du konto? Logg inn"
					variant="sekundaer"
					onPress={() => router.replace("/login")}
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
		marginBottom: 24,
	},
	feil: {
		marginTop: 8,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	knapprad: {
		marginTop: 12,
	},
});
