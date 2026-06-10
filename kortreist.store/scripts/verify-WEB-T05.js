#!/usr/bin/env node
/**
 * verify-WEB-T05.js — selv-verifisering for WEB-T05 (katalog SSR /butikk +
 * ItemList JSON-LD, = M7 start). Alt kjører mot LOKAL Supabase-stack
 * (byggespec §11) — aldri hosted. Nøkler hentes runtime fra `supabase status`
 * og skrives ALDRI til logg/fil.
 *
 * Krav (ordre WEB-T05 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  mock pensjonert på butikk-stien (kanon §18.5/byggespec §10):
 *       butikk/page.tsx, PartiKort, KatalogFilter, Paginering og
 *       packages/core/web/{db,jsonld}.ts importerer IKKE mock-katalogen
 *       (lib/data / core/web/data); /butikk leser via @kortreist/core/web/db.
 *  (a)  RUNTIME  `curl /butikk` (rå HTTP, UTEN JS-kjøring) → 200 med full
 *       server-rendret HTML: <h1>, varekort (<article>) for første side.
 *  (b)  RUNTIME  gyldig ItemList JSON-LD i dokumentet, lokalt schema-validert
 *       (@context/@type/numberOfItems == antall elementer/ListItem med
 *       sekvensiell position + absolutt url + navn). Varedata fra DB: settet
 *       av parti-URL-er == anon-RLS-katalogen (samme spørring som appens
 *       katalog, jf. verify-WEB-T00 (c) som beviser app == samme DB-sett) —
 *       dvs. samme antall varer som app-katalogen, ikke mock.
 *  (c)  RUNTIME  per varekort, over ALLE paginerte sider (rel="next"-vandring):
 *       pris inkl. 15 % mva («kr N/enhet» == DB pris_grunnlag × 1,15),
 *       enhetspris normalisert («N kr/kg|kr/L|kr/stk» == DB-avledet),
 *       proveny-badge («N % til bonden» == round(parti.proveny_andel × 100)),
 *       kvalitetsklasse-etikett. Antall kort over alle sider == DB-antall.
 *  (d)  RUNTIME  paginering til stede (rel="next" + nav når katalogen er
 *       større enn sidestørrelsen); INGEN infinite-scroll-markør i HTML.
 *  (e)  RUNTIME  filtre virker server-side uten JS: ?rabatt=1 viser nøyaktig
 *       DB-settet med ordinaer_pris > pris_grunnlag (ukurant-rabatt mot
 *       `ordinaer_pris`), og ?klasse=<første i data> viser nøyaktig DB-settet
 *       for klassen (begge målt på ItemList numberOfItems fra curl-HTML).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T05.js
 * (Gjenbruk av kjørende server: sett VERIFY_WEB_URL=http://127.0.0.1:PORT for
 *  å hoppe over build+start — default bygger og starter selv.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const SIDESTORRELSE = 24; // speiler apps/web/src/app/butikk/page.tsx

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
// curl — rå HTTP uten JS-kjøring (ordrekrav: «curl /butikk (UTEN JS)»).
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
// Format-repliker (samme Intl/avrunding som packages/core/web — nb-NO på
// samme Node/ICU som serveren → byte-identisk streng). MVA_VARE = 0.15 (§7).
// ------------------------------------------------------------------
const MVA_VARE = 0.15;
const krFormat = new Intl.NumberFormat("nb-NO", {
	style: "currency",
	currency: "NOK",
	minimumFractionDigits: 0,
	maximumFractionDigits: 0,
});
const jamforTall = new Intl.NumberFormat("nb-NO", {
	minimumFractionDigits: 0,
	maximumFractionDigits: 2,
});
const prisInklMva = (grunnlag) => Math.round(Number(grunnlag) * (1 + MVA_VARE));
const hovedpris = (grunnlag, enhet) =>
	`${krFormat.format(prisInklMva(grunnlag))}/${enhet}`;
function jamforpris(belopPerEnhet, enhet) {
	switch (enhet) {
		case "kg":
			return `${jamforTall.format(belopPerEnhet)} kr/kg`;
		case "g":
			return `${jamforTall.format(belopPerEnhet * 1000)} kr/kg`;
		case "l":
			return `${jamforTall.format(belopPerEnhet)} kr/L`;
		case "ml":
			return `${jamforTall.format(belopPerEnhet * 1000)} kr/L`;
		default:
			return `${jamforTall.format(belopPerEnhet)} kr/stk`;
	}
}
const KLASSE_ETIKETT = {
	"1_kurant": "Klasse 1",
	"2_ukurant": "Klasse 2 — ukurant",
	A: "Klasse A",
	B: "Klasse B",
	E: "Reddet",
};

// ------------------------------------------------------------------
// Lokal stack (runtime-nøkler) + anon-DB-katalog (samme spørring som app/web)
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
			.select("id, navn, kategori, enhet, produsent:produsent_id (id, navn)")
			.order("navn", { ascending: true }),
		sb
			.from("parti")
			.select(
				"id, produkt_id, pris_grunnlag, kvalitetsklasse, status, proveny_andel, ordinaer_pris, hentested",
			)
			.eq("status", "pakket"),
	]);
	if (produktRes.error) throw new Error(`produkt: ${produktRes.error.message}`);
	if (partiRes.error) throw new Error(`parti: ${partiRes.error.message}`);
	return { produkter: produktRes.data || [], partier: partiRes.data || [] };
}

// ------------------------------------------------------------------
// HTML/JSON-LD-hjelpere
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

/**
 * Varekort-blokker, AVGRENSET til </article> — uten avgrensning ville siste
 * blokk per side slukt resten av dokumentet (inkl. RSC-payload med ALLE
 * /vare-URL-er) og find() kunne matchet feil blokk under paginering.
 */
