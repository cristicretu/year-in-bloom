import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { load, presets } from "../data/load";
import { LoadError } from "../data/github";
import { placeOf, seedOf, type Place } from "../engine/place";
import { dateAt, grow, touchesAt, upto, type Organism } from "../engine/organism";
import { Sound } from "../engine/sound";
import { themes, type Mode } from "../engine/theme";
import { formatCount, formatDate, languageCounter, plural, topShares, type Share } from "../engine/summary";
import { posterBlob, recordVideo, save, videoFormat } from "../export/export";
import { voicesOf } from "../engine/voice";
import { Player, type Hover } from "./player";

const TOKEN_KEY = "github-token";
const QUIET_KEY = "quiet";
const SPEEDS = [0.5, 1, 2];
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<Player | null>(null);
  const range = useRef<HTMLInputElement>(null);
  const counter = useRef<HTMLSpanElement>(null);
  const date = useRef<HTMLSpanElement>(null);
  const fileCount = useRef<HTMLSpanElement>(null);
  const frameRef = useRef(-1);
  const organismRef = useRef<Organism | null>(null);
  const place = useRef<Place>(placeOf(1));

  const [organism, setOrganism] = useState<Organism | null>(null);
  const [text, setText] = useState("");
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

  const count = useMemo(() => organism && languageCounter(organism.data), [organism]);
  const countRef = useRef(count);
  countRef.current = count;
  // Browsers only allow sound after a click or key, so it begins with the first one.
  const [loud, setLoud] = useState(() => localStorage.getItem(QUIET_KEY) !== "1");
  const [heard, setHeard] = useState(false);
  const sound = useRef<Sound | null>(null);
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const hush = recording !== null;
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
    void s.start();
    const hide = () => (document.hidden ? s.stop() : void s.start());
    document.addEventListener("visibilitychange", hide);
    return () => { document.removeEventListener("visibilitychange", hide); s.stop(); };
  }, [heard, loud, hush]);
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
    const o = organismRef.current;
    if (!o) return;
    const f = o.data.frames[frame];
    if (range.current) {
      range.current.value = String(time);
      range.current.style.setProperty("--at", `${(time / o.duration) * 100}%`);
    }
    const day = formatDate(dateAt(o, time));
    if (date.current!.textContent !== day) date.current!.textContent = day;
    if (frame !== frameRef.current) {
      if (playingRef.current) for (const v of voicesOf(o, frame)) sound.current?.commit(...v);
      frameRef.current = frame;
      const total = (o.data.startsLate ? "~" : "") + formatCount(o.data.commits);
      counter.current!.textContent = `${f.gap || o.data.startsLate ? "~" : ""}${(o.data.commits < 1000 ? String(f.n).padStart(String(o.data.commits).length, "0") : formatCount(f.n))} / ${total}`;
      fileCount.current!.textContent = plural(f.k, "file");
      range.current?.setAttribute("aria-valuetext", `Commit ${f.n} of ${o.data.commits}, ${formatDate(f.t)}`);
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
      if (countRef.current) setShares(countRef.current(frame));
    }
  }, []);

  useEffect(() => {
    const p = new Player(canvas.current!, { tick, playing: setPlaying, hover: setHover, moved: setAway });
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
  // A still page reports its position only once, which can come before the slider knows its new length.
  useEffect(() => { player.current?.refresh(); }, [organism]);

  const open = useCallback(async (input: string, key: string) => {
    loading.current?.abort();
    const control = new AbortController();
    loading.current = control;
    setError("");
    setStep("Opening");
    try {
      const data = await load(input, key, (s) => !control.signal.aborted && setStep(s), control.signal);
      if (control.signal.aborted) return;
      const o = grow(data);
      organismRef.current = o;
      frameRef.current = -1;
      lastSubject.current = { at: 0, frame: -1 };
      lastShares.current = 0;
      setOrganism(o);
      setText(data.repo);
      setHover(null);
      const url = new URL(location.href);
      // Every repo has a place of its own. A shuffled one stays in the link.
      const same = url.searchParams.get("repo")?.toLowerCase() === data.repo.toLowerCase();
      const seed = same ? url.searchParams.get("place") : null;
      if (!seed) url.searchParams.delete("place");
      place.current = placeOf(seed ? Number(seed) >>> 0 : seedOf(data.repo));
      player.current!.show(o, place.current, !still());
      url.searchParams.set("repo", data.repo);
      history.replaceState(null, "", url.toString().replace("%2F", "/"));
      document.title = `${data.repo} in bloom`;
    } catch (e) {
      if (control.signal.aborted) return;
      setText(input);
      setError(e instanceof LoadError ? e.message : "This repo couldn't be drawn. Try another one.");
      if (!(e instanceof LoadError)) console.error(e);
    } finally {
      if (loading.current === control) setStep("");
    }
  }, []);

  useEffect(() => {
    void open(new URLSearchParams(location.search).get("repo") || presets[0].repo, sessionStorage.getItem(TOKEN_KEY) ?? "");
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
    void open(text, token);
  };
  const changeToken = (value: string) => {
    const v = value.trim();
    setToken(v);
    if (v) sessionStorage.setItem(TOKEN_KEY, v);
    else sessionStorage.removeItem(TOKEN_KEY);
  };

  const fileName = (ext: string) => `${organism!.data.repo.replace("/", "-")}-bloom.${ext}`;
  const shuffle = () => {
    const seed = Math.floor(Math.random() * 1e6) + 1;
    place.current = placeOf(seed);
    player.current!.replant(place.current);
    const url = new URL(location.href);
    url.searchParams.set("place", String(seed));
    history.replaceState(null, "", url.toString().replace("%2F", "/"));
  };
  const poster = async () => {
    setSaving(true);
    setError("");
    try {
      save(await posterBlob(organism!, place.current, mode, player.current!.view), fileName("png"));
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
      const { blob, ext } = await recordVideo(organism!, place.current, mode, player.current!.view, loud, setRecording, control.signal);
      save(blob, fileName(ext));
    } catch {
      if (!control.signal.aborted) setError("The video couldn't be recorded. Try again, or save the poster.");
    } finally {
      if (player.current) player.current.resting = false;
      setRecording(null);
    }
  };

  const { top, rest } = topShares(shares, 5);
  const behind = organism?.data.stale && formatDate(organism.data.frames[organism.data.frames.length - 1].t) !== formatDate(Date.now() / 1000);
  const estimated = organism && Object.keys(organism.data.windows ?? {}).length > 0;
  const drawn = organism && organism.sampledFrom > organism.leaves.length;

  return (
    <main data-away={away || undefined}>
      <canvas ref={canvas} className="stage" role="img"
        aria-label={organism ? `${organism.data.repo} grown as a tree on a hill` : "Loading"} />

      <header>
        <div className="source">
          <form onSubmit={submit}>
            <input className="repo" value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => e.target.select()}
              aria-label="GitHub repo" placeholder="owner/repo or GitHub link" spellCheck={false} autoCapitalize="off"
              autoCorrect="off" autoComplete="off" enterKeyHint="go" />
            <button type="submit" disabled={!!step}>Grow</button>
          </form>
          <nav aria-label="Examples">
            {presets.map((p) => (
              <button key={p.repo} aria-current={organism?.data.repo === p.repo || undefined} onClick={() => void open(p.repo, token)}>
                {p.label}
              </button>
            ))}
            <button className="token-toggle" aria-expanded={tokenOpen} onClick={() => setTokenOpen(!tokenOpen)}>
              {token ? "Token added" : "Add token"}
            </button>
          </nav>
          {tokenOpen && (
            <label className="token">
              <input type="password" value={token} onChange={(e) => changeToken(e.target.value)} placeholder="GitHub token"
                aria-label="GitHub token" autoComplete="off" />
              <span>Reads up to 400 commit diffs and raises GitHub's hourly limit. Forgotten when you close this tab.</span>
            </label>
          )}
          <p className={error ? "status error" : "status"} role="status">{error || step}</p>
        </div>
        <div className="actions">
          {recording === null ? (
            <>
              <button onClick={() => void poster()} disabled={!organism || saving}>Save poster</button>
              {videoFormat() && <button onClick={() => void video()} disabled={!organism}>Record video</button>}
              <button onClick={shuffle} disabled={!organism}>Shuffle</button>
              <button onClick={toggleSound} aria-pressed={loud && heard}>{loud && heard ? "Sound off" : "Sound on"}</button>
              <button onClick={() => setMode(mode === "light" ? "dark" : "light")}>{mode === "light" ? "Night" : "Day"}</button>
            </>
          ) : (
            <>
              <span className="progress">Recording {Math.round(recording * 100)}%</span>
              <button onClick={() => taping.current?.abort()}>Cancel</button>
            </>
          )}
        </div>
      </header>

      <footer data-ready={!!organism}>
        <div className="caption">
          <div className="now">
            <p className="date"><span ref={date} /></p>
            <p className="commit">Commit <span ref={counter} /></p>
            <p className="subject" key={subject.key}>{subject.text}</p>
          </div>
          <div className="legend">
            <p><span ref={fileCount} /></p>
            <ul>
              {top.map((s) => (
                <li key={s.lang.name}>
                  <i style={{ background: s.lang.tint }} />{s.lang.name}<b>{formatCount(s.count)}</b>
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
            {organism && <Churn organism={organism} mode={mode} />}
            <input ref={range} type="range" min={0} max={organism?.duration ?? 1} step="any" defaultValue={0} aria-label="Timeline"
              onInput={(e) => { player.current!.setPlaying(false); player.current!.seek(Number(e.currentTarget.value)); }} />
          </div>
          <div className="speeds" role="group" aria-label="Speed">
            {SPEEDS.map((s) => <button key={s} aria-pressed={s === speed} onClick={() => setSpeed(s)}>{s}×</button>)}
          </div>
          <button className="reset" disabled={!away} onClick={() => player.current!.home()}>Reset view</button>
        </div>
        {(estimated || drawn || organism?.data.cutAt || organism?.data.startsLate || behind) && (
          <p className="note">
            {[
              estimated && `File dates are estimated from snapshots of the file tree.${token ? "" : " Add a token to read real diffs."}`,
              behind && `Newer commits couldn't be read from GitHub, so this ends on ${formatDate(organism.data.frames[organism.data.frames.length - 1].t)}.`,
              organism?.data.startsLate && `GitHub couldn't return the oldest commits, so this starts on ${formatDate(organism.data.frames[0].t)}.`,
              organism?.data.cutAt && `GitHub cuts very large file trees short: this one ends at ${organism.data.cutAt.split("/").slice(0, 2).join("/")}.`,
              drawn && `Drawing ${formatCount(organism!.leaves.length)} of ${formatCount(organism!.sampledFrom)} files, counting deleted ones.`,
            ].filter(Boolean).join(" ")}
          </p>
        )}
      </footer>

      {hover && organism && <Details hover={hover} organism={organism} frame={Math.max(0, frameRef.current)} />}
    </main>
  );
}

/** Lines changed per step, under the scrubber. */
function Churn({ organism, mode }: { organism: Organism; mode: Mode }) {
  const d = useMemo(() => {
    const bins = new Float32Array(300);
    organism.data.frames.forEach((f, i) => {
      const at = Math.min(299, Math.floor((organism.frameTime[i] / organism.duration) * 300));
      for (const [, , add, del] of f.c) bins[at] += add + del;
    });
    const most = Math.log1p(Math.max(...bins)) || 1;
    return [...bins].map((v, i) => (v ? `M${i + 0.5} 20V${(20 - (Math.log1p(v) / most) * 17).toFixed(1)}` : "")).join("");
  }, [organism]);
  return (
    <svg className="churn" viewBox="0 0 300 20" preserveAspectRatio="none" aria-hidden="true">
      <path d={d} stroke={themes[mode].ink} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Details({ hover, organism, frame }: { hover: Hover; organism: Organism; frame: number }) {
  const { data } = organism;
  const { leaf, limb } = hover.target;
  const right = hover.x > innerWidth - 360;
  const low = hover.y > innerHeight - 200;
  const style = {
    left: right ? undefined : hover.x + 18, right: right ? innerWidth - hover.x + 18 : undefined,
    top: low ? undefined : hover.y + 16, bottom: low ? innerHeight - hover.y + 16 : undefined,
  };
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
