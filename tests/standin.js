// An in-memory stand-in for a Google Sheet and the Apps Script services, so the real backend/Code.gs can be run
// on a computer. Used by backend_test.js and by local_server.js (which serves the app for browser tests).
// All people in it are made up.
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const crypto = require('crypto');

function Sheet(name, rows, formulas) {
  this.name = name;
  this.v = rows.map(r => r.slice());
  this.f = {}; // "r,c" -> R1C1 formula
  (formulas || []).forEach(([r, c, f]) => { this.f[r + ',' + c] = f; });
  this.maxRows = Math.max(this.v.length, 1);
  this.frozen = 0;
}
Sheet.prototype.width = function () { return this.v.reduce((m, r) => Math.max(m, r.length), 0); };
Sheet.prototype.getName = function () { return this.name; };
Sheet.prototype.getLastRow = function () {
  for (let r = this.v.length - 1; r >= 0; r--) {
    if (this.v[r].some((x, c) => (x !== '' && x != null) || this.f[(r + 1) + ',' + (c + 1)])) return r + 1;
  }
  return 0;
};
Sheet.prototype.getLastColumn = function () { return this.width(); };
Sheet.prototype.getMaxRows = function () { return this.maxRows; };
Sheet.prototype.insertRowsAfter = function (after, n) { this.maxRows += n; };
Sheet.prototype.setFrozenRows = function (n) { this.frozen = n; };
Sheet.prototype.hideSheet = function () { this.hidden = true; };
Sheet.prototype.getDataRange = function () { return this.getRange(1, 1, Math.max(this.getLastRow(), 1), Math.max(this.width(), 1)); };
Sheet.prototype.cell = function (r, c) { const row = this.v[r - 1]; const x = row ? row[c - 1] : ''; return x == null ? '' : x; };
Sheet.prototype.put = function (r, c, x) {
  if (r > this.maxRows) throw new Error('write past the last row');
  while (this.v.length < r) this.v.push([]);
  const row = this.v[r - 1];
  while (row.length < c) row.push('');
  // Like Sheets: a leading apostrophe marks the entry as text and is not part of the value.
  row[c - 1] = typeof x === 'string' && x.charAt(0) === "'" ? x.slice(1) : x;
};
Sheet.prototype.col = function (name) { return this.v[0].indexOf(name) + 1; };
Sheet.prototype.find = function (keyCol, value) {
  const c = this.col(keyCol);
  for (let r = 2; r <= this.v.length; r++) if (String(this.cell(r, c)) === String(value)) return r;
  return 0;
};
Sheet.prototype.at = function (keyCol, value, name) { const r = this.find(keyCol, value); return r ? this.cell(r, this.col(name)) : undefined; };
Sheet.prototype.getRange = function (r, c, nr, nc) {
  const sh = this; nr = nr || 1; nc = nc || 1;
  const each = fn => { const out = []; for (let i = 0; i < nr; i++) { const line = []; for (let j = 0; j < nc; j++) line.push(fn(r + i, c + j)); out.push(line); } return out; };
  const range = {
    getValues: () => each((a, b) => sh.f[a + ',' + b] ? sh.calc(a, b) : sh.cell(a, b)),
    getValue: () => sh.f[r + ',' + c] ? sh.calc(r, c) : sh.cell(r, c),
    getFormula: () => sh.f[r + ',' + c] || '',
    getFormulasR1C1: () => each((a, b) => sh.f[a + ',' + b] || ''),
    setFormulaR1C1: f => { sh.f[r + ',' + c] = f; sh.put(r, c, ''); return range; },
    setValue: x => { delete sh.f[r + ',' + c]; sh.put(r, c, x); return range; },
    setValues: vals => { vals.forEach((line, i) => line.forEach((x, j) => sh.put(r + i, c + j, x))); return range; },
    setFontWeight: () => range,
    setNumberFormat: () => range
  };
  return range;
};
// A formula cell shows a marker when the row has a key, and nothing when it does not (enough for these tests).
Sheet.prototype.calc = function (r) { return this.cell(r, 1) === '' ? '' : '(calculated)'; };

