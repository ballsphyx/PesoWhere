import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, MAX_WIDTH, space } from '../theme';
import { IconButton } from './button';
import { Icon } from './icon';
import { T } from './text';

type Props = {
  title?: string;
  /** Shows a back arrow and leaves room for the system navigation bar. */
  back?: boolean;
  action?: ReactNode;
  /** Stays at the bottom, above the keyboard. */
  footer?: ReactNode;
  /** Set to false when the content scrolls by itself. */
  scroll?: boolean;
  children: ReactNode;
};

export function Screen({ title, back, action, footer, scroll = true, children }: Props) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const bottom = back && !footer ? insets.bottom + space.xl : space.xl;
  return (
    <KeyboardAvoidingView behavior="padding" style={styles.root}>
      <View style={[styles.column, { paddingTop: insets.top }]}>
        {(title || back || action) && (
          <View style={styles.header}>
            {back && <IconButton icon="arrow-left" label="Back" onPress={() => router.back()} />}
            <T variant={back ? 'heading' : 'title'} accessibilityRole="header" numberOfLines={1} style={{ flex: 1, paddingLeft: back ? 4 : 0 }}>
              {title}
            </T>
            {action}
          </View>
        )}
        {scroll ? (
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: bottom }]}>
            {children}
          </ScrollView>
        ) : (
          <View style={{ flex: 1 }}>{children}</View>
        )}
        {footer && <View style={[styles.footer, { paddingBottom: insets.bottom + space.md }]}>{footer}</View>}
      </View>
    </KeyboardAvoidingView>
  );
}

export function Section({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      {title && (
        <View style={styles.sectionHeader}>
          <T variant="heading" accessibilityRole="header">
            {title}
          </T>
          {action}
        </View>
      )}
      {children}
    </View>
  );
}

export function ErrorText({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <View accessibilityLiveRegion="polite" style={styles.error}>
      <Icon name="alert-circle-outline" size={18} color={colors.danger} />
      <T variant="small" color={colors.danger} style={{ flex: 1 }}>
        {children}
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ink },
  column: { flex: 1, width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center' },
  header: { minHeight: 60, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.lg, gap: space.xs },
  content: { paddingHorizontal: space.lg, paddingTop: space.sm, gap: space.xl, flexGrow: 1 },
  footer: { paddingHorizontal: space.lg, paddingTop: space.md, gap: space.md, borderTopWidth: 1, borderTopColor: colors.surface },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 32 },
  error: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
});
