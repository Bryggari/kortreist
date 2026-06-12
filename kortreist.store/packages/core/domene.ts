// domene.ts — REGLER oppå genererte typer (kanon §18.1.3/§18.4-G4/§18.5, WEB-T32).
//
// `db.types.ts` (output fra `supabase gen types typescript --local`) er ENESTE
// type-sannhet for DB-form. Denne fila definerer kun:
//   1. Rad-alias re-eksportert fra db.types (ingen håndskrevne felt-lister).
//   2. Verdiregler som speiler DB CHECK-constraints (drift-testes mot pg_constraint
//      i scripts/verify-WEB-T32.js — endres en CHECK i migrasjon, feiler gaten).
//   3. Typede aksessorer over jsonb (produkt.juridisk_status, kanon §18.3/§5).
//   4. Visnings-/read-model-typer AVLEDET av rad-typene via Pick/NonNullable/
//      indexed access (§18.3: lat/lon, slug, kort_historie, region = core-avledning).
//   5. Forretningsregler: MVA, kjøpbar mengde, pris, rabatt, ordreutkast, etiketter.
//
// Tidligere håndskrevne web-typer (apps/web domene.ts → core/web/domene.ts) er
// pensjonert hit. Begge kanaler (app + web) importerer fra @kortreist/core.

import type { Json, Tables } from "./db.types";

// ------------------------------------------------------------------
// 1. Type-kilde: re-eksport fra genererte typer
// ------------------------------------------------------------------

export type {
	Database,
	Enums,
	Json,
	Tables,
	TablesInsert,
	TablesUpdate,
} from "./db.types";

export type BrukerRad = Tables<"bruker">;
export type ProdusentRad = Tables<"produsent">;
export type ProduktRad = Tables<"produkt">;
export type PartiRad = Tables<"parti">;
export type KurvRad = Tables<"kurv">;
export type ReservasjonRad = Tables<"reservasjon">;
export type OrdreRad = Tables<"ordre">;
export type OrdrelinjeRad = Tables<"ordrelinje">;
export type AnmeldelseRad = Tables<"anmeldelse">;
export type NedslagsfeltRad = Tables<"nedslagsfelt">;
export type SporingspostRad = Tables<"sporingspost">;
export type VerifikasjonsmetadataRad = Tables<"verifikasjonsmetadata">;

// ------------------------------------------------------------------
// 2. Verdiregler — speiler DB CHECK-constraints (én liste per constraint)
//    Kilde: supabase/migrations (0001, 0009, 0014). Runtime-drift-test i
//    verify-WEB-T32.js sammenligner listene mot pg_constraint.
// ------------------------------------------------------------------

/** produkt_kategori_check (0009): 13 kanoniske kategorier. */
export const KATEGORIER = [
	"gronnsaker",
	"frukt_baer",
	"egg",
	"honning",
	"fisk_sjomat",
	"kjott",
	"meieri_ost",
	"bakst_korn",
	"syltetoy_konserves",
	"drikke",
	"palegg_spekevarer",
	"urter_krydder",
	"reddet_mat",
] as const;
export type Kategori = (typeof KATEGORIER)[number];

/** produkt_enhet_check (0009). */
export const ENHETER = ["kg", "stk", "l", "ml", "g"] as const;
export type Enhet = (typeof ENHETER)[number];

/**
 * UN/CEFACT Recommendation 20-kode per salgsenhet (schema.org `unitCode`,
 * WEB-T47/T48 — spec/06 §M5/§M11): KGM = kilogram, GRM = gram, LTR = liter,
 * MLT = milliliter, H87 = stykk (piece). ÉN kilde — web-JSON-LD (../web/
 * jsonld), agent-flaten (../agent/lesing re-eksporterer) og manifestene
 * leser herfra.
 */
export const UNITCODE_FOR_ENHET: Record<Enhet, string> = {
	kg: "KGM",
	g: "GRM",
	l: "LTR",
	ml: "MLT",
	stk: "H87",
};

/** parti_kvalitetsklasse_check (0009): 1_kurant/2_ukurant (M0) + A/B/E (M3). */
export const KVALITETSKLASSER = [
	"1_kurant",
	"2_ukurant",
	"A",
	"B",
	"E",
] as const;
export type Kvalitetsklasse = (typeof KVALITETSKLASSER)[number];

