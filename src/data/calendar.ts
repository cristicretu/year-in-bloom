/** Turns a list of commits into even steps of the calendar, so playback covers time and not commit numbers. */
import type { Change, Dataset, Frame } from "../engine/types";

const DAY = 86400;
const STEPS = [1 / 96, 1 / 24, 1 / 4, 1, 2, 3, 7, 14, 30, 61, 91, 182];
/** Days per step: hours for a repo begun this week, single days for a young one, longer for an old one. */
export const stepFor = (from: number, to: number) => STEPS.find((d) => (to - from) / DAY / d <= 300) ?? 365;
export const dayOf = (t: number) => Math.floor(t / DAY);
/** Which step a moment falls in, counting from the first day. */
export const slotOf = (t: number, from: number, step: number) => Math.floor((t / DAY - dayOf(from)) / step + 1e-9);

/** Folds frames that fall in the same step. A file created and deleted within one step never shows. */
export function byCalendar(data: Dataset): Dataset {
  const first = data.frames[0].t, last = data.frames[data.frames.length - 1].t;
  const step = stepFor(first, last);
  const frames: Frame[] = [];
  let slot = -1, most = -1;
  let merged = new Map<number, Change>();
  for (const f of data.frames) {
    const at = slotOf(f.t, first, step);
    const churn = f.c.reduce((n, [, , add, del]) => n + add + del, f.s ? 1 : 0);
    if (at !== slot) {
      slot = at;
      most = -1;
      merged = new Map();
      frames.push({ ...f, c: [] });
    }
    const out = frames[frames.length - 1];
    for (const [id, kind, add, del, times = 1] of f.c) {
      const had = merged.get(id);
      if (!had) merged.set(id, [id, kind, add, del, times]);
      else if (had[1] === 1 && kind === 2) merged.delete(id);
      else merged.set(id, [id, kind === 2 ? 2 : had[1] || kind, had[2] + add, had[3] + del, (had[4] ?? 1) + times]);
    }
    if (churn > most) {
      most = churn;
      out.sha = f.sha;
      out.s = f.s;
    }
    out.n = f.n;
    out.t = f.t;
    out.k = f.k;
    if (!f.gap) delete out.gap;
    out.c = [...merged.values()];
  }
  return { ...data, frames };
}

/** Lets a quiet repo stand until today instead of stopping at its last commit. */
export function untilToday(data: Dataset): Dataset {
  const last = data.frames[data.frames.length - 1], now = Date.now() / 1000;
  if (dayOf(now) <= dayOf(last.t)) return data;
  return { ...data, frames: [...data.frames, { ...last, t: now, c: [] }] };
}
