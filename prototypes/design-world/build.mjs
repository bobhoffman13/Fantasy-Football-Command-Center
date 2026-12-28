// Builds world.v2.json, world.v2.calcs.json and CALCS.md from source.mjs and the repository engines. Deterministic: no clock, no randomness beyond the seeds in source.mjs.
//   node prototypes/design-world/build.mjs
// Every number and every sentence with a number in the world is either a source value (S) or the result of a calc.
import { writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { SOURCE, leaguesDynasty } from './source.mjs';
import { createStore, S, V, finalize } from './calc.mjs';
import { FORMULAS, formulasFor, wordsFor, VERSIONS } from './formulas.mjs';

const here = (f) => new URL(f, import.meta.url);
const CLOCKS = ['sunday-urgent', 'offseason-quiet'], DYN = ['L1', 'L2', 'L3'], RED = ['L4', 'L5'], ALL = [...DYN, ...RED];
const L = (k) => SOURCE.leagues[k], meIdx = (k) => L(k).teams.findIndex((t) => t.me || t.id === L(k).myTeam), meId = (k) => (L(k).myTeam ?? L(k).teams[meIdx(k)].id);

// version 'v2' rebuilds the frozen v2 world byte for byte (provenance); 'v2.1' applies the corrections listed in CHANGES-v2.1.md. Every v2.1 branch is marked V21.
export async function buildWorld({ version = 'v2' } = {}) {
  const vi = VERSIONS.indexOf(version), V21 = vi >= 1, V22 = vi >= 2, V23 = vi >= 3; // each version keeps every earlier correction and adds its own
  const { calc, calcs } = createStore();
  // V22: templates name the price scale with its fixed label (list price / trade-engine price)
  const T22 = [["today's market price", "today's trade-engine price"], ['Market price {0,}, expected worth', 'Trade-engine price {0,}, expected worth'], ['Market {0,}, expected worth', 'Trade-engine price {0,}, expected worth'],
    ['Market price and projected worth differ by', 'The trade-engine price and the expected worth in a year differ by'], [': net {3,} on the projected measure.', ': net {3,} on the projected measure (list prices, method B).']];
  const fmt = async (tpl, ...args) => (await calc('text.fmt', { tpl: V22 ? T22.reduce((x, [a, b]) => x.split(a).join(b), tpl) : tpl, args })).v;
  const pl = (id) => ({ id, pos: S(`players.${id}.pos`), pts: S(`players.${id}.proj`) });
  const ev = (l) => ({ ...l });
  const worldPlayers = new Set();
  const use = (ids) => { for (const id of ids) worldPlayers.add(id); return ids; };
  const A = S('assumptions');

  // ---------------------------------------------------------------- leagues (base facts and standings)
  const leagues = {}, standing = {};
  for (const k of ALL) {
    const lg = L(k), dyn = lg.type === 'dynasty', i0 = (clock) => (clock === 'sunday-urgent' ? 0 : 1), teams = [];
    for (let j = 0; j < lg.teams.length; j++) {
      const t = lg.teams[j], base = `leagues.${k}.teams.${j}`;
      const rec = {};
      for (const clock of CLOCKS) {
        if (!dyn && clock !== 'sunday-urgent') continue;
        const w = dyn ? S(`${base}.w.${i0(clock)}`) : S(`${base}.w`), pf = dyn ? S(`${base}.pf.${i0(clock)}`) : S(`${base}.pf`), played = S(`${dyn ? `leagues.${k}.games.${i0(clock)}` : `leagues.${k}.games.0`}`);
        rec[clock] = { w, l: (await calc('math.sub', { a: played, b: w })).v, pf };
      }
      teams.push({ id: S(`${base}.id`), name: S(`${base}.name`), ...(dyn ? { owner: S(`${base}.owner`), archetype: S(`${base}.archetype`), roster: S(`${base}.roster`), maxPf: S(`${base}.maxPf`) } : {}), me: t.me || t.id === lg.myTeam, record: rec });
    }
    for (const clock of CLOCKS) {
      if (!dyn && clock !== 'sunday-urgent') continue;
      const rows = lg.teams.map((t, j) => ({ id: S(`leagues.${k}.teams.${j}.id`), w: S(`leagues.${k}.teams.${j}.w${dyn ? `.${i0(clock)}` : ''}`), pf: S(`leagues.${k}.teams.${j}.pf${dyn ? `.${i0(clock)}` : ''}`) }));
      const r = await calc('standings.rank', { teams: rows }); standing[`${k}|${clock}`] = r;
      teams.forEach((t) => { t.rank ??= {}; t.rank[clock] = r.at(`rank.${t.id.v}`); });
    }
    const head = dyn
      ? { type: S(`leagues.${k}.type`), format: S(`leagues.${k}.format`), n: S(`leagues.${k}.n`), season: S(`leagues.${k}.season`), starters: S(`leagues.${k}.starters`), bench: S(`leagues.${k}.bench`), games: S(`leagues.${k}.games`), playoffTeams: S(`leagues.${k}.playoffTeams`), scoring: { sf: S(`leagues.${k}.sf`), tep: S(`leagues.${k}.tep`), ppr: S(`leagues.${k}.ppr`) }, draftRule: S(`leagues.${k}.draft.rule`) }
      : { type: S(`leagues.${k}.type`), format: S(`leagues.${k}.format`), n: S(`leagues.${k}.n`), starters: S(`leagues.${k}.starters`), games: S(`leagues.${k}.games`), playoffTeams: S(`leagues.${k}.playoffTeams`), scoring: { ppr: S(`leagues.${k}.ppr`) }, myTeam: S(`leagues.${k}.myTeam`), roster: S(`leagues.${k}.roster`), setLineup: S(`leagues.${k}.setLineup`), freeAgents: S(`leagues.${k}.freeAgents`), opponent: S(`leagues.${k}.opponent`) };
    leagues[k] = { id: S(`leagues.${k}.id`), name: S(`leagues.${k}.name`), color: S(`leagues.${k}.color`), ...head, teams };
    if (dyn) lg.teams.forEach((t) => use(t.roster)); else use(lg.roster);
    if (!dyn) use(lg.freeAgents);
  }

  // ---------------------------------------------------------------- the engine's season odds (dynasty: trade engine, five seeds; redraft: sim.season)
  const odds = {};
  for (const k of DYN) odds[k] = await calc('eng.odds', { league: k, clock: 'sunday-urgent' });
  for (const k of RED) {
    const lg = L(k), rows = lg.teams.map((t, j) => ({ w: S(`leagues.${k}.teams.${j}.w`), pf: S(`leagues.${k}.teams.${j}.pf`) }));
    odds[k] = await calc('sim.season', { teams: rows, games: S(`leagues.${k}.games.1`), played: S(`leagues.${k}.games.0`), playoffTeams: S(`leagues.${k}.playoffTeams`), me: meIdx(k) < 0 ? 0 : meIdx(k), seeds: S('assumptions.seeds'), sims: A.v.sims === undefined ? 0 : S('assumptions.sims'), sd: S('assumptions.weeklySd') });
  }
  const myOdds = (k) => (DYN.includes(k) ? { title: odds[k].at(`${meId(k)}.title`), playoffs: odds[k].at(`${meId(k)}.playoffs`) } : { title: odds[k].at('title'), playoffs: odds[k].at('playoffs') });

  // ---------------------------------------------------------------- assessments (all teams, offseason clock, dynasty leagues)
  const assess = {};
  for (const k of DYN) {
    assess[k] = {};
    for (const t of L(k).teams) { const a = await calc('eng.assess', { league: k, clock: 'offseason-quiet', team: t.id }); assess[k][t.id] = t.me ? a.v : { label: a.at('label'), mode: a.at('mode'), window: a.at('window'), signals: a.at('signals'), lineup: a.at('lineup'), capital: a.at('capital') }; }
  }
  const myAssess = {};
  for (const k of DYN) myAssess[k] = await calc('eng.assess', { league: k, clock: 'offseason-quiet', team: meId(k) });

  // ---------------------------------------------------------------- 1. cross-league home, both clocks
  const home = { 'sunday-urgent': [], 'offseason-quiet': [] };
  for (const k of ALL) {
    const lg = L(k), dyn = DYN.includes(k), me = meId(k), mi = meIdx(k) < 0 ? 0 : meIdx(k), st = standing[`${k}|sunday-urgent`], base = `leagues.${k}.teams.${mi}`;
    const rank = st.at(`rank.${me}`), o = myOdds(k);
    const sentence = await fmt('{0}: {1}-{2}, rank {3} of {4}. Title chance about {5%} (range {6%} to {7%}), playoffs about {8%}.', S(`leagues.${k}.name`), S(`${base}.w${dyn ? '.0' : ''}`), leagues[k].teams[mi].record['sunday-urgent'].l, rank, S(`leagues.${k}.n`), o.title.v && (DYN.includes(k) ? odds[k].at(`${me}.title.p`) : odds[k].at('title.p')), DYN.includes(k) ? odds[k].at(`${me}.title.lo`) : odds[k].at('title.lo'), DYN.includes(k) ? odds[k].at(`${me}.title.hi`) : odds[k].at('title.hi'), DYN.includes(k) ? odds[k].at(`${me}.playoffs.p`) : odds[k].at('playoffs.p'));
    home['sunday-urgent'].push({ league: k, team: S(`${base}.name`), rank, headline: sentence, title: o.title, playoffs: o.playoffs });
    if (dyn) {
      const rk = standing[`${k}|offseason-quiet`].at(`rank.${me}`), a = myAssess[k];
      home['offseason-quiet'].push({ league: k, team: S(`${base}.name`), rank: rk, direction: a.at('label'), window: a.at('window'), headline: await fmt(V21 ? '{0}: finished {1}-{2}, rank {3} of {4}. The engine reads the team as {5a} (window {6}).' : '{0}: finished {1}-{2}, rank {3} of {4}. The engine reads the team as a {5} (window {6}).', S(`leagues.${k}.name`), S(`${base}.w.1`), leagues[k].teams[mi].record['offseason-quiet'].l, rk, S(`leagues.${k}.n`), a.at('label'), a.at('window')) });
    } else home['offseason-quiet'].push({ league: k, team: S(`${base}.name`), state: 'between seasons: no final record in this world', headline: 'No final standings are recorded for this redraft league; nothing to decide until next season.' });
  }

  // ---------------------------------------------------------------- 3. urgent Sunday: lineup decisions, win chance, ordering
  const sunday = {}, items = [];
  const minutesTo = async (field) => (await calc('clock.minutes', { nowH: S('clocks.sunday-urgent.now.0'), nowM: S('clocks.sunday-urgent.now.1'), days: 0, h: S(`clocks.sunday-urgent.${field}.0`), m: S(`clocks.sunday-urgent.${field}.1`) })).v;
  const slotsOf = (k) => S(`leagues.${k}.starters`);
  const rosterOf = (k) => (DYN.includes(k) ? L(k).teams[meIdx(k)].roster : L(k).roster);
  const wp = async (muA, muB, sdA, sdB) => calc('win.prob', { muA, muB, sdA, sdB });

  // L1: Rashad Mills (questionable). base = everybody healthy; out = he is ruled out; expected = his points weighted by the chance he plays.
  {
    const k = 'L1', slots = slotsOf(k), roster = rosterOf(k), players = roster.map(pl), millsId = 'p7';
    const healthy = await calc('lineup.best', { slots, players }), out = await calc('lineup.best', { slots, players: roster.map((id) => (id === millsId ? { ...pl(id), pts: 0 } : pl(id))) });
    const pc = await calc('injury.playChance', { practice: S('players.p7.injury.practice'), table: S('playOdds'), out: false });
    const loss = await calc('math.sub', { a: healthy.at('total'), b: out.at('total') });
    const opp = L(k).teams.find((t) => t.name === 'Old Guard'), oppLine = await calc('lineup.best', { slots, players: opp.roster.map(pl) });
    const sdH = await calc('lineup.sd', { starters: healthy.at('starters') }), sdO = await calc('lineup.sd', { starters: out.at('starters') }), sdOpp = await calc('lineup.sd', { starters: oppLine.at('starters') });
    const wH = await wp(healthy.at('total'), oppLine.at('total'), sdH.v, sdOpp.v), wO = await wp(out.at('total'), oppLine.at('total'), sdO.v, sdOpp.v);
    const wExp = await calc('math.mix', { p: pc.v, a: wH.v, b: wO.v }), cf = await calc('confidence.points', { delta: loss.v, sd: sdH.v });
    const mins = await minutesTo('inactives');
    items.push({ id: 'L1-mills', minutes: mins, stake: loss.v });
    // V21: the replacement is read from the two lineups (v2 typed Dwayne Cole, but the best lineup without Mills starts Jorin Wexstead)
    const swap = V21 ? await calc('lineup.diff', { before: healthy.at('starters'), after: out.at('starters') }) : null, repl = V21 ? swap.r.in[0] : 'p22';
    const leftIn = { v: S('players.p7.proj') }; // a starter ruled out scores 0: the lineup loses his whole projection
    sunday.L1 = {
      player: S('players.p7.name'), status: S('players.p7.injury.status'), practice: S('players.p7.injury.practice'), playChance: pc.v, minutesToDecision: mins, decisionBy: S('players.p7.injury.decisionBy'),
      lineupIfHealthy: healthy.v, lineupIfOut: out.v, pointsAtStake: loss.v, opponent: { team: S(`leagues.${k}.teams.1.name`), lineup: oppLine.at('total') },
      winChance: { ifHealthy: wH.v, ifOut: wO.v, expected: wExp.v },
      ...(V21 ? { replacementIfOut: swap.at('in.0'), pointsLostIfLeftIn: leftIn.v } : {}),
      answers: {
        do: await fmt(V23 ? 'Keep {0} in your lineup for now. At the {1} inactives report, only if he is ruled out, start {2} at RB instead.' : 'Leave {0} out of the early lineup decision until the {1} inactives report; if he is ruled out start {2} at RB.', S('players.p7.name'), S('clocks.sunday-urgent.inactivesAt'), S(`players.${repl}.name`)),
        why: [await fmt('He plays about {0%} of the time on his last practice report, so his expected points are {1}.', pc.v, (await calc('math.mul', { a: pc.v, b: S('players.p7.proj') })).v), await fmt('The lineup is worth {0} points with him and {1} without him: {2} at stake.', healthy.at('total'), out.at('total'), loss.v)],
        theyAgree: 'No other manager is involved: this is a lineup decision, not a trade.',
        givingUp: V21 ? await fmt('If he is ruled out and stays in the lineup he scores 0 and the lineup loses {0} points; starting {1} instead limits the loss to {2}.', leftIn.v, S(`players.${repl}.name`), loss.v) : await fmt('If he is out and you do nothing, you lose {0} points from the projected total.', loss.v),
        couldChange: await fmt('A full practice report would lift his chance of playing above {0%}; a downgrade to out moves your win chance to {1%}.', pc.v, wO.v),
        confidence: { level: cf.at('level'), text: await fmt('The swing of {0} points is {1} standard deviations of one weekly score.', loss.v, cf.at('z')) },
      },
    };
  }

  // L4 and L5: Tobias Wren is out; the set lineup still has him. Best fix, with and without picking up Ivan Reyes (free agent).
  for (const k of RED) {
    const slots = slotsOf(k), players = rosterOf(k).map(pl), set = S(`leagues.${k}.setLineup`), fa = pl('p18'), opp = L(k).teams.find((t) => t.id === L(k).opponent.team);
    const noAdd = await calc('week.lineupChange', { slots, set, players, add: [] }), withAdd = await calc('week.lineupChange', { slots, set, players, add: [fa] });
    const adds = withAdd.r.delta > noAdd.r.delta;
    const best = adds ? withAdd : noAdd, sdSet = await calc('lineup.sd', { starters: best.at('setStarters') }), sdBest = await calc('lineup.sd', { starters: best.at('starters') });
    const oppAvg = await calc('math.ratio', { a: S(`leagues.${k}.teams.${L(k).opponent.team - 1}.pf`), b: S(`leagues.${k}.games.0`) });
    const wSet = await wp(best.at('setTotal'), oppAvg.v, sdSet.v, S('assumptions.weeklySd')), wBest = await wp(best.at('bestTotal'), oppAvg.v, sdBest.v, S('assumptions.weeklySd'));
    const cf = await calc('confidence.points', { delta: best.at('delta'), sd: sdBest.v }), mins = await minutesTo('first');
    items.push({ id: `${k}-wren`, minutes: mins, stake: best.at('delta') });
    // V21: a questionable starter of the fixed lineup (Rashad Mills in L4) gets his own figures; the drop is a computed candidate, not a typed "second kicker"
    let also = null, alsoText = null, dropText = null;
    if (V21) {
      const q = best.r.starters.map((s) => s.id).find((id) => SOURCE.players[id]?.injury?.status === 'questionable');
      if (q) {
        const pq = await calc('injury.playChance', { practice: S(`players.${q}.injury.practice`), table: S('playOdds'), out: false });
        const zero = (id) => (id === q ? { ...pl(id), pts: 0 } : pl(id)), ifOut = await calc('week.lineupChange', { slots, set, players: rosterOf(k).map(zero), add: adds ? [fa] : [] });
        const d = await calc('lineup.diff', { before: best.at('starters'), after: ifOut.at('starters') }), loss = await calc('math.sub', { a: best.at('bestTotal'), b: ifOut.at('bestTotal') }), mq = await minutesTo('inactives');
        also = { id: q, player: S(`players.${q}.name`), status: S(`players.${q}.injury.status`), playChance: pq.v, minutesToDecision: mq, replacementIfOut: d.at('in.0'), bestTotalIfOut: ifOut.at('bestTotal'), pointsAtStake: loss.v };
        alsoText = await fmt('{0} ({1}, plays about {2%} of the time) also starts in this lineup: if he is ruled out at the {3} inactives, start {4} instead; the best lineup then scores {5}, {6} less.', S(`players.${q}.name`), S(`players.${q}.injury.status`), pq.v, S('clocks.sunday-urgent.inactivesAt'), S(`players.${d.r.in[0]}.name`), ifOut.at('bestTotal'), loss.v);
      } else alsoText = await fmt('No other starter of this lineup is listed as questionable; the gain depends on projections that move after the {0} reports.', S('clocks.sunday-urgent.inactivesAt'));
      if (adds) {
        const bench = best.r.bench.map((id) => ({ id, value: S(`players.${id}.value`), pts: S(`players.${id}.proj`), injured: !!SOURCE.players[id].injury }));
        const drop = await calc('roster.dropCandidate', { bench });
        dropText = await fmt('A roster spot: the pickup needs a drop; the candidate is {0} ({1}), the healthy bench player with the lowest list value.', S(`players.${drop.r.id}.name`), S(`players.${drop.r.id}.role`));
        also = { ...(also ? { alsoQuestionable: also } : { alsoQuestionable: null }), drop: drop.at('id') };
      } else also = { alsoQuestionable: also, drop: null };
    }
    sunday[k] = {
      player: S('players.p8.name'), status: S('players.p8.injury.status'), minutesToDecision: mins, opponent: { team: S(`leagues.${k}.teams.${L(k).opponent.team - 1}.name`), averagePoints: oppAvg.v },
      withoutPickup: noAdd.v, withPickup: withAdd.v, pickup: S('players.p18.name'), pickupHelps: { delta: await calc('math.sub', { a: withAdd.at('bestTotal'), b: noAdd.at('bestTotal') }).then((x) => x.v) },
      winChance: { ifNothing: wSet.v, ifFixed: wBest.v },
      ...(V21 ? { ...also, absent: Object.fromEntries([...(also.alsoQuestionable ? [] : [['alsoQuestionable', 'no other starter of the fixed lineup is listed as questionable']]), ...(also.drop ? [] : [['drop', 'the move adds nobody, so nobody is dropped']])]) } : {}),
      answers: {
        do: adds ? await fmt('Add {0} from free agency and start him in place of {1}.', S('players.p18.name'), S('players.p8.name')) : await fmt('Move the best bench player into the lineup in place of {0}; the free agent {1} does not improve it.', S('players.p8.name'), S('players.p18.name')),
        why: [await fmt('The set lineup scores {0} projected points with {1} at zero; the best legal lineup scores {2}: {3} points more.', best.at('setTotal'), S('players.p8.name'), best.at('bestTotal'), best.at('delta')), await fmt('Win chance moves from {0%} to {1%} against an opponent averaging {2} points.', wSet.v, wBest.v, oppAvg.v)],
        theyAgree: 'No other manager is involved: this is a lineup decision, not a trade.',
        givingUp: adds ? (dropText ?? 'A roster spot: the pickup needs a drop (the second kicker never starts).') : 'Nothing: the move uses players already on your roster.',
        couldChange: alsoText ?? await fmt('If {0} is also ruled out the same move still applies; the gain depends on projections that move after the {1} reports.', S('players.p18.name'), S('clocks.sunday-urgent.inactivesAt')),
        confidence: { level: cf.at('level'), text: await fmt('The swing of {0} points is {1} standard deviations of one weekly score.', best.at('delta'), cf.at('z')) },
      },
    };
  }

  // ---------------------------------------------------------------- 6. incoming trades: t1 (decline), t2 (two packages vs hold), t3 (a sale)
  const trades = {};
  const offer = (league, partner, give, get, extra = {}) => calc('eng.offer', { league, clock: 'sunday-urgent', partner, give, get, me: meId(league), ...extra });
  const sum = (o) => ({ say: o.at('say'), market: o.at('values.market'), points: o.at('accept.points'), titleBefore: o.at('accept.titleBefore'), titleAfter: o.at('accept.title'), nextYear: o.at('accept.nextYear'), plausibility: o.at('plausibility.words') });
  const counter = {};
  if (!V21) {
  {
    const t1 = await offer('L1', 2, ['p6'], ['p16', '2028.2.2']);
    const paper = await calc('math.sub', { a: t1.at('legal.totalAfter'), b: t1.at('legal.totalBefore') });
    trades.t1 = { league: 'L1', from: S('leagues.L1.teams.1.name'), incoming: true, evaluation: t1.v, paperSwap: { before: t1.at('legal.totalBefore'), after: t1.at('legal.totalAfter'), delta: paper.v, note: 'the sum of this week\'s projections of the best legal lineup before and after; the engine\'s figure above is the expected average over the weeks that remain, which also counts byes and absences' }, answers: t1.at('answers') };
  }
  {
    // two packages for the same 2027 1st; the larger package by gross incoming market price is not the best deal
    const a = await offer('L2', 2, ['2027.1.2', 'p13'], ['p2', 'p14', '2027.2.2', '2028.2.2']), b = await offer('L2', 2, ['2027.1.2', 'p5'], ['p3']);
    const grossA = a.at('accept.marketGet'), grossB = b.at('accept.marketGet');
    const bigger = await calc('math.sub', { a: grossA, b: grossB }), netA = a.at('values.market.net'), netB = b.at('values.market.net');
    const cf = await calc('confidence.scenario', { market: netB, nextYear: b.at('values.nextYearNet'), points: b.at('accept.points') });
    trades.t2 = { league: 'L2', from: S('leagues.L2.teams.1.name'), incoming: true, packages: { A: { ...sum(a), grossIncoming: grossA, evaluation: a.v }, B: { ...sum(b), grossIncoming: grossB, evaluation: b.v } }, grossAMinusB: bigger.v, netMarketA: netA, netMarketB: netB, hold: { points: a.at('hold.points'), title: a.at('hold.title') },
      answers: { do: await fmt('Do not accept Package A (it brings {0,} of market price but costs you {1,} net). Counter toward Package B.', grossA, (await calc('math.mul', { a: netA, b: -1 })).v), why: b.at('answers.why'), theyAgree: b.at('partnerView.reasons'), givingUp: b.at('answers.givingUp'), couldChange: b.at('answers.couldChange'), confidence: { level: cf.at('level'), text: await fmt('{0} of {1} measures (market net, value next year, weekly points) point the same way.', cf.at('agree'), cf.at('of')) } },
      comparison: await fmt('Package A brings {0,} of market price and Package B {1,}, yet the net market result for you is {2,} for A and {3,} for B; A is {4+} points a week, B is {5+}.', grossA, grossB, netA, netB, a.at('accept.points'), b.at('accept.points')) };
  }
  {
    const t3 = await offer('L3', 3, ['p11'], ['2027.2.3', '2028.2.3']);
    trades.t3 = { league: 'L3', to: S('leagues.L3.teams.2.name'), incoming: false, evaluation: t3.v, answers: t3.at('answers') };
  }

  // ---------------------------------------------------------------- 7. counteroffer preparation (t2 package A)
  {
    const base = trades.t2, a = await offer('L2', 2, ['2027.1.2', 'p13'], ['p2', 'p14', '2027.2.2', '2028.2.2']);
    counter.source = 't2.packages.A'; counter.engineSays = a.at('say'); counter.search = a.at('counter'); counter.otherMode = a.at('flip');
    const b = await offer('L2', 2, ['2027.1.2', 'p5'], ['p3']);
    counter.proposal = { text: await fmt('Counter toward Package B: you give {0} and {1}, you get {2}.', S('players.p5.name'), 'your 2027 pick from Sun Kings', S('players.p3.name')), evaluation: b.v, theyWouldSend: b.at('sender'), why: b.at('plausibility') };
    counter.answers = { do: b.at('answers.do'), why: b.at('answers.why'), theyAgree: b.at('sender.why'), givingUp: b.at('answers.givingUp'), couldChange: b.at('answers.couldChange'), confidence: { level: b.at('answers.confidence.level'), text: b.at('answers.confidence.text') } };
    counter.note = 'The engine finds a one-piece change that fully closes the gap only rarely (see search.works); when it does not, the counter above is a proposal the other manager may refuse, and the sender check says how likely that is.';
    void base;
  }
  } else {
    // V21: one evaluation shape for every offer. Title figures on the five-seed basis of eng.odds (eng.title), the title sentence and the other manager's
    // sentence regenerated from the numbers they quote, the free-agent pickups named, the full expected next-year figure next to the counted one.
    const clock = 'sunday-urgent', none = (why) => why;
    // V22: the action of an offer the other side should refuse is written as a counter; the assets with their trade-engine prices; every one-piece change
    // with both next-year figures labelled and, when it is listed as working but is worse for you than the offer as it stands, the reason in words
    const evaluate22 = async ({ league, partner, give, get, me, o, at }) => {
      const r = o.r, items = await calc('eng.items', { league, clock, partner, give, get, me }), cd = await calc('eng.counterDetail', { league, clock, partner, give, get, me });
      const ck = V23 ? await calc('eng.counterKind', { league, clock, partner, give, get, me }) : null; // v2.3: kind of each change; a removal adds nothing, so its tradePrice is null
      const doText = r.say === 'take' && !r.sender.ok
        ? await fmt('This package would help you ({0+} points a week, {1,} of counted next-year value), but {2} would have little reason to agree to it ("{3}"). Do not wait for it as an offer: propose it as your counter and expect a refusal.', at('accept.points'), at('values.nextYearNet'), at('partnerName'), at('plausibility.words'))
        : at('answers.do');
      const nameOfId = (id) => S(`players.${id}.name`);
      const WORDS = ['they should refuse', 'long shot', 'could go either way', 'good reason to say yes']; // the engine's plausibility words by level (desk.mjs)
      const change = async (p, dp, isWork) => {
        const x = p.split('.').slice(1).reduce((y, k) => y?.[k], r.counter), det = dp.split('.').reduce((y, k) => y?.[k], cd.r);
        const counted = await calc('math.counted', { x: at(`${p}.later`) });
        const row = V23
          ? { text: at(`${p}.text`), kind: ck.at(`${dp}.kind`), points: at(`${p}.points`), nextYearExpected: at(`${p}.later`), nextYearCounted: counted.v, level: at(`${p}.level`), works: at(`${p}.works`), tradePrice: ck.at(`${dp}.addedTradePrice`), removedTradePrice: ck.at(`${dp}.removedTradePrice`), pickups: cd.at(`${dp}.pickups`) }
          : { text: at(`${p}.text`), points: at(`${p}.points`), nextYearExpected: at(`${p}.later`), nextYearCounted: counted.v, level: at(`${p}.level`), works: at(`${p}.works`), tradePrice: at(`${p}.price`), pickups: cd.at(`${dp}.pickups`) };
        if (!isWork) return row;
        const worse = x.points < r.accept.points - 0.05 || x.later < r.accept.nextYear, lost = cd.r.base.pickups.filter((id) => !det.pickups.includes(id));
        const spot = lost.length ? await fmt(', because the offer as it stands lets the engine pick up the free agent {0} and this change uses that roster spot instead', nameOfId(lost[0])) : '';
        const why = x.level > cd.r.base.level
          ? await fmt('it meets your rules (no shortfall) and makes the other side more likely to say yes ("{0}" against "{1}" for the offer as it stands)', WORDS[x.level], cd.at('base.words'))
          : await fmt('it meets your rules (no shortfall) and the other side would still say yes ("{0}")', WORDS[x.level]);
        row.note = worse
          ? await fmt('Worse for you than the offer as it stands: {0+} weekly points against {1+}, and {2,} of expected next-year value against {3,}{4}. It is listed as working because {5}.', at(`${p}.points`), at('accept.points'), at(`${p}.later`), at('accept.nextYear'), spot, why)
          : await fmt('At least as good for you as the offer as it stands: {0+} weekly points against {1+}, and {2,} of expected next-year value against {3,}; {4}.', at(`${p}.points`), at('accept.points'), at(`${p}.later`), at('accept.nextYear'), why);
        return row;
      };
      const works = []; for (let i = 0; i < r.counter.works.length; i++) works.push(await change(`counter.works.${i}`, `works.${i}`, true));
      const counter = { works, cover: r.counter.cover ? await change('counter.cover', 'cover', false) : null, near: r.counter.near ? await change('counter.near', 'near', false) : null, checked: at('counter.checked'), basePickups: cd.at('base.pickups') };
      return { do: doText, items: { give: items.at('give'), get: items.at('get') }, counter };
    };
    const evaluate = async (league, partner, give, get) => {
      const o = await offer(league, partner, give, get), r = o.r, me = meId(league), at = (p) => o.at(p);
      const T = await calc('eng.title', { league, clock, legs: [{ partner, give, get }], me }), ra = await calc('eng.rosterAfter', { league, clock, give, get, me });
      const keep = (path, over = {}) => { const obj = path ? path.split('.').reduce((x, k) => x[k], r) : r; return Object.fromEntries([...Object.keys(obj).map((k) => [k, k in over ? over[k] : at(path ? `${path}.${k}` : k)]), ...Object.keys(over).filter((k) => !(k in obj)).map((k) => [k, over[k]])]); };
      // V22: the engine's own sentences carry the fixed scale label (text.relabel); tx(path) reads a relabelled sentence where there is one
      const rel = {};
      if (V22) {
        const list = (k) => (Array.isArray(path(k)) ? path(k).map((_, i) => `${k}.${i}`) : [k]), path = (k) => k.split('.').reduce((x, y) => x?.[y], r);
        const paths = ['answers.why', 'answers.theyAgree', 'answers.givingUp', 'answers.couldChange', 'answers.confidence.text', 'plausibility.plus', 'plausibility.minus', 'sender.why'].flatMap(list);
        const R = await calc('text.relabel', { texts: paths.map((q) => at(q)) }); paths.forEach((q, i) => { rel[q] = R.at(String(i)); });
      }
      const tx = (q) => rel[q] ?? at(q), txs = (k, from = 0) => r[k.split('.')[0]][k.split('.')[1]].slice(from).map((_, i) => tx(`${k}.${i + from}`));
      const titleLine = Math.abs(T.r.change) >= 0.005 ? [await fmt('Title chance: {0%} now, {1%} after.', T.at('before.p'), T.at('after.p'))] : [];
      const givingUp = [...r.answers.givingUp.map((s, i) => (s.startsWith('Title chance:') ? null : tx(`answers.givingUp.${i}`))).filter(Boolean), ...titleLine];
      const agree0 = V22 ? (await calc('text.agree22', { line: at('answers.theyAgree.0'), plus: txs('plausibility.plus'), words: at('plausibility.words') })).v : (await calc('text.agree', { line: at('answers.theyAgree.0'), plus: at('plausibility.plus') })).v;
      const theyAgree = [agree0, ...r.answers.theyAgree.slice(1).map((_, i) => tx(`answers.theyAgree.${i + 1}`))];
      const absent = {}; if (r.counter.cover === null) absent.cover = 'no single piece of theirs, added to the offer, closes the gap for your rules'; if (r.counter.near === null) absent.near = 'no one-piece change falls short: every change checked meets your rules';
      const paper = await calc('math.sub', { a: at('legal.totalAfter'), b: at('legal.totalBefore') });
      const v22 = V22 ? await evaluate22({ league, partner, give, get, me, o, at, tx, txs }) : {};
      const evaluation = keep('', {
        hold: keep('hold', { title: T.at('before.p') }),
        accept: keep('accept', { title: T.at('after.p'), titleBefore: T.at('before.p'), titleChange: T.at('change') }),
        legal: keep('legal', { pickups: ra.at('pickups') }),
        values: keep('values', { nextYearExpected: at('accept.nextYear') }),
        ...(V22 ? { plausibility: keep('plausibility', { plus: txs('plausibility.plus'), minus: txs('plausibility.minus') }), sender: keep('sender', { why: txs('sender.why') }) } : {}),
        answers: keep('answers', { theyAgree, givingUp, ...(V22 ? { do: v22.do, why: txs('answers.why'), couldChange: txs('answers.couldChange'), confidence: keep('answers.confidence', { text: tx('answers.confidence.text') }) } : {}) }),
        counter: V22 ? { ...v22.counter, absent: none(absent) } : keep('counter', { absent: none(absent) }),
        ...(V22 ? { items: v22.items } : {}),
      });
      const paperSwap = { before: at('legal.totalBefore'), after: at('legal.totalAfter'), delta: paper.v, note: 'the sum of this week\'s projections of the best legal lineup before and after; the engine\'s figure above is the expected average over the weeks that remain, which also counts byes and absences' };
      return { o, T, evaluation, paperSwap, answers: evaluation.answers };
    };
    const sum21 = (x) => ({ say: x.o.at('say'), market: x.o.at('values.market'), points: x.o.at('accept.points'), titleBefore: x.T.at('before.p'), titleAfter: x.T.at('after.p'), titleChange: x.T.at('change'), nextYear: x.o.at('accept.nextYear'), nextYearCounted: x.o.at('values.nextYearNet'), plausibility: x.o.at('plausibility.words') });
    const onlyOne = 'a single offer: see evaluation', twoPackages = 'two packages: each has its own evaluation and paper swap under packages';
    const shape = (o) => ({ league: o.league, from: o.from, to: o.to, incoming: o.incoming, evaluation: o.evaluation ?? null, packages: o.packages ?? null, paperSwap: o.paperSwap ?? null, hold: o.hold, grossAMinusB: o.grossAMinusB ?? null, netMarketA: o.netMarketA ?? null, netMarketB: o.netMarketB ?? null, comparison: o.comparison ?? null, answers: o.answers,
      absent: Object.fromEntries([['evaluation', twoPackages], ['packages', onlyOne], ['paperSwap', twoPackages], ['grossAMinusB', onlyOne], ['netMarketA', onlyOne], ['netMarketB', onlyOne], ['comparison', onlyOne]].filter(([k]) => o[k] == null)) });
    const t1 = await evaluate('L1', 2, ['p6'], ['p16', '2028.2.2']);
    trades.t1 = shape({ league: 'L1', from: S('leagues.L1.teams.1.name'), to: S('leagues.L1.teams.0.name'), incoming: true, evaluation: t1.evaluation, paperSwap: t1.paperSwap, hold: { points: t1.o.at('hold.points'), title: t1.T.at('before.p') }, answers: t1.answers });
    const a = await evaluate('L2', 2, ['2027.1.2', 'p13'], ['p2', 'p14', '2027.2.2', '2028.2.2']), b = await evaluate('L2', 2, ['2027.1.2', 'p5'], ['p3']);
    const grossA = a.o.at('accept.marketGet'), grossB = b.o.at('accept.marketGet'), bigger = await calc('math.sub', { a: grossA, b: grossB }), netA = a.o.at('values.market.net'), netB = b.o.at('values.market.net');
    const cf = await calc('confidence.scenario', { market: netB, nextYear: b.o.at('values.nextYearNet'), points: b.o.at('accept.points') });
    trades.t2 = shape({ league: 'L2', from: S('leagues.L2.teams.1.name'), to: S('leagues.L2.teams.0.name'), incoming: true,
      packages: { A: { ...sum21(a), grossIncoming: grossA, evaluation: a.evaluation, paperSwap: a.paperSwap }, B: { ...sum21(b), grossIncoming: grossB, evaluation: b.evaluation, paperSwap: b.paperSwap } }, grossAMinusB: bigger.v, netMarketA: netA, netMarketB: netB, hold: { points: a.o.at('hold.points'), title: a.T.at('before.p') },
      answers: { do: await fmt(V22 ? 'Do not accept Package A (it brings {0,} at trade-engine prices but costs you {1,} net). Counter toward Package B.' : 'Do not accept Package A (it brings {0,} of market price but costs you {1,} net). Counter toward Package B.', grossA, (await calc('math.mul', { a: netA, b: -1 })).v), why: V22 ? b.evaluation.answers.why : b.o.at('answers.why'), theyAgree: [...(V22 ? b.evaluation.sender.why : b.o.r.sender.why.map((_, i) => b.o.at(`sender.why.${i}`))), ...b.o.r.partnerView.reasons.map((_, i) => b.o.at(`partnerView.reasons.${i}`))], givingUp: b.answers.givingUp, couldChange: V22 ? b.evaluation.answers.couldChange : b.o.at('answers.couldChange'), confidence: { level: cf.at('level'), text: await fmt(V22 ? '{0} of {1} measures (net at trade-engine prices, counted value next year, weekly points) point the same way.' : '{0} of {1} measures (market net, value next year, weekly points) point the same way.', cf.at('agree'), cf.at('of')) } },
      comparison: await fmt(V22 ? 'At trade-engine prices Package A brings {0,} and Package B {1,}, yet the net result for you is {2,} for A and {3,} for B; A is {4+} points a week, B is {5+}.' : 'Package A brings {0,} of market price and Package B {1,}, yet the net market result for you is {2,} for A and {3,} for B; A is {4+} points a week, B is {5+}.', grossA, grossB, netA, netB, a.o.at('accept.points'), b.o.at('accept.points')) });
    const t3 = await evaluate('L3', 3, ['p11'], ['2027.2.3', '2028.2.3']);
    trades.t3 = shape({ league: 'L3', from: S('leagues.L3.teams.0.name'), to: S('leagues.L3.teams.2.name'), incoming: false, evaluation: t3.evaluation, paperSwap: t3.paperSwap, hold: { points: t3.o.at('hold.points'), title: t3.T.at('before.p') }, answers: t3.answers });
    // counteroffer: the engine's search on package A, and the counter you would send (package B). The "do" is written for SENDING it, from the sender check.
    counter.source = 't2.packages.A'; counter.engineSays = a.o.at('say'); counter.search = a.evaluation.counter; counter.otherMode = a.o.at('flip');
    counter.proposal = { text: await fmt('Counter toward Package B: you give {0} and {1}, you get {2}.', S('players.p5.name'), 'your 2027 pick from Sun Kings', S('players.p3.name')), evaluation: b.evaluation, theyWouldSend: V22 ? b.evaluation.sender : b.o.at('sender'), why: V22 ? b.evaluation.plausibility : b.o.at('plausibility') };
    const send = b.o.r.sender.ok ? 'Send this counter: you give {0} and {1}, you get {2}. For you it is {3+} points a week and {4,} of counted next-year value; the engine reads their side as "{5}".' : 'Send this counter only as an opening: you give {0} and {1}, you get {2}. For you it is {3+} points a week and {4,} of counted next-year value, but the engine reads their side as "{5}", so expect a refusal.';
    counter.answers = { do: await fmt(send, S('players.p5.name'), 'your 2027 pick from Sun Kings', S('players.p3.name'), b.o.at('accept.points'), b.o.at('values.nextYearNet'), b.o.at('plausibility.words')), why: V22 ? b.evaluation.answers.why : b.o.at('answers.why'), theyAgree: V22 ? b.evaluation.sender.why : b.o.at('sender.why'), givingUp: b.answers.givingUp, couldChange: V22 ? b.evaluation.answers.couldChange : b.o.at('answers.couldChange'), confidence: { level: b.o.at('answers.confidence.level'), text: V22 ? b.evaluation.answers.confidence.text : b.o.at('answers.confidence.text') } };
    counter.note = 'The engine finds a one-piece change that fully closes the gap only rarely (the list of changes that work for both sides is usually empty); when it finds none, the counter above is a proposal the other manager may refuse, and the sender check says how likely that is.';
  }

  // ---------------------------------------------------------------- 5. draft capital (original team, status, A/B/C/D, ceiling, floor)
  const capital = {};
  const capitalClocks = [['L1', 'offseason-quiet'], ['L2', 'offseason-quiet'], ['L3', 'draft-night'], ['L3', 'sunday-urgent'], ...(V21 ? [['L3', 'offseason-quiet']] : []), ...(V22 ? [['L1', 'sunday-urgent'], ['L2', 'sunday-urgent']] : [])];
  for (const [k, clock] of capitalClocks) {
    const also = L(k).extraPicks.map((x) => ({ season: x.season, round: x.round, orig: null, holder: x.holder }));
    const r = await calc('eng.picks', { league: k, clock, me: meId(k), also });
    const valuation = 'B is the projected worth, A the market reference, D supports negotiation; C is experimental. Ceiling is the most to pay, floor the least to accept.';
    if (!V21) { (capital[k] ??= {})[clock] = { picks: r.v, valuation }; continue; }
    // V21: "picks" holds only your own picks (its length is the capital count); a pick of another team shown for the "unknown" status moves to otherPicks;
    // the picks you traded away are listed from the league's traded-pick rows
    const me = meId(k), idx = r.r.map((p, i) => [p, i]), tp = L(k).tradedPicks;
    const tradedAway = tp.map((row, i) => [row, i]).filter(([row]) => row[2] === me && row[3] !== me).map(([row, i]) => ({ season: S(`leagues.${k}.tradedPicks.${i}.0`), round: S(`leagues.${k}.tradedPicks.${i}.1`), orig: S(`leagues.${k}.tradedPicks.${i}.2`), holder: S(`leagues.${k}.tradedPicks.${i}.3`), holderName: S(`leagues.${k}.teams.${row[3] - 1}.name`) }));
    if (!V22) { (capital[k] ??= {})[clock] = { picks: idx.filter(([p]) => p.holder === me).map(([, i]) => r.at(String(i))), otherPicks: idx.filter(([p]) => p.holder !== me).map(([, i]) => r.at(String(i))), tradedAway, valuation }; continue; }
    // V22: every pick also carries its trade-engine price (tradePrice, the figure offers and scenarios use), next to the list-price methods A to D; totals per scale
    const keyOf = (p) => (p.orig == null ? null : `${p.season}.${p.round}.${p.orig}`), away = tp.filter((row) => row[2] === me && row[3] !== me);
    const tpr = await calc('eng.pickTrade', { league: k, clock, me, picks: [...r.r.map((p) => ({ key: keyOf(p), holder: p.holder })), ...away.map((row) => ({ key: `${row[0]}.${row[1]}.${row[2]}`, holder: row[3] }))] });
    // V23: why an "unknown" pick is unknown (unknownBecause), and a note that says so
    const pu = V23 ? await Promise.all(r.r.map((_, i) => calc('pick.unknown', { orig: r.at(`${i}.orig`), status: r.at(`${i}.status`), notes: r.at(`${i}.notes`) }))) : null;
    const field = (i, f) => (f === 'floor' ? [[f, r.at(`${i}.${f}`)], ['tradePrice', tpr.at(`${i}.tradePrice`)]] : V23 && f === 'status' ? [[f, r.at(`${i}.${f}`)], ['unknownBecause', pu[i].at('unknownBecause')]] : V23 && f === 'notes' ? [[f, pu[i].at('notes')]] : [[f, r.at(`${i}.${f}`)]]);
    const withTrade = (i) => Object.fromEntries(Object.keys(r.r[i]).flatMap((f) => field(i, f)));
    const mineIdx = idx.filter(([p]) => p.holder === me).map(([, i]) => i), tot = async (f) => (await calc('math.total', { parts: mineIdx.map((i) => (f === 'tradePrice' ? tpr.at(`${i}.tradePrice`) : r.at(`${i}.${f}`))) })).v;
    const listTotals = { A: await tot('A'), B: await tot('B'), C: await tot('C'), D: await tot('D') }, tradeTotal = await tot('tradePrice');
    const away22 = tradedAway.map((row, j) => ({ ...row, tradePrice: tpr.at(`${r.r.length + j}.tradePrice`) }));
    (capital[k] ??= {})[clock] = { picks: mineIdx.map(withTrade), otherPicks: idx.filter(([p]) => p.holder !== me).map(([, i]) => withTrade(i)), tradedAway: away22, listTotals, tradeTotal,
      valuation: 'A to D, ceiling and floor are list prices: B is the projected worth, A the generic list price of the round, D supports negotiation, C is experimental; ceiling is the most to pay, floor the least to accept. The trade-engine price beside each pick is the figure offers and scenarios use: another scale, never added to or compared with A to D.' };
  }

  // ---------------------------------------------------------------- 2. quiet offseason day: what is worth a look
  const quiet = {};
  for (const k of DYN) {
    const t = await calc('eng.targets', { league: k, clock: 'offseason-quiet', me: meId(k), top: 3 }), buy = t.r.buy[0];
    const conf = buy ? await calc('confidence.gap', { a: t.at('buy.0.A'), b: t.at('buy.0.B') }) : null;
    // V21: the "pay up to" figure is the acquisition ceiling of eng.player (min of value for you and future value), not the market price
    const pv = V21 && buy ? await calc('eng.player', { league: k, clock: 'offseason-quiet', me: meId(k), id: buy.id }) : null;
    const pay = pv ? (pv.r.A > pv.r.ceiling ? await fmt('You would pay up to about {0,} (your acquisition ceiling: the smaller of his worth to you, {1,}, and his expected worth in a year, {2,}); today\'s market price of {3,} is above it, so wait for a lower price.', pv.at('ceiling'), pv.at('U'), pv.at('B'), pv.at('A')) : await fmt('You would pay up to about {0,} (your acquisition ceiling: the smaller of his worth to you, {1,}, and his expected worth in a year, {2,}); today\'s market price of {3,} is within it.', pv.at('ceiling'), pv.at('U'), pv.at('B'), pv.at('A'))) : null;
    quiet[k] = { targets: t.v, ...(pv ? { firstBuyValues: { id: pv.at('id'), market: pv.at('A'), futureValue: pv.at('B'), valueForYou: pv.at('U'), weeklyPointsForYou: pv.at('C'), acquisitionCeiling: pv.at('ceiling'), sellingFloor: pv.at('floor') } } : {}), ...(buy ? { answers: {
      do: await fmt('Look into {0} ({1}); do not make an offer before you have seen the other manager\'s price.', t.at('buy.0.name'), t.at('buy.0.pos')),
      why: V21 ? [...buy.why.map((_, i) => t.at(`buy.0.why.${i}`)), await fmt('Market price {0,}, expected worth in a year {1,}, adds {2} weekly points to your best lineup.', t.at('buy.0.A'), t.at('buy.0.B'), t.at('buy.0.C'))] : [t.at('buy.0.why'), await fmt('Market price {0,}, expected worth in a year {1,}, adds {2} weekly points to your best lineup.', t.at('buy.0.A'), t.at('buy.0.B'), t.at('buy.0.C'))],
      theyAgree: 'Not known: there is no offer yet, and the engine can judge only a concrete offer. Ask first.',
      givingUp: pay ?? await fmt('You would pay up to about {0,} in value (the market price today).', t.at('buy.0.A')),
      couldChange: V22 ? 'News about his role or health, or a rise in his trade-engine price before you act.' : 'News about his role or health, or a rise in the price list before you act.',
      confidence: { level: conf.at('level'), text: await fmt('Market price and projected worth differ by {0%} of the larger.', conf.at('gap')) } } } : {}) };
  }

  // ---------------------------------------------------------------- 8. player intelligence (Andre Kessler, L3)
  const intel = {};
  {
    const k = 'L3', me = meId(k), p = await calc('eng.player', { league: k, clock: 'offseason-quiet', me, id: 'p9' }), st = await calc('player.stance', { A: p.at('A'), ceiling: p.at('ceiling'), floor: p.at('floor') }), cf = await calc('confidence.gap', { a: p.at('A'), b: p.at('B') });
    intel.kessler = { name: S('players.p9.name'), pos: S('players.p9.pos'), age: S('players.p9.age'), role: S('players.p9.role'), trend: S('players.p9.trend'), listValue: S('players.p9.value'), market: p.at('A'), futureValue: p.at('B'), valueForYou: p.at('U'), weeklyPointsForYou: p.at('C'), acquisitionCeiling: p.at('ceiling'), sellingFloor: p.at('floor'), stance: st.at('stance'), mode: p.at('mode'),
      honesty: V22 ? 'Three separate figures, all trade-engine prices: what the market pays, what he is expected to be worth later, and what he is worth to this team. A trade-engine price below the future value is not proof of a bargain. His list price is a fourth figure, on another scale.' : 'Three separate figures: what the market pays, what he is expected to be worth later, and what he is worth to this team. A market price below the future value is not proof of a bargain.',
      answers: { do: V21 && st.r.stance === 'sell' ? await fmt('{0}: sell if a buyer pays near today\'s market price of {1,}; it is above your selling floor of {2,} (the larger of his expected worth in a year and his worth to your team).', S('players.p9.name'), p.at('A'), p.at('floor')) : await fmt('{0}: keep him unless a price above {1,} is offered.', S('players.p9.name'), p.at('floor')), why: [await fmt('Market {0,}, expected worth in a year {1,}, worth to your team {2,}.', p.at('A'), p.at('B'), p.at('U'))], theyAgree: 'Not known: no offer exists. A buyer would need to see the same rising role and trend.', givingUp: await fmt('He adds {0} weekly points to your best lineup today.', p.at('C')), couldChange: (V22 ? 'A change in his share of the carries, an injury, or his list price reversing its four-month climb.' : 'A change in his share of the carries, an injury, or the price list reversing its four-month climb.'), confidence: { level: cf.at('level'), text: await fmt('Market price and projected worth differ by {0%} of the larger.', cf.at('gap')) } } };
  }

  // ---------------------------------------------------------------- 9. live draft (L3, draft night)
  const live = {};
  {
    const k = 'L3', clock = 'draft-night', as = await calc('eng.assess', { league: k, clock, team: meId(k) }), tags = await calc('tags.fromAssess', { positions: as.at('positions') });
    const mine = await calc('draft.mySlots', { rows: capital.L3['draft-night'].picks, season: 2027 });
    const PROS = V21 ? 'prospects21' : 'prospects';
    const board = await calc('draft.board', { prospects: S(PROS), made: S('draftMade'), slots: S('leagues.L3.draft.slots.draft-night'), mySlots: mine.v, tags: tags.v, factors: S('assumptions.needFactors') });
    const td = await calc('eng.tradeDown', { league: k, clock, me: meId(k), giveSlot: S('draftOffer.mySlots.0'), getSlot: S('draftOffer.theirSlots.0'), future: S('draftOffer.theirPicks.0') });
    const gap = await calc('confidence.gap', { a: td.at('give.B'), b: (await calc('math.mul', { a: 1, b: td.at('slot.B') })).v });
    live.board = board.v; live.mySlots = mine.v; live.tradeDown = td.v;
    if (V22) {
      // V22: onClock was a team id next to a slot number; it becomes onClockTeamId with the team's name. The trade-down states the offer it values.
      const tid = board.r.onClock, ti = L(k).teams.findIndex((t) => t.id === tid);
      live.board = Object.fromEntries(Object.keys(board.r).flatMap((f) => (f === 'onClock' ? [['onClockTeamId', board.at('onClock')], ['onClockTeamName', S(`leagues.${k}.teams.${ti}.name`)]] : [[f, board.at(f)]])));
      const fi = L(k).teams.findIndex((t) => t.id === SOURCE.draftOffer.from), oi = L(k).teams.findIndex((t) => t.id === SOURCE.draftOffer.theirPicks[0].orig);
      live.tradeDown = { offer: { from: S('draftOffer.from'), fromName: S(`leagues.${k}.teams.${fi}.name`), youGiveSlot: S('draftOffer.mySlots.0'), youGetSlot: S('draftOffer.theirSlots.0'), youGetFuture: { season: S('draftOffer.theirPicks.0.season'), round: S('draftOffer.theirPicks.0.round'), orig: S('draftOffer.theirPicks.0.orig'), origName: S(`leagues.${k}.teams.${oi}.name`) } }, ...Object.fromEntries(Object.keys(td.r).map((f) => [f, td.at(f)])) };
    }
    live.answers = {
      do: await fmt('At slot {0}, take the best-scoring prospect left; the engine expects the team on the clock to take {1}.', S('draftOffer.mySlots.0'), S(`${PROS}.${SOURCE.prospects.findIndex((p) => p.id === board.r.expectedClockPick)}.name`)),
      why: [await fmt('Scores use list value times your positional need; your top choice scores {0} and the next best {1}.', board.at('takeScore'), (await calc('math.sub', { a: board.at('takeScore'), b: board.at('margin') })).v)],
      theyAgree: 'The team on the clock is assumed to take the best remaining prospect by list value (an assumption, not a measurement).',
      givingUp: await fmt('Trading down gives up {0,} of projected worth for {1,} plus a future pick worth {2,}: net {3,} on the projected measure.', td.at('give.B'), td.at('slot.B'), td.at('future.B'), td.at('net.B')),
      couldChange: 'A run on one position, or a trade offer from the team behind you.',
      confidence: { level: gap.at('level'), text: await fmt('Your pick and the offered pick differ by {0%} in projected worth.', gap.at('gap')) },
    };
  }

  // ---------------------------------------------------------------- 10. scenario comparison: win now vs build, L2 Graveyard Crew
  const scenarios = {};
  {
    const plans = {
      winNow: { name: 'Win now: buy the second quarterback', legs: [{ partner: 2, give: ['2027.1.2', 'p5'], get: ['L2.006'] }] },
      build: { name: 'Build: sell two starters for picks', legs: [{ partner: 3, give: ['p13', 'p4'], get: ['2027.2.1', '2028.1.3'] }] },
    };
    scenarios.league = 'L2'; scenarios.hold = { title: odds.L2.at('1.title.p') };
    scenarios.plans = {};
    for (const [key, pl2] of Object.entries(plans)) {
      const s = await calc('eng.scenario', { league: 'L2', clock: 'sunday-urgent', legs: pl2.legs, me: 1 });
      if (!s.r.ok) throw new Error(`scenario ${key}: ${s.r.problems.join('; ')}`);
      const net = await calc('math.sub', { a: s.at('marketGet'), b: s.at('marketGive') }), cf = await calc('confidence.scenario', { market: net.v, nextYear: s.at('nextYear'), points: s.at('points') });
      // V21: "title" of eng.scenario is a CHANGE; it becomes titleChange next to titleBefore and titleAfter on the five-seed basis of eng.odds; capital lists its parts
      let evaluation = s.v;
      if (V21) {
        const T = await calc('eng.title', { league: 'L2', clock: 'sunday-urgent', legs: pl2.legs, me: 1 }), pp = await calc('eng.pickPrices', { league: 'L2', clock: 'sunday-urgent', legs: pl2.legs, me: 1 });
        evaluation = Object.fromEntries(Object.keys(s.r).flatMap((f) => (f === 'title' ? [['titleChange', T.at('change')]] : f === 'titleBefore' ? [['titleBefore', T.at('before.p')], ['titleAfter', T.at('after.p')]] : f === 'capital' ? [['capital', { before: s.at('capital.before'), after: s.at('capital.after'), picksBefore: V22 ? pp.r.before.map((x, i) => ({ key: pp.at(`before.${i}.key`), tradePrice: pp.at(`before.${i}.price`) })) : pp.at('before'), picksAfter: V22 ? pp.r.after.map((x, i) => ({ key: pp.at(`after.${i}.key`), tradePrice: pp.at(`after.${i}.price`) })) : pp.at('after') }]] : [[f, s.at(f)]])));
      }
      scenarios.plans[key] = { name: pl2.name, evaluation, marketNet: net.v, confidence: cf.v, legs: pl2.legs.map((l) => ({ partner: S(`leagues.L2.teams.${l.partner - 1}.id`), give: l.give, get: l.get })) };
    }
    scenarios.note = 'Compared on four measures that are kept apart: title chance now, weekly points, value left after a year, draft capital. No single score is computed on purpose.';
  }

  // ---------------------------------------------------------------- urgency order (Sunday)
  const order = await calc('urgency.order', { items });

  const world = {
    meta: { version, seed: S('seed'), generator: 'prototypes/design-world/build.mjs', clockStates: S('clocks'), assumptions: S('assumptions'), notes: V21 ? 'Invented data only. See README.md, WORLD.md and the CALCS and CHANGES files of this version.' : 'Invented data only. See README.md and CALCS.md.', ...(V22 ? { priceScales: S('priceScales'), priceFields: S(V23 ? 'priceFields23' : 'priceFields') } : {}) },
    proTeams: S('proTeams'), playOdds: S('playOdds'), pickRows: { note: S('pickRowNotes') },
    leagues,
    players: null,
    prospects: S(V21 ? 'prospects21' : 'prospects'),
    odds: Object.fromEntries(Object.entries(odds).map(([k, v]) => [k, v.v])),
    assessments: assess,
    demos: { home, quietDay: quiet, urgentSunday: { order: order.v, decisions: sunday }, assessments: { clock: 'offseason-quiet', ref: 'assessments' }, draftCapital: capital, incomingTrades: trades, counteroffer: counter, playerIntelligence: intel, liveDraft: live, scenarioComparison: scenarios },
  };
  void ev;
  // V21: every player a text names is in "players" (v2 named Lenno Hoxburn, a free agent the engine picks up in t3, without listing him)
  if (V21) {
    const strings = []; const walk = (x) => { if (typeof x === 'string') strings.push(x); else if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') Object.values(x).forEach(walk); };
    walk(finalize(world).json);
    for (const [id, p] of Object.entries(SOURCE.players)) if (!worldPlayers.has(id) && strings.some((s) => s.includes(p.name))) worldPlayers.add(id);
  }
  world.players = Object.fromEntries([...worldPlayers].sort().map((id) => [id, S(`players.${id}`)]));
  return { world, calcs };
}

export async function run(version = 'v2') {
  const { world, calcs } = await buildWorld({ version });
  const { json, leaves } = finalize(world);
  const text = `${JSON.stringify(json)}\n`;
  const calcDoc = `${JSON.stringify({ formulas: Object.fromEntries(formulasFor(version).map((f) => [f.id, wordsFor(f, version)])), calcs, leaves })}\n`;
  return { text, calcDoc, json, leaves, calcs };
}

export function calcsMarkdown(calcs, version = 'v2') {
  const file = `world.${version}.json`, calcsFile = `world.${version}.calcs.json`;
  const out = [`# Calculations of world ${version}`, '', `Generated by \`build.mjs\`; do not edit by hand. Every number in \`${file}\` is a source value or the result of one of these formulas (see \`${calcsFile}\` for each use: inputs and result).`, ''];
  for (const f of formulasFor(version)) {
    const id = f.id, used = calcs.filter((c) => c.formula === id), ex = used[0];
    out.push(`## ${id}`, '', wordsFor(f, version), '', `Used ${used.length} time${used.length === 1 ? '' : 's'}.`, '');
    if (ex) { const cut = (x) => { const s = JSON.stringify(x); return s.length > 380 ? `${s.slice(0, 380)} ...` : s; }; out.push(`Worked example (${ex.id}): inputs \`${cut(ex.inputs)}\` gives \`${cut(ex.result)}\`.`, ''); }
  }
  return `${out.join('\n')}\n`;
}

if (process.argv[1] && new URL(import.meta.url).pathname === process.argv[1]) {
  const t0 = process.hrtime.bigint(), sha = (t) => createHash('sha256').update(t).digest('hex');
  // v2 and v2.1 are frozen: they are only checked, never rewritten. The newest version is written.
  const files = (v) => [`./world.${v}.json`, `./world.${v}.calcs.json`, v === 'v2' ? './CALCS.md' : `./CALCS.${v}.md`], newest = VERSIONS.at(-1);
  for (const v of VERSIONS.slice(0, -1)) {
    const x = await run(v), [fj, fc, fm] = files(v), same = (f, t) => readFileSync(here(f), 'utf8') === t;
    if (!same(fj, x.text) || !same(fc, x.calcDoc) || !same(fm, calcsMarkdown(x.calcs, v))) { console.error(`${v} no longer regenerates byte-identically: fix the generator, do not rewrite ${v}`); process.exit(1); }
    console.log(`${v} unchanged: sha256 ${sha(x.text)}`);
  }
  const { text, calcDoc, calcs } = await run(newest), [fj, fc, fm] = files(newest), md = calcsMarkdown(calcs, newest);
  writeFileSync(here(fj), text); writeFileSync(here(fc), calcDoc); writeFileSync(here(fm), md);
  console.log(`${fj.slice(2)} ${text.length} bytes sha256 ${sha(text)}; ${fc.slice(2)} ${calcDoc.length} bytes sha256 ${sha(calcDoc)}; ${fm.slice(2)} ${md.length} bytes sha256 ${sha(md)}; calcs ${calcs.length}, ${Number((process.hrtime.bigint() - t0) / 1000000n)} ms`);
}
void V; void leaguesDynasty;
