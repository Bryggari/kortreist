// anmeldelse/skriv.ts (core-rot) — skrive-wrapper mot anmeldelse-tabellen
// (0019/WEB-T31), delt av app + web. Tar Supabase-klienten som parameter
// (cookie-/sesjons-bundet i kalleren) — RLS håndhever HVEM som får skrive:
// kun bruker med egen, betalt ordrelinje på varen (anmeldelse_insert_
// verifisert_kjoper, 0019). Web tilfører ingen tilgang utover appens RLS.
//
// SIKKERHET (kanon §18.4-G3, scope-lås T33):
//   * verifisert_kjoper settes ALDRI herfra — DB-triggeren (trg_anmeldelse_
//     verifisert_kjoper, 0019) overskriver alltid og utleder fra betalt
//     ordrelinje. Vi sender ikke feltet i det hele tatt.
//   * bruker_id må være kallerens egen bruker-id (RLS with_check krever
//     bruker_id = gjeldende_bruker_id()). Kalleren slår den opp fra sesjonen
//     — aldri fra klient-input.
//   * rating valideres 1–5 (speiler DB CHECK) før insert: tidlig, tydelig
//     feil i stedet for en rå 23514 fra databasen.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Anmeldelse, Database } from "../domene";
import { tilAnmeldelse } from "./lesModell";

export type Klient = SupabaseClient<Database>;

/** Det en bruker faktisk får sende inn (verifisert_kjoper er IKKE blant dem). */
export type AnmeldelseInnsending = {
	/** Kallerens egen public.bruker.id (slått opp fra sesjonen, ikke klient). */
	brukerId: string;
	/** Heltall 1–5 (speiler DB CHECK rating between 1 and 5). */
	rating: number;
	/** Fritekst (valgfri). Tom/whitespace lagres som null. */
	tekst?: string | null;
	/** Varen anmeldelsen gjelder — minst én av parti/produkt må være satt. */
	partiId?: string | null;
	produktId?: string | null;
};

export type SkrivResultat =
	| { ok: true; anmeldelse: Anmeldelse }
	| {
			ok: false;
			grunn: "ugyldig_rating" | "manglende_vare" | "avvist" | "feil";
	  };

/**
 * Poster en anmeldelse. Returnerer den lagrede raden mappet til read-modellen
 * (med DB-utledet verifisert_kjoper). RLS-avvisning (ikke verifisert kjøper)
 * → { ok:false, grunn:"avvist" }; aldri et kastet unntak for forventede
 * tilgangsfeil.
 */
export async function postAnmeldelse(
	sb: Klient,
	innsending: AnmeldelseInnsending,
): Promise<SkrivResultat> {
	const rating = Number(innsending.rating);
	if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
		return { ok: false, grunn: "ugyldig_rating" };
	}
	if (!innsending.partiId && !innsending.produktId) {
		return { ok: false, grunn: "manglende_vare" };
	}

	const reinTekst = (innsending.tekst ?? "").trim();
	const res = await sb
		.from("anmeldelse")
		.insert({
			bruker_id: innsending.brukerId,
			rating,
			tekst: reinTekst.length > 0 ? reinTekst : null,
			parti_id: innsending.partiId ?? null,
			produkt_id: innsending.produktId ?? null,
			// verifisert_kjoper sendes IKKE — DB-triggeren utleder den (0019).
		})
		.select("*")
		.single();

	if (res.error) {
		// 42501 = RLS-avvisning (ikke verifisert kjøper / bruker_id-spoof).
		if (res.error.code === "42501") return { ok: false, grunn: "avvist" };
		return { ok: false, grunn: "feil" };
	}
	return { ok: true, anmeldelse: tilAnmeldelse(res.data) };
}
