import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { load, people, plant, YEAR, type Loaded } from "../data/load";
import { LoadError } from "../data/github";
import { gardenSeed, UNNAMED, unitOf, type Garden, type Lot } from "../engine/garden";
import { placeOf, yearPlaceOf, type Place } from "../engine/place";
import { dateAt, touchesAt, upto, type Leaf, type Organism, type Story } from "../engine/organism";
import { Sound } from "../engine/sound";
import { themes, type Mode } from "../engine/theme";
import { formatCount, formatDate, plural, topShares, type Share } from "../engine/summary";
import { posterBlob, recordVideo, save, videoFormat } from "../export/export";
import { airOf, heatOf, notesOf, popsOf } from "../engine/voice";
import { pathTo, readLink } from "./link";
import { Player, type Hover } from "./player";
import { CopyLink, ShareVideo, type Tape } from "./Share";

const TOKEN_KEY = "github-token";
const QUIET_KEY = "quiet";
const SPEEDS = [0.5, 1, 2];
const EXAMPLES = ["BurntSushi", "sveltejs/svelte", "cristicretu/diri"];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<Player | null>(null);
  const range = useRef<HTMLInputElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const date = useRef<HTMLSpanElement>(null);
  const fileCount = useRef<HTMLSpanElement>(null);
  const lately = useRef<HTMLParagraphElement>(null);
  const frameRef = useRef(-1);
  const gardenRef = useRef<Garden | null>(null);
  const loaded = useRef<Loaded | null>(null);
  const place = useRef<Place>(placeOf(1));

  const [garden, setGarden] = useState<Garden | null>(null);
  const story = garden?.story ?? null;
  const year = garden?.year ?? null;
  // What was typed before the code arrived is kept.
  const [text, setText] = useState(() => document.querySelector<HTMLInputElement>(".home .repo")?.value ?? "");
  /** The front page: someone's year grows behind the question. */
  const [home, setHome] = useState(() => !readLink(location));
  const homeRef = useRef(home);
  /** Whether this visitor has asked for something, or only followed a link. */
  const [asked, setAsked] = useState(false);
  const [tape, setTape] = useState<Tape | null>(null);
  const [blank, setBlank] = useState(false);
  const [mode, setMode] = useState<Mode>("light");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [away, setAway] = useState(false);
  const [hover, setHover] = useState<Hover | null>(null);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? "");
  const [tokenOpen, setTokenOpen] = useState(false);
  const [subject, setSubject] = useState({ key: -1, text: "" });
  const [shares, setShares] = useState<Share[]>([]);
  const [recording, setRecording] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const loading = useRef<AbortController | null>(null);
  const taping = useRef<AbortController | null>(null);

  // Browsers only allow sound after a click or key, so it begins with the first one.
  const [loud, setLoud] = useState(() => localStorage.getItem(QUIET_KEY) !== "1");
  const [heard, setHeard] = useState(false);
  const sound = useRef<Sound | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const hush = recording !== null || tape !== null;
  useEffect(() => {
    if (!loud || heard) return;
    const begin = () => setHeard(true);
    addEventListener("pointerup", begin);
    addEventListener("keydown", begin);
    return () => { removeEventListener("pointerup", begin); removeEventListener("keydown", begin); };
  }, [loud, heard]);
  useEffect(() => {
    if (!heard || !loud || hush) return;
    const s = (sound.current ??= new Sound());
    s.setMode(modeRef.current);
    s.setSong(place.current.seed);
    void s.start();
    const hide = () => (document.hidden ? s.stop() : void s.start());
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); s.stop(); };
  }, [heard, loud, hush]);
  useEffect(() => { if (!playing) sound.current?.rest(); }, [playing]);
  // Neighbours are neighbouring notes, so a sweep over a crown plays a run.
  const met = useRef<object | null>(null);
  const under = hover?.target.leaf ?? hover?.target.limb ?? hover?.target.lot;
  useEffect(() => {
    if (!hover || !under || !loud || !heard) return;
    const { leaf, limb, lot, of: o } = hover.target, voice = garden?.year && o ? garden.trees.indexOf(o) : -1, pan = (hover.x / innerWidth) * 2 - 1;
    // Moving onto a repo says whose it is. After that its leaves are notes.
    if (met.current !== (o ?? null)) { met.current = o ?? null; if (voice >= 0) return sound.current?.greet(voice, pan); }
    sound.current?.hover((lot ? garden!.town.indexOf(lot) : leaf ? leaf.file : limb!.id) % 10, !leaf ? "tock" : o === garden?.bed ? "bud" : "tink", pan);
  }, [under]);
  useEffect(() => { if (!hover) met.current = null; }, [hover]);
  const toggleSound = () => {
    const on = !(loud && heard);
    setLoud(on);
    setHeard(on || heard);
    localStorage.setItem(QUIET_KEY, on ? "0" : "1");
  };
  const playingRef = useRef(playing);
  playingRef.current = playing;

  // --- clock to HUD. Numbers change every frame, so they bypass React.
  const lastSubject = useRef({ at: 0, frame: -1 });
  const lastShares = useRef(0);
  const tick = useCallback((time: number, frame: number) => {
    const g = gardenRef.current;
    if (!g) return;
    const o = g.story, unit = unitOf(g), about = o.data.startsLate || (g.year && g.year.commits.length < g.year.total);
    const f = o.data.frames[frame];
    if (range.current) {
      range.current.value = String(time);
      range.current.style.setProperty("--at", `${(time / o.duration) * 100}%`);
    }
    const day = formatDate(dateAt(o, time));
    if (date.current!.textContent !== day) date.current!.textContent = day;
    if (frame !== frameRef.current) {
      sound.current?.setAir(airOf(g, place.current, frame));
      if (playingRef.current && sound.current) sound.current.play(notesOf(g, frame, player.current!.panOf), popsOf(g, frameRef.current, frame, player.current!.panOf), time / o.duration, heatOf(g, frame), g.pace.wind[frame]);
      frameRef.current = frame;
      const total = (about && !g.year ? "~" : "") + formatCount(o.data.commits);
      counter.current!.textContent = `${f.gap || about ? "~" : ""}${(o.data.commits < 1000 ? String(f.n).padStart(String(o.data.commits).length, "0") : formatCount(f.n))} / ${total}${unit === "commit" ? "" : " contributions"}`;
      fileCount.current!.textContent = !f.k ? "" : g.year && about ? `${f.k}+ repos` : plural(f.k, g.year ? "repo" : "file");
      lately.current!.textContent = g.pace.month[frame] ? `${about && !g.year ? "~" : ""}${formatCount(g.pace.month[frame])} in the last 30 days` : "";
      range.current?.setAttribute("aria-valuetext", `${unit === "commit" ? "Commit" : "Contribution"} ${f.n} of ${o.data.commits}, ${formatDate(f.t)}`);
    }
    const now = performance.now();
    const rush = playingRef.current;
    // Subjects stay long enough to read while playing, and are exact when paused.
    if (frame !== lastSubject.current.frame && (!rush || now - lastSubject.current.at > 1100)) {
      lastSubject.current = { at: now, frame };
      setSubject({ key: frame, text: f.s });
    }
    if (!rush || now - lastShares.current > 250) {
      lastShares.current = now;
      setShares(g.count(frame));
    }
  }, []);

  useEffect(() => {
    let p: Player;
    try {
      p = new Player(canvas.current!, { tick, playing: setPlaying, hover: setHover, moved: setAway });
    } catch (e) {
      console.error(e);
      return setBlank(true);
    }
    player.current = p;
    return () => p.destroy();
  }, [tick]);

  useEffect(() => {
    player.current?.setMode(mode);
    sound.current?.setMode(mode);
    document.documentElement.dataset.mode = mode;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", themes[mode].paper);
  }, [mode]);
  useEffect(() => { if (player.current) player.current.speed = speed; }, [speed]);
  const [typing] = useState(() => !!document.activeElement?.matches(".home .repo"));
  useEffect(() => { if (typing) document.querySelector<HTMLInputElement>(".home .repo")?.focus(); }, [typing]);
  // A still page reports its position only once, which can come before the slider knows its new length.
  useEffect(() => { player.current?.refresh(); }, [garden]);

  const open = useCallback(async (input: string, when: number, key: string, how: "home" | "link" | "ask" = "ask") => {
    if (!player.current) return;
    loading.current?.abort();
    const control = new AbortController();
    loading.current = control;
    setError("");
    setStep(how === "home" ? "" : "Opening");
    if (how === "ask") setAsked(true);
    try {
      const got = await load(input, when, key, (s) => !control.signal.aborted && how !== "home" && setStep(s), control.signal, how === "home");
      if (control.signal.aborted) return;
      loaded.current = got;
      const name = got.year ? got.year.login : got.repo;
      const path = pathTo(name, got.year?.year), here = readLink(location);
      // Every garden has a place of its own. A shuffled one stays in the link.
      const same = here?.what.toLowerCase() === name.toLowerCase() && (!got.year || here.year === got.year.year);
      const chosen = same ? new URLSearchParams(location.search).get("place") : null;
      const seed = chosen ? Number(chosen) >>> 0 : gardenSeed(got.year ? { year: got.year, story: null as never } : got.garden);
      const g = plant(got, seed);
      gardenRef.current = g;
      frameRef.current = -1;
      lastSubject.current = { at: 0, frame: -1 };
      lastShares.current = 0;
      setGarden(g);
      if (how !== "home") setText(name);
      setHome((homeRef.current = how === "home"));
      setHover(null);
      place.current = (got.year ? yearPlaceOf : placeOf)(seed);
      sound.current?.setSong(seed);
      player.current!.show(g, place.current, !still());
      if (how === "home") { document.title = `See your ${YEAR} grow`; return; }
      history[how === "ask" && !same ? "pushState" : "replaceState"](null, "", path + (chosen ? `?place=${seed}` : ""));
      document.title = got.year ? `${name} in ${got.year.year}` : `${name} in bloom`;
    } catch (e) {
      if (control.signal.aborted) return;
      setText(input);
      setError(e instanceof LoadError ? e.message : "This couldn't be drawn. Try another name.");
      if (!(e instanceof LoadError)) console.error(e);
    } finally {
      if (loading.current === control) setStep("");
    }
  }, []);

  useEffect(() => {
    const follow = () => {
      const to = readLink(location);
      if (!to) { if (!homeRef.current) setText(""); setHome((homeRef.current = true)); }
      void open(to?.what ?? people[0], to?.year ?? YEAR, sessionStorage.getItem(TOKEN_KEY) ?? "", to ? "link" : "home");
    };
    follow();
    addEventListener("popstate", follow);
    return () => removeEventListener("popstate", follow);
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = el instanceof HTMLInputElement && el.type !== "range";
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      const p = player.current!;
      if (e.key === " " && !(el instanceof HTMLButtonElement)) p.setPlaying(!p.playing);
      else if (e.key === "ArrowRight") p.step(1);
      else if (e.key === "ArrowLeft") p.step(-1);
      else if (e.key === "Home") { p.setPlaying(false); p.seek(0); }
      else if (e.key === "End") { p.setPlaying(false); p.seek(Infinity); }
      else return;
      e.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    (document.activeElement as HTMLElement | null)?.blur();
    void open(text, home ? YEAR : year?.year ?? YEAR, token);
  };
  const goHome = () => {
    history.pushState(null, "", "/");
    dispatchEvent(new PopStateEvent("popstate"));
  };
  const changeToken = (value: string) => {
    const v = value.trim();
    setToken(v);
    if (v) sessionStorage.setItem(TOKEN_KEY, v);
    else sessionStorage.removeItem(TOKEN_KEY);
  };

  const fileName = (ext: string) => `${year ? `${year.login}-${year.year}` : `${story!.data.repo.replace("/", "-")}-bloom`}.${ext}`;
  const shuffle = () => {
    const seed = Math.floor(Math.random() * 1e6) + 1;
    const g = plant(loaded.current!, seed);
    place.current = (g.year ? yearPlaceOf : placeOf)(seed);
    sound.current?.setSong(seed);
    gardenRef.current = g;
    lastShares.current = 0;
    setGarden(g);
    player.current!.replant(g, place.current);
    history.replaceState(null, "", `${location.pathname}?place=${seed}`);
  };
  const poster = async () => {
    setSaving(true);
    setError("");
    try {
      save(await posterBlob(garden!, place.current, mode, player.current!.view), fileName("png"));
    } catch {
      setError("The poster couldn't be saved. Try again.");
    } finally {
      setSaving(false);
    }
  };
  const video = async () => {
    const control = new AbortController();
    taping.current = control;
    player.current!.setPlaying(false);
    setError("");
    setRecording(0);
    player.current!.resting = true;
    try {
      const { blob, ext } = await recordVideo(garden!, place.current, mode, player.current!.view, loud, setRecording, control.signal);
      setTape({ blob, name: fileName(ext), title: year ? `${year.login}'s ${year.year} on GitHub` : `${story!.data.repo}, from its first commit` });
    } catch {
      if (!control.signal.aborted) setError("The video couldn't be recorded. Try again, or save the poster.");
    } finally {
      if (player.current) player.current.resting = false;
      setRecording(null);
    }
  };

  const { top, rest } = topShares(shares, 5);
  const behind = (story?.data.stale || year?.stale) && formatDate(story!.data.frames[story!.data.frames.length - 1].t) !== formatDate(Date.now() / 1000);
  const estimated = story && Object.keys(story.data.windows ?? {}).length > 0;
  const [tree] = garden?.trees ?? [], drawn = tree && !year && tree.sampledFrom > tree.leaves.length;
  const shown = year ? [...garden!.trees, ...(garden!.bed ? [garden!.bed] : [])].reduce((n, o) => n + o.leaves.length, 0) : 0;
  const sampled = year && year.commits.length < year.total, everything = story?.data.commits ?? 0, unit = garden && unitOf(garden);

  return (<>
    <i className="edge" /><i className="edge foot" />
    <main data-away={(away && !home) || undefined} data-home={home || undefined}>
      <canvas ref={canvas} className="stage" role="img" data-ready={!!story}
        aria-label={year ? `${year.login}'s ${year.year}, something growing for each repo` : story ? `${story.data.repo} grown as a tree on a hill` : "Loading"} />

      {home && (
        <section className="home">
          <h1>See your {YEAR} grow</h1>
          <p>Every GitHub repo you worked on this year becomes a tree, an animal or a balloon.</p>
          <form onSubmit={submit}>
            <input className="repo" value={text} onChange={(e) => setText(e.target.value)} aria-label="GitHub username" placeholder="GitHub username"
              name="user" autoFocus={matchMedia("(hover: hover)").matches} spellCheck={false} autoCapitalize="off" autoCorrect="off" autoComplete="off" enterKeyHint="go" />
            <button className="solid" type="submit" disabled={!!step}>Grow</button>
          </form>
          <p className={error ? "status error" : "status"} role="status">{error || step}</p>
          <nav aria-label="Examples">
            <span>Or see</span>
            {EXAMPLES.map((e) => <button key={e} disabled={!!step} onClick={() => void open(e, YEAR, token)}>{e}</button>)}
          </nav>
        </section>
      )}
      {home && (
        <p className="credit">
          {garden && <a href={pathTo(people[0])}>{people[0]}'s {YEAR}</a>}
          <a href="https://cretu.dev">Made by Cristian Cretu</a>
        </p>
      )}
      {blank && <p className="blank">This browser can't draw the scene, because it has no WebGL. Try another browser, or turn on hardware acceleration.</p>}
      <header>
        {!home && <div className="source">
          <form onSubmit={submit}>
            <input className="repo" value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()}
              aria-label="GitHub user or repo" placeholder="GitHub username or owner/repo" spellCheck={false} autoCapitalize="off"
              autoCorrect="off" autoComplete="off" enterKeyHint="go" />
            {year && (
              <span className="year">
                <select value={year.year} disabled={!!step} aria-label="Year" onChange={(e) => void open(year.login, Number(e.target.value), token)}>
                  {Array.from({ length: 10 }, (_, i) => YEAR - i).map((y) => <option key={y}>{y}</option>)}
                </select>
                <svg viewBox="0 0 10 6" width="10" height="6" aria-hidden="true"><path d="m1 1 4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
            )}
            <button type="submit" disabled={!!step}>Grow</button>
          </form>
          <nav>
            <a href="/" onClick={(e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); goHome(); } }}>{asked ? "Grow another" : "Grow yours"}</a>
            <button className="token-toggle" aria-expanded={tokenOpen} onClick={() => setTokenOpen(!tokenOpen)}>
              {token ? "Token added" : "Add token"}
            </button>
          </nav>
          {tokenOpen && (
            <label className="token">
              <input type="password" value={token} onChange={(e) => changeToken(e.target.value)} placeholder="GitHub token"
                aria-label="GitHub token" autoComplete="off" />
              <span>Raises GitHub's limits, so more commits can be read. Only public ones are shown. Forgotten when you close this tab.</span>
            </label>
          )}
          <p className={error ? "status error" : "status"} role="status">{error || step}</p>
        </div>}
        <div className="actions">
          {recording === null ? (
            <>
              {!home && <>
                {videoFormat() && <button className="solid" onClick={() => void video()} disabled={!story || !!step}>Make a video</button>}
                <CopyLink disabled={!story || !!step} />
                <button onClick={() => void poster()} disabled={!story || saving || !!step}>Save poster</button>
                <button onClick={shuffle} disabled={!story || !!step}>Shuffle</button>
              </>}
              <button onClick={toggleSound} aria-pressed={loud && heard}>{loud && heard ? "Sound off" : "Sound on"}</button>
              <button onClick={() => setMode(mode === "light" ? "dark" : "light")}>{mode === "light" ? "Night" : "Day"}</button>
            </>
          ) : (
            <>
              <span className="progress">Recording {Math.round(recording * 100)}%. Keep this tab open.</span>
              <button onClick={() => taping.current?.abort()}>Cancel</button>
            </>
          )}
        </div>
      </header>

      <footer data-ready={!!story} inert={home}>
        <div className="caption">
          <div className="now">
            <p className="date"><span ref={date} /></p>
            <p className="commit">{garden && unitOf(garden) === "commit" && "Commit "}<span ref={counter} /></p>
            <p ref={lately} />
            <p className="subject" key={subject.key}>{subject.text}</p>
          </div>
          <div className="legend">
            <p><span ref={fileCount} /></p>
            <ul>
              {top.map((s) => (
                <li key={s.lang.name}>
                  <i style={{ background: s.lang.tint }} /><span>{s.lang.name}</span><b>{formatCount(s.count)}</b>
                </li>
              ))}
              {rest > 0 && <li><i style={{ background: themes[mode].soft }} />Other<b>{formatCount(rest)}</b></li>}
            </ul>
          </div>
        </div>
        <div className="transport">
          <button className="play" aria-label={playing ? "Pause" : "Play"} onClick={() => player.current!.setPlaying(!playing)}>
            <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
              {playing ? <path d="M4.5 3h2.4v10H4.5zM9.1 3h2.4v10H9.1z" /> : <path d="M4.5 2.6v10.8L13 8z" />}
            </svg>
          </button>
          <div className="scrub">
            {story && <Churn story={story} mode={mode} />}
            <input ref={range} type="range" min={0} max={story?.duration ?? 1} step="any" defaultValue={0} aria-label="Timeline"
              onInput={(e) => { player.current!.setPlaying(false); player.current!.seek(Number(e.currentTarget.value)); }} />
          </div>
          <div className="speeds" role="group" aria-label="Speed">
            {SPEEDS.map((s) => <button key={s} aria-pressed={s === speed} onClick={() => setSpeed(s)}>{s}×</button>)}
          </div>
          <button className="reset" disabled={!away} onClick={() => player.current!.home()}>Reset view</button>
        </div>
        {(estimated || drawn || sampled || year?.close || (year && shown < everything) || !!garden?.town.length || story?.data.cutAt || story?.data.startsLate || behind) && (
          <p className="note">
            {[
              estimated && `File dates are estimated from snapshots of the file tree.${token ? "" : " Add a token to read real diffs."}`,
              garden?.town.length && `The town is work GitHub counts but doesn't name, ${formatCount(garden.lot)} contributions to a house.`,
              year && !sampled && shown < everything && `Drawing ${formatCount(shown)} of ${plural(everything, unit!)}.`,
              sampled && `Drawing ${formatCount(shown)} of ${plural(everything, unit!)}, so counts per repo are estimates.${token ? "" : " Add a token to read more."}`,
              year?.close && `By name, only repos owned by ${year.login} or their public organisations are counted.`,
              behind && `Newer commits couldn't be read from GitHub, so this ends on ${formatDate(story!.data.frames[story!.data.frames.length - 1].t)}.`,
              story?.data.startsLate && `GitHub couldn't return the oldest commits, so this starts on ${formatDate(story!.data.frames[0].t)}.`,
              story?.data.cutAt && `GitHub cuts very large file trees short: this one ends at ${story!.data.cutAt.split("/").slice(0, 2).join("/")}.`,
              drawn && `Drawing ${formatCount(tree.leaves.length)} of ${formatCount(tree.sampledFrom)} files, counting deleted ones.`,
            ].filter(Boolean).join(" ")}
          </p>
        )}
      </footer>

      {tape && <ShareVideo tape={tape} close={() => setTape(null)} />}
      {hover && story && !home && <Details hover={hover} user={year?.login} frame={Math.max(0, frameRef.current)} />}
    </main>
  </>);
}

