// /portal-layout — WEB-T14/T15: innloggings-gate for hele bondeportalen.
// Uinnlogget → redirect /login (kastes i vakten, gjelder alle /portal/*).
//
// Produsent-gaten ligger i hver page, IKKE her (T15-justering av vakt-bruken):
// /portal/onboarding er flyten der en innlogget bruker BLIR produsent og må
// slippe innloggede ikke-produsenter inn, og layouts er path-blinde i App
// Router — de kan ikke unnta én rute. /portal og /portal/parti/ny rendrer
// «Ingen tilgang» selv via samme cachede vakt (T14-mønsteret «vakten gjentas
// i hver portal-page»; layouts re-rendres heller ikke ved klientnavigasjon,
// Next-dok «Layouts and auth checks»). Siste ord har page + RLS i databasen.

import type { Metadata } from "next";
import type { ReactNode } from "react";
import { hentPortalIdentitet } from "./vakt";

export const metadata: Metadata = {
	// Innlogget flate — aldri i søkeindeks (gjelder alle /portal/*-ruter).
	robots: { index: false },
};

export default async function PortalLayout({
	children,
}: {
	children: ReactNode;
}) {
	await hentPortalIdentitet();
	return <>{children}</>;
}
