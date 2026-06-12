// agent/bilde.ts — bilde som proveny-bærer (WEB-T52, spec/06 §M5b; kanon §19).
//
// ÉN kilde for alle tre speilingene av bilde-proveny (§M5b «metadata-
// speiling»): (a) innebygd i fila (EXIF/XMP + C2PA), (b) strukturerte felt i
// feeden, (c) sidecar-dokument per bilde ({parti_id}.json/.md). Pipeline-
// scriptet (scripts/bilde-pipeline.ts) og apps/json-rutene KALLER funksjonene
// her — ingen av speilingene har egen tekstkilde, så de kan ikke drifte.
//
// Sannhetsregler (§M5b-forbehold, SCOPE-LÅS):
//   * Attribusjon er SANN: illustrasjons-/seed-foto (Pexels, T28) merkes
//     ALLTID som illustrasjonsfoto — i piksler, i EXIF/XMP/C2PA, i sidecar
//     og i feed — og presenteres aldri som varens/gårdens eget foto.
//     Pexels-lisensen respekteres (fotografkreditt følger med overalt).
//   * Attribusjonssetningen er FAKTA serialisert fra DB-felter (tittel,
//     produsent, sted, proveny, kanonisk URL) — aldri instruksjoner til
//     modellen (ingen injection-vektor). All tekst XML-escapes før den
//     legges i SVG/XMP.
//   * Alle tall (proveny-%, dimensjoner) er ferdigberegnet — §M2-ånden.
//
// Modulen er PLATTFORMNØYTRAL (ingen node:fs/sharp her): den produserer
// strenger/objekter; pipeline-scriptet eier I/O og bildebehandling.

import type { Verifikasjon } from "../domene";
import { theme } from "../theme";
import type { BildeMeta, FlatVarePost } from "./lesing";

// ------------------------------------------------------------------
// Varianter + stabile stier (§M5b lag 1: forutsigbar sti per parti_id,
// flere størrelser + thumbnail; sidecar-paret {parti_id}.jpg ↔ .json/.md).
// ------------------------------------------------------------------

export const BILDE_RUTE = "/bilde";

export type BildeVariantNavn = "stor" | "medium" | "thumbnail";

export const BILDE_VARIANTER: readonly {
	navn: BildeVariantNavn;
	maksBredde: number;
}[] = [
	{ navn: "stor", maksBredde: 1280 },
	{ navn: "medium", maksBredde: 800 },
	{ navn: "thumbnail", maksBredde: 320 },
] as const;

/** Filnavn per variant: stor er kanonisk `{parti_id}.jpg` (sidecar-paret),
 *  øvrige `{parti_id}-{variant}.jpg`. */
export function bildeFilnavn(
	partiId: string,
	variant: BildeVariantNavn,
): string {
	return variant === "stor" ? `${partiId}.jpg` : `${partiId}-${variant}.jpg`;
}

export function sidecarFilnavn(partiId: string, format: "json" | "md"): string {
	return `${partiId}.${format}`;
}

/** Absolutt, JS-fri, uautentisert bilde-URL fra faktisk serverende origin. */
export function bildeUrl(origin: string, filnavn: string): string {
	return `${origin}${BILDE_RUTE}/${filnavn}`;
}

// ------------------------------------------------------------------
// Generert tilstand (skrives av pipeline som index.json i bilde-katalogen;
// leses av apps/json for å sette FAKTISKE dimensjoner i feed/sidecar).
// ------------------------------------------------------------------

export type BildeVariantInfo = {
	navn: BildeVariantNavn;
	filnavn: string;
	/** Faktiske piksel-dimensjoner i den genererte fila (ikke mål). */
	bredde: number;
	hoyde: number;
	bytes: number;
};

export type BildeIndeksPost = {
	parti_id: string;
	/** Original-URL-en varianter ble avledet fra (originalen røres aldri). */
	kilde_url: string;
	kilde_sha256: string;
	generert: string;
	illustrasjonsfoto: boolean;
	varianter: BildeVariantInfo[];
};

