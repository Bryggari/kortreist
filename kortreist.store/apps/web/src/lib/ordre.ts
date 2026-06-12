// ordre.ts (web-kanal) — WEB-T11/MOB-T01: beginOrder-ordreutkast (§4.4/§7).
// Selve ordreutkast-beregningen (utkastFraCheckoutLinjer → core
// byggOrdreUtkast) og hente-slots er promotert til core-rot
// (@kortreist/core/ordre, spec/07 §P1b/§P6: kjerne-i-rot) og re-eksporteres
// her. Denne fila beholder web-kanalens grenseflate: zod-validert
// checkout-input (Regel 16 — samme skjema i klient-skjemaet og POST
// /api/ordre) og beginOrder, som leser DB-kurven under brukerens RLS og
// bygger utkastet med core-kontrakten.
//
// KUN pris-FORHÅNDSVISNING fra DB-rader lest under RLS (§18.1.4): selve
// ordren/betalingen opprettes av DB-RPC-en ordre_betalt_hendelse_b i
// betalingssteget (WEB-T12). Gjest-flyt (§8.1/§4.4): skjemaet krever ALDRI
// konto-opprettelse eller Vipps Login. Aldri estimerte beløp: linjer som
// ikke kan prises fra DB-rader avvises eksplisitt.

import type { Database } from "@kortreist/core/db.types";
import {
	type CheckoutLinje,
	erGyldigHenteSlot,
	type HenteSlot,
	henteSlotEtikett,
	hentestederFra,
	type TerskelKrav,
	terskelKravFor,
	tilCheckoutLinjer,
	utkastFraCheckoutLinjer,
} from "@kortreist/core/ordre";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { OrdreUtkast } from "@/lib/domene";
import { berikMinKurv, hentMinKurv } from "@/lib/kurv";

// Hente-slots fra core-rot — samme web-importflate som før (tsc uendret).
export {
	erGyldigHenteSlot,
	gyldigeHenteSlots,
	type HenteSlot,
	henteSlotEtikett,
} from "@kortreist/core/ordre";

type Klient = SupabaseClient<Database>;

// ------------------------------------------------------------------
// Checkout-input (zod) — delt mellom klient-skjemaet og POST /api/ordre.
// ------------------------------------------------------------------

const TELEFON_REGEX = /^(\+47)?\d{8}$/;

