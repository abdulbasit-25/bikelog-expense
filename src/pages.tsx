import { useState, ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Legend } from 'recharts';
import { Fuel, Wrench, Hammer, Cog, Receipt, Pencil, Download, RefreshCw, CheckCircle2, Plus } from 'lucide-react';
import { Data, Rec, TABLES } from './types';
import { Entry, distance, mileage, monthlyDistance, num, odometer, reminders, sumBy, timeline, toCsv, today, total } from './calc';
import { State, resolve, sync, update } from './store';
import { Editing } from './forms';

export type P = { d: Data; all: Data; s: State; syncing: boolean; edit: (e: Editing) => void; go: (page: string) => void };
export const rs = (n: number | null) => (n === null ? '—' : 'Rs. ' + Math.round(n).toLocaleString('en-PK'));
const km = (n: number | null) => (n === null ? '—' : n.toLocaleString('en-PK') + ' km');
const kmpl = (n: number | null) => (n === null ? '—' : n.toFixed(1) + ' km/L');
export const day = (d: string) => (d ? new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');
const sum = (rows: Entry[]) => rows.reduce((s, e) => s + e.counted, 0);
const ICON = { fuel: Fuel, maintenance: Wrench, repairs: Hammer, parts: Cog, expenses: Receipt };

export const download = (name: string, text: string, type = 'text/csv') => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([type === 'text/csv' ? '\ufeff' + text : text], { type }));
  a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};

