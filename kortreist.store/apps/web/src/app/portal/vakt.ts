// vakt.ts — WEB-T14: tilgangsvakt + dashboard-lesing for bondeportalen.
// Kanon §2 (produsent har tilgang til EGNE produkter/partier/ordrer/bilag) og
// §14-R3 (RLS: produsent ser kun egne ordrelinjer i en mikset ordre).
//
// Vakten kjøres i BÅDE layout og page (Next-dok «Layouts and auth checks»:
// layouts re-rendres ikke ved klientnavigasjon — sjekken må ligge nær data).
// React cache() dedupliserer slik at layout + page deler ett getUser()-kall
// per request.
//
// All lesing skjer med den cookie-bundne serverklienten fra T04 (anon-nøkkel
// + brukerens JWT) — web tilfører ingen tilgang utover appens RLS (byggespec
// §10). Eierskaps-filtrene (.eq/.in på produsent-id) er presisjon og forsvar
// i dybden: katalog-policyen (0006) gjør pakkede partier med ledig mengde
// offentlig lesbare, så dashboardet MÅ scope til egne rader eksplisitt —
// mens RLS alene garanterer at ikke-offentlige rader hos andre aldri kan
// leses uansett query.

import type { Database } from "@kortreist/core/db.types";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import {
	kjopbarMengde,
	type OrdrelinjeRad,
	type OrdreRad,
	type PartiRad,
	type PartiStatus,
	type ProduktRad,
	type ProdusentRad,
	type Tables,
} from "@/lib/domene";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

// ------------------------------------------------------------------
// Identitet + rolle-vakt
// ------------------------------------------------------------------

export type PortalIdentitet = {
	supabase: SupabaseClient<Database>;
	/** public.bruker.id (ikke auth-uuid). null hvis bruker-raden mangler. */
	brukerId: string | null;
	roller: string[];
	erProdusent: boolean;
	epost: string;
};

/**
 * Verifisert identitet for portal-flatene. Uinnlogget → redirect("/login").
 * Innlogget uten produsentrolle → erProdusent=false (kalleren rendrer
 * «Ingen tilgang» og henter ALDRI portaldata).
 */
export const hentPortalIdentitet = cache(async (): Promise<PortalIdentitet> => {
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) redirect("/login");

	// bruker_select_self (0002): RLS gir kun egen rad. Raden auto-opprettes
	// av trigger (0003); mangler den likevel finnes ingen rolle → avvis.
	const brukerRes = await supabase.from("bruker").select("id, rolle");
	if (brukerRes.error) {
		throw new Error(`Kunne ikke lese brukerrolle: ${brukerRes.error.message}`);
	}
	const rad = (brukerRes.data ?? [])[0] as
		| Pick<Tables<"bruker">, "id" | "rolle">
		| undefined;

	const roller = rad?.rolle ?? [];
	return {
		supabase,
		brukerId: rad?.id ?? null,
		roller,
		erProdusent: roller.includes("produsent"),
		epost: user.email ?? "",
	};
});

// ------------------------------------------------------------------
// Dashboard-read-models (kun lesing — scope-lås T14: ikke onboarding (T15),
// ikke pakk→signer (T16))
// ------------------------------------------------------------------

/** Partistatus som teller som «aktivt» på dashbordet (0001-constraint). */
const AKTIVE_PARTI_STATUSER: PartiStatus[] = ["pakket", "i_transport"];

/**
 * Ordrestatus som inngår i oppgjørs-sammendraget: penger er fanget
 * (0001-tilstandsmaskinen fra og med 'betalt'); kansellert/refundert og
 * før-betalt holdes utenfor. Delrefusjon håndteres per linje via
 * refundert_mengde (§14-R6).
 */
const OPPGJOR_ORDRE_STATUSER = new Set([
	"betalt",
	"plukket",
	"levert",
	"bekreftet",
]);

export type PortalProdusent = Pick<ProdusentRad, "id" | "navn" | "sted">;