function Book(sheets) { this.sheets = sheets; this.offset = 0; this.mail = []; this.quota = 100; }
Book.prototype.getSheetByName = function (n) { return this.sheets.find(s => s.name === n) || null; };
Book.prototype.getSheets = function () { return this.sheets; };
Book.prototype.getSpreadsheetTimeZone = function () { return 'America/Chicago'; };
Book.prototype.insertSheet = function (n) { const s = new Sheet(n, [[]]); s.maxRows = 1000; this.sheets.push(s); return s; };
Book.prototype.tab = function (n) { return this.getSheetByName(n); };
/** Moves the clock forward. The cache forgets what has run out, and sign-ins age. */
Book.prototype.later = function (minutes) { this.offset += minutes * 60000; };

function fmt(d, tz, pattern) {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(d).reduce((o, x) => (o[x.type] = x.value, o), {});
  return pattern.replace('yyyy', p.year).replace('MM', p.month).replace('dd', p.day).replace('HH', p.hour).replace('mm', p.minute);
}
function chicagoMidnight(s) { return new Date(s + 'T06:00:00Z'); } // good enough for tests: CST

/** Runs backend/Code.gs against the book. Returns { post(body), get(params), ctx }. */
function run(book, opts) {
  opts = opts || {};
  const props = book.props = book.props || {}, cache = book.cache = book.cache || {};
  const nowMs = () => Date.now() + book.offset;
  class FakeDate extends Date {
    constructor(...a) { if (a.length === 0) super(nowMs()); else super(...a); }
    static now() { return nowMs(); }
  }
  const ctx = {
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: text => ({ text, setMimeType() { return this; } }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({
      get: k => (cache[k] && cache[k].until > nowMs() ? cache[k].v : null),
      put: (k, v, seconds) => { cache[k] = { v, until: nowMs() + (seconds || 600) * 1000 }; }
    }) },
    SpreadsheetApp: { openById: () => book, getActiveSpreadsheet: () => null, flush: () => {} },
    LockService: { getScriptLock: () => ({ waitLock: () => { if (book.lockBusy) throw new Error('busy'); }, releaseLock: () => {} }) },
    MailApp: {
      getRemainingDailyQuota: () => book.quota,
      sendEmail: m => { if (book.quota < 1) throw new Error('quota'); book.quota -= 1; book.mail.push(m); if (opts.onMail) opts.onMail(m); }
    },
    Utilities: {
      formatDate: fmt,
      parseDate: s => chicagoMidnight(s),
      base64Decode: b => Buffer.from(b, 'base64'),
      DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, x) => Array.from(crypto.createHash('sha256').update(typeof x === 'string' ? Buffer.from(x, 'utf8') : Buffer.from(x)).digest()),
      computeHmacSha256Signature: (v, k) => Array.from(crypto.createHmac('sha256', k).update(v).digest()),
      base64EncodeWebSafe: b => Buffer.from(b).toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      getUuid: () => crypto.randomUUID(),
      newBlob: buf => ({ getDataAsString: () => Buffer.from(buf).toString('utf8') })
    },
    console, Date: FakeDate, JSON, Math, String, Object, Array, parseInt, isNaN
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'backend', 'Code.gs'), 'utf8'), ctx);
  return {
    ctx,
    post: body => JSON.parse(ctx.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } }).text),
    get: params => JSON.parse(ctx.doGet({ parameter: params || {} }).text)
  };
}

/** The six-digit code in the newest email to an address. */
function codeFrom(book, email) {
  for (let i = book.mail.length - 1; i >= 0; i--) {
    if (book.mail[i].to === email) { const m = book.mail[i].body.match(/\b(\d{6})\b/); return m ? m[1] : ''; }
  }
  return '';
}

const LISTS = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'sheet', 'lists.json'), 'utf8'));
const FORM_HEAD = ['Person ID', 'Name', 'Updated', 'Entered by', 'Interests', 'Skills', 'Instrument', 'Other skill', 'Hopes', 'Serve whom', 'Free when', 'How often', 'Serves now', 'Load', 'Anything else', 'Keep from coordinators'];
const PEOPLE_HEAD = ['Person ID', 'Name', 'Email', 'Phone', 'Household', 'Role', 'Leads', 'Active'];

