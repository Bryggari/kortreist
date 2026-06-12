#!/usr/bin/env node
/**
 * verify-MOB-T10.js — selv-verifisering for MOB-T10 (checkout: juridiske
 * gater — betalingsplikt T36, terskel T37, klasse-2/avvik T38, angrerett
 * T35, øreavrunding T39 — speilet som påkrevde felt, §P5.3 kryss-kanal).
 * Evidensklasse E3: juridiske gater/betaling/atomisitet — rå DB-rader inline.
 *
 * Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted.
 * Nøkler hentes runtime fra `supabase status`; DB-fasit leses med pg via
 * LOKAL_DB_URL (env eller gitignored .env.local) — credentials logges aldri.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s)  STATISK  checkout/index.tsx er core-kodeveien: hentMinKurv +
 *       berikMinKurv (core/kurv), tilCheckoutLinjer + utkastFraCheckoutLinjer
 *       + terskelKravFor (core/ordre), ANGRERETT_ETIKETT (core/validering),
 *       vippsModus/opprettBetaling (core-adapter WEB-T12). rundOpp init
 *       useState(false); p_avrund_oppover settes fra rundOpp — ALDRI
 *       hardkodet true. Knappen er merket «Bestill med betalingsplikt» og
 *       bestillingssteget rendres uten scroll (SkjermSkall scroll={false}).
 *       Eneste vei til opprettBetaling er bestillMedBetalingsplikt (etter
 *       vurderGater). Scope-lås: ingen handoff-transport (kortreist://, T11),
 *       ingen ordrebekreftelse-rute (T13).
 *  (g)  GATE-LOGIKK fra TS-KILDEN (transpilert modul — aldri replika):
 *       vurderGater blokkerer kjøp uten betalingsplikt-bekreftelse, uten
 *       avvik-aksept per vare og uten terskel-bekreftelse (linje + total);
 *       alt bekreftet → klar. Kravene avledes av core-reglene (gateKravFor)
 *       på EKTE DB-linjer.
 *  (i)  MARKUP fra TS-KILDEN (react-native-web + renderToStaticMarkup —
 *       komponentene selv er fasiten): RundOppValg init false → aria-checked
 *       ="false" og ingen hake (aldri forhåndsvalgt); valgt=true → "true".
 *       GateAvkryssing ubekreftet → aria-checked="false". BestillingsSeksjon
 *       med EKTE utkast: «Det du bestiller nå» (nøkkelopplysninger) →
 *       totalen → knappen «Bestill med betalingsplikt» i NØYAKTIG den
 *       rekkefølgen, ingenting mellom total og knapp; avrundingOre=0 → ingen
 *       avrundingslinje; >0 → EGEN linje + total inkl. avrundingen.
 *       KvitteringsLinjer: avrunding 0 → ingen linje; >0 → egen linje.
 *  (rA) RUNTIME E3 — gater + logging, UTEN avrundings-opt-in: kurv med
 *       avviksklasse-vare i uvanlig mengde → gateKravFor utløser avvik- og
 *       terskel-krav fra DB-radene; vurderGater blokkerer; etter bekreftelse
 *       persisteres kurv.avvik_aksept/terskel_bekreftelse (faktisk kodevei
 *       lagreGateBekreftelser) FØR betaling; ordre_betalt_hendelse_b logger
 *       ordre.terskel_bekreftelse + ordrelinje.terskel_bekreftet/
 *       avvik_akseptert/angrerett_status (pg-fasit siteres); avrunding == 0
 *       i ordre OG betaling (ingen opt-in → ingen tilleggsbetaling);
 *       belop_brutto == uavhengig pg-fasit.
 *  (rB) RUNTIME E3 — §P5.3 kryss-kanal + opt-in: en annen kanal (agent N3)
 *       har alt persistert bekreftelsene på kurv-raden → mobil-kodeveien
 *       (lesKryssKanalBekreftelser) gir klar UTEN ny bekreftelse; ved
 *       betaling bevares det OPPRINNELIGE tidsstempelet (beslutning tas én
 *       gang); p_avrund_oppover=true (aktivt opt-in) → avrunding ==
 *       ceil-differansen > 0 i ordre OG betaling (pg-fasit).
 *  (r)  OPPRYDDING  testordrer/-kurver slettet via pg; kurven tilbakestilt
 *       til før-tilstand.
 *  (t)  RUNTIME  `tsc --noEmit` grønt i apps/mobil.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T10.js
 * Testbruker: kari@kunde.no, KORTREIST_TEST_PASSORD (env) eller lokal fixture.
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const CORE = path.join(ROT, "packages", "core");
const MOBIL = path.join(ROT, "apps", "mobil");
const TMP = path.join(ROT, "scripts", ".tmp-mob-t10");
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;
const BRUKER = "kari@kunde.no"; // forbruker — samme bruker i begge kanaler

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	resultater.push({ klasse, ok, navn });
	console.log(
		`[${klasse}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
	return ok;
}

function lesDbUrl() {
	if (process.env.LOKAL_DB_URL) return process.env.LOKAL_DB_URL;
	const envSti = path.join(ROT, ".env.local");
	if (fs.existsSync(envSti)) {
		const linje = fs
			.readFileSync(envSti, "utf8")
			.split("\n")
			.find((l) => l.startsWith("LOKAL_DB_URL="));
		if (linje) return linje.slice("LOKAL_DB_URL=".length).trim();
	}
	console.error(
		"[verify-MOB-T10] Mangler LOKAL_DB_URL (env eller .env.local). Avbryter.",
	);
	process.exit(1);
}

function les(relSti) {
	const sti = path.join(ROT, relSti);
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

// ------------------------------------------------------------------
// (s) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];
	const kilde = les("apps/mobil/app/checkout/index.tsx");
	if (!kilde) {
		return logg("s", false, "(s) statisk", "checkout/index.tsx mangler");
	}
	const kode = utenKommentarer(kilde);

	// Core-kodeveien — reglene bor i core, aldri app-replika (§P2).
	for (const krav of [
		"hentMinKurv",
		"berikMinKurv",
		'from "@kortreist/core/kurv"',
		"tilCheckoutLinjer",
		"utkastFraCheckoutLinjer",
		"terskelKravFor",
		'from "@kortreist/core/ordre"',
		"ANGRERETT_ETIKETT",
		'from "@kortreist/core/validering"',
		"vippsModus",
		"opprettBetaling",
		"klasseEtikett",
		"validerKjøpsgater",
	]) {
		if (!kilde.includes(krav)) feil.push(`mangler ${krav} (core-kodeveien)`);
	}
	// F1 (revisor 2026-06-11): mobil-kassen KALLER core-rot validerKjøpsgater og
	// re-implementerer ingen avvik/terskel-avvisning lokalt. Logging ≠
	// håndheving — vurderGater må DELEGERE blokkeringsbeslutningen til den
	// delte funksjonen og avlede ingen terskel selv.
	if (
		!/validerKjøpsgater\s*\}?\s*from\s+["']@kortreist\/core\/ordre["']/.test(
			kilde,
		) &&
		!/validerKjøpsgater,/.test(kilde)
	) {
		feil.push(
			"validerKjøpsgater importeres ikke fra @kortreist/core/ordre (F1)",
		);
	}
	const vurderStart = kode.indexOf("function vurderGater");
	const vurderKropp =
		vurderStart >= 0 ? kode.slice(vurderStart, vurderStart + 900) : "";
	if (!/validerKjøpsgater\(/.test(vurderKropp)) {
		feil.push(
			"vurderGater kaller ikke core-rot validerKjøpsgater (F1 — logging ≠ håndheving)",
		);
	}
	// vurderGater skal IKKE re-implementere terskel-set-differansen lokalt
	// (den eneste terskel-avledningen er core terskelKravFor via gateKravFor).
	if (/bekreftedeTerskelLinjer\.has\(/.test(vurderKropp)) {
		feil.push(
			"vurderGater avleder terskel-mangler lokalt i stedet for via validerKjøpsgater (F1)",
		);
	}
	// T39: opt-in init false; p_avrund_oppover fra valget — aldri hardkodet.
	if (!/const \[rundOpp, setRundOpp\] = useState\(false\)/.test(kode)) {
		feil.push("rundOpp er ikke init useState(false) (mfl. § 11 (4))");
	}
	if (/p_avrund_oppover:\s*true/.test(kode)) {
		feil.push("p_avrund_oppover hardkodet true (T39-avviket skulle vekk)");
	}
	if (!/p_avrund_oppover:\s*rundOpp/.test(kode)) {
		feil.push("p_avrund_oppover settes ikke fra rundOpp-valget");
	}
	// T36: betalingspliktig knapp + bestillingssteg uten scroll.
	if (!kode.includes('"Bestill med betalingsplikt"')) {
		feil.push("knappen er ikke merket «Bestill med betalingsplikt» (§ 16 (2))");
	}
	const bestillSteg = kode.slice(kode.indexOf('steg === "bestill"'));
	if (!/SkjermSkall scroll=\{false\}/.test(bestillSteg)) {
		feil.push(
			"bestillingssteget rendres ikke uten scroll (nøkkelopplysninger + knapp må være synlige uten scroll)",
		);
	}
	// Eneste vei til betaling: bestillMedBetalingsplikt etter vurderGater.
	const betalingsKall = [...kode.matchAll(/opprettBetaling\(/g)].length;
	if (betalingsKall !== 1) {
		feil.push(
			`opprettBetaling kalles ${betalingsKall} steder (skal være nøyaktig 1: bestillMedBetalingsplikt)`,
		);
	}
	const fnStart = kode.indexOf("async function bestillMedBetalingsplikt");
	const kallIdx = kode.indexOf("opprettBetaling(");
	const gateIdx = kode.indexOf("vurderGater", fnStart);
	if (
		fnStart === -1 ||
		kallIdx < fnStart ||
		gateIdx === -1 ||
		gateIdx > kallIdx
	) {
		feil.push(
			"opprettBetaling ligger ikke i bestillMedBetalingsplikt etter vurderGater-dommen",
		);
	}
	// §P5.3: kryss-kanal-status vises og kreves ikke på nytt.
	for (const krav of [
		"lesKryssKanalBekreftelser",
		"KryssKanalStatus",
		"kryssBekreftedeAvvik",
		"kryssBekreftedeTerskelLinjer",
	]) {
		if (!kilde.includes(krav)) feil.push(`mangler ${krav} (§P5.3)`);
	}
	// Logget server-side: persistering på kurv-raden FØR betaling.
	if (!/lagreGateBekreftelser\(/.test(kode)) {
		feil.push("bekreftelsene persisteres ikke på kurv-raden (0031/0033)");
	}
	// Scope-lås: T11 (handoff) er task-scopet mot checkout-koden selv.
	if (/kortreist:\/\//.test(kode)) {
		feil.push("handoff-lenke-transport (MOB-T11-scope)");
	}
	// MOB-T13-scope (app/ordre): eierskap verifiseres av verify-MOB-T13.
	// Global fil-tilstedeværelse er ugyldig på et delt/integrert tre (gir
	// falsk rødt så snart T13 har levert). T10s scope-creep fanges av at
	// checkout-koden selv ikke DEFINERER ordre-ruten (kun navigerer dit).
	if (/export\s+default[\s\S]*\/ordre\/\[/.test(kode)) {
		feil.push("checkout definerer ordre-rute (MOB-T13-scope)");
	}
	// 7 felt + inline-validering (TekstFelt med feilmelding).
	const feltAntall = [...kode.matchAll(/<TekstFelt/g)].length;
	if (feltAntall < 7 || feltAntall > 8) {
		feil.push(`${feltAntall} TekstFelt (skal være 7–8)`);
	}
	return logg(
		"s",
		feil.length === 0,
		"(s) statisk: core-kodevei, opt-in init false, betalingspliktig knapp, persistering, §P5.3, scope-lås, 7–8 felt",
		feil.join(" | ") || "alle statiske krav verifisert i kilden",
	);
}

// ------------------------------------------------------------------
// Transpilerings-rigg: NØYAKTIG skjermens kodevei (TS-kilden), aldri replika.
// react-native → react-native-web for markup; expo-router/lib-stubs.
// ------------------------------------------------------------------
const ts = require(path.join(ROT, "node_modules", "typescript"));

function transpiler(kildeSti, utSti) {
	const kilde = fs.readFileSync(kildeSti, "utf8");
	const ut = ts.transpileModule(kilde, {
		compilerOptions: {
			module: ts.ModuleKind.CommonJS,
			target: ts.ScriptTarget.ES2020,
			jsx: ts.JsxEmit.ReactJSX,
			esModuleInterop: true,
		},
		fileName: kildeSti,
	}).outputText;
	fs.mkdirSync(path.dirname(utSti), { recursive: true });
	fs.writeFileSync(utSti, ut);
}

function byggRigg() {
	fs.rmSync(TMP, { recursive: true, force: true });
	fs.mkdirSync(TMP, { recursive: true });
	// Core-modulene skjermen (og riggen) bruker.
	for (const navn of [
		"supabase",
		"auth",
		"domene",
		"lesemodell",
		"validering",
		"kurv",
		"ordre",
		"format",
		"theme",
		"motion",
		"vipps",
		"vipps/type",
		"vipps/simulertAdapter",
	]) {
		transpiler(
			path.join(CORE, `${navn}.ts`),
			path.join(TMP, "core", `${navn}.js`),
		);
	}
	// Mobil-skallet: skjermen + primitivene + theme/lib (samme struktur så
	// relative imports løser naturlig).
	transpiler(
		path.join(MOBIL, "app", "checkout", "index.tsx"),
		path.join(TMP, "app", "checkout", "index.js"),
	);
	for (const navn of ["Knapp", "Kort", "SkjermSkall", "TekstFelt"]) {
		transpiler(
			path.join(MOBIL, "components", "ui", `${navn}.tsx`),
			path.join(TMP, "components", "ui", `${navn}.js`),
		);
	}
	transpiler(path.join(MOBIL, "theme.ts"), path.join(TMP, "theme.js"));
	transpiler(
		path.join(MOBIL, "lib", "motion.ts"),
		path.join(TMP, "lib", "motion.js"),
	);
	transpiler(
		path.join(MOBIL, "lib", "vipps.ts"),
		path.join(TMP, "lib", "vipps.js"),
	);
	// MOB-T11: skjermen importerer settHandoffMaal fra lib/linking (ren
	// transport-modul) — transpileres som den er (url-polyfill stubbes).
	transpiler(
		path.join(MOBIL, "lib", "linking.ts"),
		path.join(TMP, "lib", "linking.js"),
	);
	// Stubs: transport-/skall-moduler uten relevans for gate-logikken.
	fs.writeFileSync(
		path.join(TMP, "stub-expo-router.js"),
		`module.exports = { router: { replace() {}, push() {}, back() {}, canGoBack: () => false } };`,
	);
	fs.mkdirSync(path.join(TMP, "lib"), { recursive: true });
	fs.writeFileSync(
		path.join(TMP, "lib", "supabase.js"),
		`module.exports = { supabase: null };`,
	);
	fs.writeFileSync(
		path.join(TMP, "lib", "auth.js"),
		`module.exports = { hentGjeldendeBruker: async () => null };`,
	);
	fs.writeFileSync(path.join(TMP, "stub-tom.js"), "module.exports = {};");
	// SafeAreaView → View: native-modulen er ikke Node-lastbar; skjermskallet
	// rendres ikke i denne riggen (kun de hook-frie gate-komponentene).
	fs.writeFileSync(
		path.join(TMP, "stub-safe-area.js"),
		`const RN = require("react-native");
module.exports = {
	SafeAreaView: RN.View,
	SafeAreaProvider: RN.View,
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
};`,
	);

	// Modul-hook: bare spesifikatorer → riktige instanser (én react 18.2.0).
	const reactSti = require.resolve("react", { paths: [MOBIL] });
	const jsxRuntimeSti = require.resolve("react/jsx-runtime", {
		paths: [MOBIL],
	});
	const reactDomServerSti = require.resolve("react-dom/server", {
		paths: [MOBIL],
	});
	const rnwSti = require.resolve("react-native-web", { paths: [ROT] });
	const safeAreaSti = path.join(TMP, "stub-safe-area.js");
	const KART = new Map([
		["react", reactSti],
		["react/jsx-runtime", jsxRuntimeSti],
		["react-dom/server", reactDomServerSti],
		["react-native", rnwSti],
		["react-native-safe-area-context", safeAreaSti],
		["expo-router", path.join(TMP, "stub-expo-router.js")],
		["react-native-url-polyfill/auto", path.join(TMP, "stub-tom.js")],
		[
			"@react-native-async-storage/async-storage",
			path.join(TMP, "stub-tom.js"),
		],
	]);
	const origResolve = Module._resolveFilename;
	Module._resolveFilename = function (request, parent, isMain, options) {
		if (KART.has(request)) return KART.get(request);
		if (request.startsWith("@kortreist/core/")) {
			return path.join(
				TMP,
				"core",
				`${request.slice("@kortreist/core/".length)}.js`,
			);
		}
		return origResolve.call(this, request, parent, isMain, options);
	};

	return {
		checkout: require(path.join(TMP, "app", "checkout", "index.js")),
		coreSupabase: require(path.join(TMP, "core", "supabase.js")),
		coreAuth: require(path.join(TMP, "core", "auth.js")),
		coreKurv: require(path.join(TMP, "core", "kurv.js")),
		coreOrdre: require(path.join(TMP, "core", "ordre.js")),
		coreFormat: require(path.join(TMP, "core", "format.js")),
		coreVipps: require(path.join(TMP, "core", "vipps.js")),
		React: require(reactSti),
		renderToStaticMarkup: require(reactDomServerSti).renderToStaticMarkup,
	};
}

/** In-memory lagring med AsyncStorage-form. */
function minneLagring() {
	const kart = new Map();
	return {
		getItem: async (k) => (kart.has(k) ? kart.get(k) : null),
		setItem: async (k, v) => {
			kart.set(k, v);
		},
		removeItem: async (k) => {
			kart.delete(k);
		},
	};
}

