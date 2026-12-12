/* Winter Dressing 3D: the toy-style child, the clothes and the scenes, all made in code with Three.js.
   No model files: every part is a rounded shape (spheres, capsules, rings), so it loads fast on iPads
   and Chromebooks and any colour can change.

   game.js (the social story: order, kind words, schedule, scanning, setup) talks to this through
   window.Dress3D:
     ready            a Promise, done when the scene is built and the card pictures are made
     thumbs[id]       a picture (data URL) of each piece of clothing, for the cards and steps
     setLook(look)    { skin, hair, hairColor, body: "stand" | "walker" | "chair", afo: "none" | "on" | "step" }
     reset(ids)       take everything off, then put these on with no movement
     put(id)          put one piece on, with its own movement
     happy()          a smile and a wiggle
     turn()           turn around to see the back (again to come back). Returns true when the back shows.
     celebrate()      the end: into the snowy yard, wave or wheel, snow falls
     setCalm(on)      calm motion: short, plain movements, no wiggles, snow stays still
     setContrast(on)  plain dark room for high contrast
   The child faces +z (the camera). Sizes are in "toy units": the child is about 2 tall. */
import * as THREE from "three";

const $ = (id) => document.getElementById(id);
const canvas = $("view");
const holder = $("child-area");
const fadeEl = $("fade");

let calm = false;
let contrast = false;

/* ---------- Renderer, camera, lights ---------- */
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
} catch (e) {
  window.Dress3D = { failed: true, ready: Promise.reject(e) };
  throw e;
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
const hemi = new THREE.HemisphereLight(0xfff6e8, 0xa9b4cf, 2.1);
const key = new THREE.DirectionalLight(0xffffff, 1.5);
key.position.set(2.5, 5, 4);
const fill = new THREE.DirectionalLight(0xdfe8ff, 0.55);
fill.position.set(-3, 2, 2);
[hemi, key, fill].forEach((l) => { l.layers.enableAll(); scene.add(l); });

/* ---------- Helpers ---------- */
const mats = {};
function mat(color, opts) {
  const k = color + JSON.stringify(opts || {});
  if (!mats[k]) mats[k] = new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.82, metalness: 0 }, opts || {}));
  return mats[k];
}
function mesh(geo, material, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}
// A limb piece hanging down from its joint: a capsule from 0 to -len.
function limb(r, len, material) {
  return mesh(new THREE.CapsuleGeometry(r, len, 6, 18), material, 0, -len / 2, 0);
}
function sphere(r, material, x, y, z, sx = 1, sy = 1, sz = 1) {
  const m = mesh(new THREE.SphereGeometry(r, 24, 16), material, x, y, z);
  m.scale.set(sx, sy, sz);
  return m;
}
function ring(r, tube, material, y = 0, sz = 1, arc = Math.PI * 2) {
  const m = mesh(new THREE.TorusGeometry(r, tube, 10, 32, arc), material, 0, y, 0);
  m.rotation.x = Math.PI / 2;
  m.scale.set(1, sz, 1);
  return m;
}
// A tube between two points (wheelchair and walker frames).
function tube(a, b, r, material) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const len = A.distanceTo(B);
  const m = mesh(new THREE.CylinderGeometry(r, r, len, 12), material);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize());
  return m;
}
function softCircleTexture(inner, outer, size = 128) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function gradientTexture(top, bottom) {
  const c = document.createElement("canvas");
  c.width = 4; c.height = 256;
  const g = c.getContext("2d");
  const grd = g.createLinearGradient(0, 0, 0, 256);
  grd.addColorStop(0, top);
  grd.addColorStop(1, bottom);
  g.fillStyle = grd;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeOutBack = (t) => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); };
const easeOutBounce = (t) => {
  const n = 7.5625, d = 2.75;
  if (t < 1 / d) return n * t * t;
  if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
  if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
  return n * (t -= 2.625 / d) * t + 0.984375;
};
const clamp01 = (t) => Math.max(0, Math.min(1, t));
const lerp = (a, b, t) => a + (b - a) * t;

/* ---------- Looks ---------- */
export const SKINS = { s1: 0xf6d7c3, s2: 0xeebf98, s3: 0xd49a6a, s4: 0xb07850, s5: 0x8a5634, s6: 0x5c3820 };
export const HAIR_COLORS = { black: 0x221a18, dark: 0x45291c, brown: 0x7a4a2a, blond: 0xe0b860, red: 0xb5532a };
const COLORS = {
  shirt: 0x8fd0c4, leggings: 0x56637f, socks: 0xffffff,
  pants: 0xe04848, pantsDark: 0xb83434,
  boots: 0x6b4226, bootSole: 0x3b2414, fur: 0xfff3dc,
  afo: 0xf7f9fc, afoStrap: 0x2f6fe0,
  jacket: 0x2f7de1, jacketDark: 0x2263b8, zip: 0xffd23f,
  hat: 0xffc83d, hatCuff: 0xf5a623, pom: 0xffffff,
  scarf: 0x23a26b, scarfStripe: 0xffffff,
  mitten: 0x8e5bd6, mittenCuff: 0xffffff,
  chair: 0x1f9e9a, tire: 0x2c2f36, metal: 0xc9d1dc, seat: 0x33415c,
  walker: 0x4a90d9, grip: 0x2c2f36
};
const skinMat = new THREE.MeshStandardMaterial({ color: SKINS.s2, roughness: 0.7 });
const skinDarkMat = new THREE.MeshStandardMaterial({ color: SKINS.s2, roughness: 0.7 });
const hairMat = new THREE.MeshStandardMaterial({ color: HAIR_COLORS.dark, roughness: 0.9 });

