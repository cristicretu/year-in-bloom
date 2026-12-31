import { repoGarden, yearGarden, type Garden } from "../engine/garden";
import type { Dataset } from "../engine/types";
import { byCalendar, untilToday } from "./calendar";
import type { YearData } from "./commits";
import { catchUp, loadFromGitHub, LoadError, parseRepo } from "./github";
import { loadDays, loadYear, topUp } from "./year";

export const people = ["cristicretu", "BurntSushi"];
/** The year this site is about. */
export const YEAR = 2026;
export const presets = [
  { repo: "cristicretu/diri", label: "diri" },
  { repo: "cristicretu/split-morph", label: "split-morph" },
  { repo: "BurntSushi/ripgrep", label: "ripgrep" },
  { repo: "sveltejs/svelte", label: "svelte" },
];

/** What was asked for, once read. A year's trees also depend on the seed, so they are grown on demand. */
export type Loaded = { repo: string; garden: Garden; year?: undefined } | { year: YearData; repo?: undefined };
export const plant = (l: Loaded, seed: number): Garden => (l.year ? yearGarden(l.year, seed) : l.garden);

const parsePerson = (input: string) => /^(?:(?:https?:\/\/)?(?:www\.)?github\.com\/)?@?([a-z\d](?:[a-z\d-]{0,38}))\/?$/i.exec(input.trim())?.[1] ?? null;

const cache = new Map<string, Loaded>();

async function preset<T>(path: string, name: string, signal: AbortSignal): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}presets/${path}.json`, { signal });
  if (!res.ok) throw new LoadError(`Couldn't open ${name}. Reload the page and try again.`);
  return (await res.json()) as T;
}

/** `asIs` opens a bundled year without asking GitHub for more, which would use up a search the visitor needs for their own. */
export async function load(input: string, year: number, token: string, say: (s: string) => void, signal: AbortSignal, asIs = false): Promise<Loaded> {
  const person = parsePerson(input), repo = person ? null : parseRepo(input);
  if (!person && !repo) throw new LoadError("Enter a GitHub username, or a repo as owner/name.");
  const id = (person ? `${person} ${year}` : repo!).toLowerCase();
  const known = person ? year === YEAR && people.find((p) => p.toLowerCase() === person.toLowerCase()) : presets.find((p) => p.repo.toLowerCase() === id);
  const key = asIs ? `${id} as is` : known || !token ? id : `${id} full`;
  const hit = cache.get(key);
  if (hit) return hit;
  let out: Loaded;
  if (person) {
    const counting = asIs ? Promise.resolve(undefined) : loadDays(person, year, signal);
    // Someone whose work is all private still has a year.
    const quiet = async (e: unknown): Promise<YearData> => {
      if (e instanceof LoadError && e.empty && (await counting)?.each.some(Boolean)) return { login: person, year, total: 0, repos: [], commits: [] };
      throw e;
    };
    const [data, days] = await Promise.all([
      typeof known === "string" ? preset<YearData>(`people/${known}`, known, signal).then((d) => (asIs ? d : topUp(d, token, signal))) : loadYear(person, year, token, say, signal).catch(quiet),
      counting,
    ]);
    out = { year: { ...data, days: days ?? data.days } };
  } else {
    let data: Dataset;
    if (known && typeof known !== "string") data = await catchUp(await preset<Dataset>(known.label, known.repo, signal), token, signal);
    else data = await loadFromGitHub(repo!, token, say, signal);
    data = byCalendar(data);
    // Standing until today would be a claim that nothing happened since.
    if (!data.stale) data = untilToday(data);
    out = { repo: data.repo, garden: repoGarden(data) };
  }
  cache.set(key, out);
  return out;
}
