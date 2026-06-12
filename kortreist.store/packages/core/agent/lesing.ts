// agent/lesing.ts — flat serialisering for maskinflaten (WEB-T48, spec/06
// §M1b/§M2/§M5). apps/json er en ADAPTER over samme base som app/web (kanon
// §18/§19): modulen her KALLER eksisterende core (katalog-spørringene,
// prisInklMva, kjopbarMengde, angrerettStatus, allergenVisning,
// lovpaalagtMerking, avstandKm, rabattProsent) og setter sammen FLATE,
// FERDIGBEREGNEDE poster — INGEN ny domenelogikk, ingen ny tilgang (RLS
// uendret: anon ser kun pakkede partier med ledig mengde, 0006/0023).
//
// §M2-prinsippet: serveren — ikke modellen — regner. Alt regnbart (pris inkl.
// 15 % mva, normalisert enhetspris, tilgjengelig = mengde_tilgjengelig −
// mengde_reservert, rabatt-%, proveny-%, avstand til valgt felt) er ferdige
// tall i posten. En 8B-modell leser tall, regner dem aldri.
//
// §M5-datakontrakten: controlled vocabulary (enums fra ../domene — én kilde),
// stabile parti_id (DB-uuid), verifikasjonsmetadata {ordning, ekstern_id,
// verifisert_dato} per påstand, angrerett-status (angrl. § 22 b / §§ 20–21
// via ../validering), lovpålagt merking (§5 via ../merking), UN/CEFACT
// unitCode, rik tekst-`alt` serialisert fra DB-felter (§M5b lag 4 — en
// tekst-only modell skal kunne formidle varen uten å laste bildet).

import {
	type AngrerettStatus,
	type BeriketParti,
	type Enhet,
	KATEGORI_ETIKETT,
	kanoniskKlasse,
	kjopbarMengde,
	klasseEtikett,
	MVA_VARE,
	type PartiStatus,
	type Produsent,
	prisInklMva,
	rabattProsent,
	type Sporing,
	type Tables,
	UNITCODE_FOR_ENHET,
	type Verifikasjon,
} from "../domene";
import { type Enhetspris, enhetsprisNormalisert } from "../format";
import { avstandKm, senterpunktFor } from "../geo";
import {
	hentBerikedePartier,
	hentBeriketParti,
	hentProdusentMedPartier,
	hentSporing,
	type Klient,
} from "../katalog";
import { tilVerifikasjon, type VerifikasjonsmetadataRad } from "../lesemodell";
import { lovpaalagtMerking, type MerkeFelt } from "../merking";
import {
	ANGRERETT_ETIKETT,
	ANGRERETT_FORKLARING,
	allergenVisning,
	angrerettStatus,
} from "../validering";

export type { Klient } from "../katalog";

/** Kanonisk kjøps-/sporings-base — menneskeflatens URL-er (§M5: kanonisk
 *  kjøps-URL i strukturert data; samme base som core/web/jsonld). */
export const KANONISK_BASE = "https://kortreist.store";

// ------------------------------------------------------------------
// UN/CEFACT unitCode + normalisert enhetspris (§M5/§M11) — promotert til
// core-rot i WEB-T47 (../domene UNITCODE_FOR_ENHET, ../format
// enhetsprisNormalisert) så web-JSON-LD og agent-flaten leser ÉN kilde.
// Re-eksport her holder agent-importflaten (./lesing) stabil for
// apps/json, ./feed og ./manifest.
// ------------------------------------------------------------------

export { UNITCODE_FOR_ENHET } from "../domene";
export {
	type Enhetspris,
	type EnhetsprisPer,
	enhetsprisNormalisert,
} from "../format";

// ------------------------------------------------------------------
// Bilde-metadata (T28-seed): typet aksessor over produkt.bilde_meta (jsonb)
// — samme mønster som juridiskStatus i ../domene. `er_demo` = Pexels-
// illustrasjonsfoto (aldri presentert som ekte gårdsfoto, §M5b/T28).
// ------------------------------------------------------------------

