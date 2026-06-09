# Kortreist – Prosjektrapport (samlet designgrunnlag)

**Status:** Levende arbeidsdokument. Skal være tilgjengelig for nye dialoger.
**Sist oppdatert:** 6. juni 2026
**Formål:** Samle alt vi har funnet i designarbeidet så langt, med kilder og tall, slik at arbeidet kan fortsettes uten å gjenta resonnementer.

> **Disiplin for dette dokumentet:** Alle påstander skal kunne verifiseres mot faktiske kilder. Tall skal være konkrete og kildefestet. Der et tall er estimat/arbeidshypotese, er det merket eksplisitt. Kilder er oppgitt som URL slik at de kan etterprøves i nye dialoger.

-----

## 1. Konsept i én setning

Kortreist er en regional markedsplass-app som lar sluttbruker og foredlingsbedrifter handle direkte fra matprodusent (bonde), med matsvinn (ukurant vare) som kjernekategori og motor, proveny/sporing som verdi, og inkluderende distriktsarbeid som drift.

**Posisjon:** Ikke “enda en lokalmat-app” — markedsplassen som gjør matsvinn til ressurs. Konkurrerer på *gapet mellom opplevd verdi og pris*, ikke på pris.

-----

## 2. Forretningsmodell (låst)

Tre-sidig markedsplass:

- **Tilbud:** bønder/matprodusenter.
- **Etterspørsel B2C:** sluttbruker (matkurv + enkeltkjøp).
- **Etterspørsel B2B:** foredling/HoReCa (billige råvarer utenfor Bama-spec).

**Verdiløfte per side:**

- Bonde: monetiserer ukurant vare som i dag råtner; utvider gårdsutsalget i stedet for å konkurrere; null oppstartskost; sporing = gratis markedsføring.
- B2C: fersk, kortreist, rabattert klasse-2 eller premium med historie; dokumentert opphav.
- B2B: forutsigbar tilgang på billige råvarer utenfor spesifikasjon.

**Inntektskilder (rangert):**

1. Take rate B2C premium (differensiert: lav på ukurant/bulk, høy på premium).
1. Ukurant-arbitrasje (prinsipalmodell: kjøp svinn nær 0, selg til fair pris — spennet er vårt).
1. B2B-volum (tynn margin, stort volum).
1. Matkurv-abonnement B2C (forutsigbarhet + planleggbar logistikk).
1. B2B-leveranseavtaler.
1. Leveringsmargin (kun ved rutetetthet).
1. **Proveny-/ESG-dokumentasjon solgt til B2B** (CSRD-rapportering; nær ren margin — den grønne profilen som *produkt*).
1. Bonde-SaaS freemium (gratis å bli med = kun take rate; betalt premiumnivå med analyse).

**Ikke inntekt:** frivillig avrunding → går til stiftelsen, holdes regnskapsmessig adskilt.

**Prinsipp:** ingen forhåndsavgift på bonden. All inntekt fra take rate, kjøpersiden og data. Holder tilbudssiden friksjonsfri (kritisk for REKO-migrering, se §11).

-----

## 3. Logistikk (låst): “bilen er det bevegelige plukkelageret”

Avgjørende designvalg: **lokal/regional matching, ikke nasjonal distribusjon.** Beskytter kortreist-løftet fysisk og holder enhetsøkonomien oppe.

- **Ingen sentral hub/lager.** Eska fylles underveis langs ruta — som Meny plukker fra ulike hyller — med varer fra flere bønder, levert direkte til forbruker eller produsent.
- **Én berøring (aspirasjon, ikke hard regel):** vare inn i eska hos bonde, ut hos kjøper. Aggregering skjer i transport, ikke i bygg.
- **Kjøl ligger i emballasjen, ikke i bilen.** Meny kjører ikke kjølebil; leveringen skjer i samarbeid med Urbantz (ruteoptimering) med ubrutt kjølekjede til døren — kulden ligger i isolert kasse med kjøleelementer, korte vinduer, tette ruter. Kilde: <https://www.urbantz.com> (Meny-case). Soner kassene etter temperatur (ambient/kjøl/frys) → én vanlig bil kjører blandet rute.
- **iVekst/inkluderende arbeidsbedrifter = transport- og pakkeledd**, ikke lageroperatør.
- **Bestillingsrytme:** syklisk ukesvindu (ikke on-demand) gir planlagte samleruter og samlet pakking.
- **To rutetyper:** dedikert B2B-bulk (én henting → én levering) vs. plukkerute (mange gårder → mange kunder). Bulk og miksede forbrukeresker deler ikke bil.

**Kritisk åpen flaskehals:** *rutetetthet*. Under en viss ordretetthet per geografisk klynge kjører bilen halvtom og taper penger. Dette er cold-start-problemet og avgjør utbredning. Må tallfestes i enhetsøkonomi-modellen (se §15).

-----

## 4. Matsvinn-motoren og kvalitetsklasser (låst)

- **Klasse 1 (kurant)** → B2C premium.
- **Klasse 2 (ukurant)** → rebrandes til premium via historie/proveny (Sutherland, §6) — *likelydende premium produkt*, ikke et eget budsjettprodukt. Samme premium-produkt tilbys lavtlønnede til **rabattert pris via voucher/stiftelse** (§7): prisdiskriminering på inntektssegment, ikke på vare. Rabatten finansieres av premium-margin og er bundet til grønt-forward-kurven (premium protein subsidieres ikke — §13.11, §14). B2B bulk = samme råvare anonymt, lav pris. Dette er differensiatoren mot Oda, som ikke kan selge stygg vare uten å bryte egen modell.
- **Nose-to-tail som produktbevis:** Dyrket selger “Kasse: Frilandsgris kjøttdeig og fileter” 6,9 kg = 224 kr/kg blandet — billigere per kg enn ytrefileten alene (280 kr/kg). De dyre stykkene bærer de billige; hele skrotten selges; mindre svinn. Modellen i miniatyr. Kilde: dyrket.no.

-----

## 5. Juridisk varematrise (delvis kartlagt)

**Melk (avklart):**

- Rå/upasteurisert drikkemelk kan **ikke** selges via app. Bare *tilfeldig* direktesalg på gård til eget hushold er tillatt; app-formidlet salg regnes som regelmessig/organisert og er forbudt (animaliehygieneforskriften §21). HOD avviste oppmykning i 2021.
- Pasteurisert melk krever godkjent meierivirksomhet — ikke aktuelt for bonde.
- **Lovlig:** produkter *av* rå melk (ost, syrnet melk, rømme, smør) + lavpasteurisert melk.
- Bekreftet i praksis hos Dyrket: surmelk upasteurisert, kefir upasteurisert (syrnede = lov), helmelk *lavpasteurisert* (varmebehandlet = lov). Ingen rå drikkemelk.
- Konklusjon: meieri-kategorien = syrnet + lavpasteurisert + foredlet, aldri rå drikkemelk.

**Generelle dokumentasjonskrav for bonden (Mattilsynet):**

- Registrering/godkjenning via skjema “Ny matbedrift”; gårdsutsalg = aktivitet “Detaljomsetning og servering av mat og drikke”.
- Styringssystem/internkontroll basert på HACCP; grunnleggende kompetanse i næringsmiddelhygiene.
- Sporbarhet ett ledd opp/ned; for kjøtt sporbart tilbake til dyr/dyregruppe.
- Merking: ansvarlig produsent/virksomhet + varenavn på norsk; opphavsmerking for kjøtt.
- Kjøtt: slakting på godkjent slakteri med offentlig (betalt) kjøttkontroll; egen slakting kun til eget hushold.
- Økologisk: Debio-sertifisering for å bruke ordet “økologisk”.
- Utenfor Mattilsynet: MVA (15 % mat), bokføring/salgsbilag, regnskap, EHF mot offentlig/B2B.
- Kilde: <https://www.mattilsynet.no> (registrering og gårdsutsalg).

