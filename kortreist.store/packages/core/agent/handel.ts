// agent/handel.ts — agent-kanalens handelskontrakt (WEB-T49, spec/06
// §M2/§M6/§M7b) over EKSISTERENDE core-rot. INGEN ny atomisk logikk og
// ingen ny prisformel (F4-forbudet/kanon §18.1.4): quote gjenbruker
// byggOrdreUtkast via utkastFraCheckoutLinjer (samme kontrakt som web-
// checkout og mobil), linje-avledningene gjenbruker tilCheckoutLinjer
// (angrerett via angrerettStatus, avvik via avviksTekst — én kilde).
//
// Det NYE her er kun agent-presentasjonen (§18.2 kanal-spesifikt =
// presentasjon/transport):
//   - flate, ferdigberegnede quote-linjer (§M2: serveren regner, ikke
//     modellen),
//   - terskel-regelen for «uvanlig mengde — krever bekreftelse» (§M6;
//     speiler WEB-T37-gaten — vilkår §6: «Du bestiller 50 kg gulrot —
//     bekreft»). Terskelen er konfigurerbar HER i core (T37-ordrekravet
//     «terskel konfigurerbar i @kortreist/core») så web-kassen kan koble
//     seg på samme kilde når T37 bygges,
//   - paakrevdeBekreftelser: server-gatene (betalingsplikt/terskel/
//     klasse-2-avvik/angrerett-unntak) som PÅKREVDE FELT i kontrakten,
//     ikke prosa (§M6) — én kilde for quote, fullfør-håndhevingen og
//     manifest-deklarasjonen.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../db.types";
import {
	type AngrerettStatus,
	avviksTekst,
	type BeriketParti,
	type Enhet,
	type KurvLinje,
	kanoniskKlasse,
	kjopbarMengde,
	MVA_VARE,
	type OrdreUtkast,
	type SelgerAvRekord,
} from "../domene";
import type { KurvVisningslinje } from "../kurv";
import type { PartiRad, ProduktRad, ProdusentKatalogRad } from "../lesemodell";
import { tilParti, tilProdukt, tilProdusent } from "../lesemodell";
import {
	type CheckoutLinje,
	erUvanligMengde,
	tilCheckoutLinjer,
	UVANLIG_MENGDE_TERSKEL,
	UVANLIG_TOTAL_TERSKEL_INKL_MVA,
	utkastFraCheckoutLinjer,
	uvanligTotalTekst,
} from "../ordre";
import {
	ANGRERETT_ETIKETT,
	ANGRERETT_FORKLARING,
	angrerettStatus,
} from "../validering";

type Klient = SupabaseClient<Database>;

// ------------------------------------------------------------------
// Terskel-regel for uvanlig mengde (§M6 / WEB-T37, juridisk N3 /
// ehandelsloven § 11 d): kanonisk kilde er CORE-ROT (../ordre) der
// WEB-T37 forankret regelen for ALLE kanaler (web-kassen, agent-flaten)
// — definisjonen som tidligere bodde her er promotert dit (én terskel,
// aldri to regler). Re-eksporteres uendret for agent-konsumentene
// (apps/json, manifest.ts).
// ------------------------------------------------------------------

export {
	erUvanligMengde,
	UVANLIG_MENGDE_TERSKEL,
	uvanligMengdeTekst,
} from "../ordre";

// ------------------------------------------------------------------
// Prisbare linjer fra ønskede {parti_id, mengde} — samme join og samme
// read-modeller som kurv-berikelsen (berikMinKurv) og dermed samme
// katalog-RLS: kun pakkede partier med ledig mengde kan prises. Ingen
// estimater: ukjente/utilgjengelige partier rapporteres eksplisitt.
// ------------------------------------------------------------------

export type PrisbarLinje = { beriket: BeriketParti; mengde: number };

export type PrisbareLinjer = {
	prisbare: PrisbarLinje[];
	/** parti_id utenfor katalog-RLS (ukjent, utsolgt eller fullreservert)
	 *  — kan ikke prises fra DB-rader og avvises ærlig. */
	utilgjengelige: string[];
};

type PartiMedOpphavRad = PartiRad & {
	produkt: (ProduktRad & { produsent: ProdusentKatalogRad | null }) | null;
};

