# Kortreist — Mobilflate (app-kanal) · kanonisk spesifikasjon

> Levende kanonisk dokument for **mobilflaten** (`apps/mobil`, Expo/React Native) som menneskeflate-kanal nr. 2 ved siden av `apps/web`. Utvider arkitektur-kanon §18 (felles-base-doktrine) og speiler maskinflate-speccens form (`spec/06`). Ugyldiggjør ingenting; legger til kanal-paritetskrav + sømløs cross-channel-handoff. Foreslått forankring: arkitektur §21 peker hit.
> Epistemikk: [V] verifisert mot fil (sti i §P0) · [E] estimat/arbeidshypotese · [D] designbeslutning.
> Disiplin (prosjektnorm): hver påstand kildefestet mot sti; estimat merket; én base, ingen kanal-eid logikk.
> Opprettet 2026-06-11 (revisor-rolle, Cowork).

---

## §P0 — Mission statement (låst premiss)

**App og nettside er to menneskeflater på samme base. En kunde skal få identisk katalog, pris, proveny, opphav, merking og gater uansett kanal — og kunne bytte kanal midt i et kjøp uten å miste tilstand.** Konkret nordstjerne for denne speccen:

**En agent leser og legger i kurv på `apps/json` (maskinflate, N2). Brukeren åpner mobil-appen, ser nøyaktig samme kurv, og betaler — sømløst og friksjonsfritt.** Det som krever re-bygging av tilstand på en typisk to-app-stack, skal være triviell kontinuitet her, fordi kurv/sesjon bor i basen (RLS-bundet til brukeren), ikke i en kanal.

Posisjon: *markedsplassen der kanalvalg er gratis* — agent, web og app er utskiftbare vinduer mot én sannhet. Det er anti-disintermediering også på kanalnivå: proveny og gård følger varen inn i hver flate.

Bevisgrunnlag (verifisert tilstand 2026-06-11):
- `apps/mobil` importerer alt `@kortreist/core` via re-eksport-skall (`lib/*.ts` = `export * from "@kortreist/core/*"`) — **felles-base-fundamentet (WEB-T01) står.** [V]
- Men skjermene **hand-ruller** datatilgang og domeneslutning direkte (`.from(...)`/`.rpc(...)` spredt i 9 skjermfiler), bygget i M3-fasen **før** felles-base-korreksjonen, de juridiske gatene (WEB-T35–T39), nedslagsfelt (T25–T27), proveny-visning, anmeldelser (T33) og `parti_id`-som-kanonisk-ID. [V]
- Mobil bruker rute `/vare/[produkt_id]` og grupperer katalog på **produkt**, mens web/maskinflate bruker stabil **`parti_id`** (`/vare/[parti_id]`). Divergens i kanonisk ID. [V]

Gapet er altså ikke fundament, men **paritet og sømløshet**: mobil må stoppe å eie egne slutninger og i stedet konsumere de samme core-funksjonene som web, samt arve gatene og cross-channel-kontinuiteten.

---

## §P1 — Plass i arkitekturen (utvider §18)

Mobilflaten er en **presentasjonsadapter** over samme base: `@kortreist/core` + Supabase-skjema + RLS + genererte typer + én `seed.sql`. Den eier ingen data, regler eller tilgang alene (§18.1). [D]

Invarianter (arvet, ufravikelig — identisk med maskinflaten §M1):
- **Ingen reimplementasjon av atomiske DB-operasjoner.** Mobil *kaller* samme RPC som web/agent (`legg_i_kurv`, `oppdater_kurv_mengde`, `fjern_fra_kurv`, `reserver_for_kurv`, `ordre_betalt_hendelse_b`, `pakk_signer_hendelse_a_v2`, `sjafor_bekreft_levering`) — §18.1.4 / F4-forbudet. [V at appen alt kaller disse]
- **Genererte typer er eneste type-kilde** (§18.4-G4). Mobils typer avledes fra `packages/core` `db.types.ts`, aldri en parallell modell.
- **RLS er enforcement.** Appen ser/endrer kun den autentiserte brukerens data — identisk policy som web/agent.
- **Kanal-spesifikt er uttømmende (§18.2):** kun presentasjon/UX (native fra `theme.ts`), plattformbegrensning (offline sjåførflate + push + kamera = app; SSR + JSON-LD = web; flat feed + MCP = json), og klient-storage-adapter (AsyncStorage). **Alt annet — prising, MVA, `selger_av_rekord`, proveny_andel, nedslagsfelt/avstand, validering §5, gater, ferdigberegning — er felles core.**

