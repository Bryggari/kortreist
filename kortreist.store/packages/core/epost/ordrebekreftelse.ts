// epost/ordrebekreftelse.ts — WEB-T43: REN byggefunksjon for
// ordrebekreftelsen på varig medium (angrl. § 18). Ingen DB-/nettverks-
// avhengighet: kalleren (web-kanalen) leser DB-radene under kjøperens RLS
// (T13-lesemønsteret) og sender inn ferdig tallfestede data i heltall øre —
// meldingen gjengir alltid de FAKTISKE radene, aldri estimater.
//
// KILDEANKER (lovtekst LEST 2026-06-11 — mnemnon-speil av lovdata.no/pro,
// LOV-2014-06-20-27, canonical hash
// sha256:0259b0ae82438014826a9795bbba907286652f7f31fb0ead090c1f51f92bf245;
// forskrift FOR-2014-06-20-777 § 1 lest via lovdata.no 2026-06-11):
//
//   § 18 (1): skriftlig bekreftelse på varig medium, senest på leverings-
//             tidspunktet. § 18 (2): bekreftelsen skal inneholde § 8 første
//             ledd-opplysningene når de ikke alt er gitt på varig medium.
//   § 5 f:    varig medium = opplysningene «i fremtiden er tilgjengelige i
//             uendret form» → meldingen er KOMPLETT i seg selv (tekst OG
//             html); lenker brukes kun som supplement.
//
// DEKNINGSKART angrl. § 8 første ledd → meldingsseksjon:
//   a  varenes viktigste egenskaper  → varelinjer (produktnavn, mengde,
//      enhet, kvalitet beskrives på varesiden før kjøp — § 14/§ 16-løpet)
//   d  næringsdrivendes identitet + e-post; identitet til den det opptres
//      på vegne av → «Selger og kontakt»-seksjonen: Kortreist (vilkår pkt. 1
//      — org.nr./adresse kunngjøres ved selskapsregistrering; meldingen
//      speiler de publiserte vilkårene) + selger-av-rekord PER VARELINJE
//      (vilkår pkt. 2/3: produsentnavn eller Kortreist)
//   e  samlet pris medregnet avgifter + tilleggskostnader → linjebeløp,
//      leveringsgebyr som egen linje, total inkl. mva (mva-sats per linje)
//   g  betaling/levering/reklamasjonshåndtering → «Betaling» (Vipps),
//      «Henting/Levering» (kurv-radens hentepunkt/adresse), «Reklamasjon»
//   h  angrerett: vilkår, frister, fremgangsmåter + ANGRESKJEMA →
//      angrerettAvsnitt() + angreskjemaLinjer() (forskrift FOR-2014-06-20-777
//      § 1: standardisert skjema etter direktiv 2011/83/EU vedlegg I B)
//   i  returkostnader ved angrerett → angrerettAvsnitt() (§ 25 (2))
//   k  unntak fra angrerett (§ 22) → ferskvareunntaket § 22 b
//   l  rettslig forpliktelse til kontraktsmessig vare → «Reklamasjon»
//      (forbrukerkjøpsloven, vilkår pkt. 8)
//   IKKE RELEVANT for enkeltkjøp av matvarer (dokumentert fravalg):
//   b/c (digitale elementer), f (fjernkommunikasjonskostnad — grunntakst),
//   j (§ 12/§ 19-tjenestestart), m (atferdsregler), n (avtalens varighet —
//   engangskjøp), o (depositum), p (utenrettslig klageordning — etableres
//   ved registrering), q (personlig tilpasset pris — finnes ikke, jf. kanon
//   §8.2 «ingen automatiske individavgjørelser om pris»), r (ettersalgs-
//   service/garantier — tilbys ikke utover lovens rettigheter).
//   § 18 (2) om § 22 n-samtykke: ikke relevant — intet digitalt innhold.
//   § 8 (3): meldingen er på norsk.
//
// T35-KOBLINGSPUNKT (innfridd av WEB-T35): AngrerettLinje bærer nå per-linje
// angrerett-status fra ordrelinje.angrerett_status (0030 — verdien DB-RPC-en
// logget da kjøpet ble gjennomført, dvs. det kjøperen aksepterte), og
// angrerettAvsnitt() lister status per vare FØR de generelle avsnittene.
// Signaturen og meldingsstrukturen er uendret, slik T43 la opp til.
// null-status (historiske ordrer fra før 0030) viser ingen per-vare-linje
// for den varen — aldri en gjettet status.