/* ---------- The child ---------- */
const rig = new THREE.Group();       // child plus wheelchair or walker; turns and moves as one
const body = new THREE.Group();      // just the child (moves down to sit)
rig.add(body);
scene.add(rig);

// Body shape (radius, height) of a peg doll: a smooth curve turned round, a little flatter front to back.
const TORSO = new THREE.SplineCurve([
  [0.001, 0.70], [0.20, 0.712], [0.28, 0.78], [0.305, 0.92], [0.30, 1.10], [0.27, 1.24], [0.17, 1.32], [0.001, 1.345]
].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(40);
const DEPTH = 0.8;
function torsoShell(scale, y0, y1, add = 0) {
  let pts = TORSO.filter((p) => p.y >= y0 && p.y <= y1).map((p) => new THREE.Vector2(p.x * scale + add, p.y));
  const g = new THREE.LatheGeometry(pts, 32);
  const m = new THREE.Mesh(g);
  m.scale.z = DEPTH;
  return m;
}
const torso = torsoShell(1, 0, 2);
torso.material = mat(COLORS.shirt);
body.add(torso);
body.add(mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.14, 16), skinMat, 0, 1.36, 0));

// Head
const head = new THREE.Group();
head.position.set(0, 1.68, 0);
body.add(head);
const HEAD_R = 0.34;
head.add(sphere(HEAD_R, skinMat, 0, 0, 0));
head.add(sphere(0.07, skinMat, 0.33, -0.02, 0, 0.6, 1, 0.8));
head.add(sphere(0.07, skinMat, -0.33, -0.02, 0, 0.6, 1, 0.8));
head.add(sphere(0.035, skinDarkMat, 0, -0.04, 0.335));
const eyes = [];
[-1, 1].forEach((s) => {
  const eye = new THREE.Group();
  eye.position.set(s * 0.12, 0.025, 0.302);
  eye.add(sphere(0.045, mat(0x1d1a24, { roughness: 0.4 }), 0, 0, 0, 1, 1.15, 0.7));
  eye.add(sphere(0.013, mat(0xffffff, { roughness: 0.3 }), s * -0.012 + 0.012, 0.018, 0.03));
  head.add(eye);
  eyes.push(eye);
  const cheek = sphere(0.055, mat(0xff8f9e, { transparent: true, opacity: 0.55 }), s * 0.2, -0.09, 0.255, 1, 0.7, 0.35);
  cheek.lookAt(cheek.position.clone().multiplyScalar(2));
  head.add(cheek);
});
const smile = mesh(new THREE.TorusGeometry(0.075, 0.016, 8, 24, Math.PI), mat(0x7a2e2e), 0, -0.1, 0.318);
smile.rotation.set(-0.25, 0, Math.PI);
head.add(smile);

// Hair: parts marked "top" hide under the hat.
const hair = new THREE.Group();
head.add(hair);
function hairCap(thetaLen = 1.25, r = 0.356) {
  const m = mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, thetaLen), hairMat);
  m.rotation.x = -0.38;
  return m;
}
function buildHair(style) {
  hair.clear();
  const top = (m) => { m.userData.top = true; hair.add(m); };
  if (style === "short") {
    hair.add(hairCap(1.3));
  } else if (style === "curly") {
    hair.add(hairCap(1.15, 0.35));
    for (let i = 0; i < 26; i++) {
      const polar = 0.25 + (i % 4) * 0.36 + (i % 2) * 0.1;     // from the top down
      const az = (i * 2.399) % (Math.PI * 2);                   // golden angle spread
      const back = Math.cos(az) < 0.2;                          // keep the face clear
      if (!back && polar > 0.75) continue;
      const p = new THREE.Vector3(Math.sin(polar) * Math.sin(az), Math.cos(polar), Math.sin(polar) * Math.cos(az) * -1);
      const b = sphere(0.1, hairMat, p.x * 0.36, p.y * 0.36 + 0.02, p.z * 0.36 - 0.03);
      if (polar < 1.0) top(b); else hair.add(b);
    }
  } else if (style === "long") {
    hair.add(hairCap(1.3));
    const back = limb(0.2, 0.36, hairMat);
    back.position.set(0, -0.12, -0.17);
    back.scale.set(1.5, 1, 0.55);
    hair.add(back);
    [-1, 1].forEach((s) => {
      const side = limb(0.075, 0.3, hairMat);
      side.position.set(s * 0.29, -0.12, 0.0);
      hair.add(side);
    });
  } else if (style === "puffs") {
    hair.add(hairCap(1.25, 0.352));
    [-1, 1].forEach((s) => top(sphere(0.16, hairMat, s * 0.26, 0.22, -0.06)));
  } else if (style === "bun") {
    hair.add(hairCap(1.3));
    top(sphere(0.14, hairMat, 0, 0.36, -0.08));
  }
  hair.children.forEach((m) => { m.userData.part = "hair"; });
}

// Arms: shoulder > elbow > wrist. Legs: hip > knee > ankle. Each part hangs down its joint's -y.
function joint(parent, x, y, z) { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; }
const arms = [-1, 1].map((s) => {
  const shoulder = joint(body, s * 0.33, 1.22, 0);
  const upper = limb(0.085, 0.24, mat(COLORS.shirt)); shoulder.add(upper);
  const elbow = joint(shoulder, 0, -0.26, 0);
  elbow.add(limb(0.078, 0.22, skinMat));
  const wrist = joint(elbow, 0, -0.24, 0);
  wrist.add(sphere(0.092, skinMat, 0, -0.06, 0.01, 0.95, 1.05, 0.8));
  return { s, shoulder, elbow, wrist };
});
const legs = [-1, 1].map((s) => {
  const hip = joint(body, s * 0.15, 0.80, 0);
  hip.add(limb(0.12, 0.34, mat(COLORS.leggings)));
  const knee = joint(hip, 0, -0.36, 0);
  knee.add(limb(0.11, 0.3, mat(COLORS.leggings)));
  const ankle = joint(knee, 0, -0.34, 0);
  ankle.add(sphere(0.12, mat(COLORS.socks), 0, -0.03, 0.06, 1, 0.68, 1.55));
  return { s, hip, knee, ankle };
});

