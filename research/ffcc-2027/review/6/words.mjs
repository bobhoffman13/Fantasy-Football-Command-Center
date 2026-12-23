// Review 6. How much does the owner have to read?   node review/6/words.mjs      SYNTHETIC leagues; the texts are those of d-trades (describe)
import { makeLeague } from '../../shared/js/fixtures.mjs'; import { deskFor } from '../../d-trades/node.mjs'; import * as T from '../../d-trades/trades.mjs';
const words = [], lines = [], pieces = []; let teams = 0;
for (const seed of [1, 2, 3]) for (const me of [1, 4, 7, 10]) {
  const D = deskFor(makeLeague('dynastySfTep', { seed }), { me, sims: 200 }); teams++;
  for (const p of T.findTrades(D)) { const l = T.describe(D, p); lines.push(l.length); words.push(l.join(' ').split(/\s+/).length); pieces.push(p.trade.legs.reduce((a, x) => a + x.assets.length, 0)); }
}
const mid = (a) => [...a].sort((x, y) => x - y)[a.length >> 1], sum = words.reduce((a, b) => a + b, 0);
console.log(`${teams} teams, ${(words.length / teams).toFixed(1)} proposals each. One proposal: ${mid(words)} words in ${mid(lines)} lines, ${mid(pieces)} pieces. One team's list: ${Math.round(sum / teams)} words, about ${Math.round(sum / teams / 230)} minutes to read`);
