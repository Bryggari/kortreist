# DATAKART — Kortreist (kortreist.store)

Grunnlag for personvernerklæring (jf. `Arbeidsordre_jurist_juridiske_sider.md` §3).
Hvert felt under er verifisert mot faktisk `CREATE TABLE`- eller `ALTER TABLE`-setning
i migrasjonsfilene i `kortreist.store/supabase/migrations/`. Gjennomgåtte filer:
0001_kjerne.sql, 0002_rls.sql, 0003_roller.sql, 0004_pakk_signer.sql,
0005_fix_rls_rekursjon.sql, 0006_reservasjon.sql, 0007_ordre_betalt.sql,
0008_unntakskø.sql, 0009_handleopplevelse.sql, 0010_kurv_actions.sql,
0011_pakk_signer_v2.sql, 0012_velferd_demo.sql, 0013_legg_i_kurv_upsert.sql,
0014_verifikasjonsmetadata.sql, 0015_produsent_sted_grunnlagt.sql,
0016_nedslagsfelt.sql, 0017_parti_hentested_proveny_ordinaer.sql,
0018_juridisk_status_jsonb.sql, 0019_anmeldelse.sql.

Klassifisering:
- **ja** = identifiserer eller beskriver en fysisk person direkte.
- **indirekte** = identifiserer person via kobling (FK-kjede til `bruker`, eller
  enkeltpersonforetak der produsentdata = persondata).
- **nei** = ren vare-/system-/beløpsdata.

**Verifikasjonsstatus og evidens:**
- *Verifisert fra kilde:* alle kolonnenavn, datatyper, constraints, RLS-policyer og
  linjereferanser i dette dokumentet er hentet ordrett fra migrasjonsfilene, som er
  lest i sin helhet (alle 2 318 linjer). Linjereferanser (l. N) peker inn i filene under.
- *Skjønnsmessig klassifisering:* kolonnene «Personopplysning» og «Kommentar» er
  juridisk-faglig klassifisering oppå de verifiserte feltdefinisjonene — markert
  «ja (ENK)» der klassifiseringen forutsetter at produsenten er enkeltpersonforetak.
- *Reproduserbar evidens:* hvert funn kan etterprøves med
  `sed -n '<fra>,<til>p' kortreist.store/supabase/migrations/<fil>`.
  Filenes SHA-256 ved lesetidspunkt (2026-06-10):

```
1a8933abeb950d5d67eb60e72ead611d8b1e2b39d6905d612c372799c1405f4a  0001_kjerne.sql
1dea344abea9c2c1f5a0004b22713d32c76c7b7644bd06fa07ffb9115e3bc6fe  0002_rls.sql
9bfc5e65bb533337aed338f7adb0b9098570532264c22b931103d6b1ba0b789f  0003_roller.sql
555f76bcc917e98e3a3618faba47b8b25098ae127205318c7d3f07156dc49373  0004_pakk_signer.sql
aa36253653a14f56de49160ae915064f31921a4dc52a5c9d848caf4124f3c2a5  0005_fix_rls_rekursjon.sql
f037bee50b4d1986fc0623d2014be0a74a2366988395aeb7f7f455845db84725  0006_reservasjon.sql
5eaa899a4eec866c1c9c15261f4b2be583b154cf9b7562238af292134928f5f6  0007_ordre_betalt.sql
dc6258e8536e61a7c2cd6adc71fb12d7f61e1bf712c0a9b6d6b835a3882cb3a5  0008_unntakskø.sql
2495049ed862ad4ba3554eb08d7a7222b5f2e7bac8ac1386944e8c0d2085b48f  0009_handleopplevelse.sql
76b9cbeb8c0b7cb70ea473e8248fb1d74ad75f9cde2505f76e7ba0c4a947d6f8  0010_kurv_actions.sql
0e0fe600a45b7f01a63267d4c9cfaf2579cea38b452e6af9531dff172d8cd8af  0011_pakk_signer_v2.sql
c75ba421c65104d7c5d1f09dc518d665fec38e135fdd6bf23421324c1e2f5d32  0012_velferd_demo.sql
62512c8a544bda83ec47c9199a9074c5590a26667b7c2e0ce48c0e16e702e4ca  0013_legg_i_kurv_upsert.sql
6446afba03b6b27fd3e0d82cab0dec11d46cd00ace6a00272e519f83707d1ffc  0014_verifikasjonsmetadata.sql
e7723d2a40acd016a844805489d8dd77432cc9693f5de63bbc5e8527831c48bc  0015_produsent_sted_grunnlagt.sql
f6e65c3c999762c61ef3956949cfc9fab84a9fabf80bcad536adcd460d734569  0016_nedslagsfelt.sql
1d64a0e93b3e7d2e1ceaaf9af3c16a6e5a4581b082bc586454f98b46aae1b37d  0017_parti_hentested_proveny_ordinaer.sql
ca62f450db67896161bdf3f0eee9f140c7239353bb88fa054d62e650837baf22  0018_juridisk_status_jsonb.sql
1ee5103724ec1efe995ec2c001b9fa6b78a350cc7d04a22378956cc3f53969f0  0019_anmeldelse.sql
```

