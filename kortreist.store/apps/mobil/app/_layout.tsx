import { Stack } from "expo-router";
import { theme } from "../theme";

export default function RotLayout() {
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
