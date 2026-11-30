import React, { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { API_BASE_URL as apiBase } from '../../config.js';

export default function LaborGoalsAccordion({
  venueId = '',
  eventId = '',
  weekStart = '2026-11-23',
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [showEvents, setShowEvents] = useState(false);
  const [summary, setSummary] = useState(null);
  const { hasVenuePermission } = useAuth();
  const canCompareGoals = hasVenuePermission(venueId, 'labor_goals.view');

  useEffect(() => {
    if (!isOpen || !canCompareGoals) return;
    const controller = new AbortController();

    async function loadSummary() {
      try {
        const query = new URLSearchParams({ venueId, week: weekStart });
        const response = await fetch(`${apiBase}/api/labor-goals/summary?${query}`, {
          credentials: 'include',
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) {
          window.location.replace('/login');
          return;
        }
        if (response.status === 403) {
          setSummary({ venueId, weekStart, error: 'You do not have access to Labor goals for this venue.' });
          return;
        }
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const data = await response.json();
        if (!data?.weekPlan || !data.monthPlan) {
          throw new Error('Missing Labor plans');
        }
        if (!controller.signal.aborted) setSummary({ venueId, weekStart, data });
      } catch {
        if (!controller.signal.aborted) {
          setSummary({ venueId, weekStart, error: 'Could not load Labor goals. Close and reopen to try again.' });
        }
      }
    }

    loadSummary();
    return () => controller.abort();
  }, [isOpen, venueId, weekStart, canCompareGoals]);

  if (!canCompareGoals) return null;

  const currentSummary = summary?.venueId === venueId && summary.weekStart === weekStart ? summary : null;
  const { weekPlan, monthPlan, includedEvents } = currentSummary?.data ?? {};


  return (
    <section className="labor-goals-accordion">
      <button
        type="button"
        className="labor-goals-toggle"
        onClick={() => {
          setSummary(null);
          setIsOpen(!isOpen);
        }}
        aria-expanded={isOpen}
      >
        <span className={`accordion-caret ${isOpen ? 'open' : ''}`}>▶</span>
        <span className="accordion-title">Labor goals</span>
      </button>

      {isOpen && currentSummary?.error && (
        <p className="labor-plan-strip-inner" role="alert">{currentSummary.error}</p>
      )}
      {isOpen && !currentSummary && (
        <p className="labor-plan-strip-inner" role="status">Loading Labor goals…</p>
      )}
      {isOpen && weekPlan && monthPlan && (
        <div className="labor-plan-strip-inner">
          <div className="labor-goals-top-link">
            <a
              href={`/goals?eventId=${encodeURIComponent(eventId)}&week=${encodeURIComponent(weekStart)}&venueId=${encodeURIComponent(venueId)}`}
              className="goals-budget-link"
              id="link-goals-budgets"
            >
              Goals & budgets
            </a>
          </div>

          {[weekPlan, monthPlan].map((plan, index) => (
            <div className={`labor-plan-row ${index ? 'monthly-row' : ''}`} key={index}>
              <div className="labor-plan-left">
                <h3 className="labor-plan-heading">{plan.label}</h3>
                <span className="labor-plan-sub">{plan.dates}</span>
              </div>
              <div className="labor-metrics-container">
                {['foh', 'boh'].map(dept => {
                  const metric = plan[dept];
                  return <div className="labor-metric-card" key={dept}>
                    <div className="metric-header-line">
                      <span className="metric-cat-name">{dept.toUpperCase()} LE</span>
                      <span className="metric-target-ratio">
                        {number(metric.currentLe)} / {number(metric.targetLe)} <small>target</small>
                      </span>
                    </div>
                    <div className="metric-remaining-stat">
                      <strong>{number(metric.budgetHours)} h</strong> budget
                    </div>
                    <div className="metric-scheduled-detail">
                      {metric.totalGuests == null ? 'Guest count unavailable' : `${metric.totalGuests} guests`} · {metric.totalEvents == null ? 'Event count unavailable' : `${metric.totalEvents} events`}
                    </div>
                    <div className="metric-scheduled-detail">
                      Scheduled hours unavailable · Remaining hours unavailable · Staffing coverage unavailable
                    </div>
                  </div>;
                })}
              </div>
            </div>
          ))}

          {/* Included events collapsible link */}
          <div className="included-events-line">
            <button
              type="button"
              className="btn-included-events"
              onClick={() => setShowEvents(!showEvents)}
              aria-expanded={showEvents}
              aria-controls="labor-included-events"
            >
              <span className={`accordion-caret ${showEvents ? 'open' : ''}`}>▶</span> Included events · {monthPlan.foh.totalEvents ?? '—'}
            </button>
            {showEvents && <div id="labor-included-events">
              {!Array.isArray(includedEvents) || monthPlan.foh.totalEvents == null
                ? <p>Included events unavailable.</p>
                : includedEvents.length === 0
                  ? <p>No events in this accounting period.</p>
                  : <ul>{includedEvents.map(event => <li key={event.id}>
                      {eventDate(event.eventDate)} · {event.name || 'Event name unavailable'} · {event.guestCount == null ? 'Guest count unavailable' : `${event.guestCount} guests`}
                    </li>)}</ul>}
              <p className="metric-scheduled-detail">Budget includes all listed events. Missing guest counts or targets make the budget unavailable. Staffing metrics require verified scheduled hours.</p>
            </div>}
          </div>
        </div>
      )}
    </section>
  );
}

function number(value) { return typeof value === "number" && Number.isFinite(value) ? value.toFixed(2) : "—"; }

function eventDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}
