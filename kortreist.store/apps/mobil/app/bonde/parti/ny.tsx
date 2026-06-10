// app/bonde/parti/ny.tsx — M3-T05: 2-stegs Pakk og signer-flyt.
// Steg 1: Velg eksisterende produkt eller opprett nytt (kanoniske kategorier).
// Steg 2: Velg klasse A/B/E + mengde, pris, temp_sone, signatur, rescue_story (E).
// Kaller RPC pakk_signer_hendelse_a_v2 fra supabase/migrations/0011.

import type { TablesInsert } from "@kortreist/core/domene";
import { router } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
	Image,
	Pressable,
	StyleSheet,
	Text,
	TextInput,
	View,
} from "react-native";
import { Knapp } from "../../../components/ui/Knapp";
import { Kort } from "../../../components/ui/Kort";
import { SkjermSkall } from "../../../components/ui/SkjermSkall";
import { TekstFelt } from "../../../components/ui/TekstFelt";
import { hentGjeldendeBruker } from "../../../lib/auth";
import {
	type FotoResultat,
	taBildeMedRammeguide,
	velgFraGalleri,
} from "../../../lib/foto";
import { qrUrlFraSporingsId } from "../../../lib/qr";
import { supabase } from "../../../lib/supabase";
import { theme } from "../../../theme";

type ProduktRad = {
	id: string;
	navn: string;
	kategori: string;
	enhet: string;
};

type Kvalitetsklasse = "A" | "B" | "E";
type TempSone = "ambient" | "kjøl" | "frys";

type KanoniskKategori =
	| "gronnsaker"
	| "frukt_baer"
	| "egg"
	| "honning"
	| "fisk_sjomat"
	| "kjott"
	| "meieri_ost"
	| "bakst_korn"
	| "syltetoy_konserves"
	| "drikke"
	| "palegg_spekevarer"
	| "urter_krydder"
	| "reddet_mat";

type Enhet = "kg" | "stk" | "l" | "ml" | "g";

type Kvittering = {
	parti_id: string;
	sporings_id: string;
	sporingspost_id: string;
	haccp_id: string;
	salgsbilag_id: string;
	qr_url: string;
};

const KATEGORIER: { verdi: KanoniskKategori; etikett: string }[] = [
	{ verdi: "gronnsaker", etikett: "Grønnsaker" },
	{ verdi: "frukt_baer", etikett: "Frukt & bær" },
	{ verdi: "egg", etikett: "Egg" },
	{ verdi: "honning", etikett: "Honning" },
	{ verdi: "fisk_sjomat", etikett: "Fisk & sjømat" },
	{ verdi: "kjott", etikett: "Kjøtt" },
	{ verdi: "meieri_ost", etikett: "Meieri & ost" },
	{ verdi: "bakst_korn", etikett: "Bakst & korn" },
	{ verdi: "syltetoy_konserves", etikett: "Syltetøy & konserves" },
	{ verdi: "drikke", etikett: "Drikke" },
	{ verdi: "palegg_spekevarer", etikett: "Pålegg & spekevarer" },
	{ verdi: "urter_krydder", etikett: "Urter & krydder" },
	{ verdi: "reddet_mat", etikett: "Reddet mat" },
];

const ENHETER: { verdi: Enhet; etikett: string }[] = [
	{ verdi: "kg", etikett: "kg" },
	{ verdi: "stk", etikett: "stk" },
	{ verdi: "l", etikett: "l" },
	{ verdi: "ml", etikett: "ml" },
	{ verdi: "g", etikett: "g" },
];

const TEMP_SONER: { verdi: TempSone; etikett: string }[] = [
	{ verdi: "ambient", etikett: "Ambient" },
	{ verdi: "kjøl", etikett: "Kjøl" },
	{ verdi: "frys", etikett: "Frys" },
];

const KLASSER: {
	verdi: Kvalitetsklasse;
	etikett: string;
	beskrivelse: string;
}[] = [
	{ verdi: "A", etikett: "Prima", beskrivelse: "Førsteklasses vare." },
	{
		verdi: "B",
		etikett: "Avvik",
		beskrivelse: "Mindre avvik i form eller størrelse.",
	},
	{
		verdi: "E",
		etikett: "Reddet",
		beskrivelse: "Reddet mat — krever begrunnelse.",
	},
];

// V3-T03: sertifiseringsordninger. 'ingen' er kun et UI-valg (lagres ikke).
// DB-constraint: ordning in ('debio','nyt_norge','beskyttet_betegnelse','ksl','annet').
const SERT_ORDNINGER: { verdi: string; etikett: string }[] = [
	{ verdi: "ingen", etikett: "Ingen" },
	{ verdi: "debio", etikett: "Debio" },
	{ verdi: "nyt_norge", etikett: "Nyt Norge" },
	{ verdi: "beskyttet_betegnelse", etikett: "Beskyttet betegnelse" },
	{ verdi: "ksl", etikett: "KSL" },
	{ verdi: "annet", etikett: "Annet" },
];

