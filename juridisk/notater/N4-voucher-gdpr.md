# N4 — Voucher-kvalifisering: GDPR art. 22, DPIA og inntektsopplysninger

**Status:** UTKAST — til juristgjennomgang. Grunnlag for leveransen `B1_GDPR_voucher_notat.md`.

## Konklusjon

1. **Art. 22 utløses** hvis kvalifiseringen avgjøres uten reell menneskelig medvirkning. Avslag på voucher påvirker en vanskeligstilt søker «i betydelig grad» (tilgang til subsidiert mat). Lovlig vei: uttrykkelig samtykke (art. 22(2)(c)) **pluss** garantiene i art. 22(3) — reell menneskelig inngripen, rett til å uttrykke synspunkt, rett til å bestride. Enklere vei: legg et **menneske med reell beslutningsmyndighet i løkken fra start** — da er avgjørelsen ikke «utelukkende basert på automatisert behandling», og art. 22 kommer ikke til anvendelse. Anbefalt design: menneske-i-løkken.
2. **DPIA er påkrevd før lansering.** Behandlingen treffer flere av kriteriene bak Datatilsynets art. 35(4)-liste samtidig: evaluering/poengsetting av økonomisk situasjon, sårbare registrerte, og avgjørelse om den registrerte skal få et tilbud/en ytelse. Også uten eksakt listetreff: to eller flere av Artikkel 29-gruppens ni kriterier indikerer DPIA-plikt, og her foreligger minst tre.
3. **Inntektsopplysninger er ikke art. 9-kategori**, men regnes som «svært personlige» i DPIA-sammenheng («opplysninger om privatøkonomi», Datatilsynets høy-risiko-veileder). Behandlingen skal minimeres hardt: lagre **kvalifiseringsresultat** (kvalifisert ja/nei + gyldighetsperiode), ikke dokumentasjonen.

## Begrunnelse med kildeankre

- **Art. 22(1)** (pol-utskrift, KILDELOGG rad 1): forbud mot avgjørelse «utelukkende basert på automatisert behandling … som har rettsvirkning for eller på tilsvarende måte i betydelig grad påvirker». Voucher-avslag for en person som søker økonomisk støtte til mat ligger klart i «betydelig grad»-sjiktet; motsatt konklusjon krever begrunnelse jurist må stå inne for.
- **Art. 22(2)(c) + (3)**: unntak ved uttrykkelig samtykke, men da med plikt til «egnede tiltak … i det minste retten til menneskelig inngripen fra den behandlingsansvarlige, til å uttrykke sine synspunkter og til å bestride avgjørelsen».
- **Datatilsynets art. 22-veileder (21.03.2025, hentet 2026-06-10)**: «ei avgjerd er heilautomatisk når eit menneske ikkje har reell innverknad på ho» — proforma-godkjenning av maskinens innstilling teller ikke som menneske-i-løkken.
- **Art. 35(1) og (3)(a)**: DPIA «særlig nødvendig» ved «systematisk og omfattende vurdering av personlige aspekter … basert på automatisert behandling … som danner grunnlag for avgjørelser som … i betydelig grad påvirker». **Datatilsynets liste (27.07.2023)**: innsamling via tredjepart kombinert med sårbare registrerte/evaluering, og prediksjon av «økonomi», står på listen.
- **Minimering, art. 5(1)(c)**: design-konsekvens — inntektsdokumentasjon (skattemelding, NAV-vedtak e.l.) vises/verifiseres, men **lagres ikke**; det som lagres er flagget `kvalifisert` med utløpsdato. Jurist-ordrens premiss («lik pris i kassa, rabatt belastes stiftelsen, ikke vist som individpris») reduserer eksponeringen ytterligere og bør bekreftes som bindende designkrav.
- **Art. 22(4)-randsone**: inntekt er ikke art. 9, så forbudet mot art. 9-baserte automatiske avgjørelser slår ikke inn — men dersom kvalifiseringen indirekte avslører f.eks. helseforhold (uføretrygd), nærmer man seg art. 9 og terskelen skal behandles som høyere. Merkes [UAVKLART — krever jurist] for de konkrete kvalifiseringskildene.

## Designkrav som følger av analysen (til byggefasen)

1. Menneskelig saksbehandler fatter endelig avgjørelse; systemet innstiller.
2. Uttrykkelig samtykke innhentes før inntektsverifisering; kan trekkes.
3. Lagres: kvalifisert ja/nei, gyldighetsperiode, samtykke-tidsstempel. Lagres ikke: inntektstall, dokumenter.
4. Avslag kommuniseres med klagemulighet til menneske.
5. DPIA gjennomføres og dokumenteres FØR funksjonen bygges ferdig — mal i B1-leveransen.

## Usikkerhet

- Ingen rettspraksis i speilet om art. 22 på støtteordninger hos private (søk dokumentert i KILDELOGG).
- EDPB WP251 er endorsert, men ikke lest i fulltekst i denne økten (kun bekreftet på endorsed-listen) — B1-leveransen siterer den derfor kun via Datatilsynets fremstilling.
