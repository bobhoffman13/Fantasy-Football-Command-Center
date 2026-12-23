// Says in plain words what a prepared decision is and why. Works without any language model.
// validate() is the gate for text that a language model wrote about the same decision: whatever cannot be traced to the
// decision's own data is rejected, and the plain text is shown. Rejecting too much costs nothing; letting one false claim through does.
//
// Decision (also used in the briefing and in the diary):
//   { id, kind: 'lineup'|'waiver'|'trade'|'draft', league, do: { take: [names], instead: [names], slot, with },
//     by: ISO time, byText, confidence: 'high'|'medium'|'low', facts: [{ of: name|null, what, value }], warnings: [text] }
const set = (s) => new Set(s.split(' '));

// what a fact can be, its unit, and the words that announce it
export const TYPES = {
  projection: { unit: 'points', words: set('projects projected projection projections') },
  gain: { unit: 'points', words: set('gain adds more') },
  chance: { unit: 'percent', words: set('chance') },          // chance that `of` scores more
  gone: { unit: 'percent', words: set('chance gone') },       // chance that `of` is gone at the next pick
  accept: { unit: 'percent', words: set('chance accepts') },  // chance that `of` (a team) accepts
  value: { unit: '', words: set('value') },
  giveValue: { unit: '', words: set('value give') },
  getValue: { unit: '', words: set('value get') },
  rank: { unit: '', words: set('ranked') },
  bid: { unit: '$', words: set('bid') },
  left: { unit: '$', words: set('left have') },          // `left` of the waiver money
  status: { unit: null, words: set('#listed#') },
};
const num = (f) => (typeof f.value === 'number' ? f.value.toLocaleString('en-US', { maximumFractionDigits: 2 }) : f.value);
const show = (f) => { const u = TYPES[f.what].unit; return u === '$' ? `$${num(f)}` : u ? `${num(f)} ${u}` : num(f); };
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

export function explain(d) {
  const f = (what) => d.facts.filter((x) => x.what === what), one = (what, say) => f(what).map(say), { take, instead, slot } = d.do, bid = f('bid')[0];
  const headline = {
    lineup: () => `Start ${list(take)}${instead.length ? ` instead of ${list(instead)}` : ''}${slot ? ` in the ${slot} spot` : ''}.`,
    waiver: () => `${bid ? `Bid ${show(bid)} on` : 'Add'} ${list(take)}${instead.length ? ` and drop ${list(instead)}` : ''}.`,
    trade: () => `Offer ${list(instead)} to ${d.do.with} for ${list(take)}.`,
    draft: () => `Take ${list(take)} now.`,
  }[d.kind]();
  const pair = (what, first, next) => { const x = f(what); return x.length ? [`${first(x[0])}${x.slice(1).map((y) => `, ${next(y)}`).join('')}.`] : []; };
  const why = [
    ...pair('projection', (x) => `${x.of} projects for ${show(x)}`, (x) => `${x.of} for ${num(x)}`),
    ...one('gain', (x) => `That is a gain of ${show(x)}.`),
    ...one('chance', (x) => `The chance that ${x.of} scores more is ${show(x)}.`),
    ...one('status', (x) => `${x.of} is listed as ${x.value}.`),
    ...pair('value', (x) => `${x.of} has a value of ${show(x)}`, (x) => `${x.of} of ${num(x)}`),
    ...(f('giveValue').length && f('getValue').length ? [`You give a value of ${show(f('giveValue')[0])} and get ${show(f('getValue')[0])}.`] : []),
    ...one('accept', (x) => `The chance that ${x.of} accepts is ${show(x)}.`),
    ...one('rank', (x) => `${x.of} is ranked ${show(x)} on your list.`),
    ...one('gone', (x) => `The chance that ${x.of} is gone at your next pick is ${show(x)}.`),
    ...one('left', (x) => `You have ${show(x)} left.`),
    `Confidence is ${d.confidence}.`,
  ].join(' ');
  return { headline, why, by: d.byText ? `Decide by ${d.byText}.` : 'No deadline.', warnings: [...(d.warnings || [])] };
}

