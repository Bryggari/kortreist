#!/usr/bin/env node
/**
 * verify-MOB-T13.js — selv-verifisering for MOB-T13 (dedikert ordreside:
 * ordrebekreftelse + status + QR ved henting + varig-medium-kobling;
 * spec/07 §P3.1, web-paritet WEB-T13/T43, T39-avrundingsparitet).
 * Evidensklasse E2 — rå DB-rader (pg) og rå PostgREST-svar siteres.
 *
 * Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted.
 * Mobil-kanalen er skjermens TRANSPILERTE TS-kilde (aldri replika) på en
 * egen factory-klient (samme rigg som verify-MOB-T08–T12).
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  filene finnes: app/ordre/[id].tsx, components/ui/QrKode.tsx,
 *       packages/core/epost/send-ordrebekreftelse.ts.
 *  (s2) STATISK  varig medium går FELLES core-vei: skjermen importerer
 *       sendOrdrebekreftelse fra @kortreist/core/epost/send-ordrebekreftelse
 *       og bygger ALDRI meldingen selv (ingen byggOrdrebekreftelse, ingen
 *       egen epost_utboks-insert); web lib/ordrebekreftelse.ts er ren
 *       re-eksport fra core; webs to API-kallere er uendret på re-eksporten.
 *  (s3) STATISK  QR fra core med ÉN kanonisk payload: QrKode bruker
 *       qrMatriseFraSporingsId (@kortreist/core/qr); core/web/qr.ts
 *       sporingUrl delegerer til core sporingsideUrl; DB-kontrakten
 *       qrUrlFraSporingsId (kortreist.app, 0004:179) er urørt.
 *  (s4) STATISK  totaler/linjebeløp fra core (ordreTotaler/
 *       ordreLinjeBelopOre) — skjermen regner aldri selv; T39-paritet:
 *       avrundingslinjen finnes KUN bak `avrundOre > 0`-vakten.
 *  (s5) STATISK  scope-lås: ingen checkout-gater i skjermen (T10-scope),
 *       ingen duplisert linking-deklarasjon (kortreist://ordre/<id> bor i
 *       MOB-T11 lib/linking.ts).
 *  (rQ) RUNTIME  QR-PARITET: transpilert core sporingsideUrl(id) ===
 *       web sporingUrl(id), og mobil-matrisen (qrMatriseFraSporingsId) er
 *       modul-for-modul identisk med QRCode.create av webs payload (ECC M)
 *       — web-QR og mobil-QR koder bevist samme payload.
 *  (rA) RUNTIME RLS A≠B  kari ser sin ordre via skjermens hentOrdreVisning
 *       (status/linjer m/selger_av_rekord/totaler i øre == pg-fasit, QR-id
 *       == parti.sporings_id); ole (innlogget) og anonym får null.
 *  (rB) RUNTIME E2  varig medium utløses via skjermens utlosVarigMedium →
 *       core sendOrdrebekreftelse → epost_utboks-rad i pg (mottaker, type,
 *       adapter_status, innhold m/beløp og «Selges av») + rått PostgREST-
 *       svar under karis token; gjentatt kall → allerede_sendt og fortsatt
 *       NØYAKTIG én rad (unik-vakt 0029); ole-token ser 0 rader (RLS).
 *  (v)  VISUELL  markup rendret fra TS-kilden (react-native-web +
 *       renderToStaticMarkup) med EKTE DB-data → .argus/visuell-MOB-T13.html:
 *       status-stige, varelinjer m/«Selges av», totaler m/EGEN avrundings-
 *       linje (T39), varig medium-status, QR-element. Rå PostgREST-svar i
 *       .argus/api-svar-MOB-T13.json.
 *  (r)  OPPRYDDING  fixture (epost_utboks/betaling/ordrelinje/ordre/kurv)
 *       slettet.
 *  (t)  RUNTIME  `tsc --noEmit` i apps/mobil OG apps/web (core-promoteringen
 *       berører begge skall).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T13.js
 * Testbrukere: kari@kunde.no (A) og ole@bonde.no (B) — RLS-skillet.
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const Module = require("node:module");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const CORE = path.join(ROT, "packages", "core");
const MOBIL = path.join(ROT, "apps", "mobil");
const WEB = path.join(ROT, "apps", "web");
const TMP = path.join(ROT, "scripts", ".tmp-mob-t13");
const ARGUS = path.join(ROT, ".argus");
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;
const KARI = "kari@kunde.no"; // forbruker A — eier ordren
const OLE = "ole@bonde.no"; // bruker B — RLS-skillet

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
		"[verify-MOB-T13] Mangler LOKAL_DB_URL (env eller .env.local). Avbryter.",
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

const SKJERM = "apps/mobil/app/ordre/[id].tsx";
const QRKODE = "apps/mobil/components/ui/QrKode.tsx";
const CORE_SEND = "packages/core/epost/send-ordrebekreftelse.ts";

// ------------------------------------------------------------------
// (s1) STATISK — filene finnes
// ------------------------------------------------------------------
function sjekkFiler() {
	const feil = [];
	for (const fil of [SKJERM, QRKODE, CORE_SEND, "packages/core/qr.ts"]) {
		if (!les(fil)) feil.push(`${fil} mangler`);
	}
	return logg(
		"s",
		feil.length === 0,
		"(s1) ordreside + QrKode + core send-ordrebekreftelse finnes",
		feil.join(" | ") || "alle filer på plass",
	);
}

// ------------------------------------------------------------------
// (s2) STATISK — varig medium via FELLES core-vei
// ------------------------------------------------------------------
function sjekkVarigMediumVei() {
	const feil = [];
	const skjerm = les(SKJERM);
	if (!skjerm) {
		feil.push("skjermen mangler");
	} else {
		const kode = utenKommentarer(skjerm);
		if (!kode.includes("@kortreist/core/epost/send-ordrebekreftelse")) {
			feil.push("skjermen importerer ikke core send-ordrebekreftelse");
		}
		if (!kode.includes("sendOrdrebekreftelse(")) {
			feil.push("skjermen kaller ikke sendOrdrebekreftelse");
		}
		if (kode.includes("byggOrdrebekreftelse")) {
			feil.push("skjermen bygger meldingen selv (byggOrdrebekreftelse)");
		}
		if (/from\("epost_utboks"\)\s*[\s\S]{0,80}?\.insert/.test(kode)) {
			feil.push("skjermen skriver epost_utboks selv (skal kun lese)");
		}
		// Kostnadsvakt: utboks-raden leses FØR motoren re-kjøres ved hver
		// skjermfokus (DB-unik-vakten 0029 forblir den harde idempotensen).
		const vaktPos = kode.indexOf("await lesUtboksRad(");
		const sendPos = kode.indexOf("await sendOrdrebekreftelse(");
		if (vaktPos === -1 || sendPos === -1 || vaktPos > sendPos) {
			feil.push(
				"kostnadsvakt mangler: utboks-raden skal leses før sendOrdrebekreftelse",
			);
		}
	}
	const coreFil = les(CORE_SEND);
	if (
		!coreFil ||
		!utenKommentarer(coreFil).includes(
			"export async function sendOrdrebekreftelse",
		)
	) {
		feil.push("core send-ordrebekreftelse.ts mangler sendOrdrebekreftelse");
	}
	const webFil = les("apps/web/src/lib/ordrebekreftelse.ts");
	if (!webFil) {
		feil.push("web lib/ordrebekreftelse.ts mangler");
	} else {
		const kode = utenKommentarer(webFil);
		if (!kode.includes('"@kortreist/core/epost/send-ordrebekreftelse"')) {
			feil.push("web lib/ordrebekreftelse.ts re-eksporterer ikke core");
		}
		if (kode.includes("async function sendOrdrebekreftelse")) {
			feil.push("web lib/ordrebekreftelse.ts har fortsatt egen implementasjon");
		}
	}
	for (const rute of [
		"apps/web/src/app/api/ordre/bekreftelse/route.ts",
		"apps/web/src/app/api/vipps/retur/route.ts",
	]) {
		const kilde = les(rute);
		if (!kilde || !kilde.includes('from "@/lib/ordrebekreftelse"')) {
			feil.push(`${rute} bruker ikke lenger felles vei`);
		}
	}
	return logg(
		"s",
		feil.length === 0,
		"(s2) varig medium: ÉN core-motor delt av web-API og mobil — appen bygger aldri meldingen",
		feil.join(" | ") || "core-motor + web-re-eksport + skjerm-trigger",
	);
}

// ------------------------------------------------------------------
// (s3) STATISK — QR fra core, én kanonisk payload, DB-kontrakt urørt
// ------------------------------------------------------------------
function sjekkQrKilde() {
	const feil = [];
	const qrKomp = les(QRKODE);
	if (!qrKomp) {
		feil.push("QrKode.tsx mangler");
	} else {
		const kode = utenKommentarer(qrKomp);
		if (
			!kode.includes("qrMatriseFraSporingsId") ||
			!kode.includes("@kortreist/core/qr")
		) {
			feil.push("QrKode bruker ikke core qrMatriseFraSporingsId");
		}
	}
	const skjerm = les(SKJERM);
	if (skjerm && !utenKommentarer(skjerm).includes("QrKode")) {
		feil.push("skjermen bruker ikke QrKode");
	}
	const coreQr = les("packages/core/qr.ts");
	if (!coreQr) {
		feil.push("core qr.ts mangler");
	} else {
		const kode = utenKommentarer(coreQr);
		for (const krav of [
			"export function sporingsideUrl",
			"export function qrMatriseFraSporingsId",
			"https://kortreist.app/sporing/", // DB-kontrakten (0004:179) urørt
			"https://kortreist.store", // kanonisk sporingsside-payload
		]) {
			if (!kode.includes(krav)) feil.push(`core qr.ts mangler ${krav}`);
		}
	}
	const webQr = les("packages/core/web/qr.ts");
	if (!webQr || !utenKommentarer(webQr).includes("sporingsideUrl(")) {
		feil.push(
			"core/web/qr.ts sporingUrl delegerer ikke til core sporingsideUrl",
		);
	}
	return logg(
		"s",
		feil.length === 0,
		"(s3) QR: core-matrise + ÉN kanonisk sporingsside-payload (web delegerer); kortreist.app-DB-kontrakten urørt",
		feil.join(" | ") || "core qr + web-delegering + QrKode",
	);
}

// ------------------------------------------------------------------
// (s4) STATISK — totaler fra core + T39-avrundingslinje
// ------------------------------------------------------------------
function sjekkTotalKilde() {
	const feil = [];
	const skjerm = les(SKJERM);
	if (!skjerm) {
		feil.push("skjermen mangler");
	} else {
		const kode = utenKommentarer(skjerm);
		for (const krav of [
			'from "@kortreist/core/ordre"',
			"ordreTotaler(",
			"ordreLinjeBelopOre(",
			"Frivillig avrunding — uavkortet til stiftelsen",
			"totaler.avrundOre > 0",
		]) {
			if (!kode.includes(krav)) feil.push(`skjermen mangler ${krav}`);
		}
		if (/mengde\s*\*\s*enhetspris|enhetspris\s*\*\s*mengde/i.test(kode)) {
			feil.push("skjermen regner linjebeløp selv (skal gå via core)");
		}
	}
	const coreOrdre = les("packages/core/ordre.ts");
	if (
		!coreOrdre ||
		!utenKommentarer(coreOrdre).includes("export function ordreTotaler") ||
		!utenKommentarer(coreOrdre).includes("export function ordreLinjeBelopOre")
	) {
		feil.push("core ordre.ts mangler ordreTotaler/ordreLinjeBelopOre");
	}
	return logg(
		"s",
		feil.length === 0,
		"(s4) totaler/linjebeløp fra core; T39: avrunding som EGEN linje kun bak >0-vakten",
		feil.join(" | ") || "core-totaler + avrundingslinje",
	);
}

// ------------------------------------------------------------------
// (s5) STATISK — scope-lås
// ------------------------------------------------------------------
function sjekkScopeLaas() {
	const feil = [];
	const skjerm = les(SKJERM);
	if (skjerm) {
		const kode = utenKommentarer(skjerm);
		for (const forbudt of [
			"ordre_betalt_hendelse_b",
			"legg_i_kurv",
			"vurderGater",
			"GateAvkryssing",
			"opprettBetaling",
		]) {
			if (kode.includes(forbudt)) {
				feil.push(`skjermen inneholder T10-scope: ${forbudt}`);
			}
		}
		if (kode.includes("kortreist://")) {
			feil.push(
				"skjermen redeklarerer handoff-scheme (bor i lib/linking, T11)",
			);
		}
	}
	const linking = les("apps/mobil/lib/linking.ts");
	if (!linking || !linking.includes('HANDOFF_ID_STIER = ["vare", "ordre"]')) {
		feil.push("lib/linking.ts (MOB-T11) mangler ordre-stien — eller er endret");
	}
	return logg(
		"s",
		feil.length === 0,
		"(s5) scope-lås: ingen checkout-gater (T10), ingen duplisert linking-deklarasjon (T11)",
		feil.join(" | ") || "scope respektert",
	);
}

// ------------------------------------------------------------------
// Transpilerings-rigg (samme teknikk som verify-MOB-T08–T12):
// NØYAKTIG skjermens TS-kilde — aldri replika.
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
		"format",
		"theme",
		"motion",
		"ordre",
		"qr",
	]) {
		transpiler(
			path.join(CORE, `${navn}.ts`),
			path.join(TMP, "core", `${navn}.js`),
		);
	}
	for (const navn of [
		"type",
		"adapter",
		"ordrebekreftelse",
		"send-ordrebekreftelse",
	]) {
		transpiler(
			path.join(CORE, "epost", `${navn}.ts`),
			path.join(TMP, "core", "epost", `${navn}.js`),
		);
	}
	// Webs QR-payload-funksjon — paritetstesten (rQ) sammenligner mot core.
	transpiler(
		path.join(CORE, "web", "qr.ts"),
		path.join(TMP, "core", "web", "qr.js"),
	);
	transpiler(
		path.join(MOBIL, "app", "ordre", "[id].tsx"),
		path.join(TMP, "app", "ordre", "id.js"),
	);
	for (const navn of ["Knapp", "Kort", "Merkelapp", "SkjermSkall", "QrKode"]) {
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
	fs.writeFileSync(
		path.join(TMP, "stub-expo-router.js"),
		`module.exports = { router: { replace() {}, push() {}, back() {}, canGoBack: () => false }, useFocusEffect() {}, useLocalSearchParams: () => ({}) };`,
	);
	// Skjermens modul-topp importerer appens klient/linking — render og
	// dataveien bruker KUN eksporterte funksjoner (klient som parameter).
	fs.writeFileSync(
		path.join(TMP, "lib", "supabase.js"),
		`module.exports = { supabase: null };`,
	);
	fs.writeFileSync(
		path.join(TMP, "lib", "auth.js"),
		`module.exports = { hentGjeldendeBruker: async () => null };`,
	);
	fs.writeFileSync(
		path.join(TMP, "lib", "linking.js"),
		`module.exports = { settHandoffMaal() {} };`,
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
		skjerm: require(path.join(TMP, "app", "ordre", "id.js")),
		QrKode: require(path.join(TMP, "components", "ui", "QrKode.js")),
		coreSupabase: require(path.join(TMP, "core", "supabase.js")),
		coreFormat: require(path.join(TMP, "core", "format.js")),
		coreOrdre: require(path.join(TMP, "core", "ordre.js")),
		coreQr: require(path.join(TMP, "core", "qr.js")),
		webQr: require(path.join(TMP, "core", "web", "qr.js")),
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

/** Rått PostgREST-svar (åpnes og siteres som E2-evidens). */
async function raaRest(apiUrl, anonNokkel, accessToken, sti) {
	const res = await fetch(`${apiUrl}/rest/v1/${sti}`, {
		headers: {
			apikey: anonNokkel,
			Authorization: `Bearer ${accessToken}`,
		},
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

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
(async () => {
	let alleOk = true;
	const kjør = (ok) => {
		if (!ok) alleOk = false;
		return ok;
	};

	kjør(sjekkFiler());
	kjør(sjekkVarigMediumVei());
	kjør(sjekkQrKilde());
	kjør(sjekkTotalKilde());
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
	const { React, renderToStaticMarkup } = rigg;
	const lagEl = React.createElement;

	const { Client } = require("pg");
	const pg = new Client({ connectionString: lesDbUrl() });
	await pg.connect();

	// ---------- r0: identiteter + test-partier fra pg ----------
	const kariBruker = (
		await pg.query(
			"select b.id from bruker b join auth.users u on u.id = b.auth_user_id where u.email = $1",
			[KARI],
		)
	).rows[0];
	if (!kariBruker) {
		logg("r", false, "(r0) kari finnes i bruker-tabellen", "mangler — seed?");
		process.exit(1);
	}
	// To partier med gyldig sporings_id (kr-32hex) og tredjeparts produsent
	// (ole ser legitimt egne linjer via ordrelinje_select_produsent — A≠B-
	// testen krever derfor seed-produsenter, samme begrunnelse som T12).
	const partiRes = await pg.query(
		`select p.id, p.sporings_id, pr.produsent_id, pr.navn, pr.enhet,
		        ps.navn as produsent_navn,
		        p.pris_grunnlag::float8 as pris
		   from parti p
		   join produkt pr on pr.id = p.produkt_id
		   join produsent ps on ps.id = pr.produsent_id
		   join bruker b2 on b2.id = ps.bruker_id
		   join auth.users u2 on u2.id = b2.auth_user_id
		  where p.status = 'pakket'
		    and p.sporings_id ~ '^kr-[a-f0-9]{32}$'
		    and u2.email <> $1
		  order by p.id
		  limit 2`,
		[OLE],
	);
	if (partiRes.rows.length < 2) {
		logg("r", false, "(r0) test-partier", "trenger 2 pakkede partier i seed");
		process.exit(1);
	}
	const [parti1, parti2] = partiRes.rows;
	const MENGDE1 = 2;
	const MENGDE2 = 1;
	console.log(
		`[r0] test-partier (pg): ${parti1.navn} (${parti1.pris} kr) × ${MENGDE1} fra ${parti1.produsent_navn}; ` +
			`${parti2.navn} (${parti2.pris} kr) × ${MENGDE2} fra ${parti2.produsent_navn}`,
	);

	// ============================================================
	// (rQ) QR-PARITET — web og mobil koder bevist samme payload
	// ============================================================
	{
		const id = parti1.sporings_id;
		const coreUrl = rigg.coreQr.sporingsideUrl(id);
		const webUrl = rigg.webQr.sporingUrl(id);
		const matrise = rigg.coreQr.qrMatriseFraSporingsId(id);
		const QRCode = require("qrcode");
		const fasit = QRCode.create(webUrl, { errorCorrectionLevel: "M" });
		let identisk = matrise.storrelse === fasit.modules.size;
		if (identisk) {
			ytre: for (let r = 0; r < matrise.storrelse; r++) {
				for (let c = 0; c < matrise.storrelse; c++) {
					if (matrise.moduler[r][c] !== (fasit.modules.get(r, c) === 1)) {
						identisk = false;
						break ytre;
					}
				}
			}
		}
		kjør(
			logg(
				"rQ",
				coreUrl === webUrl &&
					coreUrl === `https://kortreist.store/sporing/${id}` &&
					identisk,
				"(rQ) QR-paritet: core sporingsideUrl === web sporingUrl; mobil-matrisen == QRCode.create(web-payload, ECC M) modul-for-modul",
				`payload=${coreUrl}; matrise ${matrise.storrelse}×${matrise.storrelse} identisk=${identisk}`,
			),
		);
	}

	// ---------- fixture: betalt HENTING-ordre m/avrunding > 0 for kari ----------
	// Beløp i heltall øre (numeric(12,2)-disiplin). Avrunding opp til hel
	// krone (T39-formen); ender varesummen på hel krone, brukes 50 øre slik
	// at avrundingslinjen ALLTID utøves av denne testen.
	const pris1Ore = Math.round(parti1.pris * 100);
	const pris2Ore = Math.round(parti2.pris * 100);
	const varerOre = MENGDE1 * pris1Ore + MENGDE2 * pris2Ore;
	const gebyrOre = 0; // henting — ingen leveringslinje
	const avrundOre = (100 - (varerOre % 100)) % 100 || 50;
	const bruttoOre = varerOre + gebyrOre + avrundOre;
	const HENTEPUNKT = "Huseby gård, torget (lørdag 10–14)";

	const fixtureKurv = (
		await pg.query(
			`insert into kurv (forbruker_id, linjer, leveringsvalg, hentepunkt, status)
			 values ($1, $2::jsonb, 'henting', $3, 'bestilt') returning id`,
			[
				kariBruker.id,
				JSON.stringify([
					{ parti_id: parti1.id, mengde: MENGDE1 },
					{ parti_id: parti2.id, mengde: MENGDE2 },
				]),
				HENTEPUNKT,
			],
		)
	).rows[0].id;
	const fixtureOrdre = (
		await pg.query(
			`insert into ordre (kurv_id, type, belop_brutto, leveringsgebyr,
			   avrunding_til_stiftelse, status)
			 values ($1, 'b2c', $2, $3, $4, 'betalt') returning id, opprettet`,
			[fixtureKurv, bruttoOre / 100, gebyrOre / 100, avrundOre / 100],
		)
	).rows[0];
	for (const [parti, antall] of [
		[parti1, MENGDE1],
		[parti2, MENGDE2],
	]) {
		await pg.query(
			`insert into ordrelinje (ordre_id, parti_id, produsent_id, mengde,
			   enhetspris, linjetype, selger_av_rekord, mva_sats, angrerett_status)
			 values ($1, $2, $3, $4, $5, 'vare', 'produsent', 0.150,
			   'unntatt_ferskvare')`,
			[fixtureOrdre.id, parti.id, parti.produsent_id, antall, parti.pris],
		);
	}
	await pg.query(
		`insert into betaling (ordre_id, belop, avrunding_til_stiftelse, metode, status)
		 values ($1, $2, $3, 'vipps', 'fullført')`,
		[fixtureOrdre.id, bruttoOre / 100, avrundOre / 100],
	);
	console.log(
		`[r0] fixture-ordre (pg): ${fixtureOrdre.id} status=betalt henting ` +
			`varer=${varerOre} + gebyr=${gebyrOre} + avrunding=${avrundOre} = brutto=${bruttoOre} øre`,
	);

	const apiEvidens = {};
	try {
		// Mobil-kanalen: egen factory-klient (AsyncStorage-form, §18.4-G2).
		const mobil = rigg.coreSupabase.lagSupabaseKlient({
			url: apiUrl,
			anonKey: anonNøkkel,
			lagring: minneLagring(),
		});
		rigg.coreSupabase.settAktivKlient(mobil);
		const innMobil = await mobil.auth.signInWithPassword({
			email: KARI,
			password: TEST_PASSORD,
		});
		if (innMobil.error) {
			throw new Error(`kari kunne ikke logge inn: ${innMobil.error.message}`);
		}

		// ============================================================
		// (rA) skjermens datavei == pg-fasit; RLS A≠B
		// ============================================================
		const visning = await rigg.skjerm.hentOrdreVisning(mobil, fixtureOrdre.id);
		const fasitLinjer = (
			await pg.query(
				`select ol.id, ol.parti_id, ol.selger_av_rekord,
				        ol.mengde::float8 m, ol.enhetspris::float8 e,
				        round(ol.mengde * ol.enhetspris, 2)::float8 belop
				   from ordrelinje ol where ol.ordre_id = $1 and ol.linjetype = 'vare'
				  order by ol.opprettet`,
				[fixtureOrdre.id],
			)
		).rows;
		const navnPerParti = new Map([
			[
				parti1.id,
				{
					navn: parti1.navn,
					produsent: parti1.produsent_navn,
					spor: parti1.sporings_id,
				},
			],
			[
				parti2.id,
				{
					navn: parti2.navn,
					produsent: parti2.produsent_navn,
					spor: parti2.sporings_id,
				},
			],
		]);
		const feilA = [];
		if (!visning) {
			feilA.push("hentOrdreVisning returnerte null for egen ordre");
		} else {
			if (visning.status !== "betalt") feilA.push(`status=${visning.status}`);
			if (visning.leveringsvalg !== "henting") {
				feilA.push(`leveringsvalg=${visning.leveringsvalg}`);
			}
			if (visning.hentepunkt !== HENTEPUNKT) {
				feilA.push(`hentepunkt=${visning.hentepunkt}`);
			}
			const t = visning.totaler;
			if (
				t.bruttoOre !== bruttoOre ||
				t.gebyrOre !== gebyrOre ||
				t.avrundOre !== avrundOre ||
				t.varerOre !== varerOre
			) {
				feilA.push(
					`totaler app={brutto:${t.bruttoOre},gebyr:${t.gebyrOre},avrund:${t.avrundOre},varer:${t.varerOre}} != pg={${bruttoOre},${gebyrOre},${avrundOre},${varerOre}}`,
				);
			}
			if (visning.varer.length !== fasitLinjer.length) {
				feilA.push(`varer=${visning.varer.length} != pg=${fasitLinjer.length}`);
			}
			for (const fasit of fasitLinjer) {
				const vare = visning.varer.find((v) => v.linjeId === fasit.id);
				const forventet = navnPerParti.get(fasit.parti_id);
				if (!vare) {
					feilA.push(`linje ${fasit.id} mangler i visningen`);
					continue;
				}
				if (vare.linjeBelopOre !== Math.round(fasit.belop * 100)) {
					feilA.push(
						`linjebeløp app=${vare.linjeBelopOre} != pg=${Math.round(fasit.belop * 100)}`,
					);
				}
				if (vare.produktNavn !== forventet.navn) {
					feilA.push(
						`produktnavn app=${vare.produktNavn} != pg=${forventet.navn}`,
					);
				}
				if (vare.selgerAvRekord !== fasit.selger_av_rekord) {
					feilA.push(`selger_av_rekord app=${vare.selgerAvRekord}`);
				}
				if (vare.selgerNavn !== forventet.produsent) {
					feilA.push(
						`selgerNavn app=${vare.selgerNavn} != pg=${forventet.produsent}`,
					);
				}
				if (vare.sporingsId !== forventet.spor) {
					feilA.push(
						`sporingsId app=${vare.sporingsId} != pg=${forventet.spor}`,
					);
				}
				if (vare.mvaProsent !== 15) feilA.push(`mva=${vare.mvaProsent}`);
			}
			if (visning.betaling?.metode !== "vipps") {
				feilA.push(`betaling=${JSON.stringify(visning.betaling)}`);
			}
		}
		kjør(
			logg(
				"rA",
				feilA.length === 0,
				"(rA1) skjermens hentOrdreVisning == pg-fasit: status/henting/totaler i øre/linjer m/selger_av_rekord+produsentnavn/QR-id/betaling",
				feilA.join(" | ") ||
					`status=betalt; totaler {varer:${varerOre},avrund:${avrundOre},brutto:${bruttoOre}} øre; ${fasitLinjer.length} linjer m/selger og sporings_id`,
			),
		);

		// B-siden: ole (innlogget) og anonym får null — RLS A≠B.
		const ole = rigg.coreSupabase.lagSupabaseKlient({
			url: apiUrl,
			anonKey: anonNøkkel,
			lagring: minneLagring(),
		});
		const innOle = await ole.auth.signInWithPassword({
			email: OLE,
			password: TEST_PASSORD,
		});
		const oleVisning = innOle.error
			? "innlogging-feilet"
			: await rigg.skjerm.hentOrdreVisning(ole, fixtureOrdre.id);
		const anonym = rigg.coreSupabase.lagSupabaseKlient({
			url: apiUrl,
			anonKey: anonNøkkel,
			lagring: minneLagring(),
		});
		const anonymVisning = await rigg.skjerm.hentOrdreVisning(
			anonym,
			fixtureOrdre.id,
		);
		kjør(
			logg(
				"rA",
				!innOle.error && oleVisning === null && anonymVisning === null,
				"(rA2) RLS A≠B: ole (innlogget) og anonym får null fra NØYAKTIG samme kodevei — karis ordre er usynlig",
				`ole=${oleVisning === null ? "null" : "LEKKASJE"}, anonym=${anonymVisning === null ? "null" : "LEKKASJE"}`,
			),
		);

		// ============================================================
		// (rB) E2 — varig medium via FELLES core-vei, idempotent
		// ============================================================
		const utfall1 = await rigg.skjerm.utlosVarigMedium(mobil, fixtureOrdre.id);
		const utboksPg = await pg.query(
			"select ordre_id, type, bruker_id, mottaker, emne, adapter_status, innhold_tekst from epost_utboks where ordre_id = $1",
			[fixtureOrdre.id],
		);
		const rad = utboksPg.rows[0];
		const bruttoTekst = rigg.coreFormat.kronerDesimal(bruttoOre / 100);
		const token = (await mobil.auth.getSession()).data.session.access_token;
		const rest1 = await raaRest(
			apiUrl,
			anonNøkkel,
			token,
			`epost_utboks?ordre_id=eq.${fixtureOrdre.id}&select=ordre_id,type,mottaker,emne,adapter_status`,
		);
		apiEvidens.utboks_etter_forste_trigger = {
			endepunkt: `GET ${apiUrl}/rest/v1/epost_utboks?ordre_id=eq.${fixtureOrdre.id}`,
			status: rest1.status,
			body: rest1.data,
		};
		kjør(
			logg(
				"rB",
				utfall1.slag === "sendt" &&
					utfall1.mottaker === KARI &&
					utboksPg.rows.length === 1 &&
					rad.type === "ordrebekreftelse" &&
					rad.bruker_id === kariBruker.id &&
					rad.mottaker === KARI &&
					rad.adapter_status === "simulert_lagret" &&
					rad.innhold_tekst.includes("Frivillig avrunding") &&
					rad.innhold_tekst.includes(`Selges av ${parti1.produsent_navn}`) &&
					rest1.status === 200 &&
					Array.isArray(rest1.data) &&
					rest1.data.length === 1 &&
					rest1.data[0].mottaker === KARI,
				"(rB1) skjermens utlosVarigMedium → core sendOrdrebekreftelse: epost_utboks-rad i pg (mottaker/type/adapter_status/innhold m/avrunding og «Selges av») + rått PostgREST-svar == raden",
				`utfall=${utfall1.slag} til ${utfall1.mottaker}; pg-rad type=${rad && rad.type}, adapter=${rad && rad.adapter_status}; REST ${rest1.status} rader=${rest1.data && rest1.data.length}; total i melding: ${rad && rad.innhold_tekst.includes("Totalt betalt") ? "ja" : "NEI"}`,
			),
		);

		// Gjentatt trigger: unik-vakten (0029) — fortsatt NØYAKTIG én rad.
		const utfall2 = await rigg.skjerm.utlosVarigMedium(mobil, fixtureOrdre.id);
		const antallEtter = (
			await pg.query(
				"select count(*)::int n from epost_utboks where ordre_id = $1",
				[fixtureOrdre.id],
			)
		).rows[0].n;
		// RLS: oles token ser ALDRI karis bekreftelse.
		const oleToken = (await ole.auth.getSession()).data.session.access_token;
		const restOle = await raaRest(
			apiUrl,
			anonNøkkel,
			oleToken,
			`epost_utboks?ordre_id=eq.${fixtureOrdre.id}&select=id`,
		);
		apiEvidens.utboks_for_ole = {
			endepunkt: `GET ${apiUrl}/rest/v1/epost_utboks?ordre_id=eq.${fixtureOrdre.id} (ole)`,
			status: restOle.status,
			body: restOle.data,
		};
		kjør(
			logg(
				"rB",
				utfall2.slag === "allerede_sendt" &&
					utfall2.mottaker === KARI &&
					antallEtter === 1 &&
					restOle.status === 200 &&
					Array.isArray(restOle.data) &&
					restOle.data.length === 0,
				"(rB2) gjentatt trigger er idempotent (allerede_sendt, fortsatt ÉN rad — unik-vakt 0029); ole ser 0 rader (RLS)",
				`utfall2=${utfall2.slag}; pg-rader=${antallEtter}; ole REST ${restOle.status} rader=${restOle.data && restOle.data.length}`,
			),
		);

		// ============================================================
		// (v) VISUELL — markup fra TS-kilden med EKTE data, beholdes
		// ============================================================
		const markup = visning
			? renderToStaticMarkup(
					lagEl(
						"div",
						null,
						lagEl(rigg.skjerm.StatusMerke, { status: visning.status }),
						lagEl(rigg.skjerm.StatusStige, {
							status: visning.status,
							leveringsvalg: visning.leveringsvalg,
						}),
						visning.varer.map((v) =>
							lagEl(rigg.skjerm.VareRad, {
								key: v.linjeId,
								vare: v,
								onSpor: () => {},
							}),
						),
						lagEl(rigg.skjerm.BetalingsOversikt, {
							totaler: visning.totaler,
							betaling: visning.betaling,
						}),
						lagEl(rigg.skjerm.VarigMediumKort, { visning: utfall1 }),
						lagEl(rigg.skjerm.HenteQrSeksjon, {
							varer: visning.varer,
							onAapneSporing: () => {},
						}),
					),
				)
			: "";
		fs.mkdirSync(ARGUS, { recursive: true });
		fs.writeFileSync(
			path.join(ARGUS, "api-svar-MOB-T13.json"),
			JSON.stringify(apiEvidens, null, 2),
		);
		const avrundTekst = rigg.coreFormat.kronerDesimal(avrundOre / 100);
		const html = `<!doctype html><html lang="no"><head><meta charset="utf-8">
<title>MOB-T13 — visuell verifisering (rendret fra TS-kilden)</title>
<style>body{font-family:-apple-system,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#222}
section{border:1px solid #ddd;border-radius:8px;padding:16px;margin:16px 0}
pre{background:#f6f6f4;padding:12px;border-radius:6px;overflow:auto;font-size:12px}</style></head><body>
<h1>MOB-T13 — ordreside: status + linjer m/selger + totaler + varig medium + QR (react-native-web-render)</h1>
<p>Data er FAKTISKE rader fra lokal Supabase: ordre <code>${fixtureOrdre.id}</code>
(betalt, henting «${HENTEPUNKT}», brutto ${bruttoTekst} hvorav ${avrundTekst}
frivillig avrunding) med 2 varelinjer og epost_utboks-bekreftelsen.</p>
<section><h2>Ordresiden — status-stige, varelinjer, betaling, varig medium, QR</h2>
${markup}</section>
<section><h2>Rått PostgREST-svar (E2 — utboksen etter trigger ×1; ole ser 0)</h2>
<pre>${JSON.stringify(apiEvidens, null, 2)}</pre></section>
</body></html>`;
		fs.writeFileSync(path.join(ARGUS, "visuell-MOB-T13.html"), html);
		kjør(
			logg(
				"v",
				markup.includes("Betalt") &&
					markup.includes("Vipps-betaling bekreftet.") &&
					markup.includes(parti1.navn) &&
					markup.includes(`Selges av ${parti1.produsent_navn}`) &&
					markup.includes(bruttoTekst) &&
					markup.includes("Frivillig avrunding — uavkortet til stiftelsen") &&
					markup.includes(avrundTekst) &&
					// Ærlig simulert-merking: adapteret er simulert (WEB-T43) — UI-en
					// skal si «arkivert … simulert», ALDRI «sendt på e-post».
					markup.includes("arkivert komplett for e-postutsending") &&
					markup.includes("simulert") &&
					!markup.includes("er sendt på e-post") &&
					markup.includes(KARI) &&
					markup.includes("QR ved henting") &&
					markup.includes('data-testid="qr-kode"') &&
					markup.includes(parti1.sporings_id),
				"(v) visuell markup skrevet (.argus/visuell-MOB-T13.html): status-stige, «Selges av» per linje, totaler m/EGEN avrundingslinje, varig medium-status, QR-element m/sporings-ID",
				`render inneholder «Betalt», «${parti1.navn}», «Selges av ${parti1.produsent_navn}», ${bruttoTekst}, avrunding ${avrundTekst}, ${KARI}, qr-kode + ${parti1.sporings_id.slice(0, 12)}…`,
			),
		);

		await mobil.auth.signOut();
		await ole.auth.signOut();
	} catch (e) {
		kjør(logg("r", false, "(r) runtime-flyt", e.message));
	} finally {
		// ---------- opprydding (alltid) ----------
		try {
			await pg.query("delete from epost_utboks where ordre_id = $1", [
				fixtureOrdre.id,
			]);
			await pg.query("delete from betaling where ordre_id = $1", [
				fixtureOrdre.id,
			]);
			await pg.query("delete from ordrelinje where ordre_id = $1", [
				fixtureOrdre.id,
			]);
			await pg.query("delete from ordre where id = $1", [fixtureOrdre.id]);
			await pg.query("delete from kurv where id = $1", [fixtureKurv]);
			const rester = (
				await pg.query(
					"select (select count(*) from ordre where id = $1) + (select count(*) from epost_utboks where ordre_id = $1) + (select count(*) from kurv where id = $2) as n",
					[fixtureOrdre.id, fixtureKurv],
				)
			).rows[0].n;
			kjør(
				logg(
					"r",
					Number(rester) === 0,
					"(r) opprydding: fixture-ordre/-kurv/-betaling/-utboks slettet",
					`gjenværende rader=${rester}`,
				),
			);
		} catch (e) {
			kjør(logg("r", false, "(r) opprydding", e.message));
		}
		await pg.end();
	}

	// (t) tsc --noEmit i begge skall som berøres av core-promoteringen.
	for (const [navn, katalog] of [
		["apps/mobil", MOBIL],
		["apps/web", WEB],
	]) {
		const r = spawnSync("pnpm", ["exec", "tsc", "--noEmit"], {
			cwd: katalog,
			encoding: "utf8",
			env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
			maxBuffer: 64 * 1024 * 1024,
			timeout: 10 * 60 * 1000,
		});
		kjør(
			logg(
				"t",
				r.status === 0,
				`(t) tsc --noEmit ${navn}`,
				r.status === 0
					? "typesjekk uten feil"
					: ((r.stdout || "") + (r.stderr || "")).slice(-1200),
			),
		);
	}

	fs.rmSync(TMP, { recursive: true, force: true });
	console.log("");
	console.log(
		`verify-MOB-T13: ${alleOk ? "ALLE KRAV PASSERTE" : "FEIL"} — ` +
			resultater.map((x) => `${x.klasse}:${x.ok ? "PASS" : "FAIL"}`).join(" "),
	);
	process.exit(alleOk ? 0 : 1);
})().catch((e) => {
	console.error("verify-MOB-T13: uventet feil:", e);
	process.exit(1);
});
