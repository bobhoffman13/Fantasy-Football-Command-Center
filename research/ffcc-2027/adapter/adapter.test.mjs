// node --test "adapter/*.test.mjs"
// The leagues are invented (sleeper.mjs) and written the way Sleeper sends them. `truth` is the league they were made
// from: what goes in must come out. SYNTHETIC, except the last test, which compares the numbers in the code with
// results/ranks.json (REAL).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { toLab, check, comingSeason, results, howSure, valueAtRank, pointsAtRank, WIDER } from './adapter.mjs';
import { CLEAR } from './gate.mjs';
import { houseRules } from './scoring.mjs';
import { sleeperApp } from './sleeper.mjs';
import { CASES, answer, params } from './run.mjs';
import { validateLeague } from '../shared/js/fixtures.mjs';
import { deskFor } from '../d-trades/node.mjs';
import { findTrades } from '../d-trades/trades.mjs';
import { changes, availability } from '../i-weekly/weekly.mjs';
import { createPicks } from '../c-picks/picks.mjs';
import { picks } from '../b-valuation/params.mjs';

const lab = (app) => toLab(app, params),
  near = (a, b, d = 0.011) => Math.abs(a - b) <= d;
const refused = (app, q) => {
  const a = check(lab(app)).answers[q];
  return a.ok ? '' : a.why.join(' ');
};
const week9 = (change = () => {}, preset = 'dynastySfTep', o = {}) => {
  const { app } = sleeperApp(preset, { seed: 1, week: 9, ...o });
  change(app);
  return app;
};
const plain = (l) => JSON.stringify({ ...l, universe: l.universe.players, board: l.board.teams, pick: null });

// ---------------------------------------------------------------- what goes in comes out

for (const [name, [preset, options]] of Object.entries(CASES)) {
  test(`round trip: ${name}`, () => {
    const { app, truth } = sleeperApp(preset, { ...options, past: false }),
      before = JSON.stringify([app.league, app.rosters, app.tradedPicks]),
      l = lab(app),
      week = options.week || 1;
    assert.equal(
      JSON.stringify([app.league, app.rosters, app.tradedPicks]),
      before,
      "the app's objects are not changed",
    );
    assert.deepEqual(validateLeague(l), [], "the lab's own check of a league");
    assert.equal(l.season, 2027);
    assert.equal(l.week, week);
    assert.equal(l.league.type, truth.L.league.type);
    assert.equal(l.teams.length, truth.L.teams.length);
    for (const [i, t] of l.teams.entries()) {
      const r = app.rosters[i];
      assert.deepEqual([...t.players].sort(), [...r.players].sort());
      assert.deepEqual(t.taxi, r.taxi || []);
      assert.deepEqual(t.reserve, r.reserve || []);
      assert.equal(t.record.wins, r.settings.wins);
      assert.ok(!t.starters.includes('0'));
    }
    // picks: every owner is right, no used pick, seasons are numbers
    assert.equal(l.teams.flatMap((t) => t.picks).length, truth.picks.size);
    for (const t of l.teams)
      for (const p of t.picks) {
        assert.equal(truth.picks.get(`${p.season}.${p.round}.${p.origRosterId}`), t.rosterId);
        assert.equal(typeof p.season, 'number');
      }
    // schedule: the opponent of my opponent is me
    if (options.drawn === false) assert.equal(l.schedule, null);
    else
      l.schedule.forEach((w, k) =>
        truth.games[week + k].forEach(([a, b]) => {
          assert.equal(w[a - 1], b - 1);
          assert.equal(w[b - 1], a - 1);
        }),
      );
    // points: a list in the right order gives back exactly the points behind it
    for (const p of l.universe.players)
      if (p.from === 'season') assert.ok(near(p.ppg, truth.byId.get(p.id).ppg), `${p.pos}${p.posRank}: ${p.ppg}`);
    for (const p of l.universe.players)
      for (const k of ['ppg', 'recPerGame', 'sdWeek', 'seasonSd', 'pActive'])
        assert.ok(Number.isFinite(p[k]) && p[k] >= 0, `${p.name} ${k}`);
  });

  test(`every engine answers: ${name}`, () => {
    const { app, truth } = sleeperApp(preset, options),
      o = answer(app, { sims: 150, partners: 2 }),
      a = o.gate.answers,
      P = o.lab.league.settings.playoff_teams;
    assert.deepEqual(
      Object.keys(a)
        .filter((q) => !a[q].ok)
        .sort(),
      o.lab.league.type === 'dynasty' ? ['scratch'] : ['future', 'picks', 'scratch'],
    );
    assert.ok(
      near(
        Object.values(o.odds).reduce((s, x) => s + x.title, 0),
        1,
        1e-6,
      ),
    );
    assert.ok(
      near(
        Object.values(o.odds).reduce((s, x) => s + x.playoffs, 0),
        P,
        1e-6,
      ),
    );
    for (const p of o.trades) {
      assert.deepEqual(o.desk.problems(p.trade), []);
      assert.ok(Number.isFinite(p.sides[o.desk.me].utility.lineupPerWeek));
    }
    assert.deepEqual(
      o.week.start.map((p) => p.id).sort(),
      truth.mistakes.benched.sort(),
      'finds both mistakes in the line-up',
    );
    assert.equal(o.week.mustFix.length, 1);
  });
}

