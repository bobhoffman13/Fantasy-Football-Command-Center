// Small statistics helpers shared by the experiment scripts.
export const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;
export const sd = (a) => { const m = mean(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / Math.max(1, a.length - 1)); };
export const cov = (a, b) => { const x = mean(a), y = mean(b); return a.reduce((s, v, i) => s + (v - x) * (b[i] - y), 0) / a.length; };
export const corr = (a, b) => cov(a, b) / Math.sqrt(cov(a, a) * cov(b, b));
export const round = (x, d = 3) => (typeof x === 'number' ? (Number.isFinite(x) ? +x.toFixed(d) : null) : Array.isArray(x) ? x.map((v) => round(v, d)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, round(v, d)])) : x);
export const ranks = (a) => { const o = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = new Array(a.length); for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2; i = j + 1; } return r; };
export const spearman = (a, b) => corr(ranks(a), ranks(b));
/** Mean and standard error of a list of matched differences (one value per world). */
export const ms = (a) => [mean(a), sd(a) / Math.sqrt(a.length)];
