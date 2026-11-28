/* Serving at Trinity: the screens. Part 2 of 3: one function per screen, each returning HTML as text. */

/* ---------- the frame ---------- */
function navItems() {
  if (isAdmin()) return [['people', 'People'], ['sorter', 'Sorter'], ['checks', 'Checks'], ['log', 'History'], ['me', 'My Form'], ['account', 'Account']];
  if (isCoordinator()) return [['area', 'My Area'], ['me', 'My Form']];
  return [];
}
function topBar() {
  var nav = navItems().map(function (v) {
    return '<button type="button" data-act="nav" data-id="' + v[0] + '"' + (UI.view === v[0] ? ' aria-current="page"' : '') + '>' + v[1] + '</button>';
  }).join('');
  return '<header class="bar"><div class="bar-in"><div class="brand"><span class="brand-name">Serving at Trinity</span><span class="brand-sub">Trinity Episcopal Church, Oshkosh</span></div>' +
    (AUTH ? '<div class="who"><span>' + esc(D.meName || AUTH.email) + '</span><button type="button" class="link" data-act="sign-out">Sign out</button></div>' : '') + '</div>' +
    (nav ? '<nav class="tabs" aria-label="Screens"><div class="bar-in">' + nav + '</div></nav>' : '') + '</header>';
}
function render() {
  var body;
  if (!AUTH) body = signInView();
  else if (UI.form) body = formView();
  else if (UI.busy) body = '<p class="wait">Opening' + String.fromCharCode(8230) + '</p>';
  else if (UI.view === 'me') body = meView();
  else if (UI.view === 'area') body = areaView();
  else if (UI.view === 'people') body = peopleView();
  else if (UI.view === 'sorter') body = sorterView();
  else if (UI.view === 'checks') body = checksView();
  else if (UI.view === 'log') body = logView();
  else if (UI.view === 'account') body = accountView();
  else body = '<p class="wait">Opening your page' + String.fromCharCode(8230) + '</p>';
  root.innerHTML = topBar() + '<main class="page">' + (UI.error ? '<p class="alert" role="alert">' + esc(UI.error) + ' <button type="button" class="link" data-act="retry">Try again</button></p>' : '') + body + '</main>' +
    (UI.dialog ? '<div class="scrim" data-act="close-dialog"><div class="dialog" role="dialog" aria-modal="true">' + dialogView() + '</div></div>' : '') +
    '<footer class="foot">Trinity Episcopal Church' + ' ' + String.fromCharCode(183) + ' ' + OFFICE_PHONE + '</footer>';
}

