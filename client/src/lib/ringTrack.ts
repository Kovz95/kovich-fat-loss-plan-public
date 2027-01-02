// The "loud ring": one audio track that is near-silence for the length of the
// rest and ends in a ring.
//
// Why a track and not a timer: once an iPhone locks or the app is closed, the
// page's timers stop, so nothing can start a sound at the right moment. Audio
// that is already playing keeps playing, though, so the ring is put at the end
// of a track started when the rest starts. Playing as media, it is heard with
// the phone locked or on silent, at the media volume.
//
// This file only builds the track (no browser APIs), so it can be tested.

export const RING_SAMPLE_RATE = 8000;   // plenty for beeps; 16 KB per second of rest
const AMPLITUDE = 0.85;

/** The ring: four bursts of a two-tone beep. Returns samples in -1..1. */
export function ringSamples(sampleRate = RING_SAMPLE_RATE): Float32Array {
  const tone = 0.12, gap = 0.34, bursts = 4, notesPerBurst = 4;
  const burst = tone * notesPerBurst;
  const total = Math.round((bursts * burst + (bursts - 1) * gap) * sampleRate);
  const out = new Float32Array(total);
  const ramp = Math.round(0.005 * sampleRate);        // 5 ms in and out, so notes don't click
  const noteLen = Math.round(tone * sampleRate);
  for (let b = 0; b < bursts; b++) {
    for (let n = 0; n < notesPerBurst; n++) {
      const freq = n % 2 === 0 ? 880 : 1320;
      const start = Math.round((b * (burst + gap) + n * tone) * sampleRate);
      for (let i = 0; i < noteLen && start + i < total; i++) {
        const env = Math.min(1, i / ramp, (noteLen - 1 - i) / ramp);
        out[start + i] = AMPLITUDE * env * Math.sin((2 * Math.PI * freq * i) / sampleRate);
      }
    }
  }
  return out;
}
export const RING_SECONDS = ringSamples().length / RING_SAMPLE_RATE;

/**
 * A WAV file: `restSeconds` of near-silence, then the ring, then a short tail.
 * The quiet part is not digital zero but one step of noise (about -90 dB,
 * inaudible), so the phone treats it as audio that is playing.
 */
export function buildRingTrack(restSeconds: number, sampleRate = RING_SAMPLE_RATE, withRing = true): Uint8Array {
  const quiet = Math.max(0, Math.round(restSeconds * sampleRate));
  const ring = withRing ? ringSamples(sampleRate) : new Float32Array(0);
  const tail = withRing ? Math.round(0.3 * sampleRate) : 0;
  const n = quiet + ring.length + tail;
  const bytes = new Uint8Array(44 + n * 2);
  const v = new DataView(bytes.buffer);
  const text = (at: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(at + i, s.charCodeAt(i)); };
  text(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); text(8, "WAVE");
  text(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  text(36, "data"); v.setUint32(40, n * 2, true);
  let seed = 12345;
  for (let i = 0; i < n; i++) {
    let s: number;
    if (i >= quiet && i < quiet + ring.length) s = Math.round(ring[i - quiet] * 32767);
    else { seed = (seed * 1103515245 + 12345) & 0x7fffffff; s = (seed >> 16) % 3 - 1; }   // -1, 0 or 1
    v.setInt16(44 + i * 2, s, true);
  }
  return bytes;
}
