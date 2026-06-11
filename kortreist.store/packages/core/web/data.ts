// data.ts — mock-data som speiler Supabase-skjemaet (0001_kjerne.sql).
// Erstattes av @supabase/ssr-spørringer når .env (URL/anon-key) er satt (byggespec §9).
// All struktur (felter, kategorier, selger_av_rekord, mva) matcher backend slik at
// bytte til ekte data ikke endrer UI-kontrakten.

import type {
	Anmeldelse,
	BeriketParti,
	Parti,
	Produkt,
	Produsent,
	Sporing,
} from "./domene";

export const produsenter: Produsent[] = [
	{
		id: "prod-stikle",
		navn: "Huseby Gård",
		slug: "huseby-gard",
		// WEB-T42: mock-fixturene har ingen lagret egenerklæring (0028) —
		// false er den ærlige verdien (visningen påstår aldri «næringsdrivende»).
		naeringsdrivende: false,
		orgnr: "912345678",
		kontaktperson: "Ingrid Aune",
		sted: "Tjølling",
		region: "Vestfold",
		lat: 59.066,
		lon: 10.116,
		matrikkel: "5038-235/1",
		reko_ring: "REKO Larvik",
		bilde_url: "",
		kort_historie:
			"Fjerde generasjon på morenejorda i Tjølling, Larvik. Egg fra frittgående høner og sesongens grønnsaker.",
		historie:
			"Huseby Gård i Tjølling har vært i familien Aune siden 1923. Den næringsrike morenejorda i Larvik gir grønnsaker med tett smak, og hønene går fritt mellom epletrærne. Ingrid tok over i 2018 og la om til regenerativt jordbruk — mindre pløying, mer liv i jorda. «Vi selger ikke billigst. Vi selger det vi selv spiser.»",
		mattilsynet_registrert: true,
		grunnlagt: "1923",
		verifikasjoner: [
			{
				ordning: "Mattilsynet",
				ekstern_id: "MT-5038-12",
				verifisert_dato: "2026-02-14",
				status: "verifisert",
			},
			{
				ordning: "Brønnøysund",
				ekstern_id: "912345678",
				verifisert_dato: "2026-01-09",
				status: "verifisert",
			},
			{
				ordning: "Debio",
				ekstern_id: "D-2291",
				verifisert_dato: "2025-11-30",
				status: "verifisert",
			},
		],
	},
	{
		id: "prod-fjordglo",
		navn: "Stavern Skalldyr",
		slug: "stavern-skalldyr",
		naeringsdrivende: false,
		orgnr: "913456789",
		kontaktperson: "Markus Røvik",
		sted: "Stavern",
		region: "Vestfold",
		lat: 59.001,
		lon: 10.035,
		matrikkel: "5056-12/4",
		reko_ring: "REKO Larvik",
		bilde_url: "",
		kort_historie:
			"Reker, krabbe, sjøkreps og hummer fra egne båter. Pakket på Dampskipskaia i Stavern, kjølt og levert samme dag.",
		historie:
			"Stavern Skalldyr leverer skalldyr fra egne båter rett til Dampskipskaia i Stavern. Når fangsten er i hus, kokes og kjøles den på kaia og er hos kunden samme dag. Sporings-ID følger hver kasse fra teine til kjøkken. (Reell kilde: stavernskalldyr.no.)",
		mattilsynet_registrert: true,
		grunnlagt: "1978",
		verifikasjoner: [
			{
				ordning: "Mattilsynet",
				ekstern_id: "MT-5056-07",
				verifisert_dato: "2026-03-01",
				status: "verifisert",
			},
			{
				ordning: "Brønnøysund",
				ekstern_id: "913456789",
				verifisert_dato: "2026-01-22",
				status: "verifisert",
			},
		],
	},
	{
		id: "prod-bekkely",
		navn: "Bekkely Birøkt",
		slug: "bekkely-birokt",
		naeringsdrivende: false,
		orgnr: "914567890",
		kontaktperson: "Solveig Hagen",
		sted: "Kvelde",
		region: "Vestfold",
		lat: 59.232,
		lon: 10.001,
		reko_ring: "REKO Larvik",
		bilde_url: "",
		kort_historie:
			"Honning fra kløver- og lindeenger i Kvelde, Larvik. Slynget kaldt, aldri varmebehandlet.",
		historie:
			"Solveig holder 40 bikuber spredt over engene i Kvelde, Larvik. Honningen slynges kaldt for å bevare enzymer og aroma, og hvert glass er sporbart til kubeområdet. Bekkely deltar i Norges Birøkterlags kvalitetsprogram.",
		mattilsynet_registrert: true,
		grunnlagt: "2009",
		verifikasjoner: [
			{
				ordning: "Mattilsynet",
				ekstern_id: "MT-3446-19",
				verifisert_dato: "2026-02-20",
				status: "verifisert",
			},
			{
				ordning: "Norges Birøkterlag",
				ekstern_id: "NB-1187",
				verifisert_dato: "2025-12-15",
				status: "verifisert",
			},
		],
	},
	{
		id: "prod-myrvang",
		navn: "Myrvang Andelsgård",
		slug: "myrvang-andelsgard",
		naeringsdrivende: false,
		orgnr: "915678901",
		kontaktperson: "Jonas Lie",
		sted: "Larvik",
		region: "Vestfold",
		lat: 59.054,
		lon: 10.029,
		reko_ring: "REKO Larvik",
		bilde_url: "",
		kort_historie:
			"Andelslandbruk i Larvik. Grønnsaker og bær i sesong, levert kortreist.",
		historie:
			"Myrvang drives som andelslandbruk: medlemmene deler både avling og risiko. Jonas dyrker over 30 grønnsaksslag og jordbær uten kjemiske sprøytemidler. Det som blir til overs etter andelene, legges ut her — kortreist og rimelig.",
		mattilsynet_registrert: true,
		grunnlagt: "2015",
		verifikasjoner: [
			{
				ordning: "Mattilsynet",
				ekstern_id: "MT-3021-44",
				verifisert_dato: "2026-01-30",
				status: "verifisert",
			},
			{
				ordning: "Debio",
				ekstern_id: "D-3390",
				verifisert_dato: "2025-10-11",
				status: "verifisert",
			},
		],
	},
	{
		id: "prod-saeter",
		navn: "Sæter Seterysteri",
		slug: "saeter-seterysteri",
		naeringsdrivende: false,
		orgnr: "916789012",
		kontaktperson: "Astrid Brekke",
		sted: "Hvarnes",
		region: "Vestfold",
		lat: 59.32,
		lon: 9.93,
		reko_ring: "REKO Larvik",
		bilde_url: "",
		kort_historie:
			"Setersmør og kvit geitost fra beite i Hvarnes, Larvik. Håndlaget i små partier.",
		historie:
			"På Sæter i Hvarnes holder Astrid 60 geiter hver sommer. Melka blir til kvit geitost og brunost etter oppskrifter fra oldemora. Alt foredles på setra — små partier, stor smak. Resterende partier fra ysteriet legges ut kortreist.",
		mattilsynet_registrert: true,
		grunnlagt: "1956",
		verifikasjoner: [
			{
				ordning: "Mattilsynet",
				ekstern_id: "MT-3435-88",
				verifisert_dato: "2026-02-02",
				status: "verifisert",
			},
			{
				ordning: "Brønnøysund",
				ekstern_id: "916789012",
				verifisert_dato: "2026-01-15",
				status: "verifisert",
			},
		],
	},
	{
		id: "prod-haugen",
		navn: "Haugen Sauegård",
		slug: "haugen-sauegard",
		naeringsdrivende: false,
		orgnr: "917890123",
		kontaktperson: "Per Haugen",
		sted: "Helgeroa",
		region: "Vestfold",
		lat: 58.99,
		lon: 9.86,
		reko_ring: "REKO Larvik",
		bilde_url: "",
		kort_historie:
			"Utegangarsau på Brunlanesheia ved Helgeroa. Lammekjøtt og pinnekjøtt, sporbart til beite.",
		historie:
			"Haugen-slekta har hatt sau på Brunlanesheia ved Helgeroa i generasjoner. Dyra går ute på frodig kystbeite hele sommeren, noe som gir mørt kjøtt med ren smak. Per slakter lokalt og selger direkte — du vet hvilket beite lammet ditt kommer fra.",
		mattilsynet_registrert: true,
		grunnlagt: "1901",
		verifikasjoner: [
			{
				ordning: "Mattilsynet",
				ekstern_id: "MT-4621-03",
				verifisert_dato: "2026-03-04",
				status: "verifisert",
			},
			{
				ordning: "KSL Matmerk",
				ekstern_id: "KSL-7741",
				verifisert_dato: "2025-12-01",
				status: "verifisert",
			},
		],
	},
];

