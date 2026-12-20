// Savaş eşyaları süsleri: silah rafları, fıçılar, sandıklar, talim kuklaları, örs, ocak, gülle yığınları...
import * as THREE from 'three';

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.85, flatShading: true, ...o });
const m = {
  wood: M(0x9a5a34), dark: M(0x5a3420), steel: M(0xb9c2d6, { metalness: 0.5, roughness: 0.4 }), iron: M(0x4a4e58, { metalness: 0.4 }),
  straw: M(0xd9bf6a), blue: M(0x3d55c4), gold: M(0xe8b830, { metalness: 0.4, roughness: 0.5 }), red: M(0xc0392b), white: M(0xf2ece0),
  stone: M(0x8d8a86), coal: M(0x2a1a10, { emissive: 0xff5a10, emissiveIntensity: 1.2 }), rope: M(0xb59a6a)
};
function mesh(geo, mat, x, y, z, parent) { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; }
const B = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const C = (r1, r2, h, n = 8) => new THREE.CylinderGeometry(r1, r2, h, n);

export function barrel() {
  const g = new THREE.Group();
  mesh(C(0.13, 0.13, 0.32, 10), m.wood, 0, 0.16, 0, g);
  mesh(C(0.145, 0.145, 0.03, 10), m.iron, 0, 0.06, 0, g); mesh(C(0.145, 0.145, 0.03, 10), m.iron, 0, 0.26, 0, g);
  return g;
}
export function crate(s = 0.3) {
  const g = new THREE.Group();
  mesh(B(s, s, s), m.wood, 0, s / 2, 0, g);
  for (const sx of [-1, 1]) mesh(B(0.02, s * 1.02, s * 1.02), m.dark, sx * s * 0.48, s / 2, 0, g);
  mesh(B(s * 1.02, 0.03, s * 1.02), m.dark, 0, s * 0.98, 0, g);
  return g;
}
function spear(g, x, z, lean) {
  const s = mesh(C(0.012, 0.012, 0.66, 5), m.wood, x, 0.33, z, g); s.rotation.x = lean;
  const t = mesh(new THREE.ConeGeometry(0.025, 0.08, 5), m.steel, x, 0.69, z + Math.sin(lean) * 0.36, g); t.rotation.x = lean;
}
export function weaponRack() {
  const g = new THREE.Group();
  for (const x of [-0.32, 0.32]) mesh(B(0.05, 0.55, 0.05), m.dark, x, 0.275, 0, g);
  mesh(B(0.72, 0.04, 0.06), m.dark, 0, 0.48, 0, g); mesh(B(0.72, 0.04, 0.06), m.dark, 0, 0.12, 0, g);
  for (let i = 0; i < 5; i++) spear(g, -0.24 + i * 0.12, 0.02, -0.12);
  // kalkanlar
  for (const x of [-0.2, 0.2]) { const sh = mesh(C(0.11, 0.11, 0.025, 12), m.blue, x, 0.3, 0.07, g); sh.rotation.x = Math.PI / 2; const b = mesh(C(0.03, 0.03, 0.03, 8), m.gold, x, 0.3, 0.085, g); b.rotation.x = Math.PI / 2; }
  return g;
}
export function swordRack() {
  const g = new THREE.Group();
  mesh(B(0.6, 0.08, 0.16), m.dark, 0, 0.04, 0, g); mesh(B(0.6, 0.05, 0.05), m.dark, 0, 0.42, -0.04, g);
  for (const x of [-0.24, 0.24]) mesh(B(0.04, 0.44, 0.04), m.dark, x, 0.22, -0.04, g);
  for (let i = 0; i < 4; i++) {
    const x = -0.15 + i * 0.1;
    mesh(B(0.025, 0.3, 0.01), m.steel, x, 0.24, 0.01, g); mesh(B(0.07, 0.015, 0.02), m.gold, x, 0.385, 0.01, g); mesh(B(0.015, 0.06, 0.015), m.dark, x, 0.42, 0.01, g);
  }
  return g;
}
export function armorStand() {
  const g = new THREE.Group();
  mesh(C(0.1, 0.12, 0.04, 8), m.dark, 0, 0.02, 0, g); mesh(B(0.03, 0.4, 0.03), m.dark, 0, 0.22, 0, g);
  mesh(B(0.19, 0.2, 0.12), m.steel, 0, 0.33, 0, g); mesh(B(0.25, 0.05, 0.13), m.steel, 0, 0.42, 0, g);
  mesh(B(0.13, 0.13, 0.13), m.steel, 0, 0.53, 0, g); mesh(B(0.1, 0.015, 0.01), m.iron, 0, 0.54, 0.066, g); mesh(B(0.02, 0.07, 0.1), m.red, 0, 0.63, 0, g);
  mesh(B(0.12, 0.12, 0.02), m.blue, 0, 0.33, 0.065, g);
  return g;
}
export function dummy() {
  const g = new THREE.Group();
  mesh(B(0.04, 0.55, 0.04), m.dark, 0, 0.275, 0, g);
  mesh(C(0.09, 0.1, 0.24, 7), m.straw, 0, 0.36, 0, g);
  mesh(new THREE.SphereGeometry(0.075, 7, 5), m.straw, 0, 0.55, 0, g);
  mesh(B(0.42, 0.035, 0.035), m.dark, 0, 0.42, 0, g);
  mesh(B(0.2, 0.03, 0.2), m.rope, 0, 0.29, 0, g);
  const pad = mesh(C(0.09, 0.09, 0.02, 10), m.red, 0, 0.38, 0.1, g); pad.rotation.x = Math.PI / 2;
  return g;
}
export function target() {
  const g = new THREE.Group();
  for (const [x, z, r] of [[-0.12, -0.06, 0.25], [0.12, -0.06, -0.25], [0, 0.1, 0]]) { const l = mesh(B(0.03, 0.55, 0.03), m.dark, x, 0.25, z, g); l.rotation.z = r; if (!r) l.rotation.x = -0.3; }
  const cols = [m.white, m.red, m.white, m.red, m.gold];
  cols.forEach((c, i) => { const d = mesh(C(0.24 - i * 0.05, 0.24 - i * 0.05, 0.03 + i * 0.006, 16), c, 0, 0.42, -0.04 + i * 0.004, g); d.rotation.x = Math.PI / 2 - 0.15; });
  for (let i = 0; i < 2; i++) { const a = mesh(C(0.006, 0.006, 0.2, 4), m.wood, 0.05 - i * 0.09, 0.44 + i * 0.05, 0.05, g); a.rotation.x = Math.PI / 2; }
  return g;
}
export function anvil() {
  const g = new THREE.Group();
  mesh(C(0.12, 0.14, 0.18, 8), m.wood, 0, 0.09, 0, g);
  mesh(B(0.12, 0.06, 0.08), m.iron, 0, 0.21, 0, g); mesh(B(0.26, 0.06, 0.1), m.iron, 0.02, 0.27, 0, g);
  const horn = mesh(new THREE.ConeGeometry(0.045, 0.12, 6), m.iron, -0.16, 0.27, 0, g); horn.rotation.z = Math.PI / 2;
  const ham = mesh(B(0.03, 0.16, 0.03), m.dark, 0.06, 0.32, 0.03, g); ham.rotation.z = 1.2; mesh(B(0.07, 0.04, 0.04), m.iron, 0.13, 0.35, 0.03, g);
  return g;
}
export function forge() {
  const g = new THREE.Group();
  mesh(B(0.6, 0.32, 0.45), m.stone, 0, 0.16, 0, g);
  mesh(B(0.44, 0.04, 0.3), m.coal, 0, 0.33, 0, g);
  mesh(B(0.2, 0.8, 0.2), m.stone, 0, 0.6, -0.14, g); // baca
  g.userData.fire = new THREE.Vector3(0, 0.38, 0);
  return g;
}
export function ballPile() {
  const g = new THREE.Group(), geo = new THREE.SphereGeometry(0.06, 7, 5);
  for (let y = 0; y < 3; y++) for (let i = 0; i < 3 - y; i++) for (let j = 0; j < 3 - y; j++)
    mesh(geo, m.iron, (i - (2 - y) / 2) * 0.12, 0.06 + y * 0.1, (j - (2 - y) / 2) * 0.12, g);
  return g;
}
export function rockPile() {
  const g = new THREE.Group();
  for (let i = 0; i < 9; i++) { const r = 0.08 + Math.random() * 0.06; mesh(new THREE.DodecahedronGeometry(r, 0), m.stone, (Math.random() - 0.5) * 0.4, r * 0.8 + (i > 5 ? 0.1 : 0), (Math.random() - 0.5) * 0.4, g).rotation.set(i, i * 2, 0); }
  return g;
}
export function arrowBasket() {
  const g = new THREE.Group();
  mesh(C(0.09, 0.07, 0.2, 9), m.rope, 0, 0.1, 0, g);
  for (let i = 0; i < 9; i++) {
    const a = mesh(C(0.006, 0.006, 0.36, 4), m.wood, (Math.random() - 0.5) * 0.1, 0.27, (Math.random() - 0.5) * 0.1, g); a.rotation.set((Math.random() - 0.5) * 0.3, 0, (Math.random() - 0.5) * 0.3);
    mesh(B(0.03, 0.04, 0.005), m.white, a.position.x, 0.43, a.position.z, g);
  }
  return g;
}
export function shieldWall() {
  const g = new THREE.Group();
  mesh(B(0.9, 0.05, 0.05), m.dark, 0, 0.42, 0, g);
  for (const x of [-0.42, 0.42]) mesh(B(0.05, 0.45, 0.05), m.dark, x, 0.22, 0, g);
  for (let i = 0; i < 3; i++) {
    const x = -0.26 + i * 0.26;
    const s = mesh(C(0.12, 0.12, 0.025, 12), i === 1 ? m.red : m.blue, x, 0.28, 0.04, g); s.rotation.x = Math.PI / 2;
    const b = mesh(C(0.035, 0.035, 0.03, 8), m.gold, x, 0.28, 0.055, g); b.rotation.x = Math.PI / 2;
  }
  return g;
}
export function tent(color = 0x3d55c4) {
  const g = new THREE.Group();
  const t = mesh(new THREE.ConeGeometry(0.75, 0.9, 6), M(color), 0, 0.45, 0, g);
  mesh(new THREE.ConeGeometry(0.76, 0.18, 6, 1, true), m.white, 0, 0.42, 0, g);
  mesh(B(0.025, 1.15, 0.025), m.dark, 0, 0.58, 0, g);
  const f = mesh(B(0.02, 0.12, 0.2), M(color), 0, 1.08, 0.1, g);
  mesh(B(0.3, 0.4, 0.02), m.dark, 0, 0.2, 0.62, g).rotation.x = -0.6;
  return g;
}

