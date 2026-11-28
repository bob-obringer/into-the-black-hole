import * as THREE from 'three';
import { U, rand, clamp, damp, lerp, TAU } from './core.js';
import { monsterMat, makeEye, cone, basicGlow, GEO, beamMat, BEAM_GEO, placeBeam, distToSegment } from './monsters.js';
import { glowSprite, TEX } from './fx.js';
import { sfx } from './audio.js';

const V = () => new THREE.Vector3();

// striped red warning texture (hazard stripes with soft edges)
let warnTex = null;
function WARN_TEX() {
  if (warnTex) return warnTex;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const g = c.getContext('2d');
  for (let x = -64; x < 320; x += 32) {
    g.fillStyle = 'rgba(255,255,255,0.9)';
    g.beginPath();
    g.moveTo(x, 0); g.lineTo(x + 16, 0); g.lineTo(x + 32, 64); g.lineTo(x + 16, 64);
    g.fill();
  }
  g.globalCompositeOperation = 'destination-in';
  const gr = g.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.25)');
  gr.addColorStop(0.15, 'rgba(0,0,0,1)');
  gr.addColorStop(0.85, 'rgba(0,0,0,1)');
  gr.addColorStop(1, 'rgba(0,0,0,0.25)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 64);
  g.globalCompositeOperation = 'destination-over';
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.fillRect(0, 0, 256, 64);
  warnTex = new THREE.CanvasTexture(c);
  warnTex.wrapS = THREE.RepeatWrapping;
  warnTex.repeat.set(5, 1);
  warnTex.colorSpace = THREE.SRGBColorSpace;
  return warnTex;
}
const tmp = V();
const tmp2 = V();

function nearestHero(A, p) {
  let best = null;
  let bd = Infinity;
  for (const h of A.targets()) {
    const d = h.pos.distanceToSquared(p);
    if (d < bd) { bd = d; best = h; }
  }
  return best;
}

class BossBase {
  constructor(A) {
    this.A = A;
    this.group = new THREE.Group();
    A.group.add(this.group);
    this.spheres = [];
    this.contacts = [];
    this.center = new THREE.Vector3(0, 6, 0);
    this.state = 'intro';
    this.stateT = 2.5;
    this.attackT = 2;
    this.mats = [];
    this.flash = 0;
    this.dead = false;
    this.minionT = 12;
    this.minR = 9;
  }
  get frac() { return this.hp / this.maxHp; }
  hurt(dmg) {
    if (this.dead) return;
    this.hp = Math.max(0, this.hp - dmg);
    this.flash = Math.min(1, this.flash + 0.25);
    if (Math.random() < 0.3) sfx.bossHurt();
  }
  baseUpdate(dt) {
    this.flash = Math.max(0, this.flash - dt * 7);
    for (const m of this.mats) m.uniforms.uFlash.value = this.flash * 0.6;
  }
  maybeMinions(dt, every, max) {
    this.minionT -= dt;
    if (this.minionT <= 0) {
      this.minionT = every;
      if (this.A.minionCount() < max) {
        const p = this.center.clone();
        p.y = 3;
        this.A.spawnMinion(p.add(new THREE.Vector3(rand(-4, 4), 0, rand(-4, 4))));
      }
    }
  }
  dispose() {
    this.A.group.remove(this.group);
  }
}