/* ---------- Clothes ----------
   Each piece of clothing is a list of parts on the child's joints. Each part knows how it arrives:
   from: where it starts (offset in its joint's own directions), grow: the scale it starts at,
   spin: turn on y, delay: 0-1 of the movement, ease: "back" (a little overshoot) or "bounce". */
const clothes = {};
function part(id, parent, obj, how = {}) {
  obj.userData.base = { p: obj.position.clone(), s: obj.scale.clone(), ry: obj.rotation.y };
  obj.userData.how = how;
  parent.add(obj);
  obj.visible = false;
  obj.traverse((o) => { if (o.isMesh) { o.userData.item = id; o.layers.enable(layerOf(id)); } });
  (clothes[id] = clothes[id] || { parts: [], on: false, t: 1, dur: 1 }).parts.push(obj);
  return obj;
}
const IDS = ["afos", "snow-pants", "boots", "jacket", "hat", "scarf", "mittens"];
function layerOf(id) { return 2 + IDS.indexOf(id); }
function group(...kids) { const g = new THREE.Group(); kids.forEach((k) => g.add(k)); return g; }
const dbl = (c) => mat(c, { side: THREE.DoubleSide });

// AFOs: a white shell behind the lower leg, a footplate, and blue straps.
legs.forEach((L, i) => {
  const shell = mesh(new THREE.CylinderGeometry(0.128, 0.118, 0.3, 20, 1, true, Math.PI / 2, Math.PI), dbl(COLORS.afo), 0, -0.2, 0);
  const plate = mesh(new THREE.BoxGeometry(0.2, 0.03, 0.34), mat(COLORS.afo), 0, -0.4, 0.05);
  const heel = mesh(new THREE.CylinderGeometry(0.118, 0.118, 0.1, 20, 1, true, Math.PI / 2, Math.PI), dbl(COLORS.afo), 0, -0.35, 0);
  const g = group(shell, plate, heel);
  part("afos", L.knee, g, { from: [0, 0, -0.4], delay: i * 0.15 });
  const s1 = ring(0.132, 0.02, mat(COLORS.afoStrap), -0.1, DEPTH + 0.2); s1.scale.set(1, 1, 1);
  const s2 = mesh(new THREE.TorusGeometry(0.1, 0.022, 8, 20, Math.PI), mat(COLORS.afoStrap), 0, -0.35, 0.1);
  s2.rotation.y = Math.PI / 2;
  part("afos", L.knee, group(s1, s2), { grow: [0.01, 0.01, 0.01], delay: 0.55 + i * 0.1 });
});

// Snow pants: bib on the body with straps, then each leg.
{
  const bib = torsoShell(1.1, 0, 1.06, 0.01);
  bib.material = dbl(COLORS.pants);
  part("snow-pants", body, bib, { from: [0, -0.5, 0], delay: 0.35 });
  [-1, 1].forEach((s) => {
    const strapF = mesh(new THREE.BoxGeometry(0.07, 0.3, 0.03), mat(COLORS.pantsDark), s * 0.13, 1.17, 0.215);
    strapF.rotation.x = -0.35;
    const strapB = mesh(new THREE.BoxGeometry(0.07, 0.3, 0.03), mat(COLORS.pantsDark), s * 0.13, 1.17, -0.215);
    strapB.rotation.x = 0.35;
    const button = sphere(0.025, mat(COLORS.zip), s * 0.13, 1.05, 0.25);
    part("snow-pants", body, group(strapF, strapB, button), { grow: [1, 0.01, 1], from: [0, -0.1, 0], delay: 0.6 });
  });
  legs.forEach((L, i) => {
    part("snow-pants", L.hip, limb(0.148, 0.33, mat(COLORS.pants)), { from: [0, -0.45, 0], delay: 0.15 + i * 0.05 });
    const shin = limb(0.152, 0.22, mat(COLORS.pants)); shin.position.y = -0.13;
    const cuff = ring(0.155, 0.03, mat(COLORS.pantsDark), -0.3, DEPTH + 0.2);
    part("snow-pants", L.knee, group(shin, cuff), { from: [0, -0.4, 0], grow: [0.8, 0.8, 0.8], delay: i * 0.05 });
  });
}

// Boots: tall boot, big toe, a sole and a soft fur cuff.
const bootGroups = [];
legs.forEach((L, i) => {
  const leg = mesh(new THREE.CylinderGeometry(0.165, 0.16, 0.24, 24), mat(COLORS.boots), 0, -0.24, 0);
  const foot = sphere(0.16, mat(COLORS.boots), 0, -0.36, 0.08, 1, 0.66, 1.5);
  const sole = mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.05, 24), mat(COLORS.bootSole), 0, -0.44, 0.08);
  sole.scale.z = 1.6;
  const fur = ring(0.168, 0.045, mat(COLORS.fur, { roughness: 1 }), -0.115, 1);
  const g = group(leg, foot, sole, fur);
  bootGroups.push(g);
  part("boots", L.knee, g, { from: [0, 0.6, 0], ease: "bounce", delay: i * 0.18 });
});

