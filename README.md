# Year in Bloom

A year on GitHub, grown into a small painted world. See yours at **[2026.cretu.dev](https://2026.cretu.dev)**.

<p align="center">
  <a href="https://2026.cretu.dev/cristicretu"><img src="docs/year.webp" width="600" alt="A garden growing from January to December: snow, a green spring by a lake, a summer night with a lit train, a gold autumn, and a big purple tree in the December snow"></a>
</p>

Type a username and the year plays from January to today. Your busiest repo is a big tree. The others are smaller trees, animals made of leaves, or balloons, and every cluster of leaves is a commit. Private work shows as a small town, if you have chosen to count it on your profile.

The weather follows your pace, so a busy month is windy. Everyone gets their own landscape and their own tune, played live in the browser.

| May | September | October |
| :-: | :-: | :-: |
| <img src="docs/may.webp" width="260" alt="Leafy animals on a green hill, with a castle on a floating island"> | <img src="docs/september.webp" width="260" alt="A lit train crossing a viaduct at night"> | <img src="docs/october.webp" width="260" alt="A red tree on a gold hill beside a purple lake"> |

You can also:

- save the year as a video, with its music, or as a poster
- open a single repo, such as [sveltejs/svelte](https://2026.cretu.dev/sveltejs/svelte), and watch it grow from its first commit
- press Shuffle for a different landscape
- drag to turn, scroll to zoom, and point at the leaves to see what they are

## Run it

You need Node 24 and pnpm.

    pnpm install
    pnpm dev

No keys or accounts are needed. GitHub limits how much it answers without a token, so a very busy year is sampled. Open a world and choose Add token to read more. The token is kept only for that browser tab.

To host your own copy on Cloudflare, change the address in `wrangler.jsonc`, `index.html` and `src/export/export.ts`, sign in with `wrangler`, and run `pnpm run deploy`.

## How it works

The scene is three.js with shaders written for it, and the sound is Web Audio with no audio files. [docs/how-it-works.md](docs/how-it-works.md) explains how commits become leaves, where the numbers come from, and what is only scenery.

## License

[MIT](LICENSE)
