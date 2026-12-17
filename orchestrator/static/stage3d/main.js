import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { loadAssets, makeGorilla, setHip, ground, POSE } from './characters.js';
import { codingStation, verifyStation, approveStation } from './stations_core.js';
import { triageStation, qaStation, planningStation, deployStation } from './stations_simple.js';
import { makeWorld } from './world.js';
import { makeFinishPass } from './post.js';
import { ACCENT, damp, css } from './common.js';

const Q = new URLSearchParams(location.search);
const $ = (id) => document.getElementById(id);
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ------------------------------------------------------------------ renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 0.95;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.3;
const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 0.1, 900);
const world = makeWorld(scene, renderer);
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bokeh = new BokehPass(scene, camera, { focus: 9, aperture: 0.0006, maxblur: 0.0022 });
bokeh.enabled = Q.get('dof') !== '0';
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.6, 0.95);
composer.addPass(bokeh); composer.addPass(bloom); composer.addPass(new OutputPass());
const finish = makeFinishPass(); finish.uniforms.uVig.value = 0.38; composer.addPass(finish);
const accentLight = new THREE.PointLight(0x3aa0ff, 3.0, 6, 1.8); scene.add(accentLight);

// ------------------------------------------------------------------ cast: one hero gorilla walks the whole loop
const assets = await loadAssets();
const hero = makeGorilla(assets); scene.add(hero.actor);
POSE.stand(hero, 0, {}); setHip(hero, V(0, 0, 0)); ground(hero, 0);
hero.standHipY = hero.actor.position.y + hero.hipLocal.y;
Object.assign(hero, { px: 0, pz: 0.3, yaw: Math.PI / 2, hipY: hero.standHipY, walking: false, prev: {} });

const ORDER = ['triage', 'qa', 'planning', 'coding', 'verify', 'approve', 'deploy'];
const factories = { triage: triageStation, qa: qaStation, planning: planningStation, coding: codingStation, verify: verifyStation, approve: approveStation, deploy: deployStation };
const stations = {};
ORDER.forEach((id, i) => { const st = factories[id](assets, hero); st.index = i; st.group.position.set(i * 10, 0, 0); scene.add(st.group); stations[id] = st; });