// ---------------------------------------------------------------- two positions, prices, ranks

test('RB/WR and WR/RB are the same player, a position nobody starts here is dropped', () => {
  const { app, truth } = sleeperApp('dynastySfTep', { seed: 1, week: 9 }),
    l = lab(app),
    [a, b, c] = truth.two.map((id) => l.universe.byId.get(id).positions);
  assert.deepEqual(a, ['RB', 'WR']);
  assert.deepEqual(b, ['RB', 'WR']);
  assert.deepEqual(c, ['WR']);
  const linebacker = l.universe.byId.get('8001');
  assert.equal(linebacker.ppg, 0);
  assert.equal(linebacker.from, 'cannot start here');
  assert.ok(['K', 'DEF'].includes(linebacker.pos), 'the trade search skips him instead of taking twice as long');
  for (const p of Object.values(app.players)) p.fantasy_positions = [...p.fantasy_positions].reverse();
  assert.equal(plain(lab(app)), plain(l), 'the order in which Sleeper names the positions changes nothing');
});

test('only the order of FantasyCalc counts: another scale gives the same league and the same trades', () => {
  const app = week9(),
    other = {
      ...app,
      consensus: new Map([...app.consensus].map(([id, c]) => [id, { ...c, value: Math.sqrt(c.value) * 90 }])),
    };
  const [x, y] = [app, other].map(lab),
    found = [x, y].map((l) =>
      findTrades(deskFor(l, { ...l.desk, sims: 60 }), { show: 3 }).map((p) => p.key),
    );
  assert.deepEqual(
    y.universe.players.map((p) => p.market),
    x.universe.players.map((p) => p.market),
  );
  assert.ok(found[0].length);
  assert.deepEqual(found[1], found[0]);
  const best = Math.max(...x.universe.players.map((p) => p.market.superflex));
  assert.ok(near(best, valueAtRank(1))); // about 10,136: the lab's scale
});

test("a premium raises tight ends by 1.3 before the order is taken, and FantasyCalc's pick prices land between the players", () => {
  const app = week9(),
    flat = structuredClone({ ...app, consensus: null, crowd: null });
  flat.consensus = app.consensus;
  flat.league.scoring_settings.bonus_rec_te = 0;
  const [a, b] = [lab(app), lab(flat)],
    te = a.universe.players.filter((p) => p.pos === 'TE' && p.market.superflex > 1500);
  assert.ok(te.length > 3);
  for (const p of te) assert.ok(p.market.superflex >= b.universe.byId.get(p.id).market.superflex);
  // Without a premium the pick stands between the two players that stand around it on FantasyCalc.
  const slots = [5, 6].map((s) => ({ overall: s, inRound: s, p: 0.5 })),
    ask = { format: 'superflex', season: 2028, round: 1, slots, n: 12, years: 0, origRosterId: 1 };
  const [raised, price] = [a, b].map((l) => l.board.prices.price(ask)),
    above = [...app.consensus.values()].filter((c) => c.value > 2900).length;
  assert.ok(price < valueAtRank(above) && price > valueAtRank(above + 1), 'between its two neighbours');
  assert.ok(raised <= price, 'tight ends moved past the pick');
});

test('a row the app could not match keeps its place in the ranks', () => {
  const app = week9((a) => (a.crowd = null)),
    rows = app.season.rows,
    at = rows.findIndex((r) => r.pos === 'RB10'),
    before = lab(app),
    next = rows.find((r) => r.pos === 'RB11');
  app.season = {
    ...app.season,
    rows: [...rows.slice(0, at), { ...rows[at], name: 'Nobody Atall' }, ...rows.slice(at)],
  };
  const id = [...app.season.byPlayerId].find(([, r]) => r === next)[0];
  assert.equal(before.universe.byId.get(id).posRank, 11);
  assert.equal(lab(app).universe.byId.get(id).posRank, 12);
});

