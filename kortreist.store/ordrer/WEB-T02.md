# WEB-T02 — Next.js App Router-skall (apps/web), SSR verifisert
INPUT: byggespec §3, §6 (T02); @kortreist/core (T01).
OUTPUT: apps/web som Next.js App Router (TypeScript, RSC). Rot-layout, helse-rute, og en SSR-testrute som rendrer data server-side fra @kortreist/core.
OPPRETT/ENDRE: apps/web/package.json, apps/web/next.config.*, apps/web/app/layout.tsx, apps/web/app/page.tsx (midlertidig), apps/web/app/api/helse/route.ts, scripts/verify-WEB-T02.js.
SCOPE-LÅS: KUN skall + SSR-bevis. IKKE auth, IKKE katalog, IKKE styling-tokens (T03), IKKE Vipps.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T02.js starter Next i prod-modus, `curl -fsS /` returnerer HTML med server-rendret markør-streng (ikke tom <div id=root>), og /api/helse gir 200. Exit 0 kun hvis server-rendret innhold finnes i rå HTML.
ARGUS-MÅL: "apps/web (Next.js App Router) svarer 200 med server-rendret HTML fra @kortreist/core, ikke en tom klient-shell"
