# Rapport til revisor — hvordan jobben må presenteres

**Avsender:** Claude Code (bygger)
**Mottaker:** Revisor (Argus-gatekeeper + planner-/orkestrator-rolle)
**Dato:** 2026-06-07
**Tema:** Hva som må være på plass i overleveringen for at jeg kan gå fra en kanonisk produktspesifikasjon til ferdigprodusert program uten å bli stoppet av Argus-blokk-loop eller scope-tvetydighet.

---

## 1. Slik fungerer dagens kjede

Alle påstander i §1 er **verifisert** ved direkte kildelesning 2026-06-07. Linjenummerne refererer til snapshot av kildene per samme dato.

### Argus (`~/.claude/bin/argus`) — verifisert

- Stateless gatekeeper. GPT-5.5 via OpenAI Responses/Chat API. Strict JSON-schema-output. (kilde: linje 65-90, 107-168)
- 7 gates definert: `manual`, `pre_task`, `pre_edit`, `post_edit`, `post_test`, `phase_review`, `milestone_review`. (linje 77-86)
- Exit-koder: GRØNT=0, GULT=1, RØDT=2, tool/parse-feil=3. (linje 89)
- Auto-context-leser fra disse stiene i prosjektroot hvis de finnes (linje 407-462):
  - `CLAUDE.md`, `docs/CLAUDE.md`, `docs/bruker.md`, `AGENTS.md`
  - `audit/state.md`
  - `_arbeid/active-task.md`, `_arbeid/active-acceptance.md`, `_arbeid/active-risk.md`
  - alle `*.md` i `_arkitektur/` og `spec/`
- Systemprompt er **hardkodet mot prosjektet «Kontrollrom»** (juridisk app). Invariantlisten dekker Del 8, norsk UI, 44px touch-targets, OCR-regler, juridisk svarkontrakt. (linje 107-168, eksplisitt sitert.)
  - **For Kontrollrom selv er denne invariantlisten kanonisk og kan ikke overstyres** uten godkjenning fra kanonisk arkitektur-kilde.
  - **For andre prosjekter** (f.eks. Kortreist) er listen ikke relevant; den genererer rapporter med uvedkommende kontroll. Observert i denne sesjonen som «rapportert», ikke som systemfeil.

### /sjef (`~/.claude/commands/sjef.md`) — verifisert

- Autonom orkestrator. Ingen mellomrapport. Stopper ved første FAIL. (eksplisitt i kilden, linje 6, 18.)
- Inputformat: JSON-planfil. (kilde, linje 9.)
  ```json
  {"tasks":[{"id":"T01","ordre_path":"ordrer/T01.md","verify_command":"..."}]}
  ```
- Per task: leser ordre-fil, spawner `general-purpose` subagent med ordrefilens innhold som prompt, kjører `verify_command`, logger til `~/Projects/Repertoaret/audit/sjef-build.jsonl`. (linje 10-15.)
- Loggformat: `{"ts","task_id","status":"PASS|FAIL","verify_exit"}`. (linje 14-15.)

### Min rolle (Claude Code) er bundet av (CLAUDE.md):

- **Regel 2**: pre-flight Argus før Write/Edit som berører arkitektur, datamodell, API, auth, lagring, avhengigheter, jobber, deploy, irreversible ops, eller brukers løsningsforslag.
- **Regel 3**: leveransesjekk Argus før jeg skriver leveringsrapport, hvis sesjonen har endret filer.
- **Exit-logikk**: RØDT = ikke implementer; ett rettelsesforsøk; ellers blokker og rapporter.
- **Output-filter (Regel 1)**: alle leveringsrapporter på fast format. Ingen menyvalg, ingen ja/nei-spørsmål, ingen prosess-narrasjon.

---

## 2. Hva spesifikasjonen MÅ inneholde

Argus' `pre_task`-gate godkjenner kun planer som har:

1. **Mål** — én setning, observerbart resultat
2. **Ikke-mål** — eksplisitt det som ligger utenfor
3. **Scope** — komponenter/moduler som berøres
4. **Berørte filer** — full liste med absolutte/relative paths
5. **Faser/subfaser** — sekvensiell dekomponering
6. **Akseptkriterier** — objektive, testbare betingelser per fase
7. **Tester/evidens** — hva slags evidens som beviser hvert kriterium
8. **Risiko** — kjente feilmoduser + mottiltak
9. **Stoppregler** — hva som skal abortere jobben

Mangler ett av punktene → Argus gir RØDT på `pre_task` og /sjef rekker aldri å starte task 1.

---

