/* The lineup as the owner has planned it: applied or not, and which swaps he switched. Coin flips start switched off. */
function lineupState(l) {
  const sw = S.on[l.id] || [], off = [...new Set([...flipsOf(l), ...sw])].filter((x) => !(flipsOf(l).includes(x) && sw.includes(x))), w = week(l, off.join()), applied = !!S.plan[l.id];
  return { w, off, applied, open: !applied && w.legal.length > 0, win: applied ? w.top.win : w.now.win, total: applied ? w.top.total : w.now.total, target: w.top.win, starters: applied ? w.best : w.cur };
}
/* ---------- Lineup: the bar opened into a full field ---------- */
const rowName = (s, extra = '') => `<span class="r-name"><b>${h(tag(s.id))}</b><span>${PL[s.id].pos}, ${PL[s.id].team}${s.opp ? ` v ${s.opp}` : ''}${extra}</span></span>`;
const swapRow = (c, base, yes, end) => { const a = base.R[c.start], b = base.R[c.sit]; return `<li class="swap ${yes ? '' : 'off'}"><span class="sw-pts"><b>${c.must ? 'Must' : signed(c.points, 0)}</b><span>${c.must ? 'He is out' : lean(c.p)}</span></span><span class="sw-who"><span class="in">${h(tag(c.start))}<i>${a.proj.toFixed(0)}</i></span><span class="out"><span>for ${h(tag(c.sit))}</span><i>${b.proj.toFixed(0)}</i></span></span>${end}</li>`; };
function viewLineup(strapOnly) {
  const l = LG[S.league], m = l.matchup, w = lineupState(l), base = w.w, W = stageW(), y = w.win, z = w.target, low = y < 45, n = base.all.length, on = base.legal.length; if (strapOnly) return { l3: lineupStrap(l, w) };
  const swaps = base.all.map((c) => { const yes = c.must || !w.off.includes(c.start); return swapRow(c, base, yes, w.applied || c.must ? `<span class="sw-tog set">${yes ? icon('check', 20) : ''}</span>` : `<button class="sw-tog" data-act="swap" data-id="${c.start}" data-k="sw-${c.start}" aria-pressed="${yes}" aria-label="Include ${h(full(c.start))} for ${h(full(c.sit))}, ${lean(c.p).toLowerCase()}">${yes ? icon('check', 20) : ''}</button>`); }).join('');
  const stage = `<section class="stage field-stage" data-l="${col(l.id)}" data-pen-host><div class="turf"></div>
    <header class="ez"><h1 class="sr">${l.name} against ${m.opponent}</h1><div aria-hidden="true">${fitLine(m.opponent, W, wide() ? 60 : 46, { max: 150 })}</div><p class="ez-row"><span>${m.manager}, ${m.record}</span><span><b>${m.oppProj.toFixed(0)}</b> projected</span></p></header>
    <div class="field ${low ? 'low' : ''}" style="--now:${y.toFixed(1)};--top:${z.toFixed(1)}">
      <div class="yards" aria-hidden="true">${[0, ...TENS, 100].map((v) => `<i class="${v === 50 ? 'mid' : v % 100 ? '' : 'goal'}" style="bottom:${v}%"></i>`).join('')}<u></u><u></u></div><span class="even ${w.win >= 50 && w.win < 58 ? 'under' : ''}" aria-hidden="true">Even game</span>
      ${w.open ? '<i class="gz"></i><i class="ln top" id="ln-top"></i>' : ''}<i class="ln now"></i>
      ${w.open ? `<p class="big top patch"><b>${win5(z)}<small>%</small></b><span>with ${on === n ? (n === 1 ? 'the swap' : n === 2 ? 'both swaps' : 'all swaps') : plural(on, 'swap')}</span></p>` : ''}
      <p class="big now patch"><b><span id="win-n">${win5(y)}</span><small>%</small></b><span>to win${w.applied ? ' as planned' : ' as set'}, give or take ${GIVE}</span></p>
      ${n ? `<ul class="swaps" aria-label="Suggested swaps" ${w.open ? `data-pen="arrow" data-pen-to="#ln-top" data-pen-at="0.6" data-pen-from="${low ? 'bottom' : 'top'}"` : ''}>${swaps}</ul>` : ''}
    </div>
    <footer class="ez me"><div aria-hidden="true">${fitLine(ME, W, wide() ? 60 : 46, { max: 150 })}</div><p class="ez-row"><span>You, ${l.record}, ${nth(l.place)} of ${l.of}</span><span><b>${w.total.toFixed(0)}</b> projected</span></p></footer></section>`;
  return { league: l.id, l3: lineupStrap(l, w), html: split('lineup', stage, lineupDetail(l, w)) };
}
function lineupStrap(l, w) {
  const k = w.w.legal.length, flips = w.w.all.length - k;
  if (w.applied) return l3({ b: `Planned at about ${win5(w.win)}%`, s: 'Now set it in Sleeper', quiet: 'Undo', qact: 'undo', cap: 'Copy it', act: 'copy-lineup' });
  if (!k) return l3({ b: 'Your lineup stands', s: flips ? `${Cap(plural(flips, 'swap'))} left, and it is a coin flip` : `About ${win5(w.win)}% to win`, cap: 'Next league', act: 'next-league' });
  return l3({ b: `${Cap(plural(k, 'swap'))}, ${signed(w.w.top.total - w.w.now.total, 0)} points`, s: `About ${win5(w.win)}% to ${win5(w.target)}%`, cap: 'Use this lineup', act: 'apply' });
}
function lineupDetail(l, w) {
  const m = l.matchup, S0 = w.applied || w.w.legal.length ? w.w.best : w.w.cur, inn = new Set(w.w.legal.map((c) => c.start));
  const groups = WINDOWS.map((k) => [k, S0.filter((s) => s.id && s.order === k.order)]).filter(([, a]) => a.length);
  const flexers = S0.filter((s) => /FLEX/.test(s.slot) && s.order > 1);
  const kick = groups.map(([k, a]) => `<section class="kw"><h3><span>${k.name} ${k.time}</span><span>${k.locked ? 'locked' : k.order === 1 ? `locks in ${k.at - NOW} min` : k.order < 4 ? `locks ${Math.floor((k.at - NOW) / 60)} h ${(k.at - NOW) % 60} min from now` : 'locks tomorrow'}</span></h3><ul>${a.map((s) => `<li class="${inn.has(s.id) ? 'new' : ''}"><button class="row" data-act="player" data-id="${s.id}"><span class="r-slot">${SLOT[s.slot]}</span>${rowName(s, s.status ? `, <em>${s.status}</em>` : '')}${rangeBar(s)}<b class="num">${s.proj.toFixed(0)}</b></button></li>`).join('')}</ul></section>`).join('');
  const doubts = w.w.doubts.map((d) => doubtHtml(d)).join('');
  const sat = w.w.legal.map((c) => tag(c.sit)), r = m.risk;
  const m2 = w.w.all.filter((c) => !c.must && w.off.includes(c.start)); return `<div class="band" data-l="${col(l.id)}"><h2>${w.applied || w.w.legal.length ? 'The lineup, by kickoff' : 'Your lineup, by kickoff'}</h2><p class="lead">The bar runs from a poor week to a great one, the notch is the projection.${sat.length ? ` ${listOf(sat)} ${sat.length > 1 ? 'sit' : 'sits'}.` : ''}</p>${kick}
      ${flexers.length ? `<p class="note"><b>Latest games are in the flex spots:</b> ${listOf(flexers.map((s) => `${tag(s.id)} (${kickText(s.order)})`))}. Same points, and a late scratch still leaves you a slot most positions can fill.</p>` : ''}
      ${w.w.gone.map((c) => `<p class="note"><b>${full(c.start)} (${w.w.R[c.start].proj.toFixed(0)}) is off the table.</b> His game was Thursday, so his spot is locked. It would have helped a little.</p>`).join('')}</div>
    <div class="band alt" data-l="${col(l.id)}"><h2>If someone sits</h2>${doubts || '<p class="lead">Nobody in this lineup carries an injury tag. Nothing to plan for.</p>'}</div>
    <div class="band" data-l="${col(l.id)}"><h2>How sure is this?</h2>${m2.length ? `<p class="lead"><b>${listOf(m2.map((c) => `${tag(c.start)} or ${tag(c.sit)}`))} is a coin flip.</b> The projection gap is smaller than a normal week's noise, so we leave your choice alone. Tick it if you like it.</p>` : ''}<p class="lead">You are projected ${Math.abs(w.total - m.oppProj).toFixed(0)} points ${w.total > m.oppProj ? 'ahead' : 'behind'}, and a normal week moves that margin by about ${Math.round(w.w.swing)} either way.${r ? ` Playing for upside does not help here: the best bolder swap (${tag(r.start)} for ${tag(r.sit)}) would lower your chance.` : ''}</p>
      <p class="note">A win chance here is good to about ten points either way. What a swap adds is surer than the level, because the opponent stays the same. Thursday scores are not in this sample, and nothing here knows about weather.</p></div>`;
}
function doubtHtml(d) {
  const who = full(d.id), cover = d.cover, safe = d.safe;
  const early = d.tooEarly[0];
  const steps = d.order === 1 ? [[d.news, d.newsOut ? 'Inactive list is out. Check his name.' : 'His status is public.', true], ['10:00 AM', cover ? `Out? Start ${tag(cover.id)}, ${cover.proj.toFixed(0)}.` : 'Kickoff. No cover on your bench.', false]]
    : [['10:00 AM', early ? `Last chance to play it safe with ${tag(early.id)}, ${early.proj.toFixed(0)}.` : 'Early games lock.', false], [d.news, 'His status is public.', true], [WINDOWS[d.order].time, cover ? `Out? ${tag(cover.id)}, ${cover.proj.toFixed(0)}, can still go in.` : 'Out? Nobody on your bench plays this late.', false]];
  const verdictText = d.breakEven > 0.95 ? `No risk in waiting: you will know before his game locks.` : cover ? `Wait for him, unless you think he is more likely than ${oddsWords(d.breakEven)} to sit.` : `Only start him if you are better than ${oddsWords(1 - d.breakEven)} sure he plays. ${safe ? `Otherwise keep ${tag(safe.id)}.` : ''}`;
  return `<article class="doubt"><h3>${h(who)}, Questionable</h3><ol class="steps">${steps.map(([t, x, k]) => `<li class="${k ? 'key' : ''}"><b>${t}</b><span>${x}</span></li>`).join('')}</ol><p class="doubt-v">${verdictText}</p></article>`;
}
VIEW.lineup = {
  html: viewLineup,
  act: {
    swap: (el) => { const id = el.dataset.id, a = (S.on[S.league] ||= []); S.on[S.league] = a.includes(id) ? a.filter((x) => x !== id) : [...a, id]; render({ pen: false }); },
    apply: () => { const w = lineupState(LG[S.league]), line = $('.field .ln.now'), big = $('.big.now'); S.plan[S.league] = true; say(`Lineup planned. About ${win5(w.target)} percent to win.`); if (still() || !line) return render({ pen: false }); line.closest('.field').style.setProperty('--now', w.target.toFixed(1)); big.classList.add('go'); $('#win-n').textContent = win5(w.target); viewEl.querySelectorAll('.big.top, .field .gz, .field .ln.top, .pen').forEach((n) => n.remove()); renderStrap(); renderDesk(); setTimeout(() => S.view === 'lineup' && render({ pen: false }), 760); },
    undo: () => { delete S.plan[S.league]; render({ pen: false }); },
    'copy-lineup': () => { const w = lineupState(LG[S.league]); copy(w.starters.map((s) => `${SLOT[s.slot]}: ${full(s.id)}`).join('\n')); toast('Lineup copied, by slot. Paste it next to Sleeper and set it there.'); },
    'next-league': () => { const a = RUN.gameday, k = a.indexOf(S.league), n = [...a.slice(k + 1), ...a.slice(0, k)].find((x) => lineupState(LG[x]).open) || a[(k + 1) % a.length]; go('lineup', { league: n, from: $(`#desk [data-id="${n}"]`) }); },
  },
};
