/* 3D Cake test: shows SG's Blender cake (models/vanilla-cake.glb) with Three.js.
   - Drag or swipe to turn it; Turn buttons and arrow keys for keyboard and switch users.
   - Tap the cake to add the chosen decoration where the finger touched (raycast onto the 3D surface).
   - "Add one" puts a decoration on a random spot on top, so no pointing is needed.
   The model is fitted in code (size, centre, sitting on the plate), so a Blender export
   at any scale or position still shows the same way. */
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

const MODEL = "models/vanilla-cake.glb?v=1";
const CAKE_SIZE = 2;                 // the cake is scaled to this width
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

const $ = (id) => document.getElementById(id);
const canvas = $("view"), stage = $("stage"), loading = $("loading"), say = $("say");

// ---------- Renderer, scene, camera ----------
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
} catch (e) {
  loading.textContent = "This browser cannot show 3D pictures.";
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xf3e9dc);           // soft warm kitchen wall
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

// Soft lights: a warm sky / cool floor fill plus one gentle key light. No hard shadows.
scene.add(new THREE.HemisphereLight(0xfff4e0, 0xb9a7c9, 1.3));
const key = new THREE.DirectionalLight(0xffffff, 1.4);
key.position.set(2.5, 5, 3.5);
scene.add(key);

const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
const view = { yaw: 0.5, pitch: 0.42, goalYaw: 0.5, goalPitch: 0.42, dist: 6.2 };
const SIDE_PITCH = 0.42, TOP_PITCH = 1.15;

// Plate and a soft blurred shadow under the cake (a picture, cheap on iPads).
const plate = new THREE.Mesh(
  new THREE.CylinderGeometry(1.45, 1.3, 0.08, 64),
  new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35 })
);
plate.position.y = -0.04;
scene.add(plate);
scene.add(makeSoftShadow());

// Everything that turns with the cake lives in this group.
const cakeRoot = new THREE.Group();
scene.add(cakeRoot);
let cakeMesh = null;                 // the meshes we raycast against
let cakeTop = 1.5, cakeRadius = 1;

// ---------- Load the model ----------
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
loader.load(MODEL, (gltf) => {
  const model = gltf.scene;
  // Fit the model: scale to CAKE_SIZE wide, centre it, stand it on the plate.
  const box = new THREE.Box3().setFromObject(model);
  const size = box.getSize(new THREE.Vector3());
  const s = CAKE_SIZE / Math.max(size.x, size.z, 1e-6);
  model.scale.setScalar(s);
  box.setFromObject(model);
  const c = box.getCenter(new THREE.Vector3());
  model.position.x -= c.x; model.position.z -= c.z; model.position.y -= box.min.y;
  box.setFromObject(model);
  cakeTop = box.max.y; cakeRadius = Math.max(box.max.x, box.max.z);
  const meshes = [];
  model.traverse((o) => {
    if (!o.isMesh) return;
    meshes.push(o);
    const m = o.material;
    // The Blender bake's normal map has diagonal bake streaks: keep it, but gently.
    if (m.normalMap) m.normalScale.set(0.5, 0.5);
    if (m.map) m.map.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  });
  cakeMesh = meshes;
  cakeRoot.add(model);
  frameCamera();
  loading.hidden = true;
  announce("The cake is ready. Tap it, or press Add one.");
}, undefined, (err) => {
  console.error(err);
  loading.textContent = "Sorry, the cake could not load.";
});

function frameCamera() {
  // Back the camera off until the whole cake (and some decorations) fits on screen.
  const r = Math.hypot(cakeRadius + 0.25, cakeTop + 0.4);
  const vfov = THREE.MathUtils.degToRad(camera.fov);
  const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
  view.dist = (r / Math.sin(Math.min(vfov, hfov) / 2)) * 0.8;
}

// ---------- Decorations ----------
const SPRINKLE_COLOURS = [0xff4fa8, 0x3b82f6, 0x22c55e, 0xf59e0b, 0xa855f7, 0xef4444, 0x06b6d4, 0xfff1a8];
const geo = {
  sprinkle: new THREE.CapsuleGeometry(0.014, 0.05, 3, 8),
  candle: new THREE.CylinderGeometry(0.035, 0.035, 0.34, 20),
  wick: new THREE.CylinderGeometry(0.006, 0.006, 0.05, 6),
  flame: new THREE.SphereGeometry(0.035, 16, 12),
  cherry: new THREE.SphereGeometry(0.085, 28, 20),
};
const mat = {
  sprinkles: SPRINKLE_COLOURS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45 })),
  candle: [0x60a5fa, 0xf472b6, 0x34d399, 0xfbbf24].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5 })),
  wick: new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.9 }),
  flame: new THREE.MeshBasicMaterial({ color: 0xffc23d }),
  glow: new THREE.SpriteMaterial({ map: makeGlowTexture(), color: 0xffb347, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
  cherry: new THREE.MeshPhysicalMaterial({ color: 0xc8102e, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.12 }),
  stem: new THREE.MeshStandardMaterial({ color: 0x3f7d20, roughness: 0.6 }),
};
const stemGeo = new THREE.TubeGeometry(
  new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.07, 0), new THREE.Vector3(0.02, 0.15, 0), new THREE.Vector3(0.07, 0.22, 0)]),
  12, 0.008, 6, false
);
const flames = [];
const placed = [];                    // one entry per tap: { kind, group }
const counts = { sprinkles: 0, candle: 0, cherry: 0 };
let kind = "sprinkles";

