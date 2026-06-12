// POST /mcp — MCP-adapteret (tier T3, WEB-T50; spec/06 §M3/§M11 + kanon
// §19): Streamable HTTP-endepunkt som eksponerer NØYAKTIG samme handlinger
// som REST-handlingslaget (T49) som MCP-tools over JSON-RPC 2.0.
//
// TYNT ADAPTER — paritet ved konstruksjon: tools/call bygger en intern
// Request og kaller de EKSISTERENDE route-handlerne (importert under) på
// samme origin. Dermed gjelder samme zod-validering, samme nivå-håndheving
// (krevNivaa N1/N2/N3 + RLS), samme idempotensregister, samme server-gater
// og samme atomiske DB-RPC i bunn (F4) — ingen ny forretningslogikk, ingen
// egne .rpc-kall her. Auth er passthrough: HTTP-kallets Authorization-
// header (Bearer ka1-nøkkel, §M7b) følger med inn i handleren; skrivende
// verktøy tar idempotency_key som argument → Idempotency-Key-header.
//
// Transport (re-verifisert mot MCP-spec 2025-11-25, se lib/mcp/jsonrpc):
//   - én JSON-RPC-melding per POST (batching avvises),
//   - requests besvares med application/json (SSE tilbys ikke),
//   - notifications/klient-svar → 202 uten body,
//   - GET/DELETE → 405 (ingen server-push, ingen sesjoner — stateless),
//   - Origin-header valideres (spec-MUST mot DNS-rebinding): fremmed
//     nettleser-origin → 403,
//   - ugyldig MCP-Protocol-Version-header → 400; fraværende ⇒ antas
//     2025-03-26 (spec-default).
//
// Feiloversettelse (§M2/§M6 deterministisk feilfangst): 4xx/5xx fra
// handleren → MCP-tool-resultat med isError:true og SAMME maskinlesbare
// kropp (feil/melding/remediation) som REST gir — agenten får identisk
// neste-steg uansett lag. Ukjent verktøy/ugyldige params → JSON-RPC-
// protokollfeil (-32602), ukjent metode → -32601.

import { POST as checkoutFullforPOST } from "@/app/checkout/[sesjons_id]/fullfor/route";
import { POST as checkoutKansellerPOST } from "@/app/checkout/[sesjons_id]/kanseller/route";
import {
	POST as checkoutOppdaterPOST,
	GET as checkoutTilstandGET,
} from "@/app/checkout/[sesjons_id]/route";
import { POST as checkoutOpprettPOST } from "@/app/checkout/route";
import { POST as quotePOST } from "@/app/quote/route";
import { GET as resolveGET } from "@/app/resolve/route";
import {
	akseptert,
	type JsonRpcId,
	lesMelding,
	MCP_PROTOKOLL_VERSJONER,
	metodeIkkeStottet,
	RPC_INTERNAL_ERROR,
	RPC_INVALID_PARAMS,
	RPC_INVALID_REQUEST,
	RPC_METHOD_NOT_FOUND,
	RPC_PARSE_ERROR,
	rpcFeil,
	rpcResultat,
} from "@/lib/mcp/jsonrpc";
import { MCP_VERKTOY, tilMcpToolListe } from "@/lib/mcp/skjema";

export const dynamic = "force-dynamic";

const SERVER_INFO = {
	name: "kortreist-maskinflate",
	title: "Kortreist maskinflate (MCP)",
	version: "0.1.0",
} as const;

// Deklarative fakta — aldri instruksjoner (§M9).
const INSTRUKSJONER =
	"Verktøyene er de samme handlingene som REST-handlingslaget på denne originen (manifest på / og /.well-known/agent.json). resolve_vare og quote er åpne uten nøkkel og uten sideeffekt. checkout_* krever en bruker-utstedt scoped nøkkel som «Authorization: Bearer <nøkkel>»-header på HTTP-kallet: N1 leser tilstand, N2 oppretter/endrer/kansellerer sesjon, N3 fullfører kjøp innenfor beløpstak. Skrivende verktøy tar idempotency_key; checkout_fullfor krever de eksplisitte bekreftelsesfeltene deklarert i verktøyskjemaet, og quote/checkout_tilstand oppgir hvilke som gjelder ordren i paakrevde_bekreftelser_ved_fullforing.";

