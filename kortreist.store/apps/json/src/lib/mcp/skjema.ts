// mcp/skjema.ts — MCP-tool-definisjonene (WEB-T50, spec/06 §M3 T3/§M6/
// §M7b): NØYAKTIG samme handlinger som REST-handlingslaget (T49) — samme
// flate, ingen ny forretningslogikk. Ren deklarasjon (JSON Schema
// 2020-12, MCP-default): enforcement bor i REST-handlerne adapteret
// kaller (zod-validering, krevNivaa, idempotensregister, server-gater) —
// skjemaet her SPEILER kontrakten og gjør den synlig for tool-velgende
// modeller FØR kallet.
//
// §M6-kravet «server-gatene som PÅKREVDE FELT, ikke prosa» gjelder også
// her: checkout_fullfor deklarerer bekreft_betalingsplikt som required
// med const true, og bekreftelses-listene med terskler fra SAMME
// core-kilde som quote/fullfør-gaten (UVANLIG_MENGDE_TERSKEL,
// UVANLIG_TOTAL_TERSKEL_INKL_MVA — aldri en parallell regel).
// Tekstene er deklarative fakta, aldri instruksjoner (§M9).

import { UVANLIG_MENGDE_TERSKEL } from "@kortreist/core/agent/handel";
import { UVANLIG_TOTAL_TERSKEL_INKL_MVA } from "@kortreist/core/ordre";

/** Nivåkrav per verktøy (§M7b): null = åpen lesing uten nøkkel. */
export type McpNivaaKrav = "N1" | "N2" | "N3" | null;

export type McpVerktoy = {
	name: string;
	title: string;
	description: string;
	inputSchema: Record<string, unknown>;
	/** Deklarativt nivåkrav — håndhevet av handleren, ikke av teksten. */
	nivaa: McpNivaaKrav;
	/** REST-pariteten (§M11: MCP er et lag OVER REST — samme handling). */
	rest_paritet: { metode: "GET" | "POST"; sti: string };
	/** true = skrivende verktøy som krever idempotency_key-argument. */
	skrivende: boolean;
};

const UUID = {
	type: "string",
	format: "uuid",
	description: "Kanonisk parti_id (uuid) fra resolve_vare eller /katalog.",
} as const;

const IDEMPOTENCY_KEY = {
	type: "string",
	minLength: 8,
	maxLength: 128,
	pattern: "^[A-Za-z0-9._:-]{8,128}$",
	description:
		"Idempotensnøkkel for DETTE skrivende kallet (f.eks. en uuid). Gjentatt kall med samme nøkkel gir samme resultat — aldri dobbel effekt (§M6).",
} as const;

const LINJER_POSITIVE = {
	type: "array",
	minItems: 1,
	maxItems: 100,
	description: "Én linje per parti_id (duplikater avvises).",
	items: {
		type: "object",
		properties: {
			parti_id: UUID,
			mengde: {
				type: "number",
				exclusiveMinimum: 0,
				description: "Ønsket mengde i varens salgsenhet (tall over 0).",
			},
		},
		required: ["parti_id", "mengde"],
		additionalProperties: false,
	},
} as const;

const LEVERINGSVALG = {
	type: "string",
	enum: ["henting", "levering"],
	description: "henting (standard) | levering (gebyr legges til).",
} as const;

const SESJONS_ID = {
	type: "string",
	format: "uuid",
	description: "sesjons_id fra checkout_opprett-svaret.",
} as const;

/**
 * De sju MCP-verktøyene == hele T49-flaten (resolve / quote / checkout-
 * sesjon opprett → tilstand → oppdater → fullfør → kanseller). Brukes av
 * tools/list, dispatch-tabellen i app/mcp/route.ts OG manifestets
 * mcp.verktoy — én kilde.
 */
