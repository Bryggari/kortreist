// agent.ts — deklarative agent-tilgangsnivåer + agent-vilkår §6.x (MOB-T04).
//
// KUN konstanter: nivåene N1/N2/N3 (spec/06 §M7b [LÅST]) og vilkårsordlyden
// fra spec/07 §P12, ordrett, merket [UTKAST — godkjent for bygg]. Dette er
// kilden autorisasjonskroken i Min side (MOB-T04) og /vilkar-agentseksjonen
// (WEB-T19) viser — til `/.well-known/agent.json` (WEB-T47) finnes.
//
// INGEN nøkkelutstedelse/-håndhevelse her: det eies av apps/json/WEB-T49.
// Endelig ordlyd (særlig punkt 6 / GDPR art. 22) bekreftes av jurist før
// lansering — ikke-blokkerende for bygg av flate og krok (spec/07 §P10.4).

export type AgentNivaaId = "N1" | "N2" | "N3";

export interface AgentNivaa {
	id: AgentNivaaId;
	navn: string;
	/** Ordlyd fra spec/07 §P12 punkt 2 (substans låst i spec/06 §M7b). */
	beskrivelse: string;
}

/** De tre tilgangsnivåene en bruker kan gi per agent (uavhengig grantbare). */
export const AGENT_NIVAER: readonly AgentNivaa[] = [
	{
		id: "N1",
		navn: "Informasjon",
		beskrivelse: "lese tilbud/varer",
	},
	{
		id: "N2",
		navn: "Kurv",
		beskrivelse: "legge varer i kurv, ikke fullføre kjøp",
	},
	{
		id: "N3",
		navn: "Handel",
		beskrivelse:
			"fullføre kjøp, begrenset av et beløpstak du selv setter per fullmakt",
	},
] as const;

/**
 * Status-merking for vilkårsteksten. SKAL vises sammen med teksten til en
 * jurist har gjennomgått ordlyden (prosjektnorm: ingen påstand om at en
 * jurist alt står bak).
 */
export const AGENT_VILKAR_STATUS = "[UTKAST — godkjent for bygg]";

export const AGENT_VILKAR_TITTEL = "§6.x Automatiserte agenter (handleagenter)";

export interface AgentVilkarPunkt {
	nr: number;
	overskrift: string;
	tekst: string;
}

/** Agent-vilkår §6.x — ordrett fra spec/07 §P12. */
export const AGENT_VILKAR_PUNKTER: readonly AgentVilkarPunkt[] = [
	{
		nr: 1,
		overskrift: "Definisjon.",
		tekst:
			"En agent er en automatisert tjeneste (f.eks. en KI-handleagent) som du eksplisitt autoriserer til å handle på dine vegne på Kortreist. Du kan kun autorisere en agent fra din egen, menneskelig opprettede konto; en agent kan aldri opprette konto eller autorisere seg selv.",
	},
	{
		nr: 2,
		overskrift: "Tilgangsnivåer.",
		tekst:
			"Du gir tilgang per agent, på ett av tre nivåer: N1 – Informasjon (lese tilbud/varer), N2 – Kurv (legge varer i kurv, ikke fullføre kjøp), N3 – Handel (fullføre kjøp, begrenset av et beløpstak du selv setter per fullmakt). Tilgangen er tidsbegrenset og kan når som helst tilbakekalles av deg i kontoinnstillingene.",
	},
	{
		nr: 3,
		overskrift: "Du hefter for din agent.",
		tekst:
			"Handlinger en agent utfører innenfor tilgangen du har gitt, anses som utført av deg, og du hefter for dem som for egne handlinger — herunder kjøp, mengder og betalingsforpliktelse. Du er ansvarlig for å velge en agent du har tillit til og for å sette beløpstak og tilbakekalle tilgang ved behov.",
	},
	{
		nr: 4,
		overskrift: "Sikkerhet og kontroll.",
		tekst:
			"Hver autorisasjon utstedes som en avgrenset nøkkel knyttet til din konto, med full logg over agentens handlinger tilgjengelig for deg. Kortreist kan suspendere eller tilbakekalle en agents tilgang ved mistanke om misbruk, sikkerhetsrisiko eller brudd på disse vilkårene.",
	},
	{
		nr: 5,
		overskrift: "Gjeldende kjøpsregler.",
		tekst:
			"Alle ordinære kjøpsvilkår gjelder uavkortet for agent-kjøp — herunder bekreftelse av betalingsplikt, bekreftelse av uvanlige mengder, aksept av kvalitetsklasse 2, og angrerett der den gjelder (ferskvare unntatt, jf. §[angrerett]). En agent kan ikke omgå disse; de håndheves på server uavhengig av kanal.",
	},
	{
		nr: 6,
		overskrift: "Personvern.",
		tekst:
			"Behandling av personopplysninger ved delegert agent-tilgang følger personvernerklæringen; samtykke- og fullmaktsgrunnlag dokumenteres ved autorisasjon. [jurist-review: kobling til GDPR art. 22 (automatiserte avgjørelser) bekreftes før lansering.]",
	},
] as const;
