import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';

import { blankCategory, CategoryFields, type CategoryDetails } from '@/components/category-form';
import { Button, ErrorText, Screen } from '@/components/ui';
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
  const [details, setDetails] = useState<CategoryDetails>(existing ? { name: existing.name, icon: existing.icon, color: existing.color } : blankCategory);
  const kind = existing?.kind ?? params.kind ?? 'expense';

  const save = () =>
    submit((d) => {
      if (existing) updateCategory(d, existing.id, details);
      else createCategory(d, { ...details, kind });
    }, router.back);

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
      <CategoryFields value={details} onChange={setDetails} presetsFor={existing ? undefined : kind} />
      {existing && !existing.archivedAt && (
        <Button label="Archive category" kind="danger" icon="archive-outline" onPress={() => submit((d) => archiveCategory(d, existing.id), router.back)} />
      )}
      {existing?.archivedAt && <Button label="Restore category" kind="secondary" onPress={() => submit((d) => restoreCategory(d, existing.id), router.back)} />}
    </Screen>
  );
}
