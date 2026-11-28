import * as THREE from 'three';
import { U, FAR, GLSL_NOISE, GLSL_PAL, rand, setLayer, TAU } from './core.js';
import { TEX } from './fx.js';

const BAKE_FRAG = /* glsl */ `
uniform float uInside;
varying vec3 vDir;
${GLSL_NOISE}
${GLSL_PAL}
float fbm(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<6;i++){ s+=a*snoise(p); p=p*2.03+vec3(1.7,-0.3,2.1); a*=0.5; } return s; }
vec3 hsv(float h, float s, float v){ vec3 k = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); return v * mix(vec3(1.0), k, s); }
float ridge(vec3 p){ float a=0.5, s=0.0; for(int i=0;i<5;i++){ s+=a*(1.0-abs(snoise(p))); p=p*2.1; a*=0.5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  vec3 col;
  if (uInside < 0.5) {
    // ---- outer space: aurora nebula ----
    float n = fbm(d * 1.4 + 3.0);
    float n2 = fbm(d * 3.2 - 7.0 + n);
    float rg = ridge(d * 2.2 + n * 0.8);
    float neb = smoothstep(-0.15, 0.75, n);
    float wisps = pow(clamp(rg - 0.45, 0.0, 1.0) * 1.9, 3.0);
    float dust = smoothstep(0.1, 0.7, n2) * neb;
    float ang = atan(d.z, d.x);
    // aurora curtains around a tilted band
    vec3 bd = normalize(vec3(0.2, 1.0, 0.35));
    float lat = dot(d, bd);
    float band = exp(-pow((lat - 0.05 - 0.25 * n) * 3.2, 2.0));
    float curt = pow(0.5 + 0.5 * sin(ang * 9.0 + n * 7.0 + n2 * 3.0), 4.0);
    float aur = band * (0.35 + curt) ;
    vec3 c1 = hsv(0.62 + 0.2 * n + 0.1 * d.y, 0.8, 1.0);
    vec3 c2 = hsv(fract(0.8 + 0.32 * n2 + 0.1 * n), 0.7, 1.0);
    vec3 c3 = hsv(fract(ang * 0.318 + lat * 0.7 + 0.25), 0.85, 1.0);
    col = vec3(0.003, 0.002, 0.012);
    col += c1 * neb * neb * 0.075;
    col += c2 * wisps * 0.15;
    col += c3 * aur * aur * 0.11;
    col -= col * dust * 0.55; // dark dust lanes
    // distant galactic core
    vec3 gc = normalize(vec3(-0.6, 0.15, -0.8));
    float g = max(dot(d, gc), 0.0);
    col += vec3(1.0, 0.8, 0.7) * pow(g, 90.0) * 0.35 + hsv(0.85, 0.5, 1.0) * pow(g, 10.0) * 0.035;
  } else {
    // ---- inside the black hole: rainbow vortex ----
    float y = d.y;
    float ang = atan(d.z, d.x);
    float rr = acos(clamp(-y, -1.0, 1.0)); // 0 at bottom (the drain)
    float lr = log(rr + 0.05);
    float n = fbm(vec3(cos(ang), sin(ang), lr) * 1.5);
    float arms = 0.5 + 0.5 * sin(ang * 3.0 - lr * 7.0 + n * 3.0);
    arms = pow(arms, 3.0);
    float fine = 0.5 + 0.5 * sin(ang * 11.0 - lr * 19.0 + n * 6.0);
    vec3 c = pal(lr * 0.5 + ang * 0.159 + n * 0.3);
    col = vec3(0.01, 0.004, 0.025);
    float bright = smoothstep(2.9, 0.2, rr); // stronger toward the drain
    col += c * c * arms * (0.25 + 0.5 * bright);
    col += c * fine * arms * 0.15;
    col += pal(n + 0.6) * pow(max(n, 0.0), 2.0) * 0.18;
    // dark center hole below, bright ring around it
    col *= smoothstep(0.05, 0.35, rr);
    col += vec3(1.0, 0.85, 0.7) * exp(-pow((rr - 0.42) * 9.0, 2.0)) * 0.7;
    // event horizon glow above
    col += pal(ang * 0.159 + 0.5) * exp(-pow((y - 0.75) * 4.0, 2.0)) * 0.05;
    col *= 0.42;
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }
`;

const DISP_FRAG = /* glsl */ `
uniform samplerCube uOut; uniform samplerCube uIn; uniform float uMix; uniform float uBright;
uniform mat3 uRotOut; uniform mat3 uRotIn; uniform vec3 uTint;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  vec3 a = textureCube(uOut, uRotOut * d).rgb;
  vec3 b = textureCube(uIn, uRotIn * d).rgb;
  vec3 c = mix(a, b, uMix) * uBright * uTint;
  gl_FragColor = vec4(c, 1.0);
}`;

