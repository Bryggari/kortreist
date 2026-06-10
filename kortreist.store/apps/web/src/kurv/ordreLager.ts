// ordreLager — klient-side ordrepersistens (localStorage). Står inne for ordreutkast
// + status mellom checkout → Vipps-retur → ordreside. I produksjon eies dette av
// Supabase (ordre/ordrelinje/betaling) via @kortreist/core; her speiler vi kontrakten.

import type { OrdreUtkast } from "@/lib/domene";

const PREFIX = "kortreist:ordre:";

export type OrdreStatus =
	| "opprettet"
	| "reservert"
	| "betalt"
	| "plukket"
	| "levert"
	| "bekreftet";

export type OrdreSnapshotLinje = {
	parti_id: string;
	sporings_id: string;
	produkt_navn: string;
	produsent_navn: string;
	mengde: number;
	enhet: string;
};

export type LagretOrdre = {
	id: string;
	opprettet: string; // ISO
	status: OrdreStatus;
	kunde: { navn: string; epost: string; telefon: string };
	leveringsvalg: "henting" | "levering";
	hentepunkt?: string;
	adresse?: string;
	rund_opp: boolean;
	linjer: OrdreSnapshotLinje[];
	utkast: OrdreUtkast;
};

function tilfeldigId(): string {
	const t = Date.now().toString(36).toUpperCase();
	const r = Math.floor(Math.random() * 1296)
		.toString(36)
		.toUpperCase()
		.padStart(2, "0");
	return `KR${t.slice(-5)}${r}`;
}

export function nyOrdreId(): string {
	return tilfeldigId();
}

export function lagreOrdre(ordre: LagretOrdre): void {
	try {
		localStorage.setItem(PREFIX + ordre.id, JSON.stringify(ordre));
	} catch {
		// ignorer skrivefeil
	}
}

export function hentOrdre(id: string): LagretOrdre | null {
	try {
		const r = localStorage.getItem(PREFIX + id);
		return r ? (JSON.parse(r) as LagretOrdre) : null;
	} catch {
		return null;
	}
}

export function settStatus(id: string, status: OrdreStatus): void {
	const o = hentOrdre(id);
	if (!o) return;
	o.status = status;
	lagreOrdre(o);
}
