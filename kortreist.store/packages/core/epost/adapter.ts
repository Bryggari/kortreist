// epost/adapter.ts — WEB-T43: SIMULERT implementasjon av EpostAdapter
// (epost/type.ts) + factory/byttepunkt. Samme mønster som Vipps-adapteret
// (vipps/simulertAdapter.ts + vipps.ts, WEB-T12): globalThis-symboler så
// Next-bundleren ikke dupliserer lager/adapter per rute, deterministiske
// id-er (ingen Date.now()), ingen eksterne kall.
//
// HVA SOM ER SIMULERT vs PERSISTERT (eksplisitt klassifisering):
//   - SIMULERT: selve transporten. Ingen SMTP/HTTP, ingen leverandør.
//     Kvitteringen har status "simulert_lagret" — flyten persisterer
//     meldingen i epost_utboks (0029) som er BÅDE den fangede utgående
//     meldingen (verify leser den) og idempotens-vakten på tvers av
//     prosesser (unik (ordre_id, type)).
//   - Adapteret selv er DB-agnostisk (som Vipps-adapteret): utboksen er
//     systemets eget bevis (angrl. § 7) og skrives av flyten uansett
//     hvilken leverandør som transporterer — en ekte adapter skal ikke
//     eie bevislageret.
//   - EKTE LEVERANDØR (fremtidig): implementér EpostAdapter med EU/EØS-
//     databehandler (kanon §8.2 — se epost/type.ts), registrér den i
//     hentEpostAdapter() under og sett epostModus() til "produksjon".
//
// Idempotens i adapterlaget: kvitterings-kart per idempotencyKey — samme
// nøkkel returnerer samme kvittering uten «ny utsending» (samme regel som
// Idempotency-Key-kontrakten i Vipps-adapteret).

import {
	EPOST_ADRESSE_REGEX,
	EPOST_EMNE_MAKS,
	EPOST_IDEMPOTENCY_KEY_MAKS,
	EPOST_MOTTAKER_MAKS,
	type EpostAdapter,
	type EpostKvittering,
	type EpostMelding,
} from "./type";

export type EpostModus = "simulert" | "produksjon";

/**
 * Gjeldende adaptermodus. "simulert" til ekte EU/EØS-leverandør er valgt og
 * registrert i factoryen under — da returneres "produksjon".
 */
export function epostModus(): EpostModus {
	return "simulert";
}

// Ett delt kvitteringslager per Node-prosess (globalThis-symbol — samme
// begrunnelse som vipps/simulertAdapter.ts: rute-bundling/HMR skal ikke gi
// flere lagre). Lageret overlever IKKE prosess-restart — idempotens på
// tvers av prosesser håndheves av DB-constrainten i epost_utboks (0029).
const KVITTERING_NOKKEL = Symbol.for("kortreist.epost.simulert.kvitteringer");

function hentKvitteringer(): Map<string, EpostKvittering> {
	const global = globalThis as {
		[KVITTERING_NOKKEL]?: Map<string, EpostKvittering>;
	};
	if (!global[KVITTERING_NOKKEL]) {
		global[KVITTERING_NOKKEL] = new Map();
	}
	return global[KVITTERING_NOKKEL];
}

/** Deterministisk meldings-id fra idempotensnøkkelen (ingen klokke) —
 *  samme hash-form som pspReferanseFor i vipps/simulertAdapter.ts. */
function meldingsIdFor(idempotencyKey: string): string {
	let hash = 0;
	for (let i = 0; i < idempotencyKey.length; i++) {
		hash = (hash * 31 + idempotencyKey.charCodeAt(i)) >>> 0;
	}
	return `sim-epost-${hash.toString(16).padStart(8, "0")}`;
}

function validerMelding(melding: EpostMelding): void {
	if (
		typeof melding.til !== "string" ||
		melding.til.length > EPOST_MOTTAKER_MAKS ||
		!EPOST_ADRESSE_REGEX.test(melding.til)
	) {
		throw new Error("epost: ugyldig mottakeradresse");
	}
	if (
		typeof melding.emne !== "string" ||
		melding.emne.trim().length === 0 ||
		melding.emne.length > EPOST_EMNE_MAKS
	) {
		throw new Error(`epost: emne må være 1–${EPOST_EMNE_MAKS} tegn`);
	}
	// Varig medium (§ 5 f): begge formater skal være komplette — tomt
	// innhold i ett av dem er en kontraktsfeil, ikke en degradering.
	if (typeof melding.tekst !== "string" || melding.tekst.trim().length === 0) {
		throw new Error("epost: tekst-innhold mangler (varig medium-krav)");
	}
	if (typeof melding.html !== "string" || melding.html.trim().length === 0) {
		throw new Error("epost: html-innhold mangler (varig medium-krav)");
	}
}

function validerIdempotencyKey(nokkel: string): void {
	if (
		typeof nokkel !== "string" ||
		nokkel.length === 0 ||
		nokkel.length > EPOST_IDEMPOTENCY_KEY_MAKS
	) {
		throw new Error(
			`epost: idempotencyKey må være 1–${EPOST_IDEMPOTENCY_KEY_MAKS} tegn`,
		);
	}
}

export class SimulertEpostAdapter implements EpostAdapter {
	async sendEpost(
		melding: EpostMelding,
		idempotencyKey: string,
	): Promise<EpostKvittering> {
		validerIdempotencyKey(idempotencyKey);
		validerMelding(melding);

		const kvitteringer = hentKvitteringer();
		const tidligere = kvitteringer.get(idempotencyKey);
		if (tidligere) {
			// Idempotent retry: samme nøkkel → samme kvittering, ingen ny
			// «utsending» (kontrakten i epost/type.ts).
			return tidligere;
		}

		// SIMULERT: ingen transport. Flyten persisterer meldingen i
		// epost_utboks (0029) — kvitteringen merker det ærlig.
		const kvittering: EpostKvittering = {
			meldingsId: meldingsIdFor(idempotencyKey),
			status: "simulert_lagret",
		};
		kvitteringer.set(idempotencyKey, kvittering);
		return kvittering;
	}
}

// Én adapter per Node-prosess (samme singleton-mønster som vipps.ts).
const ADAPTER_NOKKEL = Symbol.for("kortreist.epost.adapter");

/** Adapteret all e-postutsending går gjennom — kun grensesnittet
 *  eksponeres. Ekte leverandør: bytt konstruksjonen her (og epostModus()). */
export function hentEpostAdapter(): EpostAdapter {
	const global = globalThis as { [ADAPTER_NOKKEL]?: EpostAdapter };
	if (!global[ADAPTER_NOKKEL]) {
		global[ADAPTER_NOKKEL] = new SimulertEpostAdapter();
	}
	return global[ADAPTER_NOKKEL];
}
