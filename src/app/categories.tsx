import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { CategoryBadge, IconButton, Row, Screen, Section, Segments } from '@/components/ui';
import { useData } from '@/db/provider';
import type { Category } from '@/db/schema';
import { listCategories } from '@/services/ledger';

export default function CategoriesScreen() {
  const router = useRouter();
  const [kind, setKind] = useState<Category['kind']>('expense');
  const active = useData((db) => listCategories(db, kind));
  const archived = useData((db) => listCategories(db, kind, { archived: true }));
  const row = (c: Category) => (
    <Row key={c.id} title={c.name} chevron left={<CategoryBadge icon={c.icon} color={c.color} />} onPress={() => router.push({ pathname: '/category', params: { id: c.id } })} />
  );
  return (
    <Screen back title="Categories" action={<IconButton icon="plus" label="Add category" onPress={() => router.push({ pathname: '/category', params: { kind } })} />}>
      <Segments value={kind} options={[{ value: 'expense', label: 'Expenses' }, { value: 'income', label: 'Income' }]} onChange={setKind} />
      <View>{active.map(row)}</View>
      {archived.length > 0 && (
        <Section title="Archived">
          <View style={{ opacity: 0.6 }}>{archived.map(row)}</View>
        </Section>
      )}
    </Screen>
  );
}
