/* ---------- Lineup: the bar opened into a full field ----------
   The answer first, then the field that shows what it is worth, then the moves. Nothing lies on top of anything. */
const swapNote = (l, c) => { const a = B.man(l, c.start), b = c.sit && B.man(l, c.sit); if (a.status === 'Questionable') return tagNote(a); return b?.status === 'Questionable' && !c.must ? `${h(said(c.sit))} plays ${Math.round(100 * b.plays)}% of the time, and the news at ${newsText(b.order)} is too late to replace him.` : ''; };
/** One swap: what it is worth, who goes in for whom, and the injury news in the same row. */
const swapRow = (l, c, yes, end) => { const a = B.man(l, c.start), b = c.sit && B.man(l, c.sit), note = swapNote(l, c), pts = (p, out) => (out ? 'out' : gap(p) ? '' : Math.round(p.proj));
  return `<li class="swap ${yes ? '' : 'off'} ${c.same ? 'same' : ''}"><span class="sw-pts">${c.must ? '<b>Must</b><span>change</span>' : c.same ? '<span>About<br>the same</span>' : `<b>${plus(c.points)}</b><span>points</span>`}</span><span class="sw-who"><span class="in"><span>${h(tag(c.start))}</span><i>${pts(a)}</i></span><span class="out"><span>${c.sit ? `for ${h(tag(c.sit))}` : 'into the empty slot'}</span><i>${c.sit ? pts(b, c.must) : ''}</i></span></span>${end}${note ? `<span class="sw-q">${note}</span>` : ''}</li>`; };
