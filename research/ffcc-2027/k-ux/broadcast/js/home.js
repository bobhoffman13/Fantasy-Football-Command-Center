/* ---------- Home: five bars on one gridiron ---------- */
const yardLines = (a, mid = 50) => a.map((v) => `<i class="${v === mid ? 'mid' : ''}" style="bottom:${v}%"></i>`).join('');
const TENS = [10, 20, 30, 40, 50, 60, 70, 80, 90];
const when = () => MOMENTS.find((m) => m[0] === momentKey())[1];
const util = () => `<div class="util"><button data-act="moment" data-k="moment" aria-label="Sample moment: ${when()}. Switch to the next one."><span>${when()}</span>${icon('skip', 17)}</button>${SAMPLE}<button data-act="theme" data-k="theme" aria-label="${isDark() ? 'Switch to the day look' : 'Switch to the night look'}">${icon(isDark() ? 'sun' : 'moon', 21)}</button></div>`;
/** Leagues whose Sleeper lineup still holds a starter who cannot play, and which are not on the list yet. They come before everything else. */
const holes = () => RUN.gameday.filter((id) => { const st = lineupState(LG[id]); return st.hole && !st.left && st.w.must.length; });
const homeW = () => (wide() ? vw() - 260 : land() ? Math.floor((vw() - IN[0] - IN[1]) * 0.4) - 24 : vw() - 2 * pad());
function homeGameday() {
  const ids = RUN.gameday, st = ids.map((id) => lineupState(LG[id])), up = st.filter((w) => win5(w.win) >= 60).length, down = st.filter((w) => win5(w.win) <= 40).length, even = ids.filter((id, i) => win5(st[i].win) > 40 && win5(st[i].win) < 60).map((id) => shortName(LG[id])), open = st.filter((w) => w.open).length;
  const hole = holes(), hurt = ids.filter((id, i) => st[i].hole), left = toSet(), n = ids.length, who = hurt.length && st[ids.indexOf(hurt[0])].w.hole[0];
  const title = who ? `${said(who)} is out` : up === n ? `Ahead in all ${words[n]}` : down === n ? `Behind in all ${words[n]}` : even.length === n ? `All ${words[n]} are close` : Cap([up && `ahead in ${words[up]}`, down && `chasing ${words[down]}`, even.length && `${words[even.length]} even`].filter(Boolean).slice(0, 2).join(', '));
  const target = (id, i) => (hole.includes(id) ? st[i].w.only.win : st[i].to);
  // The 50-yard mark stands in the lane where it touches no words; if there is none, the bright line has to do.
  const ppp = (vh() - DESK - (short() ? 300 : 370)) / 75, crowd = ids.map((id, i) => [st[i].win > 49 && st[i].win - 104 / ppp < 53 ? 3 : st[i].win <= 53 && target(id, i) >= 50 ? 1 : 0, i]).sort((a, b) => a[0] - b[0])[0], evenAt = crowd[0] < 3 ? crowd[1] : -1;  const lanes = ids.map((id, i) => {
    const l = LG[id], w = st[i], m = l.matchup, y = w.win, z = target(id, i), more = w.open || w.left > 0, was = w.hole ? chanceOf(l, w.w.base, { out: outOf(l).filter((x) => !OUT.has(x)) }).win : 0, k = w.w.legal.length, r = near(y) ? [y - GIVE, y + GIVE] : y > 90 ? [90, 100] : [0, 10];
    const job = w.left ? `${w.left} to set` : hole.includes(id) ? 'Replace him' : w.open ? plural(k, 'swap') : S.did[id] || S.set[id] ? 'Set' : 'No change';
    return `<li data-l="${col(id)}"><button class="lane ${hurt.length && !w.hole ? 'calm' : ''}" data-act="open" data-id="${id}" aria-label="${h(l.name)} against ${h(m.opponent)}. ${w.hole ? `${h(full(w.w.hole[0]))} is out. ` : ''}${Cap(odds(y))} to win${roughly(y)}. ${w.left ? `${w.left} to set in Sleeper.` : w.open ? `${Math.round(z - y)} more with ${hole.includes(id) ? 'a replacement' : plural(k, 'swap')}.` : 'Nothing to change.'} Open lineup.">
      <span class="plot">
        ${i === evenAt ? '<span class="even">50</span>' : ''}
        ${w.hole ? `<i class="ln was" style="bottom:${yp(was).toFixed(1)}%"></i>` : ''}
        ${more ? `<i class="gz" style="bottom:${yp(y).toFixed(1)}%;height:${Math.max(0, yp(z) - yp(y)).toFixed(1)}%"></i><i class="ln top" style="bottom:${yp(z).toFixed(1)}%"></i>${Math.round(z - y) ? `<b class="topn" style="bottom:${yp(z).toFixed(1)}%">${plus(z - y)}</b>` : ''}` : ''}
        <i class="reach" style="bottom:${yp(r[0]).toFixed(1)}%;height:${(yp(r[1]) - yp(r[0])).toFixed(1)}%"></i><i class="ln now" style="bottom:${yp(y).toFixed(1)}%"></i>
        <span class="under patch" style="top:${(100 - yp(y)).toFixed(1)}%">${levelHtml(y)}<span>v ${h(m.manager)}</span>${wide() ? `<span class="more">${h(m.opponent)}, ${m.record}</span>` : ''}<span class="todo">${job}</span></span>
      </span></button></li>`;
  }).join('');
  const jobs = stories('gameday').filter((s) => !isDone(s)), first = jobs.find((s) => s.kind === 'lineup'), rest = jobs.find((s) => !['lineup', 'scratch'].includes(s.kind));
  const strap = hole.length ? l3({ b: `${Cap(plural(hole.length, 'lineup'))} with a hole`, s: 'The best man on each bench is ready', cap: 'Replace him', act: 'fix' })
    : left ? setStrap(left, { cap: 'Open the list', act: 'go', d: { to: 'set' } })
    : first ? l3({ b: `${shortName(LG[first.league])} first`, s: `${Cap(plural(first.pairs.length, 'swap'))}, ${plus(first.gain)} to win`, cap: `See the ${first.pairs.length > 1 ? 'swaps' : 'swap'}`, act: 'open', d: { id: first.league } })
    : l3({ b: 'Every lineup is set', s: rest ? `Next: ${rest.short}` : 'Nothing else needs you today', cap: rest ? 'Open next' : '', act: 'go', d: { to: 'next' } });
  const time = `<b>${span(minsToLock())}</b>`, lead = hole.length ? `He starts for you in ${listOf(hole.map((id) => shortName(LG[id])))} and will score zero. ${time} to replace him.`
    : hurt.length ? `He still starts in ${listOf(hurt.map((id) => shortName(LG[id])))} until Sleeper has your moves. ${time} left.`
    : `${time} until the first lineups lock. ${left ? `${Cap(plural(left, 'move'))} still to make in Sleeper.` : `${up && down && even.length ? `${listOf(even)} ${even.length > 1 ? 'are' : 'is'} even. ` : ''}${open === 0 ? 'Nothing left to change.' : open === n ? `All ${words[n]} can be better.` : `${Cap(words[open])} can still be better.`}`}`;
  return { l3: strap, html: `<section class="wall ${st.some((w) => win5(w.win) < 35) ? 'low' : ''} ${ids.some((id, i) => target(id, i) > 82) ? 'high' : ''}" style="--n:${n}"><header class="cold"><h1 aria-label="${title}">${fitBlock(title, homeW(), { sizes: wide() ? [112, 104, 96, 88, 80, 72] : land() ? [42, 38, 34] : short() ? [52, 48, 44] : [66, 62, 58, 54, 50, 46], lines: wide() ? 1 : land() ? 3 : 2, min: 66 })}</h1><p>${lead}</p></header>${util()}
    <ol class="lanes">${lanes}</ol><div class="grid" aria-hidden="true">${yardLines([20, ...TENS.slice(2)].map(yp), yp(50))}</div><div class="turf"></div></section>${watchHtml('gameday')}${closing()}` };
}
const rankY = (r, n) => 100 * (n - r) / (n - 1);
function homeOffseason() {
  const ids = RUN.offseason, o = onClock(), nx = nextMine(pickNo() - 1), mine = isMine(), best = mine && options()[0], home = shortName(LG[D.league]);
  const title = mine ? `You are on the clock in ${home}` : o ? `${home} is drafting` : `The ${home} draft is over`;
  const lanes = ids.map((id) => {
    const l = LG[id], dyn = l.type === 'dynasty', a = rankY(l.strengthRank, l.of), b = rankY(l.valueRank, l.of), up = a >= b;
    if (!dyn) return `<li data-l="${col(id)}"><button class="lane rest" data-act="open" data-id="${id}" aria-label="${h(l.name)}. Redraft league, no roster until the August draft. Open team."><span class="plot"><span class="under" style="top:42%"><span>No roster until August</span></span></span></button></li>`;
    return `<li data-l="${col(id)}"><button class="lane" data-act="open" data-id="${id}" aria-label="${h(l.name)}. ${nth(l.strengthRank)} of ${l.of} in strength, ${nth(l.valueRank)} in roster value. Open."><span class="plot">
      <i class="ln now" style="bottom:${a}%"></i><span class="${up ? 'over' : 'under'} patch" style="${up ? `bottom:${a}%` : `top:${100 - a}%`}"><b>${nth(l.strengthRank)}</b><span>strength</span></span>
      <i class="ln val" style="bottom:${b}%"></i><span class="${up ? 'under' : 'over'} patch light" style="${up ? `top:${100 - b}%` : `bottom:${b}%`}"><b>${nth(l.valueRank)}</b><span>value</span></span>
    </span></button></li>`;
  }).join('');
  return { l3: l3({ b: mine ? `${home}, pick ${o.label}` : nx ? `You pick again at ${nx.label}` : 'Your class is in', s: mine ? `${clockFmt(DR.clock)} left. Top of your list: ${surname(best)}` : o ? 'The others are picking' : `${Cap(plural(myPicks().length, 'pick'))} made`, cap: mine ? 'See the pick' : 'Open the draft', act: 'go', d: { to: 'draft' } }),
    html: `<section class="wall off" style="--n:${ids.length}"><header class="cold"><h1 aria-label="${title}">${fitBlock(title, homeW(), { sizes: wide() ? [112, 104, 96, 88, 80, 72] : land() ? [38, 34, 30] : short() ? [46, 42, 38] : [58, 54, 50, 46, 42], lines: wide() ? 1 : land() ? 3 : 2, min: 66 })}</h1>
      <p>Solid line: how strong the roster is now. Dashed: what it is worth. First place is at the top.</p></header>${util()}
    <ol class="lanes">${lanes}</ol><div class="grid ranks" aria-hidden="true">${yardLines([0, 25, 50, 75, 100], -1)}</div><div class="turf"></div></section>${watchHtml('offseason')}${closing()}` };
}
function watchHtml(moment) {
  const ids = RUN[moment], day = moment === 'gameday';
  const rows = day ? watchList((l) => lineupState(l).line) : FFCC.exposure.map((e) => ({ id: e.id, at: Object.fromEntries(e.leagues.filter((x) => LG[x]?.type === 'dynasty').map((x) => [x, 'for'])) })).filter((e) => Object.keys(e.at).length > 1).slice(0, 6);
  const tell = (e) => { const f = ids.filter((i) => e.at[i] === 'for').map((i) => shortName(LG[i])), a = ids.filter((i) => e.at[i] === 'against').map((i) => shortName(LG[i])); return `${f.length ? `Yours in ${listOf(f)}. ` : ''}${a.length ? `Against you in ${listOf(a)}.` : ''}`; };
  return `<section class="watch" style="--n:${ids.length}" aria-labelledby="watch-h"><div class="cols" aria-hidden="true">${ids.map((id) => `<i data-l="${col(id)}"></i>`).join('')}</div>
    <div class="watch-head"><h2 id="watch-h">${day ? 'Players to watch' : 'Held in more than one league'}</h2><p>${day ? 'They matter in more than one of your games.' : 'One bad injury hits every team he is marked on.'}</p></div>
    <ul>${rows.map((e) => `<li><button class="w-row" data-act="player" data-id="${e.id}"><span class="w-name"><b>${h(full(e.id))}</b><span>${PL[e.id].pos}${day ? `, ${OUT.has(e.id) ? 'out' : kickText(e.order)}` : `, age ${Math.floor(PL[e.id].age)}`}</span></span><span class="sr">${tell(e)}</span><span class="w-cells" aria-hidden="true">${ids.map((i) => (e.at[i] ? `<i class="${e.at[i]}">${e.at[i] === 'for' ? 'Yours' : 'Against'}</i>` : '<i></i>')).join('')}</span></button></li>`).join('')}</ul></section>`;
}
function closing() {
  const seg = (name, act, opts, cur) => `<div class="seg" role="group" aria-label="${name}">${opts.map(([v, t]) => `<button data-act="${act}" data-v="${v}" aria-pressed="${v === cur}">${t}</button>`).join('')}</div>`;
  return `<section class="close"><p><b>How the calls are doing.</b> ${FFCC.records.note}</p>
    <div class="close-set"><div><span class="close-l">Sample moment</span>${seg('Sample moment', 'moment', [['gameday', clock(minutes(FFCC.now.gameday))], ['scratch', `${clock(minutes(HIT.at), false)}, a starter is out`], ['offseason', 'Draft night']], momentKey())}</div>
    <div><span class="close-l">Look</span>${seg('Look', 'theme', [['auto', 'Like my phone'], ['light', 'Day'], ['dark', 'Night']], S.theme)}</div></div>
    <p class="note">Win chances are rounded to five and can easily be ${GIVE} off either way. Every player, team and number is invented. This prototype never contacts Sleeper. Your list and your choices stay in this browser; ${clock(minutes(FFCC.now.gameday))} starts the sample again.</p></section>`;
}
VIEW.home = {
  html: () => (S.moment === 'gameday' ? homeGameday() : homeOffseason()),
  act: { fix: () => { const a = holes(), who = said(week(LG[a[0]]).hole[0]); for (const id of a) { const w = week(LG[id]); plan(LG[id], w.only.line, w.must, true); } go('set'); say(`${who} is replaced on your list. ${toSet()} to set in Sleeper.`); } },
};
