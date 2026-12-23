#!/bin/bash
# Downloads public nflverse / ffverse release files once into /home/claude/data (never committed).
: "${FFCC_DATA:=/home/claude/data}"; mkdir -p "$FFCC_DATA"/{nflverse,ffo,dp,repos} && cd "$FFCC_DATA"
B=https://github.com/nflverse/nflverse-data/releases/download
get(){ [ -s "$2" ] && [ $(stat -c %s "$2") -gt 2000 ] && return 0; for k in 1 2 3; do code=$(curl -sS -L -o "$2" -w '%{http_code}' --max-time 300 "$1" 2>/dev/null); [ "$code" = 200 ] && return 0; sleep 2; done; echo "FAIL $code $1"; rm -f "$2"; }
for y in $(seq 1999 2026); do get $B/stats_player/stats_player_week_$y.parquet nflverse/stats_player_week_$y.parquet; done
for y in $(seq 2012 2026); do get $B/snap_counts/snap_counts_$y.parquet nflverse/snap_counts_$y.parquet; done
for y in $(seq 2009 2026); do get $B/injuries/injuries_$y.parquet nflverse/injuries_$y.parquet; done
for y in $(seq 1999 2026); do get $B/rosters/roster_$y.parquet nflverse/roster_$y.parquet; done
for y in $(seq 2002 2026); do get $B/weekly_rosters/roster_weekly_$y.parquet nflverse/roster_weekly_$y.parquet; done
for y in $(seq 2006 2026); do get https://github.com/ffverse/ffopportunity/releases/download/latest-data/ep_weekly_$y.parquet ffo/ep_weekly_$y.parquet; done
for y in $(seq 2001 2026); do get $B/depth_charts/depth_charts_$y.parquet nflverse/depth_charts_$y.parquet; done
echo done; du -sh nflverse ffo dp
R=https://raw.githubusercontent.com/dynastyprocess/data/master/files
for f in db_fpecr.parquet db_playerids.csv; do get $R/$f dp/$f; done
get $B/draft_picks/draft_picks.parquet nflverse/draft_picks.parquet
get $B/combine/combine.parquet nflverse/combine.parquet
get $B/players/players.parquet nflverse/players.parquet
get $B/schedules/games.parquet nflverse/games.parquet
get $B/contracts/historical_contracts.parquet nflverse/historical_contracts.parquet
[ -d repos/dpdata/.git ] || git clone --filter=blob:none --no-checkout https://github.com/dynastyprocess/data repos/dpdata
