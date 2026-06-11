#!/usr/bin/env node
/**
 * verify-WEB-T41.js — selv-verifisering for WEB-T41 («Slik rangerer vi
 * varer»-side, juridisk funn #14; angrerettloven § 9 a (1) a + (2)).
 *
 * Alt måles på RÅ curl-HTML (uten JS-kjøring) mot lokal stack — samme
 * mønster som verify-WEB-T05/T27. Region-cookie-kontrakten er
 * lib/region-cookie.ts (kr_region = URL-enkodet JSON {feltId, navn}),
 * feltId hentes fra DB runtime. Søkeordet for ?q-tilstanden er et EKTE
 * produktnavn fra DB — aldri gjettet.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (s) STATISK  app/slik-rangerer-vi/page.tsx finnes, er SSR (ingen
 *      "use client"), bruker TekstSide og har canonical-metadata;
 *      sitemap.ts har "/slik-rangerer-vi" i den statiske listen;
 *      KatalogFilter.tsx og Footer.tsx lenker til /slik-rangerer-vi.
 *  (p) RUNTIME  /slik-rangerer-vi er SSR/curl-lesbar (200): forklarer
 *      hovedparametrene (avstand, pris, kvalitetsklasse, tilgjengelighet,
 *      sted, produsent), sier eksplisitt at det IKKE er betalt plassering
 *      («finnes ikke betalt plassering» + «kan ikke kjøpes»), og oppgir
 *      lovgrunnlaget (angrerettloven § 9 a).
 *  (b) RUNTIME  /butikk UTEN region-cookie: lenke til /slik-rangerer-vi i
 *      rå HTML både i tilbudsflaten (KatalogFilter) og i footer (≥ 2 forekomster).
 *  (c) RUNTIME  /butikk MED Larvik-cookie (felt valgt): samme krav (≥ 2).
 *  (d) RUNTIME  /sok UTEN ?q (landingssiden): lenken i rå HTML (footer, ≥ 1).
 *  (e) RUNTIME  /sok MED ?q: treff-tilstand (ekte produktnavn) har lenken i
 *      tilbudsflaten + footer (≥ 2); tom-tilstand (vrøvle-q) har lenken (≥ 1).
 *  (m) RUNTIME  /sitemap.xml inneholder https://kortreist.store/slik-rangerer-vi
 *      (T09-infra plukker opp den nye offentlige ruten).
 *
 * DB-tilkobling: kun env LOKAL_DB_URL (ev. gitignored .env.local) — aldri i
 * kildekode, logges aldri. Anon-nøkkel runtime fra `supabase status`.
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T41.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT —
 *  serveren må peke på samme lokale DB.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const WEB = path.join(ROT, "apps", "web", "src");
const RUTE = "/slik-rangerer-vi";

const krav = { s: true, p: true, b: true, c: true, d: true, e: true, m: true };
function logg(bokstav, ok, navn, detalj) {
	if (!ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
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
		"[verify-WEB-T41] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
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

// curl — rå HTTP uten JS-kjøring (T05/T27-mønster), med valgfri cookie.
function curl(url, cookie) {
	const args = ["-s", "-S", "--max-time", "30"];
	if (cookie) args.push("-b", cookie);
	args.push("-w", "\n__HTTP_STATUS__:%{http_code}", url);
	const r = spawnSync("curl", args, {
		encoding: "utf8",
		maxBuffer: 64 * 1024 * 1024,
	});
	const ut = r.stdout || "";
	const m = ut.match(/\n__HTTP_STATUS__:(\d+)\s*$/);
	return {
		ok: r.status === 0 && m && m[1] === "200",
		status: m ? Number(m[1]) : 0,
		body: m ? ut.slice(0, m.index) : ut,
		feil: r.stderr || "",
	};
}

function ledigPort(fra) {
	return new Promise((res, rej) => {
		const srv = net.createServer();
		srv.once("error", () => {
			srv.close();
			if (fra < 4990) res(ledigPort(fra + 1));
			else rej(new Error("fant ingen ledig port"));
		});
		srv.listen(fra, "127.0.0.1", () => {
			srv.close(() => res(fra));
		});
	});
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
	if (r.status === 0 && start !== -1 && slutt > start) {
		try {
			return JSON.parse(ut.slice(start, slutt + 1));
		} catch {
			return null;
		}
	}
	return null;
}

/** Fjern kommentarer fra TS/TSX før grep (T23/T26-mønster). */
function utenKommentarer(kode) {
	return kode
		.replace(/\/\*[\s\S]*?\*\//g, "")
		.replace(/^\s*\/\/.*$/gm, "")
		.replace(/\{\s*\/\*[\s\S]*?\*\/\s*\}/g, "");
}

/** Antall lenker til ruten i rå HTML (href="/slik-rangerer-vi"). */
function antallLenker(html) {
	return html.split(`href="${RUTE}"`).length - 1;
}

// ------------------------------------------------------------------
// (s) STATISK
// ------------------------------------------------------------------
function sjekkStatisk() {
	const feil = [];

	const sideSti = path.join(WEB, "app", "slik-rangerer-vi", "page.tsx");
	if (!fs.existsSync(sideSti)) {
		feil.push("app/slik-rangerer-vi/page.tsx mangler");
	} else {
		const kode = utenKommentarer(fs.readFileSync(sideSti, "utf8"));
		if (/"use client"/.test(kode))
			feil.push("page: klient-komponent (skal være SSR/curl-lesbar)");
		if (!/TekstSide/.test(kode))
			feil.push("page: bruker ikke TekstSide (felles juridisk sideramme)");
		if (!kode.includes(`canonical: "https://kortreist.store${RUTE}"`))
			feil.push("page: mangler canonical-metadata");
	}

	const sitemapSti = path.join(WEB, "app", "sitemap.ts");
	if (!fs.existsSync(sitemapSti)) {
		feil.push("app/sitemap.ts mangler");
	} else if (
		!utenKommentarer(fs.readFileSync(sitemapSti, "utf8")).includes(`"${RUTE}"`)
	) {
		feil.push("sitemap.ts: ruten står ikke i den statiske listen");
	}

	for (const navn of ["KatalogFilter.tsx", "Footer.tsx"]) {
		const sti = path.join(WEB, "components", navn);
		if (!fs.existsSync(sti)) {
			feil.push(`components/${navn} mangler`);
		} else if (!utenKommentarer(fs.readFileSync(sti, "utf8")).includes(RUTE)) {
			feil.push(`${navn}: lenker ikke til ${RUTE}`);
		}
	}

	logg(
		"s",
		feil.length === 0,
		"page (SSR, TekstSide, canonical) + sitemap-rute + lenke i KatalogFilter og Footer",
		feil.length === 0 ? "alle statiske krav OK" : feil.join(" | "),
	);
}

// ------------------------------------------------------------------
// hovedløp
// ------------------------------------------------------------------
async function hoved() {
	const DB_URL = lesDbUrl();
	sjekkStatisk();

	const { Client } = require("pg");
	const klient = new Client({ connectionString: DB_URL });
	await klient.connect();

	let webProsess = null;
	try {
		// Larvik-feltet (T26/T29-seed) → cookie-fasit; ekte produktnavn → ?q.
		const larvik = (
			await klient.query(
				"select id, navn from public.nedslagsfelt where navn = 'Larvik'",
			)
		).rows[0];
		if (!larvik) {
			throw new Error(
				"Larvik-feltet mangler i DB — kjør `pnpm exec supabase db reset` (seed) først.",
			);
		}
		const produktRad = (
			await klient.query(
				`select p.navn from public.produkt p
				  join public.parti t on t.produkt_id = p.id
				 where t.status = 'pakket' order by p.navn limit 1`,
			)
		).rows[0];
		if (!produktRad) {
			throw new Error("ingen pakkede partier i DB (er seeden kjørt?)");
		}
		// Første søkeord ≥ 3 tegn fra produktnavnet (sokKatalog er per-ord match).
		const sokeord =
			produktRad.navn.split(/\s+/).find((o) => o.length >= 3) ||
			produktRad.navn;

		// Server: VERIFY_WEB_URL eller build+start (T05/T27-mønster).
		const status = hentSupabaseStatus();
		const apiUrl = status && status.API_URL;
		const anonNøkkel = status && (status.ANON_KEY || status.PUBLISHABLE_KEY);
		if (!apiUrl || !anonNøkkel || !/127\.0\.0\.1|localhost/.test(apiUrl)) {
			throw new Error(
				"supabase status gir ikke lokal API_URL/ANON_KEY (kjør `pnpm exec supabase start`)",
			);
		}

		let basisUrl = process.env.VERIFY_WEB_URL || null;
		if (!basisUrl) {
			const webEnv = {
				NEXT_PUBLIC_SUPABASE_URL: apiUrl,
				NEXT_PUBLIC_SUPABASE_ANON_KEY: anonNøkkel,
			};
			const bygg = kjør(["pnpm", "--filter", "web", "build"], { env: webEnv });
			if (bygg.kode !== 0)
				throw new Error(`next build feilet:\n${bygg.ut.slice(-2500)}`);
			const port = await ledigPort(4450);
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
			const frist = Date.now() + 120 * 1000;
			let oppe = false;
			while (Date.now() < frist) {
				const r = curl(`${basisUrl}${RUTE}`);
				if (r.ok) {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) throw new Error("next start: serveren svarte ikke innen 120s");
		}

		// Region-cookie for Larvik (kontrakten fra lib/region-cookie.ts).
		const larvikCookie = `kr_region=${encodeURIComponent(
			JSON.stringify({ feltId: larvik.id, navn: larvik.navn }),
		)}`;

		// ----------------------------------------------------------
		// (p) Siden: SSR-innhold — parametre + ingen betalt plassering + lovgrunnlag
		// ----------------------------------------------------------
		{
			const pFeil = [];
			const res = curl(`${basisUrl}${RUTE}`);
			if (!res.ok) {
				pFeil.push(`${RUTE} → status=${res.status}`);
			} else {
				const html = res.body;
				if (!/Slik rangerer vi varer/.test(html))
					pFeil.push("tittelen «Slik rangerer vi varer» mangler");
				for (const [navn, re] of [
					["avstand", /avstand/i],
					["pris", /pris/i],
					["kvalitetsklasse", /kvalitetsklasse/i],
					["tilgjengelighet", /tilgjengelig/i],
					["sted", /sted/i],
					["produsent", /produsent/i],
				]) {
					if (!re.test(html))
						pFeil.push(`hovedparameter «${navn}» omtales ikke`);
				}
				if (!/(finnes ikke|ingen) betalt plassering/i.test(html))
					pFeil.push("eksplisitt «ikke betalt plassering»-formulering mangler");
				if (!/kan ikke kjøpes/i.test(html))
					pFeil.push("«rekkefølgen kan ikke kjøpes»-formulering mangler");
				if (!/angrerettloven\s*§\s*9\s*a/i.test(html))
					pFeil.push("lovgrunnlaget (angrerettloven § 9 a) oppgis ikke");
			}
			logg(
				"p",
				pFeil.length === 0,
				`${RUTE} SSR-lesbar: hovedparametre + «ingen betalt plassering» + § 9 a`,
				pFeil.length === 0
					? "avstand/pris/kvalitetsklasse/tilgjengelighet/sted/produsent omtalt; betalt plassering avvist eksplisitt; lovgrunnlag oppgitt"
					: pFeil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (b)+(c) /butikk uten og med region-cookie: lenke i rå HTML
		// ----------------------------------------------------------
		for (const [bokstav, cookie, navn] of [
			["b", undefined, "/butikk UTEN region-cookie"],
			["c", larvikCookie, "/butikk MED Larvik-cookie"],
		]) {
			const res = curl(`${basisUrl}/butikk`, cookie);
			const antall = res.ok ? antallLenker(res.body) : 0;
			logg(
				bokstav,
				res.ok && antall >= 2,
				`${navn}: lenke til ${RUTE} i tilbudsflate + footer`,
				res.ok
					? `${antall} forekomster av href="${RUTE}" (krav ≥ 2)`
					: `status=${res.status}`,
			);
		}

		// ----------------------------------------------------------
		// (d) /sok uten ?q (landingsside): lenke i rå HTML (footer)
		// ----------------------------------------------------------
		{
			const res = curl(`${basisUrl}/sok`);
			const antall = res.ok ? antallLenker(res.body) : 0;
			logg(
				"d",
				res.ok && antall >= 1,
				`/sok UTEN ?q: lenke til ${RUTE}`,
				res.ok
					? `${antall} forekomster av href="${RUTE}" (krav ≥ 1)`
					: `status=${res.status}`,
			);
		}

		// ----------------------------------------------------------
		// (e) /sok med ?q: treff-tilstand (ekte produktnavn) + tom-tilstand
		// ----------------------------------------------------------
		{
			const eFeil = [];
			const treffRes = curl(`${basisUrl}/sok?q=${encodeURIComponent(sokeord)}`);
			if (!treffRes.ok) {
				eFeil.push(`/sok?q=${sokeord} → status=${treffRes.status}`);
			} else {
				if (/Ingen treff for|>0 treff for/.test(treffRes.body))
					eFeil.push(
						`«${sokeord}» (DB-produktnavn) ga 0 treff — treff-tilstanden er ubevist`,
					);
				const antall = antallLenker(treffRes.body);
				if (antall < 2)
					eFeil.push(
						`treff-tilstand: ${antall} forekomster av lenken (krav ≥ 2: tilbudsflate + footer)`,
					);
			}
			const tomRes = curl(`${basisUrl}/sok?q=xqzv-verify-t41-ingen-treff`);
			if (!tomRes.ok) {
				eFeil.push(`/sok?q=<vrøvl> → status=${tomRes.status}`);
			} else if (antallLenker(tomRes.body) < 1) {
				eFeil.push("tom-tilstand: lenken mangler i rå HTML");
			}
			logg(
				"e",
				eFeil.length === 0,
				`/sok MED ?q: lenke til ${RUTE} i treff- og tom-tilstand`,
				eFeil.length === 0
					? `treff-tilstand (?q=${sokeord}) ≥ 2 lenker; tom-tilstand ≥ 1 lenke`
					: eFeil.join(" | "),
			);
		}

		// ----------------------------------------------------------
		// (m) sitemap.xml plukker opp ruten
		// ----------------------------------------------------------
		{
			const res = curl(`${basisUrl}/sitemap.xml`);
			const harRute =
				res.ok &&
				res.body.includes(`<loc>https://kortreist.store${RUTE}</loc>`);
			logg(
				"m",
				harRute,
				`sitemap.xml inneholder https://kortreist.store${RUTE}`,
				res.ok
					? harRute
						? "ruten står i sitemap"
						: "ruten MANGLER i sitemap"
					: `status=${res.status}`,
			);
		}
	} finally {
		if (webProsess && webProsess.pid) {
			try {
				process.kill(-webProsess.pid, "SIGTERM");
			} catch {
				try {
					webProsess.kill("SIGTERM");
				} catch {}
			}
		}
		await klient.end();
	}
}

(async () => {
	let uventet = null;
	try {
		await hoved();
	} catch (feil) {
		uventet = feil;
	}
	if (uventet) {
		console.error("verify-WEB-T41: uventet feil:", uventet);
		process.exit(1);
	}
	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== WEB-T41 verifisering ===");
	for (const [bokstav, ok] of Object.entries(krav))
		console.log(`  ${bokstav}: ${ok ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
})();
