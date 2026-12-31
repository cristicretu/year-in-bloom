import { unitOf, type Garden } from "../engine/garden";
import { dateAt, frameAt } from "../engine/organism";
import { Sound } from "../engine/sound";
import { airOf, heatOf, notesOf, popsOf } from "../engine/voice";
import { homeCamera, Scene, type Camera } from "../engine/scene";
import type { Place } from "../engine/place";
import { themes, type Mode, type Theme } from "../engine/theme";
import { formatCount, formatDate, formatRange, plural, topShares, type Share } from "../engine/summary";

const FONT = '"Hanken Grotesk Variable", "Helvetica Neue", Arial, sans-serif';
/** Where the picture came from, for whoever sees it somewhere else. */
const SITE = "2026.cretu.dev";
type Ctx = CanvasRenderingContext2D;

const ready = () => Promise.all([document.fonts.load(`600 40px ${FONT}`), document.fonts.load(`400 40px ${FONT}`)]);

/** Draws text no wider than `max`, shrinking rather than cutting. */
function fit(ctx: Ctx, text: string, x: number, y: number, size: number, weight: number, max: number) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  const w = ctx.measureText(text).width;
  if (w > max) ctx.font = `${weight} ${(size * max) / w}px ${FONT}`;
  ctx.fillText(text, x, y);
}

/** A little mist along the foot of the picture, and a halo on the text, so captions read over grass and flowers. */
function mist(ctx: Ctx, theme: Theme, size: number) {
  const g = ctx.createLinearGradient(0, size * 0.72, 0, size);
  g.addColorStop(0, `${theme.paper}00`);
  g.addColorStop(1, `${theme.paper}80`);
  ctx.fillStyle = g;
  ctx.fillRect(0, size * 0.72, size, size * 0.28);
  ctx.shadowColor = theme.paper;
  ctx.shadowBlur = size * 0.009;
}

/** Language swatches, right-aligned, stacked upward from `bottom`. */
function legend(ctx: Ctx, shares: Share[], theme: Theme, right: number, bottom: number, size: number, limit: number) {
  const { top, rest, total } = topShares(shares, limit);
  const rows = top.map((s) => ({ name: s.lang.name, color: s.lang.tint, share: s.count / total }));
  if (rest > 0) rows.push({ name: "Other", color: theme.soft, share: rest / total });
  ctx.font = `400 ${size}px ${FONT}`;
  const line = size * 1.62;
  const numbers = ctx.measureText("100%").width;
  const names = Math.max(...rows.map((r) => ctx.measureText(r.name).width));
  rows.reverse().forEach((r, i) => {
    const y = bottom - i * line;
    ctx.textAlign = "right";
    ctx.fillStyle = theme.soft;
    ctx.fillText(r.share < 0.01 ? "<1%" : `${Math.round(r.share * 100)}%`, right, y);
    ctx.textAlign = "left";
    ctx.fillStyle = theme.ink;
    const x = right - numbers - size * 0.7 - names;
    ctx.fillText(r.name, x, y);
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.arc(x - size * 0.75, y - size * 0.34, size * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = size * 0.09;
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
  });
  ctx.textAlign = "left";
}

/** A separate scene at export size, so the one on screen is untouched. */
function studio(g: Garden, place: Place, mode: Mode, size: number) {
  const canvas = document.createElement("canvas");
  const art = new Scene(canvas);
  art.setSize(size, size);
  art.setMode(mode);
  art.show(g, place);
  return { art, canvas };
}

export async function makePoster(g: Garden, place: Place, mode: Mode, view: Camera): Promise<HTMLCanvasElement> {
  const { story: o, year } = g;
  await ready();
  const S = 2160;
  const M = 128;
  const theme = themes[mode];
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const { art, canvas: shot } = studio(g, place, mode, S);
  // Same angle as on screen, but always the whole tree.
  art.aim(o.duration, { ...homeCamera(), yaw: view.yaw, pitch: view.pitch }, { top: 0.05, bottom: 0.2 });
  art.render(o.duration + 8, 8);
  ctx.drawImage(shot, 0, 0);
  art.dispose();
  art.renderer.forceContextLoss(); // browsers allow only a few live contexts
  const { data } = o;
  const last = data.frames[data.frames.length - 1];
  const [owner, name] = year ? [String(year.year), year.login] : data.repo.split("/");
  const bottom = S - M;
  mist(ctx, theme, S);
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = theme.soft;
  fit(ctx, owner, M, bottom - 190, 42, 400, 1240);
  ctx.fillStyle = theme.ink;
  fit(ctx, name, M - 5, bottom - 82, 116, 600, 1240);
  ctx.fillStyle = theme.soft;
  fit(ctx, year ? year.commits.length < year.total ? `About ${plural(data.commits, unitOf(g))}` : g.town.length ? plural(data.commits, unitOf(g)) : `${plural(data.commits, "commit")} in ${plural(last.k, "repo")}` : `${data.startsLate ? "About " : ""}${plural(data.commits, "commit")}, ${plural(last.k, "file")}, ${formatRange(data.frames[0].t, last.t)}`, M, bottom, 34, 400, 1240);
  legend(ctx, g.count(data.frames.length - 1), theme, S - M, bottom, 34, 5);
  ctx.fillStyle = theme.soft;
  fit(ctx, SITE, M, M + 26, 38, 600, 1240);
  return canvas;
}

export async function posterBlob(g: Garden, place: Place, mode: Mode, view: Camera): Promise<Blob> {
  const canvas = await makePoster(g, place, mode, view);
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error("empty"))), "image/png"));
}

