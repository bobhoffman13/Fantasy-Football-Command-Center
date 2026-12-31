// The refresh buttons and their progress: a card in Setup, and a small button beside a list's age on other screens.
import { div, span, btn, el, mount, toast } from '../lib/dom.js';
import { startRefresh, refreshState, isRefreshing, refreshReady, onRefresh, getRefreshUrl, setRefreshUrl, checkConnection } from '../refresh.js';
import { SCOPES, PHASES, FINAL, cleanUrl, diagnose, statusLines } from '../lib/refreshflow.js';
import { relativeTime } from '../lib/format.js';

const ICON = { complete: '✓', nochange: '=', failed: '⚠', unavailable: '⚠' };
const SHOW_RESULT_MS = 10 * 60 * 1000; // beside a list, an old result is only noise

function progress(job) {
  if (!job?.phase) return null;
  const end = FINAL.has(job.phase);
  return div({ class: `refresh-now refresh-${job.phase}` },
    end ? span({ class: 'health-icon', 'aria-hidden': 'true' }, ICON[job.phase]) : div({ class: 'spinner spinner-sm', 'aria-hidden': 'true' }),
    span({}, el('strong', {}, PHASES[job.phase]), end && job.message ? ` · ${job.message}` : end ? '' : ` · ${SCOPES[job.scope]}`));
}

// Keeps a piece of the screen in step with the refresh for as long as it is on the screen.
// Pieces that have left the screen are forgotten at the next change or the next new piece.
const shown = new Set(); // { node, paint, seen, at }
let listening = false;
const NOT_MOUNTED_MS = 30000; // a new piece is put on the screen a moment after it is made
function tidy() {
  for (const s of shown) {
    if (s.node.isConnected) s.seen = true;
    else if (s.seen || Date.now() - s.at > NOT_MOUNTED_MS) shown.delete(s);
  }
}
export const followed = () => { tidy(); return shown.size; };
function follow(node, paint) {
  if (!listening) { listening = true; onRefresh(() => { tidy(); for (const s of [...shown]) s.paint(); }); }
  tidy();
  shown.add({ node, paint, seen: false, at: Date.now() });
  paint();
  return node;
}

// scope: 'dynasty' | 'weekly'. Nothing when the PC connection is not set up.
export function refreshButton(scope) {
  if (!refreshReady()) return null;
  const line = div({ role: 'status' });
  const button = btn({ class: 'btn btn-sm', onclick: () => { startRefresh(scope); } }, `Refresh ${SCOPES[scope]}`);
  return follow(div({ class: 'refresh-inline' }, button, line), () => {
    const job = refreshState(), about = job && (job.scope === scope || job.scope === 'all');
    button.disabled = isRefreshing();
    mount(line, about && (isRefreshing() || Date.now() - job.endedAt < SHOW_RESULT_MS) ? progress(job) : null);
  });
}

const when = (ms) => new Date(ms).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

// How the PC is, asked when the card appears and after every refresh. Asking downloads nothing.
function pcStatus() {
  const box = div({ class: 'refresh-status' }, div({ class: 'muted small' }, 'Asking the PC…'));
  let seen = null, at = 0, asking = false, wasBusy = isRefreshing();
  const paint = () => {
    if (!seen) return;
    const d = diagnose(seen);
    mount(box, div({ class: `refresh-link ${d.ready ? 'is-ok' : 'is-off'}` }, span({ class: 'health-icon', 'aria-hidden': 'true' }, d.ready ? '✓' : '⚠'), el('strong', {}, d.title)),
      d.ready ? null : div({ class: 'muted small' }, d.advice),
      el('dl', { class: 'refresh-facts' }, ...statusLines(seen.status, Date.now(), { ago: relativeTime, when }).flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)])));
  };
  const show = (s) => { seen = s; at = Date.now(); paint(); };
  const ask = async () => { if (asking) return; asking = true; const s = await checkConnection(); asking = false; show(s); };
  const tick = () => { if (!box.isConnected) return; if (Date.now() - at > 5 * 60000) ask(); else paint(); setTimeout(tick, 30000); };
  ask().then(() => setTimeout(tick, 30000));
  return { box: follow(box, () => { const busy = isRefreshing(); if (wasBusy && !busy) ask(); wasBusy = busy; }), show };
}

