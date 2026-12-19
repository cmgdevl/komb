const { chromium, devices } = require('playwright');
const OUT = __dirname + '/cards', URL = process.env.KOMB_URL || 'http://localhost:3000/';
(async () => {
  const b = await chromium.launch(); const phone = { ...devices['iPhone 13'] };
  const wait = (p, ms = 900) => p.waitForTimeout(ms);
  const shot = (p, n) => p.screenshot({ path: `${OUT}/${n}.png` });
  // 1. photos attached
  let c = await b.newContext(phone), p = await c.newPage(); await p.goto(URL); await wait(p);
  await p.getByTestId('sample-photo_sa02_proquinel').click(); await wait(p, 1500);
  await p.getByTestId('scan-photos').scrollIntoViewIfNeeded(); await wait(p, 500); await shot(p, '1-photos');
  // 2. stop via test case
  await p.getByTestId('fixture-cloned_c7_3316').scrollIntoViewIfNeeded(); await shot(p, '2a-testcase');
  await p.getByTestId('fixture-cloned_c7_3316').click(); await p.getByTestId('verdict-headline').waitFor(); await wait(p, 1500); await shot(p, '2b-stop');
  await p.getByTestId('finding').first().scrollIntoViewIfNeeded(); await wait(p, 500); await shot(p, '2c-findings');
  const rep = p.getByText('Copy pre-filled report').first(); await rep.scrollIntoViewIfNeeded(); await wait(p, 400);
  await c.grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => {}); await rep.click().catch(() => {}); await wait(p, 700); await shot(p, '2d-report');
  // 3. genuine
  await p.getByTestId('fixture-genuine_vitaferr').scrollIntoViewIfNeeded(); await p.getByTestId('fixture-genuine_vitaferr').click(); await wait(p, 1800); await shot(p, '3a-genuine');
  const mas = p.getByText(/SMS/).first(); if (await mas.count()) { await mas.scrollIntoViewIfNeeded(); await wait(p, 400); await shot(p, '3b-mas'); }
  await c.close();
  // 4. radar, three phones in Ilorin East
  for (let i = 1; i <= 3; i++) {
    c = await b.newContext(phone); p = await c.newPage(); await p.goto(URL); await wait(p);
    await p.getByTestId('lga-select').selectOption({ label: 'Ilorin East' });
    const runIt = async () => { await p.getByTestId('fixture-radar_suspect_batch').scrollIntoViewIfNeeded(); await p.getByTestId('fixture-radar_suspect_batch').click(); await p.getByTestId('verdict-headline').waitFor(); await wait(p, 1500); };
    await runIt();
    const f = p.getByTestId('finding').filter({ hasText: 'sightings' }).first();
    if (await f.count()) { await f.scrollIntoViewIfNeeded(); await wait(p, 400); }
    if (i === 1) { await shot(p, '4a-phone1'); await runIt(); if (await f.count()) { await f.scrollIntoViewIfNeeded(); await wait(p, 400); } await shot(p, '4b-phone1-repeat'); }
    if (i === 3) {
      await p.getByTestId('verdict-headline').scrollIntoViewIfNeeded(); await p.evaluate(() => window.scrollBy(0, -80)); await wait(p, 400); await shot(p, '4c-phone3-pause');
      await p.locator('#radar').scrollIntoViewIfNeeded(); await p.getByText('Refresh').first().click().catch(() => {}); await wait(p, 1200);
      await p.locator('#radar').screenshot({ path: `${OUT}/4d-radar.png` });
    }
    await c.close();
  }
  // 5. offline typed check
  c = await b.newContext(phone); p = await c.newPage(); await p.goto(URL); await wait(p, 1500);
  await c.setOffline(true); await wait(p, 800);
  await p.getByText('Enter pack details manually').first().click(); await wait(p, 500);
  await p.getByPlaceholder('Product name').last().fill('Amoxiclan 625mg Tablets');
  await p.getByPlaceholder(/NAFDAC reg no \(e\.g/).fill('C7-5630');
  await p.getByPlaceholder(/Batch no \(e\.g/).fill('OK3N');
  await p.getByPlaceholder(/Batch no \(e\.g/).scrollIntoViewIfNeeded(); await wait(p, 300); await shot(p, '5a-typed');
  await p.getByText('Check against NAFDAC rules').first().click(); await p.getByTestId('verdict-headline').waitFor(); await wait(p, 1500); await shot(p, '5b-offline-stop');
  console.log('offline headline:', await p.getByTestId('verdict-headline').innerText());
  await b.close();
})();
