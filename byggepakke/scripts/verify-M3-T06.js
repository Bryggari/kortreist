#!/usr/bin/env node
/**
 * verify-M3-T06.js — Bekrefter Tabs + Min side + Medlemskort (M3-T06).
 *
 * Fil-sjekker (kritisk; exit 1 hvis feiler):
 *   - app/(tabs)/_layout.tsx finnes med Tabs + Handle/Handlekurv/Min side
 *   - app/(tabs)/handle.tsx finnes
 *   - app/(tabs)/kurv.tsx finnes
 *   - app/(tabs)/min-side.tsx finnes med «MEDLEM SIDEN» og «medlem_siden»
 *   - app/index.tsx inneholder router.replace til tabs/handle
 *
 * Exit 0 hvis alt OK.
 */

const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");

function logg(prefiks, melding) {
	console.log(`[verify-M3-T06] ${prefiks} ${melding}`);
}

function feilUtgang(steg, melding) {
	console.error(`[verify-M3-T06] FEIL ved ${steg}: ${melding}`);
	process.exit(1);
}

function sjekkFil(relPath) {
	const fullPath = path.join(ROT, relPath);
	if (!fs.existsSync(fullPath)) {
		feilUtgang("fil-sjekk", `mangler fil: ${relPath}`);
	}
	logg("OK", `fil finnes: ${relPath}`);
	return fs.readFileSync(fullPath, "utf8");
}

function sjekkInnhold(relPath, innhold, sokTerm) {
	if (!innhold.includes(sokTerm)) {
		feilUtgang("innhold-sjekk", `${relPath} mangler «${sokTerm}»`);
	}
	logg("OK", `${relPath} inneholder «${sokTerm}»`);
}

function sjekkInnholdMinst(relPath, innhold, alternativer) {
	const traff = alternativer.some((a) => innhold.includes(a));
	if (!traff) {
		feilUtgang(
			"innhold-sjekk",
			`${relPath} mangler alle av: ${alternativer.join(" | ")}`,
		);
	}
	logg("OK", `${relPath} inneholder minst én av: ${alternativer.join(" | ")}`);
}

function main() {
	console.log("[verify-M3-T06] === M3-T06 verifikasjon startet ===\n");

	const layoutInnhold = sjekkFil("app/(tabs)/_layout.tsx");
	sjekkInnhold("app/(tabs)/_layout.tsx", layoutInnhold, "Tabs");
	sjekkInnhold("app/(tabs)/_layout.tsx", layoutInnhold, "Handle");
	sjekkInnhold("app/(tabs)/_layout.tsx", layoutInnhold, "Handlekurv");
	sjekkInnhold("app/(tabs)/_layout.tsx", layoutInnhold, "Min side");

	sjekkFil("app/(tabs)/handle.tsx");
	sjekkFil("app/(tabs)/kurv.tsx");

	const minSideInnhold = sjekkFil("app/(tabs)/min-side.tsx");
	sjekkInnhold("app/(tabs)/min-side.tsx", minSideInnhold, "MEDLEM SIDEN");
	sjekkInnhold("app/(tabs)/min-side.tsx", minSideInnhold, "medlem_siden");

	const indexInnhold = sjekkFil("app/index.tsx");
	sjekkInnhold("app/index.tsx", indexInnhold, "router.replace");
	sjekkInnholdMinst("app/index.tsx", indexInnhold, ["handle", "tabs"]);

	console.log("\n[verify-M3-T06] VERIFY-M3-T06 PASS");
	process.exit(0);
}

main();
