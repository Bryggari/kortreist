// /kurv — WEB-T10: mikset kurv på tvers av produsenter (§4.3/§6.3), server-
// rendret fra DB-KURVEN (kurv-tabellen under eier-RLS) — localStorage-kurven
// er pensjonert. Linjene berikes med parti/produkt/produsent via katalog-
// viewet (0023) og grupperes per produsent (mikset kurv synlig). Mengde-
// endring/fjerning og «Reserver og gå til kassen» (TTL + rad-lås, §14-R2)
// er klient-kontroller som kaller de EKSISTERENDE DB-RPC-ene og re-leser
// siden (router.refresh) — DB er eneste sannhet. Linjer utenfor katalog-RLS
// vises ærlig som «Reservert til deg» (egen aktiv reservasjon) eller
// «Utsolgt» (taperen i et race — ingen backorder). Beløp beregnes med
// byggOrdreUtkast fra core (§7) — samme kontrakt som checkout.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { KnappLenke } from "@/components/Knapp";
import { KrBilde } from "@/components/KrBilde";
import { Merkelapp } from "@/components/Merkelapp";
import {
	FjernKnapp,
	KurvLinjeKontroll,
	ReserverKnapp,
} from "@/kurv/KurvKontroller";
import { byggOrdreUtkast, type KurvLinje, prisInklMva } from "@/lib/domene";
import { enhetspris, klokkeslett, kroner } from "@/lib/format";
import { berikMinKurv, hentMinKurv, type KurvVisningslinje } from "@/lib/kurv";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

export const metadata: Metadata = {
	title: "Handlekurv",
	robots: { index: false },
};

type TilgjengeligLinje = Extract<KurvVisningslinje, { slag: "tilgjengelig" }>;

