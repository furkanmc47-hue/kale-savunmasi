// Kale, hendek ve arazi: hepsi Kenney Castle Kit parçalarından kurulur.
import * as THREE from 'three';
import { model } from './assets.js';
import { figure, label } from './units.js';
import { placeWarDecor } from './decor.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const H = Math.PI / 2;
export const WS = 1.55;            // sur yükseklik çarpanı (büyük surlar)
export const WALL_H = 1.31 * WS;
export const WALK_Y = WALL_H - 0.4; // sur arkasındaki seğirdim yolu yüksekliği
// Avludan sura çıkan merdivenler: x |1.7..4.5|, z -1.85..-1.15 ; seğirdim yolu z -1.15..-0.5
const STAIR = { x0: 1.7, x1: 4.5, z0: -1.85, z1: -1.15 }, WALKW = { x: 4.5, z0: -1.15, z1: -0.5 };
const stairY = ax => Math.min(1, Math.max(0, (ax - STAIR.x0) / (STAIR.x1 - 0.2 - STAIR.x0))) * WALK_Y;
// Kale ızgarası: x -5..5, z -10..0 (1 birim = 1 karo). Ön sur z = 0, kapı x = 0.
export const CASTLE = { x0: -5, x1: 5, z0: -10, z1: 0 };
export const GATE_FRONT = new THREE.Vector3(0, 0, 0.5);
export const MOAT = { inner: 0.5, outer: 2.6 };
export const BACK_GATE_X = -2;
// Dış sur ve şehir ızgarası (genişletilmiş şehir)
export const OUTER = { x: 30, back: -64, front: 0 };
const CROSS = [-21, -38, -52];   // ara caddeler (z)
const AVES = [15, 23];            // yan bulvarlar (|x|) // şehre açılan arka kapı (saray tam arkayı kapattığı için yanda)

// Kralın baş harfi: tüm bayraklardaki amblem bu tek dokuyu paylaşır
const lc = document.createElement('canvas'); lc.width = lc.height = 128;
export const letterTex = new THREE.CanvasTexture(lc); letterTex.colorSpace = THREE.SRGBColorSpace;
export function setKingLetter(ch) {
  const x = lc.getContext('2d'); x.clearRect(0, 0, 128, 128);
  x.beginPath(); x.arc(64, 64, 61, 0, Math.PI * 2); x.fillStyle = '#e8b830'; x.fill();
  x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.fillStyle = '#2e3f9e'; x.fill();
  x.font = 'bold 78px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 6; x.strokeStyle = '#1a2260'; x.strokeText(ch, 64, 70); x.fillStyle = '#ffd34d'; x.fillText(ch, 64, 70);
  letterTex.needsUpdate = true;
}
setKingLetter('K');
const letterMat = new THREE.MeshStandardMaterial({ map: letterTex, alphaTest: 0.1, roughness: 0.9 });
// Bayrak modelinin yerel koordinatında amblem (x > 0: +X yüzü, x < 0: -X yüzü)
function emblem(m, y, z, size, xs) {
  for (const x of xs) { const p = new THREE.Mesh(new THREE.PlaneGeometry(size, size), letterMat); p.position.set(x, y, z); p.rotation.y = x > 0 ? H : -H; m.add(p); }
}

export function place(parent, name, x, y, z, ry = 0, s = 1) {
  const m = model(name);
  m.position.set(x, y, z); m.rotation.y = ry;
  if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(s[0], s[1], s[2]);
  parent.add(m);
  // yürüyen kral için çarpışma kutusu (yalnız zemindeki parçalar)
  if (y < 0.05) {
    const k = typeof s === 'number' ? s : s[0];
    let h = 0, bx = false;
    if (/^(wall|tower-square|tower-base|wall-corner)/.test(name) && name !== 'wall-doorway') { h = 0.5 * k; bx = true; }
    else if (name === 'tower-hexagon-base' || name === 'tower-slant-roof') h = 0.5 * k;
    else if (name.startsWith('rocks')) h = 0.38 * k;
    else if (name === 'tree-large' || name === 'tree-small') h = 0.12 * k; // yalnız gövde
    if (h) addCollider(x, z, h, bx);
  }
  return m;
}
const colliders = [], round = [];
// box: duvar/kule gibi kare yapılar; diğer her şey yuvarlak ve gövdesine yakın (krala yaklaşabilsin)
export function addCollider(x, z, h, box = false, ymax = 99) { if (box) colliders.push([x - h, x + h, z - h, z + h, ymax]); else round.push([x, z, h * 0.8, ymax]); }
// (x, z) noktasında r yarıçaplı bir yürüyen engele çarpar mı?
export function blocked(x, z, r, y = 0) {
  if (Math.abs(x) > 70 || z > 60 || z < -150) return true;
  const mo = MOAT.outer, mi = MOAT.inner, ax = Math.abs(x);
  const inOuter = ax < 5 + mo + r && z < mo + r && z > CASTLE.z0 - mo - r;
  const inInner = ax < 5 + mi - r && z < mi - r && z > CASTLE.z0 - mi + r;
  const onBridge = (ax < 0.6 && z > 0) || (Math.abs(x - BACK_GATE_X) < 0.72 && z < CASTLE.z0);
  if (inOuter && !inInner && !onBridge) return true; // hendek (köprüler hariç)
  for (const c of colliders) if (y < c[4] && x > c[0] - r && x < c[1] + r && z > c[2] - r && z < c[3] + r) return true;
  for (const c of round) { if (y >= c[3]) continue; const R = c[2] + r; if ((x - c[0]) ** 2 + (z - c[1]) ** 2 < R * R) return true; }
  return false;
}

// Bir kuleyi alttan üste parça parça dizer
function tower(g, x, z, parts, s = 1) {
  const heights = {
    'tower-square-base': 1.01, 'tower-square-base-color': 1.01, 'tower-square-mid': 1.01, 'tower-square-mid-windows': 1.01,
    'tower-square-mid-door': 1.01, 'tower-square-mid-open': 1.01, 'tower-square-mid-color': 0.2, 'tower-square-base-border': 0.45,
    'tower-base': 1.31, 'tower-hexagon-base': 1.31, 'tower-hexagon-mid': 0.46, 'tower-square': 1.31
  };
  let y = 0;
  for (const p of parts) { const [name, ry] = Array.isArray(p) ? p : [p, 0]; place(g, name, x, y, z, ry, s); y += (heights[name] ?? 0) * s; }
  return y;
}

function gradientSky() {
  const c = document.createElement('canvas'); c.width = 2; c.height = 256;
  const x = c.getContext('2d');
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.userData.draw = (top, mid, bot) => {
    const gr = x.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, top); gr.addColorStop(0.55, mid); gr.addColorStop(1, bot);
    x.fillStyle = gr; x.fillRect(0, 0, 2, 256); t.needsUpdate = true;
  };
  t.userData.draw('#5f8fd6', '#a9c9ee', '#f1dfc0');
  return t;
}

