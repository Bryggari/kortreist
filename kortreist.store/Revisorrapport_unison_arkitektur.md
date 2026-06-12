# Revisorrapport — Unison arkitektur: én delt kilde for app + nettside

**Fra:** Revisor (Cowork) · **Til:** Arkitekt
**Dato:** 2026-06-10 · **Status:** bevisbasert tilstandsrapport + korreksjonsgrunnlag.
**Mandat:** «App og nettside skal ha samme database, og derfor være like. Hvordan ordner vi det?» — sjekket mot faktiske filer, ikke antatt.
**Epistemikk:** [V] verifisert mot fil/kommando · [E] estimat/vurdering. Bevisnivå: alle F-funn er E2 (parsed fra fil) der ikke annet er nevnt.

---

## 0. Konklusjon (først)

App og nettside deler **ingen** kilde i dag, og er **strukturelt ulike**. Appen kjører mot et live Supabase-prosjekt med all forretningslogikk i databasen (RPC-funksjoner + RLS). Nettsiden er en frittstående Next.js-app på **hardkodet mock** (`data.ts`) uten Supabase-tilkobling, med forretningslogikk **reimplementert i TypeScript** og en datamodell som **avviker fra det kanoniske skjemaet** på konkrete felt. Delt logikk (`jsonld`, `qr`) er **kopiert og allerede divergert**.

«Like» kan derfor ikke oppnås ved å justere UI. Det krever én sannhetskilde og at begge flater leser fra den. Presisering: «like» = samme **data, regler og tilgang** — ikke samme UI (native app vs. web er ulike presentasjonslag, jf. byggespec §2.2).

Vei til unison arkitektur (detaljer §4): (1) ett monorepo + `packages/core`, (2) én Supabase som sannhetskilde med lokal speiling for dev, (3) genererte typer fra skjema, (4) web bytter mock → `core`-spørringer + samme RPC-er, (5) én `seed.sql`, (6) skjemaet utvides for feltene web trenger men DB mangler.

---

## 1. Metode

Lest/kjørt mot faktiske filer i `kortreist/byggepakke/` (app) og `kortreist/kortreist.store/apps/web/` (web):
- App: `package.json`, `lib/supabase.ts`, `lib/auth.ts`, `.env.example`, `supabase/migrations/0001_kjerne.sql`, grep av `.from()`/`.rpc()` på tvers av `app/`, `lib/`, `components/`.
- Web: `src/lib/domene.ts`, `src/lib/data.ts`, `package.json`, `src/lib/`-innhold.
- Felles: søk etter monorepo-konfig og duplikate filer på tvers av begge trær.

---

## 2. Funn (med bevis)

**F1 — Ingen monorepo. [V]**
Søk etter `pnpm-workspace.yaml`/`turbo.json` over begge prosjekter: tomt. App og web er to uavhengige trær med hver sin `package-lock.json`. Ingen delt pakke.

**F2 — To uforenlige datakilde-regimer. [V]**
- App: `@supabase/supabase-js ^2.45.0` (`byggepakke/package.json`), klient i `lib/supabase.ts` (createClient + AsyncStorage), env satt i `byggepakke/.env` (`SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_*`). Leser data via `.from("parti"|"produkt"|"produsent"|"sporingspost"|"verifikasjonsmetadata"|"kurv"|"bruker"|"salgsbilag")`.
- Web: **ingen** `@supabase/*`-avhengighet i `apps/web/package.json`. All data fra `src/lib/data.ts` (hardkodede arrays). Ingen `.from()`/`.rpc()`.

**F3 — Delt logikk er kopiert og divergert. [V]**
Samme filnavn finnes i begge, med ulik størrelse (altså ulikt innhold):
- `jsonld.ts`: app 284 linjer / web 216 linjer.
- `qr.ts`: app 31 / web 20.
- `brreg.ts`: kun app (104), mangler i web.
Dette er ikke «én regel brukt to steder» — det er to implementasjoner som alt har glidd fra hverandre.

**F4 — Forretningslogikk i DB (app) vs. reimplementert i web. [V]**
Skjemaet definerer 19 `public.`-funksjoner, inkl. de atomiske/kritiske: `pakk_signer_hendelse_a(_v)`, `ordre_betalt_hendelse_b`, `reserver_for_kurv`, `legg_i_kurv`, `oppdater_kurv_mengde`, `fjern_fra_kurv`, `frigjor_utlopte_reservasjoner`, `sjafor_bekreft_levering`, `sett_min_rolle`, samt RLS-hjelpere (`gjeldende_bruker_id`, `gjeldende_produsent_ids`, `mine_*_ids`). Appen kaller disse via `.rpc(...)` (8 ulike kall verifisert). Web **reimplementerer** ordrelogikk klientside (`byggOrdreUtkast` i `domene.ts`) i stedet for å kalle DB. → atomisitet, reservasjon og MVA-per-linje håndheves i DB for app, men i løs TS for web. Divergensrisiko er reell, ikke teoretisk.

