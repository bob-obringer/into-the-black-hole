import * as THREE from 'three';
import { U, rand, clamp, damp, lerp, TAU } from './core.js';
import { BossBase, nearestHero } from './bosses.js';
import { monsterMat, makeEye, cone, basicGlow, GEO } from './monsters.js';
import { glowSprite, TEX } from './fx.js';
import { sfx } from './audio.js';

const V = () => new THREE.Vector3();
const tmp = V();
const tmp2 = V();
const tmp3 = V();
const UPV = new THREE.Vector3(0, 1, 0);
const CYL = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
CYL.userData.shared = true;
const ICO = new THREE.IcosahedronGeometry(1, 1);
ICO.userData.shared = true;
const ROCKY = new THREE.IcosahedronGeometry(1, 0);
ROCKY.userData.shared = true;
const BOX = new THREE.BoxGeometry(1, 1, 1);
BOX.userData.shared = true;
const HERO_Y = 3;

function stick(mat, r) {
  const m = new THREE.Mesh(CYL, mat);
  m.userData.r = r;
  return m;
}
function placeStick(m, a, b) {
  tmp.copy(b).sub(a);
  const len = tmp.length() || 0.001;
  m.position.copy(a).addScaledVector(tmp, 0.5);
  m.quaternion.setFromUnitVectors(UPV, tmp.normalize());
  m.scale.set(m.userData.r, len, m.userData.r);
}
function turn(cur, want, k, dt) {
  let d = want - cur;
  while (d > Math.PI) d -= TAU;
  while (d < -Math.PI) d += TAU;
  return cur + d * (1 - Math.exp(-k * dt));
}
// yaw that points an object's +Z from `from` toward `to`
const yawTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

function steer(pos, vel, want, speed, k, dt) {
  tmp.copy(want).sub(pos);
  const dist = tmp.length();
  tmp.normalize().multiplyScalar(Math.min(speed, dist * 3));
  vel.lerp(tmp, 1 - Math.exp(-k * dt));
  pos.addScaledVector(vel, dt);
}
function followChain(segs, head, headR, k = 0.62) {
  let prev = head;
  let prevR = headR;
  for (const s of segs) {
    const L = (prevR + s.r) * k;
    tmp.copy(s.pos).sub(prev);
    const d = tmp.length() || 1;
    s.pos.copy(prev).addScaledVector(tmp, L / d);
    s.m.lookAt(prev);
    prev = s.pos;
    prevR = s.r;
  }
}
function keepIn(p, r) {
  const rr = Math.hypot(p.x, p.z);
  if (rr > r) { p.x *= r / rr; p.z *= r / rr; }
}
function world(obj, x, y, z, out) {
  return obj.localToWorld(out.set(x, y, z));
}
// gaps for ring waves: one near the hero so it is always reachable
function gapsNear(A, c, n, half) {
  const h = A.targets()[0];
  const base = h ? Math.atan2(h.pos.z - c.z, h.pos.x - c.x) : rand(TAU);
  const out = [[base + rand(-0.9, 0.9), half]];
  for (let i = 1; i < n; i++) out.push([base + Math.PI * (i / n) * 2 + rand(-0.4, 0.4), half]);
  return out;
}

