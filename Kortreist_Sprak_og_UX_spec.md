# Kortreist — Språk & UX-spec (research-grunnlag)

Status: **forslag til godkjenning**. Ingen kode/seed skrevet. Bygges først etter at språk + omfang er låst.
Kilder: dyrket.no, meny.no, oda.com, coop.no (norsk); crowdfarming.com, goodeggs.com, barn2door.com, localline.co, openfoodnetwork.org, marketwagon.com, misfitsmarket.com, oddbox.co.uk, toogoodtogo.com (internasjonalt).

---

## 1. Språksett (norsk butikkspråk — det kunder gjenkjenner)

Forankret i Oda/Meny/dyrket. Dette er settet du skal godkjenne.

### Navigasjon
| Element | Ord | Kilde |
|---|---|---|
| Butikkfane (erstatter «Katalog») | **Handle** | oda.com «Handle etter kategori» |
| Overskrift over kategorilisten | **Kategorier** | oda.com |

### Handlekurv-flyt
| Funksjon | Ord | Kilde |
|---|---|---|
| Knapp på vare | **Legg i handlekurv** | oda.com / dyrket.no |
| Kurvens navn | **Handlekurv** | oda.com (`/cart`) |
| Til betaling | **Til kassen** | norsk netthandel-standard |
| Tilbake til butikk | **Fortsett å handle** | oda.com |

### Vareside
| Seksjon | Etikett | Kilde |
|---|---|---|
| Beskrivelse | **Om produktet** | oda.com |
| Næringsinnhold | **Næringsinnhold pr. 100 g** | oda.com |
| — rader | Energi (kJ/kcal) · Fett · *hvorav mettede fettsyrer* · Karbohydrater · *hvorav sukkerarter* · Protein · Salt | oda.com (myndighets-merkestandard) |
| Opprinnelse | **Opprinnelse** (Norge / region) | oda.com |
| Produsent | **Produsent** (gårdsnavn + «Les mer om gården») | dyrket.no |
| Allergener | **Allergener** | oda.com |
| Ingredienser | **Ingredienser** | oda.com |
| Oppbevaring | **Oppbevaring** (f.eks. «Kjølevare 0–4 °C») | oda.com |
| Lager | **Utsolgt** / **Få igjen** | dyrket.no |

### Enheter og pris
- Enheter: **stk, kg, g, ml, l**. Enhetspris: **/kg**, **/stk**.
- Pris: **24,90 kr**. Stykkpris: **62,25 kr /kg**.

### Matsvinn
- Kategori: **Reddet mat** (Meny bruker «Omplassert»). Kvalitetsklasse **A/B/E** som **badge** på varen — aldri i navnet.

---

## 2. Kategorier (13 toppkategorier)

Slått sammen fra dyrket.no + Meny, med Kortreists kjernevarer løftet til egne topper for synlighet.

1. **Grønnsaker** — dyrket.no «Grønnsaker - Norske»
2. **Frukt & bær** — dyrket.no «Frukt og bær - Norsk»
3. **Egg** — løftet fra «Meieri & egg» (kjernevare)
4. **Honning** — løftet fra «Pålegg» (kjernevare)
5. **Fisk & sjømat** — dyrket «Sjømat» / Meny «Fisk & skalldyr»
6. **Kjøtt** — dyrket «Kjøtt og fugl»
7. **Meieri & ost** — dyrket «Meieri»
8. **Bakst & korn** — dyrket «Bakverk» + mølleprodukter
9. **Syltetøy & konserves** — dyrket «Fermentert og syltet»
10. **Drikke** — dyrket «Drikkevarer»
11. **Pålegg & spekevarer** — dyrket «Pålegg»
12. **Urter & krydder** — under frukt/grønt hos kjedene, egen topp her
13. **Reddet mat** — tverrgående matsvinn-kategori (Meny «Omplassert & nedpriset»)

Hver kategori får 10 varer med kildefestet næringsinnhold (Matvaretabellen).

---

## 3. Datamodell-fiks (rotårsaken til søpla i dagens katalog)

