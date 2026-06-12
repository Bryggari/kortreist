// app/(tabs)/min-side.tsx — M3-T06: Min side med Amex-stil medlemskort.
// Henter bruker + produsent + medlem_siden direkte fra Supabase for å vise
// medlemskap-året på kortet. Lenker til Mine ordrer, Onboarding, Bli bonde, Logg ut.
// MOB-T04: krok for menneske-autorisert agent-tilgang (N1/N2/N3) — KUN
// plassering/inngang + nivåer og vilkår §6.x fra core; ekte nøkkelutstedelse/
// tilbakekall eies av WEB-T49 og er IKKE bygget her (spec/07 §P7/§P10.2).

import {
	AGENT_NIVAER,
	AGENT_VILKAR_PUNKTER,
	AGENT_VILKAR_STATUS,
	AGENT_VILKAR_TITTEL,
} from "@kortreist/core/agent";
import type { Tables } from "@kortreist/core/domene";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { ListRad } from "../../components/ui/ListRad";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import {
	hentGjeldendeBruker,
	hentSesjon,
	loggUt,
	settMinRolle,
} from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

// Rad-typer avledet av genererte typer (db.types via core, §18.4-G4).
type BrukerUtvidet = Pick<
	Tables<"bruker">,
	"id" | "auth_user_id" | "rolle" | "medlem_siden"
>;

type ProdusentInfo = Pick<Tables<"produsent">, "id" | "navn" | "medlem_siden">;

