import type { TablesInsert } from "@kortreist/core/domene";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { TekstFelt } from "../../components/ui/TekstFelt";
import { hentGjeldendeBruker, settMinRolle } from "../../lib/auth";
import { type BrregOppslag, slaaOppOrgnr } from "../../lib/brreg";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

type Steg = 1 | 2 | 3 | 4;

const KATEGORIER: { verdi: string; etikett: string }[] = [
	{ verdi: "egg", etikett: "Egg" },
	{ verdi: "honning", etikett: "Honning" },
	{ verdi: "fisk", etikett: "Fisk" },
	{ verdi: "grønt", etikett: "Grønt" },
	{ verdi: "bær", etikett: "Bær" },
	{ verdi: "meieri_foredlet", etikett: "Meieri / foredlet" },
	{ verdi: "kjøtt", etikett: "Kjøtt" },
];

const KATEGORIER_KREVER_MATTILSYN = new Set(["meieri_foredlet", "kjøtt"]);

export default function OnboardingSkjerm() {
	const [steg, setSteg] = useState<Steg>(1);

	const [orgnrInput, setOrgnrInput] = useState("");
	const [oppslag, setOppslag] = useState<BrregOppslag | null>(null);
	const [slaarOpp, setSlaarOpp] = useState(false);
	const [manueltNavn, setManueltNavn] = useState("");

	const [mattilsynetRegistrert, setMattilsynetRegistrert] = useState(false);

	const [valgteKategorier, setValgteKategorier] = useState<string[]>([]);

	const [lagrer, setLagrer] = useState(false);
	const [lagreFeil, setLagreFeil] = useState<string | null>(null);

	useEffect(() => {
		let aktiv = true;
		(async () => {
			const b = await hentGjeldendeBruker();
			if (!aktiv) return;
			if (!b) {
				router.replace("/login");
			}
		})();
		return () => {
			aktiv = false;
		};
	}, []);

	function endeligNavn(): string {
		if (oppslag && oppslag.status === "funnet") return oppslag.navn;
		return manueltNavn.trim();
	}

	function endeligOrgnr(): string | null {
		if (oppslag && oppslag.status === "funnet") return oppslag.orgnr;
		const renset = orgnrInput.replace(/\s+/g, "");
		if (/^\d{9}$/.test(renset)) return renset;
		return null;
	}

	function krevesMattilsynUtenFlagg(): boolean {
		if (mattilsynetRegistrert) return false;
		return valgteKategorier.some((k) => KATEGORIER_KREVER_MATTILSYN.has(k));
	}

	async function håndterSlaaOpp() {
		setOppslag(null);
		setSlaarOpp(true);
		const res = await slaaOppOrgnr(orgnrInput);
		setSlaarOpp(false);
		setOppslag(res);
		if (res.status === "funnet") {
			setManueltNavn(res.navn);
		}
	}

	function håndterFortsettSteg1() {
		if (!oppslag) return;
		const navn = endeligNavn();
		if (!navn) return;
		setSteg(2);
	}

	function togglKategori(verdi: string) {
		setValgteKategorier((tidl) =>
			tidl.includes(verdi) ? tidl.filter((v) => v !== verdi) : [...tidl, verdi],
		);
	}

	async function håndterOpprett() {
		setLagreFeil(null);
		setLagrer(true);
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			setLagrer(false);
			setLagreFeil("Du er ikke innlogget. Logg inn og prøv igjen.");
			return;
		}
		const rolleRes = await settMinRolle("produsent");
		if (!rolleRes.ok) {
			setLagrer(false);
			setLagreFeil(
				oversettLagreFeil(rolleRes.feil ?? "Kunne ikke sette rolle."),
			);
			return;
		}
		// Insert-typen er generert fra skjemaet (db.types via core, §18.4-G4).
		const nyProdusent: TablesInsert<"produsent"> = {
			bruker_id: bruker.id,
			orgnr: endeligOrgnr(),
			navn: endeligNavn(),
			mattilsynet_registrert: mattilsynetRegistrert,
			kvalitetsklasse_tillatelser: valgteKategorier,
			status: "aktiv",
		};
		const { error } = await supabase.from("produsent").insert(nyProdusent);
		setLagrer(false);
		if (error) {
			setLagreFeil(oversettLagreFeil(error.message));
			return;
		}
		router.replace("/");
	}

	return (
		<SkjermSkall>
			<Text style={styles.tittel}>Bli produsent</Text>
			<Text style={styles.undertittel}>Steg {steg} av 4</Text>

			{steg === 1 ? (
				<Steg1
					orgnrInput={orgnrInput}
					setOrgnrInput={setOrgnrInput}
					slaarOpp={slaarOpp}
					oppslag={oppslag}
					manueltNavn={manueltNavn}
					setManueltNavn={setManueltNavn}
					onSlaaOpp={håndterSlaaOpp}
					onFortsett={håndterFortsettSteg1}
				/>
			) : null}

			{steg === 2 ? (
				<Steg2
					mattilsynetRegistrert={mattilsynetRegistrert}
					setMattilsynetRegistrert={setMattilsynetRegistrert}
					onTilbake={() => setSteg(1)}
					onFortsett={() => setSteg(3)}
				/>
			) : null}

			{steg === 3 ? (
				<Steg3
					valgteKategorier={valgteKategorier}
					togglKategori={togglKategori}
					blokkertAvMattilsyn={krevesMattilsynUtenFlagg()}
					onTilbake={() => setSteg(2)}
					onFortsett={() => setSteg(4)}
				/>
			) : null}

			{steg === 4 ? (
				<Steg4
					navn={endeligNavn()}
					orgnr={endeligOrgnr()}
					mattilsynetRegistrert={mattilsynetRegistrert}
					valgteKategorier={valgteKategorier}
					lagrer={lagrer}
					lagreFeil={lagreFeil}
					onTilbake={() => setSteg(3)}
					onOpprett={håndterOpprett}
				/>
			) : null}
		</SkjermSkall>
	);
}

