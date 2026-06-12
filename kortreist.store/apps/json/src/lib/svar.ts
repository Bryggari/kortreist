// svar.ts — transport-hjelpere for maskinflaten (WEB-T48, spec/06 §M2/§M8).
// KUN presentasjon/transport (kanon §18.2): content-negotiation, headere og
// maskinlesbare feil. Ingen domenelogikk.

/** Representasjonene lese-rutene forhandler mellom (§M8: content-neg). */
export type Representasjon = "json" | "jsonld";

/**
 * Deterministisk content-negotiation: `application/ld+json` i Accept →
 * JSON-LD; alt annet (inkl. curl-default *​/*) → flat JSON. Ingen q-vekting
 * — eksplisitt ld+json-ønske vinner, ellers det flate gulvet (§M3: det
 * minimale settet er alltid nok).
 */
export function velgRepresentasjon(request: Request): Representasjon {
	const accept = request.headers.get("accept") ?? "";
	return accept.includes("application/ld+json") ? "jsonld" : "json";
}

const FELLES_HEADERE = {
	// Lese-flaten er offentlig og cachebar (§M9: caching som etikette).
	"Cache-Control": "public, max-age=60, stale-while-revalidate=300",
	"X-Content-Type-Options": "nosniff",
	// Representasjonen varierer med Accept (content-neg).
	Vary: "Accept",
} as const;

/** Flat JSON — pretty-printet (curl-/menneske-lesbar uten verktøy). */
export function jsonSvar(data: unknown, status = 200): Response {
	return new Response(`${JSON.stringify(data, null, 2)}\n`, {
		status,
		headers: {
			...FELLES_HEADERE,
			"Content-Type": "application/json; charset=utf-8",
		},
	});
}

/** JSON-LD-representasjonen (samme data, schema.org-form). */
export function jsonLdSvar(data: unknown, status = 200): Response {
	return new Response(`${JSON.stringify(data, null, 2)}\n`, {
		status,
		headers: {
			...FELLES_HEADERE,
			"Content-Type": "application/ld+json; charset=utf-8",
		},
	});
}

/**
 * Maskinlesbar feil (§M2: deterministisk feilfangst — aldri et opakt 4xx).
 * `feil` er en stabil kode; `melding` sier hva som skjedde; valgfrie
 * detaljfelt (f.eks. gyldige_felt) gir agenten neste steg som DATA.
 */
export function feilSvar(
	status: number,
	feil: string,
	melding: string,
	detaljer: Record<string, unknown> = {},
): Response {
	return new Response(
		`${JSON.stringify({ feil, melding, ...detaljer }, null, 2)}\n`,
		{
			status,
			headers: {
				// Feil skal ikke caches.
				"Cache-Control": "no-store",
				"X-Content-Type-Options": "nosniff",
				"Content-Type": "application/json; charset=utf-8",
			},
		},
	);
}

/**
 * Handlingslagets feil (WEB-T49, spec/06 §M6): maskinlesbar feil med
 * PÅKREVD `remediation` — hvert feilsvar sier eksplisitt hva agenten skal
 * gjøre videre, aldri et opakt 4xx. Svake modeller kommer seg etter
 * eksplisitt neste-steg.
 */
export function feilMedRemediation(
	status: number,
	feil: string,
	melding: string,
	remediation: string,
	detaljer: Record<string, unknown> = {},
): Response {
	return feilSvar(status, feil, melding, { ...detaljer, remediation });
}

/** Uventet serverfeil → 503 med stabil kode (aldri stacktrace til agent). */
export function serverFeil(e: unknown): Response {
	const melding = e instanceof Error ? e.message : String(e);
	return feilSvar(
		503,
		"midlertidig_utilgjengelig",
		`Lese-flaten fikk ikke svar fra datakilden: ${melding}. Prøv igjen.`,
	);
}
