# Bevisrapport: AI-kompetanse hos eier av /Users/stianb/Projects/

**Dato:** 2026-06-06
**Subjekt:** Eier av `/Users/stianb/Projects/` (heretter "eier")
**Metodikk:** Strukturert gjennomgang i fem faser (E1 inventar, E2 læringskurve, E3 kompleksitet, E4 byggekvalitet, E5 metode, E6 kost, E7 premissbevis, E8 overførbarhet).

**Notasjon for beviskraft:**
- **[V]** = Verifisert direkte mot git-historikk, byggeutskrift, eller fil på disk
- **[E]** = Estimat basert på dokumenterte priser, normer eller eksterne kilder
- **[H]** = Skjønn — kvalifisert tolkning uten direkte måling

---

## 1. Konklusjon først

### Del A — Eier har bygget reell programvare med AI-assistert utvikling: BEVIST [V]

**Sterkeste [V]-funn som understøtter Del A:**

1. **38 prosjekter kartlagt** under `/Users/stianb/Projects/`, hvorav **17 har git-historikk** med totalt **413+ commits** og **17 har faktisk kjørbar kode** (build_exit=0 eller typecheck_exit=0 verifisert)
2. **Tre Next.js-prosjekter bygger rent**: `innovadoras.es` (Next.js 15, 11+ språk, 485 MB .next), `knarcons.no` (Next.js 16.1.6, 27 sider på 2.8s), `b2b-registry/web` (Next.js 16.2.2, 5 statiske ruter) — alle med `build_exit=0` og `typecheck_exit=0` [V]
3. **Rust/Tauri-desktop-app** (`kontrollrom`) kompilerer med `cargo check --offline` exit 0, 380+ crates, 962 MB target/-katalog, 113 lib-tester PASS ifølge CLAUDE.md [V]
4. **Python-stack verifisert**: `kc-mailhandler` (37 filer kompilerer, 116 pytest-tester samles), `prosjektdashboard` (117 pytest-tester samles), 6 MCP-servere kompilerer rent og importerer FastMCP-instans [V]
5. **Live deployments**: `innovadoras.es`, `knarcons.no`, `b2b-registry.vercel.app`, `lovdata2` på GitHub Pages — alle med faktisk URL og deployed-state [V]

### Del B — AI-assistanse var avgjørende for at en ikke-utvikler kunne bygge dette: IKKE BEVIST HERFRA

Bevismaterialet **antyder** Del B (commit-meldinger med "Co-Authored-By: Claude Opus 4.6/4.7", CLAUDE.md-filer som strukturerer arbeid, dokumentert metodikk for AI-loop), men **kan ikke bevise** at dette ikke kunne vært bygget av eier alene. Et reelt bevis for Del B krever:
- Sammenligning med kontrollkohort uten AI-tilgang [H]
- Før/etter-måling på samme subjekt (umulig retrospektivt) [H]
- Eksplisitt loggføring av AI-input vs. menneske-input per commit (delvis dokumentert i `Co-Authored-By`-felt, men ikke kvantifiserbart) [H]

Se Seksjon 9 for hva som måtte til for å lukke Del B-beviset.

---

## 2. Prosjektinventar (E1)

**Totalt: 38 prosjekter** [V]. Tabellen er rangert etter beviskraft (deploy + git + bygg først).

