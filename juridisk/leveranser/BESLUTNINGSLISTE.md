# BESLUTNINGSLISTE — valg prosjekteier må ta

Alt prosjekteier må beslutte eller bygge før/ved lansering, samlet ett sted (arbeidsordren §10).
Format per punkt: forslag → alternativ → konsekvens.

## Beslutninger i tekstene

> **STATUS: #1–9 LÅST 2026-06-10** (godkjent av prosjekteier) og innarbeidet i personvern.md / vilkar.md / tilgjengelighetserklaering.md. Valgt = «Forslag»-kolonnen for alle ni. `[BESLUTNING]`-merkene i tekstene er fjernet. Sync til `kortreist.store/apps/web/.../page.tsx` skjer ved neste commit av det treet.

| # | Punkt | Forslag | Alternativ | Konsekvens |
|---|---|---|---|---|
| 1 | **Personvernombud** | Nei — ingen av art. 37-vilkårene treffer (liten privat aktør, ingen storskala monitorering/art. 9). Skriv den interne vurderingen ned (én side) | Frivillig ombud | Frivillig ombud gir troverdighet, men da gjelder alle ombuds-pliktene fullt ut |
| 2 | **Lagringstid konto** | Slett etter 3 år uten aktivitet (varsel først) | 1 år / 5 år | Kortere = mer personvernvennlig; lengre = bedre gjenkjøpsopplevelse. Datatilsynets linje: formålsbasert, mest personvernvennlige som standard |
| 3 | **Anmeldelser ved kontosletting** | Anonymiser (behold tekst/rating uten bruker-ID) | Slett helt | Anonymisering bevarer produktinformasjon for andre kunder; full sletting er enklest å forsvare |
| 4 | **Aldersgrense** | 18 år for konto og kjøp | 16 år | 18 er enklest (full avtalekompetanse). Lavere grense krever vurdering av mindreåriges disposisjonsrett og ev. foreldresamtykke |
| 5 | **Cookie-/samtykkeløsning** | Ingen banner nå — koden setter ingen cookies, kun strengt nødvendig localStorage (Datatilsynet: da «verken trenger eller bør» man ha banner) | Banner likevel | Banner uten samtykkepliktige kapsler er aktivt frarådet av Datatilsynet. NB: beslutningen må revurderes hvis nedslagsfelt-cookie eller analytics innføres — se #10 |
| 6 | **Verneting/lovvalg** | Norsk rett; ingen vernetingsklausul utover lovens ordning (forbruker kan alltid saksøke ved eget hjemting) | — | Avvikende klausul ville vært ugyldig mot forbruker (fkjl. § 3) |
| 7 | **Ikke-hentet ferskvare** | Regnes som levert ved hentevinduets slutt; ingen refusjon; produsenten kan donere varen | Delvis refusjon | Forslaget er leverandørbeskyttende og lovlig når det er klart opplyst (vilkår §11); donasjon bør avklares med stiftelsen |
| 8 | **Voucher: Vei A eller B** | Vei A — menneske-i-løkken (unngår art. 22 helt) | Vei B — helautomatisk m/ samtykke + garantier | Se B1-notatet §2. Vei A er billigst og tryggest |
| 9 | **uu-kontaktkanal** | uu@kortreist.store | Skjema på siden | Skjema er mer tilgjengelig, men krever bygging |

## Må bygges/endres før lansering (lovkrav avdekket i gjennomgangen)

