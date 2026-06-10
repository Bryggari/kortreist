"use client";

// /kurv — mikset kurv på tvers av bønder; totalpris (vare + levering + 15 % mva)
// FØR checkout (§4.3/§4.4). Mengdejustering, fjern, tom-tilstand.

import Link from "next/link";
import { KnappLenke } from "@/components/Knapp";
import { KrBilde } from "@/components/KrBilde";
import { Merkelapp } from "@/components/Merkelapp";
import { useKurv } from "@/kurv/KurvContext";
import { bygdeRader, utkastFraRader } from "@/kurv/kurvBeregning";
import { prisInklMva } from "@/lib/domene";
import { enhetspris, kroner } from "@/lib/format";

export default function KurvSide() {
	const { linjer, settMengde, fjern, klar } = useKurv();
	const rader = bygdeRader(linjer);
	const utkast = utkastFraRader(rader, "henting");

	if (!klar) {
		return (
			<div className="kr-container py-16">
				<p className="text-ink-3">Laster kurv…</p>
			</div>
		);
	}

	if (rader.length === 0) {
		return (
			<div className="kr-container py-16 text-center">
				<h1 className="serif text-3xl text-ink">Kurven er tom</h1>
				<p className="mx-auto mt-3 max-w-md text-ink-2">
					Bla i butikken og legg til varer fra flere bønder — du henter alt på
					ett sted.
				</p>
				<div className="mt-6">
					<KnappLenke href="/butikk">Til butikken</KnappLenke>
				</div>
			</div>
		);
	}

	// Antall unike produsenter (mikset kurv-bevis).
	const produsenter = new Set(rader.map((r) => r.b.produsent.id));

	return (
		<div className="kr-container py-10">
			<h1 className="serif text-3xl text-ink">Handlekurv</h1>
			<p className="mt-1 text-ink-2">
				{rader.length} {rader.length === 1 ? "vare" : "varer"} fra{" "}
				{produsenter.size}{" "}
				{produsenter.size === 1 ? "produsent" : "produsenter"}.
			</p>

			<div className="mt-8 grid gap-8 lg:grid-cols-[1.6fr_1fr]">
				{/* Linjer */}
				<ul className="space-y-4">
					{rader.map((r) => {
						const pris = prisInklMva(r.b.parti.pris_grunnlag);
						const overTilgjengelig = r.mengde > r.tilgjengelig;
						return (
							<li
								key={r.b.parti.id}
								className="flex gap-4 rounded-lg border border-border bg-surface p-4"
							>
								<Link
									href={`/vare/${r.b.parti.id}`}
									className="relative h-24 w-24 shrink-0"
								>
									<KrBilde
										bildeUrl={r.b.produkt.bilde_url}
										kategori={r.b.produkt.kategori}
										navn={r.b.produkt.navn}
										sizes="96px"
										rounded="rounded-md"
										className="h-24 w-24"
									/>
								</Link>

								<div className="flex flex-1 flex-col">
									<div className="flex items-start justify-between gap-2">
										<div>
											<Link
												href={`/vare/${r.b.parti.id}`}
												className="serif text-lg text-ink hover:text-primary"
											>
												{r.b.produkt.navn}
											</Link>
											<p className="text-sm text-ink-3">
												{r.b.produsent.navn} · {r.b.produsent.sted}
											</p>
										</div>
										<button
											onClick={() => fjern(r.b.parti.id)}
											className="rounded-md px-2 py-1 text-sm text-ink-3 hover:bg-subtle hover:text-error"
											aria-label={`Fjern ${r.b.produkt.navn}`}
										>
											Fjern
										</button>
									</div>

									{r.b.parti.kvalitetsklasse === "2_ukurant" && (
										<Merkelapp tone="klasse2" className="mt-1 self-start">
											Klasse 2
										</Merkelapp>
									)}

									<div className="mt-auto flex items-end justify-between gap-2 pt-2">
										<div
											className="inline-flex items-center rounded-md border border-border-strong"
											role="group"
											aria-label="Antall"
										>
											<button
												onClick={() => settMengde(r.b.parti.id, r.mengde - 1)}
												className="grid h-10 w-10 place-items-center text-lg hover:bg-subtle"
												aria-label="Færre"
											>
												−
											</button>
											<span className="w-10 text-center tabular-nums">
												{r.mengde}
											</span>
											<button
												onClick={() => settMengde(r.b.parti.id, r.mengde + 1)}
												disabled={r.mengde >= r.tilgjengelig}
												className="grid h-10 w-10 place-items-center text-lg hover:bg-subtle disabled:opacity-40"
												aria-label="Flere"
											>
												+
											</button>
										</div>
										<div className="text-right">
											<p className="font-semibold text-ink">
												{kroner(pris * r.mengde)}
											</p>
											<p className="text-xs text-ink-3">
												{enhetspris(pris, r.b.produkt.enhet)}
											</p>
										</div>
									</div>

									{overTilgjengelig && (
										<p className="mt-2 text-sm text-error">
											Kun {r.tilgjengelig} igjen — juster antall.
										</p>
									)}
								</div>
							</li>
						);
					})}
				</ul>

				{/* Oppsummering */}
				<aside className="lg:sticky lg:top-20 lg:self-start">
					<div className="rounded-lg border border-border bg-surface p-6 shadow-[var(--shadow-sm)]">
						<h2 className="serif text-xl text-ink">Oppsummering</h2>
						<dl className="mt-4 space-y-2 text-sm">
							<div className="flex justify-between">
								<dt className="text-ink-2">Varer</dt>
								<dd className="text-ink">
									{kroner(utkast.sum_varer_inkl_mva)}
								</dd>
							</div>
							<div className="flex justify-between">
								<dt className="text-ink-2">Henting</dt>
								<dd className="text-success">Gratis</dd>
							</div>
							<div className="flex justify-between text-ink-3">
								<dt>Herav mva</dt>
								<dd>{kroner(utkast.mva_total)}</dd>
							</div>
							<div className="mt-2 flex justify-between border-t border-border pt-3 text-base">
								<dt className="font-semibold text-ink">Totalt</dt>
								<dd className="serif text-xl text-ink">
									{kroner(utkast.total_inkl_mva)}
								</dd>
							</div>
						</dl>
						<p className="mt-2 text-xs text-ink-3">
							Totalpris inkl. mva, ingen skjulte kostnader. Leveringsvalg gjøres
							i kassen.
						</p>
						<div className="mt-5">
							<KnappLenke href="/checkout" full>
								Til kassen
							</KnappLenke>
						</div>
						<Link
							href="/butikk"
							className="mt-3 block text-center text-sm text-primary hover:underline"
						>
							Fortsett å handle
						</Link>
					</div>
				</aside>
			</div>
		</div>
	);
}
