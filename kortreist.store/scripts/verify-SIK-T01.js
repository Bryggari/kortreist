#!/usr/bin/env node
/**
 * verify-SIK-T01.js — adversarisk strukturell regresjon (sikkerhet).
 *
 * Koder de skjema-uavhengige invariantene fra
 * `Sikkerhet_Forsvar_mot_overlegen_motstander.md` §8 som exit-0-gate, slik at
 * hvert framtidig migrasjon/PR fanges hvis det gjeninnfører den vanligste
 * katastrofen (CVE-2025-48757-klassen: RLS av / hemmelighet i klient).
 *
 * Komplementerer verify-WEB-T34 (som beviser RUNTIME kryss-tenant-matrisen på
 * konkrete tabeller). Denne sjekker STRUKTUR — uavhengig av skjema, så den
 * holder også for tabeller/views som ikke finnes ennå.
 *
 * Krav (exit 0 KUN hvis alle passerer):
 *  (a) STRUKTUR  hver base-tabell i eksponert skjema (public) har RLS aktivert
 *                (pg_class.relrowsecurity = true). Default-deny er ryggraden;
 *                en RLS-løs tabell er et åpent Data API-endepunkt. Tillatte
 *                unntak må stå eksplisitt i sikkerhet-allowlist.json → "rls_av".
 *  (b) STRUKTUR  hvert view i eksponert skjema kjører security_invoker (obeyer
 *                kallerens RLS). Views omgår ellers RLS by default. Bevisst
 *                definer-view (f.eks. kuratert offentlig katalog) må stå i
 *                allowlist → "view_definer" — tvinger en bevisst beslutning.
 *  (c) STRUKTUR  ingen service_role-credential i klient-leverte kilder
 *                (apps/web/src, apps/mobil). En JWT med role=service_role =
 *                BYPASSRLS = DB-admin på åpent internett. anon-nøkkelen er
 *                offentlig og tillates.
 *  (d) INVENTAR  (ikke en gate) lister SECURITY DEFINER-funksjoner i public og
 *                deres EXECUTE-grants, for manuell review — definer-RPC er vårt
 *                tiltenkte skrivemønster, men hver MÅ re-utlede autz internt
 *                (kan ikke bevises statisk; derfor inventar, ikke FAIL).
 *
 * Kjøres fra monorepo-rot mot LOKAL stack:  node scripts/verify-SIK-T01.js
 * DB-tilkobling: env LOKAL_DB_URL eller .env.local (samme som verify-WEB-T34).
 */

const { Client } = require("pg");
const fs = require("node:fs");
const path = require("node:path");

const ROT = path.resolve(__dirname, "..");
const EKSPONERTE_SKJEMA = ["public"]; // jf. config.toml [api].schemas (graphql_public er generert)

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
		"[verify-SIK-T01] Mangler LOKAL_DB_URL (env eller .env.local). " +
			"Sett den til lokal Supabase Database URL (`supabase status`). Avbryter.",
	);
	process.exit(1);
}

function lesAllowlist() {
	const sti = path.join(__dirname, "sikkerhet-allowlist.json");
	if (!fs.existsSync(sti)) return { rls_av: [], view_definer: [] };
	try {
		const j = JSON.parse(fs.readFileSync(sti, "utf8"));
		return { rls_av: j.rls_av || [], view_definer: j.view_definer || [] };
	} catch (e) {
		console.error(`[verify-SIK-T01] Ugyldig sikkerhet-allowlist.json: ${e.message}`);
		process.exit(1);
	}
}

const krav = { a: true, b: true, c: true };
function logg(bokstav, ok, navn, detalj) {
	if (bokstav !== "d" && !ok) krav[bokstav] = false;
	console.log(
		`[${bokstav}] ${ok ? "PASS" : "FAIL"} ${navn}${detalj ? " — " + detalj : ""}`,
	);
}

// --- (c) klient-bundle hemmelighet-skann (ren fil-skanning, ingen DB) ---
function dekodJwtRolle(token) {
	try {
		const deler = token.split(".");
		if (deler.length !== 3) return null;
		const payload = JSON.parse(
			Buffer.from(deler[1], "base64url").toString("utf8"),
		);
		return payload.role || null;
	} catch {
		return null;
	}
}

function skannKlientKilder() {
	const rotKataloger = [
		path.join(ROT, "apps", "web", "src"),
		path.join(ROT, "apps", "mobil"),
	].filter((p) => fs.existsSync(p));
	const treff = [];
	const jwtRe = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
	const HOPP_OVER = new Set(["node_modules", ".next", ".expo", "dist", "build"]);

	function gå(dir) {
		for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
			if (e.isDirectory()) {
				if (!HOPP_OVER.has(e.name)) gå(path.join(dir, e.name));
				continue;
			}
			if (!/\.(ts|tsx|js|jsx|mjs|cjs|json|env.*)$/.test(e.name)) continue;
			const full = path.join(dir, e.name);
			let tekst;
			try {
				tekst = fs.readFileSync(full, "utf8");
			} catch {
				continue;
			}
			// (i) JWT med role=service_role
			for (const m of tekst.match(jwtRe) || []) {
				if (dekodJwtRolle(m) === "service_role")
					treff.push(`${path.relative(ROT, full)}: service_role-JWT`);
			}
			// (ii) eksplisitt service-role-env brukt i klientfil
			if (/SUPABASE_SERVICE_ROLE|service_role[_-]?key/i.test(tekst))
				treff.push(
					`${path.relative(ROT, full)}: referanse til service_role-nøkkel`,
				);
		}
	}
	for (const d of rotKataloger) gå(d);
	return treff;
}