// Su, çimen ve bayrak gibi canlı şeylerin ortak zaman değeri
export const TIME_U = { value: 0 };
function waterTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d');
  x.fillStyle = '#3f86c2'; x.fillRect(0, 0, 256, 256);
  let sd = 5; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 70; i++) {
    const y0 = r() * 256, x0 = r() * 256, len = 30 + r() * 70;
    x.strokeStyle = r() < 0.5 ? 'rgba(170,215,245,0.45)' : 'rgba(40,95,150,0.35)'; x.lineWidth = 1 + r() * 2.5;
    for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) { x.beginPath(); for (let k = 0; k <= len; k += 4) { const px = x0 + k + ox, py = y0 + Math.sin(k * 0.12 + i) * 3 + oy; k ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(3, 3); return t;
}
function waveMaterial() {
  // Akan su: çok katmanlı dalga normalleri (yansıma/parıltı), kıyıda köpük, derin-sığ renk geçişi
  const m = new THREE.MeshStandardMaterial({ map: waterTexture(), color: 0xffffff, roughness: 0.06, metalness: 0.2, transparent: true, opacity: 0.94, envMapIntensity: 1.4 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = TIME_U;
    sh.vertexShader = 'uniform float uTime;\nvarying vec3 vWPos;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp0 = modelMatrix * vec4(position, 1.0);
      transformed.z += sin(wp0.x * 1.9 + uTime * 1.9) * 0.008 + sin(wp0.z * 2.4 - uTime * 1.5) * 0.007 + sin((wp0.x + wp0.z) * 3.7 + uTime * 2.6) * 0.004;`)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = 'uniform float uTime;\nvarying vec3 vWPos;\n' + `
      float sdBox(vec2 p, vec2 c, vec2 h) { vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float shoreDist(vec2 p) { // hendeğin iç (sur) ve dış (çimen) kıyısına uzaklık
        if (p.y < -20.0) return (1.15 - length(p - vec2(0.0, -45.0))) * 0.6; // meydan çeşmesi
        float di = sdBox(p, vec2(0.0, -5.0), vec2(5.5, 5.5));
        float do2 = -sdBox(p, vec2(0.0, -5.0), vec2(7.6, 7.6));
        return min(di, do2);
      }
    ` + sh.fragmentShader
      .replace('#include <map_fragment>', `
      vec2 fl = vec2(uTime * 0.035, uTime * 0.012);
      vec2 uvA = vMapUv + fl;
      vec2 uvB = vMapUv * 1.37 + vec2(-uTime * 0.021, uTime * 0.028);
      vec4 tx = mix(texture2D(map, uvA), texture2D(map, uvB), 0.5);
      float sd = shoreDist(vWPos.xz);
      float depth = smoothstep(0.0, 0.9, sd);
      vec3 shallow = vec3(0.30, 0.62, 0.66), deep = vec3(0.07, 0.25, 0.42);
      vec3 wcol = mix(shallow, deep, depth) * (0.75 + 0.5 * tx.rgb);
      // köpük: kıyı boyunca akan, kırık şerit
      float n1 = vnoise(vWPos.xz * 6.0 + vec2(uTime * 0.6, -uTime * 0.4));
      float n2 = vnoise(vWPos.xz * 13.0 - vec2(uTime * 0.9, uTime * 0.5));
      float band = 0.12 + 0.06 * sin(uTime * 1.4 + (vWPos.x + vWPos.z) * 2.0);
      float foam = (1.0 - smoothstep(band * 0.4, band, sd)) * smoothstep(0.35, 0.65, n1 * 0.6 + n2 * 0.4);
      foam += (1.0 - smoothstep(0.0, 0.035, sd)) * 0.7;
      // akıntı çizgileri
      float streak = smoothstep(0.82, 0.97, vnoise(vec2(vWPos.x * 1.2 + uTime * 0.5, vWPos.z * 9.0) + vec2(vWPos.z * 0.6, 0.0))) * 0.25;
      wcol = mix(wcol, vec3(0.93, 0.97, 1.0), clamp(foam + streak, 0.0, 1.0));
      diffuseColor.rgb *= wcol;
      float wFoam = clamp(foam, 0.0, 1.0);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.85, wFoam);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      {
        vec2 p = vWPos.xz; float t = uTime; vec2 g = vec2(0.0);
        vec2 d; float ph;
        d = normalize(vec2(1.0, 0.3));  ph = dot(d, p) * 2.1 + t * 1.6;  g += d * 2.1 * 0.040 * cos(ph);
        d = normalize(vec2(-0.4, 1.0)); ph = dot(d, p) * 3.3 + t * 2.1;  g += d * 3.3 * 0.028 * cos(ph);
        d = normalize(vec2(0.7, -0.8)); ph = dot(d, p) * 5.7 + t * 2.9;  g += d * 5.7 * 0.016 * cos(ph);
        d = normalize(vec2(-0.9, -0.2)); ph = dot(d, p) * 9.1 + t * 3.7; g += d * 9.1 * 0.009 * cos(ph);
        d = normalize(vec2(0.2, 0.9));  ph = dot(d, p) * 15.0 + t * 4.8; g += d * 15.0 * 0.005 * cos(ph);
        g += (vec2(vnoise(p * 7.0 + t * 0.8), vnoise(p * 7.0 - t * 0.7)) - 0.5) * 0.18;
        vec3 nW = normalize(vec3(-g.x, 1.0, -g.y));
        normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
      }`);
  };
  return m;
}
// Hendek kenarı barikatı: sivri kazıklar + yatay kirişler
function buildPalisade(g) {
  const lines = [];
  const X = 7.95, Z0 = -12.95, Zf = -0.7;
  lines.push([[-X, Zf], [-X, Z0]], [[X, Zf], [X, Z0]], [[-X, Z0], [-3.3, Z0]], [[-0.7, Z0], [X, Z0]]);
  const stakeGeo = new THREE.CylinderGeometry(0.045, 0.05, 1, 6); stakeGeo.translate(0, 0.5, 0);
  const tipGeo = new THREE.ConeGeometry(0.05, 0.16, 6); tipGeo.translate(0, 0.08, 0);
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5232, roughness: 1, flatShading: true });
  const tipMat = new THREE.MeshStandardMaterial({ color: 0x9a7048, roughness: 1, flatShading: true });
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x5e3e24, roughness: 1, flatShading: true });
  let total = 0; for (const [a, b] of lines) total += Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.2) + 1;
  const stakes = new THREE.InstancedMesh(stakeGeo, wood, total), tips = new THREE.InstancedMesh(tipGeo, tipMat, total);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  let sd = 17; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  let n = 0;
  for (const [a, b] of lines) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]), cnt = Math.ceil(len / 0.2), dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
    // dışa doğru eğim (hendekten uzağa)
    const nx = -dz, nz = dx, cx = (a[0] + b[0]) / 2, cz = (a[1] + b[1]) / 2;
    const out = (nx * cx + nz * (cz + 6)) > 0 ? 1 : -1;
    for (let i = 0; i <= cnt; i++) {
      const t = i / cnt, x = a[0] + (b[0] - a[0]) * t + (r() - 0.5) * 0.04, z = a[1] + (b[1] - a[1]) * t + (r() - 0.5) * 0.04;
      const h = 0.62 + r() * 0.3;
      e.set(nz * out * 0.28 + (r() - 0.5) * 0.08, 0, -nx * out * 0.28 + (r() - 0.5) * 0.08); q.setFromEuler(e);
      m.compose(v.set(x, -0.05, z), q, sc.set(1, h, 1)); stakes.setMatrixAt(n, m);
      const top = new THREE.Vector3(0, h, 0).applyQuaternion(q).add(v.set(x, -0.05, z));
      m.compose(top, q, sc.set(1, 1, 1)); tips.setMatrixAt(n, m); n++;
      if (i % 2 === 0) addCollider(x, z, 0.16);
    }
    // iki sıra yatay kiriş
    for (const y of [0.22, 0.5]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.07), beamMat);
      beam.position.set(cx + nx * out * y * 0.28, y, cz + nz * out * y * 0.28); beam.rotation.y = Math.atan2(-dz, dx); beam.castShadow = beam.receiveShadow = true; g.add(beam);
    }
  }
  stakes.count = tips.count = n; stakes.castShadow = tips.castShadow = stakes.receiveShadow = true;
  g.add(stakes, tips);
  // köşelerde çapraz dikenli engeller
  for (const [x, z] of [[-X - 0.5, -0.4], [X + 0.5, -0.4], [-X - 0.6, Z0 - 0.6], [X + 0.6, Z0 - 0.6]]) {
    const cg = new THREE.Group(); cg.position.set(x, 0.28, z); cg.rotation.y = r() * 3; g.add(cg);
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.3, 6), beamMat); bar.rotation.z = H; cg.add(bar);
    for (let k = 0; k < 4; k++) { const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.85, 5), wood); sp.position.x = -0.5 + k * 0.33; sp.rotation.set(k % 2 ? 0.7 : -0.7, 0, k % 2 ? 0.7 : -0.7); sp.castShadow = true; cg.add(sp); }
    addCollider(x, z, 0.5);
  }
}
// Arka kapıdaki kemerli tahta köprü (ördekler altından geçer)
const ARCH = { z0: -10.35, z1: -12.8, h: 0.5, base: 0.06, w: 1.55 };
const archT = z => (ARCH.z0 - z) / (ARCH.z0 - ARCH.z1);
// cy: yürüyenin şu anki yüksekliği (sur yolunun altından mı üstünden mi geçtiğini ayırt eder)
export function groundY(x, z, cy = 0) {
  const ax = Math.abs(x);
  if (z > STAIR.z0 && z < STAIR.z1 && ax > STAIR.x0 && ax < STAIR.x1) return stairY(ax);
  if (z >= WALKW.z0 && z < WALKW.z1 && ax < WALKW.x && cy > WALK_Y - 0.6) return WALK_Y;
  if (Math.abs(x - BACK_GATE_X) < ARCH.w / 2 + 0.05 && z < ARCH.z0 && z > ARCH.z1) return ARCH.base + ARCH.h * Math.sin(Math.PI * archT(z)) + 0.04;
  if (Math.abs(x) < 0.7 && z > 0.45 && z < MOAT.outer + 0.1) return 0.06;
  return 0;
}
function buildArchBridge(g, bx) {
  const deck = new THREE.MeshStandardMaterial({ color: 0xa8683e, roughness: 0.95, flatShading: true });
  const dark = new THREE.MeshStandardMaterial({ color: 0x6e4428, roughness: 1, flatShading: true });
  const stone = new THREE.MeshStandardMaterial({ color: 0xc9b08a, roughness: 1, flatShading: true });
  const yAt = t => ARCH.base + ARCH.h * Math.sin(Math.PI * t);
  const N = 14, len = ARCH.z0 - ARCH.z1, dz = len / N;
  for (let i = 0; i < N; i++) {
    const t0 = i / N, t1 = (i + 1) / N, za = ARCH.z0 - t0 * len, zb = ARCH.z0 - t1 * len, ya = yAt(t0), yb = yAt(t1);
    const plank = new THREE.Mesh(new THREE.BoxGeometry(ARCH.w, 0.06, Math.hypot(dz, yb - ya) + 0.02), i % 2 ? deck : dark);
    plank.position.set(bx + (Math.random() - 0.5) * 0.02, (ya + yb) / 2, (za + zb) / 2); plank.rotation.x = Math.atan2(yb - ya, dz);
    plank.castShadow = plank.receiveShadow = true; g.add(plank);
    // kemer kirişleri ve korkuluk
    for (const sx of [-1, 1]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, Math.hypot(dz, yb - ya) + 0.02), dark);
      beam.position.set(bx + sx * (ARCH.w / 2 - 0.02), (ya + yb) / 2 - 0.09, (za + zb) / 2); beam.rotation.x = plank.rotation.x; beam.castShadow = true; g.add(beam);
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, Math.hypot(dz, yb - ya) + 0.02), deck);
      rail.position.set(bx + sx * (ARCH.w / 2 - 0.03), (ya + yb) / 2 + 0.42, (za + zb) / 2); rail.rotation.x = plank.rotation.x; rail.castShadow = true; g.add(rail);
      if (i % 3 === 0 || i === N - 1) {
        const yp = i === N - 1 ? yb : ya, zp = i === N - 1 ? zb : za;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.08), dark); post.position.set(bx + sx * (ARCH.w / 2 - 0.03), yp + 0.2, zp); post.castShadow = true; g.add(post);
      }
    }
  }
  // iki uçta taş ayaklar
  for (const z of [ARCH.z0 + 0.05, ARCH.z1 - 0.05]) for (const sx of [-1, 1]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, 0.3), stone); b.position.set(bx + sx * (ARCH.w / 2 + 0.05), 0.12, z); b.castShadow = b.receiveShadow = true; g.add(b);
  }
}

// Hendekte yüzen ördekler
function buildDucks(g) {
  const ducks = [];
  const body = new THREE.MeshStandardMaterial({ color: 0xf4f0e6, roughness: 0.9, flatShading: true }), head = new THREE.MeshStandardMaterial({ color: 0x2f6b3a, roughness: 0.8, flatShading: true }), beak = new THREE.MeshStandardMaterial({ color: 0xf0a030, roughness: 0.8 });
  const path = [[-6.55, 0.6], [-6.55, -11.55], [6.55, -11.55], [6.55, 0.6]];
  for (let i = 0; i < 4; i++) {
    const d = new THREE.Group();
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.12), body); b.position.y = 0.05; d.add(b);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.08), body); tail.position.set(-0.11, 0.09, 0); tail.rotation.z = 0.5; d.add(tail);
    const hd = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.075, 0.075), i % 2 ? body : head); hd.position.set(0.08, 0.14, 0); d.add(hd);
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 0.04), beak); bk.position.set(0.13, 0.13, 0); d.add(bk);
    d.traverse(o => { if (o.isMesh) o.castShadow = true; });
    g.add(d); ducks.push({ d, path, u: i * 0.23 + 0.05, dir: i % 2 ? 1 : -1, spd: 0.018 + i * 0.004, bob: i * 1.7 });
  }
  return ducks;
}

// ---- Prosedürel dokular: çimen ve toprak yol ----
function noiseCanvas(w, h, base, spots, seed0) {
  let sd = seed0; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
  x.fillStyle = base; x.fillRect(0, 0, w, h);
  for (const [col, n, rmin, rmax, a] of spots) {
    x.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const px = r() * w, py = r() * h, rr = rmin + r() * (rmax - rmin);
      x.globalAlpha = a * (0.4 + r() * 0.6);
      // kenarlardan taşanları karşı tarafa da çiz (kesintisiz döşeme)
      for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { x.beginPath(); x.ellipse(px + ox, py + oy, rr, rr * (0.5 + r() * 0.6), r() * 3, 0, Math.PI * 2); x.fill(); }
    }
  }
  x.globalAlpha = 1; return { c, x, r };
}
function grassTexture() {
  const { c } = noiseCanvas(256, 256, '#86b25a', [
    ['#6f9c48', 90, 6, 22, 0.35], ['#9cc46a', 80, 5, 18, 0.3], ['#7aa84f', 400, 1, 3, 0.5], ['#a9cf72', 300, 0.6, 2, 0.45], ['#5f8a3e', 220, 0.6, 1.8, 0.4]], 11);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
function roadTexture() {
  const W = 128, Hh = 256;
  const { c, x, r } = noiseCanvas(W, Hh, '#b59a6a', [['#a08558', 160, 1, 5, 0.45], ['#c8ad7c', 140, 1, 4, 0.4], ['#8f7a52', 60, 0.8, 2, 0.6], ['#d6c098', 40, 0.6, 1.5, 0.5]], 23);
  // tekerlek izleri
  x.globalAlpha = 0.22; x.fillStyle = '#7d6744';
  for (const cx of [W * 0.33, W * 0.67]) for (let y = 0; y < Hh; y += 2) x.fillRect(cx - 5 + Math.sin(y * 0.05) * 1.5, y, 10, 2);
  x.globalAlpha = 1;
  // kenarlar çimene yumuşakça karışsın (saydamlık)
  const img = x.getImageData(0, 0, W, Hh), d = img.data;
  for (let px = 0; px < W; px++) for (let py = 0; py < Hh; py++) {
    const e = Math.min(px, W - 1 - px) / (W * 0.2) + (r() - 0.5) * 0.35 + Math.sin(py * 0.09 + px) * 0.1;
    d[(py * W + px) * 4 + 3] = Math.max(0, Math.min(255, e * 255));
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
// Şehir sokakları için arnavut kaldırımı (yuvarlak taşlar, koyu derz)
function cobbleTexture(base, seed) {
  const S2 = 256, c = document.createElement('canvas'); c.width = c.height = S2; const x = c.getContext('2d');
  let sd = seed; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#8f806a'; x.fillRect(0, 0, S2, S2);
  const n = 13, cs = S2 / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = (i + 0.5 + (j % 2) * 0.5) * cs + (r() - 0.5) * 4, cy = (j + 0.5) * cs + (r() - 0.5) * 4;
    const k = 0.9 + r() * 0.16, [br, bg, bb] = base;
    const col = `rgb(${br * k | 0},${bg * k | 0},${bb * k | 0})`;
    for (const ox of [-S2, 0, S2]) for (const oy of [-S2, 0, S2]) {
      x.fillStyle = col; x.beginPath(); x.ellipse(cx + ox, cy + oy, cs * (0.42 + r() * 0.06), cs * (0.4 + r() * 0.06), r() * 3, 0, 6.3); x.fill();
      x.fillStyle = 'rgba(255,248,230,0.08)'; x.beginPath(); x.ellipse(cx + ox - 2, cy + oy - 2, cs * 0.22, cs * 0.16, 0, 0, 6.3); x.fill();
    }
  }
  // yosun ve leke
  for (let k = 0; k < 60; k++) { x.globalAlpha = 0.1; x.fillStyle = r() < 0.5 ? '#4f6a35' : '#3a3026'; x.beginPath(); x.arc(r() * S2, r() * S2, 3 + r() * 10, 0, 6.3); x.fill(); }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
let cobbleMats = null;
// dünya ölçekli UV: aynı malzeme her boyutta düzgün döşenir (birleştirmede tek çizim)
function paved(w, d, x, y, z, kind = 'street', geo = null) {
  if (!cobbleMats) cobbleMats = {
    street: new THREE.MeshStandardMaterial({ map: cobbleTexture([186, 170, 142], 3), roughness: 0.95 }),
    square: new THREE.MeshStandardMaterial({ map: cobbleTexture([222, 210, 182], 9), roughness: 0.9 }),
  };
  const g2 = geo || new THREE.PlaneGeometry(w, d), uv = g2.attributes.uv, sc = kind === 'street' ? 1.4 : 1.8;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / sc, uv.getY(i) * d / sc);
  const m = new THREE.Mesh(g2, cobbleMats[kind]); m.rotation.x = -H; m.position.set(x, y, z); m.receiveShadow = true; return m;
}
// Avlu için taş döşeme (düzensiz kesme taşlar, derz ve aşınma)
function flagstoneTexture() {
  const S2 = 256, c = document.createElement('canvas'); c.width = c.height = S2; const x = c.getContext('2d');
  let sd = 5; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  x.fillStyle = '#8a7c66'; x.fillRect(0, 0, S2, S2);
  const rows = 8, rh = S2 / rows;
  for (let j = 0; j < rows; j++) {
    let px = -r() * 30;
    while (px < S2) {
      const w = 26 + r() * 30, base = 180 + r() * 40;
      const col = `rgb(${base + 10 | 0},${base - 2 | 0},${base - 25 | 0})`;
      for (const ox of [0, S2, -S2]) { x.fillStyle = col; x.fillRect(px + ox + 1.5, j * rh + 1.5, w - 3, rh - 3); }
      // aşınma lekeleri
      for (let k = 0; k < 6; k++) { x.globalAlpha = 0.12; x.fillStyle = r() < 0.5 ? '#6f634f' : '#efe2c8'; x.beginPath(); x.ellipse(px + r() * w, j * rh + r() * rh, 2 + r() * 6, 1 + r() * 3, r() * 3, 0, 6.3); x.fill(); x.globalAlpha = 1; }
      px += w;
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}

// ---------------- Saray önü: kırmızı halı, basamaklı kürsü, taht, muhafızlar, sancaklar, mangallar ----------------
function buildPalace(g) {
  const gold = new THREE.MeshStandardMaterial({ color: 0xe6b42c, roughness: 0.28, metalness: 0.9 });
  const velvet = new THREE.MeshStandardMaterial({ color: 0x9a1b22, roughness: 0.95 });
  const velvetD = new THREE.MeshStandardMaterial({ color: 0x6e1218, roughness: 0.95 });
  const stone = new THREE.MeshStandardMaterial({ color: 0xd8d0c0, roughness: 0.75 });
  const stoneD = new THREE.MeshStandardMaterial({ color: 0xa8a090, roughness: 0.85 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2c2c30, roughness: 0.5, metalness: 0.7 });
  const glowM = new THREE.MeshStandardMaterial({ color: 0xffc070, emissive: 0xff9a40, emissiveIntensity: 0.4, roughness: 0.4 }); glowM.userData.live = true; // gece parlaklığı değişir: birleştirmede ayrı kalsın
  const add = (geo, m, x, y, z, cs = true) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = cs; o.receiveShadow = true; g.add(o); return o; };
  const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const fires = [];
  // halı (kürsüden ön kapıya), altın kenarlı
  const cz0 = -6.8, cz1 = -0.55, cl = cz1 - cz0, cm = (cz0 + cz1) / 2;
  add(B(0.62, 0.012, cl), velvet, 0, 0.016, cm, false);
  for (const sx of [-1, 1]) add(B(0.04, 0.014, cl), gold, sx * 0.29, 0.017, cm, false);
  for (let z = cz0 + 0.6; z < cz1 - 0.3; z += 1.2) { const d = add(B(0.12, 0.014, 0.12), gold, 0, 0.018, z, false); d.rotation.y = Math.PI / 4; }
  // basamaklı kürsü
  add(B(1.6, 0.06, 1.1), stoneD, 0, 0.03, -7.3);
  add(B(1.2, 0.06, 0.8), stone, 0, 0.09, -7.35);
  add(B(1.22, 0.012, 0.82), velvet, 0, 0.125, -7.35);
  for (const sx of [-1, 1]) add(B(0.03, 0.016, 0.82), gold, sx * 0.6, 0.128, -7.35);
  // taht: yüksek sırt, kadife yastık, kolçaklar, taç süsü
  add(B(0.5, 0.06, 0.38), gold, 0, 0.3, -7.42);
  add(B(0.44, 0.05, 0.32), velvetD, 0, 0.345, -7.41);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(new THREE.CylinderGeometry(0.025, 0.02, 0.17, 8), gold, sx * 0.21, 0.2, -7.42 + sz * 0.15);
  add(B(0.5, 0.9, 0.07), gold, 0, 0.72, -7.62);
  add(B(0.36, 0.66, 0.02), velvet, 0, 0.7, -7.58);
  for (const sx of [-1, 1]) { add(B(0.06, 0.14, 0.34), gold, sx * 0.25, 0.4, -7.44); add(new THREE.SphereGeometry(0.035, 10, 8), gold, sx * 0.25, 0.48, -7.28); add(new THREE.ConeGeometry(0.04, 0.16, 8), gold, sx * 0.25, 1.24, -7.62); add(new THREE.SphereGeometry(0.035, 10, 8), gold, sx * 0.25, 1.15, -7.62); }
  add(new THREE.ConeGeometry(0.07, 0.24, 4), gold, 0, 1.29, -7.62);
  add(new THREE.OctahedronGeometry(0.05), new THREE.MeshStandardMaterial({ color: 0xd0203a, emissive: 0x600010, roughness: 0.1, metalness: 0.3 }), 0, 1.06, -7.57);
  addCollider(0, -7.4, 0.42);
  // sancaklar (kürsünün iki yanında)
  for (const sx of [-1, 1]) {
    const x = sx * 0.78, z = -7.72;
    add(new THREE.CylinderGeometry(0.02, 0.025, 1.9, 8), iron, x, 0.95, z);
    add(new THREE.SphereGeometry(0.04, 10, 8), gold, x, 1.92, z);
    add(B(0.34, 0.02, 0.02), gold, x, 1.78, z + 0.02);
    const cl2 = add(B(0.3, 0.95, 0.012), velvet, x, 1.28, z + 0.03);
    add(B(0.06, 0.95, 0.014), gold, x, 1.28, z + 0.035);
    add(B(0.3, 0.05, 0.014), gold, x, 1.0, z + 0.035);
    add(new THREE.ConeGeometry(0.15, 0.14, 4), velvet, x, 0.74, z + 0.03).rotation.set(Math.PI, Math.PI / 4, 0);
    cl2.userData.sway = sx;
  }
  // kraliyet muhafızları
  const guards = [];
  for (const sx of [-1, 1]) {
    const gd = figure('sovalye'); gd.position.set(sx * 1.0, 0, -7.35); gd.scale.setScalar(1.35); g.add(gd);
    gd.userData.armR.rotation.x = -0.25; guards.push(gd); addCollider(sx * 1.0, -7.35, 0.16);
  }
  // halı boyunca mangallı sütunlar
  for (const z of [-5.5, -3.7]) for (const sx of [-1, 1]) {
    const x = sx * 0.82;
    add(B(0.3, 0.08, 0.3), stoneD, x, 0.04, z);
    add(new THREE.CylinderGeometry(0.1, 0.11, 0.72, 12), stone, x, 0.44, z);
    add(new THREE.CylinderGeometry(0.135, 0.1, 0.06, 12), gold, x, 0.83, z);
    add(new THREE.CylinderGeometry(0.16, 0.08, 0.1, 12, 1, true), iron, x, 0.91, z).material.side = THREE.DoubleSide;
    add(new THREE.OctahedronGeometry(0.07), glowM, x, 0.93, z, false);
    fires.push(new THREE.Vector3(x, 0.95, z)); addCollider(x, z, 0.16);
  }
  // çiçekli saksılar ve şimşir
  const leaf = new THREE.MeshStandardMaterial({ color: 0x3f7a34, roughness: 0.9 }), pot = new THREE.MeshStandardMaterial({ color: 0xb0603a, roughness: 0.8 });
  const flowerM = [0xe84a6a, 0xf2d24a, 0xf4f0e8, 0xb46ae0].map(c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 }));
  for (const [x, z] of [[-1.25, -4.6], [1.25, -4.6], [1.55, -6.2], [-1.3, -6.15]]) {
    add(new THREE.CylinderGeometry(0.17, 0.13, 0.2, 10), pot, x, 0.1, z);
    add(new THREE.SphereGeometry(0.19, 10, 8), leaf, x, 0.3, z).scale.y = 0.8;
    for (let k = 0; k < 7; k++) { const a = k * 0.9 + x, rr = 0.08 + (k % 3) * 0.04; add(new THREE.SphereGeometry(0.03, 6, 5), flowerM[(k + Math.round(x * 3)) & 3], x + Math.cos(a) * rr, 0.4 + (k % 2) * 0.04, z + Math.sin(a) * rr, false); }
    addCollider(x, z, 0.18);
  }
  // saray cephesinde fenerler (gece parlar)
  const lantern = [];
  for (const sx of [-1, 1]) {
    const x = sx * 0.5, z = -7.66;
    add(B(0.03, 0.03, 0.12), iron, x, 1.32, z + 0.06);
    add(B(0.11, 0.02, 0.11), iron, x, 1.27, z + 0.12);
    const gl = add(new THREE.CylinderGeometry(0.045, 0.045, 0.13, 6), glowM, x, 1.19, z + 0.12, false);
    add(new THREE.ConeGeometry(0.07, 0.06, 6), iron, x, 1.29, z + 0.12);
    lantern.push(gl);
  }
  return { fires, guards, glowM };
}

let roadTex;
function roadMesh(width, len, cx, cz) {
  roadTex = roadTex || roadTexture();
  const t = roadTex.clone(); t.needsUpdate = true; t.repeat.set(1, len / (width * 2));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(width, len), new THREE.MeshStandardMaterial({ map: t, roughness: 1, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
  m.rotation.x = -H; m.position.set(cx, 0.012, cz); m.receiveShadow = true; m.renderOrder = 1; return m;
}
// Çimen öbekleri ve çiçekler (tek çizimde binlercesi)
function scatterGrass(g, okFn) {
  let sd = 99; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const tuftGeo = new THREE.ConeGeometry(0.045, 0.28, 3); tuftGeo.translate(0, 0.14, 0);
  const tuftMat = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
  tuftMat.onBeforeCompile = sh => {
    sh.uniforms.uTime = TIME_U;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 ip = instanceMatrix[3];
      float sw = (sin(uTime * 2.1 + ip.x * 0.6 + ip.z * 0.45) + 0.5 * sin(uTime * 3.3 + ip.x * 1.3)) * 0.05 * (position.y / 0.28);
      transformed.x += sw; transformed.z += sw * 0.6;`);
  };
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, 5200);
  const flowerGeo = new THREE.IcosahedronGeometry(0.06, 0);
  const flowers = new THREE.InstancedMesh(flowerGeo, new THREE.MeshStandardMaterial({ roughness: 0.8 }), 700);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), col = new THREE.Color();
  const greens = [0x6f9c48, 0x86b25a, 0x5f8a3e, 0x9cc46a, 0x7aa84f], petals = [0xffffff, 0xffe066, 0xff8a7a, 0xc9a0ff, 0xffb3d9];
  let n = 0, f = 0, tries = 0;
  while ((n < tufts.count || f < flowers.count) && tries++ < 60000) {
    const ang = r() * Math.PI * 2, rad = 4 + Math.sqrt(r()) * 95;
    const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad - 10;
    if (!okFn(x, z)) continue;
    // öbek: birkaç sap birlikte
    const k = 2 + Math.floor(r() * 4);
    for (let j = 0; j < k && n < tufts.count; j++) {
      const px = x + (r() - 0.5) * 0.35, pz = z + (r() - 0.5) * 0.35, s = 0.6 + r() * 0.9;
      e.set((r() - 0.5) * 0.5, r() * 6.28, (r() - 0.5) * 0.5); q.setFromEuler(e);
      m.compose(new THREE.Vector3(px, 0, pz), q, new THREE.Vector3(s, s * (0.7 + r() * 0.8), s));
      tufts.setMatrixAt(n, m); tufts.setColorAt(n, col.setHex(greens[Math.floor(r() * greens.length)])); n++;
    }
    if (r() < 0.16 && f < flowers.count) {
      const s = 0.7 + r() * 0.6;
      m.compose(new THREE.Vector3(x + 0.2, 0.2 + r() * 0.08, z), q.identity(), new THREE.Vector3(s, s, s));
      flowers.setMatrixAt(f, m); flowers.setColorAt(f, col.setHex(petals[Math.floor(r() * petals.length)])); f++;
    }
  }
  tufts.count = n; flowers.count = f;
  tufts.receiveShadow = flowers.receiveShadow = true;
  g.add(tufts, flowers);
}

