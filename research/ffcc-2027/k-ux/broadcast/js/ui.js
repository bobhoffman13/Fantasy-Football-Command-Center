/* Shared by the screens. A screen registers itself in VIEW: { html(): {html, l3, league}, act: {...}, on(), off() }. */
const VIEW = {}, ACT = {};
const vw = () => document.documentElement.clientWidth, vh = () => window.innerHeight, wide = () => vw() >= 1000, land = () => !wide() && vh() < 480 && vw() >= 560, short = () => vh() < 720 && !wide();
/* The notch takes a strip on each side in landscape, and only CSS knows how wide. Read once per render, before anything changes. */
let IN = [0, 0], DESK = 96;
function measure() { const s = getComputedStyle(document.body); IN = [parseFloat(s.scrollPaddingLeft) || 0, parseFloat(s.scrollPaddingRight) || 0]; DESK = document.getElementById('desk').offsetHeight || 96; }
const pad = () => Math.max(14, ...IN);
const edge = () => (wide() ? 28 : land() ? 14 : pad()); // the padding a stage really has
const col = (id) => COLOR[id];
/** Width the big type may fill. On a desk screen the picture takes the left part; in landscape both halves are as wide as a phone. */
const SPLIT = 0.57;
const stageW = () => (wide() ? Math.floor(vw() * SPLIT) - 56 : land() ? Math.floor((vw() - IN[0] - IN[1]) / 2) - 28 : vw() - 2 * pad());
const plural = (n, one, many = one + 's') => `${words[n] || n} ${n === 1 ? one : many}`;
const Cap = (s) => s[0].toUpperCase() + s.slice(1);
const data = (o) => Object.entries(o || {}).map(([k, v]) => ` data-${k}="${h(v)}"`).join('');
/** The lower third: what we say, and the one action. `quiet` is a second, plain action. */
const l3 = ({ b, s = '', cap, act, d, off = false, quiet, qact, qd, qlabel }) => `<div class="l3 in"><div class="l3-text"><b>${b}</b>${s ? `<span>${s}</span>` : ''}</div>${quiet ? `<button class="quiet" data-act="${qact}"${data(qd)}${qlabel ? ` aria-label="${h(qlabel)}"` : ''}>${quiet}</button>` : ''}${cap ? `<button class="cap" data-act="${act}"${data(d)}${off ? ' disabled' : ''}>${cap}</button>` : ''}</div>`;
/** The one sentence that stays until Sleeper has it, the same on every screen that shows it. */
const setStrap = (n, more) => l3({ b: `${n} to set in Sleeper`, s: 'Tick each one when Sleeper has it', ...more });
/* On a phone the detail starts below the fold, so a change of screen paints the picture first and fills the rest a frame later. */
let lazy = false, waiting = '';
const split = (cls, stage, detail) => { waiting = lazy ? detail : ''; return `<div class="split ${cls}">${stage}<div class="detail">${lazy ? '' : detail}</div></div>`; };
const fillDetail = () => { if (!waiting) return; const el = document.querySelector('#view .detail'); if (el) el.innerHTML = waiting; waiting = ''; };
const SAMPLE = '<span class="smp">Sample data</span>';
const strip = (id, more = '') => `<p class="strip"><span class="who">${mark(col(id), 'mk-s')}<b>${LG[id].name}</b>${more ? `<span>${more}</span>` : ''}</span>${SAMPLE}</p>`;
const names = (n) => { const i = n.indexOf(' '); return [n.slice(0, i), n.slice(i + 1)]; };
/** How high a fitted headline is, from its own numbers. */
const blockH = (html) => sum([...html.matchAll(/font-size:([\d.]+)px/g)], (m) => +m[1] * 0.98);
/** A chance on the wall: the level with its doubt, or a word near the ends. */
const levelHtml = (x) => (near(x) ? `<b>${win5(x)}<small>%</small></b><span>±${GIVE}</span>` : `<b>${win5(x)}<small>%</small></b><span>${x > 90 ? 'or more' : 'or less'}</span>`);
