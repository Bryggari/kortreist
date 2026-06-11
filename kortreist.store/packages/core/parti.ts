// parti.ts (core-rot) — WEB-T16: Hendelse A (pakk→signer). Promotert fra
// apps/web/src/lib/parti.ts (MOB-T01, spec/07 §P1b/§P6: kjerne-i-rot) —
// klienten kommer inn som parameter, så alle tre skall deler samme vei.
//
// Kanon §4 (RETTET v2)/§14-R1: Hendelse A er ÉN atomisk DB-transaksjon som
// oppretter parti + sporingspost + merking + HACCP-loggpost + salgsbilag-mal —
// alt eller full rollback. AL logikk bor i den eksisterende RPC-en
// `pakk_signer_hendelse_a_v2` (supabase/migrations/0011, som kaller 0004 i
// samme transaksjon). Web tilfører INGEN ny pakk/signer-logikk — kun:
//   1. kall til RPC-en med cookie-bundet anon-klient (RLS-paritet med appen,
//      samme kallmønster som apps/mobil/app/bonde/parti/ny.tsx),
//   2. QR-determinisme-sjekk mot @kortreist/core/qr (§14-R1: QR avledes
//      deterministisk av sporings_id — ingen ekstern tjeneste, mobil-paritet),
//   3. tilbakelesing av de 5 artefaktene under eier-RLS for kvitteringen
//      (parti_select_eier/sporingspost_select_eier/haccp_select_eier/0002 +
//      salgsbilag_select_produsent_mal/0004).
//
// Eksterne sideeffekter er forbudt i transaksjonen (§14-R1) — denne modulen
// gjør ingen fetch/upload; QR-URL-en avledes lokalt.

import type { Database, Json, Tables } from "./db.types";
// Hendelse A-kontrakten (0004:179) bruker kortreist.app-avledningen i
// @kortreist/core/qr (samme som mobil-kanalen) — IKKE web-flatens
// sporingUrl (core/web/qr, kortreist.store) som er butikkens egen QR-flate.
import { qrUrlFraSporingsId } from "./qr";
import type { SupabaseClient } from "@supabase/supabase-js";

type Klient = SupabaseClient<Database>;

/** Rad-fasong for parti-selecten med nestet produkt (repo-mønster: kast fra
 *  PostgREST-svaret, jf. packages/core/web/db.ts og portal/vakt.ts). */
type PartiKvitteringRad = Pick<
	Tables<"parti">,
	| "id"
	| "sporings_id"
	| "status"
	| "kvalitetsklasse"
	| "mengde_tilgjengelig"
	| "pris_grunnlag"
	| "holdbarhet"
	| "hoste_pakkedato"
	| "merking_navn"
	| "merking_produsent"
	| "merking_opphav"
> & { produkt: Pick<Tables<"produkt">, "navn" | "enhet"> | null };

// ------------------------------------------------------------------
// Inndata/utdata for RPC-kallet
// ------------------------------------------------------------------

/** Web tilbyr klasse 1/2 (§6.2); A/B/E er app-kanalens utvidelse (0009). */
export type WebKvalitetsklasse = "1_kurant" | "2_ukurant";
export type TempSone = "ambient" | "kjøl" | "frys";

export type PakkSignerFelter = {
	produktId: string;
	kvalitetsklasse: WebKvalitetsklasse;
	/** Mengde tilgjengelig i produktets enhet (> 0). */
	mengde: number;
	/** Pris-grunnlag i NOK per enhet, eks. mva (> 0). */
	prisGrunnlag: number;
	/** Holdbar til (YYYY-MM-DD). */
	holdbarhet: string;
	tempSone: TempSone;
	/** Valgfri signatur (navn/initialer) på HACCP-posten. */
	signatur?: string;
};

/** RPC-svaret fra 0004/0011 (json_build_object, 0004:181-188). */
export type HendelseAKvittering = {
	partiId: string;
	sporingsId: string;
	sporingspostId: string;
	haccpId: string;
	salgsbilagId: string;
	qrUrl: string;
};

/** PRG-feilkoder for /portal/parti/ny (?feil=…). */
export type PakkSignerFeilkode = "produkt" | "eier" | "verdier" | "qr" | "rpc";

export type PakkSignerResultat =
	| { ok: true; kvittering: HendelseAKvittering }
	| { ok: false; feilkode: PakkSignerFeilkode };

