// vipps/type.ts — WEB-T12: adapter-grensesnittet mot Vipps MobilePay
// ePayment-API. Grensesnittet speiler det DOKUMENTERTE API-et felt for felt,
// slik at bytte til ekte Vipps = ny adapter-implementasjon bak samme
// interface — ingen endring i UI/flyt/kontrakt (ordre WEB-T12, §14-R6, R-W3).
//
// KILDEFORANKRING (lest 2026-06-10 — feltnavn/regler er sitert, ikke gjettet):
//   - API-spec https://developer.vippsmobilepay.com/api/epayment/
//       POST /epayment/v1/payments  (createPayment)
//       GET  /epayment/v1/payments/{reference}  (getPayment)
//       POST /epayment/v1/payments/{reference}/capture  (capturePayment)
//       Headere: Idempotency-Key (≤50 tegn), Ocp-Apim-Subscription-Key,
//       Merchant-Serial-Number. amount.value er heltall i «minor units (the
//       smallest unit of the currency)» — for NOK: ØRE. reference:
//       ^[a-zA-Z0-9-]{8,64}$, unik per salgsenhet (MSN). returnUrl ≤2500.
//       userFlow: PUSH_MESSAGE|NATIVE_REDIRECT|WEB_REDIRECT|QR.
//       paymentMethod.type: WALLET. paymentDescription 3–100 tegn.
//       metadata: maks 5 nøkkel/verdi-par (nøkkel ≤100, verdi ≤500).
//       state: CREATED|AUTHORIZED|ABORTED|EXPIRED|TERMINATED.
//   - Quick start https://developer.vippsmobilepay.com/docs/APIs/epayment-api/quick-start/
//       Verbatim eksempel: amount {currency "NOK", value 1000},
//       returnUrl "https://yourwebsite.com/redirect?reference=abcc123"
//       (egen referanse legges i returnUrl), userFlow "WEB_REDIRECT";
//       capture-body {"modificationAmount": {"currency": "NOK", "value": 1000}}.
//   - Redirect-håndtering https://developer.vippsmobilepay.com/docs/knowledge-base/redirects/
//       «Your integration must not assume that the app will redirect to the
//       exact same session» + «implement polling-based result handling from a
//       value in the redirect URL» → retur-handleren skal verifisere
//       betalingstilstanden server-side med getPayment, aldri stole på
//       redirecten alene.
//   - Capture https://developer.vippsmobilepay.com/docs/APIs/epayment-api/api-guide/operations/capture/
//       Respons inneholder aggregate {authorizedAmount, cancelledAmount,
//       capturedAmount, refundedAmount}, hver {currency, value};
//       Idempotency-Key er påkrevd også for capture.

/** Valutaene ePayment-API-et aksepterer (API-spec, amount.currency-enum). */
export type VippsValuta = "NOK" | "DKK" | "EUR" | "SEK" | "USD" | "GBP";

/**
 * Beløp slik API-et krever det: `value` er HELTALL i minor units — for NOK
 * betyr det øre (API-spec: «Amount in minor units (the smallest unit of the
 * currency)»). Aldri kroner, aldri desimaler.
 */
export type VippsBelop = {
	currency: VippsValuta;
	value: number;
};

/** reference-regelen fra API-spec: 8–64 tegn, kun a-z/A-Z/0-9/bindestrek. */
export const VIPPS_REFERANSE_REGEX = /^[a-zA-Z0-9-]{8,64}$/;

/** Idempotency-Key-headeren er ≤50 tegn (API-spec). */
export const VIPPS_IDEMPOTENCY_KEY_MAKS = 50;

/** userFlow-enum fra API-spec. Web-checkout bruker WEB_REDIRECT. */
export type VippsUserFlow =
	| "PUSH_MESSAGE"
	| "NATIVE_REDIRECT"
	| "WEB_REDIRECT"
	| "QR";

/** Betalingstilstandene fra API-spec/quick start. */
export type VippsPaymentState =
	| "CREATED"
	| "AUTHORIZED"
	| "ABORTED"
	| "EXPIRED"
	| "TERMINATED";

/** Aggregerte beløp per betaling (capture-/getPayment-respons, API-spec). */
export type VippsAggregat = {
	authorizedAmount: VippsBelop;
	cancelledAmount: VippsBelop;
	capturedAmount: VippsBelop;
	refundedAmount: VippsBelop;
};

/**
 * Request-body for POST /epayment/v1/payments — feltnavnene er identiske med
 * API-spec (se kildeforankringen i filhodet).
 */
