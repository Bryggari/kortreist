# Byggemetodikk — deskriptiv analyse av en ikke-koders app-bygg

**Dato:** 2026-06-07
**Spørsmål som besvares:** Hva gikk bra, hva gikk dårlig, hvordan ble problemer overvunnet, og hva kunne vært unngått med mer formell kompetanse i bunn — da en person uten programmeringsbakgrunn og uten tidligere Supabase-erfaring bygde Kortreist-MVP-en med AI.
**Modus:** Deskriptiv, ikke rammende. Ingen påstand uten kilde en gjennomgang kan åpne selv.
**Scope:** Strengt avgrenset til `/Users/stianb/Projects/kortreist/` + navngitte lokale sesjoner. Byggemaskineri-mappa `kontrollrom/` er bevisst utelatt (ikke tilgjengelig her → kunne ikke verifiseres → ekskludert for å holde rapporten etterprøvbar).

---

## 0. Verifiserbarhetsregel (hvordan denne rapporten etterprøves)

Hver substansiell påstand er merket og koblet til en kilde:

- **[V] verifisert** — direkte lesbar i en navngitt fil/loggslinje i `kortreist/`.
- **[E] estimat** — min kategorisering/opptelling; reproduserbar, men avhenger av skjønn.
- **[H] hypotese** — analytisk slutning (særlig «hva formell kompetanse ville spart»); begrunnet, ikke bevist.

En uavhengig gjennomgang skal kunne åpne kildene under og komme til samme bra/dårlig/overvunnet-konklusjon. Slutningene i akse 4 er merket [H] nettopp fordi de er tolkning, ikke målte fakta.

### Kildegrunnlag (filer en revisor åpner)

| Kilde | Hva den beviser |
|---|---|
| `Bevis_sjef-build.jsonl` (142 linjer) | Full PASS/FAIL-logg per task, med tidsstempel og `grunn` ved FAIL |
| `Revisorrapport_Kortreist_MVP_M0_M2.md` | Verify-utdrag mot live Supabase, manuelle steg (§4.2), hva som IKKE er bygget (§11) |
| `byggepakke/plan.sjef.json` | Orkestrator-kontrakt: 9 tasks med eksplisitt `verify_command` per task |
| `byggepakke/supabase/migrations/0001…0008` | Faktisk SQL; `0005_fix_rls_rekursjon.sql` er fiks-beviset |
| `byggepakke/CLAUDE.md` | Låste konvensjoner (RLS-tenant, MVA, append-only, Argus-gate) |
| `byggepakke/.argus/latest.md` | Uavhengig pre-flight-gate (gpt-5.5) som flagget secrets-hygiene GULT |
| Sesjon «Review bootstrap failure post-mortem» | Spec-first-tvang ble født av en faktisk feilet bootstrap |
| Sesjon «Map friction points in Control Room project» | Eier katalogiserte selv 53 friksjonshendelser; «bruker-som-mellomledd» = høyeste kapasitetskostnad |

---

## 1. Hva som faktisk ble bygget (verifisert tilstand) [V]

MVP-fasen M0–M2 av en regional matmarkedsplass: Expo/React Native-klient + Supabase-backend (Postgres 15 + Auth + RLS), 17 tabeller, 16 RPC-funksjoner, 12 skjermer, 8 idempotente SQL-migrasjoner. Kilde: `Revisorrapport_…M0_M2.md` §3, §6.

8 av 8 byggeoppgaver bekreftet PASS i tre påfølgende kjøringer (siste 2026-06-07T09:11Z), alle mot **live Supabase-prosjekt** med exit 0. Bevist atferd, ikke bare «ser ferdig ut»:

- Atomisitet (rollback-test, T05), determinisme (QR fra `sporings_id`, T05), samtidighet (to kjøpere på siste enhet → nøyaktig én vinner, T06-race med `Promise.all`), append-only (RLS uten UPDATE/DELETE-policy, T08), tenant-isolasjon (produsent kan ikke mutere annens data, T02/T03), MVA per linje (vare 15 % / tjeneste 25 %, T07). Kilde: revisorrapport §5, §12.

