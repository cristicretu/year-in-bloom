import type { Dataset } from "./types";
import { languageOf, type Language } from "./languages";

export interface Share { lang: Language; count: number }

/** Files alive per language after each frame, for whichever frame is asked. */
export function languageCounter(data: Dataset) {
  const langs = data.files.map(languageOf);
  const steps = 32;
  const marks: Map<Language, number>[] = [];
  const apply = (m: Map<Language, number>, i: number) => {
    for (const [f, kind] of data.frames[i].c) {
      if (kind === 1) m.set(langs[f], (m.get(langs[f]) ?? 0) + 1);
      else if (kind === 2) m.set(langs[f], (m.get(langs[f]) ?? 0) - 1);
    }
  };
  const run = new Map<Language, number>();
  data.frames.forEach((_, i) => {
    if (i % steps === 0) marks.push(new Map(run));
    apply(run, i);
  });
  return (frame: number): Share[] => {
    const m = new Map(marks[Math.floor(frame / steps)]);
    for (let i = Math.floor(frame / steps) * steps; i <= frame; i++) apply(m, i);
    // Several extensions can share a name; show them as one.
    const byName = new Map<string, Share>();
    for (const [lang, count] of m) {
      if (count <= 0) continue;
      const s = byName.get(lang.name);
      if (s) s.count += count;
      else byName.set(lang.name, { lang, count });
    }
    return [...byName.values()].sort((a, b) => b.count - a.count);
  };
}

/** The largest few languages, with the remainder folded into Other. */
export function topShares(shares: Share[], limit: number) {
  const named = shares.filter((s) => s.lang.name !== "Other");
  const total = shares.reduce((n, s) => n + s.count, 0) || 1;
  const top = named.slice(0, limit);
  const rest = total - top.reduce((n, s) => n + s.count, 0);
  return { top, rest, total };
}

const day = new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const formatDate = (unix: number) => day.format(unix * 1000);
export const formatRange = (a: number, b: number) =>
  formatDate(a) === formatDate(b) ? formatDate(a) : `${formatDate(a)} – ${formatDate(b)}`;
export const formatCount = (n: number) => n.toLocaleString("en");
export const plural = (n: number, one: string) => `${formatCount(n)} ${one}${n === 1 ? "" : "s"}`;