const Stat = ({ label, value, sub }: { label: string; value: ReactNode; sub?: ReactNode }) => (
  <div className="stat"><span>{label}</span><strong>{value}</strong>{sub && <small>{sub}</small>}</div>
);
const Card = ({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) => (
  <section className="card"><header><h3>{title}</h3>{action}</header>{children}</section>
);
const Empty = ({ text = 'Nothing recorded yet.' }) => <p className="empty">{text}</p>;

function Rows({ rows, edit }: { rows: Entry[]; edit: P['edit'] }) {
  const [limit, setLimit] = useState(50);
  if (!rows.length) return <Empty />;
  return (<>
    <ul className="rows">{rows.slice(0, limit).map(e => {
      const Icon = ICON[e.table];
      return (<li key={e.id}><button onClick={() => edit({ table: e.table, rec: e.rec })}>
        <Icon size={18} />
        <span className="what"><b>{e.description}</b><small>{day(e.date)} · {e.table === 'fuel' ? `${e.rec.Price_Per_Litre || (e.amount / e.rec.Litres).toFixed(2)}/L${e.rec.Full_Tank ? ' · full tank' : ' · partial'}` : `${e.type} · ${e.category}`}{e.odometer !== null ? ` · ${km(e.odometer)}` : ''}{e.rec._pending ? ' · not synced yet' : ''}</small></span>
        <span className="amt">{rs(e.amount)}{e.counted !== e.amount && <small>counted once</small>}</span>
        <Pencil size={14} />
      </button></li>);
    })}</ul>
    {rows.length > limit && <button className="ghost" onClick={() => setLimit(limit + 100)}>Show more ({rows.length - limit})</button>}
  </>);
}

function Range({ from, to, set }: { from: string; to: string; set: (f: string, t: string) => void }) {
  return (<div className="filters">
    <label><span>From</span><input type="date" value={from} onChange={e => set(e.target.value, to)} /></label>
    <label><span>To</span><input type="date" value={to} onChange={e => set(from, e.target.value)} /></label>
    {(from || to) && <button className="ghost" onClick={() => set('', '')}>All time</button>}
  </div>);
}
const inRange = (date: string, f: string, t: string) => (!f || date >= f) && (!t || date <= t);

function Chart({ title, data, keys, line, note }: { title: string; data: Rec[]; keys: string[]; line?: boolean; note?: string }) {
  const C: any = line ? LineChart : BarChart;
  const colors = ['var(--accent)', 'var(--second)', 'var(--third)'];
  return (<Card title={title}>
    {!data.length ? <Empty text="Not enough data yet." /> :
      <ResponsiveContainer width="100%" height={210}>
        <C data={data} margin={{ left: -8, right: 8, top: 8 }}>
          <CartesianGrid stroke="var(--line)" vertical={false} />
          <XAxis dataKey="name" tick={{ fill: 'var(--muted)', fontSize: 11 }} />
          <YAxis tick={{ fill: 'var(--muted)', fontSize: 11 }} width={52} domain={line ? ['auto', 'auto'] : [0, 'auto']} />
          <Tooltip contentStyle={{ background: 'var(--panel)', border: '1px solid var(--line)' }} cursor={{ fill: 'var(--line)' }} />
          {keys.length > 1 && <Legend />}
          {keys.map((k, i) => line ? <Line key={k} dataKey={k} stroke={colors[i]} strokeWidth={2} dot isAnimationActive={false} /> : <Bar key={k} dataKey={k} fill={colors[i]} radius={[3, 3, 0, 0]} isAnimationActive={false} />)}
        </C>
      </ResponsiveContainer>}
    {note && <small className="muted">{note}</small>}
  </Card>);
}
const monthly = (m: Record<string, number>, key: string, f: string, t: string) => Object.keys(m).sort()
  .filter(k => (!f || k >= f.slice(0, 7)) && (!t || k <= t.slice(0, 7))).map(k => ({ name: k, [key]: +m[k].toFixed(1) }));

export function Dashboard({ d, edit, go }: P) {
  const [[f, t], setRange] = useState(['', '']);
  const all = timeline(d), rows = all.filter(e => inRange(e.date, f, t));
  const fuel = d.fuel.filter(r => inRange(r.Date, f, t));
  const m = mileage(d.fuel);
  const fills = all.filter(e => e.table === 'fuel');
  const oil = all.find(e => e.table === 'maintenance' && /engine oil/i.test(e.category));
  const current = odometer(d);
  const due = reminders(d).filter(x => x.state !== 'unknown').slice(0, 4);
  const months = [...new Set(rows.map(e => e.date.slice(0, 7)))].sort();
  const pick = (month: string, table?: string) => Math.round(sum(rows.filter(e => e.date.startsWith(month) && (!table || e.table === table))));
  const cats = Object.entries(sumBy(rows, e => e.table === 'fuel' ? 'Fuel' : e.category, e => e.counted)).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const max = cats[0]?.[1] || 1;
  return (<>
    <div className="quick">
      {([['fuel', 'Add Fuel', Fuel], ['maintenance', 'Add Maintenance', Wrench], ['repairs', 'Add Repair', Hammer], ['expenses', 'Add Expense', Receipt]] as const).map(([table, label, Icon]) =>
        <button key={table} className={table === 'fuel' ? 'primary' : 'tile'} onClick={() => edit({ table })}><Icon size={18} /> {label}</button>)}
    </div>
    <div className="stats">
      <Stat label="Total bike expenses" value={rs(sum(all))} />
      <Stat label="Fuel" value={rs(sum(all.filter(e => e.table === 'fuel')))} />
      <Stat label="Maintenance" value={rs(sum(all.filter(e => e.table === 'maintenance')))} />
      <Stat label="Repairs" value={rs(sum(all.filter(e => e.table === 'repairs')))} />
      <Stat label="Distance recorded" value={km(distance(d))} />
      <Stat label="Average mileage" value={kmpl(m.average)} sub={m.average === null ? 'Needs two full-tank refills' : 'Full tank to full tank'} />
      <Stat label="Last refuelling" value={fills[0] ? day(fills[0].date) : '—'} sub={fills[0] && `${fills[0].rec.Litres} L · ${rs(fills[0].amount)}`} />
      <Stat label="Last oil change" value={oil ? day(oil.date) : '—'} sub={oil && oil.odometer !== null && current !== null ? `${km(current - oil.odometer)} ago` : undefined} />
    </div>
    <div className="two">
      <Card title="Upcoming maintenance" action={<button className="ghost" onClick={() => go('reminders')}>All</button>}>
        {due.length ? due.map(x => <DueLine key={x.id} x={x} />) : <Empty text="No reminders set." />}
      </Card>
      <Card title="Recent activity" action={<button className="ghost" onClick={() => go('expenses')}>All</button>}><Rows rows={all.slice(0, 6)} edit={edit} /></Card>
    </div>
    <h2 className="section">Charts</h2>
    <Range from={f} to={t} set={(a, b) => setRange([a, b])} />
    <div className="two">
      <Chart title="Monthly expenses (Rs.)" keys={['Spent']} data={months.map(x => ({ name: x, Spent: pick(x) }))} />
      <Chart title="Fuel vs maintenance (Rs.)" keys={['Fuel', 'Maintenance']} data={months.map(x => ({ name: x, Fuel: pick(x, 'fuel'), Maintenance: pick(x, 'maintenance') }))} />
      <Card title="Expense categories">{cats.length ? cats.slice(0, 8).map(([name, value]) =>
        <div className="bar" key={name}><span>{name}</span><b>{rs(value)}</b><i style={{ width: `${(value / max) * 100}%` }} /></div>) : <Empty />}</Card>
      <Chart line title="Fuel price (Rs./litre)" keys={['Price']} data={[...fuel].sort((a, b) => a.Date.localeCompare(b.Date)).map(r => ({ name: r.Date.slice(5), Price: +(r.Price_Per_Litre || r.Total_Cost / r.Litres).toFixed(2) }))} />
      <Chart title="Monthly distance (km)" keys={['km']} data={monthly(monthlyDistance(d), 'km', f, t)} note="Distance between two readings counts in the later month." />
      <Chart title="Monthly fuel bought (litres)" keys={['Litres']} data={monthly(sumBy(fuel, r => r.Date.slice(0, 7), r => Number(r.Litres)), 'Litres', f, t)} />
    </div>
  </>);
}

export function FuelPage({ d, edit }: P) {
  const [[f, t], setRange] = useState(['', '']);
  const [q, setQ] = useState(''), [sort, setSort] = useState('new');
  const m = mileage(d.fuel);
  const rows = sorter(timeline(d).filter(e => e.table === 'fuel' && inRange(e.date, f, t) && matches(e, q)), sort);
  const prices = [...d.fuel].sort((a, b) => a.Date.localeCompare(b.Date)).map(r => Number(r.Price_Per_Litre || r.Total_Cost / r.Litres));
  const spend = sumBy(d.fuel, r => r.Date.slice(0, 7), r => Number(r.Total_Cost));
  const price = (n?: number) => (n === undefined || !isFinite(n) ? '—' : 'Rs. ' + n.toFixed(2));
  return (<>
    <button className="primary add" onClick={() => edit({ table: 'fuel' })}><Plus size={18} /> Add Fuel</button>
    <div className="stats">
      <Stat label="Average mileage" value={kmpl(m.average)} /><Stat label="Latest" value={kmpl(m.latest)} />
      <Stat label="Best" value={kmpl(m.best)} /><Stat label="Worst" value={kmpl(m.worst)} />
      <Stat label="Fuel cost per km" value={m.costPerKm === null ? '—' : 'Rs. ' + m.costPerKm.toFixed(2)} />
      <Stat label="Fuel this month" value={rs(spend[today().slice(0, 7)] || 0)} />
      <Stat label="Latest price/L" value={price(prices[prices.length - 1])} />
      <Stat label="Highest / lowest" value={prices.length ? `${Math.max(...prices).toFixed(0)} / ${Math.min(...prices).toFixed(0)}` : '—'} />
    </div>
    {m.problems.length > 0 && <Card title="Check these readings"><ul className="plain">{m.problems.slice(0, 8).map((p, i) => <li key={i}>{day(p.date)}: {p.text}</li>)}</ul></Card>}
    <Chart title="Fuel spending per month (Rs.)" keys={['Spent']} data={monthly(spend, 'Spent', f, t)} />
    <Card title="Fuel history">
      <Range from={f} to={t} set={(a, b) => setRange([a, b])} />
      <Search q={q} setQ={setQ} sort={sort} setSort={setSort} />
      <Rows rows={rows} edit={edit} />
    </Card>
  </>);
}

const matches = (e: Entry, q: string) => {
  const hay = [e.date, day(e.date), e.description, e.category, e.type, e.amount, e.odometer, ...Object.entries(e.rec).filter(([k]) => !k.startsWith('_') && !/_ID$|_At$/.test(k)).map(x => x[1])].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).every(w => hay.includes(w));
};
const sorter = (rows: Entry[], s: string) => {
  const r = [...rows];
  if (s === 'old') r.reverse();
  if (s === 'high') r.sort((a, b) => b.amount - a.amount);
  if (s === 'low') r.sort((a, b) => a.amount - b.amount);
  if (s === 'km') r.sort((a, b) => (b.odometer ?? -1) - (a.odometer ?? -1));
  return r;
};
function Search({ q, setQ, sort, setSort }: { q: string; setQ: (v: string) => void; sort: string; setSort: (v: string) => void }) {
  return (<div className="filters">
    <input type="search" placeholder="Search date, workshop, part, amount…" value={q} onChange={e => setQ(e.target.value)} aria-label="Search" />
    <select value={sort} onChange={e => setSort(e.target.value)} aria-label="Sort">
      <option value="new">Newest</option><option value="old">Oldest</option><option value="high">Highest expense</option><option value="low">Lowest expense</option><option value="km">Highest odometer</option>
    </select>
  </div>);
}

