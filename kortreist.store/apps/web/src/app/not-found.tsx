// not-found — egendefinert 404 (§a11y: tydelig vei tilbake).

import { KnappLenke } from "@/components/Knapp";

export default function IkkeFunnet() {
	return (
		<div className="kr-container max-w-lg py-24 text-center">
			<p className="serif text-6xl text-primary">404</p>
			<h1 className="serif mt-3 text-3xl text-ink">Fant ikke siden</h1>
			<p className="mt-3 text-ink-2">
				Varen kan være utsolgt, eller lenken kan ha endret seg. Prøv butikken.
			</p>
			<div className="mt-6 flex justify-center gap-3">
				<KnappLenke href="/butikk">Til butikken</KnappLenke>
				<KnappLenke href="/" variant="secondary">
					Til forsiden
				</KnappLenke>
			</div>
		</div>
	);
}
