import * as THREE from 'three';
import { U, rand, TAU } from './core.js';

function canvasTex(size, draw) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const TEX = {};

export function initTextures() {
  TEX.glow = canvasTex(128, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.15, 'rgba(255,255,255,0.6)');
    gr.addColorStop(0.45, 'rgba(255,255,255,0.14)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
  });
  TEX.flare = canvasTex(256, (g, s) => {
    const c = s / 2;
    const gr = g.createRadialGradient(c, c, 0, c, c, c);
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(0.08, 'rgba(255,255,255,0.8)');
    gr.addColorStop(0.3, 'rgba(255,255,255,0.1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
    g.globalCompositeOperation = 'lighter';
    for (let k = 0; k < 2; k++) {
      const lg = k === 0 ? g.createLinearGradient(0, c, s, c) : g.createLinearGradient(c, 0, c, s);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(0.5, 'rgba(255,255,255,0.9)');
      lg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = lg;
      if (k === 0) g.fillRect(0, c - 2, s, 4);
      else g.fillRect(c - 2, 0, 4, s);
    }
  });
  TEX.cloud = canvasTex(256, (g, s) => {
    for (let i = 0; i < 40; i++) {
      const x = s / 2 + rand(-1, 1) * s * 0.22;
      const y = s / 2 + rand(-1, 1) * s * 0.22;
      const r = rand(0.12, 0.3) * s;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,0.12)');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, s, s);
    }
  });
  TEX.ring = canvasTex(256, (g, s) => {
    const c = s / 2;
    const gr = g.createRadialGradient(c, c, s * 0.3, c, c, s * 0.5);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.7, 'rgba(255,255,255,0.9)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, s, s);
  });
}

export function glowSprite(color, scale = 1, opacity = 1, tex = TEX.glow) {
  const m = new THREE.SpriteMaterial({
    map: tex,
    color,
    transparent: true,
    opacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(scale);
  return s;
}

// ---------------- Particles ----------------
const P_VERT = /* glsl */ `
attribute float size; attribute float alpha; attribute vec3 color;
uniform float uProj;
varying vec3 vColor; varying float vAlpha;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(size * uProj / max(-mv.z, 0.1), 0.0, 256.0);
  vColor = color; vAlpha = alpha;
  gl_Position = projectionMatrix * mv;
}`;
const P_FRAG = /* glsl */ `
uniform sampler2D uTex;
varying vec3 vColor; varying float vAlpha;
void main(){
  vec4 t = texture2D(uTex, gl_PointCoord);
  gl_FragColor = vec4(vColor * t.rgb * t.a * vAlpha, 1.0);
}`;

export class Particles {
  constructor(max = 5000) {
    this.max = max;
    this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    const geo = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    this.aAlpha = new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.aPos);
    geo.setAttribute('color', this.aCol);
    geo.setAttribute('size', this.aSize);
    geo.setAttribute('alpha', this.aAlpha);
    geo.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uProj: U.proj, uTex: { value: TEX.glow } },
      vertexShader: P_VERT,
      fragmentShader: P_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  emit(x, y, z, vx, vy, vz, color, size, life, drag = 1.5, grav = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    const i3 = i * 3;
    this.pos[i3] = x; this.pos[i3 + 1] = y; this.pos[i3 + 2] = z;
    this.vel[i3] = vx; this.vel[i3 + 1] = vy; this.vel[i3 + 2] = vz;
    this.col[i3] = color.r; this.col[i3 + 1] = color.g; this.col[i3 + 2] = color.b;
    this.size0[i] = size;
    this.size[i] = size;
    this.alpha[i] = 1;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.drag[i] = drag;
    this.grav[i] = grav;
  }

  burst(p, { count = 30, speed = 10, color, colors, size = 0.6, life = 0.9, drag = 2, grav = 0, spread = 1, dir = null } = {}) {
    const c = new THREE.Color();
    for (let k = 0; k < count; k++) {
      let vx, vy, vz;
      // random direction in sphere
      const u = rand(-1, 1);
      const th = rand(TAU);
      const s = Math.sqrt(1 - u * u);
      vx = s * Math.cos(th); vy = u; vz = s * Math.sin(th);
      if (dir) {
        vx = dir.x + vx * spread; vy = dir.y + vy * spread; vz = dir.z + vz * spread;
      }
      const sp = speed * rand(0.35, 1);
      if (colors) c.copy(colors[(Math.random() * colors.length) | 0]);
      else if (color) c.copy(color);
      else c.setHSL(Math.random(), 1, 0.65);
      this.emit(p.x, p.y, p.z, vx * sp, vy * sp, vz * sp, c, size * rand(0.6, 1.3), life * rand(0.6, 1.2), drag, grav);
    }
  }

  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove
        const last = --this.n;
        if (i !== last) this.copy(last, i);
        continue;
      }
      const i3 = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[i3] *= d; this.vel[i3 + 1] = this.vel[i3 + 1] * d - this.grav[i] * dt; this.vel[i3 + 2] *= d;
      this.pos[i3] += this.vel[i3] * dt;
      this.pos[i3 + 1] += this.vel[i3 + 1] * dt;
      this.pos[i3 + 2] += this.vel[i3 + 2] * dt;
      const t = this.life[i] / this.maxLife[i];
      this.alpha[i] = t < 0.5 ? t * 2 : 1;
      this.size[i] = this.size0[i] * (0.4 + 0.6 * t);
      i++;
    }
    this.points.geometry.setDrawRange(0, this.n);
    this.aPos.needsUpdate = true;
    this.aCol.needsUpdate = true;
    this.aSize.needsUpdate = true;
    this.aAlpha.needsUpdate = true;
  }

  copy(a, b) {
    const a3 = a * 3, b3 = b * 3;
    for (let k = 0; k < 3; k++) {
      this.pos[b3 + k] = this.pos[a3 + k];
      this.vel[b3 + k] = this.vel[a3 + k];
      this.col[b3 + k] = this.col[a3 + k];
    }
    this.size[b] = this.size[a];
    this.size0[b] = this.size0[a];
    this.alpha[b] = this.alpha[a];
    this.life[b] = this.life[a];
    this.maxLife[b] = this.maxLife[a];
    this.drag[b] = this.drag[a];
    this.grav[b] = this.grav[a];
  }

  clear() {
    this.n = 0;
  }
}

