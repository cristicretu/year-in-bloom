/** Everything on the hill: one repo as one tree, or a person's year with a tree for each repo. */
import { Beats, folderBeats, type Beat } from "./beat";
import type { YearCommit, YearData } from "../data/commits";
import type { Language } from "./languages";
import { grow, type Organism, type Story } from "./organism";
import { dice, seedOf } from "./place";
import { languageCounter, type Share } from "./summary";
import { paceOf, type Pace } from "./pace";
import type { Change, Dataset, Frame } from "./types";

export interface Garden {
  story: Story;
  trees: Organism[];
  /** Commits to repos too small for a tree. They flower in the grass. */
  bed: Organism | null;
  /** A year's work that GitHub counts but doesn't name, as houses in a town. */
  town: Lot[];
  /** Contributions each house stands for. */
  lot: number;
  /** Everyone small who lives here, by who they look after: a repo, or a language. */
  folk: { color: string; start: number }[];
  /** Set for a person's year. */
  year: YearData | null;
  /** The busiest days, by frame. */
  feasts: Set<number>;
  /** Who shows themselves at each step. */
  beats: Beat[][];
  pace: Pace;
  count: (frame: number) => Share[];
}

/** One house. */
export interface Lot { n: number; /** First and last day, in Unix seconds. */ from: number; to: number; /** Seconds into the story. */ start: number }

/** At most this many folk. */
const FOLK = 26;

export function repoGarden(data: Dataset): Garden {
  const o = grow(data);
  const folk = o.byLanguage.slice(0, 12).map(({ lang, leaves }) => ({ color: lang.tint, start: Math.min(...leaves.map((l) => l.start)) }));
  return { story: o, trees: [o], bed: null, town: [], lot: 0, folk, year: null, feasts: new Set(), pace: paceOf(data), beats: folderBeats(data, o.frameTime, folk.map((f) => f.start)), count: languageCounter(data) };
}

