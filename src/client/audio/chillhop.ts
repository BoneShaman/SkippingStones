/**
 * Soft procedural chillhop bed — no external assets / licenses.
 * Starts on first user gesture (browser autoplay rules).
 */

type ChillState = {
  ctx: AudioContext;
  master: GainNode;
  muted: boolean;
  started: boolean;
  timers: number[];
};

let state: ChillState | null = null;

const BPM = 72;
const BEAT = 60 / BPM;

function ensure(): ChillState {
  if (state) return state;
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = 0.0;
  master.connect(ctx.destination);
  state = { ctx, master, muted: false, started: false, timers: [] };
  return state;
}

function note(freq: number, when: number, dur: number, type: OscillatorType, gain: number) {
  if (!state) return;
  const { ctx, master } = state;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  osc.type = type;
  osc.frequency.value = freq;
  filter.type = 'lowpass';
  filter.frequency.value = 1200;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(gain, when + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  osc.connect(filter);
  filter.connect(g);
  g.connect(master);
  osc.start(when);
  osc.stop(when + dur + 0.05);
}

function kick(when: number) {
  if (!state) return;
  const { ctx, master } = state;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(90, when);
  osc.frequency.exponentialRampToValueAtTime(42, when + 0.18);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(0.22, when + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.28);
  osc.connect(g);
  g.connect(master);
  osc.start(when);
  osc.stop(when + 0.3);
}

function hat(when: number) {
  if (!state) return;
  const { ctx, master } = state;
  const bufferSize = 2 * ctx.sampleRate;
  const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 7000;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(0.04, when + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.06);
  src.connect(filter);
  filter.connect(g);
  g.connect(master);
  src.start(when);
  src.stop(when + 0.08);
}

function crackle(when: number) {
  if (!state) return;
  const { ctx, master } = state;
  const len = Math.floor(ctx.sampleRate * 0.04);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const g = ctx.createGain();
  g.gain.value = 0.015;
  src.connect(g);
  g.connect(master);
  src.start(when);
}

/** Warm 7th-ish pad voicings, slow changes */
const CHORDS = [
  [196.0, 246.94, 293.66, 349.23], // G minor-ish
  [174.61, 220.0, 261.63, 329.63], // F
  [146.83, 196.0, 233.08, 293.66], // D minor
  [164.81, 207.65, 246.94, 311.13], // E♭-ish
];

function scheduleBar(barStart: number, chordIndex: number) {
  if (!state) return;
  const chord = CHORDS[chordIndex % CHORDS.length]!;

  // Soft pad
  for (const f of chord) {
    note(f / 2, barStart, BEAT * 3.6, 'triangle', 0.035);
    note(f, barStart + 0.05, BEAT * 3.4, 'sine', 0.028);
  }

  // Sparse kick on 1 and soft 3
  kick(barStart);
  kick(barStart + BEAT * 2);

  // Soft hats
  for (let i = 0; i < 8; i++) {
    if (i % 2 === 1) hat(barStart + i * (BEAT / 2));
  }

  // Occasional vinyl tick
  crackle(barStart + BEAT * 1.5);
  crackle(barStart + BEAT * 3.1);

  // Gentle lead pluck mid-bar
  note(chord[2]! * 2, barStart + BEAT * 1.5, 0.55, 'sine', 0.045);
  note(chord[1]! * 2, barStart + BEAT * 3, 0.7, 'triangle', 0.03);
}

function loop() {
  if (!state || !state.started || state.muted) return;
  const { ctx } = state;
  let next = ctx.currentTime + 0.08;
  let chord = 0;

  const tick = () => {
    if (!state || !state.started || state.muted) return;
    const lookAhead = 1.2;
    while (next < ctx.currentTime + lookAhead) {
      scheduleBar(next, chord);
      next += BEAT * 4;
      chord += 1;
    }
    const id = window.setTimeout(tick, 400);
    state.timers.push(id);
  };
  tick();
}

export async function startChillhop(): Promise<void> {
  const s = ensure();
  if (s.ctx.state === 'suspended') await s.ctx.resume();
  if (s.started) {
    if (!s.muted) fadeTo(0.55, 1.2);
    return;
  }
  s.started = true;
  s.muted = false;
  fadeTo(0.55, 2.5);
  loop();
}

export async function setChillhopEnabled(on: boolean): Promise<boolean> {
  const s = ensure();
  if (s.ctx.state === 'suspended') await s.ctx.resume();
  if (!s.started && on) {
    s.started = true;
    s.muted = false;
    fadeTo(0.55, 2.0);
    loop();
    return true;
  }
  s.muted = !on;
  fadeTo(on ? 0.55 : 0, 0.6);
  clearTimers(s);
  if (on) loop();
  return on;
}

export function toggleChillhop(): boolean {
  const s = ensure();
  const next = s.muted || !s.started;
  void setChillhopEnabled(next);
  return next;
}

export function isChillhopOn(): boolean {
  return !!state?.started && !state.muted;
}

function clearTimers(s: ChillState) {
  for (const id of s.timers) window.clearTimeout(id);
  s.timers = [];
}

function fadeTo(value: number, seconds: number) {
  if (!state) return;
  const { ctx, master } = state;
  const now = ctx.currentTime;
  master.gain.cancelScheduledValues(now);
  master.gain.setValueAtTime(Math.max(0.0001, master.gain.value), now);
  master.gain.linearRampToValueAtTime(Math.max(0.0001, value), now + seconds);
}

/** Tiny UI blip — soft, not arcade */
export function softBlip(freq = 420): void {
  if (!state?.started || state.muted) return;
  note(freq, state.ctx.currentTime, 0.18, 'sine', 0.05);
}
