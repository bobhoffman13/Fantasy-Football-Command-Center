// Check 8. What VoiceOver would say, in order: stops before the main button, headings, unnamed pictures, names of the league marks.
//   node review/4/voiceover.mjs
import { chromium, CONCEPTS, SCREENS, open, go } from './lib.mjs';
const b = await chromium.launch(), MAIN = { 'war-room': /^(Take|Start |Copy offer)/, broadcast: /(See the|Use this|Copy|Watch|Fix)/, desk: /^(Go through|Start him|Make both|See the trade|Copy this|Draft )/ };
for (const c of CONCEPTS) {
  const pg = await open(b, c, {}), cdp = await pg.context().newCDPSession(pg), rows = [];
  for (const s of SCREENS) {
    await go(pg, s); const { nodes } = await cdp.send('Accessibility.getFullAXTree'), by = new Map(nodes.map((n) => [n.nodeId, n])), list = [], role = (n) => n.role?.value, name = (n) => (n.name?.value || '').replace(/\s+/g, ' ').trim();
    const walk = (id, inside) => { const n = by.get(id); if (!n) return; const r = role(n), leaf = ['button', 'link', 'heading', 'image', 'img', 'slider', 'checkbox', 'switch'].includes(r); if (!n.ignored && (leaf || (r === 'StaticText' && !inside && name(n)))) list.push([r, name(n)]); if (!leaf) for (const k of n.childIds || []) walk(k, inside); }; walk(nodes[0].nodeId, false);
    const at = list.findIndex(([r, n]) => r === 'button' && MAIN[c].test(n)), h = list.filter(([r]) => r === 'heading').length; rows.push(`${s} ${list.length} stops, main button at ${at + 1}, ${h} headings, unnamed ${list.filter(([r, n]) => !n && r !== 'StaticText').length}`);
    if (s === 'home') rows.push('HOME READS: ' + list.slice(0, 26).map(([r, n]) => `${r === 'StaticText' ? '' : r + ' '}"${n.slice(0, 110)}"`).join(' > ')); if (s === 'trade') rows.push('TRADE READS: ' + list.filter(([r]) => r !== 'link').slice(8, 40).map(([r, n]) => `${r === 'StaticText' ? '' : r + ' '}"${n.slice(0, 70)}"`).join(' > '));
  }
  console.log(`\n== ${c}\n` + rows.join('\n').slice(0, 5200)); await pg.context().close();
}
await b.close();
