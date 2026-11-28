/**
 * Trinity Episcopal Church, Oshkosh: the back end of the serving app ("Serving at Trinity").
 *
 * The app's page lives outside Google and talks to this script. The screens are kept in the sheet's "App" tab,
 * so they can change without redeploying. This script runs as the account that owns the sheet, so nobody who
 * uses the app needs access to the sheet itself.
 *
 * What is different from the Earth & Altar hub this was built from:
 *   1. Nobody is handed whole tabs. "load" returns views, and each view is built here for the person asking.
 *      A parishioner gets their own record. A coordinator gets the people who named their ministry area, and only
 *      their interests and skills. An administrator (the Rector and the Office Manager) gets everything.
 *   2. Changes are checked here against the same roles. The screens are public code and protect nothing.
 *   3. Sign-in is a six-digit code sent to the person's email. Administrators also need a password.
 *   4. A sign-in runs out after a set time.
 */
var HUB_ID = 'PUT_THE_SPREADSHEET_ID_HERE'; // only used if the script is not attached to the sheet
var PARISH = 'Trinity Episcopal Church';
var APP_NAME = 'Serving at Trinity';
var OFFICE = 'the church office at 920-231-2420';
var SHELL_VERSION = 1;

var APP_TAB = 'App';
var LOG_TAB = 'Log';
var ACCESS_TAB = 'Access';
var PEOPLE_TAB = 'People';
var FORM_TAB = 'Time and Talents';
var LISTS_TAB = 'Lists';
var SETTINGS_TAB = 'Settings';
var LOG_HEAD = ['When', 'Who', 'Tab', 'Item', 'Field', 'From', 'To', 'Note'];
var ACCESS_HEAD = ['Email', 'Sign-in', 'Setup code', 'Changed', 'Session key', 'Code', 'Code expires'];
var PRIVATE_TABS = [APP_TAB, ACCESS_TAB, LOG_TAB];
/** The only tabs an administrator can change with a plain "write". Form answers go through "saveform". */
var ADMIN_TABS = [PEOPLE_TAB, LISTS_TAB, SETTINGS_TAB];

/**
 * The three roles, from the Role column of the People tab. A blank Role means Parishioner.
 *   Administrator: sees and changes everything. Meant for the Rector and the Office Manager only.
 *   Coordinator:   leads one or more ministry areas, named in the Leads column.
 *   Parishioner:   sees and changes only their own record.
 */
var ROLES = ['Administrator', 'Coordinator', 'Parishioner'];
/** How long a sign-in lasts, in hours. */
var LIFETIME_HOURS = { Administrator: 12, Coordinator: 24 * 14, Parishioner: 24 * 30 };
var CODE_MINUTES = 10;
var MAX_TRIES = 6;
var LOCKED = 'Too many tries. Wait fifteen minutes and try again.';

/** The Time and Talents tab: which columns hold choices, and which list on the Lists tab each one draws from. */
var FORM_MULTI = { 'Interests': 'Interest', 'Skills': 'Skill', 'Hopes': 'Hope', 'Serve whom': 'Serve whom', 'Free when': 'Free when' };
var FORM_ONE = { 'How often': 'How often', 'Load': 'Load' };
var FORM_TEXT = { 'Instrument': 100, 'Other skill': 200, 'Serves now': 500, 'Anything else': 2000 };
var FORM_FLAG = 'Keep from coordinators';
/** What a coordinator may see of another person's answers. Everything else stays with the administrators. */
var COORDINATOR_SEES = ['Interests', 'Skills', 'Instrument', 'Other skill'];
var PUBLIC_SETTINGS = ['Form opening words', 'Form closing words'];

var MEMO = {};

/** The page on GitHub asks for the screens here. They hold no data. */
function doGet(e) {
  MEMO = {};
  var p = (e && e.parameter) || {};
  if (p.op !== 'app') return json_({ ok: true, shell: SHELL_VERSION });
  try {
    var b = JSON.parse(readApp_(hub_()));
    b.ok = true; b.shell = SHELL_VERSION;
    return json_(b);
  } catch (err) {
    return json_({ ok: false, error: 'The screens could not be loaded. ' + String(err && err.message || err) });
  }
}

