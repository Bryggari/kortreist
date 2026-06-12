// ordre.ts (core-rot) — checkout-linjer + ordreutkast-kontrakten (§7) +
// hente-slots. Promotert fra apps/web/src/kurv/kurvBeregning.ts og deler av
// apps/web/src/lib/ordre.ts (MOB-T01, spec/07 §P1b/§P6: kjerne-i-rot).
// Holder beregningen ETT sted (R-W4): web /kurv, web /checkout, mobil-kurv,
// mobil-checkout og agent-flaten regner samme kontrakt via byggOrdreUtkast i
// ./domene — aldri to prisformler. Tall vises i skallene, regnes her (§P2).

import {
	type AngrerettStatus,
	avviksTekst,
	byggOrdreUtkast,
	type Enhet,
	type Kvalitetsklasse,
	type OrdreUtkast,
	type SelgerAvRekord,
} from "./domene";
import { kroner } from "./format";
import type { KurvVisningslinje } from "./kurv";
import { angrerettStatus } from "./validering";

// ------------------------------------------------------------------
// Checkout-linjer (serialiserbart utsnitt av BeriketParti)
// ------------------------------------------------------------------

/**
 * Én prisbar kurv-linje for kassen — serialiserbart utsnitt av BeriketParti.
 * Alle beløpsfelter kommer fra DB-rader lest under katalog-RLS; ingenting
 * estimeres.
 */
export type CheckoutLinje = {
	parti_id: string;
	produkt_navn: string;
	enhet: string;
	produsent_id: string;
	produsent_navn: string;
	produsent_sted: string;
	mengde: number;
	/** parti.pris_grunnlag (eks. mva) — DB-rad, aldri avledet klientside. */
	pris_grunnlag: number;
	/** parti.selger_av_rekord — styrer MVA/bilag per linje (§7/§14-R4). */
	selger_av_rekord: SelgerAvRekord;
	/** parti.hentested (0017) — tom streng når bonden ikke har satt det. */
	hentested: string;
	/** Kart-anker: produsentens grovkornede katalog-geo (0023). 0 = ukjent. */
	hentested_lat: number;
	hentested_lon: number;
	/**
	 * WEB-T35: angrerett-status per vare (angrl. § 8 (1) k / § 22 b), avledet
	 * i core av produkt.kategori + jsonb-override (angrerettStatus). Valgfri
	 * av bakoverkompatibilitet: mobil-skallets visningslinjer har ikke
	 * kategori i minne og utelater feltet (→ null i utkastet, ingen påstand);
	 * web-veien (tilCheckoutLinjer) setter den alltid. Den LOGGEDE statusen
	 * på ordrelinjen skrives kanal-uavhengig av DB-RPC-en (0030).
	 */
	angrerett?: AngrerettStatus;
	/** WEB-T38: parti.kvalitetsklasse (rå DB-verdi) — grunnlaget for
	 *  aksept-kravet. Valgfri av samme bakoverkompatibilitet som angrerett. */
	kvalitetsklasse?: Kvalitetsklasse;
	/**
	 * WEB-T38: det konkrete opplyste avviket (fkjl. § 15 (2)) avledet i core
	 * (avviksTekst: parti.rescue_story, ellers klassebeskrivelsen). null =
	 * ordinær klasse A — ingen aksept kreves. Valgfri av bakoverkompat:
	 * kanaler uten avledningsgrunnlag utelater feltet (ingen påstand);
	 * web-veien (tilCheckoutLinjer) setter den alltid.
	 */
	avvik?: string | null;
};

/** Kun linjer katalog-RLS lar oss prise («tilgjengelig», jf. ./kurv). */
export function tilCheckoutLinjer(
	visning: KurvVisningslinje[],
): CheckoutLinje[] {
	return visning.flatMap((linje) => {
		if (linje.slag !== "tilgjengelig") return [];
		const { parti, produkt, produsent } = linje.beriket;
		return [
			{
				parti_id: parti.id,
				produkt_navn: produkt.navn,
				enhet: produkt.enhet,
				produsent_id: produsent.id,
				produsent_navn: produsent.navn,
				produsent_sted: produsent.sted,
				mengde: linje.mengde,
				pris_grunnlag: parti.pris_grunnlag,
				selger_av_rekord: parti.selger_av_rekord,
				hentested: parti.hentested,
				hentested_lat: produsent.lat,
				hentested_lon: produsent.lon,
				// WEB-T35: Produkt-read-modellen har jsonb-feltene flatet ut
				// (juridiskStatus i tilProdukt) — override er produkt.angrerett.
				angrerett: angrerettStatus(produkt.kategori, produkt.angrerett),
				// WEB-T38: avviksgrunnlaget per linje (fkjl. § 15 (2)) — klasse
				// fra parti-raden + konkret avvikstekst avledet i core.
				kvalitetsklasse: parti.kvalitetsklasse,
				avvik: avviksTekst(parti),
			},
		];
	});
}

