// Turns <concept>/src.html into one standalone <concept>/index.html: inlines ../shared/demo.js, local css/js and woff2 fonts.
// Usage: node k-ux/shared/inline.mjs k-ux/<concept>
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
const dir = resolve(process.argv[2]), src = resolve(dir, 'src.html');
let h = readFileSync(src, 'utf8');
const at = (p, from = src) => resolve(dirname(from), p.split('?')[0]);
const css = (file) => readFileSync(file, 'utf8').replace(/url\((['"]?)([^)'"]+\.woff2)\1\)/g, (m, q, p) => (p.startsWith('data:') ? m : `url(data:font/woff2;base64,${readFileSync(at(p, file)).toString('base64')})`));
h = h.replace(/<link rel="stylesheet" href="([^":]+)">/g, (m, p) => `<style>\n${css(at(p))}\n</style>`);
h = h.replace(/<style>([\s\S]*?)<\/style>/g, (m, c) => `<style>${c.replace(/url\((['"]?)([^)'"]+\.woff2)\1\)/g, (x, q, p) => (p.startsWith('data:') ? x : `url(data:font/woff2;base64,${readFileSync(at(p)).toString('base64')})`))}</style>`);
h = h.replace(/<script src="([^":]+)"><\/script>/g, (m, p) => `<script>\n${readFileSync(at(p), 'utf8').replace(/<\/script/g, '<\\/script')}\n</script>`);
writeFileSync(resolve(dir, 'index.html'), h); console.log('wrote', resolve(dir, 'index.html'), Math.round(h.length / 1024), 'KB');