### §P1b — Kjerne-i-rot + tre likeverdige ytre lag [LÅST 2026-06-11]
`packages/core` er **roten** og eneste funksjonelle lag. De tre appene er **ytre skall** — funksjonelt identiske, ulike kun i presentasjon/plattform. Ingen app er «referanse» eller sannhetslag; `apps/web` er bare lengst bygd (WEB-T00–T52), ikke mer sann.

```
                    packages/core  (ROT — eneste funksjonelle lag)
   Supabase-skjema + RLS + genererte typer + domenelogikk + prising/MVA +
   proveny + nedslagsfelt/avstand + validering §5 + gate-predikater +
   RPC-wrappere + resolve + ordreutkast-beregning + format
        ┌──────────────────────┼──────────────────────┐
   apps/json               apps/web               apps/mobil
   (agent-skall)           (menneske-skall)       (menneske-skall)
   REST/MCP/feed           Next.js/SSR            Expo/React Native
```

| App | Kanal | For hvem | Kun presentasjon/plattform |
|---|---|---|---|
| `apps/json` | agent | LLM-handleagenter | flat feed, content-neg, MCP-transport |
| `apps/web` | menneske | nettleser-kunde + B2B-portal | SSR, JSON-LD-HTML, cookie |
| `apps/mobil` | menneske | app-kunde + bonde + sjåfør | native UI, AsyncStorage, offline, kamera, push |

**Regel:** alt regnbart og alle regler bor i core-rot og leses likt av alle tre. `packages/core/web`, `packages/core/mobil`, `packages/core/json` (presentasjonsslivere) holder **kun** plattformspesifikk render/transport — aldri forretningslogikk. «Paritet» betyr derfor: alle tre kaller de samme core-rot-funksjonene; avvik er per definisjon en bug, ikke en kanal-forskjell.

---

## §P2 — Designprinsipp (det som gjør sømløst og friksjonsfritt)

**Friksjon oppstår der en kanal tvinger brukeren til å gjenskape tilstand, ta en beslutning på nytt, eller møte en regel ulikt fra forrige kanal. Fjern alt slikt ved å la basen — ikke kanalen — eie tilstand, beslutning og regel.** [D]

Konkret:
- **Tilstand bor i basen.** Kurv, reservasjon (TTL), valgt nedslagsfelt, favoritter, ordrehistorikk er DB-rader bundet til brukeren via RLS. Enhver kanal som autentiserer brukeren ser samme tilstand umiddelbart — ingen eksport/import, ingen «handle om igjen».
- **Beslutning tas én gang.** Gater (betalingsplikt, terskel-bekreftelse, klasse-2-aksept, angrerett-status, øreavrunding-opt-in) håndheves server-/core-side og **speiles** i appen som påkrevde felt, ikke som app-lokal prosa. En bekreftelse logget i én kanal respekteres i en annen.
- **Regel er ferdigberegnet i core.** kr/kg, total inkl. mva, `tilgjengelig = mengde_tilgjengelig − mengde_reservert`, rabatt-%, avstand fra nedslagsfelt, proveny_andel — beregnes i core og leses likt av app og web. Appen regner ikke selv (i dag gjør den det inline → kilde til drift).
- **Opplevd ytelse er premium** (design-kanon §1): native respons < 400 ms, optimistisk UI, token-styrt bevegelse med `reducedMotionScalar`. Sømløshet er også *hastighet*, ikke bare kontinuitet.

