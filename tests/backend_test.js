// Runs the real backend/Code.gs against an in-memory stand-in for the sheet.   node tests/backend_test.js
// Every person here is made up.
const { run, codeFrom, freshBook, Sheet, Book } = require('./standin.js');

let fails = 0, count = 0;
function ok(cond, label) { count++; if (!cond) { fails++; console.log('FAIL  ' + label); } else console.log('ok    ' + label); }

const ADMIN = 'rector@example.org', ADMIN2 = 'office@example.org', WORSHIP = 'marisol@example.org', OUTREACH = 'desmond@example.org';
const HATTIE = 'hattie@example.org', SHARED = 'nakamura@example.org', THEO = 'theo@example.org', INES = 'ines@example.org';
const PW = 'correct horse battery staple';

/** Signs a parishioner or coordinator in with an emailed code. */
function signIn(g, book, email) {
  const s = g.post({ op: 'sendcode', email });
  if (!s.ok) throw new Error('sendcode: ' + s.error);
  const r = g.post({ op: 'signin', email, code: codeFrom(book, email) });
  if (!r.ok) throw new Error('signin: ' + r.error);
  return { email, token: r.token, role: r.role, name: r.name, until: r.until };
}
/** Gives an administrator a password the way the owner does for the first one (a setup code typed on the Access tab), then signs in. */
function adminIn(g, book, email) {
  g.post({ op: 'sendcode', email });
  const acc = book.tab('Access');
  if (!acc.at('Email', email, 'Sign-in')) {
    acc.put(acc.find('Email', email), acc.col('Setup code'), 'ABCD-1234-EF56');
    const s = g.post({ op: 'setup', email, code: codeFrom(book, email), setupCode: 'abcd 1234 ef56', password: PW });
    if (!s.ok) throw new Error('setup: ' + s.error);
    return { email, token: s.token, role: s.role, name: s.name };
  }
  const r = g.post({ op: 'signin', email, code: codeFrom(book, email), password: PW });
  if (!r.ok) throw new Error('admin signin: ' + r.error);
  return { email, token: r.token, role: r.role, name: r.name };
}
const as = (u, body) => Object.assign({ email: u.email, token: u.token }, body);
const text = o => JSON.stringify(o);

// 1. the screens
(function () {
  const book = freshBook(); const g = run(book);
  const b = g.get({ op: 'app' });
  ok(b.ok && b.css === 'p{}' && /Screens ok/.test(b.js), 'the screens are joined and decoded from the App tab');
  const bare = text(g.get({}));
  ok(/"shell":1/.test(bare) && !/Hattie|example\.org/.test(bare), 'a bare visit gives nothing away');
  const none = run(new Book([new Sheet('People', [['Person ID']])]));
  ok(/could not be loaded/.test(none.get({ op: 'app' }).error), 'a missing App tab is explained');
  ok(!g.post('not json').ok && !g.post('null').ok && !g.post({ op: 'nope' }).ok, 'unreadable and unknown requests are refused');
})();

// 2. nothing without a sign-in
(function () {
  const book = freshBook(); const g = run(book);
  ['load', 'saveform', 'write', 'password', 'setupcode', 'signout'].forEach(op => {
    const r = g.post({ op, views: ['roster', 'answers', 'mine'], personId: 'P0005', answers: {}, ops: [] });
    ok(!r.ok && r.auth && !r.data, op + ' is refused without a sign-in');
  });
  const r = g.post({ op: 'load', email: HATTIE, token: 'c.99999999999999.made-up', views: ['mine'] });
  ok(!r.ok && r.auth, 'a made-up token is refused');
  ok(!g.post({ op: 'load', email: HATTIE, views: ['mine'] }).ok, 'an email alone is refused');
})();

