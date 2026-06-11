// kurv.ts (web-kanal) — WEB-T10/MOB-T01: DB-kurven er innlogget brukers kurv
// (funksjonsspec §4.3, kanon §14-R2). Lesing, jsonb-/RPC-parsing og berikelse
// er promotert til core-rot (@kortreist/core/kurv, spec/07 §P1b/§P6:
// kjerne-i-rot) og re-eksporteres her. Denne fila beholder KUN web-kanalens
// transport: browser-klienten (samme cookie-sesjon) som kaller de
// EKSISTERENDE RPC-ene og melder ny kurv-tilstand til KurvContext via
// window-event — aldri klientside-reimplementasjon (byggespec §10/F4):
//
//   legg_i_kurv            (0013) — summerer mengde på eksisterende parti-linje
//   oppdater_kurv_mengde   (0010) — SET-mengde for én linje
//   fjern_fra_kurv         (0010) — fjerner linje + frigir aktiv reservasjon
//   reserver_for_kurv      (0006) — TTL-reservasjon med rad-lås på parti
//                                   (FOR UPDATE serialiserer konkurrerende kall;
//                                   taper får 'Utsolgt', ingen backorder)
//   frigjor_utlopte_resv.  (0006) — kalles av reserver_for_kurv selv (steg 2)

import type { Database, Json } from "@kortreist/core/db.types";
import {
	erUtsolgtFeil,
	lesKurvSvar,
	type MinKurv,
	type ReservasjonsUtfall,
} from "@kortreist/core/kurv";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { KurvLinje } from "@/lib/domene";
import { lagSupabaseBrowserKlient } from "@/lib/supabase-ssr";

// Delte regler/lesing fra core-rot — samme flate som før (tsc uendret).
export {
	berikMinKurv,
	hentMinKurv,
	type KurvVisningslinje,
	lesKurvLinjer,
	lesKurvSvar,
	type MinKurv,
	RESERVASJON_TTL_SEKUNDER,
	type ReservasjonsUtfall,
} from "@kortreist/core/kurv";

type Klient = SupabaseClient<Database>;

// ------------------------------------------------------------------
// Klient-mutasjoner (Client Components — browser-klient, samme cookies)
// ------------------------------------------------------------------

export type KurvHandlingResultat =
	| { ok: true; kurv: MinKurv }
	| { ok: false; feil: "uinnlogget" | "rpc" };

/** Browser-klient med bekreftet sesjon, eller null (uinnlogget). */
async function klientMedSesjon(): Promise<Klient | null> {
	const sb = lagSupabaseBrowserKlient();
	const {
		data: { session },
	} = await sb.auth.getSession();
	return session ? sb : null;
}

/**
 * Legg parti i DB-kurven via legg_i_kurv-RPC (0013 — summerer mengde på
 * eksisterende linje). Uinnlogget → kalleren sender til /login.
 */
export async function leggIKurvDb(
	partiId: string,
	mengde = 1,
): Promise<KurvHandlingResultat> {
	const sb = await klientMedSesjon();
	if (!sb) return { ok: false, feil: "uinnlogget" };
	const res = await sb.rpc("legg_i_kurv", {
		p_parti_id: partiId,
		p_mengde: mengde,
	});
	if (res.error) return { ok: false, feil: "rpc" };
	const kurv = lesKurvSvar(res.data);
	if (!kurv) return { ok: false, feil: "rpc" };
	meldKurvEndret(kurv);
	return { ok: true, kurv };
}

/**
 * SET mengde for én linje via oppdater_kurv_mengde-RPC (0010).
 * Mengde ≤ 0 betyr «fjern» og rutes til fjern_fra_kurv (som også frigir
 * en eventuell aktiv reservasjon — 0010 håndterer det atomisk).
 */
