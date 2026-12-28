// Private preview server: a read-only static file server for the design and prototype previews.
// It listens on 127.0.0.1 only. A separate Tailscale node (see docs/PREVIEW.md) puts it on the owner's private
// tailnet under its own hostname, so its cookies and browser storage are not shared with any other app.
// It serves GET and HEAD from one folder, never writes, and tells the browser to refuse every outside connection.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json; charset=utf-8",
  ".md": "text/plain; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".csv": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".gif": "image/gif", ".ico": "image/x-icon", ".avif": "image/avif",
  ".webm": "video/webm", ".mp4": "video/mp4", ".woff2": "font/woff2", ".woff": "font/woff", ".ttf": "font/ttf",
};

// Everything a page may load has to come from this origin: no outside scripts, fonts, images or API calls.
const CSP = [
  "default-src 'self' 'unsafe-inline' data: blob:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "frame-ancestors 'self'",
].join("; ");

const HEADERS = {
  "Content-Security-Policy": CSP,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
  "Cache-Control": "no-cache",
  "Cross-Origin-Resource-Policy": "same-origin",
  "Permissions-Policy": "geolocation=(), camera=(), microphone=(), payment=()",
};

/** Map a request path to a file inside root, or null. Rejects traversal, dot files and anything outside root. */
export function resolvePath(root, urlPath) {
  let p;
  try { p = decodeURIComponent(urlPath); } catch { return null; }
  if (p.includes("\0") || p.includes("\\")) return null;
  const parts = p.split("/").filter(s => s !== "" && s !== ".");
  if (parts.some(s => s === ".." || s.startsWith("."))) return null;
  const file = path.join(root, ...parts);
  if (file !== root && !file.startsWith(root + path.sep)) return null;
  return file;
}

/** Parse a single-range header. Returns {start,end}, "invalid", or null when there is no usable range. */
export function parseRange(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start, end;
  if (m[1] === "") { const n = Number(m[2]); if (n === 0) return "invalid"; start = Math.max(0, size - n); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || start > end) return "invalid";
  return { start, end };
}

export function createServer(rootDir) {
  const root = fs.realpathSync(path.resolve(rootDir));
  const send = (res, code, body, extra = {}) => {
    res.writeHead(code, { ...HEADERS, "Content-Type": "text/plain; charset=utf-8", "Content-Length": Buffer.byteLength(body), ...extra });
    res.end(body);
  };
  return http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed\n", { Allow: "GET, HEAD" });
    const rawPath = (req.url || "/").split("?")[0].split("#")[0];
    let file = resolvePath(root, rawPath);
    if (!file) return send(res, 404, "Not found\n");
    let st;
    try {
      st = fs.statSync(file);
      if (st.isDirectory()) {
        if (!rawPath.endsWith("/")) { res.writeHead(301, { ...HEADERS, Location: rawPath + "/", "Content-Length": 0 }); return res.end(); }
        file = path.join(file, "index.html");
        st = fs.statSync(file);
      }
      // A link that points outside the folder is not served.
      const real = fs.realpathSync(file);
      if (real !== root && !real.startsWith(root + path.sep)) return send(res, 404, "Not found\n");
      if (!st.isFile()) return send(res, 404, "Not found\n");
    } catch { return send(res, 404, "Not found\n"); }

    const type = TYPES[path.extname(file).toLowerCase()] || "application/octet-stream";
    const base = { ...HEADERS, "Content-Type": type, "Accept-Ranges": "bytes", "Last-Modified": st.mtime.toUTCString() };
    const range = parseRange(req.headers.range, st.size);
    if (range === "invalid") { res.writeHead(416, { ...base, "Content-Range": `bytes */${st.size}`, "Content-Length": 0 }); return res.end(); }
    const since = req.headers["if-modified-since"];
    if (!range && since && Math.floor(st.mtimeMs / 1000) <= Math.floor(Date.parse(since) / 1000)) { res.writeHead(304, base); return res.end(); }
    const start = range ? range.start : 0, end = range ? range.end : st.size - 1;
    const head = { ...base, "Content-Length": st.size === 0 ? 0 : end - start + 1 };
    if (range) head["Content-Range"] = `bytes ${start}-${end}/${st.size}`;
    res.writeHead(range ? 206 : 200, head);
    if (req.method === "HEAD" || st.size === 0) return res.end();
    const stream = fs.createReadStream(file, { start, end });
    stream.on("error", () => res.destroy());
    stream.pipe(res);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const root = process.env.FFCC_PREVIEW_ROOT;
  const port = Number(process.env.FFCC_PREVIEW_PORT || 8901);
  if (!root) { console.error("FFCC_PREVIEW_ROOT is not set"); process.exit(2); }
  // The address is fixed on purpose: this server must never listen on a network interface.
  createServer(root).listen(port, "127.0.0.1", () => console.log(`ffcc preview: http://127.0.0.1:${port}/ serving ${root}`));
}
