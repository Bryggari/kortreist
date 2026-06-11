// POST /api/nyhetsbrev — WEB-T23: nyhetsbrev-påmelding med samtykkelogg.
// Input valideres med zod (etablert bibliotek på ekstern grenseflate, strict —
// uventede felt avvises); samtykke MÅ være eksplisitt avgitt (literal true /
// checkbox-verdi «ja» — aldri antatt). Lagring via SECURITY DEFINER-RPC
// nyhetsbrev_meld_pa (0026): samtykke-tidsstempel + ordrett samtykketekst
// logges, status venter_bekreftelse (dobbel opt-in — utsending av
// bekreftelses-e-post er utenfor WEB-T23-scope). RPC returnerer void: ingen
// token-lekkasje, ingen e-post-enumerering. KUN anon-nøkkel (RLS-mønster).
// Støtter JSON (NyhetsbrevSkjema-fetch) og vanlig form-post (uten JavaScript:
// PRG-redirect 303 tilbake til avsendersiden med ?nyhetsbrev=ok|feil).

import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { SAMTYKKE_TEKST } from "@/lib/nyhetsbrev";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";
import { sammeOpphav } from "../auth/opphav";

const PameldingSkjema = z.strictObject({
	epost: z.email().max(254),
	samtykke: z.literal(true),
});

/** PRG-mål for form-post uten JS: kun sti på samme opphav (åpen redirect-vern). */
function tilbakeSti(request: NextRequest): string {
	const referer = request.headers.get("referer");
	if (referer) {
		try {
			const url = new URL(referer);
			if (url.host === request.nextUrl.host) return url.pathname;
		} catch {
			// ugyldig referer → fall tilbake til forsiden
		}
	}
	return "/";
}

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: "Ugyldig opphav." }, { status: 403 });
	}

	const erJson = (request.headers.get("content-type") ?? "").includes(
		"application/json",
	);

	const formSvar = (utfall: "ok" | "feil") =>
		NextResponse.redirect(
			new URL(`${tilbakeSti(request)}?nyhetsbrev=${utfall}`, request.url),
			303,
		);

	let kandidat: { epost: string; samtykke: boolean };
	try {
		if (erJson) {
			const body: unknown = await request.json();
			const obj = (body ?? {}) as Record<string, unknown>;
			kandidat = {
				epost: String(obj.epost ?? "").trim(),
				samtykke: obj.samtykke === true,
			};
		} else {
			const skjema = await request.formData();
			kandidat = {
				epost: String(skjema.get("epost") ?? "").trim(),
				// Checkbox sender verdien KUN når den er aktivt krysset av.
				samtykke: skjema.get("samtykke") === "ja",
			};
		}
	} catch {
		return erJson
			? NextResponse.json({ feil: "Ugyldig forespørsel." }, { status: 400 })
			: formSvar("feil");
	}

	const resultat = PameldingSkjema.safeParse(kandidat);
	if (!resultat.success) {
		return erJson
			? NextResponse.json(
					{
						feil: kandidat.samtykke
							? "Oppgi en gyldig e-postadresse."
							: "Du må samtykke for å melde deg på.",
					},
					{ status: 400 },
				)
			: formSvar("feil");
	}

	const supabase = lagSupabaseServerKlient(await cookies());
	const { error } = await supabase.rpc("nyhetsbrev_meld_pa", {
		p_epost: resultat.data.epost,
		p_samtykke_tekst: SAMTYKKE_TEKST,
	});
	if (error) {
		return erJson
			? NextResponse.json(
					{ feil: "Påmeldingen feilet. Prøv igjen senere." },
					{ status: 500 },
				)
			: formSvar("feil");
	}

	// Generisk svar uansett om adressen fantes fra før (ingen enumerering).
	return erJson ? NextResponse.json({ ok: true }) : formSvar("ok");
}
