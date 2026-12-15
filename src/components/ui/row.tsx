import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, radius, space } from '../theme';
import { Button } from './button';
import { Icon, type IconName } from './icon';
import { T } from './text';

type RowProps = {
  title: string;
  detail?: string;
  detailColor?: string;
  value?: string;
  valueColor?: string;
  left?: ReactNode;
  right?: ReactNode;
  chevron?: boolean;
  label?: string;
  onPress?: () => void;
};

export function Row({ title, detail, detailColor = colors.muted, value, valueColor, left, right, chevron, label, onPress }: RowProps) {
  const content = (
    <>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        <T numberOfLines={1}>{title}</T>
        {detail ? (
          <T variant="small" color={detailColor} numberOfLines={1}>
            {detail}
          </T>
        ) : null}
      </View>
      {value !== undefined && (
        <T variant="strong" color={valueColor}>
          {value}
        </T>
      )}
      {right}
      {chevron && <Icon name="chevron-right" color={colors.muted} />}
    </>
  );
  if (!onPress) return <View style={styles.row}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? [title, detail, value].filter(Boolean).join(', ')}
      onPress={onPress}
      android_ripple={{ color: '#ffffff14' }}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}>
      {content}
    </Pressable>
  );
}

type ProgressProps = {
  label: string;
  /** 0 to 1; anything above is drawn full and marked as over. */
  value: number;
  color?: string;
  /** Where today falls, 0 to 1. */
  marker?: number;
};

export function Progress({ label, value, color = colors.gold, marker }: ProgressProps) {
  const percent = Math.round(Math.max(0, value) * 100);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.min(100, percent), text: `${percent}%` }}
      style={styles.track}>
      <View style={[styles.fill, { width: `${Math.min(100, percent)}%`, backgroundColor: value > 1 ? colors.danger : color }]} />
      {marker !== undefined && <View style={[styles.marker, { left: `${Math.min(100, Math.max(0, marker * 100))}%` }]} />}
    </View>
  );
}

export function Empty({ icon, title, message, action, onPress }: { icon: IconName; title: string; message: string; action?: string; onPress?: () => void }) {
  return (
    <View style={styles.empty}>
      <Icon name={icon} size={36} color={colors.gold} />
      <View style={{ gap: space.xs }}>
        <T variant="heading">{title}</T>
        <T color={colors.muted}>{message}</T>
      </View>
      {action && onPress && <Button label={action} onPress={onPress} />}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  track: { height: 8, borderRadius: 4, backgroundColor: colors.raised, justifyContent: 'center' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 4 },
  marker: { position: 'absolute', width: 2, height: 16, marginLeft: -1, borderRadius: 1, backgroundColor: colors.text },
  empty: { gap: space.lg, paddingVertical: space.xl, paddingHorizontal: space.lg, borderRadius: radius.panel, backgroundColor: colors.surface, alignItems: 'stretch' },
});