function hentSupabaseStatus() {
	const r = spawnSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		timeout: 120 * 1000,
	});
	if (r.status !== 0 || !r.stdout) return null;
	const start = r.stdout.indexOf("{");
	const slutt = r.stdout.lastIndexOf("}");
	if (start === -1 || slutt <= start) return null;
	try {
		return JSON.parse(r.stdout.slice(start, slutt + 1));
	} catch {
		return null;
	}
}

const utdrag = (s, sok, lengde = 220) => {
	const i = s.indexOf(sok);
	return i === -1 ? "(ikke funnet)" : s.slice(Math.max(0, i - 40), i + lengde);
};

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
(async () => {
	let alleOk = sjekkStatisk();
	const kjør = (ok) => {
		if (!ok) alleOk = false;
		return ok;
	};

	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (apiUrl !== LOKAL_API_URL || !anonNøkkel) {
		logg(
			"r",
			false,
			"(r0) lokal stack",
			`API_URL=${apiUrl || "(mangler)"} — kjør \`pnpm db:start\``,
		);
		process.exit(1);
	}

	const rigg = byggRigg();
	const { checkout, React, renderToStaticMarkup } = rigg;
	const lagEl = React.createElement;

	const { Client } = require("pg");
	const pg = new Client({ connectionString: lesDbUrl() });
	await pg.connect();

	// To kanaler, samme bruker (§P5): «agent» (N3-mekanikken) og «mobil».
	const agent = rigg.coreSupabase.lagSupabaseKlient({
		url: apiUrl,
		anonKey: anonNøkkel,
		lagring: minneLagring(),
	});
	const mobil = rigg.coreSupabase.lagSupabaseKlient({
		url: apiUrl,
		anonKey: anonNøkkel,
		lagring: minneLagring(),
	});
	rigg.coreSupabase.settAktivKlient(agent);
	const innAgent = await rigg.coreAuth.loggInn(BRUKER, TEST_PASSORD);
	rigg.coreSupabase.settAktivKlient(mobil);
	const innMobil = await rigg.coreAuth.loggInn(BRUKER, TEST_PASSORD);
	if (!innAgent.ok || !innMobil.ok) {
		logg("r", false, "(r0) innlogging i to kanaler", "feilet");
		process.exit(1);
	}

	// Test-parti (pg-fasit): avviksklasse (E, rescue_story) i kg — én linje
	// utløser BÅDE avvik-gaten (T38) og terskel-gaten (T37, kg-terskelen).
	const KG_TERSKEL = rigg.coreOrdre.UVANLIG_MENGDE_TERSKEL.kg;
	const MENGDE = KG_TERSKEL + 2.5; // over terskel, med øre-rest i brutto
	const partiRes = await pg.query(
		`select p.id, p.pris_grunnlag::float8 as pris, p.rescue_story, p.kvalitetsklasse,
		        pr.navn, pr.enhet, pr.kategori,
		        (p.mengde_tilgjengelig - p.mengde_reservert)::float8 as kjopbar
		   from parti p join produkt pr on pr.id = p.produkt_id
		  where p.status = 'pakket' and p.kvalitetsklasse in ('B','E','2_ukurant')
		    and p.rescue_story is not null and pr.enhet = 'kg'
		    and (p.mengde_tilgjengelig - p.mengde_reservert) >= $1
		  order by p.pris_grunnlag asc`,
		[MENGDE],
	);
	const parti = partiRes.rows.find(
		(p) => Math.round(p.pris * MENGDE * 100) % 100 !== 0,
	);
	if (!parti) {
		logg(
			"r",
			false,
			"(r0) test-parti",
			"ingen avviksklasse-kg-parti med øre-rest i seed",
		);
		process.exit(1);
	}
	console.log(
		`[r0] test-parti (pg): ${parti.navn} (${parti.kvalitetsklasse}, ${parti.pris} kr/kg, ` +
			`kjøpbar ${parti.kjopbar} kg, rescue_story «${parti.rescue_story}») — mengde ${MENGDE} kg (kg-terskel ${KG_TERSKEL})`,
	);

	// Snapshot + normalisering av kurven (tilbakestilles i opprydding).
	const kurvFør = await rigg.coreKurv.hentMinKurv(agent);
	const linjerFør = kurvFør ? kurvFør.linjer : [];
	for (const l of linjerFør) {
		await agent.rpc("fjern_fra_kurv", {
			p_kurv_id: kurvFør.kurvId,
			p_parti_id: l.parti_id,
		});
	}

	const ordreIder = [];
	const kurvIder = [];
	try {
		// ============================================================
		// Flyt A — gater håndheves + logges; INGEN avrundings-opt-in
		// ============================================================
		const leggA = await agent.rpc("legg_i_kurv", {
			p_parti_id: parti.id,
			p_mengde: MENGDE,
		});
		if (leggA.error) throw new Error(`legg_i_kurv: ${leggA.error.message}`);
		const kurvIdA = leggA.data.kurv_id;
		kurvIder.push(kurvIdA);

		// Mobil-kodeveien: core-lesing → core-linjer → core-utkast → gate-krav.
		const minKurvA = await rigg.coreKurv.hentMinKurv(mobil);
		const visningA = await rigg.coreKurv.berikMinKurv(mobil, minKurvA);
		const linjerA = rigg.coreOrdre.tilCheckoutLinjer(visningA);
		const utkastA = rigg.coreOrdre.utkastFraCheckoutLinjer(linjerA, "levering");
		const kravA = checkout.gateKravFor(linjerA, utkastA.sum_varer_inkl_mva);

		const avvikKrav = kravA.avvik.find((a) => a.parti_id === parti.id);
		const terskelKravLinje = kravA.terskel.linjer.find(
			(t) => t.parti_id === parti.id,
		);
		kjør(
			logg(
				"g",
				Boolean(
					avvikKrav &&
						avvikKrav.tekst === parti.rescue_story &&
						terskelKravLinje &&
						terskelKravLinje.mengde === MENGDE &&
						terskelKravLinje.enhet === "kg",
				),
				"(g1) core-kravene avledes av DB-radene: avvik (T38) + terskel (T37) på samme linje",
				`avvik-tekst=«${avvikKrav ? avvikKrav.tekst : "(mangler)"}» == parti.rescue_story; ` +
					`terskel: «${terskelKravLinje ? terskelKravLinje.tekst : "(mangler)"}» (mengde ${MENGDE} kg ≥ terskel ${KG_TERSKEL} kg)`,
			),
		);

		const tomtSett = new Set();
		const altBekreftet = {
			aksepterteAvvik: new Set([parti.id]),
			bekreftedeTerskelLinjer: new Set([parti.id]),
			terskelTotalBekreftet: true,
			betalingspliktBekreftet: true,
		};
		const utenBetalingsplikt = checkout.vurderGater(
			linjerA,
			utkastA.sum_varer_inkl_mva,
			{
				...altBekreftet,
				betalingspliktBekreftet: false,
			},
		);
		const utenAvvik = checkout.vurderGater(
			linjerA,
			utkastA.sum_varer_inkl_mva,
			{
				...altBekreftet,
				aksepterteAvvik: tomtSett,
			},
		);
		const utenTerskel = checkout.vurderGater(
			linjerA,
			utkastA.sum_varer_inkl_mva,
			{
				...altBekreftet,
				bekreftedeTerskelLinjer: tomtSett,
			},
		);
		const altOk = checkout.vurderGater(
			linjerA,
			utkastA.sum_varer_inkl_mva,
			altBekreftet,
		);
		kjør(
			logg(
				"g",
				!utenBetalingsplikt.klar &&
					utenBetalingsplikt.mangler.includes("betalingsplikt"),
				"(g2) kjøp uten betalingsplikt-bekreftelse blokkeres (§ 16 (2))",
				`mangler=${JSON.stringify(utenBetalingsplikt.mangler)}`,
			),
		);
		kjør(
			logg(
				"g",
				!utenAvvik.klar && utenAvvik.mangler.includes(`avvik:${parti.id}`),
				"(g3) klasse-2/avvik krever uttrykkelig aksept per vare (fkjl. § 15 (2))",
				`mangler=${JSON.stringify(utenAvvik.mangler)}`,
			),
		);
		kjør(
			logg(
				"g",
				!utenTerskel.klar &&
					utenTerskel.mangler.includes(`terskel:${parti.id}`),
				"(g4) uvanlig mengde uten terskel-bekreftelse blokkeres (ehl. § 11 d)",
				`mangler=${JSON.stringify(utenTerskel.mangler)}`,
			),
		);
		kjør(
			logg(
				"g",
				altOk.klar,
				"(g5) alle gater bekreftet → kjøpet er klart",
				`mangler=${JSON.stringify(altOk.mangler)}`,
			),
		);

		// (i) Markup fra TS-kilden — react-native-web-rendret DOM er fasiten.
		const rundFalse = renderToStaticMarkup(
			lagEl(checkout.RundOppValg, { valgt: false }),
		);
		const rundTrue = renderToStaticMarkup(
			lagEl(checkout.RundOppValg, { valgt: true }),
		);
		kjør(
			logg(
				"i",
				rundFalse.includes('aria-checked="false"') &&
					!rundFalse.includes('aria-checked="true"') &&
					!rundFalse.includes("✓") &&
					rundFalse.includes("aldri forhåndsvalgt") &&
					rundTrue.includes('aria-checked="true"') &&
					rundTrue.includes("✓"),
				"(i1) RundOppValg: init-markup UTEN avkryssing (aldri forhåndsvalgt); valgt → avkrysset",
				`init: ${utdrag(rundFalse, "aria-checked")}`,
			),
		);
		const gateUbekreftet = renderToStaticMarkup(
			lagEl(checkout.GateAvkryssing, {
				tekst: terskelKravLinje.tekst,
				bekreftet: false,
			}),
		);
		kjør(
			logg(
				"i",
				gateUbekreftet.includes('aria-checked="false"') &&
					!gateUbekreftet.includes("✓") &&
					gateUbekreftet.includes(terskelKravLinje.tekst.slice(0, 30)),
				"(i2) GateAvkryssing: aldri forhåndsavkrysset, core-teksten vises",
				utdrag(gateUbekreftet, "Du bestiller"),
			),
		);

		const avvikPerParti = new Map([[parti.id, avvikKrav.tekst]]);
		const seksjon0 = renderToStaticMarkup(
			lagEl(checkout.BestillingsSeksjon, {
				utkast: utkastA,
				leveringssted: "Testveien 1, 0001 Oslo",
				avvikPerParti,
				avrundingOre: 0,
				betaler: false,
				betalFeil: null,
			}),
		);
		const totalOreA = Math.round(utkastA.total_inkl_mva * 100);
		const avrundingOreSyntetisk = 50;
		const seksjon50 = renderToStaticMarkup(
			lagEl(checkout.BestillingsSeksjon, {
				utkast: utkastA,
				leveringssted: "Testveien 1, 0001 Oslo",
				avvikPerParti,
				avrundingOre: avrundingOreSyntetisk,
				betaler: false,
				betalFeil: null,
			}),
		);
		const iTittel = seksjon0.indexOf("Det du bestiller nå");
		const iTotal = seksjon0.indexOf("Totalt å betale inkl. mva");
		const iKnapp = seksjon0.indexOf("Bestill med betalingsplikt");
		const mellom = seksjon0.slice(iTotal, iKnapp);
		const totalMed50 = rigg.coreFormat.kroner(
			(totalOreA + avrundingOreSyntetisk) / 100,
		);
		kjør(
			logg(
				"i",
				iTittel !== -1 &&
					iTotal > iTittel &&
					iKnapp > iTotal &&
					!/Frivillig avrunding/.test(seksjon0) &&
					seksjon0.includes(rigg.coreFormat.kroner(utkastA.total_inkl_mva)) &&
					seksjon0.includes(parti.navn) &&
					seksjon0.includes("Ingen angrerett — ferskvare") ===
						(linjerA[0].angrerett === "unntatt_ferskvare") &&
					!/Frivillig avrunding/.test(mellom.replace(/Bestill med/, "")) &&
					seksjon50.includes(
						"Frivillig avrunding — uavkortet til stiftelsen",
					) &&
					seksjon50.includes(totalMed50),
				"(i3) BestillingsSeksjon (§ 16): nøkkelopplysninger → total → betalingspliktig knapp i rekkefølge; avrundingslinje KUN ved opt-in og totalen inkluderer den",
				`rekkefølge-indekser tittel=${iTittel} < total=${iTotal} < knapp=${iKnapp}; ` +
					`uten opt-in: total=${rigg.coreFormat.kroner(utkastA.total_inkl_mva)}, ingen avrundingslinje; ` +
					`med 50 øre: «${utdrag(seksjon50, "Frivillig avrunding", 160)
						.replace(/<[^>]+>/g, " ")
						.replace(/\s+/g, " ")
						.trim()}», total=${totalMed50}`,
			),
		);
		// Angrerett-status synlig (T35) i nøkkelopplysningene.
		const ventetEtikett = {
			unntatt_ferskvare: "Ingen angrerett — ferskvare",
			angrerett_14_dager: "14 dagers angrerett",
		}[linjerA[0].angrerett];
		kjør(
			logg(
				"i",
				Boolean(ventetEtikett) && seksjon0.includes(ventetEtikett),
				"(i4) angrerett-status vist per linje (T35, angrl. § 8 (1) k)",
				`core-avledet status «${linjerA[0].angrerett}» → etikett «${ventetEtikett}» (kategori ${parti.kategori})`,
			),
		);

		// ---------- bekreft, persistér (faktisk kodevei), betal UTEN opt-in ----------
		const tomKryss = checkout.lesKryssKanalBekreftelser(null, null);
		const naaA = new Date().toISOString();
		const lagreFeilA = await checkout.lagreGateBekreftelser(
			mobil,
			kurvIdA,
			checkout.byggAvvikAksept(kravA.avvik, tomKryss, naaA),
			checkout.byggTerskelBekreftelse(kravA.terskel, tomKryss, naaA),
		);
		const kurvRadA = await pg.query(
			"select avvik_aksept, terskel_bekreftelse from kurv where id = $1",
			[kurvIdA],
		);
		const persistertA = kurvRadA.rows[0];
		kjør(
			logg(
				"rA",
				lagreFeilA === null &&
					persistertA.avvik_aksept &&
					persistertA.avvik_aksept[parti.id] &&
					persistertA.avvik_aksept[parti.id].avvik === parti.rescue_story &&
					persistertA.terskel_bekreftelse &&
					persistertA.terskel_bekreftelse.linjer[parti.id] &&
					persistertA.terskel_bekreftelse.linjer[parti.id].mengde === MENGDE,
				"(rA1) bekreftelsene persisteres på kurv-raden FØR betaling (0031/0033 — logget server-side)",
				`kurv.avvik_aksept[${parti.id.slice(0, 8)}…]=${JSON.stringify(persistertA.avvik_aksept?.[parti.id])}; ` +
					`kurv.terskel_bekreftelse.linjer[…]=${JSON.stringify(persistertA.terskel_bekreftelse?.linjer?.[parti.id])}`,
			),
		);

		const betalbartA = totalOreA / 100; // ingen opt-in → ingen tillegg
		const vippsA = await rigg.coreVipps.opprettBetaling(kurvIdA, betalbartA);
		kjør(
			logg(
				"rA",
				vippsA.status === "fullført" && vippsA.test === true,
				"(rA2) betaling bak simulert core-adapter (WEB-T12)",
				`status=${vippsA.status}, test=${vippsA.test}, ref=${vippsA.orderId}`,
			),
		);
		const rpcA = await mobil.rpc("ordre_betalt_hendelse_b", {
			p_kurv_id: kurvIdA,
			p_vipps_ref: vippsA.orderId,
			p_leveringsgebyr: utkastA.leveringsgebyr_inkl_mva,
			p_avrund_oppover: false,
			p_provisjonsats: 0.1,
		});
		if (rpcA.error) throw new Error(`RPC A: ${rpcA.error.message}`);
		ordreIder.push(rpcA.data.ordre_id);

		// pg-fasit: logget på ordre/ordrelinje + ingen avrunding uten opt-in.
		const ordreA = (
			await pg.query(
				"select belop_brutto::float8 b, avrunding_til_stiftelse::float8 a, terskel_bekreftelse from ordre where id = $1",
				[rpcA.data.ordre_id],
			)
		).rows[0];
		const linjeA = (
			await pg.query(
				"select angrerett_status, avvik_akseptert, terskel_bekreftet from ordrelinje where ordre_id = $1 and linjetype = 'vare'",
				[rpcA.data.ordre_id],
			)
		).rows[0];
		const betalingA = (
			await pg.query(
				"select belop::float8 b, avrunding_til_stiftelse::float8 a from betaling where ordre_id = $1",
				[rpcA.data.ordre_id],
			)
		).rows[0];
		// Uavhengig fasit fra parti-raden (0007-formelen): pris × mengde + gebyr.
		const fasitBruttoA =
			Math.round(
				(parti.pris * MENGDE + utkastA.leveringsgebyr_inkl_mva) * 100,
			) / 100;
		kjør(
			logg(
				"rA",
				ordreA.terskel_bekreftelse &&
					ordreA.terskel_bekreftelse.linjer[parti.id] &&
					ordreA.terskel_bekreftelse.linjer[parti.id].mengde === MENGDE &&
					linjeA.terskel_bekreftet &&
					linjeA.terskel_bekreftet.mengde === MENGDE &&
					linjeA.avvik_akseptert &&
					linjeA.avvik_akseptert.avvik === parti.rescue_story &&
					typeof linjeA.angrerett_status === "string",
				"(rA3) RPC-en logger bekreftelsene på ordre + ordrelinje («som del av avtalen», vilkår § 6) og angrerett-status",
				`ordre.terskel_bekreftelse.linjer[…]=${JSON.stringify(ordreA.terskel_bekreftelse?.linjer?.[parti.id])}; ` +
					`ordrelinje.avvik_akseptert=${JSON.stringify(linjeA.avvik_akseptert)}; ordrelinje.angrerett_status=${linjeA.angrerett_status}`,
			),
		);
		kjør(
			logg(
				"rA",
				ordreA.a === 0 &&
					betalingA.a === 0 &&
					ordreA.b === fasitBruttoA &&
					betalingA.b === fasitBruttoA,
				"(rA4) uten opt-in: avrunding == 0 i ordre OG betaling; brutto == uavhengig pg-fasit",
				`ordre.belop_brutto=${ordreA.b} == fasit ${fasitBruttoA} (${parti.pris} × ${MENGDE} + gebyr ${utkastA.leveringsgebyr_inkl_mva}); ` +
					`avrunding ordre=${ordreA.a}, betaling=${betalingA.a}`,
			),
		);
		// Kvittering (RPC-svaret er fasiten): ingen avrundingslinje uten opt-in.
		const kvitteringA = {
			ordre_id: rpcA.data.ordre_id,
			betaling_id: rpcA.data.betaling_id,
			belop_brutto: Number(rpcA.data.belop_brutto),
			avrunding_til_stiftelse: Number(rpcA.data.avrunding_til_stiftelse),
			vipps_ref: rpcA.data.vipps_ref,
			bilag_ider: [],
		};
		const kvittA = renderToStaticMarkup(
			lagEl(checkout.KvitteringsLinjer, { kvittering: kvitteringA }),
		);
		kjør(
			logg(
				"rA",
				!/Frivillig avrunding/.test(kvittA) &&
					kvittA.includes(
						rigg.coreFormat.kronerDesimal(kvitteringA.belop_brutto),
					),
				"(rA5) kvittering uten opt-in: INGEN avrundingslinje, beløp fra RPC-svaret",
				`belop_brutto=${kvitteringA.belop_brutto}, avrunding=${kvitteringA.avrunding_til_stiftelse}`,
			),
		);

		// ============================================================
		// Flyt B — §P5.3 kryss-kanal (agent N3 bekreftet alt) + aktivt opt-in
		// ============================================================
		const leggB = await agent.rpc("legg_i_kurv", {
			p_parti_id: parti.id,
			p_mengde: MENGDE,
		});
		if (leggB.error) throw new Error(`legg_i_kurv B: ${leggB.error.message}`);
		const kurvIdB = leggB.data.kurv_id;
		kurvIder.push(kurvIdB);

		// Mobil-kodeveien på nytt (kurv B er en NY rad i basen).
		const minKurvB = await rigg.coreKurv.hentMinKurv(mobil);
		const visningB = await rigg.coreKurv.berikMinKurv(mobil, minKurvB);
		const linjerB = rigg.coreOrdre.tilCheckoutLinjer(visningB);
		const utkastB = rigg.coreOrdre.utkastFraCheckoutLinjer(linjerB, "levering");
		const kravB = checkout.gateKravFor(linjerB, utkastB.sum_varer_inkl_mva);

		// «Agenten» (N3) bekrefter gatene i SIN kanal: persisterer på kurv-raden
		// med tidsstempel T0 — samme base-rad mobilen leser (§P5.3).
		const T0 = new Date(Date.now() - 60_000).toISOString();
		const agentLagreFeil = await checkout.lagreGateBekreftelser(
			agent,
			kurvIdB,
			checkout.byggAvvikAksept(kravB.avvik, tomKryss, T0),
			checkout.byggTerskelBekreftelse(kravB.terskel, tomKryss, T0),
		);
		if (agentLagreFeil) throw new Error(agentLagreFeil);

		// Mobil leser kurv-radens gate-kolonner (skjermens lastKurv-kodevei).
		const gateRadB = await mobil
			.from("kurv")
			.select("avvik_aksept, terskel_bekreftelse")
			.eq("id", kurvIdB)
			.single();
		const kryssB = checkout.lesKryssKanalBekreftelser(
			gateRadB.data.avvik_aksept,
			gateRadB.data.terskel_bekreftelse,
		);
		const kryssAvvikB = checkout.kryssBekreftedeAvvik(kravB.avvik, kryssB);
		const kryssTerskelB = checkout.kryssBekreftedeTerskelLinjer(
			kravB.terskel,
			kryssB,
		);
		const kryssTotalB = checkout.erKryssBekreftetTotal(kravB.terskel, kryssB);
		// INGEN ferske avkryssinger — kun kryss-kanal-status + knappen.
		const vurderingB = checkout.vurderGater(
			linjerB,
			utkastB.sum_varer_inkl_mva,
			{
				aksepterteAvvik: kryssAvvikB,
				bekreftedeTerskelLinjer: kryssTerskelB,
				terskelTotalBekreftet: kryssTotalB || kravB.terskel.total === null,
				betalingspliktBekreftet: true,
			},
		);
		kjør(
			logg(
				"rB",
				vurderingB.klar &&
					kryssAvvikB.has(parti.id) &&
					kryssTerskelB.has(parti.id),
				"(rB1) §P5.3: gate bekreftet i annen kanal kreves IKKE på nytt — mobil leser status fra basen",
				`agent persisterte T0=${T0}; mobil-kodeveien: kryss-avvik=${[...kryssAvvikB].length}, ` +
					`kryss-terskel=${[...kryssTerskelB].length}, vurderGater UTEN ferske avkryssinger → klar=${vurderingB.klar}`,
			),
		);
		// Kryss-kanal-status i UI: rendres med basens tidsstempel.
		const statusMarkup = renderToStaticMarkup(
			lagEl(checkout.KryssKanalStatus, {
				tekst: kravB.terskel.linjer[0].tekst,
				bekreftetTid: T0,
			}),
		);
		kjør(
			logg(
				"rB",
				statusMarkup.includes("Bekreftet i en annen kanal") &&
					statusMarkup.includes("kreves ikke på nytt"),
				"(rB2) status «bekreftet i annen kanal» vises i stedet for ny avkryssing",
				utdrag(statusMarkup, "Bekreftet i en annen kanal", 120)
					.replace(/<[^>]+>/g, " ")
					.replace(/\s+/g, " ")
					.trim(),
			),
		);

		// Betal MED aktivt opt-in. Persisteringen bevarer T0 (beslutning én gang).
		const naaB = new Date().toISOString();
		const lagreFeilB = await checkout.lagreGateBekreftelser(
			mobil,
			kurvIdB,
			checkout.byggAvvikAksept(kravB.avvik, kryssB, naaB),
			checkout.byggTerskelBekreftelse(kravB.terskel, kryssB, naaB),
		);
		if (lagreFeilB) throw new Error(lagreFeilB);
		const totalOreB = Math.round(utkastB.total_inkl_mva * 100);
		const avrundingOreB = (100 - (totalOreB % 100)) % 100;
		const vippsB = await rigg.coreVipps.opprettBetaling(
			kurvIdB,
			(totalOreB + avrundingOreB) / 100,
		);
		if (vippsB.status !== "fullført") throw new Error("Vipps B feilet");
		const rpcB = await mobil.rpc("ordre_betalt_hendelse_b", {
			p_kurv_id: kurvIdB,
			p_vipps_ref: vippsB.orderId,
			p_leveringsgebyr: utkastB.leveringsgebyr_inkl_mva,
			p_avrund_oppover: true, // == rundOpp etter AKTIVT opt-in i skjermen
			p_provisjonsats: 0.1,
		});
		if (rpcB.error) throw new Error(`RPC B: ${rpcB.error.message}`);
		ordreIder.push(rpcB.data.ordre_id);

		const ordreB = (
			await pg.query(
				"select belop_brutto::float8 b, avrunding_til_stiftelse::float8 a, terskel_bekreftelse from ordre where id = $1",
				[rpcB.data.ordre_id],
			)
		).rows[0];
		const betalingB = (
			await pg.query(
				"select belop::float8 b, avrunding_til_stiftelse::float8 a from betaling where ordre_id = $1",
				[rpcB.data.ordre_id],
			)
		).rows[0];
		// Uavhengig ceil-fasit fra parti-raden (0007/0034-formelen).
		const råBruttoB =
			Math.round(
				(parti.pris * MENGDE + utkastB.leveringsgebyr_inkl_mva) * 100,
			) / 100;
		const fasitAvrundB =
			Math.round((Math.ceil(råBruttoB) - råBruttoB) * 100) / 100;
		kjør(
			logg(
				"rB",
				fasitAvrundB > 0 &&
					ordreB.a === fasitAvrundB &&
					betalingB.a === fasitAvrundB &&
					ordreB.b === Math.ceil(råBruttoB) &&
					betalingB.b === Math.ceil(råBruttoB),
				"(rB3) aktivt opt-in: avrunding == ceil-differansen (pg-fasit) i ordre OG betaling",
				`rå brutto=${råBruttoB} → ceil=${Math.ceil(råBruttoB)}, fasit-avrunding=${fasitAvrundB}; ` +
					`ordre.avrunding=${ordreB.a}, betaling.avrunding=${betalingB.a}`,
			),
		);
		kjør(
			logg(
				"rB",
				ordreB.terskel_bekreftelse &&
					ordreB.terskel_bekreftelse.linjer[parti.id] &&
					ordreB.terskel_bekreftelse.linjer[parti.id].bekreftet_tid === T0,
				"(rB4) kryss-kanal-tidsstempelet bevares gjennom betalingen (beslutning tas én gang)",
				`ordre.terskel_bekreftelse.linjer[…].bekreftet_tid=${ordreB.terskel_bekreftelse?.linjer?.[parti.id]?.bekreftet_tid} == T0=${T0}`,
			),
		);
		// Kvittering med opt-in: EGEN avrundingslinje med RPC-beløpet.
		const kvitteringB = {
			ordre_id: rpcB.data.ordre_id,
			betaling_id: rpcB.data.betaling_id,
			belop_brutto: Number(rpcB.data.belop_brutto),
			avrunding_til_stiftelse: Number(rpcB.data.avrunding_til_stiftelse),
			vipps_ref: rpcB.data.vipps_ref,
			bilag_ider: [],
		};
		const kvittB = renderToStaticMarkup(
			lagEl(checkout.KvitteringsLinjer, { kvittering: kvitteringB }),
		);
		kjør(
			logg(
				"rB",
				kvitteringB.avrunding_til_stiftelse === fasitAvrundB &&
					kvittB.includes("Frivillig avrunding — uavkortet til stiftelsen") &&
					kvittB.includes(
						rigg.coreFormat.kronerDesimal(kvitteringB.avrunding_til_stiftelse),
					),
				"(rB5) kvittering med opt-in: EGEN avrundingslinje med eksakt beløp (T39)",
				`avrunding_til_stiftelse=${kvitteringB.avrunding_til_stiftelse} — «${utdrag(
					kvittB,
					"Frivillig avrunding",
					150,
				)
					.replace(/<[^>]+>/g, " ")
					.replace(/\s+/g, " ")
					.trim()}»`,
			),
		);
	} finally {
		// (r) Opprydding: testordrer + bestilte testkurver vekk, kurv tilbake.
		try {
			if (ordreIder.length > 0) {
				await pg.query("delete from betaling where ordre_id = any($1)", [
					ordreIder,
				]);
				await pg.query("delete from salgsbilag where ordre_id = any($1)", [
					ordreIder,
				]);
				await pg.query("delete from ordrelinje where ordre_id = any($1)", [
					ordreIder,
				]);
				await pg.query("delete from ordre where id = any($1)", [ordreIder]);
			}
			if (kurvIder.length > 0) {
				await pg.query("delete from reservasjon where kurv_id = any($1)", [
					kurvIder,
				]);
				await pg.query("delete from kurv where id = any($1)", [kurvIder]);
			}
			for (const l of linjerFør) {
				await agent.rpc("legg_i_kurv", {
					p_parti_id: l.parti_id,
					p_mengde: l.mengde,
				});
			}
			const igjen = await pg.query(
				"select count(*)::int n from ordre where id = any($1)",
				[
					ordreIder.length > 0
						? ordreIder
						: ["00000000-0000-4000-8000-000000000000"],
				],
			);
			const kurvEtter = await rigg.coreKurv.hentMinKurv(agent);
			const linjerEtter = kurvEtter ? kurvEtter.linjer : [];
			const tilbakestilt =
				igjen.rows[0].n === 0 &&
				JSON.stringify(
					[...linjerEtter].sort((a, b) => a.parti_id.localeCompare(b.parti_id)),
				) ===
					JSON.stringify(
						[...linjerFør].sort((a, b) => a.parti_id.localeCompare(b.parti_id)),
					);
			kjør(
				logg(
					"r",
					tilbakestilt,
					"(r) opprydding: testordrer/-kurver slettet, kurven tilbakestilt",
					`ordre-rader igjen=${igjen.rows[0].n}; kurvlinjer før=${linjerFør.length} etter=${linjerEtter.length}`,
				),
			);
		} catch (e) {
			kjør(logg("r", false, "(r) opprydding", e.message));
		}
		await agent.auth.signOut();
		await mobil.auth.signOut();
		await pg.end();
	}

	// (t) tsc --noEmit i apps/mobil.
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

	fs.rmSync(TMP, { recursive: true, force: true });
	console.log("");
	console.log(
		`verify-MOB-T10: ${alleOk ? "ALLE KRAV GRØNNE" : "FEIL"} — ` +
			resultater.map((r) => `${r.klasse}:${r.ok ? "PASS" : "FAIL"}`).join(" "),
	);
	process.exit(alleOk ? 0 : 1);
})().catch((e) => {
	console.error("verify-MOB-T10: uventet feil:", e);
	process.exit(1);
});