/**
 * Ordreutkast fra checkout-linjene — én vei inn til core-kontrakten (§7):
 * per ordrelinje selger_av_rekord + mva_sats (0.15 vare | 0.25 tjeneste)
 * + linjebeløp; totalpris = sum. Samme kontrakt i alle tre kanaler.
 */
export function utkastFraCheckoutLinjer(
	linjer: CheckoutLinje[],
	leveringsvalg: "henting" | "levering",
): OrdreUtkast {
	return byggOrdreUtkast(
		linjer.map((l) => ({
			parti: {
				id: l.parti_id,
				pris_grunnlag: l.pris_grunnlag,
				selger_av_rekord: l.selger_av_rekord,
			},
			produkt: { navn: l.produkt_navn },
			produsent: { navn: l.produsent_navn },
			mengde: l.mengde,
			angrerett: l.angrerett ?? null,
		})),
		leveringsvalg,
	);
}

// ------------------------------------------------------------------
// Terskel-bekreftelse for uvanlige mengder (WEB-T37 — juridisk funn #16 /
// notat N3; ehandelsloven LOV-2003-05-23-35 § 11, lovtekst LEST 2026-06-11
// fra kanonisk speil av lovdata.no/pro, canonical
// sha256:c0ed35f3f013532c56a1af8a6178caa2302e9f8c995274d5d0e58495f58894e5):
//   § 11 (1) d  tjenesteyteren skal opplyse om «de tekniske midlene til å
//               finne og rette inntastingsfeil før bestilling er foretatt»;
//   § 11 (3)    «Tjenesteyteren skal tilrettelegge den elektroniske avtale-
//               inngåelsen slik at inntastingsfeil på en enkel måte kan
//               oppdages og rettes før avtalen inngås.»
// Vilkår § 6: «For uvanlig store mengder ber vi deg bekrefte særskilt før
// kjøpet gjennomføres («Du bestiller 50 kg gulrot — bekreft»). Denne
// bekreftelsen lagres som en del av avtalen.»
//
// Bekreftelsen er BINDINGS-BEVIS (N3 pkt. 2: dokumentert informert binding),
// ikke samtykke-banner og ikke salgsblokkering: over terskel kreves én
// eksplisitt, logget bekreftelse — under terskel er flyten UENDRET.
//
// [D]-designkonstanter, begrunnet mot faktiske seed-data i Postgres
// (2026-06-11: parti.mengde_tilgjengelig 10–28 for alle enheter, median
// 16–19,5; pris_grunnlag 3–549 kr):
//   kg/l 10   en husholdningslinje er typisk 1–5 enheter; ≥10 kg/l er
//             uvanlig (vilkårs-eksempelet «50 kg» ligger langt over) og
//             oppnåelig i sortimentet (alle partier har ≥10 tilgjengelig).
//   stk  20   senket fra 30 (agent-flatens opprinnelige verdi): maks
//             tilgjengelig per parti i seed er 28, så ≥30 var en død regel
//             som aldri kunne utløses per linje. 20 er oppnåelig og
//             fortsatt konservativt (normalkjøp er 1–5 stk).
//   g/ml 5000 speiler kg/l for vektenheter uten seed-forekomst (uendret
//             fra agent-flaten — ingen DB-data å kalibrere mot).
//   total 5000 kr inkl. mva på VARESUMMEN (leveringsgebyr teller ikke som
//             mengdesignal): et normalkjøp i seed-sortimentet er noen
//             hundrelapper; 5 000 kr krever f.eks. ≥8 kg på 549 kr/kg-
//             nivået eller mange store linjer — uvanlig, men oppnåelig
//             (maks enkeltlinje i seed: max(mengde_tilgjengelig ×
//             pris_grunnlag) = 11 225 kr eks. mva ≈ 12 909 kr inkl. mva).
//             Fanger «mange mellomstore linjer» som per-linje-terskelen
//             ikke ser.
// Samme kilde brukes av agent-flaten (§M6, agent/handel.ts re-eksporterer)
// — én terskel for alle kanaler, aldri to regler.
// ------------------------------------------------------------------

