/* Marks, icons, the telestrator pen and the charts. Strings in, strings out, except the pen, which measures once. */
const h = escapeHtml;

/* Five league marks, drawn for this app. Solid shapes, so they still read at 15 px. */
const MARK = {
  granite: '<path d="M12 1.6 21.4 7 12 12.4 2.6 7Z"/><path d="M2.2 9.3 11 14.4v8.2L2.2 17.5Z" opacity=".8"/><path d="M21.8 9.3 13 14.4v8.2l8.8-5.1Z" opacity=".55"/>',
  harbor: '<path d="M1.5 9.2c3.5 0 3.5-3.4 7-3.4s3.5 3.4 7 3.4 3.5-3.4 7-3.4v3.9c-3.5 0-3.5 3.4-7 3.4s-3.5-3.4-7-3.4-3.5 3.4-7 3.4Z"/><path d="M1.5 17.2c3.5 0 3.5-3.4 7-3.4s3.5 3.4 7 3.4 3.5-3.4 7-3.4v3.9c-3.5 0-3.5 3.4-7 3.4s-3.5-3.4-7-3.4-3.5 3.4-7 3.4Z"/>',
  summit: '<path d="M9.6 3 14 11.2l-2.1 2.4-2.3-2.4-2.4 2.6-1.7-1.9Z"/><path d="m4.6 14 2.5 2.7 2.5-2.7 2.4 2.6 2.9-3.4 1.9-3.3L22.8 21H.8Z"/>',
  lantern: '<path d="M8 1.5h8v3H8zM8 19.5h8v3H8z"/><path d="M7.6 6C4 7.2 2 9.3 2 12s2 4.8 5.6 6C6.3 16.3 5.7 14.3 5.7 12s.6-4.3 1.9-6ZM16.4 6c1.3 1.7 1.9 3.7 1.9 6s-.6 4.3-1.9 6c3.6-1.2 5.6-3.3 5.6-6s-2-4.8-5.6-6ZM12 5.700c-2.6 0-4 2.9-4 6.300s1.4 6.3 4 6.3 4-2.9 4-6.3-1.4-6.3-4-6.300Z"/>',
  copper: '<path fill-rule="evenodd" d="M12 1.500A10.5 10.5 0 1 0 21.9 15.500l-4.2-1.400A6.1 6.1 0 1 1 17.7 9.900l4.2-1.400A10.5 10.5 0 0 0 12 1.500Z"/><circle cx="12" cy="12" r="2.9"/>',
};
/* Theme colours for the phone's own status bar: [day, night], the same values as the tokens in base.css. */
const SKY = { granite: ['#455164', '#374051'], harbor: ['#0770bf', '#1161a7'], summit: ['#1c8365', '#0d8657'], lantern: ['#9d0033', '#8c0015'], copper: ['#c2500c', '#bc5705'] };
const mark = (c, cls = 'mk') => `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${MARK[c]}</svg>`;
const ICON = {
  sun: '<circle cx="12" cy="12" r="4.6"/><path d="M11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM3.500 4.900l1.400-1.400 2.800 2.800-1.400 1.400zM16.300 17.700l1.400-1.400 2.800 2.800-1.400 1.400zM4.900 20.500l-1.400-1.400 2.800-2.800 1.400 1.400zM17.700 7.700l-1.400-1.400 2.800-2.800 1.400 1.400z"/>', moon: '<path d="M9.500 2.200A10 10 0 1 0 21.800 14.500 8.400 8.400 0 0 1 9.500 2.200Z"/>',
  swap: '<path d="M7 3 2 8l5 5V9.500h11v-3H7ZM17 11l5 5-5 5v-3.500H6v-3h11Z"/>', more: '<path d="M10.500 4h3v6.500H20v3h-6.500V20h-3v-6.500H4v-3h6.500Z"/>', less: '<path d="M4 10.500h16v3H4Z"/>',
  pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>', play: '<path d="M6 3.500v17L20.5 12Z"/>', skip: '<path d="M4 4v16l9-8Zm9 0v16l9-8Z"/>',
  check: '<path d="M9.6 18.7 3 12.200l2.6-2.6 4 3.9 8.9-8.9 2.6 2.600Z"/>', lock: '<path fill-rule="evenodd" d="M7 10V7.500a5 5 0 0 1 10 0V10h2v11H5V10Zm2.5 0h5V7.500a2.5 2.5 0 0 0-5 0Z"/>',
};
const icon = (n, s = 18) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${ICON[n]}</svg>`;

/* ---------- Telestrator ---------- */
const smooth = (pts) => { let d = `M${pts[0].map((v) => v.toFixed(1)).join(' ')}`; for (let i = 0; i < pts.length - 1; i++) { const p0 = pts[i - 1] || pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] || p2; d += `C${[p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]].map((v) => v.toFixed(1)).join(' ')}`; } return d; };
/** A quick hand-drawn loop around a box; the ends overshoot, the way a real pen does. */
function penLoop(x, y, w, hh) {
  const cx = x + w / 2, cy = y + hh / 2, pts = [];
  for (let a = -112; a <= 292; a += 18) { const t = (a + 112) / 404, r = 0.985 + 0.05 * Math.sin(a * 0.05) + 0.085 * t; pts.push([cx + Math.cos(a * Math.PI / 180) * w / 2 * r, cy + Math.sin(a * Math.PI / 180) * hh / 2 * r * (1 - 0.05 * t)]); }
  return [smooth(pts)];
}
function penArrow(x1, y1, x2, y2, bend = 16) {
  const mx = (x1 + x2) / 2 + bend, my = (y1 + y2) / 2, a = Math.atan2(y2 - my, x2 - mx), L = Math.min(20, Math.max(10, Math.hypot(x2 - x1, y2 - y1) * 0.2));
  const wing = (s) => [x2 - Math.cos(a + s) * L, y2 - Math.sin(a + s) * L], w1 = wing(0.62), w2 = wing(-0.55);
  return [smooth([[x1, y1], [mx - bend * 0.25, (y1 + my) / 2], [mx, my], [(mx + x2) / 2 + bend * 0.12, (my + y2) / 2], [x2, y2]]), `M${w1.map((v) => v.toFixed(1)).join(' ')}L${x2.toFixed(1)} ${y2.toFixed(1)}L${w2.map((v) => v.toFixed(1)).join(' ')}`];
}
/** Draws the marks the current view asked for: [data-pen=loop] on the target, [data-pen=arrow] between two elements. */
function drawPen(root, animate) {
  root.querySelectorAll('.pen').forEach((n) => n.remove());
  for (const el of root.querySelectorAll('[data-pen]')) {
    const host = el.closest('[data-pen-host]') || root, b = host.getBoundingClientRect(), r = el.getBoundingClientRect(); if (!r.width) continue;
    let paths;
    if (el.dataset.pen === 'loop') { const px = +(el.dataset.penX || 13), py = +(el.dataset.penY || 9); paths = penLoop(r.left - b.left - px, r.top - b.top - py, r.width + 2 * px, r.height + 2 * py); }
    else { const to = host.querySelector(el.dataset.penTo), q = to.getBoundingClientRect(), x = b.width * +(el.dataset.penAt || 0.62), down = el.dataset.penFrom === 'bottom'; paths = penArrow(x - 18, (down ? r.bottom + 8 : r.top - 8) - b.top, x + 14, (down ? q.top - 7 : q.bottom + 7) - b.top, down ? 20 : 26); }
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', `pen${animate ? ' draw' : ''}`); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = paths.map((d) => `<path pathLength="1" d="${d}"/>`).join(''); host.appendChild(s);
  }
}

/* ---------- Charts. One axis each, few marks, direct labels ---------- */
/** One starter's week on a shared 0 to 35 point scale: the bar runs floor to ceiling, the notch is the projection. */
const rangeBar = (s, max = 35) => (s.proj ? `<span class="rb" aria-hidden="true"><i style="left:${(100 * s.floor / max).toFixed(1)}%;width:${(100 * (Math.min(max, s.ceil) - s.floor) / max).toFixed(1)}%"></i><em style="left:${(100 * s.proj / max).toFixed(1)}%"></em></span>` : '<span class="rb" aria-hidden="true"></span>');

const xy = (v) => v.toFixed(1);
/** Points against what the usage was worth, week by week. Column = expected from usage, dot = scored. */
function usageChart(i, W = 340, H = 168) {
  const max = Math.ceil(Math.max(...i.games.flatMap((g) => [g.points, g.expected])) / 10) * 10, l = 24, b = 22, t = 8, iw = W - l - 4, ih = H - b - t, bw = iw / i.games.length;
  const y = (v) => t + ih * (1 - v / max), ticks = Array.from({ length: max / 10 + 1 }, (_, k) => k * 10);
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Points scored and points his usage was worth, weeks 1 to ${i.games.length}. The table below has every value.">
    ${ticks.map((v) => `<line class="gr" x1="${l}" x2="${W}" y1="${xy(y(v))}" y2="${xy(y(v))}"/><text class="ax" x="${l - 6}" y="${xy(y(v) + 4.5)}" text-anchor="end">${v}</text>`).join('')}
    ${i.games.map((g, k) => { const x = l + bw * k + bw / 2; return `<g class="wk" tabindex="0" role="img" data-tip="Week ${g.week}: scored ${g.points}, usage worth ${g.expected}, ${g.snaps}% of snaps" aria-label="Week ${g.week}, scored ${g.points}, usage worth ${g.expected}, ${g.snaps} percent of snaps"><rect class="hit" x="${xy(x - bw / 2)}" y="0" width="${xy(bw)}" height="${H}"/><path class="gap" d="M${xy(x)} ${xy(y(g.points))}V${xy(y(g.expected))}"/><circle class="pts" cx="${xy(x)}" cy="${xy(y(g.points))}" r="5"/><rect class="exp" x="${xy(x - 8)}" y="${xy(y(g.expected) - 1.75)}" width="16" height="3.5"/><text class="ax" x="${xy(x)}" y="${H - 5}" text-anchor="middle">${g.week}</text></g>`; }).join('')}
  </svg>`;
}
/** Market value, 24 months, single series. Labels the high and today. */
function valueChart(i, W = 340, H = 150) {
  const v = i.valueHistory, hi = Math.max(...v), lo = Math.min(...v), pad = (hi - lo) * 0.18, a = lo - pad, z = hi + pad, t = 20, b = 22, r = 46, ih = H - t - b, x = (k) => 2 + (W - r - 2) * k / (v.length - 1), y = (q) => t + ih * (1 - (q - a) / (z - a)), n = v.length - 1, k = v.indexOf(hi);
  const line = v.map((q, j) => `${j ? 'L' : 'M'}${xy(x(j))} ${xy(y(q))}`).join('');
  return `<svg class="chart value" viewBox="0 0 ${W} ${H}" role="img" aria-label="Market value over 24 months, from ${v[0].toLocaleString('en-US')} to ${v[n].toLocaleString('en-US')}, high of ${hi.toLocaleString('en-US')}." data-w="${W}" data-xs="${v.map((q, j) => xy(x(j))).join()}" data-ys="${v.map((q) => xy(y(q))).join()}" data-v="${v.join()}">
    <path class="area" d="${line}L${xy(x(n))} ${H - b}L${xy(x(0))} ${H - b}Z"/><line class="gr" x1="0" x2="${W}" y1="${H - b}" y2="${H - b}"/><path class="ln" d="${line}"/>
    ${k < n - 1 ? `<circle class="pk" cx="${xy(x(k))}" cy="${xy(y(hi))}" r="4"/><text class="lb" x="${xy(Math.max(26, x(k)))}" y="${xy(y(hi) - 9)}" text-anchor="middle">${hi.toLocaleString('en-US')} high</text>` : ''}
    <circle class="end" cx="${xy(x(n))}" cy="${xy(y(v[n]))}" r="5"/><text class="lb big" x="${xy(x(n) + 9)}" y="${xy(y(v[n]) + 5)}">${v[n].toLocaleString('en-US')}</text>
    <text class="ax" x="0" y="${H - 5}">24 months ago</text><text class="ax" x="${xy(x(12))}" y="${H - 5}" text-anchor="middle">12 months</text><text class="ax" x="${xy(x(n))}" y="${H - 5}" text-anchor="middle">Now</text>
    <g class="cross"><line y1="${t - 8}" y2="${H - b}"/><circle r="5"/></g></svg><p class="tip" id="tip-v" role="status">Slide along the line to read a month.</p>`;
}
/** Three plans over three years. The chosen plan is solid; the others stay as thin ranges so the overlap is visible. */
function outlookChart(o, chosen, W = 340, H = 210) {
  const max = 12, l = 30, b = 24, t = 10, ih = H - t - b, iw = W - l, y = (v) => t + ih * (1 - v / max), gw = iw / o.years.length;
  return `<svg class="chart outlook" viewBox="0 0 ${W} ${H}" role="img" aria-label="Title chance by year. ${o.plans.map((p) => `${p.name}: ${o.years.map((yr, k) => `${yr} ${p.low[k]} to ${p.high[k]} percent`).join(', ')}`).join('. ')}.">
    ${[0, 4, 8, 12].map((v) => `<line class="gr" x1="${l}" x2="${W}" y1="${xy(y(v))}" y2="${xy(y(v))}"/><text class="ax" x="${l - 6}" y="${xy(y(v) + 4.5)}" text-anchor="end">${v}%</text>`).join('')}
    ${o.years.map((yr, k) => { const cx = l + gw * k + gw / 2; const rest = o.plans.map((p, j) => [p, j]).filter(([, j]) => j !== chosen);
      const c = o.plans[chosen];
      return `${rest.map(([p], q) => { const x = cx + (q ? 30 : -30); return `<rect class="oth" x="${xy(x - 2)}" y="${xy(y(p.high[k]))}" width="4" height="${xy(y(p.low[k]) - y(p.high[k]))}"/><rect class="othm" x="${xy(x - 6)}" y="${xy(y(p.title[k]) - 1.5)}" width="12" height="3"/>`; }).join('')}
        <rect class="sel" x="${xy(cx - 11)}" y="${xy(y(c.high[k]))}" width="22" height="${xy(Math.max(3, y(c.low[k]) - y(c.high[k])))}"/><rect class="selm" x="${xy(cx - 11)}" y="${xy(y(c.title[k]) - 1.5)}" width="22" height="3"/>
        <text class="ax" x="${xy(cx)}" y="${H - 6}" text-anchor="middle">${yr}</text>`; }).join('')}
  </svg>`;
}
