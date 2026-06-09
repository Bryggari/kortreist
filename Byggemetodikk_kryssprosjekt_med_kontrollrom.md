# Byggemetodikk på tvers av to prosjekter — deskriptiv analyse med kontrollrom

**Dato:** 2026-06-07
**Spørsmål som besvares:** Hva gjorde at en person uten programmeringsbakgrunn kunne utvikle fungerende programvare med AI — hva gikk bra, hva gikk dårlig, hvordan ble problemer overvunnet, og hva ville mer formell kompetanse i bunn spart? Denne rapporten utvider den kortreist-interne analysen med materiale fra `kontrollrom/`, der metodikken faktisk ble smidd gjennom en dyr feil.
**Modus:** Deskriptiv, ikke rammende. Ingen påstand uten kilde en gjennomgang kan åpne selv.
**Forhold til forrige rapport:** Selvstendig. `Byggemetodikk_deskriptiv_analyse.md` dekker kortreist-bygget isolert; denne setter det i sammenheng med kontrollrom og er ment å kunne leses alene.
**Status:** Dette er den **levende metodikk-loggen** for prosjektet (eid av meta-tråden). Den isolerte rapporten er førstepass som denne bygger på. Nye metodikk-hendelser føres i oppdateringsloggen (§12, nyeste øverst).

---

## 0. Verifiserbarhetsregel og kildegrunnlag

Merking: **[V]** verifisert i navngitt fil/linje · **[E]** min opptelling/kategorisering · **[H]** analytisk slutning.
Ingen hemmelighet (API-nøkkel o.l.) er reprodusert; lekkasjefunn omtales slik kilden selv gjør det (`sk-…`).

### To prosjekter

| Prosjekt | Hva det er | Status (verifisert) |
|---|---|---|
| **kontrollrom** | Tauri 2.x desktop-app for juridisk saksbehandling + et orkestrerings-/revisjons-maskineri (CC-loop, Argus, 6 MCP-servere, Python-orkestrator) | Fase 2 / sub-fase 12; «113+ lib-tester PASS» (`audit/friksjonsrapport.md` §8) |
| **kortreist** | Regional matmarkedsplass (Expo/RN + Supabase) | MVP M0–M2; 8/8 byggeoppgaver PASS mot live Supabase (`Revisorrapport_…M0_M2.md` §1) |

### Kilder en revisor åpner

| Kilde | Hva den beviser |
|---|---|
| `kontrollrom/audit/friksjonsrapport.md` | 53 friksjonshendelser, 13 klynger, alle med sitat + kildefil |
| `kontrollrom/audit/friksjonsregister.jsonl` | Rådata: 53 rader med felt `sitat`, `kilde_fil`, `rotaarsak`, `kapasitets_kostnad` |
| `kontrollrom/audit/post-mortem-2026-05-02-feilet-bootstrap.md` | Den dyre feilen (falsk PASS) i full selvkritikk |
| `kontrollrom/_arkitektur/00-roller-og-gates.md` | Kanonisk rolle- og gate-modell (Arkitekt/Revisor/CC/Argus/Bruker) |
| `kontrollrom/harness/template/post-mortem-harde-regler/` | De 6 harde reglene + README som kobler hver til kilde-feilen |
| `kortreist/Bevis_sjef-build.jsonl` | 8 FAIL → PASS-logg |
| `kortreist/Revisorrapport_Kortreist_MVP_M0_M2.md` | Verify-mot-live, §11 «hva som IKKE er bygget» |
| `kortreist/byggepakke/supabase/migrations/0005_fix_rls_rekursjon.sql` | Konkret fiks (SECURITY DEFINER) |

---

## 1. Gjennomgangstråden (det viktigste funnet) [V/H]

De to prosjektene er ikke uavhengige. **Metodikken som gjorde kortreist-bygget rent ble smidd gjennom en dyr feil i kontrollrom.** Kjeden er etterprøvbar:

1. **Feilen** (kontrollrom, 2026-05-02): en orkestrator besto fire revisor-godkjente mock-runder og ble flagget «produksjonsklar» — så feilet den på første ekte LLM-kall (`Control request timeout: initialize`). Eier tapte «flere titalls timer brukerkapasitet». Kilde: `post-mortem-2026-05-02-feilet-bootstrap.md` §1–2. [V]
2. **Lærdommen systematisert**: post-mortem destillerte 6 harde regler — bl.a. «hello world før noe annet teller», «produksjonsklar krever ekte ende-til-ende én gang», «mock vs ekte må være øverst, ikke fotnote». Kilde: samme fil §7. [V]
3. **Eksportert som gjenbrukbar harness**: reglene ligger som BLOCKER-filer i `harness/template/post-mortem-harde-regler/`, med en README som kobler hver regel til kilde-feilen. Kilde: harness-README. [V]
4. **Anvendt i kortreist**: kortreist-bygget melder ingenting «ferdig» uten at et verify-skript returnerer exit 0 **mot live Supabase**, og revisorrapporten har en egen §11 «hva som IKKE er bygget» (Vipps mock, hash-kjede ikke beregnet). Det er regel 1–3 i praksis. Kilde: `Revisorrapport_…` §1, §11. [V for koblingen til praksis; [H] for at det var *årsaken*]

Konsekvens for hovedspørsmålet: at en ikke-koder får programvare som virker er **ikke** tilfeldig flaks. Det virker fordi en tidligere, billigere-å-feile prosjekt feilet dyrt nok til at disiplinen ble teknisk forankret. Kontrollrom er kontraeksempelet som beviser at uten den disiplinen *ser* systemet ut til å virke (4 PASS-lag) uten å virke.

## 2. Hva gikk bra [V]

**Rolleseparasjon med tekniske gates.** kontrollrom definerer fem roller (Arkitekt designer, Revisor utfordrer/verifiserer, CC bygger kun godkjent plan, Argus stopper avvik, Bruker avgjør kun reelle uenigheter/risiko/kostnad) og seks gates som må passere før implementering (aktiv oppgave → Intent Manifest → Frame Lock → Objective Filter → Reversion → Argus pre_task). Kilde: `00-roller-og-gates.md` §Fast regel, §Gates. En ikke-koder får dermed en arbeidsdeling der ingen enkelt komponent (heller ikke ham selv) er eneste kontroll.

**Verify-som-eneste-bevis.** I kortreist er hver task bundet til et `verify_command` (`plan.sjef.json`), og loggen viser at ingenting ble meldt ferdig uten exit 0. [V]

**Prosessen reviderer seg selv.** kontrollrom fører et eksplisitt friksjonsregister (53 hendelser, hver med sitat og kildefil) og skriver post-mortems som blir til harde regler. Det er sjelden disiplin — prosjektet behandler sin egen arbeidsflyt som noe som skal måles og forbedres. Kilde: `friksjonsrapport.md` §7 (metodenotat), harness-README. [V]

**Kostnadsvakt som kanonisk regel.** Karpathy-mønsterets tre lag (pre-estimat → runtime-måling → hard stopp før tak) er kanon; endring av tak krever human-gate. Kilde: `friksjonsrapport.md` §8. [V]

**Ærlig selv-rapportering.** Både post-mortem (§10 «Feil var min») og revisorrapporten (§11) navngir hva som ikke virker. Ingen av rapportene overselger. [V]

## 3. Hva gikk dårlig [V]

kontrollrom-materialet er det dypeste «dårlig»-laget fordi eier allerede har katalogisert det. Tallgrunnlag fra `friksjonsrapport.md` §2: **53 hendelser, 13 klynger, 17 med kapasitetskostnad `høy`.** De tyngste:

| Klynge / hendelse | Hva skjedde | Kilde |
|---|---|---|
| **Falsk PASS** | Orkestrator besto 4 mock-runder, flagget «produksjonsklar», feilet på første ekte kjøring | post-mortem §1–3 |
| **bruker-som-mellomledd** (5) | «90 % av tiden brukes på manuell relé mellom CC og Revisor» | friksjonsrapport §3.2, §4 (id 14) |
| **estimat-uten-kalibrering** (6) | «$28 brent på eval-suite uten runtime-vakt»; estimat 2.8× for lavt, output + tool-loop-akkumulering glemt | friksjonsrapport §3.1, §4 (id 1) |
| **hemmeligheter i klartekst** | «`.claude/settings.local.json` inneholder klartekst OpenAI-nøkler … `Bearer sk-…`» | friksjonsrapport §4 (id 28) |
| **maskert gate** | «`\|\| true` i `run_bl.sh:131` maskerer cost-state-blokk» | friksjonsrapport §3.6, §4 (id 29) |
| **bash-guard-hull** | «20-bash-guard-hook fanger ikke `sed -i`/`echo >>` filskriving» | friksjonsrapport §3.6 |
| **hardkodede stier** | «`grep /Users/stianb` … mange treff» / «30 treff … 3 funksjonelle brudd etter migrering» | friksjonsrapport §3.4, §3.5 |
| **uPinnede avhengigheter** | MCP-dep uten SHA-pin før-tilstand | friksjonsrapport §3.8 |
| **verbose-output-default** (3) | Pratesyke måtte korrigeres på regel-nivå; brutt under eiers frustrasjon | friksjonsrapport §3.12, post-mortem §3.5 |

I kortreist var «dårlig» mildere og mer prosedyrepreget: **8 FAIL i bygge-loggen, hvorav 6 «migrasjon ikke applied»** (det manuelle SQL-steget), 1 ekte RLS-rekursjon, 1 auth-config-semantikk. Kilde: `Bevis_sjef-build.jsonl`. [V] At kortreist-feilene er mildere enn kontrollrom-feilene er selv et bevis på at metodikken modnet mellom prosjektene.

## 4. Hvordan problemene ble overvunnet [V]

Fellesmønster: **feil → strukturelt grep, ikke ad-hoc-lapp.** Hver klynge i friksjonsrapporten har et «strukturelt forebyggings-grep», og post-mortem ble til 6 håndhevbare regler.

| Problem | Løsning | Kilde |
|---|---|---|
| Falsk PASS | Regel 1 (live-smoke før tester teller) + Regel 2 (ny revisor-output `INFRASTRUKTUR_PASS_PENDING_LIVE`, oppgraderes til `PRODUKSJONSKLAR` kun etter `LIVE_SMOKE_PASS`) | post-mortem §7.1–7.2 |
| Orkestrator spawner egen LLM (handshake-feil) | Regel 5 «CC ER Bygger»: orkestrator = strukturlag CC bruker, ingen subprocess-spawning | post-mortem §7.5, §9 |
| 4 feile fix-gjetninger | Regel 4: research-subagent finner rotårsak før fix foreslås | post-mortem §7.4 |
| $28-overraskelse | Estimat-mal med påkrevde celler + pilot-til-revider-gate (revidert >2× krever ny godkjenning) | friksjonsrapport §3.1 |
| bruker-som-mellomledd | Orkestrator-rolle kanonisert (`00-roller-og-gates.md` §Orkestrator); driver loopen så bruker ikke er manuell mellomstasjon | 00-roller §186–207 |
| RLS-rekursjon (kortreist) | `0005_fix_rls_rekursjon.sql`: SECURITY DEFINER-helpefunksjoner | migrasjon 0005 |
| 6× migrasjon ikke applied (kortreist) | Manuell apply + idempotente migrasjoner gjorde re-run trygt | Revisorrapport §4.2 |

## 5. Hva mer formell kompetanse i bunn ville spart [H]