Dette er nivået en ikke-koder nådde: ikke en klikkbar prototype, men en backend med bevist transaksjonsintegritet.

## 2. Det doble systemet (det egentlige funnet) [V/E]

Eier bygde ikke bare appen — han bygde et **maskineri for å bygge og kontrollere den**. Tre lag, alle synlige i kilden:

1. **Orkestrator** (`/sjef`): leser `plan.sjef.json`, kjører tasks sekvensielt, spawner subagent som skriver kode, kjører `verify_command`, logger PASS/FAIL til jsonl. Kilde: revisorrapport §4.1 + `plan.sjef.json`. [V]
2. **Uavhengig gate** (Argus, kjører gpt-5.5 som pre-flight-reviewer før Write/Edit på datamodell/auth/betaling). Kilde: `CLAUDE.md` §Argus + `.argus/latest.md`. [V]
3. **Arkitekt-mønster på tvers av leverandør**: en fersk GPT-5.5-dialog skriver kanonisk spec via en stram «single-pass, ingen antagelser»-scaffold; Claude bygger fra speken; en tredje modell reviderer. Kilde: sesjon «Review bootstrap failure post-mortem» (scaffold gjengitt ordrett i transkriptet). [V]

Mekanismen som gjør at en ikke-koder lykkes er ikke at AI «bare koder». Det er at **dømmekraften er flyttet inn i stillaset**: spec-først tvinger presisjon før kode, verify-skript er eneste bevisgrunnlag, og en uavhengig modell-gate fanger feil eieren ikke kan lese selv. Det er en strukturell erstatning for fagkunnskap, ikke en omgåelse av den.

---

## 3. Akse 1 — Hva gikk bra [V]

**Verify-som-eneste-bevis.** Ingen task meldt «ferdig» uten at et `verify_command` returnerte exit 0. Kontrakten er eksplisitt i `plan.sjef.json` (hver task har sin kommando) og håndhevet i loggen. Dette er den enkeltfaktoren som lar en ikke-koder stole på resultatet: han trenger ikke lese koden hvis testen som beviser oppførselen er etterprøvbar. Kilde: `plan.sjef.json`, revisorrapport §1.

**Idempotente migrasjoner.** Hver migrasjon tåler re-apply (`if not exists`, `drop policy if exists`, `create or replace`). Det gjorde FAIL→re-run-syklusen trygg i stedet for destruktiv. Kilde: revisorrapport §4.2.

**Spec-først, tvunget.** Etter en feilet bootstrap ble spec-first gjort til obligatorisk første fase, med et `hvor-er-vi.sh`-script som nekter (exit 1) hvis spec mangler, og forbud mot «vi er aldri ferdig»-formuleringer. Disiplinen ble altså ikke valgt på forhånd — den ble destillert ut av en konkret feil. Kilde: sesjon «Review bootstrap failure post-mortem».

**Uavhengig adversarisk gate.** Argus kjørte som en separat modell som måtte godkjenne før kode på sensitive flater. Den fanget reelt — f.eks. at secrets-hygiene ikke var *bevist* (se 4). En ikke-koder får dermed en kontrollør som ikke deler hans blindsoner. Kilde: `.argus/latest.md`.

**Ærlig avgrensning i egne rapporter.** Revisorrapporten har en egen §11 «Hva som IKKE er bygget» (Vipps er mock, hash-kjede beregnes ikke, voucher-tabell tom, discovery-tall er MOCK). Selv-rapporteringen overselger ikke. Kilde: revisorrapport §11.

## 4. Akse 2 — Hva gikk dårlig [V]

Bygge-loggen inneholder **8 FAIL-hendelser** før alt nådde PASS. Full liste, ordrett fra `Bevis_sjef-build.jsonl`:

