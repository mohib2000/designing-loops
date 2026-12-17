import * as THREE from 'three';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

// Final-look pass: vignette, subtle chromatic fringe at the edges, film grain. Runs after tone mapping.
export function makeFinishPass() {
  const pass = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uGrain: { value: 0.035 }, uVig: { value: 0.55 }, uCA: { value: 0.0006 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime, uGrain, uVig, uCA; varying vec2 vUv;
      float rnd(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      void main(){
        vec2 d = vUv - 0.5; float r2 = dot(d,d);
        vec2 off = d * r2 * uCA * 14.0;
        vec3 c = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
        c *= 1.0 - uVig * smoothstep(0.18, 0.62, r2);
        c += (rnd(vUv * 1000.0 + fract(uTime) * 10.0) - 0.5) * uGrain;
        float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, 1.26); c = (c - 0.5) * 1.07 + 0.5; c *= vec3(1.03, 1.0, 0.97);
        gl_FragColor = vec4(c, 1.0); }`,
  });
  return pass;
}

// floating dust motes that catch the light and add depth; follows the camera focus
export function makeDust(scene, count = 260) {
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < count; i++) { pos.set([(Math.random() - 0.5) * 14, Math.random() * 5, (Math.random() - 0.5) * 14], i * 3); seed[i] = Math.random() * 100; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos.slice(), 3));
  const pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.035, color: 0xbcd4ff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  scene.add(pts);
  return {
    pts,
    update(center, t) {
      pts.position.set(center.x, 0, center.z);
      const a = g.attributes.position.array;
      for (let i = 0; i < count; i++) { a[i * 3 + 1] = (pos[i * 3 + 1] + t * 0.05 + Math.sin(t * 0.3 + seed[i]) * 0.15) % 5; a[i * 3] = pos[i * 3] + Math.sin(t * 0.2 + seed[i]) * 0.2; }
      g.attributes.position.needsUpdate = true;
    },
  };
}
