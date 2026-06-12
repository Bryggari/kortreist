// Checkout — MOB-T10 (spec/07 §P2/§P5.3): de juridiske server-gatene fra web
// (T35 angrerett, T36 betalingspliktig knapp + nøkkelopplysninger, T37
// terskel-bekreftelse, T38 klasse-2/avvik-aksept, T39 øreavrunding opt-in)
// speiles som PÅKREVDE FELT — ikke app-prosa. Reglene bor i core og DB:
//
//   - Linjene leses via core (hentMinKurv + berikMinKurv + tilCheckoutLinjer)
//     — samme kodevei som kurv-skjermen (MOB-T09) og web. Hver CheckoutLinje
//     bærer core-avledet angrerett (angrerettStatus), kvalitetsklasse og
//     avvik (avviksTekst) — skjermen dikter aldri en juridisk påstand.
//   - Alle beløp kommer fra core-kontrakten (utkastFraCheckoutLinjer →
//     byggOrdreUtkast, §7) — samme prisformel som web og agent (§P2:
//     «appen er et vindu, ikke en kalkulator»).
//   - Terskel-regelen er core terskelKravFor (UVANLIG_MENGDE_TERSKEL +
//     UVANLIG_TOTAL_TERSKEL_INKL_MVA) — én terskel for alle kanaler.
//   - Bekreftelsene persisteres på kurv-raden (avvik_aksept 0031,
//     terskel_bekreftelse 0033 — eier-RLS, samme jsonb-form som web
//     POST /api/vipps/start) FØR betaling, slik at DB-RPC-en
//     ordre_betalt_hendelse_b logger dem på ordre/ordrelinje i betalings-
//     øyeblikket («som del av avtalen», vilkår § 6) — logget server-side.
//   - §P5.3: en gate som alt er bekreftet i en annen kanal (agent N3 / web)
//     ligger i basen på kurv-raden. Appen leser status, viser den og krever
//     IKKE ny bekreftelse; eksisterende tidsstempel bevares uendret
//     («beslutning tas én gang»).
//   - Øreavrunding (T39, mfl. § 11 (4)): KUN aktivt opt-in (init false,
//     aldri forhåndsvalgt); p_avrund_oppover settes fra valget — aldri
//     hardkodet. Kvitteringen viser RPC-svarets avrunding_til_stiftelse
//     som EGEN linje kun når beløpet finnes.
//   - Betaling bak simulert core-adapter (WEB-T12: opprettBetaling →
//     hentVippsAdapter); «simulert»-flagget leses fra vippsModus().
//
// Flyt i to steg (web T11-paritet): (1) skjema — totalpris tidlig, 7 felt
// enkolonne med inline-validering, gatene som påkrevde avkryssinger ved
// varelinjene; (2) bestillingssteg UTEN scroll — nøkkelopplysningene
// (angrl. § 16 (1): § 8 (1) a/e + angrerett/avvik per linje) i fremhevet
// form UMIDDELBART før knappen «Bestill med betalingsplikt» (§ 16 (2)),
// synlig uten scroll. Ingen konto-/passordfelt i kassen.

import type { Json } from "@kortreist/core/db.types";
import {
	klasseEtikett,
	type OrdreLinjeUtkast,
	type OrdreUtkast,
} from "@kortreist/core/domene";
import {
	kroner,
	kronerDesimal,
	mengde as mengdeFormat,
} from "@kortreist/core/format";
import { berikMinKurv, hentMinKurv, type MinKurv } from "@kortreist/core/kurv";
import {
	type CheckoutLinje,
	type TerskelKrav,
	terskelKravFor,
	tilCheckoutLinjer,
	utkastFraCheckoutLinjer,
	validerKjøpsgater,
} from "@kortreist/core/ordre";
import type { KortreistKlient } from "@kortreist/core/supabase";
import { ANGRERETT_ETIKETT } from "@kortreist/core/validering";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Knapp } from "../../components/ui/Knapp";
import { Kort } from "../../components/ui/Kort";
import { SkjermSkall } from "../../components/ui/SkjermSkall";
import { TekstFelt } from "../../components/ui/TekstFelt";
import { hentGjeldendeBruker } from "../../lib/auth";
import { settHandoffMaal } from "../../lib/linking";
import { supabase } from "../../lib/supabase";
import { opprettBetaling, vippsModus } from "../../lib/vipps";
import { theme } from "../../theme";

// ------------------------------------------------------------------
// Gate-logikk (ren, eksportert — verify-MOB-T10 kjører NØYAKTIG denne koden)
// ------------------------------------------------------------------

/** Avviks-gate for én linje (T38, fkjl. § 15 (2)): server-avledet tekst. */
export type AvvikKrav = {
	parti_id: string;
	produkt_navn: string;
	/** Core-avledet opplyst avvik (avviksTekst i tilCheckoutLinjer). */
	tekst: string;
	kvalitetsklasse: string | null;
};

/** Alle gate-krav kassen MÅ innhente for disse linjene (core-regler). */
export type GateKrav = {
	avvik: AvvikKrav[];
	terskel: TerskelKrav;
};

/** Kravene avledes av core: avvik fra tilCheckoutLinjer-linjene (avviksTekst),
 *  terskel fra terskelKravFor — aldri en app-egen regel. */
export function gateKravFor(
	linjer: CheckoutLinje[],
	varesumInklMva: number,
): GateKrav {
	return {
		avvik: linjer.flatMap((l) =>
			typeof l.avvik === "string"
				? [
						{
							parti_id: l.parti_id,
							produkt_navn: l.produkt_navn,
							tekst: l.avvik,
							kvalitetsklasse: l.kvalitetsklasse ?? null,
						},
					]
				: [],
		),
		terskel: terskelKravFor(linjer, varesumInklMva),
	};
}

/** Bekreftelse logget i en annen kanal (§P5.3) — lest fra kurv-raden. */
export type KryssKanalBekreftelser = {
	/** parti_id → {akseptert_tid, avvik} fra kurv.avvik_aksept (0031). */
	avvik: ReadonlyMap<string, { akseptert_tid: string; avvik: string }>;
	/** parti_id → {bekreftet_tid, mengde, enhet} fra
	 *  kurv.terskel_bekreftelse->'linjer' (0033). */
	terskelLinjer: ReadonlyMap<
		string,
		{ bekreftet_tid: string; mengde: number; enhet: string }
	>;
	/** kurv.terskel_bekreftelse->'total' (0033). */
	terskelTotal: { bekreftet_tid: string; varesum_inkl_mva: number } | null;
};

