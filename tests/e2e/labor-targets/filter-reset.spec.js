import { test, expect } from '@playwright/test';
import { combinedReport } from '../../fixtures/accounting-calendar.js';

const west = { venueId:'west-a',venueName:'West demo venue',region:'West',periodKey:'2026-09',fohTarget:2.5,bohTarget:4 };
const east = { venueId:'east-a',venueName:'East demo venue',region:'East',periodKey:'2026-10',fohTarget:2.6,bohTarget:4.1 };
const westOther = { ...east,venueId:'west-b',venueName:'Other West venue',region:'West' };
async function setup(page, handler) {
  await page.clock.setFixedTime(new Date('2026-11-29T20:00:00Z'));
  await page.route(url=>/^\/(auth|api)\//.test(url.pathname),async route=>{
    const url=new URL(route.request().url());
    if(url.pathname==='/api/labor-goals/targets')return handler(route,url);
    const data={
      '/auth/me':{id:'admin',email:'admin@example.test',isActive:true},
      '/auth/access':{global:{roles:['Admin'],permissions:['labor_goals.manage']},venues:{}},
      // Registry availability must not keep a target filter alive in an empty range.
      '/api/venues':{venues:[west,east,westOther].map(v=>({id:v.venueId,name:v.venueName,region:v.region}))},
    };
    if(!(url.pathname in data))throw new Error(`Unexpected request ${url.pathname}`);
    await route.fulfill({json:data[url.pathname]});
  });
  await page.goto('/admin/labor-targets');
  await expect(page.getByRole('heading',{name:'West demo venue',exact:true})).toBeVisible();
  await page.getByLabel('Region',{exact:true}).selectOption('West');
  await page.getByLabel('Venue',{exact:true}).selectOption('west-a');
}

test('unavailable region and venue reset after switching ranges, revealing other targets',async({page})=>{
  await setup(page,async(route,url)=>route.fulfill({json:combinedReport(url,{targetRows:url.searchParams.get('preset')==='last1'?[east]:[west,east]})}));
  await page.getByRole('button',{name:'Last month',exact:true}).click();
  await expect(page.getByRole('heading',{name:'East demo venue',exact:true})).toBeVisible();
  await expect(page.getByLabel('Region',{exact:true})).toHaveValue('All regions');
  await expect(page.getByLabel('Venue',{exact:true})).toHaveValue('all');
  await expect(page.locator('.region-heading')).toHaveText('All regions');
  await expect(page.getByLabel('Region',{exact:true}).locator('option')).toHaveText(['All regions','East']);
});

test('only an unavailable venue resets when the region is still present',async({page})=>{
  await setup(page,async(route,url)=>route.fulfill({json:combinedReport(url,{targetRows:url.searchParams.get('preset')==='last1'?[westOther,east]:[west,westOther,east]})}));
  await page.getByRole('button',{name:'Last month',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Other West venue',exact:true})).toBeVisible();
  await expect(page.getByLabel('Region',{exact:true})).toHaveValue('West');
  await expect(page.getByLabel('Venue',{exact:true})).toHaveValue('all');
});

test('valid filters survive loading and failures, then reset only after a successful empty response',async({page})=>{
  let release,started;const requestStarted=new Promise(resolve=>{started=resolve;});let fail=true;
  await setup(page,async(route,url)=>{
    if(url.searchParams.get('preset')==='last1') {
      if(fail) {started();await new Promise(resolve=>{release=resolve;});return route.fulfill({status:503,json:{error:'Temporary failure'}});}
      return route.fulfill({json:combinedReport(url,{targetRows:[]})});
    }
    return route.fulfill({json:combinedReport(url,{targetRows:[west,east]})});
  });
  await page.getByRole('button',{name:'Last 3 months',exact:true}).click();
  await expect(page.getByRole('heading',{name:'West demo venue',exact:true})).toBeVisible();
  await expect(page.getByLabel('Region',{exact:true})).toHaveValue('West');
  await expect(page.getByLabel('Venue',{exact:true})).toHaveValue('west-a');
  await page.getByRole('button',{name:'Last month',exact:true}).click();await requestStarted;
  await expect(page.getByLabel('Region',{exact:true})).toHaveValue('West');
  await expect(page.getByLabel('Venue',{exact:true})).toHaveValue('west-a');
  release();await expect(page.getByRole('alert')).toContainText('Temporary failure');
  await expect(page.getByLabel('Region',{exact:true})).toHaveValue('West');
  await expect(page.getByLabel('Venue',{exact:true})).toHaveValue('west-a');
  fail=false;await page.getByRole('button',{name:'Retry',exact:true}).click();
  await expect(page.getByText('No labor targets available',{exact:false})).toBeVisible();
  await expect(page.getByLabel('Region',{exact:true})).toHaveValue('All regions');
  await expect(page.getByLabel('Venue',{exact:true})).toHaveValue('all');
  await expect(page.getByLabel('Region',{exact:true}).locator('option')).toHaveText(['All regions']);
});

test('an obsolete range response cannot reset a newer valid filter',async({page})=>{
  await page.addInitScript(()=>{
    const original=window.fetch.bind(window);
    window.fetch=(input,options={})=>{
      if(String(input).includes('/api/labor-goals/targets')){const {signal,...rest}=options;return original(input,rest);}
      return original(input,options);
    };
  });
  let release,started;const oldStarted=new Promise(resolve=>{started=resolve;});
  await setup(page,async(route,url)=>{
    const preset=url.searchParams.get('preset');
    if(preset==='last3'){started();await new Promise(resolve=>{release=resolve;});}
    return route.fulfill({json:combinedReport(url,{targetRows:preset==='last1'?[east]:[west]})});
  });
  await page.getByRole('button',{name:'Last 3 months',exact:true}).click();await oldStarted;
  await page.getByRole('button',{name:'Last month',exact:true}).click();
  await expect(page.getByRole('heading',{name:'East demo venue',exact:true})).toBeVisible();
  await page.getByLabel('Region',{exact:true}).selectOption('East');
  await page.getByLabel('Venue',{exact:true}).selectOption('east-a');
  const done=page.waitForResponse(response=>response.url().includes('preset=last3'));
  release();await done;
  await expect(page.getByRole('heading',{name:'East demo venue',exact:true})).toBeVisible();
  await expect(page.getByLabel('Region',{exact:true})).toHaveValue('East');
  await expect(page.getByLabel('Venue',{exact:true})).toHaveValue('east-a');
});
