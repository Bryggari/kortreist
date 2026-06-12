// kurvBeregning — WEB-T11/MOB-T01: ordreutkast-kontrakten (§7) er promotert
// til core-rot (@kortreist/core/ordre, spec/07 §P1b/§P6: kjerne-i-rot), der
// utkastFraCheckoutLinjer bygger på core byggOrdreUtkast — én prisformel for
// web, mobil og agent (R-W4: aldri to prisformler). Kun re-eksport her, slik
// at web-importflaten `@/kurv/kurvBeregning` forblir stabil.
export {
	type CheckoutLinje,
	type Hentested,
	hentestederFra,
	type TerskelKrav,
	type TerskelLinjeKrav,
	terskelKravFor,
	tilCheckoutLinjer,
	utkastFraCheckoutLinjer,
	validerKjøpsgater,
} from "@kortreist/core/ordre";