/** A small parish of made-up people. */
function freshBook(appBundle) {
  const people = new Sheet('People', [
    PEOPLE_HEAD,
    ['P0001', 'Rowan Abbott', 'rector@example.org', '920-555-0101', 'Abbott', 'Administrator', '', ''],
    ['P0002', 'Jordan Bell', 'office@example.org', '920-555-0102', 'Bell', 'Administrator', '', ''],
    ['P0003', 'Marisol Vega', 'marisol@example.org', '920-555-0103', 'Vega', 'Coordinator', 'Worship', ''],
    ['P0004', 'Desmond Okafor', 'desmond@example.org', '920-555-0104', 'Okafor', 'Coordinator', 'Outreach; Hospitality & Fellowship', ''],
    ['P0005', 'Hattie Lindqvist', 'hattie@example.org', '920-555-0105', 'Lindqvist', '', '', ''],
    ['P0006', 'Pat Nakamura', 'nakamura@example.org', '920-555-0106', 'Nakamura', '', '', ''],
    ['P0007', 'Sam Nakamura', 'nakamura@example.org', '920-555-0106', 'Nakamura', '', '', ''],
    ['P0008', 'Theo Brandt', 'theo@example.org', '920-555-0108', 'Brandt', '', '', ''],
    ['P0009', 'Ines Calloway', 'ines@example.org', '920-555-0109', 'Calloway', '', '', ''],
    ['P0010', 'Walter Finch', '', '920-555-0110', 'Finch', '', '', ''],
    ['P0011', 'Gone Away', 'gone@example.org', '', '', '', '', 'No']
  ]);
  people.maxRows = 1000;
  const row = (id, o) => FORM_HEAD.map(h => h === 'Person ID' ? id : (o[h] || ''));
  const formRows = [
    FORM_HEAD,
    row('P0005', { Updated: '2026-11-02 10:15', Interests: 'Worship; Pastoral Care', Skills: 'Singing; Public reading and speaking', Hopes: 'A steady routine', 'Serve whom': 'Older adults', 'Free when': 'Sunday morning', 'How often': 'About monthly', 'Serves now': 'Altar Guild', Load: 'About right', 'Anything else': 'My husband died in March, so go gently.' }),
    row('P0008', { Updated: '2026-11-03 09:00', Interests: 'Worship; Outreach', Skills: 'Technology, A/V, photo, and video', Hopes: 'Learn something new', 'Free when': 'Sunday morning; Weekday evenings', 'How often': 'Weekly', Load: 'I could do more' }),
    row('P0009', { Updated: '2026-11-04 14:30', Interests: 'Worship', Skills: 'Playing an instrument', Instrument: 'Cello', Hopes: 'Feeling needed and useful', 'How often': 'A few times a year', 'Keep from coordinators': 'Yes' }),
    row('P0006', { Updated: '2026-11-05 08:00', 'Entered by': 'Jordan Bell', Interests: 'Hospitality & Fellowship', Skills: 'Cooking and food preparation', 'How often': 'About monthly' })
  ];
  const formulas = [];
  for (let r = 2; r <= 40; r++) formulas.push([r, 2, '=IF(RC[-1]="","",IFERROR(INDEX(People!C2,MATCH(RC[-1],People!C1,0)),"?"))']);
  while (formRows.length < 40) formRows.push(FORM_HEAD.map(() => ''));
  const form = new Sheet('Time and Talents', formRows, formulas);
  form.maxRows = 1000;
  const listRows = [['List', 'Code', 'Label', 'Detail', 'Order', 'Active']];
  Object.keys(LISTS).forEach(list => LISTS[list].forEach((x, i) => listRows.push([list, x[0], x[1], x[2], i + 1, ''])));
  listRows.push(['Skill', 'Juggling', 'Juggling', '', 99, 'No']);
  const lists = new Sheet('Lists', listRows); lists.maxRows = 1000;
  const settings = new Sheet('Settings', [['Setting', 'Value'], ['Form opening words', 'Tell us what you enjoy.'], ['Something private', 'not for the browser']]);
  settings.maxRows = 100;
  const bundle = appBundle || JSON.stringify({ css: 'p{}', js: 'var x = "Screens ok";' });
  const b64 = Buffer.from(bundle, 'utf8').toString('base64');
  const appRows = [['Screens']];
  for (let i = 0; i < b64.length; i += 30000) appRows.push([b64.slice(i, i + 30000)]);
  const app = new Sheet('App', appRows);
  return new Book([people, form, lists, settings, app]);
}

module.exports = { Sheet, Book, run, codeFrom, freshBook, chicagoMidnight, LISTS, FORM_HEAD, PEOPLE_HEAD };