const sleeperOnly = () => ({ ...week9(() => {}, 'dynastySfTep', { past: false }), season: null, crowd: null });
test('which list tells the points: the order of FantasyCalc for this season, then the season list, then the dynasty list with the age', () => {
  const redraft = week9((a) => (a.crowd = null), 'redraftHalf');
  const other = { name: 'Another list', rows: redraft.ranking.rows.slice(0, 5), byPlayerId: new Map() };
  assert.equal(lab({ ...redraft, season: other }).facts.list.name, redraft.ranking.name, 'the assigned list wins');
  const app = week9(),
    source = (a) => lab(a).facts.list.source;
  assert.equal(source(app), 'crowd');
  assert.equal(source({ ...app, crowd: null }), 'season');
  assert.equal(source({ ...app, season: null }), 'crowd');
  const only = lab(sleeperOnly()),
    gate = check(only);
  assert.equal(only.facts.list.source, 'dynasty');
  assert.ok(gate.answers.trades.ok);
  assert.match(gate.careful.join(' '), /no list for this season/);
  const wr = lab(sleeperOnly()).universe.players.filter((p) => p.pos === 'WR' && p.posRank && p.posRank <= 60),
    gap = (f) => {
      const l = wr.filter(f).map((p) => p.ppg - pointsAtRank(params.base, 'WR', p.posRank));
      return l.reduce((a, b) => a + b, 0) / l.length;
    };
  assert.ok(
    near(
      gap((p) => p.age < 24),
      -1.4,
    ),
  );
  assert.ok(
    near(
      gap((p) => p.age >= 28),
      1.1,
    ),
  );
  assert.ok(
    near(
      gap((p) => p.age >= 24 && p.age < 28),
      0,
    ),
  );
  assert.ok(
    only.universe.players.find((p) => p.pos === 'WR' && p.posRank).seasonSd > params.base.pos.WR.seasonPpgSd,
    'derived points carry more risk',
  );
});

test("points scored so far are mixed in, in this league's own scoring; a free agent keeps his place on the list", () => {
  const { app, truth } = sleeperApp('dynastySfTep', { seed: 1, week: 9 }),
    l = lab(app),
    k = JSON.parse(readFileSync(new URL('../shared/params/weekly_dist.json', import.meta.url))).restOfSeason.k;
  let seen = 0;
  for (const p of l.universe.players.filter((x) => x.posRank)) {
    const t = truth.byId.get(p.id),
      listed = pointsAtRank(params.base, p.pos, p.posRank);
    if (p.games) {
      seen++;
      assert.ok(near(p.ppg, (k[p.pos] * listed + p.games * t.truth.ppg) / (k[p.pos] + p.games), 0.02), p.name);
      assert.ok(p.games === 7 || p.games === 8);
    } // 7: his bye is over
    else assert.ok(near(p.ppg, listed), p.name);
  }
  assert.ok(seen > 200);
  assert.match(check(l).derived.join(' '), /mixed with what they have scored/);
});

// ---------------------------------------------------------------- picks, calendar, this week

test('picks: the open draft decides the seasons, its order gives slots', () => {
  const open = lab(sleeperApp('dynasty1QbTep', { seed: 2, order: true }).app),
    slot = (l, y, r, o) =>
      l.teams.flatMap((t) => t.picks).find((p) => p.season === y && p.round === r && p.origRosterId === o)?.slot;
  assert.equal(open.board.nextDraft, 2027);
  assert.equal(open.desk.draftDone, false);
  assert.equal(slot(open, 2027, 2, 3), 3);
  assert.equal(slot(open, 2028, 1, 3), undefined);
  const { app } = sleeperApp('dynasty1QbTep', { seed: 2, order: true });
  app.draft.type = 'snake';
  assert.equal(slot(lab(app), 2027, 2, 3), 8);
  app.draft.settings.reversal_round = 3;
  assert.equal(slot(lab(app), 2027, 3, 3), 8);
  assert.equal(slot(lab(app), 2027, 4, 3), 3);
  const done = lab(week9());
  assert.equal(done.board.nextDraft, 2028);
  assert.equal(done.desk.draftDone, true);
  assert.equal(done.facts.draft.used, 1);
});

test('the price of an average first is not the price of 1.01', () => {
  const { app } = sleeperApp('dynastySfTep', { seed: 2, order: true }),
    ask = (a) => {
      const l = lab(a);
      return l.board.prices.price({
        format: 'superflex',
        season: 2027,
        round: 1,
        slots: [{ overall: 1, inRound: 1, p: 1 }],
        n: 12,
        years: 0,
        origRosterId: 1,
      });
    };
  assert.equal(ask(app), null);
  app.pickRows.push({ name: '2027 Pick 1.01', value: 5200 });
  assert.ok(ask(app) > 4000);
  app.pickRows = [];
  assert.ok(ask(app) > 4000, 'real trades know single slots');
});

test('the week comes from the records: median games count twice, ties half, Tuesday is not week 10 yet', () => {
  const app = week9((a) => {
    a.nflState.week = a.nflState.display_week = 10;
  });
  assert.equal(lab(app).week, 9);
  const deep = sleeperApp('dynastySfDeep', { seed: 3, week: 9, bench: 14 }).app;
  assert.equal(deep.rosters[0].settings.wins + deep.rosters[0].settings.losses, 16);
  assert.equal(lab(deep).week, 9);
  const tie = week9((a) => {
    Object.assign(a.rosters[0].settings, { wins: 3, losses: 4, ties: 1 });
  });
  assert.equal(lab(tie).teams[0].record.wins, 3.5);
});

