// app/katalog/index.tsx — Handle-skjerm (M3-T03, MOB-T02, MOB-T05, MOB-T06).
// Tittel «Handle», underoverskrift «Kategorier». Søkefelt. 13 kategori-
// seksjoner med norske etiketter — VISUELL gruppering; hvert kort er ett
// kjøpbart PARTI (kanonisk parti_id, spec/07 §P4) med core-beregnet pris/
// klasse/proveny/tilgjengelig — identisk tallvei som web /butikk (§P2:
// appen er et vindu, ikke en kalkulator). Berikelsen kommer fra core
// hentBerikedePartier (samme funksjon web bruker); avstand beregnes med core
// avstandKm fra valgt nedslagsfelt og vises KUN når felt er satt (ærlig
// fallback som web uten kr_region-cookie). INGEN «Legg i handlekurv» på
// listekortet.
//
// MOB-T06: region-tilstanden leses via components/ui/region (basen først —
// bruker.samtykker.kr_region under RLS — deretter lokal AsyncStorage-
// fallback); RegionBadge («Din region: …» / «Velg sted» → /velg-sted) vises
// øverst (paritet med webs header-badge, T26). Med valgt felt sorteres
// katalogen som web /butikk (T27): avstand er default, chips for
// avstand/sted/produsent/pris (SorteringsVelger) — komparatorene bor i
// components/ui/sortering (samme tie og fallback som web). Uten felt
// beholdes kategori-seksjonene med dagens T05-orden — samme gren som web
// uten kr_region.
// Spec-kilder: spec/07 §P3.1/§P4, design-kanon §5, ordrer/MOB-T05.md,
// ordrer/MOB-T06.md.

import {
	type BeriketParti,
	KATEGORI_ETIKETT,
	KATEGORIER,
	type Kategori,
	kjopbarMengde,
} from "@kortreist/core/domene";
import {
	avstandKm,
	type Nedslagsfelt,
	produsenterIFelt,
	senterpunktFor,
} from "@kortreist/core/geo";
import { hentBerikedePartier } from "@kortreist/core/katalog";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { router } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { PartiKort } from "../../components/ui/PartiKort";
import { RegionBadge } from "../../components/ui/RegionBadge";
import { lesRegionValg, type RegionValg } from "../../components/ui/region";
import { Skjelett } from "../../components/ui/Skjelett";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { SorteringsVelger } from "../../components/ui/SorteringsVelger";
import { type Sortering, sorterPartier } from "../../components/ui/sortering";
import { TekstFelt } from "../../components/ui/TekstFelt";
import { hentGjeldendeBruker } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

// 13 kanoniske kategorier i visningsrekkefølge — verdiregel + etiketter fra
// core (KATEGORIER/KATEGORI_ETIKETT, MOB-T01: ingen skjerm-egen liste).
const KATEGORI_REKKEFOLGE: { nokkel: Kategori; etikett: string }[] =
	KATEGORIER.map((k) => ({ nokkel: k, etikett: KATEGORI_ETIKETT[k] }));

/** Region-tilstanden skjermen trenger for badge + sortering (MOB-T06). */
type RegionTilstand = {
	valg: RegionValg | null;
	feltFunnet: boolean;
	harSenter: boolean;
};

