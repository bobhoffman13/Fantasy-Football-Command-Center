/* ---------- Draft: one pick is one yard line ----------
   White is where the draft stands, yellow is your next pick. When white reaches yellow you are on the clock, and the
   whole field becomes the clock: it goes dark from the top while your 90 seconds run. */
const GAP = 3, DR = {};
function draftReset() { Object.assign(DR, { taken: D.script.slice(0, D.startAt + 1).map((id, i) => ({ id, n: i + 1 })), rest: D.script.slice(D.startAt + 1), wait: GAP, clock: D.clockSeconds, paused: false, chosen: null, sent: false }); }
draftReset();
const pickNo = () => DR.taken.length + 1;
const onClock = () => D.order[pickNo() - 1] || null;
const isMine = () => onClock()?.team === ME;
const pool = () => { const t = new Set(DR.taken.map((x) => x.id)); return D.prospects.filter((p) => !t.has(p.id)); };
const myPicks = () => DR.taken.filter((x) => D.order[x.n - 1].team === ME && x.n > 8);
const surname = (p) => names(p.name)[1], firstName = (p) => names(p.name)[0], brief = (p) => `${p.name[0]}. ${surname(p)}`;
const ratio = (p) => [[0.05, '1 in 20'], [0.1, '1 in 10'], [0.143, '1 in 7'], [0.2, '1 in 5'], [0.25, '1 in 4'], [1 / 3, '1 in 3'], [0.5, '1 in 2'], [2 / 3, '2 in 3'], [0.75, '3 in 4'], [0.8, '4 in 5'], [0.9, '9 in 10']].sort((a, b) => Math.abs(a[0] - p) - Math.abs(b[0] - p))[0][1];
const clockFmt = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const leftInTier = (tier) => pool().filter((q) => q.tier === tier).length;
const needWord = { Thin: 'thin', Weak: 'weak', Set: 'set' };

/** Take the top of your list. Need and position never beat that on real drafts, so nothing here corrects his ranking. */
const options = () => pool().sort((a, b) => a.rank - b.rank).slice(0, 3);
/** The highest on his list who is more likely than not still there at his next pick. */
function target() {
  if (DR.chosen) return RK[DR.chosen];
  const from = pickNo(), nx = nextMine(from - 1); if (!nx) return null;
  const all = pool().sort((a, b) => a.rank - b.rank); return all.find((p) => lasts(p, from, nx.pick) >= 0.5) || all[0];
}
const tierGap = (a, b) => (b.tier === a.tier ? 'Same tier, lower on your list' : b.tier - a.tier === 1 ? 'One tier down' : `${Cap(words[b.tier - a.tier])} tiers down`);
function draftCell() {
  const o = onClock(), nx = nextMine(pickNo() - 1); if (!o) return { v: 'Done', sub: 'Draft is over', say: 'the draft is over' };
  return isMine() ? { v: o.label, sub: 'Your pick, now', flag: true, say: `you are on the clock at ${o.label}` } : { v: nx?.label || 'Done', sub: nx ? `Up in ${nx.pick - pickNo()}` : 'No picks left', say: nx ? `you pick again at ${nx.label}` : 'you have no picks left' };
}