Dette dokumentet er ren dokumentasjon — det endrer ingen kode og intet databaseskjema.

*Status: rapportert kildegjennomgang.* Innholdet er lest direkte fra filene over, men er
ikke uavhengig kontrollert av en annen part. Jurist/kontrollør kan etterprøve mot filene
selv (SHA-256 over) eller be om hash-verifisert uttrekk før erklæringen ferdigstilles.

---

## 1. Tabeller med personopplysninger

### 1.1 `bruker`

Opprettes automatisk for hver rad i `auth.users` (trigger `trg_handle_new_auth_user`, 0003 linje 31–35). E-post/passord ligger i Supabase Auth (`auth.users`), ikke i denne tabellen.

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | Intern bruker-ID; nøkkel til alle persondata | 0001 (l. 11) |
| auth_user_id | uuid | ja | Unik kobling til `auth.users` (e-post/innlogging) | 0001 (l. 12) |
| rolle | text[] | ja | produsent/forbruker/sjafor/admin (whitelist-constraint i 0003 l. 8–12) | 0001 (l. 13), 0003 |
| samtykker | jsonb | ja | Samtykkelagring per bruker (innhold udefinert i skjema) | 0001 (l. 14) |
| er_seed | boolean | nei | Flagg for syntetisk testkonto | 0009 (l. 86) |
| medlem_siden | date | ja | Når kontoen ble medlem | 0009 (l. 87) |
| opprettet | timestamptz | ja | Registreringstidspunkt | 0001 (l. 15) |

RLS: brukeren ser/endrer kun egen rad (0002 l. 34–41).

### 1.2 `produsent`

B2B-aktør, men for enkeltpersonforetak (gårder) er dette persondata. NB: 0006 (l. 31–33) åpner `produsent_select_offentlig_navn ... using (true)` — **hele produsent-raden er lesbar for alle innloggede**, inkl. telefon og e-post (egen merknad i 0006 l. 16–17).

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | Tenant-ID | 0001 (l. 23) |
| bruker_id | uuid | ja | Eier-kobling til `bruker` | 0001 (l. 24) |
| orgnr | text | ja (ENK) | Organisasjonsnummer | 0001 (l. 25) |
| navn | text | ja (ENK) | Virksomhets-/gårdsnavn | 0001 (l. 26) |
| kontaktperson | text | ja | Navn på fysisk person | 0001 (l. 27) |
| telefon | text | ja | Telefonnummer | 0001 (l. 28) |
| epost | text | ja | E-postadresse | 0001 (l. 29) |
| lokasjon_geo | geography(point,4326) | ja | Geokoordinat — for gårdsbruk ofte = bostedsadresse | 0001 (l. 30) |
| mattilsynet_registrert | boolean | ja (ENK) | Registreringsstatus | 0001 (l. 31) |
| reko_ring | text | ja (ENK) | REKO-tilknytning | 0001 (l. 32) |
| kvalitetsklasse_tillatelser | text[] | nei | Tillatelsesliste | 0001 (l. 33) |
| status | text | nei | aktiv/dvale | 0001 (l. 34) |
| historie | text | ja (ENK) | Fritekst-historie om gården/personen | 0009 (l. 74) |
| bilde_url | text | ja | Kan vise person(er) | 0009 (l. 75) |
| tags | text[] | ja (ENK) | F.eks. «Familiegård», «Ung bonde» (kommentar 0009 l. 79) | 0009 (l. 76) |
| er_seed | boolean | nei | Syntetisk seed-konto | 0009 (l. 77) |
| medlem_siden | date | ja | Medlemskapsdato | 0009 (l. 78) |
| matrikkel | text | ja | Gnr/bnr — eiendomsreferanse, identifiserer eier | 0014 (l. 16–17) |
| sted | text | ja | Lesbart stedsnavn, f.eks. «Tjøllingvollen, Larvik» | 0015 (l. 8) |
| grunnlagt | date | indirekte | Etableringsdato | 0015 (l. 9) |
| nedslagsfelt_id | uuid | indirekte | FK til `nedslagsfelt` — geografisk plassering av produsenten | 0016 (l. 43–45) |
| opprettet | timestamptz | indirekte | Opprettelsestidspunkt | 0001 (l. 35) |

