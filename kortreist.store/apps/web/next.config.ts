import type { NextConfig } from "next";

// WEB-T00: bygget peker på lokal Supabase-stack når NEXT_PUBLIC_SUPABASE_URL er
// loopback (byggespec §11: bygg/verify kjører kun lokalt). Brukes til å skru på
// optimizer-unntaket for loopback-bilder KUN i slike bygg — prod-bygg (hosted
// URL) beholder Next sitt SSRF-vern mot private IP-er.
const erLokalStack = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(
	process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
);

const nextConfig: NextConfig = {
	// @kortreist/core er TypeScript-kilde (intern workspace-pakke) — transpileres her.
	transpilePackages: ["@kortreist/core"],
	images: {
		// Next 16 blokkerer upstream-bilder som resolver til privat/loopback-IP
		// («"url" parameter is not allowed», E394). Den delte seed-bucketen ligger
		// på 127.0.0.1:54321 lokalt — tillat loopback KUN for lokal-stack-bygg.
		dangerouslyAllowLocalIP: erLokalStack,
		remotePatterns: [
			// WEB-T00: delt seed-/produktbilde-bucket «seed» på LOKAL Supabase-stack —
			// samme bilder som appen (én kilde, config.toml [storage.buckets.seed]).
			// KUN lokal host her: bygg/verify kjører mot lokal stack (byggespec §11).
			// Prod-deploy (separat, manuelt steg) legger til hosted-prosjektets
			// EKSAKTE host `<project-ref>.supabase.co` — aldri wildcard `**.supabase.co`.
			{
				protocol: "http",
				hostname: "127.0.0.1",
				port: "54321",
				pathname: "/storage/v1/object/public/seed/**",
			},
			// Ingen andre eksterne bildekilder: seed-bucketen er ENESTE bildekilde
			// (paritet med appen). Tidligere unsplash/pexels-oppføringer var død
			// konfig — mock-katalogen bruker tom bilde_url (SVG-fallback i KrBilde).
		],
	},
};

export default nextConfig;
