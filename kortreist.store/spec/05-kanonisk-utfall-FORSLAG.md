# Kortreist nettside — endelig kanonisk utfall (FORSLAG til signering)

**Status:** forslag. Skal signeres FØR jeg skriver arbeidsordre til Claude Code. Ingen ordreproduksjon før enighet.
**Dato:** 2026-06-10.
**Forankring:** `Kortreist_Prosjektrapport.md` (kanon), `spec/02-nettside-byggespec.md`, `spec/03-nettside-funksjonsspec.md`.
**Premiss fra eier (låst):** sluttilstand skal ikke avvike fra byggespec. App og web er **likeverdige adaptere på samme backbone/infrastruktur**, integrert i ett monorepo. Ekte Vipps kommer ikke før selskapet er registrert → forblir simulert bak adapter. Alt ligger i `kortreist.store/` eller undermapper.

**Nedslagsfelt-modell (avklart):** nedslagsfelt = catchment til lokal **Kopano**-partner. Pilot = **Larvik / iVekst** (org. 957 503 543, Kopano-partner). Kopano er en kjede på 38 arbeidsinkluderingsbedrifter landet rundt — «landsdekkende» rekkevidde = forbund av lokale operatører, hver med sitt nedslagsfelt. Ingen sentral hub, ingen kryss-regional distribusjon. Nasjonal skala = onboarde flere Kopano-partnere, region for region. Dette forsterker geografi-invarianten i §B.

---

## A. Arkitektur (sluttilstand = byggespec, lukker dagens avvik)

Dagens bygg er en frittstående Next.js-app med mock-data, gjenskrevet logikk i `src/lib`, ingen monorepo, ingen Supabase, ingen verify-harness. Lukkes slik:

1. **Monorepo i `kortreist.store/`** (Turborepo + pnpm): `apps/web`, `apps/mobil`, `packages/core`, `supabase/`.
2. **`packages/core` = eneste kilde** for forretningslogikk: `supabase`, `domene` (selger_av_rekord, MVA-per-linje, kurv/ordre), `vipps`, `jsonld`, `qr`, `brreg`, `validering`, `theme`-tokens. `apps/web` slutter å duplisere i `src/lib` — re-eksporterer fra core. Samme regler i app + web (byggespec R-W5).
3. **Lokal Supabase** (CLI + Docker, `db reset` idempotent) for bygg/verify. `data.ts`-mock erstattes av `@supabase/ssr`-spørringer. Produksjons-push = separat manuelt gatet steg.
4. **Vipps simulert bak core-adapter** til selskap er registrert. Flagget eksplisitt i UI + kode. Verify kjører mot simulering. Bytte til ekte = bytte adapter-impl, ikke UI/flyt. T12 omdøpes/merkes «simulert».
5. **Verify-harness bygges** (`scripts/verify-WEB-T*.js` + `verify-design.js`) — mangler i dag, kreves av byggespec §7.

**A1 (låst):** mobil-app (`byggepakke/`) flyttes inn i `kortreist.store/apps/mobil`. App og web likeverdige adaptere mot samme `packages/core` + Supabase-backbone. Full byggespec-compliance.

---

## B. Geografi / nedslagsfelt (NY invariant — løftes til spec)

I dag: geografi finnes i datamodellen (`sted`, `region`, `lat/lon`, `hentested_lat/lon`) men er usynlig i flaten, og mock-produsentene er spredt over fire fylker (Trøndelag, Innlandet, Viken, Vestland) — som motsier «kortreist». Lokal-distribusjon-innen-nedslagsfelt er låst i kanon («Lokal/regional matching. Ingen sentral hub», drift via iVekst) men står ingen steder i byggespec eller UI.

Sluttilstand:

1. **Definisjon:** nedslagsfelt = iVekst-pilotregion. **Kjøper ser KUN produsenter i eget nedslagsfelt.** Ingen kryss-regional distribusjon (ingen Stavanger→Hamar). Lokal/regional matching, ingen sentral hub.
2. **By spørres ved inngang** (og ved registrering, kunde + bonde) → nedslagsfelt utledes → katalog/søk filtreres til regionen.
3. **Geografi fremtredende:** regionsbadge i header («Din region: …»), hentested/avstand på hvert varekort, «lokale bønder»-seksjon på forsiden, kart.
4. **Demo-data re-klynges** til ETT nedslagsfelt så lokal matching faktisk vises.
5. **Ny invariant (byggespec §10):** «Kjøper ser kun produsenter i eget nedslagsfelt; ingen kryss-regional distribusjon.»

**B1 (avklart):** demo-nedslagsfelt = **Larvik / iVekst** (Vestfold). Seed-produsenter re-klynges hit (matcher seed-varer §: Huseby Gård / Ole, Tjølling 3280 = Larvik). Dagens apps/web-mock (Stiklestad/Verdal m.fl., spredt over 4 fylker) erstattes.

---

## C. De konkrete fiksene (eierens liste)

1. **Bilder:** kopier `assets/seed/` (140 Pexels-foto, attribuert) inn i monorepo, map til produkt/kategori, vis med «illustrasjonsfoto»-merke + attribusjon (Pexels-lisens). Ingen falske «ekte produktfoto».
2. **By-onboarding:** by-velger ved første besøk + ved kunde- og bonde-registrering.
3. **Sortering:** `/butikk` får sortering på **avstand/sted** og **produsent** (i tillegg til dagens filtre kategori/klasse/rabatt/søk).
4. **Geografi-prominens:** header-regionsbadge, avstand på kort, forsidens «lokale bønder».
5. **Nedslagsfelt-filtrering:** katalog + søk begrenset til kjøperens region.
6. **Seed re-klynging** i ett nedslagsfelt.
7. **Spec-oppdatering:** funcspec §3/§4 + byggespec §10 — geografi/nedslagsfelt gjort eksplisitt (gjøres av meg før ordrene skrives).

---

## D. Task-delta (ordrene jeg vil skrive — IKKE skrevet ennå)

**Revisjon av eksisterende:**
- **WEB-T01** bygges på ekte (monorepo + core + lokal Supabase) — i dag hoppet over.
- **WEB-T02–T24** re-pekes til `packages/core` + Supabase i stedet for `src/lib` + mock.
- **WEB-T12** Vipps merkes «simulert til selskapsregistrering».

**Nye ordrer:**
- **WEB-T25** nedslagsfelt-modell i `core` (region-def, by→region, avstandsberegning).
- **WEB-T26** by-onboarding + region-velger + header-badge.
- **WEB-T27** katalog: nedslagsfelt-filter + sortering (avstand/sted/produsent).
- **WEB-T28** seed-bilder inn + produkt-mapping + illustrasjonsmerke + attribusjon.
- **WEB-T29** seed re-klynging til ett nedslagsfelt.
- **WEB-T30** forside «lokale bønder»-seksjon.

Hver ny ordre får `verify_command` + ARGUS-MÅL i samme format som dagens. `plan-web.sjef.json` oppdateres med depends_on.

---

## E. Til signering

Alt under er avklart i dialog: monorepo + likeverdige adaptere (låst), nedslagsfelt = Kopano-partner-catchment / pilot Larvik-iVekst, mobil flyttes inn (A1), demo-region Larvik (B1), Vipps simulert til registrering. Gjenstår: **ditt endelige «produser ordrene».**