/** parti_selger_av_rekord_check (0001) — styrer MVA/bilag per linje (§7). */
export const SELGERE_AV_REKORD = ["produsent", "kortreist"] as const;
export type SelgerAvRekord = (typeof SELGERE_AV_REKORD)[number];

/**
 * WEB-T42 (juridisk funn #15): kanonisk egenerklæringstekst for
 * næringsdrivende-status. Angrerettloven § 9 a (1) b (LOV-2014-06-20-27,
 * lest fra kanonisk speil av lovdata.no/pro): markedsplassen skal opplyse
 * forbrukeren «om selgeren er næringsdrivende eller ikke, på grunnlag av
 * selgerens erklæring til tilbyderen av den nettbaserte markedsplassen».
 * Teksten her er DET produsenten bekrefter; `versjon` persisteres i
 * produsent.naeringsdrivende_erklaering (0028) sammen med tidsstempel, slik
 * at det alltid kan dokumenteres hvilken ordlyd som ble bekreftet (§ 7
 * bevisbyrde). Endres ordlyden, SKAL versjonen bumpes — aldri gjenbrukes.
 */
export const NAERINGSDRIVENDE_ERKLAERING = {
	versjon: "2026-06-11.v1",
	tekst:
		"Jeg bekrefter at virksomheten opptrer som næringsdrivende ved salg på Kortreist, og at kjøperne kan opplyses om dette.",
} as const;

/** parti_status_check (0001). */
export const PARTI_STATUSER = [
	"pakket",
	"i_transport",
	"levert",
	"utsolgt",
	"kassert",
] as const;
export type PartiStatus = (typeof PARTI_STATUSER)[number];

/** ordrelinje_linjetype_check (0001). */
export const LINJETYPER = ["vare", "levering", "provisjon"] as const;
export type Linjetype = (typeof LINJETYPER)[number];

/**
 * ordrelinje_angrerett_status_check (0030) — WEB-T35 (juridisk funn #12).
 * Angrerett-status per vare (angrl. § 22 b unntak / §§ 20–21 hovedregel),
 * avledet i core (validering.ts angrerettStatus) og logget på ordrelinjen
 * ved betaling, slik at det alltid kan dokumenteres hva kjøperen aksepterte
 * (§ 7 bevisbyrde jf. § 8 første ledd bokstav k). Samme verdier brukes som
 * parti-/produkt-override i produkt.juridisk_status jsonb (T31 — ingen ny
 * produkt-kolonne).
 */
export const ANGRERETT_STATUSER = [
	"unntatt_ferskvare",
	"angrerett_14_dager",
] as const;
export type AngrerettStatus = (typeof ANGRERETT_STATUSER)[number];

/** sporingspost_hendelse_check (0001). */
export const SPORING_HENDELSER = [
	"pakket",
	"i_bil",
	"levert",
	"mottatt",
] as const;
export type SporingHendelseType = (typeof SPORING_HENDELSER)[number];

/** verifikasjonsmetadata_status_check (0014). */
export const VERIFIKASJON_STATUSER = [
	"verifisert",
	"selvdeklarert",
	"utlopt",
] as const;
export type VerifikasjonStatus = (typeof VERIFIKASJON_STATUSER)[number];

/** verifikasjonsmetadata_ordning_check (0014). */
export const ORDNINGER = [
	"debio",
	"nyt_norge",
	"beskyttet_betegnelse",
	"ksl",
	"annet",
] as const;
export type Ordning = (typeof ORDNINGER)[number];

// MVA per linjetype (§7): vare 15 %, tjeneste (levering/provisjon) 25 %.
export const MVA_VARE = 0.15;
export const MVA_TJENESTE = 0.25;

// ------------------------------------------------------------------
// 3. Typet aksessor over produkt.juridisk_status (jsonb, §18.3/§5)
//    Lovpålagt kategori-merking bor i jsonb — IKKE i typede kolonner.
// ------------------------------------------------------------------

export type JuridiskStatusFelter = {
	/** Prosa-form (0018-cast pakket gammel text som {"tekst": …}). */
	tekst?: string;
	art?: string; // fisk
	fangstomrade?: string; // fisk
	villfanget?: boolean; // fisk
	fangstdato?: string; // fisk
	opprinnelsesland?: string; // frukt/grønt/bær/egg
	geografisk_opphav?: string; // honning
	vektklasse?: string; // egg (kvalitets-/vektklasse) + fisk (vektklasse, valgfri)
	/**
	 * WEB-T35: valgfri per-produkt-override av angrerett-statusen som ellers
	 * avledes av kategorien (validering.ts angrerettStatus, angrl. § 22 b /
	 * §§ 20–21). Gyldige verdier = ANGRERETT_STATUSER; alt annet ignoreres
	 * (kategori-defaulten gjelder da). Bor i jsonb per ordrekravet — ingen ny
	 * produkt-kolonne.
	 */
	angrerett?: string;
};

