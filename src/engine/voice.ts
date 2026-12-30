import type { Organism } from "./organism";
import { seedOf } from "./place";

/** What a step sounds like: up to three notes, one for each directory it changed most, as [seed, lines changed]. */
export function voicesOf(o: Organism, frame: number): [seed: number, size: number][] {
  const dirs = new Map<string, number>();
  for (const [f, , add, del] of o.data.frames[frame].c) {
    const path = o.data.files[f], dir = path.slice(0, Math.max(0, path.lastIndexOf("/")));
    dirs.set(dir, (dirs.get(dir) ?? 0) + add + del);
  }
  return [...dirs].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([dir, size]) => [seedOf(dir), size]);
}
