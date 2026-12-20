// Low-poly insan figürleri (askerler ve kral) ve isim etiketleri. Kit'te insan modeli yok, burada kurulur.
// Yeni grafik: yumuşak gölgelendirme, PBR (metal/pürüz), yuvarlak uzuvlar, yüz detayı, pelerinler.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.78, metalness: 0, ...o });
const cloth = c => M(c, { roughness: 0.92 });
const metal = (c, r = 0.32) => M(c, { roughness: r, metalness: 0.85 });
const mat = {
  skin: M(0xf0c29c, { roughness: 0.62 }), blue: cloth(0x3651c0), navy: cloth(0x22306f), gold: metal(0xe6b42c, 0.28),
  steel: metal(0xc4ccdc, 0.3), steelDark: metal(0x7a8296, 0.4), wood: M(0x7f4b2a, { roughness: 0.85 }), dark: cloth(0x33261d),
  green: cloth(0x4a7535), purple: cloth(0x642882), white: M(0xf4eee2, { roughness: 1 }), red: cloth(0xb02a26),
  leather: M(0x63401f, { roughness: 0.7 }), boot: M(0x2c1d14, { roughness: 0.6 }), eye: M(0x1a1410, { roughness: 0.3 }),
  hair: cloth(0x4a2e1a), gem: M(0xd0203a, { roughness: 0.1, metalness: 0.3, emissive: 0x500010 }), gemB: M(0x2a6ad8, { roughness: 0.1, metalness: 0.3, emissive: 0x081840 }),
  beard: M(0xe8e2d6, { roughness: 1 })
};
// Ortak geometri önbelleği (çok figür olduğu için)
const GC = new Map();
const geo = (key, make) => { let g = GC.get(key); if (!g) { g = make(); GC.set(key, g); } return g; };
const rbox = (w, h, d) => geo(`b${w},${h},${d}`, () => {
  // köşeleri hafif yuvarlatılmış kutu: kutu + vertex normallerini küreye doğru bük (yumuşak ışık)
  const g = new THREE.BoxGeometry(w, h, d, 2, 2, 2); const p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.set(p.getX(i) / w, p.getY(i) / h, p.getZ(i) / d).normalize(); n.setXYZ(i, n.getX(i) * 0.55 + v.x * 0.45, n.getY(i) * 0.55 + v.y * 0.45, n.getZ(i) * 0.55 + v.z * 0.45); }
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const ex = Math.abs(x) > w * 0.49, ey = Math.abs(y) > h * 0.49, ez = Math.abs(z) > d * 0.49; if (ex + ey + ez >= 2) { const k = 0.82; if (ex && ey) { p.setX(i, x * (ez ? k : 0.93)); p.setY(i, y * 0.93); } if (ez && (ex || ey)) p.setZ(i, z * 0.93); } }
  n.needsUpdate = true; return g;
});
const box = (parent, w, h, d, m, x, y, z) => {
  const o = new THREE.Mesh(rbox(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o;
};
const cap = (parent, r, len, m, x, y, z) => { // kapsül uzuv (merkez = orta)
  const o = new THREE.Mesh(geo(`c${r},${len}`, () => new THREE.CapsuleGeometry(r, len, 3, 8)), m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o;
};
const sph = (parent, r, m, x, y, z, sx = 1, sy = 1, sz = 1) => {
  const o = new THREE.Mesh(geo(`s${r}`, () => new THREE.SphereGeometry(r, 14, 10)), m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.castShadow = true; parent.add(o); return o;
};
const cyl = (parent, rt, rb, h, m, x, y, z, seg = 10) => {
  const o = new THREE.Mesh(geo(`y${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o;
};
const cone = (parent, r, h, m, x, y, z, seg = 10) => {
  const o = new THREE.Mesh(geo(`k${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg)), m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o;
};
const pivot = (parent, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };
// pelerin: bükülebilen ince plaka (animasyonda sallanır)
function cape(parent, w, h, m, y, z) {
  const pv = pivot(parent, 0, y, z);
  const g = geo(`cape${w},${h}`, () => { const g = new THREE.PlaneGeometry(w, h, 1, 4); g.translate(0, -h / 2, 0); return g; });
  const mm = m.clone(); mm.side = THREE.DoubleSide;
  const o = new THREE.Mesh(g, mm); o.castShadow = true; pv.add(o); pv.rotation.x = 0.08; return pv;
}

// Figür +Z yönüne bakar. kind: piyade | okcu | sovalye | kral | koylu
export function figure(kind, color, doCompact = true) {
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body);
  const ud = g.userData; ud.legs = []; ud.kind = kind;
  const tunic = color ? cloth(color) : { piyade: mat.blue, okcu: mat.green, sovalye: mat.steel, kral: mat.purple, koylu: mat.leather }[kind];
  const knight = kind === 'sovalye', king = kind === 'kral';
  if (!king) {
    for (const sx of [-1, 1]) {
      const hip = pivot(body, sx * 0.042, 0.165, 0);
      cap(hip, 0.03, 0.09, knight ? mat.steel : mat.dark, 0, -0.065, 0);
      box(hip, 0.062, 0.04, 0.09, knight ? mat.steelDark : mat.boot, 0, -0.145, 0.012); // çizme
      ud.legs.push(hip);
    }
    // gövde: hafif konik tunik
    cyl(body, 0.082, 0.095, 0.17, tunic, 0, 0.245, 0, 10).scale.z = 0.72;
    cyl(body, 0.098, 0.1, 0.03, mat.leather, 0, 0.18, 0, 10).scale.z = 0.74; // kemer
    box(body, 0.03, 0.026, 0.012, mat.gold, 0, 0.18, 0.074); // toka
    if (knight) {
      box(body, 0.12, 0.14, 0.02, mat.blue, 0, 0.235, 0.066); // armalı önlük
      box(body, 0.03, 0.08, 0.004, mat.gold, 0, 0.245, 0.077); box(body, 0.07, 0.02, 0.004, mat.gold, 0, 0.26, 0.077);
      for (const sx of [-1, 1]) sph(body, 0.05, mat.steel, sx * 0.095, 0.32, 0, 1, 0.7, 1); // omuzluk
      ud.cape = cape(body, 0.17, 0.26, mat.navy, 0.33, -0.065);
    } else if (kind === 'piyade') {
      for (const sx of [-1, 1]) sph(body, 0.04, mat.steelDark, sx * 0.09, 0.315, 0, 1, 0.6, 1);
      box(body, 0.15, 0.1, 0.02, mat.steelDark, 0, 0.27, 0.06).scale.set(1, 1, 1); // göğüslük
    }
  } else {
    cyl(body, 0.095, 0.13, 0.34, mat.purple, 0, 0.17, 0, 12).scale.z = 0.75; // uzun kaftan
    cyl(body, 0.104, 0.108, 0.035, mat.gold, 0, 0.2, 0, 12).scale.z = 0.76;
    box(body, 0.03, 0.3, 0.006, mat.gold, 0, 0.17, 0.083); // ön altın şerit
    cyl(body, 0.118, 0.12, 0.05, mat.white, 0, 0.33, 0, 12).scale.z = 0.8; // kürk yaka
    for (let i = 0; i < 5; i++) sph(body, 0.008, mat.dark, -0.08 + i * 0.04, 0.33, 0.09); // kürk benekleri
    ud.cape = cape(body, 0.24, 0.32, mat.red, 0.34, -0.075);
  }
  // baş
  const headY = king ? 0.41 : 0.385;
  const head = pivot(body, 0, headY, 0); ud.head = head;
  sph(head, 0.062, mat.skin, 0, 0, 0, 0.95, 1.05, 0.95);
  for (const sx of [-1, 1]) sph(head, 0.0095, mat.eye, sx * 0.022, 0.008, 0.056);
  sph(head, 0.011, mat.skin, 0, -0.008, 0.06); // burun
  if (kind === 'koylu' || kind === 'okcu' || (kind === 'piyade' && color)) sph(head, 0.064, mat.hair, 0, 0.022, -0.008, 1, 0.7, 1); // saç
  if (kind === 'piyade') {
    sph(head, 0.07, mat.steel, 0, 0.025, 0, 1, 0.85, 1).scale.y = 0.8; // miğfer kubbe
    cyl(head, 0.075, 0.075, 0.018, mat.steel, 0, 0.012, 0, 12); cone(head, 0.015, 0.05, mat.gold, 0, 0.09, 0, 6);
    box(head, 0.012, 0.045, 0.015, mat.steel, 0, -0.008, 0.068); // burun koruması
  }
  if (kind === 'koylu' && Math.random() < 0.6) cyl(head, 0.04, 0.1, 0.06, M(0xd8c27a, { roughness: 1 }), 0, 0.06, 0, 10);
  if (kind === 'koylu' && Math.random() < 0.5) box(body, 0.12, 0.1, 0.08, mat.wood, 0, 0.27, -0.1); // sırt sepeti
  if (kind === 'okcu') { const h = cone(head, 0.078, 0.14, tunic === mat.green ? mat.green : tunic, 0, 0.06, -0.012, 8); h.rotation.x = -0.25; cyl(head, 0.072, 0.072, 0.012, mat.leather, 0, 0.02, 0, 10); }
  if (knight) {
    cyl(head, 0.072, 0.07, 0.13, mat.steel, 0, 0.01, 0, 12); // kova miğfer
    sph(head, 0.07, mat.steel, 0, 0.075, 0, 1, 0.45, 1);
    box(head, 0.1, 0.012, 0.01, mat.eye, 0, 0.012, 0.07); // göz yarığı
    box(head, 0.014, 0.05, 0.01, mat.gold, 0, -0.02, 0.071);
    const pl = box(head, 0.02, 0.07, 0.1, mat.red, 0, 0.125, -0.012); pl.rotation.x = -0.3; // sorguç
  }
  if (king) {
    sph(head, 0.064, mat.beard, 0, 0.026, -0.01, 1, 0.7, 1); // ak saç
    const bd = sph(head, 0.045, mat.beard, 0, -0.045, 0.03, 1, 1.15, 0.7); bd.rotation.x = 0.2; // sakal
    cyl(head, 0.066, 0.068, 0.045, mat.gold, 0, 0.07, 0, 12); // taç
    for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; cone(head, 0.014, 0.04, mat.gold, Math.sin(a) * 0.06, 0.11, Math.cos(a) * 0.06, 5); }
    sph(head, 0.012, mat.gem, 0, 0.07, 0.066); sph(head, 0.009, mat.gemB, 0.045, 0.07, 0.047); sph(head, 0.009, mat.gemB, -0.045, 0.07, 0.047);
  }
  // kollar
  const armM = knight ? mat.steel : king ? mat.purple : tunic;
  const armL = pivot(body, -0.112, 0.31, 0), armR = pivot(body, 0.112, 0.31, 0);
  cap(armL, 0.026, 0.1, armM, 0, -0.07, 0); cap(armR, 0.026, 0.1, armM, 0, -0.07, 0);
  if (king) for (const a of [armL, armR]) cyl(a, 0.034, 0.036, 0.03, mat.white, 0, -0.125, 0, 8);
  sph(armL, 0.025, knight ? mat.steelDark : mat.skin, 0, -0.155, 0); sph(armR, 0.025, knight ? mat.steelDark : mat.skin, 0, -0.155, 0);
  ud.armL = armL; ud.armR = armR;
  if (kind === 'piyade') {
    cyl(armR, 0.011, 0.011, 0.64, mat.wood, 0, -0.12, 0.03, 6);
    const tip = cone(armR, 0.024, 0.09, mat.steel, 0, 0.245, 0.03, 6);
    const sh = pivot(armL, -0.038, -0.1, 0.02); // yuvarlak kalkan
    const sd = cyl(sh, 0.09, 0.09, 0.022, color ? M(0x7a1f1a) : mat.blue, 0, 0, 0, 14); sd.rotation.z = Math.PI / 2;
    const rim = new THREE.Mesh(geo('rim', () => new THREE.TorusGeometry(0.09, 0.008, 6, 18)), mat.gold); rim.rotation.y = Math.PI / 2; sh.add(rim);
    sph(sh, 0.022, mat.gold, -0.012, 0, 0, 0.6, 1, 1);
    ud.shield = sh; tip.castShadow = true;
  }
  if (knight) {
    const sw = pivot(armR, 0, -0.16, 0.03); sw.rotation.x = 1.2;
    box(sw, 0.018, 0.27, 0.036, mat.steel, 0, -0.14, 0); box(sw, 0.08, 0.018, 0.022, mat.gold, 0, 0, 0);
    cyl(sw, 0.01, 0.01, 0.05, mat.leather, 0, 0.03, 0, 6); sph(sw, 0.014, mat.gold, 0, 0.06, 0);
    const sh = pivot(armL, -0.045, -0.1, 0.02); // heater kalkan
    box(sh, 0.026, 0.2, 0.15, mat.blue, 0, 0.01, 0); const bt = box(sh, 0.026, 0.1, 0.1, mat.blue, 0, -0.1, 0); bt.rotation.x = Math.PI / 4;
    box(sh, 0.03, 0.2, 0.025, mat.gold, -0.003, 0, 0); box(sh, 0.03, 0.025, 0.15, mat.gold, -0.003, 0.05, 0);
  }
  if (kind === 'okcu') {
    const bow = new THREE.Mesh(geo('bow', () => new THREE.TorusGeometry(0.14, 0.009, 6, 16, Math.PI)), mat.wood);
    bow.rotation.set(0, Math.PI / 2, Math.PI / 2); bow.position.set(-0.02, -0.15, 0.03); armL.add(bow);
    const str = new THREE.Mesh(geo('str', () => new THREE.CylinderGeometry(0.002, 0.002, 0.28, 3)), mat.white); str.position.set(-0.02, -0.15, 0.03); armL.add(str);
    const q = pivot(body, 0.035, 0.27, -0.075); q.rotation.z = 0.3; cyl(q, 0.03, 0.026, 0.18, mat.leather, 0, 0, 0, 8); // sadak
    for (let i = 0; i < 3; i++) cyl(q, 0.004, 0.004, 0.06, mat.white, -0.012 + i * 0.012, 0.11, 0, 3);
  }
  if (king) {
    cyl(armR, 0.012, 0.012, 0.34, mat.gold, 0, -0.12, 0.03, 8);
    sph(armR, 0.034, mat.gem, 0, 0.065, 0.03); // asa küresi
    const ring = new THREE.Mesh(geo('kring', () => new THREE.TorusGeometry(0.035, 0.006, 6, 14)), mat.gold); ring.position.set(0, 0.065, 0.03); ring.rotation.x = Math.PI / 2; armR.add(ring);
    armR.rotation.x = -0.5;
  }
  if (kind === 'koylu') { box(body, 0.13, 0.12, 0.012, M(0xe8dcc0, { roughness: 1 }), 0, 0.22, 0.068); } // önlük
  g.traverse(o => { if (o.isMesh) { // küçük parçalar gölge atmasın (performans)
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    o.castShadow = o.geometry.boundingSphere.radius * Math.max(o.scale.x, o.scale.y, o.scale.z) > 0.045; o.receiveShadow = false; } });
  if (doCompact) compactFigure(g);
  return g;
}

// Performans: her eklemin (gövde, baş, kollar, bacaklar) parçalarını tek ağa topla.
// Renkler köşe rengine taşınır; kumaş ve metal için iki ortak malzeme → figür başına ~10 çizim çağrısı.
const FIG_CLOTH = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
const FIG_METAL = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.85 });
export function compactFigure(root) {
  const nodes = []; root.traverse(o => { if (!o.isMesh) nodes.push(o); });
  for (const n of nodes) {
    const kids = n.children.filter(c => c.isMesh && c.material.side !== THREE.DoubleSide && !c.material.transparent);
    if (kids.length < 2) continue;
    const cloth = [], metal = [];
    for (const c of kids) {
      c.updateMatrix();
      const src = c.geometry.index ? c.geometry.toNonIndexed() : c.geometry.clone();
      src.applyMatrix4(c.matrix);
      const cnt = src.attributes.position.count, col = new Float32Array(cnt * 3), cc = c.material.color;
      const e = c.material.emissive, k = 0.6; // parlayan taşlar biraz daha açık
      for (let i = 0; i < cnt; i++) { col[i * 3] = cc.r + e.r * k; col[i * 3 + 1] = cc.g + e.g * k; col[i * 3 + 2] = cc.b + e.b * k; }
      const ng = new THREE.BufferGeometry();
      ng.setAttribute('position', src.attributes.position); ng.setAttribute('normal', src.attributes.normal); ng.setAttribute('color', new THREE.BufferAttribute(col, 3));
      (c.material.metalness > 0.5 ? metal : cloth).push(ng); n.remove(c);
    }
    for (const [list, m] of [[cloth, FIG_CLOTH], [metal, FIG_METAL]]) if (list.length) {
      const mesh = new THREE.Mesh(list.length > 1 ? mergeGeometries(list) : list[0], m); mesh.castShadow = true; n.add(mesh);
    }
  }
}

// yürüme / saldırı animasyonu
export function animateFigure(f, t, moving, attacking) {
  const u = f.userData;
  const s = moving ? Math.sin(t * 11) : 0;
  for (let i = 0; i < u.legs.length; i++) u.legs[i].rotation.x = (i ? s : -s) * 0.6;
  if (u.cape) u.cape.rotation.x = 0.1 + (moving ? 0.35 + Math.sin(t * 11) * 0.08 : Math.sin(t * 1.7) * 0.04);
  if (u.head) u.head.rotation.y = moving ? 0 : Math.sin(t * 0.6) * 0.25;
  if (u.kind === 'kral') {
    const b = f.children[0];
    if (moving) { b.rotation.z = Math.sin(t * 9) * 0.07; b.position.y = Math.abs(Math.cos(t * 9)) * 0.025; u.armL.rotation.x = Math.sin(t * 9) * 0.5; }
    else { b.rotation.z *= 0.8; b.position.y = Math.sin(t * 1.5) * 0.004; u.armL.rotation.x *= 0.8; }
    return;
  }
  if (attacking) {
    const a = (t * (u.kind === 'okcu' ? 1 : 1.3)) % 1;
    if (u.kind === 'okcu') { u.armL.rotation.x = -1.4; u.armR.rotation.x = -1.4 + Math.min(1, a * 3) * 0.4; }
    else u.armR.rotation.x = a < 0.3 ? -2.2 * (a / 0.3) : -2.2 + 2.6 * Math.min(1, (a - 0.3) / 0.2);
  } else {
    u.armL.rotation.x = -s * 0.4 + (u.kind === 'okcu' ? 0 : -0.3); u.armR.rotation.x = s * 0.4;
  }
  f.children[0].position.y = moving ? Math.abs(Math.cos(t * 11)) * 0.015 : Math.sin(t * 2) * 0.003;
}

// Yazı etiketi (sprite)
export function label(text, color = '#ffe6a8') {
  const c = document.createElement('canvas'); c.width = 512; c.height = 96;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false }));
  sp.scale.set(2.4, 0.45, 1); sp.renderOrder = 8;
  sp.userData.set = t => {
    const x = c.getContext('2d'); x.clearRect(0, 0, 512, 96);
    x.font = 'bold 54px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineWidth = 9; x.strokeStyle = 'rgba(30,18,8,.9)'; x.strokeText(t, 256, 50);
    x.fillStyle = color; x.fillText(t, 256, 50); tex.needsUpdate = true;
  };
  sp.userData.set(text); return sp;
}

