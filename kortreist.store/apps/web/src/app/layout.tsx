import type { Metadata } from "next";
import { EB_Garamond, Inter } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { KurvProvider } from "@/kurv/KurvContext";
import { lesRegionValg } from "@/lib/region-cookie";

const inter = Inter({
	subsets: ["latin"],
	variable: "--font-inter",
	display: "swap",
});

const garamond = EB_Garamond({
	subsets: ["latin"],
	variable: "--font-garamond",
	display: "swap",
});

const SITE = "https://kortreist.store";

export const metadata: Metadata = {
	metadataBase: new URL(SITE),
	title: {
		default: "Kortreist — kortreist mat, rett fra bonden",
		template: "%s · Kortreist",
	},
	description:
		"Kortreist gjør overskuddsmat til ressurs: kjøp kortreist mat på tvers av lokale bønder, med synlig proveny og verifisert opphav. Matsvinn blir måltid.",
	keywords: [
		"kortreist mat",
		"lokalmat",
		"REKO",
		"matsvinn",
		"kortreist.store",
		"norsk gårdsmat",
		"kjøp direkte fra bonde",
	],
	openGraph: {
		type: "website",
		locale: "nb_NO",
		siteName: "Kortreist",
		url: SITE,
		title: "Kortreist — kortreist mat, rett fra bonden",
		description:
			"Kjøp kortreist mat på tvers av lokale bønder, med synlig proveny og verifisert opphav.",
	},
	twitter: {
		card: "summary_large_image",
		title: "Kortreist — kortreist mat, rett fra bonden",
		description:
			"Kjøp kortreist mat på tvers av lokale bønder, med synlig proveny og verifisert opphav.",
	},
	// WEB-T09: INGEN site-bred canonical her — metadata arves, så en canonical i
	// rot-layouten ville stemplet hver side uten egen `alternates` som duplikat
	// av forsiden. Offentlige sider setter sin egen canonical; forsiden har «/».
};

export default async function RootLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	// WEB-T26: stedsvalget leses SERVER-SIDE fra region-cookien og sendes til
	// header-badgen, så «Din region: …» står i SSR-HTML-en uten JS (funcspec
	// §3.0; ordre-krav c). Cookie-lesing i rot-layouten gjør rutene
	// request-rendret — villet: region-avgrenset oppdagelse er
	// per-bruker-tilstand på alle sider.
	const regionValg = lesRegionValg(await cookies());
	return (
		<html lang="nb" className={`${inter.variable} ${garamond.variable} h-full`}>
			<body className="flex min-h-full flex-col">
				{/* WEB-T47 (§M8 oppdagbarhet): peker til det maskin-først
				    agent-manifestet på ALLE sider. Rendres som element (React
				    hoister <link> til <head>) i stedet for Metadata-API-et:
				    sider med egen `alternates` (canonical) ville ellers
				    overstyrt og mistet lenken — metadata arves per toppnøkkel. */}
				<link
					rel="alternate"
					type="application/json"
					href={`${SITE}/.well-known/agent.json`}
					title="Kortreist agent-manifest"
				/>
				<a
					href="#hovedinnhold"
					className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-on-primary"
				>
					Hopp til hovedinnhold
				</a>
				<KurvProvider>
					<Header regionValg={regionValg} />
					<main id="hovedinnhold" className="flex-1">
						{children}
					</main>
					<Footer />
				</KurvProvider>
			</body>
		</html>
	);
}