export function buildWorld(scene) {
  scene.background = gradientSky();
  scene.fog = new THREE.Fog(0xcfdcec, 45, 110);

  const hemi = new THREE.HemisphereLight(0xdfeaff, 0x6b7a4a, 1.25); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1dc, 2.4);
  sun.position.set(-18, 30, 16); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -40; sc.right = 40; sc.top = 42; sc.bottom = -42; sc.near = 1; sc.far = 120;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0, 4); scene.add(sun, sun.target);

  const g = new THREE.Group(); scene.add(g);

  // --- Zemin ---
  const gt = grassTexture(); gt.repeat.set(70, 70);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
  ground.rotation.x = -H; ground.receiveShadow = true; g.add(ground);
  // Hendek (kaleyi saran su)
  const { x0, x1, z0, z1 } = CASTLE, mi = MOAT.inner, mo = MOAT.outer;
  const water = waveMaterial(); waterMat = water;
  const bank = new THREE.MeshStandardMaterial({ color: 0x6f8f45, roughness: 1 });
  const strip = (cx, cz, w, d) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.5, d + 0.5), bank); b.rotation.x = -H; b.position.set(cx, 0.005, cz); b.receiveShadow = true; g.add(b);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d, Math.ceil(w * 3), Math.ceil(d * 3)), water); m.rotation.x = -H; m.position.set(cx, 0.02, cz); m.receiveShadow = true; g.add(m); return m;
  };
  const W = (x1 - x0) + 1 + 2 * mo, D = mo - mi;
  const waters = [
    strip(0, z1 + (mi + mo) / 2, W, D), strip(0, z0 - (mi + mo) / 2, W, D),
    strip(x0 - (mi + mo) / 2, (z0 + z1) / 2, D, (z1 - z0) + 1 + 2 * mi),
    strip(x1 + (mi + mo) / 2, (z0 + z1) / 2, D, (z1 - z0) + 1 + 2 * mi)
  ];
  // Avlu taş zemini
  const yt = flagstoneTexture(); yt.repeat.set(4, 4);
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 1, z1 - z0 + 1), new THREE.MeshStandardMaterial({ map: yt, color: 0xf2e6d0, roughness: 0.92 }));
  yard.rotation.x = -H; yard.position.set(0, 0.01, (z0 + z1) / 2); yard.receiveShadow = true; g.add(yard);
  // Kapıya giden toprak yol
  g.add(roadMesh(3.0, 170, 0, mo + 85));
  // İndirilmiş asma köprü
  place(g, 'bridge-draw', 0, 0.09, mi - 0.02, H, [mo - mi + 0.25, 1, 1.4]);

  // --- Surlar ---
  for (let x = x0 + 1; x <= x1 - 1; x++) {
    if (Math.abs(x) > 1) place(g, 'wall', x, 0, z1, H, [1, WS, 1]);
    if (Math.abs(x - BACK_GATE_X) > 1) place(g, 'wall', x, 0, z0, H, [1, WS, 1]);
  }
  for (let z = z0 + 1; z <= z1 - 1; z++) { place(g, 'wall', x0, 0, z, 0, [1, WS, 1]); place(g, 'wall', x1, 0, z, 0, [1, WS, 1]); }

  // Kapı: iki yarım kapı kemeri + demir parmaklık
  place(g, 'wall-doorway', 0, 0, z1, H, [1, WS, 1]);
  place(g, 'wall-doorway', 0, 0, z1, -H, [1, WS, 1]);
  const portcullis = place(g, 'metal-gate', 0, 0, z1 + 0.05, H, [1, WS, 1]);
  portcullis.position.y = 0.55 * WS; // açık (yukarıda)
  // Şehre açılan arka kapı ve köprüsü
  grandGate(g, BACK_GATE_X, z0, 2, 1.4, 1.15);
  buildArchBridge(g, BACK_GATE_X);
  const bpath = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 3), new THREE.MeshStandardMaterial({ color: 0x9c8a68, roughness: 1 }));
  bpath.rotation.x = -H; bpath.position.set(BACK_GATE_X / 2, 0.013, z0 - mo - 1.2); bpath.rotation.z = 0.5; bpath.receiveShadow = true; g.add(bpath);

  // Kapı kuleleri
  // kapı kuleleri sur hizasında (balistadan bakarken görüşü kapatmasın)
  const gateTowerTop = tower(g, -1, z1, ['tower-square-base', 'tower-square-mid', 'tower-square-top']);
  tower(g, 1, z1, ['tower-square-base', 'tower-square-mid', 'tower-square-top']);
  // Köşe kuleleri (büyük, dört katlı)
  const corners = [[x0, z1], [x1, z1], [x0, z0], [x1, z0]];
  // ön köşeler alçak (görüş açık), arka köşeler yüksek
  const cornerTops = corners.map(([x, z]) => z === z1 ? tower(g, x, z, ['tower-square-base', 'tower-square-mid', 'tower-square-top']) : tower(g, x, z, ['tower-square-base', 'tower-square-mid', 'tower-square-mid-windows', 'tower-square-mid-windows', 'tower-square-top-roof-high'], 1.45));
  // Yan orta kuleler (okçu yerleri)
  const sideTops = [];
  for (const x of [x0, x1]) sideTops.push(new THREE.Vector3(x, tower(g, x, -5, ['tower-square-base', 'tower-square-mid-door', 'tower-square-top'], 1.35) + 0.3, -5));
  buildWallWalk(g);
  // Ön sur üstündeki okçu yerleri
  const frontArchers = [new THREE.Vector3(-3.2, WALL_H, z1), new THREE.Vector3(3.2, WALL_H, z1)];

  // Bayraklar ve flamalar
  for (const x of [-1, 1]) emblem(place(g, 'flag-banner-long', x, 0.35, z1 + 0.52, -H, 1.0), 1.36, 0, 0.44, [0.05]);
  for (const x of [-3, 3]) emblem(place(g, 'flag-banner-short', x, 0.9, z1 + 0.52, -H, 1.0), 0.5, 0, 0.42, [0.05]);
  corners.forEach(([x, z], i) => { if (z !== z1) emblem(place(g, 'flag', x, cornerTops[i] + 1.35 * 1.45 - 0.15, z, -H, 1.0), 0.7, -0.2, 0.26, [0.06, -0.06]); });

  // Ana kale (avlunun arkasında)
  // Büyük şato: yedi katlı ana kule, yan kuleler, kanatlar ve arka kapıya açılan kemerli geçit (şehre yol)
  const KZ = -8.9, sand = new THREE.MeshStandardMaterial({ color: 0xe6dccb, roughness: 0.8 }), blue = new THREE.MeshStandardMaterial({ color: 0x3d55c4, roughness: 0.7 });
  const MW = 'tower-square-mid-windows', MD = 'tower-square-mid';
  const KS = 2.2;
  const keepTop = tower(g, 0, KZ, ['tower-square-base-color', MW, MD, MW, MW, MD, MW], KS);
  place(g, 'tower-square-roof', 0, keepTop, KZ, 0, KS);
  emblem(place(g, 'flag-wide', 0, keepTop + 2.01 * KS - 0.05, KZ, -H, 1.6), 0.68, 0, 0.32, [0.06, -0.06]);
  // sağ yan kule (beş kat)
  const rt = tower(g, 2.15, KZ, ['tower-square-base-color', MW, MW, MD, MW], 1.6);
  place(g, 'tower-square-top-roof-high-windows', 2.15, rt, KZ, 0, 1.6);
  emblem(place(g, 'flag', 2.15, rt + 1.35 * 1.6 - 0.15, KZ, -H, 1.0), 0.7, -0.2, 0.26, [0.06, -0.06]);
  // sol: kemerli geçit (avlu ↔ arka kapı ↔ şehir), üstünde iki kat
  const GX = BACK_GATE_X, GS = 1.8;
  place(g, 'wall-doorway', GX, 0, KZ, H, GS); place(g, 'wall-doorway', GX, 0, KZ, -H, GS);
  let gy = 1.31 * GS;
  for (const p of [MW, MW]) { place(g, p, GX, gy, KZ, 0, GS); gy += 1.01 * GS; }
  place(g, 'tower-square-top-roof-high', GX, gy, KZ, 0, GS);
  // dış kanatlar (dört kat)
  for (const sx of [-1, 1]) {
    const wx = sx * 3.75, ws = 1.4;
    const wt = tower(g, wx, KZ, ['tower-square-base-color', MW, MW, MW], ws);
    place(g, 'tower-square-top-roof-high-windows', wx, wt, KZ, 0, ws);
    emblem(place(g, 'flag', wx, wt + 1.35 * ws - 0.15, KZ, -H, 0.9), 0.7, -0.2, 0.26, [0.06, -0.06]);
  }
  // üst katlarda kuleleri bağlayan kapalı köprüler
  for (const [x, w, y] of [[1.15, 0.5, 6.2], [-1.15, 0.5, 6.2], [2.95 + 0.05, 0.4, 4.6], [-2.95 - 0.05, 0.4, 4.6]]) {
    const br = new THREE.Mesh(new THREE.BoxGeometry(w, 0.8, 1.0), sand); br.position.set(x, y, KZ); br.castShadow = br.receiveShadow = true; g.add(br);
    const rf = new THREE.Mesh(new THREE.ConeGeometry(0.7, 0.55, 4), blue); rf.position.set(x, y + 0.67, KZ); rf.rotation.y = Math.PI / 4; rf.scale.set(w, 1, 1.1); rf.castShadow = true; g.add(rf);
  }
  // Saray kapısında tahtında oturan kral
  const palace = buildPalace(g);
  const king = figure('kral'); king.position.set(0, 0.12, -7.3); king.scale.setScalar(1.5); g.add(king);
  const kingLabel = label('Kral'); kingLabel.position.set(0, 1.35, -7.3); g.add(kingLabel);
  place(g, 'rocks-small', 3.4, 0, -6.6, 2, 0.6);

  addCollider(2.4, -3.4, 0.75); // avludaki mancınık
  // Oyuncunun balistası: kapı üstünde
  const ballistaPos = new THREE.Vector3(0, WALL_H, z1 - 0.05);
  // Avludaki mancınık
  const catapultPos = new THREE.Vector3(2.4, 0.02, -3.4);

  // --- Arazi süsleri (yoldan ve savaş alanının ortasından uzak) ---
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const deco = [];
  const free = (x, z, r) => {
    if (x > x0 - mo - 2.5 && x < x1 + mo + 2.5 && z > z0 - mo - 2.5 && z < z1 + mo + 3) return false;
    if (Math.abs(x) < 2.8 && z > 0) return false;
    if (Math.abs(x) < 2.6 && z < OUTER.back + 1) return false; // arka yol
    if (Math.abs(x) < OUTER.x + 2 && z < 1.8 && z > OUTER.back - 2) return false; // dış surun içi (şehir)
    for (const d of deco) if ((d.x - x) ** 2 + (d.z - z) ** 2 < (d.r + r) ** 2) return false;
    return true;
  };
  const scatter = (n, names, rmin, rmax, zoneFn, scale) => {
    let tries = 0;
    while (n > 0 && tries++ < 4000) {
      const ang = rnd() * Math.PI * 2, rad = rmin + rnd() * (rmax - rmin);
      const x = Math.cos(ang) * rad, z = Math.sin(ang) * rad - 4;
      if (zoneFn && !zoneFn(x, z)) continue;
      const s = scale[0] + rnd() * (scale[1] - scale[0]);
      if (!free(x, z, 0.8 * s)) continue;
      deco.push({ x, z, r: 0.8 * s });
      place(g, names[Math.floor(rnd() * names.length)], x, 0, z, rnd() * 6.28, s); n--;
    }
  };
  // Savaş alanında (önde) seyrek, yan ve arkada sık orman
  const field = (x, z) => z > 4 && Math.abs(x) < 30;
  // yol kenarı ağaçları: arka yolda sıra ağaçlar, ön yolda uzakta seyrek
  for (let z = OUTER.back - 5; z > OUTER.back - 90; z -= 4.2 + rnd() * 2.5) for (const sx of [-1, 1]) if (rnd() < 0.8) {
    const x = sx * (3.2 + rnd() * 1.6), s = 1.1 + rnd() * 0.6;
    if (free(x, z, 0.5)) { deco.push({ x, z, r: 0.5 }); place(g, rnd() < 0.6 ? 'tree-large' : 'tree-small', x, 0, z, rnd() * 6.28, s); }
  }
  for (let z = 34; z < 120; z += 5 + rnd() * 4) for (const sx of [-1, 1]) if (rnd() < 0.55) {
    const x = sx * (3.6 + rnd() * 3), s = 1.1 + rnd() * 0.7;
    if (free(x, z, 0.5)) { deco.push({ x, z, r: 0.5 }); place(g, rnd() < 0.5 ? 'tree-large' : 'tree-small', x, 0, z, rnd() * 6.28, s); }
  }
  scatter(125, ['tree-large', 'tree-small', 'tree-large'], 12, 105, (x, z) => !field(x, z), [1.1, 2.1]);
  scatter(22, ['tree-large', 'tree-small'], 14, 70, (x, z) => field(x, z) && Math.abs(x) > 9, [1.1, 1.7]);
  scatter(10, ['tree-large', 'tree-small'], 52, 100, (x, z) => field(x, z), [1.2, 2]);
  scatter(20, ['rocks-large', 'rocks-small', 'tree-trunk', 'tree-log'], 8, 80, null, [0.6, 1.2]);

  scatterGrass(g, (x, z) => {
    if (x > x0 - mo - 1.5 && x < x1 + mo + 1.5 && z > z0 - mo - 1.5 && z < z1 + mo + 1.5) return false;
    if (Math.abs(x) < 1.9 && (z > 0 || z < OUTER.back + 1)) return false; // yollar
    if (Math.abs(x) < OUTER.x + 1 && z < 1.5 && z > OUTER.back - 1) return false; // şehir
    if (z > 4 && Math.abs(x) < 9 && z < 26) return (((x * 73.13 + z * 19.71) % 1) + 1) % 1 < 0.25; // savaş alanı: seyrek
    return true;
  });
  buildPalisade(g);
  const ducks = buildDucks(g);
  const city = buildCity(g);
  const fires = []; placeWarDecor(g, (x, z, h, b) => addCollider(x, z, h, b, 1.0), fires);
  buildOuterWall(g);

  fires.push(...palace.fires);
  // hareket eden parçalar hariç tüm dünyayı bölge bölge birleştir (çizim çağrısı ↓)
  for (const o of [king, portcullis, ...palace.guards, ...waters]) o.userData.keep = true;
  for (const d of ducks) d.d.userData.keep = true;
  g.add(mergeStatic(g, 30));
  return { group: g, palace, ducks, sun, hemi, sky: scene.background, king, kingLabel, fires, ...city, waters, portcullis, ballistaPos, catapultPos, sideTops, frontArchers, gateTowerTop };
}

