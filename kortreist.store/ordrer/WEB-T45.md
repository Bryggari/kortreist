# WEB-T45 — Deploy til kortreist.store (EU), demo-/pilot-staging [MANUELT GATET]
INPUT: byggespec §11 (prod-push er separat, manuelt gatet steg — ikke i autonomt /sjef-løp); kanon §18.4-G5 (ett delt Supabase-prosjekt); eier har kjøpt domenet `kortreist.store`; seed (T00/T28/T29). Mål: en klikkbar, hostet demo for interessenter FØR selskapsregistrering — uten ekte Vipps, uten ekte persondata.
OUTPUT:
  - **Hosting:** Next.js (apps/web) deployet til Vercel **EU-region** (fra1/cdg1) — ev. selvhostet Node i EU/EØS. `apps/mobil` bygges som web-target eller distribueres som testbygg (Expo) for app-demoen.
  - **Database:** ett **hostet Supabase-prosjekt i EU (Paris)**; alle migrasjoner (0001–0027) appliseres via `db push` (manuelt, gatet); `seed.sql` seedes → identisk katalog app + web.
  - **Domene:** `kortreist.store` peker på deploy; HTTPS.
  - **Betaling:** simulert adapter beholdt, **tydelig «Vipps simulert»-merke** i kassen.
  - **Persondata:** KUN seed-/testkonti (Ole/Kari, `*@seed.kortreist.test`). Ingen ekte brukerregistrering åpen i demo-fasen → ingen GDPR-/DPA-eksponering før selskapet finnes.
OPPRETT/ENDRE: vercel.json (eller hosting-config, EU-region pinnet), .env.production (hostede Supabase-nøkler — IKKE committet), DNS for kortreist.store, scripts/verify-WEB-T45.js (smoke).
SCOPE-LÅS: KUN deploy + domene + seed på hostet stack. IKKE ekte Vipps, IKKE åpen ekte-bruker-registrering, IKKE prod-PII. Service-role-nøkkel aldri i klientbundle. Hemmeligheter via miljøvariabler, aldri i git. Manuelt gatet — eier kjører `db push` + deploy bevisst, ikke autonomt.
EVIDENSKRAV: E2 (smoke mot hostet URL).
SELV-VERIFISERING: verify-WEB-T45.js: `https://kortreist.store/butikk` svarer 200 server-rendret med seed-katalog; `/` og en produktside lever; «Vipps simulert»-merke synlig i kasse; ingen service-role i klientbundle (grep); Supabase-region = EU. Exit 0 kun hvis alle.
ARGUS-MÅL: "kortreist.store er hostet i EU med seed-katalog, simulert betaling tydelig merket, kun testkonti, ingen hemmeligheter i klient — klikkbar demo uten registrering/ekte Vipps"
