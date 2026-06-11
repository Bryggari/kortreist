// regnskapseksport.ts (web-kanal) — WEB-T24/MOB-T01: eksportgrunnlaget er
// promotert til core-rot (@kortreist/core/regnskapseksport-grunnlag,
// spec/07 §P1b/§P6: kjerne-i-rot) — klienten kommer inn som parameter.
// Mapping/filgenerering bor som før i @kortreist/core/regnskapseksport.
// Kun re-eksport her, slik at web-importflaten forblir stabil.
export * from "@kortreist/core/regnskapseksport-grunnlag";