## 3. Hva ordrefilen per task MÅ inneholde

Hver `ordre_path`-fil er **det eneste jeg får som prompt** når /sjef spawner subagenten. Ingen sesjonshistorikk, ingen forklaring. Derfor må ordren være selvstendig og inneholde:

- **Input**: hvilke filer/kilder/parametre den skal lese
- **Output**: eksakte deliverables (filnavn, struktur, format)
- **Hvilke filer som skal opprettes/endres** med full path
- **Scope-lås**: «ikke utvid utover N rader/funksjoner/endepunkter»
- **Evidenskrav**: f.eks. «hvis Brreg returnerer 404, skriv `ikke funnet` — ikke gjett»
- **Selv-verifisering**: hvilken kommando jeg kan kjøre lokalt før jeg leverer
- **Argus-mål-streng**: nøyaktig samme `--mal "<...>"` som /sjef kommer til å bruke når verify kjører, slik at både pre-flight og leveransesjekk evalueres mot samme mål

---

## 4. Hva verify_command MÅ være

- **Faktisk oppførselssjekk**, ikke smoke test. Eksempler:
  - `grep -c '^### Rad' file.md | grep -q '^16$'` (struktur)
  - `curl -fsS https://… | jq -e '.slettet == true'` (eksternt faktum)
  - `pytest tests/test_T01.py -x` (kjørbar test)
  - `node scripts/verify-T01.js && diff -q expected.json out.json` (golden file)
- Returnere **exit 0 KUN** når kriteriet er fysisk oppfylt. Ikke 0 for «kompilerte» eller «kjørte uten exception».
- Være **idempotent** og **rask** (<30s). Hvis lang test kreves, gjør den til egen task.
- Ikke kreve interaktivitet.

---

## 5. Evidens-policy — må avtales på forhånd

Dagens session avdekket en evidens-konflikt: bruker aksepterte «URL per rad» som tilstrekkelig dokumentasjon; Argus krevde «inline rå JSON-respons per rad» og blokkerte. For å unngå dette må evidens-nivået stå i spesifikasjonen:

| Nivå | Innhold | Bruk |
|---|---|---|
| **E1** | URL til kilde + dato verifisert | Lett research-/oppslagsjobb |
| **E2** | Parsed datapoint per felt + URL | Standard datafangst |
| **E3** | Inline rå API-respons (JSON + HTTP-status + redirect-kjede) per felt | Audit-kritisk, regulatorisk leveranse |

Spec **må** velge nivå før task starter. Argus-mål-strengen må reflektere samme nivå, ellers blokkerer den selv om jeg traff brukerens spec.

---

## 6. Prosjekt-tilpasning av Argus

**For Kontrollrom-prosjektet selv:** Argus' invariantliste (linje 120-141 i `~/.claude/bin/argus`) er bindende. Den kan ikke overstyres uten kanonisk arkitektur-godkjenning. Dette avsnittet handler kun om andre prosjekter (Kortreist o.l.) der listen ikke er relevant.

**For andre prosjekter** observerer jeg at Argus-rapportene krydres med Kontrollrom-spesifikke regler som ikke gjelder. Dette løses gjennom mekanismer som allerede finnes i Argus, uten kode-endring:

1. Lag `_arbeid/active-task.md`, `_arbeid/active-acceptance.md`, `_arbeid/active-risk.md` i prosjektroot — Argus auto-context-laster disse og bruker dem som autoritativ kilde for hva som faktisk er aktivt arbeid.
2. Lag `spec/`-mappe med kanoniske spec-filer — Argus auto-context-laster alle `*.md` der. Det forskyver vurderingen mot prosjektets egen spec.
3. Skriv et rikt `--mal "..."`-argument per Argus-kall som eksplisitt forankrer mål i prosjektets egne kriterier.

**Ikke gjør** (mitt forslag, ikke bedt om — frittstående antakelse): kode-endring i `~/.claude/bin/argus` som legger til `--invariants <fil>`-flag for å overstyre SYSTEM_PROMPT. Dette ville krevd revisor-/eier-godkjenning av Argus-redesign, ligger utenfor scope for denne rapporten, og er ikke nødvendig hvis 1-3 over er på plass.

Inntil tiltak 1-2 er etablert per prosjekt, må jeg leve med at Argus-rapporter nevner irrelevante Kontrollrom-regler i ikke-Kontrollrom-kontekster — jeg leser gjennom støyet og henter ut det som faktisk gjelder prosjektet.

---

## 7. Forutsetninger for at /sjef kan kjøre uten avbrudd