const STAR_VERT = /* glsl */ `
attribute float size; attribute float phase; attribute vec3 color;
uniform float uTime; uniform float uPixel; uniform float uBright;
varying vec3 vColor; varying float vA;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float tw = 0.6 + 0.4 * sin(uTime * (0.8 + phase * 2.5) + phase * 50.0);
  gl_PointSize = size * uPixel * (0.7 + 0.3 * tw);
  vColor = color * uBright; vA = tw;
  gl_Position = projectionMatrix * mv;
  gl_Position.z = gl_Position.w * 0.9999;
}`;
const STAR_FRAG = /* glsl */ `
varying vec3 vColor; varying float vA;
void main(){
  vec2 p = gl_PointCoord - 0.5; float r2 = dot(p, p) * 4.0;
  float a = exp(-r2 * 5.0) + 0.5 * exp(-r2 * 40.0);
  gl_FragColor = vec4(vColor * a * vA, 1.0);
}`;

const NEAR_VERT = /* glsl */ `
attribute float size; attribute vec3 color;
uniform float uProj; uniform float uStretch;
varying vec3 vColor; varying float vFade;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = -mv.z;
  gl_PointSize = clamp(size * uProj / max(d, 0.5), 0.0, 40.0);
  vFade = smoothstep(900.0, 500.0, d) * smoothstep(2.0, 20.0, d);
  vColor = color;
  gl_Position = projectionMatrix * mv;
}`;
const NEAR_FRAG = /* glsl */ `
varying vec3 vColor; varying float vFade;
void main(){
  vec2 p = gl_PointCoord - 0.5; float r2 = dot(p, p) * 4.0;
  float a = exp(-r2 * 6.0) + 0.6 * exp(-r2 * 50.0);
  gl_FragColor = vec4(vColor * a * vFade, 1.0);
}`;

