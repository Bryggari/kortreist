// app/vare/[parti_id].tsx — Vareside (MOB-T02, MOB-T07).
// Web-paritet med /vare/[parti_id] (WEB-T06/T35/T40) per spec/07 §P3.1/§P4 og
// design-kanon §5 (B2C — produkt): stort produsentbilde → produsent + sted
// (region fra T31/T25-viewet) → serif-tittel → klasse-merke → ProvenyHistorie
// → [Vurdering kommer i MOB-T08] → lovpålagt merking + allergener synlige før
// kjøp + per-vare angrerett-status → totalpris tidlig → primær «Legg i kurv».
//
// ALT appen viser er core-/DB-utledet (§P2 — appen er et vindu):
//   - data:       core hentBeriketParti (SAMME funksjon som web) — parti +
//                 produkt + produsent (produsent_katalog-viewet 0023) +
//                 verifikasjonsmetadata (0014) fra DB, aldri diktet.
//   - merking:    core lovpaalagtMerking over juridisk_status (§5-skjemaet,
//                 håndhevet ved opprettelse, vist ved salg) — ikke app-lokal.
//   - allergener: core allergenVisning (WEB-T40/funn #19 — matinfo. art. 14
//                 nr. 1 a jf. nr. 2: foreligger FØR kjøpet avsluttes).
//   - angrerett:  core angrerettStatus + ANGRERETT_ETIKETT/-FORKLARING
//                 (WEB-T35/funn #12 — angrl. § 8 (1) k: opplyses FØR avtale).
//   - pris/mengde: core prisInklMva/rabattProsent/kjopbarMengde + format.
// Skriving går KUN via DB-RPC legg_i_kurv (§18.1.4) — samme vei som web.
// RLS: anon ser kun pakkede partier med ledig mengde (0006) → ellers
// «ikke funnet» (samme oppførsel som webs notFound). Forbudt vare (rå
// drikkemelk) vises aldri — samme core-hook som web (erRaaDrikkemelk).

import {
	type BeriketParti,
	erReddetKlasse,
	kjopbarMengde,
	klasseEtikett,
	ordningEtikett,
	prisInklMva,
	rabattProsent,
	VERIFIKASJON_STATUS_ETIKETT,
} from "@kortreist/core/domene";
import {
	dato,
	enhetspris,
	jamforpris,
	mengde as mengdeFormat,
} from "@kortreist/core/format";
import { hentBeriketParti } from "@kortreist/core/katalog";
import { lovpaalagtMerking } from "@kortreist/core/merking";
import {
	ANGRERETT_ETIKETT,
	ANGRERETT_FORKLARING,
	allergenVisning,
	angrerettStatus,
	erRaaDrikkemelk,
	validerMerkeFelter,
} from "@kortreist/core/validering";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import {
	type AnmeldelseVisning,
	kanSkriveAnmeldelse,
	lesAnmeldelser,
	vurderingAvAnmeldelser,
} from "../../components/ui/anmeldelse";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { Merkelapp } from "../../components/ui/Merkelapp";
import { Merking } from "../../components/ui/Merking";
import { ProvenyBadge } from "../../components/ui/ProvenyBadge";
import { ProvenyHistorie } from "../../components/ui/ProvenyHistorie";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { Vurdering } from "../../components/ui/Vurdering";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

const IKKE_FUNNET =
	"Fant ikke varen. Den kan ha blitt fjernet eller utsolgt. " +
	"Gå tilbake til Handle og velg varen på nytt.";