async function hoved() {
	const allow = lesAllowlist();
	const klientTreff = skannKlientKilder();

	const klient = new Client({ connectionString: lesDbUrl() });
	await klient.connect();
	try {
		// (a) RLS aktivert på alle base-tabeller i eksponert skjema
		const tabeller = (
			await klient.query(
				`select n.nspname as skjema, c.relname as navn, c.relrowsecurity as rls
				 from pg_class c join pg_namespace n on n.oid = c.relnamespace
				 where c.relkind = 'r' and n.nspname = any($1)
				 order by 1,2`,
				[EKSPONERTE_SKJEMA],
			)
		).rows;
		const utenRls = tabeller
			.filter((t) => !t.rls)
			.map((t) => `${t.skjema}.${t.navn}`)
			.filter((q) => !allow.rls_av.includes(q));
		logg(
			"a",
			utenRls.length === 0,
			"RLS aktivert på alle eksponerte base-tabeller",
			utenRls.length === 0
				? `${tabeller.length} tabeller, alle relrowsecurity=true (allowlist: ${allow.rls_av.length})`
				: `RLS AV: ${utenRls.join(", ")}`,
		);

		// (b) Views i eksponert skjema er security_invoker
		const views = (
			await klient.query(
				`select n.nspname as skjema, c.relname as navn, c.reloptions as opt
				 from pg_class c join pg_namespace n on n.oid = c.relnamespace
				 where c.relkind = 'v' and n.nspname = any($1)
				 order by 1,2`,
				[EKSPONERTE_SKJEMA],
			)
		).rows;
		const erInvoker = (opt) =>
			Array.isArray(opt) &&
			opt.some((o) => /^security_invoker\s*=\s*(true|on)$/i.test(o));
		const ikkeInvoker = views
			.filter((v) => !erInvoker(v.opt))
			.map((v) => `${v.skjema}.${v.navn}`)
			.filter((q) => !allow.view_definer.includes(q));
		logg(
			"b",
			ikkeInvoker.length === 0,
			"alle eksponerte views er security_invoker",
			ikkeInvoker.length === 0
				? `${views.length} views (bevisste definer-views i allowlist: ${allow.view_definer.length})`
				: `definer-view uten allowlist: ${ikkeInvoker.join(", ")}`,
		);

		// (c) ingen service_role-credential i klientkilder
		logg(
			"c",
			klientTreff.length === 0,
			"ingen service_role-hemmelighet i klient-leverte kilder",
			klientTreff.length === 0
				? "apps/web/src + apps/mobil skannet, kun anon-nøkkel tillatt"
				: klientTreff.join(" | "),
		);

		// (d) INVENTAR: SECURITY DEFINER-funksjoner + grants (ikke en gate)
		const definere = (
			await klient.query(
				`select n.nspname as skjema, p.proname as navn,
				        coalesce(array_agg(distinct g.grantee) filter (where g.grantee is not null), '{}') as grantees
				 from pg_proc p
				 join pg_namespace n on n.oid = p.pronamespace
				 left join information_schema.role_routine_grants g
				   on g.specific_schema = n.nspname and g.routine_name = p.proname
				   and g.grantee in ('anon','authenticated')
				 where p.prosecdef = true and n.nspname = any($1)
				 group by 1,2 order by 1,2`,
				[EKSPONERTE_SKJEMA],
			)
		).rows;
		console.log(
			`[d] INVENTAR ${definere.length} SECURITY DEFINER-funksjon(er) i ${EKSPONERTE_SKJEMA.join(",")} — hver MÅ re-utlede autz fra auth.uid() internt (manuell review):`,
		);
		for (const f of definere)
			console.log(
				`      • ${f.skjema}.${f.navn}  EXECUTE→[${(f.grantees || []).join(", ") || "ingen anon/authenticated"}]`,
			);
	} finally {
		await klient.end();
	}

	const altOk = Object.values(krav).every(Boolean);
	console.log("\n=== SIK-T01 verifisering ===");
	for (const [k, v] of Object.entries(krav))
		console.log(`  ${k}: ${v ? "PASS" : "FAIL"}`);
	console.log(altOk ? "ALLE KRAV OPPFYLT — exit 0" : "KRAV FEILET — exit 1");
	process.exit(altOk ? 0 : 1);
}

hoved().catch((e) => {
	console.error("Uventet feil i verify-SIK-T01:", e);
	process.exit(1);
});
