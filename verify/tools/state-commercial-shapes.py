# Typical commercial hourly shapes by state (add-electrification-tools 1.5): for each state, the 15 commercial
# building-type aggregates of the NLR End-Use Load Profiles (ComStock AMY2018 release 3 of 2025, upgrade 0,
# timeseries_aggregates/by_state), CC BY 4.0, turned into average hour-of-day profiles of electricity for weekdays
# and for weekends in each month, normalized so each month of 2018 sums to 1.0.
#
# Two grains come out of the same files. The state's commercial stock as a whole gives "stock": the pattern as
# published ("all"), the same stock with the electricity that delivers space heat taken out ("noElectricHeat"),
# and that space heating on its own ("electricHeat", by month share and by hour within the month). Each building
# type gives its own space-heating pattern under "types", because a school empties in summer and a hospital does
# not, so one commercial heating pattern would fit neither. Summing the type files weights the stock by the floor
# area each type represents, which is what the aggregates carry; each type's floor-area share is recorded.
#
# Space heat here is out.electricity.heating alone: ComStock publishes no heat-pump backup column, and the fans
# and pumps that distribute heat stay in, as they do in a building heated by gas. The release publishes no county
# aggregates since 2022, so the shape is the state's, and says so. A state with too few buildings of a type gets
# no aggregate for it, and that type is simply absent from the state's "types"; Delaware publishes no hospital. Interval-ending timestamps are read as the hour
# the interval falls in. Dev-time only, Python 3 standard library; downloads about 155 MB a state, keeping only
# the derived shapes and each file's SHA-256. A state's 15 files are fetched at once and then read in a fixed
# order, so the run is bounded by the network rather than by one file at a time and the output does not depend
# on which download finished first:
#   python3 -I verify/tools/state-commercial-shapes.py > data/curated/load-shapes/commercial-by-state.json
import concurrent.futures, csv, datetime, hashlib, io, json, sys, urllib.request

BASE = 'https://oedi-data-lake.s3.amazonaws.com/nrel-pds-building-stock/end-use-load-profiles-for-us-building-stock/2025/comstock_amy2018_release_3/timeseries_aggregates/by_state/upgrade=0/state={st}/up0-{lo}-{bt}.csv'
STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split()
# The 15 building types ComStock aggregates by state, with the name each file uses.
TYPES = {
    'fullservicerestaurant': 'Full-service restaurant',
    'grocery': 'Grocery store',
    'hospital': 'Hospital',
    'largehotel': 'Large hotel',
    'largeoffice': 'Large office',
    'mediumoffice': 'Medium office',
    'outpatient': 'Outpatient health care',
    'primaryschool': 'Primary school',
    'quickservicerestaurant': 'Quick-service restaurant',
    'retailstandalone': 'Standalone retail',
    'retailstripmall': 'Strip-mall retail',
    'secondaryschool': 'Secondary school',
    'smallhotel': 'Small hotel',
    'smalloffice': 'Small office',
    'warehouse': 'Warehouse',
}
# Naming one or more states on the command line derives only those, for a spot check.
if len(sys.argv) > 1:
    STATES = sys.argv[1:]
COL = 'out.electricity.total.energy_consumption.kwh'
HEAT = 'out.electricity.heating.energy_consumption.kwh'
PV = 'out.electricity.pv.energy_consumption.kwh'

out = {
    'source': {
        'title': 'End-Use Load Profiles for the U.S. Building Stock, ComStock AMY2018 release 3 (2025), timeseries aggregates by state, upgrade 0, all 15 commercial building types',
        'publisher': 'National Laboratory of the Rockies (formerly NREL), via the Open Energy Data Initiative (submission 4520)',
        'license': 'CC BY 4.0',
        'citation': 'Wilson, E., et al. End-Use Load Profiles for the U.S. Building Stock. DOI 10.25984/1876417.',
        'retrieved': None,
        'derived': 'Average electricity by hour of day for weekdays and weekends in each month, normalized so each month of 2018 sums to 1.0, for the state\'s commercial stock and for each building type\'s electric space heating; derived by gridprims, not a ComStock product.',
        'variants': {
            'stock.all': 'The state\'s commercial stock as ComStock publishes it, summed over all 15 building types, electric space heating included at the share the stock has.',
            'stock.noElectricHeat': 'The same stock with out.electricity.heating removed: the pattern of a stock whose space heat is gas, oil or propane. The fans and pumps that distribute heat stay in.',
            'stock.electricHeat': 'That space heating on its own: monthShare is each month\'s share of the stock\'s annual electric space heating, and hours is the pattern within the month, null in a month with none. Spread an annual kWh for a heat pump by monthShare, then by hours.',
            'types': 'The same electricHeat pattern for each building type on its own, with the share of the state\'s commercial floor area that type represents. Use the type that matches the building; the stock-wide pattern is the fallback when none does. A type the state publishes no aggregate for is absent.',
        },
        'notConfirmed': 'There is no shape here for one building. These are stock aggregates: a pattern averaged over every building of that type in the state, which is smoother than any single building\'s. Scaling to one building would need the individual-building files.',
    },
    'files': {},
    'states': {},
}


