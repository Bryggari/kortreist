# FIX-T01 — Lukk fire åpne defekter fra live-verifisering (2026-06-12)
AVSENDER: revisor (Cowork) · MOTTAKER: Claude Code (under /sjef)
FORUTSETNING: treet er frosset og committet (F1 + mobil-sporet + T33/T46) FØR denne ordren starter. Ikke kjør mot et tre andre økter skriver på (falsk-PASS/skiftende-tilstand). Finn rotårsak før fix (research-subagent, Regel 4) — ikke gjett en lapp.

INPUT: live-verifiseringslogg 2026-06-12 (de fire feilene under, alle reproduserbare mot lokal stack); kanon §18 (felles base, F4-forbud, F1-funn: håndheving via delt core); spec/06 §M6 (agent-fullfør); spec/07 §P5.

OUTPUT — fire defekter lukket, hver med rotårsak dokumentert:

  **D1 (BLOKKER) — `aksepterteAvvik` på undefined i agent-fullfør.**
  Symptom: `verify-MOB-T11`, `verify-konformanse-mobil`, `verify-MOB-T14` → runtime-flyt: «Cannot read properties of undefined (reading 'aksepterteAvvik')». Kastes i `packages/core/ordre.ts` `validerKjøpsgater` (`new Set(bekreftelser.aksepterteAvvik)`).
  Krav: finn kallstedet i den sømløse/agent-flyten (`apps/json/src/app/checkout/**` og/eller quote-veien) som sender `bekreftelser` = undefined, og fyll objektet korrekt. I TILLEGG: hard core mot null — `validerKjøpsgater` skal tolerere manglende bekreftelser (`?? []`) uten å kaste, slik at ingen kanal kan krasje den delte funksjonen. Begge deler: rett kallsted OG defensiv core.

  **D2 (BLOKKER) — `/ordre/[id]` → 500 (web).**
  Symptom: `verify-WEB-T39` ii/iii → `/ordre/<id>` status 500 (både uten og med opt-in). Web ordreside krasjer server-side.
  Krav: reproduser, finn throw-en (sannsynlig null-/undefined-lesing i ordre-detalj-server-komponenten eller dens datalag), rett. Siden skal rendre 200 med korrekte totaler + ev. avrundingslinje.

  **D3 — T35: ordrebekreftelsen leser ikke `ordrelinje.angrerett_status`.**
  Symptom: `verify-WEB-T35` [s] FAIL — «web-bekreftelsen leser ikke ordrelinje.angrerett_status». Den loggede angrerett-statusen surfaces ikke i den varige bekreftelsen.
  Krav: bekreftelses-motoren (core `sendOrdrebekreftelse`/bekreftelses-bygger, delt av web+mobil) skal lese og gjengi `ordrelinje.angrerett_status` per linje (angrl. §8). Ikke re-utled — les den loggede DB-verdien.

  **D4 — T37: `beginOrder` reimplementerer terskelen i stedet for å kalle core (F1).**
  Symptom: `verify-WEB-T37` [s] FAIL — «lib/ordre: beginOrder bruker ikke core terskelKravFor».
  Krav: `apps/web/src/lib/ordre.ts` `beginOrder` skal avlede terskel-kravet via core-rot `terskelKravFor`/`validerKjøpsgater` (samme delte funksjon som mobil/agent), ikke en web-lokal regel. Ingen terskel-konstant avledet lokalt.

OPPRETT/ENDRE: `packages/core/ordre.ts` (D1 defensiv + D4 delt vei), `apps/json/src/app/checkout/**` (D1 kallsted), web ordre-detaljside + datalag (D2), core bekreftelses-motor (D3), `apps/web/src/lib/ordre.ts` (D4). Ingen ny migrasjon. Ingen ny atomisk logikk (kall eksisterende RPC, F4).

SCOPE-LÅS: KUN disse fire defektene. IKKE ny funksjonalitet, IKKE deploy (T45), IKKE rør T33/T46-leveransene. Web-atferd ellers uendret (regresjon).

EVIDENSKRAV: E3 (handel/atomisitet/juridiske gater berørt).

SELV-VERIFISERING (alle mot frosset, committet tre + levende stack, exit 0):
  `node scripts/verify-WEB-T35.js` (D3) ·
  `node scripts/verify-WEB-T37.js` (D4) ·
  `node scripts/verify-WEB-T39.js` (D2) ·
  `node scripts/verify-MOB-T11.js` (D1) ·
  `node scripts/verify-MOB-T14.js` + `node scripts/verify-konformanse-mobil.js` (D1, sømløshet + manifest fra DENNE kjøringen, exit 0) ·
  Regresjon: `node scripts/verify-MOB-T10.js`, `verify-WEB-T49.js`, `verify-WEB-T36.js`, `verify-WEB-T38.js` fortsatt grønne.
  Exit 0 kun hvis ALLE over er grønne i én sammenhengende pass.

ARGUS-MÅL: "De fire live-defektene (agent-fullfør-krasj, /ordre 500, manglende angrerett-status i bekreftelse, beginOrder utenom core-terskel) er lukket med dokumentert rotårsak; den sømløse agent→app-flyten og alle gate-/ordre-verifiserne er grønne i én pass på et frosset, committet tre — uten regresjon i T33/T46/T49."
