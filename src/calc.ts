import type { Data, Rec } from './types';

export const num = (v: any): number | null => (v === '' || v === null || v === undefined || !isFinite(Number(v)) ? null : Number(v));
export const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
export const addDays = (d: string, n: number) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
export const live = (rows: Rec[]) => rows.filter(r => (r.Status || 'Active') === 'Active' && !r._errors);
export const forBike = (d: Data, bike: string): Data => {
  const f = (rows: Rec[]) => live(rows).filter(r => (r.Bike_ID || 'BIKE-1') === bike);
  return { fuel: f(d.fuel), maintenance: f(d.maintenance), repairs: f(d.repairs), parts: f(d.parts), expenses: f(d.expenses), bikes: live(d.bikes).filter(b => b.Bike_ID === bike), reminders: f(d.reminders) };
};
const byEvent = (a: Rec, b: Rec) => a.Date.localeCompare(b.Date) || (num(a.Odometer) ?? Infinity) - (num(b.Odometer) ?? Infinity) || String(a.Created_At).localeCompare(String(b.Created_At));

export const total = (r: Rec) => num(r.Total_Cost) ?? (num(r.Parts_Cost) ?? 0) + (num(r.Labour_Cost) ?? 0);

/** Full-tank to full-tank. A segment is skipped, never estimated, if anything in it is unreliable. */
export function mileage(fuel: Rec[]) {
  const rows = [...fuel].sort(byEvent);
  const segments: { date: string; id: string; km: number; litres: number; cost: number; kmpl: number }[] = [];
  const problems: { id: string; date: string; text: string }[] = [];
  let anchor: number | null = null, fills: Rec[] = [], prevKm: number | null = null;
  for (const r of rows) {
    const odo = num(r.Odometer);
    const flag = (text: string) => problems.push({ id: r.Fuel_ID, date: r.Date, text });
    let bad = false;
    if (odo === null) flag('Odometer reading is missing');
    else if (prevKm !== null && odo < prevKm) { flag(`Odometer ${odo} is lower than an earlier reading (${prevKm})`); bad = true; }
    if (odo !== null && !bad) prevKm = odo;
    if (r.Missed_Previous) anchor = null;
    if (bad) { anchor = null; fills = []; continue; }
    fills.push(r);
    if (!r.Full_Tank) continue;
    if (anchor !== null && odo !== null && odo > anchor) {
      const litres = fills.reduce((s, x) => s + Number(x.Litres), 0);
      const cost = fills.reduce((s, x) => s + Number(x.Total_Cost), 0);
      segments.push({ date: r.Date, id: r.Fuel_ID, km: odo - anchor, litres, cost, kmpl: (odo - anchor) / litres });
    }
    anchor = odo; fills = [];
  }
  const km = segments.reduce((s, x) => s + x.km, 0), litres = segments.reduce((s, x) => s + x.litres, 0), cost = segments.reduce((s, x) => s + x.cost, 0);
  const all = segments.map(s => s.kmpl);
  return {
    segments, problems,
    average: litres ? km / litres : null, latest: all.length ? all[all.length - 1] : null,
    best: all.length ? Math.max(...all) : null, worst: all.length ? Math.min(...all) : null,
    costPerKm: km ? cost / km : null,
  };
}

export type Entry = { table: 'fuel' | 'maintenance' | 'repairs' | 'parts' | 'expenses'; id: string; date: string; category: string; type: string; description: string; odometer: number | null; amount: number; counted: number; rec: Rec };

export function timeline(d: Data): Entry[] {
  const out: Entry[] = [];
  const add = (table: Entry['table'], r: Rec, id: string, date: string, type: string, category: string, description: string, amount: number, counted = amount) =>
    out.push({ table, id, date, type, category, description, amount, counted, odometer: num(r.Odometer), rec: r });
  d.fuel.forEach(r => add('fuel', r, r.Fuel_ID, r.Date, 'Fuel', 'Fuel', `Refuelled ${r.Litres} litres${r.Fuel_Station ? ' at ' + r.Fuel_Station : ''}`, Number(r.Total_Cost)));
  d.maintenance.forEach(r => add('maintenance', r, r.Maintenance_ID, r.Date, 'Maintenance', r.Category, r.Description || r.Category, total(r)));
  d.repairs.forEach(r => add('repairs', r, r.Repair_ID, r.Date, `${r.Severity || 'Minor'} repair`, r.Repair_Type, r.Work_Performed || r.Problem || r.Repair_Type, total(r)));
  const costed = new Set([...d.maintenance.map(r => r.Maintenance_ID), ...d.repairs.map(r => r.Repair_ID), ...d.expenses.map(r => r.Expense_ID)]);
  d.parts.forEach(r => {
    const amount = (num(r.Parts_Cost) ?? 0) + (num(r.Labour_Cost) ?? 0);
    add('parts', r, r.Part_ID, r.Replacement_Date, 'Part', r.Part_Name, [r.Part_Name, r.Brand, r.Specification].filter(Boolean).join(' '), amount, costed.has(r.Linked_Record_ID) ? 0 : amount);
  });
  d.expenses.forEach(r => add('expenses', r, r.Expense_ID, r.Date, 'Other', r.Category || 'Other', r.Description || r.Category || 'Expense', Number(r.Amount)));
  return out.sort((a, b) => b.date.localeCompare(a.date) || (b.odometer ?? 0) - (a.odometer ?? 0) || String(b.rec.Created_At).localeCompare(String(a.rec.Created_At)));
}