export type BildeMeta = {
	kilde?: string;
	lisens?: string;
	er_demo?: boolean;
	fotograf?: string;
	fotograf_url?: string;
};

export function bildeMeta(js: unknown): BildeMeta {
	if (js === null || js === undefined || typeof js !== "object") return {};
	if (Array.isArray(js)) return {};
	const o = js as { [felt: string]: unknown };
	const str = (felt: string): string | undefined =>
		typeof o[felt] === "string" ? (o[felt] as string) : undefined;
	return {
		kilde: str("kilde"),
		lisens: str("lisens"),
		er_demo: typeof o.er_demo === "boolean" ? o.er_demo : undefined,
		fotograf: str("fotograf"),
		fotograf_url: str("fotograf_url"),
	};
}

/**
 * Rik tekst-`alt`/visuell beskrivelse — DATAFELT serialisert fra DB
 * (produktnavn, kategori, produsent, sted, klasse, beskrivelse, T28-
 * bilde_meta). §M5b lag 4: rik nok til at en synsløs modell formidler varen
 * uten å laste bildet; attribusjonen er SANN — illustrasjonsfoto merkes
 * alltid som illustrasjonsfoto, aldri som varens eget bilde.
 */
export function bildeAlt(b: BeriketParti, meta: BildeMeta): string | null {
	if (!b.produkt.bilde_url) return null;
	const sted = [b.produsent.sted, b.produsent.region]
		.filter(Boolean)
		.join(", ");
	const deler = [
		meta.er_demo ? "Illustrasjonsfoto (ikke varens eget bilde): " : "",
		b.produkt.navn,
		` — ${KATEGORI_ETIKETT[b.produkt.kategori]}`,
		` fra ${b.produsent.navn}`,
		sted ? `, ${sted}` : "",
		`. Kvalitetsklasse: ${klasseEtikett(b.parti.kvalitetsklasse)}.`,
	];
	const beskrivelse = b.produkt.opphavshistorie || b.produkt.beskrivelse;
	if (beskrivelse) deler.push(` ${beskrivelse}`);
	return deler.join("");
}

/** Fotokreditt-tekst fra T28-metadata (Pexels-lisensen krever attribusjon). */
export function bildeKreditt(meta: BildeMeta): string | null {
	if (!meta.fotograf) return null;
	return `Foto: ${meta.fotograf}${meta.lisens ? ` (${meta.lisens})` : ""}`;
}

/**
 * «Selges av»-opplysningen (angrl. § 9 a (1) b, samme regel som
 * menneskeflatens produktside): selger av rekord 'kortreist' = Kortreist
 * selv (markedsplasstilbyder, per definisjon næringsdrivende, vilkår §2);
 * ellers produsentnavn — «(næringsdrivende)» påstås KUN ved lagret
 * egenerklæring (0028-flagget via produsent_katalog).
 */
export function selgesAv(b: BeriketParti): string {
	return b.parti.selger_av_rekord === "kortreist"
		? "Kortreist (næringsdrivende)"
		: `${b.produsent.navn}${b.produsent.naeringsdrivende ? " (næringsdrivende)" : ""}`;
}

// ------------------------------------------------------------------
// Avstand til valgt felt (§M5: «avstand (ferdig utregnet for valgt felt)»).
// SAMME kilde-prioritering som menneskeflatens katalog (apps/web /butikk):
// parti.hentested_lat/lon (0017-avledning) → produsentens grovkornede
// posisjon (0023-viewet) → ingen avstand (ærlig — aldri gjettet posisjon).
// ------------------------------------------------------------------

export function avstandTilHentested(
	senter: { lat: number; lon: number },
	b: BeriketParti,
): number | null {
	const til =
		b.parti.hentested_lat !== 0 || b.parti.hentested_lon !== 0
			? { lat: b.parti.hentested_lat, lon: b.parti.hentested_lon }
			: b.produsent.lat !== 0 || b.produsent.lon !== 0
				? { lat: b.produsent.lat, lon: b.produsent.lon }
				: null;
	if (!til) return null;
	return (
		Math.round(avstandKm(senter.lat, senter.lon, til.lat, til.lon) * 10) / 10
	);
}

