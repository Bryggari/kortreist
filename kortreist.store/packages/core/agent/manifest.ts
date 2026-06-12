// agent/manifest.ts — tier-/nivå-deklarasjonen for maskinflaten (WEB-T48,
// spec/06 §M3/§M8/§M9). Deklarative FAKTA + endepunkt — aldri instruksjoner
// (§M9: ingen «kjære agent, gjør X»; tekstene er beskrivelser av hva som
// finnes). Brukes av apps/json rot-manifestet nå og av /.well-known/
// agent.json (WEB-T47) senere — én kilde.
//
// §M9/§M8-regel: annonsér KUN reelle endepunkt — en flate deklareres
// "planlagt" UTEN url til den finnes (ingen 404-annonser). Handlingslaget
// (T2/WEB-T49) og MCP (T3/WEB-T50) er bygget og aktive; apps/web-
// agent.json holder fortsatt sin mcp-peker "planlagt" til maskinflaten
// er offentlig deployet på egen origin.

import { AGENT_NIVAER } from "../agent";
import {
	ANGRERETT_STATUSER,
	ENHETER,
	KATEGORIER,
	MVA_TJENESTE,
	MVA_VARE,
	ORDNINGER,
	PARTI_STATUSER,
	SPORING_HENDELSER,
	VERIFIKASJON_STATUSER,
} from "../domene";
import { UVANLIG_TOTAL_TERSKEL_INKL_MVA } from "../ordre";
import { UVANLIG_MENGDE_TERSKEL } from "./handel";
import { UNITCODE_FOR_ENHET } from "./lesing";

/**
 * Kapabilitets-tiers (§M3 [D]): hvor mye arbeid flaten gjør for modellen —
 * aldri mer/mindre kapabilitet. Gulvet (8B) skal kunne gjøre ALT.
 */
export const TIERS = [
	{
		id: "gulv",
		modell_storrelse: "~8B",
		flaten_gir:
			"Flate, ferdigberegnede poster (alle tall utregnet server-side); rik tekst-alt i stedet for bildeanalyse; én ressurs per kall.",
		agenten_ma_klare: "Lese JSON og følge én lenke om gangen.",
	},
	{
		id: "lav_mid",
		modell_storrelse: "~16B",
		flaten_gir: "Samme poster + filtrering (kategori/klasse/felt) i ett kall.",
		agenten_ma_klare: "Enkel fler-stegs flyt.",
	},
	{
		id: "mid",
		modell_storrelse: "~32B",
		flaten_gir:
			"Samme data + hele katalogen i ett kall (sammenligning på tvers), JSON-LD-representasjon for schema.org-verktøy.",
		agenten_ma_klare: "Resonnement over flere varer.",
	},
	{
		id: "frontier",
		modell_storrelse: "frontier (f.eks. fable 5)",
		flaten_gir:
			"Alt over + full feed (.jsonl) og fremtidige prosa-dyp/MCP-lag når de finnes.",
		agenten_ma_klare: "Selvstendig orkestrering.",
	},
] as const;

/** Progressiv avsløring (§M3): nivåene og deres status. T0/T1 aktive fra
 *  T48; T2 (handlingslaget) aktiv fra WEB-T49; T3 (MCP) aktiv fra WEB-T50
 *  — MCP-endepunktet /mcp svarer på samme origin som maskinflaten (§M8/
 *  §M9: kun reelle endepunkt annonseres; den konkrete URL-en deklareres
 *  av apps/json-manifestet/agent.json fra faktisk serverende origin). */
export const NIVAER = [
	{
		id: "T0",
		form: "Semantisk SSR-HTML + JSON-LD (menneskeflaten)",
		status: "aktiv",
		url: "https://kortreist.store",
	},
	{
		id: "T1",
		form: "Strukturert lesing: flate JSON-poster + content-negotiation (application/json | application/ld+json) + ACP-justert produktfeed (.jsonl)",
		status: "aktiv",
	},
	{
		id: "T2",
		form: "Handlingslag (REST): resolve / quote / checkout-sesjon, idempotent",
		status: "aktiv",
	},
	{
		id: "T3",
		form: "MCP (JSON-RPC 2.0, Streamable HTTP) over samme handlinger som T2 — endepunkt /mcp på maskinflatens origin",
		status: "aktiv",
	},
] as const;