// 3. the emailed code
(function () {
  const book = freshBook(); const g = run(book);
  let r = g.post({ op: 'sendcode', email: ' Hattie@Example.org ' });
  ok(r.ok && book.mail.length === 1 && book.mail[0].to === HATTIE && /^\d{6}$/.test(codeFrom(book, HATTIE)), 'a parishioner is emailed a six-digit code');
  ok(!/\d{6}/.test(book.mail[0].subject) && /ignore this email/.test(book.mail[0].body), 'the email keeps the code out of the subject and says what to do if it was not asked for');
  const acc = book.tab('Access');
  ok(acc.hidden && acc.at('Email', HATTIE, 'Code') && acc.at('Email', HATTIE, 'Code').indexOf(codeFrom(book, HATTIE)) < 0, 'the Access tab is hidden and keeps the code scrambled');
  const stranger = g.post({ op: 'sendcode', email: 'stranger@example.org' });
  ok(text(stranger) === text(r) && book.mail.length === 1 && !acc.find('Email', 'stranger@example.org'), 'a stranger gets the same answer, no email, and no Access row');
  ok(text(g.post({ op: 'sendcode', email: 'gone@example.org' })) === text(r) && book.mail.length === 1, 'someone marked inactive gets the same answer and no email');
  ok(!g.post({ op: 'sendcode', email: 'not an address' }).ok && !g.post({ op: 'sendcode' }).ok, 'something that is not an address is refused');
  r = g.post({ op: 'signin', email: HATTIE, code: '000000' === codeFrom(book, HATTIE) ? '111111' : '000000' });
  ok(!r.ok && /does not match/.test(r.error) && !r.token, 'a wrong code is refused');
  const code = codeFrom(book, HATTIE);
  r = g.post({ op: 'signin', email: HATTIE, code: code.slice(0, 3) + ' ' + code.slice(3) });
  ok(r.ok && r.role === 'Parishioner' && r.name === 'Hattie Lindqvist' && /^c\.\d+\./.test(r.token), 'the right code signs a parishioner in, with or without a space');
  ok(!g.post({ op: 'signin', email: HATTIE, code }).ok, 'a code works once');
  ok(g.post({ op: 'load', email: HATTIE, token: r.token, views: ['mine'] }).ok, 'the sign-in loads the person\u2019s own page');
  g.post({ op: 'sendcode', email: THEO });
  const old = codeFrom(book, THEO);
  book.later(11);
  ok(!g.post({ op: 'signin', email: THEO, code: old }).ok, 'a code runs out after ten minutes');
  g.post({ op: 'sendcode', email: THEO });
  const first = codeFrom(book, THEO);
  g.post({ op: 'sendcode', email: THEO });
  ok(first === codeFrom(book, THEO) || !g.post({ op: 'signin', email: THEO, code: first }).ok, 'asking again replaces the earlier code');
  ok(g.post({ op: 'signin', email: THEO, code: codeFrom(book, THEO) }).ok, 'the newest code works');
  r = g.post({ op: 'signin', email: 'stranger@example.org', code: '123456' });
  ok(!r.ok && /does not match/.test(r.error), 'a stranger with any code gets the same refusal as a wrong code');
})();

// 4. limits on sending and guessing
(function () {
  const book = freshBook(); const g = run(book);
  let r;
  for (let i = 0; i < 3; i++) r = g.post({ op: 'sendcode', email: HATTIE });
  ok(r.ok && book.mail.length === 3, 'three codes can be sent in fifteen minutes');
  r = g.post({ op: 'sendcode', email: HATTIE });
  ok(!r.ok && /Three codes/.test(r.error) && book.mail.length === 3, 'a fourth is refused');
  for (let i = 0; i < 4; i++) r = g.post({ op: 'sendcode', email: 'stranger@example.org' });
  ok(!r.ok && /Three codes/.test(r.error), 'the same limit answers a stranger the same way');
  book.later(16);
  ok(g.post({ op: 'sendcode', email: HATTIE }).ok && book.mail.length === 4, 'and sending works again after fifteen minutes');
  const good = codeFrom(book, HATTIE);
  for (let i = 0; i < 6; i++) r = g.post({ op: 'signin', email: HATTIE, code: good === '999999' ? '888888' : '999999' });
  r = g.post({ op: 'signin', email: HATTIE, code: good });
  ok(!r.ok && /Too many tries/.test(r.error), 'six wrong codes lock the address, even for the right code');
  ok(/Too many tries/.test(g.post({ op: 'sendcode', email: HATTIE }).error), 'and no new code is sent while it is locked');
  book.later(16);
  g.post({ op: 'sendcode', email: HATTIE });
  ok(g.post({ op: 'signin', email: HATTIE, code: codeFrom(book, HATTIE) }).ok, 'the lock lifts after fifteen minutes');
  book.quota = 0;
  r = g.post({ op: 'sendcode', email: THEO });
  ok(!r.ok && /all the email/.test(r.error), 'a spent daily email allowance is explained');
  ok(/all the email/.test(g.post({ op: 'sendcode', email: 'stranger2@example.org' }).error), 'and a stranger hears the same thing');
})();

