import { render } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { DataProvider } from '@/db/provider';
import type { Db } from '@/db/types';

export const TODAY = '2026-12-16';

export const renderWithDb = (db: Db, ui: ReactElement) =>
  render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } }}>
      <DataProvider db={db} today={TODAY}>
        {ui}
      </DataProvider>
    </SafeAreaProvider>,
  );