/* --- On the clock --- */
function factsOf(p) {
  const nx = nextMine(pickNo()), c = nx ? lasts(p, pickNo() + 1, nx.pick) : 0, same = leftInTier(p.tier), need = D.needs[p.pos];
  return [
    same === 1 ? ['Last', `one left in Tier ${p.tier}`] : [String(same), `left in Tier ${p.tier}`],
    !nx ? ['Final', 'pick you have'] : c < 0.1 ? ['Gone', `before you pick at ${nx.label}`] : c > 0.9 ? ['Safe', `to wait until ${nx.label}`] : [ratio(c), `he lasts until ${nx.label}`],
    [ratio(p.starter / 100), 'like him become starters'],
    [Cap(needWord[need]), `at ${POS_WORD[p.pos]}`],
  ];
}
function mineHtml() {
  const W = stageW(), o = onClock(), opt = options(), best = opt[0], p = DR.chosen ? RK[DR.chosen] : best, others = opt.filter((q) => q !== p).slice(0, 2), last = DR.taken[DR.taken.length - 1], big = wide() ? 124 : short() ? 66 : vh() > 800 ? 108 : 92;
  return `<i class="drain" id="drain" style="transform:scaleY(${(1 - DR.clock / D.clockSeconds).toFixed(3)})"></i>
    <header class="d-top"><div><h1>You are on the clock</h1><p>Pick ${o.label}${o.via && o.via !== 'own' ? `, from ${h(o.via)}` : ''}. ${SAMPLE}</p></div><p class="d-clock" id="y-clock" role="timer" aria-label="Time left">${clockFmt(DR.clock)}</p></header>
    <div class="d-take" data-pen-host><p class="d-first">${p === best ? 'Take' : 'You want'} ${firstName(p)}</p>${fitLine(surname(p), W, big)}<p class="d-line"><b>${Cap(POS_WORD[p.pos])}</b>, ${p.team}, age ${Math.floor(p.age)}. ${p === best ? 'The top of your list.' : `${nth(p.rank)} on your list.`}</p></div>
    <dl class="facts">${factsOf(p).map(([b, t]) => `<div><dt>${t}</dt><dd>${b}</dd></div>`).join('')}</dl>
    <div class="d-alts"><h2>${p === best ? 'If not him' : 'Or'}</h2><ul>${others.map((q) => `<li><button class="opt" data-act="choose" data-id="${q.id}" data-k="alt-${q.id}"><span class="opt-p">${q.pos}</span><span class="opt-n"><b>${q.name}</b><span>${q === best ? 'The top of your list' : tierGap(best, q)}</span></span><span class="opt-t">Tier ${q.tier}</span></button></li>`).join('')}</ul></div>
    <p class="d-just">${h(D.rule)}</p><p class="d-just"><b>${D.order[last.n - 1].label}</b> ${D.order[last.n - 1].team} took ${RK[last.id].name}. ${dropText(last)}</p>`;
}
const dropText = ({ id, n }) => { const d = n - RK[id].rank; return d <= -3 ? `${Cap(words[-d] || String(-d))} spots early.` : d >= 3 ? `He fell ${words[d] || d} spots.` : 'About where he ranked.'; };

