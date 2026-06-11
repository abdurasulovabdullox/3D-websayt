import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { GammaCorrectionShader } from 'three/addons/shaders/GammaCorrectionShader.js';

// ----------------------------------------------------------------------------
//  Reclaim — procedural luxury smartphone, studio lighting, bloom, scroll API
// ----------------------------------------------------------------------------

const COLORWAYS = {
  titanium: { body: 0x2b2d31, rail: 0x8a8d94, accent: 0x6fb1ff, name: 'Black Titanium' },
  silver:   { body: 0xd8dbe0, rail: 0xf2f4f7, accent: 0x9fd0ff, name: 'Liquid Silver' },
  emerald:  { body: 0x0f2a22, rail: 0x4f8f78, accent: 0x2ee6a6, name: 'Emerald' },
  blue:     { body: 0x18263f, rail: 0x5d7fb0, accent: 0x5aa0ff, name: 'Deep Blue' },
};

// State driven by GSAP ScrollTrigger from the DOM layer. The render loop eases
// the live phone toward these targets every frame for buttery motion.
const state = {
  rotX: 0.0,
  rotY: 0.0,
  rotZ: 0.0,
  posX: 0.0,
  posY: 0.0,
  zoom: 7.4,        // camera distance
  explode: 0.0,     // 0 = assembled, 1 = fully exploded
  screenGlow: 1.0,
  colorway: 'titanium',
  colorMix: 0.0,    // morph progress between previous and current colorway
};

let renderer, scene, camera, composer, bloomPass;
let phoneGroup, pivot;
let keyLight, fillLight, rimLight, accentLight;
let prevColor = COLORWAYS.titanium;
let curColor = COLORWAYS.titanium;
const parts = [];
const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
const clock = new THREE.Clock();

// live (eased) values
const live = { rotY: 0, rotX: 0, rotZ: 0, posX: 0, posY: 0, zoom: 7.4, explode: 0, glow: 1 };

function lerp(a, b, t) { return a + (b - a) * t; }
function lerpColor(c1, c2, t) {
  return new THREE.Color(c1).lerp(new THREE.Color(c2), t);
}

// ---------------------------------------------------------------- build phone
function makeMaterial(kind, color) {
  if (kind === 'body') {
    return new THREE.MeshPhysicalMaterial({
      color, metalness: 0.85, roughness: 0.38, clearcoat: 0.6,
      clearcoatRoughness: 0.35, reflectivity: 0.6,
    });
  }
  if (kind === 'rail') {
    return new THREE.MeshStandardMaterial({ color, metalness: 1.0, roughness: 0.22 });
  }
  if (kind === 'glass') {
    return new THREE.MeshPhysicalMaterial({
      color: 0x05070b, metalness: 0.1, roughness: 0.06, clearcoat: 1.0,
      clearcoatRoughness: 0.04, reflectivity: 1.0, envMapIntensity: 1.4,
    });
  }
  return new THREE.MeshStandardMaterial({ color });
}

function makeScreenTexture(accentHex) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 1024;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 1024);
  g.addColorStop(0, '#0a0e16');
  g.addColorStop(0.5, '#0c1422');
  g.addColorStop(1, '#070a10');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 512, 1024);
  // ambient glow orb
  const accent = '#' + new THREE.Color(accentHex).getHexString();
  const rg = ctx.createRadialGradient(256, 420, 20, 256, 420, 360);
  rg.addColorStop(0, accent + 'cc');
  rg.addColorStop(0.4, accent + '33');
  rg.addColorStop(1, '#00000000');
  ctx.fillStyle = rg; ctx.fillRect(0, 0, 512, 1024);
  // value figure
  ctx.fillStyle = '#eaf2ff';
  ctx.font = '700 130px Inter, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('$642', 256, 470);
  ctx.fillStyle = accent;
  ctx.font = '600 40px Inter, sans-serif';
  ctx.fillText('ESTIMATED VALUE', 256, 540);
  // notch / island
  ctx.fillStyle = '#000';
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(176, 60, 160, 52, 26); else ctx.rect(176, 60, 160, 52);
  ctx.fill();
  // bottom bar
  ctx.fillStyle = accent;
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(96, 900, 320, 70, 35); else ctx.rect(96, 900, 320, 70);
  ctx.fill();
  ctx.fillStyle = '#03121d';
  ctx.font = '700 34px Inter, sans-serif';
  ctx.fillText('ACCEPT OFFER', 256, 945);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

