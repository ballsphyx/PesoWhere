import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { colors, noteColors, space } from '@/components/theme';
import { Button, categoryIcons, CategoryBadge, ErrorText, Screen, Section, TextField } from '@/components/ui';
import { useApp, useSubmit } from '@/db/provider';
import type { Category } from '@/db/schema';
import { archiveCategory, createCategory, listCategories, restoreCategory, updateCategory } from '@/services/ledger';

export default function CategoryScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; kind?: Category['kind'] }>();
  const { db } = useApp();
  const { error, submit } = useSubmit();
  const [existing] = useState(() =>
    [...listCategories(db), ...listCategories(db, undefined, { archived: true })].find((c) => c.id === Number(params.id)),
  );
  const [name, setName] = useState(existing?.name ?? '');
  const [icon, setIcon] = useState(existing?.icon ?? 'other');
  const [color, setColor] = useState(existing?.color ?? 'blue');
  const kind = existing?.kind ?? params.kind ?? 'expense';

  const save = () =>
    submit((d) => {
      if (existing) updateCategory(d, existing.id, { name, icon, color });
      else createCategory(d, { name, kind, icon, color });
    }, router.back);

  const choice = (selected: boolean) => ({
    width: 52, height: 52, borderRadius: 26, alignItems: 'center' as const, justifyContent: 'center' as const, borderWidth: 2,
    borderColor: selected ? colors.gold : 'transparent',
  });

  return (
    <Screen
      back
      title={existing ? 'Edit category' : kind === 'income' ? 'Add income category' : 'Add expense category'}
      footer={
        <>
          <ErrorText>{error}</ErrorText>
          <Button label={existing ? 'Save changes' : 'Add category'} onPress={save} />
        </>
      }>
      <TextField label="Name" value={name} onChangeText={setName} autoFocus={!existing} />
      <Section title="Colour">
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {Object.entries(noteColors).map(([key, value]) => (
            <Pressable key={key} accessibilityRole="radio" accessibilityLabel={key} accessibilityState={{ checked: key === color }} onPress={() => setColor(key)} style={choice(key === color)}>
              <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: value }} />
            </Pressable>
          ))}
        </View>
      </Section>
      <Section title="Icon">
        <View accessibilityRole="radiogroup" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
          {Object.keys(categoryIcons).map((key) => (
            <Pressable key={key} accessibilityRole="radio" accessibilityLabel={key} accessibilityState={{ checked: key === icon }} onPress={() => setIcon(key)} style={choice(key === icon)}>
              <CategoryBadge icon={key} color={color} />
            </Pressable>
          ))}
        </View>
      </Section>
      {existing && !existing.archivedAt && (
        <Button label="Archive category" kind="danger" icon="archive-outline" onPress={() => submit((d) => archiveCategory(d, existing.id), router.back)} />
      )}
      {existing?.archivedAt && <Button label="Restore category" kind="secondary" onPress={() => submit((d) => restoreCategory(d, existing.id), router.back)} />}
    </Screen>
  );
}