export const CheckoutInputSkjema = z
	.object({
		navn: z
			.string("Skriv inn fullt navn.")
			.trim()
			.min(2, "Skriv inn fullt navn.")
			.max(120, "Navnet er for langt."),
		epost: z
			.email("Skriv inn en gyldig e-postadresse.")
			.max(254, "E-postadressen er for lang."),
		telefon: z
			.string("Skriv inn et norsk mobilnummer (8 siffer).")
			.transform((s) => s.replace(/\s/g, ""))
			.pipe(
				z
					.string()
					.regex(TELEFON_REGEX, "Skriv inn et norsk mobilnummer (8 siffer)."),
			),
		leveringsvalg: z.enum(
			["henting", "levering"],
			"Velg henting eller levering.",
		),
		hentested: z.string().trim().max(200).optional(),
		hente_slot: z.string().trim().max(40).optional(),
		adresse: z.string().trim().max(200).optional(),
		/**
		 * WEB-T38 (fkjl. § 15 (2)): parti-id-er der kjøperen UTTRYKKELIG har
		 * akseptert det opplyste avviket (per-vare-kontrollen i kassen — aldri
		 * en samlet boks, aldri generelle vilkår). Kun id-ene sendes; selve
		 * avvikssteksten er alltid server-avledet fra DB-radene. Avviksklasse-
		 * linjer uten aksept avvises i beginOrder (avvik_ikke_akseptert).
		 */
		aksepterte_avvik: z.array(z.uuid()).max(200).optional(),
		/**
		 * WEB-T37 (ehandelsloven § 11 d / vilkår § 6): parti-id-er der kjøperen
		 * EKSPLISITT har bekreftet en mengde over terskelen («Du bestiller 50 kg
		 * gulrot — bekreft»). Kun id-ene sendes; mengde/enhet/varesum som logges
		 * er alltid server-avledet fra DB-kurven. Utløste linjer uten
		 * bekreftelse avvises i beginOrder (terskel_ikke_bekreftet).
		 */
		terskel_bekreftede_linjer: z.array(z.uuid()).max(200).optional(),
		/** WEB-T37: eksplisitt bekreftelse av varesum over total-terskelen. */
		terskel_total_bekreftet: z.boolean().optional(),
	})
	.superRefine((d, ctx) => {
		if (d.leveringsvalg === "henting") {
			if (!d.hentested) {
				ctx.addIssue({
					code: "custom",
					path: ["hentested"],
					message: "Velg hvor du vil hente varene.",
				});
			}
			if (!d.hente_slot) {
				ctx.addIssue({
					code: "custom",
					path: ["hente_slot"],
					message: "Velg hentetid.",
				});
			} else if (!erGyldigHenteSlot(d.hente_slot)) {
				ctx.addIssue({
					code: "custom",
					path: ["hente_slot"],
					message: "Hentetiden er ikke lenger tilgjengelig — velg på nytt.",
				});
			}
		} else {
			if (!d.adresse || d.adresse.length < 5) {
				ctx.addIssue({
					code: "custom",
					path: ["adresse"],
					message: "Skriv inn leveringsadresse.",
				});
			} else if (!/\b\d{4}\b/.test(d.adresse)) {
				ctx.addIssue({
					code: "custom",
					path: ["adresse"],
					message: "Ta med 4-sifret postnummer i adressen.",
				});
			}
		}
	});

export type CheckoutInput = z.infer<typeof CheckoutInputSkjema>;

/** Feltnavn → første feilmelding (inline-visning ved feltet). */
export type CheckoutFeltFeil = Partial<
	Record<
		"navn" | "epost" | "telefon" | "hentested" | "hente_slot" | "adresse",
		string
	>
>;

export type CheckoutValidering =
	| { ok: true; input: CheckoutInput }
	| { ok: false; felter: CheckoutFeltFeil };

/** Valider rå kandidat (klient-skjema eller API-body) → typet input/feltfeil. */
export function validerCheckoutInput(kandidat: unknown): CheckoutValidering {
	const resultat = CheckoutInputSkjema.safeParse(kandidat);
	if (resultat.success) return { ok: true, input: resultat.data };
	const felter: CheckoutFeltFeil = {};
	for (const issue of resultat.error.issues) {
		const felt = issue.path[0];
		if (typeof felt === "string" && !(felt in felter)) {
			(felter as Record<string, string>)[felt] = issue.message;
		}
	}
	return { ok: false, felter };
}

// ------------------------------------------------------------------
// beginOrder — ordreutkastet (§7-kontrakten) fra DB-kurven.
// ------------------------------------------------------------------

/** Ordreutkast-responsen (§7): per ordrelinje selger_av_rekord + mva_sats +
 *  linjebeløp ligger i utkast.linjer; totalpris = sum per kontrakt. */
export type OrdreUtkastRespons = {
	status: "utkast_klart";
	kurv_id: string;
	kontakt: { navn: string; epost: string; telefon: string };
	leveringsvalg: "henting" | "levering";
	hentested: string | null;
	hente_slot: HenteSlot | null;
	adresse: string | null;
	/** ISO-tidspunkt da første aktive reservasjon utløper (TTL §14-R2). */
	reservasjon_utloper: string | null;
	/** WEB-T38: server-bekreftede parti-id-er med uttrykkelig akseptert
	 *  avvik (fkjl. § 15 (2)) — bæres videre til /api/vipps/start, som
	 *  persisterer aksepten på kurv-raden før betaling. */
	aksepterte_avvik: string[];
	/** WEB-T37 (ehl. § 11 d): server-bekreftet terskel-tilstand — utløste
	 *  linjer (parti-id-er) og om totalen er over terskel. Bæres videre til
	 *  /api/vipps/start, som persisterer bekreftelsen på kurv-raden (med
	 *  server-avledet mengde/varesum + tidsstempel) før betaling. */
	terskel_bekreftelse: { linjer: string[]; total: boolean };
	utkast: OrdreUtkast;
};