export async function oppdaterKurvMengdeDb(
	kurvId: string,
	partiId: string,
	nyMengde: number,
): Promise<KurvHandlingResultat> {
	if (nyMengde <= 0) return fjernFraKurvDb(kurvId, partiId);
	const sb = await klientMedSesjon();
	if (!sb) return { ok: false, feil: "uinnlogget" };
	const res = await sb.rpc("oppdater_kurv_mengde", {
		p_kurv_id: kurvId,
		p_parti_id: partiId,
		p_ny_mengde: nyMengde,
	});
	if (res.error) return { ok: false, feil: "rpc" };
	const kurv = lesKurvSvar(res.data);
	if (!kurv) return { ok: false, feil: "rpc" };
	meldKurvEndret(kurv);
	return { ok: true, kurv };
}

/** Fjern linje via fjern_fra_kurv-RPC (0010 — frigir aktiv reservasjon). */
export async function fjernFraKurvDb(
	kurvId: string,
	partiId: string,
): Promise<KurvHandlingResultat> {
	const sb = await klientMedSesjon();
	if (!sb) return { ok: false, feil: "uinnlogget" };
	const res = await sb.rpc("fjern_fra_kurv", {
		p_kurv_id: kurvId,
		p_parti_id: partiId,
	});
	if (res.error) return { ok: false, feil: "rpc" };
	const kurv = lesKurvSvar(res.data);
	if (!kurv) return { ok: false, feil: "rpc" };
	meldKurvEndret(kurv);
	return { ok: true, kurv };
}

// ------------------------------------------------------------------
// Reservasjon ved checkout (§14-R2): reserver_for_kurv per linje.
// Rad-låsen (FOR UPDATE på parti, 0006) serialiserer konkurrerende kall —
// to kjøpere på siste enhet gir nøyaktig én vinner; taperen får 'Utsolgt'.
// ------------------------------------------------------------------

/**
 * Reserver alle kurv-linjer med TTL (DB-default 10 min) før kassen.
 * MERK (0006-semantikk): ledig-sjekken i RPC-en teller OGSÅ egen aktiv
 * reservasjon, så et nytt kall på en linje der egen reservasjon alt holder
 * hele restmengden gir 'Utsolgt'. Kurvsiden unngår det ved at slike linjer
 * vises som «Reservert til deg» og holdes UTENFOR reserver-listen.
 */
export async function reserverKurv(
	kurvId: string,
	linjer: readonly KurvLinje[],
	ttlSekunder?: number,
): Promise<ReservasjonsUtfall> {
	const sb = await klientMedSesjon();
	if (!sb) return { status: "uinnlogget" };

	const utsolgte: string[] = [];
	const feilet: string[] = [];
	let utloperTid: string | null = null;

	for (const linje of linjer) {
		const res = await sb.rpc("reserver_for_kurv", {
			p_kurv_id: kurvId,
			p_parti_id: linje.parti_id,
			p_mengde: linje.mengde,
			...(ttlSekunder !== undefined ? { p_ttl_sekunder: ttlSekunder } : {}),
		});
		if (res.error) {
			if (erUtsolgtFeil(res.error.message)) utsolgte.push(linje.parti_id);
			else feilet.push(linje.parti_id);
			continue;
		}
		const data = res.data;
		if (typeof data === "object" && data !== null && !Array.isArray(data)) {
			const u = (data as { [felt: string]: Json | undefined }).utloper_tid;
			if (typeof u === "string") utloperTid = u;
		}
	}

	if (utsolgte.length > 0 || feilet.length > 0) {
		return { status: "avvist", utsolgte, feilet };
	}
	return { status: "reservert", utloperTid };
}

// ------------------------------------------------------------------
// Kurv-endret-event: mutasjonene over melder ny tilstand hit, og
// KurvContext (Header-telleren) lytter — DB-kurven er eneste sannhet.
// ------------------------------------------------------------------

export const KURV_ENDRET_EVENT = "kortreist:kurv-endret";

export function meldKurvEndret(kurv: MinKurv | null): void {
	if (typeof window === "undefined") return;
	window.dispatchEvent(new CustomEvent(KURV_ENDRET_EVENT, { detail: kurv }));
}
