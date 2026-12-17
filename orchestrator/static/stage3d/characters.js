import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildGorilla, PIVOT } from './rig.js';
import { rad } from './common.js';

let _assets = null;
export async function loadAssets() {
  if (_assets) return _assets;
  const L = new GLTFLoader();
  const [gorilla, human] = await Promise.all([L.loadAsync('./models/gorilla.glb'), L.loadAsync('./models/human.glb')]);
  let faceTex = null;
  try { faceTex = await new THREE.TextureLoader().loadAsync('./assets/face_tex.jpg'); faceTex.colorSpace = THREE.SRGBColorSpace; faceTex.anisotropy = 8; } catch (e) { /* no photo on this machine: plain head */ }
  _assets = { gorilla, human, faceTex };
  return _assets;
}

// ---------------------------------------------------------------- gorilla
// actor (Group) -> root (scaled model). actor faces +z at yaw 0.
export function makeGorilla(assets, { scale = 0.2, fur = 0x2d2a2c, skin = 0x6a7280, silverback = false } = {}) {
  const G = buildGorilla(assets.gorilla, { fur, skin, silverback });
  G.root.scale.setScalar(scale);
  const actor = new THREE.Group();
  actor.add(G.root);
  G.root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  const g = { actor, root: G.root, B: G.bones, k: scale, furMat: G.furMat, skinMat: G.skinMat, hipOffset: new THREE.Vector3(0, 0, 0) };
  const B = g.B;
  B.torso.scale.set(1.22, 1.05, 1.05); B.head.scale.set(1.08 / 1.22, 1.12, 1.1);
  for (const s of ['L', 'R']) { B['upperArm' + s].scale.set(1.05, 1.14, 1.05); B['foreArm' + s].scale.set(1.0, 1.06, 1.0); B['thigh' + s].scale.set(1.0, 0.86, 1.0); B['shin' + s].scale.set(1.0, 0.88, 1.0); }
  g.hipLocal = new THREE.Vector3().copy(PIVOT.hip).multiplyScalar(scale);
  return g;
}

// put the hip pivot at point P (parent space), honouring the actor's yaw
export function setHip(g, P) {
  const off = g.hipLocal.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), g.actor.rotation.y);
  g.actor.position.copy(P).sub(off);
}
// lift the actor so its lowest vertex rests on y = floorY
export function ground(g, floorY = 0) {
  g.actor.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(g.actor);
  g.actor.position.y += floorY - box.min.y;
}

// ---- poses (angles in radians; torso pitched so 0 = on all fours, -TH = upright)
export const POSE = {
  sit(g, t, { typing = true, tapRate = 11 } = {}) {
    const B = g.B, TH = rad(55);
    B.torso.rotation.set(-TH + Math.sin(t * 1.6) * 0.012, 0, 0);
    B.head.rotation.set(TH * 0.78 + Math.sin(t * 0.9) * 0.03, Math.sin(t * 0.55) * 0.08, 0);
    const tl = typing ? Math.max(0, Math.sin(t * tapRate)) : 0, tr = typing ? Math.max(0, Math.sin(t * tapRate + 2.2)) : 0;
    B.upperArmL.rotation.set(-0.12 + tl * 0.05, 0.62, 0); B.upperArmR.rotation.set(-0.12 + tr * 0.05, -0.62, 0);
    B.foreArmL.rotation.set(0.35 + tl * 0.22, 0, 0); B.foreArmR.rotation.set(0.35 + tr * 0.22, 0, 0);
    B.thighL.rotation.set(-0.1, 0.08, 0); B.thighR.rotation.set(-0.1, -0.08, 0);
    B.shinL.rotation.set(TH + 0.4, 0, 0); B.shinR.rotation.set(TH + 0.4, 0, 0);
  },
  // upright on two legs. opts: lean (extra forward lean), head (pitch of head), armsUp, swing (leg swing phase), bob
  stand(g, t, { lean = 0, headDown = 0.2, headYaw = 0, arms = 'rest', swing = 0, swingAmp = 0.5, breathe = 1, armSwing = 0 } = {}) {
    const B = g.B, TH = rad(58) - lean;
    const br = Math.sin(t * 1.7) * 0.012 * breathe;
    B.torso.rotation.set(-TH + br, 0, 0);
    B.head.rotation.set(TH * 0.9 + headDown + Math.sin(t * 0.8) * 0.02, headYaw + Math.sin(t * 0.5) * 0.06, 0);
    const s = Math.sin(swing) * swingAmp, c = Math.sin(swing + Math.PI) * swingAmp;
    B.thighL.rotation.set(TH + s, 0.06, 0); B.thighR.rotation.set(TH + c, -0.06, 0);
    B.shinL.rotation.set(Math.max(0, -s) * 1.1, 0, 0); B.shinR.rotation.set(Math.max(0, -c) * 1.1, 0, 0);
    if (arms === 'rest') {
      B.upperArmL.rotation.set(TH * 0.55 + 0.1 - Math.sin(swing) * armSwing, 0.12, 0); B.upperArmR.rotation.set(TH * 0.55 + 0.1 + Math.sin(swing) * armSwing, -0.12, 0);
      B.foreArmL.rotation.set(0.15, 0, 0); B.foreArmR.rotation.set(0.15, 0, 0);
    }
  },
};

