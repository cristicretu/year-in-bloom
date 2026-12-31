/** Everything on the hill: one repo as one tree, or a person's year with a tree for each repo. */
import type { YearData } from "../data/commits";
import type { Language } from "./languages";
import { grow, type Organism, type Story } from "./organism";
import { dice, seedOf } from "./place";
import { languageCounter, type Share } from "./summary";
import type { Change, Dataset, Frame } from "./types";

export interface Garden {
  story: Story;
  trees: Organism[];
  /** Commits to repos too small for a tree. They flower in the grass. */
  bed: Organism | null;
  /** Set for a person's year. */
  year: YearData | null;
  count: (frame: number) => Share[];
}

export function repoGarden(data: Dataset): Garden {
  const o = grow(data);
  return { story: o, trees: [o], bed: null, year: null, count: languageCounter(data) };
}

/** At most this many trees; a repo needs this many commits to be one. */
const TREES = 11, ROOTS = 3;
/** Clusters of leaves the whole garden can draw. */
const LEAVES = 4200;
/** Seconds a full year takes at 1x. */
const LENGTH = 38;
/** Days that earn a lantern, and the fewest commits that do. */
const LAMPS = 12, BUSY = 8;
const DAY = 86400;
const PALETTE = ["#f4a3bf", "#6f9be8", "#f2913f", "#58b9a4", "#f3c443", "#b287dc", "#e0604d", "#9acb4f", "#79c3e6", "#d977a8", "#c9a06c", "#7c86d6"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const week = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", timeZone: "UTC" });

/** `owner/name` where the owner is someone else, and just `name` for the person's own. */
export const shortName = (repo: string, login: string) => (repo.toLowerCase().startsWith(`${login.toLowerCase()}/`) ? repo.slice(login.length + 1) : repo);

export function yearGarden(year: YearData, seed: number): Garden {
  const jan = Date.UTC(year.year, 0, 1) / 1000, now = Date.now() / 1000;
  const newest = year.commits[year.commits.length - 1][1];
  const end = Math.max(Math.floor(newest / DAY) * DAY, Math.min(Date.UTC(year.year, 11, 31) / 1000, year.stale ? newest : Math.floor(now / DAY) * DAY));
  const days = Math.round((Math.floor(end / DAY) * DAY - jan) / DAY) + 1;
  const pace = Math.max(12, (LENGTH * days) / 365) / days;
  const frameTime = Float64Array.from({ length: days }, (_, i) => i * pace);
  const clock = { frameTime, duration: days * pace + 2.2 };

  // --- which repos stand as trees
  const sizes = year.repos.map((_, i) => ({ i, n: 0 }));
  for (const [r] of year.commits) sizes[r].n++;
  sizes.sort((a, b) => b.n - a.n || a.i - b.i);
  const tall = sizes.filter((s, k) => k === 0 || (k < TREES && s.n >= ROOTS));
  const roll = dice(seed + 7), palette = [...PALETTE];
  for (let i = palette.length - 1; i > 0; i--) {
    const j = Math.floor(roll() * (i + 1));
    [palette[i], palette[j]] = [palette[j], palette[i]];
  }
  const colors = new Map<number, Language>();
  sizes.forEach(({ i }, k) => colors.set(i, { name: shortName(year.repos[i], year.login), tint: palette[k % palette.length] }));

  const dayOf = (t: number) => Math.max(0, Math.min(days - 1, Math.floor((t - jan) / DAY)));
  // --- the busiest days
  const perDay = new Map<number, number>();
  for (const c of year.commits) perDay.set(dayOf(c[1]), (perDay.get(dayOf(c[1])) ?? 0) + 1);
  const busy = new Map([...perDay].filter(([, n]) => n >= BUSY).sort((a, b) => b[1] - a[1]).slice(0, LAMPS));

  const scale = year.total / year.commits.length;
  const frames = (): Frame[] => Array.from({ length: days }, (_, i) => ({ n: 0, sha: "", t: jan + (i + 0.5) * DAY, s: "", k: 0, c: [] }));
  const every = Math.max(1, year.commits.length / LEAVES);
  const plant = (ids: Set<number>, color: Language, crown: boolean): Organism => {
    const all = year.commits.filter(([r]) => ids.has(r));
    const kept = every > 1 ? all.filter((_, i) => i === 0 || Math.floor(i / every) !== Math.floor((i - 1) / every)) : all;
    const months = new Set(kept.map((c) => new Date(c[1] * 1000).getUTCMonth()));
    const weeks = new Set(kept.map((c) => Math.floor(dayOf(c[1]) / 7)));
    const branch = (t: number) => {
      const month = new Date(t * 1000).getUTCMonth();
      if (!crown || weeks.size < 3) return "";
      return months.size > 2 ? `${MONTHS[month]}/` : `The week of ${week.format((jan + Math.floor(dayOf(t) / 7) * 7 * DAY) * 1000)}/`;
    };
    const mine = frames();
    const files = kept.map((c, f) => {
      const day = dayOf(c[1]);
      mine[day].c.push([f, 1, 60, 0]);
      return `${branch(c[1])}${String(f).padStart(5, "0")}`;
    });
    return { ...grow({ repo: color.name, source: "github", commits: all.length, files, moved: {}, frames: mine, entries: kept }, { clock, color, flowers: !crown }) };
  };
  const trees = tall.map(({ i }) => plant(new Set([i]), colors.get(i)!, true));
  const small = new Set(sizes.filter((s) => !tall.includes(s)).map((s) => s.i));
  const bed = small.size ? plant(small, { name: "", tint: "#ffffff" }, false) : null;
  if (bed) for (const l of bed.leaves) l.lang = colors.get(bed.data.entries![l.file][0])!;
  // A lantern hangs on the last commit of a busy day, in the repo that took most of it.
  for (const [day, n] of busy) {
    let best: Organism | null = null, most = 0;
    for (const o of trees) if (o.data.frames[day].c.length > most) { most = o.data.frames[day].c.length; best = o; }
    const c = best?.data.frames[day].c;
    const leaf = c && best!.leafOf.get(c[c.length - 1][0]);
    if (leaf) leaf.touchCount[0] = n;
  }

  // --- the year as a whole, for the captions, the scrubber and the sound
  const whole = frames(), live = new Set<number>();
  const files = year.commits.map(([r], i) => `${year.repos[r]}/${i}`);
  year.commits.forEach(([r, t, sha, s], i) => {
    const f = whole[dayOf(t)];
    live.add(r);
    f.c.push([i, 1, 40, 0] as Change);
    f.n = Math.round((i + 1) * scale);
    f.k = live.size;
    f.sha = sha;
    f.s = `${colors.get(r)!.name}: ${s}`;
  });
  for (let i = 1; i < days; i++) if (!whole[i].c.length) Object.assign(whole[i], { n: whole[i - 1].n, k: whole[i - 1].k, s: whole[i - 1].s, sha: whole[i - 1].sha });
  const data: Dataset = { repo: year.login, source: "github", commits: year.total, files, moved: {}, frames: whole };
  const upTo = (frame: number): Share[] => {
    const n = new Map<Language, number>();
    for (let i = 0; i <= frame; i++) for (const [f] of whole[i].c) { const l = colors.get(year.commits[f][0])!; n.set(l, (n.get(l) ?? 0) + 1); }
    return [...n].map(([lang, count]) => ({ lang, count: Math.max(1, Math.round(count * scale)) })).sort((a, b) => b.count - a.count);
  };
  return { story: { data, ...clock }, trees, bed, year, count: upTo };
}
/** The number a garden's place is made from, until someone shuffles it. */
export const gardenSeed = (g: { year: YearData | null; story: Story }) => seedOf(g.year ? `${g.year.login} ${g.year.year}` : g.story.data.repo);
