import type { Organism } from "./organism";

/** What a frame sounds like: a number fixed by the directory it changed most, and how many lines changed. */
export function voiceOf(o: Organism, frame: number): [seed: number, size: number] {
  let size = 0, most = -1, path = "";
  for (const [f, , add, del] of o.data.frames[frame].c) {
    size += add + del;
    if (add + del > most) {
      most = add + del;
      path = o.data.files[f];
    }
  }
  let seed = 7;
  for (const ch of path.slice(0, Math.max(0, path.lastIndexOf("/")))) seed = (seed * 31 + ch.charCodeAt(0)) >>> 0;
  return [seed, size];
}
