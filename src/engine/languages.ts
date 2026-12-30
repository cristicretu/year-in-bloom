export interface Language {
  name: string;
  /** The colour of this language's leaves. */
  tint: string;
}

const L = (name: string, tint: string): Language => ({ name, tint });

const rust = L("Rust", "#e2603f");
const ts = L("TypeScript", "#7c97ea");
const js = L("JavaScript", "#efb93e");
const swift = L("Swift", "#f39343");
const python = L("Python", "#5fb0c4");
const go = L("Go", "#74bdb8");
const c = L("C", "#6b9bd1");
const cpp = L("C++", "#c28fa1");
const docs = L("Docs", "#8fc466");
const shell = L("Shell", "#c9bb55");
const build = L("Build", "#b89c8a");
const image = L("Images", "#eda6c4");
const data = L("Data", "#a3b6e3");
const css = L("CSS", "#e8789f");
const shader = L("Shaders", "#6fc09b");
const other = L("Other", "#a9b07c");

const byExt: Record<string, Language> = {
  rs: rust, ts, tsx: ts, mts: ts, cts: ts, js, jsx: js, mjs: js, cjs: js, swift,
  py: python, pyi: python, ipynb: python, go, c, h: c, cc: cpp, cpp, cxx: cpp, hpp: cpp, hh: cpp,
  m: L("Objective-C", "#90aed2"), mm: cpp,
  odin: L("Odin", "#84b2dd"),
  zig: L("Zig", "#e5ac5c"),
  svelte: L("Svelte", "#f0714c"),
  vue: L("Vue", "#82c29f"),
  astro: L("Astro", "#dd8f70"),
  rb: L("Ruby", "#d9737e"),
  java: L("Java", "#cd9067"),
  kt: L("Kotlin", "#bd92c8"),
  cs: L("C#", "#89ba93"),
  php: L("PHP", "#9aa5d4"),
  ex: L("Elixir", "#ad8bbb"), exs: L("Elixir", "#ad8bbb"),
  hs: L("Haskell", "#a599c6"),
  ml: L("OCaml", "#e2a067"), mli: L("OCaml", "#e2a067"),
  lua: L("Lua", "#87a5d8"),
  dart: L("Dart", "#74bccb"),
  scala: L("Scala", "#db7f88"),
  s: L("Assembly", "#aca281"), asm: L("Assembly", "#aca281"),
  css, scss: css, sass: css, less: css, pcss: css,
  metal: shader, glsl: shader, wgsl: shader, frag: shader, vert: shader, hlsl: shader, metallib: shader,
  html: L("HTML", "#dc946f"), htm: L("HTML", "#dc946f"),
  md: docs, mdx: docs, rst: docs, txt: docs, adoc: docs,
  sh: shell, bash: shell, zsh: shell, fish: shell, ps1: shell,
  nix: build, mk: build, cmake: build, gradle: build, bzl: build, bazel: build, kbuild: build,
  svg: image, png: image, jpg: image, jpeg: image, gif: image, webp: image, avif: image, ico: image, icns: image,
  json: data, jsonc: data, yml: data, yaml: data, toml: data, xml: data, plist: data, csv: data, lock: data, ini: data, conf: data,
};

export function languageOf(path: string): Language {
  const name = path.slice(path.lastIndexOf("/") + 1).toLowerCase();
  if (/^(makefile|gnumakefile|justfile|kbuild|kconfig|dockerfile)(\.|$)/.test(name) || name === "cmakelists.txt" || name === "build") return build;
  const dot = name.lastIndexOf(".");
  return (dot >= 0 && byExt[name.slice(dot + 1)]) || other;
}