export default function HandleSkjerm() {
	const [partier, setPartier] = useState<BeriketParti[]>([]);
	const [avstander, setAvstander] = useState<Map<string, number>>(new Map());
	const [region, setRegion] = useState<RegionTilstand>({
		valg: null,
		feltFunnet: false,
		harSenter: false,
	});
	const [sortering, setSortering] = useState<Sortering | null>(null);
	const [sok, setSok] = useState("");
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);

	const lastHandle = useCallback(async () => {
		setLaster(true);
		setFeil(null);
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			router.replace("/login");
			return;
		}

		try {
			// Katalog-berikelse fra CORE (§P2/§P4): samme spørring + read-model
			// som web /butikk (produkt + produsent_katalog-viewet + pakkede
			// partier under samme RLS).
			let beriket = await hentBerikedePartier(supabase);

			// Valgt nedslagsfelt (MOB-T06): basen først (bruker.samtykker under
			// RLS — følger kontoen på tvers av kanaler), lokal fallback ellers.
			// Ikke satt → hele katalogen uten avstand — samme oppførsel som web
			// uten kr_region-cookie.
			const valg = await lesRegionValg(supabase, AsyncStorage);
			const kart = new Map<string, number>();
			let feltFunnet = false;
			let harSenter = false;
			if (valg) {
				const { data } = await supabase
					.from("nedslagsfelt")
					.select("*")
					.eq("id", valg.feltId)
					.maybeSingle();
				const felt = (data as Nedslagsfelt | null) ?? null;
				if (felt) {
					feltFunnet = true;
					// Felt-avgrensing (§4.1b-invariant, web-paritet T27): med valgt
					// felt ser kjøperen KUN produsenter i eget felt — produsent-
					// settet kommer fra core produsenterIFelt over FK-ene (0016),
					// ingen felt-logikk i flaten.
					const produsentRefs = [
						...new Map(
							beriket.map((b) => [
								b.produsent.id,
								{
									id: b.produsent.id,
									nedslagsfelt_id: b.produsent.nedslagsfelt_id ?? null,
								},
							]),
						).values(),
					];
					const iFelt = new Set(
						produsenterIFelt(felt, produsentRefs).map((p) => p.id),
					);
					beriket = beriket.filter((b) => iFelt.has(b.produsent.id));

					// Avstand kjøper→hentested (§4.1b): kjøperposisjon = feltets
					// senterpunkt; hentested = partiets geo, ellers produsentens
					// grovkornede posisjon, ellers ingen avstand (ærlig — aldri
					// gjettet). Samme fallback-kjede som web /butikk.
					const senter = senterpunktFor(felt);
					if (senter) {
						harSenter = true;
						for (const b of beriket) {
							const til =
								b.parti.hentested_lat !== 0 || b.parti.hentested_lon !== 0
									? { lat: b.parti.hentested_lat, lon: b.parti.hentested_lon }
									: b.produsent.lat !== 0 || b.produsent.lon !== 0
										? { lat: b.produsent.lat, lon: b.produsent.lon }
										: null;
							if (til) {
								kart.set(
									b.parti.id,
									avstandKm(senter.lat, senter.lon, til.lat, til.lon),
								);
							}
						}
					}
				}
			}

			setPartier(beriket);
			setAvstander(kart);
			setRegion({ valg, feltFunnet, harSenter });
		} catch (e) {
			setFeil(`${(e as Error).message}. Trykk Prøv igjen.`);
		}
		setLaster(false);
	}, []);

	useEffect(() => {
		void lastHandle();
	}, [lastHandle]);

	// Filtrer på søketekst (produkt/produsent/sted — samme felter som web-søket).
	const filtrert = useMemo<BeriketParti[]>(() => {
		const sokLav = sok.trim().toLowerCase();
		if (sokLav.length === 0) return partier;
		return partier.filter(
			(b) =>
				b.produkt.navn.toLowerCase().includes(sokLav) ||
				b.produsent.navn.toLowerCase().includes(sokLav) ||
				b.produsent.sted.toLowerCase().includes(sokLav),
		);
	}, [partier, sok]);

	// Aktiv sortering — samme regel som web /butikk (T27): med valgt felt er
	// avstand default; avstand uten senterpunkt kan ikke regnes (→ ingen);
	// uten felt finnes ingen sorterings-UI (webs SorteringsVelger rendres kun
	// med felt).
	const aktivSort = useMemo<Sortering | undefined>(() => {
		if (!region.feltFunnet) return undefined;
		const onsket = sortering ?? "avstand";
		if (onsket === "avstand" && !region.harSenter) return undefined;
		return onsket;
	}, [region, sortering]);

	// Med aktiv sortering: flat liste i web-identisk rekkefølge (komparatorene
	// i components/ui/sortering — samme tie som web).
	const sortert = useMemo<BeriketParti[]>(
		() => (aktivSort ? sorterPartier(filtrert, aktivSort, avstander) : []),
		[aktivSort, filtrert, avstander],
	);

	// Uten sortering: grupper pr. kategori. Rekkefølgen i hver gruppe arver
	// core-ordenen (produktnavn nb, parti-id); web-paritet uten valgt
	// sortering: kjøpbare først (stabil sort — kjopbarMengde fra core, samme
	// default-orden som sorterPartier uten sortering).
	const grupper = useMemo<Map<Kategori, BeriketParti[]>>(() => {
		const ut = new Map<Kategori, BeriketParti[]>();
		for (const k of KATEGORI_REKKEFOLGE) {
			ut.set(k.nokkel, []);
		}
		for (const b of filtrert) {
			ut.get(b.produkt.kategori)?.push(b);
		}
		for (const [nokkel, liste] of ut) {
			ut.set(
				nokkel,
				[...liste].sort(
					(a, b) =>
						Number(kjopbarMengde(b.parti) > 0) -
						Number(kjopbarMengde(a.parti) > 0),
				),
			);
		}
		return ut;
	}, [filtrert]);

	return (
		<SkjermSkall visHeader={false}>
			<Text style={styles.tittel}>Handle</Text>
			<Text style={styles.undertittel}>
				{aktivSort ? "Varer i ditt nedslagsfelt" : "Kategorier"}
			</Text>

			<View style={styles.badgeRad}>
				<RegionBadge valg={region.valg} />
			</View>

			<View style={styles.sokRad}>
				<TekstFelt
					etikett="Søk i varer"
					placeholder="F.eks. egg, gulrot, fisk..."
					value={sok}
					onChangeText={setSok}
					autoCapitalize="none"
					autoCorrect={false}
				/>
			</View>

			<View style={styles.handlinger}>
				<Knapp
					tittel="Til handlekurv"
					variant="sekundaer"
					onPress={() => router.push("/kurv")}
				/>
			</View>

			{feil ? (
				<View>
					<Text style={styles.feil}>{feil}</Text>
					<View style={styles.knapprad}>
						<Knapp
							tittel="Prøv igjen"
							variant="sekundaer"
							onPress={() => void lastHandle()}
							fullbredde
						/>
					</View>
				</View>
			) : null}

			{laster ? (
				<View style={styles.lasteblokk}>
					<Skjelett høyde={180} radius={theme.radius.lg} />
					<Skjelett bredde="60%" høyde={20} />
					<Skjelett bredde="40%" høyde={16} />
					<Skjelett høyde={180} radius={theme.radius.lg} />
					<Skjelett bredde="60%" høyde={20} />
				</View>
			) : null}

			{!laster && !feil && aktivSort ? (
				<View style={styles.sortertSeksjon}>
					<SorteringsVelger valgt={aktivSort} onVelg={(s) => setSortering(s)} />
					<Text style={styles.kategoriAntall}>
						{sortert.length} {sortert.length === 1 ? "vare" : "varer"}
					</Text>
					{sortert.map((b) => (
						<PartiKort
							key={b.parti.id}
							b={b}
							avstandKm={avstander.get(b.parti.id) ?? null}
						/>
					))}
				</View>
			) : null}

			{!laster && !feil && !aktivSort
				? KATEGORI_REKKEFOLGE.map((k) => {
						const liste = grupper.get(k.nokkel) ?? [];
						if (liste.length === 0) return null;
						return (
							<View key={k.nokkel} style={styles.kategoriSeksjon}>
								<Text style={styles.kategoriTittel}>{k.etikett}</Text>
								<Text style={styles.kategoriAntall}>
									{liste.length} {liste.length === 1 ? "vare" : "varer"}
								</Text>
								{liste.map((b) => (
									<PartiKort
										key={b.parti.id}
										b={b}
										avstandKm={avstander.get(b.parti.id) ?? null}
									/>
								))}
							</View>
						);
					})
				: null}

			{!laster && !feil && partier.length === 0 ? (
				<Text style={styles.tom}>
					Ingen varer i Handle akkurat nå. Sjekk igjen senere.
				</Text>
			) : null}
		</SkjermSkall>
	);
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
		fontSize: theme.font.size.h3,
		color: theme.color.textSecondary,
		marginBottom: 8,
	},
	badgeRad: {
		marginBottom: 12,
	},
	sokRad: {
		marginBottom: 8,
	},
	handlinger: {
		flexDirection: "row",
		marginBottom: 8,
	},
	feil: {
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.error,
	},
	tom: {
		marginTop: 24,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
	knapprad: {
		marginTop: 16,
	},
	lasteblokk: {
		marginTop: 16,
	},
	sortertSeksjon: {
		marginTop: 16,
	},
	kategoriSeksjon: {
		marginTop: 24,
	},
	kategoriTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	kategoriAntall: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginBottom: 8,
	},
});
