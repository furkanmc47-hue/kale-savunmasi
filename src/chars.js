// İndirilen animasyonlu karakterler (köylüler, zombi, iskelet, şövalye).
// Renkli (dokusuz) modellerin bütün parçaları tek bir SkinnedMesh'e "pişirilir": karakter başına 1 çizim çağrısı.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { chars } from 'virtual:assets';

const HUMAN = { idle: 'Idle', walk: 'Walk', run: 'Run', cheer: 'Wave', death: 'Death', atk: 'Punch_Right' };
export const KINDS = {
  farmer:      { file: 'farmer',      h: 0.7,  clips: HUMAN },
  businessman: { file: 'businessman', h: 0.71, clips: HUMAN },
  woman:       { file: 'woman',       h: 0.66, clips: { idle: 'Female_Idle', walk: 'Female_Walk', run: 'Female_Run', cheer: 'Female_Clapping', death: 'Female_Death', atk: 'Female_Punch' } },
  zombie:      { file: 'zombie',      h: 0.74, clips: { idle: 'Idle', walk: 'Walk', run: 'Run', atk: 'Punch', death: 'Death', cheer: 'Idle_Attack' } },
  skeleton:    { file: 'skeleton',    h: 0.74, clips: { idle: 'Idle', walk: 'Walk', run: 'Run', atk: 'Attack', death: 'Death', cheer: 'Jump' } },
  knight:      { file: 'knight',      h: 1.0,  clips: { idle: 'ArmatureAction' } },
};
const SRC = {};
function b64ToBuf(b64) { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }

export async function loadCharKinds() {
  for (const [k, K] of Object.entries(KINDS)) {
    if (!chars[K.file]) continue;
    try {
      const g = await new Promise((res, rej) => new GLTFLoader().parse(b64ToBuf(chars[K.file]), '', res, rej));
      const clips = {};
      for (const c of g.animations) { const n = c.name.split('|').pop(); if (!clips[n]) clips[n] = c; }
      g.scene.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(g.scene, true);
      SRC[k] = { scene: g.scene, clips, h0: Math.max(0.001, box.max.y - box.min.y), y0: box.min.y, cache: new Map() };
    } catch (e) { console.warn('karakter yüklenemedi', k, e); }
  }
}
export const charReady = k => !!SRC[k];

