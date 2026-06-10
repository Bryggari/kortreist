// Handlekurv — M3-T04 refaktor.
// Viser kurvlinjer med produktnavn, produsent, klasse-merkelapp, mengde +/− og linjesum.
// +/− oppdaterer både reservasjon (rpc reserver_for_kurv) og kurv-linjer (rpc oppdater_kurv_mengde).
// Fjern-knapp kaller rpc fjern_fra_kurv. Tom-tilstand og navigasjon nederst.

import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { Merkelapp } from "../../components/ui/Merkelapp";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { hentGjeldendeBruker } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

type KurvLinje = {
	parti_id: string;
	mengde: number;
};

type KurvRad = {
	id: string;
	linjer: KurvLinje[];
	status: string;
};

type PartiOppslag = {
	id: string;
	pris_grunnlag: number | null;
	mengde_tilgjengelig: number;
	mengde_reservert: number;
	kvalitetsklasse: string | null;
	produkt: {
		navn: string;
		enhet: string;
		produsent: { navn: string } | null;
	} | null;
};

type VistLinje = {
	parti_id: string;
	mengde: number;
	produktNavn: string;
	produsentNavn: string;
	enhet: string;
	prisGrunnlag: number | null;
	linjepris: number | null;
	klasse: string | null;
	feilmelding: string | null;
};

const TTL_SEKUNDER = 600;

function mengdeSteg(enhet: string): number {
	if (enhet === "kg" || enhet === "l") return 0.5;
	if (enhet === "g" || enhet === "ml") return 100;
	return 1;
}

function klasseEtikett(klasse: string | null): {
	tekst: string;
	variant: "klasse2" | "verifisert";
} | null {
	if (!klasse) return null;
	if (klasse === "E" || klasse === "2_ukurant") {
		return { tekst: "Reddet", variant: "klasse2" };
	}
	if (klasse === "A" || klasse === "1_kurant") {
		return { tekst: "A", variant: "verifisert" };
	}
	if (klasse === "B") {
		return { tekst: "B", variant: "klasse2" };
	}
	return null;
}