| Tidspunkt | Task | Grunn (sitert) | Type |
|---|---|---|---|
| 06-06 23:50 | T02 | «email confirmation enabled + migrasjoner ikke applied» | Config + manuell |
| 07-00 00:01 | T02 | «Email provider disabled — må enables, men confirm email skal være disabled» | Auth-config-semantikk |
| 07-00 00:16 | T03 | «0003_roller.sql ikke applied» | Manuell |
| 07-00 00:46 | T05 | «0004_pakk_signer.sql ikke applied» | Manuell |
| 07-07 07:13 | T05 | «RLS-rekursjon ordre↔ordrelinje↔salgsbilag» | Ekte kode-/designfeil |
| 07-07 07:27 | T06 | «0006_reservasjon.sql ikke applied» | Manuell |
| 07-07 07:47 | T07 | «0007_ordre_betalt.sql ikke applied» | Manuell |
| 07-08 08:23 | T08 | «0008_unntakskø.sql ikke applied» | Manuell |

**Mønsteret er entydig: 6 av 8 FAIL er «migrasjon ikke applied».** Det er nøyaktig det du beskriver med «jeg kjører SQL jeg ikke forstår» — AI genererer migrasjonen, men den må limes manuelt inn i Supabase SQL Editor før verify kan passere, og det manuelle steget ble glemt eller feilsekvensert seks ganger. Kilde: `Bevis_sjef-build.jsonl` + revisorrapport §4.2 (tabell over manuelle dashboard-steg).

De to øvrige:

- **1 ekte feil:** RLS-rekursjon (Postgres 42P17, «infinite recursion detected») mellom `ordre↔ordrelinje↔salgsbilag`-policyene. Dette er en genuin designfeil, ikke en glipp. Kilde: revisorrapport §7.
- **1 config-semantikk:** auth krevde «email provider PÅ» men «confirm email AV» samtidig — en ikke-åpenbar Supabase-innstilling. Kilde: loggslinje T02.

**Andre dårlige punkter (verifiserte):**

- **Secrets ikke bevist trygge.** Argus satte GULT fordi det ikke var levert evidens (git-status/`check-ignore`/grep) på at `.env` med Supabase-nøkkel var ignorert og ikke lekket. Kilde: `.argus/latest.md` V-001.
- **Disk full (ENOSPC).** Et bygge-script kunne ikke skrive output fordi `/Users/stianb/Projects/kontrollrom/` var full; output havnet i en mappe eieren ikke så direkte. Kilde: sesjon «Review bootstrap failure post-mortem» (transkript).
- **Eier som integrasjonslim.** En egen friksjonskartlegging (53 hendelser, 13 klynger) identifiserte «bruker-som-mellomledd» og «verbose-output-default» som de to klyngene med høyest *kapasitetskostnad*. Eieren flytter manuelt spec fra GPT → Claude → SQL til Supabase → resultat tilbake. Kilde: sesjon «Map friction points in Control Room project».

## 5. Akse 3 — Hvordan problemene ble overvunnet [V]

| Problem | Løsning | Kilde |
|---|---|---|
| RLS-rekursjon (42P17) | `0005_fix_rls_rekursjon.sql`: SECURITY DEFINER-helpefunksjoner (`mine_kurv_ids`, `mine_ordre_ids_*`) som bypasser RLS-evaluering i cross-table-lookup | migrasjon 0005 (header + funksjonsdef.) |
| 6× «migrasjon ikke applied» | Manuell apply i SQL Editor, så re-run sjef til PASS. Idempotens gjorde re-apply trygt | revisorrapport §4.2–4.3 |
| Auth-config-semantikk | Email provider PÅ + confirm email AV satt eksplisitt i prosjekt-config før T02 re-run | loggslinje T02 PASS |
| Bootstrap-feil | Ny fase 0 «KARTLEGG-APP-STATUS» + spec-first-tvang + harde Argus-regler kanonisert | sesjon «bootstrap failure post-mortem» |
| Disk full | Frigjøring + flytting av output; bygge-script gjort diskbevisst | samme sesjon |