/* ---------- signing in ---------- */
function signInView() {
  var s = UI.signin, msg = s.msg ? '<p class="alert" role="alert">' + esc(s.msg) + '</p>' : '', note = s.note ? '<p class="note">' + esc(s.note) + '</p>' : '';
  var busy = s.busy ? ' disabled' : '';
  if (s.step === 'email') {
    return '<section class="narrow"><h1>Sign In</h1><p class="lead">Type the email address the church has for you. We will send you a six-digit code. There is no password to remember.</p>' + msg +
      '<form data-form="send-code" novalidate><label class="field"><span>Your email address</span><input type="email" name="email" autocomplete="email" inputmode="email" value="' + esc(s.email) + '" required autofocus></label>' +
      '<button type="submit" class="btn primary"' + busy + '>' + (s.busy ? 'Sending' + String.fromCharCode(8230) : 'Send My Code') + '</button></form>' +
      '<p class="caption">If the church does not have your email address, call the church office at ' + OFFICE_PHONE + '.</p></section>';
  }
  if (s.step === 'code') {
    return '<section class="narrow"><h1>Check Your Email</h1><p class="lead">If ' + esc(s.email) + ' is on Trinity' + String.fromCharCode(8217) + 's list, a six-digit code is on its way. It works for ten minutes.</p>' + msg + note +
      '<form data-form="enter-code" novalidate><label class="field"><span>The six-digit code</span><input type="text" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="9" class="code" required autofocus></label>' +
      '<button type="submit" class="btn primary"' + busy + '>' + (s.busy ? 'Checking' + String.fromCharCode(8230) : 'Sign In') + '</button></form>' +
      '<p class="caption"><button type="button" class="link" data-act="resend">Send a new code</button> ' + String.fromCharCode(183) + ' <button type="button" class="link" data-act="other-email">Use a different address</button></p>' +
      '<p class="caption">No email after a few minutes? Check the junk folder, then call the church office at ' + OFFICE_PHONE + '.</p></section>';
  }
  if (s.step === 'password') {
    return '<section class="narrow"><h1>One More Step</h1><p class="lead">You can see everyone' + String.fromCharCode(8217) + 's records, so the app also asks for your password.</p>' + msg +
      '<form data-form="enter-password" novalidate><label class="field"><span>Your password</span><input type="password" name="password" autocomplete="current-password" required autofocus></label>' +
      '<button type="submit" class="btn primary"' + busy + '>' + (s.busy ? 'Checking' + String.fromCharCode(8230) : 'Sign In') + '</button></form>' +
      '<p class="caption">Forgot it? Ask the other administrator for a setup code, then <button type="button" class="link" data-act="to-setup">choose a new password</button>. ' +
      '<button type="button" class="link" data-act="other-email">Start over</button></p></section>';
  }
  return '<section class="narrow"><h1>Choose Your Password</h1><p class="lead">You can see everyone' + String.fromCharCode(8217) + 's records, so you sign in with a password as well as the emailed code. Another administrator gives you a setup code for this step.</p>' + msg +
    '<form data-form="setup" novalidate><label class="field"><span>The setup code you were given</span><input type="text" name="setupCode" autocomplete="off" autocapitalize="characters" required autofocus></label>' +
    '<label class="field"><span>A new password</span><input type="password" name="password" autocomplete="new-password" required><small>At least twelve characters. Three or four unrelated words work well.</small></label>' +
    '<label class="field"><span>The same password again</span><input type="password" name="again" autocomplete="new-password" required></label>' +
    '<button type="submit" class="btn primary"' + busy + '>' + (s.busy ? 'Saving' + String.fromCharCode(8230) : 'Save and Sign In') + '</button></form>' +
    '<p class="caption"><button type="button" class="link" data-act="other-email">Start over</button></p></section>';
}

