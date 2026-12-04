"""Independent inputs and answers for the large-load context tool, for three
utilities (add-large-load-screen: request-context, "Verification"), written
apart from gridprims' JavaScript with Python's csv module. It re-reads EIA's
and FERC's own definitions rather than calling any gridprims code, so what it
prints is a check on the join the site publishes as well as on the arithmetic.

    python3 -I verify/tools/large-load-context-check.py <repo root> 195 3989 13511 > verify/reference/large-load-context-3-utilities.json
"""

import csv
import gzip
import hashlib
import json
import sys


root = sys.argv[1]
ids = [int(x) for x in sys.argv[2:]]
REQ_MW, LOAD_FACTOR = 300.0, 80.0
SECTORS = ['res', 'com', 'ind', 'trn']
KIND = {'Bundled': 'bundled', 'Delivery': 'delivery', 'Energy': 'energy'}

P = {
    'eia861Sales': 'data/eia-861/2026-10/sales.csv.gz',
    'eia861Delivery': 'data/eia-861/2026-10/delivery.csv.gz',
    'ferc714Peaks': 'data/pudl-ferc714/2026-10/annual_peaks.csv.gz',
}

def rows(rel):
    with gzip.open(f'{root}/{rel}', 'rt', newline='') as f:
        return list(csv.DictReader(f))

def num(x):
    return float(x) if x not in ('', None) else 0.0

def digest(rel):
    h = hashlib.sha256()
    with open(f'{root}/{rel}', 'rb') as f:
        for b in iter(lambda: f.read(1 << 16), b''):
            h.update(b)
    return h.hexdigest()

retail = [r for r in rows(P['eia861Sales']) + rows(P['eia861Delivery']) if r['utility_id'] != '88888']
peaks = rows(P['ferc714Peaks'])
peak_year = max(int(r['year']) for r in peaks)
peaks_now = [r for r in peaks if int(r['year']) == peak_year]

def one(eia_id):
    mine = [r for r in retail if r['utility_id'] == str(eia_id)]
    kinds = {}
    for r in mine:
        k = kinds.setdefault(KIND.get(r['service_type'], 'other'), {s: {'sales': 0.0, 'customers': 0.0} for s in SECTORS})
        for s in SECTORS:
            k[s]['sales'] += num(r[f'{s}_sales'])
            k[s]['customers'] += num(r[f'{s}_customers'])
    wires = [k for k in ('bundled', 'delivery') if k in kinds]
    basis = wires if wires and sum(kinds[k][s]['sales'] for k in wires for s in SECTORS) > 0 else ['energy']
    sales_mwh = sum(kinds[k][s]['sales'] for k in basis for s in SECTORS if k in kinds)
    res_sales = sum(kinds[k]['res']['sales'] for k in basis if k in kinds)
    res_cust = sum(kinds[k]['res']['customers'] for k in basis if k in kinds)
    res_kwh = round(res_sales * 1000.0 / res_cust)   # the picker rounds to whole kWh
    own = [r for r in peaks_now if r['utility_id_eia'] == str(eia_id) and r['peak_mw']]
    peak_mw = num(own[0]['peak_mw']) if own else 0.0

    energy = REQ_MW * (LOAD_FACTOR / 100.0) * 8760.0
    sales_rounded = round(sales_mwh)                 # the picker rounds to whole MWh
    return {
        'eiaId': eia_id,
        'name': mine[0]['utility_name'],
        'states': sorted({r['state'] for r in mine}),
        'basis': ' and '.join(basis),
        'peakYear': peak_year,
        'inputs': {
            'requestMw': REQ_MW, 'loadFactor': LOAD_FACTOR,
            'peakMw': peak_mw, 'salesMwh': sales_rounded, 'residentialKwh': res_kwh,
        },
        'expect': {
            'peakShare': round(REQ_MW / peak_mw * 100.0, 6),
            'energyMwh': round(energy, 6),
            'salesShare': round(energy / sales_rounded * 100.0, 6),
            'homes': round(energy * 1000.0 / res_kwh, 6),
        },
    }

print(json.dumps({
    'about': "The large-load context tool's inputs and answers for three utilities, computed independently of gridprims with Python's csv module from the published EIA-861 and FERC Form 714 rows in this repository's snapshots. Retail sales are the utility's bundled plus delivery-only sales over every sector and state (energy-only where it has no wires sales); average residential use is residential sales divided by residential customers on that basis; the peak is the utility's own Form 714 planning-area peak in the form's latest year. The request is 300 MW at an 80% load factor.",
    'source': {k: {'path': v, 'sha256': digest(v)} for k, v in P.items()},
    'request': {'requestMw': REQ_MW, 'loadFactor': LOAD_FACTOR},
    'utilities': [one(i) for i in ids],
}, indent=1))