export default function NyttPartiSkjema() {
	// Produkt-liste + valg
	const [produsentId, setProdusentId] = useState<string | null>(null);
	const [produkter, setProdukter] = useState<ProduktRad[]>([]);
	const [lasterProdukter, setLasterProdukter] = useState(true);
	const [lasterProdukterFeil, setLasterProdukterFeil] = useState<string | null>(
		null,
	);
	const [produktId, setProduktId] = useState<string | null>(null);
	// M3-T09: søkbar + kategori-gruppert produktvelger (ikke flat radio-liste).
	const [produktSok, setProduktSok] = useState("");
	const [aapneKategorier, setAapneKategorier] = useState<string[]>([]);

	// Nytt-produkt skjema
	const [visNyttProduktSkjema, setVisNyttProduktSkjema] = useState(false);
	const [npNavn, setNpNavn] = useState("");
	const [npKategori, setNpKategori] = useState<KanoniskKategori>("gronnsaker");
	const [npEnhet, setNpEnhet] = useState<Enhet>("kg");
	const [npBeskrivelse, setNpBeskrivelse] = useState("");
	const [npOppbevaring, setNpOppbevaring] = useState("");
	const [npOpprinnelse, setNpOpprinnelse] = useState("");
	const [npAllergener, setNpAllergener] = useState("");
	const [npBildeUrl, setNpBildeUrl] = useState("");
	// Næring (alle valgfrie)
	const [visNaering, setVisNaering] = useState(false);
	const [nrEnergiKj, setNrEnergiKj] = useState("");
	const [nrEnergiKcal, setNrEnergiKcal] = useState("");
	const [nrFett, setNrFett] = useState("");
	const [nrMettetFett, setNrMettetFett] = useState("");
	const [nrKarbo, setNrKarbo] = useState("");
	const [nrSukker, setNrSukker] = useState("");
	const [nrProtein, setNrProtein] = useState("");
	const [nrSalt, setNrSalt] = useState("");
	// Kjøtt-felt
	const [npModning, setNpModning] = useState("");
	const [npRase, setNpRase] = useState("");
	const [npDyrevelferd, setNpDyrevelferd] = useState("");
	// V3-T03: produksjonsmetode + sertifisering (alle valgfrie)
	const [produksjonsmetode, setProduksjonsmetode] = useState("");
	const [sertOrdning, setSertOrdning] = useState<string | null>(null);
	const [sertEksternId, setSertEksternId] = useState("");
	const [sertDato, setSertDato] = useState("");

	const [lagrerProdukt, setLagrerProdukt] = useState(false);
	const [npFeil, setNpFeil] = useState<string | null>(null);

	// Pakk-og-signer skjema
	const [kvalitetsklasse, setKvalitetsklasse] = useState<Kvalitetsklasse>("A");
	const [mengde, setMengde] = useState("");
	const [holdbarhet, setHoldbarhet] = useState("");
	const [pris, setPris] = useState("");
	const [tempSone, setTempSone] = useState<TempSone>("kjøl");
	const [signatur, setSignatur] = useState("");
	const [rescueStory, setRescueStory] = useState("");
	const [foto, setFoto] = useState<FotoResultat | null>(null);
	const [fotoFeil, setFotoFeil] = useState<string | null>(null);

	const [lagrer, setLagrer] = useState(false);
	const [lagreFeil, setLagreFeil] = useState<string | null>(null);
	const [kvittering, setKvittering] = useState<Kvittering | null>(null);

	const lastBrukerOgProdukter = useCallback(async () => {
		setLasterProdukter(true);
		setLasterProdukterFeil(null);

		const brukerRad = await hentGjeldendeBruker();
		if (!brukerRad) {
			router.replace("/login");
			return;
		}
		// Hent produsent_id for denne brukeren.
		const { data: prod, error: prodFeil } = await supabase
			.from("produsent")
			.select("id")
			.eq("bruker_id", brukerRad.id)
			.maybeSingle();
		if (prodFeil) {
			setLasterProdukter(false);
			setLasterProdukterFeil(
				`Kunne ikke laste produsent: ${prodFeil.message}. Logg ut og inn igjen.`,
			);
			return;
		}
		if (!prod) {
			setLasterProdukter(false);
			setLasterProdukterFeil(
				"Du er ikke registrert som produsent. Gå til Onboarding først.",
			);
			return;
		}
		setProdusentId(prod.id);

		const { data, error } = await supabase
			.from("produkt")
			.select("id, navn, kategori, enhet")
			.eq("produsent_id", prod.id)
			.order("navn", { ascending: true });
		setLasterProdukter(false);
		if (error) {
			setLasterProdukterFeil(
				`Kunne ikke laste produkter: ${error.message}. Trykk Prøv igjen, eller logg ut og inn dersom feilen vedvarer.`,
			);
			return;
		}
		const rader = (data as ProduktRad[]) ?? [];
		setProdukter(rader);
		if (rader.length > 0 && !produktId) {
			setProduktId(rader[0].id);
		}
	}, [produktId]);

	useEffect(() => {
		void lastBrukerOgProdukter();
	}, [lastBrukerOgProdukter]);

	function gyldigDato(s: string): boolean {
		return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
	}

	function gyldigTall(s: string): boolean {
		if (s.trim().length === 0) return false;
		const n = Number(s.replace(",", "."));
		return Number.isFinite(n) && n > 0;
	}

	function defaultHoldbarhet(): string {
		const d = new Date();
		d.setDate(d.getDate() + 90);
		return d.toISOString().slice(0, 10);
	}

	function defaultIDag(): string {
		return new Date().toISOString().slice(0, 10);
	}

	function tallEllerNull(s: string): number | null {
		const n = Number(s.replace(",", "."));
		return Number.isFinite(n) ? n : null;
	}

	function byggNaering(): Record<string, number> {
		const ut: Record<string, number> = {};
		const par: [string, string][] = [
			["energi_kj", nrEnergiKj],
			["energi_kcal", nrEnergiKcal],
			["fett", nrFett],
			["mettet_fett", nrMettetFett],
			["karbo", nrKarbo],
			["sukker", nrSukker],
			["protein", nrProtein],
			["salt", nrSalt],
		];
		for (const [n, v] of par) {
			if (v.trim().length > 0) {
				const t = tallEllerNull(v);
				if (t !== null) ut[n] = t;
			}
		}
		return ut;
	}

	function tomNyttProdukt() {
		setNpNavn("");
		setNpKategori("gronnsaker");
		setNpEnhet("kg");
		setNpBeskrivelse("");
		setNpOppbevaring("");
		setNpOpprinnelse("");
		setNpAllergener("");
		setNpBildeUrl("");
		setNrEnergiKj("");
		setNrEnergiKcal("");
		setNrFett("");
		setNrMettetFett("");
		setNrKarbo("");
		setNrSukker("");
		setNrProtein("");
		setNrSalt("");
		setNpModning("");
		setNpRase("");
		setNpDyrevelferd("");
		setProduksjonsmetode("");
		setVisNaering(false);
		setNpFeil(null);
	}

	async function lagreNyttProdukt() {
		setNpFeil(null);
		if (!produsentId) {
			setNpFeil("Mangler produsent-id. Logg ut og inn.");
			return;
		}
		if (npNavn.trim().length === 0) {
			setNpFeil("Navn må fylles ut.");
			return;
		}
		setLagrerProdukt(true);
		const allergenerArr = npAllergener
			.split(",")
			.map((s) => s.trim())
			.filter((s) => s.length > 0);
		// Typet insert-payload fra genererte typer (WEB-T32, kanon §18.4-G4).
		const felter: TablesInsert<"produkt"> = {
			produsent_id: produsentId,
			navn: npNavn.trim(),
			kategori: npKategori,
			enhet: npEnhet,
			beskrivelse: npBeskrivelse.trim() || null,
			oppbevaring: npOppbevaring.trim() || null,
			opprinnelse: npOpprinnelse.trim() || null,
			allergener: allergenerArr,
			naering: byggNaering(),
			bilde_url: npBildeUrl.trim() || null,
			produksjonsmetode: produksjonsmetode.trim() || null,
		};
		if (npKategori === "kjott") {
			felter.modning = npModning.trim() || null;
			felter.rase = npRase.trim() || null;
			felter.dyrevelferd = npDyrevelferd.trim() || null;
		}
		const { data, error } = await supabase
			.from("produkt")
			.insert(felter)
			.select("id, navn, kategori, enhet")
			.single();
		setLagrerProdukt(false);
		if (error) {
			setNpFeil(`Kunne ikke lagre produkt: ${error.message}`);
			return;
		}
		// Legg til i listen og velg det nye produktet.
		const ny = data as ProduktRad;
		setProdukter((p) =>
			[...p, ny].sort((a, b) => a.navn.localeCompare(b.navn)),
		);
		setProduktId(ny.id);
		tomNyttProdukt();
		setVisNyttProduktSkjema(false);
	}

	function kanSendeInn(): boolean {
		if (!produktId) return false;
		if (!gyldigTall(mengde)) return false;
		if (!gyldigTall(pris)) return false;
		if (!gyldigDato(holdbarhet)) return false;
		if (kvalitetsklasse === "E" && rescueStory.trim().length === 0)
			return false;
		return true;
	}

	async function pakkOgSigner() {
		if (!produktId) return;
		setLagreFeil(null);
		setLagrer(true);
		const { data, error } = await supabase.rpc("pakk_signer_hendelse_a_v2", {
			p_produkt_id: produktId,
			p_kvalitetsklasse: kvalitetsklasse,
			p_mengde_tilgjengelig: Number(mengde.replace(",", ".")),
			p_selger_av_rekord: "produsent",
			p_holdbarhet: holdbarhet,
			p_pris_grunnlag: Number(pris.replace(",", ".")),
			p_temp_sone: tempSone,
			// Utelatt nøkkel = SQL-default (null) — samme semantikk som før,
			// men konform med genererte RPC-arg-typer (p_signatur?: string).
			p_signatur: signatur.trim() ? signatur.trim() : undefined,
			p_rescue_story:
				kvalitetsklasse === "E" && rescueStory.trim().length > 0
					? rescueStory.trim()
					: undefined,
		});
		setLagrer(false);
		if (error) {
			setLagreFeil(oversettRpcFeil(error.message));
			return;
		}
		const svar = data as Kvittering;
		try {
			const lokaltUrl = qrUrlFraSporingsId(svar.sporings_id);
			if (lokaltUrl !== svar.qr_url) {
				setLagreFeil(
					`Avvik mellom server- og klient-generert QR-URL. Ikke skann denne koden. Kontakt støtte og oppgi sporings-ID ${svar.sporings_id}.`,
				);
				return;
			}
		} catch (e) {
			setLagreFeil(
				`Ugyldig sporings_id fra server: ${e instanceof Error ? e.message : String(e)}. Kontakt støtte med sporings-ID ${svar.sporings_id ?? "ukjent"}.`,
			);
			return;
		}
		// V3-T03: persistér sertifisering hvis ordning er satt og ikke 'ingen'.
		// Status defaulter til 'selvdeklarert' i DB; ikke sett eksplisitt.
		if (sertOrdning && sertOrdning !== "ingen") {
			const sertFelter: TablesInsert<"verifikasjonsmetadata"> = {
				eier_type: "produkt",
				eier_id: produktId,
				ordning: sertOrdning,
				ekstern_id: sertEksternId.trim() || null,
				verifisert_dato: gyldigDato(sertDato) ? sertDato : null,
			};
			const { error: sertErr } = await supabase
				.from("verifikasjonsmetadata")
				.insert(sertFelter);
			if (sertErr) {
				setLagreFeil(
					`Parti opprettet, men sertifisering kunne ikke lagres: ${sertErr.message}. Du kan legge til sertifisering senere.`,
				);
				// Vi setter likevel kvitteringen — partiet er opprettet.
			}
		}
		setKvittering(svar);
	}

	if (kvittering) {
		return (
			<SkjermSkall>
				<Text style={styles.tittel}>Parti opprettet</Text>
				<Text style={styles.ingress}>Alle artefakter lagret atomisk.</Text>

				<Kort style={styles.kvitteringKort}>
					<LesRad etikett="Sporings-ID" verdi={kvittering.sporings_id} />
					<LesRad etikett="QR-URL (deterministisk)" verdi={kvittering.qr_url} />
					<LesRad etikett="Parti-ID" verdi={kvittering.parti_id} />
					<LesRad
						etikett="Sporingspost-ID"
						verdi={kvittering.sporingspost_id}
					/>
					<LesRad etikett="HACCP-ID" verdi={kvittering.haccp_id} />
					<LesRad
						etikett="Salgsbilag-mal-ID"
						verdi={kvittering.salgsbilag_id}
					/>
				</Kort>

				<View style={styles.knapprad}>
					<Knapp
						tittel="Se sporing"
						variant="sekundaer"
						onPress={() => router.push(`/sporing/${kvittering.sporings_id}`)}
						fullbredde
					/>
				</View>
				<View style={styles.knapprad}>
					<Knapp
						tittel="Til partiliste"
						onPress={() => router.replace("/bonde/parti")}
						fullbredde
					/>
				</View>
			</SkjermSkall>
		);
	}

	return (
		<SkjermSkall>
			<Text style={styles.tittel}>Nytt parti</Text>
			<Text style={styles.ingress}>
				Velg eller opprett produkt, så pakk og signer (Hendelse A).
			</Text>

			{/* ---------- STEG 1 — Velg eller opprett produkt ---------- */}
			<Text style={styles.seksjonTittel}>1. Velg produkt</Text>
			{lasterProdukter ? (
				<Text style={styles.hjelpetekst}>Laster produkter...</Text>
			) : null}
			{lasterProdukterFeil ? (
				<View>
					<Text style={styles.feil}>{lasterProdukterFeil}</Text>
					<View style={styles.knapprad}>
						<Knapp
							tittel="Prøv igjen"
							variant="sekundaer"
							onPress={() => void lastBrukerOgProdukter()}
							fullbredde
						/>
					</View>
				</View>
			) : null}
			{!lasterProdukter && produkter.length === 0 && !lasterProdukterFeil ? (
				<Text style={styles.varsel}>
					Du har ingen produkter ennå. Opprett ditt første produkt nedenfor.
				</Text>
			) : null}
			{produkter.length > 0 ? (
				<TekstFelt
					etikett="Søk i dine produkter"
					value={produktSok}
					onChangeText={setProduktSok}
					placeholder="f.eks. gulrøtter"
					autoCapitalize="none"
				/>
			) : null}
			<ProduktVelger
				produkter={produkter}
				produktId={produktId}
				sok={produktSok}
				aapneKategorier={aapneKategorier}
				onVelg={setProduktId}
				onVekslKategori={(kat) =>
					setAapneKategorier((forrige) =>
						forrige.includes(kat)
							? forrige.filter((k) => k !== kat)
							: [...forrige, kat],
					)
				}
			/>

			{!visNyttProduktSkjema ? (
				<View style={styles.knapprad}>
					<Knapp
						tittel="+ Nytt produkt"
						variant="sekundaer"
						onPress={() => setVisNyttProduktSkjema(true)}
						fullbredde
					/>
				</View>
			) : (
				<Kort style={styles.nyttProduktKort}>
					<Text style={styles.underTittel}>Nytt produkt</Text>

					<TekstFelt
						etikett="Navn"
						value={npNavn}
						onChangeText={setNpNavn}
						placeholder="f.eks. Gulrøtter"
					/>

					<Text style={styles.feltEtikett}>Kategori</Text>
					{KATEGORIER.map((k) => (
						<Valg
							key={k.verdi}
							valgt={npKategori === k.verdi}
							etikett={k.etikett}
							onPress={() => setNpKategori(k.verdi)}
						/>
					))}

					<Text style={styles.feltEtikett}>Enhet</Text>
					{ENHETER.map((e) => (
						<Valg
							key={e.verdi}
							valgt={npEnhet === e.verdi}
							etikett={e.etikett}
							onPress={() => setNpEnhet(e.verdi)}
						/>
					))}

					<Text style={styles.feltEtikett}>Beskrivelse</Text>
					<TextInput
						value={npBeskrivelse}
						onChangeText={setNpBeskrivelse}
						placeholder="Kort beskrivelse av produktet"
						placeholderTextColor={theme.color.textTertiary}
						multiline
						style={styles.multiline}
					/>

					<TekstFelt
						etikett="Oppbevaring"
						value={npOppbevaring}
						onChangeText={setNpOppbevaring}
						placeholder="f.eks. Tørt og kjølig"
					/>
					<TekstFelt
						etikett="Opprinnelse"
						value={npOpprinnelse}
						onChangeText={setNpOpprinnelse}
						placeholder="f.eks. Hardanger"
					/>
					<TekstFelt
						etikett="Allergener (komma-separert)"
						value={npAllergener}
						onChangeText={setNpAllergener}
						placeholder="melk, hvete"
						autoCapitalize="none"
					/>

					<TekstFelt
						etikett="Bilde-URL"
						value={npBildeUrl}
						onChangeText={setNpBildeUrl}
						placeholder="https://..."
						autoCapitalize="none"
					/>

					<TekstFelt
						etikett="Produksjonsmetode (valgfritt)"
						value={produksjonsmetode}
						onChangeText={setProduksjonsmetode}
						placeholder="f.eks. økologisk, frilandsgris, linefisket"
					/>

					{/* Næringsinnhold (collapsible) */}
					<Pressable
						onPress={() => setVisNaering(!visNaering)}
						style={styles.collapseRad}
						accessibilityRole="button"
						accessibilityLabel="Vis næringsinnhold"
					>
						<Text style={styles.collapseTekst}>
							{visNaering ? "▾ " : "▸ "}Næringsinnhold (valgfritt)
						</Text>
					</Pressable>
					{visNaering ? (
						<View>
							<TekstFelt
								etikett="Energi (kJ pr 100g)"
								value={nrEnergiKj}
								onChangeText={setNrEnergiKj}
								keyboardType="decimal-pad"
							/>
							<TekstFelt
								etikett="Energi (kcal pr 100g)"
								value={nrEnergiKcal}
								onChangeText={setNrEnergiKcal}
								keyboardType="decimal-pad"
							/>
							<TekstFelt
								etikett="Fett (g)"
								value={nrFett}
								onChangeText={setNrFett}
								keyboardType="decimal-pad"
							/>
							<TekstFelt
								etikett="Mettet fett (g)"
								value={nrMettetFett}
								onChangeText={setNrMettetFett}
								keyboardType="decimal-pad"
							/>
							<TekstFelt
								etikett="Karbohydrater (g)"
								value={nrKarbo}
								onChangeText={setNrKarbo}
								keyboardType="decimal-pad"
							/>
							<TekstFelt
								etikett="Sukker (g)"
								value={nrSukker}
								onChangeText={setNrSukker}
								keyboardType="decimal-pad"
							/>
							<TekstFelt
								etikett="Protein (g)"
								value={nrProtein}
								onChangeText={setNrProtein}
								keyboardType="decimal-pad"
							/>
							<TekstFelt
								etikett="Salt (g)"
								value={nrSalt}
								onChangeText={setNrSalt}
								keyboardType="decimal-pad"
							/>
						</View>
					) : null}

					{/* Kjøtt-felt — kun synlig for kategori=kjott */}
					{npKategori === "kjott" ? (
						<View>
							<Text style={styles.feltEtikett}>Kjøtt-spesifikt</Text>
							<TekstFelt
								etikett="Modning"
								value={npModning}
								onChangeText={setNpModning}
								placeholder="f.eks. 21 dager tørrmodnet"
							/>
							<TekstFelt
								etikett="Rase"
								value={npRase}
								onChangeText={setNpRase}
								placeholder="f.eks. Hereford"
							/>
							<TekstFelt
								etikett="Dyrevelferd"
								value={npDyrevelferd}
								onChangeText={setNpDyrevelferd}
								placeholder="f.eks. Frittgående"
							/>
						</View>
					) : null}

					{npFeil ? <Text style={styles.feil}>{npFeil}</Text> : null}

					<View style={styles.knappTo}>
						<View style={styles.kolonne}>
							<Knapp
								tittel="Avbryt"
								variant="sekundaer"
								onPress={() => {
									tomNyttProdukt();
									setVisNyttProduktSkjema(false);
								}}
								disabled={lagrerProdukt}
								fullbredde
							/>
						</View>
						<View style={styles.kolonne}>
							<Knapp
								tittel={lagrerProdukt ? "Lagrer..." : "Lagre produkt"}
								onPress={lagreNyttProdukt}
								disabled={lagrerProdukt || npNavn.trim().length === 0}
								fullbredde
							/>
						</View>
					</View>
				</Kort>
			)}

			{/* ---------- STEG 2 — Pakk og signer ---------- */}
			<Text style={styles.seksjonTittel}>2. Pakk og signer</Text>

			<Text style={styles.feltEtikett}>Kvalitetsklasse</Text>
			<View style={styles.klasseRad}>
				{KLASSER.map((k) => (
					<Pressable
						key={k.verdi}
						onPress={() => setKvalitetsklasse(k.verdi)}
						accessibilityRole="radio"
						accessibilityState={{ selected: kvalitetsklasse === k.verdi }}
						accessibilityLabel={`Klasse ${k.verdi} ${k.etikett}`}
						style={[
							styles.klasseBoks,
							kvalitetsklasse === k.verdi ? styles.klasseValgt : null,
						]}
					>
						<Text
							style={[
								styles.klasseStor,
								kvalitetsklasse === k.verdi ? styles.klasseStorValgt : null,
							]}
						>
							{k.verdi}
						</Text>
						<Text
							style={[
								styles.klasseEtikett,
								kvalitetsklasse === k.verdi ? styles.klasseEtikettValgt : null,
							]}
						>
							{k.etikett}
						</Text>
					</Pressable>
				))}
			</View>
			<Text style={styles.hjelpetekst}>
				{KLASSER.find((k) => k.verdi === kvalitetsklasse)?.beskrivelse ?? ""}
			</Text>

			<TekstFelt
				etikett="Mengde tilgjengelig"
				value={mengde}
				onChangeText={setMengde}
				placeholder="f.eks. 12.500"
				keyboardType="decimal-pad"
			/>
			<TekstFelt
				etikett="Pris (grunnlag, NOK per enhet)"
				value={pris}
				onChangeText={setPris}
				placeholder="f.eks. 79.00"
				keyboardType="decimal-pad"
			/>
			<TekstFelt
				etikett="Høstedato (YYYY-MM-DD)"
				value={holdbarhet}
				onChangeText={setHoldbarhet}
				placeholder={defaultIDag()}
				autoCapitalize="none"
			/>
			<View style={styles.knapprad}>
				<Knapp
					tittel="Sett høstedato til i dag"
					variant="sekundaer"
					onPress={() => setHoldbarhet(defaultHoldbarhet())}
					fullbredde
				/>
			</View>

			<Text style={styles.feltEtikett}>Temperatursone (HACCP)</Text>
			{TEMP_SONER.map((t) => (
				<Valg
					key={t.verdi}
					valgt={tempSone === t.verdi}
					etikett={t.etikett}
					onPress={() => setTempSone(t.verdi)}
				/>
			))}

			<TekstFelt
				etikett="Signatur"
				value={signatur}
				onChangeText={setSignatur}
				placeholder="Navn eller initialer"
			/>

			{/* rescue_story kun synlig for klasse E */}
			{kvalitetsklasse === "E" ? (
				<View>
					<Text style={styles.feltEtikett}>Rescue story (påkrevd)</Text>
					<TextInput
						value={rescueStory}
						onChangeText={setRescueStory}
						placeholder="f.eks. For stor til standard handel, men perfekt på smak."
						placeholderTextColor={theme.color.textTertiary}
						multiline
						style={styles.multiline}
					/>
				</View>
			) : null}

			{/* Bonde-foto — software-first (lib/foto.ts) */}
			<Text style={styles.seksjonsTittel}>Foto av varen</Text>
			<Text style={styles.hjelp}>
				Tas i kamera med rammeguide. Knyttes til Hendelse A (tidsstemplet
				signatur). Auto hvitbalanse + bakgrunnsfjerning kommer i M4.
			</Text>
			{foto ? (
				<View style={styles.fotoForhandsvisning}>
					<Image source={{ uri: foto.uri }} style={styles.fotoMiniatyr} />
					<Text style={styles.fotoMetaTekst}>
						{foto.kilde === "kamera" ? "Tatt i kamera" : "Valgt fra galleri"} •{" "}
						{foto.bredde}×{foto.hoyde} •{" "}
						{new Date(foto.tatt_tidspunkt).toLocaleString("nb-NO")}
					</Text>
					<Pressable onPress={() => setFoto(null)}>
						<Text style={styles.fjernFotoTekst}>Fjern foto</Text>
					</Pressable>
				</View>
			) : null}
			<View style={styles.knappTo}>
				<View style={styles.kolonne}>
					<Knapp
						tittel={foto ? "Ta nytt bilde" : "Ta bilde"}
						variant="sekundaer"
						onPress={async () => {
							setFotoFeil(null);
							const r = await taBildeMedRammeguide();
							if (r) setFoto(r);
							else setFotoFeil("Kamera-tilgang nektet eller avbrutt.");
						}}
						fullbredde
					/>
				</View>
				<View style={styles.kolonne}>
					<Knapp
						tittel="Galleri"
						variant="sekundaer"
						onPress={async () => {
							setFotoFeil(null);
							const r = await velgFraGalleri();
							if (r) setFoto(r);
							else setFotoFeil("Bilde-valg avbrutt.");
						}}
						fullbredde
					/>
				</View>
			</View>
			{fotoFeil ? <Text style={styles.feil}>{fotoFeil}</Text> : null}

			{/* V3-T03: Sertifisering (valgfritt) */}
			<Text style={styles.seksjonsTittel}>Sertifisering (valgfritt)</Text>
			<Text style={styles.hjelp}>
				Velg ordning hvis produktet er sertifisert. Status defaulter til
				selvdeklarert; verifisering skjer av kontrollør i M5.
			</Text>
			<View style={styles.chipsRad}>
				{SERT_ORDNINGER.map((o) => {
					const valgt = (sertOrdning ?? "ingen") === o.verdi;
					return (
						<Pressable
							key={o.verdi}
							onPress={() =>
								setSertOrdning(o.verdi === "ingen" ? null : o.verdi)
							}
							accessibilityRole="radio"
							accessibilityState={{ selected: valgt }}
							accessibilityLabel={`Ordning ${o.etikett}`}
							style={[styles.chip, valgt ? styles.chipValgt : null]}
						>
							<Text
								style={[styles.chipTekst, valgt ? styles.chipTekstValgt : null]}
							>
								{o.etikett}
							</Text>
						</Pressable>
					);
				})}
			</View>
			{sertOrdning && sertOrdning !== "ingen" ? (
				<View>
					<TekstFelt
						etikett="Ekstern ID (valgfritt)"
						value={sertEksternId}
						onChangeText={setSertEksternId}
						placeholder="f.eks. DEB-12345"
						autoCapitalize="none"
					/>
					<TekstFelt
						etikett="Verifisert dato (YYYY-MM-DD, valgfritt)"
						value={sertDato}
						onChangeText={setSertDato}
						placeholder="2026-06-01"
						autoCapitalize="none"
					/>
				</View>
			) : null}

			{lagreFeil ? <Text style={styles.feil}>{lagreFeil}</Text> : null}

			<View style={styles.knappTo}>
				<View style={styles.kolonne}>
					<Knapp
						tittel="Avbryt"
						variant="sekundaer"
						onPress={() => router.back()}
						disabled={lagrer}
						fullbredde
					/>
				</View>
				<View style={styles.kolonne}>
					<Knapp
						tittel={lagrer ? "Lagrer..." : "Pakk og signer (Hendelse A)"}
						onPress={pakkOgSigner}
						disabled={lagrer || !kanSendeInn()}
						fullbredde
					/>
				</View>
			</View>
		</SkjermSkall>
	);
}

