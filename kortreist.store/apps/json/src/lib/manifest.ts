// manifest.ts — maskinflatens manifest-payload (WEB-T48 rot-manifest +
// WEB-T50 agent.json), ÉN kilde for både GET / og GET /.well-known/
// agent.json. Deklarative FAKTA + endepunkt — aldri instruksjoner (§M9).
// Tier-/nivå-deklarasjonen og controlled vocabulary kommer fra
// @kortreist/core/agent/manifest; MCP-verktøylisten fra lib/mcp/skjema
// (samme kilde som tools/list — manifestet kan aldri annonsere noe annet
// enn det serveren faktisk eksponerer).
//
// §M8/§M9-regel: MCP-pekeren bygges fra FAKTISK serverende origin
// (request-URL) — den annonserte URL-en svarer per konstruksjon, aldri
// en 404-annonse mot et udeployet domene.

import type { hentFelter } from "@kortreist/core/agent/lesing";
import {
	NIVAER,
	TIERS,
	TILGANG,
	VOKABULAR,
} from "@kortreist/core/agent/manifest";
import { MCP_PROTOKOLL_VERSJONER } from "@/lib/mcp/jsonrpc";
import { MCP_VERKTOY } from "@/lib/mcp/skjema";

const ENDEPUNKT = [
	{
		sti: "/katalog",
		metode: "GET",
		beskrivelse:
			"Hele den kjøpbare katalogen som flate, ferdigberegnede vare-poster (samme katalog som kortreist.store).",
		parametre: {
			felt: "Valgfri nedslagsfelt-id (se `felt` her) — gir ferdig utregnet avstand_km per vare.",
			kategori:
				"Valgfritt kategorifilter — gyldige verdier i vokabular.kategorier.",
			klasse:
				"Valgfritt kvalitetsklassefilter — gyldige verdier i vokabular.kvalitetsklasser_kanonisk.",
		},
		representasjoner: ["application/json", "application/ld+json"],
	},
	{
		sti: "/vare/{parti_id}",
		metode: "GET",
		beskrivelse:
			"Én vare (parti) som flat, ferdigberegnet post. parti_id er stabil og kommer fra /katalog eller feeden.",
		parametre: {
			felt: "Valgfri nedslagsfelt-id — gir ferdig utregnet avstand_km.",
		},
		representasjoner: ["application/json", "application/ld+json"],
	},
	{
		sti: "/produsent/{produsent_id}",
		metode: "GET",
		beskrivelse:
			"Én produsent med verifikasjonsmetadata og alle kjøpbare varer som flate poster.",
		parametre: {
			felt: "Valgfri nedslagsfelt-id — gir ferdig utregnet avstand_km.",
		},
		representasjoner: ["application/json", "application/ld+json"],
	},
	{
		sti: "/sporing/{sporings_id}",
		metode: "GET",
		beskrivelse:
			"Chain-of-custody for én sporings-id (QR på emballasjen løser hit) — append-only, servertid autoritativ.",
		parametre: {},
		representasjoner: ["application/json", "application/ld+json"],
	},
	{
		sti: "/feed.jsonl",
		metode: "GET",
		beskrivelse:
			"ACP-justert produktfeed: én kompakt JSON-post per linje, hele katalogen, komprimerbar (Accept-Encoding: gzip).",
		parametre: {},
		representasjoner: ["application/jsonl"],
	},
	{
		sti: "/feed.skjema.json",
		metode: "GET",
		beskrivelse: "JSON Schema for én feed-linje i /feed.jsonl.",
		parametre: {},
		representasjoner: ["application/json"],
	},
	// ---------- bilder (WEB-T52, §M5b) — stabile, uautentiserte, JS-frie
	// URL-er; genereres ved seed/opplasting, aldri per forespørsel. ----------
	{
		sti: "/bilde/{parti_id}.jpg",
		metode: "GET",
		beskrivelse:
			"Branded produktbilde (stor variant): innbrent Kortreist-/proveny-merke i pikslene + innebygd EXIF/XMP og C2PA content credentials. Størrelser: {parti_id}-medium.jpg og {parti_id}-thumbnail.jpg. Konkrete URL-er med faktiske dimensjoner står i kortreist.bilde i /feed.jsonl. Illustrasjonsfoto er alltid merket som illustrasjonsfoto — i piksler og metadata.",
		parametre: {},
		representasjoner: ["image/jpeg"],
	},
	{
		sti: "/bilde/{parti_id}.json",
		metode: "GET",
		beskrivelse:
			"Sidecar-dokument per bilde: tekst-speilet proveny (produsent, parti_id, kvalitetsklasse, proveny-andel, verifikasjoner, lisens) + ferdig, sann attribusjonssetning. Markdown-form: /bilde/{parti_id}.md.",
		parametre: {},
		representasjoner: ["application/json", "text/markdown"],
	},
	// ---------- handlingslaget (T2, WEB-T49) — eksplisitte handlinger med
	// metode, påkrevde felt og tillatte verdier (§M2: agenten konstruerer
	// aldri kall ved gjetting). ----------
	{
		sti: "/resolve",
		metode: "GET",
		beskrivelse:
			"Navn/fritekst → kanonisk parti_id. Entydig treff gir parti_id + flat vare-post; flere treff gir et disambiguerings-sett (kandidater) — aldri et gjett. Åpen, ingen sideeffekt.",
		parametre: {
			sok: "Påkrevd: varenavn, fritekst eller parti_id.",
			felt: "Valgfri nedslagsfelt-id — gir avstand_km i vare-posten.",
		},
		representasjoner: ["application/json"],
	},
	{
		sti: "/quote",
		metode: "POST",
		beskrivelse:
			"Dry-run: ferdig total (varer + levering + mva), enhetspriser, angrerett-status per linje og flagget «uvanlig mengde — krever bekreftelse» FØR bindende handling. Ingen sideeffekt. Åpen.",
		body: {
			linjer: "Påkrevd: [{parti_id: uuid, mengde: tall > 0}] (1–100 linjer).",
			leveringsvalg: "Valgfri: henting (standard) | levering.",
		},
		representasjoner: ["application/json"],
	},
	{
		sti: "/checkout",
		metode: "POST",
		beskrivelse:
			"Opprett checkout-sesjon over brukerens kurv (delt med app/web): setter linjene (SET-mengde per parti_id), reserverer varene og returnerer full tilstand med totaler og påkrevde bekreftelser.",
		krever: {
			nivaa: "N2",
			headere: ["Authorization: Bearer <nøkkel>", "Idempotency-Key"],
		},
		body: {
			linjer: "Påkrevd: [{parti_id: uuid, mengde: tall > 0}].",
			leveringsvalg: "Valgfri: henting | levering.",
			hentested: "Valgfri (henting): verdi fra tilstandens hentesteder.",
			hente_slot: "Valgfri (henting): id fra tilstandens hente_slots.",
			adresse: "Valgfri (levering): gateadresse med 4-sifret postnummer.",
		},
		representasjoner: ["application/json"],
	},
	{
		sti: "/checkout/{sesjons_id}",
		metode: "GET",
		beskrivelse:
			"Sesjonstilstand: linjer med selger_av_rekord per linje, totaler, leverings-/hentevalg, reservasjonsfrist og paakrevde_bekreftelser_ved_fullforing — alt rekomputert fra basen.",
		krever: { nivaa: "N1", headere: ["Authorization: Bearer <nøkkel>"] },
		representasjoner: ["application/json"],
	},
	{
		sti: "/checkout/{sesjons_id}",
		metode: "POST",
		beskrivelse:
			"Oppdater sesjonen: SET-mengde per parti_id (0 fjerner linjen) og/eller leverings-/hentevalg.",
		krever: {
			nivaa: "N2",
			headere: ["Authorization: Bearer <nøkkel>", "Idempotency-Key"],
		},
		body: {
			linjer: "Valgfri: [{parti_id: uuid, mengde: tall ≥ 0}].",
			leveringsvalg: "Valgfri: henting | levering.",
			hentested: "Valgfri: verdi fra tilstandens hentesteder.",
			hente_slot: "Valgfri: id fra tilstandens hente_slots.",
			adresse: "Valgfri: gateadresse med 4-sifret postnummer.",
		},
		representasjoner: ["application/json"],
	},
	{
		sti: "/checkout/{sesjons_id}/fullfor",
		metode: "POST",
		beskrivelse:
			"Fullfør kjøpet: betaling (simulert adapter) + atomisk ordre i databasen. Server-gatene er påkrevde felt (se tilgang.server_gater); manglende bekreftelse gir 409 med «mangler» som data.",
		krever: {
			nivaa: "N3",
			headere: ["Authorization: Bearer <nøkkel>", "Idempotency-Key"],
		},
		body: {
			bekreft_betalingsplikt: "Påkrevd: true (bestilling med betalingsplikt).",
			bekreft_uvanlig_mengde:
				"Påkrevd når linjer er på/over mengdeterskelen: liste med parti_id.",
			bekreft_uvanlig_total:
				"Påkrevd (true) når varesummen er på/over total-terskelen (se tilgang.uvanlig_total_terskel_inkl_mva).",
			aksepter_avvik:
				"Påkrevd for kvalitetsklasse B/E-linjer: liste med parti_id (uttrykkelig aksept av opplyst avvik).",
			bekreft_ingen_angrerett_ferskvare:
				"Påkrevd: true når ordren har ferskvarelinjer (kjøpet er endelig).",
			rund_opp:
				"Valgfri, aldri forhåndsvalgt: frivillig øreavrunding til stiftelse (egen kvitteringslinje).",
		},
		representasjoner: ["application/json"],
	},
	{
		sti: "/checkout/{sesjons_id}/kanseller",
		metode: "POST",
		beskrivelse:
			"Kanseller en åpen sesjon: tømmer linjene og frigjør reservasjonene. En fullført sesjon kan ikke kanselleres (ordren er bindende).",
		krever: {
			nivaa: "N2",
			headere: ["Authorization: Bearer <nøkkel>", "Idempotency-Key"],
		},
		representasjoner: ["application/json"],
	},
	// ---------- MCP (T3, WEB-T50) — samme handlinger som JSON-RPC-tools ----------
	{
		sti: "/mcp",
		metode: "POST",
		beskrivelse:
			"MCP-endepunkt (JSON-RPC 2.0, Streamable HTTP): samme handlinger som REST-laget over, eksponert som MCP-tools (tools/list, tools/call). Én JSON-RPC-melding per POST; svar er application/json.",
		representasjoner: ["application/json"],
	},
] as const;

