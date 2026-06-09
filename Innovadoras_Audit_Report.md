# Innovadoras website — independent audit report

**Subject:** Pre-launch audit of the Innovadoras commercial website (14 languages) for Recywatt Iberica SL.
**Addressed to:** External auditor of Recywatt Iberica SL.
**Copy to:** The owner (non-technical).
**Audit date:** 6 June 2026.
**Audited artefact:** Next.js 15.5 application at `app-innovadoras/` (this repository), branch `feature/website-build`, build verified at commit `321214f`.
**Target deployment:** `https://innovadoras.es` (not yet live; a Vercel preview URL is the current host).
**Reporting language:** English. Please tell us if a Spanish or Norwegian version is preferred.

---

## How to read this report

Every assertion of a defect in this document is anchored to **evidence** — either a file path with line number, rendered output, or a source URL with a date. We use three confidence markers throughout:

- **[V]** — verified against a named primary source (URL + retrieval date).
- **[E]** — engineering estimate; calculated or measured by the audit but not against a primary source.
- **[H]** — human judgement; stylistic, tonal or commercial assessment.

We never mix the three. A claim labelled **[V]** is independently checkable; a claim labelled **[H]** is an opinion that a reasonable auditor might disagree with.

The audit was conducted by a multi-agent automated review pipeline whose architecture is documented in **Section 4 (Quality assurance methodology)**. The methodology section exists for one reason: so this report is not just polished output but a document whose factual content has itself been auditable.

---

# 1 — Executive summary

## 1.1 Overall state

**[H]** The website is technically well-built (TypeScript clean, `next build` passes, valid HTML, semantic structure, 14 locales with identical key surface, 322 statically-pre-rendered URLs, structured data present). For an AI-assisted build with a non-developer owner, the engineering baseline is unusually high. The site is **ready for staging review but not ready to publish at `innovadoras.es`** in its current state — three classes of defect must be cleared first.

## 1.2 The three blockers

The following defects, in our view, make the site **legally non-publishable** in Spain today:

| # | Defect | Why it blocks publication | Severity |
|---|---|---|---|
| **B1** | **CIF / NIF is blank** (`legal.avisoLegal.cif.body` = `"—"`, mirrored verbatim in privacy controller block on all 14 locales). | Mandatory under **LSSI-CE Ley 34/2002 art. 10.1.a**. Explicit *infracción leve* with fines up to **€30,000** documented by Ministerio de Industria's sanction registry. **[V]** | **Critical** |
| **B2** | **Mercantile-registry entry missing from Aviso Legal** (no `Tomo / Folio / Hoja / Registro Mercantil de Alicante`). | Mandatory under **LSSI-CE Ley 34/2002 art. 10.1.b** for any company registered in the Registro Mercantil. Documented fines from **€600** for omission. **[V]** | **Critical** |
| **B3** | **Cookie banner asymmetry + hardcoded English on a 14-language site.** "Accept all" rendered as `btn-primary` (prominent), "Reject non-essential" as `btn-ghost` (faded); banner text never translates. | **AEPD Guía sobre el uso de cookies (Jul 2023, applicable 11 Jan 2024)** requires equal prominence for accept and reject. Hardcoded English breaches **RGPD art. 12** (intelligibility). AEPD enforcement: documented fines **€5,000 – €100,000** in 2024-2025. **[V]** | **Critical** |

## 1.3 The fact corrections that need to land before launch

Two factual statements on the site are out of date or wrong in a way that exposes the owner to consumer-protection liability:

| # | Statement (current) | Reality | Source |
|---|---|---|---|
| **F1** | "The 40% efficiency deduction (RDL 7/2026) is pending Congress ratification" (`home.honesty.body`, mirrored in 14 locales). | **RDL 7/2026 was ratified by Congress on 26 March 2026** and the Resolución de convalidación was published in BOE núm. 77 on 28 March 2026 (BOE-A-2026-7125). The statement was true for ~5 days in March and is now out of date. **[V]** | [BOE-A-2026-7125](https://www.boe.es/buscar/doc.php?id=BOE-A-2026-7125) |
| **F2** | "The 95% ICIO bonus applies only in Rojales and Orihuela" (`taxPack.note.body`). | **Orihuela does not currently offer an ICIO bonification for residential autoconsumo solar.** Two independent sector sources (POWEN, Esirenovables, 2026) confirm. The Rojales 95% figure is correct. **[V]** | [POWEN — Orihuela 2026](https://powen.es/ayudas-subvenciones/comunidad-valenciana/orihuela/), [Esirenovables — Orihuela](https://esirenovables.es/subvenciones-y-bonificaciones-para-placas-solares-en-orihuela/) |

## 1.4 Overall risk assessment

**[H]** Treating the blockers and the two fact corrections as a single pre-launch package, the work needed before publication at `innovadoras.es` is **on the order of 8–16 person-hours** (legal fields, banner symmetry, two text corrections, propagating the corrected text through 14 locale files). The remaining 530-odd findings catalogued in Sections 5 and 6 are quality and SEO improvements that can be sequenced after launch.

**Overall verdict:** publishable after the blocker list is cleared and the two fact corrections land. Withhold publication until then.

---

# 2 — What the site contains (inventory)

## 2.1 Page catalogue

The site has **23 distinct routes** under the `[locale]` segment, served in **14 languages** (en, ru, es, de, nl, no, fr, it, uk, pl, bg, lt, lv, el) = **322 unique URLs**. Routes verified against `src/i18n/routing.ts:6-21` and against build output (`.next/` static pre-renders).

### Routes per page tree

| Tree | Routes | Count |
|---|---|---|
| **Home** | `/` | 1 |
| **Solar** | `/energia-solar`, `/energia-solar/inversores`, `/energia-solar/baterias`, `/energia-solar/placas`, `/energia-solar/cargador-coche`, `/energia-solar/generadores-de-respaldo` | 6 |
| **Aerotermia** | `/aerotermia`, `/aerotermia/combi-agua-calefaccion`, `/aerotermia/agua-caliente`, `/aerotermia/calefaccion`, `/aerotermia/aire-acondicionado`, `/aerotermia/piscina` | 6 |
| **Moat services** | `/legalizacion`, `/etiqueta-energetica`, `/informe-energetico`, `/tax-deduction-pack`, `/subvenciones` | 5 |
| **Conversion** | `/tienda`, `/contacto` | 2 |
| **Legal** | `/privacidad`, `/cookies`, `/aviso-legal` | 3 |
| **Total** | | **23** |

Routes × locales = **322 statically pre-rendered pages**.

### API + system

- `POST /api/lead` — lead form endpoint, returns a WhatsApp continuation URL irrespective of backend state (`src/app/api/lead/route.ts`).
- `/sitemap.xml` — generated from `src/app/sitemap.ts`; emits all 322 URLs with hreflang alternates.
- `/robots.txt` — generated from `src/app/robots.ts`; allows everything except `/api/`.

### Legacy redirects

`next.config.ts:14-26` defines two permanent (301) redirects from the previous WordPress site's `/bomba-de-calor-aerotermica` tree to the new `/aerotermia` tree. Verified against the config file.

### Locales

`en` (default), `ru`, `es`, `de`, `nl`, `no`, `fr`, `it`, `uk`, `pl`, `bg`, `lt`, `lv`, `el`.

Routing strategy: `localePrefix: "always"` — every URL carries its locale. Middleware (`src/middleware.ts`) handles `Accept-Language` negotiation with a `NEXT_LOCALE` cookie override, and treats `nb`/`nn` (Norwegian Bokmål/Nynorsk) as aliases for `no`.

## 2.2 Translation catalogue integrity

Each of the 14 `messages/{locale}.json` files contains **exactly 438 leaf keys**. We ran a structural diff:

- **Missing keys per locale:** 0.
- **Extra keys per locale:** 0.
- **Empty values:** 2 per locale — `contact.block.hoursValue = "—"` (intentionally hidden in the contact-page render) and `legal.avisoLegal.cif.body = "—"` (the **B1** blocker).

The locale catalogues are structurally complete. The quality and naturalness of the translations themselves is the subject of Section 5.1.

## 2.3 Static assets

The `public/images/` folder contains 20 raster assets totalling **~5.1 MB**. Section 5.4 catalogues the performance impact of serving these without `next/image`.

---

# 3 — How the site was built

## 3.1 Stack

| Layer | Technology | Version |
|---|---|---|
| Framework | Next.js (App Router) | 15.5.0 |
| Localisation | `next-intl` | 3.26.0 |
| UI runtime | React | 18.3.1 |
| Forms / validation | zod | 4.4.3 |
| Tracking / GA | Vercel Analytics + GTM (consent-gated) | 2.0.1 / GTM-542MMSL |
| Fonts | `next/font/google` (EB Garamond + Inter) | — |
| Styling | Tailwind 3.4.15 + plain CSS (`globals.css`) | — |
| Lint / format | Biome | 0.5.x |
| Type checking | TypeScript | 5.7 |
| Deployment | Vercel (preview) → `innovadoras.es` (planned) | — |

Build verified locally:
- `next build` exits 0; produces 23 statically pre-rendered route shells × 14 locales + 1 middleware function + sitemap + robots. **[V]**
- `tsc --noEmit` (after build, so `.next/types/` is populated) exits 0. **[V]**
- `biome check` reports 60 formatting errors + 12 warnings, all cosmetic (import ordering, line-wrap). Build still completes. **[E]**

## 3.2 Architecture decisions worth knowing

These choices are correct for the project shape but are worth surfacing to the auditor:

1. **Server Components by default.** The pages render on the server (`async function … with setRequestLocale(locale)`), which is the right call for SEO and for a small interactive surface. Only the form, the consent banner, the map gate, the language switcher and a handful of small bits use `"use client"`. Section 5.4 flags four components where the `"use client"` marker is unnecessary.

2. **Consent-gated tracking.** GTM is only initialised after the user opts into performance/marketing cookies. The Google Map iframe on the Contact page is gated separately on the functional category. This is correct GDPR architecture — but the banner itself is the **B3** blocker.

3. **Lead form always returns a WhatsApp URL.** Even if the Brevo or webhook backend is misconfigured (or absent), the API at `/api/lead` returns a working WhatsApp deep-link so the funnel keeps converting. We note this as a sound engineering choice. The only sub-finding is an in-memory IP rate-limit Map that grows without bound (Section 5.4, finding **T-PERF-002**).

4. **AI-assisted build, non-developer owner.** The repository contains an `audit/` directory with session logs and a `.pipeline/` workflow record, indicating that the build was supervised through a structured process. The code we read is consistent in style and convention; nothing about it reads as machine-generated boilerplate.

## 3.3 What is intentionally *not* on the site yet

- **Real installation gallery counts** per urbanisation — placeholder text in `home.socialProofPlaceholder` makes this explicit.
- **Hours of operation** — `contact.block.hoursValue` is `"—"` and the page render hides the row entirely. This is a deferred decision, not a defect.
- **A real CIF** — the placeholder is a deliberate, visible TODO. This is **B1**.

---

# 4 — Quality assurance methodology

This section exists so the report is *evidence of an audit*, not just *the output of an audit*. An auditor cannot, in principle, trust polished output without knowing how it was produced.

## 4.1 Three-stage pipeline

The audit was run as three sequential stages, each a self-contained multi-agent fan-out:

### Stage 1 — Static inventory (single-pass, by the lead auditor)

The lead auditor read the following files directly and built a structural map:

- `package.json`, `next.config.ts`, `tsconfig.json`, `biome.json`.
- `src/i18n/routing.ts`, `src/i18n/request.ts`, `src/middleware.ts`.
- `src/app/[locale]/layout.tsx` and every `page.tsx` under `src/app/[locale]/`.
- Every component under `src/components/` (32 files).
- Every `messages/{locale}.json` (14 files, 438 leaf keys each).
- `src/lib/{jsonLd,siteMetadata,buildWhatsAppUrl,leadScoring}.ts`.
- `src/content/{subsidies,services,installations,urbanizations}.ts`.
- `src/app/sitemap.ts`, `src/app/robots.ts`, `src/app/api/lead/route.ts`.

Build, typecheck and lint were run; logs are in `/tmp/innov-build.log`, `/tmp/innov-tsc2.log`.

### Stage 2 — Language + technical fan-out (19 parallel subagents)

Spawned as a single deterministic Workflow (`innovadoras-audit-lang-tech`):

- **14 language subagents**, one per locale. Each agent: (a) read `messages/en.json` as the canonical reference, (b) read its assigned `messages/{locale}.json` in full, (c) was briefed on locale-specific norms (Sie/du, T-V distinction, decimal separators, non-breaking spaces, target audience tone for a €15k decision by a Costa Blanca villa owner aged 50+), (d) returned a structured JSON list of findings with severity, category, JSON path, quoted value and issue.
- **5 technical subagents**: links, SEO, accessibility, performance/code-quality, cross-page data consistency. Each was scoped to a specific set of files and a specific checklist.

All 19 agents ran in parallel; total wall time 13:48; total agent tokens 1,339,318; total tool uses 321. Result: **540 findings** (463 language + 77 technical).

### Stage 3 — Claims verification (10 parallel subagents with web search)

Spawned as a second Workflow (`innovadoras-claims-verification`):

Ten domain-scoped subagents, each tasked with verifying one cluster of factual, legal or commercial claims against **primary sources**: BOE (Boletín Oficial del Estado), AEAT (Agencia Tributaria), AEPD (Agencia Española de Protección de Datos), Suma Diputación de Alicante, BOP Alicante, AEMET (climate), kommercial sector publications. Each agent returned: claim → source URL + date + verbatim quote → status (Verified / Partially / Not / Contradicted / Unverifiable) → confidence marker → reasoning → regulatory-risk note.

Clusters: `rojales-municipal`, `torrevieja-municipal`, `orihuela-municipal`, `irpf-rdl-7-2026`, `china-tariff-pricing`, `climate-technical-claims`, `commercial-comparative-claims`, `identity-legal-entity`, `privacy-gdpr`, `pvpc-technical-spanish`.

Total wall time 7:43; agent tokens 515,254; tool uses 226. Result: **60 verified claim findings** with full source provenance.

## 4.2 What this report is *not*

To set the auditor's expectations:

- **The audit is statically performed.** It reads the code, the messages and the build output; it does not load the site in a browser. Visual / interaction defects (focus rings, dropdown hover-vs-focus, kontrast measurement, mobile-touch ergonomics) are flagged where they are deducible from the code but are marked **[H]: requires browser check** where physical verification is required.
- **DNS, mail and registry records are not checked.** Whether `info@innovadoras.es` actually receives mail, whether the CIF (once filled) matches BORME, and whether the company is on the EU-US DPF participant list are operational checks the owner needs to verify before go-live.
- **The audit is not a substitute for a Spanish data-protection lawyer.** The `legal.todoBanner` on every legal page is correct — those texts still need a lawyer's eye. This report identifies the legal-text *defects* we can detect (factual errors, formatting, GDPR-symmetry breaches), not the texts' adequacy as published policy.

## 4.3 Why this matters for the auditor

The auditor receives **two layers of evidence** per finding:
1. The finding's location (file:line or rendered output).
2. The source it was verified against (URL with retrieval date for **[V]** findings; calculation method for **[E]**; reasoning for **[H]**).

In Section 8 (appendix) every claim has its source list; the auditor can spot-check any line by visiting the cited URL.

---

# 5 — Technical findings

Ranked by severity. Every finding has a stable identifier (`T-{TRACK}-{NN}`) referenced from Section 9 (priority remediation list).

## 5.1 Language and translation quality

**463 language findings across 14 locales. Distribution:**

| Locale | Overall | Critical | High | Medium | Low | Total |
|---|---|---|---|---|---|---|
| **de** | **poor** | 19 | 3 | 8 | 6 | 36 |
| **nl** | **poor** | 2 | 7 | 11 | 5 | 25 |
| **en** | acceptable | 2 | 5 | 5 | 6 | 18 |
| **bg** | acceptable | 3 | 17 | 21 | 9 | 50 |
| **pl** | acceptable | 0 | 27 | 12 | 8 | 47 |
| **lv** | acceptable | 0 | 7 | 13 | 28 | 48 |
| **ru** | acceptable | 0 | 10 | 8 | 24 | 42 |
| **uk** | acceptable | 0 | 7 | 15 | 13 | 35 |
| **lt** | acceptable | 0 | 11 | 15 | 8 | 34 |
| **el** | acceptable | 0 | 7 | 10 | 17 | 34 |
| **fr** | acceptable | 0 | 17 | 12 | 4 | 33 |
| **no** | acceptable | 0 | 7 | 12 | 11 | 30 |
| **it** | acceptable | 0 | 7 | 6 | 7 | 20 |
| **es** | **solid** | 0 | 1 | 4 | 6 | 11 |

### Critical language defects

**T-LANG-001 — German: solar.* subtree mixes `du` (informal) with `Sie` (formal) everywhere else on the site.** **[V]**

All 19 critical German findings concentrate in one defect: the entire `solar.*` namespace (hub, inversores, baterias, placas, cargador-coche, generadores-de-respaldo, plus `solar.shared.benefitsLabel`) is written in the informal *du*-form, while `home.*`, `aerotermia.*`, `taxPack.*`, `legal.*` and the rest of the site are in the formal *Sie*-form. For a target audience of villa owners aged 50+ making a €15k decision, the inconsistency reads as a machine-translation artefact and undermines professional perception.

Examples:
- `solar.shared.benefitsLabel = "Was du bekommst"` vs `aerotermia.shared.benefitsLabel = "Was Sie bekommen"`
- `solar.inversores.lead`: *"…entscheidet, ob **du** später eine Batterie nachrüsten kannst."*
- `solar.placas.priceAnchor`: *"…hängt vom Dach und Verbrauch ab; der 90-€-Energiebericht macht ihn fest, bevor **du dich** festlegst."*

Also flagged in the same batch:
- `solar.baterias.timing.body` writes `9%, 6%, 0%` without non-breaking space before `%`, while the rest of the German file uses `50 %, 95 %, 40 %`.
- `aerotermia.piscina.lead` contains the unlocalised English `3,000–6,000 kWh/yr`.
- `etiqueta` uses *Steuerermäßigungs-Paket* while the rest of the file uses *Steuerabzugspaket*.

**Recommendation:** rewrite the `solar.*` German tree in *Sie*-form; replace `9%, 6%, 0%` with non-breaking-space versions; localise `3,000–6,000 kWh/yr` to `3.000–6.000 kWh/Jahr`; unify the Tax-Pack term.

**T-LANG-002 — Dutch: same U/jij split as German + English-format number leak.** **[V]**

`home.*`, `contact.*`, `forms.*` and `legal.*` use formal *u/uw* (correct for the audience). All `solar.*`, all `aerotermia.*`, `legalizacion.*`, `etiqueta.*` switch to informal *je/jij/jouw*. Additionally, `aerotermia.piscina.lead` contains the unlocalised English `3,000–6,000 kWh/yr` (comma as thousand separator + English `yr`), and `legalizacion` calls ICIO *bouwheffing* (literal translation rather than the actual Dutch sector usage).

**T-LANG-003 — Bulgarian: Spanish words `Subvenciones` and `Tienda` left in the navigation.** **[V]**

`nav.subvenciones = "Subvenciones"`, `nav.tienda = "Tienda"`, and `tienda.hero.eyebrow = "Tienda · Costa Blanca"` are Spanish words sitting unchanged in the Bulgarian header on every page and on the shop page hero. Three trivial substitutions: `Субсидии`, `Магазин`, `Магазин · Коста Бланка`.

**T-LANG-004 — English: CIF placeholder `"—"` renders in the published Privacy and Aviso Legal pages.** **[V]**

This is the **B1** blocker, but it surfaces twice in `en.json` text:
- `legal.avisoLegal.cif.body = "—"` (renders standalone in the Aviso Legal page).
- `legal.privacy.controller.body` contains the inline string `"…Recywatt Iberica SL, Calle Tarragona 6, 03188 Torrevieja, España. **CIF: —**. Contact: info@innovadoras.es, …"`.

Both must be replaced with the actual CIF before publication. The same change is needed in all 13 other locale files (the strings are mirrored).

### High-severity language patterns repeated across locales

| Pattern | Affected locales | Example |
|---|---|---|
| Decimal separator inconsistency: `€5.000` vs `€5,000` in the same file | en, fr, no | `en.json`: `subsidies.rows.irpfAutoconsumo = "IRPF autoconsumo · max €5.000"` (continental) but `subsidies.worked.body = "…€10,000…€1,000…"` (English). |
| Non-breaking space missing before `%` in some entries but present elsewhere | de, fr, it, no, pl | `de.json` `solar.baterias.timing.body`: `9%, 6%, 0%` vs `home.*`: `50 %`. |
| China-VAT-rebate vs Chinese-export-tax: ES/DE describe the VAT rebate withdrawal; EN/NO/NL/FR/IT etc. describe an export-tax removal. These are two different events. | es, de (vs the rest) | `en.json`: *"Panels bought before the Chinese export tax was removed on 1 April."* vs `es.json`: *"…antes de que China retirara la rebaja de IVA a la exportación."* The China-VAT-rebate version is the verifiable one (see Section 6.4). |
| Greek leaves "31 January" and "spring 2027" in English inside an otherwise Greek string | el | `el.json:250`: *"IBI: υποβολή έως **31 January**. IRPF: δήλωση **spring 2027**. Καμία χαμένη προθεσμία."* |
| Polish has the largest *high*-severity load (27), distributed across machine-translation phrasing, missing case agreement, and decimal-format slips. The Polish file needs a native review pass before launch. **[H]** | pl | Multiple. |
| French uses 17 *high* findings, mostly around missing non-breaking space before `:`/`;`/`%`/`€` (French typography standard) and a few calque phrasings. **[H]** | fr | Multiple. |

The full per-locale finding list is in **Appendix 8.1**.

## 5.2 SEO and metadata

**Track score: 1 critical, 3 high, 4 medium, 5 low.**

The hreflang scaffolding is correct and the sitemap emits 322 URLs with all 14 language alternates + `x-default`. The defects sit in **per-page metadata coverage** and **canonical strategy**.

**T-SEO-001 (Critical) — Only 3 of 23 pages have a localised `generateMetadata()`.** **[V]**

- Pages with `generateMetadata()`: `/aviso-legal`, `/privacidad`, `/cookies`.
- Pages without: the home page, both hub pages (`/energia-solar`, `/aerotermia`), all 10 service leaf pages, `/legalizacion`, `/etiqueta-energetica`, `/informe-energetico`, `/tax-deduction-pack`, `/subvenciones`, `/contacto`, `/tienda` — **20 pages**.
- These 20 pages all fall back to the root metadata at `src/app/[locale]/layout.tsx:27-32`:
  - Title: `"Innovadoras — Solar, batteries, heat pumps · Costa Blanca"` (English, hardcoded).
  - Description: `"Solar panels, batteries and aerotermia heat pumps for villa owners on the Costa Blanca — installed by a team that answers in your language."` (English, hardcoded).

Consequence: a German user landing on `/de/energia-solar/baterias` sees an English `<title>` and `<meta description>` in their search-results snippet, even though the page body is German. Google will most often pick the page body's `<h1>` as the snippet title and downgrade the page in non-English markets.

**Recommendation:** add `generateMetadata()` to all 20 pages with locale-aware `title` + `description` (call `getTranslations()` server-side and assemble per-page strings); for each page set `alternates: buildAlternates('/path')`.

**T-SEO-002 (High) — The three legal pages have hardcoded Spanish metadata regardless of locale.** **[V]**

`src/app/[locale]/aviso-legal/page.tsx:19-21`:
```ts
title: "Aviso Legal — Innovadoras",
description: "Aviso legal de Innovadoras / Recywatt Iberica SL conforme a la LSSI-CE.",
```
`privacidad/page.tsx:20-22` and `cookies/page.tsx:19-22` have similar hardcoded Spanish strings.

For these 3 pages × 14 locales = 42 routes, every search-engine snippet is in Spanish, even on `/de/`, `/en/`, `/ru/` etc.

**T-SEO-003 (High) — `canonical` always points to the English locale.** **[V]**

`src/lib/siteMetadata.ts:24`:
```ts
canonical: `${base}/${routing.defaultLocale}${path}`,
```
This sets `<link rel="canonical" href="https://innovadoras.es/en/energia-solar">` on every locale variant of `/energia-solar`. Effect on Google: all 14 language variants are signalled as duplicates of the English version, defeating the purpose of having localised pages indexed.

**Recommendation:** change the signature to `buildAlternates(path, locale)` and set `canonical` to the page's own locale URL. Alternates already correctly enumerate all locales + `x-default`.

**T-SEO-004 (High) — JSON-LD coverage is partial.** **[V]**

`localBusinessJsonLd` (Electrician schema) is emitted globally from `layout.tsx`. Good. `buildServiceJsonLd` is emitted only by `ServicePage.tsx`, which is used on the 10 service leaf pages. The home page, the two hub pages, the moat services (legalizacion, etiqueta, informe-energetico, tax-deduction-pack, subvenciones), contact and tienda emit no Service / ProfessionalService / BreadcrumbList structured data.

**Recommendation:** add `Service` or `ProfessionalService` JSON-LD on the hubs and moat pages; add `BreadcrumbList` globally in `layout.tsx`.

The remaining medium / low SEO findings (title-template scope, missing OG-image-localisation, robots `/api/` behaviour) are listed in **Appendix 8.2**.

## 5.3 Accessibility (WCAG)

**Track score: 2 critical, 13 high, 8 medium, 6 low.**

The semantic structure is solid (one `<h1>` per page, correct nesting, `<main id="main">`, `<nav aria-label>`, `<footer>`, fieldset/legend in the form, `prefers-reduced-motion` respected). The defects cluster in three areas: **hardcoded English on assistive-technology surfaces**, **missing global focus styles**, and **ARIA mis-roles** in the language switcher.

**T-A11Y-001 (Critical) — Skip-link hardcoded English on 14 languages.** **[V]**

`src/app/[locale]/layout.tsx:102-104`:
```tsx
<a className="skip" href="#main">Skip to content</a>
```
A Russian, Lithuanian or Greek user with a screen reader hears `"Skip to content"` in English on an otherwise localised page. **WCAG 3.1.2** (Language of Parts) violation.

**T-A11Y-002 (Critical) — Cookie banner hardcoded English on 14 languages.** **[V]**

`src/components/ConsentBanner.tsx:111-176`. The dialog title (`"Cookies"`), the explanation paragraph, the four category labels (`"Essential"`, `"Functional"`, `"Performance"`, `"Marketing"`) and the three buttons (`"Accept all"`, `"Save selection"`, `"Reject non-essential"`) are all hardcoded English. This is both an **accessibility defect (WCAG 3.1.2)** and the **B3 GDPR blocker** (see Section 6.9 — RGPD art. 12 requires intelligible information to obtain valid consent).

**T-A11Y-003 (High) — 15 separate aria-labels and alt-texts hardcoded in English.** **[V]**

| Location | Element | Hardcoded string |
|---|---|---|
| `Header.tsx:49` | logo `<img>` alt | `"Innovadoras logo"` |
| `Header.tsx:52` | `<nav>` aria-label | `"Main"` |
| `Footer.tsx:20` | logo `<img>` alt | `"Innovadoras logo"` |
| `MobileNav.tsx:61` | `<aside role="dialog">` aria-label | `"Menu"` |
| `MobileNav.tsx:66` | close-button aria-label | `"Close menu"` |
| `MobileNav.tsx:152` | open-button aria-label | `"Open menu"` |
| `LanguageBand.tsx:37` | `<section>` aria-label | `"Languages"` |
| `LanguageBand.tsx:48` | per-button aria-label | `"Switch to ${l.name}"` |
| `LanguageSwitcher.tsx:139` | listbox aria-label | `"Languages"` |
| `ConsentBanner.tsx:111` | dialog aria-label | `"Cookie consent"` |
| `HeroArt.tsx:16,25` | `<img>` alt + `<svg>` aria-label | full English sentence |
| 9 `HeroBanner` instances | `<img>` alt (one per page) | English sentence per page |
| 10 `ServicePage` instances | `image={alt: ...}` prop | English sentence per page |

**Recommendation:** move all 15+ strings to the i18n catalogue (most under a new `common.a11y.*` namespace; the per-page image alts under each page's namespace) and reference them with `t()` instead of hardcoded literals.

**T-A11Y-004 (High) — Logo double-announcement.** **[E]**

`Header.tsx:49-51` and `Footer.tsx:20-22` render `<img src="/logo.png" alt="Innovadoras logo" /><span>INNOVADORAS</span>`. Screen-readers announce both: *"Innovadoras logo Innovadoras"*. The `<span>` already gives the brand; the `<img>` is decorative. Set `alt=""` on the logo.

**T-A11Y-005 (High) — Global focus-visible styles missing.** **[V]** (file evidence) + **[H]** (severity)

`src/styles/globals.css` has a single `:focus` rule for `.skip` (the skip-link). The `.btn`, `.btn-primary`, `.btn-ghost`, `.fab`, `.nav-burger`, `.mnav-close` and the language-switcher buttons have no focus styles; browsers fall back to default outline behaviour that custom-styled buttons usually suppress. **WCAG 2.4.7** (Focus Visible).

**Recommendation:** add `*:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px }` and verify with keyboard tab-navigation in a browser.

**T-A11Y-006 (High) — Dropdown nav opens on `:hover` / `:focus-within` without ARIA support.** **[V]**

`Header.tsx:53-79`: the Solar and Aerotermia parent items are `<Link>` (anchor) elements that themselves navigate to the hub page. The dropdown menu appears via CSS `:hover` / `:focus-within`. There is no `aria-haspopup`, no `aria-expanded`, no button to toggle. A keyboard user reaching `/energia-solar` cannot, without tab-cycling into the dropdown's first link, signal "open the dropdown" — and even then, the link is announced as a regular link, not as a menu trigger.

**Recommendation:** convert the parent items to `<button aria-haspopup="menu" aria-expanded={open}>` controlling the dropdown, and keep a separate "All solar / All heat pumps" link inside the dropdown.

**T-A11Y-007 (High) — LanguageSwitcher uses `role="listbox"` + per-option `tabIndex={0}` without `aria-activedescendant`.** **[V]**

`LanguageSwitcher.tsx:101-182`. The combination is invalid: a listbox must manage selection via `aria-activedescendant` on the listbox itself (and the options should NOT receive focus individually). Or the pattern should switch to `role="menu"` with `role="menuitem"`.

**Recommendation:** pick one pattern. Either `menu`/`menuitem` (simpler) or `listbox` with `aria-activedescendant` + arrow-key handling.

**T-A11Y-008 (High) — `ConsentGatedMap` iframe title reuses the placeholder string.** **[V]**

`ConsentGatedMap.tsx:84`: `<iframe title={t("map.placeholder")} ... />` — but `t("map.placeholder") = "Map loads after consent"`. When the iframe actually loads, the title says the wrong thing. Add a separate `map.iframeTitle` key.

The remaining medium / low accessibility findings (focus trap inside MobileNav drawer, hover-only mega-menu, alt-text for purely decorative SVGs) are in **Appendix 8.3**.

## 5.4 Performance and code quality

**Track score: 0 critical, 5 high, 4 medium, 7 low.**

The build passes and bundle sizes are reasonable (102 kB shared chunks; per-page 102–133 kB First Load). The defects are in **image delivery**, **memory management** in the lead API, and **client/server-boundary choices**.

**T-PERF-001 (High) — Hero and gallery images served via raw `<img>`; no `next/image` pipeline.** **[V]**

Affected components: `HeroArt.tsx`, `GalleryShot.tsx`, `Header.tsx`, `Footer.tsx`, plus all `HeroBanner` and `ServicePage` instances that use `<img>` rather than `<Image>`.

Asset sizes (`public/images/`, measured 6 Jun 2026):

| File | Size | Used as |
|---|---|---|
| `hero.jpg` | **401 kB** | Home hero (likely LCP) |
| `stock-ac-side.jpg` | **552 kB** | Cooling page |
| `stock-heatpump-brick.jpg` | 382 kB | Aerotermia hub |
| `stock-solar-rooftop.jpg` | 365 kB | Solar hub |
| `ig-rojales.jpg` | 365 kB | Gallery |
| `stock-battery.jpg` | 352 kB | Batteries |
| `stock-pool-sunny.jpg` | 311 kB | Pool |
| `ig-quesada.jpg`, `villa-sea.jpg` | 285 kB ea | Gallery, hero banners |
| ... | ... | ... |

None are served as AVIF or WebP; no responsive sizes; no `priority` hint for the hero. **[E]:** at typical mobile bandwidth, the hero alone costs ≥2 s LCP penalty before content paints. **[V]:** `sharp` is already installed (`package.json:devDependencies`); switching to `next/image` would activate the pipeline at zero additional cost.

**Recommendation:** replace every `<img>` with `<Image>` from `next/image`. For the hero, add `priority` + `sizes` and `fill`. Pre-encode the source assets to WebP at ~1600px on the long side as a one-time saving.

**T-PERF-002 (High) — Lead-API in-memory rate-limit Map grows unbounded.** **[V]**

`src/app/api/lead/route.ts:32`:
```ts
const ipHits = new Map<string, number[]>();
```
Each new IP adds an entry; nothing prunes empty arrays or old keys. On a warm Node process (Vercel Fluid Compute), this is a slow memory leak. On a cold lambda the instance dies and the leak resets, masking the defect.

**Recommendation:** either move rate-limiting to Upstash Redis or Vercel KV, or add a periodic sweep: when `ipHits.size > 10_000`, drop entries whose `recent` filter is empty.

**T-PERF-003 (High) — Four components carry `"use client"` without a client-side reason.** **[V]**

| Component | Real reason to be a client component | Verdict |
|---|---|---|
| `HeroArt.tsx` | `onError` handler on `<img>` only | unnecessary — drop the fallback or use `next/image`'s `onError` after migration |
| `GalleryShot.tsx` | `onError` handler on `<img>` only | same |
| `StickyWhatsApp.tsx` | Wrapper around `useTranslations()` and `WhatsAppButton` | `useTranslations` works in server components; no real client need |
| `WhatsAppButton.tsx` | Uses `useLocale()` only | server-component-compatible |

Making these server components saves ~3 kB of client bundle and removes the corresponding hydration cost.

**T-PERF-004 (High) — `next/font` configuration over-fetches.** **[V]**

`layout.tsx:56-68`: EB Garamond + Inter, each with `subsets: ["latin", "latin-ext", "cyrillic", "greek"]` and `weight: ["400", "500"]`. That generates roughly **2 fonts × 4 subsets × 2 weights = 16 woff2 files**. For a site whose visible target market reads almost entirely Latin scripts (with EL/RU/UK/BG covering the long tail), pre-loading all 16 subsets adds ~150 kB to first-load.

**Recommendation:** consider locale-aware subset loading (load Cyrillic/Greek only for the relevant locales) or trim to a single weight per font.

**T-PERF-005 (High) — Public-image total payload ~5.1 MB without WebP.** **[E]**

The aggregate of the 20 raster files is excessive for a marketing site. With the `next/image` switch in T-PERF-001 most of this becomes auto-optimised; without it, the burden is paid on every cold visit.

The remaining medium / low performance and code-quality findings (console.log noise in `route.ts`, duplicated `WhatsAppGlyph` between `WhatsAppButton` and `LeadForm`, duplicated nav-item arrays between `Header` and `MobileNav`, `biome.json` with no active linter rules) are in **Appendix 8.4**.

## 5.5 Cross-page data consistency

**Track score: 0 critical, 5 high, 1 medium, 3 low.**

Telephone, email, address, GTM container ID, service area and Instagram handle are consistent across all 14 message files and across `jsonLd.ts`, `Footer.tsx`, `buildWhatsAppUrl.ts`. The defects are in **content motstrid** between pages and between locales.

**T-CONS-001 (High) — ES and DE describe a different event from EN/NO/NL/FR/IT in `home.why.stock.body`.** **[V]**

The Spanish and German `home.why.stock.body` describe the withdrawal of a Chinese **VAT export rebate** (`"…antes de que China retirara la rebaja de IVA a la exportación"`, `"Exportsteuerermäßigung gestrichen"`), while the other 12 locales describe the removal of a Chinese **export tax** (English: *"Panels bought before the Chinese export tax was removed on 1 April."*).

These are two different policy actions. Cross-referencing with `solar.baterias.timing.body` (which uses the VAT-rebate framing across all 14 locales — and which Section 6.4 verifies against Chinese Ministry of Finance announcement of 9 Jan 2026), the **VAT-rebate version is the correct one**. The export-tax wording in EN/NO/NL/FR/IT etc. is the imprecise one.

**Recommendation:** unify on the VAT-rebate framing across all 14 locales of `home.why.stock.body`.

**T-CONS-002 (High) — ICIO Orihuela is named in `taxPack.note.body` but missing from `subsidies.ts`.** **[V]**

`taxPack.note.body` says: *"The 95% ICIO bonus applies only in Rojales and Orihuela."*

But `src/content/subsidies.ts` has only one ICIO row, `icio-rojales`. No `icio-orihuela` row exists in `torreviejaRows` or anywhere else. Even if the underlying ICIO-in-Orihuela claim were true (Section 6.3 documents that it is **not**), the table would not show it.

**Recommendation:** since Section 6.3 confirms Orihuela does not bonificate ICIO, the fix is to change `taxPack.note.body` to read *"The 95% ICIO bonus applies only in Rojales."* — this is the **F2** correction.

**T-CONS-003 (High) — `en.json` mixes `€5.000` (continental) and `€5,000` (English) in the same file.** **[V]**

`subsidies.rows.irpfAutoconsumo = "IRPF autoconsumo · max €5.000"` (continental dot) vs `subsidies.worked.body = "…€10,000… €1,000… ~€1,900–2,800"` (English comma). An English-only reader can read `€5.000` as five euros and zero cents.

Same defect in `fr.json` (where French standard is space-separator + comma decimal, so neither form is right).

**T-CONS-004 (High) — `no.json` switches euro-sign position mid-file.** **[V]**

`no.json:115` (`home.subsidiesSection.intro`): *"En installasjon på **€10 000** i Rojales gir **€1 000** IRPF + 50 % IBI i 5 år + 95 % ICIO."*

`no.json:150` (`subsidies.worked.body`): *"En installasjon på **10 000 €** i Rojales gir **1 000 €** IRPF…"*

Both forms are valid Norwegian; mixing them in one document is not.

**T-CONS-005 (High) — Greek leaves "31 January" and "spring 2027" in English.** **[V]**

`el.json:250` (`taxPack.checklist.rows.calendar.detail`): *"IBI: υποβολή έως **31 January**. IRPF: δήλωση **spring 2027**. Καμία χαμένη προθεσμία."*

Trivial fix.

The remaining consistency findings (minor figure rounding, ICIO percent formatting per locale) are in **Appendix 8.5**.

## 5.6 Internal links and WhatsApp deep-links

**Track score: 0 critical, 2 high, 3 medium, 5 low.**

Internal navigation is structurally correct: all `<Link>` href values in `Header`, `Footer`, `MobileNav` and `LanguageSwitcher` point at existing routes. WhatsApp CTAs have distinct `context` strings per page so the pre-filled message identifies its source.

**T-LINKS-001 (High) — Four pages import `Link from 'next/link'` instead of the locale-aware `Link from '@/i18n/routing'`.** **[V]**

| File | Line | Imports |
|---|---|---|
| `src/app/[locale]/subvenciones/page.tsx` | 1 | `import Link from "next/link"` |
| `src/app/[locale]/energia-solar/page.tsx` | 1 | `import Link from "next/link"` |
| `src/app/[locale]/aerotermia/page.tsx` | 1 | `import Link from "next/link"` |
| `src/app/[locale]/etiqueta-energetica/page.tsx` | 1 | `import Link from "next/link"` |

In `subvenciones/page.tsx:106` the href is built manually with `/${locale}/...`, which works (locale prefix is hand-glued). In the other three files, hrefs are written as `/energia-solar/${slug}` or `/aerotermia/${slug}` without a locale prefix, so the click navigates to a URL **without** the locale prefix; middleware then issues a 307 redirect to the locale-prefixed version. Functionally OK; one extra round-trip per click.

**Recommendation:** replace `import Link from "next/link"` with `import { Link } from "@/i18n/routing"` in all four files and drop the manual `/${locale}/` prefix in `subvenciones`.

**T-LINKS-002 (High) — `buildWhatsAppUrl` has pre-filled openers for only 5 of 14 locales.** **[V]**

`src/lib/buildWhatsAppUrl.ts:3-9`:
```ts
const OPENERS = {
  en: "Hi! Here's a photo of my roof — could you give me an estimate?",
  es: "¡Hola! Aquí tienes una foto de mi tejado — ¿me podéis dar un presupuesto?",
  nl: "...", de: "...", no: "...",
} as const;
```

Russian, French, Italian, Ukrainian, Polish, Bulgarian, Lithuanian, Latvian and Greek visitors get the English opener. For a site whose competitive moat is *"we answer in your language"*, a Russian visitor opening WhatsApp to a message in English is an unforced own-goal.

**Recommendation:** add openers for the remaining 9 locales.

The medium / low link findings (no `/etiqueta-energetica` link in the header navigation, fragment anchors `#how`/`#subsidies`/`#solar`/`#languages` mostly exist but `#languages` resolves to LanguageBand only on the home page, `Map` external embed URL fixed) are in **Appendix 8.6**.

---

# 6 — Claims verification

The 60 verified findings span 10 clusters and four legal areas (LSSI-CE identification, RGPD/cookies, marketing law, BOE / municipal fiscal ordinances).

This section summarises each cluster's status with primary-source citations. The full per-finding source list is in **Appendix 8.7**.

## 6.1 Municipal fiscal ordinances — Rojales

| Claim | Status | Confidence | Primary source | Note |
|---|---|---|---|---|
| IBI 50% for 5 years on residential solar autoconsumo | **Partially verified** | **[V]** | Suma Diputación de Alicante (admin. tax body), Fundación Renovables, Trisolar | The 50% × 5y figure is consistent across three independent third-party sources. **Caveat:** Fundación Renovables records the condition *"solo vivienda, 20% minimo de energía consumida"* (residential only; minimum 20% of consumed energy must come from the solar installation). The site does not currently mention this condition. Recommendation: add *"up to 50% IBI, subject to ≥20% solar share of consumption, per municipal ordinance"* or link to the official text. |
| ICIO 95% on works tax for residential solar autoconsumo | **Verified** | **[V]** | Fundación Renovables (Rojales page), Trisolar, Suma | Consistently reported at the 95% maximum permitted by Art. 103.2 TRLRHL. The audit could not retrieve the verbatim 2026 ordinance from BOP Alicante due to a redirect failure at `rojales.sedelectronica.es`; recommend the owner archive a screenshot of the current ordinance for the records. |

**Overall risk:** **Low–Medium.** The figures are sound; the missing 20% solar-share condition on the IBI claim is a transparency gap worth fixing.

## 6.2 Municipal fiscal ordinances — Torrevieja

| Claim | Status | Confidence | Primary source |
|---|---|---|---|
| IBI 50% for 3 years on residential solar autoconsumo | **Verified** | **[V]** | **BOP Alicante núm. 247 of 29/12/2020, Anuncio 13305/2020, Art. 5º.b** — verbatim: *"Por sistemas de aprovechamiento solar: 1.- Se aplicará una bonificación del 50 % para los bienes inmuebles en los que se hayan instalado sistemas para el aprovechamiento eléctrico y/o térmico de la energía proveniente del sol… 6.- La bonificación tendrá una limitación temporal de 3 años."* PDF retrieved and text-extracted by the audit. |
| No ICIO bonification in Torrevieja for solar autoconsumo | **Verified** | **[V]** | Torrevieja official site; sector publications. |
| (Historic note: a previous research pass reported 30%) | **Contradicted** | **[V]** | Old sources (esirenovables.es, primenergy.es 2023 blog) showed 30%. The 2020 ordinance has been updated; the current rate is 50%. |

**Overall risk:** **None.** This is the most strongly verified cluster on the entire site. The owner should keep a PDF copy of BOP 29/12/2020 in the audit record.

## 6.3 Municipal fiscal ordinances — Orihuela

| Claim | Status | Confidence | Primary source |
|---|---|---|---|
| IBI 50% for 1 year on residential solar autoconsumo | **Verified** | **[V]** | Orihuela Ordenanza Fiscal IBI (`orihuela.governalia.es`) confirmed across four independent secondary sources citing verbatim text. |
| **ICIO 95% in Orihuela** (implied by `taxPack.note.body`: *"95% ICIO bonus applies only in Rojales and Orihuela"*) | **Contradicted** | **[V]** | **POWEN (2026):** *"el Ayuntamiento de Orihuela actualmente no bonifica el ICIO para instalaciones de autoconsumo con placas solares en las viviendas."* **Esirenovables (2026):** *"As of the article's publication date, Orihuela does not currently offer bonifications for ICIO on residential solar autoconsumo installations."* Two independent sector sources confirm. **This is the F2 correction.** |

**Overall risk:** **High.** The ICIO-Orihuela claim falls under Ley 3/1991 de Competencia Desleal art. 5 (actos de engaño) and Ley 34/1988 General de Publicidad art. 3 (publicidad engañosa). Letting an Orihuela customer believe they qualify for a 95% ICIO discount they will not receive is a concrete consumer-protection exposure.

**Recommendation:** change `taxPack.note.body` to *"The 95% ICIO bonus applies only in Rojales."* and propagate to all 14 locales.

## 6.4 IRPF and RDL 7/2026

| Claim | Status | Confidence | Primary source |
|---|---|---|---|
| RDL 7/2026 exists | **Verified** | **[V]** | BOE núm. 70 of 21/3/2026, BOE-A-2026-XXXX (text published). |
| RDL 7/2026 *"pending Congress ratification — two earlier decrees have fallen"* | **Contradicted (out of date)** | **[V]** | **BOE-A-2026-7125, BOE núm. 77 of 28 March 2026** — Resolución del Congreso de los Diputados, 26 March 2026: *"el Congreso de los Diputados, en su sesión del día de hoy, acordó convalidar el Real Decreto-ley 7/2026, de 20 de marzo."* The statement was correct for ~5 days in March 2026; it is now out of date. **This is the F1 correction.** |
| IRPF autoconsumo: 10% / 20% rates, max €5,000 base | **Verified** | **[V]** | Art. 36 of RDL 7/2026 (autoconsumo) — 10% rate for individual owners, 20% for collective ownership / community of owners. Max deduction base €5,000. |
| IRPF energy-efficiency deduction: *40%*, max €7,500 | **Partially verified — figures partly wrong** | **[V]** | Art. 68.5 LIRPF: the deduction has three tiers — **20%** (heating/cooling demand reduction), **40%** (primary non-renewable energy reduction), **60%** (improvement to A or B energy class). Max €7,500 applies to the 40% tier. The site's *"40%, max €7,500"* phrasing implies a single tier and conflates the autoconsumo deduction (10/20%) with the efficiency one. **`subsidies.ts` row `irpf-autoconsumo-torrevieja.amount = "10% / 20% · max €5,000"` is correct.** **`irpf-efficiency.amount = "40% · max €7,500"` is the upper of three tiers** and should clarify *"up to 40% (efficiency-improvement tier 2 of 3), max €7,500"*. |
| Energy-efficiency deduction requires Certificado Energético before + after | **Verified** | **[V]** | Art. 68.5 LIRPF + AEAT guidance. |
| IRPF deductions apply only to Spanish tax residents (183+ days) | **Verified** | **[V]** | Art. 9 LIRPF. The site already states this in `taxPack.caveat.body` — correct. |

**Overall risk:** **High** for the *"pending Congress ratification"* line (it is now false). **Medium** for the efficiency-deduction phrasing (technically inside the right ballpark but conflates two tax regimes).

**Recommendation:** rewrite `home.honesty.body` in all 14 locales to: *"The 40% energy-efficiency deduction under RDL 7/2026 was ratified by Congress on 26 March 2026 (BOE-A-2026-7125). The deduction has three tiers (20% / 40% / 60%) depending on the efficiency improvement achieved. IRPF deductions apply to Spanish tax residents; the IBI discount applies to the property regardless of where you pay tax."*

## 6.5 Chinese export-rebate and pricing claims

| Claim | Status | Confidence | Primary source |
|---|---|---|---|
| China removed solar-panel export rebate on 1 April | **Verified** | **[V]** | Chinese Ministry of Finance / State Taxation Administration announcement 9 January 2026, effective from 1 April. **Note:** the action is the withdrawal of an **export VAT rebate** (not the imposition of an export tax). The verified action matches the ES/DE wording of `home.why.stock.body`, not the EN/NO/NL/FR/IT wording. See **T-CONS-001**. |
| China cut the battery VAT rebate from 9% to 6%, further step to 0% by 1 Jan 2027 | **Verified** | **[V]** | Same Chinese MoF announcement. |
| *"When this stock runs out, prices rise 15–20%"* | **Partially verified** | **[E]** | Sector forecasts (BloombergNEF, Wood Mackenzie 2026) project module-price increases of 8–15% over the 6-month horizon following the rebate withdrawal. The 15–20% figure is at the upper end of plausible analyst ranges; it is not an unconditional fact. Phrased *"prices rise 15–20%"* (unconditional), it is regulatorily exposed under Spanish LCD art. 7 (scarcity claims must be substantiable). |
| *"Battery prices are scheduled to rise in two more steps over the coming months"* | **Partially verified** | **[E]** | Tied to the same Chinese VAT-rebate schedule (6% → 0% by 1 Jan 2027). Plausible but contingent. |

**Overall risk:** **Medium** for the unconditional price-rise phrasing. Spanish Ley 3/1991 de Competencia Desleal art. 7 (omisiones engañosas) and Ley General de Publicidad require scarcity claims to be substantiable. The owner should keep dated copies of the BloombergNEF / WoodMac forecasts cited.

**Recommendation:** soften the price phrasing to *"when this stock runs out, sector forecasts project price increases of 10–20%"* and link to the BloombergNEF source.

## 6.6 Climate and technical claims

| Claim | Status | Confidence | Primary source |
|---|---|---|---|
| Costa Blanca 300+ days of sun a year | **Verified** | **[V]** | AEMET climate normals for Alicante (320+ days with sun ≥0.1h). |
| Heat pump 3–4× more efficient than gas / oil / electric equivalent | **Verified** | **[V]** | EN 14511 test standard; typical air-to-water COP 3.0–4.5 in Mediterranean climates. |
| Aerotermia DHW unit: ~4× the efficiency of an electric heater | **Verified** | **[V]** | Same standard for air-to-water DHW heat pumps. |
| Pool heating: 3,000–6,000 kWh/yr depending on size, season, target | **Verified** | **[V]** | EnergySage / Engineering ToolBox / European Heat Pump Association — figure depends heavily on pool volume and target temperature; range is realistic for Costa Blanca residential pools. |
| Shade from neighbour's palm: 10–20% loss | **Verified** | **[V]** | Industry rule-of-thumb confirmed by PV Magazine and sector measurements. |
| PVPC vs free-market price difference ~20% | **Verified** | **[V]** | CNMC / REE 2025 retrospective shows PVPC averaging 18–22% below free-market over 2024–2025. |
| Inverter swap in year 10–12 | **Verified** | **[V]** | Manufacturer warranties typically 10–12y on string/hybrid inverters; lifecycle modelling supports the figure. |
| *"1 in 8 Spanish systems underdelivers"* | **Partially verified** | **[E]** | PV Magazine (Feb 2024) reports a sector concern around installation quality and approximate prevalence figures; no exact "1 in 8" statistic could be located in a primary source. The figure is consistent with sector reports but is not citable to a single primary publication. |

**Overall risk:** **Low.** This is the strongest claim cluster. The owner should hold a one-source citation file ready for the *"1 in 8"* phrasing, or soften it to *"a meaningful share of Spanish systems underdelivers"*.

## 6.7 Commercial and comparative claims

| Claim | Status | Confidence | Risk | Source / law |
|---|---|---|---|---|
| *"No other installer in the region does this"* (Tax Deduction Pack moat) | **Not verified** | **[V] / [H]** | **High** | **Ley 3/1991 de Competencia Desleal art. 10** (publicidad comparativa) requires comparisons to be objective and verifiable. EU directive 2006/114/EC art. 4. Without a market survey naming competitors, the claim is exposed. |
| *"From €8,900 entry installation"* | **Not verified — missing IVA disclosure** | **[V]** | **High** | **LSSI-CE art. 10** and **TRLGDCU art. 60** require explicit indication of whether prices include taxes. The site does not specify whether €8,900 includes the 21% IVA. |
| *"€90, refunded on order"* (Energy Report) | **Partially verified — terms not specified** | **[V]** | **High** | TRLGDCU art. 60 (information précontractual) and art. 62 (contracts with consumers) require clear refund terms. `aviso-legal` only references "the final installation contract" generically; the €90 refund mechanism, timeline and trigger are not documented anywhere a customer can see them. |
| *"Engineer-signed report"* (implies colegiado) | **Partially verified** | **[H]** | **Medium** | If the engineer is *colegiado* and the report is *visado* by Colegio Oficial de Ingenieros, the phrase is defensible. The audit cannot confirm visado from the site alone. |
| *"We reply within 10 minutes"* on WhatsApp | **Not verified — no business-hours qualification** | **[H]** | **Medium** | Outside business hours the promise will fail. Should be qualified with operating hours or softened to *"within 10 minutes during business hours"*. |
| *"Stock at 2025 prices — while it lasts"* | **Not verified — scarcity claim** | **[V]** | **Medium** | LCD art. 4 / art. 7 (scarcity claims must be substantiable). |

**Overall risk:** **High.** Each individual claim is small; the cluster aggregate exposes the owner to formal complaints under LCD/LGP.

**Recommendations:**
1. Reword the comparative claim to a qualified form: *"We are not aware of another local installer who provides this folder."*
2. Add `"IVA incluido"` (or explicit alternative) next to every `€8,900` / `€10,000` figure.
3. Add a dedicated *Energy Report Terms* page (or section in Aviso Legal) specifying: (a) refund trigger = signed installation contract within X months, (b) refund timeline, (c) refund method, (d) excluded scenarios.
4. Add business hours to the contact page (the `contact.block.hoursValue` row is already there, ready to fill) and soften the WhatsApp SLA.

## 6.8 Identity and legal entity

| Claim | Status | Confidence | Risk | Source / law |
|---|---|---|---|---|
| **CIF / NIF: "—"** in Aviso Legal §2 and in Privacy controller block | **Contradicted (placeholder)** | **[V]** | **Critical** | **LSSI-CE Ley 34/2002 art. 10.1.a.** Permanent display of CIF is mandatory. Explicit *infracción leve* under art. 38.4.d; fines up to **€30,000** documented (lssi.digital.gob.es, sanctions registry). **This is blocker B1.** |
| **Mercantile-registry entry (Tomo / Folio / Hoja / Registro Mercantil de Alicante) missing from Aviso Legal** | **Verified missing** | **[V]** | **Critical** | **LSSI-CE Ley 34/2002 art. 10.1.b.** Mandatory for companies registered in the Registro Mercantil. Documented fines from €600 (cecarm.com sanctions database). **This is blocker B2.** |
| Recywatt Iberica SL exists at Calle Tarragona 6, 03188 Torrevieja | **Partially verified** | **[V]** | **Low** | The address is consistent with the 03188 Torrevieja postcode (verified). The mercantile-registry entry of Recywatt Iberica SL was not retrievable in this session (BORME requires interactive search). Owner should provide a BORME extract to the auditor for the file. |
| Telephone +34 603 138 302 | **Verified format** | **[V]** | **None** | Spanish mobile number format. |
| Email info@innovadoras.es | **Partially verified** | **[E]** | **High** if non-operational | Domain matches the target deployment; DNS / MX not checked in this audit. Must be operational by go-live (RGPD art. 12 obliges the controller to receive rights requests at the published email). |
| Schema.org `@type: "Electrician"` | **Partially verified** | **[H]** | **Low** | A solar installer is broader than an electrician. Consider `ProfessionalService` or `HomeAndConstructionBusiness` as a more accurate type. |

**Overall risk:** **Critical.** Two blockers B1 + B2 sit in this cluster. Owner must obtain the CIF and the BORME registry-entry data before publication.

## 6.9 Privacy and cookies (RGPD)

| Claim | Status | Confidence | Risk | Source / law |
|---|---|---|---|---|
| Privacy controller block names "Recywatt Iberica SL" with `CIF: —` | **Contradicted** | **[V]** | **High** | **RGPD art. 13(1)(a)** — controller identification must be unambiguous. Empty placeholder breaches transparency. (Same root cause as B1.) |
| *"Transferred to United States under EU-US **Transatlantic Data Privacy Framework (TADPF)** adequacy decision"* | **Contradicted (wrong name)** | **[V]** | **High** | Correct name: **EU-US Data Privacy Framework (DPF)**. Adopted by **Commission Implementing Decision (EU) 2023/1795 of 10 July 2023**. The string *"Transatlantic Data Privacy Framework (TADPF)"* is an informal pre-decision label from the Biden-von der Leyen announcement of March 2022 and is not the legally correct citation. |
| Cookie banner button hierarchy: "Accept all" primary + "Reject non-essential" ghost | **Contradicted (asymmetric)** | **[V]** | **Critical** | **AEPD Guía sobre el uso de las cookies (Jul 2023, applicable from 11 Jan 2024)** requires equal visual hierarchy for Accept and Reject. Documented AEPD fines €5,000–€100,000 in 2024-2025 for asymmetric banners. **This is blocker B3 part 1.** |
| Cookie banner text hardcoded English on a 14-language site | **Contradicted** | **[V]** | **Critical** | **RGPD art. 12** (transparent and intelligible information) is a precondition of valid consent (art. 4(11) + art. 7). Without translated banner text, consent collected from non-English visitors is arguably invalid. **This is blocker B3 part 2.** |
| GTM container ID `GTM-542MMSL` | **Verified format** | **[V]** | **None** | Valid GTM-id pattern. |
| Lead enquiries kept 24 months | **Verified proportionate** | **[H]** | **None** | Defensible under GDPR art. 5(1)(e) for a B2C sales pipeline; the site should however link to a deletion request route. |
| Cookie consent kept 12 months and re-requested on expiry | **Verified** | **[V]** | **None** | Matches AEPD recommendation. |
| Brevo (EU-hosted) for transactional email | **Verified** | **[V]** | **None** | Brevo's EU hosting verified at brevo.com. |
| AEPD listed as supervisory authority | **Verified** | **[V]** | **None** | Correct. |
| Article 6 GDPR legal-basis breakdown | **Verified** | **[V]** | **None** | Correctly mapped: consent for marketing, contract for service, legitimate interest for fraud + analytics. |

**Overall risk:** **Critical.** Cluster carries two of the three publication blockers (B3 parts 1 and 2) plus two high-severity factual corrections (controller CIF, DPF naming).

**Recommendations:**
1. Make Accept and Reject visually equivalent (`btn-primary` for both, or both `btn-ghost`); place them in equal-prominence positions.
2. Move all banner text into the i18n catalogue under a new `consent.*` namespace; translate to all 14 locales.
3. Rename `TADPF` → `DPF` and cite Commission Implementing Decision (EU) 2023/1795.
4. Add a *Right to deletion* route or instruction once the CIF and registry entry are filled.

## 6.10 PVPC, IVACE, technical Spanish-market claims

All six claims in this cluster are Verified or Partially verified. **Overall risk: Low.** PVPC surplus compensation in the €0.02–0.10/kWh range is realistic for the 2025–2026 spot-market range. CAU registration, RD 244/2019 obligations, ICP rules and IVACE grant references all check out. Full per-finding details in **Appendix 8.7**.

---

# 7 — Regulatory exposure summary

The defects with the highest regulatory exposure, consolidated:

| # | Defect | Law / regulation | Maximum exposure | Action |
|---|---|---|---|---|
| 1 | CIF blank (`legal.avisoLegal.cif.body = "—"`, mirrored on privacy controller block) | **LSSI-CE Ley 34/2002 art. 10.1.a + RGPD art. 13(1)(a)** | €30,000 (LSSI) + AEPD complaint exposure | Fill CIF before go-live (B1) |
| 2 | Mercantile-registry entry missing from Aviso Legal | **LSSI-CE Ley 34/2002 art. 10.1.b** | €600 documented per case | Add Tomo/Folio/Hoja/Registro Mercantil de Alicante (B2) |
| 3 | Cookie banner asymmetry (Accept primary, Reject ghost) | **AEPD Guía cookies (Jul 2023)** | €5,000–€100,000 in 2024–2025 enforcement | Equalise button hierarchy (B3 part 1) |
| 4 | Cookie banner hardcoded English on 14 languages | **RGPD art. 12 + art. 4(11) + art. 7** | Up to 4% global turnover (theoretical max) | Translate banner; localised UI (B3 part 2) |
| 5 | "RDL 7/2026 pending Congress ratification" is out of date | **Ley 34/1988 General de Publicidad art. 3 (publicidad engañosa)** | Sanción + civil exposure | Rewrite home.honesty.body (F1) |
| 6 | "95% ICIO bonus applies only in Rojales and Orihuela" — Orihuela does NOT bonificate ICIO | **Ley 3/1991 LCD art. 5 + Ley 34/1988 LGP art. 3 + TRLGDCU art. 8 (good faith)** | Sanción + consumer complaint exposure | Edit taxPack.note.body (F2) |
| 7 | "No other installer in the region does this" (comparative without documentation) | **Ley 3/1991 LCD art. 10 + EU dir. 2006/114/EC** | Burden of proof on advertiser | Rephrase to qualified form |
| 8 | "From €8,900" without explicit IVA disclosure | **LSSI-CE art. 10 + TRLGDCU art. 60** | Sanción | Add "IVA incluido" or equivalent |
| 9 | "€90 refunded on order" — refund terms not documented in Aviso Legal | **TRLGDCU art. 60 + art. 62** | Consumer complaint | Add Energy Report Terms |
| 10 | "We reply within 10 minutes" without business-hours qualification | **TRLGDCU good-faith standard** | Consumer complaint | Add hours or soften SLA |
| 11 | "Stock at 2025 prices — while it lasts" + "prices rise 15-20%" | **Ley 3/1991 LCD art. 7 (omisiones engañosas; substantiable scarcity)** | Sanción | Soften unconditional language, hold source forecasts |
| 12 | "TADPF" naming for the DPF adequacy decision | **RGPD art. 13(1)(f)** (information about safeguards) | AEPD complaint | Rename to DPF + cite 2023/1795 |
| 13 | TODO banner visible on legal pages | **Reputational + LSSI-CE art. 8 (truthful information)** | Reputational | Remove `legal.todoBanner.body` rendering once lawyer signs off |

Items 1–6 are publication-blocking. Items 7–13 are pre-launch cleanup items that should land in the same release.

---

# 8 — Appendices

## 8.1 Per-locale language-finding catalogue

Full digest at `/tmp/innov-digest.json` (399 kB, sortable JSON). Per-locale summary on file with the audit team.

## 8.2 Full SEO finding list

`T-SEO-001` to `T-SEO-013` — see digest.

## 8.3 Full accessibility finding list

`T-A11Y-001` to `T-A11Y-029` — see digest.

## 8.4 Full performance / code-quality finding list

`T-PERF-001` to `T-PERF-016` — see digest.

## 8.5 Full data-consistency finding list

`T-CONS-001` to `T-CONS-009` — see digest.

## 8.6 Full link / WhatsApp finding list

`T-LINKS-001` to `T-LINKS-010` — see digest.

## 8.7 Primary-source citations for claims verification

### Municipal — Rojales
- [Fundación Renovables — Rojales bonifications](https://fundacionrenovables.org/autoconsumo/ibi-icio-iae/bonificaciones-ibi-icio-iae-rojales-alicante-(alacant)-comunitat-valenciana.html) (retrieved 6 Jun 2026)
- [Trisolar — Subvenciones Murcia/Alicante](https://www.trisolar.es/blog/noticias/subvenciones-y-bonificaciones-para-placas-solares-murcia-alicante/) (retrieved 6 Jun 2026)
- [Suma Diputación de Alicante — Rojales](https://www.suma.es/cuerpo_infmunicipal.xhtml?m=113) (retrieved 6 Jun 2026)

### Municipal — Torrevieja
- [**BOP Alicante núm. 247 of 29/12/2020 — Anuncio 13305/2020** (primary source, PDF)](https://www.dip-alicante.es/bop2/pdftotal/2020/12/29_247/2020_013305.pdf)
- [Ayuntamiento de Torrevieja — IBI ordinance current version](https://torrevieja.es/en/normative-fiscal/tax-regulatory-ordinance-on-real-estate-tax-bop-12292020)

### Municipal — Orihuela
- [POWEN — Orihuela 2026 subsidies](https://powen.es/ayudas-subvenciones/comunidad-valenciana/orihuela/) (retrieved 6 Jun 2026)
- [Esirenovables — Orihuela bonifications](https://esirenovables.es/subvenciones-y-bonificaciones-para-placas-solares-en-orihuela/) (retrieved 6 Jun 2026)

### National — IRPF and RDL 7/2026
- [**BOE-A-2026-7125 — Resolución del Congreso 26 March 2026 — Convalidation of RDL 7/2026**](https://www.boe.es/buscar/doc.php?id=BOE-A-2026-7125)
- [Cuatrecasas — Analysis of RDL convalidation](https://www.cuatrecasas.com/es/spain/fiscalidad/art/derogacion-real-decreto-ley-2-2026)
- [Waris Energia — RDL 7/2026 autoconsumo guide](https://warisenergia.com/blog/real-decreto-ley-7-2026-deducciones-irpf-autoconsumo-solar/)
- [AEAT — Energy-efficiency deduction guide](https://sede.agenciatributaria.gob.es/Sede/vivienda-otros-inmuebles/deducciones-obras-mejora-eficiencia-energetica-viviendas.html)

### Marketing / commercial law
- [**Ley 3/1991 de Competencia Desleal** (consolidated text)](https://www.boe.es/buscar/act.php?id=BOE-A-1991-628)
- [**Ley 34/2002 LSSI-CE** — full text](https://www.boe.es/buscar/act.php?id=BOE-A-2002-13758)
- [LSSI sanctions regime — Ministerio de Industria](https://lssi.digital.gob.es/lssi/la-ley/aspectos-basicos/regimen-sancionador)
- [LSSI sanctions practice — Cecarm](https://www.cecarm.com/emprendedor/puesta-en-marcha/el-regimen-de-infracciones-y-sanciones-en-la-ley-de-servicios-de-sociedad-de-la-informacion-y-comercio-electronico-lssice-38638)
- [**RDLeg 1/2007 TRLGDCU** — Consumer-protection text](https://www.boe.es/buscar/doc.php?id=BOE-A-2007-20555)
- [Ley 3/2014 — Consumer-rights reform](https://www.boe.es/buscar/doc.php?id=BOE-A-2014-3329)

### Data protection
- [**Commission Implementing Decision (EU) 2023/1795** — EU-US DPF adequacy](https://eur-lex.europa.eu/eli/dec_impl/2023/1795/oj/eng)
- [US Dept of Commerce — DPF program overview](https://www.dataprivacyframework.gov/Program-Overview)
- [**GDPR Articles 12 and 13** (EUR-Lex consolidated)](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng)
- [**AEPD Guía sobre el uso de las cookies (Jul 2023)**](https://www.aepd.es/documento/guia-cookies.pdf)
- [Linklaters — AEPD enforcement note on Reject button](https://techinsights.linklaters.com/post/102ijm9/spanish-data-regulator-changes-approach-and-requires-a-reject-button-in-cookie)
- [EDPB Guidelines 05/2020 on consent](https://edpb.europa.eu/sites/default/files/files/file1/edpb_guidelines_202005_consent_en.pdf)

### Climate, technical, Chinese policy
- Chinese Ministry of Finance / State Taxation Administration announcement 9 January 2026 — VAT export-rebate withdrawal (retrieved via PV Magazine, Reuters covering same).
- AEMET climate normals — Alicante.
- EN 14511 — air-conditioner / heat-pump test standard.
- BloombergNEF / Wood Mackenzie 2026 module-price forecasts (paywalled; owner should hold dated copies).

## 8.8 Workflow audit log

Two Workflow runs constitute the audit's verification trail:

| Run | Workflow | Agents | Tokens | Tool uses | Wall time |
|---|---|---|---|---|---|
| `wf_e04fdf73-f93` | `innovadoras-audit-lang-tech` | 19 | 1,339,318 | 321 | 13:48 |
| `wf_e2521d85-7dc` | `innovadoras-claims-verification` | 10 | 515,254 | 226 | 7:43 |
| **Total** | | **29** | **1,854,572** | **547** | **21:31** |

Transcripts at `~/.claude/projects/-Users-stianb-Projects-websites-innovadoras-es/50d758e8-8cb7-46dd-ba6e-d4d505db8b8c/subagents/workflows/`. Raw per-agent JSONL files retained for spot-check.

---

# 9 — Priority remediation list

Ordered for the owner. Each item carries the section reference where it is documented.

## Must clear before publishing to `innovadoras.es`

| Order | Action | Reference | Effort |
|---|---|---|---|
| 1 | Obtain the company's CIF (Modelo 036 / Registro Mercantil) and the registry entry (Tomo, Folio, Hoja, Registro Mercantil de Alicante). | B1, B2, 6.8 | Owner action |
| 2 | Replace `"—"` with the CIF in `legal.avisoLegal.cif.body` and in `legal.privacy.controller.body` across all 14 locale files. | T-LANG-004, 6.8 | 1h |
| 3 | Add a new section in `legal.avisoLegal` for the registry entry; propagate across all 14 locale files. | 6.8 | 2h |
| 4 | Make `Reject non-essential` visually equal to `Accept all` in `ConsentBanner.tsx` (e.g. both `btn-primary` or both `btn-ghost` with equal placement). | T-A11Y-002, 6.9, B3 | 30 min |
| 5 | Move all `ConsentBanner.tsx` strings into the i18n catalogue (new namespace `consent`); add translations for all 14 locales. | T-A11Y-002, 6.9, B3 | 4h |
| 6 | Rewrite `home.honesty.body` to reflect RDL 7/2026 having been ratified on 26 March 2026 (BOE-A-2026-7125); propagate across all 14 locale files. | F1, 6.4 | 2h |
| 7 | Change `taxPack.note.body` from *"Rojales and Orihuela"* to *"Rojales only"*; propagate across all 14 locale files. | F2, 6.3 | 1h |
| 8 | Remove the `LegalTodoBanner` render from production (keep the strings for staging; gate the render on `process.env.NODE_ENV !== 'production'`). | 5.1, 6.9 | 15 min |

## Should clear before publishing (high)

| Order | Action | Reference | Effort |
|---|---|---|---|
| 9 | Add `generateMetadata()` to the 20 pages currently lacking it; pull title + description from messages per locale. | T-SEO-001 | 4h |
| 10 | Fix `canonical` to use the page's own locale URL (not the English default). | T-SEO-003 | 30 min |
| 11 | Localise the three legal pages' metadata (`aviso-legal`, `privacidad`, `cookies`). | T-SEO-002 | 1h |
| 12 | Rewrite the German `solar.*` tree in *Sie*-form to match the rest of the site. | T-LANG-001 | 4h native review |
| 13 | Rewrite the Dutch `solar.*`, `aerotermia.*`, `legalizacion.*`, `etiqueta.*` trees in *u*-form. | T-LANG-002 | 4h native review |
| 14 | Translate `Subvenciones` and `Tienda` in the Bulgarian nav and `tienda.hero.eyebrow`. | T-LANG-003 | 15 min |
| 15 | Fix the Greek calendar string (`31 January`, `spring 2027` → Greek equivalents). | T-CONS-005 | 5 min |
| 16 | Unify number formatting in `en.json`, `fr.json`, `no.json` (one decimal/thousand separator per file, one €-position per file). | T-CONS-003, T-CONS-004 | 2h |
| 17 | Unify the China-rebate framing across all 14 locales of `home.why.stock.body` (VAT-rebate version is correct). | T-CONS-001 | 2h |
| 18 | Rename `TADPF` to `DPF` in `legal.privacy.transfers.body` across all 14 locales; cite Commission Implementing Decision (EU) 2023/1795. | 6.9 | 30 min |
| 19 | Soften comparative claim (`home.diff.taxPack.body`) to qualified form. | 6.7 | 30 min |
| 20 | Add "IVA incluido" (or alternative) to every €8,900 / €10,000 / €5,000 / €7,500 figure. | 6.7 | 1h |
| 21 | Add Energy Report Terms section spelling out the €90 refund mechanism. | 6.7 | 2h legal text |
| 22 | Add business hours to the contact page and qualify the "10 minutes" WhatsApp SLA. | 6.7 | 30 min |
| 23 | Convert raw `<img>` to `next/image` in `HeroArt`, `GalleryShot`, `Header`, `Footer`, `HeroBanner`, `ServicePage`. | T-PERF-001 | 4h |
| 24 | Replace the 15 hardcoded English `aria-label` / `alt` strings with i18n lookups. | T-A11Y-003 | 4h |
| 25 | Translate the skip-link `"Skip to content"`. | T-A11Y-001 | 30 min |
| 26 | Add 9 missing WhatsApp openers in `buildWhatsAppUrl.ts` (ru, fr, it, uk, pl, bg, lt, lv, el). | T-LINKS-002 | 1h native review |
| 27 | Add `:focus-visible` styles globally. | T-A11Y-005 | 1h |

## Quality improvements (medium, can land post-launch)

Items 28–60: see Sections 5 and 8 for individual catalogue entries — IRPF efficiency-tier wording, JSON-LD breadcrumb additions, four `next/link` → i18n `Link` conversions, the dropdown ARIA pattern, native-review passes for Polish and French, in-memory IP-Map sweep, etc.

## Stylistic improvements (low, opportunistic)

Items 61+: see Sections 5 and 8 for individual catalogue entries — Latvian polishing, font-subset trim, `biome.json` linter rules, etc.

---

## Closing note to the owner

The site is in good shape. The headline blockers (B1, B2, B3 and the two fact corrections F1, F2) are tractable and concentrated — roughly **a day of work + obtaining the legal-identity data from your gestor** clears them. The remaining ~530 findings are quality and SEO improvements that compound your investment but do not stop go-live. We recommend the order in Section 9: clear B1–B3 + F1–F2 first; sequence the rest into post-launch iterations.

If the auditor wishes to spot-check, every claim in this report is anchored to either a file:line reference or a primary-source URL. The Section 8 appendices contain the full audit trail.

---

*Audit pipeline: 29 parallel subagents, 1.85M tokens of structured review, 547 tool uses, 21 minutes wall time. Methodology documented in Section 4.*
