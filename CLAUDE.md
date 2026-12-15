# PesoWhere

Personal finance tracker for **one user on one Android phone**. Tracks income, expenses, savings, recurring bills, installments and personal loans, with budgets over custom date ranges. PHP only. Fully offline: no server, no login, no cloud sync.

**Status:** all phases are built and tested on the computer. Not yet run on a phone; the unticked boxes below are what's left.

## Working agreement

- **Tests first.** Write tests before the code, covering both what should work and what should be rejected. Run them and see them fail, then implement.
- **Review every finished task:** tests, typecheck and lint pass, and look at the screen for UI work.
- Tick a box (`[x]`) only when the task works and its tests pass. Don't tick phone checks without a phone.
- The UI is modern and dark only (see Design).
- Update this file when a decision, command or the schema changes.

## Tech stack

| Layer | Choice |
|---|---|
| App | Expo SDK 58 (React Native), TypeScript strict, Expo Router |
| Database | SQLite on the phone (`expo-sqlite`) + Drizzle ORM (stable release, not `@rc`) |
| Validation | Zod, inside the services; forms use plain state and show the service's error |
| Reminders | `expo-notifications`, local notifications only |
| Backup files | `expo-file-system`, `expo-sharing`, `expo-document-picker` |
| App lock | `expo-local-authentication` (Phase 5) |
| Tests | Jest (`jest-expo`); services and screens run against in-memory `better-sqlite3` |
| Builds | EAS cloud build producing an APK (no Android Studio needed) |

## Architecture

```text
src/app (screens)  ->  src/services (business rules)  ->  src/db (Drizzle)  ->  SQLite
src/components         src/lib (money, dates)
```

```text
src/
  app/          Expo Router routes only, thin screens
  components/   reusable UI
  services/     ledger, category-presets, budgets, recurring, debts, savings, reports, backup, reminders, settings
  device/       phone-only features: backup files, notifications, app lock
  db/           schema.ts, client.ts (opens, migrates, seeds), provider.tsx (useData, useSubmit)
  lib/          money.ts, dates.ts, validation.ts (pure functions)
drizzle/        generated migrations, committed to git
__tests__/
```

- Screens never query the database directly; they call services.
- Services receive `db` (and `today` where dates matter) as arguments, so tests control both.
- Screens read with `useData(service)` and write with `useSubmit()`, which refreshes every screen. Queries are synchronous.
- Throw `AppError` for problems the user can fix; its message is shown as is. Anything else is treated as a bug.
- The React Compiler stays off, because it would cache `useData` reads.
- Multi-row writes run in a database transaction.
- Migrations run at launch, before any screen loads.
- There is no background worker. Opening the app generates missing scheduled items and refreshes reminders.

### Navigation

Bottom tabs: **Home, Activity, (+) Add, Budget, Debts**. Accounts, savings goals, recurring bills, reports and settings open from Home. Adding an expense should take about five seconds: amount, category, done.

## Design

- Tokens are in `src/components/theme.ts`. Colours come from peso banknotes: ₱1,000 ink teal base, ₱500 gold for actions, one note hue per category.
- Font is Familjen Grotesk, chosen because it has a real ₱ sign and fixed-width digits. Check any replacement for both.
- The braid on Home is the one decorative element, and it carries meaning: lit = money left, marker = time left.
- Charts: income is blue and spending is orange (checked for colour blindness). Category charts use one colour with labels, because the six category hues aren't distinguishable to everyone.
- Every control has an accessibility label; the tests find controls by them.

## Domain rules

**Money and dates**
- Money is integer centavos. Never use floats. Format only for display.
- Transaction amounts are always positive; direction comes from the from/to accounts.
- Calendar dates are `YYYY-MM-DD` text in local time. Never derive them with `toISOString()`, which can shift the day.
- Monthly rules on day 29-31 use the last day of shorter months, calculated from the anchor date so they don't drift.

**Ledger**
- Expense: `from` + category. Income: `to` + category. Transfer: `from` and `to`, no category.
- Balance = opening balance + money in - money out. Always calculated, never stored.
- Debts are accounts: money owed is negative, money lent is positive.
- Borrowing is not income and repaying is not an expense. Both are transfers.
- Archive accounts and categories that have history; don't delete them.