export type PortalParti = {
	id: PartiRad["id"];
	sporingsId: PartiRad["sporings_id"];
	status: PartiRad["status"];
	kvalitetsklasse: PartiRad["kvalitetsklasse"];
	prisGrunnlag: number;
	mengdeTilgjengelig: number;
	mengdeReservert: number;
	/** Kjøpbar mengde = tilgjengelig − reservert (§4.1). */
	kjopbar: number;
	produktNavn: string;
	enhet: string;
};

export type PortalOrdreLinje = {
	id: OrdrelinjeRad["id"];
	mengde: number;
	refundertMengde: number;
	enhetspris: number;
	/** enhetspris × (mengde − refundert), eks. mva. */
	linjesum: number;
	selgerAvRekord: OrdrelinjeRad["selger_av_rekord"];
	produktNavn: string;
	enhet: string;
	sporingsId: string | null;
};

export type PortalOrdre = {
	id: OrdreRad["id"];
	status: OrdreRad["status"];
	opprettet: OrdreRad["opprettet"];
	linjer: PortalOrdreLinje[];
	/** Sum av egne linjer (eks. mva, etter refusjon) — aldri hele ordrens beløp. */
	minAndel: number;
};

export type PortalOppgjor = {
	/** Sum egne vare-linjer i betalte+ ordrer, eks. mva, etter refusjon. */
	brutto: number;
	/** Take-rate (agent) + spread (prinsipal), proporsjonalt ved refusjon (§14-R6). */
	fradrag: number;
	netto: number;
	antallLinjer: number;
	antallSalgsbilag: number;
};

export type PortalDashboard = {
	produsenter: PortalProdusent[];
	aktivePartier: PortalParti[];
	ordrer: PortalOrdre[];
	oppgjor: PortalOppgjor;
};

// Rad-fasonger for nestede selects (kastes til fra PostgREST-svaret, samme
// mønster som packages/core/web/db.ts).
type PartiMedProdukt = PartiRad & {
	produkt: Pick<ProduktRad, "id" | "navn" | "enhet" | "produsent_id">;
};
type OrdrelinjeMedKontekst = OrdrelinjeRad & {
	ordre: Pick<OrdreRad, "id" | "status" | "opprettet"> | null;
	parti:
		| (Pick<PartiRad, "id" | "sporings_id"> & {
				produkt: Pick<ProduktRad, "navn" | "enhet"> | null;
		  })
		| null;
};

/**
 * Dashboard-lesing for en verifisert produsent: aktive partier, ordrer på
 * egne varer (KUN egne linjer, §14-R3) og oppgjørs-sammendrag.
 */
