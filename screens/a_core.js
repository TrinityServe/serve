'use strict';
/* Serving at Trinity: the screens. Part 1 of 3: the data the screens hold, small helpers, and the one function
   that talks to the back end. These files hold no parish data. Everything a person sees is fetched after sign-in,
   and the back end decides what each person is sent. Hiding something here would protect nothing. */

var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
var OFFICE_PHONE = '920-231-2420';
var MULTI = ['Interests', 'Skills', 'Hopes', 'Serve whom', 'Free when'];
var LIST_FOR = { 'Interests': 'Interest', 'Skills': 'Skill', 'Hopes': 'Hope', 'Serve whom': 'Serve whom', 'Free when': 'Free when', 'How often': 'How often', 'Load': 'Load' };
var INSTRUMENT = 'Playing an instrument';
var SOMETHING_ELSE = 'Something else';
var ROLE_WORDS = {
  Administrator: 'Administrator: sees and changes everything (the Rector and the Office Manager)',
  Coordinator: 'Coordinator: sees who is interested in the ministry areas they lead',
  Parishioner: 'Parishioner: sees only their own page'
};

var root = document.getElementById('app');
/* What has been fetched. Each piece is fetched only when a screen needs it. */
var D = { ready: false, me: '', meName: '', role: '', leads: [], persons: [], today: '', lists: {}, words: {}, mine: [], roster: null, answers: null, checks: null, log: null, person: null };
var UI = {
  view: '', form: null, dialog: null, toast: '', error: '', busy: false, q: '', filter: {},
  signin: { step: 'email', email: '', code: '', msg: '', note: '', busy: false }
};

/* ---------- small helpers ---------- */
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function has(s, q) { return String(s == null ? '' : s).toLowerCase().indexOf(q) >= 0; }
function plural(n, one, many) { return n + ' ' + (n === 1 ? one : (many || one + 's')); }
/** "2026-11-02 10:15" becomes "November 2, 2026". */
function fmtDate(s) {
  var m = /^(\d{4})-(\d\d)-(\d\d)/.exec(String(s || ''));
  if (!m) return s ? String(s) : '';
  return MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1];
}
function fmtWhen(s) {
  var m = /^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?/.exec(String(s || ''));
  if (!m) return s ? String(s) : '';
  var out = MONTHS[+m[2] - 1] + ' ' + (+m[3]) + ', ' + m[1];
  if (m[4] === undefined) return out;
  var h = +m[4], ap = h < 12 ? 'a.m.' : 'p.m.';
  h = h % 12 || 12;
  return out + ', ' + h + (m[5] === '00' ? '' : ':' + m[5]) + ' ' + ap;
}
function labelOf(field, code) {
  var items = D.lists[LIST_FOR[field]] || [];
  for (var i = 0; i < items.length; i++) if (items[i].code === code) return items[i].label;
  return code;
}
function chips(field, codes, kind) {
  return (codes || []).map(function (c) { return '<span class="chip' + (kind ? ' ' + kind : '') + '">' + esc(labelOf(field, c)) + '</span>'; }).join('');
}
function byName(a, b) { return String(a.name).toLowerCase() < String(b.name).toLowerCase() ? -1 : String(a.name).toLowerCase() > String(b.name).toLowerCase() ? 1 : 0; }
function isAdmin() { return D.role === 'Administrator'; }
function isCoordinator() { return D.role === 'Coordinator'; }

/* ---------- the sign-in kept on this device ---------- */
var AUTH = null;
try { AUTH = JSON.parse(window.localStorage.getItem('trinity-serving-auth') || 'null'); } catch (err) { AUTH = null; }
function setAuth(a) {
  AUTH = a;
  try { if (a) window.localStorage.setItem('trinity-serving-auth', JSON.stringify(a)); else window.localStorage.removeItem('trinity-serving-auth'); } catch (err) {}
}
function signedOut(msg) {
  setAuth(null);
  D.ready = false; D.mine = []; D.roster = null; D.answers = null; D.checks = null; D.log = null; D.person = null; D.persons = [];
  UI.view = ''; UI.form = null; UI.dialog = null; UI.error = '';
  UI.signin = { step: 'email', email: '', code: '', msg: msg || '', note: '', busy: false };
  render();
}

/* ---------- talking to the back end ---------- */
function call(op, payload) {
  var body = { op: op };
  if (AUTH) { body.email = AUTH.email; body.token = AUTH.token; }
  for (var k in (payload || {})) body[k] = payload[k];
  return fetch(window.HUB_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), redirect: 'follow' })
    .then(function (r) { return r.json(); })
    .then(function (res) {
      if (res && res.auth) { signedOut('Your sign-in has run out. Please sign in again.'); throw new Error('Please sign in again.'); }
      return res;
    });
}
/** Fetches the named views and keeps them. Returns a promise. */
function fetchViews(views, extra) {
  var payload = { views: views };
  for (var k in (extra || {})) payload[k] = extra[k];
  return call('load', payload).then(function (res) {
    if (!res || !res.ok) throw new Error((res && res.error) || 'The app did not answer.');
    D.me = res.me; D.meName = res.meName; D.role = res.role; D.leads = res.leads || []; D.persons = res.persons || []; D.today = res.today;
    var d = res.data || {};
    if (d.lists) { D.lists = d.lists.lists || {}; D.words = d.lists.words || {}; }
    if (d.mine) D.mine = d.mine;
    if (d.roster) D.roster = d.roster;
    if (d.answers) { D.answers = {}; d.answers.forEach(function (a) { D.answers[a.id] = a; }); }
    if (d.checks) D.checks = d.checks;
    if (d.log) D.log = d.log;
    if (d.person) D.person = d.person;
    return res;
  });
}
/** What each screen needs from the back end. */
function viewsFor(view) {
  if (view === 'people') return ['roster'];
  if (view === 'sorter') return ['roster', 'answers'];
  if (view === 'area') return ['roster'];
  if (view === 'checks') return ['checks'];
  if (view === 'log') return ['log'];
  return ['mine'];
}
function homeView() { return isAdmin() ? 'people' : isCoordinator() ? 'area' : 'me'; }
/** Opens a screen: fetches what it needs, then draws it. */
function go(view) {
  UI.view = view; UI.form = null; UI.dialog = null; UI.error = ''; UI.busy = true; UI.q = ''; UI.filter = {};
  render();
  return fetchViews(viewsFor(view)).then(function () { UI.busy = false; render(); window.scrollTo(0, 0); })
    .catch(function (err) { if (!AUTH) return; UI.busy = false; UI.error = String((err && err.message) || err); render(); });
}
function start() {
  UI.busy = true; render();
  return fetchViews(['lists', 'mine']).then(function () {
    D.ready = true;
    var only = D.mine.length === 1 && !D.mine[0].form && !isAdmin() && !isCoordinator();
    if (only) { UI.busy = false; UI.view = 'me'; UI.form = { id: D.mine[0].id, name: D.mine[0].name, answers: null, own: true }; render(); return; }
    return go(homeView());
  }).catch(function (err) { if (!AUTH) return; UI.busy = false; UI.error = String((err && err.message) || err); render(); });
}
/** A short message at the bottom of the screen. It is drawn outside the page so it never redraws a form someone is filling in. */
function toast(msg) {
  var el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = msg; el.className = 'show';
  clearTimeout(toast.timer);
  toast.timer = setTimeout(function () { el.className = ''; }, 5000);
}
