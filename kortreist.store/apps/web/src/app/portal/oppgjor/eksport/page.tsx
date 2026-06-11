// /portal/oppgjor/eksport — WEB-T24: regnskapseksport nivå 1 (kanon §9).
// Periodevalg + nedlasting av CSV / SAF-T Financial / EHF (B2B) — bondens
// DATAGRUNNLAG for eget regnskapssystem (Visma/Tripletex/Fiken). Kortreist
// fører ikke regnskap; mapping per selger_av_rekord + mva-per-linje (§7).
//
// Server Component uten mutasjon: skjemaet er en vanlig GET tilbake til
// siden (virker uten JS), nedlastingene er lenker til /api/eksport/[format].
// Vakt: server-side rolle-vakt i page (T14-mønsteret — layouten gater kun
// innlogging); all lesing via cookie-bundet anon-klient under RLS +
// eierskapsfilter (byggespec §10).

import {
	byggBilagsgrunnlag,
	ehfKlareBilag,
} from "@kortreist/core/regnskapseksport";
import type { Metadata } from "next";
import Link from "next/link";
import { KnappLenke } from "@/components/Knapp";
import { kronerDesimal } from "@/lib/format";
import { gyldigDato, hentEksportGrunnlag } from "@/lib/regnskapseksport";
import { IngenTilgang } from "../../IngenTilgang";
import { hentPortalIdentitet } from "../../vakt";

export const metadata: Metadata = {
	title: "Regnskapseksport",
	robots: { index: false },
};

/** Nedlastingsanker stylet som Knapp-sekundær (44px target, design-kanon §3). */
const NEDLASTING_KNAPP =
	"inline-flex min-h-[44px] items-center justify-center gap-2 rounded-md " +
	"border border-border-strong bg-surface px-5 font-medium text-ink " +
	"transition-transform hover:bg-subtle active:scale-[0.98] " +
	"focus-visible:outline-2";

/** Default-periode: inneværende måned (lokal tid er uvesentlig for valget). */
function standardPeriode(): { fra: string; til: string } {
	const naa = new Date();
	const aar = naa.getFullYear();
	const maaned = naa.getMonth();
	const fra = `${aar}-${String(maaned + 1).padStart(2, "0")}-01`;
	const sisteDag = new Date(aar, maaned + 1, 0).getDate();
	const til = `${aar}-${String(maaned + 1).padStart(2, "0")}-${String(sisteDag).padStart(2, "0")}`;
	return { fra, til };
}

