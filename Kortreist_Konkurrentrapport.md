# Kortreist – Konkurrent- og referanserapport

**Dato:** 2026-06-07
**Omfang:** 15 internasjonale og norske aktører, vurdert mot Kortreists kjerne: 3-sidig markedsplass (produsent ↔ forbruker ↔ logistikk/hentepunkt), sporing via signerte hendelser, matsvinn-motor som egen kategori, og lokal/regional matching.
**Metode:** Alle påstander er verifisert mot levende kilder via web-fetch/websøk 2026-06-07. Hver påstand er kildefestet med URL. Norske selskapsfakta er krysset mot prosjektets egen Brreg-baserte kartlegging (`markedskartlegging/aktorer.md`, verifisert 2026-06-06).

---

## 1. Hurtigmatrise

| Aktør | Posisjonering | Kjernestyrke | Hovedsvakhet | Relevans for Kortreist |
|---|---|---|---|---|
| CrowdFarming | Adopter-tre / forhåndssalg, paneuropeisk D2C | Forhåndsbetaling + sporing tre-til-bord, ~80 % til bonde | Lange leveringstider, smalt sortiment (frukt/nøtter), grensekryssende frakt | Høy – sporings-/proveny-modellen er nesten identisk ambisjon |
| Good Eggs | Kuratert lokal nettdagligvare (SF/LA) | Radikal ferskhet, 70 % California-lokalt, kvalitetsfortelling | To konkurser/nedturer, oppkjøpt av GrubMarket 2024 | Høy – advarsel om kapital/logistikk-felle |
| Barn2Door | SaaS-verktøy for gårdens egen D2C-butikk | Alt-i-ett ordre/betaling/marknadsføring, multikanal | Verktøy, ikke markedsplass – bonden må skaffe trafikk selv; dyrt ($99–299/mnd) | Middels – funksjonsreferanse, ikke etterspørselsside |
| Local Line | Farm-to-fork SaaS + grossist | 100 000+ gårder/hubber, 3 000+ integrasjoner, flat pris | Verktøy uten egen forbruker-etterspørsel | Middels – integrasjons- og prismodell-referanse |
| Open Food Network | Open source food-hub-infrastruktur, non-profit | Eid av alle, 2 500+ foretak i 15+ land, food-spesifikk | Ingen sentral etterspørsel/marknadsføring, dugnadsdrevet UX | Middels – åpen-kildekode-trussel/allianse |
| Market Wagon | Online bondemarked med ukentlig hub-levering | Gratis for bonde, hub-/hjemlevering, ingen abonnement | Ukentlig syklus, hub-avhengig, US-regionalt | Høy – 3-sidig modell-tvilling |
| Misfits Market | Matsvinn-abonnement (ugly produce), D2C i skala | Skala, sortimentsutvidelse, oppkjøp (Imperfect, The Rounds) | Abonnement-churn, kuratert boks ≠ valgfrihet, sporing tynn | Høy – matsvinn-kategori i industriell skala |
| Oddbox | Redningsboks frukt/grønt (UK) | 62 000+ tonn reddet, 110+ produsenter, klar misjon | Kun frukt/grønt, boks-format, geografisk begrenset | Høy – matsvinn-motor, klar konvertering |
| Too Good To Go | Surplus-marketplace, «surprise bags» | 120 mill. brukere, 180 000 partnere, 20 land, lønnsom flux | Mysteriepose = ingen valg/sporing, butikk-overskudd ikke gård | Høy – matsvinn-distribusjon i verdensskala |
| Farmdrop (NEDLAGT) | Lokal nettdagligvare UK, kollapset des. 2021 | (Historisk: kuratert lokal, etisk) | Brente £50m+, lav-margin retail forkledd som tech | Kritisk – dødsårsak-lærdom |
| Oda | Norges største nett-dagligvare, lager-automasjon | Skala, logistikk-tech, kundetilfredshet | Massiv kapitalbrenning, nedbemanning, trakk seg fra utland | Høy – norsk logistikk-realitet |
| dyrket.no | Kuratert premium lokalmat-nettbutikk (Østland) | Dokumentert opphav, ~49 MNOK omsetning, produsent-fortelling | −11,9 MNOK årsresultat 2024, smal geografi, hjemlevering tung | Svært høy – nærmeste norske direkte-rival |
| Meny | NorgesGruppen-dagligvare med lokalmat-satsing | 187 butikker, 5 000+ «Matskatter», ~1 mrd lokalmat-omsetning | Kjede-logikk, lokalmat = hylle ikke proveny/sporing | Høy – etablert distribusjon + lokalmat-merkevare |
| LocalFood / REKO | App + Facebook-basert REKO-nettverk | ~140+ ringer, nær null mellomledd, ekte direktesalg | Manuell Vipps, ingen sporing/logistikk, selskap i dvale | Svært høy – Kortreists faktiske startbruker |

