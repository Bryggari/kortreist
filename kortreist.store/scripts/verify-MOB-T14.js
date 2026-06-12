#!/usr/bin/env node
/**
 * verify-MOB-T14.js — selv-verifisering for MOB-T14 (E2E sømløshet- +
 * paritets-konformanse-rigg; spec/07 §P8/§P5, spec/06 §M10). Evidensklasse
 * E3: hele beviset kjøres ende-til-ende mot LOKAL stack av den STÅENDE
 * regresjonen scripts/verify-konformanse-mobil.js — denne gaten kjører
 * riggen og dømmer på dens manifest + artefakter, aldri på påstander.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (k)  KONFORMANSE-RIGGEN  `node scripts/verify-konformanse-mobil.js`
 *       kjøres som barneprosess (full logg videre til stdout) → exit 0.
 *  (m)  MANIFEST  .argus/konformanse-mobil/manifest.json er skrevet av
 *       DENNE kjøringen (start_tid ≥ gatens start) og dokumenterer:
 *       paritet PASS med avvik == 0 og ≥3 varer sammenlignet felt-for-felt;
 *       sømløshet PASS med alle suksesskrav grønne; gate-paritet PASS med
 *       alle fem gatene (T35–T39) like og logget pg-diff == 0; F4-statisk
 *       PASS; opprydding PASS; epistemikk-merking (EKTE_RUNTIME/SIMULERT/
 *       STATISK) til stede. Alle refererte artefakter finnes på disk
 *       (paritet-diff.json, somloshet.json, gate-paritet.json, demo.html,
 *       web-butikk-side1.html).
 *  (a)  ARTEFAKT-INNHOLD  paritet-diff.json: avvik == 0 og hvert
 *       sammenlignet felt har mobil=true og web=true mot pg-fasit;
 *       gate-paritet.json: logget_diff tom; somloshet.json: alle
 *       suksesskrav ok. Ingen hemmeligheter i artefaktene (ingen
 *       sb_secret/eyJ…-JWT/postgresql://-strenger).
 *  (t)  RUNTIME  `tsc --noEmit` grønt i apps/mobil (scope-lås: ordren
 *       endrer ikke app-kode — typene skal stå urørt grønne).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T14.js
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const MOBIL = path.join(ROT, "apps", "mobil");
const ARGUS_DIR = path.join(ROT, ".argus", "konformanse-mobil");

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	resultater.push({ klasse, ok });
	console.log(
		`[${klasse}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
	return ok;
}

(async () => {
	let alleOk = true;
	const kjør = (ok) => {
		if (!ok) alleOk = false;
		return ok;
	};
	const gateStart = Date.now();

	// ---------- (k) den stående konformanse-riggen ----------
	const rigg = spawnSync(
		process.execPath,
		[path.join(__dirname, "verify-konformanse-mobil.js")],
		{
			cwd: ROT,
			stdio: "inherit",
			env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
			timeout: 30 * 60 * 1000,
		},
	);
	kjør(
		logg(
			"k",
			rigg.status === 0,
			"(k) stående konformanse-rigg (verify-konformanse-mobil.js) → exit 0",
			`exit=${rigg.status}`,
		),
	);

	// ---------- (m) manifestet fra DENNE kjøringen ----------
	let manifest = null;
	{
		const feil = [];
		const sti = path.join(ARGUS_DIR, "manifest.json");
		if (!fs.existsSync(sti)) {
			feil.push("manifest.json mangler");
		} else {
			try {
				manifest = JSON.parse(fs.readFileSync(sti, "utf8"));
			} catch (e) {
				feil.push(`manifest.json uleselig: ${e.message}`);
			}
		}
		if (manifest) {
			// Ferskhet: manifestet er skrevet av kjøringen over (±60s slingring
			// for klokkeskjevhet prosess→fil).
			const start = Date.parse(manifest.start_tid);
			if (!Number.isFinite(start) || start < gateStart - 60_000) {
				feil.push(
					`manifest.start_tid=${manifest.start_tid} er ikke fra denne kjøringen`,
				);
			}
			if (manifest.exit_kode !== 0) {
				feil.push(`manifest.exit_kode=${manifest.exit_kode} != 0`);
			}
			const k = manifest.kriterier || {};
			if (!k.paritet || k.paritet.status !== "PASS")
				feil.push("kriterium paritet != PASS");
			if (k.paritet && k.paritet.avvik !== 0)
				feil.push(`paritet.avvik=${k.paritet.avvik} != 0`);
			if (k.paritet && k.paritet.varer_sammenlignet < 3)
				feil.push(
					`paritet.varer_sammenlignet=${k.paritet.varer_sammenlignet} < 3`,
				);
			if (!k.somloshet || k.somloshet.status !== "PASS")
				feil.push("kriterium sømløshet != PASS");
			if (
				k.somloshet &&
				k.somloshet.suksesskrav_grønne !== k.somloshet.suksesskrav_totalt
			)
				feil.push(
					`sømløshet ${k.somloshet.suksesskrav_grønne}/${k.somloshet.suksesskrav_totalt} suksesskrav`,
				);
			if (!k.gate_paritet || k.gate_paritet.status !== "PASS")
				feil.push("kriterium gate-paritet != PASS");
			if (k.gate_paritet) {
				const gater = k.gate_paritet.gater || {};
				for (const g of [
					"T35_angrerett",
					"T36_betalingsplikt",
					"T37_terskel",
					"T38_avvik",
					"T39_avrunding",
				]) {
					if (gater[g] !== true) feil.push(`gate ${g} != likt utfall`);
				}
				if (k.gate_paritet.logget_diff !== 0)
					feil.push(
						`gate_paritet.logget_diff=${k.gate_paritet.logget_diff} != 0`,
					);
			}
			if (!k.f4_statisk || k.f4_statisk.status !== "PASS")
				feil.push("kriterium F4-statisk != PASS");
			if (!k.opprydding || k.opprydding.status !== "PASS")
				feil.push("kriterium opprydding != PASS");
			const ep = manifest.epistemikk || {};
			if (!ep.EKTE_RUNTIME || !ep.SIMULERT || !ep.STATISK)
				feil.push("epistemikk-merking mangler i manifestet");
			for (const fil of [
				"paritet-diff.json",
				"somloshet.json",
				"gate-paritet.json",
				"demo.html",
				"web-butikk-side1.html",
			]) {
				if (!fs.existsSync(path.join(ARGUS_DIR, fil)))
					feil.push(`artefakt ${fil} mangler`);
			}
		}
		kjør(
			logg(
				"m",
				feil.length === 0,
				"(m) manifest fra denne kjøringen: alle kriterier PASS, avvik=0, ≥3 varer, alle gater like, artefakter på disk, epistemikk merket",
				feil.join(" | ") ||
					(manifest &&
						`paritet ${manifest.kriterier.paritet.varer_sammenlignet} varer / ` +
							`${manifest.kriterier.paritet.felter_sammenlignet} felt, avvik=0; ` +
							`sømløshet ${manifest.kriterier.somloshet.suksesskrav_grønne}/${manifest.kriterier.somloshet.suksesskrav_totalt}; ` +
							`gate-paritet 5/5; F4 ${manifest.kriterier.f4_statisk.filer_skannet} filer`),
			),
		);
	}

	// ---------- (a) artefakt-innhold ----------
	{
		const feil = [];
		try {
			const paritet = JSON.parse(
				fs.readFileSync(path.join(ARGUS_DIR, "paritet-diff.json"), "utf8"),
			);
			if (paritet.avvik !== 0) feil.push(`paritet-diff.avvik=${paritet.avvik}`);
			let felt = 0;
			for (const rad of paritet.diff || []) {
				for (const [navn, v] of Object.entries(rad.felt || {})) {
					felt++;
					if (navn === "utsolgt") {
						if (v.mobil !== v.pg_fasit || v.web !== v.pg_fasit)
							feil.push(`${rad.parti_id}/utsolgt: ${JSON.stringify(v)}`);
					} else if (v.mobil !== true || v.web !== true) {
						feil.push(`${rad.parti_id}/${navn}: mobil=${v.mobil} web=${v.web}`);
					}
				}
			}
			if (felt < 18)
				feil.push(`kun ${felt} felt-sammenligninger (< 3 varer × 6 felt)`);
			const gate = JSON.parse(
				fs.readFileSync(path.join(ARGUS_DIR, "gate-paritet.json"), "utf8"),
			);
			if ((gate.logget_diff || []).length !== 0)
				feil.push(
					`gate-paritet.logget_diff=${JSON.stringify(gate.logget_diff)}`,
				);
			const somlos = JSON.parse(
				fs.readFileSync(path.join(ARGUS_DIR, "somloshet.json"), "utf8"),
			);
			const røde = (somlos.suksesskrav || []).filter((kr) => !kr.ok);
			if (røde.length > 0)
				feil.push(`sømløshet røde krav: ${røde.map((r) => r.navn).join("; ")}`);
			// Hemmelighetsfri output: ingen JWT-er, service-/agent-nøkler eller
			// DB-tilkoblingsstrenger i noen artefakt.
			for (const fil of [
				"manifest.json",
				"paritet-diff.json",
				"somloshet.json",
				"gate-paritet.json",
				"demo.html",
			]) {
				const innhold = fs.readFileSync(path.join(ARGUS_DIR, fil), "utf8");
				if (/eyJ[A-Za-z0-9_-]{20,}\.eyJ/.test(innhold))
					feil.push(`${fil}: inneholder JWT`);
				if (/postgresql:\/\//.test(innhold))
					feil.push(`${fil}: inneholder DB-tilkoblingsstreng`);
				if (/ka1\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/.test(innhold))
					feil.push(`${fil}: inneholder agent-nøkkel`);
			}
		} catch (e) {
			feil.push(`artefakt-lesing: ${e.message}`);
		}
		kjør(
			logg(
				"a",
				feil.length === 0,
				"(a) artefakt-innhold: felt-for-felt-diff ren, gate-logg-diff tom, sømløshetskrav grønne, hemmelighetsfri output",
				feil.join(" | ") || "alle artefakter verifisert på disk",
			),
		);
	}

	// ---------- (t) tsc --noEmit i apps/mobil (scope-lås: app-kode urørt) ----------
	const r = spawnSync("pnpm", ["exec", "tsc", "--noEmit"], {
		cwd: MOBIL,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: 10 * 60 * 1000,
	});
	kjør(
		logg(
			"t",
			r.status === 0,
			"(t) tsc --noEmit apps/mobil",
			r.status === 0
				? "grønt"
				: ((r.stdout || "") + (r.stderr || "")).slice(-1200),
		),
	);

	console.log("");
	console.log(
		`verify-MOB-T14: ${alleOk ? "ALLE KRAV GRØNNE" : "FEIL"} — ` +
			resultater.map((x) => `${x.klasse}:${x.ok ? "PASS" : "FAIL"}`).join(" "),
	);
	process.exit(alleOk ? 0 : 1);
})().catch((e) => {
	console.error("verify-MOB-T14: uventet feil:", e);
	process.exit(1);
});
