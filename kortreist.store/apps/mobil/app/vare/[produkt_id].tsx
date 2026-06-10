// app/vare/[produkt_id].tsx — Vareside (M3-T03)
// Full vareside per byggebrief §2.B.3 + §8 + Kortreist_Sprak_og_UX_spec.md §1+§3+§7.
// Seksjoner i denne rekkefølgen: Hero → Opprinnelse → Sporbarhets-tidslinje →
// Signatur-segl → «Gård vs butikk»-tabell → Dokumentasjon-status →
// Næringsinnhold pr. 100 g → Om produktet → Allergener → Oppbevaring → Opprinnelse →
// Kjøtt-felt (hvis aktuelt) → Tilgjengelige partier → Mengdevelger →
// «Legg i handlekurv».

import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { Merkelapp } from "../../components/ui/Merkelapp";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { hentBilde } from "../../lib/pexels";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

type BildeMeta = {
	er_demo?: boolean;
	kilde?: string;
	fotograf?: string;
	fotograf_url?: string | null;
	lisens?: string;
};

type VelferdInfo = {
	flokk_storrelse?: number | null;
	beite_dager?: number | null;
	opphav_rase?: string | null;
	slaktested_avstand_km?: number | null;
	ute_aar_rundt?: boolean | null;
};

type ProduktDetalj = {
	id: string;
	navn: string;
	kategori: string;
	enhet: string;
	beskrivelse: string | null;
	opphavshistorie: string | null;
	bilde_url: string | null;
	bilde_meta: BildeMeta | null;
	naering: Record<string, number | null> | null;
	allergener: string[] | null;
	oppbevaring: string | null;
	opprinnelse: string | null;
	modning: string | null;
	rase: string | null;
	dyrevelferd: string | null;
	velferd: VelferdInfo | null;
	produsent: {
		id: string;
		navn: string;
		reko_ring: string | null;
		historie: string | null;
		bilde_url: string | null;
		medlem_siden: string | null;
		tags: string[] | null;
	} | null;
};

type PartiDetalj = {
	id: string;
	kvalitetsklasse: string;
	mengde_tilgjengelig: number;
	mengde_reservert: number;
	pris_grunnlag: number | null;
	sporings_id: string;
	hoste_pakkedato: string | null;
	holdbarhet: string | null;
	rescue_story: string | null;
	status: string;
};

type SporingspostKort = {
	id: string;
	sekvens: number;
	hendelse: string;
	tid_server: string;
	signatur: string | null;
};

const KATEGORI_ETIKETT: Record<string, string> = {
	gronnsaker: "Grønnsaker",
	frukt_baer: "Frukt & bær",
	egg: "Egg",
	honning: "Honning",
	fisk_sjomat: "Fisk & sjømat",
	kjott: "Kjøtt",
	meieri_ost: "Meieri & ost",
	bakst_korn: "Bakst & korn",
	syltetoy_konserves: "Syltetøy & konserves",
	drikke: "Drikke",
	palegg_spekevarer: "Pålegg & spekevarer",
	urter_krydder: "Urter & krydder",
	reddet_mat: "Reddet mat",
};

const NAERING_RAD: {
	nokkel: string;
	etikett: string;
	enhet: string;
	ekstraStil?: "indent";
}[] = [
	{ nokkel: "energi_kj", etikett: "Energi", enhet: "kJ" },
	{ nokkel: "energi_kcal", etikett: "Energi", enhet: "kcal" },
	{ nokkel: "fett", etikett: "Fett", enhet: "g" },
	{
		nokkel: "mettet_fett",
		etikett: "— hvorav mettede fettsyrer",
		enhet: "g",
		ekstraStil: "indent",
	},
	{ nokkel: "karbo", etikett: "Karbohydrater", enhet: "g" },
	{
		nokkel: "sukker",
		etikett: "— hvorav sukkerarter",
		enhet: "g",
		ekstraStil: "indent",
	},
	{ nokkel: "protein", etikett: "Protein", enhet: "g" },
	{ nokkel: "salt", etikett: "Salt", enhet: "g" },
];

function formaterPris(verdi: number | null): string {
	if (verdi === null) return "—";
	return `${Number(verdi).toFixed(2).replace(".", ",")} kr`;
}

function formaterDatoNorsk(iso: string | null): string {
	if (!iso) return "—";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	return d.toLocaleDateString("nb-NO", {
		year: "numeric",
		month: "long",
		day: "numeric",
	});
}

function formaterDatoKort(iso: string | null): string {
	if (!iso) return "—";
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return iso;
	return d.toLocaleDateString("nb-NO", {
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	});
}