---

## 2. Aktør for aktør

### CrowdFarming (crowdfarming.com)

**1. Hva de gjør riktig.** Forhåndssalgs-/adopsjonsmodellen lar forbrukeren «adoptere» et tre/dyr/jordstykke, bonden dyrker på bestilling og setter pris før dyrking, og produktet spores tre-til-bord med bilder og oppdateringer. Ca. 80 % av inntekten går direkte til bonden (mot 30–50 % i tradisjonell retail), og bonden betales på 14 dager — 89 % raskere enn vanlig kjede. 300 000+ aktive adopsjoner, 300+ produsenter. Modellen er institusjonelt validert: EIB ga €15 mill. i venture debt, og Triodos Food Transition Europe Fund + Seaya Ventures gikk inn på eiersiden (2021). Kilder: https://stripe.com/customers/crowdfarming, https://www.eib.org/en/projects/all/20220630, https://www.triodos-im.com/articles/2022/investment-tftef---crowdfarming

**2. Hva de gjør feil / svakheter.** Sortimentet er smalt (sitrus, frukt, nøtter, olivenolje) og leveringen treg fordi den følger høstesyklus, ikke etterspørsel her-og-nå. Grensekryssende frakt over hele Europa undergraver «kortreist»-løftet — en spansk appelsin sendt til Norge er sporbar, men ikke lokal. Kilde: https://www.crowdfarming.com/en/adoption-landing

**3. Hva Kortreist kan gjøre bedre.** CrowdFarming sporer via redaksjonelle bilder/oppdateringer; Kortreist sporer via *signerte hendelser* (kryptografisk verifiserbar proveny, ikke markedsføringsbilder) — sterkere bevis, revisjonsklart. Kortreists lokal/regional matching gjør «kortreist» til en faktisk geografisk begrensning, ikke et merkevareløfte på tvers av kontinenter. Og Kortreists matsvinn-motor fanger overskudd kontinuerlig, ikke bare planlagt høst.

**4. Hva de kan som vi (foreløpig) ikke kan.** Paneuropeisk produsentbase (300+), gjennomprøvd forhåndsbetalings-kapitalmodell som finansierer bonden før dyrking, og €15 mill. institusjonell finansiering bak skalering. Kilde: https://www.eib.org/en/projects/all/20220630

---

### Good Eggs (goodeggs.com)

**1. Hva de gjør riktig.** Radikal ferskhet og kuratering: «picked yesterday, baked this morning», 70 % California-lokalt sortiment, og en streng kilde-/transparensstandard der de krever 100 % åpenhet i forsyningskjeden «from the name of the fishing boat captain to the most obscure ingredient». Produsentfortellingen er bygd inn i UX. Kilde: https://www.goodeggs.com/

**2. Hva de gjør feil / svakheter.** Selskapet er et levende eksempel på logistikkfella. Etter for rask ekspansjon til NY/LA/New Orleans kollapset de nesten i 2015, la ned alle nye markeder og sa opp 140 ansatte; «on-demand delivery, perishable inventory, strict regulations... logistical challenges that can't always be neatly predicted or solved by software». De slet videre etter pandemien, hentet en nedrunde på $7 mill. i 2023, og ble til slutt solgt til GrubMarket (all-stock, ~$22 mill.) august 2024. Kilder: https://www.buzzfeednews.com/article/stephaniemlee/why-good-eggs-cracked, https://techcrunch.com/2024/08/06/grubmarket-has-acquired-good-eggs/

**3. Hva Kortreist kan gjøre bedre.** Good Eggs eide hele lager-/leveringsapparatet og brant kapital på perishables. Kortreists 3-sidige modell flytter logistikkrisikoen ut til en tredje part (hentepunkt/lokale ruter) i stedet for å eie et sentrallager — kapitallett. Transparens-løftet deres er manuelt/redaksjonelt; Kortreist gjør samme transparens *automatisk og verifiserbar* via signerte hendelser.

**4. Hva de kan som vi (foreløpig) ikke kan.** Same-day-levering i to store metroområder, fullt eid kjøle-/lagerapparat, og et etablert premium-merke med betalende medlemskap. Kilde: https://www.goodeggs.com/

