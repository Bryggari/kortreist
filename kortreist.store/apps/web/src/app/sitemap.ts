// sitemap.ts — alle offentlige ruter, inkl. dynamiske vare/produsent/sporing
// (§17.1: stabile URL-er for agent + SEO; funksjonsspec §5: «metadata, sitemap,
// Open Graph»). WEB-T09: DB-lesing via @kortreist/core/web/db (kanon §18.5 —
// mocken er pensjonert her): URL-settene er anon-RLS-katalogens (0006/0023/0008
// Del A) — aldri en hardkodet liste. PRIVATE ruter (/portal, /checkout, /ordre,
// /min-side, /kurv, /login, /api) skal ALDRI hit — de holdes ute i robots.ts.
//
// force-dynamic: settene leses fra DB ved forespørsel (ikke byggetidspunkt) —
// `next build` skal ikke kreve kjørende stack (db.ts-kontrakten), og kartet
// skal speile katalogen NÅ. Trafikk mot /sitemap.xml er lav (crawlere).

import {
	hentBerikedePartier,
	lagWebServerKlient,
	type ProdusentKatalogRad,
	tilProdusent,
} from "@kortreist/core/web/db";
import type { MetadataRoute } from "next";

const SITE = "https://kortreist.store";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
	const sb = lagWebServerKlient();
	// Katalog (RLS: pakkede partier med ledig mengde, beriket = vare-siden
	// svarer 200), ALLE katalog-produsenter (også uten aktive partier —
	// /produsent/[id] svarer for hele viewet) og alle offentlige sporings-
	// referanser (qr_ref er offentlig SELECT, 0008 Del A — QR på emballasjen
	// skal løses også etter at partiet er ute av katalogen). Parallelt.
	const [katalog, produsentRes, qrRes] = await Promise.all([
		hentBerikedePartier(),
		sb.from("produsent_katalog").select("*").order("navn"),
		sb.from("sporingspost").select("qr_ref").not("qr_ref", "is", null),
	]);
	if (produsentRes.error) {
		throw new Error(
			`Kunne ikke laste produsenter: ${produsentRes.error.message}`,
		);
	}
	if (qrRes.error) {
		throw new Error(`Kunne ikke laste sporingsposter: ${qrRes.error.message}`);
	}

	const statiske = [
		"",
		"/butikk",
		"/om",
		"/for-bonder",
		"/slik-fungerer-det",
		"/baerekraft",
		"/sok",
		"/velg-sted",
		"/personvern",
		"/vilkar",
		"/slik-rangerer-vi",
		"/tilgjengelighetserklaering",
	].map((sti) => ({
		url: `${SITE}${sti}`,
		changeFrequency: "weekly" as const,
		priority: sti === "" ? 1 : 0.7,
	}));

	const varer = katalog.map((b) => ({
		url: `${SITE}/vare/${b.parti.id}`,
		changeFrequency: "daily" as const,
		priority: 0.8,
	}));

	// Kanonisk produsent-URL er `slug--id` (samme avledning som sidens
	// generateMetadata-canonical — §18.3-slug via tilProdusent).
	const produsentSider = ((produsentRes.data ?? []) as ProdusentKatalogRad[])
		.map(tilProdusent)
		.filter((p): p is NonNullable<typeof p> => p !== null)
		.map((p) => ({
			url: `${SITE}/produsent/${p.slug}--${p.id}`,
			changeFrequency: "weekly" as const,
			priority: 0.6,
		}));

	// Sporings-sett = katalogens sporings_id ∪ offentlige qr_ref (dedupe).
	const sporingsIder = new Set<string>(katalog.map((b) => b.parti.sporings_id));
	for (const rad of qrRes.data ?? []) {
		if (rad.qr_ref) sporingsIder.add(rad.qr_ref);
	}
	const sporingSider = [...sporingsIder].sort().map((id) => ({
		url: `${SITE}/sporing/${id}`,
		changeFrequency: "weekly" as const,
		priority: 0.5,
	}));

	return [...statiske, ...varer, ...produsentSider, ...sporingSider];
}
