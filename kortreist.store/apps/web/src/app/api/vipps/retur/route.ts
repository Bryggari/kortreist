// GET /api/vipps/retur — WEB-T12: landing for Vipps-redirecten (§3, R-W3).
// Dokumentert disiplin (kildeforankring i vipps/type.ts): redirecten kan
// komme i annen sesjon/nettleser eller utebli — derfor verifiseres
// betalingstilstanden ALLTID server-side via adapterets getPayment før noe
// skjer («implement polling-based result handling from a value in the
// redirect URL»). Kurv-konteksten leses fra betalingens metadata (satt av
// /api/vipps/start) — aldri fra manipulerbare URL-parametre.
//
// Ordren settes betalt av DB-RPC-en ordre_betalt_hendelse_b (0007) — ÉN
// transaksjon som oppretter ordre + ordrelinjer + betaling + salgsbilag,
// konverterer reservasjoner og fanger frivillig avrunding → stiftelse
// (§14-R6: samme transaksjon, adskilt kolonne — ikke Kortreist-inntekt).
//
// ORDREBEKREFTELSE PÅ VARIG MEDIUM (WEB-T43, angrl. § 18): når ordren ER
// betalt (vellykket RPC — og ved replay, som selvreparasjon hvis en
// tidligere prosess krasjet før sending) sendes bekreftelsen via
// lib/ordrebekreftelse. Utboksens unik-constraint (0029) gjør sendingen
// idempotent på tvers av prosesser; en feilet bekreftelse velter ALDRI
// betalingslandingen (POST /api/ordre/bekreftelse er re-trigger).
//
// IDEMPOTENS (dobbel/parallell redirect → nøyaktig én betalt ordre), tre lag:
//   1. Samme prosess, parallelt: promise-kart per referanse (globalThis) —
//      andre kall venter på samme fullføring i stedet for å starte en ny.
//   2. Replay etter fullføring: RPC-vakten «Kurv allerede bestilt» treffer,
//      og den eksisterende ordren slås opp via kurv_id (egen ordre, RLS).
//   3. På tvers av prosesser: samme RPC-vakt — men 0007 låser ikke kurv-raden
//      (ingen FOR UPDATE), så et ekte flerprosess-race er en kjent
//      base-begrensning (rapportert som avvik; web kjører én prosess nå).

import { hentVippsAdapter } from "@kortreist/core/vipps";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { sendOrdrebekreftelse } from "@/lib/ordrebekreftelse";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

const REFERANSE_REGEX = /^[a-zA-Z0-9-]{8,64}$/;
const UUID_REGEX =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type FullforingsUtfall =
	| { ok: true; ordreId: string }
	| { ok: false; feilkode: string };

// Promise-kart per referanse — globalThis-symbol av samme grunn som
// adapterlageret: én instans uansett rute-bundling/HMR.
const KART_NOKKEL = Symbol.for("kortreist.vipps.retur.fullforinger");
function hentFullforinger(): Map<string, Promise<FullforingsUtfall>> {
	const global = globalThis as {
		[KART_NOKKEL]?: Map<string, Promise<FullforingsUtfall>>;
	};
	if (!global[KART_NOKKEL]) {
		global[KART_NOKKEL] = new Map();
	}
	return global[KART_NOKKEL];
}

/** Defensiv lesing av RPC-kvitteringen (samme prinsipp som lib/kurv). */
function lesRpcKvittering(
	data: unknown,
): { ordreId: string; belopBrutto: number } | null {
	if (typeof data !== "object" || data === null || Array.isArray(data)) {
		return null;
	}
	const o = data as { [felt: string]: unknown };
	if (typeof o.ordre_id !== "string") return null;
	const belop = Number(o.belop_brutto);
	if (!Number.isFinite(belop)) return null;
	return { ordreId: o.ordre_id, belopBrutto: belop };
}

