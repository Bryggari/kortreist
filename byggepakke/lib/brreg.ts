/**
 * lib/brreg.ts — Oppslag mot Brønnøysundregistrenes åpne API (Enhetsregisteret).
 *
 * API-dokumentasjon: https://data.brreg.no/enhetsregisteret/api/docs/index.html
 * Ingen autentisering. Ingen kvotering for normal bruk. Krever ikke nøkkel.
 *
 * Designvalg (per spec §9 og T04 scope-lås):
 *   - 5 s hard timeout via AbortController.
 *   - Ingen retry, ingen cache — én klar henvendelse, ett klart svar.
 *   - Ingen gjetting av navn/adresse hvis oppslaget feiler.
 *   - Lokal validering av orgnr-format før nettverkskall (sparer Brreg + bruker).
 */

const BRREG_URL = "https://data.brreg.no/enhetsregisteret/api/enheter";
const TIMEOUT_MS = 5000;
const ORGNR_REGEX = /^\d{9}$/;

export type BrregOppslag =
	| {
			status: "funnet";
			navn: string;
			orgnr: string;
			adresse?: string;
			postnr?: string;
			poststed?: string;
	  }
	| { status: "ikke_funnet" }
	| { status: "feil"; melding: string };

type BrregEnhetRespons = {
	navn?: string;
	organisasjonsnummer?: string;
	forretningsadresse?: {
		adresse?: string[];
		postnummer?: string;
		poststed?: string;
	};
};

/**
 * Slå opp et organisasjonsnummer i Enhetsregisteret.
 *
 * @param orgnr  Norsk orgnr som 9-sifret streng. Ikke-tall avvises lokalt.
 * @returns      Strukturert resultat — aldri kast, kun union-status.
 */
export async function slaaOppOrgnr(orgnr: string): Promise<BrregOppslag> {
	const renset = orgnr.replace(/\s+/g, "");
	if (!ORGNR_REGEX.test(renset)) {
		return { status: "feil", melding: "Orgnr må være 9 sifre." };
	}

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

	try {
		const resp = await fetch(`${BRREG_URL}/${renset}`, {
			signal: controller.signal,
			headers: { Accept: "application/json" },
		});

		if (resp.status === 404) {
			return { status: "ikke_funnet" };
		}
		if (!resp.ok) {
			return {
				status: "feil",
				melding: `Brreg svarte med statuskode ${resp.status}.`,
			};
		}

		const data = (await resp.json()) as BrregEnhetRespons;
		const navn = (data.navn ?? "").trim();
		if (!navn) {
			return { status: "feil", melding: "Brreg returnerte ingen navn." };
		}

		const adresseLinje = data.forretningsadresse?.adresse?.[0];
		const postnummer = data.forretningsadresse?.postnummer;
		const poststed = data.forretningsadresse?.poststed;

		return {
			status: "funnet",
			navn,
			orgnr: renset,
			adresse: adresseLinje,
			postnr: postnummer,
			poststed: poststed,
		};
	} catch (e: unknown) {
		const err = e as { name?: string; message?: string };
		if (err.name === "AbortError") {
			return {
				status: "feil",
				melding: "Tidsavbrudd mot Brreg (5 s). Sjekk nett og prøv igjen.",
			};
		}
		return {
			status: "feil",
			melding: err.message ?? "Ukjent feil mot Brreg.",
		};
	} finally {
		clearTimeout(timer);
	}
}