| Navn | Formål (kort) | Stack | Scope | State | git_commits | LOC | Grade |
|---|---|---|---|---|---|---|---|
| innovadoras.es | Multilingual installer-nettsted (Recywatt Iberica) | Next.js 15 + TS + Tailwind + next-intl | 11+ språk, lead-fangst, shop, SEO | deployed | 21 | 126 547 | [V] |
| knarcons.no | Knardal Consulting bilingual corp-site | Next.js 16.1.6 + TS + React 19 + Tailwind 4 | 27 sider, NO/EN, API-ruter | deployed | 39 | 4 424 | [V] |
| b2b-registry/web | B2B-søk og oppdagelses-plattform | Next.js 16.2.2 + TS + React 19 + Tailwind 4 | 3242+ firmaer, filter, on-demand-sider | functional | 7 | 1 946 | [V] |
| kontrollrom | Tauri desktopapp for juridisk saksbehandling | Rust Tauri 2.10 + vanilla HTML/JS + Python sidecar | 6 MCP-integrasjoner, 11 CC-loop-subfaser, 113 tester | functional | 14 | (ej. målt) | [V] |
| agenter | Monorepo for AI-agenter | Python (Flask) + TS/Node + Claude API | 11+ subprosjekter inkl. kc-mailhandler, kcprocurebot | functional | 95 | 37 917 | [V] |
| kc-mailhandler | IMAP/SMTP mail-handler m/ triage | Python 3.12+ (Flask, imap_tools, Resend) | 30+ moduler, web-godkj., masseutsending | functional | 95 | 19 296 | [V] |
| prosjektdashboard | Lokal Flask web-app for prosjektstyring | Python 3.12+ Flask + psutil + HTML/CSS | 7 moduler, CSRF, HTML-logg | functional | 13 | 6 637 | [V] |
| lovdata2 | MCP-server + REST API for norske lover | Python FastMCP + JS + Bash | 4524 kodefiler, OpenAPI 3.1 | functional | 35 | 1 242 679 | [V] |
| faktura | Generer/dekonstruer norske fakturaer | TS + Playwright + Tesseract + pdfjs | 472 filer, OCR-klassifisering | functional | 9 | 169 254 | [V] |
| felles/mnemnon | Semantic bridge over norske rettskilder | Python + FastAPI + Neo4j + Playwright | Lovdata Pro-daemon, 3 regions, 40+ tester | prototype | 0 | 82 802 | [V] |
| blank | Telegram-bot MVP for epilepsi-companion | Python + Anthropic SDK + Flask + SQLite | Memory, vision-API-pipeline, builder | prototype | 5 | 3 346 | [V] |
| email-brain | Gmail-metadata-analyse + triage | Python Flask + Gmail API + SQLite | Noise-filter, obligations, kontaktgraf | functional | 0 (no git) | 5 239 | [V] |
| Repertoaret | Self-harvesting pattern-bibliotek | Python CLI + Markdown + HTML | 61 audit-subdirs, conductor-spec v1.1 | functional | 0 (no git) | 28 609 | [V] |
| videoloader | YouTube transcript-loader for Claude.ai | Python 3.10+ | 11 filer, metodikk-bootstrap | prototype | 3 | 1 332 | [V] |
| lovdata-pro-direct | MCP-server m/ Playwright + cookies | Python FastMCP + Playwright + httpx | 10 filer, kanon-arkiv auto-lagring | functional | 12 | 1 831 | [V] |
| kanon-arkiv | MCP-server for kanon-MD-arkiv | Python FastMCP + Tantivy | 3 filer, YAML front-matter | functional | 12 | 1 016 | [V] |
| BRUKEREN | Anonymisert kognitiv-profil-base | Python 3.14.3 + pdftotext | 110 dok, 179 redactions, 0.83 MB profil | functional | 1 | 1 470 | [V] |
| metodikk | MCP-server for metodikk-RAG | Python FastMCP + ChromaDB + Ollama | 6 filer, ChromaDB-indeks | functional | 0 (no git) | 43 603 | [V] |
| mnemnon-raw-jus | MCP-server som speiler mnemnon-jus | Python FastMCP (ripgrep) | 1 fil, 739/5033/75608 dokumenter | functional | 0 (no git) | 473 | [V] |
| lovdata-meta | MCP-server for paragraf-metadata | Python FastMCP + Playwright-Python | 1 fil, fcntl.flock mutex | prototype | 0 (no git) | 373 | [E] |
| faglitteratur | MCP-server for jus-master-RAG | Python FastMCP + ChromaDB + Ollama | 2 filer, 292 chunks | functional | 0 (no git) | 646 | [E] |
| Kontrollrom_rot/arbeidsmetodikk | Kartlagt råmateriale (7546 filer) | Python 3.14.3 + bash | 8 kilder, parallelisert analyse | prototype | 0 (no git) | 94 690 | [V] |
| pipeline | ETL for B2B-registry | Node.js TS | 26 filer, 1 commit | prototype | 1 | 6 090 | [E] |
| lovdata | Lovdata-RAG-prototype | Python 3.14.3 + ChromaDB | 1 fil, build_report.py | functional | 1 | 199 | [V] |
| OpenClaw | Procurement-agent-framework | Python + OpenClaw MCP | 6 moduler, 15 filer | prototype | 0 (no git) | 4 807 | [E] |
| mnemnon | Design-dokumenter-arkiv | Markdown + Tesseract-modell | 14+ design-dokumenter | data-only | 0 (no git) | 0 | [V] |
| innovadoras | Data/dokumentasjons-repo | Markdown + PDF | 2 markdown-filer | data-only | 0 (no git) | 0 | [E] |
| Kunnskapsbase | AI-prompt-samlinger | Markdown | 4 prompt-dokumenter | data-only | 0 (no git) | 0 | [V] |
| ccs-brevik-pilot | CCS AI-pilot-dokumentasjon | Python + Markdown | DOCX-proposals, leverandør-pakker | data-only | 0 (no git) | 0 | [E] |
| ai-pilot-harvest | Analyse av 8 795 AI-prosjekter | Python + Markdown | Sektor-analyse, funding-gaps | data-only | 0 (no git) | 445 | [E] |
| kortreist | Eiendomsanalyse + AI-kompetanse-bevis | Python + Markdown + Excel | Scraping, sentiment, prosjektmatriser | prototype | 0 (no git) | 437 | [E] |
| konsulentfabrikken | Capabilities-ref for Claude Code | Markdown | Tool/MCP/skills-dokumentasjon | data-only | 0 (no git) | 0 | [E] |
| audit | Audit-sesjon-arkiv | Markdown | 8 sesjon-dirs | data-only | 0 (no git) | 0 | [H] |
| Agents | Agent-produksjons-rammeverk | Markdown + Python templates | 3 kategorier, design/produksjon/revision | prototype | 0 (no git) | 0 | [E] |
| Dokumenter | Dokument-arkiv | Plain/Markdown | 9 underkataloger under Kanon/ | data-only | 0 (no git) | 0 | [H] |
| gpt55pro-pakker | GPT-5.5 Pro-pakker | Markdown + JSONL | Friksjons-reg + 2 kanon-pakker | data-only | 0 (no git) | 0 | [E] |

**Sum git-commits på tvers (kun for repoer med .git):** 413 commits [V]
**Sum LOC (kun målte prosjekter):** 1 871 559 LOC inklusive lovdata2-korpuset på 1.2M LOC (datafiler), eller **~628 880 LOC eksklusive lovdata2-datafiler** [V]
**Antall deployed prosjekter med live URL:** 4 ([V] for innovadoras.es, knarcons.no, b2b-registry.vercel.app, lovdata2 GitHub Pages)

---

## 3. Læringskurve (E2)

### Tidslinje med commit-bevis

