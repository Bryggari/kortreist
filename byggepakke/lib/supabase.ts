import "react-native-url-polyfill/auto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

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

export const supabase: SupabaseClient = createClient(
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
