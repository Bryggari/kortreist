// Knapp — primær/sekundær knapp (design-kanon §3). minHeight 44, radius md, pressed-state.
// Token-styrt bevegelse, reduced-motion-trygt via global CSS.

import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "accent";

const base =
	"inline-flex items-center justify-center gap-2 rounded-md px-5 font-medium transition-transform active:scale-[0.98] focus-visible:outline-2 disabled:cursor-not-allowed disabled:opacity-50";
const minH = "min-h-[44px]";

const variants: Record<Variant, string> = {
	primary: "bg-primary text-on-primary hover:bg-primary-pressed",
	// WEB-T46 (WCAG 1.4.3): hvit tekst på `accent` (#C2742D) ga 3,6:1 — under
	// 4,5:1 for normal knappetekst. `accent-pressed` (#9A5212) gir 5,85:1.
	// Hover mørkner ytterligere (brightness-95) så også hover-tilstand klarer AA.
	accent:
		"bg-accent-pressed text-on-primary hover:bg-accent-pressed hover:brightness-95",
	secondary: "border border-border-strong bg-surface text-ink hover:bg-subtle",
	ghost: "text-primary hover:bg-subtle",
};

export function Knapp({
	variant = "primary",
	className = "",
	full = false,
	children,
	...rest
}: {
	variant?: Variant;
	full?: boolean;
	children: ReactNode;
} & ComponentProps<"button">) {
	return (
		<button
			className={`${base} ${minH} ${variants[variant]} ${full ? "w-full" : ""} ${className}`}
			{...rest}
		>
			{children}
		</button>
	);
}

export function KnappLenke({
	variant = "primary",
	className = "",
	full = false,
	href,
	children,
	...rest
}: {
	variant?: Variant;
	full?: boolean;
	href: string;
	children: ReactNode;
} & Omit<ComponentProps<typeof Link>, "href">) {
	return (
		<Link
			href={href}
			className={`${base} ${minH} ${variants[variant]} ${full ? "w-full" : ""} ${className}`}
			{...rest}
		>
			{children}
		</Link>
	);
}