Regel: **enhver verdi appen viser eller enhver beslutning den håndhever skal komme fra en core-funksjon eller DB-RPC som web/agent bruker samme vei.** Appen er et vindu, ikke en kalkulator.

---

## §P3 — Designspec-tilpasning (mobil ↔ web-paritet)

`spec/01-design-system.md` er felles og uendret som token-/prinsipp-kilde (`theme.ts`, lint v2). Tilpasningen her er **mappingen** fra web-flatens funksjoner til native skjermer, og hva som er lov å være kanal-spesifikt.

### §P3.1 — Paritets-matrise (web-funksjon → mobil-skjerm → status)
| Web (referanse) | Mobil i dag [V] | Gap | Lukkes av |
|---|---|---|---|
| `/butikk` katalog (proveny, klasse, kr/kg, avstand) | `(tabs)/handle` → `katalog` (grupperer på produkt, ingen proveny/avstand) | proveny_andel, ferdigberegnet kr/kg, avstand, klasse-merker | MOB-T05 |
| `/vare/[parti_id]` (Product/Offer, verifikasjonsmetadata, lovpålagt merking, allergener) | `/vare/[produkt_id]` (eldre, ingen merking/verifikasjon) | kanonisk `parti_id`, merking §5, verifikasjonsmetadata, allergener-før-kjøp | MOB-T02, MOB-T07 |
| `/produsent/[id]` progressiv proveny | mangler | hele produsentsiden | MOB-T07 |
| Nedslagsfelt: `/velg-sted` + filter/sortering (T25–T27) | mangler | region-velger, by→felt, avstandssortering | MOB-T06 |
| Anmeldelser (T33) | mangler | lese/skrive `anmeldelse`, verifisert-kjøper-merke | MOB-T08 |
| `/kurv` mikset, reservasjon TTL + rad-lås (T10) | `kurv/index` (inline logikk) | flytt til core-kall, cross-channel-kurv | MOB-T09 |
| Checkout-gater (T35–T39) | `checkout/index` (ingen gater) | betalingsplikt, terskel, klasse-2, angrerett, avrunding | MOB-T10 |
| `/min-side` ordrehistorikk + kjøp-igjen (T21) + favoritter (T22) | `(tabs)/min-side` (delvis) | kjøp-igjen, favoritter | MOB-T12 |
| `/ordre/[id]` bekreftelse + QR (T13) + e-post varig medium (T43) | delvis i checkout | dedikert ordreside, QR, varig-medium-kobling | MOB-T13 |
| Bondeportal (T14–T17) | `bonde/parti/*` (pakk→signer A finnes) | oppgjør/varer/restparti-paritet | MOB-T14 |
| Felles base: les via core+gen types, ingen inline atomisk logikk | skjermer hand-ruller `.from`/`.rpc` | konformitet | MOB-T01 |

### §P3.2 — Lov å være kanal-spesifikt (uttømmende, §18.2)
- **Native presentasjon:** Bunnfane (eksisterende 3 tabs), native gester/animasjon via `theme.motion`, `SkjermSkall`/`Kort`/`Knapp`/`ListRad`-primitiver. Layout per skjerm følger design-kanon §5.
- **Plattform-eksklusivt som forblir app:** offline **sjåførflate** (`sjafor/`, høy kontrast, ≥56px bekreft), kamera/`expo-image-picker` for bonde-foto, push-varsler, QR-skanning.
- **Klient-storage:** AsyncStorage via core-factory `lagSupabaseKlient(asyncStorageAdapter)` — aldri delt instans (§18.4-G2).
- **Deep-link-/handoff-transport:** `kortreist://`-scheme + universal links (§P5) — app-spesifikk transport, men løser opp i samme base-tilstand.

Alt utenfor denne lista er felles core og skal ikke divergere.

### §P3.3 — Design-lint for native
`scripts/verify-design.js` v2 håndhever tokens. For native legges en RN-variant/utvidelse (`verify-design-native`) som fanger samme HARD-FEIL (hardkodet farge utenfor `theme.ts`, font < 12, bevegelse uten `reducedMotionScalar`) i `.tsx`-skjermer. Påføres `verify_command` på hver UI-MOB-task. [D]

