// New logic beside the old one: off (old only), shadow (old decides, new is compared in silence), on (new decides, old is the safety net).
// The switch lives on the phone (settings), so it works on a Sunday without a release and without a connection.
export const MODES = ['off', 'shadow', 'on'];

// features: { name: { mode, version } } shipped with the app. chosen: { name: mode } set by the owner; an unknown value means off.
export function createSwitches(features, { chosen = {}, log = [], clock = () => performance.now(), now = Date.now, keep = 500 } = {}) {
  const tripped = new Set();
  const mode = (name) => {
    if (!features[name]) throw new Error(`unknown feature ${name}`);
    if (tripped.has(name)) return 'off';
    const m = name in chosen ? chosen[name] : features[name].mode;
    return MODES.includes(m) ? m : 'off';
  };
  const write = (e) => { log.push(e); if (log.length > keep) log.splice(0, log.length - keep); };

  // old(input), fresh(input): the two versions. key(result): what the owner would do because of it, as text. Numbers that change nothing do not count.
  function run(name, input, { old, fresh, key, valid = () => true }) {
    const m = mode(name);
    if (m === 'off') return old(input);
    const entry = { at: now(), name, version: features[name].version, mode: m }, frozen = structuredClone(input);
    let result, error = null; const t = clock();
    try { result = fresh(frozen); if (!valid(result)) error = 'invalid result'; } catch (e) { error = e.message; }
    entry.ms = Math.round(clock() - t);
    if (m === 'on') {
      if (!error) { write({ ...entry, error }); return result; }
      tripped.add(name); write({ ...entry, error, tripped: true });          // broken: the old logic takes over until the app is started again
      return old(input);
    }
    const safe = old(input);
    write({ ...entry, error, ...(!error && { same: key(result) === key(safe), old: key(safe), fresh: key(result) }) });
    return safe;
  }
  return { mode, run, log, tripped: () => [...tripped] };
}

// What the comparison says. Enough to ask the owner, never enough to switch by itself.
export function report(log, name, { minRuns = 30, minDays = 21, maxMs = 200 } = {}) {
  const x = log.filter((e) => e.name === name && e.mode === 'shadow'), good = x.filter((e) => !e.error), n = good.length, k = good.filter((e) => e.same).length;
  const p = n ? k / n : 0, z = 1.96, d = 1 + z * z / (n || 1), mid = (p + z * z / (2 * (n || 1))) / d, half = z * Math.sqrt(p * (1 - p) / (n || 1) + z * z / (4 * (n || 1) ** 2)) / d;
  const days = x.length ? (x.at(-1).at - x[0].at) / 864e5 : 0, slowest = Math.max(0, ...x.map((e) => e.ms));
  const missing = [n < minRuns && `only ${n} of ${minRuns} comparisons`, days < minDays && `only ${Math.floor(days)} of ${minDays} days`, x.length > n && `${x.length - n} errors`, slowest > maxMs && `slowest run ${slowest} ms`].filter(Boolean);
  return { name, runs: x.length, errors: x.length - n, sameAdvice: n ? [k, n, +Math.max(0, mid - half).toFixed(3), +Math.min(1, mid + half).toFixed(3)] : null, slowestMs: slowest, differences: good.filter((e) => !e.same).slice(-10).map(({ at, old, fresh }) => ({ at, old, fresh })), readyToAskTheOwner: !missing.length, missing };
}

// Parameter files carry their version. A file this program does not understand is not used; the one shipped with the app is.
export function pickParams(candidates, { name, major }) {
  for (const p of candidates) { const m = p?._meta; if (m && m.name === name && Math.floor(Number(m.version)) === major) return p; }
  throw new Error(`no usable parameter file ${name}, version ${major}`);
}
