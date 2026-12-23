// SYNTHETIC example of three scouting cards:  node research/ffcc-2027/h-opponents/demo.mjs
import { scoutLeague } from './opponents.mjs';
import { fake } from './synth.mjs';
const m = [1, 3, 0.1, 1, 1, 1, 1, 1, 1, 1, 1, 1], { input } = fake({ seed: 12, trade: m, pick: m, months: 12 });
const o = scoutLeague(input); for (const id of [2, 3, 4]) console.log(`Team ${id}\n  ${o.cards[id - 1].text.join('\n  ')}`); console.log('Ask in this order:', o.approachOrder.join(', '), '\nBids in this league:', JSON.stringify(o.leagueBids));