const UP = new THREE.Vector3(0, 1, 0);

/** Build one decoration standing on a surface: pos + normal in cakeRoot space. */
function buildOne(k, pos, normal) {
  const g = new THREE.Group();
  g.position.copy(pos);
  if (k === "sprinkle") {
    const m = new THREE.Mesh(geo.sprinkle, mat.sprinkles[(Math.random() * mat.sprinkles.length) | 0]);
    // Lie flat on the surface, pointing a random way.
    g.quaternion.setFromUnitVectors(UP, normal);
    const spin = new THREE.Group();
    spin.rotation.y = Math.random() * Math.PI * 2;
    m.rotation.x = Math.PI / 2;
    m.position.y = 0.012;
    spin.add(m);
    g.add(spin);
  } else if (k === "candle") {
    // Candles stand straight up on the top; on the side they poke out from the cake.
    const dir = normal.y > 0.5 ? UP : normal;
    g.quaternion.setFromUnitVectors(UP, dir);
    const c = new THREE.Mesh(geo.candle, mat.candle[counts.candle % mat.candle.length]);
    c.position.y = 0.15;
    const w = new THREE.Mesh(geo.wick, mat.wick); w.position.y = 0.335;
    const f = new THREE.Mesh(geo.flame, mat.flame); f.position.y = 0.39; f.scale.set(0.8, 1.5, 0.8);
    const glow = new THREE.Sprite(mat.glow); glow.position.y = 0.39; glow.scale.setScalar(0.28);
    g.add(c, w, f, glow);
    flames.push({ f, glow, seed: Math.random() * 10 });
  } else if (k === "cherry") {
    g.quaternion.setFromUnitVectors(UP, normal.y > 0.3 ? UP : normal);
    const c = new THREE.Mesh(geo.cherry, mat.cherry); c.position.y = 0.06;
    const s = new THREE.Mesh(stemGeo, mat.stem); s.position.y = 0.02; s.rotation.y = Math.random() * Math.PI * 2;
    g.add(c, s);
  }
  return g;
}

const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