---

## §P4 — Datakontrakt og kanonisk ID

- **`parti_id` er kanonisk vare-ID i alle kanaler.** Mobil migrerer rute og navigasjon fra `produkt_id` til `parti_id` (MOB-T02). Katalogen kan fortsatt *gruppere visuelt* på produkt, men lenke/tilstand/handling bærer `parti_id` — samme stabile anker som web (`/vare/[parti_id]`) og agent-feed (§M5). [D]
- **Alle viste tall er ferdigberegnet i core** (§P2). Mobil importerer de samme format-/domene-funksjonene web bruker (kr/kg, mva, tilgjengelig, avstand, proveny). Disse promoteres til plattformnøytral core der de i dag ligger web-spesifikt (MOB-T01, §P6).
- **Verifikasjonsmetadata** `{ordning, ekstern_id, verifisert_dato}` vises på hver påstand appen gjengir (opphav/sertifisering) — appen slår opp, dikter ikke (paritet med web T06/T08 og maskinflate §M5).

---

## §P5 — Sømløs cross-channel-handoff (kjernen i oppdraget) [LÅST premiss]

Løftet: **agent leser og bestiller i `apps/json`; bruker betaler i appen, sømløst.** Realiseres uten ny forretningslogikk — kun transport + base-tilstand.

**Mekanikk:**
1. **Delt kurv i basen.** Agenten (N2, §M7b) skriver til `kurv`-tabellen via samme RPC (`legg_i_kurv`) som app/web, bundet til brukerens konto. Det finnes ingen «agent-kurv» vs «app-kurv» — det er én rad-mengde under brukerens RLS. [D]
2. **Handoff-lenke peker, basen eier.** Agenten gir brukeren en dyplenke (`kortreist://kurv`, `kortreist://checkout`) eller bare «åpne appen». Appen autentiserer brukeren og **leser samme kurv** — ingen overføring av data i lenken, fordi tilstanden aldri forlot basen. **Ingen sesjon er en konkurrerende ordre-sannhet:** ordren opprettes først ved betaling (`ordre_betalt_hendelse_b`); før det *beregnes* ordreutkastet fra kurv + checkout-input via samme core-rot-funksjon (`utkastFraCheckoutLinjer`) i alle kanaler. En ACP-checkout-sesjon i `apps/json` er en tynn fasade over (a) brukerens kurv-rader og (b) checkout-input agenten alt fylte — appen rekonstruerer identisk utkast fra core. Lenken bærer maks en referanse til kurven + ev. agent-fylt input, aldri beløp. [D, LÅST — se §P10.3]
3. **Gater respekteres på tvers.** Hvis agenten (N3) alt har bekreftet terskel/betalingsplikt, ligger bekreftelsen logget i basen (T37 server-side); appen leser status, krever ikke ny. Hvis agenten kun fylte kurv (N2), møter brukeren gatene i appens checkout (MOB-T10) — samme gater som web. Ingen kanal kan omgå en gate en annen håndhevet. [D]
4. **Betaling i app.** Bak samme simulerte core-adapter som web/agent (WEB-T12) til selskapsregistrering; grensesnittet formes så ekte betaling kan droppes inn uten kontraktsendring.
5. **Reservasjon-TTL er felles.** Varer agenten reserverte (`reserver_for_kurv`) har én TTL i basen; appen ser resterende tid, ikke en ny klokke. Utløp frigjøres av `frigjor_utlopte_reservasjoner` likt for alle kanaler.

**Sikkerhet (arvet fra §M7b + sikkerhetsdokument):** agent-tilgang er menneske-autorisert, scoped, tilbakekallbar; appen er brukerens primære, fullt autoriserte flate. Handoff gir aldri agenten mer enn dens nivå (N1/N2/N3); brukeren beholder full kontroll i appen. RLS håndhever uansett at handoff-lenken kun løser opp brukerens egen tilstand.

