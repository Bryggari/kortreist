// validering.ts — varematrise §5: kategori-skjema for produkt.juridisk_status
// (jsonb) + typede merke-aksessorer + juridisk hook (kanon §3/§8.3, WEB-T06).
//
// Kanon §18.3/§18.4-G1: lovpålagt kategori-merking bor i `juridisk_status`
// jsonb og håndheves HER i core — IKKE som typede nullable kolonner og IKKE
// som DB-constraints. Én kopi, begge kanaler (kanon §18.2: validering er
// alltid felles). Migrasjon 0018 dokumenterer samme skjema i kolonne-kommentar.
//
// Funksjonsspec §4.2 (merkekrav per kategori, kontekstuelt):
//   fisk_sjomat: art, oppdrettet/villfanget, fangstområde, fangst-/slaktedato
//                (vektklasse valgfri tilleggsmerking, jf. 0018-kommentar)
//   honning:     geografisk opphav + advarsel «ikke til barn under 12 mnd»
//                (advarselen er statisk lovtekst — alltid på, aldri data)
//   egg:         kvalitets-/vektklasse (påkrevd) + opprinnelsesland (anbefalt)
//   gronnsaker / frukt_baer: opprinnelsesland (obligatorisk)
//   alle:        allergener alltid (typet kolonne fra 0009, ikke jsonb) —
//                håndheves av validerAllergener/allergenVisning under (WEB-T40)
//
// Byggespec §10: kun KJENTE kategorier håndheves — kategorier uten ferdig
// varematrise har tomt påkrevd-sett (bred kategoristøtte er stoppet, ikke
// stilltiende godkjent som «alt valgfritt»).
//
// Juridisk hook (kanon §3 Produkt / §13): rå drikkemelk blokkeres.

import {
	type JuridiskStatusFelter,
	juridiskStatus,
	type Kategori,
	type ProduktRad,
} from "./domene";

// ------------------------------------------------------------------
// Kategori-skjema (varematrise §5)
// ------------------------------------------------------------------

export type MerkeFeltNavn = Exclude<keyof JuridiskStatusFelter, "tekst">;

export type KategoriSkjema = {
	/** Felter som MÅ være satt i juridisk_status for at varen kan selges. */
	pakrevd: readonly MerkeFeltNavn[];
	/** Felter som vises når satt, men ikke blokkerer salg (f.eks. «anbefalt»). */
	anbefalt: readonly MerkeFeltNavn[];
};

/**
 * Varematrise §5 per kanonisk kategori (0009). Kategorier som ikke er
 * regulert i §5 ennå har tomme sett — byggespec §10: T06 håndhever kun
 * kjente kategorier.
 */
export const JURIDISK_SKJEMA: Record<Kategori, KategoriSkjema> = {
	fisk_sjomat: {
		pakrevd: ["art", "villfanget", "fangstomrade", "fangstdato"],
		anbefalt: ["vektklasse"],
	},
	honning: { pakrevd: ["geografisk_opphav"], anbefalt: [] },
	egg: { pakrevd: ["vektklasse"], anbefalt: ["opprinnelsesland"] },
	gronnsaker: { pakrevd: ["opprinnelsesland"], anbefalt: [] },
	frukt_baer: { pakrevd: ["opprinnelsesland"], anbefalt: [] },
	// Uten ferdig varematrise (§5 åpen — kanon §13): ingen håndhevde felt.
	kjott: { pakrevd: [], anbefalt: ["opprinnelsesland"] },
	meieri_ost: { pakrevd: [], anbefalt: ["opprinnelsesland"] },
	bakst_korn: { pakrevd: [], anbefalt: ["opprinnelsesland"] },
	syltetoy_konserves: { pakrevd: [], anbefalt: ["opprinnelsesland"] },
	drikke: { pakrevd: [], anbefalt: ["opprinnelsesland"] },
	palegg_spekevarer: { pakrevd: [], anbefalt: ["opprinnelsesland"] },
	urter_krydder: { pakrevd: [], anbefalt: ["opprinnelsesland"] },
	reddet_mat: { pakrevd: [], anbefalt: ["opprinnelsesland"] },
};

