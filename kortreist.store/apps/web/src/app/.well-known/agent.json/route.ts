// GET /.well-known/agent.json — maskin-først manifest (WEB-T47, kanon
// §17/§19 + spec/06 §M8): det FØRSTE en agent leser. Indekserer datatilgang
// (JSON-LD per rute), feeds, semantikk (controlled vocabulary fra
// @kortreist/core/agent/manifest — ÉN kilde med apps/json-manifestet),
// handelskontrakt (vilkår §4–§7 / T35–T38-semantikken), tillit
// (verifikasjonsmetadata-mønsteret, kanon §3), etikette og juridiske lenker.
//
// §M9-regler (SCOPE-LÅS):
//  - Deklarative FAKTA + endepunkt — aldri instruksjoner (ingen
//    «kjære agent, gjør X»; ingen injection-vektor).
//  - Annonsér KUN ruter som faktisk svarer (ingen 404-annonser) — derfor
//    refereres bare eksisterende apps/web-sider; MCP (M8) og den
//    strukturerte maskinflaten deklareres «planlagt» UTEN url til de er
//    offentlig tilgjengelige.
//  - Server-gatene (T36/T37/T38) er enforcement; manifestet er opplysning.
//
// Innholdet er faste fakta (ingen DB-lesing) — statisk generert ved build.

import { VOKABULAR } from "@kortreist/core/agent/manifest";
import { KLASSE_ETIKETT } from "@kortreist/core/domene";

const SITE = "https://kortreist.store";

/** Bumpes når manifest-innholdet endres (deklarert faktum, ikke klokke). */
const VERSJON = "1.0.0";
const SIST_OPPDATERT = "2026-06-11";

