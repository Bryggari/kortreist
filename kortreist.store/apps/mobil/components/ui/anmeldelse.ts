// anmeldelse.ts — anmeldelse-logikk mot anmeldelse-tabellen (MOB-T08).
//
// Samme DB-vei som web (WEB-T31, migrasjon 0019_anmeldelse.sql):
//   - LESE:   select på public.anmeldelse (RLS anmeldelse_select_offentlig —
//             alle leser; anmeldelser er kjøps-øyeblikkets tillit).
//   - SKRIVE: insert med {parti_id, produkt_id, bruker_id, rating, tekst}.
//             RLS anmeldelse_insert_verifisert_kjoper krever egen bruker_id
//             OG betalt ordrelinje på varen (er_verifisert_kjoper).
//   - `verifisert_kjoper` sendes ALDRI herfra: BEFORE-triggeren
//             trg_anmeldelse_verifisert_kjoper utleder verdien DB-side fra
//             betalt ordrelinje og overskriver alltid klient-input.
//
// Modulen er bevisst REN (ingen react-native-import): klient sendes inn som
// parameter — node-verifiserbar via samme kodevei (region.ts-mønsteret,
// spec/07 §P6). Snitt-formelen er identisk med webs snittVurdering
// (packages/core/web/data.ts): Math.round(snitt * 10) / 10.

import type { Tables } from "@kortreist/core/db.types";
import type { KortreistKlient } from "@kortreist/core/supabase";

export type AnmeldelseRad = Tables<"anmeldelse">;

/** Read-model for visning — verifisert_kjoper er DB-utledet (0019). */
export type AnmeldelseVisning = Pick<
	AnmeldelseRad,
	"id" | "rating" | "tekst" | "verifisert_kjoper" | "opprettet"
>;

export type VareRef = { partiId: string; produktId: string };

/**
 * Alle anmeldelser for varen: skrevet på produktet ELLER på akkurat dette
 * partiet (tabellen tillater parti- og/eller produkt-nivå, 0019 Del A).
 * Nyeste først. Ingen filtrering på rating — lave snitt skjules aldri
 * (design-kanon §1/§3).
 */
export async function lesAnmeldelser(
	sb: KortreistKlient,
	{ partiId, produktId }: VareRef,
): Promise<AnmeldelseVisning[]> {
	const res = await sb
		.from("anmeldelse")
		.select("id, rating, tekst, verifisert_kjoper, opprettet")
		.or(`produkt_id.eq.${produktId},parti_id.eq.${partiId}`)
		.order("opprettet", { ascending: false });
	if (res.error) {
		throw new Error(`Kunne ikke laste anmeldelser: ${res.error.message}`);
	}
	return res.data ?? [];
}

/**
 * Snitt + antall over read-modellen — SAMME formel som webs snittVurdering
 * (core/web/data.ts): avrundet til én desimal. null ved 0 anmeldelser.
 */
export function vurderingAvAnmeldelser(
	rader: ReadonlyArray<Pick<AnmeldelseVisning, "rating">>,
): { snitt: number; antall: number } | null {
	if (rader.length === 0) return null;
	const snitt = rader.reduce((s, a) => s + a.rating, 0) / rader.length;
	return { snitt: Math.round(snitt * 10) / 10, antall: rader.length };
}

export type SkriveTilgang =
	| { kan: true; brukerId: string }
	| { kan: false; grunn: "ikke_innlogget" | "ikke_kjopt" };

/**
 * Kan innlogget bruker skrive anmeldelse på varen? Avgjøres av DB-funksjonen
 * er_verifisert_kjoper (0019 Del B — betalt ordrelinje på parti/produkt),
 * IKKE av app-lokal logikk. Ikke-kjøper ser ingen skrive-flate (WEB-T33-
 * paritet); RLS håndhever uansett ved insert.
 */
export async function kanSkriveAnmeldelse(
	sb: KortreistKlient,
	{ partiId, produktId }: VareRef,
): Promise<SkriveTilgang> {
	const sesjon = await sb.auth.getSession();
	if (sesjon.error || !sesjon.data.session) {
		return { kan: false, grunn: "ikke_innlogget" };
	}
	// Egen bruker-rad (RLS bruker_select_self) — id-en insert-policyen krever.
	const bruker = await sb.from("bruker").select("id").maybeSingle();
	if (bruker.error || !bruker.data) {
		return { kan: false, grunn: "ikke_innlogget" };
	}
	const rpc = await sb.rpc("er_verifisert_kjoper", {
		p_bruker_id: bruker.data.id,
		p_parti_id: partiId,
		p_produkt_id: produktId,
	});
	if (rpc.error) {
		throw new Error(`Kunne ikke sjekke kjøpsstatus: ${rpc.error.message}`);
	}
	return rpc.data === true
		? { kan: true, brukerId: bruker.data.id }
		: { kan: false, grunn: "ikke_kjopt" };
}

export type SendResultat =
	| { ok: true; anmeldelse: AnmeldelseVisning }
	| { ok: false; feil: string };

/**
 * Skriv anmeldelse — samme insert-vei som web (tabellen direkte, RLS +
 * trigger eier integriteten). Payloaden inneholder ALDRI verifisert_kjoper:
 * DB-triggeren utleder den av betalt ordrelinje (0019 Del C), og raden
 * returneres slik basen lagret den.
 */
export async function sendAnmeldelse(
	sb: KortreistKlient,
	{
		partiId,
		produktId,
		rating,
		tekst,
	}: VareRef & { rating: number; tekst: string },
): Promise<SendResultat> {
	if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
		return { ok: false, feil: "Velg en vurdering fra 1 til 5 stjerner." };
	}
	const bruker = await sb.from("bruker").select("id").maybeSingle();
	if (bruker.error || !bruker.data) {
		return {
			ok: false,
			feil: "Du må være innlogget for å skrive en anmeldelse. Logg inn fra Min side.",
		};
	}
	const renTekst = tekst.trim();
	const res = await sb
		.from("anmeldelse")
		.insert({
			parti_id: partiId,
			produkt_id: produktId,
			bruker_id: bruker.data.id,
			rating,
			tekst: renTekst.length > 0 ? renTekst : null,
		})
		.select("id, rating, tekst, verifisert_kjoper, opprettet")
		.single();
	if (res.error) {
		return {
			ok: false,
			feil: `Kunne ikke lagre anmeldelsen: ${res.error.message}. Bare verifiserte kjøpere av varen kan anmelde.`,
		};
	}
	return { ok: true, anmeldelse: res.data };
}
