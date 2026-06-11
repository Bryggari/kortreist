// epost/type.ts — WEB-T43: leverandør-agnostisk adapter-grensesnitt for
// utgående e-post. Samme arkitektur som Vipps-adapteret (vipps/type.ts,
// WEB-T12): kanalene programmerer KUN mot grensesnittet; bytte til ekte
// leverandør = ny adapter-implementasjon bak samme interface + factory —
// ingen endring i flyt/ruter/kontrakt.
//
// RETTSLIG FORANKRING (lovtekst LEST 2026-06-11 — mnemnon-speil av
// lovdata.no/pro, LOV-2014-06-20-27, canonical hash
// sha256:0259b0ae82438014826a9795bbba907286652f7f31fb0ead090c1f51f92bf245):
//   - angrl. § 18 (1): skriftlig bekreftelse på inngått avtale «på et varig
//     medium», innen rimelig tid og senest på leveringstidspunktet.
//   - angrl. § 5 f: varig medium = innretning som lar forbrukeren lagre
//     opplysninger slik at de «i fremtiden er tilgjengelige i uendret form».
//     E-post oppfyller dette; en lenke til en nettside gjør det IKKE alene
//     (siden kan endres/fjernes) — meldingen skal være komplett i seg selv.
//   - angrl. § 7: den næringsdrivende har bevisbyrden for at § 18 er
//     oppfylt — den utgående meldingen persisteres derfor i epost_utboks
//     (migrasjon 0029) som idempotens-vakt OG bevis.
//
// EU/EØS-KRAV VED EKTE LEVERANDØRVALG (kanon §8.2 «norsk datajurisdiksjon
// (managed backend i EU/EØS)», funksjonsspec §8.2/§10 «EU/EØS-region for
// datajurisdiksjon»): en ekte implementasjon av EpostAdapter SKAL bruke en
// e-postleverandør som behandler persondata (mottakeradresse, ordreinnhold)
// i EU/EØS, med databehandleravtale (GDPR art. 28). Adapteret under er
// SIMULERT og kaller ALDRI eksterne tjenester — transporten er ærlig merket
// (adapter_status='simulert_lagret' i utboksen) til leverandør er valgt.

/** Meldingstypene utboksen kjenner (0029-CHECK). Kun ordrebekreftelse i T43. */
export const EPOST_TYPE_ORDREBEKREFTELSE = "ordrebekreftelse";

/** Maks lengder — speiler 0029-constraintene (mottaker ≤254, emne ≤200). */
export const EPOST_MOTTAKER_MAKS = 254;
export const EPOST_EMNE_MAKS = 200;

/** Idempotensnøkkel-kontrakten (samme prinsipp som Vipps Idempotency-Key):
 *  samme nøkkel SKAL trygt kunne sendes på nytt uten dobbel utsending —
 *  ekte leverandør-adapter bruker nøkkelen til leverandør-side deduplisering. */
export const EPOST_IDEMPOTENCY_KEY_MAKS = 64;

/** Enkel strukturell e-postvalidering — samme form som DB-constrainten
 *  (0029/0026: lokal-del @ domene . toppnivå, ingen whitespace). */
export const EPOST_ADRESSE_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/**
 * Én utgående melding. BÅDE tekst og HTML er påkrevd og skal hver for seg
 * være komplette (varig medium, § 5 f): en e-postklient som bare viser ren
 * tekst skal også gi forbrukeren alle opplysningene.
 */
export type EpostMelding = {
	/** Mottakeradresse (forbrukerens e-post fra autentisert sesjon). */
	til: string;
	/** Emnelinje (1–200 tegn, jf. 0029-constraint). */
	emne: string;
	/** Ren tekst-versjon — komplett og selvstendig. */
	tekst: string;
	/** HTML-versjon — semantisk markup, ingen eksterne bilder/ressurser. */
	html: string;
};

/** Status for utsendingsforsøket. "simulert_lagret" = fanget i utboksen
 *  uten ekstern transport (ærlig merking av simulert modus). */
export type EpostSendStatus = "simulert_lagret" | "sendt";

/** Kvittering fra adapteret. `meldingsId` er deterministisk avledet av
 *  idempotensnøkkelen i simulert modus (ingen klokke-id-er — samme regel
 *  som pensjoneringen av Date.now()-mocken i WEB-T12). */
export type EpostKvittering = {
	meldingsId: string;
	status: EpostSendStatus;
};

/**
 * Adapter-grensesnittet kanalene programmerer mot. Ekte leverandør (EU/EØS
 * databehandler — se filhodet) = ny klasse som implementerer dette
 * grensesnittet; registreres i factoryen i epost/adapter.ts.
 */
export interface EpostAdapter {
	/** Send (eller i simulert modus: valider + kvitter) én melding.
	 *  `idempotencyKey` (1–64 tegn): samme nøkkel → samme kvittering,
	 *  aldri dobbel utsending (leverandør-side dedup i ekte adapter). */
	sendEpost(
		melding: EpostMelding,
		idempotencyKey: string,
	): Promise<EpostKvittering>;
}
