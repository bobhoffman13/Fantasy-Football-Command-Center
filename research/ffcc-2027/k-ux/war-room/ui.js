// War Room, the shared parts of the page: text helpers, magnets, grease pencil and motion.
(function () {
  const { P, first, last } = M;
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), desk = matchMedia('(min-width: 1000px)');

  // ---------- words and numbers ----------
  const WORDS = 'No One Two Three Four Five Six Seven Eight Nine Ten Eleven Twelve'.split(' ');
  const word = (n, low) => { const w = WORDS[n] || String(n); return low ? w.toLowerCase() : w; };
  const ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const chance = (x) => (x < 0.05 ? '<5%' : x > 0.95 ? '>95%' : `${Math.round(x * 20) * 5}%`); // nearest 5: the inputs do not support more
  const chanceSay = (x) => (x < 0.05 ? 'under 5%' : x > 0.95 ? 'over 95%' : `about ${Math.round(x * 20) * 5}%`);
  const odds = (x) => (x < 0.56 ? 'a coin flip' : x < 0.6 ? 'barely better than even' : x < 0.7 ? 'about 2 in 3' : x < 0.78 ? 'about 3 in 4' : 'about 4 in 5');
  const n1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  const k = (x) => String(Math.round(x)).replace(/\B(?=(\d{3})+$)/g, ','); // the browser's own formatter takes 10 ms to start
  const signed = (x, d = 0) => { const v = d ? n1(Math.abs(x)) : k(Math.abs(x)); return (+v === 0 ? '' : x > 0 ? '+' : '\u2212') + v; };
  const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

  // Letter widths of the strip face, per 1000 units. A name's width in ems lets CSS shrink the letters until it fits
  // the magnet, the way a label printer does, with no measuring at run time.
  const ADV = { 0: 461, 1: 253, 2: 407, 3: 432, 4: 418, 5: 422, 6: 443, 7: 367, 8: 451, 9: 441, a: 396, b: 425, c: 391, d: 425, e: 395, f: 267, g: 417, h: 416, i: 193, j: 193, k: 385, l: 193, m: 610, n: 416, o: 414, p: 425, q: 425, r: 288, s: 367, t: 286, u: 412, v: 400, w: 581, x: 371, y: 383, z: 340, A: 454, B: 443, C: 440, D: 450, E: 397, F: 382, G: 455, H: 459, I: 203, J: 300, K: 419, L: 374, M: 599, N: 442, O: 468, P: 428, Q: 471, R: 441, S: 416, T: 392, U: 460, V: 440, W: 666, X: 433, Y: 418, Z: 371, '-': 282, "'": 157, ' ': 143, '.': 177 };
  const em = (s) => ([...s].reduce((t, c) => t + (ADV[c] || 430), 0) / 1000).toFixed(2);

  // ---------- magnets ----------
  const STATE = { Questionable: ['q', 'questionable'], Out: ['o', 'out'], Bye: ['b', 'on bye'] };
  const dot = (st) => (STATE[st] ? `<i class="dot ${STATE[st][0]}"></i>` : '');
  const key = (...st) => `<p class="key">${st.map((s) => `<span>${dot(s)}${s === 'Bye' ? 'On bye' : s}</span>`).join('')}</p>`;
  const say = (id, more = '') => `${P[id].name}, ${M.POS_ONE[P[id].pos]}${more ? `, ${more}` : ''}`;
  // A name magnet. `k` lets it travel between screens; leave it out for copies.
  function magnet(id, { k: kk = `p-${id}`, sub = first(id), val = '', st = '', cls = '', act = 'player', attr = '', tell = '' } = {}) {
    const n = last(id);
    return `<button type="button" class="strip ${cls}" ${kk ? `data-k="${kk}"` : ''} data-act="${act}" data-id="${id}" ${attr} style="--e:${em(n)}" aria-label="${say(id, [STATE[st] && STATE[st][1], tell].filter(Boolean).join(', '))}"><span class="n">${n}</span><span class="d"><span>${sub}</span>${dot(st)}<span class="v">${val}</span></span></button>`;
  }

  // ---------- grease pencil ----------
  // A mark is a closed shape whose width breathes, revealed along its centre line so it looks drawn, not faded in.
  let waxId = 0;
  function ribbon(pts, wt, seed) {
    const n = pts.length, a = [], b = [];
    for (let i = 0; i < n; i++) {
      const p = pts[Math.max(0, i - 1)], q = pts[Math.min(n - 1, i + 1)], d = Math.hypot(q.x - p.x, q.y - p.y) || 1, dx = (q.x - p.x) / d, dy = (q.y - p.y) / d, t = i / (n - 1);
      const w = (wt / 2) * Math.min(1, t * 9 + 0.45, (1 - t) * 6 + 0.35) * (0.86 + 0.18 * Math.sin(t * 11 + seed) + 0.1 * Math.sin(t * 41 + seed * 3)), j = 0.2 * Math.sin(i * 2.9 + seed * 7);
      a.push([pts[i].x - dy * (w + j), pts[i].y + dx * (w + j)]); b.push([pts[i].x + dy * (w - j), pts[i].y - dx * (w - j)]);
    }
    return `M${a.concat(b.reverse()).map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}Z`;
  }
  const loop = (r, { pad = 7, seed = 1, turn = 1.12 } = {}) => {
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2, rx = r.w / 2 + pad, ry = r.h / 2 + pad, pts = [];
    for (let i = 0; i <= 90; i++) { const t = i / 90, a = -2.25 + t * turn * 2 * Math.PI, g = 1 + 0.03 * Math.sin(a * 1.3 + seed) + 0.05 * (t - 0.45), c = Math.cos(a), s = Math.sin(a), e = 2 / 2.8; pts.push({ x: cx + Math.sign(c) * Math.abs(c) ** e * rx * g + 1.5 * s, y: cy + Math.sign(s) * Math.abs(s) ** e * ry * (g + 0.03 * Math.sin(a + seed * 2)) }); }
    return pts;
  };
  const curve = (a, b, bow = 0) => { const L = Math.hypot(b.x - a.x, b.y - a.y) || 1, mx = (a.x + b.x) / 2 - ((b.y - a.y) / L) * bow, my = (a.y + b.y) / 2 + ((b.x - a.x) / L) * bow, n = Math.max(8, Math.min(40, Math.round(L / 3))), pts = []; for (let i = 0; i <= n; i++) { const t = i / n, u = 1 - t; pts.push({ x: u * u * a.x + 2 * u * t * mx + t * t * b.x, y: u * u * a.y + 2 * u * t * my + t * t * b.y }); } return pts; };
  function stroke(pts, { wt = 3.6, seed = 1, cls = '', delay = 0, ms = 300, draw = true } = {}) {
    const d = ribbon(pts, wt, seed); if (!draw) return `<path class="${cls}" d="${d}"/>`;
    const id = `wax${++waxId}`, xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x = Math.min(...xs) - 9, y = Math.min(...ys) - 9;
    return `<mask id="${id}" maskUnits="userSpaceOnUse" x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${(Math.max(...xs) - x + 9).toFixed(0)}" height="${(Math.max(...ys) - y + 9).toFixed(0)}"><polyline points="${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}" fill="none" stroke="#fff" stroke-width="${wt * 3.4}" pathLength="1" stroke-dasharray="1.02" stroke-dashoffset="1.02" stroke-linecap="round" data-delay="${delay}" data-ms="${ms}"/></mask><path class="${cls}" mask="url(#${id})" d="${d}"/>`;
  }
  // Figures as one person writes them: a few strokes each, in a box 1 high.
  const PEN = {
    0: [[[0.42, 0.05], [0.16, 0.16], [0.07, 0.55], [0.2, 0.93], [0.44, 0.9], [0.56, 0.5], [0.46, 0.12], [0.3, 0.05]]],
    1: [[[0.06, 0.26], [0.3, 0.04]], [[0.3, 0.04], [0.28, 0.5], [0.25, 0.97]]],
    2: [[[0.08, 0.24], [0.24, 0.05], [0.47, 0.13], [0.42, 0.44], [0.22, 0.7], [0.06, 0.92]], [[0.06, 0.92], [0.3, 0.9], [0.56, 0.93]]],
    3: [[[0.08, 0.13], [0.32, 0.04], [0.49, 0.19], [0.4, 0.38], [0.22, 0.45]], [[0.22, 0.45], [0.46, 0.52], [0.53, 0.75], [0.34, 0.95], [0.05, 0.86]]],
    4: [[[0.36, 0.04], [0.2, 0.34], [0.04, 0.62]], [[0.04, 0.62], [0.3, 0.61], [0.58, 0.58]], [[0.43, 0.36], [0.41, 0.7], [0.36, 0.98]]],
    5: [[[0.52, 0.05], [0.34, 0.07], [0.16, 0.07]], [[0.16, 0.07], [0.13, 0.25], [0.1, 0.43]], [[0.1, 0.43], [0.36, 0.38], [0.53, 0.6], [0.42, 0.88], [0.2, 0.96], [0.03, 0.87]]],
    6: [[[0.44, 0.04], [0.18, 0.32], [0.07, 0.7], [0.22, 0.95], [0.46, 0.87], [0.49, 0.62], [0.3, 0.5], [0.1, 0.66]]],
    7: [[[0.05, 0.08], [0.28, 0.08], [0.53, 0.05]], [[0.53, 0.05], [0.33, 0.45], [0.18, 0.97]]],
    8: [[[0.46, 0.15], [0.26, 0.04], [0.1, 0.18], [0.22, 0.39], [0.42, 0.56], [0.5, 0.78], [0.3, 0.96], [0.08, 0.82], [0.17, 0.58], [0.4, 0.38], [0.46, 0.15]]],
    9: [[[0.48, 0.2], [0.28, 0.05], [0.08, 0.24], [0.2, 0.45], [0.42, 0.4], [0.49, 0.18]], [[0.49, 0.18], [0.47, 0.56], [0.34, 0.97]]],
    '+': [[[0.28, 0.26], [0.27, 0.52], [0.26, 0.78]], [[0.03, 0.53], [0.27, 0.52], [0.52, 0.5]]],
  };
  const PEN_W = { 1: 0.44, '+': 0.62 };
  const spline = (c, steps = 7) => { const pts = []; for (let i = 0; i < c.length - 1; i++) { const p0 = c[i - 1] || c[i], p1 = c[i], p2 = c[i + 1], p3 = c[i + 2] || c[i + 1]; for (let s = i ? 1 : 0; s <= steps; s++) { const t = s / steps, t2 = t * t, t3 = t2 * t, f = (a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3); pts.push([f(0), f(1)]); } } return pts; };
  // Writes a number so that it is centred on x, with its foot at y.
  function figures(text, x, y, h, { wt = h / 7.4, seed = 1, delay = 0, draw = true, cls = '', align = 0.5 } = {}) {
    const w = [...text].reduce((t, c) => t + (PEN_W[c] || 0.66) * h, 0); let cx = x - w * align, out = '';
    [...text].forEach((c, i) => { const lean = 0.07 * Math.sin(i * 2.3 + seed); for (const [j, s] of (PEN[c] || []).entries()) out += `<path d="${ribbon(spline(s).map(([a, b]) => ({ x: cx + (a + lean * (1 - b)) * h, y: y - h + b * h + 0.05 * h * Math.sin(i * 1.7 + seed) })), wt, seed + i + j)}"/>`; cx += (PEN_W[c] || 0.66) * h; });
    return `<g class="${cls}"${draw ? ` data-write="${delay}"` : ''}>${out}</g>`;
  }
  // Draws every mark a screen asks for, in the order the elements appear:
  // data-loop circles an element (or the parts it names), data-strike crosses a name out, data-rule draws a target line,
  // data-to="#id" draws an arrow to that place, data-num writes a number in the element's box.
  function pencil(stage, { draw = true, wait = 60 } = {}) {
    if (!stage) return; if (calm.matches) draw = false;
    const old = $(':scope > .wax', stage); if (old) old.remove();
    const marks = $$('[data-loop], [data-strike], [data-rule], [data-to], [data-num], [data-tick], [data-rise], [data-rule-under]', stage); if (!marks.length) return;
    // Where an element will rest, not where it is while it glides: offsets ignore transforms.
    const box = (e) => { let x = 0, y = 0; for (let n = e; n && n !== stage; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; } return { x, y, w: e.offsetWidth, h: e.offsetHeight }; };
    const union = (es) => { const b = es.map(box), x = Math.min(...b.map((r) => r.x)), y = Math.min(...b.map((r) => r.y)); return { x, y, w: Math.max(...b.map((r) => r.x + r.w)) - x, h: Math.max(...b.map((r) => r.y + r.h)) - y }; };
    const step = Math.min(70, 240 / marks.length); let out = '', n = 0;
    for (const e of marks) {
      const s = e.dataset, at = wait + step * n, seed = 1 + n * 1.7;
      if (!e.offsetWidth) continue; // not on the board right now
      if (s.strike !== undefined) { const t = $('.n', e) || e, r = box(t), g = document.createRange(); g.selectNodeContents(t); const w = g.getBoundingClientRect().width * (r.w / (t.getBoundingClientRect().width || r.w)), y = r.y + r.h / 2 + 1; out += stroke(curve({ x: r.x - 4, y: y + 2 }, { x: r.x + w + 5, y: y - 2 }, -2.5), { wt: 3, seed, cls: 'on-strip', delay: at, ms: 180, draw }); }
      if (s.loop !== undefined) { const parts = s.loop ? $$(s.loop, e) : [e], r = parts.length ? union(parts) : null; if (r && r.w) out += stroke(loop(r, { pad: s.pad ? +s.pad : 6, seed }), { delay: at, ms: 340, draw }); }
      if (s.rule !== undefined) { const r = box(e); out += stroke(curve({ x: r.x, y: r.y + 1 }, { x: r.x + r.w, y: r.y - 1 }, 1.5), { wt: 3.4, seed, delay: at, ms: 160, draw }); }
      if (s.ruleUnder !== undefined) { const r = box(e), q = [...e.getClientRects()].pop(), x = r.x + q.left - e.getBoundingClientRect().left; out += stroke(curve({ x: x - 2, y: r.y + r.h + 3 }, { x: x + q.width + 4, y: r.y + r.h + 1 }, 2.5), { wt: 3.6, seed, delay: at, ms: 220, draw }); }
      if (s.rise !== undefined) { const r = box(e), x = r.x + r.w / 2, w = Math.min(6.5, r.w / 2); out += stroke(curve({ x: x - 0.6, y: r.y + r.h }, { x: x + 0.6, y: r.y }, 1), { wt: 3.2, seed, delay: at, ms: 130, draw }) + [-1, 1].map((q) => stroke([0, 0.5, 1].map((f) => ({ x: x + 0.6 + q * f * w, y: r.y + f * w * 1.1 })), { wt: 3, seed: seed + q, delay: at + 100, ms: 70, draw })).join(''); }
      if (s.tick !== undefined) { const r = box(e); out += stroke([[0, 0.55], [0.18, 0.72], [0.36, 0.95], [0.62, 0.5], [1, 0.02]].map(([a, b]) => ({ x: r.x + a * r.w, y: r.y + b * r.h })), { wt: 3.4, seed, delay: at, ms: 180, draw }); }
      if (s.num !== undefined) { const r = box(e); out += figures(s.num, r.x + r.w / 2, r.y + r.h, r.h, { seed, delay: at + 120, draw }); }
      if (s.to !== undefined) {
        const t = $(s.to, stage); if (t) {
          const a = box(e), b = box(t), flat = Math.abs(b.x + b.w / 2 - a.x - a.w / 2) > Math.abs(b.y + b.h / 2 - a.y - a.h / 2) || (s.flat !== undefined && Math.abs(b.y - a.y) < b.h), up = b.y < a.y, west = b.x < a.x;
          const from = flat ? { x: west ? a.x - 2 : a.x + a.w + 2, y: a.y + a.h / 2 } : { x: a.x + a.w / 2, y: up ? a.y - 2 : a.y + a.h + 2 }, to = flat ? { x: west ? b.x + b.w + 4 : b.x - 4, y: b.y + b.h / 2 } : { x: b.x + b.w / 2, y: up ? b.y + b.h + 4 : b.y - 4 };
          const len = Math.hypot(to.x - from.x, to.y - from.y); if (len < 5) { n++; continue; }
          const pts = curve(from, to, Math.min(+s.bow || 5, len / 5)), tip = pts[pts.length - 1], back = pts[Math.max(0, pts.length - 4)], an = Math.atan2(tip.y - back.y, tip.x - back.x), wing = Math.min(11, len * 0.6);
          out += stroke(pts, { wt: 3.6, seed, delay: at, ms: 180, draw }) + [1, -1].map((q) => { const z = an + Math.PI + q * 0.6; return stroke([0, 0.5, 1].map((f) => ({ x: tip.x + f * wing * Math.cos(z), y: tip.y + f * wing * Math.sin(z) })), { wt: 3.4, seed: seed + q, delay: at + 150, ms: 70, draw }); }).join('');
        }
      }
      n++;
    }
    if (!out) return;
    stage.insertAdjacentHTML('beforeend', `<svg class="wax" aria-hidden="true">${out}</svg>`);
    if (!draw) return;
    for (const p of $$('.wax polyline', stage)) { const path = p.parentNode.nextElementSibling; p.animate([{ strokeDashoffset: 1.02 }, { strokeDashoffset: 0 }], { duration: +p.dataset.ms, delay: +p.dataset.delay, easing: 'cubic-bezier(.45, 0, .3, 1)', fill: 'both' }).finished.then(() => path.removeAttribute('mask'), () => {}); }
    for (const g of $$('.wax [data-write]', stage)) g.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110, delay: +g.dataset.write, fill: 'backwards' });
  }

  // ---------- motion ----------
  // Magnets that change place glide there. Only things with a data-k move; everything else just updates.
  const EASE = 'cubic-bezier(.2, .85, .25, 1)';
  const seen = (r) => r.width && r.bottom > -60 && r.top < innerHeight + 60;
  // Magnets in a part of the page that is still off screen are left alone: asking where they are would lay them out.
  const near = (root) => { const off = new Set($$('.lazy', root).filter((e) => !seen(e.getBoundingClientRect()))); return $$('[data-k]', root).filter((e) => !off.size || !off.has(e.closest('.lazy'))); };
  function snapshot(root) { const m = new Map(); for (const e of near(root)) { const r = e.getBoundingClientRect(); if (seen(r)) m.set(e.dataset.k, r); } return m; }
  function glide(root, before, { hero = null, fresh = true } = {}) {
    if (calm.matches || !$$('[data-k]', root).some((e) => before.has(e.dataset.k))) return; // nobody on both boards
    const jobs = []; let news = 0; // read everything first, then start the animations
    for (const e of near(root)) { const b = e.getBoundingClientRect(); if (seen(b) || e.dataset.k === hero) { const a = before.get(e.dataset.k); if (!a) news++; jobs.push([e, a, b]); } }
    for (const [e, a, b] of jobs) {
      if (!b.width) continue;
      if (!a) { if (fresh && news < 9) e.animate([{ opacity: 0, transform: 'scale(1.06)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' }); continue; }
      const x = a.left - b.left, y = a.top - b.top, sx = a.width / b.width, sy = a.height / b.height, flat = Math.abs(sx - 1) < 0.02 && Math.abs(sy - 1) < 0.02; if (Math.abs(x) < 1 && Math.abs(y) < 1 && flat) continue;
      const s0 = flat ? '' : ` scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`, o = '0 0', big = e.dataset.k === hero;
      const frames = big ? [{ transform: `translate(${x}px, ${y}px)${s0}`, transformOrigin: o }, { transform: `translate(${x}px, ${y - 5}px)${flat ? ' scale(1.05)' : s0}`, transformOrigin: o, offset: 0.14 }, { transform: 'translate(0, -4px) scale(1.02)', transformOrigin: o, offset: 0.86 }, { transform: 'none', transformOrigin: o }] : [{ transform: `translate(${x}px, ${y}px)${s0}`, transformOrigin: o }, { transform: 'none', transformOrigin: o }];
      if (big) e.classList.add('flying');
      e.animate(frames, { duration: big ? 460 : 360, easing: big ? 'cubic-bezier(.45, .05, .25, 1)' : EASE }).finished.then(() => e.classList.remove('flying'), () => e.classList.remove('flying'));
    }
  }
  // A copy of a magnet flies between two containers that clip their content (wall to pick line).
  function fly(node, from, to, done) {
    if (!node || !from || !to || calm.matches) { done && done(); return; }
    const b = to.getBoundingClientRect(); node.removeAttribute('data-k'); node.removeAttribute('id'); node.setAttribute('aria-hidden', 'true'); node.tabIndex = -1;
    const holder = document.createElement('div'); holder.className = 'col flight'; holder.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px;--w:${from.width}px`; holder.append(node); document.body.append(holder);
    to.style.opacity = 0;
    const x = b.left - from.left, y = b.top - from.top, s = b.width / from.width;
    const a = holder.animate([{ transform: 'none' }, { transform: 'translate(0, -5px) scale(1.07)', offset: 0.2 }, { transform: `translate(${x}px, ${y - 4}px) scale(${s * 1.04})`, offset: 0.88 }, { transform: `translate(${x}px, ${y}px) scale(${s})` }], { duration: 560, easing: 'cubic-bezier(.45, .05, .25, 1)' });
    const end = () => { holder.remove(); to.style.opacity = ''; done && done(); }; a.finished.then(end, end);
  }
  // The selected tab is a magnet too: it slides to its new place in the tray.
  function slide(box, from, to) {
    if (!box || !from || !to || from === to || calm.matches) return;
    const o = box.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect(); if (!a.width || !b.width) return;
    const m = document.createElement('i'); m.className = 'mag'; Object.assign(m.style, { left: `${a.left - o.left - box.clientLeft}px`, top: `${a.top - o.top - box.clientTop}px`, width: `${a.width}px`, height: `${a.height}px` }); box.prepend(m); to.classList.add('arriving');
    const end = () => { m.remove(); to.classList.remove('arriving'); };
    m.animate([{ transform: 'none' }, { transform: `translate(${b.left - a.left}px, ${b.top - a.top}px)` }], { duration: 220, easing: EASE }).finished.then(end, end);
  }

  const root = document.documentElement, night = matchMedia('(prefers-color-scheme: dark)');
  const dark = () => (root.dataset.theme ? root.dataset.theme === 'dark' : night.matches);
  const mmss = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
  // Changes only what differs, so pins and bars can slide to their new place.
  function morph(box, html) {
    const t = document.createElement('template'); t.innerHTML = html;
    const same = (a, b) => a.nodeName === b.nodeName && a.childNodes.length === b.childNodes.length && [...a.childNodes].every((c, i) => same(c, b.childNodes[i]));
    const put = (a, b) => { if (a.nodeType === 3) { if (a.data !== b.data) a.data = b.data; return; } for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value); [...a.childNodes].forEach((c, i) => put(c, b.childNodes[i])); };
    const A = [...box.childNodes], B = [...t.content.childNodes];
    if (A.length === B.length && A.every((a, i) => same(a, B[i]))) A.forEach((a, i) => put(a, B[i])); else box.replaceChildren(t.content);
  }

  window.UI = { $, $$, calm, desk, night, dark, mmss, morph, word, ord, chance, chanceSay, odds, n1, k, signed, list, em, dot, key, magnet, say, pencil, snapshot, glide, fly, slide };
})();
