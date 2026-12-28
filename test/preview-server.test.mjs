// The private preview server: read-only, one folder, loopback only.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createServer, resolvePath, parseRange } from "../ops/preview/server.mjs";

let dir, outside, server, base;
before(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ffcc-preview-"));
  dir = path.join(tmp, "site"); outside = path.join(tmp, "secret.txt");
  fs.mkdirSync(path.join(dir, "sub"), { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), "<h1>home</h1>");
  fs.writeFileSync(path.join(dir, "sub", "index.html"), "<h1>sub</h1>");
  fs.writeFileSync(path.join(dir, "sub", "app.mjs"), "export default 1;");
  fs.writeFileSync(path.join(dir, "clip.webm"), Buffer.from("0123456789"));
  fs.writeFileSync(path.join(dir, ".hidden"), "no");
  fs.writeFileSync(outside, "outside");
  fs.symlinkSync(outside, path.join(dir, "link.txt"));
  server = createServer(dir);
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(path.dirname(dir), { recursive: true, force: true }); });

test("serves the index, sub folders and module scripts with their types", async () => {
  let r = await fetch(base + "/");
  assert.equal(r.status, 200); assert.match(r.headers.get("content-type"), /text\/html/); assert.equal(await r.text(), "<h1>home</h1>");
  r = await fetch(base + "/sub/"); assert.equal(await r.text(), "<h1>sub</h1>");
  r = await fetch(base + "/sub", { redirect: "manual" }); assert.equal(r.status, 301); assert.equal(r.headers.get("location"), "/sub/");
  r = await fetch(base + "/sub/app.mjs?v=2"); assert.match(r.headers.get("content-type"), /text\/javascript/);
});

test("every answer forbids outside connections and indexing", async () => {
  for (const p of ["/", "/missing", "/sub/app.mjs"]) {
    const r = await fetch(base + p);
    assert.match(r.headers.get("content-security-policy"), /connect-src 'self'/);
    assert.match(r.headers.get("content-security-policy"), /default-src 'self'/);
    assert.equal(r.headers.get("x-content-type-options"), "nosniff");
    assert.match(r.headers.get("x-robots-tag"), /noindex/);
    assert.equal(r.headers.get("referrer-policy"), "no-referrer");
    await r.arrayBuffer();
  }
});

test("nothing outside the folder is reachable", async () => {
  for (const p of ["/../secret.txt", "/%2e%2e/secret.txt", "/sub/%2e%2e/%2e%2e/secret.txt", "/..%2fsecret.txt", "/.hidden", "/link.txt", "/sub/..%5c..%5csecret.txt", "/%00", "/%zz"]) {
    const r = await fetch(base + p); await r.arrayBuffer();
    assert.equal(r.status, 404, p);
  }
  assert.equal(resolvePath("/a/site", "/../x"), null);
  assert.equal(resolvePath("/a/site", "/ok/file.txt"), "/a/site/ok/file.txt");
  assert.equal(resolvePath("/a/site", "/.git/config"), null);
});

test("only GET and HEAD are answered", async () => {
  for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
    const r = await fetch(base + "/index.html", { method, body: method === "DELETE" ? undefined : "x" }); await r.arrayBuffer();
    assert.equal(r.status, 405, method);
  }
  const h = await fetch(base + "/clip.webm", { method: "HEAD" });
  assert.equal(h.status, 200); assert.equal(h.headers.get("content-length"), "10"); assert.equal((await h.arrayBuffer()).byteLength, 0);
  assert.equal(fs.readFileSync(path.join(dir, "index.html"), "utf8"), "<h1>home</h1>");
});

test("byte ranges work, which iPhone video playback needs", async () => {
  let r = await fetch(base + "/clip.webm", { headers: { Range: "bytes=2-5" } });
  assert.equal(r.status, 206); assert.equal(r.headers.get("content-range"), "bytes 2-5/10"); assert.equal(await r.text(), "2345");
  r = await fetch(base + "/clip.webm", { headers: { Range: "bytes=-3" } }); assert.equal(await r.text(), "789");
  r = await fetch(base + "/clip.webm", { headers: { Range: "bytes=7-" } }); assert.equal(await r.text(), "789");
  r = await fetch(base + "/clip.webm", { headers: { Range: "bytes=0-1" } }); assert.equal(await r.text(), "01");
  r = await fetch(base + "/clip.webm", { headers: { Range: "bytes=50-60" } }); assert.equal(r.status, 416); await r.arrayBuffer();
  assert.deepEqual(parseRange("bytes=0-99", 10), { start: 0, end: 9 });
  assert.equal(parseRange("bytes=5-2", 10), "invalid");
  assert.equal(parseRange("lines=1-2", 10), null);
});

test("the server listens on the loopback address only", () => {
  assert.equal(server.address().address, "127.0.0.1");
  const src = fs.readFileSync(new URL("../ops/preview/server.mjs", import.meta.url), "utf8");
  assert.match(src, /\.listen\(port, "127\.0\.0\.1"/);
  assert.doesNotMatch(src, /0\.0\.0\.0|writeFile|appendFile|createWriteStream|unlink|rmSync/);
});
