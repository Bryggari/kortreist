// /portal/oppgjor — WEB-T17: salgsbilag, oppgjør og dokumenter samlet
// (funcspec §3.4: «samlet én gang, usynlig i drift §9»; kanon §3 Salgsbilag:
// utsteder følger selger_av_rekord, endelig bilag genereres ved ordre-betalt
// — Hendelse B). KUN visning (scope-lås T17): ingen B2B-faktura/EHF.
//
// Oppgjørs-sammendraget gjenbruker dashboard-read-modellen fra T14
// (portal/vakt.ts). Bilag-listene leses med cookie-bundet anon-klient under
// salgsbilag_select_produsent (0002, endelige via egen ordrelinje) og
// salgsbilag_select_produsent_mal (0004, maler via eget parti) — webs
// eierskaps-filtre er presisjon/forsvar i dybden, aldri en utvidelse av
// tilgang (byggespec §10). I en mikset ordre lister siden derfor KUN bilag
// for egne linjer (§14-R3/§14-R4).
//
// Vakt: server-side rolle-vakt i page (T14-mønsteret).

import type { Json, Tables } from "@kortreist/core/db.types";
import type { Metadata } from "next";
import Link from "next/link";
import { KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import { klokkeslett, kronerDesimal, mengde } from "@/lib/format";
import { IngenTilgang } from "../IngenTilgang";
import { hentPortalDashboard, hentPortalIdentitet } from "../vakt";

export const metadata: Metadata = {
	title: "Oppgjør og dokumenter",
	robots: { index: false },
};

/** salgsbilag_utsteder_check (0001) → visningsnavn (§14-R4). */
const UTSTEDER_ETIKETT: Record<string, string> = {
	produsent: "Deg (agent-linje)",
	kortreist: "Kortreist (prinsipal)",
};

// Rad-fasonger for nestede selects (repo-mønster: kast fra PostgREST-svaret,
// jf. portal/vakt.ts).
type EndeligBilagRad = Pick<
	Tables<"salgsbilag">,
	"id" | "utsteder" | "generert_tidspunkt" | "ordre_id"
> & {
	ordrelinje:
		| (Pick<
				Tables<"ordrelinje">,
				"id" | "produsent_id" | "mengde" | "enhetspris" | "refundert_mengde"
		  > & {
				parti:
					| (Pick<Tables<"parti">, "sporings_id"> & {
							produkt: Pick<Tables<"produkt">, "navn" | "enhet"> | null;
					  })
					| null;
		  })
		| null;
};

type DokumentPartiRad = Pick<
	Tables<"parti">,
	"id" | "sporings_id" | "status"
> & {
	produkt: Pick<Tables<"produkt">, "navn" | "enhet" | "produsent_id">;
	haccp: { id: string }[];
	sporingspost: { id: string }[];
	salgsbilag: { id: string; er_mal: boolean }[];
};

/** linjer-jsonb (0004/0007) → mva-sats for første linje, ellers null. */
function mvaSatsFraLinjer(linjer: Json): number | null {
	if (!Array.isArray(linjer) || linjer.length === 0) return null;
	const linje = linjer[0];
	if (typeof linje !== "object" || linje === null || Array.isArray(linje)) {
		return null;
	}
	const sats = (linje as Record<string, Json | undefined>).mva_sats;
	return typeof sats === "number" ? sats : null;
}

export default async function OppgjorSide() {
	const identitet = await hentPortalIdentitet();
	if (!identitet.erProdusent) {
		return <IngenTilgang epost={identitet.epost} />;
	}
	const { produsenter, oppgjor } = await hentPortalDashboard(identitet);

	if (produsenter.length === 0) {
		return <ManglerProfil />;
	}
	const produsentIds = produsenter.map((p) => p.id);

	const [endeligRes, dokumentRes] = await Promise.all([
		// Endelige salgsbilag (Hendelse B): KUN for egne ordrelinjer —
		// salgsbilag_select_produsent (0002) + eksplisitt produsent-scope.
		identitet.supabase
			.from("salgsbilag")
			.select(
				"id, utsteder, generert_tidspunkt, ordre_id, linjer, " +
					"ordrelinje!inner(id, produsent_id, mengde, enhetspris, refundert_mengde, " +
					"parti(sporings_id, produkt(navn, enhet)))",
			)
			.eq("er_mal", false)
			.in("ordrelinje.produsent_id", produsentIds)
			.order("generert_tidspunkt", { ascending: false }),
		// Dokumentarkivet per eget parti: sporing + HACCP + bilag (mal/endelig)
		// samlet — dokumentasjonen genereres av pakk→signer, ikke av bonden (§9).
		identitet.supabase
			.from("parti")
			.select(
				"id, sporings_id, status, " +
					"produkt!inner(navn, enhet, produsent_id), " +
					"haccp(id), sporingspost(id), salgsbilag(id, er_mal)",
			)
			.in("produkt.produsent_id", produsentIds),
	]);
	if (endeligRes.error) {
		throw new Error(`Kunne ikke lese salgsbilag: ${endeligRes.error.message}`);
	}
	if (dokumentRes.error) {
		throw new Error(`Kunne ikke lese dokumenter: ${dokumentRes.error.message}`);
	}

	const endeligeBilag = (
		(endeligRes.data ?? []) as unknown as (EndeligBilagRad & {
			linjer: Json;
		})[]
	).sort(
		(a, b) =>
			b.generert_tidspunkt.localeCompare(a.generert_tidspunkt) ||
			a.id.localeCompare(b.id),
	);
	const dokumentPartier = (
		(dokumentRes.data ?? []) as unknown as DokumentPartiRad[]
	).sort(
		(a, b) =>
			a.produkt.navn.localeCompare(b.produkt.navn, "nb") ||
			a.sporings_id.localeCompare(b.sporings_id),
	);

	return (
		<div className="kr-container py-10">
			{/* touchTargetMin 44 (design-kanon §3): min-h-11 på alle lenker */}
			<Link
				href="/portal"
				className="inline-flex min-h-11 items-center text-sm text-primary hover:underline"
			>
				← Tilbake til portalen
			</Link>
			<h1 className="serif mt-2 text-3xl text-ink">Oppgjør og dokumenter</h1>
			<p className="mt-1 text-ink-2">
				{produsenter.map((p) => p.navn).join(" · ")} — salgsbilag, oppgjør og
				dokumentasjon samlet på ett sted. Du ser kun bilag for dine egne linjer.
			</p>

			{/* Oppgjørs-sammendrag (samme regler som dashbordet, §14-R6) */}
			<dl className="mt-8 grid gap-4 sm:grid-cols-3">
				<div className="rounded-lg border border-border bg-surface p-5">
					<dt className="text-sm text-ink-3">
						Brutto solgt (eks. mva, {oppgjor.antallLinjer}{" "}
						{oppgjor.antallLinjer === 1 ? "linje" : "linjer"})
					</dt>
					<dd className="serif text-3xl text-ink">
						{kronerDesimal(oppgjor.brutto)}
					</dd>
				</div>
				<div className="rounded-lg border border-border bg-surface p-5">
					<dt className="text-sm text-ink-3">Provisjon og spread</dt>
					<dd className="serif text-3xl text-ink">
						−{kronerDesimal(oppgjor.fradrag)}
					</dd>
				</div>
				<div className="rounded-lg border border-border bg-surface p-5">
					<dt className="text-sm text-ink-3">Netto til deg</dt>
					<dd className="serif text-3xl text-primary">
						{kronerDesimal(oppgjor.netto)}
					</dd>
				</div>
			</dl>
			<p className="mt-3 text-xs text-ink-3">
				Omfatter betalte ordrer. Delrefusjon reverserer provisjon proporsjonalt
				per linje. Hver ordrelinje bærer egen mva-sats (varer 15 %, tjenester 25
				%).
			</p>

			{/* Endelige salgsbilag (Hendelse B) */}
			<section className="mt-10">
				<h2 className="serif mb-4 text-2xl text-ink">Salgsbilag</h2>
				{endeligeBilag.length === 0 ? (
					<p className="rounded-lg border border-border bg-surface p-6 text-ink-2">
						Ingen endelige salgsbilag ennå. Bilag genereres automatisk per
						selger-av-rekord når en ordre er betalt.
					</p>
				) : (
					<div className="overflow-x-auto rounded-lg border border-border bg-surface">
						<table className="w-full text-left text-sm">
							<thead className="border-b border-border bg-subtle/50 text-ink-2">
								<tr>
									<th className="px-4 py-3 font-medium">Generert</th>
									<th className="px-4 py-3 font-medium">Vare</th>
									<th className="px-4 py-3 font-medium">
										Linjebeløp (eks. mva)
									</th>
									<th className="px-4 py-3 font-medium">Utsteder</th>
									<th className="px-4 py-3 font-medium">Bilag-ID</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-border">
								{endeligeBilag.map((b) => {
									const linje = b.ordrelinje;
									const effektivMengde = linje
										? Math.max(0, linje.mengde - linje.refundert_mengde)
										: 0;
									const mvaSats = mvaSatsFraLinjer(b.linjer);
									return (
										<tr key={b.id}>
											<td className="px-4 py-3 text-ink-2">
												{klokkeslett(b.generert_tidspunkt)}
											</td>
											<td className="px-4 py-3">
												<span className="font-medium text-ink">
													{linje
														? `${mengde(
																linje.mengde,
																linje.parti?.produkt?.enhet ?? "",
															)} × ${linje.parti?.produkt?.navn ?? "Ukjent vare"}`
														: "—"}
												</span>
												{linje?.parti?.sporings_id && (
													// touchTargetMin 44 (design-kanon §3)
													<Link
														href={`/sporing/${linje.parti.sporings_id}`}
														className="mt-1 flex min-h-11 items-center font-mono text-xs text-primary hover:underline"
													>
														{linje.parti.sporings_id}
													</Link>
												)}
											</td>
											<td className="px-4 py-3 text-ink-2">
												{linje
													? kronerDesimal(linje.enhetspris * effektivMengde)
													: "—"}
												{mvaSats !== null && (
													<span className="block text-xs text-ink-3">
														mva {Math.round(mvaSats * 100)} %
													</span>
												)}
											</td>
											<td className="px-4 py-3 text-ink-2">
												{UTSTEDER_ETIKETT[b.utsteder] ?? b.utsteder}
											</td>
											<td className="px-4 py-3 font-mono text-xs text-ink-2">
												{b.id}
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				)}
				<p className="mt-3 text-sm text-ink-3">
					Bilagene er grunnlaget for regnskapseksport til ditt regnskapssystem.
				</p>
				{/* WEB-T24: regnskapseksport nivå 1 (kanon §9) — fil-nedlasting */}
				<div className="mt-4">
					<KnappLenke href="/portal/oppgjor/eksport" variant="secondary">
						Last ned regnskapseksport (CSV / SAF-T / EHF)
					</KnappLenke>
				</div>
			</section>

			{/* Dokumenter — samlet én gang, generert av pakk→signer (§9) */}
			<section className="mt-10">
				<h2 className="serif mb-4 text-2xl text-ink">Dokumenter</h2>
				<p className="mb-4 text-sm text-ink-2">
					Sporing, HACCP-logg og bilag-mal opprettes automatisk når du pakker og
					signerer et parti — dokumentasjonen samles her uten ekstra arbeid i
					drift.
				</p>
				{dokumentPartier.length === 0 ? (
					<p className="rounded-lg border border-border bg-surface p-6 text-ink-2">
						Ingen partier ennå — registrer et parti, så samles dokumentasjonen
						her.
					</p>
				) : (
					<div className="overflow-x-auto rounded-lg border border-border bg-surface">
						<table className="w-full text-left text-sm">
							<thead className="border-b border-border bg-subtle/50 text-ink-2">
								<tr>
									<th className="px-4 py-3 font-medium">Vare</th>
									<th className="px-4 py-3 font-medium">Sporing</th>
									<th className="px-4 py-3 font-medium">Sporingsposter</th>
									<th className="px-4 py-3 font-medium">HACCP-poster</th>
									<th className="px-4 py-3 font-medium">Bilag</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-border">
								{dokumentPartier.map((p) => {
									const maler = p.salgsbilag.filter((b) => b.er_mal).length;
									const endelige = p.salgsbilag.length - maler;
									return (
										<tr key={p.id}>
											<td className="px-4 py-3 font-medium text-ink">
												{p.produkt.navn}
											</td>
											<td className="px-4 py-3">
												<Link
													href={`/sporing/${p.sporings_id}`}
													className="inline-flex min-h-11 items-center font-mono text-xs text-primary hover:underline"
												>
													{p.sporings_id}
												</Link>
											</td>
											<td className="px-4 py-3 text-ink-2">
												{p.sporingspost.length}
											</td>
											<td className="px-4 py-3 text-ink-2">{p.haccp.length}</td>
											<td className="px-4 py-3">
												<span className="flex flex-wrap gap-1">
													{maler > 0 && (
														<Merkelapp tone="noytral">
															{maler === 1 ? "1 mal" : `${maler} maler`}
														</Merkelapp>
													)}
													{endelige > 0 && (
														<Merkelapp tone="verifisert">
															{endelige === 1
																? "1 endelig"
																: `${endelige} endelige`}
														</Merkelapp>
													)}
													{p.salgsbilag.length === 0 && (
														<span className="text-ink-3">—</span>
													)}
												</span>
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
				)}
			</section>
		</div>
	);
}

function ManglerProfil() {
	return (
		<div className="kr-container max-w-xl py-16 text-center">
			<h1 className="serif text-3xl text-ink">Mangler produsentprofil</h1>
			<p className="mt-3 text-ink-2">
				Kontoen har produsentrolle, men ingen produsentprofil. Fullfør
				onboardingen først, så finner du oppgjør og dokumenter her.
			</p>
			<div className="mt-6 flex justify-center">
				<KnappLenke href="/portal/onboarding">Til onboarding</KnappLenke>
			</div>
		</div>
	);
}
