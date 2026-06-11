// /min-side/favoritter — WEB-T22: favoritter/handleliste (byggespec W5-T22,
// §3 Bruker). Server component: egne favoritter leses over cookie-sesjonen
// under RLS (kun egne rader, 0027); katalogberikelsen (produkt + produsent +
// tilgjengelige partier) leses via @kortreist/core/web/db — samme read-model
// og samme «tilgjengelig»-definisjon som butikken (katalog-RLS 0006).
//
//   * Uinnlogget → innloggingsoppfordring (siden krever sesjon).
//   * Favoritt-PRODUKTER er handlelisten: tilgjengelige vises som varekort
//     (PartiKort med ETT deterministisk valgt parti per produkt — kortest
//     holdbarhet, svinn-først); utilgjengelige vises ærlig som «ikke
//     tilgjengelig nå» og hoppes over av kurv-fyllet.
//   * «Legg alle tilgjengelige i kurv» er et vanlig HTML-skjema (fungerer
//     uten JS) → POST ./legg-i-kurv → legg_i_kurv-RPC (0013) per valgt
//     parti → 303 tilbake hit med resultat i query (PRG).
//   * Favoritt-PRODUSENTER listes med lenke til produsentsiden.
//   * Fjerning skjer med samme HjerteToggle som i katalogen (optimistisk;
//     raden står til neste sidelast — ærlig tilstand, ingen falsk sletting).

import { hentBerikedePartier } from "@kortreist/core/web/db";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { HjerteToggle } from "@/components/HjerteToggle";
import { Knapp, KnappLenke } from "@/components/Knapp";
import { PartiKort } from "@/components/PartiKort";
import { velgHandlelisteParti } from "@/lib/favoritt";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";

export const metadata: Metadata = {
	title: "Favoritter",
	robots: { index: false },
};

const MELDINGER: Record<string, string> = {
	kurv: "Noe gikk galt da varene skulle legges i kurven. Prøv igjen.",
	tom: "Handlelisten har ingen favorittprodukter ennå.",
};

