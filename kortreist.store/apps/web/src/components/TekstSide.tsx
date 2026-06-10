// TekstSide — felles ramme for innholds-/juridiske sider. Semantisk HTML for SEO/a11y.

import type { ReactNode } from "react";

export function TekstSide({
	tittel,
	ingress,
	oppdatert,
	children,
}: {
	tittel: string;
	ingress?: string;
	oppdatert?: string;
	children: ReactNode;
}) {
	return (
		<article className="kr-container max-w-3xl py-12">
			<h1 className="serif text-4xl text-ink">{tittel}</h1>
			{ingress && <p className="mt-4 text-lg text-ink-2">{ingress}</p>}
			{oppdatert && (
				<p className="mt-2 text-sm text-ink-3">Sist oppdatert {oppdatert}</p>
			)}
			<div className="mt-8 space-y-6 [&_a]:text-primary [&_a]:underline [&_h2]:serif [&_h2]:mt-8 [&_h2]:text-2xl [&_h2]:text-ink [&_h3]:mt-5 [&_h3]:font-semibold [&_h3]:text-ink [&_li]:text-ink-2 [&_p]:text-ink-2 [&_p]:leading-relaxed [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5">
				{children}
			</div>
		</article>
	);
}

export function Seksjon({
	tittel,
	children,
}: {
	tittel: string;
	children: ReactNode;
}) {
	return (
		<section>
			<h2>{tittel}</h2>
			<div className="mt-2 space-y-3">{children}</div>
		</section>
	);
}
