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
	ANGRERETT_STATUSER,
	type AngrerettStatus,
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

// ------------------------------------------------------------------
// Angrerett per vare (WEB-T35, juridisk funn #12 / notat N1).
//
// Rettsgrunnlag (angrerettloven LOV-2014-06-20-27 — lovtekst LEST 2026-06-11
// fra kanonisk speil av lovdata.no/pro, canonical hash
// sha256:0259b0ae82438014826a9795bbba907286652f7f31fb0ead090c1f51f92bf245):
//
//   § 20 (1): «Forbrukeren har rett til å gå fra avtalen (angrerett) ved å
//             gi melding til den næringsdrivende før utløpet av angre-
//             fristen, jf. § 21.»  — hovedregelen.
//   § 21 (1): «Angrefristen utløper 14 dager fra … den dag forbrukeren får
//             varen i fysisk besittelse.»  — fristen.
//   § 22 b:   angreretten gjelder ikke avtaler om «levering av varer som
//             forringes eller raskt går ut på dato» — ferskvareunntaket.
//   § 8 (1) k: «dersom avtalen omfattes av unntakene fra angrerett i § 22,
//             skal det opplyses om dette» — FØR avtaleinngåelse; N1 pkt. 3:
//             per ordrelinje (konservativ linje, opplys alltid).
//   § 3:      loven «kan ikke fravikes ved avtale til ulempe for en
//             forbruker» — ufravikelig.
//
// §5-REGELEN (vilkår pkt. 5 + N1 + BESLUTNINGSLISTE funn #12, målt mot de
// faktiske produktene i Postgres-seeden 2026-06-11):
//
//   FERSKVARE-DEFAULT (unntatt, § 22 b — varens ART er at den forringes/
//   raskt går ut på dato; regjeringens angrerettveileder pkt. 16.3 via N1:
//   gjelder selv om varen ennå ikke er forringet):
//     gronnsaker, frukt_baer  (vilkår §5 navngir «grønnsaker, frukt»)
//     fisk_sjomat, kjott      (ferske animalske varer; vilkår §5: «kjøtt»)
//     meieri_ost              (vilkår §5: «meieri»)
//     egg                     (ferskt animalsk produkt med begrenset
//                              holdbarhet etter sin art)
//     reddet_mat              (per definisjon «raskt går ut på dato» —
//                              seedvarene: «kort dato», «gårsdagens»)
//
//   ANGRERETT-DEFAULT (14 dager, §§ 20–21 — hovedregelen):
//     honning, syltetoy_konserves  (lagringsstabile etter sin art; vilkår
//                                   §5 navngir honning; BESLUTNINGSLISTE:
//                                   lagringsstabilt KAN ikke unntas, § 3)
//     bakst_korn, drikke, palegg_spekevarer, urter_krydder
//       — kategoriene ROMMER BEGGE (seed: «Hvetemel»/«Surdeigsbrød»,
//         «Solbærsaft»/«Kaldpresset gulrot-ingefær», «Fenalår»/«Leverpostei
//         fersk», «Timian tørket»/«Basilikum fersk»). Defaulten er hoved-
//         regelen (angrerett): å GI angrerett der § 22 b kunne vært påberopt
//         er alltid lovlig (mer enn lovens minimum); å NEKTE angrerett på en
//         lagringsstabil vare bryter § 3. Den ferske varianten merkes
//         unntatt via per-produkt-override i juridisk_status (T31-jsonb).
//
//   parti.holdbarhet brukes IKKE som avledningsgrunnlag: § 22 b knytter
//   unntaket til varens art, ikke datostempelet, og seedens holdbarhet er
//   uniform (samme dato for alle kategorier) — et ærlig avledningsgrunnlag
//   er kategori + dokumentert override, aldri støy.
// ------------------------------------------------------------------

/** Kategorier der varens ART utløser § 22 b-unntaket (se regelblokken over). */
export const FERSKVARE_KATEGORIER: readonly Kategori[] = [
	"gronnsaker",
	"frukt_baer",
	"egg",
	"fisk_sjomat",
	"kjott",
	"meieri_ost",
	"reddet_mat",
] as const;

/**
 * Kanoniske merketekster (§ 8 (1) k-opplysningen) — én kilde for produktside,
 * kasse, e-postbekreftelse og verify. Ordlyden «Ingen angrerett — ferskvare»
 * er den vilkår §5 lover at varen er merket med.
 */
export const ANGRERETT_ETIKETT: Record<AngrerettStatus, string> = {
	unntatt_ferskvare: "Ingen angrerett — ferskvare",
	angrerett_14_dager: "14 dagers angrerett",
};

/** Kort forklaring til merket (vilkår §5-språket) — vises sammen med
 *  etiketten, aldri i stedet for den. */
export const ANGRERETT_FORKLARING: Record<AngrerettStatus, string> = {
	unntatt_ferskvare:
		"Varen forringes eller går raskt ut på dato — kjøpet er endelig når du bekrefter bestillingen (angrerettloven § 22 b).",
	angrerett_14_dager:
		"Du kan angre uten begrunnelse i 14 dager fra du mottar varen (angrerettloven §§ 20–21).",
};

/**
 * Angrerett-status for en vare: per-produkt-override i juridisk_status
 * (jsonb, T31) vinner når den er en gyldig status; ellers kategori-default
 * etter §5-regelen over. Deterministisk og total — alle kategorier har en
 * dokumentert default, ukjent/ugyldig override ignoreres (defaulten er da
 * den dokumenterbare sannheten, aldri et gjett).
 */
export function angrerettStatus(
	kategori: Kategori,
	override?: string | null,
): AngrerettStatus {
	if (
		typeof override === "string" &&
		(ANGRERETT_STATUSER as readonly string[]).includes(override)
	) {
		return override as AngrerettStatus;
	}
	return FERSKVARE_KATEGORIER.includes(kategori)
		? "unntatt_ferskvare"
		: "angrerett_14_dager";
}

/**
 * Rad-form (samme lesevei som visningen, jf. validerJuridiskStatus):
 * override leses ut av produkt.juridisk_status via den typede aksessoren.
 */
export function angrerettForProdukt(
	p: Pick<ProduktRad, "juridisk_status"> & { kategori: Kategori },
): AngrerettStatus {
	return angrerettStatus(p.kategori, juridiskStatus(p).angrerett);
}