Dagens katalog lister **partier** (fysiske batcher: «Egg-B-cddcd9b2») i stedet for **produkter**. B/E er kvalitetsklasser, ikke navn. Løsning:

- **Produkt** = vare-typen kunden bla'r i (f.eks. «Egg fra beitehøns, Horgen Gård»). Har navn, kategori, bilde, næringsinnhold, produsent.
- **Parti** = fysisk batch under et produkt. Har kvalitetsklasse (A/B/E), antall, pris, høste-/pakkedato, **sporing/dokumentasjon** (signert Hendelse A).
- Katalogen viser **produkter** (gruppert, søkbart). Varesiden viser tilgjengelige **partier** med sporing. Kurv validerer mengde mot **parti-lager**.

---

## 4. Internasjonale mønstre å stjele (sporing, bonde, matsvinn)

### Sporing/opprinnelse — fremtredende
- **Bondenavn + kommune som del av vare-tittelen**, ikke fotnote (CrowdFarming).
- **Hardt høste-/pakkedato-felt på hver vare**: «Høstet / Pakkes + dato» — sterkeste ferskhets- og sporingssignal (CrowdFarming).
- **«Gård vs butikk»-sammenligningstabell** (Hvor er varen nå? Når høstet? Etterbehandling? Kvalitetskriterium?) — fast, delbart element (CrowdFarming).
- **Live impact-tellere**: «X tonn reddet», «Y bønder i Z kommuner» (CrowdFarming, Oddbox).

### Bonden / gårdsside
- **«Møt bonden»**: portrett, førstepersons-historie, sitat, faktaboks (areal, antall i teamet, «X år hos oss»). Samme data gjenbrukt inline på varesiden OG egen gårdsside (CrowdFarming, Local Line «Vendor Profiles»).
- **Klikkbart produsentnavn → alle varer fra gården** («shop by farm») (Good Eggs).
- **Sertifiseringsbånd som ikoner** (Økologisk, Opprinnelse, Plastfri) + personlighetstags («Familiegård», «Ung bonde») (CrowdFarming).

### Matsvinn-innramming
- **Kvalitet + kupp, aldri «dårlig vare»**: «sourced for flavor, not appearances» (Misfits); «deliciously odd», «opptil 45 % avslag» (Oddbox).
- **Konkrete rescue-stories per vare**: én setning om *hvorfor* nettopp denne ble reddet — «for stor», «for mange», «kort dato» (Misfits, Oddbox).

### Bonde-onboarding (friksjonsfritt)
- Be om gjenbrukbare felt: **bilde ×6, beskrivelse, varianter med delt lager, pris, høsteplan** (Barn2Door, Local Line).
- Selg **«mer penger, mindre kontorarbeid»** — emosjonelt, ikke teknisk (Barn2Door).
- **Data bonden uansett legger inn (høstedato, kvalitetsklasse, mengde) gjenbrukes direkte i kundeopplevelsen** (sporing, ferskhet, lager).

### Strategisk advarsel (Farmdrop, nedlagt £50m tap)
- Hold modellen asset-light. Sørg for nok sortiment til reell nytte. Ikke gjør produsenter farlig avhengige av Kortreist som eneste kanal for tidlig.

---

## 5. Testmiljøer (alle flater)

Du vil teste iOS, macOS, web, Windows, Android. Realitet med Expo:
- **iOS, Android, web** — native støttet av Expo. Web-target lar Chrome-agenter navigere + skjermbilde + rapport automatisk.
- **macOS / Windows** — to veier: (a) kjør web-bygget i nettleser på desktop (responsivt layout, raskt), eller (b) ekte native via react-native-macos / react-native-windows = vesentlig ekstra arbeid. Anbefalt: web-bygg på desktop nå, native desktop som egen beslutning senere.

---

## 6. Seed-plan (til godkjenning)

- **ole@bonde.no** — eier nok varer på tvers av kategorier til å teste all bonde-funksjonalitet (legg ut vare, parti, sporing, lager).
- **kari@kunde.no** — kunde, tester hele handleflyten.
- **Øvrige varer** eies av anonyme syntetiske bonde-konti (merket, lett å slette samlet etterpå) så hver kategori har 10 troverdige varer.
- Test-agenter går inn i appen, tar skjermbilder per flate, skriver rapport «slik er det / slik bør det tilpasses».

