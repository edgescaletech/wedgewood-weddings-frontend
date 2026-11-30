import React, { useState, useEffect } from 'react';
import { API_BASE_URL as apiBase } from '../config.js';
import { useAuth } from '../context/AuthContext.jsx';
import AppHeader from '../components/Header/AppHeader.jsx';
import { dateOnly, periodWeeks } from '../utils/accounting-ranges.js';
import styles from './goals.css?inline';
export { styles };

const number = value => typeof value === 'number' && Number.isFinite(value) ? value.toFixed(2) : '—';
const dateLabel = value => dateOnly(value)?.toLocaleDateString('en-US', { month:'short', day:'numeric', timeZone:'UTC' }) || 'Unavailable';
function monday(value) {
  const date=dateOnly(value); date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));return date.toISOString().slice(0,10);
}
function Plan({ metric }) {
  return <div className="goal-plan">
    <div>— h scheduled / {number(metric.budgetHours)} h budget</div>
    {metric.budgetHours == null && <div>Budget unavailable</div>}
    <div className="plan-detail">{metric.totalGuests == null ? 'Guest count unavailable' : `${metric.totalGuests} guests`} · {metric.totalEvents ?? '—'} events</div>
    <div className="plan-detail">LE unavailable · Staffing coverage unavailable</div>
  </div>;
}