export const UVANLIG_MENGDE_TERSKEL: Record<Enhet, number> = {
	kg: 10,
	g: 5000,
	l: 10,
	ml: 5000,
	stk: 20,
};

/** Total-terskel (kr inkl. mva, varesum): over → eksplisitt bekreftelse. */
export const UVANLIG_TOTAL_TERSKEL_INKL_MVA = 5000;

/** true når mengden er på/over terskelen for salgsenheten (uvanlig).
 *  Ukjent enhet har ingen terskel — aldri en gjettet klassifisering. */
export function erUvanligMengde(enhet: string, mengde: number): boolean {
	const terskel = (UVANLIG_MENGDE_TERSKEL as Record<string, number>)[enhet];
	return terskel !== undefined && mengde >= terskel;
}

/** Bekreftelsesteksten gaten viser/krever («Du bestiller 50 kg gulrot —
 *  bekreft») — én kilde for kasse-kontrollen, agent-quoten og fullfør-feilen. */
export function uvanligMengdeTekst(
	tittel: string,
	mengde: number,
	enhet: string,
): string {
	return `Du bestiller ${mengde} ${enhet} ${tittel} — bekreft at mengden er riktig.`;
}

/** Bekreftelsesteksten for total over terskel — samme én-kilde-prinsipp. */
export function uvanligTotalTekst(varesumInklMva: number): string {
	return `Du bestiller varer for ${kroner(varesumInklMva)} — bekreft at totalen er riktig.`;
}

/** Én utløst varelinje: hva som MÅ bekreftes (og logges) for linjen. */
export type TerskelLinjeKrav = {
	parti_id: string;
	produkt_navn: string;
	mengde: number;
	enhet: string;
	tekst: string;
};

/** Terskel-kravene for en kasse: utløste linjer og/eller total. Tomt
 *  (linjer=[] og total=null) betyr UENDRET flyt — ingen ekstra steg. */
export type TerskelKrav = {
	linjer: TerskelLinjeKrav[];
	total: { varesum_inkl_mva: number; tekst: string } | null;
};

/**
 * Ren terskel-regel (WEB-T37): hvilke bekreftelser kassen MÅ innhente for
 * disse linjene og denne varesummen. Mengder kommer fra DB-kurven og
 * varesummen fra core-kontrakten (utkast.sum_varer_inkl_mva) — aldri
 * klientpåståtte tall. Brukes identisk i klient-kassen (kontrollene),
 * beginOrder og /api/vipps/start (409-håndhevingen).
 */
export function terskelKravFor(
	linjer: CheckoutLinje[],
	varesumInklMva: number,
): TerskelKrav {
	const utlost = linjer.flatMap((l) =>
		erUvanligMengde(l.enhet, l.mengde)
			? [
					{
						parti_id: l.parti_id,
						produkt_navn: l.produkt_navn,
						mengde: l.mengde,
						enhet: l.enhet,
						tekst: uvanligMengdeTekst(l.produkt_navn, l.mengde, l.enhet),
					},
				]
			: [],
	);
	return {
		linjer: utlost,
		total:
			varesumInklMva >= UVANLIG_TOTAL_TERSKEL_INKL_MVA
				? {
						varesum_inkl_mva: varesumInklMva,
						tekst: uvanligTotalTekst(varesumInklMva),
					}
				: null,
	};
}

