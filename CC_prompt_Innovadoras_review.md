# Prompt til Claude Code — Kritisk revisjon av Innovadoras-nettsiden

> Kopiklar. Lim inn alt under streken i Claude Code i rotmappen til nettside-prosjektet (Next.js). Du har full tilgang til kildekoden. Bruk subagenter aggressivt og parallelt.

---

## Rolle og oppdrag

Du gjør en **fullstendig, kritisk revisjon** av nettsiden i denne kodebasen: et kommersielt nettsted for Innovadoras (Recywatt Iberica SL, Torrevieja) — solceller, batterier og varmepumper på Costa Blanca. Siden finnes på **14 språk** og skal deployes til `innovadoras.es`.

Sluttproduktet er **én rapport adressert til selskapets revisor, med kopi-seksjon til eier**, som skal (a) avdekke og dokumentere alle feil med bevis, og (b) dokumentere selve byggeprosessen og kvalitetssikringsmetoden, slik at rapporten i seg selv er bevis på at innholdet er verifisert — ikke bare profesjonelt utseende.

**Eier er ikke utvikler.** Siden er bygget med AI-assistanse. Rapporten skal kunne forklare en utenforstående nøyaktig hva siden inneholder, hvordan den ble bygget, og hvordan kvaliteten er sikret.

## Viktige presiseringer (ikke flagg som feil)

- `canonical` og `og:image` som peker til `innovadoras.es` er **korrekt** — siden er ikke deployet dit ennå, men skal peke dit. Vercel-URL er midlertidig. Ikke rapporter dette som bug.
- Eier vet at det tidligere ble samlet mye research om Torrevieja via agenter. **Den skal nå re-verifiseres mot primærkilde**, ikke gjenbrukes ukritisk.

## Arbeidsdisiplin (ufravikelig)

- Hver påstand om en feil skal ha **bevis**: filsti + linjenummer, rendret output, eller kilde-URL med dato. Ingen udokumenterte påstander.
- Merk hver faktasjekk: **[V]** verifisert mot navngitt primærkilde (URL + dato), **[E]** estimat/ikke målt, **[H]** skjønn/vurdering. Bland aldri.
- Oppgi alltid kilde på originalspråk (BOE, kommunale ordenanzas, AEAT osv.).

---

## Fase 1 — Teknisk og språklig review

Send ut **én subagent per språk** (14 stk) for språkrevisjon, og separate subagenter for de tekniske sporene. Kjør parallelt.

### Språk (høyest prioritet — eksplisitt viktig)
For hvert av de 14 språkene, på hver side:
- Er **alle** strenger oversatt? Let etter fallback-lekkasje (f.eks. engelske eller spanske verdistrenger på en side med annet språk — kjent eksempel: på `/no` står tilskuddsverdier som «50% · 5 years», «max €5,000» på engelsk mens etiketten er norsk; «Gracias a Jan/José» står på spansk).
- Hardkodede strenger som ikke går gjennom i18n-laget.
- Manglende nøkkler / tomme oversettelser / dupliserte nøkkler.
- Konsistent fagterminologi på tvers av sider (kWp, aerotermia/varmepumpe, autoconsumo osv.).
- Korrekt tall-, valuta- og datoformat per locale.
- Naturlig, idiomatisk språk — ikke maskinoversatt-klingende. Vurder tone og selgende kvalitet, ikke bare korrekthet.
- Korrekt `hreflang`, `lang`-attributt og språkvelger-lenker for alle 14.

