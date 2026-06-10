// Merking — lovpålagt merking per kategori (funksjonsspec §4.2 / varematrise §5).
// Rendres server-side fra MerkeFelt[] bygd av @kortreist/core/web/merking,
// som leser produkt.juridisk_status (jsonb) via §5-aksessorene i core
// (håndheves ved opprettelse, vises ved salg). Advarsler bæres av FORM
// (etikett-tekst «Advarsel» + ikon), ikke farge alene (design-kanon §4).

import type { MerkeFelt } from "@kortreist/core/web/merking";

export function Merking({ felter }: { felter: MerkeFelt[] }) {
	return (
		<dl className="divide-y divide-border" data-merking>
			{felter.map((m) => (
				<div
					key={m.etikett}
					className="flex justify-between gap-4 py-2.5"
					data-merkefelt={m.etikett}
				>
					<dt className="text-ink-3">{m.etikett}</dt>
					<dd
						className={`text-right ${
							m.advarsel ? "font-medium text-warning" : "text-ink"
						}`}
					>
						{m.advarsel && (
							<svg
								viewBox="0 0 16 16"
								className="mr-1 inline-block h-3.5 w-3.5 align-[-2px]"
								aria-hidden="true"
							>
								<path
									d="M8 1.6 15 14H1L8 1.6zM7.3 6v4h1.4V6H7.3zm0 5.2v1.5h1.4v-1.5H7.3z"
									fill="currentColor"
								/>
							</svg>
						)}
						{m.verdi}
					</dd>
				</div>
			))}
		</dl>
	);
}
