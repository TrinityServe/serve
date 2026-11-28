"""Builds the starting Google Sheet for Serving at Trinity as an .xlsx file to upload to Drive.

  python3 sheet/build_sheet.py OUT_FOLDER

Writes two files:
  Serving-at-Trinity_Sheet_v1-DRAFT.xlsx                 empty of people, ready for Trinity's list
  Serving-at-Trinity_Sheet_v1-DEMO-made-up-people.xlsx   the same sheet with eleven invented people, for trying the app

The App tab (the screens) is not in these files. It comes from build.py as out/app_carrier.xlsx.
Needs: pip install openpyxl
"""
import json, os, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.utils import get_column_letter

here = os.path.dirname(os.path.abspath(__file__))
out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, '..', 'out')
os.makedirs(out, exist_ok=True)
LISTS = json.load(open(os.path.join(here, 'lists.json'), encoding='utf-8'))

PEOPLE = ['Person ID', 'Name', 'Email', 'Phone', 'Household', 'Role', 'Leads', 'Active']
FORM = ['Person ID', 'Name', 'Updated', 'Entered by', 'Interests', 'Skills', 'Instrument', 'Other skill', 'Hopes', 'Serve whom', 'Free when',
        'How often', 'Serves now', 'Load', 'Anything else', 'Keep from coordinators']
ACCESS = ['Email', 'Sign-in', 'Setup code', 'Changed', 'Session key', 'Code', 'Code expires']
LOG = ['When', 'Who', 'Tab', 'Item', 'Field', 'From', 'To', 'Note']
FORM_ROWS = 600

BOLD = Font(bold=True)
HEAD_FILL = PatternFill('solid', fgColor='F5F1E8')
WRAP = Alignment(wrap_text=True, vertical='top')

def head(ws, names, widths):
    for i, n in enumerate(names, 1):
        c = ws.cell(row=1, column=i, value=n); c.font = BOLD; c.fill = HEAD_FILL
        ws.column_dimensions[get_column_letter(i)].width = widths[i - 1] if i <= len(widths) else 18
    ws.freeze_panes = 'A2'

def as_text(ws, cols, rows):
    for col in cols:
        for r in range(2, rows + 1):
            ws.cell(row=r, column=col).number_format = '@'

README = [
    ('Serving at Trinity: what this sheet is', True),
    ('This Google Sheet holds every record for Serving at Trinity, the app where people at Trinity Episcopal Church fill in the Time and Talents form (what they enjoy, what they do well, and when they are free). The app reads and writes this sheet. People who use the app never open the sheet and need no access to it.', False),
    ('Only the account that owns this sheet should be able to open it. Anyone who can open the sheet can read every answer in it.', False),
    ('', False),
    ('The tabs', True),
    ('People. One row for each person. The app gives each new person a Person ID (P0001, P0002, and so on). Names, households, and contact details come from Realm, the parish database, so change them there first. Email is where the sign-in code is sent. Role is blank for a parishioner, or Coordinator, or Administrator. Leads lists the ministry areas a coordinator leads, separated by semicolons, spelled as on the Lists tab. Active is blank or Yes for someone who may sign in, and No for someone who has left.', False),
    ('The three roles. A Parishioner sees and changes only their own form. A Coordinator also sees the people who checked the ministry area they lead, with only their interests and skills. An Administrator sees and changes everything, and is meant to be the Rector and the Office Manager only. An administrator or coordinator needs an email address that nobody else uses.', False),
    ('Time and Talents. One row for each person who has answered. The app writes these rows. The Name column is worked out from the People tab, so do not type in it. Several answers in one cell are separated by semicolons. "Keep from coordinators" is Yes when the person ticked the box asking that only the Rector and the Office Manager see their answers.', False),
    ('Lists. The choices on the form. List says which question. Code is what is stored, so do not change a code once people have answered. Label is the wording people see, and can be changed freely. Detail is the small print under a choice. Order sets the order. Put No under Active to retire a choice without losing old answers. The ministry areas (the Interest list) carry the same names as the ten ministry areas in the Realm Build Workbook, so a person who checks an area can later be matched to the jobs in it.', False),
    ('Settings. Wording the app shows. "Form opening words" is the sentence at the top of the form.', False),
    ('Access, Log, and App are hidden. Access holds sign-in records in scrambled form. Log has one line for each change made through the app: when, who, and what. App holds the screens as encoded text. Leave all three alone.', False),
    ('', False),
    ('If something has to be fixed by hand', True),
    ('To let the very first administrator in: add them to the People tab with Role Administrator. Then unhide the Access tab, type their email address in column A of the first empty row, and type a setup code of your choosing in column C (for example TRIN-2026-OSHK). They open the app, ask for a sign-in code, and use both codes to choose a password. After that, administrators give each other setup codes from inside the app.', False),
    ('To shut someone out at once: put No under Active on the People tab.', False),
]

