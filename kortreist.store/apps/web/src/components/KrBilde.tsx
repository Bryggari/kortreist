// KrBilde — on-brand bildeflate. Bruker ekte foto hvis bilde_url er satt,
// ellers en deterministisk, kategori-tonet SVG-plassholder (ingen brutte bilder).
// Ekte produsentfoto fra Supabase Storage plugges inn via bilde_url senere.

import Image from "next/image";
import type { Kategori } from "@/lib/domene";

// 13 kanoniske kategorier (DB CHECK 0009, via @kortreist/core Kategori-regelen).
// Fargene kommer fra token-laget: theme.illustrasjon.kategori → CSS-variabler
// (--ill-kategori-*) generert av packages/core/web/tokens-css.ts.
const TONE: Record<Kategori, { fra: string; til: string; glyph: string }> = {
	egg: {
		fra: "var(--ill-kategori-egg-fra)",
		til: "var(--ill-kategori-egg-til)",
		glyph: "egg",
	},
	honning: {
		fra: "var(--ill-kategori-honning-fra)",
		til: "var(--ill-kategori-honning-til)",
		glyph: "honning",
	},
	fisk_sjomat: {
		fra: "var(--ill-kategori-fisk-sjomat-fra)",
		til: "var(--ill-kategori-fisk-sjomat-til)",
		glyph: "fisk",
	},
	gronnsaker: {
		fra: "var(--ill-kategori-gronnsaker-fra)",
		til: "var(--ill-kategori-gronnsaker-til)",
		glyph: "blad",
	},
	frukt_baer: {
		fra: "var(--ill-kategori-frukt-baer-fra)",
		til: "var(--ill-kategori-frukt-baer-til)",
		glyph: "baer",
	},
	meieri_ost: {
		fra: "var(--ill-kategori-meieri-ost-fra)",
		til: "var(--ill-kategori-meieri-ost-til)",
		glyph: "draape",
	},
	kjott: {
		fra: "var(--ill-kategori-kjott-fra)",
		til: "var(--ill-kategori-kjott-til)",
		glyph: "kjott",
	},
	bakst_korn: {
		fra: "var(--ill-kategori-bakst-korn-fra)",
		til: "var(--ill-kategori-bakst-korn-til)",
		glyph: "korn",
	},
	syltetoy_konserves: {
		fra: "var(--ill-kategori-syltetoy-konserves-fra)",
		til: "var(--ill-kategori-syltetoy-konserves-til)",
		glyph: "baer",
	},
	drikke: {
		fra: "var(--ill-kategori-drikke-fra)",
		til: "var(--ill-kategori-drikke-til)",
		glyph: "draape",
	},
	palegg_spekevarer: {
		fra: "var(--ill-kategori-palegg-spekevarer-fra)",
		til: "var(--ill-kategori-palegg-spekevarer-til)",
		glyph: "kjott",
	},
	urter_krydder: {
		fra: "var(--ill-kategori-urter-krydder-fra)",
		til: "var(--ill-kategori-urter-krydder-til)",
		glyph: "blad",
	},
	reddet_mat: {
		fra: "var(--ill-kategori-reddet-mat-fra)",
		til: "var(--ill-kategori-reddet-mat-til)",
		glyph: "blad",
	},
};

