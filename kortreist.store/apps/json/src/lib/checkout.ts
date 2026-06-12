// checkout.ts — ACP-checkout-sesjonen som TYNN FASADE over brukerens
// kurv-rad (WEB-T49; spec/06 §M6 + spec/07 §P10.3 [LÅST]): sesjons_id ==
// kurv_id; linjene ER kurv.linjer; checkout-input persisteres på kurv-
// kolonnene leveringsvalg/hentepunkt/adresse (samme som web POST
// /api/vipps/start); totaler REKOMPUTERES alltid fra kurven via core
// (utkastFraCheckoutLinjer → byggOrdreUtkast). Ordren oppstår KUN i
// DB-RPC-en ordre_betalt_hendelse_b — ingen konkurrerende ordre-sannhet,
// og cross-channel-handoff (app/web leser samme kurv) er trivielt.
//
// ALLE skriv går via EKSISTERENDE RPC (F4-forbudet): legg_i_kurv (0013),
// oppdater_kurv_mengde / fjern_fra_kurv (0010), reserver_for_kurv (0006),
// ordre_betalt_hendelse_b (0007/0030/0031). Ingen ny atomisk logikk her.

import {
	type AgentQuote,
	byggAgentQuote,
	type PrisbarLinje,
} from "@kortreist/core/agent/handel";
import type { Database, Json } from "@kortreist/core/db.types";
import type { KurvLinje } from "@kortreist/core/domene";
import {
	berikMinKurv,
	erUtsolgtFeil,
	type KurvVisningslinje,
	lesKurvLinjer,
	type MinKurv,
} from "@kortreist/core/kurv";
import {
	erGyldigHenteSlot,
	gyldigeHenteSlots,
	type HenteSlot,
	henteSlotEtikett,
	hentestederFra,
	tilCheckoutLinjer,
} from "@kortreist/core/ordre";
import type { SupabaseClient } from "@supabase/supabase-js";

type Klient = SupabaseClient<Database>;

export type KurvRad = {
	id: string;
	status: string;
	linjer: KurvLinje[];
	leveringsvalg: "henting" | "levering";
	hentepunkt: string | null;
	adresse: string | null;
};

/** Les sesjonens kurv-rad under brukerens RLS — null = finnes ikke ELLER
 *  tilhører en annen bruker (RLS-skjult; ingen eksistenslekkasje). */
export async function hentKurvRad(
	sb: Klient,
	kurvId: string,
): Promise<KurvRad | null> {
	const res = await sb
		.from("kurv")
		.select("id, status, linjer, leveringsvalg, hentepunkt, adresse")
		.eq("id", kurvId)
		.maybeSingle();
	if (res.error) {
		throw new Error(`Kunne ikke lese sesjonen: ${res.error.message}`);
	}
	if (!res.data) return null;
	return {
		id: res.data.id,
		status: res.data.status,
		linjer: lesKurvLinjer(res.data.linjer),
		leveringsvalg:
			res.data.leveringsvalg === "levering" ? "levering" : "henting",
		hentepunkt: res.data.hentepunkt ?? null,
		adresse: res.data.adresse ?? null,
	};
}

/** Brukerens åpne kurv (eldste), som web/mobil — eller null. */
export async function hentAapenKurv(sb: Klient): Promise<KurvRad | null> {
	const res = await sb
		.from("kurv")
		.select("id, status, linjer, leveringsvalg, hentepunkt, adresse")
		.eq("status", "åpen")
		.order("opprettet", { ascending: true })
		.limit(1)
		.maybeSingle();
	if (res.error) {
		throw new Error(`Kunne ikke lese kurven: ${res.error.message}`);
	}
	if (!res.data) return null;
	return {
		id: res.data.id,
		status: res.data.status,
		linjer: lesKurvLinjer(res.data.linjer),
		leveringsvalg:
			res.data.leveringsvalg === "levering" ? "levering" : "henting",
		hentepunkt: res.data.hentepunkt ?? null,
		adresse: res.data.adresse ?? null,
	};
}

// ------------------------------------------------------------------
// SET-semantikk for linjer (idempotent på datanivå): ønsket mengde per
// parti settes — finnes linjen brukes oppdater_kurv_mengde, ellers
// legg_i_kurv; mengde 0 fjerner. Dobbel/parallell opprett gir samme
// slutt-tilstand.
// ------------------------------------------------------------------

export type SettLinjerUtfall =
	| { ok: true; kurvId: string }
	| { ok: false; feilet: { parti_id: string; melding: string }[] };

