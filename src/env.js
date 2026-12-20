// Gece-gündüz ve hava durumu: gökyüzü, ışıklar, sis, meşaleler, yağmur.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { WALL_H, TIME_U, addCollider } from './world.js';

// el/az: gökyüzündeki güneş; lel: ışığın (güneş ya da ay) yüksekliği; envI: gökyüzünden gelen ortam ışığı
const PRESETS = {
  day:   { gain: 0.16, el: 42, az: -48, lel: 46, turb: 3.2, ray: 1.4, mie: 0.006, mieG: 0.82, cloud: 0.35, stars: 0, envI: 0.35, fog: 0xc9d9ea, sun: 0xfff0d8, si: 2.6, hi: 0.55, near: 45, far: 125, torch: 0, exp: 0.95 },
  dusk:  { gain: 0.55, el: 3.5, az: -78, lel: 12, turb: 6, ray: 2.6, mie: 0.012, mieG: 0.9, cloud: 0.45, stars: 0.15, envI: 0.06, fog: 0xc89878, sun: 0xff9050, si: 2.2, hi: 0.35, near: 35, far: 105, torch: 0.6, exp: 0.95 },
  night: { gain: 1, el: -5, az: -48, lel: 55, turb: 1.5, ray: 0.6, mie: 0.004, mieG: 0.8, cloud: 0.2, stars: 1, envI: 0.25, fog: 0x141a30, sun: 0x8fa8ff, si: 0.5, hi: 0.22, near: 14, far: 55, torch: 1, exp: 1.25 },
  dawn:  { gain: 0.5, el: 3.5, az: 78, lel: 12, turb: 5, ray: 2.4, mie: 0.01, mieG: 0.88, cloud: 0.4, stars: 0.1, envI: 0.08, fog: 0xd6aa98, sun: 0xffa868, si: 2.0, hi: 0.35, near: 35, far: 105, torch: 0.5, exp: 0.98 },
  rain:  { gain: 0.22, el: 30, az: -48, lel: 46, turb: 18, ray: 0.5, mie: 0.02, mieG: 0.7, cloud: 0.9, stars: 0, envI: 0.3, fog: 0x8a929c, sun: 0xdde4ee, si: 0.9, hi: 0.6, near: 22, far: 75, torch: 0.3, exp: 1.0 },
};
const KEYS = ['gain', 'el', 'az', 'lel', 'turb', 'ray', 'mie', 'mieG', 'cloud', 'stars', 'envI', 'si', 'hi', 'near', 'far', 'torch', 'exp'];
const lerpC = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
// 10 dakikalık gün: u=0..0.5 gündüz (5 dk), 0.5..1 gece (5 dk); geçişler şafak/akşam
const KF = [[0, 'dawn'], [0.06, 'day'], [0.44, 'day'], [0.5, 'dusk'], [0.56, 'night'], [0.94, 'night'], [1, 'dawn']];
const NIGHTW = { dawn: 0, day: 0, dusk: 0, night: 1 };
const sstep = x => x * x * (3 - 2 * x);
const _c1 = new THREE.Color(), _c2 = new THREE.Color();

