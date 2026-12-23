/* Shared by the seven screens. A screen registers itself in VIEW: { html(): {html, l3, league}, act: {...}, on(), off() }. */
const VIEW = {};
const vw = () => document.documentElement.clientWidth, vh = () => window.innerHeight, wide = () => vw() >= 1000, short = () => vh() < 720 && !wide();
const PAD = 14;
const col = (id) => COLOR[id];
/** Width the big type may fill. On a desk screen the picture takes the left part and the detail the right part. */
const SPLIT = 0.57;
const stageW = () => (wide() ? Math.floor(vw() * SPLIT) - 2 * 28 : vw() - 2 * PAD);
const plural = (n, one, many = one + 's') => `${words[n] || n} ${n === 1 ? one : many}`;
const Cap = (s) => s[0].toUpperCase() + s.slice(1);
const data = (o) => Object.entries(o || {}).map(([k, v]) => ` data-${k}="${h(v)}"`).join('');
/** The lower third: what we say, and the one action. `quiet` is a second, plain action. */
const l3 = ({ b, s = '', cap, act, d, off = false, quiet, qact, qd, qlabel }) => `<div class="l3 in"><div class="l3-text"><b>${b}</b>${s ? `<span>${s}</span>` : ''}</div>${quiet ? `<button class="quiet" data-act="${qact}"${data(qd)}${qlabel ? ` aria-label="${h(qlabel)}"` : ''}>${quiet}</button>` : ''}${cap ? `<button class="cap" data-act="${act}"${data(d)}${off ? ' disabled' : ''}>${cap}</button>` : ''}</div>`;
/** Every screen but Home: the picture, then what stands behind it. */
/* On a phone the detail starts below the fold, so a change of screen paints the picture first and fills the rest a frame later. */
let lazy = false, waiting = '';
const split = (cls, stage, detail) => { waiting = lazy ? detail : ''; return `<div class="split ${cls}">${stage}<div class="detail">${lazy ? '' : detail}</div></div>`; };
const fillDetail = () => { if (!waiting) return; const el = document.querySelector('#view .detail'); if (el) el.innerHTML = waiting; waiting = ''; };
const strip = (id, right = '') => `<p class="strip"><span class="who">${mark(col(id), 'mk-s')}<b>${LG[id].name}</b></span><span>${right}</span></p>`;
const names = (n) => { const i = n.indexOf(' '); return [n.slice(0, i), n.slice(i + 1)]; };
const ACT = {};
