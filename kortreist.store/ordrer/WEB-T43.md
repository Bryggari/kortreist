# WEB-T43 — E-post-ordrebekreftelse på varig medium (juridisk funn #11)
INPUT: angrerettloven §18 (bekreftelse på varig medium — lenke til nettside er ikke nok); FAKTA.md avvik 3; T11/T12/T13 (ordreflyt). EU/EØS-datajurisdiksjon (§8.2).
OUTPUT: ved fullført/betalt ordre sendes bekreftelse på **varig medium** (e-post) med ordredetaljer: varer, pris inkl. mva, selger-av-rekord per linje, angrerett-status/angreskjema der relevant (T35), hente-/leveringsinfo. **E-postadapter i `@kortreist/core`** (leverandør-agnostisk, EU/EØS-leverandør); idempotent (én bekreftelse per ordre).
OPPRETT/ENDRE: packages/core/epost/{type,adapter}.ts, apps/web/app/api/ordre/bekreftelse/route.ts (server-only), kobling fra ordre-betalt (T12/T13), scripts/verify-WEB-T43.js.
SCOPE-LÅS: KUN ordrebekreftelse-e-post. IKKE nyhetsbrev (T23), IKKE markedsføring. Adapter kan være simulert/loggbar i dev til ekte leverandør er valgt — verify treffer fanget utgående melding. Bak samme adapter-mønster som Vipps (byttbar).
EVIDENSKRAV: E3 (lovkrav varig medium + idempotens).
SELV-VERIFISERING: verify-WEB-T43.js: fullført ordre genererer én bekreftelse på varig medium med påkrevde felt (vare/pris/mva/selger/angrerett/hente); dobbel trigger → én melding (idempotent); innhold matcher ordren. Exit 0 kun hvis alle.
ARGUS-MÅL: "Fullført ordre gir bekreftelse på varig medium (e-post) med alle påkrevde opplysninger, idempotent (angrl. §18)"
