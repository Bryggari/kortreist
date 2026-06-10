# WEB-T44 — Nedslagsfelt-cookie: klassifisering + ev. samtykke (juridisk funn #10)
INPUT: ekomloven §3-15; Datatilsynet-veileder 03.04.2025; BESLUTNINGSLISTE #5/#10 (cookie-beslutning låst: ingen banner nå, revurder ved nedslagsfelt-cookie/analytics); T26 (region-cookie); personvern.md §7.
OUTPUT: korrekt håndtering av nedslagsfelt-cookien: dokumentér klassifisering (strengt nødvendig vs. samtykkepliktig — funksjonell preferanse-kapsel er IKKE autoritativt avklart som strengt nødvendig). Hvis ikke entydig strengt nødvendig → **samtykke før setting** + personvern §7 oppdatert. Default: ingen samtykkepliktige kapsler uten samtykkeløsning.
OPPRETT/ENDRE: apps/web/src/lib/region-cookie.ts (klassifiserings-merknad + ev. samtykke-guard), apps/web/components (minimal samtykke-UI KUN hvis påkrevd), juridisk-merknad i personvern §7, scripts/verify-WEB-T44.js.
SCOPE-LÅS: KUN nedslagsfelt-cookie-klassifisering + ev. samtykke. IKKE generell cookie-banner (ingen andre kapsler finnes), IKKE analytics.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T44.js: nedslagsfelt-cookie settes enten (a) uten samtykke med dokumentert «strengt nødvendig»-begrunnelse, eller (b) først etter samtykke; ingen andre kapsler settes; personvern §7 samsvarer med faktisk oppførsel. Exit 0 kun hvis konsistent.
ARGUS-MÅL: "Nedslagsfelt-cookie er korrekt klassifisert; samtykke kreves hvis ikke strengt nødvendig; ingen andre kapsler settes (ekomloven §3-15)"