// Jacket: a puffy coat with quilting rings, zip, collar, hood at the back, and sleeves.
{
  const coat = torsoShell(1.2, 0.6, 1.33, 0.02);
  coat.material = dbl(COLORS.jacket);
  const quilt = [0.82, 1.02].map((y) => {
    let r = 0.3; TORSO.forEach((p) => { if (Math.abs(p.y - y) < 0.03) r = p.x; });
    return ring(r * 1.2 + 0.03, 0.03, mat(COLORS.jacketDark), y, DEPTH);
  });
  const hem = ring(0.27 * 1.2 + 0.02, 0.035, mat(COLORS.jacketDark), 0.62, DEPTH);
  part("jacket", body, group(coat, ...quilt, hem), { grow: [0.15, 1, 1], spin: -1.2, delay: 0 });
  const zip = mesh(new THREE.BoxGeometry(0.035, 0.66, 0.02), mat(COLORS.zip), 0, 0.96, 0.282);
  zip.rotation.x = 0.02;
  const pull = mesh(new THREE.BoxGeometry(0.05, 0.08, 0.025), mat(COLORS.zip), 0, 1.26, 0.27);
  const collar = ring(0.15, 0.06, mat(COLORS.jacketDark), 1.33, 0.9);
  const hood = sphere(0.24, mat(COLORS.jacketDark), 0, 1.42, -0.22, 1.1, 0.75, 0.6);
  part("jacket", body, group(zip, pull, collar, hood), { grow: [0.01, 0.01, 0.01], delay: 0.55 });
  arms.forEach((A, i) => {
    part("jacket", A.shoulder, limb(0.118, 0.22, mat(COLORS.jacket)), { from: [0, -0.35, 0], delay: 0.2 + i * 0.08 });
    const fore = limb(0.11, 0.2, mat(COLORS.jacket));
    const cuff = ring(0.1, 0.03, mat(COLORS.jacketDark), -0.24, 1);
    part("jacket", A.elbow, group(fore, cuff), { from: [0, -0.35, 0], delay: 0.3 + i * 0.08 });
  });
}

// Hat: a knit beanie with a cuff and a pompom. It drops on with a bounce.
{
  const dome = mesh(new THREE.SphereGeometry(0.372, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), mat(COLORS.hat), 0, 0.04, 0);
  dome.scale.y = 1.08;
  const ribs = [];
  for (let i = 0; i < 12; i++) {
    const r = mesh(new THREE.TorusGeometry(0.37, 0.01, 6, 24, Math.PI / 2), mat(COLORS.hatCuff), 0, 0.04, 0);
    r.rotation.set(0, (i / 12) * Math.PI * 2, Math.PI / 2);
    r.rotation.order = "YZX";
    r.scale.set(1.08, 1, 1);
    ribs.push(r);
  }
  const cuff = mesh(new THREE.CylinderGeometry(0.385, 0.385, 0.14, 32), mat(COLORS.hatCuff), 0, 0.07, 0);
  const pom = sphere(0.11, mat(COLORS.pom, { roughness: 1 }), 0, 0.47, 0);
  const g = group(dome, ...ribs, cuff, pom);
  g.rotation.x = -0.18;
  part("hat", head, g, { from: [0, 1.1, 0], ease: "bounce" });
}

// Scarf: a ring round the neck and a striped tail hanging down the front.
{
  const loop = ring(0.17, 0.075, mat(COLORS.scarf), 1.335, 0.85);
  const stripes = [0, 1, 2, 3].map((i) => {
    const b = mesh(new THREE.BoxGeometry(0.13, 0.1, 0.05), mat(i % 2 ? COLORS.scarfStripe : COLORS.scarf), 0, -i * 0.1, 0);
    return b;
  });
  const fringe = mesh(new THREE.BoxGeometry(0.13, 0.04, 0.04), mat(COLORS.scarfStripe), 0, -0.42, 0);
  const tail = group(...stripes, fringe);
  tail.position.set(0.12, 1.25, 0.25);
  tail.rotation.set(-0.12, 0, 0.12);
  part("scarf", body, loop, { spin: Math.PI * 1.5, grow: [0.6, 0.6, 0.6] });
  part("scarf", body, tail, { grow: [1, 0.01, 1], delay: 0.45 });
}

// Mittens: a round mitt, a thumb and a white cuff.
arms.forEach((A, i) => {
  const mitt = sphere(0.12, mat(COLORS.mitten), 0, -0.07, 0.01, 1, 1.15, 0.85);
  const thumb = sphere(0.05, mat(COLORS.mitten), -A.s * 0.075, -0.03, 0.05, 1, 1.3, 1);
  const cuff = ring(0.1, 0.035, mat(COLORS.mittenCuff, { roughness: 1 }), 0.02, 1);
  part("mittens", A.wrist, group(mitt, thumb, cuff), { from: [0, -0.3, 0], grow: [0.4, 0.4, 0.4], delay: i * 0.2 });
});

