// vipps.ts — ÉN inngang til Vipps-adapterlaget (WEB-T12). Tidligere lå en
// frittstående MVP-mock her (Date.now()-basert orderId — ikke-deterministisk);
// den er PENSJONERT. Nå er denne fila en bro:
//
//   1. Factory `hentVippsAdapter()` + `vippsModus()`: web/mobil programmerer
//      KUN mot VippsAdapter-grensesnittet (vipps/type.ts — speiler dokumentert
//      ePayment-API). I dag registreres SimulertVippsAdapter (ekte Vipps er
//      utilgjengelig til selskapet er registrert). Bytte til ekte Vipps =
//      registrer ny adapter-implementasjon HER og sett modus til
//      "produksjon" — null endring i UI/ruter/kontrakt. UI-flagget
//      «Vipps simulert …» leser modusen herfra og forsvinner av seg selv.
//
//   2. Legacy mobil-flate (`opprettBetaling`/`bekreftBetaling`, M3-checkout):
//      samme signatur som før, men reimplementert oppå adapteret slik at det
//      finnes nøyaktig én simuleringskilde. Beløp konverteres tap-fritt til
//      heltall øre (kronerTilOre) før adapteret kalles.

import { SimulertVippsAdapter } from "./vipps/simulertAdapter";
import { kronerTilOre, type VippsAdapter } from "./vipps/type";

export * from "./vipps/type";

export type VippsModus = "simulert" | "produksjon";

// Samme prosess-globale singleton-mønster som adapterlageret: én adapter
// per Node-prosess uansett hvor mange ruter som bundler denne modulen.
const ADAPTER_NOKKEL = Symbol.for("kortreist.vipps.adapter");

/**
 * Gjeldende adaptermodus. "simulert" til selskapsregistrering er på plass og
 * en ekte ePayment-adapter registreres i factoryen under — da returneres
 * "produksjon" og simulerings-flagget i UI forsvinner uten UI-endring.
 */
export function vippsModus(): VippsModus {
	return "simulert";
}

/** Adapteret all betalingsflyt går gjennom — kun grensesnittet eksponeres. */
export function hentVippsAdapter(): VippsAdapter {
	const global = globalThis as { [ADAPTER_NOKKEL]?: VippsAdapter };
	if (!global[ADAPTER_NOKKEL]) {
		// Ekte Vipps: bytt denne konstruksjonen (og vippsModus()) når
		// selskapsregistrering + Vipps-avtale er på plass.
		global[ADAPTER_NOKKEL] = new SimulertVippsAdapter();
	}
	return global[ADAPTER_NOKKEL];
}

// ------------------------------------------------------------------
// Legacy mobil-flate (M3) — tynn bro over adapteret. Behold signaturen til
// apps/mobil/app/checkout/index.tsx; ny kode skal bruke hentVippsAdapter().
// ------------------------------------------------------------------

export type VippsResultat = {
	orderId: string;
	status: "opprettet" | "fullført" | "feilet";
	belop: number;
	test: boolean;
};

/** RN-trygg referansesuffiks (ingen crypto-avhengighet i mobil-bundelen). */
function referanseSuffiks(): string {
	return Math.random().toString(36).slice(2, 10).padEnd(8, "0");
}

/**
 * Opprett betaling (mobil-flyten). `ordreId` (kurv-id) + tilfeldig suffiks
 * danner referansen — unik per betalingsforsøk, slik ekte Vipps krever.
 * @param belop Beløp i KRONER (hele kroner i mobil-flyten) — konverteres
 *              tap-fritt til heltall øre mot adapteret.
 */
export async function opprettBetaling(
	ordreId: string,
	belop: number,
): Promise<VippsResultat> {
	const adapter = hentVippsAdapter();
	const reference = `mobil-${ordreId}-${referanseSuffiks()}`;
	try {
		await adapter.createPayment(
			{
				amount: { currency: "NOK", value: kronerTilOre(belop) },
				paymentMethod: { type: "WALLET" },
				reference,
				// Mobil bruker app-intern bekreftelse (ingen web-redirect);
				// returnUrl er påkrevd i kontrakten og peker på app-skjemaet.
				returnUrl: `kortreist://checkout/retur?reference=${reference}`,
				userFlow: "NATIVE_REDIRECT",
				paymentDescription: "Kortreist-ordre",
			},
			reference.slice(0, 50),
		);
		const betaling = await adapter.getPayment(reference);
		return {
			orderId: reference,
			status: betaling.state === "AUTHORIZED" ? "fullført" : "opprettet",
			belop,
			test: vippsModus() === "simulert",
		};
	} catch {
		return { orderId: reference, status: "feilet", belop, test: true };
	}
}

/** Bekreft (capture) hele det autoriserte beløpet — mobil-flyten. */
export async function bekreftBetaling(
	orderId: string,
): Promise<{ success: boolean }> {
	const adapter = hentVippsAdapter();
	try {
		const betaling = await adapter.getPayment(orderId);
		await adapter.capturePayment(
			orderId,
			{ modificationAmount: betaling.amount },
			`capture-${orderId}`.slice(0, 50),
		);
		return { success: true };
	} catch {
		return { success: false };
	}
}
