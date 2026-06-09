// lib/pexels.ts — Henter illustrasjonsfoto fra Pexels API basert på søkterm.
// In-memory cache per session for å unngå unødige API-kall. Returnerer null på
// manglende key, manglende treff eller nettverksfeil — kaller må håndtere null.

const KEY = process.env.EXPO_PUBLIC_PEXELS_API_KEY;
const cache = new Map<string, string>();

export async function hentBilde(sokTerm: string): Promise<string | null> {
	if (cache.has(sokTerm)) return cache.get(sokTerm)!;
	if (!KEY) return null;
	try {
		const res = await fetch(
			`https://api.pexels.com/v1/search?query=${encodeURIComponent(sokTerm)}&per_page=1&orientation=landscape`,
			{ headers: { Authorization: KEY } },
		);
		if (!res.ok) return null;
		const data = await res.json();
		const url = data.photos?.[0]?.src?.large ?? null;
		if (url) cache.set(sokTerm, url);
		return url;
	} catch {
		return null;
	}
}