function formaterNaering(
	verdi: number | null | undefined,
	enhet: string,
): string {
	if (verdi === null || verdi === undefined) return "—";
	const tall = Number(verdi);
	if (Number.isNaN(tall)) return "—";
	return `${tall.toFixed(1).replace(".", ",")} ${enhet}`;
}

function ledigMengde(parti: PartiDetalj): number {
	return (
		Number(parti.mengde_tilgjengelig) - Number(parti.mengde_reservert ?? 0)
	);
}

// Kompakt, lesbar partietikett (M3-T10, testrapport-funn #5):
// «Høstet 6. jun · 12 stk · klasse A» — aldri rå UUID.
function partiEtikett(parti: PartiDetalj, enhet: string): string {
	const deler: string[] = [];
	if (parti.hoste_pakkedato) {
		const d = new Date(parti.hoste_pakkedato);
		if (!Number.isNaN(d.getTime())) {
			deler.push(
				`Høstet ${d.toLocaleDateString("nb-NO", { day: "numeric", month: "short" })}`,
			);
		}
	}
	const ledig = ledigMengde(parti);
	const ledigTekst = Number.isInteger(ledig)
		? String(ledig)
		: ledig.toFixed(1).replace(".", ",");
	deler.push(`${ledigTekst} ${enhet}`);
	const badge = klassebadge(parti.kvalitetsklasse);
	deler.push(
		badge.tekst === "Reddet"
			? "reddet"
			: badge.tekst.replace("Klasse", "klasse"),
	);
	return deler.join(" · ");
}

function klassebadge(klasse: string): {
	tekst: string;
	variant: "verifisert" | "klasse2";
} {
	if (klasse === "E" || klasse === "2_ukurant") {
		return { tekst: "Reddet", variant: "klasse2" };
	}
	if (klasse === "A" || klasse === "1_kurant") {
		return { tekst: "Klasse A", variant: "verifisert" };
	}
	if (klasse === "B") {
		return { tekst: "Klasse B", variant: "verifisert" };
	}
	return { tekst: klasse, variant: "verifisert" };
}

