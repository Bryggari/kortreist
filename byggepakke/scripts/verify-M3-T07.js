#!/usr/bin/env node
/**
 * verify-M3-T07.js — Bekrefter Web-target (M3-T07).
 *
 * Fil-sjekker (kritisk; exit 1 hvis feiler):
 *   - package.json inneholder react-native-web og react-dom
 *   - app.json platforms inneholder «web»
 *   - app.json web.bundler eksisterer
 *
 * IKKE kjør expo export — for langt.
 * Exit 0 hvis alt OK.
 */

const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");

function logg(prefiks, melding) {
	console.log(`[verify-M3-T07] ${prefiks} ${melding}`);
}

function feilUtgang(steg, melding) {
	console.error(`[verify-M3-T07] FEIL ved ${steg}: ${melding}`);
	process.exit(1);
}

function lesJson(relPath) {
	const fullPath = path.join(ROT, relPath);
	if (!fs.existsSync(fullPath)) {
		feilUtgang("fil-sjekk", `mangler fil: ${relPath}`);
	}
	const raw = fs.readFileSync(fullPath, "utf8");
	try {
		return { raw, parsed: JSON.parse(raw) };
	} catch (e) {
		feilUtgang("json-parse", `${relPath}: ${e.message}`);
		return null; // uoppnåelig
	}
}

function main() {
	console.log("[verify-M3-T07] === M3-T07 verifikasjon startet ===\n");

	const pkg = lesJson("package.json");
	if (!pkg.raw.includes("react-native-web")) {
		feilUtgang("innhold-sjekk", "package.json mangler «react-native-web»");
	}
	logg("OK", "package.json inneholder «react-native-web»");
	if (!pkg.raw.includes("react-dom")) {
		feilUtgang("innhold-sjekk", "package.json mangler «react-dom»");
	}
	logg("OK", "package.json inneholder «react-dom»");

	const app = lesJson("app.json");
	const expo = app.parsed.expo ?? {};
	const platforms = expo.platforms ?? [];
	if (!Array.isArray(platforms) || !platforms.includes("web")) {
		feilUtgang("innhold-sjekk", "app.json expo.platforms mangler «web»");
	}
	logg("OK", "app.json expo.platforms inneholder «web»");

	const web = expo.web ?? {};
	if (!web.bundler) {
		feilUtgang("innhold-sjekk", "app.json expo.web.bundler mangler");
	}
	logg("OK", `app.json expo.web.bundler = ${web.bundler}`);

	console.log("\n[verify-M3-T07] VERIFY-M3-T07 PASS");
	process.exit(0);
}

main();
