# WEB-T19 — Juridiske sider (/personvern, /vilkar, /tilgjengelighetserklaering)
INPUT: §8.2 (GDPR), §8.1/§6 design-kanon (EAA/WCAG 2.1 AA); funksjonsspec §3.1/§5.
OUTPUT: personvernerklæring (datajurisdiksjon EU/EØS, samtykke, dataminimering), kjøps-/brukervilkår, tilgjengelighetserklæring (WCAG 2.1 AA / EN 301 549).
OPPRETT/ENDRE: apps/web/app/personvern/page.tsx, apps/web/app/vilkar/page.tsx, apps/web/app/tilgjengelighetserklaering/page.tsx, scripts/verify-WEB-T19.js.
SCOPE-LÅS: KUN juridiske sider (innhold som tekst-stubs der jurist må fylle merkes TODO-jurist). IKKE voucher-vilkår (B1-blokkert).
EVIDENSKRAV: E1 (tekstsider; jurist fyller substans senere).
SELV-VERIFISERING: verify-WEB-T19.js: tre ruter svarer 200 server-rendret; tilgjengelighetserklæring nevner WCAG 2.1 AA; punkter som krever jurist er merket TODO-jurist (ikke fabrikerte). Exit 0 kun hvis tre sider finnes + WCAG-referanse + TODO-merking.
ARGUS-MÅL: "Personvern, vilkår og tilgjengelighetserklæring publisert (WCAG 2.1 AA nevnt); jurist-avhengig innhold merket TODO, ikke fabrikert"
