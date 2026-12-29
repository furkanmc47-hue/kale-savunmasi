// Animasyonlu oyuncu karakterleri (Quaternius "King", CC0).
// Her rol aynı iskeleti kullanır ama kendi rengini, saçını ve silahını alır.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { chars } from 'virtual:assets';

const BASES = {};   // k: kral, b: tüccar, f: çiftçi  → { src, h0 }
let SRC = null, H0 = 1, CLIPS = {};
const HEIGHT = 0.74; // oyundaki boy (dünya birimi)

function b64ToBuf(b64) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }

export async function loadChars() {
  if (!chars.king) return;
  for (const [k, file] of [['k', 'king'], ['b', 'businessman'], ['f', 'farmer']]) {
    if (!chars[file]) continue;
    const g = await new Promise((res, rej) => new GLTFLoader().parse(b64ToBuf(chars[file]), '', res, rej));
    const src = g.scene;
    if (k === 'k') for (const c of g.animations) CLIPS[c.name.split('|').pop()] = c;
    src.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(src, true), h0 = Math.max(0.001, box.max.y - box.min.y);
    src.position.y = -box.min.y; // ayaklar y=0'da
    BASES[k] = { src, h0 };
  }
  SRC = BASES.k.src; H0 = BASES.k.h0;
}
export const charsReady = () => !!SRC;
// Pazardaki terzi: model + renk seçenekleri. Kıyafet kodu: harf (model) + rakam (renk), '' = rolün varsayılanı
export const OUTFIT_MODELS = [['k', 'Saraylı'], ['b', 'Tüccar'], ['f', 'Çiftçi']];
export const OUTFIT_COLORS = [0x2c3c9e, 0x8c1f1c, 0x355f2a, 0x6a3d8a, 0xc08a1e, 0x2a7f86, 0x3a3a42, 0xd8d0c0];
// her modelin "ana kumaş" malzemesi ve canlandırılacak ikincil renkleri
const MAIN = { k: 'Blue', b: 'Suit', f: 'LightBlue' };
const BASE_FIX = { b: { White: 0xf0ece0, Tie: 0x9a1b22, Black: 0x2a2018, Hair: 0x4a3020 }, f: {} };

// rol görünümleri: malzeme adı → renk; crown: taç görünsün mü
export const LOOKS = {
  kral:    { label: 'Kral',    weapon: null, crown: true, Blue: 0x2c3c9e, Metal: 0xb8bcc8, Beige: 0xe8dcc0 },
  komutan: { label: 'Komutan', weapon: 'sword',   crown: false, Blue: 0x8c1f1c, Metal: 0x9aa3b4, Hair_White: 0x3b2716, Gold: 0xd8d8e0 },
  topcu:   { label: 'Topçu',   weapon: 'hammer',  crown: false, Blue: 0x355f2a, Metal: 0x6b4a2c, Hair_White: 0x6b3d1e, Beige: 0xb89a62 },
  yok:     { label: 'Gezgin',  weapon: 'staff',   crown: false, Blue: 0x6a5a48, Metal: 0x5a5048, Hair_White: 0x2a1d14 },
};

const PROP_M = {
  gold: new THREE.MeshStandardMaterial({ color: 0xe6b42c, metalness: 0.9, roughness: 0.28 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xd0d6e2, metalness: 0.9, roughness: 0.25 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.85 }),
  ruby: new THREE.MeshStandardMaterial({ color: 0xd0203a, emissive: 0x500010, roughness: 0.1, metalness: 0.3 }),
  iron: new THREE.MeshStandardMaterial({ color: 0x3a3a40, metalness: 0.8, roughness: 0.45 }),
};
// silah: boyutlar karakter boyuna oranla (1 = karakter boyu)
function makeProp(kind) {
  const g = new THREE.Group(), add = (geo, m, y, ry = 0) => { const o = new THREE.Mesh(geo, m); o.position.y = y; o.rotation.y = ry; o.castShadow = true; g.add(o); return o; };
  if (kind === 'sword') {
    add(new THREE.BoxGeometry(0.035, 0.42, 0.012), PROP_M.steel, 0.27);
    add(new THREE.BoxGeometry(0.13, 0.02, 0.03), PROP_M.gold, 0.055);
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 6), PROP_M.wood, 0.0);
    add(new THREE.SphereGeometry(0.02, 8, 6), PROP_M.gold, -0.05);
  } else if (kind === 'hammer') {
    add(new THREE.CylinderGeometry(0.013, 0.013, 0.42, 6), PROP_M.wood, 0.15);
    add(new THREE.BoxGeometry(0.15, 0.08, 0.08), PROP_M.iron, 0.36);
  } else if (kind === 'scepter') {
    add(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 8), PROP_M.gold, 0.15);
    add(new THREE.SphereGeometry(0.035, 12, 10), PROP_M.ruby, 0.38);
    add(new THREE.TorusGeometry(0.035, 0.007, 6, 14), PROP_M.gold, 0.38).rotation.x = Math.PI / 2;
  } else {
    add(new THREE.CylinderGeometry(0.012, 0.015, 0.6, 6), PROP_M.wood, 0.2);
  }
  return g;
}