// ---------------------------------------------------------------- supervisor props
export function addHardHat(g, color = 0xffc400) {
  const hat = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.35, metalness: 0.15, flatShading: true, emissive: color, emissiveIntensity: 0.12 });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.45, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  dome.scale.set(1.05, 0.95, 1.12);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(2.75, 2.75, 0.22, 24), mat); brim.position.y = 0.0;
  const peak = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.22, 1.6), mat); peak.position.set(0, 0.02, 2.6);
  const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.35, 4.4), mat); ridge.position.set(0, 2.3, 0);
  hat.add(dome, brim, peak, ridge);
  hat.position.set(0, 3.15, 0.75); hat.rotation.x = -0.05; // head bone local, model units
  hat.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  g.B.head.add(hat); g.hat = hat; return hat;
}
export function addMagnifier(g, side = 'R') {
  const grp = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.14, 8, 28), new THREE.MeshStandardMaterial({ color: 0xc9d4ea, metalness: 0.9, roughness: 0.25 }));
  const glass = new THREE.Mesh(new THREE.CircleGeometry(0.95, 28), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.28, toneMapped: false, side: THREE.DoubleSide }));
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 1.9, 8), new THREE.MeshStandardMaterial({ color: 0x1b1f2a, roughness: 0.6 }));
  handle.position.y = -1.45;
  grp.add(frame, glass, handle);
  grp.position.set(0, -3.6, 0.7); grp.rotation.set(-0.5, 0, 0); // forearm-local, model units
  g.B['foreArm' + side].add(grp); g.magnifier = grp; return grp;
}