// =====================================================================
// COMET DRAGON — a fiery dragon that breathes flame and swoops down.
// =====================================================================
export class CometDragon extends BossBase {
  constructor(A) {
    super(A);
    this.name = 'Comet Dragon';
    this.emoji = '🐉';
    this.maxHp = 340;
    this.hp = this.maxHp;
    this.minR = 6;
    const skin = monsterMat(new THREE.Color(1.1, 0.35, 0.1), new THREE.Color(1.6, 0.7, 0.15), { veinAmt: 1.3, base: new THREE.Color(0.03, 0.008, 0.005) });
    this.mats.push(skin);
    const hornMat = basicGlow(new THREE.Color(1.6, 1.0, 0.5));
    const head = new THREE.Group();
    const skull = new THREE.Mesh(GEO.SPHERE, skin);
    skull.scale.set(1.3, 1.0, 1.9);
    head.add(skull);
    const snout = new THREE.Mesh(GEO.SPHERE, skin);
    snout.scale.set(0.85, 0.6, 1.3);
    snout.position.set(0, -0.1, 1.5);
    head.add(snout);
    const jaw = new THREE.Group();
    jaw.position.set(0, -0.45, 0.3);
    const jm = new THREE.Mesh(GEO.SPHERE, skin);
    jm.scale.set(0.9, 0.35, 1.7);
    jm.position.set(0, -0.15, 0.9);
    jaw.add(jm);
    head.add(jaw);
    this.eyes = [];
    for (const s of [-1, 1]) {
      const h1 = cone(0.25, 1.7, hornMat);
      h1.rotation.x = -2.2;
      h1.rotation.z = s * 0.35;
      h1.position.set(s * 0.6, 0.7, -0.6);
      head.add(h1);
      const h2 = cone(0.16, 1.0, hornMat);
      h2.rotation.x = -2.0;
      h2.rotation.z = s * 0.9;
      h2.position.set(s * 0.95, 0.3, -0.3);
      head.add(h2);
      const e = makeEye(0.36, new THREE.Color(2.2, 1.4, 0.2), { slit: true });
      e.position.set(s * 0.8, 0.45, 1.0);
      head.add(e);
      this.eyes.push(e);
      const f = cone(0.1, 0.45, hornMat);
      f.rotation.x = Math.PI;
      f.position.set(s * 0.4, -0.35, 2.3);
      head.add(f);
    }
    this.mouthGlow = glowSprite(new THREE.Color(1.6, 0.6, 0.1), 3.5, 0);
    this.mouthGlow.position.set(0, -0.3, 2.5);
    head.add(this.mouthGlow);
    head.scale.setScalar(1.6);
    this.group.add(head);
    this.head = head;
    this.jaw = jaw;

    this.segs = [];
    this.flames = [];
    const N = 16;
    const spikeMat = basicGlow(new THREE.Color(1.8, 0.7, 0.2));
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1);
      const r = lerp(1.7, 0.35, Math.pow(k, 0.8));
      const m = new THREE.Group();
      const ball = new THREE.Mesh(GEO.SPHERE_LO, skin);
      ball.scale.set(r, r * 0.9, r * 1.1);
      m.add(ball);
      const sp = cone(r * 0.3, r * 1.0, spikeMat);
      sp.position.y = r * 0.7;
      sp.rotation.x = -0.6;
      m.add(sp);
      if (i % 2 === 0) {
        const fl = glowSprite(new THREE.Color(1.6, 0.5, 0.1), r * 2.6, 0.5);
        fl.position.y = r * 0.9;
        m.add(fl);
        this.flames.push(fl);
      }
      m.position.set(0, 8, -36 - i * 1.6);
      this.group.add(m);
      this.segs.push({ m, r, pos: m.position });
    }
    const tail = glowSprite(new THREE.Color(1.6, 0.8, 0.3), 5, 0.7, TEX.flare);
    this.segs[N - 1].m.add(tail);
    // wings
    this.wings = [];
    const memMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.22, 0.06), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const w = new THREE.Group();
      const tips = [[6, 1.6, 1.2], [6.8, 0.4, -0.8], [5.6, -0.4, -2.8], [3.2, -0.4, -4.2]].map((p) => new THREE.Vector3(p[0] * s, p[1], p[2]));
      const root = new THREE.Vector3(0, 0, 0);
      const pos = [];
      for (let i = 0; i < tips.length; i++) {
        const b = stick(spikeMat, 0.12);
        placeStick(b, root, tips[i]);
        w.add(b);
        if (i < tips.length - 1) pos.push(0, 0, 0, tips[i].x, tips[i].y, tips[i].z, tips[i + 1].x, tips[i + 1].y, tips[i + 1].z);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      w.add(new THREE.Mesh(g, memMat));
      w.position.set(s * 1.2, 0.6, 0);
      w.userData.side = s;
      this.segs[2].m.add(w);
      this.wings.push(w);
    }

    this.headPos = new THREE.Vector3(0, 8, -34);
    this.headVel = new THREE.Vector3(0, 0, 1);
    this.t = rand(10);
    this.fireT = 0;
    this.center.copy(this.headPos);
  }

  update(dt) {
    const A = this.A;
    this.baseUpdate(dt);
    const phase2 = this.frac < 0.5;
    if (phase2 && !this.enraged) {
      this.enraged = true;
      A.say('The dragon is super hot now! Watch for falling fireballs!', '🔥');
      sfx.growl();
    }
    this.t += dt * (phase2 ? 1.25 : 1);
    const t = this.t;
    const want = tmp2.set(25 * Math.sin(t * 0.33), 8 + 3 * Math.sin(t * 0.9), 25 * Math.cos(t * 0.33));
    let speed = 16 * (phase2 ? 1.2 : 1);
    let k = 2.2;
    this.stateT -= dt;
    const h = nearestHero(A, this.headPos);
    this.head.updateMatrixWorld();
    if (this.state === 'intro') {
      if (this.stateT <= 0) { this.state = 'fly'; this.stateT = 2; }
    } else if (this.state === 'fly') {
      if (this.stateT <= 0) this.pick(phase2);
    } else if (this.state === 'breathWind') {
      speed = 5;
      if (h) want.copy(this.headPos).add(tmp3.copy(h.pos).sub(this.headPos).setY(0).normalize().multiplyScalar(6)).setY(7);
      k = 4;
      const q = 1 - this.stateT / 0.9;
      this.mouthGlow.material.opacity = q;
      this.jaw.rotation.x = q * 0.5;
      if (this.stateT <= 0) {
        this.state = 'breath';
        this.stateT = 1.4;
        this.baseAng = h ? Math.atan2(h.pos.z - this.headPos.z, h.pos.x - this.headPos.x) : 0;
        sfx.roar();
      }
    } else if (this.state === 'breath') {
      speed = 3;
      this.fireT -= dt;
      if (this.fireT <= 0) {
        this.fireT = 0.06;
        const mouth = world(this.head, 0, -0.3, 2.6, V());
        const a = this.baseAng + lerp(-0.6, 0.6, 1 - this.stateT / 1.4);
        const d = h ? Math.max(8, Math.hypot(h.pos.x - mouth.x, h.pos.z - mouth.z)) : 20;
        A.fire('fire', mouth, new THREE.Vector3(Math.cos(a) * 22, (HERO_Y - mouth.y) * 22 / d, Math.sin(a) * 22), { levelOut: true, life: 3 });
      }
      if (this.stateT <= 0) {
        this.state = 'fly';
        this.stateT = phase2 ? 1.8 : 2.6;
        this.mouthGlow.material.opacity = 0;
        this.jaw.rotation.x = 0.1;
      }
    } else if (this.state === 'swoopWind') {
      speed = 6;
      want.set(this.headPos.x, 13, this.headPos.z);
      if (this.stateT <= 0) {
        this.state = 'swoop';
        this.stateT = 1.5;
        this.headVel.set(Math.cos(this.swoopAng) * 40, 0, Math.sin(this.swoopAng) * 40);
        sfx.whoosh(0.8);
      }
    } else if (this.state === 'swoop') {
      this.headPos.addScaledVector(this.headVel, dt);
      this.headPos.y = damp(this.headPos.y, HERO_Y, 6, dt);
      this.jaw.rotation.x = 0.5;
      if (this.stateT <= 0) {
        this.state = 'fly';
        this.stateT = 2;
        A.removeWarn(this.warn);
        this.jaw.rotation.x = 0.1;
      }
    }

    if (this.state !== 'swoop') steer(this.headPos, this.headVel, want, speed, k, dt);
    keepIn(this.headPos, 42);
    this.headPos.y = clamp(this.headPos.y, 2, 16);
    this.head.position.copy(this.headPos);
    if (this.headVel.lengthSq() > 0.5) this.head.lookAt(tmp3.copy(this.headPos).add(this.headVel));
    followChain(this.segs, this.headPos, 2.4, 0.6);
    const flap = this.state === 'swoop' ? 0.1 : 0.35;
    for (const w of this.wings) w.rotation.z = w.userData.side * (Math.sin(t * 5) * flap + 0.15);
    for (const f of this.flames) f.material.opacity = 0.35 + 0.3 * Math.random();
    if (h) for (const e of this.eyes) e.lookAt(h.pos);
    const tp = this.segs[this.segs.length - 1].pos;
    for (let i = 0; i < 2; i++) A.particles.emit(tp.x, tp.y, tp.z, rand(-1, 1), rand(0, 1.5), rand(-1, 1), new THREE.Color().setHSL(rand(0.02, 0.12), 1, 0.6), rand(0.4, 0.9), 0.8, 1);

    this.spheres.length = 0;
    this.spheres.push({ p: this.headPos, r: 2.8, owner: this, mult: 1.2 });
    for (let i = 0; i < this.segs.length; i += 2) this.spheres.push({ p: this.segs[i].pos, r: this.segs[i].r * 1.2 + 0.3, owner: this, mult: 0.8 });
    this.contacts.length = 0;
    this.contacts.push({ p: this.headPos, r: 2.4 });
    if (this.state === 'swoop') for (let i = 0; i < 4; i++) this.contacts.push({ p: this.segs[i].pos, r: this.segs[i].r + 0.6 });
    this.center.copy(this.segs[3].pos);
    if (phase2) this.maybeMinions(dt, 12, 3);
  }

  pick(phase2) {
    const A = this.A;
    const opts = phase2 ? ['breath', 'swoop', 'rain', 'breath', 'rain'] : ['breath', 'breath', 'swoop'];
    let p = opts[(Math.random() * opts.length) | 0];
    if (p === this.last && p !== 'breath') p = 'breath';
    this.last = p;
    const h = nearestHero(A, this.headPos);
    if (!h) { this.stateT = 1; return; }
    if (p === 'breath') {
      this.state = 'breathWind';
      this.stateT = 0.9;
      sfx.growl();
      if (!this.saidFire) { this.saidFire = true; A.say('Fire breath! Zoom to the side!', '🔥'); }
    } else if (p === 'swoop') {
      this.state = 'swoopWind';
      this.stateT = 1.3;
      this.swoopAng = Math.atan2(h.pos.z - this.headPos.z, h.pos.x - this.headPos.x);
      this.warn = A.lineWarn(this.headPos.x, this.headPos.z, this.swoopAng, 60, 5);
      sfx.warn();
      if (!this.saidSwoop) { this.saidSwoop = true; A.say('It\'s going to swoop! Get off the red line!', '🟥'); }
    } else {
      for (let i = 0; i < 6; i++) {
        const x = h.pos.x + (i === 0 ? 0 : rand(-11, 11));
        const z = h.pos.z + (i === 0 ? 0 : rand(-11, 11));
        A.strike(x, z, { delay: 1.5 + i * 0.12, radius: 3.6, kind: 'fireball' });
      }
      sfx.warn();
      this.state = 'fly';
      this.stateT = 2.6;
    }
  }

  dispose() {
    this.A.removeWarn(this.warn);
    super.dispose();
  }
}