/** Everything else arrives here as JSON. Only asking for a code, signing in, and first-time setup work without a sign-in. */
function doPost(e) {
  MEMO = {};
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'That request could not be read.' }); }
  try {
    if (!req || typeof req !== 'object') throw new Error('That request could not be read.');
    var ss = hub_(), op = req.op;
    if (op === 'sendcode') return json_(sendCode_(ss, req));
    if (op === 'signin') return json_(signIn_(ss, req));
    if (op === 'setup') return json_(setup_(ss, req));
    var user = auth_(ss, req);
    if (op === 'load') return json_(load_(ss, req, user));
    if (op === 'saveform') return json_(saveForm_(ss, req, user));
    if (op === 'write') return json_(write_(ss, req, user));
    if (op === 'password') return json_(changePassword_(ss, req, user));
    if (op === 'setupcode') return json_(issueSetupCode_(ss, req, user));
    if (op === 'signout') return json_(signOutEverywhere_(ss, user));
    return json_({ ok: false, error: 'Unknown request.' });
  } catch (err2) {
    return json_({ ok: false, error: String(err2 && err2.message || err2), auth: !!(err2 && err2.auth) });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function hub_() {
  var ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (err) { ss = null; }
  return ss || SpreadsheetApp.openById(HUB_ID);
}

function readApp_(ss) {
  var sh = ss.getSheetByName(APP_TAB);
  if (!sh) throw new Error('The sheet has no "App" tab.');
  var last = sh.getLastRow();
  if (last < 2) throw new Error('The "App" tab is empty.');
  var vals = sh.getRange(2, 1, last - 1, 1).getValues();
  var b64 = '';
  for (var i = 0; i < vals.length; i++) b64 += String(vals[i][0] || '').replace(/\s+/g, '');
  return Utilities.newBlob(Utilities.base64Decode(b64)).getDataAsString('UTF-8');
}

/* ---------- small helpers ---------- */
function str_(x) { return String(x === null || x === undefined ? '' : x).replace(/^\s+|\s+$/g, ''); }
function email_(x) { return String(x === null || x === undefined ? '' : x).replace(/\s+/g, '').toLowerCase(); }
function split_(x) {
  var out = [], parts = String(x === null || x === undefined ? '' : x).split(';');
  for (var i = 0; i < parts.length; i++) { var s = str_(parts[i]); if (s) out.push(s); }
  return out;
}
function isDate_(x) { return Object.prototype.toString.call(x) === '[object Date]'; }
function now_() { return new Date().getTime(); }
function stamp_(ss) { return Utilities.formatDate(new Date(), ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd HH:mm'); }
function text_(x) {
  return String(x === null || x === undefined ? '' : x).replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').replace(/^\s+|\s+$/g, '');
}

function cell_(x, tz) {
  if (isDate_(x)) {
    if (isNaN(x.getTime())) return '';
    var s = Utilities.formatDate(x, tz, 'yyyy-MM-dd HH:mm');
    return s.slice(11) === '00:00' ? s.slice(0, 10) : s;
  }
  return x === null || x === undefined ? '' : x;
}

/** A tab read as rows keyed by the names in its first row. Rows with a blank first cell are skipped. */
function table_(ss, tab) {
  if (MEMO['t:' + tab]) return MEMO['t:' + tab];
  var sh = ss.getSheetByName(tab), out = { sh: sh, head: [], rows: [] };
  if (sh) {
    var tz = ss.getSpreadsheetTimeZone(), v = sh.getDataRange().getValues();
    var head = [];
    for (var c = 0; c < (v[0] || []).length; c++) head.push(str_(v[0][c]));
    out.head = head;
    for (var r = 1; r < v.length; r++) {
      if (str_(v[r][0]) === '') continue;
      var o = { _row: r + 1 };
      for (var k = 0; k < head.length; k++) if (head[k] && !(head[k] in o)) o[head[k]] = cell_(v[r][k], tz);
      out.rows.push(o);
    }
  }
  MEMO['t:' + tab] = out;
  return out;
}

/* ---------- the people, the lists, and the form answers ---------- */
function role_(x) {
  var s = str_(x).toLowerCase();
  for (var i = 0; i < ROLES.length; i++) if (ROLES[i].toLowerCase() === s) return ROLES[i];
  return 'Parishioner';
}
function people_(ss) {
  if (MEMO.people) return MEMO.people;
  var rows = table_(ss, PEOPLE_TAB).rows, out = [];
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], id = str_(r['Person ID']);
    if (!id) continue;
    out.push({
      row: r._row, id: id, name: str_(r.Name), email: email_(r.Email), phone: str_(r.Phone), household: str_(r.Household),
      role: role_(r.Role), leads: split_(r.Leads), active: !/^(no|n|false)$/i.test(str_(r.Active))
    });
  }
  MEMO.people = out;
  return out;
}
function person_(ss, id) {
  var p = people_(ss), want = str_(id);
  for (var i = 0; i < p.length; i++) if (want && p[i].id === want) return p[i];
  return null;
}
/**
 * Who an email address signs in as. Several people may share one address (a household with one mailbox), and they
 * then sign in together and see each other's records. A shared address is never given more than a parishioner's
 * access, because the app cannot tell which of them is at the keyboard.
 */
function member_(ss, email) {
  var e = email_(email);
  if (!e) return null;
  var all = people_(ss), mine = [];
  for (var i = 0; i < all.length; i++) if (all[i].active && all[i].email === e) mine.push(all[i]);
  if (!mine.length) return null;
  var alone = mine.length === 1;
  var role = alone ? mine[0].role : 'Parishioner';
  var ids = [];
  for (var k = 0; k < mine.length; k++) ids.push(mine[k].id);
  return { email: e, name: alone ? mine[0].name : e, role: role, leads: role === 'Coordinator' ? mine[0].leads : [], persons: mine, ids: ids };
}

/** The Lists tab: List | Code | Label | Detail | Order | Active. Returns { listName: [ {code, label, detail, active} ] } in order. */
function lists_(ss) {
  if (MEMO.lists) return MEMO.lists;
  var rows = table_(ss, LISTS_TAB).rows, out = {};
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], list = str_(r.List), code = str_(r.Code);
    if (!list || !code) continue;
    (out[list] = out[list] || []).push({
      code: code, label: str_(r.Label) || code, detail: str_(r.Detail), order: +r.Order || 0, n: i,
      active: !/^(no|n|false)$/i.test(str_(r.Active))
    });
  }
  for (var k in out) out[k].sort(function (a, b) { return a.order - b.order || a.n - b.n; });
  MEMO.lists = out;
  return out;
}
function settings_(ss) {
  var rows = table_(ss, SETTINGS_TAB).rows, out = {};
  for (var i = 0; i < rows.length; i++) {
    var k = str_(rows[i].Setting);
    if (PUBLIC_SETTINGS.indexOf(k) >= 0) out[k] = str_(rows[i].Value);
  }
  return out;
}
/** Every person's answers, keyed by Person ID. */
function forms_(ss) {
  if (MEMO.forms) return MEMO.forms;
  var rows = table_(ss, FORM_TAB).rows, out = {};
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], id = str_(r['Person ID']);
    if (!id || out[id]) continue;
    var f = { row: r._row, updated: str_(r.Updated), enteredBy: str_(r['Entered by']), keep: /^(yes|y|true)$/i.test(str_(r[FORM_FLAG])) };
    var n;
    for (n in FORM_MULTI) f[n] = split_(r[n]);
    for (n in FORM_ONE) f[n] = str_(r[n]);
    for (n in FORM_TEXT) f[n] = String(r[n] === undefined ? '' : r[n]);
    out[id] = f;
  }
  MEMO.forms = out;
  return out;
}
/** A person's answers as they may be sent to the browser. With "only", nothing but the named fields goes. */
function formOut_(f, only) {
  if (!f) return null;
  var out = { updated: f.updated }, n;
  if (only) {
    for (var i = 0; i < only.length; i++) out[only[i]] = f[only[i]];
    return out;
  }
  out.enteredBy = f.enteredBy;
  for (n in FORM_MULTI) out[n] = f[n];
  for (n in FORM_ONE) out[n] = f[n];
  for (n in FORM_TEXT) out[n] = f[n];
  out[FORM_FLAG] = f.keep;
  return out;
}