// ------------------------------------------------------------------
// Kjøpsgate-HÅNDHEVINGEN (revisor-funn F1, 2026-06-11) — den ENE avvik/
// terskel-avvisningen alle tre kanaler deler. Gate-PREDIKATENE bor alt i
// core-rot (terskelKravFor over; avvik avledet av tilCheckoutLinjer/
// avviksTekst). Det som tidligere var DUPLISERT web-lokalt — selve
// BESLUTNINGEN «hvilke aksepter mangler → blokkér» (i apps/web/src/lib/
// ordre.ts `beginOrder`, POST /api/vipps/start, mobil-kassen og agent-
// fullfør) — er løftet HIT, slik at ingen kanal kan «logge uten å blokkere»
// (kanon §18.1.4 / spec/07 §P5.3 / spec/06 §M6: gatene respekteres likt på
// tvers av kanaler). Ren funksjon: prisbare linjer (DB-avledet) + varesummen
// (core-kontrakten, utkast.sum_varer_inkl_mva) + bekreftelsessettene → dom.
// Avvik vurderes FØR terskel (samme rekkefølge web alltid har håndhevet);
// hver kanal mapper dommen til sin egen respons-/UI-form (og legger ev.
// kanal-spesifikke gater — betalingsplikt-knapp § 16, ferskvare-kvittering
// § 22 b — på toppen; de er presentasjon, ikke DB-avledet salgsgate).
// ------------------------------------------------------------------

/** Én avvikslinje (fkjl. § 15 (2)) som mangler uttrykkelig per-vare-aksept. */
export type KjøpsgateAvvikMangel = {
	parti_id: string;
	produkt_navn: string;
	/** Server-avledet opplyst avvik (avviksTekst) — aldri klient-påstått. */
	avvik: string;
};

/** Bekreftelsene kjøperen har gitt (ferske + kryss-kanal, §P5.3). Sett av
 *  parti-id-er + total-flagget; aldri klient-påståtte mengder/tekster. */
export type Kjøpsgatebekreftelser = {
	aksepterteAvvik: Iterable<string>;
	bekreftedeTerskelLinjer: Iterable<string>;
	terskelTotalBekreftet: boolean;
};

/** Dommen: om kjøpet kan gå, og nøyaktig hva som ev. mangler/er bekreftet. */
export type Kjøpsgatedom = {
	/** true KUN når både avvik (fkjl. § 15 (2)) og terskel (ehl. § 11) er
	 *  fullt bekreftet. false = kjøpet MÅ blokkeres i kanalen. */
	ok: boolean;
	/** Avvikslinjer uten aksept (tom = alle akseptert). */
	manglerAvvik: KjøpsgateAvvikMangel[];
	/** Terskelkrav uten bekreftelse (linjer=[] og total=null = alt bekreftet). */
	manglerTerskel: TerskelKrav;
	/** Det FULLE terskelkravet (alle utløste linjer + total, uavhengig av
	 *  bekreftelse) — til persistering/respons-metadata når dommen er ok. */
	terskelKrav: TerskelKrav;
	/** Alle avvikslinjers parti_id (uansett aksept) — til respons-metadata. */
	avvikslinjer: string[];
};

/**
 * Kjøpsgate-håndhevingen: gitt de prisbare linjene, varesummen og
 * bekreftelsessettene — er kjøpet klart, og hva mangler/er bekreftet?
 * ÉN kilde for web (beginOrder + /api/vipps/start), mobil-kassen og
 * agent-fullfør (F1). Ingen sideeffekt; bekreftede mengder/tekster avledes
 * alltid av DB-linjene her, aldri av kallets påstander.
 */
export function validerKjøpsgater(
	linjer: CheckoutLinje[],
	varesumInklMva: number,
	bekreftelser?: Partial<Kjøpsgatebekreftelser> | null,
): Kjøpsgatedom {
	// Hard kjerne mot null (D1): ingen kanal kan velte den delte gaten ved å
	// utelate bekreftelser. Et manglende sett tolkes som «ingen bekreftelser»
	// (?? []) — gaten BLOKKERER da (manglerAvvik/-Terskel ikke-tomt), den
	// kaster ALDRI. Defensiv tolking, ikke svekket håndheving.
	const b = bekreftelser ?? {};

	// Avvik (fkjl. § 15 (2)) — hver B/E-linje med opplyst avvik må være
	// uttrykkelig akseptert per vare. Klasse A (avvik=null) utløser aldri.
	const aksepterte = new Set(b.aksepterteAvvik ?? []);
	const manglerAvvik = linjer.flatMap((l) =>
		typeof l.avvik === "string" && !aksepterte.has(l.parti_id)
			? [{ parti_id: l.parti_id, produkt_navn: l.produkt_navn, avvik: l.avvik }]
			: [],
	);

	// Terskel (ehl. § 11 / vilkår § 6) — utløste linjer og/eller total over
	// terskel må være eksplisitt bekreftet. Under terskel kreves ingenting.
	const terskelKrav = terskelKravFor(linjer, varesumInklMva);
	const bekreftedeLinjer = new Set(b.bekreftedeTerskelLinjer ?? []);
	const manglerTerskelLinjer = terskelKrav.linjer.filter(
		(t) => !bekreftedeLinjer.has(t.parti_id),
	);
	const manglerTerskelTotal =
		terskelKrav.total !== null && b.terskelTotalBekreftet !== true;

	return {
		ok:
			manglerAvvik.length === 0 &&
			manglerTerskelLinjer.length === 0 &&
			!manglerTerskelTotal,
		manglerAvvik,
		manglerTerskel: {
			linjer: manglerTerskelLinjer,
			total: manglerTerskelTotal ? terskelKrav.total : null,
		},
		terskelKrav,
		avvikslinjer: linjer
			.filter((l) => typeof l.avvik === "string")
			.map((l) => l.parti_id),
	};
}

