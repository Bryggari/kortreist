/**
 * qr.ts — Deterministisk QR fra sporings_id (plattformnøytral core).
 *
 * Spec §14-R1: QR genereres deterministisk fra `sporings_id` — ingen ekstern
 * tjeneste. Formatet er `kr-{32hex}` (uuid v4 uten bindestreker, prefikset).
 *
 * TO URL-FAMILIER (dokumentert skille — MOB-T13):
 *   1. `qrUrlFraSporingsId` — speil av DB-KONTRAKTEN for parti.qr_url
 *      (0004:179, `https://kortreist.app/sporing/<id>`, håndhevet av
 *      verify-WEB-T16). Endres ALDRI uavhengig av DB-migrasjonen.
 *   2. `sporingsideUrl` — den KANONISKE sporingsside-payloaden QR-koden på
 *      ordresiden koder i BEGGE kanaler (`https://kortreist.store/sporing/
 *      <id>`): web qrSvg (core/web/qr.ts delegerer hit) og mobil
 *      qrMatriseFraSporingsId koder bevist samme streng.
 *
 * Selve matrisen genereres av `qrcode`-pakken (allerede core-dependency,
 * brukt av core/web/qr.ts) — `create()` er ren JS uten DOM/fs, Metro-trygg
 * via pakkens browser-felt. Rendring (SVG på web, Views i RN) er kanal-
 * presentasjon over samme matrise/payload.
 */

import { create as lagQr } from "qrcode";

const SPORINGS_ID_REGEX = /^kr-[a-f0-9]{32}$/;

/** Kanonisk site for sporingssidene (web-ruta /sporing/[sporings_id]). */
export const SPORINGSSIDE_BASE = "https://kortreist.store";

/**
 * Bygg deterministisk QR-URL fra en gyldig sporings_id.
 * Kaster Error ved ugyldig input.
 */
export function qrUrlFraSporingsId(sporingsId: string): string {
	if (!SPORINGS_ID_REGEX.test(sporingsId)) {
		throw new Error(`Ugyldig sporings_id: ${sporingsId}`);
	}
	return `https://kortreist.app/sporing/${sporingsId}`;
}

/**
 * Payload som skal kodes inn i QR-koden. Identisk med URL — beholdes som
 * separat funksjon slik at vi kan endre payload-format (f.eks. signert URL)
 * uten å bryte kallere.
 */
export function qrPayloadFraSporingsId(sporingsId: string): string {
	return qrUrlFraSporingsId(sporingsId);
}

/**
 * Kanonisk sporingsside-URL — payloaden QR-koden på ordresiden koder i alle
 * kanaler (web qrSvg og mobil qrMatriseFraSporingsId bruker NØYAKTIG denne).
 * Kaster Error ved ugyldig sporings_id (samme vakt som qrUrlFraSporingsId).
 */
export function sporingsideUrl(sporingsId: string): string {
	if (!SPORINGS_ID_REGEX.test(sporingsId)) {
		throw new Error(`Ugyldig sporings_id: ${sporingsId}`);
	}
	return `${SPORINGSSIDE_BASE}/sporing/${sporingsId}`;
}

/** Modulmatrise for én QR-kode: `moduler[rad][kolonne]` = mørk modul. */
export type QrMatrise = {
	/** Antall moduler per side (kvadratisk symbol). */
	storrelse: number;
	moduler: boolean[][];
};

/**
 * Deterministisk QR-modulmatrise fra sporings_id. Payload er
 * `sporingsideUrl(sporingsId)` med feilkorreksjon M — identisk med det web
 * qrSvg koder (core/web/qr.ts), slik at app- og web-QR løses til samme
 * sporingsside. Ren funksjon: samme input → samme matrise.
 */
export function qrMatriseFraSporingsId(sporingsId: string): QrMatrise {
	const qr = lagQr(sporingsideUrl(sporingsId), {
		errorCorrectionLevel: "M",
	});
	const storrelse = qr.modules.size;
	const moduler: boolean[][] = [];
	for (let rad = 0; rad < storrelse; rad++) {
		const radModuler: boolean[] = [];
		for (let kol = 0; kol < storrelse; kol++) {
			radModuler.push(qr.modules.get(rad, kol) === 1);
		}
		moduler.push(radModuler);
	}
	return { storrelse, moduler };
}
