/**
 * qr.ts — Deterministisk QR-URL fra sporings_id.
 *
 * Spec §14-R1: QR genereres deterministisk fra `sporings_id` — ingen ekstern
 * tjeneste. Formatet er `kr-{32hex}` (uuid v4 uten bindestreker, prefikset).
 *
 * Faktisk QR-rendering (SVG/PNG) gjøres i UI med f.eks. `react-native-qrcode-svg`
 * og er ikke i scope for T05. Denne modulen eksponerer kun URL/payload-funksjon.
 */

const SPORINGS_ID_REGEX = /^kr-[a-f0-9]{32}$/;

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
