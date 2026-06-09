# Prompt til Claude Code — Bevisrapport: AI-muliggjort kompetanse

> Kopiklar. Lim inn i Claude Code med arbeidsmappe `~/Projects/`. Du har tilgang til alle underliggende prosjekter og deres git-historikk. Bruk subagenter parallelt.

---

## Oppdrag

Gjennomsøk **hele `~/Projects/`-mappen med alle underliggende prosjekter**. Formålet er å samle og dokumentere bevis for én hypotese, til bruk i et distriktsutviklingsprosjekt (Kortreist).

**Kjernehypotesen som skal prøves:** *Ny teknologi (agentisk/assisterende AI) gjør det mulig for en person uten formell fagkompetanse å produsere profesjonell, kvalitetssikret output som tidligere krevde 3–5 års utdanning.*

Eier er **ikke utvikler** og lærte seg å bygge nettsider og apper med AI-assistanse over kort tid. Prosjektene i mappen er primærdata.

**Del hypotesen ærlig i to, og hold dem atskilt gjennom hele rapporten:**
- **Del A — produksjonsevne:** at *eier* (ikke-utvikler + AI) faktisk produserte ekspertgradig output. Dette kan og skal bevises fra prosjektene.
- **Del B — overførbarhet:** at en *tilfeldig opplært nybegynner* oppnår det samme. Dette kan **ikke** bevises fra eiers prosjekter alene (krever et andre subjekt). Ikke overselg. Dokumentér i stedet hva av eiers metode som er pakket og overførbart — det er forutsetningen for B, ikke beviset for B.

## Arbeidsdisiplin (ufravikelig)

- Hvert bevis skal være etterprøvbart: filsti, git-commit-hash/dato, byggeutskrift eller kilde-URL.
- Merk hvert funn: **[V]** verifisert mot objektiv kilde (git/bygg/fil), **[E]** estimat/ikke målt, **[H]** skjønn/vurdering. Bland aldri.
- Skill konsekvent mellom *at noe finnes* og *at det holder kvalitet*.

---

## Bevis som rapporten skal levere

For hvert punkt: lever beviset, merk [V]/[E]/[H], og si hva det beviser og hva det ikke beviser.

**E1 — Prosjektinventar.** Hvert prosjekt i `~/Projects/`: navn, formål, teknisk stack, scope, tilstand (deployet / funksjonell / prototype). Kilde: filstruktur, `package.json`, build-config.

**E2 — Objektiv læringskurve (git).** Per prosjekt: første og siste commit-dato, antall commits, kadens. Rekonstruér total kalendertid fra eiers aller første commit til nå, og hvordan sofistikasjonen utviklet seg (sammenlign tidlige vs. sene commits — kvalitet, struktur, mønstre). Dette er det empiriske beviset for «~3 måneder til profesjonelt nivå». Marker [V] der git bekrefter datoer, [E] der det tolkes.

**E3 — Kompleksitet og kommersiell ekvivalentverdi.** Total kodemengde (LOC), antall ruter/sider/komponenter, integrasjoner, antall språk. Estimer hva tilsvarende ville kostet kommersielt (referanse: norsk IT-konsulent ~1 400 kr/t; app 50 000–800 000 kr; kompleks app 500 000 kr+) og sett mot eiers faktiske verktøykost. Marker alle priser [E].

**E4 — Kvalitetsbevis (ikke bare eksistens).** For hvert kjørbart prosjekt: kjør `build`, lint og typesjekk; kjør tester hvis de finnes; rapporter resultat. Fungerer det? Med bevis (utskrift). [V] der demonstrert, [H] der bare visuelt vurdert.

**E5 — QA-/verifikasjonsmetode i faktisk bruk (det overførbare).** Let etter og dokumentér eksakt: `CLAUDE.md`-filer, agent-/subagent-rutiner, eval-oppsett, prompt-bibliotek, «Karpathy-inspirerte» rutiner, gjenbrukbare arbeidsflyter. Dette er forutsetningen for Del B. Beskriv hva som er pakket og kan læres bort, og hva som fortsatt sitter i eiers hode.

**E6 — Faktisk verktøykost.** Finn dokumentasjon på reelle kostnader (abonnementskonfig, kvitteringer, env/billing-spor hvis tilstede). [V] der dokumentert, ellers [E] med eiers oppgitte tall.

**E7 — Ikke-utvikler-premisset.** Bevis for utgangspunktet: karakteren på de aller tidligste commits, fravær av tidligere kodehistorikk, læringsspor i koden. Vær ærlig: dette er delvis selvattestert — marker hva som er [V] (git) og hva som er [H].

**E8 — Overførbarhetsavgrensning (Del B).** Konkluder eksplisitt: prosjektene beviser Del A (eiers produksjonsevne), ikke Del B (tilfeldig nybegynner). List hva som måtte til for å bevise B (andre subjekt, før/etter-måling, kohort) og hvilke av eiers pakkede metoder (E5) som er klare for et slikt forsøk.

---

## Leveranse

Skriv **én markdown-rapport**: `~/Projects/kortreist/Bevisrapport_AI_kompetanse.md` (legg den i kortreist-mappen så den kan leses i Kortreist-prosjektet).

Struktur:
1. **Konklusjon først** — er Del A bevist? Med hvilke [V]-funn? Hva er status for Del B?
2. **Prosjektinventar** (E1) — tabell.
3. **Læringskurve** (E2) — tidslinje med commit-bevis.
4. **Kompleksitet og verdi** (E3).
5. **Kvalitetsbevis** (E4) — byggeutskrifter per prosjekt.
6. **QA-/verifikasjonsmetode** (E5) — det overførbare.
7. **Verktøykost** (E6).
8. **Ikke-utvikler-premisset** (E7).
9. **Overførbarhet: hva gjenstår** (E8).
10. **Vedlegg** — commit-hasher, byggelogger, filstier.

Rangér funn etter beviskraft. Skill [V]/[E]/[H] hele veien. Avslutt med: hvilke [H]/[E]-punkter som ville blitt [V] med hvilket tilleggsbevis.
