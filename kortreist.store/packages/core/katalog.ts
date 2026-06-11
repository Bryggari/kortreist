// katalog.ts (core-rot) — katalog-/sporings-lesninger mot SAMME Supabase-
// backend for alle tre skall (kanon §18: én base; spec/07 §P1b/§P6:
// kjerne-i-rot). Promotert fra core/web/db.ts (MOB-T01): spørringene tar nå
// klienten som parameter — web binder sin env-klient i core/web/db.ts, mobil
// bruker core/supabase.ts (AsyncStorage-adapter), json sin egen.
//
// Kun LESE-spørringer (offentlig katalog under samme RLS i alle kanaler:
// produkt_select_offentlig_katalog / parti_select_offentlig_katalog /
// produsent_katalog-viewet, migrasjon 0006/0023). Atomiske operasjoner
// (kurv/ordre/pakk→signer) går ALLTID via DB-RPC — aldri her (§18.1.4).

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./db.types";
import type {
	BeriketParti,
	Produkt,
	Produsent,
	Sporing,
	SporingHendelse,
	SporingHendelseType,
	Tables,
} from "./domene";
import {
	lokasjonTilLatLon,
	type PartiRad,
	type ProduktRad,
	type ProdusentKatalogRad,
	tilParti,
	tilProdukt,
	tilProdusent,
	tilVerifikasjon,
	type VerifikasjonsmetadataRad,
} from "./lesemodell";

export type Klient = SupabaseClient<Database>;

// ------------------------------------------------------------------
// Katalog: alle kjøpbare partier beriket med produkt + produsent.
// Samme datasett i alle kanaler: RLS viser kun pakkede partier med ledig
// mengde; produkt er offentlig; produsent leses via `produsent_katalog`-
// viewet (0023 — kun ikke-personlige felt, region levert av viewet).
// ------------------------------------------------------------------