test('injured reserve and TAXI in roster_positions are not roster spots; an injured player loses his weeks', () => {
  const app = week9((a) => a.league.roster_positions.push('IR', 'IR', 'TAXI')),
    l = lab(app);
  assert.equal(l.league.roster_positions.length, 25);
  const hurt = l.universe.byId.get(app.rosters[0].reserve[0]);
  assert.equal(hurt.weeksOut, 9);
  assert.equal(hurt.pActive, 0);
});

test('this week: who has played is locked, a bye is no option, taxi and reserve cannot start', () => {
  const { app } = sleeperApp('dynastySfTep', { seed: 1, week: 9 }),
    first = lab(app).weekly,
    club = app.players[first.current[0]].team;
  const w = lab(sleeperApp('dynastySfTep', { seed: 1, week: 9, begun: [club] }).app).weekly,
    c = changes(w),
    start = c.best.starters;
  assert.ok(w.players.filter((p) => p.team === club).every((p) => !availability(p, w.now).ok));
  assert.equal(start[0].player.id, w.current[0]);
  assert.equal(start[0].locked, true);
  for (const p of first.players.filter((x) => x.list)) assert.equal(availability(p, first.now).ok, false);
  const rests = first.players.filter((p) => p.proj === null && p.kickoff === null);
  assert.ok(rests.length);
  assert.ok(rests.every((p) => !changes(first).best.starters.some((s) => s.player?.id === p.id)));
});

// ---------------------------------------------------------------- the gate

const drop = (rows, pos) => rows.filter((r) => !r.pos.startsWith(pos));
const GATE = [
  // what is wrong, how, which question must stay without an answer, what the owner reads
  [
    'no league type',
    (a) => {
      delete a.league.settings.type;
    },
    'trades',
    /Choose it in Setup/,
  ],
  [
    'a keeper league',
    (a) => {
      a.league.settings.type = 1;
    },
    'trades',
    /keeper/,
  ],
  [
    'a rule nobody has measured',
    (a) => {
      a.league.scoring_settings.rec_td_40p = 2;
    },
    'trades',
    /cannot turn into points: rec_td_40p = 2/,
  ],
  [
    'a weekly file for other scoring',
    (a) => {
      a.league.scoring_settings.pass_td = 6;
    },
    'lineup',
    /scoring of this league/,
  ],
  [
    'a slot for defensive players',
    (a) => {
      a.league.roster_positions.push('IDP_FLEX');
    },
    'lineup',
    /IDP_FLEX/,
  ],
  [
    'best ball',
    (a) => {
      a.league.settings.best_ball = 1;
    },
    'lineup',
    /best-ball/,
  ],
  [
    'a player on two rosters',
    (a) => {
      a.rosters[1].players.push(a.rosters[0].players[0]);
    },
    'future',
    /two rosters/,
  ],
  [
    'an unknown player',
    (a) => {
      a.rosters[1].players.push('77777');
    },
    'trades',
    /77777/,
  ],
  [
    'a season list without quarterbacks',
    (a) => {
      a.crowd = null;
      a.season.rows = drop(a.season.rows, 'QB');
    },
    'trades',
    /too few QB \(0\)/,
  ],
  [
    'names that do not match',
    (a) => {
      a.crowd = null;
      a.season.byPlayerId = new Map([...a.season.byPlayerId].slice(120));
    },
    'points',
    /names do not match|too few/,
  ],
  [
    'no list at all',
    (a) => {
      a.season = a.crowd = a.ranking = a.consensus = null;
    },
    'points',
    /no ranking/,
  ],
  [
    'no market',
    (a) => {
      a.consensus = null;
    },
    'trades',
    /FantasyCalc did not answer/,
  ],
  [
    'a finished regular season',
    (a) => {
      for (const r of a.rosters) {
        r.settings.wins = 7;
        r.settings.losses = 7;
      }
    },
    'season',
    /regular season is over/,
  ],
  [
    'play-offs of the NFL',
    (a) => {
      a.nflState.season_type = 'post';
    },
    'trades',
    /regular season is over/,
  ],
  [
    "last year's league",
    (a) => {
      a.nflState.season = '2028';
    },
    'future',
    /season is over/,
  ],
  [
    'a week without a schedule',
    (a) => {
      a.matchups[11] = [];
    },
    'season',
    /week 11/,
  ],
  [
    'a passed trade deadline',
    (a) => {
      a.league.settings.trade_deadline = 8;
    },
    'trades',
    /deadline was week 8/,
  ],
  [
    'a running rookie draft',
    (a) => {
      a.league.status = 'drafting';
    },
    'picks',
    /draft is running/,
  ],
  [
    'no team of mine',
    (a) => {
      a.myRoster = null;
    },
    'trades',
    /no team/,
  ],
  [
    'empty rosters',
    (a) => {
      for (const r of a.rosters) r.players = r.reserve = r.taxi = null;
    },
    'trades',
    /rosters are empty/,
  ],
  [
    'no file for this week',
    (a) => {
      a.weekly = null;
    },
    'lineup',
    /no file/,
  ],
  [
    'a file for another week',
    (a) => {
      a.weekly.week = 8;
    },
    'pickups',
    /week 8.*week 9/,
  ],
  [
    'files for two weeks',
    (a) => {
      a.weekly.mixedWeeks = [8, 9];
    },
    'lineup',
    /different weeks/,
  ],
  [
    'a week without a quarterback file',
    (a) => {
      for (const [id, r] of a.weekly.byPlayerId) if (r.pos === 'QB') a.weekly.byPlayerId.delete(id);
    },
    'lineup',
    /no QB/,
  ],
  ['no kickoff times', () => {}, 'scratch', /when the games start/],
];
for (const [name, change, question, text] of GATE)
  test(`refuses: ${name}`, () => {
    assert.match(refused(week9(change), question), text);
  });

