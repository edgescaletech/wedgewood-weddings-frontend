import { test, expect } from '@playwright/test';
function response(year=2026) {
  const metric={targetLe:2.5,currentLe:null,budgetHours:100,scheduledHours:null,remainingHours:null,totalGuests:250,totalEvents:2,eventsWithStaffing:null};
  return {year,venue:{id:'a',name:'Colby Falls',timezone:'America/Los_Angeles'},availableYears:[2026,2027,2028],targets:[],plans:[
    {period:{periodKey:`${year}-01`,monthName:'January',startDate:`${year}-01-01`,endDate:`${year}-02-01`,daysCount:32,weeksCount:4.6},foh:metric,boh:{...metric,targetLe:null,budgetHours:null}},
  ]};
}
async function setup(page,handler) {
  await page.clock.setFixedTime(new Date('2026-11-30T12:00:00Z'));
  await page.route(url=>/^\/(auth|api)\//.test(url.pathname),async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/labor-goals/targets')return handler(route,url);
    const data={
      '/auth/me':{id:'admin',email:'admin@example.test',isActive:true},
      '/auth/access':{global:{roles:[],permissions:[]},venues:{a:{roles:['General Manager'],permissions:['labor_goals.view','schedules.view']}}},
    };
    if(!(url.pathname in data))throw new Error(`Unexpected request ${url.pathname}`);
    await route.fulfill({json:data[url.pathname]});
  });
}
test('venue goals matches the plan layout using real inputs and working navigation',async({page},testInfo)=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));const requests=[];
  await setup(page,async(route,url)=>{requests.push(url.searchParams.toString());await route.fulfill({json:response(Number(url.searchParams.get('year')))});});
  await page.goto('/goals?venueId=a&week=2026-11-30');
  await expect(page.getByText('Colby Falls',{exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'2026 goals & scheduled hours'})).toBeVisible();
  expect(requests).toEqual(['year=2026&venueId=a&includePlans=true']);
  await expect(page.locator('.goals-table thead th')).toHaveText(['Accounting period','Dates','FOH goal','BOH goal','FOH plan','BOH plan']);
  await expect(page.locator('.goal-plan').first()).toContainText('— h scheduled / 100.00 h budget');
  await expect(page.locator('.goal-plan').nth(1)).toContainText('Budget unavailable');
  await expect(page.getByText('FOH actual',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Draft saved',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'View weeks for January'}).click();
  await expect(page.locator('.goal-week-links a').first()).toHaveAttribute('href',/venueId=a.*week=2025-12-29/);
  await page.getByRole('button',{name:'Accounting calendar',exact:true}).click();
  await expect(page.getByRole('region',{name:'Uploaded accounting calendar'})).toContainText('4.6 weeks');
  await page.getByLabel('Year',{exact:true}).selectOption('2028');
  await expect(page.getByRole('heading',{name:'2028 goals & scheduled hours'})).toBeVisible();
  await expect.poll(()=>requests.at(-1)).toBe('year=2028&venueId=a&includePlans=true');
  await expect(page.locator('.goals-table')).toContainText('Jan 1–Feb 1');
  await page.screenshot({path:testInfo.outputPath('venue-goals-desktop.png'),fullPage:true});
  await page.setViewportSize({width:390,height:844});
  await expect.poll(()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);
  expect(errors).toEqual([]);
});
test('a failed goals request clears previous numbers and allows retry without examples',async({page})=>{
  let calls=0;
  await setup(page,async(route,url)=>{
    if(++calls===1)return route.fulfill({status:503,json:{error:'Unavailable'}});
    return route.fulfill({json:{...response(Number(url.searchParams.get('year'))),plans:[]}});
  });
  await page.goto('/goals?venueId=a');
  await expect(page.getByRole('alert')).toContainText('Could not load goals');
  await expect(page.locator('.goals-table')).toHaveCount(0);
  await page.getByRole('button',{name:'Retry',exact:true}).click();
  await expect(page.getByRole('status')).toContainText('No accounting periods available');
  await expect(page.locator('.goals-table')).toHaveCount(0);
});

test('an obsolete year response cannot overwrite the selected year',async({page})=>{
  await page.addInitScript(()=>{
    const original=window.fetch.bind(window);
    window.fetch=(input,options={})=>{
      if(String(input).includes('/api/labor-goals/targets')){const {signal,...rest}=options;return original(input,rest);}
      return original(input,options);
    };
  });
  let release,started;
  const oldStarted=new Promise(resolve=>{started=resolve;});
  await setup(page,async(route,url)=>{
    const year=Number(url.searchParams.get('year'));
    if(year===2027){started();await new Promise(resolve=>{release=resolve;});}
    const data=response(year);
    if(year===2027)data.plans[0].foh.targetLe=77;
    await route.fulfill({json:data});
  });
  await page.goto('/goals?venueId=a');
  await expect(page.locator('.goals-table')).toBeVisible();
  await page.getByLabel('Year',{exact:true}).selectOption('2027');
  await oldStarted;
  await page.getByLabel('Year',{exact:true}).selectOption('2028');
  await expect(page.locator('.goals-table')).toBeVisible();
  const done=page.waitForResponse(url=>url.url().includes('year=2027'));
  release();await done;
  await expect(page.getByLabel('Year',{exact:true})).toHaveValue('2028');
  await expect(page.locator('.goals-table')).not.toContainText('77.00');
});
