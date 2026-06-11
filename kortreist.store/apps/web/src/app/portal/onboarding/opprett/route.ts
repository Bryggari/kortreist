// POST /portal/onboarding/opprett — WEB-T15: oppretter produsentprofil fra
// onboarding-skjemaet (§6.1 steg 4). Vanlig HTML-form-post (fungerer uten
// JavaScript); svaret er alltid 303 tilbake til /portal/onboarding
// (PRG-mønster — feilkode i query, oppslags-orgnr bevares så skjemaet
// re-rendres med Brreg-data).
//
// Skriveoperasjonen er identisk med mobil-onboardingens (apps/mobil/app/
// onboarding/index.tsx — to kanaler, samme base, kanon §18): RPC
// sett_min_rolle('produsent') (whitelistet, 0003) + insert i produsent med
// kategoriene i kvalitetsklasse_tillatelser (samme feltmapping som mobil),
// pluss web-stegets valgfrie reko_ring (§6.1 steg 3) og sted fra Brreg.
// KUN cookie-bundet anon-klient: RLS produsent_insert_eier (0002) garanterer
// bruker_id = egen bruker — web tilfører ingen tilgang utover appens RLS.
//
// Input valideres med zod (etablert bibliotek på ekstern grenseflate,
// regel 16): kategorier mot kanonisk KATEGORIER-whitelist (core/domene,
// driftsjekket mot pg_constraint i verify-WEB-T32). Forretningsregel fra
// mobil-pariteten: kjøtt og meieri krever Mattilsynet-flagget. Rolle settes
// FØRST ETTER all validering — avviste forsøk gir aldri produsentrolle.
//
// WEB-T42 (angrl. § 9 a (1) b, juridisk funn #15): egenerklæringen om
// næringsdrivende-status er OBLIGATORISK — uten avkrysning avvises POST-en
// (feil=naeringsdrivende) FØR rolle/insert, så verken produsentrolle eller
// rad oppstår. Ved suksess persisteres erklæringen i
// produsent.naeringsdrivende_erklaering (0028) som
// {bekreftet, tidsstempel (server-ISO), tekstversjon} — § 7 gir den
// næringsdrivende/markedsplassen bevisbyrden, så loggen må vise NÅR og
// HVILKEN ordlyd (NAERINGSDRIVENDE_ERKLAERING i core) som ble bekreftet.

import {
	KATEGORIER,
	NAERINGSDRIVENDE_ERKLAERING,
} from "@kortreist/core/domene";
import { cookies } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sammeOpphav } from "@/app/api/auth/opphav";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

/** Kategorier som krever Mattilsynet-registrering (mobil-paritet: kjøtt + meieri). */
const KREVER_MATTILSYN = new Set(["kjott", "meieri_ost"]);

const OpprettSkjema = z.object({
	orgnr: z.union([z.literal(""), z.string().regex(/^\d{9}$/)]),
	navn: z.string().trim().min(1).max(200),
	sted: z.string().trim().max(200),
	mattilsynet: z.boolean(),
	naeringsdrivende: z.boolean(),
	kategorier: z.array(z.enum(KATEGORIER)),
	rekoRing: z.string().trim().max(200),
});

export async function POST(request: NextRequest) {
	if (!sammeOpphav(request)) {
		return NextResponse.json({ feil: "Ugyldig opphav." }, { status: 403 });
	}

	let skjema: FormData;
	try {
		skjema = await request.formData();
	} catch {
		return tilbake(request, "", "validering");
	}

	const orgnr = String(skjema.get("orgnr") ?? "").replace(/\s+/g, "");
	const resultat = OpprettSkjema.safeParse({
		orgnr,
		navn: String(skjema.get("navn") ?? ""),
		sted: String(skjema.get("sted") ?? ""),
		mattilsynet: skjema.get("mattilsynet") !== null,
		naeringsdrivende: skjema.get("naeringsdrivende") !== null,
		kategorier: skjema.getAll("kategori").map(String),
		rekoRing: String(skjema.get("reko_ring") ?? ""),
	});
	if (!resultat.success) {
		const navnFeil = resultat.error.issues.some((i) => i.path[0] === "navn");
		// Ugyldig orgnr-format bevares ikke i retur-URL-en.
		const trygtOrgnr = /^\d{9}$/.test(orgnr) ? orgnr : "";
		return tilbake(request, trygtOrgnr, navnFeil ? "navn" : "validering");
	}
	const felter = resultat.data;

	// Forretningsregler (inline-feilkoder ved riktig felt i skjemaet).
	if (felter.kategorier.length === 0) {
		return tilbake(request, felter.orgnr, "kategori");
	}
	if (
		!felter.mattilsynet &&
		felter.kategorier.some((k) => KREVER_MATTILSYN.has(k))
	) {
		return tilbake(request, felter.orgnr, "mattilsynet");
	}
	// WEB-T42: uten egenerklæring opprettes verken rolle eller produsent-rad
	// (angrl. § 9 a (1) b — opplysningen til forbruker bygger på erklæringen).
	if (!felter.naeringsdrivende) {
		return tilbake(request, felter.orgnr, "naeringsdrivende");
	}

	// Identitet: innlogget kreves; produsentrolle kreves IKKE (man BLIR det her).
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();
	if (!user) {
		return NextResponse.redirect(new URL("/login", request.url), 303);
	}
	// bruker_select_self (0002): RLS gir kun egen rad (auto-opprettet av 0003).
	const brukerRes = await supabase.from("bruker").select("id").limit(1);
	const brukerId = brukerRes.data?.[0]?.id;
	if (brukerRes.error || !brukerId) {
		return tilbake(request, felter.orgnr, "lagring");
	}

	// Samme rekkefølge som mobil-onboardingen: rolle først, så profil.
	const rolle = await supabase.rpc("sett_min_rolle", {
		ny_rolle: "produsent",
	});
	if (rolle.error) {
		return tilbake(request, felter.orgnr, "rolle");
	}

	const insert = await supabase.from("produsent").insert({
		bruker_id: brukerId,
		orgnr: felter.orgnr || null,
		navn: felter.navn,
		sted: felter.sted || null,
		mattilsynet_registrert: felter.mattilsynet,
		kvalitetsklasse_tillatelser: [...felter.kategorier],
		reko_ring: felter.rekoRing || null,
		status: "aktiv",
		// WEB-T42 (0028): logget egenerklæring — servertidsstempel + hvilken
		// kanoniske ordlyd (versjon) produsenten bekreftet. Når dette feltet
		// er satt, viser katalog/varekort «(næringsdrivende)» (§ 9 a (1) b).
		naeringsdrivende_erklaering: {
			bekreftet: true,
			tidsstempel: new Date().toISOString(),
			tekstversjon: NAERINGSDRIVENDE_ERKLAERING.versjon,
		},
	});
	if (insert.error) {
		return tilbake(request, felter.orgnr, "lagring");
	}

	return NextResponse.redirect(
		new URL("/portal/onboarding?ferdig=1", request.url),
		303,
	);
}

/** PRG-redirect tilbake til skjemaet med feilkode (+ orgnr så Brreg-fyllet består). */
function tilbake(request: NextRequest, orgnr: string, feilkode: string) {
	const url = new URL("/portal/onboarding", request.url);
	if (orgnr) url.searchParams.set("orgnr", orgnr);
	url.searchParams.set("feil", feilkode);
	return NextResponse.redirect(url, 303);
}
