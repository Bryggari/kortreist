#!/usr/bin/env node
/**
 * verify-WEB-T20.js — selv-verifisering for WEB-T20 (fritekst-søk /sok,
 * funksjonsspec §4.1). Alt kjører mot LOKAL Supabase-stack (byggespec §11) —
 * aldri hosted. Nøkler hentes runtime fra `supabase status` og skrives ALDRI
 * til logg/fil. Testspørringene er EKTE navn hentet fra DB runtime (aldri
 * gjettede), og treffsettene valideres mot faktiske DB-rader.
 *
 * Krav (ordre WEB-T20 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  /sok leser via @kortreist/core/web/sok (ilike-spørring i DB);
 *       Sokefelt er ren GET-form mot /sok med name="q", norsk etikett og
 *       44px-target (min-h-11); resultatsiden gjenbruker PartiKort (T05);
 *       core/web/sok.ts bruker ALDRI `.or(` med brukerinput.
 *  (a)  RUNTIME  kjent VARENAVN fra DB som spørring → rå curl-HTML (UTEN JS)
 *       har trefftall fra DB, varekort (<article>) med /vare/<parti-id> for
 *       produktets pakkede partier, og ItemList JSON-LD hvis URL-sett er
 *       NØYAKTIG det forventede DB-settet (søkesemantikk-replika).
 *  (b)  RUNTIME  kjent PRODUSENTNAVN fra DB som spørring → produsentens
 *       pakkede partier er alle i ItemList-settet; settet == DB-replika;
 *       produsentnavnet står i varekortene.
 *  (c)  RUNTIME  tull-spørring → HTTP 200 (IKKE 500), ingen varekort,
 *       tom-tilstand «Ingen treff for …» med forslag (kategorilenker med
 *       EKTE DB-antall) — og /sok uten q → 200 med søkefelt (role=search).
 *  (d)  RUNTIME  kombinerbar med eksisterende filtre: ?q=<produsent>&klasse=K
 *       gir NØYAKTIG DB-settet for produsent-treff ∩ kvalitetsklasse K.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T20.js
 * (Gjenbruk av kjørende server: sett VERIFY_WEB_URL=http://127.0.0.1:PORT for
 *  å hoppe over build+start — default bygger og starter selv.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const SIDESTORRELSE = 24; // speiler apps/web/src/app/sok/page.tsx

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
// curl — rå HTTP uten JS-kjøring (ordrekrav: treff skal stå i curl-HTML).
// ------------------------------------------------------------------
function curl(url) {
	const r = spawnSync(
		"curl",
		[
			"-s",
			"-S",
			"--max-time",
			"20",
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
		feil: r.stderr || "",
	};
}

// ------------------------------------------------------------------
// Søkesemantikk-REPLIKA (speiler packages/core/web/sok.ts nøyaktig):
// per-ord AND innen hver vei (produktnavn | produsentnavn | kategori),
// union på tvers. Forventet treffsett beregnes av DB-rader — aldri gjettet.
// ------------------------------------------------------------------
const KATEGORI_ETIKETT = {
	gronnsaker: "Grønnsaker",
	frukt_baer: "Frukt & bær",
	egg: "Egg",
	honning: "Honning",
	fisk_sjomat: "Fisk & sjømat",
	kjott: "Kjøtt",
	meieri_ost: "Meieri & ost",
	bakst_korn: "Bakst & korn",
	syltetoy_konserves: "Syltetøy & konserves",
	drikke: "Drikke",
	palegg_spekevarer: "Pålegg & spekevarer",
	urter_krydder: "Urter & krydder",
	reddet_mat: "Reddet mat",
};

function sokeOrd(sporring) {
	return sporring
		.slice(0, 80)
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 8);
}

function kategoriTreff(ord) {
	if (ord.length === 0) return [];
	return Object.keys(KATEGORI_ETIKETT).filter((k) => {
		const etikett = KATEGORI_ETIKETT[k].toLowerCase();
		const verdi = k.replace(/_/g, " ");
		return ord.every((o) => etikett.includes(o) || verdi.includes(o));
	});
}

/** Forventede parti-id-er for en spørring, beregnet av DB-katalogen. */
function forventetPartiSett(sporring, katalog) {
	const ord = sokeOrd(sporring);
	if (ord.length === 0) return new Set();
	const kategorier = new Set(kategoriTreff(ord));
	const produktIder = new Set();
	for (const p of katalog.produkter) {
		const navn = (p.navn || "").toLowerCase();
		const produsentNavn = (
			(p.produsent && p.produsent.navn) ||
			""
		).toLowerCase();
		const navnTreff = ord.every((o) => navn.includes(o));
		const produsentTreff =
			produsentNavn && ord.every((o) => produsentNavn.includes(o));
		const kategoriTreff_ = kategorier.has(p.kategori);
		if (navnTreff || produsentTreff || kategoriTreff_) produktIder.add(p.id);
	}
	return new Set(
		katalog.partier
			.filter((t) => produktIder.has(t.produkt_id))
			.map((t) => t.id),
	);
}