let screenMat;

function addPart(mesh, home, explodeVec) {
  mesh.userData.home = home.clone();
  mesh.userData.explode = explodeVec.clone();
  mesh.position.copy(home);
  phoneGroup.add(mesh);
  parts.push(mesh);
  return mesh;
}

function buildPhone() {
  phoneGroup = new THREE.Group();

  const W = 2.0, H = 4.25, D = 0.26, R = 0.34;

  // ---- chassis (back body) ----
  const chassis = new THREE.Mesh(
    new RoundedBoxGeometry(W, H, D, 6, R),
    makeMaterial('body', curColor.body)
  );
  chassis.name = 'body';
  addPart(chassis, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1.7));

  // ---- metallic side rail (slightly larger, thin) ----
  const rail = new THREE.Mesh(
    new RoundedBoxGeometry(W + 0.04, H + 0.04, D + 0.015, 6, R + 0.01),
    makeMaterial('rail', curColor.rail)
  );
  rail.name = 'rail';
  addPart(rail, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1.7));

  // ---- front glass + screen ----
  screenMat = new THREE.MeshPhysicalMaterial({
    map: makeScreenTexture(curColor.accent),
    emissiveMap: makeScreenTexture(curColor.accent),
    emissive: 0xffffff, emissiveIntensity: 0.55,
    metalness: 0.0, roughness: 0.08, clearcoat: 1.0, clearcoatRoughness: 0.03,
  });
  const screen = new THREE.Mesh(
    new RoundedBoxGeometry(W - 0.12, H - 0.12, 0.04, 5, R - 0.06),
    screenMat
  );
  screen.name = 'screen';
  screen.position.z = D / 2 + 0.005;
  addPart(screen, new THREE.Vector3(0, 0, D / 2 + 0.005), new THREE.Vector3(0, 0.35, 1.9));

  // glass overlay for reflections on top of the screen
  const glass = new THREE.Mesh(
    new RoundedBoxGeometry(W - 0.06, H - 0.06, 0.02, 5, R - 0.03),
    makeMaterial('glass')
  );
  glass.material.transparent = true;
  glass.material.opacity = 0.5;
  glass.name = 'glass';
  addPart(glass, new THREE.Vector3(0, 0, D / 2 + 0.03), new THREE.Vector3(0, 0.55, 2.45));

  // ---- internal: logic board (revealed on explode) ----
  const board = new THREE.Mesh(
    new RoundedBoxGeometry(W - 0.4, H - 1.6, 0.05, 3, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x0c3b2e, metalness: 0.5, roughness: 0.5 })
  );
  board.name = 'board';
  addPart(board, new THREE.Vector3(0, 0.4, 0.02), new THREE.Vector3(0.9, 0.9, 0.6));
  // chips on the board
  const chipMat = new THREE.MeshStandardMaterial({ color: 0x111317, metalness: 0.7, roughness: 0.35 });
  const chipGoldMat = new THREE.MeshStandardMaterial({ color: 0xc9a04a, metalness: 1.0, roughness: 0.3 });
  const cpu = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.55, 0.06), chipGoldMat);
  cpu.position.set(0, 0.2, 0.04); board.add(cpu);
  const chip2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.7, 0.05), chipMat);
  chip2.position.set(-0.45, -0.4, 0.04); board.add(chip2);
  const chip3 = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 0.05), chipMat);
  chip3.position.set(0.45, -0.5, 0.04); board.add(chip3);

  // ---- internal: battery ----
  const battery = new THREE.Mesh(
    new RoundedBoxGeometry(W - 0.5, H - 2.4, 0.12, 3, 0.06),
    new THREE.MeshStandardMaterial({ color: 0x1a1c22, metalness: 0.6, roughness: 0.45 })
  );
  battery.name = 'battery';
  addPart(battery, new THREE.Vector3(0, -0.9, 0.0), new THREE.Vector3(-0.95, -0.95, 0.55));

  // ---- camera module (back) ----
  const camModule = new THREE.Group();
  camModule.name = 'camModule';
  const bump = new THREE.Mesh(
    new RoundedBoxGeometry(1.05, 1.05, 0.16, 4, 0.22),
    makeMaterial('body', curColor.body)
  );
  camModule.add(bump);
  const lensRingMat = new THREE.MeshStandardMaterial({ color: curColor.rail, metalness: 1.0, roughness: 0.18 });
  const lensGlassMat = new THREE.MeshPhysicalMaterial({ color: 0x05070c, metalness: 0.2, roughness: 0.05, clearcoat: 1.0 });
  const lensPos = [[-0.22, 0.22], [0.22, 0.22], [0, -0.24]];
  lensPos.forEach(([lx, ly]) => {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.12, 32), lensRingMat);
    ring.rotation.x = Math.PI / 2; ring.position.set(lx, ly, 0.12); camModule.add(ring);
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.14, 32), lensGlassMat);
    lens.rotation.x = Math.PI / 2; lens.position.set(lx, ly, 0.15); camModule.add(lens);
  });
  // flash
  const flash = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 0.1, 16),
    new THREE.MeshStandardMaterial({ color: 0xfff4d8, emissive: 0xfff0c0, emissiveIntensity: 0.4 })
  );
  flash.rotation.x = Math.PI / 2; flash.position.set(0.42, -0.04, 0.1); camModule.add(flash);
  camModule.userData.bodyParts = [bump];
  camModule.userData.railParts = [];
  // place on back, top area
  addPart(camModule, new THREE.Vector3(-0.42, 1.32, -D / 2 - 0.02), new THREE.Vector3(-0.6, 1.0, -2.2));
  camModule.rotation.y = Math.PI; // facing back

  // tag which parts recolor with body / rail
  chassis.userData.tint = 'body';
  bump.userData.tint = 'body';
  rail.userData.tint = 'rail';

  pivot = new THREE.Group();
  pivot.add(phoneGroup);
  scene.add(pivot);
}