export function ListPage({ d, edit, kind }: P & { kind: 'maintenance' | 'repairs' | 'parts' | 'expenses' }) {
  const [[f, t], setRange] = useState(['', '']);
  const [q, setQ] = useState(''), [sort, setSort] = useState('new'), [filter, setFilter] = useState('All');
  const all = timeline(d);
  const mine = kind === 'expenses' ? all : all.filter(e => e.table === kind);
  const options = kind === 'expenses' ? ['All', 'Fuel', 'Maintenance', 'Major repair', 'Minor repair', 'Part', 'Other'] : ['All', ...new Set(mine.map(e => kind === 'repairs' ? e.type : e.category))];
  if (kind === 'repairs') options.splice(1, options.length - 1, 'Major repair', 'Minor repair', ...new Set(mine.map(e => e.category)));
  const rows = sorter(mine.filter(e => inRange(e.date, f, t) && matches(e, q) && (filter === 'All' || e.type === filter || (kind !== 'expenses' && e.category === filter))), sort);
  const part = kind === 'parts' && filter !== 'All' ? [...mine].filter(e => e.category === filter).reverse() : [];
  const frequent = Object.entries(sumBy(mine, e => e.category, () => 1)).filter(x => x[1] > 1).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const table = kind === 'expenses' ? 'expenses' : kind;
  return (<>
    <button className="primary add" onClick={() => edit({ table })}><Plus size={18} /> Add {kind === 'parts' ? 'Part' : kind === 'expenses' ? 'Expense' : kind === 'repairs' ? 'Repair' : 'Maintenance'}</button>
    <div className="stats">
      <Stat label={kind === 'expenses' ? 'Spent since tracking began' : 'Total spent'} value={rs(sum(mine))} sub={`${mine.length} records`} />
      {kind === 'repairs' && <><Stat label="Major repairs" value={mine.filter(e => e.type === 'Major repair').length} /><Stat label="Minor repairs" value={mine.filter(e => e.type === 'Minor repair').length} /></>}
      {(f || t || q || filter !== 'All') && <Stat label="Shown below" value={rs(sum(rows))} sub={`${rows.length} records`} />}
    </div>
    {kind === 'repairs' && mine.length > 0 && <div className="two">
      <Card title="Most expensive repairs"><ul className="plain">{sorter(mine, 'high').slice(0, 3).map(e => <li key={e.id}>{e.category}, {day(e.date)}: {rs(e.amount)}</li>)}</ul></Card>
      <Card title="Frequently repaired">{frequent.length ? <ul className="plain">{frequent.map(([n, c]) => <li key={n}>{n}: {c} times</li>)}</ul> : <Empty text="No component repaired twice." />}</Card>
    </div>}
    {part.length > 0 && <Card title={`${filter}: replacement history`}><ul className="plain">{part.map((e, i) => {
      const prev = part[i - 1]?.odometer;
      return <li key={e.id}>{day(e.date)} at {km(e.odometer)}{prev != null && e.odometer !== null ? ` — previous one covered ${km(e.odometer - prev)}` : ''}</li>;
    })}
      {(() => { const last = part[part.length - 1], cur = odometer(d), life = num(last.rec.Expected_Interval_KM); return cur !== null && last.odometer !== null ? <li>Current one has covered {km(cur - last.odometer)}{life ? ` of your expected ${km(life)}` : ''}</li> : null; })()}
    </ul></Card>}
    <Card title={kind === 'expenses' ? 'All expenses' : 'History'}>
      <Range from={f} to={t} set={(a, b) => setRange([a, b])} />
      <div className="filters"><select value={filter} onChange={e => setFilter(e.target.value)} aria-label="Filter">{options.map(o => <option key={o}>{o}</option>)}</select></div>
      <Search q={q} setQ={setQ} sort={sort} setSort={setSort} />
      <Rows rows={rows} edit={edit} />
    </Card>
  </>);
}