/** RPC-feilmelding → PRG-feilkode (samme oversettelser som mobil-kanalen). */
export function oversettRpcFeil(melding: string): PakkSignerFeilkode {
	const lav = melding.toLowerCase();
	if (lav.includes("ikke eier av produkt")) return "eier";
	if (lav.includes("row-level security") || lav.includes("rls")) return "eier";
	if (lav.includes("produkt finnes ikke")) return "produkt";
	if (lav.includes("produsent finnes ikke")) return "produkt";
	if (
		lav.includes("check constraint") ||
		lav.includes("invalid input") ||
		lav.includes("numeric") ||
		lav.includes("date/time")
	) {
		return "verdier";
	}
	return "rpc";
}

/** Defensiv parsing av RPC-json — aldri stol blindt på fasongen. */
function lesKvittering(data: Json): HendelseAKvittering | null {
	if (typeof data !== "object" || data === null || Array.isArray(data)) {
		return null;
	}
	const felt = (n: string): string | null => {
		const v = (data as Record<string, Json | undefined>)[n];
		return typeof v === "string" && v.length > 0 ? v : null;
	};
	const partiId = felt("parti_id");
	const sporingsId = felt("sporings_id");
	const sporingspostId = felt("sporingspost_id");
	const haccpId = felt("haccp_id");
	const salgsbilagId = felt("salgsbilag_id");
	const qrUrl = felt("qr_url");
	if (
		!partiId ||
		!sporingsId ||
		!sporingspostId ||
		!haccpId ||
		!salgsbilagId ||
		!qrUrl
	) {
		return null;
	}
	return { partiId, sporingsId, sporingspostId, haccpId, salgsbilagId, qrUrl };
}

/**
 * Hendelse A fra web: kaller den eksisterende atomiske RPC-en og verifiserer
 * QR-determinismen (server-URL == klient-avledet URL fra sporings_id —
 * mobil-paritet). selger_av_rekord er 'produsent' for bondens egne partier
 * (§3/§7; 'kortreist' er prinsipal-sporet for ukurant kjøpt på spread og
 * settes aldri fra denne flaten).
 */
export async function pakkSignerHendelseA(
	supabase: Klient,
	felter: PakkSignerFelter,
): Promise<PakkSignerResultat> {
	const signatur = felter.signatur?.trim();
	const { data, error } = await supabase.rpc("pakk_signer_hendelse_a_v2", {
		p_produkt_id: felter.produktId,
		p_kvalitetsklasse: felter.kvalitetsklasse,
		p_mengde_tilgjengelig: felter.mengde,
		p_selger_av_rekord: "produsent",
		p_holdbarhet: felter.holdbarhet,
		p_pris_grunnlag: felter.prisGrunnlag,
		p_temp_sone: felter.tempSone,
		// Utelatt nøkkel = SQL-default null (samme semantikk som mobil).
		p_signatur: signatur ? signatur : undefined,
	});
	if (error) {
		return { ok: false, feilkode: oversettRpcFeil(error.message) };
	}
	const kvittering = lesKvittering(data);
	if (!kvittering) {
		return { ok: false, feilkode: "rpc" };
	}
	// §14-R1: QR-URL skal være deterministisk avledet av sporings_id. Avvik →
	// stol ikke på svaret (mobil-paritet: «ikke skann denne koden»).
	try {
		if (qrUrlFraSporingsId(kvittering.sporingsId) !== kvittering.qrUrl) {
			return { ok: false, feilkode: "qr" };
		}
	} catch {
		return { ok: false, feilkode: "qr" };
	}
	return { ok: true, kvittering };
}

// ------------------------------------------------------------------
// Kvittering: tilbakelesing av de 5 artefaktene under eier-RLS
// ------------------------------------------------------------------

export type HendelseAArtefakter = {
	/** Artefakt 1 — parti i katalogen. */
	parti: {
		id: string;
		sporingsId: string;
		status: string;
		kvalitetsklasse: string;
		mengdeTilgjengelig: number;
		prisGrunnlag: number | null;
		holdbarhet: string | null;
		hostePakkedato: string | null;
		produktNavn: string;
		enhet: string;
	};
	/** Artefakt 2 — sporingspost (chain-of-custody, sekvens 1). */
	sporingspost: {
		id: string;
		sekvens: number;
		hendelse: string;
		tidServer: string;
		qrRef: string | null;
	};
	/** Artefakt 3 — lovpålagt merking (felter på partiet, §4/§5). */
	merking: {
		navn: string | null;
		produsent: string | null;
		opphav: string | null;
	};
	/** Artefakt 4 — HACCP-loggpost (kjøl-sone + tid + signatur). */
	haccp: {
		id: string;
		tempSone: string;
		tidsstempel: string;
		signatur: string | null;
	};
	/** Artefakt 5 — salgsbilag-MAL (ikke endelig bilag — det er Hendelse B). */
	bilagMal: {
		id: string;
		utsteder: string;
		mvaSats: number | null;
		generert: string;
	};
	/** Deterministisk QR-URL avledet av sporings_id (§14-R1). */
	qrUrl: string;
};