**Categories**
- A new install starts with Transport, Food, Entertainment and Salary. Everything else is a preset in `category-presets.ts`, offered when creating a category.
- Forms that need a category can create one in place with `NewCategoryChip`, so nothing typed is lost.
- Icon and colour keys are stored in the database. Add new ones freely, but never rename or remove one.
- `tidyOldDefaults` removes the first version's unused starter categories once. Don't edit its list.

**Installments and loans**
- Creating an installment creates a debt account with opening balance = -(sum of remaining payments), plus a rule and all its due dates. One already underway is entered with only its remaining payments.
- The purchase is not recorded as an expense. Each payment counts in the budget period in which it is paid.
- Installment interest is already in the payment amounts, so it is never split out.
- Personal loans work in both directions, with or without a schedule. The cash handed over is a transfer; agreed interest goes in the debt account's opening balance.
- Late fees on money owed are expenses from the debt account, which increases the amount owed.

**Scheduled items**
- Paid, partial, pending and overdue are calculated from linked transactions and the due date. Only `skipped_at` is stored.
- Extra paid on a debt goes to the oldest unpaid payments next. Loan and installment payments can't be skipped.
- Deleting an automatic bill's transaction marks the item skipped, so it isn't posted again.
- Generation must be safe to repeat; `UNIQUE(rule_id, due_date)` enforces this.
- Items need confirmation, with the amount editable, unless the rule has `auto_post`.

**Budgets**
- Any date range. Ranges can't overlap; gaps are allowed.
- Category lines track spending. Account lines track net transfers into a savings or debt account.
- A new budget is prefilled with the bills and installments due in its range. Other categories are chosen or created by the user.
- A chosen category needs an amount. Changing the dates keeps chosen categories and doesn't bring back removed ones.
- **No rollover.** Show the leftover amount and do nothing else. The user moves it to savings personally.
- Leftover = expected income (or the planned total if none) - spending - net savings - debt payments. Credit card spending counts when bought, and spending charged to a debt counts when repaid.
- Safe to spend = cash, bank and e-wallet balances - unpaid bills and debts due by the period end (including overdue) - credit card balances owed - remaining planned savings and repayments. With no budget, the period ends with the month. Don't count a payment twice if it is both scheduled and a budget line.

## Database schema

`?` = nullable. Primary keys are `id` unless noted.

```text
accounts         id, name, type, opening_balance, opened_on, archived_at?
                 type: cash | bank | ewallet | savings | credit_card | payable | receivable
categories       id, name, kind (income|expense), icon, color, archived_at?
transactions     id, date, amount, from_account_id?, to_account_id?, category_id?,
                 scheduled_item_id?, note?, created_at, updated_at
debts            account_id (PK), kind (installment|personal_loan),
                 direction (i_owe|owed_to_me), counterparty, total_payable, prior_payments,
                 start_date, rule_id?, notes?
savings_goals    id, account_id, name, target_amount, target_date?
recurring_rules  id, name, amount, from_account_id?, to_account_id?, category_id?,
                 frequency, interval, anchor_date, end_date?, max_occurrences?, auto_post, paused_at?
scheduled_items  id, rule_id, due_date, expected_amount, skipped_at?
                 UNIQUE(rule_id, due_date)
budgets          id, name, start_date, end_date, expected_income
budget_lines     id, budget_id, category_id? | account_id? (exactly one), planned_amount
settings         key (PK), value
```

- Turn on `PRAGMA foreign_keys = ON` for every connection.
- CHECK constraints: `amount > 0`, at least one of from/to, from and to differ, `end_date >= start_date`.
- Index transactions on `date`, `category_id`, `from_account_id`, `to_account_id` and `scheduled_item_id`.

## Data safety

The phone holds the only copy of the data.

- Never edit a migration that has shipped; generate a new one.
- Back up the database locally before applying pending migrations.
- Export uses SQLite's serialize; restore uses its backup API to replace data in place.
- File writes in `expo-file-system` are asynchronous. Await them before sharing.
- Android's automatic cloud backup is off (`allowBackup: false`), so financial data leaves the phone only when the user exports it.
- Restore validates the file and backs up current data before replacing it.
- Every APK must use the same Android package name and signing key. Otherwise Android requires an uninstall, which **erases all data**.
- Never commit real financial data, backups or keystores.

