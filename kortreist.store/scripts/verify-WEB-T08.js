#!/usr/bin/env node
/**
 * verify-WEB-T08.js — selv-verifisering for WEB-T08 (offentlig sporingsside
 * SSR /sporing/[sporings_id] + JSON-LD + deterministisk QR). Alt kjører mot
 * LOKAL Supabase-stack (byggespec §11) — aldri hosted. Anon-nøkkel hentes
 * runtime fra `supabase status` og skrives ALDRI til logg/fil.
 *
 * E3 (sporing er audit-kritisk): bevisene under er rå runtime-evidens mot
 * FAKTISKE DB-rader — HTML/JSON-LD sammenlignes felt for felt mot radene
 * supabase leverer, aldri mot antatte verdier.
 *
 * Krav (ordre WEB-T08 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  mock pensjonert på sporing-stien: page.tsx importerer IKKE
 *       lib/data / core/web/data; leser via @kortreist/core/web/db.
 *  (a)  RUNTIME  curl /sporing/<ekte id fra DB> (rå HTTP, UTEN JS) → 200 med
 *       server-rendret HTML: sporings_id, produktnavn og produsentnavn fra
 *       DB-radene står i dokumentet; kjølekjede-merket vises.
 *  (b)  RUNTIME-E3  HELE kjeden curl-lesbar i tid_server-rekkefølge: et
 *       flerledds-testparti (pakket→i_bil→levert appendes idempotent via
 *       LOKAL_DB_URL — simulerer portal-/sjåførskrivingen som eier kjeden;
 *       websiden selv KUN leser). Deretter: hver DB-post står i rå HTML med
 *       hendelses-etikett + <time dateTime="tid_server"> + Intl-formatert
 *       klokkeslett, og dokumentrekkefølgen == DB-rekkefølgen (tid_server ASC).
 *       Append-only lesing bevist: posten som nettopp ble skrevet av
 *       «portalen» er umiddelbart med i curl-svaret.
 *  (c)  RUNTIME  gyldig JSON-LD per side: Product med sku == sporings_id +
 *       url + manufacturer; subjectOf Dataset med kjolekjede_ubrutt;
 *       additionalProperty == DB-postene (antall, sekvens+hendelse i name,
 *       tid_server i value, samme rekkefølge); hasCertification == DB-radene
 *       i verifikasjonsmetadata (0014) for produsent/produkt.
 *  (d)  RUNTIME-E3  QR deterministisk fra sporings_id: QR-SVG i HTML er
 *       byte-identisk over TO uavhengige curl-kall, OG byte-identisk med
 *       referanse-SVG generert i denne prosessen med samme payload som
 *       lib/qr.ts (https://kortreist.store/sporing/<id>) + samme qrcode-
 *       opsjoner + theme-farger lest runtime fra packages/core/theme.ts —
 *       dvs. QR-URL-en matcher lib/qr.ts og er stabil over kall.
 *  (e)  RUNTIME  ukjent sporings_id → 404 (ingen fantomkjeder).
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T08.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");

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
// curl — rå HTTP uten JS-kjøring (ordrekrav: «curl gir hele kjeden»).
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
// Format-/etikett-repliker (samme Intl på samme Node/ICU som serveren →
// byte-identisk streng; samme etikettkilde som page.tsx).
// ------------------------------------------------------------------
const HENDELSE_ETIKETT = {
	pakket: "Pakket",
	i_bil: "I bil",
	levert: "Levert til hentepunkt",
	mottatt: "Mottatt av kunde",
};
function klokkeslett(iso) {
	return new Intl.DateTimeFormat("nb-NO", {
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	}).format(new Date(iso));
}

/** React-SSR escaper tekstnoder (&, <, >, ", ') — speil det i forventninger. */
function htmlEscape(s) {
	return String(s)
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#x27;");
}

// ------------------------------------------------------------------
// Lokal stack (runtime-nøkler, aldri logget) + DB-lesninger via anon-RLS
// (SAMME vei som serveren → identiske strengrepresentasjoner av tid_server).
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

function lagAnonKlient(apiUrl, anonNøkkel) {
	const { createClient } = require("@supabase/supabase-js");
	return createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});
}

