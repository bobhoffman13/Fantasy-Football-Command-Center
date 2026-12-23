// War Room, the shared parts of the page: text helpers, magnets, grease pencil and motion.
(function () {
  const { P, first, last } = M;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), desk = matchMedia('(min-width: 1000px)');

  // ---------- words and numbers ----------
  const WORDS = 'No One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve'.split(' ');
  const word = (n, low) => { const w = WORDS[n] || String(n); return low ? w.toLowerCase() : w; };
  const ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const pct = (x) => (x > 0 && x < 1 ? 'under 1%' : `${Math.round(x)}%`);
  const chance = (x) => (x < 0.05 ? '<5%' : x > 0.95 ? '>95%' : `${Math.round(x * 20) * 5}%`); // nearest 5: the inputs do not support more
  const chanceSay = (x) => (x < 0.05 ? 'under 5%' : x > 0.95 ? 'over 95%' : `about ${Math.round(x * 20) * 5}%`);
  const n1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  const k = (x) => Math.round(x).toLocaleString('en-US');
  const signed = (x, d = 0) => { const v = d ? n1(Math.abs(x)) : k(Math.abs(x)); return (x > 0 ? '+' : x < 0 ? '\u2212' : '') + v; };
  const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

  // Letter widths of the strip face, per 1000 units. A name's width in ems lets CSS shrink the letters until it fits
  // the magnet, the way a label printer does, with no measuring at run time.
  const ADV = { 0: 461, 1: 253, 2: 407, 3: 432, 4: 418, 5: 422, 6: 443, 7: 367, 8: 451, 9: 441, a: 396, b: 425, c: 391, d: 425, e: 395, f: 267, g: 417, h: 416, i: 193, j: 193, k: 385, l: 193, m: 610, n: 416, o: 414, p: 425, q: 425, r: 288, s: 367, t: 286, u: 412, v: 400, w: 581, x: 371, y: 383, z: 340, A: 454, B: 443, C: 440, D: 450, E: 397, F: 382, G: 455, H: 459, I: 203, J: 300, K: 419, L: 374, M: 599, N: 442, O: 468, P: 428, Q: 471, R: 441, S: 416, T: 392, U: 460, V: 440, W: 666, X: 433, Y: 418, Z: 371, '-': 282, "'": 157, ' ': 143, '.': 177 };
  const em = (s) => ([...s].reduce((t, c) => t + (ADV[c] || 430), 0) / 1000).toFixed(2);

  // ---------- magnets ----------
  const STATE = { Questionable: ['q', 'questionable'], Out: ['o', 'out'], Bye: ['b', 'on bye'] };
  const dot = (st) => (STATE[st] ? `<i class="dot ${STATE[st][0]}"></i>` : '');
  const key = (...st) => `<p class="key">${st.map((s) => `<span>${dot(s)}${s === 'Bye' ? 'On bye' : s}</span>`).join('')}</p>`;
  function magnet({ k: kk, name, sub = '', val = '', st = '', cls = '', act = 'player', id = '', say, attr = '', extra = '' }) {
    return `<button type="button" class="strip ${cls}${STATE[st] ? ' flag' : ''}" data-k="${kk || id}" data-act="${act}" data-id="${id}" ${attr} style="--e:${em(name)}${extra}" aria-label="${say || `${sub} ${name}`}">${dot(st)}<span class="n">${name}</span><span class="d"><span>${sub}</span><span class="v">${val}</span></span></button>`;
  }
  const say = (id, more = '') => `${P[id].pos === 'DEF' ? P[id].name : P[id].name}, ${M.POS_ONE[P[id].pos]}${more ? `, ${more}` : ''}`;

  // ---------- grease pencil ----------
  // A mark is a closed shape whose width breathes, revealed along its centre line so it looks drawn, not faded in.
  let waxId = 0;
  function ribbon(pts, wt, seed) {
    const n = pts.length, a = [], b = [];
    for (let i = 0; i < n; i++) {
      const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)], d = Math.hypot(q.x - p.x, q.y - p.y) || 1, dx = (q.x - p.x) / d, dy = (q.y - p.y) / d, t = i / (n - 1);
      const w = (wt / 2) * Math.min(1, t * 9 + 0.35, (1 - t) * 6 + 0.25) * (0.84 + 0.2 * Math.sin(t * 11 + seed) + 0.12 * Math.sin(t * 41 + seed * 3)), j = 0.25 * Math.sin(i * 2.9 + seed * 7);
      a.push([pts[i].x - dy * (w + j), pts[i].y + dx * (w + j)]); b.push([pts[i].x + dy * (w - j), pts[i].y - dx * (w - j)]);
    }
    return `M${a.concat(b.reverse()).map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`;
  }
  const loop = (r, { pad = 7, seed = 1, turn = 1.12 } = {}) => {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, rx = r.w / 2 + pad, ry = r.h / 2 + pad, pts = [];
    for (let i = 0; i <= 90; i++) { const t = i / 90, a = -2.25 + t * turn * 2 * Math.PI, g = 1 + 0.02 * Math.sin(a * 1.3 + seed) + 0.055 * (t - 0.4), c = Math.cos(a), s = Math.sin(a), e = 2 / 3.4; pts.push({ x: cx + Math.sign(c) * Math.abs(c) ** e * rx * g + 1.5 * s, y: cy + Math.sign(s) * Math.abs(s) ** e * ry * (g + 0.02 * Math.sin(a + seed * 2)) }); }
    return pts;
  };
  const curve = (a, b, bow = 0) => { const mx = (a.x + b.x) / 2 + bow, my = (a.y + b.y) / 2, pts = []; for (let i = 0; i <= 40; i++) { const t = i / 40, u = 1 - t; pts.push({ x: u * u * a.x + 2 * u * t * mx + t * t * b.x, y: u * u * a.y + 2 * u * t * my + t * t * b.y }); } return pts; };
  function stroke(pts, { wt = 3.6, seed = 1, cls = '', delay = 0, ms = 520, draw = true } = {}) {
    const d = ribbon(pts, wt, seed); if (!draw || calm.matches) return `<path class="${cls}" d="${d}"/>`;
    const id = `wax${++waxId}`, line = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    return `<mask id="${id}" maskUnits="userSpaceOnUse" x="-40" y="-40" width="3000" height="6000"><polyline points="${line}" fill="none" stroke="#fff" stroke-width="${wt * 3.4}" pathLength="1" stroke-dasharray="1.02" stroke-linecap="round"><animate attributeName="stroke-dashoffset" from="1.02" to="0" begin="indefinite" dur="${ms}ms" data-delay="${delay}" calcMode="spline" keySplines=".45 0 .3 1" keyTimes="0;1" fill="freeze"/></polyline></mask><path class="${cls}" mask="url(#${id})" d="${d}"/>`;
  }
  // Marks a screen asks for. data-loop circles an element (or the parts named in data-loop, as one loop);
  // data-strike crosses a name out; data-to="#id" draws an arrow to that place.
  // Reading and drawing are separate steps so a redraw measures the page once.
  function readMarks(stage) {
    const base = stage.getBoundingClientRect(), box = (e) => { const r = e.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }; };
    const union = (es) => { const b = es.map(box), x = Math.min(...b.map((r) => r.x)), y = Math.min(...b.map((r) => r.y)); return { x, y, w: Math.max(...b.map((r) => r.x + r.w)) - x, h: Math.max(...b.map((r) => r.y + r.h)) - y }; };
    const strikes = $$('[data-strike]', stage).map((e) => { const t = $('.n', e) || e, g = document.createRange(); g.selectNodeContents(t); return { ...box(t), w: g.getBoundingClientRect().width }; });
    const loops = $$('[data-loop]', stage).map((e) => { const parts = e.dataset.loop ? $$(e.dataset.loop, e) : [e]; return parts.length ? { ...union(parts), pad: +e.dataset.pad || 7 } : null; }).filter((r) => r && r.w);
    const arrows = $$('[data-to]', stage).map((e) => { const t = $(e.dataset.to, stage); return t && { a: box(e), b: box(t), at: +e.dataset.at || 0.5, bow: +e.dataset.bow || 7 }; }).filter(Boolean);
    return { stage, strikes, loops, arrows };
  }
  function drawMarks({ stage, strikes, loops, arrows }, { draw = true } = {}) {
    const old = $(':scope > .wax', stage); let out = '', n = 0;
    for (const r of strikes) { const y = r.y + r.h / 2 + 1; out += stroke(Array.from({ length: 13 }, (_, i) => i / 12).map((q) => ({ x: r.x - 3 + q * (r.w + 7), y: y + Math.sin(q * 5 + 1) * 1.6 - q * 3 })), { wt: 2.8, seed: 3 + n, cls: 'on-strip', delay: 100 + 90 * n, ms: 220, draw }); n++; }
    for (const r of loops) { out += stroke(loop(r, { pad: r.pad, seed: 1 + n * 1.7 }), { delay: 160 + 180 * n, ms: 600, draw }); n++; }
    for (const { a, b, at, bow } of arrows) {
      const up = b.y < a.y, from = { x: a.x + a.w * at, y: up ? a.y - 3 : a.y + a.h + 4 }, to = { x: b.x + b.w * at, y: up ? b.y + b.h + 4 : b.y - 4 };
      const pts = curve(from, to, bow), tip = pts[40], back = pts[33], an = Math.atan2(tip.y - back.y, tip.x - back.x), wing = (s) => { const q = an + Math.PI + s * 0.52; return [tip, { x: tip.x + 6 * Math.cos(q), y: tip.y + 6 * Math.sin(q) }, { x: tip.x + 13 * Math.cos(q), y: tip.y + 13 * Math.sin(q) }]; };
      out += stroke(pts, { wt: 4, seed: 2 + n, delay: 140 + 220 * n, ms: 340, draw }) + stroke(wing(1), { wt: 3.8, seed: 4 + n, delay: 460 + 220 * n, ms: 110, draw }) + stroke(wing(-1), { wt: 3.8, seed: 5 + n, delay: 540 + 220 * n, ms: 110, draw }); n++;
    }
    if (old) old.remove(); if (!out) return;
    stage.insertAdjacentHTML('beforeend', `<svg class="wax" aria-hidden="true">${out}</svg>`);
    for (const a of $$('.wax animate', stage)) { a.parentNode.setAttribute('stroke-dashoffset', '1.02'); setTimeout(() => { try { a.beginElement(); } catch { /* the mark simply shows */ } }, +a.dataset.delay); }
  }
  const pencil = (stages, opt) => stages.map(readMarks).forEach((m) => drawMarks(m, opt));

  // ---------- motion ----------
  // Magnets that change place glide there. Only things with a data-k move; everything else just updates.
  const EASE = 'cubic-bezier(.2, .85, .25, 1)';
  function snapshot(root) { const m = new Map(); for (const e of $$('[data-k]', root)) { const r = e.getBoundingClientRect(); if (r.width) m.set(e.dataset.k, r); } return m; }
  const readPlaces = (root) => $$('[data-k]', root).map((e) => [e, e.getBoundingClientRect()]);
  function glide(places, before, { hero = new Set() } = {}) {
    if (calm.matches || !before.size) return;
    for (const [e, b] of places) {
      const a = before.get(e.dataset.k); if (!b.width) continue;
      if (!a) { e.animate([{ opacity: 0, transform: 'scale(1.05)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'ease-out' }); continue; }
      const x = a.left - b.left, y = a.top - b.top; if (Math.abs(x) < 1 && Math.abs(y) < 1) continue;
      const big = hero.has(e.dataset.k), z = e.style.zIndex; if (big) e.style.zIndex = 5;
      const sx = a.width / b.width, sy = a.height / b.height, near = Math.abs(sx - 1) < 0.02 && Math.abs(sy - 1) < 0.02, s0 = near ? '' : ` scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`;
      const frames = big ? [{ transform: `translate(${x}px, ${y}px)${s0}`, transformOrigin: '0 0' }, { transform: `translate(${x}px, ${y - 4}px)${near ? ' scale(1.05)' : s0}`, transformOrigin: '0 0', offset: 0.16 }, { transform: 'translate(0, -3px) scale(1.05)', transformOrigin: '0 0', offset: 0.84 }, { transform: 'none', transformOrigin: '0 0' }] : [{ transform: `translate(${x}px, ${y}px)${s0}`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }];
      e.animate(frames, { duration: big ? 560 : 380, easing: big ? 'cubic-bezier(.45, .05, .25, 1)' : EASE }).finished.then(() => { e.style.zIndex = z; }, () => {});
    }
  }
  // A copy of a magnet flies between two containers that clip their content (wall to pick line).
  function fly(node, from, to, done) {
    if (!node || !from || !to || calm.matches) { done && done(); return; }
    const b = to.getBoundingClientRect(); node.removeAttribute('data-k'); node.setAttribute('aria-hidden', 'true'); node.tabIndex = -1;
    Object.assign(node.style, { position: 'fixed', left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, margin: 0, zIndex: 50, pointerEvents: 'none', transformOrigin: '0 0' });
    const holder = document.createElement('div'); holder.className = 'col'; Object.assign(holder.style, { position: 'fixed', inset: '0 auto auto 0', width: `${from.width}px`, zIndex: 50, pointerEvents: 'none' }); holder.append(node); document.body.append(holder);
    to.style.opacity = 0;
    const x = b.left - from.left, y = b.top - from.top, s = b.width / from.width;
    const a = node.animate([{ transform: 'none' }, { transform: 'translate(0, -5px) scale(1.07)', offset: 0.22 }, { transform: `translate(${x}px, ${y - 4}px) scale(${s * 1.04})`, offset: 0.88 }, { transform: `translate(${x}px, ${y}px) scale(${s})` }], { duration: 640, easing: 'cubic-bezier(.45, .05, .25, 1)' });
    const end = () => { holder.remove(); to.style.opacity = ''; done && done(); }; a.finished.then(end, end);
  }
  // The selected tab is a magnet too: it slides to its new place in the tray.
  function slide(box, from, to) {
    if (!box || !from || !to || from === to || calm.matches) return;
    const o = box.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect(); if (!a.width || !b.width) return;
    const m = document.createElement('i'); m.className = 'mag'; Object.assign(m.style, { left: `${a.left - o.left}px`, top: `${a.top - o.top}px`, width: `${a.width}px`, height: `${a.height}px` }); box.prepend(m); to.classList.add('arriving');
    const end = () => { m.remove(); to.classList.remove('arriving'); };
    m.animate([{ transform: 'none' }, { transform: `translateX(${b.left - a.left}px)` }], { duration: 240, easing: EASE }).finished.then(end, end);
  }

  window.UI = { $, $$, calm, desk, word, ord, pct, chance, chanceSay, n1, k, signed, list, em, dot, key, magnet, say, pencil, readMarks, drawMarks, snapshot, readPlaces, glide, fly, slide };
})();