// ---------------------------------------------------------------- robot (CC0, Quaternius "Animated Robot")
export function makeRobot(assets, { height = 1.55 } = {}) {
  const model = cloneSkinned(assets.robot.scene);
  const actor = new THREE.Group(); actor.add(model);
  model.traverse((o) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; if (o.material && o.material.isMeshStandardMaterial) { o.material = o.material.clone(); o.material.roughness = Math.min(0.8, o.material.roughness); } } });
  const mixer = new THREE.AnimationMixer(model);
  const clips = {};
  for (const c of assets.robot.animations) clips[c.name.split('|').pop().replace('Robot_', '').toLowerCase()] = c;
  const r = { actor, model, mixer, clips, current: null, action: null };
  r.play = (name, { once = false, fade = 0.25, then = null } = {}) => {
    const clip = clips[name]; if (!clip || r.current === name) return;
    const next = mixer.clipAction(clip);
    next.reset(); next.enabled = true;
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); next.clampWhenFinished = once;
    if (r.action) r.action.crossFadeTo(next, fade, false);
    next.play(); r.action = next; r.current = name;
    if (once && then) { const h = (e) => { if (e.action === next) { mixer.removeEventListener('finished', h); r.current = null; r.play(then); } }; mixer.addEventListener('finished', h); }
  };
  r.play('idle');
  // measure the skinned pose (the armature scale makes the plain bounding box meaningless)
  mixer.update(0.01); model.updateMatrixWorld(true);
  const bb = new THREE.Box3(), tmp = new THREE.Vector3();
  model.traverse((o) => { if (o.isBone) { o.getWorldPosition(tmp); bb.expandByPoint(tmp); } });
  const k = height / Math.max(1e-6, (bb.max.y - bb.min.y) * 1.1);
  model.scale.multiplyScalar(k); model.updateMatrixWorld(true);
  const bb2 = new THREE.Box3(); model.traverse((o) => { if (o.isBone) { o.getWorldPosition(tmp); bb2.expandByPoint(tmp); } });
  model.position.y -= bb2.min.y - 0.03;
  return r;
}

// Fortnite-style hype dance. Arm angles are given in WORLD terms (0 = hanging straight down, PI = straight up, positive = forward),
// then converted to the torso frame by adding the torso pitch, so the arms stay in front and above instead of flying backwards.
POSE.dance = function (g, t, k = 1) {
  const B = g.B, TH = rad(60), w = t * 5.6, s = Math.sin(w), c = Math.sin(w + Math.PI);
  B.torso.rotation.set(-TH + 0.05 * s * k, Math.sin(w * 0.5) * 0.22 * k, Math.sin(w * 0.5) * 0.08 * k);
  B.head.rotation.set(TH * 0.9 - 0.1 + 0.1 * Math.abs(s) * k, Math.sin(w * 0.5) * 0.3 * k, Math.sin(w) * 0.1 * k);
  B.thighL.rotation.set(TH + s * 0.5 * k, 0.12, 0); B.thighR.rotation.set(TH + c * 0.5 * k, -0.12, 0);
  B.shinL.rotation.set(Math.max(0, -s) * 1.1 * k, 0, 0); B.shinR.rotation.set(Math.max(0, -c) * 1.1 * k, 0, 0);
  // right arm pumps overhead (fist up), left arm swings out front, then they swap
  const up = (ph) => 2.45 + 0.5 * Math.sin(ph), low = (ph) => 0.9 + 0.55 * Math.sin(ph);
  const rAng = s > 0 ? up(w * 2) : low(w), lAng = s > 0 ? low(w) : up(w * 2);
  B.upperArmR.rotation.set(TH + rAng * k, -0.35 - 0.2 * Math.abs(s) * k, 0); B.upperArmL.rotation.set(TH + lAng * k, 0.35 + 0.2 * Math.abs(s) * k, 0);
  B.foreArmR.rotation.set(0.7 + 0.4 * Math.sin(w * 2) * k, 0, 0); B.foreArmL.rotation.set(0.7 + 0.4 * Math.sin(w * 2 + 1) * k, 0, 0);
  const spin = Math.max(0, Math.min(1, ((t % 8) - 6.0) / 1.5)), e = spin * spin * (3 - 2 * spin);
  return { bounce: Math.abs(s) * 0.24 * k, yaw: Math.sin(w * 0.5) * 0.35 * k + e * Math.PI * 2, direct: true };
};

