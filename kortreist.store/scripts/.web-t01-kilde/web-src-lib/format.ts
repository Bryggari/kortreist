// format.ts — norsk formatering av pris, mengde, dato.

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
