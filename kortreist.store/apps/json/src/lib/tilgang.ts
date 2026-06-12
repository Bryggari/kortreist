// tilgang.ts — håndheving av tilgangsnivåene N1/N2/N3 (WEB-T49, spec/06
// §M7/§M7b). Nivå-, utløps- og cap-håndheving skjer HER i route-laget;
// datatilgang håndheves av RLS som den delegerte brukeren (§M7: agenten
// får aldri mer enn brukeren den representerer — nøkkel-scope er i
// TILLEGG, aldri i stedet).
//
// Demo-/pre-registreringsfase (spec/06 §M7 [D]): nøkkelens sub_epost er en
// lokal testkonto (Ole/Kari — ingen ekte PII), og serveren logger inn som
// den brukeren med passord fra env (KORTREIST_AGENT_BRUKER_PASSORD) mot
// den LOKALE stacken. Mot lansering byttes dette til delegert Supabase
// Auth/MCP-OAuth uten kontraktsendring — route-lagets nivåhåndheving og
// RLS-bindingen er identiske.
//
// Spend-ledger («spend-cap per fullmakt», §M7b N3): akkumulert forbruk per
// nøkkel-kid i prosessminne (globalThis-symbol — samme dokumenterte
// enprosess-avgrensning som vipps/retur-fullføringskartet). Selve
// ordrebeløpet kommer ALLTID fra DB/RPC.

import type { Database } from "@kortreist/core/db.types";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { type AgentFullmakt, lesAgentNokkel } from "@/lib/nokkel";
import { feilMedRemediation } from "@/lib/svar";

type Klient = SupabaseClient<Database>;

const NIVAA_RANG = { N1: 1, N2: 2, N3: 3 } as const;

export type TilgangsResultat =
	| { ok: true; fullmakt: AgentFullmakt }
	| { ok: false; svar: Response };

/**
 * Krev nøkkel med minst gitt nivå. Feil → ferdig maskinlesbart svar med
 * remediation (aldri opakt 401/403, §M6).
 */
export function krevNivaa(
	request: Request,
	minst: "N1" | "N2" | "N3",
): TilgangsResultat {
	const res = lesAgentNokkel(request.headers.get("authorization"));
	if (!res.ok) {
		return {
			ok: false,
			svar: feilMedRemediation(
				res.status,
				res.feil,
				res.melding,
				res.remediation,
			),
		};
	}
	if (NIVAA_RANG[res.fullmakt.niva] < NIVAA_RANG[minst]) {
		return {
			ok: false,
			svar: feilMedRemediation(
				403,
				"nivaa_utilstrekkelig",
				`Nøkkelens tilgangsnivå er ${res.fullmakt.niva}; handlingen krever ${minst}.`,
				minst === "N3"
					? "Fullføring av kjøp krever en N3-nøkkel (full handel, med beløpstak). Be brukeren utstede N3-fullmakt, eller overlat betalingen til brukeren i app/web — kurven er delt."
					: "Skriving til kurv/checkout krever en N2-nøkkel (kurv) eller N3 (handel). Be brukeren utstede en nøkkel med riktig nivå.",
				{ niva: res.fullmakt.niva, krever: minst },
			),
		};
	}
	return { ok: true, fullmakt: res.fullmakt };
}

// ------------------------------------------------------------------
// Delegert bruker-klient (RLS-bundet). Sesjon caches per e-post og
// fornyes når access-token nærmer seg utløp.
// ------------------------------------------------------------------

type CachetSesjon = { klient: Klient; utloperMs: number };

const SESJON_NOKKEL = Symbol.for("kortreist.json.agentsesjoner");

function hentSesjonskart(): Map<string, CachetSesjon> {
	const global = globalThis as {
		[SESJON_NOKKEL]?: Map<string, CachetSesjon>;
	};
	if (!global[SESJON_NOKKEL]) global[SESJON_NOKKEL] = new Map();
	return global[SESJON_NOKKEL];
}