**Akseptkriterium (§P8-rigg):** en agent legger en vare i kurv på `apps/json` → appen åpnes på samme konto → samme kurv, samme totaler, samme gater → betaling fullføres. Grønt = ingen tilstand gjenskapt, ingen verdi avveket mellom kanalene.

---

## §P6 — Kjerne-i-rot-konsolidering (additivt) [LÅST 2026-06-11]

All funksjonell logikk konsolideres til `packages/core` rot; de tre appene blir tynne skall (§P1b). Gjelder ikke bare `core/web/*`, men også funksjonell kode som i dag ligger i `apps/web/src/lib/*` (ordre/kurv/favoritt/kjop-igjen/parti/merking/sok/regnskapseksport) og inline i mobil-skjermer.

- **Til core-rot (delt av alle tre):** format (kr/kg, mva, tilgjengelig), ordreutkast-beregning (`byggOrdreUtkast`/`utkastFraCheckoutLinjer`), klasse/merking-utledning §5, nedslagsfelt/avstand (T25-logikk), proveny-utledning, gate-predikater (terskel/klasse-2/angrerett-status), kurv-/favoritt-/kjøp-igjen-regler, resolve (navn→parti_id, delt med agent §M6).
- **Forblir i `core/web` (kun presentasjon):** SSR-render, JSON-LD-HTML-serialisering, cookie, `@supabase/ssr`.
- **Forblir i `core/mobil` / `apps/mobil` (kun presentasjon):** native komponenter, navigasjon, AsyncStorage-adapter, kamera/offline/push.
- **Forblir i `core/json` / `apps/json` (kun presentasjon):** flat serialisering, content-neg, feed, MCP-transport.

Web er allerede bygd, så web-konsolideringen er en **atferdsnøytral refaktor** (web re-importerer fra core-rot; `tsc` + web-verify uendret) — utføres som del av MOB-T01 så de tre lagene blir likeverdige, ikke som en egen byggebølge. `apps/json` bygges riktig fra start (WEB-T48+). Anslag [E]: ~85 % av mobil-paritet er å *bytte inline/web-lib-logikk mot core-rot-kall*; ~15 % er flytting + ev. handoff-transport. Ingen ny forretningslogikk; ingen duplisert atomisk operasjon.

---

## §P7 — Auth og tilgang
Full paritet med web (§18, §M7): native Supabase-auth via core-factory + AsyncStorage; RLS håndhever tilgang. Appen er brukerens fullt autoriserte flate. Agent-delegert tilgang (scoped nøkkel N1/N2/N3, §M7b) **autoriseres av brukeren i appen** — appen er det naturlige stedet for det menneskelige samtykke-/tilbakekall-steget. (MOB-T04 dekker auth-paritet; agent-autorisasjons-UI kobles til jurist-input, ikke låst her.)

---

## §P8 — Konformanse (akseptkriterier, den egentlige garantien)
Alt over er hypotese til det er målt. [D]
- **Paritets-test:** samme seed → app-katalog og `curl /butikk` (web) viser samme produsenter/varer/priser/proveny (utvider revisorrapportens unison-verify til app).
- **Sømløshets-rigg (§P5):** agent (`apps/json`, N2) → kurv → app åpner samme kurv → totaler/gater identiske → betaling. Stående regresjon + interessent-demo «agent fyller, du betaler — uten å løfte en finger to ganger».
- **Gate-paritet:** hver server-gate (T35–T39) håndheves i appens checkout med samme utfall som web.
- **Ingen inline atomisk logikk:** statisk sjekk at mobil-skjermer ikke reimplementerer det core/RPC eier (F4).

---

