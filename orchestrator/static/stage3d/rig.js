// Splits the static low-poly gorilla mesh into rigid body parts and wires them into a bone-like
// hierarchy so every pose is code. Model: "Gorilla" by jeremy (CC-BY 3.0) via Poly Pizza.
// Model space: +z = forward (head), +y = up, x = left/right. Height ~11.5 units, length ~11.5.
import * as THREE from 'three';
import { outlineMaterial } from './common.js';

// Joint pivots, in model space.
export const PIVOT = {
  hip:       new THREE.Vector3(0, 3.6, -2.8),
  neck:      new THREE.Vector3(0, 7.9, 3.6),
  shoulderL: new THREE.Vector3(-3.0, 7.0, 3.3),
  shoulderR: new THREE.Vector3( 3.0, 7.0, 3.3),
  elbowL:    new THREE.Vector3(-3.0, 3.7, 3.3),
  elbowR:    new THREE.Vector3( 3.0, 3.7, 3.3),
  hipL:      new THREE.Vector3(-2.0, 3.4, -3.3),
  hipR:      new THREE.Vector3( 2.0, 3.4, -3.3),
  kneeL:     new THREE.Vector3(-2.0, 1.7, -3.3),
  kneeR:     new THREE.Vector3( 2.0, 1.7, -3.3),
};

// Which body part does a triangle belong to? (by its centroid)
export function classify(cx, cy, cz) {
  const ax = Math.abs(cx), s = cx < 0 ? 'L' : 'R';
  if ((cy > 8.0 && ax < 2.2 && cz > 2.0) || (cy > 6.9 && ax < 1.7 && cz > 4.3)) return 'head';
  if (ax > 1.75 && cz > 0.6 && cy < 8.4) return cy > 3.7 ? 'upperArm' + s : 'foreArm' + s;
  if (ax > 1.2 && cz < -0.2 && cy < 3.6) return cy > 1.7 ? 'thigh' + s : 'shin' + s;
  return 'torso';
}

const PART_PIVOT = {
  torso: 'hip', head: 'neck',
  upperArmL: 'shoulderL', upperArmR: 'shoulderR', foreArmL: 'elbowL', foreArmR: 'elbowR',
  thighL: 'hipL', thighR: 'hipR', shinL: 'kneeL', shinR: 'kneeR',
};
const PARENT = {
  torso: null, head: 'torso',
  upperArmL: 'torso', upperArmR: 'torso', foreArmL: 'upperArmL', foreArmR: 'upperArmR',
  thighL: 'torso', thighR: 'torso', shinL: 'thighL', shinR: 'thighR',
};

