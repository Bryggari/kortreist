# WEB-T37 — Terskel-bekreftelse for uvanlige mengder, logget (juridisk funn #16)
INPUT: juridisk N3; ehandelsloven §11 d; bevissikring; T10 (kurv), T11 (checkout); vilkar.md §6 («du bestiller 50 kg — bekreft»).
OUTPUT: ved mengde over terskel (per vare og/eller total) krever kassen en eksplisitt, logget bekreftelse («Du bestiller 50 kg gulrot — bekreft»); bekreftelsen lagres som del av ordren (tidsstempel + hva som ble bekreftet) for bevissikring. Terskel konfigurerbar i `@kortreist/core`.
OPPRETT/ENDRE: packages/core (terskel-regel), apps/web/app/checkout/page.tsx (bekreftelses-steg), apps/web/lib/ordre.ts (logg bekreftelse på ordren), scripts/verify-WEB-T37.js.
SCOPE-LÅS: KUN terskel-bekreftelse + logging. IKKE blokkering av salg, IKKE AI-agent-spesifikk deteksjon. Bekreftelsen er bindings-bevis, ikke samtykke-banner.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T37.js: bestilling over terskel uten bekreftelse kan ikke fullføres; med bekreftelse bærer ordren logget bekreftelse (tidsstempel + mengde); under terskel → ingen ekstra steg. Exit 0 kun hvis alle.
ARGUS-MÅL: "Uvanlige mengder krever logget bekreftelse som lagres på ordren (bevissikring, ehl. §11d); normale mengder upåvirket"
