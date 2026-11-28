import * as THREE from 'three';
import { U, FAR, GLSL_PAL, GLSL_NOISE, setLayer } from './core.js';
import { glowSprite, TEX } from './fx.js';

const DISK_VERT = /* glsl */ `
varying vec2 vUv; varying vec3 vPos;
void main(){ vUv = uv; vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const DISK_FRAG = /* glsl */ `
uniform float uTime; uniform float uInner; uniform float uOuter; uniform float uBright;
varying vec3 vPos;
${GLSL_PAL}
${GLSL_NOISE}
void main(){
  float r = length(vPos.xy);
  float a = atan(vPos.y, vPos.x);
  float k = (r - uInner) / (uOuter - uInner); // 0 inner .. 1 outer
  float swirl = a + uTime * (0.9 / (0.3 + k)) + log(r) * 3.0;
  float bands = 0.55 + 0.45 * sin(swirl * 6.0 + snoise(vec3(cos(a) * 2.0, sin(a) * 2.0, k * 6.0 - uTime * 0.2)) * 2.5);
  float n = snoise(vec3(cos(swirl) * 3.0, sin(swirl) * 3.0, k * 4.0));
  float glow = pow(1.0 - k, 2.2);
  float edge = smoothstep(0.0, 0.04, k) * smoothstep(1.0, 0.55, k);
  vec3 hot = vec3(1.3, 1.1, 0.85);
  vec3 col = mix(pal(k * 0.9 + a * 0.08 + uTime * 0.03), hot, pow(1.0 - k, 6.0));
  float doppler = 0.65 + 0.55 * cos(a - 0.6);
  float v = (bands * 0.7 + n * 0.25 + 0.35) * glow * edge * doppler;
  gl_FragColor = vec4(col * v * 1.8 * uBright, 1.0);
}
`;

const RING_FRAG = /* glsl */ `
uniform float uTime; uniform float uBright;
varying vec2 vUv;
${GLSL_PAL}
void main(){
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float ring = exp(-pow((r - 0.62) * 22.0, 2.0)) * 0.8 + exp(-pow((r - 0.62) * 6.0, 2.0)) * 0.15;
  vec3 c = mix(vec3(1.2, 1.05, 0.9), pal(a * 0.159 + uTime * 0.05), 0.35);
  gl_FragColor = vec4(c * ring * uBright, 1.0);
}`;

export function createBlackHole() {
  const group = new THREE.Group();
  const tilt = new THREE.Group();
  group.add(tilt);

  const hole = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  hole.renderOrder = 2;
  group.add(hole);

  // photon ring billboard
  const ringMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uBright: { value: 1 } },
    vertexShader: DISK_VERT.replace('vUv = uv;', 'vUv = uv;'),
    fragmentShader: RING_FRAG,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
  });
  const ring = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), ringMat);
  ring.renderOrder = 4;
  group.add(ring);

  // accretion disk
  const inner = 1.35;
  const outer = 5.2;
  const diskMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uInner: { value: inner }, uOuter: { value: outer }, uBright: { value: 1 } },
    vertexShader: DISK_VERT,
    fragmentShader: DISK_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const disk = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 160, 8), diskMat);
  disk.renderOrder = 3;
  tilt.add(disk);
  tilt.rotation.x = -1.32;
  tilt.rotation.z = 0.18;

  // faint jets
  const jetMat = new THREE.SpriteMaterial({ map: TEX.glow, color: new THREE.Color(0.6, 0.5, 1.0), transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const s of [1, -1]) {
    for (let i = 1; i <= 6; i++) {
      const sp = new THREE.Sprite(jetMat);
      sp.position.set(0, s * (1.2 + i * 1.2), 0);
      sp.scale.set(1.6 - i * 0.18, 2.4, 1);
      group.add(sp);
    }
  }

  const halo = glowSprite(new THREE.Color(0.9, 0.5, 1.0), 7, 0.22);
  halo.renderOrder = 1;
  group.add(halo);
  const halo2 = glowSprite(new THREE.Color(1.0, 0.75, 0.4), 3.4, 0.3);
  group.add(halo2);

  setLayer(group, FAR);

  const tmp = new THREE.Vector3();
  return {
    group,
    radius: 1,
    setBright(b) {
      diskMat.uniforms.uBright.value = b;
      ringMat.uniforms.uBright.value = b;
      halo.material.opacity = 0.22 * b;
      halo2.material.opacity = 0.3 * b;
    },
    update(camera) {
      // billboard the photon ring toward camera
      tmp.copy(camera.position);
      ring.lookAt(tmp);
    },
  };
}
