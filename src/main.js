import * as THREE from 'three';
import { U, damp, lerp, clamp, rand, TAU } from './core.js';
import { createRenderer } from './render.js';
import { initTextures, Particles, Shockwaves, glowSprite, TEX } from './fx.js';
import { createSky } from './sky.js';
import { createBlackHole } from './blackhole.js';
import { buildConstellation, constellationSVG } from './constellations.js';
import { HeroShots } from './hero.js';
import { Gems } from './items.js';
import { Team } from './team.js';
import { Chapter1 } from './chapter1.js';
import { Arena } from './arena.js';
import { BOSS_INFO } from './bosses.js';
import { input, updateInput, resetTouch } from './input.js';
import { hud } from './hud.js';
import { say, hideCaption, unlockSpeech } from './voice.js';
import { initAudio, playMusic, sfx, isMuted, setMuted } from './audio.js';

const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- setup
initTextures();
const R = createRenderer($('app'));
const G = {
  scene: R.scene,
  camera: R.camera,
  lens: R.lens,
};
G.sky = createSky(R.renderer, R.scene);
G.blackhole = createBlackHole();
R.scene.add(G.blackhole.group);
G.particles = new Particles(6000);
R.scene.add(G.particles.points);
G.shocks = new Shockwaves(R.scene);
G.gems = new Gems(R.scene, G.particles);
G.shots = new HeroShots(R.scene, G.particles);
G.team = new Team(G);
G.gems.onCollect = () => G.team.addGem();

// ---------------------------------------------------------------- save data
const SAVE_KEY = 'itbh-save';
function loadSave() {
  try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch (e) { return null; }
}
function writeSave(data) {
  try { if (data) localStorage.setItem(SAVE_KEY, JSON.stringify(data)); else localStorage.removeItem(SAVE_KEY); } catch (e) { /* ignore */ }
}
let kind = 'lion';
try { kind = localStorage.getItem('itbh-kind') || 'lion'; } catch (e) { /* ignore */ }

// ---------------------------------------------------------------- title scene
const title = new THREE.Group();
R.scene.add(title);
const tLion = buildConstellation('lion');
const tCoy = buildConstellation('coyote');
title.add(tLion.root, tCoy.root);
tLion.root.position.set(-2.9, -0.3, 0);
tCoy.root.position.set(2.9, -0.3, 0);
const titleGlow = glowSprite(new THREE.Color(0.8, 0.6, 1), 14, 0.12);
title.add(titleGlow);

$('art-lion').innerHTML = constellationSVG('lion');
$('art-coyote').innerHTML = constellationSVG('coyote');

function selectKind(k, speak) {
  kind = k;
  try { localStorage.setItem('itbh-kind', k); } catch (e) { /* ignore */ }
  $('pick-lion').classList.toggle('on', k === 'lion');
  $('pick-coyote').classList.toggle('on', k === 'coyote');
  if (speak) {
    initAudio();
    sfx.chime();
    say(k === 'lion' ? 'You are the Lion! Coyote is your buddy.' : 'You are the Coyote! Lion is your buddy.', k === 'lion' ? '🦁' : '🐺');
  }
}
selectKind(kind, false);
$('pick-lion').addEventListener('click', () => selectKind('lion', true));
$('pick-coyote').addEventListener('click', () => selectKind('coyote', true));

function refreshContinue() {
  const s = loadSave();
  const b = $('btn-continue');
  if (s && s.stage >= 0 && s.stage < 3) {
    b.textContent = `▶ ${BOSS_INFO[s.stage].emoji}`;
    b.classList.remove('hidden');
  } else b.classList.add('hidden');
}
refreshContinue();

// ---------------------------------------------------------------- game state
let state = 'title';
let stateT = 0;
let paused = false;
let ch1 = null;
let arena = null;
let bossIndex = 0;
let newStar = null;

function showGameUI(v) {
  hud.show(v);
  hud.showTouch(v && input.touch);
}

