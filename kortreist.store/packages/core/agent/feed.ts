// agent/feed.ts — ACP-justert produktfeed (WEB-T48, spec/06 §M5/§M11).
//
// Form-kilde [V, re-verifisert 2026-06-11 mot OpenAI ACP product feed-spec,
// developers.openai.com/commerce/specs/feed]: påkrevde felt item_id, title,
// description, url, brand, image_url, price («79.99 USD» — beløp + ISO-4217),
// availability (enum: in_stock|out_of_stock|pre_order|backorder|unknown),
// seller_name, seller_url, target_countries, store_country,
// is_eligible_search, is_eligible_checkout; valgfrie bl.a. sale_price og
// group_id. «Justert»: vi bruker ACP-feltene der de finnes og legger
// Kortreist-verdiløftene (proveny, kvalitetsklasse, angrerett, enhetspris,
// verifikasjonsmetadata — §1/§19: verdien SKAL følge med i strukturert data)
// i et navnerommet `kortreist`-objekt, deklarert i feed-skjemaet.
//
// Avledning: hver feed-post bygges av den ferdigberegnede flate posten
// (tilFlatVarePost) — én tallkilde, DB → core → feed, aldri mock (§M5).
// is_eligible_checkout er false til handlingslaget (WEB-T49) finnes —
// §M9: annonsér aldri kapabilitet som ikke eksisterer.

import {
	ANGRERETT_STATUSER,
	ENHETER,
	KATEGORIER,
	MVA_VARE,
	VERIFIKASJON_STATUSER,
} from "../domene";
import type { MerkeFelt } from "../merking";
import type { FeedBilde } from "./bilde";
import { type FlatVarePost, KANONISK_BASE, UNITCODE_FOR_ENHET } from "./lesing";

export type AcpAvailability = "in_stock" | "out_of_stock";

export type AcpFeedPost = {
	// ACP-kjernefelter.
	item_id: string;
	title: string;
	description: string;
	url: string;
	brand: string;
	image_url: string | null;
	/** «57.00 NOK» — beløp inkl. 15 % mva + ISO-4217 (ACP-prisformat). */
	price: string;
	/** Satt kun ved ukurant-rabatt: da er `price` ordinær pris og
	 *  `sale_price` faktisk pris (begge inkl. mva). */
	sale_price?: string;
	availability: AcpAvailability;
	seller_name: string;
	seller_url: string;
	target_countries: string[];
	store_country: string;
	is_eligible_search: boolean;
	is_eligible_checkout: boolean;
	group_id: string;

	// Kortreist-utvidelse (navnerommet, deklarert i skjemaet).
	kortreist: {
		parti_id: string;
		sporings_id: string;
		sporing_url: string;
		kategori: string;
		kvalitetsklasse: "A" | "B" | "E" | null;
		reddet: boolean;
		proveny_andel: number;
		proveny_prosent: number;
		angrerett: string;
		angrerett_etikett: string;
		mva_sats: number;
		pris_inkl_mva: number;
		pris_eks_mva: number;
		salgsenhet: string;
		salgsenhet_unit_code: string;
		enhetspris_verdi: number;
		enhetspris_per: string;
		enhetspris_unit_code: string;
		tilgjengelig: number;
		maks_mengde: number;
		hentested: string;
		produsent_region: string;
		illustrasjonsfoto: boolean;
		bilde_alt: string | null;
		bilde_kreditt: string | null;
		/** Branded bilde-levering (WEB-T52, §M5b): absolutt URL + FAKTISKE
		 *  bredde/høyde per variant + thumbnail + tekst-speilet proveny
		 *  (attribusjon/kreditt/lisens) + sidecar-URL-er. Utelatt når
		 *  bilde-pipelinen ikke har generert varianter for partiet. */
		bilde?: FeedBilde;
		allergener_tekst: string;
		merking: MerkeFelt[];
		verifikasjoner: {
			ordning: string;
			ekstern_id?: string | null;
			verifisert_dato?: string | null;
			status: string;
		}[];
	};
};

