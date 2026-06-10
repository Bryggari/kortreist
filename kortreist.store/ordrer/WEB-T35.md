# WEB-T35 — Per-vare angrerett-status + merking (juridisk funn #12)
INPUT: angrerettloven §8(1)k / §22b; juridisk N1; kanon §5/§18.3 (`juridisk_status` jsonb, T31); funcspec §4.2; T06 (produktside), T11 (checkout). Vilkår §5 (ferskvare unntatt, lang holdbarhet med angrerett).
OUTPUT: angrerett-status avledet i `@kortreist/core` fra kategori (ferskvare-liste = unntatt) med valgfri parti-override i `juridisk_status` jsonb (T31). Vist som tydelig merke på produktside og i kasse: «Ingen angrerett — ferskvare» eller «14 dagers angrerett». Status bæres i ordreutkast/ordrelinje slik at bekreftelsen logger hva kjøper aksepterte.
OPPRETT/ENDRE: packages/core/validering (`angrerettStatus(kategori, override)`), apps/web/app/vare/[parti_id]/page.tsx (merke), apps/web/app/checkout/page.tsx (merke per linje), apps/web/lib/ordre.ts (bær status), scripts/verify-WEB-T35.js.
SCOPE-LÅS: KUN angrerett-avledning + merking + bæring i ordreutkast. IKKE refusjonslogikk, IKKE e-post (T43). Override i jsonb, ingen ny kolonne.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T35.js: ferskvare-kategori → «Ingen angrerett» på produktside + kasse; lang holdbarhet (honning/mel) → «14 dagers angrerett»; status bæres i ordreutkast per linje. Exit 0 kun hvis alle.
ARGUS-MÅL: "Angrerett-status avledes per vare (ferskvare unntatt, lang holdbarhet med angrerett), merkes på produktside og i kasse, og logges per ordrelinje (angrl. §8/§22)"