/* --- Everyone else is on the clock --- */
function pickRow(n) {
  const o = D.order[n - 1], x = DR.taken[n - 1], cur = DR.taken.length, me = o.team === ME, W = stageW(), big = wide() ? 74 : short() ? 46 : 60;
  if (x && n === cur) { const p = RK[x.id]; return ['now', `<div class="pk-in"><p class="pk-top"><b>${o.label}</b> ${me ? 'You take' : `${o.team} take${/s$/.test(o.team) ? '' : 's'}`} ${firstName(p)}</p>${fitLine(surname(p), W, big)}<p class="pk-sub">${Cap(POS_WORD[p.pos])}, ${p.team}. ${dropText(x)}</p></div>`]; }
  if (x) { const p = RK[x.id], d = n - p.rank; return [`past ${me ? 'me' : ''}`, `<b class="pk-n">${o.label}</b><span class="pk-who">${brief(p)}, ${p.pos}</span><span class="pk-d">${me ? 'Yours' : d <= -3 ? `${-d} spots early` : d >= 3 ? `fell ${d} spots` : ''}</span>`]; }
  if (me) { const t = target(); return ['mine', `<b class="pk-n">${o.label}</b><b class="pk-who">You</b><span class="pk-d">${t ? `${DR.chosen ? 'hoping for' : 'likely'} ${brief(t)}, ${t.pos}` : ''}</span>`]; }
  if (n === cur + 1) return ['clock', `<b class="pk-n">${o.label}</b><b class="pk-who">${o.team}</b><span class="pk-d">on the clock</span>`];
  return ['ahead', `<span class="pk-n">${o.label}</span><span class="pk-who">${o.team}</span>`];
}
function drive() { const cur = DR.taken.length, mineBefore = [...D.order].filter((o) => o.team === ME && o.pick <= cur).pop()?.pick || 1, nx = nextMine(cur); return { from: mineBefore, to: nx ? nx.pick : D.order.length, nx, togo: nx ? nx.pick - cur - 1 : D.order.length - cur }; }
function runNote() {
  const lastN = DR.taken.slice(-6), c = {}; lastN.forEach((x) => (c[RK[x.id].pos] = (c[RK[x.id].pos] || 0) + 1));
  const [pos, k] = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; if (k < 3) return 'No run on any position yet.';
  const left = pool().filter((p) => p.pos === pos && p.tier <= 4).length;
  return `Run on ${POS_PLURAL[pos].toLowerCase()}: ${words[k]} of the last ${words[lastN.length]}. ${D.needs[pos] === 'Set' ? 'You are set there, so others fall to you.' : left ? `${Cap(words[left] || String(left))} good ${left === 1 ? 'one' : 'ones'} left, and you need one.` : 'The good ones are gone.'}`;
}
const togoText = (d) => (d.nx ? (d.togo === 0 ? 'You are up next' : `${Cap(words[d.togo] || String(d.togo))} ${d.togo === 1 ? 'pick' : 'picks'} until yours`) : d.togo ? `${Cap(words[d.togo])} ${d.togo === 1 ? 'pick' : 'picks'} left` : '');
function fieldHtml() {
  const d = drive(), W = stageW();
  return `<header class="d-top wait"><h1 id="togo" aria-label="${togoText(d)}">${fitLine(togoText(d), W, wide() ? 62 : short() ? 38 : 46, { max: 128 })}</h1><p class="d-smp">${SAMPLE}</p><p id="run">${runNote()}</p></header>
    <ol class="drive" id="drive" style="--rows:${d.to - d.from}">${Array.from({ length: d.to - d.from + 1 }, (_, i) => { const [c, t] = pickRow(d.from + i); return `<li class="pk ${c}" data-n="${d.from + i}">${t}</li>`; }).join('')}</ol>`;
}
function classHtml() {
  const W = stageW(), mine = myPicks();
  return `<header class="d-top wait"><h1>Your class</h1><p>${Cap(plural(mine.length, 'pick'))}. Expect about ${words[Math.max(1, Math.round(sum(mine, (x) => RK[x.id].starter) / 100))]} to become ${Math.round(sum(mine, (x) => RK[x.id].starter) / 100) > 1 ? 'starters' : 'a starter'}. ${SAMPLE}</p></header>
    <ol class="cls">${mine.map((x) => { const p = RK[x.id]; return `<li><p><b>${D.order[x.n - 1].label}</b> ${firstName(p)}, ${POS_WORD[p.pos]}, Tier ${p.tier}</p>${fitLine(surname(p), W, wide() ? 92 : short() ? 58 : 72)}</li>`; }).join('')}</ol>`;
}