## §P9 — Forhold til eksisterende ordrer
Mobilflaten realiseres som **MOB-T01–MOB-T14** (egne ordrer i `ordrer/`, egen DAG `plan-mobil.sjef.json`), i lag på web-arbeidet de speiler:
- Felles base WEB-T01/T31/T32 = fundament (står). MOB-T01 fullfører konformiteten i appen.
- WEB-T05–T08 (katalog/vare/produsent/sporing) → MOB-T05/T07.
- WEB-T25–T27 (nedslagsfelt) → MOB-T06. WEB-T33 (anmeldelser) → MOB-T08.
- WEB-T10–T13 (kurv/checkout/vipps/ordre) → MOB-T09/T10/T13.
- WEB-T35–T39 (juridiske gater) → MOB-T10. WEB-T21/T22 (min side) → MOB-T12.
- `apps/json` §M6 (ACP-checkout-sesjon) = motpart i handoff → MOB-T11.

## §P10 — Ikke-mål og åpne punkter
**Ikke-mål:** ekte betaling nå (simulert core-adapter til selskap); egen mobil-forretningslogikk (alt i core); å bygge om sjåfør-/bonde-flatene som alt virker (kun paritets-justering); valg av pilotregion/etableringssted.

**Låst 2026-06-11 (var åpne — nå besluttet, se forklaring i prosjekt-svar):**

1. **Handoff-transport [LÅST].** To faser, lik path-navnerom på tvers av kanaler. **Fase 1 (nå/demo/dev):** custom scheme `kortreist://` (`kurv`, `checkout`, `vare/<parti_id>`, `ordre/<id>`) — virker uten domene, dekker hele sømløshets-demoen. **Fase 2 (ved deploy, WEB-T45):** verifiserte universal links — `apple-app-site-association` + `assetlinks.json` servert fra `apps/web` `/.well-known/`, **samme stier** som web-rutene, så én URL åpner både nettleser og app. MOB-T11 bygger scheme + linking-config med universal-link-domenet deklarert og parameterisert; de signerte verdiene (Apple Team ID, Android SHA-256) fylles ved deploy. → tatt av kritisk sti.
2. **Agent-autorisasjon i app [LÅST].** Mekanisme låses, juridisk tekst er utfyllbart slot (ikke blokkerende). Appen (og web) er stedet et innlogget menneske utsteder/tilbakekaller en scoped agent-nøkkel (N1/N2/N3); nøkkel-modellen + håndhevelse eies av `apps/json`/WEB-T49. **MOB-T04 bygger nå kun plassering/krok** (inngang i Min side, leser nivåene fra `agent.json`/core) — ingen ekte nøkkelutstedelse. Full utstede/tilbakekall-UI er en senere ordre gated på WEB-T49 + jurist-tekst (vilkår §6 «kjøper hefter for egen agent»). Sømløshets-demoen bruker demo-bearer (Ole/Kari, §M7), så dette blokkerer ikke. → tatt av kritisk sti.
3. **Cross-channel-resolve [LÅST].** Delt sannhet er **kurv + reservasjon** (+ loggede gate-bekreftelser), ikke en sesjon. Det finnes ingen persistert «utkast-ordre»; ordren oppstår ved betaling (`ordre_betalt_hendelse_b`). Resolve = appen leser samme kurv og rekomputerer identisk utkast via core-rot-`utkastFraCheckoutLinjer` (samme funksjon agent/web bruker). MOB-T11 avhenger derfor kun av alt-låst kurv/RPC + delt core-funksjon, ikke av WEB-T49s interne sesjon-form. → tatt av kritisk sti.

4. **Agent-vilkår §6 [LÅST].** Substansen var alt låst (§M7b); ordlyden skrives nå som `[UTKAST — godkjent for bygg]` i §P12. /sjef bygger /vilkar-agentseksjonen (WEB-T19) + autorisasjons-krok (MOB-T04) mot denne teksten. Jurist-review er en ikke-blokkerende passering før lansering, ikke en gate. → tatt av kritisk sti.
5. **Universal-link-signering [LÅST].** Strategi: **EAS managed credentials** (Expo holder Android-keystore) + Apple Developer-innmelding. `.well-known/apple-app-site-association` + `assetlinks.json` bygges (WEB-T45) med Team ID / SHA-256 som **env-variabler**; deploy injiserer verdiene. Eneste eksterne handling: Apple Developer-innmelding ($99/år) — konto-handling parallelt med bygg, ikke en design-beslutning og ikke en blokker. → tatt av kritisk sti.