/* ---------- a person's own page ---------- */
function answerSummary(f, other) {
  function line(label, html) { return html ? '<div class="fact"><dt>' + label + '</dt><dd>' + html + '</dd></div>' : ''; }
  var skills = chips('Skills', f.Skills) + (f.Instrument ? '<span class="chip plain">' + esc(f.Instrument) + '</span>' : '') + (f['Other skill'] ? '<span class="chip plain">' + esc(f['Other skill']) + '</span>' : '');
  var L = other
    ? ['Ministries that interest them', 'What they hope to find', 'Whom they would like to serve', 'When they are free', 'Where they serve now', 'Ministry coordinators can see their interests and skills.']
    : ['Ministries that interest you', 'What you hope to find', 'Whom you would like to serve', 'When you are free', 'Where you serve now', 'Ministry coordinators can see your interests and skills.'];
  return '<dl class="facts">' +
    line(L[0], chips('Interests', f.Interests)) +
    line('Good at, or willing to learn', skills) +
    line(L[1], chips('Hopes', f.Hopes)) +
    line(L[2], chips('Serve whom', f['Serve whom'])) +
    line(L[3], chips('Free when', f['Free when'])) +
    line('How often', f['How often'] ? esc(labelOf('How often', f['How often'])) : '') +
    line(L[4], esc(f['Serves now'])) +
    line('How the load is', f.Load ? esc(labelOf('Load', f.Load)) : '') +
    line('Anything else', f['Anything else'] ? '<span class="pre">' + esc(f['Anything else']) + '</span>' : '') +
    line('Sharing', f['Keep from coordinators'] ? 'Only the Rector and the Office Manager see these answers.' : L[5]) +
    '</dl>';
}
function meView() {
  var many = D.mine.length > 1;
  var cards = D.mine.map(function (p) {
    var f = p.form;
    var status = f ? 'Filled in on ' + esc(fmtDate(f.updated)) + (f.enteredBy ? ', entered by the church office from a paper form' : '') + '.' : 'Not filled in yet.';
    return '<section class="card"><h2>' + (many ? esc(p.name) : 'Your Time and Talents') + '</h2><p class="caption">' + status + '</p>' + (f ? answerSummary(f) : '') +
      '<p><button type="button" class="btn ' + (f ? 'secondary' : 'primary') + '" data-act="open-form" data-id="' + esc(p.id) + '">' + (f ? 'Change My Answers' : 'Fill In the Form') + '</button></p></section>';
  }).join('');
  return '<h1>' + (many ? 'Your Household' : 'Welcome, ' + esc(String(D.meName).split(' ')[0])) + '</h1>' +
    '<p class="lead">' + esc(D.words['Form opening words'] || 'Tell us what you enjoy, what you do well, and when you are free.') + '</p>' +
    (many ? '<p class="note">More than one person at Trinity uses this email address, so each of you has a form here.</p>' : '') + cards +
    '<p class="caption">Is your name, phone number, or email address wrong? Call the church office at ' + OFFICE_PHONE + '.</p>';
}

