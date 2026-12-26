// Dynasty or redraft, Superflex and TE premium: does the league's real format reach every number?
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defect } from '../defect.mjs';
import { app, setWorld, renderView, table, starts, withLv, homeCard, closeHome, calls, fromLeague } from './world.mjs';
import { makeLeague } from '../../shared/js/fixtures.mjs';
import { PRESETS } from '../../shared/js/league.mjs';

const query = () => calls.filter((c) => /fantasycalc/.test(c)).map((c) => c.split('?')[1]);

defect('A2-06', 'Setup shows "Dynasty" as chosen, but until the owner taps it every page treats the league as redraft: redraft market values and "Win now" advice', {
  run: async () => {
    const t = table(); calls.length = 0; const w = await setWorld({ setLeagueType: false, players: t.players, rosters: t.squads.map((s) => ({ players: s, starters: starts(s), wins: 2, losses: 7 })), rankings: withLv(t.rows), market: Object.fromEntries(withLv(t.rows).map((r) => [r.id, r.lifetimeValue])), league: { name: 'Granite Dynasty', settings: { type: 2 } } });
    const s = await renderView('setup'); const seg = s.host.querySelectorAll('.league-config')[0].querySelectorAll('.seg').filter((b) => /active/.test(b.className)).map((b) => b.textContent);
    const p = await homeCard(); await closeHome(p); await renderView('tradefinder'); return { seg, posture: p.posture, q: query(), sleeperType: w.league.settings.type };
  },
  now: (r) => { assert.ok(r.seg.includes('Dynasty')); assert.match(r.posture, /^Win nowRedraft league/); assert.ok(r.q.length && r.q.every((x) => /isDynasty=false/.test(x))); assert.equal(r.sleeperType, 2); },
  want: (r) => { assert.doesNotMatch(r.posture, /Redraft/); assert.ok(r.q.every((x) => /isDynasty=true/.test(x))); },
});

defect('A2-21', 'a Superflex dynasty file assigned to a 1QB league makes nearly every quarterback look like a bargain, and nothing warns about the format', {
  run: async () => {
    const w = makeLeague('dynasty1QbTep', { seed: 4 }), sf = structuredClone(w.league); sf.roster_positions = [...sf.roster_positions, 'SUPER_FLEX'];
    const { describe } = await import('./world.mjs'); const wrong = describe({ ...w, league: sf }, { me: 1, seed: 4, opinion: 0.05 }).rankings;
    const x = await fromLeague(w, { me: 1, seed: 4, opinion: 0.05, patch: { rankings: wrong } }); const p = await homeCard(); await closeHome(p);
    const v = await renderView('targets'), top = v.host.querySelectorAll('.target-row').slice(0, 10).map((r) => r.querySelector('.pr-meta').textContent); void x;
    return { buys: p.rows.filter((r) => /^Buy low/.test(r.title)).length, qb: top.filter((m) => /· QB ·/.test(m)).length, n: top.length, warn: /superflex|format/i.test(p.planText + v.text()) };
  },
  now: (r) => { assert.ok(r.qb >= 8, `${r.qb} of ${r.n} recommended targets are quarterbacks`); assert.equal(r.warn, false); },
  want: (r) => assert.ok(r.warn || r.qb <= 3),
});

test('[right] the league\'s real format reaches the FantasyCalc query on every page, for all five kinds of league', async () => {
  const want = { dynastySfTep: [true, 2, 12], dynastySfDeep: [true, 2, 12], dynasty1QbTep: [true, 1, 10], redraftHalf: [false, 1, 12], redraftSf: [false, 2, 10] };
  for (const [preset, [d, q, n]] of Object.entries(want)) { calls.length = 0; await fromLeague(makeLeague(preset, { seed: 2 }), { me: 1 }); const p = await homeCard(); await closeHome(p); for (const s of ['tradefinder', 'targets']) await renderView(s); assert.deepEqual([...new Set(query())], [`isDynasty=${d}&numQbs=${q}&numTeams=${n}&ppr=0.5`], preset); }
  const { leagueToConsensusParams: f } = await app('api/fantasycalc.js'); const L = (rp, rec) => ({ roster_positions: rp, total_rosters: 12, scoring_settings: { rec } });
  assert.equal(f(L(['QB', 'QB', 'RB'], 1), true).numQbs, 2); assert.equal(f(L(['QB', 'RB'], 0), true).ppr, 0); assert.equal(f(L(['QB', 'RB'], 0.25), true).ppr, 0.5); assert.equal(f(L(['QB', 'RB'], 1), true).ppr, 1);
});

test('[right] TE premium is applied exactly once per number: public value x1.2 for tight ends only, weekly projection + 0.5 per catch once, own Lifetime Value and a league-specific weekly file never', async () => {
  const w = makeLeague('dynastySfTep', { seed: 6 }); for (const explicit of [false, true]) {
    const x = await fromLeague(w, { me: 1, seed: 6, patch: { assignWeeklyExplicitly: explicit } }); if (explicit) (await app('store.js')).setWeeklyDefault(''); const { loadLeagueContext } = await app('lib/league.js'), { describeWithValue } = await app('lib/tradevalue.js'), { getConsensusValues, leagueToConsensusParams, getTePremium } = await app('api/fantasycalc.js');
    const ctx = await loadLeagueContext(x.leagueId), c = await getConsensusValues(leagueToConsensusParams(ctx.league, true)); let te = 0;
    for (const [id, p] of x.back) {
      if (!c.has(id)) continue; const d = describeWithValue(id, ctx, c, 1 + getTePremium(ctx.league) * 0.4, ctx.weekly.byPlayerId), row = x.d.weekly.find((r) => r.name === p.name), own = x.d.rankings.find((r) => r.name === p.name);
      assert.ok(Math.abs(d.consensusValueAdj - x.d.market[id] * (p.pos === 'TE' ? 1.2 : 1)) < 1e-6); if (own) assert.equal(d.lifetimeValue, own.lifetimeValue);
      if (row && d.weekly) { const want = row.proj + (p.pos === 'TE' && !explicit ? 0.5 * row.rec : 0); assert.ok(Math.abs(d.weekly.proj - want) <= 0.1001, `${d.weekly.proj} ${want}`); } if (p.pos === 'TE') te++;
    } assert.ok(te > 40);
  }
  void PRESETS;
});
