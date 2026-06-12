# Leveransemanifest — juridisk samsvarspakke web (plan-web-jus.sjef.json)

Dato: 2026-06-12.

> **STATUS: GODKJENT — VED EIER-BESLUTNING 2026-06-12.** Gate-utfallet (RØDT på
> dokumentform) er overstyrt av eier; vedtak og avgrensning i
> `audit/jus-pakke-godkjenning-2026-06-12.md`. Verifikasjonsgrunnlaget
> (11/11 verify-porter, exit 0) er uendret og uavkortet.

> **LANSERINGSKLASSIFISERING: IKKE-LANSERINGSKLAR.** Pakken er teknisk komplett og
> verify-verifisert for web-kanalen, men lansering er blokkert av åpne juridiske
> punkter utenfor kodens kontroll: org.nr./forretningsadresse (krever
> selskapsregistrering — angrl. § 8 (1) b/c-opplysninger i vilkår §1 og
> e-postbekreftelse), ekte Vipps-avtale og EU/EØS-e-postleverandørvalg
> (simulerte adaptere til da). Se «UVERIFISERT/ÅPENT» nederst.
>
> **Mobil-avgrensning:** mobil-kanalens mfl. § 11-avvik (`p_avrund_oppover: true`
> hardkodet) påvirker IKKE web-flyten: web sender alltid eksplisitt verdi fra
> brukerens opt-in, og DB-RPC-defaulten er satt til `false` i 0034 — delt
> betalings-/ordrelogikk er dermed juridisk korrekt for web uavhengig av
> mobil-fiksen (som eies av mobil-sporet). Status-klassifisering per oppføring: **VERIFISERT** = uavhengig kjørt
verify-script med exit 0 (Sjef-kjøring etter byggeagent, logget i delt audit-jsonl);
**RAPPORTERT** = agent-påstand uten egen Sjef-rekjøring; **MOCK/SIMULERT** = bevisst
simulert komponent bak adapter (avventer ekstern part); **UVERIFISERT/ÅPENT** = kjent
restpunkt som ikke er lukket.

Reproduksjon: alle kommandoer kjøres fra monorepo-rot
(`/Users/stianb/Projects/kortreist/kortreist.store`) mot lokal Supabase-stack
(`supabase status` oppe, seed-baseline 130 produkter). Hver verify er selvstartende
(`next build` + `next start` på ledig port) og rydder testdata i `finally`.
PASS-tidsstempler er fra `~/Projects/Repertoaret/audit/sjef-build.jsonl`.

## Krav → implementasjon → test (alle VERIFISERT)

