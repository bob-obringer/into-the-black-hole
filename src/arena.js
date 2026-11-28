import * as THREE from 'three';
import { U, GLSL_PAL, rand, clamp, damp, TAU } from './core.js';
import { BOSS_INFO, FINAL, makeBoss } from './boss-list.js';
import { WARN_TEX } from './bosses.js';
import { monsterMat, cone, GEO, beamMat, BEAM_GEO, placeBeam, basicGlow, distToSegment } from './monsters.js';
import { glowSprite, emojiSprite, TEX } from './fx.js';
import { sfx, playMusic } from './audio.js';
import { say } from './voice.js';
import { input } from './input.js';
import { hud } from './hud.js';

export const ARENA_R = 44;
const HERO_Y = 3;
const PORTAL_R = 22;

const FLOOR_FRAG = /* glsl */ `
uniform float uTime; uniform float uHue; uniform float uBright;
varying vec3 vW;
${GLSL_PAL}
void main(){
  vec2 p = vW.xz;
  float r = length(p);
  float a = atan(p.y, p.x);
  float lr = log(r + 2.0);
  float arms = pow(0.5 + 0.5 * sin(a * 3.0 - lr * 7.0 + uTime * 0.7), 3.0);
  float fine = 0.5 + 0.5 * sin(a * 11.0 - lr * 21.0 + uTime * 1.5);
  vec3 c = pal(lr * 0.45 - uTime * 0.04 + a * 0.159 + uHue);
  float fade = smoothstep(320.0, 70.0, r);
  vec3 col = c * c * (arms * 0.75 + fine * arms * 0.35) * fade * 0.3;
  col += pal(a * 0.159 + uTime * 0.1) * exp(-pow((r - 46.0) * 0.5, 2.0)) * 0.4;
  col += vec3(0.5, 0.4, 1.0) * pow(0.5 + 0.5 * cos(r * 0.8), 30.0) * smoothstep(50.0, 10.0, r) * 0.12;
  col *= smoothstep(0.0, 14.0, r) * 0.8 + 0.2;
  gl_FragColor = vec4(col * uBright, 1.0);
}`;

