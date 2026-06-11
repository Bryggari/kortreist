// db.ts (web-flate) — WEB-T00/MOB-T01: web-bindingen over core-rot.
// Read-model-mapperne bor i ../lesemodell og spørringene i ../katalog
// (kjerne-i-rot, spec/07 §P1b/§P6) — denne fila beholder KUN det
// web-spesifikke: server-klienten fra Next-env (presentasjonsadapter) og
// null-arg-wrappere som binder den, slik at web-importflaten
// `@kortreist/core/web/db` forblir stabil (tsc + web-verify uendret).
//
// Kun LESE-adaptere (offentlig katalog under samme RLS som appen, 0006/0023).
// Atomiske operasjoner (kurv/ordre/pakk→signer) går ALLTID via DB-RPC —
// aldri her (§18.1.4).

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../db.types";
import type { BeriketParti } from "../domene";
import {
	hentBerikedePartier as hentBerikedePartierKjerne,
	hentBeriketParti as hentBeriketPartiKjerne,
	hentProdusentMedPartier as hentProdusentMedPartierKjerne,
	hentSporing as hentSporingKjerne,
	type ProdusentMedPartier,
	type SporingOppslag,
} from "../katalog";

export type { ProdusentMedPartier, SporingOppslag } from "../katalog";
export {
	lokasjonTilLatLon,
	type PartiRad,
	type ProduktRad,
	type ProdusentKatalogRad,
	tilParti,
	tilProdukt,
	tilProdusent,
} from "../lesemodell";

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
// Web-bundne wrappere — samme signaturer som før (null-arg), kjernen i
// ../katalog tar klienten som parameter (delt av alle tre skall).
// ------------------------------------------------------------------

export async function hentBerikedePartier(): Promise<BeriketParti[]> {
	return hentBerikedePartierKjerne(lagWebServerKlient());
}

export async function hentBeriketParti(
	partiId: string,
): Promise<BeriketParti | null> {
	return hentBeriketPartiKjerne(lagWebServerKlient(), partiId);
}

export async function hentProdusentMedPartier(
	produsentId: string,
): Promise<ProdusentMedPartier | null> {
	return hentProdusentMedPartierKjerne(lagWebServerKlient(), produsentId);
}

export async function hentSporing(
	sporingsId: string,
): Promise<SporingOppslag | null> {
	return hentSporingKjerne(lagWebServerKlient(), sporingsId);
}