/** Les typede merkingsfelter ut av produkt.juridisk_status (jsonb). */
export function juridiskStatus(
	p: Pick<ProduktRad, "juridisk_status">,
): JuridiskStatusFelter {
	const js = p.juridisk_status;
	if (typeof js === "string") return { tekst: js };
	if (js === null || js === undefined || typeof js !== "object") return {};
	if (Array.isArray(js)) return {};
	const o = js as { [felt: string]: Json | undefined };
	const str = (felt: string): string | undefined =>
		typeof o[felt] === "string" ? (o[felt] as string) : undefined;
	return {
		tekst: str("tekst"),
		art: str("art"),
		fangstomrade: str("fangstomrade"),
		villfanget: typeof o.villfanget === "boolean" ? o.villfanget : undefined,
		fangstdato: str("fangstdato"),
		opprinnelsesland: str("opprinnelsesland"),
		geografisk_opphav: str("geografisk_opphav"),
		vektklasse: str("vektklasse"),
		angrerett: str("angrerett"),
	};
}

// ------------------------------------------------------------------
// 4. Visnings-/read-model-typer — avledet av rad-typene (§18.3)
//    Hvert DB-felt henter typen sin via Pick/NonNullable/indexed access fra
//    db.types; kun §18.3-avledninger (slug, lat/lon, kort_historie, region,
//    visningsnavn) er egne felter. NonNullable = visningsgaranti (katalogen
//    viser bare komplette rader); innsnevring `Union & Rad["felt"]` binder
//    verdiregel til generert kolonnetype.
// ------------------------------------------------------------------

/** Read-model over verifikasjonsmetadata-tabellen (0014). */
export type Verifikasjon = {
	/** Visningsnavn for ordningen (avledning av VerifikasjonsmetadataRad["ordning"]). */
	ordning: VerifikasjonsmetadataRad["ordning"];
	ekstern_id?: VerifikasjonsmetadataRad["ekstern_id"];
	verifisert_dato?: VerifikasjonsmetadataRad["verifisert_dato"];
	status: VerifikasjonStatus & VerifikasjonsmetadataRad["status"];
};

export type Produsent = Pick<ProdusentRad, "id" | "navn"> & {
	// Persondata-felter (0023/WEB-T34): basistabellen er lukket for katalogen —
	// offentlig lesing går via `produsent_katalog`-viewet UTEN disse feltene.
	// Optional = kun satt i eier-/admin-kontekst, aldri i offentlig katalog.
	mattilsynet_registrert?: ProdusentRad["mattilsynet_registrert"];
	orgnr?: ProdusentRad["orgnr"];
	kontaktperson?: ProdusentRad["kontaktperson"];
	matrikkel?: ProdusentRad["matrikkel"];
	reko_ring?: ProdusentRad["reko_ring"];
	grunnlagt?: ProdusentRad["grunnlagt"];
	sted: NonNullable<ProdusentRad["sted"]>;
	bilde_url: NonNullable<ProdusentRad["bilde_url"]>;
	historie: NonNullable<ProdusentRad["historie"]>;
	// FK til nedslagsfelt (0016 Del B) — leveres av produsent_katalog-viewet
	// (0023) og brukes av felt-avgrenset oppdagelse (WEB-T27, byggespec §10:
	// kjøper ser kun produsenter i eget felt via core produsenterIFelt).
	// null/utelatt = ikke felt-plassert (vises ikke i felt-avgrenset katalog).
	nedslagsfelt_id?: ProdusentRad["nedslagsfelt_id"];
	// WEB-T42 (angrl. § 9 a (1) b): true KUN når produsenten har avgitt
	// egenerklæring om næringsdrivende-status (0028-flagget i
	// produsent_katalog — avledet av naeringsdrivende_erklaering, aldri rå
	// tidsstempel til katalogen). false = ingen erklæring registrert (seed/
	// mobil-opprettede profiler) — visningen påstår da ALDRI «næringsdrivende».
	naeringsdrivende: boolean;
	// §18.3 core-avledninger (ikke DB-kolonner):
	slug: string; // deterministisk slugify(id, navn), stabil SEO-URL
	region: string; // utledet av nedslagsfelt (produsent.nedslagsfelt_id → nedslagsfelt.region)
	lat: number; // ST_Y(lokasjon_geo)
	lon: number; // ST_X(lokasjon_geo)
	kort_historie: string; // sammendrag/trunkering av historie
	verifikasjoner: Verifikasjon[]; // read-model over verifikasjonsmetadata
};

