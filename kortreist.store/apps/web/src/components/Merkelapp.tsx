// Merkelapp — klasse 2 / rabatt / verifisert-kjøper / advarsel (design-kanon §3).

import type { ReactNode } from "react";

type Tone =
	| "klasse2"
	| "rabatt"
	| "verifisert"
	| "advarsel"
	| "noytral"
	| "proveny";

const toner: Record<Tone, string> = {
	klasse2: "bg-klasse2-bg text-klasse2-text",
	rabatt: "bg-success/12 text-success",
	verifisert: "bg-verifisert-bg text-verifisert-text",
	advarsel: "bg-warning/15 text-warning",
	noytral: "bg-subtle text-ink-2",
	proveny: "bg-accent/12 text-accent-pressed",
};

export function Merkelapp({
	tone = "noytral",
	children,
	className = "",
}: {
	tone?: Tone;
	children: ReactNode;
	className?: string;
}) {
	return (
		<span
			className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${toner[tone]} ${className}`}
		>
			{children}
		</span>
	);
}