// Hepsini yerleştirir. put(obj, x, z, ry, s, colliderHalf)
export function placeWarDecor(g, addCollider, fires) {
  const put = (o, x, z, ry = 0, s = 1, h = 0) => { o.position.set(x, 0, z); o.rotation.y = ry; o.scale.setScalar(s); g.add(o); if (h) addCollider(x, z, h * s); return o; };
  // --- Kale avlusu: mancınık cephanesi ve silahlar ---
  put(rockPile(), 3.6, -4.3, 0, 1.3, 0.25);
  put(rockPile(), 1.4, -2.4, 1, 1.1, 0.22);
  put(barrel(), 1.3, -4.4, 0, 1.2, 0.17); put(barrel(), 1.0, -4.65, 0, 1.2, 0.17); put(crate(), 1.2, -4.95, 0.3, 1.1, 0.2);
  put(weaponRack(), -4.25, -4.4, Math.PI / 2, 1.2, 0.3);
  put(weaponRack(), -4.25, -5.6, Math.PI / 2, 1.2, 0.3);
  put(arrowBasket(), -4.2, -2.6, 0, 1.2, 0.12); put(arrowBasket(), -3.9, -2.8, 0, 1.1, 0.12);
  put(shieldWall(), 4.25, -6.0, -Math.PI / 2, 1.2, 0.35);
  put(crate(), 4.2, -7.2, 0.2, 1.2, 0.2); put(crate(0.24), 4.2, -7.2, 0.6, 1.2).position.y = 0.36;
  put(barrel(), 3.9, -7.6, 0, 1.2, 0.17);
  // --- Kışla önü: talim alanı ---
  put(dummy(), 4.4, -15.0, -Math.PI / 2, 1.2, 0.15);
  put(dummy(), 4.4, -17.8, -Math.PI / 2, 1.2, 0.15);
  put(target(), 3.9, -14.1, -Math.PI / 2, 1.2, 0.15);
  put(swordRack(), 6.0, -18.6, -Math.PI / 2, 1.2, 0.3);
  put(armorStand(), 5.6, -14.4, -Math.PI / 2, 1.3, 0.12);
  // --- Demirhane ve silahlık (sol tarafta) ---
  const fg = put(forge(), -7.6, -15.6, Math.PI / 2, 1.4, 0.4); fires.push(fg.localToWorld(fg.userData.fire.clone()));
  put(anvil(), -6.4, -15.9, 0.3, 1.4, 0.18);
  put(weaponRack(), -5.2, -14.3, 0, 1.3, 0.35);
  put(weaponRack(), -6.6, -14.3, 0, 1.3, 0.35);
  put(swordRack(), -4.5, -15.8, Math.PI / 2, 1.3, 0.3);
  put(armorStand(), -4.6, -17.2, Math.PI / 2, 1.3, 0.12);
  put(armorStand(), -4.6, -18.1, Math.PI / 2, 1.3, 0.12);
  put(shieldWall(), -6.4, -18.9, 0, 1.3, 0.4);
  put(ballPile(), -7.8, -18.2, 0, 1.3, 0.2);
  put(barrel(), -8.4, -17.2, 0, 1.3, 0.18); put(barrel(), -8.1, -17.5, 0, 1.3, 0.18); put(crate(), -8.5, -16.6, 0.4, 1.3, 0.22);
  put(arrowBasket(), -5.5, -17.6, 0, 1.3, 0.12);
  // --- Ön surun arkasında yedek cephane ---
  put(crate(), -2.2, -0.9, 0.2, 1.1, 0.2); put(arrowBasket(), -2.6, -0.8, 0, 1.1, 0.12);
  put(crate(), 2.2, -0.9, -0.3, 1.1, 0.2); put(barrel(), 2.6, -0.85, 0, 1.1, 0.16);
  // --- Dış sur içinde askeri çadırlar ---
  for (const [x, z, c] of [[10.6, -11.4, 0x3d55c4], [13.2, -11.6, 0xe8b830], [-10.6, -11.4, 0x3d55c4], [-13.2, -11.6, 0xc0392b]]) put(tent(c), x, z, Math.random() * 6, 1, 0.55);
}
