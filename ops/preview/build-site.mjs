#!/usr/bin/env node
// Builds the private preview site from a manifest that lives outside the repository.
//   node ops/preview/build-site.mjs [preview folder]      default: ~/.local/share/ffcc-private/preview
// The folder holds manifest.json (what to show) and, optionally, denylist.txt (words that must never appear).
// The result is <folder>/site, replaced in one step. The build stops, and the old site stays, if any page
// refers to an outside address or contains a denied word: the preview shows invented data only.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";

const home = os.homedir();
const expand = p => p.startsWith("~/") ? path.join(home, p.slice(2)) : p;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const TEXT = new Set([".html", ".htm", ".css", ".js", ".mjs", ".json", ".svg", ".md", ".txt", ".csv", ".webmanifest"]);
const ALLOWED_HOSTS = new Set(["www.w3.org", "localhost", "127.0.0.1"]); // XML namespaces and comments about local use

export function findProblems(dir, denied = []) {
  const problems = [];
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const f = path.join(d, e.name);
      if (e.isSymbolicLink()) { problems.push(`${f}: symbolic link`); continue; }
      if (e.isDirectory()) { walk(f); continue; }
      if (!TEXT.has(path.extname(e.name).toLowerCase())) continue;
      const text = fs.readFileSync(f, "utf8");
      for (const m of text.matchAll(/\b(?:https?|wss?):\/\/([a-zA-Z0-9.-]+)/g))
        if (!ALLOWED_HOSTS.has(m[1].toLowerCase())) { problems.push(`${f}: outside address ${m[1]}`); break; }
      const low = text.toLowerCase();
      for (const w of denied) if (low.includes(w)) { problems.push(`${f}: denied word (line ${denied.indexOf(w) + 1} of the denylist)`); break; }
    }
  };
  walk(dir);
  return problems;
}

