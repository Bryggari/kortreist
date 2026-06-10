// domene.ts — typer + forretningsregler, portet fra Supabase-skjema (0001_kjerne.sql)
// og selger_av_rekord/MVA-per-linje (§7/§14-R4). Web er en adapter; reglene speiler backend.

export type Kategori =
	| "egg"
	| "honning"
	| "fisk"
	| "grønt"
	| "bær"
	| "meieri_foredlet"
	| "kjøtt";

export type Enhet = "kg" | "stk" | "l";
export type Kvalitetsklasse = "1_kurant" | "2_ukurant";
export type SelgerAvRekord = "produsent" | "kortreist";
export type PartiStatus =
	| "pakket"
	| "i_transport"
	| "levert"
	| "utsolgt"
	| "kassert";

// MVA per linjetype (§7): vare 15 %, tjeneste (levering/provisjon) 25 %.
export const MVA_VARE = 0.15;
export const MVA_TJENESTE = 0.25;

export type Verifikasjon = {
	ordning: string; // f.eks. "Mattilsynet", "Debio", "Brreg"
	ekstern_id?: string;
	verifisert_dato?: string;
	status: "gyldig" | "utløpt" | "venter";
};

export type Produsent = {
	id: string;
	navn: string;
	slug: string;
	orgnr?: string;
	kontaktperson?: string;
	sted: string;
	region: string;
	lat: number;
	lon: number;
	matrikkel?: string;
	reko_ring?: string;
	bilde_url: string;
	historie: string;
	kort_historie: string;
	mattilsynet_registrert: boolean;
	verifikasjoner: Verifikasjon[];
	grunnlagt?: string;
};

export type Anmeldelse = {
	id: string;
	navn: string;
	stjerner: number; // 1–5
	verifisert_kjoper: boolean;
	dato: string;
	tekst: string;
};

export type Produkt = {
	id: string;
	produsent_id: string;
	navn: string;
	kategori: Kategori;
	enhet: Enhet;
	beskrivelse: string;
	opphavshistorie: string;
	produksjonsmetode?: string;
	bilde_url: string;
	// Felter for lovpålagt merking (juridisk_status, §5):
	allergener: string[];
	fangstomrade?: string; // fisk
	villfanget?: boolean; // fisk
	fangstdato?: string; // fisk
	opprinnelsesland?: string; // frukt/grønt/bær/egg
	geografisk_opphav?: string; // honning
	vektklasse?: string; // egg
};

export type Parti = {
	id: string;
	produkt_id: string;
	kvalitetsklasse: Kvalitetsklasse;
	mengde_tilgjengelig: number;
	mengde_reservert: number;
	selger_av_rekord: SelgerAvRekord;
	hoste_pakkedato: string;
	holdbarhet: string;
	pris_grunnlag: number; // pris per enhet, eks. mva
	ordinaer_pris?: number; // for ukurant-rabatt-visning (eks. mva)
	sporings_id: string;
	hentested: string;
	hentested_lat: number;
	hentested_lon: number;
	status: PartiStatus;
	// proveny: andel av kjøp som går til bonden (anti-disintermediering, §1/§19)
	proveny_andel: number; // 0–1
};

export type SporingHendelse = {
	sekvens: number;
	hendelse: "pakket" | "i_bil" | "levert" | "mottatt";
	tid_server: string;
	sted?: string;
	temp_sone?: "ambient" | "kjøl" | "frys";
	aktor?: string;
};

export type Sporing = {
	sporings_id: string;
	parti_id: string;
	poster: SporingHendelse[];
	kjolekjede_ubrutt: boolean;
	co2_spart_kg: number;
	svinn_reddet_kg: number;
};

// ---- Beregninger -------------------------------------------------

/** Kjøpbar mengde = tilgjengelig − reservert (§4.1). */
export function kjopbarMengde(p: Parti): number {
	return Math.max(0, p.mengde_tilgjengelig - p.mengde_reservert);
}

/** Pris inkl. 15 % mva per enhet (B2C-visning, §4.2). Avrundet til hel krone. */
export function prisInklMva(prisGrunnlag: number): number {
	return Math.round(prisGrunnlag * (1 + MVA_VARE));
}

/** Ukurant-rabatt i prosent, eller null hvis ingen ordinær pris satt. */
export function rabattProsent(p: Parti): number | null {
	if (!p.ordinaer_pris || p.ordinaer_pris <= p.pris_grunnlag) return null;
	return Math.round((1 - p.pris_grunnlag / p.ordinaer_pris) * 100);
}

export type KurvLinje = { parti_id: string; mengde: number };

export type OrdreLinjeUtkast = {
	parti_id: string;
	produkt_navn: string;
	produsent_navn: string;
	mengde: number;
	enhetspris_eks_mva: number;
	linjetype: "vare" | "levering" | "provisjon";
	selger_av_rekord: SelgerAvRekord;
	mva_sats: number;
	linjebelop_inkl_mva: number;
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
 * Samme kontrakt som agent-flaten — web-checkout og senere MCP deler vei.
 */
export function byggOrdreUtkast(
	linjer: {
		parti: Parti;
		produkt: Produkt;
		produsent: Produsent;
		mengde: number;
	}[],
	leveringsvalg: "henting" | "levering",
): OrdreUtkast {
	const ordrelinjer: OrdreLinjeUtkast[] = linjer.map(
		({ parti, produkt, produsent, mengde }) => {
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

export const KATEGORI_ETIKETT: Record<Kategori, string> = {
	egg: "Egg",
	honning: "Honning",
	fisk: "Fisk",
	grønt: "Grønt",
	bær: "Bær",
	meieri_foredlet: "Meieri & foredlet",
	kjøtt: "Kjøtt",
};

export const KLASSE_ETIKETT: Record<Kvalitetsklasse, string> = {
	"1_kurant": "Klasse 1",
	"2_ukurant": "Klasse 2 — ukurant",
};