export const MCP_VERKTOY: readonly McpVerktoy[] = [
	{
		name: "resolve_vare",
		title: "Finn kanonisk parti_id fra navn/fritekst",
		description:
			"Navn/fritekst/parti_id → kanonisk vare. Entydig treff gir parti_id + flat, ferdigberegnet vare-post; flere treff gir et disambiguerings-sett (kandidater) — aldri et gjett; ingen treff gir feil med neste steg. Åpen (ingen nøkkel), ingen sideeffekt.",
		inputSchema: {
			type: "object",
			properties: {
				sok: {
					type: "string",
					minLength: 1,
					description: "Varenavn, fritekst eller parti_id.",
				},
				felt: {
					type: "string",
					description:
						"Valgfri nedslagsfelt-id (gyldige verdier i manifestets felt-liste) — gir ferdig utregnet avstand_km i vare-posten.",
				},
			},
			required: ["sok"],
			additionalProperties: false,
		},
		nivaa: null,
		rest_paritet: { metode: "GET", sti: "/resolve" },
		skrivende: false,
	},
	{
		name: "quote",
		title: "Dry-run-pristilbud (ingen sideeffekt)",
		description:
			"Ferdig total (varer + levering + mva), enhetspris, angrerett-status, opplyst avvik (klasse B/E) og flagget «uvanlig mengde — krever bekreftelse» per linje FØR bindende handling — samt paakrevde_bekreftelser_ved_fullforing (feltene checkout_fullfor krever for akkurat disse linjene). Alle beløp er beregnet server-side fra databasen. Åpen (ingen nøkkel), ingen sideeffekt.",
		inputSchema: {
			type: "object",
			properties: {
				linjer: LINJER_POSITIVE,
				leveringsvalg: LEVERINGSVALG,
			},
			required: ["linjer"],
			additionalProperties: false,
		},
		nivaa: null,
		rest_paritet: { metode: "POST", sti: "/quote" },
		skrivende: false,
	},
	{
		name: "checkout_opprett",
		title: "Opprett checkout-sesjon (krever N2-nøkkel)",
		description:
			"Oppretter checkout-sesjon over brukerens kurv (delt med app/web): setter linjene (SET-mengde per parti_id), reserverer varene og returnerer full tilstand med totaler og paakrevde_bekreftelser_ved_fullforing. Krever Authorization: Bearer <nøkkel> (nivå N2 eller N3) på HTTP-kallet.",
		inputSchema: {
			type: "object",
			properties: {
				idempotency_key: IDEMPOTENCY_KEY,
				linjer: LINJER_POSITIVE,
				leveringsvalg: LEVERINGSVALG,
				hentested: {
					type: "string",
					maxLength: 200,
					description:
						"Valgfri (henting): verdi fra tilstandens hentesteder-liste.",
				},
				hente_slot: {
					type: "string",
					maxLength: 40,
					description: "Valgfri (henting): id fra tilstandens hente_slots.",
				},
				adresse: {
					type: "string",
					maxLength: 200,
					description:
						"Valgfri (levering): gateadresse med 4-sifret postnummer.",
				},
			},
			required: ["idempotency_key", "linjer"],
			additionalProperties: false,
		},
		nivaa: "N2",
		rest_paritet: { metode: "POST", sti: "/checkout" },
		skrivende: true,
	},
	{
		name: "checkout_tilstand",
		title: "Hent sesjonstilstand (krever N1-nøkkel)",
		description:
			"Sesjonstilstanden rekomputert fra basen: linjer med selger_av_rekord, totaler, leverings-/hentevalg, gyldige hentesteder/hente_slots, reservasjonsfrist og paakrevde_bekreftelser_ved_fullforing. Krever Authorization: Bearer <nøkkel> (nivå N1+) — tilstanden er brukerens egne data. Ingen sideeffekt.",
		inputSchema: {
			type: "object",
			properties: { sesjons_id: SESJONS_ID },
			required: ["sesjons_id"],
			additionalProperties: false,
		},
		nivaa: "N1",
		rest_paritet: { metode: "GET", sti: "/checkout/{sesjons_id}" },
		skrivende: false,
	},
	{
		name: "checkout_oppdater",
		title: "Oppdater sesjon (krever N2-nøkkel)",
		description:
			"Oppdaterer sesjonen: SET-mengde per parti_id (0 fjerner linjen) og/eller leverings-/hentevalg. Gyldige hentested-/hente_slot-verdier står i tilstanden. Krever Authorization: Bearer <nøkkel> (nivå N2 eller N3).",
		inputSchema: {
			type: "object",
			properties: {
				idempotency_key: IDEMPOTENCY_KEY,
				sesjons_id: SESJONS_ID,
				linjer: {
					type: "array",
					maxItems: 100,
					description:
						"SET-mengde per parti_id; 0 fjerner linjen. Duplikater avvises.",
					items: {
						type: "object",
						properties: {
							parti_id: UUID,
							mengde: {
								type: "number",
								minimum: 0,
								description: "Ny mengde (0 fjerner linjen).",
							},
						},
						required: ["parti_id", "mengde"],
						additionalProperties: false,
					},
				},
				leveringsvalg: LEVERINGSVALG,
				hentested: {
					type: "string",
					maxLength: 200,
					description: "Valgfri: verdi fra tilstandens hentesteder.",
				},
				hente_slot: {
					type: "string",
					maxLength: 40,
					description: "Valgfri: id fra tilstandens hente_slots.",
				},
				adresse: {
					type: "string",
					maxLength: 200,
					description: "Valgfri: gateadresse med 4-sifret postnummer.",
				},
			},
			required: ["idempotency_key", "sesjons_id"],
			additionalProperties: false,
		},
		nivaa: "N2",
		rest_paritet: { metode: "POST", sti: "/checkout/{sesjons_id}" },
		skrivende: true,
	},
	{
		name: "checkout_fullfor",
		title: "Fullfør kjøp — bindende, med betalingsplikt (krever N3-nøkkel)",
		description:
			"Fullfører kjøpet: betaling og atomisk ordre i databasen — bindende bestilling med betalingsplikt. Server-gatene er PÅKREVDE FELT: manglende bekreftelse gir feil med «mangler» som data og ingen ordre. Hvilke bekreftelser akkurat denne ordren krever står i paakrevde_bekreftelser_ved_fullforing fra quote/checkout_tilstand. Krever Authorization: Bearer <nøkkel> (nivå N3, innenfor fullmaktens beløpstak).",
		inputSchema: {
			type: "object",
			properties: {
				idempotency_key: IDEMPOTENCY_KEY,
				sesjons_id: SESJONS_ID,
				bekreft_betalingsplikt: {
					type: "boolean",
					const: true,
					description:
						"Alltid påkrevd (true): bestillingen er med betalingsplikt (angrerettloven § 16).",
				},
				bekreft_uvanlig_mengde: {
					type: "array",
					maxItems: 200,
					items: UUID,
					description: `Påkrevd for hver linje på/over mengdeterskelen (per salgsenhet: ${Object.entries(
						UVANLIG_MENGDE_TERSKEL,
					)
						.map(([enhet, terskel]) => `${terskel} ${enhet}`)
						.join(
							", ",
						)}): liste med parti_id som bekreftes — flagget per linje står i quote-svaret (uvanlig_mengde).`,
				},
				bekreft_uvanlig_total: {
					type: "boolean",
					description: `Påkrevd (true) når varesummen er på/over ${UVANLIG_TOTAL_TERSKEL_INKL_MVA} kr inkl. mva (bekreft_uvanlig_total i quote-svaret).`,
				},
				aksepter_avvik: {
					type: "array",
					maxItems: 200,
					items: UUID,
					description:
						"Påkrevd for kvalitetsklasse B/E-linjer: liste med parti_id der det opplyste avviket aksepteres uttrykkelig (forbrukerkjøpsloven § 15 annet ledd); logges på ordrelinjen.",
				},
				bekreft_ingen_angrerett_ferskvare: {
					type: "boolean",
					description:
						"Påkrevd (true) når ordren har ferskvarelinjer: kjøpet er endelig — ferskvare er unntatt angrerett (angrerettloven § 22 b).",
				},
				rund_opp: {
					type: "boolean",
					default: false,
					description:
						"Valgfri og ALDRI forhåndsvalgt (markedsføringsloven § 11 fjerde ledd): frivillig øreavrunding til stiftelse, egen kvitteringslinje.",
				},
			},
			required: ["idempotency_key", "sesjons_id", "bekreft_betalingsplikt"],
			additionalProperties: false,
		},
		nivaa: "N3",
		rest_paritet: { metode: "POST", sti: "/checkout/{sesjons_id}/fullfor" },
		skrivende: true,
	},
	{
		name: "checkout_kanseller",
		title: "Kanseller åpen sesjon (krever N2-nøkkel)",
		description:
			"Kansellerer en åpen sesjon: tømmer linjene og frigjør reservasjonene. En fullført sesjon kan ikke kanselleres (ordren er bindende; ferskvare er unntatt angrerett). Krever Authorization: Bearer <nøkkel> (nivå N2 eller N3).",
		inputSchema: {
			type: "object",
			properties: {
				idempotency_key: IDEMPOTENCY_KEY,
				sesjons_id: SESJONS_ID,
			},
			required: ["idempotency_key", "sesjons_id"],
			additionalProperties: false,
		},
		nivaa: "N2",
		rest_paritet: { metode: "POST", sti: "/checkout/{sesjons_id}/kanseller" },
		skrivende: true,
	},
] as const;

/** tools/list-formen (MCP Tool-objekter — uten interne felt). */
export function tilMcpToolListe() {
	return MCP_VERKTOY.map((v) => ({
		name: v.name,
		title: v.title,
		description: v.description,
		inputSchema: v.inputSchema,
	}));
}