// ---------------- Şehir (sarayın arkasında) ----------------
const rand2 = (a, b) => a + Math.random() * (b - a);
function buildCity(root) {
  let g = new THREE.Group(); root.add(g);
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  // zemin katmanları belirgin yüksekliklerde (uzaktan titreme olmasın)
  g.add(paved(30, 22, 0, 0.02, -23.5, 'square'));            // eski şehir zemini (açık renk taş)
  const X = OUTER.x, B = OUTER.back;
  g.add(paved(2.4, -12.5 - B, 0, 0.035, (-12.5 + B) / 2));   // ana cadde (kaleden şehir kapısına)
  for (const cz of CROSS) g.add(paved(2 * X - 2, 1.8, 0, 0.034, cz));   // ara caddeler
  for (const ax of AVES) for (const sx of [-1, 1]) g.add(paved(1.8, -B - 3, sx * ax, 0.033, (B - 1) / 2)); // yan bulvarlar
  g.add(paved(5.6, 5.6, 0, 0.045, -21, 'square', new THREE.CircleGeometry(2.8, 28)));
  place(g, 'tower-hexagon-top-wood', 0, 0, -21, 0, 1.4);  // meydan köşkü
  emblem(place(g, 'flag-wide', 1.9, 0, -19.3, -H, 2), 0.68, 0, 0.32, [0.06, -0.06]);
  emblem(place(g, 'flag-wide', -1.9, 0, -22.7, -H, 2), 0.68, 0, 0.32, [0.06, -0.06]);

  // Evler: kitin kule parçalarından küçük binalar
  const roofs = ['tower-square-top-roof', 'tower-square-top-roof-rounded', 'tower-square-top-roof-high', 'tower-square-top-roof-high-windows'];
  const house = (x, z) => {
    const s = 1.15 + rnd() * 0.4, ry = Math.floor(rnd() * 4) * H, r = rnd();
    if (r < 0.18) { place(g, 'tower-hexagon-base', x, 0, z, ry, s * 0.9); place(g, rnd() < 0.5 ? 'tower-hexagon-roof' : 'tower-hexagon-roof-secondary', x, 1.31 * s * 0.9, z, ry, s * 0.9); return; }
    let y = 0;
    place(g, pick(['tower-square-base', 'tower-square-base-color', 'tower-square-mid-door']), x, y, z, ry, s); y += 1.01 * s;
    if (r > 0.62) { place(g, 'tower-square-mid-windows', x, y, z, ry, s); y += 1.01 * s; }
    place(g, pick(roofs), x, y, z, ry, s);
  };
  const lotsX = [2.7, 5.1, 7.5, 9.9, 12.3];
  for (const sx of [-1, 1]) for (const ax of lotsX) {
    const x = sx * ax;
    for (const z of [-15, -17.8]) { if (sx > 0 && ax > 4 && ax < 11) continue; if (sx < 0 && ax > 4 && ax < 9) continue; /* demirhane */ if (rnd() < 0.85) house(x + (rnd() - 0.5) * 0.3, z); }
    for (const z of [-23.8, -26.6, -29.4, -32.2]) { if (sx < 0 && ax > 6 && ax < 9 && z > -29) continue; if (sx > 0 && ax > 4 && ax < 8 && z > -28) continue; /* pazar */ if (ax > 9 && z < -28) continue; /* çiftlik / maden */ if (rnd() < 0.82) house(x + (rnd() - 0.5) * 0.3, z); else place(g, pick(['tree-large', 'tree-small']), x, 0, z, rnd() * 6, 1.1); }
  }
  // Kale ile dış sur arasındaki mahalleler
  for (const sx of [-1, 1]) for (const ax of [10.2, 12.9]) for (const z of [-2.6, -5.6, -8.6]) {
    if (rnd() < 0.7) house(sx * ax, z); else place(g, pick(['tree-large', 'tree-small']), sx * ax, 0, z, rnd() * 6, 1.2);
  }
  // Büyük ev / ibadethane
  { let y = 0; for (const p of ['tower-square-base-color', 'tower-square-mid-windows']) { place(g, p, -7.4, y, -25.6, 0, 1.9); y += 1.01 * 1.9; }
    place(g, 'tower-square-roof', -7.4, y, -25.6, 0, 1.9); emblem(place(g, 'flag', -7.4, y + 3.7, -25.6, -H, 1), 0.7, -0.2, 0.26, [0.06, -0.06]); }
  place(g, 'tree-large', -9.4, 0, -24.4, 1, 1.1); place(g, 'tree-small', -5.6, 0, -27.6, 2, 1);
  // Kışla: asker yetiştirilen yer
  const bx = 7.3, bz = -16.4;
  let y = 0; for (const p of ['tower-square-base-color', 'tower-square-mid-door', 'tower-square-mid-windows']) { place(g, p, bx, y, bz, -H, 1.7); y += 1.01 * 1.7; }
  place(g, 'tower-square-top', bx, y, bz, -H, 1.7);
  emblem(place(g, 'flag-wide', bx, y + 0.3, bz, -H, 1.2), 0.68, 0, 0.32, [0.06, -0.06]);
  for (const dz of [-1.6, 1.6]) { place(g, 'tower-square-base', bx, 0, bz + dz, -H, 1.3); place(g, 'tower-square-top', bx, 1.01 * 1.3, bz + dz, -H, 1.3); }
  for (const dz of [-0.7, 0.7]) emblem(place(g, 'flag-banner-short', bx - 0.87, 0.6, bz + dz, Math.PI, 0.8), 0.5, 0, 0.42, [0.05]);
  // Talim alanı (çitli)
  for (let i = 0; i < 4; i++) { place(g, 'wall-narrow-wood-fence', 3.9 + i, 0, -13.4, H, [1, 0.55, 1]); }
  const sign = label('⚔ Kışla'); sign.position.set(bx, y + 1.8, bz); sign.scale.set(2.6, 0.5, 1); g.add(sign);
  const barracksDoor = new THREE.Vector3(bx - 1.3, 0, bz);
  // Kışladan cepheye yürüyüş yolu (arka kapı → avlu → ön kapı → köprü)
  const z0 = CASTLE.z0;
  const soldierPath = [
    [bx - 1.6, bz], [1.1, bz], [0, -14], [BACK_GATE_X, z0 - MOAT.outer - 0.2], [BACK_GATE_X, z0 + 0.3], [-1.8, z0 + 1.1], [-1.0, -2.6], [-0.35, -0.7], [0, 0.6], [0, MOAT.outer + 0.4]
  ].map(([x, z]) => new THREE.Vector3(x, 0, z));
  // köylülerin dolaştığı sokak noktaları
  const streets = [];
  const sp = (x, z, k, lane) => { const v = new THREE.Vector3(x, 0, z); v.k = k; v.lane = lane; streets.push(v); };
  for (let z = -13.8; z > OUTER.back + 2; z -= 1.8) if (Math.abs(z + 45) > 2.4 && Math.abs(z + 21) > 1.6) sp(rand2(-0.6, 0.6), z, 'main', 0);
  for (const cz of CROSS) for (let x = -OUTER.x + 2; x <= OUTER.x - 2; x += 1.8) if (Math.abs(x) > 2.8) sp(x, cz + rand2(-0.5, 0.5), 'cross', cz);
  for (const ax of AVES) for (const sx of [-1, 1]) for (let z = -2; z > OUTER.back + 2; z -= 2.2) sp(sx * ax + rand2(-0.4, 0.4), z, 'ave', sx * ax);
  const { windmills, homes } = buildNewDistricts(g, root, rnd, pick, house);
  // birleştirme buildWorld sonunda tek seferde yapılır
  return { barracksDoor, soldierPath, streets, windmills, homes };
}

