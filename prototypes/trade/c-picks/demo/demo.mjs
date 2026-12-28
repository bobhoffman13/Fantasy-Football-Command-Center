// Demonstration page for positions.mjs. Invented data only; nothing is fetched except the local parameter file; nothing is sent anywhere.
import { positionPicks, valuePositions } from '../positions.mjs';
import { readMarket, UTILITY } from '../valuation.mjs';
import { ME, SHORT, MOMENTS, MARKET_ROWS } from './demo-data.mjs';

const params = await (await fetch('../../shared/params/picks.json')).json(); // a local file of this repository, same folder tree
const market = readMarket(MARKET_ROWS, { n: 12 });
const state = { moment: 'week6', rule: 'assumed', mode: 'middle', factors: { ...UTILITY.value } };
const $ = (id) => document.getElementById(id), nf = (x) => (x === null || x === undefined ? 'none' : Math.round(x).toLocaleString('en-US'));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const slotText = (p) => `${p.round}.${String(p.pickInRound).padStart(2, '0')}`, at = (r, v) => `${r}.${String(v).padStart(2, '0')}`;

const BADGE = { confirmed: 'Confirmed', configured: 'Configured', projected: 'Projected', unknown: 'Unknown' };
const MEANING = { confirmed: 'Sleeper itself lists this slot.', configured: 'From a note you entered.', projected: 'Worked out from results.', unknown: 'Nothing to base a slot on.' };

function compute() {
  const m = MOMENTS[state.moment], config = { ...m.input.config, teamNames: SHORT };
  if (state.rule !== 'assumed') config.orderRule = state.rule;
  const out = positionPicks({ ...m.input, params, config });
  return valuePositions(out, { market, mode: state.mode, utility: state.factors });
}

function segment(id, items, current, onPick) {
  const box = $(id); box.replaceChildren();
  for (const [value, label] of items) {
    const b = el('button', 'seg', label); b.type = 'button'; b.setAttribute('aria-pressed', String(value === current));
    b.addEventListener('click', () => { onPick(value); render(); }); box.append(b);
  }
}

function slotLine(p) {
  if (p.status === 'unknown') return 'Slot: unknown';
  if (p.pickInRound) return `Slot ${slotText(p)} (overall ${p.overall})`;
  const [lo, hi] = p.range; return `Most likely ${at(p.round, p.mostLikely)}, range ${at(p.round, lo)} to ${at(p.round, hi)}`;
}
function role(p) {
  if (p.holderContradiction) return 'Holder unclear: the trade rows disagree';
  if (p.tradedBack) return 'Own pick, traded away and back';
  if (p.origRosterId === ME && p.holderRosterId === ME) return 'Own pick, still mine';
  if (p.holderRosterId === ME) return `Held from ${SHORT[p.origRosterId]} (their results decide the slot)`;
  return `Own pick, owed to ${SHORT[p.holderRosterId]}`;
}
function value(label, number, note, cls = '') {
  const d = el('div', `val ${cls}`); d.append(el('div', 'val-label', label), el('div', 'val-num', number)); if (note) d.append(el('div', 'val-note', note)); return d;
}

