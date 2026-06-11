#!/usr/bin/env node
/**
 * verify-WEB-T06.js — selv-verifisering for WEB-T06 (produktside SSR
 * /vare/[parti_id] + lovpålagt merking per kategori + Product/Offer/
 * Verifikasjonsmetadata JSON-LD). Alt kjører mot LOKAL Supabase-stack
 * (byggespec §11) — aldri hosted. Nøkler hentes runtime fra `supabase status`
 * og skrives ALDRI til logg/fil.
 *
 * Krav (ordre WEB-T06 — exit 0 KUN hvis alle passerer):
 *  (s1) STATISK  mock pensjonert på vare-stien: page.tsx importerer IKKE
 *       lib/data / core/web/data; leser via @kortreist/core/web/db;
 *       components/Merking.tsx finnes; packages/core/validering.ts finnes.
 *  (v1) RUNTIME-CORE  core-`validering` (kjørt fra TS-kilden, Node
 *       type-stripping + resolver-hook): for HVER §5-kategori avvises et
 *       produkt der ETT påkrevd merkefelt mangler i `juridisk_status`
 *       (grunn=manglende_merkefelt og feltet rapportert i `mangler`);
 *       komplett jsonb passerer.
 *  (v2) RUNTIME-CORE  rå drikkemelk-vare avvises (grunn=forbudt_vare) —
 *       juridisk hook kanon §3/§13.
 *  (r0) RUNTIME-DB  RLS-tilstand: anon LESER verifikasjonsmetadata (0020,
 *       kun sertifiseringsfelter) og leser IKKE produsent-basistabellen
 *       (0023-persondatalukking intakt — web går via produsent_katalog).
 *  (a)  RUNTIME  for HVER kategori (fisk/honning/egg/grønt/bær): curl
 *       /vare/<parti> (rå HTTP uten JS) → 200, og de OBLIGATORISKE
 *       merkefeltene fra DB-ens `juridisk_status` jsonb står i HTML-en
 *       (fisk: art + villfanget/oppdrettet + fangstområde + fangstdato;
 *       honning: geografisk opphav + advarsel <12 mnd; egg: vektklasse +
 *       opprinnelse; grønt/bær: opprinnelsesland; alle: allergener).
 *  (b)  RUNTIME  Product JSON-LD validerer per side: @context/@type/name/
 *       sku/offers(Offer m/ price == round(pris_grunnlag×1,15) NOK);
 *       additionalProperty bærer kvalitetsklasse + proveny_andel == DB
 *       (anti-disintermediering §1/§19); hasCertification bærer
 *       {ordning(name), ekstern_id(identifier), verifisert_dato(validFrom)}
 *       fra verifikasjonsmetadata-tabellen (0014).
 *  (c)  RUNTIME  pris/enhetspris + kjøpsflate i HTML: «inkl. 15 % mva»,
 *       normalisert enhetspris (kr/kg|kr/L|kr/stk), Vipps Express above the
 *       fold (før «Legg i kurv»), rabatt mot ordinaer_pris vist når satt i
 *       DB (utledet i core).
 *  (d)  RUNTIME  Del 8/design-kanon: html lang=nb, 44px touch-target på
 *       kjøpsknappen, honning-advarsel bæres av form (etikett «Advarsel» +
 *       ikon), ikke farge alene.
 *
 * Kjøres fra monorepo-rot: node scripts/verify-WEB-T06.js
 * (Gjenbruk av kjørende server: VERIFY_WEB_URL=http://127.0.0.1:PORT hopper
 *  over build+start.)
 */