function somObjekt(v: Json | null | undefined): { [k: string]: Json } | null {
	return typeof v === "object" && v !== null && !Array.isArray(v)
		? (v as { [k: string]: Json })
		: null;
}

/** Defensiv parsing av kurv-radens gate-kolonner (jsonb — aldri stol blindt
 *  på fasongen). Form: se 0031/0033 og web POST /api/vipps/start. */
export function lesKryssKanalBekreftelser(
	avvikAksept: Json | null,
	terskelBekreftelse: Json | null,
): KryssKanalBekreftelser {
	const avvik = new Map<string, { akseptert_tid: string; avvik: string }>();
	const aksept = somObjekt(avvikAksept);
	if (aksept) {
		for (const [partiId, rå] of Object.entries(aksept)) {
			const o = somObjekt(rå);
			if (
				o &&
				typeof o.akseptert_tid === "string" &&
				typeof o.avvik === "string"
			) {
				avvik.set(partiId, { akseptert_tid: o.akseptert_tid, avvik: o.avvik });
			}
		}
	}
	const terskelLinjer = new Map<
		string,
		{ bekreftet_tid: string; mengde: number; enhet: string }
	>();
	let terskelTotal: KryssKanalBekreftelser["terskelTotal"] = null;
	const terskel = somObjekt(terskelBekreftelse);
	if (terskel) {
		const linjer = somObjekt(terskel.linjer);
		if (linjer) {
			for (const [partiId, rå] of Object.entries(linjer)) {
				const o = somObjekt(rå);
				if (
					o &&
					typeof o.bekreftet_tid === "string" &&
					typeof o.mengde === "number" &&
					typeof o.enhet === "string"
				) {
					terskelLinjer.set(partiId, {
						bekreftet_tid: o.bekreftet_tid,
						mengde: o.mengde,
						enhet: o.enhet,
					});
				}
			}
		}
		const total = somObjekt(terskel.total);
		if (
			total &&
			typeof total.bekreftet_tid === "string" &&
			typeof total.varesum_inkl_mva === "number"
		) {
			terskelTotal = {
				bekreftet_tid: total.bekreftet_tid,
				varesum_inkl_mva: total.varesum_inkl_mva,
			};
		}
	}
	return { avvik, terskelLinjer, terskelTotal };
}

/** Avviks-gater som alt er akseptert i en annen kanal: oppføringen må gjelde
 *  NØYAKTIG samme server-avledede avvikstekst — ellers kreves ny aksept. */
export function kryssBekreftedeAvvik(
	krav: AvvikKrav[],
	kryss: KryssKanalBekreftelser,
): ReadonlySet<string> {
	const sett = new Set<string>();
	for (const a of krav) {
		const eksisterende = kryss.avvik.get(a.parti_id);
		if (eksisterende && eksisterende.avvik === a.tekst) sett.add(a.parti_id);
	}
	return sett;
}

/** Terskel-gater som alt er bekreftet i en annen kanal: oppføringen må gjelde
 *  NØYAKTIG samme mengde og enhet — en endret kurv krever ny bekreftelse. */
export function kryssBekreftedeTerskelLinjer(
	krav: TerskelKrav,
	kryss: KryssKanalBekreftelser,
): ReadonlySet<string> {
	const sett = new Set<string>();
	for (const t of krav.linjer) {
		const eksisterende = kryss.terskelLinjer.get(t.parti_id);
		if (
			eksisterende &&
			eksisterende.mengde === t.mengde &&
			eksisterende.enhet === t.enhet
		) {
			sett.add(t.parti_id);
		}
	}
	return sett;
}

/** Total-gaten er kryss-bekreftet kun for NØYAKTIG samme varesum. */
export function erKryssBekreftetTotal(
	krav: TerskelKrav,
	kryss: KryssKanalBekreftelser,
): boolean {
	return (
		krav.total !== null &&
		kryss.terskelTotal !== null &&
		kryss.terskelTotal.varesum_inkl_mva === krav.total.varesum_inkl_mva
	);
}

/** Bekreftelses-tilstanden i kassen. Settene inkluderer både ferske
 *  avkryssinger og kryss-kanal-bekreftelser (§P5.3 — kreves ikke på nytt). */
export type GateBekreftelser = {
	aksepterteAvvik: ReadonlySet<string>;
	bekreftedeTerskelLinjer: ReadonlySet<string>;
	terskelTotalBekreftet: boolean;
	/** § 16 (2): trykket på knappen merket med betalingsplikt — eneste vei
	 *  til betaling. false = kjøpet er blokkert. */
	betalingspliktBekreftet: boolean;
};

/** Gate-dommen: betaling får KUN starte når alle krav er bekreftet — samme
 *  utfall som webs 409-håndheving (beginOrder / POST /api/vipps/start).
 *  Avvik/terskel-AVVISNINGEN er core-rot validerKjøpsgater (revisor-funn F1):
 *  mobil-kassen avleder ingen terskel lokalt og re-implementerer ingen
 *  blokkering — den kaller den ENE delte funksjonen og legger KUN den kanal-
 *  spesifikke betalingsplikt-gaten (§ 16 (2) — knappen i steg 2) på toppen. */
export function vurderGater(
	kravEllerLinjer: GateKrav | CheckoutLinje[],
	bEllerVaresum: GateBekreftelser | number,
	b3?: GateBekreftelser,
): { klar: boolean; mangler: string[] } {
	// To kallformer mot samme delte core-håndheving (F1):
	//   vurderGater(linjer, varesum, b)  — fra DB-prisbare linjer (skjermen)
	//   vurderGater(krav, b)             — fra et alt avledet GateKrav
	// Begge ender i ÉN core-rot validerKjøpsgater-kall. Et GateKrav projiseres
	// til en minimal CheckoutLinje-liste (kun feltene gaten leser); varesummen
	// for total-gaten hentes da fra krav.terskel.total. Bekreftelses-settene
	// faller tilbake til tomt (?? []) slik at et manglende sett BLOKKERER i
	// stedet for å kaste. Ingen lokal terskel-avledning — terskelKravFor (via
	// gateKravFor / krav) er den eneste kilden.
	let linjer: CheckoutLinje[];
	let varesumInklMva: number;
	let b: GateBekreftelser;
	if (Array.isArray(kravEllerLinjer)) {
		linjer = kravEllerLinjer;
		varesumInklMva = bEllerVaresum as number;
		b = b3 as GateBekreftelser;
	} else {
		const krav = kravEllerLinjer;
		linjer = [
			...krav.avvik.map((a) => gateLinje(a.parti_id, a.produkt_navn, a.tekst)),
			...krav.terskel.linjer.map((t) =>
				gateLinje(t.parti_id, t.produkt_navn, null, t.mengde, t.enhet),
			),
		];
		varesumInklMva = krav.terskel.total?.varesum_inkl_mva ?? 0;
		b = bEllerVaresum as GateBekreftelser;
	}
	const dom = validerKjøpsgater(linjer, varesumInklMva, {
		aksepterteAvvik: b.aksepterteAvvik ?? [],
		bekreftedeTerskelLinjer: b.bekreftedeTerskelLinjer ?? [],
		terskelTotalBekreftet: b.terskelTotalBekreftet === true,
	});
	const mangler: string[] = [];
	for (const a of dom.manglerAvvik) mangler.push(`avvik:${a.parti_id}`);
	for (const t of dom.manglerTerskel.linjer)
		mangler.push(`terskel:${t.parti_id}`);
	if (dom.manglerTerskel.total !== null) mangler.push("terskel:total");
	if (!b.betalingspliktBekreftet) mangler.push("betalingsplikt");
	return { klar: dom.ok && b.betalingspliktBekreftet, mangler };
}