// ------------------------------------------------------------------
// E3-fixture: flerledds-kjede. Sporingssiden KUN leser (scope-lås) —
// skrivingen her simulerer portal/sjåfør (samme insert som
// sjafor_bekreft_levering, 0008) og går via LOKAL_DB_URL fra .env.local
// (byggespec §11 build-autonomi). Idempotent: unik (parti_id, sekvens) +
// on conflict do nothing; append-only — ingenting oppdateres/slettes.
// ------------------------------------------------------------------
async function sikreFlerleddsKjede(partiId) {
	require("dotenv").config({ path: path.join(ROT, ".env.local") });
	if (!process.env.LOKAL_DB_URL) {
		throw new Error("LOKAL_DB_URL mangler i .env.local (lokal stack)");
	}
	const { Client } = require("pg");
	const klient = new Client({ connectionString: process.env.LOKAL_DB_URL });
	await klient.connect();
	try {
		await klient.query(
			`insert into public.sporingspost (parti_id, sekvens, hendelse, tid_server)
			 select $1::uuid, s.sekvens, s.hendelse,
			        (select min(tid_server) from public.sporingspost where parti_id = $1::uuid)
			          + s.offset_t
			 from (values (2::bigint, 'i_bil',  interval '2 hours'),
			              (3::bigint, 'levert', interval '6 hours')) as s(sekvens, hendelse, offset_t)
			 on conflict (parti_id, sekvens) do nothing`,
			[partiId],
		);
	} finally {
		await klient.end();
	}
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

/** Alle <svg>…</svg>-blokker i dokumentet. */
function lesSvger(html) {
	return html.match(/<svg[\s\S]*?<\/svg>/g) || [];
}

/** Theme-farger lest runtime fra token-kilden (aldri hardkodet her). */
function lesThemeFarger() {
	const kilde = fs.readFileSync(
		path.join(ROT, "packages", "core", "theme.ts"),
		"utf8",
	);
	const dark = kilde.match(/textPrimary:\s*"(#[0-9A-Fa-f]{6})"/);
	const light = kilde.match(/surface:\s*"(#[0-9A-Fa-f]{6})"/);
	if (!dark || !light) {
		throw new Error("fant ikke textPrimary/surface i packages/core/theme.ts");
	}
	return { dark: dark[1], light: light[1] };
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
// (s1) STATISK: mock pensjonert på sporing-stien
// ------------------------------------------------------------------
function sjekkStatisk() {
	const MOCK_IMPORT =
		/from\s+["'](?:@\/lib\/data|\.\/data|@kortreist\/core\/web\/data)["']/;
	const rel = "apps/web/src/app/sporing/[sporings_id]/page.tsx";
	const sti = path.join(ROT, rel);
	const feil = [];
	if (!fs.existsSync(sti)) {
		feil.push(`${rel}: mangler`);
	} else {
		const innhold = fs.readFileSync(sti, "utf8");
		const importLinjer = innhold
			.split("\n")
			.filter((l) => /^\s*(import|export)\b/.test(l) || /\bfrom\s+["']/.test(l))
			.filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"));
		if (importLinjer.some((l) => MOCK_IMPORT.test(l)))
			feil.push(`${rel}: importerer mock-katalogen (lib/data)`);
		if (!innhold.includes("@kortreist/core/web/db"))
			feil.push(`${rel}: leser ikke via @kortreist/core/web/db`);
	}
	logg(
		"STATISK",
		feil.length === 0,
		"(s1) mock pensjonert på sporing-stien",
		feil.length
			? feil.join(" | ")
			: "page.tsx uten mock-import; leser via @kortreist/core/web/db",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = { s1: true, a: true, b: true, c: true, d: true, e: true };
	let webProsess = null;

	krav.s1 = sjekkStatisk();

	// ---------- lokal stack ----------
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
	const sb = lagAnonKlient(apiUrl, anonNøkkel);

	// ---------- DB-fakta: testpartier (deterministisk valg) ----------
	let partier = null;
	try {
		const res = await sb
			.from("parti")
			.select("id, sporings_id, produkt_id, kvalitetsklasse")
			.eq("status", "pakket")
			.order("sporings_id", { ascending: true });
		if (res.error) throw new Error(res.error.message);
		partier = res.data || [];
		if (partier.length === 0) throw new Error("ingen pakkede partier i DB");
	} catch (e) {
		logg("RUNTIME", false, "DB-partier (anon-RLS)", String(e.message || e));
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
	// Testparti for flerledds-kjeden (b): alfabetisk første sporings_id.
	const kjedeParti = partier[0];
	// Bredde-utvalg for (a)/(c): kjedepartiet + første E-klasse + siste i lista.
	const eParti = partier.find((p) => p.kvalitetsklasse === "E");
	const utvalg = [
		kjedeParti,
		...(eParti && eParti.id !== kjedeParti.id ? [eParti] : []),
		...(partier.length > 1 ? [partier[partier.length - 1]] : []),
	];

	// ---------- E3-fixture: appendér i_bil + levert på kjedepartiet ----------
	try {
		await sikreFlerleddsKjede(kjedeParti.id);
	} catch (e) {
		logg(
			"RUNTIME",
			false,
			"(b) fixture flerledds-kjede",
			String(e.message || e),
		);
		krav.b = false;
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

		// Vent til serveren svarer.
		const frist = Date.now() + 90 * 1000;
		let oppe = false;
		while (Date.now() < frist) {
			const r = curl(`${basisUrl}/sporing/${kjedeParti.sporings_id}`);
			if (r.ok) {
				oppe = true;
				break;
			}
			await pause(1500);
		}
		if (!oppe) {
			logg("RUNTIME", false, "webserver svarer", `${basisUrl} ga aldri 200`);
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

		// ---------- per testparti: hent DB-fasit + curl + valider ----------
		const aFeil = [];
		const bFeil = [];
		const cFeil = [];
		let aOk = 0;
		let cOk = 0;
		let kjedeEvidens = "";

		for (const parti of utvalg) {
			// DB-fasit via SAMME anon-REST-vei som serveren (identiske strenger).
			const [produktRes, posterRes] = await Promise.all([
				sb
					.from("produkt")
					.select(
						"id, navn, produsent_id, produsent:produsent_katalog(id, navn)",
					)
					.eq("id", parti.produkt_id)
					.maybeSingle(),
				sb
					.from("sporingspost")
					.select("sekvens, hendelse, tid_server")
					.eq("parti_id", parti.id)
					.order("tid_server", { ascending: true })
					.order("sekvens", { ascending: true }),
			]);
			if (produktRes.error || !produktRes.data) {
				aFeil.push(`${parti.sporings_id}: produkt-oppslag feilet`);
				continue;
			}
			if (posterRes.error) {
				bFeil.push(`${parti.sporings_id}: sporingspost-oppslag feilet`);
				continue;
			}
			const produkt = produktRes.data;
			const produsent = produkt.produsent;
			const poster = posterRes.data || [];
			const verifRes = await sb
				.from("verifikasjonsmetadata")
				.select("ordning, ekstern_id, verifisert_dato, status")
				.or(
					`and(eier_type.eq.produsent,eier_id.eq.${produkt.produsent_id}),` +
						`and(eier_type.eq.produkt,eier_id.eq.${produkt.id})`,
				);
			const verifikasjoner = verifRes.error ? [] : verifRes.data || [];

			const svar = curl(`${basisUrl}/sporing/${parti.sporings_id}`);
			if (!svar.ok) {
				aFeil.push(`${parti.sporings_id}: status=${svar.status}`);
				continue;
			}
			const html = svar.body;
			const synligTekst = html.replace(/<!--[\s\S]*?-->/g, "");

			// (a) DB-feltene i rå HTML (React-SSR escaper &, <, > i tekstnoder).
			const mangler = [];
			if (!synligTekst.includes(parti.sporings_id)) mangler.push("sporings_id");
			if (!synligTekst.includes(htmlEscape(`Sporing: ${produkt.navn}`)))
				mangler.push(`produktnavn «${produkt.navn}»`);
			if (produsent && !synligTekst.includes(htmlEscape(produsent.navn)))
				mangler.push(`produsentnavn «${produsent.navn}»`);
			if (!synligTekst.includes("Kjølekjede ubrutt"))
				mangler.push("kjølekjede-merket");
			if (!synligTekst.includes("Hendelsesforløp"))
				mangler.push("kjede-seksjonen");
			if (mangler.length) {
				aFeil.push(`${parti.sporings_id}: mangler ${mangler.join(", ")}`);
			} else {
				aOk++;
			}

			// (b) hele kjeden i tid_server-rekkefølge med tid per ledd.
			// NB: React 19-SSR serialiserer time-attributtet som `dateTime=` (verifisert
			// mot faktisk output); aksepter også små bokstaver for robusthet. React
			// legger `<!-- -->`-skilletegn mellom tekstuttrykk — normaliser i blokken.
			let forrigeIndeks = -1;
			for (const post of poster) {
				const etikett = HENDELSE_ETIKETT[post.hendelse] || post.hendelse;
				const idx = Math.max(
					html.indexOf(`dateTime="${post.tid_server}"`),
					html.indexOf(`datetime="${post.tid_server}"`),
				);
				if (idx === -1) {
					bFeil.push(
						`${parti.sporings_id} ledd ${post.sekvens}: tid_server ${post.tid_server} ikke i HTML (datetime-attributt)`,
					);
					continue;
				}
				if (idx <= forrigeIndeks) {
					bFeil.push(
						`${parti.sporings_id} ledd ${post.sekvens}: ute av tid_server-rekkefølge i dokumentet`,
					);
				}
				forrigeIndeks = idx;
				// Etikett + formatert klokkeslett + sekvens skal stå i samme ledd-blokk.
				const blokk = html
					.slice(Math.max(0, idx - 600), idx + 600)
					.replace(/<!--[\s\S]*?-->/g, "");
				if (!blokk.includes(etikett))
					bFeil.push(
						`${parti.sporings_id} ledd ${post.sekvens}: etikett «${etikett}» ikke ved tiden`,
					);
				if (!blokk.includes(klokkeslett(post.tid_server)))
					bFeil.push(
						`${parti.sporings_id} ledd ${post.sekvens}: formatert tid «${klokkeslett(post.tid_server)}» ikke ved leddet`,
					);
				if (!blokk.includes(`Ledd ${post.sekvens}`))
					bFeil.push(
						`${parti.sporings_id} ledd ${post.sekvens}: sekvensnummer ikke ved leddet`,
					);
			}
			if (parti.id === kjedeParti.id) {
				if (poster.length < 3) {
					bFeil.push(
						`kjedepartiet har ${poster.length} poster — fixturen ga ikke pakket→i_bil→levert`,
					);
				} else {
					kjedeEvidens = poster
						.map((p) => `${p.sekvens}:${p.hendelse}@${p.tid_server}`)
						.join(" → ");
				}
			}

			// (c) JSON-LD mot DB-radene.
			const ld = lesLdJson(html);
			const produktLd = ld.find((x) => x && x["@type"] === "Product");
			const feil = [];
			if (!produktLd) {
				feil.push("ingen Product JSON-LD");
			} else {
				if (produktLd["@context"] !== "https://schema.org")
					feil.push("@context != https://schema.org");
				if (produktLd.sku !== parti.sporings_id)
					feil.push(`sku=${produktLd.sku} != sporings_id`);
				if (produktLd.name !== produkt.navn)
					feil.push(`name=${produktLd.name} != DB-produktnavn`);
				if (
					!produktLd.url ||
					!String(produktLd.url).endsWith(`/sporing/${parti.sporings_id}`)
				)
					feil.push("url mangler/peker feil");
				if (
					produsent &&
					(!produktLd.manufacturer ||
						produktLd.manufacturer.name !== produsent.navn)
				)
					feil.push("manufacturer.name != DB-produsentnavn");
				const ds = produktLd.subjectOf;
				if (!ds || ds["@type"] !== "Dataset") {
					feil.push("subjectOf Dataset mangler");
				} else {
					const vm = Array.isArray(ds.variableMeasured)
						? ds.variableMeasured
						: [];
					const kjole = vm.find((v) => v.name === "kjolekjede_ubrutt");
					if (!kjole || typeof kjole.value !== "boolean")
						feil.push("kjolekjede_ubrutt PropertyValue mangler");
				}
				const ap = Array.isArray(produktLd.additionalProperty)
					? produktLd.additionalProperty
					: [];
				if (ap.length !== poster.length) {
					feil.push(
						`additionalProperty=${ap.length} != DB-poster=${poster.length}`,
					);
				} else {
					poster.forEach((post, i) => {
						const el = ap[i];
						if (el.name !== `${post.sekvens}. ${post.hendelse}`)
							feil.push(
								`post ${i}: name=${el.name} != ${post.sekvens}. ${post.hendelse}`,
							);
						if (!String(el.value).includes(post.tid_server))
							feil.push(`post ${i}: value mangler tid_server`);
					});
				}
				const hc = Array.isArray(produktLd.hasCertification)
					? produktLd.hasCertification
					: [];
				if (hc.length !== verifikasjoner.length) {
					feil.push(
						`hasCertification=${hc.length} != DB-verifikasjoner=${verifikasjoner.length}`,
					);
				} else {
					for (const v of verifikasjoner) {
						if (
							!hc.some(
								(c) =>
									c.identifier === v.ekstern_id &&
									c.validFrom === v.verifisert_dato,
							)
						)
							feil.push(
								`verifikasjon ${v.ordning}/${v.ekstern_id} mangler i JSON-LD`,
							);
					}
				}
			}
			if (feil.length) {
				cFeil.push(`${parti.sporings_id}: ${feil.join(" | ")}`);
			} else {
				cOk++;
			}
		}

		logg(
			"RUNTIME",
			aFeil.length === 0,
			"(a) curl /sporing/<id> uten JS → 200 + DB-felter i rå HTML",
			aFeil.length
				? aFeil.slice(0, 5).join(" | ")
				: `${aOk}/${utvalg.length} sider OK (sporings_id, produkt- og produsentnavn fra DB, kjølekjede-merke)`,
		);
		if (aFeil.length) krav.a = false;

		logg(
			"RUNTIME",
			bFeil.length === 0 && kjedeEvidens !== "",
			"(b) E3: hele kjeden i tid_server-rekkefølge i rå HTML (pakket→i_bil→levert)",
			bFeil.length
				? bFeil.slice(0, 5).join(" | ")
				: `kjede curl-lesbar og DB-identisk; evidens: ${kjedeEvidens}`,
		);
		if (bFeil.length || !kjedeEvidens) krav.b = false;

		logg(
			"RUNTIME",
			cFeil.length === 0,
			"(c) JSON-LD: Product+Dataset schema-validert mot DB-rader (poster + verifikasjoner)",
			cFeil.length
				? cFeil.slice(0, 4).join(" | ")
				: `${cOk}/${utvalg.length} sider med gyldig JSON-LD; postene i tid_server-rekkefølge`,
		);
		if (cFeil.length) krav.c = false;

		// ---------- (d) QR deterministisk + matcher lib/qr.ts ----------
		const dFeil = [];
		try {
			const farger = lesThemeFarger();
			const QRCode = require("qrcode");
			// Samme payload som packages/core/web/qr.ts (re-eksportert av lib/qr.ts):
			// sporingUrl(id) = https://kortreist.store/sporing/<id>; samme opsjoner.
			const referanse = (
				await QRCode.toString(
					`https://kortreist.store/sporing/${kjedeParti.sporings_id}`,
					{
						type: "svg",
						errorCorrectionLevel: "M",
						margin: 1,
						color: { dark: farger.dark, light: farger.light },
					},
				)
			).trim();
			const kall1 = curl(`${basisUrl}/sporing/${kjedeParti.sporings_id}`);
			const kall2 = curl(`${basisUrl}/sporing/${kjedeParti.sporings_id}`);
			if (!kall1.ok || !kall2.ok) {
				dFeil.push("ett av to QR-kall ga ikke 200");
			} else {
				const qr1 = lesSvger(kall1.body).filter((s) => s.includes(farger.dark));
				const qr2 = lesSvger(kall2.body).filter((s) => s.includes(farger.dark));
				if (qr1.length !== 1 || qr2.length !== 1) {
					dFeil.push(
						`fant ${qr1.length}/${qr2.length} QR-SVG-er (forventet nøyaktig 1 per kall)`,
					);
				} else {
					if (qr1[0] !== qr2[0])
						dFeil.push("QR-SVG ulik over to kall (ikke deterministisk)");
					if (qr1[0] !== referanse)
						dFeil.push(
							"QR-SVG != referanse generert fra lib/qr.ts-payloaden (URL eller rendering avviker)",
						);
				}
			}
		} catch (e) {
			dFeil.push(String(e.message || e));
		}
		logg(
			"RUNTIME",
			dFeil.length === 0,
			"(d) E3: QR byte-identisk over to kall OG == lib/qr.ts-payload (kortreist.store/sporing/<id>)",
			dFeil.length
				? dFeil.join(" | ")
				: `QR deterministisk; payload https://kortreist.store/sporing/${kjedeParti.sporings_id}`,
		);
		if (dFeil.length) krav.d = false;

		// ---------- (e) ukjent sporings_id → 404 ----------
		const ukjent = curl(
			`${basisUrl}/sporing/kr-deadbeefdeadbeefdeadbeefdeadbeef`,
		);
		const eOk = ukjent.status === 404;
		logg(
			"RUNTIME",
			eOk,
			"(e) ukjent sporings_id → 404",
			`status=${ukjent.status}`,
		);
		if (!eOk) krav.e = false;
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
		`\n[verify-WEB-T08] ${alle.length - feilet.length}/${alle.length} krav oppfylt${
			feilet.length ? ` — FEILET: ${feilet.join(", ")}` : ""
		}`,
	);
	process.exit(feilet.length ? 1 : 0);
}

hoved().catch((e) => {
	console.error(`[verify-WEB-T08] uventet feil: ${e.stack || e}`);
	process.exit(1);
});
