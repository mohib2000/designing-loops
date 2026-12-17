import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { POSE, makeHuman, makeBananaBunch } from './characters.js';
import { baseStation } from './stations_core.js';
import { MAT, holoPanel, roundRect, rad, lerp, clamp01, ease, damp } from './common.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

function labelPanel(text, color, w = 1.2, h = 0.34) {
  return holoPanel(w, h, (c, pw, ph) => {
    c.fillStyle = 'rgba(6,12,22,0.84)'; roundRect(c, 3, 3, pw - 6, ph - 6, 18); c.fill();
    c.strokeStyle = color; c.lineWidth = 3; roundRect(c, 3, 3, pw - 6, ph - 6, 18); c.stroke();
    c.fillStyle = color; c.font = '600 34px Segoe UI, Arial'; c.textAlign = 'center'; c.fillText(text, pw / 2, ph / 2 + 12);
  });
}

function standingActor(hero, st, x = -0.7) { st.slot = { x, z: 0.2, yaw: Math.PI / 2 - 0.1 }; return hero; }

// ============================================================ TRIAGE
export function triageStation(assets, hero) {
  const st = baseStation('triage', 'Sorts the report', 'Is it a bug, a feature, or too vague? Unsafe or unclear requests stop here.');
  const g = st.group, dark = MAT.dark(), metal = MAT.metal();
  const gor = standingActor(hero, st, -1.3);
  const table = new THREE.Mesh(new RoundedBoxGeometry(3.0, 0.07, 1.0, 3, 0.03), metal); table.position.set(0.9, 0.9, 0.1); table.castShadow = table.receiveShadow = true; g.add(table);
  for (const sx of [-0.4, 2.2]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.88, 0.8), dark); leg.position.set(sx, 0.44, 0.1); g.add(leg); }
  const trays = [['BUG', 0x3ddc97, 0.1], ['FEATURE', 0x3aa0ff, 0.9], ['NEEDS HUMAN', 0xffc857, 1.75]].map(([label, col, x]) => {
    const tray = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.08, 0.5, 2, 0.02), dark); tray.position.set(x + 0.1, 0.97, 0.1); tray.castShadow = true; g.add(tray);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.4), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5, toneMapped: false })); glow.rotation.x = -Math.PI / 2; glow.position.set(x + 0.1, 1.016, 0.1); g.add(glow);
    const lab = labelPanel(label, '#' + new THREE.Color(col).getHexString(), 0.75, 0.2); lab.mesh.position.set(x + 0.1, 1.28, 0.15); g.add(lab.mesh);
    return { x: x + 0.1, glow };
  });
  // the incoming report card (a floating sheet) and a few flying cards
  const cards = [];
  for (let i = 0; i < 4; i++) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.2), new THREE.MeshBasicMaterial({ color: 0xe8eefc, toneMapped: false, side: THREE.DoubleSide })); g.add(m); cards.push(m);
  }
  const cls = () => { const s = (st.info.summary || '').toLowerCase(); return s.includes('feature') ? 1 : s.includes('human') || s.includes('vague') || s.includes('unsafe') ? 2 : 0; };
  st.views.main = { pos: V(4.5, 2.3, 8.8), look: V(0.9, 1.4, 0) };
  st.accentLight = V(1.0, 2.0, 1.5);
  st.update = (t, dt) => {
    st.stateT += dt;
    const run = st.state === 'running', done = st.state === 'passed' || st.state === 'failed';
    POSE.stand(gor, t, { headDown: 0.3 + (run ? Math.sin(t * 4) * 0.08 : 0), headYaw: run ? Math.sin(t * 1.3) * 0.25 : 0 });
    const flick = run ? Math.sin(t * 5) : 0;
    gor.B.upperArmR.rotation.set(1.05 + flick * 0.25, -0.35, 0); gor.B.foreArmR.rotation.set(0.5, 0, 0);
    gor.B.upperArmL.rotation.set(0.5, 0.2, 0);
    cards.forEach((c, i) => {
      if (run) {
        const u = ((t * 0.9 + i / cards.length) % 1), tx = trays[i % 3].x;
        c.visible = true; c.position.set(lerp(-0.4, tx, ease(u)), 1.3 + Math.sin(u * Math.PI) * 0.55, 0.12); c.rotation.set(-0.3 + u * 2, u * 3, 0);
      } else if (done && i === 0) { const tx = trays[st.info.tray ?? cls()].x; c.visible = true; c.position.set(tx, 1.03, 0.1); c.rotation.set(-Math.PI / 2, 0, 0.2); }
      else c.visible = false;
    });
    trays.forEach((tr, i) => { tr.glow.material.opacity = done && i === (st.info.tray ?? cls()) ? 0.95 : 0.4; });
  };
  return st;
}