---

### Barn2Door (barn2door.com)

**1. Hva de gjør riktig.** Alt-i-ett D2C-verktøy bygget *for gården*: nettbutikk, ordre, betaling, e-postmarkedsføring, abonnement/CSA, lagerstyring, POS for torg og Facebook/Instagram-shop — alt i ett system. Sparer gårdene 20–30+ timer/mnd og lar dem styre ulike prislister for retail/engros/privat. Kilder: https://www.barn2door.com/how-it-works, https://www.barn2door.com/point-of-sale

**2. Hva de gjør feil / svakheter.** Det er et *verktøy*, ikke en markedsplass — bonden må selv skaffe all trafikk og etterspørsel. Prisen er høy for små produsenter: $99–299/mnd pluss $399–599 oppstartsgebyr, pluss 2,9 % + $0,30 per korttransaksjon. Best egnet kun for gårder med $5 000+/mnd direktesalg. Kilder: https://www.barn2door.com/pricing, https://farmzz.com/en/blog/barn2door-pricing-review

**3. Hva Kortreist kan gjøre bedre.** Kortreist er en markedsplass med *delt etterspørsel* — forbrukerne kommer til plattformen, ikke til den enkelte gårdens silo. En liten norsk produsent får tilgang til felles trafikk uten å betale $300/mnd for å stå alene. Lokal/regional matching gjør funn-problemet (som Barn2Door overlater til bonden) til en plattformfunksjon.

**4. Hva de kan som vi (foreløpig) ikke kan.** Et modent, dypt funksjonssett for gårdens hele driftsstack (POS-maskinvare, engros-prislister, automatisert pakk/labels/faktura) som har vært i markedet i årevis. Kilde: https://www.barn2door.com/point-of-sale

---

### Local Line (localline.co)

**1. Hva de gjør riktig.** Farm-to-fork-plattform brukt av 100 000+ gårder, food-hubber, restauranter og dagligvare. Branded nettbutikk, fleksible leverings-/hentetidsplaner, abonnement/CSA, sanntidslager, fakturering, POS for både nett og torg, drag-and-drop-nettstedbygger, og 3 000+ integrasjoner (QuickBooks, Shippo/ShipStation, Mailchimp). Tar flat månedspris — *ikke* prosent av omsetning. Kilder: https://www.localline.co/, https://www.localline.co/pricing-for-farms

**2. Hva de gjør feil / svakheter.** Som Barn2Door: et SaaS-verktøy uten egen forbruker-etterspørsel. Plattformen leverer infrastruktur, men ikke kjøpere — vekst avhenger fortsatt av gårdens egen markedsføring. Kilde: https://www.localline.co/customers/farms-and-producers

**3. Hva Kortreist kan gjøre bedre.** Local Lines flat-pris-løfte er et godt signal Kortreist bør matche eller slå (produsentvennlig økonomi), men Kortreist legger til etterspørselssiden og matsvinn-kategorien oppå infrastrukturen. Signerte hendelser gir sporing som Local Lines lager-/faktura-moduler ikke har.

**4. Hva de kan som vi (foreløpig) ikke kan.** 3 000+ ferdige app-integrasjoner og B2B-/engros-/distribusjonsflyt for restauranter og dagligvare i skala. Kilde: https://www.localline.co/suppliers/integrations

---

### Open Food Network (openfoodnetwork.org)

**1. Hva de gjør riktig.** Open source, non-profit marketplace-programvare bygget *spesifikt for mat* (håndterer vanskelige mål/lagernivåer), brukt av 2 500+ foretak i 15+ land. Eid av alle, skalerer til regioner/nasjoner, og lar produsenter, food-hubber og lokalsamfunn bygge virtuelle bondemarkeder og kjøpegrupper. Kilder: https://openfoodnetwork.org/software-platform/, https://openfoodnetwork.org/about-us/

**2. Hva de gjør feil / svakheter.** Ingen sentral etterspørsel eller markedsføringsmotor — modellen er føderert og dugnadsdrevet, så UX og adopsjon varierer sterkt mellom land/instanser. Open source betyr lav inngangsbarriere, men også fragmentert produktopplevelse. Kilde: https://openfoodnetwork.org/software-platform/