// "Test connection": tries the address in the field, saved or not, and says what works and what to do.
// onSaved gets what it found when that is the address in use, so that the state above never says something else.
function connectionTest(input, onSaved) {
  const out = div({ role: 'status', class: 'refresh-test' });
  const button = btn({ class: 'btn btn-sm', onclick: async () => {
    const url = cleanUrl(input.value);
    if (!url) { mount(out, div({ class: 'small' }, 'Enter the address first. It looks like https://name.network.ts.net')); return; }
    button.disabled = true; mount(out, div({ class: 'small muted' }, 'Testing…'));
    const seen = await checkConnection(url), d = diagnose(seen);
    if (url === getRefreshUrl()) onSaved?.(seen);
    button.disabled = false;
    mount(out, el('ul', { class: 'refresh-checks' }, ...d.checks.map((c) => el('li', { class: c.ok ? 'is-ok' : c.ok === false ? 'is-off' : 'is-unknown' },
      span({ class: 'health-icon', 'aria-hidden': 'true' }, c.ok ? '✓' : c.ok === false ? '✕' : '–'), span({}, `${c.label}${c.ok ? '' : c.ok === false ? ': no' : ': not known'}`)))),
    div({ class: 'small' }, d.advice, url !== getRefreshUrl() && d.checks[0].ok ? ' Tap “Save address” to use it.' : ''));
  } }, 'Test connection');
  return { button, out };
}

export function refreshCard(rerender) {
  let pc = null;
  const card = div({ class: 'card refresh-card' },
    div({ class: 'section-title' }, span({}, 'Refresh now'), span({ class: 'section-sub' }, 'Asks your PC for the newest PlayerProfiler lists')));
  if (refreshReady()) {
    const buttons = Object.keys(SCOPES).map((scope) => btn({ class: `btn ${scope === 'dynasty' ? 'btn-primary' : ''}`, onclick: () => { startRefresh(scope); } }, `Refresh ${SCOPES[scope]}`));
    const line = div({ role: 'status' });
    card.append(div({ class: 'refresh-buttons' }, ...buttons), follow(line, () => {
      const job = refreshState();
      for (const b of buttons) b.disabled = isRefreshing();
      mount(line, progress(job), job?.endedAt ? div({ class: 'muted small' }, `${SCOPES[job.scope]}, ${relativeTime(job.endedAt)}`) : null);
    }), (pc = pcStatus()).box);
  } else {
    card.appendChild(div({ class: 'muted small' }, getRefreshUrl() ? 'Set up “Automatic rankings” above first: the lists arrive that way.' : 'Not connected. Your PC keeps its normal schedule. To connect, enter the PC’s private Tailscale address.'));
  }
  const input = el('input', { type: 'url', class: 'input', placeholder: 'https://ffcc-refresh.….ts.net', value: getRefreshUrl(), autocapitalize: 'none', autocorrect: 'off', spellcheck: false, 'aria-label': 'Private address of the PC' });
  const test = connectionTest(input, pc?.show);
  card.appendChild(el('details', { class: 'refresh-setup' }, el('summary', {}, 'PC connection'),
    div({ class: 'muted small' }, 'Works only while Tailscale is connected on this phone. No password or token is needed or sent.'),
    div({ class: 'field' }, input),
    div({ class: 'btn-row' }, btn({ class: 'btn btn-sm', onclick: () => {
      const text = input.value.trim(), url = cleanUrl(text);
      if (text && !url) { toast('The address must look like https://name.network.ts.net', 'error'); return; }
      setRefreshUrl(url);
      toast(url ? 'Address saved' : 'Address removed', 'success');
      rerender();
    } }, 'Save address'), test.button), test.out));
  return card;
}