export type Hentested = {
	navn: string;
	lat: number;
	lon: number;
};

/**
 * Distinkte hentesteder fra kurvens linjer (parti.hentested, 0017). Mangler
 * bonden hentested-navn, er den ærlige DB-forankrede informasjonen at varen
 * hentes hos produsenten — etiketten avledes da av produsentnavn + sted
 * (samme «ærlig fallback»-prinsipp som kart-pin/illustrasjonsfoto).
 */
export function hentestederFra(linjer: CheckoutLinje[]): Hentested[] {
	const sett = new Map<string, Hentested>();
	for (const l of linjer) {
		const navn =
			l.hentested ||
			`Hos ${l.produsent_navn}${l.produsent_sted ? ` (${l.produsent_sted})` : ""}`;
		if (!sett.has(navn)) {
			sett.set(navn, { navn, lat: l.hentested_lat, lon: l.hentested_lon });
		}
	}
	return [...sett.values()];
}

// ------------------------------------------------------------------
// Hente-slots (funksjonsspec §3.2: «hentevalg (slot + kart)»). Slots har
// ingen DB-tabell i skjemaet (kun parti.hentested, 0017) — vinduene er
// deterministiske presentasjonsvalg avledet av dagens dato, og valget følger
// ordreutkastet som hente_slot.
// ------------------------------------------------------------------

export type HenteSlot = { id: string; etikett: string };

const SLOT_VINDUER = ["16-18", "18-20"] as const;
const SLOT_ID_REGEX = /^(\d{4})-(\d{2})-(\d{2})\/(16-18|18-20)$/;
const SLOT_DAGER_FREM = 2;

const ukedagFormat = new Intl.DateTimeFormat("nb-NO", {
	weekday: "long",
	day: "numeric",
	month: "long",
});

function lokalIsoDato(d: Date): string {
	const mnd = String(d.getMonth() + 1).padStart(2, "0");
	const dag = String(d.getDate()).padStart(2, "0");
	return `${d.getFullYear()}-${mnd}-${dag}`;
}

/** Tilbudte hentetider: de neste to dagene × kl. 16–18 / 18–20. */
export function gyldigeHenteSlots(naa: Date = new Date()): HenteSlot[] {
	const slots: HenteSlot[] = [];
	for (let dagerFrem = 1; dagerFrem <= SLOT_DAGER_FREM; dagerFrem++) {
		const d = new Date(naa.getFullYear(), naa.getMonth(), naa.getDate());
		d.setDate(d.getDate() + dagerFrem);
		for (const vindu of SLOT_VINDUER) {
			slots.push({
				id: `${lokalIsoDato(d)}/${vindu}`,
				etikett: `${ukedagFormat.format(d)} kl. ${vindu.replace("-", "–")}`,
			});
		}
	}
	return slots;
}

/**
 * Server-validering av slot-id: riktig form + dato 1–3 dager frem (én dag
 * slingring mot render-tidspunktet, så et valg gjort rett før midnatt ikke
 * avvises urettmessig).
 */
export function erGyldigHenteSlot(id: string, naa: Date = new Date()): boolean {
	const m = SLOT_ID_REGEX.exec(id);
	if (!m) return false;
	const dato = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	if (Number.isNaN(dato.getTime())) return false;
	const idag = new Date(naa.getFullYear(), naa.getMonth(), naa.getDate());
	const dagerFrem = Math.round(
		(dato.getTime() - idag.getTime()) / (24 * 60 * 60 * 1000),
	);
	return dagerFrem >= 1 && dagerFrem <= SLOT_DAGER_FREM + 1;
}