### 1.3 `kurv`

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | — | 0001 (l. 84) |
| forbruker_id | uuid | ja | FK til `bruker` | 0001 (l. 85) |
| linjer | jsonb | indirekte | Kjøpshistorikk-i-spe: {parti_id, mengde} per bruker | 0001 (l. 86) |
| leveringsvalg | text | ja | henting/levering | 0001 (l. 87) |
| hentepunkt | text | ja | Hentested valgt av bruker | 0001 (l. 88) |
| adresse | text | ja | **Leveringsadresse i klartekst** | 0001 (l. 89) |
| voucher_id | uuid | indirekte | Kobling bruker ↔ voucher (velferdsordning) — se funn (a) | 0001 (l. 90, FK l. 263–264) |
| status | text | indirekte | åpen/bestilt | 0001 (l. 91) |
| opprettet | timestamptz | indirekte | — | 0001 (l. 92) |

RLS: kun eier (0002 l. 121–134).

### 1.4 `ordre`

Ingen direkte personfelter, men hele raden er indirekte persondata via `kurv_id → kurv.forbruker_id → bruker`.

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | — | 0001 (l. 100) |
| kurv_id | uuid | indirekte | Kobler ordren til forbruker | 0001 (l. 101) |
| b2b_avtale_id | uuid | indirekte | B2B-kobling | 0001 (l. 102) |
| type | text | nei | b2c/b2b | 0001 (l. 103) |
| belop_brutto | numeric(12,2) | indirekte | Transaksjonsbeløp per person | 0001 (l. 104) |
| leveringsgebyr | numeric(12,2) | nei | — | 0001 (l. 105) |
| voucher_rabatt | numeric(12,2) | indirekte | Avslører voucher-bruk (velferd) på ordrenivå | 0001 (l. 106) |
| avrunding_til_stiftelse | numeric(12,2) | indirekte | Frivillig donasjon per ordre | 0001 (l. 107) |
| status | text | indirekte | Tilstandsmaskin opprettet→…→refundert | 0001 (l. 108) |
| rute_id | uuid | indirekte | Kobling til leveringsrute | 0001 (l. 109) |
| opprettet | timestamptz | indirekte | Kjøpstidspunkt | 0001 (l. 110) |

### 1.5 `ordrelinje`

Indirekte persondata for både forbruker (via ordre→kurv) og produsent (via produsent_id).

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | — | 0001 (l. 119) |
| ordre_id | uuid | indirekte | → forbruker | 0001 (l. 120) |
| parti_id | uuid | indirekte | Hvilken vare personen kjøpte | 0001 (l. 121) |
| produsent_id | uuid | indirekte | → produsent (ENK = person) | 0001 (l. 122) |
| mengde | numeric(12,3) | indirekte | Kjøpsdetalj | 0001 (l. 123) |
| enhetspris | numeric(12,2) | indirekte | Kjøpsdetalj | 0001 (l. 124) |
| linjetype | text | nei | vare/levering/provisjon | 0001 (l. 125) |
| selger_av_rekord | text | nei | produsent/kortreist | 0001 (l. 126) |
| mva_sats | numeric(4,3) | nei | 0.150/0.250 | 0001 (l. 127) |
| take_rate_belop | numeric(12,2) | indirekte | Produsentens inntektsdata | 0001 (l. 128) |
| spread_belop | numeric(12,2) | nei | Internt | 0001 (l. 129) |
| refundert_mengde | numeric(12,3) | indirekte | Refusjonshistorikk | 0001 (l. 130) |
| opprettet | timestamptz | indirekte | — | 0001 (l. 131) |

### 1.6 `betaling`

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | — | 0001 (l. 173) |
| ordre_id | uuid | indirekte | → forbruker | 0001 (l. 174) |
| belop | numeric(12,2) | indirekte | Betalt beløp | 0001 (l. 175) |
| take_rate | numeric(12,2) | nei | Internt | 0001 (l. 176) |
| spread | numeric(12,2) | nei | Internt | 0001 (l. 177) |
| leveringsgebyr | numeric(12,2) | nei | — | 0001 (l. 178) |
| avrunding_til_stiftelse | numeric(12,2) | indirekte | Donasjon per betaling | 0001 (l. 179) |
| metode | text | nei | Constraint: kun `'vipps'` | 0001 (l. 180) |
| status | text | indirekte | initiert/fullført/feilet/refundert | 0001 (l. 181) |
| opprettet | timestamptz | indirekte | Betalingstidspunkt | 0001 (l. 182) |

**Ingen kortdata-kolonner. Ingen vipps-referanse-kolonne.** Se funn (f).

