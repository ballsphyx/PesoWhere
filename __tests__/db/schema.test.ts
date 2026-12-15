import { createTestDb } from '../helpers/db';

const account = `INSERT INTO accounts (id, name, type, opening_balance, opened_on) VALUES`;
const tx = `INSERT INTO transactions (date, amount, from_account_id, to_account_id, created_at, updated_at) VALUES`;

describe('database constraints', () => {
  const setup = () => {
    const { sqlite } = createTestDb();
    sqlite.exec(`${account} (1, 'Cash', 'cash', 0, '2026-01-01'), (2, 'Bank', 'bank', 0, '2026-01-01')`);
    return sqlite;
  };

  it('accepts a valid transfer', () => {
    expect(() => setup().exec(`${tx} ('2026-01-01', 100, 1, 2, 'x', 'x')`)).not.toThrow();
  });

  it.each([
    ['a zero amount', `('2026-01-01', 0, 1, 2, 'x', 'x')`],
    ['a negative amount', `('2026-01-01', -5, 1, 2, 'x', 'x')`],
    ['no accounts', `('2026-01-01', 100, NULL, NULL, 'x', 'x')`],
    ['a transfer to the same account', `('2026-01-01', 100, 1, 1, 'x', 'x')`],
    ['an account that does not exist', `('2026-01-01', 100, 99, NULL, 'x', 'x')`],
  ])('rejects %s', (_, values) => {
    expect(() => setup().exec(`${tx} ${values}`)).toThrow();
  });

  it('rejects a budget that ends before it starts', () => {
    const db = setup();
    const sql = `INSERT INTO budgets (name, start_date, end_date, expected_income) VALUES`;
    expect(() => db.exec(`${sql} ('ok', '2026-01-01', '2026-01-15', 0)`)).not.toThrow();
    expect(() => db.exec(`${sql} ('bad', '2026-01-15', '2026-01-01', 0)`)).toThrow();
  });

  it('rejects a budget line with both or neither target', () => {
    const db = setup();
    db.exec(`INSERT INTO categories (id, name, kind, icon, color) VALUES (1, 'Food', 'expense', 'x', 'x')`);
    db.exec(`INSERT INTO budgets (id, name, start_date, end_date, expected_income) VALUES (1, 'b', '2026-01-01', '2026-01-15', 0)`);
    const sql = `INSERT INTO budget_lines (budget_id, category_id, account_id, planned_amount) VALUES`;
    expect(() => db.exec(`${sql} (1, 1, NULL, 100)`)).not.toThrow();
    expect(() => db.exec(`${sql} (1, 1, 1, 100)`)).toThrow();
    expect(() => db.exec(`${sql} (1, NULL, NULL, 100)`)).toThrow();
  });

  it('rejects two scheduled items for the same rule and day', () => {
    const db = setup();
    db.exec(`INSERT INTO recurring_rules (id, name, amount, from_account_id, frequency, interval, anchor_date, auto_post) VALUES (1, 'Net', 100, 1, 'monthly', 1, '2026-01-01', 0)`);
    const sql = `INSERT INTO scheduled_items (rule_id, due_date, expected_amount) VALUES (1, '2026-01-01', 100)`;
    expect(() => db.exec(sql)).not.toThrow();
    expect(() => db.exec(sql)).toThrow();
  });
});