/* ---------- the Time and Talents form ---------- */
function checkList(field, type, current, o) {
  o = o || {};
  var items = (D.lists[LIST_FOR[field]] || []).slice(), cur = type === 'radio' ? [current || ''] : (current || []);
  var known = {};
  items.forEach(function (i) { known[i.code] = 1; });
  cur.forEach(function (c) { if (c && !known[c]) items.push({ code: c, label: c, detail: 'no longer offered' }); });
  var html = items.map(function (i) {
    var on = cur.indexOf(i.code) >= 0;
    var box = '<label class="check"><input type="' + type + '" name="' + esc(field) + '" value="' + esc(i.code) + '"' + (on ? ' checked' : '') + '><span><b>' + esc(i.label) + '</b>' + (i.detail ? '<small>' + esc(i.detail) + '</small>' : '') + '</span></label>';
    var more = o.reveal && o.reveal[i.code];
    if (more) box += '<label class="field reveal' + (on ? '' : ' hide') + '" data-for="' + esc(i.code) + '"><span>' + more.label + '</span><input type="text" name="' + esc(more.name) + '" maxlength="' + more.max + '" value="' + esc(more.value || '') + '"></label>';
    return box;
  }).join('');
  if (type === 'radio') html += '<label class="check"><input type="radio" name="' + esc(field) + '" value=""' + (cur[0] ? '' : ' checked') + '><span><b>' + (o.blank || 'Not sure') + '</b></span></label>';
  return '<div class="checks">' + html + '</div>';
}
function formView() {
  var F = UI.form, a = F.answers || {};
  var intro = F.own
    ? '<p class="lead">' + esc(D.words['Form opening words'] || 'Tell us what you enjoy, what you do well, and when you are free.') + '</p><p class="caption">Skip anything you like. You can come back and change your answers at any time.</p>'
    : '<p class="note">You are entering this form for ' + esc(F.name) + '. It will be marked as entered by you.</p>';
  return '<h1>' + (F.own ? 'Time and Talents' : 'Time and Talents: ' + esc(F.name)) + '</h1>' + intro +
    '<form class="tt" data-form="tt" novalidate>' +
    '<section><h2>1. Which Ministries Interest You?</h2><p class="caption">Check as many as you like.</p>' + checkList('Interests', 'checkbox', a.Interests) + '</section>' +
    '<section><h2>2. What Are You Good At, or Willing to Learn?</h2><p class="caption">Check as many as you like.</p>' +
      checkList('Skills', 'checkbox', a.Skills, { reveal: (function () { var r = {}; r[INSTRUMENT] = { label: 'Which instrument?', name: 'Instrument', max: 100, value: a.Instrument }; r[SOMETHING_ELSE] = { label: 'What is it?', name: 'Other skill', max: 200, value: a['Other skill'] }; return r; })() }) + '</section>' +
    '<section><h2>3. What Do You Hope to Find in Serving?</h2><p class="caption">Check as many as you like.</p>' + checkList('Hopes', 'checkbox', a.Hopes) +
      '<h3>Whom or what would you most like to serve?</h3>' + checkList('Serve whom', 'checkbox', a['Serve whom']) + '</section>' +
    '<section><h2>4. When Are You Free?</h2><p class="caption">Check as many as you like.</p>' + checkList('Free when', 'checkbox', a['Free when']) +
      '<h3>How often could you serve?</h3><p class="caption">Choose one.</p>' + checkList('How often', 'radio', a['How often']) + '</section>' +
    '<section><h2>5. Where Do You Serve Now, and How Is the Load?</h2>' +
      '<label class="field"><span>Where you serve now</span><input type="text" name="Serves now" maxlength="500" value="' + esc(a['Serves now'] || '') + '"><small>Leave this blank if you are not serving anywhere yet.</small></label>' +
      '<h3>How is the load?</h3>' + checkList('Load', 'radio', a.Load, { blank: 'No answer' }) + '</section>' +
    '<section><h2>6. Anything Else You Want Us to Know?</h2><label class="field"><span>Anything else</span><textarea name="Anything else" rows="5" maxlength="2000">' + esc(a['Anything else'] || '') + '</textarea></label></section>' +
    '<section class="callout"><h2>Who Sees This</h2><p>The Rector and the Office Manager see all of your answers. A ministry coordinator (the person who leads one of the ministry areas in section 1) sees only your name, how to reach you, and what you checked in sections 1 and 2, and only if you checked the area they lead. Sections 3 through 6 stay with the Rector and the Office Manager.</p>' +
      '<p>Nobody is assigned to anything from this form. A coordinator or the Rector talks with you first.</p>' +
      '<label class="check"><input type="checkbox" name="keep"' + (a['Keep from coordinators'] ? ' checked' : '') + '><span><b>Please do not share my answers with ministry coordinators.</b><small>Only the Rector and the Office Manager may see them.</small></span></label></section>' +
    '<p class="err" role="alert"></p>' +
    '<div class="actions"><button type="submit" class="btn primary">' + (F.own ? 'Save My Answers' : 'Save This Form') + '</button><button type="button" class="btn tertiary" data-act="close-form">Go Back Without Saving</button></div></form>';
}

