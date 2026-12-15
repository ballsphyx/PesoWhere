# PesoWhere

A personal finance tracker for Android, built for one person on one phone. It tracks income, expenses, savings, recurring bills, installments and personal loans, and shows what you can safely spend.

PesoWhere works fully offline. There is no server, no login and no cloud sync. All data lives in a SQLite database on the phone, and you export a backup file yourself when you want a copy.

## Features

- **Daily logging.** Add an expense, income or transfer in about five seconds: amount, category, done. Search and filter the activity list.
- **Accounts.** Cash, bank, e-wallet, savings, credit card, and money you owe or are owed. Balances are always calculated from transactions, never stored.
- **Categories.** Starter categories, plus a list of presets to add. Categories can be created from inside any form.
- **Budgets.** Any date range, with no overlaps. Track spending per category and transfers into savings or debts. A new budget is prefilled with the bills and installments due in its range. Leftover money is shown but never carried over.
- **Home.** Safe to spend, per-day amount, budget progress and recent activity. A braid graphic shows money left and time left.
- **Recurring bills.** Daily, weekly, semimonthly, monthly or yearly, with optional end dates and payment limits. Confirm, partly pay or skip each due item. Bills can also be recorded automatically when they fall due.
- **Installments.** Add a new purchase or one already underway (for example, 4 of 12 paid), with progress and next due date.
- **Personal loans.** Money you lend or borrow, with or without a repayment schedule. Supports agreed interest and late fees.
- **Savings goals.** Target amount and optional target date, with monthly progress.
- **Reminders.** Local notifications at 9 a.m. the day before and the day a bill is due.
- **Reports.** Spending by category, income against expenses, and net worth over time. Transactions can be exported to CSV.
- **Backup and restore.** Export a database file, restore from one, and keep a copy of the current data before any restore. The app also reminds you when a backup is old.
- **App lock.** Optional fingerprint or PIN lock.

## Tech stack

- **App framework** - Expo SDK 58 (React Native), TypeScript (strict), Expo Router
- **Database** - SQLite (`expo-sqlite`) with Drizzle ORM
- **Validation** - Zod, inside the services
- **Notifications** - `expo-notifications` (local only)
- **Files** - `expo-file-system`, `expo-sharing`, `expo-document-picker`
- **App lock** - `expo-local-authentication`
- **Tests** - Jest (`jest-expo`) and React Native Testing Library, using in-memory `better-sqlite3`
- **Builds** - EAS Build, producing an APK

The font is Familjen Grotesk. The theme is dark only.

## Architecture

```text
src/app (screens)  ->  src/services (business rules)  ->  src/db (Drizzle)  ->  SQLite
src/components         src/lib (money, dates)
```

- **`src/app`**: Expo Router screens. Screens don't query the database directly.
- **`src/services`**: All business rules: ledger, budgets, recurring bills, debts, savings, reports, backup, settings.
- **`src/db`**: Schema, database opening and migrations, and React hooks for reading and writing data.
- **`src/device`**: Phone-only features: backup files, notifications and app lock.
- **`src/lib`**: Pure functions for money (integer centavos) and dates (`YYYY-MM-DD`).
- **`drizzle/`**: Generated migrations, committed to git.
- **`__tests__/`**: Tests for services, screens and device code.

Migrations run automatically when the app starts, before any screen loads. A copy of the database is made before any migration that changes it.

## Getting started

### Requirements

- Node.js (a current LTS version)
- npm
- For running on a phone: the Expo Go app, or an APK built with EAS

### Install

```bash
npm install
```

### Run

```bash
npx expo start              # scan the QR code with Expo Go on your phone
npx expo start --tunnel     # if the phone can't reach the computer over Wi-Fi
npx expo start --clear      # clear the cache after Babel, Metro or migration changes
npm run web                 # browser preview (no backups, reminders or app lock)
```

### Test, typecheck and lint

```bash
npm test                    # all tests
npm test -- budgets         # tests whose names match "budgets"
npm run typecheck
npm run lint
npx expo-doctor             # check dependency and configuration problems
```

### Database changes

After editing `src/db/schema.ts`, generate a new migration and commit it:

```bash
npx drizzle-kit generate
```

Don't edit a migration that has already shipped. The app applies migrations itself, so don't run `drizzle-kit migrate` or `push`.

### Build an APK

The source code is uploaded to Expo for the build. Your financial data is not.

```bash
npx eas-cli@latest login
npx eas-cli@latest init                                 # first time only
npx eas-cli@latest build -p android --profile preview
npx eas-cli@latest credentials -p android               # download a copy of the signing key
```

## Important: keep your data safe

- **Every APK must use the same package name and signing key.** If they differ, Android requires an uninstall, which erases all data. Save the signing key from `credentials` somewhere safe.
- **Back up regularly.** Use *Settings → Back up now* and save the file to Google Drive or another location. The phone holds the only copy of the data.
- **Automatic cloud backup is off.** Financial data leaves the phone only when you export it.
- **Never commit real data, backups or keystores.** `.gitignore` covers keystore files, but check before committing.

## Build order

| Phase | Scope | Status |
|---|---|---|
| 0 | Setup: project, theme, tabs | Built and tested. Phone check pending |
| 1 | Daily logging, accounts, categories, backup | Built and tested. Phone APK and restore test pending |
| 2 | Budgets and Home | Built and tested |
| 3 | Bills, installments, reminders | Built and tested. Reminder on phone pending |
| 4 | Personal loans and savings goals | Built and tested |
| 5 | Reports, CSV, app lock, accessibility | Built and tested. Lock and final APK on phone pending |

Out of scope: multiple users, cloud sync, iOS, bank syncing, multiple currencies, receipt scanning, investments, budget rollover and home-screen widgets.

## Project docs

[CLAUDE.md](CLAUDE.md) holds the working agreement, domain rules, database schema and design guidelines.