/** Honning-advarselen er lovtekst, ikke data — én kilde for UI + JSON-LD. */
export const HONNING_ADVARSEL = "Ikke til barn under 12 måneder";

// ------------------------------------------------------------------
// Validering
// ------------------------------------------------------------------

export type ValideringsResultat =
	| { ok: true }
	| { ok: false; grunn: "manglende_merkefelt"; mangler: MerkeFeltNavn[] }
	| { ok: false; grunn: "forbudt_vare"; melding: string };

function feltErSatt(
	felter: JuridiskStatusFelter,
	felt: MerkeFeltNavn,
): boolean {
	const verdi = felter[felt];
	if (felt === "villfanget") return typeof verdi === "boolean";
	return typeof verdi === "string" && verdi.trim().length > 0;
}

/**
 * Juridisk hook (kanon §3 Produkt): rå (upasteurisert) drikkemelk kan ikke
 * omsettes som vare og blokkeres ved opprettelse OG visning (§5/§13).
 * Deterministisk tekstregel over navn/beskrivelse — gjelder alle kategorier
 * (en rå-melk-vare er forbudt uansett hvilken kategori den er lagt i).
 */
export function erRaaDrikkemelk(
	p: Pick<ProduktRad, "navn"> & { beskrivelse?: string | null },
): boolean {
	const tekst = `${p.navn} ${p.beskrivelse ?? ""}`.toLowerCase();
	return /\brå\s*-?\s*(drikke)?melk|\bråmelk|\bupasteurisert\s+(drikke)?melk/.test(
		tekst,
	);
}

/**
 * Valider lovpålagt merking mot varematrise §5 — felter-form (read-model).
 * Brukes der jsonb-feltene allerede er flatet ut (Produkt-read-modellen i
 * domene.ts) eller bygget i et skjema. Avviser: (a) forbudt vare (rå
 * drikkemelk), (b) manglende kategori-påkrevd merkefelt.
 */
export function validerMerkeFelter(
	kategori: Kategori,
	felter: JuridiskStatusFelter,
	vare: Pick<ProduktRad, "navn"> & { beskrivelse?: string | null },
): ValideringsResultat {
	if (erRaaDrikkemelk(vare)) {
		return {
			ok: false,
			grunn: "forbudt_vare",
			melding: "Rå (upasteurisert) drikkemelk er ikke tillatt omsatt (§5/§13).",
		};
	}
	const skjema = JURIDISK_SKJEMA[kategori];
	const mangler = skjema.pakrevd.filter((felt) => !feltErSatt(felter, felt));
	if (mangler.length > 0) {
		return { ok: false, grunn: "manglende_merkefelt", mangler };
	}
	return { ok: true };
}

/**
 * Valider et produkts lovpålagte merking mot varematrise §5 — rad-form.
 * `juridisk_status` (jsonb) leses via den typede aksessoren i domene.ts —
 * samme lesevei som visningen (håndheves ved opprettelse, vises ved salg,
 * funcspec §4.2).
 */
export function validerJuridiskStatus(
	p: Pick<ProduktRad, "navn" | "juridisk_status"> & {
		kategori: Kategori;
		beskrivelse?: string | null;
	},
): ValideringsResultat {
	return validerMerkeFelter(p.kategori, juridiskStatus(p), p);
}

