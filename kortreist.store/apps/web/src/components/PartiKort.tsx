// PartiKort — varekort i katalog (WEB-T05, funksjonsspec §4.1). Hvert kort:
// produkt, gård + region, kvalitetsklasse, pris inkl. 15 % mva, enhetspris
// (kr/kg | kr/L | kr/stk), hentested, proveny-badge. Tillit i kjøpsøyeblikket.
// Ingen mock-lesning her: vurdering sendes inn som prop av call-site
// (DB-anmeldelser når de finnes — kanon §18.5). Avstand fra kjøper vises
// først når kjøper-posisjon finnes (by-/feltvalg, WEB-T26) — aldri gjettet.

import Link from "next/link";
import type { BeriketParti, Kvalitetsklasse } from "@/lib/domene";
import {
	KLASSE_ETIKETT,
	kjopbarMengde,
	prisInklMva,
	rabattProsent,
} from "@/lib/domene";
import { enhetspris, jamforpris } from "@/lib/format";
import { HjerteToggle } from "./HjerteToggle";
import { KrBilde } from "./KrBilde";
import { LeggIKurv } from "./LeggIKurv";
import { Merkelapp } from "./Merkelapp";
import { ProvenyBadge } from "./ProvenyBadge";
import { Vurdering } from "./Vurdering";

// Klasse 2 / B / E er ukurant-/reddet-klasser (fremhevet tone); 1/A er nøytral.
const KLASSE_TONE: Record<Kvalitetsklasse, "klasse2" | "noytral"> = {
	"1_kurant": "noytral",
	"2_ukurant": "klasse2",
	A: "noytral",
	B: "klasse2",
	E: "klasse2",
};

// Avstand i km med ÉN desimal, nb-NO (konsekvent format, WEB-T27 §4.1:
// «hentested + avstand fra kjøper»). Vises kun når call-site kan beregne
// den ærlig (valgt nedslagsfelt → feltsenter, T26/T27) — aldri gjettet.
const KM_FORMAT = new Intl.NumberFormat("nb-NO", {
	minimumFractionDigits: 1,
	maximumFractionDigits: 1,
});

export function PartiKort({
	b,
	vurdering,
	avstandKm,
}: {
	b: BeriketParti;
	vurdering?: { snitt: number; antall: number } | null;
	/** Avstand kjøper→hentested i km (WEB-T27). Utelatt/null = vises ikke. */
	avstandKm?: number | null;
}) {
	const { parti, produkt, produsent } = b;
	const utsolgt = kjopbarMengde(parti) <= 0 || parti.status === "utsolgt";
	const rabatt = rabattProsent(parti);
	const pris = prisInklMva(parti.pris_grunnlag);
	const stedOgRegion = [produsent.sted, produsent.region]
		.filter(Boolean)
		.join(", ");
	// WEB-T42 (angrl. § 9 a (1) b + vilkår §2): selgerlinjen «Selges av …» per
	// varekort, slik at forbrukeren får vern-informasjonen FØR kjøp.
	// «(næringsdrivende)» KUN på grunnlag av lagret egenerklæring (0028-flagget
	// via produsent_katalog) — uten erklæring vises navnet uten status-påstand
	// (aldri falskt). Selger av rekord 'kortreist' (0001, §7): Kortreist selv
	// er selger, og tilbyderen av markedsplassen er næringsdrivende (vilkår §2).
	const selgerTekst =
		parti.selger_av_rekord === "kortreist"
			? "Selges av Kortreist (næringsdrivende)"
			: `Selges av ${produsent.navn}${produsent.naeringsdrivende ? " (næringsdrivende)" : ""}`;
	// Hentested + avstand på ÉN linje (én tekstnode — curl-/LLM-lesbar SSR).
	// Uten avstand-prop er strengen identisk med før T27 (bakoverkompatibelt
	// for /sok, WEB-T20). Avstand alene vises hvis hentested-navn mangler.
	const henteTekst = [
		parti.hentested ? `Henting: ${parti.hentested}` : null,
		avstandKm != null ? `${KM_FORMAT.format(avstandKm)} km fra deg` : null,
	]
		.filter(Boolean)
		.join(" · ");

	return (
		<article className="group relative flex flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-[var(--shadow-sm)] transition-shadow hover:shadow-[var(--shadow-md)]">
			<Link href={`/vare/${parti.id}`} className="block">
				<div className="relative aspect-[4/3]">
					<KrBilde
						bildeUrl={produkt.bilde_url}
						kategori={produkt.kategori}
						navn={produkt.navn}
						sizes="(max-width: 768px) 100vw, 360px"
						className="h-full w-full"
					/>
					<div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
						<Merkelapp tone={KLASSE_TONE[parti.kvalitetsklasse]}>
							{KLASSE_ETIKETT[parti.kvalitetsklasse]}
						</Merkelapp>
						{rabatt ? <Merkelapp tone="rabatt">−{rabatt} %</Merkelapp> : null}
					</div>
				</div>
			</Link>
			{/* Favoritt (WEB-T22) — søsken av lenken (aldri knapp-i-lenke),
			    posisjonert over bildets høyre hjørne. */}
			<HjerteToggle
				type="produkt"
				malId={produkt.id}
				navn={produkt.navn}
				className="absolute right-3 top-3 z-10"
			/>

			<div className="flex flex-1 flex-col gap-2 p-4">
				<div className="flex items-center justify-between gap-2 text-sm text-ink-2">
					{/* ÉN tekstnode (template literal) — curl-/LLM-lesbar SSR. */}
					<span>{`${selgerTekst}${stedOgRegion ? ` · ${stedOgRegion}` : ""}`}</span>
				</div>
				<Link href={`/vare/${parti.id}`}>
					<h3 className="serif text-lg leading-tight text-ink group-hover:text-primary">
						{produkt.navn}
					</h3>
				</Link>

				<ProvenyBadge andel={parti.proveny_andel} className="self-start" />

				{/* Hentested + avstand fra kjøper (§4.1, WEB-T27). Avstanden kommer
				    fra call-site (feltsenter → hentested) — vises kun når den kan
				    beregnes ærlig (valgt nedslagsfelt). */}
				{henteTekst && <p className="text-sm text-ink-3">{henteTekst}</p>}

				{vurdering && (
					<Vurdering
						snitt={vurdering.snitt}
						antall={vurdering.antall}
						uid={`kort-${parti.id}`}
					/>
				)}

				<div className="mt-auto flex items-end justify-between gap-2 pt-2">
					<div>
						<p className="text-lg font-semibold text-ink">
							{enhetspris(pris, produkt.enhet)}
						</p>
						{rabatt && parti.ordinaer_pris ? (
							<p className="text-sm text-ink-3 line-through">
								{enhetspris(prisInklMva(parti.ordinaer_pris), produkt.enhet)}
							</p>
						) : null}
						{/* Én sammenhengende tekstnode (template literal) — SSR-HTML uten
						    React-kommentarskiller, lesbar for curl/LLM-konsumenter. */}
						<p className="text-xs text-ink-3">
							{`Enhetspris ${jamforpris(pris, produkt.enhet)} · inkl. mva`}
						</p>
					</div>
				</div>

				<div className="pt-1">
					<LeggIKurv partiId={parti.id} utsolgt={utsolgt} full />
				</div>
			</div>
		</article>
	);
}
