// POST /api/vipps/start — WEB-T12: starter Vipps-betalingen for innlogget
// brukers DB-kurv (§3 tilstandsmaskin, §14-R6). Veien er beginOrder →
// VIPPS-REDIRECT → retur-landing (§7): denne ruten regner betalbart beløp
// fra DB-RADENE (aldri klientbeløp), oppretter betalingen bak core-adapteret
// (grensesnitt identisk med dokumentert ePayment-API, jf. vipps/type.ts) og
// svarer med adresse brukeren skal sendes til.
//
// ENHETS-KONTRAKTEN (ordre WEB-T12): DB regner i KRONER (numeric(12,2)/(12,3)),
// Vipps-grensesnittet krever HELTALL ØRE (minor units). Summen regnes derfor
// i HELTALLS TUSENDELS-ØRE (prisØre × mengdeTusendeler er eksakt heltall) og
// koerseres til øre med samme avrunding som Postgres numeric(12,2) (half-up)
// — null flyttallsdrift, samme formel som DB-RPC-en ordre_betalt_hendelse_b
// (0007): sum(pris_grunnlag × mengde) + leveringsgebyr, ceil til hele kroner
// ved frivillig rund-opp (avrunding → stiftelse fanges i SAMME transaksjon
// av RPC-en i retur-steget).
//
// Kurv-konteksten (kurv-id, gebyr, rund-opp) følger betalingen som metadata
// (dokumentert felt, maks 5 par) — retur-handleren leser den derfra, aldri
// fra manipulerbare URL-parametre. Web kjenner KUN adapter-grensesnittet
// (hentVippsAdapter — simuleringen bor bak factoryen i core).

import { randomUUID } from "node:crypto";
import {
	hentVippsAdapter,
	kronerTilOre,
	vippsModus,
} from "@kortreist/core/vipps";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
	hentestederFra,
	tilCheckoutLinjer,
	utkastFraCheckoutLinjer,
	validerKjøpsgater,
} from "@/kurv/kurvBeregning";
import { berikMinKurv, hentMinKurv } from "@/lib/kurv";
import { erGyldigHenteSlot, henteSlotEtikett } from "@/lib/ordre";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";
import { sammeOpphav } from "../../auth/opphav";

const StartSkjema = z.object({
	kurv_id: z.uuid(),
	leveringsvalg: z.enum(["henting", "levering"]),
	/** WEB-T39 (mfl. § 11 (4)): frivillig avrunding krever kjøperens AKTIVE
	 *  opt-in i kassen (RundOppValg, init false). Feltet er PÅKREVD eksplisitt
	 *  boolean — utelatt felt gir 400, aldri stille rund-opp. Verdien følger
	 *  betalingen som metadata («1»/«0») og blir p_avrund_oppover i RPC-en. */
	rund_opp: z.boolean(),
	hentested: z.string().trim().max(200).optional(),
	hente_slot: z.string().trim().max(40).optional(),
	adresse: z.string().trim().max(200).optional(),
	/** WEB-T38 (fkjl. § 15 (2)): parti-id-er med uttrykkelig akseptert avvik
	 *  (fra beginOrder-responsen). Kun id-er — avvikssteksten som logges er
	 *  alltid server-avledet fra DB-radene lest under RLS. */
	aksepterte_avvik: z.array(z.uuid()).max(200).optional(),
	/** WEB-T37 (ehandelsloven § 11 d / vilkår § 6): parti-id-er der kjøperen
	 *  EKSPLISITT har bekreftet mengde over terskelen (fra beginOrder-
	 *  responsen). Kun id-er — mengde/enhet/varesum som logges er alltid
	 *  server-avledet fra DB-kurven lest under RLS. */
	terskel_bekreftede_linjer: z.array(z.uuid()).max(200).optional(),
	/** WEB-T37: eksplisitt bekreftelse av varesum over total-terskelen. */
	terskel_total_bekreftet: z.boolean().optional(),
});

/**
 * numeric(12,2)-kroner → heltall øre, og numeric(12,3)-mengde → heltall
 * tusendeler — begge med tap-fri heltallssjekk (epsilon for double-støy).
 */
