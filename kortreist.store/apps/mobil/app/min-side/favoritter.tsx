// /min-side/favoritter — MOB-T12: favoritter/handleliste, native paritet med
// web /min-side/favoritter (WEB-T22, spec/07 §P3.1). Favorittene bor i
// favoritt-tabellen (0027) under RLS — de følger kontoen på tvers av
// kanaler (web/app/agent), aldri app-lokal lagring.
//
//   * Lesing via core-transporten (favoritt-rader under egen RLS) +
//     katalog-berikelse med SAMME kilde som kurven (parti + produkt +
//     produsent_katalog 0023 — aldri persondata).
//   * Favoritt-PRODUKTER er handlelisten: «tilgjengelig» = katalog-
//     definisjonen (0006) via erTilgjengelig; ETT parti per produkt velges
//     deterministisk (velgHandlelisteParti: kortest holdbarhet, svinn-først,
//     så laveste id) — core-regler, skjermen regner aldri selv (§P2).
//   * «Legg alle tilgjengelige i kurv» → legg_i_kurv-RPC (0013) per valgt
//     parti, mengde 1 — NØYAKTIG samme regel som webs legg-i-kurv-route
//     (aldri klientside-reimplementasjon av kurven, byggespec §10/F4).
//     Utilgjengelige favoritter hoppes over og telles ærlig. Etterpå vises
//     synlig vei til den delte kurven («Se kurven»).
//   * Fjerning med samme HjerteToggle som web (optimistisk + revert,
//     core-transporten settFavorittStatus under RLS).
//   * Trykk på et tilgjengelig favorittprodukt → /vare/[parti_id] (kanonisk
//     parti-anker, §P4). Favoritt-produsenter lenker til /produsent/[id].
//   * Uinnlogget → /login (ærlig tilstand).

import { type BeriketParti, prisInklMva } from "@kortreist/core/domene";
import { erTilgjengelig, velgHandlelisteParti } from "@kortreist/core/favoritt";
import { enhetspris } from "@kortreist/core/format";
import {
	type PartiRad,
	type ProduktRad,
	type ProdusentKatalogRad,
	tilParti,
	tilProdukt,
	tilProdusent,
} from "@kortreist/core/lesemodell";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { HjerteToggle } from "../../components/ui/HjerteToggle";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { hentGjeldendeBruker } from "../../lib/auth";
import { supabase } from "../../lib/supabase";
import { theme } from "../../theme";

/** Tilgjengelig favoritt-produkt med ETT deterministisk valgt parti. */
export type HandlelisteVare = {
	produktId: string;
	beriket: BeriketParti;
};

/** Utilgjengelig favoritt-produkt (vises ærlig, hoppes over av kurv-fyllet). */
export type UtilgjengeligFavoritt = { produktId: string; navn: string };

/** Favoritt-produsent fra katalog-viewet (0023 — aldri persondata). */
export type FavorittProdusent = {
	id: string;
	navn: string;
	sted: string | null;
	region: string | null;
};

/** Resultattekst for «legg alle tilgjengelige i kurv» — webs språk (T22). */
export function leggIKurvMelding(lagt: number, hoppetOver: number): string {
	const forste =
		lagt > 0
			? `${lagt} ${lagt === 1 ? "vare" : "varer"} lagt i kurven.`
			: "Ingen varer ble lagt i kurven.";
	const andre =
		hoppetOver > 0
			? ` ${hoppetOver} ${hoppetOver === 1 ? "favoritt er" : "favoritter er"} ikke tilgjengelig nå og ble hoppet over.`
			: "";
	return forste + andre;
}

/** Rad for et TILGJENGELIG favorittprodukt — ren presentasjon. */
export function FavorittProduktRad({
	vare,
	onAapne,
	onFjernet,
}: {
	vare: HandlelisteVare;
	onAapne: () => void;
	onFjernet: () => void;
}) {
	const { parti, produkt, produsent } = vare.beriket;
	const pris = prisInklMva(parti.pris_grunnlag);
	return (
		<View style={styles.rad}>
			<Pressable
				onPress={onAapne}
				accessibilityRole="button"
				accessibilityLabel={`Åpne ${produkt.navn}`}
				style={({ pressed }) => [
					styles.radTrykk,
					pressed ? { backgroundColor: theme.color.subtle } : null,
				]}
			>
				<Text style={styles.radTittel}>{produkt.navn}</Text>
				<Text style={styles.radDetalj}>
					{`${produsent.navn} · ${enhetspris(pris, produkt.enhet)}`}
				</Text>
			</Pressable>
			<HjerteToggle
				type="produkt"
				malId={vare.produktId}
				navn={produkt.navn}
				aktivStart
				onEndret={onFjernet}
			/>
		</View>
	);
}