// 5. administrators need a setup code, a password, and the emailed code
(function () {
  const book = freshBook(); const g = run(book);
  const acc = () => book.tab('Access');
  g.post({ op: 'sendcode', email: ADMIN });
  let code = codeFrom(book, ADMIN);
  let r = g.post({ op: 'signin', email: ADMIN, code });
  ok(!r.ok && r.needSetup && !r.token, 'an administrator with no password cannot sign in with the emailed code alone');
  r = g.post({ op: 'setup', email: ADMIN, code, setupCode: 'ABCD-1234-EF56', password: PW });
  ok(!r.ok && /did not match/.test(r.error), 'setup is refused when no setup code was issued');
  acc().put(acc().find('Email', ADMIN), acc().col('Setup code'), 'ABCD-1234-EF56');
  r = g.post({ op: 'setup', email: ADMIN, code: '000000', setupCode: 'ABCD-1234-EF56', password: PW });
  ok(!r.ok, 'setup is refused with the setup code but a wrong emailed code');
  r = g.post({ op: 'setup', email: ADMIN, code, setupCode: 'WRONG-0000-0000', password: PW });
  ok(!r.ok, 'setup is refused with the emailed code but a wrong setup code');
  r = g.post({ op: 'setup', email: ADMIN, code, setupCode: 'abcd 1234 ef56', password: 'too short' });
  ok(!r.ok && /twelve characters/.test(r.error), 'a short password is refused');
  r = g.post({ op: 'setup', email: ADMIN, code, setupCode: 'abcd 1234 ef56', password: PW });
  ok(r.ok && r.role === 'Administrator' && /^p\./.test(r.token), 'both codes together set the password and sign in');
  const stored = acc().at('Email', ADMIN, 'Sign-in');
  ok(/^[0-9a-f]{32}:/.test(stored) && stored.indexOf(PW) < 0 && acc().at('Email', ADMIN, 'Setup code') === '' && acc().at('Email', ADMIN, 'Code') === '', 'the password is kept scrambled, and both codes are used up');
  const admin = { email: ADMIN, token: r.token };
  ok(!g.post({ op: 'setup', email: ADMIN, code, setupCode: 'ABCD-1234-EF56', password: PW + '2' }).ok, 'a used setup code does not work twice');
  ok(g.post(as(admin, { op: 'load', views: ['roster', 'answers', 'log', 'checks'] })).ok, 'the administrator loads every screen');

  // a second sign-in: code, then password
  g.post({ op: 'sendcode', email: ADMIN }); code = codeFrom(book, ADMIN);
  r = g.post({ op: 'signin', email: ADMIN, code });
  ok(!r.ok && r.needPassword && !r.token, 'the emailed code alone asks for the password');
  r = g.post({ op: 'signin', email: ADMIN, code, password: 'not the password' });
  ok(!r.ok && /password is not right/.test(r.error), 'a wrong password is refused');
  r = g.post({ op: 'signin', email: ADMIN, code, password: PW });
  ok(r.ok && /^p\./.test(r.token), 'the code is still good after those, and code plus password signs in');
  r = g.post({ op: 'signin', email: ADMIN, code: '', password: PW });
  ok(!r.ok && !r.token, 'the password alone does not sign in');

  // a parishioner's kind of token is never enough for an administrator
  const people = book.tab('People');
  const hattie = signIn(g, book, HATTIE);
  people.put(people.find('Email', HATTIE), people.col('Role'), 'Administrator');
  r = g.post(as(hattie, { op: 'load', views: ['mine'] }));
  ok(!r.ok && r.auth, 'someone made an administrator has to sign in again with a password before anything loads');
  people.put(people.find('Email', HATTIE), people.col('Role'), '');

  // setup codes
  r = g.post(as(admin, { op: 'setupcode', forEmail: ADMIN2 }));
  ok(r.ok && /^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(r.code) && r.name === 'Jordan Bell', 'an administrator issues a setup code for another administrator');
  ok(!g.post(as(admin, { op: 'setupcode', forEmail: HATTIE })).ok && !g.post(as(admin, { op: 'setupcode', forEmail: 'stranger@example.org' })).ok, 'no setup codes for parishioners or strangers');
  ok(!g.post(as(signIn(g, book, WORSHIP), { op: 'setupcode', forEmail: ADMIN2 })).ok, 'a coordinator cannot issue setup codes');
  g.post({ op: 'sendcode', email: ADMIN2 });
  const two = g.post({ op: 'setup', email: ADMIN2, code: codeFrom(book, ADMIN2), setupCode: r.code, password: 'another long password here' });
  ok(two.ok && two.role === 'Administrator', 'the second administrator sets their own password with it');
  ok(!g.post({ op: 'setup', email: HATTIE, code: '123456', setupCode: r.code, password: PW }).ok, 'setup is never open to a parishioner');

  // changing a password
  r = g.post(as(admin, { op: 'password', old: 'nope', password: 'a brand new long password' }));
  ok(!r.ok, 'changing a password needs the current one');
  r = g.post(as(admin, { op: 'password', old: PW, password: 'a brand new long password' }));
  ok(r.ok && r.token !== admin.token, 'a new password gives a new sign-in');
  ok(!g.post(as(admin, { op: 'load', views: ['mine'] })).ok, 'and the old sign-in stops working');
  ok(!g.post(as(signIn(g, book, THEO), { op: 'password', old: '', password: 'a brand new long password' })).ok, 'parishioners have no password to change');
  const log = text(g.post(as({ email: ADMIN, token: r.token }, { op: 'load', views: ['log'] })).data.log);
  ok(/Setup code/.test(log) && /Password/.test(log) && log.indexOf(PW) < 0 && log.indexOf('brand new') < 0, 'the log records that codes and passwords changed, never what they are');
})();