| Task | Rettskrav | Implementasjon (hovedfiler) | Reproduserbar test | Sjef-kjørt resultat |
|---|---|---|---|---|
| WEB-T34 | GDPR art. 17 / persondata i katalog-view | migrasjoner 0023–0025 | `node scripts/verify-WEB-T34.js` | PASS 2026-06-10T16:38Z (committet `9637cff`) |
| WEB-T41 | angrl. § 9 a (1) a + (2) — rangeringsparametere | `apps/web/src/app/slik-rangerer-vi/page.tsx`, lenker i `KatalogFilter.tsx`/`Footer.tsx`, sitemap | `node scripts/verify-WEB-T41.js && node scripts/verify-design.js` | PASS 2026-06-11T09:15Z (7/7 krav: side SSR, «ingen betalt plassering», lenke på /butikk±cookie og /sok±?q, sitemap) |
| WEB-T42 | angrl. § 9 a (1) b — næringsdrivende-erklæring | migrasjon `0028_naeringsdrivende_erklaering.sql`, onboarding-side+route, `produsent_katalog`-view, `PartiKort`/varesiden | `node scripts/verify-WEB-T42.js && node scripts/verify-design.js` | PASS 2026-06-11T09:54Z (avvist uten bekreftelse → 0 rader/ingen rolle; DB-rad m/ tidsstempel+tekstversjon `2026-06-11.v1`; anon ser kun boolean; u-erklært seed vises uten påstand) |
| WEB-T43 | angrl. § 18 + § 8 (1) — bekreftelse på varig medium | migrasjon `0029_epost_utboks.sql` (unik (ordre_id,type), eier-RLS), `packages/core/epost/{type,adapter,ordrebekreftelse}.ts`, `api/ordre/bekreftelse`, kobling i `api/vipps/retur` | `node scripts/verify-WEB-T43.js` | PASS 2026-06-11T10:41Z (felt-for-felt mot Postgres-radene; 6 triggere inkl. parallelle → 1 utboks-rad; varig-medium-test med URL-stripping; 401/404/anon-42501) |
| WEB-T44 | ekomloven § 3-15 — cookie-klassifisering/samtykke | `region-cookie.ts` (klassifiseringsblokk m/ kildeanker), `velg-sted` (samtykketekst + fjern-gren), personvern §7 i leveransefil + web-side | `node scripts/verify-WEB-T44.js && node scripts/verify-design.js` | PASS 2026-06-11T11:20Z (26 ruter crawlet: 0 Set-Cookie anonymt; kun kr_region settes, kun via gyldig POST; fjern → Max-Age=0; §7-fraser felles i md+HTML; setter-allowlist-skann) |
| WEB-T40 | matinformasjonsforskriften (forordning 1169/2011 art. 9/14/21/44, vedlegg II) — allergener før kjøp | `packages/core/validering.ts` (`validerAllergener`/`allergenVisning`/`ALLERGENER_VEDLEGG_II`), varesiden, portal-publisering | `node scripts/verify-WEB-T40.js && node scripts/verify-design.js` | PASS 2026-06-11T12:21Z (133/133 anon-synlige varesider == core-fasit; «Inneholder:»-posisjon < kjøpsmarkør; tom array → ærlig «Ikke oppgitt»; sentinel «ingen» → «bekreftet»; publisering blokkeres uten stilling) |
| WEB-T35 | angrl. § 8 (1) k / § 22 b / §§ 20–21 — per-vare angrerett | `angrerettStatus()` i core/validering, migrasjon `0030_ordrelinje_angrerett.sql` (+ RPC-logging, uendret signatur), varesiden, kassen per linje, ordreutkast, T43-kobling | `node scripts/verify-WEB-T35.js && node scripts/verify-design.js` | PASS 2026-06-11T14:21Z (SQL==TS-avledning over 134 rader; merker i HTML på side+kasse; override snur begge veier; utkast per linje; ordrelinje-rader m/ logget status vist rått) |
| WEB-T38 | fkjl. § 15 (2) — uttrykkelig avviksaksept per vare | migrasjon `0031_ordrelinje_avvik_aksept.sql` (kurv.avvik_aksept → ordrelinje.avvik_akseptert via RPC), varesiden (konkret avvik), kassen (checkbox per linje), 409-håndhevelse i beginOrder+vipps/start | `node scripts/verify-WEB-T38.js && node scripts/verify-design.js` | PASS 2026-06-11T15:31Z (409 m/ konkrete mangler uten/ved delvis aksept; betalt ordre logger {avvik, akseptert_tid, klasse} per linje; klasse A uendret flyt; aldri forhåndsavkrysset) |
| WEB-T36 | angrl. § 16 (1)–(3) + § 8 (1) a/e — betalingspliktig knapp + nøkkelopplysninger | `Bestillingsoppsummering.tsx`, `CheckoutSkjema.tsx` (knapp «Bestill med betalingsplikt», scroll-til-topp) | `node scripts/verify-WEB-T36.js && node scripts/verify-design.js` | PASS 2026-06-11T16:27Z (DOM-bevis: opplysningsblokk → knapp med 0 tegn imellom; totaler == Postgres-fasit; felt-tak 6/8; §-avvik dokumentert: § 16 viser til a, e, n — ikke o) |
| WEB-T37 | ehl. § 11 (1) d + (3) — terskel-bekreftelse, bevissikring | core-terskelregel (`UVANLIG_MENGDE_TERSKEL` kg/l=10, stk=20, g/ml=5000, total=5000 kr — begrunnet mot målte seed-maks 28/enhet), migrasjon `0033_terskel_bekreftelse.sql`, kassen, 409 i begge API-er | `node scripts/verify-WEB-T37.js && node scripts/verify-design.js` | PASS 2026-06-11T19:43Z (409 m/ server-avledede mangler; betalt ordre bærer {mengde, enhet, varenavn, bekreftet_tid} på ordre+ordrelinje; total-terskel eget bevis; under terskel: uendret flyt; §16-strukturen består) |
| WEB-T39 | mfl. § 11 (forbrukerens uttrykkelige samtykke til tilleggsbetaling; rett til tilbakeføring ved forhåndsvalgte løsninger) | `CheckoutSkjema.tsx` (`useState(false)`, `RundOppValg`), `Bestillingsoppsummering` (egen `data-avrunding-linje`), ordre-/retur-side, migrasjon `0034_avrunding_optin_default.sql` (RPC-default false), §-ankret depot-/tilbakeføringsregel i `packages/core/vipps/type.ts` | `node scripts/verify-WEB-T39.js && node scripts/verify-design.js` | PASS 2026-06-12T08:32Z (rå markup uten checked; uten opt-in: avrunding 0.00 og betalt == varesum 110.37; med: 0.63 kun i `avrunding_til_stiftelse`; take_rate/spread identiske 6.04/10.00 i begge flyter — re-regnet uavhengig; e-postlinje speiler valget) |