// Yeni karakter: { root, update(dt, state), setName(text) }
// state: { mv: hareket, run: koşu, sw: saldırı, wave: el sallama, dead }
export function makeAvatar(role, outfit = '') {
  let L = LOOKS[role] || LOOKS.yok;
  const om = outfit && BASES[outfit[0]] ? outfit[0] : 'k', oc = outfit ? +outfit.slice(1) : -1;
  const base = BASES[om], h0 = base.h0;
  if (outfit) { L = { ...L, ...(BASE_FIX[om] || {}) }; if (oc >= 0 && OUTFIT_COLORS[oc] !== undefined) L[MAIN[om]] = OUTFIT_COLORS[oc]; }
  const model = skClone(base.src);
  const mats = new Map();
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = false; o.frustumCulled = false;
    const src = o.material, nm = src.name;
    if (nm === 'Gold' && !L.crown && o.parent && /Head/.test(o.name + o.parent.name)) { o.visible = false; }
    let m = mats.get(nm);
    if (!m) {
      m = src.clone();
      // koyu gelen gltf renklerini canlandır + rol renkleri
      if (L[nm] !== undefined) m.color.setHex(L[nm]);
      else m.color.multiplyScalar(nm === 'Eye' ? 1 : 1.9);
      if (nm === 'Metal' || nm === 'Metal_Dark' || nm === 'Gold') { m.metalness = nm === 'Gold' ? 0.85 : 0.45; m.roughness = 0.4; }
      else { m.metalness = 0; m.roughness = 0.8; }
      mats.set(nm, m);
    }
    o.material = m;
  });
  // taç yalnız kafada Gold malzemesi: kafa ağı birden çok parçaya bölündüyse hepsini kontrol et
  if (!L.crown) model.traverse(o => { if (o.isMesh && o.material.name === 'Gold') o.visible = false; });
  const root = new THREE.Group(); root.add(model);
  root.scale.setScalar(HEIGHT / h0);
  const mixer = new THREE.AnimationMixer(model);
  // silah sağ ele: bekleme pozunda avucun ortasına yerleştir ve dik (biraz öne eğik) tutulacak şekilde döndür
  let wrist = null, mid = null;
  model.traverse(o => { if (!o.isBone) return; if (o.name === 'WristR' || o.name === 'Wrist.R') wrist = o; if (o.name === 'Middle1R' || o.name === 'Middle1.R') mid = o; });
  if (wrist && L.weapon) {
    if (CLIPS.Idle) { const ia = mixer.clipAction(CLIPS.Idle); ia.play(); mixer.update(0.4); }
    model.updateMatrixWorld(true);
    const ws = new THREE.Vector3(); wrist.getWorldScale(ws);
    const prop = makeProp(L.weapon);
    prop.scale.setScalar(0.62 * h0 / ws.x); // karakter boyuna göre
    const wp = new THREE.Vector3(), mp = new THREE.Vector3(); wrist.getWorldPosition(wp);
    if (mid) mid.getWorldPosition(mp); else mp.copy(wp);
    const grip = wp.clone().lerp(mp, 0.85);
    // avuç yönü: el sırtından avuca (karakter +Z'ye bakar; sağ el -X tarafında)
    const dir = { sword: [0, 0.75, 0.66], hammer: [0, 0.92, 0.38], scepter: [0, 1, 0.22], staff: [0, 1, 0.12] }[L.weapon] || [0, 1, 0.2];
    const want = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir).normalize());
    const wq = new THREE.Quaternion(); wrist.getWorldQuaternion(wq);
    prop.quaternion.copy(wq.invert().multiply(want));
    prop.position.copy(wrist.worldToLocal(grip));
    // tutma noktası sapın alt kısmında olsun: yerel -Y yönünde biraz kaydır
    prop.position.add(new THREE.Vector3(0, -0.04 * h0 / ws.x, 0).applyQuaternion(prop.quaternion));
    wrist.add(prop);
    mixer.stopAllAction();
  }
  const act = {};
  for (const n of ['Idle', 'Walk', 'Run', 'Sword_Slash', 'Wave', 'Death', 'HitRecieve']) if (CLIPS[n]) act[n] = mixer.clipAction(CLIPS[n]);
  if (!L.weapon && CLIPS.Punch_Right) act.Sword_Slash = mixer.clipAction(CLIPS.Punch_Right); // silahsız: yumruk
  for (const n of ['Sword_Slash', 'Wave', 'Death', 'HitRecieve']) if (act[n]) { act[n].setLoop(THREE.LoopOnce, 1); act[n].clampWhenFinished = n === 'Death'; }
  let cur = null;
  const play = (n, fade = 0.18) => {
    if (!act[n] || cur === act[n]) return;
    const a = act[n]; a.reset().setEffectiveWeight(1).fadeIn(fade).play();
    if (cur) cur.fadeOut(fade);
    cur = a;
  };
  play('Idle', 0);
  let oneShot = 0;
  mixer.addEventListener('finished', e => { if (e.action !== act.Death) oneShot = 0; });
  return {
    root, role, outfit,
    update(dt, st) {
      if (st.dead) play('Death', 0.1);
      else if (st.sw && act.Sword_Slash && cur !== act.Sword_Slash && !oneShot) { oneShot = 1; play('Sword_Slash', 0.08); }
      else if (st.wave && act.Wave && !oneShot) { oneShot = 1; play('Wave', 0.15); }
      else if (!oneShot) play(st.mv ? (st.run ? 'Run' : 'Walk') : 'Idle');
      if (oneShot && cur && !cur.isRunning() && cur !== act.Death) oneShot = 0;
      mixer.update(dt);
    },
  };
}
