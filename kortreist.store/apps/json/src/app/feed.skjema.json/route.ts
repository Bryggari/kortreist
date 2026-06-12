// GET /feed.skjema.json — JSON Schema for én linje i /feed.jsonl (WEB-T48).
// Skjemaet bor i @kortreist/core/agent/feed (én kilde) og er verify-ens
// valideringsgrunnlag — servert her så agenter (og verify) leser samme
// kontrakt som feeden genereres etter.

import { ACP_FEED_SKJEMA } from "@kortreist/core/agent/feed";
import { jsonSvar } from "@/lib/svar";

export const dynamic = "force-dynamic";

export async function GET() {
	return jsonSvar(ACP_FEED_SKJEMA);
}
