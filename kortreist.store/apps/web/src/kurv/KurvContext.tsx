"use client";

// KurvContext — mikset kurv på tvers av produsenter (§4.3), klient-state med
// localStorage-persistens. Reservasjon/rad-lås håndheves server-side ved checkout
// i produksjon; her holdes kurv-linjene til ordreutkast bygges.

import type { ReactNode } from "react";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";
import type { KurvLinje } from "@/lib/domene";

const LAGER_NOKKEL = "kortreist:kurv:v1";

type KurvCtx = {
	linjer: KurvLinje[];
	antall: number;
	leggTil: (partiId: string, mengde?: number) => void;
	settMengde: (partiId: string, mengde: number) => void;
	fjern: (partiId: string) => void;
	tom: () => void;
	mengdeFor: (partiId: string) => number;
	klar: boolean;
};

const Ctx = createContext<KurvCtx | null>(null);

export function KurvProvider({ children }: { children: ReactNode }) {
	const [linjer, setLinjer] = useState<KurvLinje[]>([]);
	const [klar, setKlar] = useState(false);

	useEffect(() => {
		// Hydrer fra localStorage etter mount — kan ikke leses under SSR, så dette
		// MÅ skje i en effekt (anbefalt mønster for klient-persistert state).
		try {
			const lagret = localStorage.getItem(LAGER_NOKKEL);
			// eslint-disable-next-line react-hooks/set-state-in-effect
			if (lagret) setLinjer(JSON.parse(lagret));
		} catch {
			// korrupt lager → start tomt
		}
		setKlar(true);
	}, []);

	useEffect(() => {
		if (!klar) return;
		try {
			localStorage.setItem(LAGER_NOKKEL, JSON.stringify(linjer));
		} catch {
			// ignorer skrivefeil (privat modus o.l.)
		}
	}, [linjer, klar]);

	const leggTil = useCallback((partiId: string, mengde = 1) => {
		setLinjer((prev) => {
			const finnes = prev.find((l) => l.parti_id === partiId);
			if (finnes) {
				return prev.map((l) =>
					l.parti_id === partiId ? { ...l, mengde: l.mengde + mengde } : l,
				);
			}
			return [...prev, { parti_id: partiId, mengde }];
		});
	}, []);

	const settMengde = useCallback((partiId: string, mengde: number) => {
		setLinjer((prev) =>
			mengde <= 0
				? prev.filter((l) => l.parti_id !== partiId)
				: prev.map((l) => (l.parti_id === partiId ? { ...l, mengde } : l)),
		);
	}, []);

	const fjern = useCallback((partiId: string) => {
		setLinjer((prev) => prev.filter((l) => l.parti_id !== partiId));
	}, []);

	const tom = useCallback(() => setLinjer([]), []);

	const mengdeFor = useCallback(
		(partiId: string) =>
			linjer.find((l) => l.parti_id === partiId)?.mengde ?? 0,
		[linjer],
	);

	const antall = useMemo(
		() => linjer.reduce((s, l) => s + l.mengde, 0),
		[linjer],
	);

	const verdi = useMemo<KurvCtx>(
		() => ({
			linjer,
			antall,
			leggTil,
			settMengde,
			fjern,
			tom,
			mengdeFor,
			klar,
		}),
		[linjer, antall, leggTil, settMengde, fjern, tom, mengdeFor, klar],
	);

	return <Ctx.Provider value={verdi}>{children}</Ctx.Provider>;
}

export function useKurv(): KurvCtx {
	const ctx = useContext(Ctx);
	if (!ctx) throw new Error("useKurv må brukes innenfor KurvProvider");
	return ctx;
}
