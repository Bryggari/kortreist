#!/usr/bin/env node
/**
 * verify-MOB-T02.js — selv-verifisering for MOB-T02 (parti_id som kanonisk
 * vare-ID i rute + navigasjon + tilstand, spec/07 §P4; paritet med web
 * /vare/[parti_id] og agent-feed spec/06 §M5). Runtime kjører mot LOKAL
 * Supabase-stack (byggespec §11) — aldri hosted. Nøkler hentes runtime fra
 * `supabase status` og skrives ALDRI til logg/fil.
 *
 * Krav (ordre MOB-T02 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  ingen rest av `[produkt_id]`-rute: app/vare/[parti_id].tsx
 *       finnes, app/vare/[produkt_id].tsx finnes IKKE, og ingen fil i
 *       mobil-treet refererer `vare/[produkt_id]`.
 *  (s2) STATISK  vareruten bærer parti_id: useLocalSearchParams<{ parti_id }>,
 *       parti slås opp med .eq("id", <param>) — og skjermen leser ikke lenger
 *       params.produkt_id.
 *  (s3) STATISK  ingen produkt_id-baserte vare-lenker: hver `/vare/${…}`-
 *       interpolasjon i mobil-treet refererer en parti-navngitt verdi;
 *       katalogkortet lenker via lenkePartiId (parti.id), ikke produkt.id.
 *  (s4) STATISK  deep link-grunnlag: app.json har scheme "kortreist" og
 *       expo-router er aktiv → `kortreist://vare/<parti_id>` resolver til
 *       app/vare/[parti_id].tsx med param-navn parti_id.
 *  (r1) RUNTIME  vare-navigasjon resolver mot eksisterende parti: hent et
 *       reelt parti_id fra lokal DB (anon-nøkkel, samme RLS som appen) og
 *       bekreft at skjermens spørringskjede (parti.id → produkt_id → produkt)
 *       løser opp til et faktisk produkt.
 *  (r2) RUNTIME  deep link `kortreist://vare/<parti_id>` med det reelle
 *       parti_id-et matcher rutefilen (segment-for-segment) og partiet
 *       eksisterer — lenken åpner riktig vare.
 *  (t)  RUNTIME  `tsc --noEmit` grønt i apps/mobil.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-MOB-T02.js
 */

const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const MOBIL_ROT = path.join(ROT, "apps", "mobil");
const MOBIL_APP = path.join(MOBIL_ROT, "app");

const resultater = [];
function logg(klasse, ok, navn, detalj) {
	const status = ok ? "PASS" : "FAIL";
	resultater.push({ klasse, ok, navn, detalj });
	console.log(`[${klasse}] ${status} ${navn}${detalj ? " — " + detalj : ""}`);
}

const rel = (sti) => path.relative(ROT, sti);

