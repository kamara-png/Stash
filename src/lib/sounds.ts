/**
 * Quiet interface sounds, synthesized with the Web Audio API so the app ships
 * no audio files. Toggleable from Settings ("Interface sounds").
 */

let context: AudioContext | null = null;
let enabled = true;

export function setSoundsEnabled(value: boolean): void {
  enabled = value;
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  if (!context) context = new Ctor();
  if (context.state === "suspended") void context.resume();
  return context;
}

function tone(
  frequency: number,
  duration: number,
  volume: number,
  type: OscillatorType = "triangle",
  endFrequency?: number,
): void {
  if (!enabled) return;
  const ctx = audio();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);
  if (endFrequency) {
    osc.frequency.exponentialRampToValueAtTime(endFrequency, now + duration);
  }

  // Short attack and exponential decay keep it a soft click, not a beep.
  gain.gain.setValueAtTime(0, now);
  gain.gain.linearRampToValueAtTime(volume, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** Focus moved to another element. */
export function playMove(): void {
  tone(520, 0.04, 0.015);
}

/** Something was activated. */
export function playSelect(): void {
  tone(660, 0.055, 0.022);
  window.setTimeout(() => tone(990, 0.05, 0.016), 45);
}

/** Back / dismissed. */
export function playBack(): void {
  tone(392, 0.055, 0.018, "triangle", 300);
}

/** A drawer or panel opened. */
export function playOpen(): void {
  tone(440, 0.08, 0.016, "sine", 760);
}