### 1.7 `levering`

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | — | 0001 (l. 158) |
| ordre_id | uuid | indirekte | → forbruker | 0001 (l. 159) |
| rute_id | uuid | indirekte | → rute (sjåfør) | 0001 (l. 160) |
| status | text | indirekte | planlagt/i_bil/levert | 0001 (l. 161) |
| bekreftelse | text | ja | `QR_skann` eller `signatur` — mottaks-/kvitteringsmåte | 0001 (l. 162) |
| tidspunkt | timestamptz | ja | Når levering skjedde hos personen | 0001 (l. 163) |
| offline_synk_flagg | boolean | nei | Teknisk | 0001 (l. 164) |
| opprettet | timestamptz | indirekte | — | 0001 (l. 165) |

### 1.8 `reservasjon`

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | — | 0006 (l. 44) |
| parti_id | uuid | indirekte | Vare personen vurderer å kjøpe | 0006 (l. 45) |
| kurv_id | uuid | indirekte | → forbruker | 0006 (l. 46) |
| mengde | numeric(12,3) | indirekte | — | 0006 (l. 47) |
| opprettet | timestamptz | indirekte | Atferdstidsstempel | 0006 (l. 48) |
| utloper_tid | timestamptz | nei | TTL | 0006 (l. 49) |
| status | text | indirekte | aktiv/utløpt/konvertert/frigitt | 0006 (l. 50) |

### 1.9 `salgsbilag`

Bokføringspliktig materiale; indirekte persondata via ordre/ordrelinje-kobling.

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | — | 0001 (l. 190) |
| ordre_id | uuid | indirekte | → forbruker | 0001 (l. 191) |
| ordrelinje_id | uuid | indirekte | → forbruker/produsent | 0001 (l. 192) |
| utsteder | text | nei | produsent/kortreist | 0001 (l. 193) |
| linjer | jsonb | indirekte | Kopi av kjøpslinjer (ordrelinje_id, parti_id, mengde, enhetspris, mva_sats; jf. 0007 l. 131–139) | 0001 (l. 194) |
| ehf_eksport | jsonb | indirekte | Fakturaeksport | 0001 (l. 195) |
| parti_id | uuid | indirekte | Mal-kobling | 0004 (l. 11) |
| er_mal | boolean | nei | Mal vs. endelig bilag | 0004 (l. 12) |
| generert_tidspunkt | timestamptz | indirekte | — | 0001 (l. 196) |

### 1.10 `anmeldelse`

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | — | 0019 (l. 14) |
| parti_id | uuid | indirekte | Anmeldt vare | 0019 (l. 15) |
| produkt_id | uuid | indirekte | Anmeldt vare | 0019 (l. 16) |
| bruker_id | uuid | ja | Hvem som anmeldte — `not null` | 0019 (l. 17) |
| rating | integer | ja | 1–5, ytring knyttet til person | 0019 (l. 18) |
| tekst | text | ja | Fritekst-ytring | 0019 (l. 19) |
| verifisert_kjoper | boolean | ja | **Utledet av faktisk kjøp** — se funn (b) | 0019 (l. 20) |
| opprettet | timestamptz | ja | — | 0019 (l. 21) |

RLS: `anmeldelse_select_offentlig ... using (true)` + `grant select ... to anon, authenticated` (0019 l. 119–120, 147) — **offentlig lesbar, også for anonyme**, inkl. `bruker_id`.

### 1.11 `voucher`

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | indirekte | — | 0001 (l. 253) |
| stiftelse_id | uuid | nei | Utstedende stiftelse | 0001 (l. 254) |
| husholdning_ref | text | ja | **Referanse til husholdning som mottar støtte** — avslører økonomisk/sosial situasjon — se funn (a) | 0001 (l. 255) |
| verdi | numeric(12,2) | ja | Støttebeløp per husholdning | 0001 (l. 256) |
| binding | text | indirekte | Bindingsvilkår for støtten | 0001 (l. 257) |
| status | text | indirekte | utstedt/innløst/utløpt — bruksmønster | 0001 (l. 258) |
| opprettet | timestamptz | indirekte | — | 0001 (l. 259) |

Fase 2-tabell («Blokkert av B1 (jurist)», kommentar 0001 l. 261). RLS på uten policies (0002 l. 306).

### 1.12 `verifikasjonsmetadata`

