// File backend for the archive. Layout (friendly to a private git repository: files are only ever added or extended):
//   log/<writer>/<YYYY-MM>.jsonl     one line per observation; each device writes only its own files
//   blobs/<ab>/<sha256>.json.gz      content, written to a temporary file first and then renamed (all or nothing)
import { closeSync, existsSync, fsyncSync, ftruncateSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const MARKER = '.private-archive';

// The app's own repository is public. Refuse to write inside any git work tree the owner has not marked private.
export function assertPrivate(dir) {
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (existsSync(join(d, '.git')) && !existsSync(join(d, MARKER))) throw new Error(`refusing to store private data in ${d}: it is a git repository without a ${MARKER} file`);
    if (d === dirname(d)) return;
  }
}

const dirs = (d) => (existsSync(d) ? readdirSync(d, { withFileTypes: true }).filter((x) => x.isDirectory()).map((x) => x.name).sort() : []);
const logs = (d) => (existsSync(d) ? readdirSync(d).filter((f) => f.endsWith('.jsonl')).sort() : []);
const isEntry = (text) => { try { return Boolean(JSON.parse(text)); } catch { return false; } };

export function fsBackend(dir) {
  assertPrivate(dir);
  const logDir = join(dir, 'log'), blobPath = (h) => join(dir, 'blobs', h.slice(0, 2), `${h}.json.gz`);
  mkdirSync(logDir, { recursive: true });
  for (const d of dirs(join(dir, 'blobs'))) for (const f of readdirSync(join(dir, 'blobs', d))) {
    const p = join(dir, 'blobs', d, f); if (f.endsWith('.tmp') && Date.now() - statSync(p).mtimeMs > 36e5) rmSync(p, { force: true });   // left by a crash
  }

  return {
    // Reading never changes a file: another program may be in the middle of writing it.
    readLines: async () => dirs(logDir).flatMap((w) => logs(join(logDir, w)).flatMap((f) => {
      const parts = readFileSync(join(logDir, w, f), 'utf8').split('\n'), file = `${w}/${f}`;
      return parts.map((text, i) => ({ file, line: i + 1, text, complete: i < parts.length - 1 })).filter((x) => x.text !== '');
    })),
    stamp: async (writer) => logs(join(logDir, writer)).map((f) => `${f}:${statSync(join(logDir, writer, f)).size}`).join(),
    append: async (writer, month, line) => {
      const f = join(logDir, writer, `${month}.jsonl`); mkdirSync(dirname(f), { recursive: true });
      const old = existsSync(f) ? readFileSync(f) : Buffer.alloc(0), end = old.lastIndexOf(10) + 1, tail = old.subarray(end).toString('utf8');
      const fd = openSync(f, 'a');
      try {
        // A crash can leave half a line. A complete line only misses its newline; half a line is set aside and cut off.
        if (tail && isEntry(tail)) writeSync(fd, '\n');
        else if (tail) { writeFileSync(`${f}.torn-${Date.now()}`, old.subarray(end)); ftruncateSync(fd, end); }
        writeSync(fd, `${line}\n`); fsyncSync(fd);
      } finally { closeSync(fd); }
    },
    getBlob: async (h) => (existsSync(blobPath(h)) ? new Uint8Array(readFileSync(blobPath(h))) : null),
    putBlob: async (h, b) => {
      const p = blobPath(h), tmp = `${p}.${process.pid}.tmp`; mkdirSync(dirname(p), { recursive: true });
      const fd = openSync(tmp, 'w'); try { writeSync(fd, b); fsyncSync(fd); } finally { closeSync(fd); }
      renameSync(tmp, p);
      try { const d = openSync(dirname(p), 'r'); try { fsyncSync(d); } finally { closeSync(d); } } catch { /* Windows cannot sync a directory */ }
    },
    deleteBlob: async (h) => rmSync(blobPath(h), { force: true }),
    bytesOnDisk: () => { let n = 0; const walk = (d) => { for (const x of readdirSync(d, { withFileTypes: true })) x.isDirectory() ? walk(join(d, x.name)) : (n += statSync(join(d, x.name)).size); }; for (const d of ['log', 'blobs']) if (existsSync(join(dir, d))) walk(join(dir, d)); return n; },
  };
}
