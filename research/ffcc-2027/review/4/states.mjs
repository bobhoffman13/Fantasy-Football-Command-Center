// Check 7. States the sample never shows. Changes the sample before the page reads it, then looks for errors, holes in the text and lost width.
//   node review/4/states.mjs [folder for pictures] [part of a case name]      All names in here are invented; keep them so, this repository is public.
import { mkdirSync } from 'node:fs';
import { chromium, CONCEPTS, SCREENS, open, go } from './lib.mjs';
const out = process.argv[2], part = process.argv[3] || ''; if (out) mkdirSync(out, { recursive: true });
const CASES = {
  'all lineups already right': (D) => { for (const l of D.leagues) { const m = l.matchup; for (const c of m.changes) for (const s of m.current.starters) if (s.id === c.sit) { const r = l.roster.find((x) => x.id === c.start); if (r) Object.assign(s, r, { slot: s.slot }); } m.changes = []; } D.actions.gameday = D.actions.gameday.filter((a) => a.kind !== 'Lineup'); },
  'long invented names': (D) => { const P = ['Ono-Ra St. Bramble', 'Marquand Vandel-Scarrington', 'Jarro Smithe-Nigorra', 'Nico Westerbeek-Ikaro', 'Christoph McAllenby Jr.', 'Equinox St. Bramblewood']; let i = 0; for (const l of D.leagues) for (const s of l.matchup.current.starters) { const p = D.players[s.id]; if (p && p.pos !== 'DEF' && !p.long && i < 24) { p.name = P[i++ % P.length]; p.long = 1; } } for (const id of ['p053', 'p163']) D.players[id].name = id === 'p053' ? 'Christoph McAllenby Jr.' : 'Marquand Vandel-Scarrington'; },
  'long invented league names': (D) => { ['The League of Rather Ordinary Uncles', 'Lanternhill Perpetual SF TEP', 'Lanternhill 2021 Startup Two', 'Copper Yard Redraft', 'Work League'].forEach((n, i) => { D.leagues[i].name = n; }); },
  'lopsided weeks': (D) => { D.leagues.forEach((l, i) => { l.matchup.oppProj = [62, 60, 185, 180, 118][i]; }); },
  'eliminated in two': (D) => { for (const i of [2, 4]) Object.assign(D.leagues[i], { playoffPct: 0, titlePct: 0, record: '1-10' }); },
  'a projection is missing': (D) => { for (const l of D.leagues) { const s = l.matchup.current.starters[3], r = l.roster.find((x) => x.id === s.id); for (const o of [s, r]) for (const k of ['proj', 'floor', 'ceil', 'sd']) o[k] = null; } },
  'no rankings loaded': (D) => { for (const p of Object.values(D.players)) { p.posRank = null; p.sf = null; p.oneQb = null; } },
  'three leagues': (D) => { D.leagues = D.leagues.slice(0, 3); const on = new Set(D.leagues.map((l) => l.id)); for (const e of D.exposure) e.leagues = e.leagues.filter((x) => on.has(x)); for (const k in D.actions) D.actions[k] = D.actions[k].filter((a) => on.has(a.league)); },
};
const b = await chromium.launch();
for (const [name, fn] of Object.entries(CASES).filter(([n]) => n.includes(part))) for (const c of CONCEPTS) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, colorScheme: 'dark', hasTouch: true, isMobile: true, reducedMotion: 'reduce' }), pg = await ctx.newPage(), errs = []; pg.on('pageerror', (e) => errs.push(String(e).slice(0, 90)));
  await pg.addInitScript(`Object.defineProperty(window, 'FFCC', { configurable: true, set(v) { (${fn})(v); Object.defineProperty(window, 'FFCC', { value: v, writable: true, configurable: true }); } });`);
  const { pathToFileURL } = await import('node:url'), { join } = await import('node:path'), { UX } = await import('./lib.mjs'); await pg.goto(pathToFileURL(join(UX, c, 'index.html')).href); await pg.waitForTimeout(500);
  const alive = await pg.evaluate(() => typeof window.__go === 'function' && document.querySelector('main')?.innerText.trim().length > 40); const notes = [];
  if (alive) for (const s of SCREENS) { const before = errs.length; await go(pg, s, 200).catch((e) => errs.push(String(e).split('\n')[0].slice(0, 90))); const r = await pg.evaluate(() => { const t = document.querySelector('main').innerText.replace(/\s+/g, ' '); return { over: document.documentElement.scrollWidth - innerWidth, holes: [...new Set((t.match(/\S*\s?(NaN|undefined|null|Infinity)\s?\S*/g) || []))].slice(0, 3), h: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').slice(0, 60) }; }); if (errs.length > before || r.over > 0 || r.holes.length) notes.push(`${s}${errs.length > before ? ' ERROR' : ''}${r.over > 0 ? ` +${r.over}px` : ''}${r.holes.length ? ' ' + JSON.stringify(r.holes) : ''}`); if (s === 'home') notes.unshift(`"${r.h}"`); if (out && ['home', 'lineup'].includes(s)) await pg.screenshot({ path: `${out}/${name.replace(/\W+/g, '-')}-${c}-${s}.png` }); }
  console.log(`${name} | ${c}: ${alive ? notes.join('; ') : 'BLANK PAGE'}${errs.length ? ' | ' + [...new Set(errs)].slice(0, 2).join(' / ') : ''}`); await ctx.close();
}
await b.close();