---

## Kilder
Norsk: dyrket.no, meny.no, oda.com (produktside `/products/2224-tine-cottage-cheese-mager/`), coop.no.
Internasjonalt: crowdfarming.com, goodeggs.com/about/standards, barn2door.com, localline.co/suppliers, openfoodnetwork.org, marketwagon.com, misfitsmarket.com/food-waste, oddbox.co.uk, toogoodtogo.com. Farmdrop post-mortem: thegrocer.co.uk, fruitnet.com, tech.eu.

---

# 7. Godkjente beslutninger (oppdatering — gjelder foran tidligere)

## Opprinnelse & dokumentasjon som hovedfeature (ikke metadata)
Plasseres **øverst** på varesiden, under navnet:
- **Geografi:** gårdsnavn + kommune + lite kart med pin (`produsent.lokasjon_geo`) + «X km fra deg».
- **Sporbarhet:** tidslinje Høstet/pakket → underveis → levert (`parti.status` + `hoste_pakkedato`). «Spor varen» → `app/sporing/[sporings_id]`. QR valgfritt.
- **Bondens signatur:** Hendelse A vises som segl — «Pakket og signert av [navn] — [dato]» + håndskrift-faksimile + verifisert-hake.
- **«Gård vs butikk»-tabell** (CrowdFarming-mønster), statisk i v1.
- **Verifisert ordlyd om høstedato** (bruk denne, ikke overselg): «I vanlig butikk står sjelden selve høstedatoen på pakken. Regelverket krever holdbarhetsdato — «best før» eller «siste forbruksdag» — ikke innhøstingsdato. Pakkedato er som regel frivillig, og fersk frukt og grønt er unntatt datomerking. Kjøper du direkte fra gården, vet du ofte nøyaktig når varen ble høstet.» Kilde: Mattilsynet (holdbarhetsmerking), matinformasjonsforordningen 1169/2011. Presisering: en dato finnes ofte (best før/siste forbruksdag), men det er *ikke* høstedatoen.

## Member since (Amex-stjeling)
Ingen «X år hos oss» ved oppstart. **«Medlem siden ÅÅÅÅ»** på både produsent og kunde, i Amex-kortestetikk. Felt: `bruker.medlem_siden` / `produsent.medlem_siden` (= opprettelsesår). Kundens «Min side» får medlemskort; bonde får «Produsent hos Kortreist siden ÅÅÅÅ».

## Kvalitetsklasse — kategori-bevisst (erstatter generisk «klasse 2»)
Aldri ordet «klasse 2» kundevendt. Reframes per kategori:
- **Frukt & grønt:** ekte regelfestet klasse II (EU 543/2011 — *utseende/kalibrering, ikke smak/næring*). Vises som **«Reddet»** med bondens grunn (rescue-story) + hva du sparer/redder.
- **Kjøtt:** vis **ikke** EUROP-klasse — den måler kjøttfylde+fett, ikke spisekvalitet. Selg på **modning, rase, dyrevelferd, kortreist**.
- **Egg:** S/M/L = størrelse, ikke klasse. Reddet = overskudd/holdbarhet, ikke «klasse 2-egg».
- **Honning, syltetøy, melk:** ingen offentlig klasse 2 → bruk overskudd/holdbarhet/lokalt, ikke «reddet kvalitet».
- Badge-ordet «Reddet» er lett å bytte (flagg i kode).

## Foto / auto-dokumentasjon
- **Software først:** in-app kamera med rammeguide + auto-utløser + auto hvitbalanse + bakgrunnsfjerning → ensartet katalogstil fra hvilket som helst bord.
- **Knyttet til Hendelse A:** foto er del av den signerte dokumentasjonen, tidsstemplet. «Godt bilde» og «sporing» blir samme håndgrep.
- Fysisk lyskasse = valgfritt tilbehør senere, ikke krav.