// =====================================================================
// CRYSTAL SPIDER — walks on long legs, shoots sticky webs, leaps.
// =====================================================================
export class CrystalSpider extends BossBase {
  constructor(A) {
    super(A);
    this.name = 'Crystal Spider';
    this.emoji = '🕷️';
    this.maxHp = 380;
    this.hp = this.maxHp;
    this.minR = 9;
    const crystal = monsterMat(new THREE.Color(0.35, 0.9, 1.4), new THREE.Color(0.7, 0.4, 1.6), { veinAmt: 1.0, base: new THREE.Color(0.01, 0.02, 0.05) });
    const legMat = monsterMat(new THREE.Color(0.4, 0.7, 1.3), new THREE.Color(0.5, 0.5, 1.4), { veinAmt: 0.5 });
    this.mats.push(crystal, legMat);
    this.body = new THREE.Group();
    this.group.add(this.body);
    const thorax = new THREE.Mesh(ICO, crystal);
    thorax.scale.set(2.8, 2.0, 3.0);
    thorax.position.set(0, 0, 0.8);
    this.body.add(thorax);
    const abdomen = new THREE.Mesh(ICO, crystal);
    abdomen.scale.set(3.8, 3.2, 4.6);
    abdomen.position.set(0, 1.2, -4.6);
    this.body.add(abdomen);
    const spikeMat = basicGlow(new THREE.Color(0.6, 1.6, 2.0));
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * TAU;
      const d = new THREE.Vector3(Math.cos(a) * 0.6, 0.8, Math.sin(a) * 0.7).normalize();
      const c = cone(0.35, rand(1.4, 2.6), spikeMat);
      c.position.set(d.x * 3.2, 1.2 + d.y * 2.8, -4.6 + d.z * 3.6);
      c.quaternion.setFromUnitVectors(UPV, d);
      this.body.add(c);
    }
    const head = new THREE.Mesh(ICO, crystal);
    head.scale.set(1.6, 1.3, 1.5);
    head.position.set(0, 0.3, 3.4);
    this.body.add(head);
    this.eyes = [];
    for (const s of [-1, 1]) {
      const e = makeEye(0.45, new THREE.Color(2.4, 0.2, 0.2));
      e.position.set(s * 0.6, 0.85, 4.5);
      this.body.add(e);
      this.eyes.push(e);
      for (let k = 0; k < 3; k++) {
        const sm = new THREE.Mesh(GEO.SPHERE_LO, basicGlow(new THREE.Color(2.2, 0.15, 0.2)));
        sm.scale.setScalar(0.18);
        sm.position.set(s * (0.3 + k * 0.35), 1.3 - k * 0.15, 4.2 - k * 0.2);
        this.body.add(sm);
      }
      const fang = cone(0.22, 1.1, basicGlow(new THREE.Color(1.3, 0.4, 1.8)));
      fang.rotation.x = Math.PI;
      fang.position.set(s * 0.45, -0.5, 4.6);
      this.body.add(fang);
    }
    this.legs = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const upper = stick(legMat, 0.35);
        const lower = stick(legMat, 0.25);
        const tip = new THREE.Mesh(GEO.SPHERE_LO, spikeMat);
        tip.scale.setScalar(0.4);
        this.group.add(upper, lower, tip);
        this.legs.push({ side, i, hip: new THREE.Vector3(side * 1.6, 0, 1.8 - i * 1.1), phase: i * Math.PI * 0.5 + (side > 0 ? Math.PI : 0), upper, lower, tip });
      }
    }
    this.pos = new THREE.Vector3(0, 0, -22);
    this.yaw = 0;
    this.bodyY = 5;
    this.walkT = 0;
    this.target = new THREE.Vector3(0, 0, -10);
    this.moving = 0;
  }

  update(dt) {
    const A = this.A;
    this.baseUpdate(dt);
    const t = U.time.value;
    const phase2 = this.frac < 0.5;
    if (phase2 && !this.enraged) {
      this.enraged = true;
      A.say('The spider is angry! Crystal spikes!', '💎');
      sfx.growl();
    }
    const h = nearestHero(A, this.pos);
    this.stateT -= dt;
    let wantY = 5;
    let walkSpeed = 0;
    if (this.state === 'intro' || this.state === 'walk') {
      walkSpeed = phase2 ? 9 : 7;
      tmp.copy(this.target).sub(this.pos).setY(0);
      if (tmp.length() < 1.5) this.newTarget();
      if (this.stateT <= 0) {
        if (this.state === 'intro') { this.state = 'walk'; this.stateT = 1.5; } else this.pick(phase2);
      }
    } else if (this.state === 'webWind') {
      wantY = 6;
      if (this.stateT <= 0) {
        const n = phase2 ? 5 : 3;
        const head = world(this.body, 0, 0.3, 4.4, V());
        if (h) {
          const a0 = Math.atan2(h.pos.z - head.z, h.pos.x - head.x);
          const d = Math.max(8, Math.hypot(h.pos.x - head.x, h.pos.z - head.z));
          for (let i = 0; i < n; i++) {
            const a = a0 + (i - (n - 1) / 2) * 0.2;
            A.fire('web', head.clone(), new THREE.Vector3(Math.cos(a) * 19, (HERO_Y - head.y) * 19 / d, Math.sin(a) * 19), { levelOut: true, life: 4 });
          }
        }
        sfx.spit();
        this.state = 'walk';
        this.stateT = phase2 ? 1.6 : 2.4;
      }
    } else if (this.state === 'leapWind') {
      wantY = 3.2;
      if (this.stateT <= 0) {
        this.state = 'leap';
        this.stateT = 0.9;
        this.leapFrom = this.pos.clone();
        sfx.whoosh(0.6);
      }
    } else if (this.state === 'leap') {
      const k = 1 - this.stateT / 0.9;
      this.pos.lerpVectors(this.leapFrom, this.leapTo, k);
      this.bodyY = 5 + Math.sin(Math.PI * k) * 13;
      wantY = this.bodyY;
      if (this.stateT <= 0) {
        this.pos.copy(this.leapTo);
        this.bodyY = 3.5;
        A.shake(0.9);
        sfx.boom(false);
        if (phase2) A.ringWave(this.pos.x, this.pos.z, { speed: 16, maxR: 34, width: 1.3, gaps: gapsNear(A, this.pos, 2, 0.55), color: new THREE.Color(0.5, 1.3, 1.8) });
        this.state = 'walk';
        this.stateT = 2.2;
        this.newTarget();
      }
    } else if (this.state === 'shards') {
      if (this.stateT <= 0) {
        const n = 16;
        const off = rand(TAU);
        const g0 = (Math.random() * n) | 0;
        for (let i = 0; i < n; i++) {
          if ((i - g0 + n) % n < 3) continue;
          const a = off + (i / n) * TAU;
          A.fire('shard', new THREE.Vector3(this.pos.x + Math.cos(a) * 5, HERO_Y, this.pos.z + Math.sin(a) * 5), new THREE.Vector3(Math.cos(a) * 12, 0, Math.sin(a) * 12));
        }
        sfx.spit();
        this.state = 'walk';
        this.stateT = 2;
      }
    }
    // walking
    let yawWant = this.yaw;
    if (walkSpeed > 0) {
      tmp.copy(this.target).sub(this.pos).setY(0).normalize();
      this.pos.addScaledVector(tmp, walkSpeed * dt);
      yawWant = Math.atan2(tmp.x, tmp.z);
    } else if (h && this.state !== 'leap') {
      yawWant = yawTo(this.pos, h.pos);
    }
    keepIn(this.pos, 36);
    this.moving = damp(this.moving, walkSpeed > 0 ? 1 : 0, 6, dt);
    this.yaw = turn(this.yaw, yawWant, 4, dt);
    if (this.state !== 'leap') this.bodyY = damp(this.bodyY, wantY + Math.sin(t * 6) * 0.15 * this.moving, 6, dt);
    this.body.position.set(this.pos.x, this.bodyY, this.pos.z);
    this.body.rotation.set(this.state === 'webWind' ? -0.25 : 0, this.yaw, 0);
    this.body.updateMatrixWorld();
    if (h) for (const e of this.eyes) e.lookAt(h.pos);

    // legs (procedural)
    this.walkT += dt * (4 + 6 * this.moving);
    const cy = Math.cos(this.yaw);
    const sy = Math.sin(this.yaw);
    const air = this.state === 'leap';
    for (const L of this.legs) {
      const hip = world(this.body, L.hip.x, L.hip.y, L.hip.z, tmp2).clone();
      // outward direction in world (local x side, spread a little front/back)
      const lx = L.side;
      const lz = (1.5 - L.i) * 0.45;
      const ox = lx * cy + lz * sy;
      const oz = -lx * sy + lz * cy;
      const ph = this.walkT + L.phase;
      const stride = Math.sin(ph) * 1.6 * this.moving;
      const lift = Math.max(0, Math.cos(ph)) * 1.8 * this.moving;
      const reach = air ? 5 : 8.5;
      const foot = new THREE.Vector3(hip.x + ox * reach + sy * stride, air ? this.bodyY - 4 : -6.3 + lift, hip.z + oz * reach + cy * stride);
      const knee = new THREE.Vector3((hip.x + foot.x) / 2 + ox * 1.2, Math.max(hip.y, foot.y) + 4.2, (hip.z + foot.z) / 2 + oz * 1.2);
      placeStick(L.upper, hip, knee);
      placeStick(L.lower, knee, foot);
      L.tip.position.copy(foot);
    }

    this.spheres.length = 0;
    this.contacts.length = 0;
    const th = world(this.body, 0, 0, 0.8, V());
    const ab = world(this.body, 0, 1.2, -4.6, V());
    const hd = world(this.body, 0, 0.3, 3.4, V());
    this.spheres.push({ p: th, r: 3.0, owner: this, mult: 1 }, { p: ab, r: 4.2, owner: this, mult: 1 }, { p: hd, r: 1.9, owner: this, mult: 1.3 });
    this.contacts.push({ p: th, r: 2.6 }, { p: ab, r: 3.6 });
    this.center.copy(th);
    if (phase2) this.maybeMinions(dt, 12, 3);
  }

  newTarget() {
    const a = rand(TAU);
    const r = rand(4, 18);
    this.target.set(Math.cos(a) * r, 0, Math.sin(a) * r);
  }

  pick(phase2) {
    const A = this.A;
    const h = nearestHero(A, this.pos);
    if (!h) { this.stateT = 1; return; }
    const opts = phase2 ? ['web', 'leap', 'shards', 'web', 'leap'] : ['web', 'web', 'leap'];
    let p = opts[(Math.random() * opts.length) | 0];
    if (p === this.last && p !== 'web') p = 'web';
    this.last = p;
    if (p === 'web') {
      this.state = 'webWind';
      this.stateT = 0.7;
      if (!this.saidWeb) { this.saidWeb = true; A.say('Sticky webs! They slow you down. Use your bubble!', '🕸️'); }
    } else if (p === 'leap') {
      this.state = 'leapWind';
      this.stateT = 0.9;
      // land near the hero, but not inside the arena edge
      this.leapTo = new THREE.Vector3(h.pos.x, 0, h.pos.z);
      keepIn(this.leapTo, 34);
      A.strike(this.leapTo.x, this.leapTo.z, { delay: 1.8, radius: 6.5, kind: 'land' });
      sfx.warn();
      if (!this.saidLeap) { this.saidLeap = true; A.say('It\'s going to jump on you! Fly out of the red circle!', '⭕'); }
    } else {
      this.state = 'shards';
      this.stateT = 0.6;
    }
  }
}

