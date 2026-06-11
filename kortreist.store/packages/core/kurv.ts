// kurv.ts (core-rot) — DB-kurven er innlogget brukers kurv (funksjonsspec
// §4.3, kanon §14-R2). Promotert fra apps/web/src/lib/kurv.ts (MOB-T01,
// spec/07 §P1b/§P6: kjerne-i-rot): lesing, jsonb-/RPC-parsing og berikelse er
// plattformnøytrale regler delt av alle tre skall — klienten kommer inn som
// parameter (web: cookie-/browser-klient; mobil: AsyncStorage-klient).
//
// ALLE skriveoperasjoner går via de EKSISTERENDE app-RPC-ene — aldri
// klientside-reimplementasjon (byggespec §10/F4):
//
//   legg_i_kurv            (0013) — summerer mengde på eksisterende parti-linje
//   oppdater_kurv_mengde   (0010) — SET-mengde for én linje
//   fjern_fra_kurv         (0010) — fjerner linje + frigir aktiv reservasjon
//   reserver_for_kurv      (0006) — TTL-reservasjon med rad-lås på parti
//   frigjor_utlopte_resv.  (0006) — kalles av reserver_for_kurv selv (steg 2)
//
// Kanal-transporten (hvilken klient, events til UI) bor i skallene:
// apps/web/src/lib/kurv.ts (browser-klient + window-event), mobil-skjermene
// (AsyncStorage-klient). Linjer hvis parti er UTENFOR katalog-RLS skilles
// ærlig i tre tilstander: «tilgjengelig» (full berikelse), «reservert» (egen
// aktiv reservasjon holder varen) og «utsolgt» (taperen i et race, §14-R2).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "./db.types";
import { type BeriketParti, type KurvLinje, kjopbarMengde } from "./domene";
import {
	type PartiRad,
	type ProduktRad,
	type ProdusentKatalogRad,
	tilParti,
	tilProdukt,
	tilProdusent,
} from "./lesemodell";

type Klient = SupabaseClient<Database>;

/** Innlogget brukers åpne DB-kurv (kurv-tabellen, RLS: kun egne rader). */
export type MinKurv = {
	kurvId: string;
	linjer: KurvLinje[];
};

/** Reservasjons-TTL (sekunder) — speiler DB-defaulten i reserver_for_kurv (0006). */
export const RESERVASJON_TTL_SEKUNDER = 600;

// ------------------------------------------------------------------
// Defensiv parsing av kurv.linjer (jsonb) og RPC-json — aldri stol
// blindt på fasongen.
// ------------------------------------------------------------------

/** kurv.linjer (jsonb-array av {parti_id, mengde}) → typede linjer. */
export function lesKurvLinjer(data: Json | null | undefined): KurvLinje[] {
	if (!Array.isArray(data)) return [];
	const linjer: KurvLinje[] = [];
	for (const elt of data) {
		if (typeof elt !== "object" || elt === null || Array.isArray(elt)) continue;
		const o = elt as { [felt: string]: Json | undefined };
		const partiId = typeof o.parti_id === "string" ? o.parti_id : null;
		const mengde = typeof o.mengde === "number" ? o.mengde : Number(o.mengde);
		if (!partiId || !Number.isFinite(mengde) || mengde <= 0) continue;
		linjer.push({ parti_id: partiId, mengde });
	}
	return linjer;
}

/** RPC-svar fra legg_i_kurv/oppdater_kurv_mengde/fjern_fra_kurv → MinKurv. */
export function lesKurvSvar(data: Json): MinKurv | null {
	if (typeof data !== "object" || data === null || Array.isArray(data)) {
		return null;
	}
	const o = data as { [felt: string]: Json | undefined };
	if (typeof o.kurv_id !== "string") return null;
	return { kurvId: o.kurv_id, linjer: lesKurvLinjer(o.linjer) };
}

/** 'Utsolgt: kun N igjen…' / 'Parti er ikke tilgjengelig…' (0006) → taper. */
export function erUtsolgtFeil(melding: string): boolean {
	const lav = melding.toLowerCase();
	return lav.includes("utsolgt") || lav.includes("ikke tilgjengelig");
}

// ------------------------------------------------------------------
// Lesing (alle kanaler — klienten inn som parameter)
// ------------------------------------------------------------------

/**
 * Innlogget brukers åpne kurv, eller null når ingen finnes. RLS (0002)
 * garanterer kun egne rader; eldste åpne kurv velges deterministisk
 * (legg_i_kurv oppretter aldri mer enn én åpen kurv per bruker).
 */
