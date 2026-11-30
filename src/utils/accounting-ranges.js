// Date-only accounting boundaries are never converted through the browser's timezone.
const DAY = 86400000;
export function dateOnly(value) {
  const date = new Date(`${value}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}
export function periodLabel(period) {
  const date = dateOnly(`${period.periodKey}-01`);
  return `${period.monthName || date.toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' })} ${period.periodKey.slice(0, 4)}`;
}
export function displayDate(value) {
  return dateOnly(value).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}
export function periodWeeks(period) {
  const end = dateOnly(period.endDate).getTime();
  const weeks = [];
  for (let start = dateOnly(period.startDate).getTime(); start <= end;) {
    const weekday = new Date(start).getUTCDay();
    const last = Math.min(end, start + ((7 - weekday) % 7) * DAY);
    weeks.push({ startDate: new Date(start).toISOString().slice(0, 10), endDate: new Date(last).toISOString().slice(0, 10) });
    start = last + DAY;
  }
  return weeks;
}