// ---------------------------------------------------------------- lighting
function buildLights() {
  scene.add(new THREE.AmbientLight(0x4a5570, 0.35));

  keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
  keyLight.position.set(4, 6, 6);
  scene.add(keyLight);

  fillLight = new THREE.DirectionalLight(0x88a0ff, 0.9);
  fillLight.position.set(-6, -2, 4);
  scene.add(fillLight);

  rimLight = new THREE.SpotLight(0xffffff, 60, 30, 0.5, 0.6, 1.2);
  rimLight.position.set(-3, 4, -7);
  scene.add(rimLight);

  accentLight = new THREE.PointLight(curColor.accent, 28, 22, 2.0);
  accentLight.position.set(3, -2, 5);
  scene.add(accentLight);

  // subtle environment via two big soft area-ish point lights
  const envA = new THREE.PointLight(0x2a3a66, 14, 40);
  envA.position.set(8, 8, -6); scene.add(envA);
  const envB = new THREE.PointLight(0x101218, 10, 40);
  envB.position.set(-8, -8, 6); scene.add(envB);
}

// ---------------------------------------------------------------- init
export function initScene(canvas) {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 0, state.zoom);

  buildLights();
  buildPhone();

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloomPass = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight), 0.7, 0.85, 0.2
  );
  composer.addPass(bloomPass);
  composer.addPass(new ShaderPass(GammaCorrectionShader));

  window.addEventListener('resize', onResize);
  window.addEventListener('pointermove', onPointerMove);

  animate();
}

function onResize() {
  const w = window.innerWidth, h = window.innerHeight;
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
}

function onPointerMove(e) {
  mouse.tx = (e.clientX / window.innerWidth) * 2 - 1;
  mouse.ty = (e.clientY / window.innerHeight) * 2 - 1;
}

