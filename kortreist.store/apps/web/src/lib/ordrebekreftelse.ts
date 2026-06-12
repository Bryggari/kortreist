// Re-eksportflate (MOB-T13, §P6 — samme mønster som lib/kjop-igjen.ts og
// lib/favoritt.ts): varig medium-motoren (WEB-T43 sendOrdrebekreftelse) bor
// i @kortreist/core og deles av web (api/vipps/retur, api/ordre/bekreftelse)
// og mobil (/ordre/[id]). Ingen forretningslogikk her — kun web-kanalens
// binding fra DB-radens kolonnenavn til core-domenetypen.
import type { AngrerettStatus } from "@kortreist/core/domene";
import type { AngrerettLinje } from "@kortreist/core/epost/ordrebekreftelse";

export * from "@kortreist/core/epost/send-ordrebekreftelse";

/**
 * WEB-T35 (angrl. § 8 (1) k): den varige bekreftelsens per-linje angrerett-
 * status LESES fra ordrelinje.angrerett_status (0030 — verdien DB-RPC-en
 * logget da kjøperen aksepterte), aldri re-utledet. Denne web-bindingen
 * navngir DB-kolonnen og mapper en ordrelinje-rad til core-typen AngrerettLinje
 * som sendOrdrebekreftelse/angrerettAvsnitt forventer. Ukjent/null verdi (eldre
 * rad) → null: ingen påstand, aldri en gjettet status.
 */
export function angrerettLinjeFraOrdrelinje(rad: {
	id: string;
	produkt_navn: string;
	angrerett_status: string | null;
}): AngrerettLinje {
	const status: AngrerettStatus | null =
		rad.angrerett_status === "unntatt_ferskvare" ||
		rad.angrerett_status === "angrerett_14_dager"
			? rad.angrerett_status
			: null;
	return {
		ordrelinjeId: rad.id,
		produktNavn: rad.produkt_navn,
		angrerett: status,
	};
}
