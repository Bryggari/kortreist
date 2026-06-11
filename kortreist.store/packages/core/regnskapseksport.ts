// regnskapseksport.ts — WEB-T24: mapping ordrelinjer → bilagsstruktur →
// eksportfiler (CSV / SAF-T Financial / EHF) for ÉN produsent og én periode.
//
// Kanon §7: inntektsmekanikk beregnes PER ORDRELINJE — `selger_av_rekord`
// avgjør rollen (produsent = agent: produsenten er selger og take-rate er
// Kortreists provisjon; kortreist = prinsipal: Kortreist er selger på ukurant
// kjøpt på spread). MVA per linjetype: vare 15 %, tjeneste (levering/
// provisjon) 25 %. Kanon §9: Kortreist fører IKKE regnskap — dette er
// BONDENS DATAGRUNNLAG for eget regnskapssystem (Visma/Tripletex/Fiken),
// nivå 1 = nedlastbar fil. Kanon §3 Salgsbilag: utsteder følger
// selger_av_rekord; EHF (B2B) utstedes av selger-av-rekord (§14-R4).
//
// Ren modul: ingen DB-/web-avhengigheter. Kanalene (web i dag, app senere)
// henter radene under RLS + eierskapsfilter og kaller funksjonene her.
//
// KILDEFORANKRING (formatene er verifisert mot kildedokumentene 2026-06-11,
// ikke gjengitt fra hukommelse):
//
// SAF-T Financial v1.30 (gjeldende; v1.40 obligatorisk først 1.1.2027 per
// skatteetaten.no/.../saf-t-regnskap/dokumentasjon/):
//   - XSD: github.com/Skatteetaten/saf-t →
//     SAF-T_Financial_1.3/Norwegian_SAF-T_Financial_Schema_v_1.30.xsd
//     (namespace urn:StandardAuditFile-Taxation-Financial:NO; rotelement
//     AuditFile{Header, MasterFiles?, GeneralLedgerEntries?}; Header krever
//     AuditFileVersion/AuditFileCountry/AuditFileDateCreated/
//     SoftwareCompanyName/SoftwareID/SoftwareVersion/Company/
//     DefaultCurrencyCode/SelectionCriteria + TaxAccountingBasis="A";
//     Company krever RegistrationNumber, Name og minst én Contact med
//     ContactPerson{FirstName,LastName}; Account krever AccountID/
//     AccountDescription/GroupingCategory/GroupingCode/AccountType="GL" +
//     Opening-/ClosingBalance-valg; TaxTableEntry{TaxType="MVA",
//     Description="Merverdiavgift", TaxCodeDetails{TaxCode, TaxPercentage,
//     Country, StandardTaxCode, BaseRate}}; Transaction-linjer har
//     RecordID/AccountID/Description + Debit-|CreditAmount{Amount} +
//     TaxInformation{TaxType="MVA", TaxCode, TaxPercentage,
//     Debit-|CreditTaxAmount}).
//   - Standardiserte mva-koder: github.com/Skatteetaten/saf-t →
//     "Standard Tax Codes/CSV/Standard_Tax_Codes.csv":
//       kode 3  = «Utgående merverdiavgift … Regular rate» (alminnelig 25 %)
//       kode 31 = «Utgående merverdiavgift … Reduced rate, middle»
//                 (redusert sats middels = næringsmidler 15 %)
//       kode 1  = «Fradragsberettiget innenlands inngående merverdiavgift …
//                 Regular rate» (inngående 25 %)
//   - Kontogruppering: github.com/Skatteetaten/saf-t →
//     "Grouping Category Code/CSV/RF-1175_Grouping_Category_Code.csv"
//     (Næringsoppgave 1): 1500 «Kundefordringer», 3000 «Salgsinntekt og
//     uttak, avgiftspliktig», 7295 «Provisjonskostnad», 2740 «Oppgjørskonto
//     merverdiavgift».
//
// EHF / Peppol BIS Billing 3.0 (anskaffelser.dev/postaward/g3/spec/billing-3.0/
// → docs.peppol.eu/poacc/billing/3.0/):
//   - CustomizationID (PEPPOL-EN16931-R004):
//     urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0
//   - ProfileID (PEPPOL-EN16931-R007):
//     urn:fdc:peppol.eu:2017:poacc:billing:01:1.0
//   - UBL-namespaces (offisielt eksempel, github.com/OpenPEPPOL/
//     peppol-bis-invoice-3 rules/examples): Invoice-2 /
//     CommonAggregateComponents-2 / CommonBasicComponents-2.
//   - Mva-kategori UNCL5305-subset: «S» (Standard rate) brukes for ALLE
//     positive satser med cbc:Percent (ingen egen kode for redusert sats).
//   - EAS-kode 0192 = Enhetsregisteret (norsk orgnr) for EndpointID.
//   - InvoicedQuantity@unitCode: UN/ECE Rec 20 (KGM/LTR/H87; C62 = «one»).
//
// CSV: «avtalt skjema» er definert her (CSV_KOLONNER) og er kontrakten
// verify-WEB-T24 håndhever: semikolon-separert, UTF-8 uten BOM,
// desimalKOMMA i tallfelt, ISO-datoer (YYYY-MM-DD).

import type { Linjetype, SelgerAvRekord } from "./domene";

// ------------------------------------------------------------------
// Inn-typer (rå rader, hentet av kanalen under RLS + eierskapsfilter)
// ------------------------------------------------------------------