export type BeginOrderResultat =
	| OrdreUtkastRespons
	| { status: "uinnlogget" }
	| { status: "validering"; felter: CheckoutFeltFeil }
	| { status: "tom_kurv" }
	| {
			/** Kurven har linjer som ikke kan prises fra DB-rader (utsolgt, eller
			 *  parti utenfor katalog-RLS) — utkastet avvises i stedet for å
			 *  estimere beløp (aldri estimerte priser i kontrakten). */
			status: "linjer_utilgjengelige";
			utsolgte: string[];
			reserverte_uprisbare: string[];
	  }
	| {
			/** WEB-T38 (fkjl. § 15 (2)): kurven har avviksklasse-linjer (B/E)
			 *  der det opplyste avviket IKKE er uttrykkelig akseptert per vare
			 *  — utkastet avvises. Klasse A-linjer utløser aldri dette. */
			status: "avvik_ikke_akseptert";
			mangler: { parti_id: string; produkt_navn: string; avvik: string }[];
	  }
	| {
			/** WEB-T37 (ehl. § 11 d / vilkår § 6): kurven har mengde over
			 *  terskel (per vare og/eller varesum) som IKKE er eksplisitt
			 *  bekreftet — utkastet avvises. Under terskel utløses dette aldri
			 *  (flyten er uendret). Bekreftelse, ikke salgsblokkering. */
			status: "terskel_ikke_bekreftet";
			mangler: TerskelKrav;
	  };

/**
 * beginOrder: les DB-kurven under brukerens RLS, valider checkout-input og
 * bygg ordreutkastet med core-kontrakten. Skriver INGENTING — T12 kobler
 * Vipps-redirect/Hendelse B på samme vei.
 */
