"""Chair 5, REAL (nflverse, regular seasons 2021 to 2025): who is on the list of inactive players that j-data/sunday_check.mjs wants to be 95% marked?
If nearly all of them were ruled out on Friday, a pass says nothing about Sunday; if many are healthy reserves whom Sleeper never marks, it always fails.
  FFCC_DATA=... python -W ignore review/5/sunday_test_power.py"""
import glob, os, sys
import pandas as pd
D = os.environ.get('FFCC_DATA', '/home/claude/data') + '/nflverse'
def load(kind):
    f = sorted(glob.glob(f'{D}/**/*{kind}*.parquet', recursive=True)) or sorted(glob.glob(f'{D}/**/*{kind}*.csv*', recursive=True))
    return pd.concat([pd.read_parquet(x) if x.endswith('parquet') else pd.read_csv(x, low_memory=False) for x in f if any(str(y) in x for y in range(2021, 2026)) or not any(str(y) in x for y in range(1999, 2030))], ignore_index=True)
r = load('roster_weekly'); i = load('injuries')
pid = 'gsis_id' if 'gsis_id' in r else 'player_id'
r = r[r.season.between(2021, 2025) & r.position.isin(['QB', 'RB', 'WR', 'TE', 'K']) & r.status.eq('INA')]
if 'game_type' in r: r = r[r.game_type.eq('REG')]
i = i[i.season.between(2021, 2025)].drop_duplicates(['season', 'week', 'gsis_id'], keep='last')[['season', 'week', 'gsis_id', 'report_status']]
d = r.drop_duplicates(['season', 'week', pid]).merge(i, left_on=['season', 'week', pid], right_on=['season', 'week', 'gsis_id'], how='left')
s = d.report_status.fillna('no entry').replace({'': 'no entry', 'None': 'no entry'})
n = len(d); weeks = d.groupby(['season', 'week']).ngroups
print(f'{n} inactive QB, RB, WR, TE, K in {weeks} weeks, {n / weeks:.0f} a week'); print((s.value_counts(normalize=True) * 100).round(1).to_string())
known = s.isin(['Out', 'Doubtful']).mean(); late = s.eq('Questionable').mean()
print(f'marked if Sleeper changes NOTHING on Sunday: {known:.0%}; marked if it marks every injured player in time but no healthy reserve: {known + late:.0%}; the test asks for 95%')
print(f'late ones (Questionable, then inactive): {s.eq("Questionable").sum() / weeks:.1f} a week')
print('by season, share without a game status:', (d.assign(x=s.eq('no entry')).groupby('season').x.mean() * 100).round(0).to_dict())
for k in (7, 15, 60): print(f'{k} late cases, all marked in time: the true share could still be as low as {0.05 ** (1 / k):.0%} (95%)')
a = load('roster_weekly'); a = a[a.season.between(2021, 2025) & a.position.isin(['QB', 'RB', 'WR', 'TE', 'K'])].drop_duplicates(['season', 'week', pid])
q = i[i.report_status.eq('Questionable')].merge(a[['season', 'week', pid, 'status']], left_on=['season', 'week', 'gsis_id'], right_on=['season', 'week', pid], how='inner')
print(f'Questionable on the final report: {len(q)} cases, {q.status.eq("INA").mean():.0%} inactive on game day, {(~q.status.isin(["ACT", "INA"])).mean():.0%} moved to another list')
