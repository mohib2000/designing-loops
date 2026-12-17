import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeGorilla, setHip, ground, POSE, addHardHat, addMagnifier, makeHuman } from './characters.js';
import { ACCENT, MAT, holoPanel, roundRect, css, stationPad, ringAt, rad, lerp, clamp01, ease, damp, makeSign } from './common.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

export function baseStation(id, title, caption) {
  const group = new THREE.Group(); group.name = id;
  const accent = ACCENT[id] ?? 0x3aa0ff;
  group.add(stationPad(accent));
  const NAMES = { triage: ['01', 'TRIAGE'], qa: ['02', 'QA'], planning: ['03', 'PLANNING'], coding: ['04', 'CODING'], verify: ['05', 'VERIFY'], approve: ['06', 'HUMAN'], deploy: ['07', 'DEPLOY'] };
  const [num, nm] = NAMES[id] || ['', id.toUpperCase()];
  const sign = makeSign(num, nm, accent, id === 'verify' ? 2 : 1, id === 'verify' ? 'tests + hidden' : '');
  sign.group.position.set(-1.45, 0, 3.0); sign.group.rotation.y = 0.6; group.add(sign.group); // lower-left foreground: in front of every character, so never hidden
  const st = {
    id, title, caption, accent, group, sign, state: 'idle', info: {}, stateT: 0, active: false,
    views: { main: { pos: V(3.1, 2.0, 6.5), look: V(0.1, 1.2, 0) } },
    accentLight: V(1.3, 1.5, 0.5),
    update() {},
    setState(s, info = {}) { this.state = s; this.info = info; this.stateT = 0; this.onState?.(s, info); },
  };
  return st;
}