// =====================================================================
// ZAP JELLYFISH — floating jelly with electric rings and lightning.
// =====================================================================
function jellyMat(a, b) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uA: { value: a }, uB: { value: b }, uFlash: { value: 0 }, uGlow: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); vP = position;
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uA; uniform vec3 uB; uniform float uFlash; uniform float uGlow;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){
        float ndv = abs(dot(vN, vV)); float f = pow(1.0 - ndv, 1.8);
        float rings = 0.5 + 0.5 * sin(vP.y * 9.0 - uTime * 3.0);
        float streaks = pow(0.5 + 0.5 * sin(atan(vP.z, vP.x) * 12.0), 6.0);
        vec3 c = mix(uA, uB, 0.5 + 0.5 * sin(vP.x * 2.0 + uTime));
        vec3 col = c * (f * 1.0 + 0.05 + rings * 0.06 + streaks * 0.12) * uGlow + vec3(uFlash * 0.35);
        gl_FragColor = vec4(col, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

export class ZapJelly extends BossBase {
  constructor(A, emoji = '🪼') {
    super(A);
    this.name = 'Zap Jellyfish';
    this.emoji = emoji;
    this.maxHp = 340;
    this.hp = this.maxHp;
    this.minR = 9;
    const outer = jellyMat(new THREE.Color(0.25, 0.9, 1.4), new THREE.Color(1.1, 0.35, 1.4));
    const inner = jellyMat(new THREE.Color(1.3, 0.3, 1.2), new THREE.Color(0.4, 0.6, 1.6));
    this.mats.push(outer, inner);
    this.outer = outer;
    this.jelly = new THREE.Group();
    this.group.add(this.jelly);
    const bellGeo = new THREE.SphereGeometry(1, 40, 20, 0, TAU, 0, Math.PI * 0.55);
    this.bell = new THREE.Group();
    this.jelly.add(this.bell);
    const b1 = new THREE.Mesh(bellGeo, outer);
    b1.scale.set(6, 4.6, 6);
    this.bell.add(b1);
    const b2 = new THREE.Mesh(bellGeo, inner);
    b2.scale.set(4.2, 3.2, 4.2);
    this.bell.add(b2);
    const organ = glowSprite(new THREE.Color(1.3, 0.4, 1.4), 6, 0.5);
    organ.position.y = 0.5;
    this.bell.add(organ);
    const rimMat = basicGlow(new THREE.Color(0.6, 1.6, 2.0));
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU;
      const m = new THREE.Mesh(GEO.SPHERE_LO, rimMat);
      m.scale.setScalar(0.3);
      m.position.set(Math.cos(a) * 5.9, -0.7, Math.sin(a) * 5.9);
      this.bell.add(m);
    }
    this.eyes = [];
    for (const s of [-1, 1]) {
      const e = makeEye(0.85, new THREE.Color(2.0, 0.4, 1.4));
      e.position.set(s * 1.9, 1.3, 5.4);
      this.bell.add(e);
      this.eyes.push(e);
    }
    this.tents = [];
    const tMat = basicGlow(new THREE.Color(0.5, 1.4, 1.9));
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const segs = [];
      for (let j = 0; j < 14; j++) {
        const m = new THREE.Mesh(GEO.SPHERE_LO, tMat);
        m.scale.setScalar(lerp(0.32, 0.12, j / 13));
        this.group.add(m);
        segs.push(m);
      }
      this.tents.push({ a, segs });
    }
    this.pos = new THREE.Vector3(0, 11, -14);
    this.vel = new THREE.Vector3();
    this.target = new THREE.Vector3(0, 11, 0);
    this.yaw = 0;
    this.squeeze = 0;
    this.flare = 0;
    this.waves = [];
  }

  update(dt) {
    const A = this.A;
    this.baseUpdate(dt);
    const t = U.time.value;
    const phase2 = this.frac < 0.5;
    if (phase2 && !this.enraged) {
      this.enraged = true;
      A.say('Double zaps! Look for the gaps!', '⚡');
      sfx.zap();
    }
    const h = nearestHero(A, this.pos);
    this.stateT -= dt;
    let glow = 1;
    if (this.state === 'intro' || this.state === 'drift') {
      if (this.stateT <= 0) {
        if (this.state === 'intro') { this.state = 'drift'; this.stateT = 1.5; } else this.pick(phase2);
      }
      this.squeeze = damp(this.squeeze, 0.5 + 0.5 * Math.sin(t * 2.2), 4, dt);
    } else if (this.state === 'pulseWind') {
      const k = 1 - this.stateT / 1.1;
      this.squeeze = damp(this.squeeze, k, 8, dt);
      glow = 1 + k * 1.4;
      if (Math.random() < 0.6) {
        const a = rand(TAU);
        A.particles.emit(this.pos.x + Math.cos(a) * 6, this.pos.y + rand(-1, 2), this.pos.z + Math.sin(a) * 6, rand(-3, 3), rand(-3, 3), rand(-3, 3), new THREE.Color(0.6, 1.5, 2), 0.5, 0.3, 2);
      }
      if (this.stateT <= 0) {
        this.release(phase2 ? 2 : 1);
        this.state = 'drift';
        this.stateT = phase2 ? 1.8 : 2.6;
      }
    } else if (this.state === 'zapballs') {
      if (this.stateT <= 0) {
        const n = 10;
        const off = rand(TAU);
        for (let i = 0; i < n; i++) {
          const a = off + (i / n) * TAU;
          A.fire('zap', new THREE.Vector3(this.pos.x + Math.cos(a) * 6, HERO_Y, this.pos.z + Math.sin(a) * 6), new THREE.Vector3(Math.cos(a) * 10, 0, Math.sin(a) * 10));
        }
        sfx.zap();
        this.zapRounds--;
        if (this.zapRounds > 0) this.stateT = 0.7;
        else { this.state = 'drift'; this.stateT = 2.2; }
      }
    }
    // pending second rings
    for (let i = this.waves.length - 1; i >= 0; i--) {
      this.waves[i] -= dt;
      if (this.waves[i] <= 0) {
        this.waves.splice(i, 1);
        this.ring();
      }
    }
    // drifting
    tmp.copy(this.target).sub(this.pos);
    if (tmp.length() < 2) {
      const a = rand(TAU);
      const r = rand(0, 14);
      this.target.set(Math.cos(a) * r, 11, Math.sin(a) * r);
    }
    tmp.normalize().multiplyScalar(this.state === 'drift' ? 4 : 1.5);
    this.vel.lerp(tmp, 1 - Math.exp(-1.5 * dt));
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = 11 + Math.sin(t * 0.8) * 1.2;
    this.jelly.position.copy(this.pos);
    if (h) this.yaw = turn(this.yaw, yawTo(this.pos, h.pos), 1.5, dt);
    this.jelly.rotation.y = this.yaw;
    const sq = this.squeeze;
    this.bell.scale.set(1 + sq * 0.1, 1 - sq * 0.18, 1 + sq * 0.1);
    this.outer.uniforms.uGlow.value = glow;
    if (h) for (const e of this.eyes) e.lookAt(h.pos);
    this.flare = Math.max(0, this.flare - dt * 1.2);

    // tentacles hang and sway; they flare out after a pulse
    this.contacts.length = 0;
    for (const T of this.tents) {
      const a = T.a + this.yaw;
      const bx = this.pos.x + Math.cos(a) * 5;
      const bz = this.pos.z + Math.sin(a) * 5;
      const by = this.pos.y - 0.8;
      for (let j = 0; j < T.segs.length; j++) {
        const k = j / T.segs.length;
        const out = Math.sin(t * 1.5 + j * 0.35 + T.a * 3) * 0.12 * j + this.flare * 0.35 * j;
        const sw = Math.sin(t * 1.1 + j * 0.25 + T.a * 2) * 0.08 * j;
        const p = T.segs[j].position;
        p.set(bx + Math.cos(a) * out - Math.sin(a) * sw, by - j * 1.0 * (1 - this.flare * 0.3 * k), bz + Math.sin(a) * out + Math.cos(a) * sw);
        if (j >= 5 && j % 2 === 0) this.contacts.push({ p, r: 0.9 });
      }
    }
    this.spheres.length = 0;
    this.center.set(this.pos.x, this.pos.y + 0.5, this.pos.z);
    this.spheres.push({ p: this.center, r: 6.2, owner: this, mult: 1 });
    this.organ = this.organ || V();
    this.organ.set(this.pos.x, this.pos.y - 2, this.pos.z);
    this.spheres.push({ p: this.organ, r: 3, owner: this, mult: 1 });
    if (phase2) this.maybeMinions(dt, 12, 3);
  }

  release(n) {
    this.flare = 1;
    this.ring();
    for (let i = 1; i < n; i++) this.waves.push(i * 0.9);
    this.A.shake(0.3);
  }

  ring() {
    const A = this.A;
    sfx.zap();
    A.ringWave(this.pos.x, this.pos.z, { speed: 14, maxR: 50, width: 1.4, gaps: gapsNear(A, this.pos, 2, 0.42), color: new THREE.Color(0.5, 1.4, 2.0) });
  }

  pick(phase2) {
    const A = this.A;
    const h = nearestHero(A, this.pos);
    if (!h) { this.stateT = 1; return; }
    const opts = phase2 ? ['pulse', 'bolts', 'zapballs', 'pulse', 'bolts'] : ['pulse', 'bolts', 'pulse'];
    let p = opts[(Math.random() * opts.length) | 0];
    if (p === this.last) p = opts[(opts.indexOf(p) + 1) % opts.length];
    this.last = p;
    if (p === 'pulse') {
      this.state = 'pulseWind';
      this.stateT = 1.1;
      sfx.warn();
      if (!this.saidPulse) { this.saidPulse = true; A.say('Zap ring! Fly through the gap!', '⚡'); }
    } else if (p === 'bolts') {
      const n = phase2 ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const x = h.pos.x + (i === 0 ? 0 : rand(-10, 10));
        const z = h.pos.z + (i === 0 ? 0 : rand(-10, 10));
        A.strike(x, z, { delay: 1.4 + i * 0.15, radius: 3.6, kind: 'bolt' });
      }
      sfx.warn();
      if (!this.saidBolt) { this.saidBolt = true; A.say('Lightning! Get out of the red circles!', '🌩️'); }
      this.state = 'drift';
      this.stateT = 2.6;
    } else {
      this.state = 'zapballs';
      this.stateT = 0.5;
      this.zapRounds = 2;
    }
  }
}