export const produkter: Produkt[] = [
	{
		id: "pr-egg",
		produsent_id: "prod-stikle",
		navn: "Frittgående egg",
		kategori: "egg",
		enhet: "stk",
		beskrivelse: "Egg fra frittgående høner som går ute mellom epletrærne.",
		opphavshistorie:
			"Hønene på Huseby i Tjølling sparker i jorda hele dagen og legger egg med dyp oransje plomme. Plukket for hånd hver morgen.",
		produksjonsmetode: "Frittgående, utendørs",
		bilde_url: "/bilder/seed/egg.jpg",
		allergener: ["Egg"],
		opprinnelsesland: "Norge",
		vektklasse: "L (63–73 g)",
	},
	{
		id: "pr-potet",
		produsent_id: "prod-stikle",
		navn: "Mandelpotet",
		kategori: "gronnsaker",
		enhet: "kg",
		beskrivelse: "Ekte nordnorsk mandelpotet, smørgul og nøtteaktig.",
		opphavshistorie:
			"Dyrket på morenejord som gir potetene en tett, smøraktig konsistens. Håndsortert.",
		produksjonsmetode: "Regenerativt, usprøytet",
		bilde_url: "/bilder/seed/potet.jpg",
		allergener: [],
		opprinnelsesland: "Norge",
	},
	{
		id: "pr-gulrot",
		produsent_id: "prod-myrvang",
		navn: "Vintergulrot",
		kategori: "gronnsaker",
		enhet: "kg",
		beskrivelse:
			"Søt vintergulrot, lagret kjølig — kraftigere smak enn sommergulrot.",
		opphavshistorie:
			"Sådd sent og høstet etter første frost, som trekker sukkeret opp i rota.",
		produksjonsmetode: "Usprøytet, andelslandbruk",
		bilde_url: "/bilder/seed/gulrot.jpg",
		allergener: [],
		opprinnelsesland: "Norge",
	},
	{
		id: "pr-jordbaer",
		produsent_id: "prod-myrvang",
		navn: "Jordbær (Korona)",
		kategori: "frukt_baer",
		enhet: "kg",
		beskrivelse: "Fullmodne Korona-jordbær, plukket samme morgen.",
		opphavshistorie:
			"Soltørste bær fra friland i Larvik. Plukket ved full modning — derfor kort holdbarhet og full smak.",
		produksjonsmetode: "Friland, usprøytet",
		bilde_url: "/bilder/seed/jordbaer.jpg",
		allergener: [],
		opprinnelsesland: "Norge",
	},
	{
		id: "pr-torsk",
		produsent_id: "prod-fjordglo",
		navn: "Taskekrabbe, kokt",
		kategori: "fisk_sjomat",
		enhet: "kg",
		beskrivelse:
			"Hel kokt taskekrabbe fra Skagerrak. Teinefanget, kokt på kaia.",
		opphavshistorie:
			"Teinefanget i Skagerrak utenfor Stavern, kokt og kjølt på kaia innen timer.",
		produksjonsmetode: "Teinefangst",
		bilde_url: "/bilder/seed/krabbe.jpg",
		allergener: ["Skalldyr"],
		villfanget: true,
		fangstomrade: "Skagerrak (FAO 27, IIIa)",
		fangstdato: "2026-06-08",
	},
	{
		id: "pr-sei",
		produsent_id: "prod-fjordglo",
		navn: "Kokte reker",
		kategori: "fisk_sjomat",
		enhet: "kg",
		beskrivelse:
			"Nykokte reker fra Skagerrak. Selges i litermål, rett fra båt.",
		opphavshistorie:
			"Trålet og kokt om bord utenfor Stavern, kjølt på kaia samme dag.",
		produksjonsmetode: "Kokt om bord",
		bilde_url: "/bilder/seed/reker.jpg",
		allergener: ["Skalldyr"],
		villfanget: true,
		fangstomrade: "Skagerrak (FAO 27, IIIa)",
		fangstdato: "2026-06-07",
	},
	{
		id: "pr-honning",
		produsent_id: "prod-bekkely",
		navn: "Sommerhonning",
		kategori: "honning",
		enhet: "stk",
		beskrivelse:
			"Kaldslynget sommerhonning fra kløver- og lindeenger. 450 g glass.",
		opphavshistorie:
			"Slynget kaldt for å bevare enzymer. Aroma av kløver med et hint av lind.",
		produksjonsmetode: "Kaldslynget, ubehandlet",
		bilde_url: "/bilder/seed/honning.jpg",
		allergener: [],
		geografisk_opphav: "Larvik, Vestfold",
	},
	{
		id: "pr-geitost",
		produsent_id: "prod-saeter",
		navn: "Kvit geitost",
		kategori: "meieri_ost",
		enhet: "stk",
		beskrivelse: "Fersk kvit geitost fra setermelk. 300 g.",
		opphavshistorie:
			"Laget på setra i Hvarnes av melk fra geiter på kystbeite. Mild og frisk.",
		produksjonsmetode: "Håndlaget, seterystet",
		bilde_url: "/bilder/seed/geitost.jpg",
		allergener: ["Melk"],
		opprinnelsesland: "Norge",
	},
	{
		id: "pr-smor",
		produsent_id: "prod-saeter",
		navn: "Setersmør",
		kategori: "meieri_ost",
		enhet: "stk",
		beskrivelse: "Kinnet setersmør med dyp, gressrik smak. 250 g.",
		opphavshistorie:
			"Kinnet for hånd av fløte fra setermelk. Gult av karoten fra fjellgress.",
		produksjonsmetode: "Håndkinnet",
		bilde_url: "/bilder/seed/smor.jpg",
		allergener: ["Melk"],
		opprinnelsesland: "Norge",
	},
	{
		id: "pr-lam",
		produsent_id: "prod-haugen",
		navn: "Lammelår",
		kategori: "kjott",
		enhet: "kg",
		beskrivelse: "Helt lammelår fra utegangarsau på Brunlanesheia.",
		opphavshistorie:
			"Fra lam som har gått fritt på fjellbeite hele sommeren. Mørt og rent i smaken.",
		produksjonsmetode: "Utegangar, fjellbeite",
		bilde_url: "/bilder/seed/lam.jpg",
		allergener: [],
		opprinnelsesland: "Norge",
	},
];