// ---------------------------------------------------------------- the human (you): CC0 Quaternius body + a head carrying your photo
// ---- a sculpted head: a sphere pushed into a human head shape (narrower jaw, chin, flat face plane, brow, eye sockets,
// cheekbones, nose, lips, rounded back of the skull), with the photo projected onto the face. The projection is
// calibrated to the photo's landmarks: eye centres, nose tip, mouth and chin land on the matching bumps of the mesh.
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gau = (x, y, sx, sy) => Math.exp(-(x * x) / (sx * sx) - (y * y) / (sy * sy));
function headPoint(dx, dy, dz, out) {
  let rx = 0.8, ry = 1.0, rz = 0.95;
  const jaw = sstep(0.1, -0.8, dy);                       // 0 above the cheekbones, 1 at the chin
  rx *= 1 - 0.32 * jaw; rz *= 1 - (dz < 0 ? 0.25 : 0.08) * jaw;
  rx *= 1 - 0.07 * sstep(0.45, 1.0, dy);                  // narrower crown
  if (dz < 0) rz *= 1 + 0.07 * sstep(-0.3, 0.5, dy);      // back of the skull
  let X = dx * rx, Y = dy * ry, Z = dz * rz;
  if (Z > 0.62) Z = 0.62 + (Z - 0.62) * 0.55;             // flatter face plane
  const f = sstep(0.25, 0.75, dz);
  Z += f * (0.17 * gau(X, Y, 0.075, 0.14) + 0.07 * gau(X, Y + 0.085, 0.13, 0.055)         // nose bridge + tip
    + 0.05 * gau(X, Y - 0.24, 0.5, 0.06)                                                    // brow ridge
    - 0.045 * (gau(X - 0.29, Y - 0.12, 0.13, 0.075) + gau(X + 0.29, Y - 0.12, 0.13, 0.075)) // eye sockets
    + 0.035 * (gau(X - 0.43, Y + 0.02, 0.14, 0.14) + gau(X + 0.43, Y + 0.02, 0.14, 0.14))   // cheekbones
    + 0.035 * gau(X, Y + 0.3, 0.19, 0.05)                                                   // lips
    + 0.05 * gau(X, Y + 0.62, 0.2, 0.12));                                                  // chin
  return out.set(X, Y, Z);
}
function hairline(dx, dz) { // where the hair starts, as a height on the unit sphere: high at the forehead, low at the nape
  const f = Math.abs(Math.atan2(dx, dz)) / Math.PI;
  let h = f < 0.3 ? 0.66 + (0.3 - 0.66) * (f / 0.3) : 0.3 + (-0.4 - 0.3) * ((f - 0.3) / 0.7);
  if (f < 0.25) h -= 0.1 * sstep(-0.1, 0.5, dx);        // side-swept fringe: lower on one side
  return h;
}
function makeFaceHead(tex) {
  const g = new THREE.Group(), v = new THREE.Vector3();
  // face / skull
  const geo = new THREE.SphereGeometry(1, 96, 72), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const dx = p.getX(i), dy = p.getY(i), dz = p.getZ(i);
    headPoint(dx, dy, dz, v); p.setXYZ(i, v.x, v.y, v.z);
    if (dz > -0.3) uv.setXY(i, 0.472 + 0.413 * v.x, 0.498 + 0.483 * v.y);
    else uv.setXY(i, v.y > -0.3 ? 0.5 : 0.04, v.y > -0.3 ? 0.97 : 0.2);
  }
  geo.computeVertexNormals();
  const skinM = new THREE.MeshStandardMaterial(tex ? { map: tex, roughness: 0.62 } : { color: 0xc8916f, roughness: 0.62 });
  const head = new THREE.Mesh(geo, skinM); head.castShadow = true; g.add(head);
  // hair: a shell that hugs the skull above the hairline, thicker on top with a little lift at the front
  const hg = new THREE.SphereGeometry(1, 80, 60), hp = hg.attributes.position, keepV = new Uint8Array(hp.count), hc = new Float32Array(hp.count * 3);
  const dir = new THREE.Vector3();
  for (let i = 0; i < hp.count; i++) {
    dir.set(hp.getX(i), hp.getY(i), hp.getZ(i)); const hl = hairline(dir.x, dir.z);
    keepV[i] = dir.y >= hl ? 1 : 0;
    const th = 0.014 + (0.05 + 0.1 * sstep(0.3, 0.95, dir.y) + 0.07 * sstep(0.0, 0.6, dir.x) * sstep(0.35, 0.85, dir.y) + 0.05 * sstep(0.5, 0.85, dir.y) * sstep(0.2, 0.8, dir.z)) * sstep(hl, hl + 0.16, dir.y);
    headPoint(dir.x, dir.y, dir.z, v).addScaledVector(dir, th); hp.setXYZ(i, v.x, v.y, v.z);
    const s = 0.9 + 0.1 * Math.sin(Math.atan2(dir.x, dir.z) * 64 + dir.y * 11 + dir.x * 6); hc.set([0.085 * s, 0.078 * s, 0.08 * s], i * 3);
  }
  const idx = hg.index.array, kept = [];
  for (let t = 0; t < idx.length; t += 3) if (keepV[idx[t]] && keepV[idx[t + 1]] && keepV[idx[t + 2]]) kept.push(idx[t], idx[t + 1], idx[t + 2]);
  hg.setIndex(kept); hg.setAttribute('color', new THREE.BufferAttribute(hc, 3)); hg.computeVertexNormals();
  const hair = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0.05, side: THREE.DoubleSide }));
  hair.castShadow = true; g.add(hair);
  // ears and neck
  const earM = new THREE.MeshStandardMaterial({ color: 0xc28a6a, roughness: 0.7 });
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), earM); e.scale.set(0.085, 0.2, 0.13); e.position.set(sx * 0.77, -0.03, -0.06); e.rotation.y = sx * 0.35; e.castShadow = true; g.add(e); }
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.9, 18), earM); neck.position.set(0, -0.95, -0.08); neck.castShadow = true; g.add(neck);
  g.scale.setScalar(0.128);
  return g;
}

