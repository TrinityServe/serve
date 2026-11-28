"""Dumps an .xlsx built by sheet/build_sheet.py as JSON for tests/sheet_test.js.   python3 -I tests/sheet_to_json.py IN.xlsx OUT.json"""
import json, sys, datetime
from openpyxl import load_workbook
wb = load_workbook(sys.argv[1])
out = {}
for ws in wb.worksheets:
    rows, formulas = [], []
    for r, row in enumerate(ws.iter_rows(), 1):
        line = []
        for c, cell in enumerate(row, 1):
            v = cell.value
            if isinstance(v, str) and v.startswith('='):
                formulas.append([r, c, v]); v = ''
            elif isinstance(v, datetime.datetime):
                v = {'date': v.strftime('%Y-%m-%dT%H:%M:00')}
            line.append('' if v is None else v)
        rows.append(line)
    out[ws.title] = {'rows': rows, 'formulas': formulas, 'hidden': ws.sheet_state == 'hidden'}
json.dump(out, open(sys.argv[2], 'w'))
