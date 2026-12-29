import { useState } from 'react';
import { X, Trash2 } from 'lucide-react';
import { ID, Rec, Table } from './types';
import { forBike, num, today, odometer, readings, timeline, total } from './calc';
import { load, newId, overlay, remove, save } from './store';

type F = { k: string; label: string; type?: 'num' | 'date' | 'area' | 'bool' | 'select' | 'list'; req?: boolean; options?: string[]; more?: boolean; def?: any };
export const MAINTENANCE = ['Engine oil change', 'Oil filter', 'Air filter', 'Chain cleaning', 'Chain lubrication', 'Chain adjustment', 'Brake adjustment', 'Brake pad replacement', 'Clutch adjustment', 'Spark plug', 'Battery service', 'Tyre inspection', 'General service'];
const REPAIRS = ['Engine', 'Clutch', 'Carburettor', 'Electrical', 'Wiring', 'Headlight', 'Indicators', 'Brake system', 'Suspension', 'Tyre puncture', 'Wheel bearing', 'Chain and sprocket', 'Bodywork', 'Accident'];
const PARTS = ['Front tyre', 'Rear tyre', 'Battery', 'Spark plug', 'Chain', 'Sprocket', 'Brake pads', 'Clutch plates', 'Headlight', 'Indicators'];
const odo: F = { k: 'Odometer', label: 'Odometer (km)', type: 'num' };
const notes: F = { k: 'Notes', label: 'Notes', type: 'area', more: true };
const money: F[] = [{ k: 'Parts_Cost', label: 'Parts cost (Rs.)', type: 'num' }, { k: 'Labour_Cost', label: 'Labour cost (Rs.)', type: 'num' }];
const date = (k = 'Date'): F => ({ k, label: 'Date', type: 'date', req: true });

export const FORMS: Record<Table, { title: string; fields: F[] }> = {
  fuel: { title: 'fuel', fields: [date(), { ...odo }, { k: 'Litres', label: 'Litres', type: 'num', req: true }, { k: 'Total_Cost', label: 'Total paid (Rs.)', type: 'num', req: true }, { k: 'Price_Per_Litre', label: 'Price per litre (auto)', type: 'num' }, { k: 'Full_Tank', label: 'Filled to full tank', type: 'bool' }, { k: 'Missed_Previous', label: 'I missed logging a refill before this', type: 'bool', more: true }, { k: 'Fuel_Station', label: 'Fuel station', type: 'list', more: true }, { k: 'Fuel_Type', label: 'Fuel type', type: 'list', options: ['Petrol', 'Hi-octane'], def: 'Petrol', more: true }, notes] },
  maintenance: { title: 'maintenance', fields: [date(), odo, { k: 'Category', label: 'Category', type: 'list', options: MAINTENANCE, req: true }, { k: 'Description', label: 'Description' }, ...money, { k: 'Total_Cost', label: 'Total (Rs.)', type: 'num' }, { k: 'Parts_Replaced', label: 'Parts replaced', more: true }, { k: 'Workshop', label: 'Workshop or mechanic', type: 'list', more: true }, { k: 'Next_Service_Date', label: 'Next service date', type: 'date', more: true }, { k: 'Next_Service_Odometer', label: 'Next service odometer', type: 'num', more: true }, notes] },
  repairs: { title: 'repair', fields: [date(), odo, { k: 'Repair_Type', label: 'Repair type', type: 'list', options: REPAIRS, req: true }, { k: 'Severity', label: 'Severity', type: 'select', options: ['Minor', 'Major'], def: 'Minor' }, { k: 'Problem', label: 'Problem' }, { k: 'Work_Performed', label: 'Work performed' }, ...money, { k: 'Total_Cost', label: 'Total (Rs.)', type: 'num' }, { k: 'Parts_Replaced', label: 'Parts replaced', more: true }, { k: 'Workshop', label: 'Workshop or mechanic', type: 'list', more: true }, { k: 'Warranty', label: 'Warranty', more: true }, notes] },
  parts: { title: 'part replacement', fields: [date('Replacement_Date'), odo, { k: 'Part_Name', label: 'Part', type: 'list', options: PARTS, req: true }, { k: 'Brand', label: 'Brand' }, { k: 'Specification', label: 'Model or specification' }, ...money, { k: 'Workshop', label: 'Workshop', type: 'list', more: true }, { k: 'Expected_Interval_KM', label: 'Expected life (km)', type: 'num', more: true }, notes] },
  expenses: { title: 'expense', fields: [date(), { k: 'Category', label: 'Category', type: 'list', options: ['Accessories', 'Registration', 'Insurance', 'Token tax', 'Washing', 'Other'], req: true }, { k: 'Amount', label: 'Amount (Rs.)', type: 'num', req: true }, { k: 'Description', label: 'Description' }, odo, notes] },
  bikes: { title: 'motorcycle', fields: [{ k: 'Name', label: 'Name', req: true }, { k: 'Manufacturer', label: 'Manufacturer' }, { k: 'Model', label: 'Model' }, { k: 'Year', label: 'Year', type: 'num' }, { k: 'Registration', label: 'Registration number' }, { k: 'CC', label: 'Engine (cc)', type: 'num' }, { k: 'Purchase_Date', label: 'Purchase date', type: 'date' }, { k: 'Purchase_Price', label: 'Purchase price (Rs.)', type: 'num' }, { k: 'Initial_Odometer', label: 'Initial odometer', type: 'num' }, { k: 'Current_Odometer', label: 'Current odometer', type: 'num' }, { k: 'Fuel_Type', label: 'Fuel type', def: 'Petrol' }, { k: 'Notes', label: 'Notes', type: 'area' }] },
  reminders: { title: 'reminder', fields: [{ k: 'Title', label: 'Title', req: true }, { k: 'Category', label: 'Maintenance category', type: 'list', options: MAINTENANCE, req: true }, { k: 'Interval_KM', label: 'Every (km)', type: 'num' }, { k: 'Interval_Days', label: 'Every (days, 90 = 3 months)', type: 'num' }, { k: 'Last_Service_Date', label: 'Last done on', type: 'date' }, { k: 'Last_Service_Odometer', label: 'Last done at (km)', type: 'num' }] },
};

