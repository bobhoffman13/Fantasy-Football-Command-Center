// The Desk: small precise drawings. Each returns an HTML string; positions are percentages, so a drawing follows its column.
(function (root) {
  const C = root.Calc, { P } = C;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n1 = (x) => (Math.round(x * 10) / 10).toFixed(1), n0 = (x) => Math.round(x).toLocaleString('en-US');
  const sign = (x, f) => { const s = f(Math.abs(x)); return (+s.replace(/,/g, '') === 0 ? '' : x < 0 ? '\u2212' : '+') + s; };
  const sg = (x) => sign(x, n1), sgk = (x) => sign(x, n0);
  const ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const word = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? String(n);
  const cap = (s) => s[0].toUpperCase() + s.slice(1);
  const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  const pc = (v, a, b) => Math.round(1e4 * (v - a) / (b - a)) / 100;
  const chance = (p) => (p < 0.005 ? 'under 1%' : p > 0.995 ? 'over 99%' : Math.round(100 * p) + '%');

  const col = (p) => (p < 0.005 ? '<1%' : p > 0.995 ? '>99%' : Math.round(100 * p) + '%').replace('<', '&lt;').replace('>', '&gt;');

  // The rule: hash marks like a field, or a ruler. It hangs under a drawing (down) or stands above a column.
  function rule({ a, b, step = 5, major = 10, label = 20, fmt = (v) => Math.abs(v), down = true, h = 24, left = '', right = '', edge = 4 }) {
    let s = ''; const y = down ? h - 3 : h - 11;
    for (let v = Math.ceil(a / step - 1e-9) * step; v <= b + 1e-9; v += step) {
      const x = pc(v, a, b), big = Math.abs(v / major - Math.round(v / major)) < 1e-6, len = big ? 7 : 4;
      s += `<line x1="${x}%" x2="${x}%" y1="${down ? 0 : h}" y2="${down ? len : h - len}" stroke="var(--tick)"/>`;
      if (Math.abs(v / label - Math.round(v / label)) < 1e-6 && x >= edge && x <= 100 - edge) s += `<text x="${x}%" y="${y}" text-anchor="middle">${fmt(v)}</text>`;
    }
    if (left) s += `<text x="0" y="${y}">${left}</text>`;
    if (right) s += `<text x="100%" y="${y}" text-anchor="end">${right}</text>`;
    return `<svg class="rule" width="100%" height="${h}" aria-hidden="true">${s}</svg>`;
  }
  // The twenty: equally likely outcomes as beads on one line. `key` lets the same strip slide when its numbers change.
  const strip = (vals, a, b, cls, { key = '', label = '', big = '' } = {}) => `<span class="strip ${big}"${key ? ` data-strip="${key}"` : ''}${label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"'}>${vals.map((v, i) => `<i class="${cls(v, i)}" style="--x:${Math.max(0, Math.min(100, pc(v, a, b)))}"></i>`).join('')}</span>`;
  // The range: floor to ceiling, with a tick at the projection
  const range = (v, a = 0, b = 33, cls = '') => (v.proj > 0 ? `<svg class="rg ${cls}" width="100%" height="16" aria-hidden="true"><line class="ln" x1="${pc(v.floor, a, b)}%" x2="${pc(v.ceil, a, b)}%" y1="8" y2="8"/><line class="tk" x1="${pc(v.proj, a, b)}%" x2="${pc(v.proj, a, b)}%" y1="1.5" y2="14.5"/></svg>` : '<span></span>');
  // The same range as a word in a sentence, always on the 0 to 33 scale so any two can be compared
const iw = (v, cls = '') => `<svg class="iw ${cls}" width="48" height="14" viewBox="0 0 48 14" role="img" aria-label="(${n1(v.floor)} to ${n1(v.ceil)})"><rect width="48" height="14" rx="3"/><line x1="${v.floor * 48 / 33}" x2="${v.ceil * 48 / 33}" y1="7" y2="7"/><line x1="${v.proj * 48 / 33}" x2="${v.proj * 48 / 33}" y1="2" y2="12"/></svg>`;
  // A team's shape: quarterback, back, receiver, tight end against a median team
  const glyph = (l) => { const s = C.shape(l); return `<svg class="glyph" width="58" height="40" role="img" aria-label="${s.map((x) => `${x.pos} ${sg(x.gap)}`).join(', ')} points a week against a median team"><line x1="0" x2="58" y1="20" y2="20" stroke="var(--tick)"/>${s.map((x, i) => { const h = Math.max(1.5, Math.abs(x.gap) * 1.6); return `<rect x="${i * 15 + 1}" width="11" y="${x.gap >= 0 ? 20 - h : 20}" height="${h}" rx="1.5" fill="var(${x.gap >= 0 ? '--ink' : '--red'})"/>`; }).join('')}</svg>`; };
  // How long a prospect lasts: a stroke that thins out as the chance he is still there falls
  function taper(p, c, span, H = 14) {
    const up = [], dn = [];
    for (let i = 0; i <= span; i++) { const t = C.lasts(p, c + i, c) * (H / 2 - 1), x = Math.round(1e4 * i / span) / 100; up.push(`${x} ${(H / 2 - t).toFixed(2)}`); dn.push(`${x} ${(H / 2 + t).toFixed(2)}`); }
    return `M${up.join('L')}L${dn.reverse().join('L')}Z`;
  }
  const chev = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4.2 6 8.2 10 4.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // Exposure row: which of the five games one player moves, and which way
  function knot(marks) {
    const at = C.LG.map((l, i) => [11 + 23 * i, marks[l.id]]).filter(([, m]) => m), xs = at.map(([x]) => x);
    const mk = { for: (x) => `<circle cx="${x}" cy="22" r="5.5" fill="var(--blue)"/>`, bench: (x) => `<circle cx="${x}" cy="22" r="4.5" fill="var(--bg, var(--paper))" stroke="var(--ink2)" stroke-width="1.6"/>`, against: (x) => `<path d="M${x - 4.6} 17.4l9.2 9.2m0-9.2l-9.2 9.2" stroke="var(--red)" stroke-width="2.6" stroke-linecap="round"/>` };
    return `<svg width="115" height="44" aria-hidden="true"><line x1="${Math.min(...xs)}" x2="${Math.max(...xs)}" y1="22" y2="22" stroke="var(--tick)" stroke-width="1.5"/>${at.map(([x, m]) => `<circle cx="${x}" cy="22" r="8.5" fill="var(--bg, var(--paper))"/>${mk[m](x)}`).join('')}</svg>`;
  }
  const pos = (id) => ({ QB: 'quarterback', RB: 'back', WR: 'receiver', TE: 'tight end', K: 'kicker', DEF: 'defense' }[P[id].pos]);

  root.Draw = { esc, n1, n0, sg, sgk, ord, word, cap, list, pc, chance, col, rule, strip, range, iw, glyph, taper, chev, knot, pos };
})(window);