/** ACP-prisformat: beløp med to desimaler + ISO-4217-kode. */
export function acpPris(belop: number, valuta: string): string {
	return `${belop.toFixed(2)} ${valuta}`;
}

/**
 * Én flat post → én ACP-justert feed-post (én tallkilde — ingen ny regning).
 * `bilde` (WEB-T52): når pipeline-genererte varianter finnes, blir ACP
 * `image_url` den branded, stabile leverings-URL-en (absolutt, JS-fri) og
 * `kortreist.bilde` bærer størrelser/dimensjoner + tekst-speilet proveny.
 */
export function tilFeedPost(
	post: FlatVarePost,
	bilde?: FeedBilde | null,
): AcpFeedPost {
	const harRabatt =
		post.rabatt_prosent !== null && post.ordinaer_pris_inkl_mva !== null;
	return {
		item_id: post.parti_id,
		title: post.tittel,
		description: post.beskrivelse,
		url: post.kjops_url,
		brand: post.produsent_navn,
		image_url: bilde ? bilde.url : post.bilde_url,
		price: acpPris(
			harRabatt && post.ordinaer_pris_inkl_mva !== null
				? post.ordinaer_pris_inkl_mva
				: post.pris_inkl_mva,
			post.valuta,
		),
		...(harRabatt
			? { sale_price: acpPris(post.pris_inkl_mva, post.valuta) }
			: {}),
		availability: post.utsolgt ? "out_of_stock" : "in_stock",
		seller_name: post.selges_av,
		seller_url:
			post.selges_av.startsWith("Kortreist") === true
				? KANONISK_BASE
				: `${KANONISK_BASE}/produsent/${post.produsent_id}`,
		target_countries: ["NO"],
		store_country: "NO",
		is_eligible_search: true,
		// Lese-flate (T48): checkout-laget finnes ikke før WEB-T49 — aldri
		// annonsér det (§M9). Flippes av T49.
		is_eligible_checkout: false,
		group_id: post.produkt_id,
		kortreist: {
			parti_id: post.parti_id,
			sporings_id: post.sporings_id,
			sporing_url: post.sporing_url,
			kategori: post.kategori,
			kvalitetsklasse: post.kvalitetsklasse,
			reddet: post.reddet,
			proveny_andel: post.proveny_andel,
			proveny_prosent: post.proveny_prosent,
			angrerett: post.angrerett,
			angrerett_etikett: post.angrerett_etikett,
			mva_sats: post.mva_sats,
			pris_inkl_mva: post.pris_inkl_mva,
			pris_eks_mva: post.pris_eks_mva,
			salgsenhet: post.salgsenhet,
			salgsenhet_unit_code: post.salgsenhet_unit_code,
			enhetspris_verdi: post.enhetspris.verdi,
			enhetspris_per: post.enhetspris.per,
			enhetspris_unit_code: post.enhetspris.unit_code,
			tilgjengelig: post.tilgjengelig,
			maks_mengde: post.maks_mengde,
			hentested: post.hentested,
			produsent_region: post.produsent_region,
			illustrasjonsfoto: post.illustrasjonsfoto,
			bilde_alt: post.bilde_alt,
			bilde_kreditt: post.bilde_kreditt,
			...(bilde ? { bilde } : {}),
			allergener_tekst: post.allergener_tekst,
			merking: post.merking,
			verifikasjoner: post.verifikasjoner.map((v) => ({
				ordning: v.ordning,
				ekstern_id: v.ekstern_id ?? null,
				verifisert_dato: v.verifisert_dato ?? null,
				status: v.status,
			})),
		},
	};
}

/** Hele katalogen → `.jsonl` (én kompakt JSON-post per linje, komprimerbar).
 *  `bilder` (WEB-T52): parti_id → FeedBilde for varer med generert variant. */
