#!/usr/bin/env node
// verify-nav.js — statisk sjekk av navigasjons-kontrakten i Patch A.
// Krav: hver pushed skjerm (ikke tab-rot, ikke layout, ikke entry/index) skal ha
// (a) SkjermSkall i bruk med default header (visHeader ikke satt til false), ELLER
// (b) en eksplisitt utvei-knapp som kaller router.(back|push|replace) i en Pressable/Knapp.
// Exit 0 = alle OK. Exit 1 = minst en FAIL.

const fs = require("node:fs");
const path = require("node:path");

const APP_DIR = path.resolve(__dirname, "..", "app");

// Tab-rot og entry-skjermer som ikke krever back/utvei (de er navigasjons-rot eller bruker tab-bar som utvei).
const TAB_ROT_OG_ENTRY = new Set([
	"index.tsx",
	"(tabs)/handle.tsx",
	"(tabs)/kurv.tsx",
	"(tabs)/min-side.tsx",
	"katalog/index.tsx",
	"kurv/index.tsx",
	"(auth)/login.tsx",
]);

function relPath(filsti) {
	return path.relative(APP_DIR, filsti).replace(/\\/g, "/");
}

function finnTsxFiler(dir, ut = []) {
	for (const navn of fs.readdirSync(dir)) {
		const p = path.join(dir, navn);
		const stat = fs.statSync(p);
		if (stat.isDirectory()) {
			finnTsxFiler(p, ut);
		} else if (navn.endsWith(".tsx")) {
			ut.push(p);
		}
	}
	return ut;
}

function sjekkFil(filsti) {
	const innhold = fs.readFileSync(filsti, "utf8");

	const brukerSkjermSkall = /<SkjermSkall(?:\s|>)/.test(innhold);

	// Visningsmodus = "skjult" hvis NOEN SkjermSkall har visHeader={false}.
	// Det forteller oss om filen har minst én visning uten header.
	const visHeaderSkjult = /visHeader=\{false\}/.test(innhold);

	// Eksplisitt utvei: noen knapp/pressable som kaller router.back/push/replace.
	// Vi godtar router\.\(back|push|replace\)\( hvor som helst i fila.
	const harRouterUtvei = /router\.(back|push|replace)\s*\(/.test(innhold);

	// Default header virker hvis SkjermSkall finnes og visHeader IKKE er satt false noen sted,
	// ELLER SkjermSkall finnes med default OG eksplisitt utvei.
	// Vi bryter ned i tydelige PASS/FAIL:
	let pass = false;
	let detalj = "";

	if (brukerSkjermSkall && !visHeaderSkjult) {
		pass = true;
		detalj = "SkjermSkall default header";
	} else if (brukerSkjermSkall && visHeaderSkjult && harRouterUtvei) {
		pass = true;
		detalj = "SkjermSkall (header skjult) + router-utvei";
	} else if (!brukerSkjermSkall && harRouterUtvei) {
		pass = true;
		detalj = "router-utvei (uten SkjermSkall)";
	} else {
		pass = false;
		detalj = brukerSkjermSkall
			? "SkjermSkall med visHeader={false} og ingen router-utvei"
			: "ingen SkjermSkall, ingen router-utvei";
	}

	return { pass, detalj, brukerSkjermSkall, visHeaderSkjult, harRouterUtvei };
}

function main() {
	const filer = finnTsxFiler(APP_DIR);
	const resultater = [];
	let antallFail = 0;
	let antallHoppOver = 0;

	for (const filsti of filer) {
		const rel = relPath(filsti);
		const navn = path.basename(filsti);

		// Hopp over layout-filer (de inneholder navigasjons-skall, ikke skjermer).
		if (navn === "_layout.tsx") {
			resultater.push({ rel, status: "SKIP", detalj: "layout-fil" });
			antallHoppOver++;
			continue;
		}

		// Hopp over tab-rot og entry.
		if (TAB_ROT_OG_ENTRY.has(rel)) {
			resultater.push({ rel, status: "SKIP", detalj: "tab-rot/entry" });
			antallHoppOver++;
			continue;
		}

		const res = sjekkFil(filsti);
		resultater.push({
			rel,
			status: res.pass ? "PASS" : "FAIL",
			detalj: res.detalj,
		});
		if (!res.pass) antallFail++;
	}

	const maxLen = Math.max(...resultater.map((r) => r.rel.length));
	console.log("verify-nav.js — Patch A navigasjons-kontrakt\n");
	for (const r of resultater) {
		const pad = " ".repeat(maxLen - r.rel.length);
		console.log(`  [${r.status}] ${r.rel}${pad}  ${r.detalj}`);
	}
	console.log(
		`\nTotalt: ${resultater.length} filer | PASS: ${
			resultater.length - antallFail - antallHoppOver
		} | FAIL: ${antallFail} | SKIP: ${antallHoppOver}\n`,
	);

	process.exit(antallFail === 0 ? 0 : 1);
}

main();