import type { AngrerettStatus } from "../domene";
import { ANGRERETT_ETIKETT } from "../validering";

export const KORTREIST_KONTAKT_EPOST = "hei@kortreist.store";
export const KORTREIST_VILKAR_URL = "https://kortreist.store/vilkar";

/** Én varelinje i bekreftelsen — beløp i HELTALL ØRE (tap-fri kontrakt,
 *  samme enhetsdisiplin som vipps/type.ts kronerTilOre). */
export type OrdrebekreftelseVare = {
	ordrelinjeId: string;
	/** Produktnavn fra mine_ordrelinje_produkter (0029) — aldri «Vare». */
	produktNavn: string;
	enhet: string | null;
	/** numeric(12,3)-mengde som tall (1, 2, 0.5 …). */
	mengde: number;
	enhetsprisOre: number;
	linjeBelopOre: number;
	/** 15 | 25 — prosentform av ordrelinje.mva_sats (0.150/0.250). */
	mvaProsent: number;
	/** Selger-av-rekord per linje (vilkår pkt. 2/3): produsentnavn eller
	 *  «Kortreist». */
	selgerNavn: string;
	selgerAvRekord: "produsent" | "kortreist";
	/** WEB-T35: logget angrerett-status fra ordrelinje.angrerett_status
	 *  (0030) — det kjøperen aksepterte (angrl. § 8 (1) k jf. § 18 (2)).
	 *  null = historisk ordre fra før statusen ble logget. */
	angrerett: AngrerettStatus | null;
};

export type OrdrebekreftelseData = {
	ordreId: string;
	/** ordre.opprettet (ISO-tidsstempel fra DB-raden). */
	bestiltTidspunkt: string;
	kjoperEpost: string;
	varer: OrdrebekreftelseVare[];
	/** ordre.leveringsgebyr × 100 (heltall øre). */
	leveringsgebyrOre: number;
	/** ordre.avrunding_til_stiftelse × 100 (heltall øre). */
	avrundingTilStiftelseOre: number;
	/** ordre.belop_brutto × 100 (heltall øre) — totalen forbrukeren betalte. */
	totalBruttoOre: number;
	/** betaling.metode ('vipps'). */
	betalingsmetode: string;
	leveringsvalg: "henting" | "levering";
	/** kurv.hentepunkt (inkl. ev. hentevindu-etikett) ved henting. */
	hentepunkt: string | null;
	/** kurv.adresse ved levering. */
	adresse: string | null;
};

/** Input til angrerett-funksjonen — per-linje-status fra ordrelinje-raden
 *  (WEB-T35: ordrelinje.angrerett_status, 0030). */
export type AngrerettLinje = {
	ordrelinjeId: string;
	produktNavn: string;
	angrerett: AngrerettStatus | null;
};

// ------------------------------------------------------------------
// Deterministisk formatering (ingen lokale-/miljøavhengighet i pengeveien)
// ------------------------------------------------------------------

/** Heltall øre → «1 234,56 kr» (vanlig mellomrom som tusenskille —
 *  deterministisk og sammenlignbart i verify, ingen usynlige tegn). */
export function formatKronerOre(ore: number): string {
	if (!Number.isSafeInteger(ore) || ore < 0) {
		throw new Error(`Ugyldig øre-beløp: ${ore}`);
	}
	const kroner = Math.floor(ore / 100);
	const rest = ore % 100;
	const kronerTekst = String(kroner).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
	return `${kronerTekst},${String(rest).padStart(2, "0")} kr`;
}

/** Mengde + enhet: «2 stk», «0,5 kg»; uten enhet: «2 ×». */
export function formatMengde(mengde: number, enhet: string | null): string {
	if (!Number.isFinite(mengde) || mengde < 0) {
		throw new Error(`Ugyldig mengde: ${mengde}`);
	}
	const tall = String(mengde).replace(".", ",");
	return enhet ? `${tall} ${enhet}` : `${tall} ×`;
}

