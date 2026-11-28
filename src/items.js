import * as THREE from 'three';
import { U, GLSL_PAL, rand, TAU } from './core.js';
import { TEX } from './fx.js';

// ---------------- star gems ----------------
const GEM_GEO = new THREE.OctahedronGeometry(0.55, 0);
GEM_GEO.scale(1, 1.35, 1);
GEM_GEO.userData.shared = true;
export const GEM_MAT = new THREE.ShaderMaterial({
  uniforms: { uTime: U.time },
  vertexShader: /* glsl */ `
    varying vec3 vN; varying vec3 vV; varying float vSeed;
    void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz);
      vSeed = modelMatrix[3].x * 0.13 + modelMatrix[3].z * 0.07; gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: /* glsl */ `
    uniform float uTime; varying vec3 vN; varying vec3 vV; varying float vSeed;
    ${GLSL_PAL}
    void main(){ float ndv = abs(dot(vN, vV)); float f = pow(1.0 - ndv, 1.5);
      vec3 c = pal(ndv * 0.8 + vSeed + uTime * 0.25 + vN.y * 0.3);
      vec3 col = c * (0.55 + f * 1.4) + vec3(1.0) * pow(ndv, 12.0) * 0.9;
      gl_FragColor = vec4(col * 1.3, 1.0); }`,
});
const GEM_GLOW = new THREE.SpriteMaterial({ map: TEX.glow || null, color: new THREE.Color(1.0, 0.85, 1.0), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });

export function makeGemMesh() {
  if (!GEM_GLOW.map) GEM_GLOW.map = TEX.glow;
  const m = new THREE.Mesh(GEM_GEO, GEM_MAT);
  const s = new THREE.Sprite(GEM_GLOW);
  s.scale.setScalar(2.6);
  m.add(s);
  return m;
}

export class Gems {
  constructor(scene, particles) {
    this.scene = scene;
    this.particles = particles;
    this.list = [];
    this.onCollect = null; // (hero) => void
    this.pool = [];
  }

  spawn(pos, { vel = null, delay = 0, magnet = 4.5, floaty = false, life = Infinity, chase = false } = {}) {
    const mesh = this.pool.pop() || makeGemMesh();
    mesh.position.copy(pos);
    mesh.rotation.set(0, rand(TAU), 0);
    mesh.scale.setScalar(1);
    this.scene.add(mesh);
    const g = { mesh, pos: mesh.position, vel: vel ? vel.clone() : new THREE.Vector3(), delay, magnet, floaty, life, chase, t: rand(10) };
    this.list.push(g);
    return g;
  }

  update(dt, heroes) {
    const time = U.time.value;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const g = this.list[i];
      g.t += dt;
      g.delay -= dt;
      g.life -= dt;
      g.mesh.rotation.y += dt * 2.2;
      if (g.floaty) {
        g.vel.multiplyScalar(Math.exp(-2.2 * dt));
        g.pos.y += Math.sin(time * 2 + g.t) * dt * 0.4;
      }
      g.pos.addScaledVector(g.vel, dt);
      if (g.delay <= 0) {
        // nearest visible hero
        let best = null;
        let bd = Infinity;
        for (const h of heroes) {
          if (h.hidden) continue;
          const d = h.pos.distanceToSquared(g.pos);
          if (d < bd) { bd = d; best = h; }
        }
        if (best) {
          const d = Math.sqrt(bd);
          const reach = best.scale * 1.1 + 1.3;
          if (d < reach) {
            this.collect(i, best);
            continue;
          }
          const mag = g.magnet * (best.inBeast ? 3.5 : 1);
          if (d < mag || g.chase) {
            const pull = g.chase ? 38 : 26;
            g.pos.lerp(best.pos, Math.min(1, (pull * dt) / Math.max(d, 0.01)));
          }
        }
      }
      if (g.life <= 0) {
        this.particles.burst(g.pos, { count: 6, speed: 3, size: 0.3, life: 0.4 });
        this.remove(i);
      }
    }
  }

  collect(i, hero) {
    const g = this.list[i];
    this.particles.burst(g.pos, { count: 10, speed: 6, size: 0.4, life: 0.45 });
    this.remove(i);
    this.onCollect && this.onCollect(hero);
  }

  remove(i) {
    const g = this.list[i];
    this.scene.remove(g.mesh);
    this.pool.push(g.mesh);
    this.list.splice(i, 1);
  }

  // remove gems far behind the camera (chapter 1)
  cull(fn) {
    for (let i = this.list.length - 1; i >= 0; i--) if (fn(this.list[i])) this.remove(i);
  }

  clear() {
    while (this.list.length) this.remove(this.list.length - 1);
  }
}

// ---------------- shadow bubbles (chapter 1) ----------------
const BUBBLE_GEO = new THREE.IcosahedronGeometry(1, 4);
BUBBLE_GEO.userData.shared = true;
export const BUBBLE_MAT = new THREE.ShaderMaterial({
  uniforms: { uTime: U.time },
  vertexShader: /* glsl */ `
    uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP;
    void main(){ vec3 p = position * (1.0 + 0.06 * sin(position.y * 5.0 + uTime * 4.0) * sin(position.x * 4.0 + uTime * 3.0));
      vec4 wp = modelMatrix * vec4(p, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); vP = position;
      gl_Position = projectionMatrix * viewMatrix * wp; }`,
  fragmentShader: /* glsl */ `
    uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP;
    ${GLSL_PAL}
    void main(){ float ndv = abs(dot(vN, vV)); float f = pow(1.0 - ndv, 3.0);
      vec3 rim = pal(f * 1.3 + vP.y * 0.4 + uTime * 0.3) * f * 1.6;
      vec3 inner = vec3(0.02, 0.0, 0.05);
      gl_FragColor = vec4(inner + rim, 1.0); }`,
});

const EYE_MAT = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.6, 0.5) });
const EYE_GEO = new THREE.SphereGeometry(0.2, 12, 8);
EYE_GEO.scale(1, 0.6, 0.5);

export function makeBubbleMesh() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(BUBBLE_GEO, BUBBLE_MAT);
  b.scale.setScalar(1.8);
  g.add(b);
  const eyes = new THREE.Group();
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(EYE_GEO, EYE_MAT);
    e.position.set(s * 0.42, 0.25, 1.55);
    e.rotation.z = s * 0.25;
    eyes.add(e);
  }
  g.add(eyes);
  g.userData.eyes = eyes;
  // trapped gems inside
  for (let i = 0; i < 3; i++) {
    const gm = makeGemMesh();
    gm.scale.setScalar(0.5);
    gm.position.set(rand(-0.6, 0.6), rand(-0.6, 0.2), rand(-0.6, 0.4));
    g.add(gm);
  }
  return g;
}