// ---------------- Dış sur: şehri ve kaleyi çevreler ----------------
function buildOuterWall(root) {
  const g = new THREE.Group(); root.add(g);
  const { x: X, back: B, front: F } = OUTER;
  const OS = 1.3, OW = [1, 1.45, 1];
  const towerAt = (x, z, tall, low = false) => {
    let y = 0; place(g, 'tower-square-base', x, y, z, 0, OS); y += 1.01 * OS;
    if (low) { place(g, 'tower-square-top', x, y, z, 0, OS); return; }
    place(g, 'tower-square-mid-windows', x, y, z, 0, OS); y += 1.01 * OS;
    if (tall) { place(g, 'tower-square-mid-windows', x, y, z, 0, OS); y += 1.01 * OS; place(g, 'tower-square-top-roof-high', x, y, z, 0, OS); emblem(place(g, 'flag', x, y + 1.35 * OS - 0.15, z, -H, 0.9), 0.7, -0.2, 0.26, [0.06, -0.06]); }
    else place(g, 'tower-square-top', x, y, z, 0, OS);
  };
  const sideTowers = []; for (let z = -8; z > B + 2; z -= 8) sideTowers.push(z);
  for (const sx of [-1, 1]) {
    for (let z = F - 1; z > B; z--) if (!sideTowers.includes(z)) place(g, 'wall', sx * X, 0, z, 0, OW);
    for (const z of sideTowers) towerAt(sx * X, z, z % 16 === 0);
    // ön bağlantı: kalenin hendeğinden dış sur köşesine
    for (let x = 9; x < X; x++) place(g, 'wall', sx * x, 0, F, H, OW);
    towerAt(sx * 8, F, false, true);           // ön kuleler alçak: balistadan görüş açık
    towerAt(sx * X, F, false, true); towerAt(sx * X, B, true);
  }
  for (let x = -X + 1; x < X; x++) {
    if (Math.abs(x) <= 1) continue;
    if (x % 8 === 0) { towerAt(x, B, x % 16 === 0); continue; }
    place(g, 'wall', x, 0, B, H, OW);
  }
  // büyük şehir kapısı
  grandGate(g, 0, B, 2.6, 1.55, 1.3);
  for (const x of [-1.3, 1.3]) emblem(place(g, 'flag-banner-long', x, 0.35, B - 0.72, H, 1.0), 1.36, 0, 0.44, [0.05]);
  g.add(roadMesh(2.8, 150, 0, B - 75.5));

  // birleştirme buildWorld sonunda tek seferde yapılır
}