/* ---------- Wheelchair and walker ---------- */
const chair = new THREE.Group();
const wheels = [];
{
  const frame = mat(COLORS.chair, { roughness: 0.5 }), metal = mat(COLORS.metal, { roughness: 0.35, metalness: 0.3 });
  chair.add(mesh(new THREE.BoxGeometry(0.6, 0.06, 0.48), mat(COLORS.seat), 0, 0.47, 0.08));
  const back = mesh(new THREE.BoxGeometry(0.58, 0.6, 0.05), mat(COLORS.seat), 0, 0.8, -0.2);
  back.rotation.x = -0.08;
  chair.add(back);
  [-1, 1].forEach((s) => {
    chair.add(tube([s * 0.3, 0.44, 0.32], [s * 0.3, 0.44, -0.2], 0.022, frame));
    chair.add(tube([s * 0.3, 0.44, -0.2], [s * 0.3, 1.12, -0.25], 0.022, frame));
    chair.add(tube([s * 0.3, 1.12, -0.25], [s * 0.3, 1.14, -0.36], 0.026, mat(COLORS.grip)));
    chair.add(tube([s * 0.3, 0.44, 0.32], [s * 0.22, 0.14, 0.46], 0.022, frame));
    chair.add(tube([s * 0.3, 0.44, 0.3], [s * 0.3, 0.12, 0.38], 0.02, frame));
    // Big wheel: tyre, push rim, hub, spokes. It turns on its axle (x).
    const w = new THREE.Group();
    w.position.set(s * 0.43, 0.4, -0.06);
    const tyre = mesh(new THREE.TorusGeometry(0.38, 0.04, 12, 40), mat(COLORS.tire, { roughness: 0.9 }));
    tyre.rotation.y = Math.PI / 2;
    const rim = mesh(new THREE.TorusGeometry(0.33, 0.014, 8, 40), metal, s * 0.05, 0, 0);
    rim.rotation.y = Math.PI / 2;
    const hub = mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.08, 16), metal);
    hub.rotation.z = Math.PI / 2;
    const spokes = new THREE.Group();
    for (let k = 0; k < 8; k++) {
      const sp = mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.72, 6), metal);
      sp.rotation.x = (k / 8) * Math.PI;
      spokes.add(sp);
    }
    w.add(tyre, rim, hub, spokes);
    chair.add(w);
    chair.add(tube([s * 0.3, 0.42, -0.06], [s * 0.43, 0.4, -0.06], 0.02, metal));
    wheels.push(w);
    // Small front caster.
    const caster = mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 20), mat(COLORS.tire));
    caster.rotation.z = Math.PI / 2;
    caster.position.set(s * 0.3, 0.065, 0.38);
    chair.add(caster);
  });
  chair.add(mesh(new THREE.BoxGeometry(0.5, 0.03, 0.2), frame, 0, 0.13, 0.48));
}
rig.add(chair);
const walker = new THREE.Group();
{
  const frame = mat(COLORS.walker, { roughness: 0.45, metalness: 0.2 });
  [-1, 1].forEach((s) => {
    walker.add(tube([s * 0.4, 0.06, 0.62], [s * 0.38, 0.8, 0.44], 0.024, frame));
    walker.add(tube([s * 0.4, 0, 0.12], [s * 0.38, 0.8, 0.3], 0.024, frame));
    walker.add(tube([s * 0.38, 0.8, 0.28], [s * 0.38, 0.8, 0.48], 0.03, mat(COLORS.grip)));
    walker.add(tube([s * 0.39, 0.42, 0.2], [s * 0.39, 0.42, 0.54], 0.02, frame));
    const wheel = mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.04, 20), mat(COLORS.tire));
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(s * 0.4, 0.065, 0.63);
    walker.add(wheel);
  });
  walker.add(tube([-0.39, 0.55, 0.56], [0.39, 0.55, 0.56], 0.022, frame));
}
rig.add(walker);

// A soft shadow under the child (a picture, cheaper than real shadows).
const shadow = mesh(new THREE.PlaneGeometry(1.6, 1.6), new THREE.MeshBasicMaterial({
  map: softCircleTexture("rgba(30,40,70,0.35)", "rgba(30,40,70,0)"), transparent: true, depthWrite: false
}), 0, 0.005, 0.05);
shadow.rotation.x = -Math.PI / 2;
rig.add(shadow);

/* ---------- Scenes: the mudroom inside, and the snowy yard ---------- */
const room = new THREE.Group();
const wallMat = mat(0xf6e7cf, { roughness: 1 });
const floorMat = mat(0xdcc29e, { roughness: 1 });
const rugMat = mat(0xa9c7e8, { roughness: 1 });
{
  const wall = mesh(new THREE.PlaneGeometry(16, 8), wallMat, 0, 4, -2.4);
  const floor = mesh(new THREE.PlaneGeometry(16, 10), floorMat, 0, 0, 2.4);
  floor.rotation.x = -Math.PI / 2;
  const rug = mesh(new THREE.CircleGeometry(1.25, 48), rugMat, 0, 0.003, 0.05);
  rug.rotation.x = -Math.PI / 2;
  rug.scale.y = 0.75;
  room.add(wall, floor, rug);
  // A window with snow outside.
  const win = new THREE.Group();
  win.position.set(-1.35, 1.45, -2.38);
  win.add(mesh(new THREE.PlaneGeometry(1.05, 0.95), new THREE.MeshBasicMaterial({ map: gradientTexture("#9fd0f5", "#e8f5ff") })));
  win.add(mesh(new THREE.PlaneGeometry(1.05, 0.2), mat(0xffffff), 0, -0.375, 0.002));
  const wood = mat(0xffffff, { roughness: 0.6 });
  win.add(mesh(new THREE.BoxGeometry(1.17, 0.06, 0.06), wood, 0, 0.5, 0.02), mesh(new THREE.BoxGeometry(1.17, 0.06, 0.06), wood, 0, -0.5, 0.02));
  win.add(mesh(new THREE.BoxGeometry(0.06, 1.06, 0.06), wood, 0.55, 0, 0.02), mesh(new THREE.BoxGeometry(0.06, 1.06, 0.06), wood, -0.55, 0, 0.02));
  win.add(mesh(new THREE.BoxGeometry(0.04, 1, 0.04), wood, 0, 0, 0.02), mesh(new THREE.BoxGeometry(1.1, 0.04, 0.04), wood, 0, 0, 0.02));
  room.add(win);
  // Coat hooks on the right.
  const hooks = new THREE.Group();
  hooks.position.set(1.4, 1.6, -2.36);
  hooks.add(mesh(new THREE.BoxGeometry(0.9, 0.12, 0.04), mat(0xc79a62), 0, 0, 0));
  [-0.3, 0, 0.3].forEach((x) => hooks.add(sphere(0.04, mat(0x8a6a44), x, -0.02, 0.06)));
  room.add(hooks);
}
scene.add(room);

