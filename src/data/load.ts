import type { Dataset } from "../engine/types";
import { loadFromGitHub, LoadError, parseRepo } from "./github";

export const presets = [
  { repo: "cristicretu/diri", label: "diri" },
  { repo: "cristicretu/split-morph", label: "split-morph" },
  { repo: "BurntSushi/ripgrep", label: "ripgrep" },
  { repo: "sveltejs/svelte", label: "svelte" },
];

const cache = new Map<string, Dataset>();

export async function load(input: string, token: string, say: (s: string) => void, signal: AbortSignal): Promise<Dataset> {
  const repo = parseRepo(input);
  if (!repo) throw new LoadError("Enter a repo as owner/name, or paste its GitHub link.");
  const id = repo.toLowerCase();
  const preset = presets.find((p) => p.repo.toLowerCase() === id);
  const key = preset || !token ? id : `${id} full`;
  const hit = cache.get(key);
  if (hit) return hit;
  let data: Dataset;
  if (preset) {
    const res = await fetch(`${import.meta.env.BASE_URL}presets/${preset.label}.json`, { signal });
    if (!res.ok) throw new LoadError(`Couldn't open ${preset.repo}. Reload the page and try again.`);
    data = await res.json();
  } else data = await loadFromGitHub(repo, token, say, signal);
  cache.set(key, data);
  return data;
}
