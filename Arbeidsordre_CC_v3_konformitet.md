# Arbeidsordre til Claude Code (/sjef) — v3-konformitet: agent-lesbarhet (fundament)

**Avsender:** planner-rolle (Cowork)
**Mottaker:** /sjef + Argus (byggepakke)
**Dato:** 2026-06-10
**Kanonisk spec:** `Kortreist_Arkitektur_kanonisk.md` **v3** (§3, §6.2, §7, §8.5, §9, §11 M7–M9, §17).
**Plan:** `byggepakke/plan-v3.sjef.json` · **Ordrer:** `byggepakke/ordrer/V3-T01..T04.md`

Bringer eksisterende app **up to code** med v3 — kun fundamentet agent-flatene (M7–M9) bygger på. Additivt; rører ikke REKO-demo-flyten.

---

## A. Kjøring
1. Oppdater `byggepakke/spec/00-kanonisk-arkitektur.md` fra root `Kortreist_Arkitektur_kanonisk.md` (v3) så Argus auto-context i `spec/` er fersk.
2. Sett `_arbeid/active-task.md`, `_arbeid/active-acceptance.md`, `_arbeid/active-risk.md` til innholdet i §D under (demper Argus' Kontrollrom-bias — jf. revisor-rapport §6).
3. `cd byggepakke && /sjef plan-v3.sjef.json`. Autonomt, stopper ved første FAIL.

## B. pre_task-spec (Argus' 9 punkter)
1. **Mål:** eksisterende Kortreist-app er konform med v3-fundamentet for agent-lesbarhet — `verifikasjonsmetadata` + nye felt i skjema, per-linje `selger_av_rekord`+`mva_sats` i ordreutkast, strukturert sertifikat-/metode-fangst i bonde-flyt, og en `lib/jsonld.ts`-assembler — alt bevist av `verify-V3-*`-scripts (exit 0).
2. **Ikke-mål:** SSR-web (M7), MCP-server (M8), App Intents (M9), voice/AI-onboarding, eksterne register-oppslag (Debio/Kartverket/Mattilsynet), Vipps agent/delegert-betaling, endring av kvalitetsklasse-domenet (`A/B/E`), endring i migrasjon 0001–0013.
3. **Scope:** `supabase/migrations/` (0014, ev. 0015), `lib/` (ordre-lesepath, `jsonld.ts`), `app/bonde/parti/`, `scripts/verify-V3-*.js`.
4. **Berørte filer:** `supabase/migrations/0014_verifikasjonsmetadata.sql`; ev. `supabase/migrations/0015_ordrelinje_mva.sql`; `lib/jsonld.ts`; ordre-lesepath i `lib/`; `app/bonde/parti/*`; `scripts/verify-V3-T01..T04.js`.
5. **Faser (DAG):** V3-T01 (skjema) → V3-T02 (checkout-kontrakt, ‖) → V3-T03 (bonde-felt) → V3-T04 (JSON-LD). Avhengigheter i `plan-v3.sjef.json`.
6. **Akseptkriterier:** hver task = `verify_command` exit 0 (oppførselssjekk, ikke kompilering). Detaljkriterier i hver ordrefil under SELV-VERIFISERING.
7. **Tester/evidens:** `scripts/verify-V3-Txx.js` + `verify-design.js` på T03. **Evidensnivå E2** (parsed datapoint per felt) for alle tasks.
8. **Risiko + mottiltak:**
   - Skjema-navn-avvik spec↔kode (`1_kurant/2_ukurant` i dok vs `A/B/E` i kode) → ordre instruerer: les faktisk skjema, ikke rør kvalitetsklasse-domenet.
   - RLS-rekursjon (jf. 0005) → speil eksisterende policy-mønster i 0002/0005.
   - Migrasjoner må være idempotente (`IF NOT EXISTS`) → re-kjørbar etter delvis feil.
   - Ordrelinje mangler felt → additiv 0015 med utledning, ikke gjetting.
9. **Stoppregler:** mangler `ordrelinje`-skjema både felt og additiv vei → feil verify (ikke gjett); `verify-design.js` rødt på T03 → stopp; insert med fremmed eier passerer RLS på T01 → stopp (RLS-hull).

## C. Evidensnivå
Alle tasks **E2**. Ingen E3 (ingen regulatorisk/ekstern-faktum-leveranse i denne jobben). Ingen E1 (alt er kjørbar oppførsel).

## D. Prosjekt-invariants (sett i `_arbeid/active-*.md`)
**active-task.md:** «Kortreist v3-konformitet (agent-lesbarhet fundament). Additive skjema-/kontrakt-/felt-endringer + JSON-LD-assembler. Ikke Kontrollrom. Ikke M7–M9. Norsk UI. Tokens fra theme.ts.»
**active-acceptance.md:** de fire `verify-V3-Txx.js` exit 0 + `verify-design.js` grønt på T03. E2.
**active-risk.md:** skjema-avvik (A/B/E kanonisk), RLS-rekursjon, idempotens, ingen scope-creep mot agent-flatene.

## E. Eksterne API / kostnad
**Ingen eksterne API-kall i denne jobben.** Vipps i test/mock som i M2. Debio/Kartverket/Mattilsynet-oppslag er 🔵 og eksplisitt utenfor scope. Ingen kostnadsgrense nødvendig.

## F. Etterfølgende jobber (egne planer — ikke her)
- **M7** SSR-web + JSON-LD (bruker `lib/jsonld.ts` fra V3-T04).
- **M8** MCP-server (resources + tools, OAuth 2.1 §8.5).
- **M9** iOS App Intents.
Hver får egen `plan-Mx.sjef.json` etter at denne er grønn.
