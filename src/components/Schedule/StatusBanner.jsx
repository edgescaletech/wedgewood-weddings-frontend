import React from 'react';

export default function StatusBanner({ totalEvents = 0 }) {
  return <div className="status-banner-strip">
    <span className="status-badge-published">Schedule preview</span>
    <span className="status-text-details">{totalEvents} events · Staffing coverage unavailable · ADP publication unconfirmed</span>
  </div>;
}
