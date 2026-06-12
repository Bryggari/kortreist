// app/produsent/[id].tsx — Produsentside (MOB-T07, ny).
// Native paritet med web /produsent/[id] (WEB-T07) per spec/07 §P3.1:
// progressiv proveny (ProvenyHistorie — nivå 1 core-avledet kort_historie,
// nivå 2 full historie), sted/region fra core (produsent_katalog-viewet 0023
// + §18.3-avledninger i lesemodellen — skjermen avleder ingenting selv),
// verifikasjonsmetadata {ordning, ekstern_id, verifisert_dato} fra DB (0014,
// aldri diktet), og alle aktive partier som PartiKort (RLS: anon ser kun
// pakkede med ledig mengde). Data KUN via core hentProdusentMedPartier —
// SAMME funksjon som web (§P2: appen er et vindu).
// Ruta godtar både ren uuid (lenker fra varesiden) og webs SEO-form
// `slug--uuid` (delt path-navnerom for handoff, §P10.1) — samme
// uuid-ekstraksjon som web; slug-delen er ikke-autoritativ pynt.

import {
	ordningEtikett,
	VERIFIKASJON_STATUS_ETIKETT,
} from "@kortreist/core/domene";
import { dato } from "@kortreist/core/format";
import {
	hentProdusentMedPartier,
	type ProdusentMedPartier,
} from "@kortreist/core/katalog";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { Merkelapp } from "../../components/ui/Merkelapp";
import { PartiKort } from "../../components/ui/PartiKort";
import { ProvenyHistorie } from "../../components/ui/ProvenyHistorie";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

// Samme uuid-mønster som web /produsent/[id] (slug--uuid eller ren uuid).
const UUID_MONSTER =
	/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function idFraParam(param: string): string | null {
	let dekodet = param;
	try {
		dekodet = decodeURIComponent(param);
	} catch {
		return null;
	}
	const m = dekodet.match(UUID_MONSTER);
	return m ? m[0].toLowerCase() : null;
}

export default function ProdusentSkjerm() {
	const params = useLocalSearchParams<{ id: string }>();
	const uuid = idFraParam(String(params.id ?? ""));

	const [data, setData] = useState<ProdusentMedPartier | null>(null);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);

	const lastProdusent = useCallback(async () => {
		if (!uuid) {
			setLaster(false);
			setFeil(
				"Fant ikke produsenten. Lenken er ugyldig — gå tilbake og åpne produsenten fra en vareside.",
			);
			return;
		}
		setLaster(true);
		setFeil(null);
		try {
			// Core-lesevei (SAMME som web): produsent_katalog-view +
			// verifikasjonsmetadata + alle pakkede partier under katalog-RLS.
			const d = await hentProdusentMedPartier(supabase, uuid);
			if (!d) {
				setFeil("Fant ikke produsenten. Den kan ha blitt fjernet.");
				setData(null);
			} else {
				setData(d);
			}
		} catch (e) {
			setData(null);
			setFeil(
				`Kunne ikke laste produsenten: ${e instanceof Error ? e.message : String(e)}. Trykk Prøv igjen.`,
			);
		}
		setLaster(false);
	}, [uuid]);

	useEffect(() => {
		void lastProdusent();
	}, [lastProdusent]);

	if (laster) {
		return (
			<SkjermSkall scroll={false}>
				<View style={styles.midt}>
					<Text style={styles.status}>Laster produsent...</Text>
				</View>
			</SkjermSkall>
		);
	}

	if (feil || !data) {
		return (
			<SkjermSkall>
				<Text style={styles.tittel}>Produsent</Text>
				<Text style={styles.feil}>{feil ?? "Ukjent feil."}</Text>
				{uuid ? (
					<View style={styles.knapprad}>
						<Knapp tittel="Prøv igjen" onPress={() => void lastProdusent()} />
					</View>
				) : null}
			</SkjermSkall>
		);
	}

	const { produsent, partier } = data;
	const grunnlagtAar = produsent.grunnlagt
		? new Date(produsent.grunnlagt).getFullYear()
		: null;
	const stedLinje = [
		produsent.sted,
		grunnlagtAar ? `siden ${grunnlagtAar}` : "",
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<SkjermSkall>
			{/* Hero — proveny nivå 1: region, navn, sted, grunnlagt (web-paritet) */}
			{produsent.region ? (
				<Text style={styles.region}>{produsent.region}</Text>
			) : null}
			<Text style={styles.tittel}>{produsent.navn}</Text>
			{stedLinje ? <Text style={styles.stedLinje}>{stedLinje}</Text> : null}

			{/* Verifikasjonsmetadata per påstand (0014) — fra DB, aldri diktet */}
			{produsent.verifikasjoner.length > 0 ? (
				<View style={styles.merkerad}>
					{produsent.verifikasjoner.map((v) => (
						<View
							key={`${v.ordning}-${v.ekstern_id}`}
							style={styles.verifikasjon}
						>
							<Merkelapp
								tekst={`${ordningEtikett(v.ordning)} · ${VERIFIKASJON_STATUS_ETIKETT[v.status]}${
									v.verifisert_dato ? ` · ${dato(v.verifisert_dato)}` : ""
								}`}
								variant={v.status === "verifisert" ? "verifisert" : "noytral"}
							/>
							{v.ekstern_id ? (
								<Text style={styles.verifikasjonId}>{v.ekstern_id}</Text>
							) : null}
						</View>
					))}
				</View>
			) : null}

			{/* Proveny nivå 1→2: foto + core-avledet kort_historie, full historie
			    bak toggle (progressiv avsløring — web-paritet T07). */}
			<Kort style={styles.historieKort}>
				<ProvenyHistorie
					produsentNavn={produsent.navn}
					historie={produsent.historie}
					kortHistorie={produsent.kort_historie}
					bildeUrl={produsent.bilde_url || undefined}
				/>
			</Kort>

			{/* Aktive partier (RLS: kun pakkede med ledig mengde) */}
			<Text style={styles.seksjonsTittel}>Varer fra {produsent.navn}</Text>
			{partier.length === 0 ? (
				<Text style={styles.tom}>Ingen aktive partier akkurat nå.</Text>
			) : (
				partier.map((b) => <PartiKort key={b.parti.id} b={b} />)
			)}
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
	region: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.accentPressed,
		fontWeight: theme.font.weight.medium,
		marginBottom: 2,
	},
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.display,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	stedLinje: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
		marginBottom: 12,
	},
	merkerad: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
		marginBottom: 16,
	},
	verifikasjon: {
		alignItems: "flex-start",
		gap: 2,
	},
	verifikasjonId: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		color: theme.color.textTertiary,
	},
	historieKort: {
		marginTop: 4,
	},
	seksjonsTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginTop: 24,
		marginBottom: 4,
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
	tom: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
});
