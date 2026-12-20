// Parçacıklar: katı parçalar (kıymık, damla) kutucuk; duman/toz yumuşak bulut; ateş/kıvılcım parlayan nokta.
import * as THREE from 'three';

// Kameraya dönük yumuşak noktalar (tek çizim çağrısı)
class Soft {
  constructor(scene, max, additive) {
    this.max = max; this.list = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3); this.size = new Float32Array(max); this.alpha = new Float32Array(max); this.seed = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('seed', new THREE.BufferAttribute(this.seed, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 50 }, fogFar: { value: 120 }, uLight: { value: 1 } },
      vertexShader: `
        attribute float size; attribute float alpha; attribute float seed; attribute vec3 color;
        varying vec3 vCol; varying float vA; varying float vFog; varying float vSeed;
        uniform float uScale; uniform float fogNear; uniform float fogFar;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = clamp(size * uScale / -mv.z, 0.0, 380.0);
          vCol = color; vA = alpha; vSeed = seed;
          vFog = smoothstep(fogNear, fogFar, -mv.z);
        }`,
      fragmentShader: `
        varying vec3 vCol; varying float vA; varying float vFog; varying float vSeed;
        uniform vec3 fogColor; uniform float uLight;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c) * 2.0;
          // bulutumsu kenar: açıya göre hafif dalgalı
          float ang = atan(c.y, c.x);
          float edge = 1.0 + 0.12 * sin(ang * 5.0 + vSeed * 6.28) + 0.07 * sin(ang * 9.0 - vSeed * 11.0);
          float a = smoothstep(edge, 0.15, r) * vA;
          if (a < 0.01) discard;
          ${additive ? 'vec3 col = vCol * (1.0 + 0.8 * (1.0 - r));' : 'vec3 col = vCol * uLight * (0.86 + 0.14 * (1.0 - r));'}
          col = mix(col, fogColor, vFog${additive ? ' * 0.8' : ''});
          gl_FragColor = vec4(col, a${additive ? ' * (1.0 - vFog)' : ''});
        }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = additive ? 3 : 2;
    scene.add(this.pts);
  }
  add(p) { if (this.list.length >= this.max) this.list.shift(); this.list.push(p); }
  update(dt) {
    const L = this.list; let k = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; p.life += dt; if (p.life >= p.max) continue;
      p.v.multiplyScalar(Math.max(0, 1 - p.drag * dt)); p.v.y -= p.g * dt; p.p.addScaledVector(p.v, dt);
      if (p.p.y < 0.02) { p.p.y = 0.02; p.v.y = Math.abs(p.v.y) * 0.2; }
      L[k++] = p;
    }
    L.length = k;
    for (let i = 0; i < k; i++) {
      const p = L[i], t = p.life / p.max;
      this.pos[i * 3] = p.p.x; this.pos[i * 3 + 1] = p.p.y; this.pos[i * 3 + 2] = p.p.z;
      this.col[i * 3] = p.col.r; this.col[i * 3 + 1] = p.col.g; this.col[i * 3 + 2] = p.col.b;
      this.size[i] = p.s * (1 + p.grow * p.life);
      this.alpha[i] = p.a * (t < 0.12 ? t / 0.12 : 1) * (1 - t) ** (p.fade ?? 1.2);
      this.seed[i] = p.seed;
    }
    this.geo.setDrawRange(0, k);
    for (const n of ['position', 'color', 'size', 'alpha', 'seed']) this.geo.attributes[n].needsUpdate = true;
  }
}

export class Particles {
  constructor(scene, max = 1600) {
    this.max = max; this.list = [];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.castShadow = true;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    scene.add(this.mesh);
    this.cloud = new Soft(scene, 2600, false);  // duman, toz, buhar
    this.glow = new Soft(scene, 2600, true);    // ateş, kıvılcım, kor, ateşböceği
    this.scene = scene;
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.c = new THREE.Color(); this.sv = new THREE.Vector3();
    // patlama parlamaları için küçük ışık havuzu
    this.flashes = [0, 1, 2].map(() => { const l = new THREE.PointLight(0xffa040, 0, 14, 1.6); scene.add(l); return { l, t: 0, max: 1, i: 0 }; });
    this.fi = 0;
  }
  // görüntü ölçeği ve sis: her karede ana döngüden
  view(camera, renderer, fog, light = 1) {
    const s = renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
    for (const m of [this.cloud.mat, this.glow.mat]) {
      m.uniforms.uScale.value = s;
      if (fog) { m.uniforms.fogColor.value.copy(fog.color); m.uniforms.fogNear.value = fog.near; m.uniforms.fogFar.value = fog.far; }
    }
    this.cloud.mat.uniforms.uLight.value = light;
  }
  flash(pos, power = 1, color = 0xffa040) {
    const f = this.flashes[this.fi++ % this.flashes.length];
    f.l.color.set(color); f.l.position.copy(pos).setY(Math.max(pos.y, 0.6)); f.t = 0; f.max = 0.25 + 0.25 * power; f.i = 14 * power;
  }
  softP(sys, pos, n, o) {
    for (let i = 0; i < n; i++) {
      const sp = o.speed ?? 1, up = o.up ?? 1, a = Math.random() * Math.PI * 2, r = Math.random(), sd = o.spread ?? 0.3;
      sys.add({
        p: new THREE.Vector3(pos.x + (Math.random() - 0.5) * sd, pos.y + (Math.random() - 0.5) * sd, pos.z + (Math.random() - 0.5) * sd),
        v: new THREE.Vector3(Math.cos(a) * sp * r, up * (0.4 + Math.random() * 0.8), Math.sin(a) * sp * r),
        g: o.gravity ?? -0.5, life: 0, max: (o.life ?? 1) * (0.6 + Math.random() * 0.8),
        s: (o.size ?? 0.5) * (0.6 + Math.random() * 0.8), grow: o.grow ?? 0, drag: o.drag ?? 1, a: o.alpha ?? 1, fade: o.fade, seed: Math.random(),
        col: new THREE.Color(Array.isArray(o.color) ? o.color[Math.floor(Math.random() * o.color.length)] : (o.color ?? 0xffffff)),
      });
    }
  }
  emit(pos, n, o = {}) {
    if (o.glow) return this.softP(this.glow, pos, n, { ...o, size: (o.size ?? 0.15) * 3.2 });
    if (o.soft) return this.softP(this.cloud, pos, n, { ...o, size: (o.size ?? 0.2) * 3.4 });
    for (let i = 0; i < n; i++) {
      if (this.list.length >= this.max) this.list.shift();
      const sp = o.speed ?? 3, up = o.up ?? 3;
      const a = Math.random() * Math.PI * 2, r = Math.random();
      this.list.push({
        p: new THREE.Vector3(pos.x + (Math.random() - 0.5) * (o.spread ?? 0.3), pos.y + (Math.random() - 0.5) * (o.spread ?? 0.3), pos.z + (Math.random() - 0.5) * (o.spread ?? 0.3)),
        v: new THREE.Vector3(Math.cos(a) * sp * r, up * (0.4 + Math.random() * 0.8), Math.sin(a) * sp * r),
        g: o.gravity ?? 9, life: 0, max: (o.life ?? 1) * (0.6 + Math.random() * 0.8),
        s: (o.size ?? 0.15) * (0.6 + Math.random() * 0.8), grow: o.grow ?? 0, drag: o.drag ?? 0.5,
        col: new THREE.Color(Array.isArray(o.color) ? o.color[Math.floor(Math.random() * o.color.length)] : (o.color ?? 0xffffff)),
        rot: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6), spin: (Math.random() - 0.5) * 10
      });
    }
  }
  dust(pos, n = 14, color = [0xd8c8a8, 0xbfae8e, 0xe8dcc4]) {
    this.softP(this.cloud, pos, Math.ceil(n * 1.3), { color, speed: 2.4, up: 1.3, gravity: -0.3, life: 1.6, size: 0.75, grow: 0.9, drag: 2.4, alpha: 0.55, spread: 0.4 });
    this.emit(pos, Math.ceil(n / 3), { color, speed: 2, up: 2, gravity: 9, life: 0.6, size: 0.05, drag: 1 });
  }
  smoke(pos, n = 10) { this.softP(this.cloud, pos, Math.ceil(n * 1.4), { color: [0x7d7873, 0x938e88, 0x5f5a56, 0xa8a39c], speed: 0.6, up: 1.3, gravity: -0.6, life: 2.8, size: 0.8, grow: 0.7, drag: 1.2, alpha: 0.5, spread: 0.7 }); }
  debris(pos, n = 16, color = [0xb0623d, 0x8a4a2c, 0xd78a5a, 0x7b88d6]) { this.emit(pos, Math.ceil(n * 1.5), { color, speed: 4.5, up: 5, gravity: 14, life: 1.6, size: 0.11, drag: 0.2 }); }
  sparks(pos, n = 8) { this.softP(this.glow, pos, Math.ceil(n * 1.6), { color: [0xffd27a, 0xffa640, 0xfff3c0], speed: 3.4, up: 2.6, gravity: 8, life: 0.5, size: 0.16, drag: 0.6, alpha: 1, spread: 0.15 }); }
  splash(pos, n = 14) {
    this.emit(pos, n, { color: [0xbfe3ff, 0x8cc6f0, 0xffffff], speed: 1.8, up: 4.5, gravity: 14, life: 0.8, size: 0.09, drag: 0.3 });
    this.softP(this.cloud, pos, Math.ceil(n / 2), { color: [0xe8f4ff, 0xcfe6f7], speed: 1.2, up: 1, gravity: 0.5, life: 0.9, size: 0.5, grow: 0.8, drag: 2, alpha: 0.5 });
  }
  fire(pos, n = 4) {
    this.softP(this.glow, pos, Math.ceil(n * 1.5), { color: [0xff7a20, 0xffb030, 0xff4a10, 0xffd060], speed: 0.4, up: 1.7, gravity: -1.6, life: 0.75, size: 0.55, grow: -0.5, drag: 1, spread: 0.45, alpha: 0.85 });
    if (Math.random() < 0.35 * n) this.softP(this.glow, pos, 1, { color: [0xffc060, 0xff8a30], speed: 0.8, up: 2.4, gravity: -0.4, life: 1.4, size: 0.07, drag: 0.4, spread: 0.3 }); // kor
    if (Math.random() < 0.3 * n) this.softP(this.cloud, pos.clone().setY(pos.y + 0.5), 1, { color: [0x4a4540, 0x5f5a54], speed: 0.2, up: 1.2, gravity: -0.5, life: 2, size: 0.5, grow: 0.8, drag: 1, alpha: 0.35, spread: 0.3 });
  }
  // patlama: ateş topu + şok dalgası tozu + parlama
  blast(pos, power = 1) {
    this.flash(pos, power);
    this.softP(this.glow, pos, Math.ceil(26 * power), { color: [0xfff0a0, 0xffb040, 0xff6a10], speed: 3.2 * power, up: 1.8, gravity: -1, life: 0.55, size: 0.9, grow: 1.2, drag: 3, spread: 0.4 });
    this.softP(this.cloud, pos, Math.ceil(18 * power), { color: [0x3a3530, 0x55504a, 0x6f6a64], speed: 2.4 * power, up: 1.6, gravity: -0.8, life: 3, size: 1, grow: 0.9, drag: 1.8, alpha: 0.6, spread: 0.6 });
    const ring = pos.clone().setY(0.15);
    for (let i = 0; i < 18 * power; i++) { const a = (i / (18 * power)) * Math.PI * 2; this.softP(this.cloud, ring.clone().add(this.sv.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3)), 1, { color: [0xd8c8a8, 0xbfae8e], speed: 0, up: 0.2, gravity: 0, life: 1.2, size: 0.7, grow: 1.4, drag: 2.5, alpha: 0.5 }); const p = this.cloud.list[this.cloud.list.length - 1]; p.v.set(Math.cos(a) * 5 * power, 0.3, Math.sin(a) * 5 * power); }
    this.softP(this.glow, pos, Math.ceil(30 * power), { color: [0xffe0a0, 0xffa040], speed: 6, up: 5, gravity: 9, life: 0.9, size: 0.09, drag: 0.4 });
  }

  update(dt) {
    this.cloud.update(dt); this.glow.update(dt);
    for (const f of this.flashes) { f.t += dt; f.l.intensity = f.t < f.max ? f.i * (1 - f.t / f.max) ** 2 : 0; }
    const L = this.list; let k = 0;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; p.life += dt;
      if (p.life >= p.max) continue;
      p.v.multiplyScalar(Math.max(0, 1 - p.drag * dt)); p.v.y -= p.g * dt;
      p.p.addScaledVector(p.v, dt);
      if (p.p.y < 0.03 && p.g > 0) { p.p.y = 0.03; p.v.set(p.v.x * 0.5, -p.v.y * 0.25, p.v.z * 0.5); p.spin *= 0.5; }
      p.rot.x += p.spin * dt; p.rot.y += p.spin * dt * 0.7;
      L[k++] = p;
    }
    L.length = k;
    for (let i = 0; i < k; i++) {
      const p = L[i], t = p.life / p.max;
      const s = Math.max(0.001, p.s * (1 + p.grow * p.life) * (t > 0.7 ? (1 - t) / 0.3 : 1));
      this.q.setFromEuler(this.e.set(p.rot.x, p.rot.y, p.rot.z));
      this.m.compose(p.p, this.q, this.sv.set(s, s, s));
      this.mesh.setMatrixAt(i, this.m); this.mesh.setColorAt(i, p.col);
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// --- Ses ---
let ctx = null, master = null, noiseBuf = null, sfxBus = null, reverb = null;
export const audio = () => ({ ctx, master, reverb, noiseBuf });
export let muted = false;
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; }
export function audioInit() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // taş duvar yankısı: üretilmiş dürtü yanıtlı reverb
  const len = ctx.sampleRate * 1.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const ch = ir.getChannelData(c); for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3); }
  reverb = ctx.createConvolver(); reverb.buffer = ir;
  const wet = ctx.createGain(); wet.gain.value = 0.22; reverb.connect(wet).connect(master);
  sfxBus = ctx.createGain(); sfxBus.connect(master); sfxBus.connect(reverb);
  startAmbience();
}
// sürekli ortam sesleri: yağmur, gece cırcırböcekleri, kuşlar
let rainGain = null, ambT = 0;
export const ambience = { rain: 0, night: 0 };
function startAmbience() {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2800; f.Q.value = 0.4;
  rainGain = ctx.createGain(); rainGain.gain.value = 0; src.connect(f).connect(rainGain).connect(master); src.start();
  setInterval(() => {
    if (!ctx || muted) return;
    rainGain.gain.setTargetAtTime(ambience.rain * 0.12, ctx.currentTime, 0.8);
    ambT++;
    if (ambience.night > 0.5 && Math.random() < 0.5) { for (let i = 0; i < 3; i++) setTimeout(() => tone('sine', 4200 + Math.random() * 300, 4100, 0.04, 0.015), i * 70); }
    else if (ambience.night < 0.5 && !ambience.rain && Math.random() < 0.12) { const f0 = 2000 + Math.random() * 1500; tone('sine', f0, f0 * 1.4, 0.09, 0.02); setTimeout(() => tone('sine', f0 * 1.2, f0 * 0.9, 0.12, 0.02), 120); }
  }, 600);
}
function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function noise(dur, freq, q, peak, type = 'lowpass', vol = 1) {
  if (!ctx) return; const t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); env(g, t, 0.005, peak * vol, dur);
  s.connect(f).connect(g).connect(sfxBus || master); s.start(t); s.stop(t + dur + 0.05);
  return f;
}
function tone(type, f0, f1, dur, peak, vol = 1) {
  if (!ctx) return; const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, peak * vol, dur);
  o.connect(g).connect(sfxBus || master); o.start(t); o.stop(t + dur + 0.05);
}
export const sfx = {
  twang(v = 1) { tone('triangle', 420, 140, 0.25, 0.35, v); noise(0.12, 2500, 1, 0.25, 'bandpass', v); },
  creak(v = 1) { tone('sawtooth', 90, 60, 0.35, 0.12, v); noise(0.3, 600, 2, 0.3, 'lowpass', v); },
  thud(v = 1) { tone('sine', 120, 40, 0.35, 0.6, v); noise(0.25, 400, 1, 0.5, 'lowpass', v); },
  crash(v = 1) { noise(0.9, 900, 0.7, 0.7, 'lowpass', v); tone('sine', 90, 30, 0.6, 0.6, v); noise(0.4, 3000, 1, 0.2, 'bandpass', v); },
  hit(v = 1) { noise(0.12, 1800, 2, 0.4, 'bandpass', v); tone('square', 220, 90, 0.08, 0.1, v); },
  splash(v = 1) { noise(0.5, 1400, 0.8, 0.35, 'lowpass', v); },
  arrow(v = 1) { noise(0.08, 4000, 3, 0.15, 'bandpass', v); },
  coin(v = 1) { tone('square', 990, 990, 0.07, 0.08, v); setTimeout(() => tone('square', 1320, 1320, 0.12, 0.08, v), 70); },
  horn() { if (!ctx) return; [0, 0.55].forEach((d, i) => setTimeout(() => { tone('sawtooth', i ? 196 : 147, i ? 196 : 147, 0.9, 0.12); tone('sawtooth', i ? 294 : 220, i ? 294 : 220, 0.9, 0.06); }, d * 1000)); },
  fanfare() { if (!ctx) return; [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone('triangle', f, f, 0.35, 0.18), i * 140)); },
  bad() { tone('sawtooth', 300, 80, 0.8, 0.2); },
  click() { tone('square', 660, 660, 0.04, 0.06); },
  clang(v = 1) { tone('square', 1800, 1500, 0.18, 0.08, v); tone('triangle', 2600, 2400, 0.25, 0.08, v); noise(0.06, 5000, 2, 0.2, 'highpass', v); },
  swing(v = 1) { noise(0.18, 1200, 1.5, 0.25, 'bandpass', v); },
  cheer(v = 1) { if (!ctx) return; for (let i = 0; i < 6; i++) setTimeout(() => { const f = noise(0.7, 900 + Math.random() * 900, 3, 0.18, 'bandpass', v); if (f) f.frequency.linearRampToValueAtTime(1400 + Math.random() * 800, ctx.currentTime + 0.5); }, i * 60); },
  drum(v = 1) { tone('sine', 110, 45, 0.3, 0.5, v); noise(0.08, 300, 1, 0.3, 'lowpass', v); },
  boss() { if (!ctx) return; [0, 0.4, 0.8].forEach((d, i) => setTimeout(() => { tone('sawtooth', 73, 70, 1.2, 0.18); tone('sawtooth', 110 - i * 6, 104, 1.2, 0.1); sfx.drum(1); }, d * 1000)); },
  achieve() { if (!ctx) return; [784, 988, 1175, 1568].forEach((f, i) => setTimeout(() => tone('triangle', f, f, 0.25, 0.12), i * 90)); },
  climb(v = 1) { noise(0.05, 1500, 3, 0.1, 'bandpass', v); },
  build() { if (!ctx) return; for (let i = 0; i < 4; i++) setTimeout(() => { tone('square', 300, 200, 0.06, 0.08); noise(0.05, 2000, 2, 0.15, 'bandpass'); }, i * 160); }
};