function rad(d) { return (d * Math.PI) / 180; }
const OUTLINE = outlineMaterial(0.065);
const SUBDIV = 2;
// soft shading inside a body part: average the normals of triangles that meet at a point, unless the edge is sharp
function smoothNormals(pos, nor, crease) {
  const cosT = Math.cos(crease), key = (i) => `${Math.round(pos[i] * 200)},${Math.round(pos[i + 1] * 200)},${Math.round(pos[i + 2] * 200)}`;
  const map = new Map();
  for (let i = 0; i < pos.length; i += 3) { const k = key(i); (map.get(k) || map.set(k, []).get(k)).push(i); }
  const out = new Float32Array(nor.length);
  for (const list of map.values()) for (const i of list) {
    let x = 0, y = 0, z = 0;
    for (const j of list) { if (nor[i] * nor[j] + nor[i + 1] * nor[j + 1] + nor[i + 2] * nor[j + 2] > cosT) { x += nor[j]; y += nor[j + 1]; z += nor[j + 2]; } }
    const l = Math.hypot(x, y, z) || 1; out[i] = x / l; out[i + 1] = y / l; out[i + 2] = z / l;
  }
  return out;
}
// ---- Loop subdivision: turns the faceted low-poly shell into a rounded, smooth one.
// Triangles are welded by position first; open borders (where body parts were cut apart, or where fur meets
// the face) use the boundary rule, which depends only on the border itself, so neighbouring pieces stay sealed.
function weld(pos) {
  const map = new Map(), P = [], I = new Uint32Array(pos.length / 3);
  for (let i = 0; i < pos.length / 3; i++) {
    const k = `${Math.round(pos[i * 3] * 500)},${Math.round(pos[i * 3 + 1] * 500)},${Math.round(pos[i * 3 + 2] * 500)}`;
    let id = map.get(k); if (id === undefined) { id = P.length / 3; map.set(k, id); P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); }
    I[i] = id;
  }
  // drop triangles that collapsed to a line or point
  const keep = []; for (let f = 0; f < I.length; f += 3) { const a = I[f], b = I[f + 1], c = I[f + 2]; if (a !== b && b !== c && a !== c) keep.push(a, b, c); }
  return { P: Float32Array.from(P), I: Uint32Array.from(keep) };
}
function loopSubdivide(P, I) {
  const nv = P.length / 3, nf = I.length / 3;
  const edges = new Map(), key = (a, b) => (a < b ? a * nv + b : b * nv + a);
  for (let f = 0; f < nf; f++) for (let k = 0; k < 3; k++) {
    const a = I[f * 3 + k], b = I[f * 3 + (k + 1) % 3], c = I[f * 3 + (k + 2) % 3], kk = key(a, b);
    let e = edges.get(kk); if (!e) { e = { a, b, opp: [], id: -1 }; edges.set(kk, e); } e.opp.push(c);
  }
  const out = Array.from(P);
  const nbr = Array.from({ length: nv }, () => new Set()), bnd = Array.from({ length: nv }, () => []);
  for (const e of edges.values()) {
    const { a, b } = e; nbr[a].add(b); nbr[b].add(a);
    e.id = out.length / 3;
    if (e.opp.length === 2) { const c = e.opp[0], d = e.opp[1]; for (let k = 0; k < 3; k++) out.push(0.375 * (P[a * 3 + k] + P[b * 3 + k]) + 0.125 * (P[c * 3 + k] + P[d * 3 + k])); }
    else { for (let k = 0; k < 3; k++) out.push(0.5 * (P[a * 3 + k] + P[b * 3 + k])); bnd[a].push(b); bnd[b].push(a); }
  }
  for (let v = 0; v < nv; v++) {
    if (bnd[v].length === 2) { const [p, q] = bnd[v]; for (let k = 0; k < 3; k++) out[v * 3 + k] = 0.75 * P[v * 3 + k] + 0.125 * (P[p * 3 + k] + P[q * 3 + k]); }
    else if (bnd[v].length === 0 && nbr[v].size > 2) {
      const n = nbr[v].size, beta = n === 3 ? 3 / 16 : 3 / (8 * n);
      for (let k = 0; k < 3; k++) { let s = 0; for (const u of nbr[v]) s += P[u * 3 + k]; out[v * 3 + k] = (1 - n * beta) * P[v * 3 + k] + beta * s; }
    } // corners and junctions stay put
  }
  const NI = new Uint32Array(nf * 12);
  for (let f = 0; f < nf; f++) {
    const a = I[f * 3], b = I[f * 3 + 1], c = I[f * 3 + 2];
    const ab = edges.get(key(a, b)).id, bc = edges.get(key(b, c)).id, ca = edges.get(key(c, a)).id;
    NI.set([a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca], f * 12);
  }
  return { P: Float32Array.from(out), I: NI };
}

// fur mottling: soft patches of lighter/darker colour, plus a silver saddle on a silverback's back
function mottle(pos, nor, base, isFur, pv, silver) {
  const col = new Float32Array(pos.length), c = new THREE.Color(), sil = new THREE.Color(0x8d939e);
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i] + pv.x, y = pos[i + 1] + pv.y, z = pos[i + 2] + pv.z;
    const n = 0.5 + 0.25 * Math.sin(x * 1.9 + Math.sin(y * 2.3) * 1.7) + 0.25 * Math.sin(z * 2.7 + Math.sin(x * 3.1 + y) * 1.3);
    const f = isFur ? 0.72 + 0.5 * n : 0.9 + 0.2 * n;
    c.copy(base).multiplyScalar(f);
    if (silver && nor[i + 1] > 0.35) c.lerp(sil, Math.min(1, (nor[i + 1] - 0.35) * 2.2) * 0.85);
    col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
  }
  return col;
}

