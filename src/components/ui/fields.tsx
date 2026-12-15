import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Switch, TextInput, View, type TextInputProps } from 'react-native';

import { colors, font, radius, space } from '../theme';
import { Badge, Icon, type IconName } from './icon';
import { Sheet } from './sheet';
import { T } from './text';

const Label = ({ children }: { children: string }) => (
  <T variant="small" color={colors.muted}>
    {children}
  </T>
);

type TextFieldProps = Omit<TextInputProps, 'style'> & { label: string; money?: boolean; hint?: string };

export function TextField({ label, money, hint, ...props }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <View style={[styles.control, focused && styles.focused]}>
        {money && <T color={colors.muted}>₱</T>}
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.muted}
          keyboardType={money ? 'decimal-pad' : 'default'}
          placeholder={money ? '0' : undefined}
          maxLength={money ? 16 : 60}
          selectionColor={colors.gold}
          {...props}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={styles.input}
        />
      </View>
      {hint && (
        <T variant="small" color={colors.muted}>
          {hint}
        </T>
      )}
    </View>
  );
}

/** The large amount at the top of payment forms. */
export function AmountField({ label = 'Amount', ...props }: Omit<TextInputProps, 'style'> & { label?: string }) {
  return (
    <View style={styles.amount}>
      <T variant="title" color={colors.muted}>
        ₱
      </T>
      <TextInput
        accessibilityLabel={label}
        placeholder="0"
        placeholderTextColor={colors.line}
        keyboardType="decimal-pad"
        maxLength={16}
        selectionColor={colors.gold}
        {...props}
        style={styles.amountInput}
      />
    </View>
  );
}

/** A named line with an amount, as used in budgets. */
export function AmountRow({ name, badge, value, onChange }: { name: string; badge: ReactNode; value: string; onChange: (text: string) => void }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      {badge}
      <T style={{ flex: 1 }} numberOfLines={1}>
        {name}
      </T>
      <View style={[styles.control, { width: 136 }, focused && styles.focused]}>
        <T color={colors.muted}>₱</T>
        <TextInput
          accessibilityLabel={`${name} planned amount`}
          value={value}
          onChangeText={onChange}
          placeholder="0"
          placeholderTextColor={colors.muted}
          keyboardType="decimal-pad"
          maxLength={16}
          selectTextOnFocus
          selectionColor={colors.gold}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          style={[styles.input, { textAlign: 'right', fontVariant: ['tabular-nums'] }]}
        />
      </View>
    </View>
  );
}

/** A row that opens something, such as a list or a calendar. */
export function PickerRow({ label, value, icon, onPress }: { label: string; value: string; icon?: ReactNode; onPress: () => void }) {
  return (
    <View style={styles.field}>
      <Label>{label}</Label>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value}`} onPress={onPress} style={({ pressed }) => [styles.control, pressed && { backgroundColor: colors.raised }]}>
        {icon}
        <T style={{ flex: 1 }} numberOfLines={1}>
          {value}
        </T>
        <Icon name="chevron-down" color={colors.muted} />
      </Pressable>
    </View>
  );
}

export type Option<V> = { value: V; label: string; detail?: string; icon?: IconName; color?: string };

export function SelectField<V extends string | number>({
  label, value, options, onChange, placeholder = 'Choose',
}: {
  label: string;
  value: V | null;
  options: Option<V>[];
  onChange: (value: V) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);
  return (
    <>
      <PickerRow
        label={label}
        value={selected?.label ?? placeholder}
        icon={selected?.icon && <Icon name={selected.icon} size={20} color={selected.color ?? colors.muted} />}
        onPress={() => setOpen(true)}
      />
      <Sheet visible={open} title={label} onClose={() => setOpen(false)}>
        <View accessibilityRole="radiogroup">
          {options.map((option) => (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: option.value === value }}
              onPress={() => {
                onChange(option.value);
                setOpen(false);
              }}
              style={({ pressed }) => [styles.option, pressed && { opacity: 0.6 }]}>
              {option.icon && <Badge icon={option.icon} color={option.color ?? colors.muted} size={36} />}
              <T style={{ flex: 1 }}>{option.label}</T>
              {option.detail && <T color={colors.muted}>{option.detail}</T>}
              <Icon name={option.value === value ? 'check' : 'blank'} color={colors.gold} />
            </Pressable>
          ))}
        </View>
      </Sheet>
    </>
  );
}

/** Two to four choices shown side by side. */
export function Segments<V extends string>({ value, options, onChange }: { value: V; options: { value: V; label: string }[]; onChange: (value: V) => void }) {
  return (
    <View accessibilityRole="tablist" style={styles.segments}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, selected && { backgroundColor: colors.raised }]}>
            <T variant={selected ? 'strong' : 'body'} color={selected ? colors.text : colors.muted} numberOfLines={1}>
              {option.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Wrapping choices, for short lists that are quicker to see than to open. */
export function Chips<V extends string | number>({
  label, value, options, onChange,
}: {
  label?: string;
  value: V | null;
  options: Option<V>[];
  onChange: (value: V) => void;
}) {
  return (
    <View style={styles.field}>
      {label && <Label>{label}</Label>}
      <View accessibilityRole="radiogroup" style={styles.chips}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: selected }}
              onPress={() => onChange(option.value)}
              style={[styles.chip, selected && styles.chipSelected]}>
              {option.icon && <Icon name={option.icon} size={18} color={option.color ?? colors.muted} />}
              <T variant="small" color={selected ? colors.text : colors.muted}>
                {option.label}
              </T>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function SwitchRow({ label, detail, value, onChange }: { label: string; detail?: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <View style={styles.switchRow}>
      <View style={{ flex: 1 }}>
        <T>{label}</T>
        {detail && (
          <T variant="small" color={colors.muted}>
            {detail}
          </T>
        )}
      </View>
      <Switch
        accessibilityRole="switch"
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        trackColor={{ true: colors.goldDim, false: colors.raised }}
        thumbColor={value ? colors.gold : colors.muted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  control: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingHorizontal: 14,
    borderRadius: radius.control,
    borderWidth: 1.5,
    borderColor: 'transparent',
    backgroundColor: colors.surface,
  },
  focused: { borderColor: colors.gold },
  input: { flex: 1, minWidth: 0, minHeight: 48, padding: 0, color: colors.text, fontFamily: font.regular, fontSize: 16, outlineStyle: 'none' as never },
  amount: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: space.sm },
  amountInput: {
    flex: 1, minWidth: 0, padding: 0, color: colors.text, fontFamily: font.bold, fontSize: 46, letterSpacing: -1, fontVariant: ['tabular-nums'], outlineStyle: 'none' as never,
  },
  option: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: space.md },
  segments: { flexDirection: 'row', padding: 4, gap: 4, borderRadius: radius.control + 4, backgroundColor: colors.surface },
  segment: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.control, paddingHorizontal: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14,
    borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.raised,
  },
  chipSelected: { borderColor: colors.gold, backgroundColor: colors.goldDim },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 52 },
});
