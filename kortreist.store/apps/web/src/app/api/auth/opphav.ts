// opphav.ts — felles CSRF-vern for auth-rutene (WEB-T04). Nettlesere sender
// Origin-header på kryss-opphavs-POST; matcher den ikke verten avvises kallet
// med 403. Uten Origin (samme opphav eller ikke-nettleser-klient) slipper
// kallet gjennom — sesjonscookien er uansett SameSite=Lax (default i
// @supabase/ssr) og følger ikke kryss-side-POST.

import type { NextRequest } from "next/server";

export function sammeOpphav(request: NextRequest): boolean {
	const opphav = request.headers.get("origin");
	if (!opphav) return true;
	try {
		return new URL(opphav).host === request.nextUrl.host;
	} catch {
		return false;
	}
}
