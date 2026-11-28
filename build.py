"""Builds what gets installed.

  python3 build.py https://script.google.com/macros/s/.../exec

Give it the web app URL from the Apps Script deployment (it ends in /exec). Writes into out/:
  bundle.json       the screens as {"css": ..., "js": ...}
  app_carrier.xlsx  the same bundle, base64 in 30,000-character cells, as a one-tab spreadsheet named "App"
  index.html        the page for GitHub Pages, with the web app URL filled in

Needs: pip install openpyxl
"""
import base64, json, os, sys
import openpyxl

SCREEN_FILES = ['a_core.js', 'b_views.js', 'c_actions.js']

here = os.path.dirname(os.path.abspath(__file__))
url = sys.argv[1] if len(sys.argv) > 1 else 'PUT_THE_WEB_APP_URL_HERE'
if len(sys.argv) > 1 and not (url.startswith('https://script.google.com/') and url.endswith('/exec')):
    sys.exit('That does not look like an Apps Script web app URL. It starts with https://script.google.com/ and ends in /exec.')

def read(*p):
    with open(os.path.join(here, *p), encoding='utf-8') as f:
        return f.read()

os.makedirs(os.path.join(here, 'out'), exist_ok=True)
bundle = json.dumps({'css': read('screens', 'style.css'), 'js': '\n'.join(read('screens', f) for f in SCREEN_FILES)}, ensure_ascii=False)
with open(os.path.join(here, 'out', 'bundle.json'), 'w', encoding='utf-8') as f:
    f.write(bundle)

b64 = base64.b64encode(bundle.encode('utf-8')).decode('ascii')
chunks = [b64[i:i + 30000] for i in range(0, len(b64), 30000)]
wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'App'
ws['A1'] = 'The screens of the app, stored as encoded text. The app reads this tab every time it opens. Please leave it alone.'
for i, c in enumerate(chunks):
    ws.cell(row=i + 2, column=1, value=c)
wb.save(os.path.join(here, 'out', 'app_carrier.xlsx'))

page = read('page', 'index.html').replace('PUT_THE_WEB_APP_URL_HERE', url)
with open(os.path.join(here, 'out', 'index.html'), 'w', encoding='utf-8') as f:
    f.write(page)
print('bundle: %d bytes in %d cells (check: total characters in column A from row 2 down = %d)' % (len(bundle.encode('utf-8')), len(chunks), len(b64)))
if len(sys.argv) < 2:
    print('No web app URL was given, so out/index.html still has the placeholder.')
