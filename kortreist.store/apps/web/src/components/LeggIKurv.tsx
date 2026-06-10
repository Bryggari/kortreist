"use client";

// LeggIKurv — optimistisk «Legg i kurv» (design-kanon §1: optimistisk UI).
// Viser umiddelbar bekreftelse; token-styrt, reduced-motion-trygt.

import { useState } from "react";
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
	const { leggTil } = useKurv();
	const [lagt, setLagt] = useState(false);

	if (utsolgt) {
		return (
			<Knapp variant="secondary" full={full} disabled>
				Utsolgt
			</Knapp>
		);
	}

	return (
		<Knapp
			variant={lagt ? "secondary" : "primary"}
			full={full}
			aria-live="polite"
			onClick={() => {
				leggTil(partiId, 1);
				setLagt(true);
				window.setTimeout(() => setLagt(false), 1600);
			}}
		>
			{lagt ? "Lagt i kurv ✓" : label}
		</Knapp>
	);
}
