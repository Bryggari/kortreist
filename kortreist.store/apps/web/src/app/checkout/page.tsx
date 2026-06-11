// /checkout — WEB-T11: kassen leser DB-KURVEN server-side (samme RLS-vei som
// /kurv, T10) og rendrer ett-kolonnes checkout: 5–6 felt (hardt tak 8),
// inline-validering, totalpris (vare + ev. levering + mva) FØR betalings-
// steget, hentevalg (hentested + slot + kart) eller levering (§8.1/§4.4).
//
// Gjest-flyt default: DB-kurven/reservasjonen krever sesjon (T10-fundamentet),
// men skjemaet krever ALDRI konto-opprettelse eller Vipps Login — kontakt-
// feltene fylles fritt og følger kun ordren (CheckoutSkjema).
//
// «Til betaling» kjører beginOrder (lib/ordre → POST /api/ordre) og stopper
// med ordreutkastet klart (§7-kontrakten per linje). Vipps-redirect er T12.
//
// Linjer utenfor katalog-RLS prises ALDRI med gjettede beløp: utsolgte og
// «reservert til deg»-linjer (egen reservasjon holder restmengden, kjent
// 0006-semantikk) vises ærlig med veien tilbake til kurven.

import { vippsModus } from "@kortreist/core/vipps";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { KnappLenke } from "@/components/Knapp";
import { tilCheckoutLinjer } from "@/kurv/kurvBeregning";
import { klokkeslett } from "@/lib/format";
import { berikMinKurv, hentMinKurv } from "@/lib/kurv";
import { gyldigeHenteSlots } from "@/lib/ordre";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";
import { CheckoutSkjema } from "./CheckoutSkjema";

export const metadata: Metadata = {
	title: "Til kassen",
	robots: { index: false },
};

export default async function CheckoutSide() {
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();

	// ---------- uinnlogget: kurven (og dermed kassen) følger sesjonen ----------
	if (!user) {
		return (
			<div className="kr-container py-16 text-center">
				<h1 className="serif text-3xl text-ink">Til kassen</h1>
				<p className="mx-auto mt-3 max-w-md text-ink-2">
					Kurven din følger kontoen. Logg inn for å hente den fram — i kassen
					trenger du ingen ny konto.
				</p>
				<div className="mt-6 flex justify-center gap-3">
					<KnappLenke href="/login">Logg inn</KnappLenke>
					<KnappLenke href="/butikk" variant="secondary">
						Til butikken
					</KnappLenke>
				</div>
			</div>
		);
	}

	const kurv = await hentMinKurv(supabase);

	// ---------- tom kurv ----------
	if (!kurv || kurv.linjer.length === 0) {
		return (
			<div className="kr-container py-16 text-center">
				<h1 className="serif text-3xl text-ink">Kurven er tom</h1>
				<p className="mx-auto mt-3 max-w-md text-ink-2">
					Legg til varer før du går til kassen.
				</p>
				<div className="mt-6">
					<KnappLenke href="/butikk">Til butikken</KnappLenke>
				</div>
			</div>
		);
	}

	// Berikelse + reservasjonsfrist (egne aktive reservasjoner, RLS 0006) er
	// uavhengige lesninger — parallelt.
	const [visning, resvRes] = await Promise.all([
		berikMinKurv(supabase, kurv),
		supabase
			.from("reservasjon")
			.select("utloper_tid")
			.eq("kurv_id", kurv.kurvId)
			.eq("status", "aktiv")
			.order("utloper_tid", { ascending: true })
			.limit(1)
			.maybeSingle(),
	]);
	const linjer = tilCheckoutLinjer(visning);
	const utsolgteAntall = visning.filter((l) => l.slag === "utsolgt").length;
	const reserverteAntall = visning.filter((l) => l.slag === "reservert").length;
	const reservertTil =
		!resvRes.error && resvRes.data
			? klokkeslett(resvRes.data.utloper_tid)
			: null;

	// ---------- ingen prisbare linjer: ærlig stopp, aldri estimater ----------
	if (linjer.length === 0) {
		return (
			<div className="kr-container py-16 text-center">
				<h1 className="serif text-3xl text-ink">Til kassen</h1>
				<p className="mx-auto mt-3 max-w-md text-ink-2">
					Ingen av varene i kurven kan prises akkurat nå
					{reserverteAntall > 0
						? " — varene er reservert til deg, men midlertidig utenfor katalogen, så kassen kan ikke hente prisene fra databasen ennå."
						: " — de er utsolgt."}{" "}
					Gå tilbake til kurven for å rydde opp i linjene.
				</p>
				<div className="mt-6">
					<KnappLenke href="/kurv">Til handlekurven</KnappLenke>
				</div>
			</div>
		);
	}

	return (
		<div className="kr-container max-w-2xl py-10">
			<Link href="/kurv" className="text-sm text-primary hover:underline">
				← Tilbake til kurv
			</Link>
			<h1 className="serif mt-2 text-3xl text-ink">Til kassen</h1>
			{reservertTil && (
				<p className="mt-1 text-sm text-ink-2">
					Varene er reservert til deg til kl. {reservertTil}.
				</p>
			)}

			{/* Linjer som ikke kan prises følger IKKE med i ordreutkastet — si det. */}
			{utsolgteAntall + reserverteAntall > 0 && (
				<div
					role="alert"
					className="mt-5 rounded-md border border-warning bg-warning/10 p-4 text-sm text-ink"
				>
					{utsolgteAntall > 0 && (
						<p>
							{utsolgteAntall} vare{utsolgteAntall === 1 ? "" : "r"} i kurven er
							utsolgt og er holdt utenfor ordren.
						</p>
					)}
					{reserverteAntall > 0 && (
						<p>
							{reserverteAntall} vare{reserverteAntall === 1 ? "" : "r"} er
							reservert til deg, men kan ikke prises fra databasen akkurat nå og
							er holdt utenfor ordren.
						</p>
					)}
					<p className="mt-1">
						<Link href="/kurv" className="text-primary hover:underline">
							Rydd opp i kurven
						</Link>{" "}
						hvis du vil ha med varene.
					</p>
				</div>
			)}

			<CheckoutSkjema
				linjer={linjer}
				slots={gyldigeHenteSlots()}
				epostForslag={user.email ?? ""}
				reservertTil={reservertTil}
				vippsSimulert={vippsModus() === "simulert"}
			/>
		</div>
	);
}
