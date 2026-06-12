// klient.ts — json-kanalens Supabase-binding (WEB-T48, kanon §18.4-G2:
// app-skallet eier sin klient-instans; ingen delt instans krysser
// kanalgrensen). Samme mønster som core/web/db.ts: lazy anon-klient fra env
// (anon-nøkkelen er publiserbar — R-W1); service-role brukes ALDRI her
// (§M9). RLS er enforcement: denne kanalen tilfører ingen ny tilgang (§M7).

import type { Database } from "@kortreist/core/db.types";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let klient: SupabaseClient<Database> | null = null;

export function lagJsonKlient(): SupabaseClient<Database> {
	if (klient) return klient;
	const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
	const anonKey =
		process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
	if (!url || !anonKey) {
		throw new Error(
			"Mangler NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY. " +
				"Sett verdiene i miljøet (lokal stack: supabase status).",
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