export async function hentMinKurv(supabase: Klient): Promise<MinKurv | null> {
	const res = await supabase
		.from("kurv")
		.select("id, linjer")
		.eq("status", "åpen")
		.order("opprettet", { ascending: true })
		.limit(1)
		.maybeSingle();
	if (res.error) {
		throw new Error(`Kunne ikke lese kurven: ${res.error.message}`);
	}
	if (!res.data) return null;
	return { kurvId: res.data.id, linjer: lesKurvLinjer(res.data.linjer) };
}

/** Én kurv-linje beriket for visning — ærlig tre-tilstand (se filhode). */
export type KurvVisningslinje =
	| {
			slag: "tilgjengelig";
			parti_id: string;
			mengde: number;
			beriket: BeriketParti;
			/** Kjøpbar mengde i katalogen nå (tilgjengelig − reservert). */
			kjopbar: number;
	  }
	| {
			slag: "reservert";
			parti_id: string;
			mengde: number;
			/** ISO-tidspunkt da egen reservasjon utløper (TTL, §14-R2). */
			utloperTid: string;
	  }
	| { slag: "utsolgt"; parti_id: string; mengde: number };

type PartiMedOpphavRad = PartiRad & {
	produkt: (ProduktRad & { produsent: ProdusentKatalogRad | null }) | null;
};

/**
 * Berik kurvens linjer med parti + produkt + produsent (katalog-viewet 0023)
 * og egne aktive reservasjoner. Rekkefølgen fra kurv.linjer bevares.
 */
export async function berikMinKurv(
	supabase: Klient,
	kurv: MinKurv,
): Promise<KurvVisningslinje[]> {
	if (kurv.linjer.length === 0) return [];
	const ids = kurv.linjer.map((l) => l.parti_id);

	const [partiRes, resvRes] = await Promise.all([
		supabase
			.from("parti")
			.select("*, produkt(*, produsent:produsent_katalog(*))")
			.in("id", ids),
		supabase
			.from("reservasjon")
			.select("parti_id, utloper_tid, status")
			.eq("kurv_id", kurv.kurvId)
			.eq("status", "aktiv"),
	]);
	if (partiRes.error) {
		throw new Error(`Kunne ikke lese partier: ${partiRes.error.message}`);
	}
	if (resvRes.error) {
		throw new Error(`Kunne ikke lese reservasjoner: ${resvRes.error.message}`);
	}

	const beriketPerParti = new Map<string, BeriketParti>();
	for (const rad of (partiRes.data ?? []) as PartiMedOpphavRad[]) {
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

	const naa = Date.now();
	const aktivReservasjon = new Map<string, string>();
	for (const r of resvRes.data ?? []) {
		if (new Date(r.utloper_tid).getTime() > naa) {
			aktivReservasjon.set(r.parti_id, r.utloper_tid);
		}
	}

	return kurv.linjer.map((linje): KurvVisningslinje => {
		const beriket = beriketPerParti.get(linje.parti_id);
		if (beriket) {
			return {
				slag: "tilgjengelig",
				parti_id: linje.parti_id,
				mengde: linje.mengde,
				beriket,
				kjopbar: kjopbarMengde(beriket.parti),
			};
		}
		const utloperTid = aktivReservasjon.get(linje.parti_id);
		if (utloperTid) {
			// Parti-raden er utenfor katalog-RLS fordi DIN reservasjon holder
			// hele restmengden — varen er reservert til deg til TTL utløper.
			return {
				slag: "reservert",
				parti_id: linje.parti_id,
				mengde: linje.mengde,
				utloperTid,
			};
		}
		return { slag: "utsolgt", parti_id: linje.parti_id, mengde: linje.mengde };
	});
}

// ------------------------------------------------------------------
// Reservasjonsutfall (§14-R2) — delt kontrakt for reserver_for_kurv-kall.
// Selve RPC-kallet gjøres i kanalens transportlag med kanalens klient.
// ------------------------------------------------------------------

export type ReservasjonsUtfall =
	| { status: "uinnlogget" }
	| {
			status: "reservert";
			/** ISO-tidspunkt da reservasjonene utløper (siste linjes TTL). */
			utloperTid: string | null;
	  }
	| {
			status: "avvist";
			/** Parti-id-er der reservasjonen TAPTE (utsolgt — ingen backorder). */
			utsolgte: string[];
			/** Parti-id-er med annen feil (nett/RPC). */
			feilet: string[];
	  };