function startGame(stage) {
  initAudio();
  unlockSpeech();
  $('title').classList.add('hidden');
  $('victory').classList.add('hidden');
  title.visible = false;
  resetTouch();
  G.team.setup(kind);
  const save = loadSave();
  G.team.gems = stage > 0 && save ? save.gems || 0 : 0;
  G.team.meter = stage > 0 ? 0.6 : 0;
  showGameUI(true);
  hud.p2Hint(input.keyboard && !input.p2Joined);
  if (stage === 0) {
    ch1 = new Chapter1(G);
    ch1.start();
    state = 'ch1';
  } else {
    beginArena(stage - 1);
  }
}

function beginArena(i) {
  if (!arena) arena = new Arena(G);
  bossIndex = i;
  arena.startBoss(i);
  state = 'arena';
  writeSave({ stage: i, gems: G.team.gems });
}

function goTitle() {
  paused = false;
  $('pause').classList.add('hidden');
  $('victory').classList.add('hidden');
  if (ch1) { ch1.dispose(); ch1 = null; }
  if (arena) { arena.dispose(); arena = null; }
  if (newStar) { R.scene.remove(newStar); newStar = null; }
  G.particles.clear();
  G.shocks.clear();
  G.shots.clear();
  G.gems.clear();
  if (G.team.p1) { G.team.p1.dispose(); G.team.p2.dispose(); G.team.p1 = null; }
  if (G.team.beast) G.team.beast.root.visible = false;
  showGameUI(false);
  hud.hideKeys();
  hideCaption();
  title.visible = true;
  G.sky.setInside(0);
  G.sky.setTint(new THREE.Color(1, 1, 1));
  G.sky.showTravel(true);
  G.sky.setBright(1);
  G.blackhole.group.visible = true;
  G.blackhole.setBright(1);
  $('title').classList.remove('hidden');
  refreshContinue();
  state = 'title';
  playMusic('calm');
  hud.flash(0);
}

$('btn-play').addEventListener('click', () => startGame(0));
$('btn-continue').addEventListener('click', () => {
  const s = loadSave();
  startGame(s ? s.stage + 1 : 0);
});
$('btn-again').addEventListener('click', goTitle);
$('btn-resume').addEventListener('click', () => setPaused(false));
$('btn-home').addEventListener('click', goTitle);
$('btn-pause').addEventListener('click', () => setPaused(!paused));
const soundBtn = $('btn-sound');
soundBtn.textContent = isMuted() ? '🔇' : '🔊';
soundBtn.addEventListener('click', () => {
  initAudio();
  setMuted(!isMuted());
  soundBtn.textContent = isMuted() ? '🔇' : '🔊';
  if (isMuted()) hideCaption();
});

function setPaused(p) {
  if (state === 'title' || state === 'victory') return;
  paused = p;
  $('pause').classList.toggle('hidden', !p);
  if (p) { window.speechSynthesis && window.speechSynthesis.cancel(); hud.keysHelp(60000); } else hud.hideKeys();
}
input.onPause = () => setPaused(!paused);
input.onJoin = () => {
  if (paused || !(state === 'ch1' || state === 'arena') || !G.team.p2) return false;
  G.team.p2.isAI = false;
  hud.p2Hint(false);
  const k2 = G.team.p2.kind === 'lion' ? '🦁' : '🐺';
  say(`Player two is the ${G.team.p2.kind === 'lion' ? 'Lion' : 'Coyote'}! Arrow keys to fly, Enter to blast!`, k2);
  sfx.chime();
  return true;
};

window.addEventListener('keydown', (e) => {
  if (state === 'title' && (e.code === 'Space' || e.code === 'Enter') && !e.repeat) {
    e.preventDefault();
    startGame(0);
  }
  if (state === 'title' && (e.code === 'ArrowLeft' || e.code === 'KeyA')) selectKind('lion', true);
  if (state === 'title' && (e.code === 'ArrowRight' || e.code === 'KeyD')) selectKind('coyote', true);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (state === 'ch1' || state === 'arena')) setPaused(true);
});

// ---------------------------------------------------------------- per-state updates
const bhDirTitle = new THREE.Vector3(0.05, 0.16, -1).normalize();