/** Minimal CheckoutLinje-projeksjon for validerKjøpsgater — kun feltene gaten
 *  faktisk leser (parti_id, produkt_navn, avvik, mengde, enhet). Resten er
 *  irrelevant for dommen og fylles nøytralt. */
function gateLinje(
	parti_id: string,
	produkt_navn: string,
	avvik: string | null,
	mengde = 0,
	enhet = "",
): CheckoutLinje {
	return {
		parti_id,
		produkt_navn,
		enhet,
		produsent_id: "",
		produsent_navn: "",
		produsent_sted: "",
		mengde,
		pris_grunnlag: 0,
		selger_av_rekord: "produsent",
		hentested: "",
		hentested_lat: 0,
		hentested_lon: 0,
		avvik,
	};
}

/** kurv.avvik_aksept-payload (0031) — samme form som web POST /api/vipps/start.
 *  Kryss-kanal-aksepter beholder sitt OPPRINNELIGE tidsstempel (§P5.3:
 *  beslutningen ble tatt én gang); ferske aksepter stemples nå. */
export function byggAvvikAksept(
	krav: AvvikKrav[],
	kryss: KryssKanalBekreftelser,
	naaIso: string,
): Json | null {
	if (krav.length === 0) return null;
	const ut: { [partiId: string]: Json } = {};
	for (const a of krav) {
		const eksisterende = kryss.avvik.get(a.parti_id);
		ut[a.parti_id] = {
			akseptert_tid:
				eksisterende && eksisterende.avvik === a.tekst
					? eksisterende.akseptert_tid
					: naaIso,
			avvik: a.tekst,
			kvalitetsklasse: a.kvalitetsklasse,
		};
	}
	return ut;
}

/** kurv.terskel_bekreftelse-payload (0033) — samme form som web. Kryss-kanal-
 *  bekreftelser beholder tidsstempelet sitt; ferske stemples nå. null når
 *  ingen terskel er utløst (kolonnen nullstilles — ingen gammel bekreftelse
 *  henger igjen). */
export function byggTerskelBekreftelse(
	krav: TerskelKrav,
	kryss: KryssKanalBekreftelser,
	naaIso: string,
): Json | null {
	if (krav.linjer.length === 0 && krav.total === null) return null;
	const linjer: { [partiId: string]: Json } = {};
	for (const t of krav.linjer) {
		const eksisterende = kryss.terskelLinjer.get(t.parti_id);
		const bevart =
			eksisterende &&
			eksisterende.mengde === t.mengde &&
			eksisterende.enhet === t.enhet;
		linjer[t.parti_id] = {
			bekreftet_tid: bevart ? eksisterende.bekreftet_tid : naaIso,
			mengde: t.mengde,
			enhet: t.enhet,
			produkt_navn: t.produkt_navn,
		};
	}
	return {
		linjer,
		total: krav.total
			? {
					bekreftet_tid:
						kryss.terskelTotal &&
						kryss.terskelTotal.varesum_inkl_mva === krav.total.varesum_inkl_mva
							? kryss.terskelTotal.bekreftet_tid
							: naaIso,
					varesum_inkl_mva: krav.total.varesum_inkl_mva,
				}
			: null,
	};
}

/** Persistér gate-bekreftelsene på kurv-raden (eier-RLS 0002, grants
 *  0031/0033) FØR betalingen — DB-RPC-en logger dem på ordre/ordrelinje i
 *  betalingsøyeblikket (server-side logg). Returnerer feilmelding | null. */
export async function lagreGateBekreftelser(
	klient: KortreistKlient,
	kurvId: string,
	avvikAksept: Json | null,
	terskelBekreftelse: Json | null,
): Promise<string | null> {
	const res = await klient
		.from("kurv")
		.update({
			avvik_aksept: avvikAksept,
			terskel_bekreftelse: terskelBekreftelse,
		})
		.eq("id", kurvId);
	return res.error
		? `Kunne ikke lagre bekreftelsene: ${res.error.message}`
		: null;
}

// ------------------------------------------------------------------
// Presentasjon (hook-frie, eksporterte — verify rendrer NØYAKTIG disse)
// ------------------------------------------------------------------

export const SELGER_ETIKETT: Record<string, string> = {
	produsent: "Selger: bonden",
	kortreist: "Selger: Kortreist",
};

export function mvaProsent(sats: number): string {
	return `${Math.round(sats * 100)} % mva`;
}

/** T35 (angrl. § 8 (1) k): angrerett-status per linje — core-etiketten.
 *  null (tjenestelinje / ukjent grunnlag) merkes aldri. */
export function AngrerettMerke({
	status,
}: {
	status: OrdreLinjeUtkast["angrerett"];
}) {
	if (!status) return null;
	return <Text style={styles.angrerettMerke}>{ANGRERETT_ETIKETT[status]}</Text>;
}

/** Påkrevd avkryssing for én gate (T37/T38): ALDRI forhåndsavkrysset —
 *  kontrollert av kallestedet (init false). ≥44px touch-rad, checkbox-rolle. */
