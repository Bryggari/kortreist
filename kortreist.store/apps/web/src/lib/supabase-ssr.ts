// supabase-ssr.ts — WEB-T04: cookie-basert Supabase-sesjon over SSR (kanon
// §14-R3: Supabase Auth er baseline, RLS håndhever tilgang; §18: én base —
// web er en kanal mot samme backend som appen). Én sesjon, to klientfabrikker
// fra @supabase/ssr som deler de samme sesjonscookies:
//
//   - lagSupabaseServerKlient(cookieStore): Server Components og Route
//     Handlers. Kalleren sender inn `await cookies()` (next/headers) — denne
//     fila importerer IKKE next/headers ved runtime, slik at browser-fabrikken
//     under kan brukes fra Client Components uten server-only-konflikt.
//   - lagSupabaseBrowserKlient(): Client Components. Leser/skriver de samme
//     cookies via document.cookie (håndteres av @supabase/ssr, singleton).
//
// Sesjons-refresh på server-navigasjon skjer i src/proxy.ts (Next 16:
// `middleware` er deprecated og omdøpt til `proxy`). I Server Components kan
// cookies ikke skrives under rendring (Next-regel) — setAll sluker da
// skrivingen; proxyen har allerede skrevet refreshede tokens på request/svar.
//
// KUN anon-nøkkel her (publiserbar — RLS avgjør tilgang, jf. R-W1).
// Service-role-nøkkelen skal ALDRI inn i web-koden eller klientbundlen;
// verify-WEB-T04 (b) håndhever det med grep av .next/static.

import type { Database } from "@kortreist/core/db.types";
import { createBrowserClient, createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { cookies } from "next/headers";

/** Cookie-lageret fra `await cookies()` (type-import — ingen runtime-kobling). */
export type CookieLager = Awaited<ReturnType<typeof cookies>>;

/**
 * Supabase-miljø for web-kanalen. NEXT_PUBLIC_-referansene er literale slik
 * at Next inliner verdiene i klientbundlen (anon-nøkkelen er publiserbar).
 */
export function hentSupabaseMiljo(): { url: string; anonNokkel: string } {
	const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
	const anonNokkel = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
	if (!url || !anonNokkel) {
		throw new Error(
			"Mangler NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY. " +
				"Sett verdiene i apps/web/.env.local (lokal stack: supabase status).",
		);
	}
	return { url, anonNokkel };
}

/**
 * Server-klient bundet til request-cookies. Lag en NY klient per request
 * (aldri delt på tvers av requests): `lagSupabaseServerKlient(await cookies())`.
 */
export function lagSupabaseServerKlient(
	cookieStore: CookieLager,
): SupabaseClient<Database> {
	const { url, anonNokkel } = hentSupabaseMiljo();
	return createServerClient<Database>(url, anonNokkel, {
		cookies: {
			getAll() {
				return cookieStore.getAll();
			},
			setAll(cookiesTilSkriving) {
				try {
					for (const { name, value, options } of cookiesTilSkriving) {
						cookieStore.set(name, value, options);
					}
				} catch {
					// Kalt fra en Server Component (cookies er read-only under
					// rendring). Trygt å ignorere: src/proxy.ts refresher sesjonen
					// og skriver tokens før rendringen starter.
				}
			},
		},
	});
}

/**
 * Browser-klient for Client Components — samme cookie-sesjon som serveren.
 * @supabase/ssr holder den som singleton i nettleseren.
 */
export function lagSupabaseBrowserKlient(): SupabaseClient<Database> {
	const { url, anonNokkel } = hentSupabaseMiljo();
	return createBrowserClient<Database>(url, anonNokkel);
}
