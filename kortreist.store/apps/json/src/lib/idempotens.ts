// idempotens.ts — idempotensnøkkel på skrivende kall (WEB-T49, spec/06
// §M6: «dobbel/forvirret retry gir aldri to ordrer»). Tre lag:
//
//   1. DETTE LAGET (in-process): in-flight promise-dedupe + replay av
//      fullført respons per (kid, Idempotency-Key) — to parallelle eller
//      gjentatte kall med samme nøkkel gir nøyaktig én effekt og samme
//      svar. Samme globalThis-mønster og samme DOKUMENTERTE enprosess-
//      avgrensning som web /api/vipps/retur ([]«et ekte flerprosess-race
//      er en kjent base-begrensning»).
//   2. Datanivå: opprett/oppdater har SET-semantikk (samme slutt-tilstand
//      ved replay), og fullfør er beskyttet av RPC-vakten «Kurv allerede
//      bestilt» + oppslag av eksisterende ordre — idempotent OGSÅ på tvers
//      av prosesser/restart.
//   3. kurv.status='bestilt' gjør sesjonen terminal i basen.

const REGISTER_NOKKEL = Symbol.for("kortreist.json.idempotensregister");

type Utfall = { status: number; body: string };

type Register = {
	pagaaende: Map<string, Promise<Utfall>>;
	fullfort: Map<string, Utfall>;
};

function hentRegister(): Register {
	const global = globalThis as { [REGISTER_NOKKEL]?: Register };
	if (!global[REGISTER_NOKKEL]) {
		global[REGISTER_NOKKEL] = { pagaaende: new Map(), fullfort: new Map() };
	}
	return global[REGISTER_NOKKEL];
}

const NOKKEL_REGEX = /^[A-Za-z0-9._:-]{8,128}$/;

export function lesIdempotencyKey(request: Request): string | null {
	const verdi = request.headers.get("idempotency-key");
	if (!verdi || !NOKKEL_REGEX.test(verdi.trim())) return null;
	return verdi.trim();
}

/**
 * Kjør et skrivende kall under (kid, Idempotency-Key): første kall
 * utfører `arbeid`; parallelle kall venter på samme løp; replay etter
 * fullføring får samme respons igjen. Kun 2xx-utfall caches for replay —
 * feil skal kunne prøves på nytt (med rettet input).
 */
export async function medIdempotens(
	kid: string,
	idempotencyKey: string,
	arbeid: () => Promise<Response>,
): Promise<Response> {
	const register = hentRegister();
	const nokkel = `${kid}|${idempotencyKey}`;

	const ferdig = register.fullfort.get(nokkel);
	if (ferdig) return tilRespons(ferdig, true);

	let lop = register.pagaaende.get(nokkel);
	if (!lop) {
		lop = (async (): Promise<Utfall> => {
			const respons = await arbeid();
			const body = await respons.text();
			return { status: respons.status, body };
		})();
		register.pagaaende.set(nokkel, lop);
		void lop
			.then((utfall) => {
				if (utfall.status >= 200 && utfall.status < 300) {
					register.fullfort.set(nokkel, utfall);
				}
			})
			.finally(() => {
				register.pagaaende.delete(nokkel);
			});
	}

	const utfall = await lop;
	return tilRespons(utfall, false);
}

function tilRespons(utfall: Utfall, replay: boolean): Response {
	return new Response(utfall.body, {
		status: utfall.status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
			"X-Content-Type-Options": "nosniff",
			...(replay ? { "Idempotent-Replay": "true" } : {}),
		},
	});
}
