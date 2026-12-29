/** BIKELOG backend. Paste into Extensions > Apps Script of your spreadsheet, then run setup() once. */
var TZ = 'Asia/Karachi';

// column name : type  (t text, n number, d date, b yes/no, s timestamp)
var TABLES = {
  fuel: { sheet: 'Fuel_Logs', prefix: 'FUE', cols: 'Fuel_ID:t Bike_ID:t Date:d Odometer:n Litres:n Total_Cost:n Price_Per_Litre:n Fuel_Station:t Full_Tank:b Fuel_Type:t Notes:t Created_At:s Updated_At:s Status:t Missed_Previous:b', need: ['Date', 'Litres', 'Total_Cost'] },
  maintenance: { sheet: 'Maintenance_Logs', prefix: 'MNT', cols: 'Maintenance_ID:t Bike_ID:t Date:d Odometer:n Category:t Description:t Parts_Replaced:t Parts_Cost:n Labour_Cost:n Total_Cost:n Workshop:t Next_Service_Date:d Next_Service_Odometer:n Notes:t Created_At:s Updated_At:s Status:t Reminder_ID:t', need: ['Date', 'Category'] },
  repairs: { sheet: 'Repair_Logs', prefix: 'REP', cols: 'Repair_ID:t Bike_ID:t Date:d Odometer:n Repair_Type:t Severity:t Problem:t Work_Performed:t Parts_Replaced:t Parts_Cost:n Labour_Cost:n Total_Cost:n Workshop:t Warranty:t Notes:t Created_At:s Updated_At:s Status:t', need: ['Date', 'Repair_Type'] },
  parts: { sheet: 'Parts_History', prefix: 'PRT', cols: 'Part_ID:t Bike_ID:t Part_Name:t Brand:t Specification:t Replacement_Date:d Odometer:n Parts_Cost:n Labour_Cost:n Workshop:t Expected_Interval_KM:n Notes:t Created_At:s Updated_At:s Status:t Linked_Record_ID:t', need: ['Part_Name', 'Replacement_Date'] },
  expenses: { sheet: 'Other_Expenses', prefix: 'EXP', cols: 'Expense_ID:t Bike_ID:t Date:d Category:t Description:t Odometer:n Amount:n Notes:t Created_At:s Updated_At:s Status:t', need: ['Date', 'Amount'] },
  bikes: { sheet: 'Bikes', prefix: 'BIKE', cols: 'Bike_ID:t Name:t Manufacturer:t Model:t Year:n Registration:t CC:n Purchase_Date:d Purchase_Price:n Initial_Odometer:n Fuel_Type:t Notes:t Status:t Current_Odometer:n Photo:t Created_At:s Updated_At:s', need: ['Name'] },
  reminders: { sheet: 'Reminders', prefix: 'REM', cols: 'Reminder_ID:t Bike_ID:t Title:t Category:t Interval_KM:n Interval_Days:n Last_Service_Date:d Last_Service_Odometer:n Next_Due_Date:d Next_Due_Odometer:n Status:t Updated_At:s Created_At:s', need: ['Title'] }
};

function columns(name) {
  return TABLES[name].cols.split(' ').map(function (c) { var p = c.split(':'); return { k: p[0], t: p[1] }; });
}

/* ---------- setup ---------- */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TZ);
  Object.keys(TABLES).forEach(function (name) {
    ensureSheet(ss, TABLES[name].sheet, columns(name).map(function (c) { return c.k; }));
    var sh = ss.getSheetByName(TABLES[name].sheet);
    var head = headers(sh);
    columns(name).forEach(function (c) {
      var at = head.indexOf(c.k);
      if (at < 0) return;
      var fmt = c.t === 'd' ? 'yyyy-mm-dd' : c.t === 'n' ? '0.##' : c.t === 'b' ? 'General' : '@';
      sh.getRange(2, at + 1, sh.getMaxRows() - 1, 1).setNumberFormat(fmt);
    });
  });
  ensureSheet(ss, 'Settings', ['Setting_Key', 'Setting_Value', 'Updated_At']);
  ensureSheet(ss, 'Sync_Log', ['Sync_ID', 'Timestamp', 'Direction', 'Operation', 'Record_ID', 'Status', 'Error_Message']);
  var settings = ss.getSheetByName('Settings');
  if (settings.getLastRow() < 2) {
    settings.appendRow(['Currency', 'PKR', now()]);
    settings.appendRow(['Timezone', TZ, now()]);
    settings.appendRow(['Schema_Version', '1', now()]);
  }
  var props = PropertiesService.getScriptProperties();
  if (!props.getProperty('ACCESS_KEY')) {
    props.setProperty('ACCESS_KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  }
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'periodicCheck') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('periodicCheck').timeBased().everyMinutes(5).create();
  showKey();
}