**Gjenstår å kartlegge:** full kategori-for-kategori-matrise (egg, honning, fisk, grønt, bær hver for seg).

-----

## 6. Prising og posisjonering (rammeverk låst)

**Galloways tre-linjers-ramme** (kilde: Scott Galloway / Prof G; jf. “The Algebra of Wealth” og offentlige foredrag):

- Tre linjer: kost å produsere (nederst), pris (midten), opplevd verdi (øverst).
- Margin = pris − kost. Kundens overskudd = opplevd verdi − pris.
- Sterk merkevare hever opplevd verdi → tar premium *og* utvider kundens overskudd samtidig.

**Anvendelse (80/50-regelen):** hev pris 50 %, hev opplevd verdi 80 % → kundens overskudd vokser. Premium aksepteres fordi opplevd verdi steg raskere enn prisen.

**Opplevd verdi heves nesten gratis** (løftearmer med lav marginalkost):

- Proveny/sporing (QR → gård, navn, bilde).
- Historie/identitet (Rory Sutherland: reframe svakhet til premium — “vokste fritt, ikke etter Bamas linjal”).
- Friksjonsfrihet (fraværet av REKO-smerten er verdi).
- Mening/impact (svinn redusert, bonde betalt) = status.
- Kvalitetsgaranti + kundeservice.

**Sutherland-mekanikken:** proveny-taggen *er* konverteringen fra liability til premium. Samme vare, to fortellinger: B2B = anonym råvare, lav pris; B2C = navngitt, dokumentert, fortalt, høyere pris. Prisdiskriminering på segment, ikke på vare.

-----

## 7. Veldedighetsarm / kryssubsidiering (rammeverk låst)

**First principles:** subsidie = margin trukket ut over kostnad. Du kan bare flytte *margin*, aldri *kostnad*. Lavtlønnet betaler ≤ kostnad, bemidlet > kostnad; spennet finansierer.

**Lovlige mekanismer (ikke skjult individpris):**

- Versjonering/selvseleksjon (budsjett vs. premium proveny-boks).
- Ordeal/friksjon (rabatt krever innsats → siler bort feil mottaker).
- Statusverifisering (koble på eksisterende behovsprøvd status).

**Arkitektur:**

- Stiftelse (egen juridisk enhet) finansiert av frivillige påslag + øremerket andel av premium-margin.
- Stiftelsen utsteder vouchers/rabattkoder til verifiserte husholdninger, innløses i app.
- **Ingen automatisk inntektsbasert individpris** — treffer GDPR art. 22.

**Inntektsverifisering:** ikke kredittsjekk (ulovlig her, se §13). Bruk Skatteetatens *samtykkebaserte inntektsdeling* (samme rail som banker bruker ved lånesøknad) — verifisert kilde, mindre svindel.

**Subsidien retter seg mot grønt-forward sunn kurv, ikke premium protein.** (Se tall i §14.)

-----

## 8. Fortrinn: kost→aktivum-inverteringer (strategisk kjerne)

Det durable er strukturelt, ikke teknologisk. Seks ting er kostnad for andre, men null/profitt for oss:

1. **Ukurant vare** — andres avfallskost; vårt lager til ~0 med margin. Ingen vil konkurrere om den.
1. **Arbeidskraft (iVekst/NAV)** — andres lønnskostnad; for oss subsidiert/inkludering (se §9, §12).
1. **Sporbarhet/ESG-dok** — andres compliance-kost (CSRD); vårt biprodukt vi selger.
1. **Sentrallager/kjølekjede** — Odas dominerende faste kost; nesten fraværende hos oss (bil + kasse).
1. **Kundeanskaffelse (CAC)** — andres annonsekost; vår via bonden som tar med REKO-kunder ≈ 0.
1. **Markedsføring** — andres produksjonskost; vår proveny-historie som biprodukt.

**Teknologiske fortrinn (ekte, men replikerbare på 12–18 mnd):**

- Dynamisk QR chain-of-custody (proveny + HACCP + markedsføring i én tag).
- Rute-som-lager-plukk (plukk/bekreft i bil — den “ikke-utbredte” teknologien).
- Svinn-matchingsmotor (allokering av ferske, tidskritiske ukurant-partier i færrest transaksjoner).
- Samtykkebasert inntektsverifisering.

**Moaten er relasjoner, ikke kode:** REKO-bøndenes tillit, iVekst-avtaler, bonde-for-bonde-onboarding. Tid og tillit beskytter, ikke teknologien.

-----

## 9. Drift i distriktet + AI-muliggjort arbeid (retning låst, kartlegging neste fase)

**Riktig ramme (norsk, ikke amerikansk):** arbeidslinja. AI **senker kompetanseterskelen, ikke lønnen.** En jobb som før krevde høy formell kompetanse gjøres mulig for noen uten den, fordi systemet bærer kompleksiteten. Personen blir reelt produktiv. Statlige virkemidler brukes slik de er ment: skape varige distriktsarbeidsplasser for folk som ellers står utenfor.

**Frikobling:** admin/drift kan ligge hvor som helst med internett. Etableringssted (jakt AGA + tilskudd + sulten kommune + arbeidskraft) ≠ pilot-nedslagsfelt (jakt bonde-/REKO-tetthet + befolkning).

**Opplæring som infrastruktur:** AI + verifisert forskning bygget inn i de ansattes arbeidsflate; onboarding, faglig oppslag og kvalitetssikring skjer i grensesnittet. Lønnstilskudd finansierer *opplæringsperioden* til selvgående — bro, ikke krykke.

### 9.1 Skrova-testen: dekomponering flyttbart vs. ikke (verifisert juni 2026)

Riktig test av frikoblingen er ikke kundeplassering, men **etableringssted**: kunne en slik bedrift vært startet og drevet fra et utkant-sted (Skrova, Vågan) i dag? Målt per rolle mot reell komparativ — Dyrket.no AS (org.nr. 913 736 818, ~14 ansatte, alle navngitt; registrert Tjernsliveien 8, 3538 Sollihøgda — *ikke* Oslo sentrum, og *ikke* pga. kunder, men pga. nærhet til produsent-/logistikknett + arbeidskraftpool):

|Funksjon (Dyrket, faktisk)                              |Skrova i dag?|Hvorfor                                                       |
|--------------------------------------------------------|-------------|--------------------------------------------------------------|
|Lager/plukk/logistikk (~5)                              |Nei          |Bundet til vareflyt/produsent-/kundegeografi, ikke kompetanseby|
|Software + tech (2: programvareutv. + teknologiansv.)   |Ja           |Rent fjernarbeid over fiber                                   |
|Daglig leder, forretningsutvikler, marked (3)           |Ja           |Fjern; reiser ved behov, ikke bosted                          |
|Kvalitet, produkt (2)                                   |Ja           |Mest fjern; periodisk produsentbesøk = reise                  |

Resultat: ~9 av 14 roller (~60–65 %, hele det kognitive/admin-laget) er Skrova-kjørbare i dag (Vågan har 90–100 % fiberdekning; Skrova har høyhastighetsfiber). Det fysiske laget er bundet til produsent-/kundegeografi uansett HQ. **For Kortreist er andelen ~100 %**, fordi det fysiske lageret alt er designet bort (§3) og distribuert inn i pilotregionen — dette validerer frikoblingen empirisk: Dyrkets lager ligger på Sollihøgda fordi det *må* ligge nær vareflyten, ikke fordi kompetansen bor der.