export type Editing = { table: Table; rec?: Rec };

async function shrink(file: File) {
  const img = await createImageBitmap(file);
  for (let size = 640, q = 0.75; size >= 200; size -= 110, q -= 0.08) {
    const k = Math.min(1, size / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL('image/jpeg', q);
    if (url.length < 45000) return url; // a sheet cell holds 50,000 characters
  }
  return '';
}

export function RecordForm({ edit, close, done }: { edit: Editing; close: () => void; done: (msg: string) => void }) {
  const { table, rec } = edit;
  const def = FORMS[table];
  const isNew = !rec?._rev && !rec?._pending;
  const dateKey = table === 'parts' ? 'Replacement_Date' : 'Date';
  // Captured once, so a background sync cannot change what this edit is compared against.
  const [base] = useState(() => rec?._rev ?? null);
  const [view] = useState(() => overlay(load()));
  const bike = forBike(view, load().bike);
  const [v, setV] = useState<Rec>(() => {
    const init: Rec = {};
    def.fields.forEach(f => (init[f.k] = f.def ?? (f.type === 'bool' ? false : f.type === 'date' && f.req ? today() : '')));
    return { ...init, ...rec };
  });
  const auto = (k: string, r: Rec) => r[k] === '' || r[k] === undefined;
  const [priceTyped, setPriceTyped] = useState(() => !!rec?.Price_Per_Litre && Math.abs(rec.Price_Per_Litre * rec.Litres - rec.Total_Cost) > 1);
  const [totalTyped, setTotalTyped] = useState(() => !!rec && !auto('Total_Cost', rec) && Number(rec.Total_Cost) !== (num(rec.Parts_Cost) ?? 0) + (num(rec.Labour_Cost) ?? 0));
  const [asPart, setAsPart] = useState('');
  const [error, setError] = useState('');
  const [sure, setSure] = useState(false);

  const set = (k: string, value: any) => {
    const next = { ...v, [k]: value };
    if (table === 'fuel') {
      if (k === 'Price_Per_Litre') setPriceTyped(value !== '');
      else if (!priceTyped && (k === 'Litres' || k === 'Total_Cost')) next.Price_Per_Litre = +next.Litres > 0 && next.Total_Cost !== '' ? +(next.Total_Cost / next.Litres).toFixed(2) : '';
    }
    if (table === 'maintenance' || table === 'repairs') {
      if (k === 'Total_Cost') setTotalTyped(value !== '');
      else if (!totalTyped && (k === 'Parts_Cost' || k === 'Labour_Cost')) next.Total_Cost = next.Parts_Cost === '' && next.Labour_Cost === '' ? '' : total({ ...next, Total_Cost: '' });
    }
    setV(next);
  };

  // Odometer sanity check against neighbouring dates.
  let warning = '';
  const km = num(v.Odometer);
  if (km !== null && v[dateKey] && table !== 'bikes' && table !== 'reminders') {
    const others = { ...bike, [table]: bike[table].filter(r => r[ID[table]] !== v[ID[table]]) };
    const all = readings(others);
    const before = all.filter(r => r.date < v[dateKey]).map(r => r.km), after = all.filter(r => r.date > v[dateKey]).map(r => r.km);
    if (before.length && km < Math.max(...before)) warning = `Lower than an earlier reading of ${Math.max(...before)} km.`;
    else if (after.length && km > Math.min(...after)) warning = `Higher than a later reading of ${Math.min(...after)} km.`;
  }
  if (table === 'fuel' && v.Price_Per_Litre && v.Litres && Math.abs(v.Price_Per_Litre * v.Litres - v.Total_Cost) > 2) warning += ' Price × litres does not match the total paid.';
  if (v[dateKey] > today()) warning += ' This date is in the future.';

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const out: Rec = { ...v };
    for (const f of def.fields) {
      if (f.type === 'num' && out[f.k] !== '') out[f.k] = Number(out[f.k]);
      if (f.req && String(out[f.k]).trim() === '') return setError(`${f.label} is required.`);
      if (f.type === 'num' && out[f.k] !== '' && (!isFinite(out[f.k]) || out[f.k] < 0)) return setError(`${f.label} must be a positive number.`);
    }
    if (table === 'fuel' && !(out.Litres > 0)) return setError('Litres must be above zero.');
    if (table === 'reminders' && !out.Interval_KM && !out.Interval_Days) return setError('Enter a distance interval, a day interval, or both.');
    if (!out[ID[table]]) out[ID[table]] = table === 'bikes' && !view.bikes.length ? load().bike : newId(table);
    try {
      save(table, out, base);
      if (asPart.trim()) save('parts', { Part_Name: asPart.trim(), Replacement_Date: out.Date, Odometer: out.Odometer, Workshop: out.Workshop || '', Linked_Record_ID: out[ID[table]], Parts_Cost: out.Parts_Cost ?? '', Labour_Cost: out.Labour_Cost ?? '' }, null);
    } catch { return setError('This device could not store the record (storage full or blocked). It has NOT been saved.'); }
    done(load().url ? 'Saved on this device. Sending to Google Sheets…' : 'Saved on this device only. Connect Google Sheets to back it up.');
    close();
  };

  const suggestions = (f: F) => [...new Set([...(f.options || []), ...view[table].map(r => r[f.k]).filter(Boolean)])];
  const field = (f: F) => (
    <label key={f.k} className={f.type === 'bool' ? 'check' : f.type === 'area' ? 'wide' : ''}>
      {f.type === 'bool' ? <><input type="checkbox" name={f.k} checked={!!v[f.k]} onChange={e => set(f.k, e.target.checked)} /> {f.label}</> : <>
        <span>{f.label}{f.req ? ' *' : ''}</span>
        {f.type === 'area' ? <textarea name={f.k} value={v[f.k]} onChange={e => set(f.k, e.target.value)} />
          : f.type === 'select' ? <select name={f.k} value={v[f.k]} onChange={e => set(f.k, e.target.value)}>{f.options!.map(o => <option key={o}>{o}</option>)}</select>
          : <input name={f.k} type={f.type === 'date' ? 'date' : f.type === 'num' ? 'number' : 'text'} inputMode={f.type === 'num' ? 'decimal' : undefined} step="any" min={f.type === 'num' ? 0 : undefined}
              list={f.type === 'list' ? 'dl-' + f.k : undefined} value={v[f.k]} placeholder={f.k === 'Odometer' && odometer(bike) !== null ? `last ${odometer(bike)}` : ''} onChange={e => set(f.k, e.target.value)} />}
        {f.type === 'list' && <datalist id={'dl-' + f.k}>{suggestions(f).map(o => <option key={o} value={o} />)}</datalist>}
      </>}
    </label>
  );
  const linkable = table === 'parts' ? timeline(bike).filter(e => e.table === 'maintenance' || e.table === 'repairs' || e.table === 'expenses').slice(0, 30) : [];

  return (
    <div className="modal" onClick={close}>
      <form className="sheet" onClick={e => e.stopPropagation()} onSubmit={submit} noValidate>
        <header><h2>{isNew ? 'Add' : 'Edit'} {def.title}</h2><button type="button" className="icon" aria-label="Close" onClick={close}><X /></button></header>
        <div className="grid2">{def.fields.filter(f => !f.more).map(field)}</div>
        {table === 'parts' && <label className="wide"><span>Cost already counted in another entry?</span>
          <select value={v.Linked_Record_ID || ''} onChange={e => set('Linked_Record_ID', e.target.value)}>
            <option value="">No, count this cost</option>
            {linkable.map(e => <option key={e.id} value={e.id}>{e.date} · {e.category} · Rs. {e.amount}</option>)}
          </select></label>}
        {(table === 'maintenance' || table === 'repairs') && isNew && <label className="wide"><span>Also add to Parts History (part name)</span><input value={asPart} list="dl-part" onChange={e => setAsPart(e.target.value)} /><datalist id="dl-part">{PARTS.map(p => <option key={p} value={p} />)}</datalist></label>}
        {table === 'bikes' && <label className="wide"><span>Photo</span><input type="file" accept="image/*" onChange={async e => e.target.files?.[0] && set('Photo', await shrink(e.target.files[0]))} />{v.Photo && <img className="photo" src={v.Photo} alt="Motorcycle" />}</label>}
        {def.fields.some(f => f.more) && <details><summary>More details</summary><div className="grid2">{def.fields.filter(f => f.more).map(field)}</div></details>}
        {warning && <p className="warn">{warning}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        <footer>
          {!isNew && table !== 'bikes' && <button type="button" className="danger" onClick={() => { if (!sure) return setSure(true); remove(table, { ...rec!, _rev: base }); done('Marked as deleted. The row stays in your sheet.'); close(); }}><Trash2 size={16} /> {sure ? 'Tap again to delete' : 'Delete'}</button>}
          <button className="primary" type="submit">Save</button>
        </footer>
      </form>
    </div>
  );
}
