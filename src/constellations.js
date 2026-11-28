import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { U, TAU } from './core.js';
import { glowSprite } from './fx.js';

// ---------------------------------------------------------------------------
// Constellation data. Animals are drawn in profile facing +X, up +Y.
// Each part: pivot (in parent space), stars [x,y,z,size, kind?], lines [i,j].
// size 0 = invisible joint used only for lines. kind 'eye' = white star.
// ---------------------------------------------------------------------------

function mane(cx, cy, r, n) {
  const stars = [];
  const lines = [];
  const base = stars.length;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.2;
    // collar ring around the face (tilted disk)
    stars.push([cx + Math.sin(a) * r * 0.35, cy + Math.cos(a) * r, Math.sin(a) * r * 0.9, 0.2]);
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.2 + Math.PI / n;
    const rr = r * 1.45;
    stars.push([cx - 0.12 + Math.sin(a) * rr * 0.35, cy + Math.cos(a) * rr, Math.sin(a) * rr * 0.9, 0.14]);
  }
  for (let i = 0; i < n; i++) {
    lines.push([base + i, base + ((i + 1) % n)]);
    lines.push([base + i, base + n + i]);
    lines.push([base + ((i + 1) % n), base + n + i]);
  }
  return { stars, lines };
}

function legs(front, back, pivF, pivB) {
  const out = [];
  for (const z of [0.24, -0.24]) {
    out.push({ pivot: [pivF[0], pivF[1], z], stars: [[0, 0, 0, 0], ...front], lines: [[0, 1], [1, 2]], phase: z > 0 ? 0 : Math.PI });
    out.push({ pivot: [pivB[0], pivB[1], z], stars: [[0, 0, 0, 0], ...back], lines: [[0, 1], [1, 2]], phase: z > 0 ? Math.PI * 0.5 : Math.PI * 1.5 });
  }
  return out;
}

const LION = (() => {
  const m = mane(0.32, 0.22, 0.62, 9);
  const headStars = [
    [0, 0, 0, 0],
    [0.45, 0.48, 0, 0.22], // forehead
    [0.98, 0.18, 0, 0.27], // nose
    [0.62, -0.18, 0, 0.2], // jaw
    [0.62, 0.3, 0.14, 0.3, 'eye'],
    [0.62, 0.3, -0.14, 0.3, 'eye'],
    [0.3, 0.6, 0.16, 0.16], // ears
    [0.3, 0.6, -0.16, 0.16],
  ];
  const off = headStars.length;
  const head = {
    pivot: [1.05, 0.55, 0],
    stars: [...headStars, ...m.stars],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [1, 6], [1, 7], ...m.lines.map(([a, b]) => [a + off, b + off])],
  };
  return {
    star: new THREE.Color(1.0, 0.78, 0.32),
    line: new THREE.Color(1.0, 0.62, 0.2),
    aura: new THREE.Color(1.0, 0.55, 0.15),
    body: {
      stars: [
        [0.75, 0.45, 0, 0.3], // 0 shoulder
        [0.0, 0.52, 0, 0.22], // 1 back
        [-0.9, 0.42, 0, 0.3], // 2 hip
        [-1.0, 0.02, 0, 0.2], // 3 rump
        [-0.1, -0.12, 0, 0.18], // 4 belly
        [0.95, 0.02, 0, 0.25], // 5 chest
        [1.05, 0.55, 0, 0.0], // 6 neck
        [0.75, 0.0, 0.24, 0.12], // 7..10 leg roots
        [0.75, 0.0, -0.24, 0.12],
        [-0.85, 0.05, 0.24, 0.12],
        [-0.85, 0.05, -0.24, 0.12],
      ],
      lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [5, 6], [5, 7], [5, 8], [3, 9], [3, 10]],
    },
    head,
    legs: legs([[0.08, -0.5, 0, 0.14], [0.18, -0.95, 0, 0.22]], [[-0.18, -0.46, 0, 0.14], [0.0, -0.95, 0, 0.22]], [0.75, 0.0], [-0.85, 0.05]),
    tail: {
      pivot: [-0.9, 0.42, 0],
      stars: [[0, 0, 0, 0], [-0.5, 0.08, 0, 0.14], [-0.92, 0.42, 0, 0.14], [-1.02, 0.8, 0, 0.34]],
      lines: [[0, 1], [1, 2], [2, 3]],
    },
  };
})();

