// app/anmeld/[parti_id].tsx — Skriv anmeldelse (MOB-T08).
// Web-paritet med anmeldelses-flaten (WEB-T31/T33): autentisert bruker som
// HAR kjøpt varen (betalt ordrelinje) kan poste rating + tekst. Tilgangen
// avgjøres av DB-funksjonen er_verifisert_kjoper og håndheves av RLS-policyen
// anmeldelse_insert_verifisert_kjoper — ikke-kjøper ser ingen skrive-flate.
// `verifisert_kjoper` settes ALDRI av klienten: BEFORE-triggeren
// trg_anmeldelse_verifisert_kjoper (0019) utleder den av betalt ordrelinje.
// All data-logikk bor i components/ui/anmeldelse.ts (ren modul, node-
// verifiserbar); skjermen er kun presentasjon (§P2 — appen er et vindu).

import type { BeriketParti } from "@kortreist/core/domene";
import { hentBeriketParti } from "@kortreist/core/katalog";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import {
	kanSkriveAnmeldelse,
	type SkriveTilgang,
	sendAnmeldelse,
} from "../../components/ui/anmeldelse";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { TekstFelt } from "../../components/ui/TekstFelt";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

const IKKE_FUNNET =
	"Fant ikke varen. Den kan ha blitt fjernet eller utsolgt. " +
	"Gå tilbake og åpne varen på nytt.";

