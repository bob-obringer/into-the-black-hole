import * as THREE from 'three';
import { U, rand, clamp, damp, lerp, TAU, smooth } from './core.js';
import { makeBubbleMesh } from './items.js';
import { glowSprite, TEX } from './fx.js';
import { sfx, playMusic } from './audio.js';
import { say } from './voice.js';
import { input } from './input.js';
import { hud } from './hud.js';

// ---- the course ----
export const TRACK_LEN = 6600;
const BOUND_X = 13;
const BOUND_Y = 7.5;
const BASE_SPEED = 38;

const pathX = (d) => 6.5 * Math.sin(d * 0.0042) + 3 * Math.sin(d * 0.011 + 1.3);
const pathY = (d) => 2.6 * Math.sin(d * 0.0065 + 0.5);

function buildCourse() {
  const ev = [];
  const ring = (d, x, y, extra = {}) => ev.push({ d, type: 'ring', x, y, r: 3.3, ...extra });
  const gem = (d, x, y) => ev.push({ d, type: 'gem', x, y });
  const bubble = (d, x, y) => ev.push({ d, type: 'bubble', x, y });

  // Section 1: ring road
  for (let d = 220; d < 2000; d += 88) {
    ring(d, pathX(d), pathY(d));
    for (let j = 1; j <= 3; j++) {
      const dd = d + j * 22;
      gem(dd, pathX(dd), pathY(dd));
    }
  }
  // Section 2: gem rivers + shadow bubbles
  for (let d = 2060; d < 3900; d += 270) {
    const k = rand(TAU);
    for (let j = 0; j < 12; j++) {
      const dd = d + j * 13;
      gem(dd, pathX(dd) + 5 * Math.sin(j * 0.5 + k), pathY(dd) + 2.2 * Math.cos(j * 0.42 + k));
    }
    ring(d + 200, pathX(d + 200), pathY(d + 200));
  }
  for (let d = 2150; d < 3900; d += 150) {
    const s = Math.random() < 0.5 ? -1 : 1;
    bubble(d, clamp(pathX(d) + s * rand(3, 7), -11, 11), clamp(pathY(d) + rand(-2.5, 2.5), -6, 6));
    if (Math.random() < 0.5) bubble(d + 30, clamp(pathX(d) - s * rand(2, 6), -11, 11), clamp(pathY(d) + rand(-3, 3), -6, 6));
  }
  // Section 3: moving rings, then the rainbow coil
  for (let d = 3950; d < 4650; d += 105) {
    ring(d, pathX(d), pathY(d), { move: { ax: rand(3.5, 6), ay: rand(1, 2.5), w: rand(0.8, 1.3), ph: rand(TAU) } });
    gem(d + 50, pathX(d + 50), pathY(d + 50));
  }
  for (let j = 0; j < 16; j++) {
    const d = 4720 + j * 24;
    const a = j * 0.48;
    const x = pathX(d) + 3.6 * Math.cos(a);
    const y = pathY(d) + 3.0 * Math.sin(a);
    ring(d, x, y, { coil: true, r: 3.1 });
    gem(d, x, y);
  }
  for (let d = 5200; d < 5800; d += 110) {
    ring(d, pathX(d), pathY(d), { move: { ax: rand(3, 5), ay: rand(1.5, 3), w: rand(1.0, 1.5), ph: rand(TAU) } });
    bubble(d + 55, clamp(pathX(d) + rand(-6, 6), -11, 11), clamp(pathY(d) + rand(-3, 3), -6, 6));
  }
  // Section 4: approach — gem sparkle spiral and the big gate
  for (let j = 0; j < 30; j++) {
    const d = 5850 + j * 18;
    const a = j * 0.6;
    gem(d, 4 * Math.cos(a) * (1 - j / 40), 3 * Math.sin(a) * (1 - j / 40));
  }
  ev.push({ d: 6460, type: 'ring', x: 0, y: 0, r: 9, gate: true });
  ev.sort((a, b) => a.d - b.d);
  return ev;
}

const RING_GEO = (() => {
  const g = new THREE.TorusGeometry(1, 0.07, 10, 72);
  const pos = g.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const a = Math.atan2(pos.getY(i), pos.getX(i));
    c.setHSL((a / TAU + 1) % 1, 1, 0.6);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
})();
const PORTAL_GEO = new THREE.CircleGeometry(1, 48);

