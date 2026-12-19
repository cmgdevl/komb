const { chromium } = require('playwright');
const slates = [
 ['slate-photos', 'App shot 1 of 5 · to record after the redesign is merged', 'Proquinel front + back (SA-02)', 'Load the sample so both photos attach, send them, and show the reading state (2 to 6 seconds).'],
 ['slate-stop', 'App shot 2 of 5 · to record after the redesign is merged', 'Stop: do not take', 'The answer, the registry comparison with Vitaferr B12 Capsules, Telmora Healthcare Ltd, number C7-3316, the findings, then copy the pre-filled report.'],
 ['slate-genuine', 'App shot 3 of 5 · to record after the redesign is merged', 'Kovipara 500mg (genuine sample)', 'New check. The answer: No warning on file. Point at the scratch-code SMS.'],
 ['slate-radar', 'App shot 4 of 5 · to record after the redesign is merged', 'Radar Batch Test on three phones, Ilorin East', '1 of 3, the repeat not counted, then the third phone gets Pause. Refresh: batch KW-8821 at 3 of 3.'],
 ['slate-offline', 'App shot 5 of 5 · to record after the redesign is merged', 'Offline typed check', 'Airplane mode. Amoxiclan 625mg Tablets, C7-5630, batch OK3N. The answer: Stop, sample alert SA-03, checked on the phone.'],
];
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  const shot = async (name, url) => { await p.goto(url); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(250); await p.screenshot({ path: __dirname + '/cards/' + name + '.png' }); };
  for (const n of ['title', 'agentlog', 'proof', 'close']) await shot(n, 'file://' + __dirname + '/cards/' + n + '.html');
  for (const [n, k, h, d] of slates) await shot(n, 'file://' + __dirname + '/cards/slate.html?' + new URLSearchParams({ k, h, d }));
  await b.close();
})();
