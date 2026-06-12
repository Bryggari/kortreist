#!/usr/bin/env node
/**
 * verify-MOB-T05.js — selv-verifisering for MOB-T05 (katalog-paritet:
 * proveny, klasse, ferdigberegnet kr/kg + tilgjengelig + avstand; spec/07
 * §P3.1/§P4, design-kanon §5). Alt kjører mot LOKAL Supabase-stack
 * (byggespec §11) — aldri hosted. Nøkler hentes runtime fra `supabase
 * status` og skrives ALDRI til logg/fil.
 *
 * Krav (ordre MOB-T05 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  app/katalog/index.tsx leser katalogen via core
 *       hentBerikedePartier (@kortreist/core/katalog) og avstand via core
 *       avstandKm/senterpunktFor (@kortreist/core/geo); ingen håndrullede
 *       .from("produkt")/.from("parti")-spørringer igjen i katalog-flaten;
 *       skjermen rendrer PartiKort.
 *  (s2) STATISK  PartiKort/ProvenyBadge (components/ui) viser core-symboler:
 *       prisInklMva, enhetspris, jamforpris, kjopbarMengde (tilgjengelig),
 *       KLASSE_ETIKETT, rabattProsent, proveny_andel → ProvenyBadge. SAMME
 *       core-symbol-paritet med web: web PartiKort bruker kjopbarMengde/
 *       prisInklMva/jamforpris fra samme core.
 *  (s3) STATISK  ingen inline-regning i katalog-flaten (§P2: appen er et
 *       vindu, ikke en kalkulator): ingen mva-faktor (1.15/0.15/(1 +),
 *       ingen mengde_tilgjengelig − mengde_reservert; «× 100» kun i
 *       ProvenyBadge (presentasjonsavrunding, samme sted som web).
 *  (s4) STATISK  touch-target: PartiKort-trykkflaten har minHeight
 *       theme.touchTargetMin (44) — akseptkriterium fra design-gaten; og
 *       trykkrespons bruker varighet()/useReducedMotion (token-styrt,
 *       reduced-motion-håndtert).
 *  (s5) STATISK  hentBilde-fallbacken (eksisterende M3-atferd) har
 *       kostnadsvakter: in-memory cache + ingen nettkall uten API-nøkkel
 *       (core/pexels.ts) + PartiKort kaller KUN når bilde_url mangler.
 *  (r1) RUNTIME  SAMME CORE-KODEVEI som mobil-skjermen: packages/core
 *       {katalog,lesemodell,domene,format,geo/avstand}.ts transpileres
 *       (typescript.transpileModule) og hentBerikedePartier kjøres mot
 *       lokal seed-DB (anon-RLS). kjopbarMengde sammenlignes eksplisitt mot
 *       DB-rådata (mengde_tilgjengelig − mengde_reservert, klampet til 0)
 *       for HVERT parti; ≥3 partier i katalogen.
 *  (r2) RUNTIME  TALL-PARITET MOT WEB: web bygges/startes (eller
 *       VERIFY_WEB_URL gjenbrukes), `curl /butikk` (alle paginerte sider);
 *       HVERT parti matches ÉN-TIL-ÉN mot sitt varekort via den kanoniske
 *       /vare/<parti_id>-lenken i kortet (§P4), og AKKURAT det kortet må
 *       inneholde ALLE fire byte-identiske strenger: totalpris
 *       inkl. mva («kr N/enhet»), «Enhetspris N kr/kg|kr/L|kr/stk · inkl.
 *       mva», klasse-etikett og «N % til bonden»; og utsolgt-tilstanden i
 *       webs kort («Utsolgt») er identisk med core kjopbarMengde/status —
 *       samme regel som mobil-kortet. ≥3 varer verifisert.
 *  (r3) RUNTIME  AVSTAND-PARITET (kontrollert region/seed): nedslagsfelt
 *       med senterpunkt fra DB → kr_region-cookie (samme kontrakt som
 *       mobilens AsyncStorage-nøkkel) → `curl /butikk` med cookie →
 *       multisettet av «N,N km fra deg»-strenger i HTML == multisettet
 *       beregnet via core avstandKm + samme fallback-kjede (parti-geo →
 *       produsent-geo) som mobil-skjermen bruker; og webs felt-katalog
 *       (antall kort) == core produsenterIFelt-settet (samme felt-filter
 *       som mobil-skjermen bruker med valgt felt).
 *  (d)  GATE     node scripts/verify-design-native.js → exit 0.
 *  (t)  GATE     tsc --noEmit grønt i apps/mobil.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T05.js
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
	resultater.push({ klasse, ok, navn, detalj });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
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

function lesFil(rel) {
	const sti = path.join(ROT, rel);
	return fs.existsSync(sti) ? fs.readFileSync(sti, "utf8") : null;
}

// ------------------------------------------------------------------
// CORE-KODEVEI: transpiler packages/core-modulene mobil-skjermen bruker og
// kjør dem direkte (typescript.transpileModule — ingen replika av logikken).
// ------------------------------------------------------------------
const ts = require("typescript");
const coreModulCache = new Map();

function lastCoreModul(absSti) {
	const nokkel = path.resolve(absSti);
	if (coreModulCache.has(nokkel)) return coreModulCache.get(nokkel);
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
	coreModulCache.set(nokkel, m.exports);
	const krev = (id) => {
		// Type-only-avhengigheter er fjernet av transpileringen; resterende
		// runtime-imports er core-interne relative stier.
		if (id.startsWith(".")) {
			let mål = path.resolve(path.dirname(nokkel), id);
			if (!mål.endsWith(".ts")) mål += ".ts";
			if (path.basename(mål) === "db.types.ts") return {}; // kun typer
			return lastCoreModul(mål);
		}
		return require(id);
	};
	new Function("require", "module", "exports", outputText)(krev, m, m.exports);
	// new Function-evaluering muterer m.exports etter cache-innsetting —
	// oppdater cachen med endelig objekt.
	coreModulCache.set(nokkel, m.exports);
	return m.exports;
}

// ------------------------------------------------------------------
// Lokal stack — nøkler runtime fra `supabase status`, aldri logget.
// ------------------------------------------------------------------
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

/** Varekort-blokker avgrenset til </article> (samme som verify-WEB-T05). */
function lesVarekort(html) {
	return html
		.split("<article")
		.slice(1)
		.map((a) => a.split("</article>")[0].replace(/<!--[\s\S]*?-->/g, ""));
}