/** Raycast from a screen point (CSS pixels in the canvas) onto the cake. */
function hitFromScreen(x, y) {
  if (!cakeMesh) return null;
  const r = canvas.getBoundingClientRect();
  ndc.set((x / r.width) * 2 - 1, -(y / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  return toCakeSpace(raycaster.intersectObjects(cakeMesh, false)[0]);
}

function toCakeSpace(hit) {
  if (!hit || !hit.face) return null;
  const pos = cakeRoot.worldToLocal(hit.point.clone());
  const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  // cakeRoot only turns, so its inverse rotation brings the normal into cake space.
  n.applyQuaternion(cakeRoot.quaternion.clone().invert()).normalize();
  if (n.dot(raycaster.ray.direction.clone().applyQuaternion(cakeRoot.quaternion.clone().invert())) > 0) n.negate();
  return { pos, normal: n };
}

/** Put the chosen decoration where the screen point (x, y) meets the cake. */
function placeAtScreen(x, y) {
  const hit = hitFromScreen(x, y);
  if (!hit) return false;
  const group = new THREE.Group();
  if (kind === "sprinkles") {
    // A little shake of sprinkles around the tap, each one stuck to the surface.
    let n = 0;
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * 26;
      const h = i === 0 ? hit : hitFromScreen(x + Math.cos(a) * d, y + Math.sin(a) * d);
      if (h) { group.add(buildOne("sprinkle", h.pos, h.normal)); n++; }
    }
    finishPlace(group, n);
  } else {
    group.add(buildOne(kind, hit.pos, hit.normal));
    finishPlace(group, 1);
  }
  return true;
}

/** "Add one": a random spot on the top, found by dropping a ray straight down onto the cake. */
function placeRandomOnTop() {
  if (!cakeMesh) return;
  const group = new THREE.Group();
  const centre = new THREE.Vector2().setScalar(0);
  const tries = kind === "sprinkles" ? 14 : 1;
  const spread = kind === "sprinkles" ? 0.18 : 0;
  const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * cakeRadius * 0.7;
  centre.set(Math.cos(a) * d, Math.sin(a) * d);
  let n = 0;
  for (let i = 0; i < tries * 3 && n < tries; i++) {
    const b = Math.random() * Math.PI * 2, e = Math.sqrt(Math.random()) * spread;
    const local = new THREE.Vector3(centre.x + Math.cos(b) * e, cakeTop + 1, centre.y + Math.sin(b) * e);
    raycaster.set(cakeRoot.localToWorld(local), new THREE.Vector3(0, -1, 0).applyQuaternion(cakeRoot.quaternion));
    const h = toCakeSpace(raycaster.intersectObjects(cakeMesh, false)[0]);
    if (!h) continue;
    group.add(buildOne(kind === "sprinkles" ? "sprinkle" : kind, h.pos, h.normal));
    n++;
  }
  if (n) finishPlace(group, n);
}

function finishPlace(group, n) {
  cakeRoot.add(group);
  placed.push({ kind, group, n });
  counts[kind] += kind === "sprinkles" ? n : 1;
  if (!reduceMotion) dropIn(group);
  pop(kind);
  const what = { sprinkles: "Sprinkles added.", candle: "Candle added.", cherry: "Cherry added." }[kind];
  announce(what + " " + summary());
  updateButtons();
}

function summary() {
  const parts = [];
  if (counts.cherry) parts.push(counts.cherry + (counts.cherry === 1 ? " cherry" : " cherries"));
  if (counts.candle) parts.push(counts.candle + (counts.candle === 1 ? " candle" : " candles"));
  if (counts.sprinkles) parts.push("sprinkles");
  return parts.length ? "On the cake: " + parts.join(", ") + "." : "The cake is plain.";
}

function undo() {
  const last = placed.pop();
  if (!last) return;
  cakeRoot.remove(last.group);
  forgetFlames(last.group);
  counts[last.kind] -= last.kind === "sprinkles" ? last.n : 1;
  announce("Took it off. " + summary());
  updateButtons();
}

function clearAll() {
  while (placed.length) { const p = placed.pop(); cakeRoot.remove(p.group); forgetFlames(p.group); }
  counts.sprinkles = counts.candle = counts.cherry = 0;
  announce("All cleared. The cake is plain.");
  updateButtons();
}

function forgetFlames(group) {
  for (let i = flames.length - 1; i >= 0; i--) {
    let o = flames[i].f, inside = false;
    while (o) { if (o === group) { inside = true; break; } o = o.parent; }
    if (inside || !flames[i].f.parent) flames.splice(i, 1);
  }
}

// Little drop: each piece falls a short way onto the cake.
const drops = [];
function dropIn(group) {
  group.children.forEach((c, i) => {
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(c.quaternion);
    drops.push({ o: c, from: c.position.clone().addScaledVector(up, 0.35), to: c.position.clone(), t: -i * 0.015 });
    c.position.copy(drops[drops.length - 1].from);
  });
}

// ---------- Sound: a soft "pop" made in code ----------
let audio = null;
function pop(k) {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== "running") audio.resume();
    const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
    const f = { sprinkles: 900, candle: 520, cherry: 340 }[k] || 600;
    o.type = "sine";
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 1.8, t + 0.08);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + 0.2);
  } catch (e) { /* no sound: fine */ }
}

// ---------- Turning: drag / swipe, buttons, keys ----------
const TURN_STEP = Math.PI / 4;
let drag = null;
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId);
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), moved: false };
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
  if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > 10) drag.moved = true;
  if (!drag.moved) return;
  const k = 4 / Math.max(canvas.clientWidth, 300);
  view.goalYaw -= dx * k; view.yaw = view.goalYaw;
  view.goalPitch = clampPitch(view.goalPitch + dy * k * 0.8); view.pitch = view.goalPitch;
  drag.x = e.clientX; drag.y = e.clientY;
  syncTilt();
});
const endDrag = (e) => {
  if (!drag || e.pointerId !== drag.id) return;
  const wasTap = !drag.moved && performance.now() - drag.t < 700;
  drag = null;
  if (wasTap && e.type === "pointerup") {
    const r = canvas.getBoundingClientRect();
    if (!placeAtScreen(e.clientX - r.left, e.clientY - r.top)) announce("Tap on the cake to add it.");
  }
};
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);

