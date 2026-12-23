// The Desk: a small set of drawings. Everything is HTML placed in percent, so an exhibit follows its column and every mark can move.
// One reading rule everywhere: a line, twenty dots, and past the line is good. data-k names a mark that moves inside a screen, data-c one of the twenty that travel between screens.
(function (root) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const n0 = (x) => Math.round(x).toLocaleString('en-US'), n1 = (x) => (Math.round(x * 10) / 10).toFixed(1), h0 = (x) => n0(Math.round(x / 100) * 100);
  const sign = (x, f) => { const s = f(Math.abs(x)); return (/^[0.,]+$/.test(s) ? '' : x < 0 ? '\u2212' : '+') + s; };
  const sg = (x) => sign(x, n1), sg0 = (x) => sign(x, n0), sgh = (x) => sign(x, h0);
  const ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const word = (n) => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] ?? String(n);
  const cap = (s) => s[0].toUpperCase() + s.slice(1), s = (n, one, many = one + 's') => (n === 1 ? one : many);
  const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
  const pc = (v, a, b) => Math.round(1e4 * Math.max(0, Math.min(1, (v - a) / (b - a)))) / 100;
  const arrow = '<svg class="ar" viewBox="0 0 14 10" width="14" height="10" aria-hidden="true"><path d="M1 5h11.5M8.5 1 12.5 5l-4 4"/></svg>';

  // Twenty equally likely outcomes on one line
  function dots(vals, a, b, { k = '', cast = false, cls = (v) => (v > 0 ? 'w' : ''), ys = null, label = '' } = {}) {
    return `<span class="strip"${label ? ` role="img" aria-label="${esc(label)}"` : ' aria-hidden="true"'}>${vals.map((v, i) => `<i class="${cls(v, i)}" style="--x:${pc(v, a, b)}${ys && ys[i] ? `;--y:${ys[i]}` : ''}"${k ? ` data-k="${k}${i}"` : ''}${cast ? ` data-c="${i}"` : ''}></i>`).join('')}</span>`;
  }
  const yard = (a, b, at, line = 0) => `<div class="yard" aria-hidden="true">${at.map((v) => `<i style="--x:${pc(v, a, b)}"></i>`).join('')}${line === null ? '' : `<b style="--x:${pc(line, a, b)}"></b>`}</div>`;
  const axis = (a, b, at, fmt, left = '', right = '', big = null) => `<div class="axis" aria-hidden="true"><em>${left}</em>${at.map((v) => `<span${v === big ? ' class="big"' : ''} style="--x:${pc(v, a, b)}">${fmt(v)}</span>`).join('')}<em>${right}</em></div>`;
  // A row of an exhibit: who, the counts in aligned columns, the dots below
  const row = ({ who, sub = '', ns = [], strip = '', tag = 'div', attrs = '', cls = '' }) => `<${tag} class="row ${cls}" ${attrs}><span class="who"><b>${who}</b>${sub ? ` <span>${sub}</span>` : ''}</span>${ns.map((n) => `<span class="n ${n.c || ''}">${n.t}</span>`).join('')}${strip}</${tag}>`;
  // Floor to ceiling with a point at the projection
  const range = (v, a = 0, b = 36, cls = '') => `<span class="rg ${cls}" role="img" aria-label="${n0(v.floor)} to ${n0(v.ceil)} points, ${n0(v.proj)} expected">${v.proj > 0 ? `<u style="--x:${pc(v.floor, a, b)};--w:${pc(v.ceil, a, b) - pc(v.floor, a, b)}"></u><i style="--x:${pc(v.proj, a, b)}"></i>` : ''}</span>`;
  const tabs = (act, items, on, label) => `<div class="tabs" role="group" aria-label="${esc(label)}">${items.map(([k, t]) => `<button data-do="${act}:${k}" aria-pressed="${k === on}">${t}</button>`).join('')}</div>`;
  const more = (title, body, open = false) => `<details class="fold"${open ? ' open' : ''}><summary>${title}</summary><div>${body}</div></details>`;
  root.Draw = { esc, n0, n1, h0, sg, sg0, sgh, ord, word, cap, s, list, pc, arrow, dots, yard, axis, row, range, tabs, more };
})(window);
