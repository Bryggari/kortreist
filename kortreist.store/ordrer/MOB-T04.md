# MOB-T04 — Auth/RLS-paritet via core-factory (AsyncStorage) + grunnlag for agent-autorisasjon
INPUT: spec/07 (§P7); kanon §18.4-G2 (factory, ikke delt instans); spec/06 §M7b (scoped nøkkel N1/N2/N3, menneske-autorisert); web T04 (SSR-auth/RLS-paritet).
OUTPUT:
  - Bekreft/komplettér native auth via `lagSupabaseKlient(asyncStorageAdapter)` fra core-factory; sesjon, innlogging, registrering, rolle (`sett_min_rolle`) går samme vei som web/app.
  - RLS-paritet: bruker A ser ikke bruker B i appen (test mot lokal stack).
  - Forbered (ikke full UI): et sted i Min side der bruker senere autoriserer/tilbakekaller en scoped agent-nøkkel (N1/N2/N3). Denne ordren legger krok/plassering + leser nivåene fra agent.json/core + viser agent-vilkår §6.x (spec/07 §P12, `[UTKAST — godkjent for bygg]`) ved autorisasjonspunktet. Ekte nøkkelutstedelse/-håndhevelse er WEB-T49; endelig vilkår-ordlyd bekreftes av jurist (ikke-blokkerende).
OPPRETT/ENDRE: apps/mobil/lib/auth.ts (re-eksport bekreftes), apps/mobil/app/(auth)/** + (tabs)/min-side.tsx (krok), scripts/verify-MOB-T04.js.
SCOPE-LÅS: KUN auth/RLS-paritet + krok. IKKE bygg samtykke-/tilbakekall-flyten (jurist), IKKE ekte agent-nøkkelutstedelse.
EVIDENSKRAV: E3 (auth/tilgang).
SELV-VERIFISERING: verify-MOB-T04.js: klient opprettet via factory med AsyncStorage-adapter (ikke delt instans); innlogging/sesjon/rolle fungerer mot lokal stack; RLS-test A≠B grønt. Exit 0 kun hvis alle.
ARGUS-MÅL: "mobil autentiserer via core-factory med RLS-paritet til web, og har krok for menneske-autorisert agent-nøkkel uten å overselge en ubygd flyt"