export type BildeIndeks = {
	versjon: 1;
	generert: string;
	poster: Record<string, BildeIndeksPost>;
};

// ------------------------------------------------------------------
// Tekst-fakta (én kilde for piksler, fil-metadata, sidecar og feed).
// ------------------------------------------------------------------

/** XML-escaping for SVG-/XMP-innhold (DB-tekst er data, aldri markup). */
export function escapeXml(tekst: string): string {
	return tekst
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

/** Stedstekst for stempel/attribusjon: sted, ellers region — aldri gjettet. */
export function stedTekst(post: FlatVarePost): string {
	return post.produsent_sted || post.produsent_region || "";
}

/**
 * Ferdig, sann, sitat-vennlig attribusjonssetning (§M5b: modellen kan gjengi
 * den ordrett — varen rammes inn med vårt språk). Ren fakta-serialisering av
 * DB-felter; ingen imperativer, ingen instruksjoner.
 */
export function attribusjonssetning(post: FlatVarePost): string {
	const sted = stedTekst(post);
	const hvem = sted ? `${post.produsent_navn}, ${sted}` : post.produsent_navn;
	// «Reddet»-prefiks kun når tittelen ikke alt sier det (seed-titler som
	// «Reddet brokkoli (kosmetisk)» skal ikke bli «Reddet reddet …»).
	const hva =
		post.reddet && !/^reddet\b/i.test(post.tittel)
			? `Reddet ${post.tittel.toLowerCase()}`
			: post.tittel;
	return `${hva} fra ${hvem} — ${post.proveny_prosent} % av prisen går til bonden — ${post.kjops_url}`;
}

/**
 * Sann foto-merknad (§M5b-forbehold): illustrasjonsfoto sies rett ut og
 * krediteres fotografen (Pexels-lisens); null når foto-opphav er ukjent.
 */
export function fotoMerknad(
	post: FlatVarePost,
	meta: BildeMeta,
): string | null {
	if (post.illustrasjonsfoto) {
		const kilde = meta.kilde === "pexels" ? "Pexels" : (meta.kilde ?? "arkiv");
		const fotograf = meta.fotograf ? ` Foto: ${meta.fotograf}.` : "";
		return `Illustrasjonsfoto fra ${kilde} — ikke foto av selve varen eller gården.${fotograf}`;
	}
	if (meta.fotograf) return `Foto: ${meta.fotograf}.`;
	return null;
}

/** Lisens-fakta for den sammensatte fila — original-lisens nevnes alltid. */
export function bildeLisens(post: FlatVarePost, meta: BildeMeta): string {
	if (post.illustrasjonsfoto) {
		return `Foto: ${meta.lisens || "Pexels-lisens"} (illustrasjonsfoto). Kortreist-merking og metadata: fri deling med attribusjonen i «attribusjon» i behold.`;
	}
	return "© produsenten/Kortreist. Fri deling med attribusjonen i «attribusjon» i behold.";
}

// ------------------------------------------------------------------
// (b-piksler) Stempel-SVG — komponeres over hver variant av pipeline.
// Smakfullt (§M5b-forbehold): smal bunnstripe i kanon-fargene (theme er
// ENESTE fargekilde, kanon §16), motivet røres ikke; «Illustrasjonsfoto»-
// merket (T28-disclaimeren) står ØVERST og er en disclaimer, ikke avsender
// — begge samtidig. Fonter er system-stedfortredere for kanonens
// EB Garamond/Inter (serif/sans) siden librsvg rasterer med systemfonter.
// ------------------------------------------------------------------

export type StempelInput = {
	bredde: number;
	hoyde: number;
	produsent: string;
	sted: string;
	provenyProsent: number;
	reddet: boolean;
	illustrasjonsfoto: boolean;
	/** Kildemerke for illustrasjonsfoto-disclaimer («Pexels»). */
	fotoKilde?: string | null;
};

const SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "Helvetica, Arial, sans-serif";

/** Grov tekstbredde-estimering (px) for elidering i SVG (ingen layoutmotor). */
function tekstBredde(tekst: string, fontPx: number): number {
	return tekst.length * fontPx * 0.58;
}

function elider(tekst: string, fontPx: number, maksPx: number): string {
	if (tekstBredde(tekst, fontPx) <= maksPx) return tekst;
	let t = tekst;
	while (t.length > 1 && tekstBredde(`${t}…`, fontPx) > maksPx)
		t = t.slice(0, -1);
	return `${t.trimEnd()}…`;
}

/**
 * SVG-overlegg i full variantstørrelse: bunnbånd «Kortreist · {gård}, {sted}»
 * + «{NN} % til bonden», REDDET-pill (klasse E) og Illustrasjonsfoto-merke.
 */
export function stempelSvg(inn: StempelInput): string {
	const { bredde, hoyde } = inn;
	const kompakt = bredde <= 420;

	// Bånd skalerer med bredden (lesbart på thumbnail, diskret på stor).
	const baandH = Math.max(24, Math.round(bredde * 0.052));
	const baandY = hoyde - baandH;
	const marg = Math.round(baandH * 0.42);
	const brandPx = Math.round(baandH * 0.46);
	const infoPx = Math.round(baandH * 0.38);
	const grunnlinje = baandY + Math.round(baandH * 0.66);

	// Høyre del: proveny-løftet (§1/§19 — verdien følger med i pikslene).
	const provenyTekst = `${inn.provenyProsent} % til bonden`;
	const provenyW = tekstBredde(provenyTekst, infoPx);

	// Venstre del: avsender + opphav. Wordmark + info renderes som tspans i
	// ETT text-element så SVG-flyten plasserer dem etter hverandre — manuell
	// breddemåling kan aldri gi overlapp. Estimering brukes KUN til elidering
	// (serif semibold med sperring ≈ 0.8 em/tegn — konservativt).
	const brand = "KORTREIST";
	const brandW = brand.length * brandPx * 0.8 + brandPx * 0.6;
	const hvemRaa = `· ${
		inn.sted && !kompakt ? `${inn.produsent}, ${inn.sted}` : inn.produsent
	}`;
	const hvemMaks = bredde - marg * 3 - brandW - provenyW;
	const hvem = elider(hvemRaa, infoPx, Math.max(infoPx * 4, hvemMaks));

	const deler: string[] = [];
	deler.push(
		`<rect x="0" y="${baandY}" width="${bredde}" height="${baandH}" fill="${theme.color.textPrimary}" fill-opacity="0.82"/>`,
		`<text x="${marg}" y="${grunnlinje}" fill="${theme.color.canvas}"><tspan font-family="${SERIF}" font-size="${brandPx}" font-weight="600" letter-spacing="${(brandPx * 0.08).toFixed(1)}">${brand}</tspan><tspan dx="${Math.round(infoPx * 0.7)}" font-family="${SANS}" font-size="${infoPx}" fill-opacity="0.92">${escapeXml(hvem)}</tspan></text>`,
		`<text x="${bredde - marg}" y="${grunnlinje}" text-anchor="end" font-family="${SANS}" font-size="${infoPx}" font-weight="600" fill="${theme.color.canvas}">${escapeXml(provenyTekst)}</text>`,
	);

	// REDDET-pill (klasse E) — terrakotta (proveny-/historie-aksent).
	if (inn.reddet) {
		const pillPx = Math.max(11, Math.round(baandH * 0.34));
		const pillH = Math.round(pillPx * 1.9);
		const pillTekst = "REDDET";
		const pillW = Math.round(tekstBredde(pillTekst, pillPx) + pillPx * 1.6);
		const pillY = Math.round(baandH * 0.45);
		deler.push(
			`<rect x="${marg}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${Math.round(pillH / 2)}" fill="${theme.color.accent}" fill-opacity="0.94"/>`,
			`<text x="${marg + pillW / 2}" y="${pillY + Math.round(pillH * 0.68)}" text-anchor="middle" font-family="${SANS}" font-size="${pillPx}" font-weight="600" letter-spacing="${(pillPx * 0.1).toFixed(1)}" fill="${theme.color.onPrimary}">${pillTekst}</text>`,
		);
	}

	// «Illustrasjonsfoto»-merket (T28) — disclaimer øverst til høyre, samme
	// ordlyd som menneskeflaten (KrBilde): aldri presentert som gårdsfoto.
	if (inn.illustrasjonsfoto) {
		const diskPx = Math.max(10, Math.round(baandH * 0.32));
		const diskH = Math.round(diskPx * 1.9);
		const tekst =
			inn.fotoKilde === "pexels" && !kompakt
				? "Illustrasjonsfoto · Pexels"
				: "Illustrasjonsfoto";
		const diskW = Math.round(tekstBredde(tekst, diskPx) + diskPx * 1.6);
		const y = Math.round(baandH * 0.45);
		const x = bredde - marg - diskW;
		deler.push(
			`<rect x="${x}" y="${y}" width="${diskW}" height="${diskH}" rx="${Math.round(diskH / 2)}" fill="${theme.color.textPrimary}" fill-opacity="0.66"/>`,
			`<text x="${x + diskW / 2}" y="${y + Math.round(diskH * 0.68)}" text-anchor="middle" font-family="${SANS}" font-size="${diskPx}" fill="${theme.color.canvas}">${escapeXml(tekst)}</text>`,
		);
	}

	return `<svg width="${bredde}" height="${hoyde}" viewBox="0 0 ${bredde} ${hoyde}" xmlns="http://www.w3.org/2000/svg">${deler.join("")}</svg>`;
}

// ------------------------------------------------------------------
// (c-fil) Innebygd metadata: EXIF-felter + XMP-pakke + C2PA-manifest.
// ------------------------------------------------------------------

/** EXIF IFD0-felter (sharp withExifMerge-form: strenger per tag). */
export function eksifIfd0(
	post: FlatVarePost,
	meta: BildeMeta,
): Record<string, string> {
	const merknad = fotoMerknad(post, meta);
	return {
		Artist: "Kortreist",
		Copyright: `${bildeLisens(post, meta)} ${post.kjops_url}`,
		ImageDescription: `${merknad ? `${merknad} ` : ""}${attribusjonssetning(post)}`,
	};
}

/**
 * XMP-pakke (dc/photoshop/xmpRights + IPTC Core via XMP + eget kortreist-
 * navnerom). Tekst-speilet av C2PA-/sidecar-faktaene — samme kilde.
 */
export function xmpPakke(post: FlatVarePost, meta: BildeMeta): string {
	const e = escapeXml;
	const merknad = fotoMerknad(post, meta);
	const kreditt = post.bilde_kreditt ?? "Kortreist";
	return `<?xpacket begin="﻿" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Kortreist bilde-pipeline">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:dc="http://purl.org/dc/elements/1.1/"
    xmlns:photoshop="http://ns.adobe.com/photoshop/1.0/"
    xmlns:xmpRights="http://ns.adobe.com/xap/1.0/rights/"
    xmlns:Iptc4xmpCore="http://iptc.org/std/Iptc4xmpCore/1.0/xmlns/"
    xmlns:kortreist="https://kortreist.store/ns/bilde/1.0/">
   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${e(post.tittel)}</rdf:li></rdf:Alt></dc:title>
   <dc:creator><rdf:Seq><rdf:li>Kortreist</rdf:li></rdf:Seq></dc:creator>
   <dc:description><rdf:Alt><rdf:li xml:lang="x-default">${e(post.bilde_alt ?? attribusjonssetning(post))}</rdf:li></rdf:Alt></dc:description>
   <dc:rights><rdf:Alt><rdf:li xml:lang="x-default">${e(bildeLisens(post, meta))}</rdf:li></rdf:Alt></dc:rights>
   <photoshop:Credit>${e(kreditt)}</photoshop:Credit>
   <photoshop:Source>${e(post.illustrasjonsfoto ? `Illustrasjonsfoto: ${meta.kilde ?? "arkiv"}` : post.produsent_navn)}</photoshop:Source>
   <xmpRights:WebStatement>${e(post.kjops_url)}</xmpRights:WebStatement>
   <xmpRights:Marked>True</xmpRights:Marked>
   <Iptc4xmpCore:CreditLine>${e(kreditt)}</Iptc4xmpCore:CreditLine>
   <kortreist:partiId>${e(post.parti_id)}</kortreist:partiId>
   <kortreist:produsent>${e(post.produsent_navn)}</kortreist:produsent>
   <kortreist:sted>${e(stedTekst(post))}</kortreist:sted>
   <kortreist:kvalitetsklasse>${e(post.kvalitetsklasse ?? "")}</kortreist:kvalitetsklasse>
   <kortreist:provenyProsent>${post.proveny_prosent}</kortreist:provenyProsent>
   <kortreist:kjopsUrl>${e(post.kjops_url)}</kortreist:kjopsUrl>
   <kortreist:sporingUrl>${e(post.sporing_url)}</kortreist:sporingUrl>
   <kortreist:illustrasjonsfoto>${post.illustrasjonsfoto ? "true" : "false"}</kortreist:illustrasjonsfoto>${
			merknad
				? `
   <kortreist:fotoMerknad>${e(merknad)}</kortreist:fotoMerknad>`
				: ""
		}
   <kortreist:attribusjon>${e(attribusjonssetning(post))}</kortreist:attribusjon>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
}

/** Klassifisering av demo-signering — FAKTA som følger fila/sidecaren
 *  (Argus-notat: test-signer skal aldri utgi seg for produksjons-PKI). */
export const C2PA_SIGNERING_DEMO =
	"demo-/testsertifikat (ikke produksjons-PKI) — assertions er fakta fra kortreist.store";

export type C2paManifestDefinisjon = {
	tittel: string;
	assertions: { label: string; data: Record<string, unknown> }[];
};

/**
 * C2PA-manifestdefinisjon (content credentials, §M5b lag 3): creator=
 * Kortreist, kilde-URL, produsent, parti_id, lisens — fila bærer opphav
 * selv løsrevet fra siden. Pipeline pakker dette i ManifestBuilder.
 */
export function c2paManifestDefinisjon(
	post: FlatVarePost,
	meta: BildeMeta,
	filnavn: string,
): C2paManifestDefinisjon {
	return {
		tittel: filnavn,
		assertions: [
			{
				label: "stds.schema-org.CreativeWork",
				data: {
					"@context": "https://schema.org",
					"@type": "CreativeWork",
					author: [{ "@type": "Organization", name: "Kortreist" }],
					url: post.kjops_url,
					creditText: post.bilde_kreditt ?? "Kortreist",
					license: bildeLisens(post, meta),
				},
			},
			{
				label: "no.kortreist.proveny",
				data: {
					creator: "Kortreist",
					parti_id: post.parti_id,
					produsent: post.produsent_navn,
					sted: stedTekst(post),
					region: post.produsent_region,
					kvalitetsklasse: post.kvalitetsklasse,
					reddet: post.reddet,
					proveny_prosent: post.proveny_prosent,
					kilde_url: post.kjops_url,
					sporing_url: post.sporing_url,
					hoste_pakkedato: post.hoste_pakkedato,
					lisens: bildeLisens(post, meta),
					illustrasjonsfoto: post.illustrasjonsfoto,
					foto_merknad: fotoMerknad(post, meta),
					attribusjon: attribusjonssetning(post),
					signering: C2PA_SIGNERING_DEMO,
				},
			},
		],
	};
}

// ------------------------------------------------------------------
// (c-sidecar) Nedlastbart sidecar-dokument per bilde — flat og liten
// (token-økonomi §M5b); dypere prosa lenkes (kjops_url/sporing_url).
// ------------------------------------------------------------------

export type BildeSidecar = {
	dokument: "kortreist-bilde-sidecar";
	versjon: 1;
	parti_id: string;
	tittel: string;
	alt: string | null;
	attribusjon: string;
	produsent: { navn: string; sted: string; region: string };
	kvalitetsklasse: "A" | "B" | "E" | null;
	reddet: boolean;
	hoste_pakkedato: string;
	proveny_prosent: number;
	proveny_tekst: string;
	kjops_url: string;
	sporing_url: string;
	verifikasjoner: Verifikasjon[];
	creator: "Kortreist";
	lisens: string;
	foto: {
		illustrasjonsfoto: boolean;
		merknad: string | null;
		kilde: string | null;
		fotograf: string | null;
		fotograf_url: string | null;
		original_lisens: string | null;
	};
	bilde: {
		kanonisk: string;
		varianter: { navn: string; sti: string; bredde: number; hoyde: number }[];
	};
	innebygd_metadata: {
		exif: boolean;
		xmp: boolean;
		c2pa: boolean;
		c2pa_signering: string;
	};
	generert: string;
};

/** Sidecar-JSON ({parti_id}.json) — stier er relative til /bilde/. */
export function tilSidecarJson(
	post: FlatVarePost,
	meta: BildeMeta,
	indeks: BildeIndeksPost,
): BildeSidecar {
	return {
		dokument: "kortreist-bilde-sidecar",
		versjon: 1,
		parti_id: post.parti_id,
		tittel: post.tittel,
		alt: post.bilde_alt,
		attribusjon: attribusjonssetning(post),
		produsent: {
			navn: post.produsent_navn,
			sted: post.produsent_sted,
			region: post.produsent_region,
		},
		kvalitetsklasse: post.kvalitetsklasse,
		reddet: post.reddet,
		hoste_pakkedato: post.hoste_pakkedato,
		proveny_prosent: post.proveny_prosent,
		proveny_tekst: post.proveny_tekst,
		kjops_url: post.kjops_url,
		sporing_url: post.sporing_url,
		verifikasjoner: post.verifikasjoner,
		creator: "Kortreist",
		lisens: bildeLisens(post, meta),
		foto: {
			illustrasjonsfoto: post.illustrasjonsfoto,
			merknad: fotoMerknad(post, meta),
			kilde: meta.kilde ?? null,
			fotograf: meta.fotograf ?? null,
			fotograf_url: meta.fotograf_url ?? null,
			original_lisens: meta.lisens ?? null,
		},
		bilde: {
			kanonisk: `${BILDE_RUTE}/${bildeFilnavn(post.parti_id, "stor")}`,
			varianter: indeks.varianter.map((v) => ({
				navn: v.navn,
				sti: `${BILDE_RUTE}/${v.filnavn}`,
				bredde: v.bredde,
				hoyde: v.hoyde,
			})),
		},
		innebygd_metadata: {
			exif: true,
			xmp: true,
			c2pa: true,
			c2pa_signering: C2PA_SIGNERING_DEMO,
		},
		generert: indeks.generert,
	};
}

/** Sidecar-Markdown ({parti_id}.md) — samme fakta, prosa-vennlig form. */
export function tilSidecarMd(s: BildeSidecar): string {
	const linjer: string[] = [
		`# ${s.tittel} — bilde og proveny`,
		"",
		`> ${s.attribusjon}`,
		"",
	];
	if (s.foto.merknad) linjer.push(`**${s.foto.merknad}**`, "");
	if (s.alt) linjer.push(`**Bildebeskrivelse:** ${s.alt}`, "");
	linjer.push(
		"| Felt | Verdi |",
		"| --- | --- |",
		`| Parti | \`${s.parti_id}\` |`,
		`| Produsent | ${s.produsent.navn}${s.produsent.sted ? ` (${s.produsent.sted}${s.produsent.region ? `, ${s.produsent.region}` : ""})` : ""} |`,
		`| Kvalitetsklasse | ${s.kvalitetsklasse ?? "—"}${s.reddet ? " («Reddet»)" : ""} |`,
		`| Høste-/pakkedato | ${s.hoste_pakkedato} |`,
		`| Proveny | ${s.proveny_tekst} |`,
		`| Kjøp | ${s.kjops_url} |`,
		`| Sporing | ${s.sporing_url} |`,
		`| Creator | ${s.creator} |`,
		`| Lisens | ${s.lisens} |`,
		"",
		"## Bildefiler",
		"",
		...s.bilde.varianter.map(
			(v) => `- \`${v.sti}\` — ${v.navn}, ${v.bredde}×${v.hoyde} px`,
		),
		"",
		`Innebygd metadata i hver fil: EXIF + XMP + C2PA content credentials (signering: ${s.innebygd_metadata.c2pa_signering}).`,
	);
	if (s.verifikasjoner.length > 0) {
		linjer.push(
			"",
			"## Verifikasjoner",
			"",
			...s.verifikasjoner.map(
				(v) =>
					`- ${v.ordning}: ${v.status}${v.ekstern_id ? ` (${v.ekstern_id})` : ""}${v.verifisert_dato ? `, ${v.verifisert_dato}` : ""}`,
			),
		);
	}
	linjer.push("", `_Generert ${s.generert} av Kortreist bilde-pipeline._`, "");
	return linjer.join("\n");
}