function showKey() {
  Logger.log('Your access key: ' + PropertiesService.getScriptProperties().getProperty('ACCESS_KEY'));
}

/** Run if the key may have leaked. Old devices stop working until given the new one. */
function resetKey() {
  PropertiesService.getScriptProperties().deleteProperty('ACCESS_KEY');
  PropertiesService.getScriptProperties().setProperty('ACCESS_KEY', (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''));
  showKey();
}

function ensureSheet(ss, title, head) {
  var sh = ss.getSheetByName(title) || ss.insertSheet(title);
  var have = sh.getLastColumn() ? headers(sh) : [];
  var missing = head.filter(function (h) { return have.indexOf(h) < 0; });
  if (missing.length) {
    sh.getRange(1, have.length + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
}

/* ---------- value handling ---------- */
function now() { return new Date().toISOString(); }

function headers(sh) {
  return sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (h) { return String(h).trim(); });
}

function validDate(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return false;
  var d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
  return d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3];
}

/** Returns a clean value, or the raw text (and records an error) if it cannot be understood. */
function clean(v, type, key, errors, tz) {
  if (v === null || v === undefined || v === '') return type === 'b' ? false : '';
  if (v instanceof Date) {
    if (type === 's') return v.toISOString();
    return Utilities.formatDate(v, tz || TZ, 'yyyy-MM-dd');
  }
  if (type === 'n') {
    var n = typeof v === 'number' ? v : Number(String(v).replace(/rs\.?|pkr|km|,|\s/gi, ''));
    if (!isFinite(n) || n < 0) { errors.push(key + ' is not a valid positive number'); return String(v); }
    return n;
  }
  if (type === 'b') return v === true || /^(true|yes|y|1)$/i.test(String(v).trim());
  var s = String(v).trim();
  if (type === 'd' && !validDate(s)) errors.push(key + ' is not a valid date (use YYYY-MM-DD)');
  return s;
}

function normalise(name, raw, tz) {
  var errors = [], rec = {};
  columns(name).forEach(function (c) { rec[c.k] = clean(raw[c.k], c.t, c.k, errors, tz); });
  if (!rec.Status) rec.Status = 'Active';
  TABLES[name].need.forEach(function (k) {
    if (rec[k] === '') errors.push(k + ' is missing');
  });
  if (name === 'fuel' && rec.Litres === 0) errors.push('Litres must be above zero');
  return { rec: rec, errors: errors };
}

/** Fingerprint of a record's content. Detects edits made directly in the sheet. */
function revision(name, rec) {
  var s = columns(name).filter(function (c) { return c.t !== 's'; })
    .map(function (c) { return JSON.stringify(rec[c.k]); }).join('|');
  var h1 = 2166136261, h2 = 5381;
  for (var i = 0; i < s.length; i++) {
    h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0;
    h2 = (Math.imul(h2, 33) + s.charCodeAt(i)) >>> 0;
  }
  return h1.toString(36) + '.' + h2.toString(36) + '.' + s.length;
}

function cellFormat(t) { return t === 'd' ? 'yyyy-mm-dd' : t === 'n' ? '0.##' : t === 'b' ? 'General' : '@'; }

