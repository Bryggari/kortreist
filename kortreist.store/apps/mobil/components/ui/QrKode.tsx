// QrKode — native rendring av den deterministiske sporings-QR-en (MOB-T13,
// design-kanon §5/funksjonsspec §4.6). Matrisen og payloaden kommer fra
// core (`qrMatriseFraSporingsId` → sporingsideUrl) — NØYAKTIG samme payload
// og feilkorreksjon som web qrSvg, så app- og web-QR løses til samme
// sporingsside. Komponenten er kun presentasjon: rader av sammenslåtte
// modul-løp som Views, farger fra theme-tokens (samme to farger som web).

import { type QrMatrise, qrMatriseFraSporingsId } from "@kortreist/core/qr";
import { useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { theme } from "../../theme";

/** Ett horisontalt løp av like moduler — færre Views enn én per modul. */
export type ModulLoep = { mork: boolean; lengde: number };

/** Slå sammen en matriserad til løp (ren funksjon, testes av verify). */
export function radTilLoep(rad: boolean[]): ModulLoep[] {
	const loep: ModulLoep[] = [];
	for (const mork of rad) {
		const siste = loep[loep.length - 1];
		if (siste && siste.mork === mork) {
			siste.lengde += 1;
		} else {
			loep.push({ mork, lengde: 1 });
		}
	}
	return loep;
}

type Props = {
	sporingsId: string;
	/** Ytre bredde/høyde i px (inkl. stillesonen på 1 modul — web margin:1). */
	storrelse?: number;
};

export function QrKode({ sporingsId, storrelse = 192 }: Props) {
	// Deterministisk fra core — ugyldig id gir null (ærlig: ingen QR å vise).
	const matrise: QrMatrise | null = useMemo(() => {
		try {
			return qrMatriseFraSporingsId(sporingsId);
		} catch {
			return null;
		}
	}, [sporingsId]);
	if (!matrise) return null;

	// Stillesone 1 modul rundt symbolet (samme margin som web qrSvg).
	const celle = storrelse / (matrise.storrelse + 2);
	return (
		<View
			accessibilityRole="image"
			accessibilityLabel={`QR-kode som åpner sporingssiden for ${sporingsId}`}
			testID="qr-kode"
			style={[
				styles.ramme,
				{ width: storrelse, height: storrelse, padding: celle },
			]}
		>
			{matrise.moduler.map((rad, radIndeks) => (
				<View
					// Matrisen er statisk og posisjonsbestemt — indeks er stabil nøkkel.
					// biome-ignore lint/suspicious/noArrayIndexKey: statisk matrise
					key={radIndeks}
					style={styles.rad}
				>
					{radTilLoep(rad).map((loep, loepIndeks) => (
						<View
							// biome-ignore lint/suspicious/noArrayIndexKey: statisk matrise
							key={loepIndeks}
							style={{
								width: celle * loep.lengde,
								height: celle,
								backgroundColor: loep.mork
									? theme.color.textPrimary
									: theme.color.surface,
							}}
						/>
					))}
				</View>
			))}
		</View>
	);
}

const styles = StyleSheet.create({
	ramme: {
		backgroundColor: theme.color.surface,
		alignSelf: "center",
	},
	rad: {
		flexDirection: "row",
	},
});