// ------------------------------------------------------------------
// Flat vare-post (§M5-datakontrakten) — ALT ferdigberegnet server-side.
// ------------------------------------------------------------------

export type FlatVarePost = {
	// Stabile ID-er (§M5: kanonisk parti_id, stabil over kall).
	parti_id: string;
	produkt_id: string;
	sporings_id: string;

	// Tekst + controlled vocabulary (enums fra ../domene).
	tittel: string;
	beskrivelse: string;
	kategori: BeriketParti["produkt"]["kategori"];
	kategori_etikett: string;
	kvalitetsklasse: "A" | "B" | "E" | null;
	kvalitetsklasse_etikett: string;
	reddet: boolean;
	status: PartiStatus;

	// Pris — ferdig regnet, ISO-4217 NOK (§M5). Mva-sats 15 % er
	// spec-fastsatt for matvarer (§7); tall kommer fra DB (pris_grunnlag).
	valuta: "NOK";
	mva_sats: number;
	pris_eks_mva: number;
	/** B2C-pris per salgsenhet inkl. 15 % mva, hel krone (samme avrunding
	 *  som app/web — prisInklMva). */
	pris_inkl_mva: number;
	salgsenhet: Enhet;
	salgsenhet_unit_code: string;
	enhetspris: Enhetspris;
	ordinaer_pris_eks_mva: number | null;
	ordinaer_pris_inkl_mva: number | null;
	rabatt_prosent: number | null;

	// Tilgjengelighet — ferdig utregnet (§M2). maks_mengde gjør
	// 50-kg-feilen maskinlesbart unormal (§M5 eligibleQuantity.maxValue).
	tilgjengelig: number;
	utsolgt: boolean;
	maks_mengde: number;

	// Proveny (§1/§19: verdiløftet SKAL ligge i strukturert data).
	proveny_andel: number;
	proveny_prosent: number;
	proveny_tekst: string;

	// Produsent + sted + avstand (for valgt felt).
	produsent_id: string;
	produsent_navn: string;
	produsent_sted: string;
	produsent_region: string;
	selges_av: string;
	hentested: string;
	avstand_km: number | null;
	avstand_fra_felt: string | null;

	// Angrerett (angrl. § 8 (1) k — opplyses FØR avtaleinngåelse).
	angrerett: AngrerettStatus;
	angrerett_etikett: string;
	angrerett_forklaring: string;

	// Lovpålagt merking (§5) + allergener (matinfo. art. 9/14/44).
	allergener: string[];
	allergener_tekst: string;
	merking: MerkeFelt[];
	produksjonsmetode: string | null;

	// Datoer (DB-verdier som de er — ISO).
	hoste_pakkedato: string;
	holdbarhet: string;

	// Verifikasjonsmetadata (§3/§17): agenten slår opp, dikter ikke.
	verifikasjoner: Verifikasjon[];

	// Bilde — tekst-først (§M5b lag 4).
	bilde_url: string | null;
	bilde_alt: string | null;
	illustrasjonsfoto: boolean;
	bilde_kreditt: string | null;

	// Kanoniske lenker (menneskeflaten — samme katalog, felles base).
	kjops_url: string;
	sporing_url: string;
};

export type VareKontekst = {
	bilde_meta?: BildeMeta | null;
	/** Verifikasjoner når de er batch-lastet (katalog/feed); ellers brukes
	 *  produsent.verifikasjoner fra read-modellen (hentBeriketParti laster
	 *  begge eier-typene dit). */
	verifikasjoner?: Verifikasjon[] | null;
	avstand_km?: number | null;
	avstand_fra_felt?: string | null;
};