/* ---------- loading: each view is built for the person asking ---------- */
var VIEWS = {
  lists:   { roles: ROLES, get: viewLists_ },
  mine:    { roles: ROLES, get: viewMine_ },
  roster:  { roles: ['Administrator', 'Coordinator'], get: viewRoster_ },
  answers: { roles: ['Administrator'], get: viewAnswers_ },
  person:  { roles: ['Administrator'], get: viewPerson_ },
  log:     { roles: ['Administrator'], get: viewLog_ },
  checks:  { roles: ['Administrator'], get: viewChecks_ }
};

function load_(ss, req, user) {
  var tz = ss.getSpreadsheetTimeZone(), persons = [];
  for (var i = 0; i < user.persons.length; i++) persons.push({ id: user.persons[i].id, name: user.persons[i].name });
  var out = {
    ok: true, shell: SHELL_VERSION, me: user.email, meName: user.name, role: user.role, leads: user.leads, persons: persons,
    tz: tz, today: Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd'), data: {}
  };
  var views = req.views || [];
  if (Object.prototype.toString.call(views) !== '[object Array]') throw new Error('That request could not be read.');
  for (var k = 0; k < views.length; k++) {
    var name = String(views[k]);
    if (!Object.prototype.hasOwnProperty.call(VIEWS, name)) throw new Error('Unknown screen.');
    if (VIEWS[name].roles.indexOf(user.role) < 0) throw new Error('That screen is not part of your sign-in.');
    out.data[name] = VIEWS[name].get(ss, user, req);
  }
  return out;
}

/** The choices on the form and its opening words. No personal data. */
function viewLists_(ss) {
  var L = lists_(ss), lists = {};
  for (var k in L) {
    lists[k] = [];
    for (var i = 0; i < L[k].length; i++) if (L[k][i].active) lists[k].push({ code: L[k][i].code, label: L[k][i].label, detail: L[k][i].detail });
  }
  return { lists: lists, words: settings_(ss) };
}

/** The signed-in person's own record and answers (and those of anyone who shares their email address). */
function viewMine_(ss, user) {
  var F = forms_(ss), out = [];
  for (var i = 0; i < user.persons.length; i++) {
    var p = user.persons[i];
    out.push({ id: p.id, name: p.name, email: p.email, phone: p.phone, form: formOut_(F[p.id]) });
  }
  return out;
}

function overlap_(a, b) {
  for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) >= 0) return true;
  return false;
}
/**
 * WHO A COORDINATOR SEES. This one function is the rule, so it is the one place to change when the reporting
 * structure is settled: an active person who has answered the form, has not ticked "do not share my answers with
 * ministry coordinators", and named one of the areas this coordinator leads.
 */
function coordinatorSees_(user, person, form) {
  return !!(person.active && form && !form.keep && overlap_(form.Interests, user.leads));
}

function viewRoster_(ss, user) {
  var P = people_(ss), F = forms_(ss), out = [], i, p, f;
  if (user.role === 'Administrator') {
    var count = {};
    for (i = 0; i < P.length; i++) if (P[i].active && P[i].email) count[P[i].email] = (count[P[i].email] || 0) + 1;
    for (i = 0; i < P.length; i++) {
      p = P[i]; f = F[p.id];
      out.push({
        id: p.id, name: p.name, email: p.email, phone: p.phone, household: p.household, role: p.role, leads: p.leads, active: p.active,
        shared: !!(p.active && p.email && count[p.email] > 1), updated: f ? f.updated : '', enteredBy: f ? f.enteredBy : ''
      });
    }
    return { kind: 'all', people: out };
  }
  for (i = 0; i < P.length; i++) {
    p = P[i]; f = F[p.id];
    if (!coordinatorSees_(user, p, f)) continue;
    var o = { id: p.id, name: p.name, email: p.email, phone: p.phone, updated: f.updated };
    for (var k = 0; k < COORDINATOR_SEES.length; k++) o[COORDINATOR_SEES[k]] = f[COORDINATOR_SEES[k]];
    out.push(o);
  }
  return { kind: 'area', areas: user.leads, people: out };
}

/** For the administrators' sorter: every person's choices, without the two long written answers. */
function viewAnswers_(ss) {
  var P = people_(ss), F = forms_(ss), out = [], n;
  for (var i = 0; i < P.length; i++) {
    var f = F[P[i].id];
    if (!f) continue;
    var o = { id: P[i].id, updated: f.updated, keep: f.keep, hasNote: !!(str_(f['Serves now']) || str_(f['Anything else'])) };
    for (n in FORM_MULTI) o[n] = f[n];
    for (n in FORM_ONE) o[n] = f[n];
    o.Instrument = f.Instrument; o['Other skill'] = f['Other skill'];
    out.push(o);
  }
  return out;
}

