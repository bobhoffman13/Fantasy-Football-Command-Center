// The page: draws what analysis.mjs computes. No network access except reading this repository's own static files (the engine parameters).
import { loadParams } from './params.mjs';
import { chanceWords, pointsGap, setPickFactors, pickFactors, DEFAULT_FACTORS, teamView, targetsView, evaluateOffer, rosterRows, picksOf, teamList, typeSignals, LABELS, modeWords, nameOf, playerName } from './analysis.mjs';
import { openLeague, compareModes, findScenarios, TEAM_TYPES } from './invented.mjs';
import { SCENARIOS, runScenario, runInbox } from './scenarios.mjs';
import { LEAGUE_SPECS, LEAGUE_KEYS, INVENTED } from './leagues.mjs';
import { opportunitiesFor, glance, shortfallOf, VERDICTS, VALUE_WORDS, SCALES, headingOf } from './opportunities.mjs';
import * as desk from '../trade/d-trades/desk.mjs';

const $ = (s) => document.querySelector(s), main = $('#main'), nav = $('#nav');
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const whole = (x) => Math.round(x).toLocaleString('en-US'), signed = (x, d = 1) => `${x >= 0 ? '+' : '-'}${Math.abs(x).toFixed(d)}`, pct = (x) => `${Math.round(100 * x)}%`;
const money = (x) => `${x >= 0 ? '+' : '-'}${whole(Math.abs(x))}`;
const tick = () => new Promise((r) => setTimeout(r, 20));
const ul = (l) => (l.length ? `<ul>${l.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : '');

const svg = (d) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
const ICONS = {
  teams: svg('<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'),
  team: svg('<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/>'),
  moves: svg('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>'),
  scenarios: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9.5v5l4.5-2.5z"/>'),
  offers: svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>'),
  more: svg('<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'),
};
const VIEWS = [['teams', 'League'], ['team', 'My team'], ['moves', 'Moves'], ['scenarios', 'Scenarios'], ['offers', 'Offers'], ['more', 'More']];
const S = { league: 'sf-tep', me: 1, view: 'teams', direction: null, scenario: null, offer: null, compare: null, build: { partner: null, give: new Set(), get: new Set() }, buildResult: null, inbox: null, targets: null, hard: {}, params: null, moves: null, scen: null, glance: null };
const stateKey = () => `${S.league}|${S.me}|${S.direction}|${S.scenario}`;
let ctxCache = { key: null, ctx: null };
function ctx() { const k = stateKey(); if (ctxCache.key !== k) ctxCache = { key: k, ctx: openLeague(S.league, { me: S.me, params: S.params, direction: S.direction, scenario: S.scenario }) }; return ctxCache.ctx; }

// ---------------------------------------------------------------- shell
function drawNav() { nav.innerHTML = VIEWS.map(([id, name]) => `<button data-view="${id}" ${S.view === id ? 'aria-current="page"' : ''}><b aria-hidden="true">${ICONS[id]}</b>${name}</button>`).join(''); }
function drawWho() { const c = ctx(); $('#who').textContent = `${LEAGUE_SPECS[S.league].short} · you are ${nameOf(c, S.me)} · ${c.dir.label}${c.dir.border?.label.borderline ? ` (borderline: ${c.dir.border.label.between.join(' / ')})` : ''}${c.scenario ? ` (what-if: ${modeWords(c.scenario)})` : ''}`; }
async function go(view, { scroll = null } = {}) { S.view = view; drawNav(); main.innerHTML = '<p class="spin" role="status">Working with the engine...</p>'; await tick(); try { await VIEW[view](); } catch (e) { main.innerHTML = `<div class="card"><h2>Something went wrong</h2><p class="warnbox">${esc(e.message)}</p></div>`; console.error(e); } drawWho(); const target = scroll && document.getElementById(scroll); if (target) { target.scrollIntoView({ block: 'start' }); target.focus({ preventScroll: true }); } else { main.focus({ preventScroll: true }); window.scrollTo(0, 0); } }

// ---------------------------------------------------------------- pieces
const three = (v) => `<div class="three">
  <div><b>A. Market price today</b><span>${v ? `${whole(v.market.give)} out / ${whole(v.market.get)} in` : '-'}</span><br><small>${SCALES.engine}</small></div>
  <div><b>B. Next-year value your desk counts</b><span>${v?.nextYear ? money(v.nextYear.net) : '-'}</span><br><small>${v?.nextYear && Math.abs(v.nextYear.full - v.nextYear.net) > 0.5 ? `60% of ${money(v.nextYear.full)} in full (a gain in an offer)` : 'in full'}</small></div>
  <div><b>C. Value for your team</b><span>${v ? `${signed(v.yours.points)} pts/wk` : '-'}</span><br><small>${esc(v?.yours?.mode ?? '')}</small></div></div>`;
const confTag = (c) => `<span class="tag ${c.level === 'low' ? 'bad' : c.level === 'medium' ? 'warn' : 'good'}">confidence: ${esc(c.level)}</span>`;
function sixAnswers(a, say) {
  const sec = (title, body, open = false) => `<details ${open ? 'open' : ''}><summary>${title}</summary>${body}</details>`;
  return `<div class="say ${esc(say)}">${esc(a.do)}</div>
  ${sec('Why?', ul(a.why), true)}${sec('Why would the other manager agree?', ul(a.theyAgree))}${sec('What am I giving up?', ul(a.givingUp))}${sec('What could change this?', ul(a.couldChange))}${sec(`How confident should I be? ${confTag(a.confidence)}`, `<p>${esc(a.confidence.text)}</p>${a.confidence.parts?.length > 1 ? ul(a.confidence.parts.map((p) => `${p.level}: ${p.text}`)) : ''}`, true)}`;
}
function lineupTable(rows) {
  return `<table><thead><tr><th>Slot</th><th>Before</th><th>After</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.slot.replace('SUPER_FLEX', 'SFLEX'))}</td><td>${esc(r.before.name)} <span class="muted">${r.before.ppg.toFixed(1)}</span></td><td>${r.changed ? '<b>' : ''}${esc(r.after.name)} <span class="muted">${r.after.ppg.toFixed(1)}</span>${r.changed ? '</b>' : ''}</td></tr>`).join('')}</tbody></table>`;
}
function handSteps(ev) {
  const who = esc(ev.partnerName), give = ev.give.map(esc).join(', '), get = ev.get.map(esc).join(', ');
  const t = { take: `In Sleeper open the offer in your Trades tab and tap Accept. (They would send ${get}; you would send ${give}.)`, ask: `In Sleeper tap Counter on their offer and ask for the better version below. If they refuse, accept the original.`, change: `In Sleeper tap Counter on their offer and send the counteroffer below. Do not tap Accept.`, no: ev.columns?.counter?.fromSearch ? 'In Sleeper tap Counter on their offer and send the changed offer below. Do not tap Accept.' : 'In Sleeper decline the offer, or leave it unanswered.', impossible: 'This cannot be sent: Sleeper would refuse it.' }[ev.shown ?? ev.say];
  return `<div class="hand"><b>By hand in Sleeper (review only, this page sends nothing):</b><br>${t}<br><span class="muted">Partner: ${who}.</span></div>`;
}
const partnerCard = (pv) => `<div class="card partner"><h3>${esc(pv.name)} <span class="tag ${pv.mode === 'contend' ? 'good' : pv.mode === 'build' ? 'warn' : ''}">${esc(pv.label)}</span></h3><p class="muted">${esc(modeWords(pv.mode))}: ${esc(pv.text)}</p>${ul(pv.reasons.slice(1))}</div>`;
function evaluationHtml(ev) {
  if (ev.say === 'impossible') return `<div class="say impossible">${esc(ev.do)}</div>${ul(ev.lines)}`;
  const c = ev.columns, cols = [['Hold', c.hold, 'hold'], ['Accept', c.accept, 'accept'], ...(c.counter ? [['Counter', c.counter, 'counter']] : [])];
  const cell = (col, f) => `<td>${f(col)}</td>`;
  const table = `<table><thead><tr><th></th>${cols.map((x) => `<th>${x[0]}</th>`).join('')}</tr></thead><tbody>
    <tr><th>Line-up points a week</th>${cols.map((x) => cell(x[1], (v) => (x[2] === 'hold' ? '0.0' : signed(v.points)))).join('')}</tr>
    <tr><th>Title chance (season simulation)</th>${cols.map((x) => cell(x[1], (v) => (x[2] === 'hold' ? chanceWords(v.title, ev.title.beforeNoise) : pct(v.title)))).join('')}</tr>
    <tr><th>Next-year value in full</th>${cols.map((x) => cell(x[1], (v) => (x[2] === 'hold' ? '0' : money(v.nextYear)))).join('')}</tr>
    <tr><th>Next-year value your desk counts</th>${cols.map((x) => cell(x[1], (v) => (x[2] === 'hold' ? '0' : money(v.later)))).join('')}</tr>
    <tr><th>Price: you send / get (${SCALES.engine})</th>${cols.map((x) => cell(x[1], (v) => (x[2] === 'hold' ? '-' : `${whole(v.marketGive)} / ${whole(v.marketGet)}`))).join('')}</tr>
    <tr><th>Forced cuts</th>${cols.map((x) => cell(x[1], (v) => (x[2] === 'hold' ? 'none' : v.cuts.length ? esc(v.cuts.join(', ')) : 'none'))).join('')}</tr></tbody></table>
    <p class="muted">Title chance: ${esc(ev.title.text)}. Your desk counts 60% of a next-year gain in an offer it receives (offers from others deliver less than they promise); a counter's next-year value counts in full.</p>`;
  const ch = ev.change;
  return `<div class="card" id="answer" tabindex="-1"><h3>${esc(ev.partnerName)} offers</h3><p><b>You send:</b> ${ev.give.map(esc).join(', ')}<br><b>You get:</b> ${ev.get.map(esc).join(', ')}</p>
  ${three(ev.values)}${sixAnswers(ev.answers, ev.shown ?? ev.say)}</div>
  <div class="card"><h3>Hold, accept or counter</h3>${table}${c.counter ? `<p class="muted">Counter: send ${c.counter.give.map(esc).join(', ')}; get ${c.counter.get.map(esc).join(', ')}.${c.counter.settle ? ' A last-word version also exists (see the engine text).' : ''}${c.counter.fromSearch ? ' Found by the one-change search below; the engine\'s own two-step counter search did not reach it.' : ''}</p>` : '<p class="muted">The engine found no better version one or two pieces away, so there is no counter column.</p>'}</div>
  <div class="card"><h3>Line-up before and after accepting</h3>${lineupTable(ch.rows)}<p class="muted">Line-up ${ch.legal ? 'stays legal' : '<b>is not legal</b>'}; active players after: ${ch.activeAfter} of ${ch.limit}.</p>
  ${ch.cuts.length ? `<p><b>Cuts the trade forces:</b> ${ch.cuts.map((x) => `${esc(x.name)} (worth ${whole(x.price)})`).join(', ')}</p>` : '<p>No forced cuts.</p>'}${ch.taxi.length ? `<p>Taxi squad moves instead of cutting: ${ch.taxi.map(esc).join(', ')}</p>` : ''}${ch.reserve.length ? `<p>Injured reserve: ${ch.reserve.map(esc).join(', ')}</p>` : ''}${ch.pickups.length ? `<p>Free spot filled by a pickup: ${ch.pickups.map(esc).join(', ')}</p>` : ''}</div>
  ${c.counter?.change && !c.counter.fromSearch ? `<div class="card"><h3>Line-up if you send the counter and they accept</h3>${lineupTable(c.counter.change.rows)}</div>` : ''}
  ${partnerCard(ev.partnerView)}
  <div class="card">${handSteps(ev)}<details><summary>The engine's own words</summary>${ul(ev.lines)}</details></div>`;
}

