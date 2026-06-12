import type { NextConfig } from "next";

// apps/json — maskinflaten (WEB-T48, spec/06 §M1b): rene route handlers over
// @kortreist/core. Ingen bilder/fonter/CSS — bildelevering er T52.
const nextConfig: NextConfig = {
	// @kortreist/core er TypeScript-kilde (intern workspace-pakke) — samme
	// transpilering som apps/web (WEB-T00).
	transpilePackages: ["@kortreist/core"],
};

export default nextConfig;
