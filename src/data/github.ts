/**
 * Reads any public repo in at most five requests without a token.
 *
 *   1  newest 100 commits (its Link header also gives the total count)
 *   2  full file tree at HEAD
 *   3  oldest 100 commits          when there is more than one page
 *   4  the page in the middle      when there are more than two
 *   5  full file tree part-way through history (and at commit 1 if calls remain)
 *
 * Comparing whole trees gives real evidence: which files existed by a given
 * commit, which were deleted, which moved (same blob, new path) and which never
 * changed. Between two trees the exact commit is unknown, so it is inferred from
 * commit subjects that name the file, and the real window is kept for display.
 * With a token, per-commit diffs replace the inference.
 */
import type { Change, Dataset, Frame } from "../engine/types";

export class LoadError extends Error {
  /** `empty`: GitHub answered, and there was nothing. */
  constructor(message: string, readonly empty = false) { super(message); }
}
/** GitHub itself failed, repeatedly, on one request. */
class ServerError extends LoadError {}

interface Commit { n: number; sha: string; t: number; s: string }
interface Blob { sha: string; size: number }
type Tree = Map<string, Blob>;
/** `end` is the last path GitHub returned when it cut the tree short; beyond it, nothing is known. */
interface Snapshot { n: number; tree: Tree; end: string | null }
interface Diff { filename: string; status: string; additions: number; deletions: number; previous_filename?: string }
type Say = (step: string) => void;