function Steg1({
	orgnrInput,
	setOrgnrInput,
	slaarOpp,
	oppslag,
	manueltNavn,
	setManueltNavn,
	onSlaaOpp,
	onFortsett,
}: {
	orgnrInput: string;
	setOrgnrInput: (s: string) => void;
	slaarOpp: boolean;
	oppslag: BrregOppslag | null;
	manueltNavn: string;
	setManueltNavn: (s: string) => void;
	onSlaaOpp: () => void;
	onFortsett: () => void;
}) {
	const kanFortsette =
		oppslag !== null &&
		(oppslag.status === "funnet" ? true : manueltNavn.trim().length > 0);

	return (
		<View>
			<Text style={styles.seksjonTittel}>Orgnr</Text>
			<TekstFelt
				etikett="Orgnr (9 sifre)"
				value={orgnrInput}
				onChangeText={setOrgnrInput}
				placeholder="123456789"
				keyboardType="number-pad"
				maxLength={11}
				autoCapitalize="none"
			/>

			<View style={styles.knapprad}>
				<Knapp
					tittel={slaarOpp ? "Slår opp..." : "Slå opp i Brreg"}
					onPress={onSlaaOpp}
					disabled={slaarOpp}
					fullbredde
				/>
			</View>

			{oppslag && oppslag.status === "funnet" ? (
				<Kort style={styles.resultatKort}>
					<Text style={styles.lesEtikett}>Navn (fra Brreg)</Text>
					<Text style={styles.lesVerdi}>{oppslag.navn}</Text>
					{oppslag.adresse ? (
						<>
							<Text style={[styles.lesEtikett, styles.mt12]}>
								Adresse (fra Brreg)
							</Text>
							<Text style={styles.lesVerdi}>
								{[
									oppslag.adresse,
									[oppslag.postnr, oppslag.poststed].filter(Boolean).join(" "),
								]
									.filter(Boolean)
									.join(", ")}
							</Text>
						</>
					) : null}
				</Kort>
			) : null}

			{oppslag && oppslag.status === "ikke_funnet" ? (
				<Kort style={styles.resultatKort}>
					<Text style={styles.varsel}>
						Ikke funnet i Brreg. Fyll inn navnet manuelt.
					</Text>
					<TekstFelt
						etikett="Navn på virksomheten"
						value={manueltNavn}
						onChangeText={setManueltNavn}
						placeholder="Skriv navn"
					/>
				</Kort>
			) : null}

			{oppslag && oppslag.status === "feil" ? (
				<Kort style={styles.resultatKort}>
					<Text style={styles.feil}>{oppslag.melding}</Text>
					<View style={styles.knapprad}>
						<Knapp
							tittel="Prøv igjen"
							variant="sekundaer"
							onPress={onSlaaOpp}
							fullbredde
						/>
					</View>
					<TekstFelt
						etikett="Eller fyll inn navnet manuelt"
						value={manueltNavn}
						onChangeText={setManueltNavn}
						placeholder="Skriv navn"
					/>
				</Kort>
			) : null}

			<View style={styles.knapprad}>
				<Knapp
					tittel="Fortsett"
					onPress={onFortsett}
					disabled={!kanFortsette}
					fullbredde
				/>
			</View>
		</View>
	);
}