/**
 * Controlled vocabulary (§M5): enumererte verdier — én kilde (core-
 * konstantene, drift-testet mot DB CHECK-constraints i verify-WEB-T32).
 * Agenten slår opp gyldige verdier her i stedet for å gjette fritekst.
 */
export const VOKABULAR = {
	kategorier: [...KATEGORIER],
	kvalitetsklasser_kanonisk: ["A", "B", "E"],
	enheter: [...ENHETER],
	unit_code_for_enhet: UNITCODE_FOR_ENHET,
	parti_statuser: [...PARTI_STATUSER],
	angrerett_statuser: [...ANGRERETT_STATUSER],
	sporing_hendelser: [...SPORING_HENDELSER],
	verifikasjon_ordninger: [...ORDNINGER],
	verifikasjon_statuser: [...VERIFIKASJON_STATUSER],
	valuta: "NOK",
	mva: { vare: MVA_VARE, tjeneste: MVA_TJENESTE },
} as const;

/**
 * Tilgangsmodellen for handlingslaget (WEB-T49, §M7b [LÅST]) — deklarative
 * FAKTA om hva som kreves, aldri instruksjoner (§M9). Nivå-definisjonene
 * kommer fra core agent.ts (samme kilde som Min side og vilkår §6.x);
 * terskel-regelen fra ./handel (samme kilde som quote/fullfør-gaten).
 */
export const TILGANG = {
	lesing:
		"Åpen og anonym: /, /katalog, /vare, /produsent, /sporing, /feed.jsonl, /resolve og /quote krever ingen nøkkel.",
	skriving:
		"All stateful handling (checkout-sesjon) krever en scoped agent-nøkkel utstedt av brukeren (et menneske) — sendes som «Authorization: Bearer <nøkkel>». Agenter kan ikke opprette konto eller utstede nøkkel selv. Nøkkelen er tidsbegrenset og tilbakekallbar; datatilgang håndheves av rad-nivå-sikkerhet som brukeren nøkkelen representerer.",
	nivaer: AGENT_NIVAER.map((n) => ({
		id: n.id,
		navn: n.navn,
		beskrivelse: n.beskrivelse,
	})),
	idempotens:
		"Skrivende kall krever Idempotency-Key-header (8–128 tegn). Samme nøkkel ved retry gir samme resultat — aldri dobbel effekt.",
	spend_cap:
		"N3-nøkler bærer et beløpstak (NOK inkl. mva) per fullmakt; fullføring over gjenstående tak avvises med feilen spend_cap_overskredet.",
	server_gater: {
		beskrivelse:
			"Disse bekreftelsene er PÅKREVDE FELT ved fullføring — håndhevet på server, uavhengig av kanal. Quote/tilstand oppgir hvilke som gjelder ordren i paakrevde_bekreftelser_ved_fullforing.",
		bekreft_betalingsplikt:
			"Alltid påkrevd (true): bestillingen er med betalingsplikt (angrerettloven § 16).",
		bekreft_uvanlig_mengde:
			"Liste med parti_id for linjer på/over mengdeterskelen — terskel per salgsenhet i uvanlig_mengde_terskel.",
		aksepter_avvik:
			"Liste med parti_id for kvalitetsklasse B/E-linjer: uttrykkelig aksept av det opplyste avviket (forbrukerkjøpsloven § 15 annet ledd); logges på ordrelinjen.",
		bekreft_uvanlig_total:
			"Påkrevd (true) når varesummen er på/over total-terskelen (uvanlig_total_terskel_inkl_mva).",
		bekreft_ingen_angrerett_ferskvare:
			"Påkrevd (true) når ordren har ferskvarelinjer: kjøpet er endelig (angrerettloven § 22 b).",
		rund_opp:
			"Valgfri og ALDRI forhåndsvalgt (markedsføringsloven § 11 fjerde ledd): frivillig øreavrunding til stiftelse, egen kvitteringslinje.",
	},
	uvanlig_mengde_terskel: UVANLIG_MENGDE_TERSKEL,
	uvanlig_total_terskel_inkl_mva: UVANLIG_TOTAL_TERSKEL_INKL_MVA,
} as const;
