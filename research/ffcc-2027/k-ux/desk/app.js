// The Desk: state, the live draft, sheets, and the rule that whatever your action changed gets the highlighter.
(function () {
  const C = window.Calc, W = window.Draw, V = window.Views, { D, P, LG, DR, PR } = C;
  const { n1, n0, sg, sgk, word, cap, list, pc, chance, strip, rule, ord } = W, { last, short } = C, last2 = V.last2;
  const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)];
  const wide = matchMedia('(min-width: 1000px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  const DEST = [['home', 'Home'], ['next', 'Next'], ['lineup', 'Lineup'], ['team', 'Team'], ['trade', 'Trade'], ['draft', 'Draft'], ['player', 'Player']];
  C.allCalls.forEach((c) => (c.key = `${c.league}-${c.start}`));
  const callOf = (key) => C.allCalls.find((c) => c.key === key);

  /* ---------- state ---------- */
  const S = { screen: 'home', moment: 'gameday', theme: 'auto', plan: Object.fromEntries(LG.map((l) => [l.id, C.current(l)])), skipped: [], flexed: {}, team: 'syn-d3', lineup: 'syn-d2', player: 'p008', w: 0.33, /* this season and the next two, counted the same */ step: 'target', planIx: 2, more: {}, scroll: {} };
  S.isDone = (c) => S.plan[c.league].includes(c.start) && !S.plan[c.league].includes(c.sit);
  S.waiting = (l) => C.allCalls.filter((c) => (!l || c.league === l.id) && !c.locked && !c.fragile && !S.isDone(c)).sort((a, b) => b.win - a.win);
  S.done = (l) => C.allCalls.filter((c) => (!l || c.league === l.id) && !c.locked && S.isDone(c));
  S.withCalls = () => Object.fromEntries(LG.map((l) => [l.id, S.waiting(l).reduce((ids, c) => C.swap(ids, c.sit, c.start), S.plan[l.id])]));
  S.changed = (l) => S.done(l).length + (S.flexed[l.id] ? 1 : 0);
  S.groups = () => { // one decision per player, wherever you own him
    const m = {}; for (const c of S.waiting()) (m[c.start] ||= []).push(c);
    const worth = (g) => g.reduce((a, c) => a + c.win, 0), sk = (g) => S.skipped.indexOf(g[0].start);
    return Object.values(m).sort((a, b) => (sk(a) - sk(b)) || worth(b) - worth(a));
  };
  S.stakes = () => { const m = {}; for (const c of C.allCalls) if (!c.locked && !c.fragile) { const g = (m[c.start] ||= { id: c.start, worth: 0, done: true }); g.worth += c.win; if (!S.isDone(c)) g.done = false; } return Object.values(m).sort((x, y) => y.worth - x.worth); };
  S.offerText = () => { const T = D.trade, g = T.give[0].id, r = T.get[0].id; return `${N(g)}${S.step === 'open' ? '' : ' and my 2028 2nd'} for ${N(r)}? You\u2019re thin at back and I\u2019m thin at receiver, so it helps us both.`; };
  const N = (id) => P[id].name;

  /* ---------- the live draft ---------- */
  const ROLE = { QB: 'quarterback', RB: 'back', WR: 'receiver', TE: 'tight end' }, whole = (n) => `<i class="nw">${last2(n)}</i>`, twentyOf = (x) => { const k = Math.max(1, Math.round(20 * x)); return `${k === 1 ? 'once' : `${k} times`} in 20`; };
  const Dr = S.draft = {
    mineAll: DR.order.filter((o) => o.team === 'Night Shift').map((o) => o.pick),
    reset() { Object.assign(this, { pick: DR.startAt, made: DR.script.slice(0, DR.startAt - 1), script: DR.script.slice(), run: false, clock: DR.clockSeconds, beat: 0, look: null, needs: { ...DR.needs } }); this.hear(); },
    hear() { const n = this.nextMine(); this.prior = Object.fromEntries(this.left().map((p) => [p.id, C.lasts(p, n, this.pick)])); },
    nextMine() { return this.mineAll.find((n) => n >= this.pick) ?? 48; },
    onClock() { return this.pick <= 48 && this.mineAll.includes(this.pick); },
    lookAt() { const t = this.look && this.look >= this.pick ? this.look : this.mineAll.find((n) => n > this.pick - (this.onClock() ? 0 : 1)) ?? 48; return Math.min(48, this.pick + V.SPAN, t); },
    left() { const g = new Set(this.made); return DR.prospects.filter((p) => !g.has(p.id)); },
    // Our rule, in words: best tier first, then a position you need, then board order. No blended score.
    advice() {
      const L = this.left(), need = (p) => (/Thin|Weak/.test(this.needs[p.pos]) ? 0 : 1), R = L.slice().sort((a, b) => a.tier - b.tier || need(a) - need(b) || a.rank - b.rank), a = R[0], c = this.pick, n = this.nextMine();
      const same = L.filter((p) => p.tier === a.tier).length;
      const tier = same === 1 ? `the last of tier ${a.tier}` : `one of ${word(same)} left in tier ${a.tier}`, rank = need(a) ? `He\u2019s ${tier}.` : `Harbor is ${this.needs[a.pos].toLowerCase()} at ${ROLE[a.pos]}, and he\u2019s ${tier}.`;
      if (this.onClock()) {
        const nx = this.mineAll.find((x) => x > c), fell = this.prior[a.id] < 0.25;
        return { pick: a, short: `Take ${last2(a.name)}.`, say: `Take ${whole(a.name)}.${fell ? ' He fell to you.' : ''}`, why: `${fell ? `He had a ${chance(this.prior[a.id])} chance of getting this far. ` : ''}${rank}${nx ? ` Pass, and the chance he\u2019s there at ${DR.order[nx - 1].label} is ${chance(C.lasts(a, nx, c))}.` : ''}`, list: R.slice(1, 4).map((p) => [p, null]), foot: `If you disagree, these are next by our rule. Figures are board value; ${last2(a.name)} is ${n0(a.value)}. About half of picks here never become starters.` };
      }
      const ch = R.map((p) => [p, C.lasts(p, n, c)]).filter(([, x]) => x >= 0.05), a1 = ch[0][0], b = ch.find(([, x]) => x >= 0.4) || ch[0], sure = ch[0][1] >= 0.6, lab = DR.order[n - 1].label, same1 = L.filter((p) => p.tier === a1.tier).length; // nobody we would only reach one time in twenty
      return { pick: a1, short: sure ? `${last2(a1.name)} should reach you.` : `Hope for ${last2(a1.name)}, plan for ${last2(b[0].name)}.`, say: sure ? `${whole(a1.name)} should reach ${lab}.` : `Hope for ${whole(a1.name)}. Plan for ${whole(b[0].name)}.`, why: `${need(a1) ? 'He\u2019s ' : `Harbor is ${this.needs[a1.pos].toLowerCase()} at ${ROLE[a1.pos]}, and he\u2019s `}${same1 === 1 ? 'the last' : `one of ${word(same1)} left`} ${same1 === 1 ? 'of' : 'in'} tier ${a1.tier}. He reaches ${lab} ${sure ? '' : 'only '}${twentyOf(ch[0][1])}.`, list: ch.slice(0, 3), foot: `Your short list for ${lab}, with the chance each is there: best tier, then need, then board order.` };
    },
  };
  Dr.reset();

  /* ---------- shell ---------- */
  document.getElementById('app').innerHTML = `<nav class="index" aria-label="Destinations"><p class="mark" aria-hidden="true">The Desk</p>${DEST.map(([k, n]) => `<button data-go="${k}">${n}<i></i></button>`).join('')}<div class="teams"></div></nav><main class="page" id="page" tabindex="-1"></main><div class="act" id="act" hidden></div><div class="peek" id="peek" aria-hidden="true"></div><div class="toast" id="toast" role="status"></div><p class="vh" id="say" aria-live="polite"></p><dialog class="sheet" id="sheet" aria-labelledby="sht"></dialog>`;
  const page = $('#page'), act = $('#act'), nav = $('.index'), sheet = $('#sheet'), peek = $('#peek');
  const announce = (t) => { $('#say').textContent = t; };
  let toastT; const toast = (t) => { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => el.classList.remove('on'), 3200); };

  /* ---------- render, then show what changed ---------- */
  function before() {
    const m = { k: {}, s: {}, f: {}, h: null };
    $$('[data-k]', page).forEach((e) => (m.k[e.dataset.k] = e.textContent));
    $$('[data-strip]', page).forEach((e) => (m.s[e.dataset.strip] = [...e.children].map((i) => [i.style.getPropertyValue('--x'), i.className])));
    $$('[data-flip]', page).forEach((e) => (m.f[e.dataset.flip] = e.getBoundingClientRect().top));
    const h = $('[data-hill]', page); if (h) m.h = +h.dataset.hill; return m;
  }
  function after(m) {
    $$('[data-k]', page).forEach((e) => { if (e.dataset.k in m.k && m.k[e.dataset.k] !== e.textContent) e.classList.add('hl', 'new'); });
    if (calm.matches) return;
    const slides = [];
    $$('[data-strip]', page).forEach((e) => { const o = m.s[e.dataset.strip]; if (!o) return; [...e.children].forEach((i, j) => { const to = [i.style.getPropertyValue('--x'), i.className]; if (to[0] === o[j][0] && to[1] === o[j][1]) return; i.style.setProperty('--x', o[j][0]); i.className = o[j][1]; slides.push([i, to]); }); });
    if (slides.length) { page.offsetWidth; requestAnimationFrame(() => slides.forEach(([i, [x, c]]) => { i.style.setProperty('--x', x); i.className = c; })); }
    $$('[data-flip]', page).forEach((e) => { const t = m.f[e.dataset.flip], d = t - e.getBoundingClientRect().top; if (t != null && Math.abs(d) > 1) e.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.3,1.1,.5,1)' }); });
    const h = $$('[data-hill]', page); if (h[0] && m.h != null && +h[0].dataset.hill !== m.h) h.forEach((e) => e.animate([{ transform: `translateX(${100 * (m.h - +e.dataset.hill) / (V.FB - V.FA)}px)` }, { transform: 'none' }], { duration: 750, easing: 'cubic-bezier(.3,1.25,.5,1)' }));
  }
  let lazyT;
  function render(keep) {
    const m = keep ? before() : null, fid = document.activeElement?.dataset?.fid, v = ((S.desk = wide.matches), V[S.screen](S)), pick = (a) => a.map((x) => v.blocks[x]).join('');
    page.className = `page s-${S.screen}${keep ? '' : ' lazy'}`; clearTimeout(lazyT); if (!keep) lazyT = setTimeout(() => page.classList.remove('lazy'), 240); // first paint skips what is below the fold
    page.innerHTML = wide.matches ? `<div class="col">${pick(v.main)}</div><aside class="col side">${v.act ? `<div class="act in" id="actin">${v.act}</div>` : ''}${pick(v.side)}</aside>` : pick(v.phone);
    act.hidden = wide.matches || !v.act; act.innerHTML = wide.matches ? '' : v.act || ''; document.body.classList.toggle('has-act', !act.hidden);
    if (m) after(m);
    chrome(); if (fid) $(`[data-fid="${fid}"]`)?.focus({ preventScroll: true });
    if (S.screen === 'draft') startDraft();
  }
  function chrome() {
    const n = S.moment === 'gameday' ? S.waiting().length : 3;
    $$('button[data-go]', nav).forEach((b) => { if (b.dataset.go === S.screen) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); const i = $('i', b); if (b.dataset.go === 'next') { i.textContent = n || ''; i.setAttribute('aria-label', `${n} waiting`); } if (b.dataset.go === 'draft') { i.className = Dr.run && Dr.pick <= 48 ? (Dr.onClock() ? 'up' : 'live') : ''; } });
    if (wide.matches) $('.teams', nav).innerHTML = `<p>${S.moment === 'gameday' ? 'Chance to win today' : 'Chance of a title'}</p>${LG.map((l) => `<button data-do="team" data-league="${l.id}"><b>${short(l)}</b><span>${S.moment === 'gameday' ? Math.round(C.odds(l, S.plan[l.id]).win) : l.titlePct + '%'}</span></button>`).join('')}`;
  }
  function go(name, push = true) {
    if (!V[name]) name = 'home';
    S.scroll[S.screen] = scrollY; const same = S.screen === name; S.screen = name; closeSheet(true); render();
    scrollTo(0, same ? 0 : S.scroll[name] || 0); if (push && location.hash !== '#' + name) history.pushState(null, '', '#' + name);
  }
  window.__go = (n) => go(n);
  addEventListener('popstate', () => go(location.hash.slice(1) || 'home', false));
  wide.addEventListener('change', () => { closeSheet(true); render(); });

  /* ---------- draft clock ---------- */
  let ticking = false;
  function startDraft() { if (ticking || Dr.pick > 48) return; ticking = true; Dr.run = true; chrome(); $('#dst').innerHTML = V.draftStatus(S); setAct(); setInterval(tick, 1000); }
  function setAct() { const el = wide.matches ? $('#actin') : act, f = document.activeElement?.dataset?.fid; if (S.screen !== 'draft' || !el) return; el.innerHTML = V.draftAct(S); if (f) $(`[data-fid="${f}"]`, el)?.focus({ preventScroll: true }); }
  function tick() {
    if (!Dr.run || Dr.pick > 48) return;
    if (Dr.onClock()) { Dr.clock--; if (Dr.clock <= 0) return take(Dr.script[Dr.pick - 1], true); const c = $('#clk'); if (c) c.textContent = V.clock(Dr.clock); if (Dr.clock === 30) announce('Thirty seconds left on your pick.'); return; }
    if (++Dr.beat >= 4) { Dr.beat = 0; take(Dr.script[Dr.pick - 1]); }
  }
  function take(id, timedOut) {
    const k = Dr.pick - 1, was = Dr.script[k], o = DR.order[k], p = PR[id], me = Dr.onClock();
    if (id !== was) { Dr.script[Dr.script.indexOf(id)] = was; Dr.script[k] = id; } // the man you left goes where your pick would have gone
    Dr.made.push(id); Dr.pick++; Dr.clock = DR.clockSeconds; Dr.beat = 0;
    if (me) { Dr.needs[p.pos] = 'Better'; Dr.look = null; Dr.hear(); toast(timedOut ? `Time ran out. The script took ${p.name}.` : `${p.name} is on your sheet at ${o.label}. Make the pick in Sleeper too.`); }
    announce(`${o.label}, ${me ? 'you take' : o.team + ' take'} ${p.name}, ${p.pos}.${Dr.onClock() ? ` You are on the clock at ${DR.order[Dr.pick - 1].label}. ${Dr.advice().say.replace(/<[^>]+>/g, '')}` : ''}`);
    if (Dr.look && Dr.look < Dr.pick) Dr.look = null;
    if (sheet.open && sheet.dataset.kind === 'prospect') openSheet('prospect', sheet.dataset.arg, true);
    chrome(); if (S.screen === 'draft') patchDraft(id, o);
  }
  function patchDraft(id, o) {
    const set = (q, h) => { const e = $(q); if (e && e.innerHTML !== h) e.innerHTML = h; };
    if (Dr.pick > 48) return render();
    set('#dst', V.draftStatus(S)); const x = $('#drl .now')?.style.transform; set('#drl', V.pickRule(S)); const nw = $('#drl .now');
    if (nw && x && !calm.matches) { const to = nw.style.transform; nw.style.transform = x; nw.getBoundingClientRect(); requestAnimationFrame(() => (nw.style.transform = to)); }
    const adv = $('#adv'), old = $('.say', adv)?.textContent; set('#adv', V.adviceHtml(S)); const h = $('.say', adv); if (h && h.textContent !== old) h.innerHTML = `<span class="hl new">${h.innerHTML}</span>`;
    set('#need', V.needs(S)); set('#made', V.madeList(S)); $('#made li')?.classList.add('new'); setAct(); patchLook();
    const row = $(`.pr[data-p="${id}"]`); if (row) { row.classList.add('gone'); $('.pct', row).textContent = o.label; const kill = () => { row.remove(); tiers(); }; if (calm.matches) kill(); else { row.style.height = row.offsetHeight + 'px'; setTimeout(() => (row.style.height = '0px'), 900); setTimeout(kill, 1300); } }
  }
  function tiers() { $$('.tier').forEach((t) => { const n = +t.dataset.t, left = Dr.left().filter((p) => p.tier === n).length; if (!left) t.remove(); else $('.soft', t).textContent = `${left} of ${DR.prospects.filter((p) => p.tier === n).length} left`; }); }
  function patchLook() { // tapers, chances and the marker follow the pick we are looking at
    const lk = Dr.lookAt(), lab = DR.order[lk - 1].label, r = $('#look'); if (!r) return;
    r.value = lk - Dr.pick; r.setAttribute('aria-valuetext', lab); $('#lkl').textContent = lab; $('#vl').style.left = `${100 * (lk - Dr.pick) / V.SPAN}%`; $('#lkr').innerHTML = V.lookRule(S);
    $$('.pr:not(.gone)').forEach((e) => { const p = PR[e.dataset.p], ch = C.lasts(p, lk, Dr.pick); $('path', e).setAttribute('d', W.taper(p, Dr.pick, V.SPAN)); $('.pct', e).innerHTML = W.col(ch); e.classList.toggle('low', ch < 0.1); });
  }

  /* ---------- sheets: from below on the phone, in the margin on the desk ---------- */
  const SH = {
    leagues(kind) { return { t: 'Switch team', h: `<ul class="pick">${LG.map((l) => { const o = C.odds(l, S.plan[l.id]), n = S.waiting(l).length; return `<li><button data-do="${kind}" data-league="${l.id}" ${S[kind] === l.id ? 'aria-current="true"' : ''}><span class="nm"><b>${short(l)}</b><span>${kind === 'team' ? `${l.record}, ${ord(l.place)} of ${l.of}. ${V.thesis(l).stance}` : `${l.matchup.opponent}${n ? `, ${word(n)} ${n === 1 ? 'call' : 'calls'} waiting` : ', set'}`}</span></span><b class="r">${kind === 'team' ? l.titlePct + '%' : Math.round(o.win)}</b></button></li>`; }).join('')}</ul><p class="tiny soft" style="margin-top:10px">${kind === 'team' ? 'Chance of a title.' : 'Chance to win, out of 100.'}${wide.matches ? '' : ' You can also swipe the page sideways to change team.'}</p>` }; },
    players() { const X = D.exposure, seen = new Set(X.map((e) => e.id)), row = (id, sub) => `<li><button data-do="player" data-id="${id}" ${S.player === id ? 'aria-current="true"' : ''}><span class="nm"><b>${N(id)}</b><span>${sub}</span></span><span class="r soft">${P[id].pos}</span></button></li>`;
      return { t: 'Your players', h: `<h3>On more than one team</h3><ul class="pick">${X.map((e) => row(e.id, list(e.leagues.map((x) => short(x))) + (D.intel.some((i) => i.id === e.id) ? '. Full notes' : ''))).join('')}</ul>${LG.map((l) => `<h3>${short(l)}</h3><ul class="pick">${l.roster.filter((r) => !seen.has(r.id) && !r.taxi).slice(0, 12).map((r) => row(r.id, V.where(r))).join('')}</ul>`).join('')}` }; },
    call(id) { const g = S.groups().find((x) => x[0].start === id) || C.allCalls.filter((c) => c.start === id && !c.locked); return { t: list(g.map((x) => short(x.league))), h: `${V.callNote(S, g, 'h2')}<button class="btn wide" data-do="applyGroup" data-id="${id}">${g.length > 1 ? 'Put both in my plan' : 'Put him in my plan'}</button>` }; },
    them(id) { const l = C.byId[id], m = l.matchup, qn = m.oppStarters.filter((s) => s.status === 'Questionable' && !C.locked(s)).length; return { t: `${m.opponent}, ${m.record}`, h: `<p>${m.manager} projects ${n1(m.oppProj)}. ${qn ? `${qn === 1 ? 'One starter is' : cap(word(qn)) + ' starters are'} Questionable, so this can still move.` : ''}</p><ul class="slots">${m.oppStarters.map((s) => `<li class="slot"><span class="sl">${s.slot === 'SUPER_FLEX' ? 'SF' : s.slot}</span><span class="nm"><b>${N(s.id)}</b><span>${V.where(s)}</span></span><span class="dr">${V.range(s)}</span><b class="pj">${n1(s.proj)}</b></li>`).join('')}</ul>` }; },
    how() { const T = D.trade; return { t: 'How the verdict is reached', h: `<p>Two things go in: what the trade does to this season (${sg(T.blend.now)} points of title chance) and to the roster in two years (${sgk(T.you.future.delta)} in value).</p><p>To weigh them against each other we need an exchange rate. We count ${n0(Math.round(C.UNIT / 100) * 100)} of two-year value as one point of title chance. That is an assumption. Argue with it.</p><p>Then your slider does the weighing. It starts at 33%, which counts this season and the next two the same. Above 1.5 we say offer, because the estimates are rough and a small edge isn\u2019t enough. From 0.75 to 1.5, ask without the pick. Below that, leave it.</p><p>The four quantities themselves never move with the slider. They\u2019re the facts; the slider is you.</p>` }; },
    weeks(id) { const I = D.intel.find((x) => x.id === id); return { t: `${last(id)}, week by week`, h: `<table><thead><tr><th scope="col">Week</th><th scope="col">Points</th><th scope="col">Work worth</th><th scope="col">Snaps</th></tr></thead><tbody>${I.games.map((g) => `<tr><th scope="row">${g.week}</th><td>${n1(g.points)}</td><td>${n1(g.expected)}</td><td>${g.snaps}%</td></tr>`).join('')}</tbody></table>` }; },
    picks() { return { t: 'All picks so far', h: `<ul class="made">${V.madeList(S, 48)}</ul>` }; },
    prospect(id) { const p = PR[id], gone = Dr.made.indexOf(id), up = Dr.onClock(), st = Math.round(p.starter / 5), bu = Math.round(p.bust / 5), nx = Dr.mineAll.filter((n) => n > Dr.pick).slice(0, 3);
      return { t: p.name, h: `<p>${cap({ QB: 'quarterback', RB: 'back', WR: 'receiver', TE: 'tight end' }[p.pos])}, ${n1(p.age)}. Tier ${p.tier}, ranked ${ord(p.rank)}, usually goes around pick ${n1(p.adp)}. Expected to go in ${p.capital.replace('Round 1', 'round 1').replace('Rounds', 'rounds').replace('Day 3', 'the last day').replace('-', ' or ')} of the real draft.</p>
        <p style="margin-top:14px"><b>Of twenty like him, ${word(st)} become starters and ${word(bu)} bust.</b></p><div class="fate" role="img" aria-label="${st} starters, ${20 - st - bu} in between, ${bu} busts">${Array.from({ length: 20 }, (_, i) => `<i class="${i < st ? 'w' : i >= 20 - bu ? 'x' : ''}"></i>`).join('')}</div>
        ${gone >= 0 ? `<p>Gone at ${DR.order[gone].label}.</p>` : `<h3>Chance he\u2019s still there</h3><ul class="kv">${nx.map((n) => `<li><span>${DR.order[n - 1].label}</span><b>${chance(C.lasts(p, n, Dr.pick))}</b></li>`).join('')}</ul>${up ? `<button class="btn wide" data-do="pick" data-id="${id}">Draft ${last2(p.name)}</button>` : `<p class="soft small">You can take him when you\u2019re on the clock at ${DR.order[Dr.nextMine() - 1].label}.</p>`}`}` }; },
    stress(id) {
      const seats = LG.map((l) => C.seat(l, id)).filter((v) => v && v.proj > 0), v = seats[0], x = Math.round(v.proj);
      return { t: `If ${N(id)} scores <span id="sxv">${x}</span>`, h: `<p class="wins">You win <b id="sxw"></b> of 5 <span class="soft">(${n1(C.wins(S.plan))} at his projection)</span></p>
        <div class="cur beads"><div class="scale">${strip(C.Z20.map((z) => C.week(v.proj, v.sd, z)), 0, 45, () => 'n')}${rule({ a: 0, b: 45, step: 1, major: 5, label: 10, fmt: (v) => (v === 10 ? '10 points' : v), edge: -1 })}</div><input id="sx" data-id="${id}" type="range" min="0" max="45" step="1" value="${x}" aria-label="Points ${N(id)} scores"></div>
        <p class="tiny soft">Drag. The dots are his twenty equally likely Sundays.</p>
        <div class="field st">${C.stress(S.plan, id, x).filter((r) => r.side).map((r) => `<div class="game" data-l="${r.l.id}"><span class="them">${r.side === 'for' ? 'starts for you' : 'against you'}</span><b class="us">${short(r.l)}</b><span class="soft">${Math.round(C.odds(r.l, S.plan[r.l.id]).win)}</span><b class="now"></b>${strip(C.sundays(r), V.FA, V.FB, (m) => (m > 0 ? 'w' : ''))}</div>`).join('')}<i class="goal" style="left:${V.GOAL}%"></i></div><p class="tiny soft">Left of the line they win, right of it you do. Other games don\u2019t move with him.</p>`, after: () => stressTo(id, x) };
    },
  };
  function stressTo(id, x) {
    const R = C.stress(S.plan, id, x), w = R.reduce((a, r) => a + r.win, 0) / 100; $('#sxv').textContent = x; $('#sxw').textContent = n1(w); $('#sx').setAttribute('aria-valuetext', `${x} points, you win ${n1(w)} of 5`);
    for (const r of R) { const e = $(`.st [data-l="${r.l.id}"]`, sheet); if (!e) continue; $('.now', e).textContent = Math.round(r.win); C.sundays(r).forEach((m, i) => { const b = $('.strip', e).children[i]; b.style.setProperty('--x', Math.max(0, Math.min(100, pc(m, V.FA, V.FB)))); b.className = m > 0 ? 'w' : ''; }); }
  }
  let opener = null;
  function openSheet(kind, arg, again) {
    const c = SH[kind](arg); sheet.dataset.kind = kind; sheet.dataset.arg = arg || '';
    if (!again) opener = document.activeElement;
    const y = again ? $('.sb', sheet)?.scrollTop : 0;
    sheet.innerHTML = `<div class="grab" aria-hidden="true"><i></i></div><div class="sh2"><h2 id="sht">${c.t || 'The note'}</h2><button class="done" data-do="close">Done</button></div><div class="sb">${c.h}</div>`;
    if (!sheet.open) { sheet.classList.remove('bye'); sheet.style.transform = ''; wide.matches ? sheet.show() : sheet.showModal(); }
    if (c.after) c.after(); $('.sb', sheet).scrollTop = y || 0;
  }
  function closeSheet(now) {
    if (!sheet.open || sheet.classList.contains('bye')) return;
    const end = () => { sheet.close(); sheet.classList.remove('bye'); sheet.style.transform = ''; opener?.isConnected && opener.focus({ preventScroll: true }); };
    if (now === true || calm.matches) return end(); sheet.classList.add('bye'); sheet.style.transform = ''; setTimeout(end, 230);
  }
  sheet.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet.open) closeSheet(); });
  let drag = null; // pull the sheet down to put it away
  sheet.addEventListener('pointerdown', (e) => { if (e.target === sheet && !wide.matches) { const r = sheet.getBoundingClientRect(); if (e.clientY < r.top) closeSheet(); return; } if (wide.matches || !e.target.closest('.grab, .sh2') || e.target.closest('button')) return; drag = { y: e.clientY, t: performance.now(), d: 0 }; sheet.setPointerCapture(e.pointerId); sheet.style.transition = 'none'; });
  sheet.addEventListener('pointermove', (e) => { if (!drag) return; drag.d = Math.max(0, e.clientY - drag.y); sheet.style.transform = `translateY(${drag.d}px)`; });
  const drop = () => { if (!drag) return; const v = drag.d / Math.max(1, performance.now() - drag.t); sheet.style.transition = ''; if (drag.d > 120 || v > 0.6) closeSheet(); else sheet.style.transform = ''; drag = null; };
  sheet.addEventListener('pointerup', drop); sheet.addEventListener('pointercancel', drop);

  /* ---------- what the buttons do ---------- */
  const apply = (c) => { if (!S.isDone(c)) S.plan[c.league] = C.swap(S.plan[c.league], c.sit, c.start); };
  const undo = (c) => { if (S.isDone(c)) S.plan[c.league] = C.swap(S.plan[c.league], c.start, c.sit); };
  // The strip you tapped is the strip you land on: let it travel there
  function travel(from, move) {
    if (!from || !document.startViewTransition || calm.matches) return move();
    from.style.viewTransitionName = 'twenty'; const t = document.startViewTransition(() => { from.style.viewTransitionName = ''; const to = move(); if (to) to.style.viewTransitionName = 'twenty'; }); t.finished.finally(() => $$('.strip').forEach((x) => (x.style.viewTransitionName = '')));
  }
  const forward = () => { const n = $('.s-next .note'); if (n && !calm.matches) n.animate([{ transform: 'translateX(28px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.2,.8,.2,1)' }); };
  const planText = (only) => LG.filter((l) => (!only || l.id === only) && S.changed(l)).map((l) => { const d = S.done(l), f = S.flexed[l.id]; return `${short(l)}: ${d.map((c) => `start ${N(c.start)}, sit ${N(c.sit)}`).join('; ')}${f ? `${d.length ? '; ' : ''}then ${f.join(', ')}` : ''}.`; }).join('\n');
  async function copy(text) { try { await navigator.clipboard.writeText(text); return true; } catch { const t = document.createElement('textarea'); t.value = text; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* no clipboard here */ } t.remove(); return ok; } }
  const DO = {
    moment: (e) => { S.moment = e.dataset.v; render(); scrollTo(0, 0); },
    theme: (e) => { S.theme = e.dataset.v; if (S.theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = S.theme; render(true); },
    more: (e) => { S.more[e.dataset.v] = !S.more[e.dataset.v]; render(true); },
    lineup: (e) => { S.lineup = e.dataset.league; S.scroll.lineup = 0; const from = $('.strip', e); travel(from, () => { go('lineup'); return $('.field.one .strip'); }); }, team: (e) => { S.team = e.dataset.league; S.scroll.team = 0; S.more.ro = false; go('team'); }, player: (e) => { S.player = e.dataset.id; S.scroll.player = 0; go('player'); },
    toggle: (e) => { const c = callOf(e.dataset.call), on = S.isDone(c), l = C.byId[c.league]; on ? undo(c) : apply(c); render(true); announce(`${N(on ? c.sit : c.start)} in. ${short(l)} wins ${Math.round(C.odds(l, S.plan[l.id]).win)} in 100.`); },
    applyAll: (e) => { const l = C.byId[e.dataset.league]; S.waiting(l).forEach(apply); render(true); announce(`${short(l)} now wins ${Math.round(C.odds(l, S.plan[l.id]).win)} in 100. Undo is where the button was.`); },
    undo: (e) => { const l = C.byId[e.dataset.league]; S.plan[l.id] = C.current(l); delete S.flexed[l.id]; render(true); announce('Back to the lineup you had.'); },
    unapply: (e) => { undo(callOf(e.dataset.call)); render(true); },
    applyGroup: (e) => { const g = C.allCalls.filter((c) => c.start === e.dataset.id && !c.locked && !S.isDone(c)); g.forEach(apply); closeSheet(); render(true); scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); forward(); toast(`${N(e.dataset.id)} is in your plan. You now win ${n1(C.wins(S.plan))} of 5.`); },
    skip: (e) => { S.skipped = S.skipped.filter((x) => x !== e.dataset.id).concat(e.dataset.id); render(true); scrollTo(0, 0); forward(); },
    flex: (e) => { const l = C.byId[e.dataset.league], f = C.flexMoves(l, S.plan[l.id]); S.plan[l.id] = f.ids; S.flexed[l.id] = f.moves.map((m) => `move ${N(m.up.id)} to ${m.flex === 'SUPER_FLEX' ? 'Superflex' : 'flex'} and ${N(m.down.id)} to ${m.slot}`); render(true); announce('Moved. Same starters, same points.'); },
    choose: (e) => { S.chosen = +e.dataset.v; render(true); toast('Summit\u2019s plan is set. Change it here whenever you like.'); },
    planIx: (e) => { S.planIx = +e.dataset.v; render(true); }, step: (e) => { S.step = e.dataset.v; render(true); },
    copy: async (e) => { const t = e.dataset.v === 'offer' ? S.offerText() : planText(e.dataset.league), ok = await copy(t); toast(ok ? `${e.dataset.v === 'offer' ? 'Offer' : 'Changes'} copied. Sleeper opens here in the real app.` : 'Copying is blocked here. Select the text instead.'); },
    pause: () => { Dr.run = !Dr.run; $('#dst').innerHTML = V.draftStatus(S); setAct(); chrome(); announce(Dr.run ? 'Draft resumed.' : 'Draft paused.'); },
    pick: (e) => { const id = e.dataset.id; closeSheet(); if (Dr.onClock()) { Dr.run = true; take(id); if (S.screen !== 'draft') go('draft'); } },
    redraft: () => { Dr.reset(); Dr.run = true; render(); scrollTo(0, 0); },
    close: () => closeSheet(),
  };
  document.addEventListener('click', (ev) => {
    const e = ev.target.closest('[data-do],[data-go],[data-sheet]'); if (!e || nav.dataset.scrub) return;
    if (e.dataset.go) go(e.dataset.go); else if (e.dataset.sheet) openSheet(e.dataset.sheet, e.dataset.id || e.dataset.v || e.dataset.league); else DO[e.dataset.do](e);
  });
  document.addEventListener('input', (ev) => {
    const e = ev.target, v = +e.value;
    if (e.id === 'w') { const was = V.verdictText(S.w)[0]; S.w = v / 100; const t = V.verdictText(S.w); $('#wv').textContent = v + '%'; $$('[data-hz]').forEach((a) => a.style.setProperty('--wg', V.weight(a.dataset.hz, S.w))); e.setAttribute('aria-valuetext', `${v}% this season: ${t[0]}`); if (t[0] !== was) { $('#v1').innerHTML = `<span class="hl new">${t[0]}</span>`; $('#v2').textContent = t[1]; } }
    if (e.id === 'look') { const n = Math.min(48, Math.max(Dr.pick + 1, Dr.pick + v)); Dr.look = n; patchLook(); }
    if (e.id === 'sx') { sheet.classList.add('drag'); stressTo(e.dataset.id, v); }
    if (e.id === 'usc') { const g = D.intel.find((x) => x.id === S.player).games[v - 1], x = 4 + 9.2 * (v - 1) + '%'; $('#uxh').setAttribute('opacity', 1); $('#uxh').setAttribute('x1', x); $('#uxh').setAttribute('x2', x); $('#uro').innerHTML = `Week ${g.week}: <b>${n1(g.points)}</b> on work worth ${n1(g.expected)}, ${g.snaps}% of snaps`; e.setAttribute('aria-valuetext', $('#uro').textContent); }
    if (e.id === 'vsc') { const h = D.intel.find((x) => x.id === S.player).valueHistory; $('#vxh').style.left = 100 * v / 23 + '%'; $('#vxh').classList.add('on'); $('#vro').innerHTML = `<b>${n0(h[v])}</b> ${v === 23 ? 'now' : `${word(23 - v)} ${23 - v === 1 ? 'month' : 'months'} ago`}`; e.setAttribute('aria-valuetext', $('#vro').textContent); }
  });
  document.addEventListener('change', (e) => { if (e.target.id === 'sx') sheet.classList.remove('drag'); });

  /* ---------- swipe sideways on a lineup or team to see the next one ---------- */
  let sw = null;
  page.addEventListener('touchstart', (e) => { sw = e.touches.length === 1 && /lineup|team/.test(S.screen) && !e.target.closest('input') ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now() } : null; }, { passive: true });
  page.addEventListener('touchend', (e) => {
    if (!sw || sheet.open) return; const p = e.changedTouches[0], dx = p.clientX - sw.x, dy = p.clientY - sw.y, quick = performance.now() - sw.t < 600; sw = null;
    if (!quick || Math.abs(dx) < 64 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    const k = S.screen, i = LG.findIndex((l) => l.id === S[k]), l = LG[(i + (dx < 0 ? 1 : LG.length - 1)) % LG.length]; S[k] = l.id; S.more.ro = false; render(); scrollTo(0, 0); announce(short(l));
    if (!calm.matches) page.animate([{ transform: `translateX(${dx < 0 ? 36 : -36}px)`, opacity: 0.2 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
  }, { passive: true });

  /* ---------- thumb index: tap, or press and slide to peek ---------- */
  const peekText = (k) => { const l = C.byId[S.lineup], w = S.waiting().length; return { home: S.moment === 'gameday' ? `${n1(C.wins(S.plan))} of 5 as set` : 'Your five teams', next: S.moment === 'gameday' ? (w ? `${cap(word(w))} calls, first lock 10:00` : 'Nothing waiting') : 'Three things to settle', lineup: `${short(l)}, ${Math.round(C.odds(l, S.plan[l.id]).win)} in 100`, team: `${short(S.team)}: ${V.thesis(C.byId[S.team]).stance.toLowerCase()}`, trade: `${last(D.trade.get[0].id)} from ${D.trade.partner.manager}`, draft: Dr.pick > 48 ? 'Finished' : Dr.onClock() ? 'You\u2019re on the clock' : `${DR.order[Dr.pick - 1].label}, you\u2019re up in ${Dr.nextMine() - Dr.pick}`, player: N(S.player) }[k]; };
  let sc = null; const items = $$('button[data-go]', nav);
  const hit = (x) => items.find((b) => { const r = b.getBoundingClientRect(); return x >= r.left && x < r.right; }) || (x < 60 ? items[0] : items[6]);
  function show(b) { if (sc.b === b) return; sc.b?.classList.remove('hot'); sc.b = b; b.classList.add('hot'); peek.innerHTML = `<b>${DEST.find(([k]) => k === b.dataset.go)[1]}</b><span>${peekText(b.dataset.go)}</span>`; const r = b.getBoundingClientRect(), w = peek.offsetWidth; peek.style.setProperty('--px', `${Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2))}px`); peek.classList.add('on'); }
  nav.addEventListener('pointerdown', (e) => { if (wide.matches || !e.target.closest('[data-go]')) return; sc = { x: e.clientX, on: false, b: null, id: e.pointerId, t: setTimeout(() => { if (sc) { sc.on = true; show(hit(sc.x)); } }, 260) }; });
  nav.addEventListener('pointermove', (e) => { if (!sc) return; if (!sc.on && Math.abs(e.clientX - sc.x) > 10) { sc.on = true; nav.setPointerCapture(sc.id); } sc.x = e.clientX; if (sc.on) show(hit(e.clientX)); });
  const lift = (cancel) => { if (!sc) return; clearTimeout(sc.t); const s = sc; sc = null; peek.classList.remove('on'); s.b?.classList.remove('hot'); if (s.on) { nav.dataset.scrub = '1'; setTimeout(() => delete nav.dataset.scrub, 60); if (!cancel && s.b) go(s.b.dataset.go); } };
  nav.addEventListener('pointerup', () => lift()); nav.addEventListener('pointercancel', () => lift(true)); nav.addEventListener('contextmenu', (e) => e.preventDefault());

  S.screen = V[location.hash.slice(1)] && DEST.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : 'home';
  render(); window.Desk = S;
})();