function updateTitle(dt) {
  const t = U.time.value;
  const cam = G.camera;
  cam.position.set(Math.sin(t * 0.1) * 1.2, 0.8 + Math.sin(t * 0.13) * 0.3, 10);
  cam.fov = damp(cam.fov, 55, 2, dt);
  cam.updateProjectionMatrix();
  cam.lookAt(0, 0.6, 0);
  const sel = kind === 'lion' ? tLion : tCoy;
  for (const c of [tLion, tCoy]) {
    const on = c === sel;
    const s = damp(c.root.scale.x, on ? 1.35 : 1.0, 6, dt);
    c.setScale(s);
    c.setBright(on ? 1.0 : 0.55);
    c.animate(dt, 0.6);
  }
  // they gallop toward each other, a little turned toward us
  tLion.root.rotation.set(0, -0.55 + Math.sin(t * 0.5) * 0.08, 0);
  tCoy.root.rotation.set(0, Math.PI + 0.55 + Math.sin(t * 0.5 + 1) * 0.08, 0);
  const aspect = window.innerWidth / window.innerHeight;
  const sx = clamp(2.6 + aspect * 1.6, 3.6, 6.2);
  tLion.root.position.set(-sx, -2.9 + Math.sin(t * 1.3) * 0.15, 0);
  tCoy.root.position.set(sx, -2.9 + Math.sin(t * 1.3 + 1.5) * 0.15, 0);
  titleGlow.position.set(0, 0, -2);
  const bh = G.blackhole;
  bh.group.position.copy(cam.position).addScaledVector(bhDirTitle, 900);
  bh.group.scale.setScalar(48);
  G.lens.worldPos.copy(bh.group.position);
  G.lens.worldRadius = 48;
  G.lens.strength = 0.6;
  if (Math.random() < 0.3) {
    const c = new THREE.Color().setHSL(Math.random(), 0.8, 0.7);
    G.particles.emit(rand(-12, 12), rand(-6, 6), rand(-6, 2), rand(-0.5, 0.5), rand(0.2, 0.8), 0, c, rand(0.1, 0.3), 3, 0.2);
  }
}

function updateHud() {
  const team = G.team;
  if (!team.p1) return;
  hud.setGems(team.gems);
  hud.setSuper(team.meter);
  hud.setShieldCd(team.p1.shieldCd);
}

function updateWarp(dt) {
  stateT += dt;
  const t = stateT;
  const cam = G.camera;
  const { p1, p2 } = G.team;
  const sp = lerp(40, 380, Math.min(1, t / 2.4) ** 2);
  ch1.d += sp * dt;
  ch1.rigZ = -ch1.d;
  for (const h of [p1, p2]) {
    h.pos.x = damp(h.pos.x, h === p1 ? -1.5 : 1.5, 2, dt);
    h.pos.y = damp(h.pos.y, 0, 2, dt);
    h.pos.z = ch1.rigZ;
    h.roll += dt * (1 + t * 2);
    h.update(dt, 1);
  }
  cam.position.set(0, 2.2, ch1.rigZ + 10);
  cam.lookAt(0, 0.4, ch1.rigZ - 30);
  cam.rotation.z += t * t * 0.6;
  cam.fov = lerp(62, 125, Math.min(1, t / 2.6));
  cam.updateProjectionMatrix();
  const bh = G.blackhole;
  const D = lerp(230, 40, Math.min(1, t / 2.5));
  bh.group.position.copy(cam.position).addScaledVector(ch1.bhDir, D);
  G.lens.worldPos.copy(bh.group.position);
  G.lens.strength = Math.min(1, 0.8 + t * 0.2);
  // rainbow streaks
  for (let i = 0; i < 12; i++) {
    const a = rand(TAU);
    const r = rand(4, 20);
    const c = new THREE.Color().setHSL(Math.random(), 1, 0.65);
    G.particles.emit(Math.cos(a) * r, Math.sin(a) * r, ch1.rigZ - rand(30, 120), 0, 0, sp * 0.9, c, rand(0.4, 1.0), 0.5, 0);
  }
  hud.flash(clamp((t - 2.2) / 0.6, 0, 1));
  if (t > 2.9 && ch1) {
    ch1.dispose();
    ch1 = null;
    G.particles.clear();
    beginArena(0);
    state = 'arenaIn';
    stateT = 0;
  }
}

function updateFadeIn(dt, next) {
  stateT += dt;
  hud.flash(clamp(1 - stateT / 1.0, 0, 1));
  arena.update(dt);
  if (stateT > 1.0) state = next;
}

