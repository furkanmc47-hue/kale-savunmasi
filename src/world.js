// Kale, hendek ve arazi: hepsi Kenney Castle Kit parçalarından kurulur.
import * as THREE from 'three';
import { model } from './assets.js';
import { figure, label } from './units.js';

const H = Math.PI / 2;
export const WALL_H = 1.31;
// Kale ızgarası: x -5..5, z -10..0 (1 birim = 1 karo). Ön sur z = 0, kapı x = 0.
export const CASTLE = { x0: -5, x1: 5, z0: -10, z1: 0 };
export const GATE_FRONT = new THREE.Vector3(0, 0, 0.5);
export const MOAT = { inner: 0.5, outer: 2.6 };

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
const letterMat = new THREE.MeshStandardMaterial({ map: letterTex, transparent: true, alphaTest: 0.1, roughness: 0.9 });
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
    let h = 0;
    if (/^(wall|tower-square|tower-base|wall-corner)/.test(name) && name !== 'wall-doorway') h = 0.5 * k;
    else if (name === 'tower-hexagon-base' || name === 'tower-slant-roof') h = 0.45 * k;
    else if (name.startsWith('rocks')) h = 0.45 * k;
    else if (name === 'tree-large' || name === 'tree-small') h = 0.2 * k;
    if (h) addCollider(x, z, h);
  }
  return m;
}
const colliders = [];
export function addCollider(x, z, h) { colliders.push([x - h, x + h, z - h, z + h]); }
// (x, z) noktasında r yarıçaplı bir yürüyen engele çarpar mı?
export function blocked(x, z, r) {
  if (Math.abs(x) > 70 || z > 60 || z < -70) return true;
  const mo = MOAT.outer, mi = MOAT.inner, ax = Math.abs(x);
  const inOuter = ax < 5 + mo + r && z < mo + r && z > CASTLE.z0 - mo - r;
  const inInner = ax < 5 + mi - r && z < mi - r && z > CASTLE.z0 - mi + r;
  if (inOuter && !inInner && ax > 0.6) return true; // hendek (köprüler hariç)
  for (const c of colliders) if (x > c[0] - r && x < c[1] + r && z > c[2] - r && z < c[3] + r) return true;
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
  const x = c.getContext('2d'); const gr = x.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#5f8fd6'); gr.addColorStop(0.55, '#a9c9ee'); gr.addColorStop(1, '#f1dfc0');
  x.fillStyle = gr; x.fillRect(0, 0, 2, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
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
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x86b25a, roughness: 1 }));
  ground.rotation.x = -H; ground.receiveShadow = true; g.add(ground);
  // Hendek (kaleyi saran su)
  const { x0, x1, z0, z1 } = CASTLE, mi = MOAT.inner, mo = MOAT.outer;
  const water = new THREE.MeshStandardMaterial({ color: 0x4a8fc9, roughness: 0.25, metalness: 0.1, transparent: true, opacity: 0.92 });
  const bank = new THREE.MeshStandardMaterial({ color: 0x6f8f45, roughness: 1 });
  const strip = (cx, cz, w, d) => {
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.5, d + 0.5), bank); b.rotation.x = -H; b.position.set(cx, 0.005, cz); b.receiveShadow = true; g.add(b);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), water); m.rotation.x = -H; m.position.set(cx, 0.02, cz); m.receiveShadow = true; g.add(m); return m;
  };
  const W = (x1 - x0) + 1 + 2 * mo, D = mo - mi;
  const waters = [
    strip(0, z1 + (mi + mo) / 2, W, D), strip(0, z0 - (mi + mo) / 2, W, D),
    strip(x0 - (mi + mo) / 2, (z0 + z1) / 2, D, (z1 - z0) + 1 + 2 * mi),
    strip(x1 + (mi + mo) / 2, (z0 + z1) / 2, D, (z1 - z0) + 1 + 2 * mi)
  ];
  // Avlu taş zemini
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 1, z1 - z0 + 1), new THREE.MeshStandardMaterial({ color: 0xc9b48f, roughness: 1 }));
  yard.rotation.x = -H; yard.position.set(0, 0.01, (z0 + z1) / 2); yard.receiveShadow = true; g.add(yard);
  // Kapıya giden toprak yol
  const road = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 40), new THREE.MeshStandardMaterial({ color: 0xb59a6a, roughness: 1 }));
  road.rotation.x = -H; road.position.set(0, 0.012, mo + 20); road.receiveShadow = true; g.add(road);
  // İndirilmiş asma köprü
  place(g, 'bridge-draw', 0, 0.03, mi - 0.02, H, [mo - mi + 0.25, 1, 1.4]);

  // --- Surlar ---
  for (let x = x0 + 1; x <= x1 - 1; x++) {
    if (Math.abs(x) > 1) place(g, 'wall', x, 0, z1, H);
    if (x !== 0) place(g, 'wall', x, 0, z0, H);
  }
  for (let z = z0 + 1; z <= z1 - 1; z++) { place(g, 'wall', x0, 0, z); place(g, 'wall', x1, 0, z); }

  // Kapı: iki yarım kapı kemeri + demir parmaklık
  place(g, 'wall-doorway', 0, 0, z1, H);
  place(g, 'wall-doorway', 0, 0, z1, -H);
  const portcullis = place(g, 'metal-gate', 0, 0, z1 + 0.05, H, [1, 1, 1]);
  portcullis.position.y = 0.55; // açık (yukarıda)
  // Şehre açılan arka kapı ve köprüsü
  place(g, 'wall-doorway', 0, 0, z0, H);
  place(g, 'wall-doorway', 0, 0, z0, -H);
  place(g, 'bridge-draw', 0, 0.03, z0 - mi + 0.02, -H, [mo - mi + 0.25, 1, 1.4]);

  // Kapı kuleleri
  const gateTowerTop = tower(g, -1, z1, ['tower-square-base', 'tower-square-mid-windows', 'tower-square-top']);
  tower(g, 1, z1, ['tower-square-base', 'tower-square-mid-windows', 'tower-square-top']);
  // Köşe kuleleri
  const corners = [[x0, z1], [x1, z1], [x0, z0], [x1, z0]];
  for (const [x, z] of corners) tower(g, x, z, ['tower-square-base', 'tower-square-mid', 'tower-square-mid-windows', 'tower-square-top-roof-high']);
  // Yan orta kuleler (okçu yerleri)
  const sideTops = [];
  for (const x of [x0, x1]) sideTops.push(new THREE.Vector3(x, tower(g, x, -5, ['tower-square-base', 'tower-square-mid-door', 'tower-square-top']) + 0.3, -5));
  // Ön sur üstündeki okçu yerleri
  const frontArchers = [new THREE.Vector3(-3.2, WALL_H, z1), new THREE.Vector3(3.2, WALL_H, z1)];

  // Bayraklar ve flamalar
  for (const x of [-1, 1]) emblem(place(g, 'flag-banner-long', x, 0.1, z1 + 0.52, -H, 0.75), 1.36, 0, 0.44, [0.05]);
  for (const x of [-3, 3]) emblem(place(g, 'flag-banner-short', x, 0.35, z1 + 0.52, -H, 0.9), 0.5, 0, 0.42, [0.05]);
  for (const [x, z] of corners) emblem(place(g, 'flag', x, 1.01 * 3 + 1.35 - 0.12, z, -H, 0.8), 0.7, -0.2, 0.26, [0.06, -0.06]);

  // Ana kale (avlunun arkasında)
  const keepTop = tower(g, 0, -8.4, ['tower-square-base-color', 'tower-square-mid-windows', 'tower-square-mid', 'tower-square-mid-windows'], 1.4);
  place(g, 'tower-square-roof', 0, keepTop, -8.4, 0, 1.4);
  emblem(place(g, 'flag-wide', 0, keepTop + 2.8, -8.4, -H, 1), 0.68, 0, 0.32, [0.06, -0.06]);
  // Saray kapısında tahtında oturan kral
  const dais = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.7), new THREE.MeshStandardMaterial({ color: 0x8a2a2a, roughness: 0.9 }));
  dais.position.set(0, 0.06, -7.3); dais.receiveShadow = dais.castShadow = true; g.add(dais);
  const goldM = new THREE.MeshStandardMaterial({ color: 0xe8b830, roughness: 0.4, metalness: 0.5 });
  const throne = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.62, 0.08), goldM); throne.position.set(0, 0.43, -7.55); throne.castShadow = true; g.add(throne);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.06, 0.3), goldM); seat.position.set(0, 0.3, -7.42); g.add(seat);
  addCollider(0, -7.35, 0.42);
  const king = figure('kral'); king.position.set(0, 0.12, -7.3); king.scale.setScalar(1.5); g.add(king);
  const kingLabel = label('Kral'); kingLabel.position.set(0, 1.35, -7.3); g.add(kingLabel);
  tower(g, -3.2, -8.6, ['tower-hexagon-base', 'tower-hexagon-mid']);
  place(g, 'tower-hexagon-roof', -3.2, 1.31 + 0.46, -8.6);
  tower(g, 3.2, -8.6, ['tower-hexagon-base', 'tower-hexagon-mid']);
  place(g, 'tower-hexagon-roof-secondary', 3.2, 1.31 + 0.46, -8.6);
  place(g, 'tree-large', -3.4, 0, -6.4, 0.7, 0.9);
  place(g, 'rocks-small', 3.4, 0, -6.6, 2, 0.6);
  place(g, 'tree-small', -3.3, 0, -3.5, 0.3, 0.9);
  place(g, 'tree-small', 3.6, 0, -2.4, 1.2, 0.8);
  place(g, 'rocks-small', -2.9, 0, -5, 0.5, 0.5);
  place(g, 'stairs-stone', -4.3, 0, -1.6, 0, 1);
  place(g, 'stairs-stone', 4.3, 0, -1.6, Math.PI, 1);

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
    if (x > -18 && x < 18 && z < 1.8 && z > -37) return false; // dış surun içi (şehir)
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
  scatter(70, ['tree-large', 'tree-small', 'tree-large'], 12, 75, (x, z) => !field(x, z), [1.1, 2.0]);
  scatter(14, ['tree-large', 'tree-small'], 14, 60, (x, z) => field(x, z) && Math.abs(x) > 9, [1.1, 1.7]);
  scatter(12, ['rocks-large', 'rocks-small', 'tree-trunk', 'tree-log'], 8, 55, null, [0.6, 1.2]);
  scatter(10, ['ground-hills'], 25, 80, (x, z) => !field(x, z), [4, 8]);

  const city = buildCity(g);
  buildOuterWall(g);

  return { group: g, king, kingLabel, ...city, waters, portcullis, ballistaPos, catapultPos, sideTops, frontArchers, gateTowerTop };
}