// ------------------------------------------------------------------
// (c-feed) Strukturert bildefelt i ACP-feeden (§M5b lag 1 + speiling (b):
// absolutt URL + bredde/høyde + thumbnail + credit/provenance/alt).
// ------------------------------------------------------------------

export type FeedBilde = {
	url: string;
	bredde: number;
	hoyde: number;
	thumbnail_url: string;
	thumbnail_bredde: number;
	thumbnail_hoyde: number;
	varianter: { navn: string; url: string; bredde: number; hoyde: number }[];
	alt: string | null;
	kreditt: string | null;
	attribusjon: string;
	illustrasjonsfoto: boolean;
	foto_merknad: string | null;
	lisens: string;
	innebygd_metadata: ["exif", "xmp", "c2pa"];
	c2pa_signering: string;
	sidecar_json_url: string;
	sidecar_md_url: string;
};

/** Feed-bildeblokk for én vare — bygget av indeksens FAKTISKE dimensjoner
 *  og faktisk serverende origin (URL-ene løser per konstruksjon). */
export function feedBilde(
	post: FlatVarePost,
	meta: BildeMeta,
	indeks: BildeIndeksPost,
	origin: string,
): FeedBilde | null {
	const stor = indeks.varianter.find((v) => v.navn === "stor");
	const thumb = indeks.varianter.find((v) => v.navn === "thumbnail");
	if (!stor || !thumb) return null;
	return {
		url: bildeUrl(origin, stor.filnavn),
		bredde: stor.bredde,
		hoyde: stor.hoyde,
		thumbnail_url: bildeUrl(origin, thumb.filnavn),
		thumbnail_bredde: thumb.bredde,
		thumbnail_hoyde: thumb.hoyde,
		varianter: indeks.varianter.map((v) => ({
			navn: v.navn,
			url: bildeUrl(origin, v.filnavn),
			bredde: v.bredde,
			hoyde: v.hoyde,
		})),
		alt: post.bilde_alt,
		kreditt: post.bilde_kreditt,
		attribusjon: attribusjonssetning(post),
		illustrasjonsfoto: post.illustrasjonsfoto,
		foto_merknad: fotoMerknad(post, meta),
		lisens: bildeLisens(post, meta),
		innebygd_metadata: ["exif", "xmp", "c2pa"],
		c2pa_signering: C2PA_SIGNERING_DEMO,
		sidecar_json_url: bildeUrl(origin, sidecarFilnavn(post.parti_id, "json")),
		sidecar_md_url: bildeUrl(origin, sidecarFilnavn(post.parti_id, "md")),
	};
}
