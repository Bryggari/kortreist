import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { TekstFelt } from "../../components/ui/TekstFelt";
import { hentGjeldendeBruker } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { opprettBetaling } from "../../lib/vipps";
import { theme } from "../../theme";

const LEVERINGSGEBYR = 49.0;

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
};

type Kvittering = {
	ordre_id: string;
	betaling_id: string;
	belop_brutto: number;
	avrunding_til_stiftelse: number;
	vipps_ref: string;
	bilag_ider: string[];
};

// Felter (maks 8): epost, navn, adresse, postnr, poststed, telefon, leveringsmerknad
// = 7 felt. Inline-validering på blur.
type FeltFeil = Partial<{
	epost: string;
	navn: string;
	adresse: string;
	postnr: string;
	poststed: string;
	telefon: string;
}>;

export default function CheckoutSkjerm() {
	const [kurv, setKurv] = useState<KurvRad | null>(null);
	const [linjer, setLinjer] = useState<VistLinje[]>([]);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [betaler, setBetaler] = useState(false);
	const [kvittering, setKvittering] = useState<Kvittering | null>(null);

	const [epost, setEpost] = useState("");
	const [navn, setNavn] = useState("");
	const [adresse, setAdresse] = useState("");
	const [postnr, setPostnr] = useState("");
	const [poststed, setPoststed] = useState("");
	const [telefon, setTelefon] = useState("");
	const [leveringsmerknad, setLeveringsmerknad] = useState("");
	const [feltFeil, setFeltFeil] = useState<FeltFeil>({});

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
			.eq("status", "åpen")
			.maybeSingle();
		if (kurvErr) {
			setLaster(false);
			setFeil(`Kunne ikke laste kurv: ${kurvErr.message}. Trykk Prøv igjen.`);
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

		const { data: partiData, error: partiErr } = await supabase
			.from("parti")
			.select(
				"id, pris_grunnlag, " +
					"produkt:produkt_id (navn, enhet, produsent:produsent_id (navn))",
			)
			.in("id", partiIder);
		setLaster(false);
		if (partiErr) {
			setFeil(
				`Kunne ikke laste produktdetaljer: ${partiErr.message}. Trykk Prøv igjen.`,
			);
			return;
		}
		const partiMap = new Map<string, PartiOppslag>();
		for (const p of (partiData as unknown as PartiOppslag[]) ?? []) {
			partiMap.set(p.id, p);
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
			};
		});
		setLinjer(vist);
	}, []);

	useEffect(() => {
		void lastKurv();
	}, [lastKurv]);

	const sumVarer = linjer.reduce((sum, r) => sum + (r.linjepris ?? 0), 0);
	const sumFørAvrund = sumVarer + LEVERINGSGEBYR;
	const sumEtterAvrund = Math.ceil(sumFørAvrund);
	const avrunding = sumEtterAvrund - sumFørAvrund;

	function validerEpost(v: string): string | undefined {
		if (!v.trim()) return "Påkrevd.";
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())) return "Ugyldig epost.";
		return undefined;
	}

	function validerObligatorisk(v: string): string | undefined {
		return v.trim().length === 0 ? "Påkrevd." : undefined;
	}

	function validerPostnr(v: string): string | undefined {
		if (!v.trim()) return "Påkrevd.";
		if (!/^\d{4}$/.test(v.trim())) return "Fire siffer.";
		return undefined;
	}

	function validerTelefon(v: string): string | undefined {
		if (!v.trim()) return "Påkrevd.";
		const renset = v.replace(/\s+/g, "");
		if (!/^\+?\d{8,15}$/.test(renset)) return "8–15 siffer.";
		return undefined;
	}

	function validerAlle(): boolean {
		const ff: FeltFeil = {
			epost: validerEpost(epost),
			navn: validerObligatorisk(navn),
			adresse: validerObligatorisk(adresse),
			postnr: validerPostnr(postnr),
			poststed: validerObligatorisk(poststed),
			telefon: validerTelefon(telefon),
		};
		setFeltFeil(ff);
		return Object.values(ff).every((v) => !v);
	}

	async function betalMedVipps() {
		if (!kurv) return;
		if (!validerAlle()) {
			setFeil("Sjekk feltene og prøv igjen.");
			return;
		}
		setBetaler(true);
		setFeil(null);

		const vippsResultat = await opprettBetaling(kurv.id, sumEtterAvrund);
		if (vippsResultat.status !== "fullført") {
			setFeil("Vipps-betaling feilet. Prøv igjen, eller bytt betalingsmetode.");
			setBetaler(false);
			return;
		}

		const { data, error } = await supabase.rpc("ordre_betalt_hendelse_b", {
			p_kurv_id: kurv.id,
			p_vipps_ref: vippsResultat.orderId,
			p_leveringsgebyr: LEVERINGSGEBYR,
			p_avrund_oppover: true,
			p_provisjonsats: 0.1,
		});

		if (error) {
			setFeil(
				`Kunne ikke registrere ordre: ${error.message}. Kontakt support hvis Vipps-betaling er trukket.`,
			);
			setBetaler(false);
			return;
		}

		const svar = data as {
			ordre_id: string;
			betaling_id: string;
			belop_brutto: number;
			avrunding_til_stiftelse: number;
			vipps_ref: string;
		};

		const { data: bilagData } = await supabase
			.from("salgsbilag")
			.select("id, utsteder")
			.eq("ordre_id", svar.ordre_id);

		const bilagIder = (bilagData ?? []).map((b) => String(b.id));

		setKvittering({
			ordre_id: svar.ordre_id,
			betaling_id: svar.betaling_id,
			belop_brutto: Number(svar.belop_brutto),
			avrunding_til_stiftelse: Number(svar.avrunding_til_stiftelse),
			vipps_ref: svar.vipps_ref,
			bilag_ider: bilagIder,
		});
		setBetaler(false);
	}

	if (laster) {
		return (
			<SkjermSkall
				scroll={false}
				tilbakeTil="/kurv"
				tilbakeEtikett="Tilbake til handlekurv"
			>
				<View style={styles.midt}>
					<Text style={styles.status}>Laster checkout...</Text>
				</View>
			</SkjermSkall>
		);
	}

	if (kvittering) {
		return (
			<SkjermSkall visHeader={false}>
				<Text style={styles.tittel}>Takk for bestillingen</Text>
				<Text style={styles.ingress}>Betalingen er registrert.</Text>

				<Kort style={styles.kvitteringKort}>
					<KvitteringRad etikett="Ordre-ID" verdi={kvittering.ordre_id} lite />
					<KvitteringRad
						etikett="Vipps-referanse"
						verdi={kvittering.vipps_ref}
						lite
					/>
					<KvitteringRad
						etikett="Beløp totalt"
						verdi={`${kvittering.belop_brutto.toFixed(2)} kr`}
					/>
					{kvittering.avrunding_til_stiftelse > 0 ? (
						<KvitteringRad
							etikett="Avrundet til stiftelsen"
							verdi={`${kvittering.avrunding_til_stiftelse.toFixed(2)} kr`}
						/>
					) : null}
				</Kort>

				<Text style={styles.seksjonsTittel}>Salgsbilag</Text>
				{kvittering.bilag_ider.length === 0 ? (
					<Text style={styles.info}>Ingen bilag funnet.</Text>
				) : (
					kvittering.bilag_ider.map((bid) => (
						<View key={bid} style={styles.bilagRad}>
							<Text style={styles.bilagId}>{bid}</Text>
						</View>
					))
				)}

				<View style={styles.knapprad}>
					<Knapp
						tittel="Tilbake til Handle"
						onPress={() => router.replace("/")}
						fullbredde
					/>
				</View>
			</SkjermSkall>
		);
	}

	if (!kurv || linjer.length === 0) {
		return (
			<SkjermSkall
				scroll={false}
				tilbakeTil="/kurv"
				tilbakeEtikett="Tilbake til handlekurv"
			>
				<View style={styles.midt}>
					<Text style={styles.status}>Kurven er tom.</Text>
					<View style={styles.knapprad}>
						<Knapp
							tittel="Til Handle"
							onPress={() => router.replace("/")}
							fullbredde
						/>
					</View>
				</View>
			</SkjermSkall>
		);
	}

	return (
		<SkjermSkall tilbakeTil="/kurv" tilbakeEtikett="Tilbake til handlekurv">
			<Text style={styles.tittel}>Checkout</Text>
			<Text style={styles.ingress}>
				{`${linjer.length} linje${linjer.length === 1 ? "" : "r"} i kurven`}
			</Text>

			{/* Totalpris tidlig (kanon §3 + spec §5: total uten skjulte kostnader). */}
			<Kort style={styles.totalKort}>
				<View style={styles.totalRad}>
					<Text style={styles.totalEtikett}>Totalt å betale</Text>
					<Text style={styles.totalVerdi}>{sumEtterAvrund.toFixed(2)} kr</Text>
				</View>
				<View style={styles.sumRad}>
					<Text style={styles.sumEtikett}>Sum varer</Text>
					<Text style={styles.sumVerdi}>{sumVarer.toFixed(2)} kr</Text>
				</View>
				<View style={styles.sumRad}>
					<Text style={styles.sumEtikett}>Levering</Text>
					<Text style={styles.sumVerdi}>{LEVERINGSGEBYR.toFixed(2)} kr</Text>
				</View>
				{avrunding > 0 ? (
					<View style={styles.sumRad}>
						<Text style={styles.sumEtikett}>Avrunding til stiftelsen</Text>
						<Text style={styles.sumVerdi}>{avrunding.toFixed(2)} kr</Text>
					</View>
				) : null}
			</Kort>

			{feil ? <Text style={styles.feil}>{feil}</Text> : null}

			{/* Skjema: 7 felter, enkolonne, inline-validering på blur. */}
			<Text style={styles.seksjonsTittel}>Kontakt og levering</Text>

			<TekstFelt
				etikett="Epost"
				value={epost}
				onChangeText={setEpost}
				onBlur={() =>
					setFeltFeil((f) => ({ ...f, epost: validerEpost(epost) }))
				}
				placeholder="navn@eksempel.no"
				autoCapitalize="none"
				keyboardType="email-address"
				autoComplete="email"
				textContentType="emailAddress"
				feilmelding={feltFeil.epost}
			/>
			<TekstFelt
				etikett="Navn"
				value={navn}
				onChangeText={setNavn}
				onBlur={() =>
					setFeltFeil((f) => ({ ...f, navn: validerObligatorisk(navn) }))
				}
				placeholder="Fornavn Etternavn"
				autoComplete="name"
				textContentType="name"
				feilmelding={feltFeil.navn}
			/>
			<TekstFelt
				etikett="Adresse"
				value={adresse}
				onChangeText={setAdresse}
				onBlur={() =>
					setFeltFeil((f) => ({
						...f,
						adresse: validerObligatorisk(adresse),
					}))
				}
				placeholder="Gateadresse"
				autoComplete="street-address"
				textContentType="fullStreetAddress"
				feilmelding={feltFeil.adresse}
			/>
			<TekstFelt
				etikett="Postnr"
				value={postnr}
				onChangeText={setPostnr}
				onBlur={() =>
					setFeltFeil((f) => ({ ...f, postnr: validerPostnr(postnr) }))
				}
				placeholder="0000"
				keyboardType="number-pad"
				maxLength={4}
				autoComplete="postal-code"
				textContentType="postalCode"
				feilmelding={feltFeil.postnr}
			/>
			<TekstFelt
				etikett="Poststed"
				value={poststed}
				onChangeText={setPoststed}
				onBlur={() =>
					setFeltFeil((f) => ({
						...f,
						poststed: validerObligatorisk(poststed),
					}))
				}
				placeholder="By"
				autoComplete="postal-address-locality"
				feilmelding={feltFeil.poststed}
			/>
			<TekstFelt
				etikett="Telefon"
				value={telefon}
				onChangeText={setTelefon}
				onBlur={() =>
					setFeltFeil((f) => ({ ...f, telefon: validerTelefon(telefon) }))
				}
				placeholder="+47 ..."
				keyboardType="phone-pad"
				autoComplete="tel"
				textContentType="telephoneNumber"
				feilmelding={feltFeil.telefon}
			/>
			<TekstFelt
				etikett="Leveringsmerknad (valgfritt)"
				value={leveringsmerknad}
				onChangeText={setLeveringsmerknad}
				placeholder="f.eks. ringeklokke virker ikke"
				multiline
			/>

			<Text style={styles.seksjonsTittel}>Varelinjer</Text>
			{linjer.map((l) => (
				<Kort key={l.parti_id} style={styles.linjeKort}>
					<Text style={styles.linjeNavn}>{l.produktNavn}</Text>
					<Text style={styles.linjeProdusent}>{l.produsentNavn}</Text>
					<View style={styles.linjeRad}>
						<Text style={styles.linjeEtikett}>Mengde</Text>
						<Text style={styles.linjeVerdi}>
							{Number(l.mengde).toFixed(3)} {l.enhet}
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
				</Kort>
			))}

			<View style={styles.knapprad}>
				<Knapp
					tittel={
						betaler
							? "Betaler..."
							: `Betal ${sumEtterAvrund.toFixed(0)} kr med Vipps`
					}
					onPress={betalMedVipps}
					disabled={betaler}
					fullbredde
				/>
				<View style={styles.knappAvstand} />
				<Knapp
					tittel="Avbryt"
					variant="sekundaer"
					onPress={() => router.replace("/")}
					disabled={betaler}
					fullbredde
				/>
			</View>

			<Text style={styles.infoTekst}>
				Testmodus: ingen ekte trekk gjennomføres.
			</Text>
		</SkjermSkall>
	);
}

