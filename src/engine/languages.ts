export type Form = "disc" | "ring" | "seed" | "star" | "dot";
export interface Language {
  name: string;
  /** Pigment on paper, then on obsidian. */
  light: string;
  dark: string;
  form: Form;
}

const L = (name: string, light: string, dark: string, form: Form): Language => ({ name, light, dark, form });

const rust = L("Rust", "#b23a1e", "#e0694a", "disc");
const ts = L("TypeScript", "#23479b", "#7f9fe6", "disc");
const js = L("JavaScript", "#b07a12", "#dcae52", "disc");
const swift = L("Swift", "#c4621a", "#ec9553", "disc");
const python = L("Python", "#2f6275", "#7fb3c6", "disc");
const go = L("Go", "#2b7a78", "#74bdb8", "disc");
const c = L("C", "#4a5560", "#a3b0bd", "disc");
const cpp = L("C++", "#6b3f4e", "#c28fa1", "disc");
const docs = L("Docs", "#62794f", "#a5bd8f", "seed");
const shell = L("Shell", "#7d6f2c", "#c2b26a", "disc");
const build = L("Build", "#6b5344", "#b89c8a", "dot");
const image = L("Images", "#8d6580", "#bf97b1", "ring");
const data = L("Data", "#6d7f8f", "#93a6b7", "dot");
const css = L("CSS", "#8f3a57", "#d5839e", "star");
const shader = L("Shaders", "#1f6b4c", "#6fc09b", "star");
const other = L("Other", "#57564f", "#a19f96", "dot");

const byExt: Record<string, Language> = {
  rs: rust, ts, tsx: ts, mts: ts, cts: ts, js, jsx: js, mjs: js, cjs: js, swift,
  py: python, pyi: python, ipynb: python, go, c, h: c, cc: cpp, cpp, cxx: cpp, hpp: cpp, hh: cpp,
  m: L("Objective-C", "#3f5f86", "#90aed2", "disc"), mm: cpp,
  odin: L("Odin", "#2d5f8f", "#84b2dd", "disc"),
  zig: L("Zig", "#b8741a", "#e5ac5c", "disc"),
  svelte: L("Svelte", "#c24a26", "#ec8160", "disc"),
  vue: L("Vue", "#3f7d5a", "#82c29f", "disc"),
  astro: L("Astro", "#a4502f", "#dd8f70", "disc"),
  rb: L("Ruby", "#8e2430", "#d9737e", "disc"),
  java: L("Java", "#8a4b22", "#cd9067", "disc"),
  kt: L("Kotlin", "#7a4a86", "#bd92c8", "disc"),
  cs: L("C#", "#3d6b46", "#89ba93", "disc"),
  php: L("PHP", "#4f5a88", "#9aa5d4", "disc"),
  ex: L("Elixir", "#5e3f6b", "#ad8bbb", "disc"), exs: L("Elixir", "#5e3f6b", "#ad8bbb", "disc"),
  hs: L("Haskell", "#5a4f78", "#a599c6", "disc"),
  ml: L("OCaml", "#b5651d", "#e2a067", "disc"), mli: L("OCaml", "#b5651d", "#e2a067", "disc"),
  lua: L("Lua", "#2c4a7c", "#87a5d8", "disc"),
  dart: L("Dart", "#25707f", "#74bccb", "disc"),
  scala: L("Scala", "#96303a", "#db7f88", "disc"),
  s: L("Assembly", "#5b5236", "#aca281", "disc"), asm: L("Assembly", "#5b5236", "#aca281", "disc"),
  css, scss: css, sass: css, less: css, pcss: css,
  metal: shader, glsl: shader, wgsl: shader, frag: shader, vert: shader, hlsl: shader, metallib: shader,
  html: L("HTML", "#a3542f", "#dc946f", "ring"), htm: L("HTML", "#a3542f", "#dc946f", "ring"),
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
