import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors, MAX_WIDTH, radius, space } from '../theme';
import { Button } from './button';
import { T } from './text';

type Props = {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Stays in view while long content scrolls. */
  footer?: ReactNode;
  children: ReactNode;
};

export function Sheet({ visible, title, onClose, footer, children }: Props) {
  const insets = useSafeAreaInsets();
  if (!visible) return null;
  return (
    <Modal transparent visible animationType="slide" onRequestClose={onClose} statusBarTranslucent navigationBarTranslucent>
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.lg }]}>
          <T variant="heading" accessibilityRole="header">
            {title}
          </T>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: space.lg }}>
            {children}
          </ScrollView>
          {footer}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

type ConfirmProps = {
  visible: boolean;
  title: string;
  message: string;
  action: string;
  cancel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

export function Confirm({ visible, title, message, action, cancel = 'Cancel', danger = true, onConfirm, onClose }: ConfirmProps) {
  return (
    <Sheet visible={visible} title={title} onClose={onClose}>
      <T color={colors.muted}>{message}</T>
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Button label={cancel} kind="secondary" grow onPress={onClose} />
        <Button
          label={action}
          kind={danger ? 'danger' : 'primary'}
          grow
          onPress={() => {
            onClose();
            onConfirm();
          }}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrim },
  sheet: {
    width: '100%',
    maxWidth: MAX_WIDTH,
    maxHeight: '85%',
    padding: space.lg,
    paddingTop: space.xl,
    gap: space.lg,
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.panel,
    borderTopRightRadius: radius.panel,
  },
});