Oda (org.nr. 912 262 510, 1 108 ansatte, 18 500 m² megalager) er feil komparativ for etableringstesten — moden, kapitaltung logistikk, fysisk kjerne irreduserbart storbybundet. Riktig komparativ er Dyrket-skala, ikke Oda-skala.

**Falsifiserbar kjernetest:** Dyrket driver hele software/tech-funksjonen på 2 navngitte personer. Det er benchmarket eiers primærdata (pro app-produksjon ~3 mnd solo med Claude Code) skal måles mot: kan en opplært lokal + AI + eiers pakkede arbeidsflyter matche det? Hvis ja, kollapser tech-laget til ~1 supervisert lokal.

### 9.2 Fire verifiserte konkurransepåstander (juni 2026)

1. **Sentral geografisk plassering mindre viktig — bekreftet.** Fjernarbeid + AI oppløser geo-barrierer; talent-desentralisering akselererer. Kilde: Allwork 2026.
2. **Etablerte sliter med AI-implementering pga. legacy/rutiner; oppstart slipper — sterkt bekreftet.** MIT «GenAI Divide» 2025: ~95 % piloter uten målbar effekt, legacy/data-siloer er flaskehalsen. *Tallet 95 % er omstridt — bruk retningen, ikke tallet, i søknad.* Spesialisert leverandørverktøy lykkes ~67 % vs. intern bygging ~1/3 så ofte. Kilder: Fortune/MIT, NFX, Tech Panda.
3. **Gammel formell kompetanse mindre viktig — sant og presist:** papirer ↓, dømmekraft/tilpasningsevne ↑. Gulvet flyttes fra «å kunne faget» til «å vurdere om svaret stemmer».
4. **Konvergens/forbigåelse — betinget sant.** Holder der etablertes fortrinn *er* den gamle rutinen (back-office, arbeidsflyt, software); *ikke* mot fysisk/kapital-skala (Odas logistikk). For Kortreist: ingen leapfrog mot Odas lager, reell leapfrog mot det kognitive/admin/software-laget.

**METR-avgrensning (verifisert primærkilde, juli 2025):** erfarne open source-utviklere ble 19 % *tregere* med AI — men på egne, store, *kjente* kodebaser; studien sier eksplisitt at funnet plausibelt ikke generaliserer til mindre erfarne / ukjente domener (METR endret eksperimentdesign feb. 2026). Produktivitetspåstanden avgrenses til greenfield/boilerplate; nybegynner-på-supervisert-agentisk-flate er populasjonen studiens negative funn *ikke* dekker. Eiers «tregere uten, ubrukelig med» er konsistent med dette.

### 9.3 Utdanningstid-modell (blank → topp-kvalifisert, 12–36 mnd)

Prinsipp: **instrumentér arbeidet, ikke bygg separat LMS.** Council/eval-scoren (§15) er samtidig kvalitetssikring, læringssignal og gamification-substrat; eval-pass-rate per oppgavetype *er* fremdriftsbaren/kompetansestigen.

Fallende opplæringsandel (estimat, justerbar driver — hører hjemme i enhetsøkonomi-regnearket):

- **Mnd 0–3:** ~50 % strukturert opplæring / ~50 % supervisert produksjon (lav-blast-radius-oppgaver).
- **Mnd 4–12:** ~20–25 % opplæring, økende selvstendig produksjon.
- **Mnd 12–36:** ~10–15 % kontinuerlig (frontier flytter seg; læring treffer aldri null).

Aligner mekanisk med NAV-lønnstilskudd (40 % → 30 % over året, §14): tilskuddet finansierer den fallende opplæringsandelen = bro, ikke krykke. Kulturanker: **fagbrev/læretid, ikke amerikansk bootcamp** (arbeidslinja); intern «fagbrev-ekvivalent» sertifisering ved kriteriebasert terskelpassering.

**Gamification-regel (ufravikelig):** belønn *dømmekraftskvalitet* (fanget hallusinasjon, korrekt ruting av høy-blast-radius-sak), **aldri gjennomstrømning** — volumbelønning produserer jobbslaps (faktaark Del 1). Mestring = du rykker opp i et oppgavedomene når eval-pass-raten holder over terskel over tid. Krever **kohort** (>1 lærling) for sosial forsterkning → cluster (§9.4).

### 9.4 Cluster + interkommunalt samarbeid (cold-start-løser; generaliserbart §16-mønster)

To sider, sterkest kombinert:

**(a) Privat distrikts-cluster (tilbudssiden).** Flere tynne AI-native selskaper (1–3 personer + AI hver), spesialisert — ett regnskap, ett kundeservice, ett software/saksbehandling — samlokalisert/koblet, som deler AI-infrastruktur + verifikasjonsarkitektur + opplæringskohort. Form: aksjelov / samvirke (SA) / kontrakt + databehandleravtaler — *ikke* kommuneloven. Bærer fikskosten av AI-native kapabilitet + kohorten som ingen enkeltbedrift bærer alene; gir redundans (fravær-/sykdomsdekning) og de facto lokal tilstedeværelse per kommune.

**(b) Poolet offentlig etterspørsel (etterspørselssiden).** Kommuner samler etterspørsel via **kommunalt oppgavefellesskap (kommuneloven kap. 19** — laget for felles admin-tjenester: HR, IKT, arkiv**)** eller vertskommune (kap. 20), og kjøper fra clusteret. Hever kontraktsverdi, gir forutsigbar etterspørsel. Matcher STYRK direkte: «regionale koordinatorer» og «offentlige innkjøp som forutsigbar etterspørsel» (§14).

**Syntese:** (a) + (b) er en to-sidig cold-start-løsning — clusteret deler tilbudssidens fikskost, oppgavefellesskapet stabiliserer etterspørselen — *og* clusteret er substratet som gjør den kohortbaserte, gamifiserte opplæringen (§9.3) mulig.

**Forbehold (verifiser juridisk før design låses):**

- **Datadeling.** «Deler all nødvendig informasjon» på tvers av separate juridiske enheter + kommuner treffer GDPR + offentleglova + arkivlova. Krever lovlig grunnlag + databehandleravtaler; person-/saksdata kan ikke deles fritt. Scope stramt.
- **Anskaffelser.** Et privat cluster er *ikke* utvidet egenregi (kommunene eier det ikke) → ordinær konkurranse etter anskaffelsesregelverket gjelder; terskelverdier og konkurranseplikt må håndteres.

### 9.5 Empirisk bevis — eier-case (juni 2026)

**Del A bevist [V]** (kilde: `Bevisrapport_AI_kompetanse.md`, git-verifisert): eier produserte på 64 kalenderdager (første commit 2026-04-02 → 06-04; abonnement aktivt ~2 mnd, nedre grense fra første commit) 17 git-repoer / 413+ commits, 4 live deployments, 3 Next.js-apper med build + typecheck exit 0, en Rust/Tauri-app som kompilerer, 6 MCP-servere, 233 pytest-tester samlet — pluss en pakket, kopierbar verifikasjonsmetode (Karpathy-mønster, CC-loop, hooks, eval-rubrics, subagenter).

**E7 (ikke-utvikler-premisset) — LÅST [V]:** eier oppgir PC-bruk siden 1984 uten noensinne å ha programmert (kun brukt software); git viser ingen eier-kode før 2026-04. Premisset er ikke lenger antagelse.

