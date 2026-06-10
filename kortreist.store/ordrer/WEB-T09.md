# WEB-T09 — SEO-infrastruktur (sitemap, robots, metadata, OG, llms.txt)
INPUT: §17 (SSR/SEO/agent-lesbarhet); offentlige ruter (T05-T08, T18).
OUTPUT: sitemap.xml (alle offentlige ruter), robots.txt, per-side metadata + Open Graph, valgfri /llms.txt.
OPPRETT/ENDRE: apps/web/app/sitemap.ts, apps/web/app/robots.ts, apps/web/app/**/page.tsx (generateMetadata), apps/web/public/llms.txt, scripts/verify-WEB-T09.js.
SCOPE-LÅS: KUN SEO-infra. IKKE ny side-innhold.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T09.js: sitemap.xml inneholder /butikk, /vare/*, /produsent/*, /sporing/*, /, /om, /for-bonder; robots.txt finnes; minst forside + produktside har OG-tagger. Exit 0 kun hvis sitemap dekker offentlige ruter.
ARGUS-MÅL: "Sitemap dekker alle offentlige ruter; robots + OG-metadata på plass for SEO/agent-lesbarhet"