export async function settLinjer(
	sb: Klient,
	eksisterende: KurvRad | null,
	onskede: readonly KurvLinje[],
): Promise<SettLinjerUtfall> {
	let kurvId = eksisterende?.id ?? null;
	const naavaerende = new Map(
		(eksisterende?.linjer ?? []).map((l) => [l.parti_id, l.mengde]),
	);
	const feilet: { parti_id: string; melding: string }[] = [];

	for (const linje of onskede) {
		const har = kurvId ? (naavaerende.get(linje.parti_id) ?? 0) : 0;
		if (linje.mengde === har && linje.mengde > 0) continue;

		if (linje.mengde <= 0) {
			if (kurvId && har > 0) {
				const res = await sb.rpc("fjern_fra_kurv", {
					p_kurv_id: kurvId,
					p_parti_id: linje.parti_id,
				});
				if (res.error) {
					feilet.push({ parti_id: linje.parti_id, melding: res.error.message });
				} else {
					naavaerende.delete(linje.parti_id);
				}
			}
			continue;
		}

		if (kurvId && har > 0) {
			const res = await sb.rpc("oppdater_kurv_mengde", {
				p_kurv_id: kurvId,
				p_parti_id: linje.parti_id,
				p_ny_mengde: linje.mengde,
			});
			if (res.error) {
				feilet.push({ parti_id: linje.parti_id, melding: res.error.message });
			} else {
				naavaerende.set(linje.parti_id, linje.mengde);
			}
		} else {
			// legg_i_kurv summerer på eksisterende linje (0013) — her er linjen
			// bekreftet fraværende, så resultatet er SET. Oppretter også åpen
			// kurv hvis ingen finnes.
			const res = await sb.rpc("legg_i_kurv", {
				p_parti_id: linje.parti_id,
				p_mengde: linje.mengde,
			});
			if (res.error) {
				feilet.push({ parti_id: linje.parti_id, melding: res.error.message });
			} else {
				const data = res.data as { kurv_id?: string } | null;
				if (data && typeof data.kurv_id === "string") kurvId = data.kurv_id;
				naavaerende.set(linje.parti_id, linje.mengde);
			}
		}
	}

	if (feilet.length > 0) return { ok: false, feilet };
	if (!kurvId) {
		// Ingen linjer ført inn (alle 0) og ingen kurv fra før — det er ikke en
		// sesjon å snakke om.
		return { ok: false, feilet: [{ parti_id: "", melding: "tom" }] };
	}
	return { ok: true, kurvId };
}

// ------------------------------------------------------------------
// Reservasjon (§14-R2: reserver_for_kurv per linje, rad-lås + TTL) —
// samme regel som web-kurvens «Reserver og gå til kassen»: linjer der
// egen aktiv reservasjon allerede dekker ønsket mengde hoppes over
// (0006-semantikken teller egen reservasjon i ledig-sjekken).
// ------------------------------------------------------------------

export type ReservasjonsResultat = {
	utsolgte: string[];
	feilet: string[];
};

export async function reserverSesjonslinjer(
	sb: Klient,
	kurvId: string,
	linjer: readonly KurvLinje[],
): Promise<ReservasjonsResultat> {
	const resvRes = await sb
		.from("reservasjon")
		.select("parti_id, mengde, utloper_tid, status")
		.eq("kurv_id", kurvId)
		.eq("status", "aktiv");
	const naa = Date.now();
	const egne = new Map<string, number>();
	if (!resvRes.error) {
		for (const r of resvRes.data ?? []) {
			if (new Date(r.utloper_tid).getTime() > naa) {
				egne.set(r.parti_id, Number(r.mengde));
			}
		}
	}

	const utsolgte: string[] = [];
	const feilet: string[] = [];
	for (const linje of linjer) {
		if ((egne.get(linje.parti_id) ?? 0) >= linje.mengde) continue;
		const res = await sb.rpc("reserver_for_kurv", {
			p_kurv_id: kurvId,
			p_parti_id: linje.parti_id,
			p_mengde: linje.mengde,
		});
		if (res.error) {
			if (erUtsolgtFeil(res.error.message)) utsolgte.push(linje.parti_id);
			else feilet.push(linje.parti_id);
		}
	}
	return { utsolgte, feilet };
}

// ------------------------------------------------------------------
// Sesjonstilstand — alt rekomputert fra kurven + core (aldri lagrede
// totaler). Ærlig tredeling av linjene (samme som web-kurven).
// ------------------------------------------------------------------