**3. Hva Kortreist kan gjøre bedre.** Kortreist kan levere én sammenhengende, polert forbrukeropplevelse med innebygd matsvinn-motor og verifiserbar sporing, der OFN gir rå infrastruktur. Lokal/regional matching og signerte hendelser kan i prinsippet bygges *oppå* eller i dialog med OFNs åpne standarder — allianse heller enn ren konkurranse.

**4. Hva de kan som vi (foreløpig) ikke kan.** Etablert, gratis, åpen kodebase med global utviklerdugnad og tilstedeværelse i 15+ land uten kommersielt press. Kilde: https://github.com/openfoodfoundation/openfoodnetwork

---

### Market Wagon (marketwagon.com)

**1. Hva de gjør riktig.** Ekte 3-sidig modell: forbrukere bestiller online, bønder plukker eksakt etter ordre og leverer til en lokal hub, og varene distribueres ut igjen til hjem/kontor/hentepunkt på fast ukedag. Gratis for bonden (ingen booth-/medlemsavgift), bonden setter egen pris og beholder mesteparten, og forbrukeren har ingen abonnement/minstekjøp. Hjemlevering $5,95, hub-henting gratis. Kilder: https://marketwagon.com/, https://www.theproducemoms.com/market-wagon-review/

**2. Hva de gjør feil / svakheter.** Stiv ukentlig syklus (bestill innen tirsdag, levering torsdag) og hub-avhengighet begrenser spontankjøp og ferskhetsvindu. US-regionalt, ingen sporings-/proveny-lag utover «fra lokal bonde». Kilde: https://en.wikipedia.org/wiki/Market_Wagon

**3. Hva Kortreist kan gjøre bedre.** Market Wagon er nesten Kortreists tvilling på struktur — men mangler både matsvinn-motor og signert sporing. Kortreist kan legge matsvinn-overskudd inn i de samme hub-rutene (utnytte ledig logistikk-kapasitet), og gi hver vare verifiserbar opprinnelse i stedet for bare et bondenavn.

**4. Hva de kan som vi (foreløpig) ikke kan.** Et fungerende, finansiert hub-/levering-nettverk i flere amerikanske regioner med innarbeidet ukentlig logistikkrytme. Kilde: https://marketwagon.com/networks

---

### Misfits Market (misfitsmarket.com)

**1. Hva de gjør riktig.** Bygde matsvinn til en skalerbar D2C-kategori: kilder overskudds-/«ugly»-mat fra gårder og produsenter og selger den med opptil 40 % rabatt, deretter utvidet til kjøtt, sjømat, meieri og kolonial. Konsoliderte kategorien ved å kjøpe Imperfect Foods (2022) — som ga 450+ egne leveringsbiler — og The Rounds (2025), med rekord-kundeanskaffelse vår 2025. Kilder: https://www.grocerydive.com/news/misfits-market-to-acquire-imperfect-foods/631321/, https://www.modernretail.co/operations/how-misfits-market-and-imperfect-foods-are-combining-operations/, https://www.freshfruitportal.com/news/2025/06/04/misfits-market-acquires-the-rounds/

**2. Hva de gjør feil / svakheter.** Kuratert abonnementsboks gir begrenset valgfrihet og kjent churn-problem; sporingen er tynn (rabatt, ikke proveny). Modellen avhenger av landsdekkende logistikk og har historisk slitt med lønnsomhet (derav konsolidering). Kilde: https://www.modernretail.co/operations/how-misfits-market-and-imperfect-foods-are-combining-operations/

**3. Hva Kortreist kan gjøre bedre.** Misfits behandler matsvinn som rabattvare; Kortreists matsvinn-motor kan koble overskudd til *lokal* etterspørsel i sanntid (kortere reisevei, ferskere) i stedet for å sentralisere og frakte over hele USA. Signerte hendelser gjør «reddet fra svinn» til et dokumentert, ikke påstått, attributt.

**4. Hva de kan som vi (foreløpig) ikke kan.** Nasjonal skala, egen leveringsflåte (450+ biler via Imperfect), bredt kolonialsortiment og kapital til oppkjøp. Kilde: https://www.grocerydive.com/news/misfits-market-to-acquire-imperfect-foods/631321/

---

### Oddbox (oddbox.co.uk)

**1. Hva de gjør riktig.** Skarpt fokusert redningsboks: kjøper overskudd/«wonky» frukt og grønt (avvist for utseende/kutt/størrelse) fra 110+ produsenter i UK/Europa og leverer i abonnementsbokser. Konkret misjons-tallfesting (20–40 % av UK-produkt kastes før gården forlates; 62 000+ tonn reddet), fleksibilitet (XS–Large, ukentlig/14. dag, ingen binding, swap/ekskluder), og 10–15 % donasjon til matbanker. Kilder: https://www.oddbox.co.uk/, https://circulareconomyforfood.eu/en/oddbox-en/