function Steg2({
	mattilsynetRegistrert,
	setMattilsynetRegistrert,
	onTilbake,
	onFortsett,
}: {
	mattilsynetRegistrert: boolean;
	setMattilsynetRegistrert: (v: boolean) => void;
	onTilbake: () => void;
	onFortsett: () => void;
}) {
	return (
		<View>
			<Text style={styles.seksjonTittel}>Mattilsynet</Text>
			<Avkryssing
				valgt={mattilsynetRegistrert}
				etikett="Jeg er registrert hos Mattilsynet"
				onPress={() => setMattilsynetRegistrert(!mattilsynetRegistrert)}
			/>
			<Text style={styles.hjelpetekst}>Påkrevd for kjøtt og meieri.</Text>

			<View style={styles.knappTo}>
				<View style={styles.kolonne}>
					<Knapp
						tittel="Tilbake"
						variant="sekundaer"
						onPress={onTilbake}
						fullbredde
					/>
				</View>
				<View style={styles.kolonne}>
					<Knapp tittel="Fortsett" onPress={onFortsett} fullbredde />
				</View>
			</View>
		</View>
	);
}

function Steg3({
	valgteKategorier,
	togglKategori,
	blokkertAvMattilsyn,
	onTilbake,
	onFortsett,
}: {
	valgteKategorier: string[];
	togglKategori: (v: string) => void;
	blokkertAvMattilsyn: boolean;
	onTilbake: () => void;
	onFortsett: () => void;
}) {
	const kanFortsette = valgteKategorier.length > 0 && !blokkertAvMattilsyn;
	return (
		<View>
			<Text style={styles.seksjonTittel}>Kategorier</Text>
			<Text style={styles.hjelpetekst}>Velg det du vil selge.</Text>
			{KATEGORIER.map((k) => (
				<Avkryssing
					key={k.verdi}
					valgt={valgteKategorier.includes(k.verdi)}
					etikett={k.etikett}
					onPress={() => togglKategori(k.verdi)}
				/>
			))}
			{blokkertAvMattilsyn ? (
				<Text style={styles.varsel}>
					Du har valgt kjøtt eller meieri. Krever Mattilsynet-registrering. Gå
					tilbake og kryss av.
				</Text>
			) : null}
			<View style={styles.knappTo}>
				<View style={styles.kolonne}>
					<Knapp
						tittel="Tilbake"
						variant="sekundaer"
						onPress={onTilbake}
						fullbredde
					/>
				</View>
				<View style={styles.kolonne}>
					<Knapp
						tittel="Fortsett"
						onPress={onFortsett}
						disabled={!kanFortsette}
						fullbredde
					/>
				</View>
			</View>
		</View>
	);
}