// Partier — kjerneentitet. sporings_id er unik og driver QR + /sporing.
export const partier: Parti[] = [
	{
		id: "pa-egg-1",
		produkt_id: "pr-egg",
		kvalitetsklasse: "1_kurant",
		mengde_tilgjengelig: 240,
		mengde_reservert: 30,
		selger_av_rekord: "produsent",
		hoste_pakkedato: "2026-06-09T06:30:00+02:00",
		holdbarhet: "2026-06-30",
		pris_grunnlag: 4.5,
		sporings_id: "KR-EGG-2406-A1",
		hentested: "REKO Larvik — Tjøllingvollen",
		hentested_lat: 59.066,
		hentested_lon: 10.116,
		status: "pakket",
		proveny_andel: 0.86,
	},
	{
		id: "pa-potet-1",
		produkt_id: "pr-potet",
		kvalitetsklasse: "1_kurant",
		mengde_tilgjengelig: 120,
		mengde_reservert: 12,
		selger_av_rekord: "produsent",
		hoste_pakkedato: "2026-06-07T09:00:00+02:00",
		holdbarhet: "2026-08-15",
		pris_grunnlag: 39,
		sporings_id: "KR-POT-2406-B2",
		hentested: "REKO Larvik — Tjøllingvollen",
		hentested_lat: 59.066,
		hentested_lon: 10.116,
		status: "pakket",
		proveny_andel: 0.83,
	},
	{
		id: "pa-potet-2",
		produkt_id: "pr-potet",
		kvalitetsklasse: "2_ukurant",
		mengde_tilgjengelig: 60,
		mengde_reservert: 5,
		selger_av_rekord: "kortreist",
		hoste_pakkedato: "2026-06-05T09:00:00+02:00",
		holdbarhet: "2026-07-20",
		pris_grunnlag: 22,
		ordinaer_pris: 39,
		sporings_id: "KR-POT-2406-B3",
		hentested: "REKO Larvik — Tjøllingvollen",
		hentested_lat: 59.066,
		hentested_lon: 10.116,
		status: "pakket",
		proveny_andel: 0.7,
	},
	{
		id: "pa-gulrot-1",
		produkt_id: "pr-gulrot",
		kvalitetsklasse: "2_ukurant",
		mengde_tilgjengelig: 90,
		mengde_reservert: 8,
		selger_av_rekord: "kortreist",
		hoste_pakkedato: "2026-06-06T08:00:00+02:00",
		holdbarhet: "2026-07-30",
		pris_grunnlag: 18,
		ordinaer_pris: 29,
		sporings_id: "KR-GUL-2406-C1",
		hentested: "REKO Larvik — Larvik torg",
		hentested_lat: 59.054,
		hentested_lon: 10.029,
		status: "pakket",
		proveny_andel: 0.72,
	},
	{
		id: "pa-jordbaer-1",
		produkt_id: "pr-jordbaer",
		kvalitetsklasse: "1_kurant",
		mengde_tilgjengelig: 45,
		mengde_reservert: 40,
		selger_av_rekord: "produsent",
		hoste_pakkedato: "2026-06-09T07:00:00+02:00",
		holdbarhet: "2026-06-12",
		pris_grunnlag: 89,
		sporings_id: "KR-JOR-2406-D1",
		hentested: "REKO Larvik — Larvik torg",
		hentested_lat: 59.054,
		hentested_lon: 10.029,
		status: "pakket",
		proveny_andel: 0.88,
	},
	{
		id: "pa-torsk-1",
		produkt_id: "pr-torsk",
		kvalitetsklasse: "1_kurant",
		mengde_tilgjengelig: 70,
		mengde_reservert: 9,
		selger_av_rekord: "produsent",
		hoste_pakkedato: "2026-06-08T05:15:00+02:00",
		holdbarhet: "2026-06-11",
		pris_grunnlag: 169,
		sporings_id: "KR-TOR-2406-E1",
		hentested: "Dampskipskaia, Stavern",
		hentested_lat: 59.001,
		hentested_lon: 10.035,
		status: "i_transport",
		proveny_andel: 0.84,
	},
	{
		id: "pa-sei-1",
		produkt_id: "pr-sei",
		kvalitetsklasse: "2_ukurant",
		mengde_tilgjengelig: 50,
		mengde_reservert: 4,
		selger_av_rekord: "kortreist",
		hoste_pakkedato: "2026-06-07T05:40:00+02:00",
		holdbarhet: "2026-06-10",
		pris_grunnlag: 79,
		ordinaer_pris: 119,
		sporings_id: "KR-SEI-2406-E2",
		hentested: "Dampskipskaia, Stavern",
		hentested_lat: 59.001,
		hentested_lon: 10.035,
		status: "pakket",
		proveny_andel: 0.71,
	},
	{
		id: "pa-honning-1",
		produkt_id: "pr-honning",
		kvalitetsklasse: "1_kurant",
		mengde_tilgjengelig: 110,
		mengde_reservert: 14,
		selger_av_rekord: "produsent",
		hoste_pakkedato: "2026-06-01T11:00:00+02:00",
		holdbarhet: "2028-06-01",
		pris_grunnlag: 95,
		sporings_id: "KR-HON-2406-F1",
		hentested: "REKO Larvik — Kvelde",
		hentested_lat: 59.232,
		hentested_lon: 10.001,
		status: "pakket",
		proveny_andel: 0.87,
	},
	{
		id: "pa-geitost-1",
		produkt_id: "pr-geitost",
		kvalitetsklasse: "1_kurant",
		mengde_tilgjengelig: 40,
		mengde_reservert: 6,
		selger_av_rekord: "produsent",
		hoste_pakkedato: "2026-06-06T10:00:00+02:00",
		holdbarhet: "2026-07-04",
		pris_grunnlag: 79,
		sporings_id: "KR-GEI-2406-G1",
		hentested: "REKO Larvik — Hvarnes",
		hentested_lat: 59.32,
		hentested_lon: 9.93,
		status: "pakket",
		proveny_andel: 0.85,
	},
	{
		id: "pa-smor-1",
		produkt_id: "pr-smor",
		kvalitetsklasse: "1_kurant",
		mengde_tilgjengelig: 35,
		mengde_reservert: 3,
		selger_av_rekord: "produsent",
		hoste_pakkedato: "2026-06-05T10:30:00+02:00",
		holdbarhet: "2026-07-10",
		pris_grunnlag: 69,
		sporings_id: "KR-SMO-2406-G2",
		hentested: "REKO Larvik — Hvarnes",
		hentested_lat: 59.32,
		hentested_lon: 9.93,
		status: "pakket",
		proveny_andel: 0.86,
	},
	{
		id: "pa-lam-1",
		produkt_id: "pr-lam",
		kvalitetsklasse: "1_kurant",
		mengde_tilgjengelig: 28,
		mengde_reservert: 7,
		selger_av_rekord: "produsent",
		hoste_pakkedato: "2026-06-04T08:00:00+02:00",
		holdbarhet: "2026-06-18",
		pris_grunnlag: 229,
		sporings_id: "KR-LAM-2406-H1",
		hentested: "REKO Larvik — Helgeroa",
		hentested_lat: 58.99,
		hentested_lon: 9.86,
		status: "pakket",
		proveny_andel: 0.82,
	},
	{
		id: "pa-egg-2",
		produkt_id: "pr-egg",
		kvalitetsklasse: "2_ukurant",
		mengde_tilgjengelig: 0,
		mengde_reservert: 0,
		selger_av_rekord: "kortreist",
		hoste_pakkedato: "2026-06-02T06:30:00+02:00",
		holdbarhet: "2026-06-24",
		pris_grunnlag: 3.2,
		ordinaer_pris: 4.5,
		sporings_id: "KR-EGG-2406-A2",
		hentested: "REKO Larvik — Tjøllingvollen",
		hentested_lat: 59.066,
		hentested_lon: 10.116,
		status: "utsolgt",
		proveny_andel: 0.7,
	},
];

