import { useEffect, useState } from 'react';
import { Data, ID, PREFIX, Rec, Table, TABLES, emptyData } from './types';

export type Op = { opId: string; table: Table; id: string; data: Rec; baseRev: string | null; sent: Rec[]; error?: string; conflict?: { server: Rec | null; message: string } };
export type State = {
  url: string; key: string; bike: string; theme: 'dark' | 'light';
  data: Data; outbox: Op[]; lastSync: string; syncError: string; notices: string[];
};
const KEY = 'bikelog.v1';
const blank = (): State => ({ url: '', key: '', bike: 'BIKE-1', theme: 'dark', data: emptyData(), outbox: [], lastSync: '', syncError: '', notices: [] });

export function load(): State {
  const raw = localStorage.getItem(KEY);
  if (!raw) return blank();
  try { return { ...blank(), ...JSON.parse(raw) }; }
  catch {
    localStorage.setItem(KEY + '.damaged.' + Date.now(), raw); // keep it for recovery, never overwrite
    return blank();
  }
}
const listeners = new Set<() => void>();
let syncing = false;
const emit = () => listeners.forEach(f => f());
/** Always reads fresh so two open tabs cannot overwrite each other's queue. Throws if the phone cannot store. */
export function update(fn: (s: State) => void) {
  const s = load();
  fn(s);
  localStorage.setItem(KEY, JSON.stringify(s));
  emit();
}

export function resetApp() {
  clearTimeout(retry);
  retry = undefined;
  failures = 0;
  syncing = false;
  localStorage.removeItem(KEY);
  emit();
}

export function useStore() {
  const [, set] = useState(0);
  useEffect(() => {
    const f = () => set(n => n + 1);
    listeners.add(f); window.addEventListener('storage', f); window.addEventListener('online', f); window.addEventListener('offline', f);
    return () => { listeners.delete(f); window.removeEventListener('storage', f); window.removeEventListener('online', f); window.removeEventListener('offline', f); };
  }, []);
  const s = load();
  return { s, view: overlay(s), syncing };
}

/** Sheet snapshot plus everything still waiting to be sent. */
export function overlay(s: State): Data {
  const out = emptyData();
  for (const t of TABLES) {
    const map = new Map((s.data[t] || []).map(r => [r[ID[t]], r]));
    s.outbox.filter(o => o.table === t).forEach(o => map.set(o.id, { ...o.data, _rev: o.baseRev, _pending: true }));
    out[t] = [...map.values()];
  }
  return out;
}

export const uid = (p: string) => p + '-' + (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const newId = (t: Table) => uid(PREFIX[t]);
const strip = (r: Rec) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('_')));

/** Queue a create, edit or delete. `baseRev` is the version the user was looking at. */
export function save(table: Table, rec: Rec, baseRev: string | null) {
  update(s => {
    const id = rec[ID[table]] || newId(table);
    const now = new Date().toISOString();
    const data = { ...strip(rec), [ID[table]]: id, Created_At: rec.Created_At || now, Updated_At: now, Status: rec.Status || 'Active' };
    if (table !== 'bikes') data.Bike_ID = rec.Bike_ID || s.bike;
    const op = s.outbox.find(o => o.table === table && o.id === id);
    if (op) { op.sent = [...op.sent, op.data].slice(-10); op.data = data; op.opId = uid('OP'); delete op.error; }
    else s.outbox.push({ opId: uid('OP'), table, id, data, baseRev, sent: [] });
  });
  setTimeout(sync, 50);
}
export const remove = (table: Table, rec: Rec) => save(table, { ...rec, Status: 'Deleted' }, rec._rev ?? null);

export function resolve(opId: string, keepMine: boolean) {
  update(s => {
    const op = s.outbox.find(o => o.opId === opId);
    if (!op?.conflict) return;
    if (keepMine) { op.baseRev = op.conflict.server?._rev ?? null; delete op.conflict; }
    else {
      const rows = s.data[op.table].filter(r => r[ID[op.table]] !== op.id);
      s.data[op.table] = op.conflict.server ? [...rows, op.conflict.server] : rows;
      s.outbox = s.outbox.filter(o => o !== op);
    }
  });
  setTimeout(sync, 50);
}

async function call(url: string, key: string, ops: Op[]) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  try {
    // text/plain avoids a CORS preflight, which Apps Script cannot answer.
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, signal: ctl.signal,
      body: JSON.stringify({ key, ops: ops.map(({ opId, table, id, data, baseRev, sent }) => ({ opId, table, id, data, baseRev, sent })) }) });
    if (!res.ok) throw new Error('Server replied ' + res.status);
    const body = await res.json().catch(() => { throw new Error('Unexpected reply. Check the web app URL and that access is set to "Anyone".'); });
    if (!body.ok) throw new Error(body.error || 'Sync failed');
    return body;
  } finally { clearTimeout(timer); }
}

let retry: any, failures = 0;
export async function sync() {
  const first = load();
  if (syncing || !first.url || !first.key) return;
  if (!navigator.onLine) return emit();
  syncing = true; emit();
  clearTimeout(retry);
  const run = async () => {
    const start = load();
    const batch = start.outbox.filter(o => !o.conflict).slice(0, 40);
    const body = await call(start.url, start.key, batch);
    let more = false;
    update(s => {
      if (s.url !== start.url) return;
      for (const res of body.results) {
        const sent = batch.find(o => o.opId === res.opId)!;
        const op = s.outbox.find(o => o.table === sent.table && o.id === sent.id);
        if (!op) continue;
        if (res.status === 'ok') {
          if (op.opId === sent.opId) s.outbox = s.outbox.filter(o => o !== op);
          else { op.baseRev = res.rev; more = true; } // edited again while sending
        } else if (res.status === 'conflict') op.conflict = { server: res.server, message: res.message };
        else op.error = res.message;
      }
      // Tell the user about rows that vanished from the sheet instead of dropping them quietly.
      for (const t of TABLES) {
        const now = new Set(body.data[t].map((r: Rec) => r[ID[t]]));
        const gone = (s.data[t] || []).filter(r => !now.has(r[ID[t]]) && !s.outbox.some(o => o.id === r[ID[t]]));
        if (gone.length) s.notices.push(`${gone.length} ${t} record(s) were removed from Google Sheets on ${new Date().toLocaleDateString()}. Use the sheet's version history to restore them.`);
      }
      s.data = body.data;
      if (!s.data.bikes.some(b => b.Bike_ID === s.bike) && s.data.bikes[0]) s.bike = s.data.bikes[0].Bike_ID;
      s.lastSync = new Date().toISOString();
      s.syncError = '';
      if (s.outbox.filter(o => !o.conflict && !o.error).length) more = true;
    });
    return more;
  };
  let again = false;
  try {
    again = !!(await (navigator.locks ? navigator.locks.request('bikelog-sync', run) : run()));
    failures = 0;
  } catch (e: any) {
    const message = e?.name === 'AbortError' ? 'Google took too long to reply' : e?.message === 'Failed to fetch' ? 'Could not reach Google' : e?.message || String(e);
    update(s => { s.syncError = message; });
    retry = setTimeout(sync, [5000, 15000, 60000, 300000][Math.min(failures++, 3)]);
  } finally { syncing = false; emit(); }
  if (again) setTimeout(sync, 300);
}