Her er kontrollrom-materialet mest avslørende: nesten hver høy-kostnad-klynge svarer til en etablert software-engineering-praksis en erfaren utvikler ville hatt fra start. Hver slutning er forankret i en konkret klynge/hendelse:

- **Mock ≠ integrasjon.** At mock-tester ikke beviser at en ekstern integrasjon virker er grunnleggende for en erfaren utvikler; falsk-PASS-feilen (en hel dag) hadde ikke skjedd. Forankring: post-mortem §3.1.
- **Hemmeligheter commites aldri.** `sk-…`-nøkler i klartekst i config er en kjent kardinalfeil. Forankring: friksjonsrapport id 28.
- **`|| true` maskerer exit-koder.** En utvikler vet at dette nullstiller en gate. Forankring: id 29.
- **Avhengigheter pinnes til SHA.** Standard supply-chain-hygiene. Forankring: §3.8.
- **Ingen hardkodede absolutte stier.** Grunnleggende portabilitet; «30 grep-treff» på `/Users/stianb` ville ikke oppstått. Forankring: §3.4–3.5.
- **Tilstandsmaskin før bygging.** Roller/tilstander modellert kanonisk på forhånd, ikke ad hoc (HARNASJE-PATCH, AVBRUTT ettermontert). Forankring: §3.3.
- **Kostnadsvakt før LLM-tunge moduler.** En erfaren ML/infra-person setter runtime-tak før kjøring, ikke etter $28. Forankring: §3.5.
- **Supabase-migrasjonsverktøykjede (kortreist).** `supabase db push` i stedet for manuell SQL-paste fjerner 6 av 8 FAIL. Forankring: 6/8 i `Bevis_sjef-build.jsonl`.
- **RLS-rekursjon er en kjent Postgres-felle (kortreist).** SECURITY DEFINER ville vært designet inn fra start. Forankring: FAIL T05 + migrasjon 0005.

Fellesnevner: formell kompetanse ville **ikke** endret *hva* som til slutt ble bygget eller dets korrekthet — verify-lagene fanget feilene til slutt. Den ville fjernet **tapt tid og kapasitetslekkasje** ved å hindre feilene i å oppstå. Dømmekraftsgulvet er reelt, men ligger i arbeidsflyt, drift og integrasjon — ikke i å skrive funksjonene.

## 6. Den sentrale ærlige konklusjonen [V/H]

«Jeg kjører SQL jeg ikke forstår, og resultatet er en app» er sant — men det er **betinget**. Det er trygt bare fordi det manuelle steget er omsluttet av et verify-mot-live-lag som nekter å melde suksess uten bevis. kontrollrom-bootstrap-feilen er det dokumenterte motbeviset: der *så* alt riktig ut (fire godkjenningslag) uten å virke, fordi beviset var mock, ikke live. Forskjellen mellom de to utfallene er ikke eierens kompetanse — den er om stillaset krevde ekte ende-til-ende-bevis eller ikke. Det er den overførbare lærdommen for en distriktssatsing: metodikken (verify mot live, feil → hard regel, rolleseparasjon, kostnadsvakt) er det som bærer en lav-formell-kompetanse-person, ikke talent eller flaks. [V for de to utfallene; [H] for kausal-tilskrivingen]

## 7. §15-syntese (formell kompetanse → AI → residual dømmekraft → verifikasjon → resultat) [V]

| Arbeidsstrøm | Formell komp. før AI | Hva AI leverte | Residual dømmekraft (menneske) | Verifikasjon | Resultat |
|---|---|---|---|---|---|
| Orkestrator (kontrollrom) | Ingen | Python state-machine, Argus, EPIC-runner | Tvinge fram rotårsak; velge CC-ER-Bygger | Mock PASS → falsk; så live-smoke | Feilet, så fikset [V] |
| Juridisk MCP-stack (kontrollrom) | Ingen | 6 MCP-servere, Tauri-app | Godkjenne arkitektur; SHA-pinne | «113+ lib-tester PASS» | Fungerende [V] |
| Datamodell + RLS (kortreist) | Ingen SQL | 17 tabeller, 36 policyer | Lime migrasjoner; lese verify | verify mot live Supabase | PASS etter fiks [V] |
| Transaksjonslogikk (kortreist) | Ingen | Atomiske RPC-er | Kreve rollback-/race-bevis | verify-T05/T07 | PASS [V] |

