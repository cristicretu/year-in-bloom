import type { Garden } from "./garden";
import { seasonOn, seedOf, type Place } from "./place";
import type { Drift, Note, Pop } from "./sound";

/** Lines in one step that make it an event. */
const HUGE = 1500;

const busy = new WeakMap<Garden, Float32Array>();
/** How lively each step is, 0 to 1, against the garden's own busier ones. */
function heats(g: Garden) {
  let out = busy.get(g);
  if (out) return out;
  const raw = g.story.data.frames.map((f) => Math.log2(1 + (g.year ? f.c.length : f.c.reduce((n, [, , add, del]) => n + add + del, 0) / 20)));
  const some = raw.filter(Boolean).sort((a, b) => a - b), high = some[Math.floor(some.length * 0.9)] || 1;
  busy.set(g, (out = Float32Array.from(raw, (v) => Math.min(1, v / high))));
  return out;
}
export const heatOf = (g: Garden, frame: number) => heats(g)[frame] ?? 0;

/** Who showed themselves after step `was`, up to and including `frame`. A jump along the timeline says only where it landed. */
export function popsOf(g: Garden, was: number, frame: number, panOf: (tree: number) => number): Pop[] {
  const from = frame > was && frame - was < 30 ? was + 1 : frame;
  return g.beats.slice(from, frame + 1).flat().map(({ tree, voice, first }) => ({
    voice, first, home: tree === -1, small: tree === -2,
    pan: g.year && tree > -2 ? panOf(tree) : ((voice * 0.618 + 0.3) % 1) * 1.5 - 0.75,
  }));
}

/** What else a step has to say: who worked, and where to hear it from. */
export function notesOf(g: Garden, frame: number, panOf: (tree: number) => number): Note[] {
  if (g.year) {
    const out: Note[] = [];
    let most = 0;
    g.trees.forEach((o, i) => {
      const c = o.data.frames[frame].c, n = c.length;
      if (!n) return;
      if (n > most) { most = n; out.push({ kind: "tink", step: 0, size: n, pan: panOf(i) }); }
    });
    if (g.feasts.has(frame)) out.push({ kind: "bell", step: 0, size: 1, pan: 0.2 });
    const unnamed = g.story.data.frames[frame].c.length - most;
    if (g.town.length && unnamed > 0) out.push({ kind: "tock", step: 0, size: unnamed, pan: panOf(-1) });
    const buds = g.bed?.data.frames[frame].c.length ?? 0;
    if (buds) out.push({ kind: "bud", step: 0, size: buds, pan: ((frame * 0.618) % 1) * 1.6 - 0.8 });
    return out;
  }
  const { data } = g.story, dirs = new Map<string, number>(), { c } = data.frames[frame];
  for (const [f, , add, del] of c) {
    const path = data.files[f], dir = path.slice(0, Math.max(0, path.lastIndexOf("/")));
    dirs.set(dir, (dirs.get(dir) ?? 0) + add + del);
  }
  const out = [...dirs].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([dir, size]): Note => ({ kind: "tink", step: 0, size: size / 20, pan: ((seedOf(dir) % 89) / 88) * 1.4 - 0.7 }));
  if (out[0]?.size > HUGE / 20) out.push({ kind: "bell", step: 0, size: 1, pan: out[0].pan });
  if (out.length && c.some(([, kind]) => kind === 2)) out.push({ kind: "bud", step: 0, size: 1, pan: 0.5 });
  return out;
}

/** What drifts through the air at a moment, which decides who can be heard besides the garden. */
export const airOf = (g: Garden, place: Place, frame: number): Drift =>
  (g.year ? seasonOn((g.story.data.frames[frame].t - Date.UTC(g.year.year, 0, 1) / 1000) / 86400).drift : place.season.drift);
