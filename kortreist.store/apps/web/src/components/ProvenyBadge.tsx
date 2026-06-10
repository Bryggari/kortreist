// ProvenyBadge — andelen av kjøpet som går til bonden. Kjerne mot disintermediering
// (§1/§19): proveny + kvalitetsklasse følger ALLTID med i strukturert data.

import { Merkelapp } from "./Merkelapp";

export function ProvenyBadge({
	andel,
	className = "",
}: {
	andel: number;
	className?: string;
}) {
	const prosent = Math.round(andel * 100);
	return (
		<Merkelapp tone="proveny" className={className}>
			<svg viewBox="0 0 16 16" className="h-3.5 w-3.5" aria-hidden="true">
				<path
					d="M8 1.5l1.8 3.7 4 .6-2.9 2.8.7 4L8 12.5 4.4 14.6l.7-4L2.2 5.8l4-.6z"
					fill="currentColor"
					opacity="0.85"
				/>
			</svg>
			{`${prosent} % til bonden`}
		</Merkelapp>
	);
}
