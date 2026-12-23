// War Room, the seven boards. Each function turns the state into the HTML of one screen; app.js owns state and events.
// Marks for the grease pencil are asked for with data-* attributes inside a .stage (see pencil() in ui.js).
(function () {
  const { F, P, L, D, T, POS, POS_ONE, POS_MANY, short, name, last, first, row, hhmm, slotName } = M;
  const { word, ord, chance, chanceSay, n1, k, signed, list, em, dot, key, magnet } = UI;
  const r0 = Math.round, X = {}, cap = (t) => t[0].toUpperCase() + t.slice(1), many = (n, one) => `${word(n, true)} ${one}${n === 1 ? '' : 's'}`;

  // ---------- pieces ----------
  const lamp = () => `<button type="button" class="lamp" data-act="lights">${UI.dark() ? 'Lights up' : 'Lights down'}</button>`;
  const bar = (over) => `<div class="top"><p class="crumb">${over ? `${over}. ` : ''}<b>Sample data</b></p>${lamp()}</div>`;
  // The title is the answer. `mark` underlines it in red: only when it is advice.
  const head = (h1, lede = '', { over = '', mark = false } = {}) => `<header${mark ? ' class="stage"' : ''}>${bar(over)}<h1 tabindex="-1">${mark ? `<span data-rule-under>${h1}</span>` : h1}</h1>${lede ? `<p class="lede">${lede}</p>` : ''}</header>`;
  const btn = (text, act, { id = '', quiet, attr = '' } = {}) => `<button type="button" class="btn${quiet ? ' quiet' : ''}" data-act="${act}" data-id="${id}" ${attr}>${text}</button>`;
  const link = (text, act, id = '') => `<button type="button" class="link" data-act="${act}" data-id="${id}">${text}</button>`;
  const dock = (row, cls = '') => `<div class="dock ${cls}"><div class="row">${row}</div></div>`;
  const more = (title, body) => `<details class="more"><summary><span>${title}</span></summary><div>${body}</div></details>`;
  const seg = (label, act, now, all) => `<div class="seg" role="group" aria-label="${label}">${all.map(([id, text]) => `<button type="button" data-act="${act}" data-id="${id}" aria-pressed="${id === now}">${text}</button>`).join('')}</div>`;
  const facts = (rows, cls = '') => `<dl class="facts ${cls}">${rows.filter(Boolean).map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>`;
  const bullets = (a) => `<ul class="bullets">${a.filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul>`;
  const DAY = { 4: 'Thu ', 8: 'Mon ' }, at = (min) => (DAY[Math.floor(min / 1440)] || '') + hhmm(min), kick = (r) => at(M.clock(r.kick));
  const left = (min) => { const t = min - M.now, h = Math.floor(t / 60), m = t % 60; return [h ? `${h}\u00a0hour${h > 1 ? 's' : ''}` : '', m ? `${m}\u00a0minute${m > 1 ? 's' : ''}` : ''].filter(Boolean).join('\u00a0'); };
  const today = () => `Week ${F.week}, Sunday ${hhmm(M.now)}`, years = (a) => n1(a).replace('.0', '');
  const vs = (r) => (r.status === 'Bye' || !r.opp ? 'bye' : `v ${r.opp}`);
  // Floor, middle and ceiling on a shared scale: a line of tape with a pin in it. No projection, no pin.
  const reach = (r, max) => (M.lost(r) ? '<span class="none">no projection</span>' : `<span class="reach" style="--a:${(100 * r.floor / max).toFixed(1)}%;--b:${(100 * r.ceil / max).toFixed(1)}%;--m:${(100 * r.proj / max).toFixed(1)}%"></span>`);
  const pts = (r) => (M.lost(r) ? '?' : n1(r.proj)), top5 = (x) => 5 * Math.ceil(x / 5), win = (l, line) => r0(M.chance(l, line).win);
  const PRACTICE = { full: 'full practice', limited: 'limited practice', none: 'no practice' }, rate = (r) => `${r0(100 * r.plays)}%`;
  const doubt = (l, id) => { const r = row(l, id); return r.status === 'Questionable' && !r.played ? `${name(l, id)} is questionable (${PRACTICE[r.practice] || 'practice unknown'} on Friday). Such starters play ${rate(r)} of the time, and we count that.` : ''; };
  const foot = (extra = '') => `<footer class="foot"><p class="fine">${F.notice} This page reads nothing from Sleeper and writes nothing there.${extra}</p></footer>`;
  const swapSay = (l, s) => (s.sit ? `${name(l, s.start)} for ${name(l, s.sit)}` : `${name(l, s.start)} into the empty spot`);

  // ---------- the way to Sleeper ----------
  // One row per slot: who goes in, where he comes from, who comes out. It stays until you tick it.
  const entry = (m) => { const s = M.rowSay(m); return `<li><button type="button" class="strip job entry" data-act="entered" data-id="${m.key}" aria-pressed="${m.done}" aria-label="${short(m.l)}, ${M.SLOT_FULL[m.slot]}: ${s.in} in${s.from ? `, ${s.from}` : ''}. ${s.out}."><b>${slotName(m.slot)}<small>${short(m.l)}</small></b><span>${s.in} in<small>${s.from ? `${cap(s.from)}. ` : ''}${s.out}</small></span><i class="box"></i></button></li>`; };
  const openRows = (S) => M.todo(S).filter((m) => !m.done);
  function sheetList(rows) {
    if (!rows.length) return ''; const n = rows.filter((m) => !m.done).length, body = `<ul class="jobs flat">${rows.map(entry).join('')}</ul>`;
    return n ? `<section class="list" aria-label="To enter in Sleeper">${body}<div class="tail"><p class="fine">${rows.length - n} of ${rows.length} ticked. ${S0.kept === false ? 'This browser cannot save the list: it lasts for this visit.' : 'Saved on this device until you have entered them all.'}</p>${link('Take back', 'takeback')}</div></section>` : `<section class="list">${more(`${cap(many(rows.length, 'change'))} entered`, body)}</section>`;
  }
  const toSleeper = () => `${btn('Copy the list', 'copylist')}<a class="btn quiet" href="sleeper://">Open Sleeper</a>`;

  // ---------- one line per decision ----------
  let S0 = null; // the state being drawn, for the lines that depend on it
  const strip = (j, who, what, small, val, slim) => `<button type="button" class="strip job${slim ? ' slim' : ''}" data-k="job-${j.id}" data-act="job" data-id="${j.id}"><b>${who}</b><span>${what}${slim || !small ? '' : `<small>${small}</small>`}</span>${val ? `<em>${val}</em>` : ''}</button>`;
  function jobLine(j, i, slim) {
    let who = j.l ? short(j.l) : '', what = '', small = '', val = '';
    if (j.kind === 'lineup') { const [a, ...b] = j.p.swaps; what = swapSay(j.l, a); small = b.length ? `And ${list(b.map((s) => swapSay(j.l, s)))}` : `${n1(a.points)} points a week`; val = `+${r0(j.p.then) - r0(j.p.now)}`; }
    else if (j.kind === 'out') { who = at(j.due); what = `Replace ${P[j.who].name}`; small = `He starts in ${list(j.at.map((x) => short(x.l)))}`; }
    else if (j.kind === 'check') { who = at(j.news); const r = row(j.l, j.who); what = `Is ${name(j.l, j.who)} playing?`; small = `${S0.noted.has(j.id) ? 'Noted. ' : ''}Starts in ${list(j.at.map((x) => short(x.l)))}. Such men play ${rate(r)} of the time${j.at.some((x) => !x.who) ? ', and nobody can replace him then' : ''}`; }
    else if (j.kind === 'trade') { what = `Ask ${T.partner.manager} for ${last(M.GET)}`; small = `${T.verdict.word}: ${n1(T.you.points.delta)} points a week. Your receivers rank ${ord(T.rank.before)} of ${T.rank.of}`; }
    else if (j.kind === 'draft') { const a = X.advice(S0.draft), p = a.list[0]; what = a.up ? `Take ${sur(p)} at ${D.order[a.pick - 1].label}` : `You pick next at ${D.order[a.pick - 1].label}`; small = `Top of your list: ${p.name}, ${POS_ONE[p.pos]}`; }
    else if (j.kind === 'window') { what = 'Three seasons or five?'; small = 'Every trade there depends on it'; }
    return `<li>${i === undefined ? '' : `<i class="hand" data-num="${i + 1}"></i>`}${strip(j, who, what, small, val, slim)}</li>`;
  }
  // A man who is out, or may be: one line per league with who goes where and what it is worth.
  const cover = (S, j, act) => `<ul class="jobs flat">${j.at.map((x) => { const l = x.l, mv = M.rowsTo(l, S.lines[l.id], x.line).filter((m) => !S.lines[l.id].includes(m.in) || m.from !== 'BN'), a = r0(x.ignored), b = r0(x.only), what = x.who ? mv.map((m) => `${name(l, m.in)} to ${slotName(m.slot)}`).join(', ') : 'Nobody left who could play', small = x.who ? `About ${a}% if you do nothing, ${b}% then` : `About ${b}% without him`, tag = act ? 'button type="button"' : 'div'; return `<li><${tag} class="strip job${act ? '' : ' still'}" ${act ? `data-act="${act}" data-id="${j.id}"` : ''}><b>${short(l)}</b><span>${what}<small>${small}</small></span>${x.who ? `<em>+${b - a}</em>` : ''}</${act ? 'button' : 'div'}></li>`; }).join('')}</ul>`;
  const closeSay = (c) => { const r = row(c.l, c.sit), a = name(c.l, c.start), b = name(c.l, c.sit); return c.why === 'same' ? [`${a} or ${b}: about the same`, `${n1(c.points)} points apart. Keep who you like`] : [`${a} is the safer start`, `${b} projects ${n1(-c.points)} more, but such men play ${rate(r)} of the time${M.standIn(c.l, S0.lines[c.l.id], c.sit).id ? '' : ', and nobody can take his spot later'}`]; };

  // ---------- home ----------
  // Five tags, always in the same order. A tag hangs at the chance to win as Sleeper stands; the red number is where the changes would take it.
  X.at = at;
  const goal = (S, l) => { const hurt = S.jobs.find((j) => j.kind === 'out'), x = hurt && hurt.at.find((a) => a.l === l); return x ? x.line : openRows(S).some((m) => m.l === l) ? S.lines[l.id] : M.plan(l, S.lines[l.id]).to; };
  X.span = (S) => { const v = L.flatMap((l) => [win(l, S.base[l.id]), win(l, goal(S, l))]); return { hi: Math.max(54, ...v) + 1, lo: Math.min(46, ...v) - 1 }; };
  X.home = (S) => {
    S0 = S; if (S.scene === 'draftnight') return mayWall(S);
    const y = (v) => ((100 * (S.scale.hi - v)) / (S.scale.hi - S.scale.lo)).toFixed(1), rows = M.todo(S), n = rows.filter((m) => !m.done).length, of = (kind) => S.jobs.filter((j) => j.kind === kind), [hurt] = of('out'), swaps = of('lineup'), later = of('check'), week = of('trade'), sum = M.sum(swaps, (j) => j.p.swaps.length);
    const calls = L.flatMap((l) => M.close(l, S.lines[l.id])).filter((c) => !hurt || !hurt.at.some((x) => x.l === c.l)), blind = L.flatMap((l) => M.blind(l, S.lines[l.id]).map((id) => `${name(l, id)} in ${short(l)}`));
    const tags = L.map((l) => { const w = win(l, M.real(S, l)), t = win(l, goal(S, l)), up = t > w; return `<div class="lg"><button type="button" class="strip ours tag" data-k="lg-${l.id}" data-act="league" data-id="${l.id}" style="top:${y(w)}%" aria-label="${short(l)}: about ${w}% to win${up ? `, about ${t}% with the changes` : ''}. Record ${l.record}, playoffs ${chanceSay(l.playoffPct / 100)}. Open the lineup."><b>${w}<small>%</small></b><span>${short(l)}</span></button>${up ? `<span class="aim" aria-hidden="true" style="bottom:${(100 - y(w)).toFixed(1)}%"><i class="rise" data-rise></i><i class="hand" data-num="${t}"></i></span>` : ''}</div>`; }).join('');
    const first = `${at(M.firstKick.at)}, in ${left(M.firstKick.at)}`, h1 = hurt ? `${P[hurt.who].name} is out` : n ? `Enter ${many(n, 'change')} in Sleeper` : swaps.length ? `${cap(many(sum, 'swap'))} worth making` : `All ${word(L.length, true)} are set`;
    const lede = hurt ? `He starts in ${list(hurt.at.map((x) => short(x.l)))} and scores nothing there. Kickoff at ${at(hurt.due)}, in ${left(hurt.due)}.` : n ? `Nothing changes until you enter them there. First kickoff at ${first}.` : swaps.length ? `In ${list(swaps.map((j) => short(j.l)))}. First kickoff at ${first}.` : `${rows.length ? 'You have entered every change. ' : ''}${later.length ? `Next: the inactive list at ${at(later[0].news)}.` : ''}`;
    const wall = `<section aria-label="Chance to win in every league"><div class="wall stage"><div class="plot"><div class="lines" aria-hidden="true">${[70, 50, 30].filter((v) => v <= S.scale.hi + 4 && v >= S.scale.lo - 4).map((v) => `<div class="line${v === 50 ? ' major' : ''}" style="top:${y(v)}%"><span>${v}%</span></div>`).join('')}</div><div class="five" style="--n:${L.length}">${tags}</div></div>
        <table class="feet" aria-hidden="true"><tbody><tr><th>Record</th>${L.map((l) => `<td>${l.record}</td>`).join('')}</tr><tr><th>Playoffs</th>${L.map((l) => `<td>${chance(l.playoffPct / 100)}</td>`).join('')}</tr></tbody></table></div>
        <p class="fine">Chance to win this week as Sleeper has it now, give or take 10. Red: with ${hurt ? 'him replaced' : 'the changes'}.${blind.length ? ` No projection for ${list(blind)}: counted at the season average.` : ''}</p></section>`;
    const make = hurt ? dock(btn(`Replace ${P[hurt.who].name} in ${hurt.at.length === 1 ? short(hurt.at[0].l) : `all ${word(hurt.at.length, true)}`}`, 'replace', { id: hurt.id })) : n ? dock(toSleeper()) : swaps.length ? dock(btn(sum > 1 ? `Take all ${word(sum, true)} swaps` : 'Take the swap', 'takeall') + btn('One by one', 'go', { id: 'next', quiet: true })) : '';
    return `<div class="scr home">${head(h1, lede, { over: today() })}${make}
      ${hurt ? `<section class="list stage" aria-label="Who goes in">${cover(S, hurt, 'job')}</section>` : sheetList(rows)}${wall}
      <aside>
        ${swaps.length ? `<section class="group stage"><h2>${hurt || n ? 'Then, if you like' : 'Worth making, best first'}<span>wins in 100</span></h2><ol class="jobs">${swaps.map((j, i) => jobLine(j, i)).join('')}</ol>${n && !hurt ? btn(sum > 1 ? `Take these ${word(sum, true)} too` : 'Take this one too', 'takeall', { quiet: true }) : ''}</section>` : ''}
        ${later.length ? `<section class="group"><h2>Later today</h2><ul class="jobs flat">${later.map((j) => jobLine(j)).join('')}</ul></section>` : ''}
        ${calls.length ? `<section class="group"><h2>Your call</h2><ul class="jobs flat">${calls.map((c) => { const [a, b] = closeSay(c); return `<li><button type="button" class="strip job" data-act="call" data-id="${c.l.id}.${c.sit}"><b>${short(c.l)}</b><span>${a}<small>${b}</small></span></button></li>`; }).join('')}</ul></section>` : ''}
        ${week.length ? `<section class="group"><h2>This week</h2><ul class="jobs flat">${week.map((j) => jobLine(j)).join('')}</ul></section>` : ''}
      </aside>
      ${crowd(S)}
      ${sceneFoot(S)}</div>`;
  };
  const sceneFoot = (S) => `<footer class="foot"><p class="fine">${F.notice} Show the board on</p>${seg('Moment to show', 'scene', S.scene, [['sunday', 'Game day'], ['scratch', 'Ruled out'], ['draftnight', 'Draft night']])}</footer>`;
  // The same man in several of your games.
  const ROLE = { starts: 'Starts', bench: 'Bench', taxi: 'Taxi', faces: 'Against', off: 'Out' }, times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${word(n, true)} times`);
  const roleRow = (list, act) => list.map((x) => { const say = x.role === 'off' ? (x.r.status === 'Bye' ? 'Bye' : 'Out') : ROLE[x.role] || '\u2013', cls = x.role || 'none'; return act && x.r ? `<button type="button" class="role ${cls}" data-act="league" data-id="${x.l.id}"><span>${short(x.l)}</span><b>${say}</b></button>` : `<div class="role ${cls}">${act ? `<span>${short(x.l)}</span>` : ''}<b>${say}</b></div>`; }).join('');
  function crowd(S) {
    const men = M.shared(S.lines).slice(0, 4); if (!men.length) return '';
    return `<section class="group crowd" style="--n:${L.length}"><h2>In several of your games<span>this week</span></h2><div class="five over" aria-hidden="true">${L.map((l) => `<span>${short(l)}</span>`).join('')}</div><ul class="men">${men.map((m) => `<li><button type="button" class="who" data-act="player" data-id="${m.id}"><b>${last(m.id)}</b> ${P[m.id].pos}<span>${m.on ? `starts for you ${times(m.on)}` : 'on your bench'}${m.against ? `, against you ${times(m.against)}` : ''}</span></button><div class="five" role="img" aria-label="${m.at.map((x) => `${short(x.l)}: ${x.role ? ROLE[x.role] : 'not there'}`).join(', ')}">${roleRow(m.at)}</div></li>`).join('')}</ul></section>`;
  }
  // In May there is no game to win, so the tags hang by league rank: solid for the starters, outline for everything you own.
  function mayWall(S) {
    const y = (rank) => (100 * (rank - 0.4)) / 12.6, up = S.jobs, a = X.advice(S.draft), things = `${many(up.length, 'thing')} to decide`;
    const tags = L.map((l) => (l.type === 'dynasty' ? `<div class="lg"><i class="tie" style="top:${y(Math.min(l.strengthRank, l.valueRank)).toFixed(1)}%;height:${(y(Math.max(l.strengthRank, l.valueRank)) - y(Math.min(l.strengthRank, l.valueRank))).toFixed(1)}%"></i><i class="shade" style="top:calc(${y(l.valueRank).toFixed(1)}% - 14px)">${ord(l.valueRank)}</i><button type="button" class="strip ours tag" data-k="lg-${l.id}" data-act="team" data-id="${l.id}" style="top:${y(l.strengthRank).toFixed(1)}%" aria-label="${short(l)}: starters rank ${ord(l.strengthRank)} of ${l.of}, whole roster ${ord(l.valueRank)}. Open the roster."><b>${ord(l.strengthRank)}</b><span>${short(l)}</span></button></div>` : `<div class="lg"><p class="parked">${short(l)}<br>drafts in August</p></div>`)).join('');
    return `<div class="scr home">${head(a.done ? 'Your draft is done' : a.up ? `Take ${a.list[0].name}` : `You pick next at ${D.order[a.pick - 1].label}`, a.done ? `${cap(things)} this week.` : a.up ? `${short(M.byId[D.league])} rookie draft: you are up at ${D.order[a.pick - 1].label}. Then ${many(up.length - 1, 'thing')} to decide this week.` : `${short(M.byId[D.league])} rookie draft, now at ${D.order[S.draft.made].label}. ${cap(things)}.`, { over: 'Tuesday night in May', mark: a.up })}
      ${dock((a.done ? '' : btn('Go to the draft', 'go', { id: 'draft' })) + btn('One by one', 'go', { id: 'next', quiet: !a.done }))}
      <section aria-label="Where your dynasty rosters rank"><div class="wall may"><div class="plot"><div class="lines" aria-hidden="true">${[1, 6, 12].map((v) => `<div class="line${v === 6 ? ' major' : ''}" style="top:${y(v).toFixed(1)}%"><span>${ord(v)}</span></div>`).join('')}</div><div class="five" style="--n:${L.length}">${tags}</div></div></div>
      <p class="fine">Solid tag: where your starters rank. Outline: where everything you own ranks, picks included. A solid tag above its outline is a team built for this year.</p></section>
      <aside><section class="group stage"><h2>In this order</h2><ol class="jobs">${up.map((j, i) => jobLine(j, i)).join('')}</ol></section></aside>
      ${sceneFoot(S)}</div>`;
  }

  // ---------- next best action ----------
  // Of 100 games like this one: won as it stands, won only with the change, lost.
  function pegs(a, b) {
    const set = (x, y) => Array.from({ length: Math.max(0, y - x) }, (_, i) => `M${5 + ((x + i) % 10) * 10} ${5 + Math.floor((x + i) / 10) * 10}h0`).join('');
    return `<svg class="pegs" viewBox="0 0 100 100" role="img" aria-label="Of 100 games like this you win about ${a} as it stands and ${b} with the change."><path class="hole" d="${set(Math.max(a, b), 100)}"/><path class="won" d="${set(0, Math.min(a, b))}"/><path class="gain" d="${set(a, b)}"/></svg>`;
  }
  const plate = (j, over, title) => `<div class="strip plate" data-k="job-${j.id}"><p>${over}</p><h1 tabindex="-1">${title}</h1></div>`;
  const slotSay = (l, a, b) => M.rowsTo(l, a, b).map((m) => { const s = M.rowSay(m); return `${slotName(m.slot)}: ${s.in} in${s.from ? `, ${s.from}` : ''}. ${s.out}.`; });
  const MISS = 'A starter misses his projection by about 6 points in a normal week.';

  function swapSheet(S, j) {
    const l = j.l, p = j.p, s = p.swaps[0], a = row(l, s.start), b = s.sit && row(l, s.sit), to = M.swapIn(l, p.from, [s]) || p.to, w0 = win(l, p.from), w1 = win(l, to), by = M.due(l, [s.start, s.sit]), slot = M.slots(l)[p.from.indexOf(s.sit)], max = top5(Math.max(a.ceil || 0, (b && b.ceil) || 0, 10)), gone = b && M.off(b);
    const line = (id, r) => `<div class="duo"><span>${name(l, id)}</span>${reach(r, max)}<b>${pts(r)}</b></div>`;
    return { over: `${short(l)}, until ${at(by)}`, title: s.sit ? `Start ${name(l, s.start)} over ${name(l, s.sit)}` : `Start ${name(l, s.start)} in the empty spot`, body: `
      <section class="pair stage" aria-label="The swap"><div class="seat"><p class="cap">Starting at ${M.SLOT_FULL[slot]}</p><div class="col" id="seat"${b ? ' data-strike' : ''}>${b ? magnet(s.sit, { sub: `${first(s.sit)} ${vs(b)}`, val: kick(b), st: b.status }) : '<p class="open">Empty</p>'}</div></div><div class="seat"><p class="cap">On your bench</p><div class="col" data-loop=".strip" data-to="#seat" data-flat data-bow="4">${magnet(s.start, { cls: 'back', sub: `${first(s.start)} ${vs(a)}`, val: kick(a), st: a.status })}</div></div></section>
      <section class="duel" aria-label="Projected points, low to high"><div class="duo axis" aria-hidden="true"><span></span><span class="ticks">${[0, max / 2, max].map((v) => `<i>${r0(v)}</i>`).join('')}</span><b>points</b></div>${line(s.start, a)}${b ? line(s.sit, b) : ''}</section>
      <section class="worth">${pegs(w0, w1)}<div><h2>${w1 - w0 === 1 ? 'One more win' : `${word(w1 - w0)} more wins`} in 100</h2><p>Play this game 100 times and you win about ${w0}. With the swap, about ${w1}.</p><p class="fine">Give or take 10: projections are no better than that.</p></div></section>`,
    rows: [
      ['In Sleeper', slotSay(l, p.from, to).join('<br>')],
      ['Why', bullets([gone ? `${name(l, s.sit)} cannot play this week.` : `${n1(s.points)} points more on average in ${short(l)}'s scoring.`, doubt(l, s.start), s.sit ? doubt(l, s.sit) : ''])],
      ['If you do nothing', gone ? `${name(l, s.sit)} stays in and scores nothing.` : s.sit ? `${name(l, s.sit)} starts. You can change your mind until ${at(by)}.` : 'The spot stays empty.']],
    deep: facts([['The game', `You ${r0(M.chance(l, to).expected)}, ${l.matchup.opponent} ${r0(l.matchup.oppExpected)}, counting the chance that a man sits. ${MISS} No lead is safe.`], ['Not known', 'The weather at kickoff, and who the coaches will really use.']]),
    act: btn('Take it', 'take', { id: j.id }) };
  }
  const nil = (j) => (j.at.length > 1 ? 'His spots score nothing' : 'His spot scores nothing');
  const SHEET = {
    lineup: swapSheet,
    out(S, j) {
      const where = j.at.length === 1 ? `in ${short(j.at[0].l)}` : `in all ${word(j.at.length, true)}`;
      return { over: `Ruled out. Kickoff at ${at(j.due)}`, title: `Replace ${P[j.who].name} ${where}`, body: `<section class="list">${cover(S, j)}</section>`,
        rows: [['In Sleeper', j.at.map((x) => `<b>${short(x.l)}</b> ${slotSay(x.l, S.lines[x.l.id], x.line).join(' ') || 'Nobody left to put in.'}`).join('<br>')], ['If you do nothing', `${nil(j)}.`], ['Why these', 'The best man on each bench who still fits. Everything else stays as it is.']],
        deep: facts([['Where from', `${F.moments.ruledOut.source}.`], ['Not known', 'Whether other teams change their plans now that he is out.']]), act: btn(`Replace him ${where}`, 'replace', { id: j.id }) };
    },
    check(S, j) {
      const r = row(j.l, j.who), none = j.at.some((x) => !x.who), safe = M.close(j.l, S.lines[j.l.id]).find((c) => c.why === 'safer' && c.sit === j.who);
      return { over: `Inactive list at ${at(j.news)}`, title: `Have a plan if ${P[j.who].name} sits`, body: `<section class="list">${cover(S, j)}</section>`,
        rows: [['How likely', `He is questionable (${PRACTICE[r.practice] || 'practice unknown'} on Friday). Such starters play ${rate(r)} of the time. Every win chance here counts that.`],
          none ? ['Nobody to replace him', `When the list comes out, everybody else who fits has kicked off.${safe ? ` ${name(j.l, safe.start)} is the safer start: ${n1(-safe.points)} points less if ${name(j.l, j.who)} plays, but about ${r0(safe.win)} more wins in 100.<br>${link('Look at it in the lineup', 'call', `${j.l.id}.${j.who}`)}` : ''}`] : null,
          ['If you do nothing', `Fine if he plays. If he sits${none ? '' : ' and you miss it'}, ${nil(j).toLowerCase()}.`]],
        deep: facts([['When', `The list comes out 90 minutes before his ${kick(r)} kickoff.`], ['Not known', 'Whether he plays his usual share if he does play.']]),
        act: btn(S.noted.has(j.id) ? `Noted for ${at(j.news)}` : `Note it for ${at(j.news)}`, 'note', { id: j.id, attr: S.noted.has(j.id) ? 'disabled' : '' }) };
    },
    trade(S, j) {
      return { over: `${short(j.l)} with ${T.partner.manager}. ${T.verdict.word}`, title: `Offer ${goods(T.give)} for ${last(M.GET)}`, body: `<section>${gaugeHead(true)}<ul class="gauges">${X.gauges('target', true)}</ul></section>`,
        rows: [['Why', bullets([...T.why, T.verdict.because])], ['If you do nothing', `Your receivers stay ${ord(T.rank.before)} of ${T.rank.of}.`], ['Not known', T.unknown[0]]],
        deep: facts([['What would flip it', T.verdict.flips]]), act: btn('Open the trade', 'go', { id: 'trade' }) };
    },
    draft(S, j) {
      const a = X.advice(S.draft), [p, q] = a.list, here = D.order[a.pick - 1].label;
      return { over: `${short(j.l)}, ${a.up ? 'you are up' : 'your next pick'}`, title: a.up ? `Take ${p.name} at ${here}` : `Your pick: ${here}`, body: `<section class="pair stage" aria-label="Your list"><div class="seat"><p class="cap">Top of your list</p><div class="col" data-loop=".strip">${X.pro(p, {})}</div></div>${q ? `<div class="seat"><p class="cap">Next on it</p><div class="col">${X.pro(q, {})}</div></div>` : ''}</section>`,
        rows: [['Why', `${D.rule}${a.next ? ` ${cap(chanceSay(a.then(p)))} that he lasts until ${D.order[a.next - 1].label}.` : ''}`], ['If you do nothing', 'The clock runs out and Sleeper picks for you.'], ['Not known', luck(p)]], deep: facts([['Where from', D.source]]), act: btn('Go to the draft', 'go', { id: 'draft' }) };
    },
    window(S, j) {
      return { over: `${short(j.l)}, this summer`, title: `${F.outlook.question.replace(/\?$/, '')} in ${short(j.l)}?`, body: `<section>${seasons(S)}</section>`, rows: [['Why now', 'Every trade and every pick this summer depends on it.']], deep: facts([['Where from', `${F.outlook.source}.`]]), act: btn(`Open ${short(j.l)}`, 'team', { id: j.l.id }) };
    } };
  X.next = (S) => {
    S0 = S;
    const all = S.jobs, i = Math.max(0, all.findIndex((x) => x.id === S.job)), j = all[i], n = openRows(S).length;
    if (!j) return `<div class="scr next">${head('Nothing left to decide', n ? `Now enter ${many(n, 'change')} in Sleeper.` : 'Every call for today is made.', { over: today() })}${dock(btn(n ? 'Show the list' : 'Back to Home', 'go', { id: 'home' }))}</div>`;
    const x = SHEET[j.kind](S, j), rest = all.filter((q) => q !== j);
    return `<div class="scr next"><header>${bar(`${i + 1} of ${all.length}${n ? `, ${n} to enter in Sleeper` : ''}`)}${plate(j, x.over, x.title)}</header>
      <div class="sheet">${dock(x.act + (rest.length ? btn('Not now', 'later', { id: j.id, quiet: true }) : ''))}${x.body}${facts(x.rows)}${more('Tell me more', x.deep)}</div>
      ${rest.length ? `<aside><section class="group"><h2>After this</h2><ul class="jobs flat">${rest.map((q) => jobLine(q, undefined, true)).join('')}</ul></section></aside>` : ''}${foot()}</div>`;
  };

  // ---------- lineup: the board runs down the clock ----------
  X.lineup = (S) => {
    S0 = S;
    const l = M.byId[S.league], line = S.lines[l.id], slots = M.slots(l), p = M.plan(l, line), mv = M.rowsTo(l, line, p.to), moved = new Set(mv.map((m) => m.at)), wait = openRows(S).filter((m) => m.l === l), n = p.swaps.length, w = win(l, M.real(S, l)), t = win(l, p.to), hurt = S.all.find((j) => j.kind === 'out'), x = hurt && hurt.at.find((a) => a.l === l);
    const all = M.men(l), max = top5(Math.max(...all.map((r) => r.ceil || 0))), coming = new Set(mv.map((m) => m.in));
    const note = (r) => (M.lost(r) ? `Counted at his average, ${n1(M.usual(r.id))}. Nobody is moved for a missing number.` : r.status === 'Questionable' && !r.played ? `${cap(PRACTICE[r.practice] || 'questionable')} on Friday: counted at ${rate(r)} to play.` : '');
    const tell = (r) => (M.lost(r) ? 'no projection' : M.off(r) ? 'cannot play' : `projected ${n1(r.proj)}, ${r0(r.floor)} to ${r0(r.ceil)}`);
    const drawer = (id) => { const c = M.takers(l, line, id).slice(0, 6); return `<li class="drawer"><p>${c.length ? 'Who can take this spot' : 'Nobody on your bench can take this spot.'}</p>${c.length ? `<div class="four">${c.map((x) => `<div class="col">${magnet(x.id, { cls: 'back', act: 'put', val: x.d === null ? n1(row(l, x.id).proj) : signed(x.d, 1), sub: first(x.id), st: row(l, x.id).status, tell: x.d === null ? '' : `${signed(x.d, 1)} points` })}</div>`).join('')}</div>` : ''}<div class="row">${link(`${name(l, id)}'s page`, 'player', id)}${link('Close', 'spot', id)}</div></li>`; };
    const mark = (r) => (M.lost(r) || !M.off(r) ? reach(r, max) : `<span class="none">${r.status === 'Bye' ? 'on bye' : 'out'}</span>`);
    const spot = (id, i, { strike = false, to = '' } = {}) => {
      if (!id) return `<li class="spot"><span class="slot">${slotName(slots[i])}</span><p class="open">Empty</p></li>`;
      const r = row(l, id), open = S.sel === id, say = note(r);
      return `<li class="spot${r.played ? ' shut' : ''}${open ? ' lit' : ''}"><span class="slot">${slotName(slots[i])}</span><div class="col"${strike ? ' data-strike' : ''}>${magnet(id, { act: r.played ? 'player' : 'spot', sub: `${first(id)} ${vs(r)}`, val: pts(r), st: r.status, tell: tell(r), attr: r.played ? '' : `aria-expanded="${open}"` })}</div>${to ? `<span class="none">moves to ${to}</span>` : mark(r)}${say ? `<p class="say">${say}</p>` : ''}</li>${open ? drawer(id) : ''}`;
    };
    const comes = (m) => { const a = row(l, m.in), bench = m.from === 'BN', say = note(a); return `<li class="spot in"><span class="slot"><i class="rise" data-rise></i></span><div class="col" data-loop=".strip">${magnet(m.in, { k: bench ? undefined : null, cls: bench ? 'back' : '', sub: bench ? `${first(m.in)} ${vs(a)}` : `from ${slotName(m.from)}`, val: pts(a), st: a.status, tell: `${tell(a)}. Goes in here` })}</div>${reach(a, max)}${say ? `<p class="say">${say}</p>` : ''}</li>`; };
    const axis = `<li class="spot axis" aria-hidden="true"><span></span><span></span><span class="ticks">${[0, max / 2, max].map((v) => `<i>${r0(v)}</i>`).join('')}</span></li>`;
    const change = mv.length ? `<section class="change" aria-label="What we would change"><ol class="spots stage"><li class="tape"><b>${mv.length > 1 ? 'Changes' : 'The change'}</b><span>by ${at(M.due(l, mv.flatMap((m) => [m.in, m.out])))}</span></li>${axis}${mv.map((m) => spot(m.out, m.at, { strike: m.out && m.to === 'BN', to: m.to === 'BN' ? '' : slotName(m.to) }) + (S.sel && S.sel === m.out ? '' : comes(m))).join('')}</ol></section>` : '';
    const time = M.windows.map((t) => ({ ...t, men: line.map((id, i) => [id, i]).filter(([id, i]) => id && row(l, id).order === t.order && !moved.has(i)) })).filter((t) => t.men.length).map((t) => {
      const shut = t.at <= M.now, news = t.at - 90; return `<li class="tape time"><b>${shut ? 'Thursday' : at(t.at)}</b><span>${shut ? 'played' : news > M.now ? `inactive list at ${at(news)}` : `locks in ${left(t.at)}`}</span></li>${t.men.map(([id, i]) => spot(id, i)).join('')}`; }).join('');
    const rest = all.filter((r) => !r.taxi && !line.includes(r.id) && !coming.has(r.id)).sort((a, b) => (b.proj || 0) - (a.proj || 0)), calls = M.close(l, line);
    const clock = M.timeline(l, p.to).map((t) => `<li><b>${at(t.at)}</b><span>${t.list ? t.list.map((x) => `Is ${name(l, x.id)} playing? If not, ${x.sub ? `${name(l, x.sub)} goes in` : 'nobody can replace him'}.`).join(' ') : `${cap(many(t.locks.length, 'starter'))} ${t.locks.length > 1 ? 'lock' : 'locks'}.${t.open.length ? ` Still open: ${word(t.open.length, true)}, ${t.cover.length ? `with ${list([...t.cover.slice(0, 2).map((id) => name(l, id)), ...(t.cover.length > 2 ? [`${t.cover.length - 2} more`] : [])])} on call` : 'without cover'}.` : ''}`}</span></li>`).join('');
    const h1 = x ? `Replace ${name(l, hurt.who)} in ${short(l)}` : n ? `${cap(many(n, 'swap'))} for ${short(l)}` : wait.length ? `Enter ${many(wait.length, 'change')} for ${short(l)}` : `${short(l)} is set`;
    const make = x ? btn(`Replace ${name(l, hurt.who)}`, 'replacein', { id: l.id }) + (n > 1 ? btn(`All ${many(n, 'swap')}`, 'takeline', { id: l.id, quiet: true }) : '') : n ? btn(n > 1 ? `Take ${n === 2 ? 'both' : `all ${word(n, true)}`} swaps` : 'Take the swap', 'takeline', { id: l.id }) + (S.jobs.some((j) => j.id === `lineup-${l.id}`) ? btn('Why', 'job', { id: `lineup-${l.id}`, quiet: true }) : '') : wait.length ? btn('Show the list', 'go', { id: 'home' }) : '';
    return `<div class="scr lineup">${head(h1, `About ${w}% to beat ${l.matchup.manager} as Sleeper has it now${t > w ? `, about ${t}% with ${(n || wait.length) > 1 ? 'them' : 'it'}` : ''}. Give or take 10.`, { over: `Week ${F.week}, ${short(l)}` })}${make ? dock(make) : ''}
      <div class="main">${change}
      <section aria-label="Starters by kickoff"><ol class="spots">${change ? '' : axis}${time}</ol></section>
      <div class="side-b"><section><h2>You against ${l.matchup.manager}</h2>${versus(l, line)}</section>
      <section class="lazy" style="--h:${70 + 50 * Math.ceil(rest.length / 4)}px"><p class="tape"><b>Bench</b></p><div class="four gaps">${rest.map((r) => `<div class="col">${magnet(r.id, { cls: r.proj > 0 || M.lost(r) ? 'back' : 'ghost', sub: P[r.id].pos, val: M.lost(r) ? '?' : r.proj > 0 ? n1(r.proj) : '', st: r.status })}</div>`).join('')}</div>${key('Questionable', 'Out', 'Bye')}</section></div></div>
      <aside>${calls.length ? `<section class="group"><h2>Your call</h2><ul class="bullets">${calls.map((c) => `<li>${closeSay(c).join('. ')}.</li>`).join('')}</ul></section>` : ''}
      <section class="group"><h2>Late changes, in order</h2><ol class="clockwork">${clock}</ol></section></aside>
      ${foot()}</div>`;
  };
  // Two line-ups on one scale, with the chance that a man sits already counted.
  function versus(l, line) {
    const a = M.chance(l, line).expected, b = l.matchup.oppExpected, hi = 10 * Math.ceil(Math.max(a, b) / 10), bar = (who, v, cls) => `<div class="vs ${cls}"><span>${who}</span><span class="track"><i style="width:${(100 * v / hi).toFixed(1)}%"><b>${r0(v)}</b></i></span></div>`;
    return `<figure class="versus" role="img" aria-label="We expect ${r0(a)} points for you and ${r0(b)} for ${l.matchup.manager}.">${bar('You', a, 'us')}${bar(l.matchup.manager, b, '')}<figcaption>Points we expect, counting the chance that a man sits</figcaption></figure>`;
  }

  // ---------- team: the depth board ----------
  const LENS = { tiers: 'Tiers', age: 'Age', value: 'Value', byes: 'Byes' };
  const LENS_SAY = { tiers: (l) => `Rows are position ranks in groups of ${l.of}, one for each team. A dashed box is a starter most rivals have and you lack.`, age: () => 'Rows are the years left before players at his position usually lose value: backs 26, receivers 28, tight ends 29, quarterbacks 33.', value: () => 'Rows are trade value today.', byes: () => 'Rows are the weeks each man is off.' };
  X.team = (S) => {
    const l = M.byId[S.league], lens = M.lenses(l).includes(S.lens) ? S.lens : M.lenses(l)[0], b = M.board(l, lens), needs = M.needs(l), weak = M.worst(l), on = new Set(S.lines[l.id]), dyn = l.type === 'dynasty', want = l.id === T.league && lens === 'tiers' ? Math.min(3, Math.max(0, Math.ceil((P[M.GET].posRank || 99) / l.of) - 1)) : -1, job = S.jobs.find((j) => j.kind === 'lineup' && j.l === l), up = new Set(job ? job.p.swaps.map((s) => s.start) : []), down = new Set(job ? job.p.swaps.map((s) => s.sit) : []);
    const val = { tiers: (r) => P[r.id].posRank || '?', age: (r) => n1(P[r.id].age), value: (r) => (Number.isFinite(r.value) ? k(r.value) : '?'), byes: (r) => `wk ${P[r.id].bye}` }[lens];
    const man = (r) => `<div class="col"${up.has(r.id) ? ' data-loop=".strip" data-pad="4"' : down.has(r.id) ? ' data-strike' : ''}>${magnet(r.id, { cls: on.has(r.id) ? '' : 'back', val: val(r), st: r.status, tell: on.has(r.id) ? 'starting' : r.taxi ? 'taxi squad' : 'bench' })}</div>`;
    const ask = `<button type="button" class="open want" data-act="go" data-id="trade" aria-label="We would trade for ${last(M.GET)}, who would go here."><b class="red">${last(M.GET)}?</b></button>`;
    const bands = b.bands.map((x, i) => { const n = Math.max(...x.cols.map((c) => c.men.length + (c.hole ? 1 : 0))); return `<div${i > 2 ? ` class="lazy" style="--h:${36 + 49 * n}px"` : ''}><p class="tape"><b>${x.say}</b></p><div class="four">${x.cols.map((c) => `<div class="stack" data-pos="${c.pos}">${i === want && c.pos === P[M.GET].pos ? ask : ''}${c.men.map(man).join('')}${c.hole ? `<p class="open">No ${c.pos}</p>` : ''}</div>`).join('')}</div></div>`; }).join('');
    const taxi = b.taxi ? `<section><p class="tape dashed"><b>Taxi squad</b></p><div class="four">${b.taxi.map((c) => `<div class="stack" data-pos="${c.pos || ''}">${c.men.map(man).join('')}</div>`).join('')}</div></section>` : '', extra = b.extra.length ? `<section><p class="tape"><b>Kicker and defense</b></p><div class="four">${b.extra.map(man).join('')}</div></section>` : '';
    const h1 = needs[weak] === 'Set' ? `${short(l)} has no weak spot` : `${short(l)} is ${needs[weak] === 'Weak' ? 'short' : 'thin'} at ${POS_ONE[weak]}`;
    const say = `${cap(POS_MANY[weak])} rank ${ord(l.depth[weak].rank)} of ${l.of}. ${dyn ? `The starters as a whole rank ${ord(l.strengthRank)}, everything you own ${ord(l.valueRank)}.` : `Playoffs ${chanceSay(l.playoffPct / 100)}.`}`;
    return `<div class="scr team">${head(h1, say, { over: `${short(l)}, ${l.record}, ${ord(l.place)} of ${l.of}` })}${l.id === T.league ? dock(btn(`Open the trade for ${last(M.GET)}`, 'go', { id: 'trade' })) : job ? dock(btn(`${cap(many(job.p.swaps.length, 'swap'))} worth making`, 'job', { id: job.id })) : ''}
      <div class="main">${l.id === F.outlook.league ? `<section class="group" aria-label="The next seasons"><h2>${F.outlook.question}</h2>${seasons(S)}</section>` : ''}<div class="lens">${seg('What the rows show', 'lens', lens, M.lenses(l).map((x) => [x, LENS[x]]))}</div>
      <section class="stage" aria-label="Depth board"><div class="four heads">${POS.map((pos) => `<div><h2>${pos}</h2><p>${needs[pos] === 'Weak' ? '<b>Weak</b>' : needs[pos]}, ${ord(l.depth[pos].rank)}</p></div>`).join('')}</div>${bands}</section>${taxi}${extra}<p class="fine under">Filled: starts. Outline: on the bench.${up.size ? ' Red: what we would change.' : ''} ${LENS_SAY[lens](l)}</p>${key('Questionable', 'Out', 'Bye')}</div>
      <aside><section class="group"><h2>Against the league<span>points a week</span></h2>${ladder(l)}</section>
      ${dyn && l.picks.length ? `<section class="group"><h2>Draft picks<span>${l.picks.length} in three years</span></h2>${pickBoard(l)}</section>` : ''}</aside>${foot()}</div>`;
  };
  function ladder(l) {
    return `<ul class="ladder">${POS.map((pos) => { const d = l.depth[pos], hi = d.leagueBest * 1.04, lo = Math.min(d.points, 2 * d.leagueMedian - d.leagueBest) * 0.96, x = (v) => `${(100 * (v - lo) / (hi - lo)).toFixed(1)}%`; return `<li aria-label="${POS_MANY[pos]}: ${ord(d.rank)} of ${l.of}, ${n1(d.points)} points. League middle ${n1(d.leagueMedian)}, best ${n1(d.leagueBest)}."><b>${pos}</b><span class="rung"><i class="mid" style="left:${x(d.leagueMedian)}"></i><i class="best" style="left:${x(d.leagueBest)}"></i><i class="pin" style="left:${x(d.points)}"></i></span><span class="num">${n1(d.points)}</span><span>${ord(d.rank)}</span></li>`; }).join('')}</ul><p class="fine">Blue pin: you. Long mark: the middle team. Short mark at the right: the best.</p>`;
  }
  const R = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' };
  function pickBoard(l) {
    return `<div class="years">${[...new Set(l.picks.map((p) => p.season))].map((y) => { const here = l.picks.filter((p) => p.season === y); return `<div><h3>${y}</h3>${[1, 2, 3].map((r) => { const have = here.filter((p) => p.round === r).sort((a) => (a.from === 'own' ? -1 : 1)); return have.length ? have.map((p) => `<p class="strip ours pick"><b>${R[r]}</b>${p.from === 'own' ? '' : `<span>${p.from}</span>`}</p>`).join('') : `<p class="open pick">no ${R[r]}</p>`; }).join('')}</div>`; }).join('')}</div>`;
  }
  // Two ways through the next seasons, and how far anybody can see: calculated, measured once, a guess.
  function seasons(S) {
    const o = F.outlook, c = o.choices.find((x) => x.seasons === S.seasons) || o.choices[0];
    return `<div class="choice">${seg(o.question, 'seasons', String(c.seasons), o.choices.map((x) => [String(x.seasons), `${word(x.seasons)} seasons`]))}<h3>${c.name}</h3><p>${c.do}</p>${facts([['Why', c.why], ['What it costs', c.cost]])}<ul class="clockwork sight">${o.sight.map((x) => `<li><b>${x.when}</b><span>${x.text}<small>${cap(x.how)}</small></span></li>`).join('')}</ul><p class="fine">${o.coin} ${o.note}</p></div>`;
  }

  // ---------- trade: a table with tape down the middle ----------
  const goods = (a, my = 'a') => list(a.map((g) => (g.id ? last(g.id) : `${g.from === 'own' ? my : `${g.from}'s`} ${g.pick}`)));
  const they = (t) => `${cap(t.startsWith('they ') ? t : `they ${t}`)}.`;
  const STEP = { open: 'Open', target: 'Target', stop: 'Stop', simple: 'One pick' };
  const STEP_SAY = { open: 'A first offer.', target: 'What we aim for.', stop: 'The last offer to make.', simple: 'The simple way: one pick for one player.' };
  const limitOf = (S) => S.limits[T.league] ?? T.verdict.limit;
  X.verdict = (S) => M.verdict(M.cost(S.step), limitOf(S));
  X.because = (S) => { const c = M.cost(S.step), t = T.verdict.because.replace(/costs \d+/, `costs ${c}`); return !c ? 'You gain this season and next year.' : limitOf(S) === T.verdict.limit ? t : `${t.split('. ')[0]}. You set your limit at ${limitOf(S)}.`; };
  X.flips = (S) => { const [a, b] = M.flips(M.cost(S.step)); return b ? `With a limit under ${b} it would be "Too close to call", under ${a} "Leave it".` : 'No limit would change that.'; };
  const gaugeHead = (mine) => `<div class="gauge-head" aria-hidden="true"><span class="whose"><i class="us"></i>You${mine ? '' : `<i></i>${T.partner.manager}`}</span><span class="ways"><span>worse</span><b>no change</b><span>better</span></span></div>`;
  // What the offer changes for both. The scale stays the same from step to step, so a longer bar is a bigger change.
  X.gauges = (step, mine) => {
    const s = T.steps[step], top = (f) => 1.15 * Math.max(...M.STEPS.flatMap((x) => [Math.abs(f(T.steps[x].you)), Math.abs(f(T.steps[x].them))])), t = T.you.title;
    const rows = [['Points a week', `${n1(s.you.arrives)} of them arrive`, s.you.points, s.them.points, top((v) => v.points), 1, ''], ...(step === 'target' ? [['Title chance', `about ${r0(t.before)}% to ${r0(t.after)}%`, r0(t.after) - r0(t.before), r0(T.them.title.after) - r0(T.them.title.before), 1.3 * Math.abs(t.delta), 0, '%']] : []), ['Value next year', 'what it costs', s.you.later, s.them.later, top((v) => v.later), 0, ''], ['Market price', 'today', s.you.price, s.them.price, top((v) => v.price), 0, '']];
    return rows.map(([what, small, a, b, span, dec, unit]) => { const x = (v) => Math.max(0, Math.min(100, 50 + (50 * v) / span)), g = (who, v, cls) => `<div class="g ${cls}" role="img" aria-label="${who}: ${signed(v, dec)}${unit}"><span class="track"><i class="rng" style="left:${Math.min(50, x(v)).toFixed(1)}%;right:${(100 - Math.max(50, x(v))).toFixed(1)}%"></i><i class="pin" style="left:${x(v).toFixed(1)}%"></i></span><span class="val">${signed(v, dec)}${unit}</span></div>`; return `<li${mine ? ' class="one"' : ''}><p><b>${what}</b><span>${small}</span></p>${g('You', a, 'us')}${mine ? '' : g(T.partner.manager, b, '')}</li>`; }).join('');
  };
  X.steps = (S) => M.STEPS.map((x) => `<button type="button" data-act="step" data-id="${x}" aria-pressed="${x === S.step}">${STEP[x]}</button>`).join('');
  X.sides = (S) => {
    const s = T.steps[S.step], piece = (g, cls) => (g.id ? `<div class="col man"${cls ? '' : ' data-loop=".strip"'}>${magnet(g.id, { cls, sub: `${first(g.id)}, ${years(P[g.id].age)}`, val: P[g.id].pos })}</div>` : `<div class="col"><p class="strip pick ${cls}" data-k="k-${g.pick}"><span class="n">${g.pick}</span><span class="d"><span>${g.from === 'own' ? 'your own pick' : `from ${g.from}`}</span></span></p></div>`);
    return `<div class="side"><h2>You send</h2>${s.give.map((g) => piece(g, 'ours')).join('')}</div><div class="side"><h2>You get</h2>${s.get.map((g) => piece(g, '')).join('')}</div>`;
  };
  X.says = (S) => { const s = T.steps[S.step]; return `${STEP_SAY[S.step]} For ${T.partner.manager}: ${s.says}.`; };
  X.listen = (S) => { const r = T.steps[S.step].reasons; return bullets([...r.plus.map(they), ...r.minus.map((x) => `Against it: ${x}.`)]); };
  // How much of next year one more point is worth to you. The only number here that is yours to choose; the scale is stretched at the low end, where the verdict turns.
  const pos = (v) => Math.min(100, 100 * Math.sqrt(v / M.TOP)); X.limitAt = (x) => Math.round((M.TOP * (x / 100) ** 2) / 10) * 10;
  X.zones = (S) => { const [a, b] = M.flips(M.cost(S.step)).map(pos), v = X.verdict(S); return [['Leave it', a], ['Too close to call', b - a], ['Offer it', 100 - b]].filter(([, w]) => w > 0.5).map(([say, w]) => `<span class="${say === v ? 'on' : ''}" style="flex-grow:${w.toFixed(1)}">${w > 20 ? say : ''}</span>`).join(''); };
  X.trade = (S) => {
    const l = M.byId[T.league], v = X.verdict(S), lim = limitOf(S);
    return `<div class="scr trade"><header class="stage">${bar(`${short(l)} with ${T.partner.manager}`)}<h1 tabindex="-1" id="verdict" aria-live="polite"><span data-rule-under>${v}</span></h1><p class="lede" id="because">${X.because(S)}</p></header>${dock(btn(v === 'Leave it' ? 'Copy the offer anyway' : 'Copy the offer', 'copy', { quiet: v !== 'Offer it' }))}
      <div class="main"><section class="deal stage" id="sides" aria-label="The offer">${X.sides(S)}</section>
      <section class="steps" aria-label="How far to go"><div class="seg wide" id="steps" role="group" aria-label="Offer">${X.steps(S)}</div><p id="says">${X.says(S)}</p></section>
      <section aria-label="What it changes">${gaugeHead()}<ul class="gauges" id="gauges">${X.gauges(S.step)}</ul></section>
      <section class="limit" aria-label="What would flip it"><h2>What would flip it</h2><p>How much of next year's value would you pay for one more point a week in ${short(l)}? <b id="limit-now">${lim}</b></p>
        <div class="zones" id="zones" aria-hidden="true">${X.zones(S)}</div><input type="range" id="limit" min="0" max="100" step="1" value="${r0(pos(lim))}" aria-label="Your limit: next year's value for one more point a week" aria-valuetext="${lim}: ${v}" style="--at:${r0(pos(lim))}%"><p class="fine" id="flips">${X.flips(S)} Kept for ${short(l)}; the desk starts at ${T.verdict.limit}.</p></section></div>
      <aside><section class="group"><h2>Why ${T.partner.manager} might listen</h2><div id="listen">${X.listen(S)}</div></section>
      <section class="group">${facts([['Your side', `${T.why[0]} After it they rank ${ord(T.rank.after)} of ${T.rank.of}.`], ['Theirs', `${T.partner.team}, ${T.partner.record}, ${ord(T.partner.place)} of ${l.of}. ${T.partner.stance}.`], ['Not known', T.unknown[0]]])}</section>
      ${more('The message', `<p class="note" id="note">${X.note(S)}</p>`)}</aside>${foot()}</div>`;
  };
  X.note = (S) => { const s = T.steps[S.step], full = (a, my) => list(a.map((g) => (g.id ? P[g.id].name : `${my} ${g.pick}`))); return `${T.partner.manager}, would you take ${full(s.give, 'my')} for ${full(s.get, 'your')}? You are ${T.partner.record}, and this gives you more for next year than it costs you now.`; };

  // ---------- draft: take the top of your list ----------
  X.advice = (d) => { if (!d.a || d.a.made !== d.made) d.a = { made: d.made, ...M.advise(d.made, d.taken) }; return d.a; };
  const sur = (p) => p.name.slice(p.name.indexOf(' ') + 1), lab = (n) => D.order[n - 1].label;
  const luck = (p) => `Of players picked about here, ${p.starter}% became starters and ${p.bust}% never helped anybody.`;
  X.pro = (p, { s = null, sel = false, act = 'pro', kk = `d-${p.id}`, cls = '' } = {}) => `<button type="button" class="strip pro ${cls}" ${kk ? `data-k="${kk}"` : ''} data-act="${act}" data-id="${p.id}" style="--e:${em(sur(p))}${s === null ? '' : `;--p:${s.toFixed(2)}`}" ${s === null ? '' : `aria-pressed="${sel}"`} aria-label="${p.name}, ${POS_ONE[p.pos]}, ${ord(p.rank)} on your list, tier ${p.tier}${s === null ? '' : `, ${chanceSay(s)} to be there at your next pick`}"><span class="n">${sur(p)}</span><span class="d"><span>${s === null ? `${p.name.split(' ')[0]}, ${p.pos}` : ord(p.rank)}</span><span class="v">${s === null ? '' : chance(s)}</span></span></button>`;
  X.chips = (S) => D.order.map((o, i) => { const got = S.draft.log[i], me = o.team === M.ME, now = i === S.draft.made, who = got ? sur(M.pros[got]) : me ? 'You' : M.BOSS[o.team] || o.team; return `<div class="chip${got ? ' made' : ''}${me ? ' me' : ''}${now ? ' now' : ''}" id="chip-${i}" style="--e:${em(who)}">${o.label}<b>${who}</b></div>`; }).join('');
  X.draft = (S) => {
    const d = S.draft, a = X.advice(d), o = D.order[d.made], l = M.byId[D.league], needs = D.needs, top = a.list[0], asked = a.up && d.asked && M.pros[d.asked], man = a.up && d.sel && !d.taken.has(d.sel) ? M.pros[d.sel] : top, till = a.up ? a.next : a.pick, odds = (p) => (a.up ? a.then(p) : a.here(p)), lower = a.list.indexOf(man);
    const h1 = a.done ? 'Your draft is done' : asked ? `Now pick ${sur(asked)} in Sleeper` : !a.up ? `Your pick: ${lab(a.pick)}` : man === top ? `Take ${top.name}` : `${sur(man)} instead?`;
    const lede = a.done ? `On your roster: ${list(d.got.map((id) => `${M.pros[id].name} (${M.pros[id].pos})`))}.` : asked ? `Copied: ${asked.name}. Nothing is picked until Sleeper shows it, and then this board moves on.`
      : !a.up ? `${o.team} is up at ${o.label}. Top of your list and the chance to last: ${list(a.list.slice(0, 3).map((p) => `${sur(p)} ${chance(a.here(p))}`))}.`
      : man === top ? `Top of your list, tier ${top.tier}. In real drafts, need and position never beat that.${a.next ? ` ${cap(chanceSay(a.then(top)))} to last until ${lab(a.next)}.` : ''}` : `${cap(many(lower, 'place'))} lower on your list than ${sur(top)}. In real drafts, need and position never made up for that.`;
    const heads = POS.map((p) => `<div><h2>${p}</h2><p>${d.got.some((id) => M.pros[id].pos === p) ? 'Added' : needs[p]}, ${a.list.filter((x) => x.pos === p).length} left</p></div>`).join('');
    const wall = [...new Set(a.list.map((p) => p.tier))].sort((x, y) => x - y).map((t) => { const here = a.list.filter((p) => p.tier === t), deep = Math.max(...POS.map((p) => here.filter((x) => x.pos === p).length)); return `<div${t > 4 ? ` class="lazy" style="--h:${36 + 49 * deep}px"` : ''}><p class="tape"><b>Tier ${t}</b><span>${here.length} left</span></p><div class="four">${POS.map((pos) => `<div class="stack" data-pos="${pos}">${here.filter((p) => p.pos === pos).map((p) => `<div class="col"${a.up && !asked && p === top ? ' data-loop=".strip"' : ''}>${X.pro(p, { s: a.done ? null : odds(p), sel: a.up && p === man })}</div>`).join('')}</div>`).join('')}</div></div>`; }).join('');
    const clock = o ? `<time id="count">${UI.mmss(d.t)}</time>` : '';
    const row = a.done ? btn('Start again', 'again') + btn(`${short(l)} roster`, 'team', { id: l.id, quiet: true }) : asked ? clock + btn('Sample: go on', 'landed', { id: asked.id }) + btn('Copy again', 'copypick', { id: asked.id, quiet: true }) : a.up ? clock + btn('Copy his name', 'copypick', { id: man.id }) : clock + btn(d.playing ? 'Pause' : 'Go on', 'play', { quiet: true }) + btn('Skip to my pick', 'skip');
    return `<div class="scr draft">${head(h1, lede, { over: `${short(l)} rookie draft${o ? `, ${o.label}` : ''}`, mark: a.up && !asked && man === top })}${dock(row)}
      <div class="rail" id="rail" tabindex="0" role="group" aria-label="Pick order">${X.chips(S)}</div><div class="four heads">${heads}</div>
      <section class="stage" aria-label="Players left, by tier">${wall}<p class="fine under">${a.done ? 'Who is left after your last pick.' : `Under each name: his place on your list and the chance that he lasts until ${till ? lab(till) : 'the end'}.`} ${D.source}</p></section>
      <aside><section class="group lazy" style="--h:260px"><h2>What ${short(l)} needs</h2>${facts([...['Weak', 'Thin'].map((w) => { const p = POS.filter((x) => needs[x] === w); return p.length ? [w, `${cap(list(p.map((x) => `${POS_MANY[x]}, ${ord(l.depth[x].rank)} of ${l.of}`)))}.`] : null; }), ['And the pick?', D.rule], ['Not known', top ? luck(top) : 'How the rookies turn out.']])}</section></aside>${foot()}</div>`;
  };

  // ---------- player ----------
  X.player = (S) => {
    S0 = S;
    const id = S.player, p = P[id], roles = M.roles(id, S.lines), mine = roles.filter((x) => x.r), faced = roles.filter((x) => x.role === 'faces'), his = M.HIS[id], lead = mine.find((x) => x.role !== 'off') || mine[0], hurt = S.jobs.find((j) => j.kind === 'out');
    const pairs = (key) => S.jobs.filter((j) => j.kind === 'lineup').flatMap((j) => j.p.swaps.filter((s) => s[key] === id).map((s) => ({ ...s, l: j.l }))), ins = pairs('start'), outs = pairs('sit'), steps = hurt ? hurt.at.filter((x) => x.who === id) : [], enter = openRows(S).filter((m) => m.in === id || m.out === id), calls = L.flatMap((l) => M.close(l, S.lines[l.id])).filter((c) => c.start === id || c.sit === id), starts = mine.filter((x) => x.role === 'starts');
    const g = (a) => list([...new Set(a.map((j) => short(j.l)))]), every = hurt && (hurt.at.length === 1 ? short(hurt.at[0].l) : `all ${word(hurt.at.length, true)}`), go = (t, act, o) => btn(t, act, o);
    const [say, why, act = ''] = hurt && hurt.who === id ? [`Replace him in ${every}`, `He is ruled out and starts in ${g(hurt.at)}.`, go(`Replace him in ${every}`, 'replace', { id: hurt.id })]
      : steps.length ? [`Put him in for ${last(hurt.who)}`, `In ${g(steps)} he is the best man left on your bench.`, go(`Replace ${last(hurt.who)} in ${every}`, 'replace', { id: hurt.id })]
      : ins.length ? [`Start him in ${g(ins)}`, `${ins.map((s) => `${short(s.l)}: ${n1(s.points)} points more than ${s.sit ? name(s.l, s.sit) : 'an empty spot'}`).join('. ')}.`, go(ins.length > 1 ? 'Take both swaps' : 'Take the swap', 'takefor', { id })]
      : outs.length ? [`Sit him in ${g(outs)}`, `${outs.map((s) => `${short(s.l)}: ${name(s.l, s.start)} projects ${n1(s.points)} more`).join('. ')}.`, go('Take the swap', 'takefor', { id })]
      : enter.length ? ['Enter it in Sleeper', `${enter.map((m) => `${short(m.l)}, ${slotName(m.slot)}: ${M.rowSay(m).in} in. ${M.rowSay(m).out}`).join('. ')}.`, go('Show the list', 'go', { id: 'home' })]
      : id === M.GIVE ? [`Offer him for ${last(M.GET)} in ${short(M.byId[T.league])}`, T.verdict.because, go('Open the trade', 'go', { id: 'trade' })]
      : id === M.GET ? [`Ask ${T.partner.manager} for him in ${short(M.byId[T.league])}`, T.why[0], go('Open the trade', 'go', { id: 'trade' })]
      : calls.length ? ['Your call', `${calls.map((c) => `${short(c.l)}: ${closeSay(c).join('. ')}`).join('. ')}.`]
      : starts.length ? ['Nothing to change', `He starts in ${g(starts)}, where he should.`]
      : mine.length ? (mine.every((x) => x.role === 'off') ? ['He cannot play this week', 'Hold him. Nothing to do today.'] : ['Leave him on the bench', 'Someone better starts in every league.']) : ['He is not yours', faced.length ? `You face him in ${g(faced)}.` : 'He is on no team of yours.'];
    const seen = mine.filter((x) => M.lost(x.r) || x.r.proj > 0), max = top5(Math.max(25, ...seen.map((x) => x.r.ceil || 0))), same = seen.length > 1 && seen.every((x) => x.r.proj === seen[0].r.proj), rows = same ? seen.slice(0, 1) : seen, q = seen.find((x) => x.r.status === 'Questionable' && !x.r.played);
    const back = S.back && S.back !== 'player' ? `<button type="button" class="link goback" data-act="back">Back to ${{ home: 'Home', next: 'Next', team: 'the roster', trade: 'the trade', draft: 'the draft', lineup: 'the lineup' }[S.back]}</button><p class="crumb"><b>Sample data</b></p>` : `<p class="crumb">Player. <b>Sample data</b></p>`;
    return `<div class="scr player"><header><div class="top">${back}${lamp()}</div><div class="strip plate big${mine.length ? '' : ' back'}" data-k="p-${id}"><p>${first(id)}, ${POS_ONE[p.pos]}, ${p.team}, ${years(p.age)} years old</p><h1 tabindex="-1" style="--e:${em(last(id))}">${last(id)}</h1></div></header>${act ? dock(act) : ''}
      <div class="main"><section class="call stage"><h2>${act ? `<span data-rule-under>${say}</span>` : say}</h2><p>${why}</p></section>
      <section aria-label="Your leagues"><div class="five roles" style="--n:${L.length}">${roleRow(roles, true)}</div></section>
      ${rows.length ? `<section><h2>This week</h2><div class="duo axis" aria-hidden="true"><span></span><span class="ticks">${[0, max / 2, max].map((v) => `<i>${r0(v)}</i>`).join('')}</span><b>points</b></div>${rows.map((x) => `<div class="duo"><span>${same ? 'All leagues' : short(x.l)}</span>${reach(x.r, max)}<b>${pts(x.r)}</b></div>`).join('')}<p class="fine">Four weeks in five land on the bar. ${q ? doubt(q.l, id) : lead.r.played ? 'He has played.' : `He kicks off at ${kick(lead.r)}.`}</p></section>` : ''}
      ${his ? formChart(his) : ''}</div>
      <aside>${his ? worth(his, p) : `<section class="group"><h2>What he is worth</h2>${facts([['Superflex', p.sf === null || p.sf === undefined ? 'no price' : k(p.sf)], ['One quarterback', p.oneQb === null || p.oneQb === undefined ? 'no price' : k(p.oneQb)], [`Rank among ${POS_MANY[p.pos]}`, p.posRank ? ord(p.posRank) : 'not ranked'], ['Average', `${n1(p.ppg)} points a game`], ['Bye', `Week ${p.bye}`]], 'tight')}<p class="fine">The sample has no price or usage history for him.</p></section>`}</aside>${foot()}</div>`;
  };
  // Tape shows what his chances were worth, the pin what he scored.
  function formChart(his) {
    const max = top5(Math.max(...his.games.flatMap((g) => [g.points, g.expected]))), y = (v) => `${(100 * v / max).toFixed(1)}%`;
    return `<section><h2>Points against expectation</h2><p>${his.form}</p><div class="weeks" role="img" aria-label="Points and expected points by week. ${his.games.map((g) => `Week ${g.week}: ${r0(g.points)} against ${r0(g.expected)}`).join('. ')}."><span class="lab" style="bottom:${y(max)}">${max}</span><span class="lab" style="bottom:${y(max / 2)}">${max / 2}</span>${his.games.map((g) => `<div><i class="exp" style="bottom:${y(g.expected)}"></i><i class="gap" style="bottom:${y(Math.min(g.points, g.expected))};height:${y(Math.abs(g.points - g.expected))}"></i><i class="pin" style="bottom:${y(g.points)}"></i><small>${g.week}</small></div>`).join('')}</div><p class="fine">Tape: points his chances were worth. Pin: points he scored. Weeks ${his.games[0].week} to ${his.games[his.games.length - 1].week}.</p></section>`;
  }
  function worth(his, p) {
    const v = his.valueHistory, hi = Math.max(...v), lo = Math.min(...v), x = (i) => (100 * i) / (v.length - 1), y = (a) => 100 - (100 * (a - lo * 0.94)) / (hi * 1.02 - lo * 0.94), ch = v[v.length - 1] / v[0] - 1, max = Math.max(24, his.yours, his.market) + 2, at = (n) => `${(100 * (n - 1) / (max - 1)).toFixed(1)}%`, peak = v.indexOf(hi);
    return `<section class="group"><h2>What he is worth<span>trade value, 24 months</span></h2><p>${k(v[v.length - 1])} now, ${ch > 0 ? 'up' : 'down'} ${r0(Math.abs(ch) * 100)}% in two years. ${peak < v.length - 1 && peak > 0 ? `The high was ${k(hi)}, ${v.length - 1 - peak} months ago.` : ''}</p>
      <div class="curve" role="img" aria-label="Trade value over 24 months, from ${k(v[0])} to ${k(v[v.length - 1])}"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${v.map((a, i) => `${x(i).toFixed(2)},${y(a).toFixed(2)}`).join(' ')}"/></svg><i class="pin" style="left:100%;top:${y(v[v.length - 1]).toFixed(1)}%"></i><span style="top:${y(hi).toFixed(1)}%;left:${x(peak).toFixed(1)}%" class="${x(peak) > 60 ? 'end' : ''}">${k(hi)}</span></div><div class="ends"><span>two years ago</span><span>now</span></div></section>
      <section class="group"><h2>You against the market</h2><div class="versus-line"><i class="mk us" style="left:${at(his.yours)}"><b>You ${ord(his.yours)}</b></i><i class="mk" style="left:${at(his.market)}"><b>Market ${ord(his.market)}</b></i></div><p>${his.headline}</p></section>
      <section class="group"><h2>What would change our mind</h2>${bullets([...his.changeMind.map((c) => `${c}.`), `${his.ageCurve} He is ${years(p.age)}.`])}<p class="fine">${his.unknown}</p></section>`;
  }

  window.X = X;
})();
