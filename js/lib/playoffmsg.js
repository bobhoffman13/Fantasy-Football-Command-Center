// Copy-paste "playoff picture" for the whole league (spec 5.4.1.f). Plain text + emoji
// only — Sleeper chat has no rich formatting — and short lines for phones.

import { explain, scenarioText } from './playoffs.js';
import { formatPct } from './playoffsim.js';
import { buildInsights, firstRound, rec, tieWinner } from './playoffinsights.js';

const MAX_SCENARIOS = 4;

const pf = (n) => n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function settledOf(a) {
  if (!a) return null;
  if (a.inClinched) return 'in';
  if (a.status === 'eliminated') return 'out';
  return null;
}

function capped(list) {
  const shown = list.slice(0, MAX_SCENARIOS).map(scenarioText);
  if (list.length > MAX_SCENARIOS) shown.push(`…or ${list.length - MAX_SCENARIOS} other combination${list.length - MAX_SCENARIOS === 1 ? '' : 's'}`);
  return shown;
}

// Structured "what this team needs" — shared by the message and the in-app view.
// Returns null for teams that are already settled (clinched / eliminated / final).
export function teamNeeds(a, { you = false } = {}) {
  if (!a || a.final || !['control', 'bubble', 'hunt'].includes(a.status)) return null;
  const sc = a.scenarios;
  const week = sc?.week;
  const clinch = sc ? capped(sc.clinch) : [];
  const elim = sc ? capped(sc.elim) : [];
  const lastWeek = a.weeksLeft === 1;

  let path = null;
  if (a.status === 'control') {
    // "Win this week and you're in" is already the first clinch scenario.
    if (a.winNext > 1) path = explain(a, { you });
  } else if (!(lastWeek && clinch.length)) {
    path = explain(a, { you });
  }
  return {
    week,
    clinch,
    elim,
    cantClinchNow: Boolean(sc) && !clinch.length,
    path,
  };
}

// --- the league update ----------------------------------------------------------------
//
// Short enough that people actually read it in the group chat: who's in, who's fighting
// (with odds and the one thing they need), who's out, the game that matters most, and how
// the eliminated teams can play spoiler. The full breakdown stays in the app.

const MAX_SPOILERS = 4;

// The one thing a bubble team needs, in a few words.
function shortNeed(a) {
  if (a.status === 'control') {
    const what = a.winNext === 1 ? 'win & in' : a.winNext >= a.weeksLeft ? 'win out & in' : `win next ${a.winNext} & in`;
    return `${what}${a.hedged ? '*' : ''}`;
  }
  return a.pivotal?.loseOut ? 'needs help · loss = out' : 'needs help';
}

const LONG_SHOT = 5; // % — below this, a team goes on the one-line long-shot list

// Eliminated teams that can still wreck someone: this week first (with the real damage
// from the simulation), then later weeks.
function spoilers({ model, analysis, odds, ins, pct }) {
  const A = (id) => analysis.get(id);
  const out = [];
  for (const g of ins.games) {
    if (g.kind !== 'spoiler') continue;
    const [spoiler, victim] = A(g.a.rosterId)?.status === 'eliminated' ? [g.a, g.b] : [g.b, g.a];
    const o = odds?.byRoster[victim.rosterId];
    const hit = A(victim.rosterId)?.pivotal?.loseOut
      ? `can end ${victim.name}’s season 💀`
      : o?.ifLosePct != null && o?.playoffPct - o.ifLosePct >= 2 ? `can drop ${victim.name} to ${pct(o.ifLosePct)}` : `can wreck ${victim.name}`;
    out.push({ swing: o ? o.playoffPct - (o.ifLosePct ?? o.playoffPct) : 0, text: `This week · ${spoiler.name} ${hit}` });
  }
  out.sort((x, y) => y.swing - x.swing);
  const later = [];
  for (const g of model.schedule) {
    if (g.week === ins.week) continue;
    const sa = A(g.a)?.status;
    const sb = A(g.b)?.status;
    const alive = (st) => ['control', 'bubble', 'hunt'].includes(st);
    let spoiler = null;
    let victim = null;
    if (sa === 'eliminated' && alive(sb)) { spoiler = g.a; victim = g.b; }
    else if (sb === 'eliminated' && alive(sa)) { spoiler = g.b; victim = g.a; }
    if (!spoiler) continue;
    const name = (id) => model.teams.find((t) => t.rosterId === id).name;
    const o = odds?.byRoster[victim];
    const p = o?.playoffPct ?? 50;
    later.push({ closeness: Math.abs(p - 50), week: g.week,
      text: `Wk ${g.week} · ${name(spoiler)} can wreck ${name(victim)}${o ? ` (${pct(p)})` : ''}` });
  }
  later.sort((x, y) => x.closeness - y.closeness || x.week - y.week); // real contenders first
  return [...out, ...later].slice(0, MAX_SPOILERS).map((x) => x.text);
}