const COYOTE = {
  star: new THREE.Color(0.25, 0.8, 1.0),
  line: new THREE.Color(0.3, 0.42, 1.0),
  aura: new THREE.Color(0.25, 0.6, 1.0),
  body: {
    stars: [
      [0.7, 0.42, 0, 0.28],
      [0.0, 0.44, 0, 0.2],
      [-0.85, 0.4, 0, 0.28],
      [-0.95, 0.06, 0, 0.18],
      [-0.05, -0.06, 0, 0.16],
      [0.9, 0.06, 0, 0.22],
      [1.0, 0.55, 0, 0.0],
      [0.72, 0.02, 0.22, 0.1],
      [0.72, 0.02, -0.22, 0.1],
      [-0.82, 0.06, 0.22, 0.1],
      [-0.82, 0.06, -0.22, 0.1],
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [0, 6], [5, 6], [5, 7], [5, 8], [3, 9], [3, 10]],
  },
  head: {
    pivot: [1.0, 0.55, 0],
    stars: [
      [0, 0, 0, 0],
      [0.36, 0.32, 0, 0.2], // forehead
      [1.12, -0.02, 0, 0.27], // nose (long snout)
      [0.48, -0.14, 0, 0.17], // jaw
      [0.46, 0.2, 0.13, 0.28, 'eye'],
      [0.46, 0.2, -0.13, 0.28, 'eye'],
      [0.16, 0.42, 0.12, 0.1], // ear bases
      [0.08, 1.0, 0.16, 0.24], // ear tips
      [0.38, 0.4, -0.12, 0.1],
      [0.36, 0.98, -0.16, 0.24],
    ],
    lines: [[0, 1], [1, 2], [2, 3], [3, 0], [1, 6], [6, 7], [7, 1], [1, 8], [8, 9], [9, 1]],
  },
  legs: legs([[0.06, -0.55, 0, 0.12], [0.14, -1.06, 0, 0.2]], [[-0.22, -0.5, 0, 0.12], [0.04, -1.06, 0, 0.2]], [0.72, 0.02], [-0.82, 0.06]),
  tail: {
    pivot: [-0.85, 0.4, 0],
    stars: [[0, 0, 0, 0], [-0.5, -0.06, 0, 0.14], [-1.0, -0.26, 0, 0.16], [-1.5, -0.32, 0, 0.32], [-0.55, 0.2, 0, 0.12], [-1.05, 0.06, 0, 0.12]],
    lines: [[0, 1], [1, 2], [2, 3], [0, 4], [4, 5], [5, 3]],
  },
};

// Wings for the team-up Star Beast
function wingPart(side) {
  const stars = [[0, 0, 0, 0]];
  const lines = [];
  const feathers = 5;
  for (let f = 0; f < feathers; f++) {
    const k = f / (feathers - 1);
    const len = 2.4 - k * 0.6;
    const ang = 0.35 + k * 1.0;
    const prev = 0;
    let last = prev;
    for (let s = 1; s <= 3; s++) {
      const t = s / 3;
      const x = -Math.sin(ang) * len * t * 0.9;
      const y = Math.cos(ang) * len * t * 0.5 + t * 0.6;
      const z = side * (0.3 + len * t * 0.95);
      stars.push([x, y, z, s === 3 ? 0.3 : 0.16, 'rainbow']);
      lines.push([last, stars.length - 1]);
      last = stars.length - 1;
    }
    if (f > 0) lines.push([stars.length - 1, stars.length - 4]);
  }
  return { pivot: [0.4, 0.5, side * 0.2], stars, lines };
}

export const DATA = { lion: LION, coyote: COYOTE };

