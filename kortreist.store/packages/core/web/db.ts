// db.ts (web-flate) — WEB-T00: server-side lesninger mot SAMME Supabase-backend
// som appen (kanon §18: én base, to kanaler). Erstatter mock-katalogen i
// ./data.ts som datakilde for /butikk; resterende sider porteres i W1
// (WEB-T05..T08), hvor mocken pensjoneres helt (byggespec §10).
//
// Kun LESE-adaptere (offentlig katalog under samme RLS som appen:
// produkt_select_offentlig_katalog / parti_select_offentlig_katalog /
// produsent_select_offentlig_navn, migrasjon 0006). Atomiske operasjoner
// (kurv/ordre/pakk→signer) går ALLTID via DB-RPC — aldri her (§18.1.4).
//
// Read-model-avledninger (§18.3): slug, region, kort_historie, lat/lon
// avledes her i core — DB lagrer dem ikke. Region kommer fra
// nedslagsfelt-tabellen når feltet er knyttet (WEB-T25); til da tom streng.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../db.types";
import {
	type BeriketParti,
	type Enhet,
	juridiskStatus,
	type Kategori,
	type Kvalitetsklasse,
	type Parti,
	type PartiStatus,
	type Produkt,
	type Produsent,
	type SelgerAvRekord,
	type Tables,
	type Verifikasjon,
	type VerifikasjonStatus,
} from "../domene";

// ------------------------------------------------------------------
// Server-klient (anon) — lazy init slik at `next build` ikke krever env
// (jf. R-W1: anon-nøkkel er publiserbar; service-role brukes ALDRI her).
// ------------------------------------------------------------------

let klient: SupabaseClient<Database> | null = null;

