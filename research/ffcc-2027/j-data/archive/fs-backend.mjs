// File backend for the archive. Layout (friendly to a private git repository: files are only ever added):
//   log/<writer>/<YYYY-MM>.jsonl     one line per observation; each device writes only its own files
//   blobs/<ab>/<sha256>.json.gz      write-once content
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const MARKER = '.private-archive';

// The app's own repository is public. Refuse to write inside any git work tree the owner has not marked private.
export function assertPrivate(dir) {
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (existsSync(join(d, '.git')) && !existsSync(join(d, MARKER))) throw new Error(`refusing to store private data in ${d}: it is a git repository without a ${MARKER} file`);
    if (d === dirname(d)) return;
  }
}

export function fsBackend(dir) {
  assertPrivate(dir);
  const logDir = join(dir, 'log'), blobPath = (h) => join(dir, 'blobs', h.slice(0, 2), `${h}.json.gz`);
  mkdirSync(logDir, { recursive: true });

  // A crash can leave half a line. Keep a copy, then cut the file back to its last complete line.
  function healTail(file) {
    const buf = readFileSync(file);
    if (!buf.length || buf.at(-1) === 10) return;
    copyFileSync(file, `${file}.torn-${Date.now()}`);
    truncateSync(file, buf.lastIndexOf(10) + 1);
  }
  const files = () => readdirSync(logDir).flatMap((w) => readdirSync(join(logDir, w)).filter((f) => f.endsWith('.jsonl')).map((f) => join(logDir, w, f)));

  return {
    readLog: async () => files().flatMap((f) => { healTail(f); return readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }),
    append: async (writer, month, line) => {
      const f = join(logDir, writer, `${month}.jsonl`);
      mkdirSync(dirname(f), { recursive: true });
      if (existsSync(f)) healTail(f);
      appendFileSync(f, `${line}\n`);
    },
    hasBlob: async (h) => existsSync(blobPath(h)),
    getBlob: async (h) => (existsSync(blobPath(h)) ? new Uint8Array(readFileSync(blobPath(h))) : null),
    putBlob: async (h, b) => { mkdirSync(dirname(blobPath(h)), { recursive: true }); try { writeFileSync(blobPath(h), b, { flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') throw e; } },
    deleteBlob: async (h) => rmSync(blobPath(h), { force: true }),
    bytesOnDisk: () => { let n = 0; const walk = (d) => { for (const x of readdirSync(d, { withFileTypes: true })) x.isDirectory() ? walk(join(d, x.name)) : (n += statSync(join(d, x.name)).size); }; walk(dir); return n; },
  };
}
