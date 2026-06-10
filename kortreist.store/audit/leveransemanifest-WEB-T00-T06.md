# Leveransemanifest — WEB-T00–T06 (web-grunnmur)

Dato: 2026-06-10. Branch: `juridiske-sider`. Alle kommandoer kjøres fra
monorepo-rot `kortreist.store/` mot LOKAL Supabase-stack (byggespec §11 —
aldri prod i bygg/verify). Hver gate er kjørt av orkestrator uavhengig av
byggeagent; exit-koder under er fra orkestrators kjøring 2026-06-10.

Klassifisering: **VERIFISERT** = reproduserbar gate kjørt med exit 0.
**RAPPORTERT** = påstand fra tidligere fase, ikke reverifisert her.
**MOCK/DEMO** = flate som bevisst leser mock-data i påvente av senere task.

## Scope-klassifisering (V-002)

- **I scope, VERIFISERT (T00–T06):** monorepo + lokal stack (T01),
  skjemadrift-migrasjoner 0015–0019 (T31), genererte typer + drift-gate (T32),
  data-/bildeparitet + seed (T00), SSR-skall (T02), design-tokens (T03),
  SSR-auth (T04), katalog `/butikk` (T05), produktside `/vare/[parti_id]` +
  migrasjon 0020 (T06).
- **I scope som FLYTT, ikke ny funksjonalitet (T01):** hele Expo-appen →
  `apps/mobil` (byte-/symbol-paritet verifisert, se T01-a/b/c) og hele
  standalone-web → `apps/web`. Flyttede flater som checkout/kurv/ordre/portal/
  bærekraft/sporing/produsent er **MOCK/DEMO-arv** — de pensjoneres/erstattes i
  WEB-T07+ og er merket slik i `apps/web/README.md`. Ingen av dem inngår i
  T00–T06s akseptkriterier.
- **Utenfor dette løpet:** juridiske sider + RLS-migrasjoner 0023–0025
  (jurist-/revisor-løpets commits på samme branch: 3ad335f…9637cff);
  bærekraft-/impact-tall (illustrative utkast, merket uten kildeanker).

## Evidens per task

### WEB-T01 — monorepo + lokal Supabase
Gate: `node scripts/verify-WEB-T01.js` → **exit 0** (stabil over 2 kjøringer).
(a) `pnpm --filter web build` og `expo export` exit 0 med artefakter —
VERIFISERT. (b) symbol-diff core vs. kilde: 17 filer, 87 symboler, 0 avvik —
VERIFISERT. (c) adapterflater kun re-eksport — VERIFISERT. (d) `supabase db
reset` appliserer 14/14 migrasjoner (nå 20), DB svarer; storage-502-race etter
containeromstart håndteres med begrenset retry i verify (feilen er i CLI-ens
helsesjekk-timing, ikke i migrasjonene) — VERIFISERT. (e) dobbel reset gir
identisk sha256-fingeravtrykk av skjema+data — VERIFISERT.

### WEB-T31 — skjemadrift-migrasjoner 0015–0019
Gate: `node scripts/verify-WEB-T31.js` → **exit 0**.
(a) alle kolonner/tabeller med riktig type (juridisk_status=jsonb) —
VERIFISERT. (b) idempotent reset (identisk fingeravtrykk) — VERIFISERT.
(c) jsonb-cast tap-fri (staged reset + migration up, 3/3 rader) — VERIFISERT.
(d) proveny_andel backfill ikke-null, 0.90/0.70 korrekt — VERIFISERT.
(e) anmeldelse-RLS: 11 prober inkl. spoof/retarget/bypass; verifisert_kjoper
alltid trigger-utledet — VERIFISERT. (f) FK nedslagsfelt + fysisk brudd avvist
(23503) — VERIFISERT.

### WEB-T32 — genererte typer eneste type-kilde
Gate: `node scripts/verify-WEB-T32.js && node scripts/check-types-drift.js` →
**exit 0**. Drift-gate negativ-test: mutert kopi → **exit 1** (gaten feiler
faktisk ved drift) — VERIFISERT. Verdiregler == 9 CHECK-constraints i
pg_constraint — VERIFISERT. Ingen parallelle row-typer i web; begge apper
typesjekker mot `@kortreist/core` — VERIFISERT.

### WEB-T00 — data-/bilde-paritet + seed
Gate: `node scripts/verify-WEB-T00.js` → **exit 0**.
seed.sql byte-identisk med regenerert kanonisk kilde (sha256) — VERIFISERT.
DB == seed: 130 produkter/partier, 6 produsenter, alle priser == prisFor —
VERIFISERT. /butikk == DB (ItemList-URL-sett identisk, 130/130 kort prissjekket)
— VERIFISERT. Bilder: 13/13 kategorier 200 fra delt storage-bucket «seed» +
13/13 gjennom /_next/image + 130/130 prefiks — VERIFISERT. kari@kunde.no og
ole@bonde.no logger inn og ser samme katalog som appens spørringer (130 hhv.
70/70 egne) — VERIFISERT.

### WEB-T02 — SSR-skall
Gate: `node scripts/verify-WEB-T02.js` → **exit 0**. Rå HTML uten JS inneholder
core-data (8/31 navn, script-strippet), lang=nb, ikke tom root; /api/helse 200 —
VERIFISERT.

