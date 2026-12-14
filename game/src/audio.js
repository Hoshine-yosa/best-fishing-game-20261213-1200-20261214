// Lantern Tide — every sound is synthesized with WebAudio; no audio files, no network.
// The context is created lazily on the first user gesture so browsers never block it.

let ctx = null;
let master = null;
let muted = false;
let ambienceStarted = false;

export function ensureAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.5;
  master.connect(ctx.destination);
  startAmbience();
  return ctx;
}

export function toggleMute() {
  muted = !muted;
  if (master) master.gain.value = muted ? 0 : 0.5;
  return muted;
}
export function isMuted() { return muted; }

function tone(freq, dur, type = 'sine', vol = 0.2, slideTo = null, delay = 0) {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t0 + dur);
  gain.gain.setValueAtTime(0, t0);
  gain.gain.linearRampToValueAtTime(vol, t0 + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(gain).connect(master);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

function noiseBurst(dur, vol, filterFreq, delay = 0, type = 'lowpass') {
  if (!ctx || muted) return;
  const t0 = ctx.currentTime + delay;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = filterFreq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, t0);
  gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(filter).connect(gain).connect(master);
  src.start(t0);
}

// Gentle looping surf: filtered noise whose gain breathes on a slow LFO.
function startAmbience() {
  if (!ctx || ambienceStarted) return;
  ambienceStarted = true;
  const len = ctx.sampleRate * 3;
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const white = Math.random() * 2 - 1;
    last = last * 0.96 + white * 0.04; // brown-ish rumble
    data[i] = last * 3.2;
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 520;
  const gain = ctx.createGain();
  gain.gain.value = 0.055;
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.09;
  const lfoGain = ctx.createGain();
  lfoGain.gain.value = 0.03;
  lfo.connect(lfoGain).connect(gain.gain);
  src.connect(filter).connect(gain).connect(master);
  src.start();
  lfo.start();
}

export const sfx = {
  cast() { noiseBurst(0.35, 0.12, 2400, 0, 'bandpass'); tone(620, 0.3, 'sine', 0.05, 240); },
  splash() { noiseBurst(0.28, 0.22, 900); tone(320, 0.18, 'sine', 0.08, 140); },
  nibble() { tone(880, 0.09, 'sine', 0.1); },
  bite() { tone(1240, 0.14, 'triangle', 0.22); tone(1560, 0.2, 'triangle', 0.2, null, 0.09); noiseBurst(0.15, 0.15, 1200); },
  hook() { tone(520, 0.16, 'square', 0.08, 880); },
  reelClick() { noiseBurst(0.03, 0.06, 3200, 0, 'highpass'); },
  strain() { tone(140, 0.12, 'sawtooth', 0.05, 110); },
  snap() { noiseBurst(0.12, 0.3, 4000, 0, 'highpass'); tone(900, 0.3, 'sine', 0.12, 180, 0.02); },
  escape() { tone(440, 0.35, 'sine', 0.12, 220); noiseBurst(0.3, 0.12, 700); },
  caught(rarity = 1) {
    const base = 523.25;
    const notes = [1, 1.25, 1.5, 2, 2.5];
    const count = Math.min(3 + rarity, 5);
    for (let i = 0; i < count; i++) tone(base * notes[i], 0.32, 'triangle', 0.16, null, i * 0.09);
    noiseBurst(0.4, 0.14, 1000, 0.05);
  },
  coin() { tone(1568, 0.1, 'square', 0.07); tone(2093, 0.22, 'square', 0.07, null, 0.07); },
  buy() { tone(784, 0.12, 'triangle', 0.14); tone(1047, 0.2, 'triangle', 0.14, null, 0.08); },
  denied() { tone(196, 0.22, 'square', 0.08, 147); },
  dayEnd(good) {
    const seq = good ? [392, 523, 659, 784] : [392, 330, 262, 196];
    seq.forEach((f, i) => tone(f, 0.4, 'triangle', 0.14, null, i * 0.16));
  },
  ui() { tone(700, 0.06, 'sine', 0.06); },
};