export function parseRepo(input: string): string | null {
  const text = input.trim().replace(/^git@github\.com:/, "").replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "");
  const m = /^([\w-]+)\/([\w.-]+?)(?:\.git)?(?:[/?#].*)?$/.exec(text);
  return m ? `${m[1]}/${m[2]}` : null;
}

export async function loadFromGitHub(repo: string, token: string, say: Say, signal: AbortSignal): Promise<Dataset> {
  const get = async <T,>(path: string, retries = 1): Promise<{ body: T; link: string }> => {
    let res: Response;
    try {
      res = await fetch(`https://api.github.com/repos/${repo}/${path}`, {
        signal,
        headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      });
    } catch (e) {
      if (signal.aborted) throw e;
      throw new LoadError("Couldn't reach GitHub. Check your connection and try again.");
    }
    if (res.ok) return { body: (await res.json()) as T, link: res.headers.get("link") ?? "" };
    // Deep commit pages on huge repos fail now and then, and work moments later.
    if (res.status >= 500 && retries > 0) {
      await new Promise((r) => setTimeout(r, 700));
      signal.throwIfAborted();
      return get<T>(path, retries - 1);
    }
    if (res.status === 401) throw new LoadError("GitHub rejected that token. Check it, or clear it to continue without one.");
    if (res.status === 404) throw new LoadError(`No public repo at ${repo}. Check the spelling.`);
    if (res.status === 409) throw new LoadError(`${repo} has no commits yet.`);
    if (res.status === 403 || res.status === 429) {
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      if (res.headers.get("x-ratelimit-remaining") === "0" && reset) {
        const when = new Date(reset * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        throw new LoadError(`GitHub's hourly limit is used up until ${when}.${token ? "" : " Add a token to keep going now."}`);
      }
      throw new LoadError("GitHub is refusing requests right now. Wait a minute and try again.");
    }
    const Kind = res.status >= 500 ? ServerError : LoadError;
    throw new Kind(`GitHub returned an error (${res.status}). Try again in a moment.`);
  };

  interface RawCommit { sha: string; html_url: string; commit: { message: string; committer: { date: string } | null; author: { date: string } | null } }
  const page = (n: number) => get<RawCommit[]>(`commits?per_page=100&page=${n}`);
  const tree = async (sha: string) => {
    const { body } = await get<{ truncated: boolean; tree: { path: string; type: string; sha: string; size?: number }[] }>(
      `git/trees/${sha}?recursive=1`);
    const map: Tree = new Map();
    for (const e of body.tree) if (e.type === "blob") map.set(e.path, { sha: e.sha, size: e.size ?? 0 });
    // Entries come in path order, so a truncated tree is a complete prefix.
    let end: string | null = null;
    if (body.truncated) for (const p of map.keys()) if (end === null || p > end) end = p;
    return { map, end };
  };

  say("Reading commits");
  const first = await page(1);
  const newest = first.body;
  if (!newest.length) throw new LoadError(`${repo} has no commits yet.`);
  const name = /github\.com\/([^/]+\/[^/]+)\/commit/.exec(newest[0].html_url)?.[1] ?? repo;
  const pages = Number(/[?&]page=(\d+)>; rel="last"/.exec(first.link)?.[1] ?? 1);

  // Requests are independent from here, so they go out together.
  const wanted = new Set<number>();
  if (pages > 1) wanted.add(pages);
  if (pages > 2) wanted.add(Math.ceil(pages / 2));
  if (token) for (let i = 1; i <= 12; i++) wanted.add(Math.max(2, Math.round((i / 12) * pages)));
  wanted.delete(1);
  if (pages === 1) wanted.clear();
  say("Reading the file tree");
  const [headTree, ...rest] = await Promise.all([
    tree(newest[0].sha),
    ...[...wanted].map(async (p) => {
      try {
        return { p, list: (await page(p)).body };
      } catch (e) {
        // GitHub times out on very deep pages. The rest still tells the story.
        if (e instanceof ServerError) return { p, list: [] as RawCommit[] };
        throw e;
      }
    }),
  ]);
  const oldest = rest.find((r) => r.p === pages)?.list ?? newest;
  const startsLate = oldest.length === 0;
  const total = (pages - 1) * 100 + (startsLate ? 50 : oldest.length);

  const known = new Map<number, Commit>();
  for (const { p, list } of [{ p: 1, list: newest }, ...rest]) {
    list.forEach((c, i) => {
      const n = total - (p - 1) * 100 - i;
      const date = c.commit.committer?.date ?? c.commit.author?.date;
      if (n > 0) known.set(n, { n, sha: c.sha, t: date ? Date.parse(date) / 1000 : 0, s: c.commit.message.split("\n")[0].slice(0, 140) });
    });
  }
  const commits = [...known.values()].sort((a, b) => a.n - b.n);

  // Whole trees at earlier commits.
  say("Reading earlier trees");
  const spare = token ? 9 : 5 - 2 - wanted.size;
  const picks = new Map<number, Commit>();
  const pick = (u: number) => {
    const target = Math.max(1, Math.round(u * total));
    const c = commits.reduce((a, b) => (Math.abs(b.n - target) < Math.abs(a.n - target) ? b : a));
    if (c.n < total) picks.set(c.n, c);
  };
  (token ? [0.5, 0, 0.12, 0.24, 0.36, 0.62, 0.74, 0.86, 0.95] : [0.5, 0]).slice(0, spare).forEach(pick);
  const trees = await Promise.all([...picks.values()].map(async (c) => {
    const t = await tree(c.sha);
    return { n: c.n, tree: t.map, end: t.end } satisfies Snapshot;
  }));
  trees.push({ n: total, tree: headTree.map, end: headTree.end });
  trees.sort((a, b) => a.n - b.n);

  // Per-commit diffs, only with a token.
  const diffs = new Map<number, Diff[]>();
  if (token) {
    const every = Math.max(1, commits.length / 400);
    const queue: Commit[] = [];
    for (let i = 0; i < commits.length; i += every) queue.push(commits[Math.floor(i)]);
    const size = queue.length;
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let c = queue.pop(); c; c = queue.pop()) {
        const { body } = await get<{ files?: Diff[] }>(`commits/${c.sha}`);
        diffs.set(c.n, body.files ?? []);
        if (diffs.size % 10 === 0) say(`Reading diffs, ${diffs.size} of ${size}`);
      }
    }));
  }
  return { ...assemble(name, total, commits, trees, diffs), startsLate };
}

/** Adds whatever was committed since a preset was made, in one request. Without an answer the preset plays as it is. */
export async function catchUp(data: Dataset, token: string, signal: AbortSignal): Promise<Dataset> {
  interface Since { total_commits: number; commits: { sha: string; commit: { message: string; committer: { date: string } | null } }[]; files?: Diff[] }
  let since: Since;
  try {
    const res = await fetch(`https://api.github.com/repos/${data.repo}/compare/${data.head}...HEAD`, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(4000)]),
      headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
    if (!res.ok) throw new Error(String(res.status));
    since = await res.json();
  } catch {
    signal.throwIfAborted();
    return { ...data, stale: true };
  }
  if (!since.total_commits) return data;
  // GitHub lists at most 300 files; a partial list would leave the tree wrong.
  if (!since.files || since.files.length >= 300) return { ...data, stale: true };
  const last = data.frames[data.frames.length - 1];
  const files = [...data.files], moved = { ...data.moved }, c: Change[] = [];
  const gone = new Set<number>();
  for (const f of data.frames) for (const [id, kind] of f.c) if (kind === 2) gone.add(id); else if (kind === 1) gone.delete(id);
  const live = new Map(files.flatMap((p, i) => (gone.has(i) ? [] : [[p, i] as const])));
  let k = last.k;
  for (const d of since.files) {
    const id = live.get(d.previous_filename ?? d.filename);
    if (d.status === "removed") {
      if (id === undefined) continue;
      c.push([id, 2, d.additions, d.deletions]);
      k--;
    } else if (id === undefined) {
      files.push(d.filename);
      c.push([files.length - 1, 1, d.additions, d.deletions]);
      k++;
    } else if (d.status === "renamed") {
      moved[id] ??= files[id];
      files[id] = d.filename;
      c.push([id, 3, d.additions, d.deletions]);
    } else c.push([id, 0, d.additions, d.deletions]);
  }
  const tip = since.commits[since.commits.length - 1];
  const t = Math.max(last.t, Date.parse(tip.commit.committer?.date ?? "") / 1000 || 0);
  const commits = data.commits + since.total_commits;
  const s = tip.commit.message.split("\n")[0].slice(0, 140);
  return { ...data, files, moved, commits, frames: [...data.frames, { n: commits, sha: tip.sha.slice(0, 9), t, s, k, c }] };
}

