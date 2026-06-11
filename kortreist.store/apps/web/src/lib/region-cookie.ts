// region-cookie.ts — WEB-T26: region-tilstand for by-onboarding (funcspec
// §3.0, byggespec §10 nedslagsfelt-invariant). KUN cookie-kontrakten bor her:
// navn, verdiformat, validert parsing og lese-innganger for server og klient.
// Selve by→felt-utledningen er CORE-LOGIKK (byTilFelt, @kortreist/core/geo)
// og skjer i route-handleren /velg-sted/velg — aldri her (ingen geo-logikk i
// flaten). Cookie-lagring er kanal-spesifikk klient-storage (kanon §18.2-3).
//
// Verdiformat: URL-enkodet JSON { feltId, navn } der feltId er uuid-en til
// raden i `nedslagsfelt`-tabellen (T27 avgrenser katalogen med den) og navn
// er feltets visningsnavn til header-badgen («Din region: …»). Cookien er
// brukerstyrt input — ALT valideres med zod (Regel 16) før bruk; ugyldig
// eller manipulert verdi behandles som «ikke valgt» (ærlig fallback).
//
// Server-delen tar cookie-lageret som parameter (samme mønster som
// supabase-ssr.ts): ingen runtime-import av next/headers her, så klient-
// komponenter kan importere fila (klient-delen leser document.cookie).
// Cookien er IKKE httpOnly: den er en UI-preferanse uten hemmelighet, og
// ordren krever klient-lesbar del. Skriving skjer KUN server-side i
// route-handleren (PRG) etter validert felt-treff.
//
// JURIDISK KLASSIFISERING (WEB-T44, vurdert 2026-06-11): kr_region er en
// funksjonell preferansekapsel og er IKKE entydig «strengt nødvendig» etter
// ekomloven § 3-15 andre ledd bokstav b — unntaket gjelder bare der kapselen
// er en forutsetning for å kunne levere tjenesten, og katalogen fungerer uten
// valgt sted. Den behandles derfor som SAMTYKKEPLIKTIG (§ 3-15 første ledd):
//  - Samtykket innhentes i selve /velg-sted-flyten: skjemaet (RegionVelger)
//    informerer FØR innsending om hva som lagres (områdets navn og id),
//    formål (vise varer fra ditt nedslagsfelt), hvem som leser (kun
//    kortreist.store, ingen sporing/tredjeparter), levetid (inntil 1 år) og
//    hvordan samtykket trekkes. Brukerens aktive innsending av stedvalget er
//    den utvetydige, informerte samtykkehandlingen (GDPR-krav per § 3-15
//    første ledd andre punktum); ingenting er forhåndsavkrysset, og browsing
//    er aldri betinget av valget.
//  - Cookien settes KUN i POST /velg-sted/velg etter den handlingen, og
//    trekkes like lett som den ble gitt: «Fjern stedsvalg»-knappen på samme
//    side sletter den (maxAge 0) i samme route-handler.
//  - Ingen site-wide banner: ingen andre samtykkepliktige kapsler finnes
//    (auth-kapsler settes kun ved aktiv innlogging og er strengt nødvendige
//    for innloggingstjenesten, § 3-15 andre ledd b; handlekurv er
//    localStorage). Jf. BESLUTNINGSLISTE #5/#10 og personvern §7.
// Kildeanker (alle lest 2026-06-11):
//  - Ekomloven § 3-15 (LOV-2024-12-13-76, i kraft 2025) — hash-verifisert
//    speil NL_lov_2024-12-13-76 (canonical.md) og lovdata.no/nav/lov/
//    2024-12-13-76/kap3: «Det er ikke tillatt å lagre eller å skaffe seg
//    tilgang til opplysninger i sluttbrukers eller brukers kommunikasjons-
//    utstyr uten at den aktuelle sluttbrukeren eller brukeren er informert om
//    blant annet hvilke opplysninger som behandles, formålet med behandlingen
//    og hvem som behandler opplysningene, og uten at den aktuelle slutt-
//    brukeren eller brukeren har gitt samtykke.» Unntak b: «strengt nødvendig
//    for å levere en informasjonssamfunnstjeneste etter den aktuelle slutt-
//    brukerens eller brukerens uttrykkelige forespørsel».
//  - Datatilsynet: «Bruk av informasjonskapsler og andre sporingsteknologier»
//    (sist endret 03.04.2025): samtykke må være frivillig, spesifikt,
//    informert, utvetydig, gitt gjennom aktiv handling, dokumenterbart og
//    like lett å trekke som å gi; kun nødvendige kapsler → «verken trenger
//    eller bør» ha banner.
//  - Datatilsynet: «Nye cookie-regler fra 1. januar» (20.12.2024, endret
//    17.01.2025): unntaket i andre ledd «gjelder bare der bruk av
//    informasjonskapselen er en forutsetning for å kunne levere tjenesten».

