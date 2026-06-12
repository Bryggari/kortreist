// POST /checkout/{sesjons_id}/fullfor — fullfør kjøpet (WEB-T49, spec/06
// §M6/§M7b). KUN N3 (full autonom handel), innenfor fullmaktens spend-cap.
//
// SERVER-GATENE ER PÅKREVDE FELT, IKKE PROSA (§M6): en agent KAN IKKE
// fullføre uten å forholde seg til dem —
//   bekreft_betalingsplikt: true            (angrl. § 16 — WEB-T36-speil)
//   bekreft_uvanlig_mengde: [parti_id…]     (terskel — WEB-T37-speil)
//   aksepter_avvik: [parti_id…]             (fkjl. § 15 (2) — WEB-T38;
//                                            persisteres på kurv.avvik_aksept
//                                            med SERVER-avledet tekst →
//                                            0031 logger på ordrelinjen)
//   bekreft_ingen_angrerett_ferskvare: true (angrl. § 8 (1) k / § 22 b —
//                                            WEB-T35-speil; kun når ordren
//                                            har ferskvarelinjer)
//   rund_opp: valgfri, ALDRI forhåndsvalgt  (mfl. § 11 (4) — WEB-T39-speil;
//                                            default false; egen
//                                            kvitteringslinje ved true)
//
// Betaling går bak det simulerte core-adapteret (WEB-T12) og ordren
// opprettes ATOMISK av DB-RPC-en ordre_betalt_hendelse_b (0007/0030/0031)
// — samme RPC som web/mobil (F4). Beløpet regnes med samme tap-frie
// heltallsaritmetikk som web /api/vipps/start og verifiseres mot det
// autoriserte beløpet før capture.
//
// IDEMPOTENS (dobbel/parallell fullfør = nøyaktig én ordre): (1) in-
// process Idempotency-Key-register (parallell-dedupe + replay), (2) RPC-
// vakten «Kurv allerede bestilt» → oppslag av eksisterende betalt ordre
// via kurv_id (replay på tvers av prosesser), (3) kurv.status='bestilt'
// er terminal i basen.

import { randomUUID } from "node:crypto";
import { byggAgentQuote } from "@kortreist/core/agent/handel";
import { berikMinKurv } from "@kortreist/core/kurv";
import {
	hentestederFra,
	tilCheckoutLinjer,
	UVANLIG_MENGDE_TERSKEL,
	validerKjøpsgater,
} from "@kortreist/core/ordre";
import { hentVippsAdapter, vippsModus } from "@kortreist/core/vipps";
import { z } from "zod";
import {
	betalbartOreFra,
	byggSesjonsTilstand,
	hentKurvRad,
	lesRpcKvittering,
} from "@/lib/checkout";
import { lesIdempotencyKey, medIdempotens } from "@/lib/idempotens";
import { feilMedRemediation, jsonSvar, serverFeil } from "@/lib/svar";
import {
	auditLogg,
	gjenstaaendeCap,
	klientForFullmakt,
	krevNivaa,
	registrerForbruk,
} from "@/lib/tilgang";

export const dynamic = "force-dynamic";

const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FullforSkjema = z.object({
	bekreft_betalingsplikt: z.boolean().optional(),
	bekreft_uvanlig_mengde: z.array(z.uuid()).max(200).optional(),
	bekreft_uvanlig_total: z.boolean().optional(),
	aksepter_avvik: z.array(z.uuid()).max(200).optional(),
	bekreft_ingen_angrerett_ferskvare: z.boolean().optional(),
	/** WEB-T39-speil (mfl. § 11 (4)): aktivt opt-in — default er ALLTID
	 *  false, aldri forhåndsvalgt. */
	rund_opp: z.boolean().default(false),
});

function ukjentSesjon(sesjonsId: string): Response {
	return feilMedRemediation(
		404,
		"ukjent_sesjon",
		`Ingen checkout-sesjon «${sesjonsId}» for denne nøkkelens bruker.`,
		"Opprett en sesjon med POST /checkout og bruk sesjons_id fra svaret.",
	);
}

