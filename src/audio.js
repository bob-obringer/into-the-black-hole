// Procedural music + sound effects with WebAudio. No files needed.

let ctx = null;
let master, musicBus, sfxBus, reverb, reverbSend;
let muted = false;
try { muted = localStorage.getItem('itbh-muted') === '1'; } catch (e) { /* ignore */ }

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

function makeImpulse(seconds = 3.2) {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
  }
  return buf;
}

let noiseBuf = null;
function noise() {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  return src;
}

export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.8;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  reverb = ctx.createConvolver();
  reverb.buffer = makeImpulse();
  const revGain = ctx.createGain();
  revGain.gain.value = 0.55;
  reverb.connect(revGain).connect(master);
  reverbSend = ctx.createGain();
  reverbSend.gain.value = 1;
  reverbSend.connect(reverb);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.42;
  musicBus.connect(master);
  const mSend = ctx.createGain();
  mSend.gain.value = 0.5;
  musicBus.connect(mSend).connect(reverbSend);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = 0.7;
  sfxBus.connect(master);
  const sSend = ctx.createGain();
  sSend.gain.value = 0.3;
  sfxBus.connect(sSend).connect(reverbSend);
  const len = ctx.sampleRate * 2;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const nd = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) nd[i] = Math.random() * 2 - 1;
  startScheduler();
}

export function isMuted() { return muted; }
export function setMuted(m) {
  muted = m;
  try { localStorage.setItem('itbh-muted', m ? '1' : '0'); } catch (e) { /* ignore */ }
  if (master) master.gain.setTargetAtTime(m ? 0 : 0.8, ctx.currentTime, 0.05);
}

// ---------- primitive voices ----------
function env(g, t, a, peak, d, sustain = 0) {
  g.gain.cancelScheduledValues(t);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + d);
}

function tone(freq, t, { type = 'sine', dur = 0.3, vol = 0.3, attack = 0.005, bus = sfxBus, glide = 0, detune = 0, filter = 0 } = {}) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (glide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * glide), t + dur);
  o.detune.value = detune;
  const g = ctx.createGain();
  env(g, t, attack, vol, dur);
  let node = o;
  if (filter) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filter;
    node.connect(f);
    node = f;
  }
  node.connect(g).connect(bus);
  o.start(t);
  o.stop(t + attack + dur + 0.05);
}