export const anmeldelser: Record<string, Anmeldelse[]> = {
	"pr-egg": [
		{
			id: "a1",
			navn: "Kari N.",
			rating: 5,
			verifisert_kjoper: true,
			dato: "2026-05-28",
			tekst: "Plommene er nesten oransje. Aldri kjøpt butikkegg siden.",
		},
		{
			id: "a2",
			navn: "Ola M.",
			rating: 5,
			verifisert_kjoper: true,
			dato: "2026-05-20",
			tekst: "Friske og store. Henting på stasjonen var smidig.",
		},
		{
			id: "a3",
			navn: "Lene T.",
			rating: 4,
			verifisert_kjoper: true,
			dato: "2026-05-12",
			tekst: "Veldig gode. Skulle ønske de hadde flere på lager.",
		},
		{
			id: "a4",
			navn: "Bjørn H.",
			rating: 5,
			verifisert_kjoper: true,
			dato: "2026-05-03",
			tekst: "Smaken på eggerøra ble en helt annen. Anbefales.",
		},
		{
			id: "a5",
			navn: "Mette S.",
			rating: 4,
			verifisert_kjoper: false,
			dato: "2026-04-29",
			tekst: "Gode egg, men kort hentevindu for min del.",
		},
	],
	"pr-torsk": [
		{
			id: "b1",
			navn: "Trond V.",
			rating: 5,
			verifisert_kjoper: true,
			dato: "2026-06-05",
			tekst: "Så fersk at den nesten beveget seg. Fast og fin.",
		},
		{
			id: "b2",
			navn: "Siri L.",
			rating: 5,
			verifisert_kjoper: true,
			dato: "2026-05-30",
			tekst: "Sporingen viste hele veien fra kaia. Tillitsvekkende.",
		},
		{
			id: "b3",
			navn: "Geir A.",
			rating: 4,
			verifisert_kjoper: true,
			dato: "2026-05-22",
			tekst: "Nydelig torsk. Litt dyrt, men verdt det.",
		},
		{
			id: "b4",
			navn: "Hanne R.",
			rating: 5,
			verifisert_kjoper: true,
			dato: "2026-05-15",
			tekst: "Beste torsken jeg har hatt på lenge.",
		},
		{
			id: "b5",
			navn: "Pål E.",
			rating: 4,
			verifisert_kjoper: true,
			dato: "2026-05-08",
			tekst: "Topp kvalitet og rask levering.",
		},
	],
	"pr-honning": [
		{
			id: "c1",
			navn: "Astrid B.",
			rating: 5,
			verifisert_kjoper: true,
			dato: "2026-05-26",
			tekst: "Smaker eng og sommer. Helt rå og fin konsistens.",
		},
		{
			id: "c2",
			navn: "Knut F.",
			rating: 5,
			verifisert_kjoper: true,
			dato: "2026-05-19",
			tekst: "Krystalliserer fint — tegn på ekte ubehandlet honning.",
		},
		{
			id: "c3",
			navn: "Ingrid D.",
			rating: 4,
			verifisert_kjoper: true,
			dato: "2026-05-10",
			tekst: "Veldig god. Bruker den i te hver morgen.",
		},
		{
			id: "c4",
			navn: "Tom S.",
			rating: 5,
			verifisert_kjoper: true,
			dato: "2026-05-02",
			tekst: "Glasset er pent også — fint å gi bort.",
		},
		{
			id: "c5",
			navn: "Eli M.",
			rating: 5,
			verifisert_kjoper: false,
			dato: "2026-04-25",
			tekst: "Min faste honning nå.",
		},
	],
};

