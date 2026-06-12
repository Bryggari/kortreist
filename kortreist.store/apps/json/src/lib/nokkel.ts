// nokkel.ts — scoped agent-nøkler (WEB-T49, spec/06 §M7b [LÅST]).
//
// Én autentisert, menneske-autorisert, scoped dør for all stateful
// handling: nøkkelen utstedes AV ET MENNESKE (CLI/verify — det finnes
// BEVISST ikke noe utstedelses-endepunkt; agenter kan aldri autorisere
// seg selv, og registrering er kun menneske), er tidsbegrenset, bærer
// tilgangsnivå N1/N2/N3 (core agent.ts — samme nivåer Min side/vilkår §6.x
// viser) og — for N3 — spend-cap per fullmakt.
//
// Format (stateless, HMAC-signert):
//   ka1.<base64url(payload-json)>.<base64url(hmac-sha256(payload))>
// Payload: { v: 1, kid, sub_epost, niva, spend_cap_nok, utstedt, utloper }
//
// Hemmeligheten kommer KUN fra env AGENT_NOKKEL_HEMMELIGHET (Regel 15 —
// ingen innebygd fallback: mangler den, er handlingslaget utilgjengelig
// med ærlig 503). Verifisering bruker crypto.timingSafeEqual.
//
// Nøkkelen gir ALDRI tilgang i seg selv til data: den peker på en konkret
// bruker, og all datatilgang håndheves av RLS som den brukeren (§M7).
// Nivå/cap/utløp håndheves i route-laget I TILLEGG TIL, aldri i stedet
// for, RLS (§M7b).

import { createHmac, timingSafeEqual } from "node:crypto";
import type { AgentNivaaId } from "@kortreist/core/agent";

export const NOKKEL_PREFIKS = "ka1";

export type AgentFullmakt = {
	v: 1;
	/** Nøkkel-id — anker for audit + spend-ledger («per fullmakt»). */
	kid: string;
	/** Brukeren nøkkelen representerer (demo-fase §M7: lokal testkonto). */
	sub_epost: string;
	niva: AgentNivaaId;
	/** Beløpstak i NOK inkl. mva per fullmakt (N3); null = nivå uten kjøp. */
	spend_cap_nok: number | null;
	utstedt: string;
	utloper: string;
};

export type NokkelResultat =
	| { ok: true; fullmakt: AgentFullmakt }
	| {
			ok: false;
			status: number;
			feil:
				| "nokkel_mangler"
				| "nokkel_ugyldig"
				| "nokkel_utlopt"
				| "nokkel_tjeneste_utilgjengelig";
			melding: string;
			remediation: string;
	  };

const NIVAER: readonly AgentNivaaId[] = ["N1", "N2", "N3"];

function b64url(buf: Buffer): string {
	return buf.toString("base64url");
}

function signer(payload: string, hemmelighet: string): Buffer {
	return createHmac("sha256", hemmelighet).update(payload).digest();
}

export function hentNokkelHemmelighet(): string | null {
	const hemmelighet = process.env.AGENT_NOKKEL_HEMMELIGHET;
	return hemmelighet && hemmelighet.length >= 16 ? hemmelighet : null;
}

/**
 * Utsted en scoped nøkkel (menneske-handling: kalles fra CLI/verify med
 * samme env-hemmelighet — aldri fra et endepunkt).
 */
export function utstedAgentNokkel(
	input: {
		epost: string;
		niva: AgentNivaaId;
		spend_cap_nok?: number | null;
		gyldighet_sekunder?: number;
	},
	hemmelighet: string,
	naa: Date = new Date(),
): string {
	const fullmakt: AgentFullmakt = {
		v: 1,
		kid: `kid-${b64url(Buffer.from(`${input.epost}|${naa.toISOString()}|${Math.random()}`)).slice(0, 16)}`,
		sub_epost: input.epost,
		niva: input.niva,
		spend_cap_nok: input.niva === "N3" ? (input.spend_cap_nok ?? null) : null,
		utstedt: naa.toISOString(),
		utloper: new Date(
			naa.getTime() + (input.gyldighet_sekunder ?? 24 * 3600) * 1000,
		).toISOString(),
	};
	const payload = b64url(Buffer.from(JSON.stringify(fullmakt), "utf8"));
	const sig = b64url(signer(payload, hemmelighet));
	return `${NOKKEL_PREFIKS}.${payload}.${sig}`;
}