export type Produkt = Pick<
	ProduktRad,
	"id" | "produsent_id" | "navn" | "allergener"
> & {
	kategori: Kategori & ProduktRad["kategori"];
	enhet: Enhet & ProduktRad["enhet"];
	beskrivelse: NonNullable<ProduktRad["beskrivelse"]>;
	opphavshistorie: NonNullable<ProduktRad["opphavshistorie"]>;
	bilde_url: NonNullable<ProduktRad["bilde_url"]>;
	produksjonsmetode?: ProduktRad["produksjonsmetode"];
} & JuridiskStatusFelter; // flatet ut av juridisk_status (jsonb) via juridiskStatus()

export type Parti = Pick<
	PartiRad,
	| "id"
	| "produkt_id"
	| "mengde_tilgjengelig"
	| "mengde_reservert"
	| "sporings_id"
	| "proveny_andel"
> & {
	kvalitetsklasse: Kvalitetsklasse & PartiRad["kvalitetsklasse"];
	selger_av_rekord: SelgerAvRekord & PartiRad["selger_av_rekord"];
	status: PartiStatus & PartiRad["status"];
	hoste_pakkedato: NonNullable<PartiRad["hoste_pakkedato"]>;
	holdbarhet: NonNullable<PartiRad["holdbarhet"]>;
	pris_grunnlag: NonNullable<PartiRad["pris_grunnlag"]>;
	hentested: NonNullable<PartiRad["hentested"]>;
	ordinaer_pris?: PartiRad["ordinaer_pris"];
	/** WEB-T38: konkret grunn til at varen er reddet (0009 Del D — kun
	 *  avviksklasser). Kilden for avviksTekst (fkjl. § 15 (2)-opplysningen). */
	rescue_story?: PartiRad["rescue_story"];
	// §18.3 core-avledninger: lat/lon fra parti.lokasjon_geo
	hentested_lat: number;
	hentested_lon: number;
};

/**
 * Katalog-read-model: ett kjøpbart parti beriket med produkt + produsent
 * (§18.3). Felles form for begge kanaler — assembleres av core/web/db.ts
 * fra Supabase (mock-assemblering i core/web/data.ts er pensjonert som
 * datakilde for /butikk, kanon §18.5).
 */
export type BeriketParti = {
	parti: Parti;
	produkt: Produkt;
	produsent: Produsent;
};

/** Read-model over anmeldelse-tabellen (0019). verifisert_kjoper er DB-utledet. */
export type Anmeldelse = Pick<
	AnmeldelseRad,
	"id" | "rating" | "verifisert_kjoper"
> & {
	tekst: NonNullable<AnmeldelseRad["tekst"]>;
	// Avledninger: visningsnavn (join bruker) og dato (formattert opprettet).
	navn: string;
	dato: string;
};

/** Én hendelse i chain-of-custody — read-model over sporingspost (0001). */
export type SporingHendelse = Pick<SporingspostRad, "sekvens"> & {
	hendelse: SporingHendelseType & SporingspostRad["hendelse"];
	tid_server: SporingspostRad["tid_server"];
	// Avledninger: lesbart sted (geo i DB), temp-sone (parti.haccp_data), aktørnavn.
	sted?: string;
	temp_sone?: "ambient" | "kjøl" | "frys";
	aktor?: string;
};

/** Aggregert sporings-read-model (poster + utledede nøkkeltall, §17). */
export type Sporing = {
	sporings_id: PartiRad["sporings_id"];
	parti_id: SporingspostRad["parti_id"];
	poster: SporingHendelse[];
	kjolekjede_ubrutt: boolean; // utledet av haccp_data over alle poster
	co2_spart_kg: number; // utledet (§17)
	svinn_reddet_kg: number; // utledet (§17)
};

// ------------------------------------------------------------------
// 5. Forretningsregler (uendret fra web-domene.ts — kun typene er pensjonert)
// ------------------------------------------------------------------