const MANIFEST = {
	navn: "Kortreist",
	versjon: VERSJON,
	sist_oppdatert: SIST_OPPDATERT,

	identitet: {
		navn: "Kortreist",
		beskrivelse:
			"Markedsplass for kortreist mat fra lokale norske bønder og fiskere. Overskuddsmat blir ressurs; proveny (andel til produsenten) og verifisert opphav følger all strukturert data.",
		kanonisk_url: SITE,
		sprak: "nb-NO",
		valuta: VOKABULAR.valuta,
		region_modell:
			"Oppdagelse er organisert i geografiske nedslagsfelt: kjøper velger felt (sted), og katalog og avstander beregnes mot feltets senterpunkt. Varer hentes hos produsent eller hentested i feltet.",
	},

	datatilgang: {
		ssr: true,
		merknad:
			'Alle offentlige sider er server-rendret med innebygd schema.org JSON-LD (<script type="application/ld+json">) — lesbare uten JavaScript.',
		schema_versjon: "https://schema.org",
		ruter: [
			{
				sti: "/",
				jsonld: ["Organization"],
				beskrivelse: "Forside med organisasjonsdata.",
			},
			{
				sti: "/butikk",
				jsonld: ["ItemList"],
				beskrivelse:
					"Hele den kjøpbare katalogen. ItemList dekker hele den filtrerte samlingen — HTML paginerer kun visningen.",
			},
			{
				sti: "/vare/{parti_id}",
				jsonld: ["Product", "Offer", "Certification"],
				beskrivelse:
					"Én vare (parti): pris inkl. mva, normalisert enhetspris (priceSpecification med referenceQuantity per kg/L/stk), mengdetak (eligibleQuantity.maxValue), tilgjengelig mengde (availableQuantity/inventoryLevel), retur-policy (hasMerchantReturnPolicy), kvalitetsklasse, proveny_andel og verifikasjonsmetadata. parti_id kommer fra /butikk eller sitemap.",
			},
			{
				sti: "/produsent/{produsent_id}",
				jsonld: ["LocalBusiness"],
				beskrivelse:
					"Produsentprofil med verifikasjonsmetadata (hasCertification).",
			},
			{
				sti: "/sporing/{sporings_id}",
				jsonld: ["Product", "Dataset"],
				beskrivelse:
					"Chain-of-custody for ett parti (QR på emballasjen løser hit) — append-only, servertid autoritativ.",
			},
		],
	},

	feeds: {
		sitemap: `${SITE}/sitemap.xml`,
		llms_txt: `${SITE}/llms.txt`,
	},

	semantikk: {
		enheter: VOKABULAR.enheter,
		unit_code_for_enhet: VOKABULAR.unit_code_for_enhet,
		kategorier: VOKABULAR.kategorier,
		kvalitetsklasser: {
			kanonisk: VOKABULAR.kvalitetsklasser_kanonisk,
			etiketter: {
				A: KLASSE_ETIKETT.A,
				B: KLASSE_ETIKETT.B,
				E: KLASSE_ETIKETT.E,
			},
			merknad:
				"E («Reddet») er vare reddet fra matsvinn med opplyst avvik; eldre data kan bære 1_kurant/2_ukurant som kanoniseres til A/E.",
		},
		parti_statuser: VOKABULAR.parti_statuser,
		angrerett_statuser: VOKABULAR.angrerett_statuser,
		sporing_hendelser: VOKABULAR.sporing_hendelser,
		proveny:
			"proveny_andel (0–1) per parti er andelen av prisen som går til produsenten. Eksponeres som additionalProperty «proveny_andel» i Product-JSON-LD.",
		mva: {
			vare: VOKABULAR.mva.vare,
			tjeneste: VOKABULAR.mva.tjeneste,
			merknad:
				"Alle forbrukerpriser i HTML og JSON-LD er inkl. mva: varer 15 %, leveringstjeneste 25 %.",
		},
	},

	handelskontrakt: {
		bindende_ordre:
			"En bekreftet bestilling er bindende med betalingsplikt (vilkår §4). Bestillinger fra en konto er bindende for kontoeier — også når de legges inn av programvare/handleassistent (vilkår §6).",
		ferskvare:
			"Ferskvarer er unntatt angrerett (angrerettloven § 22 b, vilkår §5) — kjøpet er endelig ved bekreftelse. Øvrige varer har 14 dagers angrerett. Maskinlesbart per vare: Offer.hasMerchantReturnPolicy (MerchantReturnNotPermitted hhv. MerchantReturnFiniteReturnWindow).",
		selger_av_rekord:
			"Hver ordrelinje bærer selger_av_rekord (produsent eller kortreist) — avgjør salgspart, mva-behandling og bilag per linje.",
		uvanlig_mengde:
			"Uvanlig store mengder krever en særskilt, eksplisitt bekreftelse før kjøpet gjennomføres, og bekreftelsen lagres som del av avtalen (vilkår §6). Mengdetak per vare står i Offer.eligibleQuantity.maxValue.",
		klasse_avvik:
			"Vare i avviksklasse (B/E «Reddet») har et opplyst avvik som kjøper aksepterer uttrykkelig per vare i kjøpsflyten (forbrukerkjøpsloven § 15 (2), vilkår §7).",
		haandhevelse:
			"Reglene håndheves server-side i kjøpsflyten — denne beskrivelsen er opplysning, ikke mekanismen.",
	},

	tillit: {
		verifikasjonsmetadata: {
			monster: ["ordning", "ekstern_id", "verifisert_dato"],
			ordninger: VOKABULAR.verifikasjon_ordninger,
			statuser: VOKABULAR.verifikasjon_statuser,
			beskrivelse:
				"Hver verifiserbar påstand (sertifisering, registrering) bærer {ordning, ekstern_id, verifisert_dato} og kan slås opp hos kilden (Mattilsynet, Brønnøysund, Debio). status=selvdeklarert skilles eksplisitt fra verifisert.",
			jsonld_form:
				"schema.org Certification (name=ordning, identifier=ekstern_id, validFrom=verifisert_dato) med PropertyValue «status».",
		},
	},

	etikette: {
		rate_limit: {
			haandhevet_kvote: null,
			beskrivelse:
				"Ingen maskinspesifikk kvote håndheves i dag. Sitemap og /llms.txt er de billigste flatene for fullstendig lesing; enkeltsider er SSR med komplett JSON-LD.",
		},
		caching: {
			llms_txt: "Cache-Control: public, max-age=3600",
			agent_json: "Cache-Control: public, max-age=3600",
			merknad:
				"Katalogdata endres ved innhøsting/pakking — caching innenfor max-age er trygt.",
		},
		kontakt: "post@kortreist.store",
	},

	juridisk: {
		vilkar: `${SITE}/vilkar`,
		personvern: `${SITE}/personvern`,
		slik_rangerer_vi: `${SITE}/slik-rangerer-vi`,
		tilgjengelighetserklaering: `${SITE}/tilgjengelighetserklaering`,
	},

	// §M9: planlagte flater deklareres UTEN url til de finnes offentlig —
	// ingen 404-annonser. Status oppdateres her når de deployes.
	maskinflate: {
		status: "planlagt",
		beskrivelse:
			"Strukturert agentflate (flate, ferdigberegnede JSON-poster, content-negotiation, produktfeed) er bygget, men ikke offentlig deployet. URL annonseres her når den svarer.",
	},
	mcp: {
		status: "planlagt",
		beskrivelse:
			"MCP-server (JSON-RPC 2.0) over samme handlinger er planlagt (M8). Ingen aktiv endepunkt-URL finnes ennå.",
	},
} as const;

export async function GET() {
	return Response.json(MANIFEST, {
		headers: {
			"cache-control": "public, max-age=3600",
		},
	});
}