function setCell(sh, row, col, value, type) {
  var cell = sh.getRange(row, col, 1, 1);
  cell.setNumberFormats([[cellFormat(type)]]);
  // Stops text such as "=..." from being run as a formula.
  if (type === 't' && /^[=+\-@']/.test(String(value))) value = "'" + value;
  cell.setValues([[value]]);
}

/* ---------- reading ---------- */
function readSheet(ss, name) {
  var sh = ss.getSheetByName(TABLES[name].sheet);
  if (!sh) throw new Error('Sheet ' + TABLES[name].sheet + ' is missing. Run setup().');
  var values = sh.getDataRange().getValues();
  var head = values[0].map(function (h) { return String(h).trim(); });
  return { sh: sh, head: head, values: values };
}

function rowObject(head, row) {
  var o = {};
  head.forEach(function (h, i) { o[h] = row[i]; });
  return o;
}

function isBlankRow(head, row) {
  return row.every(function (v, i) { return v === '' || v === false || head[i] === ''; });
}

/** Gives manually typed rows an ID and timestamps. Only fills empty or duplicated system cells. */
function adoptRows(ss, name, onlyRows) {
  var t = readSheet(ss, name), cols = columns(name), idKey = cols[0].k, seen = {}, count = 0;
  var bikeId = null;
  for (var i = 1; i < t.values.length; i++) {
    var row = t.values[i];
    if (isBlankRow(t.head, row)) continue;
    var o = rowObject(t.head, row);
    var id = String(o[idKey] || '').trim();
    var fill = {};
    if (!id || seen[id]) {
      fill[idKey] = TABLES[name].prefix + '-' + Utilities.getUuid();
      log(ss, 'Sheet to App', id ? 'Duplicate ID replaced' : 'ID assigned', fill[idKey], 'OK', id ? 'Row copied from ' + id : '');
      count++;
    }
    seen[fill[idKey] || id] = true;
    if (name !== 'bikes' && !o.Bike_ID) {
      if (bikeId === null) bikeId = defaultBike(ss);
      fill.Bike_ID = bikeId;
    }
    if (!o.Created_At) fill.Created_At = now();
    if (!o.Updated_At || (onlyRows && onlyRows.indexOf(i + 1) >= 0)) fill.Updated_At = now();
    if (!o.Status) fill.Status = 'Active';
    cols.forEach(function (c) {
      var at = t.head.indexOf(c.k);
      if (at >= 0 && fill[c.k] !== undefined) setCell(t.sh, i + 1, at + 1, fill[c.k], c.t);
    });
  }
  return count;
}

function defaultBike(ss) {
  var t = readSheet(ss, 'bikes');
  for (var i = 1; i < t.values.length; i++) {
    var id = rowObject(t.head, t.values[i]).Bike_ID;
    if (id) return String(id);
  }
  return 'BIKE-1';
}

function listRecords(ss, name) {
  var t = readSheet(ss, name), tz = ss.getSpreadsheetTimeZone(), idKey = columns(name)[0].k, out = [];
  for (var i = 1; i < t.values.length; i++) {
    if (isBlankRow(t.head, t.values[i])) continue;
    var n = normalise(name, rowObject(t.head, t.values[i]), tz);
    if (!n.rec[idKey]) continue;
    n.rec._rev = revision(name, n.rec);
    if (n.errors.length) n.rec._errors = n.errors;
    out.push(n.rec);
  }
  return out;
}

/* ---------- writing ---------- */
function applyOp(ss, op) {
  var name = op.table;
  if (!TABLES[name]) return { status: 'error', message: 'Unknown table' };
  var cols = columns(name), idKey = cols[0].k, tz = ss.getSpreadsheetTimeZone();
  var incoming = normalise(name, op.data || {}, tz);
  if (!incoming.rec[idKey] || incoming.rec[idKey] !== op.id) return { status: 'error', message: 'Missing record ID' };
  if (incoming.errors.length && incoming.rec.Status === 'Active') return { status: 'error', message: incoming.errors.join('; ') };

  var t = readSheet(ss, name), idAt = t.head.indexOf(idKey), rowNum = 0, current = null;
  for (var i = 1; i < t.values.length; i++) {
    if (String(t.values[i][idAt]).trim() === op.id) {
      rowNum = i + 1;
      current = normalise(name, rowObject(t.head, t.values[i]), tz).rec;
      break;
    }
  }
  var wanted = revision(name, incoming.rec);
  if (current) {
    var have = revision(name, current);
    if (have === wanted) return { status: 'ok', rev: have, operation: 'Already saved' };
    var mine = (op.sent || []).map(function (p) { return revision(name, normalise(name, p, tz).rec); });
    if (have !== op.baseRev && mine.indexOf(have) < 0) {
      current._rev = have;
      return { status: 'conflict', server: current, message: 'Changed in Google Sheets or on another device' };
    }
  } else if (op.baseRev) {
    return { status: 'conflict', server: null, message: 'This row was removed from Google Sheets' };
  }

  var rec = incoming.rec;
  rec.Created_At = (current && current.Created_At) || rec.Created_At || now();
  rec.Updated_At = now();
  if (!rowNum) rowNum = Math.max(t.sh.getLastRow(), 1) + 1;
  if (rowNum > t.sh.getMaxRows()) t.sh.insertRowsAfter(t.sh.getMaxRows(), 500);
  cols.forEach(function (c) {
    var at = t.head.indexOf(c.k);
    if (at >= 0) setCell(t.sh, rowNum, at + 1, rec[c.k], c.t);
  });
  return { status: 'ok', rev: wanted, operation: current ? (rec.Status === 'Active' ? 'Update' : 'Delete') : 'Create' };
}

/** Keeps Next_Due columns in the Reminders sheet current. */
function refreshReminders(ss) {
  var t = readSheet(ss, 'reminders');
  var logs = listRecords(ss, 'maintenance').filter(function (m) { return m.Status === 'Active' && !m._errors; });
  listRecords(ss, 'reminders').forEach(function (r) {
    var lastDate = r.Last_Service_Date, lastKm = r.Last_Service_Odometer, latest = null;
    logs.forEach(function (m) {
      var match = m.Bike_ID === r.Bike_ID && (m.Reminder_ID === r.Reminder_ID || (!m.Reminder_ID && r.Category && m.Category === r.Category));
      if (match && (!lastDate || m.Date >= lastDate)) { lastDate = m.Date; if (m.Odometer !== '') lastKm = m.Odometer; latest = m; }
    });
    var nextKm = latest && latest.Next_Service_Odometer !== '' ? latest.Next_Service_Odometer :
      (r.Interval_KM && lastKm !== '' ? lastKm + r.Interval_KM : '');
    var nextDate = latest && latest.Next_Service_Date ? latest.Next_Service_Date : '';
    if (!nextDate && r.Interval_Days && lastDate) {
      nextDate = new Date(Date.parse(lastDate + 'T00:00:00Z') + r.Interval_Days * 864e5).toISOString().slice(0, 10);
    }
    if (nextKm === r.Next_Due_Odometer && nextDate === r.Next_Due_Date) return;
    var idAt = t.head.indexOf('Reminder_ID');
    for (var i = 1; i < t.values.length; i++) {
      if (String(t.values[i][idAt]) !== r.Reminder_ID) continue;
      var a = t.head.indexOf('Next_Due_Date'), b = t.head.indexOf('Next_Due_Odometer');
      if (a >= 0) setCell(t.sh, i + 1, a + 1, nextDate, 'd');
      if (b >= 0) setCell(t.sh, i + 1, b + 1, nextKm, 'n');
    }
  });
}

function log(ss, direction, operation, id, status, message) {
  var sh = ss.getSheetByName('Sync_Log');
  if (!sh) return;
  sh.appendRow([Utilities.getUuid(), now(), direction, operation, id, status, message || '']);
  if (sh.getLastRow() > 2000) sh.deleteRows(2, 500);
}

/* ---------- triggers ---------- */
function onEdit(e) {
  if (!e || !e.range) return;
  var title = e.range.getSheet().getName();
  var name = Object.keys(TABLES).filter(function (k) { return TABLES[k].sheet === title; })[0];
  if (!name) return;
  var rows = [];
  for (var r = e.range.getRow(); r < e.range.getRow() + e.range.getNumRows(); r++) if (r > 1) rows.push(r);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return; // periodicCheck or the next sync will catch it
  try { adoptRows(e.source, name, rows); } finally { lock.releaseLock(); }
}

function periodicCheck() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    Object.keys(TABLES).forEach(function (n) { adoptRows(ss, n); });
    refreshReminders(ss);
  } finally { lock.releaseLock(); }
}

