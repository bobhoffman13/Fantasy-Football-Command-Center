/* ---------- Player: one name across the colours of every team that owns him ---------- */
function touches(id) {
  return RUN.gameday.map((x) => { const l = LG[x], mine = l.roster.some((r) => r.id === id), st = lineupState(l).line.includes(id), opp = l.matchup.oppStarters.some((r) => r.id === id); return { l, mine, st, opp, say: mine ? (OUT.has(id) ? 'Yours, ruled out' : st ? 'Yours, starting' : 'Yours, on the bench') : opp ? `Against you: ${l.matchup.manager} has him` : 'Not in your game' }; });
}
function usageRead(i) { const avg = (k) => sum(i.games, (g) => g[k]) / i.games.length; return { points: avg('points'), expected: avg('expected'), inside: i.games.filter((g) => g.points >= i.range.floor && g.points <= i.range.ceil).length }; }
/** What we would do with him, in two words, and why. */
function callOn(id) {
  const p = PL[id], i = INTEL[id], own = ownedIn(id).length;
  if (id === getP) return ['We want him', `He is the receiver in the offer to ${they}: ${Math.round(p.ppg)} points a game, and he is ${Math.floor(p.age)}.`];
  if (!i) return own ? [`Yours in ${words[own]}`, `${Cap(POS_WORD[p.pos])} ${p.posRank} of the season so far, at ${Math.round(p.ppg)} points a game.`] : ['Not on your teams', num(p.ppg) ? `${Math.round(p.ppg)} points a game this season.` : 'No games this season.'];
  const apart = i.yours - i.market;
  if (apart <= -5) return ['Hold him', `You rank him ${nth(i.yours)}, the market ${nth(i.market)}. Selling now means selling below your own price.`];
  if (apart >= 5) return ['Listen to offers', `The market ranks him ${nth(i.market)}, you ${nth(i.yours)}.`];
  return ['Hold him', `You rank him ${nth(i.yours)}, the market ${nth(i.market)}. That is no difference to act on.`];
}
function fieldOf(id, R, i) {
  if (!R || !(R.proj > 0) || !num(R.floor)) return `<p class="p-off">${R?.status === 'Bye' ? 'On a bye this week.' : R?.status === 'Out' ? 'Ruled out this week.' : R ? `No projection for him this week. Counted at his average, ${Math.round(usual(id))}.` : 'No projection for players outside your games.'}</p>`;
  const max = 40, x = (v) => `${(100 * Math.min(max, v) / max).toFixed(1)}%`, u = i && usageRead(i);
  return `<figure class="pf" role="img" aria-label="This week: ${Math.round(R.floor)} to ${Math.round(R.ceil)} points, most likely around ${Math.round(R.proj)}.${i ? ` ${words[u.inside]} of his last ten games landed inside that range.` : ''}">
    <div class="pf-f"><i class="yd"></i><i class="bd" style="left:${x(R.floor)};right:calc(100% - ${x(R.ceil)})"></i><i class="pj" style="left:${x(R.proj)}"></i>${i ? i.games.map((g, k) => `<i class="dt" style="left:${x(g.points)};top:${(14 + 72 * k / 9).toFixed(0)}%"></i>`).join('') : ''}</div>
    <div class="pf-n"><b style="left:${x(R.floor)}">${Math.round(R.floor)}</b><b class="mid" style="left:${x(R.proj)}">${Math.round(R.proj)}</b><b style="left:${x(R.ceil)}">${Math.round(R.ceil)}</b></div>
    <figcaption>Points this week, from a poor game to a great one.${i ? ` Dots are his last ten games, newest at the bottom: ${words[u.inside]} landed inside.` : ''}</figcaption></figure>`;
}
function viewPlayer(strapOnly) {
  const id = S.player, p = PL[id], own = ownedIn(id), i = INTEL[id], order = RUN[S.moment].filter((x) => own.includes(x)), bars = order.length ? order : [id === getP ? T.league : S.league], W = stageW(), day = S.moment === 'gameday', deep = FFCC.intel.map((q) => q.id), call = callOn(id), on = S.done[`watch-${id}`];
  const strap = id === getP ? l3({ b: 'One offer could bring him in', s: `Your ${POS_PLURAL[T.rank.pos].toLowerCase()} rank ${nth(T.rank.before)}`, cap: 'See the trade', act: 'go', d: { to: 'trade' } }) : !i ? l3({ b: own.length ? 'No deep profile in this sample' : 'You do not own him', s: `${last(deep[0])} has one`, cap: `Open ${last(deep[0])}`, act: 'player', d: { id: deep[0] } })
    : on ? l3({ b: 'Both signs are marked', s: 'This sample cannot alert you', quiet: 'Unmark', qact: 'watch' }) : l3({ b: call[0], s: 'Two signs would change our mind', cap: 'Mark both signs', act: 'watch' });
  if (strapOnly) return { l3: strap };
  const r0 = LG[bars[0]].roster.find((r) => r.id === id) || FFCC.leagues.flatMap((l) => l.matchup.oppStarters).find((r) => r.id === id), R = OUT.has(id) ? { proj: 0, status: 'Out' } : i ? { ...r0, floor: i.range.floor, ceil: i.range.ceil, proj: i.range.mid } : r0;
  const stage = `<section class="stage playr ${i || (R && R.proj) ? '' : 'bare'}" data-l="${col(bars[0])}"><div class="p-bars" aria-hidden="true">${bars.map((b) => `<i data-l="${col(b)}">${mark(col(b), 'mk-l')}<span>${shortName(LG[b])}</span></i>`).join('')}</div><div class="turf"></div>
    <div class="p-body"><p class="p-first"><span>${p.pos === 'DEF' ? 'Defense' : names(p.name)[0]}</span>${SAMPLE}</p><h1 aria-label="${h(p.name)}">${fitLine(last(id), W, wide() ? 132 : short() ? 74 : 98)}</h1>
    <p class="p-line"><b>${Cap(POS_WORD[p.pos])}</b>, ${p.team}${p.age ? `, age ${Math.floor(p.age)}` : ''}${day && R?.opp ? `. ${kickText(R.order)} v ${R.opp}` : ''}</p>${R?.status === 'Questionable' && !OUT.has(id) ? `<p class="p-line">${tagNote(R)}</p>` : ''}
    <div class="p-call"><h2>${call[0]}</h2><p>${call[1]}</p></div>${fieldOf(id, R, i)}</div></section>`;
  const t = touches(id), where = `<section class="band alt" data-l="${col(bars[0])}"><h2>${own.length > 1 ? `One injury hits ${words[own.length]} of your teams` : own.length ? 'He is on one of your teams' : 'You do not own him'}</h2><ul class="touch">${t.map((q) => `<li data-l="${col(q.l.id)}" class="${q.mine ? 'own' : q.opp ? 'opp' : ''}">${mark(col(q.l.id), 'mk-l')}<b>${shortName(q.l)}</b><span>${q.say}</span></li>`).join('')}</ul></section>`;
  const pickP = `<div class="band pickp" data-l="${col(bars[0])}"><div class="seg" role="group" aria-label="Players with a full profile in this sample">${deep.map((q) => `<button data-act="player" data-id="${q}" data-k="dp-${q}" aria-pressed="${q === id}">${tag(q)}</button>`).join('')}</div></div>`;
  if (!i) return { league: bars[0], l3: strap, html: split('playerv', stage, `${where}${pickP}`) };
  const u = usageRead(i), v = i.valueHistory, ch = v[v.length - 1] / v[0] - 1;
  const usage = `<section class="band" data-l="${col(bars[0])}"><h2>What he scored, and what his usage was worth</h2><p class="lead">Ten games: ${Math.round(u.points)} points a week scored, ${Math.round(u.expected)} expected from his usage. ${h(i.form.replace(/^-/, '\u2212'))}</p>
    <p class="key"><span><i class="k-dot"></i>Scored</span><span><i class="k-exp"></i>What the usage was worth</span></p>${usageChart(i, wide() ? 420 : 362, 176)}<p class="tip" id="tip" role="status">Tap a week for its numbers.</p>
    <details><summary>All ten games as a table</summary><table class="stand"><thead><tr><th scope="col">Week</th><th scope="col">Scored</th><th scope="col">Usage worth</th><th scope="col">Snaps</th></tr></thead><tbody>${i.games.map((g) => `<tr><th scope="row">${g.week}</th><td>${g.points.toFixed(1)}</td><td>${g.expected.toFixed(1)}</td><td>${g.snaps}%</td></tr>`).join('')}</tbody></table></details></section>`;
  const value = `<section class="band alt" data-l="${col(bars[0])}"><h2>His price is ${ch > 0 ? 'up' : 'down'} ${Math.round(Math.abs(ch) * 10) * 10}% in two years</h2><div class="ranks"><p><b>${nth(i.yours)}</b><span>on your list</span></p><p><b>${nth(i.market)}</b><span>on the market</span></p></div>${valueChart(i, wide() ? 420 : 362, 158)}<p class="note">${h(i.ageCurve)} He is ${Math.floor(p.age)}.</p></section>`;
  const mind = `<section class="band" id="signs" data-l="${col(bars[0])}"><h2>What would change our mind</h2><ul class="mind">${i.changeMind.map((c) => `<li><b>${c}</b><span>${/experts|market/i.test(c) ? `Now ${nth(i.market)} there and ${nth(i.yours)} on your list.` : 'This sample does not follow it.'}</span></li>`).join('')}</ul><p class="note"><b>What we cannot see.</b> ${h(i.unknown)}</p></section>`;
  return { league: bars[0], l3: strap, html: split('playerv', stage, `${mind}${usage}${value}${where}${pickP}`) };
}
const tipOn = (el) => { const g = el.closest?.('.wk'); if (!g) return; viewEl.querySelectorAll('.wk.on').forEach((x) => x.classList.remove('on')); g.classList.add('on'); $('#tip').textContent = g.dataset.tip; };
VIEW.player = {
  html: viewPlayer,
  listen() {
    for (const e of ['pointerdown', 'pointermove']) viewEl.addEventListener(e, (ev) => { if (S.view === 'player') slide(ev); });
    for (const e of ['click', 'focusin', 'pointerover']) viewEl.addEventListener(e, (ev) => { if (S.view === 'player') tipOn(ev.target); });
  },
  act: { watch: () => { const k = `watch-${S.player}`; S.done[k] = !S.done[k]; renderStrap(); } },
};
const slide = (ev) => { const c = ev.target.closest?.('svg.value'); if (!c) return; const b = c.getBoundingClientRect(), xs = c.dataset.xs.split(','), px = (ev.clientX - b.left) * c.dataset.w / b.width; let k = 0; xs.forEach((q, j) => { if (Math.abs(q - px) < Math.abs(xs[k] - px)) k = j; });
  const g = $('.cross', c), n = xs.length - 1 - k; g.classList.add('on'); $('line', g).setAttribute('x1', xs[k]); $('line', g).setAttribute('x2', xs[k]); $('circle', g).setAttribute('cx', xs[k]); $('circle', g).setAttribute('cy', c.dataset.ys.split(',')[k]); $('#tip-v').textContent = `${n ? `${n} ${n === 1 ? 'month' : 'months'} ago` : 'Now'}: worth about ${(Math.round(c.dataset.v.split(',')[k] / 100) * 100).toLocaleString('en-US')}.`; };

