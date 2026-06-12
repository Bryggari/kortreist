#!/usr/bin/env node
/**
 * verify-MOB-T09.js — selv-verifisering for MOB-T09 (kurv-paritet +
 * cross-channel-kurv: samme RLS-kurv som agent/web, felles reservasjon-TTL,
 * core-totaler). Alt kjører mot LOKAL Supabase-stack (byggespec §11) — aldri
 * hosted. Nøkler hentes runtime fra `supabase status` og logges ALDRI.
 *
 * Krav (ordre MOB-T09 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  mobil-kurven er core-kodeveien, ingen app-lokal kurv:
 *       app/kurv/index.tsx leser via hentMinKurv + berikMinKurv
 *       (@kortreist/core/kurv) og priser via tilCheckoutLinjer +
 *       utkastFraCheckoutLinjer (@kortreist/core/ordre). Ingen fil i
 *       app/kurv/** har hand-rullet tabell-les (.from), AsyncStorage-kurv,
 *       egen klokke (Date.now/setInterval) eller p_ttl_sekunder-overstyring;
 *       eneste RPC-er er oppdater_kurv_mengde/fjern_fra_kurv/reserver_for_kurv;
 *       TTL-visningen bruker utloperTid fra DB via klokkeslett();
 *       (tabs)/kurv.tsx re-eksporterer kurv/index.
 *  (s2) STATISK  scope-lås: ingen checkout-gater (ordre_betalt_hendelse o.l.)
 *       og ingen handoff-lenke-transport (kortreist://) i app/kurv/**.
 *  (r1) RUNTIME  cross-channel: «agent» (egen factory-klient, samme bruker)
 *       legger vare i kurv via RPC legg_i_kurv; mobil-KODEVEIEN (transpilert
 *       core hentMinKurv på mobil-klienten — kun SELECT, ingen skriv) leser
 *       samme kurv-rad umiddelbart. Rad-id (kurv_id) siteres.
 *  (r2) RUNTIME  idempotens: samme mutasjon to ganger via RPC
 *       (oppdater_kurv_mengde SET 2 × 2) gir identiske linjer (rader før/
 *       etter siteres); dobbel fjern_fra_kurv er også idempotent (sjekkes i
 *       opprydding, r5).
 *  (r3) RUNTIME  totaler fra core == DB-fasit: mobil-kodeveien (hentMinKurv →
 *       berikMinKurv → tilCheckoutLinjer → utkastFraCheckoutLinjer) gir
 *       linjebeløp/sum/mva som er LIKE en uavhengig beregning fra rå DB-rader
 *       (kurv.linjer-jsonb + parti.pris_grunnlag, §7-formelen). Tall siteres.
 *  (r4) RUNTIME  felles TTL fra DB: «agent» reserverer via reserver_for_kurv
 *       UTEN p_ttl_sekunder (DB-default 600 s er felles klokke). Reservasjonens
 *       utloper_tid leses fra DB-KOLONNEN (reservasjon.utloper_tid) og
 *       mobil-kodeveien (berikMinKurv) viser NØYAKTIG samme tidspunkt
 *       (slag «reservert», utloperTid) — resterende tid beregnes fra DB-verdien,
 *       ikke fra en app-klokke. Faktisk utløpsverdi siteres.
 *  (r5) RUNTIME  opprydding + dobbel fjern_fra_kurv idempotent: reservasjonen
 *       frigis, kurven tilbakestilles til før-tilstand.
 *  (t)  RUNTIME  `tsc --noEmit` grønt i apps/mobil.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T09.js
 * Testpassord: KORTREIST_TEST_PASSORD (env) eller lokal-forsokspersoner-
 * fixturen (kun lokal stack, roteres aldri inn i hosted).
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const CORE = path.join(ROT, "packages", "core");
const MOBIL = path.join(ROT, "apps", "mobil");
const TMP = path.join(ROT, "scripts", ".tmp-mob-t09");
const {
	LOKAL_TEST_PASSORD,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;
const BRUKER = "kari@kunde.no"; // forbruker — SAMME bruker i begge kanaler

const MVA_VARE = 0.15; // §7 / core MVA_VARE — fasit-formelen
const DB_TTL_SEKUNDER = 600; // 0006: reserver_for_kurv default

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

function kurvSkjermFiler() {
	const dir = path.join(MOBIL, "app", "kurv");
	if (!fs.existsSync(dir)) return [];
	const ut = [];
	const gaa = (d) => {
		for (const navn of fs.readdirSync(d)) {
			const sti = path.join(d, navn);
			if (fs.statSync(sti).isDirectory()) gaa(sti);
			else if (/\.(tsx|ts)$/.test(navn)) ut.push(sti);
		}
	};
	gaa(dir);
	return ut;
}

// ------------------------------------------------------------------
// (s1) statisk: core-kodevei, ingen app-lokal kurv, ingen egen klokke
// ------------------------------------------------------------------
function sjekkCoreKodevei() {
	const feil = [];
	const skjerm = les("apps/mobil/app/kurv/index.tsx");
	if (!skjerm) {
		feil.push("apps/mobil/app/kurv/index.tsx mangler");
	} else {
		for (const krav of [
			"hentMinKurv",
			"berikMinKurv",
			'from "@kortreist/core/kurv"',
			"tilCheckoutLinjer",
			"utkastFraCheckoutLinjer",
			'from "@kortreist/core/ordre"',
			"klokkeslett(",
			"utloperTid",
		]) {
			if (!skjerm.includes(krav))
				feil.push(`kurv/index.tsx mangler ${krav} (core-kodeveien)`);
		}
	}
	const TILLATTE_RPC = new Set([
		"oppdater_kurv_mengde",
		"fjern_fra_kurv",
		"reserver_for_kurv",
	]);
	for (const fil of kurvSkjermFiler()) {
		const rel = path.relative(ROT, fil);
		const kode = utenKommentarer(fs.readFileSync(fil, "utf8"));
		if (/\.from\(/.test(kode))
			feil.push(`${rel}: hand-rullet tabell-les (.from) — skal gå via core`);
		if (/AsyncStorage|localStorage/.test(kode))
			feil.push(
				`${rel}: app-lokal kurv-lagring (forbudt — DB-kurven er sannheten)`,
			);
		if (/Date\.now|setInterval|setTimeout/.test(kode))
			feil.push(`${rel}: egen klokke (forbudt — TTL leses fra DB-kolonnen)`);
		if (/p_ttl_sekunder/.test(kode))
			feil.push(
				`${rel}: overstyrer TTL (forbudt — DB-defaulten er felles klokke)`,
			);
		for (const m of kode.matchAll(/\.rpc\(\s*["']([a-z_0-9]+)["']/g)) {
			if (!TILLATTE_RPC.has(m[1]))
				feil.push(`${rel}: RPC «${m[1]}» utenfor kurv-settet`);
		}
	}
	const fane = les("apps/mobil/app/(tabs)/kurv.tsx");
	if (!fane || !/export \{ default \} from "\.\.\/kurv\/index"/.test(fane))
		feil.push("(tabs)/kurv.tsx re-eksporterer ikke ../kurv/index");
	return logg(
		"STATISK",
		feil.length === 0,
		"(s1) kurv-skjermen er core-kodeveien: hentMinKurv/berikMinKurv + core-totaler, kun kurv-RPC, ingen egen klokke/lagring",
		feil.join(" | ") ||
			"core-lesing, core-totaler, RPC-sett og DB-TTL verifisert",
	);
}

// ------------------------------------------------------------------
// (s2) statisk: scope-lås (ikke checkout-gater, ikke handoff-transport)
// ------------------------------------------------------------------
function sjekkScopeLaas() {
	const feil = [];
	for (const fil of kurvSkjermFiler()) {
		const rel = path.relative(ROT, fil);
		const kode = utenKommentarer(fs.readFileSync(fil, "utf8"));
		if (/ordre_betalt_hendelse|betalingsplikt|terskel_bekreft/.test(kode))
			feil.push(`${rel}: checkout-gate-logikk (MOB-T10-scope)`);
		if (/kortreist:\/\//.test(kode))
			feil.push(`${rel}: handoff-lenke-transport (MOB-T11-scope)`);
	}
	return logg(
		"STATISK",
		feil.length === 0,
		"(s2) scope-lås: kun kurv + reservasjon (ingen gater, ingen handoff-transport)",
		feil.join(" | ") || "ingen T10/T11-symboler i app/kurv/**",
	);
}

// ------------------------------------------------------------------
// Runtime-rigg: transpiler core-modulene mobil-skjermen bruker (T26-mønster)
// ------------------------------------------------------------------
function byggRuntimeModuler() {
	const ts = require(path.join(ROT, "node_modules", "typescript"));
	fs.rmSync(TMP, { recursive: true, force: true });
	fs.mkdirSync(TMP, { recursive: true });
	const moduler = [
		"supabase",
		"auth",
		"domene",
		"lesemodell",
		"validering",
		"kurv",
		"ordre",
		// core/ordre.ts importerer ./format (kroner) etter MOB-T10-promoteringen.
		"format",
	];
	for (const navn of moduler) {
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
		kurvMod: require(path.join(TMP, "kurv.js")),
		ordreMod: require(path.join(TMP, "ordre.js")),
	};
}

/** In-memory lagring med AsyncStorage-form (getItem/setItem/removeItem). */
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

