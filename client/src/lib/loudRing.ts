// The "loud ring" player: plays the track from ringTrack.ts on one shared
// <audio> element. Off unless switched on (per device), because playing media
// pauses music from other apps on the same phone.

import { buildRingTrack } from "@/lib/ringTrack";

const KEY = "kfl:loud-ring";
export const LOUD_RING_CHANGED = "loud-ring-changed";

export function loudRingOn(): boolean {
  try { return localStorage.getItem(KEY) === "1"; } catch { return false; }
}
export function setLoudRing(on: boolean): void {
  try { on ? localStorage.setItem(KEY, "1") : localStorage.removeItem(KEY); } catch { /* private mode */ }
  if (!on) stopRingTrack();
  window.dispatchEvent(new Event(LOUD_RING_CHANGED));
}

let el: HTMLAudioElement | null = null;
let url: string | null = null;
let unlocked = false;
/** The rest end time the playing track was built for, or null when nothing is playing. */
let playingFor: number | null = null;
// Counts tracks loaded. A play() that is cut short by the next track rejects
// late; its handler must not tear down the track that replaced it.
let generation = 0;

function element(): HTMLAudioElement {
  if (el) return el;
  el = new Audio();
  el.preload = "auto";
  el.setAttribute("playsinline", "");
  el.addEventListener("ended", () => release());
  return el;
}
/** "playback" is the kind of audio that ignores the silent switch and keeps going when locked. */
function session(type: "playback" | "auto") {
  try { const s = (navigator as any).audioSession; if (s) s.type = type; } catch { /* older iOS */ }
}
function release(onlyIfGeneration?: number) {
  if (onlyIfGeneration != null && onlyIfGeneration !== generation) return;
  playingFor = null;
  if (url) { URL.revokeObjectURL(url); url = null; }
  session("auto");
  try { if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "none"; } catch { /* not supported */ }
}
function load(seconds: number, withRing = true): HTMLAudioElement {
  const a = element();
  generation++;
  a.pause();
  if (url) URL.revokeObjectURL(url);
  url = URL.createObjectURL(new Blob([buildRingTrack(seconds, undefined, withRing)], { type: "audio/wav" }));
  a.src = url;
  a.currentTime = 0;
  return a;
}

/**
 * Call from a tap. A phone only lets a page start audio by itself on an
 * element the user has already started once, and the rest timer starts a
 * moment after the tap that logged the set. This plays a blink of silence.
 */
export function unlockLoudRing(): void {
  if (unlocked || !loudRingOn() || playingFor != null) return;
  unlocked = true;
  // A quarter second of the quiet part only. (Turning the volume down would
  // not do: an iPhone ignores a page's volume setting.) It ends by itself.
  const a = load(0.25, false);
  const mine = generation;
  a.play().catch(() => { if (mine === generation) { unlocked = false; release(mine); } });
}

/** Start the track for a rest ending at `endsAt`. Resolves false when the phone refused to play. */
export async function startRingTrack(endsAt: number, label: string): Promise<boolean> {
  const seconds = (endsAt - Date.now()) / 1000;
  if (!loudRingOn() || seconds <= 0.3) return false;
  const a = load(seconds);
  const mine = generation;
  session("playback");
  playingFor = endsAt;
  try {
    await a.play();
    unlocked = true;
    try {
      if ("mediaSession" in navigator) {
        navigator.mediaSession.metadata = new MediaMetadata({ title: "Rest timer", artist: label || "Workout tracker" });
        // The lock screen's pause button would silence the ring without stopping
        // the timer, so it does nothing; pause the rest in the app instead.
        navigator.mediaSession.setActionHandler("pause", () => {});
        navigator.mediaSession.setActionHandler("play", () => {});
      }
    } catch { /* not supported */ }
    return true;
  } catch {
    // Refused by the phone, or replaced by a newer track before it started.
    if (mine !== generation) return true;
    release(mine);
    return false;
  }
}

export function stopRingTrack(): void {
  generation++;
  if (el) el.pause();
  release();
}

/** The end time of the rest whose track is playing now, or null. */
export function ringTrackFor(): number | null { return playingFor; }
