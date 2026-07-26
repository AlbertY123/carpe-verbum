/**
 * Sound and haptics.
 *
 * Every sound is synthesised with WebAudio, so the app ships no audio files and
 * stays small and completely offline. It also means pitch can follow the combo
 * counter, which is most of why a rising streak feels good.
 *
 * The context is created on the first user gesture, because mobile browsers
 * refuse to start audio before one.
 */

let ctx = null;
let enabled = true;
let hapticsOn = true;

export function configure({ sound, haptics }) {
  if (sound !== undefined) enabled = sound;
  if (haptics !== undefined) hapticsOn = haptics;
}

export function unlock() {
  if (ctx) return ctx;
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  if (!AC) return null;
  try {
    ctx = new AC();
  } catch {
    ctx = null;
  }
  return ctx;
}

function tone(freq, { duration = 0.12, type = 'sine', gain = 0.14, slideTo = null, delay = 0 } = {}) {
  if (!enabled) return;
  const ac = unlock();
  if (!ac) return;
  if (ac.state === 'suspended') ac.resume();

  const t0 = ac.currentTime + delay;
  const osc = ac.createOscillator();
  const amp = ac.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);

  // A short attack and an exponential tail: anything sharper clicks.
  amp.gain.setValueAtTime(0.0001, t0);
  amp.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

  osc.connect(amp).connect(ac.destination);
  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

function buzz(pattern) {
  if (!hapticsOn) return;
  try {
    navigator.vibrate?.(pattern);
  } catch {
    // Unsupported, which is fine.
  }
}

/** Pitch climbs with the combo, so a long streak audibly builds. */
export function correct(combo = 0) {
  const step = Math.min(combo, 12);
  tone(440 * (2 ** (step / 12)), { type: 'triangle', duration: 0.11, gain: 0.13 });
  tone(660 * (2 ** (step / 12)), { type: 'sine', duration: 0.09, gain: 0.06, delay: 0.05 });
  buzz(12);
}

export function wrong() {
  tone(200, { type: 'sawtooth', duration: 0.2, gain: 0.1, slideTo: 120 });
  buzz([26, 40, 26]);
}

export function golden() {
  [0, 0.07, 0.14].forEach((d, i) => {
    tone(660 * (2 ** (i * 4 / 12)), { type: 'triangle', duration: 0.14, gain: 0.11, delay: d });
  });
  buzz([10, 30, 10]);
}

export function rankUp() {
  [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
    tone(f, { type: 'triangle', duration: 0.34, gain: 0.12, delay: i * 0.1 });
  });
  buzz([16, 50, 16, 50, 30]);
}

export function tick() {
  tone(880, { type: 'square', duration: 0.04, gain: 0.05 });
}

export function runEnd() {
  [392, 523.25, 659.25].forEach((f, i) => {
    tone(f, { type: 'sine', duration: 0.3, gain: 0.1, delay: i * 0.09 });
  });
}

export function tap() {
  tone(320, { type: 'sine', duration: 0.05, gain: 0.05 });
  buzz(8);
}
