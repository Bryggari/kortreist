#!/usr/bin/env node
/**
 * verify-WEB-T00.js — selv-verifisering for WEB-T00 (data-, bilde- og
 * referanse-paritet med appen). Alt kjører mot LOKAL Supabase-stack
 * (byggespec §11) — aldri hosted.
 *
 * Sjekker (exit 0 KUN hvis alle passerer), merket STATISK/RUNTIME:
 *  (s1) STATISK  seed-drift-gate: supabase/seed.sql er byte-identisk med
 *       regenerert output fra scripts/generer-seed-sql.js (trofast portering
 *       av appens kanoniske seed-kilde — seed-innholdet er IKKE endret).
 *  (s2) STATISK  hemmelighetskontroll: ingen .env-fil tracked i git;
 *       apps/web/.env.local er gitignored. Ingen nøkler/passord i output.
 *  (a)  RUNTIME  backend-seed == kanonisk kilde OG web /butikk == backend:
 *       anon-RLS-katalogen (samme spørringer som web) matcher seed-data.js
 *       (130 produkter, 6 produsenter, hver parti.pris_grunnlag == prisFor),
 *       og /butikk (next build + next start) viser SAMME varer+priser:
 *       ItemList JSON-LD-settet av parti-URL-er == DB-settet, og rendret
 *       pris-streng (inkl. 15 % mva) verifiseres i riktig varekort for
 *       ALLE 130 partier.
 *  (b)  RUNTIME  produktbilder svarer HTTP 200 med image/* fra den delte
 *       Storage-bucketen «seed» for én vare per kategori (13/13) — samme
 *       utvalg også gjennom webets /_next/image (ordre-låst kriterium:
 *       «utvalg på tvers av kategorier»). Alle 130 bilde_url prefiks-sjekkes
 *       mot delt bucket.
 *  (c)  RUNTIME  kari@kunde.no logger inn (lokalt test-passord-fixture) og
 *       appens egne katalog-spørringer (samme select-strenger som
 *       apps/mobil/app/katalog) gir identisk katalog som web. Samme paritet
 *       for produsenten: ole@bonde.no logger inn og appens bondeflate-
 *       spørring (apps/mobil/app/bonde/parti) gir alle Huseby Gård-partier,
 *       som alle finnes på web/butikk.
 *
 * Selvhelende `supabase db reset` (hvis DB-tilstand avviker fra seed) kjøres
 * KUN bak hard lokal-stopp: (i) `supabase status`-URL == http://127.0.0.1:54321,
 * (ii) DB-URL host == 127.0.0.1, (iii) ingen SUPABASE_DB_URL i miljøet og
 * CLI-kallet bruker verken --linked eller --db-url (kan da kun treffe lokal
 * Docker-stack), (iv) eksplisitt aksept via KORTREIST_LOKAL_RESET=1.
 * Uten aksept: exit 1 UTEN reset, med tydelig beskjed.
 * Reset gjenbruker storage-race-retrymønsteret fra verify-WEB-T01.js.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T00.js
 */

const { execSync, spawn, spawnSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const REPO = path.resolve(ROT, "..");
const SEED_SQL = path.join(ROT, "supabase", "seed.sql");

const {
	LOKAL_TEST_PASSORD,
	STORAGE_BUCKET,
	LOKAL_API_URL,
} = require("./lokal-forsokspersoner");

// Kanonisk seed-kilde (samme som generer-seed-sql.js — porteres trofast).
const SEED_DATA_STI =
	process.env.KORTREIST_SEED_DATA ||
	path.resolve(REPO, "byggepakke", "scripts", "seed-data.js");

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

// ------------------------------------------------------------------
// Pris-formatering — replikerer web-rendringen (packages/core):
// prisInklMva = Math.round(pris * (1 + MVA_VARE)); enhetspris = «kr X/enhet»
// via Intl nb-NO (samme Node/ICU som serveren → byte-identisk streng).
// ------------------------------------------------------------------
const krFormat = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 0,
	maximumFractionDigits: 0,
});
function enhetsprisInklMva(prisGrunnlag, enhet, mvaSats) {
	return `${krFormat.format(Math.round(prisGrunnlag * (1 + mvaSats)))}/${enhet}`;
}

