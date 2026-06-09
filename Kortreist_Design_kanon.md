# Kortreist — design-kanon (evidensbasert grunnlag for GUI)

**Dato:** 2026-06-07. **Metode:** deep-research, 5 parallelle agenter, kildefestet og red-teamet. **Status:** kanonisk grunnlag for omskriving av UX-spec (§8/§16), `theme.ts` og design-lint.
**Merking:** [H] høy tillit (primærkilde/studie) · [M] middels (sekundær/bransje) · [L] lav/omstridt (ikke bygg på). Fabrikerte tall som dukket opp i søk er forkastet eksplisitt.

---

## 0. Hva dette endrer fra v1

v1 bygde GUI på eierens epilepsi-/kognisjonsprofil (rolig, statisk, ingen animasjon, maks 5–7 valg). Det erstattes nå av kommersiell vinner-kanon: **glatt, bevegelsesrik, premium.** Tre ting fra v1 *beholdes* — ikke som hensyn, men fordi forskningen gjør dem til (a) lovpålagte gulv og (b) vinnertrekk: WCAG 2.1 AA, ingen blinking >3/sek, og `prefers-reduced-motion`. Se §6. Resten av epilepsi-restriksjonene fjernes.

Forskningen *bekreftet* flere v1-valg (én primærhandling, klart hierarki, restraint, anmeldelser, impact-teller) og *omstøtte* det blanket animasjonsforbudet og 5–7-taket.

---

## 1. Marketplace-avgjørende trekk (3-sidig — dette vinner eller taper, før estetikk)

Alle globale vinnere gjorde det samme mønsteret. Mappet til Kortreist:

- **Konsentrer tetthet i ett marked før spredning** — Airbnb (nabolag-for-nabolag), Uber/DoorDash (forsteder), Wolt (by-pilot), Oda (fulfillment-tetthet, ~3 min kjøretid mellom kunder). [H] → Kortreist: én pilotregion (§3/§17), ikke nasjonalt. Kilde: [Econsultancy/Oda](https://econsultancy.com), [ICONIQ/Wolt](https://medium.com/iconiq-growth), [Growth Playbook/Uber](https://thegrowthplaybook.substack.com).
- **Fjern friksjon på den knappe TILBUDS-siden først** — Uber sjåfør-garantier, Vinted fjernet 20 % selgeravgift (→ eksplosiv tilbudsvekst), Wolt tidlig utbetaling, TGTG fjernoppstart av merchants. [H] → Kortreist: bonde friksjonsfri (§2/§12), REKO-migrering. Kilde: [Vinted/The Big Byte](https://thebigbyte.substack.com), [Wolt Newsroom](https://press.wolt.com/245863).
- **Bygg tillit i selve kjøpsøyeblikket** — Uber live-kart (sjåfør/plate/ETA/pris fjerner usikkerhet), Depop sosial proof, Vinted escrow. [H/M] → Kortreist: sporing/QR + navngitt produsent.
- **Konkret konkurransehull å slå:** Too Good To Go taper på *før-kjøp-tillit* — ingen bilder, kun aggregert rating; brukere nøler og bruker «>4,3 rating» som go-signal. [M, uavhengige UX-teardowns] → **Kortreist sin proveny-modell (ekte produsentbilde + per-vare-historie + verifiserte anmeldelser) er det direkte motsvaret.** Kilde: [TGTG UX-case (Medium)](https://medium.com), [VisualFoodie](https://visualfoodie.com).
- **Impact som retensjons-krok, ikke spill-lag** — TGTG viser måltider reddet + CO2e per pose (~2,7 kg/pose); ingen badge/streak-gamification funnet. [M] → Kortreist: «svinn reddet / CO2 spart» som ærlig krok (matcher §1).

---

## 2. «Simple is difficult» — den glatte overflaten over tung infrastruktur

Mekanismen har navn, ikke bare smak:

- **HIG tre temaer som tokens:** *Clarity* (lesbar tekst i alle størrelser, presise ikoner), *Deference* (UI trekker seg tilbake; innhold/bilder fyller skjermen — Instagram gjorde chrome monokrom så «fargen kommer fra innholdet»), *Depth* (lagdeling + bevegelse koder hierarki). [H] Kilde: [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/), [It's Nice That/Instagram](https://www.itsnicethat.com/news/instagram-new-icon-and-ui-110516).
- **Maeda Lov 1 «Reduce» via SHE (Shrink/Hide/Embody):** skjul kompleksitet så det føles som magi. **Progressiv avsløring** (Nielsen 1995) er verktøyet — men maks ~2 nivåer, ellers går brukeren seg vill. [H] Kilde: [Laws of Simplicity](https://lawsofsimplicity.com/), [NN/g progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/).
- **Opinionated defaults er en av de sterkeste atferdsspakene som finnes:** organdonasjon ~90 % (opt-out) vs ~15 % (opt-in). Appen bestemmer, brukeren bekrefter. [H, fagfellevurdert] Kilde: [Johnson & Goldstein, Science 2003](https://www.dangoldstein.com/papers/JohnsonGoldstein_Defaults_Transplantation2004.pdf).
- **Fart ER premium:** Linear-følelsen er bygd på opplevd ytelse, ikke bare visuelt. Doktrine fra Linear: «spec er minimum, ikke målet», «reduser scope for å øke kvalitet», «beste design er opinionated». [H/M] Kilde: [Figma/Karri Saarinen](https://www.figma.com/blog/karri-saarinens-10-rules-for-crafting-products-that-stand-out/).
- **ADA-juryen belønner craft tilbakelagt av ekte engineering** («innovation, ingenuity, technical achievement»; vinneren Play = minimal flate + sanntids-sync på tvers av enheter), mikro-detaljer, og native plattform-tech (Dynamic Type, haptikk). [H] Kilde: [Apple ADA 2025](https://www.apple.com/newsroom/2025/06/apple-unveils-winners-and-finalists-of-the-2025-apple-design-awards/).

---

## 3. Opplevd ytelse (harde tall — «føles umiddelbart»)

- **Nielsen-terskler:** 0,1s = umiddelbart · 1s = uavbrutt flyt · 10s = grense for oppmerksomhet (vis progresjon over). [H] [NN/g](https://www.nngroup.com/articles/response-times-3-important-limits/)
- **Doherty-terskel: 400ms.** Under det stiger engasjement/produktivitet bratt. [H] [Laws of UX](https://lawsofux.com/doherty-threshold/) (det siterte «+25–30 %»-tallet er [L]).
- **Fart konverterer:** 0,1s mobil-forbedring ga +8,4 % konvertering, +9,2 % snittordre (37 merker). [H] [Google/Deloitte 2020](https://www.thinkwithgoogle.com).
- **Optimistisk UI** (oppdater grensesnittet straks, avstem mot server etterpå) hever opplevd respons. [M] [Hearne](https://simonhearne.com/2021/optimistic-ui-patterns/)
- **Progress-anim:** bakover-akselererende stripe oppleves ~11 % raskere. [H] [Harrison, CHI 2010](https://www.chrisharrison.net/projects/progressbars2/ProgressBarsHarrison.pdf)
- **Skeleton-screens: OMSTRIDT — ikke bevist bedre enn spinner. A/B-test selv.** [L/omstridt] [Viget](https://www.viget.com/articles/a-bone-to-pick-with-skeleton-screens), Lu et al. 2018.

---

## 4. Bevegelse, system og tillit (token-klart)

**Motion-tokens (mobil):** enter 225ms · exit 195ms (exits raskere) · standard 300ms · fullskjerm ≤375ms · **hard tak 400ms** · desktop 150–200ms. Easing: standard `cubic-bezier(0.4,0,0.2,1)`, decelerate/enter `(0,0,0.2,1)`, accelerate/exit `(0.4,0,1,1)`, sharp `(0.4,0,0.6,1)` — asymmetrisk. **Alle bundet til en `reduced-motion`-skalar (0 når OS-innstilling på).** [H] [Material Motion](https://m1.material.io/motion/duration-easing.html), [NN/g animation](https://www.nngroup.com/articles/animation-duration/).
Bevegelse = *feedback*, ikke pynt. Mørkt mønster (forbudt + lovrisiko): blinkende nedtelling/tapsaversjon-animasjon. [H] [NN/g motion](https://www.nngroup.com/articles/animation-purpose-ux/).

**System:** 8pt-rutenett (4/8/12/16/24/32) — skalerer på tvers av pikseltettheter + reduserer beslutninger. Token-skala for spacing/type. [M] [designsystems.com](https://www.designsystems.com/space-grids-and-layouts/).

**Tillit/sosialt bevis (avgjørende for marketplace):**
- Anmeldelser: 5 anmeldelser → +270 % kjøpssannsynlighet; marginal nytte faller etter ~5; større løft på dyrere varer (+380 %). [H] [Spiegel/Northwestern 2017](https://spiegel.medill.northwestern.edu/how-online-reviews-influence-sales/)
- **Ufullkommen slår perfekt:** 4,0–4,7 er optimalt; 5,0 leses som falskt. Verifisert-kjøper-merke +15 %. [H] (samme)
- Handlekurv-frafall 70,22 %; topp-årsaker: uventede kostnader 48 %, tvungen kontoopprettelse 26 %, mistillit til kortdata 19 %, for lang checkout 18 %. [H] [Baymard](https://baymard.com/lists/cart-abandonment-rate)
- Checkout: ~15 felt i snitt vs ideelt 7–8; bedre checkout → +35 % konvertering; inline-validering +22 % fullføring; enkolonne-skjema. [H] [Baymard](https://baymard.com/)

**Retensjon (etisk):** par enhver tapsaversjon/streak med en *tilgivelse*-mekanikk — Duolingo fant at *mer* fleksibilitet (streak-freeze) økte DAU +0,38 %. [H] [Duolingo](https://blog.duolingo.com/how-duolingo-streak-builds-habit/). Hooked-modellen er dual-use; bruk «regret-testen».

---

## 5. Red-team — forkast / ikke cargo-cult

- **Skeleton-screens** ikke bevist bedre enn spinner — test selv. [L]
- **3-klikks-regelen er falsk** — informasjonsduft betyr mer enn klikktall. [H] [NN/g](https://www.nngroup.com/articles/3-click-rule/)
- **Hamburger/skjult nav** senker oppdagbarhet (~−20 %); fiks = synlig etikett + eksponer toppdestinasjoner, ikke fjern ikonet. [H] [NN/g](https://www.nngroup.com/articles/hamburger-menus/)
- **Karuseller** underpresterer (~46 % har usability-feil; de fleste ser aldri slide 2). [H] [Baymard](https://baymard.com/blog/homepage-carousel)
- **Infinite scroll** skader måldrevne/handle-flyter — bruk paginering/«last mer» i kjøpsflyt, infinite kun i avslappede feeder. [H] [NN/g](https://www.nngroup.com/articles/infinite-scrolling-tips/)
- **Flatt design for langt** fjerner signifikatorer → behold tydelige affordances under glattheten. [H] [NN/g](https://www.nngroup.com/articles/flat-ui-less-attention-cause-uncertainty/)
- **Mørke mønstre = lovrisiko**, ikke bare etikk: EU DSA art. 25 (2023), FTC bøtela Epic $245M, saksøkte Amazon (Prime «roach motel»). [H]

---

## 6. Tilgjengelighets-gulv (beholdes — konkurransefortrinn + lov, ikke hensyn)

Dette er grunnen til at tre v1-regler overlever selv i en glatt kommersiell app:

- **EU European Accessibility Act i kraft 28. juni 2025:** nye forbruker-digitale produkter/e-handel/apper må møte EN 301 549 / **WCAG 2.1 AA**; eksisterende til 2028; mikrobedrift-*tjenester* unntatt. **Norge er EØS → dette er et lovpålagt gulv hvis dere selger i EU/EØS.** [H] [Covington](https://www.insideglobaltech.com/2025/06/10/european-accessibility-act-june-2025-deadline-has-arrived/)
- **WCAG 2.3.1 (nivå A): ingen blinking >3/sek** — anfallssikkerhet, lovkrav, ikke preferanse. Beholdes uansett «ingen epilepsi-hensyn». [H] [W3C](https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html)
- **`prefers-reduced-motion` (WCAG 2.3.3):** full glatt bevegelse som standard til alle; redusert variant *kun* for de som har slått på OS-innstillingen. Dette løser spenningen elegant — appen er glatt for markedet, og respekterer opt-in (inkl. deg selv på din egen enhet) uten å nedgradere for noen andre. [H] [W3C](https://www.w3.org/WAI/WCAG21/Understanding/animation-from-interactions.html)
- **Target size:** WCAG 2.2 min 24px; Apple/Google anbefaler 44/48. [H]
- **Apple Accessibility Nutrition Labels** blir påkrevd over tid. [H/M]
- **Tilgjengelighet utvider markedet** (~1,85 mrd mennesker, ~$13 bill.; ~69 % forlater utilgjengelige nettsteder). [M] [W3C WAI](https://www.w3.org/WAI/business-case/)

---

## 7. Konsekvens for theme.ts og lint (neste steg)

- **theme.ts v2:** legg til motion-tokens (varigheter + easing + reduced-motion-skalar), dybde/elevasjon, 8pt-spacing-skala, type-skala; behold tokens-som-eneste-kilde. Fjern «motion: av».
- **verify-design.js v2:** *dropp* animasjonsforbud, rødforbud, hardt 5–7/primær-tak. *Behold* token-disiplin (ingen hardkodet farge), font-min. *Legg til* nye gulv: feil hvis flashing-mønster (>3/sek), motion uten reduced-motion-skalar, target <24px, eller commerce-flyt på infinite scroll.
- **Avgjørende skjerm-prinsipper:** optimistisk UI + <400ms respons; proveny-bilde + verifisert anmeldelse i kjøpsøyeblikket (slå TGTG); checkout 7–8 felt, inline-validering, ingen tvungen konto før kjøp, vis totalpris tidlig (ingen skjulte kostnader); impact-teller som retensjon.
