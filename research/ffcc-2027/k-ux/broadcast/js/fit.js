/* Type set by width, not by size. Broadcast name straps squeeze a long surname to hold the line; Georama has
   real condensed and extended letterforms for that. ADV holds its advance widths (per 1000 em, weight 800) for
   ASCII 32 to 126 at four widths, measured once in Chrome, so fitting is arithmetic: no layout reads. */
const STOPS = [62.5, 87.5, 100, 150];
const ADV = [
  [150,188,353,396,396,623,492,185,229,229,318,413,185,298,185,362,396,396,396,396,396,396,396,396,396,396,185,185,413,396,413,344,752,419,405,350,414,345,332,396,415,203,296,436,326,511,431,404,410,404,421,381,373,411,419,550,445,419,379,229,362,229,413,623,326,394,393,330,394,383,265,398,394,198,198,378,222,591,395,395,394,394,286,336,273,410,396,599,409,401,348,233,161,233,413],
  [207,227,399,527,527,811,618,207,283,283,353,481,221,333,224,413,527,527,527,527,527,527,527,527,527,527,224,224,481,467,481,423,825,555,540,493,560,481,459,535,565,252,416,565,451,659,561,555,551,555,568,511,509,555,548,696,552,547,508,283,413,283,481,706,395,486,498,431,499,479,340,496,494,236,241,476,279,736,495,495,499,499,359,413,348,510,506,715,508,511,444,285,199,285,481],
  [264,266,444,657,657,999,743,228,336,336,389,548,257,369,263,464,657,657,657,657,657,657,657,657,657,657,263,263,548,538,548,503,899,690,674,636,706,617,587,674,714,301,536,694,576,807,692,706,693,706,716,641,644,699,677,842,660,676,636,336,464,336,548,788,464,579,603,533,605,576,415,594,593,274,284,574,336,881,594,595,604,604,433,490,423,610,615,830,608,620,540,338,238,338,548],
  [436,382,581,1048,1048,1564,1117,293,495,495,495,751,366,475,380,617,1048,1048,1048,1048,1048,1048,1048,1048,1048,1048,380,380,751,751,751,743,1122,1098,1076,1065,1141,1024,969,1092,1161,447,895,1075,952,1249,1082,1159,1118,1159,1145,1031,1049,1132,1065,1281,981,1062,1022,495,617,495,751,1034,672,856,919,837,920,862,641,891,892,388,413,867,505,1315,892,895,919,919,653,729,648,910,857,1175,902,863,832,495,352,495,751]
];
const advAt = (text, i) => { let s = 0; for (const ch of text) { const c = ch.charCodeAt(0) - 32; s += ADV[i][c >= 0 && c < 95 ? c : 0]; } return s / 1000; };

/** Width in px of `text` at weight 800, `size` px and `stretch` percent. */
function textWidth(text, size, stretch) {
  let i = 0; while (i < STOPS.length - 2 && stretch > STOPS[i + 1]) i++;
  const a = advAt(text, i), b = advAt(text, i + 1), t = (stretch - STOPS[i]) / (STOPS[i + 1] - STOPS[i]);
  return size * (a + (b - a) * t);
}
/** Letter width (percent) that makes `text` fill `px` at `size`. Below 62.5 or above 150 it does not fit. */
function stretchFor(text, size, px) {
  const need = px / size; let prev = advAt(text, 0);
  if (need <= prev) return 62.5 * need / prev;            // too long even at the narrowest: caller shrinks the size
  for (let i = 1; i < STOPS.length; i++) { const w = advAt(text, i); if (need <= w) return STOPS[i - 1] + (STOPS[i] - STOPS[i - 1]) * (need - prev) / (w - prev); prev = w; }
  return 150 * need / prev;
}
const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** One line that fills `px`: keeps the size and changes the letter width; shrinks only when the narrowest is too wide. */
function fitLine(text, px, size, { min = 62.5, max = 150, cls = '' } = {}) {
  px *= 0.985; let st = stretchFor(text, size, px);
  if (st < min) { size *= px / textWidth(text, size, min); st = min; }
  return `<span class="fit ${cls}" style="font-size:${size.toFixed(1)}px;font-stretch:${Math.min(max, st).toFixed(1)}%">${escapeHtml(text)}</span>`;
}
/** Small names: the widest of three set widths that fits. Fewer font instances than an exact fit, so it stays fast. */
function fitSmall(text, px, size) {
  const st = [100, 88, 76, 66].find((w) => textWidth(text, size, w) <= px) || 62.5, w = textWidth(text, size, st), z = w > px ? size * px / w : size;
  return `<span class="fit" style="font-size:${z.toFixed(1)}px;font-stretch:${st}%">${escapeHtml(text)}</span>`;
}
/** A headline as a block of equal-width lines: same height, each line at its own letter width. */
function fitBlock(text, px, { sizes = [60, 56, 52, 48, 44, 40, 36, 32, 28], lines = 3, min = 66, max = 138 } = {}) {
  const words = text.split(' ').map((w) => w.replace(/_/g, ' ')); px *= 0.985; let best = null;
  const cuts = (from, left) => { if (left === 1) return [[words.slice(from).join(' ')]]; const out = []; for (let k = from + 1; k <= words.length - left + 1; k++) for (const rest of cuts(k, left - 1)) out.push([words.slice(from, k).join(' '), ...rest]); return out; };
  let tries = 0;
  for (const size of sizes) {
    if (best && ++tries > 2) break; // the largest size that works, or one step down when its lines are more even
    for (let n = 1; n <= Math.min(lines, words.length); n++) for (const set of cuts(0, n)) {
      const st = set.map((l) => stretchFor(l, size, px)), lo = Math.min(...st), hi = Math.max(...st);
      if (lo < min || hi > max) continue;
      const cost = (hi - lo) * 0.7 + Math.abs((hi + lo) / 2 - 92) * 0.35 - size * 1.1;
      if (!best || cost < best.cost) best = { cost, size, set, st };
    }
  }
  if (!best) return `<span class="fit-plain">${escapeHtml(text.replace(/_/g, ' '))}</span>`;
  return best.set.map((l, i) => `<span class="fit" style="font-size:${best.size}px;font-stretch:${best.st[i].toFixed(1)}%">${escapeHtml(l)}</span>`).join(' ');
}