export default function MinSide() {
	const [epost, setEpost] = useState<string | null>(null);
	const [bruker, setBruker] = useState<BrukerUtvidet | null>(null);
	const [produsent, setProdusent] = useState<ProdusentInfo | null>(null);
	const [klar, setKlar] = useState(false);
	const [visAgentTilgang, setVisAgentTilgang] = useState(false);

	async function last() {
		const sesjon = await hentSesjon();
		if (!sesjon.ok || !sesjon.sesjon) {
			router.replace("/login");
			return;
		}
		setEpost(sesjon.sesjon.user.email ?? null);

		const brukerRad = await hentGjeldendeBruker();
		if (!brukerRad) {
			router.replace("/login");
			return;
		}
		// Hent medlem_siden direkte (hentGjeldendeBruker returnerer ikke feltet).
		const { data: utvidet } = await supabase
			.from("bruker")
			.select("id, auth_user_id, rolle, medlem_siden")
			.eq("id", brukerRad.id)
			.maybeSingle();
		if (utvidet) {
			setBruker(utvidet as BrukerUtvidet);
		}

		// Hvis produsent: hent produsent-info.
		if ((brukerRad.rolle ?? []).includes("produsent")) {
			const { data: prod } = await supabase
				.from("produsent")
				.select("id, navn, medlem_siden")
				.eq("bruker_id", brukerRad.id)
				.maybeSingle();
			if (prod) {
				setProdusent(prod as ProdusentInfo);
			}
		}
		setKlar(true);
	}

	useEffect(() => {
		void last();
	}, []);

	async function håndterLoggUt() {
		await loggUt();
		router.replace("/login");
	}

	async function bliBonde() {
		const res = await settMinRolle("produsent");
		if (res.ok) {
			router.push("/onboarding");
		}
	}

	if (!klar) {
		return (
			<SkjermSkall scroll={false} visHeader={false}>
				<View style={styles.midt}>
					<Text style={styles.status}>Laster...</Text>
				</View>
			</SkjermSkall>
		);
	}

	const roller = bruker?.rolle ?? [];
	const erProdusent = roller.includes("produsent");
	const aarFraDato = (d: string | null): string => {
		if (!d) return "—";
		const dt = new Date(d);
		if (Number.isNaN(dt.getTime())) return "—";
		return String(dt.getFullYear());
	};
	const sisteFire = (id: string | undefined | null): string => {
		if (!id) return "••••";
		const ren = id.replace(/-/g, "");
		return ren.slice(-4).toUpperCase();
	};

	return (
		<SkjermSkall visHeader={false}>
			<Text style={styles.tittel}>Hei</Text>
			<Text style={styles.ingress}>{epost ?? "Innlogget bruker"}</Text>

			{/* ---------- Medlemskort (Amex-stil) ---------- */}
			<Kort style={styles.medlemskort} padding={24}>
				<Text style={styles.kortTittel}>Kortreist</Text>
				<View style={styles.kortMidten}>
					<Text style={styles.kortMicroEtikett}>MEDLEM SIDEN</Text>
					<Text style={styles.kortAar}>
						{aarFraDato(bruker?.medlem_siden ?? null)}
					</Text>
				</View>
				<Text style={styles.kortNummer}>{`•••• ${sisteFire(bruker?.id)}`}</Text>
			</Kort>

			{/* ---------- Produsent-kort (hvis produsent) ---------- */}
			{erProdusent && produsent ? (
				<Kort style={styles.produsentkort} padding={24}>
					<Text style={styles.kortTittelLys}>Kortreist</Text>
					<View style={styles.kortMidten}>
						<Text style={styles.kortMicroEtikettLys}>PRODUSENT SIDEN</Text>
						<Text style={styles.kortAarLys}>
							{aarFraDato(produsent.medlem_siden ?? null)}
						</Text>
					</View>
					<Text style={styles.kortNummerLys}>{produsent.navn}</Text>
				</Kort>
			) : null}

			{/* ---------- Lenker ---------- */}
			<Text style={styles.seksjonTittel}>Konto</Text>
			<Kort style={styles.lenkeKort}>
				<ListRad
					tittel="Mine ordrer"
					undertittel="Tidligere kjøp — legg de samme varene i kurven igjen"
					onPress={() => router.push("/min-side/ordrer")}
				/>
				<ListRad
					tittel="Favoritter"
					undertittel="Handlelisten din — følger kontoen i alle kanaler"
					onPress={() => router.push("/min-side/favoritter")}
				/>
				{erProdusent ? (
					<>
						<ListRad
							tittel="Mine partier"
							undertittel="Søk og filtrer i dine partier"
							onPress={() => router.push("/bonde/parti")}
						/>
						<ListRad
							tittel="Nytt parti"
							undertittel="Pakk og signer et nytt parti"
							onPress={() => router.push("/bonde/parti/ny")}
						/>
						<ListRad
							tittel="Onboarding"
							undertittel="Oppdater produsent-info"
							onPress={() => router.push("/onboarding")}
						/>
					</>
				) : (
					<ListRad
						tittel="Bli bonde"
						undertittel="Registrer deg som produsent"
						onPress={bliBonde}
					/>
				)}
			</Kort>

			{/* ---------- Agent-tilgang (MOB-T04-krok) ----------
			    Autorisasjonspunktet der bruker senere utsteder/tilbakekaller
			    en scoped agent-nøkkel (N1/N2/N3). Nivåer + vilkår leses fra
			    core (agent.ts); ekte utstedelse/tilbakekall er WEB-T49. */}
			<Text style={styles.seksjonTittel}>Agent-tilgang</Text>
			<Kort style={styles.lenkeKort}>
				<ListRad
					tittel="Handleagenter"
					undertittel="Gi eller tilbakekall tilgang for en KI-handleagent"
					onPress={() => setVisAgentTilgang((v) => !v)}
				/>
				{visAgentTilgang ? (
					<View style={styles.agentInnhold}>
						<Text style={styles.agentStatus}>
							Ingen agenter er autorisert på kontoen din.
						</Text>
						<Text style={styles.agentForklaring}>
							En agent får aldri tilgang uten at du gir den her, på ett av tre
							nivåer. Tilgangen er tidsbegrenset og kan når som helst
							tilbakekalles.
						</Text>
						{AGENT_NIVAER.map((nivaa) => (
							<View key={nivaa.id} style={styles.agentNivaaRad}>
								<Text style={styles.agentNivaaNavn}>
									{`${nivaa.id} — ${nivaa.navn}`}
								</Text>
								<Text style={styles.agentNivaaBeskrivelse}>
									{nivaa.beskrivelse}
								</Text>
							</View>
						))}
						<Text style={styles.agentIkkeAktiv}>
							Utstedelse og tilbakekall av agent-nøkler er ikke aktivert ennå.
						</Text>

						{/* Vilkår §6.x vises ved autorisasjonspunktet (spec/07 §P12). */}
						<Text style={styles.agentVilkarStatus}>{AGENT_VILKAR_STATUS}</Text>
						<Text style={styles.agentVilkarTittel}>{AGENT_VILKAR_TITTEL}</Text>
						{AGENT_VILKAR_PUNKTER.map((punkt) => (
							<Text key={punkt.nr} style={styles.agentVilkarPunkt}>
								<Text style={styles.agentVilkarOverskrift}>
									{`${punkt.nr}. ${punkt.overskrift} `}
								</Text>
								{punkt.tekst}
							</Text>
						))}
					</View>
				) : null}
			</Kort>

			<View style={styles.knapprad}>
				<Knapp
					tittel="Logg ut"
					variant="sekundaer"
					onPress={håndterLoggUt}
					fullbredde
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
	},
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
		marginBottom: 24,
	},
	medlemskort: {
		marginBottom: 12,
		minHeight: 180,
		backgroundColor: theme.color.primary,
		borderRadius: theme.radius.lg,
		justifyContent: "space-between",
	},
	produsentkort: {
		marginBottom: 12,
		minHeight: 180,
		backgroundColor: theme.color.accent,
		borderRadius: theme.radius.lg,
		justifyContent: "space-between",
	},
	kortTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.onPrimary,
	},
	kortTittelLys: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.onPrimary,
	},
	kortMidten: {
		marginTop: 24,
		marginBottom: 16,
	},
	kortMicroEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.accent,
		textTransform: "uppercase",
		letterSpacing: 1.2,
		marginBottom: 4,
	},
	kortMicroEtikettLys: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.onPrimary,
		opacity: 0.85,
		textTransform: "uppercase",
		letterSpacing: 1.2,
		marginBottom: 4,
	},
	kortAar: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.display,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.onPrimary,
	},
	kortAarLys: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.display,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.onPrimary,
	},
	kortNummer: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.medium,
		color: theme.color.onPrimary,
		letterSpacing: 3,
	},
	kortNummerLys: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.onPrimary,
		letterSpacing: 1,
	},
	seksjonTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textSecondary,
		textTransform: "uppercase",
		letterSpacing: 0.5,
		marginTop: 16,
		marginBottom: 8,
	},
	lenkeKort: {
		padding: 0,
		marginBottom: 16,
	},
	agentInnhold: {
		paddingHorizontal: 16,
		paddingTop: 12,
		paddingBottom: 16,
	},
	agentStatus: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	agentForklaring: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 12,
	},
	agentNivaaRad: {
		marginBottom: 8,
	},
	agentNivaaNavn: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	agentNivaaBeskrivelse: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	agentIkkeAktiv: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.medium,
		color: theme.color.warning,
		marginTop: 4,
		marginBottom: 16,
	},
	agentVilkarStatus: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textTertiary,
		textTransform: "uppercase",
		letterSpacing: 0.5,
		marginBottom: 4,
	},
	agentVilkarTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	agentVilkarPunkt: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 8,
	},
	agentVilkarOverskrift: {
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	knapprad: {
		marginTop: 8,
		marginBottom: 24,
	},
	status: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
});
