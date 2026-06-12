# MOB-T14 — E2E sømløshet- + paritets-konformanse-rigg (stående regresjon)
INPUT: spec/07 (§P8); revisorrapport unison §7 (verify-mot-live-prinsipp); spec/06 §M10 (konformanse som akseptkriterium).
OUTPUT:
  - Paritets-test: samme seed → mobil-katalog og web `/butikk` viser samme produsenter/varer/priser/proveny (≥N varer sammenlignet felt-for-felt).
  - Sømløshets-test (§P5): agent (apps/json N2) → kurv → handoff åpner app på samme konto → totaler + gater identiske → simulert betaling fullføres. Måles som suksess, ikke anekdote.
  - Gate-paritet: hver server-gate (T35–T39) gir samme utfall i mobil-checkout som web.
  - F4-statisk: ingen mobil-skjerm reimplementerer atomisk RPC.
  - Riggen er stående regresjon (kjørbar i CI) + interessent-demo.
OPPRETT/ENDRE: scripts/verify-MOB-T14.js (+ ev. delt rigg-harness), scripts/verify-konformanse-mobil.js.
SCOPE-LÅS: KUN test/rigg. Endrer ikke app-kode (feil → egen fix-ordre).
EVIDENSKRAV: E3 (ende-til-ende, mot lokal stack).
SELV-VERIFISERING: verify-MOB-T14.js: paritet-diff app↔web = 0 avvik på sammenlignede felt; sømløshets-flyt grønn (ingen gjenskapt tilstand, ingen verdiavvik); gate-paritet grønn; F4-statisk grønn. Exit 0 kun hvis alle.
ARGUS-MÅL: "en stående rigg beviser app↔web-paritet på samme seed og hele agent→app→betal-flyten uten tilstandstap eller verdiavvik"
