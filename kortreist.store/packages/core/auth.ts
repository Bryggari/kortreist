import type { Session, Subscription, User } from "@supabase/supabase-js";
import type { Tables } from "./db.types";
import { hentAktivKlient } from "./supabase";

/**
 * BrukerRad — `public.bruker`, hentet fra genererte typer (kanon §18.4-G4).
 * Håndskrevet speil pensjonert i WEB-T32.
 */
export type BrukerRad = Tables<"bruker">;

export type SelvbetjentRolle = "produsent" | "forbruker" | "sjafor";

export type AuthResultat =
	| { ok: true; bruker: User }
	| { ok: false; feil: string };

export type SesjonResultat =
	| { ok: true; sesjon: Session | null }
	| { ok: false; feil: string };

/**
 * Registrer ny bruker med epost + passord.
 * Trigger `trg_handle_new_auth_user` (mig. 0003) auto-oppretter `public.bruker`-rad.
 */
export async function signUpMedEpost(
	epost: string,
	passord: string,
): Promise<AuthResultat> {
	const supabase = hentAktivKlient();
	const { data, error } = await supabase.auth.signUp({
		email: epost,
		password: passord,
	});
	if (error) {
		return { ok: false, feil: oversettAuthFeil(error.message) };
	}
	if (!data.user) {
		return { ok: false, feil: "Ingen bruker returnert fra Supabase." };
	}
	return { ok: true, bruker: data.user };
}

/**
 * Logg inn med epost + passord. Returnerer brukerobjekt eller feilmelding.
 */
export async function loggInn(
	epost: string,
	passord: string,
): Promise<AuthResultat> {
	const supabase = hentAktivKlient();
	const { data, error } = await supabase.auth.signInWithPassword({
		email: epost,
		password: passord,
	});
	if (error) {
		return { ok: false, feil: oversettAuthFeil(error.message) };
	}
	if (!data.user) {
		return { ok: false, feil: "Innlogging feilet — ingen bruker." };
	}
	return { ok: true, bruker: data.user };
}

/**
 * Logg ut gjeldende bruker (lokal session ryddes).
 */
export async function loggUt(): Promise<{ ok: boolean; feil?: string }> {
	const supabase = hentAktivKlient();
	const { error } = await supabase.auth.signOut();
	if (error) {
		return { ok: false, feil: error.message };
	}
	return { ok: true };
}

/**
 * Hent gjeldende sesjon (eller null).
 */
export async function hentSesjon(): Promise<SesjonResultat> {
	const supabase = hentAktivKlient();
	const { data, error } = await supabase.auth.getSession();
	if (error) {
		return { ok: false, feil: error.message };
	}
	return { ok: true, sesjon: data.session };
}

/**
 * Hent BrukerRad fra `public.bruker` for innlogget bruker.
 * Returnerer null hvis ikke innlogget eller raden mangler.
 */
export async function hentGjeldendeBruker(): Promise<BrukerRad | null> {
	const supabase = hentAktivKlient();
	const sesjon = await supabase.auth.getSession();
	const auth = sesjon.data.session?.user;
	if (!auth) {
		return null;
	}
	const { data, error } = await supabase
		.from("bruker")
		.select("id, auth_user_id, rolle, samtykker, opprettet")
		.eq("auth_user_id", auth.id)
		.maybeSingle();
	if (error) {
		return null;
	}
	return (data as BrukerRad | null) ?? null;
}

/**
 * Sett min rolle via RPC `sett_min_rolle`. Admin ikke tillatt fra klient.
 */
export async function settMinRolle(
	rolle: SelvbetjentRolle,
): Promise<{ ok: boolean; feil?: string }> {
	const supabase = hentAktivKlient();
	const { error } = await supabase.rpc("sett_min_rolle", { ny_rolle: rolle });
	if (error) {
		return { ok: false, feil: error.message };
	}
	return { ok: true };
}

/**
 * Lytt på auth-endringer. Returnerer subscription man kan `unsubscribe()`.
 */
export function lyttPåAuth(cb: (sesjon: Session | null) => void): Subscription {
	const supabase = hentAktivKlient();
	const { data } = supabase.auth.onAuthStateChange((_event, sesjon) => {
		cb(sesjon);
	});
	return data.subscription;
}

/**
 * Oversett vanlige Supabase Auth-feilmeldinger til norsk.
 */
function oversettAuthFeil(melding: string): string {
	const lavMelding = melding.toLowerCase();
	if (lavMelding.includes("invalid login credentials")) {
		return "Feil epost eller passord.";
	}
	if (lavMelding.includes("user already registered")) {
		return "Eposten er allerede registrert. Prøv å logge inn.";
	}
	if (lavMelding.includes("password should be at least")) {
		return "Passordet er for kort. Minst 6 tegn.";
	}
	if (lavMelding.includes("email not confirmed")) {
		return "Eposten er ikke bekreftet enda.";
	}
	if (lavMelding.includes("rate limit")) {
		return "For mange forsøk. Vent et øyeblikk.";
	}
	return melding;
}
