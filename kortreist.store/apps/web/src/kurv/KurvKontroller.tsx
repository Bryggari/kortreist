"use client";

// KurvKontroller — WEB-T10: klient-kontrollene på /kurv (SSR-siden er server-
// komponent; DB er sannheten). Hver handling kaller en EKSISTERENDE DB-RPC via
// lib/kurv (oppdater_kurv_mengde/fjern_fra_kurv 0010, reserver_for_kurv 0006)
// og re-validerer serverbildet med router.refresh(). Header-telleren følger med
// via KURV_ENDRET_EVENT (lib/kurv melder ny tilstand ved hver mutasjon).
// FEIL ER ALDRI STILLE: role="alert" med handlingsråd; «utsolgt» til taperen
// av et reservasjons-race er en egen, ærlig melding (§14-R2 — ingen backorder).

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Knapp } from "@/components/Knapp";
import type { KurvLinje } from "@/lib/domene";
import {
	fjernFraKurvDb,
	oppdaterKurvMengdeDb,
	RESERVASJON_TTL_SEKUNDER,
	reserverKurv,
} from "@/lib/kurv";

const FEILMELDING: Record<"uinnlogget" | "rpc", string> = {
	uinnlogget: "Du er logget ut. Logg inn på nytt for å endre kurven.",
	rpc: "Endringen ble ikke lagret. Prøv igjen.",
};

/** Mengde-stepper (− N +) for én kurv-linje — SET-mengde via RPC. */
export function KurvLinjeKontroll({
	kurvId,
	partiId,
	navn,
	mengde,
	maks,
}: {
	kurvId: string;
	partiId: string;
	navn: string;
	mengde: number;
	maks: number;
}) {
	const router = useRouter();
	const [feil, setFeil] = useState<string | null>(null);
	const [travel, setTravel] = useState(false);
	const travelRef = useRef(false);

	async function sett(nyMengde: number) {
		if (travelRef.current) return;
		travelRef.current = true;
		setTravel(true);
		setFeil(null);
		try {
			const res = await oppdaterKurvMengdeDb(kurvId, partiId, nyMengde);
			if (!res.ok) {
				setFeil(FEILMELDING[res.feil]);
				return;
			}
			router.refresh(); // SSR-siden re-leses fra DB (mengder/beløp)
		} finally {
			travelRef.current = false;
			setTravel(false);
		}
	}

	return (
		<div>
			<div
				className="inline-flex items-center rounded-md border border-border-strong"
				role="group"
				aria-label={`Antall ${navn}`}
			>
				{/* Del 8/WCAG: ≥ 44px touch-target (h-11/w-11) på alle kontroller. */}
				<button
					onClick={() => sett(mengde - 1)}
					disabled={travel}
					className="grid h-11 w-11 place-items-center text-lg hover:bg-subtle disabled:opacity-40"
					aria-label="Færre"
				>
					−
				</button>
				<span className="w-10 text-center tabular-nums" aria-live="polite">
					{mengde}
				</span>
				<button
					onClick={() => sett(mengde + 1)}
					disabled={travel || mengde >= maks}
					className="grid h-11 w-11 place-items-center text-lg hover:bg-subtle disabled:opacity-40"
					aria-label="Flere"
				>
					+
				</button>
			</div>
			{feil && (
				<p role="alert" className="mt-1.5 text-sm text-error">
					{feil}
				</p>
			)}
		</div>
	);
}

/** «Fjern»-knapp for én kurv-linje — fjern_fra_kurv-RPC (frigir reservasjon). */
export function FjernKnapp({
	kurvId,
	partiId,
	navn,
}: {
	kurvId: string;
	partiId: string;
	navn: string;
}) {
	const router = useRouter();
	const [feil, setFeil] = useState<string | null>(null);
	const travelRef = useRef(false);

	async function fjern() {
		if (travelRef.current) return;
		travelRef.current = true;
		setFeil(null);
		try {
			const res = await fjernFraKurvDb(kurvId, partiId);
			if (!res.ok) {
				setFeil(FEILMELDING[res.feil]);
				return;
			}
			router.refresh();
		} finally {
			travelRef.current = false;
		}
	}

	return (
		<span className="relative inline-block">
			{/* Del 8/WCAG: ≥ 44px touch-target også på tekstlige kurvhandlinger. */}
			<button
				onClick={fjern}
				className="min-h-11 min-w-11 rounded-md px-3 text-sm text-ink-3 hover:bg-subtle hover:text-error"
				aria-label={`Fjern ${navn}`}
			>
				Fjern
			</button>
			{feil && (
				<span
					role="alert"
					className="absolute right-0 top-full z-20 mt-1 block w-48 rounded-md border border-error bg-surface px-3 py-2 text-sm text-error shadow-[var(--shadow-md)]"
				>
					{feil}
				</span>
			)}
		</span>
	);
}

/**
 * «Reserver og gå til kassen» — kaller reserver_for_kurv (TTL + rad-lås,
 * §14-R2) for hver linje. Alle reservert → /checkout. Tapte noen racet →
 * ærlig «utsolgt»-melding med varenavn, og siden re-leses fra DB.
 */
export function ReserverKnapp({
	kurvId,
	linjer,
	navnPerParti,
}: {
	kurvId: string;
	linjer: KurvLinje[];
	navnPerParti: Record<string, string>;
}) {
	const router = useRouter();
	const [melding, setMelding] = useState<string | null>(null);
	const [travel, setTravel] = useState(false);
	const travelRef = useRef(false);

	async function reserver() {
		if (travelRef.current) return;
		travelRef.current = true;
		setTravel(true);
		setMelding(null);
		try {
			const utfall = await reserverKurv(kurvId, linjer);
			if (utfall.status === "uinnlogget") {
				router.push("/login");
				return;
			}
			if (utfall.status === "reservert") {
				router.push("/checkout");
				return;
			}
			// Avvist: taperen får «utsolgt» (ingen backorder, §14-R2).
			if (utfall.utsolgte.length > 0) {
				const navn = utfall.utsolgte
					.map((id) => navnPerParti[id] ?? "en vare")
					.join(", ");
				setMelding(
					`Utsolgt: ${navn}. Noen rakk å reservere før deg — fjern varen fra kurven, eller prøv igjen senere.`,
				);
			} else {
				setMelding("Reservasjonen feilet. Prøv igjen.");
			}
			router.refresh(); // vis oppdatert tilgjengelighet fra DB
		} finally {
			travelRef.current = false;
			setTravel(false);
		}
	}

	return (
		<div>
			<Knapp full onClick={reserver} disabled={travel || linjer.length === 0}>
				{travel ? "Reserverer …" : "Reserver og gå til kassen"}
			</Knapp>
			<p className="mt-2 text-xs text-ink-3">
				Varene holdes av til deg i {Math.round(RESERVASJON_TTL_SEKUNDER / 60)}{" "}
				minutter mens du betaler.
			</p>
			{melding && (
				<p role="alert" className="mt-2 text-sm text-error">
					{melding}
				</p>
			)}
		</div>
	);
}