const { spawn, spawnSync } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const KATEGORIER_T06 = [
	"fisk_sjomat",
	"honning",
	"egg",
	"gronnsaker",
	"frukt_baer",
];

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
// curl — rå HTTP uten JS-kjøring (SSR-krav).
// ------------------------------------------------------------------
function curl(url, headers = []) {
	const args = ["-s", "-S", "--max-time", "30"];
	for (const h of headers) args.push("-H", h);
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

// ------------------------------------------------------------------
// Format-repliker (samme Intl/avrunding som packages/core/web på samme
// Node/ICU som serveren → byte-identisk streng). MVA_VARE = 0.15 (§7).
// ------------------------------------------------------------------
const MVA_VARE = 0.15;
const prisInklMva = (grunnlag) => Math.round(Number(grunnlag) * (1 + MVA_VARE));
const jamforTall = new Intl.NumberFormat("nb-NO", {
	minimumFractionDigits: 0,
	maximumFractionDigits: 2,
});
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

// HTML-tekstmatch: React SSR legger inn kommentar-skiller (<!-- -->) og
// HTML-entiteter; normaliser før søk.
function normaliserHtml(html) {
	return html
		.replace(/<!--[\s\S]*?-->/g, "")
		.replace(/&amp;/g, "&")
		.replace(/&#x27;/g, "'")
		.replace(/ /g, " ");
}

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
// Lokal stack (runtime-nøkler)
// ------------------------------------------------------------------
async function hentSupabaseStatus() {
	// Retry: stacken kan være midt i en omstart (db reset fra parallell økt).
	for (let forsøk = 1; forsøk <= 3; forsøk++) {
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
				/* fall gjennom til retry */
			}
		}
		if (forsøk < 3) await pause(5000);
	}
	return null;
}

