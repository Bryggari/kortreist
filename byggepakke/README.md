# Byggepakke — Kortreist-app (MVP M0–M2)

Dropp innholdet i roten av et nytt Expo/RN-prosjekt, så kjører CC-kjeden (planner → Argus pre_task → /sjef) mot det.

## Innhold
- `spec/00-kanonisk-arkitektur.md` — sannhetskilden (v2). Argus auto-laster `spec/*.md`.
- `_arbeid/active-*.md` — aktivt arbeid + akseptkriterier + risiko. Argus auto-laster disse og bruker dem som autoritativ prosjektkontekst (demper Kontrollrom-bias).
- `CLAUDE.md` — prosjektkonvensjoner (norsk UI, epilepsi-trygg UX, RLS, selger-av-rekord, evidensnivå).
- `plan.sjef.json` — task-DAG i /sjef-format.
- `ordrer/T*.md` — selvstendige arbeidsordrer (hele prompten /sjef gir hver subagent).

## Kjøring
1. `npx create-expo-app` i ny mappe; legg inn Supabase-prosjekt (EU-region).
2. Kopier denne pakkens filer til prosjektroot.
3. Kjør Argus `pre_task` mot `spec/` + `_arbeid/` → GRØNT.
4. `/sjef plan.sjef.json` — autonom kjøring T01→T08.
5. Demo-klar ved T08 (M2). M3+ etter REKO-discovery.

## Blokkere før M4/M5
- B2 (regnskapsfører): MVA prinsipal vs. agent + EHF + refusjon → blokkerer M4.
- B1 (jurist): voucher art. 22 + DPIA → blokkerer M5.