**Innholdskvalitet — verifisert via Innovadoras-audit [V]** (kilde: `Innovadoras_Audit_Report.md`, 29-agent-revisjon mot primærkilde BOE/AEPD/AEAT/BOP): rå-output *bygde rent* (build + typesjekk exit 0), men inneholdt reelle juridiske/faktiske feil en ikke-ekspert + AI *ikke fanget alene* (3 kritiske blokkere: manglende CIF, manglende handelsregister-oppføring, cookie-banner; 2 faktafeil: utdatert RDL 7/2026-status, feil ICIO-Orihuela-påstand). Verifikasjonsarkitekturen fanget alt.

**Skjerpet Del A-påstand:** ikke «ikke-ekspert + AI → korrekt output», men «**ikke-ekspert + AI + verifikasjonsarkitektur → korrekt, regeletterlevende output**; verifikasjonslaget er bærende, ikke valgfritt». §15/council-eval-tesen demonstrert på et live kommersielt produkt med juridisk innsats. (innovadoras.es er et eget prosjekt, brukt her kun som dokumentasjon/bevis — ikke en Kortreist-leveranse, ikke gjenstand for endring herfra.)

**Gjenstår på Del A:** kjør `cargo test` i kontrollrom (113 påståtte tester [V/H]→[V]) — eneste tekniske restpost; E7 alt låst. Del B (overførbarhet til andre subjekt) ikke bevist — eget forsøk = Kortreist-kohorten.

Reframing av ideell kandidat (dømmekraft-først) — låst i §9.6.

### 9.6 Dømmekraft-først kandidat og yrkesrettet AI-opplæring (ung + motivert)

**To verdiproposisjoner, begge gyldige:** *deploy* — eldre med krystallisert dømmekraft *nå*, AI fjerner utførelsesbarrieren → rask produktiv (jf. eier-case); *bygg* — ung+motivert+plastisk bygger dømmekraft over 12–36 mnd, scaffold + eval-lag bærer underskuddet mens den vokser. Kortreists ungdomsfokus = bygg-modellen. (Statistisk støtte: ledighetsøkningen 2025 var i hovedsak 15–24 år; 111 000 unge i utenforskap. Kilde: SSB/NAV.)

**Verifiserte ankre:**

- *Bloom 2-sigma* [V]: én-til-én-veiledning gir +2 standardavvik over klasserom (Bloom 1984); var uskalerbart pga. kost. AI skalerer det. Én studie: AI-veileder doblet læringsgevinst, 20 % mindre tid. Avgjørende forbehold fra forskningen: gevinsten kommer fra *pedagogiske stillas og rekkverk*, ikke fra algoritmen rå. Kilde: Learnedly; Josh Brake (kritisk).
- *Kognitiv offloading* [V]: *svakere* utgangselever som offloader for mye til AI får dårligere retention, problemløsning og motivasjon («cognitive debt», EEG-målt). Sterke elever bruker AI strategisk; svake lar AI bypasse selve læringen → overflatelæring (jobbslaps på læringsnivå). Det avgjørende er at frigjort kapasitet *omdirigeres til meningsfullt arbeid*. Kilde: arXiv 2509.21972; RM Compare 2025.
- *Nevroplastisitet* [V]: ungdom lærer raskere (mer effektiv nevral reorganisering); eldre *beholder* plastisitet, men tregere/mindre effektivt. Favoriserer ungdom for bygg-modellen. «Dårligere plastisitet» holder; «kan ikke lære» gjør det ikke. Kilde: PubMed 39486523; PMC6128435.

**Designgrep — ung = LLM:** lærlingen og AI-en er to *høy-kapabel-men-ugrunnede* komponenter — produserer flytende output, mangler dømmekraft til å vite når det er feil. *Samme* verifikasjonsarkitektur (council/eval/scaffold/supervisjon) vikler inn begge. Etter hvert som lærlingens dømmekraft grunnes, senkes scaffold-vekten — slik man letter på rekkverk rundt en modell man stoler mer på. Ett scaffold-system, to ugrunnede komponenter. Scaffolden bygget for AI-en *er* arkitekturen for mennesket.

**Pensumet = metoden som virket for eier:** metodikk først (ikke domeneinnhold), hente→destillere metodikk, scaffold + AI utfører + eval verifiserer. Eier er eksistensbeviset (E7 [V], 64 dager, §9.5). Lærlingen speiler eiers egen scaffold. Scaffold-styrke ∝ omvendt erfaring: mer uerfaren → tyngre scaffold tidlig, avtagende (jf. fallende opplæringsandel §9.3).

**Motivasjon som seleksjonsgulv** [H]: legges ved siden av lesegulvet + digital dømmekraft (§9.3). Motivasjon + felles-mål-forpliktelse er et *utvelgelseskriterium*, ikke noe opplegget skaper. Adresserer survivorship direkte (red team pkt 2): en motivert gründers kurve kan ikke overføres til en umotivert person → *velg* for motivasjon. Ærlig konsekvens: poolen smalner til «motivert, lærevillig ungdom», ikke «all ledig ungdom».

**Ærlig caveat til «gjør det som eier gjorde»:** eiers råstoff var ~50 år elitedømmekraft (toppmegler/innkrever) anvendt på metodikk-destillasjonen. Ungdom bruker samme metode med *mindre* dømmekraft å anvende → eval-lagene og scaffolden må kompensere mer, output-kvalitetstaket er lavere til dømmekraften bygges, rampen er lengre. Ikke en dealbreaker — det er *derfor* scaffolden er tyngre.

**Anti-offloading-design = make-or-break:** belønn dømmekraftskvalitet og aktiv konstruksjon (fanget feil, begrunnet valg, parafrase/syntese), *aldri* gjennomstrømning eller passiv svar-mottak. Identisk med §9.3-gamification-regelen, nå forankret i offloading-forskningen.

**Dobbel ressurs, ett system:** eldre (krystallisert dømmekraft) bemanner lokal daglig supervisjon (lag 3, §9.4) og mentorerer ungdom som bygger dømmekraft. Begge utenforskaps-reservoarer i samme modell.

**Yrkesrettet anker:** koble til fagbrev/lærlingordning/praksiskandidat, eller intern «fagbrev-ekvivalent» ved kriteriebasert terskelpassering (eval-pass-rate).

**Status:** modellen er verifisert og låst som retning. Uke-for-uke-progresjon bygget for rollen nettside-/innholdsproduksjon (`Kortreist_Opplaering_uke_for_uke.md`): 12 uker i detalj + månedsbolker til 36 mnd, med eval-terskler, scaffold-vekt, anti-offloading-krav og mestringsstige. Hele progresjonen er [H] designhypotese til kjørt på en faktisk kandidat. Del B-beviset (at en ung+motivert kandidat når dette) gjenstår — Kortreist-kohort-forsøket.

-----

## 10. Tilskudd og virkemidler (triagert — se §13 for eliminerte)

**Designregel:** modellen må være lønnsom på take rate + spread + data *uten en eneste tilskuddskrone*. Test per krone: “Forsvinner ordningen i morgen, overlever vi?” Hvis nei → avvis som styringspinne. Tilskudd brukes kun til (a) akselerasjon og (b) engangs-infrastruktur. To regnskap: kjernedrift (selvbærende) og tilskuddsfinansiert akselerasjon (atskilt).

**Beholdt (solid kvalifisering):**

- Innovasjon Norge oppstart-/markedsavklaringstilskudd (primær oppstartsvei; non-dilutive).
- SkatteFUNN (kun reell F&U: matchingsmotor, rute-plukk-system — avgrens stramt).
- NAV lønnstilskudd via iVekst (strukturelt trygt: deres finansiering for tjeneste de er finansiert til å levere).
- Offentlige innkjøp (ikke tilskudd, men politisk medvind-kanal; STYRK anbefaler det eksplisitt).