export function GateAvkryssing({
	tekst,
	bekreftet,
	onEndre,
}: {
	tekst: string;
	bekreftet: boolean;
	onEndre?: (bekreftet: boolean) => void;
}) {
	return (
		<Pressable
			onPress={() => onEndre?.(!bekreftet)}
			accessibilityRole="checkbox"
			accessibilityState={{ checked: bekreftet }}
			aria-checked={bekreftet}
			accessibilityLabel={tekst}
			style={styles.gateRad}
		>
			<View style={[styles.gateBoks, bekreftet ? styles.gateBoksValgt : null]}>
				{bekreftet ? <Text style={styles.gateHake}>✓</Text> : null}
			</View>
			<Text style={styles.gateTekst}>{tekst}</Text>
		</Pressable>
	);
}

/** §P5.3: gate alt bekreftet i en annen kanal — status vises, kreves ikke
 *  på nytt. Tidsstempelet er basens (kurv-raden), aldri appens klokke. */
export function KryssKanalStatus({
	tekst,
	bekreftetTid,
}: {
	tekst: string;
	bekreftetTid: string;
}) {
	return (
		<View style={styles.kryssRad} accessibilityRole="text">
			<Text style={styles.gateHakeBekreftet}>✓</Text>
			<Text style={styles.kryssTekst}>
				{tekst}
				{"\n"}
				<Text style={styles.kryssDetalj}>
					Bekreftet i en annen kanal {datoTid(bekreftetTid)} — kreves ikke på
					nytt.
				</Text>
			</Text>
		</View>
	);
}

function datoTid(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) return "";
	const to = (n: number) => String(n).padStart(2, "0");
	return `${to(d.getDate())}.${to(d.getMonth() + 1)}.${d.getFullYear()} kl. ${to(d.getHours())}:${to(d.getMinutes())}`;
}

/** T39 (mfl. § 11 (4)): frivillig øreavrunding til stiftelsen — KUN aktivt
 *  opt-in. Kontrollert av kallestedet (init false, aldri forhåndsvalgt).
 *  Teksten speiler vilkår § 10 og web RundOppValg. */
export function RundOppValg({
	valgt,
	onEndre,
}: {
	valgt: boolean;
	onEndre?: (valgt: boolean) => void;
}) {
	return (
		<Pressable
			onPress={() => onEndre?.(!valgt)}
			accessibilityRole="checkbox"
			accessibilityState={{ checked: valgt }}
			aria-checked={valgt}
			accessibilityLabel="Rund opp til nærmeste hele krone — differansen går uavkortet til stiftelsen"
			style={styles.gateRad}
		>
			<View style={[styles.gateBoks, valgt ? styles.gateBoksValgt : null]}>
				{valgt ? <Text style={styles.gateHake}>✓</Text> : null}
			</View>
			<Text style={styles.gateTekst}>
				Rund opp til nærmeste hele krone — differansen går uavkortet til
				stiftelsen.{"\n"}
				<Text style={styles.kryssDetalj}>
					Frivillig og aldri forhåndsvalgt. Vises som egen linje på
					kvitteringen, og er ikke inntekt for Kortreist. Valgt ved en feil? Vi
					tilbakefører beløpet (vilkår § 10).
				</Text>
			</Text>
		</Pressable>
	);
}

/** T36 (angrl. § 16): nøkkelopplysningene (§ 8 (1) a/e + T35-angrerett og
 *  T38-avvik per linje) i fremhevet form, og bestillingsknappen merket med
 *  betalingsplikten (§ 16 (2)) som NESTE søsken — ingen blokker imellom.
 *  Hook-fri (Knapp-primitivet eies av design-systemet) slik at verify kan
 *  rendre NØYAKTIG denne seksjonen fra TS-kilden. */
export function BestillingsSeksjon({
	utkast,
	leveringssted,
	avvikPerParti,
	avrundingOre = 0,
	betaler,
	betalFeil,
	onBestill,
}: {
	utkast: OrdreUtkast;
	/** Leveringsadresse (§ 8 (1) g-opplysningen) — DB-ekkoet kassen samlet. */
	leveringssted: string;
	/** T38: akseptert avvik per parti_id — nøyaktig teksten som logges. */
	avvikPerParti: ReadonlyMap<string, string>;
	/** T39: AKTIVT VALGT avrunding i heltall øre. >0 gir EGEN linje og total
	 *  som inkluderer avrundingen (§ 8 (1) e: samlet pris == det som betales).
	 *  0 = ikke valgt: ingen linje. */
	avrundingOre?: number;
	betaler: boolean;
	betalFeil: string | null;
	onBestill?: () => void;
}) {
	return (
		<View
			style={styles.bestillingsSeksjon}
			accessibilityLabel="Det du bestiller nå"
		>
			<Text style={styles.bestillingsTittel}>Det du bestiller nå</Text>
			<View style={styles.bestillingsLinjer}>
				{utkast.linjer.map((l) => (
					<View
						key={`${l.parti_id}-${l.linjetype}`}
						style={styles.bestillingsLinje}
					>
						<View style={styles.bestillingsLinjeTekst}>
							<Text style={styles.linjeNavn}>
								{l.linjetype === "vare" ? `${l.mengde} × ` : ""}
								{l.produkt_navn}
							</Text>
							<Text style={styles.linjeDetalj}>
								{SELGER_ETIKETT[l.selger_av_rekord] ??
									`Selger: ${l.selger_av_rekord}`}{" "}
								({l.produsent_navn}) · {mvaProsent(l.mva_sats)}
							</Text>
							<AngrerettMerke status={l.angrerett} />
							{avvikPerParti.has(l.parti_id) ? (
								<Text style={styles.linjeDetalj}>
									Opplyst avvik akseptert: {avvikPerParti.get(l.parti_id)}
								</Text>
							) : null}
						</View>
						<Text style={styles.linjeBelop}>
							{kroner(l.linjebelop_inkl_mva)}
						</Text>
					</View>
				))}
			</View>
			<View style={styles.bestillingsSum}>
				<View style={styles.sumRad}>
					<Text style={styles.sumEtikett}>Hjemlevering</Text>
					<Text style={styles.sumVerdi}>
						{leveringssted} · {kroner(utkast.leveringsgebyr_inkl_mva)}
					</Text>
				</View>
				<View style={styles.sumRad}>
					<Text style={styles.sumEtikett}>Herav mva</Text>
					<Text style={styles.sumVerdi}>{kroner(utkast.mva_total)}</Text>
				</View>
				{avrundingOre > 0 ? (
					<View style={styles.sumRad}>
						<Text style={styles.sumEtikett}>
							Frivillig avrunding — uavkortet til stiftelsen
						</Text>
						<Text style={styles.sumVerdi}>
							{kronerDesimal(avrundingOre / 100)}
						</Text>
					</View>
				) : null}
				<View style={styles.totalRad}>
					<Text style={styles.totalEtikett}>Totalt å betale inkl. mva</Text>
					<Text style={styles.totalVerdi}>
						{kroner(
							// Øre-aritmetikk (heltall) — aldri flyttallssum på pengeveien.
							(Math.round(utkast.total_inkl_mva * 100) + avrundingOre) / 100,
						)}
					</Text>
				</View>
			</View>
			{/* § 16 (2): knappen er merket lett leselig med betalingsplikten —
			    NESTE søsken etter opplysningsblokken, ingenting imellom. */}
			<Knapp
				tittel={betaler ? "Sender til Vipps …" : "Bestill med betalingsplikt"}
				onPress={onBestill ?? (() => {})}
				disabled={betaler}
				fullbredde
			/>
			{betalFeil ? <Text style={styles.feil}>{betalFeil}</Text> : null}
			<Text style={styles.infoTekst}>
				Betalingen gjennomføres med Vipps når du bestiller.
			</Text>
		</View>
	);
}

