"use client";

// VippsExpress — «Vipps hurtigkjøp» above the fold (design-kanon §5, §4.4).
// Legger varen i kurv og sender til checkout med express-flagg. Vipps-merkevarefarge.

import { useRouter } from "next/navigation";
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

	if (utsolgt) return null;

	return (
		<button
			onClick={() => {
				leggTil(partiId, 1);
				router.push("/checkout?express=1");
			}}
			style={{ backgroundColor: VIPPS }}
			className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-md px-5 font-semibold text-white transition-transform active:scale-[0.98] focus-visible:outline-2"
		>
			Hurtigkjøp med
			<span className="font-bold tracking-tight">Vipps</span>
		</button>
	);
}