export async function GET(request: NextRequest) {
	const tilRetur = (sti: string) =>
		NextResponse.redirect(new URL(sti, request.url), 303);

	const reference = request.nextUrl.searchParams.get("reference") ?? "";
	if (!REFERANSE_REGEX.test(reference)) {
		return tilRetur("/checkout/retur?feil=ukjent");
	}

	// ---------- 1. autoritativ betalingstilstand fra adapteret ----------
	const adapter = hentVippsAdapter();
	let betaling: Awaited<ReturnType<typeof adapter.getPayment>>;
	try {
		betaling = await adapter.getPayment(reference);
	} catch {
		return tilRetur("/checkout/retur?feil=ukjent");
	}
	if (betaling.state !== "AUTHORIZED") {
		// ABORTED/EXPIRED/TERMINATED (eller CREATED uten godkjenning):
		// ingen penger autorisert — ærlig avbrutt-tilstand, ingen ordre.
		return tilRetur("/checkout/retur?feil=avbrutt");
	}

	const kurvId = betaling.metadata?.kurv_id ?? "";
	const gebyrKroner = Number(betaling.metadata?.leveringsgebyr ?? Number.NaN);
	// WEB-T39 (mfl. § 11 (4)): rund-opp er KUN sann ved eksplisitt «1» fra
	// metadataen /api/vipps/start skrev etter aktivt opt-in — manglende/annen
	// verdi er false, og p_avrund_oppover sendes alltid eksplisitt til RPC-en
	// (aldri RPC-default): ingen tilleggsbetaling uten uttrykkelig samtykke.
	const rundOpp = betaling.metadata?.rund_opp === "1";
	if (
		!UUID_REGEX.test(kurvId) ||
		!Number.isFinite(gebyrKroner) ||
		gebyrKroner < 0
	) {
		return tilRetur("/checkout/retur?feil=ukjent");
	}

	// ---------- 2. eierens sesjon (RPC-en håndhever eierskapet i DB) ----------
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		return tilRetur("/checkout/retur?feil=sesjon");
	}

	// ---------- 3. idempotent fullføring (ett løp per referanse) ----------
	// Bekreftelse på varig medium (WEB-T43, angrl. § 18): sendes når ordren
	// ER betalt. Idempotent via utboksens unik-constraint (0029) — og en
	// feilet bekreftelse velter aldri betalingslandingen (logg + re-trigger).
	const sendBekreftelseFor = async (ordreId: string): Promise<void> => {
		const bekreftelse = await sendOrdrebekreftelse(supabase, ordreId);
		if (
			bekreftelse.status !== "sendt" &&
			bekreftelse.status !== "allerede_sendt"
		) {
			console.error(
				`[vipps/retur] ordrebekreftelse ikke sendt (${bekreftelse.status}) for ordre ${ordreId} — re-trigger: POST /api/ordre/bekreftelse`,
			);
		}
	};

	const fullforinger = hentFullforinger();
	let lop = fullforinger.get(reference);
	if (!lop) {
		lop = (async (): Promise<FullforingsUtfall> => {
			const rpc = await supabase.rpc("ordre_betalt_hendelse_b", {
				p_kurv_id: kurvId,
				p_vipps_ref: reference,
				p_leveringsgebyr: gebyrKroner,
				p_avrund_oppover: rundOpp,
			});

			if (rpc.error) {
				const melding = rpc.error.message || "";
				if (melding.includes("Kurv allerede bestilt")) {
					// Replay: ordren finnes alt — slå den opp (RLS: egen ordre).
					const eksisterende = await supabase
						.from("ordre")
						.select("id")
						.eq("kurv_id", kurvId)
						.eq("status", "betalt")
						.order("opprettet", { ascending: true })
						.limit(1)
						.maybeSingle();
					if (!eksisterende.error && eksisterende.data) {
						// Selvreparasjon: manglet bekreftelsen (krasj/feil i et
						// tidligere løp), sendes den nå — ellers no-op (23505).
						await sendBekreftelseFor(eksisterende.data.id);
						return { ok: true, ordreId: eksisterende.data.id };
					}
					return { ok: false, feilkode: "teknisk" };
				}
				if (melding.includes("Ikke eier av kurv")) {
					return { ok: false, feilkode: "sesjon" };
				}
				console.error("[vipps/retur] ordre_betalt_hendelse_b:", melding);
				return { ok: false, feilkode: "teknisk" };
			}

			const kvittering = lesRpcKvittering(rpc.data);
			if (!kvittering) {
				console.error("[vipps/retur] uleselig RPC-kvittering");
				return { ok: false, feilkode: "teknisk" };
			}

			// Integritet: DB-ordrens kroner × 100 skal være NØYAKTIG det
			// autoriserte øre-beløpet (heltall) — ellers er noe alvorlig galt.
			const dbOre = Math.round(kvittering.belopBrutto * 100);
			if (
				Math.abs(kvittering.belopBrutto * 100 - dbOre) > 1e-6 ||
				dbOre !== betaling.amount.value
			) {
				console.error(
					`[vipps/retur] beløpsavvik: DB ${kvittering.belopBrutto} kr (${dbOre} øre) != autorisert ${betaling.amount.value} øre for ${reference}`,
				);
				return { ok: false, feilkode: "belop" };
			}

			// Capture av hele det autoriserte beløpet (Idempotency-Key påkrevd
			// per dok). Ordren er allerede atomisk betalt i DB — capture-feil
			// logges, men ruller ikke tilbake DB-tilstanden.
			try {
				await adapter.capturePayment(
					reference,
					{ modificationAmount: betaling.amount },
					`capture-${reference}`.slice(0, 50),
				);
			} catch (feil) {
				console.error(
					"[vipps/retur] capture feilet:",
					feil instanceof Error ? feil.message : String(feil),
				);
			}

			// Ordren er betalt — send bekreftelsen på varig medium (§ 18).
			await sendBekreftelseFor(kvittering.ordreId);

			return { ok: true, ordreId: kvittering.ordreId };
		})();
		fullforinger.set(reference, lop);
		// Mislykkede løp skal kunne prøves på nytt — fjern dem fra kartet.
		void lop.then((utfall) => {
			if (!utfall.ok) {
				fullforinger.delete(reference);
			}
		});
	}

	const utfall = await lop;
	if (!utfall.ok) {
		return tilRetur(`/checkout/retur?feil=${utfall.feilkode}`);
	}
	return tilRetur(
		`/checkout/retur?ordre=${encodeURIComponent(utfall.ordreId)}`,
	);
}