function viewPerson_(ss, user, req) {
  var p = person_(ss, req.id);
  if (!p) throw new Error('That person is not on the People tab. Reload and try again.');
  return {
    person: { id: p.id, name: p.name, email: p.email, phone: p.phone, household: p.household, role: p.role, leads: p.leads, active: p.active },
    form: formOut_(forms_(ss)[p.id])
  };
}

function viewLog_(ss) {
  var sh = ss.getSheetByName(LOG_TAB);
  if (!sh) return [];
  var last = sh.getLastRow();
  if (last < 2) return [];
  var n = Math.min(200, last - 1), tz = ss.getSpreadsheetTimeZone();
  var v = sh.getRange(last - n + 1, 1, n, LOG_HEAD.length).getValues(), out = [];
  for (var i = v.length - 1; i >= 0; i--) {
    var line = [];
    for (var c = 0; c < v[i].length; c++) line.push(cell_(v[i][c], tz));
    out.push(line);
  }
  return out;
}

/** Things an administrator should put right, in plain sentences. */
function viewChecks_(ss) {
  var P = people_(ss), F = forms_(ss), L = lists_(ss), out = [], i, k;
  var byEmail = {}, noEmail = [], admins = 0, areas = {};
  for (i = 0; i < (L.Interest || []).length; i++) areas[L.Interest[i].code] = true;
  for (i = 0; i < P.length; i++) {
    var p = P[i];
    if (!p.active) continue;
    if (!p.email) { noEmail.push(p.name); continue; }
    (byEmail[p.email] = byEmail[p.email] || []).push(p);
  }
  for (var e in byEmail) {
    var group = byEmail[e], names = [], raised = false;
    for (k = 0; k < group.length; k++) { names.push(group[k].name); if (group[k].role !== 'Parishioner') raised = true; }
    if (group.length > 1 && raised) out.push(names.join(' and ') + ' share the address ' + e + ', so that address signs in as a parishioner only. Give the administrator or coordinator an address nobody else uses.');
    if (group.length === 1 && group[0].role === 'Administrator') {
      admins++;
      if (!access_(ss, e).signin) out.push(group[0].name + ' is an administrator and has not set a password yet. Give them a setup code.');
    }
    if (group.length === 1 && group[0].role === 'Coordinator') {
      if (!group[0].leads.length) out.push(group[0].name + ' is a coordinator, and the Leads column does not say which ministry area they lead.');
      for (k = 0; k < group[0].leads.length; k++) if (!areas[group[0].leads[k]]) out.push(group[0].name + ' leads "' + group[0].leads[k] + '", which is not one of the ministry areas on the Lists tab.');
    }
  }
  if (!admins) out.push('Nobody can sign in as an administrator. Mark at least one person Administrator on the People tab.');
  if (noEmail.length) out.push(noEmail.length + (noEmail.length === 1 ? ' person has' : ' people have') + ' no email address and cannot sign in: ' + noEmail.slice(0, 20).join(', ') + (noEmail.length > 20 ? ', and others' : '') + '.');
  for (var id in F) if (!person_(ss, id)) out.push('The Time and Talents tab has answers for ' + id + ', and nobody on the People tab has that Person ID.');
  for (var list in L) for (i = 0; i < L[list].length; i++) if (L[list][i].code.indexOf(';') >= 0) out.push('On the Lists tab, the code "' + L[list][i].code + '" has a semicolon in it. Codes cannot contain one.');
  return out;
}

/* ---------- saving the Time and Talents form ---------- */
function codes_(L, list) {
  var out = {}, items = L[list] || [];
  for (var i = 0; i < items.length; i++) out[items[i].code] = i + 1;
  return out;
}
/** Checks a set of answers against the Lists tab and returns them as cell values. Anything not on a list is refused. */
function cleanAnswers_(ss, a) {
  var L = lists_(ss), set = {}, f, v, allowed;
  if (!a || typeof a !== 'object') throw new Error('The answers could not be read.');
  for (f in FORM_MULTI) {
    var vals = a[f] === null || a[f] === undefined ? [] : a[f];
    if (Object.prototype.toString.call(vals) !== '[object Array]') throw new Error('The answers to "' + f + '" could not be read.');
    allowed = codes_(L, FORM_MULTI[f]);
    var seen = {}, keep = [];
    for (var i = 0; i < vals.length; i++) {
      v = str_(vals[i]);
      if (!allowed[v]) throw new Error('"' + v + '" is not one of the choices for "' + f + '". Reload the page and try again.');
      if (!seen[v]) { seen[v] = 1; keep.push(v); }
    }
    keep.sort(function (x, y) { return allowed[x] - allowed[y]; });
    set[f] = keep.join('; ');
  }
  for (f in FORM_ONE) {
    v = str_(a[f]);
    allowed = codes_(L, FORM_ONE[f]);
    if (v && !allowed[v]) throw new Error('"' + v + '" is not one of the choices for "' + f + '". Reload the page and try again.');
    set[f] = v;
  }
  for (f in FORM_TEXT) {
    v = text_(a[f]);
    if (v.length > FORM_TEXT[f]) throw new Error('"' + f + '" is too long. Keep it under ' + FORM_TEXT[f] + ' characters.');
    set[f] = v;
  }
  set[FORM_FLAG] = a[FORM_FLAG] === true || /^yes$/i.test(str_(a[FORM_FLAG])) ? 'Yes' : '';
  return set;
}

/**
 * A person saves their own answers. An administrator may save anyone's, for forms handed in on paper.
 * The log gets one line saying which answers changed. The answers themselves are not copied into the log.
 */