**Rapporten (STYRK) som vektstang:** flytter oss fra “gründer med idé” til “privat aktør som løser et forskningsdokumentert nasjonalt problem”. Åpner: IN-/bygdemidler, Statsforvalteren som døråpner, medlemsorganisasjoner (Bondelaget/Småbrukarlaget/Økologisk Norge — var i prosjektgruppen) som kanal til bøndene, offentlige innkjøp, og forskningsmiljøet (Telemarksforsking/NIBIO/HVL) som validering. **Forsiktighet:** ikke oversell statlig tilknytning vi ikke har; bruk rapporten som referanse, ikke som påstand om at noen står bak oss.

-----

## 11. REKO-migrering og friksjonspunkter (kartlagt)

**REKO er konkurrenten OG beviset på etterspørsel** (over 400 000 medlemmer). Etos: “uten mellomledd, rettferdig til bonden.” Vi *arver* etoset, fjerner friksjonen.

**REKO-smerten (verdireservoaret vårt):**

1. Facebook-fengsel (uten FB er du ute).
1. Manuell bestilling (kommentar i tråd, ingen handlekurv).
1. Betaling utenfor (Vipps manuelt, hver bonde for seg).
1. Fast tid og sted (bom på vinduet = ingen varer).
1. Ingen levering (alltid oppmøte).
1. Ingen sporing/bekreftelse.
1. Utsolgt-kaos (først til mølla, ingen lagerstatus).
1. Ingen kundeservice/garanti.
1. Fragmentert (hver bonde = egen tråd, ingen mikset kurv).

**Migreringsmekanikk:** verv REKO-bøndene først; la bonden ta med sine egne kunder (bonden er vektoren, tilliten følger ham); behold henting som *valg*; vis bonde-marginen eksplisitt; posisjon “REKO som faktisk funker”. Kilde REKO-prinsipper (gratis, enkelt å administrere): Håndbok for REKO-ringen, Norsk Bonde- og Småbrukarlag, <https://www.smabrukarlaget.no>.

### 11.1 Konkurrentkirkegården → moat (verifisert juni 2026)

Markedskartlegging av 16 aktører mot Brreg enhets-/regnskapsregister (`markedskartlegging/aktorer.md`, verifisert 2026-06-06) viser at den rene B2C-lokalmat-appen er en kirkegård: Matfra.no DØD (slettet 2025-08-07), Lokalmatringen DØD (2025-05-30), Fuud DVALE (omsetning 1 269 kr 2024, −2,56M), LocalFood DVALE (0 kr 2024, −752k), Dagens REBRANDET vekk (→ Foovi, B2B-software). Premium-benchmarken Dyrket er LIVE men taper −11,9M på 48,7M omsetning (2024). Eneste lønnsomme digitale aktør er B2B-grossist (Godt Lokalt AS +178k; DLVRY selv −59M).

**Vi får til det de ikke kunne fordi vi ikke gjør det de gjorde.** Dødsårsak → vår mekanisme:

|Dødsårsak (verifisert)|Vår motmekanisme|Status|
|---|---|---|
|Tom markedsplass / cold-start (LocalFood 0 kr, Fuud 1 269 kr)|Arve befolket marked: REKO-migrering, bonden tar med egne kunder, CAC ≈ 0 (§8, §11)|Uprøvd — migrerer ingen ring, dør vi samme død|
|Ingen kostnadsmoat; VC-brenning (DLVRY −59M)|Kost→aktivum-inverteringene (§8): ukurant vare, inkludert arbeid, compliance, ingen hub, CAC, markedsføring|Reell struktur; tilskuddsavhengige ledd må bestå §10-test|
|Tapte mot gratis REKO|Bli «REKO som funker» — arve etos, fjerne de ni friksjonspunktene (§11), ikke konkurrere på pris|Posisjonsfortrinn, reelt|
|Premium hjemlevering brenner penger (Dyrket −11,9M)|Ingen sentrallager-capex (bil-som-plukkelager §3); kjernevare kjøpt nær 0 med spread — tjener på gapet på svinn, ikke på videresalg av premium-gårdspris|§17.3 viser tetthet *ikke* automatisk løst|
|Solgte samme produkt (kjøp lokalmat via app) til samme premium-kunde|Endre kategori: matsvinn→ressurs (§1, §4). B2B vil ha billig under-spec; bonden vil monetisere det som råtner — ingen av de døde rørte svinn|Kjernedifferensiator; spread ved volum uprøvd|

**Ærlig konklusjon:** kirkegården beviser at den *nakne* modellen feiler — ikke at vår overlever. Vi har endret kategori (svinn), kostnadsbase (inverteringer) og kundeanskaffelse (arve, ikke kjøpe) samtidig. Men overlevelse avgjøres av tre uprøvde ting: **REKO-migrering faktisk skjer, rutetetthet nås (§17.3), og matsvinn-motoren gir spread ved volum.** Kirkegården er like mye vår advarsel som vår validering.

-----

## 12. Bonde-modulen (kile, STYRK-validert)

**Kile (evidensbasert, ikke antatt):** bondens #1 skjulte kostnad er egen ulønnet tid. Modulen må *spare tid* og *hjelpe prissetting* — ikke være “enda en kanal”. Må være gratis (take rate kun); abonnement på bonde med <100k omsetning er dødfødt.

**Lock-in-mekanikk:** når bonden pakker og signerer, genereres samtidig sporing + merking + HACCP-logg + salgsbilag + betaling + EHF-/regnskapseksport. Generisk CRM gjør ingenting av dette. Verktøyet er ikke noe han bruker *ved siden av* salget — det *er* salget, og compliance faller ut gratis.

**Kartlegging:** start hos REKO-bønder; bli med på full salgssyklus (pakk→lever→avstem→dokumenter), tidsmål hvert ledd; bygg bort største tidstyv først; bruk timer-spart-tallet som selgerargument til neste bonde.

-----

## 13. Eksploderte/forkastede punkter (med begrunnelse)

