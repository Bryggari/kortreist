// TekstFelt — TextInput med etikett + valgfri feilmelding. Fokus-border via theme.color.primary.

import { useState } from "react";
import {
	StyleSheet,
	Text,
	TextInput,
	type TextInputProps,
	View,
} from "react-native";
import { theme } from "../../theme";

type Props = TextInputProps & {
	etikett: string;
	feilmelding?: string;
};

export function TekstFelt({
	etikett,
	feilmelding,
	style,
	onFocus,
	onBlur,
	...rest
}: Props) {
	const [fokusert, setFokusert] = useState(false);

	return (
		<View style={styles.holder}>
			<Text style={[styles.etikett, { color: theme.color.textSecondary }]}>
				{etikett}
			</Text>
			<TextInput
				{...rest}
				placeholderTextColor={theme.color.textTertiary}
				style={[
					styles.input,
					{
						borderColor: fokusert
							? theme.color.primary
							: feilmelding
								? theme.color.error
								: theme.color.border,
						color: theme.color.textPrimary,
						backgroundColor: theme.color.surface,
					},
					style,
				]}
				onFocus={(e) => {
					setFokusert(true);
					onFocus?.(e);
				}}
				onBlur={(e) => {
					setFokusert(false);
					onBlur?.(e);
				}}
			/>
			{feilmelding ? (
				<Text style={[styles.feil, { color: theme.color.error }]}>
					{feilmelding}
				</Text>
			) : null}
		</View>
	);
}

const styles = StyleSheet.create({
	holder: {
		marginBottom: 12,
	},
	etikett: {
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
		marginBottom: 6,
	},
	input: {
		minHeight: theme.touchTargetMin,
		borderWidth: 1,
		borderRadius: theme.radius.md,
		paddingHorizontal: 12,
		paddingVertical: 12,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.body,
	},
	feil: {
		marginTop: 6,
		fontFamily: theme.font.sans,
		fontSize: theme.font.size.small,
	},
});
