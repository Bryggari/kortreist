# WEB-T51 — 8B-konformanse-rigg (akseptkriterium for maskinflaten)
INPUT: spec/06 §M10 (8B-mission); kanon §19; lokal modell via **Ollama** (~7–8B) drevet gjennom agent-runner (OpenClaw e.l.); lese-/handlingsflate T48/T49 (+ MCP T50, bilder T52).
OUTPUT: konformanse-rigg som kjører en lokal ~8B-modell gjennom **hele flyten mot apps/json**: bla → resolve → riktig vare → riktig mengde → quote → checkout → bekreft (simulert betaling), inkl. å gi ordre om bilde-nedlasting etter å ha lest metadata (§M5b). Måler **suksessrate uten hallusinasjon / feil mengde eller vare** over et definert oppgavesett. Kontroll-kontrast: samme oppgave mot et klient-rendret oppsett (meny.no-lignende) skal **feile** — beviser at det er flaten som bærer. Stående regresjon + interessent-demo.
OPPRETT/ENDRE: scripts/verify-WEB-T51.js (konformanse-runner mot Ollama), test-oppgavesett, rapport-output, scripts/verify-design.js (n/a). 
SCOPE-LÅS: KUN måling/rigg. IKKE endre flaten (funn → egne fikser). Kjør mot sandkasse/lokal stack, aldri prod.
EVIDENSKRAV: E3 (empirisk gulv).
SELV-VERIFISERING: verify-WEB-T51.js: 8B fullfører oppgavesettet over avtalt suksessterskel; ingen hallusinerte priser/varer; riktig mengde/enhet; bilde-nedlasting utført etter metadata-lesing; kontroll-CSR-oppsett feiler. Exit 0 kun hvis terskel nådd + kontroll feiler.
ARGUS-MÅL: "En lokal 8B-modell fullfører hele kjøpsflyten mot apps/json feilfritt over terskel; et klient-rendret kontrolloppsett feiler — empirisk bevis på at terskelen er senket til 8B"
