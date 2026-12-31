# Repo Bloom

Live at [2026.cretu.dev](https://2026.cretu.dev). Type a GitHub username and watch their year grow, from the snow of January to the snow of December. Every repo becomes a tree, a leafy animal or a balloon, and the work nobody can see becomes a town on a floating island, up a crag, or on the back of something asleep. Everyone gets a landscape and a tune of their own. Or paste a repo and watch it grow from its first commit to HEAD as a single tree.

Drag to turn, scroll to zoom, shift-drag to pan. Space plays, the arrow keys move one step. Hover a cluster of leaves to see what it is. Night swaps the birds for crickets and lights the lanterns. Shuffle moves everything somewhere new.

    pnpm install
    pnpm dev
    pnpm build
    pnpm run deploy

## Links and sharing

- `/name` is a person's 2026, `/name/2025` another year, `/owner/repo` a repo. `?place=` keeps a shuffled landscape.
- Make a video records the whole year and then offers to share or save it. Videos and posters carry the site's address.
- Links have a title of their own when posted, and all share one picture, `public/share.jpg`.

It runs on Cloudflare. Files are served as they are, and `worker/index.js` answers the rest: names, and the calendar below. `pnpm run deploy` needs `wrangler`, signed in.

## How a year becomes a garden

- Each public commit is a cluster of leaves, and each repo what they grow on. The busiest is always a tree; the rest are dealt trees, animals and balloons. On a tree, boughs are months, or weeks when the work took less than three months. Animals and balloons swell as they gain leaves.
- The ten or so busiest repos grow this way. Commits to the rest are flowers in the grass, in their repo's colour.
- Most of a working year is often private. GitHub's contribution calendar counts it without saying what it was, so it grows as a town: lit windows, shut doors, one house for every 200 contributions, or 500, or 1,000, so that it never has more than 14 and never crowds out the work that has a name. Each has a roof in the colour of the month it was built. What carries the town grows with it. It includes reviews, issues and pull requests, since the calendar does. Fewer than 20 contributions are flowers instead. When a year has no public commits at all, the same work also grows as the tree.
- The pace of the work is the weather. A slow month is still; a fast one bends the trees, blows leaves and snow sideways, draws strokes of wind across the sky, quickens the tune and walks the camera round faster in a video. It is measured over about three weeks, against the busiest stretch of the same year. The count for the last 30 days is under the date.
- Time runs evenly, a day at a step, and the seasons follow the calendar. They are northern ones.
- The twelve busiest days, of at least eight commits, hang a lantern in the repo that took most of the day, if it is a tree.
- The small folk in the grass each look after one repo. They wear its colour and turn up on the day of its first commit, up to 26 of them.
- Colours tell repos apart. They do not stand for languages, and Shuffle deals them again.
- A year of more than 6,400 commits is thinned, small trees least. The interface says how many are drawn.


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

The land (a knoll, a lake with islands, terraces, tall peaks, a coast or a vale), the time of day, what carries the town, how the grove is laid out, the whales, carp or train in the distance, the cottage and what stands around it, bark, leaf shape and the way branches bend all come from one number. So does the season, for a single repo. By default that number is made from the name, so everyone has a place of their own and keeps it. Shuffle picks another and adds it to the link as `place`. None of it says anything about the work.

A repo on its own gets the same land and visitors. Its folk each look after a language.

Trees above 5,200 files are thinned per directory. File and language counts always use the full set.

## Sound

Everything is synthesised in the browser with Web Audio; there are no audio files. The same number that makes a place also writes its tune (`src/engine/song.ts`): a key, a pace, a run of chords, and phrases that answer each other. It is played on a ukulele and a marimba, with someone whistling along, a shaker and a few finger snaps.

The work decides how much of the tune is heard. Busy weeks bring in the whole band and quiet ones leave the ukulele alone. Everything is played on the chord of the moment, from where it stands. A repo pops when it appears and bounces as it does, with a note and a greeting of its own, the busiest lowest. When work comes back to it after a while it pops on the same note again, and pointing at it plays the greeting. For a single repo it is the top folders that have voices. A new house is a knock and a low pop, a very busy day rings, and unnamed work keeps time on the thumb piano. When the year ends, so does the tune. Birds sing by day, crickets at night, leaves fall in autumn, and snow quiets them all. Hovering plays a note that fits.

Browsers block sound until the first click or key press, so it starts then. Recorded videos include it unless sound is off.

## Data

`scripts/extract-git.mjs` turns a local clone into a preset, using every commit and following renames:

    node scripts/extract-git.mjs <clone> <owner/name> public/presets/<name>.json

Clone fresh from GitHub first: a working copy may sit on an old branch. The script needs Node 24, since it shares `src/data/calendar.ts` with the app. The bundled presets are diri, split-morph, ripgrep and svelte.

When a preset opens, one request to GitHub adds whatever was committed since. If that fails, or more than 300 files changed, the preset plays as it is and the interface says where it ends. Then it is time to run the script again.

A person's year comes from GitHub's commit search, with the author's own clock deciding the day. It covers public repos only, even with a token, so private names never reach a poster. Search reads default branches only, skips most forks, and misses commits made with an email GitHub can't match to the account. Strangers' copies of a repo turn up in it too, so a commit found in several repos is credited to the person's own, or else to the oldest. Without a token it answers ten times a minute. With fewer left, a busy year is sampled more thinly, and with almost none the page counts down and carries on. The front page opens a bundled year without searching, so all ten are left for the visitor. Ten searches read up to 1,000 commits whole. In a busier year only repos of the person and their public organisations count, sampled at an even rate if there are still too many. The interface says when either happens.

The contribution calendar is a page, not an API, and browsers may not read it from another site. So the site asks for it under its own address, `/calendar`: `vite.config.ts` passes that on to GitHub for `dev` and `preview`, and `worker/index.js` does once deployed, keeping each answer for half an hour. On another host, add the same. Without it, only public commits grow, except for presets, which carry their calendar with them. Private work is counted only for people who chose to show it on their profile.

`scripts/extract-year.mjs` reads every commit, slowly, and writes a preset:

    node scripts/extract-year.mjs <login> <year> public/presets/people/<login>.json

Any other repo is read from the GitHub API in at most five requests, plus retries when GitHub returns a server error: commit pages from the start, middle and end, the HEAD tree, and one or two earlier trees. Comparing trees shows which files were added, deleted, moved or edited between two known commits. The exact commit inside that window is estimated from commit subjects, and the interface says so. With a token, up to 400 commit diffs are read instead.

GitHub truncates very large trees (Linux stops at `drivers/thermal`). The interface says where.

## Speed

- `src/engine/room.ts` gives each tree room to spread. Its answer decides where everything stands, so changes there must leave it the same to the last digit.
- Shadows and reflections take turns, one per frame. Posters, videos and jumps in time draw both.
- A device that takes more than 21 ms a frame gets fewer pixels, in two steps, unless that turns out not to help.
- `index.html` holds the front page as `App.tsx` draws it, so it can be read and typed in before the code arrives. Change both together.

## Safari

Safari tints its bars with whatever is fixed at each edge, so two strips lie under the picture and take its colours, read back twice a second. The page keeps clear of the notch and the home bar, and can be added to the Home Screen or the Dock.

## Checks

    pnpm typecheck
    pnpm build && node scripts/shots.mjs owner/repo

`shots.mjs` needs Google Chrome, writes screenshots to `qa/`, and reports playback rate and console errors.
