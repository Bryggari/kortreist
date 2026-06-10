# WEB-T04 — Supabase SSR-auth (cookie-sesjon), RLS-paritet med app
INPUT: §14-R3 (RLS, Supabase Auth baseline); @supabase/ssr; packages/core/supabase.
OUTPUT: cookie-basert sesjon over SSR (server- og klient-klient), innlogging/utlogging, sesjon persisterer på server-navigasjon. Service-role aldri eksponert til klient.
OPPRETT/ENDRE: apps/web/lib/supabase-ssr.ts (server+browser-klient), apps/web/app/(auth)/login/page.tsx, apps/web/middleware.ts (sesjons-refresh), scripts/verify-WEB-T04.js.
SCOPE-LÅS: KUN auth + sesjon. IKKE portal-UI (T14), IKKE Vipps-identitet.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T04.js: (a) innlogget bruker A leser KUN egne rader (RLS) — bruker B's parti gir 0 rader; (b) klient-bundle inneholder IKKE service-role-nøkkel (grep); (c) sesjon overlever en SSR-navigasjon. Exit 0 kun hvis alle tre.
ARGUS-MÅL: "Cookie-sesjon over SSR med RLS-paritet (A ser ikke B) og ingen service-role i klientbundle"
