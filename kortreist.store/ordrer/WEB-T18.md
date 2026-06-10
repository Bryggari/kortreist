# WEB-T18 — Presentasjonssider (/, /om, /for-bonder, /slik-fungerer-det) + Organization JSON-LD
INPUT: funksjonsspec §3.1; rapport §1/§20 (posisjon, motpart=midtledd); §1 ikke-mål.
OUTPUT: server-rendrede presentasjonssider: forside (posisjon matsvinn→ressurs, utvalgte partier, CTA), /om (konsept/verdikjede), /for-bonder (gratis/sparer tid/compliance, CTA bli produsent), /slik-fungerer-det (kjøper+henteflyt). Organization JSON-LD på forside.
OPPRETT/ENDRE: apps/web/app/page.tsx (erstatter midlertidig), apps/web/app/om/page.tsx, apps/web/app/for-bonder/page.tsx, apps/web/app/slik-fungerer-det/page.tsx, scripts/verify-WEB-T18.js.
SCOPE-LÅS: KUN presentasjonsinnhold. Ikke oversell statlig/forsknings-tilknytning (rapport §11). Ingen pris-først uten proveny.
EVIDENSKRAV: E2.
SELV-VERIFISERING: verify-WEB-T18.js: alle fire ruter curl-lesbare server-rendret; forside har Organization JSON-LD (validert); ingen påstand om statlig backing i tekst. Exit 0 kun hvis sidene SSR + JSON-LD validerer.
ARGUS-MÅL: "Presentasjonssidene er server-rendret med Organization JSON-LD og uten overselt statlig/forskningstilknytning"
