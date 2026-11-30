import { test, expect } from '@playwright/test';
import { accountingCalendar, combinedReport } from '../../fixtures/accounting-calendar.js';

const target = (key, name = 'Live target venue') => ({ venueId: 'test-venue', venueName: name, periodKey: key, fohTarget: 2.5, bohTarget: 4.1, region: 'West' });
async function setup(page, handlers = {}) {
  await page.clock.setFixedTime(new Date('2026-11-29T20:00:00Z'));
  await page.route(url => /^\/(auth|api)\//.test(url.pathname), async route => {
    const url = new URL(route.request().url());
    if (handlers[url.pathname]) return handlers[url.pathname](route, url);
    const responses = {
      '/auth/me': { id: 'range-admin', email: 'admin@example.test', isActive: true },
      '/auth/access': { global: { roles: ['Admin'], permissions: ['labor_goals.manage'] }, venues: {} },
      '/api/venues': { venues: [] },
      '/api/labor-goals/targets': combinedReport(url),
    };
    if (!(url.pathname in responses)) throw new Error(`Unexpected request ${url.pathname}`);
    await route.fulfill({ json: responses[url.pathname] });
  });
}
async function customCrossYear(page) {
  await page.getByRole('button', { name: 'Custom Date Range', exact: true }).click();
  await page.getByRole('button', { name: 'Through next year', exact: true }).click();
  await page.getByRole('button', { name: 'Through Feb 2027', exact: true }).click();
  await page.getByRole('button', { name: 'From next year', exact: true }).click();
  await page.getByRole('button', { name: 'From Nov 2026', exact: true }).click();
}

