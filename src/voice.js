// Spoken instructions (browser speech) + a big icon caption.
import { isMuted } from './audio.js';

const capEl = document.getElementById('caption');
const icoEl = document.getElementById('caption-ico');
const txtEl = document.getElementById('caption-text');

let voice = null;
let hideTimer = 0;
const synth = window.speechSynthesis;

function pickVoice() {
  if (!synth) return;
  const vs = synth.getVoices();
  if (!vs.length) return;
  const prefs = ['Samantha', 'Google US English', 'Karen', 'Moira', 'Tessa', 'Allison', 'Ava', 'Microsoft Aria', 'Microsoft Jenny'];
  for (const p of prefs) {
    const v = vs.find((x) => x.name.includes(p) && x.lang.startsWith('en'));
    if (v) { voice = v; return; }
  }
  voice = vs.find((x) => x.lang.startsWith('en-US')) || vs.find((x) => x.lang.startsWith('en')) || null;
}
if (synth) {
  pickVoice();
  synth.onvoiceschanged = pickVoice;
}

let lastKey = '';
let lastTime = 0;

export function say(text, icon = '✨', { interrupt = true, hold = 0 } = {}) {
  const now = performance.now();
  if (text === lastKey && now - lastTime < 1500) return;
  lastKey = text;
  lastTime = now;
  icoEl.textContent = icon;
  txtEl.textContent = text;
  capEl.classList.remove('hidden');
  // restart pop animation
  capEl.style.animation = 'none';
  void capEl.offsetWidth;
  capEl.style.animation = '';
  clearTimeout(hideTimer);
  const ms = hold || Math.max(2600, text.length * 75);
  hideTimer = setTimeout(() => capEl.classList.add('hidden'), ms);
  if (!synth || isMuted()) return;
  try {
    if (interrupt) synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (voice) u.voice = voice;
    u.rate = 0.98;
    u.pitch = 1.15;
    u.volume = 1;
    synth.speak(u);
  } catch (e) { /* ignore */ }
}

export function hideCaption() {
  capEl.classList.add('hidden');
  if (synth) synth.cancel();
}

// iOS needs a speak() inside a user gesture before later ones work.
export function unlockSpeech() {
  if (!synth) return;
  try {
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    synth.speak(u);
  } catch (e) { /* ignore */ }
}
