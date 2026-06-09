#!/usr/bin/env node
// verify-m3-handle.js — bekrefter Handle-skjerm + tabs.
const fs = require("node:fs");
const path = require("node:path");
const ROT = path.resolve(__dirname, "..");
let feil = 0;
function sjekk(fil, mønster) {
	const full = path.join(ROT, fil);
	if (!fs.existsSync(full)) {
		console.error(`[verify-m3-handle] FEIL: ${fil} mangler`);
		feil++;
		return;
	}
	if (!new RegExp(mønster).test(fs.readFileSync(full, "utf8"))) {
		console.error(`[verify-m3-handle] FEIL: ${fil} mangler «${mønster}»`);
		feil++;
		return;
	}
	console.log(`[verify-m3-handle] OK ${fil}: ${mønster}`);
}
sjekk("app/katalog/index.tsx", "Handle");
sjekk("app/katalog/index.tsx", "Kategorier");
sjekk("app/(tabs)/_layout.tsx", "Handle");
sjekk("app/(tabs)/_layout.tsx", "Handlekurv");
sjekk("app/(tabs)/_layout.tsx", "Min side");
if (feil > 0) {
	console.error(`\n[verify-m3-handle] FAIL (${feil} feil)`);
	process.exit(1);
}
console.log("\n[verify-m3-handle] VERIFY-M3-HANDLE PASS");
process.exit(0);