// ------------------------------------------------------------------ hero controller + camera follow
const angleDamp = (a, b, rate, dt) => { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * (1 - Math.exp(-rate * dt)); };
const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
let focus = { id: null, view: 'main' };
const SHIFT = 1.0; // slide the scene to the right so the text card never sits on the gorilla
function viewWorld(st, viewName) { const v = st.views[viewName] || st.views.main; const w = { pos: st.group.localToWorld(v.pos.clone()), look: st.group.localToWorld(v.look.clone()) }; if (Q.get('focus')) { const f = Q.get('focus').split(',').map(Number); w.look = st.group.localToWorld(V(f[0], f[1], f[2])); w.pos = w.look.clone().add(V(0.6, 0.15, +Q.get('dist') || 2.2)); return w; } w.pos.sub(w.look).multiplyScalar(1.16).add(w.look); w.pos.x -= SHIFT; w.look.x -= SHIFT; return w; }
function setFocus(id, viewName = 'main', { instant = false } = {}) {
  const st = stations[id]; if (!st) return 0;
  const prev = stations[focus.id]; const changed = focus.id !== id;
  if (changed) { prev?.deactivate?.(); st.activate?.(); }
  const dist = prev ? Math.abs(st.group.position.x - prev.group.position.x) : 0;
  focus = { id, view: viewName };
  if (instant) {
    const w = viewWorld(st, viewName); cam.pos.copy(w.pos); cam.look.copy(w.look);
    hero.px = st.group.position.x + st.slot.x; hero.pz = st.group.position.z + st.slot.z; hero.yaw = st.slot.yaw; hero.hipY = st.slot.hipY ?? hero.standHipY; hero.prev = {};
    camera.position.copy(cam.pos); camera.lookAt(cam.look);
  }
  return changed ? dist / 3.0 + 1.6 : 0.4; // seconds the hero needs to arrive
}
function stepHero(t, dt, act) {
  const s = act.slot;
  const tx = act.group.position.x + s.x, tz = act.group.position.z + s.z;
  const dx = tx - hero.px, dz = tz - hero.pz, dist = Math.hypot(dx, dz);
  hero.walking = dist > 0.1;
  if (hero.walking) {
    const step = Math.min(dist, 3.0 * dt); hero.px += (dx / dist) * step; hero.pz += (dz / dist) * step;
    hero.yaw = angleDamp(hero.yaw, Math.atan2(dx, dz), 7, dt);
  } else if (act.hero?.direct) hero.yaw = s.yaw + act.hero.yaw; // dance spins are set directly (no shortest-path damping)
  else hero.yaw = angleDamp(hero.yaw, s.yaw + (act.hero?.yaw || 0), 6, dt);
  hero.hipY = damp(hero.hipY, hero.walking ? hero.standHipY : (s.hipY ?? hero.standHipY), 6, dt);
  const bounce = hero.walking ? Math.abs(Math.sin(t * 7)) * 0.04 : (act.hero?.bounce || 0);
  hero.actor.rotation.y = hero.yaw; setHip(hero, V(hero.px, hero.hipY + bounce, hero.pz));
}
function blendHero(dt) { // smooth every bone toward the pose set this frame, so changes never pop
  const a = 1 - Math.exp(-11 * dt);
  for (const [name, b] of Object.entries(hero.B)) {
    const p = hero.prev[name] || (hero.prev[name] = b.rotation.clone());
    p.x += (b.rotation.x - p.x) * a; p.y += (b.rotation.y - p.y) * a; p.z += (b.rotation.z - p.z) * a; b.rotation.copy(p);
  }
}

// ------------------------------------------------------------------ HUD: descriptive text that cross-fades, never cuts
const TEXT = {
  triage: ['01 / Triage', 'Reading the report', 'An AI agent reads the bug report and the code, then decides what kind of request this is.', ['Bug, feature, or too vague?', 'Read-only tools: it cannot change anything', 'Unsafe or unclear requests stop here, on purpose']],
  qa: ['02 / QA', 'Proving the bug is real', 'A second agent writes a test that fails today. If it cannot make the bug fail, nothing gets built.', ['Adds a new test file only', 'May not touch old tests or the app', 'This test becomes the definition of “fixed”']],
  planning: ['03 / Planning', 'Planning the smallest fix', 'The planner reads the failing test and the code, then proposes the smallest change that could work.', ['Says what to change, and what to leave alone', 'Writes a plan, not code', 'Keeps the next step focused']],
  coding: ['04 / Coding', 'Writing the fix', 'The coding agent edits the app until the failing test goes green. It gets up to three attempts.', ['Allowed to edit the app, never the tests', 'Failures are fed back into the next attempt', 'Edits outside its scope are undone automatically']],
  verify: ['05 / Verify', 'Running every test', 'A plain script runs the whole test suite. No AI opinion, just pass or fail.', ['Same tests, every time', 'A failure sends the work back to coding', 'A pass moves on to the independent check']],
  vault: ['05 / Hidden check', 'The test nobody showed the agents', 'A separate test kept outside the agents’ folder. It checks the fix is real, not just tuned to the visible tests.', ['Chosen by the topic of the report', 'Agents never see it, so they cannot game it', 'A failure stops the loop and asks a human']],
  approve: ['06 / Human approval', 'A human decides', 'Nothing ships until a person reads the change and says yes. Approval can sit anywhere in a loop.', ['The real diff is shown, not a summary', 'Reject, and nothing is deployed', 'Put checkpoints wherever the risk is highest']],
  deploy: ['07 / Deploy', 'Shipping the fix', 'The change is committed, merged and the app restarts. The loop is done, and the gorilla has earned its bananas.', ['Every step is saved as evidence', 'Any run can be replayed later', 'New problem? Same loop, different prompts']],
  needs: ['06 / Stopped on purpose', 'Needs a human', 'The loop decided this is not safe to automate. Subjective or unclear requests are a person’s call.', ['No test can say what “nicer” means', 'Nothing was changed', 'A human adds the judgement, then the loop can continue']],
};
let hudKey = null, hudTimer = null;
function setHud(key, accent) {
  if (key === hudKey) return; hudKey = key;
  const [n, h, lead, pts] = TEXT[key]; const box = $('title');
  clearTimeout(hudTimer); box.classList.add('swap');
  hudTimer = setTimeout(() => {
    $('hn').textContent = n; $('ht').textContent = h; $('hp').textContent = lead;
    $('hl').innerHTML = pts.map((p) => `<li>${p}</li>`).join('');
    if (accent != null) document.documentElement.style.setProperty('--acc', css(accent));
    box.classList.remove('swap');
  }, 380);
}
const GEMSLOT = { triage: ['triage', 0], qa: ['qa', 0], planning: ['planning', 0], coding: ['coding', 0], verify: ['verify', 0], acceptance_check: ['verify', 1], approve: ['approve', 0], deploy: ['deploy', 0] };
function markStep(sid, cls) { const s = GEMSLOT[sid]; if (s) stations[s[0]].sign.setGem(s[1], cls || 'idle'); } // the signpost gems are the stage indicator, in the 3D world
function resetSteps() { Object.values(stations).forEach((s) => s.sign.reset()); $('attempt').style.opacity = 0; $('now').textContent = ''; }