// The screen: what to do, by when and every warning always come from plain code. A model can only ever replace the "why".
export function say(d, generated, { gate = validateStrict } = {}) {
  const plain = explain(d); if (generated == null) return { ...plain, whyBy: 'plain code' };
  const v = gate(generated, d);
  return v.ok ? { ...plain, why: v.text, whyBy: 'language model' } : { ...plain, whyBy: 'plain code', rejected: v.problems };
}

const PLUS = set('start starts play plays use pick choose take takes add adds claim get gets draft choice'), MINUS = set('sit sits bench drop drops give gives send offer');
const UP = set('higher more better'), DOWN = set('lower less'), LEVEL = set('high medium low');
const NEUTRAL = set('a an the and of on at to for from with by is are has this that your you it while but whereas against than who now confidence points percent #over# #wins# #next# #lineup# #week# #list# #slot# #by# #league# #warning#');
// Words that could be bent into something else are only known inside a fixed phrase.
const PHRASES = { 'instead of': '#over#', 'rather than': '#over#', 'ahead of': '#over#', 'scores more': '#wins#', 'at your next pick': '#next#', 'listed as': '#listed#', 'to your lineup': '#lineup#', 'this week': '#week#', 'on your list': '#list#' };
const NEEDS_NUMBER = set('chance gone accepts ranked bid left have #wins#'), COMPARED = set('projection projections value than choice start pick play');

const minusSaid = (s, i) => { const w = s.slice(0, i).filter((x) => PLUS.has(x) || MINUS.has(x)).at(-1); return w ? MINUS.has(w) : false; };

// The safe form: a model may shorten and reorder, but every sentence must be one that plain code would have written itself.
export function validateStrict(raw, d) {
  const e = explain(d), pieces = (t) => t.match(/[^.]+(?:\.\d[^.]*)*\./g)?.map((x) => x.trim()) ?? [], text = String(raw ?? '').replace(/\s+/g, ' ').trim(), known = new Set([...pieces(e.headline), ...pieces(e.why)]), mine = pieces(text);
  const problems = mine.filter((x) => !known.has(x)).map((x) => ({ code: 'other sentence', detail: x })); if (!mine.length || mine.join(' ') !== text) problems.push({ code: 'other sentence', detail: 'not made of whole prepared sentences' });
  return { ok: !problems.length, problems, text };
}

