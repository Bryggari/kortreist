// Anmeldelser — lese/skrive-flate på produktsiden (WEB-T33, funksjonsspec
// §4.8 / kanon §18.4-G3). Server Component (curl-/agent-lesbar SSR, ingen
// klient-JS kreves for verken visning eller innsending).
//
// LESE: snitt + antall + liste. LAVE RATINGER VISES ÆRLIG (read-modellen
// filtrerer aldri bort rating < 5,0 — ingen mørke mønstre, §1-tillit).
// Verifisert-kjøper-merket vises der verifisert_kjoper er sann (DB-utledet,
// 0019). SKRIVE: skjemaet rendres KUN når `kanSkrive` (innlogget bruker med
// betalt ordrelinje på varen — utledet server-side via er_verifisert_kjoper).
// Ikke-kjøper og uinnlogget ser INGEN skrive-flate, kun en ærlig forklaring.
// Formen poster vanlig multipart til /api/anmeldelse (fungerer uten JS;
// PRG-redirect tilbake med ?anmeldelse=… for kvittering).

import type { AnmeldelseSammendrag } from "@kortreist/core/web/db";
import { Knapp, KnappLenke } from "@/components/Knapp";
import { Merkelapp } from "@/components/Merkelapp";
import { Vurdering } from "@/components/Vurdering";

type Kvittering = "ok" | "ugyldig" | "avvist" | "uinnlogget" | "feil" | null;

/** Heltallsvurdering vist som fylte/tomme stjerner per anmeldelse (ærlig form). */
function RadVurdering({ rating, uid }: { rating: number; uid: string }) {
	return <Vurdering snitt={rating} antall={0} uid={uid} visTekst={false} />;
}

const KVITTERING_TEKST: Record<Exclude<Kvittering, null>, string> = {
	ok: "Takk! Anmeldelsen din er publisert.",
	ugyldig: "Velg en vurdering fra 1 til 5 stjerner.",
	avvist:
		"Bare verifiserte kjøpere kan anmelde denne varen. Du må ha en betalt ordre på varen.",
	uinnlogget: "Logg inn og prøv igjen.",
	feil: "Noe gikk galt. Prøv igjen senere.",
};

export function Anmeldelser({
	partiId,
	sammendrag,
	kanSkrive,
	erInnlogget,
	kvittering = null,
}: {
	partiId: string;
	sammendrag: AnmeldelseSammendrag;
	/** Server-utledet: innlogget bruker MED betalt ordrelinje på varen (RLS-gaten). */
	kanSkrive: boolean;
	erInnlogget: boolean;
	kvittering?: Kvittering;
}) {
	const { snitt, antall, anmeldelser } = sammendrag;

	return (
		<section
			className="mt-12"
			aria-labelledby="anmeldelser-tittel"
			id="anmeldelser"
		>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 id="anmeldelser-tittel" className="serif text-xl text-ink">
					Anmeldelser
				</h2>
				{antall > 0 && (
					<Vurdering snitt={snitt} antall={antall} uid="anm-snitt" />
				)}
			</div>

			{/* Kvittering etter innsending (PRG, uten JS). */}
			{kvittering && (
				<p
					className={`mt-3 rounded-md border p-3 text-sm ${
						kvittering === "ok"
							? "border-success/30 bg-success/10 text-ink-2"
							: "border-warning/30 bg-warning/10 text-ink-2"
					}`}
					data-anmeldelse-kvittering={kvittering}
					role="status"
				>
					{KVITTERING_TEKST[kvittering]}
				</p>
			)}

			{antall === 0 ? (
				<p className="mt-4 text-ink-3" data-anmeldelser-tom="true">
					Ingen anmeldelser ennå. Verifiserte kjøpere kan være først ute.
				</p>
			) : (
				<ul className="mt-5 divide-y divide-border">
					{anmeldelser.map((a) => (
						<li key={a.id} className="py-4" data-anmeldelse-id={a.id}>
							<div className="flex flex-wrap items-center gap-2.5">
								<RadVurdering rating={a.rating} uid={`anm-${a.id}`} />
								<span
									className="text-sm font-medium text-ink"
									data-anmeldelse-rating={a.rating}
								>
									{a.rating.toFixed(1)}
								</span>
								<span className="text-sm text-ink-3">· {a.navn}</span>
								{a.verifisert_kjoper && (
									<Merkelapp tone="verifisert">Verifisert kjøper</Merkelapp>
								)}
								<span className="ml-auto text-xs text-ink-3">{a.dato}</span>
							</div>
							{a.tekst && <p className="mt-2 text-ink-2">{a.tekst}</p>}
						</li>
					))}
				</ul>
			)}

			{/* SKRIVE-flate — kun for verifiserte kjøpere. Ikke-kjøper/uinnlogget
			    ser ingen form, kun ærlig forklaring (ingen falsk affordance). */}
			<div className="mt-8 rounded-lg border border-border bg-surface p-5">
				{kanSkrive ? (
					<form
						method="post"
						action="/api/anmeldelse"
						className="space-y-4"
						data-anmeldelse-skjema="true"
					>
						<h3 className="serif text-lg text-ink">Skriv en anmeldelse</h3>
						<input type="hidden" name="parti_id" value={partiId} />

						<fieldset>
							<legend className="text-sm font-medium text-ink">
								Din vurdering
							</legend>
							{/* Radioknapper 5→1 (uten JS): default 5, men ALLE verdier
							    valgbare — lave ratinger skal kunne avgis (ingen mørke
							    mønstre). Hele etiketten er ett 44px-touch-target
							    (design-kanon §8) — input + tall ligger inni klikkflaten. */}
							<div className="mt-2 flex flex-wrap gap-2">
								{[5, 4, 3, 2, 1].map((n) => (
									<label
										key={n}
										className="inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border px-3 text-sm text-ink-2 hover:bg-subtle"
									>
										<input
											type="radio"
											name="rating"
											value={n}
											defaultChecked={n === 5}
											required
											className="h-4 w-4 accent-[var(--color-primary)]"
										/>
										{n}
									</label>
								))}
							</div>
						</fieldset>

						<label className="block">
							<span className="text-sm font-medium text-ink">
								Kommentar (valgfritt)
							</span>
							<textarea
								name="tekst"
								rows={3}
								maxLength={2000}
								placeholder="Hvordan var varen?"
								className="mt-1 min-h-[44px] w-full rounded-md border border-border bg-surface p-3 text-ink focus-visible:outline-2"
							/>
						</label>

						<Knapp type="submit" variant="primary">
							Publiser anmeldelse
						</Knapp>
					</form>
				) : (
					<div data-anmeldelse-skjema="false">
						{erInnlogget ? (
							<p className="text-sm text-ink-3">
								Bare verifiserte kjøpere kan anmelde denne varen. Når du har en
								betalt ordre på varen, kan du legge igjen en vurdering.
							</p>
						) : (
							<>
								<p className="text-sm text-ink-3">
									Bare verifiserte kjøpere kan anmelde varer de har kjøpt.
								</p>
								{/* Innloggings-affordansen er en egen 44px-knappflate
								    (design-kanon §8), ikke en inline tekstlenke. */}
								<KnappLenke href="/login" variant="secondary" className="mt-3">
									Logg inn for å anmelde
								</KnappLenke>
							</>
						)}
					</div>
				)}
			</div>
		</section>
	);
}
