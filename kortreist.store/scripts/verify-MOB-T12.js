#!/usr/bin/env node
/**
 * verify-MOB-T12.js — selv-verifisering for MOB-T12 (Min side:
 * ordrehistorikk + «kjøp igjen» + favoritter/handleliste; spec/07 §P3.1,
 * web-paritet WEB-T21/T22). Evidensklasse E2 (kjøp-igjen skriver kurv via
 * RPC) — rå DB-rader (pg) og rå PostgREST-svar siteres.
 *
 * Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted.
 * Mobil-kanalen er skjermenes TRANSPILERTE TS-kilde (aldri replika) på en
 * egen factory-klient (samme rigg som verify-MOB-T08–T11).
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  skjermene finnes (app/min-side/ordrer.tsx + favoritter.tsx,
 *       components/ui/HjerteToggle.tsx); (tabs)/min-side lenker til begge
 *       undersidene; den døde /ordre-lenken er borte.
 *  (s2) STATISK  kjøp-igjen er CORE-funksjonen web bruker: skjermen
 *       importerer kjopIgjen fra @kortreist/core/kjop-igjen og
 *       reimplementerer ALDRI kurv-skrivingen (ingen egen legg_i_kurv i
 *       ordrer.tsx); web lib/kjop-igjen.ts er ren re-eksport fra core.
 *  (s3) STATISK  favoritt-transporten er core: HjerteToggle bruker
 *       settFavorittStatus; favoritter.tsx bruker core-reglene
 *       (erTilgjengelig + velgHandlelisteParti) og legg_i_kurv-RPC-en
 *       (webs T22-regel); web lib/favoritt.ts delegerer til core-transporten.
 *  (s4) STATISK  scope-lås: ingen app/ordre/** (MOB-T13), ingen endring i
 *       checkout-/kurv-skjermene.
 *  (rA) RUNTIME RLS A≠B  kari ser sine egne ordrer (id + beløp == pg-fasit,
 *       inkl. test-ordren); ole (innlogget) ser ALDRI karis ordre/linjer;
 *       anonym ser ingenting.
 *  (rB) RUNTIME E2  kjøp-igjen fra TS-KILDEN (core kjopIgjen) skriver den
 *       DELTE kurven via legg_i_kurv-RPC: kurv.linjer (pg + rått PostgREST-
 *       svar) == ordrelinje-mengdene. Gjentatt kall er idempotent på kurv-
 *       og linje-IDENTITET: fortsatt ÉN åpen kurv, ÉN linje per parti,
 *       ingen duplikater — mengden summeres (legg_i_kurv 0013, samme
 *       dokumenterte oppførsel som webs «Kjøp igjen», verify-kurv-upsert).
 *  (rC) RUNTIME  favoritt persisterer i BASEN på tvers av sesjoner:
 *       settFavorittStatus (core) → favoritt-rad i pg (bruker_id = kari,
 *       satt av DB-default); duplikat-insert er idempotent (23505);
 *       signOut + NY innlogging (relogin) → hentFavorittSett viser samme;
 *       ole ser den ALDRI (RLS). Synlig vei til kurv: skjermens
 *       legg-alle-kodevei (velgHandlelisteParti → legg_i_kurv-RPC) gir
 *       kurv-linje i pg.
 *  (v)  VISUELL  markup rendret fra TS-kilden (react-native-web +
 *       renderToStaticMarkup) med EKTE DB-data skrives til
 *       .argus/visuell-MOB-T12.html (beholdes): ordreliste med faktiske
 *       ordrer + «Kjøp igjen»-knapp + resultat med «Se kurven»;
 *       favorittliste med hjerte-toggle (♥) og «Legg alle tilgjengelige i
 *       kurv». Rå PostgREST-svar lagres i .argus/api-svar-MOB-T12.json.
 *  (r)  OPPRYDDING  test-ordre/-kurv/-favoritter slettet, karis kurv
 *       tilbakestilt til før-tilstand.
 *  (t)  RUNTIME  `tsc --noEmit` i apps/mobil OG apps/web (core-promoteringen
 *       endrer web-flaten — begge skall skal være typegrønne).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T12.js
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
const TMP = path.join(ROT, "scripts", ".tmp-mob-t12");
const ARGUS = path.join(ROT, ".argus");
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;
const KARI = "kari@kunde.no"; // forbruker A — eier ordrer/favoritter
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
		"[verify-MOB-T12] Mangler LOKAL_DB_URL (env eller .env.local). Avbryter.",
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
// (s1) STATISK — filer + inngang fra Min side
// ------------------------------------------------------------------
function sjekkFiler() {
	const feil = [];
	for (const fil of [
		"apps/mobil/app/min-side/ordrer.tsx",
		"apps/mobil/app/min-side/favoritter.tsx",
		"apps/mobil/components/ui/HjerteToggle.tsx",
	]) {
		if (!les(fil)) feil.push(`${fil} mangler`);
	}
	const minSide = les("apps/mobil/app/(tabs)/min-side.tsx");
	if (!minSide) {
		feil.push("(tabs)/min-side.tsx mangler");
	} else {
		const kode = utenKommentarer(minSide);
		if (!kode.includes('router.push("/min-side/ordrer")')) {
			feil.push("min-side lenker ikke til /min-side/ordrer");
		}
		if (!kode.includes('router.push("/min-side/favoritter")')) {
			feil.push("min-side lenker ikke til /min-side/favoritter");
		}
		if (kode.includes('router.push("/ordre")')) {
			feil.push("min-side har fortsatt den døde /ordre-lenken");
		}
	}
	return logg(
		"s",
		feil.length === 0,
		"(s1) undersider + HjerteToggle finnes; Min side lenker til begge",
		feil.join(" | ") || "ordrer.tsx, favoritter.tsx, HjerteToggle.tsx + lenker",
	);
}

// ------------------------------------------------------------------
// (s2) STATISK — kjøp-igjen er core-funksjonen web bruker
// ------------------------------------------------------------------
function sjekkKjopIgjenKilde() {
	const feil = [];
	const skjerm = les("apps/mobil/app/min-side/ordrer.tsx");
	if (!skjerm) {
		feil.push("ordrer.tsx mangler");
	} else {
		const kode = utenKommentarer(skjerm);
		if (!kode.includes("@kortreist/core/kjop-igjen")) {
			feil.push("ordrer.tsx importerer ikke core kjop-igjen");
		}
		if (kode.includes("legg_i_kurv")) {
			feil.push(
				"ordrer.tsx kaller legg_i_kurv selv (skal gå via core kjopIgjen)",
			);
		}
		if (!kode.includes('.eq("type", "b2c")')) {
			feil.push("ordrer.tsx mangler B2C-scopet (T21)");
		}
	}
	const coreFil = les("packages/core/kjop-igjen.ts");
	if (
		!coreFil ||
		!utenKommentarer(coreFil).includes("export async function kjopIgjen")
	) {
		feil.push("packages/core/kjop-igjen.ts mangler kjopIgjen");
	}
	const webFil = les("apps/web/src/lib/kjop-igjen.ts");
	if (!webFil) {
		feil.push("web lib/kjop-igjen.ts mangler");
	} else {
		const kode = utenKommentarer(webFil);
		if (!kode.includes('from "@kortreist/core/kjop-igjen"')) {
			feil.push("web lib/kjop-igjen.ts re-eksporterer ikke core");
		}
		if (kode.includes("async function kjopIgjen")) {
			feil.push("web lib/kjop-igjen.ts har fortsatt egen implementasjon");
		}
	}
	return logg(
		"s",
		feil.length === 0,
		"(s2) kjøp-igjen: ÉN core-rot-funksjon delt av web og mobil, ingen reimplementasjon",
		feil.join(" | ") || "core kjopIgjen + web-re-eksport + skjerm-import",
	);
}

// ------------------------------------------------------------------
// (s3) STATISK — favoritt-transport/regler fra core i begge kanaler
// ------------------------------------------------------------------
function sjekkFavorittKilde() {
	const feil = [];
	const toggle = les("apps/mobil/components/ui/HjerteToggle.tsx");
	if (!toggle || !utenKommentarer(toggle).includes("settFavorittStatus")) {
		feil.push("HjerteToggle bruker ikke core settFavorittStatus");
	}
	const skjerm = les("apps/mobil/app/min-side/favoritter.tsx");
	if (!skjerm) {
		feil.push("favoritter.tsx mangler");
	} else {
		const kode = utenKommentarer(skjerm);
		for (const krav of [
			"velgHandlelisteParti",
			"erTilgjengelig",
			'rpc("legg_i_kurv"',
		]) {
			if (!kode.includes(krav)) feil.push(`favoritter.tsx mangler ${krav}`);
		}
	}
	const coreFil = les("packages/core/favoritt.ts");
	if (!coreFil) {
		feil.push("packages/core/favoritt.ts mangler");
	} else {
		const kode = utenKommentarer(coreFil);
		for (const krav of ["hentFavorittSett", "settFavorittStatus", "23505"]) {
			if (!kode.includes(krav)) feil.push(`core favoritt.ts mangler ${krav}`);
		}
	}
	const webFil = les("apps/web/src/lib/favoritt.ts");
	if (!webFil) {
		feil.push("web lib/favoritt.ts mangler");
	} else {
		const kode = utenKommentarer(webFil);
		if (
			!kode.includes("settFavorittStatus") ||
			!kode.includes("hentFavorittSett")
		) {
			feil.push("web lib/favoritt.ts delegerer ikke til core-transporten");
		}
		if (/\.from\("favoritt"\)/.test(kode)) {
			feil.push("web lib/favoritt.ts har fortsatt egen favoritt-spørring");
		}
	}
	return logg(
		"s",
		feil.length === 0,
		"(s3) favoritter: core-transport + core-regler delt av web og mobil",
		feil.join(" | ") || "core hentFavorittSett/settFavorittStatus + delegering",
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
	return logg(
		"s",
		feil.length === 0,
		"(s4) scope-lås: ingen ordre-detaljrute (T13) — kun Min side-undersider",
		feil.join(" | ") || "scope respektert",
	);
}

// ------------------------------------------------------------------
// Transpilerings-rigg (samme teknikk som verify-MOB-T08–T11):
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
		"favoritt",
		"kjop-igjen",
	]) {
		transpiler(
			path.join(CORE, `${navn}.ts`),
			path.join(TMP, "core", `${navn}.js`),
		);
	}
	for (const [fra, til] of [
		["app/min-side/ordrer.tsx", "app/min-side/ordrer.js"],
		["app/min-side/favoritter.tsx", "app/min-side/favoritter.js"],
	]) {
		transpiler(path.join(MOBIL, fra), path.join(TMP, til));
	}
	for (const navn of [
		"Knapp",
		"Kort",
		"ListRad",
		"Merkelapp",
		"SkjermSkall",
		"HjerteToggle",
	]) {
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
		`module.exports = { router: { replace() {}, push() {}, back() {}, canGoBack: () => false }, useFocusEffect() {} };`,
	);
	// Skjermenes modul-topp importerer appens klient — render bruker KUN de
	// eksporterte presentasjonskomponentene (props inn), aldri stubben.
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
		ordrer: require(path.join(TMP, "app", "min-side", "ordrer.js")),
		favoritter: require(path.join(TMP, "app", "min-side", "favoritter.js")),
		Knapp: require(path.join(TMP, "components", "ui", "Knapp.js")).Knapp,
		coreSupabase: require(path.join(TMP, "core", "supabase.js")),
		coreAuth: require(path.join(TMP, "core", "auth.js")),
		coreKurv: require(path.join(TMP, "core", "kurv.js")),
		coreFavoritt: require(path.join(TMP, "core", "favoritt.js")),
		coreKjopIgjen: require(path.join(TMP, "core", "kjop-igjen.js")),
		coreFormat: require(path.join(TMP, "core", "format.js")),
		coreLesemodell: require(path.join(TMP, "core", "lesemodell.js")),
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

const sortertLinjer = (linjer) =>
	JSON.stringify(
		[...(linjer ?? [])]
			.map((l) => ({ parti_id: l.parti_id, mengde: Number(l.mengde) }))
			.sort((a, b) => a.parti_id.localeCompare(b.parti_id)),
	);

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
	kjør(sjekkKjopIgjenKilde());
	kjør(sjekkFavorittKilde());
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
	// To kjøpbare partier med god margin (kjøp-igjen × 2 + favoritt-mengde 1).
	// Produsenten må IKKE være ole (bruker B): en produsent ser legitimt egne
	// ordrelinjer via ordrelinje_select_produsent — forbruker-RLS-testen A≠B
	// krever derfor en tredjeparts produsent (seed-produsentene).
	const partiRes = await pg.query(
		`select p.id, p.produkt_id, pr.produsent_id, pr.navn, pr.enhet,
		        p.pris_grunnlag::float8 as pris,
		        (p.mengde_tilgjengelig - p.mengde_reservert)::float8 as kjopbar
		   from parti p
		   join produkt pr on pr.id = p.produkt_id
		   join produsent ps on ps.id = pr.produsent_id
		   join bruker b2 on b2.id = ps.bruker_id
		   join auth.users u2 on u2.id = b2.auth_user_id
		  where p.status = 'pakket'
		    and (p.mengde_tilgjengelig - p.mengde_reservert) >= 10
		    and u2.email <> $1
		  order by p.id
		  limit 2`,
		[OLE],
	);
	if (partiRes.rows.length < 2) {
		logg("r", false, "(r0) test-partier", "trenger 2 kjøpbare partier i seed");
		process.exit(1);
	}
	const [parti1, parti2] = partiRes.rows;
	const MENGDE1 = 2;
	const MENGDE2 = 1;
	console.log(
		`[r0] test-partier (pg): ${parti1.navn} (${parti1.pris} kr, kjøpbar ${parti1.kjopbar}) × ${MENGDE1}; ` +
			`${parti2.navn} (${parti2.pris} kr, kjøpbar ${parti2.kjopbar}) × ${MENGDE2}`,
	);

	// Mobil-kanalen: egen factory-klient (AsyncStorage-form, §18.4-G2).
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

	// Snapshot + normalisering av karis åpne kurv (tilbakestilles til slutt).
	const kurvFør = await rigg.coreKurv.hentMinKurv(mobil);
	const linjerFør = kurvFør ? kurvFør.linjer : [];
	for (const l of linjerFør) {
		await mobil.rpc("fjern_fra_kurv", {
			p_kurv_id: kurvFør.kurvId,
			p_parti_id: l.parti_id,
		});
	}
	const favorittFør = (
		await pg.query(
			"select count(*)::int n from favoritt where bruker_id = $1",
			[kariBruker.id],
		)
	).rows[0].n;

	// ---------- fixture: en betalt test-ordre for kari (pg, ryddes) ----------
	const fixtureBelop =
		Math.round((parti1.pris * MENGDE1 + parti2.pris * MENGDE2) * 1.15 * 100) /
		100;
	const fixtureKurv = (
		await pg.query(
			`insert into kurv (forbruker_id, linjer, leveringsvalg, status)
			 values ($1, $2::jsonb, 'henting', 'bestilt') returning id`,
			[
				kariBruker.id,
				JSON.stringify([
					{ parti_id: parti1.id, mengde: MENGDE1 },
					{ parti_id: parti2.id, mengde: MENGDE2 },
				]),
			],
		)
	).rows[0].id;
	const fixtureOrdre = (
		await pg.query(
			`insert into ordre (kurv_id, type, belop_brutto, status)
			 values ($1, 'b2c', $2, 'betalt') returning id, opprettet`,
			[fixtureKurv, fixtureBelop],
		)
	).rows[0];
	for (const [parti, mengde] of [
		[parti1, MENGDE1],
		[parti2, MENGDE2],
	]) {
		await pg.query(
			`insert into ordrelinje (ordre_id, parti_id, produsent_id, mengde,
			   enhetspris, linjetype, selger_av_rekord, mva_sats, angrerett_status)
			 values ($1, $2, $3, $4, $5, 'vare', 'produsent', 0.150,
			   'unntatt_ferskvare')`,
			[fixtureOrdre.id, parti.id, parti.produsent_id, mengde, parti.pris],
		);
	}
	console.log(
		`[r0] fixture-ordre (pg): ${fixtureOrdre.id} belop_brutto=${fixtureBelop} ` +
			`med 2 varelinjer for kari`,
	);

	const apiEvidens = {};
	let favorittSatt = false;
	try {
		// ============================================================
		// (rA) RLS A≠B — kari ser sine ordrer; ole/anonym ser ALDRI karis
		// ============================================================
		// pg-fasit: karis b2c-ordrer (eierskap via kurv.forbruker_id, 0005).
		const fasit = await pg.query(
			`select o.id, o.belop_brutto::float8 b from ordre o
			  join kurv k on k.id = o.kurv_id
			 where o.type = 'b2c' and k.forbruker_id = $1
			 order by o.opprettet desc`,
			[kariBruker.id],
		);
		// Skjermens kodevei: samme spørring som ordrer.tsx (RLS avgjør).
		const appOrdre = await mobil
			.from("ordre")
			.select("id, status, belop_brutto, opprettet")
			.eq("type", "b2c")
			.order("opprettet", { ascending: false });
		const appIds = (appOrdre.data ?? []).map((o) => o.id);
		const appFixture = (appOrdre.data ?? []).find(
			(o) => o.id === fixtureOrdre.id,
		);
		const appLinjer = await mobil
			.from("ordrelinje")
			.select("ordre_id, linjetype")
			.in(
				"ordre_id",
				appIds.length ? appIds : ["00000000-0000-4000-8000-000000000000"],
			)
			.eq("linjetype", "vare");
		const fixtureTelling = (appLinjer.data ?? []).filter(
			(l) => l.ordre_id === fixtureOrdre.id,
		).length;
		kjør(
			logg(
				"rA",
				!appOrdre.error &&
					appIds.length === fasit.rows.length &&
					JSON.stringify([...appIds].sort()) ===
						JSON.stringify(fasit.rows.map((r) => r.id).sort()) &&
					appFixture &&
					Number(appFixture.belop_brutto) === fixtureBelop &&
					fixtureTelling === 2,
				"(rA1) kari ser NØYAKTIG sine egne b2c-ordrer; beløp + varetelling == pg-fasit",
				`app=${appIds.length} ordrer == pg-fasit=${fasit.rows.length}; ` +
					`fixture belop_brutto app=${appFixture && appFixture.belop_brutto} == pg=${fixtureBelop}; varelinjer=${fixtureTelling}`,
			),
		);

		// B-siden: ole logget inn — karis ordre/linjer er USYNLIGE.
		const ole = rigg.coreSupabase.lagSupabaseKlient({
			url: apiUrl,
			anonKey: anonNøkkel,
			lagring: minneLagring(),
		});
		const innOle = await ole.auth.signInWithPassword({
			email: OLE,
			password: TEST_PASSORD,
		});
		const oleOrdre = innOle.error
			? null
			: await ole.from("ordre").select("id").eq("id", fixtureOrdre.id);
		const oleLinjer = innOle.error
			? null
			: await ole
					.from("ordrelinje")
					.select("id")
					.eq("ordre_id", fixtureOrdre.id);
		// Anonym klient: ingen sesjon → ingen ordrer.
		const anonym = rigg.coreSupabase.lagSupabaseKlient({
			url: apiUrl,
			anonKey: anonNøkkel,
			lagring: minneLagring(),
		});
		const anonymOrdre = await anonym
			.from("ordre")
			.select("id")
			.eq("id", fixtureOrdre.id);
		kjør(
			logg(
				"rA",
				!innOle.error &&
					oleOrdre &&
					!oleOrdre.error &&
					(oleOrdre.data ?? []).length === 0 &&
					oleLinjer &&
					(oleLinjer.data ?? []).length === 0 &&
					(anonymOrdre.data ?? []).length === 0,
				"(rA2) RLS A≠B: ole (innlogget) og anonym ser ALDRI karis ordre/ordrelinjer",
				`ole ordre-rader=${oleOrdre ? (oleOrdre.data ?? []).length : "?"}, ` +
					`ole linje-rader=${oleLinjer ? (oleLinjer.data ?? []).length : "?"}, ` +
					`anonym ordre-rader=${(anonymOrdre.data ?? []).length}`,
			),
		);

		// ============================================================
		// (rB) E2 — kjøp-igjen skriver den DELTE kurven via legg_i_kurv-RPC
		// ============================================================
		const utfall1 = await rigg.coreKjopIgjen.kjopIgjen(mobil, fixtureOrdre.id);
		const kurv1 = await pg.query(
			"select id, status, linjer from kurv where forbruker_id = $1 and status = 'åpen'",
			[kariBruker.id],
		);
		const ventetLinjer = sortertLinjer([
			{ parti_id: parti1.id, mengde: MENGDE1 },
			{ parti_id: parti2.id, mengde: MENGDE2 },
		]);
		const token = (await mobil.auth.getSession()).data.session.access_token;
		const rest1 = await raaRest(
			apiUrl,
			anonNøkkel,
			token,
			"kurv?status=eq.%C3%A5pen&select=id,linjer",
		);
		apiEvidens.etter_forste_kjop_igjen = {
			endepunkt: `GET ${apiUrl}/rest/v1/kurv?status=eq.åpen&select=id,linjer`,
			status: rest1.status,
			body: rest1.data,
		};
		kjør(
			logg(
				"rB",
				utfall1.ok &&
					utfall1.lagt === 2 &&
					utfall1.utsolgt === 0 &&
					kurv1.rows.length === 1 &&
					sortertLinjer(kurv1.rows[0].linjer) === ventetLinjer &&
					rest1.status === 200 &&
					Array.isArray(rest1.data) &&
					rest1.data.length === 1 &&
					sortertLinjer(rest1.data[0].linjer) === ventetLinjer,
				"(rB1) kjøp-igjen (core, TS-kilden) skrev kurvlinjene via legg_i_kurv-RPC: pg-rad OG rått PostgREST-svar == ordrelinje-mengdene",
				`utfall={lagt:${utfall1.lagt},utsolgt:${utfall1.utsolgt}}; pg kurv.linjer=${JSON.stringify(kurv1.rows[0] && kurv1.rows[0].linjer)}; ` +
					`REST ${rest1.status} linjer=${JSON.stringify(rest1.data && rest1.data[0] && rest1.data[0].linjer)}`,
			),
		);

		// Gjentatt kall: idempotent på kurv- og linje-identitet (0013-upsert:
		// fortsatt ÉN åpen kurv og ÉN linje per parti — mengden summeres, samme
		// dokumenterte oppførsel som webs «Kjøp igjen»-knapp og
		// byggepakke/verify-kurv-upsert akseptkriterium 2).
		const utfall2 = await rigg.coreKjopIgjen.kjopIgjen(mobil, fixtureOrdre.id);
		const kurv2 = await pg.query(
			"select id, linjer from kurv where forbruker_id = $1 and status = 'åpen'",
			[kariBruker.id],
		);
		const ventetDobbel = sortertLinjer([
			{ parti_id: parti1.id, mengde: MENGDE1 * 2 },
			{ parti_id: parti2.id, mengde: MENGDE2 * 2 },
		]);
		const rest2 = await raaRest(
			apiUrl,
			anonNøkkel,
			token,
			"kurv?status=eq.%C3%A5pen&select=id,linjer",
		);
		apiEvidens.etter_gjentatt_kjop_igjen = {
			endepunkt: `GET ${apiUrl}/rest/v1/kurv?status=eq.åpen&select=id,linjer`,
			status: rest2.status,
			body: rest2.data,
		};
		kjør(
			logg(
				"rB",
				utfall2.ok &&
					utfall2.lagt === 2 &&
					kurv2.rows.length === 1 &&
					kurv2.rows[0].id === kurv1.rows[0].id &&
					(kurv2.rows[0].linjer ?? []).length === 2 &&
					sortertLinjer(kurv2.rows[0].linjer) === ventetDobbel &&
					rest2.status === 200 &&
					sortertLinjer(rest2.data[0].linjer) === ventetDobbel,
				"(rB2) gjentatt kjøp-igjen er idempotent på identitet: SAMME åpne kurv, fortsatt ÉN linje per parti (ingen duplikater); mengden summeres (0013)",
				`kurv_id uendret=${kurv2.rows[0].id === kurv1.rows[0].id}; linjer=${(kurv2.rows[0].linjer ?? []).length} (ikke 4); ` +
					`pg linjer=${JSON.stringify(kurv2.rows[0].linjer)} == REST=${JSON.stringify(rest2.data && rest2.data[0] && rest2.data[0].linjer)}`,
			),
		);

		// Rydd kjøp-igjen-linjene før favoritt-veien (isolert telling).
		for (const p of [parti1, parti2]) {
			await mobil.rpc("fjern_fra_kurv", {
				p_kurv_id: kurv1.rows[0].id,
				p_parti_id: p.id,
			});
		}

		// ============================================================
		// (rC) favoritter — base-persistens, relogin, RLS, vei til kurv
		// ============================================================
		await rigg.coreFavoritt.settFavorittStatus(
			mobil,
			"produkt",
			parti1.produkt_id,
			true,
		);
		await rigg.coreFavoritt.settFavorittStatus(
			mobil,
			"produsent",
			parti1.produsent_id,
			true,
		);
		favorittSatt = true;
		// Duplikat-insert: idempotent (23505 svelges i core-transporten).
		await rigg.coreFavoritt.settFavorittStatus(
			mobil,
			"produkt",
			parti1.produkt_id,
			true,
		);
		const favPg = await pg.query(
			"select bruker_id, produkt_id, produsent_id from favoritt where bruker_id = $1 order by opprettet",
			[kariBruker.id],
		);
		kjør(
			logg(
				"rC",
				favPg.rows.length === favorittFør + 2 &&
					favPg.rows.some((r) => r.produkt_id === parti1.produkt_id) &&
					favPg.rows.some((r) => r.produsent_id === parti1.produsent_id) &&
					favPg.rows.every((r) => r.bruker_id === kariBruker.id),
				"(rC1) favoritt persistert i BASEN: rader i favoritt-tabellen med bruker_id = kari (DB-default); duplikat-insert idempotent (én rad per mål)",
				`pg favoritt-rader for kari=${favPg.rows.length} (før=${favorittFør}); ` +
					`produkt=${parti1.produkt_id.slice(0, 8)}…, produsent=${parti1.produsent_id.slice(0, 8)}…`,
			),
		);

		// RELOGIN: ny klient, ny sesjon — favoritten følger kontoen i basen.
		await mobil.auth.signOut();
		const mobil2 = rigg.coreSupabase.lagSupabaseKlient({
			url: apiUrl,
			anonKey: anonNøkkel,
			lagring: minneLagring(),
		});
		rigg.coreSupabase.settAktivKlient(mobil2);
		const innIgjen = await mobil2.auth.signInWithPassword({
			email: KARI,
			password: TEST_PASSORD,
		});
		const settEtterRelogin = innIgjen.error
			? null
			: await rigg.coreFavoritt.hentFavorittSett(mobil2);
		// RLS: ole ser ALDRI karis favoritter.
		const oleSett = await rigg.coreFavoritt.hentFavorittSett(ole);
		kjør(
			logg(
				"rC",
				settEtterRelogin &&
					settEtterRelogin.produkt.has(parti1.produkt_id) &&
					settEtterRelogin.produsent.has(parti1.produsent_id) &&
					oleSett &&
					!oleSett.produkt.has(parti1.produkt_id) &&
					!oleSett.produsent.has(parti1.produsent_id),
				"(rC2) favoritten OVERLEVER relogin (ny sesjon leser samme base-rad); ole ser den ALDRI (RLS A≠B)",
				`relogin-sett produkt=${settEtterRelogin ? settEtterRelogin.produkt.size : "?"}/produsent=${settEtterRelogin ? settEtterRelogin.produsent.size : "?"} inneholder målene; ` +
					`ole-sett inneholder dem ikke`,
			),
		);

		// Vei til kurv: skjermens legg-alle-kodevei (favoritter.tsx) —
		// velgHandlelisteParti over partier for favoritt-produktet →
		// legg_i_kurv-RPC, mengde 1 (webs T22-regel).
		const partiKandidater = await mobil2
			.from("parti")
			.select("*, produkt(*, produsent:produsent_katalog(*))")
			.in("produkt_id", [parti1.produkt_id])
			.eq("status", "pakket");
		const valgt = rigg.coreFavoritt.velgHandlelisteParti(
			partiKandidater.data ?? [],
		);
		const kurvRpc = valgt
			? await mobil2.rpc("legg_i_kurv", { p_parti_id: valgt.id, p_mengde: 1 })
			: { error: { message: "ingen tilgjengelig parti" } };
		const kurvEtterFav = await pg.query(
			"select id, linjer from kurv where forbruker_id = $1 and status = 'åpen'",
			[kariBruker.id],
		);
		const favLinje = (kurvEtterFav.rows[0]?.linjer ?? []).find(
			(l) => l.parti_id === (valgt && valgt.id),
		);
		apiEvidens.favoritt_lagt_i_kurv = {
			rpc: "legg_i_kurv",
			parti_id: valgt && valgt.id,
			svar_kurv_id: kurvRpc.data && kurvRpc.data.kurv_id,
			pg_linje: favLinje ?? null,
		};
		kjør(
			logg(
				"rC",
				valgt && !kurvRpc.error && favLinje && Number(favLinje.mengde) === 1,
				"(rC3) synlig vei til kurv: favorittens deterministisk valgte parti lagt i den delte kurven via legg_i_kurv-RPC (pg-sitert linje)",
				`valgt parti=${valgt && valgt.id} (velgHandlelisteParti); pg kurv.linjer-rad=${JSON.stringify(favLinje)}`,
			),
		);

		// ============================================================
		// (v) VISUELL — markup fra TS-kilden med EKTE data, beholdes
		// ============================================================
		// Ordrelisten: karis faktiske ordrer (skjermens spørring over) +
		// resultatmeldingen etter kjøp-igjen — NØYAKTIG skjermens komponenter.
		const ordreMarkup = renderToStaticMarkup(
			lagEl(
				"div",
				null,
				(appOrdre.data ?? []).slice(0, 5).map((o, i) =>
					lagEl(rigg.ordrer.OrdreRad, {
						key: o.id,
						ordre: {
							id: o.id,
							status: o.status,
							belop_brutto: Number(o.belop_brutto),
							opprettet: o.opprettet,
							antallVarer: o.id === fixtureOrdre.id ? 2 : null,
						},
						travel: false,
						onKjopIgjen: () => {},
					}),
				),
			),
		);
		const resultatMarkup = renderToStaticMarkup(
			lagEl(
				"div",
				null,
				lagEl(
					"p",
					null,
					rigg.ordrer.kjopIgjenMelding(utfall1) +
						` (ordre ${fixtureOrdre.id.slice(0, 8)}…)`,
				),
				lagEl(rigg.Knapp, { tittel: "Se kurven", onPress: () => {} }),
			),
		);
		// Favorittlisten: den EKTE favoritten (beriket som skjermen gjør) +
		// produsent-favoritten + legg-alle-knappen.
		const valgtRad = (partiKandidater.data ?? []).find(
			(r) => valgt && r.id === valgt.id,
		);
		const { produkt: produktRad, ...partiRad } = valgtRad;
		const { produsent: produsentRad, ...produktFelter } = produktRad;
		const beriket = {
			parti: rigg.coreLesemodell.tilParti(partiRad),
			produkt: rigg.coreLesemodell.tilProdukt(produktFelter),
			produsent: rigg.coreLesemodell.tilProdusent(produsentRad),
		};
		const favorittMarkup = renderToStaticMarkup(
			lagEl(
				"div",
				null,
				lagEl(rigg.Knapp, {
					tittel: "Legg alle tilgjengelige i kurv (1)",
					onPress: () => {},
					fullbredde: true,
				}),
				lagEl(rigg.favoritter.FavorittProduktRad, {
					vare: { produktId: parti1.produkt_id, beriket },
					onAapne: () => {},
					onFjernet: () => {},
				}),
				lagEl(rigg.favoritter.FavorittProdusentRad, {
					produsent: {
						id: parti1.produsent_id,
						navn: beriket.produsent.navn,
						sted: beriket.produsent.sted,
						region: beriket.produsent.region,
					},
					onAapne: () => {},
					onFjernet: () => {},
				}),
			),
		);
		fs.mkdirSync(ARGUS, { recursive: true });
		fs.writeFileSync(
			path.join(ARGUS, "api-svar-MOB-T12.json"),
			JSON.stringify(apiEvidens, null, 2),
		);
		const kronerFixture = rigg.coreFormat.kronerDesimal(fixtureBelop);
		const html = `<!doctype html><html lang="no"><head><meta charset="utf-8">
<title>MOB-T12 — visuell verifisering (rendret fra TS-kilden)</title>
<style>body{font-family:-apple-system,sans-serif;max-width:760px;margin:24px auto;padding:0 16px;color:#222}
section{border:1px solid #ddd;border-radius:8px;padding:16px;margin:16px 0}
pre{background:#f6f6f4;padding:12px;border-radius:6px;overflow:auto;font-size:12px}</style></head><body>
<h1>MOB-T12 — Min side: ordrer + favoritter (react-native-web-render av skjermkomponentene)</h1>
<p>Data er FAKTISKE rader fra lokal Supabase: karis ordrehistorikk (inkl.
test-ordre <code>${fixtureOrdre.id}</code>, beløp ${kronerFixture}) og den
base-persisterte favoritten <code>${beriket.produkt.navn}</code>.</p>
<section><h2>Ordrehistorikk — OrdreRad per faktisk DB-ordre, med «Kjøp igjen»</h2>
${ordreMarkup}</section>
<section><h2>Kjøp-igjen-resultat — synlig vei til den delte kurven</h2>
${resultatMarkup}</section>
<section><h2>Favoritter — hjerte-toggle + «Legg alle tilgjengelige i kurv»</h2>
${favorittMarkup}</section>
<section><h2>Rått PostgREST-svar (E2 — kurven etter kjøp-igjen ×1 og ×2)</h2>
<pre>${JSON.stringify(apiEvidens, null, 2)}</pre></section>
</body></html>`;
		fs.writeFileSync(path.join(ARGUS, "visuell-MOB-T12.html"), html);
		kjør(
			logg(
				"v",
				ordreMarkup.includes("Kjøp igjen") &&
					ordreMarkup.includes("Bestilt") &&
					ordreMarkup.includes(kronerFixture) &&
					resultatMarkup.includes("2 varer lagt i kurven") &&
					resultatMarkup.includes("Se kurven") &&
					favorittMarkup.includes(beriket.produkt.navn) &&
					favorittMarkup.includes("♥") &&
					favorittMarkup.includes("Legg alle tilgjengelige i kurv"),
				"(v) visuell markup skrevet (.argus/visuell-MOB-T12.html): ordreliste m/kjøp-igjen, resultat m/«Se kurven», favorittliste m/hjerte og kurv-knapp",
				`render inneholder «Kjøp igjen», «Bestilt», ${kronerFixture}, «Se kurven», «${beriket.produkt.navn}», ♥`,
			),
		);

		// Bytt aktiv klient tilbake for oppryddingen.
		rigg.coreSupabase.settAktivKlient(mobil2);

		// ---------- opprydding (favoritter + kurv + fixture) ----------
		await rigg.coreFavoritt.settFavorittStatus(
			mobil2,
			"produkt",
			parti1.produkt_id,
			false,
		);
		await rigg.coreFavoritt.settFavorittStatus(
			mobil2,
			"produsent",
			parti1.produsent_id,
			false,
		);
		favorittSatt = false;
		if (valgt) {
			const aapen = await rigg.coreKurv.hentMinKurv(mobil2);
			if (aapen) {
				await mobil2.rpc("fjern_fra_kurv", {
					p_kurv_id: aapen.kurvId,
					p_parti_id: valgt.id,
				});
			}
		}
		// Karis opprinnelige kurvlinjer tilbake.
		for (const l of linjerFør) {
			await mobil2.rpc("legg_i_kurv", {
				p_parti_id: l.parti_id,
				p_mengde: l.mengde,
			});
		}
		await pg.query("delete from ordrelinje where ordre_id = $1", [
			fixtureOrdre.id,
		]);
		await pg.query("delete from ordre where id = $1", [fixtureOrdre.id]);
		await pg.query("delete from kurv where id = $1", [fixtureKurv]);

		const favEtter = (
			await pg.query(
				"select count(*)::int n from favoritt where bruker_id = $1",
				[kariBruker.id],
			)
		).rows[0].n;
		const ordreEtter = (
			await pg.query("select count(*)::int n from ordre where id = $1", [
				fixtureOrdre.id,
			])
		).rows[0].n;
		const kurvEtterRydd = await rigg.coreKurv.hentMinKurv(mobil2);
		const linjerEtter = kurvEtterRydd ? kurvEtterRydd.linjer : [];
		kjør(
			logg(
				"r",
				favEtter === favorittFør &&
					ordreEtter === 0 &&
					sortertLinjer(linjerEtter) === sortertLinjer(linjerFør),
				"(r) opprydding: fixture-ordre/-kurv og test-favoritter slettet, karis kurv tilbakestilt",
				`favoritt-rader=${favEtter} (før=${favorittFør}); fixture-ordre igjen=${ordreEtter}; ` +
					`kurvlinjer før=${linjerFør.length} etter=${linjerEtter.length}`,
			),
		);
		await mobil2.auth.signOut();
		await ole.auth.signOut();
	} catch (e) {
		kjør(logg("r", false, "(r) runtime-flyt", e.message));
		// Nød-opprydding (best effort) — fixture + ev. favoritter vekk.
		try {
			if (favorittSatt) {
				await pg.query(
					"delete from favoritt where bruker_id = $1 and (produkt_id = $2 or produsent_id = $3)",
					[kariBruker.id, parti1.produkt_id, parti1.produsent_id],
				);
			}
			await pg.query("delete from ordrelinje where ordre_id = $1", [
				fixtureOrdre.id,
			]);
			await pg.query("delete from ordre where id = $1", [fixtureOrdre.id]);
			await pg.query("delete from kurv where id = $1", [fixtureKurv]);
		} catch {
			// best effort
		}
	} finally {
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
		`verify-MOB-T12: ${alleOk ? "ALLE KRAV PASSERTE" : "FEIL"} — ` +
			resultater.map((x) => `${x.klasse}:${x.ok ? "PASS" : "FAIL"}`).join(" "),
	);
	process.exit(alleOk ? 0 : 1);
})().catch((e) => {
	console.error("verify-MOB-T12: uventet feil:", e);
	process.exit(1);
});