// ============================================================ QA
export function qaStation(assets, hero) {
  const st = baseStation('qa', 'Writes a failing test', 'It proves the bug is real before anyone tries to fix it.');
  const g = st.group;
  const gor = standingActor(hero, st, -1.0);
  // flag pole + cloth
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.4, 10), MAT.metal()); pole.position.set(1.25, 1.2, 0.1); pole.castShadow = true; g.add(pole);
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.6, 14, 6), new THREE.MeshStandardMaterial({ color: 0xd4203a, emissive: 0xd4203a, emissiveIntensity: 0.3, side: THREE.DoubleSide, roughness: 0.6 }));
  cloth.position.set(1.72, 2.0, 0.1); g.add(cloth);
  const base0 = cloth.geometry.attributes.position.array.slice();
  const holo = holoPanel(2.0, 0.9, (c, w, h) => {
    const bad = st.state === 'passed';
    c.fillStyle = 'rgba(6,12,22,0.84)'; roundRect(c, 4, 4, w - 8, h - 8, 26); c.fill();
    c.strokeStyle = '#ff5d73'; c.lineWidth = 3; roundRect(c, 4, 4, w - 8, h - 8, 26); c.stroke();
    c.fillStyle = '#ff7b8e'; c.font = '600 36px Segoe UI, Arial'; c.fillText('NEW TEST', 34, 62);
    c.font = '28px Consolas, monospace'; c.fillStyle = bad ? '#ff8a8a' : '#7f8aa6';
    c.fillText(bad ? '✗ FAILS today — bug proven' : '… writing a test that must fail', 34, 125);
    c.fillStyle = '#9fb0d0'; c.font = '24px Segoe UI, Arial'; c.fillText('The fix is not allowed to change it.', 34, 172);
  });
  holo.mesh.position.set(0.4, 2.9, -0.2); g.add(holo.mesh);
  st.onState = () => holo.redraw();
  st.views.main = { pos: V(3.8, 2.3, 8.6), look: V(0.2, 1.4, 0) };
  st.accentLight = V(1.2, 2.2, 1.5);
  st.update = (t, dt) => {
    st.stateT += dt;
    const run = st.state === 'running', planted = st.state === 'passed';
    POSE.stand(gor, t, { headDown: 0.2, headYaw: 0.1 });
    const hammer = run ? Math.max(0, Math.sin(t * 6)) : 0;
    gor.B.upperArmR.rotation.set(1.2 + hammer * 0.9, -0.3, 0); gor.B.foreArmR.rotation.set(0.5 + hammer * 0.3, 0, 0);
    gor.B.upperArmL.rotation.set(0.5, 0.2, 0);
    const pos = cloth.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) { const x0 = base0[i * 3], w = (x0 + 0.475) / 0.95; pos.setZ(i, Math.sin(t * 5 + x0 * 6) * 0.07 * w); pos.setY(i, base0[i * 3 + 1] + Math.sin(t * 4 + x0 * 5) * 0.025 * w); }
    pos.needsUpdate = true; cloth.geometry.computeVertexNormals();
    pole.position.y = planted ? 1.2 : run ? 1.2 + Math.max(0, 0.25 - hammer * 0.05) : 1.45;
    cloth.position.y = pole.position.y + 0.8; cloth.visible = run || planted;
  };
  return st;
}