export async function hentBerikedePartier(sb: Klient): Promise<BeriketParti[]> {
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

export async function hentBeriketParti(
	sb: Klient,
	partiId: string,
): Promise<BeriketParti | null> {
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

// ------------------------------------------------------------------
// Produsentside (WEB-T07): ÉN produsent (via katalog-viewet, 0023) beriket
// med verifikasjonsmetadata (0014) + ALLE aktive partier (RLS: anon ser kun
// pakkede med ledig mengde). Proveny-avledningene (slug, region, lat/lon,
// kort_historie) gjøres i lesemodell.ts (§18.3). Produsent utenfor viewet
// → null → notFound i kanalen.
// ------------------------------------------------------------------

export type ProdusentMedPartier = {
	produsent: Produsent;
	partier: BeriketParti[];
};

export async function hentProdusentMedPartier(
	sb: Klient,
	produsentId: string,
): Promise<ProdusentMedPartier | null> {
	const produsentRes = await sb
		.from("produsent_katalog")
		.select("*")
		.eq("id", produsentId)
		.maybeSingle();
	if (produsentRes.error) {
		throw new Error(
			`Kunne ikke laste produsent: ${produsentRes.error.message}`,
		);
	}
	if (!produsentRes.data) return null;
	const produsent = tilProdusent(produsentRes.data as ProdusentKatalogRad);
	if (!produsent) return null;

	// Verifikasjoner (0014) + produkter med pakkede partier — parallelt.
	const [verifRes, produktRes] = await Promise.all([
		sb
			.from("verifikasjonsmetadata")
			.select("*")
			.eq("eier_type", "produsent")
			.eq("eier_id", produsent.id)
			.order("ordning", { ascending: true }),
		sb
			.from("produkt")
			.select("*, parti(*)")
			.eq("produsent_id", produsent.id)
			.eq("parti.status", "pakket"),
	]);
	if (verifRes.error) {
		throw new Error(
			`Kunne ikke laste verifikasjonsmetadata: ${verifRes.error.message}`,
		);
	}
	if (produktRes.error) {
		throw new Error(`Kunne ikke laste produkter: ${produktRes.error.message}`);
	}
	produsent.verifikasjoner = (
		(verifRes.data ?? []) as VerifikasjonsmetadataRad[]
	).map(tilVerifikasjon);

	const partier: BeriketParti[] = [];
	for (const rad of produktRes.data ?? []) {
		const { parti: partiRader, ...produktRad } = rad as ProduktRad & {
			parti: PartiRad[];
		};
		const produkt = tilProdukt(produktRad as ProduktRad);
		for (const partiRad of partiRader ?? []) {
			partier.push({ parti: tilParti(partiRad), produkt, produsent });
		}
	}
	// Deterministisk rekkefølge: produktnavn (nb), deretter parti-id.
	partier.sort(
		(a, b) =>
			a.produkt.navn.localeCompare(b.produkt.navn, "nb") ||
			a.parti.id.localeCompare(b.parti.id),
	);
	return { produsent, partier };
}

// ------------------------------------------------------------------
// Sporing (WEB-T08, kanon §5/§4.6): offentlig chain-of-custody for én
// sporings_id. KUN LESING — poster skrives av app/portal (pakk_signer 0004/
// 0011, sjafor_bekreft_levering 0008), aldri her.
//
// To offentlige veier inn (samme i alle kanaler, §18-paritet):
//   1. parti via sporings_id (katalog-RLS 0006: kun pakket m/ ledig mengde)
//      → beriket opphav (produkt + produsent + verifikasjoner).
//   2. sporingspost via qr_ref == sporings_id (offentlig SELECT, 0008 Del A)
//      → parti_id selv når partiet er ute av katalogen (solgt/levert) —
//      QR på emballasjen skal løse HIT etter kjøp (§5).
// Kjeden hentes deretter per parti_id, tid_server-sortert (autoritativ,
// §14-R5); sekvens er sekundærnøkkel ved lik tid.
//
// Persondata (DATAKART §1.13 / 0025): aktor_id/signatur/tid_enhet leses
// ALDRI her. `aktor` i read-modellen er en rolle-avledning av hendelsestypen
// — aldri en personidentitet.
// ------------------------------------------------------------------

export type SporingOppslag = {
	sporing: Sporing;
	/** null når partiet er utenfor katalog-RLS (f.eks. utsolgt/levert). */
	beriket: BeriketParti | null;
};

type SporingspostRadOffentlig = Pick<
	Tables<"sporingspost">,
	"parti_id" | "sekvens" | "hendelse" | "tid_server" | "sted"
>;

/** §18-paritet på tvers av kanaler: rolle, aldri person. */
export function aktorRolle(
	hendelse: SporingHendelseType,
	produsentNavn: string | null,
): string {
	if (hendelse === "pakket") return produsentNavn ?? "Produsent";
	if (hendelse === "i_bil" || hendelse === "levert") return "Sjåfør";
	return "Mottaker";
}

function tilSporingHendelse(
	rad: SporingspostRadOffentlig,
	produsentNavn: string | null,
): SporingHendelse {
	const punkt = lokasjonTilLatLon(rad.sted);
	return {
		sekvens: rad.sekvens,
		hendelse: rad.hendelse as SporingHendelseType & string,
		tid_server: rad.tid_server,
		// §18.3-avledning: lesbart sted fra geografipunktet når posten har et;
		// utelates ellers (ærlig fallback — aldri gjettet posisjon).
		sted: punkt
			? `${punkt.lat.toFixed(3)}, ${punkt.lon.toFixed(3)}`
			: undefined,
		aktor: aktorRolle(rad.hendelse as SporingHendelseType, produsentNavn),
	};
}

export async function hentSporing(
	sb: Klient,
	sporingsId: string,
): Promise<SporingOppslag | null> {
	// Vei 1 + 2 parallelt: parti (katalog-RLS) og qr_ref-post (offentlig).
	const [partiRes, qrRes] = await Promise.all([
		sb.from("parti").select("id").eq("sporings_id", sporingsId).maybeSingle(),
		sb
			.from("sporingspost")
			.select("parti_id")
			.eq("qr_ref", sporingsId)
			.limit(1)
			.maybeSingle(),
	]);
	if (partiRes.error) {
		throw new Error(`Kunne ikke laste parti: ${partiRes.error.message}`);
	}
	if (qrRes.error) {
		throw new Error(`Kunne ikke laste sporingspost: ${qrRes.error.message}`);
	}
	const partiId = partiRes.data?.id ?? qrRes.data?.parti_id ?? null;
	if (!partiId) return null; // ukjent sporings_id → 404 i kanalen

	// Kjeden (tid_server autoritativ) + beriket opphav når katalog-RLS tillater.
	const [posterRes, beriket] = await Promise.all([
		sb
			.from("sporingspost")
			.select("parti_id, sekvens, hendelse, tid_server, sted")
			.eq("parti_id", partiId)
			.order("tid_server", { ascending: true })
			.order("sekvens", { ascending: true }),
		partiRes.data ? hentBeriketParti(sb, partiId) : Promise.resolve(null),
	]);
	if (posterRes.error) {
		throw new Error(`Kunne ikke laste kjeden: ${posterRes.error.message}`);
	}
	const rader = (posterRes.data ?? []) as SporingspostRadOffentlig[];
	if (rader.length === 0 && !beriket) return null;

	const produsentNavn = beriket?.produsent.navn ?? null;
	const poster = rader.map((rad) => tilSporingHendelse(rad, produsentNavn));

	// Kjolekjede ubrutt: kjeden er dokumentert uten hull — sammenhengende
	// sekvens fra 1 (append-only, §14-R8). co2/svinn har ingen DB-kilde i
	// MVP → 0 (UI og JSON-LD utelater 0 — aldri estimerte tall).
	const sekvenser = poster.map((p) => Number(p.sekvens)).sort((a, b) => a - b);
	const kjolekjedeUbrutt =
		sekvenser.length > 0 && sekvenser.every((s, i) => s === i + 1);

	return {
		sporing: {
			sporings_id: sporingsId,
			parti_id: partiId,
			poster,
			kjolekjede_ubrutt: kjolekjedeUbrutt,
			co2_spart_kg: 0,
			svinn_reddet_kg: 0,
		},
		beriket,
	};
}
