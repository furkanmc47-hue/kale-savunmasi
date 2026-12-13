// Gömülü GLB modellerini yükler; tüm modeller tek bir ortak malzemeyi paylaşır.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { models, colormap } from 'virtual:assets';

const cache = {};
let sharedMat = null;

function b64ToBuf(b64) {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

export async function loadAll(onProgress) {
  const tex = await new THREE.TextureLoader().loadAsync(colormap);
  tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
  tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  sharedMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 });
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(u => (u.endsWith('colormap.png') ? colormap : u));
  const loader = new GLTFLoader(manager);
  const names = Object.keys(models); let done = 0;
  await Promise.all(names.map(n => new Promise((res, rej) => {
    loader.parse(b64ToBuf(models[n]), '', g => {
      g.scene.traverse(o => { if (o.isMesh) { o.material = sharedMat; o.castShadow = true; o.receiveShadow = true; } });
      cache[n] = g.scene; done++; onProgress && onProgress(done / names.length); res();
    }, rej);
  })));
}

// Modelin bağımsız bir kopyası (alt düğümler animasyon için ayrı tutulur)
export function model(name) {
  const src = cache[name];
  if (!src) throw new Error('Model yok: ' + name);
  return src.clone(true);
}
export const modelNames = () => Object.keys(cache);
export const material = () => sharedMat;