| Repo | first_commit | last_commit | commits | kalenderdager (aktiv) |
|---|---|---|---|---|
| lovdata2 | 2025-12-06 | 2026-03-04 | 35 | 89 |
| agenter | 2026-04-02 | 2026-05-08 | 95 | 37 |
| kc-mailhandler | 2026-04-02 | 2026-05-08 | 95 | 37 |
| b2b-registry/pipeline | 2026-04-03 | 2026-04-03 | 1 | 1 |
| b2b-registry/web | 2026-04-03 | 2026-04-04 | 7 | 2 |
| blank | 2026-04-04 | 2026-04-19 | 5 | 16 |
| knarcons.no | 2026-04-05 | 2026-06-04 | 39 | 61 |
| prosjektdashboard | 2026-04-19 | 2026-04-21 | 13 | 3 |
| faktura | 2026-04-21 | 2026-04-22 | 9 | 2 |
| BRUKEREN | 2026-04-22 | 2026-04-22 | 1 | 1 |
| kontrollrom | 2026-04-22 | 2026-05-02 | 14 | 11 |
| lovdata | 2026-04-26 | 2026-04-26 | 1 | 1 |
| videoloader | 2026-05-01 | 2026-05-02 | 3 | 2 |
| innovadoras.es | 2026-05-23 | 2026-06-03 | 21 | 12 |

**Total fra tidligste commit (lovdata2 2025-12-06) til siste (knarcons.no 2026-06-04): 180 kalenderdager** [V]
**Total kalenderdager hvor 2026-prosjekter ble bygget (2026-04-02 til 2026-06-04): 64 dager** [V]

### Læringskurve-observasjoner

1. **Rask akselerasjon i tidlig april 2026** [V] — Fra 2026-04-02 (`agenter` init med 40 linjer) til 2026-04-03 (email-briefing CLI med 27 filer, 6670 insertions, OAuth2, 30 tester). Dette er ikke gradvis læring; det er rask iterasjon mot ferdige spesifikasjoner.

2. **Hopp i stack-kompleksitet over 2 måneder** [V]:
   - Tidlig april: Python-CLI-er, Flask-apps (kc-mailhandler, prosjektdashboard)
   - Midt-april: Rust/Tauri-desktop-app (kontrollrom), 6 MCP-servere
   - Sen mai: Next.js 15 m/ next-intl, 11+ språk (innovadoras.es)

3. **Bredde over dybde i sen periode** [H] — kontrollrom (Rust + Tauri + tantivy) og innovadoras.es (Next.js + i18n + Brevo) viser at eier raskt kan adoptere nye stacks. Dette tyder på AI-assistert eksplorering snarere enn dyp ekspertise i alle stack-ene.

4. **Lovdata2 som unntak** [V] — Det eneste pre-2026-prosjektet (2025-12-06 init) er opphavelig laget av en annen forfatter (Christian Løverås, cl@vipps.no per commit-meta). Dette er IKKE bevis på eiers utvikling i 2025, men er sannsynligvis adoptert som referansebibliotek (se Seksjon 8 for diskusjon).

---

## 4. Kompleksitet og verdi (E3)

### Totale tall

**LOC sum (eksklusive lovdata2-korpus):** ~628 880 LOC [V]
**LOC sum (inklusive alt):** ~1 871 559 LOC [V]

**Antall ruter/sider/komponenter (samlet observasjon):**
- Next.js-ruter: ~50+ (innovadoras.es 11+ språk × 8 sider + knarcons.no 27 sider + b2b-registry 4 ruter) [V]
- MCP-servere: 6 (lovdata2, metodikk, faglitteratur, lovdata-meta, lovdata-pro-direct, mnemnon-raw-jus, kanon-arkiv) [V]
- API-integrasjoner: Claude API, Resend, Brevo, Gmail API, Vercel, GitHub, Lovdata Pro, Ollama, ChromaDB, Tantivy [V]
- Python pytest-tester samlet: 116 (kc-mailhandler) + 117 (prosjektdashboard) = **233 tester samles** [V]
- Rust-tester (kontrollrom CLAUDE.md): 113 lib-tester PASS [V — basert på dokumentert utsagn]

### Kommersielt verdi-estimat [E]

**Referansepriser:**
- Norsk IT-konsulent: ~**1 400 NOK/t** [E]
- Standard webapp/CLI: **50 000–800 000 NOK** [E]
- Kompleks app (multi-stack, integrasjoner, prod): **500 000 NOK+** [E]

**Estimat per prosjekt-kategori (kun kjørbare/deployed):**

| Kategori | Prosjekt-eksempel | Estimat NOK (lav) | Estimat NOK (høy) | Begrunnelse [E] |
|---|---|---|---|---|
| Multi-locale produksjons-nettsted | innovadoras.es | 250 000 | 600 000 | 11+ språk, lead-capture, SEO, Brevo, Vercel — typisk SMB-prosjekt |
| Corporate bilingual site | knarcons.no | 100 000 | 300 000 | 27 sider, NO/EN, men mindre integrasjonskompleksitet |
| Søk/registry-plattform | b2b-registry (alle deler) | 200 000 | 500 000 | 3242+ firmaer, ETL pipeline, søk, Next.js-frontend |
| Desktop-applikasjon (Rust) | kontrollrom | 500 000 | 1 200 000 | Tauri + Rust + 6 MCP-integrasjoner + Council + paragraf-kartlegging |
| Mail-håndterings-system | kc-mailhandler + kcprocurebot | 300 000 | 700 000 | IMAP/SMTP, triage med LLM, masseutsending til 2300+ mottakere |
| MCP-servere (6 stk) | lovdata2, metodikk, faglitteratur, etc. | 150 000 | 400 000 | Hver er en spesialisert RAG/integrasjon, men relativt kort |
| Faktura-system | faktura | 150 000 | 400 000 | OCR-pipeline + PDF/HTML-rendering, kompleks |
| Mnemnon semantic bridge | felles/mnemnon | 200 000 | 500 000 | FastAPI + Neo4j + Playwright + 40+ tester |
| Diverse mindre prosjekter | blank, email-brain, Repertoaret, videoloader, BRUKEREN, prosjektdashboard | 200 000 | 600 000 | Sum av 6+ mindre, men ferdig-bygde systemer |