// ============================================================ CODING
export function codingStation(assets, hero) {
  const st = baseStation('coding', 'Writes the fix', 'Edits the app until the failing test goes green. Up to three attempts.');
  const g = st.group;
  const dark = MAT.dark(), metal = MAT.metal();

  const top = new THREE.Mesh(new RoundedBoxGeometry(2.9, 0.07, 1.35, 3, 0.03), metal); top.position.set(0.9, 0.92, 0); top.castShadow = top.receiveShadow = true; g.add(top);
  for (const sz of [-0.55, 0.55]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.9, 0.9), dark); leg.position.set(2.2, 0.45, sz * 0.6); leg.castShadow = true; g.add(leg); }
  const edge = new THREE.Mesh(new THREE.BoxGeometry(2.9, 0.012, 0.012), MAT.glow(st.accent)); edge.position.set(0.9, 0.9, 0.68); g.add(edge);

  // monitor with scrolling code
  const sc = document.createElement('canvas'); sc.width = 768; sc.height = 480; const sx = sc.getContext('2d');
  const screenTex = new THREE.CanvasTexture(sc); screenTex.colorSpace = THREE.SRGBColorSpace; screenTex.anisotropy = 8;
  const LINES = [['fn', 'run_stage(case, stage) {'], ['k', '  let result = agent.run(prompt);'], ['c', '  // only touch allowed files'], ['k', '  if (!within_scope(result)) revert();'],
    ['k', '  const ok = verify(test_suite);'], ['v', '  if (ok) return pass(result);'], ['k', '  attempt += 1;'], ['k', '  if (attempt > 3) escalate();'], ['fn', '  return retry(stage);'], ['p', '}'],
    ['fn', 'verify(test_suite) {'], ['k', '  const run = pytest(suite);'], ['v', '  return run.failed === 0;'], ['p', '}']];
  const COL = { fn: '#7fd0ff', k: '#d7e4ff', c: '#5f7399', v: '#8dffb0', p: '#9fb0d0' };
  let scrollT = 0;
  function drawScreen(t) {
    const run = st.state === 'running', fail = st.state === 'failed', ok = st.state === 'passed';
    sx.fillStyle = '#050a14'; sx.fillRect(0, 0, 768, 480);
    sx.fillStyle = '#0c1424'; sx.fillRect(0, 0, 768, 36);
    ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => { sx.fillStyle = c; sx.beginPath(); sx.arc(22 + i * 22, 18, 6, 0, 7); sx.fill(); });
    sx.fillStyle = '#7fa6ff'; sx.font = '16px Consolas, monospace';
    sx.fillText(`coding agent — attempt ${st.info.attempt || 1} of 3`, 110, 23);
    sx.font = '22px Consolas, monospace';
    if (ok || fail) {
      sx.fillStyle = ok ? '#8dffb0' : '#ff8a8a'; sx.font = '34px Consolas, monospace';
      sx.fillText(ok ? '✓ patch ready' : '✗ attempt failed', 60, 200);
      sx.font = '20px Consolas, monospace'; sx.fillStyle = '#9fb0d0';
      sx.fillText(ok ? 'handing the result to verify…' : 'the test suite will say why', 60, 250);
    } else {
      const off = run ? (scrollT * 26) % (LINES.length * 30) : 0;
      sx.save(); sx.beginPath(); sx.rect(0, 40, 768, 440); sx.clip();
      for (let r = 0; r < 18; r++) {
        const li = (Math.floor(off / 30) + r) % LINES.length, y = 70 + r * 30 - (off % 30);
        const [k, txt] = LINES[li];
        sx.fillStyle = '#1b2a44'; sx.fillText(String((Math.floor(off / 30) + r) % 99 + 1).padStart(2, ' '), 14, y);
        sx.fillStyle = run ? COL[k] : '#2a3b5c'; sx.fillText(txt, 56, y);
      }
      sx.restore();
      if (Math.floor(t * 2) % 2 === 0) { sx.fillStyle = '#7fd0ff'; sx.fillRect(56 + 14 * 12, 440, 12, 3); }
    }
    screenTex.needsUpdate = true;
  }
  drawScreen(0);
  const mon = new THREE.Group(); mon.position.set(1.85, 0.96, 0); mon.rotation.y = -0.95; g.add(mon);
  const bezel = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.9, 0.05, 3, 0.02), dark); bezel.position.set(0, 0.62, 0); bezel.castShadow = true; mon.add(bezel);
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 0.82), new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false, color: new THREE.Color(1.25, 1.25, 1.25) }));
  screen.position.set(0, 0.62, 0.028); mon.add(screen);
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.22, 0.05), metal); stand.position.set(0, 0.11, -0.01); mon.add(stand);
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.3), metal); foot.position.set(0, 0.01, 0.03); mon.add(foot);

  // keyboard
  const kc = document.createElement('canvas'); kc.width = 512; kc.height = 160; const kx = kc.getContext('2d');
  const keyTex = new THREE.CanvasTexture(kc); keyTex.colorSpace = THREE.SRGBColorSpace;
  const hot = new Set();
  function drawKeys() {
    kx.fillStyle = '#05070c'; kx.fillRect(0, 0, 512, 160);
    for (let r = 0; r < 4; r++) for (let c = 0; c < 14; c++) { kx.fillStyle = hot.has(r * 14 + c) ? '#9fe0ff' : '#16304f'; kx.fillRect(10 + c * 35.5, 12 + r * 36, 30, 28); }
    keyTex.needsUpdate = true;
  }
  drawKeys();
  const kb = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.03, 0.62, 2, 0.012), new THREE.MeshStandardMaterial({ color: 0x0b0f18, roughness: 0.5, metalness: 0.6, emissive: 0xffffff, emissiveMap: keyTex, emissiveIntensity: 1.1 }));
  kb.position.set(0.12, 0.965, 0); kb.rotation.y = Math.PI / 2; kb.castShadow = true; g.add(kb);

  // stool + gorilla
  const stool = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.46, 0.5, 40), dark); stool.position.set(-0.85, 0.26, 0); stool.castShadow = stool.receiveShadow = true; g.add(stool);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.008, 8, 80), MAT.glow(st.accent)); rim.rotation.x = Math.PI / 2; rim.position.set(-0.85, 0.5, 0); g.add(rim);
  const gor = hero; st.slot = { x: -0.85, z: 0, yaw: Math.PI / 2, hipY: 0.72 };

  st.views.main = { pos: V(3.6, 2.2, 8.6), look: V(0.0, 1.2, 0) };
  st.accentLight = V(1.3, 1.5, 0);
  let lastTap = -1, headShake = 0;
  st.update = (t, dt) => {
    st.stateT += dt;
    const run = st.state === 'running';
    if (run) scrollT += dt;
    POSE.sit(gor, t, { typing: run });
    if (st.state === 'failed') { headShake = Math.sin(st.stateT * 9) * 0.25 * clamp01(1 - st.stateT / 1.5); gor.B.head.rotation.y += headShake; }
    if (st.state === 'passed') { gor.B.head.rotation.x -= 0.08 * Math.sin(clamp01(st.stateT / 0.5) * Math.PI); }
    if (run && Math.floor(t * 11) !== lastTap) { lastTap = Math.floor(t * 11); hot.clear(); for (let i = 0; i < 3; i++) hot.add(Math.floor(Math.random() * 56)); drawKeys(); }
    if (!run && hot.size) { hot.clear(); drawKeys(); }
    drawScreen(t);
  };
  return st;
}