export default async function FavoritterSide({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const params = await searchParams;
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user },
	} = await supabase.auth.getUser();

	// ---------- uinnlogget: ærlig innloggingstilstand ----------
	if (!user) {
		return (
			<div className="kr-container py-10">
				<div className="mx-auto max-w-md text-center">
					<h1 className="serif text-3xl text-ink">Favoritter</h1>
					<p className="mt-3 text-ink-2">
						Logg inn for å lagre favorittprodukter og produsenter — og legge
						hele handlelisten i kurven på ett trykk.
					</p>
					<KnappLenke href="/login" className="mt-6">
						Logg inn
					</KnappLenke>
				</div>
			</div>
		);
	}

	// ---------- egne favoritter (RLS: kun egne rader) ----------
	const favRes = await supabase
		.from("favoritt")
		.select("produkt_id, produsent_id, opprettet")
		.order("opprettet", { ascending: false });
	if (favRes.error) {
		throw new Error(`Kunne ikke laste favoritter: ${favRes.error.message}`);
	}
	const produktIds = (favRes.data ?? [])
		.map((f) => f.produkt_id)
		.filter((id): id is string => id !== null);
	const produsentIds = (favRes.data ?? [])
		.map((f) => f.produsent_id)
		.filter((id): id is string => id !== null);

	// ---------- katalogberikelse (offentlig, samme kilde som /butikk) ----------
	const alleBerikede = produktIds.length ? await hentBerikedePartier() : [];
	const valgtePartier = [];
	const utilgjengeligeIds: string[] = [];
	for (const pid of produktIds) {
		const kandidater = alleBerikede.filter((b) => b.produkt.id === pid);
		// Read-modellen koercerer holdbarhet null → "" — normaliser tilbake så
		// valget er identisk med legg-i-kurv-rutens (som leser rå rader).
		const valgt = velgHandlelisteParti(
			kandidater.map((b) => ({
				id: b.parti.id,
				produkt_id: b.produkt.id,
				status: b.parti.status,
				mengde_tilgjengelig: b.parti.mengde_tilgjengelig,
				mengde_reservert: b.parti.mengde_reservert,
				holdbarhet: b.parti.holdbarhet || null,
			})),
		);
		if (valgt) {
			const beriket = kandidater.find((b) => b.parti.id === valgt.id);
			if (beriket) valgtePartier.push(beriket);
		} else {
			utilgjengeligeIds.push(pid);
		}
	}

	// Navn på utilgjengelige favorittprodukter (produkt er offentlig lesbart).
	const utilgjengelige =
		utilgjengeligeIds.length > 0
			? ((
					await supabase
						.from("produkt")
						.select("id, navn")
						.in("id", utilgjengeligeIds)
				).data ?? [])
			: [];

	// Favoritt-produsenter via katalog-viewet (0023 — aldri persondata).
	const produsenter =
		produsentIds.length > 0
			? ((
					await supabase
						.from("produsent_katalog")
						.select("id, navn, sted, region")
						.in("id", produsentIds)
				).data ?? [])
			: [];

	const harFavoritter = produktIds.length > 0 || produsentIds.length > 0;
	const lagt = Number(params.lagt) || 0;
	const hoppetOver = Number(params.utilgjengelig) || 0;
	const feilkode = Array.isArray(params.feil) ? params.feil[0] : params.feil;

	return (
		<div className="kr-container py-8">
			<h1 className="serif text-3xl text-ink">Favoritter</h1>
			<p className="mt-2 max-w-prose text-ink-2">
				Handlelisten din: produkter og produsenter du har merket med hjertet.
			</p>

			{(lagt > 0 || hoppetOver > 0) && (
				<p
					role="status"
					className="mt-4 rounded-md border border-border bg-subtle px-4 py-3 text-sm text-ink"
				>
					{lagt > 0
						? `${lagt} ${lagt === 1 ? "vare" : "varer"} lagt i kurven.`
						: "Ingen varer ble lagt i kurven."}
					{hoppetOver > 0 &&
						` ${hoppetOver} ${hoppetOver === 1 ? "favoritt er" : "favoritter er"} ikke tilgjengelig nå og ble hoppet over.`}
				</p>
			)}
			{feilkode && MELDINGER[feilkode] && (
				<p
					role="alert"
					className="mt-4 rounded-md border border-error px-4 py-3 text-sm text-error"
				>
					{MELDINGER[feilkode]}
				</p>
			)}

			{!harFavoritter ? (
				<section className="mt-8 rounded-lg border border-border bg-surface p-8 text-center">
					<h2 className="serif text-xl text-ink">Ingen favoritter ennå</h2>
					<p className="mx-auto mt-2 max-w-prose text-ink-2">
						Trykk på hjertet på et varekort eller en produktside, så samles
						favorittene dine her.
					</p>
					<KnappLenke href="/butikk" className="mt-6">
						Gå til butikken
					</KnappLenke>
				</section>
			) : (
				<>
					{/* ---------- handleliste: favoritt-produkter ---------- */}
					<section aria-label="Favorittprodukter" className="mt-8">
						<div className="flex flex-wrap items-center justify-between gap-3">
							<h2 className="serif text-2xl text-ink">
								{`Produkter (${produktIds.length})`}
							</h2>
							{valgtePartier.length > 0 && (
								<form method="post" action="/min-side/favoritter/legg-i-kurv">
									<Knapp type="submit">
										{`Legg alle tilgjengelige i kurv (${valgtePartier.length})`}
									</Knapp>
								</form>
							)}
						</div>

						{produktIds.length === 0 ? (
							<p className="mt-3 text-ink-2">
								Ingen favorittprodukter ennå — hjertet på varekortene legger dem
								til.
							</p>
						) : (
							<>
								{valgtePartier.length > 0 && (
									<div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
										{valgtePartier.map((b) => (
											<PartiKort key={b.parti.id} b={b} />
										))}
									</div>
								)}
								{utilgjengelige.length > 0 && (
									<ul className="mt-5 divide-y divide-border rounded-lg border border-border bg-surface">
										{utilgjengelige.map((p) => (
											<li
												key={p.id}
												className="flex min-h-11 items-center justify-between gap-4 px-4 py-2.5"
											>
												<span className="text-ink-2">
													{p.navn}
													<span className="ml-2 text-sm text-ink-3">
														— ikke tilgjengelig nå
													</span>
												</span>
												<HjerteToggle
													type="produkt"
													malId={p.id}
													navn={p.navn}
													className="shrink-0"
												/>
											</li>
										))}
									</ul>
								)}
							</>
						)}
					</section>

					{/* ---------- produsenter du følger ---------- */}
					<section aria-label="Favorittprodusenter" className="mt-10">
						<h2 className="serif text-2xl text-ink">
							{`Produsenter (${produsentIds.length})`}
						</h2>
						{produsenter.length === 0 ? (
							<p className="mt-3 text-ink-2">
								Ingen favorittprodusenter ennå — hjertet på produktsiden følger
								produsenten.
							</p>
						) : (
							<ul className="mt-4 divide-y divide-border rounded-lg border border-border bg-surface">
								{produsenter.map((pr) => {
									const sted = [pr.sted, pr.region].filter(Boolean).join(", ");
									return (
										<li
											key={pr.id}
											className="flex min-h-11 items-center justify-between gap-4 px-4 py-2.5"
										>
											<Link
												href={`/produsent/${pr.id}`}
												className="text-ink hover:text-primary"
											>
												<span className="font-medium">{pr.navn}</span>
												{sted && (
													<span className="ml-2 text-sm text-ink-3">
														{sted}
													</span>
												)}
											</Link>
											<HjerteToggle
												type="produsent"
												malId={pr.id ?? ""}
												navn={pr.navn ?? "produsent"}
												className="shrink-0"
											/>
										</li>
									);
								})}
							</ul>
						)}
					</section>
				</>
			)}
		</div>
	);
}