/* --- The board --- */
function boardHtml() {
  const m = isMine(), from = m ? pickNo() + 1 : pickNo(), nx = nextMine(m ? pickNo() : pickNo() - 1), left = pool(), goneIds = new Set(DR.taken.map((x) => x.id)), top = m ? options()[0].id : target()?.id;
  const between = nx ? nx.pick - from : 0, cut = nx && left[between] ? left[between].id : null; // as many players go as there are picks before yours
  const word = (c) => (c < 0.1 ? 'Gone' : c > 0.9 ? 'Safe' : c > 0.42 && c < 0.58 ? 'Coin flip' : ratio(c));
  return `<header class="bd-h"><h2>Who is left</h2>${nx ? `<p>There at ${nx.label}?</p>` : ''}</header>${short() && !m && onClock() ? `<p class="note bd-run">${runNote()}</p>` : ''}${[1, 2, 3, 4, 5, 6].map((t) => { const all = D.prospects.filter((p) => p.tier === t), here = all.filter((p) => !goneIds.has(p.id)); return `<section class="tier" aria-label="Tier ${t}, ${here.length} of ${all.length} left"><h3><span>Tier ${t}</span>${tierTicks(all, goneIds)}<span>${here.length === 0 ? 'Gone' : here.length === 1 ? 'Last one' : `${here.length} left`}</span></h3>
      ${here.length ? `<ul>${here.map((p) => { const c = nx ? lasts(p, from, nx.pick) : 0; return `${p.id === cut ? `<li class="cut"><span>About here when ${nx.label} comes up</span></li>` : ''}<li><button class="pr ${p.id === top ? 'top' : ''} ${DR.chosen === p.id ? 'sel' : ''}" data-act="choose" data-id="${p.id}" data-k="p-${p.id}" aria-pressed="${DR.chosen === p.id}"><span class="pr-r">${p.rank}</span><span class="r-name"><b>${p.name}</b><span>${POS_WORD[p.pos]}, ${p.team}${p.id === top ? `, <em>${m ? 'top of your list' : 'likely there'}</em>` : ''}</span></span>${nx ? `<span class="pr-c"><i aria-hidden="true"><u style="width:${(100 * c).toFixed(0)}%"></u></i><span>${word(c)}</span></span>` : ''}</button></li>`; }).join('')}</ul>` : ''}</section>`; }).join('')}
    <p class="note">Tap a name to plan for him. Whether he is still there comes from average draft position and how much it usually moves. ${h(D.source)}</p>`;
}
const tierTicks = (all, goneIds) => `<span class="tk" aria-hidden="true">${all.map((p) => `<i class="${goneIds.has(p.id) ? '' : 'on'}"></i>`).join('')}</span>`;

function draftStrap() {
  const o = onClock();
  if (!o) return l3({ b: 'The draft is over', s: 'Sample only. No roster changed', cap: 'Run it again', act: 'redraft' });
  if (isMine()) {
    const best = options()[0], p = DR.chosen ? RK[DR.chosen] : best;
    if (!DR.clock) return l3({ b: 'Time is up', s: 'Sleeper would now pick for you', cap: 'Start the clock again', act: 'reclock' });
    if (DR.sent) return l3({ b: 'Pick him in Sleeper', s: DR.sent === 'copied' ? `${brief(p)} is copied` : `Look for ${p.name}`, cap: 'I picked him', act: 'draft-done' });
    return l3({ b: p === best ? 'The top of your list' : `${surname(p)} instead`, s: p === best ? 'Need and position never beat that' : `${tierGap(best, p).replace('Same tier, lower on your list', 'Same tier as')}${p.tier === best.tier ? ` ${surname(best)}` : ` from ${surname(best)}`}`, cap: 'Copy his name', act: 'draft-pick' });
  }
  const d = drive(), t = d.nx && target();
  return l3({ b: d.nx ? `You pick at ${d.nx.label}` : 'You are done', s: t ? `${DR.chosen ? 'Target' : 'Likely'}: ${brief(t)}` : 'You can keep watching', quiet: icon(DR.paused ? 'play' : 'pause', 22), qact: 'pause', qlabel: DR.paused ? 'Resume the draft' : 'Pause the draft', cap: d.nx ? 'Skip to my pick' : 'Skip to the end', act: 'to-me' });
}
function viewDraft(strapOnly) {
  if (strapOnly) return { l3: draftStrap() };
  const m = isMine(), body = !onClock() ? classHtml() : m ? mineHtml() : fieldHtml();
  return { league: D.league, l3: draftStrap(), html: split('draftv', `<section class="stage draft ${m ? 'go' : ''}" id="air" data-l="${col(D.league)}"><div class="turf"></div>${body}</section>`, `<div class="band board" id="board" data-l="${col(D.league)}">${boardHtml()}</div>`) };
}