function noiseHit(t, { dur = 0.2, vol = 0.3, freq = 1200, q = 0.8, type = 'bandpass', bus = sfxBus, sweep = 0 } = {}) {
  const n = noise();
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (sweep) f.frequency.exponentialRampToValueAtTime(Math.max(40, freq * sweep), t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  env(g, t, 0.004, vol, dur);
  n.connect(f).connect(g).connect(bus);
  n.start(t, Math.random());
  n.stop(t + dur + 0.05);
}

// ---------- SFX ----------
const PENTA = [0, 2, 4, 7, 9];
export const sfx = {
  ring(combo = 0) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const base = 72 + PENTA[combo % 5] + 12 * Math.floor(Math.min(combo, 9) / 5);
    [0, 4, 7, 12].forEach((iv, i) => tone(midi(base + iv), t + i * 0.05, { type: 'triangle', dur: 0.6, vol: 0.16 }));
    tone(midi(base + 24), t + 0.2, { dur: 0.8, vol: 0.06 });
  },
  gem(n = 0) {
    if (!ctx) return;
    const t = ctx.currentTime;
    const note = 84 + PENTA[n % 5];
    tone(midi(note), t, { type: 'sine', dur: 0.25, vol: 0.13 });
    tone(midi(note + 7), t + 0.04, { type: 'sine', dur: 0.3, vol: 0.07 });
  },
  roar() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(110, t, { type: 'sawtooth', dur: 0.45, vol: 0.18, glide: 0.5, filter: 900 });
    tone(165, t, { type: 'sawtooth', dur: 0.4, vol: 0.12, glide: 0.55, filter: 1200, detune: 12 });
    noiseHit(t, { dur: 0.4, vol: 0.25, freq: 700, sweep: 0.4, q: 1.2 });
    tone(midi(79), t + 0.02, { type: 'triangle', dur: 0.5, vol: 0.06 });
  },
  howl() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const f = 880 + Math.random() * 300;
    tone(f, t, { type: 'sine', dur: 0.12, vol: 0.07, glide: 1.6 });
    tone(f * 1.5, t, { type: 'triangle', dur: 0.1, vol: 0.03, glide: 1.4 });
  },
  pop() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(300, t, { type: 'sine', dur: 0.18, vol: 0.25, glide: 3 });
    noiseHit(t, { dur: 0.15, vol: 0.12, freq: 3000, q: 0.5 });
  },
  hit() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(220, t, { type: 'square', dur: 0.3, vol: 0.12, glide: 0.4, filter: 1500 });
    noiseHit(t, { dur: 0.25, vol: 0.22, freq: 500, sweep: 0.5 });
  },
  shield() {
    if (!ctx) return;
    const t = ctx.currentTime;
    [60, 67, 72, 79].forEach((n, i) => tone(midi(n), t + i * 0.03, { type: 'sine', dur: 0.7, vol: 0.09 }));
  },
  block() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(midi(91), t, { type: 'sine', dur: 0.3, vol: 0.12 });
    tone(midi(96), t + 0.03, { type: 'sine', dur: 0.4, vol: 0.06 });
  },
  bossHurt() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(70 + Math.random() * 20, t, { type: 'sawtooth', dur: 0.18, vol: 0.08, glide: 0.6, filter: 600 });
  },
  boom(big = false) {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(big ? 70 : 110, t, { type: 'sine', dur: big ? 1.4 : 0.5, vol: 0.5, glide: 0.25 });
    noiseHit(t, { dur: big ? 1.5 : 0.6, vol: big ? 0.5 : 0.3, freq: 900, sweep: 0.15, type: 'lowpass', q: 0.7 });
    if (big) [72, 76, 79, 84, 88].forEach((n, i) => tone(midi(n), t + 0.3 + i * 0.09, { type: 'triangle', dur: 1.2, vol: 0.08 }));
  },
  growl() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(55, t, { type: 'sawtooth', dur: 1.1, vol: 0.22, glide: 0.7, filter: 400, attack: 0.15 });
    tone(58, t, { type: 'sawtooth', dur: 1.1, vol: 0.18, glide: 0.65, filter: 300, attack: 0.15 });
    noiseHit(t, { dur: 1.0, vol: 0.18, freq: 300, sweep: 0.5, q: 2 });
  },
  hiss() {
    if (!ctx) return;
    noiseHit(ctx.currentTime, { dur: 0.7, vol: 0.18, freq: 5000, q: 0.6, type: 'highpass' });
  },
  warn() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(midi(76), t, { type: 'square', dur: 0.12, vol: 0.05, filter: 2000 });
    tone(midi(76), t + 0.18, { type: 'square', dur: 0.12, vol: 0.05, filter: 2000 });
  },
  zap() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(1400, t, { type: 'sawtooth', dur: 0.6, vol: 0.06, glide: 0.3, filter: 3000 });
  },
  spit() {
    if (!ctx) return;
    const t = ctx.currentTime;
    noiseHit(t, { dur: 0.25, vol: 0.18, freq: 1500, sweep: 0.4, q: 2 });
    tone(400, t, { type: 'triangle', dur: 0.2, vol: 0.08, glide: 0.5 });
  },
  superOn() {
    if (!ctx) return;
    const t = ctx.currentTime;
    [60, 64, 67, 72, 76, 79, 84].forEach((n, i) => tone(midi(n), t + i * 0.06, { type: 'triangle', dur: 1.2, vol: 0.1 }));
    noiseHit(t, { dur: 1.2, vol: 0.15, freq: 400, sweep: 8, q: 1 });
  },
  whoosh(dur = 2) {
    if (!ctx) return;
    const t = ctx.currentTime;
    noiseHit(t, { dur, vol: 0.35, freq: 200, sweep: 20, q: 1.5 });
    tone(80, t, { type: 'sine', dur, vol: 0.3, glide: 6, attack: dur * 0.7 });
  },
  moan() {
    if (!ctx) return;
    const t = ctx.currentTime;
    tone(180, t, { type: 'sine', dur: 1.6, vol: 0.18, glide: 0.55, attack: 0.3 });
    tone(270, t + 0.2, { type: 'triangle', dur: 1.4, vol: 0.08, glide: 0.6, attack: 0.3 });
  },
  chime() {
    if (!ctx) return;
    const t = ctx.currentTime;
    [79, 84, 88, 91].forEach((n, i) => tone(midi(n), t + i * 0.1, { type: 'sine', dur: 1.4, vol: 0.08 }));
  },
  win() {
    if (!ctx) return;
    const t = ctx.currentTime;
    const seq = [72, 76, 79, 84, 79, 84, 88, 91];
    seq.forEach((n, i) => tone(midi(n), t + i * 0.13, { type: 'triangle', dur: 0.6, vol: 0.12 }));
    [48, 55, 60, 64].forEach((n) => tone(midi(n), t + 1.0, { type: 'sawtooth', dur: 2.5, vol: 0.05, filter: 1500, attack: 0.3 }));
  },
};

