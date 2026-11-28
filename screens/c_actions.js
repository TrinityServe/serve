/* Serving at Trinity: the screens. Part 3 of 3: what happens on a click, a change, or a saved form, and start-up. */

function refreshResults() {
  var el = document.getElementById('results');
  if (!el) return;
  el.innerHTML = UI.view === 'area' ? areaResults() : UI.view === 'people' ? peopleResults() : UI.view === 'sorter' ? sorterResults() : '';
}
function afterSignIn(res) {
  setAuth({ email: res.email, token: res.token });
  UI.signin = { step: 'email', email: '', code: '', msg: '', note: '', busy: false };
  D.meName = res.name; D.role = res.role;
  start();
}
function signInStep(promise) {
  var s = UI.signin;
  s.busy = true; s.msg = ''; render();
  return promise.then(function (res) {
    s.busy = false;
    if (res && res.ok && res.token) return afterSignIn(res);
    if (res && res.needPassword) { s.step = 'password'; s.msg = ''; }
    else if (res && res.needSetup) { s.step = 'setup'; s.msg = ''; }
    else s.msg = (res && res.error) || 'That did not work. Try again.';
    render();
  }).catch(function (err) { s.busy = false; s.msg = 'The app could not be reached. Check your connection and try again.'; render(); });
}
function sendCode(email) {
  var s = UI.signin;
  s.email = String(email || '').replace(/\s+/g, '').toLowerCase();
  s.busy = true; s.msg = ''; s.note = ''; render();
  return call('sendcode', { email: s.email }).then(function (res) {
    s.busy = false;
    if (res && res.ok) { if (s.step === 'code') s.note = 'A new code is on its way. Use the newest email.'; s.step = 'code'; s.code = ''; }
    else s.msg = (res && res.error) || 'That did not work. Try again.';
    render();
  }).catch(function () { s.busy = false; s.msg = 'The app could not be reached. Check your connection and try again.'; render(); });
}
function readAnswers(form) {
  var a = {};
  MULTI.forEach(function (n) {
    a[n] = Array.prototype.map.call(form.querySelectorAll('input[name="' + n + '"]:checked'), function (x) { return x.value; });
  });
  ['How often', 'Load'].forEach(function (n) { var el = form.querySelector('input[name="' + n + '"]:checked'); a[n] = el ? el.value : ''; });
  ['Instrument', 'Other skill', 'Serves now', 'Anything else'].forEach(function (n) { a[n] = form.elements[n] ? form.elements[n].value : ''; });
  if (a.Skills.indexOf(INSTRUMENT) < 0) a.Instrument = '';
  if (a.Skills.indexOf(SOMETHING_ELSE) < 0) a['Other skill'] = '';
  a['Keep from coordinators'] = !!form.elements.keep.checked;
  return a;
}
/** Sends a form, showing "Saving" on its button and any refusal in its .err line. */
function submitForm(form, promiseFn, done) {
  var btn = form.querySelector('button[type="submit"]'), errBox = form.querySelector('.err');
  if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = 'Saving' + String.fromCharCode(8230); }
  if (errBox) errBox.textContent = '';
  return promiseFn().then(function (res) {
    if (!res || !res.ok) throw new Error((res && res.error) || 'That was not saved. Try again.');
    done(res);
  }).catch(function (err) {
    if (!AUTH) return;
    if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label; }
    var m = String((err && err.message) || err);
    if (/Failed to fetch|NetworkError|Load failed/i.test(m)) m = 'The app could not be reached. Check your connection and try again. Your answers are still on this page.';
    if (errBox) { errBox.textContent = m; errBox.scrollIntoView({ block: 'center' }); } else toast(m);
  });
}

document.addEventListener('click', function (e) {
  var el = e.target.closest ? e.target.closest('[data-act]') : null;
  if (!el) return;
  var act = el.getAttribute('data-act'), id = el.getAttribute('data-id');
  if (act === 'close-dialog') { if (el.className === 'scrim' && e.target !== el) return; UI.dialog = null; render(); return; }
  if (act === 'nav') { if (id === 'account') { UI.view = 'account'; UI.form = null; UI.error = ''; render(); window.scrollTo(0, 0); } else go(id); return; }
  if (act === 'sign-out') { signedOut(''); return; }
  if (act === 'sign-out-all') { el.disabled = true; call('signout').then(function () { signedOut('You are signed out on every device.'); }).catch(function () {}); return; }
  if (act === 'retry') { if (D.ready) go(UI.view || homeView()); else start(); return; }
  if (act === 'resend') { sendCode(UI.signin.email); return; }
  if (act === 'other-email') { UI.signin = { step: 'email', email: '', code: '', msg: '', note: '', busy: false }; render(); return; }
  if (act === 'to-setup') { UI.signin.step = 'setup'; UI.signin.msg = ''; render(); return; }
  if (act === 'open-form') {
    var mine = D.mine.filter(function (p) { return p.id === id; })[0];
    if (!mine) return;
    UI.form = { id: mine.id, name: mine.name, answers: mine.form, own: true, back: UI.view || 'me' };
    render(); window.scrollTo(0, 0); return;
  }
  if (act === 'close-form') { var back = (UI.form && UI.form.back) || homeView(); UI.form = null; go(back); return; }
  if (act === 'open-person') {
    UI.dialog = { kind: 'person', id: id, data: null }; render();
    fetchViews(['person'], { id: id }).then(function () { if (UI.dialog && UI.dialog.kind === 'person' && UI.dialog.id === id) { UI.dialog.data = D.person; render(); } })
      .catch(function (err) { if (!AUTH) return; UI.dialog = null; UI.error = String((err && err.message) || err); render(); });
    return;
  }
  if (act === 'edit-person') { UI.dialog = { kind: 'edit-person', person: D.person && D.person.person }; render(); return; }
  if (act === 'add-person') { UI.dialog = { kind: 'edit-person', person: null }; render(); return; }
  if (act === 'enter-form') {
    var pd = D.person;
    if (!pd || pd.person.id !== id) return;
    var own = D.persons.some(function (x) { return x.id === id; });
    UI.form = { id: id, name: pd.person.name, answers: pd.form, own: own, back: UI.view }; UI.dialog = null;
    render(); window.scrollTo(0, 0); return;
  }
  if (act === 'setup-code') {
    el.disabled = true;
    call('setupcode', { forEmail: id }).then(function (res) {
      if (!res || !res.ok) throw new Error((res && res.error) || 'No code was made.');
      UI.dialog = { kind: 'setup-code', code: res.code, name: res.name }; render();
    }).catch(function (err) { if (!AUTH) return; el.disabled = false; toast(String((err && err.message) || err)); });
    return;
  }
});