export async function hentPrisbareLinjer(
	sb: Klient,
	onskede: readonly KurvLinje[],
): Promise<PrisbareLinjer> {
	if (onskede.length === 0) return { prisbare: [], utilgjengelige: [] };
	const ids = onskede.map((l) => l.parti_id);
	const res = await sb
		.from("parti")
		.select("*, produkt(*, produsent:produsent_katalog(*))")
		.in("id", [...new Set(ids)]);
	if (res.error) {
		throw new Error(`Kunne ikke lese partier: ${res.error.message}`);
	}
	const beriketPerParti = new Map<string, BeriketParti>();
	for (const rad of (res.data ?? []) as PartiMedOpphavRad[]) {
		const { produkt: produktRad, ...partiRad } = rad;
		if (!produktRad) continue;
		const { produsent: produsentRad, ...produktFelter } = produktRad;
		const produsent = produsentRad ? tilProdusent(produsentRad) : null;
		if (!produsent) continue;
		beriketPerParti.set(partiRad.id, {
			parti: tilParti(partiRad as PartiRad),
			produkt: tilProdukt(produktFelter as ProduktRad),
			produsent,
		});
	}
	const prisbare: PrisbarLinje[] = [];
	const utilgjengelige: string[] = [];
	for (const linje of onskede) {
		const beriket = beriketPerParti.get(linje.parti_id);
		if (beriket) prisbare.push({ beriket, mengde: linje.mengde });
		else utilgjengelige.push(linje.parti_id);
	}
	return { prisbare, utilgjengelige };
}

/** Prisbare linjer → KurvVisningslinje («tilgjengelig») slik at den
 *  EKSISTERENDE avledningen tilCheckoutLinjer (angrerett/avvik/selger_av_
 *  rekord per linje) gjenbrukes uendret. */
export function tilVisningslinjer(
	prisbare: readonly PrisbarLinje[],
): KurvVisningslinje[] {
	return prisbare.map(({ beriket, mengde }) => ({
		slag: "tilgjengelig" as const,
		parti_id: beriket.parti.id,
		mengde,
		beriket,
		kjopbar: kjopbarMengde(beriket.parti),
	}));
}

// ------------------------------------------------------------------
// Quote (§M6 «Quote / dry-run») — ferdig total (vare + levering + mva),
// enhet, retur-status og uvanlig-mengde-flagg. INGEN sideeffekt.
// ------------------------------------------------------------------

export type AgentQuoteLinje = {
	parti_id: string;
	tittel: string;
	mengde: number;
	salgsenhet: Enhet;
	/** parti.pris_grunnlag (DB-rad) — aldri estimert. */
	enhetspris_eks_mva: number;
	linjebelop_inkl_mva: number;
	mva_sats: number;
	selger_av_rekord: SelgerAvRekord;
	produsent_navn: string;
	hentested: string;
	/** Retur-status per linje (angrl. § 8 (1) k / § 22 b — WEB-T35-speil). */
	angrerett: AngrerettStatus;
	angrerett_etikett: string;
	angrerett_forklaring: string;
	kvalitetsklasse: "A" | "B" | "E" | null;
	/** Opplyst avvik (fkjl. § 15 (2) — WEB-T38-speil); null = klasse A. */
	avvik: string | null;
	/** «Uvanlig mengde — krever bekreftelse» (§M6 / WEB-T37-speil). */
	uvanlig_mengde: boolean;
	uvanlig_mengde_terskel: number;
	/** Kjøpbar mengde nå (maskinlesbar maxValue, §M5). */
	maks_mengde: number;
	overstiger_tilgjengelig: boolean;
};

export type AgentTotaler = {
	sum_varer_inkl_mva: number;
	leveringsgebyr_inkl_mva: number;
	mva_total: number;
	total_inkl_mva: number;
	avrunding_til_stiftelse: number;
	valuta: "NOK";
};

/** Server-gatene som PÅKREVDE FELT (§M6) — hva et fullfør-kall MÅ bære. */
export type PaakrevdeBekreftelser = {
	/** angrl. § 16-speil (WEB-T36): bestilling er med betalingsplikt. */
	bekreft_betalingsplikt: true;
	/** parti_id med uvanlig mengde som hver må bekreftes (WEB-T37-speil). */
	bekreft_uvanlig_mengde: string[];
	/** B/E-linjer med opplyst avvik som hver må aksepteres uttrykkelig
	 *  (fkjl. § 15 (2) — WEB-T38; logges på ordrelinjen via 0031). */
	aksepter_avvik: { parti_id: string; produkt_navn: string; avvik: string }[];
	/** true når ordren har ferskvarelinjer uten angrerett (angrl. § 22 b):
	 *  fullfør må kvittere at opplysningen er mottatt (WEB-T35-speil). */
	bekreft_ingen_angrerett_ferskvare: boolean;
	/** Varesum på/over total-terskelen (WEB-T37, core-rot UVANLIG_TOTAL_
	 *  TERSKEL_INKL_MVA): fullfør må bekrefte totalen. null = under
	 *  terskel, ingen ekstra felt. */
	bekreft_uvanlig_total: { varesum_inkl_mva: number; tekst: string } | null;
};

