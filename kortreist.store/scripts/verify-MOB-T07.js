#!/usr/bin/env node
/**
 * verify-MOB-T07.js — selv-verifisering for MOB-T07 (vareside- + produsent-
 * side-paritet: proveny-historie, verifikasjonsmetadata, lovpålagt merking,
 * allergener + angrerett-status FØR kjøp; spec/07 §P3.1/§P4, design-kanon §5,
 * web-paritet T06/T07/T35/T40). Alt kjører mot LOKAL Supabase-stack
 * (byggespec §11) — aldri hosted. Nøkler hentes runtime fra `supabase status`
 * og skrives ALDRI til logg/fil.
 *
 * Krav (ordre MOB-T07 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  vareside-skjermen bruker core-kodeveien (hentBeriketParti,
 *       lovpaalagtMerking, allergenVisning, angrerettStatus, ANGRERETT_
 *       ETIKETT/-FORKLARING, erRaaDrikkemelk, validerMerkeFelter) og rendrer
 *       lovpålagt merking + allergener + angrerett-status FØR den primære
 *       «Legg i handlekurv»-knappen i komponentstrukturen; skriving kun via
 *       DB-RPC legg_i_kurv.
 *  (s2) STATISK  produsentside (ny) bruker core hentProdusentMedPartier +
 *       progressiv ProvenyHistorie (core-avledet kort_historie) + region/
 *       sted fra read-modellen + PartiKort; godtar webs slug--uuid-form.
 *  (s3) STATISK  ingen app-lokal juridisk tekst og ingen hardkodet
 *       verifikasjonsmetadata: angrerett-/allergen-formuleringene og
 *       ordning-verdiene finnes IKKE som literaler i mobil-kilden — de
 *       kommer fra core/DB.
 *  (r1) RUNTIME  SAMME KODEVEI SOM SKJERMEN: for HVER kategori i seed velges
 *       et katalog-parti og varesidens transpilerte core-utledninger kjøres —
 *       allergentekst, angrerett-etikett og merking skal finnes for alle, og
 *       merkingens felter skal følge JURIDISK_SKJEMA (§5) for kategorien.
 *  (r2) RUNTIME  MERKING == WEB: web bygges/startes (eller VERIFY_WEB_URL),
 *       `curl /vare/<parti_id>` per kategori → servert HTML SKAL inneholde
 *       nøyaktig samme merkefelt-verdier, allergentekst (data-allergener-
 *       tilstand) og angrerett-etikett/-status (data-angrerett) som mobilens
 *       kodevei produserte. Faktiske strenger siteres.
 *  (r3) RUNTIME  verifikasjonsmetadata gjengis fra DB: hentBeriketParti
 *       (skjermens kodevei) returnerer NØYAKTIG verifikasjonsmetadata-radene
 *       i basen for produsent+produkt, og DB-enes ekstern_id-verdier finnes
 *       ikke hardkodet i mobil-kilden.
 *  (d)  GATE     node scripts/verify-design-native.js → exit 0.
 *  (t)  GATE     tsc --noEmit grønt i apps/mobil.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T07.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const CORE = path.join(ROT, "packages", "core");
const MOBIL = path.join(ROT, "apps", "mobil");

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	const status = ok ? "PASS" : "FAIL";
	resultater.push({ klasse, ok, navn });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
	return ok;
}

function kjør(cmd, opts = {}) {
	const r = spawnSync(cmd[0], cmd.slice(1), {
		cwd: opts.cwd || ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0", ...(opts.env || {}) },
		maxBuffer: 64 * 1024 * 1024,
		timeout: opts.timeout || 10 * 60 * 1000,
	});
	return { kode: r.status, ut: (r.stdout || "") + (r.stderr || "") };
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function curl(url, headers = []) {
	const args = ["-s", "-S", "--max-time", "30"];
	for (const h of headers) args.push("-H", h);
	args.push("-w", "\n__HTTP_STATUS__:%{http_code}", url);
	const r = spawnSync("curl", args, {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0 && m && m[1] === "200",
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
		feil: r.stderr || "",
	};
}

function lesFil(rel) {
	const sti = path.join(ROT, rel);
	return fs.existsSync(sti) ? fs.readFileSync(sti, "utf8") : null;
}

/** Kodelinjer uten kommentarer (kommentarer kan omtale forbudene). */
function utenKommentarer(kilde) {
	return kilde
		.split("\n")
		.filter((l) => {
			const t = l.trim();
			return !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
		})
		.join("\n");
}