// =====================================================================
// 1. VOID SERPENT — a huge eel of dark light that spits comets.
// =====================================================================
export class Serpent extends BossBase {
  constructor(A) {
    super(A);
    this.name = 'Void Serpent';
    this.emoji = '🐍';
    this.maxHp = 300;
    this.hp = this.maxHp;
    this.minR = 7;
    const rim = new THREE.Color(0.25, 0.55, 1.2);
    const vein = new THREE.Color(0.9, 0.3, 1.6);
    const skin = monsterMat(rim, vein, { veinAmt: 1.2 });
    const headSkin = monsterMat(new THREE.Color(0.4, 0.7, 1.3), vein, { veinAmt: 1.3 });
    this.mats.push(skin, headSkin);
    this.skin = skin;
    this.headSkin = headSkin;

    // head
    const head = new THREE.Group();
    const skull = new THREE.Mesh(GEO.SPHERE, headSkin);
    skull.scale.set(1.5, 1.15, 2.1);
    head.add(skull);
    const snout = new THREE.Mesh(GEO.SPHERE, headSkin);
    snout.scale.set(1.0, 0.7, 1.3);
    snout.position.set(0, -0.1, 1.5);
    head.add(snout);
    const jaw = new THREE.Group();
    jaw.position.set(0, -0.45, 0.2);
    const jawM = new THREE.Mesh(GEO.SPHERE, headSkin);
    jawM.scale.set(1.15, 0.45, 2.0);
    jawM.position.set(0, -0.2, 0.9);
    jaw.add(jawM);
    head.add(jaw);
    const fangMat = basicGlow(new THREE.Color(1.6, 1.5, 1.8));
    for (const s of [-1, 1]) {
      const f = cone(0.13, 0.65, fangMat);
      f.rotation.x = Math.PI;
      f.position.set(s * 0.5, -0.45, 2.2);
      head.add(f);
      const f2 = cone(0.1, 0.45, fangMat);
      f2.position.set(s * 0.42, -0.4, 1.4);
      jaw.add(f2);
      const horn = cone(0.28, 1.8, headSkin);
      horn.rotation.x = -2.1;
      horn.rotation.z = s * 0.35;
      horn.position.set(s * 0.75, 0.75, -0.5);
      head.add(horn);
      const eye = makeEye(0.42, new THREE.Color(1.6, 1.8, 0.3), { slit: true });
      eye.position.set(s * 0.95, 0.5, 1.1);
      head.add(eye);
      (this.eyes ||= []).push(eye);
    }
    this.mouthGlow = glowSprite(new THREE.Color(1.0, 0.5, 1.2), 3.5, 0);
    this.mouthGlow.position.set(0, -0.4, 2.4);
    head.add(this.mouthGlow);
    head.scale.setScalar(1.5);
    this.group.add(head);
    this.head = head;
    this.jaw = jaw;

    // body
    this.segs = [];
    const N = 28;
    const spikeMat = basicGlow(new THREE.Color(0.7, 0.4, 1.8));
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1);
      const r = lerp(1.9, 0.45, Math.pow(k, 0.9));
      const m = new THREE.Group();
      const ball = new THREE.Mesh(GEO.SPHERE_LO, skin);
      ball.scale.setScalar(r);
      m.add(ball);
      const sp = cone(r * 0.35, r * 1.1, spikeMat);
      sp.position.y = r * 0.75;
      sp.rotation.x = -0.5;
      m.add(sp);
      if (i % 3 === 1) {
        const bg = glowSprite(new THREE.Color().setHSL(k, 1, 0.6), r * 3.2, 0.45);
        bg.position.y = -r * 0.4;
        m.add(bg);
      }
      m.position.set(-i * 1.5 - 4, 3, -34);
      this.group.add(m);
      this.segs.push({ m, r, pos: m.position });
    }
    const tailGlow = glowSprite(new THREE.Color(0.5, 0.6, 1.5), 4, 0.6, TEX.flare);
    this.segs[N - 1].m.add(tailGlow);

    this.headPos = new THREE.Vector3(0, 3, -34);
    this.headVel = new THREE.Vector3(-1, 0, 0);
    this.t = rand(10);
    this.speedMul = 1;
    this.lungeTarget = V();
    this.queue = [];
    this.center.copy(this.headPos);
    this.head.position.copy(this.headPos);
  }

  update(dt) {
    const A = this.A;
    this.baseUpdate(dt);
    const phase2 = this.frac < 0.5;
    if (phase2 && !this.enraged) {
      this.enraged = true;
      this.speedMul = 1.3;
      A.say('The serpent is angry! Use your bubble shield!', '🫧');
      sfx.growl();
    }
    this.t += dt * this.speedMul;
    const t = this.t;
    // path it likes to swim
    const want = tmp.set(25 * Math.sin(t * 0.3), 3.2 + 2.0 * Math.sin(t * 0.85), 21 * Math.sin(t * 0.46 + 1));
    let speed = 15 * this.speedMul;
    let steer = 2.2;
    this.stateT -= dt;

    if (this.state === 'intro') {
      speed = 13;
      if (this.stateT <= 0) { this.state = 'swim'; this.stateT = 2; }
    } else if (this.state === 'swim') {
      if (this.stateT <= 0) this.pickAttack(phase2);
    } else if (this.state === 'spit') {
      speed *= 0.5;
      const k = 1 - this.stateT / 0.75;
      this.jaw.rotation.x = k * 0.55;
      this.mouthGlow.material.opacity = k;
      const h = nearestHero(A, this.headPos);
      if (h) want.copy(this.headPos).add(tmp2.copy(h.pos).sub(this.headPos).setY(0).normalize().multiplyScalar(10));
      steer = 4;
      if (this.stateT <= 0) {
        this.fireSpit(this.spitCount);
        this.jaw.rotation.x = 0.2;
        this.mouthGlow.material.opacity = 0;
        this.state = 'swim';
        this.stateT = phase2 ? rand(1.4, 2.2) : rand(2.2, 3.2);
      }
    } else if (this.state === 'lungeWind') {
      speed = 3;
      want.copy(this.headPos).add(new THREE.Vector3(0, 3, 0));
      steer = 3;
      this.head.position.x += Math.sin(U.time.value * 60) * 0.06;
      this.setEyeHot(1);
      if (this.stateT <= 0) {
        this.state = 'lunge';
        this.stateT = 1.1;
        sfx.hiss();
        const dir = tmp2.copy(this.lungeTarget).sub(this.headPos).setY(0).normalize();
        this.headVel.copy(dir).multiplyScalar(44);
        this.headVel.y = (3 - this.headPos.y) * 1.5;
      }
    } else if (this.state === 'lunge') {
      this.headPos.addScaledVector(this.headVel, dt);
      this.headVel.y *= Math.exp(-3 * dt);
      this.jaw.rotation.x = 0.6;
      if (this.stateT <= 0) {
        this.state = 'swim';
        this.stateT = phase2 ? 1.5 : 2.5;
        this.setEyeHot(0);
        this.jaw.rotation.x = 0.1;
      }
    } else if (this.state === 'ring') {
      speed = 4;
      want.set(this.headPos.x * 0.98, 9, this.headPos.z * 0.98);
      const k = 1 - this.stateT / 1.2;
      this.mouthGlow.material.opacity = k;
      this.jaw.rotation.x = k * 0.7;
      if (this.stateT <= 0) {
        const n = 14;
        const off = rand(TAU);
        for (let i = 0; i < n; i++) {
          const a = off + (i / n) * TAU;
          const p = new THREE.Vector3(this.headPos.x, 3, this.headPos.z);
          A.fire('comet', p, new THREE.Vector3(Math.cos(a) * 13, 0, Math.sin(a) * 13));
        }
        sfx.spit();
        this.mouthGlow.material.opacity = 0;
        this.state = 'swim';
        this.stateT = 2;
      }
    }

    if (this.state !== 'lunge') {
      // steer the head toward where it wants to go
      tmp2.copy(want).sub(this.headPos);
      const dist = tmp2.length();
      tmp2.normalize().multiplyScalar(Math.min(speed, dist * 3));
      this.headVel.lerp(tmp2, 1 - Math.exp(-steer * dt));
      this.headPos.addScaledVector(this.headVel, dt);
    }
    // keep inside the arena
    const rr = Math.hypot(this.headPos.x, this.headPos.z);
    if (rr > 40) { this.headPos.x *= 40 / rr; this.headPos.z *= 40 / rr; }
    this.headPos.y = clamp(this.headPos.y, 0.5, 12);

    this.head.position.copy(this.headPos);
    if (this.headVel.lengthSq() > 0.5) {
      tmp2.copy(this.headPos).add(this.headVel);
      this.head.lookAt(tmp2);
    }
    // body follows like a chain
    let prev = this.headPos;
    let prevR = 2.4;
    for (let i = 0; i < this.segs.length; i++) {
      const s = this.segs[i];
      const L = (prevR + s.r) * 0.62;
      tmp2.copy(s.pos).sub(prev);
      const d = tmp2.length() || 1;
      s.pos.copy(prev).addScaledVector(tmp2, L / d);
      s.pos.y += Math.sin(this.t * 3 - i * 0.5) * 0.04;
      s.m.lookAt(prev);
      prev = s.pos;
      prevR = s.r;
    }
    // eyes glare at the nearest hero
    const h = nearestHero(A, this.headPos);
    if (h) for (const e of this.eyes) e.lookAt(h.pos);

    // hit areas
    this.spheres.length = 0;
    this.spheres.push({ p: this.headPos, r: 3.0, owner: this, mult: 1.25 });
    for (let i = 0; i < this.segs.length; i += 2) this.spheres.push({ p: this.segs[i].pos, r: this.segs[i].r * 1.2 + 0.3, owner: this, mult: 0.8 });
    this.contacts.length = 0;
    this.contacts.push({ p: this.headPos, r: 2.6 });
    this.center.copy(this.segs[6].pos);
    if (phase2) this.maybeMinions(dt, 11, 3);
  }

  setEyeHot(v) {
    for (const e of this.eyes) e.userData.irisMat.color.copy(e.userData.baseIris).lerp(new THREE.Color(2.5, 0.2, 0.15), v);
    this.headSkin.uniforms.uHot.value = v * 0.6;
  }

  pickAttack(phase2) {
    const A = this.A;
    const opts = phase2 ? ['spit3', 'lunge', 'ring', 'spit3', 'lunge'] : ['spit', 'spit', 'lunge', 'spit'];
    let pick = opts[(Math.random() * opts.length) | 0];
    if (pick === this.lastPick && pick === 'lunge') pick = phase2 ? 'spit3' : 'spit';
    this.lastPick = pick;
    if (pick === 'spit' || pick === 'spit3') {
      this.state = 'spit';
      this.stateT = 0.75;
      this.spitCount = pick === 'spit3' ? 3 : 1;
    } else if (pick === 'lunge') {
      const h = nearestHero(A, this.headPos);
      if (!h) { this.stateT = 1; return; }
      this.state = 'lungeWind';
      this.stateT = 1.1;
      this.lungeTarget.copy(h.pos);
      sfx.warn();
      if (!this.saidLunge) { this.saidLunge = true; A.say('It\'s going to charge! Zoom out of the way!', '💨'); }
    } else {
      this.state = 'ring';
      this.stateT = 1.2;
      sfx.warn();
    }
  }

  fireSpit(n) {
    const A = this.A;
    const h = nearestHero(A, this.headPos);
    if (!h) return;
    const mouth = new THREE.Vector3(0, -0.4, 2.6).applyMatrix4(this.head.matrixWorld);
    const base = tmp2.copy(h.pos).sub(mouth);
    base.y = 0;
    const ang0 = Math.atan2(base.z, base.x);
    for (let i = 0; i < n; i++) {
      const a = ang0 + (i - (n - 1) / 2) * 0.32;
      const v = new THREE.Vector3(Math.cos(a) * 21, 0, Math.sin(a) * 21);
      v.y = (h.pos.y - mouth.y) * 21 / Math.max(base.length(), 5);
      A.fire('comet', mouth.clone(), v);
    }
    sfx.spit();
  }
}

