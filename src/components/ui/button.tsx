import { Pressable, StyleSheet } from 'react-native';

import { colors, radius, space } from '../theme';
import { Icon, type IconName } from './icon';
import { T } from './text';

type Props = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'danger' | 'plain';
  icon?: IconName;
  disabled?: boolean;
  grow?: boolean;
};

const fills = { primary: colors.gold, secondary: colors.raised, danger: colors.dangerFill, plain: 'transparent' };
const inks = { primary: colors.onGold, secondary: colors.text, danger: colors.danger, plain: colors.gold };

export function Button({ label, onPress, kind = 'primary', icon, disabled, grow }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      android_ripple={{ color: '#ffffff22' }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: fills[kind], opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        grow && { flex: 1 },
      ]}>
      {icon && <Icon name={icon} size={20} color={inks[kind]} />}
      <T variant="strong" color={inks[kind]} style={{ textAlign: 'center', flexShrink: 1 }}>
        {label}
      </T>
    </Pressable>
  );
}

export function IconButton({ icon, label, onPress, disabled }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      android_ripple={{ color: '#ffffff22', borderless: true, radius: 24 }}
      style={({ pressed }) => [styles.iconButton, { opacity: disabled ? 0.3 : pressed ? 0.6 : 1 }]}>
      <Icon name={icon} size={24} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 52,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.control,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    overflow: 'hidden',
  },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