/** Rad for et utilgjengelig favorittprodukt — ærlig tilstand. */
export function UtilgjengeligRad({
	favoritt,
	onFjernet,
}: {
	favoritt: UtilgjengeligFavoritt;
	onFjernet: () => void;
}) {
	return (
		<View style={styles.rad}>
			<View style={styles.radTrykk}>
				<Text style={styles.radTittelDempet}>{favoritt.navn}</Text>
				<Text style={styles.radDetalj}>— ikke tilgjengelig nå</Text>
			</View>
			<HjerteToggle
				type="produkt"
				malId={favoritt.produktId}
				navn={favoritt.navn}
				aktivStart
				onEndret={onFjernet}
			/>
		</View>
	);
}

/** Rad for en favoritt-produsent — lenker til produsentsiden. */
export function FavorittProdusentRad({
	produsent,
	onAapne,
	onFjernet,
}: {
	produsent: FavorittProdusent;
	onAapne: () => void;
	onFjernet: () => void;
}) {
	const sted = [produsent.sted, produsent.region].filter(Boolean).join(", ");
	return (
		<View style={styles.rad}>
			<Pressable
				onPress={onAapne}
				accessibilityRole="button"
				accessibilityLabel={`Åpne produsenten ${produsent.navn}`}
				style={({ pressed }) => [
					styles.radTrykk,
					pressed ? { backgroundColor: theme.color.subtle } : null,
				]}
			>
				<Text style={styles.radTittel}>{produsent.navn}</Text>
				{sted ? <Text style={styles.radDetalj}>{sted}</Text> : null}
			</Pressable>
			<HjerteToggle
				type="produsent"
				malId={produsent.id}
				navn={produsent.navn}
				aktivStart
				onEndret={onFjernet}
			/>
		</View>
	);
}

type PartiMedOpphavRad = PartiRad & {
	produkt: (ProduktRad & { produsent: ProdusentKatalogRad | null }) | null;
};

