// sok.ts (web-flate) — WEB-T20: fritekst-søk på katalogen (funksjonsspec §4.1).
// Tekstmatchen kjøres i DATABASEN med `ilike` (ordrekrav) — aldri ved å laste
// hele katalogen og filtrere i JS. Tre veier inn, resultatet er unionen:
//   1. produktnavn   — produkt.navn ilike (per-ord AND)
//   2. produsentnavn — produsent_katalog.navn ilike (per-ord AND) → deres varer
//   3. kategori      — spørreord mot KATEGORI_ETIKETT/enum-verdi (verdiregelen
//                      er en lukket liste i koden — derfor matches den her,
//                      og DB filtreres med `in`-spørring på treffene)
// Alt under samme anon-RLS som katalogen for øvrig: produkt er offentlig,
// produsent leses KUN via `produsent_katalog`-viewet (0023 — aldri persondata),
// partier via katalog-RLS (status=pakket med ledig mengde, 0006).
//
// Sikkerhet: brukerinput går ALDRI inn i `.or()`-strenger (komma/parentes
// endrer PostgREST-logikk). Kun enkeltstående `.ilike()`-filtre med escapede
// LIKE-wildcards (% _ \). Read-modellen er identisk med hentBerikedePartier —
// samme BeriketParti, samme deterministiske sortering.

import type { BeriketParti, Produkt, Produsent } from "../domene";
import { KATEGORI_ETIKETT, KATEGORIER, type Kategori } from "../domene";
import {
	lagWebServerKlient,
	type PartiRad,
	type ProduktRad,
	type ProdusentKatalogRad,
	tilParti,
	tilProdukt,
	tilProdusent,
} from "./db";

/** Maks lengde/antall ord — sunn grense for URL-størrelse og spørrekost. */
const MAKS_TEGN = 80;
const MAKS_ORD = 8;
/** Maks produkt-id-er i `in`-filter (kostnadsvakt: ~37 tegn/uuid ≈ 4 kB URL). */
const MAKS_IN_FILTER = 100;

/** Escape LIKE-wildcards i brukerinput (Postgres-default escapetegn `\`). */
function escapeLike(verdi: string): string {
	return verdi.replace(/[\\%_]/g, (t) => `\\${t}`);
}

/** Normaliser spørringen til søkeord: trim, fold case, maks-grenser. */
export function sokeOrd(sporring: string): string[] {
	return sporring
		.slice(0, MAKS_TEGN)
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, MAKS_ORD);
}

/**
 * Kategorier som matcher spørringen — mot visningsetiketten («Frukt & bær»)
 * og enum-verdien («frukt_baer», med `_` lest som mellomrom). Per-ord AND,
 * samme semantikk som navnematchene.
 */
export function kategoriTreff(ord: string[]): Kategori[] {
	if (ord.length === 0) return [];
	return KATEGORIER.filter((k) => {
		const etikett = KATEGORI_ETIKETT[k].toLowerCase();
		const verdi = k.replace(/_/g, " ");
		return ord.every((o) => etikett.includes(o) || verdi.includes(o));
	});
}

type ProduktMedProdusent = ProduktRad & {
	produsent: ProdusentKatalogRad | null;
};

const PRODUKT_SELECT = "*, produsent:produsent_katalog(*)";

/**
 * Fritekst-søk på katalogen: produkt/produsent/kategori (§4.1). Returnerer
 * samme read-model som hentBerikedePartier — kun kjøpbare partier (RLS),
 * deterministisk sortert (produktnavn nb, deretter parti-id). Tom/whitespace
 * spørring → tom liste (ingen feil — tom-tilstand håndteres i kanalen).
 */
