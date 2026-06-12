// Mobil-skall (presentasjon, spec/07 §P6): AsyncStorage-adapteren bor HER,
// ikke i core. Klienten opprettes via core-factoryen lagSupabaseKlient
// (kanon §18.4-G2 — factory, ikke delt instans) og registreres som appens
// aktive klient slik at core/auth (null-arg-API) binder mot den.

import "react-native-url-polyfill/auto";
import {
	type KlientAdapter,
	type KortreistKlient,
	lagSupabaseKlient,
	settAktivKlient,
} from "@kortreist/core/supabase";
import AsyncStorage from "@react-native-async-storage/async-storage";

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl) {
	throw new Error(
		"Mangler EXPO_PUBLIC_SUPABASE_URL. Sett verdien i .env og start Expo på nytt.",
	);
}

if (!supabaseAnonKey) {
	throw new Error(
		"Mangler EXPO_PUBLIC_SUPABASE_ANON_KEY. Sett verdien i .env og start Expo på nytt.",
	);
}

/** Mobilens adapter: AsyncStorage som sesjonslagring (native, ingen URL-flow). */
export const asyncStorageAdapter: KlientAdapter = {
	url: supabaseUrl,
	anonKey: supabaseAnonKey,
	lagring: AsyncStorage,
	detectSessionInUrl: false,
};

/** Appens klient — opprettet via core-factory, eid av mobil-skallet. */
export const supabase: KortreistKlient = settAktivKlient(
	lagSupabaseKlient(asyncStorageAdapter),
);

export {
	type AuthLagring,
	type KlientAdapter,
	type KortreistKlient,
	lagSupabaseKlient,
} from "@kortreist/core/supabase";
