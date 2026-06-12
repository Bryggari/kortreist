// region.ts — MOB-T06: mobilens region-tilstand (valgt nedslagsfelt).
// Paritet med webs kr_region-kontrakt (apps/web/src/lib/region-cookie.ts):
// samme nøkkelnavn og verdiform { feltId: uuid, navn: 1..80 tegn }, der
// feltId er uuid-en til raden i `nedslagsfelt`-tabellen (0016/WEB-T31).
//
// PERSISTENS (ordrekrav: «basen (RLS) eller brukerprofil, ikke kun lokalt»):
//  - INNLOGGET: valget lagres i `bruker.samtykker` (jsonb, 0001_kjerne.sql —
//    `samtykker jsonb not null default '{}'`) under nøkkelen kr_region.
//    Bruker-tabellen har ingen dedikert felt-kolonne (db.types: auth_user_id,
//    er_seed, id, medlem_siden, opprettet, rolle, samtykker), og ny migrasjon
//    er utenfor MOB-T06-scope — samtykker-jsonb-en ER brukerprofilens hjem
//    for brukerens egne, aktivt avgitte valg. RLS: bruker_update_self/
//    bruker_select_self (0002_rls.sql) — kun egen rad, håndhevet i basen.
//    Dermed følger valget kontoen på tvers av kanaler.
//  - ANONYM (lokal fallback): AsyncStorage-nøkkelen kr_region — samme
//    klient-storage-rolle som webs cookie (kanon §18.2-3). Innlogget lesing
//    foretrekker ALLTID basen; lokalt lager er fallback/skrive-cache.
//
// by→felt-utledningen er CORE-LOGIKK (byTilFelt, @kortreist/core/geo) over
// rader LEST fra `nedslagsfelt`-tabellen (offentlig select-RLS, 0016) —
// ingen geo-logikk i flaten, ingen hardkodet feltliste (byggespec §10).
//
// Modulen er bevisst REN (ingen react-native-/AsyncStorage-import): klient
// og lager injiseres som parametre (samme mønster som core/supabase-factory,
// §18.4-G2), så verify-MOB-T06 kan kjøre NØYAKTIG samme kodevei i node.
// Verdiene er klient-lagret/DB-lagret input og valideres strengt før bruk —
// ugyldig/manipulert verdi behandles som «ikke valgt» (ærlig fallback, samme
// regel som webs parseRegionValg).

import type { Json } from "@kortreist/core/db.types";
import { byTilFelt, type Nedslagsfelt } from "@kortreist/core/geo";
import type { AuthLagring, KortreistKlient } from "@kortreist/core/supabase";

/** Nøkkelen for valgt nedslagsfelt — identisk med webs cookie-navn. */
export const REGION_NOKKEL = "kr_region";

/** Samme verdiform som webs RegionValg (region-cookie.ts). */
export type RegionValg = { feltId: string; navn: string };

/** Lagringsflate — AsyncStorage oppfyller den (samme form som AuthLagring). */
export type RegionLager = AuthLagring;

const UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Valider en ukjent verdi (fra jsonb-kolonnen eller parset JSON) → RegionValg
 * eller null. Aldri kast: manglende/ugyldig valg er en lovlig tilstand.
 */
export function tilRegionValg(verdi: unknown): RegionValg | null {
	if (typeof verdi !== "object" || verdi === null) return null;
	const { feltId, navn } = verdi as { feltId?: unknown; navn?: unknown };
	if (typeof feltId !== "string" || !UUID_RE.test(feltId)) return null;
	if (typeof navn !== "string") return null;
	const trimmet = navn.trim();
	if (trimmet.length < 1 || trimmet.length > 80) return null;
	return { feltId, navn: trimmet };
}

/** Parse rå lager-verdi (JSON-streng) → validert valg eller null. */
export function parseRegionValg(raVerdi: string | null): RegionValg | null {
	if (!raVerdi) return null;
	try {
		return tilRegionValg(JSON.parse(raVerdi));
	} catch {
		return null;
	}
}

/**
 * Innlogget brukers profilrad (id + samtykker-jsonb) — null når anonym,
 * raden mangler eller lesingen feiler (da gjelder lokal fallback).
 */
async function hentBrukerProfil(
	sb: KortreistKlient,
): Promise<{ id: string; samtykker: Record<string, Json | undefined> } | null> {
	const sesjon = await sb.auth.getSession();
	const auth = sesjon.data.session?.user;
	if (!auth) return null;
	const { data, error } = await sb
		.from("bruker")
		.select("id, samtykker")
		.eq("auth_user_id", auth.id)
		.maybeSingle();
	if (error || !data) return null;
	const ra = data.samtykker;
	const samtykker =
		typeof ra === "object" && ra !== null && !Array.isArray(ra)
			? (ra as Record<string, Json | undefined>)
			: {};
	return { id: data.id, samtykker };
}