/** Én av produsentens egne varelinjer (ordrelinje med produsent_id = egen). */
export type EksportVarelinje = {
	ordrelinjeId: string;
	ordreId: string;
	ordreStatus: string;
	ordreType: "b2c" | "b2b";
	/** ordre.opprettet (settes av ordre_betalt_hendelse_b ved betaling). */
	ordreOpprettet: string;
	b2bAvtaleId: string | null;
	linjetype: Linjetype;
	selgerAvRekord: SelgerAvRekord;
	/** Desimalform fra DB-consten (0.150 vare | 0.250 tjeneste). */
	mvaSats: number;
	mengde: number;
	refundertMengde: number;
	/** Enhetspris EKS. mva (ordrelinje.enhetspris = parti.pris_grunnlag). */
	enhetspris: number;
	takeRateBelop: number | null;
	spreadBelop: number | null;
	produktNavn: string | null;
	enhet: string | null;
	sporingsId: string | null;
};

export type EksportProdusent = {
	id: string;
	navn: string;
	orgnr: string | null;
	kontaktperson: string | null;
	epost: string | null;
	sted: string | null;
};

/** Inklusiv datoperiode, ISO-datoer (YYYY-MM-DD). */
export type EksportPeriode = { fra: string; til: string };

// ------------------------------------------------------------------
// Bilagsmodell (ut av mappingen, inn i filgeneratorene)
// ------------------------------------------------------------------

export type Bilagsrad = {
	/** 'vare' = produsentens varelinje; 'provisjon' = Kortreists take-rate
	 *  på agent-linjen (tjeneste 25 %, bondens kostnadsside, §7). */
	linjetype: "vare" | "provisjon";
	kildeOrdrelinjeId: string;
	selgerAvRekord: SelgerAvRekord;
	/** agent = produsenten er selger av rekord; prinsipal = Kortreist. */
	rolle: "agent" | "prinsipal";
	beskrivelse: string;
	sporingsId: string | null;
	mengde: number | null;
	enhet: string | null;
	nettoOre: number;
	mvaOre: number;
	bruttoOre: number;
	mvaProsent: number;
	/** SAF-T standard mva-kode for raden sett fra BONDENS regnskap:
	 *  agent-vare → '31' (utgående 15 %), provisjon → '1' (inngående 25 %).
	 *  Prinsipal-vare → '' (Kortreist er selger og bokfører sitt eget salg —
	 *  raden er med som merket datagrunnlag, ikke bondens utgående mva). */
	saftMvaKode: string;
	konto: string;
	kontonavn: string;
	takeRateOre: number | null;
	spreadOre: number | null;
};

export type Ordrebilag = {
	ordreId: string;
	ordreStatus: string;
	ordreType: "b2c" | "b2b";
	b2bAvtaleId: string | null;
	/** Bilagsdato = dato-delen av ordre.opprettet (Hendelse B-tidspunktet). */
	bilagsdato: string;
	opprettet: string;
	rader: Bilagsrad[];
};

export type Bilagstotaler = {
	vareNettoOre: number;
	vareMvaOre: number;
	vareBruttoOre: number;
	agentVareNettoOre: number;
	prinsipalVareNettoOre: number;
	provisjonNettoOre: number;
	provisjonMvaOre: number;
	provisjonBruttoOre: number;
};

export type Bilagsgrunnlag = {
	produsent: EksportProdusent;
	periode: EksportPeriode;
	bilag: Ordrebilag[];
	totaler: Bilagstotaler;
};

// ------------------------------------------------------------------
// Konstanter (kildeforankret — se filhodet)
// ------------------------------------------------------------------

/** Skatteetatens standardiserte mva-koder, UTGÅENDE, per DB-sats. */
export const SAFT_MVAKODE_UTGAAENDE: Readonly<Record<string, string>> = {
	"0.150": "31", // Utgående mva, redusert sats middels (næringsmidler 15 %)
	"0.250": "3", // Utgående mva, alminnelig sats (25 %)
};

/** Fradragsberettiget innenlands inngående mva, alminnelig sats (kode 1). */
export const SAFT_MVAKODE_INNGAAENDE_ALMINNELIG = "1";

/** Kontoreferanser fra Skatteetatens RF-1175-kodeliste (Næringsoppgave 1). */
export const KONTO = {
	kundefordringer: { id: "1500", navn: "Kundefordringer" },
	salg: { id: "3000", navn: "Salgsinntekt og uttak, avgiftspliktig" },
	provisjon: { id: "7295", navn: "Provisjonskostnad" },
	mva: { id: "2740", navn: "Oppgjørskonto merverdiavgift" },
} as const;

/** Avtalt CSV-skjema (kontrakten verify-WEB-T24 håndhever). */
export const CSV_KOLONNER = [
	"bilagsdato",
	"ordre_id",
	"ordre_status",
	"ordre_type",
	"kilde_ordrelinje_id",
	"linjetype",
	"selger_av_rekord",
	"rolle",
	"beskrivelse",
	"sporings_id",
	"mengde",
	"enhet",
	"netto_belop",
	"mva_prosent",
	"saft_mva_kode",
	"mva_belop",
	"brutto_belop",
	"konto",
	"kontonavn",
	"take_rate_belop",
	"spread_belop",
] as const;

export const EHF_CUSTOMIZATION_ID =
	"urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0";
export const EHF_PROFILE_ID = "urn:fdc:peppol.eu:2017:poacc:billing:01:1.0";

/** produkt.enhet → UN/ECE Rec 20-kode (KGM kilogram, LTR liter, H87 stykk). */
const UNECE_ENHET: Readonly<Record<string, string>> = {
	kg: "KGM",
	l: "LTR",
	stk: "H87",
	g: "GRM",
	ml: "MLT",
};
const UNECE_FALLBACK = "C62"; // «one» — dokumentasjonens eksempelkode

// ------------------------------------------------------------------
// Desimaltrygg beløpsregning (heltallsøre — paritet med Postgres numeric)
// ------------------------------------------------------------------

/** Halv-opp-avrunding av n/d for ikke-negative heltall (== numeric round). */
function divRund(n: number, d: number): number {
	return Math.floor((n + d / 2) / d);
}

/** Beløp (maks 2 des, numeric(12,2)) → heltallsøre. */
function tilOre(belop: number): number {
	return Math.round(belop * 100);
}