export async function beginOrder(
	supabase: Klient,
	kandidat: unknown,
): Promise<BeginOrderResultat> {
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) return { status: "uinnlogget" };

	const validering = validerCheckoutInput(kandidat);
	if (!validering.ok)
		return { status: "validering", felter: validering.felter };
	const input = validering.input;

	const kurv = await hentMinKurv(supabase);
	if (!kurv || kurv.linjer.length === 0) return { status: "tom_kurv" };

	const visning = await berikMinKurv(supabase, kurv);
	const utsolgte = visning
		.filter((l) => l.slag === "utsolgt")
		.map((l) => l.parti_id);
	const reserverteUprisbare = visning
		.filter((l) => l.slag === "reservert")
		.map((l) => l.parti_id);
	const linjer: CheckoutLinje[] = tilCheckoutLinjer(visning);
	if (
		utsolgte.length > 0 ||
		reserverteUprisbare.length > 0 ||
		linjer.length === 0
	) {
		return {
			status: "linjer_utilgjengelige",
			utsolgte,
			reserverte_uprisbare: reserverteUprisbare,
		};
	}

	// WEB-T38 (fkjl. § 15 (2) — «uttrykkelig og særskilt aksepterte dette
	// avviket»): hver avviksklasse-linje (B/E — avvik avledet av DB-raden i
	// core) MÅ være uttrykkelig akseptert per vare. Generelle vilkår er ikke
	// nok (N2/funn #17). Klasse A-linjer har avvik=null og passerer uendret.
	const aksepterte = new Set(input.aksepterte_avvik ?? []);
	const manglerAksept = linjer.flatMap((l) =>
		typeof l.avvik === "string" && !aksepterte.has(l.parti_id)
			? [{ parti_id: l.parti_id, produkt_navn: l.produkt_navn, avvik: l.avvik }]
			: [],
	);
	if (manglerAksept.length > 0) {
		return { status: "avvik_ikke_akseptert", mangler: manglerAksept };
	}

	// Per-linje-kontrakten (§7) — alle beløp fra DB-radene lest over.
	const utkast = utkastFraCheckoutLinjer(linjer, input.leveringsvalg);

	// WEB-T37 (ehandelsloven § 11 d / vilkår § 6 — «For uvanlig store mengder
	// ber vi deg bekrefte særskilt før kjøpet gjennomføres»): mengde over
	// terskel (per vare og/eller varesum, core-regelen terskelKravFor på
	// DB-kurvens linjer) MÅ være eksplisitt bekreftet. Under terskel kreves
	// ingenting — flyten er uendret. Bindings-bevis, ikke samtykke-banner.
	const terskelKrav = terskelKravFor(linjer, utkast.sum_varer_inkl_mva);
	const bekreftedeLinjer = new Set(input.terskel_bekreftede_linjer ?? []);
	const manglerTerskelLinjer = terskelKrav.linjer.filter(
		(t) => !bekreftedeLinjer.has(t.parti_id),
	);
	const manglerTerskelTotal =
		terskelKrav.total !== null && input.terskel_total_bekreftet !== true;
	if (manglerTerskelLinjer.length > 0 || manglerTerskelTotal) {
		return {
			status: "terskel_ikke_bekreftet",
			mangler: {
				linjer: manglerTerskelLinjer,
				total: manglerTerskelTotal ? terskelKrav.total : null,
			},
		};
	}

	// Hentested må være ett av kurvens faktiske hentesteder (server-sannhet).
	let hentested: string | null = null;
	if (input.leveringsvalg === "henting") {
		const gyldige = hentestederFra(linjer).map((h) => h.navn);
		if (!input.hentested || !gyldige.includes(input.hentested)) {
			return {
				status: "validering",
				felter: { hentested: "Velg et hentested for varene i kurven." },
			};
		}
		hentested = input.hentested;
	}

	// Reservasjonsfrist (egne aktive reservasjoner, RLS 0006): første utløp.
	const resvRes = await supabase
		.from("reservasjon")
		.select("utloper_tid")
		.eq("kurv_id", kurv.kurvId)
		.eq("status", "aktiv")
		.order("utloper_tid", { ascending: true })
		.limit(1)
		.maybeSingle();
	const reservasjonUtloper =
		!resvRes.error && resvRes.data ? resvRes.data.utloper_tid : null;

	return {
		status: "utkast_klart",
		kurv_id: kurv.kurvId,
		kontakt: {
			navn: input.navn,
			epost: input.epost,
			telefon: input.telefon,
		},
		leveringsvalg: input.leveringsvalg,
		hentested,
		hente_slot:
			input.leveringsvalg === "henting" && input.hente_slot
				? {
						id: input.hente_slot,
						etikett: henteSlotEtikett(input.hente_slot) ?? input.hente_slot,
					}
				: null,
		adresse:
			input.leveringsvalg === "levering" ? (input.adresse ?? null) : null,
		reservasjon_utloper: reservasjonUtloper,
		// Server-bekreftet: nøyaktig de avvikslinjene som ER akseptert (alle,
		// ellers hadde utkastet vært avvist over) — klienten bærer settet
		// videre til betalingsstarten.
		aksepterte_avvik: linjer
			.filter((l) => typeof l.avvik === "string")
			.map((l) => l.parti_id),
		// Server-bekreftet terskel-tilstand (WEB-T37): nøyaktig de utløste
		// linjene og total-flagget som ER bekreftet (alle, ellers hadde
		// utkastet vært avvist over) — bæres videre til betalingsstarten.
		terskel_bekreftelse: {
			linjer: terskelKrav.linjer.map((t) => t.parti_id),
			total: terskelKrav.total !== null,
		},
		utkast,
	};
}
