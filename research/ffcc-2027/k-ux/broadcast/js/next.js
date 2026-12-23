/* ---------- Next: one story at a time ----------
   The running order of a live show: one segment per job. A line-up's own column stays docked at the edge, with the same two
   lines it had on Home. The white line rises when he ticks a move, not when he taps our button. */
const openStories = () => stories(S.moment).filter((s) => !isDone(s));
function story() { const q = stories(S.moment); return q.find((s) => s.id === S.story) || openStories()[0] || q[q.length - 1]; }
function dock(s) {
  const st = lineupState(LG[s.league]), y = yp(st.win), z = yp(st.to), up = st.open || st.left > 0;
  return `<div class="dock" aria-hidden="true"><div class="grid">${yardLines([20, ...TENS.slice(2)].map(yp), yp(50))}</div>${up ? `<i class="gz" style="bottom:${y.toFixed(1)}%;height:${(z - y).toFixed(1)}%"></i><i class="ln top" style="bottom:${z.toFixed(1)}%"></i>${st.gain ? `<b class="topn" style="bottom:${z.toFixed(1)}%">${plus(st.gain)}</b>` : ''}` : ''}<i class="ln now" data-rise="line" style="bottom:${y.toFixed(1)}%"></i><span class="under patch" data-rise="num" style="top:${(100 - y).toFixed(1)}%">${levelHtml(st.win)}</span></div>`;
}
/** Reasons stay behind "Tell me more" when the picture already says it, unless a tall phone would be left half empty. */
const later = (s) => ['scratch', 'check'].includes(s.kind) || (s.kind === 'lineup' && (s.minutes > 1 || vh() <= 780)) || (s.kind === 'trade' && vh() <= 780);
function storyArt(s) {
  const l = LG[s.league];
  if (s.kind === 'lineup') return s.left ? `<ul class="todo-l">${moveRows(l.id)}</ul>` : s.pairs ? `<ul class="swaps flat">${s.pairs.map((c) => swapRow(l, c, true, '')).join('')}</ul>` : '';
  if (s.kind === 'scratch') return `<ul class="chk">${s.fills.map(([x, c]) => `<li data-l="${col(x)}">${mark(col(x), 'mk-l')}<div><b>${c ? h(full(c.start)) : 'No cover'}</b><span>${shortName(LG[x])}${c ? `, goes in for ${h(last(s.who))}` : ''}</span></div><b class="num">${c ? Math.round(c.points) : 0}</b></li>`).join('')}</ul>`;
  if (s.kind === 'check') return `<ul class="chk">${s.who.map((d) => `<li data-l="${col(d.league)}">${mark(col(d.league), 'mk-l')}<div><b>${d.cover ? h(full(d.cover.id)) : 'No cover'}</b><span>${shortName(LG[d.league])}, ${d.cover ? `if ${h(last(d.id))} sits` : 'nobody plays late enough'}</span></div><b class="num">${d.cover ? Math.round(d.cover.proj) : 0}</b></li>`).join('')}</ul>`;
  if (s.kind === 'trade') return `<div class="tape-h" aria-hidden="true"><span>You</span><span>${they}</span></div><ul class="tape mini">${tapeRows(T.steps.target, null, ['points', 'later'])}</ul>`;
  if (s.kind === 'draft') { const o = options()[0]; return `<div class="nx-pick"><p>Top of your list: ${firstName(o)}</p>${fitLine(surname(o), stageW(), wide() ? 96 : 74)}<p>${Cap(POS_WORD[o.pos])}, Tier ${o.tier}. ${leftInTier(o.tier) === 1 ? 'The last one in his tier.' : ''}</p></div>`; }
  if (s.kind === 'plan') return `<ul class="chk plain">${FFCC.outlook.choices.map((c) => `<li><b class="num">${c.seasons}</b><div><b>${c.name}</b><span>if ${words[c.seasons]} seasons count</span></div></li>`).join('')}</ul>`;
  return '';
}
function nextStrap(s) {
  const left = openStories(), more = left.length ? `${Cap(plural(left.length, 'job'))} left` : 'That was the last one';
  if (isDone(s)) return l3({ b: ['lineup', 'scratch'].includes(s.kind) ? 'Set in Sleeper' : 'Taken care of', s: more, ...(S.done[s.id] ? { quiet: 'Undo', qact: 'story-undo', qd: { id: s.id } } : {}), cap: left.length ? 'Next job' : '', act: 'skip' });
  if (s.left) return setStrap(toSet(), s.kind === 'scratch' ? { cap: 'Open the list', act: 'go', d: { to: 'set' } } : { cap: 'Copy the list', act: 'copy-list' });
  const c = { scratch: ['Replace him', 'use'], lineup: ['Use this lineup', 'use'], check: [`I will look at ${s.at}`, 'got'], trade: ['Open the trade', 'go', { to: 'trade' }], draft: ['See the pick', 'go', { to: 'draft' }], plan: ['Compare the two', 'plan-go'] }[s.kind];
  return `<div class="l3 in two">${left.length > 1 ? '<button class="quiet" data-act="skip">Not now</button>' : ''}<button class="cap grow" data-act="${c[1]}"${data(c[2])}>${c[0]}</button></div>`;
}
function viewNext(strapOnly) {
  const s = story(), q = stories(S.moment); if (strapOnly) return { l3: nextStrap(s) };
  const lane = s.kind === 'lineup' && vw() > 279, done = isDone(s), W = stageW() - (lane ? (wide() ? 150 : 96) : 0), all = [s.league, ...(s.also || [])], time = s.due === 600 ? `${span(minsToLock())} left` : s.kind === 'check' ? '' : s.dueText || '';
  const sub = done && ['lineup', 'scratch'].includes(s.kind) ? 'You ticked it off. Sleeper has it.' : s.left ? 'Make each move in Sleeper, then tick it.' : lane ? `${span(minsToLock())} left. This takes ${plural(s.minutes, 'move')}.` : h(s.sit);
  const stage = `<section class="stage story ${lane ? 'has-dock' : ''}" data-l="${col(s.league)}"><div class="turf"></div>
    <ol class="segs" aria-label="Job ${q.indexOf(s) + 1} of ${q.length}">${q.map((x) => `<li data-l="${col(x.league)}" class="${x.id === s.id ? 'cur' : ''} ${isDone(x) ? 'done' : ''}" style="flex-grow:${x.minutes + 1.5}"></li>`).join('')}</ol>
    <p class="strip"><span class="who">${all.slice(0, 3).map((x) => mark(col(x), 'mk-s')).join('')}<b>${all.length > 1 ? listOf(all.map((x) => shortName(LG[x]))) : h(LG[s.league].name)}</b></span>${SAMPLE}</p>
    <h1 aria-label="${h(s.title)}">${fitBlock(s.title, W, { sizes: wide() ? [92, 84, 76, 68, 60] : short() ? [46, 42, 38, 34, 30] : [vh() > 780 && (!lane || s.minutes === 1) ? 80 : 66, 72, 66, 62, 58, 54, 50, 46, 42, 38, 34], lines: 4, min: 66, max: 122 })}</h1>
    <p class="st-sit">${sub}${lane || done || !time ? '' : ` <span class="st-due">${time}.</span>`}</p>${done ? '' : storyArt(s)}
    ${later(s) || done || s.left ? '' : `<ul class="why">${s.why.slice(0, 2).map((x) => `<li>${h(x)}</li>`).join('')}</ul>`}
    ${done || s.left ? '' : `<dl class="st-idle"><dt>If you do nothing</dt><dd>${h(s.idle)}</dd></dl>`}
    ${s.unknown && !done ? `<details class="tell"${S.tell ? ' open' : ''}><summary>Tell me more</summary>${s.why.length > 2 || later(s) ? `<ul class="why">${s.why.slice(later(s) ? 0 : 2).map((x) => `<li>${h(x)}</li>`).join('')}</ul>` : ''}<p><b>What we cannot see.</b> ${h(s.unknown)}</p><p><b>How sure we are.</b> ${{ High: 'Very. It is hard to regret this one.', Medium: 'Fairly. A good call that can still turn out wrong.', Low: 'Not very.' }[s.confidence]}</p></details>` : ''}
    ${lane ? dock(s) : ''}</section>`;
  const early = q.filter((x) => x.due <= 600), left = early.filter((x) => !isDone(x)), t = sum(left, (x) => x.minutes), n = toSet();
  const groups = S.moment === 'gameday' ? [[`Before ${clock(600)}`, early], ['Later today', q.filter((x) => x.due > 600 && x.due < 1440)], ['This week', q.filter((x) => x.due >= 1440)]] : [['Now', q.slice(0, 1)], ['Soon', q.slice(1)]];
  const list = `<div class="band run" data-l="${col(s.league)}"><h2>Running order</h2><p class="lead">${S.moment === 'gameday' ? `${n ? `${n} to set in Sleeper. ` : ''}${left.length ? `Start now and you are done by ${clock(NOW + t, false)}, ${span(minsToLock() - t)} before the first games.` : 'Every lineup is set. The rest can wait for its time.'}` : 'What closes first comes first.'}</p>
    ${groups.map(([name, a]) => (a.length ? `<h3 class="rh"><span>${name}</span><span>${sum(a.filter((x) => !isDone(x)), (x) => x.minutes)} min</span></h3><ol>${a.map((x) => `<li><button class="rr ${isDone(x) ? 'done' : ''}" data-l="${col(x.league)}" data-act="story" data-id="${x.id}" data-k="s-${x.id}" ${x.id === s.id ? 'aria-current="true"' : ''}>${mark(col(x.league), 'mk-l')}<span class="rr-t"><b>${h(x.title)}</b><span>${[x.league, ...(x.also || [])].map((y) => shortName(LG[y])).join(', ')}${x.kind === 'lineup' && !x.done ? `. ${plus(x.gain)} to win` : ''}</span></span><span class="rr-m">${isDone(x) ? icon('check', 22) + '<span class="sr">Done</span>' : x.left ? `${x.left} to set` : `${x.minutes} min`}</span></button></li>`).join('')}</ol>` : '')).join('')}<p class="note">${S.moment === 'gameday' ? `${S.hit ? 'A starter who cannot play always comes first. ' : ''}${ORDER_RULE}` : ''}</p></div>`;
  return { league: s.league, l3: nextStrap(s), html: split('nextv', stage, list) };
}
function nextStory() {
  const q = stories(S.moment), k = q.indexOf(q.find((x) => x.id === story().id)), n = [...q.slice(k + 1), ...q.slice(0, k)].find((x) => !isDone(x)); S.tell = false; if (!n) return render({ pen: false });
  S.story = n.id; const seg = $(`.segs li:nth-child(${q.indexOf(n) + 1})`); wipe(() => render({ top: true }), seg);
}
VIEW.next = {
  html: viewNext,
  listen: () => viewEl.addEventListener('toggle', (e) => { if (e.target.matches('.tell')) S.tell = e.target.open; }, true),
  act: {
    skip: () => nextStory(),
    story: (el) => { S.story = el.dataset.id; S.tell = false; wipe(() => render({ top: true }), el); },
    use: () => {
      const s = story(); S.story = s.id; if (s.kind === 'scratch') return ACT.fix();
      const l = LG[s.league], w = week(l); plan(l, w.line, w.legal); render({ pen: false, top: true }); say(`${leftIn(l.id)} to set in Sleeper.`);
    },
    got: () => { const s = story(); S.story = s.id; S.done[s.id] = true; render({ pen: false }); },
    'plan-go': () => { S.league = FFCC.outlook.league; S.picked = true; go('team', { league: S.league }); fillDetail(); $('#plan')?.scrollIntoView({ block: 'start' }); },
    'story-undo': (el) => { delete S.done[el.dataset.id]; S.story = el.dataset.id; render({ pen: false }); },
  },
};