// =====================================================================
// 2. NEBULA KRAKEN — giant space squid with slamming tentacles.
// =====================================================================
export class Kraken extends BossBase {
  constructor(A) {
    super(A);
    this.name = 'Nebula Kraken';
    this.emoji = '🦑';
    this.maxHp = 400;
    this.hp = this.maxHp;
    this.minR = 11;
    this.center.set(0, 9, 0);
    const skin = monsterMat(new THREE.Color(0.85, 0.18, 0.7), new THREE.Color(0.25, 1.1, 1.3), { veinAmt: 1.2 });
    const armSkin = monsterMat(new THREE.Color(0.7, 0.2, 0.85), new THREE.Color(0.3, 1.0, 1.4), { veinAmt: 0.7 });
    this.mats.push(skin, armSkin);
    this.skin = skin;
    this.body = new THREE.Group();
    this.group.add(this.body);
    const mantle = new THREE.Mesh(GEO.SPHERE, skin);
    mantle.scale.set(4.4, 6.4, 4.4);
    mantle.position.y = 13;
    this.body.add(mantle);
    this.mantle = mantle;
    const headM = new THREE.Mesh(GEO.SPHERE, skin);
    headM.scale.set(3.6, 3.0, 3.6);
    headM.position.y = 7.6;
    this.body.add(headM);
    for (const s of [-1, 1]) {
      const fin = new THREE.Mesh(GEO.SPHERE, skin);
      fin.scale.set(2.8, 1.6, 0.3);
      fin.position.set(s * 3.4, 17.5, 0);
      fin.rotation.z = s * 0.5;
      this.body.add(fin);
    }
    // glowing nebula spots
    for (let i = 0; i < 14; i++) {
      const a = rand(TAU);
      const y = rand(-0.7, 0.8);
      const sp = glowSprite(new THREE.Color().setHSL(rand(0.45, 0.95), 1, 0.6), rand(1.2, 2.4), 0.8);
      const rr = Math.sqrt(1 - y * y);
      sp.position.set(Math.cos(a) * rr * 4.5, 13 + y * 6.4, Math.sin(a) * rr * 4.5);
      this.body.add(sp);
    }
    this.eyes = [];
    for (const s of [-1, 1]) {
      const e = makeEye(1.35, new THREE.Color(2.0, 0.9, 0.2));
      e.position.set(s * 2.0, 8.2, 2.8);
      this.body.add(e);
      this.eyes.push(e);
    }
    // tentacles
    this.arms = [];
    const NA = 8;
    const NS = 16;
    const suckMat = basicGlow(new THREE.Color(1.6, 0.7, 1.6));
    for (let i = 0; i < NA; i++) {
      const psi = (i / NA) * TAU + 0.2;
      const segs = [];
      for (let j = 0; j < NS; j++) {
        const r = lerp(1.05, 0.28, j / (NS - 1));
        const m = new THREE.Mesh(GEO.SPHERE_LO, armSkin);
        m.scale.setScalar(r);
        if (j % 2 === 0 && j > 1) {
          const sk = new THREE.Mesh(GEO.SPHERE_LO, suckMat);
          sk.scale.setScalar(0.35);
          sk.position.y = -0.85;
          m.add(sk);
        }
        this.group.add(m);
        segs.push({ m, r, pos: m.position });
      }
      this.arms.push({ i, psi, psi0: psi, theta: -1.0, curl: 1, mode: 'idle', t: 0, segs, wave: 1 });
    }
    this.warn = [];
    this.yaw = 0;
    this.rise = -18;
  }