**Status: ingen åpne design-spørsmål igjen.** To rene konto-/review-handlinger gjenstår (Apple-innmelding; jurist-review av §P12-utkastet) — begge utenfor /sjef-løpet og uten å stoppe det.

## §P11 — Kilder
- Felles-base-doktrine: `Kortreist_Arkitektur_kanonisk.md` §18; `kortreist.store/Revisorrapport_unison_arkitektur.md`.
- Maskinflate (motpart i handoff): `spec/06-maskinflate-kanonisk.md` §M5/§M6/§M7b.
- Design: `spec/01-design-system.md` (felles tokens/prinsipper).
- Verifisert mobil-tilstand 2026-06-11: `apps/mobil/lib/*.ts` (core-re-eksport), `apps/mobil/app/**` (inline `.from`/`.rpc`, `produkt_id`-rute) — se §P0.

## §P12 — Agent-vilkår §6 [UTKAST — godkjent for bygg, jurist-review før lansering]

Substans låst i §M7b; ordlyd nedenfor er kilden /sjef bygger /vilkar-agentseksjonen (WEB-T19) og autorisasjons-kroken (MOB-T04) mot. Markert utkast til en jurist har gjennomgått; ingen påstand om at en jurist alt står bak (prosjektnorm).

**§6.x Automatiserte agenter (handleagenter)**

1. **Definisjon.** En *agent* er en automatisert tjeneste (f.eks. en KI-handleagent) som du eksplisitt autoriserer til å handle på dine vegne på Kortreist. Du kan kun autorisere en agent fra din egen, menneskelig opprettede konto; en agent kan aldri opprette konto eller autorisere seg selv.

2. **Tilgangsnivåer.** Du gir tilgang per agent, på ett av tre nivåer: **N1 – Informasjon** (lese tilbud/varer), **N2 – Kurv** (legge varer i kurv, ikke fullføre kjøp), **N3 – Handel** (fullføre kjøp, begrenset av et beløpstak du selv setter per fullmakt). Tilgangen er tidsbegrenset og kan når som helst tilbakekalles av deg i kontoinnstillingene.

3. **Du hefter for din agent.** Handlinger en agent utfører innenfor tilgangen du har gitt, anses som utført av deg, og du hefter for dem som for egne handlinger — herunder kjøp, mengder og betalingsforpliktelse. Du er ansvarlig for å velge en agent du har tillit til og for å sette beløpstak og tilbakekalle tilgang ved behov.

4. **Sikkerhet og kontroll.** Hver autorisasjon utstedes som en avgrenset nøkkel knyttet til din konto, med full logg over agentens handlinger tilgjengelig for deg. Kortreist kan suspendere eller tilbakekalle en agents tilgang ved mistanke om misbruk, sikkerhetsrisiko eller brudd på disse vilkårene.

5. **Gjeldende kjøpsregler.** Alle ordinære kjøpsvilkår gjelder uavkortet for agent-kjøp — herunder bekreftelse av betalingsplikt, bekreftelse av uvanlige mengder, aksept av kvalitetsklasse 2, og angrerett der den gjelder (ferskvare unntatt, jf. §[angrerett]). En agent kan ikke omgå disse; de håndheves på server uavhengig av kanal.

6. **Personvern.** Behandling av personopplysninger ved delegert agent-tilgang følger personvernerklæringen; samtykke- og fullmaktsgrunnlag dokumenteres ved autorisasjon. [jurist-review: kobling til GDPR art. 22 (automatiserte avgjørelser) bekreftes før lansering.]

**Byggekonsekvens:** MOB-T04/WEB-T19 viser §6.x ved autorisasjonspunktet (les nivåene fra `agent.json`); ekte nøkkelutstedelse/-håndhevelse er WEB-T49. Punkt 6 + endelig ordlyd bekreftes av jurist — ikke-blokkerende for bygg av flate og krok.