const dueText = (x: ReturnType<typeof reminders>[number]) => [
  x.kmLeft !== null && (x.kmLeft < 0 ? `${km(-x.kmLeft)} over` : `${km(x.kmLeft)} remaining`),
  x.daysLeft !== null && (x.daysLeft < 0 ? `${-x.daysLeft} days over` : `${x.daysLeft} days left`),
].filter(Boolean).join(' · ') || 'Add a last service date or odometer';
function DueLine({ x, children }: { x: ReturnType<typeof reminders>[number]; children?: ReactNode }) {
  return (<div className="due"><span className={'pill ' + x.state}>{x.state === 'unknown' ? 'needs info' : x.state}</span>
    <span className="what"><b>{x.title}</b><small>{dueText(x)}</small><small>{x.nextKm !== null ? `Next at ${km(x.nextKm)}` : ''}{x.nextKm !== null && x.nextDate ? ' or ' : x.nextDate ? 'Next ' : ''}{x.nextDate ? day(x.nextDate) : ''}</small></span>{children}</div>);
}

export function Reminders({ d, edit }: P) {
  const list = reminders(d);
  return (<>
    <button className="primary add" onClick={() => edit({ table: 'reminders' })}><Plus size={18} /> Add Reminder</button>
    <Card title="Maintenance schedule">
      {!list.length && <Empty text="Add one, for example engine oil every 1,500 km." />}
      {list.map(x => <DueLine key={x.id} x={x}>
        <span className="actions">
          <button className="ghost" onClick={() => edit({ table: 'maintenance', rec: { Date: today(), Category: x.category, Reminder_ID: x.reminder?.Reminder_ID || '', Odometer: odometer(d) ?? '', Parts_Cost: '', Labour_Cost: '', Total_Cost: '', Description: '', Parts_Replaced: '', Workshop: '', Next_Service_Date: '', Next_Service_Odometer: '', Notes: '' } })}><CheckCircle2 size={16} /> Done</button>
          {x.reminder && <button className="ghost" aria-label="Edit reminder" onClick={() => edit({ table: 'reminders', rec: x.reminder! })}><Pencil size={14} /></button>}
        </span>
      </DueLine>)}
      <small className="muted">"Done" opens a maintenance record; saving it moves the reminder forward. Reminders show inside the app only.</small>
    </Card>
  </>);
}