export function tilFlatVarePost(
	b: BeriketParti,
	ctx: VareKontekst = {},
): FlatVarePost {
	const meta = ctx.bilde_meta ?? {};
	const prisInkl = prisInklMva(b.parti.pris_grunnlag);
	const tilgjengelig = kjopbarMengde(b.parti);
	const angrerett = angrerettStatus(b.produkt.kategori, b.produkt.angrerett);
	const allergener = allergenVisning(b.produkt.allergener);
	const rabatt = rabattProsent(b.parti);
	const ordinaer =
		b.parti.ordinaer_pris === null || b.parti.ordinaer_pris === undefined
			? null
			: Number(b.parti.ordinaer_pris);
	return {
		parti_id: b.parti.id,
		produkt_id: b.produkt.id,
		sporings_id: b.parti.sporings_id,

		tittel: b.produkt.navn,
		beskrivelse: b.produkt.opphavshistorie || b.produkt.beskrivelse,
		kategori: b.produkt.kategori,
		kategori_etikett: KATEGORI_ETIKETT[b.produkt.kategori],
		kvalitetsklasse: kanoniskKlasse(b.parti.kvalitetsklasse),
		kvalitetsklasse_etikett: klasseEtikett(b.parti.kvalitetsklasse),
		reddet: kanoniskKlasse(b.parti.kvalitetsklasse) === "E",
		status: b.parti.status,

		valuta: "NOK",
		mva_sats: MVA_VARE,
		pris_eks_mva: Number(b.parti.pris_grunnlag),
		pris_inkl_mva: prisInkl,
		salgsenhet: b.produkt.enhet,
		salgsenhet_unit_code: UNITCODE_FOR_ENHET[b.produkt.enhet],
		enhetspris: enhetsprisNormalisert(prisInkl, b.produkt.enhet),
		ordinaer_pris_eks_mva: ordinaer,
		ordinaer_pris_inkl_mva: ordinaer === null ? null : prisInklMva(ordinaer),
		rabatt_prosent: rabatt,

		tilgjengelig,
		utsolgt: tilgjengelig <= 0 || b.parti.status === "utsolgt",
		maks_mengde: tilgjengelig,

		proveny_andel: Number(b.parti.proveny_andel),
		proveny_prosent: Math.round(Number(b.parti.proveny_andel) * 100),
		proveny_tekst: `${Math.round(Number(b.parti.proveny_andel) * 100)} % til bonden`,

		produsent_id: b.produsent.id,
		produsent_navn: b.produsent.navn,
		produsent_sted: b.produsent.sted,
		produsent_region: b.produsent.region,
		selges_av: selgesAv(b),
		hentested: b.parti.hentested,
		avstand_km: ctx.avstand_km ?? null,
		avstand_fra_felt: ctx.avstand_fra_felt ?? null,

		angrerett,
		angrerett_etikett: ANGRERETT_ETIKETT[angrerett],
		angrerett_forklaring: ANGRERETT_FORKLARING[angrerett],

		allergener: b.produkt.allergener,
		allergener_tekst: allergener.tekst,
		merking: lovpaalagtMerking(b.produkt),
		produksjonsmetode: b.produkt.produksjonsmetode ?? null,

		hoste_pakkedato: b.parti.hoste_pakkedato,
		holdbarhet: b.parti.holdbarhet,

		verifikasjoner: ctx.verifikasjoner ?? b.produsent.verifikasjoner,

		bilde_url: b.produkt.bilde_url || null,
		bilde_alt: bildeAlt(b, meta),
		illustrasjonsfoto: meta.er_demo === true,
		bilde_kreditt: bildeKreditt(meta),

		kjops_url: `${KANONISK_BASE}/vare/${b.parti.id}`,
		sporing_url: `${KANONISK_BASE}/sporing/${b.parti.sporings_id}`,
	};
}

// ------------------------------------------------------------------
// Hjelpe-spørringer (samme RLS som alle kanaler — kun offentlig lesing).
// ------------------------------------------------------------------

export type FeltInfo = { id: string; navn: string; region: string | null };

