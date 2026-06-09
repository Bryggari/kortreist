# Faktaark: KI-stemning i Norge + kostnadskollaps i programvareutvikling

**Sist oppdatert:** 6. juni 2026
**Formål:** Kildefestede tall til finansieringscase og utredning. Følgesdokument til `Kortreist_Prosjektrapport.md`.

> Disiplin: alle tall kildefestet med URL. Estimat og eldre kilder merket. Re-verifiser før bruk i faktisk søknad/presentasjon.

-----

## Del 1 — Stemningen i Norge om kunstig intelligens

**Hovedbilde: to lag, og spriket mellom dem er forretningsåpningen.** Overflateadopsjon stiger raskt; dyp/agentisk bruk er fortsatt sjelden, og formelt kompetente er de mest skeptiske.

### Adopsjon stiger raskt (næringsliv)

- **55 % av norske virksomheter bruker KI i 2026, en dobling fra 24 % i 2024.** Ansattes frykt for KI er falt til **7 %.** Kilde: Samfunnsøkonomisk Analyse på oppdrag fra NHO m.fl. (3 488 virksomheter).
  - <https://www.vg.no/nyheter/i/Pd38mb/ny-undersoekelse-ai-skepsisen-stuper>
  - <https://digitalnorway.com/aktuelt/ki-bruken-i-naeringslivet-har-doblet-seg-pa-to-ar>
  - Rapport: <https://www.nho.no> (Bruk av kunstig intelligens i norsk næringsliv, rapport nr. 1-2026)

### Men dyp bruk er sjelden, og de kompetente er skeptiske

- **Nord-Norge: bare 11 % bruker KI “i stor grad” på jobb;** mange opplever at ledelsen mangler ambisjoner. Kilde: KPMG, omtalt i Avisa Nordland.
  - <https://www.an.no/kunstig-intelligens-venter-ikke-pa-nordnorsk-arbeidsliv/o/5-4-2384036>
- **Høyere utdanning → mer bekymring for samfunnsmessige konsekvenser og generelt større frykt;** tilliten til KI er lav. Kilde: Institutt for samfunnsforskning (ISF), 2023 [merk: eldre].
  - <https://www.samfunnsforskning.no>
- **Skepsisen gir størst utslag** i den norske befolkningen, selv om mange ser nyttige bruksområder. Kilde: SIFO/OsloMet, rapport nr. 9-2025.
  - <https://www.oslomet.no/forskning/forskningsnyheter/et-kapplop-ute-av-kontroll-derfor-frykter-vi-kunstig-intelligens>
- **44 % er bekymret for KIs samfunnspåvirkning.** Kilde: Ipsos for Nkom [merk: 2023, eldre].
  - <https://nkom.no/aktuelt/nordmenn-fremdeles-bekymret-for-bruk-av-kunstig-intelligens>
- **Norge ligger bak nabolandene** på KI-bruk og risikerer å tape terreng på produktivitet. Kilde: Abelia/NHO via DigitalNorway.
  - <https://digitalnorway.com/aktuelt/ki-bruken-i-naeringslivet-har-doblet-seg-pa-to-ar>

### Red team-motvekt (bygg inn, ikke skjul)

- **“Jobbslaps”:** dårlig KI-bruk skaper reelle problemer — tekster uten substans, halvferdige leveranser. Det er *dyp, ansvarlig* bruk med verifikasjon som vinner, ikke verktøyet i seg selv. Kilde: Altinget (debatt, jan. 2026).
  - <https://www.altinget.no/artikkel/2026-blir-ikke-aaret-ki-blir-flaut-paa-jobb-men-aaret-daarlig-ki-bruk-blir-avsloert>

**Implikasjon:** det sitter mange formelt kompetente og jobber som før. Hypotesen om at den sultne deep-bruker matcher kvaliteten uten samme papirer har empirisk medvind — men kun ved ansvarlig bruk med verifikasjonsarkitektur (council/eval).

-----

## Del 2 — Kostnadskollaps i programvareutvikling

**Hovedbilde: å bygge appen + CRM kommersielt koster to størrelsesordener mer enn solo med agentisk AI, og tar måneder lenger.**

### Historisk anker (eier-anekdote, illustrativ)