// ============================================================ VERIFY (+ hidden check vault)
export function verifyStation(assets, hero) {
  const st = baseStation('verify', 'Checks the work', 'A plain script runs every test. No AI opinion, just pass or fail.');
  const g = st.group;
  const dark = MAT.dark(), metal = MAT.metal();

  // table + laptop
  const table = new THREE.Mesh(new RoundedBoxGeometry(2.6, 0.07, 0.95, 3, 0.03), metal); table.position.set(0.5, 0.88, 0.1); table.castShadow = table.receiveShadow = true; g.add(table);
  for (const sx of [-0.5, 1.5]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.86, 0.7), dark); leg.position.set(sx, 0.43, 0.1); leg.castShadow = true; g.add(leg); }
  const lt = new THREE.Group(); lt.position.set(0.4, 0.92, 0.12); lt.rotation.y = 0.58; g.add(lt);
  const lbase = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.025, 0.42, 2, 0.01), dark); lbase.position.y = 0.012; lt.add(lbase);
  const lc = document.createElement('canvas'); lc.width = 512; lc.height = 320; const lx = lc.getContext('2d');
  const lTex = new THREE.CanvasTexture(lc); lTex.colorSpace = THREE.SRGBColorSpace;
  const lid = new THREE.Group(); lid.position.set(0, 0.02, -0.2); lid.rotation.x = -0.28; lt.add(lid);
  const lidBody = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.4, 0.02, 2, 0.008), dark); lidBody.position.y = 0.2; lid.add(lidBody);
  const lscreen = new THREE.Mesh(new THREE.PlaneGeometry(0.57, 0.35), new THREE.MeshBasicMaterial({ map: lTex, toneMapped: false })); lscreen.position.set(0, 0.2, 0.012); lid.add(lscreen);

  // hologram: test results
  const TESTS = ['test_cart_add', 'test_cart_total', 'test_remove_item', 'test_coupon', 'test_checkout', 'test_products', 'test_empty_cart', 'test_urdu_toggle', 'test_prices'];
  let shown = 0;
  const holo = holoPanel(2.0, 1.15, (c, w, h) => {
    const mode = st.info.mode, ok = st.state === 'passed', bad = st.state === 'failed';
    const col = ok ? '#3ddc97' : bad ? '#ff6b6b' : '#7fd0ff';
    c.fillStyle = 'rgba(6,12,22,0.84)'; roundRect(c, 4, 4, w - 8, h - 8, 26); c.fill();
    c.strokeStyle = col; c.lineWidth = 3; roundRect(c, 4, 4, w - 8, h - 8, 26); c.stroke();
    c.fillStyle = col; c.font = '600 34px Segoe UI, Arial'; c.fillText(mode === 'vault' ? 'HIDDEN ACCEPTANCE TEST' : 'TEST SUITE', 34, 62);
    c.font = '26px Consolas, monospace';
    if (mode === 'vault') {
      c.fillStyle = '#cfd9ee'; c.font = '28px Segoe UI, Arial';
      c.fillText('A test the agents never saw.', 34, 130);
      c.fillStyle = ok ? '#3ddc97' : bad ? '#ff6b6b' : '#ffd166'; c.font = '600 44px Segoe UI, Arial';
      c.fillText(ok ? 'CONFIRMED' : bad ? 'NOT CONFIRMED' : 'OPENING THE VAULT…', 34, 230);
    } else {
      for (let i = 0; i < TESTS.length; i++) {
        const y = 108 + i * 38, done = i < shown, isBad = bad && i === 3;
        c.fillStyle = done ? (isBad ? '#ff6b6b' : '#3ddc97') : '#34445f';
        c.fillText((done ? (isBad ? '✗ ' : '✓ ') : '· ') + TESTS[i], 34, y);
      }
      c.fillStyle = col; c.font = '600 30px Segoe UI, Arial';
      c.fillText(ok ? 'ALL PASS' : bad ? '1 FAILED' : 'RUNNING…', w - 250, 62);
    }
  });
  holo.mesh.position.set(0.5, 2.75, -0.35); g.add(holo.mesh);
  function drawLaptop() {
    const ok = st.state === 'passed', bad = st.state === 'failed';
    lx.fillStyle = '#04110c'; lx.fillRect(0, 0, 512, 320);
    lx.font = '24px Consolas, monospace';
    for (let i = 0; i < 9; i++) { lx.fillStyle = i < shown ? (bad && i === 3 ? '#ff6b6b' : '#3ddc97') : '#143324'; lx.fillText((i < shown ? (bad && i === 3 ? '✗ ' : '✓ ') : '· ') + TESTS[i], 24, 40 + i * 32); }
    lTex.needsUpdate = true;
  }
  drawLaptop();

  // vault (the hidden check, always visible behind the table)
  const vault = new THREE.Group(); vault.position.set(1.9, 1.5, -2.2); g.add(vault);
  const slab = new THREE.Mesh(new RoundedBoxGeometry(3.1, 3.1, 0.5, 3, 0.06), dark); slab.castShadow = slab.receiveShadow = true; vault.add(slab);
  const inner = new THREE.Mesh(new THREE.CircleGeometry(1.05, 40), new THREE.MeshBasicMaterial({ color: 0x1b2a22, toneMapped: false })); inner.position.z = 0.26; vault.add(inner);
  const doorPivot = new THREE.Group(); doorPivot.position.set(-1.12, 0, 0.3); vault.add(doorPivot);
  const door = new THREE.Group(); door.position.x = 1.12; doorPivot.add(door);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.22, 48), metal); disc.rotation.x = Math.PI / 2; door.add(disc);
  const doorRing = new THREE.Mesh(new THREE.TorusGeometry(0.92, 0.04, 8, 60), MAT.glow(st.accent)); doorRing.position.z = 0.12; door.add(doorRing);
  const wheel = new THREE.Group(); wheel.position.z = 0.2; door.add(wheel);
  wheel.add(new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.05, 8, 30), metal));
  for (let i = 0; i < 4; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.06, 0.06), metal); sp.rotation.z = (i * Math.PI) / 4; wheel.add(sp); }
  const lockLight = new THREE.Mesh(new THREE.SphereGeometry(0.07, 12, 12), new THREE.MeshBasicMaterial({ color: 0xffd166, toneMapped: false })); lockLight.position.set(0, 0.6, 0.15); door.add(lockLight);
  const vaultGlow = new THREE.PointLight(0x3ddc97, 0, 5, 2); vaultGlow.position.set(0, 0, 1.0); vault.add(vaultGlow);

  // characters
  const sup = makeGorilla(assets, { scale: 0.23, silverback: true }); sup.actor.rotation.y = -Math.PI / 2; g.add(sup.actor);
  addHardHat(sup); addMagnifier(sup, 'R');
  const wrk = hero; st.slot = { x: -1.55, z: 0.35, yaw: Math.PI / 2 - 0.15 };
  POSE.stand(sup, 0, { lean: 0.15, headDown: 0.5 }); setHip(sup, V(2.15, 0, -0.1)); ground(sup, 0);
  const supBaseX = sup.actor.position.x, supBaseZ = sup.actor.position.z;

  st.views.main = { pos: V(4.0, 2.3, 8.2), look: V(0.4, 1.5, -0.3) };
  st.views.vault = { pos: V(3.4, 2.3, 7.4), look: V(0.7, 1.55, -0.8) };
  st.accentLight = V(0.8, 2.2, 1.6);
  let lastShown = -1, supYaw = -Math.PI / 2, doorOpen = 0, wheelSpin = 0;
  st.onState = (s) => { if (s === 'running') shown = 0; if (s === 'passed' && st.info.mode !== 'vault') shown = TESTS.length; holo.redraw(); drawLaptop(); };
  st.update = (t, dt) => {
    st.stateT += dt;
    const vaultMode = st.info.mode === 'vault', run = st.state === 'running', ok = st.state === 'passed', bad = st.state === 'failed';
    // progressive test ticks
    if (!vaultMode && run) { const n = Math.min(TESTS.length, Math.floor(st.stateT * 2.2)); if (n !== shown) { shown = n; } }
    if (shown !== lastShown) { lastShown = shown; holo.redraw(); drawLaptop(); }
    holo.mesh.position.y = 2.75 + Math.sin(t * 1.2) * 0.04;
    // supervisor turns toward the vault when it is the active job
    const targetYaw = vaultMode ? Math.PI * 0.96 : -Math.PI / 2;
    supYaw = damp(supYaw, targetYaw, 3.0, dt); sup.actor.rotation.y = supYaw;
    const tx = vaultMode ? 0.7 : supBaseX, tz = vaultMode ? -0.2 : supBaseZ;
    sup.actor.position.x = damp(sup.actor.position.x, tx, 2.2, dt); sup.actor.position.z = damp(sup.actor.position.z, tz, 2.2, dt);
    // supervisor pose
    POSE.stand(sup, t, { lean: vaultMode ? 0.05 : 0.2, headDown: vaultMode ? 0.15 : 0.55, headYaw: bad ? Math.sin(st.stateT * 9) * 0.35 * clamp01(1 - st.stateT / 1.6) : 0, breathe: 1.5 });
    const sweep = run && !vaultMode ? Math.sin(t * 2.4) : 0;
    sup.B.upperArmR.rotation.set(1.05 + sweep * 0.12, -0.25 + sweep * 0.3, 0); sup.B.foreArmR.rotation.set(0.65, 0, 0);
    sup.B.upperArmL.rotation.set(0.9, 0.2, 0); sup.B.foreArmL.rotation.set(0.5, 0, 0);
    if (ok) { const s = Math.sin(clamp01((st.stateT - 0.4) / 0.9) * Math.PI * 3); sup.B.upperArmR.rotation.x = 0.7 + Math.abs(s) * 0.5; }
    // worker: nervous fidget, slumps on failure
    POSE.stand(wrk, t, { headDown: bad ? 0.75 : 0.3 + Math.sin(t * 1.3) * 0.05, headYaw: 0.1 });
    wrk.B.upperArmL.rotation.set(0.3, 0.2, 0); wrk.B.upperArmR.rotation.set(0.3, -0.2, 0);
    if (ok) wrk.B.upperArmR.rotation.x = 0.3 + Math.max(0, Math.sin((st.stateT - 0.8) * 4)) * 0.8;
    // vault
    const wantOpen = vaultMode && ok ? 1 : vaultMode && run ? 0.12 : 0;
    doorOpen = damp(doorOpen, wantOpen, 2.2, dt);
    doorPivot.rotation.y = -doorOpen * 1.9;
    if (vaultMode && run) wheelSpin += dt * 2; wheel.rotation.z = wheelSpin;
    const lockCol = vaultMode && ok ? 0x3ddc97 : vaultMode && bad ? 0xff6b6b : 0xffd166;
    lockLight.material.color.setHex(lockCol); inner.material.color.setHex(vaultMode && ok ? 0x2ee59d : vaultMode && bad ? 0x6b1f1f : 0x1b2a22);
    vaultGlow.intensity = vaultMode && ok ? 6 : 0;
  };
  return st;
}