  armBase(arm, out) {
    return out.set(Math.cos(arm.psi) * 2.8, this.baseY + 6.2, Math.sin(arm.psi) * 2.8);
  }

  update(dt) {
    const A = this.A;
    this.baseUpdate(dt);
    const t = U.time.value;
    const phase2 = this.frac < 0.5;
    if (phase2 && !this.enraged) {
      this.enraged = true;
      A.say('The Kraken is mad! Watch the red lines!', '🦑');
      sfx.growl();
    }
    // rise up from below at the start
    this.rise = damp(this.rise, 0, 1.2, dt);
    this.baseY = this.rise + Math.sin(t * 0.9) * 0.6;
    this.body.position.y = this.baseY;
    // face the nearest hero
    const h = nearestHero(A, this.center);
    if (h) {
      const want = Math.atan2(h.pos.x, h.pos.z);
      let dy = want - this.yaw;
      while (dy > Math.PI) dy -= TAU;
      while (dy < -Math.PI) dy += TAU;
      this.yaw += dy * (1 - Math.exp(-1.5 * dt));
      this.body.rotation.y = this.yaw;
      for (const e of this.eyes) e.lookAt(h.pos);
    }
    this.mantle.scale.set(4.4 + Math.sin(t * 2) * 0.15, 6.4 - Math.sin(t * 2) * 0.2, 4.4 + Math.sin(t * 2) * 0.15);

    // attack brain
    this.stateT -= dt;
    if (this.state === 'intro') {
      if (this.stateT <= 0) { this.state = 'idle'; this.stateT = 1.5; }
    } else if (this.state === 'idle') {
      if (this.stateT <= 0) this.pickAttack(phase2);
    } else if (this.state === 'ink') {
      const k = 1 - this.stateT / 0.7;
      this.mantle.scale.y = 6.4 - k * 1.2;
      if (this.stateT <= 0) {
        this.fireInk(phase2 ? 7 : 5);
        this.state = 'idle';
        this.stateT = phase2 ? 1.6 : 2.4;
      }
    } else if (this.state === 'slamming') {
      if (this.arms.every((a) => a.mode === 'idle')) { this.state = 'idle'; this.stateT = phase2 ? 1.2 : 2.0; }
    } else if (this.state === 'spinWind') {
      if (this.stateT <= 0) {
        this.state = 'spin';
        this.stateT = 5;
        sfx.growl();
      }
    } else if (this.state === 'spin') {
      if (this.stateT <= 0) {
        this.state = 'idle';
        this.stateT = 2;
        for (const a of this.arms) a.mode = 'idle';
        this.clearWarn();
      }
    }

    // arms
    const out = V();
    for (const arm of this.arms) this.updateArm(arm, dt, t, out);

    // hit + contact areas
    this.spheres.length = 0;
    this.contacts.length = 0;
    tmp.set(0, this.baseY + 11, 0);
    this.center.set(0, this.baseY + 9, 0);
    this.spheres.push({ p: this.center, r: 6.0, owner: this, mult: 1 });
    for (const arm of this.arms) {
      for (let j = 2; j < arm.segs.length; j += 3) this.spheres.push({ p: arm.segs[j].pos, r: arm.segs[j].r * 1.4 + 0.4, owner: this, mult: 0.5 });
      if (arm.mode === 'slam' || arm.mode === 'lie' || arm.mode === 'spin') {
        for (let j = 1; j < arm.segs.length; j++) this.contacts.push({ p: arm.segs[j].pos, r: arm.segs[j].r + 1.0 });
      }
    }
    // warning strips pulse
    for (const w of this.warn) if (w !== this.safeRing) w.material.opacity = 0.32 + 0.2 * Math.sin(t * 14);
    if (phase2) this.maybeMinions(dt, 12, 3);
  }

