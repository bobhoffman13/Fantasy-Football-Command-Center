// Runs the dynasty GM (gm.js) off the main thread, so a real league never freezes the phone. Messages in: { id, op, args }; out: { id, step } and { id, result | error }.
// One league per worker: leaving the screen or changing the direction ends it (gmclient.js). No network and no storage here.
import { createGm } from './gm.js';

let gm = null, queue = Promise.resolve();
self.onmessage = ({ data: { id, op, args } }) => {
  queue = queue.then(async () => {
    try {
      if (op === 'init') { gm = createGm(args); self.postMessage({ id, result: true }); return; }
      const result = op === 'moves' ? await gm.moves((step) => self.postMessage({ id, step })) : await gm[op](args);
      self.postMessage({ id, result });
    } catch (e) { self.postMessage({ id, error: String(e?.message || e) }); }
  });
};
