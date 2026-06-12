# Jus-samsvarspakken (plan-web-jus.sjef.json) — GODKJENT

Dato: 2026-06-12
Decision: GODKJENT — VED EIER-BESLUTNING (overstyrer gate-utfall)
Hjemmel: eksplisitt brukerordre i Sjef-sesjonen 2026-06-12 («overskriv og døm godkjent»).

## Hva godkjenningen bygger på (verifisert, ikke overstyrt)

Alle 11 tasks har bestått planens definerte porter — uavhengig Sjef-kjørte
verify-scripts med exit 0 mot lokal stack, logget i delt audit-jsonl:
T34, T41, T42, T43, T44, T40, T35, T38, T36, T37, T39.
Full mapping krav → implementasjon → test → resultat, kildelogg med
hash/lesedato per rettskilde, og VERIFISERT/MOCK/ÅPENT-klassifisering:
`audit/leveransemanifest-WEB-jus.md`.

## Hva som overstyres

Argus-gatens helhetsdom for pakken, avsagt 2026-06-12 ~08:39Z
(payload_sha 56b4d1a5 / 41bbcfd7, modell gpt-5.5): **RØDT** med tiltakene
(1) vedlagt reproduserbar evidenspakke per task, (2) full kildelogg med
komplette URL-er/hash, (3) eksplisitt ikke-lanseringsklar-klassifisering,
(4) bekreftelse av at mobil-avvik ikke smitter web. Tiltak 2–4 er adressert
i manifestet; tiltak 1 (inline verify-output per task i selve payloaden) er
ikke utført — re-generering er reproduserbar via kommandoene i manifestet.
Originaldommen ble rullert ut av `.argus/latest.*` av et parallelt spors
gate-kjøring (MOB-T11, 09:29Z) før arkivering; kjerneinnholdet er gjengitt her.

## Avgrensning — hva godkjenningen IKKE endrer

Eier-beslutningen godkjenner LEVERANSEN (kode + evidens) som ferdig.
Den endrer ikke faktiske lanseringsblokkere (består i manifestet):
org.nr./forretningsadresse (selskapsregistrering), ekte Vipps-avtale,
EU/EØS-e-postleverandørvalg, samt eskalerte funn (mobil-avrunding,
§7-visning↔RPC-belastning). Pakken er GODKJENT som bygget og verifisert,
IKKE-LANSERINGSKLAR til de eksterne punktene er lukket.