export async function hentPortalDashboard(
	identitet: PortalIdentitet,
): Promise<PortalDashboard> {
	const { supabase, brukerId } = identitet;
	const tomt: PortalDashboard = {
		produsenter: [],
		aktivePartier: [],
		ordrer: [],
		oppgjor: {
			brutto: 0,
			fradrag: 0,
			netto: 0,
			antallLinjer: 0,
			antallSalgsbilag: 0,
		},
	};
	if (!identitet.erProdusent || !brukerId) return tomt;

	// Egne produsentprofiler (produsent_select_eier, 0002/0023).
	const produsentRes = await supabase
		.from("produsent")
		.select("id, navn, sted")
		.eq("bruker_id", brukerId)
		.order("navn", { ascending: true });
	if (produsentRes.error) {
		throw new Error(
			`Kunne ikke lese produsentprofil: ${produsentRes.error.message}`,
		);
	}
	const produsenter = (produsentRes.data ?? []) as PortalProdusent[];
	if (produsenter.length === 0) return tomt;
	const produsentIds = produsenter.map((p) => p.id);

	const [partiRes, linjeRes, bilagRes] = await Promise.all([
		// Egne partier: eksplisitt eierskaps-scope over parti_select_eier (0002).
		supabase
			.from("parti")
			.select("*, produkt!inner(id, navn, enhet, produsent_id)")
			.in("produkt.produsent_id", produsentIds)
			.in("status", AKTIVE_PARTI_STATUSER),
		// Egne ordrelinjer: ordrelinje_select_produsent (0002) gir KUN egne
		// linjer i miksede ordrer (§14-R3); ordre-embed via ordre_select_produsent.
		supabase
			.from("ordrelinje")
			.select(
				"*, ordre(id, status, opprettet), parti(id, sporings_id, produkt(navn, enhet))",
			)
			.in("produsent_id", produsentIds),
		// Endelige salgsbilag (er_mal=false) — salgsbilag_select_produsent (0002).
		supabase
			.from("salgsbilag")
			.select("id", { count: "exact", head: true })
			.eq("er_mal", false),
	]);
	if (partiRes.error) {
		throw new Error(`Kunne ikke lese partier: ${partiRes.error.message}`);
	}
	if (linjeRes.error) {
		throw new Error(`Kunne ikke lese ordrelinjer: ${linjeRes.error.message}`);
	}
	if (bilagRes.error) {
		throw new Error(`Kunne ikke lese salgsbilag: ${bilagRes.error.message}`);
	}

	const aktivePartier: PortalParti[] = (
		(partiRes.data ?? []) as PartiMedProdukt[]
	)
		.map((rad) => ({
			id: rad.id,
			sporingsId: rad.sporings_id,
			status: rad.status,
			kvalitetsklasse: rad.kvalitetsklasse,
			prisGrunnlag: rad.pris_grunnlag ?? 0,
			mengdeTilgjengelig: rad.mengde_tilgjengelig,
			mengdeReservert: rad.mengde_reservert,
			kjopbar: kjopbarMengde(rad),
			produktNavn: rad.produkt.navn,
			enhet: rad.produkt.enhet,
		}))
		.sort(
			(a, b) =>
				a.produktNavn.localeCompare(b.produktNavn, "nb") ||
				a.id.localeCompare(b.id),
		);

	// Grupper egne linjer per ordre + summer oppgjør.
	const ordrePerId = new Map<string, PortalOrdre>();
	const oppgjor = { ...tomt.oppgjor, antallSalgsbilag: bilagRes.count ?? 0 };
	for (const rad of (linjeRes.data ?? []) as OrdrelinjeMedKontekst[]) {
		if (!rad.ordre) continue; // defensivt: ordre skal alltid være lesbar her
		const effektivMengde = Math.max(0, rad.mengde - rad.refundert_mengde);
		const linjesum = rad.enhetspris * effektivMengde;
		const linje: PortalOrdreLinje = {
			id: rad.id,
			mengde: rad.mengde,
			refundertMengde: rad.refundert_mengde,
			enhetspris: rad.enhetspris,
			linjesum,
			selgerAvRekord: rad.selger_av_rekord,
			produktNavn: rad.parti?.produkt?.navn ?? "Ukjent vare",
			enhet: rad.parti?.produkt?.enhet ?? "",
			sporingsId: rad.parti?.sporings_id ?? null,
		};
		let ordre = ordrePerId.get(rad.ordre.id);
		if (!ordre) {
			ordre = {
				id: rad.ordre.id,
				status: rad.ordre.status,
				opprettet: rad.ordre.opprettet,
				linjer: [],
				minAndel: 0,
			};
			ordrePerId.set(ordre.id, ordre);
		}
		ordre.linjer.push(linje);
		ordre.minAndel += linjesum;

		if (
			rad.linjetype === "vare" &&
			OPPGJOR_ORDRE_STATUSER.has(rad.ordre.status)
		) {
			// Proporsjonal reversering av take-rate/spread ved delrefusjon (§14-R6).
			const andel = rad.mengde > 0 ? effektivMengde / rad.mengde : 0;
			const fradrag =
				((rad.take_rate_belop ?? 0) + (rad.spread_belop ?? 0)) * andel;
			oppgjor.brutto += linjesum;
			oppgjor.fradrag += fradrag;
			oppgjor.antallLinjer += 1;
		}
	}
	oppgjor.netto = oppgjor.brutto - oppgjor.fradrag;

	const ordrer = [...ordrePerId.values()].sort(
		(a, b) =>
			b.opprettet.localeCompare(a.opprettet) || a.id.localeCompare(b.id),
	);
	for (const ordre of ordrer) {
		ordre.linjer.sort(
			(a, b) =>
				a.produktNavn.localeCompare(b.produktNavn, "nb") ||
				a.id.localeCompare(b.id),
		);
	}

	return { produsenter, aktivePartier, ordrer, oppgjor };
}
