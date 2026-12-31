import type { YearCommit } from "../data/commits";

/** 0 edited, 1 created, 2 deleted, 3 renamed */
export type ChangeKind = 0 | 1 | 2 | 3;
export type Change = [file: number, kind: ChangeKind, added: number, deleted: number, commits?: number];

export interface Frame {
  /** 1-based ordinal of the newest commit in this step. */
  n: number;
  sha: string;
  /** Unix seconds. */
  t: number;
  s: string;
  /** Files alive in the repo after this frame. */
  k: number;
  c: Change[];
  /** True when the commit list was not fetched for this stretch. */
  gap?: boolean;
}

export interface Dataset {
  /** A person's year only: the commit behind each entry of `files`. */
  entries?: YearCommit[];
  repo: string;
  source: "git" | "github";
  commits: number;
  /** Presets only: the full sha they were read at, to ask GitHub what came after. */
  head?: string;
  /** Presets only: true when newer commits exist but could not be read. */
  stale?: boolean;
  files: string[];
  /** file index -> the path it was created under, when it has since moved */
  moved: Record<string, string>;
  frames: Frame[];
  /** Snapshot-derived histories only: the unix window in which each file first appeared. */
  windows?: Record<number, [number, number]>;
  /** Last path GitHub returned, when it cut the file tree short. */
  cutAt?: string;
  /** The oldest commits could not be read: the story starts later and the total is approximate. */
  startsLate?: boolean;
}
