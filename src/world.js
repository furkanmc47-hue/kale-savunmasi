// Kale, hendek ve arazi: hepsi Kenney Castle Kit parçalarından kurulur.
import * as THREE from 'three';
import { model } from './assets.js';

const H = Math.PI / 2;
export const WALL_H = 1.31;
// Kale ızgarası: x -5..5, z -10..0 (1 birim = 1 karo). Ön sur z = 0, kapı x = 0.
export const CASTLE = { x0: -5, x1: 5, z0: -10, z1: 0 };
export const GATE_FRONT = new THREE.Vector3(0, 0, 0.5);
export const MOAT = { inner: 0.5, outer: 2.6 };

export function place(parent, name, x, y, z, ry = 0, s = 1) {
  const m = model(name);
  m.position.set(x, y, z); m.rotation.y = ry;
  if (typeof s === 'number') m.scale.setScalar(s); else m.scale.set(s[0], s[1], s[2]);
  parent.add(m); return m;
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
  sun.position.set(-18, 30, 22); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = -34; sc.right = 34; sc.top = 34; sc.bottom = -34; sc.near = 1; sc.far = 100;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0, 10); scene.add(sun, sun.target);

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
    place(g, 'wall', x, 0, z0, H);
  }
  for (let z = z0 + 1; z <= z1 - 1; z++) { place(g, 'wall', x0, 0, z); place(g, 'wall', x1, 0, z); }

  // Kapı: iki yarım kapı kemeri + demir parmaklık
  place(g, 'wall-doorway', 0, 0, z1, H);
  place(g, 'wall-doorway', 0, 0, z1, -H);
  const portcullis = place(g, 'metal-gate', 0, 0, z1 + 0.05, H, [1, 1, 1]);
  portcullis.position.y = 0.55; // açık (yukarıda)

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
  for (const x of [-1, 1]) place(g, 'flag-banner-long', x, 0.1, z1 + 0.52, -H, 0.75);
  for (const x of [-3, 3]) place(g, 'flag-banner-short', x, 0.35, z1 + 0.52, -H, 0.9);
  for (const [x, z] of corners) place(g, 'flag', x, 3.4 + 1.35 - 0.05, z, -H, 0.8);

  // Ana kale (avlunun arkasında)
  const keepTop = tower(g, 0, -8.4, ['tower-square-base-color', 'tower-square-mid-windows', 'tower-square-mid', 'tower-square-mid-windows'], 1.4);
  place(g, 'tower-square-roof', 0, keepTop, -8.4, 0, 1.4);
  place(g, 'flag-wide', 0, keepTop + 2.8, -8.4, -H, 1);
  tower(g, -3.2, -8.6, ['tower-hexagon-base', 'tower-hexagon-mid']);
  place(g, 'tower-hexagon-roof', -3.2, 1.31 + 0.46, -8.6);
  tower(g, 3.2, -8.6, ['tower-hexagon-base', 'tower-hexagon-mid']);
  place(g, 'tower-hexagon-roof-secondary', 3.2, 1.31 + 0.46, -8.6);
  place(g, 'tree-large', -3.4, 0, -6.4, 0.7, 0.9);
  place(g, 'rocks-small', 3.4, 0, -6.6, 2, 0.6);
  place(g, 'tree-small', -3.3, 0, -3.5, 0.3, 0.9);
  place(g, 'tree-small', 3.6, 0, -2.4, 1.2, 0.8);
  place(g, 'rocks-small', -2.4, 0, -1.6, 0.5, 0.5);
  place(g, 'stairs-stone', -4.3, 0, -1.6, 0, 1);
  place(g, 'stairs-stone', 4.3, 0, -1.6, Math.PI, 1);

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

  return { group: g, waters, portcullis, ballistaPos, catapultPos, sideTops, frontArchers, gateTowerTop };
}