// ------------------------------------------------------------------
// Allergener (§4.2 «alle: allergener alltid» / juridisk funn #19, WEB-T40).
//
// Rettsgrunnlag (matinformasjonsforskriften FOR-2014-11-28-1497, som
// gjennomfører forordning (EU) nr. 1169/2011; lest fra Lovdata-speil
// 2026-06-11, canonical sha256:fa4ef66dada4fba86927dc6fcebe7ccfec576e555a
// 64555cb5da6641b2e4eeb8):
//   art. 9 nr. 1 c   allergener (vedlegg II-stoffer) er obligatorisk
//                    opplysning for alle næringsmidler;
//   art. 44 nr. 1 a  obligatorisk OGSÅ for mat som ikke er ferdigpakket;
//   art. 14 nr. 1 a  ved fjernsalg skal opplysningen «foreligge før kjøpet
//   jf. nr. 2        avsluttes» — nr. 2 utvider dette til ikke-ferdigpakket;
//   art. 21 nr. 1    uten ingrediensliste angis allergener med ordet
//                    «inneholder» etterfulgt av vedlegg II-betegnelsen.
// Mattilsynet-veileder ([]/merking-av-mat, lest 2026-06-11): «Ved fjernsalg
// skal de samme opplysningene … gis til forbrukeren før kjøpet avsluttes»;
// «Kundene skal kunne lese informasjonen uten å måtte spørre betjeningen».
//
// Datagrunnlag: produkt.allergener text[] NOT NULL DEFAULT '{}' (0009) kan
// ikke skille «allergenfri» fra «ikke oppgitt». §5-regelen her:
//   - tom array  = IKKE OPPGITT → vises ærlig som «ikke oppgitt», ALDRI som
//     implisitt allergenfri (gamle «Ingen kjente» er fjernet);
//   - bekreftet fravær lagres EKSPLISITT som sentinel-verdien ALLERGEN_INGEN;
//   - nye publiseringer håndheves med validerAllergener ([]/§4.2 «håndheves
//     ved opprettelse») — i core, ikke DB-constraint (kanon §18.2/§18.3),
//     så eksisterende seed-varer fortsatt kan VISES (ærlig) uten blokk.
// ------------------------------------------------------------------

/**
 * De 14 merkepliktige stoffene/produktene i vedlegg II til forordning (EU)
 * nr. 1169/2011 (norske kortformer). Kanonisk vokabular for nye
 * registreringer i begge kanaler; eldre rader kan ha friere tekst
 * (f.eks. «Gluten (hvete)») og vises som lagret.
 */
export const ALLERGENER_VEDLEGG_II = [
	"gluten",
	"skalldyr",
	"egg",
	"fisk",
	"peanøtter",
	"soya",
	"melk",
	"nøtter",
	"selleri",
	"sennep",
	"sesam",
	"svoveldioksid/sulfitt",
	"lupin",
	"bløtdyr",
] as const;

export type AllergenVedleggII = (typeof ALLERGENER_VEDLEGG_II)[number];

/**
 * Sentinel-verdi i produkt.allergener: produsenten har EKSPLISITT bekreftet
 * at varen ikke inneholder merkepliktige allergener. Skiller bekreftet
 * fravær fra tom array (= ikke oppgitt) uten skjemaendring.
 */
export const ALLERGEN_INGEN = "ingen";

export type AllergenValidering =
	| { ok: true; status: "inneholder"; allergener: string[] }
	| { ok: true; status: "ingen_bekreftet" }
	| { ok: false; grunn: "allergener_ikke_oppgitt" }
	| { ok: false; grunn: "allergener_tvetydig"; melding: string };

/**
 * Håndhev allergen-plikten ved opprettelse/publisering (§4.2: «håndheves ved
 * opprettelse»; matinfo. art. 9 nr. 1 c jf. art. 44 nr. 1 a): produsenten MÅ
 * ta eksplisitt stilling — enten minst ett allergen eller ALLERGEN_INGEN.
 * Tom liste avvises (kan ikke skilles fra «ikke oppgitt»); sentinelen kan
 * ikke kombineres med allergener (selvmotsigende deklarasjon).
 */
export function validerAllergener(
	allergener: readonly string[],
): AllergenValidering {
	const rensket = allergener.map((a) => a.trim()).filter((a) => a.length > 0);
	if (rensket.length === 0) {
		return { ok: false, grunn: "allergener_ikke_oppgitt" };
	}
	const reelle = rensket.filter((a) => a.toLowerCase() !== ALLERGEN_INGEN);
	if (reelle.length === rensket.length) {
		return { ok: true, status: "inneholder", allergener: reelle };
	}
	if (reelle.length > 0) {
		return {
			ok: false,
			grunn: "allergener_tvetydig",
			melding:
				"«ingen» kan ikke kombineres med allergener — velg liste eller bekreftet fravær.",
		};
	}
	return { ok: true, status: "ingen_bekreftet" };
}