**2. Hva de gjør feil / svakheter.** Kun frukt og grønt, kun boks-format, og geografisk begrenset til deler av UK. Forbrukeren får en kasse, ikke fritt valg av varer. Kilde: https://coolcuration.com/cool/services-oddbox

**3. Hva Kortreist kan gjøre bedre.** Oddbox' misjon er overbevisende, men formatet er stivt. Kortreist kan tilby matsvinn som *valgbare enkeltvarer* integrert i samme handlekurv som ordinær lokalmat, ikke en separat blindkasse — og spore hvilken gård/parti varen faktisk kom fra via signerte hendelser. Lokal matching reduserer reiselengden ytterligere mot Oddbox' nasjonale innsamling.

**4. Hva de kan som vi (foreløpig) ikke kan.** Etablert produsentnettverk på frukt/grønt-overskudd, en bevist abonnementslogistikk og et sterkt, godt kommunisert matsvinn-merke. Kilde: https://www.oddbox.co.uk/

---

### Too Good To Go (toogoodtogo.com)

**1. Hva de gjør riktig.** Verdens største marketplace for overskuddsmat: 120 mill. registrerte brukere, 180 000 aktive partnere, 20 land. «Surprise bags» selges til 50–75 % av opprinnelig verdi, og inntektsmodellen er ren og skalerbar — fast kommisjon per pose (~€1,09 i Europa) pluss årlig partneravgift, ingen kostnad for forbruker. Volumet vokser (surprise bags +13 % i 2025) og de utvider med «Surprise Boxes» med 200+ merker. Kilder: https://www.toogoodtogo.com/en-us/surplus-food-marketplace, https://en.ilsole24ore.com/art/food-waste-surprise-bag-too-good-to-go-increased-13-per-cent-2025-AI4Xur0, https://breakevenpointcalculator.com/how-does-too-good-to-go-make-money-revenue-model-explained/

**2. Hva de gjør feil / svakheter.** Mysteriepose = null valg og null sporing; forbrukeren vet ikke hva som er i posen. Overskuddet kommer fra butikker/restauranter/bakerier — *ikke* fra gården, så det løser hylle-svinn på slutten av kjeden, ikke produsentsvinn ved kilden. Henting i fast vindu, ingen proveny. Kilde: https://pubsonline.informs.org/doi/10.1287/mnsc.2023.03001

**3. Hva Kortreist kan gjøre bedre.** TGTG fanger svinn nederst i kjeden; Kortreists matsvinn-motor kan fange overskudd *ved gården/produsenten* — der 20–40 % allerede tapes (jf. Oddbox-tallet). Signerte hendelser gir sporing og valg der TGTG gir mysterium. Kortreist kan kombinere svinn-redning med ordinær lokal handel i én flyt, ikke en separat «end-of-day»-app.

**4. Hva de kan som vi (foreløpig) ikke kan.** Massiv nettverkseffekt (120 mill. brukere), bevist lønnsom enhetstøkonomi per transaksjon, og distribusjon i 20 land med 180 000 partnere. Kilde: https://www.toogoodtogo.com/en-us/surplus-food-marketplace

---

### Farmdrop (NEDLAGT — kollapset 17. desember 2021)

**1. Hva de gjorde riktig (historisk).** Kuratert, etisk lokal nettdagligvare i UK med direkte produsentrelasjoner — riktig idé, feil utførelse. (Posisjoneringen er nettopp den Kortreist sikter mot.)

**2. Hva gikk galt / lærdom.** Farmdrop kollapset etter å ha mislyktes med å hente £20 mill. ekstra oppå £36 mill. allerede reist; et oppkjøp falt gjennom og selskapet kunne ikke lenger handle solvent. De hadde brukt £20 mill. på administrasjon over to år og samlet tap på over £50 mill. Bransjedommen var brutal: «while Farmdrop pretended to be a food tech business, in reality it was just a badly run food retail business operating at low margins.» Nedleggelsen kom en uke før jul, og etterlot kunder og hundrevis av leverandører i stikken — flere små produsenter med store tap. Kilder: https://www.thegrocer.co.uk/the-grocer-blog-daily-bread/how-did-it-all-go-so-wrong-for-farmdrop/664535.article, https://tech.eu/2021/12/17/farmdrop-calls-it-a-day-closes-up-shop-a-week-before-scheduled-holiday-deliveries/, https://www.grocerygazette.co.uk/2021/12/22/suppliers-speak-out-about-farmdrop-collapse/

