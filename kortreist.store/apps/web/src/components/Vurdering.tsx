// Vurdering — snitt + antall (≥5 anmeldelser, vis verifisert-merke). Skjuler ikke <5,0.
// design-kanon §3/§4.8.

function Stjerne({ fyll, uid }: { fyll: number; uid: string }) {
	// fyll 0..1 for delvis fylt stjerne. Deterministisk id (ingen hydrerings-mismatch).
	const id = `s-${uid}-${Math.round(fyll * 100)}`;
	return (
		<svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
			<defs>
				<linearGradient id={id}>
					<stop
						offset={`${fyll * 100}%`}
						stopColor="var(--color-rating-star)"
					/>
					<stop
						offset={`${fyll * 100}%`}
						stopColor="var(--color-border-strong)"
					/>
				</linearGradient>
			</defs>
			<path
				d="M10 1.6l2.47 5.01 5.53.8-4 3.9.94 5.5L10 14.1l-4.95 2.6.95-5.5-4-3.9 5.53-.8z"
				fill={`url(#${id})`}
			/>
		</svg>
	);
}

export function Vurdering({
	snitt,
	antall,
	uid = "v",
	visTekst = true,
}: {
	snitt: number;
	antall: number;
	uid?: string;
	visTekst?: boolean;
}) {
	const stjerner = [0, 1, 2, 3, 4].map((i) =>
		Math.max(0, Math.min(1, snitt - i)),
	);
	return (
		<div className="flex items-center gap-2">
			<div className="flex" aria-hidden="true">
				{stjerner.map((f, i) => (
					<Stjerne key={i} fyll={f} uid={`${uid}-${i}`} />
				))}
			</div>
			{visTekst && (
				<span className="text-sm text-ink-2">
					<span className="font-medium text-ink">{snitt.toFixed(1)}</span> ·{" "}
					{antall} {antall === 1 ? "anmeldelse" : "anmeldelser"}
				</span>
			)}
			<span className="sr-only">
				{snitt.toFixed(1)} av 5 stjerner, {antall} anmeldelser
			</span>
		</div>
	);
}
