# Kortreist — uke-for-uke opplæringsprogresjon (rolle: nettside-/innholdsproduksjon)

**Instansiering av §9.3 + §9.6.** Rollen er valgt fordi eier alt har bevist den (E7 [V], §9.5). Dette er én konkret progresjon — malen kopieres til andre roller (kundeservice, regnskap, saksbehandling) ved å bytte oppgavedomene og eval-rubric.

**Epistemisk status:** hele progresjonen er **[H] designhypotese** til den er kjørt på en faktisk ung+motivert kandidat (Del B-forsøket). Eval-tersklene er [E] startverdier som kalibreres mot første kohort.

**Kandidatgulv (seleksjon, før uke 1):** leseforståelse, digital dømmekraft, **motivasjon + felles-mål-forpliktelse** (§9.6). Uten gulvet hjelper ikke opplegget.

**Tre prinsipper gjennom hele løpet:**
1. **Arbeidet er pensum** — produser reelt, verifisert output fra dag 1; eval-lagene bærer dømmekrafts-underskuddet.
2. **Anti-offloading (make-or-break):** lærlingen må *begrunne, parafrasere, kritisere* AI-output — aldri passiv svar-mottak. Belønnes på fanget feil og begrunnet valg, aldri på volum.
3. **Scaffold-vekt ∝ omvendt erfaring** — tung tidlig, senkes når eval-pass-rate holder over terskel.

---

## Fase 1 — uke for uke (uke 1–12)

| Uke | Mål | Lærlingen produserer | Eval-terskel (pass) | Scaffold / hva systemet bærer | Anti-offloading-krav |
|---|---|---|---|---|---|
| 1 | Bli kjent med samtalebasert arbeidsflate | Redigerer eksisterende tekst på instruks; flagger 5 «ser feil ut»-tilfeller | Følger en spec; flagger åpenbar feil | Maks: alt review; mentor ved siden | Forklar med egne ord hva hver endring gjør |
| 2 | Lese nøyere (eiers kjernelæring) | Retter 10 seedede feil i en tekst (faktafeil, tone, tall) | Fanger ≥7/10 seedede feil | Maks: 2-modell-kryssjekk vises åpent | Skriv én setning per feil: *hvorfor* feil |
| 3 | Én landingsside fra spec | 1 statisk side, AI utfører kode | build + lint exit 0; matcher spec | Tung: eval-pipeline kjøres for hen | Forklar hva siden *ikke* dekker |
| 4 | Innhold som konverterer | Hero + 3 seksjoner etter mal | Mentor-godkjent tone; checklist pass | Tung: mal + rubric levert | Begrunn hvert budskapsvalg |
| 5 | Verifikasjonsvanen (council) | Produserer side + kjører 2-modell-kryssjekk selv | Dokumenterer kryssjekk; fanger avvik | Middels: kjører council selv, mentor stikkprøve | Vis hvor modellene var uenige |
| 6 | Påstands-flagging (Innovadoras-lærdommen) | Tekst med tilskudds-/pristall; flagger *hver* faktapåstand for kildesjekk | Flagger 100% av faktapåstandene | Middels: kilde-rubric levert | Marker [V]/[E]/[H] på egne påstander |
| 7 | Flerside + SEO/meta | 4-siders minisite m/ meta, hreflang | Lighthouse/struktursjekk pass | Middels | Ruter høy-blast-radius til eval-lag — bevisst |
| 8 | Tilgjengelighet | Samme site WCAG-grunnsjekk | Skip-link, alt-tekst, fokus pass | Middels: a11y-checklist | Identifiser hva som krever menneskesjekk |
| 9 | Selvstendig på lav-blast-radius | Produserer rutinesider uten review | Eval-pass-rate ≥ terskel 3 uker på rad | Lett på rutine, tung på ny type | Egen feillogg: hva AI bommet på |
| 10 | Metodikk-destillasjon (det overførbare) | Skriver egen sjekkliste/CLAUDE.md for rollen | Mentor godkjenner som gjenbrukbar | Lett | Destiller mønster fra egne 9 uker |
| 11 | Ende-til-ende, ekte mikroprosjekt | Reell kunde-minileveranse under supervisjon | Leveransen passerer alle eval-lag | Lett: supervisjon kun på beslutninger | Presenter avveiningene du tok |
| 12 | Fagbrev-ekvivalent nivå 1 | Portefølje + bestått vurdering | Kriteriebasert terskelpassering | Lett | Forklar når du *ikke* stoler på AI |

---

## Fase 2 — månedsbolker (mnd 4–12)

- **Opplæringsandel ~20–25 %** (§9.3), resten produksjon. NAV-lønnstilskudd dekker den fallende andelen (40 %→30 %, §14).
- Utvider scope: ekte kundeoppdrag i cluster (§9.4), økende selvstendighet.
- Eval-lagene består, men menneskelig signoff flyttes fra *hver* leveranse til *stikkprøve + høy-blast-radius*.
- Lag-3-supervisjon (eldre krystallisert dømmekraft) går fra daglig til ukentlig.
- **Mnd 12: fagbrev-ekvivalent nivå 2** (selvstendig svenn) ved vedvarende eval-pass-rate.

## Fase 3 — mnd 12–36

- **Opplæringsandel ~10–15 % kontinuerlig** (frontier flytter seg; aldri null).
- Topp-kvalifisert på kjernerollen; begynner å **mentorere neste kohort** (blir selv en lag-3-ressurs på sikt).
- **Mnd 36: full fagbrev-ekvivalent.**

---

## Mestringsstige (gamification, §9.6-regel)

| Nivå | Krav (eval-pass-rate, vedvarende) | Rettighet |
|---|---|---|
| Lærling | — | produserer under review |
| Nivå 1 (uke 12) | rutine-domene over terskel 3 uker | selvstendig på lav-blast-radius |
| Nivå 2 (mnd 12) | bredt domene over terskel + fanget-feil-rate | stikkprøve i stedet for full review |
| Nivå 3 (mnd 36) | stabil + mentorerer | egen kohort, lag-3-rolle |

**Belønnes på:** fanget hallusinasjon, korrekt ruting av høy-blast-radius, begrunnet beslutning. **Aldri på:** antall leveranser/linjer (→ jobbslaps).

---

## Hva som gjenstår for å gjøre dette til [V]

Kjøre progresjonen på en faktisk ung+motivert kandidat med før/etter-måling (Del B-forsøket). Da kalibreres eval-tersklene, og «realistisk nivå etter 3 mnd» i oppgave-matrisen flyttes fra [H] til [V].