// ---------------------------------------------------------------- colorway
export function setColorway(key) {
  if (!COLORWAYS[key] || key === state.colorway) return;
  prevColor = curColor;
  curColor = COLORWAYS[key];
  state.colorway = key;
  state.colorMix = 0;
  // animate the mix
  const start = performance.now();
  const dur = 700;
  function step() {
    const t = Math.min((performance.now() - start) / dur, 1);
    state.colorMix = t;
    applyColorMix(t);
    if (t < 1) requestAnimationFrame(step);
  }
  step();
}

function applyColorMix(t) {
  const body = lerpColor(prevColor.body, curColor.body, t);
  const rail = lerpColor(prevColor.rail, curColor.rail, t);
  const accent = lerpColor(prevColor.accent, curColor.accent, t);
  parts.forEach((p) => {
    if (p.userData.tint === 'body' && p.material) p.material.color.copy(body);
    if (p.userData.tint === 'rail' && p.material) p.material.color.copy(rail);
    p.traverse?.((c) => {
      if (c.userData?.tint === 'body' && c.material) c.material.color.copy(body);
      if (c.userData?.tint === 'rail' && c.material) c.material.color.copy(rail);
    });
  });
  if (accentLight) accentLight.color.copy(accent);
}

export function getColorways() {
  return Object.entries(COLORWAYS).map(([k, v]) => ({ key: k, name: v.name, accent: '#' + new THREE.Color(v.accent).getHexString() }));
}

// ---------------------------------------------------------------- scroll API
// Sections set targets; render loop eases toward them.
export const phoneState = state;

export function setTargets(obj) {
  Object.assign(state, obj);
}

// ---------------------------------------------------------------- loop
function animate() {
  requestAnimationFrame(animate);
  const t = clock.getElapsedTime();

  // ease mouse
  mouse.x = lerp(mouse.x, mouse.tx, 0.05);
  mouse.y = lerp(mouse.y, mouse.ty, 0.05);

  // ease live values toward targets
  const k = 0.07;
  live.rotY = lerp(live.rotY, state.rotY, k);
  live.rotX = lerp(live.rotX, state.rotX, k);
  live.rotZ = lerp(live.rotZ, state.rotZ, k);
  live.posX = lerp(live.posX, state.posX, k);
  live.posY = lerp(live.posY, state.posY, k);
  live.zoom = lerp(live.zoom, state.zoom, k);
  live.explode = lerp(live.explode, state.explode, k);
  live.glow = lerp(live.glow, state.screenGlow, k);

  if (pivot) {
    // idle float
    const floatY = Math.sin(t * 0.8) * 0.09;
    const floatRot = Math.sin(t * 0.5) * 0.05;

    pivot.position.x = live.posX;
    pivot.position.y = live.posY + floatY;

    // base rotation + mouse parallax + idle spin
    pivot.rotation.y = live.rotY + mouse.x * 0.35 + floatRot;
    pivot.rotation.x = live.rotX + mouse.y * 0.22;
    pivot.rotation.z = live.rotZ;

    // exploded view: ease each part toward home + explode offset
    parts.forEach((p) => {
      const home = p.userData.home, off = p.userData.explode;
      p.position.x = home.x + off.x * live.explode;
      p.position.y = home.y + off.y * live.explode;
      p.position.z = home.z + off.z * live.explode;
    });
  }

  // screen glow
  if (screenMat) screenMat.emissiveIntensity = 0.45 * live.glow;

  // camera zoom
  camera.position.z = lerp(camera.position.z, live.zoom, 0.08);

  // mouse-reactive key light
  if (keyLight) {
    keyLight.position.x = lerp(keyLight.position.x, 4 + mouse.x * 4, 0.05);
    keyLight.position.y = lerp(keyLight.position.y, 6 - mouse.y * 3, 0.05);
  }
  if (accentLight) {
    accentLight.position.x = lerp(accentLight.position.x, 3 - mouse.x * 3, 0.05);
    accentLight.position.y = lerp(accentLight.position.y, -2 - mouse.y * 2, 0.05);
  }

  composer.render();
}
