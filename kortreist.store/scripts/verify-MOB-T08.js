#!/usr/bin/env node
/**
 * verify-MOB-T08.js — selv-verifisering for MOB-T08 (anmeldelser: lese/skrive
 * mot anmeldelse-tabellen + verifisert-kjøper-merke; spec/07 §P3.1, design-
 * kanon §1/§3, DB-sannhet WEB-T31/0019_anmeldelse.sql). Alt kjører mot LOKAL
 * Supabase-stack (byggespec §11) — aldri hosted. Nøkler hentes runtime fra
 * `supabase status`; testpassord via KORTREIST_TEST_PASSORD (env) eller
 * lokal-forsokspersoner-fixturen; ingenting skrives til logg/fil.
 *
 * Krav (ordre MOB-T08 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  varesiden har Vurdering-seksjon FØR «Legg i handlekurv»:
 *       lesAnmeldelser/vurderingAvAnmeldelser/kanSkriveAnmeldelse via
 *       logikkmodulen, <Vurdering>-aggregat, «Verifisert kjøper»-merke
 *       betinget av DB-feltet, skrive-knapp kun for verifisert kjøper.
 *       INGEN fil i apps/mobil setter verifisert_kjoper (nøkkel-literal
 *       `verifisert_kjoper:` finnes ikke i kildekoden).
 *  (s2) STATISK  anmeld-skjerm + logikkmodul + komponent-paritet: skrive-
 *       flaten gates av kanSkriveAnmeldelse (er_verifisert_kjoper i DB),
 *       insert-payload uten verifisert_kjoper, rating-UI 1–5 med ≥44px
 *       touch-targets; native Vurdering matcher webs format (toFixed(1),
 *       «anmeldelser») og webs snitt-formel (Math.round(snitt * 10) / 10);
 *       snitt vises først ved ≥5, lave snitt skjules aldri.
 *  (r1) RUNTIME  LES-VEI = DB-AGGREGAT: skjermens transpilerte kodevei
 *       (lesAnmeldelser + vurderingAvAnmeldelser, anon-klient) gir samme
 *       snitt/antall som SQL-aggregatet over samme utvalg; ≥5 anmeldelser;
 *       minst én rad med verifisert_kjoper=true (merke-grunnlag). Tall siteres.
 *  (r2) RUNTIME  SKRIV-VEI med EKTE AUTH: kari (med betalt ordrelinje på
 *       varen, satt opp via LOKAL_DB_URL) logger inn og skriver via
 *       sendAnmeldelse — raden lagres og verifisert_kjoper=true er satt av
 *       DB-triggeren (payloaden inneholder ikke flagget).
 *  (r3) RUNTIME  IKKE-KJØPER/SPOOF avvises: bruker uten betalt ordrelinje
 *       (verifisert via er_verifisert_kjoper i DB) logger inn; (a) eksplisitt
 *       insert med verifisert_kjoper=true avvises av RLS (faktisk feilmelding
 *       siteres); (b) normal skrive-vei avvises også; 0 rader lagret.
 *  (w)  RUNTIME  WEB-KRYSSJEKK: servert web-HTML for samme parti_id (curl,
 *       uten JS) viser samme base-data (produktnavn) — mobil og web leser
 *       samme DB. Webs anmeldelses-flate er WEB-T33 (ennå ikke bygget);
 *       paritet håndheves derfor på read-model-formel + tallformat mot webs
 *       kilde (snittVurdering i core/web/data.ts + components/Vurdering.tsx).
 *       Faktiske strenger siteres.
 *  (d)  GATE     node scripts/verify-design-native.js → exit 0.
 *  (t)  GATE     tsc --noEmit grønt i apps/mobil.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T08.js
 * (Gjenbruk av kjørende web-server: VERIFY_WEB_URL=http://127.0.0.1:PORT.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const { LOKAL_TEST_PASSORD } = require("./lokal-forsokspersoner");

const ROT = path.resolve(__dirname, "..");
const CORE = path.join(ROT, "packages", "core");
const MOBIL = path.join(ROT, "apps", "mobil");

const TEST_PASSORD = process.env.KORTREIST_TEST_PASSORD || LOKAL_TEST_PASSORD;
const KJOPER_EPOST = "kari@kunde.no";
const IKKE_KJOPER_KANDIDATER = [
	"fisk@seed.kortreist.test",
	"kjott@seed.kortreist.test",
	"meieri@seed.kortreist.test",
	"bakeri@seed.kortreist.test",
	"drikke@seed.kortreist.test",
];

// Deterministiske testdata-ID-er (gjenfinnbare/ryddbare på tvers av kjøringer).
const T = {
	kurv: "f08e0000-0000-4000-8000-000000000001",
	ordre: "f08e0000-0000-4000-8000-000000000002",
};
const TEKST_MERKE = "VERIFY-T08";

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

function curl(url) {
	const r = spawnSync(
		"curl",
		[
			"-s",
			"-S",
			"--max-time",
			"30",
			"-w",
			"\n__HTTP_STATUS__:%{http_code}",
			url,
		],
		{ encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
	);
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0 && m && m[1] === "200",
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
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

/** Servert HTML → ren tekst. */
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
// SAMME KODEVEI: transpiler modulene skjermene bruker (harness fra
// verify-MOB-T05/T06/T07 — ingen replika av logikken).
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
		"[verify-MOB-T08] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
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
// STATISK (s1–s2)
// ------------------------------------------------------------------
const VARE_REL = path.join("apps", "mobil", "app", "vare", "[parti_id].tsx");
const ANMELD_REL = path.join(
	"apps",
	"mobil",
	"app",
	"anmeld",
	"[parti_id].tsx",
);
const MODUL_REL = path.join(
	"apps",
	"mobil",
	"components",
	"ui",
	"anmeldelse.ts",
);
const KOMP_REL = path.join(
	"apps",
	"mobil",
	"components",
	"ui",
	"Vurdering.tsx",
);