DB-evidens er inline i hvert verify-scripts output (rå Postgres-rader printes per krav —
re-generer ved å kjøre kommandoen i tabellen; scriptene skaper og rydder egne testdata).
Regresjonssuiter holdt grønne gjennom løpet: verify-WEB-T05/T06/T11/T12/T13/T15/T16/T20/T22/T26/T27/T30/T36–T43 (kjørt der delte flater ble rørt).

Audit-logg-utdrag (delt `~/Projects/Repertoaret/audit/sjef-build.jsonl`, Sjef-kjørte porter):

```
{"ts":"2026-06-10T16:38:31Z","task_id":"WEB-T34","status":"PASS"}
{"ts":"2026-06-11T09:15:17Z","task_id":"WEB-T41","status":"PASS"}
{"ts":"2026-06-11T09:54:42Z","task_id":"WEB-T42","status":"PASS"}
{"ts":"2026-06-11T10:41:26Z","task_id":"WEB-T43","status":"PASS"}
{"ts":"2026-06-11T11:20:22Z","task_id":"WEB-T44","status":"PASS"}
{"ts":"2026-06-11T12:21:33Z","task_id":"WEB-T40","status":"PASS"}
{"ts":"2026-06-11T14:21:11Z","task_id":"WEB-T35","status":"PASS"}
{"ts":"2026-06-11T15:31:26Z","task_id":"WEB-T38","status":"PASS"}
{"ts":"2026-06-11T16:27:54Z","task_id":"WEB-T36","status":"PASS"}
{"ts":"2026-06-11T19:43:02Z","task_id":"WEB-T37","status":"PASS"}
{"ts":"2026-06-12T08:32:10Z","task_id":"WEB-T39","status":"PASS"}
```

## Kildelogg — rettslige påstander (alle lest i kilde, ikke gjengitt fra hukommelse)

