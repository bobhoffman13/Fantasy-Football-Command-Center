// Copy-paste "playoff picture" for the whole league (spec 5.4.1.f). Plain text + emoji
// only — Sleeper chat has no rich formatting — and short lines for phones.

import { TIEBREAKERS, STATUS, explain, scenarioText } from './playoffs.js';
import { formatPct } from './playoffsim.js';
import { buildInsights, scheduleText, sosTag, tiebreakPhrase, tieLine, firstRound, rec } from './playoffinsights.js';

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
// Written to get the group chat going: emoji section headers, a Game of the Week picked by
// how much it actually swings the playoff odds, spoiler alerts, and a tiebreaker watch with
// real points-for numbers. Every claim comes from the live math — nothing is a template the
// commissioner has to fill in. Flavor lines vary week to week but are stable when re-copied.

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const pick = (seed, options) => options[hash(seed) % options.length];

const STAKE_TEXT = {
  'win-in': (n) => `${n}: win and they're IN 🔒`,
  'win-in-tb': (n) => `${n}: win and they're in (if the tiebreaker holds) 🔒`,
  'lose-out': (n) => `${n}: lose and they're OUT 💀`,
};

function swingText(g, pct) {
  const part = (t, o) => (o && o.ifWinPct != null && o.ifLosePct != null && Math.abs(o.ifWinPct - o.ifLosePct) >= 3
    ? `${t.name} ${pct(o.ifWinPct)} with a W, ${pct(o.ifLosePct)} with an L` : null);
  const parts = [part(g.a, g.swingA), part(g.b, g.swingB)].filter(Boolean);
  return parts.length ? `📈 Odds swing — ${parts.join(' · ')}` : null;
}

