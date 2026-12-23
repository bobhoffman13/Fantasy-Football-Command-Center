/* ---------- Home: five bars on one gridiron ---------- */
const yardLines = (a, mid = 50) => a.map((v) => `<i class="${v === mid ? 'mid' : ''}" style="bottom:${v}%"></i>`).join('');
const TENS = [10, 20, 30, 40, 50, 60, 70, 80, 90];
const util = () => `<div class="util"><button data-act="moment" data-k="moment" aria-label="Sample moment: ${MOMENTS.find((m) => m[0] === momentKey())[1]}. Switch to the next one."><span>${{ gameday: 'Sunday 9:12 AM', scratch: 'Sunday 9:31 AM', offseason: 'Draft night, May 11' }[momentKey()]}</span>${icon('skip', 17)}</button><button data-act="theme" data-k="theme" aria-label="${isDark() ? 'Switch to the day look' : 'Switch to the night look'}">${icon(isDark() ? 'sun' : 'moon', 21)}</button></div>`;
/** Leagues whose lineup still holds a starter who cannot play. They come before everything else on Home. */
const holes = () => RUN.gameday.filter((id) => { const w = lineupState(LG[id]); return w.open && w.w.legal.some((c) => c.must); });
function homeGameday() {
  const ids = RUN.gameday, st = ids.map((id) => lineupState(LG[id])), up = st.filter((w) => win5(w.win) >= 60).length, down = st.filter((w) => win5(w.win) <= 40).length, even = ids.filter((id, i) => win5(st[i].win) > 40 && win5(st[i].win) < 60).map((id) => Cap(col(id))), open = st.filter((w) => w.open).length, W = wide() ? vw() - 260 : vw() - 2 * PAD, hole = holes(), who = [...OUT][0];
  const title = hole.length ? `${said(who)} is out` : up === 5 ? 'Ahead in all five' : down === 5 ? 'Behind in all five' : even.length === 5 ? 'All five are close' : Cap([up && `ahead in ${words[up]}`, down && `chasing ${words[down]}`, even.length && `${words[even.length]} even`].filter(Boolean).slice(0, 2).join(', '));
  const evenAt = ids.map((id, i) => [Math.min(...[st[i].win, st[i].target].map((v) => Math.abs(v - 58))), i]).sort((a, b) => b[0] - a[0])[0][1];
  const lanes = ids.map((id, i) => {
    const l = LG[id], w = st[i], m = l.matchup, y = w.win, z = w.target, r = (w.applied ? w.w.top : w.w.now).reach, out = hole.includes(id), was = out ? winOf(m.current.starters, l) : 0, fill = out && w.w.legal.find((c) => c.must);
    return `<li data-l="${col(id)}"><button class="lane ${hole.length && !out ? 'calm' : ''}" data-act="open" data-id="${id}" aria-label="${l.name} against ${m.opponent}. ${out ? `${full(who)} is out. ` : ''}About ${win5(y)} percent to win, give or take ${GIVE}${w.open ? `, about ${win5(z)} percent with ${plural(w.w.legal.length, 'swap')}` : ', lineup planned'}. Open lineup.">
      <span class="plot">
        ${i === evenAt ? '<span class="even">Even</span>' : ''}
        ${out ? `<i class="ln was" style="bottom:${yp(was)}%"></i>` : ''}
        ${w.open ? `<i class="gz" style="bottom:${yp(y)}%;height:${Math.max(0, yp(z) - yp(y))}%"></i><i class="ln top" style="bottom:${yp(z)}%"></i><b class="topn" style="bottom:${yp(z)}%">${win5(z)}</b>` : ''}
        <i class="reach" style="bottom:${yp(r[0]).toFixed(1)}%;height:${(yp(r[1]) - yp(r[0])).toFixed(1)}%"></i><i class="ln now" style="bottom:${yp(y)}%"></i>
        <span class="under patch" style="top:${100 - yp(y)}%"><b>${win5(y)}<small>%</small></b><span>±${GIVE}</span><span>v ${m.manager}</span>${wide() ? `<span class="more">${h(m.opponent)}, ${m.record}</span>${w.open ? `<span class="more">${out ? `Start ${h(tag(fill.start))}` : plural(w.w.legal.length, 'swap')}</span>` : ''}` : ''}${w.open ? (wide() ? '' : `<span class="todo">${out ? 'Fix him' : plural(w.w.legal.length, 'swap')}</span>`) : '<span class="todo">Planned</span>'}</span>
      </span></button></li>`;
  }).join('');
  const first = stories('gameday').find((s) => s.kind === 'lineup' && !isDone(s)), rest = stories('gameday').find((s) => !['lineup', 'scratch'].includes(s.kind) && !S.done[s.id]);
  const strap = hole.length ? l3({ b: `${Cap(plural(hole.length, 'lineup'))} with a hole`, s: 'The best replacements are ready', cap: `Fix ${hole.length > 1 ? `all ${words[hole.length]}` : 'it'}`, act: 'fix' })
    : first ? l3({ b: `${shortName(LG[first.league])} first`, s: `${Cap(plural(plan(LG[first.league]).legal.length, 'swap'))}: about ${win5(first.from)}% to ${win5(first.to)}%`, cap: 'See the swaps', act: 'open', d: { id: first.league } })
    : l3({ b: 'All five lineups are planned', s: rest ? `Next up: ${rest.short.toLowerCase()}` : 'Nothing else needs you today', cap: rest ? 'Open next' : '', act: 'go', d: { to: 'next' } });
  const lead = hole.length ? `He starts for you in ${listOf(hole.map((id) => shortName(LG[id])))} and will score zero. <b>${minsToLock()} minutes</b> to fix it.`
    : `<b>${minsToLock()} minutes</b> until the first lineups lock.${up && down && even.length ? ` ${even.length > 2 ? `${even.slice(0, -1).join(', ')} and ${even.at(-1)}` : even.join(' and ')} ${even.length > 1 ? 'are' : 'is'} even.` : ''} ${open === 0 ? 'Nothing left to change.' : open === 5 ? 'All five can be better.' : `${Cap(words[open])} can still be better.`}`;
  return { l3: strap, html: `<section class="wall ${hole.length ? 'alarm' : ''}"><ol class="lanes">${lanes}</ol><div class="grid" aria-hidden="true">${yardLines([20, ...TENS.slice(2)].map(yp), yp(50))}</div><div class="turf"></div>${util()}
    <header class="cold"><h1 aria-label="${title}">${fitBlock(title, W, { sizes: wide() ? [112, 104, 96, 88, 80, 72] : short() ? [52, 48, 44] : [66, 62, 58, 54, 50, 46], lines: wide() ? 1 : 2, min: 66 })}</h1><p>${lead}</p></header></section>${watchHtml('gameday')}${closing()}` };
}
const rankY = (r, n) => 100 * (n - r) / (n - 1);
function homeOffseason() {
  const ids = RUN.offseason, W = wide() ? vw() - 260 : vw() - 2 * PAD, o = onClock(), nx = nextMine(pickNo() - 1), mine = isMine(), best = mine && options()[0].p;
  const title = mine ? 'You are on the clock in Harbor' : o ? 'Harbor is drafting' : 'The Harbor draft is over';
  const lanes = ids.map((id) => {
    const l = LG[id], dyn = l.type === 'dynasty', a = rankY(l.strengthRank, l.of), b = rankY(l.valueRank, l.of), up = a >= b;
    if (!dyn) return `<li data-l="${col(id)}"><button class="lane rest" data-act="open" data-id="${id}" aria-label="${l.name}. Redraft league, no roster until the August draft. Open team."><span class="plot"><span class="under" style="top:42%"><span>No roster until August</span></span></span></button></li>`;
    return `<li data-l="${col(id)}"><button class="lane" data-act="open" data-id="${id}" aria-label="${l.name}. ${nth(l.strengthRank)} of ${l.of} in strength, ${nth(l.valueRank)} in roster value. Open."><span class="plot">
      <i class="ln now" style="bottom:${a}%"></i><span class="${up ? 'over' : 'under'} patch" style="${up ? `bottom:${a}%` : `top:${100 - a}%`}"><b>${nth(l.strengthRank)}</b><span>strength</span></span>
      <i class="ln val" style="bottom:${b}%"></i><span class="${up ? 'under' : 'over'} patch light" style="${up ? `top:${100 - b}%` : `bottom:${b}%`}"><b>${nth(l.valueRank)}</b><span>value</span></span>
    </span></button></li>`;
  }).join('');
  return { l3: l3({ b: mine ? `Harbor, pick ${o.label}` : nx ? `You pick again at ${nx.label}` : 'Your class is in', s: mine ? `${clockFmt(DR.clock)} left. Take ${names(best.name)[1]}` : o ? 'The room is picking' : 'Four picks made', cap: mine ? 'Make the pick' : 'Open the draft', act: 'go', d: { to: 'draft' } }),
    html: `<section class="wall off"><ol class="lanes">${lanes}</ol><div class="grid ranks" aria-hidden="true">${yardLines([0, 25, 50, 75, 100], -1)}</div><div class="turf"></div>${util()}
    <header class="cold"><h1 aria-label="${title}">${fitBlock(title, W, { sizes: wide() ? [112, 104, 96, 88, 80, 72] : short() ? [46, 42, 38] : [58, 54, 50, 46, 42], lines: wide() ? 1 : 2, min: 66 })}</h1>
      <p>Solid line: how strong the roster is now. Dashed: what it is worth. First place is at the top.</p></header></section>${watchHtml('offseason')}${closing()}` };
}
function watchHtml(when) {
  const ids = RUN[when], day = when === 'gameday';
  const rows = day ? watchList((l) => lineupState(l).starters) : FFCC.exposure.map((e) => ({ id: e.id, at: Object.fromEntries(e.leagues.filter((x) => LG[x].type === 'dynasty').map((x) => [x, 'for'])) })).filter((e) => Object.keys(e.at).length > 1).slice(0, 6);
  const say = (e) => { const f = ids.filter((i) => e.at[i] === 'for').map((i) => shortName(LG[i])), a = ids.filter((i) => e.at[i] === 'against').map((i) => shortName(LG[i])); return `${f.length ? `Yours in ${listOf(f)}. ` : ''}${a.length ? `Against you in ${listOf(a)}.` : ''}`; };
  return `<section class="watch" aria-labelledby="watch-h"><div class="cols" aria-hidden="true">${ids.map((id) => `<i data-l="${col(id)}"></i>`).join('')}</div>
    <div class="watch-head"><h2 id="watch-h">${day ? 'Players to watch' : 'Held in more than one league'}</h2><p>${day ? 'They matter in more than one of your games.' : 'One bad injury hits every team he is marked on.'}</p></div>
    <ul>${rows.map((e) => `<li><button class="w-row" data-act="player" data-id="${e.id}"><span class="w-name"><b>${h(full(e.id))}</b><span>${PL[e.id].pos}${day ? `, ${kickText(e.order)}` : `, age ${Math.floor(PL[e.id].age)}`}</span></span><span class="sr">${say(e)}</span><span class="w-cells" aria-hidden="true">${ids.map((i) => (e.at[i] ? `<i class="${e.at[i]}">${e.at[i] === 'for' ? 'Yours' : 'Against'}</i>` : '<i></i>')).join('')}</span></button></li>`).join('')}</ul></section>`;
}
function closing() {
  const seg = (name, act, opts, cur) => `<div class="seg" role="group" aria-label="${name}">${opts.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
  return `<section class="close"><p><b>How the calls are doing.</b> You followed ${FFCC.records.followed} of ${FFCC.records.decided}, and 17 of those beat the alternative. Too few to tell skill from luck.</p>
    <div class="close-set"><div><span class="close-l">Sample moment</span>${seg('Sample moment', 'moment', [['gameday', 'Sunday 9:12'], ['scratch', '9:31, a starter is out'], ['offseason', 'Draft night']], momentKey())}</div>
    <div><span class="close-l">Look</span>${seg('Look', 'theme', [['auto', 'Like my phone'], ['light', 'Day'], ['dark', 'Night']], S.theme)}</div></div>
    <p class="note">Win chances are rounded to five and are good to about ten points either way. ${FFCC.notice} This prototype never contacts Sleeper.</p></section>`;
}
VIEW.home = {
  html: () => (S.moment === 'gameday' ? homeGameday() : homeOffseason()),
  act: { fix: () => { const a = holes(), who = [...OUT][0], line = a.map((id) => `${shortName(LG[id])}: ${tag(plan(LG[id]).legal.find((c) => c.must).start)}`).join('. '); const from = [...viewEl.querySelectorAll('.lane')].map((el) => [el.dataset.id, $('.ln.now', el).style.bottom, $('.under', el).style.top]);
    for (const id of a) S.plan[id] = true; render({ pen: false });
    if (!still()) for (const [id, bottom, top] of from) { const el = $(`.lane[data-id="${id}"]`), ln = $('.ln.now', el), un = $('.under', el), o = { duration: 700, easing: 'cubic-bezier(.22,.8,.2,1)' }; ln.animate([{ bottom }, { bottom: ln.style.bottom }], o); un.animate([{ top }, { top: un.style.top }], o); }
    toast(`${said(who)} is replaced. ${line}. Now set them in Sleeper.`); say(`${last(who)} is replaced in ${plural(a.length, 'league')}.`); } },
};