export async function sokKatalog(sporring: string): Promise<BeriketParti[]> {
	const ord = sokeOrd(sporring);
	if (ord.length === 0) return [];

	const sb = lagWebServerKlient();
	const kategorier = kategoriTreff(ord);

	// Steg 1 (parallelt): produktnavn-match + produsentnavn-match (ilike i DB).
	let produktNavnSporring = sb.from("produkt").select(PRODUKT_SELECT);
	let produsentSporring = sb.from("produsent_katalog").select("*");
	for (const o of ord) {
		const monster = `%${escapeLike(o)}%`;
		produktNavnSporring = produktNavnSporring.ilike("navn", monster);
		produsentSporring = produsentSporring.ilike("navn", monster);
	}
	const [produktNavnRes, produsentRes] = await Promise.all([
		produktNavnSporring,
		produsentSporring,
	]);
	if (produktNavnRes.error) {
		throw new Error(`Søk på produktnavn: ${produktNavnRes.error.message}`);
	}
	if (produsentRes.error) {
		throw new Error(`Søk på produsentnavn: ${produsentRes.error.message}`);
	}

	const produsentIder = ((produsentRes.data ?? []) as ProdusentKatalogRad[])
		.map((r) => r.id)
		.filter((id): id is string => Boolean(id));

	// Steg 2 (parallelt, betinget): varer fra matchede produsenter/kategorier.
	const [produsentVarerRes, kategoriVarerRes] = await Promise.all([
		produsentIder.length > 0
			? sb
					.from("produkt")
					.select(PRODUKT_SELECT)
					.in("produsent_id", produsentIder)
			: Promise.resolve({ data: [], error: null }),
		kategorier.length > 0
			? sb.from("produkt").select(PRODUKT_SELECT).in("kategori", kategorier)
			: Promise.resolve({ data: [], error: null }),
	]);
	if (produsentVarerRes.error) {
		throw new Error(
			`Søk på produsentens varer: ${produsentVarerRes.error.message}`,
		);
	}
	if (kategoriVarerRes.error) {
		throw new Error(`Søk på kategori: ${kategoriVarerRes.error.message}`);
	}

	// Union av de tre veiene, dedupe på produkt-id, map til read-modellen.
	const produktPerId = new Map<
		string,
		{ produkt: Produkt; produsent: Produsent }
	>();
	const radsett = [
		...((produktNavnRes.data ?? []) as ProduktMedProdusent[]),
		...((produsentVarerRes.data ?? []) as ProduktMedProdusent[]),
		...((kategoriVarerRes.data ?? []) as ProduktMedProdusent[]),
	];
	for (const rad of radsett) {
		if (produktPerId.has(rad.id)) continue;
		const { produsent: produsentRad, ...produktRad } = rad;
		const produsent = produsentRad ? tilProdusent(produsentRad) : null;
		if (!produsent) continue;
		produktPerId.set(produktRad.id, {
			produkt: tilProdukt(produktRad as ProduktRad),
			produsent,
		});
	}
	if (produktPerId.size === 0) return [];

	// Kjøpbare partier for treffene (katalog-RLS). Kostnadsvakt: filtrer på
	// produkt_id i DATABASEN når treffsettet er lite nok for trygg URL-lengde
	// (PostgREST sender filteret i query-strengen); ved bredere treff faller
	// vi tilbake til status-filteret — samme bundne spørring som katalogens
	// hentBerikedePartier (aldri dyrere enn katalogsiden selv).
	const produktIder = [...produktPerId.keys()];
	let partiSporring = sb.from("parti").select("*").eq("status", "pakket");
	if (produktIder.length <= MAKS_IN_FILTER) {
		partiSporring = partiSporring.in("produkt_id", produktIder);
	}
	const partiRes = await partiSporring;
	if (partiRes.error) {
		throw new Error(`Søk på partier: ${partiRes.error.message}`);
	}

	const treff: BeriketParti[] = [];
	for (const rad of (partiRes.data ?? []) as PartiRad[]) {
		const kobling = produktPerId.get(rad.produkt_id);
		if (!kobling) continue;
		treff.push({
			parti: tilParti(rad),
			produkt: kobling.produkt,
			produsent: kobling.produsent,
		});
	}
	// Deterministisk rekkefølge: produktnavn (nb), deretter parti-id —
	// identisk med katalogens sortering.
	treff.sort(
		(a, b) =>
			a.produkt.navn.localeCompare(b.produkt.navn, "nb") ||
			a.parti.id.localeCompare(b.parti.id),
	);
	return treff;
}