export function makeHuman(assets, { height = 1.85 } = {}) {
  const model = cloneSkinned(assets.human.scene);
  const actor = new THREE.Group(); actor.add(model);
  const recol = { LightBrown: 0x15161a, White: 0x303036, LightBlue: 0x242d44, Red_Dark: 0x1a1a1e, Skin: 0xc28a6a, Skin_Darker: 0xa8745a };
  model.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true;
    if (/head/i.test(o.name)) o.visible = false; // the original head is replaced by the photo head
    else if (!o.userData.smoothed) { // smooth the faceted stock body so clothes and skin read as soft surfaces
      let gg = o.geometry.clone(); gg.deleteAttribute('normal'); if (gg.attributes.uv) gg.deleteAttribute('uv');
      gg = mergeVertices(gg, 1e-4); gg.computeVertexNormals(); o.geometry = gg; o.userData.smoothed = true;
    }
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    const cl = ms.map((m) => { const c = m.clone(); c.map = null; c.flatShading = false; if (recol[m.name] != null) c.color.setHex(recol[m.name]); c.roughness = Math.min(0.85, c.roughness); return c; });
    o.material = Array.isArray(o.material) ? cl : cl[0];
  });
  const mixer = new THREE.AnimationMixer(model);
  const clips = {};
  for (const c of assets.human.animations) clips[c.name.split('|').pop().toLowerCase()] = c;
  const H = { actor, model, mixer, clips, current: null, action: null, shakeT: 0 };
  const ALIAS = { idle: 'idle_neutral', thumbsup: 'interact' };
  H.play = (name, { once = false, fade = 0.25, then = null } = {}) => {
    if (name === 'no') { H.shakeT = 1.6; return; }
    name = ALIAS[name] || name; const clip = clips[name]; if (!clip || H.current === name) return;
    const next = mixer.clipAction(clip); next.reset(); next.enabled = true;
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity); next.clampWhenFinished = once;
    if (H.action) H.action.crossFadeTo(next, fade, false);
    next.play(); H.action = next; H.current = name;
    if (once && then) { const h = (e) => { if (e.action === next) { mixer.removeEventListener('finished', h); H.current = null; H.play(then); } }; mixer.addEventListener('finished', h); }
  };
  H.play('idle');
  mixer.update(0.01); model.updateMatrixWorld(true);
  const bb = new THREE.Box3(), tmp = new THREE.Vector3();
  model.traverse((o) => { if (o.isBone) { o.getWorldPosition(tmp); bb.expandByPoint(tmp); } });
  const k = height / Math.max(1e-6, (bb.max.y - bb.min.y) * 1.08);
  model.scale.multiplyScalar(k); model.updateMatrixWorld(true);
  const bb2 = new THREE.Box3(); model.traverse((o) => { if (o.isBone) { o.getWorldPosition(tmp); bb2.expandByPoint(tmp); } });
  model.position.y -= bb2.min.y - 0.02;
  // photo head follows the head bone (position + rotation measured relative to the rest pose, in actor space)
  const headBone = model.getObjectByName('Head'); H.headBone = headBone;
  const head = makeFaceHead(assets.faceTex); actor.add(head); H.head = head;
  H.hand = null; model.traverse((o) => { if (o.isBone && !H.hand && /^(fist|wrist|hand)[._]?r$/i.test(o.name)) H.hand = o; });
  const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _aq = new THREE.Quaternion(), _ap = new THREE.Vector3(), _as = new THREE.Vector3(), _d = new THREE.Quaternion(), _off = new THREE.Vector3(), _sh = new THREE.Quaternion(), _e = new THREE.Euler();
  const boneQ = () => { actor.updateWorldMatrix(true, false); actor.matrixWorld.decompose(_ap, _aq, _as); headBone.updateWorldMatrix(true, false); headBone.matrixWorld.decompose(_p, _q, _s); return _aq.clone().invert().multiply(_q); };
  const restQ = boneQ().clone().invert(); const HEAD_UP = 0.085;
  H.syncHead = (dt) => {
    actor.updateWorldMatrix(true, true); const q = boneQ(); _d.copy(q).multiply(restQ);
    H.shakeT = Math.max(0, H.shakeT - dt); if (H.shakeT > 0) _d.multiply(_sh.setFromEuler(_e.set(0, Math.sin(H.shakeT * 14) * 0.5 * Math.min(1, H.shakeT), 0)));
    head.quaternion.copy(_d); head.position.copy(actor.worldToLocal(_p.clone())).add(_off.set(0, HEAD_UP, 0).applyQuaternion(_d));
  };
  H.update = (dt) => { mixer.update(dt); H.syncHead(dt); };
  H.handWorld = (out) => (H.hand ? H.hand.getWorldPosition(out) : out.set(0, 1.1, 0.3).applyMatrix4(actor.matrixWorld));
  return H;
}

export function makeBananaBunch(scale = 1) {
  const bunch = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0xffd93b, roughness: 0.55, emissive: 0x4a3a00, emissiveIntensity: 0.25, flatShading: true });
  const tip = new THREE.MeshStandardMaterial({ color: 0x3a2a14, roughness: 0.8, flatShading: true });
  for (let i = 0; i < 5; i++) {
    const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.22, 0.18, 0), new THREE.Vector3(0.12, 0.42, 0));
    const b = new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.052, 6, false), skin); b.castShadow = true;
    const t1 = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), tip); t1.position.copy(curve.getPoint(1));
    const g = new THREE.Group(); g.add(b, t1); g.rotation.set((i - 2) * 0.16, (i - 2) * 0.5, (i - 2) * 0.12); g.position.set((i - 2) * 0.04, 0, (i - 2) * 0.03);
    bunch.add(g);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.045, 0.14, 6), tip); stem.position.y = -0.04; bunch.add(stem);
  bunch.scale.setScalar(scale); return bunch;
}