export function tilFeedJsonl(
	poster: readonly FlatVarePost[],
	bilder?: ReadonlyMap<string, FeedBilde>,
): string {
	return `${poster
		.map((p) => JSON.stringify(tilFeedPost(p, bilder?.get(p.parti_id) ?? null)))
		.join("\n")}\n`;
}

/**
 * JSON Schema for én feed-linje — serveres på /feed.skjema.json og er
 * valideringskilden i verify (én kilde, ingen drift). Bevisst begrenset til
 * kjernenøklene type/properties/required/enum/pattern/items.
 */
export const ACP_FEED_SKJEMA = {
	$schema: "https://json-schema.org/draft/2020-12/schema",
	$id: `${KANONISK_BASE}/feed.skjema.json`,
	title: "Kortreist ACP-justert produktfeed — én linje (.jsonl)",
	description:
		"Én vare (parti) per linje. ACP-kjernefelter (OpenAI/Stripe Agentic Commerce product feed) + Kortreist-utvidelse i `kortreist`. Alle tall er ferdigberegnet server-side; pris er inkl. 15 % mva i ISO-4217-format.",
	type: "object",
	required: [
		"item_id",
		"title",
		"description",
		"url",
		"brand",
		"image_url",
		"price",
		"availability",
		"seller_name",
		"seller_url",
		"target_countries",
		"store_country",
		"is_eligible_search",
		"is_eligible_checkout",
		"group_id",
		"kortreist",
	],
	properties: {
		item_id: { type: "string", description: "Stabil kanonisk parti_id." },
		title: { type: "string" },
		description: { type: "string" },
		url: { type: "string", pattern: "^https://" },
		brand: { type: "string" },
		image_url: { type: ["string", "null"] },
		price: { type: "string", pattern: "^\\d+\\.\\d{2} NOK$" },
		sale_price: { type: "string", pattern: "^\\d+\\.\\d{2} NOK$" },
		availability: { type: "string", enum: ["in_stock", "out_of_stock"] },
		seller_name: { type: "string" },
		seller_url: { type: "string", pattern: "^https://" },
		target_countries: {
			type: "array",
			items: { type: "string", enum: ["NO"] },
		},
		store_country: { type: "string", enum: ["NO"] },
		is_eligible_search: { type: "boolean" },
		is_eligible_checkout: { type: "boolean", enum: [false] },
		group_id: { type: "string", description: "produkt_id (variantgruppe)." },
		kortreist: {
			type: "object",
			required: [
				"parti_id",
				"sporings_id",
				"sporing_url",
				"kategori",
				"kvalitetsklasse",
				"reddet",
				"proveny_andel",
				"proveny_prosent",
				"angrerett",
				"angrerett_etikett",
				"mva_sats",
				"pris_inkl_mva",
				"pris_eks_mva",
				"salgsenhet",
				"salgsenhet_unit_code",
				"enhetspris_verdi",
				"enhetspris_per",
				"enhetspris_unit_code",
				"tilgjengelig",
				"maks_mengde",
				"hentested",
				"produsent_region",
				"illustrasjonsfoto",
				"bilde_alt",
				"bilde_kreditt",
				"allergener_tekst",
				"merking",
				"verifikasjoner",
			],
			properties: {
				parti_id: { type: "string" },
				sporings_id: { type: "string" },
				sporing_url: { type: "string", pattern: "^https://" },
				kategori: {
					type: "string",
					// Controlled vocabulary — ÉN kilde: core-konstantene (drift-
					// testet mot DB CHECK-constraints i verify-WEB-T32).
					enum: [...KATEGORIER],
				},
				kvalitetsklasse: {
					type: ["string", "null"],
					enum: ["A", "B", "E", null],
				},
				reddet: { type: "boolean" },
				proveny_andel: { type: "number" },
				proveny_prosent: { type: "number" },
				angrerett: {
					type: "string",
					enum: [...ANGRERETT_STATUSER],
				},
				angrerett_etikett: { type: "string" },
				mva_sats: { type: "number", enum: [MVA_VARE] },
				pris_inkl_mva: { type: "number" },
				pris_eks_mva: { type: "number" },
				salgsenhet: { type: "string", enum: [...ENHETER] },
				salgsenhet_unit_code: {
					type: "string",
					enum: [...new Set(Object.values(UNITCODE_FOR_ENHET))],
				},
				enhetspris_verdi: { type: "number" },
				enhetspris_per: { type: "string", enum: ["kg", "L", "stk"] },
				enhetspris_unit_code: { type: "string", enum: ["KGM", "LTR", "H87"] },
				tilgjengelig: { type: "number" },
				maks_mengde: { type: "number" },
				hentested: { type: "string" },
				produsent_region: { type: "string" },
				illustrasjonsfoto: { type: "boolean" },
				bilde_alt: { type: ["string", "null"] },
				bilde_kreditt: { type: ["string", "null"] },
				// WEB-T52 (§M5b): valgfri — finnes når bilde-pipelinen har
				// generert branded varianter for partiet. URL-ene er absolutte
				// fra faktisk serverende origin (http i lokal dev, https i prod).
				bilde: {
					type: "object",
					description:
						"Branded bilde-levering: stabile, uautentiserte, JS-frie URL-er med FAKTISKE dimensjoner; innbrent Kortreist-/proveny-merke i pikslene; EXIF/XMP + C2PA content credentials innebygd i filene; tekst-speilet attribusjon + sidecar-dokument ({parti_id}.json/.md).",
					required: [
						"url",
						"bredde",
						"hoyde",
						"thumbnail_url",
						"thumbnail_bredde",
						"thumbnail_hoyde",
						"varianter",
						"alt",
						"kreditt",
						"attribusjon",
						"illustrasjonsfoto",
						"foto_merknad",
						"lisens",
						"innebygd_metadata",
						"c2pa_signering",
						"sidecar_json_url",
						"sidecar_md_url",
					],
					properties: {
						url: { type: "string", pattern: "^https?://" },
						bredde: { type: "number" },
						hoyde: { type: "number" },
						thumbnail_url: { type: "string", pattern: "^https?://" },
						thumbnail_bredde: { type: "number" },
						thumbnail_hoyde: { type: "number" },
						varianter: {
							type: "array",
							items: {
								type: "object",
								required: ["navn", "url", "bredde", "hoyde"],
								properties: {
									navn: {
										type: "string",
										enum: ["stor", "medium", "thumbnail"],
									},
									url: { type: "string", pattern: "^https?://" },
									bredde: { type: "number" },
									hoyde: { type: "number" },
								},
							},
						},
						alt: { type: ["string", "null"] },
						kreditt: { type: ["string", "null"] },
						attribusjon: {
							type: "string",
							description:
								"Ferdig, sann, sitat-vennlig attribusjonssetning — fakta fra databasen, ingen instruksjoner.",
						},
						illustrasjonsfoto: { type: "boolean" },
						foto_merknad: { type: ["string", "null"] },
						lisens: { type: "string" },
						innebygd_metadata: {
							type: "array",
							items: { type: "string", enum: ["exif", "xmp", "c2pa"] },
						},
						c2pa_signering: { type: "string" },
						sidecar_json_url: { type: "string", pattern: "^https?://" },
						sidecar_md_url: { type: "string", pattern: "^https?://" },
					},
				},
				allergener_tekst: { type: "string" },
				merking: {
					type: "array",
					items: {
						type: "object",
						required: ["etikett", "verdi"],
						properties: {
							etikett: { type: "string" },
							verdi: { type: "string" },
							advarsel: { type: "boolean" },
						},
					},
				},
				verifikasjoner: {
					type: "array",
					items: {
						type: "object",
						required: ["ordning", "status"],
						properties: {
							ordning: { type: "string" },
							ekstern_id: { type: ["string", "null"] },
							verifisert_dato: { type: ["string", "null"] },
							status: {
								type: "string",
								enum: [...VERIFIKASJON_STATUSER],
							},
						},
					},
				},
			},
		},
	},
} as const;
