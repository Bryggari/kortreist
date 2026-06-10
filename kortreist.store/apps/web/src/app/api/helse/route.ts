// Helse-rute (WEB-T02, byggespec §6 T02) — liveness for web-skallet.
// KUN skall-nivå: ingen DB, ingen auth (T04), ingen forretningslogikk.
// GET caches ikke (dynamic by default i Next 16) — svaret reflekterer kjørende prosess.

export async function GET() {
	return Response.json(
		{
			ok: true,
			tjeneste: "kortreist-web",
			tid: new Date().toISOString(),
		},
		{
			status: 200,
			headers: { "cache-control": "no-store" },
		},
	);
}
