import * as THREE from 'three';
import { U, GLSL_PAL, rand, clamp, damp, lerp, TAU } from './core.js';
import { BOSSES, BOSS_INFO } from './bosses.js';
import { monsterMat, makeEye, cone, GEO, beamMat, BEAM_GEO, placeBeam, basicGlow, distToSegment } from './monsters.js';
import { glowSprite, TEX } from './fx.js';
import { sfx, playMusic } from './audio.js';
import { say } from './voice.js';
import { input } from './input.js';
import { hud } from './hud.js';

export const ARENA_R = 44;
const HERO_Y = 3;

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
  // arena edge
  col += pal(a * 0.159 + uTime * 0.1) * exp(-pow((r - 46.0) * 0.5, 2.0)) * 0.4;
  // faint grid rings
  col += vec3(0.5, 0.4, 1.0) * pow(0.5 + 0.5 * cos(r * 0.8), 30.0) * smoothstep(50.0, 10.0, r) * 0.12;
  // center drain
  col *= smoothstep(0.0, 14.0, r) * 0.8 + 0.2;
  gl_FragColor = vec4(col * uBright, 1.0);
}`;

// ---------------- enemy projectile looks ----------------
function makeProjectile(kind) {
  if (kind === 'comet') {
    const s = glowSprite(new THREE.Color(1.8, 0.7, 1.2), 3.0, 1, TEX.flare);
    return { obj: s, r: 1.0, trail: new THREE.Color(1, 0.5, 0.9) };
  }
  if (kind === 'ink') {
    const g = new THREE.Group();
    const m = new THREE.Mesh(GEO.SPHERE_LO, INK_MAT);
    m.scale.setScalar(1.15);
    g.add(m);
    g.add(glowSprite(new THREE.Color(1.0, 0.3, 1.2), 3.6, 0.5));
    return { obj: g, r: 1.2, trail: new THREE.Color(0.6, 0.2, 0.8) };
  }
  const s = glowSprite(new THREE.Color(2.0, 0.4, 0.5), 2.4, 1, TEX.flare);
  return { obj: s, r: 0.85, trail: new THREE.Color(1, 0.3, 0.4) };
}
let INK_MAT = null;

// ---------------- shadow wisp minions ----------------
let WISP_MAT = null;
function makeWisp() {
  if (!WISP_MAT) WISP_MAT = monsterMat(new THREE.Color(0.9, 0.3, 1.6), new THREE.Color(1.5, 0.3, 0.6), { veinAmt: 0.8 });
  const g = new THREE.Group();
  const b = new THREE.Mesh(GEO.SPHERE_LO, WISP_MAT);
  b.scale.setScalar(1.0);
  g.add(b);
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

export class Arena {
  constructor(G) {
    this.G = G;
    this.group = new THREE.Group();
    G.scene.add(this.group);
    if (!INK_MAT) INK_MAT = monsterMat(new THREE.Color(1.4, 0.3, 1.5), new THREE.Color(0.4, 0.2, 1.0), { veinAmt: 0.5 });
    this.enemyShots = [];
    this.minions = [];
    this.boss = null;
    this.bossIndex = 0;
    this.state = 'fight';
    this.stateT = 0;
    this.camPos = new THREE.Vector3(0, 10, 50);
    this.camLook = new THREE.Vector3();
    this.shakeAmt = 0;
    this.time = 0;
    this.ouchT = 0;
    this.buildEnv();
    this.beam = new THREE.Mesh(BEAM_GEO, beamMat(null));
    this.beam.visible = false;
    this.group.add(this.beam);
    this.beamGlow = glowSprite(new THREE.Color(1, 0.9, 1), 8, 0, TEX.flare);
    this.group.add(this.beamGlow);
  }

  buildEnv() {
    const floorMat = new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uHue: { value: 0 }, uBright: { value: 1 } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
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
    // boundary ring and pillars of light
    const ringGeo = new THREE.TorusGeometry(ARENA_R + 2.5, 0.12, 8, 160);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(1.2, 1.0, 1.6), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }));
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
    // drifting crystal rocks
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

  // -------- API used by bosses --------
  targets() {
    const { p1, p2 } = this.G.team;
    const out = [];
    if (!p1.hidden) out.push(p1);
    if (input.p2Joined && !p2.hidden) out.push(p2);
    return out;
  }
  say(t, i) { say(t, i); }
  get particles() { return this.G.particles; }
  get shocks() { return this.G.shocks; }
  shake(a) { this.shakeAmt = Math.max(this.shakeAmt, a); }
  minionCount() { return this.minions.length; }

  fire(kind, pos, vel) {
    const p = makeProjectile(kind);
    p.obj.position.copy(pos);
    this.group.add(p.obj);
    this.enemyShots.push({ kind, pos: p.obj.position, vel: vel.clone(), r: p.r, life: 6, obj: p.obj, trail: p.trail });
  }

  spawnMinion(pos) {
    const m = makeWisp();
    m.position.copy(pos);
    this.group.add(m);
    this.minions.push({ m, pos: m.position, hp: 3, t: rand(10), flash: 0 });
    this.G.particles.burst(pos, { count: 24, speed: 8, color: new THREE.Color(0.8, 0.3, 1.2), size: 0.6, life: 0.6 });
    if (!this.saidWisp) { this.saidWisp = true; say('Shadow wisps! Pop them for gems!', '👾'); }
  }

  hitHero(h, from) {
    if (h.struck()) {
      this.G.team.loseGems(h, 3);
      // knock back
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

  // -------- flow --------
  startBoss(i) {
    const G = this.G;
    this.bossIndex = i;
    if (this.boss) this.boss.dispose();
    this.clearShots();
    const info = BOSS_INFO[i];
    this.boss = new BOSSES[i](this);
    this.state = 'fight';
    this.exploded = false;
    this.result = null;
    this.saidSuper = false;
    G.sky.setInside(1);
    G.sky.setTint(info.tint);
    G.sky.setBright(1);
    G.sky.showTravel(false);
    G.blackhole.group.visible = false;
    G.lens.strength = 0;
    this.floorMat.uniforms.uHue.value = i * 0.3;
    playMusic(i === 2 ? 'final' : 'boss');
    hud.bossName(info.emoji, info.name);
    hud.boss(true, info.emoji, 1);
    sfx.growl();
    setTimeout(() => say(info.intro, info.emoji), 600);
    if (i === 0) {
      setTimeout(() => {
        if (this.boss && this.state === 'fight') say(input.touch ? 'Hold the sparkle button to blast! Tap the bubble for a shield!' : 'Hold space to blast! Press E for a bubble shield!', '✨');
      }, 5200);
    }
    // place heroes
    const { p1, p2 } = G.team;
    p1.pos.set(-3, HERO_Y, 32);
    p2.pos.set(3, HERO_Y, 32);
    for (const h of [p1, p2]) { h.vel.set(0, 0, 0); h.pitch = 0; h.roll = 0; }
    this.camPos.set(0, 10, 48);
    G.camera.position.copy(this.camPos);
    G.camera.fov = 62;
    G.camera.updateProjectionMatrix();
  }

  clearShots() {
    for (const s of this.enemyShots) this.group.remove(s.obj);
    this.enemyShots.length = 0;
    for (const m of this.minions) this.group.remove(m.m);
    this.minions.length = 0;
    this.G.shots.clear();
  }

  controlHero(h, inp, dt) {
    const cam = this.G.camera;
    cam.getWorldDirection(camF);
    camF.y = 0;
    camF.normalize();
    camR.set(-camF.z, 0, camF.x);
    const sp = h.inBeast ? 17 : 15;
    tmp.copy(camR).multiplyScalar(inp.x * sp).addScaledVector(camF, inp.y * sp);
    h.vel.x = damp(h.vel.x, tmp.x, 7, dt);
    h.vel.z = damp(h.vel.z, tmp.z, 7, dt);
    h.roll = damp(h.roll, -inp.x * 0.35, 6, dt);
  }

  aiHero(h, lead, dt) {
    // fly beside the leader on the same circle, dodge incoming shots
    const B = this.boss ? this.boss.center : tmp2.set(0, 0, 0);
    const la = Math.atan2(lead.pos.z - B.z, lead.pos.x - B.x);
    const lr = Math.hypot(lead.pos.x - B.x, lead.pos.z - B.z);
    const off = this.aiSide || (this.aiSide = 1);
    if (Math.random() < 0.002) this.aiSide = -this.aiSide;
    const want = tmp.set(B.x + Math.cos(la + off * 0.42) * lr, HERO_Y, B.z + Math.sin(la + off * 0.42) * lr);
    for (const s of this.enemyShots) {
      const d = s.pos.distanceTo(h.pos);
      if (d < 8) {
        tmp2.copy(h.pos).sub(s.pos).setY(0).normalize();
        want.addScaledVector(tmp2, 8);
      }
    }
    tmp2.copy(want).sub(h.pos).setY(0);
    const v = tmp2.multiplyScalar(2.5);
    if (v.length() > 15) v.setLength(15);
    h.vel.x = damp(h.vel.x, v.x, 4, dt);
    h.vel.z = damp(h.vel.z, v.z, 4, dt);
  }

  aimPoint(h) {
    // nearest minion if one is close, otherwise the boss
    let best = null;
    let bd = 15 * 15;
    for (const m of this.minions) {
      const d = m.pos.distanceToSquared(h.pos);
      if (d < bd) { bd = d; best = m.pos; }
    }
    if (best) return best;
    if (!this.boss || this.boss.dead) return null;
    // closest boss hit sphere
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
    const { p1, p2 } = team;
    this.time += dt;
    const p2Human = input.p2Joined;
    p2.isAI = !p2Human;
    const boss = this.boss;
    const fighting = this.state === 'fight' && boss && !boss.dead;

    // --- heroes move ---
    this.controlHero(p1, input.p[0], dt);
    if (p2Human) this.controlHero(p2, input.p[1], dt);
    else if (!p2.hidden) this.aiHero(p2, p1, dt);
    const B = boss ? boss.center : tmp2.set(0, 0, 0);
    for (const h of [p1, p2]) {
      h.pos.x += h.vel.x * dt;
      h.pos.z += h.vel.z * dt;
      // stay in the ring, not inside the boss
      const dx = h.pos.x - B.x;
      const dz = h.pos.z - B.z;
      let r = Math.hypot(dx, dz) || 0.01;
      const minR = boss ? boss.minR : 6;
      if (r < minR) { h.pos.x = B.x + (dx / r) * minR; h.pos.z = B.z + (dz / r) * minR; }
      r = Math.hypot(h.pos.x, h.pos.z);
      if (r > ARENA_R) { h.pos.x *= ARENA_R / r; h.pos.z *= ARENA_R / r; }
      const wantY = HERO_Y + (h.inBeast ? 2.2 : 0) + Math.sin(this.time * 2 + (h === p1 ? 0 : 2)) * 0.3;
      h.pos.y = damp(h.pos.y, wantY, 5, dt);
      // face the boss
      if (boss) h.dir.set(B.x - h.pos.x, 0, B.z - h.pos.z).normalize();
      h.pitch = damp(h.pitch, 0.08, 4, dt);
    }

    // --- actions ---
    const inputs = [input.p[0], input.p[1]];
    const humans = p2Human ? [p1, p2] : [p1];
    humans.forEach((h, i) => {
      const inp = inputs[i];
      if (inp.shield) h.tryShield();
      if (inp.super && fighting && team.startSuper()) say('Team up! Star Beast!', '⭐');
      if (inp.attack && fighting && !h.hidden && !(team.superOn && h === p2)) G.shots.fire(h, this.aimPoint(h));
    });
    if (!p2Human && !p2.hidden && fighting && Math.random() < 0.7) G.shots.fire(p2, this.aimPoint(p2), { aiScale: 0.55 });
    if (team.superReady && fighting && !this.saidSuper) {
      this.saidSuper = true;
      say(input.touch ? 'Super is ready! Tap the star to team up!' : 'Super is ready! Press Q to team up!', '⭐');
    }

    // --- boss ---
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
          const v = tmp.set(rand(-6, 6), rand(2, 5), rand(-6, 6)).clone();
          G.gems.spawn(new THREE.Vector3(point.x, HERO_Y, point.z), { vel: v, floaty: true, magnet: 7, life: 12 });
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
      // super melts enemy shots nearby
    } else {
      this.beam.visible = false;
      this.beamGlow.material.opacity = 0;
    }

    // --- enemy shots ---
    const targets = this.targets();
    for (let i = this.enemyShots.length - 1; i >= 0; i--) {
      const s = this.enemyShots[i];
      s.life -= dt;
      s.pos.addScaledVector(s.vel, dt);
      if (s.kind === 'comet' && s.pos.y > HERO_Y) s.vel.y -= dt * 4;
      if (Math.random() < 0.8) G.particles.emit(s.pos.x, s.pos.y, s.pos.z, rand(-1, 1), rand(-1, 1), rand(-1, 1), s.trail, s.r * 0.9, 0.45, 2);
      let gone = s.life <= 0 || Math.hypot(s.pos.x, s.pos.z) > ARENA_R + 12 || s.pos.y < -4;
      for (const h of targets) {
        const rr = s.r + 0.9 * h.scale + (h.shielded ? 1.2 * h.scale : 0);
        if (h.pos.distanceToSquared(s.pos) < rr * rr) {
          this.hitHero(h, s.pos);
          gone = true;
          G.particles.burst(s.pos, { count: 12, speed: 7, color: s.trail, size: 0.5, life: 0.4 });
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
    for (const m of this.minions) {
      m.t += dt;
      const h = targets.length ? targets.reduce((a, b) => (a.pos.distanceToSquared(m.pos) < b.pos.distanceToSquared(m.pos) ? a : b)) : null;
      if (h) {
        tmp.copy(h.pos).sub(m.pos);
        const d = tmp.length();
        tmp.normalize();
        // swoop with a sideways wobble
        tmp2.set(-tmp.z, 0, tmp.x).multiplyScalar(Math.sin(m.t * 2) * 0.6);
        m.pos.addScaledVector(tmp.add(tmp2), dt * 7);
        m.pos.y = damp(m.pos.y, HERO_Y + Math.sin(m.t * 3) * 0.6, 3, dt);
        m.m.lookAt(h.pos);
        if (d < 1.6 + h.scale) {
          this.hitHero(h, m.pos);
          this.killMinion(m, true);
        }
      }
      m.flash = Math.max(0, m.flash - dt * 5);
      m.m.scale.setScalar(1 + m.flash * 0.3 + Math.sin(m.t * 6) * 0.04);
    }

    // --- gems ---
    G.gems.update(dt, [p1, p2]);

    // --- hero visuals ---
    for (const h of [p1, p2]) h.update(dt, clamp(h.vel.length() / 15, 0.2, 1));

    // --- boss defeated? ---
    if (boss && !boss.dead && boss.hp <= 0) this.beginDefeat();
    if (this.state === 'defeat') this.updateDefeat(dt);

    // --- environment ---
    for (const r of this.rocks) {
      r.a += r.orbit * dt;
      r.m.position.set(Math.cos(r.a) * r.r, r.y + Math.sin(this.time * 0.3 + r.a * 3) * 2, Math.sin(r.a) * r.r);
      r.m.rotation.x += r.spin * dt;
      r.m.rotation.y += r.spin * dt * 0.7;
    }
    this.pillars.forEach((p, i) => { p.material.opacity = 0.22 + 0.15 * Math.sin(this.time * 2 + i * 0.7); });
    if (Math.random() < 0.5) {
      // light motes spiraling into the drain far below
      const a = rand(TAU);
      const r = rand(50, 140);
      const c = new THREE.Color().setHSL(Math.random(), 0.9, 0.7);
      G.particles.emit(Math.cos(a) * r, rand(-6, 25), Math.sin(a) * r, -Math.sin(a) * 12 - Math.cos(a) * 4, -2, Math.cos(a) * 12 - Math.sin(a) * 4, c, rand(0.6, 1.4), 3, 0.1);
    }

    this.updateCamera(dt);
    hud.setShieldCd(p1.shieldCd);
    return this.result;
  }

  killMinion(m, silent = false) {
    const i = this.minions.indexOf(m);
    if (i < 0) return;
    this.minions.splice(i, 1);
    this.group.remove(m.m);
    sfx.pop();
    this.G.particles.burst(m.pos, { count: 26, speed: 10, color: new THREE.Color(0.8, 0.3, 1.3), size: 0.6, life: 0.6 });
    if (!silent) {
      for (let k = 0; k < 2; k++) {
        this.G.gems.spawn(m.pos.clone(), { vel: new THREE.Vector3(rand(-5, 5), rand(1, 4), rand(-5, 5)), floaty: true, magnet: 7, life: 12 });
      }
    }
  }

  beginDefeat() {
    const boss = this.boss;
    boss.dead = true;
    this.state = 'defeat';
    this.stateT = 0;
    this.defeatBurst = 0;
    sfx.growl();
    for (const s of this.enemyShots) this.group.remove(s.obj);
    this.enemyShots.length = 0;
    for (const m of [...this.minions]) this.killMinion(m);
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
      const lines = [
        'You beat the Void Serpent! Grab the gems! Now, deeper into the black hole!',
        'Bye bye, Kraken! You are amazing! One more monster to go!',
        null,
      ];
      if (lines[this.bossIndex]) say(lines[this.bossIndex], '🎉');
      sfx.chime();
    } else if (t > 7.5 && !this.result) {
      this.result = this.bossIndex < 2 ? 'next' : 'won';
    }
  }

  updateCamera(dt) {
    const G = this.G;
    const { p1, p2 } = G.team;
    const p2Human = input.p2Joined;
    const F = tmp.copy(p1.pos);
    let sep = 0;
    if (p2Human && !p2.hidden) {
      F.add(p2.pos).multiplyScalar(0.5);
      sep = p1.pos.distanceTo(p2.pos);
    }
    const B = this.boss && !this.boss.dead ? this.boss.center : tmp2.set(0, 6, 0);
    const out = tmp3.set(F.x - B.x, 0, F.z - B.z);
    if (out.lengthSq() < 0.01) out.set(0, 0, 1);
    out.normalize();
    const dist = 12 + sep * 0.55 + (p1.inBeast ? 6 : 0);
    const height = 5.6 + sep * 0.15 + (this.bossIndex === 2 ? 1.5 : 0);
    const want = new THREE.Vector3(F.x + out.x * dist, F.y + height, F.z + out.z * dist);
    this.camPos.x = damp(this.camPos.x, want.x, 3.5, dt);
    this.camPos.y = damp(this.camPos.y, want.y, 3.5, dt);
    this.camPos.z = damp(this.camPos.z, want.z, 3.5, dt);
    const look = new THREE.Vector3().copy(F).lerp(new THREE.Vector3(B.x, Math.min(B.y, 9), B.z), 0.38);
    look.y += 2.2;
    this.camLook.x = damp(this.camLook.x, look.x, 5, dt);
    this.camLook.y = damp(this.camLook.y, look.y, 5, dt);
    this.camLook.z = damp(this.camLook.z, look.z, 5, dt);
    const cam = G.camera;
    cam.position.copy(this.camPos);
    this.shakeAmt = Math.max(0, this.shakeAmt - dt * 1.8);
    if (this.shakeAmt > 0) cam.position.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(this.shakeAmt * 0.6));
    cam.lookAt(this.camLook);
  }

  dispose() {
    if (this.boss) this.boss.dispose();
    this.clearShots();
    this.G.gems.clear();
    this.G.scene.remove(this.group);
    hud.boss(false);
  }
}

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmp3 = new THREE.Vector3();
const camF = new THREE.Vector3();
const camR = new THREE.Vector3();