/** Alle nedslagsfelt (id/navn/region) — til manifest + felt-validering. */
export async function hentFelter(sb: Klient): Promise<FeltInfo[]> {
	const res = await sb
		.from("nedslagsfelt")
		.select("id, navn, region")
		.order("navn", { ascending: true });
	if (res.error)
		throw new Error(`Kunne ikke laste nedslagsfelt: ${res.error.message}`);
	return (res.data ?? []).map((r) => ({
		id: r.id,
		navn: r.navn,
		region: r.region ?? null,
	}));
}

async function hentFeltRad(
	sb: Klient,
	feltId: string,
): Promise<Tables<"nedslagsfelt"> | null> {
	const res = await sb
		.from("nedslagsfelt")
		.select("*")
		.eq("id", feltId)
		.maybeSingle();
	if (res.error)
		throw new Error(`Kunne ikke laste nedslagsfelt: ${res.error.message}`);
	return res.data ?? null;
}

/** Batch: produkt_id → BildeMeta (T28-jsonb). Produkt er offentlig lesbar. */
async function hentBildeMetaFor(
	sb: Klient,
	produktIds: readonly string[],
): Promise<Map<string, BildeMeta>> {
	const ut = new Map<string, BildeMeta>();
	if (produktIds.length === 0) return ut;
	const res = await sb
		.from("produkt")
		.select("id, bilde_meta")
		.in("id", [...new Set(produktIds)]);
	if (res.error)
		throw new Error(`Kunne ikke laste bilde-metadata: ${res.error.message}`);
	for (const rad of res.data ?? []) ut.set(rad.id, bildeMeta(rad.bilde_meta));
	return ut;
}

/** Batch: eier_id → Verifikasjon[] (0014/0020 — offentlig agent-lesbar). */
async function hentVerifikasjonerFor(
	sb: Klient,
	eierIds: readonly string[],
): Promise<Map<string, Verifikasjon[]>> {
	const ut = new Map<string, Verifikasjon[]>();
	if (eierIds.length === 0) return ut;
	const res = await sb
		.from("verifikasjonsmetadata")
		.select("*")
		.in("eier_id", [...new Set(eierIds)])
		.order("ordning", { ascending: true });
	if (res.error)
		throw new Error(
			`Kunne ikke laste verifikasjonsmetadata: ${res.error.message}`,
		);
	for (const rad of (res.data ?? []) as VerifikasjonsmetadataRad[]) {
		const liste = ut.get(rad.eier_id) ?? [];
		liste.push(tilVerifikasjon(rad));
		ut.set(rad.eier_id, liste);
	}
	return ut;
}

// ------------------------------------------------------------------
// Lese-ressursene (katalog / vare / produsent / sporing) — assemblert.
// ------------------------------------------------------------------

export type FeilUkjentFelt = {
	feil: "ukjent_felt";
	melding: string;
	gyldige_felt: FeltInfo[];
};

export type AgentKatalog = {
	antall: number;
	felt: FeltInfo | null;
	varer: FlatVarePost[];
	/** Read-modellene postene ble bygget av (samme rekkefølge som `varer`) —
	 *  til JSON-LD-representasjonen i kanalen. Serialiseres ALDRI ut. */
	kilder: BeriketParti[];
	/** Batch-lastet T28-bilde-metadata per produkt_id (samme last som
	 *  postene ble bygget av) — til §M5b-bildespeilingene (WEB-T52: feed-
	 *  bildeblokk, sidecar, pipeline). Serialiseres ALDRI ut. */
	bilde_meta: Map<string, BildeMeta>;
};

/**
 * Katalogen som flate, ferdigberegnede poster — SAMME spørring/read-model
 * som app/web (hentBerikedePartier → identisk katalog, kanon §18.5), beriket
 * med batch-lastet bilde-metadata + verifikasjonsmetadata, og — med valgt
 * felt — ferdig utregnet avstand fra feltets senterpunkt til hentested.
 * Ukjent feltId → FeilUkjentFelt med gyldige felt (deterministisk feil, §M2).
 */