export function Reports({ d }: P) {
  const [[f, t], setRange] = useState(['', '']);
  const rows = timeline(d).filter(e => inRange(e.date, f, t));
  const fuel = d.fuel.filter(r => inRange(r.Date, f, t));
  const m = mileage(d.fuel), segs = m.segments.filter(s => inRange(s.date, f, t));
  const km_ = segs.reduce((s, x) => s + x.km, 0), litres = segs.reduce((s, x) => s + x.litres, 0), cost = segs.reduce((s, x) => s + x.cost, 0);
  const dist = f || t ? Object.entries(monthlyDistance(d)).filter(([k]) => inRange(k, f.slice(0, 7), t.slice(0, 7))).reduce((s, x) => s + x[1], 0) : distance(d);
  const by = (table: string) => sum(rows.filter(e => e.table === table));
  const months = sumBy(rows, e => e.date.slice(0, 7), e => e.counted), years = sumBy(rows, e => e.date.slice(0, 4), e => e.counted);
  const fuelMonths = Object.values(sumBy(fuel, r => r.Date.slice(0, 7), r => Number(r.Total_Cost)));
  const top = (table: string) => sorter(rows.filter(e => e.table === table), 'high').slice(0, 5);
  const list = (title: string, items: [string, ReactNode][]) => <Card title={title}>{items.length ? <table><tbody>{items.map(([a, b], i) => <tr key={i}><td>{a}</td><td>{b}</td></tr>)}</tbody></table> : <Empty />}</Card>;
  return (<>
    <Range from={f} to={t} set={(a, b) => setRange([a, b])} />
    <div className="filters no-print">
      <button className="tile" onClick={() => download(`bikelog-${today()}.csv`, toCsv(rows.map(e => ({ Date: e.date, Type: e.type, Category: e.category, Description: e.description, Odometer: e.odometer ?? '', Amount: e.amount, Counted_In_Total: e.counted, ID: e.id }))))}><Download size={16} /> CSV</button>
      <button className="tile" onClick={() => window.print()}><Download size={16} /> PDF (print)</button>
    </div>
    <div className="stats">
      <Stat label={f || t ? 'Spent in range' : 'Lifetime spend'} value={rs(sum(rows))} sub="Excludes bike purchase price" />
      <Stat label="Fuel" value={rs(by('fuel'))} /><Stat label="Maintenance" value={rs(by('maintenance'))} /><Stat label="Repairs" value={rs(by('repairs'))} />
      <Stat label="Fuel efficiency" value={kmpl(litres ? km_ / litres : null)} /><Stat label="Fuel cost per km" value={km_ ? 'Rs. ' + (cost / km_).toFixed(2) : '—'} />
      <Stat label="Average monthly fuel" value={fuelMonths.length ? rs(fuelMonths.reduce((a, b) => a + b, 0) / fuelMonths.length) : '—'} sub="Months with a refill" />
      <Stat label="Distance travelled" value={km(dist)} />
    </div>
    <div className="two">
      {list('Monthly expenditure', Object.keys(months).sort().reverse().map(k => [k, rs(months[k])]))}
      {list('Yearly expenditure', Object.keys(years).sort().reverse().map(k => [k, rs(years[k])]))}
      {list('Most expensive maintenance', top('maintenance').map(e => [`${e.category}, ${day(e.date)}`, rs(e.amount)]))}
      {list('Most expensive repairs', top('repairs').map(e => [`${e.category}, ${day(e.date)}`, rs(e.amount)]))}
      {list('Parts replacement history', rows.filter(e => e.table === 'parts').map(e => [`${e.description}, ${day(e.date)}`, km(e.odometer)]))}
    </div>
  </>);
}