export default function Favoritter() {
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [tilgjengelige, setTilgjengelige] = useState<HandlelisteVare[]>([]);
	const [utilgjengelige, setUtilgjengelige] = useState<UtilgjengeligFavoritt[]>(
		[],
	);
	const [produsenter, setProdusenter] = useState<FavorittProdusent[]>([]);
	const [leggerIKurv, setLeggerIKurv] = useState(false);
	const [kurvResultat, setKurvResultat] = useState<{
		lagt: number;
		hoppetOver: number;
		feilet: boolean;
	} | null>(null);

	// ---------- lesing: egne favoritter (RLS) + katalog-berikelse ----------
	const last = useCallback(async () => {
		setFeil(null);
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			router.replace("/login");
			return;
		}
		try {
			// Egne favoritter i lagringsrekkefølge (RLS: kun egne rader).
			const favRes = await supabase
				.from("favoritt")
				.select("produkt_id, produsent_id, opprettet")
				.order("opprettet", { ascending: false });
			if (favRes.error) throw new Error(favRes.error.message);
			const produktIds = (favRes.data ?? [])
				.map((f) => f.produkt_id)
				.filter((id): id is string => id !== null);
			const produsentIds = (favRes.data ?? [])
				.map((f) => f.produsent_id)
				.filter((id): id is string => id !== null);

			// Katalog-berikelse: partier + produkt + produsent_katalog — samme
			// kilde som kurv-berikelsen (core kurv.ts); ETT parti per produkt
			// velges av core-regelen (velgHandlelisteParti). Produkt- og
			// produsent-grenene er uavhengige etter favoritt-lesingen og
			// lastes parallelt (ingen unødvendig spørrings-vannfall).
			const lastProdukter = async (): Promise<{
				valgte: HandlelisteVare[];
				borte: UtilgjengeligFavoritt[];
			}> => {
				const valgte: HandlelisteVare[] = [];
				const borte: UtilgjengeligFavoritt[] = [];
				if (produktIds.length === 0) return { valgte, borte };
				const partiRes = await supabase
					.from("parti")
					.select("*, produkt(*, produsent:produsent_katalog(*))")
					.in("produkt_id", produktIds)
					.eq("status", "pakket");
				if (partiRes.error) throw new Error(partiRes.error.message);
				const rader = (partiRes.data ?? []) as PartiMedOpphavRad[];
				for (const pid of produktIds) {
					const kandidater = rader.filter((r) => r.produkt_id === pid);
					const valgt = velgHandlelisteParti(kandidater);
					const rad = valgt
						? kandidater.find((r) => r.id === valgt.id)
						: undefined;
					if (rad?.produkt?.produsent) {
						const { produkt: produktRad, ...partiRad } = rad;
						const { produsent: produsentRad, ...produktFelter } = produktRad!;
						const produsent = tilProdusent(produsentRad!);
						if (produsent) {
							valgte.push({
								produktId: pid,
								beriket: {
									parti: tilParti(partiRad as PartiRad),
									produkt: tilProdukt(produktFelter as ProduktRad),
									produsent,
								},
							});
							continue;
						}
					}
					borte.push({ produktId: pid, navn: "" });
				}
				// Navn på utilgjengelige favoritter (produkt er offentlig lesbart).
				if (borte.length > 0) {
					const navnRes = await supabase
						.from("produkt")
						.select("id, navn")
						.in(
							"id",
							borte.map((b) => b.produktId),
						);
					const navn = new Map(
						(navnRes.error ? [] : (navnRes.data ?? [])).map((p) => [
							p.id,
							p.navn,
						]),
					);
					for (const b of borte) {
						b.navn = navn.get(b.produktId) ?? "Ukjent produkt";
					}
				}
				return { valgte, borte };
			};

			// Favoritt-produsenter via katalog-viewet (0023 — aldri persondata).
			const lastProdusenter = async (): Promise<FavorittProdusent[]> => {
				if (produsentIds.length === 0) return [];
				const prodRes = await supabase
					.from("produsent_katalog")
					.select("id, navn, sted, region")
					.in("id", produsentIds);
				return (prodRes.error ? [] : (prodRes.data ?? [])).flatMap((p) =>
					p.id && p.navn
						? [{ id: p.id, navn: p.navn, sted: p.sted, region: p.region }]
						: [],
				);
			};

			const [{ valgte, borte }, prodListe] = await Promise.all([
				lastProdukter(),
				lastProdusenter(),
			]);

			setTilgjengelige(valgte);
			setUtilgjengelige(borte);
			setProdusenter(prodListe);
		} catch (e) {
			setFeil(
				`Kunne ikke laste favorittene: ${e instanceof Error ? e.message : "ukjent feil"}`,
			);
		} finally {
			setLaster(false);
		}
	}, []);

	useFocusEffect(
		useCallback(() => {
			void last();
		}, [last]),
	);

	// ---------- «legg alle tilgjengelige i kurv» (webs T22-regel) ----------
	async function leggAlleIKurv() {
		if (leggerIKurv || tilgjengelige.length === 0) return;
		setLeggerIKurv(true);
		setKurvResultat(null);
		let lagt = 0;
		let feilet = false;
		for (const vare of tilgjengelige) {
			// Re-sjekk tilgjengelighet i kode (0006-definisjonen) — ærlig hopp
			// hvis varen forsvant mellom lasting og trykk.
			if (!erTilgjengelig(vare.beriket.parti)) continue;
			const rpc = await supabase.rpc("legg_i_kurv", {
				p_parti_id: vare.beriket.parti.id,
				p_mengde: 1,
			});
			if (rpc.error) {
				feilet = true;
				break;
			}
			lagt += 1;
		}
		setKurvResultat({
			lagt,
			hoppetOver: utilgjengelige.length + (tilgjengelige.length - lagt),
			feilet,
		});
		setLeggerIKurv(false);
	}

	const harFavoritter =
		tilgjengelige.length > 0 ||
		utilgjengelige.length > 0 ||
		produsenter.length > 0;

	return (
		<SkjermSkall tittel="Favoritter" tilbakeTil="/min-side">
			<Text style={styles.tittel}>Favoritter</Text>
			<Text style={styles.ingress}>
				Handlelisten din: produkter og produsenter du har merket med hjertet —
				de følger kontoen din i alle kanaler.
			</Text>

			{feil ? (
				<Text accessibilityRole="alert" style={styles.feilTekst}>
					{feil}
				</Text>
			) : null}

			{kurvResultat ? (
				<Kort style={styles.resultatKort}>
					<Text
						accessibilityRole={kurvResultat.feilet ? "alert" : "text"}
						style={kurvResultat.feilet ? styles.feilTekst : styles.resultat}
					>
						{kurvResultat.feilet
							? `Noe gikk galt da varene skulle legges i kurven. Prøv igjen. (${kurvResultat.lagt} rakk inn.)`
							: leggIKurvMelding(kurvResultat.lagt, kurvResultat.hoppetOver)}
					</Text>
					{kurvResultat.lagt > 0 ? (
						<View style={styles.resultatKnapp}>
							<Knapp
								tittel="Se kurven"
								onPress={() => router.push("/kurv")}
								tilgjengelighetEtikett="Gå til handlekurven"
							/>
						</View>
					) : null}
				</Kort>
			) : null}

			{laster ? (
				<Text style={styles.status}>Laster…</Text>
			) : !harFavoritter ? (
				<Kort style={styles.tomKort}>
					<Text style={styles.tomTittel}>Ingen favoritter ennå</Text>
					<Text style={styles.tomTekst}>
						Trykk på hjertet på et produkt, så samles favorittene dine her.
					</Text>
					<View style={styles.resultatKnapp}>
						<Knapp
							tittel="Gå til butikken"
							onPress={() => router.push("/katalog")}
						/>
					</View>
				</Kort>
			) : (
				<>
					{/* ---------- handleliste: favoritt-produkter ---------- */}
					<Text style={styles.seksjonTittel}>
						{`Produkter (${tilgjengelige.length + utilgjengelige.length})`}
					</Text>
					{tilgjengelige.length > 0 ? (
						<View style={styles.kurvKnapp}>
							<Knapp
								tittel={
									leggerIKurv
										? "Legger i kurven…"
										: `Legg alle tilgjengelige i kurv (${tilgjengelige.length})`
								}
								disabled={leggerIKurv}
								onPress={() => void leggAlleIKurv()}
								fullbredde
							/>
						</View>
					) : null}
					{tilgjengelige.length + utilgjengelige.length === 0 ? (
						<Text style={styles.tomTekst}>
							Ingen favorittprodukter ennå — hjertet på produktsiden legger dem
							til.
						</Text>
					) : (
						<Kort style={styles.listeKort}>
							{tilgjengelige.map((v) => (
								<FavorittProduktRad
									key={v.produktId}
									vare={v}
									onAapne={() => router.push(`/vare/${v.beriket.parti.id}`)}
									onFjernet={() => void last()}
								/>
							))}
							{utilgjengelige.map((u) => (
								<UtilgjengeligRad
									key={u.produktId}
									favoritt={u}
									onFjernet={() => void last()}
								/>
							))}
						</Kort>
					)}

					{/* ---------- produsenter du følger ---------- */}
					<Text style={styles.seksjonTittel}>
						{`Produsenter (${produsenter.length})`}
					</Text>
					{produsenter.length === 0 ? (
						<Text style={styles.tomTekst}>
							Ingen favorittprodusenter ennå — hjertet på produsentsiden følger
							produsenten.
						</Text>
					) : (
						<Kort style={styles.listeKort}>
							{produsenter.map((p) => (
								<FavorittProdusentRad
									key={p.id}
									produsent={p}
									onAapne={() => router.push(`/produsent/${p.id}`)}
									onFjernet={() => void last()}
								/>
							))}
						</Kort>
					)}
				</>
			)}
		</SkjermSkall>
	);
}

const styles = StyleSheet.create({
	tittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	ingress: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
		marginBottom: 16,
	},
	seksjonTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textSecondary,
		textTransform: "uppercase",
		letterSpacing: 0.5,
		marginTop: 16,
		marginBottom: 8,
	},
	kurvKnapp: {
		marginBottom: 12,
	},
	listeKort: {
		padding: 0,
		marginBottom: 8,
	},
	rad: {
		minHeight: theme.touchTargetMin,
		flexDirection: "row",
		alignItems: "center",
		paddingHorizontal: 16,
		paddingVertical: 10,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	radTrykk: {
		flex: 1,
		minHeight: theme.touchTargetMin,
		justifyContent: "center",
		marginRight: 12,
	},
	radTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
	},
	radTittelDempet: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textSecondary,
	},
	radDetalj: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		marginTop: 2,
	},
	resultatKort: {
		marginBottom: 16,
	},
	resultat: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
	},
	feilTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.error,
		marginBottom: 4,
	},
	resultatKnapp: {
		marginTop: 12,
	},
	status: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
	},
	tomKort: {
		alignItems: "flex-start",
	},
	tomTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
		marginBottom: 4,
	},
	tomTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textSecondary,
		marginBottom: 8,
	},
});
