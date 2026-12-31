/** How fast the work was going. It blows as wind, sets the tempo, and swings the camera of a recording. */
import type { Dataset } from "./types";

const DAY = 86400;
export interface Pace {
  /** From 0, still, to 1, by step. The busiest stretch of a very busy year is 1; a gentler one never blows as hard. */
  wind: Float32Array;
  /** Commits or contributions in the 30 days up to each step. */
  month: Int32Array;
}
export function paceOf({ frames }: Dataset): Pace {
  const count = frames.length, first = frames[0].t, last = frames[count - 1].t;
  /** Everything counted up to a moment. Moments must be asked for in order. */
  const upTo = () => { let i = -1; return (t: number) => { while (i + 1 < count && frames[i + 1].t <= t) i++; return i < 0 ? 0 : frames[i].n; }; };
  const since = upTo(), from = upTo(), to = upTo();
  const month = Int32Array.from(frames, (f) => f.n - since(f.t - 30 * DAY));
  const rate = Float32Array.from(frames, (f) => {
    const a = Math.max(first - DAY / 2, f.t - 14 * DAY), b = Math.min(last + DAY / 2, f.t + 8 * DAY);
    return (to(b) - from(a)) / Math.max(7, (b - a) / DAY);
  });
  const most = rate.reduce((m, v) => Math.max(m, v), 1e-6), force = Math.max(0.35, Math.min(1, Math.log10(1 + most * 30) / 3.2));
  return { wind: rate.map((v) => force * (v / most) ** 0.75), month };
}
