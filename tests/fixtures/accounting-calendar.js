// Synthetic, contiguous 4/5-week calendar; never used as production fallback.
export function accountingCalendar() {
  let day = new Date('2025-11-03T00:00:00Z');
  const weeks = [4, 4, 5, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4, 5, 4, 4];
  return weeks.map((count, index) => {
    const month = new Date(Date.UTC(2025, 10 + index, 1));
    const periodKey = month.toISOString().slice(0, 7);
    const startDate = day.toISOString().slice(0, 10);
    day = new Date(day.getTime() + count * 7 * 86400000);
    return { year: Number(periodKey.slice(0, 4)), periodKey, periodNumber: month.getUTCMonth() + 1,
      monthName: month.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' }),
      startDate, endDate: new Date(day.getTime() - 86400000).toISOString().slice(0, 10), weeksCount: count };
  });
}

// Mock server response for browser tests; production selection lives in Go.
export function combinedReport(url, { calendar = accountingCalendar(), asOfDate = '2026-11-29', targetRows, name = 'Live target venue', refreshAfterSeconds = 3600 } = {}) {
  const preset = url.searchParams.get('preset') || '';
  const from = url.searchParams.get('fromPeriod'), through = url.searchParams.get('throughPeriod');
  const count = { last1: 1, last3: 3, last12: 12 }[preset];
  const completed = calendar.filter(p => p.endDate < asOfDate);
  const selected = count ? completed.slice(-count) : calendar.filter(p => p.periodKey >= from && p.periodKey <= through);
  const selectionError = !calendar.length ? 'No accounting periods available. Upload the accounting calendar first.'
    : count && completed.length < count ? `Only ${completed.length} completed accounting periods available; this view needs ${count}. Upload the missing accounting periods or choose a shorter range.` : '';
  const periods = selectionError ? [] : selected;
  return { availablePeriods: calendar, periods, reportingTimezone: 'America/Los_Angeles', asOfDate, refreshAfterSeconds, selectionError, preset,
    fromPeriod: periods[0]?.periodKey || '', throughPeriod: periods.at(-1)?.periodKey || '',
    targets: selectionError ? [] : targetRows ?? (periods.length ? [{ venueId: 'test-venue', venueName: name, region: 'West', periodKey: periods[0].periodKey, fohTarget: 2.5, bohTarget: 4.1 }] : []),
  };
}