/** Øre → desimalstreng med punktum (XML-beløp). */
export function oreTilXml(ore: number): string {
	const negativ = ore < 0;
	const abs = Math.abs(ore);
	const kr = Math.floor(abs / 100);
	const rest = String(abs % 100).padStart(2, "0");
	return `${negativ ? "-" : ""}${kr}.${rest}`;
}

/** Øre → desimalstreng med komma (CSV, norsk konvensjon). */
function oreTilCsv(ore: number): string {
	return oreTilXml(ore).replace(".", ",");
}

/**
 * netto-øre for en varelinje: enhetspris(2 des) × effektiv mengde(3 des),
 * avrundet til 2 des — identisk med round(enhetspris * mengde_eff, 2) i
 * Postgres numeric (halv-opp for positive beløp).
 */
function nettoOreForLinje(
	enhetspris: number,
	mengde: number,
	refundertMengde: number,
): number {
	const orepris = tilOre(enhetspris);
	const mengdeE3 = Math.max(
		0,
		Math.round(mengde * 1000) - Math.round(refundertMengde * 1000),
	);
	return divRund(orepris * mengdeE3, 1000);
}

/** mva-øre = netto-øre × sats (0.150/0.250), avrundet til hele øre. */
function mvaOreForNetto(nettoOre: number, mvaSats: number): number {
	const satsE3 = Math.round(mvaSats * 1000);
	return divRund(nettoOre * satsE3, 1000);
}

/** Proporsjonal andel ved delrefusjon (take/spread per §14-R6). */
function andelOre(
	belop: number | null,
	mengde: number,
	refundertMengde: number,
): number | null {
	if (belop === null) return null;
	const heleOre = tilOre(belop);
	const mengdeE3 = Math.round(mengde * 1000);
	if (mengdeE3 <= 0) return 0;
	const effE3 = Math.max(0, mengdeE3 - Math.round(refundertMengde * 1000));
	if (effE3 === mengdeE3) return heleOre;
	return divRund(heleOre * effE3, mengdeE3);
}

// ------------------------------------------------------------------
// Mapping: varelinjer → bilagsstruktur
// ------------------------------------------------------------------

/**
 * Bygger bilagsgrunnlaget for én produsent og én periode fra produsentens
 * egne varelinjer (RLS-utvalget). Per varelinje:
 *  - én 'vare'-rad (netto/mva 15 %/brutto, agent-/prinsipal-merking fra
 *    selger_av_rekord ordrett),
 *  - hvis agent-linjen bærer take_rate_belop > 0: én 'provisjon'-rad
 *    (Kortreists tjeneste, 25 % mva — bondens kostnadsside, §7/0007).
 */
export function byggBilagsgrunnlag(
	linjer: EksportVarelinje[],
	produsent: EksportProdusent,
	periode: EksportPeriode,
): Bilagsgrunnlag {
	const perOrdre = new Map<string, Ordrebilag>();
	const totaler: Bilagstotaler = {
		vareNettoOre: 0,
		vareMvaOre: 0,
		vareBruttoOre: 0,
		agentVareNettoOre: 0,
		prinsipalVareNettoOre: 0,
		provisjonNettoOre: 0,
		provisjonMvaOre: 0,
		provisjonBruttoOre: 0,
	};

	const sortert = [...linjer].sort(
		(a, b) =>
			a.ordreOpprettet.localeCompare(b.ordreOpprettet) ||
			a.ordreId.localeCompare(b.ordreId) ||
			a.ordrelinjeId.localeCompare(b.ordrelinjeId),
	);

	for (const linje of sortert) {
		let bilag = perOrdre.get(linje.ordreId);
		if (!bilag) {
			bilag = {
				ordreId: linje.ordreId,
				ordreStatus: linje.ordreStatus,
				ordreType: linje.ordreType,
				b2bAvtaleId: linje.b2bAvtaleId,
				bilagsdato: linje.ordreOpprettet.slice(0, 10),
				opprettet: linje.ordreOpprettet,
				rader: [],
			};
			perOrdre.set(linje.ordreId, bilag);
		}

		const erAgent = linje.selgerAvRekord === "produsent";
		const nettoOre = nettoOreForLinje(
			linje.enhetspris,
			linje.mengde,
			linje.refundertMengde,
		);
		const mvaOre = mvaOreForNetto(nettoOre, linje.mvaSats);
		const takeOre = andelOre(
			linje.takeRateBelop,
			linje.mengde,
			linje.refundertMengde,
		);
		const spreadOre = andelOre(
			linje.spreadBelop,
			linje.mengde,
			linje.refundertMengde,
		);
		const mvaProsent = Math.round(linje.mvaSats * 100);

		bilag.rader.push({
			linjetype: "vare",
			kildeOrdrelinjeId: linje.ordrelinjeId,
			selgerAvRekord: linje.selgerAvRekord,
			rolle: erAgent ? "agent" : "prinsipal",
			beskrivelse: erAgent
				? `Salg: ${linje.produktNavn ?? "vare"}`
				: `Kortreist-salg (prinsipal, spread): ${linje.produktNavn ?? "vare"}`,
			sporingsId: linje.sporingsId,
			mengde: Math.max(0, linje.mengde - linje.refundertMengde),
			enhet: linje.enhet,
			nettoOre,
			mvaOre,
			bruttoOre: nettoOre + mvaOre,
			mvaProsent,
			saftMvaKode: erAgent
				? (SAFT_MVAKODE_UTGAAENDE[linje.mvaSats.toFixed(3)] ?? "")
				: "",
			konto: erAgent ? KONTO.salg.id : "",
			kontonavn: erAgent ? KONTO.salg.navn : "",
			takeRateOre: takeOre,
			spreadOre,
		});
		totaler.vareNettoOre += nettoOre;
		totaler.vareMvaOre += mvaOre;
		totaler.vareBruttoOre += nettoOre + mvaOre;
		if (erAgent) totaler.agentVareNettoOre += nettoOre;
		else totaler.prinsipalVareNettoOre += nettoOre;

		// Take-rate = Kortreists provisjon på agent-salget: tjeneste 25 % mva
		// (§7-matrisen; 0007 fakturerer den som provisjonslinje m/ 0.250).
		if (erAgent && takeOre !== null && takeOre > 0) {
			const provMvaOre = mvaOreForNetto(takeOre, 0.25);
			bilag.rader.push({
				linjetype: "provisjon",
				kildeOrdrelinjeId: linje.ordrelinjeId,
				selgerAvRekord: "kortreist",
				rolle: "prinsipal",
				beskrivelse: `Kortreist-provisjon (take-rate): ${linje.produktNavn ?? "vare"}`,
				sporingsId: linje.sporingsId,
				mengde: null,
				enhet: null,
				nettoOre: takeOre,
				mvaOre: provMvaOre,
				bruttoOre: takeOre + provMvaOre,
				mvaProsent: 25,
				saftMvaKode: SAFT_MVAKODE_INNGAAENDE_ALMINNELIG,
				konto: KONTO.provisjon.id,
				kontonavn: KONTO.provisjon.navn,
				takeRateOre: null,
				spreadOre: null,
			});
			totaler.provisjonNettoOre += takeOre;
			totaler.provisjonMvaOre += provMvaOre;
			totaler.provisjonBruttoOre += takeOre + provMvaOre;
		}
	}

	return {
		produsent,
		periode,
		bilag: [...perOrdre.values()].sort(
			(a, b) =>
				a.opprettet.localeCompare(b.opprettet) ||
				a.ordreId.localeCompare(b.ordreId),
		),
		totaler,
	};
}

