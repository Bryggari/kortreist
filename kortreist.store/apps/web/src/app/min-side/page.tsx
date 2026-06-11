// /min-side — WEB-T21: innlogget kontooversikt (byggespec §5-W5/T21).
// Server Component: kontoinfo kommer fra sesjonen (auth.getUser — aldri
// persondata-tabeller), og tellingene er faktiske DB-rader under egen RLS
// (ordre_select_forbruker 0005 / favoritt 0027 — aldri estimert).
// Navigasjonen samler B2C-kundeflatene: ordrehistorikk (./ordrer, T21) og
// favoritter/handleliste (./favoritter, T22 — lenkes, bygges ikke om).
// Uinnlogget → ærlig innloggingstilstand (samme mønster som T13/T22).

import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Knapp, KnappLenke } from "@/components/Knapp";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

export const metadata: Metadata = {
	title: "Min side",
	robots: { index: false },
};

export default async function MinSide() {
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();

	// ---------- uinnlogget: ærlig innloggingstilstand ----------
	if (!user) {
		return (
			<div className="kr-container py-16 text-center">
				<h1 className="serif text-3xl text-ink">Min side</h1>
				<p className="mx-auto mt-3 max-w-md text-ink-2">
					Logg inn for å se ordrene dine, kjøpe varer igjen og holde
					handlelisten med favoritter.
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

	// ---------- faktiske tellinger under egen RLS (kun B2C, scope T21) ----------
	const [ordreRes, favorittRes] = await Promise.all([
		supabase
			.from("ordre")
			.select("id", { count: "exact", head: true })
			.eq("type", "b2c"),
		supabase.from("favoritt").select("id", { count: "exact", head: true }),
	]);
	const antallOrdrer = ordreRes.error ? null : (ordreRes.count ?? 0);
	const antallFavoritter = favorittRes.error ? null : (favorittRes.count ?? 0);

	return (
		<div className="kr-container max-w-3xl py-10">
			<h1 className="serif text-3xl text-ink">Min side</h1>
			<p className="mt-2 text-ink-2">
				Innlogget som <span className="font-medium text-ink">{user.email}</span>
			</p>

			<div className="mt-8 grid gap-4 sm:grid-cols-2">
				<Link
					href="/min-side/ordrer"
					className="rounded-lg border border-border bg-surface p-6 transition-colors hover:border-primary"
				>
					<h2 className="serif text-xl text-ink">Ordrer</h2>
					<p className="mt-2 text-sm text-ink-2">
						{antallOrdrer === null
							? "Ordrehistorikken din — status, beløp og «kjøp igjen»."
							: antallOrdrer === 0
								? "Ingen ordrer ennå."
								: `${antallOrdrer} ${antallOrdrer === 1 ? "ordre" : "ordrer"} — status, beløp og «kjøp igjen».`}
					</p>
					<span className="mt-3 inline-block text-sm font-medium text-primary">
						Se ordrene →
					</span>
				</Link>

				<Link
					href="/min-side/favoritter"
					className="rounded-lg border border-border bg-surface p-6 transition-colors hover:border-primary"
				>
					<h2 className="serif text-xl text-ink">Favoritter</h2>
					<p className="mt-2 text-sm text-ink-2">
						{antallFavoritter === null
							? "Handlelisten din med favorittprodukter og produsenter."
							: antallFavoritter === 0
								? "Ingen favoritter ennå — hjertet på varekortene legger dem til."
								: `${antallFavoritter} ${antallFavoritter === 1 ? "favoritt" : "favoritter"} i handlelisten.`}
					</p>
					<span className="mt-3 inline-block text-sm font-medium text-primary">
						Se favorittene →
					</span>
				</Link>
			</div>

			{/* Utlogging via eksisterende auth-rute (T04) — fungerer uten JS. */}
			<form method="post" action="/api/auth/utlogging" className="mt-8">
				<Knapp type="submit" variant="secondary">
					Logg ut
				</Knapp>
			</form>
		</div>
	);
}