/** Kjøpbar mengde = tilgjengelig − reservert (§4.1). */
export function kjopbarMengde(
	p: Pick<PartiRad, "mengde_tilgjengelig" | "mengde_reservert">,
): number {
	return Math.max(0, p.mengde_tilgjengelig - p.mengde_reservert);
}

/** Pris inkl. 15 % mva per enhet (B2C-visning, §4.2). Avrundet til hel krone. */
export function prisInklMva(prisGrunnlag: number): number {
	return Math.round(prisGrunnlag * (1 + MVA_VARE));
}

/** Ukurant-rabatt i prosent, eller null hvis ingen ordinær pris satt. */
export function rabattProsent(
	p: Pick<Parti, "ordinaer_pris" | "pris_grunnlag">,
): number | null {
	if (!p.ordinaer_pris || p.ordinaer_pris <= p.pris_grunnlag) return null;
	return Math.round((1 - p.pris_grunnlag / p.ordinaer_pris) * 100);
}

export type KurvLinje = { parti_id: PartiRad["id"]; mengde: number };

export type OrdreLinjeUtkast = {
	parti_id: PartiRad["id"];
	produkt_navn: ProduktRad["navn"];
	produsent_navn: ProdusentRad["navn"];
	mengde: OrdrelinjeRad["mengde"];
	enhetspris_eks_mva: OrdrelinjeRad["enhetspris"];
	linjetype: Linjetype & OrdrelinjeRad["linjetype"];
	selger_av_rekord: SelgerAvRekord & OrdrelinjeRad["selger_av_rekord"];
	mva_sats: OrdrelinjeRad["mva_sats"];
	linjebelop_inkl_mva: number; // utledning — ikke DB-kolonne
	/**
	 * WEB-T35: angrerett-status per varelinje (angrl. § 8 (1) k — unntaket
	 * skal opplyses FØR avtaleinngåelse, per linje jf. juridisk N1). Avledes
	 * i core (angrerettStatus) av kategori + jsonb-override og bæres i
	 * utkastet til kassen; ved betaling logger DB-RPC-en (0030) samme
	 * avledning på ordrelinje.angrerett_status. null = tjenestelinje
	 * (levering) eller kanal som ikke har avledningsgrunnlaget i minne —
	 * visningen påstår da ingenting.
	 */
	angrerett: AngrerettStatus | null;
};

export type OrdreUtkast = {
	linjer: OrdreLinjeUtkast[];
	sum_varer_inkl_mva: number;
	leveringsgebyr_inkl_mva: number;
	mva_total: number;
	total_inkl_mva: number;
	avrunding_til_stiftelse: number;
};

/**
 * Bygg ordreutkast med per-linje selger_av_rekord + mva_sats + linjebeløp (§7/§11).
 * Pris-FORHÅNDSVISNING — selve ordreopprettelsen går alltid via DB-RPC (§18.1.4).
 * Samme kontrakt som agent-flaten — web-checkout og senere MCP deler vei.
 */
