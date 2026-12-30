#!/usr/bin/env node
// Turns the real git history of a local clone into a bloom dataset.
//
//   node scripts/extract-git.mjs <clone> <owner/name> <out.json> [--ghosts 1500]
//
// Every number comes from `git log`. Only repo-relative paths, short hashes,
// dates and subject lines are written; author emails and local paths are not.
// Commits are folded into even steps of the calendar, a day or longer. Each step
// keeps the ordinal and date of its newest commit and its largest commit's subject.
import { execFileSync } from "node:child_process";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { slotOf, stepFor } from "../src/data/calendar.ts";

const argv = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? fallback : Number(argv.splice(i, 2)[1]);
};
const maxGhosts = flag("ghosts", 1500);
const [clone, repo, out] = argv;
if (!clone || !repo || !out) {
  console.error("usage: extract-git.mjs <clone> <owner/name> <out.json> [--ghosts n]");
  process.exit(1);
}

const git = (...args) =>
  execFileSync("git", ["-C", clone, ...args], { maxBuffer: 1 << 30, encoding: "utf8" });

const MARK = "\x01";
const log = git(
  "-c", "diff.renameLimit=4000",
  "log", "--reverse", "--topo-order", "-M", "--raw", "--numstat", "-z",
  `--format=${MARK}%h%x02%ct%x02%aN%x02%s%x02`,
);

// File identity follows renames, so a moved file keeps its age and its churn.
const files = []; // { path, first, born, died, touches, churn }
const live = new Map(); // current path -> file id
const authors = new Set();
const commits = [];

for (const block of log.split(MARK).slice(1)) {
  const [sha, time, author, subject, rest = ""] = block.split("\x02");
  authors.add(author);
  const index = commits.length;
  const parts = rest.split("\0").map((p) => p.replace(/^\n+/, ""));
  const status = new Map(); // new path -> { op, from }
  const counts = new Map();
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.startsWith(":")) {
      const op = p.split(" ")[4][0];
      if (op === "R" || op === "C") {
        status.set(parts[i + 2], { op, from: parts[i + 1] });
        i += 2;
      } else status.set(parts[++i], { op });
    } else {
      const m = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(p);
      if (!m) continue;
      const lines = [Number(m[1]) || 0, Number(m[2]) || 0];
      if (m[3]) counts.set(m[3], lines);
      else {
        counts.set(parts[i + 2], lines);
        i += 2;
      }
    }
  }
  const changes = new Map(); // file id -> [op, add, del]
  const create = (path) => {
    const id = files.length;
    files.push({ path, first: path, born: index, died: -1, touches: 0, churn: 0 });
    live.set(path, id);
    return id;
  };
  // Take all renamed sources out first, so swaps inside one commit resolve.
  const moved = new Map();
  for (const [path, { op, from }] of status) {
    if (op === "R" && live.has(from)) {
      moved.set(path, live.get(from));
      live.delete(from);
    }
  }
  for (const [path, { op }] of status) {
    const [add, del] = counts.get(path) ?? [0, 0];
    let id;
    let kind = 0;
    if (op === "D") {
      id = live.get(path);
      if (id === undefined) continue;
      live.delete(path);
      files[id].died = index;
      kind = 2;
    } else if (moved.has(path)) {
      id = moved.get(path);
      files[id].path = path;
      live.set(path, id);
      kind = 3;
    } else {
      id = live.get(path);
      if (id === undefined) {
        id = create(path);
        kind = 1;
      }
    }
    files[id].touches++;
    files[id].churn += add + del;
    changes.set(id, [kind, add, del]);
  }
  commits.push({ sha, t: Number(time), s: subject.slice(0, 140), changes, alive: live.size });
}

// Conflict resolutions live inside merge commits, which git log does not diff.
// Settle the difference against the real HEAD tree on the final commit.
const head = new Set(git("ls-tree", "-r", "-z", "--name-only", "HEAD").split("\0").filter(Boolean));
const last = commits.length - 1;
let fixes = 0;
for (const [path, id] of [...live]) {
  if (head.has(path)) continue;
  live.delete(path);
  files[id].died = last;
  commits[last].changes.set(id, [2, 0, 0]);
  fixes++;
}
for (const path of head) {
  if (live.has(path)) continue;
  files.push({ path, first: path, born: last, died: -1, touches: 1, churn: 0 });
  live.set(path, files.length - 1);
  commits[last].changes.set(files.length - 1, [1, 0, 0]);
  fixes++;
}
commits[last].alive = live.size;

// Keep every file alive at HEAD; keep the deleted files that mattered most.
const ghosts = files
  .map((f, id) => ({ id, score: f.died < 0 ? 0 : (f.died - f.born) / commits.length + Math.log1p(f.churn) / 20 }))
  .filter((g) => files[g.id].died >= 0)
  .sort((a, b) => b.score - a.score)
  .slice(0, maxGhosts);
const kept = [...new Set([...live.values(), ...ghosts.map((g) => g.id)])].sort((a, b) => a - b);
const remap = new Map(kept.map((id, i) => [id, i]));

// Topological order can step back in time; the clock should not.
commits.forEach((c, i) => { if (i) c.t = Math.max(c.t, commits[i - 1].t); });
const step = stepFor(commits[0].t, commits[last].t);
const slot = (c) => slotOf(c.t, commits[0].t, step);
const frames = [];
for (let at = 0; at < commits.length; ) {
  let end = at + 1;
  while (end < commits.length && slot(commits[end]) === slot(commits[at])) end++;
  const slice = commits.slice(at, end);
  const merged = new Map();
  let lead = slice[slice.length - 1];
  let most = -1;
  for (const c of slice) {
    let churn = 0;
    for (const [id, [kind, add, del]] of c.changes) {
      churn += add + del;
      const prev = merged.get(id);
      if (!prev) merged.set(id, [kind, add, del, 1]);
      else {
        prev[1] += add;
        prev[2] += del;
        prev[3]++;
        if (kind === 2) prev[0] = prev[0] === 1 ? 4 : 2; // born and gone in one run
      }
    }
    if (churn > most) {
      most = churn;
      lead = c;
    }
  }
  const tail = slice[slice.length - 1];
  const c = [];
  for (const [id, [kind, add, del, times]] of merged) {
    if (!remap.has(id) || kind === 4) continue;
    c.push(times > 1 ? [remap.get(id), kind, add, del, times] : [remap.get(id), kind, add, del]);
  }
  frames.push({ n: end, sha: lead.sha, t: tail.t, s: lead.s, k: tail.alive, c });
  at = end;
}

const dataset = {
  repo,
  source: "git",
  head: git("rev-parse", "HEAD").trim(),
  commits: commits.length,
  authors: authors.size,
  files: kept.map((id) => files[id].path),
  moved: Object.fromEntries(
    kept.filter((id) => files[id].first !== files[id].path).map((id) => [remap.get(id), files[id].first]),
  ),
  frames,
};
mkdirSync(dirname(out), { recursive: true });
const json = JSON.stringify(dataset);
writeFileSync(out, json);
console.log(
  `${repo}: ${commits.length} commits in ${frames.length} steps of ${step < 1 ? `${step * 24} h` : `${step} d`}, ${live.size} files at HEAD, ` +
    `${kept.length - live.size}/${files.length - live.size} deleted files kept, ` +
    `${fixes} settled from merges, ${(json.length / 1024).toFixed(0)} KB`,
);
