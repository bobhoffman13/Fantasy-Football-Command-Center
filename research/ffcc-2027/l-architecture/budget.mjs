// A budget for language models that cannot be overspent by this program.
// Before a request the most expensive outcome is reserved. If it does not fit, the request is not made and the caller shows
// the plain text. After the request the real use replaces the reservation. A crash in between leaves the full reservation in the
// books: the error is always on the cheap side. The second, independent stop belongs to the provider: a spend limit and no automatic top-up.

// USD per million tokens. Source: https://platform.claude.com/docs/en/about-claude/pricing, opened 2026-12-23.
export const PRICES = {
  checked: '2026-12-23', searchPer1000: 10,
  models: {
    'claude-haiku-5-5': { in: 0.10, out: 0.50, cacheWrite: 0.125, cacheRead: 0.01, longFrom: 100000, long: { in: 0.50, out: 2.50, cacheWrite: 0.625, cacheRead: 0.05 } },
    'claude-sonnet-5-6': { in: 2, out: 10, cacheWrite: 2.5, cacheRead: 0.10 },
    'claude-opus-5-6': { in: 4, out: 20, cacheWrite: 5, cacheRead: 0.20 },
  },
};

// use: { input, output, cacheWrite, cacheRead, searches }. `output` includes the model's thinking, which is billed too.
export function cost(model, use, prices = PRICES) {
  const p = prices.models[model]; if (!p) throw new Error(`no price for ${model}`);
  const { input = 0, output = 0, cacheWrite = 0, cacheRead = 0, searches = 0 } = use;
  for (const [k, v] of Object.entries({ input, output, cacheWrite, cacheRead, searches })) if (!Number.isFinite(v) || v < 0) throw new Error(`${k} must be a number of 0 or more`);
  const r = p.long && input + cacheWrite + cacheRead > p.longFrom ? p.long : p;
  return (input * r.in + output * r.out + cacheWrite * r.cacheWrite + cacheRead * r.cacheRead) / 1e6 + searches * prices.searchPer1000 / 1000;
}

// book: { load(), save(state) }, async, on the phone or in the job's files.
export function openBudget({ limitUsd, book, now = Date.now, prices = PRICES, priceMaxAgeDays = 200 }) {
  if (!(limitUsd >= 0)) throw new Error('limitUsd must be 0 or more');
  let queue = Promise.resolve();
  const serial = (f) => { const p = queue.then(f); queue = p.catch(() => {}); return p; };
  async function open() {
    const raw = await book.load(), month = new Date(now()).toISOString().slice(0, 7);
    if (raw !== null && raw !== undefined && !(raw && typeof raw.month === 'string' && raw.items && typeof raw.items === 'object')) return { month, items: {}, damaged: true };   // unreadable books: spend nothing
    // A clock that jumps back must not open a fresh month.
    if (!raw || month > raw.month) return { month, items: {} };
    return raw;
  }
  const spent = (s) => Object.values(s.items).reduce((a, x) => a + x.usd, 0);
  const no = (why, s) => ({ ok: false, why, spentUsd: s ? spent(s) : null, limitUsd });

  const reserve = (id, { model, maxInput, maxOutput, searches = 0 }) => serial(async () => {
    const s = await open();
    if (s.damaged) return no('the books cannot be read');
    if (s.items[id]) return no('this request was already made', s);
    if (!prices.models[model]) return no(`no price known for ${model}`, s);
    if (now() - Date.parse(prices.checked) > priceMaxAgeDays * 864e5) return no('the price list is too old', s);
    if (!(maxInput > 0) || !(maxOutput > 0)) return no('the request has no upper limit', s);
    const usd = Math.max(cost(model, { input: maxInput, output: maxOutput, searches }, prices), cost(model, { cacheWrite: maxInput, output: maxOutput, searches }, prices));
    if (spent(s) + usd > limitUsd + 1e-12) return no('the monthly budget is used up', s);
    await book.save({ ...s, items: { ...s.items, [id]: { usd, model, open: true, at: now() } } });
    return { ok: true, reservedUsd: usd, spentUsd: spent(s) + usd, limitUsd };
  });
  const settle = (id, use) => serial(async () => {
    const s = await open(), x = s.items?.[id]; if (!x) return false;
    await book.save({ ...s, items: { ...s.items, [id]: { ...x, usd: cost(x.model, use, prices), open: false } } });
    return true;
  });
  const status = () => serial(async () => { const s = await open(); return { month: s.month, spentUsd: spent(s), leftUsd: Math.max(0, limitUsd - spent(s)), requests: Object.keys(s.items).length, damaged: Boolean(s.damaged) }; });
  return { reserve, settle, status };
}

// The only way the rest of the program talks to a model: with a plain answer in hand. `ask` never sees a request that does not fit.
export async function withModel({ budget, id, model, maxInput, maxOutput, ask, accept, plain }) {
  const r = await budget.reserve(id, { model, maxInput, maxOutput });
  if (!r.ok) return { text: plain, by: 'plain code', why: r.why };
  try {
    const { text, use } = await ask();
    if (use) await budget.settle(id, use);
    const v = accept(text);
    return v.ok ? { text, by: model } : { text: plain, by: 'plain code', why: `answer rejected: ${v.problems[0]?.detail ?? 'unknown'}` };
  } catch (e) { return { text: plain, by: 'plain code', why: `no answer: ${e.message}` }; }
}
