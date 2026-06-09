#!/usr/bin/env node
// verify-m3-migrasjon.js — bekrefter at 0009 + 0010 + 0011 + 0012 finnes og inneholder kjernen.
const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
let feil = 0;

function sjekkGrep(fil, mønster) {
	const full = path.join(ROT, fil);
	if (!fs.existsSync(full)) {
		console.error(`[verify-m3-migrasjon] FEIL: fil mangler: ${fil}`);
		feil++;
		return;
	}
	const innhold = fs.readFileSync(full, "utf8");
	if (!new RegExp(mønster).test(innhold)) {
		console.error(`[verify-m3-migrasjon] FEIL: ${fil} mangler "${mønster}"`);
		feil++;
		return;
	}
	console.log(`[verify-m3-migrasjon] OK ${fil}: ${mønster}`);
}

sjekkGrep("supabase/migrations/0009_handleopplevelse.sql", "gronnsaker");
sjekkGrep("supabase/migrations/0009_handleopplevelse.sql", "frukt_baer");
sjekkGrep("supabase/migrations/0009_handleopplevelse.sql", "reddet_mat");
sjekkGrep("supabase/migrations/0009_handleopplevelse.sql", "naering jsonb");
sjekkGrep("supabase/migrations/0009_handleopplevelse.sql", "rescue_story");
sjekkGrep("supabase/migrations/0009_handleopplevelse.sql", "medlem_siden");
sjekkGrep("supabase/migrations/0009_handleopplevelse.sql", "er_seed");
sjekkGrep("supabase/migrations/0010_kurv_actions.sql", "fjern_fra_kurv");
sjekkGrep(
	"supabase/migrations/0011_pakk_signer_v2.sql",
	"pakk_signer_hendelse_a_v2",
);
sjekkGrep("supabase/migrations/0012_velferd_demo.sql", "velferd jsonb");

if (feil > 0) {
	console.error(`\n[verify-m3-migrasjon] FAIL (${feil} feil)`);
	process.exit(1);
}
console.log("\n[verify-m3-migrasjon] VERIFY-M3-MIGRASJON PASS");
process.exit(0);
