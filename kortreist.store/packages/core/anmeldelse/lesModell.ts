// anmeldelse/lesModell.ts (core-rot) — read-model over anmeldelse-tabellen
// (0019/WEB-T31) for ALLE tre skall (kanon §18: én base; spec/07 §P1b/§P6:
// kjerne-i-rot). Spørringen tar Supabase-klienten som parameter — web binder
// sin env-klient i core/web/db.ts, mobil bruker core/supabase.ts (samme
// mønster som katalog.ts). Ingen kanal-logikk her.
//
// KUN LESING. Alle kan lese anmeldelser (anmeldelse_select_offentlig, 0019) —
// anmeldelser er kjøps-øyeblikkets tillit og del av den agent-lesbare
// katalogen, ikke pynt (§8.1). Skriving går via ./skriv (RLS håndhever rett).
//
// §4.8-kontrakt (funksjonsspec): snitt + antall + liste, og LAVE RATINGER
// VISES ÆRLIG. Read-modellen filtrerer ALDRI bort rating < 5,0 — ingen mørke
// mønstre. verifisert_kjoper er DB-utledet (trigger, 0019) og bæres uendret
// gjennom til visningen som verifisert-kjøper-merke.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Anmeldelse, AnmeldelseRad, Database } from "../domene";
import { dato as fmtDato } from "../format";

export type Klient = SupabaseClient<Database>;

/** Aggregat over en vares anmeldelser — delt av app + web (§4.8). */
export type AnmeldelseSammendrag = {
	/** Snitt-rating avrundet til én desimal (vises ÆRLIG, også < 5,0). */
	snitt: number;
	/** Antall anmeldelser totalt. */
	antall: number;
	/** Andel verifiserte kjøpere (0–1) — DB-utledet, aldri klient-satt. */
	andelVerifisert: number;
	/** Anmeldelsene, nyeste først (opprettet desc, id som sekundærnøkkel). */
	anmeldelser: Anmeldelse[];
};

/**
 * Hvor anmeldelsen hører til. Et parti peker på ett produkt; en vares
 * anmeldelser er summen av parti-spesifikke OG produkt-brede anmeldelser
 * (0019 tillater begge). Produktsiden (/vare/[parti_id]) sender begge.
 */
export type AnmeldelseMål = {
	partiId?: string | null;
	produktId?: string | null;
};

// Visningsnavn for anmelderen. Persondata-minimering (DATAKART): vi joiner
// IKKE bruker-tabellen (RLS gir uansett ikke andres bruker-rader til anon).
// Identiteten reduseres til et stabilt, anonymisert merke avledet av rad-id —
// nok til å skille anmeldere i lista, aldri en personidentitet.
function visningsnavn(rad: Pick<AnmeldelseRad, "id">): string {
	return `Verifisert kjøper #${rad.id.slice(0, 4).toUpperCase()}`;
}

/** Map én DB-rad til read-modellens Anmeldelse (avledet navn + formatert dato). */
export function tilAnmeldelse(rad: AnmeldelseRad): Anmeldelse {
	return {
		id: rad.id,
		rating: rad.rating,
		verifisert_kjoper: rad.verifisert_kjoper,
		tekst: rad.tekst ?? "",
		navn: visningsnavn(rad),
		dato: fmtDato(rad.opprettet),
	};
}

/**
 * Bygg sammendraget fra rå rader (ren funksjon — testbar uten DB, delt
 * regnemodell for snitt/antall/sortering). Sorterer nyeste først; snittet
 * avrundes til én desimal og VISES ÆRLIG (ingen filtrering på rating).
 */
export function sammenfatt(rader: AnmeldelseRad[]): AnmeldelseSammendrag {
	if (rader.length === 0) {
		return { snitt: 0, antall: 0, andelVerifisert: 0, anmeldelser: [] };
	}
	const sortert = [...rader].sort(
		(a, b) =>
			b.opprettet.localeCompare(a.opprettet) || b.id.localeCompare(a.id),
	);
	const sum = sortert.reduce((s, r) => s + r.rating, 0);
	const verifiserte = sortert.filter((r) => r.verifisert_kjoper).length;
	return {
		snitt: Math.round((sum / sortert.length) * 10) / 10,
		antall: sortert.length,
		andelVerifisert: verifiserte / sortert.length,
		anmeldelser: sortert.map(tilAnmeldelse),
	};
}

/**
 * Les en vares anmeldelser fra DB og bygg sammendraget. Anon-lesbar under
 * anmeldelse_select_offentlig (0019). Tomt mål (verken parti- eller produkt-id)
 * → tomt sammendrag uten DB-kall.
 */
export async function hentAnmeldelser(
	sb: Klient,
	mål: AnmeldelseMål,
): Promise<AnmeldelseSammendrag> {
	const orLedd: string[] = [];
	if (mål.partiId) orLedd.push(`parti_id.eq.${mål.partiId}`);
	if (mål.produktId) orLedd.push(`produkt_id.eq.${mål.produktId}`);
	if (orLedd.length === 0) return sammenfatt([]);

	const res = await sb
		.from("anmeldelse")
		.select("*")
		.or(orLedd.join(","))
		.order("opprettet", { ascending: false })
		.order("id", { ascending: false });
	if (res.error) {
		throw new Error(`Kunne ikke laste anmeldelser: ${res.error.message}`);
	}
	return sammenfatt((res.data ?? []) as AnmeldelseRad[]);
}