**3. Hva Kortreist kan gjøre bedre / lærdommen.** Ikke eie lav-margin retail-/lagerapparat finansiert av evig kapitalinnsprøytning. Kortreists 3-sidige, kapitallette modell (logistikk hos tredjepart, ikke eget kjølelager) er det direkte motsvaret til Farmdrop-fella. Og: beskytt produsentene — Farmdrop etterlot leverandører med tap; Kortreists signerte hendelser + rask proveny (jf. CrowdFarmings 14-dagers utbetaling) bør sikre at bonden får betalt før plattformrisiko materialiseres.

**4. Hva de kunne som vi (foreløpig) ikke kan.** Ingenting nå — selskapet er dødt. Eneste verdi er som advarsel.

---

### Oda (oda.com)

**1. Hva de gjør riktig.** Norges største nett-dagligvare, med tung logistikk-/distribusjonsteknologi som kjernekompetanse, høy kundetilfredshet («Norges mest fornøyde dagligvarekunder»), og oppskalering (400+ sjåfører ansatt på ett år, Mathem-fusjon i Sverige). Kilder: https://kommunikasjon.ntb.no/pressemelding/17965994/oda-har-norges-mest-fornoyde-dagligvarekunder, https://kommunikasjon.ntb.no/pressemelding/18125167/oda-styrker-fokus-pa-norge-og-sverige-og-nedbemanner-150-i-oda-group-services

**2. Hva de gjør feil / svakheter.** Kapitalbrenning og overekspansjon: hentet 1,5 mrd kr, faset ut Finland, nedbemannet 150 i Oda Group Services, slo sammen ledergrupper og utsatte videre internasjonal ekspansjon — med mål om (ennå ikke nådd) lønnsomhet i 2025. Modellen er sentralisert masseskala-dagligvare, ikke produsent-direkte lokalmat med proveny. Kilder: https://kommunikasjon.ntb.no/pressemelding/17970525/oda-satser-pa-selskapets-logistikk--og-distribusjonsteknologi-og-planlegger-utfasing-av-matleveringstjenesten-i-finland, https://www.dagligvarehandelen.no/chris-poad-dagligvarer-pa-nett-nedbemanning/oda-nedbemanner-150/1199001

**3. Hva Kortreist kan gjøre bedre.** Oda er bevis på at sentralisert, eid logistikk i Norge er brutalt kapitalkrevende. Kortreist skal *ikke* konkurrere på generell dagligvare, men på produsent-direkte lokalmat + matsvinn med sporing — en kategori Oda ikke betjener. Distribuert hentepunkt/lokal rute-modell unngår Odas kostnadsbase.

**4. Hva de kan som vi (foreløpig) ikke kan.** Industriell ordreplukk-automasjon, landsdekkende kjøle-logistikk, et stort sjåførkorps og kapital i milliardklassen. Kilde: https://kommunikasjon.ntb.no/pressemelding/oda-norges-storste-matbutikk-pa-nett-henter-15-milliarder-kroner

---

### dyrket.no (dyrket.no)

**1. Hva de gjør riktig.** Kuratert premium lokalmat-nettbutikk med dokumentert opphav: hver vare knyttes til navngitt produsent og gård («Producer of the month»-fortellinger), bredt sortiment over 13 kategorier (kjøtt, frukt/grønt, meieri, sjømat, fermentert m.m.), filtre for Norsk/Økologisk/«Renvare», og en egen «Discounted products»-seksjon inkl. «Datovare −50 %» — altså en spire til matsvinn-håndtering. ~48,7 MNOK omsetning 2024, 12 ansatte. Kilder: https://www.dyrket.no/en, https://www.dyrket.no/discountedProducts, prosjektets Brreg-data (`markedskartlegging/aktorer.md`, org.nr 913736818: https://data.brreg.no/regnskapsregisteret/regnskap/913736818)

**2. Hva de gjør feil / svakheter.** Tungt underskudd: driftsresultat −11,6 MNOK og årsresultat −11,9 MNOK for 2024 — premium hjemlevering på Østland er dyrt å drive. Geografisk smal (Oslo og omegn), og «datovare/discount» er en hylle-funksjon, ikke en strukturert matsvinn-motor med kilde-sporing. Kilde: https://data.brreg.no/regnskapsregisteret/regnskap/913736818