test('refuses only what is touched, and says so', () => {
  const g = check(
    lab(
      week9((a) => {
        a.matchups[11] = [];
      }),
    ),
  );
  assert.equal(g.answers.season.ok, false);
  for (const q of ['lineup', 'points', 'future', 'picks', 'trades']) assert.ok(g.answers[q].ok, q);
  const late = check(
    lab(
      week9((a) => {
        a.nflState.season_type = 'post';
      }),
    ),
  );
  assert.ok(late.answers.future.ok && late.answers.picks.ok);
  assert.ok(
    check(
      lab(
        week9((a) => {
          a.league.scoring_settings.pass_int = -2;
        }),
      ),
    ).answers.trades.ok, // 12 of 19 real dynasty scorings take two points for an interception. This test once demanded a refusal.
  );
  const small = check(
    lab(
      week9((a) => {
        a.league.scoring_settings.fum = -1;
      }),
    ),
  );
  assert.ok(small.answers.trades.ok);
  assert.match(small.derived.join(' '), /fum = -1.*QB -0\.5, RB -0\.1/, 'counted, and said how much');
  assert.equal(
    check(
      lab(
        week9((a) => {
          a.kickoffs = Object.fromEntries(Object.values(a.players).map((p) => [p.team, a.now + 5e8]));
        }),
      ),
    ).answers.scratch.ok,
    true,
  );
  assert.equal(
    houseRules({ ...week9().league.scoring_settings, rec: 1, bonus_rec_te: 1 }).spread,
    0,
    'points per catch and the premium are read by the engines',
  );
  const age = (a) => {
      a.season.uploadedAt -= 60 * 864e5;
    },
    old = check(lab(week9(age, 'dynastySfTep', { past: false })));
  assert.match(old.careful.join(' '), /9 weeks old/);
  assert.doesNotMatch(
    check(lab(week9(age))).careful.join(' '),
    /weeks old/,
    'with the points scored since, an old list is as good as a fresh one',
  );
});

test('a smaller taxi squad or no injured reserve: the cheapest move to the active roster, and the note says whose', () => {
  const tidy = lab(week9());
  assert.ok(tidy.teams.every((t) => !('moved' in t)));
  assert.ok(!check(tidy).careful.some((x) => /spots for/.test(x)));
  const app = week9((a) => {
      a.league.settings.taxi_slots = 1;
    }),
    l = lab(app),
    price = (id) => app.consensus.get(id)?.value ?? 0;
  for (const [i, t] of l.teams.entries()) {
    const was = tidy.teams[i];
    assert.equal(t.taxi.length, Math.min(1, was.taxi.length));
    assert.equal(t.moved ?? 0, Math.max(0, was.taxi.length - 1));
    assert.deepEqual([...t.players].sort(), [...was.players].sort(), 'nobody is lost');
    if (t.moved) assert.ok(was.taxi.every((id) => price(id) <= price(t.taxi[0])), 'the best one keeps his spot');
  }
  assert.ok(check(l).careful.some((x) => /More players on taxi or injured reserve than this league has spots for, the rest counts as active: .*\(\d\)/.test(x)));
});