function sjekkS1() {
	const feil = [];
	const kildeRaw = lesFil(VARE_REL);
	if (kildeRaw === null) {
		logg("STATISK", false, "(s1) vareside", "fil mangler");
		return false;
	}
	const kode = utenKommentarer(kildeRaw);

	for (const symbol of [
		"lesAnmeldelser(",
		"vurderingAvAnmeldelser(",
		"kanSkriveAnmeldelse(",
		"<Vurdering",
	]) {
		if (!kode.includes(symbol))
			feil.push(`bruker ikke ${symbol.replace(/[(<]$/, "")} (logikkmodulen)`);
	}
	// Verifisert-kjøper-merket gjengir DB-feltet — betinget rendering.
	if (!/a\.verifisert_kjoper\s*\?/.test(kode))
		feil.push("merket er ikke betinget av rad.verifisert_kjoper (DB-feltet)");
	if (!kode.includes('tekst="Verifisert kjøper"'))
		feil.push("mangler «Verifisert kjøper»-merkelapp");
	// Skrive-flate kun for verifisert kjøper.
	if (!/kanAnmelde\s*\?/.test(kode))
		feil.push("skrive-knappen gates ikke av kanSkriveAnmeldelse-resultatet");
	// Design-kanon §5: Vurdering-seksjonen FØR primær «Legg i handlekurv».
	const idxVurdering = kode.indexOf("<Vurdering");
	const idxKnapp = kode.indexOf('"Legg i handlekurv"}');
	if (idxVurdering === -1 || idxKnapp === -1 || idxVurdering > idxKnapp)
		feil.push("Vurdering-seksjonen står ikke FØR «Legg i handlekurv»");
	// Skjermen hand-ruller ikke anmeldelse-spørringer — modulen eier dem.
	if (/\.from\(\s*["']anmeldelse["']\s*\)/.test(kode))
		feil.push("varesiden hand-ruller .from('anmeldelse') — skal gå via modul");

	// INGEN fil i apps/mobil setter verifisert_kjoper (nøkkel-literal med kolon).
	for (const fil of mobilKilde()) {
		if (/verifisert_kjoper\s*:/.test(fil.kode))
			feil.push(`${fil.rel} setter verifisert_kjoper (klient-flagg forbudt)`);
	}

	logg(
		"STATISK",
		feil.length === 0,
		"(s1) vareside: Vurdering-seksjon (modul-kodevei) før kjøpsknapp; merke fra DB-felt; ingen klient-satt verifisert_kjoper",
		feil.length
			? feil.join(" | ")
			: `Vurdering@${idxVurdering} < «Legg i handlekurv»@${idxKnapp}; merke betinget av a.verifisert_kjoper; 0 forekomster av 'verifisert_kjoper:' i apps/mobil`,
	);
	return feil.length === 0;
}

function sjekkS2() {
	const feil = [];
	const anmeldRaw = lesFil(ANMELD_REL);
	const modulRaw = lesFil(MODUL_REL);
	const kompRaw = lesFil(KOMP_REL);
	const webKompRaw = lesFil(
		path.join("apps", "web", "src", "components", "Vurdering.tsx"),
	);
	const webDataRaw = lesFil(path.join("packages", "core", "web", "data.ts"));
	if (!anmeldRaw || !modulRaw || !kompRaw || !webKompRaw || !webDataRaw) {
		logg("STATISK", false, "(s2) anmeld-skjerm/modul/komponent", "fil mangler");
		return false;
	}
	const anmeld = utenKommentarer(anmeldRaw);
	const modul = utenKommentarer(modulRaw);
	const komp = utenKommentarer(kompRaw);

	// Anmeld-skjerm: gate + skrive-vei via modulen, rating-UI 1–5.
	for (const symbol of [
		"kanSkriveAnmeldelse(",
		"sendAnmeldelse(",
		"tilgang.kan",
	]) {
		if (!anmeld.includes(symbol)) feil.push(`anmeld-skjerm mangler ${symbol}`);
	}
	if (!anmeld.includes("[1, 2, 3, 4, 5].map"))
		feil.push("anmeld-skjerm mangler rating-valg 1–5");
	if (!anmeld.includes("theme.touchTargetMin"))
		feil.push("rating-knappene bruker ikke theme.touchTargetMin (≥44px)");
	if (!anmeld.includes("av 5 stjerner"))
		feil.push("rating-knappene mangler accessibilityLabel «… av 5 stjerner»");

	// Logikkmodul: DB-veien fra 0019 — select offentlig, insert uten flagg,
	// tilgang via er_verifisert_kjoper-RPC-en.
	if (!/\.from\(\s*["']anmeldelse["']\s*\)/.test(modul))
		feil.push("modulen leser/skriver ikke anmeldelse-tabellen");
	if (!/\.rpc\(\s*["']er_verifisert_kjoper["']/.test(modul))
		feil.push("modulen sjekker ikke kjøpsstatus via er_verifisert_kjoper (DB)");
	if (!modul.includes("produkt_id.eq.") || !modul.includes("parti_id.eq."))
		feil.push("lese-utvalget dekker ikke produkt- OG parti-nivå (0019 Del A)");
	const insertBlokk = modul.slice(modul.indexOf(".insert("));
	if (
		/verifisert_kjoper/.test(
			insertBlokk.slice(0, insertBlokk.indexOf(".select(")),
		)
	)
		feil.push("insert-payloaden nevner verifisert_kjoper (skal utledes i DB)");
	if (!modul.includes("Math.round(snitt * 10) / 10"))
		feil.push("snitt-formelen er ikke webs (Math.round(snitt * 10) / 10)");
	if (!utenKommentarer(webDataRaw).includes("Math.round(snitt * 10) / 10"))
		feil.push("webs snittVurdering-formel finnes ikke lenger — paritet ukjent");

	// Komponent-paritet med web: tallformat + antall-tekst + ≥5-regel.
	const webKomp = utenKommentarer(webKompRaw);
	for (const [navn, kilde] of [
		["native Vurdering", komp],
		["web Vurdering", webKomp],
	]) {
		if (!kilde.includes("toFixed(1)")) feil.push(`${navn} mangler toFixed(1)`);
		if (!kilde.includes("anmeldelser"))
			feil.push(`${navn} mangler «anmeldelser»`);
	}
	if (
		!komp.includes("SNITT_VISES_FRA = 5") ||
		!komp.includes("antall < SNITT_VISES_FRA")
	)
		feil.push("native Vurdering har ikke ≥5-regelen (snitt vises fra 5)");
	if (/snitt\s*[<>]=?\s*\d/.test(komp))
		feil.push(
			"native Vurdering filtrerer på snitt-verdi (lave snitt skal aldri skjules)",
		);

	logg(
		"STATISK",
		feil.length === 0,
		"(s2) anmeld-skjerm + logikkmodul + Vurdering-paritet med web",
		feil.length
			? feil.join(" | ")
			: "gate via er_verifisert_kjoper-RPC; insert uten verifisert_kjoper; rating 1–5 @ touchTargetMin; toFixed(1)+«anmeldelser» i begge kanaler; ≥5-regel; ingen snitt-filtrering",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Testdata via LOKAL_DB_URL (postgres er tabelleier → forbi RLS; KUN
// setup/teardown — selve assertions går via PostgREST med ekte auth).
// ------------------------------------------------------------------
async function brukerIdFor(pg, epost) {
	const r = await pg.query(
		`select b.id from public.bruker b
		  join auth.users u on u.id = b.auth_user_id
		 where u.email = $1`,
		[epost],
	);
	if (r.rows.length !== 1) throw new Error(`fant ikke bruker ${epost}`);
	return r.rows[0].id;
}

async function ryddTestdata(pg) {
	await pg.query("delete from public.anmeldelse where tekst like $1", [
		`${TEKST_MERKE}%`,
	]);
	await pg.query("delete from public.ordre where id = $1", [T.ordre]);
	await pg.query("delete from public.kurv where id = $1", [T.kurv]);
}

async function settOppTestdata(pg, beriket) {
	const kariId = await brukerIdFor(pg, KJOPER_EPOST);

	// Betalt ordrelinje for kari på varen → er_verifisert_kjoper = true (0019 Del B).
	await pg.query(
		`insert into public.kurv (id, forbruker_id, status) values ($1, $2, 'bestilt')`,
		[T.kurv, kariId],
	);
	await pg.query(
		`insert into public.ordre (id, kurv_id, type, status) values ($1, $2, 'b2c', 'betalt')`,
		[T.ordre, T.kurv],
	);
	await pg.query(
		`insert into public.ordrelinje
		   (ordre_id, parti_id, produsent_id, mengde, enhetspris, linjetype, selger_av_rekord, mva_sats)
		 values ($1, $2, $3, 1, $4, 'vare', 'produsent', 0.150)`,
		[
			T.ordre,
			beriket.parti.id,
			beriket.produsent.id,
			beriket.parti.pris_grunnlag,
		],
	);

	// 4 anmeldelser fra seed-brukere uten kjøp (trigger utleder false) — gir
	// ≥5 totalt sammen med karis ekte skriv i (r2). Ratings uten .x5-kant.
	const ratings = [5, 4, 5, 3];
	for (let i = 0; i < ratings.length; i++) {
		const bid = await brukerIdFor(pg, IKKE_KJOPER_KANDIDATER[i]);
		await pg.query(
			`insert into public.anmeldelse (produkt_id, bruker_id, rating, tekst)
			 values ($1, $2, $3, $4)`,
			[
				beriket.produkt.id,
				bid,
				ratings[i],
				`${TEKST_MERKE} seed-anmeldelse ${i + 1}`,
			],
		);
	}
	return { kariId };
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = {
		s1: sjekkS1(),
		s2: sjekkS2(),
		r1: false,
		r2: false,
		r3: false,
		w: false,
		d: false,
		t: false,
	};
	let webProsess = null;
	let pg = null;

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
	const lagKlient = () =>
		createClient(apiUrl, anonNokkel, {
			auth: {
				persistSession: false,
				autoRefreshToken: false,
				detectSessionInUrl: false,
			},
		});
	const anon = lagKlient();

	// Skjermens kodevei, transpilert: logikkmodulen + core katalog.
	const modul = lastModul(
		path.join(MOBIL, "components", "ui", "anmeldelse.ts"),
	);
	const core = {
		katalog: lastModul(path.join(CORE, "katalog.ts")),
		validering: lastModul(path.join(CORE, "validering.ts")),
	};

	const { Client } = require("pg");
	pg = new Client({ connectionString: lesDbUrl() });

	let beriket = null;
	let kariKlient = null;
	let ikkeKjoperKlient = null;

	try {
		await pg.connect();

		// Kontrollert vare fra katalogen (samme inngang som skjermen).
		const alle = await core.katalog.hentBerikedePartier(anon);
		const kandidat = alle.find(
			(b) => !core.validering.erRaaDrikkemelk(b.produkt),
		);
		if (!kandidat) throw new Error("ingen kjøpbart katalog-parti i seed");
		beriket = kandidat;

		await ryddTestdata(pg); // idempotens på tvers av kjøringer
		await settOppTestdata(pg, beriket);

		// ---------- (r2) skriv-vei med ekte auth (kari HAR kjøpt) ----------
		try {
			const r2Feil = [];
			kariKlient = lagKlient();
			const inn = await kariKlient.auth.signInWithPassword({
				email: KJOPER_EPOST,
				password: TEST_PASSORD,
			});
			if (inn.error)
				throw new Error(`innlogging ${KJOPER_EPOST}: ${inn.error.message}`);

			const resultat = await modul.sendAnmeldelse(kariKlient, {
				partiId: beriket.parti.id,
				produktId: beriket.produkt.id,
				rating: 5,
				tekst: `${TEKST_MERKE} kari — nydelig vare`,
			});
			let sitat = "";
			if (!resultat.ok) {
				r2Feil.push(`sendAnmeldelse feilet: ${resultat.feil}`);
			} else {
				if (resultat.anmeldelse.verifisert_kjoper !== true)
					r2Feil.push(
						`returnert rad har verifisert_kjoper=${resultat.anmeldelse.verifisert_kjoper} (DB skulle utledet true)`,
					);
				// DB-fasit for raden (uavhengig av PostgREST-returen).
				const dbRad = await pg.query(
					"select verifisert_kjoper, rating from public.anmeldelse where id = $1",
					[resultat.anmeldelse.id],
				);
				if (dbRad.rows.length !== 1 || dbRad.rows[0].verifisert_kjoper !== true)
					r2Feil.push(
						`DB-raden: ${JSON.stringify(dbRad.rows[0] || null)} (forventet verifisert_kjoper=true)`,
					);
				sitat = `anmeldelse ${resultat.anmeldelse.id}: rating=${resultat.anmeldelse.rating}, verifisert_kjoper=${resultat.anmeldelse.verifisert_kjoper} (payload uten flagget; DB: ${JSON.stringify(dbRad.rows[0])})`;
			}
			logg(
				"RUNTIME",
				r2Feil.length === 0,
				"(r2) kjøper skriver via skjermens kodevei → verifisert_kjoper=true satt av DB-trigger",
				r2Feil.length ? r2Feil.join(" | ") : sitat,
			);
			krav.r2 = r2Feil.length === 0;
		} catch (e) {
			logg(
				"RUNTIME",
				false,
				"(r2) skriv-vei med ekte auth",
				String(e.message || e),
			);
		}

		// ---------- (r1) les-vei = DB-aggregat ----------
		try {
			const r1Feil = [];
			const rader = await modul.lesAnmeldelser(anon, {
				partiId: beriket.parti.id,
				produktId: beriket.produkt.id,
			});
			const vurdering = modul.vurderingAvAnmeldelser(rader);
			if (!vurdering) throw new Error("vurderingAvAnmeldelser ga null");

			// SQL-fasit over NØYAKTIG samme utvalg (produkt- eller parti-nivå).
			const fasit = (
				await pg.query(
					`select count(*)::int as antall,
					        round(avg(rating)::numeric, 1)::float8 as snitt,
					        count(*) filter (where verifisert_kjoper)::int as verifiserte
					   from public.anmeldelse
					  where produkt_id = $1 or parti_id = $2`,
					[beriket.produkt.id, beriket.parti.id],
				)
			).rows[0];

			if (vurdering.antall !== fasit.antall)
				r1Feil.push(`antall: kodevei=${vurdering.antall} DB=${fasit.antall}`);
			if (Math.abs(vurdering.snitt - fasit.snitt) > 1e-9)
				r1Feil.push(`snitt: kodevei=${vurdering.snitt} DB=${fasit.snitt}`);
			if (vurdering.antall < 5)
				r1Feil.push(
					`bare ${vurdering.antall} anmeldelser (<5 — snitt vises ikke)`,
				);
			const verifiserteILesing = rader.filter(
				(a) => a.verifisert_kjoper,
			).length;
			if (verifiserteILesing < 1)
				r1Feil.push("ingen rad med verifisert_kjoper=true i read-modellen");
			if (verifiserteILesing !== fasit.verifiserte)
				r1Feil.push(
					`verifiserte: kodevei=${verifiserteILesing} DB=${fasit.verifiserte}`,
				);

			logg(
				"RUNTIME",
				r1Feil.length === 0,
				"(r1) les-vei (anon, skjermens kodevei) == DB-aggregat",
				r1Feil.length
					? r1Feil.join(" | ")
					: `snitt=${vurdering.snitt} antall=${vurdering.antall} verifiserte=${verifiserteILesing} — identisk med SQL (count=${fasit.antall}, round(avg,1)=${fasit.snitt}, verifiserte=${fasit.verifiserte}) for «${beriket.produkt.navn}»`,
			);
			krav.r1 = r1Feil.length === 0;
		} catch (e) {
			logg(
				"RUNTIME",
				false,
				"(r1) les-vei mot DB-aggregat",
				String(e.message || e),
			);
		}

		// ---------- (r3) ikke-kjøper + spoof avvises ----------
		try {
			const r3Feil = [];
			// Finn en seed-bruker som beviselig IKKE har kjøpt varen (DB-fasit).
			let ikkeKjoperEpost = null;
			let ikkeKjoperId = null;
			for (const epost of IKKE_KJOPER_KANDIDATER) {
				const bid = await brukerIdFor(pg, epost);
				const er = await pg.query(
					"select public.er_verifisert_kjoper($1, $2, $3) as v",
					[bid, beriket.parti.id, beriket.produkt.id],
				);
				if (er.rows[0].v === false) {
					ikkeKjoperEpost = epost;
					ikkeKjoperId = bid;
					break;
				}
			}
			if (!ikkeKjoperEpost)
				throw new Error("fant ingen seed-bruker uten kjøp på varen");

			ikkeKjoperKlient = lagKlient();
			const inn = await ikkeKjoperKlient.auth.signInWithPassword({
				email: ikkeKjoperEpost,
				password: TEST_PASSORD,
			});
			if (inn.error)
				throw new Error(`innlogging ${ikkeKjoperEpost}: ${inn.error.message}`);

			// (a) Spoof: eksplisitt verifisert_kjoper=true rett mot PostgREST.
			const spoof = await ikkeKjoperKlient
				.from("anmeldelse")
				.insert({
					parti_id: beriket.parti.id,
					produkt_id: beriket.produkt.id,
					bruker_id: ikkeKjoperId,
					rating: 5,
					tekst: `${TEKST_MERKE} spoof-forsøk`,
					verifisert_kjoper: true,
				})
				.select("id, verifisert_kjoper");
			let spoofSitat = "";
			if (!spoof.error) {
				r3Feil.push(
					`spoof-insert ble IKKE avvist (lagret: ${JSON.stringify(spoof.data)})`,
				);
			} else {
				spoofSitat = `«${spoof.error.message}» (code=${spoof.error.code})`;
			}

			// (b) Normal skrive-vei (skjermens kodevei) avvises også.
			const normal = await modul.sendAnmeldelse(ikkeKjoperKlient, {
				partiId: beriket.parti.id,
				produktId: beriket.produkt.id,
				rating: 4,
				tekst: `${TEKST_MERKE} ikke-kjøper`,
			});
			if (normal.ok)
				r3Feil.push("ikke-kjøper fikk skrive via sendAnmeldelse (RLS-hull)");

			// (c) Og skrive-flaten ville ikke vist seg: kanSkriveAnmeldelse=false.
			const tilgang = await modul.kanSkriveAnmeldelse(ikkeKjoperKlient, {
				partiId: beriket.parti.id,
				produktId: beriket.produkt.id,
			});
			if (tilgang.kan !== false || tilgang.grunn !== "ikke_kjopt")
				r3Feil.push(
					`kanSkriveAnmeldelse ga ${JSON.stringify(tilgang)} (forventet ikke_kjopt)`,
				);

			// (d) 0 rader lagret for ikke-kjøperen.
			const antallLagret = (
				await pg.query(
					"select count(*)::int as n from public.anmeldelse where bruker_id = $1 and (produkt_id = $2 or parti_id = $3)",
					[ikkeKjoperId, beriket.produkt.id, beriket.parti.id],
				)
			).rows[0].n;
			// settOppTestdata la inn én rad for inntil 4 av kandidatene — de har
			// tekst-merke og verifisert_kjoper=false. Spoof-/normal-forsøkene over
			// skal IKKE ha lagt til flere enn setup-raden.
			if (antallLagret > 1)
				r3Feil.push(
					`${antallLagret} rader lagret for ikke-kjøper (forventet ≤1 fra setup)`,
				);
			const verifisertLagret = (
				await pg.query(
					"select count(*)::int as n from public.anmeldelse where bruker_id = $1 and verifisert_kjoper",
					[ikkeKjoperId],
				)
			).rows[0].n;
			if (verifisertLagret !== 0)
				r3Feil.push(
					`ikke-kjøper har ${verifisertLagret} verifiserte anmeldelser`,
				);

			logg(
				"RUNTIME",
				r3Feil.length === 0,
				"(r3) ikke-kjøper/spoof: klient kan ikke sette verifisert_kjoper, RLS avviser",
				r3Feil.length
					? r3Feil.join(" | ")
					: `spoof-insert avvist av RLS: ${spoofSitat}; sendAnmeldelse → «${normal.ok ? "" : normal.feil}»; kanSkriveAnmeldelse → ikke_kjopt; 0 verifiserte rader for ${ikkeKjoperEpost}`,
			);
			krav.r3 = r3Feil.length === 0;
		} catch (e) {
			logg("RUNTIME", false, "(r3) ikke-kjøper/spoof", String(e.message || e));
		}

		// ---------- (w) web-kryssjekk (servert HTML, samme base-data) ----------
		let basisUrl = process.env.VERIFY_WEB_URL || null;
		try {
			const wFeil = [];
			if (!basisUrl) {
				const webEnv = {
					NEXT_PUBLIC_SUPABASE_URL: apiUrl,
					NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNokkel,
				};
				const bygg = kjør(["pnpm", "--filter", "web", "build"], {
					env: webEnv,
				});
				if (bygg.kode !== 0)
					throw new Error(`next build feilet: ${bygg.ut.slice(-1500)}`);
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

			const url = `${basisUrl}/vare/${beriket.parti.id}`;
			const res = curl(url);
			if (!res.ok) throw new Error(`curl ${url} → HTTP ${res.status}`);
			const tekst = htmlTilTekst(res.body);
			if (!tekst.includes(beriket.produkt.navn))
				wFeil.push(`web-HTML mangler produktnavn «${beriket.produkt.navn}»`);
			// Ærlig statusrapport: webs anmeldelses-flate er WEB-T33 (ikke bygget).
			const webViserAnmeldelser = /anmeldelse/i.test(tekst);
			const utdrag = tekst
				.slice(
					Math.max(0, tekst.indexOf(beriket.produkt.navn) - 40),
					tekst.indexOf(beriket.produkt.navn) +
						beriket.produkt.navn.length +
						60,
				)
				.trim();
			logg(
				"RUNTIME",
				wFeil.length === 0,
				"(w) web-kryssjekk: samme base-data servert på /vare/<parti_id>",
				wFeil.length
					? wFeil.join(" | ")
					: `HTTP 200 ${url}; HTML-utdrag: «${utdrag}»; webs anmeldelses-flate ${webViserAnmeldelser ? "viser anmeldelser" : "er ikke bygget ennå (WEB-T33) — formel-/format-paritet håndhevet statisk i (s2)"}`,
			);
			krav.w = wFeil.length === 0;
		} catch (e) {
			logg("RUNTIME", false, "(w) web-kryssjekk", String(e.message || e));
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
	} catch (e) {
		logg("RUNTIME", false, "oppsett (stack/testdata)", String(e.message || e));
	} finally {
		try {
			if (kariKlient) await kariKlient.auth.signOut();
		} catch {}
		try {
			if (ikkeKjoperKlient) await ikkeKjoperKlient.auth.signOut();
		} catch {}
		if (pg) {
			try {
				await ryddTestdata(pg);
			} catch (e) {
				console.error("teardown:", String(e.message || e));
			}
			try {
				await pg.end();
			} catch {}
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
		`verify-MOB-T08: ${grønne.length}/${navn.length} krav grønne (${navn
			.map((k) => `${k}=${krav[k] ? "PASS" : "FAIL"}`)
			.join(" ")})`,
	);
	process.exit(grønne.length === navn.length ? 0 : 1);
}

hoved().catch((e) => {
	console.error("verify-MOB-T08: uventet feil:", e);
	process.exit(1);
});