export function byggOrdreUtkast(
	linjer: {
		parti: Pick<Parti, "id" | "pris_grunnlag" | "selger_av_rekord">;
		produkt: Pick<Produkt, "navn">;
		produsent: Pick<Produsent, "navn">;
		mengde: number;
		/** WEB-T35: core-avledet angrerett-status (angrerettStatus i
		 *  validering.ts). Valgfri av bakoverkompatibilitet — kanaler uten
		 *  avledningsgrunnlag i minne utelater den (→ null i utkastet). */
		angrerett?: AngrerettStatus | null;
	}[],
	leveringsvalg: "henting" | "levering",
): OrdreUtkast {
	const ordrelinjer: OrdreLinjeUtkast[] = linjer.map(
		({ parti, produkt, produsent, mengde, angrerett }) => {
			const enhetspris_eks_mva = parti.pris_grunnlag;
			const linjebelop_eks = enhetspris_eks_mva * mengde;
			const linjebelop_inkl_mva = Math.round(linjebelop_eks * (1 + MVA_VARE));
			return {
				parti_id: parti.id,
				produkt_navn: produkt.navn,
				produsent_navn: produsent.navn,
				mengde,
				enhetspris_eks_mva,
				linjetype: "vare" as const,
				selger_av_rekord: parti.selger_av_rekord,
				mva_sats: MVA_VARE,
				linjebelop_inkl_mva,
				angrerett: angrerett ?? null,
			};
		},
	);

	const sum_varer_inkl_mva = ordrelinjer.reduce(
		(s, l) => s + l.linjebelop_inkl_mva,
		0,
	);

	// Levering er en tjeneste (25 % mva). Henting = gratis.
	const leveringsgebyr_eks = leveringsvalg === "levering" ? 79 : 0;
	const leveringsgebyr_inkl_mva = Math.round(
		leveringsgebyr_eks * (1 + MVA_TJENESTE),
	);
	if (leveringsgebyr_inkl_mva > 0) {
		ordrelinjer.push({
			parti_id: "levering",
			produkt_navn: "Hjemlevering",
			produsent_navn: "Kortreist",
			mengde: 1,
			enhetspris_eks_mva: leveringsgebyr_eks,
			linjetype: "levering",
			selger_av_rekord: "kortreist",
			mva_sats: MVA_TJENESTE,
			linjebelop_inkl_mva: leveringsgebyr_inkl_mva,
			// Tjenestelinje — vare-unntaket i § 22 b gjelder ikke; merkes aldri.
			angrerett: null,
		});
	}

	const sum_for_avrunding = sum_varer_inkl_mva + leveringsgebyr_inkl_mva;
	// Frivillig avrunding opp til nærmeste krone → stiftelse (§7/§14-R6).
	// (Beløpene er allerede hele kroner her, så avrunding = 0 i mock.)
	const avrunding_til_stiftelse = 0;
	const total_inkl_mva = sum_for_avrunding + avrunding_til_stiftelse;

	const mva_varer = ordrelinjer
		.filter((l) => l.linjetype === "vare")
		.reduce(
			(s, l) =>
				s + l.linjebelop_inkl_mva - l.linjebelop_inkl_mva / (1 + MVA_VARE),
			0,
		);
	const mva_tjeneste = leveringsgebyr_inkl_mva
		? leveringsgebyr_inkl_mva - leveringsgebyr_inkl_mva / (1 + MVA_TJENESTE)
		: 0;

	return {
		linjer: ordrelinjer,
		sum_varer_inkl_mva,
		leveringsgebyr_inkl_mva,
		mva_total: Math.round(mva_varer + mva_tjeneste),
		total_inkl_mva,
		avrunding_til_stiftelse,
	};
}

// ------------------------------------------------------------------
// Etiketter (kategori-aksessorer) — visningsnavn for verdiregler
// ------------------------------------------------------------------

export const KATEGORI_ETIKETT: Record<Kategori, string> = {
	gronnsaker: "Grønnsaker",
	frukt_baer: "Frukt & bær",
	egg: "Egg",
	honning: "Honning",
	fisk_sjomat: "Fisk & sjømat",
	kjott: "Kjøtt",
	meieri_ost: "Meieri & ost",
	bakst_korn: "Bakst & korn",
	syltetoy_konserves: "Syltetøy & konserves",
	drikke: "Drikke",
	palegg_spekevarer: "Pålegg & spekevarer",
	urter_krydder: "Urter & krydder",
	reddet_mat: "Reddet mat",
};

export const KLASSE_ETIKETT: Record<Kvalitetsklasse, string> = {
	"1_kurant": "Klasse 1",
	"2_ukurant": "Klasse 2 — ukurant",
	A: "Klasse A",
	B: "Klasse B",
	E: "Reddet",
};

/** verifikasjonsmetadata_ordning_check (0014) — visningsnavn per ordning. */
export const ORDNING_ETIKETT: Record<Ordning, string> = {
	debio: "Debio",
	nyt_norge: "Nyt Norge",
	beskyttet_betegnelse: "Beskyttet betegnelse",
	ksl: "KSL",
	annet: "Annen ordning",
};

/** verifikasjonsmetadata_status_check (0014) — visningsnavn per status (§3: selvdeklarert skilles eksplisitt fra verifisert). */
export const VERIFIKASJON_STATUS_ETIKETT: Record<VerifikasjonStatus, string> = {
	verifisert: "Verifisert",
	selvdeklarert: "Selvdeklarert",
	utlopt: "Utløpt",
};

/** Visningsnavn for ordning fra DB-rad (string) — ukjent verdi vises som-er. */
export function ordningEtikett(ordning: string): string {
	return ORDNING_ETIKETT[ordning as Ordning] ?? ordning;
}

