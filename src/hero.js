import * as THREE from 'three';
import { U, GLSL_PAL, rand, damp } from './core.js';
import { buildConstellation, DATA } from './constellations.js';
import { glowSprite, TEX } from './fx.js';
import { sfx } from './audio.js';

const SHIELD_MAT = new THREE.ShaderMaterial({
  uniforms: { uTime: U.time, uOpacity: { value: 1 } },
  vertexShader: /* glsl */ `
    varying vec3 vN; varying vec3 vV;
    void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: /* glsl */ `
    uniform float uTime; uniform float uOpacity; varying vec3 vN; varying vec3 vV;
    ${GLSL_PAL}
    void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.2); vec3 c = pal(f * 0.9 + uTime * 0.4 + vN.y * 0.4);
      float hex = 0.5 + 0.5 * sin(vN.x * 30.0 + uTime * 2.0) * sin(vN.y * 30.0) * sin(vN.z * 30.0);
      gl_FragColor = vec4(c * (f * 1.5 + 0.06 + hex * 0.08) * uOpacity, 1.0); }`,
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
});
const SHIELD_GEO = new THREE.IcosahedronGeometry(1, 3);

export const SHIELD_TIME = 2.6;
export const SHIELD_COOLDOWN = 7;

export class Hero {
  constructor(kind, scene, particles) {
    this.kind = kind;
    this.scene = scene;
    this.particles = particles;
    this.c = buildConstellation(kind);
    this.root = this.c.root;
    this.root.rotation.order = 'YXZ';
    scene.add(this.root);
    this.color = DATA[kind].star.clone();
    this.trailColor = DATA[kind].line.clone();
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.dir = new THREE.Vector3(0, 0, -1); // travel/facing direction
    this.side = 1; // which profile side faces the camera
    this.shield = new THREE.Mesh(SHIELD_GEO, SHIELD_MAT.clone());
    this.shield.material.uniforms.uTime = U.time;
    this.shield.scale.setScalar(2.4);
    this.shield.visible = false;
    scene.add(this.shield);
    this.shieldT = 0;
    this.shieldCd = 0;
    this.invuln = 0;
    this.slowT = 0;
    this.fireCd = 0;
    this.isAI = true;
    this.inBeast = false;
    this.hidden = false;
    this.scale = 1;
    this.targetScale = 1;
    this.roll = 0;
    this.pitch = 0;
    this.flash = 0;
    this.glow = glowSprite(this.color, 3, 0);
    scene.add(this.glow);
  }

  setVisible(v) {
    this.hidden = !v;
    this.root.visible = v;
    if (!v) this.shield.visible = false;
  }

  tryShield() {
    if (this.shieldCd > 0 || this.shieldT > 0) return false;
    this.shieldT = SHIELD_TIME;
    this.shieldCd = SHIELD_COOLDOWN;
    sfx.shield();
    return true;
  }

  get shielded() {
    return this.shieldT > 0 || this.inBeast;
  }

  // called when struck. returns true if it actually hurt
  struck() {
    if (this.invuln > 0 || this.hidden) return false;
    if (this.shielded) {
      sfx.block();
      this.particles.burst(this.pos, { count: 14, speed: 8, size: 0.5, life: 0.5 });
      this.invuln = 0.4;
      return false;
    }
    this.invuln = 1.6;
    this.flash = 1;
    sfx.hit();
    this.particles.burst(this.pos, { count: 30, speed: 12, color: this.color, size: 0.6, life: 0.7 });
    return true;
  }

  update(dt, moving = 0.5) {
    this.shieldT = Math.max(0, this.shieldT - dt);
    this.shieldCd = Math.max(0, this.shieldCd - dt);
    this.invuln = Math.max(0, this.invuln - dt);
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.flash = Math.max(0, this.flash - dt * 2);

    this.scale = damp(this.scale, this.targetScale, 5, dt);
    this.c.setScale(this.scale);
    this.root.position.copy(this.pos);
    const d = this.dir;
    const yaw = Math.atan2(-d.z, d.x) + this.side * 0.62;
    this.root.rotation.set(this.roll, yaw, this.pitch);
    this.c.animate(dt, moving);
    // blink while invulnerable after a hit
    const blink = this.invuln > 0 && this.shieldT <= 0 && !this.inBeast ? (Math.sin(this.invuln * 30) > 0 ? 0.35 : 1) : 1;
    this.c.setOpacity(blink);
    this.c.setBright(1 + this.flash * 2);

    // shield bubble
    const sh = this.shieldT > 0 && !this.hidden;
    this.shield.visible = sh;
    if (sh) {
      this.shield.position.copy(this.pos);
      const k = Math.min(1, this.shieldT * 3) * Math.min(1, (SHIELD_TIME - this.shieldT) * 8 + 0.2);
      this.shield.scale.setScalar(2.5 * this.scale * (0.9 + 0.1 * k));
      this.shield.material.uniforms.uOpacity.value = k * (this.shieldT < 0.6 ? 0.5 + 0.5 * Math.sin(this.shieldT * 40) : 1);
    }
    this.glow.position.copy(this.pos);
    this.glow.material.opacity = this.hidden ? 0 : 0.15 + this.flash * 0.5;
    this.glow.scale.setScalar(4 * this.scale);

    // star-dust trail
    if (!this.hidden) {
      const n = Math.random() < 0.5 + moving * 0.5 ? 1 : 0;
      for (let i = 0; i < n; i++) {
        const back = this.scale * 1.4;
        this.particles.emit(
          this.pos.x - d.x * back + rand(-0.3, 0.3),
          this.pos.y + rand(-0.2, 0.4) * this.scale,
          this.pos.z - d.z * back + rand(-0.3, 0.3),
          -d.x * 2 + rand(-0.5, 0.5), rand(-0.4, 0.4), -d.z * 2 + rand(-0.5, 0.5),
          Math.random() < 0.3 ? this.color : this.trailColor,
          rand(0.1, 0.26) * this.scale, rand(0.5, 1.0), 1.2,
        );
      }
    }
  }

  dispose() {
    this.scene.remove(this.root, this.shield, this.glow);
  }
}

// ----------------------------------------------------------------------------
// Hero attacks: Lion = Star Roar (expanding rings), Coyote = Howl Blast (homing darts)
// ----------------------------------------------------------------------------
const ROAR_GEO = new THREE.PlaneGeometry(1, 1);
const tmpV = new THREE.Vector3();

export class HeroShots {
  constructor(scene, particles) {
    this.scene = scene;
    this.particles = particles;
    this.list = [];
    this.onHit = null; // (hero, sphere, dmg, point)
  }

  fire(hero, aimPoint, { aiScale = 1, extra = 0 } = {}) {
    if (hero.fireCd > 0 || hero.hidden) return;
    const origin = hero.pos.clone();
    const dir = aimPoint ? aimPoint.clone().sub(origin).normalize() : hero.dir.clone();
    if (hero.kind === 'lion') {
      hero.fireCd = 0.62 / aiScale;
      const m = new THREE.MeshBasicMaterial({ map: TEX.ring, color: new THREE.Color(1.0, 0.62, 0.22), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(ROAR_GEO, m);
      mesh.position.copy(origin);
      this.scene.add(mesh);
      this.list.push({ kind: 'roar', hero, origin, dir, s: 0, speed: 52 + extra, range: 46 + extra * 0.6, half: 0.32, dmg: 4, mesh, hitSet: new Set() });
      if (!hero.isAI || Math.random() < 0.5) sfx.roar();
      this.particles.burst(origin.clone().addScaledVector(dir, 1.5), { count: 16, speed: 8, color: hero.color, size: 0.5, life: 0.5, dir, spread: 0.8 });
    } else {
      hero.fireCd = 0.16 / aiScale;
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: TEX.flare, color: new THREE.Color(0.7, 1.4, 1.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      sp.scale.setScalar(1.6);
      const spread = new THREE.Vector3(rand(-0.15, 0.15), rand(-0.1, 0.15), rand(-0.15, 0.15));
      const vel = dir.clone().add(spread).normalize().multiplyScalar(58 + extra);
      const p = origin.clone().add(new THREE.Vector3(rand(-0.4, 0.4), 0.3, rand(-0.4, 0.4)));
      sp.position.copy(p);
      this.scene.add(sp);
      this.list.push({ kind: 'dart', hero, pos: p, vel, life: 1.3, dmg: 1.1, speed: 58 + extra, mesh: sp, aim: aimPoint ? aimPoint.clone() : null });
      if (!hero.isAI || Math.random() < 0.35) sfx.howl();
    }
  }

  // spheres: [{p: Vector3, r, owner, mult}] ; returns nothing, calls onHit
  update(dt, spheres, homingTarget) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      let dead = false;
      if (s.kind === 'roar') {
        s.s += s.speed * dt;
        const width = 1.6 + s.s * 0.32;
        s.mesh.position.copy(s.origin).addScaledVector(s.dir, s.s);
        tmpV.copy(s.mesh.position).sub(s.dir);
        s.mesh.lookAt(tmpV);
        s.mesh.scale.set(width, width, width);
        s.mesh.material.opacity = Math.max(0, 1 - s.s / s.range) * Math.min(1, s.s / 6) * 0.85;
        for (const sp of spheres) {
          if (s.hitSet.has(sp.owner)) continue;
          tmpV.copy(sp.p).sub(s.origin);
          const along = tmpV.dot(s.dir);
          if (Math.abs(along - s.s) > 3 + sp.r) continue;
          const lat = tmpV.addScaledVector(s.dir, -along).length();
          if (lat < Math.max(along, 0) * Math.tan(s.half) + sp.r + 1.4) {
            s.hitSet.add(sp.owner);
            this.onHit && this.onHit(s.hero, sp, s.dmg * (sp.mult || 1), sp.p);
          }
        }
        if (s.s > s.range) dead = true;
      } else {
        s.life -= dt;
        // home toward the target point
        const tgt = homingTarget ? homingTarget(s.pos) : s.aim;
        if (tgt) {
          tmpV.copy(tgt).sub(s.pos).normalize().multiplyScalar(s.speed);
          s.vel.lerp(tmpV, 1 - Math.exp(-6 * dt));
        }
        s.pos.addScaledVector(s.vel, dt);
        s.mesh.position.copy(s.pos);
        if (Math.random() < 0.7) this.particles.emit(s.pos.x, s.pos.y, s.pos.z, rand(-1, 1), rand(-1, 1), rand(-1, 1), s.hero.trailColor, 0.35, 0.35, 2);
        for (const sp of spheres) {
          if (s.pos.distanceToSquared(sp.p) < (sp.r + 0.6) * (sp.r + 0.6)) {
            this.onHit && this.onHit(s.hero, sp, s.dmg * (sp.mult || 1), s.pos);
            dead = true;
            break;
          }
        }
        if (s.life <= 0) dead = true;
      }
      if (dead) {
        this.scene.remove(s.mesh);
        s.mesh.material.dispose();
        this.list.splice(i, 1);
      }
    }
  }

  clear() {
    for (const s of this.list) { this.scene.remove(s.mesh); s.mesh.material.dispose(); }
    this.list.length = 0;
  }
}
