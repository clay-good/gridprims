# Typical residential hourly shapes by state (add-household-bill-check 1.1, design D3): for each state, the
# single-family detached aggregate of the NLR End-Use Load Profiles (ResStock AMY2018 release 1 of 2025, upgrade 0,
# timeseries_aggregates/by_state), CC BY 4.0, turned into average hour-of-day profiles of electricity for weekdays
# and for weekends in each month, normalized so each month of 2018 sums to 1.0. Two shapes come out of the same
# file: "all", the state's single-family stock as published, and "noElectricHeat", the same stock with the
# electricity that delivers space heat taken out (out.electricity.heating, heating_hp_bkup and heating_hp_bkup_fa),
# which is the pattern of a home that heats with gas, oil or propane. The furnace fan (heating_fans_pumps) stays
# in, because a fossil-heated home runs one too. Each state also reports what share of the stock's electricity
# the removed space heating was, and "electricHeat" gives that space heating on its own, by month share and by
# hour within each month, so an annual kWh entered for a heat pump can be spread over the year. The release publishes no county aggregates since 2022, so the shape is the
# state's, and says so. Interval-ending timestamps are read as the hour the interval falls in. Dev-time only,
# Python 3 standard library; downloads about 31 MB a state, keeping only the derived shapes and each file's
# SHA-256:
#   python3 -I verify/tools/state-load-shapes.py > data/curated/load-shapes/residential-sfd-by-state.json
import csv, datetime, hashlib, io, json, sys, urllib.request

BASE = 'https://oedi-data-lake.s3.amazonaws.com/nrel-pds-building-stock/end-use-load-profiles-for-us-building-stock/2025/resstock_amy2018_release_1/timeseries_aggregates/by_state/upgrade=0/state={st}/up00-{lo}-single-family_detached.csv'
STATES = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY'.split()
COL = 'out.electricity.total.energy_consumption..kwh'
HEAT = [
    'out.electricity.heating.energy_consumption..kwh',
    'out.electricity.heating_hp_bkup.energy_consumption..kwh',
    'out.electricity.heating_hp_bkup_fa.energy_consumption..kwh',
]

out = {
    'source': {
        'title': 'End-Use Load Profiles for the U.S. Building Stock, ResStock AMY2018 release 1 (2025), timeseries aggregates by state, upgrade 0, single-family detached',
        'publisher': 'National Laboratory of the Rockies (formerly NREL), via the Open Energy Data Initiative (submission 4520)',
        'license': 'CC BY 4.0',
        'citation': 'Wilson, E., et al. End-Use Load Profiles for the U.S. Building Stock. DOI 10.25984/1876417.',
        'retrieved': '2026-12-03',
        'derived': 'Average electricity by hour of day for weekdays and weekends in each month, normalized so each month of 2018 sums to 1.0, for the state\'s single-family stock as published ("all") and for the same stock with the electricity that delivers space heat removed ("noElectricHeat"); derived by gridprims, not a ResStock product.',
        'variants': {
            'all': 'The state\'s single-family detached stock as ResStock publishes it, electric space heating included at the share the stock has.',
            'noElectricHeat': 'The same stock with out.electricity.heating, heating_hp_bkup and heating_hp_bkup_fa removed: the pattern of a home whose space heat is gas, oil or propane. The furnace fan stays in.',
            'electricHeat': 'Those three space-heating columns on their own: monthShare is each month\'s share of the stock\'s annual electric space heating, and hours is the pattern within the month, null in a month with none. Spread an annual kWh for a heat pump by monthShare, then by hours.',
        },
        'notConfirmed': 'There is no shape here for a home that heats with electricity on its own. Scaling the stock\'s heating up to one home would need how many homes in the state heat electrically and how efficiently, which these aggregates do not give; it needs the individual-building files.',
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


days = {}
d = datetime.date(2018, 1, 1)
while d.year == 2018:
    k = (d.month - 1, 1 if d.weekday() >= 5 else 0)
    days[k] = days.get(k, 0) + 1
    d += datetime.timedelta(days=1)

for st in STATES:
    url = BASE.format(st=st, lo=st.lower())
    raw = urllib.request.urlopen(url, timeout=300).read()
    out['files'][st] = {'url': url, 'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
    allsum = {(m, dt, h): 0.0 for m in range(12) for dt in (0, 1) for h in range(24)}
    nosum = dict(allsum)
    heatsum = dict(allsum)
    month_heat = [0.0] * 12
    year_all = 0.0
    year_heat = 0.0
    for row in csv.DictReader(io.StringIO(raw.decode('utf-8'))):
        end = datetime.datetime.strptime(row['timestamp'], '%Y-%m-%d %H:%M:%S')
        t = end - datetime.timedelta(minutes=15)
        if t.year != 2018:
            continue
        v = float(row[COL])
        heat = sum(float(row[c]) for c in HEAT)
        key = (t.month - 1, 1 if t.weekday() >= 5 else 0, t.hour)
        allsum[key] += v
        nosum[key] += max(v - heat, 0.0)
        heatsum[key] += heat
        month_heat[t.month - 1] += heat
        year_all += v
        year_heat += heat
    out['states'][st] = {
        'all': shape(allsum, days),
        'noElectricHeat': shape(nosum, days),
        'electricHeat': {
            'monthShare': [round(x / year_heat, 9) for x in month_heat] if year_heat > 0 else None,
            'hours': shape(heatsum, days, allow_empty=True),
        },
        'electricHeatShare': round(year_heat / year_all, 6),
    }
    print(st, file=sys.stderr)
json.dump(out, sys.stdout, separators=(',', ':'))
sys.stdout.write('\n')