// ranked: teams in seed order. analysis: Map<rosterId, analysis> | null. odds: sim result | null.
export function buildLeagueUpdate({
  leagueName, model, ranked, analysis, odds, tiebreaker,
  divisionMode = 'top', leaders = null, unsupported = null, insights = null,
}) {
  const { spots, byes, complete, remainingWeeks } = model;
  const week = remainingWeeks[0];
  const left = remainingWeeks.length;
  const ins = insights || buildInsights({ model, ranked, analysis, odds, tiebreaker });
  const A = (t) => analysis?.get(t.rosterId) || null;
  const pct = (p) => formatPct(p);
  const oddsFor = (t) => {
    const o = odds?.byRoster[t.rosterId];
    return o ? formatPct(o.playoffPct, { settled: settledOf(A(t)) }) : null;
  };
  const crown = (t) => (leaders?.has(t.rosterId) ? ' 👑' : '');
  const lines = [];

  // --- final standings ---
  if (complete) {
    lines.push(`🏁 FINAL STANDINGS · ${leagueName || 'League'}`);
    lines.push('');
    lines.push(`🎟️ IN: ${ranked.slice(0, spots).map((t, i) => `#${i + 1} ${t.name}${i < byes ? ' 😴' : ''}`).join(', ')}`);
    const r1 = firstRound(ranked, spots, byes).filter(([x, y]) => x && y);
    if (r1.length) lines.push(`🥊 ROUND 1: ${r1.map(([x, y, sx, sy]) => `#${sx} ${x.name} vs #${sy} ${y.name}`).join(' · ')}`);
    const outT = ranked.slice(spots);
    if (outT.length) lines.push(`💀 OUT: ${outT.map((t) => t.name).join(', ')}`);
    return lines.join('\n');
  }

  lines.push(`🏆 WEEK ${week} PLAYOFF PICTURE`);
  lines.push(`${leagueName || 'League'} · ${left} week${left === 1 ? '' : 's'} left · top ${spots} in${byes ? `, top ${byes} bye` : ''}`);

  // --- no exact math available: just the odds ---
  if (!analysis) {
    lines.push('');
    ranked.forEach((t, i) => {
      if (i === spots) lines.push('— playoff line —');
      const p = oddsFor(t);
      lines.push(`${i + 1}. ${t.name}${crown(t)} (${rec(t)})${p ? ' ' + p : ''}`);
    });
    return lines.join('\n');
  }

  const of = (keys) => ranked.filter((t) => keys.includes(A(t)?.status));
  const inTeams = of(['clinched_bye', 'clinched']);
  const alive = of(['control', 'bubble', 'hunt']);
  const outTeams = of(['eliminated']);
  const hedgedIn = inTeams.some((t) => A(t).hedged && !A(t).inClinched)
    || alive.some((t) => A(t).status === 'control' && A(t).hedged);
  let hedgedNote = hedgedIn;

  lines.push('');
  if (inTeams.length) {
    lines.push(`🔒 IN: ${inTeams.map((t) => `${t.name}${crown(t)}${A(t).status === 'clinched_bye' && !A(t).hedged ? ' 😴' : ''}${A(t).hedged && !A(t).inClinched ? '*' : ''}`).join(', ')}`);
  }
  const oddsOf = (t) => odds?.byRoster[t.rosterId]?.playoffPct ?? null;
  const longShot = (t) => A(t).status === 'hunt' && oddsOf(t) != null && oddsOf(t) < LONG_SHOT;
  const bubble = alive.filter((t) => !longShot(t));
  if (odds) bubble.sort((x, y) => oddsOf(y) - oddsOf(x));
  const longShots = alive.filter(longShot);
  if (bubble.length) {
    lines.push('🫧 BUBBLE');
    for (const t of bubble) {
      const p = oddsFor(t);
      lines.push(`• ${t.name}${crown(t)} (${rec(t)})${p ? ' ' + p : ''} · ${shortNeed(A(t))}`);
    }
  }
  if (longShots.length) lines.push(`🙏 LONG SHOTS: ${longShots.map((t) => `${t.name} ${oddsFor(t)}`).join(', ')}`);
  if (outTeams.length) lines.push(`💀 OUT: ${outTeams.map((t) => t.name).join(', ')}`);

  // --- the game that matters most ---
  const g = ins.gameOfWeek;
  if (g) {
    lines.push('');
    lines.push(`🔥 GAME OF THE WEEK: ${g.a.name} vs ${g.b.name}`);
    const stake = g.stakes.map((st) => (st.kind === 'lose-out' ? `loss = out for ${st.team.name}`
      : `win & in for ${st.team.name}${st.kind === 'win-in-tb' ? '*' : ''}`));
    if (g.stakes.some((st) => st.kind === 'win-in-tb')) hedgedNote = true;
    if (stake.length) {
      lines.push(stake.join(' · ').replace(/^./, (c) => c.toUpperCase()));
    } else {
      const sides = [[g.a, g.swingA], [g.b, g.swingB]]
        .filter(([, o]) => o && o.ifWinPct != null && o.ifLosePct != null)
        .sort(([, x], [, y]) => (y.ifWinPct - y.ifLosePct) - (x.ifWinPct - x.ifLosePct));
      if (sides.length) {
        const [t, o] = sides[0];
        lines.push(`${t.name}: ${pct(o.ifWinPct)} with a W, ${pct(o.ifLosePct)} with an L`);
      }
    }
  }

  // --- spoilers ---
  const sp = spoilers({ model, analysis, odds, ins, pct });
  if (sp.length) {
    lines.push('');
    lines.push('😈 SPOILER WATCH');
    for (const x of sp) lines.push(`• ${x}`);
  }

  // --- one line on the tiebreaker at the playoff line, only when it's live ---
  const tb = ins.tbWatch.find((w) => w.line === 'playoff');
  if (tb && alive.some((t) => t.rosterId === tb.inside.rosterId || t.rosterId === tb.outside.rosterId)) {
    const w = tieWinner(tb.inside, tb.outside, tb.detail);
    if (w && tb.detail.kind === 'pf') {
      lines.push('');
      lines.push(`🧮 Tie at the line goes to ${w.name} (+${Math.abs(tb.detail.gap).toFixed(0)} PF)`);
    }
  }

  const notes = [];
  if (hedgedNote) notes.push('* if the tiebreaker holds');
  if (model.median && alive.some((t) => A(t).status === 'control')) notes.push('win = win both games (H2H + median)');
  if (leaders?.size) notes.push(`👑 division leader${divisionMode === 'top' ? ' (top seed)' : ''}`);
  if (notes.length) { lines.push(''); lines.push(notes.join(' · ')); }
  return lines.join('\n');
}
