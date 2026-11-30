import { test, expect } from '@playwright/test';

for (const canPublish of [true, false]) {
  test(`labor budgets use nullable data and preserve publish permission (${canPublish})`, async ({ page }) => {
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    const event={id:'event-a',name:'Live wedding',venueId:'venue-a',eventDate:'2026-12-02',guestCount:230,startTime:'16:00',endTime:'22:00'};
    const metric={targetLe:2.3,currentLe:null,budgetHours:100,scheduledHours:null,remainingHours:null,totalGuests:230,totalEvents:1,eventsWithStaffing:null};
    const missing={...metric,targetLe:null,budgetHours:null,totalGuests:null};
    await page.route(url=>/^\/(auth|api)\//.test(url.pathname),async route=>{
      const path=new URL(route.request().url()).pathname;
      const data={
        '/auth/me':{id:'user-a',email:'user@example.test',isActive:true},
        '/auth/access':{global:{roles:[],permissions:[]},venues:{'venue-a':{roles:['General Manager'],permissions:['schedules.view','schedules.edit','labor_goals.view',...(canPublish?['schedules.publish']:[])]}}},
        '/api/me/venues':[{id:'venue-a',name:'Live venue',timezone:'America/Los_Angeles'}],
        '/api/events':{events:[event]},
        '/api/events/event-a':event,
        '/api/labor-goals/summary':{includedEvents:[event],weekPlan:{label:'This week’s plan',dates:'Nov 30–Dec 6',foh:metric,boh:missing},monthPlan:{label:'This month · December',dates:'Nov 30–Dec 31',foh:metric,boh:missing}},
      };
      if (!(path in data)) throw new Error(`Unexpected API request ${path}`);
      await route.fulfill({json:data[path]});
    });
    await page.goto('/staffing?week=2026-11-30&venueId=venue-a');
    const publish=page.locator('#btn-publish-adp');
    if(canPublish) await expect(publish).toBeEnabled();else await expect(publish).toBeDisabled();
    await expect(publish).toContainText('connection pending');
    await expect(page.getByText('Schedule synced to ADP',{exact:true})).toHaveCount(0);
    await expect(page.getByText('Draft saved',{exact:true})).toHaveCount(0);
    await page.locator('.labor-goals-toggle').click();
    const goals=page.locator('.labor-goals-accordion');
    await expect(goals).toContainText('100.00 h budget');
    await expect(goals).toContainText('— / 2.30');
    await expect(goals).toContainText('— / —');
    await expect(goals).toContainText('Guest count unavailable');
    await expect(goals).toContainText('Scheduled hours unavailable');
    await expect(goals).not.toContainText('315');
    await goals.getByRole('button', {name:/Included events/}).click();
    await expect(goals.locator('#labor-included-events')).toContainText('Dec 2, 2026 · Live wedding · 230 guests');
    await goals.getByRole('button', {name:/Included events/}).click();
    await expect(goals.locator('#labor-included-events')).toHaveCount(0);
    await expect(page.locator('.status-banner-strip')).toContainText('Staffing coverage unavailable');
    await expect(page.locator('#week-ribbon-container')).not.toContainText('5 hours');
    expect(errors).toEqual([]);
  });
}