// 5b. the very first administrator: the owner types an email and a setup code on the Access tab by hand
(function () {
  const book = freshBook(); const g = run(book);
  g.get({});
  book.insertSheet('Access');
  const acc = book.tab('Access');
  ['Email', 'Sign-in', 'Setup code', 'Changed', 'Session key', 'Code', 'Code expires'].forEach((h, i) => acc.put(1, i + 1, h));
  acc.put(2, 1, 'Rector@Example.org'); acc.put(2, 3, 'TRIN-2026-OSHK');
  g.post({ op: 'sendcode', email: ADMIN });
  ok(acc.getLastRow() === 2 && acc.cell(2, 3) === 'TRIN-2026-OSHK' && acc.cell(2, 6) !== '', 'a hand-made Access row is reused, and its setup code is kept when a sign-in code is sent');
  let r = g.post({ op: 'signin', email: ADMIN, code: codeFrom(book, ADMIN) });
  ok(r.needSetup, 'the first administrator is sent to choose a password');
  r = g.post({ op: 'setup', email: ADMIN, code: codeFrom(book, ADMIN), setupCode: 'trin 2026 oshk', password: PW });
  ok(r.ok && r.role === 'Administrator', 'and the hand-typed setup code lets them do it');
})();

// 6. sign-ins run out, and can be ended
(function () {
  const book = freshBook(); const g = run(book);
  const hattie = signIn(g, book, HATTIE), marisol = signIn(g, book, WORSHIP), admin = adminIn(g, book, ADMIN);
  book.later(11 * 60);
  ok(g.post(as(admin, { op: 'load', views: ['mine'] })).ok, 'an administrator is still signed in after eleven hours');
  book.later(2 * 60);
  ok(!g.post(as(admin, { op: 'load', views: ['mine'] })).ok && g.post(as(marisol, { op: 'load', views: ['mine'] })).ok, 'after twelve hours the administrator is signed out, and a coordinator is not');
  book.later(14 * 24 * 60);
  ok(!g.post(as(marisol, { op: 'load', views: ['mine'] })).ok && g.post(as(hattie, { op: 'load', views: ['mine'] })).ok, 'after fourteen days the coordinator is signed out, and a parishioner is not');
  book.later(16 * 24 * 60);
  ok(!g.post(as(hattie, { op: 'load', views: ['mine'] })).ok, 'after thirty days the parishioner is signed out');
  const theo = signIn(g, book, THEO);
  const forged = theo.token.split('.'); forged[1] = String(+forged[1] + 1000);
  ok(!g.post({ op: 'load', email: THEO, token: forged.join('.'), views: ['mine'] }).ok, 'a sign-in cannot be stretched by editing its end time');
  const p = theo.token.split('.'); p[0] = 'p';
  ok(!g.post({ op: 'load', email: THEO, token: p.join('.'), views: ['mine'] }).ok, 'or raised by editing its level');
  ok(!g.post({ op: 'load', email: HATTIE, token: theo.token, views: ['mine'] }).ok, 'or used for another address');
  // a long-lived parishioner sign-in does not carry over when the person becomes a coordinator
  const people = book.tab('People');
  people.put(people.find('Email', THEO), people.col('Role'), 'Coordinator');
  people.put(people.find('Email', THEO), people.col('Leads'), 'Worship');
  ok(!g.post(as(theo, { op: 'load', views: ['roster'] })).ok, 'a thirty-day parishioner sign-in is not accepted for a coordinator');
  people.put(people.find('Email', THEO), people.col('Role'), '');
  // a parishioner's sign-in with only a few hours left is still not enough for an administrator
  const late = signIn(g, book, HATTIE);
  book.later(30 * 24 * 60 - 60);
  people.put(people.find('Email', HATTIE), people.col('Role'), 'Administrator');
  ok(!g.post(as(late, { op: 'load', views: ['mine'] })).ok, 'a code-only sign-in is never accepted for an administrator, however little time it has left');
  people.put(people.find('Email', HATTIE), people.col('Role'), '');
  ok(g.post(as(late, { op: 'load', views: ['mine'] })).ok, 'and it works again once the role is taken back');
  const again = signIn(g, book, THEO);
  ok(g.post(as(again, { op: 'signout' })).ok && !g.post(as(again, { op: 'load', views: ['mine'] })).ok, '"sign out everywhere" ends the sign-in');
  const ines = signIn(g, book, INES);
  people.put(people.find('Email', INES), people.col('Active'), 'No');
  ok(!g.post(as(ines, { op: 'load', views: ['mine'] })).ok, 'marking someone inactive shuts them out at once');
  const des = signIn(g, book, OUTREACH);
  people.put(people.find('Email', OUTREACH), people.col('Email'), '');
  ok(!g.post(as(des, { op: 'load', views: ['mine'] })).ok, 'and so does taking their address off the People tab');
})();

