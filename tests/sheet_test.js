// Checks that the starting sheet built by sheet/build_sheet.py and the back end agree on tab and column names:
// loads the demo .xlsx (as JSON from tests/sheet_to_json.py) into the stand-in and runs the real Code.gs on it.
//   python3 -I tests/sheet_to_json.py out/Serving-at-Trinity_Sheet_v1-DEMO-made-up-people.xlsx out/demo_sheet.json
//   node tests/sheet_test.js out/demo_sheet.json
const fs = require('fs');
const { Sheet, Book, run, codeFrom } = require('./standin.js');
let fails = 0, count = 0;
function ok(cond, label) { count++; if (!cond) { fails++; console.log('FAIL  ' + label); } else console.log('ok    ' + label); }

const data = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const sheets = Object.keys(data).map(name => {
  const rows = data[name].rows.map(r => r.map(v => v && typeof v === 'object' && v.date ? new Date(v.date + '-06:00') : v));
  const sh = new Sheet(name, rows, data[name].formulas);
  sh.maxRows = 2000; sh.hidden = data[name].hidden;
  return sh;
});
const bundle = JSON.stringify({ css: 'p{}', js: '1' });
sheets.push(new Sheet('App', [['Screens'], [Buffer.from(bundle).toString('base64')]]));
const book = new Book(sheets); const g = run(book);
const signIn = email => { g.post({ op: 'sendcode', email }); return g.post({ op: 'signin', email, code: codeFrom(book, email) }); };

ok(Object.keys(data).join() === 'Read me,People,Time and Talents,Lists,Settings,Access,Log' && data.Access.hidden && data.Log.hidden, 'the sheet has the expected tabs, with Access and Log hidden');
let s = signIn('hattie@example.org');
ok(s.ok && s.name === 'Hattie Lindqvist', 'a person on the sheet’s People tab signs in');
let r = g.post({ op: 'load', email: s.email, token: s.token, views: ['lists', 'mine'] });
ok(r.ok && r.data.lists.lists.Interest.length === 11 && r.data.lists.lists.Skill.length === 21 && r.data.lists.lists.Load.length === 3, 'the Lists tab gives the form its choices');
ok(/Tell us what you enjoy/.test(r.data.lists.words['Form opening words']), 'the Settings tab gives the opening words');
ok(r.data.mine[0].form && r.data.mine[0].form.Interests.join() === 'Worship,Pastoral Care' && r.data.mine[0].form.updated === '2026-11-02 10:15', 'saved answers on the sheet load, with their date');
r = g.post({ op: 'saveform', email: s.email, token: s.token, personId: 'P0005', answers: { Interests: ['Formation'], 'How often': 'Weekly' } });
const form = book.tab('Time and Talents');
ok(r.ok && form.at('Person ID', 'P0005', 'Interests') === 'Formation', 'a changed form is saved to the right row');
s = signIn('nakamura@example.org');
r = g.post({ op: 'saveform', email: s.email, token: s.token, personId: 'P0007', answers: { Interests: ['Worship'] } });
const row = form.find('Person ID', 'P0007');
ok(r.ok && row === 6 && form.f[row + ',2'] && !form.f[row + ',5'], 'first answers go on the next prepared row, leaving the Name formula in place');
ok(book.tab('Log').getLastRow() === 3 && book.tab('Access').getLastRow() === 3, 'the Log and Access tabs on the sheet are written to');
s = signIn('marisol@example.org');
r = g.post({ op: 'load', email: s.email, token: s.token, views: ['roster'] });
ok(r.ok && r.data.roster.people.map(p => p.name).join() === 'Sam Nakamura,Theo Brandt', 'a coordinator on the sheet sees the people who named their area');
console.log('\n' + count + ' checks. ' + (fails ? fails + ' FAILED' : 'All passed.'));
process.exit(fails ? 1 : 0);