export function BikePage({ d, all, s, edit }: P) {
  const b = d.bikes[0];
  const bikes = all.bikes.filter(x => (x.Status || 'Active') === 'Active');
  return (<>
    {bikes.length > 1 && <div className="filters"><select value={s.bike} onChange={e => update(st => { st.bike = e.target.value; })} aria-label="Motorcycle">{bikes.map(x => <option key={x.Bike_ID} value={x.Bike_ID}>{x.Name}</option>)}</select></div>}
    <Card title={b?.Name || 'Your motorcycle'} action={<button className="ghost" onClick={() => edit({ table: 'bikes', rec: b })}><Pencil size={14} /> {b ? 'Edit' : 'Set up'}</button>}>
      {b?.Photo && <img className="photo" src={b.Photo} alt={b.Name} />}
      {b ? <table><tbody>{[['Manufacturer', b.Manufacturer], ['Model', b.Model], ['Year', b.Year], ['Registration', b.Registration], ['Engine', b.CC && b.CC + ' cc'], ['Purchased', b.Purchase_Date && day(b.Purchase_Date)], ['Purchase price', b.Purchase_Price && rs(b.Purchase_Price)], ['Initial odometer', km(num(b.Initial_Odometer))], ['Current odometer', km(odometer(d))], ['Fuel', b.Fuel_Type], ['Notes', b.Notes]].map(([k, v]) => <tr key={k}><td>{k}</td><td>{v || '—'}</td></tr>)}</tbody></table> : <Empty text="Add your bike's details." />}
    </Card>
    {b && <button className="ghost" onClick={() => edit({ table: 'bikes' })}><Plus size={16} /> Add another motorcycle</button>}
  </>);
}