export type SesjonsTilstand = {
	sesjons_id: string;
	status: "apen" | "fullfort";
	ordre_id: string | null;
	linjer: AgentQuote["linjer"];
	/** Egen aktiv reservasjon holder hele restmengden — utenfor katalog-
	 *  RLS, kan ikke prises akkurat nå (web-paritet, ærlig tilstand). */
	linjer_reservert_av_deg: {
		parti_id: string;
		mengde: number;
		utloper_tid: string;
	}[];
	/** Tapt race / ikke lenger i katalogen. */
	linjer_utilgjengelige: { parti_id: string; mengde: number }[];
	totaler: AgentQuote["totaler"];
	leveringsvalg: "henting" | "levering";
	hentepunkt: string | null;
	adresse: string | null;
	/** Gyldige hentesteder utledet av kurvens faktiske linjer (server-
	 *  sannhet) — tillatte verdier for oppdater.hentested. */
	hentesteder: string[];
	/** Gyldige hente-slots (id + etikett) — tillatte verdier for
	 *  oppdater.hente_slot. */
	hente_slots: HenteSlot[];
	reservasjon_utloper: string | null;
	paakrevde_bekreftelser_ved_fullforing: AgentQuote["paakrevde_bekreftelser_ved_fullforing"];
};

export async function byggSesjonsTilstand(
	sb: Klient,
	rad: KurvRad,
): Promise<SesjonsTilstand> {
	// Fullført sesjon: kurv.status='bestilt' → ordren er sannheten.
	if (rad.status === "bestilt") {
		const ordre = await sb
			.from("ordre")
			.select("id")
			.eq("kurv_id", rad.id)
			.eq("status", "betalt")
			.order("opprettet", { ascending: true })
			.limit(1)
			.maybeSingle();
		return {
			sesjons_id: rad.id,
			status: "fullfort",
			ordre_id: !ordre.error && ordre.data ? ordre.data.id : null,
			linjer: [],
			linjer_reservert_av_deg: [],
			linjer_utilgjengelige: [],
			totaler: {
				sum_varer_inkl_mva: 0,
				leveringsgebyr_inkl_mva: 0,
				mva_total: 0,
				total_inkl_mva: 0,
				avrunding_til_stiftelse: 0,
				valuta: "NOK",
			},
			leveringsvalg: rad.leveringsvalg,
			hentepunkt: rad.hentepunkt,
			adresse: rad.adresse,
			hentesteder: [],
			hente_slots: [],
			reservasjon_utloper: null,
			paakrevde_bekreftelser_ved_fullforing: {
				bekreft_betalingsplikt: true,
				bekreft_uvanlig_mengde: [],
				aksepter_avvik: [],
				bekreft_ingen_angrerett_ferskvare: false,
				bekreft_uvanlig_total: null,
			},
		};
	}

	const minKurv: MinKurv = { kurvId: rad.id, linjer: rad.linjer };
	const visning: KurvVisningslinje[] = await berikMinKurv(sb, minKurv);

	const prisbare: PrisbarLinje[] = visning.flatMap((l) =>
		l.slag === "tilgjengelig" ? [{ beriket: l.beriket, mengde: l.mengde }] : [],
	);
	const quote = byggAgentQuote(prisbare, rad.leveringsvalg);

	const reservertAvDeg = visning.flatMap((l) =>
		l.slag === "reservert"
			? [{ parti_id: l.parti_id, mengde: l.mengde, utloper_tid: l.utloperTid }]
			: [],
	);
	const utilgjengelige = visning.flatMap((l) =>
		l.slag === "utsolgt" ? [{ parti_id: l.parti_id, mengde: l.mengde }] : [],
	);

	// Reservasjonsfrist: første utløp blant egne aktive (som beginOrder).
	const resvRes = await sb
		.from("reservasjon")
		.select("utloper_tid")
		.eq("kurv_id", rad.id)
		.eq("status", "aktiv")
		.order("utloper_tid", { ascending: true })
		.limit(1)
		.maybeSingle();
	const reservasjonUtloper =
		!resvRes.error && resvRes.data ? resvRes.data.utloper_tid : null;

	return {
		sesjons_id: rad.id,
		status: "apen",
		ordre_id: null,
		linjer: quote.linjer,
		linjer_reservert_av_deg: reservertAvDeg,
		linjer_utilgjengelige: utilgjengelige,
		totaler: quote.totaler,
		leveringsvalg: rad.leveringsvalg,
		hentepunkt: rad.hentepunkt,
		adresse: rad.adresse,
		hentesteder: hentestederFra(tilCheckoutLinjer(visning)).map((h) => h.navn),
		hente_slots: gyldigeHenteSlots(),
		reservasjon_utloper: reservasjonUtloper,
		paakrevde_bekreftelser_ved_fullforing:
			quote.paakrevde_bekreftelser_ved_fullforing,
	};
}

// ------------------------------------------------------------------
// Leverings-/hentevalg — validert mot server-sannheten og persistert på
// kurv-raden (eier-RLS), nøyaktig som web /api/vipps/start.
// ------------------------------------------------------------------

export type LeveringsInput = {
	leveringsvalg?: "henting" | "levering";
	hentested?: string;
	hente_slot?: string;
	adresse?: string;
};