// ============================================================ PLANNING
export function planningStation(assets, hero) {
  const st = baseStation('planning', 'Plans the fix', 'It decides what to change, and just as important, what not to touch.');
  const g = st.group, metal = MAT.metal();
  const gor = standingActor(hero, st, -1.1);
  // whiteboard with blueprint that draws itself
  const bc = document.createElement('canvas'); bc.width = 640; bc.height = 400; const bx = bc.getContext('2d');
  const bTex = new THREE.CanvasTexture(bc); bTex.colorSpace = THREE.SRGBColorSpace;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.2), new THREE.MeshBasicMaterial({ map: bTex, toneMapped: false })); board.position.set(1.5, 1.7, -0.5); board.rotation.y = -0.5; g.add(board);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.3, 0.05), metal); frame.position.copy(board.position); frame.position.z -= 0.04; frame.rotation.copy(board.rotation); g.add(frame);
  let prog = 0;
  function drawBoard() {
    bx.fillStyle = '#0a111e'; bx.fillRect(0, 0, 640, 400);
    bx.strokeStyle = '#ffc857'; bx.lineWidth = 4; bx.font = '26px Consolas, monospace'; bx.fillStyle = '#ffc857';
    bx.fillText('PLAN', 24, 44);
    const steps = ['1  find the faulty function', '2  change only that function', '3  leave the tests alone'];
    steps.forEach((s, i) => { const n = Math.floor(clamp01((prog - i * 0.28) / 0.28) * s.length); bx.fillStyle = '#d7e4ff'; bx.fillText(s.slice(0, n), 24, 110 + i * 50); });
    bx.setLineDash([8, 6]); bx.strokeStyle = '#3d5a8a'; bx.strokeRect(24, 270, 250 * clamp01(prog), 90); bx.setLineDash([]);
    bTex.needsUpdate = true;
  }
  drawBoard();
  // thought bubble
  const bubble = new THREE.Group();
  for (const [x, y, r] of [[0, 0, 0.02], [0.1, 0.14, 0.05], [0.26, 0.32, 0.09]]) { const s = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 12), new THREE.MeshBasicMaterial({ color: 0xdfe9ff, toneMapped: false })); s.position.set(x, y, 0); bubble.add(s); }
  const cloudPanel = holoPanel(1.0, 0.62, (c, w, h) => {
    c.fillStyle = 'rgba(223,233,255,0.92)'; roundRect(c, 4, 4, w - 8, h - 8, 60); c.fill();
    c.strokeStyle = '#ffc857'; c.lineWidth = 5; c.setLineDash([14, 10]); c.beginPath(); c.moveTo(60, h - 90); c.lineTo(130, 90); c.lineTo(200, h - 90); c.lineTo(270, 100); c.stroke();
    c.setLineDash([]); c.fillStyle = '#ffc857'; [[60, h - 90], [130, 90], [200, h - 90], [270, 100]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 12, 0, 7); c.fill(); });
  });
  cloudPanel.mesh.position.set(0.55, 0.62, 0); bubble.add(cloudPanel.mesh); g.add(bubble);
  st.views.main = { pos: V(3.8, 2.3, 8.6), look: V(0.2, 1.4, 0) };
  st.accentLight = V(0.8, 2.4, 1.6);
  st.update = (t, dt) => {
    st.stateT += dt;
    const run = st.state === 'running', done = st.state === 'passed';
    prog = done ? 1 : run ? clamp01(prog + dt * 0.16) : prog; drawBoard();
    POSE.stand(gor, t, { headDown: 0.25 + Math.sin(t * 0.8) * 0.05, headYaw: 0.25 + Math.sin(t * 0.6) * 0.12 });
    // hand to chin
    gor.B.upperArmR.rotation.set(2.05, -0.55, 0); gor.B.foreArmR.rotation.set(1.9, 0, 0); gor.B.upperArmL.rotation.set(0.5, 0.2, 0);
    const head = new THREE.Vector3(); gor.B.head.getWorldPosition(head); g.worldToLocal(head);
    bubble.position.set(head.x + 0.3, head.y + 0.9 + Math.sin(t * 1.3) * 0.05, head.z); bubble.visible = run || done;
  };
  return st;
}

