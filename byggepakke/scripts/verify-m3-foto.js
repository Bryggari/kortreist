#!/usr/bin/env node
// verify-m3-foto.js — bekrefter at lib/foto.ts finnes og expo-image-picker er i deps.
const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
let feil = 0;

function sjekkFil(p) {
	const full = path.join(ROT, p);
	if (!fs.existsSync(full)) {
		console.error(`[verify-m3-foto] FEIL: fil mangler: ${p}`);
		feil++;
		return false;
	}
	console.log(`[verify-m3-foto] OK fil finnes: ${p}`);
	return true;
}

function sjekkGrep(p, mønster) {
	const full = path.join(ROT, p);
	if (!fs.existsSync(full)) return false;
	const innhold = fs.readFileSync(full, "utf8");
	const re = new RegExp(mønster);
	if (!re.test(innhold)) {
		console.error(`[verify-m3-foto] FEIL: ${p} mangler "${mønster}"`);
		feil++;
		return false;
	}
	console.log(`[verify-m3-foto] OK ${p} inneholder «${mønster}»`);
	return true;
}

sjekkFil("lib/foto.ts");
sjekkGrep("lib/foto.ts", "taBildeMedRammeguide");
sjekkGrep("lib/foto.ts", "velgFraGalleri");
sjekkGrep("lib/foto.ts", "tatt_tidspunkt");
sjekkGrep("package.json", "expo-image-picker");

if (feil > 0) {
	console.error(`\n[verify-m3-foto] FAIL (${feil} feil)`);
	process.exit(1);
}
console.log("\n[verify-m3-foto] VERIFY-M3-FOTO PASS");
process.exit(0);