const WORLD_VERT = /* glsl */ `varying vec3 vW; varying vec2 vUv; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

// expanding ring wave: a band on the hero plane plus a short glowing wall, with gaps you can fly through
const RING_COMMON = /* glsl */ `
uniform vec2 uC; uniform float uR; uniform float uW; uniform vec3 uColor; uniform float uOpacity; uniform vec2 uGaps[3]; uniform float uTime;
varying vec3 vW; varying vec2 vUv;
float gapMask(float a){
  float k = 1.0;
  for (int i = 0; i < 3; i++) {
    if (uGaps[i].y > 0.0) {
      float df = abs(mod(a - uGaps[i].x + 3.14159265, 6.2831853) - 3.14159265);
      k *= smoothstep(uGaps[i].y - 0.05, uGaps[i].y + 0.05, df);
    }
  }
  return k;
}`;
const RING_FRAG = /* glsl */ `${RING_COMMON}
void main(){
  vec2 p = vW.xz - uC; float d = length(p); float a = atan(p.y, p.x);
  float band = exp(-pow((d - uR) / uW, 2.0));
  float crackle = 0.7 + 0.3 * sin(a * 60.0 + uTime * 25.0);
  gl_FragColor = vec4(uColor * band * gapMask(a) * crackle * uOpacity * 1.4, 1.0);
}`;
const WALL_FRAG = /* glsl */ `${RING_COMMON}
void main(){
  vec2 p = vW.xz - uC; float a = atan(p.y, p.x);
  float v = pow(1.0 - vUv.y, 1.4) * 0.8 + exp(-vUv.y * 12.0) * 0.6;
  float crackle = 0.6 + 0.4 * sin(a * 40.0 - uTime * 18.0 + vUv.y * 10.0);
  gl_FragColor = vec4(uColor * v * gapMask(a) * crackle * uOpacity, 1.0);
}`;
const DISC_FRAG = /* glsl */ `
uniform float uProg; uniform vec3 uColor; uniform float uTime;
varying vec2 vUv;
void main(){
  vec2 p = vUv * 2.0 - 1.0; float d = length(p);
  if (d > 1.0) discard;
  float edge = smoothstep(0.84, 0.92, d);
  float fill = step(d, uProg) * 0.32 + 0.08;
  float pulse = 0.75 + 0.25 * sin(uTime * 16.0);
  gl_FragColor = vec4(uColor, (edge * 0.9 + fill) * pulse);
}`;
const PORTAL_FRAG = /* glsl */ `
uniform float uTime; uniform float uHue; uniform float uOn; uniform float uGold;
varying vec2 vUv;
${GLSL_PAL}
void main(){
  vec2 p = vUv * 2.0 - 1.0; float r = length(p); float a = atan(p.y, p.x);
  float sw = 0.5 + 0.5 * sin(a * 3.0 + r * 10.0 - uTime * 4.0);
  vec3 c = mix(pal(uHue + r * 0.35 + uTime * 0.05), vec3(1.4, 1.05, 0.4), uGold * 0.6);
  float v = (0.25 + 0.75 * sw) * smoothstep(1.0, 0.55, r) * (0.35 + 0.65 * uOn);
  gl_FragColor = vec4(c * v * 0.22, 1.0);
}`;

// ---------------- enemy projectile looks ----------------
let INK_MAT = null;
let ROCK_MAT = null;
const ROCK_GEO = new THREE.IcosahedronGeometry(1, 1);
function makeProjectile(kind) {
  const flare = (c, s, r, trail) => ({ obj: glowSprite(c, s, 1, TEX.flare), r, trail });
  switch (kind) {
    case 'comet': return flare(new THREE.Color(1.8, 0.7, 1.2), 3.0, 1.0, new THREE.Color(1, 0.5, 0.9));
    case 'fire': return flare(new THREE.Color(2.0, 0.7, 0.15), 2.6, 0.9, new THREE.Color(1, 0.4, 0.05));
    case 'laser': {
      const g = new THREE.Group();
      const s = glowSprite(new THREE.Color(2.4, 0.2, 0.2), 1.6, 1, TEX.flare);
      g.add(s);
      return { obj: g, r: 0.7, trail: new THREE.Color(1, 0.15, 0.15) };
    }
    case 'zap': return flare(new THREE.Color(0.6, 1.6, 2.2), 2.6, 0.9, new THREE.Color(0.4, 1.0, 1.6));
    case 'shard': {
      const g = new THREE.Group();
      const m = new THREE.Mesh(GEO.SPHERE_LO, basicGlow(new THREE.Color(0.6, 1.6, 2.0)));
      m.scale.set(0.45, 0.45, 1.2);
      g.add(m, glowSprite(new THREE.Color(0.5, 1.2, 1.8), 2.4, 0.6));
      return { obj: g, r: 0.85, trail: new THREE.Color(0.5, 1.2, 1.6), orient: true };
    }
    case 'web': {
      const g = new THREE.Group();
      const m = new THREE.Mesh(GEO.SPHERE_LO, basicGlow(new THREE.Color(1.3, 1.3, 1.4)));
      m.scale.setScalar(0.7);
      g.add(m, glowSprite(new THREE.Color(1, 1, 1.1), 3.4, 0.5, TEX.ring));
      return { obj: g, r: 1.25, trail: new THREE.Color(0.9, 0.9, 1.0) };
    }
    case 'rock': {
      if (!ROCK_MAT) ROCK_MAT = monsterMat(new THREE.Color(1.1, 0.4, 0.12), new THREE.Color(1.9, 0.6, 0.1), { veinAmt: 1.7, base: new THREE.Color(0.035, 0.02, 0.015) });
      const g = new THREE.Group();
      const m = new THREE.Mesh(ROCK_GEO, ROCK_MAT);
      m.scale.setScalar(1.5);
      g.add(m, glowSprite(new THREE.Color(1.5, 0.5, 0.1), 4.5, 0.4));
      return { obj: g, r: 1.6, trail: new THREE.Color(1, 0.4, 0.1), spin: true };
    }
    case 'torpedo': {
      const g = new THREE.Group();
      const m = new THREE.Mesh(GEO.SPHERE_LO, basicGlow(new THREE.Color(0.35, 0.38, 0.45)));
      m.scale.set(0.45, 0.45, 1.3);
      const tip = new THREE.Mesh(GEO.SPHERE_LO, basicGlow(new THREE.Color(2.5, 0.2, 0.2)));
      tip.scale.setScalar(0.3);
      tip.position.z = 1.1;
      g.add(m, tip, glowSprite(new THREE.Color(2, 0.3, 0.3), 2.4, 0.5));
      return { obj: g, r: 1.0, trail: new THREE.Color(1, 0.6, 0.3), orient: true };
    }
    case 'ink': {
      const g = new THREE.Group();
      const m = new THREE.Mesh(GEO.SPHERE_LO, INK_MAT);
      m.scale.setScalar(1.15);
      g.add(m, glowSprite(new THREE.Color(1.0, 0.3, 1.2), 3.6, 0.5));
      return { obj: g, r: 1.2, trail: new THREE.Color(0.6, 0.2, 0.8) };
    }
    default: return flare(new THREE.Color(2.0, 0.4, 0.5), 2.4, 0.85, new THREE.Color(1, 0.3, 0.4));
  }
}

// ---------------- minions ----------------
let WISP_MAT = null;
function makeWisp() {
  if (!WISP_MAT) WISP_MAT = monsterMat(new THREE.Color(0.9, 0.3, 1.6), new THREE.Color(1.5, 0.3, 0.6), { veinAmt: 0.8 });
  const g = new THREE.Group();
  g.add(new THREE.Mesh(GEO.SPHERE_LO, WISP_MAT));
  for (let i = 0; i < 8; i++) {
    const y = 1 - (i + 0.5) / 8 * 2;
    const rr = Math.sqrt(1 - y * y);
    const a = i * 2.4;
    const d = new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
    if (d.z > 0.6) continue;
    const s = cone(0.25, 0.9, WISP_MAT);
    s.position.copy(d).multiplyScalar(0.8);
    s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
    g.add(s);
  }
  const eyeMat = basicGlow(new THREE.Color(2.4, 0.6, 0.2));
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(GEO.SPHERE_LO, eyeMat);
    e.scale.set(0.2, 0.13, 0.1);
    e.position.set(s * 0.33, 0.15, 0.92);
    e.rotation.z = -s * 0.4;
    g.add(e);
  }
  return g;
}
function makeGhost() {
  const g = new THREE.Group();
  const pale = basicGlow(new THREE.Color(0.55, 0.75, 1.05));
  const b = new THREE.Mesh(GEO.SPHERE_LO, pale);
  b.scale.set(0.9, 1.05, 0.9);
  g.add(b);
  const t = cone(0.75, 1.3, pale);
  t.rotation.x = Math.PI;
  t.position.y = -0.4;
  g.add(t);
  const black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(GEO.SPHERE_LO, black);
    e.scale.set(0.17, 0.26, 0.1);
    e.position.set(s * 0.3, 0.25, 0.82);
    g.add(e);
  }
  const m = new THREE.Mesh(GEO.SPHERE_LO, black);
  m.scale.set(0.2, 0.15, 0.1);
  m.position.set(0, -0.2, 0.86);
  g.add(m, glowSprite(new THREE.Color(0.4, 0.6, 1.0), 3.5, 0.35));
  return g;
}

function inGap(a, gaps) {
  for (const [g, half] of gaps) {
    const d = Math.abs((((a - g + Math.PI) % TAU) + TAU) % TAU - Math.PI);
    if (d < half) return true;
  }
  return false;
}

export class Arena {
  constructor(G) {
    this.G = G;
    this.group = new THREE.Group();
    G.scene.add(this.group);
    if (!INK_MAT) INK_MAT = monsterMat(new THREE.Color(1.4, 0.3, 1.5), new THREE.Color(0.4, 0.2, 1.0), { veinAmt: 0.5 });
    this.enemyShots = [];
    this.minions = [];
    this.rings = [];
    this.strikes = [];
    this.flashes = [];
    this.warns = new Set();
    this.boss = null;
    this.bossIndex = 0;
    this.mode = 'map';
    this.state = 'fight';
    this.stateT = 0;
    this.camPos = new THREE.Vector3(0, 10, 50);
    this.camLook = new THREE.Vector3();
    this.shakeAmt = 0;
    this.time = 0;
    this.ouchT = 0;
    this.said = new Set();
    this.beaten = [];
    this.portals = [];
    this.mapGroup = null;
    this.buildEnv();
    this.beam = new THREE.Mesh(BEAM_GEO, beamMat(null));
    this.beam.visible = false;
    this.group.add(this.beam);
    this.beamGlow = glowSprite(new THREE.Color(1, 0.9, 1), 8, 0, TEX.flare);
    this.group.add(this.beamGlow);
    // tap a portal on the map to fly into it
    this.ray = new THREE.Raycaster();
    this.onTap = (e) => {
      if (this.mode !== 'map' || !this.mapGroup) return;
      const ndc = new THREE.Vector2((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
      this.ray.setFromCamera(ndc, G.camera);
      const hits = this.ray.intersectObjects(this.portals.map((p) => p.hit), false);
      if (hits.length) {
        const p = hits[0].object.userData.portal;
        if (p.open) { this.autoTarget = p; sfx.chime(); } else this.lockedHint();
      }
    };
    G.renderer.domElement.addEventListener('pointerdown', this.onTap);
  }

  buildEnv() {
    const floorMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uHue: { value: 0 }, uBright: { value: 1 } },
      vertexShader: WORLD_VERT,
      fragmentShader: FLOOR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(330, 96), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -7;
    this.group.add(floor);
    this.floorMat = floorMat;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R + 2.5, 0.12, 8, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.0, 1.6), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = HERO_Y - 1.5;
    this.group.add(ring);
    this.pillars = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const sp = glowSprite(new THREE.Color().setHSL(i / 24, 1, 0.6), 1, 0.35);
      sp.scale.set(1.6, 22, 1);
      sp.position.set(Math.cos(a) * (ARENA_R + 3), HERO_Y + 4, Math.sin(a) * (ARENA_R + 3));
      this.group.add(sp);
      this.pillars.push(sp);
    }
    this.rocks = [];
    const rockMat = monsterMat(new THREE.Color(0.5, 0.6, 1.4), new THREE.Color(0.8, 0.5, 1.4), { veinAmt: 0.4, base: new THREE.Color(0.02, 0.015, 0.05) });
    const rockGeo = new THREE.IcosahedronGeometry(1, 0);
    for (let i = 0; i < 46; i++) {
      const m = new THREE.Mesh(rockGeo, rockMat);
      m.scale.set(rand(1, 4), rand(1, 4), rand(1, 4));
      const r = rand(62, 170);
      const a = rand(TAU);
      const y = rand(-15, 40);
      m.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
      m.rotation.set(rand(TAU), rand(TAU), rand(TAU));
      this.group.add(m);
      this.rocks.push({ m, r, a, y, spin: rand(-0.5, 0.5), orbit: rand(0.02, 0.06) * (r < 100 ? 1.5 : 1) });
    }
  }

  // ================= API used by bosses =================
  targets() {
    const { p1 } = this.G.team;
    return p1 && !p1.hidden ? [p1] : [];
  }
  say(t, i) { say(t, i); }
  sayOnce(key, t, i) {
    if (this.said.has(key)) return;
    this.said.add(key);
    say(t, i);
  }
  get particles() { return this.G.particles; }
  get shocks() { return this.G.shocks; }
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }
  minionCount() { return this.minions.length; }

  fire(kind, pos, vel, opts = {}) {
    const p = makeProjectile(kind);
    p.obj.position.copy(pos);
    this.group.add(p.obj);
    this.enemyShots.push({
      kind, pos: p.obj.position, vel: vel.clone(), r: p.r, life: opts.life || 6, obj: p.obj, trail: p.trail,
      levelOut: !!opts.levelOut, homing: opts.homing || 0, speed: opts.speed || vel.length(), orient: p.orient, spin: p.spin,
    });
  }

  spawnMinion(pos, kind = 'wisp') {
    const m = kind === 'ghost' ? makeGhost() : makeWisp();
    m.position.copy(pos);
    this.group.add(m);
    this.minions.push({ m, pos: m.position, hp: kind === 'ghost' ? 1 : 3, t: rand(10), flash: 0, kind, speed: kind === 'ghost' ? 8.5 : 7, life: kind === 'ghost' ? 12 : Infinity });
    this.G.particles.burst(pos, { count: 24, speed: 8, color: kind === 'ghost' ? new THREE.Color(0.5, 0.7, 1.1) : new THREE.Color(0.8, 0.3, 1.2), size: 0.6, life: 0.6 });
    if (kind === 'wisp') this.sayOnce('wisp', 'Shadow wisps! Pop them for gems!', '👾');
  }

  hitHero(h, from, kind) {
    if (kind === 'web') {
      if (h.shielded) { sfx.block(); return; }
      h.slowT = 2.6;
      sfx.pop();
      this.G.particles.burst(h.pos, { count: 20, speed: 6, color: new THREE.Color(1, 1, 1), size: 0.5, life: 0.6 });
      this.sayOnce('webbed', 'Sticky web! Keep flying to wiggle free!', '🕸️');
      return;
    }
    if (h.struck()) {
      this.G.team.loseGems(h, 3);
      tmp.copy(h.pos).sub(from).setY(0).normalize();
      h.vel.addScaledVector(tmp, 22);
      this.ouchT -= 1;
      if (this.ouchT <= 0) {
        this.ouchT = 4;
        const lines = ['Ouch! You can do it!', 'Shake it off! Keep blasting!', 'Bonk! Try your bubble shield!'];
        say(lines[(Math.random() * lines.length) | 0], '💫', { interrupt: false });
      }
    }
  }

  ringWave(x, z, { speed = 14, maxR = 50, width = 1.4, gaps = [], color = new THREE.Color(1, 0.5, 1) } = {}) {
    const u = {
      uC: { value: new THREE.Vector2(x, z) },
      uR: { value: 0.5 },
      uW: { value: width },
      uColor: { value: color },
      uOpacity: { value: 1 },
      uGaps: { value: [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()] },
      uTime: U.time,
    };
    gaps.slice(0, 3).forEach((g, i) => u.uGaps.value[i].set(g[0], g[1]));
    const mk = (frag) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: WORLD_VERT, fragmentShader: frag, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mk(RING_FRAG));
    floor.rotation.x = -Math.PI / 2;
    floor.scale.set(maxR * 2 + 8, maxR * 2 + 8, 1);
    floor.position.set(x, HERO_Y - 1.0, z);
    const wall = new THREE.Mesh(RING_WALL_GEO, mk(WALL_FRAG));
    wall.position.set(x, HERO_Y - 1.0, z);
    floor.renderOrder = wall.renderOrder = 6;
    this.group.add(floor, wall);
    this.rings.push({ x, z, r: 0.5, speed, maxR, width, gaps, floor, wall, u, hit: false });
  }

  strike(x, z, { delay = 1.4, radius = 4, kind = 'meteor' } = {}) {
    const col = kind === 'bolt' ? new THREE.Color(0.4, 0.8, 1.0) : new THREE.Color(1.0, 0.15, 0.2);
    const u = { uProg: { value: 0 }, uColor: { value: col }, uTime: U.time };
    const warn = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.ShaderMaterial({ uniforms: u, vertexShader: WORLD_VERT, fragmentShader: DISC_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    warn.rotation.x = -Math.PI / 2;
    warn.position.set(x, 0.8, z);
    warn.renderOrder = 6;
    this.group.add(warn);
    let obj = null;
    if (kind === 'meteor') {
      obj = makeProjectile('rock').obj;
      obj.scale.setScalar(1.3);
    } else if (kind === 'fireball') {
      obj = glowSprite(new THREE.Color(2.0, 0.7, 0.15), 4.5, 1, TEX.flare);
    }
    if (obj) { obj.visible = false; this.group.add(obj); }
    this.strikes.push({ x, z, t: delay, total: delay, radius, kind, warn, obj, u });
  }

  lineWarn(x, z, ang, len, width) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: WARN_TEX(), color: new THREE.Color(1.0, 0.12, 0.25), transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }));
    m.scale.set(len, width, 1);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -ang;
    m.position.set(x + Math.cos(ang) * len / 2, 0.6, z + Math.sin(ang) * len / 2);
    m.renderOrder = 6;
    this.group.add(m);
    this.warns.add(m);
    return m;
  }

  removeWarn(m) {
    if (!m || !this.warns.has(m)) return;
    this.warns.delete(m);
    this.group.remove(m);
    m.geometry.dispose();
    m.material.dispose();
  }

  // ================= flow =================
  setEnv(tint, hue) {
    const G = this.G;
    G.sky.setInside(1);
    G.sky.setTint(tint);
    G.sky.setBright(1);
    G.sky.showTravel(false);
    G.blackhole.group.visible = false;
    G.lens.strength = 0;
    this.floorMat.uniforms.uHue.value = hue;
    this.floorMat.uniforms.uBright.value = 1;
  }

  placeHero() {
    const { p1 } = this.G.team;
    p1.pos.set(0, HERO_Y, 34);
    p1.vel.set(0, 0, 0);
    p1.pitch = 0;
    p1.roll = 0;
    p1.slowT = 0;
    p1.setVisible(true);
    this.camPos.set(0, 10, 50);
    this.G.camera.position.copy(this.camPos);
    this.G.camera.fov = 62;
    this.G.camera.updateProjectionMatrix();
  }

  showMap(beaten) {
    this.beaten = beaten;
    if (this.boss) { this.boss.dispose(); this.boss = null; }
    this.clearShots();
    this.mode = 'map';
    this.result = null;
    this.autoTarget = null;
    this.setEnv(new THREE.Color(1, 1, 1), 0);
    playMusic('travel');
    hud.boss(false);
    this.buildMap();
    this.placeHero();
    const n = beaten.slice(0, 8).filter(Boolean).length;
    hud.stars(true, n);
    if (n === 0) say(input.touch ? 'This is the monster map! Tap a portal, or fly into one, to pick a monster!' : 'This is the monster map! Fly into a portal to pick a monster!', '🗺️');
    else if (n >= 8 && !beaten[FINAL]) say('All eight monsters beaten! The Star Eater\'s portal is open in the middle!', '👁️');
    else if (n >= 8) say('You beat them all! Pick any monster to play again!', '🏆');
    else say(`${n} gold star${n > 1 ? 's' : ''}! Pick your next monster!`, '⭐');
  }

  buildMap() {
    if (this.mapGroup) this.group.remove(this.mapGroup);
    this.mapGroup = new THREE.Group();
    this.group.add(this.mapGroup);
    this.portals = [];
    const allEight = this.beaten.slice(0, 8).filter(Boolean).length >= 8;
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    const make = (i, x, z, R, open) => {
      const info = BOSS_INFO[i];
      const won = !!this.beaten[i];
      const g = new THREE.Group();
      g.position.set(x, HERO_Y + 0.5, z);
      const gold = new THREE.Color(1.6, 1.15, 0.35);
      const ringCol = !open ? new THREE.Color(0.25, 0.25, 0.35) : won ? gold : new THREE.Color().setHSL(info.hue, 1, 0.55);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.15, 10, 64), new THREE.MeshBasicMaterial({ color: ringCol }));
      g.add(ring);
      const u = { uTime: U.time, uHue: { value: info.hue }, uOn: { value: open ? 1 : 0 }, uGold: { value: won ? 1 : 0 } };
      const disc = new THREE.Mesh(new THREE.CircleGeometry(R * 0.97, 48), new THREE.ShaderMaterial({ uniforms: u, vertexShader: WORLD_VERT, fragmentShader: PORTAL_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      g.add(disc);
      const hit = new THREE.Mesh(GEO.SPHERE_LO, hitMat);
      hit.scale.setScalar(R * 1.4);
      g.add(hit);
      const back = new THREE.Mesh(new THREE.CircleGeometry(R * 0.62, 32), new THREE.MeshBasicMaterial({ color: 0x0a0418, transparent: true, opacity: 0.75, depthWrite: false }));
      back.position.z = 0.2;
      back.renderOrder = 9;
      g.add(back);
      const pic = emojiSprite(open ? info.emoji : '🔒', R * 1.25);
      pic.position.set(0, 0, 0.4);
      g.add(pic);
      if (won) {
        const star = emojiSprite('⭐', R * 0.75);
        star.position.set(R * 0.78, R * 0.78, 0.6);
        g.add(star);
      }
      const glow = glowSprite(open ? ringCol : new THREE.Color(0.3, 0.3, 0.4), R * 3.2, open ? 0.12 : 0.06);
      g.add(glow);
      this.mapGroup.add(g);
      const p = { i, g, ring, pic, open, R, pos: g.position, hit };
      hit.userData.portal = p;
      this.portals.push(p);
      return p;
    };
    for (let i = 0; i < 8; i++) {
      const a = -Math.PI / 2 + (i / 8) * TAU + Math.PI / 8;
      make(i, Math.cos(a) * PORTAL_R, Math.sin(a) * PORTAL_R, 3, true);
    }
    this.finalPortal = make(FINAL, 0, 0, allEight ? 4.5 : 3.6, allEight);
    this.finalPortal.g.position.y = HERO_Y + 1.5;
  }

  lockedHint() {
    const now = performance.now();
    if (now - (this.lockT || 0) < 6000) return;
    this.lockT = now;
    const n = this.beaten.slice(0, 8).filter(Boolean).length;
    say(`Beat all eight monsters to open the Star Eater! You have ${n} so far.`, '🔒');
  }

  startBoss(i) {
    const G = this.G;
    this.bossIndex = i;
    this.mode = 'fight';
    if (this.mapGroup) { this.group.remove(this.mapGroup); this.mapGroup = null; }
    if (this.boss) this.boss.dispose();
    this.clearShots();
    hud.stars(false);
    const info = BOSS_INFO[i];
    this.boss = makeBoss(i, this);
    this.state = 'fight';
    this.exploded = false;
    this.result = null;
    this.saidSuper = false;
    this.setEnv(info.tint, info.hue);
    playMusic(i === FINAL ? 'final' : 'boss');
    hud.bossName(this.boss.emoji, info.name);
    hud.boss(true, this.boss.emoji, 1);
    sfx.growl();
    setTimeout(() => say(info.intro, this.boss ? this.boss.emoji : '✨'), 600);
    if (!this.said.has('controls')) {
      this.said.add('controls');
      setTimeout(() => {
        if (this.boss && this.state === 'fight') say(input.touch ? 'Hold the sparkle button to blast! Tap the bubble for a shield!' : 'Hold space to blast! Press E for a bubble shield!', '✨');
      }, 5200);
    }
    this.placeHero();
  }

  clearShots() {
    for (const s of this.enemyShots) this.group.remove(s.obj);
    this.enemyShots.length = 0;
    for (const m of this.minions) this.group.remove(m.m);
    this.minions.length = 0;
    for (const r of this.rings) this.group.remove(r.floor, r.wall);
    this.rings.length = 0;
    for (const s of this.strikes) { this.group.remove(s.warn); if (s.obj) this.group.remove(s.obj); }
    this.strikes.length = 0;
    for (const f of this.flashes) this.group.remove(f.m);
    this.flashes.length = 0;
    for (const w of [...this.warns]) this.removeWarn(w);
    this.G.shots.clear();
  }

  controlHero(h, inp, dt) {
    const cam = this.G.camera;
    cam.getWorldDirection(camF);
    camF.y = 0;
    camF.normalize();
    camR.set(-camF.z, 0, camF.x);
    let x = inp.x;
    let y = inp.y;
    // tapped a portal: fly there by yourself until the stick is touched
    if (this.mode === 'map' && this.autoTarget) {
      if (Math.hypot(x, y) > 0.15) this.autoTarget = null;
      else {
        tmp.copy(this.autoTarget.pos).sub(h.pos).setY(0);
        const d = tmp.length();
        tmp.normalize().multiplyScalar(Math.min(17, d * 3));
        h.vel.x = damp(h.vel.x, tmp.x, 6, dt);
        h.vel.z = damp(h.vel.z, tmp.z, 6, dt);
        return;
      }
    }
    const sp = (h.inBeast ? 17 : 15) * ((h.slowT || 0) > 0 ? 0.45 : 1);
    tmp.copy(camR).multiplyScalar(x * sp).addScaledVector(camF, y * sp);
    h.vel.x = damp(h.vel.x, tmp.x, 7, dt);
    h.vel.z = damp(h.vel.z, tmp.z, 7, dt);
    h.roll = damp(h.roll, -x * 0.35, 6, dt);
  }

  aimPoint(h) {
    let best = null;
    let bd = 15 * 15;
    for (const m of this.minions) {
      const d = m.pos.distanceToSquared(h.pos);
      if (d < bd) { bd = d; best = m.pos; }
    }
    if (best) return best;
    if (!this.boss || this.boss.dead) return null;
    let bp = null;
    bd = Infinity;
    for (const s of this.boss.spheres) {
      const d = s.p.distanceToSquared(h.pos) - s.r * s.r;
      if (d < bd) { bd = d; bp = s.p; }
    }
    return bp || this.boss.center;
  }

  update(dt) {
    const G = this.G;
    const team = G.team;
    const { p1 } = team;
    this.time += dt;
    const boss = this.boss;
    const inMap = this.mode === 'map';
    const fighting = !inMap && this.state === 'fight' && boss && !boss.dead;
    const B = boss ? boss.center : tmp2.set(0, 4, 0);

    // --- hero moves ---
    this.controlHero(p1, input.p[0], dt);
    p1.slowT = Math.max(0, (p1.slowT || 0) - dt);
    p1.pos.x += p1.vel.x * dt;
    p1.pos.z += p1.vel.z * dt;
    {
      const dx = p1.pos.x - B.x;
      const dz = p1.pos.z - B.z;
      let r = Math.hypot(dx, dz) || 0.01;
      const minR = inMap ? (this.finalPortal && this.finalPortal.open ? 0 : 6) : boss ? boss.minR : 6;
      if (r < minR) { p1.pos.x = B.x + (dx / r) * minR; p1.pos.z = B.z + (dz / r) * minR; }
      r = Math.hypot(p1.pos.x, p1.pos.z);
      if (r > ARENA_R) { p1.pos.x *= ARENA_R / r; p1.pos.z *= ARENA_R / r; }
      const wantY = HERO_Y + (p1.inBeast ? 2.2 : 0) + Math.sin(this.time * 2) * 0.3;
      p1.pos.y = damp(p1.pos.y, wantY, 5, dt);
      const dd = Math.hypot(B.x - p1.pos.x, B.z - p1.pos.z);
      if (inMap && p1.vel.lengthSq() > 4) p1.dir.set(p1.vel.x, 0, p1.vel.z).normalize();
      else if (dd > 0.5) p1.dir.set(B.x - p1.pos.x, 0, B.z - p1.pos.z).normalize();
      p1.pitch = damp(p1.pitch, 0.08, 4, dt);
      if (p1.slowT > 0 && Math.random() < 0.5) G.particles.emit(p1.pos.x + rand(-1, 1), p1.pos.y + rand(-0.5, 1), p1.pos.z + rand(-1, 1), 0, -0.5, 0, WHITE, 0.4, 0.6, 1);
    }

    if (inMap) {
      this.updateMap(dt);
    } else {
      this.updateFight(dt, fighting);
    }

    G.gems.update(dt, [p1]);
    p1.update(dt, clamp(p1.vel.length() / 15, 0.2, 1));

    // --- environment ---
    for (const r of this.rocks) {
      r.a += r.orbit * dt;
      r.m.position.set(Math.cos(r.a) * r.r, r.y + Math.sin(this.time * 0.3 + r.a * 3) * 2, Math.sin(r.a) * r.r);
      r.m.rotation.x += r.spin * dt;
      r.m.rotation.y += r.spin * dt * 0.7;
    }
    this.pillars.forEach((p, i) => { p.material.opacity = 0.22 + 0.15 * Math.sin(this.time * 2 + i * 0.7); });
    if (Math.random() < 0.5) {
      const a = rand(TAU);
      const r = rand(50, 140);
      const c = new THREE.Color().setHSL(Math.random(), 0.9, 0.7);
      G.particles.emit(Math.cos(a) * r, rand(-6, 25), Math.sin(a) * r, -Math.sin(a) * 12 - Math.cos(a) * 4, -2, Math.cos(a) * 12 - Math.sin(a) * 4, c, rand(0.6, 1.4), 3, 0.1);
    }

    this.updateCamera(dt);
    hud.setShieldCd(p1.shieldCd);
    return this.result;
  }

  updateMap(dt) {
    const { p1 } = this.G.team;
    const t = U.time.value;
    for (const p of this.portals) {
      // portals face the hero
      p.g.lookAt(p1.pos.x, p.g.position.y, p1.pos.z);
      p.ring.rotation.z += dt * (p.open ? 0.8 : 0.1);
      p.pic.position.y = Math.sin(t * 2 + p.i) * 0.2;
      const d = Math.hypot(p1.pos.x - p.pos.x, p1.pos.z - p.pos.z);
      if (p.open && d < p.R + 0.4 && !this.result) {
        this.result = { enter: p.i };
        sfx.whoosh(1.4);
        this.G.particles.burst(p.pos, { count: 60, speed: 14, size: 0.7, life: 0.8 });
      } else if (!p.open && d < p.R + 4) this.lockedHint();
      if (p.open && Math.random() < 0.15) {
        const a = rand(TAU);
        const c = new THREE.Color().setHSL(BOSS_INFO[p.i].hue, 1, 0.65);
        this.G.particles.emit(p.pos.x + Math.cos(a) * p.R, p.pos.y + Math.sin(a) * p.R, p.pos.z, 0, rand(0.5, 1.5), 0, c, 0.4, 1, 0.5);
      }
    }
  }

  updateFight(dt, fighting) {
    const G = this.G;
    const team = G.team;
    const { p1 } = team;
    const boss = this.boss;
    const inp = input.p[0];
    if (inp.shield) p1.tryShield();
    if (inp.super && fighting && team.startSuper()) say('Star Beast power!', '⭐');
    if (inp.attack && fighting && !p1.hidden) G.shots.fire(p1, this.aimPoint(p1));
    if (team.superReady && fighting && !this.saidSuper) {
      this.saidSuper = true;
      say(input.touch ? 'Super is ready! Tap the star!' : 'Super is ready! Press Q!', '⭐');
    }

    if (boss) {
      if (!boss.dead) boss.update(dt);
      if (!this.exploded) hud.boss(true, boss.emoji, boss.frac);
    }

    // --- hero shots vs boss + minions ---
    const spheres = [];
    if (fighting) for (const s of boss.spheres) spheres.push(s);
    for (const m of this.minions) spheres.push({ p: m.pos, r: 1.4, owner: m });
    G.shots.onHit = (hero, sp, dmg, point) => {
      if (sp.owner === boss) {
        boss.hurt(dmg);
        hud.bossHit();
        G.particles.burst(point, { count: 7, speed: 8, color: hero.color, size: 0.5, life: 0.45 });
        this.gemDrip = (this.gemDrip || 0) + dmg;
        if (this.gemDrip > 9) {
          this.gemDrip = 0;
          G.gems.spawn(new THREE.Vector3(point.x, HERO_Y, point.z), { vel: new THREE.Vector3(rand(-6, 6), rand(2, 5), rand(-6, 6)), floaty: true, magnet: 7, life: 12 });
        }
      } else {
        const m = sp.owner;
        m.hp -= dmg;
        m.flash = 1;
        if (m.hp <= 0) this.killMinion(m);
      }
    };
    G.shots.update(dt, spheres, (p) => {
      let best = null; let bd = Infinity;
      for (const s of spheres) { const d = s.p.distanceToSquared(p); if (d < bd) { bd = d; best = s.p; } }
      return best;
    });

    // --- super beam ---
    const superOn = team.updateSuper(dt);
    if (superOn && fighting) {
      const a = tmp.copy(p1.pos).add(tmp3.set(0, 0.6 * p1.scale, 0)).clone();
      const target = this.aimPoint(p1) || boss.center;
      placeBeam(this.beam, a, target, 1.1 + Math.sin(this.time * 30) * 0.15);
      this.beam.visible = true;
      this.beamGlow.position.copy(target);
      this.beamGlow.material.opacity = 0.8;
      this.beamGlow.scale.setScalar(9 + Math.sin(this.time * 20));
      boss.hurt(15 * dt);
      if (Math.random() < 0.15) hud.bossHit();
      for (const m of [...this.minions]) if (distToSegment(m.pos, a, target) < 3) this.killMinion(m);
      if (Math.random() < 0.6) G.particles.burst(target, { count: 3, speed: 10, size: 0.7, life: 0.5 });
    } else {
      this.beam.visible = false;
      this.beamGlow.material.opacity = 0;
    }

    const targets = this.targets();
    this.updateShots(dt, targets);
    this.updateHazards(dt, targets);

    // --- boss contact damage ---
    if (fighting) {
      for (const c of boss.contacts) {
        for (const h of targets) {
          const rr = c.r + 0.8 * h.scale;
          if (h.pos.distanceToSquared(c.p) < rr * rr) this.hitHero(h, c.p);
        }
      }
    }

    // --- minions ---
    for (const m of [...this.minions]) {
      m.t += dt;
      m.life -= dt;
      if (m.life <= 0) { this.killMinion(m, true); continue; }
      const h = targets[0];
      if (h) {
        tmp.copy(h.pos).sub(m.pos);
        const d = tmp.length();
        tmp.normalize();
        tmp2.set(-tmp.z, 0, tmp.x).multiplyScalar(Math.sin(m.t * 2) * 0.6);
        m.pos.addScaledVector(tmp.add(tmp2), dt * m.speed);
        m.pos.y = damp(m.pos.y, HERO_Y + Math.sin(m.t * 3) * 0.6, 3, dt);
        m.m.lookAt(h.pos);
        if (d < 1.6 + h.scale) {
          this.hitHero(h, m.pos);
          this.killMinion(m, true);
          continue;
        }
      }
      m.flash = Math.max(0, m.flash - dt * 5);
      m.m.scale.setScalar(1 + m.flash * 0.3 + Math.sin(m.t * 6) * 0.04);
    }

    if (boss && !boss.dead && boss.hp <= 0) this.beginDefeat();
    if (this.state === 'defeat') this.updateDefeat(dt);
  }

  updateShots(dt, targets) {
    const G = this.G;
    for (let i = this.enemyShots.length - 1; i >= 0; i--) {
      const s = this.enemyShots[i];
      s.life -= dt;
      if (s.homing && targets[0]) {
        tmp.copy(targets[0].pos).sub(s.pos).normalize().multiplyScalar(s.speed);
        s.vel.lerp(tmp, 1 - Math.exp(-s.homing * dt));
      }
      s.pos.addScaledVector(s.vel, dt);
      if (s.kind === 'comet' && s.pos.y > HERO_Y) s.vel.y -= dt * 4;
      if (s.levelOut && s.vel.y < 0 && s.pos.y <= HERO_Y) { s.pos.y = HERO_Y; s.vel.y = 0; }
      if (s.orient) s.obj.lookAt(tmp.copy(s.pos).add(s.vel));
      if (s.spin) { s.obj.rotation.x += dt * 3; s.obj.rotation.y += dt * 2; }
      if (Math.random() < 0.8) G.particles.emit(s.pos.x, s.pos.y, s.pos.z, rand(-1, 1), rand(-1, 1), rand(-1, 1), s.trail, s.r * 0.9, 0.45, 2);
      let gone = s.life <= 0 || Math.hypot(s.pos.x, s.pos.z) > ARENA_R + 12 || s.pos.y < -4;
      for (const h of targets) {
        const rr = s.r + 0.9 * h.scale + (h.shielded ? 1.2 * h.scale : 0);
        if (h.pos.distanceToSquared(s.pos) < rr * rr) {
          this.hitHero(h, s.pos, s.kind);
          gone = true;
          G.particles.burst(s.pos, { count: 12, speed: 7, color: s.trail, size: 0.5, life: 0.4 });
          if (s.kind === 'torpedo') { sfx.boom(false); G.shocks.spawn(s.pos, new THREE.Color(1.5, 0.6, 0.3), { size: 8, life: 0.4 }); }
          break;
        }
      }
      // the lion's roar wave blasts away enemy shots
      if (!gone) {
        for (const sh of G.shots.list) {
          if (sh.kind !== 'roar') continue;
          if (sh.mesh.position.distanceToSquared(s.pos) < (2 + sh.mesh.scale.x * 0.45) ** 2) {
            gone = true;
            G.particles.burst(s.pos, { count: 10, speed: 6, color: sh.hero.color, size: 0.5, life: 0.4 });
            break;
          }
        }
      }
      if (gone) {
        this.group.remove(s.obj);
        this.enemyShots.splice(i, 1);
      }
    }
  }

  updateHazards(dt, targets) {
    const G = this.G;
    // ring waves
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.r += r.speed * dt;
      r.u.uR.value = r.r;
      r.u.uOpacity.value = clamp((r.maxR - r.r) / 8, 0, 1);
      r.wall.scale.set(r.r, 2.4, r.r);
      if (!r.hit) {
        for (const h of targets) {
          const dx = h.pos.x - r.x;
          const dz = h.pos.z - r.z;
          const d = Math.hypot(dx, dz);
          if (Math.abs(d - r.r) < r.width * 0.7 + 0.8 * h.scale && h.pos.y < HERO_Y + 3.5 && !inGap(Math.atan2(dz, dx), r.gaps)) {
            r.hit = true;
            this.hitHero(h, tmp.set(r.x, h.pos.y, r.z));
          }
        }
      }
      if (r.r > r.maxR) {
        this.group.remove(r.floor, r.wall);
        r.floor.material.dispose();
        r.wall.material.dispose();
        r.floor.geometry.dispose();
        this.rings.splice(i, 1);
      }
    }
    // things falling from the sky onto red circles
    for (let i = this.strikes.length - 1; i >= 0; i--) {
      const s = this.strikes[i];
      s.t -= dt;
      s.u.uProg.value = 1 - Math.max(0, s.t) / s.total;
      if (s.obj && s.t < 0.8) {
        s.obj.visible = true;
        const k = 1 - Math.max(0, s.t) / 0.8;
        s.obj.position.set(s.x + 9 * (1 - k), lerpN(44, HERO_Y, k * k), s.z - 9 * (1 - k));
        s.obj.rotation.x += dt * 4;
        if (Math.random() < 0.8) G.particles.emit(s.obj.position.x, s.obj.position.y, s.obj.position.z, rand(-1, 1), rand(1, 3), rand(-1, 1), new THREE.Color(1.2, 0.5, 0.1), 0.9, 0.6, 1);
      }
      if (s.t <= 0) {
        const c = new THREE.Vector3(s.x, HERO_Y, s.z);
        for (const h of targets) {
          if (Math.hypot(h.pos.x - s.x, h.pos.z - s.z) < s.radius + 0.6 * h.scale && h.pos.y < 9) this.hitHero(h, c);
        }
        const col = s.kind === 'bolt' ? new THREE.Color(0.6, 1.4, 2.0) : new THREE.Color(1.6, 0.6, 0.15);
        G.particles.burst(c, { count: 36, speed: 14, color: col, size: 0.7, life: 0.7 });
        G.shocks.spawn(new THREE.Vector3(s.x, 1, s.z), col, { size: s.radius * 3, life: 0.5, flat: true });
        if (s.kind === 'bolt') {
          sfx.zap();
          const m = new THREE.Mesh(BEAM_GEO, beamMat(new THREE.Color(0.7, 1.3, 2.0)));
          placeBeam(m, new THREE.Vector3(s.x, 46, s.z), new THREE.Vector3(s.x, -6, s.z), 0.9);
          this.group.add(m);
          this.flashes.push({ m, t: 0.3 });
        } else if (s.kind !== 'land') sfx.boom(false);
        this.group.remove(s.warn);
        s.warn.geometry.dispose();
        s.warn.material.dispose();
        if (s.obj) this.group.remove(s.obj);
        this.strikes.splice(i, 1);
      }
    }
    for (let i = this.flashes.length - 1; i >= 0; i--) {
      const f = this.flashes[i];
      f.t -= dt;
      f.m.material.uniforms.uOpacity.value = Math.max(0, f.t / 0.3);
      if (f.t <= 0) { this.group.remove(f.m); f.m.material.dispose(); this.flashes.splice(i, 1); }
    }
  }

  killMinion(m, silent = false) {
    const i = this.minions.indexOf(m);
    if (i < 0) return;
    this.minions.splice(i, 1);
    this.group.remove(m.m);
    sfx.pop();
    this.G.particles.burst(m.pos, { count: 26, speed: 10, color: m.kind === 'ghost' ? new THREE.Color(0.5, 0.7, 1.1) : new THREE.Color(0.8, 0.3, 1.3), size: 0.6, life: 0.6 });
    if (!silent) {
      const n = m.kind === 'ghost' ? 1 : 2;
      for (let k = 0; k < n; k++) this.G.gems.spawn(m.pos.clone(), { vel: new THREE.Vector3(rand(-5, 5), rand(1, 4), rand(-5, 5)), floaty: true, magnet: 7, life: 12 });
    }
  }

  beginDefeat() {
    const boss = this.boss;
    boss.dead = true;
    this.state = 'defeat';
    this.stateT = 0;
    this.defeatBurst = 0;
    sfx.growl();
    this.clearShots();
    if (boss.clearBeams) boss.clearBeams();
    if (boss.clearWarn) boss.clearWarn();
    if (this.G.team.superOn) this.G.team.endSuper();
  }

  updateDefeat(dt) {
    const G = this.G;
    const boss = this.boss;
    this.stateT += dt;
    const t = this.stateT;
    if (t < 2.6) {
      boss.flash = 0.6 + 0.4 * Math.sin(t * 30);
      boss.baseUpdate(0);
      this.shake(0.35);
      this.defeatBurst -= dt;
      if (this.defeatBurst <= 0 && boss.spheres.length) {
        this.defeatBurst = 0.1;
        const s = boss.spheres[(Math.random() * boss.spheres.length) | 0];
        G.particles.burst(s.p, { count: 24, speed: 14, size: 0.8, life: 0.8 });
        if (Math.random() < 0.4) sfx.boom(false);
      }
      const k = Math.max(0, (t - 1.8) / 0.8);
      boss.group.scale.setScalar(1 - k * 0.9);
      boss.group.position.y = -k * 2;
    } else if (!this.exploded) {
      this.exploded = true;
      sfx.boom(true);
      this.shake(1.2);
      const c = boss.center.clone();
      G.particles.burst(c, { count: 260, speed: 34, size: 1.1, life: 1.6, drag: 1.2 });
      G.shocks.spawn(c, new THREE.Color(1.2, 1.0, 1.4), { size: 70, life: 1.2 });
      G.shocks.spawn(new THREE.Vector3(c.x, HERO_Y, c.z), new THREE.Color(1, 0.8, 1.3), { size: 90, life: 1.4, flat: true });
      hud.flash(0.7);
      setTimeout(() => hud.flash(0), 160);
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * TAU;
        G.gems.spawn(new THREE.Vector3(c.x, HERO_Y + 2, c.z), { vel: new THREE.Vector3(Math.cos(a) * 16, rand(2, 8), Math.sin(a) * 16), floaty: true, delay: 0.6, magnet: 9, life: 20 });
      }
      boss.dispose();
      hud.boss(false);
      const first = !this.beaten[this.bossIndex];
      this.beaten[this.bossIndex] = true;
      if (this.bossIndex !== FINAL) {
        const n = this.beaten.slice(0, 8).filter(Boolean).length;
        const name = BOSS_INFO[this.bossIndex].name;
        if (!first) say(`You beat the ${name} again! Grab the gems!`, '🎉');
        else if (n >= 8) say(`You beat the ${name}! That's all eight! The Star Eater is waiting...`, '🎉');
        else say(`You beat the ${name}! You got a gold star! ${8 - n} to go!`, '⭐');
      }
      sfx.chime();
    } else if (t > 7.5 && !this.result) {
      this.result = this.bossIndex === FINAL ? 'won' : 'map';
    }
  }

  updateCamera(dt) {
    const G = this.G;
    const { p1 } = G.team;
    const F = tmp.copy(p1.pos);
    const B = this.boss && !this.boss.dead ? this.boss.center : tmp2.set(0, 4, 0);
    const out = tmp3.set(F.x - B.x, 0, F.z - B.z);
    if (out.lengthSq() < 0.01) out.set(0, 0, 1);
    out.normalize();
    const dist = 12 + (p1.inBeast ? 6 : 0);
    const height = 5.6 + (this.bossIndex === FINAL && this.mode === 'fight' ? 1.5 : 0) + (this.mode === 'map' ? 1.5 : 0);
    const want = tmp4.set(F.x + out.x * dist, F.y + height, F.z + out.z * dist);
    this.camPos.x = damp(this.camPos.x, want.x, 3.5, dt);
    this.camPos.y = damp(this.camPos.y, want.y, 3.5, dt);
    this.camPos.z = damp(this.camPos.z, want.z, 3.5, dt);
    const look = tmp5.copy(F).lerp(tmp6.set(B.x, Math.min(B.y, 9), B.z), 0.38);
    look.y += 2.2;
    this.camLook.x = damp(this.camLook.x, look.x, 5, dt);
    this.camLook.y = damp(this.camLook.y, look.y, 5, dt);
    this.camLook.z = damp(this.camLook.z, look.z, 5, dt);
    const cam = G.camera;
    cam.position.copy(this.camPos);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.8);
    if (this.shakeAmt > 0) cam.position.add(tmp4.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(this.shakeAmt * 0.6));
    cam.lookAt(this.camLook);
  }

  dispose() {
    if (this.boss) this.boss.dispose();
    this.clearShots();
    this.G.gems.clear();
    this.G.scene.remove(this.group);
    this.G.renderer.domElement.removeEventListener('pointerdown', this.onTap);
    hud.boss(false);
    hud.stars(false);
  }
}

const lerpN = (a, b, t) => a + (b - a) * t;
const WHITE = new THREE.Color(1, 1, 1);
const RING_WALL_GEO = new THREE.CylinderGeometry(1, 1, 1, 128, 1, true);
RING_WALL_GEO.translate(0, 0.5, 0);
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
const tmp4 = new THREE.Vector3();
const tmp5 = new THREE.Vector3();
const tmp6 = new THREE.Vector3();
const camF = new THREE.Vector3();
const camR = new THREE.Vector3();
