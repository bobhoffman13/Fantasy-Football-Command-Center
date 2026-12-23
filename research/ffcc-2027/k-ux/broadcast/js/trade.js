/* ---------- Trade: the front line ----------
   One verdict from the one shared rule: what a weekly point costs in next year's value, against the most he wants to pay for it.
   The ladder holds the trade desk's three offers: where to open, where to settle, where to stop. White is your ground, dark is theirs.
   A hatched strip is a range we can back up: how far experts differ on such a package (the desk prints 44%), and the part of a
   promised gain that usually does not arrive. Where we know no range, the number says "about" and has no strip. */
const TR = { step: 'target', limit: V.limit, open: '' }, TOP = 800;
/** How far single experts differ on each package, as a share of its price. From the trade desk (d-trades/trades.mjs, `rel` of negotiate) for this
    very trade; the shared data does not carry it yet. */
const EXPERTS = { open: 0.44, target: 0.4, stop: 0.4 };
const LADDER = [['open', 'Open'], ['target', 'Settle'], ['stop', 'Stop']].filter(([k]) => T.steps[k]);
const offer = () => T.steps[TR.step], shortAsset = (a) => (a.pick ? a.pick : last(a.id));
const tens = (x) => Math.round(x / 10) * 10, hundreds = (x) => Math.round(x / 100) * 100;
const about = (x, d = SMALL) => (Math.abs(x) < d ? 'about the same' : `about ${signed(Math.abs(x) < 50 ? Math.round(x) : tens(x), 0)}`), rng = (a, b) => `${signed(hundreds(a), 0)} to ${signed(hundreds(b), 0)}`;
const price = (a) => (a.pick ? a.value : PL[a.id].sf), spread = (o) => EXPERTS[TR.step] * (sum(o.give, price) + sum(o.get, price)) / 2;
const TAPE = [
  ['price', 'Price today', 2400, (o) => [o.you.price - spread(o), o.you.price, o.you.price + spread(o)], (o) => [rng(o.you.price - spread(o), o.you.price + spread(o)), rng(o.them.price - spread(o), o.them.price + spread(o))], () => `Single experts differ by about ${Math.round(100 * EXPERTS[TR.step])}% on a package like this. The strip is that wide. What one side gives up in price, the other gets.`],
  ['points', 'Points a week', 13, (o) => [o.you.arrives, o.you.arrives, o.you.points], (o) => [about(o.you.points), about(o.them.points)], (o) => `On paper ${o.you.points} more for you. Of such gains about ${Math.round(100 * o.you.arrives / o.you.points)}% arrive; the hatched end is the part that may not.`],
  ['later', 'Value next year', 2400, (o) => [o.you.later, o.you.later, o.you.later], (o) => [about(o.you.later), about(o.them.later)], (o) => `That is ${(100 * Math.abs(o.you.later) / LG[T.league].rosterValue).toFixed(0)}% of your roster's value. How far off a single case will be, nobody has measured.`],
];
const lim = (x, a, b) => Math.min(b, Math.max(a, x));
function tapeRows(o, key, only) {
  return TAPE.filter(([k]) => !only || only.includes(k)).map(([k, name, scale, at, text, why]) => {
    const [a, x, b] = at(o).map((v) => lim(50 + 100 * v / scale, 3, 97)), [y, t] = text(o), open = TR.open === k && !only;
    const inner = `<span class="tp-n"><b ${k === key ? 'data-pen="loop" data-pen-x="9" data-pen-y="5"' : ''}><span class="sr">You: </span>${y}</b><span>${name}</span><b><span class="sr">${they}: </span>${t}</b></span><span class="tp-b" aria-hidden="true" style="--x:${x.toFixed(1)}%;--a:${a.toFixed(1)}%;--b:${b.toFixed(1)}%"><i class="w"></i><i class="z"></i><i class="m"></i></span>`;
    return `<li class="tp">${only ? inner : `<button data-act="why" data-id="${k}" data-k="tp-${k}" aria-expanded="${open}">${inner}</button>${open ? `<p class="tp-w">${why(o)}</p>` : ''}`}</li>`;
  }).join('');
}
const verdictNow = () => wordAt(offer(), TR.limit);
function verdictSay() {
  const o = offer(), c = tens(costOf(o)), w = verdictNow();
  return w === 'Offer it' ? `A weekly point costs you about ${c} of next year's value. You would pay up to ${TR.limit}.` : w === 'Leave it' ? `A weekly point costs about ${c} of next year's value. Your limit is ${TR.limit}.` : `A weekly point costs about ${c}, close to your limit of ${TR.limit}.`;
}
const giveText = (o, own = 'my') => listOf(o.give.map((a) => assetName(a, own)));
const offerText = (o = T.steps.open) => `Hi ${they}, would you trade ${full(getP)} for ${giveText(o)}? You are building for next year, and I am trying to win this one.`;
const extra = () => T.steps.target.give.filter((a) => !T.steps.open.give.some((b) => b.pick === a.pick && b.id === a.id));
function tradeStrap() {
  const w = verdictNow(), first = listOf(T.steps.open.give.map((a) => (a.pick ? `the ${a.pick}` : last(a.id)))), more = listOf(extra().map((a) => (a.pick ? `the ${a.pick}` : last(a.id))));
  if (w === 'Leave it') return l3({ b: w, s: 'It costs more than your limit', quiet: 'Copy it anyway', qact: 'copy-trade' });
  if (w !== 'Offer it') return l3({ b: w, s: 'We would not push it either way', quiet: 'Copy it anyway', qact: 'copy-trade' });
  return S.done.trade ? l3({ b: 'Now send it in Sleeper', s: 'We never send anything for you', quiet: 'Copy again', qact: 'copy-trade' }) : l3({ b: `Open with ${first} alone`, s: more ? `Add ${more} only if they ask` : 'It is a fair way to open', cap: 'Copy the opener', act: 'copy-trade' });
}
const headSize = () => (wide() ? 76 : short() ? 52 : 64);
function viewTrade(strapOnly) {
  if (strapOnly) return { l3: tradeStrap() };
  const o = offer(), l = LG[T.league], W = stageW(), cw = Math.floor((W - 4) / 2) - 24, w = verdictNow(), g = PL[getP], two = o.give.length > 1, big = wide() ? 48 : 40, man = o.give.find((a) => a.id), who = (p) => `${Cap(POS_WORD[p.pos])}, ${Math.floor(p.age)}`, f = costOf(o) / 0.75 / TOP;
  const stage = `<section class="stage trade" data-l="${col(l.id)}" data-pen-host><div class="turf"></div>${strip(l.id, S.moment === 'gameday' ? 'deadline in 9 days' : 'before the draft')}
    <h1 id="tr-h" aria-label="${w}">${fitLine(w, W, headSize(), { max: 140 })}</h1><p id="tr-s" class="tr-s">${verdictSay()}</p>
    <div class="plates"><div class="plate you"><p>You get</p><div class="pn">${fitLine(last(getP), cw, big)}</div><p>${names(g.name)[0]}. ${who(g)}<br>${Math.round(g.ppg)} points a game</p></div>
      <div class="plate them"><p>${they} gets</p><div class="pn">${o.give.map((a) => fitLine(shortAsset(a), cw, two ? big * 0.62 : big, { max: 125 })).join('')}</div><p>${man ? `${names(full(man.id))[0]}. ${who(PL[man.id])}<br>and your own pick` : 'Your own first-round pick<br>and nobody from your roster'}</p></div></div>
    <div class="ladder" role="group" aria-label="How far to go">${LADDER.map(([k, name]) => `<button data-act="step" data-id="${k}" data-k="st-${k}" aria-pressed="${k === TR.step}"><b>${name}</b><span>${T.steps[k].give.map(shortAsset).map(h).join(' +<br>')}</span><i>${T.steps[k].says}</i></button>`).join('')}</div>
    <div class="tape-h" aria-hidden="true"><span>You</span><span>${they}</span></div><ul class="tape">${tapeRows(o, 'points')}</ul>
    <div class="ctl"><p class="lab two"><label for="care">A weekly point may cost you <b id="tr-mix">${TR.limit}</b></label></p>
      <div class="care"><i class="fl" id="fl" style="--f:${lim(f, 0.01, 0.99).toFixed(3)}"></i><input id="care" type="range" min="10" max="${TOP}" step="10" value="${TR.limit}" data-k="care" aria-valuetext="${TR.limit} of next year's value"></div>
      <p class="lab two ends"><span>Keep the future</span><span>Win this year</span></p><p class="lab-n" id="fl-n">${flipSay()}</p></div></section>`;
  const r = T.rank, n = r.of, at = (x) => `${(100 * (n - x) / (n - 1)).toFixed(1)}%`, t = T.you.title;
  const detail = `<div class="band" data-l="${col(l.id)}"><h2>Why we would</h2><ul class="why2">${T.why.map((x) => `<li>${h(x)}</li>`).join('')}</ul>
      <ul class="mv"><li><span>Your ${POS_PLURAL[r.pos].toLowerCase()} in the league</span><b>${nth(r.before)} to ${nth(r.after)}</b><span class="mv-t" aria-hidden="true"><i class="ln" style="left:${at(Math.max(r.before, r.after))};right:calc(100% - ${at(Math.min(r.before, r.after))})"></i><i class="fr" style="left:${at(r.before)}"></i><i class="to" style="left:${at(r.after)}"></i></span></li></ul>
      <p class="note">With the settled deal your title chance goes from about ${Math.round(t.before)}% to about ${Math.round(t.after)}%. One season of ordinary luck is worth more than that.</p></div>
    <div class="band alt" data-l="${col(l.id)}"><h2>How far to go</h2><ol class="far">${[...LADDER, ...(T.steps.simple ? [['simple', 'Or instead']] : [])].map(([k, name]) => { const s = T.steps[k]; return `<li class="${k === TR.step ? 'on' : ''}"><b>${name}</b><div><b>${Cap(giveText(s, 'your'))}</b><span>${Cap(about(s.you.points))} points a week, ${about(s.you.later)} next year. For ${they}: ${s.says}.</span></div></li>`; }).join('')}</ol>
      <p class="note">Do not go past the third line. After that your next best deal is better. "Long shot" and the like come from what they gain and lose, not from their answers.</p></div>
    <div class="band" data-l="${col(l.id)}"><h2>What to send</h2><blockquote>${h(offerText())}</blockquote>${extra().length ? `<p class="lead">If they want more: add ${h(listOf(extra().map((a) => assetName(a))))}.</p>` : ''}<p class="note"><b>What we cannot see.</b> ${h(T.unknown[0])}</p></div>`;
  return { league: l.id, l3: tradeStrap(), html: split('tradev', stage, detail) };
}
const flipSay = () => { const c = costOf(offer()); return `From ${tens(c / 0.75)} on we say "Offer it", under ${tens(c / 1.25)} "Leave it".`; };
/** While the slider moves only the verdict and the lower third change. */
function tradeLive() {
  const w = verdictNow(), hh = $('#tr-h');
  if (hh.getAttribute('aria-label') !== w) { hh.setAttribute('aria-label', w); hh.innerHTML = fitLine(w, stageW(), headSize(), { max: 140 }); S.done.trade = false; say(w); }
  $('#tr-s').textContent = verdictSay(); $('#tr-mix').textContent = TR.limit; $('#care').setAttribute('aria-valuetext', `${TR.limit} of next year's value`);
  strapEl.innerHTML = tradeStrap().replace('l3 in', 'l3');
}
VIEW.trade = {
  html: viewTrade,
  input: (el) => { if (el.id === 'care') { TR.limit = +el.value; tradeLive(); } },
  act: {
    step: (el) => { TR.step = el.dataset.id; render(); say(`${giveText(offer(), 'your')}. ${verdictNow()}`); },
    why: (el) => { TR.open = TR.open === el.dataset.id ? '' : el.dataset.id; render({ pen: false }); },
    'copy-trade': async (el) => { const text = verdictNow() === 'Offer it' ? offerText() : offerText(offer()); if (await copy(text, el)) setTimeout(() => { if (verdictNow() !== 'Offer it') return; S.done.trade = true; if (S.view === 'trade') renderStrap(); renderDesk(); }, 1200); },
  },
};