export default function GoalsPage() {
  const { hasVenuePermission, loading:accessLoading, accessError } = useAuth();
  const params=new URLSearchParams(window.location.search);
  const venueId=params.get('venueId') || '';
  const initialYear=params.get('year');
  const [selectedYear,setSelectedYear]=useState(/^\d{4}$/.test(initialYear || '') ? initialYear : String(new Date().getFullYear()));
  const [report,setReport]=useState(null);
  const [catalog,setCatalog]=useState(null);
  const [revision,setRevision]=useState(0);
  const [calendarOpen,setCalendarOpen]=useState(false);
  const [expanded,setExpanded]=useState({});
  const canViewGoals=hasVenuePermission(venueId,'labor_goals.view');
  const key=`${venueId}/${selectedYear}`;
  const current=report?.key===key ? report : null;
  const data=current?.data;
  const plans=data?.plans || [];
  const currentCatalog=catalog?.venueId===venueId ? catalog : null;
  const years=[...new Set([Number(selectedYear),...(currentCatalog?.years || [])])].sort((a,b)=>a-b);
  const scheduleURL=(week=params.get('week'))=>{
    const query=new URLSearchParams({venueId});if(week)query.set('week',week);
    const eventId=params.get('eventId');if(eventId)query.set('eventId',eventId);
    return `/staffing?${query}`;
  };

  useEffect(()=>{
    if(!canViewGoals || !venueId)return;
    const controller=new AbortController();
    setReport({key,loading:true});
    async function load(){
      try {
        const query=new URLSearchParams({year:selectedYear,venueId,includePlans:'true'});
        const response=await fetch(`${apiBase}/api/labor-goals/targets?${query}`,{credentials:'include',signal:controller.signal});
        if(controller.signal.aborted)return;
        if(response.status===401){window.location.replace('/login');return;}
        const body=await response.json();
        if(!response.ok)throw new Error(response.status===403 ? 'You do not have permission to view goals for this venue.' : 'Could not load goals and budgets. Please try again.');
        if(!Array.isArray(body.plans)||!body.plans.every(plan=>plan?.foh && plan?.boh && dateOnly(plan.period?.startDate) && dateOnly(plan.period?.endDate))||!Array.isArray(body.availableYears)||!body.availableYears.every(Number.isInteger)||body.venue?.id!==venueId||body.year!==Number(selectedYear))throw new Error('Could not load goals and budgets. Please try again.');
        if(!controller.signal.aborted){setReport({key,data:body});setCatalog({venueId,venue:body.venue,years:body.availableYears});}
      }catch(error){if(!controller.signal.aborted)setReport({key,error:error.message || 'Could not load goals and budgets. Please try again.'});}
    }
    load();return()=>controller.abort();
  },[venueId,selectedYear,canViewGoals,key,revision]);

  if(accessLoading)return <main role="status">Checking access…</main>;
  if(accessError)return <main role="alert">Unable to check your access. Reload the page to try again.</main>;
  if(!venueId)return <main role="alert">Select a venue from the schedule to view its goals.</main>;
  if(!canViewGoals)return <main role="alert">You do not have permission to view goals for this venue.</main>;

  return <div className="goals-page">
    <AppHeader currentVenue={currentCatalog?.venue || {id:venueId,name:'Venue details unavailable'}} isBeoView onBackToSchedule={()=>window.location.assign(scheduleURL())}/>
    <div className="goals-workspace">
      <nav className="goals-nav" aria-label="Schedule sections">
        <a href={scheduleURL()}>Schedule</a>
        <span aria-current="page">Goals &amp; budgets</span>
        <button onClick={()=>window.alert('Help, history & sync documentation is not connected yet.')}>Help, history &amp; sync</button>
        <button onClick={()=>window.alert('Prototype controls use demonstration data only.')}>Prototype controls</button>
      </nav>
      <main className="goals-container">
        <div className="goals-header-row"><h1>Goals &amp; budgets</h1><a href={scheduleURL()}>‹ Back to schedule</a></div>
        <h2>{selectedYear} goals &amp; scheduled hours</h2>
        <div className="year-selector-wrap">
          <label htmlFor="year-select">Year<select aria-label="Year" id="year-select" value={selectedYear} onChange={event=>{setSelectedYear(event.target.value);setExpanded({});}}>
            {years.map(year=><option key={year} value={year}>{year}</option>)}
          </select></label>
          <button className="accounting-link" aria-expanded={calendarOpen} onClick={()=>setCalendarOpen(!calendarOpen)}>Accounting calendar</button>
        </div>
        <p className="description-text">Goals use imported Finance targets and the uploaded accounting calendar. Budget hours use synced guest counts divided by each department’s goal. Scheduled hours, planned efficiency, staffing coverage, and actual worked results are unavailable until verified staffing data is connected.</p>
        {current?.error && <div role="alert">{current.error} <button onClick={()=>setRevision(value=>value+1)}>Retry</button></div>}
        {(!current || current.loading) && <p role="status">Loading goals and budgets…</p>}
        {data && plans.length===0 && <p role="status">No accounting periods available for {selectedYear}. Upload the accounting calendar to view this year.</p>}
        {calendarOpen && data && <section className="accounting-calendar-panel" aria-label="Uploaded accounting calendar">
          <h3>Accounting calendar · {selectedYear}</h3>
          <ul>{plans.map(({period})=><li key={period.periodKey}>{period.monthName}: {dateLabel(period.startDate)}–{dateLabel(period.endDate)} · {period.daysCount} days · {period.weeksCount} weeks</li>)}</ul>
        </section>}
        {data && plans.length>0 && <div className="goals-table-wrap"><table className="goals-table">
          <thead><tr>{['Accounting period','Dates','FOH goal','BOH goal','FOH plan','BOH plan'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{plans.map(({period,foh,boh})=><React.Fragment key={period.periodKey}>
            <tr>
              <th scope="row"><span className="month-title">{period.monthName}</span><button className="view-weeks-link" aria-expanded={!!expanded[period.periodKey]} onClick={()=>setExpanded(value=>({...value,[period.periodKey]:!value[period.periodKey]}))}>View weeks<span className="goals-sr-only"> for {period.monthName}</span></button></th>
              <td>{dateLabel(period.startDate)}–{dateLabel(period.endDate)}</td>
              <td>{number(foh.targetLe)}</td><td>{number(boh.targetLe)}</td>
              <td><Plan metric={foh}/></td><td><Plan metric={boh}/></td>
            </tr>
            {expanded[period.periodKey] && <tr><td colSpan="6"><ul className="goal-week-links">{periodWeeks(period).map(week=><li key={week.startDate}><a href={scheduleURL(monday(week.startDate))}>{dateLabel(week.startDate)}–{dateLabel(week.endDate)} · Open schedule</a></li>)}</ul></td></tr>}
          </React.Fragment>)}</tbody>
        </table></div>}
      </main>
    </div>
  </div>;
}