// ------------------------------------------------------------------
// (s1) STATISK: mock pensjonert på vare-stien + nye core-filer finnes
// ------------------------------------------------------------------
function sjekkStatisk() {
	const MOCK_IMPORT =
		/from\s+["'](?:@\/lib\/data|\.\/data|@kortreist\/core\/web\/data)["']/;
	const feil = [];

	const side = path.join(
		ROT,
		"apps",
		"web",
		"src",
		"app",
		"vare",
		"[parti_id]",
		"page.tsx",
	);
	if (!fs.existsSync(side)) feil.push("vare/[parti_id]/page.tsx mangler");
	else {
		const innhold = fs.readFileSync(side, "utf8");
		const importLinjer = innhold
			.split("\n")
			.filter((l) => /^\s*(import|export)\b/.test(l) || /\bfrom\s+["']/.test(l))
			.filter((l) => !l.trim().startsWith("//") && !l.trim().startsWith("*"));
		if (importLinjer.some((l) => MOCK_IMPORT.test(l)))
			feil.push("page.tsx importerer mock-katalogen (lib/data)");
		if (!innhold.includes("@kortreist/core/web/db"))
			feil.push("page.tsx leser ikke via @kortreist/core/web/db");
		if (innhold.includes("generateStaticParams"))
			feil.push("page.tsx har generateStaticParams (mock-rest)");
	}

	for (const rel of [
		["apps", "web", "src", "components", "Merking.tsx"],
		["packages", "core", "validering.ts"],
	]) {
		const p = path.join(ROT, ...rel);
		if (!fs.existsSync(p)) feil.push(`${rel.join("/")} mangler`);
	}

	const merking = path.join(ROT, "packages", "core", "web", "merking.ts");
	if (
		fs.existsSync(merking) &&
		!fs.readFileSync(merking, "utf8").includes("../validering")
	)
		feil.push("core/web/merking.ts bygger ikke på core/validering (§5-skjema)");

	logg(
		"STATISK",
		feil.length === 0,
		"(s1) mock pensjonert + core-validering på plass",
		feil.length
			? feil.join(" | ")
			: "page→core/web/db; Merking.tsx + validering.ts finnes",
	);
	return feil.length === 0;
}

// ------------------------------------------------------------------
// (v1/v2) RUNTIME-CORE: kjør packages/core/validering.ts fra TS-kilden
// (Node type-stripping; resolver-hook løser extensionless relative imports).
// ------------------------------------------------------------------
function kjørCoreValidering() {
	const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-t06-"));
	const hook = path.join(dir, "hook.mjs");
	const boot = path.join(dir, "boot.mjs");
	fs.writeFileSync(
		hook,
		`export async function resolve(specifier, context, nextResolve) {
  try { return await nextResolve(specifier, context); }
  catch (feil) {
    if (/^\\.{1,2}\\//.test(specifier) && !/\\.[cm]?[jt]sx?$/.test(specifier)) {
      return nextResolve(specifier + ".ts", context);
    }
    throw feil;
  }
}
`,
	);
	fs.writeFileSync(
		boot,
		`import { register } from "node:module";
register(new URL("./hook.mjs", import.meta.url));
`,
	);
	const valideringSti = path
		.join(ROT, "packages", "core", "validering.ts")
		.replace(/\\/g, "/");
	const harness = `
import { JURIDISK_SKJEMA, validerJuridiskStatus, erRaaDrikkemelk } from ${JSON.stringify(valideringSti)};
const KOMPLETT = {
  fisk_sjomat: { art: "Torsk", villfanget: true, fangstomrade: "Skagerrak", fangstdato: "2026-06-08", vektklasse: "1-2 kg" },
  honning: { geografisk_opphav: "Tjølling, Larvik" },
  egg: { vektklasse: "L", opprinnelsesland: "Norge" },
  gronnsaker: { opprinnelsesland: "Norge" },
  frukt_baer: { opprinnelsesland: "Norge" },
};
const ut = { kategorier: {}, raamelk: null, raamelkFn: null };
for (const [kategori, komplett] of Object.entries(KOMPLETT)) {
  const skjema = JURIDISK_SKJEMA[kategori];
  const perFelt = {};
  for (const felt of skjema.pakrevd) {
    const ufull = { ...komplett };
    delete ufull[felt];
    perFelt[felt] = validerJuridiskStatus({ navn: "Testvare", kategori, juridisk_status: ufull });
  }
  ut.kategorier[kategori] = {
    pakrevd: [...skjema.pakrevd],
    komplett: validerJuridiskStatus({ navn: "Testvare", kategori, juridisk_status: komplett }),
    tomt: validerJuridiskStatus({ navn: "Testvare", kategori, juridisk_status: null }),
    perFelt,
  };
}
ut.raamelk = validerJuridiskStatus({ navn: "Rå drikkemelk fra gården", kategori: "drikke", juridisk_status: null });
ut.raamelkFn = erRaaDrikkemelk({ navn: "Råmelk, upasteurisert" });
console.log("__T06__" + JSON.stringify(ut));
`;
	const r = spawnSync(
		process.execPath,
		["--import", boot, "--input-type=module", "-e", harness],
		{ cwd: ROT, encoding: "utf8", timeout: 120 * 1000 },
	);
	fs.rmSync(dir, { recursive: true, force: true });
	const m = (r.stdout || "").match(/__T06__(\{[\s\S]*\})/);
	if (!m) {
		return {
			feil: `core-validering kjørte ikke: ${(r.stderr || r.stdout || "").slice(-800)}`,
		};
	}
	return { data: JSON.parse(m[1]) };
}

function sjekkCoreValidering() {
	const { data, feil } = kjørCoreValidering();
	if (feil) {
		logg("CORE", false, "(v1) §5-validering kjørbar", feil);
		logg("CORE", false, "(v2) rå drikkemelk avvises", "ikke kjørt");
		return { v1: false, v2: false };
	}
	const v1Feil = [];
	for (const kategori of KATEGORIER_T06) {
		const k = data.kategorier[kategori];
		if (!k) {
			v1Feil.push(`${kategori}: mangler i harness`);
			continue;
		}
		if (!k.pakrevd.length)
			v1Feil.push(`${kategori}: ingen påkrevde felt i JURIDISK_SKJEMA`);
		if (!k.komplett.ok)
			v1Feil.push(
				`${kategori}: komplett jsonb avvist (${JSON.stringify(k.komplett)})`,
			);
		if (k.tomt.ok || k.tomt.grunn !== "manglende_merkefelt")
			v1Feil.push(`${kategori}: tom juridisk_status IKKE avvist`);
		for (const [felt, res] of Object.entries(k.perFelt)) {
			if (res.ok || res.grunn !== "manglende_merkefelt")
				v1Feil.push(`${kategori}: mangler ${felt} → ikke avvist`);
			else if (!res.mangler.includes(felt))
				v1Feil.push(`${kategori}: ${felt} ikke rapportert i mangler`);
		}
	}
	logg(
		"CORE",
		v1Feil.length === 0,
		"(v1) §5-skjema avviser manglende kategori-påkrevd merkefelt",
		v1Feil.length
			? v1Feil.join(" | ")
			: KATEGORIER_T06.map(
					(k) => `${k}:[${data.kategorier[k].pakrevd.join(",")}]`,
				).join(" "),
	);

	const v2Ok =
		data.raamelk &&
		data.raamelk.ok === false &&
		data.raamelk.grunn === "forbudt_vare" &&
		data.raamelkFn === true;
	logg(
		"CORE",
		v2Ok,
		"(v2) rå drikkemelk-vare avvises (forbudt_vare)",
		v2Ok
			? "validerJuridiskStatus + erRaaDrikkemelk blokkerer"
			: JSON.stringify(data.raamelk),
	);
	return { v1: v1Feil.length === 0, v2: !!v2Ok };
}

// ------------------------------------------------------------------
// DB-lesning (anon, samme RLS som SSR-siden)
// ------------------------------------------------------------------
async function hentTestdata(apiUrl, anonNøkkel) {
	const { createClient } = require("@supabase/supabase-js");
	const sb = createClient(apiUrl, anonNøkkel, {
		auth: {
			persistSession: false,
			autoRefreshToken: false,
			detectSessionInUrl: false,
		},
	});

	const [partiRes, produktRes, verifRes, produsentRes] = await Promise.all([
		sb
			.from("parti")
			.select(
				"id, produkt_id, pris_grunnlag, ordinaer_pris, proveny_andel, kvalitetsklasse, sporings_id, status",
			)
			.eq("status", "pakket"),
		sb
			.from("produkt")
			.select(
				"id, navn, kategori, enhet, allergener, juridisk_status, produsent:produsent_katalog(id, navn)",
			),
		sb.from("verifikasjonsmetadata").select("*"),
		sb.from("produsent").select("id").limit(1),
	]);
	if (partiRes.error) throw new Error(`parti: ${partiRes.error.message}`);
	if (produktRes.error) throw new Error(`produkt: ${produktRes.error.message}`);
	if (verifRes.error)
		throw new Error(`verifikasjonsmetadata: ${verifRes.error.message}`);
	// produsentRes: forventes TOM (0023) — feil her er OK å rapportere som data.
	return {
		partier: partiRes.data || [],
		produkter: produktRes.data || [],
		verifikasjoner: verifRes.data || [],
		produsentBasisSynlig: (produsentRes.data || []).length > 0,
	};
}

/**
 * Velg ett pakket parti per T06-kategori (deterministisk: parti-id-orden).
 * Partier MED rabatt (ordinaer_pris > pris_grunnlag) foretrekkes, slik at
 * rabatt-utledningen i core dekkes av (c) når DB har rabatterte rader.
 */
function velgPerKategori(data) {
	const produktPerId = new Map(data.produkter.map((p) => [p.id, p]));
	const valg = new Map();
	const harRabatt = (p) =>
		p.ordinaer_pris && Number(p.ordinaer_pris) > Number(p.pris_grunnlag);
	const partier = [...data.partier].sort((a, b) =>
		String(a.id).localeCompare(String(b.id)),
	);
	for (const parti of partier) {
		const produkt = produktPerId.get(parti.produkt_id);
		if (!produkt || !KATEGORIER_T06.includes(produkt.kategori)) continue;
		const eksisterende = valg.get(produkt.kategori);
		if (!eksisterende) valg.set(produkt.kategori, { parti, produkt });
		else if (!harRabatt(eksisterende.parti) && harRabatt(parti))
			valg.set(produkt.kategori, { parti, produkt });
	}
	return valg;
}

/** Obligatoriske merkeverdi-forventninger per kategori, fra DB-jsonb. */
function forventetMerking(kategori, js, allergener) {
	const krav = [];
	const j = js && typeof js === "object" && !Array.isArray(js) ? js : {};
	switch (kategori) {
		case "fisk_sjomat":
			krav.push(["Art", j.art]);
			krav.push([
				"Produksjonsform",
				j.villfanget ? "Villfanget" : "Oppdrettet",
			]);
			krav.push(["Fangstområde", j.fangstomrade]);
			krav.push(["Fangst-/slaktedato", j.fangstdato]);
			break;
		case "honning":
			krav.push(["Geografisk opphav", j.geografisk_opphav]);
			krav.push(["Advarsel", "Ikke til barn under 12 måneder"]);
			break;
		case "egg":
			krav.push(["Kvalitets-/vektklasse", j.vektklasse]);
			krav.push(["Opprinnelsesland", j.opprinnelsesland]);
			break;
		default:
			krav.push(["Opprinnelsesland", j.opprinnelsesland]);
			break;
	}
	// WEB-T40 (funn #19, matinfo. art. 9 nr. 1 c/art. 21): ærlig tre-tilstand
	// fra core allergenVisning — tom kolonne er «Ikke oppgitt …», ALDRI det
	// gamle implisitt-allergenfrie «Ingen kjente»; sentinel «ingen» = bekreftet.
	krav.push(["Allergener", forventetAllergenTekst(allergener)]);
	return krav;
}

/** Speiler core allergenVisning (validering.ts, WEB-T40) — fasit for HTML. */
function forventetAllergenTekst(allergener) {
	const rensket = (allergener || [])
		.map((a) => String(a).trim())
		.filter((a) => a.length > 0);
	const reelle = rensket.filter((a) => a.toLowerCase() !== "ingen");
	if (reelle.length > 0) return `Inneholder: ${reelle.join(", ")}`;
	if (rensket.length > 0)
		return "Ingen merkepliktige allergener (bekreftet av produsent)";
	return "Ikke oppgitt av produsent — har du allergi, kontakt produsenten før kjøp";
}

// ------------------------------------------------------------------
// JSON-LD Product-validering (lokal schema-sjekk av typene som brukes)
// ------------------------------------------------------------------
function validerProductLd(ld, parti, produkt, verifForProdusent) {
	const feil = [];
	if (!ld) return ["fant ingen Product JSON-LD i dokumentet"];
	if (ld.__parsefeil) return [`JSON-LD parser ikke: ${ld.__parsefeil}`];
	if (ld["@context"] !== "https://schema.org")
		feil.push(`@context=${ld["@context"]}`);
	if (ld["@type"] !== "Product") feil.push(`@type=${ld["@type"]}`);
	if (ld.name !== produkt.navn) feil.push(`name=${ld.name} != ${produkt.navn}`);
	if (ld.sku !== parti.sporings_id) feil.push(`sku != sporings_id`);

	const offer = ld.offers;
	if (!offer || offer["@type"] !== "Offer")
		feil.push("offers mangler/feil @type");
	else {
		const forventet = prisInklMva(parti.pris_grunnlag);
		if (Number(offer.price) !== forventet)
			feil.push(
				`Offer.price=${offer.price} != ${forventet} (pris_grunnlag×1,15)`,
			);
		if (offer.priceCurrency !== "NOK") feil.push("Offer.priceCurrency != NOK");
		if (
			!/^https:\/\/schema\.org\/(InStock|PreOrder|OutOfStock)$/.test(
				String(offer.availability),
			)
		)
			feil.push(`Offer.availability=${offer.availability}`);
		if (!String(offer.url || "").endsWith(`/vare/${parti.id}`))
			feil.push("Offer.url peker ikke på varen");
	}

	const props = Array.isArray(ld.additionalProperty)
		? ld.additionalProperty
		: [];
	const prop = (navn) => props.find((p) => p && p.name === navn);
	const kk = prop("kvalitetsklasse");
	if (!kk || kk.value !== parti.kvalitetsklasse)
		feil.push(`additionalProperty kvalitetsklasse != ${parti.kvalitetsklasse}`);
	const pv = prop("proveny_andel");
	if (!pv || Number(pv.value) !== Number(parti.proveny_andel))
		feil.push(`additionalProperty proveny_andel != ${parti.proveny_andel}`);

	// Verifikasjonsmetadata-trippel {ordning, ekstern_id, verifisert_dato} (0014).
	const certs = Array.isArray(ld.hasCertification) ? ld.hasCertification : [];
	if (verifForProdusent.length === 0) {
		feil.push("produsenten mangler verifikasjonsmetadata i DB (seed)");
	} else {
		for (const v of verifForProdusent) {
			const c = certs.find((x) => x && x.name === v.ordning);
			if (!c) {
				feil.push(`hasCertification mangler ordning=${v.ordning}`);
				continue;
			}
			if (c["@type"] !== "Certification")
				feil.push(`${v.ordning}: @type=${c["@type"]}`);
			if (c.identifier !== v.ekstern_id)
				feil.push(`${v.ordning}: identifier != ekstern_id (${v.ekstern_id})`);
			if (c.validFrom !== v.verifisert_dato)
				feil.push(
					`${v.ordning}: validFrom != verifisert_dato (${v.verifisert_dato})`,
				);
		}
	}
	return feil;
}

// ------------------------------------------------------------------
// Hoved
// ------------------------------------------------------------------
async function hoved() {
	const krav = {
		s1: true,
		v1: true,
		v2: true,
		r0: true,
		a: true,
		b: true,
		c: true,
		d: true,
	};
	let webProsess = null;

	krav.s1 = sjekkStatisk();
	const core = sjekkCoreValidering();
	krav.v1 = core.v1;
	krav.v2 = core.v2;

	// ---------- lokal stack ----------
	const status = await hentSupabaseStatus();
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
			r0: false,
			a: false,
			b: false,
			c: false,
			d: false,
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
			// vent på server
			const frist = Date.now() + 90 * 1000;
			let oppe = false;
			while (Date.now() < frist) {
				const r = curl(`${basisUrl}/butikk`);
				if (r.ok) {
					oppe = true;
					break;
				}
				await pause(1500);
			}
			if (!oppe) {
				logg(
					"RUNTIME",
					false,
					"next start",
					"serveren svarte ikke på /butikk innen 90s",
				);
				oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
				return;
			}
		}

		// ---------- DB-testdata + (r0) — hentes ETTER at serveren er oppe, slik
		// at parti-id-ene er ferske (en parallell `db reset` re-randomiserer dem;
		// vinduet mellom DB-lesning og curl holdes på sekunder, ikke minutter).
		let data = null;
		try {
			data = await hentTestdata(apiUrl, anonNøkkel);
		} catch (e) {
			logg("RUNTIME", false, "DB-testdata (anon-RLS)", String(e.message || e));
			oppsummerOgAvslutt({
				...krav,
				r0: false,
				a: false,
				b: false,
				c: false,
				d: false,
			});
			return;
		}

		const r0Feil = [];
		if (data.verifikasjoner.length === 0)
			r0Feil.push(
				"anon leser 0 rader fra verifikasjonsmetadata (0020-policy eller seed mangler)",
			);
		if (data.produsentBasisSynlig)
			r0Feil.push(
				"anon kan lese produsent-BASISTABELLEN (0023-lukkingen brutt)",
			);
		const verifFelter = data.verifikasjoner.every(
			(v) => v.ordning && v.ekstern_id && v.verifisert_dato && v.status,
		);
		if (!verifFelter)
			r0Feil.push(
				"verifikasjonsmetadata-rader mangler {ordning, ekstern_id, verifisert_dato, status}",
			);
		logg(
			"RUNTIME",
			r0Feil.length === 0,
			"(r0) RLS: anon leser verifikasjonsmetadata, IKKE produsent-basistabell",
			r0Feil.length
				? r0Feil.join(" | ")
				: `${data.verifikasjoner.length} sertifiseringsrader anon-lesbare; persondata lukket`,
		);
		krav.r0 = r0Feil.length === 0;

		const valg = velgPerKategori(data);
		const manglerKategori = KATEGORIER_T06.filter((k) => !valg.has(k));
		if (manglerKategori.length) {
			logg(
				"RUNTIME",
				false,
				"parti per kategori",
				`mangler pakket parti for: ${manglerKategori.join(", ")}`,
			);
			oppsummerOgAvslutt({ ...krav, a: false, b: false, c: false, d: false });
			return;
		}

		const verifPerProdusent = new Map();
		for (const v of data.verifikasjoner) {
			if (v.eier_type !== "produsent") continue;
			if (!verifPerProdusent.has(v.eier_id))
				verifPerProdusent.set(v.eier_id, []);
			verifPerProdusent.get(v.eier_id).push(v);
		}

		// ---------- (a)+(b)+(c)+(d) per kategori ----------
		const aFeil = [];
		const bFeil = [];
		const cFeil = [];
		const dFeil = [];
		let rabattSjekket = false;

		for (const kategori of KATEGORIER_T06) {
			const { parti, produkt } = valg.get(kategori);
			const res = curl(`${basisUrl}/vare/${parti.id}`);
			if (!res.ok) {
				// Siden kan ikke verifiseres → alle side-avhengige krav feiler ærlig.
				const melding = `${kategori}: /vare/${parti.id} → HTTP ${res.status}`;
				aFeil.push(melding);
				bFeil.push(melding);
				cFeil.push(melding);
				dFeil.push(melding);
				continue;
			}
			const html = normaliserHtml(res.body);

			// (a) obligatoriske merkefelt fra DB-jsonb i HTML
			for (const [etikett, verdi] of forventetMerking(
				kategori,
				produkt.juridisk_status,
				produkt.allergener,
			)) {
				if (verdi === undefined || verdi === null || verdi === "") {
					aFeil.push(
						`${kategori}: DB-jsonb mangler verdi for «${etikett}» (seed)`,
					);
					continue;
				}
				if (!html.includes(etikett))
					aFeil.push(`${kategori}: etikett «${etikett}» ikke i HTML`);
				if (!html.includes(String(verdi)))
					aFeil.push(`${kategori}: verdi «${verdi}» (${etikett}) ikke i HTML`);
			}

			// (b) Product/Offer/Verifikasjonsmetadata JSON-LD
			const ld = lesLdJson(res.body);
			const product = ld.find((x) => x && x["@type"] === "Product");
			const produsentRef = produkt.produsent && produkt.produsent.id;
			const verifListe =
				(produsentRef && verifPerProdusent.get(produsentRef)) || [];
			for (const f of validerProductLd(product, parti, produkt, verifListe))
				bFeil.push(`${kategori}: ${f}`);

			// (c) pris + enhetspris + kjøpsflate
			if (!html.includes("inkl. 15 % mva"))
				cFeil.push(`${kategori}: «inkl. 15 % mva» mangler`);
			const enhetsprisTekst = `Enhetspris ${jamforpris(prisInklMva(parti.pris_grunnlag), produkt.enhet)}`;
			if (!html.includes(enhetsprisTekst))
				cFeil.push(
					`${kategori}: normalisert enhetspris «${enhetsprisTekst}» mangler`,
				);
			const vippsPos = html.indexOf("Hurtigkjøp med");
			const kurvPos = html.indexOf("Legg i kurv");
			if (vippsPos === -1) cFeil.push(`${kategori}: Vipps Express mangler`);
			else if (kurvPos !== -1 && vippsPos > kurvPos)
				cFeil.push(
					`${kategori}: Vipps Express er ikke over «Legg i kurv» (above the fold)`,
				);
			if (
				parti.ordinaer_pris &&
				Number(parti.ordinaer_pris) > Number(parti.pris_grunnlag)
			) {
				rabattSjekket = true;
				const pct = Math.round(
					(1 - Number(parti.pris_grunnlag) / Number(parti.ordinaer_pris)) * 100,
				);
				if (
					!html.includes(`−${pct} % rabatt`) &&
					!html.includes(`-${pct} % rabatt`)
				)
					cFeil.push(`${kategori}: rabatt ${pct} % (ordinaer_pris) vises ikke`);
			}

			// (d) Del 8 / design-kanon
			if (!/<html[^>]*lang="nb"/.test(res.body))
				dFeil.push(`${kategori}: html lang != nb`);
			if (!html.includes("min-h-[44px]"))
				dFeil.push(`${kategori}: 44px touch-target ikke funnet på kjøpsflaten`);
			if (kategori === "honning") {
				const advarselBlokk = html
					.split('data-merkefelt="Advarsel"')[1]
					?.split("</dd>")[0];
				if (!advarselBlokk) dFeil.push("honning: advarsel-merkefelt mangler");
				else if (!advarselBlokk.includes("<svg"))
					dFeil.push("honning: advarsel bæres av farge alene (ikon mangler)");
			}
		}

		// rabatt-utledningen (core) skal være verifisert mot minst én DB-rad hvis
		// noen pakket parti har ordinaer_pris > pris_grunnlag.
		if (!rabattSjekket) {
			const harRabattIDb = data.partier.some(
				(p) =>
					p.ordinaer_pris && Number(p.ordinaer_pris) > Number(p.pris_grunnlag),
			);
			if (harRabattIDb)
				cFeil.push(
					"DB har rabatterte partier i T06-kategoriene, men ingen ble truffet av utvalget",
				);
		}

		logg(
			"RUNTIME",
			aFeil.length === 0,
			"(a) obligatoriske merkefelt per kategori fra juridisk_status jsonb i curl-HTML",
			aFeil.length
				? aFeil.join(" | ")
				: `${KATEGORIER_T06.length} kategorier OK (fisk/honning/egg/grønt/bær)`,
		);
		krav.a = aFeil.length === 0;

		logg(
			"RUNTIME",
			bFeil.length === 0,
			"(b) Product+Offer JSON-LD m/ kvalitetsklasse+proveny + verifikasjonstrippel",
			bFeil.length
				? bFeil.join(" | ")
				: "alle sider validerer; pris=grunnlag×1,15 NOK; {ordning,ekstern_id,verifisert_dato} fra 0014",
		);
		krav.b = bFeil.length === 0;

		logg(
			"RUNTIME",
			cFeil.length === 0,
			"(c) pris inkl. 15 % mva + enhetspris (kr/kg|kr/L|kr/stk) + Vipps above the fold + rabatt",
			cFeil.length
				? cFeil.join(" | ")
				: `enhetspris normalisert; Vipps før Legg i kurv${rabattSjekket ? "; rabatt mot ordinaer_pris vist" : ""}`,
		);
		krav.c = cFeil.length === 0;

		logg(
			"RUNTIME",
			dFeil.length === 0,
			"(d) Del 8: norsk UI (lang=nb), 44px touch-target, advarsel med form+ikon",
			dFeil.length ? dFeil.join(" | ") : "OK på alle kategorisider",
		);
		krav.d = dFeil.length === 0;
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
	}

	oppsummerOgAvslutt(krav);
}

function oppsummerOgAvslutt(krav) {
	const feilende = Object.entries(krav)
		.filter(([, ok]) => !ok)
		.map(([navn]) => navn);
	console.log("");
	if (feilende.length === 0) {
		console.log(
			"verify-WEB-T06: ALLE KRAV PASSERER (s1, v1, v2, r0, a, b, c, d) — exit 0",
		);
		process.exit(0);
	}
	console.log(`verify-WEB-T06: FEILENDE KRAV: ${feilende.join(", ")} — exit 1`);
	process.exit(1);
}

hoved().catch((e) => {
	console.error("verify-WEB-T06: uventet feil:", e);
	process.exit(1);
});
