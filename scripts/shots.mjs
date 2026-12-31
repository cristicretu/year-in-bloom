#!/usr/bin/env node
// Visual QA against the production build. Usage: node scripts/shots.mjs [owner/repo to load live]
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";
import { preview } from "vite";

const live = process.argv[2] ?? "antirez/kilo";
const dir = "qa";
mkdirSync(dir, { recursive: true });
const server = await preview({ preview: { port: 5210 } });
const url = server.resolvedUrls.local[0];
const errors = [];
const watch = (page) => {
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  page.on("pageerror", (e) => errors.push(e.message));
};
// Each job gets its own browser: Chrome 162 closes its pages about 31 seconds after launch, even blank ones.
const open = async (size, query = "") => {
  const browser = await chromium.launch({ channel: process.env.CHANNEL ?? "chrome", args: ["--use-angle=metal", "--enable-gpu"] });
  const page = await browser.newPage({ viewport: size, deviceScaleFactor: 2 });
  watch(page);
  await page.goto(url + query);
  await page.waitForSelector('footer[data-ready="true"]', { state: "attached" });
  await page.evaluate(() => document.fonts.ready);
  return page;
};
// Moves to a share of the commit count, not of the running time.
const seek = async (page, share) => {
  if (share === 1) await page.keyboard.press("End");
  else {
    await page.evaluate((s) => {
      const el = document.querySelector('input[type="range"]');
      const total = Number(document.querySelector(".commit span").textContent.split("/")[1].replace(/\D/g, ""));
      const at = () => Number(document.querySelector(".commit span").textContent.split("/")[0].replace(/\D/g, ""));
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      const go = (v) => { set.call(el, v); el.dispatchEvent(new Event("input", { bubbles: true })); return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); };
      return (async () => {
        let lo = 0, hi = Number(el.max);
        for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; await go(mid); if (at() < s * total) lo = mid; else hi = mid; }
        await go(hi);
      })();
    }, share);
  }
  await page.evaluate(() => document.activeElement?.blur());
  await page.waitForTimeout(500);
  return page.textContent(".commit");
};
const desk = { width: 1440, height: 900 };

const diri = async (mode) => {
  const page = await open(desk, "?repo=cristicretu/diri");
  if (mode === "night") await page.getByRole("button", { name: "Night" }).click();
  for (const share of [0.25, 0.65, 1]) {
    const at = await seek(page, share);
    await page.screenshot({ path: `${dir}/diri-${mode}-${share * 100}.png` });
    console.log(`diri ${mode} ${share * 100}%: ${at}`);
  }
  await page.context().browser().close();
};
// The same repo in shuffled places, one for each season.
const places = async () => {
  for (const [name, place] of [["spring", 38], ["summer", 24], ["autumn", 31], ["winter", 74]]) {
    const page = await open(desk, `?repo=cristicretu/diri&place=${place}`);
    await seek(page, 1);
    await page.screenshot({ path: `${dir}/place-${name}.png` });
    await page.context().browser().close();
  }
};
const remote = async () => {
  const page = await open(desk);
  let calls = 0;
  page.on("request", (r) => r.url().startsWith("https://api.github.com") && calls++);
  await page.fill(".repo", `https://github.com/${live}`);
  const t = Date.now();
  await page.press(".repo", "Enter");
  await page.waitForFunction((r) => document.title.toLowerCase().startsWith(r.toLowerCase()) || document.querySelector(".status.error"), live, { timeout: 40000 });
  const fault = await page.locator(".status.error").textContent({ timeout: 200 }).catch(() => null);
  console.log(`live ${live}: ${fault ?? "loaded"} in ${Date.now() - t} ms, ${calls} API calls`);
  // A failed load leaves the previous tree up, which must not be saved under this repo's name.
  if (fault) {
    process.exitCode = 1;
    return page.context().browser().close();
  }
  const slug = live.replace("/", "-");
  for (const share of [0.4, 1]) {
    console.log(`  ${share * 100}%: ${await seek(page, share)}`);
    await page.screenshot({ path: `${dir}/live-${slug}-${share * 100}.png` });
  }
  await page.context().browser().close();
};
const phone = async () => {
  const page = await open({ width: 390, height: 844 }, "?repo=cristicretu/diri");
  await seek(page, 1);
  await page.screenshot({ path: `${dir}/diri-phone.png` });
  await page.context().browser().close();
};
// A person's year, at one moment of each season.
const year = async () => {
  const page = await open(desk, "?user=cristicretu&year=2026");
  for (const [name, share] of [["spring", 0.3], ["summer", 0.55], ["autumn", 0.8], ["winter", 1]]) {
    await page.evaluate((s) => {
      const el = document.querySelector('input[type="range"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, el.max * s);
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }, share);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${dir}/year-${name}.png` });
    console.log(`year ${name}: ${await page.textContent(".date")}, ${await page.textContent(".commit")}`);
  }
  await page.context().browser().close();
};
// Playback rate, measured alone so other pages do not compete for the GPU.
const rate = async (what) => {
  const page = await open(desk, `?${what}`);
  const r = await page.evaluate(() => new Promise((done) => {
    const gaps = [];
    const start = performance.now();
    let last = start;
    requestAnimationFrame(function step(now) {
      gaps.push(now - last);
      last = now;
      if (now - start < 6000) return requestAnimationFrame(step);
      gaps.shift();
      gaps.sort((a, b) => a - b);
      done({ fps: (1000 * gaps.length) / gaps.reduce((a, b) => a + b), p95: gaps[Math.floor(gaps.length * 0.95)], max: gaps.at(-1) });
    });
  }));
  console.log(`playback ${what}: ${r.fps.toFixed(1)} fps, p95 ${r.p95.toFixed(1)} ms, worst ${r.max.toFixed(1)} ms`);
  await page.context().browser().close();
};
await rate("user=cristicretu&year=2026");
await rate("repo=sveltejs/svelte");
await Promise.all([diri("day"), diri("night"), year()]);
await Promise.all([places(), remote(), phone()]);
await server.close();
console.log(errors.length ? `console errors:\n${errors.join("\n")}` : "console errors: 0");