export function createEnv(scene, renderer, W) {
  const cur = { ...PRESETS.day }; let from = { ...cur }, to = PRESETS.day, k = 1;
  let rainOn = 0, rainTarget = 0, clockU = 0.08, useClock = false;
  // gerçekçi gökyüzü (atmosfer saçılması) + yıldızlar
  scene.background = null;
  const sky = new Sky(); sky.scale.setScalar(380); scene.add(sky);
  const su = sky.material.uniforms; su.cloudSpeed.value = 0.00003;
  // gökyüzü HDR değerleri çok yüksek: parlaklığı ayarlanabilir yap
  su.uGain = { value: 1 };
  sky.material.fragmentShader = 'uniform float uGain;\n' + sky.material.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', 'gl_FragColor = vec4( texColor * uGain, 1.0 );');
  sky.material.needsUpdate = true;
  const sg = new THREE.BufferGeometry(), sp = [];
  for (let i = 0; i < 1800; i++) { const v = new THREE.Vector3().randomDirection(); if (v.y < 0.03) v.y = Math.abs(v.y) + 0.03; v.multiplyScalar(360); sp.push(v.x, v.y, v.z); }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  scene.add(stars);
  // gökyüzünden çevre ışığı / yansıma haritası
  const pmrem = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envSky = new Sky(); envSky.scale.setScalar(100); envSky.material = sky.material; envScene.add(envSky);
  let envRT = null;
  const sunDir = new THREE.Vector3(), lightDir = new THREE.Vector3();
  function applySky() {
    sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - cur.el), THREE.MathUtils.degToRad(cur.az));
    su.sunPosition.value.copy(sunDir); su.uGain.value = cur.gain; su.turbidity.value = cur.turb; su.rayleigh.value = cur.ray; su.mieCoefficient.value = cur.mie; su.mieDirectionalG.value = cur.mieG; su.cloudCoverage.value = cur.cloud;
    lightDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - cur.lel), THREE.MathUtils.degToRad(cur.az));
    W.sun.position.copy(W.sun.target.position).addScaledVector(lightDir, 45);
    stars.material.opacity = cur.stars;
    scene.environmentIntensity = cur.envI;
  }
  function bakeEnv() {
    const rt = pmrem.fromScene(envScene, 0, 0.1, 200);
    if (envRT) envRT.dispose(); envRT = rt; scene.environment = rt.texture;
  }
  // meşaleler (ön sur + kapı + saray)
  const torches = [];
  const tm = new THREE.MeshStandardMaterial({ color: 0x3a2a1c, roughness: 0.9 }), iron = new THREE.MeshStandardMaterial({ color: 0x2e2e33, roughness: 0.6, metalness: 0.5 });
  const fm = new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff7a20, emissiveIntensity: 2.5 });
  // her meşale ya yere ya da sur yürüyüş yoluna oturur (h: direk boyu)
  const spots = [[-4, WALL_H, 0.15, 0.5], [-2.2, WALL_H, 0.15, 0.5], [2.2, WALL_H, 0.15, 0.5], [4, WALL_H, 0.15, 0.5],
    [-1.35, 0, 3.0, 1.05], [1.35, 0, 3.0, 1.05], [-1.05, 0, -6.6, 0.95], [1.05, 0, -6.6, 0.95], [-1.6, 0, -21, 1.05], [1.6, 0, -21, 1.05]];
  for (const [x, y, z, h] of spots) {
    const g = new THREE.Group(); g.position.set(x, y, z);
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, h, 6), tm); st.position.y = h / 2; st.castShadow = true; g.add(st);
    if (y === 0) { const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.06, 8), iron); foot.position.y = 0.03; g.add(foot); addCollider(x, z, 0.12); }
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.04, 0.08, 8, 1, true), iron); bowl.material.side = THREE.DoubleSide; bowl.position.y = h + 0.02; g.add(bowl);
    const fl = new THREE.Mesh(new THREE.OctahedronGeometry(0.065), fm); fl.position.y = h + 0.1; g.add(fl);
    scene.add(g);
    torches.push({ g, fl, pos: new THREE.Vector3(x, y + h + 0.12, z) });
  }
  // bulutlar: yavaşça sürüklenen alçak poligon kümeler
  const cloudMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, flatShading: true, transparent: true, opacity: 0.94 });
  let envT = 0;
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    const c = new THREE.Group(), n = 3 + Math.floor(Math.random() * 4);
    for (let k = 0; k < n; k++) { const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1.6 + Math.random() * 1.6, 0), cloudMat); b.position.set(k * 2 - n, Math.random() * 1.2, (Math.random() - 0.5) * 2.2); b.scale.y = 0.6; b.castShadow = true; c.add(b); }
    c.position.set((Math.random() - 0.5) * 200, 26 + Math.random() * 10, (Math.random() - 0.5) * 180 - 10); c.rotation.y = Math.random() * 3;
    scene.add(c); clouds.push(c);
  }
  // yalnızca birkaç gerçek ışık (performans için)
  const lights = [[-3, WALL_H + 0.6, 0.6], [3, WALL_H + 0.6, 0.6], [0, 1.4, 1.2], [0, 1.2, -6.6]].map(([x, y, z]) => { const l = new THREE.PointLight(0xff9a40, 0, 9, 1.6); l.position.set(x, y, z); scene.add(l); return l; });
  // yağmur
  const N = 1400, pos = new Float32Array(N * 6);
  const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0xaab8cc, transparent: true, opacity: 0 }));
  rain.frustumCulled = false; scene.add(rain);
  const drops = Array.from({ length: N }, () => ({ x: (Math.random() - 0.5) * 60, y: Math.random() * 18, z: Math.random() * 60 - 25 }));

  return {
    torches,
    get rain() { return rainOn > 0.5; },
    get night() { return useClock ? clockU >= 0.5 : to === PRESETS.night; },
    sky,
    set(name, raining) {
      useClock = false; from = { ...cur }; to = raining && name === 'day' ? PRESETS.rain : PRESETS[name]; k = 0;
      rainTarget = raining ? 1 : 0;
    },
    // gerçek zamanlı gün döngüsü (u: 0..1)
    setClock(u, raining, now) { useClock = true; clockU = ((u % 1) + 1) % 1; rainTarget = raining ? 1 : 0; if (now) { rainOn = rainTarget; envT = 0; } },
    get torch() { return cur.torch; },
    get clockNight() { return clockU >= 0.5; },
    clouds,
    init() { applySky(); scene.fog.color.set(cur.fog); W.hemi.intensity = cur.hi; W.sun.intensity = cur.si; W.sun.color.set(cur.sun); renderer.toneMappingExposure = cur.exp; bakeEnv(); },
    update(dt, camera, fx, t) {
      TIME_U.value = t;
      for (const c of clouds) { c.position.x += dt * 0.7; if (c.position.x > 110) c.position.x = -110; }
      // ördekler
      for (const d of W.ducks) {
        d.u += d.dir * d.spd * dt; if (d.u > 1 || d.u < 0) { d.dir *= -1; d.u = Math.min(1, Math.max(0, d.u)); }
        const P = d.path, seg = d.u * (P.length - 1), i = Math.min(P.length - 2, Math.floor(seg)), f = seg - i;
        const x = P[i][0] + (P[i + 1][0] - P[i][0]) * f + Math.sin(t * 0.7 + d.bob) * 0.25, z = P[i][1] + (P[i + 1][1] - P[i][1]) * f + Math.cos(t * 0.6 + d.bob) * 0.25;
        const ox = d.d.position.x, oz = d.d.position.z; d.d.position.set(x, 0.03 + Math.sin(t * 2.4 + d.bob) * 0.012, z);
        if (Math.hypot(x - ox, z - oz) > 1e-4) d.d.rotation.y = Math.atan2(-(z - oz), x - ox);
        d.d.rotation.z = Math.sin(t * 2.4 + d.bob) * 0.06;
        if (Math.random() < dt * 1.5) fx.emit(d.d.position.clone().setY(0.03), 1, { soft: true, color: 0xe8f4ff, speed: 0.1, up: 0, gravity: 0, life: 1.2, size: 0.08, grow: 1.2, alpha: 0.4 });
      }
      // ortam parçacıkları: gündüz polen ve su parıltısı, gece ateşböcekleri
      const cp = camera.position, night = cur.torch > 0.7;
      if (!night && rainOn < 0.3 && Math.random() < dt * 10) fx.emit(new THREE.Vector3(cp.x + (Math.random() - 0.5) * 22, 0.4 + Math.random() * 2.5, cp.z + (Math.random() - 0.5) * 22), 1, { soft: true, color: [0xfff6d0, 0xffffff, 0xf2ffc8], speed: 0.25, up: 0.08, gravity: 0.01, life: 5, size: 0.018, drag: 0.05, alpha: 0.85, fade: 0.4 });
      if (night && Math.random() < dt * 9) fx.emit(new THREE.Vector3(cp.x + (Math.random() - 0.5) * 30, 0.25 + Math.random() * 1.4, cp.z + (Math.random() - 0.5) * 30), 1, { glow: true, color: [0xd8ff70, 0xfff080, 0xb0ff60], speed: 0.35, up: 0.15, gravity: 0, life: 3.5, size: 0.035, drag: 0.1, fade: 0.6 });
      if (cur.torch < 0.5 && rainOn < 0.3 && Math.random() < dt * 8) { const side = Math.random(); const p = side < 0.5 ? new THREE.Vector3((Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 1.2), 0.05, -11 + Math.random() * 12) : new THREE.Vector3((Math.random() - 0.5) * 14, 0.05, Math.random() < 0.5 ? 1 + Math.random() * 1.4 : -11 - Math.random() * 1.4); fx.emit(p, 1, { glow: true, color: 0xffffff, speed: 0, up: 0, gravity: 0, life: 0.5, size: 0.03, alpha: 0.9 }); }
      su.time.value = t;
      sky.position.copy(camera.position); stars.position.copy(camera.position);
      if (useClock) {
        // anahtar kareler arasında yumuşak geçiş
        let i = 0; while (i < KF.length - 2 && clockU > KF[i + 1][0]) i++;
        const [u0, a] = KF[i], [u1, b] = KF[i + 1], f = sstep(Math.min(1, Math.max(0, (clockU - u0) / (u1 - u0))));
        const A = PRESETS[a], B = PRESETS[b];
        for (const key of KEYS) cur[key] = A[key] + (B[key] - A[key]) * f;
        _c1.set(A.fog).lerp(_c2.set(B.fog), f); let fogC = _c1.getHex(); _c1.set(A.sun).lerp(_c2.set(B.sun), f); let sunC = _c1.getHex();
        const nw = NIGHTW[a] + (NIGHTW[b] - NIGHTW[a]) * f;
        // güneş doğudan batıya, gece ay
        const s = clockU < 0.5 ? clockU / 0.5 : clockU > 0.75 ? 0 : 1, ns = clockU < 0.5 ? (clockU < 0.25 ? 1 : 0) : (clockU - 0.5) / 0.5;
        const dEl = 3 + 52 * Math.sin(Math.PI * s), dAz = 80 - 160 * s, mAz = -70 + 140 * ns;
        cur.el = dEl + (-5 - dEl) * nw; cur.az = dAz + (mAz - dAz) * nw; cur.lel = Math.max(12, dEl) + (50 - Math.max(12, dEl)) * nw;
        // yağmur: gündüz yağmur ön ayarına, gece sadece bulut/sis
        rainOn += (rainTarget - rainOn) * Math.min(1, dt * 0.5);
        if (rainOn > 0.001) {
          const R = PRESETS.rain, w = rainOn * (1 - nw);
          for (const key of KEYS) if (key !== 'el' && key !== 'az' && key !== 'lel') cur[key] += (R[key] - cur[key]) * w;
          cur.cloud += (0.9 - cur.cloud) * rainOn; cur.stars *= 1 - rainOn * 0.8;
          fogC = _c1.set(fogC).lerp(_c2.set(R.fog), w).getHex(); sunC = _c1.set(sunC).lerp(_c2.set(R.sun), w).getHex();
        }
        cur.fog = fogC; cur.sun = sunC;
        scene.fog.color.set(cur.fog); scene.fog.near = cur.near; scene.fog.far = cur.far;
        W.sun.color.set(cur.sun); W.sun.intensity = cur.si; W.hemi.intensity = cur.hi;
        renderer.toneMappingExposure = cur.exp;
        applySky();
        envT -= dt; if (envT <= 0) { bakeEnv(); envT = 3; }
      } else if (k < 1) {
        k = Math.min(1, k + dt / 3);
        for (const key of KEYS) cur[key] = from[key] + (to[key] - from[key]) * k;
        cur.fog = lerpC(from.fog, to.fog, k).getHex(); cur.sun = lerpC(from.sun, to.sun, k).getHex();
        scene.fog.color.set(cur.fog); scene.fog.near = cur.near; scene.fog.far = cur.far;
        W.sun.color.set(cur.sun); W.sun.intensity = cur.si; W.hemi.intensity = cur.hi;
        renderer.toneMappingExposure = cur.exp;
        applySky();
        envT -= dt; if (envT <= 0 || k >= 1) { bakeEnv(); envT = 0.5; }
      }
      // meşaleler
      const tv = cur.torch;
      lights.forEach((l, i) => (l.intensity = tv * (i === 3 ? 0.45 : 1) * (5 + Math.sin(t * 13 + i * 2) * 0.8 + Math.sin(t * 7.3 + i) * 0.6)));
      for (const tc of torches) {
        tc.fl.scale.setScalar((0.75 + tv * 0.35) * (0.8 + Math.sin(t * 15 + tc.pos.x * 3) * 0.2));
        if (Math.random() < dt * (6 + tv * 10)) fx.emit(tc.pos, 1, { glow: true, color: [0xff7a20, 0xffb030, 0xffd060], speed: 0.1, up: 0.6, gravity: -1.2, life: 0.55, size: 0.07 + tv * 0.03, drag: 1, spread: 0.05, grow: -0.6 });
        if (Math.random() < dt * 1.5) fx.emit(tc.pos.clone().setY(tc.pos.y + 0.25), 1, { soft: true, color: [0x4a4540, 0x5a554f], speed: 0.05, up: 0.6, gravity: -0.3, life: 1.8, size: 0.07, grow: 1, alpha: 0.3 });
      }
      // yağmur
      if (!useClock) rainOn += (rainTarget - rainOn) * Math.min(1, dt * 0.8);
      rain.material.opacity = rainOn * 0.55; rain.visible = rainOn > 0.02;
      if (rain.visible) {
        const cx = camera.position.x, cz = camera.position.z;
        for (let i = 0; i < N; i++) {
          const d = drops[i]; d.y -= dt * 16;
          if (d.y < 0) { d.y = 14 + Math.random() * 4; d.x = cx + (Math.random() - 0.5) * 50; d.z = cz + (Math.random() - 0.3) * 50; }
          pos[i * 6] = d.x; pos[i * 6 + 1] = d.y; pos[i * 6 + 2] = d.z; pos[i * 6 + 3] = d.x + 0.03; pos[i * 6 + 4] = d.y + 0.35; pos[i * 6 + 5] = d.z + 0.05;
        }
        rg.attributes.position.needsUpdate = true;
        if (Math.random() < dt * 30 * rainOn) fx.emit(new THREE.Vector3(cx + (Math.random() - 0.5) * 30, 0.05, cz + Math.random() * 30), 1, { color: 0xcfe0f0, speed: 0.3, up: 0.8, gravity: 8, life: 0.25, size: 0.04 });
      }
    }
  };
}