// ============================================================ APPROVE (robot human)
export function approveStation(assets, hero) {
  const st = baseStation('approve', 'A human decides', 'Nothing ships until a person says yes. Approval can sit anywhere in your loop.');
  const g = st.group;
  const dark = MAT.dark(), metal = MAT.metal();

  const podium = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.95, 0.6, 3, 0.04), dark); podium.position.set(0.55, 0.475, 0.1); podium.castShadow = podium.receiveShadow = true; g.add(podium);
  const padTop = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.42), new THREE.MeshBasicMaterial({ color: st.accent, toneMapped: false })); padTop.rotation.x = -Math.PI / 2; padTop.position.set(0.55, 0.955, 0.1); g.add(padTop);

  const robot = makeHuman(assets, { height: 1.85 }); st.cast = [robot.actor];
  robot.actor.position.set(1.9, 0, -0.5); robot.actor.rotation.y = -0.2; g.add(robot.actor);

  const wrk = hero; st.slot = { x: -1.35, z: 0.35, yaw: Math.PI / 2 - 0.2 };
  // the laptop it carries
  const laptop = new THREE.Group();
  const lb = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.03, 0.42, 2, 0.01), dark); laptop.add(lb);
  const lidG = new THREE.Group(); lidG.position.set(0, 0.015, -0.21); lidG.rotation.x = -0.35; laptop.add(lidG);
  const lidM = new THREE.Mesh(new RoundedBoxGeometry(0.6, 0.4, 0.02, 2, 0.008), dark); lidM.position.y = 0.2; lidG.add(lidM);
  const lscr = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.35), new THREE.MeshBasicMaterial({ color: 0x2ee59d, toneMapped: false })); lscr.position.set(0, 0.2, 0.012); lidG.add(lscr);
  laptop.position.set(0, 1.45, 0.6); laptop.rotation.y = Math.PI;
  st.activate = () => wrk.actor.add(laptop); st.deactivate = () => laptop.removeFromParent();

  // the hologram shows the REAL diff from the approve event; demo mode shows neutral placeholder lines
  const realDiff = () => {
    const d = st.info && st.info.diff;
    if (!d) return [['-', 'old line of code'], ['+', 'new line of code'], [' ', '(demo mode: no real diff)']];
    const out = [];
    for (const ln of String(d).split('\n')) {
      if (/^(\+\+\+|---|diff |index |@@)/.test(ln)) continue;
      if (ln[0] === '+' || ln[0] === '-') out.push([ln[0], ln.slice(1).trim().slice(0, 44)]);
      if (out.length >= 5) break;
    }
    return out.length ? out : [[' ', '(no changed lines)']];
  };
  const holo = holoPanel(2.2, 1.2, (c, w, h) => {
    const s = st.state;
    const col = s === 'passed' ? '#3ddc97' : s === 'rejected' ? '#ff6b6b' : s === 'needs_human' ? '#ffc857' : '#ff9f43';
    const head = s === 'passed' ? 'APPROVED' : s === 'rejected' ? 'REJECTED' : s === 'needs_human' ? 'NEEDS A HUMAN' : 'AWAITING APPROVAL';
    c.fillStyle = 'rgba(6,12,22,0.84)'; roundRect(c, 4, 4, w - 8, h - 8, 26); c.fill();
    c.strokeStyle = col; c.lineWidth = 3; roundRect(c, 4, 4, w - 8, h - 8, 26); c.stroke();
    c.fillStyle = col; c.font = '600 40px Segoe UI, Arial'; c.fillText(head, 34, 66);
    c.font = '24px Consolas, monospace';
    if (s === 'needs_human') { c.fillStyle = '#cfd9ee'; c.font = '28px Segoe UI, Arial'; c.fillText('The loop stopped on purpose.', 34, 130); c.fillText('Judgement is a human job.', 34, 172); }
    else realDiff().forEach(([k, txt], i) => { c.fillStyle = k === '+' ? '#3ddc97' : k === '-' ? '#ff6b6b' : '#7f8aa6'; c.fillText(`${k} ${txt}`, 34, 120 + i * 40); });
  });
  holo.mesh.position.set(0.5, 2.7, -0.3); g.add(holo.mesh);

  st.views.main = { pos: V(4.2, 2.3, 8.4), look: V(0.2, 1.15, -0.1) };
  st.accentLight = V(0.6, 2.0, 1.5);
  let walkX = -4.4, enterT = 0;
  const hip = V(0, 0, 0.5);
  st.onState = (s) => {
    holo.redraw();
    if (s === 'passed') robot.play('thumbsup', { once: true, then: 'idle' });
    else if (s === 'rejected') robot.play('no', { once: true, then: 'idle' });
    else if (s === 'needs_human') robot.play('wave', { once: true, then: 'idle' });
    else if (s === 'waiting') robot.play('idle');
  };
  st.reset = () => { walkX = -4.4; enterT = 0; robot.current = null; robot.play('idle'); };
  st.update = (t, dt) => {
    st.stateT += dt; enterT += dt;
    robot.update(dt);
    const needs = st.state === 'needs_human';
    POSE.stand(wrk, t, { headDown: needs ? -0.1 : 0.15, headYaw: 0.1 });
    if (!needs) { wrk.B.upperArmL.rotation.set(1.15, 0.45, 0); wrk.B.upperArmR.rotation.set(1.15, -0.45, 0); wrk.B.foreArmL.rotation.set(0.75, 0, 0); wrk.B.foreArmR.rotation.set(0.75, 0, 0); laptop.visible = true; }
    else { const sh = Math.sin(st.stateT * 3) * 0.1; wrk.B.upperArmL.rotation.set(2.0 + sh, 0.9, 0); wrk.B.upperArmR.rotation.set(2.0 - sh, -0.9, 0); wrk.B.foreArmL.rotation.set(0.5, 0, 0); wrk.B.foreArmR.rotation.set(0.5, 0, 0); laptop.visible = false; }
    padTop.material.color.setHex(st.state === 'passed' ? 0x3ddc97 : st.state === 'rejected' ? 0xff6b6b : needs ? 0xffc857 : 0xff9f43);
    padTop.material.opacity = 1; padTop.scale.setScalar(1 + (st.state === 'waiting' ? Math.sin(t * 4) * 0.04 : 0));
    holo.mesh.position.y = 2.7 + Math.sin(t * 1.2) * 0.04;
  };
  return st;
}