### WEB-T03 — tokens → CSS-variabler + design-lint
Gate: `node scripts/verify-WEB-T03.js && node scripts/verify-design.js` →
**exit 0**. CSS-variabel-blokk == theme.ts (uavhengig kryssjekk, diff tom,
emitted-CSS-bevis inkl. reduced-motion-skalar 0) — VERIFISERT. Design-lint:
0 hard-feil/0 advarsler; negativ-testet (injiserte brudd fanges, exit 1) —
VERIFISERT.

### WEB-T04 — SSR-auth + RLS-paritet
Gate: `node scripts/verify-WEB-T04.js` → **exit 0**.
(a) A leser ikke Bs ikke-offentlige parti (0 rader, begge retninger; anonym ser
ingen; testdata ryddet) — VERIFISERT. (b) 21 klient-JS-filer: 0 treff på live
service-nøkkelverdier/`sb_secret_`/`SUPABASE_SERVICE_ROLE_KEY`; positiv
kontroll bekrefter at skanneren treffer — VERIFISERT. (c) sesjon overlever
SSR-navigasjon; utlogging 303 + cookies fjernet — VERIFISERT.

### WEB-T05 — katalog /butikk + ItemList JSON-LD
Gate: `node scripts/verify-WEB-T05.js && node scripts/verify-design.js` →
**exit 0**. curl uten JS → 24 SSR-kort/side over 6 sider; ItemList
schema-validert, 130 == DB, URL-sett identisk; 130/130 kort med pris inkl.
15 % mva + enhetspris kr/kg|kr/L|kr/stk + proveny-badge; rel=prev/next-
paginering, ingen infinite-scroll-markør; filtre uten JS (?rabatt, ?klasse) ==
DB-sett; mock pensjonert på butikk-stien (statisk sjekk) — alle VERIFISERT.

### WEB-T06 — produktside + merking + JSON-LD
Gate: `node scripts/verify-WEB-T06.js && node scripts/verify-design.js` →
**exit 0**. Lovpålagt merking per kategori lest fra `juridisk_status` jsonb i
curl-HTML (fisk: art/villfanget/fangstområde/fangstdato; honning:
geografisk_opphav; egg: vektklasse; grønt/bær: opprinnelsesland) — VERIFISERT.
Core-validering avviser manglende påkrevd felt per kategori + rå drikkemelk
(forbudt_vare) — VERIFISERT. Product/Offer JSON-LD validert med kvalitetsklasse
+ proveny + verifikasjonstrippel {ordning, ekstern_id, verifisert_dato} fra
0014-tabellen; RLS-probe: anon leser verifikasjonsmetadata men ikke
produsent-basistabell — VERIFISERT. Pris == grunnlag×1,15; Vipps Express før
«Legg i kurv» i DOM (above the fold) — VERIFISERT. Del 8: lang=nb, 44px
touch-targets, advarsel bæres av form+ikon (ikke farge alene) — VERIFISERT på
alle kategorisider via gate (d).

## Nye avhengigheter (begrunnelse)

- Rot: `turbo` (task-orkestrering), pnpm-workspace (monorepo, byggespec §3) —
  T01.
- `apps/web`: `@supabase/ssr@0.12.0` (cookie-sesjon over SSR, eneste anbefalte
  klient for App Router-auth), `zod@4.4.3` (input-validering av auth-endepunkt,
  regel 16) — T04. `@kortreist/core` (workspace) — T01.
- Ingen avhengigheter fjernet fra mobil-appen; versjoner ellers uendret
  (lock-fil-diff reflekterer workspace-flytting).

## Secret-scan (staged diff + hele repoet)

Staged diff: grep mot (i) live service-nøkkelverdier fra `supabase status -o
env` (verdier aldri logget), (ii) `sb_secret_`-prefiks, (iii)
`SERVICE_ROLE_KEY=ey`, (iv) private-key-blokker; pluss sjekk av at ingen
`.env*`-filer er staget. Resultat: **0 nøkkelverdier i diffen**; 4
mønster-treff er verify-WEB-T04.js sin egen skannerkode (grep-strenger, ikke
verdier); 0 env-filer staget; `.env.local`/`.argus` er gitignored (verifisert
med `git check-ignore`).

Hele repoet (2026-06-10): `git grep -E 'sb_secret_[A-Za-z0-9]{8,}|
service_role…ey…|BEGIN (RSA|OPENSSH|EC) PRIVATE KEY'` over alle tracked filer
→ **0 treff** (utenom verify-WEB-T04s egne mønstre); samme grep rekursivt over
untracked kildetrær (apps/, packages/, scripts/, supabase/, ekskl.
node_modules/.next/dist) → **0 treff**; ingen hardkodede HS256-JWT-er
(`eyJhbGciOiJIUzI1NiI`) i tracked filer. Runtime-bevis i tillegg:
verify-WEB-T01 (hemmelighetskontroll: ingen .env tracked, ingen nøkkelprefiks
i kildetre) og verify-WEB-T04 (b) (klient-bundle-skann med positiv kontroll).
Eneste env-aktige fil i diffen er `apps/mobil/.env.example` med tomme verdier.
Hostede nøkler fra gammel byggepakke-.env ligger utenfor repo-treet i
`~/.kortreist/byggepakke.env` (mode 600); rotasjon registrert som eieroppgave
i `byggepakke/HVOR-ER-ENV.md`.

## RAPPORTERT (ikke reverifisert i dette løpet)

- Standalone-fasens påstander (Playwright-kjøpsflyt, «0 konsollfeil») — flyttet
  til README som historikk; flatene de gjaldt er MOCK/DEMO til WEB-T07+.
- Mobil-appens M3-funksjonalitet utover bygg + symbol-paritet (eget løp,
  M3-gater i byggepakke/audit).