import { z } from "zod";
import type { CookieLager } from "@/lib/supabase-ssr";

/** Cookie-navnet for valgt nedslagsfelt (kr = kortreist). */
export const REGION_COOKIE_NAVN = "kr_region";

/** Levetid: 1 år — stedsvalget skal overleve besøk (funcspec §3.0). */
export const REGION_COOKIE_MAX_ALDER_SEK = 60 * 60 * 24 * 365;

const RegionValgSkjema = z.object({
	/** uuid til raden i `nedslagsfelt` — settes kun fra DB-rad i handleren. */
	feltId: z.uuid(),
	/** Feltets visningsnavn (nedslagsfelt.navn), f.eks. «Larvik». */
	navn: z.string().trim().min(1).max(80),
});

export type RegionValg = z.infer<typeof RegionValgSkjema>;

/** Serialiser et validert valg til cookie-verdi (URL-enkodet JSON). */
export function serialiserRegionValg(valg: RegionValg): string {
	return encodeURIComponent(JSON.stringify(RegionValgSkjema.parse(valg)));
}

/**
 * Parse en rå cookie-verdi → validert valg, eller null (mangler/ugyldig/
 * manipulert — aldri kast: manglende valg er en lovlig tilstand).
 */
export function parseRegionValg(
	raVerdi: string | null | undefined,
): RegionValg | null {
	if (!raVerdi) return null;
	try {
		const resultat = RegionValgSkjema.safeParse(
			JSON.parse(decodeURIComponent(raVerdi)),
		);
		return resultat.success ? resultat.data : null;
	} catch {
		return null;
	}
}

/**
 * SERVER: les valget fra request-cookies. Kalleren sender inn
 * `await cookies()` (next/headers) — gjør ruten request-rendret (dynamisk),
 * som er hele poenget: SSR/katalog kan avgrense uten JS (ordre-krav c).
 */
export function lesRegionValg(lager: CookieLager): RegionValg | null {
	return parseRegionValg(lager.get(REGION_COOKIE_NAVN)?.value);
}

/**
 * KLIENT: les valget fra document.cookie (samme kontrakt som server-delen).
 * Trygg å kalle under SSR av klient-komponenter — gir null der.
 */
export function lesRegionValgFraDocument(): RegionValg | null {
	if (typeof document === "undefined") return null;
	const prefiks = `${REGION_COOKIE_NAVN}=`;
	const par = document.cookie
		.split("; ")
		.find((bit) => bit.startsWith(prefiks));
	return parseRegionValg(par ? par.slice(prefiks.length) : null);
}

/**
 * Cookie-attributter for skriving (route-handler). SameSite=Lax (følger
 * vanlig navigasjon, ikke kryss-side-POST), path=/ (badge på alle sider),
 * secure når requesten er https (lokal stack kjører http).
 */
export function regionCookieAttributter(sikker: boolean): {
	path: string;
	maxAge: number;
	sameSite: "lax";
	httpOnly: boolean;
	secure: boolean;
} {
	return {
		path: "/",
		maxAge: REGION_COOKIE_MAX_ALDER_SEK,
		sameSite: "lax",
		httpOnly: false,
		secure: sikker,
	};
}
