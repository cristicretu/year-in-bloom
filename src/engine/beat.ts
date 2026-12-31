/**
 * The moments something shows itself: a repo appears, or work comes back to one that has been quiet.
 * The scene bounces it and the sound pops it, from this one list, so what is heard is what is seen.
 */
import type { Dataset } from "./types";

export interface Beat {
  /** Which tree, or -1 for the town, or -2 for something small in the grass. */
  tree: number;
  /** Whose voice: 0 is the lowest and belongs to the largest. */
  voice: number;
  first: boolean;
}
/** Seconds of story before the same one may speak again, and between any two that are not new. */
const REST = 1.3, GAP = 0.4;

/** Lets everything new through, and of the rest whoever has been quiet longest. */
export class Beats {
  readonly at: Beat[][];
  private last = new Map<string, number>();
  private latest = -9;
  constructor(private time: ArrayLike<number>) { this.at = Array.from(time, () => []); }
  fresh(frame: number, tree: number, voice: number) {
    this.at[frame].push({ tree, voice, first: true });
    this.last.set(`${tree} ${voice}`, (this.latest = this.time[frame]));
  }
  again(frame: number, those: { tree: number; voice: number }[]) {
    const now = this.time[frame], since = (b: { tree: number; voice: number }) => now - (this.last.get(`${b.tree} ${b.voice}`) ?? -99);
    if (now - this.latest < GAP) return;
    const next = those.filter((b) => since(b) > REST).sort((a, b) => since(b) - since(a))[0];
    if (!next) return;
    this.at[frame].push({ ...next, first: false });
    this.last.set(`${next.tree} ${next.voice}`, (this.latest = now));
  }
}

/** For a single repo, its top folders are the ones with voices, in the order they appeared. */
export function folderBeats(data: Dataset, time: ArrayLike<number>, others: number[]): Beat[][] {
  const beats = new Beats(time), voices = new Map<string, number>();
  data.frames.forEach((f, i) => {
    const here = new Set<string>();
    for (const [file] of f.c) { const path = data.files[file], cut = path.indexOf("/"); if (cut > 0) here.add(path.slice(0, cut)); }
    const known = [...here].filter((d) => voices.has(d));
    for (const d of here) if (!voices.has(d)) { voices.set(d, voices.size); beats.fresh(i, 0, voices.get(d)! % 12); }
    beats.again(i, known.map((d) => ({ tree: 0, voice: voices.get(d)! % 12 })));
  });
  // The folk turn up between commits, on the step before.
  others.forEach((start, k) => { let i = 0; while (i + 1 < time.length && time[i + 1] <= start + 1e-6) i++; beats.at[i].push({ tree: -2, voice: 8 + (k % 4), first: true }); });
  return beats.at;
}