### Teknisk
- **Lenker:** hver intern lenke på hver side × hvert språk skal resolve (ingen 404). WhatsApp-deep-links velformet og korrekt kontekst-tagget per side. Eksterne lenker gyldige.
- **SEO/meta:** canonical (se presisering), OG/Twitter, `sitemap.xml`, `robots.txt`, structured data / JSON-LD, titler/beskrivelser unike per side/språk.
- **Tilgjengelighet (WCAG):** alt-tekst, overskriftsrekkefølge, skip-link, fokus, ARIA, tastaturnavigasjon, kontrast (noter der visuell sjekk kreves).
- **Ytelse:** bundle-størrelse, bildeoptimering (format/dimensjon/lazy-load), Core Web Vitals, unødvendige client components.
- **Kodekvalitet:** kjør lint, typesjekk og build — rapporter alle warnings/errors. Død kode, ubrukte imports, console-feil.
- **Konsistens data:** priser, satser og påstander som gjentas på flere sider skal være identiske overalt (let etter motstrid mellom sider/språk).

---

## Fase 2 — Påstandsverifikasjon mot primærkilde

**Trekk ut hver faktisk, juridisk og kommersiell påstand** på siden (alle språk). Send ut subagenter med websøk for å verifisere hver enkelt mot **autoritativ primærkilde**. Minst disse:

- Kinesisk eksporttoll «fjernet 1. april» + «prisene stiger 15–20 % når lageret er tomt» (knapphetspåstand — reguleres av markedsføringslov; må dokumenteres).
- IBI-rabatt Rojales 50 %/5 år; ICIO Rojales 95 %; IBI Torrevieja 50 %/3 år; IBI Orihuela 50 %/1 år → mot **kommunale ordenanzas fiscales** (gjeldende år).
- IRPF autoconsumo 10/20 % maks €5 000; IRPF efectividad 40 % maks €7 500 (**RDL 7/2026** — verifiser status i BOE: vedtatt/avventer/falt) → mot **AEAT** / BOE.
- 95 % ICIO-bonus, IBI vs. skatteresidens-logikken, PVPC overskuddskompensasjon €0,02–0,10/kWh.
- «300+ soldager i året», «€8 900 inngangspris», «6–8 siders rapport innen 72 timer», «refunderes ved bestilling».
- «Ingen annen installatør i regionen gjør dette» (komparativ påstand — verifiser holdbarhet / juridisk risiko).
- «Signert av en ingeniør» (impliserer colegiado-profesjonsansvar — verifiser at relasjonen finnes).
- **Re-verifiser den tidligere Torrevieja-researchen** mot gjeldende kommunal kilde.

For hver påstand, gi i en tabell: påstand → eksakt kilde (URL + dato + dokument) → status **[Verifisert / Delvis / Ikke verifisert / Motsagt]** → bevis (sitat) → **regulatorisk risiko** (Ley General de Publicidad / Ley de Competencia Desleal / EU — særlig knapphets-, komparativ- og ubetingede tilskuddspåstander).

---

## Leveranse — rapport til revisor (med kopi til eier)

Skriv **én markdown-rapport** (`Innovadoras_Revisjonsrapport.md`), revisorklar, på engelsk (si fra hvis annet språk ønskes). Struktur:

1. **Sammendrag** — tilstand, alvorligste funn, total risikovurdering.
2. **Hva siden inneholder** — fullstendig inventar: alle sider × alle 14 språk (sitemap-tabell).
3. **Byggeprosess** — teknisk stack (Next.js m.m.), hvordan siden ble bygget med AI-assistanse (eier er ikke-utvikler), arbeidsflyt.
4. **Kvalitetssikringsmetode** — hvordan denne revisjonen ble utført: subagent-arkitektur, parallell språkrevisjon, påstandsverifikasjon mot primærkilde. Dette dokumenterer at output er verifisert, ikke bare pent.
5. **Tekniske funn** — feil rangert etter alvorlighet (kritisk/høy/medium/lav), hver med bevis (fil:linje eller rendret output) og anbefalt retting.
6. **Påstandsverifikasjon** — tabellen fra Fase 2.
7. **Regulatorisk eksponering** — påstander som kan utløse markedsførings-/forbrukervern-ansvar.
8. **Vedlegg** — kildeliste (URL + dato), subagent-logger, rå funn.

Rangér alt etter alvorlighet. Skill konsekvent **[V]/[E]/[H]**. Avslutt med en prioritert rettingsliste eier kan jobbe gjennom.
