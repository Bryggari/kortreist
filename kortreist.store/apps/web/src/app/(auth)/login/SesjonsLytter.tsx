"use client";

// SesjonsLytter — WEB-T04: holder den server-rendrede sesjonsvisningen i synk
// med klient-sesjonen. Browser-klienten leser SAMME cookies som serveren
// (supabase-ssr.ts), så ved innlogging/utlogging i en annen fane re-rendres
// serverkomponentene (router.refresh) og /login viser faktisk tilstand.
// Refresher KUN ved reell tilstandsendring (innlogget ↔ utlogget) — ikke ved
// INITIAL_SESSION eller token-rotasjon.

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { lagSupabaseBrowserKlient } from "@/lib/supabase-ssr";

export function SesjonsLytter() {
	const router = useRouter();
	const sistInnlogget = useRef<boolean | null>(null);

	useEffect(() => {
		const supabase = lagSupabaseBrowserKlient();
		const {
			data: { subscription },
		} = supabase.auth.onAuthStateChange((hendelse, sesjon) => {
			const innlogget = sesjon !== null;
			if (hendelse === "INITIAL_SESSION") {
				sistInnlogget.current = innlogget;
				return;
			}
			if (sistInnlogget.current === innlogget) return;
			sistInnlogget.current = innlogget;
			router.refresh();
		});
		return () => subscription.unsubscribe();
	}, [router]);

	return null;
}
