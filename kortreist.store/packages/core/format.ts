// format.ts (core-rot) — norsk formatering av pris, mengde, dato.
// Promotert fra core/web/format.ts (MOB-T01, spec/07 §P1b/§P6: kjerne-i-rot).
// Delt av alle tre skall (web/mobil/json) — tall vises, regnes ikke (§P2).

const kr = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 0,
	maximumFractionDigits: 0,
});

const krDesimal = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 2,
	maximumFractionDigits: 2,
});

export function kroner(belop: number): string {
	return kr.format(belop);
}

export function kronerDesimal(belop: number): string {
	return krDesimal.format(belop);
}

export function enhetspris(belop: number, enhet: string): string {
	return `${kroner(belop)}/${enhet}`;
}

const jamforTall = new Intl.NumberFormat("nb-NO", {
	minimumFractionDigits: 0,
	maximumFractionDigits: 2,
});

/**
 * Enhetspris normalisert til standardenhet — «kr/kg | kr/L | kr/stk»
 * (WEB-T05, funksjonsspec §4.1 / byggespec §5-W5: kundeparitet med
 * dyrket.no/meny.no). Salgsenheter g/ml regnes om til kg/L; kg/l/stk
 * vises direkte. Beløpet er prisen per salgsenhet (B2C: inkl. 15 % mva).
 */
export function jamforpris(belopPerEnhet: number, enhet: string): string {
	switch (enhet) {
		case "kg":
			return `${jamforTall.format(belopPerEnhet)} kr/kg`;
		case "g":
			return `${jamforTall.format(belopPerEnhet * 1000)} kr/kg`;
		case "l":
			return `${jamforTall.format(belopPerEnhet)} kr/L`;
		case "ml":
			return `${jamforTall.format(belopPerEnhet * 1000)} kr/L`;
		default:
			return `${jamforTall.format(belopPerEnhet)} kr/stk`;
	}
}

export type EnhetsprisPer = "kg" | "L" | "stk";

export type Enhetspris = {
	/** Ferdig normalisert beløp inkl. 15 % mva per kg|L|stk (2 desimaler). */
	verdi: number;
	per: EnhetsprisPer;
	unit_code: "KGM" | "LTR" | "H87";
	/** Samme streng som menneskeflaten viser (jamforpris — kanal-paritet). */
	tekst: string;
};

/**
 * Normalisert enhetspris — SAMME omregning som jamforpris over (g→kg,
 * ml→L ×1000; kg/l/stk direkte), men som ferdige tall + UN/CEFACT unitCode
 * for strukturert data (WEB-T47/T48, spec/06 §M2/§M5: serveren regner,
 * leseren leser). Promotert hit fra agent/lesing.ts — ÉN kilde for web-
 * JSON-LD (referenceQuantity/priceSpecification) og agent-postene.
 * `belopPerSalgsenhetInklMva` er B2C-prisen per salgsenhet (prisInklMva).
 */
export function enhetsprisNormalisert(
	belopPerSalgsenhetInklMva: number,
	enhet: string,
): Enhetspris {
	let verdi: number;
	let per: EnhetsprisPer;
	switch (enhet) {
		case "kg":
			verdi = belopPerSalgsenhetInklMva;
			per = "kg";
			break;
		case "g":
			verdi = belopPerSalgsenhetInklMva * 1000;
			per = "kg";
			break;
		case "l":
			verdi = belopPerSalgsenhetInklMva;
			per = "L";
			break;
		case "ml":
			verdi = belopPerSalgsenhetInklMva * 1000;
			per = "L";
			break;
		default:
			verdi = belopPerSalgsenhetInklMva;
			per = "stk";
	}
	const unit_code = per === "kg" ? "KGM" : per === "L" ? "LTR" : "H87";
	return {
		verdi: Math.round(verdi * 100) / 100,
		per,
		unit_code,
		tekst: jamforpris(belopPerSalgsenhetInklMva, enhet),
	};
}

export function mengde(verdi: number, enhet: string): string {
	const tall = new Intl.NumberFormat("nb-NO", {
		maximumFractionDigits: 1,
	}).format(verdi);
	return `${tall} ${enhet}`;
}

export function dato(iso: string): string {
	return new Intl.DateTimeFormat("nb-NO", {
		day: "numeric",
		month: "long",
		year: "numeric",
	}).format(new Date(iso));
}

export function datoKort(iso: string): string {
	return new Intl.DateTimeFormat("nb-NO", {
		day: "numeric",
		month: "short",
	}).format(new Date(iso));
}

export function klokkeslett(iso: string): string {
	return new Intl.DateTimeFormat("nb-NO", {
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	}).format(new Date(iso));
}
