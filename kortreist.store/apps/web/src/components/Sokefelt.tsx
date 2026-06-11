// Sokefelt — fritekst-søk på katalogen (WEB-T20, funksjonsspec §4.1).
// Ren GET-form mot /sok (?q=) — server-rendret, fungerer uten JS, og
// resultatsiden er curl-lesbar. Aktive katalogfiltre (kategori/klasse/sted/
// rabatt) bevares som skjulte felter slik at nytt søk kombineres med dem
// (samme konvensjon som KatalogFilter på /butikk). Tokens via Tailwind-
// utilities fra theme.ts; min-h-11 = 44px touch-target (design-kanon §2/§7).

export function Sokefelt({
	q,
	skjulte = [],
	className = "",
}: {
	/** Gjeldende spørring — prefyller feltet på resultatsiden. */
	q?: string;
	/** Aktive filterparams som skal overleve et nytt søk: [navn, verdi]. */
	skjulte?: [string, string][];
	className?: string;
}) {
	return (
		<form
			action="/sok"
			method="get"
			role="search"
			className={`flex gap-2 ${className}`.trim()}
		>
			{skjulte.map(([navn, verdi]) => (
				<input key={navn} type="hidden" name={navn} value={verdi} />
			))}
			<input
				type="search"
				name="q"
				defaultValue={q}
				placeholder="Søk etter vare, produsent eller kategori…"
				aria-label="Søk i katalogen"
				className="min-h-11 flex-1 rounded-md border border-border-strong bg-surface px-4 text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-primary"
			/>
			<button className="min-h-11 rounded-md bg-primary px-5 font-medium text-on-primary hover:bg-primary-pressed">
				Søk
			</button>
		</form>
	);
}
