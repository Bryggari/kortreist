// ordre.ts (core-rot) — checkout-linjer + ordreutkast-kontrakten (§7) +
// hente-slots. Promotert fra apps/web/src/kurv/kurvBeregning.ts og deler av
// apps/web/src/lib/ordre.ts (MOB-T01, spec/07 §P1b/§P6: kjerne-i-rot).
// Holder beregningen ETT sted (R-W4): web /kurv, web /checkout, mobil-kurv,
// mobil-checkout og agent-flaten regner samme kontrakt via byggOrdreUtkast i
// ./domene — aldri to prisformler. Tall vises i skallene, regnes her (§P2).

import {
	byggOrdreUtkast,
	type OrdreUtkast,
	type SelgerAvRekord,
} from "./domene";
import type { KurvVisningslinje } from "./kurv";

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
		})),
		leveringsvalg,
	);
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