// =====================================================================
// METEOR GOLEM — a rock giant that throws meteors and smashes.
// =====================================================================
export class MeteorGolem extends BossBase {
  constructor(A) {
    super(A);
    this.name = 'Meteor Golem';
    this.emoji = '🪨';
    this.maxHp = 420;
    this.hp = this.maxHp;
    this.minR = 10;
    const rock = monsterMat(new THREE.Color(0.4, 0.15, 0.05), new THREE.Color(1.6, 0.45, 0.06), { veinAmt: 0.75, base: new THREE.Color(0.03, 0.02, 0.018) });
    this.mats.push(rock);
    this.rockMat = rock;
    this.body = new THREE.Group();
    this.group.add(this.body);
    const chunk = (sx, sy, sz, x, y, z, parent = this.body) => {
      const m = new THREE.Mesh(ROCKY, rock);
      m.scale.set(sx, sy, sz);
      m.position.set(x, y, z);
      m.rotation.set(rand(-0.3, 0.3), rand(TAU), rand(-0.3, 0.3));
      parent.add(m);
      return m;
    };
    chunk(9, 2.2, 9, 0, -1.8, 0); // floating island
    chunk(4.2, 4.6, 3.2, 0, 10, 0); // torso
    chunk(2.0, 1.8, 1.8, 0, 15.6, 0.3); // head
    chunk(2.3, 0.45, 0.9, 0, 16.5, 1.3); // brow
    for (const s of [-1, 1]) {
      chunk(1.8, 3.8, 1.8, s * 2.3, 3.8, 0);
      chunk(1.8, 1.8, 1.8, s * 5.2, 12.8, 0);
      const e = new THREE.Mesh(GEO.SPHERE_LO, basicGlow(new THREE.Color(2.6, 1.0, 0.2)));
      e.scale.set(0.42, 0.3, 0.2);
      e.position.set(s * 0.75, 15.9, 1.95);
      this.body.add(e);
    }
    const belly = glowSprite(new THREE.Color(1.6, 0.5, 0.1), 5, 0.3);
    belly.position.set(0, 9.5, 3);
    this.body.add(belly);
    this.arms = [];
    for (const s of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(s * 5.2, 12.8, 0);
      chunk(1.4, 2.6, 1.4, 0, -2.6, 0, arm);
      const fist = chunk(2.3, 2.3, 2.3, 0, -5.8, 0.3, arm);
      const fg = glowSprite(new THREE.Color(1.6, 0.5, 0.1), 4, 0.25);
      fg.position.copy(fist.position);
      arm.add(fg);
      this.body.add(arm);
      this.arms.push({ arm, fist, fg, side: s, rx: 0 });
    }
    // little lava rocks circling
    this.orbiters = [];
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(ICO, rock);
      m.scale.setScalar(rand(0.5, 1.0));
      this.body.add(m);
      this.orbiters.push({ m, a: (i / 8) * TAU, r: rand(7, 9), y: rand(6, 14) });
    }
    this.held = null;
    this.yaw = 0;
    this.rise = -25;
    this.center.set(0, 10, 0);
  }

  update(dt) {
    const A = this.A;
    this.baseUpdate(dt);
    const t = U.time.value;
    const phase2 = this.frac < 0.5;
    if (phase2 && !this.enraged) {
      this.enraged = true;
      A.say('Meteor shower! Watch the red circles!', '☄️');
      sfx.growl();
    }
    this.rise = damp(this.rise, 0, 1.3, dt);
    this.body.position.y = this.rise + Math.sin(t * 0.8) * 0.4;
    const h = nearestHero(A, this.center);
    if (h) this.yaw = turn(this.yaw, Math.atan2(h.pos.x, h.pos.z), 1.4, dt);
    this.body.rotation.y = this.yaw;
    this.stateT -= dt;
    let rxL = Math.sin(t * 1.2) * 0.15;
    let rxR = -Math.sin(t * 1.2) * 0.15;
    if (this.state === 'intro' || this.state === 'idle') {
      if (this.stateT <= 0) {
        if (this.state === 'intro') { this.state = 'idle'; this.stateT = 1.2; } else this.pick(phase2);
      }
    } else if (this.state === 'throwWind') {
      const a = this.arms[this.throwArm];
      if (this.throwArm === 0) rxL = 2.4; else rxR = 2.4;
      if (!this.held) {
        this.held = new THREE.Mesh(ICO, this.rockMat);
        this.held.scale.setScalar(1.5);
        a.arm.add(this.held);
        this.held.position.set(0, -8, 0.5);
      }
      if (this.stateT <= 0) { this.state = 'throw'; this.stateT = 0.25; }
    } else if (this.state === 'throw') {
      if (this.throwArm === 0) rxL = -1.5; else rxR = -1.5;
      if (this.stateT <= 0.12 && this.held) {
        const a = this.arms[this.throwArm];
        const p = V();
        this.held.getWorldPosition(p);
        a.arm.remove(this.held);
        this.held = null;
        if (h) {
          const d = tmp.copy(h.pos).sub(p);
          const dist = Math.max(6, Math.hypot(d.x, d.z));
          d.y = 0;
          d.normalize().multiplyScalar(18);
          d.y = (HERO_Y - p.y) * 18 / dist;
          A.fire('rock', p, d, { levelOut: true, life: 5 });
        }
        sfx.whoosh(0.4);
      }
      if (this.stateT <= 0) {
        this.throwsLeft--;
        if (this.throwsLeft > 0) { this.throwArm = 1 - this.throwArm; this.state = 'throwWind'; this.stateT = 0.6; } else { this.state = 'idle'; this.stateT = phase2 ? 1.5 : 2.2; }
      }
    } else if (this.state === 'smashWind') {
      rxL = rxR = -2.8;
      for (const a of this.arms) a.fg.material.opacity = 0.3 + 0.5 * Math.abs(Math.sin(t * 12));
      if (this.stateT <= 0) { this.state = 'smash'; this.stateT = 0.22; }
    } else if (this.state === 'smash') {
      rxL = rxR = -0.7;
      if (this.stateT <= 0) {
        A.shake(1.1);
        sfx.boom(true);
        for (const a of this.arms) {
          a.fg.material.opacity = 0.25;
          const p = V();
          a.fist.getWorldPosition(p);
          A.particles.burst(p, { count: 40, speed: 16, colors: [new THREE.Color(1.6, 0.6, 0.1), new THREE.Color(0.5, 0.3, 0.2)], size: 0.8, life: 0.8 });
        }
        const waves = phase2 ? 2 : 1;
        for (let i = 0; i < waves; i++) {
          setTimeout(() => {
            if (this.dead) return;
            A.ringWave(0, 0, { speed: 16, maxR: 50, width: 1.6, gaps: gapsNear(A, this.center, 1, 0.5), color: new THREE.Color(1.8, 0.6, 0.15) });
          }, i * 850);
        }
        this.state = 'idle';
        this.stateT = 2.4;
      }
    }
    this.arms[0].rx = damp(this.arms[0].rx, rxL, this.state === 'smash' || this.state === 'throw' ? 18 : 5, dt);
    this.arms[1].rx = damp(this.arms[1].rx, rxR, this.state === 'smash' || this.state === 'throw' ? 18 : 5, dt);
    for (const a of this.arms) {
      a.arm.rotation.x = a.rx;
      a.arm.rotation.z = a.side * 0.12;
    }
    for (const o of this.orbiters) {
      o.a += dt * 0.6;
      o.m.position.set(Math.cos(o.a) * o.r, o.y + Math.sin(t + o.a) * 0.6, Math.sin(o.a) * o.r);
      o.m.rotation.x += dt;
    }
    this.body.updateMatrixWorld();
    this.spheres.length = 0;
    this.contacts.length = 0;
    this.center.set(0, this.body.position.y + 10, 0);
    this.spheres.push({ p: this.center, r: 4.8, owner: this, mult: 1 });
    const head = world(this.body, 0, 15.6, 0.3, V());
    this.spheres.push({ p: head, r: 2.3, owner: this, mult: 1.3 });
    for (const a of this.arms) {
      const p = V();
      a.fist.getWorldPosition(p);
      this.spheres.push({ p, r: 2.5, owner: this, mult: 1 });
      if (this.state === 'smash') this.contacts.push({ p, r: 2.6 });
    }
    if (phase2) this.maybeMinions(dt, 12, 3);
  }

  pick(phase2) {
    const A = this.A;
    const h = nearestHero(A, this.center);
    if (!h) { this.stateT = 1; return; }
    const opts = phase2 ? ['throw', 'smash', 'shower', 'throw', 'smash'] : ['throw', 'throw', 'smash'];
    let p = opts[(Math.random() * opts.length) | 0];
    if (p === this.last && p !== 'throw') p = 'throw';
    this.last = p;
    if (p === 'throw') {
      this.state = 'throwWind';
      this.stateT = 0.8;
      this.throwArm = Math.random() < 0.5 ? 0 : 1;
      this.throwsLeft = phase2 ? 3 : 1;
    } else if (p === 'smash') {
      this.state = 'smashWind';
      this.stateT = 1.4;
      sfx.growl();
      if (!this.saidSmash) { this.saidSmash = true; A.say('Big smash coming! Fly through the gap in the ring!', '💥'); }
    } else {
      for (let i = 0; i < 6; i++) {
        const x = h.pos.x + (i === 0 ? 0 : rand(-12, 12));
        const z = h.pos.z + (i === 0 ? 0 : rand(-12, 12));
        A.strike(x, z, { delay: 1.6 + i * 0.15, radius: 4, kind: 'meteor' });
      }
      sfx.warn();
      this.state = 'idle';
      this.stateT = 2.8;
    }
  }

  dispose() {
    this.dead = true;
    super.dispose();
  }
}