/** Lines changed, or commits made, per step, under the scrubber. */
function Churn({ story, mode }: { story: Story; mode: Mode }) {
  const d = useMemo(() => {
    const bins = new Float32Array(300);
    story.data.frames.forEach((f, i) => {
      const at = Math.min(299, Math.floor((story.frameTime[i] / story.duration) * 300));
      for (const [, , add, del] of f.c) bins[at] += add + del;
    });
    const most = Math.log1p(Math.max(...bins)) || 1;
    return [...bins].map((v, i) => (v ? `M${i + 0.5} 20V${(20 - (Math.log1p(v) / most) * 17).toFixed(1)}` : "")).join("");
  }, [story]);
  return (
    <svg className="churn" viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} stroke={themes[mode].ink} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Details({ hover, user, frame }: { hover: Hover; user?: string; frame: number }) {
  const { target } = hover;
  const right = hover.x > innerWidth - 360;
  const low = hover.y > innerHeight - 200;
  const style = {
    left: right ? undefined : hover.x + 18, right: right ? innerWidth - hover.x + 18 : undefined,
    top: low ? undefined : hover.y + 16, bottom: low ? innerHeight - hover.y + 16 : undefined,
  };
  if (target.lot) {
    const { from, to, n }: Lot = target.lot, a = formatDate(from), b = formatDate(to);
    return (
      <aside style={style}>
        <p className="path">{UNNAMED.name}</p>
        <p>{plural(n, "contribution")}, {a === b ? a : `${a} to ${b}`}</p>
      </aside>
    );
  }
  const { limb, of: { data } } = target as { limb?: typeof target.limb; of: Organism }, leaf = target.leaf as Leaf;
  if (user && limb) {
    return (
      <aside style={style}>
        <p className="path">{data.repo}</p>
        <p>{limb.path ? `${limb.path}, ` : ""}{plural(limb.leafCount, data.entries![0][0] < 0 ? "contribution" : "commit")}</p>
      </aside>
    );
  }
  if (user) {
    const [, t, sha, subject] = data.entries![leaf!.file];
    return (
      <aside style={style}>
        <p className="path">{leaf!.lang.name}</p>
        <p>{formatDate(t)}</p>
        {sha && <p className="last">{subject} <span>{sha}</span></p>}
      </aside>
    );
  }
  if (limb) {
    return (
      <aside style={style}>
        <p className="path">{limb.path || data.repo}/</p>
        <p>{plural(limb.leafCount, "file")} over its life</p>
      </aside>
    );
  }
  const i = upto(leaf.touchFrames, frame);
  const last = data.frames[leaf.touchFrames[Math.max(0, i)]];
  const window = data.windows?.[leaf.file];
  const at = leaf.touchFrames[Math.max(0, i)];
  const alone = last.n - (data.frames[at - 1]?.n ?? 0) === 1;
  const gone = leaf.died >= 0 && leaf.died <= frame;
  const touches = touchesAt(leaf, frame);
  const from = data.moved[leaf.file];
  return (
    <aside style={style}>
      <p className="path">{leaf.path}</p>
      <p>
        {leaf.lang.name}
        {window
          ? `, appeared between ${formatDate(window[0])} and ${formatDate(window[1])}`
          : `, added ${formatDate(data.frames[leaf.born].t)}, changed in ${plural(touches, "commit")}`}
      </p>
      {from && <p>Moved from {from}</p>}
      {/* A step can hold many commits; name one only when it is certainly the one. */}
      {!window && !alone && touches > 1 && <p>{gone ? "Deleted" : "Last changed"} {formatDate(last.t)}</p>}
      {!window && alone && last.s && <p className="last">{gone ? "Deleted: " : ""}{last.s} <span>{last.sha.slice(0, 7)}</span></p>}
    </aside>
  );
}