/** §7-fasit: linjebeløp inkl. mva fra rå DB-verdier (samme formel som core). */
function fasitLinjebelop(prisGrunnlag, mengde) {
	return Math.round(prisGrunnlag * mengde * (1 + MVA_VARE));
}

// ------------------------------------------------------------------
// Runtime-sjekker
// ------------------------------------------------------------------
async function kjørRuntime() {
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (apiUrl !== LOKAL_API_URL || !anonNøkkel) {
		logg(
			"RUNTIME",
			false,
			"(r0) lokal stack",
			`API_URL=${apiUrl || "(mangler)"} — kjør \`pnpm db:start\``,
		);
		return false;
	}

	const { supabaseMod, authMod, kurvMod, ordreMod } = byggRuntimeModuler();
	const { lagSupabaseKlient, settAktivKlient } = supabaseMod;
	const { hentMinKurv, berikMinKurv } = kurvMod;
	const { tilCheckoutLinjer, utkastFraCheckoutLinjer } = ordreMod;

	// To KANALER, SAMME bruker: «agent» (egen klient/egen lagring — samme
	// mekanikk som apps/json N2) og «mobil» (appens factory-kodevei med
	// AsyncStorage-formet lagring).
	const agent = lagSupabaseKlient({
		url: apiUrl,
		anonKey: anonNøkkel,
		lagring: minneLagring(),
	});
	const mobil = lagSupabaseKlient({
		url: apiUrl,
		anonKey: anonNøkkel,
		lagring: minneLagring(),
	});

	let alleOk = true;
	const kjør = (ok) => {
		if (!ok) alleOk = false;
		return ok;
	};

	settAktivKlient(agent);
	const innAgent = await authMod.loggInn(BRUKER, TEST_PASSORD);
	settAktivKlient(mobil);
	const innMobil = await authMod.loggInn(BRUKER, TEST_PASSORD);
	if (!innAgent.ok || !innMobil.ok) {
		logg(
			"RUNTIME",
			false,
			"(r0) innlogging av samme bruker i to kanaler",
			`agent=${innAgent.ok ? "ok" : innAgent.feil} mobil=${innMobil.ok ? "ok" : innMobil.feil}`,
		);
		return false;
	}

	// Velg test-parti fra katalogen (kjøpbar ≥ 2) — rå DB-rad via agent-kanalen.
	const { data: partier, error: partiFeil } = await agent
		.from("parti")
		.select("id, pris_grunnlag, mengde_tilgjengelig, mengde_reservert")
		.eq("status", "pakket")
		.order("id", { ascending: true });
	const kandidat = (partier || []).find(
		(p) => p.mengde_tilgjengelig - p.mengde_reservert >= 2,
	);
	if (partiFeil || !kandidat) {
		logg(
			"RUNTIME",
			false,
			"(r0) test-parti",
			partiFeil
				? `parti-les feilet: ${partiFeil.message}`
				: "ingen parti med kjøpbar ≥ 2 (seed mangler?)",
		);
		return false;
	}
	const partiId = kandidat.id;

	// Snapshot + normalisering: fjern ev. eksisterende linje/stale reservasjon
	// for test-partiet (tilbakestilles i r5).
	const kurvFør = await hentMinKurv(agent);
	const linjeFør =
		kurvFør && kurvFør.linjer.find((l) => l.parti_id === partiId);
	if (kurvFør && linjeFør) {
		await agent.rpc("fjern_fra_kurv", {
			p_kurv_id: kurvFør.kurvId,
			p_parti_id: partiId,
		});
	}

	let kurvId = null;
	try {
		// (r1) cross-channel: agent skriver via legg_i_kurv, mobil-kodeveien
		// leser samme rad UTEN ny skriv (hentMinKurv er kun SELECT).
		const leggRes = await agent.rpc("legg_i_kurv", {
			p_parti_id: partiId,
			p_mengde: 1,
		});
		kurvId = leggRes.data && leggRes.data.kurv_id;
		let r1ok = false;
		let r1detalj = "";
		if (leggRes.error || !kurvId) {
			r1detalj = `legg_i_kurv feilet: ${leggRes.error ? leggRes.error.message : "ingen kurv_id"}`;
		} else {
			const mobilKurv = await hentMinKurv(mobil);
			const mobilLinje =
				mobilKurv && mobilKurv.linjer.find((l) => l.parti_id === partiId);
			r1ok = Boolean(
				mobilKurv &&
					mobilKurv.kurvId === kurvId &&
					mobilLinje &&
					mobilLinje.mengde === 1,
			);
			r1detalj = `agent skrev kurv_id=${kurvId}; mobil-kodeveien (hentMinKurv, kun SELECT) leste samme rad: kurv_id=${mobilKurv ? mobilKurv.kurvId : "(ingen)"}, linje={parti_id:${partiId.slice(0, 8)}…, mengde:${mobilLinje ? mobilLinje.mengde : "(mangler)"}}`;
		}
		kjør(
			logg(
				"RUNTIME",
				r1ok,
				"(r1) cross-channel: agentens legg_i_kurv vises i mobil-kurven uten ny skriv (samme RLS-rad)",
				r1detalj,
			),
		);
		if (!kurvId) return alleOk;

		// (r2) idempotens: samme SET-mutasjon to ganger via RPC → identisk effekt.
		const sett1 = await mobil.rpc("oppdater_kurv_mengde", {
			p_kurv_id: kurvId,
			p_parti_id: partiId,
			p_ny_mengde: 2,
		});
		const linjer1 = JSON.stringify((sett1.data && sett1.data.linjer) || null);
		const sett2 = await mobil.rpc("oppdater_kurv_mengde", {
			p_kurv_id: kurvId,
			p_parti_id: partiId,
			p_ny_mengde: 2,
		});
		const linjer2 = JSON.stringify((sett2.data && sett2.data.linjer) || null);
		const { data: kurvRad } = await mobil
			.from("kurv")
			.select("linjer")
			.eq("id", kurvId)
			.single();
		const linjerDb = JSON.stringify((kurvRad && kurvRad.linjer) || null);
		const r2ok =
			!sett1.error &&
			!sett2.error &&
			linjer1 === linjer2 &&
			linjer2 === linjerDb;
		kjør(
			logg(
				"RUNTIME",
				r2ok,
				"(r2) idempotens: oppdater_kurv_mengde(SET 2) × 2 gir identiske rader",
				sett1.error || sett2.error
					? `RPC-feil: ${(sett1.error || sett2.error).message}`
					: `etter kall 1: ${linjer1} | etter kall 2: ${linjer2} | DB-rad: ${linjerDb}`,
			),
		);

		// (r3) totaler fra core == DB-fasit (§7): mobil-kodeveien mot rå DB-rader.
		const mobilKurv2 = await hentMinKurv(mobil);
		const visning = await berikMinKurv(mobil, mobilKurv2);
		const utkast = utkastFraCheckoutLinjer(
			tilCheckoutLinjer(visning),
			"henting",
		);
		const vareLinjer = utkast.linjer.filter((l) => l.linjetype === "vare");
		// Uavhengig fasit: rå kurv.linjer-jsonb + rå parti.pris_grunnlag.
		const { data: råKurv } = await agent
			.from("kurv")
			.select("linjer")
			.eq("id", kurvId)
			.single();
		const råLinjer = Array.isArray(råKurv && råKurv.linjer)
			? råKurv.linjer
			: [];
		const ids = råLinjer.map((l) => l.parti_id);
		const { data: råPartier } = await agent
			.from("parti")
			.select("id, pris_grunnlag")
			.in("id", ids);
		const prisPerParti = new Map(
			(råPartier || []).map((p) => [p.id, p.pris_grunnlag]),
		);
		const fasit = new Map();
		for (const l of råLinjer) {
			const pris = prisPerParti.get(l.parti_id);
			if (typeof pris === "number")
				fasit.set(l.parti_id, fasitLinjebelop(pris, Number(l.mengde)));
		}
		let linjerLike = vareLinjer.length === fasit.size;
		for (const l of vareLinjer) {
			if (fasit.get(l.parti_id) !== l.linjebelop_inkl_mva) linjerLike = false;
		}
		const fasitSum = [...fasit.values()].reduce((s, b) => s + b, 0);
		const fasitMva = Math.round(
			[...fasit.values()].reduce((s, b) => s + b - b / (1 + MVA_VARE), 0),
		);
		const r3ok =
			linjerLike &&
			utkast.sum_varer_inkl_mva === fasitSum &&
			utkast.total_inkl_mva === fasitSum &&
			utkast.mva_total === fasitMva &&
			utkast.leveringsgebyr_inkl_mva === 0;
		const testLinje = vareLinjer.find((l) => l.parti_id === partiId);
		kjør(
			logg(
				"RUNTIME",
				r3ok,
				"(r3) totaler fra core == DB-fasit (§7: round(pris × mengde × 1,15))",
				`testlinje: core=${testLinje ? testLinje.linjebelop_inkl_mva : "(mangler)"} kr vs fasit=${fasit.get(partiId)} kr (pris_grunnlag=${prisPerParti.get(partiId)}, mengde=2); ` +
					`sum_varer: core=${utkast.sum_varer_inkl_mva} fasit=${fasitSum}; mva: core=${utkast.mva_total} fasit=${fasitMva}; total: core=${utkast.total_inkl_mva} fasit=${fasitSum} (henting → gebyr 0)`,
			),
		);

		// (r4) felles TTL fra DB-kolonnen: agent reserverer HELE kjøpbar mengde
		// (uten p_ttl_sekunder — DB-default er felles klokke) → partiet faller
		// ut av katalog-RLS → mobil-kodeveien viser linjen som «reservert» med
		// utloper_tid NØYAKTIG fra DB (ingen app-klokke).
		const { data: partiNå } = await agent
			.from("parti")
			.select("mengde_tilgjengelig, mengde_reservert")
			.eq("id", partiId)
			.single();
		const kjopbarNå = partiNå
			? partiNå.mengde_tilgjengelig - partiNå.mengde_reservert
			: 0;
		const resRes = await agent.rpc("reserver_for_kurv", {
			p_kurv_id: kurvId,
			p_parti_id: partiId,
			p_mengde: kjopbarNå,
		});
		let r4ok = false;
		let r4detalj = "";
		if (resRes.error || kjopbarNå <= 0) {
			r4detalj = `reserver_for_kurv feilet: ${resRes.error ? resRes.error.message : `kjøpbar=${kjopbarNå}`}`;
		} else {
			const utloperRpc = resRes.data && resRes.data.utloper_tid;
			const { data: resvRad } = await mobil
				.from("reservasjon")
				.select("utloper_tid, status")
				.eq("kurv_id", kurvId)
				.eq("parti_id", partiId)
				.eq("status", "aktiv")
				.single();
			const utloperDb = resvRad && resvRad.utloper_tid;
			const mobilKurv3 = await hentMinKurv(mobil);
			const visning3 = await berikMinKurv(mobil, mobilKurv3);
			const reservertLinje = visning3.find(
				(l) => l.parti_id === partiId && l.slag === "reservert",
			);
			const epok = (t) => new Date(t).getTime();
			const resterendeSek = utloperDb
				? Math.round((epok(utloperDb) - Date.now()) / 1000)
				: -1;
			r4ok = Boolean(
				utloperDb &&
					utloperRpc &&
					epok(utloperDb) === epok(utloperRpc) &&
					reservertLinje &&
					epok(reservertLinje.utloperTid) === epok(utloperDb) &&
					resterendeSek > 0 &&
					resterendeSek <= DB_TTL_SEKUNDER,
			);
			r4detalj =
				`DB-kolonnen reservasjon.utloper_tid=${utloperDb}; mobil-kodeveien viser slag=` +
				`${reservertLinje ? reservertLinje.slag : "(ikke reservert)"} med utloperTid=` +
				`${reservertLinje ? reservertLinje.utloperTid : "(mangler)"} — identisk med DB; ` +
				`resterende ${resterendeSek}s av felles DB-TTL ${DB_TTL_SEKUNDER}s (ingen app-klokke)`;
		}
		kjør(
			logg(
				"RUNTIME",
				r4ok,
				"(r4) reservasjons-TTL vises fra DB-kolonnen, felles klokke (DB-default), ikke app-klokke",
				r4detalj,
			),
		);
	} finally {
		// (r5) opprydding + dobbel fjern idempotent: frigir reservasjonen og
		// tilbakestiller kurven til før-tilstand.
		if (kurvId) {
			const fjern1 = await agent.rpc("fjern_fra_kurv", {
				p_kurv_id: kurvId,
				p_parti_id: partiId,
			});
			const fjern2 = await agent.rpc("fjern_fra_kurv", {
				p_kurv_id: kurvId,
				p_parti_id: partiId,
			});
			const l1 = JSON.stringify((fjern1.data && fjern1.data.linjer) || null);
			const l2 = JSON.stringify((fjern2.data && fjern2.data.linjer) || null);
			const { data: resvEtter } = await agent
				.from("reservasjon")
				.select("status")
				.eq("kurv_id", kurvId)
				.eq("parti_id", partiId)
				.eq("status", "aktiv");
			const frigitt = !resvEtter || resvEtter.length === 0;
			if (linjeFør) {
				await agent.rpc("legg_i_kurv", {
					p_parti_id: partiId,
					p_mengde: linjeFør.mengde,
				});
			}
			kjør(
				logg(
					"RUNTIME",
					!fjern1.error && !fjern2.error && l1 === l2 && frigitt,
					"(r5) dobbel fjern_fra_kurv idempotent + reservasjon frigitt + kurv tilbakestilt",
					`etter fjern 1: ${l1} | etter fjern 2: ${l2} | aktiv reservasjon igjen: ${frigitt ? "nei" : "JA (feil)"}${linjeFør ? ` | opprinnelig linje (mengde ${linjeFør.mengde}) gjenopprettet` : ""}`,
				),
			);
		}
		await agent.auth.signOut();
		await mobil.auth.signOut();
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
	krav.s1 = sjekkCoreKodevei();
	krav.s2 = sjekkScopeLaas();
	krav.r = await kjørRuntime();
	krav.t = sjekkTsc();

	const alle = Object.values(krav).every(Boolean);
	console.log("");
	console.log(
		`verify-MOB-T09: ${alle ? "ALLE KRAV GRØNNE" : "FEIL"} — ` +
			Object.entries(krav)
				.map(([k, v]) => `${k}=${v ? "PASS" : "FAIL"}`)
				.join(" "),
	);
	process.exit(alle ? 0 : 1);
})().catch((e) => {
	console.error("verify-MOB-T09: uventet feil:", e);
	process.exit(1);
});