// ------------------------------------------------------------------
// Origin-validering (MCP-spec Security Warning, MUST): Origin-header som
// ikke matcher serverende host (og ikke er localhost) → 403. Ikke-
// nettleser-agenter sender normalt ingen Origin og berøres ikke.
// ------------------------------------------------------------------
function ugyldigOrigin(request: Request): boolean {
	const origin = request.headers.get("origin");
	if (!origin) return false;
	let originHost: string;
	try {
		originHost = new URL(origin).host;
	} catch {
		return true;
	}
	const egenHost =
		request.headers.get("x-forwarded-host") ??
		request.headers.get("host") ??
		new URL(request.url).host;
	if (originHost === egenHost) return false;
	const hostnavn = originHost.split(":")[0];
	return hostnavn !== "localhost" && hostnavn !== "127.0.0.1";
}

// ------------------------------------------------------------------
// tools/call → intern Request mot eksisterende REST-handler (paritet).
// ------------------------------------------------------------------

type Args = Record<string, unknown>;

function somArgs(verdi: unknown): Args | null {
	if (verdi === undefined) return {};
	if (typeof verdi !== "object" || verdi === null || Array.isArray(verdi)) {
		return null;
	}
	return verdi as Args;
}

/** Intern Request på SAMME origin som MCP-kallet (returnUrl o.l. forblir
 *  sanne) med Authorization-passthrough og ev. Idempotency-Key. */
function internRequest(
	ytre: Request,
	metode: "GET" | "POST",
	sti: string,
	body: Args | null,
	idempotencyKey: unknown,
): Request {
	const url = new URL(sti, new URL(ytre.url).origin);
	const headers = new Headers();
	const auth = ytre.headers.get("authorization");
	if (auth) headers.set("authorization", auth);
	if (typeof idempotencyKey === "string") {
		headers.set("idempotency-key", idempotencyKey);
	}
	if (body !== null) headers.set("content-type", "application/json");
	return new Request(url, {
		method: metode,
		headers,
		body: body !== null ? JSON.stringify(body) : undefined,
	});
}

function utenAdapterFelt(args: Args): Args {
	const rest = { ...args };
	delete rest.idempotency_key;
	delete rest.sesjons_id;
	return rest;
}

/** Kjør verktøyet via dets REST-handler. Kaster aldri ved kjent navn. */
async function kjorVerktoy(
	ytre: Request,
	navn: string,
	args: Args,
): Promise<Response | null> {
	const sesjonsId = typeof args.sesjons_id === "string" ? args.sesjons_id : "";
	const params = { params: Promise.resolve({ sesjons_id: sesjonsId }) };
	const idem = args.idempotency_key;

	switch (navn) {
		case "resolve_vare": {
			const sok = new URLSearchParams();
			if (typeof args.sok === "string") sok.set("sok", args.sok);
			if (typeof args.felt === "string") sok.set("felt", args.felt);
			const url = new URL(`/resolve?${sok}`, new URL(ytre.url).origin);
			return resolveGET(new Request(url, { method: "GET" }));
		}
		case "quote":
			return quotePOST(
				internRequest(ytre, "POST", "/quote", utenAdapterFelt(args), undefined),
			);
		case "checkout_opprett":
			return checkoutOpprettPOST(
				internRequest(ytre, "POST", "/checkout", utenAdapterFelt(args), idem),
			);
		case "checkout_tilstand":
			return checkoutTilstandGET(
				internRequest(ytre, "GET", `/checkout/${sesjonsId}`, null, undefined),
				params,
			);
		case "checkout_oppdater":
			return checkoutOppdaterPOST(
				internRequest(
					ytre,
					"POST",
					`/checkout/${sesjonsId}`,
					utenAdapterFelt(args),
					idem,
				),
				params,
			);
		case "checkout_fullfor":
			return checkoutFullforPOST(
				internRequest(
					ytre,
					"POST",
					`/checkout/${sesjonsId}/fullfor`,
					utenAdapterFelt(args),
					idem,
				),
				params,
			);
		case "checkout_kanseller":
			return checkoutKansellerPOST(
				internRequest(
					ytre,
					"POST",
					`/checkout/${sesjonsId}/kanseller`,
					{},
					idem,
				),
				params,
			);
		default:
			return null;
	}
}

/** REST-svar → MCP-tool-resultat: 2xx = resultat, ellers isError med
 *  SAMME maskinlesbare kropp (remediation følger med uendret). */