// ============================================================ DEPLOY (the reward: bananas and a happy dance)
export function deployStation(assets, hero) {
  const st = baseStation('deploy', 'Ships the fix', 'The change goes live. The gorilla gets its bananas.');
  const g = st.group;
  st.slot = { x: -0.9, z: 0.3, yaw: Math.PI / 2 - 0.15 };
  const gor = hero;
  const robot = makeHuman(assets, { height: 1.85 }); st.cast = [robot.actor];
  robot.actor.position.set(1.7, 0, -0.1); robot.actor.rotation.y = -0.2; g.add(robot.actor);
  const bananas = makeBananaBunch(1.5); g.add(bananas);
  // confetti of leaves and petals
  const N = 160, cp = new Float32Array(N * 3), cc = new Float32Array(N * 3), cs = new Float32Array(N);
  const pal = [0xffd93b, 0x7bd957, 0xff8fb1, 0xffffff, 0xffa24c].map((h) => new THREE.Color(h));
  for (let i = 0; i < N; i++) { cs[i] = Math.random() * 10; const col = pal[i % pal.length]; cc.set([col.r, col.g, col.b], i * 3); }
  const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.BufferAttribute(cp, 3)); cg.setAttribute('color', new THREE.BufferAttribute(cc, 3));
  const confetti = new THREE.Points(cg, new THREE.PointsMaterial({ size: 0.11, vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false })); confetti.frustumCulled = false; confetti.visible = false; g.add(confetti);
  const holo = holoPanel(3.0, 1.1, (c, w, h) => {
    const live = st.state === 'passed';
    if (!live) { c.fillStyle = 'rgba(6,12,22,0.84)'; roundRect(c, 3, 3, w - 6, h - 6, 24); c.fill(); c.strokeStyle = '#dfe9ff'; c.lineWidth = 3; roundRect(c, 3, 3, w - 6, h - 6, 24); c.stroke();
      c.fillStyle = '#dfe9ff'; c.font = '600 44px Segoe UI, Arial'; c.textAlign = 'center'; c.fillText('SHIPPING…', w / 2, h / 2 + 16); return; }
    c.textAlign = 'center'; c.lineJoin = 'round';
    const g2 = c.createLinearGradient(0, h * 0.15, 0, h * 0.7); g2.addColorStop(0, '#fff6a8'); g2.addColorStop(0.55, '#ffd23b'); g2.addColorStop(1, '#ff8a1f');
    c.font = 'italic 900 150px "Segoe UI Black", "Arial Black", Arial'; c.lineWidth = 22; c.strokeStyle = '#1b1030'; c.strokeText('FIX IS LIVE!', w / 2, h * 0.58); c.lineWidth = 8; c.strokeStyle = '#ffffff'; c.strokeText('FIX IS LIVE!', w / 2, h * 0.58);
    c.fillStyle = g2; c.fillText('FIX IS LIVE!', w / 2, h * 0.58);
    c.font = 'italic 800 44px "Segoe UI", Arial'; c.lineWidth = 9; c.strokeStyle = '#1b1030'; c.strokeText('LOOP COMPLETE', w / 2, h * 0.9); c.fillStyle = '#fff'; c.fillText('LOOP COMPLETE', w / 2, h * 0.9);
  }, { px: 300 });
  holo.mesh.position.set(0.4, 3.1, -0.4); holo.mesh.rotation.z = -0.05; g.add(holo.mesh);
  // victory FX: shockwave rings, a sky beam and a star burst
  const rings = [0, 1, 2].map(() => { const m = new THREE.Mesh(new THREE.RingGeometry(0.55, 0.7, 64), new THREE.MeshBasicMaterial({ color: 0xffe36b, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.rotation.x = -Math.PI / 2; m.position.set(-0.9, 0.08, 0.3); g.add(m); return m; });
  const bcv = document.createElement('canvas'); bcv.width = 8; bcv.height = 128; { const bx = bcv.getContext('2d'); const gr = bx.createLinearGradient(0, 128, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); bx.fillStyle = gr; bx.fillRect(0, 0, 8, 128); }
  const beamM = new THREE.MeshBasicMaterial({ color: 0xfff0a0, alphaMap: new THREE.CanvasTexture(bcv), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, 18, 24, 1, true), beamM); beam.position.set(-0.9, 9, 0.3); g.add(beam);
  const SN = 220, sp = new Float32Array(SN * 3), sv = new Float32Array(SN * 3);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ size: 0.16, color: 0xfff1a6, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); stars.frustumCulled = false; g.add(stars);
  let vt = -1;
  st.victoryStart = () => { vt = 0; for (let i = 0; i < SN; i++) { const a = Math.random() * 6.28, up = 1.5 + Math.random() * 4.5, sp0 = 1.5 + Math.random() * 3.5; sp.set([-0.9, 1.2, 0.3], i * 3); sv.set([Math.cos(a) * sp0, up, Math.sin(a) * sp0], i * 3); } st.victory?.(); };
  st.onState = (s) => { holo.redraw(); if (s === 'running') robot.play('wave'); if (s === 'passed') robot.play('thumbsup', { once: true, then: 'idle' }); if (s === 'idle') robot.play('idle'); };
  st.views.main = { pos: V(3.8, 2.3, 8.6), look: V(0.3, 1.35, 0) };
  st.accentLight = V(0.6, 2.4, 1.5);
  st.hero = { bounce: 0, yaw: 0 };
  const handPos = new THREE.Vector3(), start = new THREE.Vector3(1.15, 1.2, 0.1), hw = new THREE.Vector3();
  st.update = (t, dt) => {
    st.stateT += dt; robot.update(dt);
    const go = st.state === 'passed', run = st.state === 'running';
    const u = go ? st.stateT : 0;
    robot.handWorld(hw); g.worldToLocal(hw); start.copy(hw); start.y += 0.05;
    if (go && u > 2.2 && vt < 0) st.victoryStart();
    if (!go) { vt = -1; beamM.opacity = 0; stars.material.opacity = 0; rings.forEach((r) => (r.material.opacity = 0)); }
    if (vt >= 0) {
      vt += dt;
      rings.forEach((r, i) => { const q = (vt - i * 0.28) / 1.7; if (q > 0 && q < 1) { r.scale.setScalar(0.4 + q * 9); r.material.opacity = (1 - q) * 0.9; } else r.material.opacity = 0; });
      beamM.opacity = Math.max(0, Math.min(1, vt * 3)) * (vt < 4 ? 0.24 : Math.max(0, 0.24 - (vt - 4) * 0.12)) * (0.85 + 0.15 * Math.sin(vt * 9));
      const a = sg.attributes.position.array; for (let i = 0; i < SN; i++) { sv[i * 3 + 1] -= 6.5 * dt; a[i * 3] += sv[i * 3] * dt; a[i * 3 + 1] = Math.max(0.05, a[i * 3 + 1] + sv[i * 3 + 1] * dt); a[i * 3 + 2] += sv[i * 3 + 2] * dt; }
      sg.attributes.position.needsUpdate = true; stars.material.opacity = Math.max(0, 1 - vt / 3.5);
      const pop = Math.min(1, vt / 0.35); holo.mesh.scale.setScalar(0.3 + 0.7 * (1 - Math.pow(1 - pop, 3)) + Math.sin(Math.min(1, vt / 0.5) * Math.PI) * 0.18);
    } else holo.mesh.scale.setScalar(1);
    if (go && u > 2.2) {
      const d = POSE.dance(gor, t, Math.min(1, (u - 2.2) / 0.6)); st.hero.bounce = d.bounce; st.hero.yaw = d.yaw; st.hero.direct = true;
      confetti.visible = true;
      const a = cg.attributes.position.array;
      for (let i = 0; i < N; i++) { const f = ((t * 0.6 + cs[i]) % 3) / 3; a[i * 3] = -0.8 + Math.sin(cs[i] * 5 + t) * 1.8 + (i % 7) * 0.12; a[i * 3 + 1] = 4.2 - f * 4.1; a[i * 3 + 2] = Math.cos(cs[i] * 3 + t * 0.8) * 1.4; }
      cg.attributes.position.needsUpdate = true;
    } else {
      st.hero.bounce = 0; st.hero.yaw = 0; st.hero.direct = false; confetti.visible = false;
      POSE.stand(gor, t, { headDown: run ? -0.15 : 0.2, headYaw: 0.1 });
      gor.B.upperArmL.rotation.set(0.5, 0.2, 0); gor.B.upperArmR.rotation.set(run ? 1.3 + Math.sin(t * 5) * 0.1 : 0.5, -0.2, 0);
    }
    // bananas: held out by the human, handed over, then raised in the gorilla's hand
    if (go && u > 1.0) {
      gor.B.foreArmR.getWorldPosition(handPos); g.worldToLocal(handPos);
      const k = Math.min(1, (u - 1.0) / 1.0);
      const raise = u > 2.2 ? 0.55 + Math.sin(t * 6.2) * 0.08 : 0;
      bananas.position.set(lerp(start.x, handPos.x, k), lerp(start.y, handPos.y - 0.1, k) + raise, lerp(start.z, handPos.z, k));
      bananas.rotation.z = Math.sin(t * 6.2) * 0.2 * (u > 2.2 ? 1 : 0);
    } else { bananas.position.copy(start).y += Math.sin(t * 2.5) * 0.03; bananas.rotation.z = 0; }
    holo.mesh.position.y = 3.1 + Math.sin(t * 1.2) * 0.04;
  };
  return st;
}
