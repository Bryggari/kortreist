// IngenTilgang — WEB-T14: avvisningsvisning for innloggede uten produsentrolle
// (kanon §2: bondeportalen er forbeholdt produsenter). Rendres av layout og
// page i stedet for portalinnhold — ingen portaldata hentes eller vises.

import { KnappLenke } from "@/components/Knapp";

export function IngenTilgang({ epost }: { epost?: string }) {
	return (
		<div className="kr-container py-16">
			<div className="mx-auto max-w-md text-center">
				<h1 className="serif text-3xl text-ink">Ingen tilgang</h1>
				<p className="mt-3 text-ink-2">
					Bondeportalen er forbeholdt produsenter.
					{epost ? (
						<>
							{" "}
							Du er innlogget som{" "}
							<strong className="font-medium">{epost}</strong>, og kontoen har
							ikke produsentrolle.
						</>
					) : (
						" Kontoen din har ikke produsentrolle."
					)}
				</p>
				<p className="mt-2 text-sm text-ink-3">
					Selger du mat fra egen gård? Les hvordan du kommer i gang.
				</p>
				<div className="mt-6 flex flex-wrap justify-center gap-3">
					<KnappLenke href="/for-bonder">For bønder</KnappLenke>
					<KnappLenke href="/butikk" variant="secondary">
						Til butikken
					</KnappLenke>
				</div>
			</div>
		</div>
	);
}