| # | Hva | Hjemmel/grunn |
|---|---|---|
| 10 | **Nedslagsfelt-lagring**: jurist-ordren §3 sier cookie, koden bruker i dag ingen. Ved innføring: vurder samtykke (funksjonell preferanse-kapsel er IKKE autoritativt avklart som «strengt nødvendig» — Nkom-ansvar) | Ekomloven § 3-15; Datatilsynet-veileder 03.04.2025 |
| 11 | **E-post-ordrebekreftelse må bygges** — i dag finnes ingen e-postutsendelse i koden, men bekreftelse på varig medium er lovkrav (lenke til nettside er ikke nok) | Angrl. § 18; FAKTA.md avvik 3 |
| 12 | **Per-vare angrerett-merking** («Ingen angrerett — ferskvare») i produktside + kasse, og felt/avledning i datamodellen for unntatt/ikke unntatt | Angrl. § 8 (1) k, § 22 b; N1 |
| 13 | **Kasseknapp merket med betalingsplikt** + nøkkelopplysninger fremhevet rett før bestilling (uten scroll) | Angrl. § 16 — ellers er forbrukeren ikke bundet |
| 14 | **«Slik rangerer vi varer»-side**, lenket direkte fra tilbudslistene | Angrl. § 9a (1) a |
| 15 | **Produsent-egenerklæring «næringsdrivende»** i onboarding | Angrl. § 9a (1) b |
| 16 | **Terskel-bekreftelse for uvanlige mengder**, logget («du bestiller 50 kg — bekreft») | N3; ehandelsloven § 11 d; bevissikring |
| 17 | **Klasse 2-aksept i kjøpsflyt**: avviket vises per vare og aksepteres uttrykkelig (generelle vilkår er ikke nok) | Fkjl. § 15 (2); N2 |
| 18 | **Øreavrunding**: aktivt opt-in, aldri forhåndsvalgt, egen linje på kvittering | Mfl. § 11 (4) |
| 19 | **Allergener synlige før bestilling** for alle varer, også ikke-ferdigpakkede | Matinformasjonsforskriften via Mattilsynet-veileder |
| 20 | **RLS-justeringer**: (a) produsent-rad er i dag fullt lesbar for alle innloggede (telefon/e-post/matrikkel — persondata for ENK): innfør katalog-view; (b) `husholdning_ref` i voucher/ordre-data eksponerer støttemottak: lukk før voucher bygges; (c) sporingspost er append-only uten delete — håndter sletterett (art. 17) for aktør-ID | DATAKART.md funn 3, 1, 4 |
| 21 | **Hosting velges og pinnes til EU-region** + databehandleravtale (Vercel: DPA selvutførende på Pro/Enterprise, men default-region er USA — sett fra1/cdg1; Supabase-region bekreftes Paris/Frankfurt) | GDPR art. 28, 44 flg.; DPA-fakta i KILDELOGG |
| 22 | **Supabase DPA signeres** via dashboard (PandaDoc-flyt) når selskapet er registrert | GDPR art. 28 |
| 23 | **Dagens publiserte tekster har faktafeil** som rettes av denne leveransen: /personvern påstår cookies som ikke settes, og e-postkvittering som ikke sendes | FAKTA.md avviksseksjon |

> **STATUS #10: HÅNDTERT 2026-06-11 (WEB-T44).** Nedslagsfelt-cookien `kr_region` er innført og klassifisert: funksjonell preferansekapsel, **ikke** entydig «strengt nødvendig» (ekomloven § 3-15 andre ledd b — Datatilsynets nyhetssak 20.12.2024/17.01.2025: unntaket «gjelder bare der bruk av informasjonskapselen er en forutsetning for å kunne levere tjenesten»; katalogen fungerer uten valgt sted) → behandles som **samtykkepliktig** etter § 3-15 første ledd. Samtykket innhentes i selve /velg-sted-skjemaet: informasjon om hva som lagres, formål, hvem som leser, levetid og trekking står før submit-knappen; den aktive innsendingen er samtykkehandlingen; «Fjern stedsvalg»-knapp trekker samtykket like lett (sletter kapselen); ingenting forhåndsavkrysset; browsing aldri betinget. Revurderingspunktet i #5 er dermed håndtert uten banner: fortsatt ingen site-wide samtykkebanner, for ingen andre samtykkepliktige kapsler finnes (innloggingskapsler settes kun ved aktiv innlogging og er strengt nødvendige, § 3-15 andre ledd; kurv er localStorage). Personvern §7 oppdatert i leveransefil + web-side; full klassifisering med kildeanker i `kortreist.store/apps/web/src/lib/region-cookie.ts`; runtime-bevis i `kortreist.store/scripts/verify-WEB-T44.js`. Revurderes på nytt kun hvis analytics eller andre kapsler innføres.

## Avvik fra ønsket policy (stoppregel S4)

- **Lagringsstabile varer kan ikke gjøres ikke-refunderbare i B2C.** Angrerettloven § 22 b dekker bare varer som forringes/raskt går ut på dato. Honning, mel, hermetikk o.l. har 14 dagers angrerett uansett hva vilkårene sier (fkjl. § 3 / angrl. § 3: ufravikelig). Vilkårene §5 er skrevet i tråd med dette.
- **«Kjøper hefter for egen agent» står**, men med to lovfestede modifikasjoner: klausulen kan ikke fange åpenbare systemfeil/feilprising, og bindingen forutsetter at kasseflyten oppfyller angrl. § 16 (punkt 13 over). Med terskel-bekreftelsen (punkt 16) er posisjonen sterk.

## Identifikatorer som venter på selskapsregistrering

org.nr., selskapsform, forretningsadresse, foretaksregister, MVA-status, stiftelsens navn, Vipps-avtale — alle steder merket `[utfylles ved registrering]` i tekstene.