|# |Forkastet idé                                                         |Hvorfor eksplodert                                                                                                                                                                                                                                |Kilde                  |
|--|----------------------------------------------------------------------|--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|-----------------------|
|1 |**Selge rå drikkemelk i app**                                         |Forbudt; app-salg = regelmessig/organisert (animaliehygieneforskriften §21). HOD avviste oppmykning 2021.                                                                                                                                         |snl.no / Mattilsynet   |
|2 |**Pasteurisert melk fra bonde**                                       |Krever godkjent meierivirksomhet — ikke aktuelt.                                                                                                                                                                                                  |Mattilsynet            |
|3 |**Sentral hub/lager**                                                 |Bryter “én berøring”, legger til håndteringsledd og kost på vare som alt er marginal. Erstattet av bil-som-plukkelager.                                                                                                                           |Designvalg             |
|4 |**Nasjonal distribusjon**                                             |Ferskvare + nasjonalt + desentralisert = dyr kjølekjede; dreper enhetsøkonomi og kortreist-løftet. Valgt lokal/regional.                                                                                                                          |Designvalg             |
|5 |**Egen kjølebil**                                                     |Unødvendig — kassen er kjøleenheten (Meny-modellen).                                                                                                                                                                                              |urbantz.com (Meny-case)|
|6 |**Kredittsjekk for inntektsverifisering**                             |Ulovlig: kredittopplysninger krever saklig behov knyttet til kredittevne; rabatt er ingen kredittsituasjon. Samtykke uegnet (ikke frivillig når gitt for å motta fordel). Datatilsynet-gebyrer 75k–1M. Måler dessuten betalingsevne, ikke inntekt.|Datatilsynet           |
|7 |**Automatisk inntektsbasert individpris**                             |GDPR art. 22 (automatiserte avgjørelser) + diskrimineringsvern. Erstattet av voucher (lik pris, rabatt fra stiftelse).                                                                                                                            |GDPR                   |
|8 |**Surveillance/personalized pricing (USA-modell)**                    |Ulovlig her (art. 22, åpenhet, diskriminering) OG etisk invertert: rammer den mest desperate hardest — motsatt av Robin Hood-målet.                                                                                                               |FTC 6(b)-studie; EPIC  |
|9 |**Skjulte gebyrer / drip pricing / mørke mønstre for å skjule margin**|Regulert/ulovlig (EU Omnibus, markedsføringsloven, angrerett) OG merkevaregift for et transparens-merke. Erstattet av “usynlig via ikke-sammenlignbarhet” (spread, bundling, unik SKU).                                                           |Forbrukertilsynet / EU |
|10|**30 % under Kiwi på meat/dairy-tung kurv**                           |Strukturelt umulig: vi taper mot industriell skala på kjøtt (paritet på lavverdistykker) og meieri (Tine-skala). −30 % oppnås kun på grønt-forward kurv.                                                                                          |Egne tall, se §14      |
|11|**Subsidiere premium protein til lavtlønnede**                        |Gapet for stort (462 kr/kg kylling); subsidiematematikken sprekker. Subsidier billige basisvarer i stedet.                                                                                                                                        |Dyrket-priser, §14     |
|12|**“Billig arbeidskraft-arbitrasje” via lønnstilskudd**                |Feil ramme: langtidsledig ≠ kvalifisert for varig lønnstilskudd (krever varig nedsatt arbeidsevne). Tilskudd kompenserer lavere produktivitet og revurderes hvert halvår. Riktig ramme = inkludering/kompetanseheving.                            |nav.no                 |
|13|**Hamarøy/Drag som etableringssted**                                  |Forkastet av eier (uten videre begrunnelse). Søk andre alternativer. Merk: Tysfjord oppløst 2020, Drag nå i Hamarøy, sone IV (5,1 %), ikke nullsonen.                                                                                             |Bruker-beslutning      |
|14|**Bonde-abonnement (betalt SaaS som inngang)**                        |Bønder med <100k omsetning er ekstremt prissensitive; dødfødt. Freemium/take rate i stedet.                                                                                                                                                       |STYRK                  |

-----

## 14. Tallfesting (faktiske tall med kilder)

### Priser – Kiwi (butikk-referanse)

- Kjøttdeig storfe: ~70–80 kr/pakke (400 g) ordinært → ~180 kr/kg. Kilde: Gjerrigknark.
- Kyllingfilet naturell: 119 kr/kg; kyllinglår fryst 2 kg = 129,90 (~65 kr/kg); poteter løsvekt 15 kr/kg; gulrøtter 750 g = 25 kr (~33 kr/kg). Kilde: Gjerrigknark uke 11-2026.
- Løk ~28 kr/kg, kål ~25 kr/kg, egg ~3,5 kr/stk, yoghurt naturell ~35 kr/l (estimat).
- Grønt generelt (2023-referanse): gulrot/potet/kål under 20 kr/kg; løk/kålrot under 30 kr/kg.

### Priser – Dyrket.no (lokalmat premium, ~3x butikk)

- Øko kyllingbryst 462 kr/kg; yoghurt 96 kr/l (naturell), 173 kr/l (øko).
- Storfe: kjøttdeig øko 337 kr/kg → ytrefilet 760 → indrefilet øko 844 kr/kg (2,5x spenn i ett dyr).
- Frilandsgris-kasse 6,9 kg = 224 kr/kg blandet (billigere enn ytrefilet 280 alene — nose-to-tail).
- Ost: brie øko 695 kr/kg, modningsost 750 kr/kg, prim 440 kr/kg.
- Melk: surmelk upasteurisert 64 kr/l, kefir øko 53 kr/l, helmelk lavpasteurisert 48 kr/l.
- Kilde: dyrket.no (skjermbilder, juni 2026).

### Synthetisk kurv 4 pers/uke (illustrerer struktur — bytt inn reelle tall i modell)

- **Kiwi meat/dairy-kurv ≈ 754 kr → mål −30 % = 528 kr.**
- Kortreist kost-å-levere samme kurv ≈ 715 kr → **gap = 187 kr subsidie/uke** (tungt; kjøtt/meieri kan ikke slå Kiwi).
- **Grønt-forward kurv:** Kiwi ≈ 509 kr → mål 356; kortreist kost ≈ 382 → **gap = 26 kr/uke** (nesten selvbærende).
- **Konklusjon:** ukurant grønt faller 70–80 % under Kiwi = hele motoren. −30 % er en *kurvsammensetning*, ikke en pris. Binder affordability til ernæring (mer grønt/belgvekster) og matsvinn.
- Finansiering: ~1 premium-handel bærer ~2 lavinntektskurver (grønt-forward).

### Veldedighetsmarked (kontekst)

- Rene private pengegaver: ~3–5 mrd kr/år (ofte sitert ~4,4 mrd). Bredere “anskaffede midler” ~19,2 mrd (2017, Deloitte).
- 65 % av nordmenn ga en gave siste år; snitt fast giver ~2 167 kr/år; 87 % av faste gaver går til ti organisasjoner.
- **Implikasjon:** ikke konkurrer i gavemarkedet (de ti store eier det). Hent fra *matbudsjettet* via margin. Norsk dagligvare omsetter ~200 mrd/år; promiller av matkroner slår hele gavemarkedet.

### Skatt (gavefradrag)

- Maks gavefradrag 25 000 kr/år (2026), min 500 kr per org, fradrag i alminnelig inntekt (22 %).
- 50 000 kr gave → kun 25 000 fradragsberettiget → besparelse 5 500 kr. Grensen redusert fra 50 000 til 25 000 fra 2022.
- Forutsetter §6-50-godkjent org på Skatteetatens liste som innrapporterer givers fnr.
- Kilde: Skatteetaten (forskuddsutskrivingen 2026).

### Differensiert arbeidsgiveravgift (2026)

- Sone 1: 14,1 %; 1a: 10,6 % (til fribeløp 850 000); sone 2: 10,6 %; sone 3: 6,4 %; sone 4: 5,1 %; 4a: 7,9 %; **sone 5 (Finnmark + 7 Nord-Troms-kommuner): 0 %.**
- Sone V = Finnmark + Karlsøy, Lyngen, Storfjord, Kåfjord, Skjervøy, Nordreisa, Kvænangen.
- Innsatssonen (= sone V): AGA-fritak er største virkemiddel; redusert elavgift; barnefamilie kan spare ~207 000 kr/år; virkemidler ~7 mrd i 2026.
- AGA-fordel krever reell virksomhet/registrering i sonen (Skatteetaten har gjennomskjæringspraksis mot proforma).
- Kilde: Skatteetaten, regjeringen.no, Amesto.

### Lønnstilskudd (NAV, 2026)

- **Midlertidig, ordinær arbeidssøker (vanlig langtidsledig):** 40 % i inntil 6 mnd, deretter 30 %, maks 1 år.
- **Midlertidig, nedsatt arbeidsevne:** 60 % i inntil 1 år, deretter 50 %, maks 2 år; maks sats hevet til 75 %.
- **Varig lønnstilskudd:** kun varig OG vesentlig nedsatt arbeidsevne (NAV vurderer; alternativ kan være uføretrygd; midlertidige tiltak prøvd først). Kompenserer lavere produktivitet; revurderes minst hvert halvår; ~1 mrd kr i 2026 (egen budsjettpost fra 2026).
- **Viktig korreksjon:** langtidsledig ≠ varig tilskudd. Kilde: nav.no, Stortinget.