function etikettForKategori(slug: string): string {
	const k = KATEGORIER.find((x) => x.verdi === (slug as KanoniskKategori));
	return k ? k.etikett : slug;
}

// M3-T09: produktvelger gruppert pr. kategori med søk.
// Grupper er kollapsbare; gruppen med valgt produkt og alle grupper med
// søketreff holdes åpne, så bonden finner varen i en stor liste.
function ProduktVelger({
	produkter,
	produktId,
	sok,
	aapneKategorier,
	onVelg,
	onVekslKategori,
}: {
	produkter: ProduktRad[];
	produktId: string | null;
	sok: string;
	aapneKategorier: string[];
	onVelg: (id: string) => void;
	onVekslKategori: (kategori: string) => void;
}) {
	const sokLav = sok.trim().toLowerCase();
	const sokAktiv = sokLav.length > 0;
	const synlige = sokAktiv
		? produkter.filter((p) => p.navn.toLowerCase().includes(sokLav))
		: produkter;

	if (produkter.length > 0 && synlige.length === 0) {
		return (
			<Text style={styles.hjelpetekst}>
				Ingen produkter matcher søket. Tøm søkefeltet eller opprett et nytt
				produkt nedenfor.
			</Text>
		);
	}

	const grupper = new Map<string, ProduktRad[]>();
	for (const p of synlige) {
		const eksisterende = grupper.get(p.kategori);
		if (eksisterende) eksisterende.push(p);
		else grupper.set(p.kategori, [p]);
	}
	const sorterte = [...grupper.entries()].sort((a, b) =>
		etikettForKategori(a[0]).localeCompare(etikettForKategori(b[0]), "nb"),
	);

	return (
		<View>
			{sorterte.map(([kategori, rader]) => {
				const inneholderValgt = rader.some((p) => p.id === produktId);
				const aapen =
					sokAktiv || inneholderValgt || aapneKategorier.includes(kategori);
				return (
					<View key={kategori}>
						<Pressable
							onPress={() => onVekslKategori(kategori)}
							accessibilityRole="button"
							accessibilityState={{ expanded: aapen }}
							accessibilityLabel={`Kategori ${etikettForKategori(kategori)}, ${rader.length} produkt${rader.length === 1 ? "" : "er"}`}
							style={styles.kategoriHeader}
						>
							<Text style={styles.kategoriHeaderTekst}>
								{aapen ? "▾ " : "▸ "}
								{etikettForKategori(kategori)}
							</Text>
							<Text style={styles.kategoriAntall}>{rader.length}</Text>
						</Pressable>
						{aapen
							? rader.map((p) => (
									<Valg
										key={p.id}
										valgt={p.id === produktId}
										etikett={`${p.navn} (${p.enhet})`}
										onPress={() => onVelg(p.id)}
									/>
								))
							: null}
					</View>
				);
			})}
		</View>
	);
}

