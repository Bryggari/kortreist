// Handlekurv — MOB-T09: web /kurv-paritet (WEB-T10) på den DELTE DB-kurven.
// Kurven er kurv-tabellen under eier-RLS — samme rader som web og agent
// (apps/json N2) skriver via legg_i_kurv; appen har INGEN app-lokal kurv.
// Lesing + berikelse går via core (hentMinKurv + berikMinKurv, tre ærlige
// tilstander: tilgjengelig/reservert/utsolgt); alle beløp kommer fra core-
// kontrakten (tilCheckoutLinjer → utkastFraCheckoutLinjer, §7) — samme
// prisformel som web og agent. Skjermen regner aldri selv (§P2).
//
// Mutasjon KUN via de EKSISTERENDE DB-RPC-ene (byggespec §10/F4), samme
// mønster som web KurvKontroller: stepper → oppdater_kurv_mengde (SET),
// Fjern → fjern_fra_kurv (frigir aktiv reservasjon), «Reserver og gå til
// kassen» → reserver_for_kurv per linje UTEN p_ttl_sekunder — DB-defaulten
// (0006) er den FELLES TTL-klokken for alle kanaler. Reserverte linjer viser
// resterende tid fra DB-kolonnen reservasjon.utloper_tid (utloperTid i
// visningslinjen) — appen starter aldri egen klokke. Etter hver mutasjon
// re-leses kurven fra DB (paritet med webs router.refresh) — DB er sannheten.

import {
	erReddetKlasse,
	kanoniskKlasse,
	prisInklMva,
} from "@kortreist/core/domene";
import {
	enhetspris,
	klokkeslett,
	kroner,
	mengde as mengdeFormat,
} from "@kortreist/core/format";
import {
	berikMinKurv,
	erUtsolgtFeil,
	hentMinKurv,
	type KurvVisningslinje,
	RESERVASJON_TTL_SEKUNDER,
} from "@kortreist/core/kurv";
import {
	tilCheckoutLinjer,
	utkastFraCheckoutLinjer,
} from "@kortreist/core/ordre";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { Merkelapp } from "../../components/ui/Merkelapp";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { hentGjeldendeBruker } from "../../lib/auth";
import { settHandoffMaal } from "../../lib/linking";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

type TilgjengeligLinje = Extract<KurvVisningslinje, { slag: "tilgjengelig" }>;
type ProblemLinje = Exclude<KurvVisningslinje, { slag: "tilgjengelig" }>;

/** Klasse-merkelapp via core klasse-utledning (§5) — aldri skjerm-egen mapping. */
function klasseEtikett(klasse: string | null): {
	tekst: string;
	variant: "klasse2" | "verifisert";
} | null {
	if (!klasse) return null;
	const kanonisk = kanoniskKlasse(klasse);
	if (!kanonisk) return null;
	if (erReddetKlasse(klasse)) return { tekst: "Reddet", variant: "klasse2" };
	if (kanonisk === "B") return { tekst: "B", variant: "klasse2" };
	return { tekst: "A", variant: "verifisert" };
}

/** Stepper-granularitet per enhet — ren presentasjon (touch-vennlige steg). */
function mengdeSteg(enhet: string): number {
	if (enhet === "kg" || enhet === "l") return 0.5;
	if (enhet === "g" || enhet === "ml") return 100;
	return 1;
}