// ------------------------------------------------------------------
// CSV
// ------------------------------------------------------------------

function csvFelt(verdi: string): string {
	if (/[;"\n\r]/.test(verdi)) return `"${verdi.replace(/"/g, '""')}"`;
	return verdi;
}

/** Mengde (3 des) → norsk desimalstreng, f.eks. «2,000». */
function mengdeTilCsv(mengde: number | null): string {
	if (mengde === null) return "";
	return mengde.toFixed(3).replace(".", ",");
}

/** Hele eksporten som semikolon-separert CSV etter CSV_KOLONNER-skjemaet. */
export function tilCsv(grunnlag: Bilagsgrunnlag): string {
	const rader: string[] = [CSV_KOLONNER.join(";")];
	for (const bilag of grunnlag.bilag) {
		for (const rad of bilag.rader) {
			rader.push(
				[
					bilag.bilagsdato,
					bilag.ordreId,
					bilag.ordreStatus,
					bilag.ordreType,
					rad.kildeOrdrelinjeId,
					rad.linjetype,
					rad.selgerAvRekord,
					rad.rolle,
					csvFelt(rad.beskrivelse),
					rad.sporingsId ?? "",
					mengdeTilCsv(rad.mengde),
					rad.enhet ?? "",
					oreTilCsv(rad.nettoOre),
					String(rad.mvaProsent),
					rad.saftMvaKode,
					oreTilCsv(rad.mvaOre),
					oreTilCsv(rad.bruttoOre),
					rad.konto,
					csvFelt(rad.kontonavn),
					rad.takeRateOre === null ? "" : oreTilCsv(rad.takeRateOre),
					rad.spreadOre === null ? "" : oreTilCsv(rad.spreadOre),
				].join(";"),
			);
		}
	}
	return `${rader.join("\n")}\n`;
}

// ------------------------------------------------------------------
// XML-hjelpere
// ------------------------------------------------------------------

function x(verdi: string): string {
	return verdi
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

// ------------------------------------------------------------------
// SAF-T Financial v1.30
// ------------------------------------------------------------------

type GlLinje = {
	kontoId: string;
	beskrivelse: string;
	debetOre: number | null;
	kreditOre: number | null;
	mva: {
		kode: string;
		prosent: number;
		debetOre: number | null;
		kreditOre: number | null;
	} | null;
};

/**
 * GL-linjer (dobbel bokføring) for ett ordrebilag — KUN bondens egne
 * posteringer per §7: agent-varesalget (produsenten er selger av rekord) og
 * Kortreist-provisjonen som kostnad. Prinsipal-linjer bokfører Kortreist
 * selv (utsteder følger selger_av_rekord, kanon §3) og holdes utenfor GL —
 * de står merket i CSV-datagrunnlaget.
 */
function glLinjerForBilag(bilag: Ordrebilag): GlLinje[] {
	const linjer: GlLinje[] = [];
	const agentVare = bilag.rader.filter(
		(r) => r.linjetype === "vare" && r.rolle === "agent",
	);
	const provisjon = bilag.rader.filter((r) => r.linjetype === "provisjon");

	// Aggreger agent-salget per mva-prosent (varelinjer er 15 % per 0007,
	// men grupperingen tåler begge satsene i CHECK-constrainten).
	const perSats = new Map<
		number,
		{ nettoOre: number; mvaOre: number; kode: string }
	>();
	for (const rad of agentVare) {
		const e = perSats.get(rad.mvaProsent) ?? {
			nettoOre: 0,
			mvaOre: 0,
			kode: rad.saftMvaKode,
		};
		e.nettoOre += rad.nettoOre;
		e.mvaOre += rad.mvaOre;
		perSats.set(rad.mvaProsent, e);
	}

	for (const [prosent, sum] of [...perSats.entries()].sort(
		(a, b) => a[0] - b[0],
	)) {
		linjer.push({
			kontoId: KONTO.kundefordringer.id,
			beskrivelse: `Tilgode oppgjør, salg ${prosent} % mva`,
			debetOre: sum.nettoOre + sum.mvaOre,
			kreditOre: null,
			mva: null,
		});
		linjer.push({
			kontoId: KONTO.salg.id,
			beskrivelse: `Salgsinntekt, avgiftspliktig (${prosent} %)`,
			debetOre: null,
			kreditOre: sum.nettoOre,
			mva: {
				kode: sum.kode,
				prosent,
				debetOre: null,
				kreditOre: sum.mvaOre,
			},
		});
		linjer.push({
			kontoId: KONTO.mva.id,
			beskrivelse: `Utgående merverdiavgift ${prosent} %`,
			debetOre: null,
			kreditOre: sum.mvaOre,
			mva: null,
		});
	}

	let provNettoOre = 0;
	let provMvaOre = 0;
	for (const rad of provisjon) {
		provNettoOre += rad.nettoOre;
		provMvaOre += rad.mvaOre;
	}
	if (provNettoOre > 0) {
		linjer.push({
			kontoId: KONTO.provisjon.id,
			beskrivelse: "Kortreist-provisjon (take-rate)",
			debetOre: provNettoOre,
			kreditOre: null,
			mva: {
				kode: SAFT_MVAKODE_INNGAAENDE_ALMINNELIG,
				prosent: 25,
				debetOre: provMvaOre,
				kreditOre: null,
			},
		});
		linjer.push({
			kontoId: KONTO.mva.id,
			beskrivelse: "Inngående merverdiavgift 25 %",
			debetOre: provMvaOre,
			kreditOre: null,
			mva: null,
		});
		linjer.push({
			kontoId: KONTO.kundefordringer.id,
			beskrivelse: "Motregnet Kortreist-provisjon i oppgjør",
			debetOre: null,
			kreditOre: provNettoOre + provMvaOre,
			mva: null,
		});
	}
	return linjer;
}

/** ContactPerson-krav (XSD): For-/etternavn fra kontaktperson, ellers navn. */
function kontaktNavn(produsent: EksportProdusent): {
	fornavn: string;
	etternavn: string;
} {
	const kilde = (produsent.kontaktperson ?? produsent.navn).trim();
	const deler = kilde.split(/\s+/);
	if (deler.length === 1) return { fornavn: deler[0], etternavn: deler[0] };
	return {
		fornavn: deler.slice(0, -1).join(" "),
		etternavn: deler[deler.length - 1],
	};
}

/**
 * SAF-T Financial v1.30-fil (AuditFile) for grunnlaget. Velformet og bygget
 * mot Norwegian_SAF-T_Financial_Schema_v_1.30.xsd (se filhodet).
 */
export function tilSafT(grunnlag: Bilagsgrunnlag, generert: Date): string {
	const { produsent, periode } = grunnlag;
	const kontakt = kontaktNavn(produsent);
	const transaksjoner = grunnlag.bilag
		.map((bilag) => ({ bilag, linjer: glLinjerForBilag(bilag) }))
		.filter((t) => t.linjer.length > 0);

	let totalDebetOre = 0;
	let totalKreditOre = 0;
	const kontoBevegelse = new Map<string, number>(); // + debet / − kredit
	for (const t of transaksjoner) {
		for (const l of t.linjer) {
			totalDebetOre += l.debetOre ?? 0;
			totalKreditOre += l.kreditOre ?? 0;
			kontoBevegelse.set(
				l.kontoId,
				(kontoBevegelse.get(l.kontoId) ?? 0) +
					(l.debetOre ?? 0) -
					(l.kreditOre ?? 0),
			);
		}
		// Defensiv balansesjekk — et ubalansert bilag skal aldri eksporteres.
		const debet = t.linjer.reduce((s, l) => s + (l.debetOre ?? 0), 0);
		const kredit = t.linjer.reduce((s, l) => s + (l.kreditOre ?? 0), 0);
		if (debet !== kredit) {
			throw new Error(
				`Ubalansert bilag for ordre ${t.bilag.ordreId}: debet ${debet} ≠ kredit ${kredit} (øre)`,
			);
		}
	}

	const kontoer = [
		KONTO.kundefordringer,
		KONTO.salg,
		KONTO.provisjon,
		KONTO.mva,
	];

	const ut: string[] = [];
	ut.push('<?xml version="1.0" encoding="UTF-8"?>');
	ut.push('<AuditFile xmlns="urn:StandardAuditFile-Taxation-Financial:NO">');
	ut.push("  <Header>");
	ut.push("    <AuditFileVersion>1.30</AuditFileVersion>");
	ut.push("    <AuditFileCountry>NO</AuditFileCountry>");
	ut.push(
		`    <AuditFileDateCreated>${generert.toISOString().slice(0, 10)}</AuditFileDateCreated>`,
	);
	ut.push("    <SoftwareCompanyName>Kortreist</SoftwareCompanyName>");
	ut.push("    <SoftwareID>kortreist-regnskapseksport</SoftwareID>");
	ut.push("    <SoftwareVersion>1.0</SoftwareVersion>");
	ut.push("    <Company>");
	// RegistrationNumber er obligatorisk (XSD, SAFmiddle1textType maks 35
	// tegn). Mangler orgnr i profilen brukes produsentens interne id som
	// referanse (uuid uten bindestreker = 32 tegn; datagrunnlag, dokumentert).
	ut.push(
		`      <RegistrationNumber>${x(produsent.orgnr ?? produsent.id.replace(/-/g, ""))}</RegistrationNumber>`,
	);
	ut.push(`      <Name>${x(produsent.navn)}</Name>`);
	ut.push("      <Contact>");
	ut.push("        <ContactPerson>");
	ut.push(`          <FirstName>${x(kontakt.fornavn)}</FirstName>`);
	ut.push(`          <LastName>${x(kontakt.etternavn)}</LastName>`);
	ut.push("        </ContactPerson>");
	if (produsent.epost) {
		ut.push(`        <Email>${x(produsent.epost)}</Email>`);
	}
	ut.push("      </Contact>");
	ut.push("    </Company>");
	ut.push("    <DefaultCurrencyCode>NOK</DefaultCurrencyCode>");
	ut.push("    <SelectionCriteria>");
	ut.push(`      <SelectionStartDate>${x(periode.fra)}</SelectionStartDate>`);
	ut.push(`      <SelectionEndDate>${x(periode.til)}</SelectionEndDate>`);
	ut.push("    </SelectionCriteria>");
	ut.push("    <TaxAccountingBasis>A</TaxAccountingBasis>");
	ut.push("  </Header>");
	ut.push("  <MasterFiles>");
	ut.push("    <GeneralLedgerAccounts>");
	for (const konto of kontoer) {
		const bevegelse = kontoBevegelse.get(konto.id) ?? 0;
		ut.push("      <Account>");
		ut.push(`        <AccountID>${konto.id}</AccountID>`);
		ut.push(
			`        <AccountDescription>${x(konto.navn)}</AccountDescription>`,
		);
		ut.push("        <GroupingCategory>RF-1175</GroupingCategory>");
		ut.push(`        <GroupingCode>${konto.id}</GroupingCode>`);
		ut.push("        <AccountType>GL</AccountType>");
		// Eksporten er periodens salgsgrunnlag, ikke fullt regnskap: åpning 0,
		// utgående balanse = periodens bevegelse.
		ut.push("        <OpeningDebitBalance>0.00</OpeningDebitBalance>");
		if (bevegelse >= 0) {
			ut.push(
				`        <ClosingDebitBalance>${oreTilXml(bevegelse)}</ClosingDebitBalance>`,
			);
		} else {
			ut.push(
				`        <ClosingCreditBalance>${oreTilXml(-bevegelse)}</ClosingCreditBalance>`,
			);
		}
		ut.push("      </Account>");
	}
	ut.push("    </GeneralLedgerAccounts>");
	ut.push("    <TaxTable>");
	ut.push("      <TaxTableEntry>");
	ut.push("        <TaxType>MVA</TaxType>");
	ut.push("        <Description>Merverdiavgift</Description>");
	for (const [kode, prosent, beskrivelse] of [
		[
			"31",
			15,
			"Utgående merverdiavgift, redusert sats middels (næringsmidler)",
		],
		["3", 25, "Utgående merverdiavgift, alminnelig sats"],
		[
			"1",
			25,
			"Fradragsberettiget innenlands inngående merverdiavgift, alminnelig sats",
		],
	] as const) {
		ut.push("        <TaxCodeDetails>");
		ut.push(`          <TaxCode>${kode}</TaxCode>`);
		ut.push(`          <Description>${x(beskrivelse)}</Description>`);
		ut.push(`          <TaxPercentage>${prosent}</TaxPercentage>`);
		ut.push("          <Country>NO</Country>");
		ut.push(`          <StandardTaxCode>${kode}</StandardTaxCode>`);
		ut.push("          <BaseRate>100</BaseRate>");
		ut.push("        </TaxCodeDetails>");
	}
	ut.push("      </TaxTableEntry>");
	ut.push("    </TaxTable>");
	ut.push("  </MasterFiles>");
	ut.push("  <GeneralLedgerEntries>");
	ut.push(`    <NumberOfEntries>${transaksjoner.length}</NumberOfEntries>`);
	ut.push(`    <TotalDebit>${oreTilXml(totalDebetOre)}</TotalDebit>`);
	ut.push(`    <TotalCredit>${oreTilXml(totalKreditOre)}</TotalCredit>`);
	ut.push("    <Journal>");
	ut.push("      <JournalID>KORTREIST</JournalID>");
	ut.push(
		"      <Description>Salg formidlet via Kortreist (agent-linjer + provisjon)</Description>",
	);
	ut.push("      <Type>GL</Type>");
	for (const t of transaksjoner) {
		const dato = t.bilag.bilagsdato;
		const [aar, maaned] = [dato.slice(0, 4), dato.slice(5, 7)];
		ut.push("      <Transaction>");
		ut.push(`        <TransactionID>${x(t.bilag.ordreId)}</TransactionID>`);
		ut.push(`        <Period>${Number(maaned)}</Period>`);
		ut.push(`        <PeriodYear>${aar}</PeriodYear>`);
		ut.push(`        <TransactionDate>${dato}</TransactionDate>`);
		ut.push(
			`        <Description>${x(`Ordre ${t.bilag.ordreId} (${t.bilag.ordreType})`)}</Description>`,
		);
		ut.push(`        <SystemEntryDate>${dato}</SystemEntryDate>`);
		ut.push(`        <GLPostingDate>${dato}</GLPostingDate>`);
		let recordId = 0;
		for (const l of t.linjer) {
			recordId += 1;
			ut.push("        <Line>");
			ut.push(`          <RecordID>${recordId}</RecordID>`);
			ut.push(`          <AccountID>${l.kontoId}</AccountID>`);
			ut.push(`          <Description>${x(l.beskrivelse)}</Description>`);
			if (l.debetOre !== null) {
				ut.push("          <DebitAmount>");
				ut.push(`            <Amount>${oreTilXml(l.debetOre)}</Amount>`);
				ut.push("          </DebitAmount>");
			} else {
				ut.push("          <CreditAmount>");
				ut.push(`            <Amount>${oreTilXml(l.kreditOre ?? 0)}</Amount>`);
				ut.push("          </CreditAmount>");
			}
			if (l.mva) {
				ut.push("          <TaxInformation>");
				ut.push("            <TaxType>MVA</TaxType>");
				ut.push(`            <TaxCode>${l.mva.kode}</TaxCode>`);
				ut.push(`            <TaxPercentage>${l.mva.prosent}</TaxPercentage>`);
				if (l.mva.debetOre !== null) {
					ut.push("            <DebitTaxAmount>");
					ut.push(
						`              <Amount>${oreTilXml(l.mva.debetOre)}</Amount>`,
					);
					ut.push("            </DebitTaxAmount>");
				} else {
					ut.push("            <CreditTaxAmount>");
					ut.push(
						`              <Amount>${oreTilXml(l.mva.kreditOre ?? 0)}</Amount>`,
					);
					ut.push("            </CreditTaxAmount>");
				}
				ut.push("          </TaxInformation>");
			}
			ut.push("        </Line>");
		}
		ut.push("      </Transaction>");
	}
	ut.push("    </Journal>");
	ut.push("  </GeneralLedgerEntries>");
	ut.push("</AuditFile>");
	return `${ut.join("\n")}\n`;
}

// ------------------------------------------------------------------
// EHF (Peppol BIS Billing 3.0, UBL Invoice) — kun B2B-ordrer
// ------------------------------------------------------------------

/** B2B-ordrebilag i grunnlaget der produsenten har agent-linjer å fakturere. */
export function ehfKlareBilag(grunnlag: Bilagsgrunnlag): Ordrebilag[] {
	return grunnlag.bilag.filter(
		(b) =>
			b.ordreType === "b2b" &&
			b.rader.some((r) => r.linjetype === "vare" && r.rolle === "agent"),
	);
}

/**
 * EHF-faktura (UBL Invoice, Peppol BIS Billing 3.0) for ÉN B2B-ordre.
 * Utstedes av selger-av-rekord (§14-R4): fakturalinjene er produsentens
 * AGENT-varelinjer. Kortreists leverings-/provisjonslinjer fakturerer
 * Kortreist selv og er IKKE med i produsentens faktura.
 *
 * Kjøperidentiteten i basen er i dag kun ordre.b2b_avtale_id (avtaleregister
 * er W7) — den bæres som BuyerReference + kjøper-partsreferanse. Returnerer
 * null hvis ordren ikke er B2B eller mangler agent-linjer.
 */
export function tilEhf(
	grunnlag: Bilagsgrunnlag,
	ordreId: string,
): string | null {
	const bilag = grunnlag.bilag.find((b) => b.ordreId === ordreId);
	if (!bilag || bilag.ordreType !== "b2b") return null;
	const linjer = bilag.rader.filter(
		(r) => r.linjetype === "vare" && r.rolle === "agent",
	);
	if (linjer.length === 0) return null;

	const { produsent } = grunnlag;
	const kjoperRef = bilag.b2bAvtaleId ?? bilag.ordreId;

	// Grupper mva per (kategori S, prosent) — UNCL5305-subsettet har ingen
	// egen kode for redusert sats; «S» + Percent dekker 15 og 25.
	const perSats = new Map<number, { nettoOre: number; mvaOre: number }>();
	let nettoOre = 0;
	let mvaOre = 0;
	for (const rad of linjer) {
		const e = perSats.get(rad.mvaProsent) ?? { nettoOre: 0, mvaOre: 0 };
		e.nettoOre += rad.nettoOre;
		e.mvaOre += rad.mvaOre;
		perSats.set(rad.mvaProsent, e);
		nettoOre += rad.nettoOre;
		mvaOre += rad.mvaOre;
	}

	const ut: string[] = [];
	ut.push('<?xml version="1.0" encoding="UTF-8"?>');
	ut.push(
		'<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"',
	);
	ut.push(
		'    xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2"',
	);
	ut.push(
		'    xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">',
	);
	ut.push(
		`  <cbc:CustomizationID>${EHF_CUSTOMIZATION_ID}</cbc:CustomizationID>`,
	);
	ut.push(`  <cbc:ProfileID>${EHF_PROFILE_ID}</cbc:ProfileID>`);
	ut.push(`  <cbc:ID>${x(bilag.ordreId)}</cbc:ID>`);
	ut.push(`  <cbc:IssueDate>${bilag.bilagsdato}</cbc:IssueDate>`);
	ut.push("  <cbc:InvoiceTypeCode>380</cbc:InvoiceTypeCode>");
	ut.push("  <cbc:DocumentCurrencyCode>NOK</cbc:DocumentCurrencyCode>");
	ut.push(`  <cbc:BuyerReference>${x(kjoperRef)}</cbc:BuyerReference>`);
	ut.push("  <cac:AccountingSupplierParty>");
	ut.push("    <cac:Party>");
	if (produsent.orgnr) {
		// EAS 0192 = Enhetsregisteret (norsk organisasjonsnummer).
		ut.push(
			`      <cbc:EndpointID schemeID="0192">${x(produsent.orgnr)}</cbc:EndpointID>`,
		);
	}
	ut.push("      <cac:PartyName>");
	ut.push(`        <cbc:Name>${x(produsent.navn)}</cbc:Name>`);
	ut.push("      </cac:PartyName>");
	ut.push("      <cac:PostalAddress>");
	if (produsent.sted) {
		ut.push(`        <cbc:CityName>${x(produsent.sted)}</cbc:CityName>`);
	}
	ut.push("        <cac:Country>");
	ut.push("          <cbc:IdentificationCode>NO</cbc:IdentificationCode>");
	ut.push("        </cac:Country>");
	ut.push("      </cac:PostalAddress>");
	if (produsent.orgnr) {
		ut.push("      <cac:PartyTaxScheme>");
		ut.push(
			`        <cbc:CompanyID>NO${x(produsent.orgnr)}MVA</cbc:CompanyID>`,
		);
		ut.push("        <cac:TaxScheme>");
		ut.push("          <cbc:ID>VAT</cbc:ID>");
		ut.push("        </cac:TaxScheme>");
		ut.push("      </cac:PartyTaxScheme>");
	}
	ut.push("      <cac:PartyLegalEntity>");
	ut.push(
		`        <cbc:RegistrationName>${x(produsent.navn)}</cbc:RegistrationName>`,
	);
	if (produsent.orgnr) {
		ut.push(
			`        <cbc:CompanyID schemeID="0192">${x(produsent.orgnr)}</cbc:CompanyID>`,
		);
	}
	ut.push("      </cac:PartyLegalEntity>");
	ut.push("    </cac:Party>");
	ut.push("  </cac:AccountingSupplierParty>");
	ut.push("  <cac:AccountingCustomerParty>");
	ut.push("    <cac:Party>");
	ut.push("      <cac:PartyIdentification>");
	ut.push(`        <cbc:ID>${x(kjoperRef)}</cbc:ID>`);
	ut.push("      </cac:PartyIdentification>");
	ut.push("      <cac:PartyName>");
	ut.push(`        <cbc:Name>${x(`B2B-avtale ${kjoperRef}`)}</cbc:Name>`);
	ut.push("      </cac:PartyName>");
	ut.push("      <cac:PostalAddress>");
	ut.push("        <cac:Country>");
	ut.push("          <cbc:IdentificationCode>NO</cbc:IdentificationCode>");
	ut.push("        </cac:Country>");
	ut.push("      </cac:PostalAddress>");
	ut.push("      <cac:PartyLegalEntity>");
	ut.push(
		`        <cbc:RegistrationName>${x(`B2B-avtale ${kjoperRef}`)}</cbc:RegistrationName>`,
	);
	ut.push("      </cac:PartyLegalEntity>");
	ut.push("    </cac:Party>");
	ut.push("  </cac:AccountingCustomerParty>");
	ut.push("  <cac:TaxTotal>");
	ut.push(
		`    <cbc:TaxAmount currencyID="NOK">${oreTilXml(mvaOre)}</cbc:TaxAmount>`,
	);
	for (const [prosent, sum] of [...perSats.entries()].sort(
		(a, b) => a[0] - b[0],
	)) {
		ut.push("    <cac:TaxSubtotal>");
		ut.push(
			`      <cbc:TaxableAmount currencyID="NOK">${oreTilXml(sum.nettoOre)}</cbc:TaxableAmount>`,
		);
		ut.push(
			`      <cbc:TaxAmount currencyID="NOK">${oreTilXml(sum.mvaOre)}</cbc:TaxAmount>`,
		);
		ut.push("      <cac:TaxCategory>");
		ut.push("        <cbc:ID>S</cbc:ID>");
		ut.push(`        <cbc:Percent>${prosent}</cbc:Percent>`);
		ut.push("        <cac:TaxScheme>");
		ut.push("          <cbc:ID>VAT</cbc:ID>");
		ut.push("        </cac:TaxScheme>");
		ut.push("      </cac:TaxCategory>");
		ut.push("    </cac:TaxSubtotal>");
	}
	ut.push("  </cac:TaxTotal>");
	ut.push("  <cac:LegalMonetaryTotal>");
	ut.push(
		`    <cbc:LineExtensionAmount currencyID="NOK">${oreTilXml(nettoOre)}</cbc:LineExtensionAmount>`,
	);
	ut.push(
		`    <cbc:TaxExclusiveAmount currencyID="NOK">${oreTilXml(nettoOre)}</cbc:TaxExclusiveAmount>`,
	);
	ut.push(
		`    <cbc:TaxInclusiveAmount currencyID="NOK">${oreTilXml(nettoOre + mvaOre)}</cbc:TaxInclusiveAmount>`,
	);
	ut.push(
		`    <cbc:PayableAmount currencyID="NOK">${oreTilXml(nettoOre + mvaOre)}</cbc:PayableAmount>`,
	);
	ut.push("  </cac:LegalMonetaryTotal>");
	let linjeId = 0;
	for (const rad of linjer) {
		linjeId += 1;
		const unitCode = (rad.enhet && UNECE_ENHET[rad.enhet]) || UNECE_FALLBACK;
		const mengde = rad.mengde ?? 0;
		// PriceAmount = netto/mengde er ikke alltid eksakt — bruk DB-enhets-
		// prisen via netto/mengde i øre der mengden er 1, ellers netto/mengde
		// med 4 desimaler (UBL tillater >2 desimaler kun på PriceAmount).
		const prisPerEnhet =
			mengde > 0 ? (rad.nettoOre / 100 / mengde).toFixed(4) : "0.0000";
		ut.push("  <cac:InvoiceLine>");
		ut.push(`    <cbc:ID>${linjeId}</cbc:ID>`);
		ut.push(
			`    <cbc:InvoicedQuantity unitCode="${unitCode}">${mengde.toFixed(3)}</cbc:InvoicedQuantity>`,
		);
		ut.push(
			`    <cbc:LineExtensionAmount currencyID="NOK">${oreTilXml(rad.nettoOre)}</cbc:LineExtensionAmount>`,
		);
		ut.push("    <cac:Item>");
		if (rad.sporingsId) {
			ut.push(
				`      <cbc:Description>${x(`Sporing: ${rad.sporingsId}`)}</cbc:Description>`,
			);
		}
		ut.push(
			`      <cbc:Name>${x(rad.beskrivelse.replace(/^Salg: /, ""))}</cbc:Name>`,
		);
		ut.push("      <cac:ClassifiedTaxCategory>");
		ut.push("        <cbc:ID>S</cbc:ID>");
		ut.push(`        <cbc:Percent>${rad.mvaProsent}</cbc:Percent>`);
		ut.push("        <cac:TaxScheme>");
		ut.push("          <cbc:ID>VAT</cbc:ID>");
		ut.push("        </cac:TaxScheme>");
		ut.push("      </cac:ClassifiedTaxCategory>");
		ut.push("    </cac:Item>");
		ut.push("    <cac:Price>");
		ut.push(
			`      <cbc:PriceAmount currencyID="NOK">${prisPerEnhet}</cbc:PriceAmount>`,
		);
		ut.push("    </cac:Price>");
		ut.push("  </cac:InvoiceLine>");
	}
	ut.push("</Invoice>");
	return `${ut.join("\n")}\n`;
}