export async function hentAgentKatalog(
	sb: Klient,
	feltId?: string | null,
): Promise<AgentKatalog | FeilUkjentFelt> {
	let felt: Tables<"nedslagsfelt"> | null = null;
	if (feltId) {
		felt = await hentFeltRad(sb, feltId);
		if (!felt) {
			return {
				feil: "ukjent_felt",
				melding: `Ukjent felt-id «${feltId}». Bruk en id fra gyldige_felt (se også manifestet /).`,
				gyldige_felt: await hentFelter(sb),
			};
		}
	}

	const beriket = await hentBerikedePartier(sb);
	const [bildeMetaMap, verifMap] = await Promise.all([
		hentBildeMetaFor(
			sb,
			beriket.map((b) => b.produkt.id),
		),
		hentVerifikasjonerFor(sb, [
			...beriket.map((b) => b.produsent.id),
			...beriket.map((b) => b.produkt.id),
		]),
	]);

	const senter = felt ? senterpunktFor(felt) : null;
	const varer = beriket.map((b) =>
		tilFlatVarePost(b, {
			bilde_meta: bildeMetaMap.get(b.produkt.id) ?? null,
			verifikasjoner: [
				...(verifMap.get(b.produsent.id) ?? []),
				...(verifMap.get(b.produkt.id) ?? []),
			],
			avstand_km: senter ? avstandTilHentested(senter, b) : null,
			avstand_fra_felt: senter && felt ? felt.navn : null,
		}),
	);

	return {
		antall: varer.length,
		felt: felt
			? { id: felt.id, navn: felt.navn, region: felt.region ?? null }
			: null,
		varer,
		kilder: beriket,
		bilde_meta: bildeMetaMap,
	};
}

export type AgentVare = {
	vare: FlatVarePost;
	/** Read-modellen posten ble bygget av — til JSON-LD i kanalen. */
	kilde: BeriketParti;
};

/** Én vare som flat post (null = utenfor katalog-RLS → 404 i kanalen). */
export async function hentAgentVare(
	sb: Klient,
	partiId: string,
	feltId?: string | null,
): Promise<AgentVare | FeilUkjentFelt | null> {
	let felt: Tables<"nedslagsfelt"> | null = null;
	if (feltId) {
		felt = await hentFeltRad(sb, feltId);
		if (!felt) {
			return {
				feil: "ukjent_felt",
				melding: `Ukjent felt-id «${feltId}». Bruk en id fra gyldige_felt (se også manifestet /).`,
				gyldige_felt: await hentFelter(sb),
			};
		}
	}
	const b = await hentBeriketParti(sb, partiId);
	if (!b) return null;
	const bildeMetaMap = await hentBildeMetaFor(sb, [b.produkt.id]);
	const senter = felt ? senterpunktFor(felt) : null;
	return {
		vare: tilFlatVarePost(b, {
			bilde_meta: bildeMetaMap.get(b.produkt.id) ?? null,
			avstand_km: senter ? avstandTilHentested(senter, b) : null,
			avstand_fra_felt: senter && felt ? felt.navn : null,
		}),
		kilde: b,
	};
}

export type FlatProdusentPost = {
	produsent_id: string;
	navn: string;
	sted: string;
	region: string;
	naeringsdrivende: boolean;
	grunnlagt: string | null;
	historie: string;
	kort_historie: string;
	verifikasjoner: Verifikasjon[];
	profil_url: string;
	avstand_km: number | null;
	avstand_fra_felt: string | null;
	antall_varer: number;
	varer: FlatVarePost[];
};

export type AgentProdusent = {
	produsent: FlatProdusentPost;
	/** Read-modellen posten ble bygget av — til JSON-LD i kanalen. */
	kilde: Produsent;
};

