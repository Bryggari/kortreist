// regnskapseksport-grunnlag.ts (core-rot) — WEB-T24. Promotert fra
// apps/web/src/lib/regnskapseksport.ts (MOB-T01, spec/07 §P1b/§P6:
// kjerne-i-rot). Henter eksportgrunnlaget for
// /portal/oppgjor/eksport og /api/eksport/[format] med den cookie-bundne
// serverklienten (anon-nøkkel + brukerens JWT): ordrelinje_select_produsent
// (0002/0005) gir KUN egne linjer; .in("produsent_id", …) er eksplisitt
// eierskaps-presisjon oppå RLS (byggespec §10 — web tilfører aldri tilgang).
//
// Utvalget speiler oppgjørs-read-modellen i portal/vakt.ts: kun linjetype
// 'vare' (leverings-/provisjonslinjene er Kortreists, produsent_id er null
// og RLS skjuler dem uansett) i ordrer der penger er fanget (status betalt+,
// jf. OPPGJOR_ORDRE_STATUSER). Mapping/filgenerering bor i
// @kortreist/core/regnskapseksport (ren modul, kanon §18).

import type { Database, Tables } from "./db.types";
import type {
	EksportPeriode,
	EksportProdusent,
	EksportVarelinje,
} from "./regnskapseksport";
import type { SupabaseClient } from "@supabase/supabase-js";

/** Ordrestatus der penger er fanget (samme sett som portal/vakt.ts). */
export const EKSPORT_ORDRE_STATUSER = [
	"betalt",
	"plukket",
	"levert",
	"bekreftet",
] as const;

const DATO_REGEX = /^\d{4}-\d{2}-\d{2}$/;

/** Validerer YYYY-MM-DD og at datoen er reell (ingen 2026-13-40). */
export function gyldigDato(verdi: string): boolean {
	if (!DATO_REGEX.test(verdi)) return false;
	const [aar, maaned, dag] = verdi.split("-").map(Number);
	const d = new Date(Date.UTC(aar, maaned - 1, dag));
	return (
		d.getUTCFullYear() === aar &&
		d.getUTCMonth() === maaned - 1 &&
		d.getUTCDate() === dag
	);
}

/** Eksklusiv øvre grense for perioden: til-datoen + 1 døgn (UTC-trygt). */
function tilEksklusiv(til: string): string {
	const [aar, maaned, dag] = til.split("-").map(Number);
	const d = new Date(Date.UTC(aar, maaned - 1, dag));
	d.setUTCDate(d.getUTCDate() + 1);
	return d.toISOString().slice(0, 10);
}

export type EksportGrunnlagSvar =
	| { status: "uinnlogget" }
	| { status: "ikke_produsent" }
	| { status: "mangler_profil" }
	| { status: "ukjent_produsent" }
	| {
			status: "ok";
			produsent: EksportProdusent;
			/** Alle brukerens produsentprofiler (til velger i UI). */
			produsenter: EksportProdusent[];
			linjer: EksportVarelinje[];
	  };

// Rad-fasong for nestet select (repo-mønster: kast fra PostgREST-svaret).
type EksportLinjeRad = Pick<
	Tables<"ordrelinje">,
	| "id"
	| "ordre_id"
	| "mengde"
	| "refundert_mengde"
	| "enhetspris"
	| "linjetype"
	| "selger_av_rekord"
	| "mva_sats"
	| "take_rate_belop"
	| "spread_belop"
> & {
	ordre: Pick<
		Tables<"ordre">,
		"id" | "status" | "opprettet" | "type" | "b2b_avtale_id"
	>;
	parti:
		| (Pick<Tables<"parti">, "sporings_id"> & {
				produkt: Pick<Tables<"produkt">, "navn" | "enhet"> | null;
		  })
		| null;
};

type ProdusentProfilRad = Pick<
	Tables<"produsent">,
	"id" | "navn" | "orgnr" | "kontaktperson" | "epost" | "sted"
>;

/**
 * Henter produsentens egne varelinjer i perioden under RLS. `produsentId`
 * velger blant brukerens EGNE profiler (eksport er per juridisk enhet);
 * utelatt → første profil alfabetisk.
 */
export async function hentEksportGrunnlag(
	supabase: SupabaseClient<Database>,
	brukerId: string,
	periode: EksportPeriode,
	produsentId?: string,
): Promise<EksportGrunnlagSvar> {
	const profilRes = await supabase
		.from("produsent")
		.select("id, navn, orgnr, kontaktperson, epost, sted")
		.eq("bruker_id", brukerId)
		.order("navn", { ascending: true });
	if (profilRes.error) {
		throw new Error(
			`Kunne ikke lese produsentprofil: ${profilRes.error.message}`,
		);
	}
	const profiler = (profilRes.data ?? []) as ProdusentProfilRad[];
	if (profiler.length === 0) return { status: "mangler_profil" };

	const valgt = produsentId
		? profiler.find((p) => p.id === produsentId)
		: profiler[0];
	if (!valgt) return { status: "ukjent_produsent" };

	const linjeRes = await supabase
		.from("ordrelinje")
		.select(
			"id, ordre_id, mengde, refundert_mengde, enhetspris, linjetype, " +
				"selger_av_rekord, mva_sats, take_rate_belop, spread_belop, " +
				"ordre!inner(id, status, opprettet, type, b2b_avtale_id), " +
				"parti(sporings_id, produkt(navn, enhet))",
		)
		.eq("produsent_id", valgt.id)
		.eq("linjetype", "vare")
		.in("ordre.status", [...EKSPORT_ORDRE_STATUSER])
		.gte("ordre.opprettet", periode.fra)
		.lt("ordre.opprettet", tilEksklusiv(periode.til));
	if (linjeRes.error) {
		throw new Error(`Kunne ikke lese ordrelinjer: ${linjeRes.error.message}`);
	}

	const linjer: EksportVarelinje[] = (
		(linjeRes.data ?? []) as unknown as EksportLinjeRad[]
	).map((rad) => ({
		ordrelinjeId: rad.id,
		ordreId: rad.ordre.id,
		ordreStatus: rad.ordre.status,
		ordreType: rad.ordre.type as "b2c" | "b2b",
		ordreOpprettet: rad.ordre.opprettet,
		b2bAvtaleId: rad.ordre.b2b_avtale_id,
		linjetype: rad.linjetype as EksportVarelinje["linjetype"],
		selgerAvRekord: rad.selger_av_rekord as EksportVarelinje["selgerAvRekord"],
		mvaSats: rad.mva_sats,
		mengde: rad.mengde,
		refundertMengde: rad.refundert_mengde,
		enhetspris: rad.enhetspris,
		takeRateBelop: rad.take_rate_belop,
		spreadBelop: rad.spread_belop,
		produktNavn: rad.parti?.produkt?.navn ?? null,
		enhet: rad.parti?.produkt?.enhet ?? null,
		sporingsId: rad.parti?.sporings_id ?? null,
	}));

	const produsent: EksportProdusent = {
		id: valgt.id,
		navn: valgt.navn,
		orgnr: valgt.orgnr,
		kontaktperson: valgt.kontaktperson,
		epost: valgt.epost,
		sted: valgt.sted,
	};
	return {
		status: "ok",
		produsent,
		produsenter: profiler.map((p) => ({
			id: p.id,
			navn: p.navn,
			orgnr: p.orgnr,
			kontaktperson: p.kontaktperson,
			epost: p.epost,
			sted: p.sted,
		})),
		linjer,
	};
}