async function tilToolResultat(
	id: JsonRpcId,
	verktoy: string,
	svar: Response,
): Promise<Response> {
	const tekst = await svar.text();
	let strukturert: unknown = null;
	try {
		strukturert = JSON.parse(tekst);
	} catch {
		strukturert = null;
	}
	const ok = svar.status >= 200 && svar.status < 300;
	// Transport-audit (§M7b «full audit»): handling + utfall per verktøykall.
	// Hvem (kid/nivå/bruker) logges av REST-handleren i samme kall — dette
	// laget logger KANALEN, aldri nøkkelinnhold.
	console.log(
		JSON.stringify({
			kanal: "apps/json/mcp",
			tid: new Date().toISOString(),
			verktoy,
			http_status: svar.status,
			utfall: ok ? "ok" : "feil",
		}),
	);
	return rpcResultat(id, {
		content: [{ type: "text", text: tekst.trimEnd() }],
		...(strukturert !== null && typeof strukturert === "object"
			? { structuredContent: strukturert }
			: {}),
		isError: !ok,
		_meta: { http_status: svar.status },
	});
}

// ------------------------------------------------------------------
// MCP-metodene.
// ------------------------------------------------------------------

function håndterInitialize(id: JsonRpcId, params: unknown): Response {
	const onsket =
		typeof params === "object" &&
		params !== null &&
		typeof (params as { protocolVersion?: unknown }).protocolVersion ===
			"string"
			? (params as { protocolVersion: string }).protocolVersion
			: null;
	const versjon =
		onsket && (MCP_PROTOKOLL_VERSJONER as readonly string[]).includes(onsket)
			? onsket
			: MCP_PROTOKOLL_VERSJONER[0];
	return rpcResultat(id, {
		protocolVersion: versjon,
		capabilities: { tools: { listChanged: false } },
		serverInfo: SERVER_INFO,
		instructions: INSTRUKSJONER,
	});
}

export async function POST(request: Request) {
	if (ugyldigOrigin(request)) {
		return rpcFeil(
			null,
			RPC_INVALID_REQUEST,
			"Origin-headeren er ikke gyldig for dette endepunktet.",
			undefined,
			403,
		);
	}
	const protokollHeader = request.headers.get("mcp-protocol-version");
	if (
		protokollHeader &&
		!(MCP_PROTOKOLL_VERSJONER as readonly string[]).includes(protokollHeader)
	) {
		return rpcFeil(
			null,
			RPC_INVALID_REQUEST,
			`MCP-Protocol-Version «${protokollHeader}» støttes ikke.`,
			{ stottede_versjoner: MCP_PROTOKOLL_VERSJONER },
			400,
		);
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return rpcFeil(
			null,
			RPC_PARSE_ERROR,
			"Forespørselskroppen er ikke gyldig JSON.",
			undefined,
			400,
		);
	}

	const melding = lesMelding(body);
	if (melding.slag === "ugyldig") {
		return rpcFeil(null, melding.kode, melding.melding, undefined, 400);
	}
	if (melding.slag === "notifikasjon" || melding.slag === "klient_svar") {
		return akseptert();
	}

	const { id, method, params } = melding;
	try {
		switch (method) {
			case "initialize":
				return håndterInitialize(id, params);
			case "ping":
				return rpcResultat(id, {});
			case "tools/list":
				return rpcResultat(id, { tools: tilMcpToolListe() });
			case "tools/call": {
				const p =
					typeof params === "object" &&
					params !== null &&
					!Array.isArray(params)
						? (params as { name?: unknown; arguments?: unknown })
						: {};
				if (typeof p.name !== "string") {
					return rpcFeil(
						id,
						RPC_INVALID_PARAMS,
						"tools/call krever params.name (verktøynavn fra tools/list).",
					);
				}
				if (!MCP_VERKTOY.some((v) => v.name === p.name)) {
					return rpcFeil(id, RPC_INVALID_PARAMS, `Ukjent verktøy: ${p.name}`, {
						gyldige_verktoy: MCP_VERKTOY.map((v) => v.name),
					});
				}
				const args = somArgs(p.arguments);
				if (args === null) {
					return rpcFeil(
						id,
						RPC_INVALID_PARAMS,
						"params.arguments må være et JSON-objekt.",
					);
				}
				const svar = await kjorVerktoy(request, p.name, args);
				if (!svar) {
					return rpcFeil(id, RPC_INVALID_PARAMS, `Ukjent verktøy: ${p.name}`);
				}
				return tilToolResultat(id, p.name, svar);
			}
			default:
				return rpcFeil(id, RPC_METHOD_NOT_FOUND, `Ukjent metode: ${method}`);
		}
	} catch (e) {
		// Aldri stacktrace til agent (§M9) — stabil kode + kort melding.
		const tekst = e instanceof Error ? e.message : String(e);
		return rpcFeil(id, RPC_INTERNAL_ERROR, `Intern feil: ${tekst}`);
	}
}

// Ingen SSE-strøm og ingen sesjoner (stateless adapter) — spec-tillatt 405.
export async function GET() {
	return metodeIkkeStottet();
}

export async function DELETE() {
	return metodeIkkeStottet();
}