// ---------------------------------------------------------------- views
const VIEW = {
  async teams() {
    const c = ctx(), list = teamList(c), picked = $('#leagueSel');
    main.innerHTML = `<div class="card"><h2>Leagues and teams</h2>
      <p class="muted">${esc(INVENTED)}</p>
      <label>League <select id="leagueSel">${LEAGUE_KEYS.map((k) => `<option value="${k}" ${k === S.league ? 'selected' : ''}>${esc(LEAGUE_SPECS[k].name)} (${esc(LEAGUE_SPECS[k].short)})</option>`).join('')}</select></label></div>
      <div class="card"><p class="muted">Every team at a glance: contend, retool or rebuild with the engine's reason, then the window, where it is strong or weak, who is aging, and its draft capital. Tap a team to play as it.</p></div>
      <div class="list">${(S.glance = S.glance?.key === `${S.league}|${S.me}` ? S.glance : { key: `${S.league}|${S.me}`, rows: glance(c) }).rows.map((t) => `<button class="item" data-me="${t.id}" ${t.id === S.me ? 'aria-current="true"' : ''}><b>${esc(t.name)}</b> <span class="muted">${t.record.wins}-${t.record.losses}</span> <span class="tag ${t.group === 'Contend' ? 'good' : t.group === 'Rebuild' ? 'warn' : ''}">${esc(t.group)}</span>${t.border.any ? ' <span class="tag warn">borderline</span>' : ''}<br><span class="muted">${esc(t.reason)}</span>${t.border.any ? `<br><span class="muted">${esc([t.border.label.text, t.border.mode.text].filter(Boolean).join(' '))}</span>` : ''}<br><b>Window:</b> ${esc(t.window.state)}. <b>Strong:</b> ${esc(t.strengths.join(', ') || 'none')}. <b>Weak:</b> ${esc(t.weaknesses.join(', ') || 'none')}.<br><b>Risks:</b> ${esc([t.aging.length ? `aging ${t.aging.join(', ')}` : '', t.thin.length ? `thin at ${t.thin.join(', ')}` : '', t.old.length ? `old at ${t.old.join(', ')}` : ''].filter(Boolean).join('; ') || 'none flagged')}.<br><b>Picks:</b> ${t.capital.count} (${t.capital.firsts} firsts), ${ordinal(t.capital.rank)} of ${t.capital.of}, ${esc(t.capital.state)}.</button>`).join('')}</div>`;
    void picked;
  },

  async team() {
    const c = ctx(), v = teamView(c), d = v.direction, sig = v.sig;
    const labelOpts = ['', ...Object.keys(LABELS)].map((k) => `<option value="${esc(k)}" ${(S.direction ?? '') === k ? 'selected' : ''}>${k ? esc(k) : `Engine's reading (${esc(d.auto)})`}</option>`).join('');
    const cmp = S.compare ? `<table><thead><tr><th></th><th>If you win now</th><th>If you build</th></tr></thead><tbody><tr><th>May cost</th><td>${esc(S.compare.contend.effects[0])}</td><td>${esc(S.compare.build.effects[1])}</td></tr><tr><th>Sell candidates</th><td>${esc(S.compare.contend.sell.map((x) => `${x.name} (${x.pos}, ${x.age ? Math.floor(x.age) : '?'})`).join(', ') || 'none')}</td><td>${esc(S.compare.build.sell.map((x) => `${x.name} (${x.pos}, ${x.age ? Math.floor(x.age) : '?'})`).join(', ') || 'none')}</td></tr><tr><th>Buy candidates</th><td>${esc(S.compare.contend.buy.map((x) => `${x.name} (${x.pos}, ${x.age ? Math.floor(x.age) : '?'})`).join(', ') || 'none')}</td><td>${esc(S.compare.build.buy.map((x) => `${x.name} (${x.pos}, ${x.age ? Math.floor(x.age) : '?'})`).join(', ') || 'none')}</td></tr></tbody></table>` : '';
    const p = v.picks;
    main.innerHTML = `<div class="card"><h2>${esc(v.name)}</h2><p class="muted">${v.record.wins}-${v.record.losses} · intended type: ${esc(TEAM_TYPES[v.type].label)} · title chance ${chanceWords(v.lineup.title, d.border?.titleNoise)} · playoffs ${chanceWords(v.lineup.playoffs, d.border?.playoffsNoise)}</p><p class="muted">Ranges: two standard errors of the season simulation (${c.sims} runs).</p></div>
    <div class="card"><h3>Strategic direction: <span class="tag ${d.mode === 'contend' ? 'good' : d.mode === 'build' ? 'warn' : ''}">${esc(d.label)}</span></h3>
      <p>${esc(d.text)}. ${d.overridden ? `<b>You chose this</b> (the engine reads you as "${esc(d.auto)}").` : 'This is the engine\'s own reading.'}</p>${ul(d.why)}${d.border?.any ? `<p class="warnbox">${esc([d.border.label.text, d.border.mode.text].filter(Boolean).join(' '))}</p>` : ''}
      <label>Your direction <select id="dirSel">${labelOpts}</select></label>
      <h3>What if you were...</h3><div class="seg" role="group" aria-label="What-if"><button data-scn="" aria-pressed="${!S.scenario}">As you are</button><button data-scn="contend" aria-pressed="${S.scenario === 'contend'}">Contending</button><button data-scn="build" aria-pressed="${S.scenario === 'build'}">Rebuilding</button></div>
      <p class="muted">How the direction changes the advice (the engine's own limits for ${esc(modeWords(d.mode))}):</p>${ul(d.effects)}
      <button class="btn alt" id="cmpBtn">Show what changes between win-now and build</button>${cmp}</div>
    <div class="card"><h3>Competitive window: <span class="tag">${esc(v.window.state)}</span></h3><p>${esc(v.window.text)}</p><p class="muted">Judgement of this prototype, from the engine's title chance (${sig.titleTimes.toFixed(1)} times an average team), average age ${sig.age?.toFixed(1)} and its rank for next-year value (${sig.laterRank} of ${sig.teams}).</p></div>
    <div class="card"><h3>Position by position, against the league</h3><table><thead><tr><th>Pos</th><th>Rank</th><th class="n">Pts/wk</th><th>Notes</th></tr></thead><tbody>${v.positions.map((x) => `<tr><td><b>${x.pos}</b></td><td><span class="tag ${x.tag === 'strength' ? 'good' : x.tag === 'weakness' ? 'bad' : ''}">${x.rank} of ${x.of}</span></td><td class="n">${x.points.toFixed(1)}</td><td>${x.notes.length ? esc(x.notes.join('; ')) : x.tag === 'strength' ? 'strong' : 'no problem'}</td></tr>`).join('')}</tbody></table><p class="muted">Starters counted: ${esc(Object.entries(v.positions).map(([, x]) => `${x.pos} ${x.need}`).join(', '))} (flex slots shared out, judgement).</p></div>
    <div class="card"><h3>Who loses value soon</h3>${v.aging.length ? `<table><thead><tr><th>Player</th><th class="n">Age</th><th class="n">Price now (${SCALES.engine})</th><th class="n">In a year</th></tr></thead><tbody>${v.aging.map((a) => `<tr><td>${esc(a.name)} <span class="muted">${a.pos}</span></td><td class="n">${Math.floor(a.age)}</td><td class="n">${whole(a.now)}</td><td class="n">${whole(a.later / v.avgDrift)}</td></tr>`).join('')}</tbody></table><p class="muted">"In a year" is the engine's expected value read against the league's average drift (the same ratio the buy and sell lists use). The market price today is not a promise.</p>` : '<p>Nobody important is expected to lose value faster than the league average.</p>'}</div>
    <div class="card"><h3>Starting line-up and bench</h3><p>Line-up: <b>${v.lineup.rank}${suffix(v.lineup.rank)} of ${v.lineup.of}</b> (${v.lineup.total.toFixed(1)} points a week). Bench depth: <b>${v.lineup.benchRank}${suffix(v.lineup.benchRank)} of ${v.lineup.of}</b>. Roster: ${v.lineup.active} of ${v.lineup.rosterLimit} active, ${v.lineup.taxi} taxi, ${v.lineup.ir} injured reserve.</p>
      <table><tbody>${v.lineup.starters.map((s) => `<tr><td>${esc(s.slot.replace('SUPER_FLEX', 'SFLEX'))}</td><td>${esc(s.name)} <span class="muted">${s.pos ?? ''}${s.age ? `, ${Math.floor(s.age)}` : ''}</span></td><td class="n">${s.ppg.toFixed(1)}</td></tr>`).join('')}</tbody></table>
      <h3>Best of the bench</h3><table><tbody>${v.lineup.bench.map((s) => `<tr><td>${esc(s.name)} <span class="muted">${s.pos}, ${Math.floor(s.age ?? 0)}</span></td><td class="n">${s.ppg.toFixed(1)}</td></tr>`).join('')}</tbody></table></div>
    <div class="card"><h3>Future draft capital: <span class="tag ${p.state === 'substantial' ? 'good' : p.state === 'lacking' ? 'bad' : ''}">${esc(p.state)}</span></h3>
      <p>You hold ${p.held} picks (${p.own} of your own), ${ordinal(p.mine.rank)} most valuable of ${p.ranked} teams (league average ${p.average.toFixed(1)} picks). Each pick is shown three ways, never added together: the plain <b>market price</b>, the <b>price for this pick</b> given how well its slot is known, and its <b>expected worth</b> once the draft order is known.</p>
      <table><thead><tr><th>Pick</th><th class="n">Market (A)</th><th class="n">Projected worth (B)</th><th class="n">For you</th><th class="n">Ceiling</th><th class="n">Floor</th><th>Slot sure</th></tr></thead><tbody>${p.rows.filter((r) => r.status === 'open').map((r) => `<tr><td>${esc(r.label)}</td><td class="n">${whole(r.market ?? r.expected)}</td><td class="n"><b>${whole(r.expected)}</b></td><td class="n">${whole(r.utility)}</td><td class="n">${whole(r.ceiling)}</td><td class="n">${whole(r.floor)}</td><td>${esc(r.sure)}</td></tr>`).join('')}</tbody></table>
      <p class="muted">Every figure in this table is a <b>${SCALES.list}</b> (the pick valuation's scale), not a ${SCALES.engine}: trade cards show the ${SCALES.engine} of the same pick. Projected worth (B) is the primary figure; the market price (A) sits beside it. Ceiling and floor restate the two values before them (the lower and the higher of "for you" and projected worth). <b>For you</b> = negotiation price (D) times your factor (${esc(JSON.stringify(pickFactors()))}), an experimental assumption you can change under More. Negotiation prices (D): ${esc(p.rows.filter((r) => r.status === 'open').map((r) => `${r.label.replace(' round ', ' r')} ${whole(r.price ?? r.expected)}`).join('; '))}.</p>
      <details><summary>Experimental: method C</summary><p class="muted">Method C (a blend of A and B by slot confidence) is kept only for comparison: ${esc(p.rows.filter((r) => r.status === 'open').map((r) => `${r.label.replace(' round ', ' r')} ${whole(r.experimental ?? r.expected)}`).join('; '))}.</p></details>
      <details><summary>How the pick prices work</summary>${ul(p.notes)}${ul([...new Set(p.rows.flatMap((r) => r.notes ?? []))])}</details></div>`;
  },

  async moves() {
    const c = ctx(); if (!S.moves || S.moves.key !== stateKey()) S.moves = { key: stateKey(), v: await opportunitiesFor(c) };
    const o = S.moves.v, num = (x) => (x === null || x === undefined ? '-' : whole(x));
    const fv = (v) => v.status !== 'open' ? `<tr><td>${esc(v.label)}</td><td colspan="5" class="muted">${esc(v.note)}</td></tr>` : `<tr><td>${esc(v.label)}</td><td class="n">${whole(v.market)}</td><td class="n">${whole(v.future)}</td><td class="n">${whole(v.utility)}</td><td class="n">${num(v.ceiling)}</td><td class="n">${num(v.floor)}</td></tr>`;
    const listTable = (rows) => rows.length ? `<p class="muted">Picks in this trade on the pick valuation's own scale (<b>${SCALES.list}</b>, not comparable with the ${SCALES.engine}s above and never added to them):</p><table><thead><tr><th>Pick</th><th class="n">Market (A)</th><th class="n">Projected worth (B)</th><th class="n">${VALUE_WORDS.utility}</th><th class="n">Ceiling</th><th class="n">Floor</th></tr></thead><tbody>${rows.map(fv).join('')}</tbody></table><p class="muted">Ceiling and floor restate the two values before them: the lower and the higher of value for you and projected worth.</p>` : '';
    const side = { give: 'you send', get: 'you get', cut: 'you cut', pickup: 'you keep or pick up' };
    const tradeTable = (t) => `<p class="muted">Every figure in this table is a <b>${SCALES.engine}</b>, the scale the verdict is computed on.</p><table><thead><tr><th></th><th class="n">${SCALES.engine[0].toUpperCase()}${SCALES.engine.slice(1)}</th><th class="n">Worth in a year</th><th class="n">Counts toward next-year change</th><th class="n">${VALUE_WORDS.utility}</th><th class="n">Ceiling (get) / floor (send)</th></tr></thead><tbody>${t.rows.map((r) => `<tr><td>${esc(r.label)} <span class="muted">${esc(side[r.side])}${r.note ? `, ${esc(r.note)}` : ''}</span></td><td class="n">${num(r.price)}</td><td class="n">${num(r.later)}</td><td class="n">${money(r.effect)}</td><td class="n">${r.utility === null ? '-' : `${signed(r.utility)} pts/wk`}</td><td class="n">${num(r.limit)}</td></tr>`).join('')}
      <tr><th>Total</th><td class="n">${whole(t.total.give)} out / ${whole(t.total.get)} in</td><td></td><td class="n"><b>${money(t.total.effect)}</b></td><td></td><td></td></tr></tbody></table>
      <p class="muted">The totals are the headline figures: prices out and in, and the next-year value in full. Value for you is each player alone (not additive: the whole trade's line-up change is the headline). A ceiling is a per-trade allowance for that one player and does not add up across players.</p>`;
    const holdCard = (x) => `<div class="card"><h3>${esc(x.title)} <span class="tag">not a trade</span></h3>${sixAnswers(x.answers, 'no')}${table(x.values.give)}</div>`;
    const table = (rows) => `<table><thead><tr><th></th><th class="n">${VALUE_WORDS.market} (${SCALES.engine})</th><th class="n">${VALUE_WORDS.future}</th><th class="n">${VALUE_WORDS.utility}</th><th class="n">${VALUE_WORDS.ceiling}</th><th class="n">${VALUE_WORDS.floor}</th></tr></thead><tbody>${rows.filter(Boolean).map((v) => v.kind === 'player' ? `<tr><td>${esc(v.label)}</td><td class="n">${whole(v.market)}</td><td class="n">${whole(v.future)}</td><td class="n">${signed(v.utility)} pts/wk</td><td class="n">${num(v.ceiling)}</td><td class="n">${num(v.floor)}</td></tr>` : fv(v)).join('')}</tbody></table>`;
    const card = (x, i) => `<div class="card"><h3>${i + 1}. ${esc(x.title)} <span class="tag ${x.goal === 'now' ? 'good' : 'warn'}">${x.goal === 'now' ? 'helps this season' : 'builds next year'}</span>${x.counter ? ' <span class="tag warn">counter first</span>' : ''}${x.firstMove === 'theirs' ? ' <span class="tag warn">only if they offer it</span>' : ''}</h3>
      <p><b>You send:</b> ${x.give.map(esc).join(', ')}<br><b>You get:</b> ${x.get.map(esc).join(', ')}<br><b>With:</b> ${esc(x.partnerName)}</p>
      <p>Line-up ${signed(x.numbers.points)} points a week · next-year value ${money(x.numbers.nextYear)} in full${Math.abs(x.numbers.nextYear - x.numbers.nextYearCounted) > 0.5 ? ` (your desk counts ${money(x.numbers.nextYearCounted)}, 60%)` : ''} · your title chance ${esc(x.numbers.title.short)}, ${esc(x.numbers.title.delta)} · theirs ${esc(x.numbers.partnerTitle.short)}</p>
      <p class="muted">${x.firstMove === 'theirs' ? 'Who moves first: they would have to offer it' : 'Who moves first: you can propose it'}. Your desk, answering it as an offer, says "${esc(x.accept.mine)}"${x.counter ? ' (acceptable, but ask for the better version first)' : ''}; theirs says "${esc(x.accept.theirs)}". Found by ${x.source === 'yours' ? 'your own search' : `${esc(x.partnerName)}'s own search`}.</p>
      ${sixAnswers(x.answers, x.counter ? 'ask' : 'take')}
      <details><summary>The figures, on one price scale</summary>${tradeTable(x.table)}${listTable(x.table.listRows)}</details>
      <details><summary>Legal roster after the trade</summary>${lineupTable(x.roster.rows)}<p class="muted">Line-up ${x.roster.legal ? 'stays legal' : '<b>is not legal</b>'}; ${x.roster.cuts.length ? `your forced cuts: ${esc(x.roster.cuts.map((k) => k.name).join(', '))}` : 'no forced cuts for you'}. ${x.partnerCuts.length ? `${esc(x.partnerName)} would have to cut ${esc(x.partnerCuts.map((k) => k.name).join(', '))}.` : `${esc(x.partnerName)} has no forced cuts.`}</p></details>
      <details><summary>Who the other manager is</summary>${ul(x.partnerView.reasons)}</details>
      <div class="hand"><b>By hand in Sleeper (review only):</b> Trades, New trade with ${esc(x.partnerName)}: you send ${(x.counter ? x.counter.give : x.give).map(esc).join(', ')}; you get ${(x.counter ? x.counter.get : x.get).map(esc).join(', ')}.${x.counter ? ` If they refuse, the original: you send ${x.give.map(esc).join(', ')}; you get ${x.get.map(esc).join(', ')}.` : ''}</div></div>`;
    const list = (title, rows) => `<div class="card"><h3>${title}</h3>${rows.length ? `<ul>${rows.map((r) => `<li><b>${esc(r.label)}</b> appears in ${r.n} workable trade${r.n > 1 ? 's' : ''}.</li>`).join('')}</ul>` : '<p class="muted">None.</p>'}</div>`;
    main.innerHTML = `<div class="card"><h2>My three best realistic opportunities</h2><p class="muted">At most three, fewer when fewer exist. A trade appears only if your desk would take it as an offer (the same rule as Offers and Scenarios) and the other manager's own desk would send it or take it, and the roster rules hold. The engine searched ${o.searched.candidates} candidate trades: ${o.searched.acceptedByBoth} passed both sides.</p></div>
      ${o.items.map(card).join('')}
      ${o.none ? `<div class="card"><h3>Nothing realistic right now</h3>${ul(o.none.reasons)}</div>` : ''}
      ${o.hold ? holdCard(o.hold) : ''}
      ${list('Worth acquiring', o.acquire)}${list('Worth selling', o.sell)}`;
  },

  async scenarios() {
    if (!S.scen) S.scen = await findScenarios(S.params);
    const sc = S.scen, fvRow = (x) => '';
    void fvRow;
    main.innerHTML = `<div class="card"><h2>Scenarios</h2><p class="muted">Realistic offers on the invented leagues, one decision each: ${Object.values(VERDICTS).join(', ')}. Tap one for the six answers. ${sc.missing.length ? `<b>Not found in these leagues: ${esc(sc.missing.join(', '))}.</b>` : ''}</p>
      <div class="list">${sc.list.map((x, i) => `<button class="item" data-scen="${i}" ${S.offer === `s${i}` ? 'aria-current="true"' : ''}><span class="tag ${x.decision === 'accept' ? 'good' : x.decision === 'reject' ? 'bad' : 'warn'}">${esc(VERDICTS[x.decision])}</span> <b>${esc(nameOf(x.ctx, x.partner))}</b> to <b>${esc(nameOf(x.ctx, x.me))}</b> <span class="muted">(${esc(x.league === 'sf-tep' ? 'Superflex league' : '1QB league')})</span><br><span class="muted">${esc(x.evaluation.give.join(' + '))} for ${esc(x.evaluation.get.join(' + '))}</span></button>`).join('')}</div></div>`
      + (typeof S.offer === 'string' && S.offer.startsWith('s') && sc.list[+S.offer.slice(1)] ? (() => { const x = sc.list[+S.offer.slice(1)], f = shortfallOf(x.evaluation); return `<div class="card"><h3>${esc(VERDICTS[x.decision])}: ${esc(headingOf(x.evaluation))}</h3>${f ? `<p>Your rules were short by ${esc([f.missingLater > 0.5 ? `${whole(f.missingLater)} of next-year value` : '', f.missingPoints > 0.005 ? pointsGap(f.missingPoints).slice(1) : ''].filter(Boolean).join(' and ') || 'nothing')}. The counter brings ${signed(f.counterPoints)} points a week and ${money(f.counterNextYear)} next year${f.closes ? ', which closes it' : ', which narrows it but does not close it'}.</p>` : ''}</div>${evaluationHtml(x.evaluation)}`; })() : '');
  },

  async more() {
    const f = pickFactors();
    main.innerHTML = `<div class="card"><h2>Settings: experimental assumptions</h2><p class="muted">The personal adjustment factors of the pick valuation. They are assumptions, not measurements: they change only <b>Value for you</b> of a pick (and the ceiling and floor built on it). Market price, projected worth, negotiation price and every verdict stay as they are. They reset when you reload.</p>
      <label>Win now factor <input id="fContend" type="number" step="0.01" min="0.5" max="1.5" value="${f.contend}"></label><br>
      <label>Build factor <input id="fBuild" type="number" step="0.01" min="0.5" max="1.5" value="${f.build}"></label><br>
      <button class="btn" id="fApply">Apply</button> <button class="btn alt" id="fReset">Reset to ${DEFAULT_FACTORS.contend} and ${DEFAULT_FACTORS.build}</button><p id="fMsg" class="muted" role="status"></p></div>
    <div class="card list"><h3>More views</h3><button class="item" data-view="targets"><b>Targets</b><br><span class="muted">Buy and sell candidates with the three-value cards.</span></button><button class="item" data-view="hard"><b>Hard cases</b><br><span class="muted">Offers that look good on price but are not.</span></button><button class="item" data-view="about"><b>About</b></button></div>`;
  },

  async offers() {
    const c = ctx();
    if (!S.inbox || S.inbox.key !== stateKey()) S.inbox = { key: stateKey(), list: await runInbox(c) };
    const list = S.inbox.list, sel = S.offer !== null && list[S.offer] ? list[S.offer] : null, B = S.build;
    const others = c.D.L.teams.filter((t) => t.rosterId !== S.me), partner = B.partner && others.some((t) => t.rosterId === B.partner) ? B.partner : others[0].rosterId;
    const mine = rosterRows(c, S.me).filter((r) => r.where !== 'taxi' || true), theirs = rosterRows(c, partner);
    const asset = (r, side) => `<label class="pick"><input type="checkbox" data-side="${side}" value="${r.id}" ${B[side].has(r.id) ? 'checked' : ''}><span>${esc(r.name)} <span class="muted">${r.pos}, ${Math.floor(r.age ?? 0)}${r.where !== 'active' ? `, ${r.where}` : ''} · ${whole(r.price)}</span></span></label>`;
    const pk = (r, side) => `<label class="pick"><input type="checkbox" data-side="${side}" value="${r.key}" ${B[side].has(r.key) ? 'checked' : ''}><span>${esc(r.label)} <span class="muted">· ${whole(r.price)}</span></span></label>`;
    main.innerHTML = `<div class="card"><h2>Incoming offers</h2><p class="muted">Examples of what other managers could send you, built by simple rules from your team's situation. The answer to each comes from the engine, never from a script.</p>
      <div class="list">${list.map((o, i) => `<button class="item" data-offer="${i}" ${S.offer === i ? 'aria-current="true"' : ''}><b>${esc(o.title)}</b><br><span class="muted">${esc(o.text)}</span><br><span class="tag ${(o.evaluation.shown ?? o.evaluation.say) === 'take' ? 'good' : (o.evaluation.shown ?? o.evaluation.say) === 'no' || (o.evaluation.shown ?? o.evaluation.say) === 'impossible' ? 'bad' : 'warn'}">engine: ${esc(o.evaluation.do)}</span></button>`).join('') || '<p>No example offer could be built for this team.</p>'}</div></div>
      ${sel ? evaluationHtml(sel.evaluation) : ''}
      <div class="card"><h3>Try your own offer</h3><label>Partner <select id="bPartner">${others.map((t) => `<option value="${t.rosterId}" ${t.rosterId === partner ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
      <details><summary>You send (${B.give.size})</summary>${mine.map((r) => asset(r, 'give')).join('')}${picksOf(c, S.me).map((r) => pk(r, 'give')).join('')}</details>
      <details><summary>You get (${B.get.size})</summary>${theirs.map((r) => asset(r, 'get')).join('')}${picksOf(c, partner).map((r) => pk(r, 'get')).join('')}</details>
      <button class="btn" id="bGo">Ask the engine</button></div>
      ${S.buildResult ? evaluationHtml(S.buildResult) : ''}`;
    $('#bPartner').dataset.cur = partner; B.partner = partner;
  },

  async targets() {
    const c = ctx(); if (!S.targets || S.targets.key !== stateKey()) S.targets = { key: stateKey(), v: await targetsView(c, { top: 3 }) };
    const t = S.targets.v, card = (r, kind) => `<div class="card"><h3>${kind === 'buy' ? 'Buy' : 'Sell'}: ${esc(r.name)} <span class="muted">${r.pos}, ${r.age ? Math.floor(r.age) : '?'} · ${esc(r.team)}</span></h3>
      <div class="three"><div><b>A. Market price</b><span>${whole(r.A)}</span></div><div><b>B. In a year</b><span>${whole(r.B)}</span></div><div><b>C. Your line-up</b><span>${signed(r.C)}</span></div></div>
      ${sixAnswers({ ...r.answers, flips: [] }, r.deal ? 'take' : 'no')}
      <details><summary>Who the other manager is</summary>${ul(r.partner?.reasons ?? [])}</details>${r.deal ? '' : `<p class="warnbox">${esc(r.reason)}</p>`}
      <div class="hand"><b>By hand in Sleeper (review only):</b> ${r.deal ? `Trades, New trade with ${esc(r.deal.partnerName)}: You send ${r.deal.give.map(esc).join(', ')}; you get ${r.deal.get.map(esc).join(', ')}.` : 'No trade is proposed.'}</div></div>`;
    main.innerHTML = `<div class="card"><h2>Buy and sell targets</h2><p class="muted">${esc(t.note)}</p>${t.mySurplus.length ? `<p>Your spare depth: ${esc(t.mySurplus.map((s) => `${s.pos} (${s.names.join(', ')})`).join('; '))}</p>` : ''}</div>
      <h3>Buy</h3>${t.buy.map((r) => card(r, 'buy')).join('') || '<div class="card">No realistic buy target for your direction.</div>'}
      <h3>Sell</h3>${t.sell.map((r) => card(r, 'sell')).join('') || '<div class="card">Nothing the engine would sell for your direction.</div>'}`;
  },

  async hard() {
    const rows = [];
    for (const sc of SCENARIOS) { if (!S.hard[sc.id]) S.hard[sc.id] = await runScenario(sc.id, S.params); rows.push(S.hard[sc.id]); }
    main.innerHTML = `<div class="card"><h2>Hard cases</h2><p class="muted">Offers that look best on the price list but are not clearly best for the team that receives them. The offers are built by a rule; the engine writes every answer. Where the engine disagrees with the lesson we expected, it says so below.</p></div>` + rows.map((r) => {
      const sc = r.scenario; if (!r.built) return `<div class="card"><h3>${esc(sc.title)}</h3><p>No plausible offer of this shape could be built in this league (${r.tried} tried): every one the other team would hardly send was set aside.</p></div>`;
      const ev = r.evaluation, c = ev.columns?.accept, ratio = c ? c.marketGet / Math.max(1, c.marketGive) : null;
      return `<div class="card"><h3>${esc(sc.title)}</h3><p>${esc(sc.setup)}</p><p class="muted">You play: <b>${esc(nameOf(r.ctx, sc.me))}</b>. Offer from ${esc(r.names.partner)}: you send ${r.names.give.map(esc).join(', ')}; you get ${ev.get.map(esc).join(', ')}.${ratio ? ` On the engine's price scale you get ${ratio.toFixed(2)} times what you send (${whole(c.marketGet)} for ${whole(c.marketGive)}).` : ''}</p>
      ${r.precondition ? `<p class="${r.precondition.ok ? 'tag good' : 'tag bad'}">${esc(r.precondition.text)}</p>` : ''}
      <p class="${r.agrees ? 'tag good' : 'tag bad'}">${r.agrees ? 'The engine agrees with the lesson' : 'The engine does NOT agree with the lesson we expected'}</p> <p class="muted">${r.plausible} offer${r.plausible === 1 ? '' : 's'} of this shape passed the check that the sender would plausibly send it; the engine answered ${r.matching} of them as the lesson says. The one shown is the first that does${r.matching ? '' : ' (none did, so the first plausible one is shown)'}.</p> <p><b>Lesson we expected:</b> ${esc(sc.lesson)}</p>
      ${ev.say === 'impossible' ? `<div class="say impossible">${esc(ev.do)}</div>${ul(ev.lines)}` : `${three(ev.values)}${sixAnswers(ev.answers, ev.shown ?? ev.say)}${partnerCard(ev.partnerView)}<details><summary>Line-up before and after</summary>${lineupTable(ev.change.rows)}${ev.change.cuts.length ? `<p>Forced cuts this trade causes: ${ev.change.cuts.map((x) => esc(x.name)).join(', ')}</p>` : '<p>No forced cuts.</p>'}</details>`}</div>`;
    }).join('');
  },

  async about() {
    main.innerHTML = `<div class="card"><h2>About this prototype</h2><p>${esc(INVENTED)}</p>
      <p>It runs the repository's real trade engine in your browser on made-up leagues, so you can judge the whole experience before anything goes into the app. It does not change the app, calls no website and sends nothing anywhere.</p>
      <h3>Five values, always kept apart</h3>${ul(['Market price: where the price list puts the player or pick today (for picks, the generic market row, A). A low price alone never means a bargain.', 'Projected future value: what the engine expects to be left of a price gap after a year (about 47% of a gap lasts); for picks, the projected worth (B) once the slot is weighed, the main number.', 'Value for you: what it is worth to your team: line-up points, title chance, forced roster moves; for picks, the negotiation price (D) times your factor (0.85 win now, 1.15 build, experimental, changeable under More).', 'Acquisition ceiling: the most you should pay (JUDGEMENT, restating the engine limits).', 'Selling floor: the least you should accept (JUDGEMENT).'])}
      <h3>Labels</h3>${ul(['REAL / MEASURED: measured on real trades or by a seeded experiment (shown in the engine text).', 'MARKET: read off a price list on one date. Here the price list is INVENTED.', 'JUDGEMENT / ASSUMED: a choice, not measured: the team direction cut-offs, the window text, the confidence words, the flex-slot split, the invented prices.'])}
      <p class="muted">Read the README in this folder for which engine produces which number and the known limits.</p></div>`;
  },
};
const suffix = (k) => (k % 10 === 1 && k % 100 !== 11 ? 'st' : k % 10 === 2 && k % 100 !== 12 ? 'nd' : k % 10 === 3 && k % 100 !== 13 ? 'rd' : 'th');
const ordinal = (k) => `${k}${suffix(k)}`;

// ---------------------------------------------------------------- events
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.view) return go(b.dataset.view);
  if (b.dataset.me) { S.me = +b.dataset.me; S.direction = null; S.scenario = null; S.offer = null; S.moves = null; S.buildResult = null; S.build = { partner: null, give: new Set(), get: new Set() }; return go('team'); }
  if (b.dataset.scn !== undefined && b.closest('.seg')) { S.scenario = b.dataset.scn || null; return go('team'); }
  if (b.id === 'cmpBtn') { b.textContent = 'Working...'; await tick(); S.compare = compareModes(S.league, S.me, S.params, { direction: S.direction }); return go('team'); }
  if (b.dataset.scen !== undefined) { S.offer = `s${b.dataset.scen}`; return go('scenarios'); }
  if (b.id === 'fApply') { try { setPickFactors({ contend: +$('#fContend').value, build: +$('#fBuild').value }); S.moves = null; return go('more'); } catch (err) { $('#fMsg').textContent = err.message; return; } }
  if (b.id === 'fReset') { setPickFactors(DEFAULT_FACTORS); S.moves = null; return go('more'); }
  if (b.dataset.offer !== undefined) { S.offer = +b.dataset.offer; return go('offers', { scroll: 'answer' }); }
  if (b.id === 'bGo') {
    const B = S.build; if (!B.give.size || !B.get.size) { S.buildResult = null; alert('Choose at least one piece on each side.'); return; }
    b.textContent = 'Working...'; await tick(); S.buildResult = await evaluateOffer(ctx(), { partner: B.partner, give: [...B.give], get: [...B.get] }); S.offer = null; return go('offers', { scroll: 'answer' });
  }
});
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id === 'leagueSel') { S.league = t.value; S.me = 1; S.moves = null; S.glance = null; S.direction = null; S.scenario = null; S.offer = null; S.buildResult = null; S.compare = null; S.build = { partner: null, give: new Set(), get: new Set() }; return go('teams'); }
  if (t.id === 'dirSel') { S.direction = t.value || null; S.compare = null; return go('team'); }
  if (t.id === 'bPartner') { S.build = { partner: +t.value, give: new Set(S.build.give), get: new Set() }; S.buildResult = null; return go('offers'); }
  if (t.matches('input[data-side]')) { const set = S.build[t.dataset.side]; if (t.checked) set.add(t.value); else set.delete(t.value); }
});

// ---------------------------------------------------------------- start
(async () => {
  try { S.params = await loadParams(); await go('teams'); window.__dynastyReady = true; }
  catch (e) { main.innerHTML = `<div class="card"><h2>Could not start</h2><p class="warnbox">${esc(e.message)}</p><p>Open this page through a web server from the repository root, for example <code>python3 -m http.server 8080</code>, then <code>/prototypes/dynasty/index.html</code>.</p></div>`; console.error(e); }
})();
void desk; void playerName;

// wide tables scroll inside their own box, never the page
const wrapTables = () => { for (const t of main.querySelectorAll('table')) if (!t.parentElement.classList.contains('scroll')) { const w = document.createElement('div'); w.className = 'scroll'; w.tabIndex = 0; w.setAttribute('role', 'region'); w.setAttribute('aria-label', 'Table, scrolls sideways'); t.replaceWith(w); w.append(t); } };
new MutationObserver(wrapTables).observe(main, { childList: true, subtree: true });
