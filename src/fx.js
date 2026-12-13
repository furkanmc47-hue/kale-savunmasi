// Parçacıklar (toz, duman, kıvılcım, kıymık) ve WebAudio ile üretilen basit sesler.
import * as THREE from 'three';

export class Particles {
  constructor(scene, max = 600) {
    this.max = max; this.list = [];
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, transparent: true, depthWrite: false });
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    scene.add(this.mesh);
    this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.c = new THREE.Color();
  }
  emit(pos, n, o = {}) {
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
  dust(pos, n = 14, color = [0xd8c8a8, 0xbfae8e, 0xe8dcc4]) { this.emit(pos, n, { color, speed: 2.2, up: 1.6, gravity: -0.6, life: 1.4, size: 0.28, grow: 0.5, drag: 2 }); }
  smoke(pos, n = 10) { this.emit(pos, n, { color: [0x8a8580, 0x9d9892, 0x6f6a66], speed: 0.8, up: 1.4, gravity: -0.8, life: 2.2, size: 0.26, grow: 0.6, drag: 1.2, spread: 0.8 }); }
  debris(pos, n = 16, color = [0xb0623d, 0x8a4a2c, 0xd78a5a, 0x7b88d6]) { this.emit(pos, n, { color, speed: 4.5, up: 5, gravity: 14, life: 1.3, size: 0.13, drag: 0.2 }); }
  sparks(pos, n = 8) { this.emit(pos, n, { color: [0xffd27a, 0xffa640, 0xfff3c0], speed: 3, up: 2.5, gravity: 8, life: 0.45, size: 0.06, drag: 0.5 }); }
  splash(pos, n = 14) { this.emit(pos, n, { color: [0xbfe3ff, 0x8cc6f0, 0xffffff], speed: 1.8, up: 4.5, gravity: 14, life: 0.8, size: 0.12, drag: 0.3 }); }
  fire(pos, n = 4) { this.emit(pos, n, { color: [0xff7a20, 0xffb030, 0xff4a10], speed: 0.4, up: 1.6, gravity: -1.5, life: 0.7, size: 0.18, grow: -0.15, drag: 1, spread: 0.5 }); }

  update(dt) {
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
      this.m.compose(p.p, this.q, new THREE.Vector3(s, s, s));
      this.mesh.setMatrixAt(i, this.m); this.mesh.setColorAt(i, p.col);
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// --- Ses ---
let ctx = null, master = null, noiseBuf = null;
export let muted = false;
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.5; }
export function audioInit() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function env(g, t, a, peak, dur) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); }
function noise(dur, freq, q, peak, type = 'lowpass', vol = 1) {
  if (!ctx) return; const t = ctx.currentTime;
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); env(g, t, 0.005, peak * vol, dur);
  s.connect(f).connect(g).connect(master); s.start(t); s.stop(t + dur + 0.05);
  return f;
}
function tone(type, f0, f1, dur, peak, vol = 1) {
  if (!ctx) return; const t = ctx.currentTime;
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, peak * vol, dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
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
  click() { tone('square', 660, 660, 0.04, 0.06); }
};