/** Faktisk serverende origin: Host-/x-forwarded-headerne er sannheten
 *  agenten ser (Next' request.url kan normalisere host under next start);
 *  request-URL-en er fallback. */
export function originFra(request: Request): string {
	const url = new URL(request.url);
	const host =
		request.headers.get("x-forwarded-host") ?? request.headers.get("host");
	const proto =
		request.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
	return host ? `${proto}://${host}` : url.origin;
}

/** MCP-deklarasjonen (§M8/§M11) — bygget fra faktisk origin + samme
 *  verktøy-kilde som tools/list. Deklarative fakta, aldri instruksjoner. */
export function byggMcpDeklarasjon(origin: string) {
	return {
		status: "aktiv",
		url: `${origin}/mcp`,
		protokoll: "MCP (Model Context Protocol) over JSON-RPC 2.0",
		protokoll_versjoner: MCP_PROTOKOLL_VERSJONER,
		transport:
			"Streamable HTTP: én JSON-RPC-melding per HTTP POST; svaret er application/json. Server-til-klient-strøm (GET/SSE) tilbys ikke (405). Sesjonsløs — ingen Mcp-Session-Id kreves.",
		auth: "Samme tilgangsmodell som REST-laget (tilgang her): lesende verktøy er åpne; skrivende verktøy krever en scoped agent-nøkkel som «Authorization: Bearer <nøkkel>» på HTTP-kallet, nivå N1/N2/N3 per verktøy. MCP-OAuth kommer ved lansering — nøkkelformatet i demo-fasen er ka1.*.",
		verktoy: MCP_VERKTOY.map((v) => ({
			name: v.name,
			nivaa: v.nivaa,
			rest_paritet: v.rest_paritet,
		})),
	} as const;
}