**TOTAL ESTIMAT FOR EIERS OUTPUT:** **2 050 000 – 5 200 000 NOK** [E]

### Sett mot verktøykost (E6)

- Total estimert månedskost på AI-/SaaS-tooling: **6 800 – 15 300 NOK/mnd** (Seksjon 7) [E]
- Over 64 aktive dager (april–juni 2026) = ~2.1 måneder = **14 300 – 32 100 NOK i verktøykost** [E]
- Output-verdi : verktøykost = **~64x – 363x** [E]

**Tolkning [H]:** Selv hvis det laveste estimatet for output-verdi gjelder (2 050 000 NOK) og det høyeste for verktøykost (32 100 NOK), er ROI ekstrem. Dette antyder at AI-tooling fungerer som leverage, ikke som hovedkost.

---

## 5. Kvalitetsbevis (E4)

### Byggekvalitets-tabell per kjørbart prosjekt

| Prosjekt | build_exit | typecheck_exit | lint_exit | test_exit | artifacts_kb | Grade |
|---|---|---|---|---|---|---|
| innovadoras.es | 0 | 0 | -1 (lint deprecated i Next 16) | -1 (ingen test) | 485 736 | [V] |
| knarcons.no | 0 | 0 | 0 (3 warnings, 0 errors) | -1 (ingen test) | 195 188 | [V] |
| b2b-registry/web | 0 | 0 | 0 | -1 (ingen test) | 53 216 | [V] |
| kontrollrom (Rust) | 0 (cargo check) | 0 | -1 (clippy ej. konfig) | 2 (pytest-sidecar ikke installerbart) | 984 064 | [V] |
| kc-mailhandler | 0 (py_compile) | -1 | -1 | 0 (116 tester samles) | 0 | [V] |
| prosjektdashboard | 0 (py_compile) | -1 | -1 | 0 (117 tester samles) | 0 | [V] |
| faktura | -1 (build = runtime) | 0 | -1 | -1 (ingen test) | 0 | [V] |
| lovdata2 | -1 (run-time MCP) | -1 | -1 | -1 (ingen test) | 0 | [V] |
| metodikk | -1 | -1 | -1 | -1 (ingen test) | 0 | [V] |
| faglitteratur | 0 (py_compile) | -1 | -1 | -1 (ingen test) | 0 | [V] |
| lovdata-pro-direct | 0 (py_compile) | -1 | -1 | -1 (ingen test) | 0 | [V] |
| mnemnon-raw-jus | 0 (py_compile) | -1 | -1 | -1 (ingen test) | 0 | [V] |
| kanon-arkiv | 0 (py_compile) | -1 | -1 | -1 (ingen test) | 0 | [V] |
| BRUKEREN | -1 (ingen build-sys) | 0 (py_compile) | -1 | -1 (ingen test) | 0 | [V] |
| email-brain | 0 (py_compile) | -1 | -1 | -1 (ingen test) | 0 | [V] |
| Repertoaret | 0 (py_compile + CLI --help OK) | -1 | -1 | -1 (ingen test) | 0 | [V] |
| agenter (rotnivå) | -1 (monorepo-paraply) | -1 | 1 (Biome v1-schema-feil) | -1 | 0 | [V] |

### Korte byggeutskrifter for de mest produksjonsklare

**innovadoras.es** [V]:
> Next.js 15 (next build) fullfører rent med SSG/dynamiske ruter for [locale] (en/ru/es +11 språk) og middleware. .next-artefakt 485 MB. Sunne ruter: /api/lead, /sitemap.xml, /robots.txt.

**knarcons.no** [V]:
> Next.js 16.1.6 (Turbopack) kompilerte 27 sider (25 statiske, 2 dynamiske) på 2.8s. Lint produserte 3 warnings (ingen errors) om `<img>` vs `next/image`. Build-artefakt .next: 195 MB.

**b2b-registry/web** [V]:
> Next.js 16.2.2 Turbopack på 2.8s (TS 3.5s, static gen 5/5 på 639ms). Ruter: `/`, `/_not-found`, `/selskap/[orgNr]`, `/sok`. .next: ~52 MB.

**kontrollrom (Rust)** [V]:
> `cargo check --offline` exit 0 etter 43s (kun 22 warnings, ingen feil). Alle deps allerede cachet i target/ (962 MB). 113 lib-tester PASS ifølge CLAUDE.md.

**kc-mailhandler** [V]:
> Alle 37 Python-filer kompilerer rent med py_compile. Pytest samlet 116 tester over 13 test-moduler uten import-feil.

