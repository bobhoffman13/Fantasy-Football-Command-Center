#!/bin/bash
# Downloads public nflverse / ffverse / DynastyProcess files once into $FFCC_DATA (never committed).
# Parallel (8 at a time), resumable: files already present are skipped. About 3 minutes on a cloud container.
: "${FFCC_DATA:=/home/user/ffcc-data}"; export FFCC_DATA
mkdir -p "$FFCC_DATA"/{nflverse,ffo,dp,repos} && cd "$FFCC_DATA" || exit 1
B=https://github.com/nflverse/nflverse-data/releases/download
R=https://raw.githubusercontent.com/dynastyprocess/data/master/files
get(){ [ -s "$2" ] && [ "$(stat -c %s "$2")" -gt 2000 ] && return 0
  for k in 1 2 3 4; do code=$(curl -sS -L -o "$2.part" -w '%{http_code}' --max-time 300 "$1" 2>/dev/null)
    [ "$code" = 200 ] && { mv "$2.part" "$2"; return 0; }; sleep $((k*2)); done
  echo "FAIL $code $1"; rm -f "$2.part"; }
export -f get
{
for y in $(seq 1999 2026); do echo "$B/stats_player/stats_player_week_$y.parquet nflverse/stats_player_week_$y.parquet"; done
for y in $(seq 2012 2026); do echo "$B/snap_counts/snap_counts_$y.parquet nflverse/snap_counts_$y.parquet"; done
for y in $(seq 2009 2026); do echo "$B/injuries/injuries_$y.parquet nflverse/injuries_$y.parquet"; done
for y in $(seq 1999 2026); do echo "$B/rosters/roster_$y.parquet nflverse/roster_$y.parquet"; done
for y in $(seq 2002 2026); do echo "$B/weekly_rosters/roster_weekly_$y.parquet nflverse/roster_weekly_$y.parquet"; done
for y in $(seq 2001 2026); do echo "$B/depth_charts/depth_charts_$y.parquet nflverse/depth_charts_$y.parquet"; done
for y in $(seq 2006 2026); do echo "https://github.com/ffverse/ffopportunity/releases/download/latest-data/ep_weekly_$y.parquet ffo/ep_weekly_$y.parquet"; done
for f in draft_picks/draft_picks combine/combine players/players schedules/games contracts/historical_contracts; do echo "$B/$f.parquet nflverse/$(basename $f).parquet"; done
for f in db_fpecr.parquet db_playerids.csv; do echo "$R/$f dp/$f"; done
} | xargs -P 8 -L 1 bash -c 'get "$0" "$1"'
echo "downloads done"; du -sh nflverse ffo dp
[ -d repos/dpdata/.git ] || git clone -q --filter=blob:none --no-checkout https://github.com/dynastyprocess/data repos/dpdata
# Fetch the dated snapshots in batches; without this, git downloads one blob per request.
cd repos/dpdata || exit 1
T=$(mktemp -d)
git log --raw --no-abbrev --no-renames --format= -- files/values-players.csv files/values-picks.csv files/fp_latest_weekly.csv \
  | awk '$4 !~ /^0+$/ {print $4}' | sort -u > "$T/blobs"
echo "$(wc -l < "$T/blobs") dated snapshots"; split -l 300 "$T/blobs" "$T/batch_"
for b in "$T"/batch_*; do git -c fetch.negotiationAlgorithm=noop fetch -q origin --no-tags --no-write-fetch-head --recurse-submodules=no --filter=blob:none --stdin < "$b" || echo "batch $b failed (git show falls back to single fetches)"; done
rm -r "$T"; echo "history done"; du -sh .git
