// vipps/simulertAdapter.ts — WEB-T12: SIMULERT implementasjon av
// VippsAdapter-grensesnittet (vipps/type.ts). Ekte Vipps er utilgjengelig til
// selskapet er registrert — denne klassen simulerer betalingsutførelsen bak
// NØYAKTIG samme grensesnitt som det dokumenterte ePayment-API-et, slik at
// bytte = registrere en ekte adapter i factoryen (vipps.ts), null endring i
// UI/flyt/kontrakt.
//
// HVA SOM ER SIMULERT vs DOKUMENTERT (eksplisitt klassifisering):
//   - Felter, regler og tilstander (amount i heltall øre, reference-regex,
//     Idempotency-Key, metadata-grenser, state-enum, aggregate) følger den
//     leste dokumentasjonen — se kildeforankringen i vipps/type.ts.
//   - SIMULERT: ingen HTTP-kall, ingen Vipps-landingsside. Brukerens
//     godkjenning antas å skje «på landingssiden» som hoppes over: betalingen
//     settes derfor til AUTHORIZED ved opprettelse, og redirectUrl settes til
//     forespørselens returnUrl (i ekte API peker redirectUrl til Vipps'
//     landingsside, som til slutt sender brukeren til returnUrl).
//   - SIMULERT: ekte API krever https i returnUrl; simulert adapter godtar
//     http://127.0.0.1/localhost slik at lokal stack kan kjøre flyten.
//   - Lageret er i prosess-minne (globalThis-symbol så Next-bundler/HMR ikke
//     dupliserer det per rute). Det overlever IKKE prosess-restart — derfor
//     skal retur-håndteringen alltid behandle ukjent referanse ærlig.
//
// Ingen Date.now()-baserte id-er (avløser MVP-mocken i vipps.ts): referansen
// genereres av KALLEREN, slik ekte Vipps krever («Must be unique for the
// sales unit»), og idempotency-nøkkelen gjør gjentatte kall trygge.

import {
	VIPPS_IDEMPOTENCY_KEY_MAKS,
	VIPPS_REFERANSE_REGEX,
	type VippsAdapter,
	type VippsAggregat,
	type VippsBelop,
	type VippsCapturePaymentRequest,
	type VippsCapturePaymentResponse,
	type VippsCreatePaymentRequest,
	type VippsCreatePaymentResponse,
	type VippsGetPaymentResponse,
	type VippsPaymentState,
} from "./type";

type LagretBetaling = {
	request: VippsCreatePaymentRequest;
	idempotencyKey: string;
	state: VippsPaymentState;
	aggregate: VippsAggregat;
	pspReference: string;
	captureIdempotencyKeys: Map<string, VippsCapturePaymentResponse>;
};

// Ett delt lager per Node-prosess. Next bundler route handlers hver for seg —
// et vanlig modul-scope kunne gitt to instanser av lageret (én per rute);
// globalThis-symbolet garanterer at /api/vipps/start og /api/vipps/retur ser
// samme betalinger (samme mønster som anbefales for db-klient-singletons).
const LAGER_NOKKEL = Symbol.for("kortreist.vipps.simulert.lager");

function hentLager(): Map<string, LagretBetaling> {
	const global = globalThis as { [LAGER_NOKKEL]?: Map<string, LagretBetaling> };
	if (!global[LAGER_NOKKEL]) {
		global[LAGER_NOKKEL] = new Map();
	}
	return global[LAGER_NOKKEL];
}

function nullBelop(currency: VippsBelop["currency"]): VippsBelop {
	return { currency, value: 0 };
}

function validerBelop(belop: VippsBelop, felt: string): void {
	if (!Number.isSafeInteger(belop.value) || belop.value <= 0) {
		throw new Error(
			`${felt}.value må være et positivt heltall i minor units (øre) — fikk ${belop.value}`,
		);
	}
}

function validerIdempotencyKey(nokkel: string): void {
	if (
		typeof nokkel !== "string" ||
		nokkel.length === 0 ||
		nokkel.length > VIPPS_IDEMPOTENCY_KEY_MAKS
	) {
		throw new Error(
			`Idempotency-Key må være 1–${VIPPS_IDEMPOTENCY_KEY_MAKS} tegn`,
		);
	}
}

/** Deterministisk pseudo-PSP-referanse fra betalingsreferansen (ingen klokke). */
function pspReferanseFor(reference: string): string {
	let hash = 0;
	for (let i = 0; i < reference.length; i++) {
		hash = (hash * 31 + reference.charCodeAt(i)) >>> 0;
	}
	return `sim-psp-${hash.toString(16).padStart(8, "0")}`;
}