const swapRows = (l, w, tap) => w.all.map((c) => { const yes = !w.off.includes(c); return swapRow(l, c, yes, !tap || c.must ? '<span class="sw-tog none"></span>' : `<button class="sw-tog" data-act="swap" data-id="${c.start}" data-k="sw-${c.start}" aria-pressed="${yes}" aria-label="Include ${h(full(c.start))} for ${h(full(c.sit))}, ${c.same ? 'about the same' : `${Math.round(c.points)} points more`}">${yes ? icon('check', 20) : ''}</button>`); }).join('');
const gainPoints = (w) => Math.round(w.top.expected - w.now.expected);
function lineupTitle(l, st) {
  const w = st.w, k = w.legal.length;
  if (st.left) return 'Now make it so in Sleeper'; if (st.hole) return w.must.length ? `Replace ${full(w.must[0].sit || '')}`.replace('Empty slot', 'the empty slot') : `No cover for ${said(w.bare[0])}`;
  return k ? `${Cap(plural(k, 'swap'))}, ${w.legal.every((c) => c.same) ? 'about the same' : `${plus(gainPoints(w))} points`}` : S.did[l.id] || S.set[l.id] || S.plan[l.id] ? 'Sleeper has it' : 'Nothing to change';
}
/** Room for the labels: the number under the white line and the gain over the yellow one stay inside the field, whatever the chance. */
function room(H, now, top, a, b) { let lo = 10, hi = 10; for (let k = 0; k < 14; k++) { const I = H - lo - hi; lo = Math.max(10, a - (now / 100) * I); hi = Math.max(10, b - ((100 - top) / 100) * I); } return [lo, hi]; }
function fieldHtml5(st, H) {
  const now = yp(st.win), top = yp(st.to), up = st.open || st.left > 0, fn = wide() ? 116 : short() ? 74 : 96, ft = wide() ? 62 : short() ? 44 : 58, [lo, hi] = room(H, now, up ? top : now, fn * 0.84 + 42, up ? ft * 0.84 + 32 : 12);
  const at = [now, ...(up ? [top] : [])], mid = yp(50), free = (a, b) => !at.some((v) => v > mid + a && v < mid + b), even = free(-1, 11) ? 'over' : free(-11, 1) ? 'below' : '', k = st.w.legal.length;
  return `<div class="field" style="height:${Math.round(H)}px;--lo:${lo.toFixed(0)}px;--hi:${hi.toFixed(0)}px;--now:${now.toFixed(1)};--top:${top.toFixed(1)};--fn:${fn}px;--ft:${ft}px"><div class="fp">
      <div class="yards" aria-hidden="true">${[20, ...TENS.slice(2)].map((v) => `<i class="${v === 50 ? 'mid' : ''}" style="bottom:${yp(v).toFixed(1)}%"></i>`).join('')}</div>${even ? `<span class="even ${even} ${st.win < 50 ? 'lt' : ''}" style="bottom:${mid.toFixed(1)}%" aria-hidden="true">Even game</span>` : ''}
      ${up ? '<i class="gz"></i><i class="ln top" id="ln-top"></i>' : ''}<i class="ln now"></i>
      ${up ? `<p class="big top patch"><b>${plus(st.gain)}</b><span>${st.left ? 'once Sleeper has it' : k === 1 ? 'with the swap' : k === 2 ? 'with both swaps' : `with ${words[k]} swaps`}</span></p>` : ''}
      <p class="big now patch"><b>${win5(st.win)}<small>%</small></b><span>${near(st.win) ? `to win, give or take ${GIVE}` : `or ${st.win > 90 ? 'more' : 'less'} to win`}</span></p></div></div>`;
}
function viewLineup(strapOnly) {
  const l = LG[S.league], m = l.matchup, st = lineupState(l), w = st.w; if (strapOnly) return { l3: lineupStrap(l, st) };
  const W = stageW(), title = lineupTitle(l, st), head = fitBlock(title, W, { sizes: wide() ? [84, 76, 68] : short() ? [44, 40, 36, 32] : [58, 54, 50, 46, 42], lines: short() ? 1 : 2, min: 64, max: 132 }), n = st.left ? S.plan[l.id].moves.length : w.all.length;
  const side = land(), rowsH = side ? 0 : st.left ? n * 60 : sum(w.all, (c) => (swapNote(l, c) ? 96 : 60)), H = Math.min(wide() ? 460 : 400, Math.max(side ? 190 : 216, vh() - DESK - (side ? 0 : wide() ? 120 : 92) - 82 - blockH(head) - rowsH - (n && !side ? 18 : 6)));
  const list = n ? `<ul class="${st.left ? 'todo-l' : 'swaps'}" aria-label="${st.left ? 'Moves to make in Sleeper' : 'Suggested swaps'}" ${st.open && !side ? 'data-pen="arrow" data-pen-to="#ln-top" data-pen-at="0.6" data-pen-from="top"' : ''}>${st.left ? moveRows(l.id) : swapRows(l, w, true)}</ul>` : ''; // on its side the phone shows the field left and the moves right
  const stage = `<section class="stage lu" data-l="${col(l.id)}" data-pen-host><div class="turf"></div>${strip(l.id)}<h1 aria-label="${h(title)}">${head}</h1>
    <p class="score"><span><b>${w.now.total.toFixed(0)}</b> you</span><span>${h(m.manager)}, ${m.record} <b>${m.oppProj.toFixed(0)}</b></span></p>${fieldHtml5(st, H)}
    ${side ? '' : list}</section>`;
  return { league: l.id, l3: lineupStrap(l, st), html: split('lineup', stage, `${side && list ? `<div class="lu-side" data-l="${col(l.id)}">${list}</div>` : ''}${lineupDetail(l, st)}`) };
}
function lineupStrap(l, st) {
  const w = st.w, n = w.moves.length;
  if (st.left) return setStrap(toSet(), { quiet: 'Undo', qact: 'undo', cap: 'Copy the list', act: 'copy-list' });
  if (st.open) return l3({ b: st.hole ? `${said(w.hole[0])} is out` : st.gain < 1 ? 'About the same' : `${plus(st.gain)} in your chance to win`, s: `${Cap(plural(n, 'move'))} in Sleeper`, cap: 'Use this lineup', act: 'apply' });
  const next = stories('gameday').find((s) => !isDone(s));
  return l3({ b: S.did[l.id] || S.set[l.id] || S.plan[l.id] ? 'Set in Sleeper' : 'Your lineup stands', s: `${Cap(odds(st.win))} to win`, cap: next ? 'Next league' : '', act: 'next-league' });
}
function lineupDetail(l, st) {
  const m = l.matchup, w = st.w, base = w.base, seats = m.current.starters.map((s, i) => ({ slot: s.slot, id: st.line[i], p: st.line[i] && B.man(l, st.line[i]) })), change = st.left || st.open;
  const sub = (p) => (gap(p) ? `<em>No projection.</em> Counted at his average, ${Math.round(usual(p.id))}` : OUT.has(p.id) ? '<em>Ruled out</em>' : p.status ? `<em>${p.status}</em>${p.status === 'Questionable' ? `, ${Math.round(100 * p.plays)}% play, news ${newsText(p.order)}` : ''}` : `${PL[p.id].pos}, ${PL[p.id].team}${p.opp ? ` v ${p.opp}` : ''}`);
  const row = (s) => (s.p ? `<li class="${base.includes(s.id) ? '' : 'new'}"><button class="row" data-act="player" data-id="${s.id}"><span class="r-slot">${SLOT[s.slot]}</span><span class="r-name"><b>${h(full(s.id))}</b><span>${sub(s.p)}</span></span>${rangeBar(s.p)}<b class="num">${gap(s.p) ? '<span class="sr">no projection</span>?' : cannot(l, s.id) ? 0 : Math.round(s.p.proj)}</b></button></li>` : `<li><p class="row"><span class="r-slot">${SLOT[s.slot]}</span><span class="r-name"><b>Empty slot</b></span></p></li>`);
  const groups = [...WINDOWS.map((k) => [k, seats.filter((s) => s.p && s.p.order === k.order)]), [null, seats.filter((s) => !s.p)]].filter(([, a]) => a.length);
  const kick = groups.map(([k, a]) => `<section class="kw"><h3><span>${k ? `${k.name}${k.locked ? '' : ` ${clock(k.at)}`}` : 'Empty'}</span><span>${!k ? '' : k.locked ? 'played, locked' : k.at < 1440 ? `locks in ${span(k.at - NOW)}` : 'locks tomorrow'}</span></h3><ul>${a.map(row).join('')}</ul></section>`).join('');
  const sat = base.filter((id) => id && !st.line.includes(id)).map(tag), doubts = doubtsOf(l, st.line), lead = Math.round(w.now.expected - m.oppExpected), r = m.risk, small = w.off.filter((c) => c.same);
  return `<div class="band" data-l="${col(l.id)}"><h2>${change ? 'The lineup we suggest' : 'Your lineup'}, by kickoff</h2><p class="lead">The bar runs from a poor week to a great one, the notch is the projection.${sat.length ? ` ${listOf(sat)} ${sat.length > 1 ? 'sit' : 'sits'}.` : ''}</p>${kick}</div>
    <div class="band alt" data-l="${col(l.id)}"><h2>If someone sits</h2>${doubts.map(doubtHtml).join('') || '<p class="lead">Nobody in this lineup carries an injury tag. Nothing to plan for.</p>'}</div>
    <div class="band" data-l="${col(l.id)}"><h2>How sure is this?</h2><p class="lead">${Math.abs(lead) < SMALL ? 'You two are about level' : `You are about ${Math.abs(lead)} points ${lead > 0 ? 'ahead' : 'behind'}`} once men who may not play are counted at the rate such men play. One starter misses his projection by about ${typicalMiss} points in a normal week, so either of you can win.</p>
      ${small.length ? `<p class="lead"><b>${listOf(small.map((c) => `${h(tag(c.start))} or ${h(tag(c.sit))}`))}: about the same.</b> Under ${SMALL} points a week we do not call one better, so your choice stays.</p>` : ''}${r && r.win <= 0 ? `<p class="lead">A bolder lineup does not help here. The best one (${h(tag(r.start))} for ${h(tag(r.sit))}) would lower your chance.</p>` : ''}
      <p class="note">What a swap adds is surer than the level, because the opponent stays the same. Nothing here knows about weather.</p></div>`;
}
function doubtHtml(d) {
  const at = newsText(d.order), kick = kickText(d.order), pts = (p) => Math.round(p.proj);
  const steps = [...(d.early && d.order > 1 && (!d.cover || d.early.proj > d.cover.proj) ? [[clock(600), `Last chance to start ${h(tag(d.early.id))} instead, ${pts(d.early)} points.`]] : []), [at, d.newsOut ? 'The inactive list is out. This sample only knows who is named on Home, so check his name.' : 'The inactive list is out. Look for his name.', true], [kick, d.cover ? `Out? Start ${h(tag(d.cover.id))}, ${pts(d.cover)} points.` : 'Out? Nobody on your bench can still go in.']];
  return `<article class="doubt"><h3>${h(full(d.id))}, Questionable</h3><p class="lead">Such men play ${Math.round(100 * d.plays)}% of the time. He is counted that way.</p><ol class="steps">${steps.map(([t, x, k]) => `<li class="${k ? 'key' : ''}"><b>${t}</b><span>${x}</span></li>`).join('')}</ol></article>`;
}
VIEW.lineup = {
  html: viewLineup,
  act: {
    swap: (el) => { const id = el.dataset.id, a = S.flip[S.league] || []; S.flip[S.league] = a.includes(id) ? a.filter((x) => x !== id) : [...a, id]; render({ pen: false }); },
    apply: () => { const l = LG[S.league], w = week(l); plan(l, w.line, w.legal); render({ pen: false, top: true }); say(`${leftIn(l.id)} to set in Sleeper.`); },
    undo: () => { drop(S.league); render({ pen: false }); },
    'next-league': () => { const a = RUN.gameday, k = a.indexOf(S.league), on = (x) => { const st = lineupState(LG[x]); return st.open || st.left; }, n = [...a.slice(k + 1), ...a.slice(0, k)].find(on); if (n) go('lineup', { league: n, from: $(`#desk [data-id="${n}"]`) }); else go('next'); },
  },
};
