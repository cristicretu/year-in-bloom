#!/usr/bin/env node
// Writes a person's year as a preset, from every public commit GitHub's search returns.
// Usage: node scripts/extract-year.mjs <login> <year> <out.json>   (about 10 pages a minute without GITHUB_TOKEN)
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { daysPath, readDays } from "../src/data/days.ts";
import { gather, yearQuery } from "../src/data/commits.ts";

const [login, yearText, out] = process.argv.slice(2);
const year = Number(yearText);
if (!login || !year || !out) throw new Error("usage: extract-year.mjs <login> <year> <out.json>");
const token = process.env.GITHUB_TOKEN;
const get = async (path) => {
  for (;;) {
    const res = await fetch(`https://api.github.com/${path}`, { headers: { Accept: "application/vnd.github+json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    if (res.status === 403 || res.status === 429) {
      const wait = Math.max(5, Number(res.headers.get("x-ratelimit-reset")) - Date.now() / 1000 + 1);
      await new Promise((r) => setTimeout(r, Math.min(90, wait) * 1000));
      continue;
    }
    if (!res.ok) throw new Error(`${res.status} ${await res.text()}`);
    return res.json();
  }
};
const iso = (d) => d.toISOString().slice(0, 10);
const found = [];
let total = 0;
// Search stops at 1,000 results, so a window that holds more is halved.
const read = async (from, to) => {
  const path = `${yearQuery(login, iso(from), iso(to))}&sort=author-date&order=asc&per_page=100`;
  const first = await get(path);
  if (first.total_count > 1000 && to - from > 864e5) {
    const middle = new Date(Math.floor((+from + +to) / 2 / 864e5) * 864e5);
    await read(from, middle);
    return read(new Date(+middle + 864e5), to);
  }
  total += first.total_count;
  found.push(...first.items);
  for (let p = 2; p <= Math.min(10, Math.ceil(first.total_count / 100)); p++) found.push(...(await get(`${path}&page=${p}`)).items);
  console.log(`${iso(from)} to ${iso(to)}: ${first.total_count}`);
};
await read(new Date(Date.UTC(year, 0, 1)), new Date(Math.min(Date.UTC(year, 11, 31), Date.now())));
const data = gather(login, year, 0, found); // everything was read, so what is left after duplicates is the total
const page = await fetch(`https://github.com/users/${daysPath(login, year)}`);
data.days = (page.ok && readDays(await page.text(), year)) || undefined;
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(data));
console.log(`${data.login} ${year}: ${data.commits.length} of ${total} commits in ${data.repos.length} repos, ${data.days?.total ?? "unknown"} contributions`);
