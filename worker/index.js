/** Serves what is not a file: GitHub's calendar page, and a page with its own title for every name. */
const LOGIN = /^[a-z\d][a-z\d-]{0,38}$/i, REPO = /^[\w.-]{1,100}$/, YEAR = /^20\d\d$/;
const HOME = "2026";

/** Browsers may not read a GitHub profile page from another site, so it is passed on, as text and nothing else. */
async function calendar(login, url, ctx) {
  const year = (url.searchParams.get("from") ?? "").slice(0, 4);
  if (!LOGIN.test(login) || !YEAR.test(year)) return new Response("Not found", { status: 404 });
  const key = new Request(`${url.origin}/calendar/${login.toLowerCase()}/contributions?from=${year}`);
  const hit = await caches.default.match(key);
  if (hit) return hit;
  const res = await fetch(`https://github.com/users/${login}/contributions?from=${year}-01-01&to=${year}-12-31`, { headers: { "User-Agent": "Mozilla/5.0 (compatible; year-in-bloom)" } });
  if (!res.ok) return new Response("GitHub didn't answer", { status: res.status === 404 ? 404 : 502 });
  const out = new Response(res.body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=1800", "X-Content-Type-Options": "nosniff" } });
  ctx.waitUntil(caches.default.put(key, out.clone()));
  return out;
}

/** What a link is about: /name, /name/2025 or /owner/repo. */
function subject([a, b, ...more]) {
  if (!a || more.length || !LOGIN.test(a)) return null;
  if (!b || YEAR.test(b)) return { title: `${a} in ${b ?? HOME}`, text: `A year of ${a}'s work on GitHub, grown into a place of its own.` };
  return REPO.test(b) ? { title: `${a}/${b} in bloom`, text: `${a}/${b}, grown from its first commit.` } : null;
}

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const url = new URL(request.url), path = url.pathname.split("/").filter(Boolean);
    if (path[0] === "calendar" && path[2] === "contributions" && path.length === 3) return calendar(path[1], url, ctx);
    // A file that is not there, such as a script from before the last deploy, is not a repo called "assets/index.js".
    if (path[0] === "assets" || path[0] === "presets") return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
    const about = subject(path), page = await env.ASSETS.fetch(new URL("/", url));
    if (!about) return new Response(page.body, { status: 404, headers: page.headers });
    const set = (value) => ({ element: (e) => void e.setAttribute("content", value) });
    const drop = { element: (e) => void e.remove() };
    return new HTMLRewriter()
      .on("[data-home]", drop) // the front page, and what only it needs
      .on("title", { element: (e) => void e.setInnerContent(about.title) })
      .on('meta[property="og:title"]', set(about.title))
      .on('meta[property="og:url"]', set(url.origin + url.pathname))
      .on('meta[name="description"], meta[property="og:description"]', set(about.text))
      .transform(page);
  },
};