export function buildGorilla(gltf, { debugColors = false, fur = 0x2b2f3a, skin = 0x55606f, silverback = false } = {}) {
  // 1. collect triangles
  const buckets = {}; // part -> matKey -> {pos:[], nor:[]}
  const mats = [];
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const matIndex = mats.push(o.material) - 1;
    const g = o.geometry, p = g.attributes.position, n = g.attributes.normal, idx = g.index;
    const v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    const nn = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < idx.count; i += 3) {
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < 3; k++) {
        const j = idx.getX(i + k);
        v[k].fromBufferAttribute(p, j).applyMatrix4(o.matrixWorld);
        nn[k].fromBufferAttribute(n, j);
        cx += v[k].x / 3; cy += v[k].y / 3; cz += v[k].z / 3;
      }
      const part = classify(cx, cy, cz);
      const b = ((buckets[part] ||= {})[matIndex] ||= { pos: [], nor: [] });
      for (let k = 0; k < 3; k++) { b.pos.push(v[k].x, v[k].y, v[k].z); b.nor.push(nn[k].x, nn[k].y, nn[k].z); }
    }
  });

  // 2. materials: re-tint for a dark stage (original fur #1A1A1A vanishes on black)
  const palette = {};
  const furMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.82, metalness: 0.0, side: THREE.DoubleSide });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.55, metalness: 0.0, side: THREE.DoubleSide });
  const furC = new THREE.Color(fur), skinC = new THREE.Color(skin);
  const matFor = (mi) => (mats[mi].color.r < 0.15 ? furMat : skinMat);
  const debugCols = { torso: 0x6688cc, head: 0xffaa33, upperArmL: 0xff5577, foreArmL: 0xff99aa, upperArmR: 0x55dd88, foreArmR: 0xaaffcc,
    thighL: 0xcc66ff, shinL: 0xe0a8ff, thighR: 0x44cccc, shinR: 0xa0ffff };

  // 3. build hierarchy
  const bones = {};
  const make = (name) => {
    const pv = PIVOT[PART_PIVOT[name]];
    const grp = new THREE.Group(); grp.name = name;
    grp.userData.pivot = pv;
    bones[name] = grp;
    return grp;
  };
  const names = Object.keys(PART_PIVOT);
  names.forEach(make);
  names.forEach((name) => {
    const par = PARENT[name];
    const pv = PIVOT[PART_PIVOT[name]];
    if (par) { bones[par].add(bones[name]); bones[name].position.copy(pv).sub(PIVOT[PART_PIVOT[par]]); }
    else bones[name].position.copy(pv);
    // meshes for this part, geometry recentred on the pivot
    for (const [mi, b] of Object.entries(buckets[name] || {})) {
      const raw = new Float32Array(b.pos);
      for (let i = 0; i < raw.length; i += 3) { raw[i] -= pv.x; raw[i + 1] -= pv.y; raw[i + 2] -= pv.z; }
      let { P, I } = weld(raw);
      for (let s = 0; s < (debugColors ? 0 : SUBDIV); s++) ({ P, I } = loopSubdivide(P, I));
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setIndex(new THREE.BufferAttribute(I, 1));
      geo.computeVertexNormals();
      const pos = P, nor = geo.attributes.normal.array;
      if (!debugColors) geo.setAttribute('color', new THREE.BufferAttribute(mottle(pos, nor, matFor(+mi) === furMat ? furC : skinC, matFor(+mi) === furMat, pv, silverback && name === 'torso'), 3));
      const m = debugColors ? new THREE.MeshStandardMaterial({ color: debugCols[name], flatShading: true, roughness: 0.7 }) : matFor(+mi);
      const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = true;
      bones[name].add(mesh);
      if (!debugColors) bones[name].add(new THREE.Mesh(geo, OUTLINE)); // cel-shaded outline
    }
  });

  if (!debugColors) { // round caps over the joints hide the seams where rigid parts meet
    const cap = new THREE.MeshStandardMaterial({ color: furC.clone().multiplyScalar(0.92), roughness: 0.85, side: THREE.DoubleSide });
    // solid cores so a swung-away limb never shows the background through an open end
    const core = new THREE.MeshStandardMaterial({ color: furC.clone().multiplyScalar(0.8), roughness: 0.9 });
    const torsoCore = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), core); torsoCore.scale.set(2.55, 2.5, 4.9); torsoCore.position.set(0, 4.7 - PIVOT.hip.y, 0.4 - PIVOT.hip.z); torsoCore.castShadow = true; bones.torso.add(torsoCore);
    const chest = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), core); chest.scale.set(2.9, 2.2, 2.5); chest.position.set(0, 6.0 - PIVOT.hip.y, 3.2 - PIVOT.hip.z); bones.torso.add(chest);
    for (const n of ['upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'thighL', 'thighR', 'shinL', 'shinR']) {
      const len = n.startsWith('upper') ? 3.4 : n.startsWith('fore') ? 3.3 : n.startsWith('thigh') ? 1.8 : 1.5, w = n.includes('Arm') ? 1.0 : 1.15;
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(w, w * 0.9, len, 10), core); tube.position.y = -len / 2; bones[n].add(tube);
    }
    const covers = { upperArmL: 1.2, upperArmR: 1.2, foreArmL: 0.95, foreArmR: 0.95, thighL: 1.2, thighR: 1.2, shinL: 0.9, shinR: 0.9, head: 1.3 };
    for (const [n, rr] of Object.entries(covers)) { const s = new THREE.Mesh(new THREE.SphereGeometry(rr, 14, 10), cap); s.castShadow = true; bones[n].add(s); }
  }
  const root = new THREE.Group(); root.name = 'gorilla';
  root.add(bones.torso);
  return { root, bones, furMat, skinMat };
}
