# Repo Bloom

Paste a public GitHub repo and watch it grow from its first commit to HEAD, as a painted tree on a hill.

Drag to turn, scroll to zoom, shift-drag to pan. Space plays, the arrow keys step one commit. Hover a file to see its path and history. Night swaps the birds for crickets and lights the lanterns.

    pnpm install
    pnpm dev
    pnpm build

## How a repo becomes a tree

The same history always grows the same tree. The weather moves on its own clock and changes nothing about the shape.

- Each directory is a branch. Whatever was added to it buds along the branch in order of birth, so distance along a branch is age.
- Branch width follows the lines changed in everything downstream.
- Buds spiral around their branch by the golden angle. Each branch then takes the direction with the most open space.
- Files that arrived in one commit share a twig. Directories with more than 30 buds split into boughs.
- Each file is a cluster of leaves, coloured by language. It gets fuller as the file changes more.
- The most-changed files carry a lantern: up to 26 of them, with at least eight commits each.
- Deleted files drop their leaves, which stay in the grass. The bare twig remains.
- Files at the repo root are the larger flowers around the foot of the trunk.
- Each commit sends light up the trunk to the exact files it changed.

The cottage, hills and small wildflowers are scenery and carry no data.

Trees above 5,200 files are thinned per directory. File and language counts always use the full set.

## Sound

Everything is synthesised in the browser with Web Audio; there are no audio files. Every commit plays a piano note during playback. The directory it changed most sets the pitch, and the number of lines changed sets how hard it is struck. Browsers block sound until the first click or key press, so it starts then. Recorded videos include it unless sound is off.

## Data

`scripts/extract-git.mjs` turns a local clone into a preset, using every commit and following renames:

    node scripts/extract-git.mjs <clone> <owner/name> public/presets/<name>.json --frames 500

Long histories are folded into evenly sized runs of commits. The bundled presets are diri, split-morph, ripgrep and svelte.

Any other repo is read from the GitHub API in at most five requests, plus retries when GitHub returns a server error: commit pages from the start, middle and end, the HEAD tree, and one or two earlier trees. Comparing trees shows which files were added, deleted, moved or edited between two known commits. The exact commit inside that window is estimated from commit subjects, and the interface says so. With a token, up to 400 commit diffs are read instead.

GitHub truncates very large trees (Linux stops at `drivers/thermal`). The interface says where.

## Checks

    pnpm typecheck
    pnpm build && node scripts/shots.mjs owner/repo

`shots.mjs` needs Google Chrome, writes screenshots to `qa/`, and reports playback rate and console errors.