/* --- The room moves by itself --- */
function takePick(id) { DR.taken.push({ id, n: pickNo() }); DR.rest = DR.rest.filter((x) => x !== id); if (DR.chosen === id) DR.chosen = null; DR.wait = GAP; DR.sent = false; DR.clock = D.clockSeconds; }
/** A pick comes in. Only the rows that changed are touched, so the white line walks down the field. */
function pickIn() {
  const before = isMine(); takePick(DR.rest[0] || pool()[0].id);
  const x = DR.taken[DR.taken.length - 1], p = RK[x.id], ol = $('#drive');
  if (!onClock() || isMine() || !ol || before) { if (S.view === 'draft') { const row = $('.pk.mine'); wipe(() => render({ top: scrollY < 200 }), isMine() ? row : null); } say(isMine() ? 'You are on the clock.' : 'The draft is over.'); return; }
  for (const li of ol.children) { const [c, t] = pickRow(+li.dataset.n); if (li.dataset.t === t) continue; li.className = `pk ${c}`; li.innerHTML = t; li.dataset.t = t; }
  const d = drive(); $('#togo').innerHTML = fitLine(togoText(d), stageW(), wide() ? 62 : short() ? 38 : 46, { max: 128 }); $('#togo').setAttribute('aria-label', togoText(d)); $('#run').textContent = runNote();
  $('#board').innerHTML = boardHtml(); strapEl.firstElementChild?.classList.remove('in'); renderStrap(); strapEl.firstElementChild?.classList.remove('in'); renderDesk();
  if (d.togo <= 1) say(`${p.name} is gone. ${togoText(d)}.`);
}
function tick() {
  if (DR.paused || !onClock()) return;
  if (isMine()) { if (DR.clock <= 0) return; DR.clock--; const c = $('#y-clock'), z = $('#drain'); if (c) c.textContent = clockFmt(DR.clock); if (z) z.style.transform = `scaleY(${(1 - DR.clock / D.clockSeconds).toFixed(3)})`; if (DR.clock === 0) renderStrap(); return; }
  if (--DR.wait <= 0) pickIn();
}
VIEW.draft = {
  html: viewDraft,
  on() { clearInterval(DR.timer); DR.timer = setInterval(tick, 1000); },
  off() { clearInterval(DR.timer); },
  act: {
    choose: (el) => { const id = el.dataset.id, best = isMine() ? options()[0].id : null, fromBoard = !!el.closest('#board'); DR.chosen = DR.chosen === id || id === best ? null : id; DR.sent = false; render(); if (fromBoard && isMine() && !wide()) scrollTo({ top: 0, behavior: still() ? 'auto' : 'smooth' }); say(`${RK[id].name} ${DR.chosen ? 'chosen' : 'is the top of your list'}`); },
    'draft-pick': async () => { const p = DR.chosen ? RK[DR.chosen] : options()[0]; DR.sent = (await copy(p.name)) ? 'copied' : 'look'; if (S.view === 'draft') renderStrap(); say(`${DR.sent === 'copied' ? `${p.name} copied. ` : ''}Pick him in Sleeper.`); },
    'draft-done': () => { takePick((DR.chosen ? RK[DR.chosen] : options()[0]).id); render({ top: true }); say(`Noted. ${onClock() ? togoText(drive()) : 'The draft is over'}.`); },
    pause: () => { DR.paused = !DR.paused; renderStrap(); },
    'to-me': () => { do takePick(DR.rest[0] || pool()[0].id); while (onClock() && !isMine()); DR.paused = false; render({ top: true }); say(isMine() ? 'You are on the clock.' : 'The draft is over.'); },
    reclock: () => { DR.clock = D.clockSeconds; render(); },
    redraft: () => { draftReset(); render({ top: true }); },
  },
};