**3. Hva Kortreist kan gjøre bedre.** dyrket.no er den nærmeste norske rivalen og validerer betalingsviljen for dokumentert opphav — men de bærer egen hjemleveringskostnad (jf. underskuddet). Kortreists 3-sidige hentepunkt-/lokalrute-modell kan levere samme opphavsfortelling uten dyrket.nos kostnadsbase. Signerte hendelser gjør «dokumentert opphav» kryptografisk verifiserbart, ikke redaksjonelt. Og matsvinn blir en egen motor med lokal matching, ikke bare en datovare-hylle.

**4. Hva de kan som vi (foreløpig) ikke kan.** Et stort, kuratert sortiment med ~50 MNOK omsetning, etablerte produsentavtaler og en fungerende hjemleveringsoperasjon på Østland i dag. Kilde: https://www.dyrket.no/en

---

### Meny (meny.no)

**1. Hva de gjør riktig.** Norges største supermarkedkjede (187 butikker, 20,8 mrd kr omsetning 2024, del av NorgesGruppen), første dagligvarekjede med nettbutikk + hjemlevering (2017, plukk i fysisk butikk, når 70 % av befolkningen), og en reell lokalmat-satsing: 5 000+ «Matskatter» i sortimentet og lokalmat-omsetning nær 1 mrd kr (femdoblet på ti år). Kilder: https://meny.no/info/om-meny, https://www.norgesgruppen.no/presse/siste-nytt-fra-kjedene/etablerer-norges-storste-mathus-for-netthandel-i-oslo/, https://www.norgesgruppen.no/presse/artiklar/samfunnsrolle/lokalmat---med-nasjonal-appell/

**2. Hva de gjør feil / svakheter.** Lokalmat er en *hylle-kategori* i en kjede-logikk — produsenten er en leverandør bak kjedemarginer og innkjøpsmakt, ikke en direkte selger med proveny. Ingen kilde-sporing per parti, ingen matsvinn-motor som egen kategori, og produsentøkonomien følger NorgesGruppens betingelser. Kilde: https://www.norgesgruppen.no/Leverandor/lokalmat2/

**3. Hva Kortreist kan gjøre bedre.** Kortreist gir produsenten direkte salg med høy andel av inntekten og rask utbetaling (CrowdFarming-prinsippet) i stedet for kjedemargin, signert sporing per vare i stedet for et «lokalmat»-skilt, og en dedikert matsvinn-motor. Lokal/regional matching gjør «kortreist» geografisk reelt, ikke et nasjonalt kjede-konsept.

**4. Hva de kan som vi (foreløpig) ikke kan.** Nasjonal distribusjon, 187 fysiske utsalg som henteinfrastruktur, hjemlevering til 70 % av befolkningen, og innkjøps-/forhandlingsmakt og kapital i milliardklassen. Kilde: https://meny.no/info/om-meny

---

### LocalFood / REKO-segmentet (localfood.no)

**1. Hva de gjør riktig.** REKO-ringene («REttferdig KOnsum») er den ekte, dominerende norske direktemodellen: ~140+ ringer, produsent møter forbruker på fast sted/tid, nær null mellomledd. LocalFood-appen digitaliserer dette — bonden lager gratis profil og lister produkter, forbrukeren finner og kjøper lokalmat direkte, utviklet i samarbeid med REKO-ring Norge og Norsk Bonde- og Småbrukarlag for å løse Facebooks algoritme-problem. Kilder: https://www.localfood.no/hva-er-localfood, https://no.wikipedia.org/wiki/REKO-ring, https://localfood.no/siste-nytt/reko-ringer

**2. Hva de gjør feil / svakheter.** Betaling skjer manuelt (Vipps direkte til produsent), ingen logistikk utover oppmøte på fast hentested/-tid, og ingen sporing/proveny. Selskapet bak (LOCAL FOOD AS, org.nr 913535782) er i praksis i dvale: 0 kr driftsinntekt og −752 000 kr årsresultat 2024 — transaksjonsstrømmen går utenom selskapet. Hele segmentet er manuelt og fragmentert. Kilder: https://data.brreg.no/regnskapsregisteret/regnskap/913535782, prosjektets `markedskartlegging/aktorer.md`

