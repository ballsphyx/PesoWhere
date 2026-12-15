import { planReminders } from '@/services/reminders';

const item = (over: object) => ({ id: 1, name: 'Internet', dueDate: '2026-12-20', remaining: 169900, type: 'expense' as const, autoPost: false, ...over });
const now = new Date(2026, 11, 15, 10, 0);

describe('planReminders', () => {
  it('reminds the day before and on the day, at 9 in the morning', () => {
    const plan = planReminders([item({})], now);
    expect(plan.map((r) => r.date)).toEqual([new Date(2026, 11, 19, 9), new Date(2026, 11, 20, 9)]);
    expect(plan[0]).toMatchObject({ title: 'Internet is due tomorrow', body: '₱1,699' });
    expect(plan[1].title).toBe('Internet is due today');
  });

  it('never schedules in the past', () => {
    expect(planReminders([item({ dueDate: '2026-12-15' })], now)).toEqual([]);
    expect(planReminders([item({ dueDate: '2026-12-16' })], now)).toHaveLength(1);
    expect(planReminders([item({ dueDate: '2026-12-01' })], now)).toEqual([]);
  });

  it('leaves out paid and automatic items, and money coming in', () => {
    expect(planReminders([item({ remaining: 0 }), item({ autoPost: true }), item({ type: 'income' })], now)).toEqual([]);
  });

  it('keeps the soonest ones when there are too many', () => {
    const many = Array.from({ length: 100 }, (_, i) => item({ id: i, dueDate: `2027-0${1 + (i % 9)}-10` }));
    const plan = planReminders(many, now);
    expect(plan).toHaveLength(50);
    expect(plan.at(-1)!.date.getTime()).toBeLessThan(new Date(2027, 5, 1).getTime());
  });
});
