import test from 'node:test';
import assert from 'node:assert/strict';
import { dateOnly, periodWeeks } from '../src/utils/accounting-ranges.js';
import { transformPeriodRangeToVenuesData } from '../src/utils/goals-transform.js';
import { accountingCalendar } from '../tests/fixtures/accounting-calendar.js';
const calendar = accountingCalendar();

test('date-only display helpers reject invalid calendar dates', () => {
  assert.equal(dateOnly('2026-02-30'), null);
  assert.equal(dateOnly('not-a-date'), null);
  assert.equal(dateOnly('2026-11-29').toISOString(), '2026-11-29T00:00:00.000Z');
});
test('weekly detail uses clipped Monday–Sunday weeks without inventing actual data', () => {
  const period = calendar.find(p => p.periodKey === '2026-10');
  const weeks = periodWeeks(period);
  assert.equal(weeks.length, 4); assert.deepEqual(weeks.at(-1), { startDate: '2026-10-26', endDate: '2026-11-01' });
  const cards = transformPeriodRangeToVenuesData([{ venueId: 'one', venueName: 'One', periodKey: '2026-10', fohTarget: 3, bohTarget: null }], [period], true);
  assert.equal(cards[0].fohChartPoints.length, 4);
  assert.ok(cards[0].fohChartPoints.every(p => p.target === 3 && p.val === null));
  assert.ok(cards[0].bohChartPoints.every(p => p.target === null));
});
test('cross-year mapping preserves month identity, missing targets and annual separation', () => {
  const periods = [calendar.find(p => p.periodKey === '2025-12'), calendar.find(p => p.periodKey === '2026-01')];
  const targets = [{ venueId: 'one', periodKey: '2025-12', fohTarget: 2 }, { venueId: 'one', periodKey: '2026-01', fohTarget: 4 }, { venueId: 'one', periodKey: '2026-FY', fohTarget: 99 }];
  const card = transformPeriodRangeToVenuesData(targets, periods)[0];
  assert.deepEqual(card.fohChartPoints.map(p => p.target), [2, 4]);
  assert.deepEqual(card.periodDetailsRows.map(p => p.periodKey), ['2025-12', '2026-01']);
  assert.equal(card.fohTargetAvg, null);
  assert.deepEqual(card.monthlyFinanceRows.map(row => row.shortName), ['December 2025', 'January 2026']);
});
