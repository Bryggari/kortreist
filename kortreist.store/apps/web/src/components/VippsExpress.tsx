"use client";

// VippsExpress — «Vipps hurtigkjøp» above the fold (design-kanon §5, §4.4).
// WEB-T10: legger varen i DB-kurven via legg_i_kurv-RPC (KurvContext) og
// venter på at skrivingen lykkes FØR redirect til checkout (ellers kan kassen
// åpne uten varen). Uinnlogget → /login; feil er aldri stille (role="alert").
// Vipps-merkevarefarge fra token-laget.

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { useKurv } from "@/kurv/KurvContext";

// Vipps-merkevarefarge fra token-laget (theme.ekstern.vipps → --ekstern-vipps).
const VIPPS = "var(--ekstern-vipps)";

export function VippsExpress({
	partiId,
	utsolgt = false,
}: {
	partiId: string;
	utsolgt?: boolean;
}) {
	const { leggTil } = useKurv();
	const router = useRouter();
	const [feil, setFeil] = useState<string | null>(null);
	const travel = useRef(false);

	if (utsolgt) return null;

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
				return;
			}
			router.push("/checkout?express=1");
		} finally {
			travel.current = false;
		}
	}

	return (
		<span className="relative block">
			<button
				onClick={klikk}
				style={{ backgroundColor: VIPPS }}
				className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md px-5 font-semibold text-white transition-transform active:scale-[0.98] focus-visible:outline-2"
			>
				Hurtigkjøp med
				<span className="font-bold tracking-tight">Vipps</span>
			</button>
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