export default async function EksportSide({
	searchParams,
}: {
	searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
	const identitet = await hentPortalIdentitet();
	if (!identitet.erProdusent) {
		return <IngenTilgang epost={identitet.epost} />;
	}

	const sp = await searchParams;
	const standard = standardPeriode();
	const fraRaa = typeof sp.fra === "string" ? sp.fra : "";
	const tilRaa = typeof sp.til === "string" ? sp.til : "";
	const ugyldigPeriode =
		(fraRaa !== "" && !gyldigDato(fraRaa)) ||
		(tilRaa !== "" && !gyldigDato(tilRaa)) ||
		(gyldigDato(fraRaa) && gyldigDato(tilRaa) && fraRaa > tilRaa);
	const fra = gyldigDato(fraRaa) && !ugyldigPeriode ? fraRaa : standard.fra;
	const til = gyldigDato(tilRaa) && !ugyldigPeriode ? tilRaa : standard.til;
	const produsentValg = typeof sp.produsent === "string" ? sp.produsent : "";

	const svar = await hentEksportGrunnlag(
		identitet.supabase,
		identitet.brukerId ?? "",
		{ fra, til },
		/^[0-9a-f-]{36}$/i.test(produsentValg) ? produsentValg : undefined,
	);
	if (svar.status === "mangler_profil" || svar.status === "ukjent_produsent") {
		return (
			<div className="kr-container max-w-xl py-16 text-center">
				<h1 className="serif text-3xl text-ink">Mangler produsentprofil</h1>
				<p className="mt-3 text-ink-2">
					Regnskapseksporten gjelder per produsentprofil. Fullfør onboardingen
					først, så finner du eksporten her.
				</p>
				<div className="mt-6 flex justify-center">
					<KnappLenke href="/portal/onboarding">Til onboarding</KnappLenke>
				</div>
			</div>
		);
	}
	if (svar.status !== "ok") {
		// uinnlogget håndteres av vakten (redirect) — defensivt fall-tilbake.
		return <IngenTilgang epost={identitet.epost} />;
	}

	const grunnlag = byggBilagsgrunnlag(svar.linjer, svar.produsent, {
		fra,
		til,
	});
	const t = grunnlag.totaler;
	const ehfOrdrer = ehfKlareBilag(grunnlag);
	const antallRader = grunnlag.bilag.reduce((s, b) => s + b.rader.length, 0);
	const kr = (ore: number) => kronerDesimal(ore / 100);
	const qs = (ekstra?: string) =>
		`fra=${fra}&til=${til}` +
		(svar.produsenter.length > 1 ? `&produsent=${svar.produsent.id}` : "") +
		(ekstra ? `&${ekstra}` : "");

	return (
		<div className="kr-container py-10">
			{/* touchTargetMin 44 (design-kanon §3): min-h-11 på alle lenker */}
			<Link
				href="/portal/oppgjor"
				className="inline-flex min-h-11 items-center text-sm text-primary hover:underline"
			>
				← Tilbake til oppgjør og dokumenter
			</Link>
			<h1 className="serif mt-2 text-3xl text-ink">Regnskapseksport</h1>
			<p className="mt-1 max-w-2xl text-ink-2">
				{svar.produsent.navn} — last ned salgsgrunnlaget ditt for en periode og
				importer det i ditt eget regnskapssystem (Visma, Tripletex, Fiken).
				Kortreist fører ikke regnskap for deg: hver linje bærer selger-av-rekord
				og mva-sats (varer 15 %, tjenester 25 %), så bokføringen blir riktig.
			</p>

			{/* Periodevalg — vanlig GET-skjema, virker uten JavaScript */}
			<form
				method="get"
				className="mt-8 flex flex-wrap items-end gap-4 rounded-lg border border-border bg-surface p-5"
			>
				<label className="flex flex-col gap-1 text-sm text-ink-2">
					Fra og med
					<input
						type="date"
						name="fra"
						defaultValue={fra}
						required
						className="min-h-11 rounded-md border border-border-strong bg-surface px-3 text-ink"
					/>
				</label>
				<label className="flex flex-col gap-1 text-sm text-ink-2">
					Til og med
					<input
						type="date"
						name="til"
						defaultValue={til}
						required
						className="min-h-11 rounded-md border border-border-strong bg-surface px-3 text-ink"
					/>
				</label>
				{svar.produsenter.length > 1 && (
					<label className="flex flex-col gap-1 text-sm text-ink-2">
						Produsent
						<select
							name="produsent"
							defaultValue={svar.produsent.id}
							className="min-h-11 rounded-md border border-border-strong bg-surface px-3 text-ink"
						>
							{svar.produsenter.map((p) => (
								<option key={p.id} value={p.id}>
									{p.navn}
								</option>
							))}
						</select>
					</label>
				)}
				<button
					type="submit"
					className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-5 font-medium text-on-primary transition-transform hover:bg-primary-pressed active:scale-[0.98]"
				>
					Vis periode
				</button>
			</form>
			{ugyldigPeriode && (
				<p className="mt-2 text-sm text-error" role="alert">
					Ugyldig periode — viser {fra} til {til} i stedet.
				</p>
			)}

			{/* Periodens grunnlag (samme tall som filene — rå DB-linjer) */}
			<section className="mt-8">
				<h2 className="serif mb-4 text-2xl text-ink">
					Grunnlag {fra} – {til}
				</h2>
				{antallRader === 0 ? (
					<p className="rounded-lg border border-border bg-surface p-6 text-ink-2">
						Ingen betalte ordrelinjer på dine varer i perioden. Filene kan
						fortsatt lastes ned, men vil være tomme for bilag.
					</p>
				) : (
					<dl className="grid gap-4 sm:grid-cols-3">
						<div className="rounded-lg border border-border bg-surface p-5">
							<dt className="text-sm text-ink-3">
								Varesalg (eks. mva, {grunnlag.bilag.length}{" "}
								{grunnlag.bilag.length === 1 ? "ordre" : "ordrer"})
							</dt>
							<dd className="serif text-3xl text-ink">{kr(t.vareNettoOre)}</dd>
							<dd className="mt-1 text-xs text-ink-3">
								+ mva 15 %: {kr(t.vareMvaOre)} — derav agent-linjer (du er
								selger) {kr(t.agentVareNettoOre)} og Kortreist-linjer
								(prinsipal) {kr(t.prinsipalVareNettoOre)}
							</dd>
						</div>
						<div className="rounded-lg border border-border bg-surface p-5">
							<dt className="text-sm text-ink-3">
								Kortreist-provisjon (tjeneste)
							</dt>
							<dd className="serif text-3xl text-ink">
								{kr(t.provisjonNettoOre)}
							</dd>
							<dd className="mt-1 text-xs text-ink-3">
								+ mva 25 %: {kr(t.provisjonMvaOre)} — fradragsberettiget kostnad
								i ditt regnskap
							</dd>
						</div>
						<div className="rounded-lg border border-border bg-surface p-5">
							<dt className="text-sm text-ink-3">
								Brutto varesalg (inkl. mva)
							</dt>
							<dd className="serif text-3xl text-primary">
								{kr(t.vareBruttoOre)}
							</dd>
							<dd className="mt-1 text-xs text-ink-3">
								{antallRader} eksportrader i perioden
							</dd>
						</div>
					</dl>
				)}
			</section>

			{/* Nedlastinger — rene <a>-ankere, IKKE next/link: nedlastings-URL-er
			    skal ikke RSC-prefetches (gir 400-støy) eller klient-rutes;
			    serveren svarer med Content-Disposition: attachment. */}
			<section className="mt-10">
				<h2 className="serif mb-4 text-2xl text-ink">Last ned</h2>
				<div className="grid gap-4 sm:grid-cols-3">
					<div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
						<h3 className="font-medium text-ink">CSV</h3>
						<p className="text-sm text-ink-2">
							Alle ordrelinjene dine med netto, mva og brutto per linje —
							semikolonseparert, klar for import eller regnskapsfører.
						</p>
						<a
							href={`/api/eksport/csv?${qs()}`}
							download
							className={`${NEDLASTING_KNAPP} mt-auto`}
						>
							Last ned CSV
						</a>
					</div>
					<div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
						<h3 className="font-medium text-ink">SAF-T Financial</h3>
						<p className="text-sm text-ink-2">
							Standardformatet til Skatteetaten (v1.30) med kontoer, mva-koder
							(31/15 %, 1/25 %) og balanserte bilag per ordre.
						</p>
						<a
							href={`/api/eksport/saft?${qs()}`}
							download
							className={`${NEDLASTING_KNAPP} mt-auto`}
						>
							Last ned SAF-T
						</a>
					</div>
					<div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-5">
						<h3 className="font-medium text-ink">EHF (B2B)</h3>
						<p className="text-sm text-ink-2">
							Elektronisk faktura (Peppol BIS Billing 3.0) per B2B-ordre der du
							er selger av rekord. Gjelder kun bedriftssalg.
						</p>
						{ehfOrdrer.length === 0 ? (
							<p className="mt-auto rounded-md bg-subtle px-3 py-2 text-sm text-ink-3">
								Ingen B2B-ordrer i perioden.
							</p>
						) : (
							<ul className="mt-auto flex flex-col gap-2">
								{ehfOrdrer.map((b) => (
									<li key={b.ordreId}>
										<a
											href={`/api/eksport/ehf?${qs(`ordre=${b.ordreId}`)}`}
											download
											className={`${NEDLASTING_KNAPP} w-full`}
										>
											EHF for ordre {b.ordreId.slice(0, 8)}…
										</a>
									</li>
								))}
							</ul>
						)}
					</div>
				</div>
				<p className="mt-4 max-w-2xl text-xs text-ink-3">
					Direkte overføring til Tripletex, Fiken og Visma eAccounting (API)
					kommer senere — filene over dekker det samme datagrunnlaget.
				</p>
			</section>
		</div>
	);
}
