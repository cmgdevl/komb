const { chromium } = require('playwright');
const N = 'Sample data. No API key in this recording, so the checks run from the instant test cases: the same rules, without the photo step.';
const F = [
 ['1-photos', 'Two photos', 'Proquinel front + back', 'Sample pack SA-02, both sides attached.', ''],
 ['2b-stop', 'Code decides', 'Stop: do not take', 'C7-3316 belongs to Vitaferr B12 Capsules, Telmora Healthcare Ltd.', N],
 ['2c-findings', 'Every reason shown', 'A stolen number', 'Matched sample alert SA-02. The registry owner is a different medicine.', N],
 ['2d-report', 'Next step', 'Report to NAFDAC, pre-filled', 'Copy the report, email it, or call 0800-1-623322.', N],
 ['3a-genuine', 'The genuine pack', 'No warning on file', 'Number, medicine and maker match the sample registry.', N],
 ['3b-mas', 'Never certified', 'Confirm with the scratch code', 'Komb sends you to the MAS panel to confirm this exact pack.', N],
 ['4a-phone1', 'Kwara LGA radar · Ilorin East', 'Phone 1: 1 of 3 sightings', 'Batch KW-8821 is now being watched in Ilorin East.', ''],
 ['4b-phone1-repeat', 'Kwara LGA radar · Ilorin East', 'Phone 1 again: still 1 of 3', 'A repeat from one phone is not counted.', ''],
 ['4c-phone3-pause', 'Kwara LGA radar · Ilorin East', 'Phone 3: Pause', 'Multiple people in Ilorin East flagged this same batch.', 'Three separate browsers stand in for three phones.'],
 ['4d-radar', 'Shared radar', 'KW-8821 at 3 of 3', 'A cluster says Pause, never Stop.', ''],
 ['5a-typed', 'No signal', 'Typed in by hand, offline', 'Amoxiclan 625mg Tablets · C7-5630 · batch OK3N', ''],
 ['5b-offline-stop', 'No signal', 'Stop, checked on the phone', 'Matched sample alert SA-03, with every rule run on the device.', ''],
];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  for (const [img, k, h, d, n] of F) {
    await p.goto('file://' + __dirname + '/cards/phone.html?' + new URLSearchParams({ img: img + '.png', k, h, d, n }));
    await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250);
    await p.screenshot({ path: __dirname + '/cards/app-' + img + '.png' });
  }
  await b.close();
})();