function updateDive(dt) {
  // between bosses: whoosh deeper into the hole
  stateT += dt;
  arena.update(dt);
  hud.flash(clamp((stateT - 0.6) / 0.8, 0, 1));
  if (stateT > 1.5) {
    beginArena(bossIndex + 1);
    state = 'arenaIn';
    stateT = 0;
  }
}

function updateOutro(dt) {
  stateT += dt;
  const t = stateT;
  arena.update(dt);
  const { p1, p2 } = G.team;
  // a brand-new star is born where the monster was
  if (!newStar) {
    newStar = new THREE.Group();
    const core = glowSprite(new THREE.Color(1.3, 1.1, 0.8), 1, 0.9, TEX.flare);
    const halo = glowSprite(new THREE.Color(1.0, 0.6, 1.2), 1, 0.3);
    newStar.add(core, halo);
    newStar.userData = { core, halo };
    newStar.position.set(0, 10, 0);
    R.scene.add(newStar);
    playMusic('win');
    sfx.win();
    say('You did it! Lion and Coyote turned the black hole into a brand new star!', '🌟');
    writeSave(null);
  }
  const k = clamp(t / 5, 0, 1);
  newStar.userData.core.scale.setScalar(3 + k * 9 + Math.sin(t * 3) * 0.6);
  newStar.userData.halo.scale.setScalar(6 + k * 22);
  G.sky.setInside(1 - k);
  G.sky.setTint(new THREE.Color(1, 1, 1).lerp(new THREE.Color(1.2, 1.1, 1.3), k));
  arena.floorMat.uniforms.uBright.value = 1 - k * 0.7;
  if (Math.random() < 0.5) G.particles.burst(newStar.position, { count: 3, speed: 20, size: 0.6, life: 1.4 });
  // heroes do happy loops
  for (const [h, ph] of [[p1, 0], [p2, Math.PI]]) {
    const a = t * 0.9 + ph;
    h.pos.x = damp(h.pos.x, Math.cos(a) * 18, 2, dt);
    h.pos.z = damp(h.pos.z, Math.sin(a) * 18, 2, dt);
    h.pos.y = damp(h.pos.y, 5 + Math.sin(t * 2 + ph) * 2, 2, dt);
    h.dir.set(-Math.sin(a), 0, Math.cos(a));
  }
  if (t > 8 && state !== 'victory') {
    state = 'victory';
    $('v-gems').textContent = G.team.gems;
    $('victory').classList.remove('hidden');
    showGameUI(false);
  }
}

// ---------------------------------------------------------------- main loop
let last = performance.now();
let firstFrame = true;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!paused) {
    U.time.value += dt;
    updateInput();
    if (state === 'title') updateTitle(dt);
    else if (state === 'ch1') {
      if (ch1.update(dt)) {
        state = 'warp';
        stateT = 0;
        sfx.whoosh(2.8);
        say('Hold on tight! Here we go... into the black hole!', '🌀');
        hud.keysHelp(1);
      }
    } else if (state === 'warp') updateWarp(dt);
    else if (state === 'arenaIn') updateFadeIn(dt, 'arena');
    else if (state === 'arena') {
      const r = arena.update(dt);
      if (r === 'next') { state = 'dive'; stateT = 0; sfx.whoosh(1.6); }
      else if (r === 'won') { state = 'outro'; stateT = 0; }
    } else if (state === 'dive') updateDive(dt);
    else if (state === 'outro' || state === 'victory') updateOutro(dt);
    G.particles.update(dt);
    G.shocks.update(dt);
    updateHud();
    hud.showTouch(input.touch && (state === 'ch1' || state === 'arena' || state === 'arenaIn'));
  }
  const spin = state === 'title' || state === 'ch1' || state === 'warp' ? 0.0 : 0.05;
  G.sky.update(dt, G.camera, spin);
  G.blackhole.update(G.camera);
  R.render();
  if (firstFrame) {
    firstFrame = false;
    $('loading').classList.add('hidden');
  }
}
playMusic('calm');
requestAnimationFrame(frame);

// first tap anywhere wakes audio (needed on iPad)
window.addEventListener('pointerdown', () => initAudio(), { once: true });

// handy for testing in the console
window.__game = { G, startGame, goTitle, get state() { return state; }, get arena() { return arena; }, get ch1() { return ch1; } };
