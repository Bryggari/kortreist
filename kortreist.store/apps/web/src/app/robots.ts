// robots.ts — tillat indeksering av offentlige sider, hold private flater ute
// (T09; funksjonsspec §5: SEO). Private = portal/checkout/ordre/min-side/kurv/
// login/api (per-bruker- eller maskinflater, aldri i sitemap). /sok er åpen —
// ?q=-varianter holdes ute med meta-noindex i siden (T20), som krever crawl.

import type { MetadataRoute } from "next";

const SITE = "https://kortreist.store";

export default function robots(): MetadataRoute.Robots {
	return {
		rules: {
			userAgent: "*",
			allow: "/",
			disallow: [
				"/portal",
				"/checkout",
				"/ordre",
				"/min-side",
				"/kurv",
				"/login",
				"/api",
			],
		},
		sitemap: `${SITE}/sitemap.xml`,
		host: SITE,
	};
}
