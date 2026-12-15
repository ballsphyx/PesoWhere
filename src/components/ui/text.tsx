import { Text, type TextProps } from 'react-native';

import { colors, font } from '../theme';

const variants = {
  hero: { fontSize: 46, lineHeight: 52, fontFamily: font.bold, letterSpacing: -1.2 },
  title: { fontSize: 26, lineHeight: 32, fontFamily: font.bold, letterSpacing: -0.4 },
  heading: { fontSize: 18, lineHeight: 24, fontFamily: font.semibold },
  strong: { fontSize: 16, lineHeight: 22, fontFamily: font.semibold },
  body: { fontSize: 16, lineHeight: 22, fontFamily: font.regular },
  small: { fontSize: 14, lineHeight: 19, fontFamily: font.regular },
} as const;

type Props = TextProps & { variant?: keyof typeof variants; color?: string };

export function T({ variant = 'body', color = colors.text, style, ...props }: Props) {
  return <Text {...props} style={[variants[variant], { color, fontVariant: ['tabular-nums'] }, style]} />;
}
