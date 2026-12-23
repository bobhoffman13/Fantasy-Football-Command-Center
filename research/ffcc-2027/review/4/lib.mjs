// Shared helpers for the mobile design review. Opens a concept the way the owner's iPhone would; never writes into the repository.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
let pw; try { pw = createRequire(import.meta.url)('playwright'); } catch { pw = createRequire('/opt/')('playwright'); }
export const chromium = pw.chromium;
export const UX = join(dirname(dirname(dirname(fileURLToPath(import.meta.url)))), 'k-ux');
export const CONCEPTS = ['war-room', 'broadcast', 'desk'];
export const SCREENS = ['home', 'next', 'lineup', 'team', 'trade', 'draft', 'player'];
export const HURT = { 'war-room': "[data-act='scene'][data-id='scratch']", broadcast: '[data-k=moment]', desk: "[data-do='news']" };
export async function open(b, concept, { w = 390, h = 844, theme = 'dark', reduce = true, dpr = 2, extra = {} } = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr, colorScheme: theme, hasTouch: true, isMobile: true, reducedMotion: reduce ? 'reduce' : 'no-preference', ...extra });
  const pg = await c.newPage(); pg.errs = []; pg.on('pageerror', (e) => pg.errs.push(String(e).slice(0, 200)));
  await pg.goto(pathToFileURL(join(UX, concept, 'index.html')).href); await pg.waitForFunction('typeof window.__go === "function"'); await pg.waitForTimeout(500);
  return pg;
}
export const go = async (pg, s, wait = 450) => { await pg.evaluate((n) => window.__go(n), s); await pg.waitForTimeout(wait); };
export const top = (pg) => pg.evaluate(() => { for (const e of [document.scrollingElement, ...document.querySelectorAll('*')]) if (e.scrollTop) e.scrollTop = 0; });
export async function hurt(pg, concept) { await go(pg, 'home'); await pg.locator(HURT[concept]).first().click(); await pg.waitForTimeout(600); await top(pg); }
