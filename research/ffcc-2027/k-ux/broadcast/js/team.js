/* ---------- Team: the depth board ----------
   Four positions across, quality from top to bottom. A bright plate is a starter-level player, and the hole is a real
   empty place on the board, circled by the pen. */
const POS4 = ['QB', 'RB', 'WR', 'TE'], PEAK = { QB: 33, RB: 26, WR: 28, TE: 29 }, NTH_WORD = { 1: 'first', 2: 'second' };

const wants = (l) => ({ QB: /Superflex/.test(l.format) ? 2 : 1, RB: 2, WR: 2, TE: 1 });
/** Where the roster runs short: how many players a position lacks among the league's top two tiers, then points against the median. */
function shape(l) {
  const w = wants(l), n = l.of, rows = POS4.map((k) => { const d = l.depth[k], have = l.roster.filter((r) => PL[r.id].pos === k && !r.taxi && PL[r.id].posRank <= 2 * n).length; return { k, d, diff: d.points - d.leagueMedian, lack: w[k] - have }; });
  const worst = [...rows].sort((a, b) => b.lack - a.lack || a.diff - b.diff)[0], best = [...rows].sort((a, b) => b.diff - a.diff)[0], short2 = rows.filter((r) => r.lack > 0 && r.k !== worst.k && r.diff < -2);
  const up = best.diff >= 6 ? `Loaded at ${POS_WORD[best.k]}` : best.diff >= 2.5 ? `Strong at ${POS_WORD[best.k]}` : '', down = worst.lack > 0 ? `${worst.lack > 1 ? 'bare' : 'thin'} at ${POS_WORD[worst.k]}${!up && short2.length ? ` and ${POS_WORD[short2[0].k]}` : ''}` : '';
  return { rows, worst, best, title: up && down ? `${up}, ${down}` : Cap(up || down || 'solid everywhere') };
}
const stand = (r) => (r.taxi ? 'Taxi' : r.status === 'Out' ? 'Out' : r.status === 'Bye' ? 'Bye' : PL[r.id].ppg.toFixed(0));
function plate(r, tier, cw, twins) {
  const p = PL[r.id], old = p.age >= PEAK[p.pos], nm = twins.has(last(r.id)) ? tag(r.id) : last(r.id);
  return `<li class="pt t${tier}"><button data-act="player" data-id="${r.id}" data-k="pt-${r.id}" aria-label="${h(p.name)}, ${POS_WORD[p.pos]}, ${nth(p.posRank)} at his position, ${p.ppg.toFixed(0)} points a game, age ${Math.floor(p.age)}${old ? ', past the usual peak' : ''}${r.taxi ? ', taxi squad' : r.status ? `, ${r.status}` : ''}">${fitLine(nm, cw - 14, 17, { max: 100, min: 65, step: 5 })}<span>${stand(r)}${r.status === 'Questionable' ? ' Q' : ''}<i class="${old ? 'old' : ''}">${Math.floor(p.age)}</i></span></button></li>`;
}
function board4(l, sh) {
  const n = l.of, cw = (stageW() + 2 * (wide() ? 28 : PAD)) / 4 - 8, bands = [[0, n], [n, 2 * n], [2 * n, 3 * n], [3 * n, 999]], by = {};
  for (const k of POS4) by[k] = l.roster.filter((r) => PL[r.id].pos === k).sort((a, b) => PL[a.id].posRank - PL[b.id].posRank);
  let holed = false;
  return `<div class="tg"><div class="tg-top" role="list" aria-label="Rank at each position">${sh.rows.map((r) => `<div role="listitem"><b>${nth(r.d.rank)}</b><span>${{ QB: 'Quarterback', RB: 'Running back', WR: 'Receiver', TE: 'Tight end' }[r.k]}</span></div>`).join('')}</div>
    ${bands.map(([a, b], t) => { if (t === 3 && !S.all) return ''; return `<section class="tg-r r${t}"><h3>${t === 0 ? `Top ${b} at his position` : t === 3 ? 'Everyone else' : `${a + 1} to ${b}`}</h3><div class="tg-c">${POS4.map((k) => { const twins = new Set(by[k].map((r) => last(r.id)).filter((x, i, arr) => arr.indexOf(x) !== i)), here = by[k].filter((r) => PL[r.id].posRank > a && PL[r.id].posRank <= b), hole = !holed && k === sh.worst.k && sh.worst.lack > 0 && !here.length && t < 2; if (hole) holed = true;
      return `<ul>${here.map((r) => plate(r, t + 1, cw, twins)).join('')}${hole ? `<li class="hole" data-pen="loop" data-pen-x="3" data-pen-y="2">${sh.worst.lack > 1 ? `Nobody in the top ${2 * n}` : `No ${NTH_WORD[wants(l)[k]]} ${k === 'QB' ? 'passer' : POS_WORD[k]}`}</li>` : ''}</ul>`; }).join('')}</div></section>`; }).join('')}
    <button class="more-b" data-act="all" data-k="all" aria-expanded="${S.all}">${icon(S.all ? 'less' : 'more', 16)}${S.all ? 'Show the core only' : `Show all ${l.roster.length} players`}</button></div>
    <p class="tg-n">Under each name: points a game, then age. <i class="old">26</i> means past the usual peak. Bye, Out and Taxi replace the points.</p>`;
}
/** Who cannot help this week, and who is parked. */
function awayHtml(l) {
  const by = [['Out', (r) => r.status === 'Out' && !r.taxi], ['Questionable', (r) => r.status === 'Questionable' && !r.taxi], ['On a bye', (r) => r.status === 'Bye' && !r.taxi], ['Taxi squad', (r) => r.taxi]].map(([t, f]) => [t, l.roster.filter(f).sort((a, b) => PL[a.id].posRank - PL[b.id].posRank)]).filter(([, a]) => a.length);
  const n = sum(by.filter(([t]) => t === 'Out' || t === 'On a bye'), ([, a]) => a.length);
  return by.length ? `<div class="band" data-l="${col(l.id)}"><h2>${n ? `${Cap(plural(n, 'player'))} cannot play this week` : 'Everyone can play this week'}</h2><dl class="away">${by.map(([t, a]) => `<div><dt>${t}</dt><dd>${a.map((r) => `${tag(r.id)}, ${PL[r.id].pos}`).join('<br>')}</dd></div>`).join('')}</dl></div>` : '';
}
function picksHtml(l) {
  const years = [...new Set(l.picks.map((p) => p.season))], firsts = l.picks.filter((p) => p.round === 1), got = l.picks.filter((p) => p.from !== 'own');
  return `<div class="band alt" data-l="${col(l.id)}"><h2>${Cap(plural(firsts.length, 'first'))} in ${words[years.length]} drafts</h2><p class="lead">${got.length ? `Solid tiles came from other teams: ${listOf([...new Set(got.map((p) => p.from))])}.` : 'All of them your own.'}</p>
    <table class="picks"><thead><tr><th scope="col"><span class="sr">Year</span></th>${[1, 2, 3].map((r) => `<th scope="col">${nth(r)}</th>`).join('')}</tr></thead><tbody>${years.map((y) => `<tr><th scope="row">${y}</th>${[1, 2, 3].map((r) => { const a = l.picks.filter((p) => p.season === y && p.round === r).sort((p) => (p.from === 'own' ? -1 : 1)); return `<td>${a.map((p) => `<span class="${p.from === 'own' ? 'own' : 'got'}">${p.from === 'own' ? 'Yours' : h(p.from)}</span>`).join('') || '<span class="gone">Traded away</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const planSay = (p, o) => ({ 'Compete now': `The best shot next season, ${p.low[0].toFixed(0)} to ${p.high[0].toFixed(0)}%, and it fades from there.`, Balanced: `Little next season, then a fair chance in ${o.years[1]} and ${o.years[2]}.`, Rebuild: `Gives up ${o.years[0]}. By ${o.years[2]} it has the best middle estimate, but a wide range: ${p.low[2].toFixed(0)} to ${p.high[2].toFixed(0)}%.` }[p.name]);
function planHtml(l) {
  const o = FFCC.outlook, k = S.plan3, p = o.plans[k];
  return `<div class="band" id="plan" data-l="${col(l.id)}"><h2>Three ways to run this team</h2><div class="seg" role="group" aria-label="Plan">${o.plans.map((q, i) => `<button data-act="plan" data-v="${i}" data-k="pl-${i}" aria-pressed="${i === k}">${q.name}</button>`).join('')}</div>
    <p class="plan-say">${planSay(p, o)}</p>${outlookChart(o, k, wide() ? 420 : 340, wide() ? 230 : 210)}<p class="key"><span><i class="k-sel"></i>${p.name}, low to high</span><span><i class="k-oth"></i>${listOf(o.plans.filter((_, i) => i !== k).map((q) => q.name))}</span></p>
    <p class="note">Chance of a title in each season, low to high. The ranges overlap in every year after the first, so read a direction, not odds.</p></div>`;
}
function standHtml(l, alt) {
  const at = l.standings.findIndex((s) => s.me), near = l.standings.map((s, i) => [s, i]);
  return `<div class="band ${alt ? 'alt' : ''}" data-l="${col(l.id)}"><h2>${at === 0 ? 'You lead the league' : at < 6 ? 'You are in the playoff places' : 'You are outside the playoff places'}</h2><table class="stand"><thead><tr><th scope="col">Team</th><th scope="col">Record</th><th scope="col">Points</th></tr></thead><tbody>${near.map(([s, i]) => `<tr class="${s.me ? 'me' : ''} ${i === 5 ? 'cutoff' : ''}"><th scope="row"><span>${i + 1}</span>${h(s.name)}</th><td>${s.w}-${s.l}</td><td>${Math.round(s.pf).toLocaleString('en-US')}</td></tr>`).join('')}</tbody></table><p class="note">The line is under sixth place, the last playoff spot. Your playoff chance is ${odds(l.playoffPct)}${roughly(l.playoffPct)}.</p></div>`;
}
function teamStrap(l, sh) {
  const w = lineupState(l), k = sh.worst.k, day = S.moment === 'gameday';
  if (l.id === FFCC.outlook.league && !(day && w.open)) { const p = FFCC.outlook.plans[S.plan3]; return S.done.plan === p.name ? l3({ b: `Plan set: ${p.name.toLowerCase()}`, s: 'Trades and picks are judged against it', quiet: 'Undo', qact: 'plan-undo' }) : p.name === 'Rebuild' ? l3({ b: 'Rebuild is our pick here', s: 'A young core, 9th of 10 in strength', cap: 'Set this plan', act: 'plan-set' }) : l3({ b: `You prefer to ${p.name === 'Balanced' ? 'stay balanced' : 'compete now'}`, s: 'Our pick is the rebuild', quiet: 'Set it anyway', qact: 'plan-set' }); }
  if (l.id === T.league) return l3({ b: 'One offer fixes part of it', s: `${POS_PLURAL[k]} from ${nth(l.depth[k].rank)} to about 7th`, cap: 'See the trade', act: 'go', d: { to: 'trade' } });
  if (!day && l.id === D.league) return l3({ b: `You need a ${POS_WORD[k]}`, s: 'One is on the board right now', cap: 'Open the draft', act: 'go', d: { to: 'draft' } });
  if (!day) return l3({ b: 'Nothing to do until August', s: 'This league drafts from scratch' });
  return w.open ? l3({ b: `First, ${plural(w.w.legal.length, 'swap')} for today`, s: `About ${win5(w.win)}% to about ${win5(w.target)}%`, cap: 'See the lineup', act: 'go', d: { to: 'lineup' } }) : l3({ b: 'This week is planned', s: `${Cap(odds(w.win))} to win, give or take ${GIVE}` });
}
function viewTeam(strapOnly) {
  const l = LG[S.league], sh = shape(l), W = stageW(), dyn = l.type === 'dynasty', has = l.id === FFCC.outlook.league; if (strapOnly) return { l3: teamStrap(l, sh) };
  const stage = `<section class="stage team" data-l="${col(l.id)}" data-pen-host><div class="turf"></div>${strip(l.id, `${l.record}, ${nth(l.place)} of ${l.of}`)}<h1 aria-label="${sh.title}">${fitBlock(sh.title, W, { sizes: wide() ? [68, 62, 56] : short() ? [38, 34, 30] : [46, 42, 38, 34, 30], lines: 2, min: 64 })}</h1>${board4(l, sh)}</section>`;
  const none = `<div class="band alt" data-l="${col(l.id)}"><h2>No picks, no plan</h2><p class="lead">This is a redraft league. Rosters reset in August, so only this season counts.</p></div>`;
  return { league: l.id, l3: teamStrap(l, sh), html: split('teamv', stage, dyn ? `${has ? planHtml(l) : ''}${awayHtml(l)}${picksHtml(l)}${standHtml(l)}` : `${awayHtml(l)}${none}${standHtml(l)}`) };
}
VIEW.team = {
  html: viewTeam,
  act: {
    all: () => { S.all = !S.all; render({ pen: false }); },
    plan: (el) => { S.plan3 = +el.dataset.v; render({ pen: false }); },
    'plan-set': () => { S.done.plan = FFCC.outlook.plans[S.plan3].name; render({ pen: false }); toast(`Plan set: ${S.done.plan.toLowerCase()}. You can change it at any time.`); },
    'plan-undo': () => { delete S.done.plan; render({ pen: false }); },
  },
};