/** Samme escaping som React server-rendrer tekstnoder med. */
function htmlEscape(s) {
	return s
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#x27;");
}

// ------------------------------------------------------------------
// Lokal stack (runtime-nøkler) + anon-DB-katalog (samme RLS som web)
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

async function hentDbKatalog(apiUrl, anonNøkkel) {
	const { createClient } = require("@supabase/supabase-js");
	const sb = createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
	const [produktRes, partiRes] = await Promise.all([
		sb
			.from("produkt")
			.select("id, navn, kategori, produsent:produsent_katalog(id, navn)")
			.order("navn", { ascending: true }),
		sb
			.from("parti")
			.select("id, produkt_id, kvalitetsklasse, status")
			.eq("status", "pakket"),
	]);
	if (produktRes.error) throw new Error(`produkt: ${produktRes.error.message}`);
	if (partiRes.error) throw new Error(`parti: ${partiRes.error.message}`);
	return { produkter: produktRes.data || [], partier: partiRes.data || [] };
}

// ------------------------------------------------------------------
// HTML/JSON-LD-hjelpere (samme avgrensninger som verify-WEB-T05)
// ------------------------------------------------------------------
function lesLdJson(html) {
	const blokker = [];
	const re = /<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g;
	let m;
	while ((m = re.exec(html)) !== null) {
		try {
			blokker.push(JSON.parse(m[1]));
		} catch (e) {
			blokker.push({ __parsefeil: String(e.message || e) });
		}
	}
	return blokker;
}

function finnRelNext(html) {
	const anker = html.match(/<a\b[^>]*\brel="next"[^>]*>/);
	if (!anker) return null;
	const href = anker[0].match(/href="([^"]+)"/);
	return href ? href[1].replace(/&amp;/g, "&") : null;
}

/** Varekort-blokker, avgrenset til </article> (jf. verify-WEB-T05). */
function lesVarekort(html) {
	return html
		.split("<article")
		.slice(1)
		.map((a) => a.split("</article>")[0].replace(/<!--[\s\S]*?-->/g, ""));
}

/** Følg rel=next og samle varekort-blokker over alle sider. */
function alleVarekort(basisUrl, førsteHtml) {
	const kort = lesVarekort(førsteHtml);
	let neste = finnRelNext(førsteHtml);
	let sider = 1;
	while (neste && sider < 30) {
		sider++;
		const res = curl(new URL(neste, basisUrl).href);
		if (!res.ok)
			return { kort, sider, feil: `${neste} → status=${res.status}` };
		kort.push(...lesVarekort(res.body));
		neste = finnRelNext(res.body);
	}
	return { kort, sider, feil: null };
}

/** Parti-id-er fra varekortenes /vare/-lenker. */
function partiIderFraKort(kort) {
	const ider = new Set();
	for (const k of kort) {
		const m = k.match(/\/vare\/([0-9a-f-]{36})/);
		if (m) ider.add(m[1]);
	}
	return ider;
}

function settLikhet(navn, faktisk, forventet, feil) {
	if (faktisk.size !== forventet.size)
		feil.push(`${navn}: antall ${faktisk.size} != forventet ${forventet.size}`);
	for (const id of faktisk)
		if (!forventet.has(id)) feil.push(`${navn}: uventet treff ${id}`);
	for (const id of forventet)
		if (!faktisk.has(id)) feil.push(`${navn}: mangler DB-treff ${id}`);
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4600) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4510–4600"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