function saveForm_(ss, req, user) {
  var id = str_(req.personId), person = person_(ss, id);
  var own = user.ids.indexOf(id) >= 0;
  if (!person || !(own || user.role === 'Administrator')) throw new Error('You can fill in this form only for yourself.');
  var set = cleanAnswers_(ss, req.answers);
  return locked_(function () {
    MEMO = {};
    var tz = ss.getSpreadsheetTimeZone(), when = stamp_(ss);
    var existing = forms_(ss)[id];
    set.Updated = new Date();
    set['Entered by'] = own ? '' : user.name;
    var op;
    if (existing) op = { sheet: FORM_TAB, key: { col: 'Person ID', value: id }, set: set };
    else { set['Person ID'] = id; op = { sheet: FORM_TAB, append: { keyCol: 'Person ID' }, set: set }; }
    var plan = plan_(ss, tz, op, {}), lines = [], changed = [];
    commit_(plan, when, user.name, lines);
    for (var i = 0; i < lines.length; i++) {
      var field = lines[i][4];
      if (field === 'Updated' || field === 'Entered by' || field === 'Person ID') continue;
      if (String(lines[i][5]) !== String(lines[i][6])) changed.push(field);
    }
    var what = existing ? (changed.length ? 'Changed: ' + changed.join(', ') : 'Saved with no changes') : 'First answers';
    appendLog_(ss, [[when, user.name, FORM_TAB, person.name, 'Form', '', what, own ? '' : 'Entered by an administrator for this person']]);
    SpreadsheetApp.flush();
    MEMO = {};
    return { ok: true, id: id, updated: when };
  });
}

/* ---------- an administrator's changes to the People, Lists, and Settings tabs ---------- */
/**
 * req.ops is a list of:
 *   { sheet, headerRow (default 1), key: {col, value} | row | append: {keyCol, idCol, idPrefix, idPad},
 *     set: {columnName: value}, note, label }
 * Dates travel as 'yyyy-MM-dd'. Every op is checked before any is written. Cells holding formulas are refused.
 */
function write_(ss, req, user) {
  if (user.role !== 'Administrator') throw new Error('Only an administrator can make that change.');
  var ops = (req && req.ops) || [];
  if (Object.prototype.toString.call(ops) !== '[object Array]' || !ops.length) return { ok: false, error: 'Nothing to save.' };
  for (var i = 0; i < ops.length; i++) {
    if (!ops[i] || ADMIN_TABS.indexOf(ops[i].sheet) < 0) throw new Error('The ' + String(ops[i] && ops[i].sheet) + ' tab cannot be changed this way.');
    if (ops[i].sheet === PEOPLE_TAB) checkPersonOp_(ops[i]);
  }
  return locked_(function () {
    var tz = ss.getSpreadsheetTimeZone(), who = user.name || user.email;
    var plans = [], taken = {};
    for (var a = 0; a < ops.length; a++) plans.push(plan_(ss, tz, ops[a], taken));
    var logRows = [], results = [], when = stamp_(ss);
    for (var j = 0; j < plans.length; j++) results.push(commit_(plans[j], when, who, logRows));
    if (logRows.length) appendLog_(ss, logRows);
    SpreadsheetApp.flush();
    MEMO = {};
    return { ok: true, results: results };
  });
}

/** The People tab decides who can sign in and as what, so its changes are checked field by field. */
function checkPersonOp_(op) {
  var set = op.set || {};
  if (Object.prototype.hasOwnProperty.call(set, 'Person ID')) throw new Error('A Person ID is given by the app and cannot be typed.');
  if (op.append) op.append = { keyCol: 'Name', idCol: 'Person ID', idPrefix: 'P', idPad: 4 };
  else if (!op.key || op.key.col !== 'Person ID') throw new Error('A change to a person has to name them by Person ID.');
  op.headerRow = 1;
  if (op.append && !str_(set.Name)) throw new Error('A new person needs a name.');
  if (Object.prototype.hasOwnProperty.call(set, 'Name') && !str_(set.Name)) throw new Error('A person needs a name.');
  if (Object.prototype.hasOwnProperty.call(set, 'Role')) {
    var role = str_(set.Role);
    if (role && ROLES.indexOf(role) < 0) throw new Error('The role has to be Administrator, Coordinator, or Parishioner.');
  }
  if (Object.prototype.hasOwnProperty.call(set, 'Email')) {
    set.Email = email_(set.Email);
    if (set.Email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(set.Email)) throw new Error('"' + set.Email + '" does not look like an email address.');
  }
  if (Object.prototype.hasOwnProperty.call(set, 'Active')) {
    var act = str_(set.Active);
    if (act && act !== 'Yes' && act !== 'No') throw new Error('Active has to be Yes or No.');
  }
}

function locked_(fn) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
  } catch (err) {
    throw new Error('Someone else is saving right now. Try again in a moment.');
  }
  try { return fn(); } finally { lock.releaseLock(); }
}

function toCell_(v, tz) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') {
    var s = v.replace(/\s+$/, '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return Utilities.parseDate(s, tz, 'yyyy-MM-dd');
    if (/^[=+\-@]/.test(s)) return "'" + s;
    if (/\d/.test(s) && /^[\s\d.,:\/\-()%$]+$/.test(s)) return "'" + s;
    return s;
  }
  return v;
}