## Commands

### Setup on a new computer

```bash
npm install
```

### Daily development

```bash
npx expo start              # scan the QR code with Expo Go on the phone
npx expo start --tunnel     # if the phone can't reach the computer over Wi-Fi
npx expo start --clear      # clear the cache after Babel, Metro or migration changes
npm test                    # all tests
npm test -- budgets         # tests matching a name
npm run typecheck
npm run lint
npm run web                 # browser preview; no backup files, reminders or lock
npx expo install <package>  # add Expo/React Native packages at compatible versions
npx expo-doctor             # check for dependency and config problems
```

### Database

```bash
npx drizzle-kit generate    # after editing src/db/schema.ts; commit the result
```

The app applies migrations itself at launch (`prepareDatabase` in `src/db/client.ts`). Don't use `drizzle-kit migrate` or `push`.

### Build and install

Needs a free Expo account. The source code is uploaded to Expo; financial data is not.

```bash
npx eas-cli@latest login
npx eas-cli@latest init                                 # first time only, links the project
npx eas-cli@latest build -p android --profile preview   # open the resulting link on the phone
npx eas-cli@latest credentials -p android               # download a copy of the signing key
```

## Build order

### Phase 0: Setup
- [x] Scaffold the Expo app and remove the template's demo screens
- [x] Install dependencies and add the configuration above
- [x] Set the app name and permanent Android package name
- [x] Set up the folder structure and theme (light and dark)
- [x] Add the bottom tabs with placeholder screens
- [x] Tests, typecheck and lint pass, and the Android bundle compiles
- [ ] Confirm the app opens on the phone

### Phase 1: Daily logging
- [x] `lib/money.ts` and `lib/dates.ts` with tests
- [x] Schema and migration for accounts, categories, transactions, settings
- [x] Run migrations at launch and seed default categories
- [x] Ledger service with tests: create, edit, delete, balances
- [x] Accounts: list, add, edit, archive
- [x] Categories: list, add, edit, archive
- [x] Quick-add screen for expense, income and transfer
- [x] Activity screen with search and filters
- [x] Backup export, restore, pre-migration backup and old-backup reminder
- [ ] Build the first APK, save the signing key, and test a backup and restore on the phone

### Phase 2: Budgets and Home
- [x] Schema and migration for budgets and budget lines
- [x] Budget service with tests: overlap check, spending per line, leftover
- [x] Create and edit a budget with a custom date range
- [x] Budget screen with progress per line
- [x] Copy a budget to the next period
- [x] Home screen: safe to spend, per-day amount, budget progress, recent activity

### Phase 3: Bills and installments
- [x] Schema and migration for recurring rules, scheduled items and debts
- [x] Schedule generation with tests: month ends, repeat runs, missed periods
- [x] Recurring bills: add, edit, pause, end
- [x] Confirm, partially pay or skip a due item
- [x] Installments: add new or already underway, view progress (e.g. 4/12)
- [x] Debts screen with remaining balances and next due dates
- [x] Prefill new budgets with items due in the range
- [x] Show due items on Home and include them in safe to spend
- [x] Local reminders before due dates
- [ ] Confirm a reminder arrives on the phone

### Phase 4: Personal loans and savings
- [x] Personal loans in both directions, with or without a schedule
- [x] Partial payments, agreed interest and late fees, with tests
- [x] Schema and migration for savings goals
- [x] Savings goals with progress and target date
- [x] Savings and debt lines in budgets

### Phase 5: Reports and polish
- [x] Reports: spending by category, income vs. expenses, net worth over time
- [x] CSV export
- [x] Fingerprint lock
- [ ] Confirm the lock works on the phone
- [x] Empty states, error states and accessibility pass
- [ ] Final APK installed over the old one with data intact

## Out of scope

Multiple users, cloud sync, iOS, bank syncing, multiple currencies, receipt scanning, investments, budget rollover, home-screen widget. Don't add these unless the user asks.