export default async function KurvSide() {
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();

	// ---------- uinnlogget: DB-kurven krever sesjon ----------
	if (!user) {
		return (
			<div className="kr-container py-16 text-center">
				<h1 className="serif text-3xl text-ink">Handlekurv</h1>
				<p className="mx-auto mt-3 max-w-md text-ink-2">
					Logg inn for å se kurven din — den følger kontoen, så du kan handle
					fra flere bønder og hente alt på ett sted.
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
					Bla i butikken og legg til varer fra flere bønder — du henter alt på
					ett sted.
				</p>
				<div className="mt-6">
					<KnappLenke href="/butikk">Til butikken</KnappLenke>
				</div>
			</div>
		);
	}

	const visning = await berikMinKurv(supabase, kurv);
	const tilgjengelige = visning.filter(
		(l): l is TilgjengeligLinje => l.slag === "tilgjengelig",
	);
	const problemer = visning.filter((l) => l.slag !== "tilgjengelig");

	// Mikset kurv: grupper tilgjengelige linjer per produsent (§6.3).
	const grupper = new Map<
		string,
		{ navn: string; sted: string; linjer: TilgjengeligLinje[] }
	>();
	for (const linje of tilgjengelige) {
		const p = linje.beriket.produsent;
		const gruppe = grupper.get(p.id) ?? {
			navn: p.navn,
			sted: p.sted,
			linjer: [],
		};
		gruppe.linjer.push(linje);
		grupper.set(p.id, gruppe);
	}

	// Beløp fra core-kontrakten (§7) — linjebeløp og totaler fra samme kilde.
	const utkast = byggOrdreUtkast(
		tilgjengelige.map((l) => ({
			parti: l.beriket.parti,
			produkt: l.beriket.produkt,
			produsent: l.beriket.produsent,
			mengde: l.mengde,
		})),
		"henting",
	);
	const linjebelop = new Map(
		utkast.linjer
			.filter((l) => l.linjetype === "vare")
			.map((l) => [l.parti_id, l.linjebelop_inkl_mva]),
	);

	const reserverbare: KurvLinje[] = tilgjengelige.map((l) => ({
		parti_id: l.parti_id,
		mengde: l.mengde,
	}));
	const navnPerParti = Object.fromEntries(
		tilgjengelige.map((l) => [l.parti_id, l.beriket.produkt.navn]),
	);
	const antallVarer = visning.length;
	// Ingen blindvei: består kurven KUN av allerede reserverte linjer, er
	// veien videre kassen (reservasjonen holder varene) — ikke en død knapp.
	const harAktiveReservasjoner = problemer.some((l) => l.slag === "reservert");

	return (
		<div className="kr-container py-10">
			<h1 className="serif text-3xl text-ink">Handlekurv</h1>
			<p className="mt-1 text-ink-2">
				{antallVarer} {antallVarer === 1 ? "vare" : "varer"} fra {grupper.size}{" "}
				{grupper.size === 1 ? "produsent" : "produsenter"}.
			</p>

			<div className="mt-8 grid gap-8 lg:grid-cols-[1.6fr_1fr]">
				<div className="space-y-8">
					{/* Tilgjengelige linjer, gruppert per produsent (mikset kurv) */}
					{[...grupper.entries()].map(([produsentId, gruppe]) => (
						<section key={produsentId} aria-label={`Varer fra ${gruppe.navn}`}>
							<h2 className="text-sm font-medium text-ink-2">
								<Link
									href={`/produsent/${produsentId}`}
									className="hover:text-primary"
								>
									{gruppe.navn}
								</Link>
								{gruppe.sted ? (
									<span className="text-ink-3"> · {gruppe.sted}</span>
								) : null}
							</h2>
							<ul className="mt-2 space-y-4">
								{gruppe.linjer.map((linje) => {
									const { parti, produkt } = linje.beriket;
									const pris = prisInklMva(parti.pris_grunnlag);
									const overTilgjengelig = linje.mengde > linje.kjopbar;
									return (
										<li
											key={parti.id}
											className="flex gap-4 rounded-lg border border-border bg-surface p-4"
										>
											<Link
												href={`/vare/${parti.id}`}
												className="relative h-24 w-24 shrink-0"
											>
												<KrBilde
													bildeUrl={produkt.bilde_url}
													kategori={produkt.kategori}
													navn={produkt.navn}
													sizes="96px"
													rounded="rounded-md"
													className="h-24 w-24"
												/>
											</Link>

											<div className="flex flex-1 flex-col">
												<div className="flex items-start justify-between gap-2">
													<Link
														href={`/vare/${parti.id}`}
														className="serif text-lg text-ink hover:text-primary"
													>
														{produkt.navn}
													</Link>
													<FjernKnapp
														kurvId={kurv.kurvId}
														partiId={parti.id}
														navn={produkt.navn}
													/>
												</div>

												{parti.kvalitetsklasse === "2_ukurant" && (
													<Merkelapp tone="klasse2" className="mt-1 self-start">
														Klasse 2
													</Merkelapp>
												)}

												<div className="mt-auto flex items-end justify-between gap-2 pt-2">
													<KurvLinjeKontroll
														kurvId={kurv.kurvId}
														partiId={parti.id}
														navn={produkt.navn}
														mengde={linje.mengde}
														maks={linje.kjopbar}
													/>
													<div className="text-right">
														<p className="font-semibold text-ink">
															{kroner(linjebelop.get(parti.id) ?? 0)}
														</p>
														<p className="text-xs text-ink-3">
															{enhetspris(pris, produkt.enhet)}
														</p>
													</div>
												</div>

												{overTilgjengelig && (
													<p className="mt-2 text-sm text-error">
														Kun {linje.kjopbar} igjen — juster antall.
													</p>
												)}
											</div>
										</li>
									);
								})}
							</ul>
						</section>
					))}

					{/* Linjer utenfor katalogen: reservert til deg, eller utsolgt */}
					{problemer.length > 0 && (
						<section aria-label="Varer som trenger oppmerksomhet">
							<ul className="space-y-4">
								{problemer.map((linje) => (
									<li
										key={linje.parti_id}
										className="flex items-start justify-between gap-4 rounded-lg border border-border bg-subtle p-4"
									>
										<div>
											{linje.slag === "reservert" ? (
												<>
													<p className="font-medium text-ink">
														Reservert til deg
													</p>
													<p className="mt-1 text-sm text-ink-2">
														{linje.mengde}{" "}
														{linje.mengde === 1 ? "enhet" : "enheter"} holdes av
														til kl. {klokkeslett(linje.utloperTid)} — fullfør
														kjøpet i kassen.
													</p>
												</>
											) : (
												<>
													<p className="font-medium text-ink">Utsolgt</p>
													<p className="mt-1 text-sm text-ink-2">
														Varen er ikke lenger tilgjengelig — noen rakk å
														reservere før deg. Fjern den fra kurven.
													</p>
												</>
											)}
										</div>
										<FjernKnapp
											kurvId={kurv.kurvId}
											partiId={linje.parti_id}
											navn={
												linje.slag === "reservert"
													? "reservert vare"
													: "utsolgt vare"
											}
										/>
									</li>
								))}
							</ul>
						</section>
					)}
				</div>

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
							{reserverbare.length === 0 && harAktiveReservasjoner ? (
								<div>
									<KnappLenke href="/checkout" full>
										Fullfør kjøpet i kassen
									</KnappLenke>
									<p className="mt-2 text-xs text-ink-3">
										Varene dine er allerede reservert — fullfør før
										reservasjonen utløper.
									</p>
								</div>
							) : (
								<ReserverKnapp
									kurvId={kurv.kurvId}
									linjer={reserverbare}
									navnPerParti={navnPerParti}
								/>
							)}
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