// =====================================================================
// GHOST WHALE — a spooky whale that sings waves and gulps.
// =====================================================================
function ghostShellMat() {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uFlash: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uFlash; varying vec3 vN; varying vec3 vV;
      void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.5); float w = 0.75 + 0.25 * sin(uTime * 2.0 + vN.y * 6.0);
        gl_FragColor = vec4(vec3(0.45, 0.75, 1.2) * f * w * 0.9 + vec3(uFlash * 0.2), 1.0); }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
}

export class GhostWhale extends BossBase {
  constructor(A) {
    super(A);
    this.name = 'Ghost Whale';
    this.emoji = '🐋';
    this.maxHp = 380;
    this.hp = this.maxHp;
    this.minR = 3;
    const skin = monsterMat(new THREE.Color(0.45, 0.75, 1.25), new THREE.Color(0.6, 0.8, 1.3), { veinAmt: 0.6, base: new THREE.Color(0.012, 0.02, 0.04) });
    const shell = ghostShellMat();
    this.mats.push(skin, shell);
    const whale = new THREE.Group();
    this.group.add(whale);
    this.whale = whale;
    const part = (geo, mat, sx, sy, sz, x, y, z, parent = whale) => {
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(sx, sy, sz);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    part(GEO.SPHERE, skin, 4.2, 3.6, 10.5, 0, 0, 0);
    part(GEO.SPHERE, shell, 4.6, 4.0, 11.2, 0, 0, 0);
    this.jaw = new THREE.Group();
    this.jaw.position.set(0, -1.5, 4.0);
    whale.add(this.jaw);
    part(GEO.SPHERE, skin, 3.6, 1.1, 6, 0, -0.3, 1.8, this.jaw);
    this.mouthGlow = glowSprite(new THREE.Color(0.5, 0.8, 1.4), 6, 0);
    this.mouthGlow.position.set(0, -1.2, 7);
    whale.add(this.mouthGlow);
    this.eyes = [];
    for (const s of [-1, 1]) {
      const e = makeEye(0.8, new THREE.Color(0.5, 1.6, 2.0));
      e.position.set(s * 3.3, 0.4, 6.0);
      whale.add(e);
      this.eyes.push(e);
      const fin = part(GEO.SPHERE, skin, 3.2, 0.3, 1.6, s * 4.6, -1.7, 2.5);
      fin.rotation.z = s * 0.5;
      fin.rotation.y = s * 0.4;
    }
    const dorsal = cone(0.6, 2.4, skin);
    dorsal.rotation.x = -0.7;
    dorsal.position.set(0, 3.2, -2.5);
    whale.add(dorsal);
    for (let i = 0; i < 10; i++) {
      const sp = glowSprite(new THREE.Color(0.5, 1.0, 1.6), rand(0.6, 1.2), 0.8);
      const s = i % 2 ? 1 : -1;
      sp.position.set(s * 3.6, rand(-1.5, 1), rand(-6, 5));
      whale.add(sp);
    }
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0, -9.5);
    whale.add(this.tail);
    part(GEO.SPHERE, skin, 2.2, 2.0, 3.6, 0, 0, -1.5, this.tail);
    const tail2 = new THREE.Group();
    tail2.position.set(0, 0, -3.8);
    this.tail.add(tail2);
    this.tail2 = tail2;
    part(GEO.SPHERE, skin, 1.4, 1.3, 3, 0, 0, -1.2, tail2);
    part(GEO.SPHERE, skin, 6.5, 0.35, 2.2, 0, 0, -3.6, tail2);
    part(GEO.SPHERE, shell, 7, 0.6, 2.6, 0, 0, -3.6, tail2);

    this.pos = new THREE.Vector3(0, 8, -40);
    this.vel = new THREE.Vector3(1, 0, 0);
    this.t = rand(10);
    this.headP = V();
    this.tailP = V();
  }

