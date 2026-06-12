// qr.ts — deterministisk QR fra sporings_id (§4.6/§5). Ingen ekstern tjeneste i
// transaksjon: genereres server-side til en data-URI. Samme input → samme QR.
//
// MOB-T13: payloaden er den KANONISKE sporingsside-URL-en fra core-rot
// (sporingsideUrl) — samme funksjon mobil-QR-en koder, slik at web- og
// app-QR bevist løses til samme side. Kun SVG-rendringen er web-spesifikk.

import QRCode from "qrcode";
import { sporingsideUrl } from "../qr";
import { theme } from "../theme";

export function sporingUrl(sporingsId: string): string {
	return sporingsideUrl(sporingsId);
}

/** Render QR som SVG-streng (deterministisk) som peker til sporingssiden. */
export async function qrSvg(sporingsId: string): Promise<string> {
	return QRCode.toString(sporingUrl(sporingsId), {
		type: "svg",
		errorCorrectionLevel: "M",
		margin: 1,
		// QR rendres til bilde — trenger faktiske verdier; hentes fra token-kilden.
		color: { dark: theme.color.textPrimary, light: theme.color.surface },
	});
}