function Steg4({
	navn,
	orgnr,
	mattilsynetRegistrert,
	valgteKategorier,
	lagrer,
	lagreFeil,
	onTilbake,
	onOpprett,
}: {
	navn: string;
	orgnr: string | null;
	mattilsynetRegistrert: boolean;
	valgteKategorier: string[];
	lagrer: boolean;
	lagreFeil: string | null;
	onTilbake: () => void;
	onOpprett: () => void;
}) {
	return (
		<View>
			<Text style={styles.seksjonTittel}>Bekreft</Text>

			<Kort style={styles.resultatKort}>
				<Text style={styles.lesEtikett}>Navn</Text>
				<Text style={styles.lesVerdi}>{navn || "—"}</Text>
				<Text style={[styles.lesEtikett, styles.mt12]}>Orgnr</Text>
				<Text style={styles.lesVerdi}>{orgnr ?? "Ikke oppgitt"}</Text>
				<Text style={[styles.lesEtikett, styles.mt12]}>
					Mattilsynet-registrert
				</Text>
				<Text style={styles.lesVerdi}>
					{mattilsynetRegistrert ? "Ja" : "Nei"}
				</Text>
				<Text style={[styles.lesEtikett, styles.mt12]}>Kategorier</Text>
				<Text style={styles.lesVerdi}>
					{valgteKategorier.length > 0
						? valgteKategorier.join(", ")
						: "Ingen valgt"}
				</Text>
			</Kort>

			{lagreFeil ? <Text style={styles.feil}>{lagreFeil}</Text> : null}

			<View style={styles.knappTo}>
				<View style={styles.kolonne}>
					<Knapp
						tittel="Tilbake"
						variant="sekundaer"
						onPress={onTilbake}
						disabled={lagrer}
						fullbredde
					/>
				</View>
				<View style={styles.kolonne}>
					<Knapp
						tittel={lagrer ? "Oppretter..." : "Opprett produsent"}
						onPress={onOpprett}
						disabled={lagrer}
						fullbredde
					/>
				</View>
			</View>
		</View>
	);
}

function Avkryssing({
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
			style={styles.avkryssingRad}
			onPress={onPress}
			accessibilityRole="checkbox"
			accessibilityState={{ checked: valgt }}
			accessibilityLabel={etikett}
		>
			<View
				style={[
					styles.avkryssingBoks,
					valgt ? styles.avkryssingBoksFylt : null,
				]}
			>
				{valgt ? <Text style={styles.avkryssingHake}>✓</Text> : null}
			</View>
			<Text style={styles.avkryssingTekst}>{etikett}</Text>
		</Pressable>
	);
}

function oversettLagreFeil(melding: string): string {
	const lav = melding.toLowerCase();
	if (lav.includes("row-level security") || lav.includes("rls")) {
		return "Tilgangsfeil: brukerbinding mot tenant feilet. Logg ut og inn igjen.";
	}
	if (lav.includes("duplicate key") || lav.includes("unique")) {
		return "Du har allerede en produsent-profil. Gå til hovedsiden.";
	}
	if (lav.includes("violates check constraint")) {
		return "Et felt har ugyldig verdi. Sjekk skjemaet og prøv igjen.";
	}
	if (lav.includes("network") || lav.includes("failed to fetch")) {
		return "Nettverksfeil. Sjekk forbindelsen og prøv igjen.";
	}
	return `Lagring feilet: ${melding}`;
}

const styles = StyleSheet.create({
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.display,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	undertittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 24,
	},
	seksjonTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginTop: 8,
		marginBottom: 12,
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
		marginBottom: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.warning,
	},
	resultatKort: {
		marginTop: 12,
		marginBottom: 12,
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
		fontWeight: theme.font.weight.medium,
	},
	mt12: {
		marginTop: 12,
	},
	knapprad: {
		marginTop: 12,
	},
	knappTo: {
		flexDirection: "row",
		gap: 12,
		marginTop: 16,
	},
	kolonne: {
		flex: 1,
	},
	avkryssingRad: {
		flexDirection: "row",
		alignItems: "center",
		minHeight: theme.touchTargetMin,
		paddingVertical: 8,
	},
	avkryssingBoks: {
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
	avkryssingBoksFylt: {
		backgroundColor: theme.color.primary,
	},
	avkryssingHake: {
		color: theme.color.onPrimary,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
		lineHeight: 20,
	},
	avkryssingTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
		flex: 1,
	},
});
