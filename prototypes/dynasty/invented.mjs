// The invented leagues (leagues.mjs) opened with the shared GM code (analysis.mjs, opportunities.mjs). Only the standalone prototype page, its tests and its reports
// import this; the app never does, so no invented wording or data reaches a real league.
import { buildTradeLab } from '../../js/lib/tradelab.js';
import { buySell } from '../trade/d-trades/targets.mjs';
import { openContext, evaluateOffer, senderCheck, SIMS } from './analysis.mjs';
import { incomingFor, verdictOf, headingOf, KEEP } from './opportunities.mjs';
import { buildLeague, pickRows, TEAM_TYPES } from './leagues.mjs';

export { TEAM_TYPES };
// The engine's texts name the real price list; here every price is invented, so the name is never used for them.
export const invented = (t) => String(t).replace(/FantasyCalc's own/g, "the real list's own").replace(/FantasyCalc values/g, 'Invented price-list values').replace(/FantasyCalc/g, 'the invented price list');
const WORDS = { priceList: "this prototype's invented price list" };
const sources = new Map();
export function clearCaches() { sources.clear(); }
function sourceOf(key, params) {
  let s = sources.get(key); if (s) return s;
  const made = buildLeague(key, { me: 1, curves: params.ppg }), built = new Map();
  const forTeam = (me) => { let b = built.get(me); if (!b) { b = buildTradeLab(buildLeague(key, { me, curves: params.ppg }).input); if (!b.ok) throw new Error(b.reason); built.set(me, b); } return b; };
  s = { key, params, rows: pickRows(key), forTeam, desks: new Map(), words: WORDS, scrub: invented, teamTypes: made.teamTypes, spec: made.spec }; sources.set(key, s); return s;
}
// key: 'sf-tep' | 'oneqb'. The rest: see openContext.
export const openLeague = (key, { me = 1, params, direction = null, scenario = null, sims = SIMS } = {}) => openContext(sourceOf(key, params), { me, direction, scenario, sims });

// How the label changes the recommendations: the same buy and sell search under win-now and under build mode, side by side.
export function compareModes(key, me, params, opts = {}) {
  const out = {};
  for (const mode of ['contend', 'build']) { const ctx = openLeague(key, { me, params, direction: opts.direction ?? null, scenario: mode }), bs = buySell(ctx.D, { top: 3 }); out[mode] = { mode, effects: ctx.dir.effects, sell: bs.sell.map((r) => ({ name: r.name, pos: r.pos, age: r.age })), buy: bs.buy.map((r) => ({ name: r.name, pos: r.pos, age: r.age, team: r.team })), note: bs.note }; }
  return out;
}

// ---------------------------------------------------------------- scenarios: realistic offers of each of the four decisions
const breathe = () => new Promise((r) => setTimeout(r, 0));
const WANT = { accept: 'Accept', counter: 'Counter', hold: 'Hold', reject: 'Reject' };
/**
 * A deterministic search through the invented leagues for `per` realistic examples of each decision. Offers come from the other managers' own searches (incomingFor); every
 * answer is the engine's (evaluateOffer). The decision for a "no" is hold when the engine says it flips under your other direction or across the measured range of what lasts; otherwise reject.
 * `onProgress` is optional. Returns { list: [{ decision, league, me, partner, evaluation, ctx }], missing: [decision] }.
 */
export async function findScenarios(params, { per = 2, leagues = [['sf-tep', 12], ['oneqb', 10]], sims, onProgress = null } = {}) {
  const got = { accept: [], counter: [], hold: [], reject: [] }, full = () => Object.values(got).every((l) => l.length >= per);
  outer: for (const [key, n] of leagues) for (let me = 1; me <= n; me++) {
    await breathe(); const ctx = openLeague(key, { me, params, ...(sims ? { sims } : {}) }); onProgress?.(`${key} team ${me}`);
    for (const x of await incomingFor(ctx, { perSender: 3 })) {
      // the README's sender check first (cheap): an offer its sender would hardly send is not a realistic example, so it is not even answered
      if (!senderCheck(ctx, { partner: x.partner, give: x.give, get: x.get, plaus: ctx.D.plausibility(ctx.D.evaluate(x.from.trade, { method: 'linear' })[x.partner]) }).ok) continue;
      const shallow = await evaluateOffer(ctx, { partner: x.partner, give: x.give, get: x.get }, { deep: false }), first = shallow.say === 'take' ? 'accept' : shallow.say === 'ask' || shallow.say === 'change' ? 'counter' : shallow.say === 'no' ? 'no' : null;
      if (!first || !shallow.sender?.ok) continue;
      const want = first === 'no' ? null : first; if (want && got[want].length >= per) continue;
      if (got[want ?? 'hold'].length >= per && got.reject.length >= per && first === 'no') continue;
      if ([...Object.values(got).flat()].some((s) => s.league === key && s.me === me && s.partner === x.partner)) continue; // one example per pair of teams
      if (first === 'no' && got.counter.length >= per && got.reject.length >= per) { // only a hold can still be used: look for a flip first, without the one-change search
        const pre = await evaluateOffer(ctx, { partner: x.partner, give: x.give, get: x.get }, { search: false }); if (verdictOf(pre) !== 'hold') continue; }
      const ev = await evaluateOffer(ctx, { partner: x.partner, give: x.give, get: x.get }), d = verdictOf(ev);
      if (got[d] && got[d].length < per) got[d].push({ decision: d, league: key, me, partner: x.partner, evaluation: ev, ctx });
      if (full()) break outer;
    }
  }
  return { list: ['accept', 'reject', 'hold', 'counter'].flatMap((d) => got[d]), missing: Object.entries(got).filter(([, l]) => l.length < per).map(([d]) => d), WANT, KEEP, headingOf };
}