### STYRK-rapporten (Telemarksforsking rapport nr. 906, juni 2025)

Datagrunnlag: 31 intervjuer, spørreundersøkelse 170 svar, 5 regionale workshoper, nasjonal dialogkonferanse 70 deltakere.

- Median markedshage ~1,5 dekar; litt over halvparten Debio-/biodynamisk sertifisert; sertifisering oppleves kostbar/administrativt krevende.
- Mange < 100 000 kr årlig omsetning fra grønnsaker; misnøye med nettoinntekt økt siden 2021.
- Egen arbeidstid prises ikke inn; drift krever investering i kjøling/lager/tunnel.
- Kanalvurdering: gårdsutsalg/REKO = god kundekontakt, lave transaksjonskostnader; abonnement/andelslandbruk = forutsigbart men arbeidskrevende; **digitale plattformer = vekslende suksess, utfordres av logistikk og synlighet for konsument.**
- **Anbefalte tiltak (match mot Kortreist):** felles infrastruktur kjøl/pakkerom (→ iVekst-hub + bil-kjøl); regionale koordinatorer for felles levering/matkasser/markedsføring (→ vår modell); kurs i prisberegning (→ innebygd i bonde-modul); offentlige innkjøp som forutsigbar etterspørsel (→ B2B-kanal).
- **Gullnugget:** forskerne ber *staten* organisere det vi tilbyr *privat og ferdig*. Vi er det STYRK ber myndighetene bygge.
- Kilde: <https://www.agropub.no/fagartikler/sterk-ettersporsel-svak-lonnsomhet-hva-skal-til-for-a-styrke-markedshagene> ; rapport ISBN 978-82-336-0792-0.

-----

## 15. AI-muliggjort arbeid: kostnadscaset (sentral påstand i finansieringssøknad)

**Påstand som skal kunne bevises for kommune/fond:** AI flytter nødvendig kompetanse fra *formell utdanning* til *opplærbar dømmekraft*. En investering i AI-verktøy gjør det mulig for en person uten formell kompetanse å utføre arbeid som tidligere krevde 3–5 års utdanning.

**Hva endret seg 2015 → 2026:** fra smale klassifikatorer (krevde at et menneske alt kunne faget) til åpen kognitiv oppgaveløsning på instruks. Kompetanseområder som har kollapset: språk/skriving (formell B2B-norsk, oversettelse, kontraktsutkast), teknisk/programmering (naturlig språk → kode, no-code), research/syntese (regelverk, jus), domeneoppslag (Mattilsynet, kontoplan, merking — lært *i* arbeidet), kundeservice og admin/regnskap.

**Det som IKKE forsvinner (gjør caset troverdig):** dømmekraft og ansvar (noen må verifisere/eie resultatet — AI hallusinerer), ytterkant-saker (nye/tvetydige/høyrisiko), relasjon/tillit. Ærlig påstand: “AI komprimerer flere års utdanning til måneders opplæring i systemet, og flytter kravet fra *å kunne svaret* til *å vurdere om svaret stemmer*.”

**Kostnad per ansatt — arbeidshypotese 10 000 kr/mnd, komponentbrutt (verifiserte enhetspriser):**

- Frontier-abonnement (USD/mnd, kilde sentisight.ai / aipricing.guru, jan–jun 2026): ChatGPT Pro $200, Claude Max $100–200, Google AI Ultra $249,99, SuperGrok $30 / Heavy $300. Standard-tier konvergerer på ~$20.
- Realistisk miks (ikke alle maks til alle — behov styrer): f.eks. Claude Max $100–200 + ChatGPT Plus/Pro $20–200 + Google AI Pro $20 + evt. Grok $30 ≈ $170–450/mnd ≈ **1 900–5 000 kr/mnd**.
- Maskinvare amortisert: MacBook Pro + iPhone 17 Pro Max over 24–36 mnd ≈ **1 500–2 000 kr/mnd**.
- Annet verktøy/programvare (no-code, regnskap, domenespesifikt) ≈ **1 000–3 000 kr/mnd**.
- **Sum: ~5 000–10 000 kr/mnd per ansatt.** 10 000 kr er et forsvarlig øvre anker inkl. buffer.

**Argumentet:** 10 000 kr/mnd (~120 000 kr/år) i verktøy gjør én person produktiv i arbeid som ellers ville krevd en ansatt med 3–5 års utdanning (lønn 550 000–700 000+ kr/år). Verktøyet er driftsmiddel/kapital, ikke gode. Flere modeller gir dessuten *kryssverifikasjon* (ulike modeller fanger ulike feil) — en reell kvalitetsteknikk på høyrisiko-output, ikke overforbruk.

**MERK — neste fase:** dette caset skal bygges ut i egen dialog som systematisk kartlegging: hver oppgave → formell kompetanse krevd før AI → hvordan AI leverer den nå → residual dømmekraft → verktøy → verifikasjonsmetode → konkret kr-tall. Dagens programvarelandskap per oppgavedomene må kartlegges (eier mangler oversikt). Alle tall skal kildefestes og helst demonstreres (oppgave før/etter).

-----

## 16. Generell del: hva er overførbart til andre distriktsprosjekter

Disse byggeklossene er ikke spesifikke for mat og kan gjenbrukes i annen distriktsnæring:

1. **Frikoblet drift + AI-muliggjort kompetanse.** Hvilken som helst kunnskapsintensiv tjeneste kan legges til distriktet når AI bærer kompleksiteten og ansatte læres opp i systemet. Overførbart til: regnskap/admin-tjenester, kundeservice, saksbehandling, digital markedsføring, oversettelse, dataforedling.
1. **Tilskuddsdisiplinen (“styrke, ikke styre”).** To regnskap; tilskudd kun til akselerasjon/CapEx; “overlever vi uten ordningen?”-testen. Gjelder enhver distriktsetablering som vurderer offentlige virkemidler.
1. **Kost→aktivum-inverteringen.** Generaliserbart mønster: finn noe som er kostnad for etablerte aktører (avfall, compliance, CAC, arbeidskraft andre ikke vil lære opp) og gjør det til null/inntekt. Gjelder sirkulærøkonomi, gjenbruk, reparasjon, restråstoff.
1. **Forskning som vektstang + legitimitet.** Finn den offentlige rapporten som ber myndighetene løse problemet ditt, og vær den private aktøren som leverer. Åpner non-dilutive finansiering + kanaler via organisasjoner/statsforvaltere. Gjelder ethvert felt med politisk prioritet (beredskap, distrikt, inkludering, grønt skifte).
1. **Galloway/Sutherland-prising.** Konkurrer på gapet mellom opplevd verdi og pris, ikke på pris; hev opplevd verdi nesten gratis via historie/dokumentasjon/mening. Gjelder all distriktsproduksjon som ikke kan vinne på skala (håndverk, mat, reiseliv, design).
1. **Inkludering som drift, ikke veldedighet.** NAV-virkemidler + AI-opplæring = varige arbeidsplasser for folk uten formell kompetanse. Overførbart til all arbeidsintensiv distriktsvirksomhet.
1. **Migrer et eksisterende uformelt marked.** Finn et marked som alt finnes med dårlig UX (REKO-ekvivalenten i din bransje), arv etoset, fjern friksjonen. Gjelder mange Facebook-baserte distriktsmarkeder.

-----

## 17. Hvor vi er i planleggingen

