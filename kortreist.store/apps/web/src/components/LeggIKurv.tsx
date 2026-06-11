"use client";

// LeggIKurv — WEB-T10: «Legg i kurv» skriver til DB-kurven via legg_i_kurv-
// RPC (0013, gjennom KurvContext) — aldri klientside-kurv. Optimistisk tonet
// bekreftelse først NÅR DB-skrivingen lyktes (ærlig tilstand). Uinnlogget →
// /login (samme regel som HjerteToggle). FEIL ER ALDRI STILLE: synlig
// role="alert" med handlingsråd. Token-styrt, reduced-motion-trygt.

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useKurv } from "@/kurv/KurvContext";
import { Knapp } from "./Knapp";

export function LeggIKurv({
	partiId,
	utsolgt = false,
	full = false,
	label = "Legg i kurv",
}: {
	partiId: string;
	utsolgt?: boolean;
	full?: boolean;
	label?: string;
}) {
	const router = useRouter();
	const { leggTil } = useKurv();
	const [lagt, setLagt] = useState(false);
	const [feil, setFeil] = useState<string | null>(null);
	const travel = useRef(false);
	const lagtTimer = useRef<number | null>(null);
	const feilTimer = useRef<number | null>(null);

	useEffect(() => {
		return () => {
			if (lagtTimer.current !== null) window.clearTimeout(lagtTimer.current);
			if (feilTimer.current !== null) window.clearTimeout(feilTimer.current);
		};
	}, []);

	if (utsolgt) {
		return (
			<Knapp variant="secondary" full={full} disabled>
				Utsolgt
			</Knapp>
		);
	}

	async function klikk() {
		if (travel.current) return;
		travel.current = true;
		setFeil(null);
		try {
			const utfall = await leggTil(partiId, 1);
			if (utfall === "uinnlogget") {
				router.push("/login");
				return;
			}
			if (utfall === "feil") {
				setFeil("Varen ble ikke lagt i kurven. Prøv igjen.");
				if (feilTimer.current !== null) window.clearTimeout(feilTimer.current);
				feilTimer.current = window.setTimeout(() => setFeil(null), 8000);
				return;
			}
			setLagt(true);
			if (lagtTimer.current !== null) window.clearTimeout(lagtTimer.current);
			lagtTimer.current = window.setTimeout(() => setLagt(false), 1600);
		} finally {
			travel.current = false;
		}
	}

	return (
		<span className={`relative ${full ? "block" : "inline-block"}`}>
			<Knapp
				variant={lagt ? "secondary" : "primary"}
				full={full}
				aria-live="polite"
				onClick={klikk}
			>
				{lagt ? "Lagt i kurv ✓" : label}
			</Knapp>
			{feil && (
				<span
					role="alert"
					className="absolute left-0 top-full z-20 mt-1.5 block w-56 rounded-md border border-error bg-surface px-3 py-2 text-sm text-error shadow-[var(--shadow-md)]"
				>
					{feil}
				</span>
			)}
		</span>
	);
}
