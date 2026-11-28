// Keyboard (1 or 2 players), touch (1 player) and gamepads.
const keys = new Set();
const pressedOnce = new Set();

const mk = () => ({ x: 0, y: 0, attack: false, shield: false, super: false, active: false });
export const input = {
  p: [mk(), mk()],
  p2Joined: false,
  touch: false,
  keyboard: false,
  onPause: null,
  onJoin: null,
  enabled: true,
};

const GAME_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyQ', 'ShiftLeft', 'ShiftRight', 'Slash', 'Period']);

window.addEventListener('keydown', (e) => {
  if (GAME_KEYS.has(e.code)) e.preventDefault();
  if (!e.repeat) pressedOnce.add(e.code);
  keys.add(e.code);
  input.keyboard = true;
  if (e.code === 'Escape' || e.code === 'KeyP') input.onPause && input.onPause();
  if (e.code === 'Enter' && !e.repeat && !input.p2Joined && input.enabled && input.onJoin) {
    if (input.onJoin()) input.p2Joined = true;
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
window.addEventListener('blur', () => keys.clear());

const k = (c) => keys.has(c);
const once = (c) => pressedOnce.has(c);

// ---------- touch ----------
const T = { stickId: null, sx: 0, sy: 0, x: 0, y: 0, blast: false, shield: false, super: false };
const stickEl = document.getElementById('stick');
const knobEl = document.getElementById('stick-knob');
const touchEl = document.getElementById('touch');
const STICK_R = 60;

function stickHome() {
  stickEl.style.left = '';
  stickEl.style.top = '';
  knobEl.style.transform = '';
  stickEl.classList.remove('active');
}

window.addEventListener('touchstart', (e) => {
  if (!input.touch) {
    input.touch = true;
    document.body.classList.add('touch');
  }
  if (!input.enabled || touchEl.classList.contains('hidden')) return;
  for (const t of e.changedTouches) {
    if (t.target.closest && t.target.closest('button')) continue;
    if (T.stickId === null && t.clientX < window.innerWidth * 0.55) {
      T.stickId = t.identifier;
      T.sx = t.clientX;
      T.sy = t.clientY;
      T.x = 0;
      T.y = 0;
      stickEl.style.left = `${t.clientX}px`;
      stickEl.style.top = `${t.clientY}px`;
      stickEl.classList.add('active');
    } else if (t.clientX >= window.innerWidth * 0.55) {
      // tapping the right side empty area also blasts
      T.blast = true;
      T.blastTouch = t.identifier;
    }
  }
}, { passive: true });

window.addEventListener('touchmove', (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === T.stickId) {
      let dx = t.clientX - T.sx;
      let dy = t.clientY - T.sy;
      const d = Math.hypot(dx, dy);
      if (d > STICK_R) {
        // drag the stick along so it never "sticks"
        T.sx += (dx / d) * (d - STICK_R);
        T.sy += (dy / d) * (d - STICK_R);
        stickEl.style.left = `${T.sx}px`;
        stickEl.style.top = `${T.sy}px`;
        dx = t.clientX - T.sx;
        dy = t.clientY - T.sy;
      }
      T.x = dx / STICK_R;
      T.y = -dy / STICK_R;
      knobEl.style.transform = `translate(${dx}px, ${dy}px)`;
    }
  }
}, { passive: true });

function endTouch(e) {
  for (const t of e.changedTouches) {
    if (t.identifier === T.stickId) {
      T.stickId = null;
      T.x = 0;
      T.y = 0;
      stickHome();
    }
    if (t.identifier === T.blastTouch) {
      T.blast = false;
      T.blastTouch = null;
    }
  }
}
window.addEventListener('touchend', endTouch);
window.addEventListener('touchcancel', endTouch);

function holdButton(id, onDown, onUp) {
  const el = document.getElementById(id);
  const down = (e) => {
    e.preventDefault();
    el.classList.add('down');
    onDown();
  };
  const up = (e) => {
    e && e.preventDefault();
    el.classList.remove('down');
    onUp && onUp();
  };
  el.addEventListener('touchstart', down, { passive: false });
  el.addEventListener('touchend', up);
  el.addEventListener('touchcancel', up);
  el.addEventListener('mousedown', down);
  el.addEventListener('mouseup', up);
  el.addEventListener('mouseleave', () => el.classList.remove('down'));
}
holdButton('t-blast', () => { T.blastBtn = true; }, () => { T.blastBtn = false; });
holdButton('t-shield', () => { T.shield = true; });
holdButton('t-super', () => { T.super = true; });

// ---------- gamepads ----------
const padPrev = [{}, {}];
function readPad(i) {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const gp = pads && pads[i];
  if (!gp) return null;
  const b = (n) => !!(gp.buttons[n] && gp.buttons[n].pressed);
  let x = gp.axes[0] || 0;
  let y = -(gp.axes[1] || 0);
  if (Math.abs(x) < 0.18) x = 0;
  if (Math.abs(y) < 0.18) y = 0;
  if (b(14)) x = -1;
  if (b(15)) x = 1;
  if (b(12)) y = 1;
  if (b(13)) y = -1;
  const now = { a: b(0) || b(7), s: b(1) || b(2) || b(6), u: b(3) || b(5) || b(4), start: b(9) };
  const prev = padPrev[i];
  const res = { x, y, attack: now.a, shield: now.s && !prev.s, super: now.u && !prev.u, start: now.start && !prev.start };
  padPrev[i] = now;
  return res;
}

function clampLen(p) {
  const l = Math.hypot(p.x, p.y);
  if (l > 1) { p.x /= l; p.y /= l; }
}

export function updateInput() {
  const [a, b] = input.p;
  const two = input.p2Joined;
  // player 1: WASD (+ arrows when alone)
  a.x = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
  a.y = (k('KeyW') ? 1 : 0) - (k('KeyS') ? 1 : 0);
  if (!two) {
    a.x += (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0);
    a.y += (k('ArrowUp') ? 1 : 0) - (k('ArrowDown') ? 1 : 0);
  }
  a.attack = k('Space') || (!two && (k('KeyJ') || k('KeyF')));
  a.shield = once('KeyE') || once('ShiftLeft') || (!two && (once('ShiftRight') || once('KeyK')));
  a.super = once('KeyQ') || (!two && (once('Slash') || once('KeyL')));
  // player 2: arrows + Enter / Right Shift / Slash
  b.x = (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0);
  b.y = (k('ArrowUp') ? 1 : 0) - (k('ArrowDown') ? 1 : 0);
  b.attack = k('Enter') || k('Period');
  b.shield = once('ShiftRight') || once('Comma');
  b.super = once('Slash');

  // touch -> player 1
  if (input.touch) {
    if (T.stickId !== null) { a.x += T.x; a.y += T.y; }
    a.attack = a.attack || T.blast || T.blastBtn;
    a.shield = a.shield || T.shield;
    a.super = a.super || T.super;
    T.shield = false;
    T.super = false;
  }

  // gamepads
  const g0 = readPad(0);
  if (g0) {
    a.x += g0.x; a.y += g0.y;
    a.attack = a.attack || g0.attack;
    a.shield = a.shield || g0.shield;
    a.super = a.super || g0.super;
    if (g0.start) input.onPause && input.onPause();
  }
  const g1 = readPad(1);
  if (g1) {
    if (!input.p2Joined && (g1.attack || g1.start) && input.enabled && input.onJoin) {
      if (input.onJoin()) input.p2Joined = true;
    }
    if (input.p2Joined) {
      b.x += g1.x; b.y += g1.y;
      b.attack = b.attack || g1.attack;
      b.shield = b.shield || g1.shield;
      b.super = b.super || g1.super;
    }
  }
  clampLen(a);
  clampLen(b);
  pressedOnce.clear();
}

export function resetTouch() {
  T.stickId = null;
  T.x = T.y = 0;
  T.blast = T.blastBtn = false;
  stickHome();
}
