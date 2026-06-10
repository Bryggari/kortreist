# WEB-T38 — Klasse-2-aksept per vare i kjøpsflyt (juridisk funn #17)
INPUT: forbrukerkjøpsloven §15(2) (opplyst avvik må aksepteres uttrykkelig per vare — generelle vilkår er ikke nok); juridisk N2; funcspec §4.2/§7; T06 (produktside), T10 (kurv). Vilkår §7.
OUTPUT: for klasse-2/«Reddet»-vare vises det konkrete avviket per vare, og kjøper aksepterer **uttrykkelig** dette avviket i kjøpsflyten (ved legg-i-kurv eller i kasse), ikke via generelle vilkår. Aksept logges på ordrelinjen.
OPPRETT/ENDRE: apps/web/app/vare/[parti_id]/page.tsx (avviks-visning), apps/web/app/kurv/page.tsx eller checkout (aksept-kontroll), apps/web/lib/ordre.ts (logg aksept per linje), scripts/verify-WEB-T38.js.
SCOPE-LÅS: KUN avviks-visning + uttrykkelig aksept + logging. IKKE prising, IKKE ny klasse-logikk (klasser fra base).
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T38.js: klasse-2-vare krever eksplisitt aksept av opplyst avvik før kjøp; aksept logges per ordrelinje; klasse-1-vare krever ikke aksept. Exit 0 kun hvis alle.
ARGUS-MÅL: "Klasse-2-avvik aksepteres uttrykkelig per vare i kjøpsflyten og logges på ordrelinjen (fkjl. §15)"