document.addEventListener('input', function (e) {
  var t = e.target;
  if (t.getAttribute && t.getAttribute('data-input') === 'q') { UI.q = t.value; refreshResults(); }
});

document.addEventListener('change', function (e) {
  var t = e.target;
  if (!t.getAttribute) return;
  var key = t.getAttribute('data-filter');
  if (key) { UI.filter[key] = t.value; refreshResults(); return; }
  if (t.name === 'Skills' && t.form) {
    Array.prototype.forEach.call(t.form.querySelectorAll('.reveal[data-for]'), function (box) {
      if (box.getAttribute('data-for') === t.value) box.classList.toggle('hide', !t.checked);
    });
    return;
  }
  if (t.name === 'Role' && t.form) {
    Array.prototype.forEach.call(t.form.querySelectorAll('[data-role-for]'), function (box) { box.classList.toggle('hide', box.getAttribute('data-role-for') !== t.value); });
  }
});

document.addEventListener('submit', function (e) {
  var form = e.target, kind = form.getAttribute && form.getAttribute('data-form');
  if (!kind) return;
  e.preventDefault();
  var s = UI.signin, f = form.elements;
  if (kind === 'send-code') { sendCode(f.email.value); return; }
  if (kind === 'enter-code') { s.code = f.code.value; signInStep(call('signin', { email: s.email, code: s.code })); return; }
  if (kind === 'enter-password') { signInStep(call('signin', { email: s.email, code: s.code, password: f.password.value })); return; }
  if (kind === 'setup') {
    if (f.password.value !== f.again.value) { s.msg = 'The two passwords are not the same. Type them again.'; render(); return; }
    signInStep(call('setup', { email: s.email, code: s.code, setupCode: f.setupCode.value, password: f.password.value }));
    return;
  }
  if (kind === 'tt') {
    var F = UI.form, answers = readAnswers(form);
    submitForm(form, function () { return call('saveform', { personId: F.id, answers: answers }); }, function () {
      var back = F.back || (F.own ? 'me' : 'people');
      UI.form = null;
      toast(F.own ? 'Saved. Thank you.' : 'Saved for ' + F.name + '.');
      go(F.own && !isAdmin() && !isCoordinator() ? 'me' : back);
    });
    return;
  }
  if (kind === 'person') {
    var cur = UI.dialog.person, set = {}, name = f.Name.value.replace(/^\s+|\s+$/g, '');
    var role = f.Role.value, leads = role === 'Coordinator' ? Array.prototype.map.call(form.querySelectorAll('input[name="Leads"]:checked'), function (x) { return x.value; }).join('; ') : '';
    var next = { Name: name, Email: f.Email.value.replace(/\s+/g, '').toLowerCase(), Phone: f.Phone.value.replace(/^\s+|\s+$/g, ''), Household: f.Household.value.replace(/^\s+|\s+$/g, ''), Role: role === 'Parishioner' ? '' : role, Leads: leads };
    if (!name) { form.querySelector('.err').textContent = 'A person needs a name.'; return; }
    var op;
    if (!cur) op = { sheet: 'People', append: { keyCol: 'Name' }, set: next, note: f.note.value, label: name };
    else {
      var was = { Name: cur.name, Email: cur.email, Phone: cur.phone, Household: cur.household, Role: cur.role === 'Parishioner' ? '' : cur.role, Leads: cur.leads.join('; ') };
      for (var k in next) if (next[k] !== was[k]) set[k] = next[k];
      if (f.Active && f.Active.checked !== cur.active) set.Active = f.Active.checked ? 'Yes' : 'No';
      if (!Object.keys(set).length) { UI.dialog = null; render(); return; }
      op = { sheet: 'People', key: { col: 'Person ID', value: cur.id }, set: set, note: f.note.value, label: cur.name };
    }
    submitForm(form, function () { return call('write', { ops: [op] }); }, function () { UI.dialog = null; toast(cur ? 'Saved.' : name + ' was added.'); go('people'); });
    return;
  }
  if (kind === 'password') {
    if (f.password.value !== f.again.value) { form.querySelector('.err').textContent = 'The two new passwords are not the same. Type them again.'; return; }
    submitForm(form, function () { return call('password', { old: f.old.value, password: f.password.value }); }, function (res) {
      setAuth({ email: res.email, token: res.token });
      toast('Your password is changed.'); render();
    });
  }
});

document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && UI.dialog) { UI.dialog = null; render(); }
});

if (AUTH) start(); else render();