/** Servert HTML → ren tekst (tags fjernet, entities løst, whitespace flatet). */
function htmlTilTekst(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/<script[\s\S]*?<\/script>/g, "")
		.replace(/<[^>]+>/g, " ")
		.replace(/&amp;/g, "&")
		.replace(/&quot;/g, '"')
		.replace(/&#x27;|&apos;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&nbsp;/g, " ")
		.replace(/\s+/g, " ");
}

/** Alle .ts/.tsx-kodelinjer (uten kommentarer) under apps/mobil/{app,components,lib}. */
function mobilKilde() {
	const biter = [];
	const røtter = [
		path.join(MOBIL, "app"),
		path.join(MOBIL, "components"),
		path.join(MOBIL, "lib"),
	];
	const walk = (dir) => {
		if (!fs.existsSync(dir)) return;
		for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
			if (e.name === "node_modules" || e.name.startsWith(".")) continue;
			const sti = path.join(dir, e.name);
			if (e.isDirectory()) walk(sti);
			else if (/\.(ts|tsx)$/.test(e.name)) {
				biter.push({
					rel: path.relative(ROT, sti),
					kode: utenKommentarer(fs.readFileSync(sti, "utf8")),
				});
			}
		}
	};
	for (const r of røtter) walk(r);
	return biter;
}

// ------------------------------------------------------------------
// SAMME KODEVEI: transpiler core-modulene skjermene bruker og kjør dem i
// node (typescript.transpileModule — ingen replika av logikken). Identisk
// harness som verify-MOB-T05/T06.
// ------------------------------------------------------------------
const ts = require("typescript");
const modulCache = new Map();

function løsModulSti(mål) {
	if (fs.existsSync(mål) && fs.statSync(mål).isDirectory()) {
		return path.join(mål, "index.ts");
	}
	if (mål.endsWith(".ts")) return mål;
	if (fs.existsSync(`${mål}.ts`)) return `${mål}.ts`;
	return `${mål}.ts`;
}

function lastModul(absSti) {
	const nokkel = path.resolve(absSti);
	if (modulCache.has(nokkel)) return modulCache.get(nokkel);
	const kilde = fs.readFileSync(nokkel, "utf8");
	const { outputText } = ts.transpileModule(kilde, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2020,
			esModuleInterop: true,
		},
		fileName: nokkel,
	});
	const m = { exports: {} };
	modulCache.set(nokkel, m.exports);
	const krev = (id) => {
		let mål = null;
		if (id.startsWith(".")) {
			mål = path.resolve(path.dirname(nokkel), id);
		} else if (id === "@kortreist/core" || id.startsWith("@kortreist/core/")) {
			mål = path.join(CORE, id.slice("@kortreist/core".length + 1) || "index");
		}
		if (mål) {
			mål = løsModulSti(mål);
			if (path.basename(mål) === "db.types.ts") return {}; // kun typer
			return lastModul(mål);
		}
		return require(id);
	};
	new Function("require", "module", "exports", outputText)(krev, m, m.exports);
	modulCache.set(nokkel, m.exports);
	return m.exports;
}

function hentSupabaseStatus() {
	const r = spawnSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		timeout: 120 * 1000,
	});
	const ut = r.stdout || "";
	const start = ut.indexOf("{");
	const slutt = ut.lastIndexOf("}");
	if (r.status !== 0 || start === -1 || slutt <= start) return null;
	try {
		return JSON.parse(ut.slice(start, slutt + 1));
	} catch {
		return null;
	}
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4600) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4500–4600"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