/** Én produsent + alle kjøpbare varer som flate poster. */
export async function hentAgentProdusent(
	sb: Klient,
	produsentId: string,
	feltId?: string | null,
): Promise<AgentProdusent | FeilUkjentFelt | null> {
	let felt: Tables<"nedslagsfelt"> | null = null;
	if (feltId) {
		felt = await hentFeltRad(sb, feltId);
		if (!felt) {
			return {
				feil: "ukjent_felt",
				melding: `Ukjent felt-id «${feltId}». Bruk en id fra gyldige_felt (se også manifestet /).`,
				gyldige_felt: await hentFelter(sb),
			};
		}
	}
	const res = await hentProdusentMedPartier(sb, produsentId);
	if (!res) return null;
	const { produsent, partier } = res;
	const bildeMetaMap = await hentBildeMetaFor(
		sb,
		partier.map((b) => b.produkt.id),
	);
	const senter = felt ? senterpunktFor(felt) : null;

	const produsentAvstand =
		senter && (produsent.lat !== 0 || produsent.lon !== 0)
			? Math.round(
					avstandKm(senter.lat, senter.lon, produsent.lat, produsent.lon) * 10,
				) / 10
			: null;

	return {
		produsent: {
			produsent_id: produsent.id,
			navn: produsent.navn,
			sted: produsent.sted,
			region: produsent.region,
			naeringsdrivende: produsent.naeringsdrivende,
			grunnlagt: produsent.grunnlagt ?? null,
			historie: produsent.historie,
			kort_historie: produsent.kort_historie,
			verifikasjoner: produsent.verifikasjoner,
			profil_url: `${KANONISK_BASE}/produsent/${produsent.id}`,
			avstand_km: produsentAvstand,
			avstand_fra_felt: senter && felt ? felt.navn : null,
			antall_varer: partier.length,
			varer: partier.map((b) =>
				tilFlatVarePost(b, {
					bilde_meta: bildeMetaMap.get(b.produkt.id) ?? null,
					avstand_km: senter ? avstandTilHentested(senter, b) : null,
					avstand_fra_felt: senter && felt ? felt.navn : null,
				}),
			),
		},
		kilde: produsent,
	};
}

export type FlatSporingPost = {
	sporings_id: string;
	parti_id: string;
	kjolekjede_ubrutt: boolean;
	antall_poster: number;
	poster: {
		sekvens: number;
		hendelse: string;
		tid_server: string;
		sted: string | null;
		aktor: string | null;
	}[];
	/** null når partiet er utenfor katalog-RLS (solgt/levert) — kjeden
	 *  publiseres da alene (QR skal løse hit også etter kjøp, §5). */
	vare: FlatVarePost | null;
	sporing_url: string;
};

export type AgentSporing = {
	sporing: FlatSporingPost;
	/** Read-modellene posten ble bygget av — til JSON-LD i kanalen. */
	kilde_sporing: Sporing;
	kilde_beriket: BeriketParti | null;
};

/** Chain-of-custody for én sporings_id som flat post (null = ukjent id). */
export async function hentAgentSporing(
	sb: Klient,
	sporingsId: string,
): Promise<AgentSporing | null> {
	const oppslag = await hentSporing(sb, sporingsId);
	if (!oppslag) return null;
	const { sporing, beriket } = oppslag;
	let vare: FlatVarePost | null = null;
	if (beriket) {
		const bildeMetaMap = await hentBildeMetaFor(sb, [beriket.produkt.id]);
		vare = tilFlatVarePost(beriket, {
			bilde_meta: bildeMetaMap.get(beriket.produkt.id) ?? null,
		});
	}
	return {
		sporing: {
			sporings_id: sporing.sporings_id,
			parti_id: sporing.parti_id,
			kjolekjede_ubrutt: sporing.kjolekjede_ubrutt,
			antall_poster: sporing.poster.length,
			poster: sporing.poster.map((p) => ({
				sekvens: Number(p.sekvens),
				hendelse: p.hendelse,
				tid_server: p.tid_server,
				sted: p.sted ?? null,
				aktor: p.aktor ?? null,
			})),
			vare,
			sporing_url: `${KANONISK_BASE}/sporing/${sporing.sporings_id}`,
		},
		kilde_sporing: sporing,
		kilde_beriket: beriket,
	};
}