function alleKildeFiler(dir) {
	const ut = [];
	for (const navn of fs.readdirSync(dir)) {
		if (navn === "node_modules" || navn === "dist" || navn === ".expo") {
			continue;
		}
		const sti = path.join(dir, navn);
		const st = fs.statSync(sti);
		if (st.isDirectory()) ut.push(...alleKildeFiler(sti));
		else if (/\.(tsx|ts)$/.test(navn)) ut.push(sti);
	}
	return ut;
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
// (s1) STATISK — ingen rest av [produkt_id]-ruten
// ------------------------------------------------------------------
function sjekkRuteFil() {
	const feil = [];
	const nyRute = path.join(MOBIL_APP, "vare", "[parti_id].tsx");
	const gammelRute = path.join(MOBIL_APP, "vare", "[produkt_id].tsx");
	if (!fs.existsSync(nyRute)) {
		feil.push("app/vare/[parti_id].tsx mangler");
	}
	if (fs.existsSync(gammelRute)) {
		feil.push("app/vare/[produkt_id].tsx finnes fortsatt");
	}
	// Ingen fil i mobil-treet (inkl. kommentarer — heller ikke omtale skal
	// peke på den gamle ruten) refererer vare/[produkt_id].
	for (const fil of alleKildeFiler(MOBIL_ROT)) {
		const kilde = fs.readFileSync(fil, "utf8");
		if (kilde.includes("vare/[produkt_id]")) {
			feil.push(`${rel(fil)}: refererer vare/[produkt_id]`);
		}
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s1) ruten er app/vare/[parti_id].tsx — ingen [produkt_id]-rest",
		feil.length ? feil.join(" | ") : "rename verifisert",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (s2) STATISK — vareruten bærer parti_id i param og query
// ------------------------------------------------------------------
function sjekkParam() {
	const feil = [];
	const sti = path.join(MOBIL_APP, "vare", "[parti_id].tsx");
	if (!fs.existsSync(sti)) {
		logg("STATISK", false, "(s2) varerute-param", "rutefil mangler");
		return false;
	}
	const kilde = fs.readFileSync(sti, "utf8");
	const kode = utenKommentarer(kilde);
	if (!/useLocalSearchParams<\{\s*parti_id:\s*string\s*\}>/.test(kode)) {
		feil.push("useLocalSearchParams bærer ikke { parti_id: string }");
	}
	if (/params\.produkt_id/.test(kode)) {
		feil.push("skjermen leser fortsatt params.produkt_id");
	}
	// Kanonisk oppslag: partiet slås opp på sin egen id (parti_id fra URL).
	if (
		!/\.from\(\s*["']parti["']\s*\)[\s\S]{0,200}?\.eq\(\s*["']id["']\s*,\s*partiId\s*\)/.test(
			kode,
		)
	) {
		feil.push('parti slås ikke opp med .eq("id", partiId)');
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s2) vareruten bærer parti_id (param + query)",
		feil.length ? feil.join(" | ") : "param parti_id + parti-oppslag på id",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (s3) STATISK — ingen produkt_id-baserte vare-lenker
// ------------------------------------------------------------------
function sjekkVareLenker() {
	const feil = [];
	let antallLenker = 0;
	for (const fil of alleKildeFiler(MOBIL_ROT)) {
		const kode = utenKommentarer(fs.readFileSync(fil, "utf8"));
		for (const m of kode.matchAll(/\/vare\/\$\{([^}]+)\}/g)) {
			antallLenker++;
			const uttrykk = m[1].trim();
			// Lenkeverdien SKAL være parti-navngitt (lenkePartiId, partiId,
			// parti.id, p.id der p er parti-rad …) og SKAL IKKE være produkt-basert.
			if (/produkt/i.test(uttrykk)) {
				feil.push(`${rel(fil)}: vare-lenke bygges av «${uttrykk}»`);
			} else if (!/parti/i.test(uttrykk)) {
				feil.push(
					`${rel(fil)}: vare-lenke bygges av «${uttrykk}» — ikke sporbart til parti_id`,
				);
			}
		}
	}
	if (antallLenker === 0) {
		feil.push("fant ingen /vare/-lenker i mobil-treet (katalog skal lenke)");
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s3) alle vare-lenker bærer parti_id",
		feil.length
			? feil.join(" | ")
			: `${antallLenker} vare-lenke(r), alle parti-baserte`,
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (s4) STATISK — deep link-grunnlag (scheme + ruteoppløsning)
// ------------------------------------------------------------------
function sjekkDeepLinkGrunnlag() {
	const feil = [];
	const appJsonSti = path.join(MOBIL_ROT, "app.json");
	let scheme = null;
	try {
		const appJson = JSON.parse(fs.readFileSync(appJsonSti, "utf8"));
		scheme = appJson?.expo?.scheme ?? null;
		if (scheme !== "kortreist") {
			feil.push(`app.json expo.scheme er «${scheme}», forventet «kortreist»`);
		}
		const plugins = appJson?.expo?.plugins ?? [];
		if (!plugins.includes("expo-router")) {
			feil.push("expo-router er ikke registrert som plugin i app.json");
		}
	} catch (e) {
		feil.push(`kunne ikke lese app.json: ${e.message}`);
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s4) deep link-grunnlag: scheme «kortreist» + expo-router",
		feil.length ? feil.join(" | ") : `scheme=${scheme}, expo-router aktiv`,
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Lokal Supabase (samme konvensjon som verify-MOB-T01): nøkler runtime
// fra `supabase status -o json`, aldri logget.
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

async function rest(apiUrl, anonNokkel, sti) {
	const res = await fetch(`${apiUrl}/rest/v1/${sti}`, {
		headers: {
			apikey: anonNokkel,
			Authorization: `Bearer ${anonNokkel}`,
		},
	});
	if (!res.ok) {
		throw new Error(`REST ${sti.split("?")[0]} → HTTP ${res.status}`);
	}
	return res.json();
}

// ------------------------------------------------------------------
// (r1) RUNTIME — skjermens spørringskjede resolver et reelt parti_id
// ------------------------------------------------------------------
async function sjekkResolverMotDb(apiUrl, anonNokkel) {
	try {
		// Reelt parti fra lokal DB under SAMME RLS som appen (anon ser kun
		// pakkede partier med ledig mengde — det er katalogens lenkemengde).
		const partier = await rest(
			apiUrl,
			anonNokkel,
			"parti?select=id,produkt_id,status&status=eq.pakket&order=id.asc&limit=1",
		);
		if (!Array.isArray(partier) || partier.length === 0) {
			logg(
				"RUNTIME",
				false,
				"(r1) parti-oppslag",
				"ingen pakkede partier i lokal DB (seed mangler?)",
			);
			return { ok: false, partiId: null };
		}
		const parti = partier[0];

		// Skjermens kjede: parti.id → produkt_id → produkt (med søsken-partier).
		const oppslag = await rest(
			apiUrl,
			anonNokkel,
			`parti?select=id,produkt_id&id=eq.${parti.id}`,
		);
		if (oppslag.length !== 1 || oppslag[0].produkt_id !== parti.produkt_id) {
			logg(
				"RUNTIME",
				false,
				"(r1) parti→produkt_id-oppslag",
				`parti ${parti.id} løste ikke opp konsistent`,
			);
			return { ok: false, partiId: null };
		}
		const produkter = await rest(
			apiUrl,
			anonNokkel,
			`produkt?select=id,navn&id=eq.${parti.produkt_id}`,
		);
		if (produkter.length !== 1) {
			logg(
				"RUNTIME",
				false,
				"(r1) produkt-oppslag",
				`produkt ${parti.produkt_id} ikke lesbart under katalog-RLS`,
			);
			return { ok: false, partiId: null };
		}
		const sosken = await rest(
			apiUrl,
			anonNokkel,
			`parti?select=id&produkt_id=eq.${parti.produkt_id}&status=eq.pakket`,
		);
		const urlPartiIListen = sosken.some((p) => p.id === parti.id);
		logg(
			"RUNTIME",
			urlPartiIListen,
			"(r1) vare-navigasjon resolver mot eksisterende parti",
			`parti ${parti.id} → produkt «${produkter[0].navn}» (${parti.produkt_id}); ` +
				`${sosken.length} søsken-parti(er), URL-partiet i listen: ${urlPartiIListen}`,
		);
		return { ok: urlPartiIListen, partiId: parti.id };
	} catch (e) {
		logg("RUNTIME", false, "(r1) DB-resolusjon", e.message);
		return { ok: false, partiId: null };
	}
}

// ------------------------------------------------------------------
// (r2) RUNTIME — deep link kortreist://vare/<parti_id> åpner riktig vare
// ------------------------------------------------------------------
function sjekkDeepLink(partiId) {
	if (!partiId) {
		logg("RUNTIME", false, "(r2) deep link", "intet reelt parti_id fra (r1)");
		return false;
	}
	const feil = [];
	const lenke = `kortreist://vare/${partiId}`;
	const u = new URL(lenke);
	if (u.protocol !== "kortreist:") {
		feil.push(`protokoll «${u.protocol}» ≠ app.json-scheme «kortreist:»`);
	}
	// expo-router (filbasert): sti vare/<id> → app/vare/[parti_id].tsx.
	// host+pathname fordi kortreist://vare/<id> parses med «vare» som host.
	const segmenter = [u.host, ...u.pathname.split("/").filter(Boolean)];
	const ruteFil = path.join(MOBIL_APP, "vare", "[parti_id].tsx");
	const ruteSegmenter = ["vare", "[parti_id]"];
	let matcher = segmenter.length === ruteSegmenter.length;
	const bundneParams = {};
	if (matcher) {
		for (let i = 0; i < ruteSegmenter.length; i++) {
			const rs = ruteSegmenter[i];
			const m = rs.match(/^\[(.+)\]$/);
			if (m) bundneParams[m[1]] = segmenter[i];
			else if (rs !== segmenter[i]) matcher = false;
		}
	}
	if (!fs.existsSync(ruteFil))
		feil.push("rutefilen app/vare/[parti_id].tsx mangler");
	if (!matcher) {
		feil.push(`lenkesti ${segmenter.join("/")} matcher ikke vare/[parti_id]`);
	}
	if (bundneParams.parti_id !== partiId) {
		feil.push(
			`param parti_id ble «${bundneParams.parti_id}», forventet «${partiId}»`,
		);
	}
	logg(
		"RUNTIME",
		feil.length === 0,
		"(r2) deep link åpner riktig vare",
		feil.length
			? feil.join(" | ")
			: `${lenke} → app/vare/[parti_id].tsx med parti_id=${partiId} (eksisterende parti, jf. r1)`,
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (t) RUNTIME — tsc --noEmit i apps/mobil
// ------------------------------------------------------------------
function sjekkTsc() {
	const r = spawnSync("pnpm", ["exec", "tsc", "--noEmit"], {
		cwd: MOBIL_ROT,
		encoding: "utf8",
		env: { ...process.env, CI: "1", FORCE_COLOR: "0" },
		maxBuffer: 64 * 1024 * 1024,
		timeout: 10 * 60 * 1000,
	});
	const ut = (r.stdout || "") + (r.stderr || "");
	logg(
		"RUNTIME",
		r.status === 0,
		"(t) tsc --noEmit apps/mobil",
		r.status === 0 ? "grønt" : ut.slice(-1500),
	);
	return r.status === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
(async () => {
	const krav = {};
	krav.s1 = sjekkRuteFil();
	krav.s2 = sjekkParam();
	krav.s3 = sjekkVareLenker();
	krav.s4 = sjekkDeepLinkGrunnlag();

	const status = hentSupabaseStatus();
	const apiUrl = status?.API_URL || status?.api_url;
	const anonNokkel = status?.ANON_KEY || status?.anon_key;
	if (!apiUrl || !anonNokkel) {
		logg(
			"RUNTIME",
			false,
			"(r1)+(r2) lokal Supabase",
			"fikk ikke lokal Supabase-status (kjør `supabase start`)",
		);
		krav.r1 = false;
		krav.r2 = false;
	} else {
		const r1 = await sjekkResolverMotDb(apiUrl, anonNokkel);
		krav.r1 = r1.ok;
		krav.r2 = sjekkDeepLink(r1.partiId);
	}
	krav.t = sjekkTsc();

	const alle = Object.values(krav).every(Boolean);
	console.log("");
	console.log(
		`verify-MOB-T02: ${alle ? "ALLE KRAV GRØNNE" : "FEIL"} — ` +
			Object.entries(krav)
				.map(([k, v]) => `${k}=${v ? "PASS" : "FAIL"}`)
				.join(" "),
	);
	process.exit(alle ? 0 : 1);
})().catch((e) => {
	console.error("verify-MOB-T02: uventet feil:", e);
	process.exit(1);
});