export default function VareSkjerm() {
	const params = useLocalSearchParams<{ parti_id: string }>();
	const partiId = String(params.parti_id ?? "");

	const [beriket, setBeriket] = useState<BeriketParti | null>(null);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [antall, setAntall] = useState(1);
	const [leggerTil, setLeggerTil] = useState(false);
	const [leggFeil, setLeggFeil] = useState<string | null>(null);
	const [bekreftelse, setBekreftelse] = useState<string | null>(null);
	const [anmeldelser, setAnmeldelser] = useState<AnmeldelseVisning[]>([]);
	const [kanAnmelde, setKanAnmelde] = useState(false);

	// Anmeldelser + skrive-tilgang (MOB-T08): lesing er offentlig RLS;
	// skrive-flaten vises kun for verifisert kjøper (DB-funksjonen
	// er_verifisert_kjoper avgjør — aldri app-lokal logikk). Feil her er
	// ikke-fatale: varen vises uansett.
	const lastAnmeldelser = useCallback(async (b: BeriketParti) => {
		const ref = { partiId: b.parti.id, produktId: b.produkt.id };
		try {
			setAnmeldelser(await lesAnmeldelser(supabase, ref));
		} catch {
			setAnmeldelser([]);
		}
		try {
			const tilgang = await kanSkriveAnmeldelse(supabase, ref);
			setKanAnmelde(tilgang.kan);
		} catch {
			setKanAnmelde(false);
		}
	}, []);

	const lastVare = useCallback(async () => {
		setLaster(true);
		setFeil(null);
		try {
			// Kanonisk parti_id (§P4) → core hentBeriketParti — samme lesevei som
			// web. RLS-utenfor-katalog → null → «ikke funnet» (web: notFound).
			const b = await hentBeriketParti(supabase, partiId);
			if (!b || erRaaDrikkemelk(b.produkt)) {
				setBeriket(null);
				setFeil(IKKE_FUNNET);
			} else {
				setBeriket(b);
				setAntall(1);
				await lastAnmeldelser(b);
			}
		} catch (e) {
			setBeriket(null);
			setFeil(
				`Kunne ikke laste varen: ${e instanceof Error ? e.message : String(e)}. Trykk Prøv igjen.`,
			);
		}
		setLaster(false);
	}, [partiId, lastAnmeldelser]);

	// Tilbake fra anmeld-skjermen: hent anmeldelser på nytt (ny rad skal vises).
	useFocusEffect(
		useCallback(() => {
			if (beriket) void lastAnmeldelser(beriket);
		}, [beriket, lastAnmeldelser]),
	);

	useEffect(() => {
		if (!partiId) {
			setLaster(false);
			setFeil(
				"Mangler parti-ID i URL. Gå tilbake til Handle og åpne varen på nytt.",
			);
			return;
		}
		void lastVare();
	}, [partiId, lastVare]);

	// Core-utledninger (§P2) — skjermen viser, regner ikke.
	const avledet = useMemo(() => {
		if (!beriket) return null;
		const { parti, produkt } = beriket;
		return {
			ledig: kjopbarMengde(parti),
			pris: prisInklMva(parti.pris_grunnlag),
			rabatt: rabattProsent(parti),
			merking: lovpaalagtMerking(produkt),
			allergener: allergenVisning(produkt.allergener),
			angrerett: angrerettStatus(produkt.kategori, produkt.angrerett),
			validering: validerMerkeFelter(produkt.kategori, produkt, produkt),
		};
	}, [beriket]);

	function endreAntall(delta: number) {
		if (!avledet) return;
		const nytt = antall + delta;
		if (nytt < 1) {
			setAntall(1);
			return;
		}
		if (nytt > avledet.ledig) {
			setAntall(avledet.ledig);
			setLeggFeil(
				`Bare ${mengdeFormat(avledet.ledig, beriket?.produkt.enhet ?? "stk")} ledig av dette partiet.`,
			);
			return;
		}
		setLeggFeil(null);
		setAntall(nytt);
	}

	async function leggIHandlekurv() {
		if (!beriket || !avledet) return;
		if (antall < 1 || antall > avledet.ledig) {
			setLeggFeil(
				`Bare ${mengdeFormat(avledet.ledig, beriket.produkt.enhet)} ledig av dette partiet.`,
			);
			return;
		}
		setLeggerTil(true);
		setLeggFeil(null);
		setBekreftelse(null);
		// Atomisk operasjon via DB-RPC — samme vei som web (§18.1.4).
		const { error } = await supabase.rpc("legg_i_kurv", {
			p_parti_id: beriket.parti.id,
			p_mengde: antall,
		});
		setLeggerTil(false);
		if (error) {
			setLeggFeil(
				`Kunne ikke legge i handlekurv: ${error.message}. Prøv igjen — eller logg inn fra Min side hvis du ikke er innlogget.`,
			);
			return;
		}
		setBekreftelse(
			`Lagt i handlekurv: ${beriket.produkt.navn} (${mengdeFormat(antall, beriket.produkt.enhet)}).`,
		);
	}

	if (laster) {
		return (
			<SkjermSkall scroll={false}>
				<View style={styles.midt}>
					<Text style={styles.status}>Laster vare...</Text>
				</View>
			</SkjermSkall>
		);
	}

	if (feil || !beriket || !avledet) {
		return (
			<SkjermSkall>
				<Text style={styles.feilTittel}>Vare</Text>
				<Text style={styles.feil}>{feil ?? "Ukjent feil."}</Text>
				<View style={styles.knapprad}>
					<Knapp tittel="Prøv igjen" onPress={() => void lastVare()} />
				</View>
				<View style={styles.knapprad}>
					<Knapp
						tittel="Tilbake til Handle"
						variant="sekundaer"
						onPress={() => router.replace("/katalog")}
					/>
				</View>
			</SkjermSkall>
		);
	}

	const { parti, produkt, produsent } = beriket;
	const { ledig, pris, rabatt, merking, allergener, angrerett, validering } =
		avledet;
	// Snitt + antall over read-modellen — webs snittVurdering-formel.
	const vurdering = vurderingAvAnmeldelser(anmeldelser);
	const utsolgt = ledig <= 0 || parti.status === "utsolgt";
	const sted = [produsent.sted, produsent.region].filter(Boolean).join(", ");
	const erIllustrasjon =
		!!produsent.bilde_url && produsent.bilde_url.includes("/seed/");
	// «Selges av …» (WEB-T42, angrl. § 9 a (1) b): samme regel og tekst som
	// web/PartiKort — «(næringsdrivende)» KUN på grunnlag av lagret erklæring.
	const selgesAv =
		parti.selger_av_rekord === "kortreist"
			? "Kortreist (næringsdrivende)"
			: `${produsent.navn}${produsent.naeringsdrivende ? " (næringsdrivende)" : ""}`;

	return (
		<SkjermSkall>
			{/* 1. STORT PRODUSENTBILDE (design-kanon §5) */}
			{produsent.bilde_url ? (
				<View style={styles.heroHolder}>
					<Image
						source={{ uri: produsent.bilde_url }}
						style={styles.heroBilde}
						resizeMode="cover"
						accessibilityLabel={
							erIllustrasjon
								? `${produsent.navn} (illustrasjonsfoto)`
								: `Bilde av ${produsent.navn}`
						}
					/>
					{erIllustrasjon ? (
						<View style={styles.illustrasjonBadge}>
							<Text style={styles.illustrasjonTekst}>Illustrasjonsfoto</Text>
						</View>
					) : null}
				</View>
			) : (
				<View
					style={[styles.heroBilde, styles.heroPlaceholder]}
					accessibilityRole="image"
					accessibilityLabel={`${produsent.navn} (illustrasjon)`}
				>
					<Text style={styles.heroPlaceholderTekst}>{produsent.navn}</Text>
				</View>
			)}

			{/* 2. PRODUSENT + STED (region fra produsent_katalog-viewet, T31/T25) */}
			<Pressable
				onPress={() => router.push(`/produsent/${produsent.id}`)}
				accessibilityRole="link"
				accessibilityLabel={`Om produsenten ${produsent.navn}`}
				style={styles.produsentLenke}
			>
				<Text style={styles.produsentLinje}>
					{`${produsent.navn}${sted ? ` · ${sted}` : ""}`}
				</Text>
			</Pressable>

			{/* 3. SERIF-TITTEL */}
			<Text style={styles.tittel}>{produkt.navn}</Text>

			{/* 4. KLASSE-MERKE (+ rabatt + proveny — core-utledet) */}
			<View style={styles.merkerad}>
				<Merkelapp
					tekst={klasseEtikett(parti.kvalitetsklasse)}
					variant={
						erReddetKlasse(parti.kvalitetsklasse) ? "klasse2" : "noytral"
					}
				/>
				{rabatt !== null ? (
					<Merkelapp tekst={`−${rabatt} % rabatt`} variant="rabatt" />
				) : null}
				<ProvenyBadge andel={parti.proveny_andel} />
			</View>

			{/* 5. PROVENYHISTORIE — progressiv (bilde står i hero) */}
			<ProvenyHistorie
				produsentNavn={produsent.navn}
				historie={produsent.historie}
				kortHistorie={produsent.kort_historie}
				utenBilde
			/>

			{/* VURDERING (MOB-T08, design-kanon §5: … ProvenyHistorie → Vurdering
			    (≥5) → pris): snitt + antall fra anmeldelse-tabellen (0019) via
			    samme read-model-formel som web; verifisert-kjøper-merket gjengir
			    DB-utledet verifisert_kjoper — aldri klient-satt. Lave snitt
			    skjules aldri; skrive-flate kun for verifisert kjøper (WEB-T33-
			    paritet). */}
			<SeksjonsTittel>Vurdering</SeksjonsTittel>
			<Kort style={styles.seksjonKort}>
				{vurdering ? (
					<Vurdering snitt={vurdering.snitt} antall={vurdering.antall} />
				) : (
					<Text style={styles.ingenAnmeldelser}>
						Ingen anmeldelser ennå.
						{kanAnmelde ? " Du har kjøpt varen — bli den første." : ""}
					</Text>
				)}
				{anmeldelser.map((a) => (
					<View key={a.id} style={styles.anmeldelseRad}>
						<View style={styles.anmeldelseTopp}>
							<Text style={styles.anmeldelseStjerne}>★</Text>
							<Text style={styles.anmeldelseRating}>{`${a.rating}/5`}</Text>
							<Text style={styles.anmeldelseDato}>{dato(a.opprettet)}</Text>
							{a.verifisert_kjoper ? (
								<Merkelapp tekst="Verifisert kjøper" variant="verifisert" />
							) : null}
						</View>
						{a.tekst ? (
							<Text style={styles.anmeldelseTekst}>{a.tekst}</Text>
						) : null}
					</View>
				))}
				{kanAnmelde ? (
					<View style={styles.knapprad}>
						<Knapp
							tittel="Skriv en anmeldelse"
							variant="sekundaer"
							onPress={() => router.push(`/anmeld/${parti.id}`)}
							fullbredde
						/>
					</View>
				) : null}
			</Kort>

			{/* OM PRODUKTET */}
			{produkt.opphavshistorie || produkt.beskrivelse ? (
				<Text style={styles.beskrivelse}>
					{produkt.opphavshistorie || produkt.beskrivelse}
				</Text>
			) : null}

			{/* 6. LOVPÅLAGT MERKING (§4.2/§5) — fra juridisk_status via core */}
			<SeksjonsTittel>Merking og opphav</SeksjonsTittel>
			<Kort style={styles.seksjonKort}>
				<Merking felter={merking} />
				{produkt.produksjonsmetode ? (
					<View style={styles.detaljRad}>
						<Text style={styles.detaljEtikett}>Produksjonsmetode</Text>
						<Text style={styles.detaljVerdi}>{produkt.produksjonsmetode}</Text>
					</View>
				) : null}
				{!validering.ok && validering.grunn === "manglende_merkefelt" ? (
					<Text style={styles.kompletteringsTekst}>
						Merking under komplettering hos produsenten:{" "}
						{validering.mangler.join(", ")}.
					</Text>
				) : null}
			</Kort>

			{/* VERIFIKASJONSMETADATA per påstand (0014) — fra DB, aldri diktet */}
			{produsent.verifikasjoner.length > 0 ? (
				<>
					<SeksjonsTittel>Verifikasjoner</SeksjonsTittel>
					<Kort style={styles.seksjonKort}>
						{produsent.verifikasjoner.map((v) => (
							<View
								key={`${v.ordning}-${v.ekstern_id}`}
								style={styles.verifikasjonRad}
							>
								<View style={styles.verifikasjonTekstHolder}>
									<Text style={styles.detaljVerdiVenstre}>
										{ordningEtikett(v.ordning)}
									</Text>
									{v.ekstern_id ? (
										<Text style={styles.verifikasjonId}>{v.ekstern_id}</Text>
									) : null}
								</View>
								<Merkelapp
									tekst={`${VERIFIKASJON_STATUS_ETIKETT[v.status]}${
										v.verifisert_dato ? ` · ${dato(v.verifisert_dato)}` : ""
									}`}
									variant={v.status === "verifisert" ? "verifisert" : "noytral"}
								/>
							</View>
						))}
					</Kort>
				</>
			) : null}

			{/* 7. ALLERGENER FØR KJØP (WEB-T40-paritet — art. 14 nr. 1 a jf. nr. 2) */}
			<Kort style={styles.juridiskBlokk}>
				<Text style={styles.juridiskTekst}>
					<Text style={styles.juridiskEtikett}>Allergener: </Text>
					{allergener.tekst}
				</Text>
			</Kort>

			{/* 8. ANGRERETT-STATUS FØR KJØP (WEB-T35-paritet — angrl. § 8 (1) k) */}
			<Kort style={styles.juridiskBlokk}>
				<Text style={styles.juridiskTekst}>
					<Text style={styles.juridiskEtikett}>
						{ANGRERETT_ETIKETT[angrerett]}
					</Text>
					{" — "}
					{ANGRERETT_FORKLARING[angrerett]}
				</Text>
			</Kort>

			{/* 9. TOTALPRIS TIDLIG + MENGDE + PRIMÆR «LEGG I KURV» */}
			<Kort style={styles.kjopKort}>
				<View style={styles.prisRad}>
					<Text style={styles.pris}>{enhetspris(pris, produkt.enhet)}</Text>
					{rabatt !== null && parti.ordinaer_pris ? (
						<Text style={styles.forPris}>
							{enhetspris(prisInklMva(parti.ordinaer_pris), produkt.enhet)}
						</Text>
					) : null}
				</View>
				<Text style={styles.prisDetalj}>
					{`Enhetspris ${jamforpris(pris, produkt.enhet)} · inkl. 15 % mva. ${
						utsolgt
							? "Utsolgt."
							: `${mengdeFormat(ledig, produkt.enhet)} igjen.`
					}`}
				</Text>

				{utsolgt ? null : (
					<>
						<View style={styles.mengdeRad}>
							<Pressable
								onPress={() => endreAntall(-1)}
								style={styles.mengdeKnapp}
								accessibilityRole="button"
								accessibilityLabel="Reduser mengde"
							>
								<Text style={styles.mengdeKnappTekst}>−</Text>
							</Pressable>
							<Text style={styles.mengdeVerdi}>
								{mengdeFormat(antall, produkt.enhet)}
							</Text>
							<Pressable
								onPress={() => endreAntall(1)}
								style={styles.mengdeKnapp}
								accessibilityRole="button"
								accessibilityLabel="Øk mengde"
							>
								<Text style={styles.mengdeKnappTekst}>+</Text>
							</Pressable>
						</View>

						{leggFeil ? <Text style={styles.feil}>{leggFeil}</Text> : null}
						{bekreftelse ? (
							<>
								<Text style={styles.bekreftelse}>{bekreftelse}</Text>
								<View style={styles.knapprad}>
									<Knapp
										tittel="Se handlekurven"
										variant="sekundaer"
										onPress={() => router.push("/kurv")}
										fullbredde
									/>
								</View>
							</>
						) : (
							<View style={styles.knapprad}>
								<Knapp
									tittel={leggerTil ? "Legger til..." : "Legg i handlekurv"}
									onPress={() => void leggIHandlekurv()}
									disabled={leggerTil}
									fullbredde
								/>
							</View>
						)}
					</>
				)}
			</Kort>

			{/* DETALJER (web-paritet: Selges av / Hentested / Pakket / Best før / Sporing) */}
			<SeksjonsTittel>Detaljer</SeksjonsTittel>
			<Kort style={styles.seksjonKort}>
				<View style={styles.detaljRad}>
					<Text style={styles.detaljEtikett}>Selges av</Text>
					<Text style={styles.detaljVerdi}>{selgesAv}</Text>
				</View>
				{parti.hentested ? (
					<View style={styles.detaljRad}>
						<Text style={styles.detaljEtikett}>Hentested</Text>
						<Text style={styles.detaljVerdi}>{parti.hentested}</Text>
					</View>
				) : null}
				{parti.hoste_pakkedato ? (
					<View style={styles.detaljRad}>
						<Text style={styles.detaljEtikett}>Pakket</Text>
						<Text style={styles.detaljVerdi}>
							{dato(parti.hoste_pakkedato)}
						</Text>
					</View>
				) : null}
				{parti.holdbarhet ? (
					<View style={styles.detaljRad}>
						<Text style={styles.detaljEtikett}>Best før</Text>
						<Text style={styles.detaljVerdi}>{dato(parti.holdbarhet)}</Text>
					</View>
				) : null}
				<View style={styles.sporKnappHolder}>
					<Knapp
						tittel="Spor varen"
						variant="sekundaer"
						onPress={() => router.push(`/sporing/${parti.sporings_id}`)}
					/>
				</View>
			</Kort>
		</SkjermSkall>
	);
}