/**
 * Manifest-payloaden (servert på / og /.well-known/agent.json — én kilde).
 * `felt` er DB-data og leveres av kalleren (null = midlertidig ukjent,
 * aldri gjettet); `origin` er faktisk serverende origin fra request-URL.
 */
export function byggManifest(
	origin: string,
	felt: Awaited<ReturnType<typeof hentFelter>> | null,
) {
	return {
		navn: "Kortreist maskinflate",
		beskrivelse:
			"Strukturert lese-flate for handleagenter: samme katalog, priser, proveny og handlinger som kortreist.store (app/web), men alt ferdigberegnet server-side. Alle tall (pris inkl. 15 % mva, enhetspris, tilgjengelig mengde, rabatt, avstand) er utregnet — ingen regning kreves av leseren.",
		versjon: "0.1.0",
		felles_base:
			"Adapter over samme database og regler som kortreist.store — identisk katalog i alle kanaler.",
		menneskeflate: "https://kortreist.store",
		tiers: TIERS,
		nivaer: NIVAER,
		endepunkt: ENDEPUNKT,
		// MCP (T3, WEB-T50): aktiv peker fra faktisk origin (§M9: aldri 404).
		mcp: byggMcpDeklarasjon(origin),
		// Handlingslagets tilgangsmodell (WEB-T49, §M7b): N1/N2/N3, nøkkel,
		// idempotens og server-gatene som påkrevde felt — deklarative fakta.
		tilgang: TILGANG,
		felt,
		vokabular: VOKABULAR,
	};
}