function KvitteringRad({
	etikett,
	verdi,
	lite,
}: {
	etikett: string;
	verdi: string;
	lite?: boolean;
}) {
	return (
		<View style={styles.kvitteringRad}>
			<Text style={styles.kvitteringEtikett}>{etikett}</Text>
			<Text style={lite ? styles.kvitteringVerdiSmall : styles.kvitteringVerdi}>
				{verdi}
			</Text>
		</View>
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
	ingress: {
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
	info: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
	infoTekst: {
		marginTop: 16,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		textAlign: "center",
	},
	totalKort: {
		marginBottom: 16,
	},
	totalRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		paddingBottom: 12,
		marginBottom: 8,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	totalEtikett: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	totalVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.primary,
	},
	sumRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		paddingVertical: 4,
	},
	sumEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	sumVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
	seksjonsTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginTop: 16,
		marginBottom: 8,
	},
	linjeKort: {
		marginTop: 12,
	},
	linjeNavn: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	linjeProdusent: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 12,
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
	knapprad: {
		marginTop: 24,
	},
	knappAvstand: {
		height: 8,
	},
	kvitteringKort: {
		marginTop: 16,
	},
	kvitteringRad: {
		paddingVertical: 8,
	},
	kvitteringEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 4,
	},
	kvitteringVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	kvitteringVerdiSmall: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
	},
	bilagRad: {
		paddingVertical: 8,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	bilagId: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
	},
});
