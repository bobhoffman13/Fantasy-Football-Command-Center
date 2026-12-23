"""Rookie classes for rookie.mjs: consensus order, consensus value on draft day, one and two years later (from workstream C's cache). Stays OUTSIDE the repository.
  python -W ignore research/ffcc-2027/g-draft/py/rookies_export.py      # needs c-picks/01_build_panel.py and 04_part4_slots.py"""
import json, os, sys
from pathlib import Path
import pandas as pd
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'c-picks'))
import lib as L  # noqa: E402
s = pd.read_parquet(L.CACHE / 'slots.parquet'); s = s[s.v0.notna()]
out = [dict(fmt=f, cls=int(c), players=[dict(id=f'{i}', name=str(r.key), pos=r.pos, rank=int(r.slot), value=float(r.v0), nflPick=None if pd.isna(r.pick) else int(r.pick), v1=None if pd.isna(r.v1) else float(r.v1), v2=None if pd.isna(r.v2) else float(r.v2)) for i, r in enumerate(g.sort_values('slot').itertuples())]) for (f, c), g in s.groupby(['fmt', 'cls'])]
p = Path(os.environ.get('FFCC_DRAFT_TMP', '/tmp/g-draft')) / 'data' / 'rookies.json'; p.write_text(json.dumps(out)); print(p, [(o['fmt'], o['cls'], len(o['players'])) for o in out])