test('nothing crashes on what may be missing', () => {
  const empty = {
    league: { league_id: '1', name: 'X', season: '2027', settings: {}, roster_positions: null },
    rosters: [],
  };
  assert.equal(check(lab(empty)).answers.trades.ok, false);
  for (const key of [
    'players',
    'users',
    'usersById',
    'tradedPicks',
    'drafts',
    'draft',
    'matchups',
    'consensus',
    'crowd',
    'pickRows',
    'weekly',
    'ranking',
    'rankingLookup',
    'diagnostic',
    'season',
    'nflState',
    'myRoster',
  ]) {
    for (const none of [null, undefined]) {
      const l = lab(
        week9((a) => {
          a[key] = none;
        }),
      );
      check(l);
      assert.ok(l.teams.length === 12, key);
    }
  }
  for (const key of ['settings', 'starters', 'players', 'owner_id'])
    check(
      lab(
        week9((a) => {
          a.rosters[3][key] = null;
        }),
      ),
    );
  check(
    lab(
      week9((a) => {
        delete a.league.scoring_settings;
      }),
    ),
  );
  check(
    lab(
      week9((a) => {
        a.matchups[9][0].players_points = null;
        a.matchups[10] = null;
      }),
    ),
  );
});

test('no network, no files: it runs in the browser', () => {
  const seen = new Set(),
    walk = (url) => {
      // the adapter and everything it imports
      if (seen.has(url.href)) return;
      seen.add(url.href);
      const s = readFileSync(url, 'utf8');
      assert.doesNotMatch(s, /from 'node:|fetch\(|XMLHttp|process\.|localStorage/, url.href);
      for (const [, f] of s.matchAll(/from '(\.[^']+)'/g)) walk(new URL(f, url));
    };
  walk(new URL('adapter.mjs', import.meta.url));
  assert.ok(seen.size >= 5);
});

// ---------------------------------------------------------------- REAL: the numbers in the code are the numbers that were measured

test('the numbers in the code come from results/ranks.json', () => {
  const real = JSON.parse(readFileSync(new URL('results/ranks.json', import.meta.url))),
    T = real.trades,
    close = (a, b, d) => assert.ok(near(a, b, d), `${a} against ${b}`);
  const right = (bin, who) => (T.Superflex[bin][who][0] + T['1QB'][bin][who][0]) / 2;
  for (const [bin, x] of [
    ['0.5 to 1', 0.7],
    ['1 to 2', 1.5],
    ['2 to 4', 3],
    ['over 4', 5],
  ]) {
    close(howSure(x), right(bin, 'ranks right'), 0.01);
    close(howSure(-x, 'dynasty'), right(bin, 'dynasty list with age right'), 0.01);
  }
  assert.equal(CLEAR, 2);
  assert.equal(howSure(0.2), 0.5);
  const P = real.points['before the season'],
    shift = real.points['dynasty list, too high by age, for the adapter'];
  close(shift['under 24'].points, 1.4, 0.06);
  close(shift['over 28'].points, -1.1, 0.06);
  for (const pos of ['QB', 'RB', 'WR', 'TE']) {
    // the risk we hand to the engines is at least the error on seasons the curves had not seen, within 4%
    const base = params.base.pos[pos].seasonPpgSd,
      o = P[pos];
    assert.ok(WIDER.season * base >= 0.96 * o.ranks.rmse[0], pos);
    assert.ok(
      WIDER.dynasty * base >= 0.96 * o.ranks.rmse[0] * o['dynasty list']['with a correction for age, 2023 on'],
      pos,
    );
  }
  let mix = 0,
    fresh = 0,
    august = 0; // mixing: as good as a fresh list, clearly better than the August list alone
  for (const o of Object.values(real.points['during the season']))
    for (const x of Object.values(o)) {
      mix += x['August list and points since'][0];
      fresh += x['fresh list, same players'][0];
      august += x['August list, same players'][0];
    }
  assert.ok(mix <= fresh && mix < 0.93 * august, `${mix} ${fresh} ${august}`);
  const fair = real.points['during the season, fair test']; // weights fitted on earlier seasons only
  assert.ok(fair['mixed minus August alone'][2] < 0 && fair['mixed minus fresh list'][0] <= 0);
  close(
    houseRules({
      pass_yd: 0.04,
      pass_td: 5,
      pass_int: -1,
      rush_yd: 0.1,
      rush_td: 6,
      rec_yd: 0.1,
      rec_td: 6,
      fum_lost: -2,
    }).add('QB', 20), // the best twelve of a season score about 20
    real.rules.pass_td.QB,
    0.05,
  );
  // rules_real.py writes the table into scoring.mjs; on seasons it had not seen it takes away at least four fifths of the error
  const { table, rules, realLeagues } = JSON.parse(readFileSync(new URL('./results/rules.json', import.meta.url), 'utf8')),
    plain = { pass_yd: 0.04, pass_td: 4, pass_int: -1, rush_yd: 0.1, rush_td: 6, rec_yd: 0.1, rec_td: 6, fum_lost: -2 };
  for (const [key, times] of Object.entries(table)) {
    if (key === 'rec' || key === 'bonus_rec_te' || key.endsWith('_2pt')) continue;
    for (const [pos, [x, y]] of Object.entries(times)) close(houseRules({ ...plain, [key]: (plain[key] || 0) + 1 }).add(pos, 14), Math.max(0, x + 14 * y), 1e-9);
  }
  for (const [what, r] of Object.entries(rules)) assert.ok(r.counted.positions <= 0.35 * r.ignored.positions && r.counted.player < 0.6 * r.ignored.player, what);
  assert.ok(realLeagues.counted.positions[0] < 0.1 && realLeagues.ignored.positions[0] > 0.7);
});

test("a league's own scoring rules are counted: before the season, and taken out of the points scored since", () => {
  const with_ = (rules, change = () => {}) =>
      lab(
        week9((a) => {
          Object.assign(a.league.scoring_settings, rules);
          change(a);
        }),
      ),
    normal = lab(week9()),
    pos = (l, p) => l.universe.players.filter((x) => x.pos === p && x.from !== 'none' && x.ppg > 8);
  // The same games in a league where a passing touchdown counts six: Sleeper's points are higher, the estimate must rise by exactly that.
  const six = { pass_td: 6 },
    rules = houseRules({ ...week9().league.scoring_settings, ...six }),
    game = with_(six, (a) => {
      const games = {}; // of quarterbacks, before week 9
      for (const [week, l] of Object.entries(a.matchups))
        for (const m of l)
          for (const [id, x] of Object.entries(m.players_points || {})) if (Number(week) < 9 && x && a.players[id]?.position === 'QB') (games[id] ??= []).push([m.players_points, x]);
      for (const [id, l] of Object.entries(games)) {
        const more = rules.add('QB', l.reduce((sum, [, x]) => sum + x, 0) / l.length);
        for (const [points, x] of l) points[id] = x + more;
      }
    });
  for (const p of pos(normal, 'QB')) {
    const now = game.universe.byId.get(p.id).ppg;
    assert.ok(near(now - p.ppg, rules.add('QB', p.ppg), 0.02), `${p.ppg.toFixed(2)} became ${now.toFixed(2)}`);
    assert.ok(now > p.ppg + 1);
  }
  // Before the season nothing has been scored: the rule is simply added. Nobody else moves.
  const fresh = (rules_) => toLab(comingSeason(week9((a) => { a.league.status = 'complete'; Object.assign(a.league.scoring_settings, rules_); Object.assign(a.nflState, { season_type: 'post', week: 18, display_week: 18 }); })) ?? week9(), params),
    [x, y] = [fresh({}), fresh({ pass_int: -2 })];
  for (const p of pos(x, 'QB')) assert.ok(near(y.universe.byId.get(p.id).ppg - p.ppg, -0.67, 0.03), p.name);
  for (const p of pos(x, 'WR')) assert.ok(near(y.universe.byId.get(p.id).ppg, p.ppg, 0.01));
  assert.match(check(y).derived.join(' '), /own scoring rules \(pass_int = -2\).*QB -0\.7, RB \+0\.0/);
});

// Football review, finding 2 (review/2-football.md): the owner's list used to be everybody's truth.
test("the owner's list is an opinion: the market's order makes everybody's points, the owner moves 15% towards his own", () => {
  const app = week9((a) => {
      const [x, y] = ['WR5', 'WR45'].map((pos) => a.season.rows.find((r) => r.pos === pos));
      [x.rank, y.rank] = [y.rank, x.rank]; // the owner likes one receiver much more and one much less
    }),
    without = lab({ ...app, season: null }),
    x = lab(app),
    truth = toLab(app, { ...params, ownListIs: 'truth' });
  for (const p of without.universe.players) assert.equal(x.universe.byId.get(p.id).ppg, p.ppg);
  assert.equal(without.desk.views, undefined);
  assert.equal(truth.facts.list.source, 'season');
  assert.equal(truth.desk.views, undefined);
  const [id, gap] = Object.entries(x.desk.views.points)
    .map(([i, v]) => [i, v - x.universe.byId.get(i).ppg])
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  assert.ok(Math.abs(gap) > 0.5, 'the two lists differ');
  const D = deskFor(x, { ...x.desk, sims: 60 }),
    moved = (D.view(id).ppg - x.universe.byId.get(id).ppg) / gap;
  assert.ok(moved > 0.05 && moved < 0.3, `moved by ${moved.toFixed(2)} of the difference`);
  assert.match(check(x).derived.join(' '), /counts as an opinion/);
  // Without the market's order of this season the list counts fully, and the page has to say so.
  const says = (l) => check(l).careful.some((t) => /counts fully/.test(t));
  assert.equal(says(x), false);
  assert.equal(says(truth), false, 'the owner chose it');
  assert.equal(says(lab({ ...app, crowd: null })), true);
});

// ---------------------------------------------------------------- after the season

const finished = (change = () => {}, preset) =>
  week9((a) => {
    a.league.status = 'complete';
    a.nflState = { ...a.nflState, season_type: 'post', week: 18, display_week: 18 };
    change(a);
  }, preset);

test('a finished dynasty league goes on as next season: no games, no injuries, a year older, trades are answered', () => {
  const app = finished(),
    before = JSON.stringify([app.league, app.rosters, app.nflState, app.players]),
    old = lab(app),
    l = lab(comingSeason(app)),
    gate = check(l);
  assert.equal(JSON.stringify([app.league, app.rosters, app.nflState, app.players]), before, 'the app keeps its objects');
  assert.match(check(old).answers.trades.why.join(' '), /season is over/);
  assert.deepEqual([l.season, l.week, l.facts.after], [old.season + 1, 1, old.season]);
  for (const q of ['points', 'season', 'future', 'picks', 'trades']) assert.ok(gate.answers[q].ok, `${q}: ${gate.answers[q].why}`);
  for (const q of ['lineup', 'pickups', 'scratch']) assert.ok(!gate.answers[q].ok, q);
  assert.match(gate.derived[0], /season of 2027 is over/);
  assert.ok(old.facts.hurt > 0 && l.facts.hurt === 0);
  for (const [i, t] of l.teams.entries()) {
    assert.deepEqual(t.players, old.teams[i].players);
    assert.equal(t.record.wins + t.record.losses + t.pointsFor, 0);
    assert.deepEqual([...new Set(t.picks.map((p) => p.season))].filter((y) => y < 2028 || y > 2030), []);
  }
  const aged = l.universe.players.filter((p) => app.players[p.id]?.birth_date && old.universe.byId.has(p.id));
  assert.ok(aged.length > 200 && aged.every((p) => p.age === old.universe.byId.get(p.id).age + 1));
});

test('the order of the next draft follows the results of the old season, not the roster', () => {
  const l = lab(comingSeason(finished())),
    board = createPicks({ params: picks, ...l.board }),
    order = [...l.board.teams].sort((a, b) => a.strength - b.strength).map((t) => t.rosterId),
    slot = (id) => board.evaluate({ season: 2028, round: 1, origRosterId: id }).slots.reduce((a, s) => a + s.p * s.overall, 0);
  const wins = new Map(finished().rosters.map((r) => [r.roster_id, r.settings.wins]));
  assert.ok(wins.get(order[0]) < wins.get(order.at(-1)));
  assert.ok(slot(order[0]) + 5 < slot(order.at(-1)), `${slot(order[0])} and ${slot(order.at(-1))}`);
});

test('a renewed league before its draft: the old results set the order there too, and only until the draft', () => {
  const spring = sleeperApp('dynastySfTep', { seed: 2 }).app,
    old = finished().rosters,
    guess = lab(spring).board,
    l = lab({ ...spring, lastSeason: results(old) }).board,
    later = lab({ ...week9(), lastSeason: results(old) }).board;
  assert.equal(guess.weeksPlayed, 0);
  assert.equal(l.weeksPlayed, 14);
  assert.deepEqual(l.teams.map((t) => Math.floor(t.strength)), old.map((r) => r.settings.wins));
  assert.equal(later.weeksPlayed, 8);
  assert.equal(results(spring.rosters), null, 'nobody has played');
});

test('after the season the points come from the dynasty order of the market, the own dynasty list is an opinion', () => {
  const app = finished(),
    l = lab(comingSeason(app)),
    alone = lab(comingSeason({ ...app, ranking: null })),
    offline = lab(comingSeason({ ...app, consensus: null }));
  assert.deepEqual([l.facts.list.source, l.facts.list.name, l.facts.own?.name], ['dynasty', 'FantasyCalc, dynasty', 'My dynasty list']);
  assert.ok(Object.keys(l.desk.views.points).length > 200);
  assert.deepEqual([alone.facts.list.source, alone.facts.own, alone.desk.views], ['dynasty', null, undefined]);
  for (const p of alone.universe.players) assert.equal(p.ppg, l.universe.byId.get(p.id).ppg);
  assert.deepEqual([offline.facts.list.name, check(offline).answers.trades.ok], ['My dynasty list', false]);
  const D = deskFor(l, { ...l.desk, sims: 60 }),
    found = findTrades(D, { partners: [2, 3], show: 3 });
  assert.ok(found.length > 0);
  for (const x of found) assert.deepEqual(D.problems(x.trade), []);
});

test('no next season while this one runs, for redraft, or for a league that was left years ago', () => {
  assert.equal(comingSeason(week9()), null);
  assert.equal(comingSeason(finished(() => {}, 'redraftHalf')), null);
  assert.equal(comingSeason(finished((a) => (a.nflState.season = '2029'))), null);
  assert.ok(comingSeason(finished((a) => (a.nflState.season = '2028'))), 'the NFL year has changed, the league is not renewed yet');
});

test('a dynasty list that is not used is named', () => {
  assert.match(check(lab(week9())).careful.join(' '), /"My dynasty list" is a dynasty list and counts nowhere here/);
  assert.doesNotMatch(check(lab(week9(() => {}, 'redraftHalf'))).careful.join(' '), /counts nowhere/);
});