export type AllergenVisning =
	| { tilstand: "inneholder"; allergener: string[]; tekst: string }
	| { tilstand: "ingen_bekreftet"; tekst: string }
	| { tilstand: "ikke_oppgitt"; tekst: string };

/** Kanoniske visningstekster (én kilde for UI + JSON-LD + verify). */
export const ALLERGEN_TEKST_INGEN_BEKREFTET =
	"Ingen merkepliktige allergener (bekreftet av produsent)";
export const ALLERGEN_TEKST_IKKE_OPPGITT =
	"Ikke oppgitt av produsent — har du allergi, kontakt produsenten før kjøp";

/**
 * Ærlig visningstilstand for lagrede allergendata (§4.2: «vises ved salg»;
 * art. 14: før kjøpet avsluttes). Tåler historiske/selvmotsigende rader:
 * reelle allergener vinner alltid over sentinelen (sikkerhet først), tom
 * liste er ALDRI taus og ALDRI implisitt allergenfri.
 */
export function allergenVisning(
	allergener: readonly string[],
): AllergenVisning {
	const rensket = allergener.map((a) => a.trim()).filter((a) => a.length > 0);
	const reelle = rensket.filter((a) => a.toLowerCase() !== ALLERGEN_INGEN);
	if (reelle.length > 0) {
		// Art. 21 nr. 1: uten ingrediensliste angis allergenet med ordet
		// «inneholder» etterfulgt av betegnelsen.
		return {
			tilstand: "inneholder",
			allergener: reelle,
			tekst: `Inneholder: ${reelle.join(", ")}`,
		};
	}
	if (rensket.length > 0) {
		return {
			tilstand: "ingen_bekreftet",
			tekst: ALLERGEN_TEKST_INGEN_BEKREFTET,
		};
	}
	return { tilstand: "ikke_oppgitt", tekst: ALLERGEN_TEKST_IKKE_OPPGITT };
}

// ------------------------------------------------------------------
// Typede merke-aksessorer per kategori (§5) — bygger på juridiskStatus().
// Returnerer null når påkrevde felt mangler (ærlig fallback: visningen kan
// da ikke late som varen er korrekt merket).
// ------------------------------------------------------------------

export type FiskMerking = {
	art: string;
	villfanget: boolean;
	fangstomrade: string;
	fangstdato: string;
	vektklasse?: string;
};

export function fiskMerking(
	p: Pick<ProduktRad, "juridisk_status">,
): FiskMerking | null {
	const f = juridiskStatus(p);
	if (!f.art || typeof f.villfanget !== "boolean") return null;
	if (!f.fangstomrade || !f.fangstdato) return null;
	return {
		art: f.art,
		villfanget: f.villfanget,
		fangstomrade: f.fangstomrade,
		fangstdato: f.fangstdato,
		vektklasse: f.vektklasse,
	};
}

export type HonningMerking = {
	geografisk_opphav: string;
	/** Statisk lovpålagt advarsel — følger alltid med. */
	advarsel: typeof HONNING_ADVARSEL;
};

export function honningMerking(
	p: Pick<ProduktRad, "juridisk_status">,
): HonningMerking | null {
	const f = juridiskStatus(p);
	if (!f.geografisk_opphav) return null;
	return { geografisk_opphav: f.geografisk_opphav, advarsel: HONNING_ADVARSEL };
}

export type EggMerking = {
	vektklasse: string;
	opprinnelsesland?: string;
};

export function eggMerking(
	p: Pick<ProduktRad, "juridisk_status">,
): EggMerking | null {
	const f = juridiskStatus(p);
	if (!f.vektklasse) return null;
	return { vektklasse: f.vektklasse, opprinnelsesland: f.opprinnelsesland };
}

export type OpprinnelseMerking = { opprinnelsesland: string };

/** Grønt/bær (og anbefalt-feltet for øvrige kategorier). */
export function opprinnelseMerking(
	p: Pick<ProduktRad, "juridisk_status">,
): OpprinnelseMerking | null {
	const f = juridiskStatus(p);
	if (!f.opprinnelsesland) return null;
	return { opprinnelsesland: f.opprinnelsesland };
}