/**
 * Les og verifiser Authorization-headeren («Bearer ka1.…»). Returnerer
 * fullmakten eller en maskinlesbar feil med remediation (§M6).
 */
export function lesAgentNokkel(
	authorizationHeader: string | null,
	naa: Date = new Date(),
): NokkelResultat {
	const hemmelighet = hentNokkelHemmelighet();
	if (!hemmelighet) {
		return {
			ok: false,
			status: 503,
			feil: "nokkel_tjeneste_utilgjengelig",
			melding:
				"Handlingslaget er ikke konfigurert med nøkkel-hemmelighet på denne serveren.",
			remediation:
				"Dette er en server-konfigurasjonsfeil (AGENT_NOKKEL_HEMMELIGHET mangler) — prøv igjen senere; lesing på /katalog og /vare virker fortsatt.",
		};
	}

	const ugyldig = (melding: string): NokkelResultat => ({
		ok: false,
		status: 401,
		feil: "nokkel_ugyldig",
		melding,
		remediation:
			"Send en gyldig agent-nøkkel i Authorization-headeren: «Authorization: Bearer ka1.…». Nøkkelen utstedes av brukeren (menneske) — en agent kan ikke utstede den selv.",
	});

	if (!authorizationHeader) {
		return {
			ok: false,
			status: 401,
			feil: "nokkel_mangler",
			melding: "Handlingen krever en agent-nøkkel; ingen ble sendt.",
			remediation:
				"Be brukeren utstede en scoped agent-nøkkel (nivå N2 for kurv, N3 for kjøp) og send den som «Authorization: Bearer <nøkkel>». Lesing (/katalog, /vare, /resolve, /quote) krever ingen nøkkel.",
		};
	}
	const m = /^Bearer\s+(.+)$/i.exec(authorizationHeader.trim());
	if (!m) return ugyldig("Authorization-headeren er ikke på Bearer-form.");

	const deler = m[1].trim().split(".");
	if (deler.length !== 3 || deler[0] !== NOKKEL_PREFIKS) {
		return ugyldig("Nøkkelen har ikke gyldig format (ka1.<payload>.<sig>).");
	}
	const [, payload, sig] = deler;

	let sigBuf: Buffer;
	let forventet: Buffer;
	try {
		sigBuf = Buffer.from(sig, "base64url");
		forventet = signer(payload, hemmelighet);
	} catch {
		return ugyldig("Nøkkelen kunne ikke dekodes.");
	}
	if (
		sigBuf.length !== forventet.length ||
		!timingSafeEqual(sigBuf, forventet)
	) {
		return ugyldig("Nøkkelens signatur er ugyldig.");
	}

	let fullmakt: AgentFullmakt;
	try {
		fullmakt = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
	} catch {
		return ugyldig("Nøkkelens innhold kunne ikke leses.");
	}
	if (
		fullmakt?.v !== 1 ||
		typeof fullmakt.kid !== "string" ||
		typeof fullmakt.sub_epost !== "string" ||
		!NIVAER.includes(fullmakt.niva) ||
		typeof fullmakt.utloper !== "string"
	) {
		return ugyldig("Nøkkelens innhold har ikke gyldig form.");
	}

	const utloper = new Date(fullmakt.utloper);
	if (Number.isNaN(utloper.getTime()) || utloper.getTime() <= naa.getTime()) {
		return {
			ok: false,
			status: 401,
			feil: "nokkel_utlopt",
			melding: `Nøkkelen utløp ${fullmakt.utloper} (tilgangen er tidsbegrenset).`,
			remediation:
				"Be brukeren utstede en ny, tidsbegrenset nøkkel og gjenta kallet med den.",
		};
	}

	return { ok: true, fullmakt };
}
