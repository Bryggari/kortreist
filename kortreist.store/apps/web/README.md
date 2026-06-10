# kortreist.store — web (apps/web)

Web-adapter for Kortreist-markedsplassen, likeverdig med mobil-appen (`apps/mobil`)
oppå delt domenelag `@kortreist/core` (kanon §10/§18). Next.js 16 (App Router) +
React 19 + TypeScript + Tailwind v4. Server-rendret, curl-/LLM-lesbar, JSON-LD.

## Kjøre lokalt (monorepo)

```bash
# fra monorepo-rot (kortreist.store/)
pnpm install
supabase start            # lokal stack (colima/Docker)
supabase db reset         # appliserer alle migrasjoner + seed idempotent
pnpm --filter web dev     # http://localhost:3000
pnpm --filter web build   # produksjonsbygg
```

`.env.local` peker på lokal Supabase (aldri prod i bygg/verify; byggespec §11).

## Status per flate (WEB-T00–T06)

**VERIFISERT (runtime-gater, reproduserbare fra monorepo-rot):**
- `/butikk` — SSR-katalog fra DB via core (filtre, paginering, enhetspris,
  proveny-badge, ItemList JSON-LD): `node scripts/verify-WEB-T05.js`
- `/vare/[parti_id]` — SSR-produktside fra DB (lovpålagt merking per kategori fra
  `juridisk_status` jsonb, pris inkl. 15 % mva, Product/Offer/verifikasjons-
  metadata JSON-LD, Vipps Express above the fold): `node scripts/verify-WEB-T06.js`
- `/login` + cookie-sesjon over SSR med RLS-paritet: `node scripts/verify-WEB-T04.js`
- Forside `/` (SSR-bevis): `node scripts/verify-WEB-T02.js` · `/api/helse`
- Design-tokens fra `packages/core/theme.ts` som CSS-variabler + lint:
  `node scripts/verify-WEB-T03.js && node scripts/verify-design.js`
- Data-/bilde-paritet med appen (seed, storage-bucket `seed`):
  `node scripts/verify-WEB-T00.js`

**MOCK/DEMO (arv fra standalone-fasen, foldet inn i T01 — pensjoneres/erstattes
i WEB-T07+):** `/kurv`, `/checkout`, `/checkout/retur`, `/ordre/[id]`,
`/portal/*` (demo-innlogget), `/sporing/[sporings_id]`, `/produsent/[id]`,
`/om`, `/for-bonder`, `/slik-fungerer-det`, `/baerekraft`. Disse leser helt
eller delvis `src/lib/data.ts`-mock og er IKKE verifisert mot DB. Bærekraft-/
impact-tall på disse sidene er illustrative utkast uten kildeanker.

**Juridiske sider** (`/personvern`, `/vilkar`, `/tilgjengelighetserklaering`):
eies av jurist-løpet (egne commits/gater på denne branchen); EAA/WCAG-påstander
forvaltes der.

## Arkitektur

Monorepo-adapter (WEB-T01): all domenelogikk, tokens og JSON-LD ligger i
`packages/core`; `src/lib/*` er rene re-eksportflater. Typer kommer utelukkende
fra `packages/core/db.types.ts` generert av `supabase gen types` mot lokal stack,
med drift-gate `node scripts/check-types-drift.js` (WEB-T32).

Evidens per akseptkriterium: se `audit/leveransemanifest-WEB-T00-T06.md`
(monorepo-rot). Historiske påstander fra standalone-fasen (Playwright-flyt,
«0 konsollfeil») er RAPPORTERT, ikke reverifisert i web-løpet.