export type AgentQuote = {
	linjer: AgentQuoteLinje[];
	totaler: AgentTotaler;
	paakrevde_bekreftelser_ved_fullforing: PaakrevdeBekreftelser;
	/** Underliggende §7-kontrakt (per ordrelinje selger_av_rekord +
	 *  mva_sats + linjebeløp) — samme form alle kanaler regner med. */
	utkast: OrdreUtkast;
};

export function paakrevdeBekreftelser(
	linjer: readonly AgentQuoteLinje[],
	varesumInklMva: number,
): PaakrevdeBekreftelser {
	return {
		bekreft_betalingsplikt: true,
		bekreft_uvanlig_mengde: linjer
			.filter((l) => l.uvanlig_mengde)
			.map((l) => l.parti_id),
		aksepter_avvik: linjer.flatMap((l) =>
			typeof l.avvik === "string"
				? [{ parti_id: l.parti_id, produkt_navn: l.tittel, avvik: l.avvik }]
				: [],
		),
		bekreft_ingen_angrerett_ferskvare: linjer.some(
			(l) => l.angrerett === "unntatt_ferskvare",
		),
		// Total-terskelen fra core-rot (WEB-T37 — samme regel som web-kassen).
		bekreft_uvanlig_total:
			varesumInklMva >= UVANLIG_TOTAL_TERSKEL_INKL_MVA
				? {
						varesum_inkl_mva: varesumInklMva,
						tekst: uvanligTotalTekst(varesumInklMva),
					}
				: null,
	};
}

/**
 * Quote/dry-run over prisbare linjer — gjenbruker utkastFraCheckoutLinjer
 * (→ byggOrdreUtkast) for ALLE beløp. Ren funksjon, ingen sideeffekt.
 */
export function byggAgentQuote(
	prisbare: readonly PrisbarLinje[],
	leveringsvalg: "henting" | "levering",
): AgentQuote {
	const checkoutLinjer: CheckoutLinje[] = tilCheckoutLinjer(
		tilVisningslinjer(prisbare),
	);
	const utkast = utkastFraCheckoutLinjer(checkoutLinjer, leveringsvalg);
	const belopPerParti = new Map(
		utkast.linjer
			.filter((l) => l.linjetype === "vare")
			.map((l) => [l.parti_id, l.linjebelop_inkl_mva]),
	);

	const linjer: AgentQuoteLinje[] = prisbare.map(({ beriket, mengde }) => {
		const { parti, produkt, produsent } = beriket;
		const angrerett = angrerettStatus(produkt.kategori, produkt.angrerett);
		const maks = kjopbarMengde(parti);
		return {
			parti_id: parti.id,
			tittel: produkt.navn,
			mengde,
			salgsenhet: produkt.enhet,
			enhetspris_eks_mva: Number(parti.pris_grunnlag),
			linjebelop_inkl_mva: belopPerParti.get(parti.id) ?? 0,
			mva_sats: MVA_VARE,
			selger_av_rekord: parti.selger_av_rekord,
			produsent_navn: produsent.navn,
			hentested: parti.hentested,
			angrerett,
			angrerett_etikett: ANGRERETT_ETIKETT[angrerett],
			angrerett_forklaring: ANGRERETT_FORKLARING[angrerett],
			kvalitetsklasse: kanoniskKlasse(parti.kvalitetsklasse),
			avvik: avviksTekst(parti),
			uvanlig_mengde: erUvanligMengde(produkt.enhet, mengde),
			uvanlig_mengde_terskel: UVANLIG_MENGDE_TERSKEL[produkt.enhet],
			maks_mengde: maks,
			overstiger_tilgjengelig: mengde > maks,
		};
	});

	return {
		linjer,
		totaler: {
			sum_varer_inkl_mva: utkast.sum_varer_inkl_mva,
			leveringsgebyr_inkl_mva: utkast.leveringsgebyr_inkl_mva,
			mva_total: utkast.mva_total,
			total_inkl_mva: utkast.total_inkl_mva,
			avrunding_til_stiftelse: utkast.avrunding_til_stiftelse,
			valuta: "NOK",
		},
		paakrevde_bekreftelser_ved_fullforing: paakrevdeBekreftelser(
			linjer,
			utkast.sum_varer_inkl_mva,
		),
		utkast,
	};
}
