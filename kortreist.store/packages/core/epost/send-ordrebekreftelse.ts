// epost/send-ordrebekreftelse.ts — WEB-T43, promotert til core-rot i
// MOB-T13 (§P6, MOB-T12-mønsteret): send ordrebekreftelse på VARIG MEDIUM
// (angrl. § 18) for en betalt ordre. ÉN felles motor for ALLE kanaler —
// implementasjonen er flyttet VERBATIM fra apps/web/src/lib/
// ordrebekreftelse.ts (som nå er ren re-eksport). Koblingspunkter:
//   1. web /api/vipps/retur (primær — rett etter vellykket ordre_betalt-RPC)
//   2. web POST /api/ordre/bekreftelse (idempotent re-trigger/sikkerhetsnett)
//   3. mobil /ordre/[id] (MOB-T13: appen utløser SAMME funksjon idempotent
//      under kjøperens RLS-sesjon — mobil-checkout kaller DB-RPC-en direkte
//      uten web-API, så ordresiden er appens sikkerhetsnett-koblingspunkt).
// Idempotens på tvers av kanaler OG prosesser eies av DB: epost_utboks unik
// (ordre_id, type) (0029) — dobbel/parallell trigger gir alltid ÉN melding.
//
// Flyten (alt under KJØPERENS RLS — eier-formen fra 0029, ingen service-
// nøkkel i web, jf. R-W1):
//   1. Les ordre/ordrelinje/kurv-radene (T13-lesemønsteret) + produktnavn
//      via mine_ordrelinje_produkter (0029 — katalog-RLS kan skjule utsolgte
//      partier, men § 8 a krever varenavn i bekreftelsen) + produsentnavn
//      via produsent_katalog (0023).
//   2. Bygg meldingen med byggOrdrebekreftelse (ren funksjon i core/epost) —
//      ALLE beløp er DB-radenes tall i heltall øre, aldri estimert, og
//      kjeden varer + gebyr + avrunding == belop_brutto verifiseres før
//      sending (samme tap-frie disiplin som /api/vipps/start).
//   3. Send bak adapter-grensesnittet (hentEpostAdapter — simulert til ekte
//      EU/EØS-leverandør er valgt, se core/epost/type.ts).
//   4. Persistér meldingen i epost_utboks: unik (ordre_id, type) er
//      idempotens-vakten PÅ TVERS AV PROSESSER — kode 23505 betyr at
//      bekreftelsen alt finnes (dobbel trigger → én melding, angrl. § 18).
//
// Mottaker: den autentiserte kjøperens e-post fra Supabase-sesjonen
// (auth.users.email) — bruker-tabellen har ingen e-postkolonne (0001), og
// kontaktfeltet i checkout-skjemaet persisteres ikke (T11 skriver ingen
// rader). Sesjonens adresse er den eneste verifiserte adressen vi har.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../db.types";
import { hentEpostAdapter } from "./adapter";
import {
	byggOrdrebekreftelse,
	type OrdrebekreftelseVare,
} from "./ordrebekreftelse";
import { EPOST_TYPE_ORDREBEKREFTELSE } from "./type";

/** Ordre-statuser der bekreftelse skal kunne sendes: betalt og senere
 *  (§ 18: «senest på leveringstidspunktet» — re-trigger etter plukk/levering
 *  skal reparere en manglende bekreftelse, aldri nekte den). */
const BEKREFTBARE_STATUSER = new Set([
	"betalt",
	"plukket",
	"levert",
	"bekreftet",
]);

export type BekreftelseUtfall =
	| { status: "sendt"; mottaker: string }
	| { status: "allerede_sendt" }
	| { status: "ukjent_ordre" }
	| { status: "ikke_betalt" }
	| { status: "mangler_epost" }
	| { status: "feil" };

/** numeric-verdi fra DB → heltall i `faktor`-deler (øre/tusendeler), tap-fritt
 *  (samme kontrakt som /api/vipps/start — flyttallsdrift er feil, ikke støy). */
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

/**
 * Send (idempotent) ordrebekreftelsen for `ordreId` til den innloggede
 * kjøperen. RLS gjør andres/ukjente ordrer usynlige → "ukjent_ordre"
 * (samme ingen-lekkasje-prinsipp som /ordre/[id]).
 */