const STOP = new Set("the and for with from into that this add adds added fix fixes fixed update updates updated remove removed use uses merge pull request branch feat chore docs test tests src lib index main refactor bump version release not when new via all".split(" "));
const words = (s: string) =>
  s.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !STOP.has(w));

export function assemble(
  repo: string, total: number, commits: Commit[], trees: Snapshot[], diffs: Map<number, Diff[]>,
): Dataset {
  const cutAt = trees[trees.length - 1].end ?? undefined;
  // --- timeline: real commits, plus unlabelled frames across unread stretches
  const frames: Frame[] = [];
  commits.forEach((c, i) => {
    const prev = commits[i - 1];
    const missing = prev ? c.n - prev.n - 1 : 0;
    if (missing > 0) {
      const count = Math.min(missing, Math.max(6, Math.round((missing / total) * 160)));
      for (let g = 1; g <= count; g++) {
        const u = g / (count + 1);
        frames.push({ n: Math.round(prev.n + (c.n - prev.n) * u), sha: "", t: prev.t + (c.t - prev.t) * u, s: "", k: 0, c: [], gap: true });
      }
    }
    // Rebased histories can step backwards in time; the clock should not.
    const t = Math.max(c.t, frames.length ? frames[frames.length - 1].t : 0);
    frames.push({ n: c.n, sha: c.sha.slice(0, 9), t, s: c.s, k: 0, c: [] });
  });
  const frameOf = new Map(frames.map((f, i) => [f.n, i]));

  const files: string[] = [];
  const moved: Record<string, string> = {};
  const windows: Record<number, [number, number]> = {};
  const live = new Map<string, number>();
  const events: Map<number, Change>[] = frames.map(() => new Map());
  const note = (at: number, file: number, kind: Change[1], add: number, del: number) => {
    const had = events[at].get(file);
    if (had) {
      had[2] += add;
      had[3] += del;
      if (kind === 2) had[1] = 2;
    } else events[at].set(file, [file, kind, add, del]);
  };
  const lines = (bytes: number) => Math.max(1, Math.round(bytes / 36));
  const create = (path: string) => {
    files.push(path);
    live.set(path, files.length - 1);
    return files.length - 1;
  };

  if (diffs.size === total) {
    // Every diff is in hand: replay them.
    commits.forEach((c, i) => {
      for (const d of diffs.get(c.n)!) {
        const from = d.previous_filename;
        let id = live.get(d.filename);
        if (d.status === "removed") {
          if (id === undefined) continue;
          live.delete(d.filename);
          note(i, id, 2, d.additions, d.deletions);
        } else if (d.status === "renamed" && from && live.has(from)) {
          id = live.get(from)!;
          live.delete(from);
          live.set(d.filename, id);
          moved[id] ??= files[id];
          files[id] = d.filename;
          note(i, id, 3, d.additions, d.deletions);
        } else {
          const kind = id === undefined ? 1 : 0;
          note(i, id ?? create(d.filename), kind, d.additions, d.deletions);
        }
      }
    });
    // Diffs list at most 300 files; the HEAD tree has the rest.
    const head = trees[trees.length - 1].tree;
    const wide = commits.findIndex((c) => diffs.get(c.n)!.length >= 300);
    for (const [path, b] of head) if (!live.has(path)) note(Math.max(0, wide), create(path), 1, lines(b.size), 0);
    if (!cutAt) for (const [path, id] of [...live]) if (!head.has(path)) note(frames.length - 1, id, 2, 0, 0);
  } else {
    const addedAt = new Map<string, number>();
    const touchedAt = new Map<string, number[]>();
    for (const [n, list] of diffs) {
      const i = frameOf.get(n)!;
      for (const d of list) {
        if (d.status === "added") addedAt.set(d.filename, i);
        else (touchedAt.get(d.filename) ?? touchedAt.set(d.filename, []).get(d.filename)!).push(i);
      }
    }
    let before: Tree = new Map();
    let from = 0;
    for (const { n, tree: seen, end } of trees) {
      const tree: Tree = new Map(seen);
      if (end !== null) for (const [p, b] of before) if (p > end) tree.set(p, b);
      const to = frameOf.get(n)!;
      const span = to - from + 1;
      const index = new Map<string, number[]>();
      for (let i = from; i <= to; i++) for (const w of new Set(words(frames[i].s))) (index.get(w) ?? index.set(w, []).get(w)!).push(i);
      /** Frame whose subject best names this path, if any does. */
      const named = (path: string) => {
        const score = new Map<number, number>();
        const parts = path.split("/");
        parts.forEach((part, d) => {
          for (const w of new Set(words(part))) {
            const hits = index.get(w);
            if (!hits || hits.length > Math.max(3, span * 0.2)) continue;
            const gain = Math.log2(1 + span / hits.length) * (d === parts.length - 1 ? 1 : 0.6);
            for (const i of hits) score.set(i, (score.get(i) ?? 0) + gain);
          }
        });
        let best = -1;
        let most = 2.2;
        for (const [i, v] of score) if (v > most) [best, most] = [i, v];
        return best;
      };

      const gone = [...before].filter(([p]) => !tree.has(p));
      const fresh = [...tree].filter(([p]) => !before.has(p));
      const byBlob = new Map(gone.filter(([, b]) => b.size > 40).map(([p, b]) => [b.sha, p]));
      const window: [number, number] = [frames[from].t, frames[to].t];
      // Whatever no subject names arrives directory by directory, at an even rate.
      const dirOf = (p: string) => p.slice(0, Math.max(0, p.lastIndexOf("/")));
      const depth = (p: string) => p.split("/").length;
      fresh.sort(([a], [b]) => {
        const x = dirOf(a), y = dirOf(b);
        return x === y ? (a < b ? -1 : 1) : depth(a) - depth(b) || (x < y ? -1 : 1);
      });
      fresh.forEach(([path, blob], rank) => {
        const source = byBlob.get(blob.sha);
        const exact = addedAt.get(path);
        const inRange = exact !== undefined && exact >= from && exact <= to;
        const even = from + Math.min(span - 1, Math.floor((rank / fresh.length) * span));
        const guess = inRange ? exact : span === 1 ? to : named(path);
        const at = guess >= 0 ? guess : even;
        if (source !== undefined && live.has(source)) {
          const id = live.get(source)!;
          live.delete(source);
          byBlob.delete(blob.sha);
          live.set(path, id);
          moved[id] ??= files[id];
          files[id] = path;
          note(at, id, 3, 0, 0);
          return;
        }
        const id = create(path);
        note(at, id, 1, lines(blob.size), 0);
        if (!inRange && span > 1) windows[id] = window;
      });
      for (const [path] of gone) {
        const id = live.get(path);
        if (id === undefined) continue;
        live.delete(path);
        const at = named(path);
        note(at >= 0 ? at : from + Math.floor(span * 0.6), id, 2, 0, 0);
      }
      let edits = 0;
      for (const [path, blob] of tree) {
        const was = before.get(path);
        if (!was || was.sha === blob.sha) continue;
        const id = live.get(path)!;
        const size = lines(Math.abs(blob.size - was.size)) + 4;
        const exact = touchedAt.get(path)?.filter((i) => i >= from && i <= to) ?? [];
        if (exact.length) for (const i of exact) note(i, id, 0, Math.ceil(size / exact.length), 0);
        else {
          const at = named(path);
          note(at >= 0 ? at : from + ((edits++ * 7) % span), id, 0, size, 0);
        }
      }
      before = tree;
      from = Math.min(frames.length - 1, to + 1);
    }
  }

  let alive = 0;
  frames.forEach((f, i) => {
    f.c = [...events[i].values()];
    for (const [, kind] of f.c) alive += kind === 1 ? 1 : kind === 2 ? -1 : 0;
    f.k = alive;
  });
  return { repo, source: "github", commits: total, files, moved, frames, cutAt, windows };
}
