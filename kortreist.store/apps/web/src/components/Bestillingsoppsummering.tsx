// Bestillingsoppsummering — WEB-T36 (angrerettloven § 16, lovtekst LEST fra
// kanonisk speil, canonical hash sha256:0259b0ae…):
//
//   § 16 (1): «skal den næringsdrivende tydelig og i fremhevet form gjøre
//   forbrukeren oppmerksom på opplysningene fastsatt i § 8 første ledd
//   bokstav a, e, og n umiddelbart før forbrukeren foretar bestillingen.»
//
// Komponenten ER den fremhevede formen: nøkkelopplysningene samlet i ÉN
// token-styrt, visuelt fremhevet seksjon, og bestillingsknappen (children)
// rendres som NESTE søsken etter opplysningsblokken — ingen andre seksjoner
// imellom. Strukturen er dermed verifiserbar i rendret DOM (verify-WEB-T36).
//
// Innholdet dekker (per ordre WEB-T36 / juridisk funn #13):
//   § 8 (1) a  varens viktigste egenskaper → mengde × produktnavn + produsent
//   § 8 (1) e  samlet pris medregnet avgifter + tilleggskostnader til levering
//              → linjebeløp, leveringsvalg/-kostnad, «Herav mva», total inkl. mva
//   § 8 (1) n  (avtalens varighet/bindingstid) — ikke relevant: engangskjøp,
//              ingen abonnement/bindingstid å opplyse om («der dette er relevant»)
//   + angrerett-status per linje (T35, § 8 (1) h/k via linjeMerker) og
//   selger-av-rekord per linje (§ 9 a / §7-kontrakten).
//
// Ren presentasjonskomponent uten hooks/state: ALLE beløp kommer fra ordre-
// utkastet (DB-rader via core-kontrakten §7) — ingenting estimeres her.
// linjeMerker eies av kallestedet (CheckoutSkjema) slik at T35-/T38-merkene
// (angrerett + akseptert avvik) avgis der de juridisk hører hjemme.

import type { OrdreLinjeUtkast, OrdreUtkast } from "@kortreist/core/domene";
import type { ReactNode } from "react";
import { kroner, kronerDesimal } from "@/lib/format";

export const SELGER_ETIKETT: Record<string, string> = {
	produsent: "Selger: bonden",
	kortreist: "Selger: Kortreist",
};

export function mvaProsent(sats: number): string {
	return `${Math.round(sats * 100)} % mva`;
}

export function Bestillingsoppsummering({
	utkast,
	leveringsvalg,
	leveringssted,
	linjeMerker,
	avrundingOre = 0,
	children,
}: {
	/** Ordreutkastet fra beginOrder (§7-kontrakten) — DB-beregnede beløp. */
	utkast: OrdreUtkast;
	leveringsvalg: "henting" | "levering";
	/** Hentested + slot, eller leveringsadresse — § 8 (1) e/g-opplysningen. */
	leveringssted: string;
	/** Per-linje-merker fra kallestedet: angrerett-status (T35) og akseptert
	 *  avvik (T38) — rendres INNE i nøkkelopplysningsblokken. */
	linjeMerker?: (linje: OrdreLinjeUtkast) => ReactNode;
	/** WEB-T39 (mfl. § 11 (4) / §14-R6): AKTIVT VALGT frivillig avrunding i
	 *  heltall øre. > 0 gir EGEN linje i opplysningsblokken og total som
	 *  inkluderer avrundingen (§ 8 (1) e: samlet pris == det som betales).
	 *  Default 0 = ikke valgt: ingen linje, markup identisk med før. */
	avrundingOre?: number;
	/** § 16 (2)-knappen («bestilling med forpliktelse til å betale») — rendres
	 *  som neste søsken etter opplysningsblokken, i samme seksjon. */
	children: ReactNode;
}) {
	return (
		<section
			aria-labelledby="bestillingsoppsummering-tittel"
			data-bestillingsoppsummering
			className="mt-5 rounded-lg border-2 border-primary bg-primary/5 p-5"
		>
			<h3
				id="bestillingsoppsummering-tittel"
				className="serif text-lg text-ink"
			>
				Det du bestiller nå
			</h3>
			<div data-nokkelopplysninger className="mt-3">
				<ul className="space-y-3 border-b border-border pb-3">
					{utkast.linjer.map((l) => (
						<li
							key={`${l.parti_id}-${l.linjetype}`}
							className="flex items-start justify-between gap-3 text-sm"
						>
							<span>
								<span className="font-medium text-ink">
									{l.linjetype === "vare" ? `${l.mengde} × ` : ""}
									{l.produkt_navn}
								</span>
								<span className="block text-xs text-ink-2">
									{SELGER_ETIKETT[l.selger_av_rekord] ??
										`Selger: ${l.selger_av_rekord}`}{" "}
									({l.produsent_navn}) · {mvaProsent(l.mva_sats)}
								</span>
								{linjeMerker?.(l)}
							</span>
							<span className="text-ink">{kroner(l.linjebelop_inkl_mva)}</span>
						</li>
					))}
				</ul>
				<dl className="mt-3 space-y-2 text-sm">
					<div className="flex justify-between gap-3">
						<dt className="shrink-0 text-ink-2">
							{leveringsvalg === "henting" ? "Henting" : "Hjemlevering"}
						</dt>
						<dd className="text-right text-ink">
							{leveringssted}
							{" · "}
							{leveringsvalg === "henting" ? (
								<span className="text-success">Gratis</span>
							) : (
								kroner(utkast.leveringsgebyr_inkl_mva)
							)}
						</dd>
					</div>
					<div className="flex justify-between text-ink-3">
						<dt>Herav mva</dt>
						<dd>{kroner(utkast.mva_total)}</dd>
					</div>
					{avrundingOre > 0 && (
						<div
							data-avrunding-linje
							className="flex justify-between text-ink-2"
						>
							<dt>Frivillig avrunding — uavkortet til stiftelsen</dt>
							<dd className="text-ink">{kronerDesimal(avrundingOre / 100)}</dd>
						</div>
					)}
					<div className="mt-1 flex items-baseline justify-between gap-3 border-t border-border pt-3">
						<dt className="font-semibold text-ink">
							Totalt å betale inkl. mva
						</dt>
						<dd className="serif text-2xl text-ink">
							{kroner(
								// Øre-aritmetikk (heltall) — aldri flyttallssum på pengeveien.
								(Math.round(utkast.total_inkl_mva * 100) + avrundingOre) / 100,
							)}
						</dd>
					</div>
				</dl>
			</div>
			{children}
		</section>
	);
}