const yard = new THREE.Group();
{
  const ground = mesh(new THREE.CircleGeometry(30, 64), mat(0xf4f8ff, { roughness: 1 }), 0, 0, 0);
  ground.rotation.x = -Math.PI / 2;
  yard.add(ground);
  [[-3, -4, 1.1], [3.2, -4.5, 1.25], [-5.5, -8, 1.4], [5.8, -8.5, 1.3], [0.6, -9, 1.5], [-1.9, -6.5, 1]].forEach(([x, z, s]) => {
    const t = new THREE.Group();
    t.position.set(x, 0, z);
    t.scale.setScalar(s);
    t.add(mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.4, 10), mat(0x7a5232), 0, 0.2, 0));
    [[0.75, 0.9, 0.55], [0.6, 0.8, 1.05], [0.42, 0.7, 1.5]].forEach(([r, h, y]) => {
      t.add(mesh(new THREE.ConeGeometry(r, h, 20), mat(0x2f8a57), 0, y, 0));
      t.add(mesh(new THREE.ConeGeometry(r * 0.55, h * 0.4, 20), mat(0xffffff, { roughness: 1 }), 0, y + h * 0.3, 0));
    });
    yard.add(t);
  });
  // Snowman.
  const sm = new THREE.Group();
  sm.position.set(1.6, 0, -2);
  const snow = mat(0xffffff, { roughness: 1 });
  sm.add(sphere(0.38, snow, 0, 0.34, 0), sphere(0.28, snow, 0, 0.88, 0), sphere(0.2, snow, 0, 1.3, 0));
  const nose = mesh(new THREE.ConeGeometry(0.04, 0.2, 12), mat(0xf28c28), 0, 1.3, 0.25);
  nose.rotation.x = Math.PI / 2;
  sm.add(nose, sphere(0.025, mat(0x222222), -0.07, 1.37, 0.18), sphere(0.025, mat(0x222222), 0.07, 1.37, 0.18));
  sm.rotation.y = -0.5;
  yard.add(sm);
  // Little mounds of snow.
  [[-1.8, -1.2, 0.6], [2.6, 0.2, 0.45], [-2.6, 0.6, 0.5]].forEach(([x, z, r]) => yard.add(sphere(r, snow, x, -r * 0.6, z, 1.6, 1, 1.2)));
}
yard.visible = false;
scene.add(yard);

// Snowflakes (shown in the yard).
const FLAKES = 500;
const flakePos = new Float32Array(FLAKES * 3);
const flakeSpeed = new Float32Array(FLAKES);
for (let i = 0; i < FLAKES; i++) {
  flakePos[i * 3] = (Math.random() - 0.5) * 10;
  flakePos[i * 3 + 1] = Math.random() * 4.5;
  flakePos[i * 3 + 2] = -6 + Math.random() * 8;
  flakeSpeed[i] = 0.25 + Math.random() * 0.35;
}
const flakeGeo = new THREE.BufferGeometry();
flakeGeo.setAttribute("position", new THREE.BufferAttribute(flakePos, 3));
const flakes = new THREE.Points(flakeGeo, new THREE.PointsMaterial({
  size: 0.13, map: softCircleTexture("rgba(255,255,255,1)", "rgba(255,255,255,0)", 64),
  transparent: true, depthWrite: false
}));
flakes.visible = false;
scene.add(flakes);

const roomBg = gradientTexture("#fbf1e1", "#f1dfc4");
const yardBg = gradientTexture("#a9d8fb", "#eef7ff");
function applyBackground() {
  if (contrast) {
    scene.background = new THREE.Color(0x000000);
    wallMat.color.set(0x0b1530); floorMat.color.set(0x2a2a2a); rugMat.color.set(0x14306b);
  } else {
    scene.background = yard.visible ? yardBg : roomBg;
    wallMat.color.set(0xf6e7cf); floorMat.color.set(0xdcc29e); rugMat.color.set(0xa9c7e8);
  }
}

/* ---------- Poses ---------- */
const look = { skin: "s2", hair: "short", hairColor: "dark", body: "stand", afo: "step" };
const pose = {};   // current values, eased toward the goal every frame
function goalPose() {
  const g = { bodyY: 0, hipX: 0, kneeX: 0, shX: 0, shZ: 0.12, elX: -0.12 };
  if (look.body === "chair") Object.assign(g, { bodyY: -0.18, hipX: -Math.PI / 2, kneeX: Math.PI / 2, shX: -0.45, shZ: 0.08, elX: -0.9 });
  if (look.body === "walker") Object.assign(g, { shX: -1.0, shZ: 0.05, elX: 0.5, hipX: -0.06, kneeX: 0.12 });
  return g;
}
Object.assign(pose, goalPose());

function setLook(next) {
  Object.assign(look, next || {});
  const skin = SKINS[look.skin] || SKINS.s2;
  skinMat.color.set(skin);
  skinDarkMat.color.set(skin).multiplyScalar(0.88);
  hairMat.color.set(HAIR_COLORS[look.hairColor] || HAIR_COLORS.dark);
  buildHair(look.hair);
  chair.visible = look.body === "chair";
  walker.visible = look.body === "walker";
  shadow.scale.setScalar(look.body === "stand" ? 1 : 1.3);
  // AFOs "on": already on, before any dressing. "step": a dressing step (game.js puts them on).
  if (look.afo === "on") showItem("afos", true);
  else if (look.afo === "none") showItem("afos", false);
  bootGroups.forEach((b) => b.scale.setScalar(look.afo === "none" ? 1 : 1.08)); // one size up over AFOs
  updateHairUnderHat();
}
function updateHairUnderHat() {
  const hatOn = clothes.hat.on;
  hair.children.forEach((m) => { if (m.userData.top) m.visible = !hatOn; });
}

