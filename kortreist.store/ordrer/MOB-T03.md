# MOB-T03 — theme.ts-paritet + native design-lint (verify-design for RN)
INPUT: spec/01 (design-system v2, tokens = `theme.ts` eneste kilde, lint v2 HARD-FEIL); spec/07 §P3.3; web-lint `scripts/verify-design.js`.
OUTPUT:
  - Bekreft at `apps/mobil/theme.ts` er token-paritet med felles design-kanon (farge/elevasjon/type/spacing/radius/touchTargetMin 44/motion + reducedMotionScalar); avvik rettes mot kanon.
  - Native lint-variant som fanger samme HARD-FEIL i `.tsx`-skjermer: hardkodet farge utenfor `theme.ts`, font < 12, bevegelse uten `reducedMotionScalar`-håndtering. Påføres `verify_command` på alle UI-MOB-tasks.
OPPRETT/ENDRE: apps/mobil/theme.ts (kun token-justering om nødvendig), scripts/verify-design-native.js, scripts/verify-MOB-T03.js.
SCOPE-LÅS: KUN tokens + lint. IKKE skjerm-redesign.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-MOB-T03.js: theme-tokens matcher kanon; lint kjører og HARD-FEILER på en innplantet hardkodet farge i en testfil; ingen eksisterende mobil-skjerm bryter HARD-FEIL. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil-tokens er paritet med design-kanon og en native lint håndhever samme HARD-FEIL som web på hver UI-task"
