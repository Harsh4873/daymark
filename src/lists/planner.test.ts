import { describe, expect, it } from 'vitest';
import { readUnfinishedGoals } from './planner';

const day = (date: string, ...items: Array<{ id: string; text: string; done?: boolean }>) => ({ date, goals: { items } });
const read = (days: unknown, ticks: unknown = null) => readUnfinishedGoals(JSON.stringify(days), JSON.stringify(ticks));

describe('readUnfinishedGoals', () => {
  it('takes the goals that are still open', () => {
    expect(read([
      day('2026-08-01', { id: '1', text: ' Buy a desk ' }, { id: '2', text: 'Laundry', done: true }, { id: '3', text: '' }),
      day('2026-08-02', { id: '1', text: 'Call the bank' }),
    ])).toEqual(['Buy a desk', 'Call the bank']);
  });

  it('follows the latest day for a goal that shows up more than once', () => {
    const days = [
      day('2026-08-03', { id: '9', text: 'buy a desk', done: true }),
      day('2026-08-01', { id: '1', text: 'Buy a desk' }, { id: '2', text: 'Laundry', done: true }),
      day('2026-08-02', { id: '4', text: 'Laundry' }),
    ];
    expect(read(days)).toEqual(['Laundry']);
  });

  it('reads the older ticks that were saved on their own', () => {
    const days = [day('2026-08-01', { id: '1', text: 'Buy a desk' }, { id: '2', text: 'Laundry', done: true })];
    expect(read(days, { '["2026-08-01","1"]': true, '["2026-08-01","2"]': false })).toEqual(['Laundry']);
  });

  it('finds nothing in missing or broken data', () => {
    expect(readUnfinishedGoals(null, null)).toEqual([]);
    expect(readUnfinishedGoals('{oops', null)).toEqual([]);
    expect(read({ date: '2026-08-01' })).toEqual([]);
    expect(read([null, { date: '2026-08-01' }, day('2026-08-01', { id: '1', text: 'Still here' })], 'bad')).toEqual(['Still here']);
  });
});