export function validate(raw, d) {
  const problems = [], bad = (code, detail) => { problems.push({ code, detail }); };
  const text = String(raw ?? '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim(), done = () => ({ ok: !problems.length, problems, text });
  if (!text) bad('empty', 'no text');
  if (text.length > 400) bad('too long', `${text.length} characters`);
  const odd = text.match(/[^A-Za-z0-9 .,;:'%$-]/u); if (odd) bad('odd character', `U+${odd[0].codePointAt(0).toString(16)}`);
  if (problems.length) return done();

  // 1. Known names and fixed phrases become marks. Everything else has to be a known word.
  const { take, instead } = d.do, role = new Map([...take.map((n) => [n, 1]), ...instead.map((n) => [n, -1])]), names = [...new Set([...take, ...instead, d.do.with, ...d.facts.map((f) => f.of)].filter(Boolean))];
  const last = (n) => n.split(' ').at(-1), aliases = names.flatMap((n, i) => [[n, `#${i}#`], ...(role.has(n) && names.filter((m) => last(m) === last(n)).length === 1 ? [[last(n), `#${i}#`]] : [])]);
  for (const [p, mark] of [...(d.byText ? [[`Decide by ${d.byText}`, '#by#'], [`decide by ${d.byText}`, '#by#']] : []), ...(d.do.slot ? [[`in the ${d.do.slot} spot`, '#slot#'], [`the ${d.do.slot} spot`, '#slot#'], [`The ${d.do.slot} spot`, '#slot#']] : []), [`in ${d.league}`, '#league#'], ...(d.warnings || []).map((x) => [x, '#warning#']), ...Object.entries(PHRASES)]) if (p) aliases.push([p, mark]);
  aliases.sort((a, b) => b[0].length - a[0].length);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), mark = new Map(aliases);
  const marked = text.replace(new RegExp(`(?<![A-Za-z0-9])(${aliases.map((a) => esc(a[0])).join('|')})(?:'s)?(?![A-Za-z0-9-])`, 'g'), (_, a) => ` ${mark.get(a)} `);
  const tokens = marked.match(/#\w+#|\$?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?%?|[A-Za-z]+(?:['-][A-Za-z]+)*|[^\s]/g) || [];
  const sentences = [[]]; for (const t of tokens) if (/^[.;:]$/.test(t)) sentences.push([]); else sentences.at(-1).push(/^[A-Z]/.test(t) && !t.startsWith('#') ? t.toLowerCase() : t);

  const present = Object.fromEntries(d.facts.map((f) => [f.what, TYPES[f.what]])), typesOf = (w) => Object.keys(present).filter((k) => present[k].words.has(w)), status = new Set(d.facts.filter((f) => f.what === 'status').map((f) => f.value));
  const known = (w) => /^#\d+#$|^[$\d]/.test(w) || w === ',' || NEUTRAL.has(w) || PLUS.has(w) || MINUS.has(w) || UP.has(w) || DOWN.has(w) || LEVEL.has(w) || status.has(w) || typesOf(w).length || ['over', 'behind'].includes(w);
  const nameAt = (t) => { const m = /^#(\d+)#$/.exec(t || ''); return m ? names[m[1]] : null; }, said = new Map();

  let previous = null;
  for (const s of sentences) {
    if (!s.length) continue;
    for (const w of s) if (!known(w)) bad('unknown word', w);
    const people = s.map((t, i) => [nameAt(t), i]).filter((x) => x[0]), before = (i) => people.filter((x) => x[1] < i).at(-1)?.[0], after = (i) => people.find((x) => x[1] > i)?.[0];
    const numbers = s.map((t, i) => [t, i]).filter(([t]) => /^\$?\d/.test(t)), covered = new Set(), found = new Set();

    // 2. Every number and every status belongs to the right fact, the right unit and the right name.
    const inOrder = numbers.length > 1 && numbers.length === people.length && people.at(-1)[1] < numbers[0][1];
    for (const [k, [t, i]] of numbers.entries()) {
      const next = s[i + 1], unit = t.startsWith('$') ? '$' : t.endsWith('%') ? 'percent' : ['points', 'percent'].includes(next) ? next : '', value = t.replace(/[$%]/g, ''), j = i + (unit && next === unit ? 2 : 1);
      const who = ['for', 'from', 'by'].includes(s[j]) && nameAt(s[j + 1]) ? nameAt(s[j + 1]) : inOrder ? people[k][0] : before(i) ?? after(i);
      const near = [j, ...s.map((_, x) => x).filter((x) => x < i).reverse(), ...s.map((_, x) => x).filter((x) => x > i)].map((x) => typesOf(s[x] || '')).filter((x) => x.length);
      let types = near[0] ?? (s[i - 1] === 'by' ? ['gain'] : unit === '$' ? ['bid'] : []); for (const x of near.slice(1)) { if (types.length < 2) break; const both = types.filter((y) => x.includes(y)); if (both.length) types = both; }
      const fits = d.facts.filter((f) => num(f) === value && types.includes(f.what) && (f.of === null || f.of === who) && (TYPES[f.what].unit === unit || (!unit && TYPES[f.what].unit !== '$' && s.includes(TYPES[f.what].unit))));
      if (types.length !== 1 || fits.length !== 1) bad('number', `${t} does not belong there`); else { found.add(types[0]); if (fits[0].of) covered.add(who); }
      const near1 = people.filter((x) => x[1] < i).at(-1);                                                    // "A, behind B, projects for 14.2": whose number is it?
      if (near1 && ['over', '#over#', 'behind', 'than', 'against'].includes(s[near1[1] - 1]) && ![s[near1[1] + 1], s[near1[1] + 2]].includes('who') && !['for', 'from', 'by'].includes(s[j])) bad('number', `${t}: whose number is it?`);
      if (['giveValue', 'getValue'].includes(types[0]) && role.has(before(i)) && role.get(before(i)) !== (types[0] === 'getValue' ? 1 : -1)) bad('number', `${t} is not the value of ${before(i)}`);
      if (s[j] === 'over' || s[j] === '#over#') bad('number', `${t} is not the difference`);
      if (types[0] === 'gain' && people.some(([n]) => role.has(n)) && !people.some(([n]) => role.get(n) === 1) && !s.some((x) => MINUS.has(x))) bad('number', 'a gain for the wrong player');
    }
    for (const [i, t] of s.entries()) if (status.has(t)) { const who = before(i) ?? after(i); if (!d.facts.some((f) => f.what === 'status' && f.value === t && f.of === who)) bad('status', `${who ?? 'nobody'} is not ${t}`); else covered.add(who); }
    for (const w of s) if (NEEDS_NUMBER.has(w) && !(w === '#wins#' ? found.has('chance') : typesOf(w).some((x) => found.has(x)))) bad('certainty', `${w}: the number is missing`);
    if (found.has('chance') && !s.includes('#wins#')) bad('number', 'chance of what?');
    if (found.has('gone') && !(s.includes('gone') && s.includes('#next#'))) bad('number', 'gone when?');
    if (found.has('gain') && !people.some(([n]) => role.has(n)) && previous && !previous.some((n) => role.get(n) === 1)) bad('number', 'a gain from what?');
    for (const [i, w] of s.entries()) {
      if (w === '#next#' && !s.includes('gone')) bad('unknown word', 'at your next pick');
      if (w === 'than' && !nameAt(s[i + 1])) bad('comparison', 'than whom?');
      if (w === 'on' && !nameAt(s[i + 1])) bad('unknown word', 'on');
      if (w === 'from' && !(nameAt(s[i + 1]) && !role.has(nameAt(s[i + 1])))) bad('unknown word', 'from');
      if (w === 'against' && !(/^\$?\d/.test(s[i + 1] || '') && (/^\$?\d/.test(s[i - 1] || '') || ['points', 'percent'].includes(s[i - 1])))) bad('direction', 'against what?');
    }

    // 3. Who is in and who is out.
    let state = 0, subject = false, waiting = [], lastName = null, acted = false;                        // acted: the last role word has found its player
    const settle = () => { if (state && !acted && lastName) set1(lastName, state); };                      // "... is the choice to sit"
    const set1 = (n, x) => { if (!role.has(n)) return; said.set(n, x); covered.add(n); if (role.get(n) !== x) bad('direction', `${n} on the wrong side`); };
    for (const [i, t] of s.entries()) {
      const n = nameAt(t), p = PLUS.has(t) ? 1 : MINUS.has(t) ? -1 : 0;
      if (n && role.has(n)) { lastName = n; if (state) { set1(n, state); acted = true; } else waiting.push(n); continue; }
      if (n && ((s[i - 1] === 'to' && !minusSaid(s, i)) || (s[i - 1] === 'from' && minusSaid(s, i)))) { bad('direction', `${s[i - 1]} ${n}?`); continue; }
      if (n) { if (!['to', 'from', 'with', 'that'].includes(s[i - 1]) && s.slice(i + 1).some((x) => PLUS.has(x) || MINUS.has(x))) bad('direction', `${n} cannot be the one who acts`); continue; }
      if (p) {
        const own = typesOf(t).length && /^\$?\d/.test(s[i + 1] || '') && !waiting.length;             // "get 5,900": announces a number, nobody's role
        if (own) continue;
        if (waiting.length && (/s$/.test(t) || ['the', 'a', 'your', 'better'].includes(s[i - 1]))) { settle(); waiting.forEach((x) => set1(x, p)); waiting = []; state = p; subject = true; acted = true; } else { settle(); state = p; subject = false; acted = false; }
        if (s[i - 1] === 'against') bad('direction', 'advice against something');
        continue;
      }
      if (t === '#slot#') { if (waiting.length) { waiting.forEach((x) => set1(x, 1)); waiting = []; } else if (!state) { state = 1; subject = true; } }
      if ((t === ',' || t === 'and') && subject) { state = 0; subject = false; }
      if (['while', 'but', 'whereas'].includes(t)) { state = 0; waiting = []; }
      if (t === 'over' || t === '#over#') { if (state) state = -state; else if (waiting.length) { waiting.forEach((x) => set1(x, 1)); waiting = []; state = -1; } else bad('direction', 'over whom?'); acted = true; }
      if (t === 'behind') { if (state || !waiting.length) bad('direction', 'behind whom?'); else { waiting.forEach((x) => set1(x, -1)); waiting = []; state = 1; acted = true; } }
      if (t === 'for' && nameAt(s[i - 1]) && nameAt(s[i + 1]) && state) state = -state;
    }

    settle();

    // 4. Higher and lower.
    for (const [i, t] of s.entries()) {
      if (t === '#wins#') { if (!d.facts.some((f) => f.what === 'chance' && f.of === before(i))) bad('comparison', 'scores more: not in the data'); covered.add(before(i)); if (s[i + 1] === 'than') covered.add(nameAt(s[i + 2])); continue; }
      if (!UP.has(t) && !DOWN.has(t)) continue;
      const earlier = people.filter((x) => x[1] < i), direct = ['the', 'a'].includes(s[i - 1]) && ['has', 'is'].includes(s[i - 2]) ? nameAt(s[i - 3]) : null;
      if (earlier.length > 1 && !direct) { bad('comparison', `${t}: who?`); continue; }
      const who = direct ?? before(i) ?? after(i), what = typesOf(s[i + 1] || '').find((x) => ['projection', 'value'].includes(x)) ?? 'projection', all = d.facts.filter((f) => f.what === what), mine = all.find((f) => f.of === who);
      if (!COMPARED.has(s[i + 1])) { bad('comparison', `${t}: compared with what?`); continue; }
      covered.add(who); if (s.includes('than')) covered.add(nameAt(s[s.indexOf('than') + 1]));
      if (PLUS.has(s[i + 1])) { if (role.get(who) !== 1 && UP.has(t)) bad('comparison', `${who} is not the ${t} one`); continue; }
      if (!mine || all.length < 2 || !all.every((f) => (UP.has(t) ? f.value <= mine.value : f.value >= mine.value))) bad('comparison', `${who ?? 'nobody'} is not ${t}`);
    }
    // 5. Nobody is mentioned without a checked statement about him.
    for (const [n] of people) if (role.has(n) && !covered.has(n)) bad('no statement', `${n}: nothing checkable is said about him`);
    previous = people.map((x) => x[0]);
    // 6. Confidence.
    for (const w of s) if (LEVEL.has(w) && (w !== d.confidence || !s.includes('confidence'))) bad('confidence', w);
  }
  // 7. Half a trade is a different trade.
  for (const side of [take, instead]) if (side.length > 1 && side.some((n) => said.has(n)) && !side.every((n) => said.has(n))) bad('incomplete', `missing: ${side.filter((n) => !said.has(n)).join(', ')}`);
  return done();
}

// News: a model may only point at a sentence. The sentence must stand in the page word for word, name the player and carry the status itself.
// The result is a hint with source and time to read; it never changes a lineup.
const NEWS = { out: /\b(ruled out|will not play|won't play|is out|inactive)\b/i, doubtful: /\bdoubtful\b/i, questionable: /\b(questionable|game-time decision)\b/i, limited: /\blimited\b/i, full: /\bfull (practice|participant|participation)\b/i };
export function checkNews({ player, status, quote }, page, otherPlayers = []) {
  const flat = (x) => String(x ?? '').replace(/\s+/g, ' ').trim(), q = flat(quote), problems = [];
  if (q.length < 15 || q.length > 300 || !flat(page.text).includes(q)) problems.push('the sentence is not in the page');
  if (!player || !q.includes(player)) problems.push('the sentence does not name the player');
  if (!Object.hasOwn(NEWS, status) || !NEWS[status].test(q)) problems.push('the sentence does not say that');
  if (otherPlayers.some((p) => p !== player && q.includes(p))) problems.push('the sentence names another player too');
  if (/\b(not|no longer|never|isn't|wasn't|if|unless|could|might|may)\b/i.test(status === 'out' ? q.replace(/will not play/i, '') : q)) problems.push('the sentence is conditional or negative');
  return { ok: !problems.length, problems };
}
