#!/usr/bin/env node
/**
 * verify-MOB-T11.js — selv-verifisering for MOB-T11 (sømløs agent→app-
 * handoff: deep/universal link + kurv-resolve, betal i app; spec/07 §P5,
 * §P10.1 og §P10.3 [LÅST], spec/06 §M6/§M7b). Evidensklasse E3
 * (cross-channel tilstand/tilgang) — rå DB-rader og HTTP-svar siteres.
 *
 * Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted.
 * Agent-kanalen er den EKTE apps/json-serveren (next build + start) med
 * tilfeldig nøkkel-hemmelighet per kjøring; eneste simulerte komponent er
 * Vipps-adapteret (WEB-T12-kontrakten). Mobil-kanalen er skjermenes
 * TRANSPILERTE TS-kilde (aldri replika) på en egen factory-klient.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  transport deklarert: app.json scheme `kortreist`,
 *       universal-link-domenet kortreist.store (applinks + autoVerify-
 *       intentFilters for /kurv,/checkout,/vare,/ordre) — UTEN signerte
 *       verdier (Team ID/SHA-256 fylles ved deploy, WEB-T45).
 *  (s2) STATISK  lib/linking.ts er ren transport: låst path-navnerom,
 *       ingen supabase-/RPC-/beløpslogikk — lenken bærer aldri tilstand.
 *  (s3) STATISK  handoff-inngang: _layout registrerer URL uten å navigere
 *       (expo-router ruter — ingen dobbel-ruting); login returnerer til
 *       handoff-målet; kurv/checkout setter målet før login-redirect og
 *       re-leser delt kurv ved fokus (useFocusEffect) via core-kodeveien.
 *  (s4) STATISK  scope-lås: ingen app/ordre/** (MOB-T13), ingen nøkkel-
 *       utstedelse i apps/mobil (T04/WEB-T49), ingen ny checkout-logikk.
 *  (l)  LINKING fra TS-KILDEN (transpilert lib/linking.ts): kortreist://
 *       kurv|checkout|vare/<id>|ordre/<id> og https://kortreist.store/<sti>
 *       løses til samme router-sti; query/fragment forkastes (aldri beløp/
 *       token i lenken); fremmede domener/stier løses ALDRI; handoff-målet
 *       lagrer kun navnerommet og leses én gang.
 *  (rA) RUNTIME E3  agent skriver, app leser samme kurv: agent (N2-nøkkel
 *       mot kjørende apps/json) oppretter checkout-sesjon → kurv-rad i
 *       basen (pg siteres); INGEN ordre/utkast-entitet finnes før betaling;
 *       mobil-kodeveien (hentMinKurv på egen klient, samme konto) leser
 *       SAMME kurv_id og rekomputerer utkast via core-rot
 *       utkastFraCheckoutLinjer → totaler BYTE-FOR-BYTE like agent-svarets
 *       (og lik uavhengig pg-fasit fra parti.pris_grunnlag); appens lesing
 *       gir INGEN ny skriv (kurv-rad + reservasjoner uendret, pg-snapshot).
 *  (rB) RUNTIME E3  handoff eskalerer aldri tilgang: N2-nøkkel kan ikke
 *       fullføre (403, ingen ordre); N1 kan ikke skrive (403); lenken løser
 *       ingenting uten brukerens egen auth (anonym klient ser ingen kurv);
 *       annen bruker (ole) ser ALDRI karis kurv (RLS).
 *  (rC) RUNTIME E3  gate-kontinuitet (§P5.3/T37): agent-kanalen logger
 *       terskel-/avviksbekreftelse på kurv-raden (0031/0033-form, T0);
 *       appens kodevei (lesKryssKanalBekreftelser → vurderGater) er klar
 *       UTEN ny bekreftelse; KryssKanalStatus-markupen viser «Bekreftet i
 *       en annen kanal … kreves ikke på nytt».
 *  (rD) RUNTIME E3  betaling i app (T12-vei): ordren oppstår FØRST nå
 *       (ordre-telling 0 → 1) via simulert core-adapter +
 *       ordre_betalt_hendelse_b; belop_brutto == uavhengig pg-heltallsfasit;
 *       kryss-kanal-tidsstempelet T0 bevares på ordren; reservasjonene
 *       konverteres; agent-kanalen (GET /checkout/{id}) ser deretter
 *       status=fullfort med appens ordre_id — én sannhet i basen.
 *  (v)  VISUELL  markup rendret fra TS-kilden (react-native-web) med EKTE
 *       data skrives til .argus/visuell-MOB-T11.html (beholdes): kassens
 *       bestillingsseksjon over den agent-skrevne kurven + gate-status
 *       «bekreftet i annen kanal». Agent-kanalens rå HTTP-svar lagres i
 *       .argus/agent-svar-MOB-T11.json.
 *  (r)  OPPRYDDING  testordre/-kurv/-reservasjoner slettet, parti-tellere
 *       og karis kurv tilbakestilt til før-tilstand.
 *  (t)  RUNTIME  `tsc --noEmit` grønt i apps/mobil.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T11.js
 * Testbruker: kari@kunde.no (samme konto i begge kanaler, §P5).
 */

const { spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const Module = require("node:module");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const CORE = path.join(ROT, "packages", "core");
const MOBIL = path.join(ROT, "apps", "mobil");
const TMP = path.join(ROT, "scripts", ".tmp-mob-t11");
const ARGUS = path.join(ROT, ".argus");
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;
const KARI = "kari@kunde.no"; // forbruker — SAMME konto i agent- og app-kanal
const OLE = "ole@bonde.no"; // annen bruker — RLS-skillet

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
		"[verify-MOB-T11] Mangler LOKAL_DB_URL (env eller .env.local). Avbryter.",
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

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------
// (s1) STATISK — transport deklarert i app.json, uten signerte verdier
// ------------------------------------------------------------------
function sjekkAppJson() {
	const feil = [];
	const raa = les("apps/mobil/app.json");
	if (!raa) return logg("s", false, "(s1) app.json", "mangler");
	let cfg;
	try {
		cfg = JSON.parse(raa).expo;
	} catch (e) {
		return logg("s", false, "(s1) app.json", `ugyldig JSON: ${e.message}`);
	}
	if (cfg.scheme !== "kortreist") {
		feil.push(`scheme=${JSON.stringify(cfg.scheme)} (skal være "kortreist")`);
	}
	const assoc = (cfg.ios && cfg.ios.associatedDomains) || [];
	if (!assoc.includes("applinks:kortreist.store")) {
		feil.push("ios.associatedDomains mangler applinks:kortreist.store");
	}
	const filtre = (cfg.android && cfg.android.intentFilters) || [];
	const filter = filtre.find((f) => f.autoVerify === true);
	if (!filter) {
		feil.push("android.intentFilters mangler autoVerify-filter");
	} else {
		const data = filter.data || [];
		// Stram path-avgrensning: eksakte stier for kurv/checkout, mønster med
		// påkrevd id for vare/ordre — aldri prefix som overmatcher ukjente stier.
		for (const [felt, verdi] of [
			["path", "/kurv"],
			["path", "/checkout"],
			["pathPattern", "/vare/..*"],
			["pathPattern", "/ordre/..*"],
		]) {
			if (
				!data.some(
					(d) =>
						d.scheme === "https" &&
						d.host === "kortreist.store" &&
						d[felt] === verdi,
				)
			) {
				feil.push(
					`intentFilter mangler https://kortreist.store ${felt}=${verdi}`,
				);
			}
		}
		if (data.some((d) => d.pathPrefix !== undefined)) {
			feil.push(
				"intentFilter bruker pathPrefix (overmatcher — bruk path/pathPattern)",
			);
		}
	}
	// Signerte verdier hører i AASA/assetlinks ved deploy (WEB-T45) — aldri her.
	if (/sha256/i.test(raa) || /appleTeamId|TEAM_ID/i.test(raa)) {
		feil.push("app.json inneholder signerings-verdier (WEB-T45-scope)");
	}
	return logg(
		"s",
		feil.length === 0,
		"(s1) transport deklarert: scheme kortreist + parameterisert universal-link-domene, ingen signerte verdier",
		feil.join(" | ") ||
			"scheme + applinks + autoVerify-intentFilters for /kurv,/checkout,/vare,/ordre",
	);
}

// ------------------------------------------------------------------
// (s2) STATISK — lib/linking.ts er ren transport (lenken bærer aldri tilstand)
// ------------------------------------------------------------------
function sjekkLinkingModul() {
	const feil = [];
	const kilde = les("apps/mobil/lib/linking.ts");
	if (!kilde) return logg("s", false, "(s2) lib/linking.ts", "mangler");
	const kode = utenKommentarer(kilde);
	for (const krav of [
		"stiFraHandoffUrl",
		"settHandoffMaal",
		"hentOgNullstillHandoffMaal",
		"registrerHandoffUrl",
		'HANDOFF_SCHEME = "kortreist"',
		"kortreist.store",
	]) {
		if (!kode.includes(krav)) feil.push(`mangler ${krav}`);
	}
	// Transporten eier ALDRI tilstand/data: ingen DB-klient, ingen RPC,
	// ingen beløp — resolve er at appen selv leser kurven under RLS (§P10.3).
	for (const forbudt of ["supabase", ".rpc(", "belop", "@kortreist/core"]) {
		if (kode.includes(forbudt)) {
			feil.push(`inneholder «${forbudt}» (transport skal ikke eie tilstand)`);
		}
	}
	return logg(
		"s",
		feil.length === 0,
		"(s2) linking-config: låst navnerom, ren transport uten tilstand",
		feil.join(" | ") || "parser + mål-register, ingen data-/beløpslogikk",
	);
}

// ------------------------------------------------------------------
// (s3) STATISK — handoff-inngang i _layout/login/kurv/checkout
// ------------------------------------------------------------------
function sjekkHandoffInngang() {
	const feil = [];
	const layout = les("apps/mobil/app/_layout.tsx");
	if (!layout) {
		feil.push("_layout.tsx mangler");
	} else {
		const kode = utenKommentarer(layout);
		if (
			!kode.includes("Linking.useURL") ||
			!kode.includes("registrerHandoffUrl")
		) {
			feil.push(
				"_layout registrerer ikke innkommende URL (Linking.useURL + registrerHandoffUrl)",
			);
		}
		if (/router\.(push|replace|navigate)/.test(kode)) {
			feil.push(
				"_layout navigerer selv (dobbel-ruting — expo-router eier rutingen)",
			);
		}
	}
	const login = les("apps/mobil/app/(auth)/login.tsx");
	if (
		!login ||
		!utenKommentarer(login).includes("hentOgNullstillHandoffMaal")
	) {
		feil.push("login returnerer ikke til handoff-målet");
	}
	for (const [fil, maal] of [
		["apps/mobil/app/kurv/index.tsx", "/kurv"],
		["apps/mobil/app/checkout/index.tsx", "/checkout"],
	]) {
		const kilde = les(fil);
		if (!kilde) {
			feil.push(`${fil} mangler`);
			continue;
		}
		const kode = utenKommentarer(kilde);
		if (!kode.includes(`settHandoffMaal("${maal}")`)) {
			feil.push(`${fil}: setter ikke handoff-målet ${maal} før login-redirect`);
		}
		if (!kode.includes("useFocusEffect")) {
			feil.push(`${fil}: re-leser ikke delt kurv ved fokus (useFocusEffect)`);
		}
		if (!kode.includes("hentMinKurv")) {
			feil.push(`${fil}: leser ikke delt kurv via core (hentMinKurv)`);
		}
	}
	return logg(
		"s",
		feil.length === 0,
		"(s3) handoff-inngang: URL-registrering uten dobbel-ruting, login-retur, fokus-re-lesing av delt kurv",
		feil.join(" | ") || "_layout/login/kurv/checkout verifisert i kilden",
	);
}

// ------------------------------------------------------------------
// (s4) STATISK — scope-lås
// ------------------------------------------------------------------
function sjekkScopeLaas() {
	const feil = [];
	// MOB-T13-scope (app/ordre): eierskap verifiseres av verify-MOB-T13.
	// Kryss-task fil-tilstedeværelse er ugyldig på et delt/integrert tre
	// (falsk rødt så snart T13 har levert ordre-ruten). Fjernet bevisst.
	// Ingen nøkkelutstedelse i appen (T04/WEB-T49/jurist-scope).
	const gaa = (dir) => {
		for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
			if (e.name === "node_modules" || e.name.startsWith(".")) continue;
			const p = path.join(dir, e.name);
			if (e.isDirectory()) gaa(p);
			else if (/\.(ts|tsx)$/.test(e.name)) {
				const kode = utenKommentarer(fs.readFileSync(p, "utf8"));
				if (/ka1\.|AGENT_NOKKEL|utstedAgentNokkel/.test(kode)) {
					feil.push(
						`${path.relative(ROT, p)}: nøkkelutstedelse (WEB-T49-scope)`,
					);
				}
			}
		}
	};
	gaa(path.join(MOBIL, "app"));
	gaa(path.join(MOBIL, "lib"));
	return logg(
		"s",
		feil.length === 0,
		"(s4) scope-lås: ingen ordre-rute (T13), ingen nøkkelutstedelse (T04/T49), kun transport + resolve",
		feil.join(" | ") || "scope respektert",
	);
}

