import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, noteColors, space } from './theme';
import { ActionChip, Button, CategoryBadge, categoryIconGroups, categoryIcons, ChipList, ErrorText, Sheet, T, TextField } from './ui';

import { useData, useSubmit } from '@/db/provider';
import type { Category } from '@/db/schema';
import { createCategory, listPresets } from '@/services/ledger';

export type CategoryDetails = Pick<Category, 'name' | 'icon' | 'color'>;
export const blankCategory: CategoryDetails = { name: '', icon: 'other', color: 'blue' };

const Choice = ({ label, selected, onPress, children }: { label: string; selected: boolean; onPress: () => void; children: ReactNode }) => (
  <Pressable
    accessibilityRole="radio"
    accessibilityLabel={label}
    accessibilityState={{ checked: selected }}
    onPress={onPress}
    style={[styles.choice, { borderColor: selected ? colors.gold : 'transparent' }]}>
    {children}
  </Pressable>
);

/** Name, icon and colour. Pass `presetsFor` to offer presets above them. */
export function CategoryFields({ value, onChange, presetsFor }: { value: CategoryDetails; onChange: (value: CategoryDetails) => void; presetsFor?: Category['kind'] }) {
  const presets = useData((db) => (presetsFor ? listPresets(db, presetsFor) : []));
  return (
    <>
      {presets.length > 0 && (
        <ChipList label="Start from a preset" oneLine>
          {presets.map(({ name, icon, color }) => (
            <ActionChip
              key={name}
              label={name}
              accessibilityLabel={`${name} preset`}
              icon={categoryIcons[icon]}
              color={noteColors[color]}
              selected={value.name === name && value.icon === icon && value.color === color}
              onPress={() => onChange({ name, icon, color })}
            />
          ))}
        </ChipList>
      )}
      <TextField label="Category name" value={value.name} onChangeText={(name) => onChange({ ...value, name })} />
      <View style={styles.group}>
        <T variant="heading" accessibilityRole="header">
          Colour
        </T>
        <View accessibilityRole="radiogroup" accessibilityLabel="Colour" style={styles.grid}>
          {Object.entries(noteColors).map(([key, color]) => (
            <Choice key={key} label={key} selected={key === value.color} onPress={() => onChange({ ...value, color: key })}>
              <View style={[styles.swatch, { backgroundColor: color }]} />
            </Choice>
          ))}
        </View>
      </View>
      <View style={styles.group}>
        <T variant="heading" accessibilityRole="header">
          Icon
        </T>
        {categoryIconGroups.map(({ title, icons }) => (
          <View key={title}>
            <T variant="small" color={colors.muted}>
              {title}
            </T>
            <View accessibilityRole="radiogroup" accessibilityLabel={title} style={styles.grid}>
              {icons.map(({ key, label }) => (
                <Choice key={key} label={label} selected={key === value.icon} onPress={() => onChange({ ...value, icon: key })}>
                  <CategoryBadge icon={key} color={value.color} />
                </Choice>
              ))}
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

/** A "New category" chip that creates one without leaving the current form. */
export function NewCategoryChip({ kind, onCreated }: { kind: Category['kind']; onCreated: (category: Category) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <ActionChip label="New category" icon="plus" color={colors.gold} onPress={() => setOpen(true)} />
      {open && <NewCategorySheet kind={kind} onCreated={onCreated} onClose={() => setOpen(false)} />}
    </>
  );
}

function NewCategorySheet({ kind, onCreated, onClose }: { kind: Category['kind']; onCreated: (category: Category) => void; onClose: () => void }) {
  const [value, setValue] = useState(blankCategory);
  const { error, submit, clearError } = useSubmit();
  const change = (next: CategoryDetails) => {
    clearError();
    setValue(next);
  };
  const save = () => submit((db) => onCreated(createCategory(db, { ...value, kind })), onClose);
  return (
    <Sheet
      visible
      title={kind === 'income' ? 'New income category' : 'New expense category'}
      onClose={onClose}
      footer={
        <>
          <ErrorText>{error}</ErrorText>
          <Button label="Add category" onPress={save} />
        </>
      }>
      <CategoryFields value={value} onChange={change} presetsFor={kind} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  choice: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  swatch: { width: 32, height: 32, borderRadius: 16 },
});