function lesVarekort(html) {
	return html
		.split("<article")
		.slice(1)
		.map((a) =>
			// HTML-kommentarer (Reacts SSR-tekstskiller <!-- -->) er usynlige for
			// mennesker/parsere — normaliseres bort før tekstmatch.
			a.split("</article>")[0].replace(/<!--[\s\S]*?-->/g, ""),
		);
}

/** Lokal schema-validering av ItemList (schema.org-typene som brukes). */
function validerItemList(il) {
	const feil = [];
	if (!il) return ["fant ingen ItemList JSON-LD i dokumentet"];
	if (il.__parsefeil) return [`JSON-LD parser ikke: ${il.__parsefeil}`];
	if (il["@context"] !== "https://schema.org")
		feil.push(`@context=${il["@context"]} != https://schema.org`);
	if (il["@type"] !== "ItemList") feil.push(`@type=${il["@type"]} != ItemList`);
	if (typeof il.name !== "string" || !il.name.trim())
		feil.push("name mangler/tom");
	if (!Number.isInteger(il.numberOfItems))
		feil.push(`numberOfItems=${il.numberOfItems} er ikke heltall`);
	if (!Array.isArray(il.itemListElement)) {
		feil.push("itemListElement er ikke en liste");
		return feil;
	}
	if (il.numberOfItems !== il.itemListElement.length)
		feil.push(
			`numberOfItems=${il.numberOfItems} != antall elementer=${il.itemListElement.length}`,
		);
	il.itemListElement.forEach((el, i) => {
		if (el["@type"] !== "ListItem")
			feil.push(`element ${i}: @type=${el["@type"]} != ListItem`);
		if (el.position !== i + 1)
			feil.push(`element ${i}: position=${el.position} != ${i + 1}`);
		if (typeof el.url !== "string" || !/^https?:\/\/\S+$/.test(el.url))
			feil.push(`element ${i}: url mangler/ugyldig (${el.url})`);
		if (typeof el.name !== "string" || !el.name.trim())
			feil.push(`element ${i}: name mangler/tom`);
	});
	return feil;
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4500) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port 4410–4500"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
}