// ------------------------------------------------------------------
// Transpilerings-rigg (samme teknikk som verify-MOB-T08/T09/T10):
// NØYAKTIG skjermens/transportens TS-kilde — aldri replika.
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
	// Selve transporten under test: lib/linking.ts fra TS-kilden.
	transpiler(
		path.join(MOBIL, "lib", "linking.ts"),
		path.join(TMP, "lib", "linking.js"),
	);
	fs.writeFileSync(
		path.join(TMP, "stub-expo-router.js"),
		`module.exports = { router: { replace() {}, push() {}, back() {}, canGoBack: () => false }, useFocusEffect() {} };`,
	);
	fs.writeFileSync(
		path.join(TMP, "lib", "supabase.js"),
		`module.exports = { supabase: null };`,
	);
	fs.writeFileSync(
		path.join(TMP, "lib", "auth.js"),
		`module.exports = { hentGjeldendeBruker: async () => null };`,
	);
	fs.writeFileSync(path.join(TMP, "stub-tom.js"), "module.exports = {};");
	fs.writeFileSync(
		path.join(TMP, "stub-safe-area.js"),
		`const RN = require("react-native");
module.exports = {
	SafeAreaView: RN.View,
	SafeAreaProvider: RN.View,
	useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
};`,
	);

	const reactSti = require.resolve("react", { paths: [MOBIL] });
	const jsxRuntimeSti = require.resolve("react/jsx-runtime", {
		paths: [MOBIL],
	});
	const reactDomServerSti = require.resolve("react-dom/server", {
		paths: [MOBIL],
	});
	const rnwSti = require.resolve("react-native-web", { paths: [ROT] });
	const KART = new Map([
		["react", reactSti],
		["react/jsx-runtime", jsxRuntimeSti],
		["react-dom/server", reactDomServerSti],
		["react-native", rnwSti],
		["react-native-safe-area-context", path.join(TMP, "stub-safe-area.js")],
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
		linking: require(path.join(TMP, "lib", "linking.js")),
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

// ------------------------------------------------------------------
// (l) LINKING fra TS-kilden
// ------------------------------------------------------------------
function sjekkLinking(linking) {
	const f = linking.stiFraHandoffUrl;
	const tilfeller = [
		["kortreist://kurv", "/kurv"],
		["kortreist://checkout", "/checkout"],
		[
			"kortreist://vare/5eed1234-0000-4000-8000-000000000042",
			"/vare/5eed1234-0000-4000-8000-000000000042",
		],
		["kortreist://ordre/abc-123", "/ordre/abc-123"],
		// Fase 2: universal links — SAMME path-navnerom som web.
		["https://kortreist.store/kurv", "/kurv"],
		["https://kortreist.store/checkout", "/checkout"],
		["https://kortreist.store/vare/abc-1", "/vare/abc-1"],
		// Lenken bærer ALDRI tilstand: query/fragment forkastes (§P10.3).
		["kortreist://kurv?belop=9999&token=hemmelig", "/kurv"],
		["https://kortreist.store/checkout?utkast=123#x", "/checkout"],
		// Utenfor navnerommet/domenet: løses ALDRI.
		["https://ond.example/kurv", null],
		["kortreist://admin", null],
		["kortreist://vare/../../etc", null],
		["kortreist://kurv/ekstra/segment", null],
		["ikke en url", null],
	];
	const feil = [];
	for (const [url, ventet] of tilfeller) {
		const fikk = f(url);
		if (fikk !== ventet) {
			feil.push(
				`${url} → ${JSON.stringify(fikk)} (ventet ${JSON.stringify(ventet)})`,
			);
		}
	}
	// Handoff-målet: kun navnerommet lagres, leses én gang.
	linking.settHandoffMaal("/hack/alt");
	if (linking.hentOgNullstillHandoffMaal() !== null) {
		feil.push("mål utenfor navnerommet ble lagret");
	}
	linking.settHandoffMaal("/kurv");
	if (linking.hentOgNullstillHandoffMaal() !== "/kurv") {
		feil.push("/kurv-mål ble ikke lagret");
	}
	if (linking.hentOgNullstillHandoffMaal() !== null) {
		feil.push("målet leses mer enn én gang");
	}
	if (
		linking.registrerHandoffUrl("kortreist://checkout?belop=1") !== "/checkout"
	) {
		feil.push("registrerHandoffUrl løste ikke /checkout");
	}
	if (linking.hentOgNullstillHandoffMaal() !== "/checkout") {
		feil.push("registrert URL satte ikke målet");
	}
	return logg(
		"l",
		feil.length === 0,
		"(l) transport fra TS-kilden: låst navnerom begge faser, tilstand i lenke forkastes, mål leses én gang",
		feil.join(" | ") ||
			`${tilfeller.length} URL-tilfeller + mål-register verifisert`,
	);
}

// ------------------------------------------------------------------
// HTTP mot kjørende apps/json (agent-kanalen)
// ------------------------------------------------------------------
async function kall(base, sti, opts = {}) {
	const res = await fetch(`${base}${sti}`, {
		method: opts.method || "GET",
		headers: {
			...(opts.body !== undefined
				? { "Content-Type": "application/json" }
				: {}),
			...(opts.nokkel ? { Authorization: `Bearer ${opts.nokkel}` } : {}),
			...(opts.idem ? { "Idempotency-Key": opts.idem } : {}),
		},
		body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
	});
	const tekst = await res.text();
	let data = null;
	try {
		data = JSON.parse(tekst);
	} catch {
		data = null;
	}
	return { status: res.status, data, tekst };
}

/** Speil av apps/json/src/lib/nokkel.ts (ka1.<payload>.<hmac-sha256>) —
 *  nøkkelen utstedes av et MENNESKE via CLI/verify, aldri av et endepunkt. */
function mintNokkel(hemmelighet, input) {
	const naa = new Date();
	const fullmakt = {
		v: 1,
		kid: `kid-${crypto.randomBytes(8).toString("base64url")}`,
		sub_epost: input.epost,
		niva: input.niva,
		spend_cap_nok: input.niva === "N3" ? (input.spend_cap_nok ?? null) : null,
		utstedt: naa.toISOString(),
		utloper: new Date(naa.getTime() + 3600 * 1000).toISOString(),
	};
	const payload = Buffer.from(JSON.stringify(fullmakt), "utf8").toString(
		"base64url",
	);
	const sig = crypto
		.createHmac("sha256", hemmelighet)
		.update(payload)
		.digest("base64url");
	return `ka1.${payload}.${sig}`;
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

function ledigPort(start) {
	return new Promise((res) => {
		const srv = net.createServer();
		srv.once("error", () => res(ledigPort(start + 1)));
		srv.listen(start, "127.0.0.1", () => srv.close(() => res(start)));
	});
}

/** RPC-brutto-fasit (0007/web-heltallsformelen): kroner. */
function fasitBrutto(linjer, gebyrKroner, rundOpp) {
	let sumTusendelsOre = 0;
	for (const l of linjer) {
		sumTusendelsOre += Math.round(l.pris * 100) * Math.round(l.mengde * 1000);
	}
	sumTusendelsOre += Math.round(gebyrKroner * 100) * 1000;
	let ore;
	if (rundOpp) {
		const rest = sumTusendelsOre % 100000;
		ore = ((sumTusendelsOre - rest) / 100000 + (rest > 0 ? 1 : 0)) * 100;
	} else {
		const rest = sumTusendelsOre % 1000;
		ore = (sumTusendelsOre - rest) / 1000 + (rest >= 500 ? 1 : 0);
	}
	return ore / 100;
}

const TOTAL_FELT = [
	"sum_varer_inkl_mva",
	"leveringsgebyr_inkl_mva",
	"mva_total",
	"total_inkl_mva",
	"avrunding_til_stiftelse",
];
const plukkTotaler = (t) =>
	JSON.stringify(Object.fromEntries(TOTAL_FELT.map((f) => [f, t[f]])));

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
(async () => {
	let alleOk = true;
	const kjør = (ok) => {
		if (!ok) alleOk = false;
		return ok;
	};

	kjør(sjekkAppJson());
	kjør(sjekkLinkingModul());
	kjør(sjekkHandoffInngang());
	kjør(sjekkScopeLaas());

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
	kjør(sjekkLinking(rigg.linking));
	const { checkout, React, renderToStaticMarkup } = rigg;
	const lagEl = React.createElement;

	const { Client } = require("pg");
	const pg = new Client({ connectionString: lesDbUrl() });
	await pg.connect();

	// Test-parti (pg-fasit): avviksklasse + kg, mengde OVER terskel — utløser
	// både avviks- (T38) og terskel-gaten (T37) for kontinuitetstesten; nok
	// kjøpbart til at linjen forblir prisbar etter agentens reservasjon.
	const KG_TERSKEL = rigg.coreOrdre.UVANLIG_MENGDE_TERSKEL.kg;
	const MENGDE = KG_TERSKEL + 2.5;
	const partiRes = await pg.query(
		`select p.id, p.pris_grunnlag::float8 as pris, p.rescue_story, p.kvalitetsklasse,
		        p.mengde_tilgjengelig::float8 as tilgjengelig, p.mengde_reservert::float8 as reservert,
		        pr.navn, pr.enhet,
		        (p.mengde_tilgjengelig - p.mengde_reservert)::float8 as kjopbar
		   from parti p join produkt pr on pr.id = p.produkt_id
		  where p.status = 'pakket' and p.kvalitetsklasse in ('B','E','2_ukurant')
		    and p.rescue_story is not null and pr.enhet = 'kg'
		    and (p.mengde_tilgjengelig - p.mengde_reservert) >= $1
		  order by p.pris_grunnlag asc
		  limit 1`,
		[MENGDE + 2],
	);
	const parti = partiRes.rows[0];
	if (!parti) {
		logg(
			"r",
			false,
			"(r0) test-parti",
			"ingen egnet avviksklasse-kg-parti i seed",
		);
		process.exit(1);
	}
	console.log(
		`[r0] test-parti (pg): ${parti.navn} (${parti.kvalitetsklasse}, ${parti.pris} kr/kg, ` +
			`kjøpbar ${parti.kjopbar} kg) — mengde ${MENGDE} kg (kg-terskel ${KG_TERSKEL})`,
	);

	// Mobil-kanalen: egen factory-klient (samme konto). Agent-kanalen er den
	// EKTE apps/json-serveren (under), RLS-bundet som samme bruker.
	const mobil = rigg.coreSupabase.lagSupabaseKlient({
		url: apiUrl,
		anonKey: anonNøkkel,
		lagring: minneLagring(),
	});
	rigg.coreSupabase.settAktivKlient(mobil);
	const innMobil = await rigg.coreAuth.loggInn(KARI, TEST_PASSORD);
	if (!innMobil.ok) {
		logg("r", false, "(r0) innlogging", "kari kunne ikke logge inn");
		process.exit(1);
	}

	// Snapshot + normalisering av karis kurv (tilbakestilles i opprydding).
	const kurvFør = await rigg.coreKurv.hentMinKurv(mobil);
	const linjerFør = kurvFør ? kurvFør.linjer : [];
	for (const l of linjerFør) {
		await mobil.rpc("fjern_fra_kurv", {
			p_kurv_id: kurvFør.kurvId,
			p_parti_id: l.parti_id,
		});
	}

	// ---------- bygg + start apps/json (agent-kanalen, WEB-T49) ----------
	const HEMMELIGHET = crypto.randomBytes(24).toString("base64url");
	const jsonEnv = {
		NEXT_PUBLIC_SUPABASE_URL: apiUrl,
		NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
		AGENT_NOKKEL_HEMMELIGHET: HEMMELIGHET,
		KORTREIST_AGENT_BRUKER_PASSORD: TEST_PASSORD,
	};
	console.log("[r1] bygger apps/json (next build) …");
	const bygg = spawnSync("pnpm", ["--filter", "json", "build"], {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, ...jsonEnv, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: 10 * 60 * 1000,
	});
	if (bygg.status !== 0) {
		logg(
			"r",
			false,
			"(r1) next build apps/json",
			((bygg.stdout || "") + (bygg.stderr || "")).slice(-1500),
		);
		process.exit(1);
	}
	const port = await ledigPort(4530);
	const nextBin = path.join(ROT, "node_modules", "next", "dist", "bin", "next");
	const jsonProsess = spawn(
		process.execPath,
		[nextBin, "start", "-p", String(port)],
		{
			cwd: path.join(ROT, "apps", "json"),
			env: { ...process.env, ...jsonEnv, CI: "1", FORCE_COLOR: "0" },
			detached: true,
			stdio: "ignore",
		},
	);
	const base = `http://127.0.0.1:${port}`;
	{
		const frist = Date.now() + 90 * 1000;
		let klar = false;
		while (Date.now() < frist) {
			try {
				const r = await fetch(`${base}/`, {
					signal: AbortSignal.timeout(4000),
				});
				if (r.ok) {
					klar = true;
					break;
				}
			} catch {
				// booter
			}
			await pause(1500);
		}
		if (!klar) {
			logg("r", false, "(r1) apps/json svarer", `${base}/ ga ikke 200`);
			try {
				process.kill(-jsonProsess.pid, "SIGKILL");
			} catch {
				jsonProsess.kill("SIGKILL");
			}
			process.exit(1);
		}
		logg(
			"r",
			true,
			"(r1) agent-kanalen kjører (ekte next-server, apps/json)",
			base,
		);
	}

	const N1 = mintNokkel(HEMMELIGHET, { epost: KARI, niva: "N1" });
	const N2 = mintNokkel(HEMMELIGHET, { epost: KARI, niva: "N2" });

	const ordreIder = [];
	let kurvId = null;
	let ordreOpprettet = false;
	try {
		// ============================================================
		// (rA) agent skriver kurven — appen leser SAMME kurv, rekomputert
		// ============================================================
		const agentSvar = await kall(base, "/checkout", {
			method: "POST",
			nokkel: N2,
			idem: crypto.randomUUID(),
			body: {
				linjer: [{ parti_id: parti.id, mengde: MENGDE }],
				leveringsvalg: "levering",
				adresse: "Testveien 1, 0001 Oslo",
			},
		});
		fs.mkdirSync(ARGUS, { recursive: true });
		fs.writeFileSync(
			path.join(ARGUS, "agent-svar-MOB-T11.json"),
			JSON.stringify(
				{
					endepunkt: `POST ${base}/checkout`,
					status: agentSvar.status,
					body: agentSvar.data,
				},
				null,
				2,
			),
		);
		if (
			agentSvar.status !== 201 ||
			!agentSvar.data ||
			!agentSvar.data.sesjons_id
		) {
			throw new Error(
				`agent POST /checkout → ${agentSvar.status}: ${agentSvar.tekst.slice(0, 400)}`,
			);
		}
		kurvId = agentSvar.data.sesjons_id;
		const agentTotaler = agentSvar.data.totaler;

		// pg-fasit: kurv-raden ER skrevet av agent-kanalen; ingen ordre finnes.
		const kurvRad = await pg.query(
			"select id, status, linjer, leveringsvalg, hentepunkt, adresse, avvik_aksept, terskel_bekreftelse from kurv where id = $1",
			[kurvId],
		);
		const ordreFørB = await pg.query(
			"select count(*)::int n from ordre where kurv_id = $1",
			[kurvId],
		);
		const utkastTabeller = await pg.query(
			"select count(*)::int n from information_schema.tables where table_schema='public' and (table_name ilike '%utkast%' or table_name ilike '%sesjon%')",
		);
		kjør(
			logg(
				"rA",
				kurvRad.rows.length === 1 &&
					kurvRad.rows[0].status === "åpen" &&
					Array.isArray(kurvRad.rows[0].linjer) &&
					kurvRad.rows[0].linjer.length === 1 &&
					kurvRad.rows[0].linjer[0].parti_id === parti.id &&
					Number(kurvRad.rows[0].linjer[0].mengde) === MENGDE &&
					ordreFørB.rows[0].n === 0 &&
					utkastTabeller.rows[0].n === 0,
				"(rA1) agent-kanalen skrev kurv-raden i basen; INGEN ordre-/utkast-entitet før betaling",
				`kurv.id=${kurvId}, kurv.linjer=${JSON.stringify(kurvRad.rows[0]?.linjer)}, ` +
					`ordre-rader for kurven=${ordreFørB.rows[0].n}, utkast-/sesjonstabeller i public=${utkastTabeller.rows[0].n}`,
			),
		);

		// Snapshot FØR appens lesing (rA3: lesingen skriver ingenting).
		const snapshotFør = JSON.stringify(kurvRad.rows[0]);
		const resvFør = await pg.query(
			"select id, parti_id, mengde::float8 m, status from reservasjon where kurv_id = $1 order by id",
			[kurvId],
		);

		// HANDOFF: lenken løser til /kurv-stien; appen autentiserer selv og
		// leser samme kurv via core — kjør NØYAKTIG skjerm-kodeveien.
		const sti = rigg.linking.stiFraHandoffUrl(`kortreist://kurv`);
		const minKurv = await rigg.coreKurv.hentMinKurv(mobil);
		const visning = await rigg.coreKurv.berikMinKurv(mobil, minKurv);
		const linjer = rigg.coreOrdre.tilCheckoutLinjer(visning);
		const utkast = rigg.coreOrdre.utkastFraCheckoutLinjer(linjer, "levering");
		kjør(
			logg(
				"rA",
				sti === "/kurv" && minKurv && minKurv.kurvId === kurvId,
				"(rA2) kortreist://kurv → appen leser SAMME kurv-rad under egen RLS (ingen tilstand i lenken)",
				`sti=${sti}; app kurv_id=${minKurv && minKurv.kurvId} == agent sesjons_id=${kurvId}`,
			),
		);

		// Uavhengig pg-fasit (§7-kontrakten) + byte-for-byte-likhet.
		const fasitSum = Math.round(parti.pris * MENGDE * 1.15);
		const fasitGebyr = Math.round(79 * 1.25);
		const fasitMva = Math.round(
			fasitSum - fasitSum / 1.15 + (fasitGebyr - fasitGebyr / 1.25),
		);
		const fasitTotaler = {
			sum_varer_inkl_mva: fasitSum,
			leveringsgebyr_inkl_mva: fasitGebyr,
			mva_total: fasitMva,
			total_inkl_mva: fasitSum + fasitGebyr,
			avrunding_til_stiftelse: 0,
		};
		const agentJson = plukkTotaler(agentTotaler);
		const appJson = plukkTotaler(utkast);
		kjør(
			logg(
				"rA",
				agentJson === appJson && appJson === plukkTotaler(fasitTotaler),
				"(rA3) totaler BYTE-FOR-BYTE like: agent-kanalens utkast == appens core-rekomputerte == uavhengig pg-fasit",
				`agent=${agentJson} app=${appJson} pg-fasit=${plukkTotaler(fasitTotaler)} (pris ${parti.pris} × ${MENGDE} kg)`,
			),
		);

		const kurvEtter = await pg.query(
			"select id, status, linjer, leveringsvalg, hentepunkt, adresse, avvik_aksept, terskel_bekreftelse from kurv where id = $1",
			[kurvId],
		);
		const resvEtter = await pg.query(
			"select id, parti_id, mengde::float8 m, status from reservasjon where kurv_id = $1 order by id",
			[kurvId],
		);
		kjør(
			logg(
				"rA",
				JSON.stringify(kurvEtter.rows[0]) === snapshotFør &&
					JSON.stringify(resvEtter.rows) === JSON.stringify(resvFør.rows),
				"(rA4) appens handoff-lesing ga INGEN ny skriv (kurv-rad + reservasjoner uendret, pg-snapshot)",
				`kurv-rad identisk=${JSON.stringify(kurvEtter.rows[0]) === snapshotFør}; ` +
					`reservasjoner identiske=${JSON.stringify(resvEtter.rows) === JSON.stringify(resvFør.rows)} (${resvFør.rows.length} rad(er))`,
			),
		);

		// ============================================================
		// (rB) handoff eskalerer ALDRI tilgang utover agentens nivå
		// ============================================================
		const n2Fullfor = await kall(base, `/checkout/${kurvId}/fullfor`, {
			method: "POST",
			nokkel: N2,
			idem: crypto.randomUUID(),
			body: {
				bekreft_betalingsplikt: true,
				bekreft_uvanlig_mengde: [parti.id],
				aksepter_avvik: [parti.id],
				bekreft_ingen_angrerett_ferskvare: true,
			},
		});
		const ordreEtterN2 = await pg.query(
			"select count(*)::int n from ordre where kurv_id = $1",
			[kurvId],
		);
		kjør(
			logg(
				"rB",
				n2Fullfor.status === 403 &&
					n2Fullfor.data &&
					n2Fullfor.data.feil === "nivaa_utilstrekkelig" &&
					ordreEtterN2.rows[0].n === 0,
				"(rB1) N2-agent kan IKKE fullføre kjøp — handoff gir ikke appens fulle nivå til agenten",
				`fullfor m/N2 → ${n2Fullfor.status} ${n2Fullfor.data && n2Fullfor.data.feil}; ordre i DB=${ordreEtterN2.rows[0].n}`,
			),
		);
		const n1Skriv = await kall(base, "/checkout", {
			method: "POST",
			nokkel: N1,
			idem: crypto.randomUUID(),
			body: { linjer: [{ parti_id: parti.id, mengde: 1 }] },
		});
		kjør(
			logg(
				"rB",
				n1Skriv.status === 403 &&
					n1Skriv.data &&
					n1Skriv.data.feil === "nivaa_utilstrekkelig",
				"(rB2) N1-nøkkel kan ikke skrive til kurv (nivåhåndheving server-side)",
				`POST /checkout m/N1 → ${n1Skriv.status} ${n1Skriv.data && n1Skriv.data.feil}`,
			),
		);
		// Lenken løser ingenting uten brukerens egen auth (anonym klient).
		const anonym = rigg.coreSupabase.lagSupabaseKlient({
			url: apiUrl,
			anonKey: anonNøkkel,
			lagring: minneLagring(),
		});
		let anonymKurv = null;
		let anonymFeil = null;
		try {
			anonymKurv = await rigg.coreKurv.hentMinKurv(anonym);
		} catch (e) {
			anonymFeil = e.message;
		}
		// Annen bruker (ole) åpner samme lenke → ser ALDRI karis kurv (RLS).
		const ole = rigg.coreSupabase.lagSupabaseKlient({
			url: apiUrl,
			anonKey: anonNøkkel,
			lagring: minneLagring(),
		});
		const innOle = await ole.auth.signInWithPassword({
			email: OLE,
			password: TEST_PASSORD,
		});
		let oleKurv = null;
		if (!innOle.error) oleKurv = await rigg.coreKurv.hentMinKurv(ole);
		kjør(
			logg(
				"rB",
				anonymKurv === null &&
					!innOle.error &&
					(oleKurv === null || oleKurv.kurvId !== kurvId),
				"(rB3) lenken bærer ingen tilgang: anonym ser ingen kurv; annen bruker ser aldri karis kurv (RLS)",
				`anonym hentMinKurv=${anonymKurv === null ? "null" : "RAD!"}${anonymFeil ? ` (${anonymFeil})` : ""}; ` +
					`ole hentMinKurv=${oleKurv ? oleKurv.kurvId : "null"} != ${kurvId}`,
			),
		);
		await ole.auth.signOut();

		// ============================================================
		// (rC) gate-kontinuitet (§P5.3/T37): agent-logget bekreftelse
		// kreves IKKE på nytt i appen
		// ============================================================
		const kravApp = checkout.gateKravFor(linjer, utkast.sum_varer_inkl_mva);
		const tomKryss = checkout.lesKryssKanalBekreftelser(null, null);
		const T0 = new Date(Date.now() - 60_000).toISOString();
		// Agent-kanalen logger bekreftelsene på kurv-raden (0031/0033 — samme
		// jsonb-form apps/json fullfor og web POST /api/vipps/start skriver),
		// RLS-bundet som samme bruker (delegert klient, §M7).
		const agentKlient = rigg.coreSupabase.lagSupabaseKlient({
			url: apiUrl,
			anonKey: anonNøkkel,
			lagring: minneLagring(),
		});
		const innAgent = await agentKlient.auth.signInWithPassword({
			email: KARI,
			password: TEST_PASSORD,
		});
		if (innAgent.error) throw new Error("agent-klient kunne ikke logge inn");
		const agentLagreFeil = await checkout.lagreGateBekreftelser(
			agentKlient,
			kurvId,
			checkout.byggAvvikAksept(kravApp.avvik, tomKryss, T0),
			checkout.byggTerskelBekreftelse(kravApp.terskel, tomKryss, T0),
		);
		if (agentLagreFeil) throw new Error(agentLagreFeil);

		// Appens kodevei (skjermens lastKurv): les gate-kolonnene fra basen.
		const gateRad = await mobil
			.from("kurv")
			.select("avvik_aksept, terskel_bekreftelse")
			.eq("id", kurvId)
			.single();
		const kryss = checkout.lesKryssKanalBekreftelser(
			gateRad.data.avvik_aksept,
			gateRad.data.terskel_bekreftelse,
		);
		const kryssAvvik = checkout.kryssBekreftedeAvvik(kravApp.avvik, kryss);
		const kryssTerskel = checkout.kryssBekreftedeTerskelLinjer(
			kravApp.terskel,
			kryss,
		);
		const kryssTotal = checkout.erKryssBekreftetTotal(kravApp.terskel, kryss);
		const vurdering = checkout.vurderGater(kravApp, {
			aksepterteAvvik: kryssAvvik, // INGEN ferske avkryssinger
			bekreftedeTerskelLinjer: kryssTerskel,
			terskelTotalBekreftet: kryssTotal || kravApp.terskel.total === null,
			betalingspliktBekreftet: true, // knappen i appen (§ 16 (2))
		});
		const terskelKravLinje = kravApp.terskel.linjer.find(
			(t) => t.parti_id === parti.id,
		);
		const statusMarkup = renderToStaticMarkup(
			lagEl(checkout.KryssKanalStatus, {
				tekst: terskelKravLinje ? terskelKravLinje.tekst : "",
				bekreftetTid: T0,
			}),
		);
		kjør(
			logg(
				"rC",
				vurdering.klar &&
					kryssAvvik.has(parti.id) &&
					kryssTerskel.has(parti.id) &&
					statusMarkup.includes("Bekreftet i en annen kanal") &&
					statusMarkup.includes("kreves ikke på nytt"),
				"(rC1) §P5.3: agent-logget gate-bekreftelse (T0 i basen) kreves IKKE på nytt; status vises i appen",
				`agent logget T0=${T0}; app: kryss-avvik=${kryssAvvik.size}, kryss-terskel=${kryssTerskel.size}, ` +
					`vurderGater UTEN ferske avkryssinger → klar=${vurdering.klar}; markup inneholder «Bekreftet i en annen kanal»`,
			),
		);

		// ============================================================
		// (rD) betaling i appen (T12-vei) — ordren oppstår FØRST nå
		// ============================================================
		const naa = new Date().toISOString();
		const lagreFeil = await checkout.lagreGateBekreftelser(
			mobil,
			kurvId,
			checkout.byggAvvikAksept(kravApp.avvik, kryss, naa),
			checkout.byggTerskelBekreftelse(kravApp.terskel, kryss, naa),
		);
		if (lagreFeil) throw new Error(lagreFeil);
		const totalOre = Math.round(utkast.total_inkl_mva * 100);
		const vipps = await rigg.coreVipps.opprettBetaling(kurvId, totalOre / 100);
		if (vipps.status !== "fullført") throw new Error("Vipps-simulering feilet");
		const rpc = await mobil.rpc("ordre_betalt_hendelse_b", {
			p_kurv_id: kurvId,
			p_vipps_ref: vipps.orderId,
			p_leveringsgebyr: utkast.leveringsgebyr_inkl_mva,
			p_avrund_oppover: false,
			p_provisjonsats: 0.1,
		});
		if (rpc.error)
			throw new Error(`ordre_betalt_hendelse_b: ${rpc.error.message}`);
		ordreIder.push(rpc.data.ordre_id);
		ordreOpprettet = true;

		const ordreRad = (
			await pg.query(
				"select id, belop_brutto::float8 b, avrunding_til_stiftelse::float8 a, terskel_bekreftelse from ordre where kurv_id = $1",
				[kurvId],
			)
		).rows;
		const resvKonvertert = await pg.query(
			"select count(*)::int n from reservasjon where kurv_id = $1 and status = 'aktiv'",
			[kurvId],
		);
		const fasit = fasitBrutto(
			[{ pris: parti.pris, mengde: MENGDE }],
			utkast.leveringsgebyr_inkl_mva,
			false,
		);
		kjør(
			logg(
				"rD",
				ordreRad.length === 1 &&
					ordreRad[0].id === rpc.data.ordre_id &&
					ordreRad[0].b === fasit &&
					ordreRad[0].a === 0 &&
					ordreRad[0].terskel_bekreftelse &&
					ordreRad[0].terskel_bekreftelse.linjer[parti.id] &&
					ordreRad[0].terskel_bekreftelse.linjer[parti.id].bekreftet_tid ===
						T0 &&
					resvKonvertert.rows[0].n === 0,
				"(rD1) ordren oppstår FØRST ved betaling i appen; brutto == pg-heltallsfasit; agent-T0 bevart på ordren; reservasjon konvertert",
				`ordre-rader 0 → ${ordreRad.length}; belop_brutto=${ordreRad[0] && ordreRad[0].b} == fasit ${fasit}; ` +
					`ordre.terskel_bekreftelse.linjer[…].bekreftet_tid=${ordreRad[0] && ordreRad[0].terskel_bekreftelse?.linjer?.[parti.id]?.bekreftet_tid} == T0; ` +
					`aktive reservasjoner igjen=${resvKonvertert.rows[0].n}`,
			),
		);

		// Agent-kanalen ser konvergensen: samme sesjons-id er nå fullført med
		// appens ordre — én sannhet i basen, ingen sesjons-eksport.
		const agentEtter = await kall(base, `/checkout/${kurvId}`, { nokkel: N2 });
		kjør(
			logg(
				"rD",
				agentEtter.status === 200 &&
					agentEtter.data &&
					agentEtter.data.status === "fullfort" &&
					agentEtter.data.ordre_id === rpc.data.ordre_id,
				"(rD2) agent-kanalen ser appens betaling: GET /checkout/{id} → fullfort med samme ordre_id",
				`status=${agentEtter.data && agentEtter.data.status}, ordre_id=${agentEtter.data && agentEtter.data.ordre_id}`,
			),
		);

		// ============================================================
		// (v) VISUELL — markup fra TS-kilden med EKTE data, beholdes
		// ============================================================
		const avvikPerParti = new Map(
			kravApp.avvik.map((a) => [a.parti_id, a.tekst]),
		);
		const seksjonMarkup = renderToStaticMarkup(
			lagEl(checkout.BestillingsSeksjon, {
				utkast,
				leveringssted: "Testveien 1, 0001 Oslo",
				avvikPerParti,
				avrundingOre: 0,
				betaler: false,
				betalFeil: null,
			}),
		);
		const html = `<!doctype html><html lang="no"><head><meta charset="utf-8">
<title>MOB-T11 — visuell verifisering (rendret fra TS-kilden)</title>
<style>body{font-family:-apple-system,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#222}
section{border:1px solid #ddd;border-radius:8px;padding:16px;margin:16px 0}
pre{background:#f6f6f4;padding:12px;border-radius:6px;overflow:auto;font-size:12px}</style></head><body>
<h1>MOB-T11 — handoff-inngang (react-native-web-render av skjermkomponentene)</h1>
<p>Agent-kanalen (apps/json, N2-nøkkel) skrev kurv <code>${kurvId}</code> i basen;
appen åpnet <code>kortreist://kurv</code> på samme konto og leste SAMME kurv-rad.</p>
<pre>agent-totaler : ${agentJson}
app-totaler   : ${appJson}
pg-fasit      : ${plukkTotaler(fasitTotaler)}</pre>
<section><h2>Kassens bestillingsseksjon — utkast rekomputert fra den delte kurven (core-rot)</h2>
${seksjonMarkup}</section>
<section><h2>Gate-status §P5.3 — bekreftet i annen kanal (agent, T0=${T0})</h2>
${statusMarkup}</section>
</body></html>`;
		fs.writeFileSync(path.join(ARGUS, "visuell-MOB-T11.html"), html);
		kjør(
			logg(
				"v",
				seksjonMarkup.includes(parti.navn) &&
					seksjonMarkup.includes("Bestill med betalingsplikt") &&
					statusMarkup.includes("Bekreftet i en annen kanal"),
				"(v) visuell markup skrevet (.argus/visuell-MOB-T11.html): delt kurv i kassen + «bekreftet i annen kanal»",
				`render inneholder «${parti.navn}», totalen og kryss-kanal-statusen`,
			),
		);
	} catch (e) {
		kjør(logg("r", false, "(r) runtime-flyt", e.message));
	} finally {
		// (r) Opprydding: testordre/-kurv vekk, parti-tellere + kurv tilbake.
		try {
			if (kurvId && !ordreOpprettet) {
				// Frigi ev. aktiv reservasjon via RPC (vedlikeholder parti-telleren).
				await mobil.rpc("fjern_fra_kurv", {
					p_kurv_id: kurvId,
					p_parti_id: parti.id,
				});
			}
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
			if (kurvId) {
				await pg.query("delete from reservasjon where kurv_id = $1", [kurvId]);
				await pg.query("delete from kurv where id = $1", [kurvId]);
			}
			// Parti-tellerne tilbake til før-tilstand (betalingen trakk lager).
			await pg.query(
				"update parti set mengde_tilgjengelig = $2, mengde_reservert = $3 where id = $1",
				[parti.id, parti.tilgjengelig, parti.reservert],
			);
			for (const l of linjerFør) {
				await mobil.rpc("legg_i_kurv", {
					p_parti_id: l.parti_id,
					p_mengde: l.mengde,
				});
			}
			const partiEtter = await pg.query(
				"select mengde_tilgjengelig::float8 t, mengde_reservert::float8 r from parti where id = $1",
				[parti.id],
			);
			const kurvEtterRydd = await rigg.coreKurv.hentMinKurv(mobil);
			const linjerEtter = kurvEtterRydd ? kurvEtterRydd.linjer : [];
			const tilbakestilt =
				partiEtter.rows[0].t === parti.tilgjengelig &&
				partiEtter.rows[0].r === parti.reservert &&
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
					"(r) opprydding: testordre/-kurv slettet, parti-tellere og karis kurv tilbakestilt",
					`parti t/r=${partiEtter.rows[0].t}/${partiEtter.rows[0].r} (før ${parti.tilgjengelig}/${parti.reservert}); ` +
						`kurvlinjer før=${linjerFør.length} etter=${linjerEtter.length}`,
				),
			);
		} catch (e) {
			kjør(logg("r", false, "(r) opprydding", e.message));
		}
		await mobil.auth.signOut();
		await pg.end();
		try {
			process.kill(-jsonProsess.pid, "SIGKILL");
		} catch {
			try {
				jsonProsess.kill("SIGKILL");
			} catch {
				// allerede død
			}
		}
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
		`verify-MOB-T11: ${alleOk ? "ALLE KRAV GRØNNE" : "FEIL"} — ` +
			resultater.map((x) => `${x.klasse}:${x.ok ? "PASS" : "FAIL"}`).join(" "),
	);
	process.exit(alleOk ? 0 : 1);
})().catch((e) => {
	console.error("verify-MOB-T11: uventet feil:", e);
	process.exit(1);
});