**F5 — Skjemadrift: web-modellen ≠ kanonisk skjema. [V]**
Web `domene.ts` har funnet på felt som **ikke finnes** som kolonner i `0001_kjerne.sql`, og ignorerer felt som **finnes** i DB. Detaljert matrise i §3. Konsekvens: en ren «bytt mock mot DB-spørring» vil ikke kompilere/levere likt før skjema og modell forenes.

**F6 — Ingen genererte typer. [V]**
Verken app eller web har `supabase gen types`-output (søk etter `database.types`/`types.ts`: ingen). App jobber mot DB uten genererte typer; web vedlikeholder håndskrevet `domene.ts`. Ingen felles type-sannhet.

**F7 — Ingen `seed.sql`. [V]**
`byggepakke/supabase/` har `migrations/` (14 filer) men ingen `seed.sql`. App-data er seedet ad hoc. Web har sin egen mock. Uten én seed kan flatene per definisjon ikke vise det samme.

**F8 — `anmeldelse`-tabell finnes ikke i DB. [V]**
`0001_kjerne.sql` definerer: bruker, produsent, produkt, parti, kurv, ordre, ordrelinje, rute, levering, betaling, salgsbilag, haccp. Ingen `anmeldelse`. Web har `Anmeldelse`-type + mock-anmeldelser (`data.ts`) uten backend.

**F9 — Auth/RLS: ekte i app, demo i web. [V]**
App: `lib/auth.ts` bruker `supabase.auth.signUp/signInWithPassword/getSession`, leser `bruker(rolle[])`, setter rolle via `sett_min_rolle`-RPC; RLS håndheves av DB-funksjoner. Web `portal/page.tsx`: hardkodet «innlogget som …» (demo), ingen RLS.

**F10 — Klientdivergens. [V]**
App-klient bruker AsyncStorage (RN). Web trenger cookie-basert `@supabase/ssr` (SSR). Én delt klient-**instans** er derfor ikke mulig; `core` må eksponere en plattformuavhengig factory + delte spørringer/typer, ikke ett klientobjekt.

---

## 3. Skjemadrift-matrise (kanonisk DB vs. web `domene.ts`)

Kilde DB: `byggepakke/supabase/migrations/0001_kjerne.sql`. Kilde web: `apps/web/src/lib/domene.ts`.

### produsent
| Felt | DB-kolonne | Web-modell |
|---|---|---|
| id, navn, orgnr, kontaktperson, reko_ring, mattilsynet_registrert | ✅ | ✅ |
| bruker_id, telefon, epost, kvalitetsklasse_tillatelser[], status | ✅ | ❌ mangler |
| **sted, region, lat, lon** (geografi) | ❌ finnes ikke | ✅ |
| slug, bilde_url, historie, kort_historie, matrikkel, grunnlagt | ❌ finnes ikke | ✅ |
| verifikasjoner | egen tabell `verifikasjonsmetadata` | ✅ inline array (drift) |

### produkt
| Felt | DB-kolonne | Web-modell |
|---|---|---|
| id, produsent_id, navn, kategori, enhet, beskrivelse, opphavshistorie, bilde_url | ✅ | ✅ |
| **juridisk_status** (text) | ✅ | ❌ — eksplodert i typede felt: |
| allergener[], fangstomrade, villfanget, fangstdato, opprinnelsesland, geografisk_opphav, vektklasse, produksjonsmetode | ❌ ikke egne kolonner | ✅ |

### parti
| Felt | DB-kolonne | Web-modell |
|---|---|---|
| id, produkt_id, kvalitetsklasse, mengde_tilgjengelig, mengde_reservert, selger_av_rekord, hoste_pakkedato, holdbarhet, pris_grunnlag, sporings_id, status | ✅ | ✅ |
| spread_grunnlag, haccp_data (jsonb), version | ✅ | ❌ mangler |
| **hentested, hentested_lat, hentested_lon** (geografi) | ❌ finnes ikke | ✅ |
| **proveny_andel** (anti-disintermediering, §1/§19) | ❌ finnes ikke | ✅ |
| ordinaer_pris (rabattvisning) | ❌ finnes ikke | ✅ |

**Tolkning:** web har bygd inn nettopp de feltene markedsplassen trenger i flaten — geografi (nedslagsfelt), proveny, presentasjon (slug/bilde/historie), typed merking — men disse er **ikke** i det kanoniske skjemaet. Unison arkitektur krever en beslutning per felt: inn i DB (migrasjon) eller i et eksplisitt presentasjonslag.

---

## 4. Korreksjon — vei til én delt kilde (unison arkitektur)