// ------------------------------------------------------------------
// (s1) STATISK: mock pensjonert på butikk-stien
// ------------------------------------------------------------------
function sjekkStatisk() {
	const MOCK_IMPORT =
		/from\s+["'](?:@\/lib\/data|\.\/data|@kortreist\/core\/web\/data)["']/;
	const filer = [
		["apps/web/src/app/butikk/page.tsx", true],
		["apps/web/src/components/PartiKort.tsx", false],
		["apps/web/src/components/KatalogFilter.tsx", false],
		["apps/web/src/components/Paginering.tsx", false],
		["packages/core/web/db.ts", false],
		["packages/core/web/jsonld.ts", false],
	];
	const feil = [];
	for (const [rel, kreverCoreDb] of filer) {
		const sti = path.join(ROT, rel);
		if (!fs.existsSync(sti)) {
			feil.push(`${rel}: mangler`);
			continue;
		}
		const innhold = fs.readFileSync(sti, "utf8");
		// Kun ekte import-linjer teller (kommentarer kan omtale pensjonen).
		const importLinjer = innhold
			.split("\n")
			.filter((l) => /^\s*(import|export)\b/.test(l) || /\bfrom\s+["']/.test(l))
			.filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"));
		if (importLinjer.some((l) => MOCK_IMPORT.test(l)))
			feil.push(`${rel}: importerer mock-katalogen (lib/data)`);
		if (kreverCoreDb && !innhold.includes("@kortreist/core/web/db"))
			feil.push(`${rel}: leser ikke via @kortreist/core/web/db`);
	}
	if (feil.length) {
		logg(
			"STATISK",
			false,
			"(s1) mock pensjonert på butikk-stien",
			feil.join(" | "),
		);
		return false;
	}
	logg(
		"STATISK",
		true,
		"(s1) mock pensjonert på butikk-stien",
		`${filer.length} filer uten mock-import; /butikk leser via core/web/db`,
	);
	return true;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { s1: true, a: true, b: true, c: true, d: true, e: true };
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
		oppsummerOgAvslutt({
			...krav,
			a: false,
			b: false,
			c: false,
			d: false,
			e: false,
		});
		return;
	}

	let katalog = null;
	try {
		katalog = await hentDbKatalog(apiUrl, anonNøkkel);
	} catch (e) {
		logg("RUNTIME", false, "DB-katalog (anon-RLS)", String(e.message || e));
		oppsummerOgAvslutt({
			...krav,
			a: false,
			b: false,
			c: false,
			d: false,
			e: false,
		});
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
				oppsummerOgAvslutt({
					...krav,
					a: false,
					b: false,
					c: false,
					d: false,
					e: false,
				});
				return;
			}
			const port = await ledigPort(4410);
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

		// ---------- (a) curl /butikk → 200 + full HTML ----------
		const frist = Date.now() + 90 * 1000;
		let side1 = null;
		while (Date.now() < frist) {
			side1 = curl(`${basisUrl}/butikk`);
			if (side1.ok) break;
			await pause(1500);
		}
		if (!side1 || !side1.ok) {
			logg(
				"RUNTIME",
				false,
				"(a) curl /butikk → 200",
				`status=${side1 ? side1.status : "ingen svar"} ${side1 ? side1.feil : ""}`,
			);
			oppsummerOgAvslutt({
				...krav,
				a: false,
				b: false,
				c: false,
				d: false,
				e: false,
			});
			return;
		}
		const html1 = side1.body;
		const kortSide1 = html1.split("<article").length - 1;
		const forventetSide1 = Math.min(SIDESTORRELSE, katalog.partier.length);
		const aFeil = [];
		if (!/<h1[^>]*>\s*Butikk\s*<\/h1>/.test(html1))
			aFeil.push("mangler <h1>Butikk</h1>");
		if (kortSide1 !== forventetSide1)
			aFeil.push(`varekort på side 1: ${kortSide1} != ${forventetSide1}`);
		logg(
			"RUNTIME",
			aFeil.length === 0,
			"(a) curl /butikk uten JS → full HTML med varekort",
			aFeil.length
				? aFeil.join(" | ")
				: `200 OK; ${kortSide1} server-rendrede varekort på side 1 (sidestørrelse ${SIDESTORRELSE})`,
		);
		if (aFeil.length) krav.a = false;

		// ---------- (b) ItemList JSON-LD: schema + DB-paritet ----------
		const ld = lesLdJson(html1);
		const itemList = ld.find((b) => b && b["@type"] === "ItemList");
		const bFeil = validerItemList(itemList);
		if (bFeil.length === 0) {
			const dbIdSett = new Set(katalog.partier.map((t) => t.id));
			const webIdSett = new Set(
				itemList.itemListElement.map((el) => String(el.url).split("/").pop()),
			);
			if (itemList.numberOfItems !== katalog.partier.length)
				bFeil.push(
					`numberOfItems=${itemList.numberOfItems} != DB-katalog=${katalog.partier.length}`,
				);
			for (const id of webIdSett)
				if (!dbIdSett.has(id)) bFeil.push(`web-vare ikke i DB: ${id}`);
			for (const id of dbIdSett)
				if (!webIdSett.has(id)) bFeil.push(`DB-vare mangler i ItemList: ${id}`);
		}
		logg(
			"RUNTIME",
			bFeil.length === 0,
			"(b) ItemList JSON-LD schema-validert + DB-paritet",
			bFeil.length
				? `${bFeil.length} avvik; første 5: ${bFeil.slice(0, 5).join(" | ")}`
				: `ItemList gyldig; ${itemList.numberOfItems} varer == DB-katalogen (samme antall som app-katalogens RLS-spørring); parti-URL-sett identisk`,
		);
		if (bFeil.length) krav.b = false;

		// ---------- (c) alle varekort over alle sider: pris/enhetspris/proveny/klasse ----------
		const artikler = lesVarekort(html1);
		let nesteHref = finnRelNext(html1);
		let sideTeller = 1;
		const cFeil = [];
		while (nesteHref && sideTeller < 30) {
			sideTeller++;
			const res = curl(new URL(nesteHref, basisUrl).href);
			if (!res.ok) {
				cFeil.push(`paginering: ${nesteHref} → status=${res.status}`);
				break;
			}
			artikler.push(...lesVarekort(res.body));
			nesteHref = finnRelNext(res.body);
		}
		if (artikler.length !== katalog.partier.length)
			cFeil.push(
				`varekort over alle sider: ${artikler.length} != DB=${katalog.partier.length}`,
			);
		const produktPerId = new Map(katalog.produkter.map((p) => [p.id, p]));
		let kortOk = 0;
		let eksempel = "";
		for (const parti of katalog.partier) {
			const p = produktPerId.get(parti.produkt_id);
			if (!p) {
				cFeil.push(`parti ${parti.id}: produkt mangler i DB-svar`);
				continue;
			}
			const kort = artikler.find((a) => a.includes(`/vare/${parti.id}`));
			if (!kort) {
				cFeil.push(
					`«${p.navn}» (${parti.id.slice(0, 8)}…): varekort ikke funnet`,
				);
				continue;
			}
			const inkl = prisInklMva(parti.pris_grunnlag);
			const pris = hovedpris(parti.pris_grunnlag, p.enhet);
			const enhPris = jamforpris(inkl, p.enhet);
			const proveny = `${Math.round(Number(parti.proveny_andel) * 100)} % til bonden`;
			const klasse =
				KLASSE_ETIKETT[parti.kvalitetsklasse] || parti.kvalitetsklasse;
			const mangler = [];
			if (!kort.includes(pris)) mangler.push(`pris «${pris}»`);
			if (!kort.includes(`Enhetspris ${enhPris}`))
				mangler.push(`enhetspris «${enhPris}»`);
			if (!kort.includes(proveny)) mangler.push(`proveny «${proveny}»`);
			if (!kort.includes(klasse)) mangler.push(`klasse «${klasse}»`);
			if (mangler.length) {
				cFeil.push(`«${p.navn}»: mangler ${mangler.join(", ")}`);
			} else {
				kortOk++;
				if (!eksempel)
					eksempel = `«${p.navn}»: ${pris}, Enhetspris ${enhPris}, ${proveny}, ${klasse}`;
			}
		}
		logg(
			"RUNTIME",
			cFeil.length === 0,
			"(c) pris inkl. 15 % mva + enhetspris (kr/kg|kr/L|kr/stk) + proveny-badge per kort",
			cFeil.length
				? `${cFeil.length} avvik; første 5: ${cFeil.slice(0, 5).join(" | ")}`
				: `${kortOk}/${katalog.partier.length} varekort verifisert mot DB over ${sideTeller} sider (f.eks. ${eksempel})`,
		);
		if (cFeil.length) krav.c = false;

		// ---------- (d) paginering, ingen infinite scroll ----------
		const dFeil = [];
		const skalPaginere = katalog.partier.length > SIDESTORRELSE;
		if (skalPaginere) {
			if (!finnRelNext(html1)) dFeil.push('rel="next" mangler på side 1');
			if (!/aria-label="Sider"/.test(html1))
				dFeil.push("paginerings-nav mangler");
			if (sideTeller !== Math.ceil(katalog.partier.length / SIDESTORRELSE))
				dFeil.push(
					`antall sider fulgt=${sideTeller} != forventet ${Math.ceil(katalog.partier.length / SIDESTORRELSE)}`,
				);
		}
		if (
			/infinite[\s_-]?scroll/i.test(html1) ||
			/IntersectionObserver/.test(html1)
		)
			dFeil.push("infinite-scroll-markør funnet i HTML");
		logg(
			"RUNTIME",
			dFeil.length === 0,
			"(d) paginering (ikke infinite scroll)",
			dFeil.length
				? dFeil.join(" | ")
				: skalPaginere
					? `rel=prev/next-paginering over ${sideTeller} sider; ingen infinite-scroll-markør`
					: "katalogen får plass på én side; ingen infinite-scroll-markør",
		);
		if (dFeil.length) krav.d = false;

		// ---------- (e) filtre server-side: rabatt mot ordinaer_pris + klasse ----------
		const eFeil = [];
		const dbRabatt = katalog.partier.filter(
			(t) =>
				t.ordinaer_pris !== null &&
				Number(t.ordinaer_pris) > Number(t.pris_grunnlag),
		);
		const rabattSvar = curl(`${basisUrl}/butikk?rabatt=1`);
		if (!rabattSvar.ok) {
			eFeil.push(`?rabatt=1 → status=${rabattSvar.status}`);
		} else {
			const il = lesLdJson(rabattSvar.body).find(
				(b) => b && b["@type"] === "ItemList",
			);
			const n = il ? il.numberOfItems : NaN;
			if (n !== dbRabatt.length)
				eFeil.push(
					`?rabatt=1: ItemList=${n} != DB-partier med ordinaer_pris>pris_grunnlag=${dbRabatt.length}`,
				);
		}
		const klasseIData =
			katalog.partier[0] && katalog.partier[0].kvalitetsklasse;
		const klasser = [...new Set(katalog.partier.map((t) => t.kvalitetsklasse))];
		const testKlasse = klasser.sort()[0] || klasseIData;
		if (testKlasse) {
			const dbKlasse = katalog.partier.filter(
				(t) => t.kvalitetsklasse === testKlasse,
			).length;
			const klasseSvar = curl(
				`${basisUrl}/butikk?klasse=${encodeURIComponent(testKlasse)}`,
			);
			if (!klasseSvar.ok) {
				eFeil.push(`?klasse=${testKlasse} → status=${klasseSvar.status}`);
			} else {
				const il = lesLdJson(klasseSvar.body).find(
					(b) => b && b["@type"] === "ItemList",
				);
				const n = il ? il.numberOfItems : NaN;
				if (n !== dbKlasse)
					eFeil.push(`?klasse=${testKlasse}: ItemList=${n} != DB=${dbKlasse}`);
			}
		}
		logg(
			"RUNTIME",
			eFeil.length === 0,
			"(e) filtre uten JS (ukurant-rabatt mot ordinaer_pris, klasse)",
			eFeil.length
				? eFeil.join(" | ")
				: `?rabatt=1 == DB-rabattsett (${dbRabatt.length}); ?klasse=${testKlasse} == DB-klassesett`,
		);
		if (eFeil.length) krav.e = false;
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
		`\n[verify-WEB-T05] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T05] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