export function lagWebServerKlient(): SupabaseClient<Database> {
	if (klient) return klient;
	const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
	const anonKey =
		process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
	if (!url || !anonKey) {
		throw new Error(
			"Mangler NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY. " +
				"Sett verdiene i apps/web/.env.local (lokal stack: supabase status).",
		);
	}
	klient = createClient<Database>(url, anonKey, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
	return klient;
}

// ------------------------------------------------------------------
// Rad → read-model (visningsgarantier med ærlige fallbacks)
// ------------------------------------------------------------------

type ProduktRad = Tables<"produkt">;
type PartiRad = Tables<"parti">;
type VerifikasjonsmetadataRad = Tables<"verifikasjonsmetadata">;
// 0023 (WEB-T34): produsent-basistabellen er lukket for katalogen (persondata,
// GDPR art. 5/25). Offentlig lesing skjer via viewet `produsent_katalog` —
// kun ikke-personlige felt (navn, sted, region, historie, foto, grov geo).
type ProdusentKatalogRad =
	Database["public"]["Views"]["produsent_katalog"]["Row"];

/** Deterministisk slug av produsentnavn (§18.3-avledning, stabil SEO-URL). */
function slugifyNavn(navn: string): string {
	return navn
		.toLowerCase()
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.replace(/æ/g, "ae")
		.replace(/ø/g, "o")
		.replace(/å/g, "a")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

function kortHistorie(historie: string): string {
	if (historie.length <= 140) return historie;
	const kutt = historie.slice(0, 140);
	const sistePunktum = kutt.lastIndexOf(". ");
	return sistePunktum > 60
		? kutt.slice(0, sistePunktum + 1)
		: `${kutt.trim()}…`;
}

/**
 * Katalog-view-rad → Produsent-read-model. Persondata-feltene (orgnr,
 * kontaktperson, matrikkel, reko_ring, mattilsynet_registrert) finnes IKKE i
 * viewet (0023) og settes derfor ikke — read-modellen har dem som optional.
 * Returnerer null hvis raden mangler id/navn (view-typer er nullable).
 */
function tilProdusent(r: ProdusentKatalogRad): Produsent | null {
	if (!r.id || !r.navn) return null;
	const historie = r.historie ?? "";
	return {
		id: r.id,
		navn: r.navn,
		grunnlagt: r.grunnlagt,
		sted: r.sted ?? "",
		bilde_url: r.bilde_url ?? "",
		historie,
		slug: slugifyNavn(r.navn),
		// §18.3-avledning: region leveres av viewet (join mot nedslagsfelt i
		// 0023). Tom streng = ikke felt-plassert ennå (ærlig fallback); selve
		// felt-LOGIKKEN (byTilFelt) er T25.
		region: r.region ?? "",
		// Lat/lon avledes av grovkornet lokasjon_geo (0023) når geo er satt;
		// 0 = ukjent.
		lat: 0,
		lon: 0,
		kort_historie: kortHistorie(historie),
		verifikasjoner: [],
	};
}

function tilProdukt(r: ProduktRad): Produkt {
	return {
		id: r.id,
		produsent_id: r.produsent_id,
		navn: r.navn,
		allergener: r.allergener,
		kategori: r.kategori as Kategori & ProduktRad["kategori"],
		enhet: r.enhet as Enhet & ProduktRad["enhet"],
		beskrivelse: r.beskrivelse ?? "",
		opphavshistorie: r.opphavshistorie ?? r.opprinnelse ?? "",
		bilde_url: r.bilde_url ?? "",
		produksjonsmetode: r.produksjonsmetode,
		...juridiskStatus(r),
	};
}

function tilParti(r: PartiRad): Parti {
	return {
		id: r.id,
		produkt_id: r.produkt_id,
		mengde_tilgjengelig: r.mengde_tilgjengelig,
		mengde_reservert: r.mengde_reservert,
		sporings_id: r.sporings_id,
		proveny_andel: r.proveny_andel,
		kvalitetsklasse: r.kvalitetsklasse as Kvalitetsklasse &
			PartiRad["kvalitetsklasse"],
		selger_av_rekord: r.selger_av_rekord as SelgerAvRekord &
			PartiRad["selger_av_rekord"],
		status: r.status as PartiStatus & PartiRad["status"],
		hoste_pakkedato: r.hoste_pakkedato ?? "",
		holdbarhet: r.holdbarhet ?? "",
		pris_grunnlag: r.pris_grunnlag ?? 0,
		hentested: r.hentested ?? "",
		ordinaer_pris: r.ordinaer_pris,
		hentested_lat: 0,
		hentested_lon: 0,
	};
}

// ------------------------------------------------------------------
// Katalog: alle kjøpbare partier beriket med produkt + produsent.
// Samme datasett som appens katalog (apps/mobil/app/katalog): RLS viser
// kun pakkede partier med ledig mengde; produkt er offentlig; produsent
// leses via `produsent_katalog`-viewet (0023 — kun ikke-personlige felt,
// region levert av viewet).
// ------------------------------------------------------------------

export async function hentBerikedePartier(): Promise<BeriketParti[]> {
	const sb = lagWebServerKlient();
	const [produktRes, partiRes] = await Promise.all([
		sb
			.from("produkt")
			.select("*, produsent:produsent_katalog(*)")
			.order("navn", { ascending: true }),
		sb.from("parti").select("*").eq("status", "pakket"),
	]);
	if (produktRes.error) {
		throw new Error(`Kunne ikke laste produkter: ${produktRes.error.message}`);
	}
	if (partiRes.error) {
		throw new Error(`Kunne ikke laste partier: ${partiRes.error.message}`);
	}

	const produktPerId = new Map<
		string,
		{ produkt: Produkt; produsent: Produsent }
	>();
	for (const rad of produktRes.data ?? []) {
		const { produsent: produsentRad, ...produktRad } = rad as ProduktRad & {
			produsent: ProdusentKatalogRad | null;
		};
		const produsent = produsentRad ? tilProdusent(produsentRad) : null;
		if (!produsent) continue;
		produktPerId.set(produktRad.id, {
			produkt: tilProdukt(produktRad as ProduktRad),
			produsent,
		});
	}

	const beriket: BeriketParti[] = [];
	for (const rad of partiRes.data ?? []) {
		const kobling = produktPerId.get(rad.produkt_id);
		if (!kobling) continue;
		beriket.push({
			parti: tilParti(rad),
			produkt: kobling.produkt,
			produsent: kobling.produsent,
		});
	}
	// Deterministisk rekkefølge: produktnavn (nb), deretter parti-id.
	beriket.sort(
		(a, b) =>
			a.produkt.navn.localeCompare(b.produkt.navn, "nb") ||
			a.parti.id.localeCompare(b.parti.id),
	);
	return beriket;
}

// ------------------------------------------------------------------
// Produktside: ETT parti beriket med produkt + produsent + verifikasjoner
// (WEB-T06). Verifikasjoner leses fra verifikasjonsmetadata-tabellen (0014,
// kanon §3) for BÅDE produsent og produkt (polymorf eier) — mates til
// Product/Offer JSON-LD som {ordning, ekstern_id, verifisert_dato} (§17).
// RLS gjelder: anon ser kun pakkede partier med ledig mengde (0006) og
// sertifiseringspåstander (0020 — offentlig agent-lesbar metadata, aldri
// persondata). Parti utenfor katalog-RLS → null → notFound i kanalen.
// ------------------------------------------------------------------

function tilVerifikasjon(r: VerifikasjonsmetadataRad): Verifikasjon {
	return {
		ordning: r.ordning,
		ekstern_id: r.ekstern_id,
		verifisert_dato: r.verifisert_dato,
		status: r.status as VerifikasjonStatus & VerifikasjonsmetadataRad["status"],
	};
}

export async function hentBeriketParti(
	partiId: string,
): Promise<BeriketParti | null> {
	const sb = lagWebServerKlient();
	const partiRes = await sb
		.from("parti")
		.select("*")
		.eq("id", partiId)
		.maybeSingle();
	if (partiRes.error) {
		throw new Error(`Kunne ikke laste parti: ${partiRes.error.message}`);
	}
	if (!partiRes.data) return null;
	const partiRad = partiRes.data as PartiRad;

	// Produkt + produsent (via katalog-viewet, 0023 — region følger med).
	const produktRes = await sb
		.from("produkt")
		.select("*, produsent:produsent_katalog(*)")
		.eq("id", partiRad.produkt_id)
		.maybeSingle();
	if (produktRes.error) {
		throw new Error(`Kunne ikke laste produkt: ${produktRes.error.message}`);
	}
	if (!produktRes.data) return null;
	const { produsent: produsentRad, ...produktRad } =
		produktRes.data as ProduktRad & { produsent: ProdusentKatalogRad | null };
	const produsent = produsentRad ? tilProdusent(produsentRad) : null;
	if (!produsent) return null;

	// Verifikasjoner (0014) for både produsent og produkt (polymorf eier).
	const verifRes = await sb
		.from("verifikasjonsmetadata")
		.select("*")
		.or(
			`and(eier_type.eq.produsent,eier_id.eq.${produsent.id}),` +
				`and(eier_type.eq.produkt,eier_id.eq.${produktRad.id})`,
		)
		.order("ordning", { ascending: true });
	if (verifRes.error) {
		throw new Error(
			`Kunne ikke laste verifikasjonsmetadata: ${verifRes.error.message}`,
		);
	}
	produsent.verifikasjoner = (
		(verifRes.data ?? []) as VerifikasjonsmetadataRad[]
	).map(tilVerifikasjon);

	return {
		parti: tilParti(partiRad),
		produkt: tilProdukt(produktRad as ProduktRad),
		produsent,
	};
}
