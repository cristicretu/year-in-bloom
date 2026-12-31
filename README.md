# Repo Bloom

Type a GitHub username and watch their year grow on a hill, one tree for each repo, from the snow of January to the snow of December. Or paste a repo and watch it grow from its first commit to HEAD as a single tree.

Drag to turn, scroll to zoom, shift-drag to pan. Space plays, the arrow keys move one step. Hover a cluster of leaves to see what it is. Night swaps the birds for crickets and lights the lanterns. Shuffle moves everything somewhere new.

    pnpm install
    pnpm dev
    pnpm build

## How a year becomes a grove

- Each repo is a tree, and each public commit a cluster of leaves on it. Boughs are months, or weeks when the work took less than three months.
- The ten or so busiest repos are trees. Commits to the rest are flowers in the grass, in their repo's colour.
- Most of a working year is often private. GitHub's contribution calendar counts it without saying what it was, so it grows as a green wood around the hill: one tree for every 200 contributions, planted outward in the order they were made and coloured by month. It includes reviews, issues and pull requests, since the calendar does. Beyond 64 trees each one stands for more.
- Time runs evenly, a day at a step, and the seasons follow the calendar. They are northern ones.
- The twelve busiest days, of at least eight commits, hang a lantern in the repo that took most of the day.
- Colours tell repos apart. They do not stand for languages, and Shuffle deals them again.
- A year of more than 6,400 contributions is thinned, small trees least. The interface says how many are drawn.

In January the page opens on the year just gone.

## How a repo becomes a tree

Playback runs on the calendar, not on commit numbers. It has at most 300 steps: a day each for a repo a few months old, hours for one begun this week, two weeks or more for one that is ten years old. It always runs to today, and quiet stretches pass quickly.

- Each directory is a branch. Whatever was added to it buds along the branch in order of birth, so distance along a branch is age.
- Branch width follows the lines changed in everything downstream.
- Buds spiral around their branch by the golden angle. Each branch then takes the direction with the most open space.
- Files that arrived in one step share a twig. Directories with more than 30 buds split into boughs.
- Each file is a cluster of leaves, coloured by language. It gets fuller as the file changes more.
- The most-changed files carry a lantern: up to 26 of them, with at least eight commits each.
- Deleted files drop their leaves, which stay in the grass. The bare twig remains.
- Files at the repo root are the larger flowers around the foot of the trunk. If they are most of the repo, they grow on the tree instead.
- Each step sends light up the trunk to the exact files it changed.
- The more files a repo has, the more its tree towers over the hill.

## What is only scenery

Season, time of day, hills, mountains, the cottage and what stands around it, bark, leaf shape and the way branches bend all come from one number. By default that number is made from the repo's name, so every repo has a place of its own and keeps it. Shuffle picks another and adds it to the link as `place`. None of it says anything about the code.

Trees above 5,200 files are thinned per directory. File and language counts always use the full set.

## Sound

Everything is synthesised in the browser with Web Audio; there are no audio files, and nothing loops. Each step of playback strikes up to three notes, one for each tree or directory that changed most, heard from where it stands. A commit is a small glass note, unnamed work is mostly wood, a flower is a soft tap, a new tree climbs three notes, and the busiest days ring. The melody wanders a step or two at a time in A major pentatonic and comes in phrases with rests between. Under it one quiet chord changes with each twelfth of the story. Birds sing by day, crickets at night, leaves fall in autumn, and snow quiets them all. Hovering plays the leaf under the pointer.

Browsers block sound until the first click or key press, so it starts then. Recorded videos include it unless sound is off.

## Data

`scripts/extract-git.mjs` turns a local clone into a preset, using every commit and following renames:

    node scripts/extract-git.mjs <clone> <owner/name> public/presets/<name>.json

Clone fresh from GitHub first: a working copy may sit on an old branch. The script needs Node 24, since it shares `src/data/calendar.ts` with the app. The bundled presets are diri, split-morph, ripgrep and svelte.

When a preset opens, one request to GitHub adds whatever was committed since. If that fails, or more than 300 files changed, the preset plays as it is and the interface says where it ends. Then it is time to run the script again.

A person's year comes from GitHub's commit search, with the author's own clock deciding the day. It covers public repos only, even with a token, so private names never reach a poster. Search reads default branches only, skips most forks, and misses commits made with an email GitHub can't match to the account. Strangers' copies of a repo turn up in it too, so a commit found in several repos is credited to the person's own, or else to the oldest. Without a token it answers ten times a minute, which reads up to 1,000 commits whole. In a busier year only repos of the person and their public organisations count, sampled at an even rate if there are still too many. The interface says when either happens.

The contribution calendar is a page, not an API, and browsers may not read it from another site. So the site asks for it under its own address, `/calendar`: `vite.config.ts` passes that on to GitHub for `dev` and `preview`, and `vercel.json` does on Vercel. On another host, add the same rewrite. Without it, only public commits grow, except for presets, which carry their calendar with them. Private work is counted only for people who chose to show it on their profile.

`scripts/extract-year.mjs` reads every commit, slowly, and writes a preset:

    node scripts/extract-year.mjs <login> <year> public/presets/people/<login>.json

Any other repo is read from the GitHub API in at most five requests, plus retries when GitHub returns a server error: commit pages from the start, middle and end, the HEAD tree, and one or two earlier trees. Comparing trees shows which files were added, deleted, moved or edited between two known commits. The exact commit inside that window is estimated from commit subjects, and the interface says so. With a token, up to 400 commit diffs are read instead.

GitHub truncates very large trees (Linux stops at `drivers/thermal`). The interface says where.

## Checks

    pnpm typecheck
    pnpm build && node scripts/shots.mjs owner/repo

`shots.mjs` needs Google Chrome, writes screenshots to `qa/`, and reports playback rate and console errors.