// ---------------- Şehir (sarayın arkasında) ----------------
const rand2 = (a, b) => a + Math.random() * (b - a);
function buildCity(g) {
  let seed = 11; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const flat = (w, d, x, z, color, y = 0.008) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshStandardMaterial({ color, roughness: 1 }));
    m.rotation.x = -H; m.position.set(x, y, z); m.receiveShadow = true; g.add(m); return m;
  };
  flat(30, 22, 0, -23.5, 0xb9ab86);            // şehir zemini
  flat(2.2, 21, 0, -23.2, 0x9c8a68, 0.012);    // ana cadde
  flat(28, 1.8, 0, -21, 0x9c8a68, 0.012);      // ara cadde
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(2.8, 28), new THREE.MeshStandardMaterial({ color: 0xcdbb95, roughness: 1 }));
  plaza.rotation.x = -H; plaza.position.set(0, 0.016, -21); plaza.receiveShadow = true; g.add(plaza);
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
    for (const z of [-15, -17.8]) { if (sx > 0 && ax > 4 && ax < 11) continue; if (rnd() < 0.85) house(x + (rnd() - 0.5) * 0.3, z); }
    for (const z of [-23.8, -26.6, -29.4, -32.2]) { if (sx < 0 && ax > 6 && ax < 9 && z > -29) continue; if (rnd() < 0.82) house(x + (rnd() - 0.5) * 0.3, z); else place(g, pick(['tree-large', 'tree-small']), x, 0, z, rnd() * 6, 1.1); }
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
    [bx - 1.6, bz], [1.1, bz], [0, -14], [0, z0 - MOAT.outer - 0.2], [0, z0 + 0.3], [-1.8, z0 + 1.1], [-1.8, -1.6], [-0.35, -0.7], [0, 0.6], [0, MOAT.outer + 0.4]
  ].map(([x, z]) => new THREE.Vector3(x, 0, z));
  // köylülerin dolaştığı sokak noktaları
  const streets = [];
  for (let z = -13.8; z > -33; z -= 1.6) streets.push(new THREE.Vector3(rand2(-0.6, 0.6), 0, z));
  for (let x = -14; x <= 14; x += 1.6) if (Math.abs(x) > 2.8) streets.push(new THREE.Vector3(x, 0, -21 + rand2(-0.5, 0.5)));
  return { barracksDoor, soldierPath, streets };
}

