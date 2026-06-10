/**
 * lib/vipps.ts — Vipps testmodus.
 *
 * MVP: mock-implementasjon. Skift til Vipps sandbox API når test-creds er klare.
 * Faktisk Vipps eCom v2: POST /ecomm/v2/payments med MSN + Access Token.
 *
 * Returnerer en VippsResultat med deterministisk test-orderId per ordreId.
 */

export type VippsResultat = {
	orderId: string;
	status: "opprettet" | "fullført" | "feilet";
	belop: number;
	test: boolean;
};

/**
 * Opprett betaling i Vipps (test-modus / mock i MVP).
 * @param ordreId Ordre-ID fra Kortreist (brukes som idempotency-nøkkel mot Vipps).
 * @param belop Beløp i NOK (inkl. avrunding til stiftelse).
 */
export async function opprettBetaling(
	ordreId: string,
	belop: number,
): Promise<VippsResultat> {
	// MVP: mock-implementasjon. Mikro-delay for å speile nettverkskall.
	await new Promise((r) => setTimeout(r, 100));
	return {
		orderId: `vipps-test-${ordreId}-${Date.now()}`,
		status: "fullført",
		belop,
		test: true,
	};
}

/**
 * Bekreft betaling i Vipps (test-modus / mock i MVP).
 * I full integrasjon: POST /ecomm/v2/payments/{orderId}/capture.
 */
export async function bekreftBetaling(
	orderId: string,
): Promise<{ success: boolean }> {
	// MVP: alltid suksess i mock.
	void orderId;
	return { success: true };
}
