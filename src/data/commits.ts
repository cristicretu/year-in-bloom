/** A person's year, as GitHub's commit search returns it. Free of browser code, so scripts can share it. */
import type { Days } from "./days";

export type YearCommit = [repo: number, unix: number, sha: string, subject: string];
export interface YearData {
  login: string;
  year: number;
  /** Public commits GitHub counts for the year. */
  total: number;
  repos: string[];
  /** Oldest first. Fewer than `total` when only a sample could be read. */
  commits: YearCommit[];
  /** Set when only repos of the person and their public organisations were read. */
  close?: boolean;
  /** Presets only: true when newer commits exist but could not be read. */
  stale?: boolean;
  /** Everything GitHub counts on their profile, when it could be read. */
  days?: Days;
}
export interface Found {
  sha: string;
  author: { login: string } | null;
  commit: { message: string; author: { date: string } };
  repository: { id: number; fork: boolean; full_name: string };
}
/** Only public work: a token can see private repos, and their names must never end up on a poster. */
export const yearQuery = (login: string, from: string, to: string, owners: string[] = []) =>
  `search/commits?q=${encodeURIComponent([`author:${login}`, `author-date:${from}..${to}`, "is:public", ...owners.map((o) => `user:${o}`)].join(" "))}`;

/** Folds search results into a year. The author's own clock decides which day a commit belongs to. */
export function gather(login: string, year: number, total: number, found: Found[]): YearData {
  const repos: string[] = [], index = new Map<string, number>(), seen = new Map<string, Found>();
  const commits: YearCommit[] = [];
  // Strangers push copies of popular repos, and search counts them all. A commit belongs to
  // the person's own repo if it is there, and otherwise to the oldest one that holds it.
  const rank = ({ repository: r }: Found) => (r.full_name.toLowerCase().startsWith(`${login.toLowerCase()}/`) ? 0 : r.fork ? 2 : 1);
  for (const f of found) {
    const had = seen.get(f.sha);
    if (!had || rank(f) < rank(had) || (rank(f) === rank(had) && f.repository.id < had.repository.id)) seen.set(f.sha, f);
  }
  for (const f of seen.values()) {
    const local = f.commit.author.date.slice(0, 19), t = Date.parse(`${local}Z`) / 1000;
    if (!local.startsWith(String(year))) continue;
    const name = f.repository.full_name;
    if (!index.has(name)) index.set(name, repos.push(name) - 1);
    commits.push([index.get(name)!, t, f.sha.slice(0, 7), f.commit.message.split("\n")[0].slice(0, 120)]);
  }
  commits.sort((a, b) => a[1] - b[1]);
  const named = found.find((f) => f.author?.login.toLowerCase() === login.toLowerCase())?.author?.login;
  return { login: named ?? login, year, total: Math.max(total, commits.length), repos, commits };
}
