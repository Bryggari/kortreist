// /robots.txt — tillat indeksering av offentlige sider, hold private flater
// ute (T09; funksjonsspec §5: SEO). Private = portal/checkout/ordre/min-side/
// kurv/login/api (per-bruker- eller maskinflater, aldri i sitemap). /sok er
// åpen — ?q=-varianter holdes ute med meta-noindex i siden (T20), som krever
// crawl.
//
// WEB-T47 (§M8 oppdagbarhet): konvertert fra metadata-ruta robots.ts til
// route handler — MetadataRoute.Robots kan ikke bære kommentarlinjer, og
// agent-manifestet skal refereres herfra (kanon §17/§19). Direktiv-linjene
// (User-Agent/Allow/Disallow/Host/Sitemap) er uendret fra T09; kommentar-
// linjer (#) ignoreres av robots-parsere.

const SITE = "https://kortreist.store";

const PRIVATE_RUTER = [
	"/portal",
	"/checkout",
	"/ordre",
	"/min-side",
	"/kurv",
	"/login",
	"/api",
];

export async function GET() {
	const tekst = `# Kortreist (kortreist.store)
# Agent-manifest (maskin-først inngang): ${SITE}/.well-known/agent.json
# LLM-inngang: ${SITE}/llms.txt

User-Agent: *
Allow: /
${PRIVATE_RUTER.map((r) => `Disallow: ${r}`).join("\n")}

Host: ${SITE}
Sitemap: ${SITE}/sitemap.xml
`;

	return new Response(tekst, {
		headers: {
			"content-type": "text/plain; charset=utf-8",
			"cache-control": "public, max-age=3600",
		},
	});
}
