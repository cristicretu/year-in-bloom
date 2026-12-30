# Repo Bloom

Paste a public GitHub repo and watch it grow from its first commit to HEAD, as a painted tree on a hill.

Drag to turn, scroll to zoom, shift-drag to pan. Space plays, the arrow keys move one step. Hover a file to see its path and history. Night swaps the birds for crickets and lights the lanterns. Shuffle moves the tree somewhere new.

    pnpm install
    pnpm dev
    pnpm build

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

Everything is synthesised in the browser with Web Audio; there are no audio files. Every step of playback plays up to three piano notes, one for each directory it changed most. The directory sets the pitch, and the number of lines changed sets how hard the note is struck. Browsers block sound until the first click or key press, so it starts then. Recorded videos include it unless sound is off.

## Data

`scripts/extract-git.mjs` turns a local clone into a preset, using every commit and following renames:

    node scripts/extract-git.mjs <clone> <owner/name> public/presets/<name>.json

Clone fresh from GitHub first: a working copy may sit on an old branch. The script needs Node 24, since it shares `src/data/calendar.ts` with the app. The bundled presets are diri, split-morph, ripgrep and svelte.

When a preset opens, one request to GitHub adds whatever was committed since. If that fails, or more than 300 files changed, the preset plays as it is and the interface says where it ends. Then it is time to run the script again.

Any other repo is read from the GitHub API in at most five requests, plus retries when GitHub returns a server error: commit pages from the start, middle and end, the HEAD tree, and one or two earlier trees. Comparing trees shows which files were added, deleted, moved or edited between two known commits. The exact commit inside that window is estimated from commit subjects, and the interface says so. With a token, up to 400 commit diffs are read instead.

GitHub truncates very large trees (Linux stops at `drivers/thermal`). The interface says where.

## Checks

    pnpm typecheck
    pnpm build && node scripts/shots.mjs owner/repo

`shots.mjs` needs Google Chrome, writes screenshots to `qa/`, and reports playback rate and console errors.