// Sporingskjeder per sporings_id (append-only, tid_server autoritativ).
export const sporinger: Record<string, Sporing> = {
	"KR-TOR-2406-E1": {
		sporings_id: "KR-TOR-2406-E1",
		parti_id: "pa-torsk-1",
		kjolekjede_ubrutt: true,
		co2_spart_kg: 3.1,
		svinn_reddet_kg: 0,
		poster: [
			{
				sekvens: 1,
				hendelse: "pakket",
				tid_server: "2026-06-08T05:15:00+02:00",
				sted: "Dampskipskaia, Stavern",
				temp_sone: "kjøl",
				aktor: "Stavern Skalldyr",
			},
			{
				sekvens: 2,
				hendelse: "i_bil",
				tid_server: "2026-06-08T06:40:00+02:00",
				sted: "Stavern → Larvik",
				temp_sone: "kjøl",
				aktor: "Kortreist plukkerute",
			},
			{
				sekvens: 3,
				hendelse: "levert",
				tid_server: "2026-06-08T11:20:00+02:00",
				sted: "Dampskipskaia, Stavern",
				temp_sone: "kjøl",
				aktor: "Kortreist plukkerute",
			},
		],
	},
	"KR-POT-2406-B3": {
		sporings_id: "KR-POT-2406-B3",
		parti_id: "pa-potet-2",
		kjolekjede_ubrutt: true,
		co2_spart_kg: 1.4,
		svinn_reddet_kg: 60,
		poster: [
			{
				sekvens: 1,
				hendelse: "pakket",
				tid_server: "2026-06-05T09:00:00+02:00",
				sted: "Huseby Gård, Tjølling",
				temp_sone: "ambient",
				aktor: "Huseby Gård",
			},
			{
				sekvens: 2,
				hendelse: "i_bil",
				tid_server: "2026-06-05T14:10:00+02:00",
				sted: "Tjølling → Larvik",
				temp_sone: "ambient",
				aktor: "Kortreist plukkerute",
			},
		],
	},
	"KR-EGG-2406-A1": {
		sporings_id: "KR-EGG-2406-A1",
		parti_id: "pa-egg-1",
		kjolekjede_ubrutt: true,
		co2_spart_kg: 0.8,
		svinn_reddet_kg: 0,
		poster: [
			{
				sekvens: 1,
				hendelse: "pakket",
				tid_server: "2026-06-09T06:30:00+02:00",
				sted: "Huseby Gård, Tjølling",
				temp_sone: "kjøl",
				aktor: "Huseby Gård",
			},
		],
	},
};