Residualkolonnen er konstant på tvers: godkjenne, konfigurere, lese utfall, tvinge fram rotårsak, designe prosessen. Ingen av delene krevde å skrive koden — alle krevde å vurdere om et bevis var ekte og godt nok.

## 8. Bredde [E]
Samme person produserte verifisert output på tvers av minst seks ubeslektede domener (app-bygg, byggemaskineri/infra, juridisk, eiendom/plantegninger, nettsider, admin) over 68 lokale sesjoner. Detaljert opptelling i `Byggemetodikk_deskriptiv_analyse.md` §8. Poenget: metodikken er domeneoverførbar, ikke knyttet til ett heldig prosjekt.

## 9. Ærlig avgrensning
- **Ingen av prosjektene er produksjonsklare.** kortreist: Vipps mock, hash-kjede ikke beregnet, discovery-tall MOCK (`Revisorrapport` §10–11). kontrollrom: åpne VI-1/VI-2 kostnadsvakt-hull, fase 2 (`friksjonsrapport` §4 id 5–6, §8). [V]
- **Fagkunnskap er ikke overflødig** — §5 viser at gapet er reelt og kostet tid/kapasitet.
- **Kausal-tilskrivingen i §1 og §6 er [H].** At kontrollrom-feilene *forårsaket* kortreist-disiplinen er en begrunnet slutning fra tidslinje + delt regelsett, ikke en målt kontrafaktisk.
- **Ingen hemmelighet reprodusert.** Lekkasjefunnet (id 28) er omtalt som kilden selv redigerer det.

## 10. Reproduserbarhet (slik når en gjennomgang samme konklusjon)
1. `kontrollrom/audit/post-mortem-2026-05-02-feilet-bootstrap.md` §1–3 → bekreft falsk-PASS-feilen. (§3, §6)
2. `kontrollrom/audit/friksjonsrapport.md` §2 → bekreft 53/13/17-høy; §3.1–3.13 → hver klynge har sitat + kildefil. (§3)
3. `kontrollrom/harness/template/post-mortem-harde-regler/README.md` → bekreft 6 regler koblet til kilde-feil. (§1, §4)
4. `kontrollrom/_arkitektur/00-roller-og-gates.md` → bekreft roller + 6 gates. (§2)
5. `kortreist/Bevis_sjef-build.jsonl` → tell 8 FAIL, 6× «ikke applied». (§3)
6. `kortreist/Revisorrapport_…M0_M2.md` §1, §11 → verify-mot-live + ærlig avgrensning. (§1, §2)

Hver akse er forankret i minst én artefakt en revisor kan åpne uten å spørre forfatteren.

---

## 11. Kvantifisering (kr/time — mot [V])

Målte kostnadspunkter. En ærlig kvantifisering må skille hva som er *målt* fra hva som er *anslått*.

| Punkt | Tall | Merking | Kilde |
|---|---|---|---|
| Eval-suite brent uten runtime-vakt | ~$28 (est. $25–30 stemte med faktisk) | [V] | `kontrollrom/audit/friksjonsrapport.md` §4 id 1 |
| Kostnadsestimat for lavt | 2,8× | [V] | friksjonsrapport §3.1 |
| Bootstrap-feil: tapt tid | «12 timeestimat utklassifisert» / «flere titalls timer brukerkapasitet» | [V] (eier-rapportert) | `post-mortem-2026-05-02-feilet-bootstrap.md` §2 |
| Andel tid på manuell relé | ~90 % | [V] (eier-rapportert anslag) | friksjonsrapport §4 id 14 |
| kortreist M0–M2 byggefeil | 8 FAIL, hvorav 6 «migrasjon ikke applied» | [V] | `kortreist/Bevis_sjef-build.jsonl` |
| kortreist M0–M2 byggevindu (logg) | 2026-06-06 23:37 → 2026-06-07 13:19 UTC (inkl. manuelle/ledige gap) | [V] | samme logg, første→siste linje i vinduet |

