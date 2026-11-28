import * as THREE from 'three';
import { rand, damp, TAU } from './core.js';
import { Hero } from './hero.js';
import { buildConstellation } from './constellations.js';
import { glowSprite, TEX } from './fx.js';
import { sfx } from './audio.js';
import { input } from './input.js';

export const GEMS_FOR_SUPER = 25;
export const SUPER_TIME = 7;

export class Team {
  constructor(G) {
    this.G = G;
    this.p1 = null;
    this.p2 = null;
    this.gems = 0;
    this.meter = 0;
    this.superT = 0;
    this.beast = null;
    this.halo = null;
    this.gemSound = 0;
  }

  setup(kind) {
    const G = this.G;
    if (this.p1) { this.p1.dispose(); this.p2.dispose(); }
    if (this.beast) G.scene.remove(this.beast.root, this.halo);
    const other = kind === 'lion' ? 'coyote' : 'lion';
    this.p1 = new Hero(kind, G.scene, G.particles);
    this.p1.isAI = false;
    this.p2 = new Hero(other, G.scene, G.particles);
    this.p2.isAI = !input.p2Joined;
    this.p1.side = 1;
    this.p2.side = -1;
    this.beast = buildConstellation(kind, { wings: true });
    this.beast.root.rotation.order = 'YXZ';
    this.beast.root.visible = false;
    G.scene.add(this.beast.root);
    this.halo = glowSprite(new THREE.Color(1, 0.8, 1), 10, 0);
    G.scene.add(this.halo);
    this.superT = 0;
  }

  get heroes() {
    return [this.p1, this.p2];
  }

  addGem() {
    this.gems++;
    this.meter = Math.min(1, this.meter + 1 / GEMS_FOR_SUPER);
    this.gemSound = (this.gemSound + 1) % 5;
    sfx.gem(this.gemSound);
  }

  // a hero got hurt: drop a few gems that can be picked up again
  loseGems(hero, n = 3) {
    const k = Math.min(n, this.gems);
    this.gems -= k;
    for (let i = 0; i < k; i++) {
      const a = rand(TAU);
      const v = new THREE.Vector3(Math.cos(a) * 9, rand(2, 6), Math.sin(a) * 9);
      this.G.gems.spawn(hero.pos, { vel: v, delay: 0.9, floaty: true, magnet: 5, life: 9 });
    }
  }

  get superReady() {
    return this.meter >= 1 && this.superT <= 0;
  }

  get superOn() {
    return this.superT > 0;
  }

  startSuper() {
    if (!this.superReady) return false;
    this.meter = 0;
    this.superT = SUPER_TIME;
    this.mergeT = 0;
    const { p1, p2 } = this;
    p1.inBeast = true;
    p1.targetScale = 2.3;
    p2.inBeast = true;
    sfx.superOn();
    this.G.particles.burst(p1.pos, { count: 80, speed: 18, size: 0.8, life: 1.1 });
    this.G.shocks.spawn(p1.pos, new THREE.Color(1, 0.9, 1), { size: 18, life: 0.8 });
    return true;
  }

  endSuper() {
    const { p1, p2 } = this;
    this.superT = 0;
    p1.inBeast = false;
    p2.inBeast = false;
    p1.targetScale = 1;
    p1.invuln = 1.2;
    p2.invuln = 1.2;
    p1.root.visible = true;
    this.beast.root.visible = false;
    this.halo.material.opacity = 0;
    if (p2.hidden) {
      p2.pos.copy(p1.pos).add(new THREE.Vector3(2.5, 0.5, 0));
      p2.setVisible(true);
      this.G.particles.burst(p2.pos, { count: 40, speed: 10, color: p2.color, size: 0.6, life: 0.8 });
    }
  }

  // Updates the merge + beast visuals. Returns true while super is running.
  updateSuper(dt) {
    if (this.superT <= 0) return false;
    const { p1, p2 } = this;
    this.superT -= dt;
    this.mergeT += dt;
    // partner flies into the leader, then they become the Star Beast
    if (!p2.hidden) {
      p2.pos.lerp(p1.pos, 1 - Math.exp(-8 * dt));
      if (this.mergeT > 0.35) {
        p2.setVisible(false);
        this.G.particles.burst(p1.pos, { count: 50, speed: 12, size: 0.7, life: 0.8 });
      }
    }
    const b = this.beast;
    b.root.visible = true;
    p1.root.visible = false;
    b.root.position.copy(p1.pos);
    b.root.rotation.copy(p1.root.rotation);
    b.setScale(p1.scale * 1.05);
    b.setBright(0.95 + 0.2 * Math.sin(this.superT * 12));
    b.animate(dt, 0.8);
    this.halo.position.copy(p1.pos);
    this.halo.scale.setScalar(p1.scale * 4.5 + Math.sin(this.superT * 6) * 0.5);
    this.halo.material.opacity = damp(this.halo.material.opacity, 0.12, 6, dt);
    this.halo.material.color.setHSL((this.superT * 0.3) % 1, 0.8, 0.75);
    // rainbow sparkles
    for (let i = 0; i < 2; i++) {
      const c = new THREE.Color().setHSL(Math.random(), 1, 0.6);
      this.G.particles.emit(p1.pos.x + rand(-2, 2), p1.pos.y + rand(-1, 2.5), p1.pos.z + rand(-2, 2), rand(-3, 3), rand(-1, 3), rand(-3, 3), c, rand(0.15, 0.4), rand(0.5, 1), 1.5);
    }
    if (this.superT <= 0) this.endSuper();
    return true;
  }
}