export async function POST(
	request: Request,
	{ params }: { params: Promise<{ sesjons_id: string }> },
) {
	const { sesjons_id } = await params;

	// N3-kravet (§M7b): N1/N2 kan ALDRI fullføre kjøp.
	const tilgang = krevNivaa(request, "N3");
	if (!tilgang.ok) return tilgang.svar;
	const { fullmakt } = tilgang;

	const idemNokkel = lesIdempotencyKey(request);
	if (!idemNokkel) {
		return feilMedRemediation(
			400,
			"idempotency_key_mangler",
			"Fullføring krever Idempotency-Key-header (8–128 tegn).",
			"Generer en unik nøkkel for DETTE kjøpsforsøket og send den som «Idempotency-Key: <verdi>». Ved usikkerhet: gjenta med samme nøkkel — du får samme ordre, aldri to.",
		);
	}

	if (!UUID_REGEX.test(sesjons_id)) return ukjentSesjon(sesjons_id);

	let body: unknown = {};
	try {
		const tekst = await request.text();
		body = tekst.trim() === "" ? {} : JSON.parse(tekst);
	} catch {
		return feilMedRemediation(
			400,
			"ugyldig_json",
			"Forespørselskroppen er ikke gyldig JSON.",
			'Send JSON med bekreftelsesfeltene, f.eks. {"bekreft_betalingsplikt":true}.',
		);
	}
	const parsed = FullforSkjema.safeParse(body);
	if (!parsed.success) {
		return feilMedRemediation(
			400,
			"ugyldig_input",
			"Fullfør-kallet har ikke gyldig form.",
			"Felter: bekreft_betalingsplikt (bool), bekreft_uvanlig_mengde (parti_id-liste), aksepter_avvik (parti_id-liste), bekreft_ingen_angrerett_ferskvare (bool), rund_opp (bool, valgfri).",
			{
				valideringsfeil: parsed.error.issues.map(
					(i) => `${i.path.join(".")}: ${i.message}`,
				),
			},
		);
	}
	const input = parsed.data;

	const klientRes = await klientForFullmakt(fullmakt);
	if (!klientRes.ok) return klientRes.svar;
	const sb = klientRes.klient;

	return medIdempotens(fullmakt.kid, idemNokkel, async () => {
		try {
			const rad = await hentKurvRad(sb, sesjons_id);
			if (!rad) return ukjentSesjon(sesjons_id);

			// Replay etter fullføring (annen idempotency-nøkkel / annen prosess):
			// kurven er terminal — svar med den EKSISTERENDE ordren (én effekt).
			if (rad.status === "bestilt") {
				const tilstand = await byggSesjonsTilstand(sb, rad);
				if (tilstand.ordre_id) {
					auditLogg(fullmakt, "checkout_fullfor", "replay_eksisterende_ordre", {
						sesjons_id,
						ordre_id: tilstand.ordre_id,
					});
					return jsonSvar({
						status: "fullfort",
						sesjons_id,
						ordre_id: tilstand.ordre_id,
						allerede_fullfort: true,
						simulert: vippsModus() === "simulert",
					});
				}
				return feilMedRemediation(
					409,
					"allerede_fullfort",
					"Sesjonen er fullført, men ordren kunne ikke slås opp.",
					"Hent tilstanden med GET /checkout/{sesjons_id} og bruk ordre_id derfra.",
					{ sesjons_id },
				);
			}

			// ---------- pris alle linjer fra DB-rader (aldri estimat) ----------
			if (rad.linjer.length === 0) {
				return feilMedRemediation(
					409,
					"tom_sesjon",
					"Sesjonen har ingen linjer.",
					"Legg inn linjer med POST /checkout/{sesjons_id} før fullføring.",
					{ sesjons_id },
				);
			}
			const visning = await berikMinKurv(sb, {
				kurvId: rad.id,
				linjer: rad.linjer,
			});
			const utsolgte = visning
				.filter((l) => l.slag === "utsolgt")
				.map((l) => l.parti_id);
			const reserverteUprisbare = visning
				.filter((l) => l.slag === "reservert")
				.map((l) => l.parti_id);
			const checkoutLinjer = tilCheckoutLinjer(visning);
			if (
				utsolgte.length > 0 ||
				reserverteUprisbare.length > 0 ||
				checkoutLinjer.length !== rad.linjer.length
			) {
				return feilMedRemediation(
					409,
					"linjer_utilgjengelige",
					"Noen linjer kan ikke prises fra databasen akkurat nå.",
					"Fjern de utilgjengelige linjene (mengde 0 via POST /checkout/{sesjons_id}) eller vent til reservasjonen utløper, og prøv igjen.",
					{ sesjons_id, utsolgte, reserverte_uprisbare: reserverteUprisbare },
				);
			}

			const prisbare = visning.flatMap((l) =>
				l.slag === "tilgjengelig"
					? [{ beriket: l.beriket, mengde: l.mengde }]
					: [],
			);
			const quote = byggAgentQuote(prisbare, rad.leveringsvalg);
			const krav = quote.paakrevde_bekreftelser_ved_fullforing;

			// ---------- leverings-/hentevalg må være satt OG fortsatt gyldig ----------
			// (server-sannhet: hentepunktet valideres mot KURVENS NÅVÆRENDE
			// linjer — et hentested satt for tidligere linjer kan være stale.)
			if (rad.leveringsvalg === "henting") {
				const gyldige = hentestederFra(checkoutLinjer).map((h) => h.navn);
				const hentepunkt = rad.hentepunkt ?? "";
				const gyldig = gyldige.some(
					(navn) => hentepunkt === navn || hentepunkt.startsWith(`${navn} — `),
				);
				if (!gyldig) {
					const tilstand = await byggSesjonsTilstand(sb, rad);
					return feilMedRemediation(
						409,
						"hentested_mangler",
						rad.hentepunkt
							? "Sesjonens hentested gjelder ikke lenger varene i den."
							: "Sesjonen har leveringsvalg «henting», men hentested er ikke valgt.",
						"Sett hentested med POST /checkout/{sesjons_id} — gyldige verdier står i gyldige_hentesteder.",
						{
							sesjons_id,
							gyldige_hentesteder: tilstand.hentesteder,
							gyldige_hente_slots: tilstand.hente_slots,
						},
					);
				}
			}
			if (rad.leveringsvalg === "levering" && !rad.adresse) {
				return feilMedRemediation(
					409,
					"adresse_mangler",
					"Sesjonen har leveringsvalg «levering», men leveringsadresse er ikke satt.",
					'Sett adresse med POST /checkout/{sesjons_id}: {"leveringsvalg":"levering","adresse":"Gateadresse 1, 3256 Larvik"}.',
					{ sesjons_id },
				);
			}

			// ---------- server-gatene som påkrevde felt (§M6) ----------
			// Avvik/terskel-AVVISNINGEN er core-rot validerKjøpsgater (revisor-
			// funn F1): agent-fullfør blokkerer med NØYAKTIG samme funksjon og
			// terskler (packages/core/ordre.ts) som web/mobil — ingen kanal-lokal
			// re-implementasjon, ingen «logge uten å blokkere». Betalingsplikt
			// (§ 16) og ferskvare-kvittering (§ 22 b) er agent-flatens
			// presentasjonsgater (påkrevde JSON-felt), ikke DB-avledede
			// salgsgater, og legges på toppen av dommen.
			const bekreftedeUvanlige = new Set(input.bekreft_uvanlig_mengde ?? []);
			const dom = validerKjøpsgater(
				checkoutLinjer,
				quote.totaler.sum_varer_inkl_mva,
				{
					aksepterteAvvik: input.aksepter_avvik ?? [],
					bekreftedeTerskelLinjer: bekreftedeUvanlige,
					terskelTotalBekreftet: input.bekreft_uvanlig_total === true,
				},
			);
			const mangler: Record<string, unknown> = {};
			if (input.bekreft_betalingsplikt !== true) {
				mangler.bekreft_betalingsplikt = true;
			}
			if (dom.manglerTerskel.linjer.length > 0) {
				mangler.bekreft_uvanlig_mengde = dom.manglerTerskel.linjer.map((t) => ({
					parti_id: t.parti_id,
					mengde: t.mengde,
					enhet: t.enhet,
					terskel: (UVANLIG_MENGDE_TERSKEL as Record<string, number>)[t.enhet],
					bekreftelse: t.tekst,
				}));
			}
			// Total-terskelen (WEB-T37, core-rot): varesum på/over terskel krever
			// eksplisitt total-bekreftelse i tillegg til per-linje-bekreftelsene.
			if (dom.manglerTerskel.total !== null) {
				mangler.bekreft_uvanlig_total = {
					kreves: true,
					varesum_inkl_mva: dom.manglerTerskel.total.varesum_inkl_mva,
					tekst: dom.manglerTerskel.total.tekst,
				};
			}
			if (dom.manglerAvvik.length > 0) {
				mangler.aksepter_avvik = dom.manglerAvvik;
			}
			if (
				krav.bekreft_ingen_angrerett_ferskvare &&
				input.bekreft_ingen_angrerett_ferskvare !== true
			) {
				mangler.bekreft_ingen_angrerett_ferskvare = {
					kreves: true,
					grunn:
						"Ordren inneholder ferskvarer uten angrerett (angrl. § 22 b) — kjøpet er endelig.",
					linjer: quote.linjer
						.filter((l) => l.angrerett === "unntatt_ferskvare")
						.map((l) => l.parti_id),
				};
			}
			if (Object.keys(mangler).length > 0) {
				auditLogg(fullmakt, "checkout_fullfor", "bekreftelse_mangler", {
					sesjons_id,
					mangler: Object.keys(mangler),
				});
				return feilMedRemediation(
					409,
					"bekreftelse_mangler",
					"Fullføring krever eksplisitte bekreftelser som ikke ble sendt.",
					"Kall samme endepunkt igjen med feltene i «mangler» fylt ut: bekreft_betalingsplikt:true; bekreft_uvanlig_mengde/aksepter_avvik: liste med parti_id-ene; bekreft_uvanlig_total:true; bekreft_ingen_angrerett_ferskvare:true.",
					{ sesjons_id, mangler, totaler: quote.totaler },
				);
			}

			// ---------- spend-cap per fullmakt (§M7b N3) ----------
			const total = quote.totaler.total_inkl_mva;
			const gjenstaaende = gjenstaaendeCap(fullmakt);
			if (gjenstaaende !== null && total > gjenstaaende) {
				auditLogg(fullmakt, "checkout_fullfor", "spend_cap_overskredet", {
					sesjons_id,
					total_inkl_mva: total,
					gjenstaaende,
				});
				return feilMedRemediation(
					403,
					"spend_cap_overskredet",
					`Ordren (${total} kr inkl. mva) overstiger fullmaktens gjenstående beløpstak (${gjenstaaende} kr).`,
					"Reduser ordren (POST /checkout/{sesjons_id} med lavere mengder) til under gjenstående beløp, eller be brukeren utstede en ny fullmakt med høyere beløpstak.",
					{
						sesjons_id,
						total_inkl_mva: total,
						spend_cap_nok: fullmakt.spend_cap_nok,
						gjenstaaende,
					},
				);
			}

			// ---------- persistér akseptene FØR betaling (0031-/0033-veien) ----------
			// Server-avledede tekster/mengder fra DB-radene — aldri klient-
			// påståtte. DB-RPC-en logger dem på ordre/ordrelinje i betalings-
			// øyeblikket (avvik_akseptert 0031; terskel_bekreftelse/-bekreftet
			// 0033 — «bekreftelsen lagres som en del av avtalen», vilkår § 6).
			const bekreftetTid = new Date().toISOString();
			const avviksLinjer = checkoutLinjer.filter(
				(l) => typeof l.avvik === "string",
			);
			const avvikAksept =
				avviksLinjer.length > 0
					? Object.fromEntries(
							avviksLinjer.map((l) => [
								l.parti_id,
								{
									akseptert_tid: bekreftetTid,
									avvik: l.avvik as string,
									kvalitetsklasse: l.kvalitetsklasse ?? null,
								},
							]),
						)
					: null;
			const terskelLinjer = quote.linjer.filter((l) => l.uvanlig_mengde);
			const terskelBekreftelse =
				terskelLinjer.length > 0 || krav.bekreft_uvanlig_total
					? {
							linjer: Object.fromEntries(
								terskelLinjer.map((l) => [
									l.parti_id,
									{
										bekreftet_tid: bekreftetTid,
										mengde: l.mengde,
										enhet: l.salgsenhet,
										produkt_navn: l.tittel,
									},
								]),
							),
							total: krav.bekreft_uvanlig_total
								? {
										bekreftet_tid: bekreftetTid,
										varesum_inkl_mva:
											krav.bekreft_uvanlig_total.varesum_inkl_mva,
									}
								: null,
						}
					: null;
			const kurvOppdatering = await sb
				.from("kurv")
				.update({
					avvik_aksept: avvikAksept,
					terskel_bekreftelse: terskelBekreftelse,
				})
				.eq("id", rad.id);
			if (kurvOppdatering.error) {
				throw new Error(
					`Kunne ikke lagre bekreftelsene: ${kurvOppdatering.error.message}`,
				);
			}

			// ---------- betaling bak det simulerte core-adapteret (T12) ----------
			const gebyrKroner = quote.totaler.leveringsgebyr_inkl_mva;
			const betalbartOre = betalbartOreFra(
				checkoutLinjer,
				gebyrKroner,
				input.rund_opp,
			);
			const adapter = hentVippsAdapter();
			const reference = `agent-${rad.id.slice(0, 8)}-${randomUUID().slice(0, 8)}`;
			await adapter.createPayment(
				{
					amount: { currency: "NOK", value: betalbartOre },
					paymentMethod: { type: "WALLET" },
					reference,
					returnUrl: `${new URL(request.url).origin}/checkout/${rad.id}`,
					userFlow: "WEB_REDIRECT",
					paymentDescription: `Kortreist agent-ordre, ${checkoutLinjer.length} ${checkoutLinjer.length === 1 ? "vare" : "varer"}`,
					metadata: {
						kurv_id: rad.id,
						leveringsgebyr: String(gebyrKroner),
						rund_opp: input.rund_opp ? "1" : "0",
					},
				},
				randomUUID().slice(0, 36),
			);
			const betaling = await adapter.getPayment(reference);
			if (betaling.state !== "AUTHORIZED") {
				return feilMedRemediation(
					502,
					"betaling_ikke_autorisert",
					`Betalingen ble ikke autorisert (tilstand ${betaling.state}).`,
					"Prøv fullføringen på nytt med en NY Idempotency-Key. Ingen ordre er opprettet.",
					{ sesjons_id },
				);
			}

			// ---------- atomisk ordre i DB-RPC-en (F4 — samme som web/mobil) ----------
			const rpc = await sb.rpc("ordre_betalt_hendelse_b", {
				p_kurv_id: rad.id,
				p_vipps_ref: reference,
				p_leveringsgebyr: gebyrKroner,
				p_avrund_oppover: input.rund_opp,
			});
			let ordreId: string;
			let belopBrutto: number;
			let avrunding: number;
			let nyOrdre = true;
			if (rpc.error) {
				if ((rpc.error.message || "").includes("Kurv allerede bestilt")) {
					// Race mot et annet løp: ordren finnes — slå den opp (RLS: egen).
					// Ingen NY effekt → ingen ny belastning av spend-ledgeren.
					nyOrdre = false;
					const eksisterende = await sb
						.from("ordre")
						.select("id, belop_brutto, avrunding_til_stiftelse")
						.eq("kurv_id", rad.id)
						.eq("status", "betalt")
						.order("opprettet", { ascending: true })
						.limit(1)
						.maybeSingle();
					if (eksisterende.error || !eksisterende.data) {
						throw new Error("Kurv bestilt, men ordre ikke funnet");
					}
					ordreId = eksisterende.data.id;
					belopBrutto = Number(eksisterende.data.belop_brutto ?? 0);
					avrunding = Number(eksisterende.data.avrunding_til_stiftelse ?? 0);
				} else {
					throw new Error(`ordre_betalt_hendelse_b: ${rpc.error.message}`);
				}
			} else {
				const kvittering = lesRpcKvittering(rpc.data);
				if (!kvittering) throw new Error("Uleselig RPC-kvittering");
				ordreId = kvittering.ordreId;
				belopBrutto = kvittering.belopBrutto;
				avrunding = kvittering.avrunding;

				// Beløpsintegritet: DB-ordrens kroner × 100 == autorisert øre.
				const dbOre = Math.round(belopBrutto * 100);
				if (
					Math.abs(belopBrutto * 100 - dbOre) > 1e-6 ||
					dbOre !== betaling.amount.value
				) {
					auditLogg(fullmakt, "checkout_fullfor", "belopsavvik", {
						sesjons_id,
						db_kroner: belopBrutto,
						autorisert_ore: betaling.amount.value,
					});
					return feilMedRemediation(
						502,
						"belopsavvik",
						"Ordrebeløpet i databasen avviker fra det autoriserte beløpet.",
						"Ikke gjenta kallet. Be brukeren kontrollere ordren i app/web (Min side → ordrer).",
						{ sesjons_id, ordre_id: ordreId },
					);
				}

				// Capture hele det autoriserte beløpet (ordren er alt betalt i DB;
				// capture-feil logges, ruller aldri tilbake DB-tilstanden).
				try {
					await adapter.capturePayment(
						reference,
						{ modificationAmount: betaling.amount },
						`capture-${reference}`.slice(0, 50),
					);
				} catch (feil) {
					console.error(
						"[json/fullfor] capture feilet:",
						feil instanceof Error ? feil.message : String(feil),
					);
				}
			}

			// ---------- kvittering (ordrelinjer under eier-RLS) ----------
			const linjerRes = await sb
				.from("ordrelinje")
				.select(
					"parti_id, mengde, enhetspris, linjetype, selger_av_rekord, mva_sats",
				)
				.eq("ordre_id", ordreId);
			const ordrelinjer = (linjerRes.error ? [] : (linjerRes.data ?? [])).map(
				(l) => ({
					parti_id: l.parti_id,
					mengde: Number(l.mengde),
					enhetspris_eks_mva: Number(l.enhetspris),
					linjetype: l.linjetype,
					selger_av_rekord: l.selger_av_rekord,
					mva_sats: Number(l.mva_sats),
				}),
			);

			// Spend-ledger belastes med KONTRAKT-totalen (samme måltall som
			// cap-gaten over: §7-utkastets total inkl. mva) — kun for ny ordre.
			if (nyOrdre) registrerForbruk(fullmakt, total);
			auditLogg(fullmakt, "checkout_fullfor", "ok", {
				sesjons_id,
				ordre_id: ordreId,
				belop_brutto: belopBrutto,
				bekreftelser: {
					betalingsplikt: bekreftetTid,
					uvanlig_mengde: [...bekreftedeUvanlige],
					avvik: krav.aksepter_avvik.map((a) => a.parti_id),
					ingen_angrerett_ferskvare: krav.bekreft_ingen_angrerett_ferskvare,
				},
			});

			return jsonSvar({
				status: "fullfort",
				sesjons_id,
				ordre_id: ordreId,
				belop_brutto: belopBrutto,
				valuta: "NOK",
				/** Egen kvitteringslinje (WEB-T39-speil): kun > 0 ved aktivt
				 *  rund_opp-valg; beløpet rutes til stiftelse i RPC-en. */
				avrunding_til_stiftelse: avrunding,
				leveringsvalg: rad.leveringsvalg,
				hentepunkt: rad.hentepunkt,
				adresse: rad.adresse,
				linjer: ordrelinjer,
				bekreftelser: {
					betalingsplikt: { bekreftet: true, bekreftet_tid: bekreftetTid },
					uvanlig_mengde: quote.linjer
						.filter((l) => l.uvanlig_mengde)
						.map((l) => ({
							parti_id: l.parti_id,
							mengde: l.mengde,
							enhet: l.salgsenhet,
							bekreftet_tid: bekreftetTid,
						})),
					uvanlig_total: krav.bekreft_uvanlig_total
						? { ...krav.bekreft_uvanlig_total, bekreftet_tid: bekreftetTid }
						: null,
					avvik: krav.aksepter_avvik.map((a) => ({
						...a,
						akseptert_tid: bekreftetTid,
					})),
					ingen_angrerett_ferskvare: krav.bekreft_ingen_angrerett_ferskvare,
				},
				betaling: {
					referanse: reference,
					simulert: vippsModus() === "simulert",
				},
			});
		} catch (e) {
			auditLogg(fullmakt, "checkout_fullfor", "serverfeil", { sesjons_id });
			return serverFeil(e);
		}
	});
}
