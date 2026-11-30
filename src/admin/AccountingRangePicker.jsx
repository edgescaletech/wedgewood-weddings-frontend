import React, { useEffect, useState } from 'react';
import { MONTH_SHORT } from '../utils/goals-transform.js';
import { periodLabel } from '../utils/accounting-ranges.js';

function MonthPicker({ label, value, periods, today, onChange }) {
  const [year, setYear] = useState(() => Number(value.slice(0, 4)) || null);
  useEffect(() => { if (value) setYear(Number(value.slice(0, 4))); }, [value]);
  const years = [...new Set(periods.map(period => Number(period.periodKey.slice(0, 4))))].sort((a, b) => a - b);
  const currentYear = year || years[0];
  const index = years.indexOf(currentYear);
  const selected = periods.find(period => period.periodKey === value);
  const months = new Map(periods.filter(period => Number(period.periodKey.slice(0, 4)) === currentYear).map(period => [Number(period.periodKey.slice(5)), period]));
  return <fieldset className="accounting-month-picker">
    <legend>{label} <strong>{selected ? periodLabel(selected) : 'Choose accounting month'}</strong></legend>
    <div className="accounting-year-nav">
      <button type="button" aria-label={`${label} previous year`} disabled={index <= 0} onClick={() => setYear(years[index - 1])}>‹</button>
      <strong>{currentYear || 'No calendar'}</strong>
      <button type="button" aria-label={`${label} next year`} disabled={index < 0 || index >= years.length - 1} onClick={() => setYear(years[index + 1])}>›</button>
    </div>
    <div className="accounting-month-grid">
      {MONTH_SHORT.map((month, i) => {
        const period = months.get(i + 1);
        const inRange = period?.periodKey === value;
        return <button key={month} type="button" disabled={!period} aria-label={`${label} ${month} ${currentYear}`} aria-pressed={inRange}
          title={!period ? 'Accounting period not uploaded' : `${period.startDate} – ${period.endDate}${period.endDate >= today ? ' · In progress or future' : ''}`}
          onClick={() => onChange(period.periodKey)}>{month}</button>;
      })}
    </div>
  </fieldset>;
}

export default function AccountingRangePicker({ periods, from, through, today, onFrom, onThrough }) {
  return <section className="accounting-range-pickers" aria-label="Custom accounting range">
    <MonthPicker label="From" value={from} periods={periods} today={today} onChange={onFrom} />
    <MonthPicker label="Through" value={through} periods={periods} today={today} onChange={onThrough} />
  </section>;
}
