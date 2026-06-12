// supabase.ts — plattformnøytral klient-factory (kanon §18.4-G2, MOB-T04).
//
// Core eksporterer en FACTORY, ikke en delt klient-instans: hver kanal
// (mobil/web/json) oppretter sin egen klient ved å injisere sin
// lagrings-adapter (AsyncStorage i apps/mobil/lib/supabase.ts,
// cookie/@supabase/ssr i web, egen i json). Ingen klient-instans krysser
// kanalgrensen (revisorrapport F10). Ingen react-native-/Expo-imports her —
// presentasjonsadaptere bor i app-skallene (spec/07 §P6).
//
// Typet med genererte typer (kanon §18.4-G4): db.types.ts er eneste
// type-kilde, så alle spørringer/RPC-kall får DB-form fra
// `supabase gen types`-output.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./db.types";

export type KortreistKlient = SupabaseClient<Database>;

/**
 * Lagringsflate for auth-sesjonen — samme form som AsyncStorage og
 * supabase-js sin SupportedStorage. Plattformen eier implementasjonen.
 */
export interface AuthLagring {
	getItem(key: string): Promise<string | null> | string | null;
	setItem(key: string, value: string): Promise<void> | void;
	removeItem(key: string): Promise<void> | void;
}

/** Adapter som kanalen injiserer i factoryen (G2). */
export interface KlientAdapter {
	/** Supabase API-URL (lokal stack eller hosted) — fra kanalens env. */
	url: string;
	/** Publiserbar anon-nøkkel — fra kanalens env. ALDRI service-role. */
	anonKey: string;
	/** Sesjonslagring (AsyncStorage i mobil). */
	lagring: AuthLagring;
	/** Kun web-flows trenger URL-deteksjon; native skal ha false (default). */
	detectSessionInUrl?: boolean;
}

/**
 * Opprett en kanal-egen Supabase-klient. Hvert kall gir en NY instans —
 * factory, ikke singleton; app-skallet eier instansen det oppretter.
 */
export function lagSupabaseKlient(adapter: KlientAdapter): KortreistKlient {
	return createClient<Database>(adapter.url, adapter.anonKey, {
		auth: {
			storage: adapter.lagring,
			autoRefreshToken: true,
			persistSession: true,
			detectSessionInUrl: adapter.detectSessionInUrl ?? false,
		},
	});
}

// ------------------------------------------------------------------
// Aktiv klient-binding — for core-moduler med null-arg-API (auth.ts,
// jsonld.ts). App-skallet registrerer SIN factory-opprettede instans ved
// oppstart (apps/mobil/lib/supabase.ts); core holder aldri en egen.
// ------------------------------------------------------------------

let aktivKlient: KortreistKlient | null = null;

/** Registrer kanalens klient (kalles av app-skallet). Returnerer den for kjeding. */
export function settAktivKlient(klient: KortreistKlient): KortreistKlient {
	aktivKlient = klient;
	return klient;
}

/** Hent kanalens registrerte klient. Kaster hvis skallet ikke har registrert. */
export function hentAktivKlient(): KortreistKlient {
	if (!aktivKlient) {
		throw new Error(
			"Ingen Supabase-klient registrert. App-skallet må opprette klienten " +
				"via lagSupabaseKlient(adapter) og kalle settAktivKlient(...) før " +
				"core/auth brukes (mobil: apps/mobil/lib/supabase.ts).",
		);
	}
	return aktivKlient;
}
