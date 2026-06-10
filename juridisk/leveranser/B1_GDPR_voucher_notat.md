# B1-notat — GDPR-gjennomgang av veldedighetsarmen (voucher)

> **UTKAST — til juristgjennomgang.** **Dette notatet er en forutsetning for at voucher-funksjonen kan bygges.**
> Kravdekning: KRAVREGISTER.md rad D1–D6. Analyse: notater/N4-voucher-gdpr.md. Kilder: KILDELOGG.md.

## 0. Mekanikken som vurderes

Vanskeligstilte kjøpere kan få voucher/rabatt finansiert av en stiftelse. Lik pris i kassen for alle; rabatten belastes stiftelsen og vises ikke som individpris. Kvalifisering skjer ved samtykkebasert inntektsverifisering — ikke kredittsjekk, ikke automatisk individuell prissetting. (Jurist-ordren §8.)

## 1. Hovedkonklusjoner

1. **Art. 22 unngås helt med menneske-i-løkken** — anbefalt design. Hvis kvalifiseringen avgjøres maskinelt, utløses art. 22 (avgjørelsen påvirker en vanskeligstilt søker «i betydelig grad»), og dere må over på samtykke-unntaket med tilhørende garantier. Et menneske med **reell** beslutningsmyndighet (ikke proforma-godkjenning av maskinens innstilling — Datatilsynets ord) tar avgjørelsen → art. 22 kommer ikke til anvendelse. Klagemulighet til menneske skal finnes uansett.
2. **DPIA er påkrevd og skal være gjennomført før lansering.** Behandlingen treffer minst tre av kriteriene som utløser DPIA-plikt: evaluering av økonomisk situasjon, sårbare registrerte, og avgjørelse om tilgang til en ytelse. Flere punkter på Datatilsynets art. 35(4)-liste er direkte relevante (innsamling via tredjepart kombinert med sårbare registrerte/evaluering; prediksjon av økonomi).
3. **Inntektsopplysninger:** ikke en særlig kategori etter art. 9, men «svært personlige» i risikovurderings-forstand. Grunnlag for behandlingen: uttrykkelig samtykke (art. 6 nr. 1 a) — reelt frivillig fordi ytelsen er et gode søkeren selv oppsøker, og ordinært kjøp er fullt mulig uten. Minimering (art. 5 nr. 1 c) er det bærende kravet — se §4.
4. **Design-premissene i ordningen er personvernstyrker** og bør låses som bindende krav: lik pris i kassen (ingen synlig individprising → ingen eksponering i kjøpsflyten), rabatt belastes stiftelsen, ingen kredittsjekk.

## 2. Art. 22 — hva som kreves

- Forbudet (art. 22 nr. 1) gjelder avgjørelser «utelukkende basert på automatisert behandling» med rettsvirkning eller tilsvarende betydelig påvirkning. Tilgang til subsidiert mat for en person som har søkt fordi økonomien krever det, må regnes som betydelig påvirkning. Motsatt standpunkt bør ikke legges til grunn uten juristens uttrykkelige vurdering.
- **Vei A (anbefalt): menneske-i-løkken.** Saksbehandler hos Kortreist/stiftelsen ser søknaden og fatter avgjørelsen; systemet kan forberede og innstille. Mennesket må kunne overprøve i begge retninger. Da gjelder ikke art. 22, og informasjonsplikten i personvernerklæringen (art. 13 nr. 2 f) forblir «vi tar ingen automatiserte avgjørelser».
- **Vei B: helautomatisk med uttrykkelig samtykke** (art. 22 nr. 2 c). Krever i tillegg (nr. 3): rett til menneskelig inngripen, til å uttrykke synspunkter, til å bestride avgjørelsen — operasjonalisert som reell klageknapp med menneskelig behandling, samt forklaring av logikken (art. 13 nr. 2 f). Mer byggekost og mer risiko enn Vei A.

## 3. DPIA — påkrevd; slik gjennomføres den

DPIA-en skal foreligge **før** behandlingen starter (art. 35 nr. 1) og minst inneholde (art. 35 nr. 7):

1. **Systematisk beskrivelse** av behandlingen og formålene (bruk §0 + datakartet; angi datakilder for inntektsverifisering konkret).
2. **Nødvendighet og forholdsmessighet** (hvorfor inntektsverifisering, hvorfor ikke mindre inngripende alternativ — f.eks. egenerklæring med stikkprøver: skal vurderes eksplisitt).
3. **Risikovurdering** for de registrerte. Minst: stigmatisering ved eksponering av støttemottak; gjenidentifisering via `husholdning_ref`/ordredata (DATAKART-funn: mottak og bruk av støtte kan i dag leses ut av handelsdataene — må adresseres med tilgangsbegrensning); urettmessig avslag; funksjonskryp (at kvalifiseringsdata brukes til andre formål).
4. **Tiltak**: minimering (§4), tilgangsstyring (kun saksbehandlerrolle ser kvalifiseringsstatus; RLS-policy), sletterutiner, samtykkehåndtering, menneske-i-løkken, logging.

Rådfør med personvernombud hvis det finnes (det finnes ikke — dokumentert vurdering); ved restrisiko som forblir høy: forhåndsdrøftelse med Datatilsynet (art. 36).

## 4. Minimering og lagring (bindende designkrav)

| | Krav |
|---|---|
| Verifisering | Inntektsdokumentasjon **vises/kontrolleres, lagres aldri**. |
| Lagres | Kun: kvalifisert ja/nei, gyldighetsperiode, samtykke-tidsstempel, saksbehandler-ID. |
| Lagres ikke | Inntektstall, dokumenter, kilde-detaljer, begrunnelse med økonomiske detaljer. |
| Synlighet | Kvalifiseringsstatus vises aldri i kjøpsflyt, kvittering eller anmeldelser; lik pris i kassen. Tilgang kun for saksbehandlerrolle (RLS). |
| Varighet | Kvalifisering utløper automatisk (forslag: 6 mnd) og krever fornyet søknad; utløpte poster slettes. |
| Samtykke | Uttrykkelig, dokumentert, kan trekkes — trekking fjerner kvalifiseringen, ikke historiske kjøp. |

[UAVKLART — krever jurist: hvilke verifiseringskilder som er akseptable (skattemelding/NAV-vedtak vist manuelt vs. API-oppslag), og om noen av dem indirekte avslører helseforhold (uføretrygd) slik at art. 9-terskelen nærmes.]

## 5. Hva som må være på plass før bygging starter

1. DPIA gjennomført og godkjent (mal: §3).
2. Valg av Vei A (menneske-i-løkken) bekreftet — eller Vei B med alle garantier spesifisert.
3. Datamodell-endring: kvalifiseringsstatus i egen tabell med saksbehandler-RLS; `husholdning_ref`-eksponering i ordredata lukket.
4. Samtykketekst og søknadsflyt skrevet og juridisk godkjent.
5. Personvernerklæringen §9 oppdatert (automatiserte avgjørelser-avsnittet hvis Vei B velges).