export default function AnmeldSkjerm() {
	const params = useLocalSearchParams<{ parti_id: string }>();
	const partiId = String(params.parti_id ?? "");

	const [beriket, setBeriket] = useState<BeriketParti | null>(null);
	const [tilgang, setTilgang] = useState<SkriveTilgang | null>(null);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [rating, setRating] = useState(0);
	const [tekst, setTekst] = useState("");
	const [sender, setSender] = useState(false);
	const [sendFeil, setSendFeil] = useState<string | null>(null);
	const [sendt, setSendt] = useState(false);

	const last = useCallback(async () => {
		setLaster(true);
		setFeil(null);
		try {
			const b = await hentBeriketParti(supabase, partiId);
			if (!b) {
				setBeriket(null);
				setFeil(IKKE_FUNNET);
			} else {
				setBeriket(b);
				setTilgang(
					await kanSkriveAnmeldelse(supabase, {
						partiId: b.parti.id,
						produktId: b.produkt.id,
					}),
				);
			}
		} catch (e) {
			setBeriket(null);
			setFeil(
				`Kunne ikke laste varen: ${e instanceof Error ? e.message : String(e)}. Trykk Prøv igjen.`,
			);
		}
		setLaster(false);
	}, [partiId]);

	useEffect(() => {
		if (!partiId) {
			setLaster(false);
			setFeil("Mangler parti-ID i URL. Gå tilbake og åpne varen på nytt.");
			return;
		}
		void last();
	}, [partiId, last]);

	async function send() {
		if (!beriket) return;
		if (rating < 1) {
			setSendFeil("Velg en vurdering fra 1 til 5 stjerner.");
			return;
		}
		setSender(true);
		setSendFeil(null);
		// Samme skrive-vei som web: insert i anmeldelse-tabellen — RLS +
		// DB-trigger eier integriteten (verifisert_kjoper er aldri med herfra).
		const resultat = await sendAnmeldelse(supabase, {
			partiId: beriket.parti.id,
			produktId: beriket.produkt.id,
			rating,
			tekst,
		});
		setSender(false);
		if (!resultat.ok) {
			setSendFeil(resultat.feil);
			return;
		}
		setSendt(true);
	}

	if (laster) {
		return (
			<SkjermSkall scroll={false}>
				<View style={styles.midt}>
					<Text style={styles.status}>Laster...</Text>
				</View>
			</SkjermSkall>
		);
	}

	if (feil || !beriket) {
		return (
			<SkjermSkall>
				<Text style={styles.tittel}>Skriv anmeldelse</Text>
				<Text style={styles.feil}>{feil ?? "Ukjent feil."}</Text>
				<View style={styles.knapprad}>
					<Knapp tittel="Prøv igjen" onPress={() => void last()} />
				</View>
				<View style={styles.knapprad}>
					<Knapp
						tittel="Tilbake"
						variant="sekundaer"
						onPress={() => router.back()}
					/>
				</View>
			</SkjermSkall>
		);
	}

	// Ikke-kjøper / utlogget: ingen skrive-flate (WEB-T33-paritet) — RLS
	// avviser uansett, men flaten forklarer hvorfor i klartekst.
	if (!tilgang || !tilgang.kan) {
		const ikkeInnlogget = !tilgang || tilgang.grunn === "ikke_innlogget";
		return (
			<SkjermSkall>
				<Text style={styles.tittel}>Skriv anmeldelse</Text>
				<Text style={styles.undertittel}>{beriket.produkt.navn}</Text>
				<Kort style={styles.kort}>
					<Text style={styles.forklaring}>
						{ikkeInnlogget
							? "Du må være innlogget for å skrive en anmeldelse."
							: "Bare verifiserte kjøpere kan anmelde denne varen. Kjøp varen først — merket «Verifisert kjøper» settes automatisk når kjøpet er bekreftet."}
					</Text>
				</Kort>
				<View style={styles.knapprad}>
					{ikkeInnlogget ? (
						<Knapp tittel="Logg inn" onPress={() => router.push("/login")} />
					) : null}
				</View>
				<View style={styles.knapprad}>
					<Knapp
						tittel="Tilbake til varen"
						variant="sekundaer"
						onPress={() => router.back()}
					/>
				</View>
			</SkjermSkall>
		);
	}

	if (sendt) {
		return (
			<SkjermSkall>
				<Text style={styles.tittel}>Takk for anmeldelsen</Text>
				<Text style={styles.undertittel}>{beriket.produkt.navn}</Text>
				<Kort style={styles.kort}>
					<Text style={styles.forklaring}>
						Anmeldelsen din er lagret og vises nå på varen. Merket «Verifisert
						kjøper» settes automatisk fordi kontoen din har kjøpt varen.
					</Text>
				</Kort>
				<View style={styles.knapprad}>
					<Knapp tittel="Tilbake til varen" onPress={() => router.back()} />
				</View>
			</SkjermSkall>
		);
	}

	return (
		<SkjermSkall>
			<Text style={styles.tittel}>Skriv anmeldelse</Text>
			<Text style={styles.undertittel}>
				{`${beriket.produkt.navn} fra ${beriket.produsent.navn}`}
			</Text>

			<Kort style={styles.kort}>
				<Text style={styles.etikett}>Din vurdering</Text>
				<View style={styles.stjerneRad}>
					{[1, 2, 3, 4, 5].map((verdi) => (
						<Pressable
							key={verdi}
							onPress={() => {
								setRating(verdi);
								setSendFeil(null);
							}}
							style={styles.stjerneKnapp}
							accessibilityRole="button"
							accessibilityLabel={`Gi ${verdi} av 5 stjerner`}
							accessibilityState={{ selected: rating === verdi }}
						>
							{/* Valgt skilles med FORM (★ fylt / ☆ omriss), ikke bare farge
							    (WCAG 1.4.1). */}
							<Text
								style={[
									styles.stjerne,
									{
										color:
											verdi <= rating
												? theme.color.ratingStar
												: theme.color.borderStrong,
									},
								]}
							>
								{verdi <= rating ? "★" : "☆"}
							</Text>
						</Pressable>
					))}
				</View>
				{rating > 0 ? (
					<Text style={styles.valgtRating}>{`${rating}/5 stjerner`}</Text>
				) : null}

				<TekstFelt
					etikett="Anmeldelse (valgfri)"
					value={tekst}
					onChangeText={setTekst}
					placeholder="Hvordan var varen?"
					multiline
					numberOfLines={4}
				/>

				{/* Personvern (jf. /personvern §6): anmeldelser er offentlige. */}
				<Text style={styles.personvern}>
					Anmeldelsen er offentlig og bekrefter utad at kontoen din har kjøpt
					varen. Ikke skriv personlige detaljer.
				</Text>

				{sendFeil ? <Text style={styles.feil}>{sendFeil}</Text> : null}
				<View style={styles.knapprad}>
					<Knapp
						tittel={sender ? "Sender..." : "Send anmeldelse"}
						onPress={() => void send()}
						disabled={sender}
						fullbredde
					/>
				</View>
			</Kort>

			<View style={styles.knapprad}>
				<Knapp
					tittel="Avbryt"
					variant="sekundaer"
					onPress={() => router.back()}
				/>
			</View>
		</SkjermSkall>
	);
}

const styles = StyleSheet.create({
	midt: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		padding: 24,
	},
	status: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	undertittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
		marginBottom: 16,
	},
	kort: {
		marginTop: 4,
	},
	etikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 4,
	},
	stjerneRad: {
		flexDirection: "row",
		marginBottom: 8,
	},
	stjerneKnapp: {
		width: theme.touchTargetMin,
		height: theme.touchTargetMin,
		alignItems: "center",
		justifyContent: "center",
	},
	stjerne: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.h1,
	},
	valgtRating: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
		marginBottom: 12,
	},
	forklaring: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		lineHeight: Math.round(
			theme.font.size.body * theme.font.lineHeight.relaxed,
		),
	},
	personvern: {
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
		lineHeight: Math.round(
			theme.font.size.small * theme.font.lineHeight.relaxed,
		),
	},
	feil: {
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	knapprad: {
		marginTop: 16,
	},
});
