# WEB-T49 — apps/json: handlingslag (resolve/quote/checkout) + scoped tilgang N1/N2/N3
INPUT: spec/06 (§M2, §M6 ACP-checkout, §M7/§M7b tilgangsnivåer + scoped nøkkel); kanon §19; server-gater T35 (angrerett), T36 (betalingsplikt), T37 (terskel), T38 (klasse-2), T39 (avrunding); commerce-RPC T10–T13; auth T04; lese-flate T48.
OUTPUT: handlings-endepunkt over core/RPC (tynn fasade, ingen ny logikk):
  - **resolve** — `navn|fritekst → kanonisk parti_id`; tvetydig → disambiguerings-sett (ikke gjett).
  - **quote/dry-run** — ferdig total (vare+levering+mva), enhet, retur-status, flagg «uvanlig mengde — krever bekreftelse»; ingen sideeffekt (gjenbruk `byggOrdreUtkast`).
  - **ACP-checkout-sesjon** — opprett → oppdater (henting/levering, mengde) → hent tilstand → fullfør → kanseller; JSON med linjer, totaler, `selger_av_rekord` per linje.
  - **Idempotensnøkkel** på skriv (dobbel/parallell = én effekt).
  - **Tilgangsnivåer håndhevet server-side** via scoped nøkkel + RLS: **N1** les (ingen skriv), **N2** kurv (klar til kjøp, ikke fullfør), **N3** full handel (spend-cap, tidsbegrenset). Server-gatene (terskel/betalingsplikt/klasse-2/angrerett) som **påkrevde felt**, ikke prosa.
  - **Kjøpsgatene kalles fra core-rot `validerKjøpsgater`, ikke re-implementeres (revisor-funn F1, 2026-06-11):** agent-handlingslaget BLOKKERER uakseptert avvik / ubekreftet terskel med samme funksjon og terskler (`packages/core/ordre.ts`) som web/mobil. Logging ≠ håndheving. `core/agent/handel.ts` deler alt terskel-konstantene.
  - **Maskinlesbare feil med `remediation`** (eksplisitt neste steg, ikke opakt 400).
  - Betaling bak simulert core-adapter (T12).
OPPRETT/ENDRE: apps/json/** (action endpoints + nøkkel-/scope-håndheving), packages/core/src/agent (resolve; gjenbruk quote), scripts/verify-WEB-T49.js.
SCOPE-LÅS: KUN handlingslag + scoped tilgang. IKKE MCP (T50), IKKE ny atomisk logikk (kall RPC, F4). Registrering kun menneske (ikke her — håndheves i auth). Ingen anonyme skriv.
EVIDENSKRAV: E3 (handel/atomisitet/tilgang).
SELV-VERIFISERING: verify-WEB-T49.js: resolve gir kanonisk id / disambiguering; quote uten sideeffekt; checkout via eksisterende RPC atomisk; dobbel fullfør = én ordre (idempotent); **N1-nøkkel kan ikke skrive, N2 kan kurv men ikke fullføre, N3 kan fullføre innen spend-cap**; uvanlig mengde uten bekreftelse blokkeres; feilsvar bærer `remediation`. Exit 0 kun hvis alle.
ARGUS-MÅL: "apps/json-handlingslaget gir resolve/quote/idempotent ACP-checkout over eksisterende RPC, håndhever scoped tilgang N1/N2/N3 + server-gater, og gir feil med remediation"
