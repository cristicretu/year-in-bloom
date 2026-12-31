/**
 * Reads a person's year from GitHub's commit search: up to ten requests, all a visitor gets in a minute.
 * Up to 1,000 commits are read whole. Beyond that, only repos of the person and their organisations are asked for,
 * and if those still hold more, the year is cut into even spans and each gives a sample.
 */
import { gather, yearQuery, type Found, type YearData } from "./commits";
import { daysPath, readDays, type Days } from "./days";
import { plural } from "../engine/summary";
import { LoadError } from "./github";

/** Requests a minute, with a little left for one more visitor behind the same address. */
const ALONE = 10, SIGNED = 28;
/** With at least this many searches left, a thinner sample now beats a fuller one in a minute. */
const ENOUGH = 4;
/** How often one search waits for GitHub to answer again. */
const WAITS = 2;
/** `spare` is how many more searches GitHub will answer this minute. */
interface Page { total_count: number; items: Found[]; spare: number }

/** Counts down until GitHub answers searches again. */
async function pause(seconds: number, say: Say, signal: AbortSignal) {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; ) {
    say(`GitHub only answers a few searches a minute. Carrying on in ${plural(Math.ceil((end - Date.now()) / 1000), "second")}`);
    await new Promise((r) => setTimeout(r, 1000));
    signal.throwIfAborted();
  }
}

type Say = (s: string) => void;
async function search(path: string, token: string, login: string, signal: AbortSignal, say?: Say, waits = WAITS): Promise<Page> {
  let res: Response;
  try {
    res = await fetch(`https://api.github.com/${path}`, { signal, headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
  } catch (e) {
    if (signal.aborted) throw e;
    throw new LoadError("Couldn't reach GitHub. Check your connection and try again.");
  }
  if (res.ok) return { ...((await res.json()) as Page), spare: Number(res.headers.get("x-ratelimit-remaining") ?? Infinity) };
  if (res.status === 401) throw new LoadError("GitHub rejected that token. Check it, or clear it to continue without one.");
  if (res.status === 422) throw new LoadError(`No GitHub user called ${login}. Check the spelling.`);
  if (res.status === 403 || res.status === 429) {
    const reset = Number(res.headers.get("retry-after")) || Math.ceil(Number(res.headers.get("x-ratelimit-reset")) - Date.now() / 1000);
    const wait = reset > 0 && reset < 90 ? reset + 1 : 60;
    if (!say || !waits) throw new LoadError(`GitHub only answers a few searches a minute. Try again in ${wait} seconds.`);
    await pause(wait, say, signal);
    say(`Reading ${login}'s year`);
    return search(path, token, login, signal, say, waits - 1);
  }
  throw new LoadError(`GitHub returned an error (${res.status}). Try again in a moment.`);
}

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY = 864e5;

/** The person, and the organisations they show on their profile. */
async function ownersOf(login: string, token: string, signal: AbortSignal): Promise<string[]> {
  try {
    const res = await fetch(`https://api.github.com/users/${login}/orgs?per_page=20`, { signal, headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return res.ok ? [login, ...((await res.json()) as { login: string }[]).map((o) => o.login)] : [login];
  } catch (e) {
    if (signal.aborted) throw e;
    return [login];
  }
}

export async function loadYear(login: string, year: number, token: string, say: (s: string) => void, signal: AbortSignal): Promise<YearData> {
  const from = Date.UTC(year, 0, 1), to = Math.min(Date.UTC(year, 11, 31), Date.now());
  let owners: string[] = [], left = (token ? SIGNED : ALONE) - 1;
  const ask = (a: number, b: number, page: number, sorted = true) =>
    search(`${yearQuery(login, iso(a), iso(b), owners)}${sorted ? "&sort=author-date&order=asc" : ""}&per_page=100&page=${page}`, token, login, signal, say);
  say(`Reading ${login}'s ${year}`);
  let first = await ask(from, to, 1);
  if (!first.total_count) throw new LoadError(`${login} has no public commits in ${year}.`, true);
  if (first.total_count > 1000) {
    // Too many to tell originals from copies, so only repos that are surely theirs count.
    const everywhere = first;
    owners = await ownersOf(login, token, signal);
    first = await ask(from, to, 1);
    left--;
    if (!first.total_count) { owners = []; first = everywhere; }
  }
  // Someone who has just looked at another year has fewer searches left.
  if (first.spare >= ENOUGH) left = Math.min(left, first.spare);
  const close = owners.length > 0, total = first.total_count, pages = Math.ceil(total / 100);
  if (total <= 1000 && pages - 1 <= left) {
    const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => ask(from, to, i + 2)));
    return { ...gather(login, year, 0, [first, ...rest].flatMap((p) => p.items)), close }; // all of it was read; a few may have been duplicates
  }
  // The first page only covers the start of the year, so a sample leaves it out.
  const days = Math.round((to - from) / DAY) + 1, span = days / left;
  const parts = await Promise.all(Array.from({ length: left }, (_, i) => ask(from + Math.floor(i * span) * DAY, from + (Math.floor((i + 1) * span) - 1) * DAY, 1, false)));
  // Every span is thinned to the same rate, so a quiet month never looks busy.
  const rate = Math.min(...parts.filter((p) => p.total_count).map((p) => Math.min(1, p.items.length / p.total_count)));
  return { ...gather(login, year, total, parts.flatMap((p) => p.items.slice(0, Math.max(1, Math.round(p.total_count * rate))))), close };
}

/** The profile page has no open API, so the site passes it on under its own address. Without that, only commits are shown. */
export async function loadDays(login: string, year: number, signal: AbortSignal): Promise<Days | undefined> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}calendar/${daysPath(login, year)}`, { signal: AbortSignal.any([signal, AbortSignal.timeout(6000)]), credentials: "omit" });
    return (res.ok && readDays(await res.text(), year)) || undefined;
  } catch (e) {
    if (signal.aborted) throw e;
    return undefined;
  }
}

/** Adds what was committed after a preset was made. If GitHub can't say, the preset ends where it ends. */
export async function topUp(data: YearData, token: string, signal: AbortSignal): Promise<YearData> {
  const last = data.commits[data.commits.length - 1][1] * 1000, end = Date.UTC(data.year, 11, 31);
  try {
    const late = AbortSignal.any([signal, AbortSignal.timeout(4000)]);
    const more = await search(`${yearQuery(data.login, iso(last), iso(Math.min(end, Date.now())))}&sort=author-date&order=desc&per_page=100`, token, data.login, late);
    if (more.total_count > 100) return { ...data, stale: true };
    const known = new Set(data.commits.map((c) => c[2]));
    const fresh = gather(data.login, data.year, 0, more.items.filter((f) => !known.has(f.sha.slice(0, 7))));
    const at = fresh.repos.map((r) => (data.repos.includes(r) ? data.repos.indexOf(r) : data.repos.push(r) - 1));
    const commits = [...data.commits, ...fresh.commits.map(([r, ...c]) => [at[r], ...c] as YearData["commits"][number])].sort((a, b) => a[1] - b[1]);
    return { ...data, commits, total: data.total + fresh.commits.length };
  } catch (e) {
    if (signal.aborted) throw e;
    return { ...data, stale: true };
  }
}
