// proxy.ts — WEB-T04: sesjons-refresh per request (Next 16-konvensjon:
// `middleware` er deprecated og omdøpt til `proxy`; fila ligger i src/ på
// samme nivå som app/). Mønster fra @supabase/ssr: klienten bindes til
// request-cookies, og når auth-js refresher tokens skrives de tilbake BÅDE på
// requesten (slik at Server Components nedstrøms ser ny sesjon) og på svaret
// (Set-Cookie til nettleseren). Uten dette dør sesjonen når access-token
// utløper midt i en server-navigasjon.
//
// KUN sesjons-refresh her (scope-lås T04): ingen rute-vern/redirects — det
// hører til portal-flatene (T14). KUN anon-nøkkel (RLS håndhever tilgang).

import type { Database } from "@kortreist/core/db.types";
import { createServerClient } from "@supabase/ssr";
import { type NextRequest, NextResponse } from "next/server";
import { hentSupabaseMiljo } from "@/lib/supabase-ssr";

export async function proxy(request: NextRequest) {
	let svar = NextResponse.next({ request });

	const { url, anonNokkel } = hentSupabaseMiljo();
	const supabase = createServerClient<Database>(url, anonNokkel, {
		cookies: {
			getAll() {
				return request.cookies.getAll();
			},
			setAll(cookiesTilSkriving, headere) {
				for (const { name, value } of cookiesTilSkriving) {
					request.cookies.set(name, value);
				}
				svar = NextResponse.next({ request });
				for (const { name, value, options } of cookiesTilSkriving) {
					svar.cookies.set(name, value, options);
				}
				// Svar som setter auth-cookies skal ikke caches av CDN/proxy
				// (Cache-Control: private, no-store m.fl. fra @supabase/ssr).
				for (const [navn, verdi] of Object.entries(headere ?? {})) {
					svar.headers.set(navn, verdi);
				}
			},
		},
	});

	// Valider/refresh sesjonen FØR svaret produseres: utløpt access-token
	// byttes mot nytt via refresh-token og skrives via setAll over. getUser()
	// kontakter Auth-serveren — verifisert identitet, ikke bare cookie-innhold.
	// Uten sesjon returnerer kallet bare user=null — ingenting å gjøre da.
	await supabase.auth.getUser();

	return svar;
}

export const config = {
	matcher: [
		// Alt unntatt statiske assets og helse-ruta (T02: liveness uten auth/DB).
		"/((?!_next/static|_next/image|favicon\\.ico|api/helse|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|txt|xml|webmanifest)$).*)",
	],
};