export type LeveringsUtfall =
	| { ok: true }
	| {
			ok: false;
			feil: string;
			melding: string;
			remediation: string;
			detaljer: Record<string, unknown>;
	  };

export async function oppdaterLevering(
	sb: Klient,
	rad: KurvRad,
	input: LeveringsInput,
	visning: KurvVisningslinje[],
): Promise<LeveringsUtfall> {
	const leveringsvalg = input.leveringsvalg ?? rad.leveringsvalg;
	let hentepunkt: string | null = rad.hentepunkt;
	let adresse: string | null = rad.adresse;

	if (leveringsvalg === "henting") {
		adresse = null;
		const gyldige = hentestederFra(tilCheckoutLinjer(visning)).map(
			(h) => h.navn,
		);
		if (input.hentested !== undefined) {
			if (!gyldige.includes(input.hentested)) {
				return {
					ok: false,
					feil: "ugyldig_hentested",
					melding: `«${input.hentested}» er ikke et hentested for varene i denne sesjonen.`,
					remediation:
						"Velg et hentested fra gyldige_hentesteder (utledet av varene i sesjonen) og send oppdateringen på nytt.",
					detaljer: { gyldige_hentesteder: gyldige },
				};
			}
			let slotEtikett: string | null = null;
			if (input.hente_slot !== undefined) {
				if (!erGyldigHenteSlot(input.hente_slot)) {
					return {
						ok: false,
						feil: "ugyldig_hente_slot",
						melding: `Hentetiden «${input.hente_slot}» er ikke tilgjengelig.`,
						remediation:
							"Velg en hente_slot-id fra gyldige_hente_slots og send oppdateringen på nytt.",
						detaljer: { gyldige_hente_slots: gyldigeHenteSlots() },
					};
				}
				slotEtikett = henteSlotEtikett(input.hente_slot);
			}
			hentepunkt = slotEtikett
				? `${input.hentested} — ${slotEtikett}`
				: input.hentested;
		}
	} else {
		if (input.adresse !== undefined) {
			const a = input.adresse.trim();
			if (a.length < 5 || !/\b\d{4}\b/.test(a)) {
				return {
					ok: false,
					feil: "ugyldig_adresse",
					melding:
						"Leveringsadressen må være minst 5 tegn og inneholde 4-sifret postnummer.",
					remediation:
						"Send oppdateringen på nytt med adresse på formen «Gateadresse 1, 3256 Larvik».",
					detaljer: {},
				};
			}
			adresse = a;
		}
		hentepunkt = null;
	}

	const oppdatering = await sb
		.from("kurv")
		.update({ leveringsvalg, hentepunkt, adresse })
		.eq("id", rad.id);
	if (oppdatering.error) {
		throw new Error(
			`Kunne ikke lagre leveringsvalg: ${oppdatering.error.message}`,
		);
	}
	return { ok: true };
}

// ------------------------------------------------------------------
// Betalbart beløp i heltall øre — NØYAKTIG samme tap-frie heltalls-
// aritmetikk som web /api/vipps/start og DB-RPC-en (0007): sum(pris ×
// mengde) i tusendels-øre, + gebyr, ceil til hele kroner ved rund-opp,
// ellers numeric(12,2)-half-up. Endres formelen i web/RPC, MÅ denne
// speilingen endres (samme konvensjon som verify-speilinger).
// ------------------------------------------------------------------

export function tilHeltall(
	verdi: number,
	faktor: number,
	felt: string,
): number {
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

export function betalbartOreFra(
	linjer: readonly { pris_grunnlag: number; mengde: number }[],
	gebyrKroner: number,
	rundOpp: boolean,
): number {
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
	sumTusendelsOre += tilHeltall(gebyrKroner, 100, "leveringsgebyr") * 1000;

	if (rundOpp) {
		const rest = sumTusendelsOre % 100_000;
		const heleKroner = (sumTusendelsOre - rest) / 100_000 + (rest > 0 ? 1 : 0);
		return heleKroner * 100;
	}
	const rest = sumTusendelsOre % 1000;
	return (sumTusendelsOre - rest) / 1000 + (rest >= 500 ? 1 : 0);
}

/** Defensiv lesing av RPC-kvitteringen (samme prinsipp som web/retur). */
export function lesRpcKvittering(
	data: unknown,
): { ordreId: string; belopBrutto: number; avrunding: number } | null {
	if (typeof data !== "object" || data === null || Array.isArray(data)) {
		return null;
	}
	const o = data as { [felt: string]: Json | undefined };
	if (typeof o.ordre_id !== "string") return null;
	const belop = Number(o.belop_brutto);
	if (!Number.isFinite(belop)) return null;
	return {
		ordreId: o.ordre_id,
		belopBrutto: belop,
		avrunding: Number(o.avrunding_til_stiftelse ?? 0) || 0,
	};
}
