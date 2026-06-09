# Arbeidsordre til Claude Code — Dogfooding av appen

**Hva dette er:** Dogfooding = bruke appen som ekte brukere i ekte arbeidsflyt og logge alt som er dumt/irriterende/forvirrende — ikke bare krasj. Komplementerer Patch B (automatisk regresjon: «krasjer det?»). Dogfooding svarer på «**ville jeg faktisk brukt dette?**».

**Forutsetning (gjør først):** Patch A (nav) + **Patch B1 (web-target)** ferdig. B2 (crawler) trengs IKKE for dogfooding, men kan kjøre parallelt. Server oppe (web + iOS-sim). Seed lastet: **Huseby Gård (ole@bonde.no)** + **kari@kunde.no** + 130 varer + demo-bilder.

**Flate-fordeling:** agentene dogfooder bla/kurv/kasse/sporing på **web** (B1). **Foto-flyten (Scenario 1) virker ikke på web** → dogfoodes manuelt på **iOS-sim** av mennesket.

---

## Slik dogfooder CC (agent-drevet, persona-basert)
Kjør agenter som SPILLER ekte brukere gjennom hele, realistiske scenarier — ikke klikk-alt-tilfeldig. På hver skjerm: skjermbilde + kort notat om opplevelsen (ikke bare «virker/virker ikke», men «føles dette riktig?»). Flater: **iOS-sim + web** (macOS/Windows = web i desktop-nettleser).

### Scenario 1 — Ole (bonde) legger ut varer
- Logg inn som ole@bonde.no. Onboard Huseby Gård (adresse, historie, evt. bilde).
- Legg ut et **eggparti klasse A** (mengde, pris, høstedato) → ta produktbilde via foto-flyten (rammeguide/auto-bakgrunn) → signer Hendelse A.
- Legg ut et **Reddet-parti klasse E** med rescue-story.
- Gå over til kundevisning og se: «Hvordan ser produktet mitt ut for kjøper?» Er sporing/signatur/opprinnelse synlig og stolt presentert?
- Logg: hvor mange steg, hva var forvirrende, hva tok for lang tid, hva manglet.

### Scenario 2 — Kari (kunde) handler
- Logg inn som kari@kunde.no. Bla i Handle, søk, åpne flere varer.
- Les opprinnelse, sporing, næringsinnhold, dyrevelferd. Føles det troverdig/interessant?
- Legg en **mikset kurv fra 2 produsenter**. Prøv å overskride lager. Endre mengde. Fjern en linje.
- Gå til kassen, fullfør mock-betaling, se kvittering og sporingsside.
- Bruk tilbakepil fra HVER skjerm. Logg ut og inn igjen.
- Logg: friksjon, dødpunkt, uklart språk, alt som «føles dumt».

### Scenario 3 — kanttilfeller i ekte bruk
- Tom kategori, tom kurv, utsolgt vare, vare uten bilde, lang produsenthistorie, 0 kr-pris. Krasjer noe? Ser noe rart ut?

---

## Logg og rapport
Per funn: **type** (krasj / UX-friksjon / kosmetisk), **alvorlighet** (blokker / irriterende / pyntefeil), skjermbilde, og **konkret forslag til fiks**. Skriv til:
`~/Projects/kortreist/Dogfood-rapport_<dato>.md` — med prioritert feilliste øverst.

Skill bug (krasj/feil — overlapper Patch B) fra **friksjon** (forvirrende, treigt, stygt, for mange steg). Friksjonen er hovedpoenget med dogfooding.

## Loop
Fiks prioritert liste → re-dogfood → gjenta til testen «ville jeg faktisk brukt dette daglig?» er ja for både Ole og Kari. Deretter klar for ekte bruker-discovery hos REKO-bønder.

## Avgrensning
Ikke bygg nye features under dogfooding — kun finn og fiks. Nye ideer noteres i rapporten som «backlog», bygges ikke nå.