export default function KurvSkjerm() {
	const [kurv, setKurv] = useState<KurvRad | null>(null);
	const [linjer, setLinjer] = useState<VistLinje[]>([]);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [aktivPartiId, setAktivPartiId] = useState<string | null>(null);

	const lastKurv = useCallback(async () => {
		setLaster(true);
		setFeil(null);
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			router.replace("/login");
			return;
		}
		const { data: kurvData, error: kurvErr } = await supabase
			.from("kurv")
			.select("id, linjer, status")
			.eq("forbruker_id", bruker.id)
			.eq("status", "åpen")
			.maybeSingle();
		if (kurvErr) {
			setLaster(false);
			setFeil(
				`Kunne ikke laste kurv: ${kurvErr.message}. Trykk Prøv igjen, eller logg ut og inn dersom feilen vedvarer.`,
			);
			return;
		}
		if (!kurvData) {
			setLaster(false);
			setKurv(null);
			setLinjer([]);
			return;
		}

		const kurvRad: KurvRad = {
			id: kurvData.id as string,
			linjer: ((kurvData.linjer as unknown as KurvLinje[]) ?? []).map((l) => ({
				parti_id: String(l.parti_id),
				mengde: Number(l.mengde),
			})),
			status: kurvData.status as string,
		};
		setKurv(kurvRad);

		const partiIder = Array.from(
			new Set(kurvRad.linjer.map((l) => l.parti_id)),
		);
		if (partiIder.length === 0) {
			setLaster(false);
			setLinjer([]);
			return;
		}

		const oppslag = await Promise.all(
			partiIder.map((id) =>
				supabase
					.from("parti")
					.select(
						"id, pris_grunnlag, mengde_tilgjengelig, mengde_reservert, kvalitetsklasse, " +
							"produkt:produkt_id (navn, enhet, produsent:produsent_id (navn))",
					)
					.eq("id", id)
					.maybeSingle(),
			),
		);

		const partiMap = new Map<string, PartiOppslag>();
		for (const res of oppslag) {
			if (res.error) {
				setLaster(false);
				setFeil(
					`Kunne ikke laste produktdetaljer: ${res.error.message}. Trykk Prøv igjen.`,
				);
				return;
			}
			if (res.data) {
				const p = res.data as unknown as PartiOppslag;
				partiMap.set(p.id, p);
			}
		}

		const vist: VistLinje[] = kurvRad.linjer.map((l) => {
			const p = partiMap.get(l.parti_id);
			const pris = p?.pris_grunnlag ?? null;
			return {
				parti_id: l.parti_id,
				mengde: l.mengde,
				produktNavn: p?.produkt?.navn ?? "Ukjent produkt",
				produsentNavn: p?.produkt?.produsent?.navn ?? "Ukjent produsent",
				enhet: p?.produkt?.enhet ?? "",
				prisGrunnlag: pris,
				linjepris: pris !== null ? Number(pris) * l.mengde : null,
				klasse: p?.kvalitetsklasse ?? null,
				feilmelding: null,
			};
		});
		setLinjer(vist);
		setLaster(false);
	}, []);

	useEffect(() => {
		void lastKurv();
	}, [lastKurv]);

	function totalpris(rader: VistLinje[]): number {
		return rader.reduce((sum, r) => sum + (r.linjepris ?? 0), 0);
	}

	async function endreMengde(linje: VistLinje, nyMengde: number) {
		if (!kurv) return;
		if (nyMengde <= 0) {
			await fjernLinje(linje);
			return;
		}
		setAktivPartiId(linje.parti_id);
		setFeil(null);
		// Nullstill rad-feil
		setLinjer((rader) =>
			rader.map((r) =>
				r.parti_id === linje.parti_id ? { ...r, feilmelding: null } : r,
			),
		);

		const { error: resFeil } = await supabase.rpc("reserver_for_kurv", {
			p_kurv_id: kurv.id,
			p_parti_id: linje.parti_id,
			p_mengde: nyMengde,
			p_ttl_sekunder: TTL_SEKUNDER,
		});
		if (resFeil) {
			const erUtsolgt = /utsolgt/i.test(resFeil.message);
			setLinjer((rader) =>
				rader.map((r) =>
					r.parti_id === linje.parti_id
						? {
								...r,
								feilmelding: erUtsolgt
									? `Utsolgt: ${linje.produktNavn} har ikke ${nyMengde} ${linje.enhet} ledig. Kurven er uendret.`
									: `Kunne ikke reservere: ${resFeil.message}. Kurven er uendret.`,
							}
						: r,
				),
			);
			setAktivPartiId(null);
			return;
		}

		const { error: kurvFeil } = await supabase.rpc("oppdater_kurv_mengde", {
			p_kurv_id: kurv.id,
			p_parti_id: linje.parti_id,
			p_ny_mengde: nyMengde,
		});
		if (kurvFeil) {
			setLinjer((rader) =>
				rader.map((r) =>
					r.parti_id === linje.parti_id
						? {
								...r,
								feilmelding: `Kunne ikke oppdatere kurv: ${kurvFeil.message}.`,
							}
						: r,
				),
			);
			setAktivPartiId(null);
			return;
		}

		setLinjer((rader) =>
			rader.map((r) =>
				r.parti_id === linje.parti_id
					? {
							...r,
							mengde: nyMengde,
							linjepris:
								r.prisGrunnlag !== null
									? Number(r.prisGrunnlag) * nyMengde
									: null,
						}
					: r,
			),
		);
		setAktivPartiId(null);
	}

	async function fjernLinje(linje: VistLinje) {
		if (!kurv) return;
		setAktivPartiId(linje.parti_id);
		setFeil(null);

		const { error: rpcFeil } = await supabase.rpc("fjern_fra_kurv", {
			p_kurv_id: kurv.id,
			p_parti_id: linje.parti_id,
		});
		if (rpcFeil) {
			setLinjer((rader) =>
				rader.map((r) =>
					r.parti_id === linje.parti_id
						? {
								...r,
								feilmelding: `Kunne ikke fjerne linje: ${rpcFeil.message}.`,
							}
						: r,
				),
			);
			setAktivPartiId(null);
			return;
		}

		setLinjer((rader) => rader.filter((r) => r.parti_id !== linje.parti_id));
		setAktivPartiId(null);
	}

	if (laster) {
		return (
			<SkjermSkall scroll={false} visHeader={false}>
				<View style={styles.midt}>
					<Text style={styles.status}>Laster kurv...</Text>
				</View>
			</SkjermSkall>
		);
	}

	if (linjer.length === 0) {
		return (
			<SkjermSkall visHeader={false}>
				<Text style={styles.tittel}>Handlekurv</Text>
				<View style={styles.tomBoks}>
					<Text style={styles.tomTekst}>
						Handlekurven er tom. Gå til Handle for å begynne.
					</Text>
					<View style={styles.tomKnapp}>
						<Knapp
							tittel="Til Handle"
							onPress={() => router.push("/katalog")}
							fullbredde
						/>
					</View>
				</View>
			</SkjermSkall>
		);
	}

	const brutto = totalpris(linjer);

	return (
		<SkjermSkall visHeader={false}>
			<Text style={styles.tittel}>Handlekurv</Text>

			<View style={styles.totalKort}>
				<Text style={styles.totalEtikett}>Sum</Text>
				<Text style={styles.totalVerdi}>{brutto.toFixed(2)} kr</Text>
			</View>

			{feil ? <Text style={styles.feil}>{feil}</Text> : null}

			{linjer.map((l) => {
				const merke = klasseEtikett(l.klasse);
				const steg = mengdeSteg(l.enhet);
				const travel = aktivPartiId === l.parti_id;
				return (
					<Kort key={l.parti_id} style={styles.linjeKort}>
						<View style={styles.linjeTopp}>
							<View style={styles.linjeTekstHolder}>
								<Text style={styles.linjeNavn}>{l.produktNavn}</Text>
								<Text style={styles.linjeProdusent}>{l.produsentNavn}</Text>
							</View>
							{merke ? (
								<Merkelapp tekst={merke.tekst} variant={merke.variant} />
							) : null}
						</View>

						<View style={styles.mengdeRad}>
							<Text style={styles.linjeEtikett}>Mengde</Text>
							<View style={styles.stepper}>
								<Pressable
									accessibilityLabel="Reduser mengde"
									accessibilityRole="button"
									disabled={travel}
									onPress={() =>
										endreMengde(l, Number((l.mengde - steg).toFixed(3)))
									}
									style={({ pressed }) => [
										styles.stepKnapp,
										pressed ? styles.stepKnappPressed : null,
										travel ? styles.stepKnappDisabled : null,
									]}
								>
									<Text style={styles.stepTegn}>−</Text>
								</Pressable>
								<Text style={styles.stepMengde}>
									{Number(l.mengde).toFixed(3)} {l.enhet}
								</Text>
								<Pressable
									accessibilityLabel="Øk mengde"
									accessibilityRole="button"
									disabled={travel}
									onPress={() =>
										endreMengde(l, Number((l.mengde + steg).toFixed(3)))
									}
									style={({ pressed }) => [
										styles.stepKnapp,
										pressed ? styles.stepKnappPressed : null,
										travel ? styles.stepKnappDisabled : null,
									]}
								>
									<Text style={styles.stepTegn}>+</Text>
								</Pressable>
							</View>
						</View>

						<View style={styles.linjeRad}>
							<Text style={styles.linjeEtikett}>Enhetspris</Text>
							<Text style={styles.linjeVerdi}>
								{l.prisGrunnlag !== null
									? `${Number(l.prisGrunnlag).toFixed(2)} kr`
									: "—"}
							</Text>
						</View>
						<View style={styles.linjeRad}>
							<Text style={styles.linjeEtikett}>Sum linje</Text>
							<Text style={styles.linjeVerdi}>
								{l.linjepris !== null
									? `${Number(l.linjepris).toFixed(2)} kr`
									: "—"}
							</Text>
						</View>

						{l.feilmelding ? (
							<Text style={styles.linjeFeil}>{l.feilmelding}</Text>
						) : null}

						<View style={styles.fjernRad}>
							<Knapp
								tittel="Fjern"
								variant="sekundaer"
								onPress={() => fjernLinje(l)}
								disabled={travel}
								tilgjengelighetEtikett={`Fjern ${l.produktNavn} fra kurv`}
							/>
						</View>
					</Kort>
				);
			})}

			<View style={styles.knapprad}>
				<Knapp
					tittel="Fortsett å handle"
					variant="sekundaer"
					onPress={() => router.push("/katalog")}
					fullbredde
				/>
				<View style={styles.knappAvstand} />
				<Knapp
					tittel="Til kassen"
					variant="primary"
					onPress={() => router.push("/checkout")}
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
		marginBottom: 16,
	},
	totalKort: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		backgroundColor: theme.color.surface,
		borderRadius: theme.radius.lg,
		padding: 16,
		marginBottom: 16,
		borderWidth: 1,
		borderColor: theme.color.border,
	},
	totalEtikett: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	totalVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	feil: {
		marginBottom: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	linjeKort: {
		marginBottom: 12,
	},
	linjeTopp: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "flex-start",
		marginBottom: 8,
	},
	linjeTekstHolder: {
		flex: 1,
		paddingRight: 8,
	},
	linjeNavn: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 2,
	},
	linjeProdusent: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	mengdeRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: 12,
		marginTop: 4,
		borderTopWidth: 1,
		borderTopColor: theme.color.border,
	},
	stepper: {
		flexDirection: "row",
		alignItems: "center",
	},
	stepKnapp: {
		width: theme.touchTargetMin,
		height: theme.touchTargetMin,
		borderRadius: theme.radius.md,
		borderWidth: 1,
		borderColor: theme.color.border,
		backgroundColor: theme.color.surface,
		alignItems: "center",
		justifyContent: "center",
	},
	stepKnappPressed: {
		backgroundColor: theme.color.subtle,
	},
	stepKnappDisabled: {
		opacity: 0.5,
	},
	stepTegn: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.h2,
		color: theme.color.primary,
		fontWeight: theme.font.weight.semibold,
	},
	stepMengde: {
		minWidth: 96,
		textAlign: "center",
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
	linjeRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		paddingVertical: 4,
	},
	linjeEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	linjeVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
	linjeFeil: {
		marginTop: 8,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	fjernRad: {
		marginTop: 12,
		alignItems: "flex-start",
	},
	knapprad: {
		marginTop: 16,
	},
	knappAvstand: {
		height: 8,
	},
	tomBoks: {
		flex: 1,
		alignItems: "center",
		justifyContent: "center",
		paddingVertical: 48,
	},
	tomTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
		textAlign: "center",
		marginBottom: 24,
	},
	tomKnapp: {
		alignSelf: "stretch",
	},
});