function card(p) {
  const c = el('article', `card s-${p.status}`); c.id = `pick-${p.key.replaceAll('|', '-')}`;
  const head = el('div', 'card-head'), h = el('h3', null, `${p.season} round ${p.round}`);
  const badge = el('span', `badge b-${p.status}`, BADGE[p.status]); badge.title = MEANING[p.status];
  head.append(h, badge); c.append(head, el('p', 'role', role(p)), el('p', 'slot', slotLine(p)));
  if (p.flags.commissionerCanStillChange && p.status === 'confirmed') c.append(el('p', 'flag', 'The commissioner can still change this slot until the draft starts.'));
  if (p.flags.conflict) c.append(el('p', 'flag warn', `Conflict: Sleeper says slot ${p.flags.conflict.confirmedSlot}, your note says slot ${p.flags.conflict.configuredSlot}. Sleeper is used.`));
  if (p.flags.tied) c.append(el('p', 'flag', 'Level on every tie-break: the commissioner decides.'));
  if (p.status === 'configured' && p.projection) c.append(el('p', 'flag', `Without your note the results say ${at(p.round, p.projection.mostLikely)} (${at(p.round, p.projection.range[0])} to ${at(p.round, p.projection.range[1])}).`));
  if (p.status === 'projected' && p.flags.orderRuleAssumed) c.append(el('p', 'flag', 'The order rule is assumed, not confirmed: weaker.'));
  c.append(el('p', 'why', p.why));
  const v = p.values;
  if (v.status === 'ok') {
    const g = el('div', 'vals');
    g.append(value('Projected worth (B)', nf(v.B), v.unknownFallback ? 'average of the price tiers, slot unknown' : 'main figure', 'main'),
      value('Generic market price (A)', nf(v.A), 'plain "1st" row'),
      value('Negotiation range (D)', `${nf(v.negotiation.low)} to ${nf(v.negotiation.high)}`, `D itself ${nf(v.D)}`),
      value('Blend (C), experimental', nf(v.C), 'experimental comparison', 'exp'),
      value(`Personal (${v.personalMode}), experimental`, nf(v.personal), `D x ${v.personalFactor}, a judgement`, 'exp'));
    c.append(g);
    if (v.note) c.append(el('p', 'flag', v.note));
  } else c.append(el('p', 'flag', v.note));
  const d = el('details'), s = el('summary', null, 'Show inputs'), pre = el('pre', null, JSON.stringify({ status: p.status, slot: p.slot, range: p.range, mostLikely: p.mostLikely, flags: p.flags, inputs: p.inputs }, null, 1));
  d.append(s, pre); c.append(d);
  return c;
}

function render() {
  const m = MOMENTS[state.moment];
  segment('moment', Object.entries(MOMENTS).map(([k, x]) => [k, x.label]), state.moment, (v) => { state.moment = v; });
  segment('rule', [['assumed', 'Not told yet'], ['standings', 'Standings'], ['potentialPoints', 'Max PF']], state.rule, (v) => { state.rule = v; });
  segment('mode', [['contend', 'Contend'], ['middle', 'Middle'], ['build', 'Build']], state.mode, (v) => { state.mode = v; });
  $('blurb').textContent = m.blurb;
  const out = compute(), mine = out.picks.filter((p) => p.holderRosterId === ME || p.origRosterId === ME || (p.holderContradiction && p.origRosterId === ME));
  const info = out.order;
  $('basis').textContent = `Order rule: ${info.orderRule === 'potentialPoints' ? 'Max PF' : 'standings'} (${info.orderRuleSource === 'assumed' ? 'assumed by default, nobody confirmed it' : 'told to us'}). Playoff teams: ${info.playoffOrder === 'finish' ? 'by playoff finish' : 'by record'} (${info.playoffOrderSource}), bracket ${info.bracketUsed ? 'known' : 'not known'}. Rookie rounds: ${out.seasonInfo[out.nextDraft].draftType} (${out.seasonInfo[out.nextDraft].draftTypeFrom}), ${out.seasonInfo[out.nextDraft].rounds} rounds (${out.seasonInfo[out.nextDraft].roundsFrom}).`;
  const ex = []; const first = (f) => mine.find(f);
  const add = (label, p) => p && ex.push([label, p]);
  add('A pick held from another team: its slot follows the team it came from', first((p) => p.traded && p.holderRosterId === ME));
  add('A note you entered (commissioner override)', first((p) => p.status === 'configured'));
  add('A conflict between Sleeper and your note', first((p) => p.flags.conflict));
  add('A pick with no known position', first((p) => p.status === 'unknown'));
  const list = $('examples'); list.replaceChildren();
  for (const [label, p] of ex) { const li = el('li'), a = el('a', null, `${label}: ${p.season} round ${p.round}`); a.href = `#pick-${p.key.replaceAll('|', '-')}`; li.append(a); list.append(li); }
  const box = $('cards'); box.replaceChildren();
  for (const s of out.seasons) {
    const part = mine.filter((p) => p.season === s); if (!part.length) continue;
    const sec = el('section', 'season'); sec.append(el('h2', null, `${s} draft`));
    for (const p of part) sec.append(card(p));
    box.append(sec);
  }
  $('issues').textContent = out.issues.length ? `Notes on the data: ${out.issues.join(' ')}` : '';
}
for (const [id, key] of [['f-contend', 'contend'], ['f-build', 'build']]) $(id).addEventListener('input', (e) => { const v = Number(e.target.value); if (v > 0 && v < 3) { state.factors[key] = v; render(); } });
render();