const FORMATS = ["video/mp4;codecs=avc1.640028,mp4a.40.2", "video/mp4;codecs=avc1.640028,opus", "video/mp4;codecs=avc1.640028", "video/mp4;codecs=avc1.42E01F", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp9", "video/webm"];
export const videoFormat = () =>
  typeof MediaRecorder === "undefined" ? undefined : FORMATS.find((f) => MediaRecorder.isTypeSupported(f));

export const SIDE = 1080, BITS = 10_000_000;

/** Draws the whole history into a 1080 square video, frame by frame where the browser can encode one, or else in real time. */
export async function recordVideo(
  g: Garden, place: Place, mode: Mode, view: Camera, loud: boolean, progress: (u: number) => void, signal: AbortSignal,
): Promise<{ blob: Blob; ext: string }> {
  const { story: o, year } = g, type = videoFormat();
  if (!type) throw new Error("unsupported");
  await ready();
  const S = SIDE;
  const M = 56;
  const theme = themes[mode];
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S;
  const ctx = canvas.getContext("2d", { alpha: false })!;
  const { data } = o;
  const count = g.count;
  const about = data.startsLate ? "~" : "";
  const digits = about + formatCount(data.commits);
  const length = Math.min(22, Math.max(10, o.duration * 0.6));
  const hold = 4, total = length + hold;

  let langsFrame = -1;
  let heard = 0;
  let fading = false;
  let shares: Share[] = [];
  // Safari's recorder can stamp a video with the time since the phone was last restarted, and then nothing plays it.
  const encode = await encoder(loud);
  const sound = loud ? new Sound(encode ? total : true) : null;
  const { art, canvas: shot } = studio(g, place, mode, S);
  // The camera walks round as fast as the work went, then slows to a stop.
  const { wind } = g.pace, walk = [0], steps = 200;
  for (let i = 0; i < steps; i++) walk.push(walk[i] + ((0.3 + 1.7 * wind[frameAt(o, ((i + 0.5) / steps) * o.duration)]) * length) / steps);
  const pull = 0.3 + 1.7 * wind[wind.length - 1], whole = walk[steps] + (pull * hold) / 2;
  const turned = (s: number) => {
    const x = Math.min(steps, (s / length) * steps), i = Math.min(steps - 1, Math.floor(x)), late = Math.min(hold, Math.max(0, s - length));
    return (walk[i] + (walk[i + 1] - walk[i]) * (x - i) + pull * (late - late ** 2 / (2 * hold))) / whole;
  };
  const paint = (t: number, seconds: number) => {
    art.aim(t, { ...homeCamera(), pitch: view.pitch, yaw: view.yaw - 0.45 + 0.66 * turned(seconds) }, { top: 0.04, bottom: 0.21 });
    art.fresh = true; // a recording shows every frame, so none may borrow the last one's shadow
    art.render(t + Math.max(0, seconds - length), seconds + 8);
    ctx.shadowBlur = 0;
    ctx.drawImage(shot, 0, 0);
    mist(ctx, theme, S);
    ctx.textBaseline = "alphabetic";
    const i = frameAt(o, t);
    const f = data.frames[i];
    if (i !== heard) { sound?.setAir(airOf(g, place, i)); sound?.play(notesOf(g, i, (k) => art.panOf(k)), popsOf(g, heard, i, (k) => art.panOf(k)), t / o.duration, heatOf(g, i), g.pace.wind[i]); }
    if (seconds >= length) sound?.rest();
    heard = i;
    ctx.fillStyle = theme.ink;
    fit(ctx, year ? `${year.login} in ${year.year}` : data.repo, M, S - M - 100, 34, 600, 620);
    ctx.fillStyle = theme.soft;
    fit(ctx, formatDate(dateAt(o, t)), M, S - M - 64, 24, 400, 620);
    fit(ctx, unitOf(g) === "commit" ? `Commit ${about}${formatCount(f.n)} / ${digits}` : `${formatCount(f.n)} / ${digits} contributions`, M, S - M - 32, 24, 400, 620);
    if (g.pace.month[i]) fit(ctx, `${about}${formatCount(g.pace.month[i])} in the last 30 days`, M, S - M, 24, 400, 620);
    if (langsFrame < 0 || i - langsFrame > 3 || i === data.frames.length - 1) {
      shares = count(i);
      langsFrame = i;
    }
    if (shares.length) legend(ctx, shares, theme, S - M, S - M, 22, 3);
    ctx.fillStyle = theme.ink;
    fit(ctx, SITE, M, M + 18, 24, 600, 620);
  };

  /** Fades the tune out just before the end. */
  const close = (clock: number) => {
    if (fading || clock <= total - 1.1) return;
    fading = true;
    sound?.stop(0.35);
  };
  const film = { canvas, type, total, signal, sound, start: () => { heard = -1; }, // whatever is there on the first day is heard too
    frame: (clock: number) => { close(clock); paint(Math.min(1, clock / length) * o.duration, clock); progress(clock / total); } };
  // A phone left alone goes dark in half a minute, which would end it.
  const awake = await navigator.wakeLock?.request("screen").catch(() => null);
  try {
    sound?.setMode(mode);
    sound?.setSong(place.seed);
    paint(0, 0);
    return await (encode ?? record)(film);
  } finally {
    void awake?.release();
    sound?.close();
    art.dispose();
    art.renderer.forceContextLoss(); // browsers allow only a few live contexts
  }
}

export interface Film { canvas: HTMLCanvasElement; type: string; total: number; signal: AbortSignal; sound: Sound | null; start(): void; frame(clock: number): void }

/** What writes the video, if this browser can encode the picture, and the sound if there is any. */
async function encoder(loud: boolean) {
  if (typeof VideoEncoder === "undefined" || (loud && typeof AudioEncoder === "undefined")) return null;
  const { able, encode } = await import("./encode");
  return (await able(loud)) ? encode : null;
}

async function record({ canvas, type, total, signal, sound, start, frame }: Film) {
  const stream = canvas.captureStream(60);
  if (sound) {
    await sound.start();
    sound.stream!.getAudioTracks().forEach((t) => stream.addTrack(t));
  }
  const rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: BITS });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((ok, no) => {
    rec.onstop = () => ok();
    rec.onerror = () => no(new Error("recorder"));
  });
  start();
  rec.start(1000);
  await new Promise<void>((done) => {
    let clock = 0;
    let last = performance.now();
    const step = (now: number) => {
      // Frames stop while the tab is hidden, so the clock must not run on.
      clock += Math.min(0.1, Math.max(0, now - last) / 1000);
      last = now;
      if (signal.aborted || clock >= total) return done();
      frame(clock);
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
  rec.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  signal.throwIfAborted();
  return { blob: new Blob(chunks, { type }), ext: type.includes("mp4") ? "mp4" : "webm" };
}

export function save(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}
