// War Room, the seven boards. Each function turns the state into the HTML of one screen; app.js owns state and events.
// Marks for the grease pencil are asked for with data-* attributes inside a .stage (see pencil() in ui.js).
(function () {
  const { P, L, D, T, POS, POS_ONE, POS_MANY, short, name, last, first, row, hhmm } = M;
  const { word, ord, chance, chanceSay, odds, n1, k, signed, list, em, dot, key, magnet } = UI;
  const r0 = Math.round, X = {}, cap = (t) => t[0].toUpperCase() + t.slice(1);

  // ---------- pieces ----------
  const lamp = () => `<button type="button" class="lamp" data-act="lights">${UI.dark() ? 'Lights up' : 'Lights down'}</button>`;
  const head = (h1, lede = '', { over = '', after = '' } = {}) => `<header>${over}<div class="top"><h1 tabindex="-1">${h1}</h1>${lamp()}</div>${lede ? `<p class="lede">${lede}</p>` : ''}${after}</header>`;
  const btn = (text, act, { id = '', quiet, attr = '' } = {}) => `<button type="button" class="btn${quiet ? ' quiet' : ''}" data-act="${act}" data-id="${id}" ${attr}>${text}</button>`;
  const link = (text, act, id = '') => `<button type="button" class="link" data-act="${act}" data-id="${id}">${text}</button>`;
  const more = (title, body) => `<details class="more"><summary><span>${title}</span></summary><div>${body}</div></details>`;
  const seg = (label, act, now, all) => `<div class="seg" role="group" aria-label="${label}">${all.map(([id, text]) => `<button type="button" data-act="${act}" data-id="${id}" aria-pressed="${id === now}">${text}</button>`).join('')}</div>`;
  const DAY = { 4: 'Thu ', 8: 'Mon ' }, at = (min) => (DAY[Math.floor(min / 1440)] || '') + hhmm(min);
  const kick = (r) => at(M.clock(r.kick));
  const years = (a) => n1(a).replace('.0', '');
  const ends = (r) => `${r0(r.floor)} to ${r0(r.ceil)}`;
  const vs = (r) => (r.status === 'Bye' || !r.opp ? 'bye' : `v ${r.opp}`);
  // Floor, middle and ceiling on a shared scale: a line of tape with a pin in it.
  const reach = (r, max, cls = '') => `<span class="reach ${cls}" style="--a:${(100 * r.floor / max).toFixed(1)}%;--b:${(100 * r.ceil / max).toFixed(1)}%;--m:${(100 * r.proj / max).toFixed(1)}%"></span>`;
  const top5 = (x) => 5 * Math.ceil(x / 5);
  const swapSay = (l, s) => `${name(l, s.start)} for ${name(l, s.sit)}`;
  const give = (l, S) => { const [a, b] = M.band(l, S); return Math.max(1, r0((b - a) / 2)); };
  const foot = (S, extra = '') => `<footer class="foot"><p class="fine">${extra}Sample data: every player, team and number is invented.</p></footer>`;

  // ---------- one line per decision ----------
  // The red number is the order we would do them in.
  const season = (l) => (l.playoffPct > 85 ? 'Playoffs nearly safe' : l.playoffPct < 15 ? 'Playoffs nearly gone' : 'Playoffs still open');
  let S0 = null; // the state being drawn, for the one line that depends on the draft
  function jobLine(j, i, slim) {
    let who = short(j.l), what = '', small = '', val = '', dotted = '';
    if (j.kind === 'lineup') {
      const s = j.p.swaps[0], many = j.p.swaps.length > 1 ? `${j.p.swaps.length} swaps, by` : 'By'; what = swapSay(j.l, s);
      small = s.out ? `${dot('Out')} ${name(j.l, s.sit)} is out${j.p.swaps.length > 1 ? `. ${j.p.swaps.length} swaps in all` : ' and scores nothing'}` : `${many} ${at(j.due)}. ${season(j.l)}`; val = `+${r0(j.p.win[1]) - r0(j.p.win[0])}`;
    } else if (j.kind === 'check') { who = at(j.x.news); what = `Is ${name(j.l, j.who)} playing?`; small = `${S0.bell.has(j.id) ? 'Reminder set. ' : `${short(j.l)}. `}${j.x.sub ? `If not, ${name(j.l, j.x.sub)} goes in` : 'If not, nobody can replace him'}`; }
    else if (j.kind === 'trade') { what = `Ask ${T.partner.manager} for ${last(M.GET)}`; small = `Your receivers rank ${j.l.depth.WR.rank} of ${j.l.of}, your backs 1st`; }
    else if (j.kind === 'draft') { const a = X.advice(S0.draft), b = a.list[0]; what = `${a.up ? 'You are up' : 'You pick next'} at ${D.order[a.pick - 1].label}`; small = `Our pick: ${sur(b.p)}, ${POS_ONE[b.p.pos]}`; }
    else if (j.kind === 'window') { what = 'Pick a window: now or later'; small = 'Three plans, and their ranges overlap'; }
    return `<li>${i === undefined ? '' : `<i class="hand" data-num="${i + 1}"></i>`}<button type="button" class="strip job${slim ? ' slim' : ''}" data-k="job-${j.id}" data-act="job" data-id="${j.id}"><b>${who}</b><span>${what}${slim ? '' : `<small>${small}</small>`}</span>${val ? `<em>${val}</em>` : ''}</button></li>`;
  }

  // ---------- home ----------
  // Five tags, always in the same order. A tag hangs at the win chance and is as tall as the doubt in it.
  X.at = at;
  X.home = (S) => {
    S0 = S; if (S.scene === 'draftnight') return mayWall(S);
    const plans = L.map((l) => M.plan(l, S.lineups[l.id])), y = (v) => (100 * (S.scale.hi - v)) / (S.scale.hi - S.scale.lo);
    const now = S.jobs.filter((j) => j.kind === 'lineup'), n = now.reduce((t, j) => t + j.p.swaps.length, 0), later = S.jobs.filter((j) => j.kind === 'check'), week = S.jobs.filter((j) => j.kind === 'trade');
    const out = [...new Set(now.flatMap((j) => j.p.swaps.filter((s) => s.out).map((s) => s.sit)))], where = (id) => now.filter((j) => j.p.swaps.some((s) => s.sit === id)).map((j) => short(j.l));
    const left = M.firstKick.at - M.NOW, tags = plans.map((p) => {
      const l = p.l, w = r0(p.win[0]), t = r0(p.win[1]), [a, b] = M.band(l, p.from), up = t > w;
      return `<div class="lg"><button type="button" class="strip ours tag" data-k="lg-${l.id}" data-act="league" data-id="${l.id}" style="top:${y(b).toFixed(1)}%;height:${(y(a) - y(b)).toFixed(1)}%" aria-label="${short(l)}: about ${w}% to win, somewhere from ${r0(a)} to ${r0(b)}.${up ? ` With our swap about ${t}%.` : ''} Open the lineup."><b>${w}<small>%</small></b><span>${short(l)}</span></button>${up ? `<span class="aim" style="bottom:${(100 - y(b)).toFixed(1)}%"><i class="rise" data-rise></i><i class="hand" data-num="${t}"></i></span>` : ''}</div>`;
    }).join('');
    const todo = S.todo.filter((t) => !t.done).length, enter = S.todo.length ? `<section class="group"><h2>Enter in Sleeper<span>${S.todo.length - todo} of ${S.todo.length} done</span></h2><ul class="jobs flat">${S.todo.map((t, i) => `<li><button type="button" class="strip job" data-act="entered" data-id="${i}" aria-pressed="${t.done}"><b>${short(t.l)}</b><span>${name(t.l, t.start)} in, ${name(t.l, t.sit)} out<small>By ${at(Math.min(...[t.start, t.sit].map((id) => M.clock(row(t.l, id).kick))))}</small></span><i class="box"></i></button></li>`).join('')}</ul><p class="fine">No app may set a Sleeper lineup. We read yours back and tick these off by ourselves.</p></section>${todo && !now.length ? `<div class="dock"><div class="row">${btn('Open Sleeper', 'sleeper')}${btn('All entered', 'allin', { quiet: true })}</div></div>` : ''}` : '';
    const h1 = out.length ? `${last(out[0])} is out` : now.length ? `${left} minutes to kickoff` : todo ? 'Now enter them in Sleeper' : 'All five are set';
    const lede = out.length ? `${dot('Out')} He starts in ${list(where(out[0]))} and will score nothing. Replace him before ${at(M.firstKick.at)}.`
      : todo && !now.length ? `${word(todo)} ${todo > 1 ? 'changes' : 'change'}, ${left} minutes to the first kickoff.`
      : `Every starter can play. ${now.length ? `${word(n)} ${n > 1 ? 'swaps' : 'swap'} would help.` : later.length ? `Next: the ${at(later[0].x.news)} list.` : ''}`;
    return `<div class="scr home">${head(h1, lede)}
      <section aria-label="Win chance in all five leagues">
        <div class="wall stage"><div class="plot">${[70, 50, 30].map((v) => `<div class="line${v === 50 ? ' major' : ''}" style="top:${y(v).toFixed(1)}%"><span>${v}%</span></div>`).join('')}<div class="five">${tags}</div></div>
        <table class="feet"><thead><tr><td></td>${L.map((l) => `<th scope="col"><span class="vh">${short(l)}</span></th>`).join('')}</tr></thead><tbody><tr><th scope="row">Record</th>${L.map((l) => `<td>${l.record}</td>`).join('')}</tr><tr><th scope="row">Playoffs</th>${L.map((l) => `<td>${chance(l.playoffPct / 100)}</td>`).join('')}</tr></tbody></table></div>
        <p class="fine">Win chance this week. The taller the tag, the less sure we are; one that crosses the 50% line can go either way.</p>
      </section>
      <aside>
        ${now.length ? `<section class="group stage"><h2>${out.length ? 'Fix these first' : 'Worth doing, in this order'}<span>win chance</span></h2><ol class="jobs">${now.map((j, i) => jobLine(j, i)).join('')}</ol></section>
        <div class="dock"><div class="row">${btn(n > 1 ? `Take all ${word(n, true)} swaps` : 'Take the swap', 'takeall')}${btn('One by one', 'go', { id: 'next', quiet: true })}</div></div>` : ''}
        ${enter}
        ${later.length ? `<section class="group"><h2>Later today</h2><ul class="jobs flat">${later.map((j) => jobLine(j)).join('')}</ul></section>` : ''}
        ${week.length ? `<section class="group"><h2>This week</h2><ul class="jobs flat">${week.map((j) => jobLine(j)).join('')}</ul></section>` : ''}
      </aside>
      ${crowd(S)}
      ${sceneFoot(S)}</div>`;
  };
  const sceneFoot = (S) => `<footer class="foot"><p class="fine">Sample data: every player, team and number is invented. Show the board on</p>${seg('Moment to show', 'scene', S.scene, [['sunday', 'Game day'], ['scratch', 'Late scratch'], ['draftnight', 'Draft night']])}</footer>`;
  // The same man in several of your games.
  const ROLE = { starts: 'Starts', bench: 'Bench', taxi: 'Taxi', faces: 'Against', off: 'Out' };
  const roleRow = (list, act) => list.map((x) => { const say = x.role === 'off' ? (x.r.status === 'Bye' ? 'Bye' : 'Out') : ROLE[x.role] || '\u2013', cls = x.role || 'none'; return act && x.r ? `<button type="button" class="role ${cls}" data-act="league" data-id="${x.l.id}"><span>${short(x.l)}</span><b>${say}</b></button>` : `<div class="role ${cls}">${act ? `<span>${short(x.l)}</span>` : ''}<b>${say}</b></div>`; }).join('');
  function crowd(S) {
    const men = M.shared(S.lineups).slice(0, 4); if (!men.length) return '';
    return `<section class="group crowd"><h2>In several of your games<span>this week</span></h2><div class="five over" aria-hidden="true">${L.map((l) => `<span>${short(l)}</span>`).join('')}</div><ul class="men">${men.map((m) => `<li><button type="button" class="who" data-act="player" data-id="${m.id}"><b>${last(m.id)}</b> ${P[m.id].pos}<span>${m.on ? `starts for you ${m.on === 1 ? 'once' : m.on === 2 ? 'twice' : `${word(m.on, true)} times`}` : 'on your bench'}${m.against ? `, against you ${m.against === 1 ? 'once' : m.against === 2 ? 'twice' : `${word(m.against, true)} times`}` : ''}</span></button><div class="five" role="img" aria-label="${m.at.map((x) => `${short(x.l)}: ${x.role ? ROLE[x.role] : 'not there'}`).join(', ')}">${roleRow(m.at)}</div></li>`).join('')}</ul></section>`;
  }
  // In May there is no game to win, so the tags hang by league rank: solid for the starters, outline for everything you own.
  function mayWall(S) {
    const y = (rank) => (100 * (rank - 0.4)) / 12.6, up = S.jobs;
    const tags = L.map((l) => (l.type === 'dynasty' ? `<div class="lg"><i class="tie" style="top:${y(Math.min(l.strengthRank, l.valueRank)).toFixed(1)}%;height:${(y(Math.max(l.strengthRank, l.valueRank)) - y(Math.min(l.strengthRank, l.valueRank))).toFixed(1)}%"></i><i class="shade" style="top:calc(${y(l.valueRank).toFixed(1)}% - 14px)">${ord(l.valueRank)}</i><button type="button" class="strip ours tag rank" data-k="lg-${l.id}" data-act="team" data-id="${l.id}" style="top:calc(${y(l.strengthRank).toFixed(1)}% - 22px)" aria-label="${short(l)}: starters rank ${ord(l.strengthRank)} of ${l.of}, whole roster ${ord(l.valueRank)}. Open the roster."><b>${ord(l.strengthRank)}</b><span>${short(l)}</span></button></div>` : `<div class="lg"><p class="parked">${short(l)}<br>drafts in August</p></div>`)).join('');
    const a = X.advice(S.draft), things = `${word(up.length, true)} things to decide`;
    return `<div class="scr home">${head(a.done ? 'Your draft is done' : a.up ? 'You are on the clock' : `You pick next at ${D.order[a.pick - 1].label}`, a.done ? `${cap(things)} this week.` : `Harbor rookie draft, pick ${D.order[S.draft.made].label}. Tuesday night, ${things}.`)}
      <section aria-label="Where your dynasty rosters rank"><div class="wall may"><div class="plot">${[1, 6, 12].map((v) => `<div class="line${v === 6 ? ' major' : ''}" style="top:${y(v).toFixed(1)}%"><span>${ord(v)}</span></div>`).join('')}<div class="five">${tags}</div></div></div>
      <p class="fine">Solid tag: where your starters rank. Outline: where everything you own ranks, picks included. A solid tag above its outline is a team built for this year.</p></section>
      <aside><section class="group stage"><h2>In this order</h2><ol class="jobs">${up.map((j, i) => jobLine(j, i)).join('')}</ol></section><div class="dock"><div class="row">${a.done ? '' : btn('Go to the draft', 'go', { id: 'draft' })}${btn('One by one', 'go', { id: 'next', quiet: !a.done })}</div></div></aside>
      ${sceneFoot(S)}</div>`;
  }

  // ---------- next best action ----------
  // Of 100 games like this one: won as it stands, won only with the change, lost.
  function pegs(a, b) {
    const set = (x, y) => Array.from({ length: Math.max(0, y - x) }, (_, i) => `M${5 + ((x + i) % 10) * 10} ${5 + Math.floor((x + i) / 10) * 10}h0`).join('');
    return `<svg class="pegs" viewBox="0 0 100 100" role="img" aria-label="Of 100 games like this you win about ${a} as it stands and ${b} with the change."><path class="hole" d="${set(Math.max(a, b), 100)}"/><path class="won" d="${set(0, Math.min(a, b))}"/><path class="gain" d="${set(a, b)}"/></svg>`;
  }
  const facts = (rows, cls = '') => `<dl class="facts ${cls}">${rows.filter(Boolean).map(([t, d]) => `<div><dt>${t}</dt><dd>${d}</dd></div>`).join('')}</dl>`;
  const bullets = (a) => `<ul class="bullets">${a.filter(Boolean).map((x) => `<li>${x}</li>`).join('')}</ul>`;
  const plate = (j, over, title) => `<div class="strip plate" data-k="job-${j.id}"><p>${over}</p><h1 tabindex="-1">${title}</h1></div>`;

  function swapSheet(S, j) {
    const l = j.l, p = j.p, s = p.swaps[0], a = row(l, s.start), b = row(l, s.sit), max = top5(Math.max(a.ceil, b.ceil)), w0 = r0(p.win[0]), w1 = r0(M.win(l, s.to)), pm = give(l, p.from), by = M.due([s], l), him = POS_MANY[P[s.start].pos], shy = l.roster.find((r) => !r.taxi && M.pending(r) && r.proj > a.proj && !s.to.some((x) => x.id === r.id) && M.swap(l, p.from, s.sit, r.id)), slot = p.from.find((x) => x.id === s.sit).slot;
    const line = (id, r, strong) => `<div class="duo"><span>${name(l, id)}</span>${reach(r, max)}<b>${r.proj ? n1(r.proj) : '0'}</b></div>`;
    return { over: `${short(l)}, by ${at(by)}`, title: `Start ${name(l, s.start)} over ${name(l, s.sit)}`, body: `
      <section class="pair stage" aria-label="The swap"><div class="seat"><p class="cap">Starting at ${M.SLOT_FULL[slot] || M.POS_ONE[slot]}</p><div class="col" id="seat" data-strike>${magnet(s.sit, { sub: `${first(s.sit)} ${vs(b)}`, val: kick(b), st: b.status })}</div></div><div class="seat"><p class="cap">On your bench</p><div class="col" data-loop=".strip" data-to="#seat" data-flat data-bow="4">${magnet(s.start, { cls: 'back', sub: `${first(s.start)} ${vs(a)}`, val: kick(a), st: a.status })}</div></div></section>
      <section class="duel" aria-label="Projected points, low to high"><div class="duo axis" aria-hidden="true"><span></span><span class="ticks">${[0, max / 2, max].map((v) => `<i>${r0(v)}</i>`).join('')}</span><b>points</b></div>${line(s.start, a)}${line(s.sit, b)}</section>
      <section class="worth">${pegs(w0, w1)}<div><h2>${w1 - w0 === 1 ? 'One more win' : `${word(w1 - w0)} more wins`} in 100</h2><p>Play this game 100 times and you win about ${w0}. With the swap, about ${w1}.</p><p class="fine">Give or take ${pm}: the projections themselves can be that far off.</p></div></section>`,
    rows: [
      ['If you do nothing', s.out ? `${name(l, s.sit)} stays in and scores nothing. Your chance stays near ${w0}%.` : `${name(l, s.sit)} starts. You can change your mind until ${at(by)}.`],
      ['Why', bullets([
        s.out ? `${name(l, s.sit)} was ruled out at ${at(M.newsAt(b))}.` : s.wait ? `He projects ${n1(a.proj)} against ${n1(b.proj)}. If he plays, he outscores ${name(l, s.sit)} ${odds(s.sure)}.` : `${n1(s.points)} points more on average in ${short(l)}'s scoring. He outscores ${name(l, s.sit)} ${odds(s.sure)}.`,
        s.wait ? `But he is questionable, and ${him} listed that way played ${r0(M.plays(s.start) * 100)}% of the time from 2016 to 2024. Counting that, he adds ${n1(s.points)} points.` : '',
        s.wait && s.wait.sub ? `If he sits, ${name(l, s.wait.sub)} goes in at ${at(s.wait.news)}.` : '',
        shy ? `Not ${name(l, shy.id)}, who projects ${n1(shy.proj)}: he is questionable, and ${POS_MANY[P[shy.id].pos]} listed that way played ${r0(M.plays(shy.id) * 100)}% of the time from 2016 to 2024.` : '',
        a.status === 'Questionable' && !s.wait ? `He was questionable, but he is not on the ${at(M.newsAt(a))} inactive list.` : '',
        a.order > b.order && !s.out && !s.wait ? `He plays later (${kick(a)}), so you give up seeing ${name(l, s.sit)} first. That costs nothing here.` : ''])]],
    deep: facts([
      ['The game', `You ${r0(M.points(l, s.to))}, ${l.matchup.opponent} ${r0(l.matchup.oppProj)}. A lineup usually lands within about ${r0(Math.sqrt(M.variance(l, p.to)))} points of its projection, so no lead is safe.`],
      ['How sure', `We let the gap between the teams be wrong by 5 points either way. That alone moves your chance from ${r0(M.band(l, p.from)[0])}% to ${r0(M.band(l, p.from)[1])}% today.`],
      p.left.length ? ['Left alone', p.left.map((x) => leftSay(l, x)).join(' ')] : null,
      ['Not known', 'Weather at kickoff, and who the coaches will really use.']]),
    act: btn('Take it', 'take', { id: j.id }) };
  }
  const leftSay = (l, x) => (x.why === 'flip' ? `${name(l, x.start)} or ${name(l, x.sit)} is a coin flip, ${n1(x.points)} points apart. Keep who you like.` : `${name(l, x.start)} projects ${n1(x.points)} more than ${name(l, x.sit)}, but he is questionable until ${at(x.wait.news)} and by then nobody can replace him.`);

  const SHEET = {
    lineup: swapSheet,
    check(S, j) {
      const l = j.l, x = j.x, r = row(l, j.who), gone = M.plan(l, S.lineups[l.id]).to.map((s) => (s.id === j.who ? { slot: s.slot, id: null } : s)), w0 = r0(M.win(l, gone)), w1 = r0(M.win(l, x.after));
      return { over: `${short(l)}, at ${at(x.news)}`, title: `Check that ${name(l, j.who)} is playing`, body: `
        <section class="pair stage" aria-label="If he sits"><div class="seat"><p class="cap">Plays, or not</p><div class="col" id="seat">${magnet(j.who, { sub: `${first(j.who)} ${vs(r)}`, val: kick(r), st: r.status })}</div></div>${x.sub ? `<div class="seat"><p class="cap">Ready to step in</p><div class="col" data-loop=".strip" data-to="#seat" data-flat data-bow="4">${magnet(x.sub, { cls: 'back', sub: `${first(x.sub)} ${vs(row(l, x.sub))}`, val: kick(row(l, x.sub)) })}</div></div>` : ''}</section>
        <section class="worth">${pegs(w0, w1)}<div><h2>If he sits, ${word(w1 - w0, true)} wins in 100 hang on it</h2><p>Forget it and his spot scores nothing: about ${w0} wins. Move ${x.sub ? name(l, x.sub) : 'someone'} in and it is about ${w1}.</p></div></section>`,
      rows: [['If you do nothing', `Fine if he plays. ${cap(POS_MANY[P[j.who].pos])} listed as questionable played ${r0(M.plays(j.who) * 100)}% of the time from 2016 to 2024.`], ['When', `The inactive list comes out 90 minutes before his ${kick(r)} kickoff.`]],
      deep: facts([['Not known', 'Whether he plays his usual share if he does play.']]),
      act: btn(S.bell.has(j.id) ? `Reminder set for ${at(x.news)}` : `Remind me at ${at(x.news)}`, 'bell', { id: j.id, attr: S.bell.has(j.id) ? 'disabled' : '' }) };
    },
    trade(S, j) {
      const d = M.deal(['2028.2'], []), v = (m) => d.you[m], h = (x) => signed(100 * r0(x / 100));
      return { over: 'Granite, no deadline', title: `Ask ${T.partner.manager} for ${last(M.GET)}`, body: `
        <section class="pair stage" aria-label="The trade"><div class="seat"><p class="cap">You send</p><div class="col">${magnet(M.GIVE, { cls: 'ours', val: 'RB' })}</div></div><div class="seat"><p class="cap">You get</p><div class="col" data-loop=".strip">${magnet(M.GET, { val: 'WR' })}</div></div></section>${gaugeHead(true)}<ul class="gauges">${X.gauges(d, true)}</ul>`,
      rows: [['What it is worth', `This season almost nothing: ${signed(v('points').mid, 1)} points a week, give or take ${n1((v('points').hi - v('points').lo) / 2)}. In two years about ${h(v('future').mid)} in value; half the outcomes land between ${h(v('future').lo)} and ${h(v('future').hi)}.`], ['If you do nothing', `Your receivers stay ${ord(j.l.depth.WR.rank)} of ${j.l.of} and ${last(M.GIVE)}, a 26-year-old back, gets a year older.`], ['Why', bullets(T.why.slice(0, 2))]],
      deep: facts([['Your limit', 'Open with a straight swap. Your 2028 2nd is fair. Stop before a 1st.'], ['Not known', `Whether ${T.partner.manager} wants to talk. Sleeper never shows the offers she turned down.`]]),
      act: btn('Open the trade', 'go', { id: 'trade' }) };
    },
    draft(S, j) {
      const a = X.advice(S.draft), b = a.list[0];
      return { over: `Harbor, ${a.up ? 'on the clock' : 'next pick'}`, title: `Take ${b.p.name.split(' ').slice(1).join(' ')} at ${D.order[a.pick - 1].label}`, body: `<section class="pair stage" aria-label="The pick"><div class="seat"><p class="cap">Our pick</p><div class="col" data-loop=".strip">${X.pro(b.p, {})}</div></div><div class="seat"><p class="cap">Next best</p><div class="col">${X.pro(a.list[1].p, {})}</div></div></section>`,
      rows: [['Why', X.whyPick(b, a, M.available(S.draft.taken), a.next ? D.order[a.next - 1].label : null)], ['If you do nothing', 'The clock runs out and Sleeper picks for you.']], deep: facts([['Not known', 'Rookies vary widely: about half the picks in this range never become starters.']]), act: btn('Go to the draft', 'go', { id: 'draft' }) };
    },
    window(S, j) {
      return { over: 'Summit, this summer', title: 'Pick a window for Summit', body: `<section>${plans()}</section>`, rows: [['Why now', 'Every trade and pick this summer depends on it.'], ['If you do nothing', 'You stay in the middle: too good for a high pick, not good enough to win.']], deep: facts([['How sure', 'Not very. The ranges overlap in every year after the first, so no plan is clearly best.']]), act: btn('Open Summit', 'team', { id: j.l.id }) };
    } };

  X.next = (S) => {
    S0 = S;
    const all = S.jobs, i = Math.max(0, all.findIndex((x) => x.id === S.job)), j = all[i];
    if (!j) return `<div class="scr next">${head('Nothing left to do', 'Every call for today is made.')}<section><p>Your lineups are as good as we can make them. The next news is on Home.</p></section><div class="dock"><div class="row">${btn('Back to Home', 'go', { id: 'home' })}</div></div></div>`;
    const x = SHEET[j.kind](S, j), rest = all.filter((q) => q !== j);
    return `<div class="scr next"><header><div class="top"><p class="crumb">${i + 1} of ${all.length}${j.when === 'now' ? ', best first' : ''}</p>${lamp()}</div>${plate(j, x.over, x.title)}</header>
      <div class="sheet">${x.body}${facts(x.rows)}${more('Tell me more', x.deep)}<div class="dock"><div class="row">${x.act}${rest.length ? btn('Not now', 'later', { id: j.id, quiet: true }) : ''}</div></div></div>
      ${rest.length ? `<aside><section class="group"><h2>After this</h2><ul class="jobs flat">${rest.map((q) => jobLine(q, undefined, true)).join('')}</ul></section></aside>` : ''}</div>`;
  };

  // ---------- lineup: the board runs down the clock ----------
  X.lineup = (S) => {
    const l = M.byId[S.league], cur = S.lineups[l.id], p = M.plan(l, cur), maybe = p.swaps.filter((s) => s.wait).map((s) => name(l, s.start)), by = new Map(p.swaps.map((s) => [s.sit, s])), pm = give(l, cur), w = r0(p.win[0]), job = S.all.find((j) => j.kind === 'lineup' && j.l === l);
    const max = top5(Math.max(...l.roster.map((r) => r.ceil))), on = new Set(cur.map((s) => s.id));
    const tell = (r) => `projected ${n1(r.proj)}, ${ends(r)}`;
    const drawer = (s) => { const c = M.takers(l, cur, s.id).slice(0, 6); return `<li class="drawer"><p>${c.length ? `Who can take this spot` : 'Nobody on your bench can take this spot.'}</p>${c.length ? `<div class="four">${c.map((x) => `<div class="col">${magnet(x.id, { cls: 'back', act: 'put', val: signed(x.d, 1), sub: first(x.id), st: row(l, x.id).status, tell: `${signed(x.d, 1)} points` })}</div>`).join('')}</div>` : ''}<div class="row">${link(`${name(l, s.id)}'s page`, 'player', s.id)}${link('Close', 'spot', s.id)}</div></li>`; };
    const spot = (s) => {
      const r = row(l, s.id), shut = M.locked(r), sw = by.get(s.id), open = S.sel === s.id;
      return `<li class="spot${shut ? ' shut' : ''}${open ? ' lit' : ''}"><span class="slot">${M.SLOT_NAME[s.slot]}</span><div class="col"${sw ? ' data-strike' : ''}>${magnet(s.id, { act: shut ? 'player' : 'spot', sub: `${first(s.id)} ${vs(r)}`, val: n1(r.proj), st: r.status, tell: tell(r), attr: shut ? '' : `aria-expanded="${open}"` })}</div>${reach(r, max)}</li>${open ? drawer(s) : ''}`;
    };
    const comes = (s, i) => { const a = row(l, s.start); return `<li class="spot in"><span class="slot"><i class="rise" data-rise></i></span><div class="col" data-loop=".strip">${magnet(s.start, { cls: 'back', act: 'take', attr: `data-job="${job.id}" data-n="${i + 1}"`, sub: `${first(s.start)} ${a.order === row(l, s.sit).order ? vs(a) : kick(a)}`, val: n1(a.proj), st: a.status, tell: `${tell(a)}. Put him in` })}</div>${reach(a, max)}</li>`; };
    const axis = `<li class="spot axis" aria-hidden="true"><span></span><span></span><span class="ticks">${[0, max / 2, max].map((v) => `<i>${r0(v)}</i>`).join('')}</span></li>`;
    const change = p.swaps.length ? `<section class="change" aria-label="The change"><ol class="spots stage"><li class="tape"><b>${p.swaps.length > 1 ? 'Changes' : 'The change'}</b><span>by ${at(job.due)}</span></li>${axis}${p.swaps.map((s, i) => { const at = cur.find((x) => x.id === s.sit); return (at ? spot(at) : '') + (S.sel === s.sit ? '' : comes(s, i)); }).join('')}</ol></section>` : '';
    const time = M.windows.map((t) => ({ ...t, men: cur.filter((s) => s.id && row(l, s.id).order === t.order && !by.has(s.id)) })).filter((t) => t.men.length).map((t) => {
      const shut = t.at <= M.NOW, mins = t.at - M.NOW, say = shut ? 'played' : mins < 60 ? `locks in ${mins} minutes` : t.at - 90 > M.NOW ? `inactive list at ${at(t.at - 90)}` : '';
      return `<li class="tape time"><b>${shut ? 'Thursday' : at(t.at)}</b><span>${say}</span></li>${t.men.map(spot).join('')}`; }).join('');
    const skip = new Set(p.swaps.map((s) => s.start)), rest = l.roster.filter((r) => !r.taxi && !on.has(r.id) && !skip.has(r.id)).sort((a, b) => b.proj - a.proj);
    const alone = [...p.left.map((x) => `<li>${leftSay(l, x)}</li>`), ...p.late.map((id) => `<li>${name(l, id)} would have been the better start, but he played on Thursday.</li>`)];
    const clock = M.timeline(l, p.to).map((t) => `<li><b>${at(t.at)}</b><span>${t.list ? t.list.map((x) => `${name(l, x.id)}'s list. If he is out, ${x.sub ? `${name(l, x.sub)} goes in and you lose ${n1(x.cost)} points` : 'nobody can replace him'}.`).join(' ') : `${t.locks.length ? `${word(t.locks.length)} ${t.locks.length > 1 ? 'starters lock' : 'starter locks'}${t.locks.length < 3 ? `: ${list(t.locks.map((id) => name(l, id)))}` : ''}.` : 'None of yours.'}${t.open.length ? ` ${t.cover.length ? `Still open: ${word(t.open.length, true)}, with ${list([...t.cover.slice(0, 2).map((id) => name(l, id)), ...(t.cover.length > 2 ? [`${t.cover.length - 2} more`] : [])])} on call.` : `The last ${word(t.open.length, true)} have no cover.`}` : ''}`}</span></li>`).join('');
    return `<div class="scr lineup">${head(`${short(l)} lineup`, `About ${w}% to beat ${l.matchup.manager}, give or take ${pm}.`)}
      <div class="main">${change}
      <section aria-label="Starters by kickoff"><ol class="spots">${change ? '' : axis}${time}</ol></section>
      <div class="side-b"><section><h2>You against ${l.matchup.manager}</h2>${versus(l, p.from)}</section>
      <section class="lazy" style="--h:${70 + 50 * Math.ceil(rest.length / 4)}px"><p class="tape"><b>Bench</b></p><div class="four gaps">${rest.map((r) => `<div class="col">${magnet(r.id, { cls: r.proj > 0 ? 'back' : 'ghost', sub: P[r.id].pos, val: r.proj > 0 ? n1(r.proj) : '', st: r.status })}</div>`).join('')}</div>${key('Questionable', 'Out', 'Bye')}</section></div></div>
      <aside>${job ? `<div class="dock"><p><b class="num">+${n1(p.points[1] - p.points[0])} points</b>${maybe.length ? `, counting that ${list(maybe)} may sit` : ''}. Win chance about ${w}% to ${r0(p.win[1])}%.</p><div class="row">${btn(p.swaps.length > 1 ? `Take ${p.swaps.length === 2 ? 'both' : 'all'} swaps` : 'Take the swap', 'take', { id: job.id })}${S.jobs.includes(job) ? btn('Why', 'job', { id: job.id, quiet: true }) : ''}</div></div>` : `<p class="done"><i class="tickbox stage"><i data-tick></i></i><span>Nothing left to change. This is the best lineup you can still set.${S.todo.some((t) => t.l === l && !t.done) ? ` Enter it in Sleeper: ${S.todo.filter((t) => t.l === l && !t.done).map((t) => `${name(l, t.start)} in, ${name(l, t.sit)} out`).join('; ')}.` : ''}</span></p>`}
      ${alone.length ? `<section class="group"><h2>Left alone</h2><ul class="bullets">${alone.join('')}</ul></section>` : ''}
      <section class="group"><h2>Late changes, in order</h2><ol class="clockwork">${clock}</ol></section></aside>
      ${foot(S)}</div>`;
  };
  // Two lineups on one scale. Two thirds of weeks land inside the bar.
  function versus(l, cur) {
    const me = { m: M.total(l, cur), s: Math.sqrt(M.variance(l, cur)) }, them = { m: l.matchup.oppProj, s: l.matchup.oppSd }, lo = 10 * Math.floor(Math.min(me.m - me.s, them.m - them.s) / 10), hi = 10 * Math.ceil(Math.max(me.m + me.s, them.m + them.s) / 10), x = (v) => `${(100 * (v - lo) / (hi - lo)).toFixed(1)}%`;
    const bar = (who, t, cls) => `<div class="vs ${cls}"><span>${who}</span><span class="track"><i style="left:${x(t.m - t.s)};right:calc(100% - ${x(t.m + t.s)})"><b style="left:${(50).toFixed(0)}%">${r0(t.m)}</b></i></span></div>`;
    return `<figure class="versus" role="img" aria-label="You project ${r0(me.m)}, most weeks ${r0(me.m - me.s)} to ${r0(me.m + me.s)}. ${l.matchup.manager} projects ${r0(them.m)}, most weeks ${r0(them.m - them.s)} to ${r0(them.m + them.s)}.">${bar('You', me, 'us')}${bar(l.matchup.manager, them, '')}<figcaption>Two weeks in three land inside the bar: ${lo} to ${hi} points</figcaption></figure>`;
  }

  // ---------- team: the depth board ----------
  const LENS = [['tiers', 'Tiers'], ['age', 'Age'], ['value', 'Value'], ['byes', 'Byes']];
  const LENS_SAY = { tiers: (l) => `Rows are position ranks in groups of ${l.of}, one for each team. A dashed box is a starter most rivals have and you lack.`, age: () => 'Rows are the years left before players at his position usually lose value: backs 26, receivers 28, tight ends 29, quarterbacks 33.', value: () => 'Rows are trade value today.', byes: () => 'Rows are the weeks each man is off.' };
  X.team = (S) => {
    const l = M.byId[S.league], b = M.board(l, S.lens), needs = M.needs(l), on = new Set(S.lineups[l.id].map((s) => s.id)), dyn = l.type === 'dynasty', want = l.id === T.league, job = S.jobs.find((j) => j.kind === 'lineup' && j.l === l), up = new Set(job ? job.p.swaps.map((s) => s.start) : []), down = new Set(job ? job.p.swaps.map((s) => s.sit) : []);
    const val = { tiers: (r) => P[r.id].posRank, age: (r) => n1(P[r.id].age), value: (r) => k(r.value), byes: (r) => `wk ${P[r.id].bye}` }[S.lens];
    const man = (r) => `<div class="col"${up.has(r.id) ? ' data-loop=".strip" data-pad="4"' : down.has(r.id) ? ' data-strike' : ''}>${magnet(r.id, { cls: on.has(r.id) ? '' : 'back', val: val(r), st: r.status, tell: on.has(r.id) ? 'starting' : r.taxi ? 'taxi squad' : 'bench' })}</div>`;
    const hole = (band, c) => (want && c.pos === 'WR' && band === 0 ? `<button type="button" class="open want" data-act="go" data-id="trade" aria-label="Hole at receiver. We would trade for ${last(M.GET)}."><b class="red">${last(M.GET)}?</b></button>` : `<p class="open">No ${c.pos}</p>`);
    const bands = b.bands.map((x, i) => { const n = Math.max(...x.cols.map((c) => c.men.length + (c.hole ? 1 : 0))); return `<div${i > 2 ? ` class="lazy" style="--h:${36 + 49 * n}px"` : ''}><p class="tape"><b>${x.say}</b></p><div class="four">${x.cols.map((c) => `<div class="stack">${c.men.map(man).join('')}${c.hole ? hole(i, c) : ''}</div>`).join('')}</div></div>`; }).join('');
    const taxi = b.taxi ? `<section><p class="tape dashed"><b>Taxi squad</b></p><div class="four">${b.taxi.map((c) => `<div class="stack">${c.men.map(man).join('')}</div>`).join('')}</div></section>` : '';
    const extra = b.extra.length ? `<section><p class="tape"><b>Kicker and defense</b></p><div class="four">${b.extra.map(man).join('')}</div></section>` : '';
    const say = dyn ? `${l.record}, ${ord(l.place)} of ${l.of}. Starters rank ${ord(l.strengthRank)}, everything you own ${ord(l.valueRank)}. Average age ${n1(l.avgAge)}.` : `${l.record}, ${ord(l.place)} of ${l.of}. Playoffs ${chanceSay(l.playoffPct / 100)}.`;
    return `<div class="scr team">${head(`${short(l)} roster`, say)}
      <div class="main"><div class="lens">${seg('What the rows show', 'lens', S.lens, LENS)}</div>
      <section class="stage" aria-label="Depth board"><div class="four heads">${POS.map((pos) => `<div><h2>${pos}</h2><p>${needs[pos] === 'Hole' ? '<b>Hole</b>' : needs[pos]}, ${ord(l.depth[pos].rank)}</p></div>`).join('')}</div>${bands}</section>${taxi}${extra}<p class="fine under">${LENS_SAY[S.lens](l)} White is a starter, grey is on the bench${up.size ? ', red is what we would change' : ''}.</p>${key('Questionable', 'Out', 'Bye')}</div>
      <aside><section class="group"><h2>Against the league<span>points a week</span></h2>${ladder(l)}</section>
      ${l.id === M.F.outlook.league ? `<section class="group"><h2>Which window?<span>title chance</span></h2>${plans()}</section>` : ''}
      ${dyn ? `<section class="group"><h2>Draft picks<span>${l.picks.length} in three years</span></h2>${pickBoard(l)}</section>` : ''}
      ${want ? `<div class="dock"><div class="row">${btn(`Open the trade for ${last(M.GET)}`, 'go', { id: 'trade' })}</div></div>` : job ? `<div class="dock"><div class="row">${btn(`Start ${name(l, job.p.swaps[0].start)} over ${name(l, job.p.swaps[0].sit)}`, 'job', { id: job.id })}</div></div>` : ''}</aside>${foot(S)}</div>`;
  };
  function ladder(l) {
    return `<ul class="ladder">${POS.map((pos) => { const d = l.depth[pos], hi = d.leagueBest * 1.04, lo = Math.min(d.points, 2 * d.leagueMedian - d.leagueBest) * 0.96, x = (v) => `${(100 * (v - lo) / (hi - lo)).toFixed(1)}%`; return `<li aria-label="${POS_MANY[pos]}: ${ord(d.rank)} of ${l.of}, ${n1(d.points)} points. League middle ${n1(d.leagueMedian)}, best ${n1(d.leagueBest)}."><b>${pos}</b><span class="rung"><i class="mid" style="left:${x(d.leagueMedian)}"></i><i class="best" style="left:${x(d.leagueBest)}"></i><i class="pin" style="left:${x(d.points)}"></i></span><span class="num">${n1(d.points)}</span><span>${ord(d.rank)}</span></li>`; }).join('')}</ul><p class="fine">Blue pin: you. Long mark: the middle team. Short mark at the right: the best.</p>`;
  }
  const R = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' };
  function pickBoard(l) {
    return `<div class="years">${[...new Set(l.picks.map((p) => p.season))].map((y) => { const here = l.picks.filter((p) => p.season === y); return `<div><h3>${y}</h3>${[1, 2, 3].map((r) => { const have = here.filter((p) => p.round === r).sort((a) => (a.from === 'own' ? -1 : 1)); return have.length ? have.map((p) => `<p class="strip ours pick"><b>${R[r]}</b>${p.from === 'own' ? '' : `<span>${p.from}</span>`}</p>`).join('') : `<p class="open pick">no ${R[r]}</p>`; }).join('')}</div>`; }).join('')}</div>`;
  }
  // Three plans, three years. A bar is the range of title chances, the pin our best guess.
  function plans() {
    const o = M.F.outlook, hi = Math.max(...o.plans.flatMap((p) => p.high)), x = (v) => `${(100 * v / hi).toFixed(1)}%`;
    return `<div class="plans"><div class="yr" aria-hidden="true"><span></span>${o.years.map((y) => `<span>${y}</span>`).join('')}</div>${o.plans.map((p) => `<div class="yr"><b>${p.name}</b>${o.years.map((y, i) => `<span role="img" aria-label="${y}: ${n1(p.title[i])}%, somewhere from ${n1(p.low[i])} to ${n1(p.high[i])}"><i style="--a:${x(p.low[i])};--b:${x(p.high[i])};--m:${x(p.title[i])}"><small>${p.title[i] < 1 ? '<1' : r0(p.title[i])}%</small></i></span>`).join('')}</div>`).join('')}<p class="fine">Taller bars are wider guesses. They overlap in every year after ${o.years[0]}, so the plans are not far apart.</p></div>`;
  }

  // ---------- trade: a table with tape down the middle ----------
  const GAUGE = [['market', 'Market price', 'today', 4400, 0], ['points', 'Points a week', 'this season', 3.2, 1], ['title', 'Title chance', 'this season', 3.2, 1], ['future', 'Long-term value', 'in two years', 5600, 0]];
  const tone = (g) => (g.lo > 0 ? 'better' : g.hi < 0 ? 'worse' : Math.abs(g.mid) * 4 < g.hi - g.lo ? 'even' : g.mid > 0 ? 'leans yours' : 'leans hers');
  const near = (x, d) => (d ? signed(x, 1) : signed(Math.round(x / 50) * 50));
  const gaugeHead = (mine) => `<div class="gauge-head" aria-hidden="true"><span class="whose"><i class="us"></i>You${mine ? '' : `<i></i>${T.partner.manager}`}</span><span class="ways"><span>worse</span><b>no change</b><span>better</span></span></div>`;
  X.gauges = (d, mine) => GAUGE.map(([id, what, when, span, dec]) => {
    const y = d.you[id], t = d.them[id], x = (v) => Math.max(0, Math.min(100, 50 + (50 * v) / span)).toFixed(1), unit = id === 'title' ? '%' : '';
    const row = (who, g, cls) => `<div class="g ${cls}" role="img" aria-label="${who}: ${near(g.mid, dec)}${unit}, half the time between ${near(g.lo, dec)} and ${near(g.hi, dec)}"><span class="track"><i class="rng" style="left:${x(g.lo)}%;right:${(100 - x(g.hi)).toFixed(1)}%"></i><i class="pin" style="left:${x(g.mid)}%"></i></span><span class="val">${near(g.mid, dec)}${unit}</span></div>`;
    return `<li${mine ? ' class="one"' : ''}><p><b>${what}</b><span>${when}</span></p>${row('You', y, 'us')}${mine ? '' : row(T.partner.manager, t, '')}</li>`;
  }).join('');
  X.dial = (d, w) => {
    const v = M.verdict(d, w), z = []; for (let i = 0; i < 100; i++) { const say = M.verdict(d, (i + 0.5) / 100).say; if (z.length && z[z.length - 1].say === say) z[z.length - 1].n++; else z.push({ say, n: 1 }); }
    return { v, zones: z.map((s) => `<span class="${s.say === v.say ? 'on' : ''}" style="flex-grow:${s.n}">${s.n > 17 ? s.say : ''}</span>`).join('') };
  };
  X.reason = (d, w, v) => { const m = v.score; if (m >= 2) return 'You gain years ahead and lose nothing now.'; if (m >= 1) return 'Ahead over two years, about even this season.'; if (m >= 0.5) return 'The gain is smaller than the doubt.'; return d.you.future.mid > 900 ? 'This season matters more to you, and it does little for that.' : d.you.market.mid < -1000 ? `You pay ${k(-Math.round(d.you.market.mid / 100) * 100)} too much and are no better off in two years.` : 'It costs more than it brings.'; };
  X.steps = (S) => M.OFFERS.map((o) => { const on = M.sameOffer(S.trade, o); return `<button type="button" data-act="offer" data-id="${o.id}" aria-pressed="${on}"><b>${o.step}</b><span>${o.add ? `add ${o.id === 'first' ? 'a 1st' : 'a 2nd'}` : 'straight up'}</span></button>`; }).join('');
  X.sides = (S) => {
    const pk = (p, cls) => `<div class="col"><button type="button" class="strip pick ${cls}" data-k="k-${p.key}" data-act="pickoff" data-id="${p.key}" aria-label="${p.say}. Take it off the table."><span class="n">${p.say}</span><span class="d"><span>${p.from ? `from ${p.from}` : cls ? 'your pick' : 'her pick'}</span></span></button></div>`;
    const mine = S.trade.give.map((x) => M.PICKS.mine.find((p) => p.key === x)), hers = S.trade.get.map((x) => M.PICKS.hers.find((p) => p.key === x));
    return `<div class="side"><h2>You send</h2><div class="col man">${magnet(M.GIVE, { cls: 'ours', sub: 'Dray, 26.6', val: 'RB' })}</div>${mine.map((p) => pk(p, 'ours')).join('')}</div><div class="side"><h2>You get</h2><div class="col man" data-loop=".strip">${magnet(M.GET, { sub: 'Vance, 25.1', val: 'WR' })}</div>${hers.map((p) => pk(p, '')).join('')}</div>`;
  };
  X.shelf = (S) => { const row = (side, all) => all.filter((p) => !S.trade[side].includes(p.key)).map((p) => `<button type="button" class="strip pick ${side === 'give' ? 'ours' : ''}" data-k="k-${p.key}" data-act="pickon" data-side="${side}" data-id="${p.key}" aria-label="Add ${p.say}${p.from ? ` from ${p.from}` : ''}, about ${k(p.price)}"><span class="n">${p.say}</span><span class="d"><span>${k(p.price)}</span>${p.from ? `<span class="v">${M.BOSS[p.from] || ''}</span>` : ''}</span></button>`).join(''); return `<div><h3>Add yours</h3><div class="shelf">${row('give', M.PICKS.mine)}</div></div><div><h3>Ask for hers</h3><div class="shelf">${row('get', M.PICKS.hers)}</div></div>`; };
  X.trade = (S) => {
    const l = M.byId[T.league], d = M.deal(S.trade.give, S.trade.get), { v, zones } = X.dial(d, S.trade.w);
    return `<div class="scr trade">${head(`${last(M.GET)} for ${last(M.GIVE)}?`, `Granite with ${T.partner.team} (${T.partner.manager}, ${T.partner.record}). Her backs rank 10th of 12; your receivers rank ${ord(l.depth.WR.rank)}.`)}
      <div class="main"><section class="deal stage" id="sides" aria-label="The offer">${X.sides(S)}</section>
      <section class="steps" aria-label="How far to go"><div class="seg wide" id="steps" role="group" aria-label="Offer">${X.steps(S)}</div>${more('Change the picks', `<div class="picks" id="shelf">${X.shelf(S)}</div>`)}</section>
      <section aria-label="Four separate values">${gaugeHead()}<ul class="gauges" id="gauges">${X.gauges(d)}</ul><p class="fine">A bar holds half the outcomes. When it crosses the line, the trade could go either way on that count.</p></section></div>
      <aside><div class="dock dial"><div class="top"><p id="verdict" aria-live="polite"><b class="red">${v.say}</b><span>${X.reason(d, S.trade.w, v)}</span></p>${btn('Copy offer', 'copy', { quiet: v.score < 1 })}</div>
        <div class="zones" id="zones" aria-hidden="true">${zones}</div><input type="range" id="weight" min="0" max="100" step="1" value="${r0(S.trade.w * 100)}" aria-label="What matters to you: years ahead or this season" aria-valuetext="${X.weightSay(S.trade.w)}" style="--at:${r0(S.trade.w * 100)}%"><div class="ends" aria-hidden="true"><span>Years ahead</span><span>This season</span></div></div>
      <section class="group lazy" style="--h:420px"><h2>What follows</h2>${facts([['Your roster', 'One out, one in: 25 of 25. Nobody to cut.'], ['Your lineup', `${last(M.GET)} takes the empty top receiver spot. ${name(l, 'p057')} becomes your lead back.`], ['Why she might listen', `${T.partner.manager} gains ${n1(d.them.points.mid)} points a week while she is ${T.partner.record}. It only pays for her if this season is about ${r0(M.theirBreakEven(d) * 100)}% of what she cares about.`], ['Not known', 'Whether she wants to talk. Sleeper never shows offers she turned down, so we give no chance of a yes.']])}</section>
      ${more('The message', `<p class="note" id="note">${X.note(S)}</p>`)}</aside>${foot(S)}</div>`;
  };
  X.weightSay = (w) => (w < 0.2 ? 'Almost only years ahead' : w < 0.42 ? 'Mostly years ahead' : w < 0.58 ? 'Both the same' : w < 0.8 ? 'Mostly this season' : 'Almost only this season');
  X.note = (S) => { const g = S.trade.give.map((x) => M.PICKS.mine.find((p) => p.key === x).say), h = S.trade.get.map((x) => M.PICKS.hers.find((p) => p.key === x).say); return `${T.partner.manager}, would you do ${list([P[M.GIVE].name, ...g.map((x) => `my ${x}`)])} for ${list([P[M.GET].name, ...h.map((x) => `your ${x}`)])}? You are ${T.partner.record} and he helps your backs right away.`; };

  // ---------- draft ----------
  X.advice = (d) => { if (!d.a || d.a.made !== d.made) d.a = { made: d.made, ...M.advise(d.made, d.taken, d.got) }; return d.a; };
  const sur = (p) => p.name.slice(p.name.indexOf(' ') + 1);
  X.pro = (p, { s = null, sel = false, act = 'pro', kk = `d-${p.id}`, cls = '' } = {}) => `<button type="button" class="strip pro ${cls}" ${kk ? `data-k="${kk}"` : ''} data-act="${act}" data-id="${p.id}" style="--e:${em(sur(p))}${s === null ? '' : `;--p:${s.toFixed(2)}`}" ${act === 'pro' && s !== null ? `aria-pressed="${sel}"` : ''} aria-label="${p.name}, ${POS_ONE[p.pos]}, tier ${p.tier}${s === null ? '' : `, ${chanceSay(s)} to be there at your next pick`}"><span class="n">${sur(p)}</span><span class="d"><span>${s === null ? `${p.name.split(' ')[0]}, ${p.pos}` : p.pos}</span><span class="v">${s === null ? '' : chance(s)}</span></span></button>`;
  X.chips = (S) => D.order.map((o, i) => { const got = S.draft.log[i], me = o.team === M.ME, now = i === S.draft.made; return `<div class="chip${got ? ' made' : ''}${me ? ' me' : ''}${now ? ' now' : ''}" id="chip-${i}" style="--e:${em(got ? sur(M.pros[got]) : me ? 'You' : M.BOSS[o.team] || o.team)}">${o.label}<b>${got ? sur(M.pros[got]) : me ? 'You' : M.BOSS[o.team] || o.team}</b></div>`; }).join('');
  X.draft = (S) => {
    const d = S.draft, a = X.advice(d), o = D.order[d.made], left = M.available(d.taken), l = M.byId[D.league], best = a.list[0], nextLabel = a.next ? D.order[a.next - 1].label : null, pickLabel = a.pick ? D.order[a.pick - 1].label : '';
    const tiers = [...new Set(left.map((p) => p.tier))].sort((x, y) => x - y), chanceOf = (p) => (a.by[p.id] ? (a.up ? a.by[p.id].next : a.by[p.id].here) : 0);
    const three = a.list.slice(0, 3), sel = d.sel && !d.taken.has(d.sel) ? d.sel : best && best.p.id, pick = sel && M.pros[sel];
    const heads = POS.map((pos) => { const w = a.wait[pos], n = d.got.filter((id) => M.pros[id].pos === pos).length, need = n ? 'Added' : M.WANT[pos]; return `<div><h2>${pos}<span class="${need === 'Hole' ? 'hole' : ''}">${need}</span></h2><p>${w && a.up ? `\u2212${r0(100 * (1 - w.later / w.now))}% by ${nextLabel}` : `${left.filter((p) => p.pos === pos).length} left`}</p></div>`; }).join('');
    const wall = tiers.map((t) => { const here = left.filter((p) => p.tier === t); const deep = Math.max(...POS.map((pos) => here.filter((p) => p.pos === pos).length)); return `<div${t > 4 ? ` class="lazy" style="--h:${36 + 49 * deep}px"` : ''}><p class="tape"><b>Tier ${t}</b><span>${here.length === 1 ? 'one left' : `${here.length} left`}</span></p><div class="four">${POS.map((pos) => `<div class="stack">${here.filter((p) => p.pos === pos).map((p) => `<div class="col">${X.pro(p, { s: a.done ? null : chanceOf(p), sel: a.up && p.id === sel })}</div>`).join('')}</div>`).join('')}</div></div>`; }).join('');
    const who = (x) => sur(x.p);
    const dock = a.done ? `<p><b>Your draft is done.</b> ${list(d.got.map((id) => sur(M.pros[id])))}.</p><div class="row">${btn('Start again', 'again')}${btn('Harbor roster', 'team', { id: l.id, quiet: true })}</div>`
      : a.up ? `<p>${sel === best.p.id ? `<b class="red">Take ${who(best)}.</b> ${X.whyPick(best, a, left, nextLabel)}` : `<b>${sur(pick)} instead?</b> ${X.whyNot(M.pros[sel], best, a, nextLabel)}`}</p>
        <div class="three stage">${three.map((x, i) => `<div class="col"${i ? '' : ' data-loop=".strip"'}>${X.pro(x.p, { s: x.next, sel: x.p.id === sel, kk: null })}</div>`).join('')}</div><div class="row">${btn(`Take ${sur(pick)}`, 'draftpick', { id: sel })}</div>`
      : `<p><b>You pick again at ${pickLabel}.</b> ${three.length ? `Best bets to be there: ${list([...a.list].sort((x, y) => y.p.value * y.here - x.p.value * x.here).slice(0, 3).map((x) => `${who(x)} (${x.p.pos}) ${chance(x.here)}`))}.` : ''}</p><div class="row">${btn(d.playing ? 'Pause' : 'Go on', 'play', { quiet: true })}${btn('Skip to my pick', 'skip')}</div>`;
    return `<div class="scr draft"><div class="live"><div class="clock"><h1 tabindex="-1"><span class="vh">Pick </span>${o ? o.label : 'Done'}</h1><p><b>${!o ? 'Draft over' : a.up ? 'You are up' : o.team}</b>Harbor rookie draft</p>${o ? `<time id="count">${UI.mmss(d.t)}</time>` : ''}</div><div class="rail" id="rail" tabindex="0" role="group" aria-label="Pick order">${X.chips(S)}</div><div class="four heads">${heads}</div></div>
      <section aria-label="Players left, by tier">${wall}<p class="fine under">${a.done ? 'Who is left after your last pick.' : `Number and bar: his chance to be there at your ${a.up ? 'next pick' : 'pick'}${(a.up ? nextLabel : pickLabel) ? `, ${a.up ? nextLabel : pickLabel}` : ''}. The percentages at the top are the value you lose at a position by leaving it until then.`}</p></section>
      <aside><div class="dock">${dock}</div>${needsNote(l, d)}</aside><footer class="foot">${lamp()}<p class="fine">Sample data: every player, team and number is invented.</p></footer></div>`;
  };
  const needsNote = (l, d) => { const w = M.needs(l), hole = POS.filter((p) => w[p] === 'Hole'), thin = POS.filter((p) => w[p] === 'Thin'); return `<section class="group lazy" style="--h:330px"><h2>What Harbor needs</h2>${facts([hole.length ? ['Hole', `${cap(list(hole.map((p) => POS_MANY[p])))}: nobody ranked 13th to 24th, where a second starter comes from.`] : null, thin.length ? ['Thin', `${cap(list(thin.map((p) => POS_MANY[p])))}: ${ord(l.depth[thin[0]].rank)} of ${l.of} in the league.`] : null, ['Drafted', d.got.length ? list(d.got.map((id) => `${sur(M.pros[id])} (${M.pros[id].pos})`)) : 'Nobody yet.'], ['Not known', 'Rookies vary widely. About half the players picked in this range never become starters.']])}</section>`; };
  X.whyPick = (b, a, left, next) => {
    const p = b.p, mates = left.filter((x) => x.pos === p.pos && x.tier === p.tier).length, need = M.WANT[p.pos], w = a.wait[p.pos], alt = left.filter((x) => M.WANT[x.pos] !== 'Set').sort((x, y) => y.value - x.value)[0], more = alt ? 50 * r0((p.value - alt.value) / 50) : 0;
    const why = need === 'Set' ? (more > 0 ? `You are set at ${POS_ONE[p.pos]}, but he is worth ${k(more)} more than ${sur(alt)}, the best man left where you are short.` : `You are set at ${POS_ONE[p.pos]}, but the position runs dry${w ? `: ${r0(100 * (1 - w.later / w.now))}% less value by ${next}` : ''}.`)
      : `${mates === 1 ? `Last ${POS_ONE[p.pos]} in Tier ${p.tier}` : `Best ${POS_ONE[p.pos]} left`}${need === 'Hole' ? ', and you have a hole there' : ', where you are thin'}.`;
    return `${why}${next && need !== 'Set' ? ` ${cap(chanceSay(b.next))} to last until ${next}.` : ''}`;
  };
  X.whyNot = (p, best, a, next) => { const x = a.by[p.id], d = best.p.value - p.value; return `${x.next > 0.5 ? `He is ${chanceSay(x.next)} to last until ${next}, so he can wait.` : d > 0 ? `Worth ${k(Math.round(d / 50) * 50)} less than ${sur(best.p)}${M.WANT[p.pos] === 'Set' ? `, at a position where you are set` : ''}.` : `Worth ${k(Math.round(-d / 50) * 50)} more on paper, but ${M.WANT[p.pos] === 'Set' ? 'you are set there' : 'you need him less'}.`}`; };

  // ---------- player ----------
  X.player = (S) => {
    const id = S.player, p = P[id], roles = M.roles(id, S.lineups), mine = roles.filter((x) => x.r), faced = roles.filter((x) => x.role === 'faces'), his = M.HIS[id], lead = mine.find((x) => x.role !== 'off') || mine[0];
    const jobs = S.jobs.filter((j) => j.kind === 'lineup' && j.p.swaps.some((s) => s.start === id || s.sit === id)), ins = jobs.filter((j) => j.p.swaps.some((s) => s.start === id)), outs = jobs.filter((j) => j.p.swaps.some((s) => s.sit === id)), starts = mine.filter((x) => x.role === 'starts');
    const g = (a) => list(a.map((j) => short(j.l))), pts = (j) => j.p.swaps.find((s) => s.start === id || s.sit === id).points;
    const [say, why] = ins.length ? [`Start him in ${g(ins)}`, ins.map((j) => `${short(j.l)}: +${n1(pts(j))} points over ${name(j.l, j.p.swaps.find((s) => s.start === id).sit)}`).join('. ') + '.']
      : outs.length ? [`Sit him in ${g(outs)}`, outs.map((j) => `${short(j.l)}: ${name(j.l, j.p.swaps.find((s) => s.sit === id).start)} is ${n1(pts(j))} points better`).join('. ') + '.']
      : id === M.GIVE ? ['Trade him in Granite, keep him elsewhere', `${p.age} is late for a back's price. Today he is still worth ${k(p.sf)}.`]
      : id === M.GET ? ['Ask Priya for him in Granite', 'Your receivers there rank 12th of 12.']
      : starts.length ? ['Nothing to change', `He starts in ${g(starts)}, where he should.`]
      : mine.length ? [mine.every((x) => x.role === 'off') ? 'He cannot play this week' : 'Leave him on the bench', mine.every((x) => x.role === 'off') ? 'Hold him. Nothing to do today.' : 'Someone better starts in every league.'] : ['He is not yours', faced.length ? `You face him in ${g(faced)}.` : 'He is on no team of yours.'];
    const max = top5(Math.max(25, ...mine.map((x) => x.r.ceil))), same = mine.length && mine.every((x) => x.r.proj === mine[0].r.proj);
    const ranges = mine.filter((x) => x.r.proj > 0); const rows = same ? ranges.slice(0, 1) : ranges;
    const u = his && M.usage(his), back = S.back && S.back !== 'player' ? `<button type="button" class="link goback" data-act="back">Back to ${{ home: 'Home', next: 'Next', team: 'the roster', trade: 'the trade', draft: 'the draft', lineup: 'the lineup' }[S.back]}</button>` : `<p class="crumb">Player</p>`;
    const act = ins.length ? btn(`Take ${ins.length > 1 ? 'both swaps' : 'the swap'}`, 'takefor', { id }) : outs.length ? btn('Take the swap', 'takefor', { id }) : id === M.GIVE || id === M.GET ? btn('Open the trade', 'go', { id: 'trade' }) : '';
    return `<div class="scr player"><header><div class="top">${back}${lamp()}</div><div class="strip plate big${mine.length ? '' : ' back'}" data-k="p-${id}"><p>${first(id)}, ${POS_ONE[p.pos]}, ${p.team}, ${years(p.age)} years old</p><h1 tabindex="-1" style="--e:${em(last(id))}">${last(id)}</h1></div></header>
      <div class="main"><section class="call stage"><h2><span data-rule-under>${say}</span></h2><p>${why}</p></section>
      <section aria-label="Your leagues"><div class="five roles">${roleRow(roles, true)}</div></section>
      ${rows.length ? `<section><h2>This week</h2><div class="duo axis" aria-hidden="true"><span></span><span class="ticks">${[0, max / 2, max].map((v) => `<i>${r0(v)}</i>`).join('')}</span><b>points</b></div>${rows.map((x) => `<div class="duo"><span>${same ? 'All leagues' : short(x.l)}</span>${reach(x.r, max)}<b>${n1(x.r.proj)}</b></div>`).join('')}<p class="fine">Four weeks in five land on the bar. ${lead.r.status === 'Questionable' ? `Questionable: ${POS_MANY[p.pos]} listed that way played ${r0(M.plays(id) * 100)}% of the time.` : `He kicks off at ${kick(lead.r)}.`}</p></section>` : ''}
      ${his ? usageChart(his, u, id) : ''}</div>
      <aside>${act ? `<div class="dock"><div class="row">${act}</div></div>` : ''}${his ? worth(his, p) : `<section class="group"><h2>What he is worth</h2>${facts([['Superflex', k(p.sf)], ['One quarterback', k(p.oneQb)], [`Rank among ${POS_MANY[p.pos]}`, ord(p.posRank)], ['Average', `${n1(p.ppg)} points a game`], ['Bye', `Week ${p.bye}`]], 'tight')}<p class="fine">The sample has no price or usage history for him.</p></section>`}</aside>${foot(S)}</div>`;
  };
  // Tape shows what his usage was worth, the pin what he scored.
  function usageChart(his, u, id) {
    const max = top5(Math.max(...his.games.flatMap((g) => [g.points, g.expected]))), y = (v) => `${(100 * v / max).toFixed(1)}%`;
    const say = { more: `He is scoring less than his usage is worth. Expect more.`, less: 'He is scoring more than his usage is worth. Expect a little less.', same: 'He is scoring about what his usage is worth.' }[u.say];
    return `<section><h2>Usage against points</h2><p>${say} Last four games: ${r0(u.pts)} a game against ${r0(u.exp)} expected.</p><div class="weeks" role="img" aria-label="Points and expected points by week. ${his.games.map((g) => `Week ${g.week}: ${r0(g.points)} against ${r0(g.expected)}`).join('. ')}."><span class="lab" style="bottom:${y(max)}">${max}</span><span class="lab" style="bottom:${y(max / 2)}">${max / 2}</span>${his.games.map((g) => `<div><i class="exp" style="bottom:${y(g.expected)}"></i><i class="gap" style="bottom:${y(Math.min(g.points, g.expected))};height:${y(Math.abs(g.points - g.expected))}"></i><i class="pin" style="bottom:${y(g.points)}"></i><small>${g.week}</small></div>`).join('')}</div><p class="fine">Tape: points his chances were worth. Pin: points he scored. Weeks 1 to 10; he was on the field for ${r0(M.mean(his.games.slice(-4), 'snaps'))}% of the last four games.</p></section>`;
  }
  function worth(his, p) {
    const v = his.valueHistory, hi = Math.max(...v), lo = Math.min(...v), x = (i) => (100 * i) / (v.length - 1), y = (a) => 100 - (100 * (a - lo * 0.94)) / (hi * 1.02 - lo * 0.94), ch = v[v.length - 1] / v[0] - 1, max = Math.max(24, his.yours, his.market) + 2, at = (n) => `${(100 * (n - 1) / (max - 1)).toFixed(1)}%`, peak = v.indexOf(hi);
    return `<section class="group"><h2>What he is worth<span>trade value, 24 months</span></h2><p>${k(v[v.length - 1])} now, ${ch > 0 ? 'up' : 'down'} ${r0(Math.abs(ch) * 100)}% in two years. ${peak < v.length - 1 && peak > 0 ? `The high was ${k(hi)}, ${v.length - 1 - peak} months ago.` : ''}</p>
      <div class="curve" role="img" aria-label="Trade value over 24 months, from ${k(v[0])} to ${k(v[v.length - 1])}"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${v.map((a, i) => `${x(i).toFixed(2)},${y(a).toFixed(2)}`).join(' ')}"/></svg><i class="pin" style="left:100%;top:${y(v[v.length - 1]).toFixed(1)}%"></i><span style="top:${y(hi).toFixed(1)}%;left:${x(peak).toFixed(1)}%" class="${x(peak) > 60 ? 'end' : ''}">${k(hi)}</span></div><div class="ends"><span>two years ago</span><span>now</span></div></section>
      <section class="group"><h2>You against the market</h2><div class="versus-line"><i class="mk us" style="left:${at(his.yours)}"><b>You ${ord(his.yours)}</b></i><i class="mk" style="left:${at(his.market)}"><b>Market ${ord(his.market)}</b></i></div><p>${his.yours < his.market ? 'You like him more than the market does. Hold, or buy where he is not yours.' : his.yours > his.market ? 'The market likes him a little more than you do.' : 'You agree with the market.'}</p></section>
      <section class="group"><h2>What would change our mind</h2>${bullets([...his.changeMind.map((c) => `${c}.`), `${his.ageCurve}. He is ${years(p.age)}.`])}<p class="fine">Not known: ${his.unknown[0].toLowerCase() + his.unknown.slice(1)}.</p></section>`;
  }

  window.X = X;
})();