// ---------------- Dış sur: şehri ve kaleyi çevreler ----------------
export const OUTER = { x: 16, back: -35, front: 0 };
function buildOuterWall(g) {
  const { x: X, back: B, front: F } = OUTER;
  const towerAt = (x, z, tall) => {
    let y = 0; place(g, 'tower-square-base', x, y, z); y += 1.01;
    if (tall) { place(g, 'tower-square-mid-windows', x, y, z); y += 1.01; place(g, 'tower-square-top-roof-high', x, y, z); emblem(place(g, 'flag', x, y + 1.35 - 0.12, z, -H, 0.8), 0.7, -0.2, 0.26, [0.06, -0.06]); }
    else place(g, 'tower-square-top', x, y, z);
  };
  const sideTowers = [-7, -14, -21, -28];
  for (const sx of [-1, 1]) {
    for (let z = F - 1; z > B; z--) if (!sideTowers.includes(z)) place(g, 'wall', sx * X, 0, z);
    for (const z of sideTowers) towerAt(sx * X, z, z === -14 || z === -28);
    // ön bağlantı: kalenin hendeğinden dış sur köşesine
    for (let x = 9; x < X; x++) place(g, 'wall', sx * x, 0, F, H);
    towerAt(sx * 8, F, false);
    towerAt(sx * X, F, true); towerAt(sx * X, B, true);
  }
  for (let x = -X + 1; x < X; x++) {
    if (Math.abs(x) <= 1) continue;
    place(g, 'wall', x, 0, B, H);
  }
  // şehir kapısı
  place(g, 'wall-doorway', 0, 0, B, H); place(g, 'wall-doorway', 0, 0, B, -H);
  towerAt(-1, B, false); towerAt(1, B, false);
  for (const x of [-1, 1]) emblem(place(g, 'flag-banner-long', x, 0.1, B - 0.52, H, 0.75), 1.36, 0, 0.44, [0.05]);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 30), new THREE.MeshStandardMaterial({ color: 0xb59a6a, roughness: 1 }));
  road.rotation.x = -H; road.position.set(0, 0.012, B - 15.5); road.receiveShadow = true; g.add(road);
  // sur içindeki çimen alanı biraz daha koyu
  const inner = new THREE.Mesh(new THREE.PlaneGeometry(2 * X, -B), new THREE.MeshStandardMaterial({ color: 0x7ba752, roughness: 1 }));
  inner.rotation.x = -H; inner.position.set(0, 0.004, B / 2); inner.receiveShadow = true; g.add(inner);
}