function Valg({
	valgt,
	etikett,
	onPress,
}: {
	valgt: boolean;
	etikett: string;
	onPress: () => void;
}) {
	return (
		<Pressable
			style={styles.valgRad}
			onPress={onPress}
			accessibilityRole="radio"
			accessibilityState={{ selected: valgt }}
			accessibilityLabel={etikett}
		>
			<View style={[styles.valgBoks, valgt ? styles.valgBoksFylt : null]}>
				{valgt ? <Text style={styles.valgHake}>✓</Text> : null}
			</View>
			<Text style={styles.valgTekst}>{etikett}</Text>
		</Pressable>
	);
}

function LesRad({ etikett, verdi }: { etikett: string; verdi: string }) {
	return (
		<View style={styles.lesHolder}>
			<Text style={styles.lesEtikett}>{etikett}</Text>
			<Text style={styles.lesVerdi}>{verdi}</Text>
		</View>
	);
}

function oversettRpcFeil(melding: string): string {
	const lav = melding.toLowerCase();
	if (lav.includes("rescue_story påkrevd")) {
		return "Rescue story er påkrevd for klasse E. Fortell hvorfor varen er reddet.";
	}
	if (lav.includes("ikke eier av produkt")) {
		return "Du eier ikke dette produktet. Logg ut og inn igjen, eller velg et annet produkt fra listen.";
	}
	if (lav.includes("produkt finnes ikke")) {
		return "Produktet finnes ikke lenger. Gå tilbake til partilisten og velg et eksisterende produkt.";
	}
	if (lav.includes("row-level security") || lav.includes("rls")) {
		return "Tilgangsfeil mot databasen. Logg ut og inn igjen. Vedvarer feilen, kontakt støtte.";
	}
	if (lav.includes("check constraint")) {
		return "Et felt har ugyldig verdi. Sjekk mengde, pris og holdbarhet, og prøv igjen.";
	}
	if (lav.includes("network") || lav.includes("failed to fetch")) {
		return "Nettverksfeil. Sjekk forbindelsen og trykk Pakk og signer på nytt.";
	}
	if (lav.includes("function") && lav.includes("does not exist")) {
		return "Server-funksjonen mangler. Be administrator kjøre migrasjon 0011_pakk_signer_v2.sql.";
	}
	return `Lagring feilet: ${melding}. Prøv igjen, eller kontakt støtte hvis feilen vedvarer.`;
}