export function readings(d: Data) {
  const out: { date: string; km: number }[] = [];
  timeline(d).forEach(e => e.odometer !== null && out.push({ date: e.date, km: e.odometer }));
  const b = d.bikes[0];
  if (b && num(b.Initial_Odometer) !== null) out.push({ date: b.Purchase_Date || '0000-00-00', km: Number(b.Initial_Odometer) });
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.km - b.km);
}
export function odometer(d: Data) {
  const all = readings(d).map(r => r.km);
  const manual = num(d.bikes[0]?.Current_Odometer);
  if (manual !== null) all.push(manual);
  return all.length ? Math.max(...all) : null;
}
export function distance(d: Data) {
  const all = readings(d).map(r => r.km);
  const current = odometer(d);
  return current !== null && all.length ? current - Math.min(...all) : null;
}
/** Distance between readings is counted in the month of the later reading. */
export function monthlyDistance(d: Data) {
  const out: Record<string, number> = {};
  let high: number | null = null;
  for (const r of readings(d)) {
    if (high !== null && r.km > high && r.date !== '0000-00-00') out[r.date.slice(0, 7)] = (out[r.date.slice(0, 7)] || 0) + r.km - high;
    high = Math.max(high ?? r.km, r.km);
  }
  return out;
}
export const sumBy = <T,>(rows: T[], key: (r: T) => string, val: (r: T) => number) =>
  rows.reduce<Record<string, number>>((m, r) => { const k = key(r); m[k] = (m[k] || 0) + val(r); return m; }, {});

export type Due = { id: string; title: string; reminder: Rec | null; category: string; lastDate: string; lastKm: number | null; nextDate: string; nextKm: number | null; kmLeft: number | null; daysLeft: number | null; state: 'overdue' | 'due' | 'upcoming' | 'unknown' };

export function reminders(d: Data, now = today()): Due[] {
  const current = odometer(d);
  const finish = (x: Omit<Due, 'kmLeft' | 'daysLeft' | 'state'>, intervalKm: number): Due => {
    const kmLeft = x.nextKm !== null && current !== null ? x.nextKm - current : null;
    const daysLeft = x.nextDate ? daysBetween(now, x.nextDate) : null;
    const soonKm = Math.max(50, intervalKm * 0.1);
    const state = (kmLeft !== null && kmLeft < 0) || (daysLeft !== null && daysLeft < 0) ? 'overdue'
      : (kmLeft !== null && kmLeft <= soonKm) || (daysLeft !== null && daysLeft <= 7) ? 'due'
      : kmLeft === null && daysLeft === null ? 'unknown' : 'upcoming';
    return { ...x, kmLeft, daysLeft, state };
  };
  const used = new Set<string>();
  const list = d.reminders.filter(r => r.Status === 'Active').map(r => {
    let lastDate: string = r.Last_Service_Date || '', lastKm = num(r.Last_Service_Odometer), latest: Rec | null = null;
    [...d.maintenance].sort(byEvent).forEach(m => {
      const match = m.Reminder_ID === r.Reminder_ID || (!m.Reminder_ID && r.Category && m.Category === r.Category);
      if (!match) return;
      used.add(m.Maintenance_ID);
      if (!lastDate || m.Date >= lastDate) { lastDate = m.Date; lastKm = num(m.Odometer) ?? lastKm; latest = m; }
    });
    const l = latest as Rec | null, km = num(r.Interval_KM), days = num(r.Interval_Days);
    return finish({
      id: r.Reminder_ID, title: r.Title, reminder: r, category: r.Category, lastDate, lastKm,
      nextKm: num(l?.Next_Service_Odometer) ?? (km && lastKm !== null ? lastKm + km : null),
      nextDate: l?.Next_Service_Date || (days && lastDate ? addDays(lastDate, days) : ''),
    }, km ?? 0);
  });
  // "Next service" values typed on a maintenance record, where no reminder covers that category.
  const latestByCategory = new Map<string, Rec>();
  [...d.maintenance].sort(byEvent).forEach(m => !used.has(m.Maintenance_ID) && latestByCategory.set(m.Category, m));
  latestByCategory.forEach(m => {
    if (!m.Next_Service_Date && num(m.Next_Service_Odometer) === null) return;
    list.push(finish({ id: m.Maintenance_ID, title: m.Category, reminder: null, category: m.Category, lastDate: m.Date, lastKm: num(m.Odometer), nextDate: m.Next_Service_Date || '', nextKm: num(m.Next_Service_Odometer) }, 0));
  });
  const rank = { overdue: 0, due: 1, upcoming: 2, unknown: 3 };
  return list.sort((a, b) => rank[a.state] - rank[b.state] || (a.kmLeft ?? 1e9) - (b.kmLeft ?? 1e9));
}

export const toCsv = (rows: Rec[]) => {
  if (!rows.length) return '';
  const keys = Object.keys(rows[0]).filter(k => !k.startsWith('_') && k !== 'Photo');
  const cell = (v: any) => {
    let s = String(v ?? '');
    if (typeof v === 'string' && /^[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [keys.join(','), ...rows.map(r => keys.map(k => cell(r[k])).join(','))].join('\n');
};
