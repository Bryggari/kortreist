"use client";

// KurvContext — WEB-T10: DB-kurven er innlogget brukers kurv (§4.3/§14-R2).
// localStorage-kurven er pensjonert: tilstanden her er et KLIENT-SPEIL av
// kurv-tabellen (lest under RLS ved sidelast), og ALLE mutasjoner går via de
// eksisterende DB-RPC-ene i lib/kurv (legg_i_kurv 0013, oppdater_kurv_mengde/
// fjern_fra_kurv 0010) — aldri klientside-reimplementasjon (byggespec §10/F4).
// Uinnlogget har ingen kurv; «Legg i kurv» sender da til /login (samme regel
// som HjerteToggle). Mutasjoner melder ny tilstand via KURV_ENDRET_EVENT, så
// Header-telleren følger DB-kurven uansett hvor endringen skjedde.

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
import {
	fjernFraKurvDb,
	hentMinKurv,
	KURV_ENDRET_EVENT,
	leggIKurvDb,
	type MinKurv,
	oppdaterKurvMengdeDb,
} from "@/lib/kurv";
import { lagSupabaseBrowserKlient } from "@/lib/supabase-ssr";

/** Utfall av en kurv-mutasjon — kalleren viser feil/innlogging selv. */
export type KurvUtfall = "ok" | "uinnlogget" | "feil";

type KurvCtx = {
	linjer: KurvLinje[];
	antall: number;
	leggTil: (partiId: string, mengde?: number) => Promise<KurvUtfall>;
	settMengde: (partiId: string, mengde: number) => Promise<KurvUtfall>;
	fjern: (partiId: string) => Promise<KurvUtfall>;
	tom: () => void;
	mengdeFor: (partiId: string) => number;
	klar: boolean;
};

const Ctx = createContext<KurvCtx | null>(null);

const TOM: MinKurv = { kurvId: "", linjer: [] };

export function KurvProvider({ children }: { children: ReactNode }) {
	const [kurv, setKurv] = useState<MinKurv>(TOM);
	const [klar, setKlar] = useState(false);

	useEffect(() => {
		let montert = true;
		// Hydrer fra DB-kurven (RLS: kun egen) etter mount. Uinnlogget eller
		// lesefeil → tom teller (ærlig fallback; /kurv-siden viser ekte SSR-feil).
		(async () => {
			try {
				const sb = lagSupabaseBrowserKlient();
				const {
					data: { session },
				} = await sb.auth.getSession();
				if (!session) return;
				const minKurv = await hentMinKurv(sb);
				if (montert && minKurv) setKurv(minKurv);
			} catch {
				// lesefeil ved sidelast — telleren forblir tom til neste endring
			} finally {
				if (montert) setKlar(true);
			}
		})();

		// Mutasjoner (lib/kurv) melder ny DB-tilstand hit — én sannhet.
		const lytter = (hendelse: Event) => {
			const detalj = (hendelse as CustomEvent<MinKurv | null>).detail;
			setKurv(detalj ?? TOM);
		};
		window.addEventListener(KURV_ENDRET_EVENT, lytter);
		return () => {
			montert = false;
			window.removeEventListener(KURV_ENDRET_EVENT, lytter);
		};
	}, []);

	const leggTil = useCallback(
		async (partiId: string, mengde = 1): Promise<KurvUtfall> => {
			const res = await leggIKurvDb(partiId, mengde);
			if (res.ok) return "ok"; // ny tilstand kommer via KURV_ENDRET_EVENT
			return res.feil === "uinnlogget" ? "uinnlogget" : "feil";
		},
		[],
	);

	const settMengde = useCallback(
		async (partiId: string, mengde: number): Promise<KurvUtfall> => {
			if (!kurv.kurvId) return "feil";
			const res = await oppdaterKurvMengdeDb(kurv.kurvId, partiId, mengde);
			if (res.ok) return "ok";
			return res.feil === "uinnlogget" ? "uinnlogget" : "feil";
		},
		[kurv.kurvId],
	);

	const fjern = useCallback(
		async (partiId: string): Promise<KurvUtfall> => {
			if (!kurv.kurvId) return "feil";
			const res = await fjernFraKurvDb(kurv.kurvId, partiId);
			if (res.ok) return "ok";
			return res.feil === "uinnlogget" ? "uinnlogget" : "feil";
		},
		[kurv.kurvId],
	);

	// Tøm DB-kurven linje for linje via fjern_fra_kurv (frigir reservasjoner).
	// Fire-and-forget: brukes av checkout-prototypen etter fullført «ordre».
	const tom = useCallback(() => {
		if (!kurv.kurvId) return;
		const { kurvId, linjer } = kurv;
		void (async () => {
			for (const linje of linjer) {
				await fjernFraKurvDb(kurvId, linje.parti_id);
			}
		})();
	}, [kurv]);

	const mengdeFor = useCallback(
		(partiId: string) =>
			kurv.linjer.find((l) => l.parti_id === partiId)?.mengde ?? 0,
		[kurv.linjer],
	);

	const antall = useMemo(
		() => kurv.linjer.reduce((s, l) => s + l.mengde, 0),
		[kurv.linjer],
	);

	const verdi = useMemo<KurvCtx>(
		() => ({
			linjer: kurv.linjer,
			antall,
			leggTil,
			settMengde,
			fjern,
			tom,
			mengdeFor,
			klar,
		}),
		[kurv.linjer, antall, leggTil, settMengde, fjern, tom, mengdeFor, klar],
	);

	return <Ctx.Provider value={verdi}>{children}</Ctx.Provider>;
}

export function useKurv(): KurvCtx {
	const ctx = useContext(Ctx);
	if (!ctx) throw new Error("useKurv må brukes innenfor KurvProvider");
	return ctx;
}
