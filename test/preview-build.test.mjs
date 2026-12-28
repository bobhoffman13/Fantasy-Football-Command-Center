// The preview build: refuses outside addresses and denied words, and writes a usable home page.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findProblems, homePage } from "../ops/preview/build-site.mjs";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "ffcc-build-"));

test("a page that refers to an outside address stops the build", () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, "ok.html"), '<svg xmlns="http://www.w3.org/2000/svg"></svg> see http://localhost:8080');
  assert.deepEqual(findProblems(d), []);
  fs.mkdirSync(path.join(d, "js"));
  fs.writeFileSync(path.join(d, "js", "api.js"), 'fetch("https://api.sleeper.app/v1/state/nfl")');
  const p = findProblems(d);
  assert.equal(p.length, 1); assert.match(p[0], /outside address api\.sleeper\.app/);
  fs.rmSync(d, { recursive: true, force: true });
});

test("a denied word stops the build without being repeated in the message", () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, "a.json"), '{"league":"The Real League Name"}');
  const p = findProblems(d, ["real league name"]);
  assert.equal(p.length, 1); assert.match(p[0], /denied word/); assert.doesNotMatch(p[0], /real league name/i);
  fs.rmSync(d, { recursive: true, force: true });
});

test("a symbolic link stops the build", () => {
  const d = tmp();
  fs.symlinkSync("/etc/hostname", path.join(d, "x.txt"));
  assert.match(findProblems(d)[0], /symbolic link/);
  fs.rmSync(d, { recursive: true, force: true });
});

test("the home page links ready items, marks pending ones and escapes text", () => {
  const html = homePage({ title: "T <1>", note: "n", sections: [{ heading: "H", items: [
    { slug: "a", title: "Ready & set", blurb: "b", open: "x/index.html", links: [{ text: "L", href: "l.html" }] },
    { pending: true, title: "Later" }] }] }, "now");
  assert.match(html, /<title>T &lt;1&gt;<\/title>/);
  assert.match(html, /href="a\/x\/index\.html"/); assert.match(html, /Ready &amp; set/);
  assert.match(html, /href="a\/l\.html"/); assert.match(html, /Not ready yet/);
  assert.match(html, /name="viewport"/);
});