function Glyph({ navn, color }: { navn: string; color: string }) {
	const fill = color;
	switch (navn) {
		case "blad":
			return (
				<path
					d="M50 12 C72 24 80 52 50 88 C20 52 28 24 50 12 Z M50 24 L50 80"
					stroke={fill}
					strokeWidth="2.5"
					fill="none"
				/>
			);
		case "fisk":
			return (
				<path
					d="M18 50 C34 32 60 32 74 50 C60 68 34 68 18 50 Z M74 50 L88 38 L88 62 Z M30 48 a2 2 0 1 0 0.1 0"
					stroke={fill}
					strokeWidth="2.5"
					fill="none"
				/>
			);
		case "egg":
			return (
				<ellipse
					cx="50"
					cy="54"
					rx="22"
					ry="30"
					stroke={fill}
					strokeWidth="2.5"
					fill="none"
				/>
			);
		case "honning":
			return (
				<path
					d="M50 16 L78 32 L78 64 L50 80 L22 64 L22 32 Z"
					stroke={fill}
					strokeWidth="2.5"
					fill="none"
				/>
			);
		case "baer":
			return (
				<g stroke={fill} strokeWidth="2.5" fill="none">
					<circle cx="42" cy="58" r="14" />
					<circle cx="60" cy="52" r="12" />
					<path d="M58 40 L64 26" />
				</g>
			);
		case "draape":
			return (
				<path
					d="M50 18 C66 44 70 56 50 84 C30 56 34 44 50 18 Z"
					stroke={fill}
					strokeWidth="2.5"
					fill="none"
				/>
			);
		case "kjott":
			return (
				<g stroke={fill} strokeWidth="2.5" fill="none">
					<path d="M30 40 C30 24 70 24 70 44 C70 70 30 70 30 50 Z" />
					<circle cx="44" cy="48" r="5" />
				</g>
			);
		default:
			return (
				<circle
					cx="50"
					cy="50"
					r="26"
					stroke={fill}
					strokeWidth="2.5"
					fill="none"
				/>
			);
	}
}

export function KrBilde({
	bildeUrl,
	kategori,
	navn,
	className = "",
	priority = false,
	rounded = "",
	sizes = "(max-width: 768px) 100vw, 33vw",
}: {
	bildeUrl?: string;
	kategori: Kategori;
	navn: string;
	className?: string;
	priority?: boolean;
	rounded?: string;
	sizes?: string;
}) {
	if (bildeUrl) {
		// Seed-foto (Pexels) er illustrasjon, ikke ekte produktbilde — merkes
		// tydelig (WEB-T28, funcspec §4.2b). Deteksjonen er host-uavhengig og
		// presis: delt Storage-bucket «seed» (config.toml [storage.buckets.seed])
		// eller statisk fallback under /bilder/seed/. Synlig inline-attribusjon
		// (kilde Pexels) i selve merket; full fotografliste er publisert på
		// /bilder/seed/ATTRIBUSJON.md (og i bucketen: …/public/seed/ATTRIBUSJON.md).
		// Merket er bevisst IKKE et anker: KrBilde rendres bl.a. inni <Link> i
		// varekort, og <a> i <a> er ugyldig HTML.
		const erIllustrasjon =
			bildeUrl.includes("/storage/v1/object/public/seed/") ||
			bildeUrl.startsWith("/bilder/seed/");
		return (
			<div className={`relative overflow-hidden ${rounded} ${className}`}>
				<Image
					src={bildeUrl}
					alt={erIllustrasjon ? `${navn} (illustrasjonsfoto)` : navn}
					fill
					sizes={sizes}
					priority={priority}
					className="object-cover"
				/>
				{erIllustrasjon && (
					<span
						title="Illustrasjonsfoto fra Pexels — ikke foto av selve produktet. Full fotograf-attribusjon: /bilder/seed/ATTRIBUSJON.md"
						className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-xs font-medium leading-none text-white"
					>
						Illustrasjonsfoto · Pexels
					</span>
				)}
			</div>
		);
	}

	const t = TONE[kategori];
	const id = `g-${kategori}`;
	return (
		<div
			className={`relative overflow-hidden ${rounded} ${className}`}
			role="img"
			aria-label={`${navn} (illustrasjon)`}
		>
			<svg
				viewBox="0 0 400 300"
				preserveAspectRatio="xMidYMid slice"
				className="absolute inset-0 h-full w-full"
			>
				<defs>
					<linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
						<stop offset="0" stopColor={t.fra} />
						<stop offset="1" stopColor={t.til} />
					</linearGradient>
				</defs>
				<rect width="400" height="300" fill={`url(#${id})`} />
				<g transform="translate(150 100) scale(1)" opacity="0.55">
					<Glyph navn={t.glyph} color="var(--color-on-primary)" />
				</g>
				<text
					x="24"
					y="270"
					fontFamily="var(--font-garamond), serif"
					fontSize="26"
					fill="var(--color-on-primary)"
					opacity="0.95"
				>
					{navn}
				</text>
			</svg>
		</div>
	);
}
