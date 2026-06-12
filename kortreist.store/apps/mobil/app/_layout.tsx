// Rot-layout + handoff-transport (MOB-T11, spec/07 §P5/§P10.1 [LÅST]).
// expo-router ruter deep/universal links selv: fil-treet ER path-navnerommet
// (kurv, checkout, vare/[parti_id], ordre/[id] — samme stier som web), og
// scheme/universal-link-domenet er deklarert i app.json. Layouten navigerer
// derfor ALDRI på URL-er (ingen dobbel-ruting) — den REGISTRERER kun
// handoff-målet (lib/linking), slik at en utlogget bruker føres tilbake til
// samme sti etter innlogging. Lenken bærer aldri tilstand (§P10.3): resolve
// er at appen autentiserer brukeren og leser samme kurv i basen.

import * as Linking from "expo-linking";
import { Stack } from "expo-router";
import { useEffect } from "react";
import { registrerHandoffUrl } from "../lib/linking";
import { theme } from "../theme";

export default function RotLayout() {
	const url = Linking.useURL();
	useEffect(() => {
		registrerHandoffUrl(url);
	}, [url]);

	return (
		<Stack
			screenOptions={{
				headerShown: false,
				animation: "none",
				contentStyle: { backgroundColor: theme.color.canvas },
			}}
		/>
	);
}