// ---------------------------------------------------------------------------
const STAR_VERT = /* glsl */ `
attribute float size; attribute float phase; attribute vec3 color;
uniform float uTime; uniform float uProj; uniform float uScale; uniform float uBright;
varying vec3 vColor; varying float vTw;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float tw = 0.82 + 0.18 * sin(uTime * 3.5 + phase * 6.28);
  gl_PointSize = clamp(size * 1.9 * uScale * tw * uProj / max(-mv.z, 0.2), 0.0, 220.0);
  vColor = color * uBright; vTw = tw;
  gl_Position = projectionMatrix * mv;
}`;
const STAR_FRAG = /* glsl */ `
uniform float uOpacity;
varying vec3 vColor; varying float vTw;
void main(){
  vec2 p = gl_PointCoord - 0.5; float r2 = dot(p, p) * 4.0;
  float core = exp(-r2 * 30.0);
  float halo = exp(-r2 * 5.0) * 0.45;
  float spike = (exp(-abs(p.x) * 70.0) * exp(-abs(p.y) * 7.0) + exp(-abs(p.y) * 70.0) * exp(-abs(p.x) * 7.0)) * 0.5;
  vec3 c = vColor * (halo + spike) + mix(vColor, vec3(1.0), 0.45) * core * 1.3;
  gl_FragColor = vec4(c * uOpacity * vTw, 1.0);
}`;

export const lineMats = new Set();
export function setLineResolution(w, h) {
  lineMats.forEach((m) => m.resolution.set(w, h));
}

function makeMats(D) {
  const star = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uProj: U.proj, uScale: { value: 1 }, uBright: { value: 1 }, uOpacity: { value: 1 } },
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const line = new LineMaterial({
    color: D.line,
    linewidth: 0.055,
    worldUnits: true,
    transparent: true,
    opacity: 0.6,
    depthWrite: false,
  });
  line.blending = THREE.AdditiveBlending;
  line.resolution.set(window.innerWidth, window.innerHeight);
  lineMats.add(line);
  return { star, line };
}