export function homePage(manifest, built) {
  const sections = manifest.sections.map(s => {
    const items = s.items.map(i => i.pending
      ? `<li class="card pending"><span class="t">${esc(i.title)}</span><span class="b">${esc(i.blurb || "")}</span><span class="tag">Not ready yet</span></li>`
      : `<li class="card"><a href="${esc(i.slug)}/${esc(i.open || "")}"><span class="t">${esc(i.title)}</span><span class="b">${esc(i.blurb || "")}</span></a>${
          (i.links || []).length ? `<p class="more">${i.links.map(l => `<a href="${esc(i.slug)}/${esc(l.href)}">${esc(l.text)}</a>`).join("")}</p>` : ""}</li>`).join("");
    return `<section><h2>${esc(s.heading)}</h2>${s.note ? `<p class="sn">${esc(s.note)}</p>` : ""}<ul>${items}</ul></section>`;
  }).join("");
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex"><title>${esc(manifest.title)}</title>
<style>
:root{color-scheme:light dark;--bg:#f4f5f7;--card:#fff;--ink:#14181f;--mut:#566072;--line:#d5d9e0;--acc:#0b5cad}
@media(prefers-color-scheme:dark){:root{--bg:#0e1116;--card:#181d25;--ink:#eef1f5;--mut:#a3adbd;--line:#2c3440;--acc:#7db8f5}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;
padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left))}
main{max-width:720px;margin:0 auto}h1{font-size:26px;line-height:1.2;margin:8px 0 6px}h2{font-size:19px;margin:28px 0 8px}
.note{border-left:4px solid var(--acc);background:var(--card);padding:10px 12px;border-radius:0 10px 10px 0;margin:12px 0;color:var(--mut);font-size:15px}
.sn{color:var(--mut);font-size:15px;margin:0 0 10px}ul{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px}
.card>a,.card.pending{display:block;padding:14px 16px;min-height:64px;text-decoration:none;color:inherit}
.card>a:focus-visible,.more a:focus-visible{outline:3px solid var(--acc);outline-offset:2px;border-radius:12px}
.t{display:block;font-weight:650;color:var(--acc);font-size:18px}.b{display:block;color:var(--mut);font-size:15px;margin-top:2px}
.pending .t{color:var(--ink)}.tag{display:inline-block;margin-top:6px;font-size:13px;border:1px solid var(--line);border-radius:99px;padding:2px 10px;color:var(--mut)}
.more{margin:0;padding:0 8px 8px;display:flex;flex-wrap:wrap;gap:4px}.more a{display:inline-flex;align-items:center;min-height:44px;padding:0 10px;color:var(--acc);font-size:15px}
footer{margin-top:32px;color:var(--mut);font-size:14px}
</style><main><h1>${esc(manifest.title)}</h1>
<p class="note">${esc(manifest.note || "")}</p>${sections}
<footer>Built ${esc(built)}. Private: reachable only from devices signed in to the owner's Tailscale network.</footer></main></html>
`;
}

function build(folder) {
  const manifest = JSON.parse(fs.readFileSync(path.join(folder, "manifest.json"), "utf8"));
  const deniedFile = path.join(folder, "denylist.txt");
  const denied = fs.existsSync(deniedFile) ? fs.readFileSync(deniedFile, "utf8").split("\n").map(s => s.trim().toLowerCase()).filter(Boolean) : [];
  const next = path.join(folder, "site.next"), live = path.join(folder, "site"), prev = path.join(folder, "site.prev");
  fs.rmSync(next, { recursive: true, force: true }); fs.rmSync(prev, { recursive: true, force: true });
  fs.mkdirSync(next, { recursive: true });
  const record = { built: new Date().toISOString(), items: [] };
  for (const section of manifest.sections) for (const item of section.items) {
    if (item.pending) continue;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(item.slug)) throw new Error(`bad slug ${item.slug}`);
    const dest = path.join(next, item.slug);
    fs.mkdirSync(dest, { recursive: true });
    const from = item.from;
    if (from.dir) {
      const args = ["-a", "--copy-links", "--exclude", ".git", ...(item.exclude || []).flatMap(x => ["--exclude", x]), expand(from.dir) + "/", dest + "/"];
      execFileSync("rsync", args, { stdio: ["ignore", "ignore", "inherit"] });
      record.items.push({ slug: item.slug, dir: from.dir });
    } else if (from.repo) {
      const repo = expand(from.repo);
      const sha = execFileSync("git", ["-C", repo, "rev-parse", from.ref], { encoding: "utf8" }).trim();
      const tar = execFileSync("git", ["-C", repo, "archive", "--format=tar", sha, "--", ...from.paths], { maxBuffer: 1 << 30 });
      execFileSync("tar", ["-x", "-C", dest, ...(item.exclude || []).flatMap(x => ["--exclude", x])], { input: tar });
      record.items.push({ slug: item.slug, ref: from.ref, commit: sha });
    } else throw new Error(`${item.slug}: no source`);
    const open = path.join(dest, item.open || "index.html");
    if (!fs.existsSync(open)) throw new Error(`${item.slug}: ${item.open || "index.html"} is missing`);
    const index = path.join(dest, "index.html");
    if (!fs.existsSync(index)) fs.writeFileSync(index, `<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=${esc(item.open)}"><title>${esc(item.title)}</title><a href="${esc(item.open)}">${esc(item.title)}</a>\n`);
  }
  fs.writeFileSync(path.join(next, "index.html"), homePage(manifest, record.built.slice(0, 16).replace("T", " ") + " UTC"));
  fs.writeFileSync(path.join(next, "build.json"), JSON.stringify(record, null, 1) + "\n");
  const problems = findProblems(next, denied);
  if (problems.length) {
    console.error(`Not built: ${problems.length} problem(s). The previous site is unchanged.`);
    for (const p of problems.slice(0, 40)) console.error("  " + p.replace(next + path.sep, ""));
    fs.rmSync(next, { recursive: true, force: true });
    process.exit(1);
  }
  if (fs.existsSync(live)) fs.renameSync(live, prev);
  fs.renameSync(next, live);
  fs.rmSync(prev, { recursive: true, force: true });
  const n = execFileSync("du", ["-sh", live], { encoding: "utf8" }).split("\t")[0];
  console.log(`Built ${live} (${n}), ${record.items.length} item(s).`);
}

if (import.meta.url === `file://${process.argv[1]}`) build(expand(process.argv[2] || "~/.local/share/ffcc-private/preview"));
