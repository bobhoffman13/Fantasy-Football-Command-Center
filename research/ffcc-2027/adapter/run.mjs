// End to end on invented leagues in Sleeper's own shape: app objects -> toLab -> check -> valuation, picks, trades,
// this week, opponents, portfolio. SYNTHETIC: it shows that the parts fit together, not that the answers are right.
//   node adapter/run.mjs      writes results/endtoend.json, one core, about a minute
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { toLab, check, howSure } from './adapter.mjs';
import { sleeperApp } from './sleeper.mjs';
import { PRESETS } from '../shared/js/league.mjs';
import { createEngine } from '../b-valuation/engine.mjs';
import { aging, picks } from '../b-valuation/params.mjs';
import { createPicks } from '../c-picks/picks.mjs';
import { deskFor } from '../d-trades/node.mjs';
import { findTrades, refine, describe, ruleProblems, twoTeam } from '../d-trades/trades.mjs';
import { changes, pickups } from '../i-weekly/weekly.mjs';
import { scoutLeague } from '../h-opponents/opponents.mjs';
import { exposure } from '../h-opponents/portfolio.mjs';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url)));
export const params = {
  base: read('../shared/params/base.json'),
  pickPrices: read('../r-real-leagues/markets/results/pick_prices.json'),
};
export const CASES = {
  'dynasty Superflex, tight-end premium, week 9': ['dynastySfTep', { seed: 1, week: 9 }],
  'dynasty Superflex, tight-end premium, preseason, rookie draft open': ['dynastySfTep', { seed: 2, order: true }],
  'dynasty Superflex, median games, week 9': ['dynastySfDeep', { seed: 3, week: 9, bench: 14 }],
  'dynasty 1QB, 10 teams, week 9': ['dynasty1QbTep', { seed: 4, week: 9 }],
  'dynasty Superflex, 14 teams, week 5': ['dynastySfTep', { seed: 5, week: 5, teams: 14, bench: 10 }],
  'dynasty 1QB, 8 teams, preseason, draft over, no schedule': [
    'dynasty1QbTep',
    { seed: 6, teams: 8, draft: 'done', drawn: false },
  ],
  'redraft, 12 teams, week 9': ['redraftHalf', { seed: 7, week: 9 }],
  'redraft Superflex, 10 teams, preseason after the draft': ['redraftSf', { seed: 8, draft: 'done' }],
  'redraft, median games, 8 teams, week 3': [
    { ...PRESETS.redraftHalf, settings: { ...PRESETS.redraftHalf.settings, league_average_match: 1 } },
    { seed: 9, week: 3, teams: 8 },
  ],
};
const round = (x, d = 3) => Math.round(x * 10 ** d) / 10 ** d,
  sum = (l) => l.reduce((a, b) => a + b, 0);

/** Everything the app would show for one league. deep = also search trades with every partner. */
export function answer(app, { sims = 400, partners = 4 } = {}) {
  const t0 = performance.now(),
    lab = toLab(app, params),
    gate = check(lab),
    t1 = performance.now(),
    a = gate.answers,
    out = { gate, lab, ms: { adapter: Math.round(t1 - t0) } };
  const board = createPicks({ params: picks, ...lab.board }),
    dynasty = lab.league.type === 'dynasty',
    me = lab.teams.find((t) => t.rosterId === lab.desk.me);
  if (a.points.ok) out.engine = createEngine({ ...lab, aging, pickValue: dynasty ? board.pickValue : null, sims });
  if (a.season.ok) out.odds = out.engine.baseline();
  if (a.picks.ok) out.pick = board.evaluate(me.picks[0]);
  if (a.trades.ok) {
    const t = performance.now(),
      D = deskFor(lab, { ...lab.desk, sims, ...(dynasty ? { pickValue: board.pickValue } : {}) });
    out.desk = D;
    out.trades = refine(
      D,
      findTrades(D, {
        show: 3,
        partners: lab.teams
          .map((x) => x.rosterId)
          .filter((x) => x !== D.me)
          .slice(0, partners),
      }),
    );
    out.ms.trades = Math.round(performance.now() - t);
  }
  if (a.lineup.ok) out.week = changes(lab.weekly);
  if (a.pickups.ok) out.pickups = pickups({ ...lab.weekly, seasonValue: (p) => p.season });
  return out;
}

