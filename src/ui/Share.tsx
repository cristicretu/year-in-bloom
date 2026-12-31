import { useEffect, useMemo, useRef, useState } from "react";
import { save } from "../export/export";

export interface Tape { blob: Blob; name: string; title: string }

/** Copies the page's address, and says so for a moment. */
export function CopyLink({ disabled }: { disabled?: boolean }) {
  const [said, setSaid] = useState("");
  useEffect(() => {
    if (!said) return;
    const t = setTimeout(() => setSaid(""), 1800);
    return () => clearTimeout(t);
  }, [said]);
  const copy = () => navigator.clipboard.writeText(location.href).then(() => setSaid("Link copied"), () => setSaid("Copy it from the address bar"));
  return <button disabled={disabled} onClick={() => void copy()} aria-live="polite">{said || "Copy link"}</button>;
}

/** A finished video. Browsers only open the share sheet straight after a click, so it is asked for here. */
export function ShareVideo({ tape, close }: { tape: Tape; close(): void }) {
  const box = useRef<HTMLDialogElement>(null);
  const [saved, setSaved] = useState(false);
  const [src, setSrc] = useState("");
  const file = useMemo(() => new File([tape.blob], tape.name, { type: tape.blob.type.split(";")[0] }), [tape]);
  const sheet = useMemo(() => !!navigator.canShare?.({ files: [file] }), [file]);
  useEffect(() => {
    const url = URL.createObjectURL(tape.blob);
    setSrc(url);
    box.current!.showModal();
    return () => URL.revokeObjectURL(url);
  }, [tape]);
  const post = `https://x.com/intent/post?${new URLSearchParams({ text: tape.title, url: location.href })}`;
  return (
    <dialog ref={box} onClose={close} aria-label="Your video">
      {src && <video src={src} controls autoPlay loop playsInline />}
      <div className="row">
        {sheet && <button className="solid" onClick={() => void navigator.share({ files: [file], text: `${tape.title} ${location.href}` }).catch(() => {})}>Share</button>}
        <button className={sheet ? undefined : "solid"} onClick={() => { save(tape.blob, tape.name); setSaved(true); }}>{saved ? "Saved" : "Save video"}</button>
        <a href={post} target="_blank" rel="noreferrer">Post on X</a>
        <CopyLink />
        <button className="end" onClick={() => box.current!.close()}>Close</button>
      </div>
      <p>X can't take the video from here. Save it first, then add it to the post.</p>
    </dialog>
  );
}