// ---------------- Düşman piyadeleri (kırmızı) ----------------
const redM = cloth(0xa8322a), redDark = cloth(0x7a1f1a);
export function ladderMesh(len = 1.5) {
  const g = new THREE.Group();
  for (const x of [-0.12, 0.12]) box(g, 0.035, len, 0.035, mat.wood, x, len / 2, 0);
  for (let y = 0.12; y < len; y += 0.17) box(g, 0.24, 0.025, 0.025, mat.wood, 0, y, 0);
  return g;
}
export function enemyFigure(type) {
  const kind = type === 'dokcu' ? 'okcu' : 'piyade';
  const f = figure(kind, 0xa8322a, false);
  f.traverse(o => { if (o.isMesh && (o.material === mat.blue || o.material === mat.green)) o.material = redDark; });
  if (type === 'merdiven') {
    const l = ladderMesh(1.0); l.rotation.set(0, 0, Math.PI / 2 - 0.25); l.position.set(0.45, 0.33, -0.08); l.scale.setScalar(0.9);
    f.children[0].add(l); f.userData.carried = l;
  }
  if (type === 'kalkan') {
    const sh = new THREE.Group();
    box(sh, 0.035, 0.38, 0.26, redM, 0, 0, 0); box(sh, 0.04, 0.38, 0.05, mat.gold, 0.003, 0, 0); box(sh, 0.04, 0.05, 0.26, mat.gold, 0.003, 0.05, 0);
    sh.position.set(-0.05, -0.08, 0.1); sh.rotation.y = Math.PI / 2; f.userData.armL.add(sh);
    if (f.userData.shield) f.userData.shield.visible = false;
  }
  compactFigure(f);
  return f;
}
