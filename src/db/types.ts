import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';

import type * as schema from './schema';

/** Either the phone's database or the in-memory one used by tests. */
export type Db = BaseSQLiteDatabase<'sync', unknown, typeof schema>;
