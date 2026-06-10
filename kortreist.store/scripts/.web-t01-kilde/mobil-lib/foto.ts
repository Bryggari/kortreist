// lib/foto.ts — software-first bonde-foto.
// V1: bruk expo-image-picker. Rammeguide via simpel overlay i UI (steg 1).
// V2 (M4): kamera-overlay + auto hvitbalanse + bakgrunnsfjerning.

import * as ImagePicker from "expo-image-picker";

export type FotoResultat = {
	uri: string;
	bredde: number;
	hoyde: number;
	tatt_tidspunkt: string; // ISO
	kilde: "kamera" | "galleri";
};

export async function taBildeMedRammeguide(): Promise<FotoResultat | null> {
	const tillatelse = await ImagePicker.requestCameraPermissionsAsync();
	if (!tillatelse.granted) return null;
	const res = await ImagePicker.launchCameraAsync({
		mediaTypes: ImagePicker.MediaTypeOptions.Images,
		quality: 0.85,
		aspect: [4, 3],
		allowsEditing: false,
	});
	if (res.canceled || !res.assets?.[0]) return null;
	const a = res.assets[0];
	return {
		uri: a.uri,
		bredde: a.width,
		hoyde: a.height,
		tatt_tidspunkt: new Date().toISOString(),
		kilde: "kamera",
	};
}

export async function velgFraGalleri(): Promise<FotoResultat | null> {
	const tillatelse = await ImagePicker.requestMediaLibraryPermissionsAsync();
	if (!tillatelse.granted) return null;
	const res = await ImagePicker.launchImageLibraryAsync({
		mediaTypes: ImagePicker.MediaTypeOptions.Images,
		quality: 0.85,
		allowsEditing: false,
	});
	if (res.canceled || !res.assets?.[0]) return null;
	const a = res.assets[0];
	return {
		uri: a.uri,
		bredde: a.width,
		hoyde: a.height,
		tatt_tidspunkt: new Date().toISOString(),
		kilde: "galleri",
	};
}