/** Etikett for en slot-id (til bekreftelsen) — null hvis id ikke parser. */
export function henteSlotEtikett(id: string): string | null {
	const m = SLOT_ID_REGEX.exec(id);
	if (!m) return null;
	const dato = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
	if (Number.isNaN(dato.getTime())) return null;
	return `${ukedagFormat.format(dato)} kl. ${m[4].replace("-", "–")}`;
}

// ------------------------------------------------------------------
// Ordre-VISNING (MOB-T13): totaler og linjebeløp fra DB-radene — i heltall
// øre, aldri estimert. Web /ordre/[id] (T13) og core/epost/
// send-ordrebekreftelse (T43) etablerte regnemåten; her er den som rene
// core-funksjoner slik at mobil-ordresiden leser samme tall uten å regne
// selv (§P2: appen er et vindu, ikke en kalkulator).
// ------------------------------------------------------------------

/** numeric-verdi fra DB → heltall øre, tap-fritt (samme kontrakt som
 *  send-ordrebekreftelse/`/api/vipps/start`: flyttallsdrift er feil). */
function dbBelopTilOre(verdi: number | string, felt: string): number {
	const tall = Number(verdi);
	const ore = Math.round(tall * 100);
	if (
		!Number.isFinite(tall) ||
		Math.abs(tall * 100 - ore) > 1e-6 ||
		!Number.isSafeInteger(ore)
	) {
		throw new Error(`${felt}=${verdi} er ikke et eksakt DB-beløp`);
	}
	return ore;
}

/** Ordresidens beløpslinjer i heltall øre — alle fra ordre-radens kolonner
 *  (0007 skrev dem). Varesummen er differansen av de samme kolonnene. */
export type OrdreTotaler = {
	varerOre: number;
	gebyrOre: number;
	/** T39 (mfl. § 11 (4)): den aktivt valgte frivillige avrundingen — egen
	 *  linje på ordresiden KUN når > 0, aldri bakt inn i varesummen. */
	avrundOre: number;
	bruttoOre: number;
};

/** Totaler fra ordre-radens DB-kolonner (belop_brutto/leveringsgebyr/
 *  avrunding_til_stiftelse) — heltall øre, aldri estimert. */
export function ordreTotaler(rad: {
	belop_brutto: number | string;
	leveringsgebyr: number | string;
	avrunding_til_stiftelse: number | string;
}): OrdreTotaler {
	const bruttoOre = dbBelopTilOre(rad.belop_brutto, "belop_brutto");
	const gebyrOre = dbBelopTilOre(rad.leveringsgebyr, "leveringsgebyr");
	const avrundOre = dbBelopTilOre(
		rad.avrunding_til_stiftelse,
		"avrunding_til_stiftelse",
	);
	return {
		varerOre: bruttoOre - gebyrOre - avrundOre,
		gebyrOre,
		avrundOre,
		bruttoOre,
	};
}

/** Linjebeløp i heltall øre fra ordrelinje-radens mengde × enhetspris —
 *  half-up på øre-nivå, NØYAKTIG som Postgres' numeric(12,2)-koersjon og
 *  send-ordrebekreftelse (én regnemåte i alle kanaler). */
export function ordreLinjeBelopOre(
	mengde: number | string,
	enhetspris: number | string,
): number {
	const enhetsprisOre = dbBelopTilOre(enhetspris, "enhetspris");
	const mengdeTall = Number(mengde);
	const mengdeTusendeler = Math.round(mengdeTall * 1000);
	if (
		!Number.isFinite(mengdeTall) ||
		Math.abs(mengdeTall * 1000 - mengdeTusendeler) > 1e-6 ||
		!Number.isSafeInteger(mengdeTusendeler)
	) {
		throw new Error(`mengde=${mengde} er ikke et eksakt DB-beløp`);
	}
	const linjeTusendelsOre = enhetsprisOre * mengdeTusendeler;
	if (!Number.isSafeInteger(linjeTusendelsOre)) {
		throw new Error("linjebeløp utenfor trygt heltallsområde");
	}
	const rest = linjeTusendelsOre % 1000;
	return (linjeTusendelsOre - rest) / 1000 + (rest >= 500 ? 1 : 0);
}