/* ---------- Putting clothes on ---------- */
function showItem(id, on, animate = false) {
  const c = clothes[id];
  if (!c) return;
  c.on = on;
  c.dur = calm ? 0.45 : (id === "hat" || id === "boots" ? 1.1 : 0.95);
  c.t = animate ? 0 : 1;
  c.parts.forEach((p) => { p.visible = on; placePart(p, animate ? 0 : 1); });
  if (id === "hat") updateHairUnderHat();
}
function placePart(p, t) {
  const b = p.userData.base, how = p.userData.how;
  const d = how.delay || 0;
  let k = clamp01((t - d) / Math.max(0.01, 1 - d));
  if (calm) k = easeOutCubic(k);
  else k = how.ease === "bounce" ? easeOutBounce(k) : easeOutBack(k);
  const from = how.from || [0, 0, 0];
  p.position.set(b.p.x + from[0] * (1 - k), b.p.y + from[1] * (1 - k), b.p.z + from[2] * (1 - k));
  const grow = how.grow || [1, 1, 1];
  const kk = clamp01(k);
  p.scale.set(b.s.x * lerp(grow[0], 1, kk), b.s.y * lerp(grow[1], 1, kk), b.s.z * lerp(grow[2], 1, kk));
  p.rotation.y = b.ry + (how.spin || 0) * (1 - kk);
  // Calm motion: parts come in place without starting far away.
  if (calm && t < 1) p.visible = t > 0.05;
}
function reset(ids) {
  IDS.forEach((id) => { if (!(id === "afos" && look.afo === "on")) showItem(id, false); });
  (ids || []).forEach((id) => showItem(id, true));
  endCelebration();
  happyT = 0;
  turnGoal = 0;
}

/* ---------- Turning, smiles, blinks, celebrations ---------- */
let turnGoal = 0, turnNow = 0;
let happyT = 0;                 // seconds left of a happy wiggle
let nextBlink = 2, blinkT = 0;
let party = null;               // the end: { t, phase }
function happy() { happyT = calm ? 0.8 : 1.3; }
function turn() {
  turnGoal = turnGoal ? 0 : Math.PI;
  return !!turnGoal;
}
function setYard(on) {
  yard.visible = on;
  room.visible = !on;
  flakes.visible = on;
  applyBackground();
}
function celebrate() {
  turnGoal = 0;
  party = { t: 0, swapped: false };
  fadeEl.classList.add("on");
}
function endCelebration() {
  party = null;
  setYard(false);
  fadeEl.classList.remove("on");
  rig.position.set(0, 0, 0);
  rig.rotation.y = 0;
  turnNow = 0;
}

/* ---------- Camera fit ---------- */
const CAM_TARGET = new THREE.Vector3(0, 1.08, 0);
function fit() {
  const w = holder.clientWidth || 300, h = holder.clientHeight || 300;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const needH = 2.55, needW = party ? 3.2 : 1.9;
  const dist = Math.max(needH / 2 / tanV, needW / 2 / (tanV * camera.aspect));
  camera.position.set(0, CAM_TARGET.y + dist * 0.12, dist);
  camera.lookAt(CAM_TARGET);
  camera.updateProjectionMatrix();
}

