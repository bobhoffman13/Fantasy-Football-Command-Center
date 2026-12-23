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
const stand = (r) => (r.taxi ? 'Taxi' : r.status === 'Out' ? 'Out' : r.status === 'Bye' ? 'Bye' : num(PL[r.id].ppg) ? Math.round(PL[r.id].ppg) : 'New');
function plate(r, tier, cw, twins) {
  const p = PL[r.id], old = p.age >= PEAK[p.pos], nm = twins.has(last(r.id)) ? tag(r.id) : last(r.id);
  return `<li class="pt t${tier}"><button data-act="player" data-id="${r.id}" data-k="pt-${r.id}" aria-label="${h(p.name)}, ${POS_WORD[p.pos]}, ${nth(p.posRank)} at his position, ${num(p.ppg) ? `${Math.round(p.ppg)} points a game` : 'no games yet'}, age ${Math.floor(p.age)}${old ? ', past the usual peak' : ''}${r.taxi ? ', taxi squad' : r.status ? `, ${r.status}` : ''}">${fitLine(nm, cw - 14, 17, { max: 100, min: 65, step: 5 })}<span>${stand(r)}${r.status === 'Questionable' ? ' Q' : ''}<i class="${old ? 'old' : ''}">${Math.floor(p.age)}</i></span></button></li>`;
}
function board4(l, sh) {
  const n = l.of, cw = (stageW() + 2 * edge()) / 4 - 8, bands = [[0, n], [n, 2 * n], [2 * n, 3 * n], [3 * n, 999]], by = {};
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
/** The direction depends on one thing only he can answer: how many seasons count. We show both answers and what we can see of each year. */
function planHtml(l) {
  const o = FFCC.outlook, c = o.choices.find((x) => x.seasons === S.seasons);
  return `<div class="band" id="plan" data-l="${col(l.id)}"><h2>${h(o.question)}</h2><p class="lead">${nth(o.rank)} of ${o.of} in strength. Your answer decides the direction.</p>
    <div class="ways" role="group" aria-label="Seasons that count">${o.choices.map((x) => `<button class="way" data-act="seasons" data-v="${x.seasons}" data-k="yr-${x.seasons}" aria-pressed="${x === c}"><b>${x.seasons}</b><span><b>${h(x.name)}</b>${h(x.do)}</span></button>`).join('')}</div>
    ${(c ? [c] : o.choices).map((x) => `<p class="way-t"><b>${h(x.name)}.</b> ${h(x.why)} ${h(x.cost)}</p>`).join('')}
    <h3 class="sight-h">How far we can see</h3><ol class="sight">${o.sight.map((x, i) => `<li class="s${i}"><i aria-hidden="true"></i><div><b>${h(x.when)}, ${h(x.how)}</b><span>${h(x.text)}</span></div></li>`).join('')}</ol>
    <p class="note">${h(o.coin)} ${h(o.note)}</p></div>`;
}
function standHtml(l, alt) {
  const at = l.standings.findIndex((s) => s.me), near = l.standings.map((s, i) => [s, i]);
  return `<div class="band ${alt ? 'alt' : ''}" data-l="${col(l.id)}"><h2>${at === 0 ? 'You lead the league' : at < l.playoffSpots ? 'You are in the playoff places' : 'You are outside the playoff places'}</h2><table class="stand"><thead><tr><th scope="col">Team</th><th scope="col">Record</th><th scope="col">Points</th></tr></thead><tbody>${near.map(([s, i]) => `<tr class="${s.me ? 'me' : ''} ${i === l.playoffSpots - 1 ? 'cutoff' : ''}"><th scope="row"><span>${i + 1}</span>${h(s.name)}</th><td>${s.w}-${s.l}</td><td>${Math.round(s.pf).toLocaleString('en-US')}</td></tr>`).join('')}</tbody></table><p class="note">The line is under ${nth(l.playoffSpots)} place, the last playoff spot. Your playoff chance is ${odds(l.playoffPct)}${roughly(l.playoffPct)}.</p></div>`;
}
function teamStrap(l, sh) {
  const st = lineupState(l), k = sh.worst.k, day = S.moment === 'gameday', c = FFCC.outlook.choices.find((x) => x.seasons === S.seasons);
  if (day && st.left) return setStrap(toSet(), { cap: 'Open the list', act: 'go', d: { to: 'set' } });
  if (l.id === FFCC.outlook.league && !(day && st.open)) return c ? l3({ b: `${Cap(words[c.seasons])} seasons: ${c.name.toLowerCase()}`, s: 'Trades and picks follow that', quiet: 'Change', qact: 'plan-see' }) : l3({ b: 'How many seasons count?', s: 'Three and five need different plans', cap: 'Compare the two', act: 'plan-see' });
  if (l.id === T.league) return l3({ b: 'One offer helps here', s: `${POS_PLURAL[T.rank.pos]} from ${nth(T.rank.before)} to about ${nth(T.rank.after)}`, cap: 'See the trade', act: 'go', d: { to: 'trade' } });
  if (!day && l.id === D.league) return l3({ b: `Your weak spot is ${POS_WORD[k]}`, s: 'The rookie draft is on', cap: 'Open the draft', act: 'go', d: { to: 'draft' } });
  if (!day) return l3({ b: 'Nothing to do until August', s: 'This league drafts from scratch' });
  return st.open ? l3({ b: st.hole ? 'A starter is out' : `First, ${plural(st.w.legal.length, 'swap')} for today`, s: `${plus(st.gain)} in your chance to win`, cap: 'See the lineup', act: 'go', d: { to: 'lineup' } }) : l3({ b: 'This week is set', s: `${Cap(odds(st.win))} to win${roughly(st.win)}` });
}
function viewTeam(strapOnly) {
  const l = LG[S.league], sh = shape(l), W = stageW(), dyn = l.type === 'dynasty', has = l.id === FFCC.outlook.league; if (strapOnly) return { l3: teamStrap(l, sh) };
  const stage = `<section class="stage team" data-l="${col(l.id)}" data-pen-host><div class="turf"></div>${strip(l.id, `${l.record}, ${nth(l.place)}`)}<h1 aria-label="${sh.title}">${fitBlock(sh.title, W, { sizes: wide() ? [68, 62, 56] : short() ? [38, 34, 30] : [46, 42, 38, 34, 30], lines: 2, min: 64 })}</h1>${board4(l, sh)}</section>`;
  const none = `<div class="band alt" data-l="${col(l.id)}"><h2>No picks, no plan</h2><p class="lead">This is a redraft league. Rosters reset in August, so only this season counts.</p></div>`;
  return { league: l.id, l3: teamStrap(l, sh), html: split('teamv', stage, dyn ? `${has ? planHtml(l) : ''}${awayHtml(l)}${picksHtml(l)}${standHtml(l)}` : `${awayHtml(l)}${none}${standHtml(l)}`) };
}
VIEW.team = {
  html: viewTeam,
  act: {
    all: () => { S.all = !S.all; render({ pen: false }); },
    seasons: (el) => { const v = +el.dataset.v; S.seasons = S.seasons === v ? 0 : v; render({ pen: false }); say(S.seasons ? `${words[v]} seasons count.` : 'Open again.'); },
    'plan-see': () => { fillDetail(); $('#plan')?.scrollIntoView({ block: 'start', behavior: still() ? 'auto' : 'smooth' }); },
  },
};
