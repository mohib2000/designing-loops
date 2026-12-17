import * as THREE from 'three';

export const rad = (d) => (d * Math.PI) / 180;
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const damp = (cur, target, rate, dt) => cur + (target - cur) * (1 - Math.exp(-rate * dt));

export const ACCENT = {
  triage: 0xb07cff, qa: 0xff5d73, planning: 0xffc857, coding: 0x3aa0ff,
  verify: 0x3ddc97, approve: 0xff9f43, deploy: 0xdfe9ff,
};

// glowing text/graphics panel: draw(ctx, w, h) paints a canvas; call panel.redraw() to refresh
export function holoPanel(wUnits, hUnits, draw, { px = 300, opacity = 1 } = {}) {
  const c = document.createElement('canvas');
  c.width = Math.round(wUnits * px); c.height = Math.round(hUnits * px);
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wUnits, hUnits), mat);
  const panel = { mesh, mat, canvas: c, ctx, redraw() { ctx.clearRect(0, 0, c.width, c.height); draw(ctx, c.width, c.height); tex.needsUpdate = true; } };
  panel.redraw();
  return panel;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

export const css = (hex) => '#' + new THREE.Color(hex).getHexString();

export const MAT = {
  dark: () => new THREE.MeshStandardMaterial({ color: 0x151a26, roughness: 0.45, metalness: 0.6 }),
  metal: () => new THREE.MeshStandardMaterial({ color: 0x2a3142, roughness: 0.3, metalness: 0.9 }),
  glow: (hex) => new THREE.MeshBasicMaterial({ color: hex, toneMapped: false }),
};

export function ringAt(r0, r1, hex, opacity = 1) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 128), new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity, toneMapped: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.004; return m;
}

// a worn stone-and-dirt platform for each station, with a thin glowing accent ring (tech in the jungle)
export function stationPad(accent, radius = 3.4) {
  const g = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(radius, 64), new THREE.MeshStandardMaterial({ color: 0x7d6c54, roughness: 1, metalness: 0 }));
  disc.rotation.x = -Math.PI / 2; disc.position.y = 0.025; disc.receiveShadow = true; g.add(disc);
  const edge = new THREE.Mesh(new THREE.RingGeometry(radius - 0.12, radius, 64), new THREE.MeshStandardMaterial({ color: 0x5f5444, roughness: 1 }));
  edge.rotation.x = -Math.PI / 2; edge.position.y = 0.03; g.add(edge);
  const ring = ringAt(radius - 0.3, radius - 0.26, accent, 1); ring.position.y = 0.04; g.add(ring);
  return g;
}

