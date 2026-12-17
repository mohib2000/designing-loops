import * as THREE from 'three';

// A persistent jungle: sky, far mountains, big trees, a stream, a dirt path and a few god-rays.
// It never changes between stages; the camera simply moves through it, so only parallax changes.
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function noiseTexture(w, h, base, vary, repeat = 1) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, w, h);
  const r = rng(7);
  for (let i = 0; i < w * h / 6; i++) { x.fillStyle = vary[Math.floor(r() * vary.length)]; x.globalAlpha = 0.25; x.fillRect(r() * w, r() * h, 2 + r() * 3, 2 + r() * 3); }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export const WORLD = { fog: 0xc4dccf, x0: -40, x1: 110 };

export function makeWorld(scene, renderer) {
  const R = rng(42);
  const out = { updaters: [] };
  scene.background = new THREE.Color(WORLD.fog);
  scene.fog = new THREE.FogExp2(WORLD.fog, 0.0085);

  // ---------------------------------------------------------------- sky dome
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uSun: { value: new THREE.Vector3(-0.5, 0.55, -0.65).normalize() } },
    vertexShader: `varying vec3 vD; void main(){ vD=normalize(position); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec3 vD; uniform vec3 uSun;
      void main(){ float h=clamp(vD.y,0.0,1.0);
        vec3 hor=vec3(0.77,0.88,0.82), mid=vec3(0.52,0.74,0.93), top=vec3(0.24,0.50,0.86);
        vec3 c=mix(hor,mid,smoothstep(0.0,0.22,h)); c=mix(c,top,smoothstep(0.2,0.8,h));
        float s=max(dot(normalize(vD),uSun),0.0); c+=vec3(1.0,0.93,0.75)*(pow(s,600.0)*3.0+pow(s,10.0)*0.22);
        gl_FragColor=vec4(c,1.0); }`,
  }));
  sky.renderOrder = -30; sky.frustumCulled = false; scene.add(sky); out.sky = sky;

  // ---------------------------------------------------------------- ground + path
  const grassTex = noiseTexture(256, 256, '#3e7a3a', ['#2f6a30', '#4f9040', '#376f33', '#5a9a47'], 90);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(500, 400), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1, metalness: 0 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(35, 0, -60); ground.receiveShadow = true; scene.add(ground);
  const pc = document.createElement('canvas'); pc.width = 512; pc.height = 128; const px = pc.getContext('2d');
  { const g = px.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(120,90,56,0)'); g.addColorStop(0.22, 'rgba(120,90,56,0.95)'); g.addColorStop(0.78, 'rgba(120,90,56,0.95)'); g.addColorStop(1, 'rgba(120,90,56,0)'); px.fillStyle = g; px.fillRect(0, 0, 512, 128);
    for (let i = 0; i < 2600; i++) { px.fillStyle = ['#8a6a44', '#6a4f33', '#9a7a52'][i % 3]; px.globalAlpha = 0.3; px.fillRect(R() * 512, 128 * (0.2 + R() * 0.6), 2 + R() * 3, 2 + R() * 2); } px.globalAlpha = 1; }
  const ptex = new THREE.CanvasTexture(pc); ptex.colorSpace = THREE.SRGBColorSpace; ptex.wrapS = THREE.RepeatWrapping; ptex.repeat.set(30, 1);
  const path = new THREE.Mesh(new THREE.PlaneGeometry(WORLD.x1 - WORLD.x0, 5.5), new THREE.MeshStandardMaterial({ map: ptex, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  path.rotation.x = -Math.PI / 2; path.position.set((WORLD.x0 + WORLD.x1) / 2, 0.012, 0.3); path.receiveShadow = true; scene.add(path);

  // ---------------------------------------------------------------- mountains (far, fogged)
  const mt = new THREE.Group();
  const mcols = [0x5b7f78, 0x4f7469, 0x66887f, 0x45695c];
  for (let i = 0; i < 16; i++) {
    const h = 45 + R() * 55, r = 38 + R() * 40;
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 6 + Math.floor(R() * 3), 1), new THREE.MeshStandardMaterial({ color: mcols[i % 4], flatShading: true, roughness: 1 }));
    m.position.set(-90 + i * 17 + R() * 10, h / 2 - 2, -190 - R() * 50); m.rotation.y = R() * 3; mt.add(m);
    if (h > 80) { const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.22, h * 0.2, 6), new THREE.MeshStandardMaterial({ color: 0xeef3f4, flatShading: true, roughness: 0.9 })); cap.position.set(m.position.x, h - 2 - h * 0.1, m.position.z); cap.rotation.y = m.rotation.y; mt.add(cap); }
  }
  for (let i = 0; i < 14; i++) { // nearer, greener hills
    const h = 22 + R() * 22, r = 30 + R() * 25;
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7, 1), new THREE.MeshStandardMaterial({ color: [0x3d6a46, 0x486f4a, 0x35603f][i % 3], flatShading: true, roughness: 1 }));
    m.position.set(-80 + i * 20 + R() * 8, h / 2 - 1, -120 - R() * 25); m.rotation.y = R() * 3; mt.add(m);
  }
  scene.add(mt);

  // ---------------------------------------------------------------- puffy toon clouds
  const cloudM = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xdfe8f2, emissiveIntensity: 0.7, flatShading: true, roughness: 1, fog: false });
  const clouds = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), cloudM, 110), cm = new THREE.Matrix4(), cq = new THREE.Quaternion(), cp = new THREE.Vector3(), cs = new THREE.Vector3();
  for (let c = 0; c < 22; c++) { const bx = -140 + R() * 330, by = 75 + R() * 55, bz = -230 - R() * 120; for (let k = 0; k < 5; k++) { cp.set(bx + (k - 2) * 9 + R() * 4, by + R() * 5, bz + R() * 8); cs.set(8 + R() * 9, 4 + R() * 3.5, 6 + R() * 4); clouds.setMatrixAt(c * 5 + k, cm.compose(cp, cq, cs)); } }
  clouds.frustumCulled = false; scene.add(clouds); out.updaters.push((t) => { clouds.position.x = (t * 0.9) % 120 - 60; });

  // ---------------------------------------------------------------- trees (instanced low-poly)
  const trunkGeo = new THREE.CylinderGeometry(0.55, 0.9, 1, 7); trunkGeo.translate(0, 0.5, 0);
  const leafGeo = new THREE.IcosahedronGeometry(1, 1);
  const specs = [];
  const add = (x, z, h, r, kind) => specs.push({ x, z, h, r, kind });
  for (let i = 0; i < 95; i++) add(WORLD.x0 + R() * (WORLD.x1 - WORLD.x0), -16 - R() * 46, 11 + R() * 14, 1.0 + R() * 0.9, 'big');
  for (let i = 0; i < 46; i++) add(WORLD.x0 + R() * (WORLD.x1 - WORLD.x0), -11.5 - R() * 6, 7 + R() * 6, 0.7 + R() * 0.5, 'mid');
  // (no trees between the path and the camera: the tracking shot must never be blocked)
  for (let i = 0; i < 16; i++) add(WORLD.x0 + R() * (WORLD.x1 - WORLD.x0), 12 + R() * 20, 12 + R() * 10, 1.0 + R() * 0.7, 'big'); // behind the camera/sides for orbit shots
  const trunks = new THREE.InstancedMesh(trunkGeo, new THREE.MeshStandardMaterial({ color: 0x5a4330, flatShading: true, roughness: 1 }), specs.length);
  const leaves = new THREE.InstancedMesh(leafGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9 }), specs.length * 4);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color(), E = new THREE.Euler();
  const greens = [0x1f5a2b, 0x2b7a34, 0x3b8f3c, 0x246b30, 0x4aa044, 0x1a4d28];
  let li = 0;
  specs.forEach((s, i) => {
    S.set(s.r, s.h, s.r); P.set(s.x, 0, s.z); Q.setFromEuler(E.set(0, R() * 6, (R() - 0.5) * 0.08)); trunks.setMatrixAt(i, M.compose(P, Q, S));
    const cr = s.kind === 'fore' ? 2.6 : s.r * (3.3 + R() * 1.5);
    for (let k = 0; k < 4; k++) {
      const a = R() * 6.28, rr = k === 0 ? 0 : cr * 0.55, yy = s.h * (0.82 + k * 0.05) + (R() - 0.3) * cr * 0.5;
      P.set(s.x + Math.cos(a) * rr, yy, s.z + Math.sin(a) * rr); S.set(cr * (0.85 + R() * 0.3), cr * (0.7 + R() * 0.3), cr * (0.85 + R() * 0.3));
      Q.setFromEuler(E.set(R() * 3, R() * 3, R() * 3)); leaves.setMatrixAt(li, M.compose(P, Q, S)); leaves.setColorAt(li, C.setHex(greens[Math.floor(R() * greens.length)])); li++;
    }
  });
  trunks.castShadow = leaves.castShadow = true; trunks.receiveShadow = leaves.receiveShadow = true;
  trunks.frustumCulled = leaves.frustumCulled = false; scene.add(trunks, leaves);

  // bushes, ferns and rocks near the path
  const bushGeo = new THREE.IcosahedronGeometry(1, 0), bushN = 260;
  const bushes = new THREE.InstancedMesh(bushGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1 }), bushN);
  for (let i = 0; i < bushN; i++) {
    const x = WORLD.x0 + R() * (WORLD.x1 - WORLD.x0), z = R() < 0.5 ? -3.5 - R() * 3 : 3.2 + R() * 2.5;
    const front = z > 0, s = front ? 0.18 + R() * 0.25 : 0.35 + R() * 0.8; P.set(x, s * 0.45, z); S.set(s * 1.3, s * 0.8, s * 1.1); Q.setFromEuler(E.set(0, R() * 6, 0));
    bushes.setMatrixAt(i, M.compose(P, Q, S)); bushes.setColorAt(i, C.setHex([0x2f7d34, 0x3f9440, 0x286b2e, 0x5aa648][i % 4]));
  }
  bushes.castShadow = true; bushes.frustumCulled = false; scene.add(bushes);

  // grass tufts
  const tuftN = 2600, tuft = new THREE.InstancedMesh(new THREE.ConeGeometry(0.045, 0.34, 4), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), tuftN);
  for (let i = 0; i < tuftN; i++) {
    const x = WORLD.x0 + R() * (WORLD.x1 - WORLD.x0), z = (R() - 0.5) * 16; if (Math.abs(z - 0.3) < 2.2) { P.set(x, -5, z); } else P.set(x, 0.25, z);
    S.set(1, 0.6 + R() * 0.9, 1); Q.setFromEuler(E.set((R() - 0.5) * 0.3, R() * 6, (R() - 0.5) * 0.3)); tuft.setMatrixAt(i, M.compose(P, Q, S)); tuft.setColorAt(i, C.setHex([0x4f9a3f, 0x6bb04a, 0x3d8636][i % 3]));
  }
  tuft.frustumCulled = false; scene.add(tuft);

  // ---------------------------------------------------------------- stream with animated water
  const zAt = (x) => -9.5 + 2.4 * Math.sin(x * 0.06) + 1.2 * Math.sin(x * 0.17);
  const segs = 160, pos = [], uv = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const x = WORLD.x0 + (i / segs) * (WORLD.x1 - WORLD.x0), z = zAt(x), w = 3.2 + Math.sin(x * 0.11) * 0.8;
    pos.push(x, 0.05, z - w, x, 0.05, z + w); uv.push(i / segs * 40, 0, i / segs * 40, 1);
    if (i < segs) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); wg.setIndex(idx);
  const waterMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `varying vec2 vUv; uniform float uT;
      void main(){ float edge=abs(vUv.y-0.5)*2.0;
        float r=sin(vUv.x*22.0+uT*1.6+sin(vUv.y*9.0+uT)*2.0)*0.5+0.5; float r2=sin(vUv.x*47.0-uT*2.3+vUv.y*14.0)*0.5+0.5;
        vec3 deep=vec3(0.10,0.42,0.50), light=vec3(0.45,0.82,0.86);
        vec3 c=mix(deep,light,r*0.45+r2*0.25); c+=vec3(1.0)*smoothstep(0.82,0.98,r*r2*1.6)*0.5;
        c=mix(c,vec3(0.92,0.98,1.0),smoothstep(0.86,1.0,edge)*0.8);
        gl_FragColor=vec4(c, 0.93*(1.0-smoothstep(0.96,1.0,edge))); }`,
  });
  const water = new THREE.Mesh(wg, waterMat); water.frustumCulled = false; water.renderOrder = 1; scene.add(water);
  out.updaters.push((t) => { waterMat.uniforms.uT.value = t; });
  // stones along the banks
  const stoneN = 180, stones = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x8b8d86, flatShading: true, roughness: 1 }), stoneN);
  for (let i = 0; i < stoneN; i++) { const x = WORLD.x0 + R() * (WORLD.x1 - WORLD.x0), side = R() < 0.5 ? -1 : 1, s = 0.15 + R() * 0.5; P.set(x, s * 0.4, zAt(x) + side * (3.4 + R() * 1.4)); S.set(s * 1.4, s, s * 1.1); Q.setFromEuler(E.set(R() * 3, R() * 3, R() * 3)); stones.setMatrixAt(i, M.compose(P, Q, S)); }
  stones.castShadow = true; stones.frustumCulled = false; scene.add(stones);

  // ---------------------------------------------------------------- god rays + drifting pollen
  const rc = document.createElement('canvas'); rc.width = 64; rc.height = 256; const rx = rc.getContext('2d');
  { const g = rx.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, 'rgba(255,244,200,0.0)'); g.addColorStop(0.15, 'rgba(255,244,200,0.7)'); g.addColorStop(1, 'rgba(255,244,200,0)'); rx.fillStyle = g; rx.fillRect(0, 0, 64, 256);
    const h = rx.createLinearGradient(0, 0, 64, 0); h.addColorStop(0, 'rgba(0,0,0,1)'); h.addColorStop(0.5, 'rgba(0,0,0,0)'); h.addColorStop(1, 'rgba(0,0,0,1)'); rx.globalCompositeOperation = 'destination-out'; rx.fillStyle = h; rx.fillRect(0, 0, 64, 256); }
  const rayTex = new THREE.CanvasTexture(rc);
  for (let i = 0; i < 8; i++) {
    const ray = new THREE.Mesh(new THREE.PlaneGeometry(3.5 + R() * 3, 20), new THREE.MeshBasicMaterial({ map: rayTex, transparent: true, opacity: 0.2 + R() * 0.12, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    ray.position.set(i * 9 - 4 + R() * 6, 9, -7 - R() * 6); ray.rotation.z = 0.35 + R() * 0.12; scene.add(ray);
  }
  const pn = 320, pp = new Float32Array(pn * 3), seed = new Float32Array(pn);
  for (let i = 0; i < pn; i++) { pp.set([WORLD.x0 + R() * (WORLD.x1 - WORLD.x0), 0.3 + R() * 6, -8 + R() * 18], i * 3); seed[i] = R() * 50; }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pp.slice(), 3));
  const pollen = new THREE.Points(pg, new THREE.PointsMaterial({ size: 0.07, color: 0xfff4b8, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
  pollen.frustumCulled = false; scene.add(pollen);
  out.updaters.push((t) => { const a = pg.attributes.position.array; for (let i = 0; i < pn; i++) { a[i * 3] = pp[i * 3] + Math.sin(t * 0.3 + seed[i]) * 0.6; a[i * 3 + 1] = 0.3 + ((pp[i * 3 + 1] + t * 0.08 * (1 + (seed[i] % 3) * 0.3)) % 6); a[i * 3 + 2] = pp[i * 3 + 2] + Math.cos(t * 0.25 + seed[i]) * 0.5; } pg.attributes.position.needsUpdate = true; });

  // ---------------------------------------------------------------- lights (sun follows the hero for sharp shadows)
  scene.add(new THREE.HemisphereLight(0xcfe6ff, 0x3b5a2a, 1.05));
  const sun = new THREE.DirectionalLight(0xfff0d2, 3.0); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 60 });
  scene.add(sun, sun.target); out.sun = sun;
  out.followSun = (center) => { sun.target.position.copy(center); sun.position.set(center.x - 9, center.y + 15, center.z + 10); };
  out.update = (t, camPos) => { out.updaters.forEach((f) => f(t)); sky.position.copy(camPos); };
  return out;
}
