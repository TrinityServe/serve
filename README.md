# Serving at Trinity: first build (draft)

Built November 26, 2026, for Trinity Episcopal Church, Oshkosh, from the Earth & Altar hub starter. "Serving at Trinity" is a working title.

This is the first piece of the Trinity app: signing in, the three kinds of access, and the Time and Talents form (the form where a parishioner says what they enjoy, what they do well, and when they are free). It is a draft. Nothing here has been installed, and no real person's details are in any file.

## What it does now

- **A parishioner** signs in with a six-digit code sent to their email, fills in the Time and Talents form on a phone or computer, and can change it later. They see their own page and nothing else.
- **A coordinator** (someone who leads one of the ten ministry areas) also sees the people who checked their area, with name, phone, email, interests, and skills. They see nothing else from the form, and never anyone who ticked "do not share my answers with ministry coordinators."
- **An administrator** (meant for the Rector and the Office Manager only) sees everyone, can sort people by what they answered, can add people, can enter a form handed in on paper, and can read the history of changes. An administrator signs in with the emailed code and a password.

## What it does not do yet

Jobs and positions, Safe Church tracking, scheduling, the ministry load screens, picking specific jobs under a ministry area, and emails to coordinators when someone is interested. Those wait on rulings and on the ministry load project.

## How it fits together

| Piece | File | What it does |
|---|---|---|
| The sheet | `sheet-files/Serving-at-Trinity_Sheet_v1-DRAFT.xlsx` | Holds every record. Its "Read me" tab explains each tab. |
| The back end | `backend/Code.gs` | A script attached to the sheet. It checks sign-ins, decides what each person may see and change, and keeps the log. |
| The screens | `screens/` | What people see. Stored in the sheet's hidden App tab and sent by the back end. They hold no data. |
| The page | `page/index.html` | A small file for GitHub Pages. It fetches the screens. It holds no data. |

The screens are public code, so they protect nothing. Every rule about who sees what is in `backend/Code.gs`, and the tests check those rules there.

## The rules the back end keeps

- Nobody is sent a whole tab. A request names a screen, and the back end builds that screen's data for the person asking.
- A sign-in code is good for ten minutes and works once. Three codes at most go to one address in fifteen minutes. Six wrong tries lock an address for fifteen minutes.
- The page answers the same way whether or not an address belongs to the parish, so it cannot be used to find out who is a member.
- A sign-in lasts 12 hours for an administrator, 14 days for a coordinator, and 30 days for a parishioner. These are three numbers at the top of `Code.gs`.
- An administrator's password can be set only with two things together: the emailed code, and a setup code another administrator gives them. Email alone can never set it.
- Two people who share one email address sign in together and see each other's forms. A shared address never gets more than a parishioner's access.
- Form answers are checked against the Lists tab. The log records which answers changed, not the answers.
- The Access, Log, and App tabs cannot be changed through the app by anyone.

## Trying it without installing anything

Needs Node and Python 3 with `openpyxl`. The browser test also needs Playwright.

```
python3 build.py                      # joins the screens into out/
node tests/backend_test.js            # 154 checks of the back end against a stand-in sheet
node tests/browser_test.js shots      # 37 checks in headless Chrome, with screenshots in shots/
node tests/local_server.js            # then open http://127.0.0.1:8765 and click around
```

With the local server, sign in as `hattie@example.org` (a parishioner), `marisol@example.org` (a coordinator), or `nakamura@example.org` (two people sharing an address). No email is really sent: read the code at `http://127.0.0.1:8765/__mail`. All eleven people are invented.

## Installing it (a person has to do these steps)

1. **Make the sheet.** Upload `sheet-files/Serving-at-Trinity_Sheet_v1-DRAFT.xlsx` to the Drive of the account that will own it, and open it as a Google Sheet. Set File → Settings → Time zone to Central Time. Check that the Access and Log tabs are hidden, and share the sheet with nobody.
2. **Fill the People tab** from a Realm export: Name, Email, Phone, Household. Give each person a Person ID (P0001, P0002, and so on). Mark the administrators and coordinators.
3. **Attach the script.** In the sheet choose Extensions → Apps Script. Paste `backend/Code.gs` over the starter file. In Project Settings tick "Show appsscript.json manifest file in editor" and paste `backend/appsscript.json` over it. Do this in a browser window signed in to that one Google account only.
4. **Deploy.** Deploy → New deployment → Web app, Execute as "Me", Who has access "Anyone". Authorize, including permission to send email. Copy the URL ending in `/exec`.
5. **Build.** Run `python3 build.py` followed by that URL. It writes `out/app_carrier.xlsx` and `out/index.html`.
6. **Load the screens.** Upload `out/app_carrier.xlsx` to Drive as a Google Sheet, copy its one tab into the main sheet, name it `App`, and hide it. The characters in column A from row 2 down should add up to the number `build.py` printed.
7. **Publish the page.** Put `out/index.html` in a public GitHub repository as `index.html` and turn on Pages.
8. **Let the first administrator in.** The sheet's "Read me" tab gives the steps (an email address and a setup code typed on the Access tab).

Sign-in emails come from the account that owns the sheet. Google limits how many it will send in a day (about 100 for a personal account and about 1,500 for a Google Workspace account), so a parish-wide invitation should go out over a few days or from a Workspace account.

## What has and has not been proven

Proven here: the back end's rules, by 154 checks. Eleven of the rules were also broken on purpose, one at a time, and each time at least one check failed. The screens, by 37 checks in a real browser at phone and desk sizes. The starting sheet's tab and column names against the back end, by 9 checks.

Not proven: anything in Google itself. The script has not been pasted into Apps Script, no email has been sent, and the sheet has not been opened in Google Sheets. The Earth & Altar hub this is built on runs in production, and the parts taken from it are unchanged in how they talk to Google. The parts that are new and need a first live try are sending email and the sign-in code.