// 7. what a parishioner can see
(function () {
  const book = freshBook(); const g = run(book);
  const hattie = signIn(g, book, HATTIE);
  let r = g.post(as(hattie, { op: 'load', views: ['lists', 'mine'] }));
  ok(r.ok && r.role === 'Parishioner' && r.persons.length === 1 && r.data.mine.length === 1 && r.data.mine[0].id === 'P0005', 'a parishioner loads one record: their own');
  ok(r.data.mine[0].form['Anything else'] === 'My husband died in March, so go gently.' && r.data.mine[0].form.Interests.join() === 'Worship,Pastoral Care', 'with all of their own answers');
  const all = text(r);
  ok(!/Theo|Ines|Nakamura|Rowan|920-555-0108|Cello/.test(all), 'and nothing about anyone else');
  ok(r.data.lists.lists.Interest.length === 11 && r.data.lists.lists.Skill.length === 21 && !/Juggling/.test(all), 'the form\u2019s choices come along, without the retired ones');
  ok(r.data.lists.words['Form opening words'] === 'Tell us what you enjoy.' && !/not for the browser/.test(all), 'only the settings meant for the page are sent');
  ['roster', 'answers', 'person', 'log', 'checks'].forEach(v => {
    const x = g.post(as(hattie, { op: 'load', views: ['mine', v], id: 'P0008' }));
    ok(!x.ok && !x.data && /not part of your sign-in/.test(x.error), 'a parishioner cannot load "' + v + '", and the whole request fails');
  });
  ok(!g.post(as(hattie, { op: 'load', views: ['People'] })).ok && !g.post(as(hattie, { op: 'load', views: ['constructor'] })).ok && !g.post(as(hattie, { op: 'load', names: ['People'], views: 'roster' })).ok, 'tab names and odd view names get nothing');
  const shared = signIn(g, book, SHARED);
  r = g.post(as(shared, { op: 'load', views: ['mine'] }));
  ok(r.ok && r.data.mine.map(x => x.name).join() === 'Pat Nakamura,Sam Nakamura' && r.meName === SHARED, 'two people who share an address sign in together and see both records');
  ok(r.data.mine[0].form && r.data.mine[0].form.enteredBy === 'Jordan Bell' && r.data.mine[1].form === null, 'one has answers (entered by the office), the other none yet');
})();

// 8. what a coordinator can see
(function () {
  const book = freshBook(); const g = run(book);
  const marisol = signIn(g, book, WORSHIP);
  let r = g.post(as(marisol, { op: 'load', views: ['roster', 'mine'] }));
  const names = r.data.roster.people.map(x => x.name).join();
  ok(r.ok && r.role === 'Coordinator' && r.leads.join() === 'Worship' && names === 'Hattie Lindqvist,Theo Brandt', 'the Worship coordinator sees the two people who named Worship');
  ok(!/Ines/.test(text(r)) && !/Cello/.test(text(r)), 'not the person who ticked "do not share my answers with ministry coordinators"');
  const h = r.data.roster.people[0];
  ok(Object.keys(h).sort().join() === 'Instrument,Interests,Other skill,Skills,email,id,name,phone,updated', 'for each person: name, contact, interests, and skills, and no other field');
  ok(!/husband|steady routine|Older adults|About monthly|Altar Guild|About right|Sunday morning/.test(text(r)), 'none of the private answers: hopes, whom to serve, availability, load, or anything written');
  ok(!/Nakamura|Cooking/.test(text(r)), 'and nobody from another area');
  ['answers', 'person', 'log', 'checks'].forEach(v => ok(!g.post(as(marisol, { op: 'load', views: [v], id: 'P0005' })).ok, 'a coordinator cannot load "' + v + '"'));
  const des = signIn(g, book, OUTREACH);
  r = g.post(as(des, { op: 'load', views: ['roster'] }));
  ok(r.data.roster.people.map(x => x.name).join() === 'Pat Nakamura,Theo Brandt' && r.data.roster.areas.length === 2, 'a coordinator of two areas sees people from both, and only those');
  // a coordinator whose address is shared gets only a parishioner's access
  const people = book.tab('People');
  people.put(people.find('Name', 'Pat Nakamura'), people.col('Role'), 'Coordinator');
  people.put(people.find('Name', 'Pat Nakamura'), people.col('Leads'), 'Worship');
  const shared = signIn(g, book, SHARED);
  ok(shared.role === 'Parishioner' && !g.post(as(shared, { op: 'load', views: ['roster'] })).ok, 'a shared address never gets a coordinator\u2019s access');
  // losing the role takes the roster away mid-sign-in
  people.put(people.find('Email', WORSHIP), people.col('Role'), '');
  ok(!g.post(as(marisol, { op: 'load', views: ['roster'] })).ok && g.post(as(marisol, { op: 'load', views: ['mine'] })).ok, 'a coordinator who is made a parishioner loses the roster at once and keeps their own page');
})();

