/** Writes a video from frames that each carry their own time. Loaded only when one is asked for. */
import { AudioBufferSource, BufferTarget, canEncodeAudio, canEncodeVideo, CanvasSource, Mp4OutputFormat, Output, Quality } from "mediabunny";
import { BITS, SIDE, type Film } from "./export";

const picture = new Quality({ bitrate: BITS }), music = new Quality({ bitrate: 192_000 });

export const able = async (loud: boolean) =>
  (await canEncodeVideo("avc", { width: SIDE, height: SIDE, quality: picture })) && (!loud || (await canEncodeAudio("aac", { numberOfChannels: 2, sampleRate: 48000, quality: music })));

/** A slow phone takes longer over this, but its video is as smooth as any other. */
export async function encode({ canvas, total, signal, sound, start, frame }: Film) {
  const rate = matchMedia("(pointer: coarse)").matches ? 30 : 60, frames = Math.round(total * rate);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const seen = new CanvasSource(canvas, { codec: "avc", quality: picture, keyFrameInterval: 2 });
  const heard = sound && new AudioBufferSource({ codec: "aac", quality: music });
  output.addVideoTrack(seen, { frameRate: rate });
  if (heard) output.addAudioTrack(heard);
  try {
    await output.start();
    start();
    let rested = performance.now();
    for (let i = 0; i < frames; i++) {
      sound?.advance(i / rate);
      frame(i / rate);
      await seen.add(i / rate, 1 / rate);
      // Lets the page answer a tap on Cancel. Unlike animation frames, this goes on in a hidden tab.
      if (performance.now() - rested > 40) { await new Promise((r) => setTimeout(r)); rested = performance.now(); }
      signal.throwIfAborted();
    }
    seen.close();
    if (sound && heard) { await heard.add(await sound.render()); heard.close(); }
    await output.finalize();
    signal.throwIfAborted();
  } catch (e) {
    if (output.state !== "finalized") await output.cancel().catch(() => {});
    throw e;
  }
  return { blob: new Blob([output.target.buffer!], { type: "video/mp4" }), ext: "mp4" };
}
