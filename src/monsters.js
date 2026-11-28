import * as THREE from 'three';
import { U, GLSL_NOISE, GLSL_PAL } from './core.js';

// Dark monster skin with a glowing rim and pulsing veins.
export function monsterMat(rim, vein, { veinAmt = 1, base = new THREE.Color(0.012, 0.004, 0.03), rainbow = 0 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: U.time,
      uRim: { value: rim.clone() },
      uVein: { value: vein.clone() },
      uBase: { value: base.clone() },
      uFlash: { value: 0 },
      uVeinAmt: { value: veinAmt },
      uRainbow: { value: rainbow },
      uHot: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vec4 wp = modelMatrix * vec4(position, 1.0); vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - wp.xyz); vP = position;
        gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uRim; uniform vec3 uVein; uniform vec3 uBase; uniform float uFlash; uniform float uVeinAmt; uniform float uRainbow; uniform float uHot;
      varying vec3 vN; varying vec3 vV; varying vec3 vP;
      ${GLSL_NOISE}
      ${GLSL_PAL}
      void main(){
        float ndv = clamp(abs(dot(vN, vV)), 0.0, 1.0);
        float f = pow(1.0 - ndv, 2.4);
        float n = snoise(vP * 1.3 + vec3(0.0, uTime * 0.25, 0.0));
        float n2 = snoise(vP * 3.1 - vec3(uTime * 0.2));
        float veins = pow(1.0 - abs(n), 10.0) * 0.8 + pow(1.0 - abs(n2), 14.0) * 0.4;
        vec3 vc = mix(uVein, pal(n * 0.5 + vP.y * 0.1 + uTime * 0.1), uRainbow);
        vec3 col = uBase + uRim * f * 1.25 + vc * veins * uVeinAmt * (0.55 + 0.45 * sin(uTime * 3.0 + vP.y * 1.5));
        col += vec3(1.4, 0.3, 0.2) * uHot * (0.4 + f);
        col = mix(col, vec3(1.6, 1.5, 1.8), uFlash * 0.5);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
}

const SPHERE = new THREE.SphereGeometry(1, 28, 20);
const SPHERE_LO = new THREE.SphereGeometry(1, 16, 12);
const CONE = new THREE.ConeGeometry(1, 1, 10, 1);
CONE.translate(0, 0.5, 0); // base at origin, tip at +Y
SPHERE.userData.shared = true;
SPHERE_LO.userData.shared = true;
CONE.userData.shared = true;
export const GEO = { SPHERE, SPHERE_LO, CONE };

// A creepy glowing eye. Its +Z looks at whatever you point it at.
export function makeEye(r, iris, { slit = false } = {}) {
  const g = new THREE.Group();
  const scleraMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.25, 1.1, 0.85) });
  const sclera = new THREE.Mesh(SPHERE, scleraMat);
  sclera.scale.setScalar(r);
  g.add(sclera);
  const irisMat = new THREE.MeshBasicMaterial({ color: iris.clone() });
  const ir = new THREE.Mesh(SPHERE_LO, irisMat);
  ir.scale.set(r * 0.62, r * 0.62, r * 0.3);
  ir.position.z = r * 0.82;
  g.add(ir);
  const pupil = new THREE.Mesh(SPHERE_LO, new THREE.MeshBasicMaterial({ color: 0x000000 }));
  pupil.scale.set(slit ? r * 0.12 : r * 0.3, r * 0.5, r * 0.18);
  pupil.position.z = r * 0.98;
  g.add(pupil);
  g.userData = { irisMat, scleraMat, baseIris: iris.clone(), r };
  return g;
}

export function cone(r, h, mat) {
  const m = new THREE.Mesh(CONE, mat);
  m.scale.set(r, h, r);
  return m;
}

const glowCache = new Map();
export function basicGlow(color) {
  const key = color.getHexString() + color.r.toFixed(2);
  if (!glowCache.has(key)) glowCache.set(key, new THREE.MeshBasicMaterial({ color }));
  return glowCache.get(key);
}

// beam material: scrolling rainbow (or colored) energy
export function beamMat(color = null) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uOpacity: { value: 1 }, uColor: { value: color ? color.clone() : new THREE.Color(1, 1, 1) }, uRainbow: { value: color ? 0 : 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uOpacity; uniform vec3 uColor; uniform float uRainbow; varying vec2 vUv;
      ${GLSL_PAL}
      void main(){
        float edge = sin(vUv.x * 3.14159); edge = pow(edge, 1.5);
        float streak = 0.6 + 0.4 * sin(vUv.y * 40.0 - uTime * 30.0 + vUv.x * 6.28);
        vec3 c = mix(uColor, pal(vUv.y * 2.0 - uTime * 1.5), uRainbow);
        gl_FragColor = vec4((c * streak + vec3(0.35) * pow(edge, 6.0)) * edge * 1.1 * uOpacity, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}
export const BEAM_GEO = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
BEAM_GEO.userData.shared = true;

const up = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();
// stretch a unit cylinder between a and b
export function placeBeam(mesh, a, b, width) {
  tmp.copy(b).sub(a);
  const len = tmp.length();
  mesh.position.copy(a).addScaledVector(tmp, 0.5);
  mesh.quaternion.setFromUnitVectors(up, tmp.normalize());
  mesh.scale.set(width, len, width);
}

export function distToSegment(p, a, b) {
  const abx = b.x - a.x, aby = b.y - a.y, abz = b.z - a.z;
  const apx = p.x - a.x, apy = p.y - a.y, apz = p.z - a.z;
  const l2 = abx * abx + aby * aby + abz * abz;
  let t = l2 > 0 ? (apx * abx + apy * aby + apz * abz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  const dx = apx - abx * t, dy = apy - aby * t, dz = apz - abz * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