// 9. what an administrator can see
(function () {
  const book = freshBook(); const g = run(book);
  const admin = adminIn(g, book, ADMIN);
  let r = g.post(as(admin, { op: 'load', views: ['roster', 'answers', 'checks', 'log'] }));
  ok(r.ok && r.data.roster.kind === 'all' && r.data.roster.people.length === 11, 'the administrator\u2019s roster has everyone, the inactive included');
  const pat = r.data.roster.people.filter(x => x.name === 'Pat Nakamura')[0];
  ok(pat.shared && pat.enteredBy === 'Jordan Bell' && pat.updated === '2026-11-05 08:00', 'it marks shared addresses and who entered a form');
  ok(r.data.answers.length === 4 && r.data.answers.filter(x => x.id === 'P0009')[0].keep === true, 'the sorter view has every answered form, the kept-private one included');
  ok(!/husband/.test(text(r.data.answers)) && r.data.answers.filter(x => x.id === 'P0005')[0].hasNote, 'the sorter view leaves the long written answers out and says there is one');
  r = g.post(as(admin, { op: 'load', views: ['person'], id: 'P0005' }));
  ok(r.ok && /husband/.test(r.data.person.form['Anything else']) && r.data.person.person.phone === '920-555-0105', 'one person\u2019s page has everything');
  ok(!g.post(as(admin, { op: 'load', views: ['person'], id: 'P9999' })).ok, 'an unknown person is explained');
  const checks = g.post(as(admin, { op: 'load', views: ['checks'] })).data.checks;
  ok(checks.some(x => /Walter Finch/.test(x) && /no email/.test(x)), 'the checks name people with no email address');
  ok(checks.some(x => /Jordan Bell/.test(x) && /setup code/.test(x)), 'and an administrator who has no password yet');
  const all = text(g.post(as(admin, { op: 'load', views: ['roster', 'answers', 'checks', 'log', 'mine', 'lists'] })));
  const stored = book.tab('Access').at('Email', ADMIN, 'Sign-in');
  ok(all.indexOf(stored) < 0 && all.indexOf(stored.split(':')[1]) < 0 && !/Session key|HUB_SECRET/.test(all), 'nothing from the Access tab is ever sent, even to an administrator');
})();