// ---------------- Büyük kapı: geniş kemer + iki yanında kule ----------------
function grandGate(g, x, z, s, ts, tsRef = ts) {
  place(g, 'wall-doorway', x, 0, z, H, s); place(g, 'wall-doorway', x, 0, z, -H, s);
  for (const sx of [-1, 1]) {
    const tx = x + sx * (s / 2 + (ts - tsRef) / 2); let y = 0;
    for (const p of ['tower-square-base', 'tower-square-mid-windows', 'tower-square-top']) { place(g, p, tx, y, z, 0, ts); y += 1.01 * ts; }
    emblem(place(g, 'flag', tx, y + 0.25, z, -H, 0.7), 0.7, -0.2, 0.26, [0.06, -0.06]);
  }
}

// ---------------- Statik birleştirme: aynı malzemeli parçaları bölge bölge tek ağa topla (az çizim çağrısı) ----------------
export function mergeStatic(root, chunk = 14) {
  root.updateMatrixWorld(true);
  const groups = new Map(), rm = [];
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.userData.keep || o.renderOrder || o.material.transparent || o.material.vertexColors) return;
    for (let p = o.parent; p && p !== root; p = p.parent) if (p.userData.keep) return;
    const geo = o.geometry; if (geo.morphAttributes && Object.keys(geo.morphAttributes).length) return;
    const wp = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
    const mt = o.material;
    // aynı görünen malzemeler (renk/pürüz/metal/doku) tek malzeme sayılır
    const mk = mt.type + (mt.map ? mt.map.uuid : '') + mt.color?.getHex() + '/' + mt.roughness + '/' + mt.metalness + '/' + (mt.emissive ? mt.emissive.getHex() + ':' + mt.emissiveIntensity : '') + '/' + mt.side + '/' + mt.flatShading + '/' + (mt === letterMat);
    const key = [mt.userData.live ? mt.uuid : mk, Object.keys(geo.attributes).sort().join(','), geo.index ? 'i' : 'n', Math.floor(wp.x / chunk), Math.floor(wp.z / chunk), o.castShadow].join('|');
    let gr = groups.get(key); if (!gr) groups.set(key, gr = { mat: o.material, geos: [], cs: o.castShadow });
    const g2 = geo.clone(); g2.applyMatrix4(o.matrixWorld); g2.groups = []; gr.geos.push(g2); rm.push(o);
  });
  const out = new THREE.Group();
  for (const gr of groups.values()) {
    const m = gr.geos.length === 1 ? gr.geos[0] : mergeGeometries(gr.geos, false);
    if (!m) continue;
    const mesh = new THREE.Mesh(m, gr.mat); mesh.castShadow = gr.cs; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.userData.keep = true; out.add(mesh);
  }
  for (const o of rm) o.parent.remove(o);
  return out;
}