const BAKED_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.05 });
// palette: malzeme adı → renk; bright: kalan renkleri çarp (koyu gelen gltf renkleri)
function bakeTemplate(k, palette = {}, bright = 1.6) {
  const s = SRC[k], root = skClone(s.scene);
  root.updateMatrixWorld(true);
  const meshes = []; root.traverse(o => { if (o.isSkinnedMesh) meshes.push(o); });
  const textured = meshes.some(m => m.material && m.material.map);
  if (textured || !meshes.length) {
    // dokulu modeller: malzemeyi paylaş, sadece gölge/sınırlama ayarı
    for (const m of meshes) { m.castShadow = true; m.receiveShadow = false; m.frustumCulled = false; }
    return root;
  }
  // tek iskelet: bütün kemikleri birleştir, ters bağlama matrisleri tutarlı mı?
  const bones = [], inv = [], idx = new Map();
  for (const m of meshes) m.skeleton.bones.forEach((b, i) => {
    if (idx.has(b)) return;
    idx.set(b, bones.length); bones.push(b); inv.push(m.skeleton.boneInverses[i].clone());
  });
  for (const m of meshes) m.skeleton.bones.forEach((b, i) => { if (!m.skeleton.boneInverses[i].equals(inv[idx.get(b)])) m.userData.badInv = true; });
  if (meshes.some(m => m.userData.badInv)) {
    // birleştirilemiyor: en azından renkleri uygula (malzemeler ada göre paylaşılır)
    const mats = new Map();
    for (const m of meshes) {
      m.castShadow = true; m.frustumCulled = false;
      const mt = m.material; let c = mats.get(mt.name);
      if (!c) { c = mt.clone(); if (palette[mt.name] !== undefined) c.color.setHex(palette[mt.name]); else if (!/^Eyes?$/.test(mt.name)) c.color.multiplyScalar(bright); c.metalness = 0; c.roughness = 0.8; mats.set(mt.name, c); }
      m.material = c;
    }
    return root;
  }
  const geos = [];
  for (const m of meshes) {
    if (!m.visible) continue;
    const g = m.geometry.clone();
    for (const k2 of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(k2)) g.deleteAttribute(k2);
    const g2 = g.index ? g.toNonIndexed() : g;
    g2.applyMatrix4(m.bindMatrix);
    const si = g2.attributes.skinIndex;
    for (let i = 0; i < si.count; i++) for (let c = 0; c < 4; c++) si.setComponent(i, c, idx.get(m.skeleton.bones[si.getComponent(i, c)]));
    const mt = m.material, col = new THREE.Color();
    if (palette[mt.name] !== undefined) col.setHex(palette[mt.name]); else col.copy(mt.color).multiplyScalar(mt.name === 'Eye' || mt.name === 'Eyes' ? 1 : bright);
    const arr = new Float32Array(g2.attributes.position.count * 3);
    for (let i = 0; i < arr.length; i += 3) { arr[i] = col.r; arr[i + 1] = col.g; arr[i + 2] = col.b; }
    g2.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    g2.attributes.skinIndex = new THREE.BufferAttribute(new Uint16Array(si.array), 4);
    g2.groups = [];
    geos.push(g2);
  }
  const merged = mergeNonIndexed(geos);
  const sm = new THREE.SkinnedMesh(merged, BAKED_MAT);
  sm.castShadow = true; sm.receiveShadow = false; sm.frustumCulled = false;
  for (const m of meshes) m.parent.remove(m);
  root.add(sm);
  sm.bind(new THREE.Skeleton(bones, inv), new THREE.Matrix4());
  return root;
}
function mergeNonIndexed(geos) {
  let n = 0; for (const g of geos) n += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const [name, size, T] of [['position', 3, Float32Array], ['normal', 3, Float32Array], ['color', 3, Float32Array], ['skinIndex', 4, Uint16Array], ['skinWeight', 4, Float32Array]]) {
    const a = new T(n * size); let o = 0;
    for (const g of geos) { const src = g.attributes[name]; for (let i = 0; i < src.count; i++) for (let c = 0; c < size; c++) a[o++] = src.getComponent(i, c); }
    out.setAttribute(name, new THREE.BufferAttribute(a, size));
  }
  return out;
}

// Yeni karakter: { root, update(dt, st) }  st: { mv, run, atk, cheer, dead }
export function makeChar(k, palette = null, key = '') {
  const s = SRC[k], K = KINDS[k];
  const ck = key || JSON.stringify(palette || {});
  let tpl = s.cache.get(ck); if (!tpl) { tpl = bakeTemplate(k, palette || {}); s.cache.set(ck, tpl); }
  const model = skClone(tpl);
  model.position.y = -s.y0;
  const root = new THREE.Group(); root.add(model); root.scale.setScalar(K.h / s.h0);
  const mixer = new THREE.AnimationMixer(model), act = {};
  for (const [role, name] of Object.entries(K.clips)) if (s.clips[name]) act[role] = mixer.clipAction(s.clips[name]);
  for (const r of ['atk', 'death']) if (act[r]) { act[r].setLoop(THREE.LoopOnce, 1); act[r].clampWhenFinished = true; }
  if (act.cheer && k !== 'woman') act.cheer.setLoop(THREE.LoopRepeat);
  let cur = null;
  const play = (r, fade = 0.2) => {
    const a = act[r] || act.idle; if (!a || cur === a) return;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play(); if (cur) cur.fadeOut(fade); cur = a;
  };
  play('idle', 0); mixer.update(Math.random() * 2);
  return {
    root, kind: k,
    update(dt, st = {}) {
      if (st.dead) play('death', 0.1);
      else if (st.atk && act.atk) { if (cur !== act.atk || !cur.isRunning()) { if (cur === act.atk) cur.reset(); play('atk', 0.1); } }
      else if (st.cheer) play('cheer');
      else play(st.mv ? (st.run ? 'run' : 'walk') : 'idle');
      if (cur === act.atk && !cur.isRunning() && !st.atk) play('idle');
      mixer.update(dt);
    },
  };
}
