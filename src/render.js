import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { U, FAR } from './core.js';
import { setLineResolution } from './constellations.js';

// Renders one camera layer into the composer's read buffer.
class LayerPass extends Pass {
  constructor(scene, camera, layer, clearAll) {
    super();
    this.scene = scene;
    this.camera = camera;
    this.layer = layer;
    this.clearAll = clearAll;
    this.needsSwap = false;
  }
  render(renderer, writeBuffer, readBuffer) {
    const old = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer);
    if (this.clearAll) {
      renderer.setClearColor(0x000000, 1);
      renderer.clear(true, true, true);
    } else {
      renderer.clearDepth();
    }
    this.camera.layers.set(this.layer);
    renderer.render(this.scene, this.camera);
    this.camera.layers.set(0);
    renderer.autoClear = old;
  }
}

const LensShader = {
  uniforms: {
    tDiffuse: { value: null },
    uCenter: { value: new THREE.Vector2(0.5, 0.5) },
    uRadius: { value: 0.05 },
    uStrength: { value: 0.0 },
    uAspect: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uCenter; uniform float uRadius; uniform float uStrength; uniform float uAspect;
    varying vec2 vUv;
    void main(){
      vec2 d = vUv - uCenter; d.x *= uAspect;
      float r = length(d);
      vec2 dir = d / max(r, 1e-5);
      float rs = uRadius;
      float defl = uStrength * rs * rs / max(r, rs * 0.35);
      defl *= smoothstep(rs * 14.0, rs * 3.0, r) * 0.7 + 0.3 * smoothstep(rs * 30.0, rs, r);
      vec2 sd = d - dir * defl;
      sd.x /= uAspect;
      vec3 col = texture2D(tDiffuse, uCenter + sd).rgb;
      // true shadow in the middle
      col *= mix(1.0, smoothstep(rs * 0.95, rs * 1.12, r), clamp(uStrength * 3.0, 0.0, 1.0));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function createRenderer(container) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 5000);

  const composer = new EffectComposer(renderer);
  const farPass = new LayerPass(scene, camera, FAR, true);
  const lensPass = new ShaderPass(LensShader);
  const nearPass = new LayerPass(scene, camera, 0, false);
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.75, 0.55, 0.32);
  const output = new OutputPass();
  composer.addPass(farPass);
  composer.addPass(lensPass);
  composer.addPass(nearPass);
  composer.addPass(bloom);
  composer.addPass(output);

  const lens = {
    strength: 0,
    worldPos: new THREE.Vector3(),
    worldRadius: 1,
  };

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, w * h > 1.4e6 ? 1.5 : 2);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    U.pixel.value = pr;
    setLineResolution(w * pr, h * pr);
    lensPass.uniforms.uAspect.value = w / h;
  }
  window.addEventListener('resize', resize);
  resize();

  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  function render() {
    U.proj.value = (renderer.domElement.height) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    // lensing setup
    if (lens.strength > 0.001) {
      tmp.copy(lens.worldPos).project(camera);
      const inFront = tmp.z < 1;
      // screen radius (fraction of height) of the hole
      const dist = camera.position.distanceTo(lens.worldPos);
      const ang = Math.atan(lens.worldRadius / Math.max(dist, 0.001));
      const rs = Math.tan(ang) / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * 0.5;
      lensPass.enabled = inFront;
      lensPass.uniforms.uCenter.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5);
      lensPass.uniforms.uRadius.value = rs;
      lensPass.uniforms.uStrength.value = lens.strength;
    } else {
      lensPass.enabled = false;
    }
    composer.render();
  }

  return { renderer, scene, camera, composer, bloom, lens, render, resize };
}