def build(demo):
    wb = Workbook()
    ws = wb.active; ws.title = 'Read me'
    ws.column_dimensions['A'].width = 120
    for i, (t, bold) in enumerate(README, 1):
        c = ws.cell(row=i, column=1, value=t); c.alignment = WRAP
        if bold: c.font = Font(bold=True, size=13)

    ws = wb.create_sheet('People')
    head(ws, PEOPLE, [11, 26, 30, 16, 18, 16, 36, 9])
    as_text(ws, [1, 3, 4, 7], 1500)
    dv = DataValidation(type='list', formula1='"Administrator,Coordinator,Parishioner"', allow_blank=True, showErrorMessage=True,
                        errorTitle='Role', error='Leave this blank for a parishioner, or choose Coordinator or Administrator.')
    ws.add_data_validation(dv); dv.add('F2:F1500')
    dv2 = DataValidation(type='list', formula1='"Yes,No"', allow_blank=True, showErrorMessage=True, errorTitle='Active', error='Yes, No, or blank.')
    ws.add_data_validation(dv2); dv2.add('H2:H1500')
    if demo:
        rows = [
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
            ['P0011', 'Gone Away', 'gone@example.org', '', '', '', '', 'No'],
        ]
        for r, row in enumerate(rows, 2):
            for c, v in enumerate(row, 1): ws.cell(row=r, column=c, value=v)

    ws = wb.create_sheet('Time and Talents')
    head(ws, FORM, [11, 24, 17, 18, 40, 44, 16, 20, 30, 30, 30, 22, 28, 16, 50, 14])
    for r in range(2, FORM_ROWS + 2):
        ws.cell(row=r, column=2, value='=IF(A%d="","",IFERROR(INDEX(People!B:B,MATCH(A%d,People!A:A,0)),"not on the People tab"))' % (r, r))
        ws.cell(row=r, column=3).number_format = 'yyyy-mm-dd hh:mm'
    as_text(ws, [1, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], FORM_ROWS + 1)
    if demo:
        import datetime
        demo_rows = [
            ('P0005', datetime.datetime(2026, 11, 2, 10, 15), '', 'Worship; Pastoral Care', 'Singing; Public reading and speaking', '', '', 'A steady routine', 'Older adults', 'Sunday morning', 'About monthly', 'Altar Guild', 'About right', 'An invented note for the demonstration.', ''),
            ('P0008', datetime.datetime(2026, 11, 3, 9, 0), '', 'Outreach; Worship', 'Technology, A/V, photo, and video', '', '', 'Learn something new', '', 'Sunday morning; Weekday evenings', 'Weekly', '', 'I could do more', '', ''),
            ('P0009', datetime.datetime(2026, 11, 4, 14, 30), '', 'Worship', 'Playing an instrument', 'Cello', '', 'Feeling needed and useful', '', '', 'A few times a year', '', '', '', 'Yes'),
            ('P0006', datetime.datetime(2026, 11, 5, 8, 0), 'Jordan Bell', 'Hospitality & Fellowship', 'Cooking and food preparation', '', '', '', '', '', 'About monthly', '', '', '', ''),
        ]
        for r, row in enumerate(demo_rows, 2):
            ws.cell(row=r, column=1, value=row[0])
            for c, v in enumerate(row[1:], 3): ws.cell(row=r, column=c, value=v)

    ws = wb.create_sheet('Lists')
    head(ws, ['List', 'Code', 'Label', 'Detail', 'Order', 'Active'], [14, 46, 52, 60, 8, 8])
    r = 2
    for name, items in LISTS.items():
        for i, (code, label, detail) in enumerate(items, 1):
            for c, v in enumerate([name, code, label, detail, i, ''], 1): ws.cell(row=r, column=c, value=v)
            r += 1
    as_text(ws, [1, 2, 3, 4], 400)

    ws = wb.create_sheet('Settings')
    head(ws, ['Setting', 'Value'], [28, 110])
    ws.cell(row=2, column=1, value='Form opening words')
    ws.cell(row=2, column=2, value='Tell us what you enjoy, what you do well, what you hope to find in serving, and when you are free. A ministry coordinator or the Rector will talk with you before anything is decided.').alignment = WRAP

    ws = wb.create_sheet('Access'); head(ws, ACCESS, [30, 50, 18, 18, 40, 46, 18]); as_text(ws, range(1, 8), 1500); ws.sheet_state = 'hidden'
    ws = wb.create_sheet('Log'); head(ws, LOG, [18, 22, 18, 24, 18, 30, 40, 40]); ws.sheet_state = 'hidden'
    name = 'Serving-at-Trinity_Sheet_v1-' + ('DEMO-made-up-people' if demo else 'DRAFT') + '.xlsx'
    wb.save(os.path.join(out, name))
    print('wrote', name)

build(False); build(True)
