import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./db.types";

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

// Typet med genererte typer (kanon §18.4-G4): db.types.ts er eneste type-kilde,
// så alle spørringer/RPC-kall får DB-form fra `supabase gen types`-output.
export const supabase: SupabaseClient<Database> = createClient<Database>(
	supabaseUrl,
	supabaseAnonKey,
	{
		auth: {
			storage: AsyncStorage,
			autoRefreshToken: true,
			persistSession: true,
			detectSessionInUrl: false,
		},
	},
);
