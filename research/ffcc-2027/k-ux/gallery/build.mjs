// Builds the gallery page from page.html and data.json.
//   node k-ux/gallery/build.mjs                                   -> k-ux/index.html (links to the concepts beside it)
//   node k-ux/gallery/build.mjs --out=/tmp/x.html --links=desk=https://...,broadcast=https://...
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const data = JSON.parse(readFileSync(join(here, 'data.json'), 'utf8')), links = Object.fromEntries((arg('links') ?? '').split(',').filter(Boolean).map((p) => [p.slice(0, p.indexOf('=')), p.slice(p.indexOf('=') + 1)]));
for (const d of data.designs) if (links[d.id]) d.link = links[d.id];
for (const m of data.moments) for (const d of data.designs) { if (!m.how[d.id]) throw new Error(`no caption: ${m.id} ${d.id}`); for (const t of ['dark', 'light']) if (!existsSync(join(here, 'img', `${d.id}-${m.id}-${t}.webp`))) throw new Error(`no picture: ${d.id} ${m.id} ${t}`); }
const review = existsSync(join(here, 'review.html')) ? readFileSync(join(here, 'review.html'), 'utf8').trim() : '';
const html = readFileSync(join(here, 'page.html'), 'utf8').replace('/*DATA*/', () => JSON.stringify(data).replace(/</g, '\\u003c')).replace('<!--REVIEW-->', () => review), out = arg('out') ?? join(here, '..', 'index.html');
writeFileSync(out, html); console.log(out, Math.round(html.length / 1024) + ' KB');
