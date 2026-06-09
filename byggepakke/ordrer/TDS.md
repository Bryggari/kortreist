# TDS — Design-system (tokens + primitiv-komponenter)
INPUT: spec/01-design-system.md, theme.ts, CLAUDE.md (epilepsi-trygg UX).
OUTPUT: tokenfil i bruk + primitiv-komponenter som alle skjermer komponeres av + lint-gate.
OPPRETT/ENDRE: theme.ts (kopier inn medfølgende), components/ui/{Knapp,Kort,Merkelapp,ListRad,SkjermSkall,Bunnfane,Historie,StatusMerke}.tsx, scripts/verify-design.js (kopier inn medfølgende), fonts (EBGaramond, Inter).
SCOPE-LÅS: kun design-system + primitiver. INGEN skjerm-/forretningslogikk. Hver primitiv leser KUN fra theme.ts — ingen hardkodede farger/størrelser. Ingen animasjon/overgang. Knapp: minHeight 44, primary = grønn fyll.
EVIDENSKRAV: E2.
SELV-VERIFISERING: `test -f theme.ts && node scripts/verify-design.js` — lint må gi exit 0 (ingen hardkodet hex, ingen animasjon, ingen rød, font ≥13, ≤1 primær/skjerm) over components/.
ARGUS-MÅL: "Design-system: theme.ts + primitiv-komponenter som kun leser tokens; lint-gate verify-design.js passerer over components/"