// ---- Oppslag -----------------------------------------------------

export function produktForId(id: string): Produkt | undefined {
	return produkter.find((p) => p.id === id);
}
export function produsentForId(id: string): Produsent | undefined {
	return produsenter.find((p) => p.id === id);
}
export function produsentForSlug(slug: string): Produsent | undefined {
	return produsenter.find((p) => p.slug === slug);
}
export function partiForId(id: string): Parti | undefined {
	return partier.find((p) => p.id === id);
}
export function partiForSporingsId(sid: string): Parti | undefined {
	return partier.find((p) => p.sporings_id === sid);
}
export function partierForProdusent(produsentId: string): Parti[] {
	const produktIder = produkter
		.filter((p) => p.produsent_id === produsentId)
		.map((p) => p.id);
	return partier.filter((pa) => produktIder.includes(pa.produkt_id));
}
export function anmeldelserForProdukt(produktId: string): Anmeldelse[] {
	return anmeldelser[produktId] ?? [];
}
export function snittVurdering(
	produktId: string,
): { snitt: number; antall: number } | null {
	const a = anmeldelserForProdukt(produktId);
	if (a.length === 0) return null;
	const snitt = a.reduce((s, x) => s + x.rating, 0) / a.length;
	return { snitt: Math.round(snitt * 10) / 10, antall: a.length };
}

// Read-model-typen bor i ../domene (WEB-T05) — re-eksporteres her så
// eksisterende mock-konsumenter (sider som ennå ikke er portet) kompilerer.
export type { BeriketParti };

export function berikParti(parti: Parti): BeriketParti | null {
	const produkt = produktForId(parti.produkt_id);
	if (!produkt) return null;
	const produsent = produsentForId(produkt.produsent_id);
	if (!produsent) return null;
	return { parti, produkt, produsent };
}

export function alleBerikedePartier(): BeriketParti[] {
	return partier.map(berikParti).filter((x): x is BeriketParti => x !== null);
}
