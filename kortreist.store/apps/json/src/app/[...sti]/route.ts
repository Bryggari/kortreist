// Catch-all — maskinlesbar 404 for ukjente stier (WEB-T48, spec/06 §M2:
// deterministisk feilfangst; aldri en HTML-feilside i agent-kanalen).
// Statiske ruter vinner alltid over denne (Next-rutepresedens).

import { feilSvar } from "@/lib/svar";

export const dynamic = "force-dynamic";

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ sti: string[] }> },
) {
	const { sti } = await params;
	return feilSvar(
		404,
		"ukjent_sti",
		`Ingen ressurs på /${sti.join("/")}. Gyldige endepunkt står i manifestet på /.`,
	);
}