// ---------------- Yeni mahalleler: ızgara sokaklar, büyük meydan, katedral, han, çiftlikler, yel değirmenleri ----------------
function buildNewDistricts(g, root, rnd, pick, house) {
  const X = OUTER.x, B = OUTER.back;
  const reserved = [];   // [x, z, r]
  const occ = [];
  const resv = (x, z, r) => reserved.push([x, z, r]);
  const flat = (w, d, x, z, color, y = 0.014) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color, roughness: 1 })); m.rotation.x = -H; m.position.set(x, y, z); m.receiveShadow = true; g.add(m); return m; };
  // büyük meydan + çeşme
  const PZ = -45;
  g.add(paved(8.4, 8.4, 0, 0.045, PZ, 'square', new THREE.CircleGeometry(4.2, 40)));
  const stone = new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.8 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.14, 8, 32), stone); rim.rotation.x = H; rim.position.set(0, 0.16, PZ); rim.castShadow = true; g.add(rim);
  const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.3, 0.18, 32), stone); basin.position.set(0, 0.06, PZ); g.add(basin);
  const fw = new THREE.Mesh(new THREE.CircleGeometry(1.15, 32), waterMat || (waterMat = waveMaterial())); fw.rotation.x = -H; fw.position.set(0, 0.2, PZ); fw.userData.keep = true; root.add(fw);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 0.9, 12), stone); col.position.set(0, 0.5, PZ); col.castShadow = true; g.add(col);
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.2, 0.15, 16), stone); bowl.position.set(0, 0.95, PZ); bowl.castShadow = true; g.add(bowl);
  addCollider(0, PZ, 1.5); resv(0, PZ, 4.6);
  for (const a of [0.8, 2.35, 3.9, 5.5]) place(g, 'tree-small', Math.cos(a) * 3.3, 0, PZ + Math.sin(a) * 3.3, a, 0.9);
  // katedral (batı) ve han (doğu)
  const big = (x, z, s, parts, roof) => { let y = 0; for (const p of parts) { place(g, p, x, y, z, 0, s); y += 1.01 * s; } place(g, roof, x, y, z, 0, s); return y; };
  const ct = big(-9.5, PZ, 2.4, ['tower-square-base-color', 'tower-square-mid-windows', 'tower-square-mid', 'tower-square-mid-windows'], 'tower-square-roof');
  emblem(place(g, 'flag-wide', -9.5, ct + 4.3, PZ, -H, 1.3), 0.68, 0, 0.32, [0.06, -0.06]);
  for (const dz of [-2.3, 2.3]) { place(g, 'tower-hexagon-base', -9.5, 0, PZ + dz, 0, 1.3); place(g, 'tower-hexagon-mid', -9.5, 1.31 * 1.3, PZ + dz, 0, 1.3); place(g, 'tower-hexagon-roof', -9.5, (1.31 + 0.46) * 1.3, PZ + dz, 0, 1.3); }
  resv(-9.5, PZ, 4);
  big(9.5, PZ, 2.1, ['tower-square-base-color', 'tower-square-mid-windows'], 'tower-square-top-roof-high-windows');
  for (const dx of [-1.9, 1.9]) house(9.5 + dx, PZ + 2.2);
  resv(9.5, PZ, 3.6);
  const sgn = label('⛪ Büyük Meydan'); sgn.position.set(0, 3.2, PZ); sgn.scale.set(3, 0.56, 1); root.add(sgn);
  // çiftlik tarlaları ve yel değirmenleri (arka köşeler)
  const windmills = [];
  const crop = new THREE.MeshStandardMaterial({ color: 0x8fb83e, roughness: 1 }), wheat = new THREE.MeshStandardMaterial({ color: 0xd8b84a, roughness: 1 });
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const fx = sx * (18.5 + i * 3.4), fz = B + 5.5;
      flat(3.0, 6.5, fx, fz, 0x7a5230, 0.01);
      for (let k = 0; k < 7; k++) { const r = new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.12, 0.28), (i + sx) % 2 ? wheat : crop); r.position.set(fx, 0.06, fz - 2.9 + k * 0.95); r.castShadow = true; g.add(r); }
      resv(fx, fz, 3.4);
    }
    const mx = sx * 21, mz = B + 12;
    place(g, 'tower-hexagon-base', mx, 0, mz, 0, 1.2); place(g, 'tower-hexagon-mid', mx, 1.31 * 1.2, mz, 0, 1.2); place(g, 'tower-hexagon-roof', mx, (1.31 + 0.46) * 1.2, mz, 0, 1.2);
    const hub = new THREE.Group(); hub.position.set(mx, 2.15, mz + 0.72 * Math.sign(-B)); root.add(hub);
    const bladeM = new THREE.MeshStandardMaterial({ color: 0xeee6d2, roughness: 0.9, side: THREE.DoubleSide }), wood = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 1 });
    for (let k = 0; k < 4; k++) { const arm = new THREE.Group(); arm.rotation.z = k * H; hub.add(arm); const bar = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.7, 0.05), wood); bar.position.y = 0.85; bar.castShadow = true; arm.add(bar); const sail = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 1.25), bladeM); sail.position.set(0.22, 1.0, 0); sail.castShadow = true; arm.add(sail); }
    windmills.push(hub); resv(mx, mz, 2.4);
  }
  // oyuncu evleri: 38. ara caddenin iki yanında 8 arsa (her oyuncunun kendi evi)
  const homes = [];
  const fenceM = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 1 });
  [[-4.6, 1], [4.6, 1], [-8.2, 1], [8.2, 1], [-4.6, -1], [4.6, -1], [-8.2, -1], [8.2, -1]].forEach(([hx, side], i) => {
    const hz = -38 + side * 3.0, ry = side > 0 ? Math.PI : 0, hs = 1.45;
    let y = 0; for (const p of ['tower-square-base-color', 'tower-square-mid-windows']) { place(g, p, hx, y, hz, ry, hs); y += 1.01 * hs; }
    place(g, i % 2 ? 'tower-square-top-roof-high-windows' : 'tower-square-top-roof-rounded', hx, y, hz, ry, hs);
    // ön bahçe çiti ve kapı önü taşı
    const fz = hz - side * 1.05;
    for (const dx of [-0.75, 0.75]) { const f = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.05), fenceM); f.position.set(hx + dx, 0.11, fz); f.castShadow = true; g.add(f); }
    g.add(paved(0.9, 0.7, hx, 0.04, hz - side * 1.0, 'square'));
    const sign = label('🏠 Boş ev', '#ffe9a8'); sign.position.set(hx, 2.6, hz - side * 1.0); sign.scale.set(1.5, 0.29, 1); root.add(sign);
    homes.push({ pos: new THREE.Vector3(hx, 0, hz), door: new THREE.Vector3(hx, 0, hz - side * 1.35), ry: side > 0 ? Math.PI : 0, sign });
    resv(hx, hz, 2.0);
  });
  // ızgara mahalleler
  const nearStreet = (x, z) => Math.abs(x) < 2.1 || CROSS.some(c => Math.abs(z - c) < 2.0) || AVES.some(a => Math.abs(Math.abs(x) - a) < 2.0);
  const freeLot = (x, z) => {
    if (Math.abs(x) > X - 1.6 || z < B + 1.6 || z > -1.4) return false;
    if (Math.abs(x) < 14.3 && z > -34.6) return false;                 // eski şehir ve kale çevresi
    if (Math.abs(x) < 9.6 && z > -14) return false;
    if (Math.abs(x) > 9.5 && Math.abs(x) < 14.5 && z > -12.6 && z < -10.2) return false; // çadırlar
    if (nearStreet(x, z)) return false;
    for (const [rx, rz, r] of reserved) if ((x - rx) ** 2 + (z - rz) ** 2 < r * r) return false;
    for (const [ox, oz] of occ) if ((x - ox) ** 2 + (z - oz) ** 2 < 2.2 * 2.2) return false;
    return true;
  };
  for (let z = -2.2; z > B + 1.5; z -= 2.7) for (let x = -X + 1.8; x <= X - 1.8; x += 2.6) {
    const px = x + (rnd() - 0.5) * 0.3, pz = z + (rnd() - 0.5) * 0.3;
    if (!freeLot(px, pz)) continue;
    occ.push([px, pz]);
    const r = rnd();
    if (r < 0.8) house(px, pz);
    else if (r < 0.93) place(g, pick(['tree-large', 'tree-small']), px, 0, pz, rnd() * 6, 1.1 + rnd() * 0.4);
    else { // küçük bostan
      flat(1.6, 1.4, px, pz, 0x6b4a2a, 0.01);
      for (let k = 0; k < 4; k++) { const r2 = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.09, 0.16), crop); r2.position.set(px, 0.05, pz - 0.5 + k * 0.33); g.add(r2); }
    }
  }
  return { windmills, homes };
}
let waterMat = null;