export default function VareSkjerm() {
	const params = useLocalSearchParams<{ produkt_id: string }>();
	const produktId = String(params.produkt_id ?? "");

	const [produkt, setProdukt] = useState<ProduktDetalj | null>(null);
	const [partier, setPartier] = useState<PartiDetalj[]>([]);
	const [sporingsposter, setSporingsposter] = useState<SporingspostKort[]>([]);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [valgtPartiId, setValgtPartiId] = useState<string | null>(null);
	const [mengde, setMengde] = useState<number>(1);
	const [leggerTil, setLeggerTil] = useState(false);
	const [leggFeil, setLeggFeil] = useState<string | null>(null);
	const [bekreftelse, setBekreftelse] = useState<string | null>(null);
	const [pexelsBilde, setPexelsBilde] = useState<string | null>(null);
	const [velferdApen, setVelferdApen] = useState<boolean>(false);

	const lastVare = useCallback(async () => {
		setLaster(true);
		setFeil(null);

		const { data: produktData, error: produktFeil } = await supabase
			.from("produkt")
			.select(
				"id, navn, kategori, enhet, beskrivelse, opphavshistorie, bilde_url, bilde_meta, " +
					"naering, allergener, oppbevaring, opprinnelse, modning, rase, dyrevelferd, velferd, " +
					"produsent:produsent_id (id, navn, reko_ring, historie, bilde_url, medlem_siden, tags)",
			)
			.eq("id", produktId)
			.maybeSingle();

		if (produktFeil) {
			setLaster(false);
			setFeil(
				`Kunne ikke laste varen: ${produktFeil.message}. Trykk Prøv igjen.`,
			);
			return;
		}
		if (!produktData) {
			setLaster(false);
			setFeil("Fant ikke varen. Den kan ha blitt fjernet.");
			return;
		}

		const p = produktData as unknown as ProduktDetalj;
		setProdukt(p);

		const { data: partiData, error: partiFeil } = await supabase
			.from("parti")
			.select(
				"id, kvalitetsklasse, mengde_tilgjengelig, mengde_reservert, pris_grunnlag, " +
					"sporings_id, hoste_pakkedato, holdbarhet, rescue_story, status",
			)
			.eq("produkt_id", produktId)
			.eq("status", "pakket")
			.order("hoste_pakkedato", { ascending: false, nullsFirst: false });

		if (partiFeil) {
			setLaster(false);
			setFeil(
				`Kunne ikke laste partier: ${partiFeil.message}. Trykk Prøv igjen.`,
			);
			return;
		}
		const partiListe = (partiData as unknown as PartiDetalj[]) ?? [];
		setPartier(partiListe);

		// Velg første parti med ledig mengde som default.
		const forste = partiListe.find((p2) => ledigMengde(p2) > 0);
		if (forste) {
			setValgtPartiId(forste.id);
			setMengde(1);
		} else {
			setValgtPartiId(null);
		}

		// Hent sporingsposter for første parti (sporings_id) for tidslinje.
		if (partiListe.length > 0) {
			const sporingsId = partiListe[0].sporings_id;
			const { data: postData } = await supabase
				.from("sporingspost")
				.select("id, sekvens, hendelse, tid_server, signatur")
				.eq("qr_ref", sporingsId)
				.order("sekvens", { ascending: true });
			setSporingsposter((postData as unknown as SporingspostKort[]) ?? []);
		} else {
			setSporingsposter([]);
		}

		setLaster(false);
	}, [produktId]);

	useEffect(() => {
		if (!produktId) {
			setLaster(false);
			setFeil("Mangler produkt-ID i URL.");
			return;
		}
		void lastVare();
	}, [produktId, lastVare]);

	// Hent illustrasjonsfoto fra Pexels basert på produktnavn. Eksisterende
	// produkt.bilde_url har forrang (settes som hero direkte).
	useEffect(() => {
		if (!produkt) return;
		if (produkt.bilde_url) {
			setPexelsBilde(null);
			return;
		}
		let avbrutt = false;
		void (async () => {
			const url = await hentBilde(produkt.navn);
			if (!avbrutt) setPexelsBilde(url);
		})();
		return () => {
			avbrutt = true;
		};
	}, [produkt]);

	const valgtParti = useMemo<PartiDetalj | null>(() => {
		if (!valgtPartiId) return null;
		return partier.find((p) => p.id === valgtPartiId) ?? null;
	}, [valgtPartiId, partier]);

	const valgtLedig = valgtParti ? ledigMengde(valgtParti) : 0;

	function endreMengde(delta: number) {
		const nyMengde = mengde + delta;
		if (nyMengde < 1) {
			setMengde(1);
			return;
		}
		if (valgtParti && nyMengde > valgtLedig) {
			setMengde(valgtLedig);
			setLeggFeil(
				`Bare ${valgtLedig} ${produkt?.enhet ?? "enhet"} ledig av valgt parti.`,
			);
			return;
		}
		setLeggFeil(null);
		setMengde(nyMengde);
	}

	async function leggIHandlekurv() {
		if (!valgtParti) {
			setLeggFeil("Velg et parti først.");
			return;
		}
		if (mengde < 1) {
			setLeggFeil("Mengde må være minst 1.");
			return;
		}
		if (mengde > valgtLedig) {
			setLeggFeil(
				`Bare ${valgtLedig} ${produkt?.enhet ?? "enhet"} ledig av valgt parti.`,
			);
			return;
		}
		setLeggerTil(true);
		setLeggFeil(null);
		setBekreftelse(null);
		const { error } = await supabase.rpc("legg_i_kurv", {
			p_parti_id: valgtParti.id,
			p_mengde: mengde,
		});
		setLeggerTil(false);
		if (error) {
			setLeggFeil(`Kunne ikke legge i handlekurv: ${error.message}.`);
			return;
		}
		setBekreftelse(
			`Lagt i handlekurv: ${produkt?.navn ?? "vare"} (${mengde} ${produkt?.enhet ?? ""}).`,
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

	if (feil || !produkt) {
		return (
			<SkjermSkall>
				<Text style={styles.tittel}>Vare</Text>
				<Text style={styles.feil}>{feil ?? "Ukjent feil."}</Text>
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

	const kategoriEtikett =
		KATEGORI_ETIKETT[produkt.kategori] ?? produkt.kategori;
	const erKjott = produkt.kategori === "kjott";
	const stedTekst = produkt.produsent?.reko_ring ?? "Lokasjon ikke oppgitt";

	// Bruk første parti som referansepunkt for tidslinje og signatur (per ordrefil).
	const refParti = partier[0] ?? null;
	const refSporingsId = refParti?.sporings_id ?? null;
	const refHostedato = refParti?.hoste_pakkedato ?? null;
	const erPakket = refParti?.status === "pakket";
	const erTransport =
		refParti?.status === "i_transport" || refParti?.status === "levert";
	const erLevert = refParti?.status === "levert";

	return (
		<SkjermSkall>
			{/* 1. HERO — bilde + navn + produsent + sted */}
			<View style={styles.hero}>
				{produkt.bilde_url || pexelsBilde ? (
					<View style={styles.heroBildeHolder}>
						<Image
							source={{ uri: produkt.bilde_url ?? pexelsBilde ?? "" }}
							style={styles.heroBilde}
							resizeMode="cover"
							accessibilityLabel={`Bilde av ${produkt.navn}`}
						/>
						{produkt.bilde_meta?.er_demo === true ? (
							<View
								style={styles.demoBadge}
								accessibilityLabel={`Illustrasjonsfoto — ${produkt.bilde_meta?.fotograf ?? "Ukjent"} via Pexels`}
							>
								<Text style={styles.demoBadgeTekst}>
									Illustrasjonsfoto — {produkt.bilde_meta?.fotograf ?? "Ukjent"}{" "}
									via Pexels
								</Text>
							</View>
						) : null}
					</View>
				) : (
					<View style={[styles.heroBilde, styles.heroBildePlaceholder]}>
						<Text style={styles.bildePlaceholderTekst}>Illustrasjonsfoto</Text>
					</View>
				)}
				<Text style={styles.produktNavn}>{produkt.navn}</Text>
				<Pressable
					onPress={() =>
						produkt.produsent
							? router.push(`/bonde/${produkt.produsent.id}`)
							: undefined
					}
					accessibilityRole="link"
					accessibilityLabel={`Om produsenten ${produkt.produsent?.navn ?? ""}`}
				>
					<Text style={styles.produsentLinje}>
						<Text style={styles.produsentEtikett}>Produsent: </Text>
						<Text style={styles.produsentNavn}>
							{produkt.produsent?.navn ?? "Ukjent produsent"}
						</Text>
						<Text style={styles.produsentSted}>
							{stedTekst ? ` · ${stedTekst}` : ""}
						</Text>
					</Text>
				</Pressable>
				<View style={styles.merkerad}>
					<Merkelapp tekst={kategoriEtikett} variant="verifisert" />
				</View>
			</View>

			{/* 2. OPPRINNELSE-BLOKK */}
			<SeksjonsTittel>Opprinnelse</SeksjonsTittel>
			<Kort style={styles.seksjonKort}>
				<TekstRad etikett="Gård" verdi={produkt.produsent?.navn ?? "—"} />
				<TekstRad etikett="Kommune / sted" verdi={stedTekst} />
				<TekstRad etikett="Avstand" verdi="Lokasjon vises i kart i M4" />
				{produkt.produsent?.medlem_siden ? (
					<TekstRad
						etikett="Produsent hos Kortreist siden"
						verdi={new Date(produkt.produsent.medlem_siden)
							.getFullYear()
							.toString()}
					/>
				) : null}
			</Kort>

			{/* 3. SPORBARHETS-TIDSLINJE */}
			<SeksjonsTittel>Sporbarhet</SeksjonsTittel>
			<Kort style={styles.seksjonKort}>
				<View style={styles.tidslinjeRad}>
					<TidslinjePunkt
						etikett="Høstet/pakket"
						aktiv={erPakket || erTransport || erLevert}
						dato={formaterDatoKort(refHostedato)}
					/>
					<View style={styles.tidslinjeStrek} />
					<TidslinjePunkt
						etikett="Underveis"
						aktiv={erTransport || erLevert}
						dato={erTransport ? "i_transport" : "—"}
					/>
					<View style={styles.tidslinjeStrek} />
					<TidslinjePunkt
						etikett="Levert"
						aktiv={erLevert}
						dato={erLevert ? "levert" : "—"}
					/>
				</View>
				{refSporingsId ? (
					<View style={styles.sporKnappHolder}>
						<Knapp
							tittel="Spor varen"
							variant="sekundaer"
							onPress={() => router.push(`/sporing/${refSporingsId}`)}
						/>
					</View>
				) : null}
			</Kort>

			{/* 4. SIGNATUR-SEGL */}
			{refHostedato && produkt.produsent ? (
				<Kort style={styles.seglKort}>
					<Text style={styles.seglTittel}>Signatur</Text>
					<Text style={styles.seglTekst}>
						Pakket og signert av {produkt.produsent.navn} —{" "}
						{formaterDatoNorsk(refHostedato)}
					</Text>
					<View style={styles.merkerad}>
						<Merkelapp tekst="✓ Verifisert" variant="verifisert" />
					</View>
				</Kort>
			) : null}

			{/* 5. «GÅRD VS BUTIKK»-TABELL */}
			<SeksjonsTittel>Gård vs butikk</SeksjonsTittel>
			<Kort style={styles.seksjonKort}>
				<GardVsButikkRad
					sporsmal="Hvor er varen nå?"
					gard={`På ${produkt.produsent?.navn ?? "gården"}`}
					butikk="I lager hos kjede"
				/>
				<GardVsButikkRad
					sporsmal="Når høstet?"
					gard={formaterDatoNorsk(refHostedato)}
					butikk="Ofte ukjent"
				/>
				<GardVsButikkRad
					sporsmal="Etterbehandling?"
					gard="Ingen"
					butikk="Vasket og pakket"
				/>
				<GardVsButikkRad
					sporsmal="Kvalitetskriterium?"
					gard="Smak og friskhet"
					butikk="Utseende (klasse I)"
				/>
			</Kort>

			{/* 6. DOKUMENTASJON-STATUS */}
			<Kort style={styles.dokKort}>
				<Text style={styles.dokTekst}>
					{sporingsposter.length > 0
						? `✓ Hendelse A signert (${sporingsposter.length} ledd i kjeden)`
						: "Hendelse A: venter på sporing"}
				</Text>
			</Kort>

			{/* 7. NÆRINGSINNHOLD PR. 100 G */}
			<SeksjonsTittel>Næringsinnhold pr. 100 g</SeksjonsTittel>
			<Kort style={styles.seksjonKort}>
				{NAERING_RAD.map((rad) => (
					<View
						key={rad.nokkel}
						style={[
							styles.naeringRad,
							rad.ekstraStil === "indent" ? styles.naeringIndent : null,
						]}
					>
						<Text
							style={[
								styles.naeringEtikett,
								rad.ekstraStil === "indent"
									? styles.naeringEtikettKursiv
									: null,
							]}
						>
							{rad.etikett}
						</Text>
						<Text style={styles.naeringVerdi}>
							{formaterNaering(
								produkt.naering?.[rad.nokkel] ?? null,
								rad.enhet,
							)}
						</Text>
					</View>
				))}
			</Kort>

			{/* 8. OM PRODUKTET */}
			{produkt.beskrivelse || produkt.opphavshistorie ? (
				<>
					<SeksjonsTittel>Om produktet</SeksjonsTittel>
					<Kort style={styles.seksjonKort}>
						<Text style={styles.brodTekst}>
							{produkt.beskrivelse ??
								produkt.opphavshistorie ??
								"Ingen beskrivelse."}
						</Text>
					</Kort>
				</>
			) : null}

			{/* ALLERGENER */}
			{produkt.allergener && produkt.allergener.length > 0 ? (
				<>
					<SeksjonsTittel>Allergener</SeksjonsTittel>
					<Kort style={styles.seksjonKort}>
						<Text style={styles.brodTekst}>
							{produkt.allergener.join(", ")}
						</Text>
					</Kort>
				</>
			) : null}

			{/* OPPBEVARING */}
			{produkt.oppbevaring ? (
				<>
					<SeksjonsTittel>Oppbevaring</SeksjonsTittel>
					<Kort style={styles.seksjonKort}>
						<Text style={styles.brodTekst}>{produkt.oppbevaring}</Text>
					</Kort>
				</>
			) : null}

			{/* OPPRINNELSE (tekst) */}
			{produkt.opprinnelse ? (
				<>
					<SeksjonsTittel>Opprinnelse</SeksjonsTittel>
					<Kort style={styles.seksjonKort}>
						<Text style={styles.brodTekst}>{produkt.opprinnelse}</Text>
					</Kort>
				</>
			) : null}

			{/* KJØTT: VELFERD OG FLOKK — kun for kategori=kjott. Relativ framing.
			    Levende dyr (illustrasjonsfoto), ikke skåret kjøtt eller EUROP-klasse. */}
			{erKjott ? (
				<>
					<SeksjonsTittel>Velferd og flokk</SeksjonsTittel>
					<Kort style={styles.seksjonKort}>
						<Image
							source={velgVelferdsBilde(produkt)}
							style={styles.velferdBilde}
							resizeMode="cover"
							accessibilityLabel="Levende dyr — illustrasjonsfoto"
						/>
						<Text style={styles.velferdCaption}>
							Levende dyr — illustrasjonsfoto
						</Text>

						{produkt.modning ? (
							<TekstRad etikett="Modning" verdi={produkt.modning} />
						) : null}
						{produkt.rase ? (
							<TekstRad etikett="Rase" verdi={produkt.rase} />
						) : null}
						{produkt.dyrevelferd ? (
							<TekstRad etikett="Dyrevelferd" verdi={produkt.dyrevelferd} />
						) : null}

						{produkt.velferd?.flokk_storrelse != null ? (
							<TekstRad
								etikett="Flokk"
								verdi={`${produkt.velferd.flokk_storrelse} dyr`}
							/>
						) : null}
						{produkt.velferd?.beite_dager != null ? (
							<TekstRad
								etikett="Beite"
								verdi={`${produkt.velferd.beite_dager} dager pr år`}
							/>
						) : null}
						{produkt.velferd?.slaktested_avstand_km != null ? (
							<TekstRad
								etikett="Slaktested"
								verdi={`${produkt.velferd.slaktested_avstand_km} km fra gården`}
							/>
						) : null}
						{produkt.velferd?.ute_aar_rundt != null ? (
							<TekstRad
								etikett="Ute hele året"
								verdi={produkt.velferd.ute_aar_rundt ? "Ja" : "Nei"}
							/>
						) : null}

						<Pressable
							onPress={() => setVelferdApen(!velferdApen)}
							style={styles.velferdToggle}
							accessibilityRole="button"
							accessibilityLabel={
								velferdApen
									? "Skjul detaljer om slakteprosess"
									: "Se mer om slakteprosess"
							}
						>
							<Text style={styles.velferdToggleTekst}>
								{velferdApen ? "Skjul detaljer" : "Se mer"}
							</Text>
						</Pressable>
						{velferdApen ? (
							<View style={styles.velferdDetaljer}>
								<Text style={styles.velferdDetaljerTittel}>Slakteprosess</Text>
								<Text style={styles.velferdDetaljerTekst}>
									Slakting skjer ved nærmeste godkjente gårdsslakteri, med ro
									før avliving. Dyret transporteres så kort vei som mulig for å
									unngå stress. Modning skjer i kontrollerte temperatur- forhold
									for å sikre smak og mørhet. Kortreist viser kun relative
									velferdsfakta — vi rangerer ikke etter EUROP-klasse.
								</Text>
							</View>
						) : null}
					</Kort>
				</>
			) : null}

			{/* TILGJENGELIGE PARTIER */}
			<SeksjonsTittel>Tilgjengelige partier</SeksjonsTittel>
			{partier.length === 0 ? (
				<Kort style={styles.seksjonKort}>
					<Text style={styles.tom}>Ingen partier tilgjengelig akkurat nå.</Text>
				</Kort>
			) : (
				partier.map((p) => {
					const ledig = ledigMengde(p);
					const badge = klassebadge(p.kvalitetsklasse);
					const etikett = partiEtikett(p, produkt.enhet);
					const erValgt = p.id === valgtPartiId;
					const erUtsolgt = ledig <= 0;
					return (
						<Pressable
							key={p.id}
							onPress={() => {
								if (erUtsolgt) return;
								setValgtPartiId(p.id);
								setMengde(1);
								setLeggFeil(null);
							}}
							disabled={erUtsolgt}
							accessibilityRole="button"
							accessibilityLabel={
								erUtsolgt
									? `Parti ${etikett} — utsolgt`
									: `Velg parti: ${etikett}`
							}
						>
							<Kort
								style={[
									styles.partiKort,
									erValgt ? styles.partiKortValgt : null,
								]}
							>
								<Text style={styles.partiTittel}>{etikett}</Text>
								<View style={styles.partiRad}>
									<Merkelapp tekst={badge.tekst} variant={badge.variant} />
									{erUtsolgt ? (
										<Merkelapp tekst="Utsolgt" variant="advarsel" />
									) : null}
								</View>
								<View style={styles.partiRad}>
									<Text style={styles.partiEtikett}>Pris</Text>
									<Text style={styles.partiVerdi}>
										{formaterPris(p.pris_grunnlag)} / {produkt.enhet}
									</Text>
								</View>
								<View style={styles.partiRad}>
									<Text style={styles.partiEtikett}>Ledig</Text>
									<Text style={styles.partiVerdi}>
										{Number(ledig).toFixed(3)} {produkt.enhet}
									</Text>
								</View>
								{p.hoste_pakkedato ? (
									<View style={styles.partiRad}>
										<Text style={styles.partiEtikett}>Pakket</Text>
										<Text style={styles.partiVerdi}>
											{formaterDatoKort(p.hoste_pakkedato)}
										</Text>
									</View>
								) : null}
								{p.rescue_story ? (
									<View style={styles.rescueHolder}>
										<Text style={styles.rescueEtikett}>Reddet fordi:</Text>
										<Text style={styles.rescueTekst}>{p.rescue_story}</Text>
									</View>
								) : null}
							</Kort>
						</Pressable>
					);
				})
			)}

			{/* MENGDEVELGER + LEGG I HANDLEKURV */}
			{valgtParti && valgtLedig > 0 ? (
				<Kort style={styles.kjopKort}>
					<Text style={styles.kjopTittel}>Mengde</Text>
					<View style={styles.mengdeRad}>
						<Pressable
							onPress={() => endreMengde(-1)}
							style={styles.mengdeKnapp}
							accessibilityRole="button"
							accessibilityLabel="Reduser mengde"
						>
							<Text style={styles.mengdeKnappTekst}>−</Text>
						</Pressable>
						<Text style={styles.mengdeVerdi}>
							{mengde} {produkt.enhet}
						</Text>
						<Pressable
							onPress={() => endreMengde(1)}
							style={styles.mengdeKnapp}
							accessibilityRole="button"
							accessibilityLabel="Øk mengde"
						>
							<Text style={styles.mengdeKnappTekst}>+</Text>
						</Pressable>
					</View>
					<Text style={styles.kjopMaks}>
						Maks {valgtLedig.toFixed(3)} {produkt.enhet} av valgt parti
					</Text>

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
				</Kort>
			) : (
				<Kort style={styles.kjopKort}>
					<Text style={styles.tom}>
						Ingen partier ledig for kjøp akkurat nå.
					</Text>
				</Kort>
			)}
		</SkjermSkall>
	);
}

// Velg illustrasjonsfoto for kjøtt-velferd basert på produkt-data.
// Fallback til storfe-beite hvis vi ikke kan velge spesifikt fra rase/dyrevelferd-tekst.
function velgVelferdsBilde(p: ProduktDetalj) {
	const t =
		`${p.rase ?? ""} ${p.dyrevelferd ?? ""} ${p.navn ?? ""}`.toLowerCase();
	let fil = "storfe-beite.jpg";
	if (t.includes("kylling") || t.includes("høne") || t.includes("hone")) {
		fil = "honer-frittgaaende.jpg";
	} else if (t.includes("gris") || t.includes("svin")) {
		fil = "gris-utmark.jpg";
	}
	return { uri: `./assets/seed/velferd/${fil}` };
}

function SeksjonsTittel({ children }: { children: string }) {
	return <Text style={styles.seksjonsTittel}>{children}</Text>;
}

function TekstRad({ etikett, verdi }: { etikett: string; verdi: string }) {
	return (
		<View style={styles.tekstRad}>
			<Text style={styles.tekstEtikett}>{etikett}</Text>
			<Text style={styles.tekstVerdi}>{verdi}</Text>
		</View>
	);
}

function TidslinjePunkt({
	etikett,
	aktiv,
	dato,
}: {
	etikett: string;
	aktiv: boolean;
	dato: string;
}) {
	return (
		<View style={styles.tidslinjePunkt}>
			<View
				style={[
					styles.tidslinjeSirkel,
					aktiv ? styles.tidslinjeSirkelAktiv : null,
				]}
			>
				<Text
					style={[
						styles.tidslinjeSirkelTekst,
						aktiv ? styles.tidslinjeSirkelTekstAktiv : null,
					]}
				>
					{aktiv ? "✓" : "•"}
				</Text>
			</View>
			<Text style={styles.tidslinjeEtikett}>{etikett}</Text>
			<Text style={styles.tidslinjeDato}>{dato}</Text>
		</View>
	);
}

function GardVsButikkRad({
	sporsmal,
	gard,
	butikk,
}: {
	sporsmal: string;
	gard: string;
	butikk: string;
}) {
	return (
		<View style={styles.gvbRadHolder}>
			<Text style={styles.gvbSporsmal}>{sporsmal}</Text>
			<View style={styles.gvbVerdiRad}>
				<View style={styles.gvbKolonne}>
					<Text style={styles.gvbKolonneEtikett}>Gård</Text>
					<Text style={styles.gvbKolonneVerdi}>{gard}</Text>
				</View>
				<View style={styles.gvbKolonne}>
					<Text style={styles.gvbKolonneEtikett}>Butikk</Text>
					<Text style={styles.gvbKolonneVerdiSvak}>{butikk}</Text>
				</View>
			</View>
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
	feil: {
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	knapprad: {
		marginTop: 16,
	},
	hero: {
		marginBottom: 8,
	},
	heroBildeHolder: {
		position: "relative",
		marginBottom: 12,
	},
	heroBilde: {
		width: "100%",
		aspectRatio: 16 / 9,
		borderRadius: theme.radius.md,
		backgroundColor: theme.color.subtle,
		marginBottom: 12,
	},
	heroBildePlaceholder: {
		alignItems: "center",
		justifyContent: "center",
	},
	bildePlaceholderTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
	demoBadge: {
		position: "absolute",
		top: 8,
		right: 8,
		backgroundColor: theme.color.overlay,
		paddingHorizontal: 8,
		paddingVertical: 4,
		borderRadius: theme.radius.sm,
		maxWidth: "70%",
	},
	demoBadgeTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		color: theme.color.onPrimary,
	},
	velferdBilde: {
		width: "100%",
		aspectRatio: 16 / 9,
		borderRadius: theme.radius.md,
		backgroundColor: theme.color.subtle,
		marginBottom: 6,
	},
	velferdCaption: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		color: theme.color.textTertiary,
		fontStyle: "italic",
		marginBottom: 12,
	},
	velferdToggle: {
		marginTop: 12,
		paddingVertical: 8,
	},
	velferdToggleTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.primary,
		fontWeight: theme.font.weight.semibold,
	},
	velferdDetaljer: {
		marginTop: 8,
		padding: 12,
		backgroundColor: theme.color.subtle,
		borderRadius: theme.radius.sm,
	},
	velferdDetaljerTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.semibold,
		marginBottom: 4,
	},
	velferdDetaljerTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		lineHeight: Math.round(
			theme.font.size.small * theme.font.lineHeight.relaxed,
		),
	},
	produktNavn: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	produsentLinje: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	produsentEtikett: {
		color: theme.color.textSecondary,
	},
	produsentNavn: {
		color: theme.color.primary,
		fontWeight: theme.font.weight.semibold,
	},
	produsentSted: {
		color: theme.color.textSecondary,
	},
	merkerad: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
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
	tekstRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "flex-start",
		paddingVertical: 6,
		gap: 12,
	},
	tekstEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		flex: 1,
	},
	tekstVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
		flex: 2,
		textAlign: "right",
	},
	tidslinjeRad: {
		flexDirection: "row",
		alignItems: "flex-start",
		justifyContent: "space-between",
		marginVertical: 8,
	},
	tidslinjePunkt: {
		alignItems: "center",
		flex: 1,
	},
	tidslinjeSirkel: {
		width: 32,
		height: 32,
		borderRadius: 16,
		backgroundColor: theme.color.subtle,
		borderWidth: 2,
		borderColor: theme.color.border,
		alignItems: "center",
		justifyContent: "center",
		marginBottom: 6,
	},
	tidslinjeSirkelAktiv: {
		backgroundColor: theme.color.primary,
		borderColor: theme.color.primary,
	},
	tidslinjeSirkelTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textTertiary,
	},
	tidslinjeSirkelTekstAktiv: {
		color: theme.color.onPrimary,
		fontWeight: theme.font.weight.semibold,
	},
	tidslinjeStrek: {
		height: 2,
		backgroundColor: theme.color.border,
		flex: 0.4,
		marginTop: 15,
	},
	tidslinjeEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
		textAlign: "center",
	},
	tidslinjeDato: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		color: theme.color.textTertiary,
		marginTop: 2,
		textAlign: "center",
	},
	sporKnappHolder: {
		marginTop: 12,
		alignItems: "flex-start",
	},
	seglKort: {
		marginTop: 16,
		backgroundColor: theme.color.subtle,
	},
	seglTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 6,
	},
	seglTekst: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.body,
		fontStyle: "italic",
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	gvbRadHolder: {
		paddingVertical: 8,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	gvbSporsmal: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	gvbVerdiRad: {
		flexDirection: "row",
		gap: 16,
	},
	gvbKolonne: {
		flex: 1,
	},
	gvbKolonneEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	gvbKolonneVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.primary,
		fontWeight: theme.font.weight.medium,
	},
	gvbKolonneVerdiSvak: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textTertiary,
	},
	dokKort: {
		marginTop: 12,
		backgroundColor: theme.color.verifisertBg,
	},
	dokTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.verifisertText,
		fontWeight: theme.font.weight.medium,
	},
	naeringRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		paddingVertical: 6,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	naeringIndent: {
		paddingLeft: 16,
	},
	naeringEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
	},
	naeringEtikettKursiv: {
		fontStyle: "italic",
		color: theme.color.textSecondary,
	},
	naeringVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
	brodTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		lineHeight: Math.round(
			theme.font.size.body * theme.font.lineHeight.relaxed,
		),
	},
	partiKort: {
		marginTop: 8,
		borderWidth: 1,
		borderColor: "transparent",
	},
	partiKortValgt: {
		borderColor: theme.color.primary,
	},
	partiTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.semibold,
		marginBottom: 4,
	},
	partiRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "center",
		paddingVertical: 4,
	},
	partiEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	partiVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
	rescueHolder: {
		marginTop: 8,
		padding: 8,
		backgroundColor: theme.color.badgeKlasse2Bg,
		borderRadius: theme.radius.sm,
	},
	rescueEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.badgeKlasse2Text,
		fontWeight: theme.font.weight.semibold,
	},
	rescueTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		marginTop: 2,
	},
	kjopKort: {
		marginTop: 24,
		marginBottom: 24,
	},
	kjopTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	mengdeRad: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		marginVertical: 8,
	},
	mengdeKnapp: {
		width: 44,
		height: 44,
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
	kjopMaks: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginTop: 4,
	},
	bekreftelse: {
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.success,
		fontWeight: theme.font.weight.medium,
	},
	tom: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
});