- Tasks skal være **idempotente** — re-kjøring etter delvis feil skal gi samme resultat.
- Tasks skal ha **eksplisitte avhengigheter** — T02 leser fra T01s output, og det skal stå i ordren.
- Hver ordre skal kunne fullføres **uten å spørre bruker** (Sjef: «ingen spørsmål underveis»). Hvis jeg står fast, må jeg feile verify, ikke blokkere på input.
- Eksterne API-kall (Brreg, OpenAI, etc.) skal ha **kostnadsgrense** og **fallback** spesifisert i ordren.
- Hver task **må overlappe maks ett Argus pre-flight-trigger** (Regel 2). Hvis en task berører både datamodell OG avhengigheter OG deploy, splitt i flere tasks.

---

## 8. Leveranseflyt (slik jeg vil ha den)

```
[Bruker]
   │  beskriver problem/ønske
   ▼
[Planner-rolle]  ── lager kanonisk spec (§2) + invariants-fil (§6)
   │
   ▼  spec lever i  spec/   og   _arbeid/active-*.md
[Argus pre_task]  ── godkjenner planen mot §2
   │  GRØNT
   ▼
[Planner-rolle]  ── dekomponerer til planfil + ordrer (§3) + verify_commands (§4)
   │
   ▼
[/sjef <planfil>]  ── autonom kjøring
   │
   ▼  per task:
       1. ordre → meg som general-purpose subagent
       2. jeg utfører (med min egen pre_edit/post_edit-Argus per Regel 2/3)
       3. /sjef kjører verify_command
       4. PASS → neste task; FAIL → stopp, rapport
   │
   ▼  alle PASS
[Ferdigprodusert program]  ── deliverables på avtalt sted, evidens på nivå E1/E2/E3
```

---

## 9. Stopp-betingelser før jeg starter

Jeg skal **ikke** sette i gang byggjobb hvis ett av disse mangler. Da svarer jeg per Regel 1: `Blokkert: <hva mangler>. Trenger fra deg: <hva>.`

- [ ] Kanonisk spec oppfyller alle 9 punkter i §2
- [ ] Planfil er gyldig JSON i Sjef-format (§3, format fra `~/.claude/commands/sjef.md`)
- [ ] Hver ordre-fil oppfyller §3
- [ ] Hver `verify_command` er testbar per §4
- [ ] Evidens-nivå (E1/E2/E3) er valgt per task (§5)
- [ ] Prosjekt-invariants ligger i `_arbeid/active-*.md` og/eller `spec/` (§6)
- [ ] Eksterne API-kall har kostnadsgrense og fallback

---

## 10. Konkrete forbedringspunkter avdekket denne sesjonen

1. **Argus rapporterte RØDT på en datafangst-jobb** (aktørmatrise med Brreg-data) fordi evidens-nivået ikke var avtalt. Bruker aksepterte leveransen «som-er» og overstyrte. Bedre: spec skulle ha sagt E1 fra start.
2. **Argus' Kontrollrom-bias** kostet meg en hel runde med rettelse for å adressere V2 «scope creep» — som egentlig bare var en uenighet om hvordan «Godt Lokalt / DLVRY» skal telles (én rad eller tre). Bedre: spec skulle ha sagt «paraply = én rad med flere juridiske enheter som underfelt».
3. **Ingen `_arbeid/`- eller `spec/`-mappe i Kortreist** — Argus auto-context fant kun CLAUDE.md (global) og git log. Det gjør gate-vurderingen tynnere enn nødvendig. Anbefaler: opprett disse mappene per prosjekt.
4. **Jeg fikk «berik aktorer.md»** uten at filen fantes. Spec skulle ha sagt «opprett filen hvis den ikke finnes» eller «opprett først aktorer.md som ren kopi av grunnmatrise, deretter berik». Tvetydigheten kostet en runde med skjønn fra min side.

---

## 11. TL;DR

For å gå rent fra kanonisk spec til ferdig program trenger jeg **fem ting samlet før jeg starter**:

1. **Spec** som oppfyller Argus `pre_task` (§2 — 9 punkter)
2. **Planfil + ordrer** i Sjef-format (§3, §4)
3. **Valgt evidens-nivå** per task (§5 — E1/E2/E3)
4. **Prosjekt-invariants** i `_arbeid/`/`spec/` så Argus slutter å klage på Kontrollrom-regler (§6)
5. **Verify-commands** som måler oppførsel, ikke kompilering (§4)

Mangler ett — jeg svarer Blokkert. Får jeg alle fem — /sjef + jeg + Argus kan kjøre helt gjennom uten at bruker må gripe inn.
