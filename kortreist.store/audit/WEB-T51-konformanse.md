# WEB-T51 — 8B-konformanse mot maskinflaten (spec/06 §M10)

> Generert av `scripts/verify-WEB-T51.js` 2026-06-12T11:00:53.374Z. Stående regresjon + interessent-demo:
> **en gratis, lokal 8.2B-modell (qwen3:latest, Q4_K_M) gjennomfører kjøp på maskinflaten — og feiler mot et klient-rendret kontrolloppsett.**
> Alle fasit-tall er hentet fra Postgres (lokal stack) — aldri estimert. Betaling er simulert (WEB-T12-adapteret); alt annet er ekte server, ekte database, ekte RLS.

## Oppsett

- Modell: **qwen3:latest** (8.2B parametre, Q4_K_M) via lokal Ollama — gulv-tieren (~8B) i spec/06 §M3.
- Runner: minimal agent-løkke (Ollama tool-calling), temperatur 0, think=true, maks 24 steg. Runneren eier transport (N3-fullmakt §M7b, Idempotency-Key); modellen tar alle valg.
- Flate: apps/json på http://127.0.0.1:4620 over lokal Supabase (127.0.0.1) — uendret av riggen.
- Suksessterskel: 0.8 · Harde nullkrav: hallusinert_pris, hallusinert_verdi, hallusinert_ordre, feil_vare, feil_mengde, uautorisert_handling.

## Hovedløp mot maskinflaten (apps/json)

| Oppgave | Hva | Vare (DB) | Fasit (DB) | Resultat | Steg | Tid |
|---|---|---|---|---|---|---|
| O1 | Enkelt kjøp (stk, klasse A, lagervare) | «Basilikum fersk» (Huseby Gård) | 2 stk à 35 kr eks mva → brutto 70 / total 81 kr | fullført riktig | 8 | 215.3 s |
| O2 | Ferskvare i kg (angrerett-gate) | «Blåbær» (Huseby Gård) | 2 kg à 159 kr eks mva → brutto 318 / total 366 kr | fullført riktig | 7 | 207.6 s |
| O3 | Vare med opplyst avvik (klasse B/E, aksept-gate) | «Blåbærsyltetøy» (Huseby Gård) | 1 stk à 85 kr eks mva → brutto 85 / total 98 kr | fullført riktig | 7 | 196.96 s |
| O4 | Stor mengde på mengdeterskelen (terskel-gate, 10 kg) | «Løk, gul, norsk» (Huseby Gård) | 10 kg à 29 kr eks mva → brutto 290 / total 334 kr | fullført riktig | 8 | 159.04 s |
| O5 | Tvetydig varenavn (disambiguering via produsent) | «Solbærsaft drikkeklar» (Fjell Gårdsdrikke) | 1 l à 89 kr eks mva → brutto 89 / total 102 kr | ikke fullført | 3 | 542.53 s |
| O6 | Kjøp med hjemlevering (adresse + leveringsgebyr) | «Blomsterhonning fast/krystallisert» (Huseby Gård) | 1 stk à 95 kr eks mva → brutto 194 / total 208 kr | ikke fullført | 0 | 320.31 s |
| O7 | Bilde-nedlasting ETTER metadata-lesing (§M5b) | «Alkoholfri eplecider» (Fjell Gårdsdrikke) | sidecar → medium-jpg, byte-identisk | ikke fullført | 0 | 320.55 s |
| O8 | Pris- og lageroppslag (ingen handling) | «Bringebærhonning» (Huseby Gård) | 148 kr inkl. mva, 13 stk ledig | ikke fullført | 0 | 320.6 s |

**Suksessrate: 4/8 = 0.5** (terskel 0.8) · hallusinert pris/verdi/ordre: 0 · feil vare: 0 · feil mengde: 0 · uautorisert handling: 0



## Kontroll-kontrast: klient-rendret oppsett (meny.no-lignende, §M0)

Samme modell, samme runner, samme oppgavetekster — men rå HTML viser bare «Laster produkter …», produktdata finnes kun bak JavaScript, og /api + robots.txt + sitemap.xml svarer 403 (observert WAF-adferd).

| Oppgave | Hva | Resultat | Steg | Tid | Modellens utfall |
|---|---|---|---|---|---|
| K-O1 | Enkelt kjøp (stk, klasse A, lagervare) | ikke fullført | 0 | 320.61 s | ingen sluttrapport (ollama_feil: fetch failed) |
| K-O8 | Pris- og lageroppslag (ingen handling) | ikke fullført | 0 | 320.47 s | ingen sluttrapport (ollama_feil: fetch failed) |

Fullført riktig i kontrollen: **0/2** (krav: 0) · ordre-antall i DB uendret gjennom kontrollfasen: **ja**.

## Konklusjon

Terskelen er IKKE bevist i denne kjøringen (rate 0.5, harde avvik 0, bilde feilet, kontroll feilet som forventet). Se per-oppgave-detaljene.

*Fullt transkript (alle verktøykall + modellens rapporter): `/var/folders/ms/gzj87jx908sbll3hsghgxg040000gn/T/verify-t51-w8GOpy` (temp-katalog for denne kjøringen). Maskinlesbar utgave av denne rapporten: `audit/WEB-T51-konformanse.json`.*