/**
 * Les gjeldende valg: basen først (innlogget — kontoens valg er sannheten på
 * tvers av kanaler), deretter lokalt lager (anonym/fallback).
 */
export async function lesRegionValg(
	sb: KortreistKlient,
	lager: RegionLager,
): Promise<RegionValg | null> {
	const profil = await hentBrukerProfil(sb);
	if (profil) {
		const fraBasen = tilRegionValg(profil.samtykker[REGION_NOKKEL]);
		if (fraBasen) return fraBasen;
	}
	return parseRegionValg((await lager.getItem(REGION_NOKKEL)) ?? null);
}

/**
 * Lagre valget: alltid lokalt (anonym fallback + offline-cache), og i basen
 * (bruker.samtykker.kr_region, RLS bruker_update_self) når innlogget.
 * DB-skrivefeil for innlogget bruker rapporteres ærlig — valget skal følge
 * kontoen, ikke bare enheten.
 */
export async function lagreRegionValg(
	sb: KortreistKlient,
	lager: RegionLager,
	valg: RegionValg,
): Promise<{ ok: true } | { ok: false; feil: string }> {
	const gyldig = tilRegionValg(valg);
	if (!gyldig) return { ok: false, feil: "Ugyldig stedsvalg." };
	await lager.setItem(REGION_NOKKEL, JSON.stringify(gyldig));
	const profil = await hentBrukerProfil(sb);
	if (profil) {
		const { error } = await sb
			.from("bruker")
			.update({
				samtykker: { ...profil.samtykker, [REGION_NOKKEL]: gyldig } as Json,
			})
			.eq("id", profil.id);
		if (error) {
			return {
				ok: false,
				feil: `Valget ble ikke lagret på kontoen: ${error.message}`,
			};
		}
	}
	return { ok: true };
}

/**
 * Fjern valget — like lett som det ble gitt: lokalt lager tømmes og nøkkelen
 * slettes fra kontoens samtykker-jsonb (innlogget).
 */
export async function fjernRegionValg(
	sb: KortreistKlient,
	lager: RegionLager,
): Promise<{ ok: true } | { ok: false; feil: string }> {
	await lager.removeItem(REGION_NOKKEL);
	const profil = await hentBrukerProfil(sb);
	if (profil) {
		const { [REGION_NOKKEL]: _fjernet, ...rest } = profil.samtykker;
		const { error } = await sb
			.from("bruker")
			.update({ samtykker: rest as Json })
			.eq("id", profil.id);
		if (error) {
			return {
				ok: false,
				feil: `Valget ble ikke fjernet fra kontoen: ${error.message}`,
			};
		}
	}
	return { ok: true };
}

/**
 * Tilgjengelige felt fra `nedslagsfelt`-tabellen (aldri hardkodet liste).
 * Samme spørring som webs /velg-sted-handler: select * order by navn.
 */
export async function hentFelter(sb: KortreistKlient): Promise<Nedslagsfelt[]> {
	const { data, error } = await sb
		.from("nedslagsfelt")
		.select("*")
		.order("navn");
	if (error) {
		throw new Error(`Kunne ikke laste nedslagsfelt: ${error.message}`);
	}
	return (data ?? []) as Nedslagsfelt[];
}

export type VelgRegionResultat =
	| { ok: true; valg: RegionValg }
	| { ok: false; feil: "validering" | "ukjent" | "teknisk"; detalj?: string };

/**
 * HELE valg-kodeveien (samme som webs POST /velg-sted/velg): valider input,
 * les felt-rader fra basen, løs by/postnr → felt via core byTilFelt, og
 * persister kun ved validert felt-treff. Ukjent sted = ærlig feilkode uten
 * lagring (byggespec §10-invariant). Skjermen OG verify kjører denne.
 */
export async function velgRegionForBy(
	sb: KortreistKlient,
	lager: RegionLager,
	by: string,
): Promise<VelgRegionResultat> {
	const trimmet = by.trim();
	if (trimmet.length < 1 || trimmet.length > 80) {
		return { ok: false, feil: "validering" };
	}
	let felter: Nedslagsfelt[];
	try {
		felter = await hentFelter(sb);
	} catch (e) {
		return { ok: false, feil: "teknisk", detalj: String((e as Error).message) };
	}
	const felt = byTilFelt(trimmet, felter);
	if (!felt) return { ok: false, feil: "ukjent" };
	const valg: RegionValg = { feltId: felt.id, navn: felt.navn };
	const lagret = await lagreRegionValg(sb, lager, valg);
	if (!lagret.ok) return { ok: false, feil: "teknisk", detalj: lagret.feil };
	return { ok: true, valg };
}