function finnRelNext(html) {
	const anker = html.match(/<a\b[^>]*\brel="next"[^>]*>/);
	if (!anker) return null;
	const href = anker[0].match(/href="([^"]+)"/);
	return href ? href[1].replace(/&amp;/g, "&") : null;
}

/** Hent alle varekort over alle paginerte sider. */
async function alleKortFraButikk(basisUrl, headers) {
	const kort = [];
	let url = `${basisUrl}/butikk`;
	const sett = new Set();
	while (url && !sett.has(url)) {
		sett.add(url);
		const res = curl(url, headers);
		if (!res.ok) {
			throw new Error(`curl ${url} → HTTP ${res.status} ${res.feil}`);
		}
		kort.push(...lesVarekort(res.body));
		const neste = finnRelNext(res.body);
		url = neste ? new URL(neste, basisUrl).toString() : null;
	}
	return kort;
}

// ------------------------------------------------------------------
// STATISK (s1–s4)
// ------------------------------------------------------------------
function sjekkS1() {
	const feil = [];
	const kildeRaw = lesFil("apps/mobil/app/katalog/index.tsx");
	if (kildeRaw === null) {
		logg("STATISK", false, "(s1) katalog leser via core", "fil mangler");
		return false;
	}
	const kode = utenKommentarer(kildeRaw);
	if (!/from\s+["']@kortreist\/core\/katalog["']/.test(kode))
		feil.push("importerer ikke @kortreist/core/katalog");
	if (!/hentBerikedePartier\(\s*supabase\s*\)/.test(kode))
		feil.push("kaller ikke hentBerikedePartier(supabase)");
	if (!/from\s+["']@kortreist\/core\/geo["']/.test(kode))
		feil.push("importerer ikke @kortreist/core/geo");
	if (!/avstandKm\(/.test(kode)) feil.push("bruker ikke core avstandKm");
	if (!/senterpunktFor\(/.test(kode))
		feil.push("bruker ikke core senterpunktFor");
	// Felt-avgrensing (§4.1b-invariant): med valgt felt brukes SAMME core-
	// filter som web /butikk — produsenterIFelt over FK-ene fra 0016.
	if (!/produsenterIFelt\(/.test(kode))
		feil.push("bruker ikke core produsenterIFelt (felt-avgrensing som web)");
	if (!/<PartiKort\b/.test(kode)) feil.push("rendrer ikke PartiKort");
	// Ingen håndrullet katalog-spørring igjen (nedslagsfelt-oppslag er lov —
	// det er region-tilstand, ikke katalog-berikelse).
	if (/\.from\(\s*["']produkt["']\s*\)/.test(kode))
		feil.push('håndrullet .from("produkt") igjen');
	if (/\.from\(\s*["']parti["']\s*\)/.test(kode))
		feil.push('håndrullet .from("parti") igjen');
	logg(
		"STATISK",
		feil.length === 0,
		"(s1) katalog-berikelse via core (hentBerikedePartier + geo)",
		feil.length
			? feil.join(" | ")
			: "core-kall verifisert, ingen håndrullede katalog-spørringer",
	);
	return feil.length === 0;
}

function sjekkS2() {
	const feil = [];
	const partiKort = lesFil("apps/mobil/components/ui/PartiKort.tsx");
	const provenyBadge = lesFil("apps/mobil/components/ui/ProvenyBadge.tsx");
	const webPartiKort = lesFil("apps/web/src/components/PartiKort.tsx");
	if (partiKort === null || provenyBadge === null) {
		logg(
			"STATISK",
			false,
			"(s2) PartiKort/ProvenyBadge native-paritet",
			"komponentfil mangler",
		);
		return false;
	}
	const kode = utenKommentarer(partiKort);
	for (const symbol of [
		"prisInklMva",
		"enhetspris",
		"jamforpris",
		"kjopbarMengde",
		"KLASSE_ETIKETT",
		"rabattProsent",
	]) {
		if (!kode.includes(symbol))
			feil.push(`PartiKort bruker ikke core-symbol ${symbol}`);
	}
	if (!/from\s+["']@kortreist\/core\/domene["']/.test(kode))
		feil.push("PartiKort importerer ikke @kortreist/core/domene");
	if (!/from\s+["']@kortreist\/core\/format["']/.test(kode))
		feil.push("PartiKort importerer ikke @kortreist/core/format");
	if (!/<ProvenyBadge\s+andel=\{parti\.proveny_andel\}/.test(kode))
		feil.push("PartiKort sender ikke parti.proveny_andel til ProvenyBadge");
	if (!/% til bonden/.test(provenyBadge))
		feil.push("ProvenyBadge mangler «% til bonden»-teksten (web-paritet)");
	// Web-paritet på symbolnivå: web-kortet bruker SAMME core-symboler.
	if (webPartiKort) {
		const webKode = utenKommentarer(webPartiKort);
		for (const symbol of ["kjopbarMengde", "prisInklMva", "jamforpris"]) {
			if (!webKode.includes(symbol))
				feil.push(
					`web PartiKort mangler core-symbol ${symbol} (paritetsanker)`,
				);
		}
	} else {
		feil.push("apps/web/src/components/PartiKort.tsx mangler");
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s2) PartiKort/ProvenyBadge viser core-symboler (samme som web)",
		feil.length
			? feil.join(" | ")
			: "alle seks core-symboler + proveny_andel-badge",
	);
	return feil.length === 0;
}

function sjekkS3() {
	const feil = [];
	const filer = [
		["apps/mobil/app/katalog/index.tsx", false],
		["apps/mobil/components/ui/PartiKort.tsx", false],
		["apps/mobil/components/ui/ProvenyBadge.tsx", true],
	];
	for (const [rel, erProvenyBadge] of filer) {
		const kilde = lesFil(rel);
		if (kilde === null) {
			feil.push(`${rel}: mangler`);
			continue;
		}
		const kode = utenKommentarer(kilde);
		if (/1\.15|0\.15|\(\s*1\s*\+/.test(kode))
			feil.push(`${rel}: inline mva-faktor`);
		if (/mengde_tilgjengelig\s*-|-\s*\w*\.?mengde_reservert/.test(kode))
			feil.push(`${rel}: inline tilgjengelig-subtraksjon`);
		if (!erProvenyBadge && /\*\s*100\b/.test(kode))
			feil.push(`${rel}: inline ×100 utenfor ProvenyBadge`);
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s3) ingen inline-regning i katalog-flaten (§P2)",
		feil.length
			? feil.join(" | ")
			: "ingen mva-/mengde-aritmetikk i skjerm/kort",
	);
	return feil.length === 0;
}

function sjekkS4() {
	const feil = [];
	const kilde = lesFil("apps/mobil/components/ui/PartiKort.tsx");
	if (kilde === null) {
		logg(
			"STATISK",
			false,
			"(s4) touch-target + token-styrt respons",
			"fil mangler",
		);
		return false;
	}
	if (!/minHeight:\s*theme\.touchTargetMin/.test(kilde))
		feil.push("trykkflaten mangler minHeight: theme.touchTargetMin (44)");
	if (!/useReducedMotion\(\)/.test(kilde))
		feil.push("mangler useReducedMotion (reduced-motion-håndtering)");
	if (!/varighet\(\s*theme\.motion\.duration\./.test(kilde))
		feil.push(
			"trykkrespons er ikke token-styrt via varighet(theme.motion.duration…)",
		);
	logg(
		"STATISK",
		feil.length === 0,
		"(s4) touch-target ≥44 + token-styrt, reduced-motion-håndtert respons",
		feil.length
			? feil.join(" | ")
			: "minHeight=touchTargetMin; varighet()+useReducedMotion",
	);
	return feil.length === 0;
}

function sjekkS5() {
	const feil = [];
	// hentBilde-fallbacken (eksisterende M3-atferd) SKAL ha kostnadsvakter:
	// (a) in-memory cache, (b) ingen nettkall uten API-nøkkel, og (c) kortet
	// kaller den KUN når produktet mangler bilde_url.
	const pexels = lesFil("packages/core/pexels.ts");
	const partiKort = lesFil("apps/mobil/components/ui/PartiKort.tsx");
	const reeksport = lesFil("apps/mobil/lib/pexels.ts");
	if (pexels === null || partiKort === null || reeksport === null) {
		logg("STATISK", false, "(s5) hentBilde-kostnadsvakter", "fil mangler");
		return false;
	}
	if (!/cache\.has\(/.test(pexels) || !/cache\.set\(/.test(pexels))
		feil.push("core/pexels.ts mangler in-memory cache");
	if (!/if\s*\(!KEY\)\s*return null/.test(pexels))
		feil.push("core/pexels.ts mangler nøkkel-vakt (ingen kall uten API-key)");
	if (!/@kortreist\/core\/pexels/.test(reeksport))
		feil.push("apps/mobil/lib/pexels.ts er ikke ren core-re-eksport");
	const kode = utenKommentarer(partiKort);
	if (!/if\s*\(produkt\.bilde_url\)\s*return/.test(kode))
		feil.push("PartiKort kaller hentBilde uten bilde_url-vakt");
	logg(
		"STATISK",
		feil.length === 0,
		"(s5) hentBilde-fallback har cache + nøkkel-vakt + bilde_url-vakt",
		feil.length
			? feil.join(" | ")
			: "core/pexels.ts: cache + !KEY→null; PartiKort: kall kun uten bilde_url",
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
		s4: sjekkS4(),
		s5: sjekkS5(),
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

	// ---------- (r1) samme core-kodevei mot lokal seed ----------
	let katalog = [];
	let core = null;
	try {
		core = {
			katalog: lastCoreModul(path.join(CORE, "katalog.ts")),
			domene: lastCoreModul(path.join(CORE, "domene.ts")),
			format: lastCoreModul(path.join(CORE, "format.ts")),
			avstand: lastCoreModul(path.join(CORE, "geo", "avstand.ts")),
			lesemodell: lastCoreModul(path.join(CORE, "lesemodell.ts")),
		};
		const { createClient } = require("@supabase/supabase-js");
		const sb = createClient(apiUrl, anonNokkel, {
			auth: {
				persistSession: false,
				autoRefreshToken: false,
				detectSessionInUrl: false,
			},
		});
		// SAMME funksjon mobil-skjermen kaller (transpilert core-kode, ikke replika).
		katalog = await core.katalog.hentBerikedePartier(sb);

		const r1Feil = [];
		if (katalog.length < 3)
			r1Feil.push(`kun ${katalog.length} partier i katalogen (krever ≥3)`);
		// Eksplisitt tilgjengelig-sammenligning: core kjopbarMengde mot DB-rådata.
		const raRes = await sb
			.from("parti")
			.select("id, mengde_tilgjengelig, mengde_reservert")
			.eq("status", "pakket");
		if (raRes.error) throw new Error(`parti-rådata: ${raRes.error.message}`);
		const raPerId = new Map(raRes.data.map((r) => [r.id, r]));
		const eksempler = [];
		for (const b of katalog) {
			const ra = raPerId.get(b.parti.id);
			if (!ra) {
				r1Feil.push(`parti ${b.parti.id} mangler i rådata`);
				continue;
			}
			const oracle = Math.max(
				0,
				Number(ra.mengde_tilgjengelig) - Number(ra.mengde_reservert),
			);
			const viaCore = core.domene.kjopbarMengde(b.parti);
			if (viaCore !== oracle)
				r1Feil.push(
					`kjopbarMengde(${b.parti.id})=${viaCore} != rådata ${oracle}`,
				);
			else if (eksempler.length < 3)
				eksempler.push(`${b.produkt.navn}: tilgjengelig=${viaCore}`);
		}
		logg(
			"RUNTIME",
			r1Feil.length === 0,
			"(r1) core-kodevei (hentBerikedePartier + kjopbarMengde) mot seed",
			r1Feil.length
				? r1Feil.join(" | ")
				: `${katalog.length} partier; tilgjengelig fra core == DB-rådata for alle; eks: ${eksempler.join("; ")}`,
		);
		krav.r1 = r1Feil.length === 0;
	} catch (e) {
		logg(
			"RUNTIME",
			false,
			"(r1) core-kodevei mot seed",
			String(e.message || e),
		);
	}

	// ---------- web-server: gjenbruk eller build+start ----------
	let basisUrl = process.env.VERIFY_WEB_URL || null;
	try {
		if (!basisUrl && krav.r1) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNokkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				logg("RUNTIME", false, "next build", bygg.ut.slice(-2500));
			} else {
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
		}

		// ---------- (r2) tall-paritet mot web /butikk ----------
		if (basisUrl && krav.r1 && core) {
			const r2Feil = [];
			const kort = await alleKortFraButikk(basisUrl, []);
			if (kort.length !== katalog.length)
				r2Feil.push(
					`web viser ${kort.length} varekort != core-katalog ${katalog.length}`,
				);
			let verifisert = 0;
			const siterte = [];
			for (const b of katalog) {
				// Ferdigberegnede strenger via SAMME transpilerte core-funksjoner
				// som mobil-kortet bruker (prisInklMva/enhetspris/jamforpris/
				// KLASSE_ETIKETT) + proveny-prosenten slik begge kanal-badgene
				// avleder den (round(andel × 100)).
				const pris = core.domene.prisInklMva(b.parti.pris_grunnlag);
				const hovedpris = core.format.enhetspris(pris, b.produkt.enhet);
				const jamfor = `Enhetspris ${core.format.jamforpris(pris, b.produkt.enhet)} · inkl. mva`;
				const klasse = core.domene.KLASSE_ETIKETT[b.parti.kvalitetsklasse];
				const proveny = `${Math.round(b.parti.proveny_andel * 100)} % til bonden`;
				// ÉN-TIL-ÉN-matching: webs kort lenker /vare/<parti_id> (kanonisk
				// ID, §P4) — kortet identifiseres på parti-id, deretter kreves
				// ALLE fire strenger i AKKURAT det kortet.
				const kandidater = kort.filter((k) =>
					k.includes(`/vare/${b.parti.id}`),
				);
				if (kandidater.length !== 1) {
					r2Feil.push(
						`${b.produkt.navn} (${b.parti.id.slice(0, 8)}…): ${kandidater.length} kort med /vare/<parti_id> (forventet 1)`,
					);
					continue;
				}
				const treff = kandidater[0];
				const mangler = [
					["totalpris", hovedpris],
					["jamførpris", jamfor],
					["klasse", klasse],
					["proveny", proveny],
				].filter(([, s]) => !treff.includes(s));
				if (mangler.length > 0) {
					r2Feil.push(
						`${b.produkt.navn} (${b.parti.id.slice(0, 8)}…): kortet mangler ${mangler
							.map(([n, s]) => `${n}=«${s}»`)
							.join(", ")}`,
					);
				} else {
					// Eksplisitt tilgjengelig-paritet mot web: webs kort viser
					// «Utsolgt» (LeggIKurv) hvis og bare hvis SAMME core-symbol
					// (kjopbarMengde ≤ 0 eller status utsolgt) sier utsolgt —
					// identisk regel som mobil-kortet (PartiKort).
					const utsolgtCore =
						core.domene.kjopbarMengde(b.parti) <= 0 ||
						b.parti.status === "utsolgt";
					const utsolgtWeb = />\s*Utsolgt\s*</.test(treff);
					if (utsolgtCore !== utsolgtWeb) {
						r2Feil.push(
							`${b.produkt.navn}: utsolgt-tilstand core=${utsolgtCore} != web=${utsolgtWeb}`,
						);
					} else {
						verifisert++;
						if (siterte.length < 3)
							siterte.push(
								`«${hovedpris}» «${jamfor}» «${klasse}» «${proveny}» utsolgt=${utsolgtWeb}`,
							);
					}
				}
			}
			if (verifisert < 3)
				r2Feil.push(`kun ${verifisert} varer verifisert (krever ≥3)`);
			logg(
				"RUNTIME",
				r2Feil.length === 0,
				"(r2) tall-paritet: core-kodevei == servert web-HTML (/butikk)",
				r2Feil.length
					? r2Feil.join(" | ")
					: `${verifisert}/${katalog.length} varer byte-identiske; eks: ${siterte.join(" ; ")}`,
			);
			krav.r2 = r2Feil.length === 0;
		} else if (!basisUrl) {
			logg(
				"RUNTIME",
				false,
				"(r2) tall-paritet mot web",
				"ingen web-server tilgjengelig",
			);
		}

		// ---------- (r3) avstand-paritet med kontrollert region ----------
		if (basisUrl && krav.r1 && core) {
			const r3Feil = [];
			try {
				const { createClient } = require("@supabase/supabase-js");
				const sb = createClient(apiUrl, anonNokkel, {
					auth: {
						persistSession: false,
						autoRefreshToken: false,
						detectSessionInUrl: false,
					},
				});
				const feltRes = await sb
					.from("nedslagsfelt")
					.select("*")
					.not("senterpunkt", "is", null)
					.order("navn", { ascending: true })
					.limit(1)
					.maybeSingle();
				if (feltRes.error) throw new Error(feltRes.error.message);
				const felt = feltRes.data;
				if (!felt)
					throw new Error(
						"ingen nedslagsfelt med senterpunkt i seed (kontrollert region kreves)",
					);
				const senter = core.lesemodell.lokasjonTilLatLon(felt.senterpunkt);
				if (!senter) throw new Error("senterpunkt parser ikke som punkt");

				// Forventet multisett via core avstandKm + SAMME fallback-kjede
				// som mobil-skjermen (parti-geo → produsent-geo → ingen).
				const KM_FORMAT = new Intl.NumberFormat("nb-NO", {
					minimumFractionDigits: 1,
					maximumFractionDigits: 1,
				});
				const forventet = [];
				for (const b of katalog) {
					const til =
						b.parti.hentested_lat !== 0 || b.parti.hentested_lon !== 0
							? { lat: b.parti.hentested_lat, lon: b.parti.hentested_lon }
							: b.produsent.lat !== 0 || b.produsent.lon !== 0
								? { lat: b.produsent.lat, lon: b.produsent.lon }
								: null;
					if (til && b.produsent.nedslagsfelt_id === felt.id) {
						const d = core.avstand.avstandKm(
							senter.lat,
							senter.lon,
							til.lat,
							til.lon,
						);
						forventet.push(`${KM_FORMAT.format(d)} km fra deg`);
					}
				}
				if (forventet.length < 1)
					throw new Error("ingen partier med geo i feltet — seed mangler data");

				const cookie = `kr_region=${encodeURIComponent(
					JSON.stringify({ feltId: felt.id, navn: felt.navn }),
				)}`;
				const kortMedFelt = await alleKortFraButikk(basisUrl, [
					`Cookie: ${cookie}`,
				]);
				// Felt-avgrensing-paritet: webs felt-katalog == core produsenterIFelt-
				// settet (samme filter mobil-skjermen nå bruker med valgt felt).
				const iFeltAntall = katalog.filter(
					(b) => b.produsent.nedslagsfelt_id === felt.id,
				).length;
				if (kortMedFelt.length !== iFeltAntall)
					r3Feil.push(
						`web felt-katalog ${kortMedFelt.length} kort != core felt-sett ${iFeltAntall}`,
					);
				const funnet = [];
				for (const k of kortMedFelt) {
					const m = k.match(/([\d  .,]+)\skm fra deg/);
					if (m) funnet.push(`${m[1]} km fra deg`.normalize());
				}
				const sorter = (a) => [...a].sort((x, y) => x.localeCompare(y, "nb"));
				const a = sorter(forventet);
				const bb = sorter(funnet);
				if (a.length !== bb.length || a.some((v, i) => v !== bb[i]))
					r3Feil.push(
						`web-avstander [${bb.join(", ")}] != core-avstander [${a.join(", ")}]`,
					);
				logg(
					"RUNTIME",
					r3Feil.length === 0,
					"(r3) avstand-paritet: core avstandKm == web «km fra deg» (felt-cookie)",
					r3Feil.length
						? r3Feil.join(" | ")
						: `felt «${felt.navn}»; ${bb.length} kort; eks: «${bb[0]}»`,
				);
				krav.r3 = r3Feil.length === 0;
			} catch (e) {
				logg(
					"RUNTIME",
					false,
					"(r3) avstand-paritet (kontrollert region)",
					String(e.message || e),
				);
			}
		} else if (!basisUrl) {
			logg(
				"RUNTIME",
				false,
				"(r3) avstand-paritet",
				"ingen web-server tilgjengelig",
			);
		}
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
		`verify-MOB-T05: ${grønne.length}/${navn.length} krav grønne (${navn
			.map((k) => `${k}=${krav[k] ? "PASS" : "FAIL"}`)
			.join(" ")})`,
	);
	process.exit(grønne.length === navn.length ? 0 : 1);
}

hoved().catch((e) => {
	console.error("verify-MOB-T05: uventet feil:", e);
	process.exit(1);
});
