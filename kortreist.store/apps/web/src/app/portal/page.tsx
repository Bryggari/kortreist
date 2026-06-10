// /portal — bondeportal-dashboard: aktive partier, ordrer på egne varer, oppgjør
// (§3.4). Demo: innlogget som Stiklestad Gård (ekte auth = @supabase/ssr i prod, §4).

import type { Metadata } from "next";
import Link from "next/link";
import { KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import { partierForProdusent, produktForId, produsentForId } from "@/lib/data";
import { kjopbarMengde, MVA_VARE, prisInklMva } from "@/lib/domene";
import { dato, enhetspris, kroner } from "@/lib/format";

export const metadata: Metadata = {
	title: "Bondeportal",
	robots: { index: false },
};

const DEMO_PRODUSENT = "prod-stikle";

export default function Portal() {
	const produsent = produsentForId(DEMO_PRODUSENT)!;
	const partier = partierForProdusent(DEMO_PRODUSENT);

	const aktive = partier.filter((p) => p.status !== "utsolgt");
	// Demo-oppgjør: estimert proveny til bonden på lager.
	const lagerverdi = partier.reduce((s, p) => {
		const eks = p.pris_grunnlag * kjopbarMengde(p);
		return s + eks * p.proveny_andel;
	}, 0);

	return (
		<div className="kr-container py-10">
			<div className="flex flex-wrap items-start justify-between gap-4">
				<div>
					<p className="text-sm text-ink-3">Bondeportal · demo</p>
					<h1 className="serif text-3xl text-ink">{produsent.navn}</h1>
					<p className="mt-1 text-ink-2">
						{produsent.sted} · {produsent.reko_ring}
					</p>
				</div>
				<KnappLenke href="/portal/parti/ny">+ Registrer nytt parti</KnappLenke>
			</div>

			{/* Nøkkeltall */}
			<dl className="mt-8 grid gap-4 sm:grid-cols-3">
				<div className="rounded-lg border border-border bg-surface p-5">
					<dt className="text-sm text-ink-3">Aktive partier</dt>
					<dd className="serif text-3xl text-ink">{aktive.length}</dd>
				</div>
				<div className="rounded-lg border border-border bg-surface p-5">
					<dt className="text-sm text-ink-3">Estimert proveny på lager</dt>
					<dd className="serif text-3xl text-primary">
						{kroner(Math.round(lagerverdi))}
					</dd>
				</div>
				<div className="rounded-lg border border-border bg-surface p-5">
					<dt className="text-sm text-ink-3">Verifikasjoner</dt>
					<dd className="serif text-3xl text-ink">
						{produsent.verifikasjoner.length}
					</dd>
				</div>
			</dl>

			{/* Partier */}
			<section className="mt-10">
				<h2 className="serif mb-4 text-2xl text-ink">Dine partier</h2>
				<div className="overflow-hidden rounded-lg border border-border bg-surface">
					<table className="w-full text-left text-sm">
						<thead className="border-b border-border bg-subtle/50 text-ink-2">
							<tr>
								<th className="px-4 py-3 font-medium">Produkt</th>
								<th className="px-4 py-3 font-medium">Klasse</th>
								<th className="px-4 py-3 font-medium">På lager</th>
								<th className="px-4 py-3 font-medium">Pris (inkl. mva)</th>
								<th className="px-4 py-3 font-medium">Status</th>
								<th className="px-4 py-3 font-medium">Spor</th>
							</tr>
						</thead>
						<tbody className="divide-y divide-border">
							{partier.map((p) => {
								const produkt = produktForId(p.produkt_id)!;
								const tilgj = kjopbarMengde(p);
								return (
									<tr key={p.id}>
										<td className="px-4 py-3">
											<Link
												href={`/vare/${p.id}`}
												className="font-medium text-ink hover:text-primary"
											>
												{produkt.navn}
											</Link>
										</td>
										<td className="px-4 py-3 text-ink-2">
											{p.kvalitetsklasse === "1_kurant" ? "1" : "2"}
										</td>
										<td className="px-4 py-3 text-ink-2">
											{tilgj} {produkt.enhet}
										</td>
										<td className="px-4 py-3 text-ink-2">
											{enhetspris(prisInklMva(p.pris_grunnlag), produkt.enhet)}
										</td>
										<td className="px-4 py-3">
											{p.status === "utsolgt" ? (
												<Merkelapp tone="advarsel">Utsolgt</Merkelapp>
											) : (
												<Merkelapp tone="verifisert">Aktiv</Merkelapp>
											)}
										</td>
										<td className="px-4 py-3">
											<Link
												href={`/sporing/${p.sporings_id}`}
												className="font-mono text-xs text-primary hover:underline"
											>
												{p.sporings_id}
											</Link>
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			</section>

			{/* Oppgjør */}
			<section className="mt-10 grid gap-6 md:grid-cols-2">
				<div className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-xl text-ink">Oppgjør og bilag</h2>
					<p className="mt-2 text-sm text-ink-2">
						Salgsbilag genereres per selger-av-rekord ved hvert salg. Eksport
						til Visma, Tripletex og Fiken. Du beholder ditt eget regnskap —
						Kortreist fører ikke regnskap på dine vegne.
					</p>
					<div className="mt-4 flex gap-3">
						<Merkelapp tone="noytral">Visma</Merkelapp>
						<Merkelapp tone="noytral">Tripletex</Merkelapp>
						<Merkelapp tone="noytral">Fiken</Merkelapp>
					</div>
				</div>
				<div className="rounded-lg border border-border bg-surface p-6">
					<h2 className="serif text-xl text-ink">MVA per linje</h2>
					<p className="mt-2 text-sm text-ink-2">
						Varer beregnes med {Math.round(MVA_VARE * 100)} % mva, tjenester med
						25 %. Hver ordrelinje bærer sin egen sats og selger-av-rekord — du
						ser nøyaktig hva som er ditt.
					</p>
					<p className="mt-3 text-xs text-ink-3">
						Sist verifikasjon:{" "}
						{dato(produsent.verifikasjoner[0].verifisert_dato!)}
					</p>
				</div>
			</section>
		</div>
	);
}