function clampPitch(p) { return Math.min(TOP_PITCH + 0.2, Math.max(0.08, p)); }
function turn(dir) {
  view.goalYaw += dir * TURN_STEP;
  if (reduceMotion) view.yaw = view.goalYaw;
}
function syncTilt() {
  const top = view.goalPitch > (SIDE_PITCH + TOP_PITCH) / 2;
  $("tilt").setAttribute("aria-pressed", String(top));
}
$("turn-left").addEventListener("click", () => turn(-1));
$("turn-right").addEventListener("click", () => turn(1));
$("tilt").addEventListener("click", () => {
  const top = $("tilt").getAttribute("aria-pressed") !== "true";
  view.goalPitch = top ? TOP_PITCH : SIDE_PITCH;
  if (reduceMotion) view.pitch = view.goalPitch;
  syncTilt();
  announce(top ? "Looking from the top." : "Looking from the side.");
});
document.addEventListener("keydown", (e) => {
  if (e.target.closest && e.target.closest("button, a") && (e.key === " " || e.key === "Enter")) return;
  if (e.key === "ArrowLeft") { turn(-1); e.preventDefault(); }
  else if (e.key === "ArrowRight") { turn(1); e.preventDefault(); }
  else if (e.key === "ArrowUp") { view.goalPitch = clampPitch(view.goalPitch + 0.2); syncTilt(); e.preventDefault(); }
  else if (e.key === "ArrowDown") { view.goalPitch = clampPitch(view.goalPitch - 0.2); syncTilt(); e.preventDefault(); }
});

// ---------- Decoration buttons ----------
document.querySelectorAll(".deco").forEach((b) => b.addEventListener("click", () => {
  kind = b.dataset.kind;
  document.querySelectorAll(".deco").forEach((o) => o.setAttribute("aria-pressed", String(o === b)));
  announce(b.textContent.trim() + " chosen. Tap the cake, or press Add one.");
}));
$("add").addEventListener("click", placeRandomOnTop);
$("undo").addEventListener("click", undo);
$("clear").addEventListener("click", clearAll);
function updateButtons() {
  $("undo").disabled = !placed.length;
  $("clear").disabled = !placed.length;
}

let sayTimer = 0;
function announce(text) {
  say.textContent = "";
  clearTimeout(sayTimer);
  sayTimer = setTimeout(() => { say.textContent = text; }, 30);
}

// ---------- Helpers: soft shadow and candle glow pictures ----------
function radialTexture(stops) {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d"), g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  stops.forEach(([p, col]) => g.addColorStop(p, col));
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function makeSoftShadow() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 4.2), new THREE.MeshBasicMaterial({
    map: radialTexture([[0, "rgba(60,40,30,0.38)"], [0.45, "rgba(60,40,30,0.18)"], [1, "rgba(60,40,30,0)"]]),
    transparent: true, depthWrite: false,
  }));
  m.rotation.x = -Math.PI / 2; m.position.y = -0.079;
  return m;
}
function makeGlowTexture() {
  return radialTexture([[0, "rgba(255,220,150,1)"], [0.3, "rgba(255,170,60,0.5)"], [1, "rgba(255,150,40,0)"]]);
}

// ---------- Resize and draw ----------
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  frameCamera();
}
new ResizeObserver(resize).observe(stage);
resize();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05), t = clock.elapsedTime;
  view.yaw += (view.goalYaw - view.yaw) * Math.min(1, dt * 9);
  view.pitch += (view.goalPitch - view.pitch) * Math.min(1, dt * 9);
  cakeRoot.rotation.y = view.yaw;
  const target = new THREE.Vector3(0, cakeTop * 0.42, 0);
  camera.position.set(0, target.y + Math.sin(view.pitch) * view.dist, Math.cos(view.pitch) * view.dist);
  camera.lookAt(target);

  for (let i = drops.length - 1; i >= 0; i--) {
    const d = drops[i]; d.t += dt;
    const p = Math.min(1, Math.max(0, d.t / 0.28));
    const e = 1 - Math.pow(1 - p, 3);
    d.o.position.lerpVectors(d.from, d.to, e);
    if (p >= 1) drops.splice(i, 1);
  }
  if (!reduceMotion) for (const fl of flames) {
    const k = 1 + Math.sin(t * 13 + fl.seed) * 0.08 + Math.sin(t * 7.3 + fl.seed * 2) * 0.06;
    fl.f.scale.set(0.8, 1.5 * k, 0.8);
    fl.glow.scale.setScalar(0.28 * k);
  }
  renderer.render(scene, camera);
});

// Test hook for automated checks.
window.Cake3D = { placeAtScreen, placeRandomOnTop, counts, turn, get loaded() { return !!cakeMesh; } };
