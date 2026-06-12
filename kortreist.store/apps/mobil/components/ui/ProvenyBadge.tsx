// ProvenyBadge — andelen av kjøpet som går til bonden (MOB-T05: native
// paritet med web ProvenyBadge). Kjerne mot disintermediering (§1/§19):
// proveny følger ALLTID varen inn i hver flate. Tekst identisk med web:
// «N % til bonden»; prosenten avledes av parti.proveny_andel på samme måte
// (round(andel × 100)) — presentasjonsavrunding, samme sted som web gjør det.
// Web bruker inline-SVG-stjerne; native bruker tegnet ★ i samme pill —
// kanal-spesifikk presentasjon (§18.2), ingen react-native-svg-avhengighet.

import { Merkelapp } from "./Merkelapp";

export function ProvenyBadge({ andel }: { andel: number }) {
	const prosent = Math.round(andel * 100);
	return <Merkelapp tekst={`★ ${prosent} % til bonden`} variant="proveny" />;
}