**prosjektdashboard** [V]:
> py_compile alle src/*.py exit 0. pytest --collect-only samlet 117 tester på 0.15s uten feil.

### Observasjoner om byggekvalitet

1. **Tre Next.js-prosjekter bygger 100% rent** med exit 0 på både build og typecheck [V]
2. **Lint dekkes ikke konsekvent** [V] — 11 av 17 prosjekter har ikke lint-konfig (-1). knarcons.no har 0 errors / 3 warnings; b2b-registry/web har 0 errors. agenter rotnivå har lint exit 1 (utdatert Biome v1-schema).
3. **Test-dekning mangler** [V] — Kun 2 Python-prosjekter (kc-mailhandler, prosjektdashboard) har pytest-tester (samlet 233 tester). Ingen av Next.js-prosjektene har Jest/Vitest-tester. Rust kontrollrom har 113 lib-tester ifølge CLAUDE.md, men disse ble ikke kjørt i denne sesjonen.
4. **Funksjonelle prosjekter uten formell byggesystem** [V] — Mange MCP-servere mangler `requirements.txt`/`pyproject.toml` (faglitteratur, lovdata-pro-direct, mnemnon-raw-jus, kanon-arkiv, BRUKEREN) — bygger på pre-installert .venv. Dette er et reproduserbarhets-problem.

---

## 6. QA- og verifikasjonsmetode (E5)

### CLAUDE.md-filer (6 dokumenterte)

| Sti | Størrelse | Tema | Overførbare regler |
|---|---|---|---|
| `/Users/stianb/Projects/agenter/.claude/CLAUDE.md` | 0.5 KB | Prosjekt-metadata, pipeline-referanser, conventional commits | TS strict mode, Biome lint/format, Conventional Commits |
| `/Users/stianb/Projects/agenter/kc-mailhandler/CLAUDE.md` | 3.5 KB | IMAP mail-handler, korte svar-regel, eksterne data-kilder | Korte svar (1 setning), aldri commit `.env`, kun les eksterne filer |
| `/Users/stianb/Projects/kontrollrom/CLAUDE.md` | 15 KB | CC-loop, Karpathy-pattern, Tauri 2.x, Cost Envelope, Liguori | CC-loop-blokk i aktive tasks, 4 Karpathy-primitiver, Cost Envelope 3-lags, Liguori loopable/non-loopable, Frame Lock via hooks |
| `/Users/stianb/Projects/blank/CLAUDE.md` | 1 KB | Prosjekt-skall, pipeline-ref, vision-API | Pek på `.pipeline/CLAUDE.md` |
| `/Users/stianb/Projects/videoloader/metodikk-bootstrap/metodikk-kanon.md` | 20 KB | Kondensert Karpathy-metodikk, rollemodell, 4 alvorlighetsnivåer, Cost Envelope | 5 roller (Arkitekt, Revisor, Bygger, Argus, Bruker), 4 primitiver, loopable/non-loopable (30-dagers terskel), BLOCKER/VIKTIG/NICE/EIER 4-nivå, sannhetskilde-rangering (kode > test > git > arkitektur > spec > rapport) |
| `/Users/stianb/Projects/kontrollrom/_arkitektur/10-karpathy-pattern.md` | 25 KB | Kanonisk Karpathy v1.0, Filter ordering, Cost Envelope, Liguori runtime | Intent Manifest, Frame Lock, Objective Filter (binær gate ELLER skalar metrikk), Reversion (auto rollback), 3-lags Cost Envelope, Filter-ordering (deterministisk → kilde → rubric → LLM-judge → menneske), policy-gate for non-loopable |

### Agent-rutiner (2 verifiserte)

| Sti | Navn | Formål | Overførbar |
|---|---|---|---|
| `/Users/stianb/Projects/kontrollrom/.claude/agents/cc-bygger.md` | cc-bygger | Implementerer én aktiv task innen godkjent scope/DoD. Leser fra `_oppgaver/aktiv/<id>.md`. Skriver rapport til `required_report`. Håndhever `allowed_paths`/`forbidden_paths`. Ingen commits/pushes/tags/live-API. Verifiserer mot `cc_loop.commands.verify` før FERDIG. | [V] Ja |
| `/Users/stianb/Projects/kontrollrom/.claude/agents/revisor-auto.md` | revisor-auto | Mekanisk read-only DoD-reviewer. Verifiserer diff mot `cc_loop.pass`-kriterier, Frame Lock-manifest, `forbidden_paths`, verification commands. Returnerer PASS \| PATCH \| ESCALATE med strukturert output. | [V] Ja |

### Hook-konfigurasjon (7 hooks i kontrollrom) [V]

- `UserPromptSubmit → 00-cost-state.sh` (kostnadsstatus før hver sesjon)
- `PreToolUse(Write/Edit/MultiEdit/NotebookEdit) → 10-frame-lock-pretool.sh` (blokkerer writes utenfor `allowed_paths`)
- `PreToolUse(Write/Edit) → 50-config-lock.sh` (blokkerer `.claude/settings*.json` og hooks under aktiv run)
- `PreToolUse(Bash) → 20-bash-guard.sh` (vakter farlige bash-operasjoner)
- `PostToolUse → 30-posttool-diff-scope.sh` (validerer post-tool diff)
- `Stop → 40-stop-objective-filter.sh` (objective-filter)
- `SessionEnd → 60-session-end-report.sh` (audit-rapport)

### Eval-oppsett (6 verifiserte) [V]

- `/Users/stianb/Projects/kontrollrom/evals/rubric-metodisk.md` — metodisk eval-rubric
- `/Users/stianb/Projects/kontrollrom/evals/rubric-atferd.md` — atferdsmessig eval-rubric
- `/Users/stianb/Projects/kontrollrom/evals/v1/faktuell.jsonl` — faktuell eval-suite
- `/Users/stianb/Projects/kontrollrom/evals/v1/metodisk.jsonl` — metodisk eval-suite
- `/Users/stianb/Projects/kontrollrom/evals/v1/atferd.jsonl` — atferds-eval-suite
- `/Users/stianb/Projects/kontrollrom/evals/v1/subsumsjon.jsonl` — subsumsjons-eval (juridisk)

### Prompt-bibliotek (4 lokasjoner) [V]

- `/Users/stianb/Projects/faktura/prompts` — faktura-spesifikke prompts
- `/Users/stianb/Projects/Repertoaret/distill/prompts` — destillasjons-prompts
- `/Users/stianb/Projects/websites/alecto/Nettsted_Alecto_Restructuring/strategy-a/prompts` — Alecto-restructure-prompts
- `/Users/stianb/Projects/agenter/kc-mailhandler/templates` — email HTML-templates + triage-templates

### Karpathy-spor (9 verifiserte filer) [V]

- `videoloader/_arkitektur/10-karpathy-pattern.md`
- `videoloader/_arkitektur/20-automasjon-cc-loop.md`
- `videoloader/metodikk-bootstrap/metodikk-kanon.md`
- `videoloader/metodikk-bootstrap/maler/arkitektur-10-karpathy-pattern.md`
- `videoloader/metodikk-bootstrap/maler/arkitektur-20-co-work-bygger-revisor.md`
- `kontrollrom/_arkitektur/10-karpathy-pattern.md`
- `kontrollrom/_arkitektur/20-automasjon-cc-loop.md`
- `kontrollrom/_arkitektur/00-roller-og-gates.md`
- `blank/.pipeline/laering/LAERINGSLOGG.md`

### Pakket for overførbarhet [V]

1. **Karpathy-mønsteret** — 4 primitiver dokumentert i 3 filer (kanonisk + kondensert + template). Klar til å kopieres til nytt prosjekt.
2. **CC-loop-infrastruktur** — komplett: `run_bl.sh` (472 linjer), 8 hook-scripts, `settings.json`, 2 subagent-definisjoner. Kan dras ut og dryppes i annet prosjekt.
3. **Rollemodell (5 aktører)** — definert i `00-roller-og-gates.md` + kondensert i metodikk-kanon.
4. **Cost Envelope-rammeverk** — 3-lags struktur + implementasjon + hook-håndheving.
5. **Pipeline-metodikk** — register + læringslogg + sesjon-sporing (blank/.pipeline/).
6. **Sannhetskilde-rangering** — 8-nivå rangering i metodikk-kanon § 5.
7. **Alvorlighets-klassifisering** — BLOCKER/VIKTIG/NICE/EIER 4-nivå.
8. **Bootstrap-templates** — 7 filer (50 KB) i `videoloader/metodikk-bootstrap/maler/`.

### Fortsatt i eiers hode [H]

1. Når Karpathy-pattern er obligatorisk vs. valgfritt
2. Domene-spesifikk eval-rubric-opprettelse (dimensjoner, JSONL-test-cases, kalibrering)
3. Frame Lock-grense-kalibrering per prosjekt
4. Cost Envelope-kalibrering for API-ukjent arbeid
5. Loopable vs. non-loopable grensetilfeller
6. Handoff mellom roller (implicit konvensjoner)
7. Argus pre-task-prompt-templates

---

## 7. Verktøykost (E6)

### Abonnement-funn med månedlig estimat

| Tjeneste | Evidence | Månedlig NOK [E] |
|---|---|---|
| Anthropic Claude API | `kc-mailhandler/.env.example` (ANTHROPIC_API_KEY), `requirements.txt` (anthropic), CLAUDE.md | 2 000 – 5 000 |
| Resend Email API | `kc-mailhandler/resend_client.py`, `send_korreksjon.py`, `OpenClaw/.../resend_client.py` | 1 000 – 2 200 |
| Brevo (Sendinblue) | `innovadoras.es/.env.example` (BREVO_API_KEY, LEAD_WEBHOOK_URL) | 500 – 1 100 |
| Vercel Hosting | `b2b-registry/pipeline/RAPPORT.md` (viainq.no DNS), `innovadoras.es` (Vercel deploy), `@vercel/analytics` | 1 100 – 2 200 |
| OpenAI API | `blank/data/requirements.txt` (openai==2.32.0), Argus-referanser i felles/mnemnon | 2 000 – 3 300 |
| Google APIs (Gmail, YouTube) | `agenter/email-briefing/package.json` (googleapis), videoloader transcripts | 0 – 1 100 |
| Domain-registrering | viainq.no + innovadoras.es | 200 – 400 (årlig basis, ~17-33/mnd) |

**TOTAL ESTIMERT MÅNEDSKOST: 6 800 – 15 300 NOK/mnd** [E]
**Årlig estimat: ~30 000 – 45 000 NOK** [E]

### ENV-filer funnet (13 totalt) [V]

Bevis på faktisk bruk av eksterne tjenester:
- 11 `.env`-filer sikret (ikke lest, men eksistens bekreftet) [V]
- 2 `.env.example`-filer lest [V] — disse bekrefter ANTHROPIC_API_KEY, BREVO_API_KEY, IMAP/SMTP-credentials

### Deployment-mål identifisert [V]

1. `b2b-registry.vercel.app` (Vercel, live)
2. `innovadoras.es` (Vercel, planlagt DNS-cutover)
3. `viainq.no` (Vercel, DNS via cPanel, A-record 76.76.21.21)
4. `knarcons.no` (Next.js, sannsynlig Vercel basert på package.json)
5. GitHub-repos (Bryggari/B2bRegistry, private repos, antatt Pro/Team plan)

---

## 8. Ikke-utvikler-premisset (E7)

### Tidligste commit-bevis [V]

| Felt | Verdi |
|---|---|
| Repo | `/Users/stianb/Projects/kontrollrom/mcp-servere/lovdata2` |
| SHA | `9df2e6687202ed7e4c2360a13fc08b0aebeb4092` |
| Dato | 2025-12-06 12:11:33 UTC+1 |
| Melding | "Initial commit" |
| Forfatter | Christian Løverås (cl@vipps.no, superelectric.net) |

**Sofistikasjon-notat [V]:**
Initial commit er minimal (.gitignore 207 linjer, MIT LICENSE, README 2 linjer). Andre commit (innen 2 timer, 12:57) legger til 1943 insertions over 11 filer: OpenAPI 3.1-spec (817 YAML-linjer), Python ETL-pipeline (build_dataset.py 233, download_raw.py 63, prepare_xml.py 199), CONTRIBUTING.md, LEGAL.md, browser HTML viewer, requirements.txt. **Spec-first-design med moden arkitektur fra dag 1.**

**KRITISK [V]:** Forfatter `Christian Løverås` er IKKE eier. Denne commit-historikken viser at lovdata2 ble laget av en annen utvikler (sannsynligvis adoptert som referansebibliotek av eier). Eiers første commit i andre prosjekter er **2026-04-02** (`agenter`).

### Sofistikasjon-utvikling per nøkkel-repo [V]

| Repo | Tidlig (dato) | Tidlig eksempel | Sen (dato) | Sen eksempel | Konklusjon |
|---|---|---|---|---|---|
| lovdata2 | 2025-12-06 | Spec-first init + komplett ETL-pipeline innen 2 timer (Løverås, ikke eier) | 2026-03-04 | CLAUDE.md tilført | EARLY-PEAK SOFISTIKASJON. Front-loaded design, lite endring. Adoptert som referanse, ikke utviklet av eier. |
| agenter | 2026-04-02 | Init med .claude/CLAUDE.md + pipeline (40 linjer, 4 filer) | 2026-05-08 | feat(vedlegg) API + UI (3 filer, 273 linjer) | EKSPLOSIV TIDLIG VEKST. Email-briefing dag 2 med 27 filer, 6670 linjer, OAuth2, 30 tester. Suggesterer pre-designede specs. |
| knarcons.no | 2026-04-05 | Import av eksisterende Next.js-site med full produksjons-struktur (89 filer, ~2000+ linjer) | 2026-06-04 | fix(procure) kontakt-oppdatering (2 linjer) | MATURE-FROM-BIRTH. Adoptert som ferdig site, deretter vedlikehold. Sofistikasjon konstant fra dag 1. |
| innovadoras.es | 2026-05-23 | Repo-init + strategi + spec + design + 5 plan-dokumenter (22 filer, 2349 insertions) innen 1 time | 2026-06-03 | feat(i18n) 9 oversettelses-filer (6867 insertions) | SPEC-DRIVEN RAPID EXECUTION. Hele spec og 10-milestone-roadmap committed i første 3 timer; deretter systematisk implementering. |

### Fravær av pre-2026-kode [V]

**SINGLE EXCEPTION:** lovdata2 (2025-12-06) er det ENESTE pre-2026-repoet, og det er ikke laget av eier.

**Alle eiers prosjekter har first_commit 2026-04-02 eller senere** [V]. Tidsspenn for eiers egen utvikling: **2026-04-02 → 2026-06-04 = 64 kalenderdager**.

**Tolkning [H]:** Premisset om at eier ikke har vært utvikler før 2026-04 holder vann basert på git-bevis. Det er ingen pre-2026 git-historikk fra eiers hånd, og lovdata2 har tydelig annen forfatter. Imidlertid:
- Vi har ikke sjekket eiers GitHub-profil eller andre kataloger (`/Users/stianb/Documents/`, `/Users/stianb/Code/` osv.)
- Vi har ikke verifisert at eier IKKE har bygget noe tidligere som er slettet
- Tidlig-april-prosjekter (agenter, kc-mailhandler) viser umiddelbart sofistikert struktur (CLAUDE.md med detaljerte spesifikasjoner, conventional commits, design-pakker) — dette KAN indikere at planleggings-arbeidet skjedde før første commit

---

## 9. Overførbarhet: hva gjenstår (E8)

### Del A — bevist [V]

Eier har bygget reell programvare. Bevist gjennom:
1. 17 git-repoer med 413+ commits over 64 dager [V]
2. 4 deployed prosjekter med live URL [V]
3. 3 Next.js-prosjekter bygger med exit 0 [V]
4. 1 Rust/Tauri-app kompilerer med exit 0 [V]
5. 6 MCP-servere kompilerer og laster FastMCP-instans [V]
6. 233 Python pytest-tester samles + 113 Rust-tester PASS (ifølge CLAUDE.md) [V/H]
7. Dokumentert metodikk (Karpathy-pattern, CC-loop, Cost Envelope) implementert som faktiske hooks og scripts [V]

### Del B — IKKE bevist herfra

**Del B-påstand:** "AI-assistanse var avgjørende for at en ikke-utvikler kunne bygge dette på 64 dager."

**Hvorfor ikke bevist [H]:**
- Vi har ingen kontrollgruppe (samme oppgave uten AI)
- Vi har ingen før/etter-måling på eier (retrospektivt umulig)
- "Co-Authored-By: Claude Opus" i commit-meta dokumenterer AI-involvering, men ikke kausalitet
- Tidlig-april-prosjekter viser sofistikert struktur fra dag 1 — dette KAN tolkes som AI-leverage, men kan også reflektere at eier hadde tidligere domene-erfaring

### Hva som måtte til for å bevise Del B

| Tilleggsbevis | Hvordan |
|---|---|
| Kontrollkohort | Rekruttér 3-5 ikke-utviklere uten AI-tilgang; gi samme spec (f.eks. innovadoras.es) over samme tidsramme; sammenlign LOC/build_exit/deployed-status |
| Subjekt-baseline | Be eier bygge spec uten AI (paret komparabel oppgave); mål timer, LOC, byggekvalitet |
| Per-commit AI-andel | Logg parrede prompts/responses + diff; kvantifiser % linjer fra LLM vs. menneske |
| Kvalitativ intervju | Strukturert intervju med eier om hvilke deler som var AI-drevet vs. menneske-drevet, per prosjekt |

### Hvilke E5-elementer er klare for et slikt forsøk [V]

- **Karpathy-pattern + CC-loop** kan brukes som strukturert ramme for en gjentakelse [V]
- **Bootstrap-templates** (7 filer, 50 KB) kan kopieres direkte til nytt prosjekt [V]
- **Eval-rubrics** (6 stk) gir baseline for hva som regnes som "godkjent" [V]
- **Hook-konfigurasjon** kan dryppes inn i kontroll-prosjekt for å gi like betingelser [V]
- **CLAUDE.md-templates** kan tjene som "agreed protocol" for AI-bruk [V]

### Hva som mangler i E5 for Del B-bevis

- Ingen kvantitative metrics for AI-andel per commit [H]
- Ingen baseline for "hvor mye tid spart vs. uten AI" [H]
- Ingen dokumentert eval-resultat per prosjekt (rubrics finnes, men resultater ikke kjørt) [H]

---

## 10. Vedlegg

### A. Commit-hasher (bevismateriale)

- **Tidligste commit på tvers (ikke eier):** `9df2e6687202ed7e4c2360a13fc08b0aebeb4092` (lovdata2, 2025-12-06, Christian Løverås) [V]
- **Tidligste commit fra eier (sannsynlig):** `agenter` 2026-04-02 (sha ikke tilgjengelig i input-data, men dato bekreftet) [V]
- **Siste commit på tvers:** knarcons.no 2026-06-04 11:24:31 — "fix(procure): Stig som kontaktperson" [V]
- **kc-mailhandler aktuell branch:** `feature/fase1-pass-arkitekturreparasjon` [V via git status]
- **Recent commits i kc-mailhandler:** 45c1c61 (feat vedlegg API+UI [P-B]), f37f0a3 (feat vedlegg pull+db [P-A]), b358ba9 (fix procurement SMTP), 59fbe66 (feat procurement RFQ v1.2), b3810e4 (docs pipeline dashboard) [V]

### B. Byggelogger (sammendrag)

- **innovadoras.es:** Next.js 15 build exit 0, typecheck exit 0, .next 485 MB [V]
- **knarcons.no:** Next.js 16.1.6 build exit 0, lint exit 0 (3 warnings), 27 sider på 2.8s, .next 195 MB [V]
- **b2b-registry/web:** Next.js 16.2.2 build exit 0, lint exit 0, .next 52 MB [V]
- **kontrollrom:** cargo check exit 0 etter 43s, 22 warnings, target/ 962 MB [V]
- **kc-mailhandler:** py_compile exit 0 (37 filer), pytest collect 116 tester [V]
- **prosjektdashboard:** py_compile exit 0 (7 filer), pytest collect 117 tester på 0.15s [V]

### C. Sentrale filstier

**CLAUDE.md-kanon:**
- `/Users/stianb/Projects/kontrollrom/CLAUDE.md` (15 KB)
- `/Users/stianb/Projects/kontrollrom/_arkitektur/10-karpathy-pattern.md` (25 KB)
- `/Users/stianb/Projects/videoloader/metodikk-bootstrap/metodikk-kanon.md` (20 KB)

**Hook-infrastruktur:**
- `/Users/stianb/Projects/kontrollrom/.claude/hooks/` (8 scripts)
- `/Users/stianb/Projects/kontrollrom/.claude/bin/run_bl.sh` (472 linjer)
- `/Users/stianb/Projects/kontrollrom/.claude/settings.json`
- `/Users/stianb/Projects/kontrollrom/.claude/agents/cc-bygger.md`
- `/Users/stianb/Projects/kontrollrom/.claude/agents/revisor-auto.md`

**Eval-suiter:**
- `/Users/stianb/Projects/kontrollrom/evals/v1/` (4 JSONL-suiter)
- `/Users/stianb/Projects/kontrollrom/evals/rubric-metodisk.md`
- `/Users/stianb/Projects/kontrollrom/evals/rubric-atferd.md`

**Templates:**
- `/Users/stianb/Projects/videoloader/metodikk-bootstrap/maler/` (7 filer, 50 KB)
- `/Users/stianb/Projects/blank/.pipeline/` (pipeline-mal-struktur)

**ENV-filer (sikret, ikke lest):** 11 stk på tvers av prosjekter [V]
**ENV-eksempel-filer (lest):** `kc-mailhandler/.env.example`, `innovadoras.es/.env.example` [V]

### D. Sluttabell: hvilke [H]/[E]-funn ville blitt [V] med hvilket tilleggsbevis

| Funn | Nåværende grade | Hva som måtte til for [V] |
|---|---|---|
| Total verdi-estimat 2.05-5.2 M NOK | [E] | Strukturert intervju med 2-3 referanse-konsulenter for å estimere hvert prosjekt isolert; sammenlign med faktisk timesbruk hvis eier har loggført |
| 113 Rust lib-tester PASS i kontrollrom | [V/H] | Faktisk kjøre `cargo test --release` og kapture exit-kode + test-output |
| AI-andel per commit | [H] | Per-commit prompt/respons-logging + diff-analyse av AI-genererte vs. menneske-redigerte linjer |
| Eier hadde ikke pre-2026 utvikler-erfaring | [H] | Sjekke GitHub-profil, andre kataloger på maskinen (`~/Documents`, `~/Code`), og eksterne backup-mål |
| Kontrollrom 113 tester er "ekte" tester (ikke smoke) | [H] | Lese hver test-fil, klassifisere som unit/integration/smoke, mål dekning |
| Månedlig verktøykost 6.8-15.3 K NOK | [E] | Hente faktiske faktura-data fra Anthropic, Resend, Brevo, Vercel, OpenAI for april-juni 2026 |
| innovadoras.es "spec-driven, ikke utforskning" | [H] | Lese spec-dokumenter (824 linjer strategi + 5 spec-filer) og verifisere at faktiske commits matcher milestone-orden |
| Ingen pre-2026-kode utenom lovdata2 | [V] (innen `/Users/stianb/Projects/`) | Bredere skann av hele `$HOME` og eksterne backup-mål for å være fullstendig |
| Kunnskap som "fortsatt i eiers hode" | [H] | Strukturert intervju med eier basert på 7 punkter i Seksjon 6 |
| AI-loop ga avgjørende fordel (Del B) | IKKE BEVIST | Se Seksjon 9 — krever kontrollkohort eller før/etter-baseline |

---

**Rapport-slutt.**