## Flater
macOS/Windows: ingen native app. Responsiv **nettside med FULL funksjonalitet** (react-native-web), inkludert **bonde-dashboard**. Mobilapp = full funksjonalitet + kamera/auto-dokumentasjon (som web ikke gjør like godt).

## Faktagrunnlag (kilder)
- Frukt/grønt klasse Ekstra/I/II = utseende/kalibrering, ikke smak: EU 543/2011 — eur-lex.europa.eu
- Kjøtt EUROP måler kjøttfylde+fett, ikke spisekvalitet; mørhet styres av slakteprosess/modning, møreste biff fra kvige/kastrat: animalia.no
- Egg: vektklasse = størrelse; kvalitetsklasse B → industri, ikke butikk: mattilsynet.no
- Reframing virker: Intermarché «Inglorious» +24 % trafikk, utsolgt på dager: npr.org
- Norske innramminger alt i marked: «Snål» (Bunnpris), «Omplassert frukt og grønt» (Meny, 10 kr/kg), «Forundringspose» (Too Good To Go). «Snål» har 7/10 aksept (TGTG/BI).
- Direktesalg/REKO: bonden kan selge mindre «pen» klasse-II-vare direkte uten kjedenes kosmetiske krav (mattrygghet/merking gjelder): mattilsynet.no

## Dyrevelferd (kjøtt) — vis livet, ikke døden
Kjerneregel: vis dyret **levende**. Aldri bilde av dødt/slaktet dyr i hovedutstilling — det reduserer kjøps- og spisevilje hos mainstream-kunden (Kunst & Hohle 2016, seks eksperimenter: hode-på / levende-dyr-bilde gir mer avsky, lavere spisevilje).
- **Velferds-/flokk-blokk på kjøtt-vareside:** dyret i live, beite/utegang, flokken «kjøttet kom fra», bondens velferdspraksis, evt. gårdsvideo.
- **Framing relativ, ikke absolutt:** «dobbelt så lang levetid som konvensjonelt» virker; rå tall («81 dager») kan slå negativt.
- **Slaktefakta som TEKST, ikke bilde:** lokalt slakteri, kort transport, verdig avliving, sporing til dyr/flokk.
- **«Se mer» bak ett klikk (opt-in):** detaljert slaktedokumentasjon kun for det engasjerte segmentet som aktivt velger å se den. Vilt/jakt-estetikk hører hjemme i egen kanal, ikke i vinduet.
- **Tredjeparts-verifisering** (Dyrevernmerket e.l.) bygger faktisk betalingsvilje; egne påstander uten kontroll leses som «happy-washing». Nyt Norge = opprinnelse, **ikke** velferdsgaranti — ikke oversell.
- Marked: 60 % av EU-borgere vil betale ≥5 % mer for dyrevennlig; sporbarhet nest viktigst etter pris (Eurobarometer 2023). Aktører som lykkes (Grøstad Gris, Holte Gård, Norsk Kylling, White Oak Pastures, CrowdFarming) selger alle *livet dyret levde*.
- Kilder: Kunst & Hohle 2016 (sciencedirect.com) · Eurobarometer 2023 (eurogroupforanimals.org) · grostadgris.no · norsk-kylling.no · dyrevernmerket.no

## Demo-bilder (illustrasjon på alt)
- **Kilde:** royalty-free, kommersielt OK — **Pexels API** (ingen attribusjonskrav) primær, Unsplash som reserve. Aldri Google Images / opphavsrettsbeskyttet.
- **Mekanisme:** script henter per nøkkelord (produktnavn/kategori), laster ned til `assets/seed/<kategori>/<slug>.jpg` (i repo, ikke hotlink), skriver `assets/seed/ATTRIBUSJON.md`. Reproduserbart.
- Hvert produkt får bilde. Dyrevelferd egne nøkkelord (storfe på beite, frittgående høns, gris i utmark) i `assets/seed/velferd/`, brukt i «Velferd & flokk»-blokken.
- **Ærlighet:** alle demo-bilder merkes synlig **«Illustrasjonsfoto»** i UI. Aldri fremstilt som den konkrete gårdens dyr/vare. Erstattes av bondens egne bilder via foto-flyten.
