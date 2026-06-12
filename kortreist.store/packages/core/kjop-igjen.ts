// kjop-igjen.ts (core-rot) — «kjøp igjen» gjenoppretter kurven fra en
// tidligere ordres varelinjer (WEB-T21, byggespec §5-W5/T21). Promotert fra
// apps/web/src/lib/kjop-igjen.ts (MOB-T12, spec/07 §P1b/§P6: kjerne-i-rot):
// regelen er plattformnøytral — klienten kommer inn som parameter (web:
// cookie-bundet server-klient; mobil: AsyncStorage-klient) og deles av alle
// skall. Kanal-transporten (route-handler på web, skjerm-handler på mobil)
// bor i skallene.
//
// Alt utledes av DB-rader under kjøperens RLS — kalleren peker bare på
// hvilken ordre (eierskapet avgjøres av RLS-policyen ordre_select_forbruker/
// ordrelinje_select_forbruker (0005): andres ordrer er usynlige og gir
// «ukjent», aldri en lekkasje).
//
//   1. Ordren må finnes under egen RLS (kanon §3 Ordrelinje: «forbruker ser
//      hele sin ordre», §14-R3).
//   2. Varelinjene (linjetype='vare', 0001-CHECK vare|levering|provisjon) er
//      reorder-grunnlaget — levering/provisjon er ordre-spesifikke tjeneste-
//      linjer og gjenoppstår i checkout, aldri her.
//   3. «Fortsatt på lager» = katalog-definisjonen (0006-policyen
//      parti_select_offentlig_katalog): status='pakket' og kjøpbar mengde > 0
//      — gjenbrukt via erTilgjengelig fra ./favoritt (én kilde, T22).
//      Filtreringen skjer eksplisitt i kode fordi en innlogget PRODUSENT også
//      ser egne ikke-kjøpbare partier via eier-RLS (parti_select_eier).
//   4. Tilgjengelige linjer legges i DB-kurven via den EKSISTERENDE RPC-en
//      legg_i_kurv (0013, summerer mengde per parti) med ordrelinjens mengde
//      — aldri klientside-reimplementasjon (byggespec §3/§10/F4). Utsolgte
//      hoppes over og telles ærlig; lagersjekken ved kjøp er fortsatt
//      reservasjonen i checkout (§14-R2), som for manuell kurv.

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./db.types";
import { erTilgjengelig } from "./favoritt";

type Klient = SupabaseClient<Database>;

/** Utfall av kjøp-igjen — tellingene er antall VARELINJER (ikke enheter). */
export type KjopIgjenUtfall =
	| { ok: true; lagt: number; utsolgt: number }
	| { ok: false; feil: "ukjent" | "tom" | "kurv"; lagt: number };

/**
 * Legg ordrens fortsatt tilgjengelige varelinjer i DB-kurven med samme
 * mengde som i ordren; utsolgte linjer hoppes over og telles.
 * `supabase` er kjøperens RLS-bundne klient — RLS avgjør synlighet.
 */
export async function kjopIgjen(
	supabase: Klient,
	ordreId: string,
): Promise<KjopIgjenUtfall> {
	// 1. Ordren under egen RLS — null dekker både «finnes ikke» og «ikke din».
	const ordreRes = await supabase
		.from("ordre")
		.select("id")
		.eq("id", ordreId)
		.maybeSingle();
	if (ordreRes.error || !ordreRes.data) {
		return { ok: false, feil: "ukjent", lagt: 0 };
	}

	// 2. Varelinjene i ordre-rekkefølge; samme parti i flere linjer summeres
	//    (legg_i_kurv summerer uansett — ett RPC-kall per parti er renere).
	const linjeRes = await supabase
		.from("ordrelinje")
		.select("parti_id, mengde")
		.eq("ordre_id", ordreId)
		.eq("linjetype", "vare")
		.not("parti_id", "is", null)
		.order("opprettet", { ascending: true });
	if (linjeRes.error) {
		return { ok: false, feil: "kurv", lagt: 0 };
	}
	const mengdePerParti = new Map<string, number>();
	for (const l of linjeRes.data ?? []) {
		if (!l.parti_id) continue;
		const mengde = Number(l.mengde);
		if (!Number.isFinite(mengde) || mengde <= 0) continue;
		mengdePerParti.set(
			l.parti_id,
			(mengdePerParti.get(l.parti_id) ?? 0) + mengde,
		);
	}
	if (mengdePerParti.size === 0) {
		return { ok: false, feil: "tom", lagt: 0 };
	}

	// 3. Tilgjengelighet fra faktiske parti-rader, filtrert med katalog-
	//    definisjonen (erTilgjengelig) — radene sesjonen ikke ser (utenfor
	//    katalog-RLS) er per definisjon utilgjengelige.
	const partiRes = await supabase
		.from("parti")
		.select("id, status, mengde_tilgjengelig, mengde_reservert")
		.in("id", [...mengdePerParti.keys()]);
	if (partiRes.error) {
		return { ok: false, feil: "kurv", lagt: 0 };
	}
	const tilgjengelige = new Set(
		(partiRes.data ?? []).filter(erTilgjengelig).map((p) => p.id),
	);

	// 4. legg_i_kurv-RPC (0013) per tilgjengelig linje, med ordrens mengde.
	let lagt = 0;
	let utsolgt = 0;
	for (const [partiId, mengde] of mengdePerParti) {
		if (!tilgjengelige.has(partiId)) {
			utsolgt += 1;
			continue;
		}
		const rpc = await supabase.rpc("legg_i_kurv", {
			p_parti_id: partiId,
			p_mengde: mengde,
		});
		if (rpc.error) {
			return { ok: false, feil: "kurv", lagt };
		}
		lagt += 1;
	}

	return { ok: true, lagt, utsolgt };
}