// Expanding ring shockwave (billboard ring texture or flat ring)
export class Shockwaves {
  constructor(scene) {
    this.scene = scene;
    this.list = [];
  }
  spawn(pos, color, { size = 6, life = 0.6, flat = false, normal = null } = {}) {
    let obj;
    if (flat) {
      const m = new THREE.MeshBasicMaterial({ map: TEX.ring, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      obj = new THREE.Mesh(SHOCK_GEO, m);
      if (normal) obj.lookAt(normal);
      else obj.rotation.x = -Math.PI / 2;
    } else {
      obj = glowSprite(color, 1, 1, TEX.ring);
    }
    obj.position.copy(pos);
    this.scene.add(obj);
    this.list.push({ obj, t: 0, life, size });
  }
  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i];
      s.t += dt;
      const k = s.t / s.life;
      if (k >= 1) {
        this.scene.remove(s.obj);
        s.obj.material.dispose();
        this.list.splice(i, 1);
        continue;
      }
      const sc = s.size * (0.2 + Math.sqrt(k) * 1.0);
      s.obj.scale.set(sc, sc, sc);
      s.obj.material.opacity = 1 - k;
    }
  }
  clear() {
    for (const s of this.list) { this.scene.remove(s.obj); s.obj.material.dispose(); }
    this.list.length = 0;
  }
}
const SHOCK_GEO = new THREE.PlaneGeometry(1, 1);

// ---------------- emoji pictures for 3D signs ----------------
const emojiTexCache = new Map();
export function emojiTexture(e) {
  if (emojiTexCache.has(e)) return emojiTexCache.get(e);
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '200px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  g.fillText(e, 128, 140);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  emojiTexCache.set(e, t);
  return t;
}

export function emojiSprite(e, size = 4) {
  const m = new THREE.SpriteMaterial({ map: emojiTexture(e), color: new THREE.Color(1.5, 1.5, 1.5), transparent: true, depthWrite: false });
  const s = new THREE.Sprite(m);
  s.scale.setScalar(size);
  s.renderOrder = 10;
  return s;
}

// Does this device draw this emoji in color? (older iPads may not know newer emoji)
export function emojiOk(e) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const g = c.getContext('2d');
    g.textBaseline = 'middle';
    g.font = '28px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
    g.fillText(e, 0, 16);
    const d = g.getImageData(0, 0, 32, 32).data;
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gg = d[i + 1], b = d[i + 2], a = d[i + 3];
      if (a > 0 && Math.max(r, gg, b) - Math.min(r, gg, b) > 40) return true;
    }
    return false;
  } catch (err) {
    return true;
  }
}
