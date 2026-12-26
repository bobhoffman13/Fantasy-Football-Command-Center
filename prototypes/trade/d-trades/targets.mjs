// Buy and sell targets: which of your players to sell and which of the others to ask about, with the three kinds of value apart.
//   A market today: the desk's price (FantasyCalc rank on the curve of real trades).
//   B next year: what the desk expects the player to be worth in a year (market drift plus the engine's age and pick view, as far as trusted),
//     read against the league's average drift, so 1.00 = ages like the market as a whole.
//   C your team: weekly line-up points he adds to (buy) or takes from (sell) your best line-up.
// Your own rankings count separately and only as YOUR view: measured, they did not forecast next year's price (desk trust.value = 0), so the
// desk leaves them out of B; here they are shown, and a strong difference (25%+) may make a target on its own, labelled as your view.
// A low price alone never makes a buy: a buy needs B or your
// own view behind it (sprint 3: a market discount alone does not establish undervaluation). Every cut is JUDGEMENT, not measured.
import { optimalLineup } from '../../../test/shared/js/lineup.mjs';

export const TARGET_CUTS = { label: 'JUDGEMENT', fade: 0.9, rise: 1.08, view: 0.25, starter: 1, young: 25, old: 29,
  source: 'B below 0.9 of the league average = fading, above 1.08 = rising; your view counts when your rankings price him 25% or more away from the market; a player adding 1 point a week is a starter for you. Chosen to give a short list, to be checked against the owner\'s judgement' };

// D: createTradeDesk(...). Returns { mode, sell: [row], buy: [row], note } with row = { id, name, pos, age, team, A, B, keeps, view, C, why: [text] }.
export function buySell(D, { top = 5, cuts = TARGET_CUTS } = {}) {
  const me = D.me, mode = D.profile(me).mode, mine = D.team.get(me), ids = D.active(mine).map(String);
  const total = (list) => optimalLineup(list.map((id) => D.who(id)).filter(Boolean), D.slots, (p) => D.pointsOf(p.id, me)).total, base = total(ids);
  const others = D.L.teams.filter((t) => t.rosterId !== me), all = D.L.teams.flatMap((t) => t.players.map(String));
  const priced = all.map((id) => D.worth(id)).filter((w) => w.price > 0), avg = priced.reduce((s, w) => s + w.later, 0) / Math.max(1, priced.reduce((s, w) => s + w.price, 0)) || 1;
  const row = (id, team, add) => {
    const w = D.worth(id), p = D.who(id) ?? {}, keeps = w.price > 0 ? w.later / w.price / avg : 1, own = D.opts.views?.value?.[w.key], view = own > 0 && w.price > 0 ? own / w.price - 1 : 0;
    const C = add ? total([...ids, id]) - base : ids.includes(id) ? base - total(ids.filter((x) => x !== id)) : 0;
    return { id, name: p.name ?? id, pos: p.pos ?? p.position ?? '', age: p.age ?? null, team, A: w.price, B: D.dynasty ? w.later : 0, keeps, view, C };
  };
  const pct = (x) => `${x >= 0 ? '+' : '-'}${Math.round(100 * Math.abs(x))}%`, pts = (x) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(1)}`;

  // Sell: value expected to fade faster than the market, or you rate him below the market. A starter of a contending team stays unless both signals agree.
  const sell = mine.players.map(String).map((id) => row(id, mine.name, false)).filter((r) => r.A > 0).map((r) => {
    const fade = r.keeps < cuts.fade, low = r.view <= -cuts.view, starter = r.C >= cuts.starter, why = [];
    if (fade) why.push(`B: expected to keep ${Math.round(100 * r.keeps)}% of what an average player keeps over a year${r.age >= cuts.old ? ` (age ${r.age})` : ''}.`);
    if (low) why.push(`Your view: your rankings price him ${pct(-r.view).slice(1)} below the market (your judgement; rankings were not a measured forecast of price).`);
    if (starter) why.push(`C: he adds ${pts(r.C)} points a week to your line-up${mode === 'contend' ? '; you are contending, so sell only for a starter back' : ''}.`);
    const ok = D.dynasty && (fade || low) && !(starter && mode === 'contend' && !(fade && low));
    return ok ? { ...r, why, score: (1 - r.keeps) + Math.max(0, -r.view) } : null;
  }).filter(Boolean).sort((a, b) => b.score - a.score || b.A - a.A).slice(0, top);

  // Buy: rising value or your own higher rating, and for a contending team a real line-up gain. Never the price alone.
  const buy = others.flatMap((t) => t.players.map(String).map((id) => row(id, t.name, true))).filter((r) => r.A > 0).map((r) => {
    const rise = r.keeps > cuts.rise, high = r.view >= cuts.view, helps = r.C >= cuts.starter, why = [];
    if (rise) why.push(`B: expected to keep ${Math.round(100 * r.keeps)}% of what an average player keeps over a year${r.age !== null && r.age <= cuts.young ? ` (age ${r.age})` : ''}.`);
    if (high) why.push(`Your view: your rankings price him ${pct(r.view).slice(1)} above the market (your judgement; rankings were not a measured forecast of price).`);
    if (helps) why.push(`C: he would add ${pts(r.C)} points a week to your line-up.`);
    if (D.dynasty && r.keeps < cuts.fade) why.push(`B against: he is expected to keep only ${Math.round(100 * r.keeps)}% of what an average player keeps over a year.`);
    const ok = D.dynasty ? (mode === 'contend' ? helps && (rise || high || r.keeps >= cuts.fade) : (rise || high) && (mode === 'build' ? r.keeps >= cuts.fade && (!helps || r.keeps >= 1) : true)) : helps;
    return ok ? { ...r, why, score: mode === 'contend' ? r.C : (r.keeps - 1) + Math.max(0, r.view) } : null;
  }).filter(Boolean).sort((a, b) => b.score - a.score || a.A - b.A).slice(0, top);

  const note = `For a team in ${mode === 'contend' ? 'win-now' : mode === 'build' ? 'build' : 'in-between'} mode. A is the market price today, B the expected value in a year, C weekly line-up points; they are shown side by side, never added. A buy needs B or your own ranking behind it: a low price alone is not a reason. Picks are not in these lists.`;
  return { mode, sell, buy, note, cuts };
}
