"use client";

// HjerteToggle — WEB-T22: lagre/fjerne favoritt-produkt/-produsent med
// optimistisk UI (design-kanon §1/§3: respons < 400ms — hjertet skifter
// UMIDDELBART ved klikk, og reverteres kun hvis DB-skrivingen feiler).
// Tilstand leses én gang per sidelast via delt cache i lib/favoritt
// (24 varekort gir ÉN spørring). Uinnlogget klikk → /login.
// FEIL ER ALDRI STILLE: laste-/lagrefeil reverterer optimistisk tilstand OG
// viser synlig feilmelding (role="alert") med konkret handlingsråd («Prøv
// igjen») ved knappen. Lastefeil forveksles ikke med uinnlogget — kun
// bekreftet manglende sesjon sender til /login.
// Del 8/WCAG: 44px target, aria-pressed + tekstlig etikett (tilstand bæres
// av form — fylt vs. kontur — og tekst, aldri farge alene), token-farger,
// ingen literal motion-varighet (Tailwind-utility, reduced-motion-trygg
// via global skalar).

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
	type FavorittType,
	hentMineFavoritter,
	settFavoritt,
} from "@/lib/favoritt";

export function HjerteToggle({
	type,
	malId,
	navn,
	className = "",
}: {
	type: FavorittType;
	malId: string;
	navn: string;
	className?: string;
}) {
	const router = useRouter();
	const [aktiv, setAktiv] = useState(false);
	const [feil, setFeil] = useState<string | null>(null);
	const travel = useRef(false);
	const feilTimer = useRef<number | null>(null);

	useEffect(() => {
		let montert = true;
		hentMineFavoritter()
			.then((sett) => {
				if (montert && sett) setAktiv(sett[type].has(malId));
			})
			.catch(() => {
				// Stille ved sidelast (ingen interaksjon ennå) — et klikk laster
				// på nytt og viser synlig feilmelding hvis det fortsatt feiler.
			});
		return () => {
			montert = false;
			if (feilTimer.current !== null) window.clearTimeout(feilTimer.current);
		};
	}, [type, malId]);

	function visFeil(melding: string) {
		setFeil(melding);
		if (feilTimer.current !== null) window.clearTimeout(feilTimer.current);
		feilTimer.current = window.setTimeout(() => setFeil(null), 8000);
	}

	async function klikk() {
		if (travel.current) return;
		travel.current = true;
		setFeil(null);
		try {
			let sett = null;
			try {
				sett = await hentMineFavoritter();
			} catch {
				// Lastefeil ≠ uinnlogget: ikke send brukeren til /login.
				visFeil("Fikk ikke lastet favorittene dine. Prøv igjen.");
				return;
			}
			if (!sett) {
				router.push("/login");
				return;
			}
			const ny = !aktiv;
			setAktiv(ny); // optimistisk — umiddelbar respons
			try {
				await settFavoritt(type, malId, ny);
			} catch {
				setAktiv(!ny); // revert ved feil (ærlig tilstand) — aldri stille:
				visFeil(
					ny
						? "Favoritten ble ikke lagret. Prøv igjen."
						: "Favoritten ble ikke fjernet. Prøv igjen.",
				);
			}
		} finally {
			travel.current = false;
		}
	}

	const etikett = aktiv
		? `Fjern ${navn} fra favoritter`
		: `Lagre ${navn} som favoritt`;

	return (
		<span className={`relative inline-block ${className}`}>
			<button
				type="button"
				onClick={klikk}
				aria-pressed={aktiv}
				aria-label={etikett}
				title={etikett}
				data-favoritt={type}
				className={`grid h-11 w-11 place-items-center rounded-full border border-border bg-surface/90 shadow-[var(--shadow-sm)] backdrop-blur transition-transform hover:bg-subtle active:scale-[0.94] focus-visible:outline-2 focus-visible:outline-primary ${
					aktiv ? "text-accent" : "text-ink-2"
				}`}
			>
				<svg viewBox="0 0 24 24" className="h-6 w-6" aria-hidden="true">
					<path
						d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
						fill={aktiv ? "currentColor" : "none"}
						stroke="currentColor"
						strokeWidth="1.7"
						strokeLinejoin="round"
					/>
				</svg>
			</button>
			{feil && (
				<span
					role="alert"
					className="absolute right-0 top-full z-20 mt-1.5 block w-48 rounded-md border border-error bg-surface px-3 py-2 text-sm text-error shadow-[var(--shadow-md)]"
				>
					{feil}
				</span>
			)}
		</span>
	);
}