// ------------------------------------------------------------------ event queue (paces events so every stage is seen)
const queue = []; let holdUntil = 0;
// ---- plain-language review for the approval step, assembled only from this run's evidence (no extra AI call)
const run = {}; // stage[:attempt] -> detail of its finished event
const esc = (t) => String(t ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const clean = (t) => esc(String(t || '').replace(/\*\*/g, '').replace(/`/g, '')).trim();
const firstParas = (t, n = 3, max = 650) => { const ps = String(t || '').split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).slice(0, n).join('\n\n'); return clean(ps.length > max ? ps.slice(0, max) + '…' : ps).replace(/\n/g, '<br>'); };
const counts = (out) => { const t = String(out || ''); const p = (t.match(/(\d+) passed/) || [])[1], f = (t.match(/(\d+) failed/) || [])[1]; return { p: +p || 0, f: +f || 0 }; };
function buildReview() {
  const tri = run.triage?.structured || {}, plan = run.planning, qa = run.qa;
  const codings = Object.keys(run).filter((k) => k.startsWith('coding:')).sort(), verifies = Object.keys(run).filter((k) => k.startsWith('verify:')).sort();
  if (!tri.reason && !plan && !codings.length) return '<div class="sec"><p>Demo flight: there is no real run data to summarise. In a real run this panel explains the issue, the approach, the testing and the exact code change.</p></div>';
  const lastCode = codings.length ? run[codings[codings.length - 1]] : null;
  const files = [...new Set(codings.flatMap((k) => run[k].files_written || []))].map((f) => String(f).replace(/.*?(app[\\/])/, '').replace(/\\/g, '/'));
  let h = '';
  h += `<div class="sec"><h3>The issue</h3><p>${clean(tri.reason) || 'See the report.'}</p>${tri.likely_area ? `<p><b>Where:</b> ${clean(tri.likely_area)}</p>` : ''}</div>`;
  if (tri.acceptance_criteria?.length) h += `<div class="sec"><h3>What “fixed” means</h3><ul>${tri.acceptance_criteria.slice(0, 5).map((c) => `<li>${clean(c)}</li>`).join('')}</ul></div>`;
  if (plan) h += `<div class="sec"><h3>The approach</h3><p>${firstParas(String(plan.final_text || '').replace(/```[a-z]*\n?/g, ''), 4, 800)}</p></div>`;
  if (lastCode) {
    h += `<div class="sec"><h3>What was changed</h3><p>${firstParas(lastCode.final_text, 2, 500)}</p>`;
    if (files.length) h += `<p><b>Files:</b> ${files.map(esc).join(', ')}</p>`;
    if (codings.length > 1) h += `<p>It took <b>${codings.length} attempts</b>. Earlier attempts failed the tests, and the failure output was fed back to the agent.</p>`;
    h += '</div>';
  }
  h += '<div class="sec"><h3>How it was tested</h3><ul>';
  if (qa) h += `<li><b>New test first:</b> ${firstParas(qa.final_text, 1, 260)}</li>`;
  verifies.forEach((k, i) => { const c = counts(run[k].output); const good = c.f === 0 && c.p > 0; h += `<li><b>Full test suite, run ${i + 1}:</b> <span class="${good ? 'ok' : 'bad'}">${c.p} passed, ${c.f} failed</span></li>`; });
  if (run.acceptance_check) { const okA = run['acceptance_check#status'] === 'passed'; h += `<li><b>Hidden check the agents never saw:</b> <span class="${okA ? 'ok' : 'bad'}">${okA ? 'passed' : 'did not pass'}</span></li>`; }
  h += '</ul></div>';
  const diff = run.approve?.diff || '';
  if (diff) {
    const lines = diff.split('\n').filter((l) => !/^(diff |index )/.test(l)).map((l) => `<span class="${l.startsWith('+') && !l.startsWith('+++') ? 'a' : l.startsWith('-') && !l.startsWith('---') ? 'd' : 'm'}">${esc(l)}</span>`).join('\n');
    const add = diff.split('\n').filter((l) => l.startsWith('+') && !l.startsWith('+++')).length, del = diff.split('\n').filter((l) => l.startsWith('-') && !l.startsWith('---')).length;
    h += `<div class="sec"><h3>The exact code change</h3><p>${add} line(s) added, ${del} removed. Green is new, red is removed.</p><details open><summary>Show the diff</summary><pre>${lines}</pre></details></div>`;
  }
  h += '<div class="sec"><h3>Before you approve</h3><p>You can pull the branch and try it yourself. Approving commits, merges and restarts the app. Rejecting changes nothing.</p></div>';
  return h;
}
const enqueue = (ev) => queue.push(ev);
const STAGE_TO_STATION = { triage: 'triage', qa: 'qa', planning: 'planning', coding: 'coding', verify: 'verify', acceptance_check: 'verify', approve: 'approve', deploy: 'deploy' };
const STATUS_TO_STATE = { running: 'running', passed: 'passed', failed: 'failed', waiting_human: 'waiting', rejected: 'rejected' };
function applyEvent(ev) {
  const stage = ev.stage, status = ev.status;
  if (ev.summary) $('now').textContent = ev.summary.replace(/\s+/g, ' ').slice(0, 160);
  if (stage === 'done') {
    if (status === 'needs_human') {
      const hold = setFocus('approve', 'main'); const s = stations.approve; s.reset?.(); s.setState('needs_human', { summary: ev.summary });
      markStep('approve', 'active'); setHud('needs', ACCENT.approve); return hold + 1.2;
    }
    $('approval').style.display = 'none'; return 1;
  }
  if (status === 'passed' || status === 'failed') run[stage + '#status'] = status;
  if (ev.detail && (status === 'passed' || status === 'failed' || status === 'waiting_human')) run[stage + (stage === 'coding' || stage === 'verify' ? ':' + (ev.attempt || 1) : '')] = ev.detail;
  const sid = STAGE_TO_STATION[stage]; if (!sid) return 0;
  const st = stations[sid]; const vault = stage === 'acceptance_check';
  const state = STATUS_TO_STATE[status] || 'running';
  let hold = 0;
  const changing = focus.id !== sid || (vault !== (focus.view === 'vault'));
  if (changing) { if (sid === 'approve') st.reset?.(); hold = setFocus(sid, vault ? 'vault' : 'main'); }
  setHud(vault ? 'vault' : sid, st.accent);
  st.setState(state, { ...ev.detail, summary: ev.summary, attempt: ev.attempt, mode: vault ? 'vault' : 'tests', diff: ev.detail && ev.detail.diff });
  markStep(stage, state === 'failed' ? 'failed' : state === 'passed' ? 'passed' : 'active');
  if (state === 'passed' && stage !== 'deploy') popup(POP.passed[popN++ % POP.passed.length], st.accent); else if (state === 'failed') popup(POP.failed[0], 0xff5d6c);
  if (stage === 'coding' || stage === 'verify') { const a = ev.attempt || 1, el = $('attempt'); if (a > 1) { el.textContent = `Retry ${a} of 3`; el.style.opacity = 1; } else el.style.opacity = 0; }
  else if (stage !== 'acceptance_check') $('attempt').style.opacity = 0;
  if (state === 'waiting') $('review').innerHTML = buildReview();
  $('approval').style.display = state === 'waiting' ? 'block' : 'none';
  return hold + (state === 'passed' || state === 'failed' ? 1.8 : 0.6) + (sid === 'deploy' && state === 'passed' ? 4 : 0);
}

// ------------------------------------------------------------------ main loop
const frozen = Q.has('t'); const clock = new THREE.Clock(); let elapsed = 0, slow = 0, level = 0, lastMs = performance.now();
const tmp = new THREE.Vector3();
const fx = { shake: 0, punch: 0 }, popups = [];
function popup(text, hex) { // Fortnite-style floating callout: chunky italic text that pops, rises and fades
  const c = document.createElement('canvas'); c.width = 512; c.height = 160; const x = c.getContext('2d');
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.font = 'italic 900 96px "Segoe UI Black","Arial Black",Arial';
  x.lineWidth = 20; x.strokeStyle = '#150d26'; x.strokeText(text, 256, 84); x.lineWidth = 8; x.strokeStyle = '#fff'; x.strokeText(text, 256, 84); x.fillStyle = css(hex); x.fillText(text, 256, 84);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, fog: false })); sp.renderOrder = 50;
  hero.B.head.getWorldPosition(tmp); sp.position.copy(tmp).add(V(0.2, 1.0, 0.4)); scene.add(sp); popups.push({ sp, t: 0, y0: sp.position.y });
}
const POP = { passed: ['NICE!', 'CLEARED!', 'BOOM!', 'GG!'], failed: ['RETRY!'] }; let popN = 0;
stations.deploy.victory = () => { fx.shake = 0.55; fx.punch = 7; };
function frame() {
  const dt = Math.min(0.05, clock.getDelta()); elapsed += dt;
  const t = frozen ? +Q.get('t') : clock.elapsedTime;
  const nowMs = performance.now(); slow = nowMs - lastMs > 45 ? slow + 1 : Math.max(0, slow - 1); lastMs = nowMs;
  if (slow > 40 && level < 2) { level++; slow = 0; if (level === 1) { renderer.setPixelRatio(1); renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); } else { bloom.enabled = false; bokeh.enabled = false; renderer.shadowMap.enabled = false; } }
  if (queue.length && elapsed >= holdUntil) holdUntil = elapsed + (applyEvent(queue.shift()) || 0);

  const act = stations[focus.id];
  if (act) {
    act.update(t, dt);          // station props + the hero's station pose
    stepHero(t, dt, act);       // where the hero stands / walks
    if (hero.walking) POSE.stand(hero, t, { swing: t * 7.5, swingAmp: 0.55, armSwing: 0.45, headDown: 0.12 });
    blendHero(dt);
    for (const s of Object.values(stations)) s.sign.update(t);
    const w = viewWorld(act, focus.view);
    const lead = hero.px - (act.group.position.x + act.slot.x); w.pos.x += lead; w.look.x += lead; // tracking shot: follow the hero while it walks
    cam.pos.x = damp(cam.pos.x, w.pos.x, 2.2, dt); cam.pos.y = damp(cam.pos.y, w.pos.y, 1.35, dt); cam.pos.z = damp(cam.pos.z, w.pos.z, 1.35, dt);
    cam.look.x = damp(cam.look.x, w.look.x, 2.6, dt); cam.look.y = damp(cam.look.y, w.look.y, 1.9, dt); cam.look.z = damp(cam.look.z, w.look.z, 1.9, dt);
    accentLight.position.copy(act.group.localToWorld(act.accentLight.clone())); accentLight.color.lerp(new THREE.Color(act.accent), 1 - Math.exp(-3 * dt));
  }
  hero.actor.getWorldPosition(tmp); tmp.y += 1; world.followSun(tmp); world.update(t, camera.position);
  finish.uniforms.uTime.value = t;
  fx.shake = Math.max(0, fx.shake - dt * 0.55); fx.punch = Math.max(0, fx.punch - dt * 9);
  for (let i = popups.length - 1; i >= 0; i--) { const p = popups[i]; p.t += dt; const k = p.t / 1.7, pop = Math.min(1, p.t / 0.22); p.sp.position.y = p.y0 + k * 1.1; const sc = (0.5 + 0.5 * (1 - Math.pow(1 - pop, 3)) + Math.sin(pop * Math.PI) * 0.35) * 1.35; p.sp.scale.set(sc * 2.2, sc * 0.69, 1); p.sp.material.opacity = k > 0.65 ? Math.max(0, 1 - (k - 0.65) / 0.35) : 1; if (k >= 1) { scene.remove(p.sp); p.sp.material.dispose(); popups.splice(i, 1); } }
  camera.position.copy(cam.pos); camera.position.x += Math.sin(t * 0.25) * 0.1 + (Math.random() - 0.5) * fx.shake * 0.25; camera.position.y += Math.sin(t * 0.2) * 0.04 + (Math.random() - 0.5) * fx.shake * 0.25; camera.lookAt(cam.look);
  const fovT = (hero.walking ? 36 : 31.5) - fx.punch; camera.fov = damp(camera.fov, fovT, fx.punch > 0 ? 12 : 0.8, dt); camera.updateProjectionMatrix(); // slight pull-out while walking, push-in on arrival
  bokeh.uniforms.focus.value = camera.position.distanceTo(cam.look);
  composer.render();
}
if (Q.get('only')) {
  const id = Q.get('only'); setFocus(id, Q.get('view') || 'main', { instant: true }); setHud(Q.get('view') === 'vault' ? 'vault' : id, stations[id].accent);
  stations[id].setState(Q.get('state') || 'running', { mode: Q.get('view') === 'vault' ? 'vault' : 'tests', attempt: +(Q.get('attempt') || 1) });
  if (Q.get('state') === 'waiting') stations[id].reset?.();
} else { setFocus('triage', 'main', { instant: true }); setHud('triage', ACCENT.triage); }
renderer.setAnimationLoop(frame);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });
if (Q.has('nohud')) document.body.classList.add('nohud');
const typing = () => /^(TEXTAREA|INPUT|SELECT)$/.test(document.activeElement?.tagName || '') || document.activeElement?.isContentEditable;
addEventListener('keydown', (e) => { if (typing() || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'h' || e.key === 'H') document.body.classList.toggle('nohud'); });