function makeRing(r, gate) {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(0.8, 0.8, 0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const t = new THREE.Mesh(RING_GEO, mat);
  t.scale.setScalar(r);
  if (gate) t.scale.z = r * 2.5;
  g.add(t);
  const t2 = new THREE.Mesh(RING_GEO, mat);
  t2.scale.setScalar(r * 1.14);
  g.add(t2);
  const pm = new THREE.MeshBasicMaterial({ map: TEX.glow, color: new THREE.Color(0.6, 0.5, 1.0), transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, depthWrite: false });
  const portal = new THREE.Mesh(PORTAL_GEO, pm);
  portal.scale.setScalar(r * 1.4);
  g.add(portal);
  g.userData = { mat, pm, t, t2 };
  return g;
}

export class Chapter1 {
  constructor(G) {
    this.G = G;
    this.group = new THREE.Group();
    G.scene.add(this.group);
    this.course = buildCourse();
    this.next = 0;
    this.d = 0;
    this.rigZ = 0;
    this.speed = BASE_SPEED;
    this.boost = 0;
    this.rings = [];
    this.bubbles = [];
    this.combo = 0;
    this.comboT = 0;
    this.time = 0;
    this.lines = new Set();
    this.done = false;
    this.camPos = new THREE.Vector3(0, 3, 12);
    this.camLook = new THREE.Vector3(0, 0, -30);
    this.bhDir = new THREE.Vector3(0.13, 0.09, -1).normalize();
    this.ringsHit = 0;
  }

  start() {
    const G = this.G;
    const { p1, p2 } = G.team;
    p1.pos.set(-1.8, 0, 0);
    p2.pos.set(1.8, 0.4, 0);
    p1.vel.set(0, 0, 0);
    p2.vel.set(0, 0, 0);
    for (const h of [p1, p2]) { h.dir.set(0, 0, -1); h.setVisible(true); h.targetScale = 1; }
    p1.side = p1.kind === 'lion' ? 1 : -1;
    p2.side = -p1.side;
    G.sky.showTravel(true);
    G.sky.setInside(0);
    G.sky.setBright(1);
    G.sky.resetClouds(0);
    G.blackhole.group.visible = true;
    G.blackhole.setBright(1);
    G.camera.position.set(0, 3, 11);
    G.camera.fov = 62;
    G.sky.resetNear(G.camera);
    playMusic('travel');
    hud.trip(true, 0);
    hud.boss(false);
    this.say('Lion and Coyote! A black hole is gobbling up the stars. Fly to it and save the galaxy!', '🌌', 'intro');
    if (input.keyboard && !input.touch) hud.keysHelp(10000);
  }

  say(text, icon, key) {
    if (key && this.lines.has(key)) return;
    if (key) this.lines.add(key);
    say(text, icon);
  }

  spawn(e) {
    const z = -e.d;
    if (e.type === 'ring') {
      const m = makeRing(e.r, e.gate);
      m.position.set(e.x, e.y, z);
      this.group.add(m);
      this.rings.push({ e, m, x: e.x, y: e.y, z, r: e.r, passed: false, fade: 0, base: { x: e.x, y: e.y } });
    } else if (e.type === 'gem') {
      this.G.gems.spawn(new THREE.Vector3(e.x, e.y, z), { magnet: 4.5 });
    } else if (e.type === 'bubble') {
      const m = makeBubbleMesh();
      m.position.set(e.x, e.y, z);
      this.group.add(m);
      this.bubbles.push({ m, pos: m.position, hp: 3, wob: rand(TAU), flash: 0, alive: true });
    }
  }

  popBubble(b, byHero) {
    b.alive = false;
    this.group.remove(b.m);
    const G = this.G;
    sfx.pop();
    G.particles.burst(b.pos, { count: 40, speed: 14, size: 0.7, life: 0.8 });
    G.shocks.spawn(b.pos, new THREE.Color(0.8, 0.6, 1.0), { size: 7, life: 0.5 });
    for (let i = 0; i < 4; i++) {
      const v = new THREE.Vector3(rand(-6, 6), rand(-4, 6), rand(-4, 4));
      G.gems.spawn(b.pos.clone(), { vel: v, delay: 0.15, chase: true, magnet: 20 });
    }
    if (byHero) this.say('Pop! You freed the star gems!', '🫧', 'pop1');
  }

  control(h, inp, dt, isP2) {
    const target = new THREE.Vector3(inp.x * 17, inp.y * 13, 0);
    h.vel.x = damp(h.vel.x, target.x, 7, dt);
    h.vel.y = damp(h.vel.y, target.y, 7, dt);
    h.pos.x = clamp(h.pos.x + h.vel.x * dt, -BOUND_X, BOUND_X);
    h.pos.y = clamp(h.pos.y + h.vel.y * dt, -BOUND_Y, BOUND_Y);
  }

  aiControl(h, lead, dt) {
    // follow beside the leader, grab nearby gems, aim for rings
    const tx = lead.pos.x + (lead.pos.x > 6 ? -3.6 : 3.6);
    let goal = new THREE.Vector2(tx, lead.pos.y + 0.6);
    let bestD = 45;
    for (const r of this.rings) {
      if (r.passed) continue;
      const ahead = h.pos.z - r.z;
      if (ahead > 0 && ahead < bestD) { bestD = ahead; goal.set(r.x + (r.r > 4 ? 2.5 : 0.8), r.y + 0.4); }
    }
    if (bestD >= 45) {
      for (const g of this.G.gems.list) {
        const ahead = h.pos.z - g.pos.z;
        if (ahead > 0 && ahead < 25 && Math.abs(g.pos.x - h.pos.x) < 6 && Math.abs(g.pos.y - h.pos.y) < 4) {
          goal.set(g.pos.x, g.pos.y);
          break;
        }
      }
    }
    const vx = clamp((goal.x - h.pos.x) * 3, -15, 15);
    const vy = clamp((goal.y - h.pos.y) * 3, -12, 12);
    h.vel.x = damp(h.vel.x, vx, 4, dt);
    h.vel.y = damp(h.vel.y, vy, 4, dt);
    h.pos.x = clamp(h.pos.x + h.vel.x * dt, -BOUND_X, BOUND_X);
    h.pos.y = clamp(h.pos.y + h.vel.y * dt, -BOUND_Y, BOUND_Y);
  }

  aimFor(h) {
    let best = null;
    let bd = 90;
    for (const b of this.bubbles) {
      if (!b.alive) continue;
      const ahead = h.pos.z - b.pos.z;
      if (ahead < 4 || ahead > bd) continue;
      if (Math.abs(b.pos.x - h.pos.x) > 12 || Math.abs(b.pos.y - h.pos.y) > 9) continue;
      bd = ahead;
      best = b;
    }
    return best;
  }

  update(dt) {
    const G = this.G;
    const { p1, p2 } = G.team;
    this.time += dt;
    // speed + travel
    this.boost = Math.max(0, this.boost - dt * 9);
    const superOn = G.team.superOn;
    const targetSpeed = BASE_SPEED + this.boost + (superOn ? 22 : 0);
    this.speed = damp(this.speed, targetSpeed, 3, dt);
    const prevZ = this.rigZ;
    this.d += this.speed * dt;
    this.rigZ = -this.d;
    const progress = clamp(this.d / TRACK_LEN, 0, 1);

    // spawn ahead
    while (this.next < this.course.length && this.course[this.next].d < this.d + 700) this.spawn(this.course[this.next++]);

    // narration milestones
    if (this.d > 260) this.say('Fly through the rainbow rings to go faster!', '🌈', 'rings');
    if (this.d > 1150) this.say('Grab the star gems! They charge up your team super!', '💎', 'gems');
    if (this.d > 2080) this.say('Uh oh, shadow bubbles! Blast them to free the gems!', '🫧', 'bubbles');
    if (this.d > 3920) this.say('The rings are wiggling! Follow them!', '🌀', 'moving');
    if (this.d > 4650) this.say('A rainbow tunnel! Stay inside!', '🌈', 'coil');
    if (this.d > 5820) this.say('There it is... the black hole! Fly through the giant gate!', '🕳️', 'gate');

    // heroes
    const p2Human = input.p2Joined;
    p2.isAI = !p2Human;
    this.control(p1, input.p[0], dt);
    if (p2Human) this.control(p2, input.p[1], dt);
    else if (!p2.hidden) this.aiControl(p2, p1, dt);
    for (const h of [p1, p2]) {
      h.pos.z = this.rigZ;
      h.dir.set(h.vel.x * 0.012, h.vel.y * 0.004, -1).normalize();
      h.roll = damp(h.roll, -h.vel.x * 0.025, 6, dt);
      h.pitch = damp(h.pitch, h.vel.y * 0.03, 6, dt);
    }
    if (superOn) { p1.pos.y = clamp(p1.pos.y, -BOUND_Y + 1.5, BOUND_Y - 1); }

    // actions
    const inputs = [input.p[0], input.p[1]];
    const humans = p2Human ? [p1, p2] : [p1];
    humans.forEach((h, i) => {
      const inp = inputs[i];
      if (inp.shield) h.tryShield();
      if (inp.super && G.team.startSuper()) this.say('Team up! Star Beast!', '⭐', null);
      if (inp.attack && !h.hidden && !(superOn && h === p2)) {
        const b = this.aimFor(h);
        G.shots.fire(h, b ? b.pos : h.pos.clone().add(new THREE.Vector3(0, 0, -40)), { extra: this.speed });
      }
    });
    if (!p2Human && !p2.hidden) {
      const b = this.aimFor(p2);
      if (b && p2.pos.z - b.pos.z < 60) G.shots.fire(p2, b.pos, { aiScale: 0.6, extra: this.speed });
    }
    if (G.team.superReady) this.say('Your super is ready! Press Q or tap the star!', '⭐', 'superready');

    // shots vs bubbles
    const spheres = [];
    for (const b of this.bubbles) if (b.alive) spheres.push({ p: b.pos, r: 1.9, owner: b });
    G.shots.onHit = (hero, sp, dmg, point) => {
      const b = sp.owner;
      if (!b.alive) return;
      b.hp -= dmg;
      b.flash = 1;
      G.particles.burst(point, { count: 8, speed: 6, color: hero.color, size: 0.4, life: 0.4 });
      if (b.hp <= 0) this.popBubble(b, true);
    };
    G.shots.update(dt, spheres, (p) => {
      let best = null; let bd = 1e9;
      for (const b of this.bubbles) { if (!b.alive) continue; const d = b.pos.distanceToSquared(p); if (d < bd && b.pos.z < p.z) { bd = d; best = b.pos; } }
      return best;
    });

    // rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      const { m } = r;
      if (r.e.move && !r.passed) {
        const mv = r.e.move;
        r.x = r.base.x + mv.ax * Math.sin(this.time * mv.w + mv.ph);
        r.y = clamp(r.base.y + mv.ay * Math.cos(this.time * mv.w * 1.3 + mv.ph), -BOUND_Y, BOUND_Y);
        m.position.x = r.x;
        m.position.y = r.y;
      }
      m.userData.t.rotation.z += dt * 0.6;
      m.userData.t2.rotation.z += dt * 0.6;
      // pulse rings that are next up
      const ahead = this.rigZ - r.z;
      if (!r.passed) {
        const near = clamp(1 - Math.abs(ahead) / 200, 0, 1);
        m.userData.pm.opacity = 0.05 + near * 0.08;
        if (prevZ >= r.z && this.rigZ < r.z) {
          // crossing this frame: did a player fly through?
          let through = false;
          for (const h of humans) {
            const dx = h.pos.x - r.x;
            const dy = h.pos.y - r.y;
            if (dx * dx + dy * dy < (r.r + 0.5) * (r.r + 0.5) || (superOn && dx * dx + dy * dy < (r.r + 3) ** 2)) through = true;
          }
          r.passed = true;
          if (through) {
            this.combo++;
            this.comboT = 2.5;
            this.ringsHit++;
            this.boost = r.e.gate ? 40 : 18;
            sfx.ring(this.combo);
            const c = new THREE.Color().setHSL((this.combo * 0.11) % 1, 1, 0.65);
            G.shocks.spawn(new THREE.Vector3(r.x, r.y, r.z), c, { size: r.r * 4, life: 0.6, flat: true, normal: new THREE.Vector3(r.x, r.y, r.z + 10) });
            G.particles.burst(new THREE.Vector3(r.x, r.y, r.z), { count: 40, speed: 16, size: 0.6, life: 0.8 });
            r.fade = 0.001;
            if (r.e.gate) this.gatePassed = true;
          } else {
            this.combo = 0;
          }
        }
      }
      if (r.fade > 0) {
        r.fade += dt * 2.5;
        m.scale.setScalar(1 + r.fade * 0.8);
        m.userData.mat.opacity = Math.max(0, 1 - r.fade);
        m.userData.pm.opacity = Math.max(0, 0.3 * (1 - r.fade));
      }
      if (r.z > this.rigZ + 30) {
        this.group.remove(m);
        m.userData.mat.dispose();
        m.userData.pm.dispose();
        this.rings.splice(i, 1);
      }
    }
    this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 0;

    // bubbles: wobble + drift toward the team + bump on touch
    for (let i = this.bubbles.length - 1; i >= 0; i--) {
      const b = this.bubbles[i];
      if (!b.alive) { this.bubbles.splice(i, 1); continue; }
      b.wob += dt;
      const ahead = p1.pos.z - b.pos.z;
      if (ahead > 0 && ahead < 120) {
        b.pos.x = damp(b.pos.x, p1.pos.x, 0.35, dt);
        b.pos.y = damp(b.pos.y, p1.pos.y, 0.35, dt);
      }
      b.m.rotation.y = Math.sin(b.wob * 1.3) * 0.4;
      b.m.rotation.z = Math.sin(b.wob * 0.9) * 0.2;
      b.flash = Math.max(0, b.flash - dt * 4);
      b.m.scale.setScalar(1 + b.flash * 0.25);
      b.m.userData.eyes.scale.y = Math.sin(b.wob * 2.0) > 0.97 ? 0.1 : 1;
      for (const h of [p1, p2]) {
        if (h.hidden) continue;
        if (h.pos.distanceToSquared(b.pos) < (2.2 + h.scale) ** 2) {
          if (h.isAI || h.inBeast) { this.popBubble(b, false); break; }
          if (h.struck()) {
            G.team.loseGems(h, 2);
            this.say('Bonk! Blast the bubbles before they bump you!', '💥', 'bonk');
          }
          this.popBubble(b, false);
          break;
        }
      }
      if (b.alive && b.pos.z > this.rigZ + 30) {
        b.alive = false;
        this.group.remove(b.m);
      }
    }

    // gems: collect + cull behind
    G.gems.update(dt, [p1, p2]);
    G.gems.cull((g) => g.pos.z > this.rigZ + 25);

    G.team.updateSuper(dt);
    for (const h of [p1, p2]) h.update(dt, 0.75);

    // camera
    const cx = p2Human ? (p1.pos.x + p2.pos.x) / 2 : p1.pos.x * 0.8 + p2.pos.x * 0.2;
    const cy = p2Human ? (p1.pos.y + p2.pos.y) / 2 : p1.pos.y * 0.8 + p2.pos.y * 0.2;
    const sep = p2Human ? Math.abs(p1.pos.x - p2.pos.x) * 0.35 : 0;
    const back = 8.8 + sep + (superOn ? 5 : 0);
    this.camPos.set(cx * 0.6, cy * 0.55 + 2.2 + (superOn ? 1.5 : 0), this.rigZ + back);
    this.camLook.set(cx * 0.75, cy * 0.7 + 0.5, this.rigZ - 30);
    const cam = G.camera;
    cam.position.x = damp(cam.position.x, this.camPos.x, 5, dt);
    cam.position.y = damp(cam.position.y, this.camPos.y, 5, dt);
    cam.position.z = this.camPos.z;
    cam.lookAt(this.camLook);
    cam.rotation.z += -p1.vel.x * 0.002;
    cam.fov = damp(cam.fov, 60 + (this.speed - BASE_SPEED) * 0.35, 3, dt);
    cam.updateProjectionMatrix();

    // the black hole looms ahead (placed relative to the camera = "very far away")
    const ease = smooth(progress) * 0.65 + progress * progress * 0.35;
    const D = lerp(3200, 230, ease);
    const bh = G.blackhole;
    bh.group.position.copy(cam.position).addScaledVector(this.bhDir, D);
    bh.group.scale.setScalar(48);
    G.lens.worldPos.copy(bh.group.position);
    G.lens.worldRadius = 48;
    G.lens.strength = 0.25 + 0.55 * progress;

    hud.trip(true, progress);

    if (this.gatePassed || this.d > TRACK_LEN) this.done = true;
    return this.done;
  }

  dispose() {
    this.G.scene.remove(this.group);
    this.G.gems.clear();
    this.G.shots.clear();
    hud.trip(false);
  }
}