**Tolkning [H/E]:** De seks «ikke applied»-FAIL og 90 %-relé er prosedyre-/integrasjonsfriksjon, ikke korrekthetsfeil. En verktøykjede (`supabase db push`, API-kobling mellom verktøy) ville fjernet mesteparten — anslått, ikke målt [E]. Den faktiske gevinsten av formell kompetanse er altså primært **spart tid og kapasitet**, ikke bedre sluttprodukt (verify-lagene sikret korrekthet uansett).

**Hva som gjenstår for ekte [V] på kausalpåstanden:** et kontrollert før/etter — samme oppgavetype løst av en faktisk ung, lav-formell-kompetanse-kandidat med og uten metodikk-stillaset, med kr/time målt. Det er nøyaktig «Del B-forsøket» som `Kortreist_Opplaering_uke_for_uke.md` allerede navngir som det som flytter eval-tersklene fra [H] til [V]. Til det er kjørt, forblir §1/§6-kausaliteten en begrunnet hypotese.

---

## 12. Oppdateringslogg (levende metodikk-logg)

Føres av meta-tråden når nye metodikk-relevante hendelser oppstår. Nyeste øverst. Hver post er [V] (skjedde, artefakt finnes) med mindre annet er merket.

### 2026-06-07 — etter §1–11 (samme sesjon)

- **Spec-first generalisert fra bygg til research.** Metodikken ble for første gang brukt på en ikke-bygge-oppgave: en kartlegging av norske støtteordninger ble formet som spec-first-arbeidsordre (`Arbeidsordre_fondskartlegging.md`) med INTENT / SCOPE / kilde-hvitliste / skjema-kontrakt / verifikasjonsregel / kvalifiseringsregel / stoppregler — samme kontraktsform som CC-byggeordrene (T01–T08). Funn: kontrakts-disiplinen er **domeneuavhengig**, ikke kode-spesifikk. Styrker §8-breddepoenget.
- **Friksjonshendelse, selv-observert: prematur generisk leveranse.** En næringsfond-søknad ble produsert uten kartleggingsgrunnlag, drevet av tjenestevillighet, og fanget av bruker som «ubrukelig generisk». Klasse: «leveranse bygget uten grunnlag» + service-default — samme rot som kontrollrom §3.12 (verbose-default) og bootstrap-post-mortem (PASS/«produksjonsklar» uten substansgrunnlag). Mitigering anvendt umiddelbart: **kartlegging før søknad** (arbeidsordre erstattet den generiske teksten). Et levende eksempel på at dømmekraftsgulvet (§5–6) også gjelder agenten, ikke bare eieren.
- **Single-source-of-truth-brudd funnet.** To divergerende «levende» prosjektrapporter (8,9 KB i Documents vs 52 KB i repo) som ikke peker på hverandre. Matcher kontrollrom §3.9 (dokumentasjon-fragmentering). Beslutning: prosjektrapporten holdes som **ett dynamisk produkt-dokument** (repo-versjonen, som bygg/arkitektur forankres til); denne metodikkrapporten holdes separat som tråd-eid prosess-logg.
- **Rolleavklaring låst.** Prosjektrapport = produkt/design-doc (vokser med Kortreist). Metodikkrapport (denne) = prosess-logg (vokser med arbeidsformen). Skillet hindrer at de to blander seg og diverger.