// ------------------------------------------------------------------ live wiring to the orchestrator
let source = null, currentCase = null;
function resetRun() { for (const k in run) delete run[k]; queue.length = 0; holdUntil = 0; resetSteps(); Object.values(stations).forEach((s) => s.setState('idle', {})); $('approval').style.display = 'none'; }
function listen(caseId) { if (source) source.close(); currentCase = caseId; source = new EventSource(`/api/stream/${caseId}`); source.onmessage = (m) => enqueue(JSON.parse(m.data)); }
$('run').onclick = async () => {
  const text = $('rep').value.trim(); if (!text) { $('now').textContent = 'Type a bug report first.'; return; }
  resetRun(); $('panel').style.display = 'none'; $('run').disabled = true;
  const fd = new FormData(); fd.append('text', text);
  try { const r = await (await fetch('/api/report', { method: 'POST', body: fd })).json(); if (r.error) { $('now').textContent = r.error; $('run').disabled = false; return; } listen(r.case_id); enqueue({ stage: 'triage', status: 'running', summary: 'Reading the report…' }); }
  catch (e) { $('now').textContent = 'Could not reach the orchestrator: ' + e.message; }
  setTimeout(() => { $('run').disabled = false; }, 4000);
};
const demoEv = (stage, status, summary) => ({ stage, status, summary });
function demoDecision(d) {
  if (d === 'approve') { enqueue(demoEv('approve', 'passed', 'Approved by a human.')); enqueue(demoEv('deploy', 'running', 'Committing, merging, restarting.')); enqueue(demoEv('deploy', 'passed', 'The fix is live.')); enqueue({ stage: 'done', status: 'fixed', summary: 'Fix deployed.' }); }
  else enqueue(demoEv('approve', 'rejected', 'A human rejected this change.'));
}
const decide = (d) => { $('approval').style.display = 'none'; if (currentCase) fetch(`/api/${d}/${currentCase}`, { method: 'POST' }); else demoDecision(d); };
$('ok').onclick = () => decide('approve'); $('no').onclick = () => decide('reject');
fetch('/api/cases').then((r) => r.json()).then((cs) => cs.forEach((c) => { const o = document.createElement('option'); o.value = c.case_id; o.textContent = `${c.case_id} — ${c.text}`; $('cases').appendChild(o); })).catch(() => {});
$('replay').onclick = async () => {
  const id = $('cases').value || Q.get('replay'); if (!id) return; if (source) source.close(); currentCase = null; resetRun();
  const evs = await (await fetch(`/api/timeline/${id}`)).json(); evs.forEach((e) => enqueue(e)); enqueue({ stage: 'done', status: 'fixed', summary: 'Replay finished.' });
};
function demoEvents() {
  const E = (stage, status, extra = {}) => ({ stage, status, summary: extra.summary || '', ...extra });
  return [E('triage', 'running', { summary: 'Reading the report.' }), E('triage', 'passed', { summary: 'A real bug in the shop.' }), E('qa', 'running'), E('qa', 'passed', { summary: 'Failing test written.' }), E('planning', 'running'), E('planning', 'passed', { summary: 'Plan ready.' }),
    E('coding', 'running', { attempt: 1, summary: 'Implementing the fix (attempt 1/3).' }), E('coding', 'passed', { attempt: 1 }), E('verify', 'running', { attempt: 1 }), E('verify', 'failed', { attempt: 1, summary: 'Tests still failing.' }),
    E('coding', 'running', { attempt: 2, summary: 'Retrying with the failure output (attempt 2/3).' }), E('coding', 'passed', { attempt: 2 }), E('verify', 'running', { attempt: 2 }), E('verify', 'passed', { attempt: 2, summary: 'All tests pass.' }),
    E('acceptance_check', 'running', { summary: 'Running the hidden acceptance suite.' }), E('acceptance_check', 'passed', { summary: 'Independent check confirms the fix is real.' }),
    E('approve', 'waiting_human', { summary: 'Waiting for a human to approve.' })];
}
$('demo').onclick = () => { if (source) source.close(); currentCase = null; resetRun(); demoEvents().forEach(enqueue); };
if (Q.get('demo')) { resetRun(); demoEvents().forEach(enqueue); if (Q.get('auto')) setTimeout(() => $('ok').click(), +Q.get('auto') * 1000); }
window.Stage3D = { setFocus, stations, hero, enqueue, applyEvent };

$('ctl').onclick = () => { const p = $('panel'); p.style.display = p.style.display === 'none' ? 'block' : 'none'; };
addEventListener('keydown', (e) => { if (typing() || e.ctrlKey || e.metaKey || e.altKey) return; if (e.key === 'c' || e.key === 'C') $('ctl').click(); });

if (Q.get('replay')) setTimeout(() => $('replay').onclick(), 1500);
