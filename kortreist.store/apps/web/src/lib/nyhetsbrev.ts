// nyhetsbrev.ts — WEB-T23: delt samtykketekst for nyhetsbrev-påmelding.
// ÉN kilde: nøyaktig denne teksten rendres ved checkboxen i NyhetsbrevSkjema
// OG logges ordrett i DB (nyhetsbrev_pamelding.samtykke_tekst) av API-ruten —
// GDPR art. 7 nr. 1 krever at vi kan dokumentere hva det ble samtykket til.

export const SAMTYKKE_TEKST =
	"Jeg samtykker til å motta nyhetsbrev fra Kortreist på e-post. " +
	"Påmeldingen bekreftes i to trinn, og jeg kan melde meg av når som helst.";
