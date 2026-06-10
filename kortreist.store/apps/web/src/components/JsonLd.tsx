// JsonLd — injiserer schema.org-data i dokumentet (SSR, §17). Maskin-lesbar uten JS.

export function JsonLd({ data }: { data: Record<string, unknown> }) {
	// Escape `<` → `<` slik at en `</script>`-sekvens i data aldri kan bryte
	// ut av script-taggen (eneste reelle injeksjonsvektor for JSON-LD).
	const trygg = JSON.stringify(data).replace(/</g, "\\u003c");
	return (
		<script
			type="application/ld+json"
			dangerouslySetInnerHTML={{ __html: trygg }}
		/>
	);
}
