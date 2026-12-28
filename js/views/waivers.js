// LEAGUES > Waiver Alerts (config) — reached via a button on the Free Agents page.
import { div, span, btn, mount } from '../lib/dom.js';
import { getPlayers } from '../api/sleeper.js';
import { getState, updateMap } from '../store.js';
import { copyToClipboard, toast } from '../lib/dom.js';
import { navigate } from '../router.js';
import { leagueSelector, debouncedNumberInput, sectionTitle, emptyBlock, notifCredsCard } from './components.js';
import { buildAlertConfig, ALERT_SCRIPT } from '../lib/alertconfig.js';

export function render(container) {
  const { session, settings } = getState();
  const root = div({ class: 'view' });

  if (!session.leagues.length) {
    mount(container, root, emptyBlock('Connect your account in Setup to configure waiver alerts.'));
    return;
  }

  root.appendChild(btn({ class: 'btn btn-sm tf-back', onclick: () => navigate('leagues', 'freeagents') }, '← Free Agents'));

  root.appendChild(div({ class: 'card' },
    sectionTitle('Per-league waiver thresholds', 'Alert when a free agent is ranked at or above N'),
    div({ class: 'list' }, ...session.leagues.map((l) => {
      const val = settings.thresholds[l.league_id] ?? '';
      return div({ class: 'list-row threshold-row' },
        span({}, l.name),
        debouncedNumberInput({
          value: val, placeholder: 'e.g. 100', label: `Alert threshold for ${l.name}`, min: 1, max: 1000,
          onCommit: (n) => updateMap('thresholds', l.league_id, n == null ? undefined : n),
        }),
      );
    })),
  ));

  // Notification credentials (shared card; also appears in Setup)
  root.appendChild(notifCredsCard());

  // Export
  root.appendChild(div({ class: 'card' },
    sectionTitle('Export alert config'),
    div({ class: 'muted small' }, 'Download the JSON config and the Node companion script, then run it on your machine to get push alerts for highly-ranked free agents — and for any player on your Targets list when they hit free agency. Re-export whenever you change thresholds or your Targets list.'),
    div({ class: 'btn-row' },
      btn({ class: 'btn btn-primary', onclick: exportConfig }, 'Download config JSON'),
      btn({ class: 'btn', onclick: () => { const cfg = readyConfig(); if (cfg) copyToClipboard(JSON.stringify(cfg, null, 2)); } }, 'Copy JSON'),
      btn({ class: 'btn', onclick: downloadScript }, 'Download script'),
    ),
  ));

  mount(container, root);
}

function download(name, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// The config needs the player database; right after launch it may still be loading.
function readyConfig() {
  const cfg = buildAlertConfig();
  if (cfg.playersLoaded) return cfg;
  toast('The player list is still loading. Try again in a moment.', 'error');
  getPlayers().catch(() => {});
  return null;
}

function exportConfig() {
  const cfg = readyConfig();
  if (!cfg) return;
  if (!cfg.leagues.length) { toast('Set at least one threshold first.', 'error'); return; }
  download('ffcc-alert-config.json', JSON.stringify(cfg, null, 2));
  toast('Config downloaded', 'success');
}

function downloadScript() {
  download('ffcc-alerts.mjs', ALERT_SCRIPT, 'text/javascript');
  toast('Script downloaded', 'success');
}