function tilHeltall(verdi: number, faktor: number, felt: string): number {
	const heltall = Math.round(verdi * faktor);
	if (
		!Number.isFinite(verdi) ||
		Math.abs(verdi * faktor - heltall) > 1e-6 ||
		!Number.isSafeInteger(heltall)
	) {
		throw new Error(`${felt}=${verdi} er ikke et eksakt DB-beløp`);
	}
	return heltall;
}

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: "Ugyldig opphav." }, { status: 403 });
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return NextResponse.json({ feil: "Ugyldig forespørsel." }, { status: 400 });
	}
	const parsed = StartSkjema.safeParse(body);
	if (!parsed.success) {
		return NextResponse.json(
			{ feil: "Sjekk betalingsvalgene og prøv igjen." },
			{ status: 400 },
		);
	}
	const input = parsed.data;

	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		return NextResponse.json(
			{ feil: "Logg inn for å betale." },
			{ status: 401 },
		);
	}

	try {
		// ---------- DB-kurven er sannheten (samme RLS-vei som beginOrder) ----------
		const kurv = await hentMinKurv(supabase);
		if (!kurv || kurv.linjer.length === 0) {
			return NextResponse.json(
				{ feil: "Kurven er tom — legg til varer før betaling." },
				{ status: 409 },
			);
		}
		if (kurv.kurvId !== input.kurv_id) {
			return NextResponse.json(
				{
					feil: "Kurven er endret siden ordreutkastet. Gå tilbake til kassen.",
				},
				{ status: 409 },
			);
		}

		const visning = await berikMinKurv(supabase, kurv);
		const linjer = tilCheckoutLinjer(visning);
		if (linjer.length !== kurv.linjer.length) {
			// Aldri estimerte beløp: alle linjer må kunne prises fra DB-rader.
			return NextResponse.json(
				{
					feil: "Noen varer i kurven kan ikke prises akkurat nå. Rydd opp i kurven før betaling.",
				},
				{ status: 409 },
			);
		}

		// ---------- kjøpsgatene (WEB-T38 avvik + WEB-T37 terskel) ----------
		// Håndheves av core-rot validerKjøpsgater — den ENE delte avvisningen
		// (revisor-funn F1): nøyaktig samme utfall som beginOrder, mobil-
		// kassen og agent-fullfør, slik at ingen kanal slipper et kjøp gjennom
		// uten å blokkere. fkjl. § 15 (2): avviksklasse-linjer (B/E) får IKKE
		// betale uten uttrykkelig per-vare-aksept. ehl. § 11 (1) d / (3) +
		// vilkår § 6: mengde/varesum over terskel får IKKE betale uten
		// eksplisitt bekreftelse. Begge persisteres på kurv-raden (eier-RLS)
		// FØR betalingen — med SERVER-avledet avvikstekst/mengde/varesum +
		// tidsstempel (aldri klient-påstått) — slik at DB-RPC-ene (0031/0033)
		// logger dem på ordre/ordrelinje i betalingsøyeblikket. Under terskel
		// kreves ingenting, og kolonnen nullstilles (ingen gammel bekreftelse
		// henger igjen når kurven ikke lenger er over terskel).
		const utkast = utkastFraCheckoutLinjer(linjer, input.leveringsvalg);
		const dom = validerKjøpsgater(linjer, utkast.sum_varer_inkl_mva, {
			aksepterteAvvik: input.aksepterte_avvik ?? [],
			bekreftedeTerskelLinjer: input.terskel_bekreftede_linjer ?? [],
			terskelTotalBekreftet: input.terskel_total_bekreftet === true,
		});
		if (dom.manglerAvvik.length > 0) {
			return NextResponse.json(
				{
					feil: "Bekreft det opplyste avviket for hver merket vare før betaling.",
					status: "avvik_ikke_akseptert",
					mangler: dom.manglerAvvik,
				},
				{ status: 409 },
			);
		}
		if (
			dom.manglerTerskel.linjer.length > 0 ||
			dom.manglerTerskel.total !== null
		) {
			return NextResponse.json(
				{
					feil: "Bekreft de uvanlig store mengdene før betaling.",
					status: "terskel_ikke_bekreftet",
					mangler: dom.manglerTerskel,
				},
				{ status: 409 },
			);
		}
		// Persisteringsobjektene (server-avledet av dommens fulle krav).
		const avviksLinjer = linjer.filter((l) => typeof l.avvik === "string");
		const avvikAksept =
			avviksLinjer.length > 0
				? Object.fromEntries(
						avviksLinjer.map((l) => [
							l.parti_id,
							{
								akseptert_tid: new Date().toISOString(),
								avvik: l.avvik as string,
								kvalitetsklasse: l.kvalitetsklasse ?? null,
							},
						]),
					)
				: null;
		const terskelBekreftetTid = new Date().toISOString();
		const terskelBekreftelse =
			dom.terskelKrav.linjer.length > 0 || dom.terskelKrav.total !== null
				? {
						linjer: Object.fromEntries(
							dom.terskelKrav.linjer.map((t) => [
								t.parti_id,
								{
									bekreftet_tid: terskelBekreftetTid,
									mengde: t.mengde,
									enhet: t.enhet,
									produkt_navn: t.produkt_navn,
								},
							]),
						),
						total: dom.terskelKrav.total
							? {
									bekreftet_tid: terskelBekreftetTid,
									varesum_inkl_mva: dom.terskelKrav.total.varesum_inkl_mva,
								}
							: null,
					}
				: null;

		// ---------- hente-/leveringsvalg valideres mot server-sannheten ----------
		let hentepunkt: string | null = null;
		let adresse: string | null = null;
		if (input.leveringsvalg === "henting") {
			const gyldige = hentestederFra(linjer).map((h) => h.navn);
			if (!input.hentested || !gyldige.includes(input.hentested)) {
				return NextResponse.json(
					{ feil: "Velg et hentested for varene i kurven." },
					{ status: 400 },
				);
			}
			if (input.hente_slot && !erGyldigHenteSlot(input.hente_slot)) {
				return NextResponse.json(
					{ feil: "Hentetiden er ikke lenger tilgjengelig — velg på nytt." },
					{ status: 400 },
				);
			}
			const etikett = input.hente_slot
				? henteSlotEtikett(input.hente_slot)
				: null;
			hentepunkt = etikett
				? `${input.hentested} — ${etikett}`
				: input.hentested;
		} else {
			if (!input.adresse || input.adresse.length < 5) {
				return NextResponse.json(
					{ feil: "Skriv inn leveringsadresse før betaling." },
					{ status: 400 },
				);
			}
			adresse = input.adresse;
		}

		// ---------- betalbart beløp i heltalls tusendels-øre (tap-fritt) ----------
		// Samme formel som DB-RPC-en (0007): sum(pris_grunnlag × mengde) + gebyr.
		let sumTusendelsOre = 0;
		for (const linje of linjer) {
			const prisOre = tilHeltall(linje.pris_grunnlag, 100, "pris_grunnlag");
			const mengdeTusendeler = tilHeltall(linje.mengde, 1000, "mengde");
			const linjeTusendelsOre = prisOre * mengdeTusendeler;
			if (!Number.isSafeInteger(linjeTusendelsOre)) {
				throw new Error("Linjebeløp utenfor trygt heltallsområde");
			}
			sumTusendelsOre += linjeTusendelsOre;
		}
		// Leveringsgebyret fra core-kontrakten (én kilde, R-W4) — hele kroner.
		// Gjenbruker utkastet beregnet over (samme leveringsvalg).
		const gebyrKroner =
			input.leveringsvalg === "levering" ? utkast.leveringsgebyr_inkl_mva : 0;
		sumTusendelsOre += kronerTilOre(gebyrKroner) * 1000;

		let betalbartOre: number;
		if (input.rund_opp) {
			// ceil til hele kroner (RPC: ceil(numeric)) — i heltallsaritmetikk.
			const rest = sumTusendelsOre % 100_000;
			const heleKroner =
				(sumTusendelsOre - rest) / 100_000 + (rest > 0 ? 1 : 0);
			betalbartOre = heleKroner * 100;
		} else {
			// numeric(12,2)-koersjon som Postgres: half-up på øre-nivå.
			const rest = sumTusendelsOre % 1000;
			betalbartOre = (sumTusendelsOre - rest) / 1000 + (rest >= 500 ? 1 : 0);
		}
		if (!Number.isSafeInteger(betalbartOre) || betalbartOre <= 0) {
			throw new Error(`Betalbart beløp er ikke et positivt heltall øre`);
		}

		// ---------- persistér valgene på kurv-raden (RLS: kun egen kurv) ----------
		// avvik_aksept (T38): aksept-tilstanden RPC-en logger på ordrelinjen
		// ved betaling — null nullstiller ev. tidligere aksept når kurven ikke
		// lenger har avviksvarer. terskel_bekreftelse (T37, 0033): samme
		// mønster — RPC-en kopierer den til ordre/ordrelinje ved betaling.
		const kurvOppdatering = await supabase
			.from("kurv")
			.update({
				leveringsvalg: input.leveringsvalg,
				hentepunkt,
				adresse,
				avvik_aksept: avvikAksept,
				terskel_bekreftelse: terskelBekreftelse,
			})
			.eq("id", kurv.kurvId);
		if (kurvOppdatering.error) {
			throw new Error(
				`Kunne ikke lagre leveringsvalg: ${kurvOppdatering.error.message}`,
			);
		}

		// ---------- opprett betalingen bak adapter-grensesnittet ----------
		const adapter = hentVippsAdapter();
		const reference = `kurv-${kurv.kurvId}-${randomUUID().slice(0, 8)}`;
		const opprettet = await adapter.createPayment(
			{
				amount: { currency: "NOK", value: betalbartOre },
				paymentMethod: { type: "WALLET" },
				reference,
				// Dokumentert mønster: egen referanse i returnUrl — retur-
				// handleren verifiserer tilstanden server-side via getPayment.
				returnUrl: `${request.nextUrl.origin}/api/vipps/retur?reference=${reference}`,
				userFlow: "WEB_REDIRECT",
				paymentDescription: `Kortreist-ordre, ${linjer.length} ${linjer.length === 1 ? "vare" : "varer"}`,
				metadata: {
					kurv_id: kurv.kurvId,
					leveringsgebyr: String(gebyrKroner),
					rund_opp: input.rund_opp ? "1" : "0",
				},
			},
			randomUUID().slice(0, 36),
		);

		return NextResponse.json({
			videre_url: opprettet.redirectUrl,
			reference: opprettet.reference,
			amount: { currency: "NOK", value: betalbartOre },
			simulert: vippsModus() === "simulert",
		});
	} catch (feil) {
		// DB-/adapterfeil — feilmelding kun til serverlogg, aldri detaljer ut
		// (R-W1), aldri et gjettet beløp.
		console.error(
			"[vipps/start] betalingsstart feilet:",
			feil instanceof Error ? feil.message : String(feil),
		);
		return NextResponse.json(
			{ feil: "Kunne ikke starte betalingen. Prøv igjen." },
			{ status: 500 },
		);
	}
}
