// The screen's handle on the dynasty GM: a worker where there is one, otherwise the same code on this thread, yielding between steps (old browsers, tests).
// call(op, args, onStep) -> the plain data of gm.js. dispose() stops the work and drops what was not delivered.
export class Cancelled extends Error {}
const tick = () => new Promise((r) => setTimeout(r, 0));

export function createGmClient(init, { WorkerClass = globalThis.Worker } = {}) {
  let worker = null, local = null, dead = false, seq = 0;
  const waiting = new Map();
  // On this thread: one call at a time, each after the screen had a chance to paint.
  let queue = Promise.resolve();
  const here = (op, args, onStep) => {
    const run = queue.then(async () => {
      await tick(); if (dead) throw new Cancelled();
      local ??= (await import('./gm.js')).createGm(init);
      const step = (s) => { if (dead) throw new Cancelled(); onStep?.(s); };
      return op === 'moves' ? local.moves(step) : local[op](args);
    });
    queue = run.catch(() => {});
    return run;
  };
  // A worker that cannot start (no module workers, a blocked file) hands every open call to this thread.
  const fallBack = () => {
    worker?.terminate(); worker = null;
    for (const w of waiting.values()) here(w.op, w.args, w.onStep).then(w.resolve, w.reject);
    waiting.clear();
  };
  const post = (id, op, args) => worker.postMessage({ id, op, args });
  if (WorkerClass) {
    try {
      worker = new WorkerClass(new URL('./gmworker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        const w = waiting.get(data.id); if (!w) return;
        if (data.step !== undefined) { w.onStep?.(data.step); return; }
        waiting.delete(data.id);
        if (data.error) w.reject(new Error(data.error)); else w.resolve(data.result);
      };
      worker.onerror = (e) => { e.preventDefault?.(); if (!dead) fallBack(); };
      post(++seq, 'init', init);
    } catch { worker = null; }
  }
  return {
    call(op, args, onStep) {
      if (dead) return Promise.reject(new Cancelled());
      if (!worker) return here(op, args, onStep);
      return new Promise((resolve, reject) => { const id = ++seq; waiting.set(id, { op, args, onStep, resolve, reject }); post(id, op, args); });
    },
    dispose() {
      dead = true; worker?.terminate(); worker = null;
      for (const w of waiting.values()) w.reject(new Cancelled());
      waiting.clear();
    },
  };
}
