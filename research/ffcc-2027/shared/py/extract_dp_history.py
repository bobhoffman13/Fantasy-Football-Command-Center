"""Extract every committed snapshot of DynastyProcess values-players.csv / values-picks.csv from git history.
The commit date proves each snapshot is genuinely point-in-time. Output stays outside the repository."""
import subprocess, io, sys
import pandas as pd
import os
DATA = os.environ.get('FFCC_DATA', '/home/claude/data')
repo = f'{DATA}/repos/dpdata'
def run(*a): return subprocess.run(['git','-C',repo,*a],capture_output=True,text=True,check=True).stdout
def hist(path):
    out=[]
    lines=[l.split('|') for l in run('log','--format=%H|%cI','--',path).splitlines()]
    for i,(h,d) in enumerate(lines):
        try: txt=run('show',f'{h}:{path}')
        except subprocess.CalledProcessError: continue
        try: df=pd.read_csv(io.StringIO(txt),dtype=str)
        except Exception as e: print('bad',h,d,e); continue
        df['commit_date']=d[:10]; out.append(df)
    return pd.concat(out,ignore_index=True)
for f,o in [('files/values-players.csv','values_players_history'),('files/values-picks.csv','values_picks_history')]:
    df=hist(f); df.to_parquet(f'{DATA}/dp/{o}.parquet'); print(o,df.shape,df.commit_date.min(),df.commit_date.max(),list(df.columns))
