# Repo Bloom

Paste a public GitHub repo and watch it grow from its first commit to HEAD.

    pnpm install
    pnpm dev
    pnpm build

## How a repo becomes a shape

The same history always grows the same organism. There is no random input.

- Each directory is a limb. Whatever was added to it buds along the limb in order of birth, so distance along a limb is age.
- Limb width follows the lines changed in everything downstream.
- Files that arrived in one commit share a twig. Directories with more than 30 buds split into boughs.
- A file changed in five or more commits opens into a blossom with one stamen per commit, up to 44.
- Deleted files wither to a grey stalk with an open ring.
- Files at the repo root grow as rootlets. One dominant directory makes a trunk; several equal ones spread radially.

Trees above 5,200 files are thinned per directory. File and language counts always use the full set.

## Data

`scripts/extract-git.mjs` turns a local clone into a preset, using every commit and following renames:

    node scripts/extract-git.mjs <clone> <owner/name> public/presets/<name>.json --frames 500

Long histories are folded into evenly sized runs of commits. The bundled presets are diri, split-morph, ripgrep and svelte.

Any other repo is read from the GitHub API in at most five requests: commit pages from the start, middle and end, the HEAD tree, and one or two earlier trees. Comparing trees shows which files were added, deleted, moved or edited between two known commits. The exact commit inside that window is estimated from commit subjects, and the interface says so. With a token, up to 400 commit diffs are read instead.

GitHub truncates very large trees (Linux stops at `drivers/thermal`). The interface says where.

## Checks

    pnpm typecheck
    pnpm build && node scripts/shots.mjs owner/repo

`shots.mjs` needs Google Chrome, writes screenshots to `qa/`, and reports playback rate and console errors.
