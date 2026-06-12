// mcp/jsonrpc.ts — JSON-RPC 2.0-konvolutten for MCP-adapteret (WEB-T50,
// spec/06 §M3 T3/§M11: «MCP = JSON-RPC 2.0, et lag OVER REST»). KUN
// transport (kanon §18.2): parsing, svar-/feilformer og protokoll-
// konstanter. Ingen domenelogikk.
//
// Protokollrevisjoner re-verifisert mot modelcontextprotocol.io
// 2026-06-11 (prosjektnorm: re-verifiser protokoll-versjoner før bygg):
// current = 2025-11-25; Streamable HTTP-krav: én JSON-RPC-melding per
// POST (batching fjernet), notifications → 202 uten body, requests →
// application/json ELLER SSE (vi velger application/json), GET → 405
// tillatt, MCP-Protocol-Version-header uten verdi ⇒ anta 2025-03-26,
// ugyldig verdi ⇒ 400.

/** Revisjoner adapteret aksepterer ved versjonsforhandling (nyeste først). */
export const MCP_PROTOKOLL_VERSJONER = [
	"2025-11-25",
	"2025-06-18",
	"2025-03-26",
] as const;

/** Default ved fraværende MCP-Protocol-Version-header (spec-krav). */
export const MCP_PROTOKOLL_DEFAULT = "2025-03-26";

/** JSON-RPC 2.0-feilkoder (spec + MCP-bruk: -32602 også for ukjent tool). */
export const RPC_PARSE_ERROR = -32700;
export const RPC_INVALID_REQUEST = -32600;
export const RPC_METHOD_NOT_FOUND = -32601;
export const RPC_INVALID_PARAMS = -32602;
export const RPC_INTERNAL_ERROR = -32603;

export type JsonRpcId = string | number | null;

export type JsonRpcMelding = {
	jsonrpc: "2.0";
	id?: JsonRpcId;
	method?: string;
	params?: unknown;
	result?: unknown;
	error?: unknown;
};

export type ParseUtfall =
	| { slag: "request"; id: JsonRpcId; method: string; params: unknown }
	| { slag: "notifikasjon"; method: string }
	| { slag: "klient_svar" }
	| { slag: "ugyldig"; kode: number; melding: string };

/** Klassifiser ÉN innkommende JSON-RPC-melding (batching støttes ikke —
 *  fjernet fra MCP fra og med 2025-06-18). */
export function lesMelding(body: unknown): ParseUtfall {
	if (Array.isArray(body)) {
		return {
			slag: "ugyldig",
			kode: RPC_INVALID_REQUEST,
			melding:
				"JSON-RPC-batching støttes ikke (fjernet fra MCP ≥ 2025-06-18). Send én melding per HTTP POST.",
		};
	}
	if (typeof body !== "object" || body === null) {
		return {
			slag: "ugyldig",
			kode: RPC_INVALID_REQUEST,
			melding: "Meldingen er ikke et JSON-objekt.",
		};
	}
	const m = body as JsonRpcMelding;
	if (m.jsonrpc !== "2.0") {
		return {
			slag: "ugyldig",
			kode: RPC_INVALID_REQUEST,
			melding: 'Meldingen mangler "jsonrpc": "2.0".',
		};
	}
	// Klient-svar (respons på server-request): vi sender aldri server-
	// requests, men aksepterer formen med 202 (spec-krav for responses).
	if (m.method === undefined) {
		if ("result" in m || "error" in m) return { slag: "klient_svar" };
		return {
			slag: "ugyldig",
			kode: RPC_INVALID_REQUEST,
			melding: "Meldingen har verken method eller result/error.",
		};
	}
	if (typeof m.method !== "string") {
		return {
			slag: "ugyldig",
			kode: RPC_INVALID_REQUEST,
			melding: "method må være en streng.",
		};
	}
	const harId =
		"id" in m &&
		(typeof m.id === "string" || typeof m.id === "number" || m.id === null);
	if (!harId) {
		// Uten id = notifikasjon (f.eks. notifications/initialized).
		return { slag: "notifikasjon", method: m.method };
	}
	return {
		slag: "request",
		id: m.id as JsonRpcId,
		method: m.method,
		params: m.params,
	};
}

const MCP_HEADERE = {
	"Content-Type": "application/json; charset=utf-8",
	// Verktøykall er stateful/persontilknyttet — aldri cache.
	"Cache-Control": "no-store",
	"X-Content-Type-Options": "nosniff",
} as const;

/** JSON-RPC-resultat (HTTP 200 — JSON-RPC-feil er også HTTP 200). */
export function rpcResultat(id: JsonRpcId, result: unknown): Response {
	return new Response(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`, {
		status: 200,
		headers: MCP_HEADERE,
	});
}

/** JSON-RPC-protokollfeil. `data` er valgfri maskinlesbar detalj. */
export function rpcFeil(
	id: JsonRpcId,
	kode: number,
	melding: string,
	data?: unknown,
	httpStatus = 200,
): Response {
	return new Response(
		`${JSON.stringify({
			jsonrpc: "2.0",
			id,
			error: {
				code: kode,
				message: melding,
				...(data !== undefined ? { data } : {}),
			},
		})}\n`,
		{ status: httpStatus, headers: MCP_HEADERE },
	);
}

/** 202 Accepted uten body (notifikasjoner/klient-svar, spec-krav). */
export function akseptert(): Response {
	return new Response(null, { status: 202 });
}

/** 405 for verb uten støtte (GET/DELETE — vi tilbyr ikke SSE/sesjoner). */
export function metodeIkkeStottet(): Response {
	return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
