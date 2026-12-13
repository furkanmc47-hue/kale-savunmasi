// Low-poly insan figürleri (askerler ve kral) ve isim etiketleri. Kit'te insan modeli yok, burada kutulardan kurulur.
import * as THREE from 'three';

const M = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true });
const mat = {
  skin: M(0xf1c7a0), blue: M(0x3d55c4), navy: M(0x26357f), gold: M(0xe8b830), steel: M(0xb9c2d6), wood: M(0x8a5230),
  dark: M(0x3a2a20), green: M(0x4f7a3a), purple: M(0x6e2a86), white: M(0xf2ece0), red: M(0xb8302a), leather: M(0x6b4423)
};
const box = (parent, w, h, d, m, x, y, z) => {
  const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o;
};
const pivot = (parent, x, y, z) => { const p = new THREE.Group(); p.position.set(x, y, z); parent.add(p); return p; };

// Figür +Z yönüne bakar. kind: piyade | okcu | sovalye | kral
export function figure(kind, color) {
  const g = new THREE.Group(); const body = new THREE.Group(); g.add(body);
  const ud = g.userData; ud.legs = []; ud.kind = kind;
  const tunic = color ? M(color) : { piyade: mat.blue, okcu: mat.green, sovalye: mat.steel, kral: mat.purple, koylu: mat.leather }[kind];
  if (kind !== 'kral') {
    for (const sx of [-1, 1]) {
      const hip = pivot(body, sx * 0.04, 0.16, 0);
      box(hip, 0.06, 0.16, 0.07, kind === 'sovalye' ? mat.steel : mat.dark, 0, -0.08, 0); ud.legs.push(hip);
    }
    box(body, 0.17, 0.17, 0.11, tunic, 0, 0.245, 0);
    box(body, 0.175, 0.03, 0.115, mat.leather, 0, 0.18, 0); // kemer
    if (kind === 'sovalye') box(body, 0.12, 0.15, 0.02, mat.blue, 0, 0.24, 0.058); // armalı önlük
  } else {
    box(body, 0.2, 0.34, 0.14, mat.purple, 0, 0.17, 0); // uzun kaftan
    box(body, 0.21, 0.04, 0.15, mat.gold, 0, 0.2, 0);
    box(body, 0.22, 0.3, 0.03, mat.red, 0, 0.19, -0.08); // pelerin
    box(body, 0.23, 0.05, 0.16, mat.white, 0, 0.33, 0); // kürk yaka
  }
  // baş
  const headY = kind === 'kral' ? 0.41 : 0.38;
  box(body, 0.11, 0.11, 0.11, mat.skin, 0, headY, 0);
  if (kind === 'piyade') { const h = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.1, 6), mat.steel); h.position.y = headY + 0.09; h.castShadow = true; body.add(h); box(body, 0.13, 0.025, 0.13, mat.steel, 0, headY + 0.045, 0); }
  if (kind === 'koylu' && Math.random() < 0.6) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.09, 0.06, 7), M(0xd8c27a)); h.position.y = headY + 0.07; body.add(h); }
  if (kind === 'koylu' && Math.random() < 0.5) box(body, 0.12, 0.1, 0.08, mat.wood, 0, 0.27, -0.1); // sırt sepeti
  if (kind === 'okcu') { const h = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.14, 5), mat.green); h.position.set(0, headY + 0.07, -0.01); h.castShadow = true; body.add(h); }
  if (kind === 'sovalye') { box(body, 0.125, 0.13, 0.125, mat.steel, 0, headY + 0.01, 0); box(body, 0.09, 0.015, 0.01, mat.dark, 0, headY + 0.02, 0.063); box(body, 0.02, 0.08, 0.09, mat.gold, 0, headY + 0.1, -0.01); }
  if (kind === 'kral') {
    box(body, 0.1, 0.06, 0.03, mat.white, 0, headY - 0.05, 0.055); // sakal
    box(body, 0.125, 0.04, 0.125, mat.gold, 0, headY + 0.07, 0);
    for (const [x, z] of [[-0.05, -0.05], [0.05, -0.05], [-0.05, 0.05], [0.05, 0.05]]) box(body, 0.025, 0.05, 0.025, mat.gold, x, headY + 0.11, z);
  }
  // kollar
  const armM = kind === 'sovalye' ? mat.steel : kind === 'kral' ? mat.purple : tunic;
  const armL = pivot(body, -0.11, kind === 'kral' ? 0.31 : 0.31, 0), armR = pivot(body, 0.11, 0.31, 0);
  box(armL, 0.05, 0.15, 0.05, armM, 0, -0.07, 0); box(armR, 0.05, 0.15, 0.05, armM, 0, -0.07, 0);
  box(armL, 0.045, 0.04, 0.045, mat.skin, 0, -0.16, 0); box(armR, 0.045, 0.04, 0.045, mat.skin, 0, -0.16, 0);
  ud.armL = armL; ud.armR = armR;
  if (kind === 'piyade') {
    const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 5), mat.wood); sp.position.set(0, -0.12, 0.03); sp.castShadow = true; armR.add(sp);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.08, 5), mat.steel); tip.position.set(0, 0.22, 0.03); armR.add(tip);
    box(armL, 0.025, 0.17, 0.13, mat.blue, -0.035, -0.1, 0.02); box(armL, 0.03, 0.04, 0.04, mat.gold, -0.05, -0.1, 0.02);
  }
  if (kind === 'sovalye') {
    box(armR, 0.02, 0.26, 0.04, mat.steel, 0, -0.24, 0.05).rotation.x = 1.2; box(armR, 0.08, 0.02, 0.02, mat.gold, 0, -0.17, 0.02);
    box(armL, 0.03, 0.2, 0.15, mat.blue, -0.04, -0.1, 0.02); box(armL, 0.035, 0.05, 0.05, mat.gold, -0.06, -0.1, 0.02);
  }
  if (kind === 'okcu') {
    const bow = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.01, 4, 10, Math.PI), mat.wood);
    bow.rotation.set(0, Math.PI / 2, Math.PI / 2); bow.position.set(-0.02, -0.15, 0.03); armL.add(bow);
    box(body, 0.06, 0.18, 0.05, mat.leather, 0.03, 0.27, -0.08).rotation.z = 0.3; // sadak
  }
  if (kind === 'kral') {
    const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.32, 5), mat.gold); sc.position.set(0, -0.12, 0.03); armR.add(sc);
    const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), mat.red); orb.position.set(0, 0.06, 0.03); armR.add(orb);
    armR.rotation.x = -0.5;
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// yürüme / saldırı animasyonu
export function animateFigure(f, t, moving, attacking) {
  const u = f.userData;
  const s = moving ? Math.sin(t * 11) : 0;
  for (let i = 0; i < u.legs.length; i++) u.legs[i].rotation.x = (i ? s : -s) * 0.6;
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
  f.children[0].position.y = moving ? Math.abs(Math.cos(t * 11)) * 0.015 : 0;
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