export type KlientResultat =
	| { ok: true; klient: Klient }
	| { ok: false; svar: Response };

/**
 * Supabase-klient autentisert som fullmaktens bruker (anon-nøkkel +
 * bruker-JWT — service-role brukes ALDRI, §M9). All lesing/skriving
 * gjennom denne er underlagt nøyaktig samme RLS som app/web.
 */
export async function klientForFullmakt(
	fullmakt: AgentFullmakt,
): Promise<KlientResultat> {
	const kart = hentSesjonskart();
	const cachet = kart.get(fullmakt.sub_epost);
	if (cachet && cachet.utloperMs - Date.now() > 60_000) {
		return { ok: true, klient: cachet.klient };
	}

	const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
	const anonKey =
		process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY;
	const passord = process.env.KORTREIST_AGENT_BRUKER_PASSORD;
	if (!url || !anonKey || !passord) {
		return {
			ok: false,
			svar: feilMedRemediation(
				503,
				"delegering_utilgjengelig",
				"Serveren er ikke konfigurert for delegert agent-tilgang (demo-fasen krever KORTREIST_AGENT_BRUKER_PASSORD).",
				"Dette er en server-konfigurasjonsfeil — prøv igjen senere. Lesing uten nøkkel virker fortsatt.",
			),
		};
	}

	const klient = createClient<Database>(url, anonKey, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
	const innlogging = await klient.auth.signInWithPassword({
		email: fullmakt.sub_epost,
		password: passord,
	});
	if (innlogging.error || !innlogging.data.session) {
		return {
			ok: false,
			svar: feilMedRemediation(
				401,
				"delegering_avvist",
				`Nøkkelens bruker «${fullmakt.sub_epost}» kunne ikke delegeres på denne serveren.`,
				"Nøkkelen peker på en konto som ikke finnes her. Be brukeren utstede en ny nøkkel fra sin egen konto.",
			),
		};
	}
	const utloperMs = (innlogging.data.session.expires_at ?? 0) * 1000;
	kart.set(fullmakt.sub_epost, { klient, utloperMs });
	return { ok: true, klient };
}

// ------------------------------------------------------------------
// Spend-ledger per fullmakt (N3) — beløp inkl. mva, fra DB/RPC.
// ------------------------------------------------------------------

const FORBRUK_NOKKEL = Symbol.for("kortreist.json.spendledger");

function hentForbrukskart(): Map<string, number> {
	const global = globalThis as { [FORBRUK_NOKKEL]?: Map<string, number> };
	if (!global[FORBRUK_NOKKEL]) global[FORBRUK_NOKKEL] = new Map();
	return global[FORBRUK_NOKKEL];
}

/** Gjenstående beløp på fullmaktens cap; null = ingen cap satt. */
export function gjenstaaendeCap(fullmakt: AgentFullmakt): number | null {
	if (fullmakt.spend_cap_nok === null) return null;
	const brukt = hentForbrukskart().get(fullmakt.kid) ?? 0;
	return Math.max(0, fullmakt.spend_cap_nok - brukt);
}

/** Registrer fullført kjøp på fullmakten (beløp fra RPC-kvitteringen). */
export function registrerForbruk(
	fullmakt: AgentFullmakt,
	belopNok: number,
): void {
	const kart = hentForbrukskart();
	kart.set(fullmakt.kid, (kart.get(fullmakt.kid) ?? 0) + belopNok);
}

// ------------------------------------------------------------------
// Audit (§M7b «full audit»): strukturert logglinje per handling.
// ------------------------------------------------------------------

export function auditLogg(
	fullmakt: AgentFullmakt | null,
	handling: string,
	utfall: string,
	detaljer: Record<string, unknown> = {},
): void {
	console.log(
		JSON.stringify({
			kanal: "apps/json",
			tid: new Date().toISOString(),
			kid: fullmakt?.kid ?? null,
			niva: fullmakt?.niva ?? null,
			bruker: fullmakt?.sub_epost ?? null,
			handling,
			utfall,
			...detaljer,
		}),
	);
}