// What the engines do with Sleeper's own objects, without the adapter. true = the fault is still there.
export function engineFaults() {
  const { app } = sleeperApp('dynastySfDeep', { seed: 3, week: 9, bench: 14 }),
    lab = toLab(app, params),
    out = {};
  const desk = (L, o = {}) => deskFor(L, { ...lab.desk, sims: 60, ...o }),
    tries = (f) => {
      try {
        return f();
      } catch (e) {
        return e;
      }
    };
  const { type, ...bare } = lab.league,
    me = lab.desk.me,
    other = lab.teams[1].rosterId;
  out['settings.type = 2 is read as a redraft league'] = !desk({ ...lab, league: bare }).dynasty;
  const old = { season: 2027, round: 1, origRosterId: me, ownerRosterId: me },
    withOld = (season) => ({
      ...lab,
      season,
      teams: lab.teams.map((t) => (t.rosterId === me ? { ...t, picks: [...t.picks, old] } : t)),
    });
  const says = (season) =>
    ruleProblems(twoTeam(me, other, [old], [lab.teams[1].players[0]]), withOld(season), {
      week: 9,
      inSeason: true,
      draftDone: true,
    }).some((p) => p.code === 'pick-used');
  out['season as text lets a used pick through'] = says(2027) && !says('2027');
  const nulls = {
    ...lab,
    teams: lab.teams.map((t) => ({
      ...t,
      taxi: t.taxi.length ? t.taxi : null,
      reserve: t.reserve.length ? t.reserve : null,
    })),
  };
  out['taxi: null or reserve: null stops the trade desk'] =
    tries(() => {
      const D = desk(nulls);
      return D.problems(twoTeam(me, other, [lab.teams[0].players[3]], [lab.teams[1].players[3]]));
    }) instanceof Error;
  const flip = lab.schedule.map((w) => w.map((_, i) => i ^ 1)),
    odds = (schedule) => JSON.stringify(desk({ ...lab, schedule }).engine.baseline());
  out['the trade desk ignores the real schedule'] = odds(lab.schedule) === odds(flip);
  const D = desk(lab),
    share = ({ record: r }) => r.wins / (r.wins + r.losses); // 10 wins and 6 losses in 8 weeks are 0.625, not 1
  out['with median games the trade desk counts wins double'] = lab.teams.some(
    (t) => Math.abs(D.pace(t.rosterId) - share(t)) > 0.01,
  );
  // Before this year's rookie draft next year's first round is a year further away, so it must cost less than this year's.
  const spring = toLab(sleeperApp('dynastySfTep', { seed: 2 }).app, params),
    S = deskFor(spring, { ...spring.desk, sims: 60 }),
    first = (season) => S.worth({ season, round: 1, origRosterId: 5 }).engine.market.value;
  out["before the rookie draft the trade desk puts next year's pick level with this year's"] =
    first(2028) > 0.95 * first(2027);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const results = {
      _meta: {
        label: 'SYNTHETIC',
        what: 'invented leagues in the shape of Sleeper, through the adapter and every engine; names are invented',
      },
    },
    teams = [];
  for (const [name, [preset, options]] of Object.entries(CASES)) {
    const { app } = sleeperApp(preset, options),
      o = answer(app),
      me = o.lab.teams[0],
      refused = Object.entries(o.gate.answers).filter(([, a]) => !a.ok);
    const cards = scoutLeague({
      league: app.league,
      rosters: app.rosters,
      transactions: [],
      tradedPicks: app.tradedPicks,
      now: app.now,
      myRosterId: o.lab.desk.me,
      player: (id) => {
        const p = o.lab.universe.byId.get(id);
        return p && { pos: p.pos, age: p.age, value: Object.values(p.market)[0] };
      },
    });
    teams.push({ league: name, players: me.players, starters: me.starters.filter(Boolean) });
    results[name] = {
      answered: Object.entries(o.gate.answers)
        .filter(([, a]) => a.ok)
        .map(([q]) => q),
      refused: Object.fromEntries(refused.map(([q, a]) => [q, a.why])),
      careful: o.gate.careful,
      week: o.lab.week,
      picks: o.lab.teams.flatMap((t) => t.picks).length,
      players: o.lab.universe.players.length,
      freeAgents: o.lab.freeAgents.length,
      odds: o.odds && {
        titleSum: round(sum(Object.values(o.odds).map((x) => x.title))),
        playoffSum: round(sum(Object.values(o.odds).map((x) => x.playoffs))),
        mine: round(o.odds[me.rosterId].title),
      },
      pick: o.pick?.text,
      trades: o.trades?.map((p) => ({
        text: describe(o.desk, p).slice(0, 4),
        right: howSure(p.sides[o.desk.me].utility.lineupPerWeek),
      })),
      week_: o.week && {
        start: o.week.start.map((p) => p.name),
        sit: o.week.sit.map((p) => `${p.player.name}: ${p.why}`),
        gain: round(o.week.gain, 1),
        open: o.week.mustFix.length,
      },
      pickups: o.pickups?.map((p) => `${p.add.name} for ${p.drop?.name}, +${round(p.gain, 1)}`),
      cards: (cards.managers || cards.cards || cards.teams || []).length,
      ms: o.ms,
    };
    console.log(name, '|', results[name].answered.join(' '), '|', JSON.stringify(o.ms));
  }
  results.portfolio = { leagues: teams.length, inMoreThanOne: exposure(teams).filter((x) => x.n > 1).length };
  results.engineFaults = engineFaults();
  mkdirSync(new URL('results/', import.meta.url), { recursive: true });
  writeFileSync(new URL('results/endtoend.json', import.meta.url), JSON.stringify(results, null, 1));
  console.log(results.engineFaults);
}