function SeksjonsTittel({ children }: { children: string }) {
	return <Text style={styles.seksjonsTittel}>{children}</Text>;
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
	feilTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.display,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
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
	heroHolder: {
		position: "relative",
		marginBottom: 12,
	},
	heroBilde: {
		width: "100%",
		aspectRatio: 16 / 9,
		borderRadius: theme.radius.md,
		backgroundColor: theme.color.subtle,
	},
	heroPlaceholder: {
		alignItems: "center",
		justifyContent: "center",
		marginBottom: 12,
	},
	heroPlaceholderTekst: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		color: theme.color.textSecondary,
	},
	illustrasjonBadge: {
		position: "absolute",
		bottom: 8,
		left: 8,
		backgroundColor: theme.color.overlay,
		paddingHorizontal: 8,
		paddingVertical: 4,
		borderRadius: theme.radius.sm,
	},
	illustrasjonTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		color: theme.color.onPrimary,
	},
	produsentLenke: {
		minHeight: theme.touchTargetMin,
		justifyContent: "center",
	},
	produsentLinje: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.primary,
		fontWeight: theme.font.weight.semibold,
	},
	tittel: {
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
		marginBottom: 16,
	},
	beskrivelse: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		lineHeight: Math.round(
			theme.font.size.body * theme.font.lineHeight.relaxed,
		),
		marginBottom: 8,
	},
	seksjonsTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginTop: 24,
		marginBottom: 8,
	},
	seksjonKort: {
		marginTop: 4,
	},
	ingenAnmeldelser: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	anmeldelseRad: {
		paddingTop: 12,
		marginTop: 12,
		borderTopWidth: 1,
		borderTopColor: theme.color.border,
	},
	anmeldelseTopp: {
		flexDirection: "row",
		alignItems: "center",
		flexWrap: "wrap",
		gap: 8,
	},
	anmeldelseStjerne: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.ratingStar,
	},
	anmeldelseRating: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	anmeldelseDato: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
	anmeldelseTekst: {
		marginTop: 4,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		lineHeight: Math.round(
			theme.font.size.body * theme.font.lineHeight.relaxed,
		),
	},
	kompletteringsTekst: {
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	verifikasjonRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		gap: 12,
		paddingVertical: 8,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	verifikasjonTekstHolder: {
		flex: 1,
	},
	verifikasjonId: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		color: theme.color.textTertiary,
	},
	juridiskBlokk: {
		marginTop: 12,
		backgroundColor: theme.color.subtle,
	},
	juridiskEtikett: {
		fontWeight: theme.font.weight.semibold,
	},
	juridiskTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		lineHeight: Math.round(
			theme.font.size.small * theme.font.lineHeight.relaxed,
		),
	},
	kjopKort: {
		marginTop: 16,
	},
	prisRad: {
		flexDirection: "row",
		alignItems: "flex-end",
		gap: 12,
	},
	pris: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	forPris: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textTertiary,
		textDecorationLine: "line-through",
		paddingBottom: 2,
	},
	prisDetalj: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginTop: 4,
	},
	mengdeRad: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		marginTop: 16,
		marginBottom: 8,
	},
	mengdeKnapp: {
		width: theme.touchTargetMin,
		height: theme.touchTargetMin,
		borderRadius: theme.radius.md,
		borderWidth: 1,
		borderColor: theme.color.border,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: theme.color.surface,
	},
	mengdeKnappTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.h1,
		color: theme.color.primary,
		fontWeight: theme.font.weight.semibold,
	},
	mengdeVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.h2,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.semibold,
	},
	bekreftelse: {
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.success,
		fontWeight: theme.font.weight.medium,
	},
	detaljRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "flex-start",
		gap: 12,
		paddingVertical: 6,
	},
	detaljEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		flex: 1,
	},
	detaljVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
		flex: 2,
		textAlign: "right",
	},
	detaljVerdiVenstre: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
	sporKnappHolder: {
		marginTop: 12,
		alignItems: "flex-start",
	},
});
