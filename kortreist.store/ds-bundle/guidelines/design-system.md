# Kortreist — design-system v2 (premium kommersiell, evidensbasert)

Grunnlag: `Kortreist_Design_kanon.md`. Tokens: `theme.ts` (eneste kilde). Håndheves av `scripts/verify-design.js` v2 (lint-gate på hver UI-task). Erstatter v1 (epilepsi-styrt).

## 1. Prinsipper (vinner-kanon)
- **Glatt premium, «simple is difficult»:** minimal overflate, tung infrastruktur skjult. Deference (innhold/produsentbilde fyller), progressiv avsløring (maks 2 nivå), opinionated defaults.
- **Opplevd ytelse er premium:** respons < 400ms (Doherty); optimistisk UI; bevegelse som feedback (token-styrt).
- **Tillit i kjøpsøyeblikket = konkurransefortrinn (slå TGTG):** ekte produsentbilde + per-vare-proveny + verifiserte anmeldelser (≥5 vist; 4,0–4,7 optimalt; vis verifisert-kjøper-merke).
- **Lav-friksjons checkout:** 7–8 felt, inline-validering, enkolonne, ingen tvungen konto før kjøp, totalpris tidlig.

## 2. Tokens (fra `theme.ts`)
Farge (off-white/grønn/terrakotta + dybde), elevasjon (none/sm/md), type (serif overskrift/historie + sans UI; skala display→micro, vekt 400/500/600), spacing 8pt (4–48), radius sm8/md12/lg16, touchTargetMin 44, motion (varigheter enter225/exit195/standard300/tak400 + easing-kurver + **reducedMotionScalar**).

## 3. Primitiv-komponenter (alle skjermer komponeres av disse)
| Komponent | Regel |
|---|---|
| `Knapp` | primary = grønn fyll + onPrimary, minHeight 44, radius md; pressed-state. Bevegelse via tokens + reduced-motion. |
| `Kort` | surface + elevation.sm, radius lg, padding 16. |
| `Merkelapp` | klasse 2 / rabatt (success) / verifisert-kjøper / advarsel (warning). |
| `Vurdering` | viser snitt + antall; ≥5 anmeldelser; ikke skjul <5,0; verifisert-merke. |
| `ProvenyHistorie` | serif, produsentbilde + per-vare-historie (kjøps-tillit). |
| `ListRad` / `SkjermSkall` / `Bunnfane` | ListRad ≥44px; Bunnfane synlig (ingen skjult hamburger uten etikett + eksponerte toppdestinasjoner). |
| `Skjelett/Spinner` | last-tilstand; **skeleton ikke antatt bedre — A/B-test** (kanon §3). |

## 4. Bevegelse (token-styrt)
Varigheter/easing fra `theme.motion`. ALL bevegelse multipliseres med `reducedMotionScalar` (0 ved `prefers-reduced-motion`). Bruk: feedback/overganger/optimistisk-UI-respons. Forbudt: blinkende nedtelling, tapsaversjon-animasjon (mørkt mønster + lovrisiko).

## 5. Layout per skjerm (MVP)
- **Bonde — parti signert:** Kort (vare) → «laget automatisk» + ListRad-kvittering → primær «Nytt parti».
- **B2C — produkt:** stort produsentbilde → produsent + sted → serif-tittel → Merkelapp → ProvenyHistorie → Vurdering (≥5) → pris (totalpris tidlig) → primær «Legg i kurv» → Bunnfane.
- **Checkout:** 7–8 felt, inline-validering, ingen tvungen konto, totalpris uten skjulte kostnader, optimistisk respons.
- **Sporing (QR-mål):** tidslinje (servertid) → «kjølekjede ubrutt» → proveny + impact (svinn/CO2).
- **Sjåfør:** høy kontrast, store bekreft (≥56px), offline-merke.

## 6. Håndheving (lint v2)
HARD-FEIL: hardkodet farge utenfor `theme.ts`, font < 12, blinking > 3/sek (WCAG 2.3.1), bevegelse uten reduced-motion-håndtering. ADVARSEL: touch-target < 24px, infinite scroll i commerce-flyt. Lagt på `verify_command` for hver UI-task.

## 7. Tilgjengelighets-gulv (lov + marked)
WCAG 2.1 AA (EU EAA, Norge=EØS), WCAG 2.3.1 (ingen blink >3/sek), `prefers-reduced-motion`, target ≥24px. Beholdes selv om GUI er glatt/kommersiell — utvider marked, kreves i App Store/EØS.

## 8. Visuell troskap
Tokens + lint garanterer systemet, ikke piksel. M2-akseptkriterium: visuell review (vision-modell/menneske) av bonde-, B2C- og sporings-skjerm mot referanse-mockup — glatt, premium, proveny-forward, optimistisk respons.