Persondata kun indirekte: rader peker på produsent/produkt (ENK = person) og dokumenterer sertifiseringsstatus.

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | nei | — | 0014 (l. 30) |
| eier_type | text | nei | produsent/produkt (polymorf) | 0014 (l. 31) |
| eier_id | uuid | indirekte | → produsent (ENK) eller produkt | 0014 (l. 32) |
| ordning | text | indirekte | debio/nyt_norge/beskyttet_betegnelse/ksl/annet | 0014 (l. 33–35) |
| ekstern_id | text | indirekte | ID hos sertifiseringsordning | 0014 (l. 36) |
| verifisert_dato | date | nei | — | 0014 (l. 37) |
| kilde_url | text | nei | — | 0014 (l. 38) |
| status | text | indirekte | verifisert/selvdeklarert/utlopt — påstand om virksomheten | 0014 (l. 39–41) |
| opprettet | timestamptz | nei | — | 0014 (l. 42) |

RLS: lesbar for alle authenticated (0014 l. 61–65); skrivbar kun av eier; ingen DELETE-policy.

### 1.13 `sporingspost`

Chain-of-custody. Inneholder persondata om produsent/sjåfør (aktør), og er **offentlig lesbar**: 0008 (l. 10–12) `sporingspost_select_offentlig ... using (true)` (QR-sporingsside er åpen URL).

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | nei | — | 0001 (l. 219) |
| parti_id | uuid | indirekte | — | 0001 (l. 220) |
| sekvens | bigint | nei | — | 0001 (l. 221) |
| hendelse | text | indirekte | pakket/i_bil/levert/mottatt | 0001 (l. 222) |
| aktor_id | uuid | ja | FK til `bruker` — hvem utførte hendelsen | 0001 (l. 223) |
| tid_enhet | timestamptz | ja | Tidspunkt fra aktørens enhet | 0001 (l. 224) |
| tid_server | timestamptz | ja | Autoritativt tidspunkt | 0001 (l. 225) |
| sted | geography(point,4326) | ja | Posisjon ved hendelsen | 0001 (l. 226) |
| signatur | text | ja | Signatur fra aktør | 0001 (l. 227) |
| prev_hash / post_hash | text | nei | Kjede-integritet | 0001 (l. 228–229) |
| qr_ref | text | nei | Sporings-ID | 0001 (l. 230) |

Append-only (ingen update/delete-policy, 0002 l. 300) — relevant for slette-rettigheten (GDPR art. 17).

### 1.14 `haccp`

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | nei | — | 0001 (l. 205) |
| parti_id / levering_id | uuid | indirekte | — | 0001 (l. 206–207) |
| temp_sone | text | nei | ambient/kjøl/frys | 0001 (l. 208) |
| tidsstempel | timestamptz | indirekte | — | 0001 (l. 209) |
| signatur | text | ja | Signatur fra den som logget | 0001 (l. 210) |

### 1.15 `rute`

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | nei | — | 0001 (l. 139) |
| type | text | nei | plukkerute/b2b_bulk | 0001 (l. 140) |
| klynge_geo | geography(point,4326) | indirekte | Geografisk klynge av kunder | 0001 (l. 141) |
| ukesvindu | tstzrange | nei | — | 0001 (l. 142) |
| sjafor_id | uuid | ja | FK til `bruker` — sjåførens arbeidsdata | 0001 (l. 143) |
| kjol_soner | text[] | nei | — | 0001 (l. 144) |
| status / breakeven_referanse | text | nei | — | 0001 (l. 145–146) |

### 1.16 `unntakskø`

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| id | uuid | nei | — | 0008 (l. 18) |
| type | text | nei | — | 0008 (l. 19) |
| ordre_id / parti_id / rute_id | uuid | indirekte | → forbruker/sjåfør | 0008 (l. 20–22) |
| aktor_id | uuid | ja | Hvem utløste konflikten | 0008 (l. 23) |
| innkommende_data | jsonb | ja | Inneholder tid_enhet, **signatur**, bekreftelse (jf. RPC 0008 l. 71–75) | 0008 (l. 24) |
| grunn | text | indirekte | Fritekst | 0008 (l. 25) |
| status | text | nei | venter/avstemt/avvist | 0008 (l. 27) |
| avstemt_av | uuid | ja | Admin-bruker som avstemte | 0008 (l. 28) |
| avstemt_tidspunkt | timestamptz | indirekte | — | 0008 (l. 29) |

### 1.17 `parti` (indirekte — produsent-eksponering)

I hovedsak varedata, men tre felt eksponerer produsenten (ENK = person), og partiet er offentlig synlig i katalogen (0006 l. 21–25):

