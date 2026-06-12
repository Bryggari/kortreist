#!/usr/bin/env node
/**
 * verify-MOB-T04.js — selv-verifisering for MOB-T04 (auth/RLS-paritet via
 * core-factory med AsyncStorage-adapter + agent-autorisasjons-krok).
 * Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri hosted.
 * Nøkler hentes runtime fra `supabase status` og logges ALDRI.
 *
 * Krav (ordre MOB-T04 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  core eksponerer FACTORY, ikke delt instans (kanon §18.4-G2):
 *       packages/core/supabase.ts har `lagSupabaseKlient(adapter)`, ingen
 *       `export const supabase`, ingen react-native-/AsyncStorage-import;
 *       core/auth.ts + core/jsonld.ts binder via hentAktivKlient (kall-tid).
 *  (s2) STATISK  mobil-skallet injiserer AsyncStorage-adapteren:
 *       apps/mobil/lib/supabase.ts importerer AsyncStorage, bygger adapter og
 *       kaller lagSupabaseKlient + settAktivKlient; lib/auth.ts re-eksporterer
 *       core/auth med side-effekt-import av ./supabase. Ingen mobil-fil
 *       utenfor lib/ kaller createClient selv.
 *  (s3) STATISK  (auth)-skjermene + min-side går samme kodevei: login bruker
 *       loggInn/hentSesjon, registrer bruker signUpMedEpost + settMinRolle
 *       (RPC sett_min_rolle) — alt fra lib/auth (re-eksport av core).
 *  (s4) STATISK  agent-krok uten overselling: packages/core/agent.ts
 *       deklarerer N1/N2/N3 + vilkår §6.x ordrett fra spec/07 §P12 merket
 *       [UTKAST — godkjent for bygg]; min-side leser nivåene/vilkårene fra
 *       core og sier eksplisitt at nøkkel-utstedelse IKKE er aktivert; ingen
 *       nøkkel-utstedelses-RPC eller agentnøkkel-lagring i mobil-treet.
 *  (r1) RUNTIME  innlogging via SAMME kodevei som appen: core/supabase.ts +
 *       core/auth.ts transpileres (repoets typescript, T26-mønster) og kjøres
 *       i Node; klient A og B opprettes via lagSupabaseKlient med
 *       AsyncStorage-formet lagring (in-memory mock i Node — appen injiserer
 *       ekte AsyncStorage, verifisert statisk i s2). Sesjon persisteres i den
 *       injiserte lagringen (bevis: auth-token-nøkkel finnes i mock-lagret).
 *  (r2) RUNTIME  rolle via RPC sett_min_rolle: efemær registreringsbruker
 *       (signUpMedEpost) får bruker-rad av trigger, settMinRolle('sjafor')
 *       reflekteres i hentGjeldendeBruker().rolle. Brukeren slettes etterpå
 *       (service-role kun til opprydding; nøkkel logges aldri).
 *  (r3) RUNTIME  factory ≠ delt instans: A (ole@bonde.no) og B (kari@kunde.no)
 *       er innlogget SAMTIDIG på hver sin factory-opprettede klient med hver
 *       sin lagring — begge sesjoner intakte etterpå.
 *  (r4) RUNTIME  RLS A≠B (bruker-tabellen): A leser Bs bruker-rad → 0 rader,
 *       A leser egen rad → 1 rad (kontroll), og speilvendt for B.
 *  (r5) RUNTIME  RLS A≠B (kurv): B legger vare i kurv via RPC legg_i_kurv
 *       (appens kodevei), B ser kurven (kontroll), A leser Bs kurv-id → 0
 *       rader. Kurv-tilstanden tilbakestilles (oppdater_kurv_mengde/
 *       fjern_fra_kurv).
 *  (t)  RUNTIME  `tsc --noEmit` grønt i apps/mobil.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T04.js
 * Testpassord: KORTREIST_TEST_PASSORD (env) eller lokal-forsokspersoner-
 * fixturen (kun lokal stack, roteres aldri inn i hosted).
 */

const { spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const CORE = path.join(ROT, "packages", "core");
const MOBIL = path.join(ROT, "apps", "mobil");
const TMP = path.join(ROT, "scripts", ".tmp-mob-t04");
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;
const BRUKER_A = "ole@bonde.no";
const BRUKER_B = "kari@kunde.no";
const EFEMER_EPOST = `mob-t04-${Date.now()}-${crypto.randomBytes(3).toString("hex")}@verify.kortreist.test`;
const EFEMER_DOMENE = "@verify.kortreist.test";

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	const status = ok ? "PASS" : "FAIL";
	resultater.push({ klasse, ok, navn });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
	return ok;
}

function les(relSti) {
	const sti = path.join(ROT, relSti);
	if (!fs.existsSync(sti)) return null;
	return fs.readFileSync(sti, "utf8");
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

function alleKildeFiler(dir) {
	const ut = [];
	for (const navn of fs.readdirSync(dir)) {
		if (navn === "node_modules" || navn === "dist" || navn === ".expo")
			continue;
		const sti = path.join(dir, navn);
		const st = fs.statSync(sti);
		if (st.isDirectory()) ut.push(...alleKildeFiler(sti));
		else if (/\.(tsx|ts)$/.test(navn)) ut.push(sti);
	}
	return ut;
}

// ------------------------------------------------------------------
// (s1) core: factory, ikke delt instans
// ------------------------------------------------------------------
function sjekkCoreFactory() {
	const feil = [];
	const kilde = les("packages/core/supabase.ts");
	if (!kilde) feil.push("packages/core/supabase.ts mangler");
	else {
		const kode = utenKommentarer(kilde);
		if (!/export function lagSupabaseKlient\(/.test(kode))
			feil.push("core/supabase.ts mangler factory lagSupabaseKlient(adapter)");
		if (/export const supabase\b/.test(kode))
			feil.push("core/supabase.ts eksporterer delt klient-instans (G2-brudd)");
		if (
			/@react-native-async-storage|react-native-url-polyfill|from "react-native"/.test(
				kode,
			)
		)
			feil.push(
				"core/supabase.ts har react-native-import (presentasjon i core)",
			);
		if (/EXPO_PUBLIC_/.test(kode))
			feil.push("core/supabase.ts leser kanal-spesifikk env (skal injiseres)");
		if (
			!/export function settAktivKlient\(/.test(kode) ||
			!/export function hentAktivKlient\(/.test(kode)
		)
			feil.push(
				"core/supabase.ts mangler settAktivKlient/hentAktivKlient-binding",
			);
	}
	for (const rel of ["packages/core/auth.ts", "packages/core/jsonld.ts"]) {
		const k = les(rel);
		if (!k) {
			feil.push(`${rel} mangler`);
			continue;
		}
		const kode = utenKommentarer(k);
		if (/import \{[^}]*\bsupabase\b[^}]*\} from "\.\/supabase"/.test(kode))
			feil.push(`${rel} importerer instans i stedet for hentAktivKlient`);
		if (!/hentAktivKlient\(\)/.test(kode))
			feil.push(`${rel} binder ikke klient ved kall-tid (hentAktivKlient)`);
		if (/createClient\s*[<(]/.test(kode))
			feil.push(`${rel} oppretter egen klient utenom factory`);
	}
	// Ingen annen core-rot-fil skal importere en delt instans fra ./supabase.
	for (const fil of alleKildeFiler(CORE)) {
		const rel = path.relative(ROT, fil);
		if (rel.endsWith("supabase.ts")) continue;
		const kode = utenKommentarer(fs.readFileSync(fil, "utf8"));
		if (
			/import \{[^}]*\bsupabase\b[^}]*\} from ["']\.{1,2}\/supabase["']/.test(
				kode,
			)
		)
			feil.push(`${rel}: importerer delt supabase-instans`);
	}
	return logg(
		"STATISK",
		feil.length === 0,
		"(s1) core eksponerer lagSupabaseKlient-factory, ingen delt instans",
		feil.join(" | ") || "factory + kall-tids-binding verifisert",
	);
}

// ------------------------------------------------------------------
// (s2) mobil-skall: AsyncStorage-adapter inn i factory
// ------------------------------------------------------------------
function sjekkMobilSkall() {
	const feil = [];
	const lib = les("apps/mobil/lib/supabase.ts");
	if (!lib) feil.push("apps/mobil/lib/supabase.ts mangler");
	else {
		const kode = utenKommentarer(lib);
		if (!/@react-native-async-storage\/async-storage/.test(kode))
			feil.push("lib/supabase.ts importerer ikke AsyncStorage");
		if (!/lagring:\s*AsyncStorage/.test(kode))
			feil.push("lib/supabase.ts injiserer ikke AsyncStorage som lagring");
		if (!/lagSupabaseKlient\(asyncStorageAdapter\)/.test(kode))
			feil.push(
				"lib/supabase.ts oppretter ikke klient via lagSupabaseKlient(asyncStorageAdapter)",
			);
		if (!/settAktivKlient\(/.test(kode))
			feil.push("lib/supabase.ts registrerer ikke klienten (settAktivKlient)");
	}
	const auth = les("apps/mobil/lib/auth.ts");
	if (!auth) feil.push("apps/mobil/lib/auth.ts mangler");
	else {
		const kode = utenKommentarer(auth);
		if (!/import "\.\/supabase";/.test(kode))
			feil.push(
				"lib/auth.ts mangler side-effekt-import av ./supabase (registrering)",
			);
		if (!/export \* from "@kortreist\/core\/auth";/.test(kode))
			feil.push("lib/auth.ts re-eksporterer ikke @kortreist/core/auth");
	}
	// Ingen mobil-fil utenfor lib/ skal opprette klient selv.
	for (const fil of alleKildeFiler(MOBIL)) {
		const rel = path.relative(ROT, fil);
		if (rel.startsWith(path.join("apps", "mobil", "lib") + path.sep)) continue;
		const kode = utenKommentarer(fs.readFileSync(fil, "utf8"));
		if (/createClient\s*[<(]|lagSupabaseKlient\s*\(/.test(kode))
			feil.push(`${rel}: oppretter Supabase-klient utenfor lib/supabase.ts`);
	}
	return logg(
		"STATISK",
		feil.length === 0,
		"(s2) mobil-skallet injiserer AsyncStorage-adapter i core-factory",
		feil.join(" | ") || "adapter + registrering verifisert",
	);
}

// ------------------------------------------------------------------
// (s3) auth-skjermer bruker core-kodeveien
// ------------------------------------------------------------------
function sjekkAuthSkjermer() {
	const feil = [];
	const krav = [
		["apps/mobil/app/(auth)/login.tsx", ["loggInn", "hentSesjon", "lib/auth"]],
		[
			"apps/mobil/app/(auth)/registrer.tsx",
			["signUpMedEpost", "settMinRolle", "lib/auth"],
		],
		[
			"apps/mobil/app/(tabs)/min-side.tsx",
			[
				"hentGjeldendeBruker",
				"hentSesjon",
				"loggUt",
				"settMinRolle",
				"lib/auth",
			],
		],
	];
	for (const [rel, symboler] of krav) {
		const kilde = les(rel);
		if (!kilde) {
			feil.push(`${rel} mangler`);
			continue;
		}
		for (const symbol of symboler) {
			if (!kilde.includes(symbol)) feil.push(`${rel}: mangler ${symbol}`);
		}
	}
	return logg(
		"STATISK",
		feil.length === 0,
		"(s3) (auth)-skjermer + min-side bruker core-auth via lib/auth",
		feil.join(" | ") || "login/registrer/min-side går samme kodevei",
	);
}

// ------------------------------------------------------------------
// (s4) agent-krok: nivåer + vilkår fra core, ingen overselling
// ------------------------------------------------------------------
function sjekkAgentKrok() {
	const feil = [];
	const agent = les("packages/core/agent.ts");
	const spec = les("spec/07-mobilflate-kanonisk.md");
	if (!agent) feil.push("packages/core/agent.ts mangler");
	if (!spec) feil.push("spec/07-mobilflate-kanonisk.md mangler");
	if (agent && spec) {
		for (const id of ['id: "N1"', 'id: "N2"', 'id: "N3"'])
			if (!agent.includes(id)) feil.push(`core/agent.ts mangler nivå ${id}`);
		if (!agent.includes("[UTKAST — godkjent for bygg]"))
			feil.push("core/agent.ts mangler UTKAST-merkingen");
		// Ordlyds-stikkprøver: setninger fra spec/07 §P12 SKAL stå ordrett i core.
		const ordrett = [
			"en agent kan aldri opprette konto eller autorisere seg selv",
			"du hefter for dem som for egne handlinger",
			"beløpstak du selv setter per fullmakt",
			"kobling til GDPR art. 22 (automatiserte avgjørelser) bekreftes før lansering",
		];
		for (const setning of ordrett) {
			if (!agent.includes(setning))
				feil.push(
					`core/agent.ts mangler §P12-ordlyd: «${setning.slice(0, 40)}…»`,
				);
			if (!spec.includes(setning))
				feil.push(
					`spec/07 §P12 mangler forventet ordlyd (drift?): «${setning.slice(0, 40)}…»`,
				);
		}
	}
	const minSide = les("apps/mobil/app/(tabs)/min-side.tsx");
	if (!minSide) feil.push("min-side.tsx mangler");
	else {
		if (!/@kortreist\/core\/agent/.test(minSide))
			feil.push("min-side leser ikke nivåene fra core (agent.ts)");
		for (const symbol of [
			"AGENT_NIVAER",
			"AGENT_VILKAR_STATUS",
			"AGENT_VILKAR_PUNKTER",
		])
			if (!minSide.includes(symbol))
				feil.push(`min-side bruker ikke ${symbol}`);
		if (!/ikke aktivert/.test(minSide))
			feil.push(
				"min-side sier ikke eksplisitt at utstedelse ikke er aktivert (overselling)",
			);
	}
	// Ingen agentnøkkel-utstedelse noe sted i mobil-treet (WEB-T49 eier dette).
	for (const fil of alleKildeFiler(MOBIL)) {
		const kode = utenKommentarer(fs.readFileSync(fil, "utf8"));
		if (
			/\.rpc\(\s*["'][a-z_0-9]*(nokkel|n.kkel|agent|token)[a-z_0-9]*["']/.test(
				kode,
			)
		)
			feil.push(
				`${path.relative(ROT, fil)}: ser ut til å kalle nøkkel-/agent-RPC (utenfor MOB-T04-scope)`,
			);
	}
	return logg(
		"STATISK",
		feil.length === 0,
		"(s4) agent-krok: N1/N2/N3 + §6.x [UTKAST] fra core, ærlig deaktivert, ingen utstedelse",
		feil.join(" | ") || "krok + ordrett §P12-ordlyd verifisert",
	);
}

// ------------------------------------------------------------------
// Runtime-rigg: transpiler core/supabase.ts + core/auth.ts (T26-mønster)
// ------------------------------------------------------------------
function byggRuntimeModuler() {
	const ts = require(path.join(ROT, "node_modules", "typescript"));
	fs.rmSync(TMP, { recursive: true, force: true });
	fs.mkdirSync(TMP, { recursive: true });
	for (const navn of ["supabase", "auth"]) {
		const kilde = fs.readFileSync(path.join(CORE, `${navn}.ts`), "utf8");
		const ut = ts.transpileModule(kilde, {
			compilerOptions: {
				module: ts.ModuleKind.CommonJS,
				target: ts.ScriptTarget.ES2020,
				esModuleInterop: true,
			},
			fileName: `${navn}.ts`,
		}).outputText;
		fs.writeFileSync(path.join(TMP, `${navn}.js`), ut);
	}
	return {
		supabaseMod: require(path.join(TMP, "supabase.js")),
		authMod: require(path.join(TMP, "auth.js")),
	};
}

/** In-memory lagring med AsyncStorage-form (getItem/setItem/removeItem). */
function minneLagring() {
	const kart = new Map();
	return {
		kart,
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

// ------------------------------------------------------------------
// Runtime-sjekker
// ------------------------------------------------------------------
async function kjørRuntime() {
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	const serviceNøkkel =
		status && (status.SERVICE_ROLE_KEY || status.SECRET_KEY);
	if (apiUrl !== LOKAL_API_URL || !anonNøkkel || !serviceNøkkel) {
		logg(
			"RUNTIME",
			false,
			"(r0) lokal stack",
			`API_URL=${apiUrl || "(mangler)"} — kjør \`pnpm db:start\``,
		);
		return false;
	}

	const { supabaseMod, authMod } = byggRuntimeModuler();
	const { lagSupabaseKlient, settAktivKlient } = supabaseMod;

	const lagerA = minneLagring();
	const lagerB = minneLagring();
	const klientA = lagSupabaseKlient({
		url: apiUrl,
		anonKey: anonNøkkel,
		lagring: lagerA,
	});
	const klientB = lagSupabaseKlient({
		url: apiUrl,
		anonKey: anonNøkkel,
		lagring: lagerB,
	});

	// Service-klient KUN til opprydding av efemær registreringsbruker.
	const { createClient } = require(
		path.join(ROT, "node_modules", "@supabase", "supabase-js"),
	);
	const service = createClient(apiUrl, serviceNøkkel, {
		auth: { persistSession: false, autoRefreshToken: false },
	});
	async function ryddEfemere() {
		const { data } = await service.auth.admin.listUsers({
			page: 1,
			perPage: 200,
		});
		for (const u of (data && data.users) || []) {
			if (u.email && u.email.endsWith(EFEMER_DOMENE)) {
				await service.from("bruker").delete().eq("auth_user_id", u.id);
				await service.auth.admin.deleteUser(u.id);
			}
		}
	}
	await ryddEfemere(); // pre-opprydding av ev. rester

	let alleOk = true;
	const kjør = (ok) => {
		if (!ok) alleOk = false;
		return ok;
	};

	try {
		// (r1) innlogging via core/auth gjennom factory-klienten + lagrings-bevis.
		settAktivKlient(klientA);
		const innA = await authMod.loggInn(BRUKER_A, TEST_PASSORD);
		const sesjA = innA.ok ? await authMod.hentSesjon() : { ok: false };
		const lagretA = [...lagerA.kart.keys()].some((k) =>
			k.includes("auth-token"),
		);
		kjør(
			logg(
				"RUNTIME",
				Boolean(innA.ok && sesjA.ok && sesjA.sesjon && lagretA),
				"(r1) loggInn + hentSesjon via core-factory; sesjon i injisert lagring",
				innA.ok
					? `A=${BRUKER_A} innlogget; auth-token-nøkkel i adapter-lagring: ${lagretA}`
					: `innlogging feilet: ${innA.feil}`,
			),
		);

		// (r2) efemær registrering: signUpMedEpost + trigger + sett_min_rolle.
		const lagerC = minneLagring();
		const klientC = lagSupabaseKlient({
			url: apiUrl,
			anonKey: anonNøkkel,
			lagring: lagerC,
		});
		settAktivKlient(klientC);
		const reg = await authMod.signUpMedEpost(EFEMER_EPOST, TEST_PASSORD);
		let r2ok = false;
		let r2detalj = "";
		if (reg.ok) {
			const førRad = await authMod.hentGjeldendeBruker();
			const rolleRes = await authMod.settMinRolle("sjafor");
			const etterRad = await authMod.hentGjeldendeBruker();
			r2ok = Boolean(
				førRad &&
					(førRad.rolle || []).includes("forbruker") &&
					rolleRes.ok &&
					etterRad &&
					(etterRad.rolle || []).includes("sjafor"),
			);
			r2detalj = `trigger-rad: ${førRad ? "ja" : "nei"}; rolle før=[${(førRad && førRad.rolle) || ""}] etter=[${(etterRad && etterRad.rolle) || ""}]`;
		} else {
			r2detalj = `signUp feilet: ${reg.feil}`;
		}
		kjør(
			logg(
				"RUNTIME",
				r2ok,
				"(r2) signUpMedEpost → bruker-rad (trigger) → settMinRolle (RPC)",
				r2detalj,
			),
		);

		// (r3) factory ≠ delt instans: A og B samtidig på hver sin klient.
		settAktivKlient(klientB);
		const innB = await authMod.loggInn(BRUKER_B, TEST_PASSORD);
		const sesjBNå = innB.ok ? await klientB.auth.getSession() : null;
		const sesjAFortsatt = await klientA.auth.getSession();
		const epostA =
			sesjAFortsatt.data.session && sesjAFortsatt.data.session.user.email;
		const epostB =
			sesjBNå && sesjBNå.data.session && sesjBNå.data.session.user.email;
		kjør(
			logg(
				"RUNTIME",
				epostA === BRUKER_A && epostB === BRUKER_B,
				"(r3) to factory-klienter holder hver sin sesjon samtidig (ikke delt instans)",
				`klientA=${epostA || "(ingen)"} klientB=${epostB || "(ingen)"}`,
			),
		);

		// Hent identiteter for RLS-spørringer.
		const authIdA =
			sesjAFortsatt.data.session && sesjAFortsatt.data.session.user.id;
		const authIdB =
			sesjBNå && sesjBNå.data.session && sesjBNå.data.session.user.id;

		// (r4) RLS bruker-tabell: kryss → 0 rader, egen → 1 rad (kontroll).
		const aLeserB = await klientA
			.from("bruker")
			.select("id")
			.eq("auth_user_id", authIdB);
		const aLeserA = await klientA
			.from("bruker")
			.select("id")
			.eq("auth_user_id", authIdA);
		const bLeserA = await klientB
			.from("bruker")
			.select("id")
			.eq("auth_user_id", authIdA);
		const bLeserB = await klientB
			.from("bruker")
			.select("id")
			.eq("auth_user_id", authIdB);
		const r4ok =
			!aLeserB.error &&
			aLeserB.data.length === 0 &&
			aLeserA.data &&
			aLeserA.data.length === 1 &&
			!bLeserA.error &&
			bLeserA.data.length === 0 &&
			bLeserB.data &&
			bLeserB.data.length === 1;
		kjør(
			logg(
				"RUNTIME",
				Boolean(r4ok),
				"(r4) RLS bruker: A↛B og B↛A (0 rader), egen rad 1 (kontroll)",
				`A→B=${aLeserB.data ? aLeserB.data.length : "feil"} A→A=${aLeserA.data ? aLeserA.data.length : "feil"} B→A=${bLeserA.data ? bLeserA.data.length : "feil"} B→B=${bLeserB.data ? bLeserB.data.length : "feil"}`,
			),
		);

		// (r5) RLS kurv: B legger vare i kurv (RPC), A ser 0 rader av Bs kurv.
		let r5ok = false;
		let r5detalj = "";
		const { data: partiData } = await klientB
			.from("parti")
			.select("id")
			.limit(1);
		const partiId = partiData && partiData[0] && partiData[0].id;
		if (!partiId) {
			r5detalj = "fant ingen synlig parti i katalogen (seed mangler?)";
		} else {
			// Snapshot av ev. eksisterende linje for partiet (tilbakestilling).
			const { data: førKurv } = await klientB
				.from("kurv")
				.select("id, linjer")
				.eq("status", "åpen")
				.limit(1);
			const førLinjer = (førKurv && førKurv[0] && førKurv[0].linjer) || [];
			const førLinje = Array.isArray(førLinjer)
				? førLinjer.find((l) => l.parti_id === partiId)
				: null;

			const rpcRes = await klientB.rpc("legg_i_kurv", {
				p_parti_id: partiId,
				p_mengde: 1,
			});
			const kurvId = rpcRes.data && rpcRes.data.kurv_id;
			if (rpcRes.error || !kurvId) {
				r5detalj = `legg_i_kurv feilet: ${rpcRes.error ? rpcRes.error.message : "ingen kurv_id"}`;
			} else {
				const bSerEgen = await klientB
					.from("kurv")
					.select("id")
					.eq("id", kurvId);
				const aSerBs = await klientA.from("kurv").select("id").eq("id", kurvId);
				r5ok =
					!aSerBs.error &&
					aSerBs.data.length === 0 &&
					bSerEgen.data &&
					bSerEgen.data.length === 1;
				r5detalj = `B→egen kurv=${bSerEgen.data ? bSerEgen.data.length : "feil"} rad; A→Bs kurv=${aSerBs.data ? aSerBs.data.length : "feil"} rader`;
				// Tilbakestill Bs kurv til før-tilstand.
				if (førLinje) {
					await klientB.rpc("oppdater_kurv_mengde", {
						p_kurv_id: kurvId,
						p_parti_id: partiId,
						p_ny_mengde: førLinje.mengde,
					});
				} else {
					await klientB.rpc("fjern_fra_kurv", {
						p_kurv_id: kurvId,
						p_parti_id: partiId,
					});
				}
			}
		}
		kjør(
			logg(
				"RUNTIME",
				r5ok,
				"(r5) RLS kurv: A får 0 rader av Bs kurv; B ser egen (kontroll)",
				r5detalj,
			),
		);

		// Logg ut testklientene (lokal sesjonshygiene).
		await klientA.auth.signOut();
		await klientB.auth.signOut();
	} finally {
		await ryddEfemere(); // post-opprydding: efemær bruker slettes alltid
		fs.rmSync(TMP, { recursive: true, force: true });
	}
	return alleOk;
}

// ------------------------------------------------------------------
// (t) tsc --noEmit i apps/mobil
// ------------------------------------------------------------------
function sjekkTsc() {
	const r = spawnSync("pnpm", ["exec", "tsc", "--noEmit"], {
		cwd: MOBIL,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: 10 * 60 * 1000,
	});
	return logg(
		"RUNTIME",
		r.status === 0,
		"(t) tsc --noEmit apps/mobil",
		r.status === 0
			? "grønt"
			: ((r.stdout || "") + (r.stderr || "")).slice(-1200),
	);
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
(async () => {
	const krav = {};
	krav.s1 = sjekkCoreFactory();
	krav.s2 = sjekkMobilSkall();
	krav.s3 = sjekkAuthSkjermer();
	krav.s4 = sjekkAgentKrok();
	krav.r = await kjørRuntime();
	krav.t = sjekkTsc();

	const alle = Object.values(krav).every(Boolean);
	console.log("");
	console.log(
		`verify-MOB-T04: ${alle ? "ALLE KRAV GRØNNE" : "FEIL"} — ` +
			Object.entries(krav)
				.map(([k, v]) => `${k}=${v ? "PASS" : "FAIL"}`)
				.join(" "),
	);
	process.exit(alle ? 0 : 1);
})().catch((e) => {
	console.error("verify-MOB-T04: uventet feil:", e);
	process.exit(1);
});