function plan_(ss, tz, op, taken) {
  if (!op || !op.sheet) throw new Error('A change is missing its tab.');
  if (PRIVATE_TABS.indexOf(op.sheet) >= 0) throw new Error('The ' + op.sheet + ' tab cannot be changed from the app.');
  var sh = ss.getSheetByName(op.sheet);
  if (!sh) throw new Error('The sheet has no tab named ' + op.sheet + '.');
  var headerRow = op.headerRow || 1;
  var lastCol = sh.getLastColumn();
  var head = sh.getRange(headerRow, 1, 1, lastCol).getValues()[0];
  var col = {};
  for (var c = 0; c < head.length; c++) {
    var name = String(head[c]).replace(/^\s+|\s+$/g, '');
    if (name && !col[name]) col[name] = c + 1;
  }
  function need(n) {
    if (!col[n]) throw new Error('The ' + op.sheet + ' tab has no column named "' + n + '".');
    return col[n];
  }
  var lastRow = Math.max(sh.getLastRow(), headerRow);
  var row = 0;
  var newId = '';
  var isNew = false;
  if (op.append) {
    isNew = true;
    var kc = need(op.append.keyCol);
    var n = lastRow - headerRow;
    var keys = n > 0 ? sh.getRange(headerRow + 1, kc, n, 1).getValues() : [];
    var lastUsed = headerRow;
    for (var r = 0; r < keys.length; r++) if (String(keys[r][0]).replace(/\s+/g, '') !== '') lastUsed = headerRow + 1 + r;
    row = lastUsed + 1;
    var tk = op.sheet + '|' + headerRow;
    if (taken[tk] && taken[tk] >= row) row = taken[tk] + 1;
    taken[tk] = row;
    if (op.append.idCol) {
      var ic = need(op.append.idCol);
      var prefix = op.append.idPrefix || '';
      var ids = n > 0 ? sh.getRange(headerRow + 1, ic, n, 1).getValues() : [];
      var max = 0;
      for (var q = 0; q < ids.length; q++) {
        var m = String(ids[q][0]).match(/(\d+)\s*$/);
        if (m && String(ids[q][0]).indexOf(prefix) === 0) max = Math.max(max, parseInt(m[1], 10));
      }
      var ik = 'id|' + op.sheet;
      if (taken[ik] && taken[ik] >= max) max = taken[ik];
      max += 1;
      taken[ik] = max;
      var digits = String(max);
      while (digits.length < (op.append.idPad || 0)) digits = '0' + digits;
      newId = prefix + digits;
    }
  } else if (op.key) {
    var kcol = need(op.key.col);
    var cnt = lastRow - headerRow;
    var vals = cnt > 0 ? sh.getRange(headerRow + 1, kcol, cnt, 1).getValues() : [];
    var want = String(op.key.value).replace(/^\s+|\s+$/g, '');
    for (var k = 0; k < vals.length; k++) {
      if (want && String(cell_(vals[k][0], tz)).replace(/^\s+|\s+$/g, '') === want) { row = headerRow + 1 + k; break; }
    }
    if (!row) throw new Error('Could not find "' + want + '" on the ' + op.sheet + ' tab. Reload and try again.');
  } else if (op.row) {
    row = +op.row;
    if (!(row > headerRow) || row !== Math.floor(row)) throw new Error('That row is not a data row.');
  } else {
    throw new Error('A change does not say which row it is for.');
  }
  var sets = [];
  var set = op.set || {};
  for (var f in set) {
    if (!Object.prototype.hasOwnProperty.call(set, f)) continue;
    sets.push({ field: f, col: need(f), value: toCell_(set[f], tz), raw: set[f] });
  }
  var maxRows = sh.getMaxRows();
  for (var z = 0; z < sets.length; z++) {
    if (row <= maxRows && sh.getRange(row, sets[z].col).getFormula()) {
      throw new Error('"' + sets[z].field + '" on the ' + op.sheet + ' tab is calculated and cannot be typed over.');
    }
  }
  if (isNew && op.append.idCol && newId) sets.push({ field: op.append.idCol, col: col[op.append.idCol], value: newId, raw: newId, quiet: true });
  if (!sets.length) throw new Error('A change has nothing to set.');
  // APP-SPECIFIC RULES GO HERE: checks on a planned change that need to read the sheet (none yet).
  return { sh: sh, sheet: op.sheet, headerRow: headerRow, row: row, isNew: isNew, sets: sets, note: op.note || '',
    label: op.label || (op.key ? String(op.key.value) : (newId || '')), newId: newId, tz: tz, lastCol: lastCol };
}

function commit_(p, when, who, logRows) {
  var sh = p.sh;
  if (p.row > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), p.row - sh.getMaxRows());
  if (p.isNew && p.row > p.headerRow + 1) {
    // A new row past the prepared ones borrows the formulas of the row above it.
    var above = sh.getRange(p.row - 1, 1, 1, p.lastCol).getFormulasR1C1()[0];
    var here = sh.getRange(p.row, 1, 1, p.lastCol).getFormulasR1C1()[0];
    for (var c = 0; c < above.length; c++) {
      if (above[c] && !here[c] && sh.getRange(p.row, c + 1).getValue() === '') sh.getRange(p.row, c + 1).setFormulaR1C1(above[c]);
    }
  }
  for (var i = 0; i < p.sets.length; i++) {
    var s = p.sets[i];
    var cell = sh.getRange(p.row, s.col);
    if (cell.getFormula()) throw new Error('"' + s.field + '" on the ' + p.sheet + ' tab is calculated and cannot be typed over.');
    var old = cell_(cell.getValue(), p.tz);
    cell.setValue(s.value);
    if (!s.quiet) logRows.push([when, who, p.sheet, p.label, s.field, p.isNew ? '' : old, s.raw === null || s.raw === undefined ? '' : (isDate_(s.raw) ? cell_(s.raw, p.tz) : s.raw), p.note]);
  }
  return { row: p.row, id: p.newId };
}

function appendLog_(ss, rows) {
  var sh = ss.getSheetByName(LOG_TAB);
  if (!sh) {
    sh = ss.insertSheet(LOG_TAB, ss.getSheets().length);
    sh.getRange(1, 1, 1, LOG_HEAD.length).setValues([LOG_HEAD]).setFontWeight('bold');
    sh.setFrozenRows(1);
    sh.hideSheet();
  }
  var clean = rows.map(function (r) {
    return r.map(function (x) { return typeof x === 'string' && /^[=+\-@]/.test(x) ? "'" + x : x; });
  });
  var start = sh.getLastRow() + 1;
  if (start + clean.length - 1 > sh.getMaxRows()) sh.insertRowsAfter(sh.getMaxRows(), start + clean.length - 1 - sh.getMaxRows());
  var range = sh.getRange(start, 1, clean.length, LOG_HEAD.length);
  range.setNumberFormat('@');
  range.setValues(clean);
}

