// What was being worked on and is not saved anywhere: a message half written, the players of a trade. It survives the app opening
// again by itself for a new version (js/update.js), and is gone when the app is closed, as before.
const KEY = 'ffcc:open:';
export function recall(what, start) {
  try { return { ...start, ...JSON.parse(sessionStorage.getItem(KEY + what)) }; } catch { return start; }
}
export function remember(what, value) {
  try { sessionStorage.setItem(KEY + what, JSON.stringify(value)); } catch { /* then it lives as long as the page */ }
}