export class SimulertVippsAdapter implements VippsAdapter {
	async createPayment(
		request: VippsCreatePaymentRequest,
		idempotencyKey: string,
	): Promise<VippsCreatePaymentResponse> {
		validerIdempotencyKey(idempotencyKey);
		if (!VIPPS_REFERANSE_REGEX.test(request.reference)) {
			throw new Error(
				"reference må matche ^[a-zA-Z0-9-]{8,64}$ (dokumentert regel)",
			);
		}
		validerBelop(request.amount, "amount");
		if (!request.returnUrl || request.returnUrl.length > 2500) {
			throw new Error("returnUrl er påkrevd og maks 2500 tegn");
		}
		if (
			request.paymentDescription !== undefined &&
			(request.paymentDescription.length < 3 ||
				request.paymentDescription.length > 100)
		) {
			throw new Error("paymentDescription må være 3–100 tegn");
		}
		if (request.metadata) {
			const par = Object.entries(request.metadata);
			if (par.length > 5) {
				throw new Error("metadata har maks 5 nøkkel/verdi-par");
			}
			for (const [nokkel, verdi] of par) {
				if (nokkel.length > 100 || String(verdi).length > 500) {
					throw new Error("metadata-nøkkel maks 100 tegn, verdi maks 500 tegn");
				}
			}
		}

		const lager = hentLager();
		const eksisterende = lager.get(request.reference);
		if (eksisterende) {
			// Dokumentert idempotensregel: samme Idempotency-Key → trygg retry
			// som returnerer samme resultat; annen nøkkel på samme referanse er
			// en konflikt (reference skal være unik per salgsenhet).
			if (eksisterende.idempotencyKey === idempotencyKey) {
				return {
					redirectUrl: eksisterende.request.returnUrl,
					reference: request.reference,
				};
			}
			throw new Error(
				`reference ${request.reference} er allerede brukt (må være unik per salgsenhet)`,
			);
		}

		lager.set(request.reference, {
			request,
			idempotencyKey,
			// SIMULERT: brukerens godkjenning på landingssiden hoppes over —
			// rett til AUTHORIZED. Ekte flyt: CREATED → (bruker godkjenner i
			// Vipps) → AUTHORIZED, observert via getPayment-polling.
			state: "AUTHORIZED",
			aggregate: {
				authorizedAmount: { ...request.amount },
				cancelledAmount: nullBelop(request.amount.currency),
				capturedAmount: nullBelop(request.amount.currency),
				refundedAmount: nullBelop(request.amount.currency),
			},
			pspReference: pspReferanseFor(request.reference),
			captureIdempotencyKeys: new Map(),
		});

		return {
			// SIMULERT: ingen landingsside å sende brukeren til — send direkte
			// til kjøpmannens returnUrl (dokumentert sluttpunkt for flyten).
			redirectUrl: request.returnUrl,
			reference: request.reference,
		};
	}

	async getPayment(reference: string): Promise<VippsGetPaymentResponse> {
		const betaling = hentLager().get(reference);
		if (!betaling) {
			throw new Error(`Ukjent betalingsreferanse: ${reference}`);
		}
		return {
			amount: { ...betaling.request.amount },
			state: betaling.state,
			reference,
			aggregate: {
				authorizedAmount: { ...betaling.aggregate.authorizedAmount },
				cancelledAmount: { ...betaling.aggregate.cancelledAmount },
				capturedAmount: { ...betaling.aggregate.capturedAmount },
				refundedAmount: { ...betaling.aggregate.refundedAmount },
			},
			paymentMethod: { type: betaling.request.paymentMethod.type },
			metadata: betaling.request.metadata ?? null,
			pspReference: betaling.pspReference,
		};
	}

	async capturePayment(
		reference: string,
		request: VippsCapturePaymentRequest,
		idempotencyKey: string,
	): Promise<VippsCapturePaymentResponse> {
		validerIdempotencyKey(idempotencyKey);
		const betaling = hentLager().get(reference);
		if (!betaling) {
			throw new Error(`Ukjent betalingsreferanse: ${reference}`);
		}
		validerBelop(request.modificationAmount, "modificationAmount");

		// Idempotent retry: samme Idempotency-Key → samme svar (dokumentert
		// krav: Idempotency-Key er påkrevd for capture).
		const tidligere = betaling.captureIdempotencyKeys.get(idempotencyKey);
		if (tidligere) {
			return tidligere;
		}

		if (betaling.state !== "AUTHORIZED") {
			throw new Error(`Kan ikke capture betaling i tilstand ${betaling.state}`);
		}
		const gjenstaaende =
			betaling.aggregate.authorizedAmount.value -
			betaling.aggregate.capturedAmount.value;
		if (request.modificationAmount.value > gjenstaaende) {
			throw new Error(
				`Capture-beløp ${request.modificationAmount.value} overstiger gjenstående autorisert ${gjenstaaende}`,
			);
		}

		betaling.aggregate.capturedAmount = {
			currency: betaling.aggregate.capturedAmount.currency,
			value:
				betaling.aggregate.capturedAmount.value +
				request.modificationAmount.value,
		};
		// State-enumen har ingen CAPTURED-verdi (dok) — capture reflekteres i
		// aggregate.capturedAmount, betalingen forblir AUTHORIZED.
		const svar: VippsCapturePaymentResponse = {
			reference,
			state: betaling.state,
			amount: { ...betaling.request.amount },
			aggregate: {
				authorizedAmount: { ...betaling.aggregate.authorizedAmount },
				cancelledAmount: { ...betaling.aggregate.cancelledAmount },
				capturedAmount: { ...betaling.aggregate.capturedAmount },
				refundedAmount: { ...betaling.aggregate.refundedAmount },
			},
		};
		betaling.captureIdempotencyKeys.set(idempotencyKey, svar);
		return svar;
	}
}