export type VippsCreatePaymentRequest = {
	amount: VippsBelop;
	paymentMethod: { type: "WALLET" };
	/** Egen ordre-referanse: ^[a-zA-Z0-9-]{8,64}$, unik per salgsenhet. */
	reference: string;
	/** Hvor brukeren sendes etter betaling (≤2500 tegn). Dokumentert mønster:
	 *  legg egen referanse i URL-en («…/redirect?reference=…»). */
	returnUrl: string;
	userFlow: VippsUserFlow;
	/** 3–100 tegn — vises for brukeren i appen. */
	paymentDescription?: string;
	/**
	 * Maks 5 nøkkel/verdi-par (nøkkel ≤100 tegn, verdi ≤500 tegn).
	 *
	 * RUTINGPUNKT for frivillig øreavrunding (WEB-T39, §14-R6, mfl. § 11 (4)):
	 * web-kanalen legger `rund_opp: "1" | "0"` her — «1» KUN etter kjøperens
	 * aktive opt-in i kassen (aldri forhåndsvalgt; mfl. § 11 fjerde ledd,
	 * LOV-2009-01-09-2: «Før en avtale blir inngått, skal den næringsdrivende
	 * innhente forbrukerens uttrykkelige samtykke til enhver betaling utover
	 * vederlaget for hovedytelsen.»). Retur-handleren leser verdien herfra og
	 * sender den EKSPLISITT som p_avrund_oppover til DB-RPC-en
	 * ordre_betalt_hendelse_b, som fanger avrundingen i SAMME transaksjon og
	 * skriver den til EGEN kolonne `avrunding_til_stiftelse` på ordre og
	 * betaling (depot/gjeldskonto → stiftelsen, adskilt regnskap §2) — ALDRI
	 * inn i take_rate/spread (Kortreist-inntekt).
	 *
	 * TILBAKEFØRING (§14-R6 + vilkår § 10 — ingen egen refusjonsflyt her):
	 *  - Vare-refusjon per linje reverserer proporsjonal take-rate/spread;
	 *    avrundingen reverseres IKKE (den er overført stiftelsen, §14-R6).
	 *  - Valgt avrunding ved en FEIL tilbakeføres etter henvendelse (vilkår
	 *    § 10; mfl. § 11 (4) gir forbrukeren rett til tilbakeføring av
	 *    tilleggsbetaling lagt til grunn uten uttrykkelig samtykke) — utføres
	 *    som refund-modifikasjon på samme betalingsreferanse i ePayment-API-et
	 *    (speiles i aggregate.refundedAmount), manuelt i pilot.
	 */
	metadata?: Record<string, string> | null;
	customer?: { phoneNumber: string };
};

/** Respons fra createPayment: hvor brukeren skal sendes + ekko av referansen. */
export type VippsCreatePaymentResponse = {
	redirectUrl: string;
	reference: string;
};

/** Respons fra GET /epayment/v1/payments/{reference}. */
export type VippsGetPaymentResponse = {
	amount: VippsBelop;
	state: VippsPaymentState;
	reference: string;
	aggregate: VippsAggregat;
	paymentMethod: { type: "WALLET" };
	metadata?: Record<string, string> | null;
	/** Betalingsleverandørens referanse (PSP). */
	pspReference: string;
};

/** Request-body for POST /epayment/v1/payments/{reference}/capture. */
export type VippsCapturePaymentRequest = {
	modificationAmount: VippsBelop;
};

/** Capture-respons: aggregatet etter capture (dok: operations/capture/). */
export type VippsCapturePaymentResponse = {
	reference: string;
	aggregate: VippsAggregat;
	state: VippsPaymentState;
	amount: VippsBelop;
};

/**
 * Adapter-grensesnittet web-kanalen programmerer mot. Metodene speiler de tre
 * dokumenterte operasjonene 1:1 (path i docblock per metode). Ekte
 * Vipps-integrasjon = ny klasse som implementerer dette grensesnittet med
 * HTTP-kall mot api.vipps.no — null endring i UI/ruter/kontrakt.
 */
export interface VippsAdapter {
	/** POST /epayment/v1/payments — oppretter betaling. `idempotencyKey`
	 *  bærer Idempotency-Key-headeren (≤50 tegn): samme nøkkel + samme body
	 *  skal trygt kunne sendes på nytt uten dobbel betaling. */
	createPayment(
		request: VippsCreatePaymentRequest,
		idempotencyKey: string,
	): Promise<VippsCreatePaymentResponse>;

	/** GET /epayment/v1/payments/{reference} — autoritativ tilstand.
	 *  Retur-håndtering SKAL verifisere state her (dok: redirects-siden —
	 *  aldri stol på at redirecten kom fra samme sesjon). */
	getPayment(reference: string): Promise<VippsGetPaymentResponse>;

	/** POST /epayment/v1/payments/{reference}/capture — trekk (hele eller
	 *  del av) det autoriserte beløpet. Idempotency-Key påkrevd. */
	capturePayment(
		reference: string,
		request: VippsCapturePaymentRequest,
		idempotencyKey: string,
	): Promise<VippsCapturePaymentResponse>;
}

// ------------------------------------------------------------------
// Enhets-kontrakten kroner ↔ øre (ordre WEB-T12): databasen regner i KRONER
// (numeric(12,2)), Vipps-grensesnittet krever HELTALL ØRE (minor units).
// Konverteringen skal være eksplisitt og tap-fri — flyttallsdrift er feil.
// ------------------------------------------------------------------

/**
 * Kroner (numeric(12,2)-verdi fra DB) → heltall øre (minor units).
 * Kaster hvis beløpet ikke er et eksakt 2-desimalers kronebeløp — vi
 * konverterer aldri med avrundingstap i betalingslaget.
 */
export function kronerTilOre(belopKroner: number): number {
	if (!Number.isFinite(belopKroner) || belopKroner < 0) {
		throw new Error(`Ugyldig kronebeløp: ${belopKroner}`);
	}
	const ore = Math.round(belopKroner * 100);
	// numeric(12,2) representeres eksakt nok i double til at avviket fra et
	// ekte 2-desimalsbeløp er < 1e-6 øre; alt annet er en kontraktsfeil.
	if (Math.abs(belopKroner * 100 - ore) > 1e-6 || !Number.isSafeInteger(ore)) {
		throw new Error(
			`Kronebeløp ${belopKroner} er ikke et eksakt øre-beløp (tap-fri konvertering avvist)`,
		);
	}
	return ore;
}

/** Heltall øre (minor units) → kroner. Kaster på ikke-heltall. */
export function oreTilKroner(ore: number): number {
	if (!Number.isSafeInteger(ore) || ore < 0) {
		throw new Error(`Ugyldig øre-beløp: ${ore}`);
	}
	return ore / 100;
}