function makePart(def, D, mats) {
  const g = new THREE.Group();
  if (def.pivot) g.position.fromArray(def.pivot);
  const vis = def.stars.filter((s) => s[3] > 0);
  const n = vis.length;
  const pos = new Float32Array(n * 3);
  const size = new Float32Array(n);
  const phase = new Float32Array(n);
  const col = new Float32Array(n * 3);
  const c = new THREE.Color();
  vis.forEach((s, i) => {
    pos[i * 3] = s[0]; pos[i * 3 + 1] = s[1]; pos[i * 3 + 2] = s[2];
    size[i] = s[3];
    phase[i] = Math.random();
    if (s[4] === 'eye') c.setRGB(1.4, 1.4, 1.5);
    else if (s[4] === 'rainbow') c.setHSL((i * 0.09) % 1, 1, 0.65);
    else c.copy(D.star);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('phase', new THREE.BufferAttribute(phase, 1));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const pts = new THREE.Points(geo, mats.star);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  const lp = [];
  for (const [a, b] of def.lines) {
    const A = def.stars[a];
    const B = def.stars[b];
    lp.push(A[0], A[1], A[2], B[0], B[1], B[2]);
  }
  const lg = new LineSegmentsGeometry().setPositions(lp);
  const ls = new LineSegments2(lg, mats.line);
  ls.frustumCulled = false;
  ls.renderOrder = 2;
  g.add(ls, pts);
  return g;
}

// Builds an animated constellation animal. Root faces +X.
export function buildConstellation(kind, { wings = false } = {}) {
  const D = DATA[kind];
  const mats = makeMats(D);
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const body = makePart(D.body, D, mats);
  const head = makePart(D.head, D, mats);
  const tail = makePart(D.tail, D, mats);
  const legParts = D.legs.map((l) => {
    const p = makePart(l, D, mats);
    p.userData.phase = l.phase;
    return p;
  });
  inner.add(body, head, tail, ...legParts);
  const aura = glowSprite(D.aura, 4.2, 0.13);
  aura.position.set(0.1, 0.3, 0);
  aura.renderOrder = 1;
  inner.add(aura);
  const headGlow = glowSprite(D.star, 2.0, 0.12);
  headGlow.position.set(0.4, 0.2, 0);
  head.add(headGlow);

  let wingL = null;
  let wingR = null;
  if (wings) {
    const wm = makeMats({ ...D, line: new THREE.Color(0.9, 0.7, 1.0) });
    wingL = makePart(wingPart(1), D, wm);
    wingR = makePart(wingPart(-1), D, wm);
    inner.add(wingL, wingR);
    mats.wing = wm;
  }

  let gait = 0;
  const api = {
    kind,
    root,
    inner,
    mats,
    head,
    setScale(s) {
      root.scale.setScalar(s);
      mats.star.uniforms.uScale.value = s;
      mats.line.linewidth = 0.055 * s;
      if (mats.wing) {
        mats.wing.star.uniforms.uScale.value = s;
        mats.wing.line.linewidth = 0.05 * s;
      }
    },
    setBright(b) {
      mats.star.uniforms.uBright.value = b;
    },
    setOpacity(o) {
      mats.star.uniforms.uOpacity.value = o;
      mats.line.opacity = 0.6 * o;
      aura.material.opacity = 0.13 * o;
      headGlow.material.opacity = 0.12 * o;
    },
    animate(dt, move = 0.5) {
      const t = U.time.value;
      gait += dt * (4 + move * 7);
      const amp = 0.15 + move * 0.5;
      legParts.forEach((p) => {
        p.rotation.z = Math.sin(gait + p.userData.phase) * amp;
      });
      head.rotation.z = Math.sin(gait * 0.5) * 0.05 + Math.sin(t * 1.3) * 0.04;
      tail.rotation.z = Math.sin(t * 4.2) * 0.22 + 0.1;
      tail.rotation.y = Math.sin(t * 2.7) * 0.35;
      inner.position.y = Math.sin(gait * 0.5) * 0.05;
      if (wingL) {
        const f = Math.sin(t * 7) * 0.5;
        wingL.rotation.x = -f;
        wingR.rotation.x = f;
      }
    },
  };
  return api;
}

// SVG picture of the constellation for menus.
export function constellationSVG(kind) {
  const D = DATA[kind];
  const parts = [D.body, D.head, D.tail, ...D.legs];
  const dots = [];
  const segs = [];
  let minX = 9, maxX = -9, minY = 9, maxY = -9;
  for (const p of parts) {
    const ox = p.pivot ? p.pivot[0] : 0;
    const oy = p.pivot ? p.pivot[1] : 0;
    const P = p.stars.map((s) => [s[0] + ox + s[2] * 0.25, -(s[1] + oy) - s[2] * 0.1, s[3], s[4]]);
    for (const [a, b] of p.lines) segs.push([P[a], P[b]]);
    for (const s of P) {
      if (s[2] > 0) dots.push(s);
      minX = Math.min(minX, s[0]); maxX = Math.max(maxX, s[0]);
      minY = Math.min(minY, s[1]); maxY = Math.max(maxY, s[1]);
    }
  }
  const pad = 0.5;
  const vb = `${minX - pad} ${minY - pad} ${maxX - minX + pad * 2} ${maxY - minY + pad * 2}`;
  const sc = `#${D.star.getHexString()}`;
  const lc = `#${D.line.getHexString()}`;
  const id = `g-${kind}`;
  let out = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}"><defs><radialGradient id="${id}"><stop offset="0" stop-color="#fff"/><stop offset="0.35" stop-color="${sc}"/><stop offset="1" stop-color="${sc}" stop-opacity="0"/></radialGradient></defs>`;
  for (const [a, b] of segs) out += `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${lc}" stroke-width="0.045" stroke-opacity="0.8"/>`;
  for (const s of dots) {
    const r = s[2] * (s[3] === 'eye' ? 0.9 : 0.75);
    out += `<circle cx="${s[0]}" cy="${s[1]}" r="${r}" fill="url(#${id})"/>`;
  }
  return out + '</svg>';
}