Rekkefølge, med kobling til eksisterende ordrer:

**K1. Ett monorepo + `packages/core` (WEB-T01).**
Rot i `kortreist.store/`: `apps/mobil` (flytt `byggepakke/` inn), `apps/web`, `packages/core`, `supabase/` (flytt migrasjonene inn). `core` eier: Supabase-**factory** (plattformadapter: AsyncStorage vs. ssr), genererte typer, domenelogikk, `jsonld`/`qr`/`brreg` i **én** kopi, og tynne wrappere rundt DB-RPC-ene (F4). App og web sletter sine duplikater og importerer `core`.

**K2. Én Supabase som sannhetskilde + to-miljø-disiplin.**
Det eksisterende hostede prosjektet (appens) er prod-sannhet. Bygg/verify kjører mot **lokal** Supabase (`supabase start` + `db reset` + seed, idempotent) — prod røres kun via gatet `supabase db push`. Web peker til samme prosjekt som app (lokal i dev, hostet i prod). Verner appdata mot destruktiv reset (byggespec §11).

**K3. Genererte typer (single source).**
`supabase gen types typescript` → `packages/core/db.types.ts`. Både app og web bruker disse. Håndskrevet `domene.ts` reduseres til forretningsregler oppå genererte typer.

**K4. Skjema-utvidelse for produktfelt DB mangler (nye migrasjoner).**
Beslutt per felt (§5-G1) og legg som ordinære migrasjoner i delt `supabase/migrations/`:
- `nedslagsfelt`-tabell (Kopano-partner-catchment) + `produsent.nedslagsfelt_id`, `produsent.lokasjon (geo)`, presentasjonsfelt (slug/bilde/historie) — eller flytt presentasjon til eget lag.
- `parti.hentested` (+ geo), `parti.proveny_andel`.
- produkt-merking: enten typede kolonner eller definert `juridisk_status` jsonb-form.
- `anmeldelse`-tabell (F8) — eller utsett.

**K5. Web bytter mock → `core` (WEB-T28 + datalag).**
`data.ts` pensjoneres. Web leser produsent/produkt/parti/sporing via `core`-spørringer (`@supabase/ssr`), og kaller samme RPC-er som app for ordre/reservasjon/pakk→signer (F4). Demo-auth (F9) erstattes av ekte Supabase-auth + RLS.

**K6. Én `seed.sql` (WEB-T29).**
Larvik-klyngen + Stavern Skalldyr (reell) legges i `supabase/seed.sql`. Reseed → app og web viser identisk katalog. Web-mockens Larvik-data flyttes hit; mocken slettes.

---

## 5. Beslutninger arkitekten må ta (gates)

- **G1 — Felt-plassering:** hvilke web-only-felt (geo, slug, bilde, historie, proveny, typed merking) inn i DB-skjema, og hvilke i et presentasjonslag? (Avgjør K4-migrasjonene.)
- **G2 — Klient-factory:** bekreft factory-mønster i `core` (AsyncStorage- vs. ssr-adapter), ikke delt instans.
- **G3 — Anmeldelser:** ny tabell nå, eller utsett til etter MVP?
- **G4 — Type-generering:** kjøres `gen types` i CI mot lokal stack, committet til `core`?
- **G5 — Prod-deling:** deler app og web samme hostede prosjekt fra dag én, eller får web eget til drift er moden?

---

## 6. Vedlegg arkitekten trenger

1. **Skjema-snapshot:** tabeller (12) + RPC-funksjoner (19) — kilde `supabase/migrations/0001–0014`.
2. **RPC-katalog (F4):** pakk_signer_hendelse_a(_v), ordre_betalt_hendelse_b, reserver_for_kurv, legg_i_kurv, oppdater_kurv_mengde, fjern_fra_kurv, frigjor_utlopte_reservasjoner, min_plukkrute, sjafor_bekreft_levering, sett_min_rolle, + RLS-hjelpere.
3. **Drift-matrise (§3)** som mapping-spesifikasjon web-felt → DB/migrasjon.
4. **Duplikat-liste (F3):** filer som skal kollapses til `core`.

---

## 7. Verifikasjon — slik vet vi at det er unison når ferdig

- Både `apps/mobil` og `apps/web` importerer `@kortreist/core`; symbol-diff mot kilde tom (ingen duplisert logikk igjen).
- Web har **ingen** `data.ts`-mock; alle lesninger treffer DB-tabeller.
- Genererte typer er eneste type-kilde; `tsc` grønt i begge apper.
- **Samme seed → identisk katalog:** `curl /butikk` (web) og app-katalog viser samme produsenter/varer/priser.
- Ordre/atomisitet/reservasjon kjøres via samme RPC i begge (ingen klientside-reimplementasjon).
- RLS-test: bruker A ser ikke bruker B — likt i app og web.
