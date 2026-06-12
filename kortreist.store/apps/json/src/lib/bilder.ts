// bilder.ts — lesing av bilde-pipelinens genererte artefakter (WEB-T52,
// spec/06 §M5b). Pipeline-scriptet (scripts/bilde-pipeline.ts) genererer
// branded varianter + sidecars + index.json ved seed/opplasting; denne
// modulen LESER kun cache-katalogen — det genereres aldri noe per
// forespørsel (§M5b-forbehold). Domeneform/tekst kommer fra
// @kortreist/core/agent/bilde (én kilde); her er bare filsystem-transport.

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import type { BildeIndeks, FeedBilde } from "@kortreist/core/agent/bilde";
import { feedBilde } from "@kortreist/core/agent/bilde";
import type { BildeMeta, FlatVarePost } from "@kortreist/core/agent/lesing";

/** Cache-katalogen pipeline skriver til (env-overstyrbar; default
 *  `.bilder/` i appens cwd — apps/json under `next start`). */
export function bildeKatalog(): string {
	return process.env.KORTREIST_BILDE_DIR || path.join(process.cwd(), ".bilder");
}

const INDEKS_FIL = "index.json";

let indeksCache: { mtimeMs: number; indeks: BildeIndeks } | null = null;

/** Generert indeks (parti_id → varianter med faktiske dimensjoner) —
 *  mtime-cachet; null når pipeline ikke har kjørt (feeden utelater da
 *  bilde-blokken — aldri gjettede dimensjoner). */
export async function hentBildeIndeks(): Promise<BildeIndeks | null> {
	const sti = path.join(bildeKatalog(), INDEKS_FIL);
	let mtimeMs: number;
	try {
		mtimeMs = (await stat(sti)).mtimeMs;
	} catch {
		return null;
	}
	if (indeksCache && indeksCache.mtimeMs === mtimeMs) return indeksCache.indeks;
	try {
		const indeks = JSON.parse(await readFile(sti, "utf8")) as BildeIndeks;
		if (indeks?.versjon !== 1 || typeof indeks.poster !== "object") return null;
		indeksCache = { mtimeMs, indeks };
		return indeks;
	} catch {
		return null;
	}
}

/** parti_id → FeedBilde for alle varer med generert bilde (til feeden). */
export async function hentFeedBilder(
	varer: readonly FlatVarePost[],
	bildeMetaPerProdukt: ReadonlyMap<string, BildeMeta>,
	origin: string,
): Promise<Map<string, FeedBilde>> {
	const ut = new Map<string, FeedBilde>();
	const indeks = await hentBildeIndeks();
	if (!indeks) return ut;
	for (const post of varer) {
		const ipost = indeks.poster[post.parti_id];
		if (!ipost) continue;
		const meta = bildeMetaPerProdukt.get(post.produkt_id) ?? {};
		const bilde = feedBilde(post, meta, ipost, origin);
		if (bilde) ut.set(post.parti_id, bilde);
	}
	return ut;
}

export type BildeFil = {
	innhold: Buffer;
	contentType: string;
	sistEndret: Date;
};

const CONTENT_TYPE: Record<string, string> = {
	jpg: "image/jpeg",
	json: "application/json; charset=utf-8",
	md: "text/markdown; charset=utf-8",
};

/** Strengt filnavn-mønster: uuid + valgfri variant + kjent endelse —
 *  (sidecar kun uten variant-suffiks). Alt annet avvises (ingen traversal). */
const FILNAVN =
	/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(-(?:medium|thumbnail))?\.(jpg|json|md)$/;

export function gyldigBildeFilnavn(fil: string): boolean {
	const m = FILNAVN.exec(fil);
	if (!m) return false;
	// Variant-suffiks finnes kun for .jpg.
	return m[3] === "jpg" || m[2] === undefined;
}

/** Les én generert fil fra cache-katalogen (null = ikke generert). */
export async function lesBildeFil(fil: string): Promise<BildeFil | null> {
	if (!gyldigBildeFilnavn(fil)) return null;
	const sti = path.join(bildeKatalog(), fil);
	try {
		const [innhold, info] = await Promise.all([readFile(sti), stat(sti)]);
		const endelse = fil.slice(fil.lastIndexOf(".") + 1);
		return {
			innhold,
			contentType: CONTENT_TYPE[endelse],
			sistEndret: info.mtime,
		};
	} catch {
		return null;
	}
}
