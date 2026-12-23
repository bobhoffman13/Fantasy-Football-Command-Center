// After a release: is the published site complete, and are its files the ones the service worker expects?
//   node research/ffcc-2027/a-audit/combined/check-release.mjs https://<name>.github.io/<app>/
// If this says NO for more than about ten minutes, phones keep the old version: publish again. Reads the site only.
import { createHash } from 'node:crypto';

const site = process.argv[2]; if (!site) throw new Error('Give the address of the site.');
const read = async (f) => { const r = await fetch(new URL(f, site), { cache: 'no-store' }); if (!r.ok) throw new Error(`${f}: ${r.status}`); return Buffer.from(await r.arrayBuffer()); };
const sw = (await read('sw.js')).toString('utf8'), version = sw.match(/VERSION = '([^']*)'/)?.[1], list = sw.match(/const FILES = \[([^\]]*)\]/)?.[1];
if (!version || !list) { console.log('NO: this site still has the old sw.js.'); process.exit(1); }
const files = [...list.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean), sum = createHash('sha256');
for (const bytes of await Promise.all(files.map(read))) sum.update(bytes);
const found = sum.digest('hex').slice(0, 12), ok = found === version;
console.log(ok ? `YES: ${files.length} files, version ${version}.` : `NO: sw.js expects ${version}, the ${files.length} files give ${found}. An old file is still being served, or VERSION was not updated.`);
process.exitCode = ok ? 0 : 1;
