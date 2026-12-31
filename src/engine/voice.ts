import type { Garden } from "./garden";
import { seasonOn, seedOf, type Place } from "./place";
import type { Drift, Note } from "./sound";

/** Lines in one step that make it an event. */
const HUGE = 1500;

/** A line that wanders by a step or two and keeps turning back to the middle, the same each time a garden plays. */
const lines = new WeakMap<Garden, Int8Array>();
function lineOf(g: Garden): Int8Array {
  let line = lines.get(g);
  if (line) return line;
  line = new Int8Array(g.story.data.frames.length);
  let at = 3;
  for (let i = 0; i < line.length; i++) {
    const r = seedOf(`${g.story.data.repo} ${i}`) % 100, pull = at > 6 ? -1 : at < 1 ? 1 : 0;
    at += pull || (r < 34 ? 1 : r < 68 ? -1 : r < 80 ? 2 : r < 92 ? -2 : 0);
    line[i] = at;
  }
  lines.set(g, line);
  return line;
}

/** What a step sounds like: up to three notes, each from the tree, or the directory, that changed most. */
export function notesOf(g: Garden, frame: number, panOf: (tree: number) => number): Note[] {
  const at = lineOf(g)[frame];
  if (g.year) {
    const out: Note[] = [], first = g.trees.length - g.wood;
    g.trees.forEach((o, i) => {
      const n = o.data.frames[frame].c.length;
      if (!n) return;
      const fresh = o.data.frames[frame].c[0][0] === 0;
      out.push({ kind: fresh ? "sprout" : i >= first && i % 5 < 3 ? "tock" : g.feasts.has(frame) && i === 0 ? "bell" : "tink", step: at + (i >= first ? i % 3 : [0, 2, 4, 1, 3][i % 5]), size: n, pan: panOf(i) });
    });
    const buds = g.bed?.data.frames[frame].c.length ?? 0;
    if (buds) out.push({ kind: "bud", step: at + 5, size: buds, pan: ((frame * 0.618) % 1) * 1.6 - 0.8 });
    return out.sort((a, b) => Number(b.kind === "sprout") - Number(a.kind === "sprout") || b.size - a.size).slice(0, 3);
  }
  const { data } = g.story, dirs = new Map<string, number>();
  for (const [f, , add, del] of data.frames[frame].c) {
    const path = data.files[f], dir = path.slice(0, Math.max(0, path.lastIndexOf("/")));
    dirs.set(dir, (dirs.get(dir) ?? 0) + add + del);
  }
  return [...dirs].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([dir, size], i) => {
    const seed = seedOf(dir);
    return { kind: !i && size > HUGE ? "bell" : dir ? (seed % 4 ? "tink" : "tock") : "bud", step: at + (seed % 5), size: size / 20, pan: ((seed % 89) / 88) * 1.4 - 0.7 };
  });
}

/** What drifts through the air at a moment, which decides who can be heard besides the garden. */
export const airOf = (g: Garden, place: Place, frame: number): Drift =>
  (g.year ? seasonOn((g.story.data.frames[frame].t - Date.UTC(g.year.year, 0, 1) / 1000) / 86400).drift : place.season.drift);
