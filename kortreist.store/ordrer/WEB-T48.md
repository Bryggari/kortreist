# WEB-T48 — apps/json: appstillas + lese-flate (content-neg JSON + ACP-produktfeed)
INPUT: spec/06-maskinflate-kanonisk.md (§M1b apps/json, §M2 prekomputering, §M3 tiers, §M5 datakontrakt, §M11 ACP); kanon §19; `@kortreist/core` + genererte typer (T32); lese-ressurser katalog/vare/produsent/sporing (T05–T08); `parti.proveny_andel/ordinaer_pris/hentested` (T31).
OUTPUT: nytt app **`apps/json`** i monorepoet — adapter over `@kortreist/core` (kaller core/RPC, INGEN ny domenelogikk). Lese-flate, alt prekomputert (§M2):
  - JSON-endepunkt + content-negotiation per lese-ressurs (katalog, /vare, /produsent, /sporing) med **flate, ferdigberegnede poster**: pris inkl. 15 % mva, enhetspris (`unitCode` + kr/kg|L|stk), `tilgjengelig` (utregnet), `proveny_andel`, avstand (for valgt felt), angrerett-status, kvalitetsklasse (A/B/E), rik `alt`/visuell beskrivelse, lovpålagt merking (§5).
  - **ACP-justert produktfeed** (`.jsonl`, komprimerbar) avledet fra DB.
  - Controlled vocabulary/enums + **stabile `parti_id`**; verifikasjonsmetadata `{ordning, ekstern_id, verifisert_dato}` på påstander.
  - **Tier-deklarasjon** (8B→frontier, §M3) eksponert. Curl-/JS-fritt lesbart.
OPPRETT/ENDRE: apps/json/** (route handlers/API), packages/core/src/agent/** (flat serialisering + ACP-feed-generator), scripts/verify-WEB-T48.js.
SCOPE-LÅS: KUN lese-flate + feed + appstillas. IKKE skrivende handlinger (T49), IKKE MCP (T50), IKKE bilder (T52). Ingen ny domenelogikk — kall core. Alt regnbart prekomputeres server-side.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T48.js: curl JSON-endepunkt (uten JS) gir flate poster der pris inkl. mva, enhetspris, `tilgjengelig`, `proveny_andel`, angrerett-status og avstand er **ferdig utregnet** (ingen råberegning kreves av klient); ACP-feed validerer mot skjema; `parti_id` stabile over to kall; data = samme katalog som app/web (felles base). Exit 0 kun hvis alle.
ARGUS-MÅL: "apps/json leverer flate, ferdigberegnede lese-poster + ACP-produktfeed avledet fra core/DB — curl-lesbart uten JS, identisk katalog som app/web, ingen regning overlatt til agenten"