test('presets use completed uploaded periods and custom selection crosses years', async ({ page }) => {
  const queries = [];
  await setup(page, { '/api/labor-goals/targets': async (route, url) => {
    queries.push(url.searchParams.toString());
    await route.fulfill({ json: combinedReport(url) });
  } });
  await page.goto('/admin/labor-targets');
  await expect(page.locator('.venue-card')).toHaveCount(1);
  expect(queries).toEqual(['preset=last12']);
  await expect(page.getByRole('button', { name: '2026', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Last 3 months', exact: true }).click();
  await expect.poll(() => queries.at(-1)).toBe('preset=last3');
  await expect(page.locator('.venue-card .period-details-table tbody tr')).toHaveCount(3);
  await page.getByRole('button', { name: 'Last month', exact: true }).click();
  await expect.poll(() => queries.at(-1)).toBe('preset=last1');
  await expect(page.locator('.region-meta-sub')).toContainText('Oct 5, 2026');
  await expect(page.locator('.region-meta-sub')).toContainText('Nov 1, 2026');
  await expect(page.locator('.venue-card svg').first()).toContainText('Oct 26, 2026 – Nov 1, 2026');
  // Switch back to 12 months to restore the initial default custom range.
  await page.getByRole('button', { name: 'Last 12 months', exact: true }).click();
  await customCrossYear(page);
  await expect.poll(() => queries.at(-1)).toBe('fromPeriod=2026-11&throughPeriod=2027-02');
  await expect(page.getByRole('status').filter({ hasText: 'in-progress or future' })).toBeVisible();
  await expect(page.locator('.venue-card')).toHaveCount(1);
});

test('upload completion refreshes CURRENT range instead of the range captured at upload start', async ({ page }) => {
  let finishUpload, started;
  const uploadStarted = new Promise(resolve => { started = resolve; });
  const queries = [];
  await setup(page, {
    '/api/labor-goals/targets': async (route, url) => {
      const response = combinedReport(url);
      queries.push(url.searchParams.toString());
      response.targets = [target(response.fromPeriod, response.fromPeriod === '2026-11' ? 'Current range venue' : 'Old range venue')];
      await route.fulfill({ json: response });
    },
    '/api/admin/labor-goals/upload': async route => {
      started(); await new Promise(resolve => { finishUpload = resolve; });
      await route.fulfill({ json: { imported: 1, updated: 0, skipped: 0, errors: [] } });
    },
  });
  await page.goto('/admin/labor-targets');
  await expect(page.locator('.venue-card')).toHaveCount(1);
  await page.getByText('Paste CSV (Targets)', { exact: true }).click();
  await page.locator('textarea').fill('Venue,Month,FOH,BOH\nTest,2026-10,2.5,4.1');
  await page.getByRole('button', { name: 'Apply pasted CSV', exact: true }).click();
  await uploadStarted;
  await customCrossYear(page);
  await expect(page.getByRole('heading', { name: 'Current range venue', exact: true })).toBeVisible();
  const before = queries.length;
  finishUpload();
  await expect.poll(() => queries.length).toBeGreaterThan(before);
  expect(queries.slice(before)).toEqual(['fromPeriod=2026-11&throughPeriod=2027-02']);
  await expect(page.getByRole('heading', { name: 'Current range venue', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Old range venue', exact: true })).toHaveCount(0);
});

test('missing calendar blocks guessed ranges and reports insufficient history', async ({ page }) => {
  let calls = 0;
  await setup(page, {
    '/api/labor-goals/targets': async (route,url) => { calls++; await route.fulfill({ json: combinedReport(url, {calendar:accountingCalendar().filter(p=>p.periodKey>='2026-01'),targetRows:[]}) }); },
  });
  await page.goto('/admin/labor-targets');
  await expect(page.getByRole('alert')).toContainText('Only 10 completed accounting periods');
  expect(calls).toBe(1);
  await page.getByRole('button', { name: 'Last month', exact: true }).click();
  await expect(page.getByText('No labor targets available', { exact: false })).toBeVisible();
  expect(calls).toBe(2);
});

test('older target responses cannot replace a newly selected range', async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = (input, options = {}) => {
      if (String(input).includes('/api/labor-goals/targets')) { const { signal, ...rest } = options; return original(input, rest); }
      return original(input, options);
    };
  });
  let releaseOld, started;
  const oldStarted = new Promise(resolve => { started = resolve; });
  let requests = 0;
  await setup(page, { '/api/labor-goals/targets': async (route, url) => {
    const old = ++requests === 1;
    if (old) { started(); await new Promise(resolve => { releaseOld = resolve; }); }
    await route.fulfill({ json: combinedReport(url,{name:old?'Stale venue':'Latest venue'}) });
  } });
  await page.goto('/admin/labor-targets'); await oldStarted;
  await page.getByRole('button', { name: 'Last month', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Latest venue', exact: true })).toBeVisible();
  const response = page.waitForResponse(r => r.url().includes('preset=last12'));
  releaseOld(); await (await response).finished();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await expect(page.getByRole('heading', { name: 'Latest venue', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Stale venue', exact: true })).toHaveCount(0);
});

test('a newly completed period becomes available after reporting midnight without reloading the page', async ({ page }) => {
  const queries = [];
  await setup(page, { '/api/labor-goals/targets': async (route, url) => {
    const asOfDate=queries.length < 2 ? '2026-11-29' : '2026-11-30';
    const response=combinedReport(url,{asOfDate,refreshAfterSeconds:60});
    queries.push(response.throughPeriod);
    await route.fulfill({json:response});
  } });
  await page.clock.install({ time: new Date('2026-11-30T07:59:59Z') });
  await page.goto('/admin/labor-targets');
  await page.getByRole('button', { name: 'Last month', exact: true }).click();
  await expect.poll(() => queries.at(-1)).toBe('2026-10');
  await page.clock.runFor(61_000);
  await expect.poll(() => queries.at(-1)).toBe('2026-11');
  await expect(page.locator('.region-meta-sub')).toContainText('November 2026');
});

test('venue Goals page retains its year selector and year-based request', async ({ page }) => {
  const years = [];
  await setup(page, {
    '/auth/access': route => route.fulfill({ json: { global: { roles: ['Admin'], permissions: ['labor_goals.manage', 'labor_goals.view'] }, venues: { 'test-venue': { roles: [], permissions: ['labor_goals.view'] } } } }),
    '/api/labor-goals/targets': async (route, url) => {
      years.push(url.searchParams.get('year'));
      expect(url.searchParams.has('fromPeriod')).toBe(false);
      await route.fulfill({ json: { year:Number(url.searchParams.get('year')), venue:{id:'test-venue',name:'Live target venue',timezone:'America/Los_Angeles'},availableYears:[2026,2027],plans:[],targets: [target(`${url.searchParams.get('year')}-01`)] } });
    },
  });
  await page.goto('/goals?venueId=test-venue');
  await expect(page.getByLabel('Year', { exact: true })).toHaveValue('2026');
  await expect.poll(() => years.at(-1)).toBe('2026');
  await page.getByLabel('Year', { exact: true }).selectOption('2027');
  await expect.poll(() => years.at(-1)).toBe('2027');
});


test('annual upload errors are visible, retryable, and existing years are protected', async ({ page }) => {
  let uploads = 0;
  await setup(page, {
    '/api/admin/labor-goals/upload': async route => {
      uploads++;
      if (uploads === 1) return route.fulfill({status:422,json:{error:'Upload rejected. No data was saved.',errors:['line 8: FOH must be a positive number'],imported:0}});
      if (uploads === 2) return route.fulfill({json:{imported:12,updated:0,skipped:0,errors:[]}});
      return route.fulfill({status:409,json:{error:'This year has already been imported.'}});
    },
  });
  await page.goto('/admin/labor-targets');
  await expect(page.getByText('Import one complete year. Successful imports cannot be changed.', {exact:true})).toBeVisible();
  await page.getByText('Paste CSV (Targets)', {exact:true}).click();
  await page.locator('textarea').fill('Venue,Month,FOH,BOH\nTest,2027-01,abc,4');
  await page.getByRole('button',{name:'Apply pasted CSV',exact:true}).click();
  await expect(page.getByRole('alert').filter({hasText:'line 8'})).toBeVisible();
  await page.locator('textarea').fill('Venue,Month,FOH,BOH\nTest,2027-01,2.5,4');
  await page.getByRole('button',{name:'Apply pasted CSV',exact:true}).click();
  await expect(page.getByText('✓ Import complete',{exact:true})).toBeVisible();
  await expect(page.getByText('line 8: FOH must be a positive number',{exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Apply pasted CSV',exact:true}).click();
  await expect(page.getByText('This year has already been imported.',{exact:true})).toBeVisible();
  await expect(page.getByText('✓ Import complete',{exact:true})).toHaveCount(0);
});
