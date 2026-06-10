// Kart — lett, deterministisk kart-illustrasjon med pin. Ingen ekstern tjeneste
// (personvern + ingen API-nøkkel i MVP). Ekte kart/tiles kan plugges inn senere.

export function Kart({
	lat,
	lon,
	etikett,
}: {
	lat: number;
	lon: number;
	etikett: string;
}) {
	return (
		<figure className="overflow-hidden rounded-lg border border-border bg-surface shadow-[var(--shadow-sm)]">
			<div className="relative aspect-[4/3]">
				<svg
					viewBox="0 0 400 300"
					className="absolute inset-0 h-full w-full"
					aria-hidden="true"
				>
					<rect width="400" height="300" fill="var(--ill-kart-mark)" />
					{/* stiliserte landformer */}
					<path
						d="M0 210 Q90 180 180 205 T400 195 V300 H0 Z"
						fill="var(--ill-kart-aker1)"
					/>
					<path
						d="M0 250 Q120 230 240 250 T400 245 V300 H0 Z"
						fill="var(--ill-kart-aker2)"
					/>
					{/* veier */}
					<path
						d="M40 300 Q140 180 200 140 T360 30"
						stroke="var(--color-canvas)"
						strokeWidth="6"
						fill="none"
					/>
					<path
						d="M0 120 Q120 110 220 150 T400 160"
						stroke="var(--color-canvas)"
						strokeWidth="4"
						fill="none"
					/>
					{/* vann */}
					<ellipse
						cx="320"
						cy="90"
						rx="70"
						ry="34"
						fill="var(--ill-kart-vann)"
					/>
					{/* pin */}
					<g transform="translate(200 130)">
						<path
							d="M0 40 C-18 14 -18 -2 0 -2 C18 -2 18 14 0 40 Z"
							fill="var(--color-primary)"
						/>
						<circle cx="0" cy="10" r="6" fill="var(--color-canvas)" />
					</g>
				</svg>
			</div>
			<figcaption className="flex items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-sm">
				<span className="text-ink-2">{etikett}</span>
				<span className="font-mono text-xs text-ink-3">
					{lat.toFixed(3)}, {lon.toFixed(3)}
				</span>
			</figcaption>
		</figure>
	);
}