// ------------------------------------------------------------------
// STATISK (s1–s3)
// ------------------------------------------------------------------
function sjekkS1() {
	const feil = [];
	const kildeRaw = lesFil("apps/mobil/app/vare/[parti_id].tsx");
	if (kildeRaw === null) {
		logg("STATISK", false, "(s1) vareside", "fil mangler");
		return false;
	}
	const kode = utenKommentarer(kildeRaw);

	// Core-kodeveien — ingen skjerm-egen merking-/angrerett-/allergenlogikk.
	for (const symbol of [
		"hentBeriketParti(",
		"lovpaalagtMerking(",
		"allergenVisning(",
		"angrerettStatus(",
		"ANGRERETT_ETIKETT[",
		"ANGRERETT_FORKLARING[",
		"erRaaDrikkemelk(",
		"validerMerkeFelter(",
	]) {
		if (!kode.includes(symbol))
			feil.push(`bruker ikke core ${symbol.replace(/[([]$/, "")}`);
	}
	// Gamle hand-rullede spørringer skal være borte (MOB-T01-konformitet).
	if (/\.from\(\s*["'](produkt|parti|sporingspost)["']\s*\)/.test(kode))
		feil.push("hand-ruller fortsatt .from('produkt'/'parti'/…) i skjermen");
	// Skriving kun via DB-RPC (§18.1.4).
	if (!/\.rpc\(\s*["']legg_i_kurv["']/.test(kode))
		feil.push("legger ikke i kurv via DB-RPC legg_i_kurv");

	// Komponentstruktur-rekkefølge (E3): merking + allergener + angrerett FØR
	// den primære «Legg i handlekurv»-knappen.
	const idxMerking = kode.indexOf("<Merking felter={merking}");
	const idxAllergen = kode.indexOf("{allergener.tekst}");
	const idxAngrerett = kode.indexOf("{ANGRERETT_ETIKETT[angrerett]}");
	const idxKnapp = kode.indexOf('"Legg i handlekurv"}');
	if (idxMerking === -1) feil.push("rendrer ikke <Merking felter={merking}>");
	if (idxAllergen === -1) feil.push("rendrer ikke allergener.tekst (core)");
	if (idxAngrerett === -1)
		feil.push("rendrer ikke ANGRERETT_ETIKETT[angrerett] (core)");
	if (idxKnapp === -1) feil.push("mangler primær «Legg i handlekurv»-knapp");
	if (
		idxKnapp !== -1 &&
		[idxMerking, idxAllergen, idxAngrerett].some(
			(i) => i === -1 || i > idxKnapp,
		)
	)
		feil.push(
			"merking/allergener/angrerett står IKKE før «Legg i handlekurv» i komponentstrukturen",
		);

	logg(
		"STATISK",
		feil.length === 0,
		"(s1) vareside: core-kodevei + merking/allergener/angrerett FØR «Legg i kurv»",
		feil.length
			? feil.join(" | ")
			: `rekkefølge i kilden: Merking@${idxMerking} < allergener@${idxAllergen} < angrerett@${idxAngrerett} < knapp@${idxKnapp}; RPC legg_i_kurv`,
	);
	return feil.length === 0;
}

function sjekkS2() {
	const feil = [];
	const kildeRaw = lesFil("apps/mobil/app/produsent/[id].tsx");
	const provenyRaw = lesFil("apps/mobil/components/ui/ProvenyHistorie.tsx");
	if (kildeRaw === null || provenyRaw === null) {
		logg("STATISK", false, "(s2) produsentside", "fil mangler");
		return false;
	}
	const kode = utenKommentarer(kildeRaw);
	for (const symbol of [
		"hentProdusentMedPartier(",
		"<ProvenyHistorie",
		"kortHistorie={produsent.kort_historie}",
		"<PartiKort",
		"produsent.region",
		"produsent.sted",
	]) {
		if (!kode.includes(symbol)) feil.push(`mangler ${symbol}`);
	}
	// Webs SEO-form slug--uuid skal også løses (delt path-navnerom §P10.1).
	if (!/\[0-9a-f\]\{8\}/.test(kode))
		feil.push("løser ikke uuid fra slug--uuid-param (webs UUID-mønster)");
	// Progressiv proveny i komponenten: nivå 2 kun når kortversjonen er en
	// faktisk trunkering (webs regel), med toggle.
	const proveny = utenKommentarer(provenyRaw);
	if (!/fullTekst\s*!==\s*kortTekst/.test(proveny))
		feil.push(
			"ProvenyHistorie har ikke webs nivå-2-regel (fullTekst !== kortTekst)",
		);
	if (!proveny.includes("Les hele historien"))
		feil.push("ProvenyHistorie mangler «Les hele historien»-toggle");
	logg(
		"STATISK",
		feil.length === 0,
		"(s2) produsentside: core hentProdusentMedPartier + progressiv ProvenyHistorie",
		feil.length
			? feil.join(" | ")
			: "hentProdusentMedPartier; kort_historie→full historie-toggle; region/sted fra read-modellen; PartiKort",
	);
	return feil.length === 0;
}

function sjekkS3() {
	const feil = [];
	const filer = mobilKilde();
	// Juridisk tekst kommer fra core — aldri som mobil-lokal literal.
	const forbudteTekster = [
		"14 dagers angrerett",
		"Ingen angrerett",
		"Inneholder:",
		"Ikke til barn under",
		"angrerettloven §",
	];
	// Ordning-verdier (verifikasjonsmetadata_ordning_check 0014) skal aldri
	// stå som literal i VISNINGS-flatene denne ordren eier (vare-/produsent-
	// side + ui-komponenter) — påstander leses fra DB-rader via core.
	// Unntak: bonde-portalens INPUT-skjema (app/bonde/**) der produsenten selv
	// deklarerer ordning mot DB-CHECK-vokabularet — det er datafangst, ikke en
	// gjengitt påstand (MOB-T14-flate, utenfor MOB-T07s scope-lås).
	const forbudteOrdninger = [
		'"debio"',
		'"nyt_norge"',
		'"beskyttet_betegnelse"',
		'"ksl"',
		"'debio'",
		"'nyt_norge'",
		"'beskyttet_betegnelse'",
		"'ksl'",
	];
	const erVisningsflate = (rel) =>
		rel.startsWith(path.join("apps", "mobil", "app", "vare") + path.sep) ||
		rel.startsWith(path.join("apps", "mobil", "app", "produsent") + path.sep) ||
		rel.startsWith(path.join("apps", "mobil", "components", "ui") + path.sep);
	for (const fil of filer) {
		for (const t of forbudteTekster) {
			if (fil.kode.includes(t))
				feil.push(`${fil.rel} har app-lokal juridisk tekst: «${t}»`);
		}
		if (!erVisningsflate(fil.rel)) continue;
		for (const t of forbudteOrdninger) {
			if (fil.kode.includes(t))
				feil.push(`${fil.rel} har hardkodet ordning-verdi ${t}`);
		}
	}
	// Verifikasjoner rendres fra read-modellen (DB-radene), per påstand.
	const vare = utenKommentarer(
		lesFil("apps/mobil/app/vare/[parti_id].tsx") || "",
	);
	if (!/produsent\.verifikasjoner\.map\(/.test(vare))
		feil.push("varesiden mapper ikke produsent.verifikasjoner (DB-radene)");
	for (const symbol of [
		"ordningEtikett(",
		"VERIFIKASJON_STATUS_ETIKETT[",
		"v.ekstern_id",
		"v.verifisert_dato",
	]) {
		if (!vare.includes(symbol))
			feil.push(
				`varesiden viser ikke ${symbol.replace(/[([]$/, "")} per påstand`,
			);
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s3) ingen app-lokal juridisk tekst / hardkodet verifikasjonsmetadata",
		feil.length
			? feil.join(" | ")
			: `${filer.length} mobil-filer skannet; verifikasjoner rendres fra produsent.verifikasjoner med ordning/ekstern_id/dato/status`,
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = {
		s1: sjekkS1(),
		s2: sjekkS2(),
		s3: sjekkS3(),
		r1: false,
		r2: false,
		r3: false,
		d: false,
		t: false,
	};
	let webProsess = null;

	// ---------- lokal stack ----------
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNokkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (!apiUrl || !anonNokkel || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
		logg(
			"RUNTIME",
			false,
			"lokal Supabase-stack",
			"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm exec supabase start`)",
		);
		oppsummerOgAvslutt(krav);
		return;
	}

	const { createClient } = require("@supabase/supabase-js");
	const anon = createClient(apiUrl, anonNokkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});

	// Skjermens kodevei, transpilert: NØYAKTIG de samme core-modulene.
	const core = {
		katalog: lastModul(path.join(CORE, "katalog.ts")),
		merking: lastModul(path.join(CORE, "merking.ts")),
		validering: lastModul(path.join(CORE, "validering.ts")),
		domene: lastModul(path.join(CORE, "domene.ts")),
	};

	// ---------- (r1) per kategori: merking + allergener + angrerett ----------
	/** kategori → { beriket, merking, allergener, angrerett } */
	const perKategori = new Map();
	try {
		const r1Feil = [];
		const alle = await core.katalog.hentBerikedePartier(anon);
		for (const kategori of core.domene.KATEGORIER) {
			const kandidat = alle.find(
				(b) =>
					b.produkt.kategori === kategori &&
					!core.validering.erRaaDrikkemelk(b.produkt),
			);
			if (!kandidat) {
				r1Feil.push(`ingen kjøpbart parti i seed for kategori ${kategori}`);
				continue;
			}
			// Varesidens utledninger (samme funksjoner skjermen kaller):
			const beriket = await core.katalog.hentBeriketParti(
				anon,
				kandidat.parti.id,
			);
			if (!beriket) {
				r1Feil.push(`hentBeriketParti(${kandidat.parti.id}) → null`);
				continue;
			}
			const merking = core.merking.lovpaalagtMerking(beriket.produkt);
			const allergener = core.validering.allergenVisning(
				beriket.produkt.allergener,
			);
			const angrerett = core.validering.angrerettStatus(
				beriket.produkt.kategori,
				beriket.produkt.angrerett,
			);
			// §5-skjemaet: merking inneholder alltid en Allergener-rad, og
			// (når feltet er satt) radene kategoriens skjema krever.
			if (!merking.some((m) => m.etikett === "Allergener"))
				r1Feil.push(`${kategori}: merking mangler Allergener-raden`);
			if (!allergener.tekst)
				r1Feil.push(`${kategori}: allergenVisning gir tom tekst`);
			if (!core.validering.ANGRERETT_ETIKETT[angrerett])
				r1Feil.push(`${kategori}: angrerettStatus gir ukjent status`);
			const validering = core.validering.validerMerkeFelter(
				beriket.produkt.kategori,
				beriket.produkt,
				beriket.produkt,
			);
			if (validering.ok) {
				// Komplett merket vare: alle påkrevde §5-felter skal stå i merkingen.
				const antallFelter = merking.filter(
					(m) => m.etikett !== "Allergener",
				).length;
				const skjema = core.validering.JURIDISK_SKJEMA[kategori];
				if (skjema.pakrevd.length > 0 && antallFelter === 0)
					r1Feil.push(
						`${kategori}: §5 krever ${skjema.pakrevd.join(",")} men merkingen er tom`,
					);
			}
			perKategori.set(kategori, { beriket, merking, allergener, angrerett });
		}
		const sitering = [...perKategori.entries()]
			.slice(0, 3)
			.map(
				([k, v]) =>
					`${k}: [${v.merking.map((m) => `${m.etikett}=${m.verdi}`).join("; ")}] angrerett=${v.angrerett}`,
			)
			.join(" || ");
		logg(
			"RUNTIME",
			r1Feil.length === 0,
			"(r1) alle seed-kategorier: core-merking + allergener + angrerett via skjermens kodevei",
			r1Feil.length
				? r1Feil.join(" | ")
				: `${perKategori.size}/${core.domene.KATEGORIER.length} kategorier; f.eks. ${sitering}`,
		);
		krav.r1 = r1Feil.length === 0 && perKategori.size > 0;
	} catch (e) {
		logg(
			"RUNTIME",
			false,
			"(r1) per-kategori-utledning",
			String(e.message || e),
		);
	}

	// ---------- (r2) merking == web (servert HTML) ----------
	let basisUrl = process.env.VERIFY_WEB_URL || null;
	try {
		if (perKategori.size === 0) throw new Error("r1 ga ingen kategorier");
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNokkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				throw new Error(`next build feilet: ${bygg.ut.slice(-1500)}`);
			}
			const port = await ledigPort(4500);
			const nextBin = path.join(
				ROT,
				"node_modules",
				"next",
				"dist",
				"bin",
				"next",
			);
			webProsess = spawn(
				process.execPath,
				[nextBin, "start", "-p", String(port)],
				{
					cwd: path.join(ROT, "apps", "web"),
					env: { ...process.env, ...webEnv, CI: "1", FORCE_COLOR: "0" },
					detached: true,
					stdio: "ignore",
				},
			);
			basisUrl = `http://127.0.0.1:${port}`;
			const frist = Date.now() + 90 * 1000;
			while (Date.now() < frist) {
				if (curl(`${basisUrl}/butikk`).ok) break;
				await pause(1500);
			}
		}

		const r2Feil = [];
		const siterte = [];
		for (const [kategori, v] of perKategori) {
			const url = `${basisUrl}/vare/${v.beriket.parti.id}`;
			const res = curl(url);
			if (!res.ok) {
				r2Feil.push(`${kategori}: curl ${url} → HTTP ${res.status}`);
				continue;
			}
			const tekst = htmlTilTekst(res.body);
			// Merking: hvert felt mobil-kodeveien produserte skal stå i webs HTML.
			for (const felt of v.merking) {
				if (!tekst.includes(felt.etikett))
					r2Feil.push(
						`${kategori}: web-HTML mangler merkefelt «${felt.etikett}»`,
					);
				if (!tekst.includes(felt.verdi))
					r2Feil.push(
						`${kategori}: web-HTML mangler merkeverdi «${felt.verdi}» (${felt.etikett})`,
					);
			}
			// Allergener FØR kjøp (WEB-T40): samme tilstand + samme tekst.
			if (!res.body.includes(`data-allergener="${v.allergener.tilstand}"`))
				r2Feil.push(
					`${kategori}: web-HTML mangler data-allergener="${v.allergener.tilstand}"`,
				);
			if (!tekst.includes(v.allergener.tekst))
				r2Feil.push(
					`${kategori}: web-HTML mangler allergentekst «${v.allergener.tekst}»`,
				);
			// Angrerett FØR kjøp (WEB-T35): samme status + samme etikett.
			if (!res.body.includes(`data-angrerett="${v.angrerett}"`))
				r2Feil.push(
					`${kategori}: web-HTML mangler data-angrerett="${v.angrerett}"`,
				);
			const etikett = core.validering.ANGRERETT_ETIKETT[v.angrerett];
			if (!tekst.includes(etikett))
				r2Feil.push(
					`${kategori}: web-HTML mangler angrerett-etikett «${etikett}»`,
				);
			if (siterte.length < 2)
				siterte.push(
					`${kategori} (${v.beriket.produkt.navn}): web viser «Allergener: ${v.allergener.tekst}» + «${etikett}» + [${v.merking.map((m) => `${m.etikett}: ${m.verdi}`).join("; ")}]`,
				);
		}
		logg(
			"RUNTIME",
			r2Feil.length === 0,
			"(r2) merking/allergener/angrerett identisk med servert web-HTML per kategori",
			r2Feil.length
				? r2Feil.slice(0, 8).join(" | ")
				: `${perKategori.size} varesider curl-et; ${siterte.join(" || ")}`,
		);
		krav.r2 = r2Feil.length === 0;
	} catch (e) {
		logg("RUNTIME", false, "(r2) merking mot web", String(e.message || e));
	} finally {
		if (webProsess) {
			try {
				process.kill(-webProsess.pid, "SIGTERM");
			} catch {
				try {
					webProsess.kill("SIGTERM");
				} catch {}
			}
		}
	}

	// ---------- (r3) verifikasjonsmetadata fra DB, aldri hardkodet ----------
	try {
		const r3Feil = [];
		// Finn en produsent i seed med verifikasjonsmetadata-rader.
		const verifRes = await anon
			.from("verifikasjonsmetadata")
			.select("*")
			.eq("eier_type", "produsent")
			.order("ordning", { ascending: true });
		if (verifRes.error) throw new Error(verifRes.error.message);
		const rader = verifRes.data || [];
		if (rader.length === 0)
			throw new Error("ingen verifikasjonsmetadata-rader i seed");

		// Et katalog-parti fra en produsent med rader (skjermens inngang).
		const alle = await core.katalog.hentBerikedePartier(anon);
		const eiere = new Set(rader.map((r) => r.eier_id));
		const kandidat = alle.find((b) => eiere.has(b.produsent.id));
		if (!kandidat)
			throw new Error("ingen katalog-parti fra produsent med verifikasjoner");
		const beriket = await core.katalog.hentBeriketParti(
			anon,
			kandidat.parti.id,
		);
		if (!beriket) throw new Error("hentBeriketParti → null for kandidaten");

		// DB-fasit for akkurat denne produsenten + produktet (polymorf eier —
		// samme utvalg som core-spørringen henter for varesiden).
		const fasit = (
			await anon
				.from("verifikasjonsmetadata")
				.select("*")
				.or(
					`and(eier_type.eq.produsent,eier_id.eq.${beriket.produsent.id}),` +
						`and(eier_type.eq.produkt,eier_id.eq.${beriket.produkt.id})`,
				)
				.order("ordning", { ascending: true })
		).data;
		const tilNokkel = (v) =>
			`${v.ordning}|${v.ekstern_id ?? ""}|${v.verifisert_dato ?? ""}|${v.status}`;
		const visning = beriket.produsent.verifikasjoner.map(tilNokkel).sort();
		const dbNokler = (fasit || []).map(tilNokkel).sort();
		if (visning.length === 0)
			r3Feil.push("read-modellen har ingen verifikasjoner for kandidaten");
		if (JSON.stringify(visning) !== JSON.stringify(dbNokler))
			r3Feil.push(
				`read-modell != DB: [${visning.join(" ; ")}] vs [${dbNokler.join(" ; ")}]`,
			);

		// Hardkodings-sjekk: DB-enes ekstern_id-verdier finnes ikke i mobil-kilden.
		const filer = mobilKilde();
		for (const rad of rader) {
			if (!rad.ekstern_id) continue;
			for (const fil of filer) {
				if (fil.kode.includes(rad.ekstern_id))
					r3Feil.push(`${fil.rel} hardkoder ekstern_id «${rad.ekstern_id}»`);
			}
		}
		logg(
			"RUNTIME",
			r3Feil.length === 0,
			"(r3) verifikasjonsmetadata gjengis fra DB-rader, ikke hardkodet",
			r3Feil.length
				? r3Feil.join(" | ")
				: `${visning.length} påstander fra DB for ${beriket.produsent.navn}: [${visning.join(" ; ")}]; ingen ekstern_id i mobil-kilden`,
		);
		krav.r3 = r3Feil.length === 0;
	} catch (e) {
		logg(
			"RUNTIME",
			false,
			"(r3) verifikasjonsmetadata fra DB",
			String(e.message || e),
		);
	}

	// ---------- (d) design-lint native ----------
	const lint = kjør(["node", path.join("scripts", "verify-design-native.js")]);
	krav.d = lint.kode === 0;
	logg(
		"GATE",
		krav.d,
		"(d) verify-design-native.js → exit 0",
		krav.d ? "design-lint grønt" : lint.ut.slice(-1500),
	);

	// ---------- (t) tsc --noEmit i apps/mobil ----------
	const tsc = kjør(["pnpm", "exec", "tsc", "--noEmit"], { cwd: MOBIL });
	krav.t = tsc.kode === 0;
	logg(
		"GATE",
		krav.t,
		"(t) tsc --noEmit (apps/mobil)",
		krav.t ? "typecheck grønt" : tsc.ut.slice(-1500),
	);

	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const navn = Object.keys(krav);
	const grønne = navn.filter((k) => krav[k]);
	console.log("");
	console.log(
		`verify-MOB-T07: ${grønne.length}/${navn.length} krav grønne (${navn
			.map((k) => `${k}=${krav[k] ? "PASS" : "FAIL"}`)
			.join(" ")})`,
	);
	process.exit(grønne.length === navn.length ? 0 : 1);
}

hoved().catch((e) => {
	console.error("verify-MOB-T07: uventet feil:", e);
	process.exit(1);
});
