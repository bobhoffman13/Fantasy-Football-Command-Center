/* Seven screens. Each returns { html, l3, league } and draws nothing itself. */
const vw = () => document.documentElement.clientWidth, wide = () => vw() >= 1000;
const PAD = 14;
/* Width available to fitted type: the phone minus its padding, or the desktop stage of that screen minus its own. */
const STAGE = { next: 538, lineup: 448, trade: 700, draft: 508, team: 588, player: 1228 };
const fitW = (view) => (wide() ? STAGE[view] : vw() - 2 * PAD);
const col = (id) => COLOR[id];
const flagSvg = '<i class="flag"></i>';
const l3 = ({ b, s = '', cap, act, data = '', quiet, qact, qdata = '' }) => `<div class="l3 in"><div class="l3-text"><b>${b}</b>${s ? `<span>${s}</span>` : ''}</div>${quiet ? `<button class="quiet" data-act="${qact}" ${qdata}>${quiet}</button>` : ''}${cap ? `<button class="cap" data-act="${act}" ${data}>${cap}</button>` : ''}</div>`;
const plural = (n, one, many = one + 's') => `${words[n] || n} ${n === 1 ? one : many}`;
const Cap = (s) => s[0].toUpperCase() + s.slice(1);

/* ---------- Home: five bars on one gridiron ---------- */
function gridLines(labels = true) {
  return `<div class="grid" aria-hidden="true">${[10, 20, 30, 40, 50, 60, 70, 80, 90].map((v) => `<i class="${v === 50 ? 'mid' : ''}" style="bottom:${v}%"></i>`).join('')}</div>`;
}
function homeGameday() {
  const ids = RUN.gameday, st = ids.map((id) => lineupState(LG[id])), ahead = st.filter((w) => w.win >= 50).length, open = st.filter((w) => w.open).length, W = wide() ? Math.min(760, vw() * 0.56) : vw() - 2 * PAD;
  const title = ahead === 5 ? 'Ahead in all five' : ahead === 0 ? 'Behind in all five' : `Ahead in ${words[ahead]}, chasing ${words[5 - ahead]}`;
  // "Even" goes on the 50 line in the first bar whose own numbers leave that spot free.
  const small = innerHeight <= 720 || vw() <= 380, plotH = Math.max(540, innerHeight - 96) - (small ? 268 : 310), pc = (px) => 100 * px / plotH;
  const evenAt = ids.findIndex((id, i) => st[i].win - pc(st[i].open ? 82 : 98) > 50 + pc(20) || (st[i].open ? st[i].target + pc(30) : st[i].win + pc(4)) < 50);
  const lanes = ids.map((id, i) => {
    const l = LG[id], w = st[i], m = l.matchup, y = w.win, z = w.target;
    return `<li data-l="${col(id)}"><button class="lane" data-act="open" data-id="${id}" aria-label="${l.name} against ${m.opponent}. ${Math.round(y)} percent to win${w.open ? `, ${Math.round(z)} percent with ${plural(w.w.legal.length, 'swap')}` : ', lineup planned'}. Open lineup.">
      <span class="plot">
        ${i === evenAt ? '<span class="even">Even</span>' : ''}
        ${w.open ? `<i class="gz" style="bottom:${y}%;height:${z - y}%"></i><i class="ln top" style="bottom:${z}%"></i><b class="topn" style="bottom:${z}%">${Math.round(z)}<small>%</small></b>` : ''}
        <i class="ln now" style="bottom:${y}%"></i>
        <span class="under patch" style="top:${100 - y}%"><b>${Math.round(y)}<small>%</small></b><span>to beat ${m.manager}</span>${wide() ? `<span class="more">${m.opponent}, ${m.record}</span><span class="more">${Math.round(w.total)} to ${Math.round(m.oppProj)} projected</span><span class="more">${w.open ? h(w.w.legal.map((c) => `Start ${tag(c.start)}`).join(', ')) : 'Lineup planned'}</span>` : w.open ? '' : '<span>Planned</span>'}</span>
      </span></button></li>`;
  }).join('');
  const first = STORIES.gameday.find((s) => s.kind === 'lineup' && lineupState(LG[s.league]).open);
  const rest = STORIES.gameday.find((s) => s.kind !== 'lineup' && !S.done[s.id]);
  const strap = first ? l3({ b: `${shortName(LG[first.league])} first`, s: `${Cap(plural(week(LG[first.league]).legal.length, 'swap'))}: ${Math.round(first.from)}% to ${Math.round(first.to)}%`, cap: 'See the swaps', act: 'open', data: `data-id="${first.league}"` })
    : l3({ b: 'All five lineups are planned', s: rest ? `Next up: ${rest.short[0].toLowerCase()}${rest.short.slice(1)}` : 'Nothing else needs you today', cap: rest ? 'Open next' : '', act: 'go', data: 'data-to="next"' });
  return { l3: strap, html: `<section class="wall"><ol class="lanes">${lanes}</ol>${gridLines()}<div class="turf"></div>
    <header class="cold"><h1 aria-label="${title}">${fitBlock(title, W, { sizes: wide() ? [104, 96, 88, 80] : [66, 62, 58, 54, 50, 46], lines: 2, min: 70 })}</h1>
      <p>It is 9:12 on Sunday. <b>${MINUTES_TO_LOCK} minutes</b> until lineups lock. ${open === 5 ? 'All five can be better.' : open ? `${Cap(words[open])} can still be better.` : 'Nothing left to change.'}</p></header></section>${watchHtml('gameday')}${closing()}` };
}
const rankY = (r, n) => 100 * (n - r) / (n - 1);
function homeOffseason() {
  const ids = RUN.offseason, W = wide() ? Math.min(760, vw() * 0.56) : vw() - 2 * PAD, n = nextMine(pickNo() - 1), away = n ? n.pick - pickNo() : 0, title = isMine() ? 'You are on the clock in Harbor' : !n ? 'Quiet until August' : away === 1 ? 'Harbor is drafting. You pick next' : `Harbor is drafting. You pick in ${away}`;
  const lanes = ids.map((id) => {
    const l = LG[id], dyn = l.type === 'dynasty', a = rankY(l.strengthRank, l.of), b = rankY(l.valueRank, l.of), up = a >= b;
    if (!dyn) return `<li data-l="${col(id)}"><button class="lane rest" data-act="open" data-id="${id}" aria-label="${l.name}. Redraft league, no roster until the August draft. Open team."><span class="plot"><span class="under" style="top:42%"><span>No roster until August</span></span></span></button></li>`;
    return `<li data-l="${col(id)}"><button class="lane" data-act="open" data-id="${id}" aria-label="${l.name}. ${nth(l.strengthRank)} of ${l.of} in strength, ${nth(l.valueRank)} in roster value. Open."><span class="plot">
      <i class="ln now" style="bottom:${a}%"></i><span class="${up ? 'over' : 'under'} patch" style="${up ? `bottom:${a}%` : `top:${100 - a}%`}"><b>${nth(l.strengthRank)}</b><span>strength</span></span>
      <i class="ln val" style="bottom:${b}%"></i><span class="${up ? 'under' : 'over'} patch light" style="${up ? `top:${100 - b}%` : `bottom:${b}%`}"><b>${nth(l.valueRank)}</b><span>value</span></span>
    </span></button></li>`;
  }).join('');
  return { l3: n || isMine() ? l3({ b: `Harbor, pick ${isMine() ? onClock().label : n.label}`, s: isMine() ? `We would take ${adviceNow().p.name}` : `First choice: ${wishList(pool(), pickNo())[0].p.name}`, cap: 'Open the draft', act: 'go', data: 'data-to="draft"' }) : l3({ b: 'Your draft is done', s: 'Two items left in the offseason list', cap: 'Open next', act: 'go', data: 'data-to="next"' }),
    html: `<section class="wall off"><ol class="lanes">${lanes}</ol><div class="grid ranks" aria-hidden="true">${[0, 25, 50, 75, 100].map((v) => `<i style="bottom:${v}%"></i>`).join('')}</div><div class="turf"></div>
    <header class="cold"><h1 aria-label="${title}">${fitBlock(title, W, { sizes: wide() ? [104, 96, 88, 80] : [58, 54, 50, 46, 42], lines: 2, min: 66 })}</h1>
      <p>Where each roster stands in its league. Solid line: strength now. Dashed: what the market says it is worth.</p></header></section>${watchHtml('offseason')}${closing()}` };
}
function watchHtml(when) {
  const ids = RUN[when], day = when === 'gameday';
  const rows = day ? watchList((l) => lineupState(l).starters) : FFCC.exposure.map((e) => ({ id: e.id, at: Object.fromEntries(e.leagues.filter((x) => LG[x].type === 'dynasty').map((x) => [x, 'for'])) })).filter((e) => Object.keys(e.at).length > 1).slice(0, 6);
  const say = (e) => { const f = ids.filter((i) => e.at[i] === 'for').map((i) => shortName(LG[i])), a = ids.filter((i) => e.at[i] === 'against').map((i) => shortName(LG[i])); return `${f.length ? `Yours in ${listOf(f)}. ` : ''}${a.length ? `Against you in ${listOf(a)}.` : ''}`; };
  return `<section class="watch" aria-labelledby="watch-h"><div class="cols" aria-hidden="true">${ids.map((id) => `<i data-l="${col(id)}"></i>`).join('')}</div>
    <div class="watch-head"><h2 id="watch-h">${day ? 'Players to watch' : 'Held in more than one league'}</h2><p>${day ? 'They matter in more than one of your games, as your lineups stand.' : 'One bad injury hits every bar he is marked on.'}</p></div>
    <ul>${rows.map((e) => `<li><button class="w-row" data-act="player" data-id="${e.id}"><span class="w-name"><b>${h(full(e.id))}</b><span>${PL[e.id].pos}${day ? `, ${kickText(e.order)}` : `, age ${Math.floor(PL[e.id].age)}`}</span></span><span class="sr">${say(e)}</span><span class="w-cells" aria-hidden="true">${ids.map((i) => (e.at[i] ? `<i class="${e.at[i]}">${e.at[i] === 'for' ? 'Yours' : 'Against'}</i>` : '<i></i>')).join('')}</span></button></li>`).join('')}</ul></section>`;
}
function closing() {
  const seg = (name, act, opts, cur) => `<div class="seg" role="group" aria-label="${name}">${opts.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
  return `<section class="close"><p><b>How the calls are doing.</b> You followed ${FFCC.records.followed} of ${FFCC.records.decided}. ${FFCC.records.note.replace(/^Of 29 followed calls, /, 'Of those, ')}</p>
    <div class="close-set"><div><span class="close-l">Sample moment: ${FFCC.now[S.moment]}</span>${seg('Sample moment', 'moment', [['gameday', 'Sunday in November'], ['offseason', 'Draft night in May']], S.moment)}</div>
    <div><span class="close-l">Look</span>${seg('Look', 'theme', [['auto', 'Auto'], ['light', 'Day'], ['dark', 'Night']], S.theme)}</div></div>
    <p class="note">${FFCC.notice} This prototype never contacts Sleeper.</p></section>`;
}

/* ---------- Lineup: the bar opened into a full field ---------- */
const rowName = (s, extra = '') => `<span class="r-name"><b>${h(tag(s.id))}</b><span>${PL[s.id].pos}, ${PL[s.id].team}${s.opp ? ` v ${s.opp}` : ''}${extra}</span></span>`;
function viewLineup() {
  const l = LG[S.league], m = l.matchup, w = lineupState(l), base = w.w, W = fitW('lineup'), y = w.win, z = w.target, low = y < 50, n = base.all.length;
  // Room is tight on a small phone, so the end zones give way first. The label for the 50 line takes the first free spot.
  const small = innerHeight <= 720 && !wide(), ez = small ? 34 : 46, fh = Math.max(300, innerHeight - (wide() ? 370 : small ? 300 : 332)), pc = (px) => 100 * px / fh;
  const busy = [['l', y - pc(small ? 82 : wide() ? 160 : 124), y], ...(w.open ? [['r', z, z + pc(small ? 66 : 92)]] : []), ['', y - pc(5), z + pc(5)], n ? (low ? ['', 100 - pc(n * 62 + 16), 100] : ['', 0, pc(n * 62 + 16)]) : ['', 0, 0]];
  const free = (side, a, b) => !busy.some(([s0, lo, hi]) => (!s0 || s0 === side) && a < hi && b > lo);
  const spot = [['r', 'up', 50, 50 + pc(20)], ['r', 'dn', 50 - pc(20), 50], ['l', 'up', 50, 50 + pc(20)], ['l', 'dn', 50 - pc(20), 50]].find(([d, , a, b]) => free(d, a, b));
  const swaps = base.all.map((c) => { const on = !w.off.includes(c.start), a = base.R[c.start], b = base.R[c.sit]; return `<li class="swap ${on ? '' : 'off'}"><span class="sw-pts"><b>${signed(c.points)}</b><span>points</span></span><span class="sw-who"><span class="in"><span>${h(tag(c.start))}${a.status === 'Questionable' ? '<abbr title="Questionable" aria-label="Questionable">Q</abbr>' : ''}</span><i>${a.proj.toFixed(1)}</i></span><span class="out"><span>for ${h(tag(c.sit))}</span><i>${b.proj.toFixed(1)}</i></span></span>${w.applied ? '' : `<button class="sw-tog" data-act="swap" data-id="${c.start}" aria-pressed="${on}" aria-label="Include ${h(full(c.start))} for ${h(full(c.sit))}">${on ? icon('check', 20) : ''}</button>`}</li>`; }).join('');
  const stage = `<section class="stage field-stage" data-l="${col(l.id)}" data-pen-host><div class="turf"></div>
    <header class="ez"><h1 class="sr">${l.name} against ${m.opponent}</h1><div aria-hidden="true">${fitLine(m.opponent, W, ez)}</div><p class="ez-row"><span>${m.manager}, ${m.record}</span><span><b>${m.oppProj.toFixed(0)}</b> projected</span></p></header>
    <div class="field ${low ? 'low' : ''}" style="--now:${y.toFixed(1)};--top:${z.toFixed(1)}">
      <div class="yards" aria-hidden="true">${[0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((v) => `<i class="${v === 50 ? 'mid' : v % 100 ? '' : 'goal'}" style="bottom:${v}%"></i>`).join('')}<u></u><u></u></div>${spot ? `<span class="even ${spot[0]} ${spot[1]}" aria-hidden="true">Even game</span>` : ''}
      ${w.open ? '<i class="gz"></i><i class="ln top" id="ln-top"></i>' : ''}<i class="ln now"></i>
      ${w.open ? `<p class="big top patch"><b>${Math.round(z)}<small>%</small></b><span>with ${n === 1 ? 'the swap' : w.w.legal.length === n ? (n === 2 ? 'both swaps' : 'all swaps') : 'one swap'}</span></p>` : ''}
      <p class="big now patch"><b><span id="win-n">${Math.round(y)}</span><small>%</small></b><span>${w.applied ? 'to win, as planned' : 'to win as set'}</span></p>
      ${n ? `<ul class="swaps" aria-label="Suggested swaps" ${w.open ? `data-pen="arrow" data-pen-to="#ln-top" data-pen-at="0.6" data-pen-from="${low ? 'bottom' : 'top'}"` : ''}>${swaps}</ul>` : ''}
    </div>
    <footer class="ez me"><div aria-hidden="true">${fitLine(ME, W, ez)}</div><p class="ez-row"><span>You, ${l.record}, ${nth(l.place)} of ${l.of}</span><span><b>${w.total.toFixed(0)}</b> projected</span></p></footer></section>`;
  return { league: l.id, l3: lineupStrap(l, w), html: `<div class="split lineup">${stage}<div class="detail">${lineupDetail(l, w)}</div></div>` };
}
function lineupStrap(l, w) {
  if (w.applied) return l3({ b: `Planned at ${Math.round(w.win)}%`, s: 'Not in Sleeper until you set it there', quiet: 'Undo', qact: 'undo', cap: 'Copy and open Sleeper', act: 'copy-lineup' });
  if (!w.w.legal.length) return l3({ b: 'Keeping your current lineup', s: `${Math.round(w.win)}% to win`, cap: 'Next league', act: 'next-league' });
  return l3({ b: `${Cap(plural(w.w.legal.length, 'swap'))}, ${signed(w.w.top.total - w.w.now.total)} points`, s: `${Math.round(w.win)}% to ${Math.round(w.target)}%`, cap: 'Use this lineup', act: 'apply' });
}
function lineupDetail(l, w) {
  const m = l.matchup, S0 = w.applied || w.w.legal.length ? w.w.best : w.w.cur, inn = new Set(w.w.legal.map((c) => c.start));
  const groups = WINDOWS.map((k) => [k, S0.filter((s) => s.id && s.order === k.order)]).filter(([, a]) => a.length);
  const flexers = S0.filter((s) => /FLEX/.test(s.slot) && s.order > 1);
  const kick = groups.map(([k, a]) => `<section class="kw"><h3><span>${k.name} ${k.time}</span><span>${k.locked ? 'locked' : k.order === 1 ? `locks in ${k.at - NOW} min` : k.order < 4 ? `locks ${Math.floor((k.at - NOW) / 60)} h ${(k.at - NOW) % 60} min from now` : 'locks tomorrow'}</span></h3><ul>${a.map((s) => `<li class="${inn.has(s.id) ? 'new' : ''}"><button class="row" data-act="player" data-id="${s.id}"><span class="r-slot">${SLOT[s.slot]}</span>${rowName(s, s.status ? `, <em>${s.status}</em>` : '')}${rangeBar(s)}<b class="num">${s.proj.toFixed(1)}</b></button></li>`).join('')}</ul></section>`).join('');
  const doubts = w.w.doubts.map((d) => doubtHtml(d)).join('');
  const sat = w.w.legal.map((c) => tag(c.sit)), r = m.risk;
  return `<div class="band" data-l="${col(l.id)}"><h2>${w.applied || w.w.legal.length ? 'The lineup, by kickoff' : 'Your lineup, by kickoff'}</h2><p class="lead">Bars run from a poor week to a great one, on a 0 to 35 scale. The notch is the projection.${sat.length ? ` ${listOf(sat)} ${sat.length > 1 ? 'sit' : 'sits'}.` : ''}</p>${kick}
      ${flexers.length ? `<p class="note"><b>Latest games are in the flex spots:</b> ${listOf(flexers.map((s) => `${tag(s.id)} (${kickText(s.order)})`))}. Same points, and a late scratch still leaves you a slot most positions can fill.</p>` : ''}
      ${w.w.gone.map((c) => `<p class="note"><b>${full(c.start)} (${w.w.R[c.start].proj}) is off the table.</b> His game was Thursday, so his spot is locked. He would have been worth ${c.win.toFixed(0)} more points of win chance.</p>`).join('')}</div>
    <div class="band alt" data-l="${col(l.id)}"><h2>If someone sits</h2>${doubts || '<p class="lead">Nobody in this lineup carries an injury tag. Nothing to plan for.</p>'}</div>
    <div class="band" data-l="${col(l.id)}"><h2>How sure is this?</h2><p class="lead">You are projected ${Math.abs(w.total - m.oppProj).toFixed(0)} points ${w.total > m.oppProj ? 'ahead' : 'behind'}, and a normal week moves that margin by about ${Math.round(w.w.swing)} either way.${r ? ` Playing for upside does not help here: the best bolder swap (${tag(r.start)} for ${tag(r.sit)}) lowers your chance by ${Math.abs(r.win) < 1 ? 'less than a point' : `about ${Math.abs(r.win).toFixed(0)} points`}.` : ''}</p>
      <p class="note">Thursday scores are not in this sample, so projections stand in for them. Nothing here knows about weather or a late role change.</p></div>`;
}
function doubtHtml(d) {
  const who = full(d.id), cover = d.cover, early = d.tooEarly[0];
  const steps = d.order === 1 ? [[d.news, d.newsOut ? 'Inactive list is out. Check his name.' : 'His status is public.', true], ['10:00 AM', cover ? `Out? Start ${tag(cover.id)}, ${cover.proj}.` : 'Kickoff. No cover on your bench.', false]]
    : [['10:00 AM', early ? `Last chance to play it safe with ${tag(early.id)}, ${early.proj}.` : 'Early games lock.', false], [d.news, 'His status is public.', true], [WINDOWS[d.order].time, cover ? `Out? ${tag(cover.id)}, ${cover.proj}, can still go in.` : 'Out? Nobody on your bench plays this late.', false]];
  return `<article class="doubt"><h3>${h(who)}, Questionable</h3><ol class="steps">${steps.map(([t, x, k]) => `<li class="${k ? 'key' : ''}"><b>${t}</b><span>${x}</span></li>`).join('')}</ol><p class="doubt-v">${Cap(waitWords(d))}</p></article>`;
}

/* ---------- Next: the running order, one story on the screen at a time ---------- */
const queue = () => STORIES[S.moment];
const openStories = () => queue().filter((s) => !isDone(s));
function currentStory() { const q = queue(), a = q.find((s) => s.id === S.story); return a || openStories()[0] || q[0]; }
const clockText = (min) => { const t = NOW + min, hh = Math.floor(t / 60); return `${((hh + 11) % 12) + 1}:${String(t % 60).padStart(2, '0')}`; };
function rundownBar(cur) {
  return `<div class="rd-bar" aria-hidden="true">${queue().map((s) => `<i data-l="${col(s.league)}" class="${s.id === cur.id ? 'cur' : ''} ${isDone(s) ? 'done' : ''}" style="flex-grow:${s.minutes + 1.5}"></i>`).join('')}</div>`;
}
/** The league's own bar, docked at the edge, with the same two lines it had on Home. */
function dockedLane(s) {
  const w = lineupState(LG[s.league]), y = w.win, z = w.target;
  return `<div class="dock" aria-hidden="true"><div class="grid">${[10, 20, 30, 40, 50, 60, 70, 80, 90].map((v) => `<i class="${v === 50 ? 'mid' : ''}" style="bottom:${v}%"></i>`).join('')}</div>${w.open ? `<i class="gz" style="bottom:${y}%;height:${z - y}%"></i><i class="ln top" style="bottom:${z}%"></i><b class="topn" style="bottom:${z}%">${Math.round(z)}<small>%</small></b>` : ''}<i class="ln now" style="bottom:${y}%"></i><span class="under patch" style="top:${100 - y}%"><b>${Math.round(y)}<small>%</small></b><span>to win</span></span></div>`;
}
function storyGraphic(s) {
  if (s.kind === 'check') return `<ul class="chk">${s.who.map((d) => `<li data-l="${col(d.league)}">${mark(col(d.league), 'mk-l')}<div><b>${h(full(d.id))}</b><span>${d.cover ? `If he is out: ${h(full(d.cover.id))}, ${d.cover.proj}` : 'If he is out: no cover on your bench'}</span></div></li>`).join('')}</ul>`;
  if (s.kind === 'trade') return tapeHtml('target', true);
  if (s.kind === 'draft') { const m = isMine(), a = m ? { p: adviceNow().p } : wishList(pool(), pickNo())[0]; if (!a) return ''; return `<div class="nx-pick"><span>${m ? 'We would take' : `First choice at ${nextMine(pickNo() - 1).label}`}</span>${fitLine(a.p.name.split(' ')[1], fitW('next') + (wide() ? 150 : 0), wide() ? 96 : 60)}<p>${a.p.name.split(' ')[0]}, ${POS_WORD[a.p.pos]}, Tier ${a.p.tier}.${m ? '' : ` ${Cap(chanceWords(a.c))} to still be there.`}</p></div>`; }
  if (s.kind === 'plan') return `<div class="nx-plan">${FFCC.outlook.plans.map((p) => `<div><b>${p.name}</b><span class="nx-r"><i style="left:${p.low[2] / 0.13}%;width:${(p.high[2] - p.low[2]) / 0.13}%"></i><em style="left:${p.title[2] / 0.13}%"></em></span><span>${whole(p.low[2])} to ${whole(p.high[2])}%</span></div>`).join('')}<p>Title chance in ${FFCC.outlook.years[2]}, low to high.</p></div>`;
  return '';
}
function viewNext() {
  const s = currentStory(), q = queue(), n = q.indexOf(s), done = isDone(s), lane = s.kind === 'lineup', W = fitW('next') - (lane && !wide() ? 86 : 0) + (lane || !wide() ? 0 : 150), late = s.dueText.includes('AM') && s.due === 600;
  const cap = { lineup: ['Use this lineup', 'use'], check: ['Remind me at 11:55', 'remind'], trade: ['Open the trade', 'go', 'data-to="trade"'], draft: ['Open the draft', 'go', 'data-to="draft"'], plan: ['Compare the plans', 'plan-go'] }[s.kind];
  const strap = done ? l3({ b: s.kind === 'lineup' ? `${shortName(LG[s.league])} planned at ${Math.round(lineupState(LG[s.league]).win)}%` : 'Taken care of', s: openStories().length ? `${Cap(plural(openStories().length, 'item'))} still open` : 'That was the last one', cap: openStories().length ? 'Next one' : '', act: 'skip', quiet: 'Undo', qact: 'story-undo', qdata: `data-id="${s.id}"` })
    : `<div class="l3 in two"><button class="quiet" data-act="skip">Skip for now</button><button class="cap grow" data-act="${cap[1]}" data-id="${s.league}" ${cap[2] || ''}>${cap[0]}</button></div>`;
  const stage = `<section class="stage story ${lane ? 'has-dock' : ''}" data-l="${col(s.league)}"><div class="turf"></div>${rundownBar(s)}
    <div class="story-top"><span class="who">${mark(col(s.league), 'mk-l')}<b>${s.also ? listOf([s.league, ...s.also].map((x) => shortName(LG[x]))) : LG[s.league].name}</b></span><span>${late ? `Locks in ${MINUTES_TO_LOCK} min` : s.dueText}</span></div>
    <h1 aria-label="${h(s.title)}">${fitBlock(s.title, W, { sizes: wide() ? [70, 64, 58, 52] : [56, 52, 48, 44, 40, 36, 32], lines: wide() ? 3 : 4, min: 68 })}</h1>
    <p class="story-sit">${h(s.sit)}</p>${storyGraphic(s)}
    <ul class="why">${s.why.map((x) => `<li>${h(x)}</li>`).join('')}</ul>
    <p class="unk"><b>What we cannot see.</b> ${h(s.unknown)}</p><p class="unk">Confidence: ${s.confidence.toLowerCase()}. About ${s.minutes} minute${s.minutes > 1 ? 's' : ''}.</p>
    ${lane ? dockedLane(s) : ''}</section>`;
  const early = q.filter((x) => x.due === 600), left = early.filter((x) => !isDone(x)), t = sum(left, (x) => x.minutes);
  const groups = S.moment === 'gameday' ? [['Before 10:00 AM', early], ['Later today', q.filter((x) => x.due === 715)], ['This week', q.filter((x) => x.due > 715)]] : [['Now', q.slice(0, 1)], ['Soon', q.slice(1)]];
  const list = `<section class="band run" data-l="${col(s.league)}"><h2>Running order</h2><p class="lead">${S.moment === 'gameday' ? (left.length ? `Start now and the lineups are done by ${clockText(t)}, ${MINUTES_TO_LOCK - t} minutes before the lock. ${ORDER_RULE}` : 'Every lineup is planned. The rest can wait for its time.') : 'What closes first comes first.'}</p>
    ${groups.map(([name, a]) => (a.length ? `<h3 class="rh"><span>${name}</span><span>${sum(a.filter((x) => !isDone(x)), (x) => x.minutes)} min</span></h3><ol>${a.map((x) => `<li><button class="rr ${x.id === s.id ? 'cur' : ''} ${isDone(x) ? 'done' : ''}" data-l="${col(x.league)}" data-act="story" data-id="${x.id}" data-k="s-${x.id}" ${x.id === s.id ? 'aria-current="true"' : ''}>${mark(col(x.league), 'mk-l')}<span class="rr-t"><b>${h(x.title)}</b><span>${[x.league, ...(x.also || [])].map((y) => shortName(LG[y])).join(' and ')}${x.kind === 'lineup' ? `, ${Math.round(x.from)}% to ${Math.round(x.to)}%` : `, ${x.dueText.toLowerCase().replace(' am', ' AM')}`}</span></span><span class="rr-m">${isDone(x) ? icon('check', 22) + '<span class="sr">Done</span>' : `${x.minutes} min`}</span></button></li>`).join('')}</ol>` : '')).join('')}</section>`;
  return { league: s.league, l3: strap, html: `<div class="split nextv">${stage}<div class="detail">${list}</div></div>` };
}

/* ---------- Trade: tale of the tape ---------- */
const TAPE = [ // key, name, decimals, full explanation, one-line version for desktop
  ['market', 'Market value today', 0, 'What the trade market would pay right now. It is a crowd price, not our opinion, and it cancels out: what you lose, the other side gains.', 'What the crowd would pay now'],
  ['points', 'Points a week', 1, 'Your best lineup before and after, for the rest of this season. Both sides can gain, because each fixes a weaker spot.', 'Best lineup, before and after'],
  ['title', 'Title chance', 1, 'In percentage points, worked out from the points above. Moves this small are inside the noise of one season.', 'Percentage points, tiny either way'],
  ['future', 'Value in two years', 0, 'What each side is likely to hold in two years. It assumes receivers keep more of their value than running backs from here. The widest guess of the four.', 'The widest guess of the four'],
];
function tapeHtml(step, mini = false) {
  const t = tradeAt(step), H = 171;
  const W = mini ? (wide() ? 520 : vw() - 2 * PAD) : wide() ? 700 : vw() - 2 * PAD, half = (W - 16) / 2;
  return `<div class="tape ${mini ? 'mini' : ''}">${mini ? '' : `<div class="corner"><div><span class="c-who">You get</span>${fitLine(last(getP), half, wide() ? 54 : 29)}<span>${full(getP).split(' ')[0]}, ${PL[getP].pos}, age ${Math.floor(PL[getP].age)}</span></div><div><span class="c-who">${T.partner.manager} gets</span>${fitLine(last(giveP), half, wide() ? 54 : 29)}<span>${full(giveP).split(' ')[0]}, ${PL[giveP].pos}, age ${Math.floor(PL[giveP].age)}</span></div>
      <p class="c-pick ${step === 'target' ? 'on' : ''}"><span></span><span>${step === 'target' ? `and your ${PICK.pick}` : 'nothing else'}</span></p></div>`}
    <table><caption class="sr">What the trade does for each side, in four separate units</caption><thead class="sr"><tr><th>You</th><th>Measure</th><th>${T.partner.manager}</th></tr></thead><tbody>${TAPE.map(([k, name, d, why, brief]) => { const a = t.you[k], b = t.them[k], f = (x) => signed(x, d); return `<tr><td class="${a > 0 ? 'up' : ''}"><b>${f(a)}</b></td><th scope="row">${mini ? name : `<button class="t-lab" data-act="tape" data-id="${k}" data-k="tp-${k}" aria-expanded="${S.tape === k}">${name}</button><span class="t-brief">${brief}</span>`}</th><td class="${b > 0 ? 'up' : ''}"><b>${f(b)}</b></td></tr>${!mini && S.tape === k ? `<tr class="t-why"><td colspan="3">${why}</td></tr>` : ''}`; }).join('')}</tbody></table>
    <p class="tape-n">${mini ? `Left is you, right is ${T.partner.manager}. White means that side gains.` : 'White means that side gains. Four units that do not add up, so we never add them. Tap a name for what it means.'}</p></div>`;
}
function verdictWords(w) {
  const t = tradeAt(S.step), v = verdict(w, t.blend), pick = S.step === 'target';
  const text = v.level === 2 ? 'Make this offer' : v.level === 1 ? 'Worth asking' : pick ? 'Not worth a 2nd' : 'Too small to matter';
  const sub = v.level === 2 ? 'The later value carries it on its own.' : v.level === 1 ? 'You gain, but mostly after this season.' : pick ? 'This season alone it adds 0.3 points a week. Try it without the pick.' : 'This season alone it adds 0.3 points a week.';
  return { v, text, sub, t };
}
const lean = (w) => (w <= 0.1 ? 'only later seasons' : w < 0.45 ? 'mostly later seasons' : w <= 0.55 ? 'now and later equally' : w < 0.9 ? 'mostly this season' : 'only this season');
function verdictHtml() {
  const { v, text, sub, t } = verdictWords(S.w), W = wide() ? 440 : vw() - 2 * PAD;
  return `<p class="v-big lv${v.level}">${fitLine(text, W, wide() ? 62 : 52)}</p><p class="v-sub">${sub}</p>
    <p class="note">At ${Math.round(S.w * 100)}% on this season: title chance counts ${v.now.toFixed(1)}, value in two years counts ${v.later.toFixed(1)}. Together ${v.v.toFixed(1)}; we act from 1.0 up. One point is one point of title chance, or 900 of value in two years.</p>`;
}
function tradeStrap() {
  const { text } = verdictWords(S.w), s = STEPS.find((x) => x.key === S.step);
  return l3({ b: text, s: S.step === 'open' ? 'Mossgrove straight up' : 'Mossgrove and a 2028 2nd', cap: 'Copy offer and open Sleeper', act: 'copy-trade' });
}
function viewTrade() {
  const l = LG[S.league];
  if (l.id !== T.league) return { league: l.id, l3: l3({ b: 'One offer is worth sending', s: `It is in ${LG[T.league].name}`, cap: 'Open it', act: 'trade-league' }), html: `<section class="stage quietv" data-l="${col(l.id)}"><div class="turf"></div><h1>${fitBlock(`Nothing to offer in ${shortName(l)}`, (wide() ? 760 : vw()) - 2 * PAD, { sizes: [64, 58, 52, 46], lines: 3 })}</h1><p>${l.type === 'dynasty' ? 'No trade in this sample helps both sides here.' : 'Redraft trades run through the same tape. This sample holds one trade, and it is not in this league.'}</p></section>` };
  const g = l, t = tradeAt(S.step), flip = flipAt(t.blend), from = themFrom(t);
  const stage = `<section class="stage trade" data-l="${col(l.id)}"><div class="turf"></div><h1 class="sr">Trade with ${T.partner.manager}: ${full(getP)} for ${full(giveP)}</h1><div class="story-top"><span class="who">${mark(col(l.id), 'mk-l')}<b>${l.name}</b></span><span>${S.moment === 'gameday' ? 'Deadline in 9 days' : 'Before the rookie draft'}</span></div><div id="tape">${tapeHtml(S.step)}</div></section>`;
  const steps = `<div class="band alt" data-l="${col(l.id)}"><h2>How far to go</h2><ol class="drive">${STEPS.map((s) => `<li><button data-act="step" data-id="${s.key}" data-k="st-${s.key}" aria-pressed="${S.step === s.key}"><b>${s.name}</b><span>${s.text}</span></button></li>`).join('')}<li class="stop"><div><b>Walk away</b><span>${T.range.walkAway}</span></div></li></ol><p class="note">Pick a step and the tape above follows it.</p></div>`;
  const slider = `<div class="band" data-l="${col(l.id)}"><h2 id="sl-h">What are you playing for?</h2><div id="verdict">${verdictHtml()}</div>
    <div class="slide" style="--w:${S.w * 100}%"><div class="zones" aria-hidden="true"><i class="z-you" style="width:${flip * 100}%">Works for you</i><i class="z-them" style="left:${from * 100}%">For ${T.partner.manager}</i></div><input type="range" id="w" min="0" max="100" step="5" value="${Math.round(S.w * 100)}" aria-labelledby="sl-h" aria-valuetext="${lean(S.w)}"><div class="ends"><span>Later seasons</span><span>This season</span></div></div>
    <p class="note">Each of you sits somewhere on this line. The deal works for you left of about ${Math.round(flip * 20) * 5}%, and for ${T.partner.manager} right of about ${Math.round(from * 20) * 5}%. At ${T.partner.record}, ${T.partner.manager} probably sits there. That is a guess.</p></div>`;
  const why = `<div class="band alt" data-l="${col(l.id)}"><h2>Why this one</h2><ul class="plain">${T.why.map((x) => `<li>${h(x)}</li>`).join('')}</ul><p class="note"><b>What we cannot see.</b> ${T.unknown[0]}</p><p class="note">Confidence: ${T.confidence.toLowerCase()}. No roster cut is needed; both teams stay legal.</p></div>`;
  return { league: l.id, l3: tradeStrap(), html: `<div class="split tradev">${stage}<div class="detail">${steps}${slider}${why}</div></div>` };
}

/* ---------- Draft: live from the script ---------- */
const DR = { taken: D.script.slice(0, D.startAt).map((id, i) => ({ id, n: i + 1 })), rest: D.script.slice(D.startAt), wait: 5, clock: D.clockSeconds, paused: false, chosen: null, mine: [], sent: false };
const pickNo = () => DR.taken.length + 1;
const onClock = () => D.order[pickNo() - 1] || null;
const isMine = () => onClock()?.team === ME;
const pool = () => { const t = new Set(DR.taken.map((x) => x.id)); return D.prospects.filter((p) => !t.has(p.id)); };
const adviceNow = () => advise(pool(), pickNo())[0];
const chanceNote = (a) => { const n = nextMine(pickNo()); return n ? `${Cap(chanceWords(a.last))} to last until ${n.label}.` : 'This is your last pick.'; };
/** What just happened, said the way a booth would: from rank and pick number only. */
function pickLine({ id, n }) { const p = RK[id], d = n - p.rank; return d <= -3 ? `Ranked ${nth(p.rank)}, so he goes ${words[-d] || -d} spots early.` : d >= 3 ? `Ranked ${nth(p.rank)}. He fell ${words[d] || d} spots.` : `Ranked ${nth(p.rank)}, taken ${nth(n)}. No surprise.`; }
function runNote() {
  const lastN = DR.taken.slice(-6), c = {}; lastN.forEach((x) => (c[RK[x.id].pos] = (c[RK[x.id].pos] || 0) + 1));
  const [pos, k] = Object.entries(c).sort((a, b) => b[1] - a[1])[0] || []; if (!k || k < 3) return `No run on: the last ${words[lastN.length]} picks were spread across positions.`;
  const left = pool().filter((p) => p.pos === pos && p.tier <= 4).length;
  return `Run on ${POS_PLURAL[pos].toLowerCase()}: ${words[k]} of the last ${words[lastN.length]}. ${D.needs[pos] === 'Set' ? 'You are set there, so it pushes other players down to you.' : left ? `${Cap(words[left] || String(left))} left in the first four tiers, and you need one.` : 'The good ones are gone.'}`;
}
const teamSays = (t) => (t === ME ? 'You take' : `${t} take${/s$/.test(t) ? '' : 's'}`);
function airHtml(W) {
  const x = DR.taken[DR.taken.length - 1], p = RK[x.id], o = D.order[x.n - 1], mine = o.team === ME;
  return `<div class="air ${mine ? 'mine' : ''}"><p class="air-top"><b>${o.label}</b><span>${teamSays(o.team)}</span></p><p class="air-first">${p.name.split(' ')[0]}</p>${fitLine(p.name.split(' ')[1], W, wide() ? 108 : 78)}<p class="air-b"><b>${Cap(POS_WORD[p.pos])}</b>, ${p.team}, age ${p.age}</p><p class="air-say">${pickLine(x)}</p></div>`;
}
function clockHtml() {
  const o = onClock(); if (!o) return '<p class="ck-done"><b>That is the draft.</b></p>';
  const m = isMine(), nx = nextMine(pickNo() - 1), away = nx ? nx.pick - pickNo() : 0;
  if (m) return '';
  return `<p class="ck"><span><b>${o.label}</b> ${o.team}</span><span id="ck-wait">${DR.paused ? 'Paused' : `Next pick in ${DR.wait}`}</span></p><p class="ck-me">${away === 1 ? 'You pick next.' : nx ? `You pick in ${away}, at ${nx.label}.` : 'No picks left for you.'}</p>`;
}
const clockFmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
/** Why this player now. For a position that is already set, say what happens to the one we need. */
function whyNow(p) {
  if (D.needs[p.pos] !== 'Set') return `Your ${POS_PLURAL[p.pos].toLowerCase()} are ${D.needs[p.pos].toLowerCase()}.`;
  const nx = nextMine(pickNo()), q = pool().filter((x) => D.needs[x.pos] !== 'Set').sort((a, b) => b.value * NEED[D.needs[b.pos]] - a.value * NEED[D.needs[a.pos]])[0], c = q && nx ? lasts(q, pickNo() + 1, nx.pick) : 0;
  return c >= 0.5 ? `You are set at ${POS_WORD[p.pos]}, but ${q.name}, the ${POS_WORD[q.pos]} you need, is ${chanceWords(c)} to last until ${nx.label}.` : `You are set at ${POS_WORD[p.pos]}. He is simply worth more than anyone at a position you need.`;
}
function mineHtml(W) {
  const a = adviceNow(), p = a.p, o = onClock(), same = pool().filter((q) => q.tier === p.tier).length;
  return `<div class="yours"><div class="y-top"><p><b>You are on the clock</b><span>${o.label}${o.via && o.via !== 'own' ? `, from ${o.via}` : ''}</span></p><p class="y-clock" id="y-clock" role="timer" aria-label="Time left">${clockFmt(DR.clock)}</p></div>
    <p class="air-first">Take ${p.name.split(' ')[0]}</p>${fitLine(p.name.split(' ')[1], W, wide() ? 108 : 78)}<p class="air-b"><b>${Cap(POS_WORD[p.pos])}</b>, ${p.team}, age ${p.age}</p>
    <ul class="y-why"><li>${same === 1 ? `Last player left in Tier ${p.tier}.` : `One of ${words[same] || same} left in Tier ${p.tier}.`} ${whyNow(p)}</li><li>${chanceNote(a)}</li><li>About ${p.starter} in 100 like him become starters. ${p.bust} in 100 bust.</li></ul></div>`;
}
/** While others pick: who we want at the next turn, in order, with the chance each one gets there. */
function comingHtml() {
  const nx = nextMine(pickNo() - 1), a = wishList(pool(), pickNo()); if (!nx || !a.length) return '';
  return `<div class="coming"><p>Your list for ${nx.label}</p><ol>${a.map(({ p, c }) => `<li><b>${p.name}</b><span>${p.pos}, Tier ${p.tier}</span><span>${chanceWords(c)}</span></li>`).join('')}</ol></div>`;
}
const draftStage = (W) => (isMine() ? mineHtml(W) : airHtml(W) + clockHtml() + comingHtml());
function boardHtml() {
  const P0 = pool(), m = isMine(), from = m ? pickNo() + 1 : pickNo(), nx = nextMine(m ? pickNo() : pickNo() - 1), adv = m ? adviceNow().p.id : wishList(P0, pickNo())[0]?.p.id;
  const tiers = [1, 2, 3, 4, 5, 6].map((t) => [t, D.prospects.filter((p) => p.tier === t)]);
  const goneIds = new Set(DR.taken.map((x) => x.id));
  return `<div class="bd-head"><h2>The board</h2><p class="lead">${nx ? `Chance each player is still there at <b>${nx.label}</b>, from average draft position and its spread.` : 'You have no picks left. The board shows who is available.'}</p></div>
    ${tiers.map(([t, all]) => { const left = all.filter((p) => !goneIds.has(p.id)); return `<section class="tier" aria-label="Tier ${t}, ${left.length} of ${all.length} left"><h3><span>Tier ${t}</span><span class="tk ${all.length > 12 ? 'many' : ''}" aria-hidden="true">${all.map((p) => `<i class="${goneIds.has(p.id) ? '' : 'on'}"></i>`).join('')}</span><span>${left.length ? `${left.length} of ${all.length} left` : 'all gone'}</span></h3>
      ${left.length ? `<ul>${left.map((p) => { const c = nx ? lasts(p, from, nx.pick) : 0; return `<li><button class="pr ${DR.chosen === p.id ? 'sel' : ''} ${adv === p.id ? 'adv' : ''}" data-act="choose" data-id="${p.id}" data-k="p-${p.id}" aria-pressed="${DR.chosen === p.id}"><span class="pr-r">${p.rank}</span><span class="r-name"><b>${p.name}</b><span>${p.pos}, ${p.team}${D.needs[p.pos] !== 'Set' ? `, <em>you need one</em>` : ''}</span></span><span class="pr-c">${nx ? `<i class="cb" aria-hidden="true"><u style="width:${(100 * c).toFixed(0)}%"></u></i><span>${chanceWords(c)}</span>` : ''}</span></button></li>`; }).join('')}</ul>` : ''}</section>`; }).join('')}`;
}
const tickHtml = () => `<ol class="ticks" aria-label="Picks so far">${[...DR.taken].reverse().map((x) => { const o = D.order[x.n - 1], p = RK[x.id]; return `<li class="${o.team === ME ? 'me' : ''}"><span>${o.label}</span><b>${p.name[0]}. ${p.name.split(' ')[1]}</b><span>${p.pos}</span></li>`; }).join('')}</ol>`;
function draftStrap() {
  const o = onClock(); if (!o) return l3({ b: `You drafted ${words[DR.mine.length] || DR.mine.length} players`, s: 'Rosters are unchanged in this sample', cap: 'Run it again', act: 'redraft' });
  const m = isMine(), pick = DR.chosen ? RK[DR.chosen] : m ? adviceNow().p : wishList(pool(), pickNo())[0]?.p;
  if (m) return l3({ b: pick.name, s: DR.sent ? 'Copied. Waiting for Sleeper' : DR.chosen && DR.chosen !== adviceNow().p.id ? `${pick.pos}, Tier ${pick.tier}. Your choice, not ours` : `${pick.pos}, Tier ${pick.tier}, our pick`, cap: DR.sent ? 'Copied' : 'Copy name, open Sleeper', act: 'draft-pick' });
  const nx = nextMine(pickNo() - 1);
  return `<div class="l3 in"><div class="l3-text"><b>${nx ? pick.name : 'No picks left'}</b><span>${nx ? `${DR.chosen ? 'Your target, ' : ''}${DR.chosen ? chanceWords(lasts(pick, pickNo(), nx.pick)) : Cap(chanceWords(lasts(pick, pickNo(), nx.pick)))} to reach ${nx.label}` : 'You can keep watching'}</span></div><button class="quiet" data-act="pause" data-k="pause" aria-label="${DR.paused ? 'Resume the draft' : 'Pause the draft'}">${icon(DR.paused ? 'play' : 'pause', 22)}</button>${nx ? '<button class="cap" data-act="to-me">To my pick</button>' : '<button class="cap" data-act="to-me">To the end</button>'}</div>`;
}
function viewDraft() {
  const l = LG[D.league], W = fitW('draft'), m = isMine();
  if (S.league !== l.id) S.league = l.id;
  const stage = `<section class="stage draft ${m ? 'go' : ''}" id="air" data-l="${col(l.id)}"><div class="turf"></div><h1 class="sr">${D.name}</h1>${draftStage(W)}</section>`;
  return { league: l.id, l3: draftStrap(), html: `<div class="split draftv">${stage}<div class="detail"><div class="band slim" data-l="${col(l.id)}"><div id="ticks">${tickHtml()}</div><p class="run-n" id="run">${runNote()}</p><ul class="needs" aria-label="What your roster needs">${['RB', 'TE', 'QB', 'WR'].map((k) => `<li class="${D.needs[k] === 'Set' ? '' : 'on'}"><b>${k}</b> ${D.needs[k].toLowerCase()}</li>`).join('')}</ul></div><div class="band alt board" id="board" data-l="${col(l.id)}">${boardHtml()}</div></div></div>` };
}

/* ---------- Team ---------- */
const NEEDN = (l) => ({ QB: /Superflex/.test(l.format) ? 2 : 1, RB: 3, WR: 4, TE: 1 });
function viewTeam() {
  const l = LG[S.league], W = fitW('team'), need = NEEDN(l), cw = (wide() ? 640 : vw()) / 4 - (wide() ? 38 : 19), dyn = l.type === 'dynasty', open = S.depthAll;
  const pos = ['QB', 'RB', 'WR', 'TE'], worst = [...pos].sort((a, b) => l.depth[b].rank / l.depth[b].of - l.depth[a].rank / l.depth[a].of || (l.depth[a].points - l.depth[a].leagueMedian) - (l.depth[b].points - l.depth[b].leagueMedian))[0];
  const cols = pos.map((k) => { const d = l.depth[k], y = rankY(d.rank, d.of), up = y < 52; return `<div class="pl" role="img" aria-label="${POS_PLURAL[k]} rank ${d.rank} of ${d.of}: ${d.points} points a week, league median ${d.leagueMedian}, best ${d.leagueBest}"><i class="ln now" style="bottom:${y}%"></i><span class="${up ? 'over' : 'under'} patch" style="${up ? `bottom:${y}%` : `top:${100 - y}%`}"><b ${k === worst ? 'data-pen="loop"' : ''}>${nth(d.rank)}</b></span></div>`; }).join('');
  const depth = pos.map((k) => { const a = l.roster.filter((r) => PL[r.id].pos === k).sort((x, y) => (x.taxi - y.taxi) || PL[y.id].ppg - PL[x.id].ppg), cut = open ? a : a.slice(0, Math.max(need[k], 4));
    return `<div class="dp"><h3>${k}<span>${signed(l.depth[k].points - l.depth[k].leagueMedian)}</span></h3><ul>${cut.map((r, i) => `<li class="${i < need[k] ? 'st' : ''}"><button data-act="player" data-id="${r.id}">${fitSmall(last(r.id), cw, wide() ? 18 : 16)}<span>${full(r.id).split(' ')[0]} ${PL[r.id].ppg.toFixed(1)}${r.taxi ? ', taxi' : r.status === 'Out' ? ', out' : ''}</span></button></li>`).join('')}${!open && a.length > cut.length ? `<li class="more">${a.length - cut.length} more</li>` : ''}</ul></div>`; }).join('');
  const stage = `<section class="stage team" data-l="${col(l.id)}" data-pen-host><div class="turf"></div><h1 aria-label="${l.name}">${fitLine(l.name, W, wide() ? 72 : 50)}</h1><p class="t-line">${l.record}, ${nth(l.place)} of ${l.of}. ${l.format.replace(/^\d+ teams, /, '')}.</p>
    <dl class="t-nums"><div><dt>Playoffs</dt><dd>${pct(l.playoffPct)}</dd></div><div><dt>Title</dt><dd>${pct(l.titlePct)}</dd></div>${dyn ? `<div><dt>Roster value</dt><dd>${nth(l.valueRank)}</dd></div>` : `<div><dt>Strength</dt><dd>${nth(l.strengthRank)}</dd></div>`}<div><dt>Average age</dt><dd>${l.avgAge}</dd></div></dl>
    <div class="pos-lanes"><div class="yards" aria-hidden="true">${Array.from({ length: l.of }, (_, i) => `<i style="bottom:${100 * i / (l.of - 1)}%"></i>`).join('')}</div><span class="edge t" aria-hidden="true">Best in the league</span><span class="edge b" aria-hidden="true">Last</span><span class="edge b r">Points a week v the median team</span>${cols}</div>
    <div class="depth">${depth}</div><div class="depth-n"><p>Under each name: points a game${/TE \+/.test(l.format) ? ', before the tight end bonus' : ''}. Bold names start.</p><button class="ghost" data-act="depth">${open ? 'Show fewer' : `Show all ${l.roster.length}`}</button></div></section>`;
  const years = [...new Set(l.picks.map((p) => p.season))];
  const picks = dyn ? `<div class="band alt" data-l="${col(l.id)}"><h2>Your picks</h2><p class="lead">${sum(l.picks, (p) => p.round === 1)} firsts in the next ${words[years.length]} drafts${l.picks.some((p) => p.from !== 'own') ? ', solid ones came from other teams' : ''}.</p><table class="picks"><thead><tr><th scope="col"><span class="sr">Year</span></th><th scope="col">1st</th><th scope="col">2nd</th><th scope="col">3rd</th></tr></thead><tbody>${years.map((y) => `<tr><th scope="row">${y}</th>${[1, 2, 3].map((r) => `<td>${l.picks.filter((p) => p.season === y && p.round === r).sort((a, b) => (b.from === 'own') - (a.from === 'own')).map((p) => `<span class="${p.from === 'own' ? 'own' : 'got'}">${p.from === 'own' ? 'Yours' : p.from}</span>`).join('') || '<span class="gone">Traded</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : `<div class="band alt" data-l="${col(l.id)}"><h2>Redraft league</h2><p class="lead">Rosters reset in August, so there are no future picks and no three-year plan to weigh.</p></div>`;
  const o = FFCC.outlook, has = o.league === l.id, k = S.plan3, p = o.plans[k];
  const plan = has ? `<div class="band" id="plan" data-l="${col(l.id)}"><h2>Three ways to run this team</h2><div class="seg" role="group" aria-label="Plan">${o.plans.map((q, i) => `<button data-act="plan" data-v="${i}" data-k="pl-${i}" aria-pressed="${i === k}">${q.name}</button>`).join('')}</div>
      <p class="plan-say">${planSay(p, o)}</p>${outlookChart(o, k, wide() ? 420 : 340, wide() ? 230 : 210)}<p class="key"><span><i class="k-sel"></i>${p.name}, low to high</span><span><i class="k-oth"></i>${o.plans.filter((_, i) => i !== k).map((q) => q.name).join(' and ')}</span></p>
      <p class="note">Chance of a title in each season. ${o.note} Read it as a direction, not odds.</p></div>`
    : dyn ? `<div class="band" data-l="${col(l.id)}"><h2>Three-year outlook</h2><p class="lead">Only ${LG[o.league].name} has a plan outlook in this sample.</p><button class="ghost line" data-act="open-plan">See it for ${shortName(LG[o.league])}</button></div>` : '';
  const near = l.standings.map((s, i) => [s, i]);
  const table = `<div class="band ${has || dyn ? 'alt' : ''}" data-l="${col(l.id)}"><h2>Standings</h2><table class="stand"><thead><tr><th scope="col">Team</th><th scope="col">Record</th><th scope="col">Points</th></tr></thead><tbody>${near.map(([s, i]) => `<tr class="${s.me ? 'me' : ''}"><th scope="row"><span>${i + 1}</span>${s.name}</th><td>${s.w}-${s.l}</td><td>${s.pf.toLocaleString('en-US', { minimumFractionDigits: 1 })}</td></tr>`).join('')}</tbody></table></div>`;
  return { league: l.id, l3: teamStrap(l, worst), html: `<div class="split teamv">${stage}<div class="detail">${plan && has ? plan + picks : picks + plan}${table}</div></div>` };
}
const planSay = (p, o) => ({ 'Compete now': `The best shot next season, ${whole(p.low[0])} to ${whole(p.high[0])}%, and it fades from there.`, Balanced: `Little next season, then a fair chance in ${o.years[1]} and ${o.years[2]}.`, Rebuild: `Gives up ${o.years[0]}. By ${o.years[2]} it has the highest middle estimate, but the range is wide: ${whole(p.low[2])} to ${whole(p.high[2])}%.` }[p.name]);
function teamStrap(l, worst) {
  const d = l.depth[worst], day = S.moment === 'gameday', w = lineupState(l);
  if (l.id === FFCC.outlook.league) { const p = FFCC.outlook.plans[S.plan3]; return S.done.plan === p.name ? l3({ b: `Plan set: ${p.name.toLowerCase()}`, s: 'Trades and picks are judged against it', quiet: 'Undo', qact: 'plan-undo' }) : l3({ b: p.name === 'Rebuild' ? 'Rebuild is our pick here' : `You are looking at: ${p.name.toLowerCase()}`, s: p.name === 'Rebuild' ? 'Young core, 9th of 10 in strength' : 'Our pick is the rebuild', cap: `Set plan: ${p.name.toLowerCase()}`, act: 'plan-set' }); }
  if (l.id === T.league) return l3({ b: `${POS_PLURAL[worst]} are the hole`, s: `${nth(d.rank)} of ${d.of}. One offer fixes part of it`, cap: 'See the trade', act: 'go', data: 'data-to="trade"' });
  if (!day && l.id === D.league) return l3({ b: `${POS_PLURAL[worst]} rank ${nth(d.rank)}`, s: 'The draft room says backs first', cap: 'Open the draft', act: 'go', data: 'data-to="draft"' });
  if (!day) return l3({ b: 'Nothing to do until August', s: 'This league drafts from scratch' });
  return w.open ? l3({ b: `${POS_PLURAL[worst]} rank ${nth(d.rank)} of ${d.of}`, s: `First, ${plural(w.w.legal.length, 'lineup swap')} for today`, cap: 'See the swaps', act: 'go', data: 'data-to="lineup"' }) : l3({ b: 'This week is planned', s: `${Math.round(w.win)}% to win` });
}

/* ---------- Player: his name across the colours of every team that owns him ---------- */
function viewPlayer() {
  const id = S.player, p = PL[id], day = S.moment === 'gameday', own = ownedIn(id).filter((x) => day || LG[x].type === 'dynasty'), i = INTEL[id], W = fitW('player'), order = RUN[S.moment].filter((x) => own.includes(x)), bars = order.length ? order : [S.league];
  const r0 = LG[bars[0]].roster.find((x) => x.id === id) || FFCC.leagues.flatMap((l) => l.matchup.oppStarters).find((x) => x.id === id), R = i ? { ...r0, floor: i.range.floor, ceil: i.range.ceil, proj: i.range.mid } : r0;
  const side = RUN[S.moment].map((lid) => { const l = LG[lid], mine = l.roster.some((x) => x.id === id), st = lineupState(l).starters.some((x) => x.id === id), opp = day && l.matchup.oppStarters.some((x) => x.id === id); return { l, mine: mine && (day || l.type === 'dynasty'), st, opp, say: !day ? (l.type === 'redraft' ? 'Rosters reset in August' : mine ? 'On your roster' : 'Not on your roster') : mine ? (st ? 'Starting for you' : 'On your bench') : opp ? 'Against you today' : 'Not in your game' }; });
  const max = 35, x = (v) => `${(100 * Math.min(max, v) / max).toFixed(1)}%`;
  const range = R && R.proj ? `<div class="rng" role="img" aria-label="This week: ${R.floor} to ${R.ceil} points, most likely around ${R.proj}."><div class="rng-n"><b style="left:${x(R.floor)}">${Math.round(R.floor)}</b><b class="mid" style="left:${x(R.proj)}">${Math.round(R.proj)}</b><b style="left:${x(R.ceil)}">${Math.round(R.ceil)}</b></div><div class="rng-t"><i style="left:${x(R.floor)};width:calc(${x(R.ceil)} - ${x(R.floor)})"></i><em style="left:${x(R.proj)}"></em></div>${i ? `<div class="rng-d">${i.games.map((g) => `<i style="left:${x(g.points)}"></i>`).join('')}</div>` : ''}<p>${i ? `Points ${day ? 'this week' : 'in a normal week'}, poor to great. Dots are his last ten games: ${words[usageRead(i).inside]} landed inside.` : `Points ${day ? 'this week' : 'in a normal week'}, from a poor game to a great one.`}</p></div>` : `<p class="rng-off">${R?.status === 'Bye' ? 'On a bye this week.' : R?.status === 'Out' ? 'Ruled out this week.' : 'No projection this week.'}</p>`;
  const nick = last(id), intelIds = FFCC.intel.map((q) => q.id);
  const stage = `<section class="stage playr" data-l="${col(bars[0])}"><div class="p-bars" aria-hidden="true">${bars.map((b) => `<i data-l="${col(b)}">${mark(col(b), 'mk-l')}<span>${shortName(LG[b])}</span></i>`).join('')}</div><div class="turf"></div>
    <h1 aria-label="${h(p.name)}"><span class="p-first">${p.pos === 'DEF' ? '' : p.name.split(' ')[0]}</span>${fitLine(nick, W, wide() ? 140 : 84)}</h1><p class="p-line">${Cap(POS_WORD[p.pos])}, ${p.team}${p.age ? `, age ${p.age}` : ''}${R?.status ? `, ${R.status.toLowerCase()}` : ''}${day && R?.opp ? `. ${kickText(R.order)} v ${R.opp}` : ''}</p>${range}</section>`;
  const sw = `<div class="p-switch" role="group" aria-label="Deep profiles in this sample">${intelIds.map((q) => `<button data-act="player" data-id="${q}" aria-pressed="${q === id}">${tag(q)}</button>`).join('')}</div>`;
  const where = `<section class="band alt" data-l="${col(bars[0])}"><h2>${day ? 'In your five games today' : 'Where you hold him'}</h2><ul class="touch">${side.map((q) => `<li data-l="${col(q.l.id)}" class="${q.mine ? 'own' : q.opp ? 'opp' : ''}">${mark(col(q.l.id), 'mk-l')}<b>${shortName(q.l)}</b><span>${q.say}</span></li>`).join('')}</ul><p class="note">${own.length > 1 ? `One injury hits ${words[own.length]} of your ${day ? 'five' : 'three dynasty'} teams.` : own.length ? 'He is on one of your five teams.' : 'You do not own him anywhere.'}</p></section>`;
  if (!i) return { league: bars[0], l3: l3({ b: own.length ? `Yours in ${listOf(order.map((q) => shortName(LG[q])))}` : 'Not on your teams', s: 'No deep profile in this sample', cap: 'Open a deep one', act: 'player', data: `data-id="${intelIds[0]}"` }), html: `<div class="split playerv">${stage}<div class="detail">${sw}${where}<section class="band" data-l="${col(bars[0])}"><h2>Season so far</h2><p class="lead">Projects for ${p.ppg.toFixed(1)} points a game${p.posRank && p.age ? `, ${nth(p.posRank)} at his position` : ''}. This sample has game logs and value history for ${listOf(intelIds.map((q) => full(q)))} only.</p></section></div></div>` };
  const u = usageRead(i), gap = i.yours - i.market;
  const usage = `<section class="band" data-l="${col(bars[0])}"><h2>${Math.abs(u.all) < 1 ? 'Scoring what his usage says' : u.all < 0 ? 'Scoring less than his usage' : 'Scoring more than his usage'}</h2><p class="lead">His usage was worth ${u.expected.toFixed(1)} points a week and he scored ${u.points.toFixed(1)}. Over his last four games the gap is ${Math.abs(u.four).toFixed(0)}. ${u.all < 0 ? 'If the usage holds, more points should follow.' : 'Expect a little less.'}</p>
      <p class="key"><span><i class="k-dot"></i>Scored</span><span><i class="k-exp"></i>What the usage was worth</span></p>${usageChart(i, wide() ? 420 : 362, 176)}<p class="tip" id="tip" aria-hidden="true">Tap a week for its numbers.</p>
      <details><summary>All ten games as a table</summary><table class="stand"><thead><tr><th scope="col">Week</th><th scope="col">Scored</th><th scope="col">Usage worth</th><th scope="col">Snaps</th></tr></thead><tbody>${i.games.map((g) => `<tr><th scope="row">${g.week}</th><td>${g.points.toFixed(1)}</td><td>${g.expected.toFixed(1)}</td><td>${g.snaps}%</td></tr>`).join('')}</tbody></table></details></section>`;
  const v = i.valueHistory, ch = v[v.length - 1] / v[0] - 1;
  const value = `<section class="band" data-l="${col(bars[0])}"><h2>${gap <= -5 ? 'You like him more than the market' : gap >= 5 ? 'The market likes him more than you' : 'You and the market agree'}</h2><div class="ranks"><p><b>${nth(i.yours)}</b><span>on your list</span></p><p><b>${nth(i.market)}</b><span>on the market</span></p></div><p class="lead">His price is ${ch > 0 ? 'up' : 'down'} ${Math.abs(ch * 100).toFixed(0)}% in two years. ${i.ageCurve}; he is ${p.age}.</p>${valueChart(i, wide() ? 420 : 362, 158)}<p class="tip" id="vtip" aria-hidden="true">Drag along the line for any month.</p></section>`;
  const l2 = i.games.slice(-2).map((g) => `${g.snaps}%`).join(' and ');
  const mind = `<section class="band alt" data-l="${col(bars[0])}"><h2>What would change our mind</h2><ul class="mind">${i.changeMind.map((c) => `<li><b>${c}</b><span>${/Snap share/.test(c) ? `Last two weeks: ${l2}. Not close.` : /market/i.test(c) ? `Now ${nth(i.market)} on the market, ${nth(i.yours)} on your list.` : 'Not tracked in this sample.'}</span></li>`).join('')}</ul><p class="note"><b>What we cannot see.</b> ${i.unknown}.</p></section>`;
  const on = S.done[`watch-${id}`], call = gap <= -5 ? ['Hold him', 'You would sell below your own price'] : gap >= 5 ? ['Listen to offers', 'The market pays more than you think he is worth'] : ['Hold him', 'Fair price, and usage says more is coming'];
  return { league: bars[0], l3: on ? l3({ b: 'Watching both signs', s: 'You hear from us if one trips', quiet: 'Stop', qact: 'watch' }) : l3({ b: call[0], s: call[1], cap: 'Watch these signs', act: 'watch' }), html: `<div class="split playerv">${stage}<div class="detail">${sw}${usage}${value}${where}${mind}</div></div>` };
}