| Kolonne | Datatype | Personopplysning | Kommentar | Kildemigrasjon |
|---|---|---|---|---|
| merking_produsent | text | ja (ENK) | Produsentens navn i klartekst på merkingen | 0004 (l. 36) |
| merking_opphav | text | indirekte | Settes til produsentnavn for kjøtt (0004 l. 110–114) | 0004 (l. 37) |
| lokasjon_geo | geography(point,4326) | ja (ENK) | Partiets posisjon ≈ gårdens posisjon | 0001 (l. 72) |
| hentested | text | indirekte | Lesbart hentestedsnavn («Gårdsbutikken, Huseby gård») | 0017 (l. 16) |
| (øvrige: kvalitetsklasse, mengder, priser, proveny_andel, ordinaer_pris, rescue_story, haccp_data, sporings_id, status, version) | div. | nei | Varedata | 0001 (l. 60–76), 0009 (l. 67), 0017 (l. 16–18) |

---

## 2. Særlig relevante funn

### (a) Voucher — inntekt/kvalifisering/velferd. NB: feltene står i 0001, IKKE i 0012

**Verifisert:** `0012_velferd_demo.sql` inneholder **ingen voucher-felter**. Hele filen (8 linjer) gjelder dyrevelferd på produkt:

> `0012` l. 5–7:
> ```sql
> alter table public.produkt
>   add column if not exists velferd jsonb not null default '{}'::jsonb;
> comment on column public.produkt.velferd is 'Dyrevelferd-info for kjøtt: flokk_storrelse, beite_dager, opphav_rase, slaktested_avstand_km, ute_aar_rundt';
> ```

Ordet «velferd» i 0012 er altså **dyrevelferd (kjøtt)** — ikke sosial velferd. Det finnes **ingen kolonner for inntekt eller kvalifisering** i noen av migrasjonene 0001–0019 (verifisert ved gjennomlesing av samtlige).

Voucher-tabellen ligger i `0001_kjerne.sql` l. 252–261:

> ```sql
> create table if not exists public.voucher (
>   id uuid primary key default gen_random_uuid(),
>   stiftelse_id uuid,
>   husholdning_ref text,
>   verdi numeric(12,2) not null default 0,
>   binding text,
>   status text not null default 'utstedt' check (status in ('utstedt','innløst','utløpt')),
>   opprettet timestamptz not null default now()
> );
> comment on table public.voucher is '🔵 Fase 2 — Voucher fra stiftelse. Blokkert av B1 (jurist).';
> ```

Personvernpoeng: `husholdning_ref` + kobling `kurv.voucher_id` (0001 l. 90, FK l. 263–264) + `ordre.voucher_rabatt` (0001 l. 106) gjør at en husholdnings mottak og bruk av økonomisk støtte kan leses ut av handelsdataene. Dette er opplysninger om økonomisk/sosial situasjon og må behandles i den separate GDPR-vurderingen (arbeidsordre §8).

### (b) Anmeldelse (0019) — `verifisert_kjoper` og kobling bruker↔kjøp

> `0019` l. 13–24 (utdrag):
> ```sql
> create table if not exists public.anmeldelse (
>   ...
>   bruker_id uuid not null references public.bruker(id) on delete cascade,
>   rating integer not null check (rating between 1 and 5),
>   tekst text,
>   verifisert_kjoper boolean not null default false,
> ```

> `0019` l. 28–29 (kolonnekommentar):
> ```sql
> comment on column public.anmeldelse.verifisert_kjoper is
>   'UTLEDET DB-side (trigger trg_anmeldelse_verifisert_kjoper): true hvis bruker har betalt ordrelinje (status betalt/plukket/levert/bekreftet) på varen. Klient-input ignoreres.';
> ```

Funksjonen `er_verifisert_kjoper` (0019 l. 42–68) joiner `ordrelinje → ordre → kurv` på `k.forbruker_id = p_bruker_id` og `o.status in ('betalt','plukket','levert','bekreftet')`. Det betyr: **systemet slår opp brukerens faktiske kjøpshistorikk og publiserer resultatet** («verifisert kjøper») sammen med anmeldelsen. Anmeldelser er offentlig lesbare for alle, også uinnloggede: `anmeldelse_select_offentlig ... using (true)` (l. 119–120) + `grant select on public.anmeldelse to anon, authenticated` (l. 147). Et offentlig `verifisert_kjoper=true` avslører dermed at brukeren (via `bruker_id`) faktisk har kjøpt varen — dette må omtales i personvernerklæringen (arbeidsordre §4 pkt. 7).

### (c) Verifikasjonsmetadata (0014)

> `0014` l. 29–43 (utdrag):
> ```sql
> create table if not exists public.verifikasjonsmetadata (
>   id uuid primary key default gen_random_uuid(),
>   eier_type text not null check (eier_type in ('produsent','produkt')),
>   eier_id uuid not null,
>   ordning text not null check (ordning in (
>     'debio','nyt_norge','beskyttet_betegnelse','ksl','annet'
>   )),
>   ekstern_id text,
>   verifisert_dato date,
>   kilde_url text,
>   status text not null default 'selvdeklarert' check (status in (
>     'verifisert','selvdeklarert','utlopt'
>   )),
> ```