Fellestrekk: hvert problem ble overvunnet ved at **stillaset, ikke eieren, bar feilen** — loggen fanget den, verify nektet å passere, og fiksen ble lagt inn som en ny idempotent migrasjon eller en ny hard regel. Ingen feil ble «debugget bort i hodet»; alle etterlot et spor.

## 6. Akse 4 — Hva mer formell kompetanse i bunn ville spart [H]

Disse er analytiske slutninger (hypoteser), hver forankret i en konkret FAIL/steg over:

- **De 6 «migrasjon ikke applied»-FAIL forsvinner med standard verktøykjede.** Supabase har en CLI (`supabase db push` / migrasjonskommandoer) som applikerer migrasjoner programmatisk. En utvikler som kjente den ville aldri kopiert SQL manuelt inn i dashboardet, og hele den dominerende feilklassen ville vært borte. Dette er den største enkeltgevinsten. Forankring: 6/8 FAIL i loggen.
- **RLS-rekursjonen er en kjent Postgres-felle.** SECURITY DEFINER-helpefunksjoner for å bryte policy-rekursjon er et etablert mønster. Med DB-erfaring ville det vært designet inn i 0002 fra start, og T05 ville passert på første forsøk. Forankring: FAIL-linje T05 + fiks i 0005.
- **Auth-config-semantikken ville vært triviell.** «Provider på, confirm av» er rutine for en som har satt opp Supabase Auth før. Forankring: FAIL-linje T02.
- **Secrets-hygiene er grunnleggende.** `.gitignore` + `.env.example` + verifisert at nøkkel ikke spores er dev-basis; Argus måtte be om bevis som en erfaren utvikler ville hatt på plass uoppfordret. Forankring: `.argus/latest.md` V-001.
- **Drift-grunnlag (ENOSPC).** Diskstyring/miljøhygiene er driftskompetanse som ville forhindret stoppen. Forankring: post-mortem-sesjon.
- **«Bruker-som-mellomledd» er det dyreste gapet.** Manuell shuttling mellom GPT, Claude og Supabase er integrasjonsarbeid en programmerer ville automatisert med API-kall/scripts. For denne eieren er det også en *helsekostnad* (kapasitetsklyngen klassifisert høyest). Forankring: friksjonskartlegging, 53 hendelser.

Det disse har til felles: formell kompetanse ville **ikke** endret hva som ble bygget eller dets korrekthet (verify-lagene sikret det uansett) — den ville fjernet **prosedyre- og driftsfriksjon** og dermed tid og belastning. Dømmekraftsgulvet er reelt, men det ligger i *arbeidsflyten rundt* koden, ikke i koden selv.

## 7. §15-syntese (formell kompetanse → AI → residual dømmekraft → verifikasjon → resultat)

| Arbeidsstrøm | Formell komp. før AI | Hva AI leverte | Residual dømmekraft (menneske) | Verifikasjon | Resultat |
|---|---|---|---|---|---|
| Datamodell + RLS | Ingen SQL/Postgres | 17 tabeller, 36 policyer, RPC-er | Godkjenne spec; lime migrasjoner; lese verify-utfall | `verify-T02/T03.js` mot live DB | PASS etter fiks [V] |
| Transaksjonslogikk (Hendelse A/B) | Ingen | Atomiske PL/pgSQL-RPC-er | Kreve rollback-/race-bevis | `verify-T05/T07.js` | PASS [V] |
| Auth/roller | Ingen | Trigger + whitelist-RPC | Sette provider-config | `verify-T03.js` | PASS etter config-fiks [V] |
| Orkestrering/gate | Ingen | sjef + Argus + arkitekt-scaffold | Designe prosessen; lese gate-utfall | jsonl-logg + Argus exit | Fungerende [V] |