// ---------------- Sur yolu ve avludan sura çıkan büyük taş merdivenler ----------------
function buildWallWalk(g) {
  const stone = new THREE.MeshStandardMaterial({ color: 0xf0dcc0, roughness: 0.85 });
  const stoneD = new THREE.MeshStandardMaterial({ color: 0xd9b48e, roughness: 0.9 });
  const add = (w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const zc = (WALKW.z0 + WALKW.z1) / 2, zd = WALKW.z1 - WALKW.z0 + 0.02;
  // seğirdim yolu: sur boyunca taş tabla + iç tarafta alçak korkuluk
  add(WALKW.x * 2, 0.16, zd, stone, 0, WALK_Y - 0.08, zc);
  add(WALKW.x * 2, 0.06, zd + 0.04, stoneD, 0, WALK_Y - 0.19, zc);
  for (const sx of [-1, 1]) add(STAIR.x0 + 0.05, 0.22, 0.07, stoneD, sx * (STAIR.x0 + 0.05) / 2, WALK_Y + 0.11, WALKW.z0 + 0.03);
  // kemerli destek sütunları (altından geçilir)
  for (const x of [-3.9, -2.6, -1.3, 1.3, 2.6, 3.9]) { add(0.2, WALK_Y - 0.16, 0.2, stoneD, x, (WALK_Y - 0.16) / 2, WALKW.z0 + 0.12); addCollider(x, WALKW.z0 + 0.12, 0.16, false, WALK_Y - 0.5); }
  // merdivenler: her basamak dolu taş blok
  const N = 13, run = (STAIR.x1 - 0.2 - STAIR.x0) / N, dz = STAIR.z1 - STAIR.z0, zm = (STAIR.z0 + STAIR.z1) / 2;
  for (const sx of [-1, 1]) {
    for (let i = 0; i < N; i++) {
      const h = (i + 1) / N * WALK_Y, x = sx * (STAIR.x0 + run * (i + 0.5));
      add(run + 0.01, h, dz, i % 2 ? stone : stoneD, x, h / 2, zm);
      add(run + 0.012, 0.03, dz + 0.02, stoneD, x, h + 0.003, zm); // basamak burnu
    }
    // üst sahanlık ve dış korkuluk
    add(0.22, WALK_Y, dz, stone, sx * (STAIR.x1 - 0.1), WALK_Y / 2, zm);
    const len = STAIR.x1 - STAIR.x0, ang = Math.atan2(WALK_Y, len - 0.2);
    const rail = add(Math.hypot(len, WALK_Y) * 0.98, 0.18, 0.08, stoneD, sx * (STAIR.x0 + len / 2), WALK_Y / 2 + 0.2, STAIR.z0 + 0.04);
    rail.rotation.z = sx * ang;
  }
}
