// KatalogFilter — filterflate for /butikk (WEB-T05, funksjonsspec §4.1):
// kategori, kvalitetsklasse, nærhet (hentested/sted) og ukurant-rabatt
// (mot parti.ordinaer_pris) + søk. Rene lenker/GET-form — server-rendret,
// fungerer uten JS. Tokens via Tailwind-utilities fra theme.ts (T03).

import Link from "next/link";
import {
	KATEGORI_ETIKETT,
	type Kategori,
	KLASSE_ETIKETT,
	type Kvalitetsklasse,
} from "@/lib/domene";

export type ButikkSearchParams = Record<string, string | string[] | undefined>;

/**
 * Bygg katalog-lenke fra gjeldende searchParams + endring.
 * Filterendringer nullstiller paginering (`side`) med mindre den settes
 * eksplisitt — du skal aldri lande på en tom side etter et filterbytte.
 * `sti` (default /butikk) lar søkesiden (/sok, WEB-T20) gjenbruke samme
 * filterflate — øvrige params (f.eks. `q`) bevares automatisk.
 */
export function butikkLenke(
	base: ButikkSearchParams,
	endring: Record<string, string | undefined>,
	sti = "/butikk",
): string {
	const p = new URLSearchParams();
	for (const [k, v] of Object.entries(base)) {
		if (typeof v === "string" && v) p.set(k, v);
	}
	if (!("side" in endring)) p.delete("side");
	for (const [k, v] of Object.entries(endring)) {
		if (v === undefined) p.delete(k);
		else p.set(k, v);
	}
	const s = p.toString();
	return s ? `${sti}?${s}` : sti;
}

// theme.touchTargetMin = 44px (design-kanon §2/§7) → min-h-11 på alt klikkbart.
const chip =
	"inline-flex min-h-11 items-center rounded-full border px-4 py-1.5 text-sm transition-colors";
const chipPa = "border-primary bg-primary text-on-primary";
const chipAv = "border-border-strong bg-surface text-ink-2 hover:bg-subtle";

function Chip({
	href,
	aktiv,
	children,
}: {
	href: string;
	aktiv: boolean;
	children: React.ReactNode;
}) {
	return (
		<Link href={href} className={`${chip} ${aktiv ? chipPa : chipAv}`}>
			{children}
		</Link>
	);
}

function Gruppe({
	etikett,
	children,
}: {
	etikett: string;
	children: React.ReactNode;
}) {
	return (
		<div className="flex flex-wrap items-center gap-2">
			<span className="w-full text-xs font-medium uppercase tracking-wide text-ink-3 sm:w-auto sm:min-w-24">
				{etikett}
			</span>
			{children}
		</div>
	);
}

export function KatalogFilter({
	sp,
	kategorier,
	klasser,
	steder,
	valgtKategori,
	valgtKlasse,
	valgtSted,
	kunRabatt,
	sok,
	sti = "/butikk",
	skjulSok = false,
}: {
	sp: ButikkSearchParams;
	kategorier: Kategori[];
	klasser: Kvalitetsklasse[];
	steder: string[];
	valgtKategori?: Kategori;
	valgtKlasse?: Kvalitetsklasse;
	valgtSted?: string;
	kunRabatt: boolean;
	sok: string;
	/** Basissti for form/lenker — /sok (WEB-T20) gjenbruker filterflaten. */
	sti?: string;
	/** Skjul det interne søkefeltet (søkesiden har eget Sokefelt med ?q=). */
	skjulSok?: boolean;
}) {
	// GET-form mister øvrige params — bevar aktive filtre som skjulte felter.
	const skjulte: [string, string][] = [];
	if (valgtKategori) skjulte.push(["kategori", valgtKategori]);
	if (valgtKlasse) skjulte.push(["klasse", valgtKlasse]);
	if (valgtSted) skjulte.push(["sted", valgtSted]);
	if (kunRabatt) skjulte.push(["rabatt", "1"]);

	return (
		<>
			{/* Søk */}
			{!skjulSok && (
				<form action={sti} method="get" className="mb-5 flex gap-2">
					{skjulte.map(([navn, verdi]) => (
						<input key={navn} type="hidden" name={navn} value={verdi} />
					))}
					<input
						type="search"
						name="sok"
						defaultValue={sok}
						placeholder="Søk etter vare, gård eller sted…"
						aria-label="Søk i butikken"
						className="min-h-11 flex-1 rounded-md border border-border-strong bg-surface px-4 text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-primary"
					/>
					<button className="min-h-11 rounded-md bg-primary px-5 font-medium text-on-primary hover:bg-primary-pressed">
						Søk
					</button>
				</form>
			)}

			{/* Filtre */}
			<div className="mb-8 space-y-3">
				<Gruppe etikett="Kategori">
					<Chip
						href={butikkLenke(sp, { kategori: undefined }, sti)}
						aktiv={!valgtKategori}
					>
						Alle
					</Chip>
					{kategorier.map((k) => (
						<Chip
							key={k}
							href={butikkLenke(sp, { kategori: k }, sti)}
							aktiv={valgtKategori === k}
						>
							{KATEGORI_ETIKETT[k]}
						</Chip>
					))}
				</Gruppe>

				{klasser.length > 0 && (
					<Gruppe etikett="Klasse">
						<Chip
							href={butikkLenke(sp, { klasse: undefined }, sti)}
							aktiv={!valgtKlasse}
						>
							Alle
						</Chip>
						{klasser.map((k) => (
							<Chip
								key={k}
								href={butikkLenke(
									sp,
									{ klasse: valgtKlasse === k ? undefined : k },
									sti,
								)}
								aktiv={valgtKlasse === k}
							>
								{KLASSE_ETIKETT[k]}
							</Chip>
						))}
					</Gruppe>
				)}

				{/* Nærhet: hentested/sted fra katalogdata. Avstands-sortering kommer
				    når kjøper-posisjon finnes (by-/feltvalg, WEB-T26 — §4.1b). */}
				{steder.length > 0 && (
					<Gruppe etikett="Nærhet">
						<Chip
							href={butikkLenke(sp, { sted: undefined }, sti)}
							aktiv={!valgtSted}
						>
							Alle steder
						</Chip>
						{steder.map((s) => (
							<Chip
								key={s}
								href={butikkLenke(
									sp,
									{ sted: valgtSted === s ? undefined : s },
									sti,
								)}
								aktiv={valgtSted === s}
							>
								{s}
							</Chip>
						))}
					</Gruppe>
				)}

				<Gruppe etikett="Pris">
					<Chip
						href={butikkLenke(sp, { rabatt: kunRabatt ? undefined : "1" }, sti)}
						aktiv={kunRabatt}
					>
						Ukurant-rabatt
					</Chip>
				</Gruppe>

				{/* Lovpålagt rangeringsforklaring (angrl. § 9a(2), WEB-T41): lenken
				    skal være direkte tilgjengelig fra siden der tilbudene presenteres
				    — KatalogFilter rendres på både /butikk og /sok. */}
				<p className="text-sm text-ink-3">
					Rekkefølgen kan ikke kjøpes —{" "}
					<Link
						href="/slik-rangerer-vi"
						className="text-ink-2 underline underline-offset-2 hover:text-primary"
					>
						slik rangerer vi varer
					</Link>
					.
				</p>
			</div>
		</>
	);
}
