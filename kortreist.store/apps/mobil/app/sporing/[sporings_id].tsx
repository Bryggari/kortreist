import type { Tables } from "@kortreist/core/domene";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Kort } from "../../components/ui/Kort";
import { Merkelapp } from "../../components/ui/Merkelapp";
import { ProvenyHistorie } from "../../components/ui/ProvenyHistorie";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

// Rad-typer avledet av genererte typer (db.types via core, §18.4-G4).
type PartiOppslag = Pick<
	Tables<"parti">,
	"id" | "sporings_id" | "merking_navn" | "merking_produsent" | "merking_opphav"
> & {
	produkt: Pick<
		Tables<"produkt">,
		"navn" | "kategori" | "opphavshistorie"
	> | null;
};

type Sporingspost = Pick<
	Tables<"sporingspost">,
	"id" | "sekvens" | "hendelse" | "tid_enhet" | "tid_server" | "qr_ref"
>;

const HENDELSE_ETIKETT: Record<string, string> = {
	pakket: "Pakket",
	i_bil: "I bil",
	levert: "Levert",
	mottatt: "Mottatt",
};

function aktorForHendelse(
	hendelse: string,
	produsentNavn: string | null,
): string {
	if (hendelse === "pakket") {
		return produsentNavn ?? "Produsent";
	}
	if (hendelse === "i_bil" || hendelse === "levert") {
		return "Sjåfør";
	}
	if (hendelse === "mottatt") {
		return "Mottaker";
	}
	return "—";
}

function formaterTid(iso: string | null): string {
	if (!iso) return "—";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	return d.toLocaleString("nb-NO", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
	});
}

export default function SporingSkjerm() {
	const params = useLocalSearchParams<{ sporings_id: string }>();
	const sporingsId = String(params.sporings_id ?? "");
	const [parti, setParti] = useState<PartiOppslag | null>(null);
	const [poster, setPoster] = useState<Sporingspost[]>([]);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);

	const lastSporing = useCallback(async () => {
		setLaster(true);
		setFeil(null);

		const { data: partiData, error: partiErr } = await supabase
			.from("parti")
			.select(
				"id, sporings_id, merking_navn, merking_produsent, merking_opphav, " +
					"produkt:produkt_id (navn, kategori, opphavshistorie)",
			)
			.eq("sporings_id", sporingsId)
			.maybeSingle();
		if (partiErr) {
			setLaster(false);
			setFeil(`Kunne ikke laste sporing: ${partiErr.message}.`);
			return;
		}
		const p = (partiData as unknown as PartiOppslag | null) ?? null;
		setParti(p);

		const { data: postData, error: postErr } = await supabase
			.from("sporingspost")
			.select("id, sekvens, hendelse, tid_enhet, tid_server, qr_ref")
			.eq("qr_ref", sporingsId)
			.order("tid_server", { ascending: true });
		setLaster(false);
		if (postErr) {
			setFeil(`Kunne ikke laste kjeden: ${postErr.message}.`);
			return;
		}
		setPoster((postData as unknown as Sporingspost[]) ?? []);
	}, [sporingsId]);

	useEffect(() => {
		if (!sporingsId) {
			setLaster(false);
			setFeil("Mangler sporings-ID.");
			return;
		}
		void lastSporing();
	}, [sporingsId, lastSporing]);

	if (laster) {
		return (
			<SkjermSkall scroll={false}>
				<View style={styles.midt}>
					<Text style={styles.status}>Laster sporing...</Text>
				</View>
			</SkjermSkall>
		);
	}

	const kjølekjedeUbrutt = poster.length > 0;

	return (
		<SkjermSkall>
			<Text style={styles.tittel}>Sporing</Text>
			<Text style={styles.sporingsId}>{sporingsId}</Text>

			{feil ? <Text style={styles.feil}>{feil}</Text> : null}

			{parti ? (
				<Kort style={styles.kort}>
					<ProvenyHistorie
						produsentNavn={parti.merking_produsent ?? "Ukjent produsent"}
						sted={parti.merking_opphav ?? undefined}
						historie={parti.produkt?.opphavshistorie ?? undefined}
					/>
					<Text style={styles.produktNavn}>
						{parti.merking_navn ?? parti.produkt?.navn ?? "Ukjent produkt"}
					</Text>

					{kjølekjedeUbrutt ? (
						<View style={styles.merkerad}>
							<Merkelapp tekst="Kjølekjede ubrutt" variant="verifisert" />
						</View>
					) : null}
				</Kort>
			) : null}

			<Text style={styles.seksjonsTittel}>Kjede</Text>

			{poster.length === 0 ? (
				<Text style={styles.tom}>Ingen sporingsposter ennå.</Text>
			) : (
				poster.map((post) => (
					<Kort key={post.id} style={styles.postKort}>
						<View style={styles.postRad}>
							<Text style={styles.postSekvens}>#{post.sekvens}</Text>
							<Text style={styles.postHendelse}>
								{HENDELSE_ETIKETT[post.hendelse] ?? post.hendelse}
							</Text>
						</View>
						<View style={styles.postRad}>
							<Text style={styles.postEtikett}>Tid (server)</Text>
							<Text style={styles.postVerdi}>
								{formaterTid(post.tid_server)}
							</Text>
						</View>
						<View style={styles.postRad}>
							<Text style={styles.postEtikett}>Aktør</Text>
							<Text style={styles.postVerdi}>
								{aktorForHendelse(
									post.hendelse,
									parti?.merking_produsent ?? null,
								)}
							</Text>
						</View>
					</Kort>
				))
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
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.display,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	sporingsId: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
		marginBottom: 16,
	},
	feil: {
		marginTop: 12,
		marginBottom: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	kort: {
		marginBottom: 8,
	},
	produktNavn: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	merkerad: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
	},
	seksjonsTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginTop: 24,
		marginBottom: 8,
	},
	tom: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
	postKort: {
		marginTop: 12,
	},
	postRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		paddingVertical: 4,
	},
	postSekvens: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
	postHendelse: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.primary,
	},
	postEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	postVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
});