/* ---------- web app ---------- */
function reply(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function doGet() { return reply({ ok: true, app: 'BIKELOG', note: 'Send requests from the app.' }); }

function doPost(e) {
  try {
    var body = JSON.parse(e.postData.contents);
    var key = PropertiesService.getScriptProperties().getProperty('ACCESS_KEY');
    if (!key || body.key !== key) return reply({ ok: false, error: 'Wrong access key' });
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) return reply({ ok: false, error: 'Sheet is busy, will retry' });
    try {
      var results = (body.ops || []).map(function (op) {
        var res;
        try { res = applyOp(ss, op); } catch (err) { res = { status: 'error', message: String(err.message || err) }; }
        res.opId = op.opId;
        if (res.operation !== 'Already saved') log(ss, 'App to Sheet', res.operation || 'Write', op.id, res.status === 'ok' ? 'OK' : res.status, res.message);
        return res;
      });
      Object.keys(TABLES).forEach(function (n) { adoptRows(ss, n); });
      refreshReminders(ss);
      SpreadsheetApp.flush(); // writes are committed before we report success
      var data = {};
      Object.keys(TABLES).forEach(function (n) { data[n] = listRecords(ss, n); });
      return reply({ ok: true, results: results, data: data, serverTime: now() });
    } finally { lock.releaseLock(); }
  } catch (err) {
    return reply({ ok: false, error: String(err.message || err) });
  }
}