Residualkolonnen er det eieren faktisk gjorde: godkjenne, lime, konfigurere, lese utfall, designe prosessen. Ingen av delene krevde å kunne skrive SQL — men alle krevde å kunne *lese om en test passerte og ta stilling til om det var godt nok*.

## 8. Bredde — samme person, mange domener [V titler / E kategorisering]

68 lokale sesjoner. Kategorisert fra titler (reproduserbart; skjønn i grensetilfeller):

- **App-/systembygg:** ~14 (Kortreist-app, Conductor, Karpathy-datalag, spec-to-build-automasjon, Videoloader BYGGER/REVISOR, Flask-migrering, Repertoaret-struktur).
- **Byggemaskineri/infra:** ~16 (CC-loop, Cost Envelope, Control Room friction/design/state, cost control + Lovdata-API, server-fix, bootstrap post-mortem, multi-agent-rammeverk).
- **Juridisk:** ~3 (kildeverifisering straffesak, arkivering rettsdokument, engasjementsvilkår mekling).
- **Eiendom/plantegninger:** ~5 (leilighetsdesign, premium plantegning, rehab-krav, Brevik anbudsgrunnlag).
- **Nettsider/innhold:** ~9 (Alecto bygg/copy/bilder/tilbudsbrev, Innovadoras bygg/oversettelse, LES/Daidalos-audit).
- **Admin/øvrig:** resten (IBI-skatt, leverandør-epost, AutoInvoice-feilsøk, iCloud-/foto-organisering, fil-system for eksekutiv dysfunksjon).

Poenget for det opprinnelige spørsmålet: appen er ikke et engangshell. Samme person produserer verifisert output på tvers av minst seks ubeslektede domener med samme metodikk — det styrker at mekanismen er overførbar, ikke personavhengig flaks. (Tallene er [E]; en gjennomgang kan re-kategorisere fra sesjonslista.)

## 9. Ærlig avgrensning (hva denne rapporten ikke påstår)

- **Ikke at appen er produksjonsklar.** Vipps er mock, hash-kjede beregnes ikke, voucher/ESG-tabeller er tomme, discovery-tall er MOCK, B2B/EHF og BankID er utenfor scope. Kilde: revisorrapport §10–11.
- **Ikke at fagkunnskap er overflødig.** Akse 4 viser det motsatte: kompetansegapet er reelt og koster tid/belastning; det er bare flyttet fra «kunne skrive koden» til «kunne drifte arbeidsflyten».
- **Ikke konklusjoner fra `kontrollrom/`.** Den mappa er utelatt fordi den ikke kunne åpnes og verifiseres her. Friksjonstall (53/13) er sitert kun der en lokal sesjon refererte dem direkte.
- **Akse 4 er [H].** Slutningene om hva formell kompetanse ville spart er begrunnede, ikke målte. En kontrafaktisk (samme bygg med en utvikler) finnes ikke å måle mot.

## 10. Reproduserbarhet (slik når en gjennomgang samme konklusjon)

1. Åpne `Bevis_sjef-build.jsonl` → tell FAIL (8) → les `grunn` → bekreft 6/8 = «ikke applied». (Akse 2)
2. Åpne `byggepakke/supabase/migrations/0005_fix_rls_rekursjon.sql` → bekreft SECURITY DEFINER-fiks. (Akse 3)
3. Følg revisorrapport §9.2: `npm install`, apply 0001→0008, kjør `verify-T02…T08.js` → forvent exit 0. (Akse 1, hva som ble bygget)
4. Les `.argus/latest.md` → bekreft GULT på secrets. (Akse 2)
5. Les sesjonene «bootstrap failure post-mortem» og «friction points in Control Room». (Akse 1 spec-først, akse 2 mellomledd-kostnad)

Hver akse er forankret i minst én artefakt en revisor kan åpne uten å spørre forfatteren.