// ------------------------------------------------------------------
// Klasse-utledning (§5) — konsolidert fra inline mobil-skjermlogikk
// (MOB-T01, spec/07 §P6): DB har historisk '1_kurant'/'2_ukurant' (M0) og
// nyere 'A'/'B'/'E' (M3) i samme CHECK (parti_kvalitetsklasse_check, 0009).
// Én normalisering, alle kanaler — aldri per-skjerm-mapping.
// ------------------------------------------------------------------

/** Normaliser kvalitetsklasse til kanonisk A/B/E; ukjent verdi → null. */
export function kanoniskKlasse(klasse: string): "A" | "B" | "E" | null {
	if (klasse === "A" || klasse === "1_kurant") return "A";
	if (klasse === "B") return "B";
	if (klasse === "E" || klasse === "2_ukurant") return "E";
	return null;
}

/** «Reddet»-slutning (§5): klasse E (inkl. historisk 2_ukurant). */
export function erReddetKlasse(klasse: string): boolean {
	return kanoniskKlasse(klasse) === "E";
}

/** Visningsetikett for rå klasse-verdi via kanonisk form (KLASSE_ETIKETT). */
export function klasseEtikett(klasse: string): string {
	const kanonisk = kanoniskKlasse(klasse);
	return kanonisk ? KLASSE_ETIKETT[kanonisk] : klasse;
}

// ------------------------------------------------------------------
// Opplyst avvik + uttrykkelig aksept (WEB-T38, juridisk funn #17 / N2).
// Forbrukerkjøpsloven § 15 annet ledd (LOV-2002-06-21-34, lest 2026-06-11
// fra kanonisk speil, sha256:bfe902da7c2978587ba104a521c95602acbe33f5f74fa2
// 605d3bed2628621ace): tingen skal svare til de alminnelige kravene «med
// mindre forbrukeren ved inngåelsen av avtalen ble spesielt opplyst om at
// en bestemt egenskap ved tingen ville avvike fra disse kravene, og
// uttrykkelig og særskilt aksepterte dette avviket». Generelle vilkår er
// ikke nok (N2 pkt. 3): avviket vises PER VARE og aksepteres PER VARE i
// kjøpsflyten; aksepten logges på ordrelinjen (0031).
// ------------------------------------------------------------------

/** Avviksklasse = klasse med opplyst avvik som krever uttrykkelig aksept
 *  (kanonisk B/E — A er ordinær vare uten aksept-krav). */
export function erAvviksklasse(klasse: string): boolean {
	const kanonisk = kanoniskKlasse(klasse);
	return kanonisk === "B" || kanonisk === "E";
}

/**
 * Klassebeskrivelse når partiet mangler rescue_story (B-partier i seed har
 * null): den opplyste «bestemte egenskapen» er da klasse-designasjonen selv
 * (0009/arkitektur §4: B = ukurant sortering, E = reddet fra matsvinn).
 * Vilkår §7-språket («uvanlig fasong, kort holdbarhet eller overskudds-
 * parti») — én kilde for produktside, kasse og verify.
 */
export const AVVIK_KLASSEBESKRIVELSE: Record<"B" | "E", string> = {
	B: "Ukurant vare utenfor standard sortering — for eksempel uvanlig størrelse eller fasong. Smak og kvalitet er som beskrevet.",
	E: "Reddet fra matsvinn — for eksempel uvanlig fasong, kort holdbarhet eller overskuddsparti.",
};

/**
 * Det konkrete opplyste avviket for et parti (fkjl. § 15 (2)-opplysningen):
 * partiets egen rescue_story når den finnes (den faktiske grunnen fra DB),
 * ellers klassebeskrivelsen for avviksklassen. null = ordinær klasse A —
 * ingen aksept kreves, kjøpsflyten er uendret.
 */
export function avviksTekst(
	parti: Pick<Parti, "kvalitetsklasse"> & {
		rescue_story?: string | null;
	},
): string | null {
	const kanonisk = kanoniskKlasse(parti.kvalitetsklasse);
	if (kanonisk !== "B" && kanonisk !== "E") return null;
	const story = parti.rescue_story?.trim();
	return story || AVVIK_KLASSEBESKRIVELSE[kanonisk];
}

/** Logget aksept-form (kurv.avvik_aksept[parti_id] / ordrelinje.
 *  avvik_akseptert, 0031): tidsstempel + teksten som ble akseptert. */
export type AvvikAksept = {
	akseptert_tid: string;
	avvik: string;
	kvalitetsklasse: Kvalitetsklasse;
};
