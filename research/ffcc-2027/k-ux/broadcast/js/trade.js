/* ---------- Trade: the front line ----------
   Two teams push against each other on four lines. White is your ground, dark is hers, and the hatched strip between them
   is the range: the middle half of what could be true. What you add and what you care about move the verdict.
   Widths: how far experts disagree on a price (14.5%, REAL) and how much of their value players of that age kept after two
   years (REAL, 2020 to 2026). The points range is ASSUMED. The middle values follow the sample's own rules. */
const TX = window.FFCC_TRADE, OFFERS = Object.values(TX.sets), TR = { set: 0, step: 2, w: 60, open: '' }, her = T.partner.manager;
const ADD = [['Nothing', 0], ['3rd', TX.third], ['2nd', TX.second], ['1st', TX.first]];
const KEEPS = (p) => (p.pos === 'RB' ? (p.age < 24 ? 0.85 : p.age < 26 ? 0.6 : 0.3) : 0.8);
const LATER_HALF = (p) => (p.pos === 'RB' ? (p.age < 24 ? 0.34 : p.age < 26 ? 0.26 : 0.15) : 0.22), PRICE_HALF = 0.145 * 0.67;
const root = (a) => Math.sqrt(sum(a, (x) => x * x));
function deal(set = TR.set, step = TR.step) {
  const o = OFFERS[set], w = TR.w / 100, give = o.give.map((id) => PL[id]), get = PL[getP], pick = ADD[step][1];
  const you = { market: get.sf - sum(give, (p) => p.sf) - pick, points: o.me, title: o.me * 1.1, future: get.sf * 0.8 - sum(give, (p) => p.sf * KEEPS(p)) - pick * 0.9 };
  const them = { market: -you.market, points: o.them, title: o.them * 1.1, future: -you.future };
  const half = { market: PRICE_HALF * root([get.sf, ...give.map((p) => p.sf), pick]), points: 1.5, title: 1.65, future: root([get.sf * 0.22, ...give.map((p) => p.sf * LATER_HALF(p)), pick * 0.4]) };
  const now = w * you.title, later = (1 - w) * you.future / 900, v = now + later, over = you.market < -half.market;
  return { o, give, get, pick, you, them, half, now, later, v, over, level: over ? -1 : v >= 2 ? 2 : v >= 1 ? 1 : 0 };
}
const sg = (x) => (x > 0 ? '+' : x < 0 ? '\u2212' : '') + Math.abs(x).toLocaleString('en-US');
const rng = (d, r, u) => `${sg(Math.round((d - r) / u) * u)} to ${sg(Math.round((d + r) / u) * u)}`;
const TAPE = [
  ['market', 'Price today', 100, 8000, () => `What experts say both sides are worth now. The strip is how far they disagree. Whatever you gain here, ${her} gives up.`],
  ['points', 'Points a week', 0.5, 9, () => 'The best lineup before and after. Both teams can gain, because each one fixes a weaker spot.'],
  ['title', 'Title chance, %', 0.5, 10, () => 'Worked out from the points. A change this small disappears in one season of ordinary luck.'],
  ['future', 'Value in two years', 100, 10000, () => 'The widest guess of the four. In real prices since 2020, receivers of 25 kept about half their value after two years, backs of 26 about a fifth.'],
];
function tradeWords(d) {
  const late = d.later > d.now, longer = d.you.future / 900 > d.you.title;
  if (d.level < 0) return ['Walk away', `About ${(Math.round(-d.you.market / 100) * 100).toLocaleString('en-US')} more than the market asks.`, 'market'];
  if (d.level === 2) return ['Make this offer', late ? 'About even this season, clearly yours later.' : 'It helps this season and the price is fair.', late ? 'future' : 'title'];
  if (d.level === 1) return ['Worth asking', late ? 'A coin flip this season. The gain comes later.' : 'Most of the gain comes this season.', late ? 'future' : 'title'];
  return ['Not worth it', longer ? 'This season it changes next to nothing.' : 'You would give up too much later.', longer ? 'title' : 'future'];
}
const grow = (k) => (k === 'market' ? 0.3 : k === 'future' ? 1 - TR.w / 100 : TR.w / 100);
const lim = (x, a, b) => Math.min(b, Math.max(a, x));
function tapeRows(d, key, only) {
  return TAPE.filter(([k]) => !only || only.includes(k)).map(([k, name, u, scale, why]) => {
    const both = k === 'points' || k === 'title', lean = both ? (d.you[k] - d.them[k]) / 2 : d.you[k], x = lim(50 + 100 * lean / scale, 8, 90), r = 100 * d.half[k] / scale, open = TR.open === k && !only;
    const inner = `<span class="tp-n"><b ${k === key ? 'data-pen="loop" data-pen-x="9" data-pen-y="5"' : ''}><span class="sr">You: </span>${rng(d.you[k], d.half[k], u)}</b><span>${name}</span><b><span class="sr">${her}: </span>${rng(d.them[k], d.half[k], u)}</b></span><span class="tp-b" aria-hidden="true" style="--x:${x.toFixed(1)}%;--a:${lim(x - r, 2, 96).toFixed(1)}%;--b:${lim(x + r, 4, 98).toFixed(1)}%"><i class="w"></i><i class="z"></i><i class="m"></i></span>`;
    return `<li class="tp" data-row="${k}" style="--g:${grow(k).toFixed(2)}">${only ? inner : `<button data-act="why" data-id="${k}" data-k="tp-${k}" aria-expanded="${open}">${inner}</button>${open ? `<p class="tp-w">${why()}</p>` : ''}`}</li>`;
  }).join('');
}
const stepWord = (i) => { const d = deal(TR.set, i); return d.over ? 'Too much' : i === 0 ? 'Open' : i === 2 ? 'Settle' : i === 3 ? 'Last stop' : 'Then'; };
const mixText = () => (TR.w >= 90 ? 'You want only this season' : TR.w > 55 ? 'You lean this season' : TR.w >= 45 ? 'Both count the same' : TR.w > 10 ? 'You lean later' : 'You want only later');
function flipLine(d) { const f = d.you.future / 900, t = d.you.title, w = (1 - f) / (t - f); return w > 0.02 && w < 0.98 && !d.over ? 1 - w : null; }
function tradeStrap(d) {
  if (d.level < 0) return l3({ b: 'Stop before this pick', s: 'Go back to what the market asks', cap: `Back to the ${ADD[2][0]}`, act: 'step', d: { i: 2 } });
  if (!d.level) return l3({ b: `Keep ${d.give.length > 1 ? 'them' : names(d.give[0].name)[1]}`, s: 'Or tell us you care about other years', quiet: 'Copy it anyway', qact: 'copy-trade' });
  return S.done.trade ? l3({ b: 'Offer copied', s: 'Send it in Sleeper. We never send anything', quiet: 'Copy again', qact: 'copy-trade' }) : l3({ b: TR.step === 0 ? 'A fair way to open' : `Open straight up`, s: TR.step === 0 ? `You can still add up to a ${ADD[2][0]}` : `Add the ${ADD[TR.step][0]} only if ${her} asks`, cap: 'Copy this offer', act: 'copy-trade' });
}
const offerText = (d) => `Hi ${her}, would you trade ${d.get.name} for ${listOf([...d.give.map((p) => p.name), ...(d.pick ? [`my 2028 ${ADD[TR.step][0]}`] : [])])}? You are thin at running back and I am thin at receiver.`;
function viewTrade(strapOnly) {
  const d = deal(); if (strapOnly) return { l3: tradeStrap(d) };
  const l = LG[T.league], W = stageW(), cw = Math.floor((W - 4) / 2) - 24, [t, s, key] = tradeWords(d), f = flipLine(d), two = d.give.length > 1, big = wide() ? 48 : 40;
  const who = (p) => `${Cap(POS_WORD[p.pos])}, ${Math.floor(p.age)}`;
  const stage = `<section class="stage trade" data-l="${col(l.id)}" data-pen-host><div class="turf"></div>${strip(l.id, S.moment === 'gameday' ? 'Deadline in 9 days' : 'Before the rookie draft')}
    <h1 id="tr-h" aria-label="${t}">${fitLine(t, W, wide() ? 70 : short() ? 50 : 60, { max: 140 })}</h1><p id="tr-s" class="tr-s">${s}</p>
    <div class="plates"><div class="plate you"><p>You get</p><div class="pn">${fitLine(names(d.get.name)[1], cw, big)}</div><p>${names(d.get.name)[0]}. ${who(d.get)}<br>${d.get.ppg.toFixed(0)} points a game</p></div>
      <div class="plate them"><button class="swap-p" data-act="offer" data-k="offer" aria-label="Offer another player">${icon('swap', 20)}Swap</button><p>${her} gets</p><div class="pn">${two ? d.give.map((p) => fitLine(names(p.name)[1], cw, big * 0.62)).join('') : fitLine(names(d.give[0].name)[1], cw, big)}</div><p>${two ? 'Two running backs' : `${names(d.give[0].name)[0]}. ${who(d.give[0])}`}<br>${d.pick ? `<b>and your 2028 ${ADD[TR.step][0]}</b>` : 'and no pick'}</p></div></div>
    <div class="ctl"><div><p class="lab" id="add-l">Add a 2028 pick</p><div class="ladder" role="group" aria-labelledby="add-l">${ADD.map(([n], i) => `<button data-act="step" data-i="${i}" data-k="st-${i}" aria-pressed="${i === TR.step}"><span>${stepWord(i)}</span><b>${n}</b></button>`).join('')}${(() => { const k = ADD.findIndex((_, i) => deal(TR.set, i).over); return k > 0 ? `<i class="stop" style="left:${25 * k}%"></i>` : ''; })()}</div>
    </div><div><p class="lab two"><span aria-hidden="true">This season</span><label for="care"><span class="sr">What you care about: </span><b id="tr-mix">${mixText()}</b></label><span aria-hidden="true">Later years</span></p>
    <div class="care">${Array.from({ length: 11 }, (_, k) => `<u style="--k:${k}"></u>`).join('')}<i class="fl ${f > 0.22 ? '' : 'tight'}" id="fl" ${f === null ? 'hidden' : ''} style="--f:${(f || 0).toFixed(3)}"><span aria-hidden="true">not worth it</span></i><input id="care" type="range" min="0" max="100" step="5" value="${100 - TR.w}" data-k="care" aria-valuetext="${mixText()}"></div></div></div>
    <div class="tape-h" aria-hidden="true"><span>You</span><span>${her}</span></div><ul class="tape">${tapeRows(d, key)}</ul></section>`;
  const n = l.of, mv = [['Your running backs', d.o.myRB], ['Your receivers', d.o.myWR], [`${her}'s running backs`, d.o.theirRB], [`${her}'s receivers`, d.o.theirWR]];
  const at = (r) => `${(100 * (n - r) / (n - 1)).toFixed(1)}%`;
  const detail = `<div class="band" data-l="${col(l.id)}"><h2>Both teams, before and after</h2><p class="lead">Rank in the league. Further right is better.</p><ul class="mv">${mv.map(([a, [x, y]]) => `<li><span>${a}</span><b>${x === y ? `Still ${nth(x)}` : `${nth(x)} to ${nth(y)}`}</b><span class="mv-t" aria-hidden="true"><i class="ln" style="left:${at(Math.max(x, y))};right:calc(100% - ${at(Math.min(x, y))})"></i><i class="fr" style="left:${at(x)}"></i><i class="to" style="left:${at(y)}"></i></span></li>`).join('')}</ul>
      <p class="note"><b>Cuts.</b> ${d.o.theirCut.length ? `${her} is full, so she has to drop someone: ${listOf(d.o.theirCut)} by our count. You get an open spot.` : 'None. It is one player for one, and both rosters are full.'}</p></div>
    <div class="band alt" data-l="${col(l.id)}"><h2>How far to go</h2><table class="far"><thead><tr><th scope="col">You add</th><th scope="col">Against the market</th><th scope="col"></th></tr></thead><tbody>${ADD.map(([a], i) => { const q = deal(TR.set, i); return `<tr class="${i === TR.step ? 'on' : ''}"><th scope="row">${i ? `2028 ${a}` : 'Nothing'}</th><td>${rng(q.you.market, q.half.market, 100)}</td><td>${stepWord(i)}</td></tr>`; }).join('')}</tbody></table>
      <p class="note">You are 8-2, so your own picks come late in each round. A 1st is worth about ${words[Math.round(TX.first / TX.second)]} 2nds. Real accepted trades are rarely even: one side was typically worth 1.6 times the other.</p></div>
    <div class="band" data-l="${col(l.id)}"><h2>What to send</h2><blockquote>${h(offerText(d))}</blockquote><p class="note"><b>What we cannot see.</b> Sleeper never shows offers ${her} turned down. We can say what the trade does for her roster. We cannot say how likely she is to take it, so we do not.</p>
      <p class="note">Each strip holds the middle half of what could be true: one time in four it ends better than the strip, one time in four worse.</p></div>`;
  return { league: l.id, l3: tradeStrap(d), html: split('tradev', stage, detail) };
}
/** While the slider moves only the verdict, the weights and the lower third change. */
function tradeLive() {
  const d = deal(), [t, s, key] = tradeWords(d), hh = $('#tr-h');
  if (hh.getAttribute('aria-label') !== t) { hh.setAttribute('aria-label', t); hh.innerHTML = fitLine(t, stageW(), wide() ? 70 : short() ? 50 : 60, { max: 140 }); S.done.trade = false; say(`${t}. ${s}`); }
  $('#tr-s').textContent = s; $('#tr-mix').textContent = mixText(); $('#care').setAttribute('aria-valuetext', mixText());
  for (const li of viewEl.querySelectorAll('.tape .tp')) { li.style.setProperty('--g', grow(li.dataset.row).toFixed(2)); const b = $('.tp-n b', li); li.dataset.row === key ? Object.assign(b.dataset, { pen: 'loop', penX: 9, penY: 5 }) : delete b.dataset.pen; }
  strapEl.innerHTML = tradeStrap(d).replace('l3 in', 'l3'); pens(false);
}
VIEW.trade = {
  html: viewTrade,
  input: (el) => { if (el.id === 'care') { TR.w = 100 - +el.value; tradeLive(); } },
  act: {
    step: (el) => { TR.step = +el.dataset.i; S.done.trade = false; render(); say(tradeWords(deal())[0]); },
    offer: () => { TR.set = (TR.set + 1) % OFFERS.length; S.done.trade = false; render(); say(`${listOf(deal().give.map((p) => p.name))}. ${tradeWords(deal())[0]}`); },
    why: (el) => { TR.open = TR.open === el.dataset.id ? '' : el.dataset.id; render({ pen: false }); },
    'copy-trade': () => { copy(offerText(deal())); S.done.trade = true; renderStrap(); renderDesk(); toast('Offer copied. Nothing was sent to anyone.'); },
  },
};
