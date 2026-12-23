/* ---------- Next: one story at a time ----------
   The running order of a live show: one segment per job. The league's own column stays docked at the edge, with the same
   two lines it had on Home. Accept, and the white line rises to the yellow one. */
const openStories = () => stories(S.moment).filter((s) => !isDone(s));
function story() { const q = stories(S.moment); return q.find((s) => s.id === S.story) || openStories()[0] || q[q.length - 1]; }
const clockText = (min) => { const t = NOW + min, hh = Math.floor(t / 60); return `${((hh + 11) % 12) + 1}:${String(t % 60).padStart(2, '0')}`; };
function dock(s) {
  const w = lineupState(LG[s.league]), y = yp(w.win), z = yp(w.target);
  return `<div class="dock" aria-hidden="true"><div class="grid">${yardLines([20, ...TENS.slice(2)].map(yp), yp(50))}</div>${w.open ? `<i class="gz" style="bottom:${y}%;height:${z - y}%"></i><i class="ln top" style="bottom:${z}%"></i><b class="topn" style="bottom:${z}%">${win5(w.target)}</b>` : ''}<i class="ln now" id="dock-now" style="bottom:${y}%"></i><span class="under patch" style="top:${100 - y}%"><b>${win5(w.win)}<small>%</small></b><span>±${GIVE}</span></span></div>`;
}
/** Reasons stay behind "Tell me more" when the picture already says it, unless a tall phone would be left half empty. */
const later = (s) => ['scratch', 'check'].includes(s.kind) || (s.kind === 'lineup' && (s.minutes > 1 || vh() <= 780));
function storyArt(s) {
  if (s.kind === 'lineup') { const w = plan(LG[s.league]); return `<ul class="swaps flat">${w.legal.map((c) => swapRow(c, w, true, '')).join('')}</ul>`; }
  if (s.kind === 'scratch') return `<ul class="chk">${s.fills.map(([x, c]) => `<li data-l="${col(x)}">${mark(col(x), 'mk-l')}<div><b>${c ? h(full(c.start)) : 'No cover'}</b><span>${shortName(LG[x])}${c ? `, goes in for ${h(last(s.who))}` : ''}</span></div><b class="num">${c ? c.points.toFixed(0) : 0}</b></li>`).join('')}</ul>`;
  if (s.kind === 'check') return `<ul class="chk">${s.who.map((d) => `<li data-l="${col(d.league)}">${mark(col(d.league), 'mk-l')}<div><b>${h(full(d.id))}</b><span>${d.cover ? `If he is out: ${h(tag(d.cover.id))}` : 'If he is out: nobody plays late enough'}</span></div><b class="num">${d.cover ? d.cover.proj.toFixed(0) : 0}</b></li>`).join('')}</ul>`;
  if (s.kind === 'trade') { const d = deal(0, 2); return `<div class="tape-h" aria-hidden="true"><span>You</span><span>${her}</span></div><ul class="tape mini">${tapeRows(d, null, ['title', 'future'])}</ul>`; }
  if (s.kind === 'draft') { const o = options()[0].p; return `<div class="nx-pick"><p>Our pick: ${firstName(o)}</p>${fitLine(surname(o), stageW(), wide() ? 96 : 74)}<p>${Cap(POS_WORD[o.pos])}, Tier ${o.tier}. ${leftIn(o.tier) === 1 ? 'The last one in his tier.' : ''}</p></div>`; }
  if (s.kind === 'plan') return `<div class="nx-plan">${FFCC.outlook.plans.map((p) => `<div><b>${p.name}</b><span class="nx-r"><i style="left:${(p.low[2] / 0.13).toFixed(0)}%;right:${(100 - p.high[2] / 0.13).toFixed(0)}%"></i></span><span>${p.low[2].toFixed(0)} to ${p.high[2].toFixed(0)}%</span></div>`).join('')}<p>Title chance in ${FFCC.outlook.years[2]}, low to high. The ranges overlap.</p></div>`;
  return '';
}
function nextStrap(s) {
  const left = openStories();
  if (isDone(s)) return l3({ b: ['lineup', 'scratch'].includes(s.kind) ? 'Planned. Now set it in Sleeper' : 'Taken care of', s: left.length ? `${Cap(plural(left.length, 'job'))} left` : 'That was the last one', quiet: 'Undo', qact: 'story-undo', qd: { id: s.id }, cap: left.length ? 'Next job' : '', act: 'skip' });
  const c = { scratch: [`Fix ${s.minutes > 1 ? `all ${words[s.minutes]}` : 'it'}`, 'use'], lineup: ['Use this lineup', 'use'], check: ['Remind me at 11:55', 'remind'], trade: ['Open the trade', 'go', { to: 'trade' }], draft: ['Open the draft', 'go', { to: 'draft' }], plan: ['Compare the plans', 'plan-go'] }[s.kind];
  return `<div class="l3 in two">${left.length > 1 ? '<button class="quiet" data-act="skip">Not now</button>' : ''}<button class="cap grow" data-act="${c[1]}"${data(c[2])}>${c[0]}</button></div>`;
}
function viewNext(strapOnly) {
  const s = story(), q = stories(S.moment); if (strapOnly) return { l3: nextStrap(s) };
  const lane = s.kind === 'lineup', W = stageW() - (lane ? (wide() ? 150 : 96) : 0), late = s.due === 600, all = [s.league, ...(s.also || [])];
  const stage = `<section class="stage story ${lane ? 'has-dock' : ''}" data-l="${col(s.league)}"><div class="turf"></div>
    <ol class="segs" aria-label="Job ${q.indexOf(s) + 1} of ${q.length}">${q.map((x) => `<li data-l="${col(x.league)}" class="${x.id === s.id ? 'cur' : ''} ${isDone(x) ? 'done' : ''}" style="flex-grow:${x.minutes + 1.5}"></li>`).join('')}</ol>
    <p class="strip"><span class="who">${all.slice(0, 3).map((x) => mark(col(x), 'mk-s')).join('')}<b>${all.length > 1 ? listOf(all.map((x) => shortName(LG[x]))) : LG[s.league].name}</b></span><span>${lane ? '' : late ? `${minsToLock()} min left` : s.dueText}</span></p>
    <h1 aria-label="${h(s.title)}">${fitBlock(s.title, W, { sizes: wide() ? [92, 84, 76, 68, 60] : short() ? [46, 42, 38, 34, 30] : [vh() > 780 && (!lane || s.minutes === 1) ? 80 : 66, 72, 66, 62, 58, 54, 50, 46, 42, 38, 34], lines: 4, min: 66, max: 122 })}</h1>
    <p class="st-sit">${lane ? `${minsToLock()} minutes left. This takes ${words[s.minutes]}.` : h(s.sit)}</p>${storyArt(s)}
    ${later(s) ? '' : `<ul class="why">${s.why.slice(0, 2).map((x) => `<li>${h(x)}</li>`).join('')}</ul>`}
    <dl class="st-idle"><dt>If you do nothing</dt><dd>${h(s.idle)}</dd></dl>
    <details class="tell"${S.tell ? ' open' : ''}><summary>Tell me more</summary>${s.why.length > 2 || later(s) ? `<ul class="why">${s.why.slice(later(s) ? 0 : 2).map((x) => `<li>${h(x)}</li>`).join('')}</ul>` : ''}<p><b>What we cannot see.</b> ${h(s.unknown)}</p><p><b>How sure we are.</b> ${{ High: 'Very. It is hard to regret this one.', Medium: 'Fairly. A good call that can still turn out wrong.', Low: 'Not very.' }[s.confidence]}</p></details>
    ${lane ? dock(s) : ''}</section>`;
  const early = q.filter((x) => x.due === 600), left = early.filter((x) => !isDone(x)), t = sum(left, (x) => x.minutes);
  const groups = S.moment === 'gameday' ? [['Before 10:00 AM', early], ['Later today', q.filter((x) => x.due === 715)], ['This week', q.filter((x) => x.due > 715)]] : [['Now', q.slice(0, 1)], ['Soon', q.slice(1)]];
  const list = `<div class="band run" data-l="${col(s.league)}"><h2>Running order</h2><p class="lead">${S.moment === 'gameday' ? (left.length ? `Start now and every lineup is done by ${clockText(t)}, ${minsToLock() - t} minutes before the first games.` : 'Every lineup is planned. The rest can wait for its time.') : 'What closes first comes first.'}</p>
    ${groups.map(([name, a]) => (a.length ? `<h3 class="rh"><span>${name}</span><span>${sum(a.filter((x) => !isDone(x)), (x) => x.minutes)} min</span></h3><ol>${a.map((x) => `<li><button class="rr ${isDone(x) ? 'done' : ''}" data-l="${col(x.league)}" data-act="story" data-id="${x.id}" data-k="s-${x.id}" ${x.id === s.id ? 'aria-current="true"' : ''}>${mark(col(x.league), 'mk-l')}<span class="rr-t"><b>${h(x.title)}</b><span>${[x.league, ...(x.also || [])].map((y) => shortName(LG[y])).join(', ')}${x.kind === 'lineup' ? `. About ${win5(x.from)}% to ${win5(x.to)}%` : ''}</span></span><span class="rr-m">${isDone(x) ? icon('check', 22) + '<span class="sr">Done</span>' : `${x.minutes} min`}</span></button></li>`).join('')}</ol>` : '')).join('')}<p class="note">${S.moment === 'gameday' ? `${OUT.size ? 'A starter who cannot play always comes first. ' : ''}${ORDER_RULE}` : ''}</p></div>`;
  return { league: s.league, l3: nextStrap(s), html: split('nextv', stage, list) };
}
function nextStory(from) {
  const q = stories(S.moment), k = q.indexOf(story()), n = [...q.slice(k + 1), ...q.slice(0, k)].find((x) => !isDone(x)); S.tell = false; if (!n) return render({ pen: false });
  S.story = n.id; const seg = $('.segs li:nth-child(' + (q.indexOf(n) + 1) + ')'); wipe(() => render({ top: true }), from === false ? null : seg);
}
VIEW.next = {
  html: viewNext,
  listen: () => viewEl.addEventListener('toggle', (e) => { if (e.target.matches('.tell')) S.tell = e.target.open; }, true),
  off: () => clearTimeout(S.adv),
  act: {
    skip: () => nextStory(),
    story: (el) => { S.story = el.dataset.id; S.tell = false; wipe(() => render({ top: true }), el); },
    use: () => {
      const s = story(), all = [s.league, ...(s.also || [])], line = $('#dock-now'), to = lineupState(LG[s.league]).target; for (const x of all) S.plan[x] = true; S.story = s.id;
      say(s.kind === 'scratch' ? `${s.short}. Replaced in ${plural(all.length, 'league')}.` : `Lineup planned. About ${win5(to)} percent.`);
      if (line) { line.style.bottom = `${yp(to)}%`; const u = $('.dock .under'); u.style.top = `${100 - yp(to)}%`; $('b', u).innerHTML = `${win5(to)}<small>%</small>`; $('.dock .topn')?.remove(); $('.dock .gz')?.remove(); renderStrap(); renderDesk(); } else render({ pen: false });
      S.adv = setTimeout(() => S.view === 'next' && isDone(s) && openStories().length && nextStory(), line ? 1700 : 2600);
    },
    remind: () => { S.done.check = true; toast('Reminder set for 11:55. In this sample it stays on the page.'); render({ pen: false }); },
    'plan-go': () => { S.league = FFCC.outlook.league; S.picked = true; go('team', { league: S.league }); fillDetail(); $('#plan')?.scrollIntoView({ block: 'start' }); },
    'story-undo': (el) => { clearTimeout(S.adv); const s = stories(S.moment).find((x) => x.id === el.dataset.id); for (const x of [s.league, ...(s.also || [])]) if (['lineup', 'scratch'].includes(s.kind)) delete S.plan[x]; delete S.done[s.id]; S.story = s.id; render({ pen: false }); },
  },
};