  update(dt) {
    const A = this.A;
    this.baseUpdate(dt);
    const t = U.time.value;
    const phase2 = this.frac < 0.5;
    if (phase2 && !this.enraged) {
      this.enraged = true;
      A.say('The whale is singing louder! Find the gaps!', '🎵');
      sfx.moan();
    }
    const h = nearestHero(A, this.pos);
    this.t += dt * (phase2 ? 1.2 : 1);
    const want = tmp2.set(30 * Math.cos(this.t * 0.3), 7.5 + 2 * Math.sin(this.t * 0.7), 30 * Math.sin(this.t * 0.3));
    let speed = phase2 ? 12 : 10;
    let k = 1.6;
    let jawOpen = 0.05;
    this.stateT -= dt;
    if (this.state === 'intro' || this.state === 'swim') {
      if (this.stateT <= 0) {
        if (this.state === 'intro') { this.state = 'swim'; this.stateT = 1.5; } else this.pick(phase2);
      }
    } else if (this.state === 'song') {
      speed = 5;
      jawOpen = 0.45;
      this.mouthGlow.material.opacity = 0.8;
      if (this.stateT <= 0) {
        this.sing();
        this.songsLeft--;
        if (this.songsLeft > 0) this.stateT = 0.9;
        else { this.state = 'swim'; this.stateT = 2.4; this.mouthGlow.material.opacity = 0; }
      }
    } else if (this.state === 'ghosts') {
      speed = 6;
      jawOpen = 0.4;
      if (this.stateT <= 0) {
        const mouth = world(this.whale, 0, -1.5, 8, V());
        const n = phase2 ? 5 : 3;
        for (let i = 0; i < n; i++) if (A.minionCount() < 7) A.spawnMinion(mouth.clone().add(new THREE.Vector3(rand(-3, 3), rand(-1, 1), rand(-3, 3))), 'ghost');
        sfx.moan();
        this.state = 'swim';
        this.stateT = 2.6;
      }
    } else if (this.state === 'gulpWind') {
      speed = 3;
      jawOpen = 0.2;
      if (h) want.copy(this.pos).add(tmp3.set(Math.cos(this.gulpAng), 0, Math.sin(this.gulpAng)).multiplyScalar(4)).setY(9);
      k = 3;
      for (const e of this.eyes) e.userData.irisMat.color.setRGB(2.5, 0.4, 0.3);
      if (this.stateT <= 0) {
        this.state = 'gulp';
        this.stateT = 1.7;
        this.vel.set(Math.cos(this.gulpAng) * 34, 0, Math.sin(this.gulpAng) * 34);
        sfx.moan();
      }
    } else if (this.state === 'gulp') {
      jawOpen = 0.6;
      this.pos.addScaledVector(this.vel, dt);
      this.pos.y = damp(this.pos.y, HERO_Y + 0.5, 4, dt);
      if (this.stateT <= 0) {
        this.state = 'swim';
        this.stateT = 2.4;
        A.removeWarn(this.warn);
        for (const e of this.eyes) e.userData.irisMat.color.copy(e.userData.baseIris);
      }
    }
    if (this.state !== 'gulp') steer(this.pos, this.vel, want, speed, k, dt);
    keepIn(this.pos, 42);
    this.whale.position.copy(this.pos);
    if (this.vel.lengthSq() > 0.3) this.whale.lookAt(tmp3.copy(this.pos).add(this.vel));
    this.jaw.rotation.x = damp(this.jaw.rotation.x, jawOpen, 5, dt);
    this.tail.rotation.x = Math.sin(t * 2) * 0.25;
    this.tail2.rotation.x = Math.sin(t * 2 - 0.8) * 0.35;
    if (h) for (const e of this.eyes) e.lookAt(h.pos);
    if (Math.random() < 0.5) {
      const p = world(this.whale, rand(-3, 3), rand(-2, 2), rand(-8, 4), V());
      A.particles.emit(p.x, p.y, p.z, rand(-0.5, 0.5), rand(0.5, 1.5), rand(-0.5, 0.5), new THREE.Color(0.4, 0.7, 1.1), rand(0.5, 1.2), 1.2, 0.5);
    }
    this.whale.updateMatrixWorld();
    world(this.whale, 0, 0, 6.5, this.headP);
    world(this.whale, 0, 0, -11, this.tailP);
    this.spheres.length = 0;
    this.contacts.length = 0;
    this.center.copy(this.pos);
    this.spheres.push({ p: this.center, r: 4.6, owner: this, mult: 1 }, { p: this.headP, r: 3.8, owner: this, mult: 1.2 }, { p: this.tailP, r: 2.8, owner: this, mult: 0.8 });
    if (this.state === 'gulp') this.contacts.push({ p: this.center, r: 3.8 }, { p: this.headP, r: 3.4 });
  }

  sing() {
    const A = this.A;
    sfx.moan();
    A.ringWave(this.pos.x, this.pos.z, { speed: 13, maxR: 60, width: 1.5, gaps: gapsNear(A, this.pos, 2, 0.5), color: new THREE.Color(0.6, 1.0, 1.8) });
    for (let i = 0; i < 12; i++) A.particles.emit(this.pos.x, this.pos.y, this.pos.z, rand(-8, 8), rand(2, 6), rand(-8, 8), new THREE.Color().setHSL(rand(0.5, 0.7), 0.8, 0.7), 0.8, 1.2, 1);
  }

  pick(phase2) {
    const A = this.A;
    const h = nearestHero(A, this.pos);
    if (!h) { this.stateT = 1; return; }
    const opts = phase2 ? ['song', 'gulp', 'ghosts', 'song', 'gulp'] : ['song', 'ghosts', 'gulp', 'song'];
    let p = opts[(Math.random() * opts.length) | 0];
    if (p === this.last) p = opts[(opts.indexOf(p) + 1) % opts.length];
    this.last = p;
    if (p === 'song') {
      this.state = 'song';
      this.stateT = 0.9;
      this.songsLeft = phase2 ? 2 : 1;
      if (!this.saidSong) { this.saidSong = true; A.say('A whale song wave! Fly through the gap!', '🎵'); }
    } else if (p === 'ghosts') {
      this.state = 'ghosts';
      this.stateT = 0.8;
      if (!this.saidGhost) { this.saidGhost = true; A.say('Little ghosts! Pop them before they get you!', '👻'); }
    } else {
      this.state = 'gulpWind';
      this.stateT = 1.3;
      this.gulpAng = Math.atan2(h.pos.z - this.pos.z, h.pos.x - this.pos.x);
      this.warn = A.lineWarn(this.pos.x, this.pos.z, this.gulpAng, 70, 7);
      sfx.warn();
      if (!this.saidGulp) { this.saidGulp = true; A.say('It wants to gulp you! Get off the red line!', '🟥'); }
    }
  }

  dispose() {
    this.A.removeWarn(this.warn);
    super.dispose();
  }
}

