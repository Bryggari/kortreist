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

export function PartiKort({
	b,
	vurdering,
}: {
	b: BeriketParti;
	vurdering?: { snitt: number; antall: number } | null;
}) {
	const { parti, produkt, produsent } = b;
	const utsolgt = kjopbarMengde(parti) <= 0 || parti.status === "utsolgt";
	const rabatt = rabattProsent(parti);
	const pris = prisInklMva(parti.pris_grunnlag);
	const stedOgRegion = [produsent.sted, produsent.region]
		.filter(Boolean)
		.join(", ");

	return (
		<article className="group flex flex-col overflow-hidden rounded-lg border border-border bg-surface shadow-[var(--shadow-sm)] transition-shadow hover:shadow-[var(--shadow-md)]">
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

			<div className="flex flex-1 flex-col gap-2 p-4">
				<div className="flex items-center justify-between gap-2 text-sm text-ink-2">
					<span>
						{produsent.navn}
						{stedOgRegion ? ` · ${stedOgRegion}` : ""}
					</span>
				</div>
				<Link href={`/vare/${parti.id}`}>
					<h3 className="serif text-lg leading-tight text-ink group-hover:text-primary">
						{produkt.navn}
					</h3>
				</Link>

				<ProvenyBadge andel={parti.proveny_andel} className="self-start" />

				{/* Hentested (§4.1). Avstand fra kjøper legges på når kjøper-geo
				    finnes (WEB-T26) — vises ikke før den kan beregnes ærlig. */}
				{parti.hentested && (
					<p className="text-sm text-ink-3">{`Henting: ${parti.hentested}`}</p>
				)}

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