/* ---------- who may come in ---------- */
function accessSheet_(ss) {
  var sh = ss.getSheetByName(ACCESS_TAB);
  if (!sh) {
    sh = ss.insertSheet(ACCESS_TAB, ss.getSheets().length);
    sh.getRange(1, 1, 1, ACCESS_HEAD.length).setValues([ACCESS_HEAD]).setFontWeight('bold');
    sh.hideSheet();
  }
  return sh;
}
/** The Access row for an email. row is 0 when there is none yet. */
function access_(ss, email) {
  var sh = accessSheet_(ss), last = sh.getLastRow(), e = email_(email);
  var v = last > 1 ? sh.getRange(2, 1, last - 1, ACCESS_HEAD.length).getValues() : [];
  for (var i = 0; i < v.length; i++) {
    if (email_(v[i][0]) === e) {
      return { sh: sh, row: i + 2, signin: String(v[i][1]), setup: String(v[i][2]), session: String(v[i][4]), code: String(v[i][5]), expires: String(v[i][6]) };
    }
  }
  return { sh: sh, row: 0, signin: '', setup: '', session: '', code: '', expires: '' };
}
/** Writes an Access row, changing only the fields named in "change". Returns the row as it now stands. */
function saveAccess_(ss, a, email, change) {
  var b = { sh: a.sh, row: a.row || Math.max(a.sh.getLastRow(), 1) + 1, signin: a.signin, setup: a.setup, session: a.session, code: a.code, expires: a.expires };
  for (var k in change) if (Object.prototype.hasOwnProperty.call(change, k)) b[k] = String(change[k]);
  if (b.row > b.sh.getMaxRows()) b.sh.insertRowsAfter(b.sh.getMaxRows(), b.row - b.sh.getMaxRows());
  b.sh.getRange(b.row, 1, 1, ACCESS_HEAD.length).setNumberFormat('@').setValues([[email_(email), b.signin, b.setup, stamp_(ss), b.session, b.code, b.expires]]);
  return b;
}
function secret_() {
  var props = PropertiesService.getScriptProperties(), s = props.getProperty('HUB_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('HUB_SECRET', s); }
  return s;
}
function hash_(salt, password) {
  var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + password, Utilities.Charset.UTF_8);
  for (var i = 0; i < 1500; i++) d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, d);
  return Utilities.base64EncodeWebSafe(d);
}
function mac_(text) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, secret_())); }
function newKey_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }
function same_(a, b) {
  a = String(a); b = String(b);
  var diff = a.length ^ b.length;
  for (var i = 0; i < a.length && i < b.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function count_(key, bump) {
  var cache = CacheService.getScriptCache(), n = +(cache.get(key) || 0);
  if (bump) { n += 1; cache.put(key, String(n), 900); }
  return n;
}
function tries_(email, bump) { return count_('tries:' + email, bump); }
function passwordGood_(a, password) {
  var parts = String(a.signin).split(':');
  return parts.length === 2 && same_(parts[1], hash_(parts[0], String(password === null || password === undefined ? '' : password)));
}

/**
 * A sign-in token is "level.expiry.signature". Level "c" means the person proved they hold the mailbox (a code).
 * Level "p" means a password as well. Nothing is stored per sign-in: the signature covers the email, the stored
 * password, and a session key kept on the Access tab, so changing either one ends every sign-in at once.
 */
function token_(email, a, level, exp) {
  var body = level + '.' + exp;
  return body + '.' + mac_('token|' + email + '|' + a.signin + '|' + a.session + '|' + body);
}
function issue_(m, a, level) {
  var exp = now_() + LIFETIME_HOURS[m.role] * 3600000;
  return { ok: true, email: m.email, name: m.name, role: m.role, token: token_(m.email, a, level, String(exp)), until: exp };
}
function auth_(ss, req) {
  var m = member_(ss, req.email), a = m ? access_(ss, m.email) : null;
  var parts = String(req.token || '').split('.');
  var good = !!(m && a.row && a.session && parts.length === 3 && (parts[0] === 'c' || parts[0] === 'p') && /^\d{1,16}$/.test(parts[1]));
  if (good) {
    var left = +parts[1] - now_();
    good = left > 0 && left <= LIFETIME_HOURS[m.role] * 3600000 && same_(req.token, token_(m.email, a, parts[0], parts[1])) &&
      (m.role !== 'Administrator' || parts[0] === 'p');
  }
  if (!good) { var err = new Error('Please sign in again.'); err.auth = true; throw err; }
  return m;
}

/* ---------- signing in with a code sent by email ---------- */
function codeMac_(email, code) { return mac_('code|' + email + '|' + String(code === null || code === undefined ? '' : code).replace(/\D/g, '')); }
function newCode_() {
  var n = parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 8), 16) % 1000000, s = String(n);
  while (s.length < 6) s = '0' + s;
  return s;
}
function codeGood_(a, email, code) {
  return !!(a && a.row && a.code && /^\d+$/.test(a.expires) && +a.expires > now_() && same_(a.code, codeMac_(email, code)));
}

/**
 * "Send me a sign-in code." The answer is the same whether or not the address is on the People tab, so the page
 * cannot be used to find out who belongs to the parish. A code is good for ten minutes and works once.
 */