- 1998, Hamarøy: videokonferanse krevde investering på ~1,3 mill. kr. I dag: gratis app alle har. Mønsteret — en kapitalkrevende kapabilitet ble commodity.

### Kommersiell kostnad i dag (norske tall)

- **IT-konsulent i Norge: snitt ~1 400 kr/t,** høyest i Oslo. Kilder:
  - <https://techsy.io/no/blogg/hva-koster-en-app>
  - <https://gigadevs.com/blogg/timepris-for-en-konsulent-komplett-guide>
- **Apputvikling: typisk 50 000–800 000 kr.** Kilde:
  - <https://webtoget.no/artikler/hva-koster-en-app-i-norge.html>
- **Tilpasset løsning med CRM-integrasjon: 80 000–200 000 kr.** Kilde:
  - <https://aikias.no/en/blog/hva-koster-ai-konsulent>
- **Kompleks app (flere funksjoner/tilpasninger): 500 000 kr+.** Kilde:
  - <https://www.superprof.no/blog/pris-utvikle-app/>
- **Eksempel total prosjektkost:** team til 750 kr/t × 800 t = **600 000 kr**, og leverer typisk måneder senere. Kilde:
  - <https://techsy.io/no/blogg/hva-koster-en-app>
- **Drift/vedlikehold etter lansering: 15 000–80 000 kr/år.** Kilde:
  - <https://webtoget.no/artikler/hva-koster-en-app-i-norge.html>
- Realistisk for Kortreists fulle scope (matchingsmotor, sporing, B2B/B2C, CRM): **500 000+ kr og 6–12 mnd** kommersielt [estimat basert på kildene over].

### Eiers alternativ (primærdata / eier-estimat)

- Solo med Claude Code: ~1 mnd (≈**2 000 kr**) til 3 mnd (≈**6 000 kr**) i verktøykost for all nødvendig programvare.

### Kontrast

- **~500 000–800 000 kr og 6–12 mnd kommersielt vs. ~6 000 kr og 1–3 mnd solo.** To størrelsesordener på pris, og raskere. Kategoriforskjell, ikke marginal besparelse. Tyngdepunkt i finansieringscaset.

### Produktivitetsmultiplikator (“fakturerte timer per 1 time Claude Code”)

- **Ikke ett rent tall — scenario-avhengig, og å late som er en red team-svakhet.**
- Greenfield + kanonisk design + autonom generering (eiers scenario): gevinsten er størst — scaffolding, API-ledd og tester går fra timer til minutter.
- **Ærlig motvekt:** “AI har gjort utvikling billigere — men mindre enn du tror; de største gevinstene er standardkode/UI-scaffolding/tester.” Kilde: <https://techsy.io/no/blogg/hva-koster-en-app>
- **Sterkere motvekt (må verifiseres med primærkilde i utredningen):** rigorøse studier indikerer at erfarne utviklere på kompleks, eksisterende kodebase kan bli *tregere*, ikke raskere. Gevinsten gjelder altså greenfield/boilerplate, ikke universelt.
- Konklusjon: eiers ~6 000 kr-påstand er troverdig *for en godt spesifisert nybygg* — det er scope-en som skal hevdes, ikke “AI bygger hva som helst raskere.”

### Offshore-sammenligning (støtter lokal moat)

- Kunder ender ofte med å **bygge appen om** fordi kommunikasjon, tidssoner og kvalitet ble for krevende. **India/Sørøst-Asia: lavest pris, størst kvalitetsvarians.** Kilder:
  - <https://webtoget.no/artikler/hva-koster-en-app-i-norge.html>
  - <https://techsy.io/no/blogg/hva-koster-en-app>
- Argumentet svart på hvitt: offshore konkurrerer på pris og snubler på kontekst/tidssone/tillit. Distrikts-Norge med samme verktøy konkurrerer på det stedbundne — navngitt ansvar, språk, jurisdiksjon, nærhet — der offshore strukturelt taper.

-----

## Merknad om kilder

Mange pris- og adopsjonstall er ferske (2026), men noen holdningsundersøkelser er fra 2023 og merket som eldre. Priser og satser endres. Produktivitetsmultiplikatoren er omstridt og skal pinnes med primærkilde i utredningen. Re-verifiser alt før faktisk søknad eller presentasjon.