  updateArm(arm, dt, t, out) {
    arm.t -= dt;
    let thetaT = -1.0;
    let curlT = 1.0;
    let rate = 3;
    if (arm.mode === 'raise') {
      thetaT = 1.25; curlT = -0.3; rate = 4;
      if (arm.t <= 0) { arm.mode = 'slam'; arm.t = 0.22; sfx.whoosh(0.3); }
    } else if (arm.mode === 'slam') {
      thetaT = -0.12; curlT = 0; rate = 22;
      if (arm.t <= 0) {
        arm.mode = 'lie';
        arm.t = 0.75;
        sfx.boom(false);
        this.A.shake(0.6);
        for (let j = 3; j < arm.segs.length; j += 2) this.A.particles.burst(arm.segs[j].pos, { count: 6, speed: 9, size: 0.6, life: 0.6, colors: [new THREE.Color(1, 0.4, 1), new THREE.Color(0.4, 1, 1)] });
        this.removeWarn(arm.warnMesh);
      }
    } else if (arm.mode === 'lie') {
      thetaT = -0.12; curlT = 0; rate = 10;
      if (arm.t <= 0) { arm.mode = 'idle'; }
    } else if (arm.mode === 'spinPrep') {
      thetaT = 0.0; curlT = 0; rate = 2.5;
    } else if (arm.mode === 'spin') {
      thetaT = -0.08; curlT = 0; rate = 5;
      arm.psi += dt * (this.enraged ? 1.05 : 0.85);
    } else {
      // drift back to home angle
      let dp = arm.psi0 - arm.psi;
      while (dp > Math.PI) dp -= TAU;
      while (dp < -Math.PI) dp += TAU;
      arm.psi += dp * (1 - Math.exp(-1.2 * dt));
    }
    arm.theta = damp(arm.theta, thetaT, rate, dt);
    arm.curl = damp(arm.curl, curlT, rate, dt);
    const waveAmt = arm.mode === 'idle' ? 1 : 0.15;
    arm.wave = damp(arm.wave, waveAmt, 3, dt);
    // build the chain
    this.armBase(arm, out);
    let th = arm.theta;
    const ox = Math.cos(arm.psi);
    const oz = Math.sin(arm.psi);
    for (let j = 0; j < arm.segs.length; j++) {
      const s = arm.segs[j];
      const k = j / arm.segs.length;
      th += arm.curl * k * 0.16 + Math.sin(t * 1.7 + j * 0.45 + arm.i) * 0.07 * arm.wave;
      const L = 1.45;
      const side = Math.sin(t * 1.2 + j * 0.3 + arm.i * 2) * 0.35 * arm.wave;
      out.x += L * (Math.cos(th) * ox) - side * oz * 0.3;
      out.y += L * Math.sin(th);
      out.z += L * (Math.cos(th) * oz) + side * ox * 0.3;
      if (out.y < -6) out.y = -6;
      s.pos.copy(out);
    }
  }

  pickAttack(phase2) {
    const A = this.A;
    const r = Math.random();
    if (phase2 && !this.spunRecently && r < 0.3) {
      this.spunRecently = true;
      this.state = 'spinWind';
      this.stateT = 1.8;
      for (const a of this.arms) a.mode = 'spinPrep';
      this.addRingWarn();
      sfx.warn();
      A.say('Spinning tentacles! Fly far away to the edge!', '🌀');
      return;
    }
    this.spunRecently = false;
    if (r < 0.62) {
      const n = phase2 ? 2 : 1;
      const targets = A.targets();
      for (let k = 0; k < n; k++) {
        const h = targets[k % targets.length];
        if (!h) break;
        let ang = Math.atan2(h.pos.z, h.pos.x) + (k === 1 ? rand(-0.5, 0.5) : 0);
        // pick the free arm nearest that direction
        let best = null;
        let bd = 9;
        for (const a of this.arms) {
          if (a.mode !== 'idle') continue;
          let d = Math.abs(((a.psi - ang + Math.PI * 3) % TAU) - Math.PI);
          if (d < bd) { bd = d; best = a; }
        }
        if (!best) break;
        best.psi = ang;
        best.mode = 'raise';
        best.t = 1.25;
        best.warnMesh = this.addLineWarn(ang);
      }
      this.state = 'slamming';
      sfx.warn();
      if (!this.saidSlam) { this.saidSlam = true; A.say('A tentacle is coming! Get off the red line!', '🟥'); }
    } else {
      this.state = 'ink';
      this.stateT = 0.7;
    }
  }