// ------------------------------------------------------------------
// Lokal stack: status, nøkler (kun runtime — skrives ALDRI til logg/fil)
// ------------------------------------------------------------------
function hentSupabaseStatus() {
	const r = spawnSync("pnpm", ["exec", "supabase", "status", "-o", "json"], {
		cwd: ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		timeout: 60 * 1000,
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

/** Hard lokal-stopp: alle betingelser må holde FØR noen reset vurderes. */
function lokalGate(status) {
	const feil = [];
	if (!status) feil.push("supabase status svarer ikke (kjør `pnpm db:start`)");
	const apiUrl = status && (status.API_URL || "");
	if (apiUrl !== LOKAL_API_URL)
		feil.push(`API_URL=${apiUrl || "(mangler)"} != ${LOKAL_API_URL}`);
	const dbUrl = status && (status.DB_URL || "");
	if (!/127\.0\.0\.1|localhost/.test(dbUrl))
		feil.push("DB_URL er ikke lokal 127.0.0.1");
	if (process.env.SUPABASE_DB_URL)
		feil.push("SUPABASE_DB_URL er satt i miljøet — nekter reset");
	return { ok: feil.length === 0, feil };
}

// Storage-oppstartsrace etter «Restarting containers...» (samme signatur og
// retry-mønster som verify-WEB-T01.js — krav svekkes ikke: godkjent forsøk
// må selv exite 0).
const STORAGE_RACE_MØNSTER =
	/Error status 502|invalid response was received from the upstream server|storage\/v1\/bucket|supabase_storage_\S+ container is not ready/i;

async function ventPåStorageKlar(apiUrl, nøkkel, maksMs) {
	const frist = Date.now() + maksMs;
	while (Date.now() < frist) {
		try {
			const res = await fetch(`${apiUrl}/storage/v1/bucket`, {
				headers: { apikey: nøkkel, Authorization: `Bearer ${nøkkel}` },
				signal: AbortSignal.timeout(5000),
			});
			if (res.ok) return true;
		} catch {
			// stack booter — fortsett å polle
		}
		await pause(2000);
	}
	return false;
}

async function lokalDbReset(apiUrl, nøkkel) {
	const migrasjonsFiler = fs
		.readdirSync(path.join(ROT, "supabase", "migrations"))
		.filter((f) => f.endsWith(".sql"));
	const MAKS = 3;
	let siste = null;
	for (let forsøk = 1; forsøk <= MAKS; forsøk++) {
		// MERK: uten --linked/--db-url → kan kun treffe lokal Docker-stack.
		const r = kjør(["pnpm", "exec", "supabase", "db", "reset"], {
			timeout: 8 * 60 * 1000,
		});
		const applisert = [...r.ut.matchAll(/Applying migration ([^\s.]+\.sql)/g)]
			.length;
		siste = { ...r, forsøk };
		if (r.kode === 0) return siste;
		const erStorageRace =
			applisert === migrasjonsFiler.length && STORAGE_RACE_MØNSTER.test(r.ut);
		if (!erStorageRace || forsøk === MAKS) return siste;
		console.log(
			`[RUNTIME] INFO db reset forsøk ${forsøk}/${MAKS}: storage-oppstartsrace etter alle ${applisert} migrasjoner — venter på storage og prøver igjen`,
		);
		await ventPåStorageKlar(apiUrl, nøkkel, 120 * 1000);
		await pause(3000);
	}
	return siste;
}

// ------------------------------------------------------------------
// Kanonisk forventning fra seed-kilden (porteres trofast — endres ikke)
// ------------------------------------------------------------------
function byggForventning() {
	const seed = require(SEED_DATA_STI);
	const { PRODUSENTER, PRODUKTER, prisFor, MVA_VARE } = seed;
	const produsentNavn = new Map(PRODUSENTER.map((p) => [p.nokkel, p.navn]));
	const perProdukt = new Map(); // "kategori|navn" → { pris, enhet, produsent }
	for (const p of PRODUKTER) {
		perProdukt.set(`${p.kategori}|${p.navn}`, {
			pris: prisFor(p),
			enhet: p.enhet,
			produsent: produsentNavn.get(p.produsent_nokkel),
		});
	}
	const kategorier = [...new Set(PRODUKTER.map((p) => p.kategori))].sort();
	const ole = PRODUSENTER.find((p) => p.nokkel === "ole");
	return {
		antallProdukter: PRODUKTER.length,
		produsenter: [...new Set(PRODUSENTER.map((p) => p.navn))].sort(),
		perProdukt,
		kategorier,
		mvaSats: MVA_VARE,
		oleNavn: ole.navn, // «Huseby Gård»
		oleEpost: ole.epost, // ole@bonde.no
		oleAntallProdukter: PRODUKTER.filter((p) => p.produsent_nokkel === "ole")
			.length,
	};
}

// ------------------------------------------------------------------
// DB-katalog via anon-RLS (samme spørringer som packages/core/web/db.ts)
// ------------------------------------------------------------------
function lagKlient(apiUrl, anonNøkkel) {
	const { createClient } = require("@supabase/supabase-js");
	return createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
}

async function hentDbKatalog(sb) {
	const [produktRes, partiRes] = await Promise.all([
		sb
			.from("produkt")
			.select(
				"id, navn, kategori, enhet, bilde_url, produsent:produsent_id (id, navn)",
			)
			.order("navn", { ascending: true }),
		sb
			.from("parti")
			.select("id, produkt_id, pris_grunnlag, kvalitetsklasse, status")
			.eq("status", "pakket"),
	]);
	if (produktRes.error) throw new Error(`produkt: ${produktRes.error.message}`);
	if (partiRes.error) throw new Error(`parti: ${partiRes.error.message}`);
	return { produkter: produktRes.data || [], partier: partiRes.data || [] };
}

/** Sammenligner DB-katalogen med kanonisk seed-kilde. Returnerer feil-liste. */
function diffDbMotSeed(katalog, forventet) {
	const feil = [];
	const { produkter, partier } = katalog;
	if (produkter.length !== forventet.antallProdukter)
		feil.push(
			`antall produkter: db=${produkter.length} seed=${forventet.antallProdukter}`,
		);
	const dbProdusenter = [
		...new Set(produkter.map((p) => p.produsent && p.produsent.navn)),
	].sort();
	if (JSON.stringify(dbProdusenter) !== JSON.stringify(forventet.produsenter))
		feil.push(
			`produsent-sett: db=[${dbProdusenter}] seed=[${forventet.produsenter}]`,
		);
	const partiPerProdukt = new Map(partier.map((t) => [t.produkt_id, t]));
	for (const p of produkter) {
		const nøkkel = `${p.kategori}|${p.navn}`;
		const f = forventet.perProdukt.get(nøkkel);
		if (!f) {
			feil.push(`ukjent produkt i db (ikke i seed-kilden): ${nøkkel}`);
			continue;
		}
		if ((p.produsent && p.produsent.navn) !== f.produsent)
			feil.push(
				`${nøkkel}: produsent db=${p.produsent?.navn} seed=${f.produsent}`,
			);
		if (p.enhet !== f.enhet)
			feil.push(`${nøkkel}: enhet db=${p.enhet} seed=${f.enhet}`);
		const parti = partiPerProdukt.get(p.id);
		if (!parti) {
			feil.push(`${nøkkel}: mangler pakket parti i db`);
			continue;
		}
		if (Number(parti.pris_grunnlag) !== f.pris)
			feil.push(
				`${nøkkel}: pris db=${parti.pris_grunnlag} seed(prisFor)=${f.pris}`,
			);
	}
	if (partier.length !== forventet.antallProdukter)
		feil.push(
			`antall pakkede partier: db=${partier.length} seed=${forventet.antallProdukter}`,
		);
	return feil;
}

// ------------------------------------------------------------------
// Webserver (next build + next start) og HTML/JSON-LD-parsing
// ------------------------------------------------------------------
function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4400) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4310–4400"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

function lesLdJson(html) {
	const blokker = [];
	const re = /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g;
	let m;
	while ((m = re.exec(html)) !== null) {
		try {
			blokker.push(JSON.parse(m[1]));
		} catch {
			// hopp over ugyldig blokk — fanges av sjekkene under
		}
	}
	return blokker;
}

/** href fra <a rel="next" …> (paginert katalog, WEB-T05) — null hvis siste side. */
function finnRelNext(html) {
	const anker = html.match(/<a\b[^>]*\brel="next"[^>]*>/);
	if (!anker) return null;
	const href = anker[0].match(/href="([^"]+)"/);
	return href ? href[1].replace(/&amp;/g, "&") : null;
}

/**
 * Varekort-blokker, AVGRENSET til </article> — uten avgrensning ville siste
 * blokk per side slukt resten av dokumentet (inkl. RSC-payload med ALLE
 * /vare-URL-er) og find() kunne matchet feil blokk under paginering (WEB-T05).
 */
function lesVarekort(html) {
	return html
		.split("<article")
		.slice(1)
		.map((a) => a.split("</article>")[0]);
}

async function hoved() {
	const krav = { s1: true, s2: true, a: true, b: true, c: true };
	let webProsess = null;

	// ---------- forutsetning: kanonisk seed-kilde finnes ----------
	if (!fs.existsSync(SEED_DATA_STI)) {
		logg(
			"STATISK",
			false,
			"seed-kilde",
			`finner ikke ${SEED_DATA_STI} (sett KORTREIST_SEED_DATA)`,
		);
		process.exit(1);
	}

	// ---------- (s1) STATISK: seed-drift-gate ----------
	try {
		const før = fs.readFileSync(SEED_SQL);
		const gen = kjør(["node", "scripts/generer-seed-sql.js"], {
			timeout: 2 * 60 * 1000,
		});
		const etter = fs.readFileSync(SEED_SQL);
		const hashFør = crypto.createHash("sha256").update(før).digest("hex");
		const hashEtter = crypto.createHash("sha256").update(etter).digest("hex");
		if (gen.kode !== 0 || hashFør !== hashEtter) {
			fs.writeFileSync(SEED_SQL, før); // gjenopprett committet innhold
			logg(
				"STATISK",
				false,
				"(s1) seed.sql == regenerert fra kanonisk kilde",
				gen.kode !== 0
					? `generator exit=${gen.kode}: ${gen.ut.slice(-400)}`
					: `drift: sha256 ${hashFør.slice(0, 16)}… != ${hashEtter.slice(0, 16)}… (gjenopprettet)`,
			);
			krav.s1 = false;
		} else {
			logg(
				"STATISK",
				true,
				"(s1) seed.sql == regenerert fra kanonisk kilde",
				`sha256 ${hashFør.slice(0, 16)}… byte-identisk (trofast portering, ingen drift)`,
			);
		}
	} catch (e) {
		logg("STATISK", false, "(s1) seed-drift-gate", String(e.message || e));
		krav.s1 = false;
	}

	// ---------- (s2) STATISK: hemmelighetskontroll ----------
	try {
		const tracked = execSync("git ls-files", { cwd: REPO, encoding: "utf8" })
			.split("\n")
			.filter(Boolean);
		const envTracked = tracked.filter(
			(f) => /(^|\/)\.env(\.|$)/.test(f) && !f.endsWith(".env.example"),
		);
		// Repo-relativ sjekk: git løser stien relativt til cwd (monorepo-rot) —
		// ingen antakelse om hvor monorepoet ligger i git-treet.
		const ignorert =
			spawnSync(
				"git",
				["check-ignore", "-q", path.join("apps", "web", ".env.local")],
				{ cwd: ROT },
			).status === 0;
		const envFinnes = fs.existsSync(
			path.join(ROT, "apps", "web", ".env.local"),
		);
		if (envTracked.length || !ignorert || !envFinnes) {
			logg(
				"STATISK",
				false,
				"(s2) hemmelighetskontroll",
				`env-tracked=[${envTracked}] gitignored=${ignorert} finnes=${envFinnes}`,
			);
			krav.s2 = false;
		} else {
			logg(
				"STATISK",
				true,
				"(s2) hemmelighetskontroll",
				"ingen .env tracked; apps/web/.env.local finnes og er gitignored; nøkler/passord logges aldri",
			);
		}
	} catch (e) {
		logg("STATISK", false, "(s2) hemmelighetskontroll", String(e.message || e));
		krav.s2 = false;
	}

	// ---------- lokal stack + nøkler (runtime-forutsetning) ----------
	const status = hentSupabaseStatus();
	const gate = lokalGate(status);
	if (!gate.ok) {
		logg(
			"RUNTIME",
			false,
			"lokal stack",
			`${gate.feil.join("; ")} — start lokal stack med \`pnpm db:start\``,
		);
		oppsummerOgAvslutt(krav, { a: false, b: false, c: false });
		return;
	}
	const apiUrl = status.API_URL;
	const anonNøkkel = status.ANON_KEY || status.PUBLISHABLE_KEY;
	if (!anonNøkkel) {
		logg(
			"RUNTIME",
			false,
			"lokal stack",
			"fant ikke anon-nøkkel i supabase status",
		);
		oppsummerOgAvslutt(krav, { a: false, b: false, c: false });
		return;
	}

	// ---------- (a) RUNTIME: backend-seed == kanonisk kilde ----------
	const forventet = byggForventning();
	if (forventet.mvaSats !== 0.15) {
		logg(
			"RUNTIME",
			false,
			"(a) mva-sats",
			`seed-kilde mva=${forventet.mvaSats} != 0.15`,
		);
		krav.a = false;
	}
	const sb = lagKlient(apiUrl, anonNøkkel);
	let katalog = null;
	try {
		katalog = await hentDbKatalog(sb);
		let avvik = diffDbMotSeed(katalog, forventet);
		if (avvik.length) {
			// Selvheling KUN bak hard lokal-stopp + eksplisitt aksept.
			if (process.env.KORTREIST_LOKAL_RESET === "1") {
				console.log(
					`[RUNTIME] INFO (a) DB avviker fra seed (${avvik.length} avvik) — kjører lokal \`supabase db reset\` (lokal-gate OK, KORTREIST_LOKAL_RESET=1)`,
				);
				const r = await lokalDbReset(apiUrl, anonNøkkel);
				if (r.kode !== 0) {
					logg(
						"RUNTIME",
						false,
						"(a) db reset (selvheling)",
						r.ut.slice(-2000),
					);
					krav.a = false;
				} else {
					katalog = await hentDbKatalog(sb);
					avvik = diffDbMotSeed(katalog, forventet);
				}
			} else {
				avvik.push(
					"selvheling deaktivert: sett KORTREIST_LOKAL_RESET=1 (eller kjør `pnpm db:reset`) for å reseede lokal stack",
				);
			}
		}
		if (krav.a && avvik.length) {
			logg(
				"RUNTIME",
				false,
				"(a) DB == backend-seed",
				`${avvik.length} avvik; første 5: ${avvik.slice(0, 5).join(" | ")}`,
			);
			krav.a = false;
		} else if (krav.a) {
			logg(
				"RUNTIME",
				true,
				"(a) DB == backend-seed",
				`${katalog.produkter.length} produkter, ${katalog.partier.length} pakkede partier, ${forventet.produsenter.length} produsenter (Huseby Gård + seed); alle parti-priser == prisFor(seed-kilden)`,
			);
		}
	} catch (e) {
		logg("RUNTIME", false, "(a) DB == backend-seed", String(e.message || e));
		krav.a = false;
	}

	// ---------- (a fortsatt) RUNTIME: web /butikk == backend ----------
	let webHtml = null;
	let webPartiIdSett = null;
	let webPort = null;
	if (krav.a && katalog) {
		// Bygg og start web mot lokal stack (env injiseres eksplisitt — verdier
		// hentes runtime fra `supabase status`, aldri hardkodet her).
		const webEnv = {
			NEXT_PUBLIC_SUPABASE_URL: apiUrl,
			NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
		};
		const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
		if (bygg.kode !== 0) {
			logg("RUNTIME", false, "(a) next build", bygg.ut.slice(-2500));
			krav.a = false;
		} else {
			webPort = await ledigPort(4310);
			const nextBin = path.join(
				ROT,
				"node_modules",
				"next",
				"dist",
				"bin",
				"next",
			);
			let serverLogg = "";
			webProsess = spawn(
				process.execPath,
				[nextBin, "start", "-p", String(webPort)],
				{
					cwd: path.join(ROT, "apps", "web"),
					env: { ...process.env, ...webEnv, CI: "1", FORCE_COLOR: "0" },
					detached: true,
					stdio: ["ignore", "pipe", "pipe"],
				},
			);
			webProsess.stdout.on("data", (d) => (serverLogg += d));
			webProsess.stderr.on("data", (d) => (serverLogg += d));

			// Poll til /butikk svarer 200 (SSR mot lokal DB ved request-tid).
			const frist = Date.now() + 90 * 1000;
			let svar = null;
			while (Date.now() < frist) {
				try {
					svar = await fetch(`http://127.0.0.1:${webPort}/butikk`, {
						signal: AbortSignal.timeout(15000),
					});
					if (svar.ok) break;
				} catch {
					// serveren booter
				}
				await pause(1500);
			}
			if (!svar || !svar.ok) {
				logg(
					"RUNTIME",
					false,
					"(a) web /butikk svarer 200",
					`status=${svar ? svar.status : "ingen svar"}; serverlogg: ${serverLogg.slice(-1500)}`,
				);
				krav.a = false;
			} else {
				webHtml = await svar.text();
				const ld = lesLdJson(webHtml);
				const itemList = ld.find((b) => b["@type"] === "ItemList");
				const dbIdSett = new Set(katalog.partier.map((t) => t.id));
				const forventetNavn = new Map();
				const produktPerId = new Map(katalog.produkter.map((p) => [p.id, p]));
				for (const t of katalog.partier) {
					const p = produktPerId.get(t.produkt_id);
					if (p) forventetNavn.set(t.id, `${p.navn} — ${p.produsent.navn}`);
				}
				const feil = [];
				if (!itemList) feil.push("fant ingen ItemList JSON-LD i /butikk");
				else {
					if (itemList.numberOfItems !== katalog.partier.length)
						feil.push(
							`numberOfItems=${itemList.numberOfItems} != db=${katalog.partier.length}`,
						);
					webPartiIdSett = new Set();
					for (const el of itemList.itemListElement || []) {
						const id = String(el.url || "")
							.split("/")
							.pop();
						webPartiIdSett.add(id);
						if (!dbIdSett.has(id)) feil.push(`web-vare ikke i db: ${id}`);
						else if (el.name !== forventetNavn.get(id))
							feil.push(
								`navn-avvik for ${id}: web=«${el.name}» db=«${forventetNavn.get(id)}»`,
							);
					}
					for (const id of dbIdSett)
						if (!webPartiIdSett.has(id))
							feil.push(`db-vare mangler på web: ${id}`);
				}

				// Pris-sjekk for ALLE varekort (ikke stikkprøve): hvert pakkede parti
				// i DB skal vise nøyaktig enhetspris inkl. mva i sitt eget kort.
				// slice(1): blokk 0 er <head> + JSON-LD (inneholder ALLE /vare-URL-er)
				// — bare ekte <article>-varekort skal matches.
				// WEB-T05: katalogen er PAGINERT (design-kanon §5) — varekortene
				// samles ved å følge rel="next"-lenkene til siste side; ItemList
				// (side 1) beskriver fortsatt HELE katalogen (kontrakt i core/jsonld).
				let prisOk = 0;
				const artikler = lesVarekort(webHtml);
				let nesteHref = finnRelNext(webHtml);
				let sideTeller = 1;
				while (nesteHref && sideTeller < 30) {
					sideTeller++;
					try {
						const sideRes = await fetch(
							new URL(nesteHref, `http://127.0.0.1:${webPort}`),
							{ signal: AbortSignal.timeout(15000) },
						);
						if (!sideRes.ok) {
							feil.push(`paginering: ${nesteHref} → status=${sideRes.status}`);
							break;
						}
						const sideHtml = await sideRes.text();
						artikler.push(...lesVarekort(sideHtml));
						nesteHref = finnRelNext(sideHtml);
					} catch (e) {
						feil.push(`paginering: ${nesteHref} → ${String(e.message || e)}`);
						break;
					}
				}
				const produktForParti = new Map(
					katalog.produkter.map((p) => [p.id, p]),
				);
				let prisEksempel = "";
				for (const parti of katalog.partier) {
					const p = produktForParti.get(parti.produkt_id);
					if (!p) {
						feil.push(`parti ${parti.id}: fant ikke produktet i db`);
						continue;
					}
					const prisStr = enhetsprisInklMva(
						Number(parti.pris_grunnlag),
						p.enhet,
						forventet.mvaSats,
					);
					const kort = artikler.find((a) => a.includes(`/vare/${parti.id}`));
					if (kort && kort.includes(prisStr)) {
						prisOk++;
						if (!prisEksempel)
							prisEksempel = `${p.kategori}:«${p.navn}»=${prisStr}`;
					} else {
						feil.push(
							`«${p.navn}» (parti ${parti.id.slice(0, 8)}…) mangler pris-streng «${prisStr}» i varekortet`,
						);
					}
				}

				if (feil.length) {
					logg(
						"RUNTIME",
						false,
						"(a) web /butikk == backend",
						`${feil.length} avvik; første 5: ${feil.slice(0, 5).join(" | ")}`,
					);
					krav.a = false;
				} else {
					logg(
						"RUNTIME",
						true,
						"(a) web /butikk == backend",
						`ItemList ${itemList.numberOfItems} varer == db; parti-URL-sett identisk; pris inkl. mva verifisert i ALLE ${prisOk}/${katalog.partier.length} varekort over ${sideTeller} paginerte sider (f.eks. ${prisEksempel})`,
					);
				}
			}
		}
	} else if (krav.a) {
		logg("RUNTIME", false, "(a) web /butikk", "hoppet over — DB-sjekk feilet");
		krav.a = false;
	}

	// ---------- (b) RUNTIME: produktbilder 200 fra delt bucket ----------
	// Akseptkriteriet er låst til ordre WEB-T00 (b): «produktbilder løser 200
	// (ikke 404) for et utvalg på tvers av kategorier» — her: én vare per
	// kategori (13/13), BÅDE direkte fra delt bucket OG gjennom webets
	// /_next/image (representativ dekning). I tillegg prefiks-sjekkes ALLE
	// produkters bilde_url mot delt bucket (statisk strengsjekk, 130/130).
	if (katalog) {
		const feil = [];
		let ok = 0;
		const eksempler = [];
		const utvalg = []; // én per kategori — gjenbrukes for /_next/image
		const bucketPrefiks = `${apiUrl}/storage/v1/object/public/${STORAGE_BUCKET}/`;
		const utenforBucket = katalog.produkter.filter(
			(p) => !p.bilde_url || !p.bilde_url.startsWith(bucketPrefiks),
		);
		if (utenforBucket.length)
			feil.push(
				`${utenforBucket.length}/${katalog.produkter.length} produkter har bilde_url utenfor delt bucket (f.eks. «${utenforBucket[0].navn}»: ${utenforBucket[0].bilde_url || "(tom)"})`,
			);
		for (const kategori of forventet.kategorier) {
			const p = katalog.produkter
				.filter((x) => x.kategori === kategori && x.bilde_url)
				.sort((x, y) => x.navn.localeCompare(y.navn, "nb"))[0];
			if (!p) {
				feil.push(`${kategori}: ingen produkt med bilde_url`);
				continue;
			}
			const prefiks = `${apiUrl}/storage/v1/object/public/${STORAGE_BUCKET}/`;
			if (!p.bilde_url.startsWith(prefiks)) {
				feil.push(
					`${kategori}: bilde_url peker ikke til delt bucket «${STORAGE_BUCKET}»: ${p.bilde_url}`,
				);
				continue;
			}
			utvalg.push(p);
			try {
				const res = await fetch(p.bilde_url, {
					signal: AbortSignal.timeout(15000),
				});
				const type = res.headers.get("content-type") || "";
				const bytes = (await res.arrayBuffer()).byteLength;
				if (res.status === 200 && type.startsWith("image/") && bytes > 500) {
					ok++;
					if (eksempler.length < 2)
						eksempler.push(
							`${kategori}/${path.basename(p.bilde_url)} → 200 ${type} ${bytes}B`,
						);
				} else {
					feil.push(
						`${kategori}: ${p.bilde_url} → status=${res.status} type=${type} bytes=${bytes}`,
					);
				}
			} catch (e) {
				feil.push(`${kategori}: ${p.bilde_url} → ${String(e.message || e)}`);
			}
		}

		// Samme utvalg (én per kategori) gjennom webets /_next/image — web MÅ
		// kunne servere samme bilde; uten kjørende web-server feiler (b) eksplisitt.
		let viaWeb = 0;
		if (webHtml) {
			for (const p of utvalg) {
				try {
					const u = `http://127.0.0.1:${webPort}/_next/image?url=${encodeURIComponent(p.bilde_url)}&w=640&q=75`;
					const res = await fetch(u, { signal: AbortSignal.timeout(20000) });
					const type = res.headers.get("content-type") || "";
					if (res.status === 200 && type.startsWith("image/")) viaWeb++;
					else
						feil.push(
							`/_next/image «${p.navn}» → status=${res.status} type=${type}`,
						);
				} catch (e) {
					feil.push(`/_next/image «${p.navn}» → ${String(e.message || e)}`);
				}
			}
		} else {
			feil.push("web-serveren svarte ikke — /_next/image ikke verifisert");
		}

		if (
			feil.length ||
			ok !== forventet.kategorier.length ||
			viaWeb !== forventet.kategorier.length
		) {
			logg(
				"RUNTIME",
				false,
				"(b) produktbilder 200",
				`${ok}/${forventet.kategorier.length} kategorier OK, via web ${viaWeb}/${forventet.kategorier.length}; feil: ${feil.slice(0, 5).join(" | ")}`,
			);
			krav.b = false;
		} else {
			logg(
				"RUNTIME",
				true,
				"(b) produktbilder 200",
				`${ok}/${forventet.kategorier.length} kategorier fra delt bucket «${STORAGE_BUCKET}» (${eksempler.join("; ")}); ${viaWeb}/${forventet.kategorier.length} samme utvalg verifisert gjennom webets /_next/image`,
			);
		}
	} else {
		logg(
			"RUNTIME",
			false,
			"(b) produktbilder",
			"hoppet over — ingen DB-katalog",
		);
		krav.b = false;
	}

	// ---------- (c) RUNTIME: kari@kunde.no logger inn og ser samme katalog ----------
	try {
		const sbKari = lagKlient(apiUrl, anonNøkkel);
		const inn = await sbKari.auth.signInWithPassword({
			email: "kari@kunde.no",
			password: LOKAL_TEST_PASSORD,
		});
		if (
			inn.error ||
			!inn.data.user ||
			inn.data.user.email !== "kari@kunde.no"
		) {
			throw new Error(`innlogging feilet: ${inn.error?.message || "ukjent"}`);
		}
		// Appens egne katalog-spørringer (samme select-strenger som
		// apps/mobil/app/katalog/index.tsx — katalogskjermen Kari ser i appen).
		const { data: produktData, error: produktFeil } = await sbKari
			.from("produkt")
			.select(
				"id, navn, kategori, enhet, bilde_url, " +
					"produsent:produsent_id (id, navn, reko_ring)",
			)
			.order("navn", { ascending: true });
		if (produktFeil)
			throw new Error(`produkt (som kari): ${produktFeil.message}`);
		const { data: partiData, error: partiFeil } = await sbKari
			.from("parti")
			.select(
				"id, produkt_id, kvalitetsklasse, mengde_tilgjengelig, mengde_reservert, pris_grunnlag",
			)
			.eq("status", "pakket");
		if (partiFeil) throw new Error(`parti (som kari): ${partiFeil.message}`);
		await sbKari.auth.signOut();

		const kariIdSett = new Set((partiData || []).map((t) => t.id));
		const feil = [];
		if ((produktData || []).length !== forventet.antallProdukter)
			feil.push(
				`kari ser ${produktData?.length} produkter, forventet ${forventet.antallProdukter}`,
			);
		if (webPartiIdSett) {
			if (kariIdSett.size !== webPartiIdSett.size)
				feil.push(
					`kari ser ${kariIdSett.size} partier, web viser ${webPartiIdSett.size}`,
				);
			for (const id of kariIdSett)
				if (!webPartiIdSett.has(id)) feil.push(`kari-parti ikke på web: ${id}`);
		} else {
			feil.push(
				"web-katalogen utilgjengelig (a feilet) — kan ikke sammenligne",
			);
		}
		if (feil.length) {
			logg(
				"RUNTIME",
				false,
				"(c) kari@kunde.no ser samme katalog",
				feil.slice(0, 5).join(" | "),
			);
			krav.c = false;
		} else {
			logg(
				"RUNTIME",
				true,
				"(c) kari@kunde.no ser samme katalog",
				`innlogget OK (lokalt test-fixture); appens katalog-spørringer ga ${produktData.length} produkter og ${kariIdSett.size} partier — identisk parti-sett som web/butikk`,
			);
		}
	} catch (e) {
		logg(
			"RUNTIME",
			false,
			"(c) kari@kunde.no ser samme katalog",
			String(e.message || e),
		);
		krav.c = false;
	}

	// ---------- (c fortsatt) RUNTIME: ole@bonde.no — samme paritet for produsenten ----------
	try {
		const sbOle = lagKlient(apiUrl, anonNøkkel);
		const inn = await sbOle.auth.signInWithPassword({
			email: forventet.oleEpost,
			password: LOKAL_TEST_PASSORD,
		});
		if (
			inn.error ||
			!inn.data.user ||
			inn.data.user.email !== forventet.oleEpost
		) {
			throw new Error(`innlogging feilet: ${inn.error?.message || "ukjent"}`);
		}
		// Oles produkter (samme katalog-RLS): settet som tilhører Huseby Gård.
		const { data: oleProdukter, error: pFeil } = await sbOle
			.from("produkt")
			.select("id, navn, produsent:produsent_id (navn)");
		if (pFeil) throw new Error(`produkt (som ole): ${pFeil.message}`);
		const husebyProduktIder = new Set(
			(oleProdukter || [])
				.filter((p) => p.produsent && p.produsent.navn === forventet.oleNavn)
				.map((p) => p.id),
		);
		// Appens egen bondeflate-spørring (samme select-streng som
		// apps/mobil/app/bonde/parti/index.tsx — partilisten Ole ser i appen).
		const { data: oleParti, error: tFeil } = await sbOle
			.from("parti")
			.select(
				"id, produkt_id, kvalitetsklasse, mengde_tilgjengelig, mengde_reservert, status, sporings_id, merking_navn, holdbarhet, opprettet, produkt:produkt_id (navn, kategori)",
			)
			.order("opprettet", { ascending: false });
		if (tFeil) throw new Error(`parti (som ole): ${tFeil.message}`);
		await sbOle.auth.signOut();

		// MERK (scope): basens RLS (parti_select_offentlig_katalog, migr. 0006)
		// gjør ALLE pakkede partier med ledig mengde lesbare for innloggede —
		// appens bondeflate-spørring returnerer derfor også partier utenfor Oles
		// produsent-scope. Det er BASENS dokumenterte oppførsel (samme i app og
		// web; T00 verken legger til eller fjerner tilgang — byggespec §10).
		// Paritetskravet her er presist: NØYAKTIG alle 70 Huseby Gård-partier
		// finnes i svaret og på web. Scope-innstramming av RLS er utenfor T00.
		const olePartiForHuseby = (oleParti || []).filter((t) =>
			husebyProduktIder.has(t.produkt_id),
		);
		const feil = [];
		if (husebyProduktIder.size !== forventet.oleAntallProdukter)
			feil.push(
				`ole/${forventet.oleNavn}: ${husebyProduktIder.size} produkter, seed-kilden sier ${forventet.oleAntallProdukter}`,
			);
		if (olePartiForHuseby.length !== forventet.oleAntallProdukter)
			feil.push(
				`ole ser ${olePartiForHuseby.length} egne partier, forventet ${forventet.oleAntallProdukter}`,
			);
		if (webPartiIdSett) {
			const manglerPåWeb = olePartiForHuseby.filter(
				(t) => !webPartiIdSett.has(t.id),
			);
			if (manglerPåWeb.length)
				feil.push(
					`${manglerPåWeb.length} av Oles partier mangler på web/butikk (f.eks. ${manglerPåWeb[0].id})`,
				);
		} else {
			feil.push(
				"web-katalogen utilgjengelig (a feilet) — kan ikke sammenligne",
			);
		}
		if (feil.length) {
			logg(
				"RUNTIME",
				false,
				"(c) ole@bonde.no ser egne varer",
				feil.slice(0, 5).join(" | "),
			);
			krav.c = false;
		} else {
			logg(
				"RUNTIME",
				true,
				"(c) ole@bonde.no ser egne varer",
				`innlogget OK; appens bondeflate-spørring ga ${olePartiForHuseby.length}/${forventet.oleAntallProdukter} ${forventet.oleNavn}-partier (av ${(oleParti || []).length} synlige totalt under basens katalog-RLS) — alle til stede på web/butikk`,
			);
		}
	} catch (e) {
		logg(
			"RUNTIME",
			false,
			"(c) ole@bonde.no ser egne varer",
			String(e.message || e),
		);
		krav.c = false;
	}

	// ---------- opprydding + oppsummering ----------
	if (webProsess && webProsess.pid) {
		try {
			process.kill(-webProsess.pid, "SIGTERM");
		} catch {
			try {
				webProsess.kill("SIGTERM");
			} catch {
				// allerede død
			}
		}
	}
	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav, overstyr) {
	if (overstyr) Object.assign(krav, overstyr);
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T00 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify:", e);
	process.exit(1);
});