const styles = StyleSheet.create({
	seksjonsTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginTop: 16,
		marginBottom: 4,
	},
	hjelp: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 12,
	},
	fotoForhandsvisning: {
		marginBottom: 12,
		padding: 12,
		borderRadius: theme.radius.md,
		backgroundColor: theme.color.subtle,
		alignItems: "center",
	},
	fotoMiniatyr: {
		width: 160,
		height: 120,
		borderRadius: theme.radius.sm,
		marginBottom: 8,
	},
	fotoMetaTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.micro,
		color: theme.color.textSecondary,
		textAlign: "center",
		marginBottom: 8,
	},
	fjernFotoTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
		fontWeight: theme.font.weight.medium,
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
	underTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h3,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 8,
	},
	seksjonTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginTop: 24,
		marginBottom: 12,
	},
	feltEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textSecondary,
		textTransform: "uppercase",
		letterSpacing: 0.5,
		marginTop: 12,
		marginBottom: 8,
	},
	hjelpetekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginTop: 6,
		marginBottom: 12,
	},
	feil: {
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	varsel: {
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.warning,
	},
	knapprad: {
		marginTop: 12,
	},
	knappTo: {
		flexDirection: "row",
		gap: 12,
		marginTop: 24,
	},
	kolonne: {
		flex: 1,
	},
	nyttProduktKort: {
		marginTop: 12,
		marginBottom: 12,
	},
	kvitteringKort: {
		marginTop: 8,
		marginBottom: 8,
	},
	lesHolder: {
		paddingVertical: 8,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	lesEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 4,
	},
	lesVerdi: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
	},
	kategoriHeader: {
		flexDirection: "row",
		alignItems: "center",
		justifyContent: "space-between",
		minHeight: theme.touchTargetMin,
		paddingVertical: 10,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	kategoriHeaderTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	kategoriAntall: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	valgRad: {
		flexDirection: "row",
		alignItems: "center",
		minHeight: theme.touchTargetMin,
		paddingVertical: 8,
	},
	valgBoks: {
		width: 28,
		height: 28,
		borderRadius: theme.radius.sm,
		borderWidth: 2,
		borderColor: theme.color.primary,
		marginRight: 12,
		alignItems: "center",
		justifyContent: "center",
		backgroundColor: theme.color.surface,
	},
	valgBoksFylt: {
		backgroundColor: theme.color.primary,
	},
	valgHake: {
		color: theme.color.onPrimary,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
		lineHeight: 20,
	},
	valgTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		flex: 1,
	},
	multiline: {
		minHeight: 88,
		borderWidth: 1,
		borderColor: theme.color.border,
		borderRadius: theme.radius.md,
		paddingHorizontal: 12,
		paddingVertical: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		backgroundColor: theme.color.surface,
		textAlignVertical: "top",
		marginBottom: 12,
	},
	collapseRad: {
		paddingVertical: 12,
		minHeight: theme.touchTargetMin,
		justifyContent: "center",
	},
	collapseTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.primary,
	},
	klasseRad: {
		flexDirection: "row",
		gap: 12,
		marginBottom: 8,
	},
	klasseBoks: {
		flex: 1,
		minHeight: 72,
		borderRadius: theme.radius.md,
		borderWidth: 2,
		borderColor: theme.color.border,
		backgroundColor: theme.color.surface,
		alignItems: "center",
		justifyContent: "center",
		paddingVertical: 12,
	},
	klasseValgt: {
		borderColor: theme.color.primary,
		backgroundColor: theme.color.primary,
	},
	klasseStor: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	klasseStorValgt: {
		color: theme.color.onPrimary,
	},
	klasseEtikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginTop: 4,
	},
	klasseEtikettValgt: {
		color: theme.color.onPrimary,
	},
	chipsRad: {
		flexDirection: "row",
		flexWrap: "wrap",
		gap: 8,
		marginBottom: 12,
	},
	chip: {
		minHeight: theme.touchTargetMin,
		paddingHorizontal: 16,
		paddingVertical: 10,
		borderRadius: theme.radius.pill,
		borderWidth: 1,
		borderColor: theme.color.border,
		backgroundColor: theme.color.surface,
		alignItems: "center",
		justifyContent: "center",
	},
	chipValgt: {
		borderColor: theme.color.primary,
		backgroundColor: theme.color.primary,
	},
	chipTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
	},
	chipTekstValgt: {
		color: theme.color.onPrimary,
	},
});
