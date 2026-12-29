// Real built app in headless Chromium, talking to the simulated sheet. Needs Playwright.
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert/strict');
const { chromium } = require('playwright');
(async () => {
  const { createBackend } = await import('./fake-gas.mjs');
  const b = createBackend(); let drop = false;
  const dist = path.join(__dirname, '..', 'dist');
  const srv = http.createServer((req, res) => {
    if (req.method === 'POST') {
      let body = ''; req.on('data', c => body += c);
      req.on('end', () => { const out = b.post(JSON.parse(body)); if (drop) return req.socket.destroy(); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(out)); });
      return;
    }
    let f = path.join(dist, req.url.split('?')[0]); if (req.url.split('?')[0] === '/') f = path.join(dist, 'index.html');
    if (!fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
    res.setHeader('content-type', { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png' }[path.extname(f)] || 'application/json');
    res.end(fs.readFileSync(f));
  }).listen(4555);
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, timezoneId: 'Asia/Karachi', serviceWorkers: 'block' });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  const rows = () => b.sheets.Fuel_Logs.getLastRow() - 1;
  const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('bikelog.v1')));
  const wait = async (fn, what) => { for (let i = 0; i < 150; i++) { if (await fn()) return; await p.waitForTimeout(100); } throw new Error('Timed out: ' + what); };
  const addFuel = async (litres, cost, odo, date, full = true) => {
    await p.getByRole('button', { name: 'Quick add fuel' }).click();
    if (date) await p.fill('[name=Date]', date);
    await p.fill('[name=Odometer]', String(odo)); await p.fill('[name=Litres]', String(litres)); await p.fill('[name=Total_Cost]', String(cost));
    if (full) await p.check('[name=Full_Tank]');
    await p.getByRole('button', { name: 'Save', exact: true }).click();
  };
  const overflow = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);

  await p.goto('http://localhost:4555/#sync');
  await p.getByLabel('Web app URL').fill('http://localhost:4555/exec'); await p.getByLabel('Access key').fill(b.key);
  await p.getByRole('button', { name: 'Save and sync' }).click();
  await wait(async () => (await state()).lastSync, 'connect');
  console.log('PASS connect');

  await p.getByRole('button', { name: 'Quick add fuel' }).click();
  const todayPk = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  assert.equal(await p.inputValue('[name=Date]'), todayPk);
  await p.fill('[name=Litres]', '5'); await p.fill('[name=Total_Cost]', '1500');
  assert.equal(await p.inputValue('[name=Price_Per_Litre]'), '300');
  await p.getByRole('button', { name: 'Close' }).click();
  console.log('PASS default date and automatic price');

  await addFuel(5, 1500, 15000, '2026-12-20'); await wait(() => rows() === 1, 'first write');
  await addFuel(5, 1500, 15200, '2026-12-23'); await wait(async () => rows() === 2 && !(await state()).outbox.length, 'second write');
  console.log('PASS fuel saved to sheet with chosen dates');

  await ctx.setOffline(true);
  await addFuel(4, 1200, 15350);
  await p.waitForTimeout(600);
  assert.equal((await state()).outbox.length, 1); assert.equal(rows(), 2);
  assert.match(await p.locator('.status').innerText(), /Offline · 1 waiting/);
  console.log('PASS offline: queued, not reported as synced');
  await ctx.setOffline(false);
  await wait(async () => rows() === 3 && !(await state()).outbox.length, 'reconnect');
  console.log('PASS reconnect sends it once');

  drop = true; await addFuel(3, 900, 15460);
  await wait(async () => (await state()).syncError, 'lost reply');
  assert.equal((await state()).outbox.length, 1); assert.equal(rows(), 4);
  await p.reload(); drop = false;
  await wait(async () => !(await state()).outbox.length, 'retry');
  assert.equal(rows(), 4);
  console.log('PASS lost reply: retried after reload with no duplicate');

  // conflict: form open while the same row changes in the sheet
  await p.goto('http://localhost:4555/#fuel');
  await p.locator('.rows button').first().click();
  b.setCell('Fuel_Logs', 5, 'Total_Cost', 950);
  await p.fill('[name=Total_Cost]', '990'); await p.getByRole('button', { name: 'Save', exact: true }).click();
  await wait(async () => (await state()).outbox.some(o => o.conflict), 'conflict');
  assert.equal(b.cell('Fuel_Logs', 5, 'Total_Cost'), 950);
  await p.goto('http://localhost:4555/#sync'); await p.getByRole('button', { name: "Keep this device's" }).click();
  await wait(async () => !(await state()).outbox.length, 'resolve');
  assert.equal(b.cell('Fuel_Logs', 5, 'Total_Cost'), 990);
  console.log('PASS conflict detected and resolved');

  // a little more data, then visit every screen
  const add = async (label, fields) => {
    await p.getByRole('button', { name: label, exact: true }).click();
    for (const [k, v] of Object.entries(fields)) await p.fill(`[name=${k}]`, v);
    await p.getByRole('button', { name: 'Save', exact: true }).click();
  };
  await p.goto('http://localhost:4555/#dashboard');
  await add('Add Maintenance', { Category: 'Engine oil change', Total_Cost: '1200', Odometer: '15000' });
  await add('Add Repair', { Repair_Type: 'Tyre puncture', Total_Cost: '300' });
  await p.goto('http://localhost:4555/#reminders');
  await p.getByRole('button', { name: 'Add Reminder' }).click();
  await p.fill('[name=Title]', 'Engine oil'); await p.fill('[name=Category]', 'Engine oil change'); await p.fill('[name=Interval_KM]', '1500');
  await p.getByRole('button', { name: 'Save', exact: true }).click();
  await wait(async () => !(await state()).outbox.length, 'extras');
  assert.match(await p.locator('.due').innerText(), /1,040 km remaining/);
  console.log('PASS reminder on screen');

  for (const w of [360, 390, 1280]) {
    await p.setViewportSize({ width: w, height: w > 900 ? 860 : 800 });
    for (const page of ['dashboard', 'fuel', 'maintenance', 'repairs', 'parts', 'expenses', 'reminders', 'reports', 'bike', 'sync', 'settings']) {
      await p.goto('http://localhost:4555/#' + page); await p.waitForTimeout(150);
      assert.ok(await overflow() <= 0, `${page} overflows at ${w}px by ${await overflow()}`);
      if (process.env.SHOTS && page === 'dashboard' && w !== 360) await p.screenshot({ path: `${process.env.SHOTS}/dash-${w}.png` });
    }
  }
  console.log('PASS 11 screens, no horizontal overflow at 360, 390, 1280');
  assert.deepEqual(errors, []);
  console.log('PASS no page errors');
  await browser.close(); srv.close();
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