| Kilde | Identitet/hash | Lesedato | Brukt i |
|---|---|---|---|
| Angrerettloven LOV-2014-06-20-27 (§ 8, § 9 a, § 16, § 18, §§ 20–22, § 25) | mnemnon-speil av lovdata.no/pro, canonical `sha256:0259b0ae82438014826a9795bbba907286652f7f31fb0ead090c1f51f92bf245` (speilet 2026-05-17) | 2026-06-11 (×5 agenter) | T41, T42, T43, T35, T36 |
| Forbrukerkjøpsloven LOV-2002-06-21-34 (§ 15 (2), § 16) | speil `NL_lov_2002-06-21-34/canonical.md`, `sha256:bfe902da7c2978587ba104a521c95602acbe33f5f74fa2605d3bed2628621ace` | 2026-06-11 | T38 |
| Ehandelsloven LOV-2003-05-23-35 (§ 11 (1) d, (3)) | mnemnon-speil, canonical `sha256:c0ed35f3…894e5` | 2026-06-11 | T37 |
| Markedsføringsloven LOV-2009-01-09-2 (§ 11) | speil `NL_lov_2009-01-09-2`, `sha256:e17e25c5bbb7236bb23a9b29d8ae9a7449d2cc2bc00bb1ea000bd2af6e683553` | 2026-06-12 | T39 |
| Ekomloven LOV-2024-12-13-76 (§ 3-15) | speil `NL_lov_2024-12-13-76/canonical.md` l. 671–681 (hash i `juridisk/KILDELOGG.md`) + kryssjekk lovdata.no/nav/lov/2024-12-13-76/kap3 | 2026-06-11 | T44 |
| Matinformasjonsforskriften FOR-2014-11-28-1497 (forordning 1169/2011 art. 9/14/21/44 + vedlegg II) | mnemnon-speil, canonical `sha256:fa4ef66d…b2e4eeb8` | 2026-06-11 | T40 |
| Datatilsynet cookie-veileder (03.04.2025) + «Nye cookie-regler fra 1. januar» | URL-er + sammendrag i `juridisk/KILDELOGG.md` (WebFetch, to gjennomlesinger) | 2026-06-11 | T44 |
| Mattilsynet: krav til merking ved netthandel (allergener før kjøp) | WebFetch mattilsynet.no, sitert i T40-koden | 2026-06-11 | T40 |
| Vipps MobilePay ePayment-API (adapter-grensesnitt) | developer.vippsmobilepay.com (5 sider WebFetch, feltnavn sitert i `packages/core/vipps/type.ts`) | 2026-06-10 | T12-basen for T39 |
| Skatteetaten SAF-T 1.30 XSD + standardkoder; Peppol BIS 3.0 | XSD lastet og xmllint-validert; kodelister fra github.com/Skatteetaten/saf-t; docs.peppol.eu | 2026-06-11 | T24 (Z-sporet) |

Detaljert kildelogg med fulle URL-er: `juridisk/KILDELOGG.md` (append-stil, WEB-T44-tillegg m.fl.).

## MOCK/SIMULERT (bevisst, bak byttbar adapter)

- Vipps-betaling: simulert adapter (`packages/core/vipps/simulertAdapter.ts`) — grensesnitt forankret i dokumentert ePayment-API; ekte impl. avventer selskapsregistrering. UI-flagget «Vipps simulert til selskapsregistrering».
- E-postutsendelse: `SimulertEpostAdapter` persisterer komplett melding i `epost_utboks` (selve meldingen er reell og §18-komplett; transport avventer EU/EØS-leverandørvalg, dokumentert byttepunkt `hentEpostAdapter()`).

## UVERIFISERT/ÅPENT (eskalert, ikke del av denne pakkens PASS-krav)

1. **Mobil-kanalen**: `apps/mobil/app/checkout/index.tsx:261` hardkoder `p_avrund_oppover: true` uten UI-valg — mfl. § 11-avvik i mobil; eies av mobil-sporet (fil med ukommitterte parallell-endringer). Mobil-onboarding samler heller ikke næringsdrivende-erklæringen (0028-kolonnen nullable; web håndhever).
2. **Visning vs. belastning** (pre-eksisterende T11↔0007-avvik, gjelder ikke jus-pakkens krav): §7-visningskontrakten priser linjer med mva-påslag, RPC-en belaster `sum(pris_grunnlag×mengde)` — eskalert til arkitekt/Z; T39-mekanismen leser DB-kolonnene og er upåvirket.
3. **Org.nr./forretningsadresse** i e-postbekreftelse og vilkår §1: «kunngjøres ved selskapsregistrering» — kjent lanseringsblokker (BESLUTNINGSLISTE), kan ikke fylles uten å fabrikkere.
4. `slik-fungerer-det` har stegtittel «Betal med Vipps» som drifter fra T36-knappeteksten — kosmetisk, B-sporets flate.
5. Migrasjonsnummer-kollisjon i delt tre (to 0029-filer) løst ved rename til 0032 — andre spor varslet via statuslogg.