def shape(sums, days, allow_empty=False):
    months = []
    for m in range(12):
        mean = [[sums[(m, dt, h)] / days[(m, dt)] for h in range(24)] for dt in (0, 1)]
        total = sum(mean[dt][h] * days[(m, dt)] for dt in (0, 1) for h in range(24))
        if total <= 0:
            if not allow_empty:
                raise SystemExit(f'month {m + 1} sums to {total}')
            months.append(None)
            continue
        months.append([[round(x / total, 9) for x in mean[dt]] for dt in (0, 1)])
    return months


def zeros():
    return {(m, dt, h): 0.0 for m in range(12) for dt in (0, 1) for h in range(24)}


def fetch(st, bt):
    """One aggregate file, or None where the state publishes no aggregate for that type (Delaware has no hospital)."""
    url = BASE.format(st=st, lo=st.lower(), bt=bt)
    try:
        return url, urllib.request.urlopen(url, timeout=600).read()
    except urllib.error.HTTPError as e:
        if e.code != 404:
            raise
        return url, None


days = {}
d = datetime.date(2018, 1, 1)
while d.year == 2018:
    k = (d.month - 1, 1 if d.weekday() >= 5 else 0)
    days[k] = days.get(k, 0) + 1
    d += datetime.timedelta(days=1)

pv_seen = False
for st in STATES:
    allsum, nosum, heatsum = zeros(), zeros(), zeros()
    month_heat = [0.0] * 12
    year_all = 0.0
    year_heat = 0.0
    types = {}
    area = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=len(TYPES)) as pool:
        fetched = dict(zip(TYPES, pool.map(lambda bt: fetch(st, bt), TYPES)))
    for bt in TYPES:
        url, raw = fetched[bt]
        if raw is None:
            print(f'{st} {bt}: not published', file=sys.stderr)
            continue
        out['files'][f'{st}/{bt}'] = {'url': url, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
        t_heatsum = zeros()
        t_month_heat = [0.0] * 12
        t_year_all = 0.0
        t_year_heat = 0.0
        for row in csv.DictReader(io.StringIO(raw.decode('utf-8'))):
            end = datetime.datetime.strptime(row['timestamp'], '%Y-%m-%d %H:%M:%S')
            t = end - datetime.timedelta(minutes=15)
            if t.year != 2018:
                continue
            area.setdefault(bt, float(row['floor_area_represented']))
            v = float(row[COL])
            heat = float(row[HEAT])
            if float(row[PV]) != 0.0:
                pv_seen = True
            key = (t.month - 1, 1 if t.weekday() >= 5 else 0, t.hour)
            allsum[key] += v
            nosum[key] += max(v - heat, 0.0)
            heatsum[key] += heat
            t_heatsum[key] += heat
            month_heat[t.month - 1] += heat
            t_month_heat[t.month - 1] += heat
            year_all += v
            year_heat += heat
            t_year_all += v
            t_year_heat += heat
        types[bt] = {
            'name': TYPES[bt],
            'electricHeat': {
                'monthShare': [round(x / t_year_heat, 9) for x in t_month_heat] if t_year_heat > 0 else None,
                'hours': shape(t_heatsum, days, allow_empty=True),
            },
            'electricHeatShare': round(t_year_heat / t_year_all, 6) if t_year_all > 0 else 0.0,
        }
        print(f'{st} {bt}', file=sys.stderr)
    total_area = sum(area.values())
    for bt in types:
        types[bt]['floorAreaShare'] = round(area[bt] / total_area, 6)
    out['states'][st] = {
        'stock': {
            'all': shape(allsum, days),
            'noElectricHeat': shape(nosum, days),
            'electricHeat': {
                'monthShare': [round(x / year_heat, 9) for x in month_heat] if year_heat > 0 else None,
                'hours': shape(heatsum, days, allow_empty=True),
            },
            'electricHeatShare': round(year_heat / year_all, 6),
        },
        'types': types,
    }

out['source']['retrieved'] = datetime.date.today().isoformat()
if pv_seen:
    out['source']['notConfirmed'] += ' Some aggregates carry on-site PV generation; the totals here are the stock\'s electricity consumption as published, not what it bought.'
json.dump(out, sys.stdout, separators=(',', ':'))
sys.stdout.write('\n')