Pluss to nye felt i samme migrasjon: `produsent.matrikkel` (l. 16–17, «Norsk matrikkel-referanse (gnr/bnr eller fullformat)») og `produkt.produksjonsmetode` (l. 21–22). Matrikkel-referanse identifiserer eiendom og dermed eier — persondata for ENK-produsenter. Tabellen er lesbar for alle innloggede (l. 61–65) og har ingen DELETE-policy (l. 132).

### (d) Nedslagsfelt (0016) — geografi lagres IKKE per (forbruker-)bruker

> `0016` l. 12–23 (utdrag):
> ```sql
> create table if not exists public.nedslagsfelt (
>   id uuid primary key default gen_random_uuid(),
>   navn text not null unique,
>   kopano_partner text,
>   region text,
>   kommuner text[] not null default '{}',
>   postnr_prefiks text[] not null default '{}',
>   senterpunkt geography(point, 4326),
>   radius_km numeric,
> ```

> `0016` l. 43–45:
> ```sql
> alter table public.produsent
>   add column if not exists nedslagsfelt_id uuid
>     references public.nedslagsfelt(id) on delete set null;
> ```

**Verifisert:** `nedslagsfelt` er ren referansedata (kommune-/postnummerlister, senterpunkt+radius) uten personfelter, offentlig lesbar (l. 60–65). Den eneste persistente koblingen er `produsent.nedslagsfelt_id` — **per produsent, ikke per forbruker**. Ingen migrasjon 0001–0019 legger geografi-kolonne på `bruker` eller `kurv` utover `kurv.adresse`/`hentepunkt` (0001 l. 88–89). Dette samsvarer med arbeidsordren §3: forbrukerens by/postnr→nedslagsfelt lagres i **cookie**, ikke i databasen. Personvernerklæringen må dermed dekke cookien (arbeidsordre §4 pkt. 6), ikke en DB-kolonne.

### (e) `juridisk_status` jsonb (0018)

> `0018` l. 24–32 (utdrag):
> ```sql
> alter table public.produkt
>   alter column juridisk_status type jsonb
>   using case
>     when juridisk_status is null then null
>     when pg_input_is_valid(juridisk_status, 'jsonb')
>          and jsonb_typeof(juridisk_status::jsonb) = 'object'
>       then juridisk_status::jsonb
>     else jsonb_build_object('tekst', juridisk_status)
>   end;
> ```

> `0018` l. 37–38 (kolonnekommentar):
> ```sql
> comment on column public.produkt.juridisk_status is
>   'Lovpålagt merking per kategori som jsonb (§18.3). Skjema per varematrise §5 — fisk: {art, villfanget, fangstomrade, fangstdato, vektklasse}; egg: {vektklasse}; honning: {geografisk_opphav}; grønt/bær: {opprinnelsesland}. ...';
> ```

**Verifisert:** Dette er lovpålagt varemerking (matinformasjon), ikke personopplysninger. Eneste personvern-tilgrensning: `geografisk_opphav` (honning) og `opprinnelsesland` kan peke mot produsentens gård, men feltet beskriver varen.

### (f) Ordre/betaling — lagres kortdata? Vipps-referanser?

**Kortdata: nei.** `betaling` (0001 l. 172–183) har kun kolonnene id, ordre_id, belop, take_rate, spread, leveringsgebyr, avrunding_til_stiftelse, metode, status, opprettet. `metode` er constraint-låst:

> `0001` l. 180: `metode text not null default 'vipps' check (metode in ('vipps'))`

Ingen kolonner for kortnummer, kortholder, PAN, utløpsdato e.l. finnes i noen migrasjon.

**Vipps-referanse: tas imot, men persisteres ikke.** RPC-en i 0007 har parameter `p_vipps_ref text` (l. 9), men INSERT-en til `betaling` (0007 l. 116–123) skriver den **ikke** til noen kolonne:

> ```sql
> insert into public.betaling (
>   id, ordre_id, belop, take_rate, spread, leveringsgebyr,
>   avrunding_til_stiftelse, metode, status
> ) values (
>   v_betaling_id, v_ordre_id, v_belop_etter_avrund,
>   v_provisjon_sum, v_spread_sum, p_leveringsgebyr,
>   v_avrund, 'vipps', 'fullført'
> );
> ```