// ------------------------------------------------------------------
// (s1) STATISK: søkestien er DB-spørring + gjenbruk av T05-kort
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];

	const sokSide = path.join(ROT, "apps/web/src/app/sok/page.tsx");
	const sokefelt = path.join(ROT, "apps/web/src/components/Sokefelt.tsx");
	const coreSok = path.join(ROT, "packages/core/web/sok.ts");
	for (const [sti, navn] of [
		[sokSide, "apps/web/src/app/sok/page.tsx"],
		[sokefelt, "apps/web/src/components/Sokefelt.tsx"],
		[coreSok, "packages/core/web/sok.ts"],
	]) {
		if (!fs.existsSync(sti)) feil.push(`${navn}: mangler`);
	}
	if (feil.length === 0) {
		const side = fs.readFileSync(sokSide, "utf8");
		const felt = fs.readFileSync(sokefelt, "utf8");
		const sok = fs.readFileSync(coreSok, "utf8");

		if (!side.includes("@kortreist/core/web/sok"))
			feil.push("sok/page.tsx leser ikke via @kortreist/core/web/sok");
		if (!/PartiKort/.test(side))
			feil.push("sok/page.tsx gjenbruker ikke PartiKort (T05-varekort)");
		if (!/action="\/sok"/.test(felt) || !/method="get"/.test(felt))
			feil.push("Sokefelt er ikke ren GET-form mot /sok");
		if (!/name="q"/.test(felt)) feil.push('Sokefelt mangler input name="q"');
		if (!/min-h-11/.test(felt))
			feil.push("Sokefelt mangler 44px-target (min-h-11, design-kanon §2/§7)");
		if (!/aria-label="Søk i katalogen"/.test(felt))
			feil.push("Sokefelt mangler norsk aria-label");
		// Kun kodelinjer teller — kommentarer kan omtale forbudet.
		const sokKode = sok
			.split("\n")
			.filter((l) => {
				const t = l.trim();
				return !t.startsWith("//") && !t.startsWith("*") && !t.startsWith("/*");
			})
			.join("\n");
		if (!/\.ilike\(/.test(sokKode))
			feil.push("core/web/sok.ts bruker ikke ilike-spørring i DB");
		if (/\.or\(/.test(sokKode))
			feil.push(
				"core/web/sok.ts bruker .or() — forbudt med brukerinput (PostgREST-injeksjon)",
			);
	}

	logg(
		"STATISK",
		feil.length === 0,
		"(s1) /sok via core/web/sok (ilike), Sokefelt GET ?q= (44px, norsk), PartiKort gjenbrukt",
		feil.length ? feil.join(" | ") : "3 filer verifisert",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { s1: true, a: true, b: true, c: true, d: true };
	let webProsess = null;

	krav.s1 = sjekkStatisk();

	// ---------- lokal stack + DB-katalog ----------
	const status = hentSupabaseStatus();
	const apiUrl = status && status.API_URL;
	const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
	if (!apiUrl || !anonNøkkel || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
		logg(
			"RUNTIME",
			false,
			"lokal Supabase-stack",
			"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm exec supabase start`)",
		);
		oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
		return;
	}

	let katalog = null;
	try {
		katalog = await hentDbKatalog(apiUrl, anonNøkkel);
	} catch (e) {
		logg("RUNTIME", false, "DB-katalog (anon-RLS)", String(e.message || e));
		oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
		return;
	}
	if (katalog.partier.length === 0) {
		logg(
			"RUNTIME",
			false,
			"DB-katalog (anon-RLS)",
			"ingen pakkede partier i katalogen — seed mangler",
		);
		oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
		return;
	}

	// ---------- testspørringer: EKTE navn fra DB (aldri gjettede) ----------
	const produktIderMedParti = new Set(katalog.partier.map((t) => t.produkt_id));
	// Varenavn: korteste navn uten LIKE-spesialtegn blant produkter med
	// kjøpbart parti (deterministisk: lengde, deretter alfabetisk).
	const varekandidater = katalog.produkter
		.filter((p) => produktIderMedParti.has(p.id) && !/[%_\\]/.test(p.navn))
		.sort(
			(x, y) =>
				x.navn.length - y.navn.length || x.navn.localeCompare(y.navn, "nb"),
		);
	// Produsent: flest pakkede partier (deterministisk: antall, så navn).
	const partierPerProdusent = new Map();
	for (const p of katalog.produkter) {
		if (!p.produsent || !p.produsent.navn) continue;
		const antall = katalog.partier.filter((t) => t.produkt_id === p.id).length;
		const e = partierPerProdusent.get(p.produsent.navn) || 0;
		partierPerProdusent.set(p.produsent.navn, e + antall);
	}
	const produsentKandidater = [...partierPerProdusent.entries()]
		.filter(([, antall]) => antall > 0)
		.sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0], "nb"));

	if (varekandidater.length === 0 || produsentKandidater.length === 0) {
		logg(
			"RUNTIME",
			false,
			"testspørringer fra DB",
			"fant ikke varenavn/produsentnavn med pakkede partier",
		);
		oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
		return;
	}
	const VARENAVN = varekandidater[0].navn;
	const VARE_PRODUKT_ID = varekandidater[0].id;
	const PRODUSENTNAVN = produsentKandidater[0][0];
	const TULL = "zq91 finnesikkevare xj77";
	if (forventetPartiSett(TULL, katalog).size !== 0) {
		logg("RUNTIME", false, "tull-spørring", "tull-spørringen traff DB-rader");
		oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
		return;
	}

	try {
		// ---------- web-server: gjenbruk (VERIFY_WEB_URL) eller build+start ----------
		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0) {
				logg("RUNTIME", false, "next build", bygg.ut.slice(-2500));
				oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
				return;
			}
			const port = await ledigPort(4510);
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
		}

		const sokUrl = (q, ekstra) =>
			`${basisUrl}/sok?q=${encodeURIComponent(q)}${ekstra || ""}`;

		// Vent på server via landingssiden /sok (uten q).
		const frist = Date.now() + 90 * 1000;
		let landing = null;
		while (Date.now() < frist) {
			landing = curl(`${basisUrl}/sok`);
			if (landing.ok) break;
			await pause(1500);
		}
		if (!landing || !landing.ok) {
			logg(
				"RUNTIME",
				false,
				"server svarer på /sok",
				`status=${landing ? landing.status : "ingen svar"} ${landing ? landing.feil : ""}`,
			);
			oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
			return;
		}

		// ---------- (a) varenavn-spørring == DB-sett ----------
		const aFeil = [];
		const forventetA = forventetPartiSett(VARENAVN, katalog);
		const egnePartier = katalog.partier
			.filter((t) => t.produkt_id === VARE_PRODUKT_ID)
			.map((t) => t.id);
		const aSvar = curl(sokUrl(VARENAVN));
		if (!aSvar.ok) {
			aFeil.push(`?q=${VARENAVN} → status=${aSvar.status}`);
		} else {
			const html = aSvar.body;
			// Trefftall fra DB i rå HTML (norsk UI).
			const trefftekst = `${forventetA.size} treff for «${htmlEscape(VARENAVN)}»`;
			if (!html.includes(trefftekst))
				aFeil.push(`mangler trefftall «${trefftekst}» i curl-HTML`);
			// Varekort i rå HTML: produktets egne partier som /vare/-lenker.
			const { kort, feil: gangefeil } = alleVarekort(basisUrl, html);
			if (gangefeil) aFeil.push(`paginering: ${gangefeil}`);
			const kortIder = partiIderFraKort(kort);
			for (const id of egnePartier)
				if (!kortIder.has(id))
					aFeil.push(`varekort for eget parti ${id.slice(0, 8)}… mangler`);
			if (!kort.some((k) => k.includes(htmlEscape(VARENAVN))))
				aFeil.push(`varenavnet «${VARENAVN}» står ikke i noe varekort`);
			settLikhet("varekort-sett", kortIder, forventetA, aFeil);
			// ItemList JSON-LD == DB-settet.
			const il = lesLdJson(html).find((b) => b && b["@type"] === "ItemList");
			if (!il) {
				aFeil.push("ItemList JSON-LD mangler");
			} else {
				if (il.numberOfItems !== forventetA.size)
					aFeil.push(
						`ItemList numberOfItems=${il.numberOfItems} != DB=${forventetA.size}`,
					);
				const ldIder = new Set(
					(il.itemListElement || []).map((el) =>
						String(el.url).split("/").pop(),
					),
				);
				settLikhet("ItemList-sett", ldIder, forventetA, aFeil);
			}
			// Søkefeltet står i resultatsiden (GET-form, prefylt).
			if (!/role="search"/.test(html)) aFeil.push("role=search-form mangler");
		}
		logg(
			"RUNTIME",
			aFeil.length === 0,
			`(a) varenavn «${VARENAVN}» → DB-treff i rå curl-HTML`,
			aFeil.length
				? `${aFeil.length} avvik; første 5: ${aFeil.slice(0, 5).join(" | ")}`
				: `${forventetA.size} treff (DB-replika), varekort-sett og ItemList == DB; trefftall i HTML`,
		);
		if (aFeil.length) krav.a = false;

		// ---------- (b) produsentnavn-spørring == produsentens varer ----------
		const bFeil = [];
		const forventetB = forventetPartiSett(PRODUSENTNAVN, katalog);
		const produsentensProdukter = new Set(
			katalog.produkter
				.filter((p) => p.produsent && p.produsent.navn === PRODUSENTNAVN)
				.map((p) => p.id),
		);
		const produsentensPartier = katalog.partier
			.filter((t) => produsentensProdukter.has(t.produkt_id))
			.map((t) => t.id);
		const bSvar = curl(sokUrl(PRODUSENTNAVN));
		if (!bSvar.ok) {
			bFeil.push(`?q=${PRODUSENTNAVN} → status=${bSvar.status}`);
		} else {
			const html = bSvar.body;
			const trefftekst = `${forventetB.size} treff for «${htmlEscape(PRODUSENTNAVN)}»`;
			if (!html.includes(trefftekst))
				bFeil.push(`mangler trefftall «${trefftekst}» i curl-HTML`);
			const { kort, feil: gangefeil } = alleVarekort(basisUrl, html);
			if (gangefeil) bFeil.push(`paginering: ${gangefeil}`);
			const kortIder = partiIderFraKort(kort);
			for (const id of produsentensPartier)
				if (!kortIder.has(id))
					bFeil.push(
						`produsentens parti ${id.slice(0, 8)}… mangler i varekortene`,
					);
			settLikhet("varekort-sett", kortIder, forventetB, bFeil);
			if (!kort.some((k) => k.includes(htmlEscape(PRODUSENTNAVN))))
				bFeil.push(`produsentnavnet står ikke i noe varekort`);
			const il = lesLdJson(html).find((x) => x && x["@type"] === "ItemList");
			if (!il) {
				bFeil.push("ItemList JSON-LD mangler");
			} else {
				const ldIder = new Set(
					(il.itemListElement || []).map((el) =>
						String(el.url).split("/").pop(),
					),
				);
				settLikhet("ItemList-sett", ldIder, forventetB, bFeil);
			}
		}
		logg(
			"RUNTIME",
			bFeil.length === 0,
			`(b) produsentnavn «${PRODUSENTNAVN}» → produsentens varer`,
			bFeil.length
				? `${bFeil.length} avvik; første 5: ${bFeil.slice(0, 5).join(" | ")}`
				: `${produsentensPartier.length} egne partier alle i settet; sett == DB-replika (${forventetB.size})`,
		);
		if (bFeil.length) krav.b = false;

		// ---------- (c) tull-spørring → tom-tilstand (ikke 500) + landing ----------
		const cFeil = [];
		const cSvar = curl(sokUrl(TULL));
		if (cSvar.status !== 200) {
			cFeil.push(
				`?q=<tull> → status=${cSvar.status} (skal være 200, ikke 5xx)`,
			);
		} else {
			const html = cSvar.body;
			if (html.includes("<article")) cFeil.push("tull-spørring viser varekort");
			if (!html.includes(`Ingen treff for «${htmlEscape(TULL)}»`))
				cFeil.push("tom-tilstandsmeldingen «Ingen treff for …» mangler");
			// Forslag med EKTE DB-antall: kategorilenker til /butikk?kategori=…
			const kategorierIDb = new Set(
				katalog.produkter
					.filter((p) => produktIderMedParti.has(p.id))
					.map((p) => p.kategori),
			);
			const forslagLenker = (html.match(/\/butikk\?kategori=/g) || []).length;
			if (forslagLenker < kategorierIDb.size)
				cFeil.push(
					`forslag: ${forslagLenker} kategorilenker < DB-kategorier ${kategorierIDb.size}`,
				);
			// Stikkprøve: én kategoris antall i forslaget == DB-antall.
			const førsteKategori = [...kategorierIDb].sort()[0];
			const antallIDb = katalog.partier.filter((t) => {
				const p = katalog.produkter.find((x) => x.id === t.produkt_id);
				return p && p.kategori === førsteKategori;
			}).length;
			const etikett = htmlEscape(
				KATEGORI_ETIKETT[førsteKategori] || førsteKategori,
			);
			if (!html.includes(`${etikett} (${antallIDb})`))
				cFeil.push(
					`forslaget «${etikett} (${antallIDb})» (ekte DB-antall) mangler`,
				);
			if (lesLdJson(html).some((x) => x && x["@type"] === "ItemList"))
				cFeil.push("tom-tilstand skal ikke ha ItemList JSON-LD");
		}
		// Landing uten q: 200 med søkefelt (GET-form).
		if (!/role="search"/.test(landing.body) || !/name="q"/.test(landing.body))
			cFeil.push("/sok uten q mangler søkefelt (role=search, name=q)");
		logg(
			"RUNTIME",
			cFeil.length === 0,
			"(c) tull-spørring → 200 + tom-tilstand med forslag (ikke 500)",
			cFeil.length
				? cFeil.join(" | ")
				: `200 OK, ingen varekort, norsk tom-tilstand med kategoriforslag (DB-antall); landing OK`,
		);
		if (cFeil.length) krav.c = false;

		// ---------- (d) kombinerbar med eksisterende filtre (?klasse=) ----------
		const dFeil = [];
		const klasserIB = [
			...new Set(
				katalog.partier
					.filter((t) => forventetB.has(t.id))
					.map((t) => t.kvalitetsklasse),
			),
		].sort();
		const testKlasse = klasserIB[0];
		if (!testKlasse) {
			dFeil.push("fant ingen kvalitetsklasse i produsent-treffsettet");
		} else {
			const forventetD = new Set(
				katalog.partier
					.filter(
						(t) => forventetB.has(t.id) && t.kvalitetsklasse === testKlasse,
					)
					.map((t) => t.id),
			);
			const dSvar = curl(
				sokUrl(PRODUSENTNAVN, `&klasse=${encodeURIComponent(testKlasse)}`),
			);
			if (!dSvar.ok) {
				dFeil.push(`?q=…&klasse=${testKlasse} → status=${dSvar.status}`);
			} else {
				const il = lesLdJson(dSvar.body).find(
					(x) => x && x["@type"] === "ItemList",
				);
				if (!il) {
					dFeil.push("ItemList JSON-LD mangler for filtrert søk");
				} else {
					if (il.numberOfItems !== forventetD.size)
						dFeil.push(
							`ItemList=${il.numberOfItems} != DB-sett (treff ∩ klasse)=${forventetD.size}`,
						);
					const ldIder = new Set(
						(il.itemListElement || []).map((el) =>
							String(el.url).split("/").pop(),
						),
					);
					settLikhet("filtrert sett", ldIder, forventetD, dFeil);
				}
				// Filtrert trefftall i HTML («X av N treff … med aktive filtre»).
				if (
					forventetD.size !== forventetB.size &&
					!dSvar.body.includes(
						`${forventetD.size} av ${forventetB.size} treff for «${htmlEscape(PRODUSENTNAVN)}»`,
					)
				)
					dFeil.push("filtrert trefftall (X av N) mangler i HTML");
			}
		}
		logg(
			"RUNTIME",
			dFeil.length === 0,
			"(d) søk kombinert med eksisterende filtre (?klasse=)",
			dFeil.length
				? dFeil.join(" | ")
				: `?q=«${PRODUSENTNAVN}»&klasse=${testKlasse} == DB-settet (treff ∩ klasse)`,
		);
		if (dFeil.length) krav.d = false;
	} finally {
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
	}

	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const alle = Object.entries(krav);
	const feilet = alle.filter(([, ok]) => !ok).map(([k]) => k);
	console.log(
		`\n[verify-WEB-T20] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T20] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