**3. Hva Kortreist kan gjøre bedre.** REKO-brukeren *er* Kortreists startbruker. Der REKO er manuell Vipps + fast oppmøte, gir Kortreist integrert betaling, fleksibel hentepunkt-/lokalrute-logistikk (3-sidig modell), signert sporing, og en matsvinn-motor — uten å miste det «ekte direktesalg»-DNA-et REKO har bevist at nordmenn vil ha. Kortreist løser REKOs to svakheter (betalingsfriksjon + logistikk) samtidig.

**4. Hva de kan som vi (foreløpig) ikke kan.** Et ekte, landsdekkende, etablert nettverk på ~140+ ringer med tusenvis av lojale produsenter og forbrukere og dyp grasrot-tillit — bygget over år. Kilde: https://www.localfood.no/reko-ringer

---

## 3. Hva Kortreist stjeler fra hver

- **Fra CrowdFarming:** Forhåndssalg/proveny-prinsippet og rask utbetaling til bonde (~80 % andel, betaling på 14 dager) som finansierer produsenten foran etterspørsel. https://stripe.com/customers/crowdfarming
- **Fra Good Eggs:** Den kompromissløse transparens-standarden («fra fiskebåtkapteinens navn til den mest obskure ingrediensen») — men automatisert via signerte hendelser i stedet for manuelt løfte. https://www.goodeggs.com/
- **Fra Barn2Door:** Det komplette produsent-driftsverktøyet (ordre, abonnement/CSA, multikanal-prislister) — men pakket inn i en markedsplass med delt etterspørsel. https://www.barn2door.com/how-it-works
- **Fra Local Line:** Den produsentvennlige flat-pris-modellen («ikke prosent av omsetning») og integrasjons-tankegangen. https://www.localline.co/pricing-for-farms
- **Fra Open Food Network:** Food-spesifikk markedsplass-arkitektur og åpne standarder som allianse heller enn vegg. https://openfoodnetwork.org/software-platform/
- **Fra Market Wagon:** Den 3-sidige hub-/ordre-/levering-rytmen med gratis listing for bonde og hub-henting — pluss å legge svinn inn i samme ruter. https://marketwagon.com/
- **Fra Misfits Market:** Bevis på at matsvinn er en skalerbar kommersiell kategori, ikke veldedighet — men koblet lokalt i sanntid. https://www.modernretail.co/operations/how-misfits-market-and-imperfect-foods-are-combining-operations/
- **Fra Oddbox:** Den konkrete matsvinn-fortellingen (20–40 % tapes ved gården; tonn reddet) som konverterende misjon — men som valgbare enkeltvarer, ikke blindkasse. https://www.oddbox.co.uk/
- **Fra Too Good To Go:** Den rene, skalerbare kommisjons-per-transaksjon-økonomien og svinn-som-vane — men flyttet til kilden (gården) med valg og sporing. https://breakevenpointcalculator.com/how-does-too-good-to-go-make-money-revenue-model-explained/
- **Fra Farmdrop (advarsel):** Lærdommen om å *ikke* eie lav-margin retail-/lager-apparat på lånt kapital — og å sikre produsentenes penger først. https://www.thegrocer.co.uk/the-grocer-blog-daily-bread/how-did-it-all-go-so-wrong-for-farmdrop/664535.article
- **Fra Oda:** Logistikk-tech-disiplin og kundetilfredshetsfokus — men uten den sentraliserte, kapitalbrennende kostnadsbasen. https://kommunikasjon.ntb.no/pressemelding/18125167/oda-styrker-fokus-pa-norge-og-sverige-og-nedbemanner-150-i-oda-group-services
- **Fra dyrket.no:** Den dokumenterte opphavs-/premiumfortellingen og betalingsvilje-valideringen — men levert via hentepunkt for å unngå deres hjemlevering-underskudd. https://www.dyrket.no/en
- **Fra Meny:** Lokalmat som etterspurt, voksende kategori (~1 mrd kr) og bruk av fysiske utsalg som henteinfrastruktur — men med direkte produsent-proveny i stedet for kjedemargin. https://www.norgesgruppen.no/presse/artiklar/samfunnsrolle/lokalmat---med-nasjonal-appell/
- **Fra LocalFood/REKO:** Den ekte direktesalg-grasrota og den validerte norske brukeradferden — men med betaling, logistikk og sporing løst der REKO er manuell. https://www.localfood.no/hva-er-localfood

---

*Alle URL-er hentet/verifisert 2026-06-07. Norske selskapstall er fra Brreg via prosjektets `markedskartlegging/aktorer.md` (verifisert 2026-06-06).*