export function SyncPage({ s, all, syncing }: P) {
  const [url, setUrl] = useState(s.url), [key, setKey] = useState(s.key), [msg, setMsg] = useState('');
  const invalid = TABLES.flatMap(t => (s.data[t] || []).filter(r => r._errors && r.Status === 'Active').map(r => ({ t, r })));
  const dupes = Object.values(all.fuel.filter(r => r.Status === 'Active').reduce<Record<string, Rec[]>>((m, r) => { (m[[r.Bike_ID, r.Date, r.Odometer, r.Litres, r.Total_Cost].join()] ||= []).push(r); return m; }, {})).filter(x => x.length > 1);
  const connect = () => {
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(url.trim()) && !url.startsWith('http://localhost')) return setMsg('The URL should start with https://script.google.com and end in /exec.');
    update(st => {
      if (st.url && st.url !== url.trim()) { st.data = { fuel: [], maintenance: [], repairs: [], parts: [], expenses: [], bikes: [], reminders: [] }; }
      st.url = url.trim(); st.key = key.trim(); st.syncError = '';
    });
    setMsg(''); sync();
  };
  return (<>
    <Card title="Status">
      <p>Last successful sync: <b>{s.lastSync ? new Date(s.lastSync).toLocaleString('en-GB') : 'never'}</b></p>
      <p>Waiting to be sent: <b>{s.outbox.length}</b></p>
      {s.syncError && <p className="error">{s.syncError}. Your entries are safe on this device and will be retried.</p>}
      <button className="primary" disabled={syncing || !s.url} onClick={() => sync()}><RefreshCw size={16} className={syncing ? 'spin' : ''} /> {syncing ? 'Syncing…' : 'Sync now'}</button>
      <p className="muted">Automatic sync runs after each save, when you open the app and every 3 minutes while it is open. Sheet edits appear at the next sync.</p>
    </Card>
    {s.outbox.filter(o => o.conflict).map(o => <Card key={o.opId} title="Conflict: choose a version">
      <p>{o.conflict!.message} ({o.table}).</p>
      <table><thead><tr><th>Field</th><th>This device</th><th>Google Sheet</th></tr></thead><tbody>
        {Object.keys(o.data).filter(k => !k.startsWith('_') && !/_At$|Photo/.test(k) && String(o.data[k] ?? '') !== String(o.conflict!.server?.[k] ?? '')).map(k => <tr key={k}><td>{k}</td><td>{String(o.data[k])}</td><td>{String(o.conflict!.server?.[k] ?? '(removed)')}</td></tr>)}
      </tbody></table>
      <div className="filters"><button className="tile" onClick={() => resolve(o.opId, true)}>Keep this device's</button><button className="tile" onClick={() => resolve(o.opId, false)}>Keep the Sheet's</button></div>
    </Card>)}
    {s.outbox.some(o => o.error) && <Card title="Rejected by the sheet"><ul className="plain">{s.outbox.filter(o => o.error).map(o => <li key={o.opId}>{o.table} {o.data.Date || o.data.Title || ''}: {o.error}. Edit the record to fix it.</li>)}</ul></Card>}
    {invalid.length > 0 && <Card title="Sheet rows that need fixing (not counted)"><ul className="plain">{invalid.map(({ t, r }) => <li key={Object.values(r)[0] as string}>{t}, {r.Date || r.Replacement_Date || 'no date'}: {r._errors.join('; ')}</li>)}</ul></Card>}
    {dupes.length > 0 && <Card title="Possible duplicate refills"><ul className="plain">{dupes.map((x, i) => <li key={i}>{day(x[0].Date)}: {x.length} identical entries of {x[0].Litres} L</li>)}</ul></Card>}
    {s.notices.length > 0 && <Card title="Notices" action={<button className="ghost" onClick={() => update(st => { st.notices = []; })}>Dismiss</button>}><ul className="plain">{s.notices.map((n, i) => <li key={i}>{n}</li>)}</ul></Card>}
    <Card title="Connect your Google Sheet">
      <label><span>Web app URL</span><input value={url} onChange={e => setUrl(e.target.value)} placeholder="https://script.google.com/macros/s/…/exec" /></label>
      <label><span>Access key</span><input type="password" value={key} onChange={e => setKey(e.target.value)} autoComplete="off" /></label>
      {msg && <p className="error">{msg}</p>}
      <button className="primary" onClick={connect}>Save and sync</button>
      <p className="muted">Setup steps are in the README. The key stays on this device.</p>
    </Card>
  </>);
}

export function Settings({ s, all }: P) {
  return (<>
    <Card title="Appearance"><div className="filters">
      {(['dark', 'light'] as const).map(t => <button key={t} className={s.theme === t ? 'primary' : 'tile'} onClick={() => update(st => { st.theme = t; })}>{t === 'dark' ? 'Dark' : 'Light'}</button>)}
    </div></Card>
    <Card title="Backup and export">
      <p className="muted">Includes entries that have not synced yet.</p>
      <button className="tile" onClick={() => download(`bikelog-backup-${today()}.json`, JSON.stringify(all, null, 2), 'application/json')}><Download size={16} /> Full backup (JSON)</button>
      <div className="filters">{TABLES.map(t => <button key={t} className="ghost" disabled={!all[t].length} onClick={() => download(`${t}.csv`, toCsv(all[t]))}>{t}.csv</button>)}</div>
    </Card>
    <Card title="Defaults"><p>Currency: PKR. Time zone: Asia/Karachi.</p></Card>
  </>);
}