/** Kvitteringslinjene (RPC-svaret er fasiten). T39: «Frivillig avrunding»
 *  er EGEN linje KUN når beløpet finnes (aktivt opt-in ga avrunding). */
export function KvitteringsLinjer({ kvittering }: { kvittering: Kvittering }) {
	return (
		<>
			<KvitteringRad etikett="Ordre-ID" verdi={kvittering.ordre_id} lite />
			<KvitteringRad
				etikett="Vipps-referanse"
				verdi={kvittering.vipps_ref}
				lite
			/>
			<KvitteringRad
				etikett="Beløp totalt"
				verdi={kronerDesimal(kvittering.belop_brutto)}
			/>
			{kvittering.avrunding_til_stiftelse > 0 ? (
				<KvitteringRad
					etikett="Frivillig avrunding — uavkortet til stiftelsen"
					verdi={kronerDesimal(kvittering.avrunding_til_stiftelse)}
				/>
			) : null}
		</>
	);
}

export type Kvittering = {
	ordre_id: string;
	betaling_id: string;
	belop_brutto: number;
	avrunding_til_stiftelse: number;
	vipps_ref: string;
	bilag_ider: string[];
};

// ------------------------------------------------------------------
// Skjermen
// ------------------------------------------------------------------

// Felter (7, enkolonne, inline-validering på blur — ingen konto-/passordfelt):
// epost, navn, adresse, postnr, poststed, telefon, leveringsmerknad (valgfri).
type FeltFeil = Partial<{
	epost: string;
	navn: string;
	adresse: string;
	postnr: string;
	poststed: string;
	telefon: string;
}>;

