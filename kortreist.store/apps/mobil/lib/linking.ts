// linking.ts — handoff-transport for sømløs agent→app-overlevering
// (MOB-T11, spec/07 §P5/§P10.1 [LÅST]).
//
// Fase 1 (nå): custom scheme `kortreist://` med stiene `kurv`, `checkout`,
// `vare/<parti_id>`, `ordre/<id>` — SAMME path-navnerom som web-rutene.
// Fase 2 (ved deploy, WEB-T45): verifiserte universal links på samme stier;
// domenet er deklarert her og i app.json (applinks/intentFilters), mens de
// SIGNERTE verdiene (Apple Team ID, Android SHA-256) bor i AASA/assetlinks
// servert fra apps/web `/.well-known/` og fylles ved deploy — aldri her.
//
// Resolve-doktrinen (§P10.3 [LÅST]): lenken PEKER, basen EIER. En handoff-
// lenke bærer ALDRI tilstand — ingen token, ingen beløp, ingen sesjons-
// eksport. Den løser kun opp i en sti; appen autentiserer brukeren selv og
// leser samme kurv under RLS, og ordreutkastet rekomputeres fra kurven via
// core-rot (utkastFraCheckoutLinjer — samme funksjon agent/web bruker).
// Derfor IGNORERES query/fragment alltid, og ukjente stier løses ALDRI
// (ingen åpen redirect-flate). Handoff kan dermed aldri eskalere tilgang:
// uten brukerens egen innlogging løser lenken ingenting.
//
// expo-router ruter selve lenken (fil-treet ER path-navnerommet). Modulen
// her er transportens kanoniske deklarasjon + handoff-MÅLET: når en
// utlogget bruker treffer en handoff-skjerm, huskes stien så innloggingen
// fører tilbake til samme delte kurv — sømløst, uten å miste målet.

import "react-native-url-polyfill/auto";

/** Fase 1-transport: custom scheme (app.json `scheme`). */
export const HANDOFF_SCHEME = "kortreist";

/**
 * Fase 2-transport: universal-link-domenet, parameterisert via env
 * (deploy/WEB-T45 kan overstyre) med spec-domenet som default.
 */
export const UNIVERSAL_LINK_DOMENE =
	process.env.EXPO_PUBLIC_HANDOFF_DOMENE ?? "kortreist.store";

/** Det LÅSTE path-navnerommet (§P10.1) — delt med web-rutene. */
export const HANDOFF_ROTSTIER = ["kurv", "checkout"] as const;
export const HANDOFF_ID_STIER = ["vare", "ordre"] as const;

function stiFraSegmenter(segmenter: string[]): string | null {
	if (segmenter.length === 1) {
		const [rot] = segmenter;
		if ((HANDOFF_ROTSTIER as readonly string[]).includes(rot)) {
			return `/${rot}`;
		}
		return null;
	}
	if (segmenter.length === 2) {
		const [rot, id] = segmenter;
		if (
			(HANDOFF_ID_STIER as readonly string[]).includes(rot) &&
			/^[A-Za-z0-9-]+$/.test(id)
		) {
			return `/${rot}/${id}`;
		}
	}
	return null;
}

/**
 * Løs en innkommende handoff-URL til en router-sti i det låste navnerommet.
 * Godtar kun `kortreist://<sti>` og `https://<universal-link-domene>/<sti>`.
 * Query/fragment forkastes ubetinget (lenken bærer aldri tilstand); alt
 * utenfor navnerommet gir null — aldri et gjett, aldri en åpen redirect.
 */
export function stiFraHandoffUrl(url: string): string | null {
	// Dot-segmenter avvises FØR parsing: URL-normalisering kan ellers omskrive
	// en ukjent sti til en «gyldig» (kortreist://vare/../x) — aldri et gjett.
	if (/(^|\/)\.\.?(\/|$|\?|#)/.test(url)) return null;
	let parset: URL;
	try {
		parset = new URL(url);
	} catch {
		return null;
	}
	let segmenter: string[];
	if (parset.protocol === `${HANDOFF_SCHEME}:`) {
		// `kortreist://kurv` parses med «kurv» som host; resten i pathname.
		segmenter = [parset.host, ...parset.pathname.split("/")].filter(Boolean);
	} else if (
		parset.protocol === "https:" &&
		parset.host === UNIVERSAL_LINK_DOMENE
	) {
		segmenter = parset.pathname.split("/").filter(Boolean);
	} else {
		return null;
	}
	return stiFraSegmenter(segmenter);
}

/** true når stien ligger i det låste handoff-navnerommet. */
export function erHandoffSti(sti: string): boolean {
	return stiFraSegmenter(sti.split("/").filter(Boolean)) === sti;
}

// ------------------------------------------------------------------
// Handoff-mål: stien en utlogget bruker var på vei til. Kun stier i det
// låste navnerommet kan lagres; målet leses ÉN gang (login-returen).
// Ingen persistens — et mål overlever ikke prosessen (ingen tilstand
// utenfor basen å «gjenoppta»; kurven ligger uansett trygt i DB).
// ------------------------------------------------------------------

let handoffMaal: string | null = null;

/** Husk handoff-målet (kun stier i navnerommet — alt annet ignoreres). */
export function settHandoffMaal(sti: string): void {
	if (erHandoffSti(sti)) handoffMaal = sti;
}

/** Login-returen: hent målet og nullstill det (leses én gang). */
export function hentOgNullstillHandoffMaal(): string | null {
	const maal = handoffMaal;
	handoffMaal = null;
	return maal;
}

/**
 * Registrér en innkommende URL fra OS-et (rot-layouten). Navigerer ALDRI
 * selv — expo-router ruter lenken (ingen dobbel-ruting); her huskes kun
 * målet slik at en ev. login-omvei lander tilbake på samme sti.
 * Returnerer den løste stien (eller null) for testbarhet.
 */
export function registrerHandoffUrl(url: string | null): string | null {
	if (!url) return null;
	const sti = stiFraHandoffUrl(url);
	if (sti) handoffMaal = sti;
	return sti;
}