// ---------- Music ----------
// Songs: 'calm' (title), 'travel' (chapter 1), 'boss' (fights), 'final', 'win', null
const SONGS = {
  calm: { bpm: 72, chords: [[48, 55, 64, 71], [45, 52, 60, 67], [41, 48, 57, 64], [43, 50, 59, 66]], arp: 0.35, kick: false, bass: false, pad: 0.05 },
  travel: { bpm: 104, chords: [[48, 55, 64, 71], [45, 52, 60, 67], [41, 48, 57, 64], [43, 50, 59, 62]], arp: 0.8, kick: true, bass: true, pad: 0.04 },
  boss: { bpm: 126, chords: [[45, 52, 57, 60], [41, 48, 53, 57], [48, 55, 60, 64], [43, 50, 55, 59]], arp: 1, kick: true, snare: true, bass: true, pad: 0.035, minor: true },
  final: { bpm: 136, chords: [[45, 52, 57, 60], [44, 51, 56, 59], [41, 48, 53, 57], [40, 47, 52, 56]], arp: 1, kick: true, snare: true, bass: true, pad: 0.04, minor: true },
  win: { bpm: 96, chords: [[48, 55, 64, 72], [41, 53, 57, 65], [45, 52, 60, 67], [43, 55, 59, 67]], arp: 0.9, kick: false, bass: true, pad: 0.05 },
};
let song = null;
let nextNote = 0;
let step = 0;
let padNodes = [];

export function playMusic(name) {
  if (!ctx) { song = SONGS[name] || null; return; }
  const s = SONGS[name] || null;
  if (s === song) return;
  stopPad();
  song = s;
  step = 0;
  nextNote = ctx.currentTime + 0.1;
}

function stopPad() {
  if (!ctx) return;
  const t = ctx.currentTime;
  padNodes.forEach(({ o, g }) => {
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0.0001, t, 0.3);
    o.stop(t + 1.5);
  });
  padNodes = [];
}

function padChord(chord, t, len, vol) {
  stopPadAt(t);
  for (const n of chord) {
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = midi(n + 12);
      o.detune.value = det;
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = 900;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(vol, t + len * 0.3);
      g.gain.setValueAtTime(vol, t + len * 0.8);
      g.gain.linearRampToValueAtTime(0.0001, t + len * 1.05);
      o.connect(f).connect(g).connect(musicBus);
      o.start(t);
      o.stop(t + len * 1.1);
      padNodes.push({ o, g });
    }
  }
}
function stopPadAt() {
  padNodes = padNodes.filter(() => false);
}

function startScheduler() {
  setInterval(() => {
    if (!ctx || !song) return;
    const spb = 60 / song.bpm / 2; // eighth notes
    while (nextNote < ctx.currentTime + 0.25) {
      scheduleStep(song, step, nextNote, spb);
      nextNote += spb;
      step++;
    }
  }, 60);
}

function scheduleStep(s, i, t, spb) {
  const bar = Math.floor(i / 8) % s.chords.length;
  const chord = s.chords[bar];
  const inBar = i % 8;
  if (inBar === 0) padChord(chord, t, spb * 8, s.pad);
  // arpeggio sparkle
  if (Math.random() < s.arp) {
    const pattern = [0, 2, 1, 3, 2, 1, 3, 2];
    const n = chord[pattern[inBar]] + 24 + (inBar === 7 && Math.random() < 0.4 ? 12 : 0);
    tone(midi(n), t, { type: 'triangle', dur: spb * 1.6, vol: 0.05, bus: musicBus });
    if (Math.random() < 0.25) tone(midi(n + 12), t + spb * 0.5, { type: 'sine', dur: spb * 2, vol: 0.025, bus: musicBus });
  }
  if (s.bass && inBar % 2 === 0) {
    const bn = chord[0] - 12 + (inBar === 6 && s.minor ? 7 : 0);
    tone(midi(bn), t, { type: 'sawtooth', dur: spb * 1.6, vol: 0.09, bus: musicBus, filter: s.minor ? 500 : 380 });
  }
  if (s.kick && (inBar === 0 || inBar === 4 || (s.minor && inBar === 6))) {
    tone(140, t, { type: 'sine', dur: 0.28, vol: 0.32, glide: 0.3, bus: musicBus });
  }
  if (s.snare && (inBar === 2 || inBar === 6)) {
    noiseHit(t, { dur: 0.16, vol: 0.12, freq: 2200, q: 0.7, bus: musicBus });
  }
  if (s.kick && inBar % 2 === 1) noiseHit(t, { dur: 0.04, vol: 0.03, freq: 9000, q: 0.6, type: 'highpass', bus: musicBus });
}