function gameTag(g) {
  if (g.kind === 'bubble') return '🥊 bubble battle';
  if (g.kind === 'spoiler') {
    const victim = g.stakes.length ? g.stakes[0].team : null;
    return victim ? `😈 spoiler alert — can ${victim === g.a ? g.b.name : g.a.name} wreck ${victim.name}'s season?` : '😈 spoiler alert';
  }
  if (g.kind === 'bye') return '😴 bye on the line';
  return '👀 playoff implications';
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
  const seedKey = `${leagueName}|${week ?? 'final'}`;
  const A = (t) => analysis?.get(t.rosterId) || null;
  const pct = (p) => formatPct(p);
  const oddsFor = (t) => {
    const o = odds?.byRoster[t.rosterId];
    return o ? formatPct(o.playoffPct, { settled: settledOf(A(t)) }) : null;
  };
  const lines = [];
  const blank = () => { if (lines.length && lines[lines.length - 1] !== '') lines.push(''); };

  // --- header ---
  if (complete) {
    lines.push('🏁 THE REGULAR SEASON IS IN THE BOOKS 🏁');
    lines.push(leagueName || 'League');
  } else {
    lines.push(`🏆 PLAYOFF PICTURE · WEEK ${week} 🏆`);
    lines.push(leagueName || 'League');
    lines.push(`${left} week${left === 1 ? '' : 's'} left · ${spots} spots${byes ? ` · top ${byes} get a bye` : ''}`);
    if (analysis) {
      const open = spots - ranked.filter((t) => A(t)?.inClinched).length;
      lines.push('');
      lines.push(left === 1
        ? pick(seedKey, ['FINAL WEEK. No more math homework after this one. 🧮', 'One week left. Win and pray. 🙏', 'Last week of the regular season. Every. Point. Matters. 📈'])
        : pick(seedKey, [
          `${left} weeks left, ${open} spot${open === 1 ? '' : 's'} still up for grabs. Buckle up. 🎢`,
          'The math is getting real. Here’s where everybody stands. 🧮',
          '10,000 simulated seasons later, here’s the picture. 🔮',
          'Crunch time. Contenders, pretenders and spoilers — let’s sort it out. 🍿',
        ]));
    }
  }

  // --- standings ---
  blank();
  lines.push(odds && !complete ? '📊 STANDINGS (playoff odds)' : '📊 STANDINGS');
  ranked.forEach((t, i) => {
    if (i === spots) lines.push('━━━━ playoff line ━━━━');
    const a = A(t);
    const p = complete ? null : oddsFor(t);
    const crown = leaders?.has(t.rosterId) ? ' 👑' : '';
    const flag = !a ? '' : a.status === 'eliminated' ? ' 💀'
      : a.status === 'clinched_bye' && !a.hedged ? ' 😴' : a.inClinched ? ' 🔒' : '';
    lines.push(`${i + 1}. ${t.name}${crown}  ${rec(t)} · ${pf(t.pf)} PF${p ? ' · ' + p : ''}${flag}`);
  });

  if (!analysis) {
    if (unsupported) { blank(); lines.push(`(${unsupported})`); }
    return finish();
  }

  const of = (keys) => ranked.filter((t) => keys.includes(A(t)?.status));
  const label = (t) => {
    const a = A(t);
    const byeTag = a.status === 'clinched_bye' ? ` (bye${a.hedged && a.inClinched ? '*' : ''} 😴)` : '';
    const tag = byeTag || (a.divClinched ? ' (division 👑)' : '');
    return `${t.name}${tag}${a.hedged && !a.inClinched ? '*' : ''}`;
  };
  const inTeams = of(['clinched_bye', 'clinched']);
  const outTeams = of(['eliminated']);

  // --- final standings: the field and the first round ---
  if (complete) {
    blank();
    lines.push('🎟️ THE PLAYOFF FIELD');
    ranked.slice(0, spots).forEach((t, i) => lines.push(`#${i + 1} ${label(t)}`));
    const r1 = firstRound(ranked, spots, byes);
    if (r1.length) {
      blank();
      lines.push('🥊 FIRST ROUND');
      for (const [x, y, sx, sy] of r1) if (x && y) lines.push(`#${sx} ${x.name} vs #${sy} ${y.name}`);
    }
    if (outTeams.length) {
      blank();
      lines.push(`💀 MISSED THE CUT: ${outTeams.map(label).join(', ')}`);
    }
    return finish();
  }

  // --- who's settled ---
  blank();
  lines.push(inTeams.length ? `🔒 LOCKED IN: ${inTeams.map(label).join(', ')}` : '🔒 LOCKED IN: nobody yet. 👀');
  if (outTeams.length) {
    lines.push(`💀 ELIMINATED: ${outTeams.map(label).join(', ')} — ${pick(seedKey + 'out', [
      'spoiler season starts now. 😈',
      'thanks for playing. New job: ruin someone’s season.',
      'see you in the consolation bracket. 🫡',
      'nothing left to lose. Dangerous. 😈',
    ])}`);
  }

  // --- Game of the Week + the rest of this week's stakes ---
  const gotw = ins.gameOfWeek;
  if (gotw) {
    blank();
    lines.push('🔥 GAME OF THE WEEK');
    lines.push(`${gotw.a.name} (${rec(gotw.a)}) vs ${gotw.b.name} (${rec(gotw.b)})`);
    for (const st of gotw.stakes) lines.push(`• ${STAKE_TEXT[st.kind](st.team.name)}`);
    const sw = swingText(gotw, pct);
    if (sw) lines.push(sw);
    const fav = gotw.winProbA >= 0.5 ? gotw.a : gotw.b;
    const p = Math.round(100 * Math.max(gotw.winProbA, 1 - gotw.winProbA));
    lines.push(p >= 56 ? `🔮 ${fav.name} ~${p}% to win on season scoring` : '🔮 Coin flip on season scoring. Pure chaos.');
  }
  const others = ins.games.filter((g) => g !== gotw && g.kind !== 'other' && (g.leverage >= 3 || g.stakes.length)).slice(0, 4);
  if (others.length) {
    blank();
    lines.push('⚡ ALSO ON THE LINE');
    for (const g of others) {
      const st = g.stakes.map((x) => (x.kind === 'lose-out' ? `L = out for ${x.team.name}` : `W = in for ${x.team.name}`));
      lines.push(`• ${g.a.name} vs ${g.b.name} — ${gameTag(g)}${st.length ? ` (${st.join(', ')})` : ''}`);
    }
  }

  // --- what everyone needs ---
  const alive = of(['control', 'bubble', 'hunt']);
  if (alive.length) {
    blank();
    lines.push(`🎯 WHAT EVERYONE NEEDS`);
    for (const t of alive) {
      const a = A(t);
      const n = teamNeeds(a);
      const p = oddsFor(t);
      lines.push('');
      lines.push(`${STATUS[a.status].emoji} ${t.name} — #${a.seed} · ${rec(t)}${p ? ' · ' + p : ''}`);
      if (n.clinch.length) {
        lines.push('✅ Clinches this week with:');
        for (const c of n.clinch) lines.push(`• ${c}`);
      } else if (n.cantClinchNow) {
        lines.push('Can’t clinch this week.');
      }
      if (n.path) lines.push(n.clinch.length ? `Otherwise: ${lowerFirst(n.path)}` : n.path);
      if (n.elim.length) {
        lines.push('💀 Eliminated this week with:');
        for (const e of n.elim) lines.push(`• ${e}`);
      }
      const sched = scheduleText(ins, t.rosterId);
      if (sched) {
        const tag = sosTag(ins, t.rosterId);
        lines.push(`🗓️ Left: ${sched}${tag ? ` · ${tag}` : ''}`);
      }
      const note = ins.tbNote(t.rosterId);
      const tieMatters = a.hedged || a.aliveOnlyViaTB || a.pivotal?.winInTB
        || (a.scenarios?.clinch || []).some((c) => c.hedged)
        || (note && Math.abs(note.rival.wp - t.wp) <= 2 * model.gamesPerWeek);
      if (note && tieMatters) lines.push(`🧮 ${note.context === 'division' ? 'Division tiebreaker' : 'Tiebreaker'}: ${tiebreakPhrase(t, note.rival, note.detail)}`);
    }
  }

  // --- tiebreaker watch ---
  if (ins.tbWatch.length) {
    blank();
    lines.push(`🧮 TIEBREAKER WATCH (${TIEBREAKERS[tiebreaker]?.label.toLowerCase() || 'points for'})`);
    for (const w of ins.tbWatch) {
      const where = w.line === 'bye' ? 'Bye line' : w.line === 'division' ? 'Division 👑' : 'Playoff line';
      lines.push(`• ${where}: ${w.inside.name} (${rec(w.inside)}) vs ${w.outside.name} (${rec(w.outside)}) — ${tieLine(w.inside, w.outside, w.detail)}`);
    }
    lines.push(pick(seedKey + 'tb', [
      'Every point counts — set those lineups. 👀',
      'Don’t leave points on your bench. This might come down to decimals. 📈',
      'Points-for could decide this. No resting starters. 😤',
    ]));
  }

  if ([...analysis.values()].some((a) => a.hedged)) { blank(); lines.push('* if tiebreakers hold'); }
  return finish();

  function finish() {
    if (leaders?.size) {
      blank();
      lines.push(`👑 = division leader · ${divisionMode === 'top' ? 'division winners get the top seeds' : 'division winners are guaranteed a spot'}`);
    }
    if (analysis && model.median && !complete) {
      blank();
      lines.push('Median league: “Win”/“Loss” above = the head-to-head game; scenarios hold no matter how the median games go.');
    }
    blank();
    const foot = [`Tiebreaker: ${TIEBREAKERS[tiebreaker]?.label.toLowerCase() || 'points for'}`];
    if (odds && !complete) foot.push(`odds from ${odds.iterations.toLocaleString('en-US')} sims`);
    lines.push(foot.join(' · '));
    return lines.join('\n');
  }
}

function lowerFirst(s) {
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}