export default function CheckoutSkjerm() {
	const [kurv, setKurv] = useState<MinKurv | null>(null);
	const [linjer, setLinjer] = useState<CheckoutLinje[]>([]);
	const [uprisbare, setUprisbare] = useState(0);
	const [kryss, setKryss] = useState<KryssKanalBekreftelser>(() =>
		lesKryssKanalBekreftelser(null, null),
	);
	const [laster, setLaster] = useState(true);
	const [feil, setFeil] = useState<string | null>(null);
	const [steg, setSteg] = useState<"skjema" | "bestill">("skjema");
	const [betaler, setBetaler] = useState(false);
	const [betalFeil, setBetalFeil] = useState<string | null>(null);
	const [kvittering, setKvittering] = useState<Kvittering | null>(null);

	const [epost, setEpost] = useState("");
	const [navn, setNavn] = useState("");
	const [adresse, setAdresse] = useState("");
	const [postnr, setPostnr] = useState("");
	const [poststed, setPoststed] = useState("");
	const [telefon, setTelefon] = useState("");
	const [leveringsmerknad, setLeveringsmerknad] = useState("");
	const [feltFeil, setFeltFeil] = useState<FeltFeil>({});

	// Ferske avkryssinger (T37/T38) — ALDRI forhåndsavkrysset (init tomt).
	const [aksepterteAvvik, setAksepterteAvvik] = useState<ReadonlySet<string>>(
		() => new Set(),
	);
	const [bekreftedeTerskel, setBekreftedeTerskel] = useState<
		ReadonlySet<string>
	>(() => new Set());
	const [terskelTotalBekreftet, setTerskelTotalBekreftet] = useState(false);
	const [gateFeil, setGateFeil] = useState<string | null>(null);
	// T39 (mfl. § 11 (4)): frivillig avrunding — init false, aldri
	// forhåndsvalgt; kun et aktivt trykk slår den på.
	const [rundOpp, setRundOpp] = useState(false);

	const lastKurv = useCallback(async () => {
		setLaster(true);
		setFeil(null);
		const bruker = await hentGjeldendeBruker();
		if (!bruker) {
			// MOB-T11 (§P5): handoff-inngang — en utlogget bruker (f.eks. via
			// agent-lenke) autentiseres og føres tilbake HIT; kassen leser så
			// samme delte kurv og rekomputerer utkastet via core-rot.
			settHandoffMaal("/checkout");
			router.replace("/login");
			return;
		}
		try {
			// Delt DB-kurv via core (RLS: kun egne rader) — samme kodevei som
			// kurv-skjermen (MOB-T09), web og agent.
			const kurvRad = await hentMinKurv(supabase);
			if (!kurvRad) {
				setKurv(null);
				setLinjer([]);
				return;
			}
			setKurv(kurvRad);
			const visning = await berikMinKurv(supabase, kurvRad);
			// Kun prisbare linjer kan bestilles (samme regel som webs 409):
			// reserverte/utsolgte linjer må ryddes i kurven først.
			setUprisbare(visning.filter((l) => l.slag !== "tilgjengelig").length);
			setLinjer(tilCheckoutLinjer(visning));
			// §P5.3: bekreftelser logget i en annen kanal bor på kurv-raden
			// (0031/0033) — appen leser status og krever ikke ny.
			const gateRad = await supabase
				.from("kurv")
				.select("avvik_aksept, terskel_bekreftelse")
				.eq("id", kurvRad.kurvId)
				.single();
			setKryss(
				lesKryssKanalBekreftelser(
					gateRad.data?.avvik_aksept ?? null,
					gateRad.data?.terskel_bekreftelse ?? null,
				),
			);
		} catch (e) {
			setFeil(
				`${e instanceof Error ? e.message : "Kunne ikke laste kurven."} Trykk Prøv igjen.`,
			);
		} finally {
			setLaster(false);
		}
	}, []);

	// MOB-T11 (§P5): re-les den delte kurven (linjer + kryss-kanal-bekreftelser
	// på kurv-raden) hver gang skjermen får fokus — handoff-inngangen viser
	// alltid basens tilstand, aldri en gjenskapt.
	useFocusEffect(
		useCallback(() => {
			void lastKurv();
		}, [lastKurv]),
	);

	// Alle beløp fra core-kontrakten (§7) — skjermen regner aldri selv (§P2).
	// Mobil-checkout er hjemlevering (adresse-skjema) → core legger
	// leveringslinjen (tjeneste, 25 % mva) i utkastet.
	const utkast = useMemo(
		() => utkastFraCheckoutLinjer(linjer, "levering"),
		[linjer],
	);
	// Gate-kravene fra core-reglene (terskelKravFor + avviksTekst-linjene).
	const krav = useMemo(
		() => gateKravFor(linjer, utkast.sum_varer_inkl_mva),
		[linjer, utkast.sum_varer_inkl_mva],
	);
	// §P5.3: gater alt bekreftet i en annen kanal — vises, kreves ikke på nytt.
	const kryssAvvik = useMemo(
		() => kryssBekreftedeAvvik(krav.avvik, kryss),
		[krav.avvik, kryss],
	);
	const kryssTerskel = useMemo(
		() => kryssBekreftedeTerskelLinjer(krav.terskel, kryss),
		[krav.terskel, kryss],
	);
	const kryssTotal = useMemo(
		() => erKryssBekreftetTotal(krav.terskel, kryss),
		[krav.terskel, kryss],
	);
	// Effektive bekreftelser = ferske avkryssinger ∪ kryss-kanal.
	const alleAvvik = useMemo(
		() => new Set([...aksepterteAvvik, ...kryssAvvik]),
		[aksepterteAvvik, kryssAvvik],
	);
	const alleTerskel = useMemo(
		() => new Set([...bekreftedeTerskel, ...kryssTerskel]),
		[bekreftedeTerskel, kryssTerskel],
	);
	const totalBekreftet = terskelTotalBekreftet || kryssTotal;

	const avvikPerParti = useMemo(
		() => new Map(krav.avvik.map((a) => [a.parti_id, a.tekst] as const)),
		[krav.avvik],
	);
	const terskelPerParti = useMemo(
		() => new Map(krav.terskel.linjer.map((t) => [t.parti_id, t] as const)),
		[krav.terskel],
	);

	// T39: visnings-avrunding i heltall øre av core-totalen — kun ved aktivt
	// opt-in. RPC-en regner det autoritative beløpet fra DB-radene.
	const totalOre = Math.round(utkast.total_inkl_mva * 100);
	const avrundingOre = rundOpp ? (100 - (totalOre % 100)) % 100 : 0;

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

	function vekslAvvik(partiId: string, akseptert: boolean) {
		setGateFeil(null);
		setAksepterteAvvik((forrige) => {
			const neste = new Set(forrige);
			if (akseptert) neste.add(partiId);
			else neste.delete(partiId);
			return neste;
		});
	}
	function vekslTerskel(partiId: string, bekreftet: boolean) {
		setGateFeil(null);
		setBekreftedeTerskel((forrige) => {
			const neste = new Set(forrige);
			if (bekreftet) neste.add(partiId);
			else neste.delete(partiId);
			return neste;
		});
	}

	/** Steg 1 → 2: felt + gatene (uten betalingsplikten — den er knappen i
	 *  steg 2). Blokkér med nær feilmelding når en gate mangler. */
	function tilBestilling() {
		setFeil(null);
		if (uprisbare > 0) {
			setFeil(
				"Noen varer i kurven kan ikke prises akkurat nå. Rydd opp i kurven før bestilling.",
			);
			return;
		}
		if (!validerAlle()) {
			setFeil("Sjekk feltene og prøv igjen.");
			return;
		}
		const vurdering = vurderGater(krav, {
			aksepterteAvvik: alleAvvik,
			bekreftedeTerskelLinjer: alleTerskel,
			terskelTotalBekreftet: totalBekreftet,
			betalingspliktBekreftet: true, // bekreftes av knappen i steg 2
		});
		if (!vurdering.klar) {
			setGateFeil(
				"Bekreft de merkede avvikene og uvanlig store mengdene før du går videre.",
			);
			return;
		}
		setBetalFeil(null);
		setSteg("bestill");
	}

	/** § 16 (2): NØYAKTIG dette trykket — på knappen merket med
	 *  betalingsplikt — er betalingsplikt-bekreftelsen. Ingen annen kodevei
	 *  starter betaling; uten den er kjøpet blokkert (vurderGater). */
	async function bestillMedBetalingsplikt() {
		if (!kurv || betaler) return;
		const vurdering = vurderGater(krav, {
			aksepterteAvvik: alleAvvik,
			bekreftedeTerskelLinjer: alleTerskel,
			terskelTotalBekreftet: totalBekreftet,
			betalingspliktBekreftet: true,
		});
		if (!vurdering.klar) {
			setBetalFeil("Bekreft alle merkede gater før betaling.");
			setSteg("skjema");
			return;
		}
		setBetaler(true);
		setBetalFeil(null);

		// Persistér bekreftelsene på kurv-raden FØR betaling (samme rekkefølge
		// som web) — RPC-en logger dem på ordre/ordrelinje i samme transaksjon
		// som betalingen. Kryss-kanal-tidsstempler bevares (§P5.3).
		const naa = new Date().toISOString();
		const lagreFeil = await lagreGateBekreftelser(
			supabase,
			kurv.kurvId,
			byggAvvikAksept(krav.avvik, kryss, naa),
			byggTerskelBekreftelse(krav.terskel, kryss, naa),
		);
		if (lagreFeil) {
			setBetalFeil(`${lagreFeil} Prøv igjen.`);
			setBetaler(false);
			return;
		}

		// Betaling bak simulert core-adapter (WEB-T12). Beløpet er core-
		// totalen + ev. aktivt valgt avrunding — øre-aritmetikk, aldri flyt.
		const betalbart = (totalOre + avrundingOre) / 100;
		const vippsResultat = await opprettBetaling(kurv.kurvId, betalbart);
		if (vippsResultat.status !== "fullført") {
			setBetalFeil(
				"Vipps-betaling feilet. Prøv igjen, eller bytt betalingsmetode.",
			);
			setBetaler(false);
			return;
		}

		const { data, error } = await supabase.rpc("ordre_betalt_hendelse_b", {
			p_kurv_id: kurv.kurvId,
			p_vipps_ref: vippsResultat.orderId,
			// Core-kontraktens leveringsgebyr (§7) — samme verdi web sender.
			p_leveringsgebyr: utkast.leveringsgebyr_inkl_mva,
			// T39 (mfl. § 11 (4)): KUN kjøperens aktive opt-in — aldri
			// hardkodet. Uten opt-in legges ingen tilleggsbetaling på ordren.
			p_avrund_oppover: rundOpp,
			p_provisjonsats: 0.1,
		});
		if (error) {
			setBetalFeil(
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
		setKvittering({
			ordre_id: svar.ordre_id,
			betaling_id: svar.betaling_id,
			belop_brutto: Number(svar.belop_brutto),
			avrunding_til_stiftelse: Number(svar.avrunding_til_stiftelse),
			vipps_ref: svar.vipps_ref,
			bilag_ider: (bilagData ?? []).map((b) => String(b.id)),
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
					<KvitteringsLinjer kvittering={kvittering} />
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

	if (!kurv || (linjer.length === 0 && uprisbare === 0)) {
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

	// ---------- Steg 2: bestillingssteget — UTEN scroll (T36: nøkkel-
	// opplysningene + betalingspliktig knapp synlig uten å scrolle) ----------
	if (steg === "bestill") {
		return (
			<SkjermSkall scroll={false} visHeader={false}>
				<View style={styles.bestillSteg}>
					<Text style={styles.tittel}>Kontrollér og bestill</Text>
					{vippsModus() === "simulert" ? (
						<Text style={styles.simulertTekst}>
							Vipps simulert til selskapsregistrering — ingen ekte penger
							trekkes.
						</Text>
					) : null}
					{/* T39: aktivt opt-in FØR §16-blokken (T36-strukturen består:
					    ingenting mellom opplysningsblokk og knapp). */}
					<RundOppValg valgt={rundOpp} onEndre={setRundOpp} />
					<BestillingsSeksjon
						utkast={utkast}
						leveringssted={`${adresse.trim()}, ${postnr.trim()} ${poststed.trim()}`}
						avvikPerParti={avvikPerParti}
						avrundingOre={avrundingOre}
						betaler={betaler}
						betalFeil={betalFeil}
						onBestill={() => void bestillMedBetalingsplikt()}
					/>
					<View style={styles.knappAvstand} />
					<Knapp
						tittel="Tilbake til skjemaet"
						variant="sekundaer"
						onPress={() => setSteg("skjema")}
						disabled={betaler}
						fullbredde
					/>
				</View>
			</SkjermSkall>
		);
	}

	// ---------- Steg 1: skjema — totalpris tidlig, gater som påkrevde felt ----------
	return (
		<SkjermSkall tilbakeTil="/kurv" tilbakeEtikett="Tilbake til handlekurv">
			<Text style={styles.tittel}>Checkout</Text>
			<Text style={styles.ingress}>
				{`${linjer.length} linje${linjer.length === 1 ? "" : "r"} i kurven`}
			</Text>

			{/* Totalpris tidlig (kanon: total uten skjulte kostnader) — beløpene
			    er core-kontraktens (§7), aldri regnet her. */}
			<Kort style={styles.totalKort}>
				<View style={styles.totalRadTopp}>
					<Text style={styles.totalEtikettStor}>Totalt å betale</Text>
					<Text style={styles.totalVerdiStor}>
						{kroner(utkast.total_inkl_mva)}
					</Text>
				</View>
				<View style={styles.sumRad}>
					<Text style={styles.sumEtikett}>Sum varer</Text>
					<Text style={styles.sumVerdi}>
						{kroner(utkast.sum_varer_inkl_mva)}
					</Text>
				</View>
				<View style={styles.sumRad}>
					<Text style={styles.sumEtikett}>Hjemlevering</Text>
					<Text style={styles.sumVerdi}>
						{kroner(utkast.leveringsgebyr_inkl_mva)}
					</Text>
				</View>
				<View style={styles.sumRad}>
					<Text style={styles.sumEtikett}>Herav mva</Text>
					<Text style={styles.sumVerdi}>{kroner(utkast.mva_total)}</Text>
				</View>
				<Text style={styles.kryssDetalj}>
					Alle priser inkl. mva — ingen skjulte kostnader før betaling.
				</Text>
			</Kort>

			{feil ? <Text style={styles.feil}>{feil}</Text> : null}

			{/* Varelinjer med gatene som PÅKREVDE felt per vare (T35/T37/T38). */}
			<Text style={styles.seksjonsTittel}>Varelinjer</Text>
			{linjer.map((l) => {
				const terskelLinje = terskelPerParti.get(l.parti_id);
				const avvikTekst = avvikPerParti.get(l.parti_id);
				return (
					<Kort key={l.parti_id} style={styles.linjeKort}>
						<Text style={styles.linjeKortNavn}>{l.produkt_navn}</Text>
						<Text style={styles.linjeProdusent}>{l.produsent_navn}</Text>
						<View style={styles.sumRad}>
							<Text style={styles.sumEtikett}>Mengde</Text>
							<Text style={styles.sumVerdi}>
								{mengdeFormat(l.mengde, l.enhet)}
							</Text>
						</View>
						<View style={styles.sumRad}>
							<Text style={styles.sumEtikett}>Sum linje</Text>
							<Text style={styles.sumVerdi}>
								{kroner(
									utkast.linjer.find(
										(u) => u.parti_id === l.parti_id && u.linjetype === "vare",
									)?.linjebelop_inkl_mva ?? 0,
								)}
							</Text>
						</View>
						{/* T35 (angrl. § 8 (1) k): status synlig FØR kjøpet. */}
						<AngrerettMerke status={l.angrerett ?? null} />
						{/* T38 (fkjl. § 15 (2)): opplyst avvik per vare + uttrykkelig
						    aksept. §P5.3: alt akseptert i annen kanal → status, ikke ny. */}
						{typeof avvikTekst === "string" ? (
							<View style={styles.avvikBlokk}>
								<Text style={styles.avvikTittel}>
									{l.kvalitetsklasse
										? `${klasseEtikett(l.kvalitetsklasse)} — opplyst avvik: `
										: "Opplyst avvik: "}
									{avvikTekst}
								</Text>
								{kryssAvvik.has(l.parti_id) ? (
									<KryssKanalStatus
										tekst={`Avviket for ${l.produkt_navn} er akseptert.`}
										bekreftetTid={
											kryss.avvik.get(l.parti_id)?.akseptert_tid ?? ""
										}
									/>
								) : (
									<GateAvkryssing
										tekst={`Jeg aksepterer dette opplyste avviket for ${l.produkt_navn}.`}
										bekreftet={aksepterteAvvik.has(l.parti_id)}
										onEndre={(v) => vekslAvvik(l.parti_id, v)}
									/>
								)}
							</View>
						) : null}
						{/* T37 (ehl. § 11 (1) d/(3)): uvanlig mengde per vare krever
						    eksplisitt bekreftelse — core-teksten er det som logges. */}
						{terskelLinje ? (
							<View style={styles.terskelBlokk}>
								<Text style={styles.terskelTittel}>
									Uvanlig stor mengde — krever bekreftelse
								</Text>
								{kryssTerskel.has(l.parti_id) ? (
									<KryssKanalStatus
										tekst={terskelLinje.tekst}
										bekreftetTid={
											kryss.terskelLinjer.get(l.parti_id)?.bekreftet_tid ?? ""
										}
									/>
								) : (
									<GateAvkryssing
										tekst={terskelLinje.tekst}
										bekreftet={bekreftedeTerskel.has(l.parti_id)}
										onEndre={(v) => vekslTerskel(l.parti_id, v)}
									/>
								)}
							</View>
						) : null}
					</Kort>
				);
			})}

			{/* T37: varesum over total-terskelen krever egen bekreftelse. */}
			{krav.terskel.total !== null ? (
				<View style={styles.terskelBlokk}>
					<Text style={styles.terskelTittel}>
						Uvanlig stor bestilling — krever bekreftelse
					</Text>
					{kryssTotal && kryss.terskelTotal ? (
						<KryssKanalStatus
							tekst={krav.terskel.total.tekst}
							bekreftetTid={kryss.terskelTotal.bekreftet_tid}
						/>
					) : (
						<GateAvkryssing
							tekst={krav.terskel.total.tekst}
							bekreftet={terskelTotalBekreftet}
							onEndre={(v) => {
								setGateFeil(null);
								setTerskelTotalBekreftet(v);
							}}
						/>
					)}
				</View>
			) : null}
			{gateFeil ? <Text style={styles.feil}>{gateFeil}</Text> : null}

			{/* Skjema: 7 felter, enkolonne, inline-validering på blur. Ingen
			    konto-/passordfelt — opplysningene brukes bare til ordren. */}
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
					setFeltFeil((f) => ({ ...f, adresse: validerObligatorisk(adresse) }))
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

			<View style={styles.knapprad}>
				<Knapp
					tittel={`Til bestilling · ${kroner(utkast.total_inkl_mva)}`}
					onPress={tilBestilling}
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
				Neste steg viser nøkkelopplysningene før du bestiller med
				betalingsplikt.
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
		marginTop: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		textAlign: "center",
	},
	simulertTekst: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.warning,
		marginBottom: 8,
	},
	totalKort: {
		marginBottom: 16,
	},
	totalRadTopp: {
		flexDirection: "row",
		justifyContent: "space-between",
		paddingBottom: 12,
		marginBottom: 8,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
	},
	totalEtikettStor: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	totalVerdiStor: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.h1,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.primary,
	},
	sumRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		paddingVertical: 4,
		gap: 12,
	},
	sumEtikett: {
		flexShrink: 1,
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
	linjeKortNavn: {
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
		marginBottom: 8,
	},
	angrerettMerke: {
		marginTop: 4,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	avvikBlokk: {
		marginTop: 8,
		borderRadius: theme.radius.md,
		backgroundColor: theme.color.badgeKlasse2Bg,
		padding: 12,
	},
	avvikTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.badgeKlasse2Text,
		fontWeight: theme.font.weight.medium,
	},
	terskelBlokk: {
		marginTop: 8,
		borderRadius: theme.radius.md,
		borderWidth: 1,
		borderColor: theme.color.warning,
		backgroundColor: theme.color.surface,
		padding: 12,
	},
	terskelTittel: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
		fontWeight: theme.font.weight.medium,
	},
	gateRad: {
		marginTop: 4,
		minHeight: theme.touchTargetMin,
		flexDirection: "row",
		alignItems: "center",
		gap: 12,
	},
	gateBoks: {
		width: 22,
		height: 22,
		borderRadius: theme.radius.sm,
		borderWidth: 2,
		borderColor: theme.color.borderStrong,
		backgroundColor: theme.color.surface,
		alignItems: "center",
		justifyContent: "center",
	},
	gateBoksValgt: {
		borderColor: theme.color.primary,
		backgroundColor: theme.color.primary,
	},
	gateHake: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.onPrimary,
		fontWeight: theme.font.weight.semibold,
	},
	gateHakeBekreftet: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.success,
		fontWeight: theme.font.weight.semibold,
	},
	gateTekst: {
		flex: 1,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
	},
	kryssRad: {
		marginTop: 4,
		minHeight: theme.touchTargetMin,
		flexDirection: "row",
		alignItems: "center",
		gap: 12,
	},
	kryssTekst: {
		flex: 1,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textPrimary,
	},
	kryssDetalj: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
		fontWeight: theme.font.weight.regular,
	},
	bestillSteg: {
		flex: 1,
		justifyContent: "flex-start",
	},
	bestillingsSeksjon: {
		marginTop: 12,
		borderRadius: theme.radius.lg,
		borderWidth: 2,
		borderColor: theme.color.primary,
		backgroundColor: theme.color.surface,
		padding: 16,
	},
	bestillingsTittel: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	bestillingsLinjer: {
		marginTop: 8,
		borderBottomWidth: 1,
		borderBottomColor: theme.color.border,
		paddingBottom: 8,
	},
	bestillingsLinje: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "flex-start",
		gap: 12,
		paddingVertical: 4,
	},
	bestillingsLinjeTekst: {
		flex: 1,
	},
	linjeNavn: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.medium,
		color: theme.color.textPrimary,
	},
	linjeDetalj: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		color: theme.color.textSecondary,
	},
	linjeBelop: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		color: theme.color.textPrimary,
	},
	bestillingsSum: {
		marginTop: 8,
		marginBottom: 12,
	},
	totalRad: {
		flexDirection: "row",
		justifyContent: "space-between",
		alignItems: "baseline",
		gap: 12,
		marginTop: 4,
		borderTopWidth: 1,
		borderTopColor: theme.color.border,
		paddingTop: 8,
	},
	totalEtikett: {
		flexShrink: 1,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
	},
	totalVerdi: {
		fontFamily: theme.font.serif,
		fontSize: theme.font.size.h2,
		fontWeight: theme.font.weight.semibold,
		color: theme.color.textPrimary,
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