// toon outline: an inverted hull pushed out along the normals (works for plain meshes)
export function outlineMaterial(thick) {
  const m = new THREE.MeshBasicMaterial({ color: 0x0b0b10, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => { sh.vertexShader = sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>\n transformed += normalize(normal) * ${thick.toFixed(5)};`); };
  return m;
}

// a carved wooden arrow signpost per stage; the gem in an iron lantern shows the stage state, with a loot-beam like Fortnite
const GEM = { idle: [0x66756c, 0.0], active: [null, 1.8], passed: [0x3ddc97, 1.3], failed: [0xff6b6b, 1.5] };
export function makeSign(num, label, accent, gemCount = 1, sub = '') {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.95, flatShading: true });
  const stone = new THREE.MeshStandardMaterial({ color: 0x8c8f88, roughness: 1, flatShading: true });
  // little cairn at the foot
  for (const [x, z, s, y] of [[0, 0, 0.3, 0.1], [0.22, 0.08, 0.2, 0.08], [-0.2, 0.1, 0.18, 0.07], [0.02, -0.15, 0.16, 0.06]]) { const r = new THREE.Mesh(new THREE.DodecahedronGeometry(s, 0), stone); r.position.set(x, y, z); r.scale.y = 0.55; r.castShadow = true; g.add(r); }
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.085, 1.85, 7), wood); post.position.y = 0.95; post.castShadow = true; g.add(post);
  // arrow-shaped plank with carved lettering
  const c = document.createElement('canvas'); c.width = 656; c.height = 208; const x = c.getContext('2d');
  const grad = x.createLinearGradient(0, 0, 0, 208); grad.addColorStop(0, '#9a6e3e'); grad.addColorStop(1, '#704c28'); x.fillStyle = grad; x.fillRect(0, 0, 656, 208);
  for (let i = 0; i < 70; i++) { x.fillStyle = 'rgba(40,24,10,0.16)'; x.fillRect(0, i * 3 + Math.random() * 2, 656, 1); }
  x.fillStyle = css(accent); x.beginPath(); x.arc(78, 104, 46, 0, 7); x.fill();
  x.fillStyle = '#fff8e6'; x.font = '800 52px "Segoe UI", Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(num, 78, 106);
  x.textAlign = 'left'; x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 6; x.shadowOffsetY = 3;
  x.fillStyle = '#fff3d6'; x.font = 'italic 800 64px "Segoe UI", Arial'; x.fillText(label, 150, sub ? 80 : 106);
  if (sub) { x.shadowBlur = 3; x.font = '600 34px "Segoe UI", Arial'; x.fillStyle = '#f0d9a8'; x.fillText(sub, 152, 144); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.repeat.set(1 / 1.64, 1 / 0.52); tex.offset.set(0.78 / 1.64, 0.26 / 0.52);
  const shape = new THREE.Shape(); shape.moveTo(-0.78, -0.26); shape.lineTo(0.5, -0.26); shape.lineTo(0.86, 0); shape.lineTo(0.5, 0.26); shape.lineTo(-0.78, 0.26); shape.closePath();
  const eg = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2 });
  const plank = new THREE.Mesh(eg, [new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85 }), wood]); plank.position.set(0, 1.55, -0.035); plank.castShadow = true; g.add(plank);
  // rope lashing + vines + flowers
  const rope = new THREE.MeshStandardMaterial({ color: 0xcdb27a, roughness: 1 });
  for (const yy of [1.4, 1.7]) { const r = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.017, 6, 14), rope); r.position.y = yy; r.rotation.x = Math.PI / 2; g.add(r); }
  const leafM = new THREE.MeshStandardMaterial({ color: 0x3f9a46, roughness: 0.9, flatShading: true });
  for (let i = 0; i < 9; i++) { const l = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07 + (i % 3) * 0.02, 0), leafM); l.position.set(-0.1 + Math.sin(i * 1.7) * 0.09, 0.25 + i * 0.16, 0.08 * Math.cos(i * 2.1)); l.scale.y = 0.6; g.add(l); }
  for (const [fx, fy, col] of [[0.14, 0.5, 0xff8fb1], [-0.12, 0.95, 0xffd93b], [0.12, 1.25, 0xffffff]]) { const f = new THREE.Mesh(new THREE.IcosahedronGeometry(0.05, 0), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.25, flatShading: true })); f.position.set(fx, fy, 0.1); g.add(f); }
  // iron lantern around the gem(s)
  const iron = new THREE.LineBasicMaterial({ color: 0x23262b });
  const gems = [], beams = [];
  const bc = document.createElement('canvas'); bc.width = 8; bc.height = 128; const bx = bc.getContext('2d');
  { const gr = bx.createLinearGradient(0, 128, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); bx.fillStyle = gr; bx.fillRect(0, 0, 8, 128); }
  const beamTex = new THREE.CanvasTexture(bc);
  for (let i = 0; i < gemCount; i++) {
    const gx = gemCount === 1 ? 0 : (i - 0.5) * 0.5;
    const m = new THREE.MeshStandardMaterial({ color: 0x66756c, emissive: 0x000000, emissiveIntensity: 0, roughness: 0.2, metalness: 0.1, flatShading: true });
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), m); gem.position.set(gx, 2.12, 0); gem.scale.y = 1.35; gem.castShadow = true; g.add(gem);
    const cage = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.OctahedronGeometry(0.21, 0)), iron); cage.position.set(gx, 2.12, 0); cage.scale.y = 1.35; g.add(cage);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.012, 6, 10), iron.color && new THREE.MeshStandardMaterial({ color: 0x23262b, metalness: 0.8, roughness: 0.4 })); hook.position.set(gx, 2.38, 0); g.add(hook);
    const bm = new THREE.MeshBasicMaterial({ color: 0xffffff, alphaMap: beamTex, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.34, 7, 16, 1, true), bm); beam.position.set(gx, 2.12 + 3.5, 0); g.add(beam);
    gems.push({ mesh: gem, mat: m, state: 'idle' }); beams.push(bm);
  }
  const accentC = new THREE.Color(accent);
  return {
    group: g, gems,
    setGem(i, state) { if (gems[i]) gems[i].state = state; },
    reset() { gems.forEach((q) => (q.state = 'idle')); },
    update(t) {
      gems.forEach((q, i) => {
        const [col, inten] = GEM[q.state] || GEM.idle; const c2 = col == null ? accentC : new THREE.Color(col);
        const pulse = q.state === 'active' ? 0.75 + 0.45 * Math.sin(t * 5 + i) : 1;
        q.mat.color.copy(c2); q.mat.emissive.copy(c2); q.mat.emissiveIntensity = inten * pulse;
        q.mesh.rotation.y = t * (q.state === 'active' ? 2.2 : 0.6) + i; q.mesh.position.y = 2.12 + (q.state === 'active' ? Math.sin(t * 3 + i) * 0.04 : 0);
        beams[i].color.copy(c2); beams[i].opacity = q.state === 'active' ? 0.55 + 0.2 * Math.sin(t * 4) : q.state === 'idle' ? 0 : 0.32;
      });
    },
  };
}