**Låst (ende-til-ende sammenhengende):** konsept, navn, 3-sidig markedsstruktur, logistikk (bil-som-plukkelager, kasse-kjøl, lokal/regional), kvalitetsklasser/matsvinn-motor, inntektsmiks, prisrammeverk (Galloway/Sutherland), veldedighetsarm (grønt-forward, voucher, samtykkebasert verifisering), kost→aktivum-fortrinn, bonde-modul-kile (STYRK-validert), REKO-migrering, tilskuddsdisiplin og -triage, drift i distrikt via AI + inkludering (riktig ramme).

**Åpne beslutninger:**

1. **Pilotregion** — valgt “lokal/regional”, men *hvilken* gjenstår. Gater iVekst-partner, REKO-ring, bondekontakter.
1. **Etableringssted for drift/admin** — frikoblet fra pilot (pilot holdes fleksibel). Kriterier låst som justerbar scorecard (`Kortreist_Etableringssted_scorecard.xlsx`): harde gates (høyhastighets fiber, pool stor nok for kohort, NAV/iVekst-relasjon, reell virksomhet etablerbar) + vektede kriterier (AGA-besparelse, arbeidskraft-pool, sulten kommune/næringsfond, lokal lag-3-supervisjon, etableringskost). Sentral spenning: sone V (0 % AGA) vs. høy-utenforskap sone I (pool) trekker motsatt; pool-gaten slår AGA-fordelen i eksempelet. Tilskuddstest (§10) gjelder. Hamarøy forkastet; ingen kandidat valgt ennå.
1. **Enhetsøkonomi-modell** — BYGGET som driver-regneark (`Kortreist_Enhetsokonomi.xlsx`, §17.3). Struktur: bidrag per ordre (grønt-forward vs premium) → vektet bidrag → breakeven rutetetthet → to atskilte regnskap (selvbærende kjerne vs tilskudd, §10). **Alle tall er estimat [E] til erstattet med målt data (REKO-discovery §12).** Foreløpig kjøring (estimat-drivere): vektet bidrag ~105 kr/ordre, breakeven ~20 ordrer/rute, kjerne *ikke* selvbærende ved 25 ordrer/rute × 22 ruter/mnd (−29 000 kr/mnd) — viser at cold-start-flaskehalsen (§3) er reell og at volum/tetthet/take rate må opp før selvbærende. Modellen avgjør nå spørsmålet kvantitativt når reelle tall mates inn.
1. **AI-/distriktsarbeid-kartlegging** — påbegynt: dekomponering, fire påstander, utdannings- og cluster-modell verifisert og låst (§9.1–9.4). Gjenstår: oppgave-for-oppgave-matrise (egen fil) og kr-tall demonstrert før/etter.
1. **Profilering/visuell identitet** — navn låst, resten urørt.
1. **Full juridisk varematrise** per kategori (§5 delvis).
1. **GTM-sekvensering** (gjenstår). Bonde-onboarding-flyt skjerm for skjerm er nå dekket i kanonisk arkitekturdokument (`Kortreist_Arkitektur_kanonisk.md`) — sannhetskilde for app-bygging: domenemodell, pakk→signer-backbone (§12), QR-sporing (§8), alle rolleflyter, ikke-funksjonelle krav (epilepsi-UX, GDPR, juridiske hooks §5), MVP/demo-snitt for REKO, milepæl-roadmap, byttbar teknisk startpakke (anbefalt Expo/RN + Supabase). Selve appen ikke bygget; M0–M2 = REKO-demo.

**Kritisk sti (anbefalt rekkefølge):** (1) AI-/distriktsarbeid-kartlegging [neste dialog] → (2) velg pilotregion + etableringssted mot kriterier → (3) bygg enhetsøkonomi-modell for den regionen → (4) discovery hos REKO-bønder → (5) bonde-modulens funksjonsliste → (6) GTM.

-----

## 18. Kildeliste (for etterprøving)

- Mattilsynet (registrering, gårdsutsalg, IK-mat, sporbarhet, kjøtt): <https://www.mattilsynet.no>
- Animaliehygieneforskriften §21 / rå melk: snl.no + Mattilsynet
- Meny kjølekjede / Urbantz: <https://www.urbantz.com>
- Dyrket.no (priser): <https://www.dyrket.no>
- Datatilsynet (kredittsjekk/saklig behov)
- FTC surveillance pricing 6(b)-studie; EPIC
- Skatteetaten (gavefradrag §6-50, forskuddsutskriving 2026, samtykkebasert inntektsdeling): <https://www.skatteetaten.no>
- regjeringen.no (innsatssonen/tiltakssonen, soneinndeling AGA)
- nav.no (midlertidig/varig lønnstilskudd): <https://www.nav.no>
- STYRK / Telemarksforsking rapport nr. 906 (2025): <https://www.agropub.no/fagartikler/sterk-ettersporsel-svak-lonnsomhet-hva-skal-til-for-a-styrke-markedshagene>
- Håndbok for REKO-ringen, Norsk Bonde- og Småbrukarlag: <https://www.smabrukarlaget.no>
- AI-abonnementspriser 2026: <https://www.sentisight.ai/ai-price-comparison-gemini-chatgpt-claude-grok/> , <https://www.aipricing.guru/subscriptions/>
- Dyrket.no AS (struktur/ansatte/org.nr 913736818): <https://www.dyrket.no/contact> , <https://www.proff.no/selskap/dyrket.no-as/sollih%C3%B8gda/butikkhandel/IF40JUA10MC>
- Oda Norway AS (org.nr 912262510, ansatte/lager): <https://www.proff.no/selskap/kolonial.no-as/oslo/postordre-internetthandel/IF34Y9A10K9> , <https://www.tungt.no/article/view/830179>
- Skrova/Vågan fiberdekning: <https://www.lofotposten.no/na-far-denne-oya-og-flere-andre-steder-hoyhastighets-fiber/s/5-29-851864> ; SNL Vågan <https://snl.no/V%C3%A5gan>
- MIT «GenAI Divide» 2025 (95 % piloter / legacy-flaskehals; tall omstridt): <https://fortune.com/2025/08/18/mit-report-95-percent-generative-ai-pilots-at-companies-failing-cfo/> ; kritikk: <https://www.marketingaiinstitute.com/blog/mit-study-ai-pilots>
- Oppstart vs. etablert i AI-æraen: <https://www.nfx.com/post/startups-vs-incumbents-ai> ; legacy som flaskehals: <https://thetechpanda.com/why-legacy-systems-are-the-real-ai-bottleneck-in-the-mid-market/42792/>
- Fjernarbeid + AI desentraliserer talent: <https://allwork.space/2026/02/distributed-work-and-ai-are-redrawing-the-global-talent-map/>
- METR utviklerproduktivitet (19 % tregere, kjent kodebase): <https://metr.org/blog/2025-07-10-early-2025-ai-experienced-os-dev-study/> ; designendring feb. 2026: <https://metr.org/blog/2026-02-24-uplift-update/>
- Interkommunalt samarbeid (kommuneloven kap. 17–20, oppgavefellesskap kap. 19): <https://lovdata.no/lov/2018-06-22-83/kap19> ; KS: <https://www.ks.no/fagomrader/demokrati-og-styring/eierskap-og-interkommunalt-samarbeid/interkommunalt-samarbeid-etter-kommuneloven/>
- Galloway “tre linjer”-rammeverk: Scott Galloway / Prof G (offentlige foredrag, “The Algebra of Wealth”)
- Gavemarked: Deloitte / Fundraising Norge / Innsamlingskontrollen
- Kiwi-priser: Gjerrigknark (uke 11-2026)

> **Merknad om kilder:** priser og satser endres. Alle tall skal re-verifiseres mot gjeldende kilde før de brukes i en faktisk søknad eller presentasjon. Tall merket “estimat”/“arbeidshypotese” må erstattes med reelle målinger.