export default function KurvSkjerm() {
	const [kurvId, setKurvId] = useState<string | null>(null);
	const [visning, setVisning] = useState<KurvVisningslinje[]>([]);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [radFeil, setRadFeil] = useState<Map<string, string>>(new Map());
	const [aktivPartiId, setAktivPartiId] = useState<string | null>(null);
	const [reserverer, setReserverer] = useState(false);
	const [reserverMelding, setReserverMelding] = useState<string | null>(null);

	// ---------- lesing: alltid DB-kurven via core (delt RLS-rad-mengde) ----------
	const lastKurv = useCallback(async () => {
		setFeil(null);
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			// MOB-T11 (§P5): handoff-inngang — en utlogget bruker (f.eks. via
			// agent-lenke) autentiseres og føres tilbake HIT, til samme delte kurv.
			settHandoffMaal("/kurv");
			router.replace("/login");
			return;
		}
		try {
			const kurv = await hentMinKurv(supabase);
			if (!kurv) {
				setKurvId(null);
				setVisning([]);
				return;
			}
			setKurvId(kurv.kurvId);
			setVisning(await berikMinKurv(supabase, kurv));
		} catch (e) {
			setFeil(
				`${e instanceof Error ? e.message : "Kunne ikke laste kurven."} Trykk Prøv igjen, eller logg ut og inn dersom feilen vedvarer.`,
			);
		} finally {
			setLaster(false);
		}
	}, []);

	// MOB-T11 (§P5): re-les den DELTE DB-kurven hver gang skjermen får fokus —
	// en handoff-inngang (deep/universal link) skal alltid vise basens
	// tilstand, også når agenten nettopp skrev kurven i en annen kanal.
	useFocusEffect(
		useCallback(() => {
			void lastKurv();
		}, [lastKurv]),
	);

	const tilgjengelige = useMemo(
		() =>
			visning.filter((l): l is TilgjengeligLinje => l.slag === "tilgjengelig"),
		[visning],
	);
	const problemer = useMemo(
		() => visning.filter((l): l is ProblemLinje => l.slag !== "tilgjengelig"),
		[visning],
	);

	// Mikset kurv: grupper tilgjengelige linjer per produsent (§6.3, web-paritet).
	const grupper = useMemo(() => {
		const kart = new Map<
			string,
			{ navn: string; sted: string; linjer: TilgjengeligLinje[] }
		>();
		for (const linje of tilgjengelige) {
			const p = linje.beriket.produsent;
			const gruppe = kart.get(p.id) ?? {
				navn: p.navn,
				sted: p.sted,
				linjer: [],
			};
			gruppe.linjer.push(linje);
			kart.set(p.id, gruppe);
		}
		return kart;
	}, [tilgjengelige]);

	// Alle beløp fra core-kontrakten (§7) — samme vei som web /kurv og agent.
	const utkast = useMemo(
		() => utkastFraCheckoutLinjer(tilCheckoutLinjer(visning), "henting"),
		[visning],
	);
	const linjebelopPerParti = useMemo(() => {
		const kart = new Map<string, number>();
		for (const l of utkast.linjer) {
			if (l.linjetype === "vare") kart.set(l.parti_id, l.linjebelop_inkl_mva);
		}
		return kart;
	}, [utkast]);

	const harAktiveReservasjoner = problemer.some((l) => l.slag === "reservert");

	function settRadFeil(partiId: string, melding: string | null) {
		setRadFeil((forrige) => {
			const neste = new Map(forrige);
			if (melding === null) neste.delete(partiId);
			else neste.set(partiId, melding);
			return neste;
		});
	}

	// ---------- mutasjon: kun eksisterende RPC, deretter re-les fra DB ----------

	/** SET-mengde via oppdater_kurv_mengde (0010); ≤ 0 ruter til fjern. */
	async function endreMengde(linje: TilgjengeligLinje, nyMengde: number) {
		if (!kurvId || aktivPartiId) return;
		if (nyMengde <= 0) {
			await fjernLinje(linje.parti_id, linje.beriket.produkt.navn);
			return;
		}
		setAktivPartiId(linje.parti_id);
		settRadFeil(linje.parti_id, null);
		const { error } = await supabase.rpc("oppdater_kurv_mengde", {
			p_kurv_id: kurvId,
			p_parti_id: linje.parti_id,
			p_ny_mengde: nyMengde,
		});
		if (error) {
			settRadFeil(
				linje.parti_id,
				`Endringen ble ikke lagret: ${error.message}. Prøv igjen.`,
			);
		} else {
			await lastKurv(); // DB er sannheten — re-les mengder/beløp
		}
		setAktivPartiId(null);
	}

	/** Fjern linje via fjern_fra_kurv (0010 — frigir aktiv reservasjon). */
	async function fjernLinje(partiId: string, navn: string) {
		if (!kurvId || aktivPartiId) return;
		setAktivPartiId(partiId);
		settRadFeil(partiId, null);
		const { error } = await supabase.rpc("fjern_fra_kurv", {
			p_kurv_id: kurvId,
			p_parti_id: partiId,
		});
		if (error) {
			settRadFeil(
				partiId,
				`Kunne ikke fjerne ${navn}: ${error.message}. Prøv igjen.`,
			);
		} else {
			await lastKurv();
		}
		setAktivPartiId(null);
	}

	/**
	 * «Reserver og gå til kassen» — reserver_for_kurv per linje (TTL + rad-lås,
	 * §14-R2). p_ttl_sekunder sendes IKKE: DB-defaulten (0006) er den felles
	 * TTL-klokken for alle kanaler. Taper et race → ærlig «utsolgt»-melding.
	 */
	async function reserverOgTilKassen() {
		if (!kurvId || reserverer) return;
		setReserverer(true);
		setReserverMelding(null);
		const utsolgte: string[] = [];
		const feilet: string[] = [];
		for (const linje of tilgjengelige) {
			const { error } = await supabase.rpc("reserver_for_kurv", {
				p_kurv_id: kurvId,
				p_parti_id: linje.parti_id,
				p_mengde: linje.mengde,
			});
			if (error) {
				if (erUtsolgtFeil(error.message)) utsolgte.push(linje.parti_id);
				else feilet.push(linje.parti_id);
			}
		}
		if (utsolgte.length === 0 && feilet.length === 0) {
			setReserverer(false);
			router.push("/checkout");
			return;
		}
		if (utsolgte.length > 0) {
			const navnPerParti = new Map(
				tilgjengelige.map((l) => [l.parti_id, l.beriket.produkt.navn]),
			);
			const navn = utsolgte
				.map((id) => navnPerParti.get(id) ?? "en vare")
				.join(", ");
			setReserverMelding(
				`Utsolgt: ${navn}. Noen rakk å reservere før deg — fjern varen fra kurven, eller prøv igjen senere.`,
			);
		} else {
			setReserverMelding("Reservasjonen feilet. Prøv igjen.");
		}
		await lastKurv(); // vis oppdatert tilgjengelighet fra DB
		setReserverer(false);
	}

	// ---------- visning ----------

	if (laster) {
		return (
			<SkjermSkall scroll={false} visHeader={false}>
				<View style={styles.midt}>
					<Text style={styles.status}>Laster kurv...</Text>
				</View>
			</SkjermSkall>
		);
	}

	if (visning.length === 0) {
		return (
			<SkjermSkall visHeader={false}>
				<Text style={styles.tittel}>Handlekurv</Text>
				{feil ? (
					<View>
						<Text style={styles.feil}>{feil}</Text>
						<Knapp
							tittel="Prøv igjen"
							variant="sekundaer"
							onPress={() => void lastKurv()}
							tilgjengelighetEtikett="Last kurven på nytt"
						/>
					</View>
				) : null}
				<View style={styles.tomBoks}>
					<Text style={styles.tomTekst}>
						Kurven er tom. Den følger kontoen din, så varer du (eller agenten
						din) legger i kurven i andre kanaler dukker opp her.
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

	return (
		<SkjermSkall visHeader={false}>
			<Text style={styles.tittel}>Handlekurv</Text>
			<Text style={styles.undertittel}>
				{visning.length} {visning.length === 1 ? "vare" : "varer"} fra{" "}
				{grupper.size} {grupper.size === 1 ? "produsent" : "produsenter"}.
			</Text>

			{feil ? (
				<View>
					<Text style={styles.feil}>{feil}</Text>
					<Knapp
						tittel="Prøv igjen"
						variant="sekundaer"
						onPress={() => void lastKurv()}
						tilgjengelighetEtikett="Last kurven på nytt"
					/>
				</View>
			) : null}

			{/* Tilgjengelige linjer, gruppert per produsent (mikset kurv) */}
			{[...grupper.entries()].map(([produsentId, gruppe]) => (
				<View key={produsentId} style={styles.gruppe}>
					<Text style={styles.gruppeTittel}>
						{gruppe.navn}
						{gruppe.sted ? ` · ${gruppe.sted}` : ""}
					</Text>
					{gruppe.linjer.map((l) => {
						const { parti, produkt } = l.beriket;
						const merke = klasseEtikett(parti.kvalitetsklasse);
						const steg = mengdeSteg(produkt.enhet);
						const travel = aktivPartiId === l.parti_id;
						const linjebelop = linjebelopPerParti.get(l.parti_id);
						const radMelding = radFeil.get(l.parti_id);
						const overTilgjengelig = l.mengde > l.kjopbar;
						return (
							<Kort key={l.parti_id} style={styles.linjeKort}>
								<View style={styles.linjeTopp}>
									<View style={styles.linjeTekstHolder}>
										<Text style={styles.linjeNavn}>{produkt.navn}</Text>
										<Text style={styles.linjeProdusent}>{gruppe.navn}</Text>
									</View>
									{merke ? (
										<Merkelapp tekst={merke.tekst} variant={merke.variant} />
									) : null}
								</View>

								<View style={styles.mengdeRad}>
									<Text style={styles.linjeEtikett}>Mengde</Text>
									<View
										style={styles.stepper}
										accessibilityLabel={`Antall ${produkt.navn}`}
									>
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
											{mengdeFormat(l.mengde, produkt.enhet)}
										</Text>
										<Pressable
											accessibilityLabel="Øk mengde"
											accessibilityRole="button"
											disabled={travel || l.mengde + steg > l.kjopbar}
											onPress={() =>
												endreMengde(l, Number((l.mengde + steg).toFixed(3)))
											}
											style={({ pressed }) => [
												styles.stepKnapp,
												pressed ? styles.stepKnappPressed : null,
												travel || l.mengde + steg > l.kjopbar
													? styles.stepKnappDisabled
													: null,
											]}
										>
											<Text style={styles.stepTegn}>+</Text>
										</Pressable>
									</View>
								</View>

								<View style={styles.linjeRad}>
									<Text style={styles.linjeEtikett}>Enhetspris</Text>
									<Text style={styles.linjeVerdi}>
										{enhetspris(
											prisInklMva(parti.pris_grunnlag),
											produkt.enhet,
										)}
									</Text>
								</View>
								<View style={styles.linjeRad}>
									<Text style={styles.linjeEtikett}>Sum linje</Text>
									<Text style={styles.linjeVerdi}>
										{linjebelop !== undefined ? kroner(linjebelop) : "—"}
									</Text>
								</View>

								{overTilgjengelig ? (
									<Text style={styles.linjeFeil}>
										Kun {l.kjopbar} igjen — juster antall.
									</Text>
								) : null}
								{radMelding ? (
									<Text style={styles.linjeFeil}>{radMelding}</Text>
								) : null}

								<View style={styles.fjernRad}>
									<Knapp
										tittel="Fjern"
										variant="sekundaer"
										onPress={() => fjernLinje(l.parti_id, produkt.navn)}
										disabled={travel}
										tilgjengelighetEtikett={`Fjern ${produkt.navn} fra kurv`}
									/>
								</View>
							</Kort>
						);
					})}
				</View>
			))}

			{/* Linjer utenfor katalogen: reservert til deg (TTL fra DB), eller utsolgt */}
			{problemer.map((l) => {
				const radMelding = radFeil.get(l.parti_id);
				return (
					<Kort key={l.parti_id} style={styles.linjeKort}>
						{l.slag === "reservert" ? (
							<>
								<Text style={styles.linjeNavn}>Reservert til deg</Text>
								<Text style={styles.problemTekst}>
									{l.mengde} {l.mengde === 1 ? "enhet" : "enheter"} holdes av
									til kl. {klokkeslett(l.utloperTid)} — fullfør kjøpet i kassen.
								</Text>
							</>
						) : (
							<>
								<Text style={styles.linjeNavn}>Utsolgt</Text>
								<Text style={styles.problemTekst}>
									Varen er ikke lenger tilgjengelig — noen rakk å reservere før
									deg. Fjern den fra kurven.
								</Text>
							</>
						)}
						{radMelding ? (
							<Text style={styles.linjeFeil}>{radMelding}</Text>
						) : null}
						<View style={styles.fjernRad}>
							<Knapp
								tittel="Fjern"
								variant="sekundaer"
								onPress={() =>
									fjernLinje(
										l.parti_id,
										l.slag === "reservert" ? "reservert vare" : "utsolgt vare",
									)
								}
								disabled={aktivPartiId === l.parti_id}
								tilgjengelighetEtikett="Fjern vare fra kurv"
							/>
						</View>
					</Kort>
				);
			})}

			{/* Oppsummering — alle tall fra core-utkastet (§7) */}
			<Kort style={styles.totalKort}>
				<View style={styles.totalRad}>
					<Text style={styles.totalEtikett}>Varer</Text>
					<Text style={styles.totalVerdi}>
						{kroner(utkast.sum_varer_inkl_mva)}
					</Text>
				</View>
				<View style={styles.totalRad}>
					<Text style={styles.totalEtikett}>Henting</Text>
					<Text style={styles.totalGratis}>Gratis</Text>
				</View>
				<View style={styles.totalRad}>
					<Text style={styles.totalEtikett}>Herav mva</Text>
					<Text style={styles.totalVerdi}>{kroner(utkast.mva_total)}</Text>
				</View>
				<View style={[styles.totalRad, styles.totalSumRad]}>
					<Text style={styles.totalSumEtikett}>Totalt</Text>
					<Text style={styles.totalSumVerdi}>
						{kroner(utkast.total_inkl_mva)}
					</Text>
				</View>
				<Text style={styles.totalFotnote}>
					Totalpris inkl. mva, ingen skjulte kostnader. Leveringsvalg gjøres i
					kassen.
				</Text>
			</Kort>

			<View style={styles.knapprad}>
				{tilgjengelige.length === 0 && harAktiveReservasjoner ? (
					<>
						<Knapp
							tittel="Fullfør kjøpet i kassen"
							variant="primary"
							onPress={() => router.push("/checkout")}
							fullbredde
						/>
						<Text style={styles.reserverFotnote}>
							Varene dine er allerede reservert — fullfør før reservasjonen
							utløper.
						</Text>
					</>
				) : (
					<>
						<Knapp
							tittel={reserverer ? "Reserverer …" : "Reserver og gå til kassen"}
							variant="primary"
							onPress={reserverOgTilKassen}
							disabled={reserverer || tilgjengelige.length === 0}
							fullbredde
						/>
						<Text style={styles.reserverFotnote}>
							Varene holdes av til deg i{" "}
							{Math.round(RESERVASJON_TTL_SEKUNDER / 60)} minutter mens du
							betaler.
						</Text>
					</>
				)}
				{reserverMelding ? (
					<Text style={styles.feil}>{reserverMelding}</Text>
				) : null}
				<View style={styles.knappAvstand} />
				<Knapp
					tittel="Fortsett å handle"
					variant="sekundaer"
					onPress={() => router.push("/katalog")}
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
		marginBottom: 4,
	},
	undertittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 16,
	},
	feil: {
		marginTop: 8,
		marginBottom: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	gruppe: {
		marginBottom: 8,
	},
	gruppeTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textSecondary,
		marginBottom: 8,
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
	problemTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginTop: 4,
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
	totalKort: {
		marginTop: 4,
		marginBottom: 16,
	},
	totalRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		paddingVertical: 4,
	},
	totalSumRad: {
		marginTop: 8,
		paddingTop: 12,
		borderTopWidth: 1,
		borderTopColor: theme.color.border,
	},
	totalEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	totalVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
	totalGratis: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.success,
		fontWeight: theme.font.weight.medium,
	},
	totalSumEtikett: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	totalSumVerdi: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	totalFotnote: {
		marginTop: 8,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	reserverFotnote: {
		marginTop: 8,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	knapprad: {
		marginTop: 4,
		marginBottom: 24,
	},
	knappAvstand: {
		height: 12,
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