export function createSky(renderer, scene) {
  // ---- bake two cube maps once ----
  const bakeMat = new THREE.ShaderMaterial({
    uniforms: { uInside: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: BAKE_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const bakeScene = new THREE.Scene();
  bakeScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 64, 32), bakeMat));
  const size = 1024;
  const opts = { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter };
  const rtOut = new THREE.WebGLCubeRenderTarget(size, opts);
  const rtIn = new THREE.WebGLCubeRenderTarget(size, opts);
  const cubeCam = new THREE.CubeCamera(1, 100, rtOut);
  const oldTM = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  bakeMat.uniforms.uInside.value = 0;
  cubeCam.update(renderer, bakeScene);
  cubeCam.renderTarget = rtIn;
  bakeMat.uniforms.uInside.value = 1;
  cubeCam.update(renderer, bakeScene);
  renderer.toneMapping = oldTM;
  bakeMat.dispose();

  const group = new THREE.Group();
  scene.add(group);

  const dispMat = new THREE.ShaderMaterial({
    uniforms: {
      uOut: { value: rtOut.texture },
      uIn: { value: rtIn.texture },
      uMix: { value: 0 },
      uBright: { value: 1 },
      uTint: { value: new THREE.Color(1, 1, 1) },
      uRotOut: { value: new THREE.Matrix3() },
      uRotIn: { value: new THREE.Matrix3() },
    },
    vertexShader: SKY_VERT,
    fragmentShader: DISP_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1000, 48, 24), dispMat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);

  // ---- far stars ----
  const N = 4200;
  const pos = new Float32Array(N * 3);
  const col = new Float32Array(N * 3);
  const sz = new Float32Array(N);
  const ph = new Float32Array(N);
  const c = new THREE.Color();
  for (let i = 0; i < N; i++) {
    const u = rand(-1, 1);
    const th = rand(TAU);
    const s = Math.sqrt(1 - u * u);
    pos[i * 3] = s * Math.cos(th) * 900;
    pos[i * 3 + 1] = u * 900;
    pos[i * 3 + 2] = s * Math.sin(th) * 900;
    const big = Math.random() < 0.04;
    sz[i] = big ? rand(5, 9) : rand(1.6, 3.6);
    ph[i] = Math.random();
    const h = Math.random();
    c.setHSL(h < 0.5 ? rand(0.55, 0.7) : rand(0.0, 0.15), rand(0.2, 0.7), rand(0.7, 0.95));
    col[i * 3] = c.r * (big ? 1.6 : 1);
    col[i * 3 + 1] = c.g * (big ? 1.6 : 1);
    col[i * 3 + 2] = c.b * (big ? 1.6 : 1);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sg.setAttribute('color', new THREE.BufferAttribute(col, 3));
  sg.setAttribute('size', new THREE.BufferAttribute(sz, 1));
  sg.setAttribute('phase', new THREE.BufferAttribute(ph, 1));
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uTime: U.time, uPixel: U.pixel, uBright: { value: 1 } },
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const stars = new THREE.Points(sg, starMat);
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  group.add(stars);

  // few big flare stars
  for (let i = 0; i < 26; i++) {
    const m = new THREE.SpriteMaterial({ map: TEX.flare, color: new THREE.Color().setHSL(rand(), 0.6, 0.8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false });
    const sp = new THREE.Sprite(m);
    const u = rand(-0.8, 0.8);
    const th = rand(TAU);
    const s = Math.sqrt(1 - u * u);
    sp.position.set(s * Math.cos(th) * 880, u * 880, s * Math.sin(th) * 880);
    sp.scale.setScalar(rand(14, 34));
    sp.renderOrder = -8;
    group.add(sp);
  }
  setLayer(group, FAR);

  // ---- near parallax stars (layer 0, recycled around camera) ----
  const NN = 1600;
  const npos = new Float32Array(NN * 3);
  const ncol = new Float32Array(NN * 3);
  const nsz = new Float32Array(NN);
  const BOX = { x: 260, y: 170, z: 900 };
  for (let i = 0; i < NN; i++) {
    npos[i * 3] = rand(-BOX.x, BOX.x);
    npos[i * 3 + 1] = rand(-BOX.y, BOX.y);
    npos[i * 3 + 2] = rand(-BOX.z, 0);
    c.setHSL(rand(), rand(0.3, 0.9), rand(0.7, 0.9));
    ncol[i * 3] = c.r; ncol[i * 3 + 1] = c.g; ncol[i * 3 + 2] = c.b;
    nsz[i] = rand(0.6, 1.6);
  }
  const ng = new THREE.BufferGeometry();
  const npAttr = new THREE.BufferAttribute(npos, 3).setUsage(THREE.DynamicDrawUsage);
  ng.setAttribute('position', npAttr);
  ng.setAttribute('color', new THREE.BufferAttribute(ncol, 3));
  ng.setAttribute('size', new THREE.BufferAttribute(nsz, 1));
  const nearMat = new THREE.ShaderMaterial({
    uniforms: { uProj: U.proj, uStretch: { value: 0 } },
    vertexShader: NEAR_VERT,
    fragmentShader: NEAR_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const near = new THREE.Points(ng, nearMat);
  near.frustumCulled = false;
  scene.add(near);

  // ---- big soft nebula clouds for depth (layer 0) ----
  const clouds = new THREE.Group();
  scene.add(clouds);
  const cloudList = [];
  for (let i = 0; i < 26; i++) {
    const m = new THREE.SpriteMaterial({ map: TEX.cloud, color: new THREE.Color().setHSL(rand(0.5, 1.05) % 1, 0.9, 0.45), transparent: true, opacity: rand(0.05, 0.12), blending: THREE.AdditiveBlending, depthWrite: false });
    const sp = new THREE.Sprite(m);
    sp.scale.setScalar(rand(160, 380));
    sp.material.rotation = rand(TAU);
    clouds.add(sp);
    cloudList.push(sp);
  }
  function placeCloud(sp, camZ, first) {
    const side = Math.random() < 0.5 ? -1 : 1;
    sp.position.set(side * rand(110, 420), rand(-200, 200), camZ - (first ? rand(0, 1600) : rand(1300, 1700)));
  }
  let lastCamZ = 0;
  cloudList.forEach((s) => placeCloud(s, 0, true));

  const rotOut = new THREE.Matrix4();
  const rotIn = new THREE.Matrix4();
  let inAngle = 0;

  return {
    group,
    dispMat,
    starMat,
    near,
    clouds,
    setInside(v) { dispMat.uniforms.uMix.value = v; },
    setTint(col) { dispMat.uniforms.uTint.value.copy(col); },
    setBright(v) { dispMat.uniforms.uBright.value = v; starMat.uniforms.uBright.value = v; },
    resetClouds(camZ) { cloudList.forEach((s) => placeCloud(s, camZ, true)); lastCamZ = camZ; },
    showTravel(v) { near.visible = v; clouds.visible = v; },
    update(dt, camera, spin = 0.03) {
      group.position.copy(camera.position);
      const t = U.time.value;
      rotOut.makeRotationY(t * 0.004);
      dispMat.uniforms.uRotOut.value.setFromMatrix4(rotOut);
      inAngle += dt * spin;
      rotIn.makeRotationY(inAngle);
      dispMat.uniforms.uRotIn.value.setFromMatrix4(rotIn);
      // recycle near stars
      if (near.visible) {
        const cz = camera.position.z;
        const cx = camera.position.x;
        const cy = camera.position.y;
        for (let i = 0; i < NN; i++) {
          const i3 = i * 3;
          if (npos[i3 + 2] > cz + 20) {
            npos[i3 + 2] -= BOX.z + 20;
            npos[i3] = cx + rand(-BOX.x, BOX.x);
            npos[i3 + 1] = cy + rand(-BOX.y, BOX.y);
          }
        }
        npAttr.needsUpdate = true;
        for (const s of cloudList) if (s.position.z > cz + 100) placeCloud(s, cz, false);
        lastCamZ = cz;
      }
    },
    resetNear(camera) {
      for (let i = 0; i < NN; i++) {
        npos[i * 3] = camera.position.x + rand(-BOX.x, BOX.x);
        npos[i * 3 + 1] = camera.position.y + rand(-BOX.y, BOX.y);
        npos[i * 3 + 2] = camera.position.z + rand(-BOX.z, 0);
      }
      npAttr.needsUpdate = true;
    },
  };
}
