import assert from 'node:assert/strict';
import { createBackend } from './fake-gas.mjs';
import * as calc from '../src/calc.ts';

let passed = 0, failed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('PASS', name); } catch (e) { failed++; console.log('FAIL', name, '\n     ', e.message.slice(0, 400)); } };
const b = createBackend();
let n = 0;
const op = (table, data, extra = {}) => ({ opId: 'op' + ++n, table, id: Object.values(data)[0], data, baseRev: null, sent: [], ...extra });
const post = (...ops) => b.post({ key: b.key, ops });
const rowsIn = s => b.sheets[s].getLastRow() - 1;
const fuel = (id, o = {}) => ({ Fuel_ID: id, Bike_ID: 'BIKE-1', Date: '2026-12-28', Odometer: 15000, Litres: 5, Total_Cost: 1500, Price_Per_Litre: 300, Full_Tank: true, ...o });
const data = () => calc.forBike(post().data, 'BIKE-1');

test('Setup creates all nine sheets', () => assert.equal(Object.keys(b.sheets).length, 9));
test('Wrong access key is refused and nothing is written', () => {
  assert.equal(b.post({ key: 'nope', ops: [op('fuel', fuel('X'))] }).ok, false); assert.equal(rowsIn('Fuel_Logs'), 0);
});
test('1. Fuel entry appears in the sheet with numbers as numbers', () => {
  const r = post(op('fuel', fuel('F1', { Date: '2026-12-25' })));
  assert.equal(r.results[0].status, 'ok'); assert.equal(rowsIn('Fuel_Logs'), 1); assert.strictEqual(b.cell('Fuel_Logs', 2, 'Total_Cost'), 1500);
});
test('2. Historical date is stored separately from Created_At', () => {
  const r = data().fuel[0];
  assert.equal(r.Date, '2026-12-25'); assert.match(r.Created_At, /^\d{4}-\d\d-\d\dT/); assert.notEqual(r.Created_At.slice(0, 10), r.Date);
});
test('3. Today is computed in Pakistan time', () => {
  const Real = Date; globalThis.Date = class extends Real { constructor(...a) { super(...(a.length ? a : ['2026-12-27T20:00:00Z'])); } };
  try { assert.equal(calc.today(), '2026-12-28'); } finally { globalThis.Date = Real; }
});
test('4. Oil change shows in history and totals', () => {
  post(op('maintenance', { Maintenance_ID: 'M1', Bike_ID: 'BIKE-1', Date: '2026-12-26', Odometer: 15000, Category: 'Engine oil change', Total_Cost: 1200 }));
  const t = calc.timeline(data()); assert.equal(t.filter(e => e.table === 'maintenance')[0].amount, 1200);
});
test('5. Major repair counts in repair spend; linked part is not counted twice', () => {
  post(op('repairs', { Repair_ID: 'R1', Bike_ID: 'BIKE-1', Date: '2026-12-27', Repair_Type: 'Engine', Severity: 'Major', Total_Cost: 8000 }),
    op('parts', { Part_ID: 'P1', Bike_ID: 'BIKE-1', Part_Name: 'Piston', Replacement_Date: '2026-12-27', Parts_Cost: 3000, Linked_Record_ID: 'R1' }));
  const t = calc.timeline(data());
  assert.equal(t.filter(e => e.table === 'repairs').reduce((s, e) => s + e.counted, 0), 8000);
  assert.equal(t.reduce((s, e) => s + e.counted, 0), 1500 + 1200 + 8000);
});
let typed;
test('6. Row typed into the sheet is detected, given an ID and returned', () => {
  typed = b.typeRow('Fuel_Logs', { Date: '2026-12-24', Litres: 4, Total_Cost: 1200, Odometer: 14800, Full_Tank: 'yes' });
  const r = data().fuel.find(x => x.Odometer === 14800);
  assert.equal(r.Date, '2026-12-24'); assert.match(r.Fuel_ID, /^FUE-/); assert.equal(r.Full_Tank, true); assert.equal(b.cell('Fuel_Logs', typed, 'Fuel_ID'), r.Fuel_ID);
});
test('6b. Direct sheet edit and status change are reflected', () => {
  b.setCell('Fuel_Logs', typed, 'Total_Cost', 1250);
  assert.equal(data().fuel.find(x => x.Odometer === 14800).Total_Cost, 1250);
  b.setCell('Fuel_Logs', typed, 'Status', 'Deleted'); assert.equal(data().fuel.length, 1); b.setCell('Fuel_Logs', typed, 'Status', 'Active');
});
test('6c. Unreadable sheet values are flagged, kept and not counted', () => {
  const at = b.typeRow('Other_Expenses', { Date: 'last week', Category: 'Other', Amount: 'lots' });
  const r = post().data.expenses[0]; assert.equal(r._errors.length, 2); assert.equal(data().expenses.length, 0); assert.equal(b.cell('Other_Expenses', at, 'Amount'), 'lots');
});
test('7. Mileage is full tank to full tank, including partial refills', () => {
  const f = (id, Date, Odometer, Litres, Full_Tank, x = {}) => ({ Fuel_ID: id, Date, Odometer, Litres, Total_Cost: Litres * 300, Full_Tank, ...x });
  assert.equal(calc.mileage([f('a', '2026-01-01', 15000, 6, true), f('b', '2026-01-05', 15200, 5, true)]).average, 40);
  const m = calc.mileage([f('a', '2026-01-01', 15000, 6, true), f('b', '2026-01-03', '', 2, false), f('c', '2026-01-05', 15200, 3, true)]);
  assert.equal(m.average, 40); assert.equal(m.problems.length, 1);
});
test('7b. No mileage is invented from insufficient or bad data', () => {
  const f = (id, Date, Odometer, Full_Tank, x = {}) => ({ Fuel_ID: id, Date, Odometer, Litres: 5, Total_Cost: 1500, Full_Tank, ...x });
  assert.equal(calc.mileage([f('a', '2026-01-01', 15000, true)]).average, null);
  assert.equal(calc.mileage([f('a', '2026-01-01', 15000, false), f('b', '2026-01-02', 15200, false)]).average, null);
  assert.equal(calc.mileage([f('a', '2026-01-01', 15000, true), f('b', '2026-01-02', 14000, true)]).average, null);
  assert.equal(calc.mileage([f('a', '2026-01-01', 15000, true), f('b', '2026-01-09', 15600, true, { Missed_Previous: true })]).average, null);
  assert.equal(calc.mileage([f('a', '2026-01-01', 15000, true), f('m', '2026-01-05', 15300, false, { Missed_Previous: true }), f('b', '2026-01-09', 15600, true)]).average, null);
});
test('8. Reminder: 15,000 + 1,500 = 16,500, 300 km remaining', () => {
  const d = calc.forBike(post().data, 'BIKE-1');
  d.reminders = [{ Reminder_ID: 'RM', Title: 'Oil', Category: 'Engine oil change', Interval_KM: 1500, Status: 'Active' }];
  d.fuel.push({ Fuel_ID: 'z', Date: '2026-12-28', Odometer: 16200, Litres: 1, Total_Cost: 300 });
  const x = calc.reminders(d, '2026-12-28')[0]; assert.equal(x.nextKm, 16500); assert.equal(x.kmLeft, 300);
});
test('8b. Next due values are written to the Reminders sheet', () => {
  post(op('reminders', { Reminder_ID: 'RM', Bike_ID: 'BIKE-1', Title: 'Oil', Category: 'Engine oil change', Interval_KM: 1500, Interval_Days: 90 }));
  assert.equal(b.cell('Reminders', 2, 'Next_Due_Odometer'), 16500); assert.equal(data().reminders[0].Next_Due_Date, '2027-03-26');
});
test('9. Repeating the same send and syncing 5 times makes no duplicates', () => {
  const before = rowsIn('Fuel_Logs'), same = op('fuel', fuel('F9', { Odometer: 15400 }));
  for (let i = 0; i < 5; i++) assert.equal(post(same).results[0].status, 'ok');
  assert.equal(rowsIn('Fuel_Logs'), before + 1);
});
test('9b. A copied sheet row gets its own ID', () => {
  b.typeRow('Fuel_Logs', { Fuel_ID: 'F9', Date: '2026-12-28', Litres: 1, Total_Cost: 300 });
  const ids = post().data.fuel.map(r => r.Fuel_ID); assert.equal(new Set(ids).size, ids.length);
});
test('Conflict: a sheet edit is not overwritten by a stale app edit', () => {
  const r = post().data.fuel.find(x => x.Fuel_ID === 'F1'); b.setCell('Fuel_Logs', 2, 'Total_Cost', 1700);
  const { _rev, ...d } = r;
  const res = post(op('fuel', { ...d, Total_Cost: 1600 }, { baseRev: _rev })).results[0];
  assert.equal(res.status, 'conflict'); assert.equal(res.server.Total_Cost, 1700); assert.equal(b.cell('Fuel_Logs', 2, 'Total_Cost'), 1700);
});
test('Deleting keeps the row, marked Deleted', () => {
  const { _rev, ...d } = post().data.fuel.find(x => x.Fuel_ID === 'F1'); const before = rowsIn('Fuel_Logs');
  post(op('fuel', { ...d, Status: 'Deleted' }, { baseRev: _rev }));
  assert.equal(rowsIn('Fuel_Logs'), before); assert.equal(b.cell('Fuel_Logs', 2, 'Status'), 'Deleted');
});
test('Formula-like text is stored as text', () => {
  post(op('expenses', { Expense_ID: 'E2', Date: '2026-12-28', Amount: 1, Category: 'Other', Description: '=IMPORTXML("x")' }));
  assert.equal(data().expenses.find(e => e.Expense_ID === 'E2').Description, '=IMPORTXML("x")');
});
test('More than 1,000 rows can be written', () => {
  const many = Array.from({ length: 1005 }, (_, i) => op('expenses', { Expense_ID: 'B' + i, Date: '2026-12-28', Amount: 1, Category: 'Other' }));
  assert.equal(post(...many).results.filter(r => r.status !== 'ok').length, 0); assert.ok(rowsIn('Other_Expenses') > 1005);
});
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
