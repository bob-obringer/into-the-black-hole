import { SHIELD_COOLDOWN } from './hero.js';

const $ = (id) => document.getElementById(id);
const el = {
  hud: $('hud'),
  gems: $('gem-count'),
  gemPill: $('gem-pill'),
  superPill: $('super-pill'),
  superFill: $('super-fill'),
  trip: $('trip'),
  tripFill: $('trip-fill'),
  tripHero: $('trip-hero'),
  boss: $('boss'),
  bossEmoji: $('boss-emoji'),
  bossFill: $('boss-fill'),
  touch: $('touch'),
  tSuper: $('t-super'),
  tShieldCd: $('t-shield-cd'),
  stars: $('stars'),
  starsCount: $('stars-count'),
  keys: $('keys-help'),
  bossname: $('bossname'),
  bnEmoji: $('bn-emoji'),
  bnName: $('bn-name'),
  flash: $('flash'),
};

let lastGems = -1;
let bossHitTimer = 0;
let keysTimer = 0;

export const hud = {
  show(v) {
    el.hud.classList.toggle('hidden', !v);
  },
  showTouch(v) {
    el.touch.classList.toggle('hidden', !v);
  },
  setGems(n) {
    if (n === lastGems) return;
    if (n > lastGems && lastGems >= 0) {
      el.gemPill.classList.remove('bump');
      void el.gemPill.offsetWidth;
      el.gemPill.classList.add('bump');
    }
    lastGems = n;
    el.gems.textContent = n;
  },
  setSuper(f) {
    el.superFill.style.width = `${Math.round(f * 100)}%`;
    const ready = f >= 1;
    el.superPill.classList.toggle('ready', ready);
    el.tSuper.classList.toggle('ready', ready);
  },
  setShieldCd(cd) {
    el.tShieldCd.style.height = `${Math.round((cd / SHIELD_COOLDOWN) * 100)}%`;
  },
  trip(v, f = 0) {
    el.trip.classList.toggle('hidden', !v);
    if (v) {
      el.tripFill.style.width = `${f * 100}%`;
      el.tripHero.style.left = `${f * 100}%`;
    }
  },
  boss(v, emoji, f = 1) {
    el.boss.classList.toggle('hidden', !v);
    if (v) {
      el.bossEmoji.textContent = emoji;
      el.bossFill.style.width = `${Math.max(0, f) * 100}%`;
    }
  },
  bossHit() {
    el.boss.classList.add('hit');
    clearTimeout(bossHitTimer);
    bossHitTimer = setTimeout(() => el.boss.classList.remove('hit'), 120);
  },
  stars(v, n = 0) {
    el.stars.classList.toggle('hidden', !v);
    el.starsCount.textContent = n;
  },
  keysHelp(ms = 9000) {
    el.keys.classList.remove('hidden');
    clearTimeout(keysTimer);
    keysTimer = setTimeout(() => el.keys.classList.add('hidden'), ms);
  },
  hideKeys() {
    el.keys.classList.add('hidden');
  },
  bossName(emoji, name) {
    el.bnEmoji.textContent = emoji;
    el.bnName.textContent = name;
    el.bossname.classList.remove('hidden');
    el.bossname.style.animation = 'none';
    void el.bossname.offsetWidth;
    el.bossname.style.animation = '';
    setTimeout(() => el.bossname.classList.add('hidden'), 3300);
  },
  flash(opacity) {
    el.flash.style.opacity = opacity;
  },
};
