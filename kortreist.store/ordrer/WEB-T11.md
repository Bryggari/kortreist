# WEB-T11 — Checkout (/checkout): 7-8 felt, totalpris m/ mva, per-linje selger-av-rekord
INPUT: §7 (inntektsmekanikk per linje, ordreutkast-kontrakt), §8.1 (checkout); funksjonsspec §4.4-§4.5.
OUTPUT: enkolonne checkout, 7-8 felt, inline-validering, gjest-flyt default (Vipps Login tilbys ikke påtvinges); totalpris (vare+levering+15% mva) FØR betaling; hentevalg (slot+kart) eller levering; ordreutkast-respons eksponerer per ordrelinje selger_av_rekord + mva_sats (15% vare / 25% tjeneste) + linjebeløp.
OPPRETT/ENDRE: apps/web/app/checkout/page.tsx, apps/web/lib/ordre.ts (beginOrder-utkast), scripts/verify-WEB-T11.js.
SCOPE-LÅS: KUN checkout-skjema + ordreutkast. IKKE Vipps-redirect (T12). Maks 8 felt.
EVIDENSKRAV: E3 (MVA/selger-av-rekord).
SELV-VERIFISERING: verify-WEB-T11.js: skjema har ≤8 felt; totalpris inkl. levering+15% mva vist før betal-steg; ordreutkast-JSON har per linje {selger_av_rekord, mva_sats, linjebeløp} med vare=0.15/tjeneste=0.25. Exit 0 kun hvis felt-tak + totalpris + per-linje-kontrakt oppfylt.
ARGUS-MÅL: "Checkout har ≤8 felt, viser totalpris inkl. mva før betaling, og ordreutkast eksponerer per-linje selger_av_rekord+mva_sats (15/25)"