/** ISO-tidsstempel → «11. juni 2026 kl. 14:30» i norsk tid. */
function formatTidspunkt(iso: string): string {
	const d = new Date(iso);
	if (Number.isNaN(d.getTime())) {
		throw new Error(`Ugyldig tidsstempel: ${iso}`);
	}
	const dato = new Intl.DateTimeFormat("nb-NO", {
		day: "numeric",
		month: "long",
		year: "numeric",
		timeZone: "Europe/Oslo",
	}).format(d);
	const klokke = new Intl.DateTimeFormat("nb-NO", {
		hour: "2-digit",
		minute: "2-digit",
		timeZone: "Europe/Oslo",
	}).format(d);
	return `${dato} kl. ${klokke}`;
}

/** HTML-escaping av all DB-/brukerdata før den settes inn i markup. */
function escapeHtml(verdi: string): string {
	return verdi
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

// ------------------------------------------------------------------
// Angrerett (§ 8 h/i/k via § 18 (2)) — T35-koblingspunktet
// ------------------------------------------------------------------

/**
 * Angrerett-avsnittene som ren funksjon over ordrelinjene.
 *
 * WEB-T35: status per vare listes FØRST — verdien er den DB-RPC-en (0030)
 * logget på ordrelinjen i betalingsøyeblikket, dvs. det kjøperen aksepterte
 * (angrl. § 8 (1) k jf. § 18 (2); merketekstene er ANGRERETT_ETIKETT —
 * samme kilde som produktside og kasse). Linjer med null-status (historiske
 * ordrer fra før 0030) listes ikke — aldri en gjettet status.
 *
 * De generelle avsnittene består (rettslig korrekte for sortimentet,
 * vilkår pkt. 5: ferskvarer unntatt etter angrl. § 22 b; varer med lang
 * holdbarhet har 14 dagers angrerett etter §§ 20–21; returkostnad etter
 * § 25 annet ledd) — kallere og meldingsstruktur er uendret (T43).
 */
export function angrerettAvsnitt(linjer: AngrerettLinje[]): string[] {
	if (linjer.some((l) => !l.ordrelinjeId || !l.produktNavn)) {
		throw new Error("angrerettAvsnitt: ordrelinje uten id/produktnavn");
	}
	const perVare = linjer.flatMap((l) =>
		l.angrerett
			? [`— ${l.produktNavn}: ${ANGRERETT_ETIKETT[l.angrerett]}`]
			: [],
	);
	const avsnitt = [
		"Ferske matvarer er unntatt angrerett (angrerettloven § 22 bokstav b — varer som forringes eller raskt går ut på dato). Var varen merket «Ingen angrerett — ferskvare» da du bestilte, er kjøpet endelig.",
		"Varer med lang holdbarhet (for eksempel honning, mel, hermetikk) har vanlig angrerett: 14 dager fra du mottok varen, uten begrunnelse (angrerettloven §§ 20 og 21). Returkostnaden bærer du selv (§ 25).",
		`Vil du bruke angreretten, gi oss utvetydig melding før fristen løper ut — bruk gjerne angreskjemaet nedenfor — til ${KORTREIST_KONTAKT_EPOST}. Angrerett og reklamasjon er to forskjellige ting: en feilvare kan alltid reklameres (se «Reklamasjon»).`,
	];
	if (perVare.length > 0) {
		avsnitt.unshift(
			"Angrerett per vare i denne ordren (statusen var merket på varen da du bestilte):",
			...perVare,
		);
	}
	return avsnitt;
}

/**
 * Angreskjema-blokken (angrl. § 8 første ledd bokstav h annet punktum:
 * standardisert angreskjema SKAL gis; forskrift FOR-2014-06-20-777 § 1:
 * skjemaet svarer til malen i direktiv 2011/83/EU vedlegg I del B).
 * Feltene under utgjør den utvetydige erklæringen § 20 (2) krever.
 */
export function angreskjemaLinjer(): string[] {
	return [
		"ANGRESKJEMA (fyll ut og send bare dersom du vil gå fra avtalen)",
		`Til: Kortreist, e-post: ${KORTREIST_KONTAKT_EPOST}`,
		"Jeg underretter herved om at jeg ønsker å gå fra min avtale om kjøp av følgende varer: ______________________",
		"Bestilt den: ____________ / mottatt den: ____________",
		"Forbrukerens navn: ______________________",
		"Forbrukerens adresse: ______________________",
		"Dato: ____________",
		"(Underskrift kreves bare hvis skjemaet sendes på papir.)",
	];
}

// ------------------------------------------------------------------
// Selve byggingen
// ------------------------------------------------------------------

function validerData(data: OrdrebekreftelseData): void {
	if (!data.ordreId) throw new Error("ordrebekreftelse: ordreId mangler");
	if (data.varer.length === 0) {
		throw new Error("ordrebekreftelse: ordren har ingen varelinjer");
	}
	for (const v of data.varer) {
		if (!v.produktNavn || v.produktNavn.trim().length === 0) {
			throw new Error(
				`ordrebekreftelse: varelinje ${v.ordrelinjeId} mangler produktnavn (§ 8 a)`,
			);
		}
		if (!v.selgerNavn) {
			throw new Error(
				`ordrebekreftelse: varelinje ${v.ordrelinjeId} mangler selger (§ 8 d)`,
			);
		}
		for (const [felt, verdi] of [
			["enhetsprisOre", v.enhetsprisOre],
			["linjeBelopOre", v.linjeBelopOre],
		] as const) {
			if (!Number.isSafeInteger(verdi) || verdi < 0) {
				throw new Error(
					`ordrebekreftelse: ${felt}=${verdi} er ikke heltall øre`,
				);
			}
		}
	}
	for (const [felt, verdi] of [
		["leveringsgebyrOre", data.leveringsgebyrOre],
		["avrundingTilStiftelseOre", data.avrundingTilStiftelseOre],
		["totalBruttoOre", data.totalBruttoOre],
	] as const) {
		if (!Number.isSafeInteger(verdi) || verdi < 0) {
			throw new Error(`ordrebekreftelse: ${felt}=${verdi} er ikke heltall øre`);
		}
	}
	if (data.leveringsvalg === "henting" && !data.hentepunkt) {
		throw new Error("ordrebekreftelse: hentepunkt mangler for henting (§ 8 g)");
	}
	if (data.leveringsvalg === "levering" && !data.adresse) {
		throw new Error(
			"ordrebekreftelse: leveringsadresse mangler for levering (§ 8 g)",
		);
	}
}

export type OrdrebekreftelseMelding = {
	emne: string;
	tekst: string;
	html: string;
};

/**
 * Bygg den komplette bekreftelsen (emne + tekst + html) fra DB-fakta.
 * Ren funksjon: samme input → samme melding.
 */
export function byggOrdrebekreftelse(
	data: OrdrebekreftelseData,
): OrdrebekreftelseMelding {
	validerData(data);

	const emne = `Ordrebekreftelse fra Kortreist — ordre ${data.ordreId}`;
	const bestilt = formatTidspunkt(data.bestiltTidspunkt);
	const angrerett = angrerettAvsnitt(
		data.varer.map((v) => ({
			ordrelinjeId: v.ordrelinjeId,
			produktNavn: v.produktNavn,
			angrerett: v.angrerett,
		})),
	);
	const angreskjema = angreskjemaLinjer();

	const henteEllerLevering =
		data.leveringsvalg === "henting"
			? `Henting: ${data.hentepunkt}. Varen er levert når du har hentet den — får du ikke hentet innen hentevinduet, si fra på forhånd til ${KORTREIST_KONTAKT_EPOST} (se vilkårene punkt 11).`
			: `Levering til: ${data.adresse}.`;

	const betalingslinjer: Array<[string, number]> = [];
	if (data.leveringsgebyrOre > 0) {
		betalingslinjer.push(["Levering (inkl. 25 % mva)", data.leveringsgebyrOre]);
	}
	if (data.avrundingTilStiftelseOre > 0) {
		betalingslinjer.push([
			"Frivillig avrunding — går uavkortet til stiftelsen",
			data.avrundingTilStiftelseOre,
		]);
	}

	// ---------------- ren tekst (komplett og selvstendig) ----------------
	const tekstDeler: string[] = [
		"ORDREBEKREFTELSE — KORTREIST",
		"",
		`Ordrenummer: ${data.ordreId}`,
		`Bestilt: ${bestilt}`,
		`Sendt til: ${data.kjoperEpost}`,
		"",
		"Dette er bekreftelsen på kjøpsavtalen din (angrerettloven § 18). Ta vare på denne e-posten — den inneholder alle opplysningene om kjøpet.",
		"",
		"VARER",
		...data.varer.map(
			(v) =>
				`- ${formatMengde(v.mengde, v.enhet)} ${v.produktNavn} — à ${formatKronerOre(v.enhetsprisOre)} (inkl. ${v.mvaProsent} % mva) = ${formatKronerOre(v.linjeBelopOre)}. Selges av ${v.selgerNavn}.`,
		),
		"",
		"Kurven kan inneholde varer fra flere selgere — du inngår én kjøpsavtale per selger, og selgeren står per varelinje ovenfor (vilkårene punkt 3).",
		"",
		"BETALING",
		...betalingslinjer.map(([navn, ore]) => `${navn}: ${formatKronerOre(ore)}`),
		`Totalt betalt (inkl. mva): ${formatKronerOre(data.totalBruttoOre)}`,
		`Betalingsmåte: ${data.betalingsmetode === "vipps" ? "Vipps" : data.betalingsmetode}`,
		"",
		data.leveringsvalg === "henting" ? "HENTING" : "LEVERING",
		henteEllerLevering,
		"",
		"ANGRERETT",
		...angrerett,
		"",
		...angreskjema,
		"",
		"REKLAMASJON",
		`Er varen forsinket, feil eller mangelfull, gjelder forbrukerkjøpsloven — du har krav på kontraktsmessig vare. Meld fra til ${KORTREIST_KONTAKT_EPOST}; Kortreist er kontaktpunkt for alle reklamasjoner og sørger for at kravet havner hos riktig selger (vilkårene punkt 8).`,
		"",
		"SELGER OG KONTAKT",
		`Kortreist — markedsplass for kortreist mat (kortreist.store). E-post: ${KORTREIST_KONTAKT_EPOST}. Org.nr. og forretningsadresse kunngjøres ved selskapsregistrering (vilkårene punkt 1). Selger for den enkelte varen står per varelinje ovenfor.`,
		"",
		`Fullstendige kjøpsvilkår: ${KORTREIST_VILKAR_URL} (denne e-posten er komplett i seg selv — lenken er et supplement).`,
	];
	const tekst = tekstDeler.join("\n");

	// ---------------- HTML (semantisk, ingen eksterne ressurser) ----------------
	const e = escapeHtml;
	const varerRader = data.varer
		.map(
			(v) => `<tr>
<td style="padding:6px 10px;border:1px solid;">${e(formatMengde(v.mengde, v.enhet))} ${e(v.produktNavn)}</td>
<td style="padding:6px 10px;border:1px solid;">${e(`à ${formatKronerOre(v.enhetsprisOre)} · inkl. ${v.mvaProsent} % mva`)}</td>
<td style="padding:6px 10px;border:1px solid;">Selges av ${e(v.selgerNavn)}</td>
<td style="padding:6px 10px;border:1px solid;text-align:right;">${e(formatKronerOre(v.linjeBelopOre))}</td>
</tr>`,
		)
		.join("\n");

	const betalingsRader = betalingslinjer
		.map(
			([navn, ore]) => `<tr>
<td style="padding:4px 10px;">${e(navn)}</td>
<td style="padding:4px 10px;text-align:right;">${e(formatKronerOre(ore))}</td>
</tr>`,
		)
		.join("\n");

	const html = `<!doctype html>
<html lang="nb">
<head>
<meta charset="utf-8">
<title>${e(emne)}</title>
</head>
<body style="margin:0;padding:16px;font-family:Georgia,'Times New Roman',serif;line-height:1.5;">
<main style="max-width:640px;margin:0 auto;">
<h1 style="font-size:22px;margin:0 0 4px;">Ordrebekreftelse — Kortreist</h1>
<p style="margin:0 0 2px;">Ordrenummer: <strong>${e(data.ordreId)}</strong></p>
<p style="margin:0 0 2px;">Bestilt: ${e(bestilt)}</p>
<p style="margin:0 0 12px;">Sendt til: ${e(data.kjoperEpost)}</p>
<p>Dette er bekreftelsen på kjøpsavtalen din (angrerettloven § 18). Ta vare på denne e-posten — den inneholder alle opplysningene om kjøpet.</p>

<h2 style="font-size:18px;margin:20px 0 8px;">Varer</h2>
<table style="border-collapse:collapse;width:100%;font-size:14px;">
<caption style="text-align:left;font-size:13px;padding:0 0 6px;">Varelinjer med pris inkl. mva og selger per linje</caption>
<thead>
<tr>
<th scope="col" style="padding:6px 10px;border:1px solid;text-align:left;">Vare</th>
<th scope="col" style="padding:6px 10px;border:1px solid;text-align:left;">Pris</th>
<th scope="col" style="padding:6px 10px;border:1px solid;text-align:left;">Selger</th>
<th scope="col" style="padding:6px 10px;border:1px solid;text-align:right;">Beløp</th>
</tr>
</thead>
<tbody>
${varerRader}
</tbody>
</table>
<p style="font-size:13px;">Kurven kan inneholde varer fra flere selgere — du inngår én kjøpsavtale per selger, og selgeren står per varelinje ovenfor (vilkårene punkt 3).</p>

<h2 style="font-size:18px;margin:20px 0 8px;">Betaling</h2>
<table style="border-collapse:collapse;width:100%;font-size:14px;">
<tbody>
${betalingsRader}
<tr>
<td style="padding:6px 10px;border-top:1px solid;"><strong>Totalt betalt (inkl. mva)</strong></td>
<td style="padding:6px 10px;border-top:1px solid;text-align:right;"><strong>${e(formatKronerOre(data.totalBruttoOre))}</strong></td>
</tr>
<tr>
<td style="padding:4px 10px;">Betalingsmåte</td>
<td style="padding:4px 10px;text-align:right;">${e(data.betalingsmetode === "vipps" ? "Vipps" : data.betalingsmetode)}</td>
</tr>
</tbody>
</table>

<h2 style="font-size:18px;margin:20px 0 8px;">${data.leveringsvalg === "henting" ? "Henting" : "Levering"}</h2>
<p>${e(henteEllerLevering)}</p>

<h2 style="font-size:18px;margin:20px 0 8px;">Angrerett</h2>
${angrerett.map((a) => `<p>${e(a)}</p>`).join("\n")}
<section aria-label="Angreskjema" style="border:1px solid;padding:10px 14px;margin:12px 0;">
${angreskjema.map((l, i) => (i === 0 ? `<p style="margin:0 0 8px;"><strong>${e(l)}</strong></p>` : `<p style="margin:0 0 6px;">${e(l)}</p>`)).join("\n")}
</section>

<h2 style="font-size:18px;margin:20px 0 8px;">Reklamasjon</h2>
<p>Er varen forsinket, feil eller mangelfull, gjelder forbrukerkjøpsloven — du har krav på kontraktsmessig vare. Meld fra til ${e(KORTREIST_KONTAKT_EPOST)}; Kortreist er kontaktpunkt for alle reklamasjoner og sørger for at kravet havner hos riktig selger (vilkårene punkt 8).</p>

<h2 style="font-size:18px;margin:20px 0 8px;">Selger og kontakt</h2>
<p>Kortreist — markedsplass for kortreist mat (kortreist.store). E-post: ${e(KORTREIST_KONTAKT_EPOST)}. Org.nr. og forretningsadresse kunngjøres ved selskapsregistrering (vilkårene punkt 1). Selger for den enkelte varen står per varelinje ovenfor.</p>
<p style="font-size:13px;">Fullstendige kjøpsvilkår: <a href="${KORTREIST_VILKAR_URL}">${e(KORTREIST_VILKAR_URL)}</a> (denne e-posten er komplett i seg selv — lenken er et supplement).</p>
</main>
</body>
</html>`;

	return { emne, tekst, html };
}
