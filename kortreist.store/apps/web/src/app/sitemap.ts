// sitemap.ts — alle offentlige ruter, inkl. dynamiske vare/produsent/sporing (§3/T09).

import type { MetadataRoute } from "next";
import { partier, produsenter } from "@/lib/data";

const SITE = "https://kortreist.store";

export default function sitemap(): MetadataRoute.Sitemap {
	const statiske = [
		"",
		"/butikk",
		"/om",
		"/for-bonder",
		"/slik-fungerer-det",
		"/baerekraft",
		"/personvern",
		"/vilkar",
		"/tilgjengelighetserklaering",
	].map((sti) => ({
		url: `${SITE}${sti}`,
		changeFrequency: "weekly" as const,
		priority: sti === "" ? 1 : 0.7,
	}));

	const varer = partier.map((p) => ({
		url: `${SITE}/vare/${p.id}`,
		changeFrequency: "daily" as const,
		priority: 0.8,
	}));

	const produsentSider = produsenter.map((p) => ({
		url: `${SITE}/produsent/${p.id}`,
		changeFrequency: "weekly" as const,
		priority: 0.6,
	}));

	const sporingSider = partier.map((p) => ({
		url: `${SITE}/sporing/${p.sporings_id}`,
		changeFrequency: "weekly" as const,
		priority: 0.5,
	}));

	return [...statiske, ...varer, ...produsentSider, ...sporingSider];
}
