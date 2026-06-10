// /login — WEB-T04: innlogging/utlogging med cookie-basert Supabase-sesjon.
// Server component: sesjonen leses server-side med getUser() (verifisert mot
// Auth-serveren), så innlogget-tilstanden i HTML-en er selve beviset på at
// cookie-sesjonen lever over SSR (verify-WEB-T04 (c) leser den uten JS).
// Skjemaet er vanlig HTML-form (POST → route handler → 303 tilbake, PRG) og
// fungerer uten JavaScript. KUN auth + sesjon (scope-lås T04): ingen
// portal-UI (T14), ingen Vipps-identitet.

import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Knapp } from "@/components/Knapp";
import { lagSupabaseServerKlient } from "@/lib/supabase-ssr";
import { SesjonsLytter } from "./SesjonsLytter";

export const metadata: Metadata = {
	title: "Logg inn",
	robots: { index: false },
};

const FEILMELDINGER: Record<string, string> = {
	ugyldig: "Feil epost eller passord.",
	validering: "Fyll inn gyldig epost og passord.",
	ukjent: "Innlogging feilet. Prøv igjen om litt.",
};

const FELT =
	"min-h-11 w-full rounded-md border border-border-strong bg-surface px-4 text-ink placeholder:text-ink-3 focus-visible:outline-2 focus-visible:outline-primary";

export default async function LoggInnSide({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const { feil } = await searchParams;
	const supabase = lagSupabaseServerKlient(await cookies());
	const {
		data: { user: bruker },
	} = await supabase.auth.getUser();

	const feilkode = Array.isArray(feil) ? feil[0] : feil;
	const feilmelding = feilkode
		? (FEILMELDINGER[feilkode] ?? FEILMELDINGER.ukjent)
		: null;

	return (
		<div className="kr-container py-10">
			<SesjonsLytter />
			<div className="mx-auto max-w-md">
				<h1 className="serif text-3xl text-ink">
					{bruker ? "Min konto" : "Logg inn"}
				</h1>
				{bruker ? (
					<section
						aria-label="Sesjonsstatus"
						className="mt-6 rounded-lg border border-border bg-surface p-6"
					>
						<p className="text-ink">
							Innlogget som{" "}
							<strong className="font-medium">{bruker.email}</strong>
						</p>
						<p className="mt-1 text-sm text-ink-2">
							Sesjonen følger deg på tvers av sider — også uten JavaScript.
						</p>
						<form method="post" action="/api/auth/utlogging" className="mt-6">
							<Knapp type="submit" variant="secondary" full>
								Logg ut
							</Knapp>
						</form>
					</section>
				) : (
					<form
						method="post"
						action="/api/auth/innlogging"
						className="mt-6 rounded-lg border border-border bg-surface p-6"
					>
						{feilmelding && (
							<p
								role="alert"
								className="mb-4 rounded-md border border-error px-4 py-3 text-sm text-error"
							>
								{feilmelding}
							</p>
						)}
						<div>
							<label
								htmlFor="epost"
								className="mb-1 block text-sm font-medium text-ink"
							>
								Epost
							</label>
							<input
								id="epost"
								name="epost"
								type="email"
								required
								autoComplete="email"
								className={FELT}
							/>
						</div>
						<div className="mt-4">
							<label
								htmlFor="passord"
								className="mb-1 block text-sm font-medium text-ink"
							>
								Passord
							</label>
							<input
								id="passord"
								name="passord"
								type="password"
								required
								autoComplete="current-password"
								className={FELT}
							/>
						</div>
						<Knapp type="submit" full className="mt-6">
							Logg inn
						</Knapp>
					</form>
				)}
			</div>
		</div>
	);
}
