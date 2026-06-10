// qr.ts — deterministisk QR fra sporings_id (§4.6/§5). Ingen ekstern tjeneste i
// transaksjon: genereres server-side til en data-URI. Samme input → samme QR.

import QRCode from "qrcode";

const SITE = "https://kortreist.store";

export function sporingUrl(sporingsId: string): string {
	return `${SITE}/sporing/${sporingsId}`;
}

/** Render QR som SVG-streng (deterministisk) som peker til sporingssiden. */
export async function qrSvg(sporingsId: string): Promise<string> {
	return QRCode.toString(sporingUrl(sporingsId), {
		type: "svg",
		errorCorrectionLevel: "M",
		margin: 1,
		color: { dark: "#1E2A22", light: "#FFFFFF" },
	});
}