// 10. saving the form
(function () {
  const book = freshBook(); const g = run(book);
  const form = book.tab('Time and Talents');
  const theo = signIn(g, book, THEO);
  const answers = { Interests: ['Outreach', 'Worship', 'Outreach'], Skills: ['Singing'], Hopes: [], 'Serve whom': ['Children'], 'Free when': ['Sunday morning'], 'How often': 'Weekly', Load: 'I could do more', 'Serves now': 'Livestream', 'Anything else': '=HYPERLINK("http://x")', Instrument: '', 'Other skill': '', 'Keep from coordinators': true };
  let r = g.post(as(theo, { op: 'saveform', personId: 'P0008', answers }));
  ok(r.ok && form.at('Person ID', 'P0008', 'Interests') === 'Outreach; Worship' && form.at('Person ID', 'P0008', 'Keep from coordinators') === 'Yes', 'a person saves their own answers, in list order with repeats dropped');
  ok(form.at('Person ID', 'P0008', 'Anything else') === '=HYPERLINK("http://x")' && !form.f[form.find('Person ID', 'P0008') + ',' + form.col('Anything else')], 'text that looks like a formula is stored as text');
  ok(Object.prototype.toString.call(form.at('Person ID', 'P0008', 'Updated')) === '[object Date]' && form.at('Person ID', 'P0008', 'Entered by') === '', 'the save is dated, with no "entered by"');
  const log = book.tab('Log');
  const last = log.getLastRow();
  ok(log.hidden && log.cell(last, 2) === 'Theo Brandt' && log.cell(last, 4) === 'Theo Brandt' && /^Changed: /.test(log.cell(last, 7)) && /Anything else/.test(log.cell(last, 7)), 'the log gets one line naming which answers changed');
  ok(!/HYPERLINK|Livestream|Children/.test(JSON.stringify(log.v)), 'and the answers themselves are not copied into the log');
  r = g.post(as(theo, { op: 'load', views: ['mine'] }));
  ok(r.data.mine[0].form['Keep from coordinators'] === true && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(r.data.mine[0].form.updated), 'the saved answers load back');
  const marisol = signIn(g, book, WORSHIP);
  ok(!/Theo/.test(text(g.post(as(marisol, { op: 'load', views: ['roster'] })))), 'ticking the box takes the person off the coordinator\u2019s list at once');

  // someone else's form
  r = g.post(as(theo, { op: 'saveform', personId: 'P0005', answers }));
  ok(!r.ok && /only for yourself/.test(r.error) && form.at('Person ID', 'P0005', 'Interests') === 'Worship; Pastoral Care', 'a parishioner cannot save another person\u2019s form');
  r = g.post(as(marisol, { op: 'saveform', personId: 'P0005', answers }));
  ok(!r.ok && form.at('Person ID', 'P0005', 'Interests') === 'Worship; Pastoral Care', 'neither can a coordinator, even for someone on their list');
  ok(g.post(as(theo, { op: 'saveform', personId: 'P9999', answers })).error === r.error, 'an unknown Person ID gets the same refusal');

  // bad answers
  const bad = (change, label) => { const x = g.post(as(theo, { op: 'saveform', personId: 'P0008', answers: Object.assign({}, answers, change) })); ok(!x.ok, label); };
  bad({ Interests: ['Astronomy'] }, 'an interest that is not on the list is refused');
  bad({ 'How often': 'Hourly' }, 'a frequency that is not on the list is refused');
  bad({ Skills: 'Singing' }, 'a list sent as plain text is refused');
  bad({ 'Anything else': new Array(2100).join('x') }, 'an answer that is too long is refused');
  ok(!g.post(as(theo, { op: 'saveform', personId: 'P0008' })).ok, 'a save with no answers is refused');
  ok(form.at('Person ID', 'P0008', 'Interests') === 'Outreach; Worship', 'and none of those changed what was saved');
  r = g.post(as(theo, { op: 'saveform', personId: 'P0008', answers: Object.assign({}, answers, { Skills: ['Juggling'], 'Person ID': 'P0005', Updated: '1999-01-01', 'Entered by': 'Nobody' }) }));
  ok(r.ok && form.at('Person ID', 'P0008', 'Skills') === 'Juggling' && form.at('Person ID', 'P0008', 'Entered by') === '' && form.find('Person ID', 'P0005') === 2, 'a retired choice already on the list is kept, and extra fields in the request are ignored');

  // first answers, a shared address, and the office entering a paper form
  const shared = signIn(g, book, SHARED);
  r = g.post(as(shared, { op: 'saveform', personId: 'P0007', answers: { Interests: ['Not sure yet'] } }));
  const row = form.find('Person ID', 'P0007');
  ok(r.ok && row === 6 && form.cell(row, form.col('Interests')) === 'Not sure yet' && form.f[row + ',2'], 'first answers go on the next free row, beside the prepared Name formula');
  ok(/First answers/.test(log.cell(log.getLastRow(), 7)) && log.cell(log.getLastRow(), 2) === SHARED, 'and are logged as first answers under the shared address');
  ok(!g.post(as(shared, { op: 'saveform', personId: 'P0008', answers: {} })).ok, 'a shared address still cannot save for someone outside it');
  const admin = adminIn(g, book, ADMIN);
  r = g.post(as(admin, { op: 'saveform', personId: 'P0010', answers: { Interests: ['Buildings & Grounds'], Skills: ['Building trades and maintenance'], 'How often': 'About monthly' } }));
  ok(r.ok && form.at('Person ID', 'P0010', 'Entered by') === 'Rowan Abbott' && /Entered by an administrator/.test(log.cell(log.getLastRow(), 8)), 'an administrator enters a paper form for someone with no email, and it says who entered it');
  r = g.post(as(admin, { op: 'saveform', personId: 'P0001', answers: { Interests: ['Worship'] } }));
  ok(r.ok && form.at('Person ID', 'P0001', 'Entered by') === '', 'an administrator\u2019s own form is their own');
  book.lockBusy = true;
  r = g.post(as(theo, { op: 'saveform', personId: 'P0008', answers }));
  ok(!r.ok && /saving right now/.test(r.error), 'a busy lock gives a plain message');
  book.lockBusy = false;
})();