/* ---------- a coordinator's list ---------- */
function searchBox(placeholder) {
  return '<label class="field search"><span>Search by name</span><input type="search" data-input="q" value="' + esc(UI.q) + '" placeholder="' + esc(placeholder || '') + '"></label>';
}
function selectBox(label, key, field) {
  var items = D.lists[LIST_FOR[field]] || [], cur = UI.filter[key] || '';
  return '<label class="field"><span>' + label + '</span><select data-filter="' + key + '"><option value="">Any</option>' +
    items.map(function (i) { return '<option value="' + esc(i.code) + '"' + (i.code === cur ? ' selected' : '') + '>' + esc(i.label) + '</option>'; }).join('') + '</select></label>';
}
function contact(p) {
  var out = [];
  if (p.phone) out.push('<a href="tel:' + esc(String(p.phone).replace(/[^\d+]/g, '')) + '">' + esc(p.phone) + '</a>');
  if (p.email) out.push('<a href="mailto:' + esc(p.email) + '">' + esc(p.email) + '</a>');
  return out.join(' ' + String.fromCharCode(183) + ' ');
}
function areaResults() {
  var q = UI.q.toLowerCase(), skill = UI.filter.skill || '', area = UI.filter.area || '';
  var rows = ((D.roster && D.roster.people) || []).filter(function (p) {
    return (!q || has(p.name, q)) && (!skill || (p.Skills || []).indexOf(skill) >= 0) && (!area || (p.Interests || []).indexOf(area) >= 0);
  }).sort(byName);
  if (!rows.length) return '<p class="empty">Nobody matches yet.</p>';
  return '<p class="caption">' + plural(rows.length, 'person', 'people') + '</p><ul class="cards">' + rows.map(function (p) {
    var skills = chips('Skills', p.Skills) + (p.Instrument ? '<span class="chip plain">' + esc(p.Instrument) + '</span>' : '') + (p['Other skill'] ? '<span class="chip plain">' + esc(p['Other skill']) + '</span>' : '');
    return '<li class="card"><h3>' + esc(p.name) + '</h3><p class="contact">' + contact(p) + '</p>' +
      '<dl class="facts"><div class="fact"><dt>Interested in</dt><dd>' + chips('Interests', p.Interests) + '</dd></div>' +
      (skills ? '<div class="fact"><dt>Good at, or willing to learn</dt><dd>' + skills + '</dd></div>' : '') + '</dl>' +
      '<p class="caption">Answered ' + esc(fmtDate(p.updated)) + '</p></li>';
  }).join('') + '</ul>';
}
function areaView() {
  var areas = (D.roster && D.roster.areas) || D.leads || [];
  if (!areas.length) return '<h1>My Area</h1><p class="note">You are marked as a coordinator, but the church office has not said which ministry area you lead. Call the church office at ' + OFFICE_PHONE + '.</p>';
  var areaPick = '';
  if (areas.length > 1) {
    var cur = UI.filter.area || '';
    areaPick = '<label class="field"><span>Ministry area</span><select data-filter="area"><option value="">All of mine</option>' + areas.map(function (a) { return '<option' + (a === cur ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('') + '</select></label>';
  }
  return '<h1>People Interested in ' + esc(areas.join(' and ')) + '</h1>' +
    '<p class="lead">These people checked your ministry area on their Time and Talents form (the form where parishioners say what they enjoy and do well).</p>' +
    '<p class="note">You see their interests and skills, and nothing else from the form. Nobody is assigned from this list. Talk with the person first.</p>' +
    '<div class="filters">' + searchBox('') + areaPick + selectBox('Skill', 'skill', 'Skills') + '</div><div id="results">' + areaResults() + '</div>';
}

/* ---------- administrators: people ---------- */
function peopleResults() {
  var q = UI.q.toLowerCase(), show = UI.filter.show || '';
  var rows = ((D.roster && D.roster.people) || []).filter(function (p) {
    if (q && !has(p.name, q) && !has(p.email, q)) return false;
    if (show === 'answered') return !!p.updated;
    if (show === 'waiting') return p.active && !p.updated;
    if (show === 'inactive') return !p.active;
    if (show === 'leaders') return p.role !== 'Parishioner';
    return p.active;
  }).sort(byName);
  if (!rows.length) return '<p class="empty">Nobody matches.</p>';
  return '<p class="caption">' + plural(rows.length, 'person', 'people') + '</p><div class="scroll"><table><thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Form</th></tr></thead><tbody>' +
    rows.map(function (p) {
      return '<tr><td><button type="button" class="link strong" data-act="open-person" data-id="' + esc(p.id) + '">' + esc(p.name) + '</button>' + (p.active ? '' : ' <span class="chip plain">inactive</span>') + '</td>' +
        '<td>' + esc(p.email) + (p.shared ? ' <span class="chip plain">shared</span>' : '') + '</td><td class="nw">' + esc(p.phone) + '</td>' +
        '<td>' + (p.role === 'Parishioner' ? '' : esc(p.role) + (p.leads.length ? ': ' + esc(p.leads.join(', ')) : '')) + '</td>' +
        '<td class="nw">' + (p.updated ? esc(fmtDate(p.updated)) : '<span class="muted">Not yet</span>') + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}
function peopleView() {
  var all = (D.roster && D.roster.people) || [], active = all.filter(function (p) { return p.active; }), done = active.filter(function (p) { return p.updated; });
  var show = UI.filter.show || '';
  var opts = [['', 'Everyone active'], ['answered', 'Answered the form'], ['waiting', 'Has not answered'], ['leaders', 'Administrators and coordinators'], ['inactive', 'Inactive']];
  return '<div class="head"><div><h1>People</h1><p class="lead">' + done.length + ' of ' + plural(active.length, 'person', 'people') + ' have answered the Time and Talents form.</p></div>' +
    '<button type="button" class="btn secondary" data-act="add-person">Add a Person</button></div>' +
    '<div class="filters">' + searchBox('') + '<label class="field"><span>Show</span><select data-filter="show">' + opts.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === show ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label></div>' +
    '<div id="results">' + peopleResults() + '</div>' +
    '<p class="caption">Names, households, and contact details come from Realm (the parish database). Change them there first, then here.</p>';
}

/* ---------- administrators: the sorter ---------- */
function sorterResults() {
  var f = UI.filter, q = UI.q.toLowerCase();
  var rows = ((D.roster && D.roster.people) || []).filter(function (p) {
    var a = D.answers && D.answers[p.id];
    if (!a || !p.active) return false;
    if (q && !has(p.name, q)) return false;
    if (f.area && a.Interests.indexOf(f.area) < 0) return false;
    if (f.skill && a.Skills.indexOf(f.skill) < 0) return false;
    if (f.free && a['Free when'].indexOf(f.free) < 0) return false;
    if (f.often && a['How often'] !== f.often) return false;
    if (f.load && a.Load !== f.load) return false;
    if (f.whom && a['Serve whom'].indexOf(f.whom) < 0) return false;
    return true;
  }).sort(byName);
  if (!rows.length) return '<p class="empty">Nobody matches. Loosen a filter.</p>';
  return '<p class="caption">' + plural(rows.length, 'person', 'people') + '</p><ul class="cards">' + rows.map(function (p) {
    var a = D.answers[p.id];
    var skills = chips('Skills', a.Skills) + (a.Instrument ? '<span class="chip plain">' + esc(a.Instrument) + '</span>' : '') + (a['Other skill'] ? '<span class="chip plain">' + esc(a['Other skill']) + '</span>' : '');
    var meta = [a['How often'] ? labelOf('How often', a['How often']) : '', a.Load ? labelOf('Load', a.Load) : ''].filter(Boolean).map(esc).join(' ' + String.fromCharCode(183) + ' ');
    return '<li class="card"><h3><button type="button" class="link strong" data-act="open-person" data-id="' + esc(p.id) + '">' + esc(p.name) + '</button></h3>' +
      '<p class="contact">' + contact(p) + '</p>' +
      '<dl class="facts"><div class="fact"><dt>Interested in</dt><dd>' + (chips('Interests', a.Interests) || '<span class="muted">Nothing checked</span>') + '</dd></div>' +
      (skills ? '<div class="fact"><dt>Good at</dt><dd>' + skills + '</dd></div>' : '') +
      (a['Free when'].length ? '<div class="fact"><dt>Free</dt><dd>' + chips('Free when', a['Free when']) + '</dd></div>' : '') + '</dl>' +
      '<p class="caption">' + meta + (a.keep ? (meta ? ' ' + String.fromCharCode(183) + ' ' : '') + 'Not shared with coordinators' : '') + (a.hasNote ? (meta || a.keep ? ' ' + String.fromCharCode(183) + ' ' : '') + 'Wrote a note' : '') + '</p></li>';
  }).join('') + '</ul>';
}
function sorterView() {
  return '<h1>Sorter</h1><p class="lead">Find people by what they said on the Time and Talents form. Pick one or more filters.</p>' +
    '<div class="filters">' + searchBox('') + selectBox('Ministry area', 'area', 'Interests') + selectBox('Skill', 'skill', 'Skills') + selectBox('Free', 'free', 'Free when') +
    selectBox('How often', 'often', 'How often') + selectBox('Load', 'load', 'Load') + selectBox('Would like to serve', 'whom', 'Serve whom') + '</div>' +
    '<div id="results">' + sorterResults() + '</div>';
}

/* ---------- administrators: checks, history, account ---------- */
function checksView() {
  var c = D.checks || [];
  return '<h1>Checks</h1><p class="lead">Things on the sheet that need putting right. The app looks for them each time this page opens.</p>' +
    (c.length ? '<ul class="plain">' + c.map(function (x) { return '<li class="card">' + esc(x) + '</li>'; }).join('') + '</ul>' : '<p class="note">Nothing needs attention.</p>');
}
function logView() {
  var rows = D.log || [];
  return '<h1>History</h1><p class="lead">The last ' + (rows.length || '') + ' changes made through the app, newest first. Form answers are not copied here, only which answers changed.</p>' +
    (rows.length ? '<div class="scroll"><table><thead><tr><th>When</th><th>Who</th><th>Where</th><th>About</th><th>What</th><th>From</th><th>To</th><th>Note</th></tr></thead><tbody>' +
    rows.map(function (r) { return '<tr>' + r.map(function (x, i) { return '<td>' + esc(i === 0 ? fmtWhen(x) : x) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' : '<p class="empty">Nothing yet.</p>');
}
function accountView() {
  return '<h1>Account</h1><section class="card narrow"><h2>Change Your Password</h2>' +
    '<form data-form="password" novalidate><label class="field"><span>Your current password</span><input type="password" name="old" autocomplete="current-password" required></label>' +
    '<label class="field"><span>A new password</span><input type="password" name="password" autocomplete="new-password" required><small>At least twelve characters. Three or four unrelated words work well.</small></label>' +
    '<label class="field"><span>The same password again</span><input type="password" name="again" autocomplete="new-password" required></label>' +
    '<p class="err" role="alert"></p><button type="submit" class="btn secondary">Change My Password</button></form></section>' +
    '<section class="card narrow"><h2>Sign Out Everywhere</h2><p>This ends your sign-in on every phone and computer, this one included. Use it if a device is lost.</p>' +
    '<button type="button" class="btn tertiary" data-act="sign-out-all">Sign Out on Every Device</button></section>';
}

/* ---------- dialogs ---------- */
function dialogView() {
  var d = UI.dialog, close = '<button type="button" class="x" data-act="close-dialog" aria-label="Close">' + String.fromCharCode(215) + '</button>';
  if (d.kind === 'person') {
    if (!d.data) return close + '<p class="wait">Opening' + String.fromCharCode(8230) + '</p>';
    var p = d.data.person, f = d.data.form;
    return close + '<h2>' + esc(p.name) + '</h2><p class="contact">' + contact(p) + '</p>' +
      '<dl class="facts"><div class="fact"><dt>Role</dt><dd>' + esc(ROLE_WORDS[p.role] || p.role) + (p.leads.length ? '<br>Leads: ' + esc(p.leads.join(', ')) : '') + '</dd></div>' +
      (p.household ? '<div class="fact"><dt>Household</dt><dd>' + esc(p.household) + '</dd></div>' : '') +
      '<div class="fact"><dt>Can sign in</dt><dd>' + (!p.active ? 'No. Marked inactive.' : p.email ? 'Yes, with a code sent to ' + esc(p.email) + '.' : 'No. There is no email address.') + '</dd></div></dl>' +
      '<div class="actions"><button type="button" class="btn secondary" data-act="edit-person" data-id="' + esc(p.id) + '">Edit Details</button>' +
      '<button type="button" class="btn tertiary" data-act="enter-form" data-id="' + esc(p.id) + '">' + (f ? 'Change Their Form' : 'Enter a Paper Form') + '</button>' +
      (p.role === 'Administrator' && p.active && p.email ? '<button type="button" class="btn tertiary" data-act="setup-code" data-id="' + esc(p.email) + '">Give a Setup Code</button>' : '') + '</div>' +
      '<h3>Time and Talents</h3>' + (f ? '<p class="caption">Answered ' + esc(fmtDate(f.updated)) + (f.enteredBy ? ', entered by ' + esc(f.enteredBy) : '') + '</p>' + answerSummary(f, true) : '<p class="muted">No answers yet.</p>');
  }
  if (d.kind === 'edit-person') {
    var e = d.person || { name: '', email: '', phone: '', household: '', role: 'Parishioner', leads: [], active: true }, isNew = !d.person;
    var areas = (D.lists.Interest || []).filter(function (i) { return i.code !== 'Not sure yet'; });
    return close + '<h2>' + (isNew ? 'Add a Person' : 'Edit ' + esc(e.name)) + '</h2>' +
      '<form data-form="person" novalidate>' +
      '<label class="field"><span>Name (needed)</span><input type="text" name="Name" value="' + esc(e.name) + '" required></label>' +
      '<label class="field"><span>Email address</span><input type="email" name="Email" value="' + esc(e.email) + '"><small>The sign-in code goes here. Without one, the person cannot sign in.</small></label>' +
      '<label class="field"><span>Phone</span><input type="text" name="Phone" value="' + esc(e.phone) + '"></label>' +
      '<label class="field"><span>Household</span><input type="text" name="Household" value="' + esc(e.household) + '"></label>' +
      '<label class="field"><span>Role</span><select name="Role">' + ['Parishioner', 'Coordinator', 'Administrator'].map(function (r) { return '<option value="' + r + '"' + (e.role === r ? ' selected' : '') + '>' + esc(ROLE_WORDS[r]) + '</option>'; }).join('') + '</select></label>' +
      '<fieldset class="field reveal' + (e.role === 'Coordinator' ? '' : ' hide') + '" data-role-for="Coordinator"><legend>Ministry areas this coordinator leads</legend><div class="checks small">' +
      areas.map(function (i) { return '<label class="check"><input type="checkbox" name="Leads" value="' + esc(i.code) + '"' + (e.leads.indexOf(i.code) >= 0 ? ' checked' : '') + '><span><b>' + esc(i.label) + '</b></span></label>'; }).join('') + '</div></fieldset>' +
      (isNew ? '' : '<label class="check"><input type="checkbox" name="Active"' + (e.active ? ' checked' : '') + '><span><b>Active</b><small>Untick this when someone leaves. They can no longer sign in, and their record is kept.</small></span></label>') +
      '<label class="field"><span>Note for the history</span><input type="text" name="note" maxlength="200"></label>' +
      '<p class="err" role="alert"></p><div class="actions"><button type="submit" class="btn primary">' + (isNew ? 'Add This Person' : 'Save Changes') + '</button><button type="button" class="btn tertiary" data-act="close-dialog">Cancel</button></div></form>';
  }
  if (d.kind === 'setup-code') {
    return close + '<h2>Setup Code for ' + esc(d.name) + '</h2><p>Give this code to ' + esc(d.name) + ' in person or by phone, not by email. It works once. They will need it, together with the code the app emails them, to choose a password.</p>' +
      '<p class="bigcode">' + esc(d.code) + '</p><div class="actions"><button type="button" class="btn secondary" data-act="close-dialog">Done</button></div>';
  }
  return close;
}
