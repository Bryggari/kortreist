import type { Metadata } from "next";
import { EB_Garamond, Inter } from "next/font/google";
import "./globals.css";
import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { KurvProvider } from "@/kurv/KurvContext";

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
	alternates: { canonical: SITE },
};

export default function RootLayout({
	children,
}: Readonly<{ children: React.ReactNode }>) {
	return (
		<html lang="nb" className={`${inter.variable} ${garamond.variable} h-full`}>
			<body className="flex min-h-full flex-col">
				<a
					href="#hovedinnhold"
					className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-on-primary"
				>
					Hopp til hovedinnhold
				</a>
				<KurvProvider>
					<Header />
					<main id="hovedinnhold" className="flex-1">
						{children}
					</main>
					<Footer />
				</KurvProvider>
			</body>
		</html>
	);
}
