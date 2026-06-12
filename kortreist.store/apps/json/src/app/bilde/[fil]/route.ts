// GET /bilde/{fil} — agent-vennlig bilde-levering (WEB-T52, spec/06 §M5b
// lag 1): stabile, uautentiserte, JS-frie URL-er med forutsigbar sti per
// parti_id, korrekt content-type og cache-headere. Serverer KUN ferdig
// genererte filer fra pipeline-cachen (generering skjer ved seed/opplasting
// — aldri per forespørsel):
//   {parti_id}.jpg              — stor variant (kanonisk; sidecar-paret)
//   {parti_id}-medium.jpg       — medium variant
//   {parti_id}-thumbnail.jpg    — thumbnail (svak agent velger minste)
//   {parti_id}.json / .md       — sidecar-dokument (tekst-speilet proveny)
// Hver jpg har innbrent brand-/proveny-stempel + EXIF/XMP + C2PA innebygd.
// Ukjent/ikke-generert fil → maskinlesbar 404 med remediation (§M2).

import { gyldigBildeFilnavn, lesBildeFil } from "@/lib/bilder";
import { feilMedRemediation } from "@/lib/svar";

export const dynamic = "force-dynamic";

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ fil: string }> },
) {
	const { fil } = await params;

	if (!gyldigBildeFilnavn(fil)) {
		return feilMedRemediation(
			404,
			"ukjent_bildefil",
			`«${fil}» er ikke et gyldig bildefilnavn.`,
			"Gyldige former: {parti_id}.jpg, {parti_id}-medium.jpg, {parti_id}-thumbnail.jpg, {parti_id}.json, {parti_id}.md — parti_id finnes i /katalog og /feed.jsonl (feltet kortreist.bilde).",
		);
	}

	const bildeFil = await lesBildeFil(fil);
	if (!bildeFil) {
		return feilMedRemediation(
			404,
			"bilde_ikke_generert",
			`Ingen generert bildefil «${fil}».`,
			"Varens bilde-URL-er står i kortreist.bilde i /feed.jsonl og i sidecaren {parti_id}.json — bruk en URL derfra. Finnes varen uten bilde-blokk, har den ikke generert bilde ennå.",
		);
	}

	return new Response(new Uint8Array(bildeFil.innhold), {
		status: 200,
		headers: {
			"Content-Type": bildeFil.contentType,
			"Content-Length": String(bildeFil.innhold.byteLength),
			// Genererte artefakter er stabile til pipeline kjører på nytt —
			// cachebart døgn + romslig revalidering (§M9: caching-etikette).
			"Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
			"Last-Modified": bildeFil.sistEndret.toUTCString(),
			"X-Content-Type-Options": "nosniff",
		},
	});
}
