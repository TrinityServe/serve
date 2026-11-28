// Drives the real page and screens in headless Chrome against tests/local_server.js (the real back end on a
// stand-in sheet of made-up people).   node tests/browser_test.js [folder for screenshots]
// Needs Playwright. Run "python3 build.py" first so out/bundle.json is current.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const { make } = require('./local_server.js');
const { codeFrom } = require('./standin.js');

const shots = process.argv[2] || '';
let fails = 0, count = 0;
function ok(cond, label) { count++; if (!cond) { fails++; console.log('FAIL  ' + label); } else console.log('ok    ' + label); }

(async () => {
  const { server, book } = make();
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch();
  const errors = [];
  async function open(viewport, scale) {
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: scale || 1 });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(String(e)));
    page.on('console', m => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await page.goto(base);
    await page.waitForSelector('h1');
    return page;
  }
  const shot = async (page, name, full) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await page.screenshot({ path: path.join(shots, name + '.png'), fullPage: full !== false }); } };
  const text = page => page.evaluate(() => document.body.innerText);
  async function codeIn(page, email) {
    await page.fill('input[name="email"]', email);
    await page.click('button[type="submit"]');
    await page.waitForSelector('input[name="code"]');
    return codeFrom(book, email.trim().toLowerCase());
  }

  // ----- a parishioner on a phone -----
  let page = await open({ width: 390, height: 844 }, 2);
  ok(/Sign In/.test(await text(page)) && !/Hattie|example\.org/.test(await page.content()), 'the sign-in page shows no parish data');
  await shot(page, '01-sign-in-phone');
  let code = await codeIn(page, 'Hattie@example.org');
  ok(/Check Your Email/.test(await text(page)) && /^\d{6}$/.test(code), 'asking for a code moves to the code step, and an email went out');
  await shot(page, '02-enter-code-phone');
  await page.fill('input[name="code"]', code === '111111' ? '222222' : '111111');
  await page.click('button[type="submit"]');
  await page.waitForSelector('.alert');
  ok(/does not match/.test(await text(page)), 'a wrong code is explained on the page');
  await page.fill('input[name="code"]', code);
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Your Time and Talents');
  let t = await text(page);
  ok(/Welcome, Hattie/.test(t) && /Singing/.test(t) && /go gently/.test(t), 'the parishioner lands on their own page with their saved answers');
  ok(!/Theo|Ines|Nakamura|Rowan|People|Sorter/.test(t), 'and sees nobody else and no staff screens');
  await shot(page, '03-my-page-phone');
  await page.click('text=Change My Answers');
  await page.waitForSelector('form.tt');
  ok(await page.isChecked('input[name="Interests"][value="Worship"]') && await page.isChecked('input[name="How often"][value="About monthly"]') && !(await page.isChecked('input[name="keep"]')), 'the form opens with the saved answers ticked');
  await shot(page, '04-form-phone');
  ok(!(await page.isVisible('input[name="Instrument"]')), 'the instrument question is hidden until it applies');
  await page.check('input[name="Interests"][value="Outreach"]');
  await page.check('input[name="Skills"][value="Playing an instrument"]');
  await page.fill('input[name="Instrument"]', 'Viola');
  await page.check('input[name="How often"][value="Weekly"]');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Your Time and Talents');
  t = await text(page);
  ok(/Outreach/.test(t) && /Viola/.test(t) && /Weekly/.test(t) && /Saved\. Thank you\./.test(t), 'saving returns to the page with the new answers and a thank-you');
  const form = book.tab('Time and Talents');
  ok(form.at('Person ID', 'P0005', 'Interests') === 'Outreach; Worship; Pastoral Care' && form.at('Person ID', 'P0005', 'Instrument') === 'Viola', 'and the sheet holds them');
  await page.reload();
  await page.waitForSelector('text=Your Time and Talents');
  ok(/Viola/.test(await text(page)), 'the sign-in survives a reload');
  await page.click('text=Sign out');
  await page.waitForSelector('input[name="email"]');
  ok(!/Viola|Hattie/.test(await page.content()), 'signing out clears the page');
  await page.context().close();

  // ----- two people who share an address; one has never answered -----
  page = await open({ width: 390, height: 844 }, 2);
  code = await codeIn(page, 'nakamura@example.org');
  await page.fill('input[name="code"]', code);
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Your Household');
  t = await text(page);
  ok(/Pat Nakamura/.test(t) && /Sam Nakamura/.test(t) && /entered by the church office/.test(t) && /Not filled in yet/.test(t), 'a shared address shows a form for each person');
  await shot(page, '05-household-phone');
  await page.click('button[data-act="open-form"][data-id="P0007"]');
  await page.waitForSelector('form.tt');
  await page.check('input[name="Interests"][value="Not sure yet"]');
  await page.check('input[name="keep"]');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Your Household');
  ok(form.at('Person ID', 'P0007', 'Interests') === 'Not sure yet' && form.at('Person ID', 'P0007', 'Keep from coordinators') === 'Yes', 'the second person’s first answers are saved under their own ID');
  await page.context().close();

  // ----- a new parishioner goes straight to the form -----
  const people = book.tab('People');
  people.put(13, 1, 'P0012'); people.put(13, 2, 'Nora Quill'); people.put(13, 3, 'nora@example.org');
  page = await open({ width: 390, height: 844 }, 2);
  code = await codeIn(page, 'nora@example.org');
  await page.fill('input[name="code"]', code);
  await page.click('button[type="submit"]');
  await page.waitForSelector('form.tt');
  ok(/Time and Talents/.test(await text(page)), 'someone with no answers yet lands on the form itself');
  await page.context().close();

  // ----- a coordinator at a desk -----
  page = await open({ width: 1200, height: 900 }, 2);
  code = await codeIn(page, 'marisol@example.org');
  await page.fill('input[name="code"]', code);
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=People Interested in Worship');
  t = await text(page);
  ok(/Hattie Lindqvist/.test(t) && /Theo Brandt/.test(t) && /2 people/.test(t), 'the Worship coordinator sees the two people who named Worship');
  ok(!/Ines|Cello|go gently|steady routine|Older adults|About monthly|Nakamura/.test(await page.content()), 'and nothing private or from another area, anywhere in the page');
  await shot(page, '06-coordinator-desk');
  await page.selectOption('select[data-filter="skill"]', 'Singing');
  t = await text(page);
  ok(/Hattie Lindqvist/.test(t) && !/Theo Brandt/.test(t) && /1 person/.test(t), 'the skill filter narrows the list');
  await page.selectOption('select[data-filter="skill"]', '');
  await page.fill('input[data-input="q"]', 'theo');
  t = await text(page);
  ok(!/Hattie Lindqvist/.test(t) && /Theo Brandt/.test(t), 'so does the name search, and the search box keeps what was typed');
  await page.click('button[data-act="nav"][data-id="me"]');
  await page.waitForSelector('text=Fill In the Form');
  ok(/Not filled in yet/.test(await text(page)), 'a coordinator has their own form too');
  await page.context().close();

  // ----- an administrator: first sign-in, then everything -----
  page = await open({ width: 1200, height: 900 }, 2);
  code = await codeIn(page, 'rector@example.org');
  await page.fill('input[name="code"]', code);
  await page.click('button[type="submit"]');
  await page.waitForSelector('input[name="setupCode"]');
  ok(/Choose Your Password/.test(await text(page)), 'an administrator with no password is sent to choose one');
  await shot(page, '07-admin-setup');
  const acc = book.tab('Access');
  acc.put(acc.find('Email', 'rector@example.org'), acc.col('Setup code'), 'ABCD-1234-EF56');
  await page.fill('input[name="setupCode"]', 'abcd-1234-ef56');
  await page.fill('input[name="password"]', 'correct horse battery staple');
  await page.fill('input[name="again"]', 'correct horse battery stapel');
  await page.click('button[type="submit"]');
  await page.waitForSelector('.alert');
  ok(/not the same/.test(await text(page)), 'two different passwords are caught before anything is sent');
  await page.fill('input[name="setupCode"]', 'abcd-1234-ef56');
  await page.fill('input[name="password"]', 'correct horse battery staple');
  await page.fill('input[name="again"]', 'correct horse battery staple');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Add a Person');
  t = await text(page);
  ok(/People/.test(t) && /Walter Finch/.test(t) && /Sorter/.test(t) && /have answered/.test(t), 'the administrator lands on People, with the staff screens');
  await shot(page, '08-admin-people');
  await page.click('button[data-act="open-person"][data-id="P0005"]');
  await page.waitForSelector('.dialog h2');
  await page.waitForSelector('text=Change Their Form');
  t = await text(page);
  ok(/go gently/.test(t) && /Viola/.test(t) && /Whom they would like to serve/.test(t), 'a person’s page shows the administrator everything');
  await shot(page, '09-admin-person', false);
  await page.keyboard.press('Escape');
  // a paper form for someone with no email
  await page.click('button[data-act="open-person"][data-id="P0010"]');
  await page.waitForSelector('text=Enter a Paper Form');
  ok(/There is no email address/.test(await text(page)), 'the page says why someone cannot sign in');
  await page.click('text=Enter a Paper Form');
  await page.waitForSelector('form.tt');
  ok(/You are entering this form for Walter Finch/.test(await text(page)), 'entering a paper form says whose it is');
  await page.check('input[name="Interests"][value="Buildings & Grounds"]');
  await page.check('input[name="Skills"][value="Gardening and landscaping"]');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Add a Person');
  ok(form.at('Person ID', 'P0010', 'Entered by') === 'Rowan Abbott' && form.at('Person ID', 'P0010', 'Skills') === 'Gardening and landscaping', 'the paper form is saved and marked with who entered it');
  // add a person
  await page.click('text=Add a Person');
  await page.waitForSelector('form[data-form="person"]');
  await page.fill('input[name="Name"]', 'Opal Reyes');
  await page.fill('input[name="Email"]', 'Opal@Example.org');
  await page.selectOption('select[name="Role"]', 'Coordinator');
  await page.check('input[name="Leads"][value="Formation"]');
  await shot(page, '10-admin-add-person', false);
  await page.click('form[data-form="person"] button[type="submit"]');
  await page.waitForSelector('text=Opal Reyes');
  ok(people.at('Name', 'Opal Reyes', 'Person ID') === 'P0013' && people.at('Name', 'Opal Reyes', 'Leads') === 'Formation' && people.at('Name', 'Opal Reyes', 'Email') === 'opal@example.org', 'adding a person writes the People tab with the next ID');
  // edit a person
  await page.click('button[data-act="open-person"][data-id="P0008"]');
  await page.waitForSelector('text=Edit Details');
  await page.click('text=Edit Details');
  await page.waitForSelector('form[data-form="person"]');
  await page.fill('input[name="Phone"]', '920-555-0188');
  await page.fill('input[name="note"]', 'New number');
  await page.click('form[data-form="person"] button[type="submit"]');
  await page.waitForSelector('text=920-555-0188');
  ok(people.at('Person ID', 'P0008', 'Phone') === '920-555-0188' && people.at('Person ID', 'P0008', 'Role') === '', 'editing changes only the field that changed');
  // the sorter
  await page.click('button[data-act="nav"][data-id="sorter"]');
  await page.waitForSelector('select[data-filter="area"]');
  await page.selectOption('select[data-filter="area"]', 'Worship');
  t = await text(page);
  ok(/3 people/.test(t) && /Ines Calloway/.test(t) && /Not shared with coordinators/.test(t) && /Cello/.test(t), 'the sorter finds everyone who named Worship, the kept-private one included');
  await shot(page, '11-admin-sorter');
  await page.selectOption('select[data-filter="free"]', 'Weekday evenings');
  t = await text(page);
  ok(/1 person/.test(t) && /Theo Brandt/.test(t) && !/Ines Calloway/.test(t), 'filters combine');
  // checks, history, account
  await page.click('button[data-act="nav"][data-id="checks"]');
  await page.waitForSelector('text=Things on the sheet');
  ok(/Jordan Bell is an administrator and has not set a password/.test(await text(page)), 'the checks page lists what needs attention');
  await shot(page, '12-admin-checks');
  await page.click('button[data-act="nav"][data-id="log"]');
  await page.waitForSelector('table');
  t = await text(page);
  ok(/Opal Reyes/.test(t) && /New number/.test(t) && /First answers/.test(t) && !/go gently|Viola/.test(t), 'the history shows changes and who made them, without the answers');
  await page.click('button[data-act="nav"][data-id="people"]');
  await page.waitForSelector('text=Add a Person');
  await page.click('button[data-act="open-person"][data-id="P0002"]');
  await page.waitForSelector('text=Give a Setup Code');
  await page.click('text=Give a Setup Code');
  await page.waitForSelector('.bigcode');
  const setupCode = (await page.textContent('.bigcode')).trim();
  ok(/^[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}$/.test(setupCode) && acc.at('Email', 'office@example.org', 'Setup code') === setupCode, 'a setup code for the other administrator is shown once');
  await page.keyboard.press('Escape');
  await page.click('text=Sign out');
  await page.waitForSelector('input[name="email"]');
  // second sign-in: code, then password
  code = await codeIn(page, 'rector@example.org');
  await page.fill('input[name="code"]', code);
  await page.click('button[type="submit"]');
  await page.waitForSelector('input[name="password"]');
  ok(/One More Step/.test(await text(page)), 'a returning administrator is asked for the password after the code');
  await page.fill('input[name="password"]', 'wrong password entirely');
  await page.click('button[type="submit"]');
  await page.waitForSelector('.alert');
  await page.fill('input[name="password"]', 'correct horse battery staple');
  await page.click('button[type="submit"]');
  await page.waitForSelector('text=Add a Person');
  ok(true, 'and gets in with code plus password after one wrong try');
  // a sign-in that has run out sends the person back to the sign-in page
  book.later(13 * 60);
  await page.click('button[data-act="nav"][data-id="sorter"]');
  await page.waitForSelector('input[name="email"]');
  ok(/run out/.test(await text(page)) && !/Walter Finch/.test(await page.content()), 'when a sign-in runs out, the page clears and asks for a new one');
  await page.context().close();

  ok(errors.length === 0, 'no script errors in any browser session' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close();
  server.close();
  console.log('\n' + count + ' checks. ' + (fails ? fails + ' FAILED' : 'All passed.'));
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