export async function sendOrdrebekreftelse(
	supabase: SupabaseClient<Database>,
	ordreId: string,
): Promise<BekreftelseUtfall> {
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) return { status: "ukjent_ordre" };
	const kjoperEpost = user.email ?? "";
	if (!kjoperEpost) return { status: "mangler_epost" };

	// ---------- 1. DB-radene under kjøperens RLS (T13-lesemønsteret) ----------
	const [ordreRes, linjeRes, brukerRes, produktRes] = await Promise.all([
		supabase
			.from("ordre")
			.select(
				"id, status, belop_brutto, leveringsgebyr, avrunding_til_stiftelse, kurv_id, opprettet",
			)
			.eq("id", ordreId)
			.maybeSingle(),
		supabase
			.from("ordrelinje")
			.select(
				"id, parti_id, produsent_id, linjetype, mengde, enhetspris, mva_sats, selger_av_rekord, angrerett_status",
			)
			.eq("ordre_id", ordreId)
			.order("opprettet", { ascending: true }),
		supabase.from("bruker").select("id").eq("auth_user_id", user.id).single(),
		supabase.rpc("mine_ordrelinje_produkter", { p_ordre_id: ordreId }),
	]);

	const ordre = ordreRes.error ? null : ordreRes.data;
	if (!ordre) return { status: "ukjent_ordre" };

	// KJØPER-eierskap, ikke bare synlighet: en produsent med linjer i ordren
	// ser ordre-raden via ordre_select_produsent (0005) — men bekreftelsen
	// tilhører KJØPEREN. Kurv-raden er kun synlig for kjøperen (mine_kurv_ids)
	// → usynlig kurv = ikke din bekreftelse = samme 404 som ukjent ordre
	// (ingen lekkasje, samme prinsipp som /ordre/[id]).
	if (!ordre.kurv_id) return { status: "ukjent_ordre" };
	const kurvRes = await supabase
		.from("kurv")
		.select("leveringsvalg, hentepunkt, adresse")
		.eq("id", ordre.kurv_id)
		.maybeSingle();
	const kurv = kurvRes.error ? null : kurvRes.data;
	if (!kurv) return { status: "ukjent_ordre" };

	if (!BEKREFTBARE_STATUSER.has(ordre.status)) {
		return { status: "ikke_betalt" };
	}
	if (brukerRes.error || !brukerRes.data) {
		console.error(
			"[ordrebekreftelse] fant ikke bruker-raden:",
			brukerRes.error?.message,
		);
		return { status: "feil" };
	}

	try {
		const linjer = linjeRes.error ? [] : (linjeRes.data ?? []);
		const vareLinjer = linjer.filter((l) => l.linjetype === "vare");
		if (vareLinjer.length === 0) {
			throw new Error("ordren har ingen varelinjer");
		}

		// Produktnavn per ordrelinje (0029-RPC) — § 8 a krever varenavn.
		const produktPerLinje = new Map(
			(produktRes.error ? [] : (produktRes.data ?? [])).map((p) => [
				p.ordrelinje_id,
				p,
			]),
		);

		// Betaling + produsentnavn (kurv-raden er allerede lest — eierskapet).
		const produsentIder = [
			...new Set(
				vareLinjer
					.map((l) => l.produsent_id)
					.filter((p): p is string => p !== null),
			),
		];
		const [betalingRes, produsentRes] = await Promise.all([
			supabase
				.from("betaling")
				.select("metode")
				.eq("ordre_id", ordreId)
				.maybeSingle(),
			produsentIder.length > 0
				? supabase
						.from("produsent_katalog")
						.select("id, navn, sted")
						.in("id", produsentIder)
				: Promise.resolve(null),
		]);

		const leveringsvalg =
			kurv.leveringsvalg === "levering" ? "levering" : "henting";
		const produsentPerId = new Map(
			(produsentRes && !produsentRes.error ? (produsentRes.data ?? []) : [])
				.filter((p): p is { id: string; navn: string; sted: string | null } =>
					Boolean(p.id && p.navn),
				)
				.map((p) => [p.id, p]),
		);

		// ---------- 2. tallfest varelinjene tap-fritt (heltall øre) ----------
		const varer: OrdrebekreftelseVare[] = vareLinjer.map((l) => {
			const produkt = produktPerLinje.get(l.id);
			if (!produkt?.produkt_navn) {
				// § 8 a: uten varenavn er bekreftelsen ufullstendig — ærlig feil
				// fremfor «Vare» (0029-RPC-en skal alltid treffe egne linjer).
				throw new Error(`produktnavn mangler for ordrelinje ${l.id}`);
			}
			const enhetsprisOre = tilHeltall(Number(l.enhetspris), 100, "enhetspris");
			const mengdeTusendeler = tilHeltall(Number(l.mengde), 1000, "mengde");
			const linjeTusendelsOre = enhetsprisOre * mengdeTusendeler;
			if (!Number.isSafeInteger(linjeTusendelsOre)) {
				throw new Error("linjebeløp utenfor trygt heltallsområde");
			}
			// numeric(12,2)-koersjon som Postgres: half-up på øre-nivå.
			const rest = linjeTusendelsOre % 1000;
			const linjeBelopOre =
				(linjeTusendelsOre - rest) / 1000 + (rest >= 500 ? 1 : 0);

			const selgerAvRekord =
				l.selger_av_rekord === "kortreist" ? "kortreist" : "produsent";
			let selgerNavn = "Kortreist";
			if (selgerAvRekord === "produsent") {
				const produsent = l.produsent_id
					? produsentPerId.get(l.produsent_id)
					: undefined;
				if (!produsent) {
					// § 8 d / vilkår pkt. 2: selger per linje er obligatorisk.
					throw new Error(`produsentnavn mangler for ordrelinje ${l.id}`);
				}
				selgerNavn = produsent.sted
					? `${produsent.navn} (${produsent.sted})`
					: produsent.navn;
			}

			// WEB-T35: den LOGGEDE statusen fra ordrelinje-raden (0030) — det
			// kjøperen aksepterte. Ukjent/null (historisk rad) → null, aldri
			// en re-avledet/gjettet status i bekreftelsen.
			const angrerett =
				l.angrerett_status === "unntatt_ferskvare" ||
				l.angrerett_status === "angrerett_14_dager"
					? l.angrerett_status
					: null;

			return {
				ordrelinjeId: l.id,
				produktNavn: produkt.produkt_navn,
				enhet: produkt.enhet ?? null,
				mengde: Number(l.mengde),
				enhetsprisOre,
				linjeBelopOre,
				mvaProsent: Math.round(Number(l.mva_sats) * 100),
				selgerNavn,
				selgerAvRekord,
				angrerett,
			};
		});

		// ---------- 3. beløpskjeden mot ordre-raden (aldri estimert) ----------
		const totalBruttoOre = tilHeltall(
			Number(ordre.belop_brutto),
			100,
			"belop_brutto",
		);
		const leveringsgebyrOre = tilHeltall(
			Number(ordre.leveringsgebyr),
			100,
			"leveringsgebyr",
		);
		const avrundingTilStiftelseOre = tilHeltall(
			Number(ordre.avrunding_til_stiftelse),
			100,
			"avrunding_til_stiftelse",
		);
		const sumVarerOre = varer.reduce((sum, v) => sum + v.linjeBelopOre, 0);
		if (
			sumVarerOre + leveringsgebyrOre + avrundingTilStiftelseOre !==
			totalBruttoOre
		) {
			throw new Error(
				`beløpsavvik: varer ${sumVarerOre} + gebyr ${leveringsgebyrOre} + avrunding ${avrundingTilStiftelseOre} != brutto ${totalBruttoOre} øre`,
			);
		}

		const betaling = betalingRes.error ? null : betalingRes.data;

		// ---------- 4. bygg meldingen (ren funksjon, core/epost) ----------
		const melding = byggOrdrebekreftelse({
			ordreId: ordre.id,
			bestiltTidspunkt: ordre.opprettet,
			kjoperEpost,
			varer,
			leveringsgebyrOre,
			avrundingTilStiftelseOre,
			totalBruttoOre,
			betalingsmetode: betaling?.metode ?? "vipps",
			leveringsvalg,
			hentepunkt: kurv.hentepunkt ?? null,
			adresse: kurv.adresse ?? null,
		});

		// ---------- 5. send bak adapteret (idempotensnøkkel per ordre+type) ----------
		const adapter = hentEpostAdapter();
		const kvittering = await adapter.sendEpost(
			{
				til: kjoperEpost,
				emne: melding.emne,
				tekst: melding.tekst,
				html: melding.html,
			},
			`${EPOST_TYPE_ORDREBEKREFTELSE}-${ordre.id}`,
		);

		// ---------- 6. persistér i utboksen — unik-vakten avgjør ----------
		const insert = await supabase.from("epost_utboks").insert({
			ordre_id: ordre.id,
			type: EPOST_TYPE_ORDREBEKREFTELSE,
			bruker_id: brukerRes.data.id,
			mottaker: kjoperEpost,
			emne: melding.emne,
			innhold_tekst: melding.tekst,
			innhold_html: melding.html,
			adapter_status: kvittering.status,
			adapter_melding_id: kvittering.meldingsId,
		});
		if (insert.error) {
			if (insert.error.code === "23505") {
				// Idempotens-vakten (0029): bekreftelsen finnes alt — dobbel/
				// parallell trigger gir én melding (angrl. § 18).
				return { status: "allerede_sendt" };
			}
			throw new Error(`utboks-insert: ${insert.error.message}`);
		}

		return { status: "sendt", mottaker: kjoperEpost };
	} catch (feil) {
		// Detaljer kun til serverlogg (R-W1) — kalleren får en ærlig feilstatus.
		console.error(
			"[ordrebekreftelse] sending feilet:",
			feil instanceof Error ? feil.message : String(feil),
		);
		return { status: "feil" };
	}
}