  fireInk(n) {
    const A = this.A;
    const h = nearestHero(A, this.center);
    if (!h) return;
    const ang0 = Math.atan2(h.pos.z, h.pos.x);
    for (let i = 0; i < n; i++) {
      const a = ang0 + (i - (n - 1) / 2) * 0.22;
      const p = new THREE.Vector3(Math.cos(a) * 6, 3.2, Math.sin(a) * 6);
      A.fire('ink', p, new THREE.Vector3(Math.cos(a) * 13, 0, Math.sin(a) * 13));
    }
    sfx.spit();
  }

  addLineWarn(ang) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: WARN_TEX(), color: new THREE.Color(1.0, 0.12, 0.25), transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide }));
    const len = 24;
    m.scale.set(len * 1.1, 4.6, 1);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = -ang;
    m.position.set(Math.cos(ang) * (3 + len / 2), 0.6, Math.sin(ang) * (3 + len / 2));
    m.renderOrder = 6;
    this.group.add(m);
    this.warn.push(m);
    return m;
  }

  addRingWarn() {
    const m = new THREE.Mesh(new THREE.RingGeometry(4, 27, 64, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.12, 0.25), transparent: true, opacity: 0.4, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 1.2;
    this.group.add(m);
    this.warn.push(m);
    this.ringWarn = m;
    // safe zone glow
    const safe = new THREE.Mesh(new THREE.RingGeometry(29, 44, 64, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.4, 0.6), transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    safe.rotation.x = -Math.PI / 2;
    safe.position.y = 1.2;
    this.group.add(safe);
    this.safeRing = safe;
    setTimeout(() => {}, 0);
  }

  removeWarn(m) {
    if (!m) return;
    this.group.remove(m);
    m.geometry.dispose();
    m.material.dispose();
    this.warn = this.warn.filter((w) => w !== m);
  }

  clearWarn() {
    for (const w of [...this.warn]) this.removeWarn(w);
    if (this.safeRing) { this.removeWarn(this.safeRing); this.safeRing = null; }
  }

  dispose() {
    this.clearWarn();
    super.dispose();
  }
}

// =====================================================================
// 3. STAR EATER — a many-eyed monster at the heart of the black hole.
// =====================================================================
export class StarEater extends BossBase {
  constructor(A) {
    super(A);
    this.name = 'Star Eater';
    this.emoji = '👁️';
    this.maxHp = 540;
    this.hp = this.maxHp;
    this.minR = 14;
    this.R = 8;
    this.center.set(0, 10, 0);
    const skin = monsterMat(new THREE.Color(1.1, 0.15, 0.35), new THREE.Color(1, 1, 1), { veinAmt: 1.4, rainbow: 1 });
    this.mats.push(skin);
    this.skin = skin;
    this.body = new THREE.Group();
    this.body.position.copy(this.center);
    this.group.add(this.body);
    const core = new THREE.Mesh(GEO.SPHERE, skin);
    core.scale.setScalar(this.R);
    this.body.add(core);
    // dark corona of spikes
    const spikeMat = monsterMat(new THREE.Color(1.2, 0.3, 1.4), new THREE.Color(1, 0.4, 0.4), { veinAmt: 0.5 });
    this.mats.push(spikeMat);
    const tipMat = basicGlow(new THREE.Color(2.0, 0.6, 1.2));
    this.spikes = new THREE.Group();
    this.body.add(this.spikes);
    const NSp = 34;
    for (let i = 0; i < NSp; i++) {
      const y = 1 - (i + 0.5) / NSp * 2;
      const rr = Math.sqrt(1 - y * y);
      const a = i * 2.39996;
      const d = new THREE.Vector3(Math.cos(a) * rr, y, Math.sin(a) * rr);
      if (d.dot(MOUTH_DIR) > 0.8) continue; // leave the mouth clear
      const s = cone(0.75, rand(3, 5.5), spikeMat);
      s.position.copy(d).multiplyScalar(this.R * 0.9);
      s.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
      const tip = new THREE.Mesh(GEO.SPHERE_LO, tipMat);
      tip.scale.set(0.35, 0.12, 0.35);
      tip.position.y = 1;
      s.add(tip);
      this.spikes.add(s);
    }
    // eyes all over
    this.eyes = [];
    const NE = 22;
    for (let i = 0; i < NE; i++) {
      const y = 1 - (i + 0.5) / NE * 2;
      const rr = Math.sqrt(1 - y * y);
      const a = i * 2.39996 + 1.1;
      const d = new THREE.Vector3(Math.cos(a) * rr, y * 0.9, Math.sin(a) * rr).normalize();
      if (d.dot(MOUTH_DIR) > 0.86) continue;
      const er = rand(0.8, 1.5);
      const e = makeEye(er, new THREE.Color().setHSL(rand(0.95, 1.12) % 1, 1, 0.55).multiplyScalar(2));
      e.position.copy(d).multiplyScalar(this.R * 0.93);
      this.body.add(e);
      e.userData.dir = d;
      e.userData.blink = rand(2, 6);
      this.eyes.push(e);
    }
    // the mouth (front = +Z)
    this.mouth = new THREE.Group();
    this.mouth.position.copy(MOUTH_DIR).multiplyScalar(this.R * 0.97);
    this.mouth.lookAt(MOUTH_DIR.clone().multiplyScalar(100).add(this.center));
    this.body.add(this.mouth);
    const hole = new THREE.Mesh(new THREE.CircleGeometry(3.2, 40), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    this.mouth.add(hole);
    this.hole = hole;
    this.teeth = [];
    const toothMat = basicGlow(new THREE.Color(1.6, 1.4, 1.3));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const tth = cone(0.35, 1.3, toothMat);
      tth.position.set(Math.cos(a) * 3.2, Math.sin(a) * 3.2, 0.2);
      tth.rotation.z = a + Math.PI / 2;
      this.mouth.add(tth);
      this.teeth.push({ m: tth, a });
    }
    this.swirl = glowSprite(new THREE.Color(1.2, 0.3, 1.6), 6, 0.6, TEX.ring);
    this.swirl.position.z = 0.3;
    this.mouth.add(this.swirl);
    this.aura = glowSprite(new THREE.Color(1.0, 0.2, 0.6), this.R * 4.2, 0.35);
    this.body.add(this.aura);
    this.open = 0.4;
    this.openT = 0.4;
    this.yaw = 0;
    this.beams = [];
    this.scaleIn = 0.01;
  }

  update(dt) {
    const A = this.A;
    this.baseUpdate(dt);
    const t = U.time.value;
    const ph = this.frac < 0.34 ? 3 : this.frac < 0.67 ? 2 : 1;
    if (ph > (this.phase || 1)) {
      this.phase = ph;
      sfx.growl();
      A.say(ph === 2 ? 'It\'s getting stronger! Keep going, team!' : 'Almost there! Use your super!', ph === 2 ? '💪' : '⭐');
    }
    this.scaleIn = damp(this.scaleIn, 1, 1.5, dt);
    this.body.scale.setScalar(this.scaleIn);
    this.body.position.y = 10 + Math.sin(t * 0.7) * 0.8;
    this.center.copy(this.body.position);
    this.spikes.rotation.y += dt * 0.15;
    this.spikes.rotation.x = Math.sin(t * 0.3) * 0.2;
    const h = nearestHero(A, this.center);
    if (h) {
      const want = Math.atan2(h.pos.x, h.pos.z);
      let dy = want - this.yaw;
      while (dy > Math.PI) dy -= TAU;
      while (dy < -Math.PI) dy += TAU;
      this.yaw += dy * (1 - Math.exp(-(this.state === 'pull' ? 0.6 : 1.3) * dt));
      this.body.rotation.y = this.yaw;
      for (const e of this.eyes) {
        e.lookAt(h.pos);
        e.userData.blink -= dt;
        if (e.userData.blink < 0) { e.userData.blink = rand(2, 7); e.userData.blinkT = 0.15; }
        if (e.userData.blinkT > 0) { e.userData.blinkT -= dt; e.scale.y = 0.15; } else e.scale.y = 1;
      }
    }
    // mouth
    this.open = damp(this.open, this.openT, 5, dt);
    const o = 0.45 + this.open * 0.9;
    this.hole.scale.setScalar(o);
    for (const tt of this.teeth) {
      tt.m.position.set(Math.cos(tt.a) * 3.2 * o, Math.sin(tt.a) * 3.2 * o, 0.2);
      tt.m.scale.set(0.35, 1.3 * (0.7 + this.open * 0.6), 0.35);
    }
    this.swirl.material.rotation += dt * 3;
    this.swirl.scale.setScalar(6 * o);

    const speed = ph === 3 ? 1.35 : ph === 2 ? 1.15 : 1;
    this.stateT -= dt * speed;
    if (this.state === 'intro') {
      this.openT = 1;
      if (this.stateT <= 0) { this.state = 'idle'; this.stateT = 1.5; this.openT = 0.3; }
    } else if (this.state === 'idle') {
      this.openT = 0.3 + 0.1 * Math.sin(t * 2);
      if (this.stateT <= 0) this.pickAttack(ph);
    } else if (this.state === 'pullWind') {
      this.openT = 1.2;
      if (this.stateT <= 0) { this.state = 'pull'; this.stateT = 3.6; }
    } else if (this.state === 'pull') {
      this.openT = 1.3;
      // suck heroes in (they can fly away)
      for (const hh of A.targets()) {
        tmp.copy(this.center).sub(hh.pos).setY(0);
        const d = tmp.length();
        hh.pos.addScaledVector(tmp.normalize(), dt * (ph === 3 ? 10 : 8.5) * clamp(40 / Math.max(d, 1), 0.6, 1.6));
      }
      // stars stream in
      for (let i = 0; i < 6; i++) {
        const a = rand(TAU);
        const r = rand(20, 45);
        const p = new THREE.Vector3(Math.cos(a) * r, rand(-2, 16), Math.sin(a) * r);
        const v = this.center.clone().sub(p).multiplyScalar(1.4);
        A.particles.emit(p.x, p.y, p.z, v.x, v.y, v.z, new THREE.Color().setHSL(Math.random(), 0.8, 0.75), rand(0.3, 0.7), 0.7, 0);
      }
      if (this.stateT <= 0) { this.state = 'idle'; this.stateT = 1.4; }
    } else if (this.state === 'beamWind') {
      this.openT = 0.5;
      const k = 1 - this.stateT / 1.2;
      for (const b of this.beams) {
        b.eye.updateMatrixWorld();
        b.eye.getWorldPosition(b.a);
        b.mesh.material.uniforms.uOpacity.value = 0.25 + 0.25 * Math.sin(t * 30);
        placeBeam(b.mesh, b.a, b.b, 0.12 + k * 0.1);
        b.eye.userData.irisMat.color.setRGB(3, 0.3 + 0.7 * (1 - k), 0.2);
      }
      if (this.stateT <= 0) {
        this.state = 'beam';
        this.stateT = 1.0;
        sfx.zap();
        A.shake(0.4);
      }
    } else if (this.state === 'beam') {
      for (const b of this.beams) {
        b.mesh.material.uniforms.uOpacity.value = 1;
        placeBeam(b.mesh, b.a, b.b, 0.6 + Math.sin(t * 40) * 0.08);
        for (const hh of A.targets()) {
          if (distToSegment(hh.pos, b.a, b.b) < 1.4 + hh.scale * 0.6) A.hitHero(hh, b.a);
        }
        if (Math.random() < 0.5) {
          const k = Math.random();
          const p = b.a.clone().lerp(b.b, k);
          A.particles.emit(p.x, p.y, p.z, rand(-4, 4), rand(-4, 4), rand(-4, 4), new THREE.Color(1, 0.4, 0.5), 0.6, 0.5, 2);
        }
      }
      if (this.stateT <= 0) {
        this.clearBeams();
        this.state = 'idle';
        this.stateT = 1.2;
      }
    } else if (this.state === 'burst') {
      if (this.stateT <= 0) {
        this.fireRing(this.burstLeft);
        this.burstLeft--;
        if (this.burstLeft > 0) this.stateT = 0.75;
        else { this.state = 'idle'; this.stateT = 1.6; }
      }
    }

    // hit + contact areas
    this.spheres.length = 0;
    this.contacts.length = 0;
    this.spheres.push({ p: this.center, r: this.R * this.scaleIn + 1.2, owner: this, mult: 1 });
    this.contacts.push({ p: this.center, r: this.R * this.scaleIn + 1.5 });
    if (ph >= 2) this.maybeMinions(dt, ph === 3 ? 8 : 11, ph === 3 ? 4 : 3);
  }

  pickAttack(ph) {
    const A = this.A;
    const choices = ph === 1 ? ['burst', 'beam', 'burst', 'pull'] : ['beam', 'pull', 'burst', 'beam', 'burst'];
    let c = choices[(Math.random() * choices.length) | 0];
    if (c === this.last) c = choices[(choices.indexOf(c) + 1) % choices.length];
    this.last = c;
    if (c === 'pull') {
      this.state = 'pullWind';
      this.stateT = 1.1;
      sfx.growl();
      A.say('It\'s trying to eat you! Fly away!', '😱');
    } else if (c === 'beam') {
      this.state = 'beamWind';
      this.stateT = 1.2;
      const targets = A.targets();
      // pick the eyes facing the heroes the most
      const n = ph === 3 ? 4 : 3;
      const wp = V();
      const scored = this.eyes.map((e) => {
        e.getWorldPosition(wp);
        const h = nearestHero(A, wp);
        return { e, d: h ? wp.distanceTo(h.pos) : 99 };
      }).sort((x, y) => x.d - y.d).slice(0, n);
      scored.forEach(({ e }, k) => {
        const a = V();
        e.getWorldPosition(a);
        const h = targets[k % targets.length];
        if (!h) return;
        const tgt = h.pos.clone().add(new THREE.Vector3(rand(-3, 3), 0, rand(-3, 3)));
        const dir = tgt.clone().sub(a);
        const len = dir.length() + 14;
        const b = a.clone().add(dir.normalize().multiplyScalar(len));
        if (b.y < -2) b.lerp(a, (-2 - b.y) / (a.y - b.y));
        const mesh = new THREE.Mesh(BEAM_GEO, beamMat(new THREE.Color(1.1, 0.12, 0.28)));
        this.A.group.add(mesh);
        this.beams.push({ eye: e, a, b, mesh });
      });
      sfx.warn();
      if (!this.saidBeam) { this.saidBeam = true; A.say('Laser eyes! Move away from the red lines!', '👁️'); }
    } else {
      this.state = 'burst';
      this.stateT = 0.6;
      this.burstLeft = ph;
      this.openT = 1;
    }
  }

  fireRing(k) {
    const n = 20;
    const gap = 3;
    const off = rand(TAU);
    const g0 = (Math.random() * n) | 0;
    for (let i = 0; i < n; i++) {
      if (((i - g0 + n) % n) < gap) continue;
      const a = off + (i / n) * TAU;
      const p = new THREE.Vector3(this.center.x + Math.cos(a) * 9, 3, this.center.z + Math.sin(a) * 9);
      this.A.fire('bullet', p, new THREE.Vector3(Math.cos(a) * 11, 0, Math.sin(a) * 11));
    }
    sfx.spit();
    this.A.shocks.spawn(new THREE.Vector3(this.center.x, 3, this.center.z), new THREE.Color(1.5, 0.3, 0.5), { size: 30, life: 0.6, flat: true });
  }

  clearBeams() {
    for (const b of this.beams) {
      this.A.group.remove(b.mesh);
      b.mesh.material.dispose();
      b.eye.userData.irisMat.color.copy(b.eye.userData.baseIris);
    }
    this.beams.length = 0;
  }

  dispose() {
    this.clearBeams();
    super.dispose();
  }
}

const MOUTH_DIR = new THREE.Vector3(0, -0.28, 0.96).normalize();

export const BOSSES = [Serpent, Kraken, StarEater];
export const BOSS_INFO = [
  { name: 'Void Serpent', emoji: '🐍', tint: new THREE.Color(0.75, 0.9, 1.15), intro: 'The Void Serpent! Blast it with your powers!' },
  { name: 'Nebula Kraken', emoji: '🦑', tint: new THREE.Color(1.15, 0.8, 1.05), intro: 'The Nebula Kraken! Watch out for its tentacles!' },
  { name: 'Star Eater', emoji: '👁️', tint: new THREE.Color(1.2, 0.75, 0.75), intro: 'The Star Eater! It ate all the stars. Let\'s stop it for good!' },
];
