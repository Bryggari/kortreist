// ProvenyHistorie (web) — progressiv proveny-avsløring (funksjonsspec §3.2,
// rapport §14; design-kanon: maks 2 nivå). Nivå 1: produsentfoto + avledet
// kort_historie (core §18.3). Nivå 2: full historie i <details>/<summary> —
// native HTML, server-rendret og uten JS-krav: HELE historien står i rå
// HTML (SSR/agent-lesbarhet, kanon §17). Seed-foto (Pexels) merkes som
// illustrasjonsfoto — aldri presentert som ekte gårdsbilde (§4.2b).

import Image from "next/image";

export function ProvenyHistorie({
	navn,
	bildeUrl,
	historie,
	kortHistorie,
}: {
	navn: string;
	bildeUrl?: string;
	historie: string;
	kortHistorie: string;
}) {
	const fullTekst = historie.trim();
	const kortTekst = kortHistorie.trim();
	// Nivå 2 finnes kun når den avledede kortversjonen faktisk er en
	// trunkering — ellers er hele historien allerede vist i nivå 1.
	const harNivaaTo = fullTekst !== "" && fullTekst !== kortTekst;
	const erIllustrasjon = !!bildeUrl && bildeUrl.includes("/seed/");

	return (
		<section
			aria-label={`Historien om ${navn}`}
			className="grid gap-6 md:grid-cols-[1fr_1.2fr] md:items-start"
		>
			{bildeUrl ? (
				<div className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border">
					<Image
						src={bildeUrl}
						alt={
							erIllustrasjon
								? `${navn} (illustrasjonsfoto)`
								: `Bilde av ${navn}`
						}
						fill
						sizes="(max-width: 768px) 100vw, 420px"
						className="object-cover"
					/>
					{erIllustrasjon && (
						<span className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-xs font-medium leading-none text-white">
							Illustrasjonsfoto
						</span>
					)}
				</div>
			) : (
				<div
					role="img"
					aria-label={`${navn} (illustrasjon)`}
					className="flex aspect-[4/3] items-center justify-center rounded-lg border border-border bg-subtle"
				>
					<span className="serif px-6 text-center text-2xl text-ink-3">
						{navn}
					</span>
				</div>
			)}

			<div>
				<h2 className="serif text-2xl text-ink">Historien bak maten</h2>
				{fullTekst === "" ? (
					<p className="mt-3 max-w-prose text-ink-3">
						Produsenten har ikke skrevet historien sin ennå.
					</p>
				) : (
					<>
						<p className="mt-3 max-w-prose text-lg text-ink-2">{kortTekst}</p>
						{harNivaaTo && (
							<details className="group mt-1 max-w-prose">
								{/* 44px touch-target (design-kanon, Del 8) på interaktiv kontroll */}
								<summary className="inline-flex min-h-[44px] cursor-pointer list-none items-center text-sm font-medium text-primary hover:underline">
									<span className="group-open:hidden">Les hele historien</span>
									<span className="hidden group-open:inline">Vis mindre</span>
								</summary>
								<p className="mt-3 text-ink-2">{fullTekst}</p>
							</details>
						)}
					</>
				)}
			</div>
		</section>
	);
}