/** linjer-jsonb (0004:167-173) → mva-sats for vare-linjen, ellers null. */
function mvaSatsFraLinjer(linjer: Json): number | null {
	if (!Array.isArray(linjer) || linjer.length === 0) return null;
	const linje = linjer[0];
	if (typeof linje !== "object" || linje === null || Array.isArray(linje)) {
		return null;
	}
	const sats = (linje as Record<string, Json | undefined>).mva_sats;
	return typeof sats === "number" ? sats : null;
}

/**
 * Les de 5 Hendelse A-artefaktene for ett parti under eier-RLS. Returnerer
 * null hvis noe mangler eller ikke er lesbart for innlogget bruker —
 * atomisiteten (§4) garanterer at et ekte Hendelse A-parti alltid har alle.
 */
export async function hentHendelseAArtefakter(
	supabase: Klient,
	partiId: string,
): Promise<HendelseAArtefakter | null> {
	const [partiRes, sporRes, haccpRes, bilagRes] = await Promise.all([
		supabase
			.from("parti")
			.select(
				"id, sporings_id, status, kvalitetsklasse, mengde_tilgjengelig, " +
					"pris_grunnlag, holdbarhet, hoste_pakkedato, " +
					"merking_navn, merking_produsent, merking_opphav, " +
					"produkt(navn, enhet)",
			)
			.eq("id", partiId)
			.maybeSingle(),
		supabase
			.from("sporingspost")
			.select("id, sekvens, hendelse, tid_server, qr_ref")
			.eq("parti_id", partiId)
			.eq("sekvens", 1)
			.maybeSingle(),
		supabase
			.from("haccp")
			.select("id, temp_sone, tidsstempel, signatur")
			.eq("parti_id", partiId)
			.order("tidsstempel", { ascending: true })
			.limit(1)
			.maybeSingle(),
		supabase
			.from("salgsbilag")
			.select("id, utsteder, linjer, generert_tidspunkt")
			.eq("parti_id", partiId)
			.eq("er_mal", true)
			.order("generert_tidspunkt", { ascending: true })
			.limit(1)
			.maybeSingle(),
	]);
	if (partiRes.error) {
		throw new Error(`Kunne ikke lese parti: ${partiRes.error.message}`);
	}
	if (sporRes.error) {
		throw new Error(`Kunne ikke lese sporingspost: ${sporRes.error.message}`);
	}
	if (haccpRes.error) {
		throw new Error(`Kunne ikke lese HACCP: ${haccpRes.error.message}`);
	}
	if (bilagRes.error) {
		throw new Error(`Kunne ikke lese salgsbilag: ${bilagRes.error.message}`);
	}
	const parti = partiRes.data as PartiKvitteringRad | null;
	const spor = sporRes.data;
	const haccp = haccpRes.data;
	const bilag = bilagRes.data;
	if (!parti || !spor || !haccp || !bilag) return null;

	let qrUrl: string;
	try {
		qrUrl = qrUrlFraSporingsId(parti.sporings_id);
	} catch {
		// Ugyldig sporings_id-format — vis aldri en gjettet QR-URL.
		return null;
	}

	return {
		parti: {
			id: parti.id,
			sporingsId: parti.sporings_id,
			status: parti.status,
			kvalitetsklasse: parti.kvalitetsklasse,
			mengdeTilgjengelig: parti.mengde_tilgjengelig,
			prisGrunnlag: parti.pris_grunnlag,
			holdbarhet: parti.holdbarhet,
			hostePakkedato: parti.hoste_pakkedato,
			produktNavn: parti.produkt?.navn ?? "",
			enhet: parti.produkt?.enhet ?? "",
		},
		sporingspost: {
			id: spor.id,
			sekvens: spor.sekvens,
			hendelse: spor.hendelse,
			tidServer: spor.tid_server,
			qrRef: spor.qr_ref,
		},
		merking: {
			navn: parti.merking_navn,
			produsent: parti.merking_produsent,
			opphav: parti.merking_opphav,
		},
		haccp: {
			id: haccp.id,
			tempSone: haccp.temp_sone,
			tidsstempel: haccp.tidsstempel,
			signatur: haccp.signatur,
		},
		bilagMal: {
			id: bilag.id,
			utsteder: bilag.utsteder,
			mvaSats: mvaSatsFraLinjer(bilag.linjer),
			generert: bilag.generert_tidspunkt,
		},
		qrUrl,
	};
}
