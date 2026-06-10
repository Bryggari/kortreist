# SLUTTGATE — A1–A8 med status og evidens

Kjørt 2026-06-10 på branch `juridiske-sider` (commits db76850, 3ad335f, 808e233 + denne).
Statusbegreper: **VERIFISERT** = kjørt i denne økten med gjengitt resultat; **RAPPORTERT** = fra underlagsdokument; **IKKE VERIFISERT** = gjenstår.

| Krav | Status | Evidens |
|---|---|---|
| **A1 Sporbarhet** — hvert punkt i jurist-ordrens §4/§5/§7/§8 mappet til leveranse-seksjon | VERIFISERT | Sporbarhetsmatrise nederst i KRAVREGISTER.md dekker §4.1–4.8, §5.1–5.9, §6, §7, §8 — ingen tomme rader |
| **A2 Kildeanker** — hver rettslig påstand sporbar til kilde | VERIFISERT | KRAVREGISTER.md rad A1–A18, B1–B16, C1–C7, D1–D6 → KILDELOGG.md med full sha256 per speil-kilde (verifiser_hash OK 2026-06-10) og full URL + lesedato per web-kilde. Leveransene refererer kravregister-rader i headeren |
| **A3 Ingen fabrikkerte identifikatorer** | VERIFISERT | `grep -rnE '\b[0-9]{9}\b|\b[0-9]{4}[. ][0-9]{2}[. ][0-9]{5}\b'` over juridisk/leveranser/ + de tre sidene: 0 treff (etter filtrering av CELEX/standard-numre). Alle identifikatorer står som `[utfylles ved registrering]` |
| **A4 Beslutningsliste komplett** | VERIFISERT | BESLUTNINGSLISTE.md: 9 beslutninger (inkl. lagringstider #2–3, ombud #1, cookie-løsning #5, aldersgrense #4, verneting #6) + 14 byggekrav + S4-avvik |
| **A5 Ingen hemmeligheter** | VERIFISERT | `grep -rnE 'SUPABASE_[A-Z_]*KEY|SECRET|TOKEN|eyJ[A-Za-z0-9]'` over juridisk/ + sidene: eneste treff er miljøvariabel-NAVN sitert fra kildekode i FAKTA.md:86 (ingen verdier). `.env*` er ikke lest eller sitert |
| **A6 Bygg og render** | VERIFISERT | `pnpm exec tsc --noEmit -p apps/web` → exit 0. Dev-server på :3199: `/personvern`, `/vilkar`, `/tilgjengelighetserklaering` → HTTP 200, alle med UTKAST-merket i rendret HTML (grep-count 1 per side). Footer.tsx:32–34 lenker alle tre ruter |
| **A7 UTKAST-merking** | VERIFISERT | Alle tre page.tsx + B1-notat + notater N1–N4 bærer «UTKAST — til juristgjennomgang» |
| **A8 Leveransegate** | VERIFISERT — GRØNT 2026-06-10 via `doc_review`-gate (payload f22c1a4c): manifest + fulltekst-DOCS fra arbeidstreet, mål = komplette UTKAST til juristgjennomgang. To tidligere runder mot `manual`-gate med «lanseringsklar»-mål og trunkert diff-payload ga strukturell falsk negativ; gate-verktøyet fikk `doc_review`-modus (`--manifest`/`--docs`) etter prosjekteiers beslutning 2026-06-10. Justeringer fra runde 1 (full hash, fulle URL-er, denne sjekklisten, sti-begrunnelse) er innarbeidet | `.argus/latest.md`, `.argus/latest.json`, `.argus/runs/` |

## Øvrig status

- **Design-/tilgjengelighetsevidens:** WCAG-audit er IKKE gjennomført (Gate 0-funn: ingen audit-resultater i `audit/`). Håndtert per stoppregel S3: erklæringen påstår ikke samsvar — status «under verifisering». `verify-design.js`-gaten gjelder UI-bygging, ikke disse tekstsidene; ikke kjørt her.
- **Render-evidens er fra dev-server** (next dev), ikke produksjonsbygg — tilstrekkelig for tekst-innliming uten strukturendring; produksjonsbygg kjøres i ordinær CI.
- **Mock-forhold i underlaget (RAPPORTERT fra FAKTA.md):** betaling er simulert mock, web kjører på mock-data, e-postutsendelse finnes ikke. Vilkårene §9 opplyser om simulert betaling; manglende e-postbekreftelse er lovkrav-gap ført som BESLUTNINGSLISTE #11.
- **Stoppregler utløst:** S3 (ingen audit → ingen samsvarspåstand), S4 (lagringsstabile varer kan ikke gjøres ikke-refunderbare — ført øverst i BESLUTNINGSLISTE-avviket). S1/S2/S5/S6 ikke utløst.
