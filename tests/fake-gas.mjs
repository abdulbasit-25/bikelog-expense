// In-memory stand-in for the parts of Apps Script used by Code.gs.
import fs from 'node:fs'; import vm from 'node:vm'; import crypto from 'node:crypto';

export function createBackend() {
  const sheets = {};
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  function makeSheet(name) {
    const g = [], f = []; let max = 1000;
    const width = () => Math.max(0, ...g.map(r => r.length));
    const last = () => { for (let i = g.length; i > 0; i--) if ((g[i - 1] || []).some(v => v !== '' && v !== undefined)) return i; return 0; };
    const get = (r, c) => g[r]?.[c] ?? '';
    const put = (r, c, v) => {
      (g[r] ||= []);
      for (let i = 0; i < c; i++) g[r][i] ??= '';
      const fmt = f[r]?.[c];
      if (typeof v === 'string' && v.startsWith("'")) v = v.slice(1);
      else if (fmt !== '@' && isDate(v)) v = new Date(v + 'T00:00:00+05:00'); // Sheets converts to a date
      g[r][c] = v;
    };
    const range = (r, c, n = 1, m = 1) => { if (r + n - 1 > max) throw new Error('Range is outside the sheet'); return {
      getValues: () => Array.from({ length: n }, (_, i) => Array.from({ length: m }, (_, j) => get(r - 1 + i, c - 1 + j))),
      setValues(v) { v.forEach((row, i) => row.forEach((x, j) => put(r - 1 + i, c - 1 + j, x))); return this; },
      setNumberFormats(v) { v.forEach((row, i) => row.forEach((x, j) => { (f[r - 1 + i] ||= [])[c - 1 + j] = x; })); return this; },
      setNumberFormat(x) { if (n < 50) for (let i = 0; i < n; i++) (f[r - 1 + i] ||= [])[c - 1] = x; return this; },
      setFontWeight() { return this; },
    }; };
    return {
      getName: () => name, getRange: range, getLastRow: last, getLastColumn: width, getMaxRows: () => max, insertRowsAfter(_, n) { max += n; }, setFrozenRows() {},
      getDataRange: () => range(1, 1, Math.max(last(), 1), Math.max(width(), 1)),
      appendRow(row) { const r = last(); if (r >= max) max = r + 1; row.forEach((v, c) => put(r, c, v)); },
      deleteRows(at, n) { g.splice(at - 1, n); }, grid: g,
    };
  }
  const ss = { getSheetByName: n => sheets[n] || null, insertSheet: n => (sheets[n] = makeSheet(n)), setSpreadsheetTimeZone() {}, getSpreadsheetTimeZone: () => 'Asia/Karachi' };
  const props = {};
  const ctx = {
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; }, deleteProperty: k => { delete props[k]; } }) },
    Utilities: { getUuid: () => crypto.randomUUID(), formatDate: (d, tz) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(d) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ScriptApp: { getProjectTriggers: () => [], deleteTrigger() {}, newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create() {} }) }) }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this; } }) },
    Logger: { log() {} },
  };
  vm.createContext(ctx);
  // Dates made by the host must pass `instanceof Date` inside the script.
  ctx.Date = Date;
  vm.runInContext(fs.readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), ctx);
  ctx.setup();
  return {
    ctx, sheets, key: props.ACCESS_KEY,
    post: body => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify(body) } }).text),
    /** Type a row into a sheet by hand, by column name. */
    typeRow(sheet, obj) {
      const sh = sheets[sheet], head = sh.grid[0];
      const row = head.map(h => obj[h] ?? ''); const at = sh.getLastRow() + 1;
      sh.getRange(at, 1, 1, row.length).setValues([row]); return at;
    },
    cell(sheet, rowNum, col) { const sh = sheets[sheet]; return sh.grid[rowNum - 1][sh.grid[0].indexOf(col)]; },
    setCell(sheet, rowNum, col, v) { const sh = sheets[sheet]; sh.getRange(rowNum, sh.grid[0].indexOf(col) + 1).setValues([[v]]); },
  };
}