function sendCode_(ss, req) {
  var email = email_(req.email);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) throw new Error('Type the email address the church has for you.');
  if (tries_(email) >= MAX_TRIES) throw new Error(LOCKED);
  if (count_('sends:' + email, true) > 3) throw new Error('Three codes have already gone to that address in the last fifteen minutes. Use the newest one, or wait a little and ask again.');
  if (MailApp.getRemainingDailyQuota() < 1) throw new Error('The app has sent all the email it is allowed to send today. Try again tomorrow, or call ' + OFFICE + '.');
  var reply = { ok: true, minutes: CODE_MINUTES };
  var m = member_(ss, email);
  if (!m) return reply;
  var code = newCode_();
  locked_(function () {
    saveAccess_(ss, access_(ss, email), email, { code: codeMac_(email, code), expires: now_() + CODE_MINUTES * 60000 });
  });
  MailApp.sendEmail({
    to: email, name: PARISH, subject: 'Your sign-in code for ' + APP_NAME,
    body: 'Your sign-in code is ' + code + '.\n\n' +
      'Type it on the sign-in page within ' + CODE_MINUTES + ' minutes. It works once.\n\n' +
      'If you did not ask for a code, you can ignore this email. Nobody from Trinity will ever ask you to read this code to them.\n\n' +
      PARISH + ', Oshkosh\n920-231-2420\n'
  });
  return reply;
}

/**
 * Finishing a sign-in. A parishioner or coordinator needs only the emailed code. An administrator needs the code
 * and their password. The reply says so (needPassword, or needSetup when no password exists yet) without using up
 * the code, so the page can ask for the second step.
 */
function signIn_(ss, req) {
  var email = email_(req.email);
  if (tries_(email) >= MAX_TRIES) throw new Error(LOCKED);
  var m = member_(ss, email), a = m ? access_(ss, email) : null;
  if (!m || !codeGood_(a, email, req.code)) {
    tries_(email, true);
    throw new Error('That code does not match, or it has run out. Use the newest email, or ask for a new code.');
  }
  var level = 'c';
  if (m.role === 'Administrator') {
    if (!a.signin) return { ok: false, needSetup: true, error: 'Administrators choose a password before their first sign-in. Ask the Rector or the Office Manager for a setup code.' };
    if (req.password === undefined || req.password === null || req.password === '') return { ok: false, needPassword: true, error: 'Type your password to finish signing in.' };
    if (!passwordGood_(a, req.password)) { tries_(email, true); throw new Error('That password is not right. Try again.'); }
    level = 'p';
  }
  return locked_(function () {
    var b = access_(ss, email);
    b = saveAccess_(ss, b, email, { code: '', expires: '', session: b.session || newKey_() });
    return issue_(m, b, level);
  });
}

function checkNew_(password) {
  if (String(password || '').length < 12) throw new Error('Choose a password of at least twelve characters. Three or four unrelated words work well.');
}
/**
 * An administrator's first password, or a new one after a forgotten one. It takes two things: the code emailed to
 * them, and a setup code that another administrator gave them. Email alone can never set an administrator's password.
 */
function setup_(ss, req) {
  var email = email_(req.email);
  if (tries_(email) >= MAX_TRIES) throw new Error(LOCKED);
  var m = member_(ss, email), a = m ? access_(ss, email) : null;
  var given = String(req.setupCode || '').replace(/[\s-]+/g, '').toUpperCase();
  if (!m || m.role !== 'Administrator' || !codeGood_(a, email, req.code) || !a.setup || !given || !same_(a.setup.replace(/[\s-]+/g, '').toUpperCase(), given)) {
    tries_(email, true);
    throw new Error('That did not match. Check the emailed code and the setup code, or ask for fresh ones.');
  }
  checkNew_(req.password);
  return locked_(function () {
    var salt = newKey_().slice(0, 32);
    var b = saveAccess_(ss, access_(ss, email), email, { signin: salt + ':' + hash_(salt, String(req.password)), setup: '', code: '', expires: '', session: newKey_() });
    appendLog_(ss, [[stamp_(ss), m.name, 'Access', m.name, 'Password', '', 'set', '']]);
    return issue_(m, b, 'p');
  });
}
function changePassword_(ss, req, user) {
  if (user.role !== 'Administrator') throw new Error('Only administrators have a password.');
  var a = access_(ss, user.email);
  if (!passwordGood_(a, req.old)) { tries_(user.email, true); throw new Error('The current password is not right.'); }
  checkNew_(req.password);
  return locked_(function () {
    var salt = newKey_().slice(0, 32);
    var b = saveAccess_(ss, access_(ss, user.email), user.email, { signin: salt + ':' + hash_(salt, String(req.password)), session: newKey_() });
    appendLog_(ss, [[stamp_(ss), user.name, 'Access', user.name, 'Password', '', 'changed', '']]);
    return issue_(user, b, 'p');
  });
}
/** An administrator gives another administrator a one-time setup code, to set a first password or replace a forgotten one. */
function issueSetupCode_(ss, req, user) {
  if (user.role !== 'Administrator') throw new Error('Only an administrator can give out setup codes.');
  var m = member_(ss, req.forEmail);
  if (!m || m.role !== 'Administrator') throw new Error('Setup codes are for administrators. Mark the person Administrator on the People tab first, with an address nobody else uses.');
  var raw = newKey_().toUpperCase();
  var code = raw.slice(0, 4) + '-' + raw.slice(4, 8) + '-' + raw.slice(8, 12);
  return locked_(function () {
    saveAccess_(ss, access_(ss, m.email), m.email, { setup: code });
    appendLog_(ss, [[stamp_(ss), user.name, 'Access', m.name, 'Setup code', '', 'issued', '']]);
    return { ok: true, code: code, name: m.name };
  });
}
/** Ends every sign-in for this email address, on every device. */
function signOutEverywhere_(ss, user) {
  return locked_(function () {
    saveAccess_(ss, access_(ss, user.email), user.email, { session: newKey_() });
    return { ok: true };
  });
}