// 11. changing the People, Lists, and Settings tabs
(function () {
  const book = freshBook(); const g = run(book);
  const people = book.tab('People');
  const hattie = signIn(g, book, HATTIE), marisol = signIn(g, book, WORSHIP), admin = adminIn(g, book, ADMIN);
  const raise = { op: 'write', ops: [{ sheet: 'People', key: { col: 'Person ID', value: 'P0005' }, set: { Role: 'Administrator' } }] };
  let r = g.post(as(hattie, raise));
  ok(!r.ok && /Only an administrator/.test(r.error) && people.at('Person ID', 'P0005', 'Role') === '', 'a parishioner cannot make themselves an administrator');
  ok(!g.post(as(marisol, raise)).ok && !g.post(as(marisol, { op: 'write', ops: [{ sheet: 'People', key: { col: 'Person ID', value: 'P0003' }, set: { Leads: 'Worship; Outreach' } }] })).ok && people.at('Person ID', 'P0003', 'Leads') === 'Worship', 'a coordinator cannot change roles or widen their own areas');
  r = g.post(as(admin, { op: 'write', ops: [{ sheet: 'People', append: { keyCol: 'Phone', idCol: 'Phone', idPrefix: 'X' }, set: { Name: 'Nora Quill', Email: ' Nora@Example.org ', Phone: '920-555-0112' }, note: 'New member' }] }));
  ok(r.ok && r.results[0].id === 'P0012' && people.at('Person ID', 'P0012', 'Email') === 'nora@example.org' && people.at('Person ID', 'P0012', 'Phone') === '920-555-0112', 'an administrator adds a person, who gets the next Person ID whatever the request asks for');
  ok(signIn(g, book, 'nora@example.org').role === 'Parishioner', 'and the new person can sign in');
  r = g.post(as(admin, { op: 'write', ops: [{ sheet: 'People', key: { col: 'Person ID', value: 'P0008' }, set: { Role: 'Coordinator', Leads: 'Formation' }, note: 'Took over church school' }] }));
  ok(r.ok && people.at('Person ID', 'P0008', 'Role') === 'Coordinator', 'an administrator makes someone a coordinator');
  const log = book.tab('Log'), last = log.getLastRow();
  ok(log.cell(last - 1, 2) === 'Rowan Abbott' && log.cell(last - 1, 5) === 'Role' && log.cell(last - 1, 7) === 'Coordinator' && log.cell(last, 8) === 'Took over church school', 'the change is logged field by field with who and why');
  const no = (op, label) => { const x = g.post(as(admin, { op: 'write', ops: [op] })); ok(!x.ok, label + (x.error ? '' : ' (no reason given)')); };
  no({ sheet: 'People', key: { col: 'Person ID', value: 'P0008' }, set: { Role: 'Bishop' } }, 'an unknown role is refused');
  no({ sheet: 'People', key: { col: 'Person ID', value: 'P0008' }, set: { 'Person ID': 'P0001' } }, 'a Person ID cannot be typed over');
  no({ sheet: 'People', key: { col: 'Name', value: 'Theo Brandt' }, set: { Role: '' } }, 'a person has to be named by Person ID');
  no({ sheet: 'People', row: 2, set: { Role: '' } }, 'or not by a bare row number');
  no({ sheet: 'People', key: { col: 'Person ID', value: 'P0008' }, set: { Email: 'not-an-address' } }, 'a bad email address is refused');
  no({ sheet: 'People', key: { col: 'Person ID', value: 'P0008' }, set: { Active: 'Maybe' } }, 'Active has to be Yes or No');
  no({ sheet: 'People', append: {}, set: { Email: 'x@example.org' } }, 'a new person needs a name');
  no({ sheet: 'Access', row: 2, set: { 'Sign-in': 'x' } }, 'the Access tab cannot be written');
  no({ sheet: 'App', row: 2, set: { Screens: 'x' } }, 'the App tab cannot be written');
  no({ sheet: 'Log', row: 2, set: { Who: 'x' } }, 'the Log tab cannot be written');
  no({ sheet: 'Time and Talents', key: { col: 'Person ID', value: 'P0005' }, set: { Interests: 'Astronomy' } }, 'form answers cannot be written around the form\u2019s checks');
  r = g.post(as(admin, { op: 'write', ops: [
    { sheet: 'People', key: { col: 'Person ID', value: 'P0005' }, set: { Phone: '920-555-0199' } },
    { sheet: 'People', key: { col: 'Person ID', value: 'P9999' }, set: { Phone: '1' } }] }));
  ok(!r.ok && people.at('Person ID', 'P0005', 'Phone') === '920-555-0105', 'one bad change stops the whole save');
  r = g.post(as(admin, { op: 'write', ops: [{ sheet: 'Lists', append: { keyCol: 'Code' }, set: { List: 'Skill', Code: 'Beekeeping', Label: 'Keeping bees', Order: 22 }, note: '' }] }));
  ok(r.ok && g.post(as(hattie, { op: 'load', views: ['lists'] })).data.lists.lists.Skill.some(x => x.code === 'Beekeeping'), 'an administrator adds a choice to the form, and it shows up for everyone');
  r = g.post(as(admin, { op: 'write', ops: [{ sheet: 'Settings', key: { col: 'Setting', value: 'Form opening words' }, set: { Value: 'New words.' } }] }));
  ok(r.ok && g.post(as(hattie, { op: 'load', views: ['lists'] })).data.lists.words['Form opening words'] === 'New words.', 'and changes the form\u2019s opening words');
  ok(!g.post(as(admin, { op: 'write', ops: [] })).ok, 'an empty save is refused');
  // the checks notice trouble
  people.put(people.find('Name', 'Sam Nakamura'), people.col('Role'), 'Administrator');
  people.put(people.find('Email', WORSHIP), people.col('Leads'), 'Astronomy');
  const checks = g.post(as(admin, { op: 'load', views: ['checks'] })).data.checks.join(' | ');
  ok(/Pat Nakamura and Sam Nakamura share/.test(checks) && /Astronomy/.test(checks), 'the checks flag a shared address with a raised role, and an area that is not on the list');
})();

console.log('\n' + count + ' checks. ' + (fails ? fails + ' FAILED' : 'All passed.'));
process.exit(fails ? 1 : 0);