`p_vipps_ref` returneres bare i JSON-svaret (0007 l. 188: `'vipps_ref', p_vipps_ref`). Kommentar i 0007 l. 114 bekrefter: «Vipps test-modus — ekte sandbox-kall i lib/vipps.ts på klient». Personvernerklæringen kan dermed fastslå at databasen verken lagrer kortdata eller Vipps-transaksjonsreferanser per i dag — men hvis Vipps-referanser senere skal persisteres (for refusjon/avstemming), må erklæringen oppdateres.

### (g) Avviksliste — offentlig/anon eksponering av persondata (verifisert mot RLS-policyer)

| Tabell | Policy / grant (ordrett) | Hvem kan lese | Hva eksponeres | Kilde |
|---|---|---|---|---|
| `produsent` | `create policy produsent_select_offentlig_navn on public.produsent for select using (true);` | Alle innloggede | **Hele raden**, inkl. telefon, epost, lokasjon_geo, matrikkel. Egen merknad i filen: «produsent-raden eksponeres i sin helhet; en kataloglinje-view som kun viser id+navn+reko_ring kan introduseres senere.» | 0006 (l. 16–17, 31–33) |
| `anmeldelse` | `create policy anmeldelse_select_offentlig ... for select using (true);` + `grant select on public.anmeldelse to anon, authenticated;` | **Alle, også uinnloggede (anon)** | bruker_id, rating, tekst, verifisert_kjoper | 0019 (l. 118–120, 147) |
| `sporingspost` | `create policy sporingspost_select_offentlig on public.sporingspost for select using (true);` | Alle (sporingsside er åpen URL, jf. filkommentar l. 7–9) | aktor_id, tid_enhet/tid_server, sted (geokoordinat), signatur | 0008 (l. 10–12) |
| `parti` | `create policy parti_select_offentlig_katalog ... using (status = 'pakket' and (mengde_tilgjengelig - mengde_reservert) > 0);` | Alle innloggede (pakkede parti med ledig mengde) | merking_produsent (produsentnavn), merking_opphav, lokasjon_geo, hentested | 0006 (l. 20–25); felter fra 0001 l. 72, 0004 l. 34–37, 0017 l. 16 |
| `verifikasjonsmetadata` | `create policy verifikasjonsmetadata_select_offentlig ... for select to authenticated using (true);` | Alle innloggede | Sertifiseringsstatus per produsent/produkt, inkl. `selvdeklarert`-status | 0014 (l. 59–65) |
| `produkt` | `create policy produkt_select_offentlig_katalog on public.produkt for select using (true);` | Alle innloggede | Varedata + produsent_id (kobling til offentlig produsent-rad) | 0006 (l. 27–29) |
| `nedslagsfelt` | `create policy nedslagsfelt_select_offentlig ... using (true);` + `grant select ... to anon, authenticated;` | Alle, også anon | Kun referansedata (ingen persondata) | 0016 (l. 60–65) |

Disse avvikene bør adresseres i personvernerklæringen (hva som er offentlig synlig og hvorfor), og produsent-eksponeringen bør vurderes innsnevret til en kataloglinje-view slik 0006 selv foreslår.

---

## 3. Tabeller uten egne personopplysningsfelter

| Tabell | Kildemigrasjon | Begrunnelse |
|---|---|---|
| `produkt` | 0001 (l. 42–53), 0009 (l. 47–55), 0012 (l. 5–7), 0014 (l. 21–22), 0018 | Alle egne kolonner er varedata (navn, kategori, enhet, næring, allergener, velferd-jsonb, juridisk_status, produksjonsmetode). **Klassifisering: indirekte personopplysning ved ENK og ved sammenstilling** — `produsent_id` (0001 l. 44) kobler varen til produsent-raden, som for enkeltpersonforetak er persondata, og produktkatalogen er offentlig lesbar sammen med produsent-raden (funn (g)). Selve persondataene bærer dog `produsent`-raden (§1.2); produkt-raden tilfører ingen opplysninger om personen utover at virksomheten selger varen. I personvernerklæringen dekkes dette under produsentdata/offentlig katalog. |
| `nedslagsfelt` | 0016 (l. 12–31) | Geografisk referansedata (kommunelister, postnr-prefiks, senterpunkt+radius, partner-navn). Ingen kobling til enkeltpersoner. |
| `esg_proveny_dok` | 0001 (l. 238–247) | B2B-/ESG-aggregater (periode, svinn_redusert, opphavsdata, csrd_felter). Fase 2, tom tabell; ingen personfelter. |

(`parti` er ført i §1.17 fordi `merking_produsent`/`lokasjon_geo` eksponerer produsenten; resten av tabellen er varedata.)

---

Kilde: supabase/migrations 0001–0019, lest 2026-06-10.