/** At most this many trees; a repo needs this many commits to be one. */
const TREES = 11, ROOTS = 3;
/** Clusters of leaves the whole garden can draw. */
const LEAVES = 6400;
/** A tree this small keeps every leaf when the rest are thinned. */
const SPARED = 40;
/** Seconds a full year takes at 1x. */
const LENGTH = 38;
/** Days that earn a lantern, and the fewest commits that do. */
const LAMPS = 12, BUSY = 8;
const DAY = 86400;
const PALETTE = ["#f4a3bf", "#6f9be8", "#f2913f", "#58b9a4", "#f3c443", "#b287dc", "#e0604d", "#9acb4f", "#79c3e6", "#d977a8", "#c9a06c", "#7c86d6"];
/** What one house can stand for: the first of these that keeps the town a hamlet, whatever the year. */
const HOUSE = [200, 500, 1000, 2000, 5000, 10000, 20000, 50000];
const HOUSES = 14;
/** Fewer than this don't make a house. They flower in the grass. */
const SOME = 20;
export const UNNAMED: Language = { name: "Private and other", tint: "#ffc861" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const week = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", timeZone: "UTC" });

/** `owner/name` where the owner is someone else, and just `name` for the person's own. */
export const shortName = (repo: string, login: string) => (repo.toLowerCase().startsWith(`${login.toLowerCase()}/`) ? repo.slice(login.length + 1) : repo);

export function yearGarden(year: YearData, seed: number): Garden {
  const jan = Date.UTC(year.year, 0, 1) / 1000, now = Date.now() / 1000;
  const extra = unnamed(year, jan), newest = Math.max(year.commits.at(-1)?.[1] ?? 0, extra.at(-1)?.[1] ?? 0), commits = extra.length ? [...year.commits, ...extra].sort((a, b) => a[1] - b[1]) : year.commits;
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
  for (const c of commits) perDay.set(dayOf(c[1]), (perDay.get(dayOf(c[1])) ?? 0) + 1);
  const busy = new Map([...perDay].filter(([, n]) => n >= BUSY).sort((a, b) => b[1] - a[1]).slice(0, LAMPS));

  const scale = year.commits.length ? year.total / year.commits.length : 1, worth = (r: number) => (r < 0 ? 1 : scale);
  const all = Math.round(year.total + extra.length);
  const frames = (): Frame[] => Array.from({ length: days }, (_, i) => ({ n: 0, sha: "", t: jan + (i + 0.5) * DAY, s: "", k: 0, c: [] }));
  const lot = HOUSE.find((n) => extra.length / n <= HOUSES) ?? Math.ceil(extra.length / HOUSES), houses = extra.length < SOME ? 0 : Math.max(1, Math.round(extra.length / lot));
  const town = Array.from({ length: houses }, (_, i): Lot => {
    const mine = extra.slice(i * lot, i + 1 === houses ? undefined : (i + 1) * lot);
    return { n: mine.length, from: mine[0][1], to: mine[mine.length - 1][1], start: frameTime[dayOf(mine[0][1])] };
  });
  const named = year.commits.length, spared = sizes.reduce((n, g) => n + Math.min(SPARED, g.n), 0);
  const every = Math.max(1, ((named || extra.length) - spared) / Math.max(1, LEAVES - spared));
  const plant = (mine: YearCommit[], color: Language, crown: boolean): Organism => {
    const kept = every > 1 ? mine.filter((_, i) => i < SPARED || Math.floor(i / every) !== Math.floor((i - 1) / every)) : mine;
    const months = new Set(kept.map((c) => new Date(c[1] * 1000).getUTCMonth()));
    const weeks = new Set(kept.map((c) => Math.floor(dayOf(c[1]) / 7)));
    const branch = (t: number) => {
      const month = new Date(t * 1000).getUTCMonth();
      if (!crown || weeks.size < 3) return "";
      return months.size > 2 ? `${MONTHS[month]}/` : `The week of ${week.format((jan + Math.floor(dayOf(t) / 7) * 7 * DAY) * 1000)}/`;
    };
    const steps = frames();
    const files = kept.map((c, f) => {
      const day = dayOf(c[1]);
      steps[day].c.push([f, 1, 60, 0]);
      return `${branch(c[1])}${String(f).padStart(5, "0")}`;
    });
    return { ...grow({ repo: color.name, source: "github", commits: mine.length, files, moved: {}, frames: steps, entries: kept }, { clock, color, flowers: !crown }) };
  };
  const trees = tall.map(({ i }) => plant(year.commits.filter(([r]) => r === i), colors.get(i)!, true));
  // With nothing public to show, the tree is the same work as the town, a leaf at a time.
  if (!trees.length) trees.push(plant(extra, { ...UNNAMED, tint: "#74b053" }, true));
  const small = new Set(sizes.filter((s) => !tall.includes(s)).map((s) => s.i));
  const loose = commits.filter((c) => (c[0] < 0 ? !houses && named > 0 : small.has(c[0])));
  const bed = loose.length ? plant(loose, { name: "", tint: "#ffffff" }, false) : null;
  colors.set(-1, UNNAMED);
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
  const files = commits.map(([r], i) => `${r < 0 ? "" : year.repos[r]}/${i}`);
  let sum = 0;
  commits.forEach(([r, t, sha, s], i) => {
    const f = whole[dayOf(t)];
    f.c.push([i, 1, 40, 0] as Change);
    f.n = Math.round((sum += worth(r)));
    f.k = live.size;
    if (r < 0) return;
    f.k = live.add(r).size;
    f.sha = sha;
    f.s = `${colors.get(r)!.name}: ${s}`;
  });
  for (let i = 1; i < days; i++) {
    const f = whole[i], was = whole[i - 1];
    if (!f.c.length) Object.assign(f, { n: was.n, k: was.k });
    // A day of unnamed work leaves the last known commit on show.
    if (!f.s) Object.assign(f, { s: was.s, sha: was.sha });
  }
  const data: Dataset = { repo: year.login, source: "github", commits: all, files, moved: {}, frames: whole };
  const upTo = (frame: number): Share[] => {
    const n = new Map<Language, number>();
    for (let i = 0; i <= frame; i++) for (const [f] of whole[i].c) { const r = commits[f][0], l = colors.get(r)!; n.set(l, (n.get(l) ?? 0) + worth(r)); }
    return [...n].map(([lang, count]) => ({ lang, count: Math.max(1, Math.round(count)) })).sort((a, b) => b.count - a.count);
  };
  const seen = new Map<number, number>();
  for (const [r, at] of year.commits) if (!seen.has(r)) seen.set(r, frameTime[dayOf(at)]);
  const folk = [...seen].slice(0, FOLK).map(([r, start]) => ({ color: colors.get(r)!.tint, start }));
  const beats = new Beats(frameTime), met = new Set<number>(), stands = new Map(year.commits.length ? tall.map(({ i }, k) => [i, k]) : []);
  whole.forEach((f, day) => {
    const here = new Set(f.c.map(([c]) => commits[c][0])), known: { tree: number; voice: number }[] = [];
    for (const r of here) {
      const k = stands.get(r);
      if (r >= 0 && !met.has(r)) beats.fresh(day, k ?? -2, k ?? 8 + (met.size % 4)); else if (k !== undefined) known.push({ tree: k, voice: k });
      met.add(r);
    }
    if (town.some((h) => h.start === frameTime[day])) beats.fresh(day, -1, 0);
    beats.again(day, known);
  });
  return { story: { data, ...clock }, beats: beats.at, pace: paceOf(data), trees, bed, town, lot, folk, year, feasts: new Set(busy.keys()), count: upTo };
}

/** What the profile counts beyond the commits that can be read: private work, reviews, issues. One entry each, with no name. */
function unnamed(year: YearData, jan: number): YearCommit[] {
  if (!year.days || year.days.total <= year.total) return [];
  const { total, each } = year.days, scale = year.commits.length ? year.total / year.commits.length : 1, known = new Float64Array(366);
  for (const c of year.commits) known[Math.max(0, Math.min(365, Math.floor((c[1] - jan) / DAY)))] += scale;
  const left = each.map((n, i) => Math.max(0, n - known[i])), sum = left.reduce((a, b) => a + b, 0), want = total - year.total;
  const out: YearCommit[] = [];
  // Days don't always line up, since the calendar and the commits can sit in different time zones. The total is what holds.
  let due = 0;
  left.forEach((n, i) => {
    for (due += sum ? (n / sum) * want : 0; out.length < Math.round(due); ) out.push([-1, jan + (i + 0.5) * DAY, "", ""]);
  });
  return out;
}
/** What a garden counts: GitHub's calendar holds more than commits. */
export const unitOf = (g: Garden) => (g.year && g.year.days && g.story.data.commits > g.year.total ? "contribution" : "commit");
/** The number a garden's place is made from, until someone shuffles it. */
export const gardenSeed = (g: { year: YearData | null; story: Story }) => seedOf(g.year ? `${g.year.login} ${g.year.year}` : g.story.data.repo);
