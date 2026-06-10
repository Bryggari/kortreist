// robots.ts — tillat indeksering av offentlige sider, hold portal/checkout privat (T09).

import type { MetadataRoute } from "next";

const SITE = "https://kortreist.store";

export default function robots(): MetadataRoute.Robots {
	return {
		rules: {
			userAgent: "*",
			allow: "/",
			disallow: ["/portal", "/checkout", "/ordre"],
		},
		sitemap: `${SITE}/sitemap.xml`,
		host: SITE,
	};
}