/* ---------- Every frame ---------- */
const clock = new THREE.Clock();
let running = true;
function frame() {
  if (!running) return;
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, clock.getDelta());
  const now = clock.elapsedTime;

  // Clothes arriving.
  IDS.forEach((id) => {
    const c = clothes[id];
    if (!c.on || c.t >= 1) return;
    c.t = Math.min(1, c.t + dt / c.dur);
    c.parts.forEach((p) => placePart(p, c.t));
  });

  // Ease the pose toward the goal (sitting down, walker, back to rest).
  const g = goalPose();
  const ease = 1 - Math.exp(-dt * (calm ? 5 : 8));
  Object.keys(g).forEach((k) => { pose[k] = lerp(pose[k], g[k], ease); });
  let wave = 0, step = 0, wheel = 0;

  // The end: fade to the yard, then wheel in, walk in, or wave.
  if (party) {
    party.t += dt;
    if (!party.swapped && party.t > 0.7) {
      party.swapped = true;
      setYard(true);
      fit();
      if (!calm && look.body !== "stand") { rig.position.x = -1.7; rig.rotation.y = Math.PI / 2; turnNow = 0; }
      fadeEl.classList.remove("on");
    }
    if (party.swapped && !calm) {
      const t = party.t - 0.9;
      if (look.body !== "stand" && t < 2.4) {
        const x = lerp(-1.7, 0, easeOutCubic(clamp01(t / 2.2)));
        const moved = x - rig.position.x;
        rig.position.x = x;
        wheel = moved / 0.38;
        step = look.body === "walker" ? Math.sin(t * 7) * (1 - clamp01(t / 2.2)) : 0;
        if (look.body === "chair") pose.shX = g.shX + Math.sin(t * 6) * 0.25 * (1 - clamp01(t / 2.2));
        rig.rotation.y = t < 1.9 ? Math.PI / 2 : lerp(Math.PI / 2, 0, easeOutCubic(clamp01((t - 1.9) / 0.5)));
      } else if (t > 0) {
        rig.rotation.y = 0;
        rig.position.x = 0;
        if (look.body !== "walker") wave = Math.min(1, t / 0.4);
        happyT = Math.max(happyT, 0.3);
      }
    }
    if (party.swapped && calm) happyT = Math.max(happyT, 0.3);
  }

  // Body pose.
  body.position.y = pose.bodyY + (step ? Math.abs(step) * 0.03 : 0);
  legs.forEach((L) => {
    L.hip.rotation.x = pose.hipX + step * 0.35 * L.s;
    L.knee.rotation.x = pose.kneeX + Math.max(0, step * L.s) * 0.4;
  });
  arms.forEach((A) => {
    A.shoulder.rotation.x = pose.shX;
    A.shoulder.rotation.z = A.s * pose.shZ;
    A.elbow.rotation.x = pose.elX;
    A.elbow.rotation.z = 0;
  });
  if (wave) {
    const A = arms[0]; // the child's right arm
    A.shoulder.rotation.x = lerp(pose.shX, 0, wave);
    A.shoulder.rotation.z = lerp(A.s * pose.shZ, -2.5, wave);
    A.elbow.rotation.x = lerp(pose.elX, 0, wave);
    A.elbow.rotation.z = Math.sin(now * 7) * 0.45 * wave;
  }
  wheels.forEach((w) => { w.rotation.x += wheel; });

  // Happy: big smile and (not in calm motion) a wiggle.
  if (happyT > 0) happyT = Math.max(0, happyT - dt);
  const joy = Math.min(1, happyT * 3);
  smile.scale.set(1 + joy * 0.35, 1 + joy * 0.6, 1);
  body.rotation.z = calm ? 0 : Math.sin(now * 13) * 0.06 * joy;
  head.rotation.z = calm ? 0 : Math.sin(now * 13 + 1) * 0.08 * joy;
  if (!calm && joy) body.position.y += Math.abs(Math.sin(now * 13)) * 0.04 * joy;
  if (!calm && !party) head.rotation.y = Math.sin(now * 0.7) * 0.06; // looks around a little

  // Blink every few seconds.
  nextBlink -= dt;
  if (nextBlink <= 0) { blinkT = 0.14; nextBlink = 2.5 + Math.random() * 3; }
  if (blinkT > 0) blinkT -= dt;
  eyes.forEach((e) => { e.scale.y = blinkT > 0 ? 0.12 : 1; });

  // Turning around.
  if (!party || !party.swapped || calm || look.body === "stand") {
    turnNow = calm ? lerp(turnNow, turnGoal, 1 - Math.exp(-dt * 6)) : lerp(turnNow, turnGoal, 1 - Math.exp(-dt * 4));
    if (!party || !party.swapped) rig.rotation.y = turnNow;
  }

  // Falling snow (still in calm motion).
  if (flakes.visible && !calm) {
    for (let i = 0; i < FLAKES; i++) {
      flakePos[i * 3 + 1] -= flakeSpeed[i] * dt;
      flakePos[i * 3] += Math.sin(now * 0.8 + i) * 0.1 * dt;
      if (flakePos[i * 3 + 1] < 0) flakePos[i * 3 + 1] = 4.5;
    }
    flakeGeo.attributes.position.needsUpdate = true;
  }

  renderer.render(scene, camera);
}
document.addEventListener("visibilitychange", () => {
  const was = running;
  running = !document.hidden;
  if (running && !was) { clock.getDelta(); frame(); }
});

/* ---------- Pictures of each piece of clothing for the cards ---------- */
function makeThumbs() {
  const thumbs = {};
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
  const oldBg = scene.background;
  scene.background = new THREE.Color(0xffffff);
  const size = 256;
  renderer.setPixelRatio(1);
  renderer.setSize(size, size, false);
  IDS.forEach((id) => {
    showItem(id, true);
    // Mittens: bring the hands together in front, so the picture shows a pair.
    if (id === "mittens") arms.forEach((A) => { A.shoulder.rotation.set(-0.9, 0, -A.s * 0.35); A.elbow.rotation.set(-0.6, 0, 0); });
    scene.updateMatrixWorld(true);
    const box = new THREE.Box3();
    clothes[id].parts.forEach((p) => box.expandByObject(p));
    const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
    const r = Math.max(s.x, s.y, s.z * 0.8) * 0.5;
    const dist = (r / Math.tan(THREE.MathUtils.degToRad(15))) * 1.12;
    const yaw = id === "boots" || id === "afos" ? 0.6 : 0.3;
    cam.position.set(c.x + Math.sin(yaw) * dist, c.y + dist * 0.18, c.z + Math.cos(yaw) * dist);
    cam.lookAt(c);
    cam.layers.set(layerOf(id));
    renderer.render(scene, cam);
    thumbs[id] = canvas.toDataURL("image/png");
    showItem(id, false);
    arms.forEach((A) => { A.shoulder.rotation.set(0, 0, 0); A.elbow.rotation.set(0, 0, 0); });
  });
  scene.background = oldBg;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  return thumbs;
}

/* ---------- Start ---------- */
buildHair(look.hair);
applyBackground();
const thumbs = makeThumbs();
setLook(look);
fit();
if (window.ResizeObserver) new ResizeObserver(fit).observe(holder);
window.addEventListener("resize", fit);
frame();

window.Dress3D = {
  ids: IDS,
  thumbs,
  ready: Promise.resolve(),
  setLook,
  getLook: () => Object.assign({}, look),
  reset,
  put(id) { showItem(id, true, true); },
  happy,
  turn,
  isTurned: () => !!turnGoal,
  celebrate,
  setCalm(on) { calm = !!on; },
  setContrast(on) { contrast = !!on; applyBackground(); },
  skins: Object.keys(SKINS).map((k) => ({ id: k, color: "#" + SKINS[k].toString(16).padStart(6, "0") })),
  hairColors: Object.keys(HAIR_COLORS).map((k) => ({ id: k, color: "#" + HAIR_COLORS[k].toString(16).padStart(6, "0") }))
};
window.dispatchEvent(new Event("dress3d-ready"));
