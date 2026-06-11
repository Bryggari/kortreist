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
