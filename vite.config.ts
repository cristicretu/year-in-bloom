import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

// Browsers may not read a GitHub profile page from another site, so it is passed on. worker/index.js does the same once deployed.
const proxy = { "/calendar": { target: "https://github.com", changeOrigin: true, rewrite: (p: string) => p.replace(/^\/calendar/, "/users") } };

/** three.js carries the shaders of all its own materials. Every material here brings its own, so theirs are left out. */
const lean: Plugin = {
  name: "lean-three", apply: "build", enforce: "pre",
  transform: (code, id) => (id.includes("three.module") ? { code: code.replace(/^((?:var|const) [\w$]+) = "(?:[^"\\]|\\.)*\\n(?:[^"\\]|\\.)*";$/gm, '$1 = "";'), map: null } : null),
};
/** The one font file every page needs is asked for at once, not when the styles are read. */
const font: Plugin = {
  name: "early-font", apply: "build",
  transformIndexHtml: { order: "post", handler: (_, { bundle }) => Object.keys(bundle ?? {}).filter((f) => /-latin-wght-normal.*woff2$/.test(f)).map((f) => ({ tag: "link", attrs: { rel: "preload", href: `/${f}`, as: "font", type: "font/woff2", crossorigin: true }, injectTo: "head" as const })) },
};
/**
 * Safari holds back a page with little text while a script is on its way, so the front page would stay empty until the
 * code had arrived. The code is fetched at once but asked to run after the first frame, or by the clock in a tab nobody sees.
 */
const after: Plugin = {
  name: "draw-first", apply: "build",
  transformIndexHtml: { order: "post", handler: (html) => html.replace(/<script type="module" crossorigin src="(.*?)"><\/script>/, (_, src) =>
    `<link rel="modulepreload" crossorigin href="${src}">\n    <script>{ let asked; const run = () => { if (!asked) document.head.append(asked = Object.assign(document.createElement("script"), { type: "module", src: "${src}" })); }; requestAnimationFrame(() => setTimeout(run)); setTimeout(run, 300); }</script>`) },
};

export default defineConfig({ plugins: [lean, font, after, react()], server: { proxy }, preview: { proxy } });
