// INVENTED DATA ONLY: no real player, ranking or value. It mirrors a shape: A falls far on a
// small value drop, B rises far, C slips a little, D barely moves, and B closes on D.

const FORMAT = 'dynasty-superflex-tep';
const POS = ['WR', 'RB', 'WR', 'TE', 'QB'];

const player = (id, name, pos, value, age) => ({ id, name, pos, team: '', lifetimeValue: value, age });
const filler = (i, value) => player(`f${i}`, `Sample Player ${i}`, POS[i % POS.length], value, 22 + (i % 9));

// 40 stars spread out, then 80 players packed close together, where a small value change is many places.
const base = [
  ...Array.from({ length: 40 }, (_, i) => filler(i + 1, 95 - i * 1.6)),
  ...Array.from({ length: 80 }, (_, i) => filler(i + 41, Math.round((26 - i * 0.1) * 100) / 100)),
];

export const A = player('a', 'Avery Placeholder', 'WR', 24.05, 29);
export const B = player('b', 'Blake Mockwell', 'TE', 18.55, 24);
export const C = player('c', 'Casey Fabricated', 'WR', 26.45, 25);
export const D = player('d', 'Devon Pretend', 'TE', 22.55, 23);

function snapshot(date, values, { extra = [], without = [], rename = {} } = {}) {
  const rows = [...base, A, B, C, D, ...extra]
    .filter((p) => !without.includes(p.id))
    .map((p) => ({ ...p, lifetimeValue: values[p.id] ?? p.lifetimeValue, name: rename[p.id] ?? p.name }))
    .sort((x, y) => y.lifetimeValue - x.lifetimeValue)
    .map((p, i) => ({ ...p, rank: i + 1 }));
  return { date, format: FORMAT, rows };
}

const typo = { rename: { f12: 'Sample Playr 12' } };
export const snapshots = [
  snapshot('2026-11-27', { a: 27.05, b: 17.05, c: 27.45, d: 22.45, f3: 88, f7: 90 }, typo),
  snapshot('2026-12-20', { a: 25.05, b: 18.05, c: 26.55, d: 22.55, f3: 90, f7: 86 }, typo),
  snapshot('2026-12-24', { f7: 84 }, typo),
  snapshot('2026-12-29', { a: 20.05, b: 22.05, c: 26.05, d: 22.65, f3: 96, f7: 81, f50: 29, f60: 17 }, {
    extra: [player('r1', 'Rowan Rookie', 'RB', 44, 21)],
    without: ['f119'],
  }),
];

export const roster = [A, B, base[0], base[2], base[6], base[11], base[49]];
export const rosteredAnywhere = [...roster, ...base.slice(0, 40)];
export const targets = [base[6], base[59]];
export const advice = [{ add: C, drop: A }, { add: D, drop: B }];
export const context = {
  starters: { QB: 1, RB: 2, WR: 3, TE: 1 },
  roster,
  superflex: true,
  tePremium: true,
};