// =====================================================================
// ROBOT MOON SHARK — circles you, fires fin lasers, charges.
// =====================================================================
export class RobotShark extends BossBase {
  constructor(A) {
    super(A);
    this.name = 'Robot Moon Shark';
    this.emoji = '🦈';
    this.maxHp = 400;
    this.hp = this.maxHp;
    this.minR = 3;
    const metal = monsterMat(new THREE.Color(0.22, 0.38, 0.62), new THREE.Color(0.15, 0.9, 1.3), { veinAmt: 0.55, base: new THREE.Color(0.045, 0.05, 0.065) });
    this.mats.push(metal);
    const red = basicGlow(new THREE.Color(2.6, 0.15, 0.15));
    const shark = new THREE.Group();
    this.group.add(shark);
    this.shark = shark;
    const part = (geo, mat, sx, sy, sz, x, y, z, parent = shark) => {
      const m = new THREE.Mesh(geo, mat);
      m.scale.set(sx, sy, sz);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    part(GEO.SPHERE, metal, 2.6, 2.4, 7.5, 0, 0, 0);
    part(GEO.SPHERE, metal, 1.8, 1.3, 3.2, 0, -0.2, 6.0);
    part(BOX, red, 3.1, 0.3, 0.7, 0, 0.55, 5.6);
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(GEO.SPHERE_LO, red);
      e.scale.setScalar(0.35);
      e.position.set(s * 1.55, 0.55, 5.6);
      shark.add(e);
      for (let g = 0; g < 3; g++) part(BOX, basicGlow(new THREE.Color(0.3, 1.5, 2.0)), 0.08, 1.2, 0.12, s * 2.45, -0.2, 2.2 + g * 0.6);
      const fin = part(GEO.SPHERE, metal, 3.2, 0.25, 1.4, s * 3.0, -0.9, 1.6);
      fin.rotation.z = -s * 0.35;
      fin.rotation.y = s * 0.4;
      const cannon = part(CYL, metal, 0.28, 1.4, 0.28, s * 5.4, -1.8, 1.8);
      cannon.rotation.x = Math.PI / 2;
    }
    for (let i = 0; i < 10; i++) {
      const tth = cone(0.13, 0.4, basicGlow(new THREE.Color(1.5, 1.5, 1.6)));
      tth.rotation.x = Math.PI;
      const k = i / 9;
      tth.position.set(lerp(-1.2, 1.2, k), -0.85, 6.4 + Math.sin(k * Math.PI) * 0.9);
      shark.add(tth);
    }
    const dorsal = part(GEO.CONE, metal, 0.3, 3.6, 1.4, 0, 1.9, 0);
    dorsal.rotation.x = -0.5;
    this.tips = [];
    for (const s of [-1, 1]) {
      const g = glowSprite(new THREE.Color(2.0, 0.2, 0.2), 1.2, 0.6);
      g.position.set(s * 5.4, -1.8, 2.6);
      shark.add(g);
      this.tips.push(g);
    }
    this.tail = new THREE.Group();
    this.tail.position.set(0, 0, -7);
    shark.add(this.tail);
    part(GEO.SPHERE, metal, 1.4, 1.4, 3.2, 0, 0, -1.8, this.tail);
    const tf1 = part(GEO.SPHERE, metal, 0.25, 3.2, 1.4, 0, 2.2, -4, this.tail);
    tf1.rotation.x = -0.5;
    const tf2 = part(GEO.SPHERE, metal, 0.25, 2.0, 1.2, 0, -1.5, -3.8, this.tail);
    tf2.rotation.x = 0.5;
    this.jets = [];
    for (const s of [-1, 1]) {
      const j = glowSprite(new THREE.Color(0.4, 1.4, 2.0), 1.6, 0.8);
      j.position.set(s * 0.7, 0, -5.4);
      this.tail.add(j);
      this.jets.push(j);
    }
    this.pos = new THREE.Vector3(30, 4, -20);
    this.vel = new THREE.Vector3(-1, 0, 0);
    this.orbit = 0;
    this.headP = V();
    this.tailP = V();
    this.fireT = 0;
  }

  update(dt) {
    const A = this.A;
    this.baseUpdate(dt);
    const t = U.time.value;
    const phase2 = this.frac < 0.5;
    if (phase2 && !this.enraged) {
      this.enraged = true;
      A.say('Torpedoes! Blast them or use your bubble!', '🚀');
      sfx.growl();
    }
    const h = nearestHero(A, this.pos);
    this.orbit += dt * (phase2 ? 0.7 : 0.55);
    const c = h ? tmp3.copy(h.pos).multiplyScalar(0.3) : tmp3.set(0, 0, 0);
    const want = tmp2.set(c.x + Math.cos(this.orbit) * 21, 4.5 + Math.sin(t) * 0.8, c.z + Math.sin(this.orbit) * 21);
    keepIn(want, 40);
    let speed = phase2 ? 18 : 15;
    let k = 2;
    this.stateT -= dt;
    let tipGlow = 0.5;
    if (this.state === 'intro' || this.state === 'circle') {
      if (this.stateT <= 0) {
        if (this.state === 'intro') { this.state = 'circle'; this.stateT = 1.5; } else this.pick(phase2);
      }
    } else if (this.state === 'laserWind') {
      tipGlow = 0.6 + 0.6 * Math.abs(Math.sin(t * 20));
      if (this.stateT <= 0) { this.state = 'lasers'; this.stateT = 1.0; this.shotsLeft = phase2 ? 9 : 6; this.fireT = 0; }
    } else if (this.state === 'lasers') {
      tipGlow = 1.4;
      this.fireT -= dt;
      if (this.fireT <= 0 && this.shotsLeft > 0 && h) {
        this.fireT = 0.15;
        const tip = this.tips[this.shotsLeft % 2];
        const p = V();
        tip.getWorldPosition(p);
        const d = tmp.copy(h.pos).addScaledVector(h.vel, 0.3).sub(p).normalize().multiplyScalar(34);
        A.fire('laser', p, d, { levelOut: true, life: 2.5 });
        sfx.howl();
        this.shotsLeft--;
      }
      if (this.shotsLeft <= 0) { this.state = 'circle'; this.stateT = phase2 ? 1.6 : 2.4; }
    } else if (this.state === 'chargeWind') {
      speed = 2;
      k = 4;
      want.copy(this.pos).add(tmp3.set(Math.cos(this.chargeAng), 0, Math.sin(this.chargeAng)).multiplyScalar(3));
      for (const j of this.jets) j.scale.setScalar(1.6 + Math.random() * 1.5);
      if (this.stateT <= 0) {
        this.state = 'charge';
        this.stateT = 1.3;
        this.vel.set(Math.cos(this.chargeAng) * 42, 0, Math.sin(this.chargeAng) * 42);
        sfx.whoosh(0.8);
      }
    } else if (this.state === 'charge') {
      this.pos.addScaledVector(this.vel, dt);
      this.pos.y = damp(this.pos.y, HERO_Y, 6, dt);
      if (this.stateT <= 0) {
        this.state = 'circle';
        this.stateT = 2.2;
        A.removeWarn(this.warn);
      }
    } else if (this.state === 'torpedo') {
      if (this.stateT <= 0) {
        for (const s of [-1, 1]) {
          const p = world(this.shark, s * 1.5, 2.6, -1, V());
          A.fire('torpedo', p, new THREE.Vector3(s * 4, 6, 0), { homing: 1.5, speed: 13, life: 5.5 });
        }
        sfx.spit();
        this.state = 'circle';
        this.stateT = 2.6;
      }
    }
    if (this.state !== 'charge') steer(this.pos, this.vel, want, speed, k, dt);
    keepIn(this.pos, 42);
    this.shark.position.copy(this.pos);
    if (this.vel.lengthSq() > 0.3) this.shark.lookAt(tmp3.copy(this.pos).add(this.vel));
    this.tail.rotation.y = Math.sin(t * 5) * 0.3;
    for (const tp of this.tips) tp.material.opacity = Math.min(1, tipGlow);
    if (this.state !== 'chargeWind') for (const j of this.jets) j.scale.setScalar(1.4 + Math.random() * 0.4);
    if (Math.random() < 0.7) {
      const p = world(this.shark, rand(-0.7, 0.7), 0, -12.5, V());
      A.particles.emit(p.x, p.y, p.z, rand(-1, 1), rand(-1, 1), rand(-1, 1), new THREE.Color(0.4, 1.2, 1.8), 0.5, 0.5, 2);
    }
    this.shark.updateMatrixWorld();
    world(this.shark, 0, 0, 6, this.headP);
    world(this.shark, 0, 0, -9, this.tailP);
    this.spheres.length = 0;
    this.contacts.length = 0;
    this.center.copy(this.pos);
    this.spheres.push({ p: this.center, r: 3.2, owner: this, mult: 1 }, { p: this.headP, r: 2.3, owner: this, mult: 1.2 }, { p: this.tailP, r: 2.0, owner: this, mult: 0.8 });
    if (this.state === 'charge') this.contacts.push({ p: this.center, r: 2.8 }, { p: this.headP, r: 2.2 });
    if (phase2) this.maybeMinions(dt, 13, 2);
  }

  pick(phase2) {
    const A = this.A;
    const h = nearestHero(A, this.pos);
    if (!h) { this.stateT = 1; return; }
    const opts = phase2 ? ['lasers', 'charge', 'torpedo', 'lasers', 'charge'] : ['lasers', 'lasers', 'charge'];
    let p = opts[(Math.random() * opts.length) | 0];
    if (p === this.last && p !== 'lasers') p = 'lasers';
    this.last = p;
    if (p === 'lasers') {
      this.state = 'laserWind';
      this.stateT = 0.7;
      sfx.warn();
      if (!this.saidLaser) { this.saidLaser = true; A.say('Laser fins! Keep zooming around!', '🔴'); }
    } else if (p === 'charge') {
      this.state = 'chargeWind';
      this.stateT = 1.1;
      this.chargeAng = Math.atan2(h.pos.z - this.pos.z, h.pos.x - this.pos.x);
      this.warn = A.lineWarn(this.pos.x, this.pos.z, this.chargeAng, 60, 5);
      sfx.warn();
      if (!this.saidCharge) { this.saidCharge = true; A.say('The shark is charging! Get off the red line!', '🟥'); }
    } else {
      this.state = 'torpedo';
      this.stateT = 0.4;
    }
  }

  dispose() {
    this.A.removeWarn(this.warn);
    super.dispose();
  }
}
