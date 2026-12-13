// Gömülü GLB modellerini yükler; tüm modeller tek bir ortak malzemeyi paylaşır.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { models, colormap } from 'virtual:assets';

const cache = {};
let sharedMat = null, enemyMat = null;

// Paletteki mavi tonları kırmızıya çevirir (düşman bayrakları ve çatıları için)
function recolorBlueToRed(src) {
  return new Promise(res => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height), a = d.data, col = new THREE.Color(), hsl = {};
      for (let i = 0; i < a.length; i += 4) {
        col.setRGB(a[i] / 255, a[i + 1] / 255, a[i + 2] / 255); col.getHSL(hsl);
        if (hsl.h > 0.53 && hsl.h < 0.75 && hsl.s > 0.2) {
          col.setHSL(0.995, Math.min(1, hsl.s * 1.1), hsl.l * 0.92);
          a[i] = col.r * 255; a[i + 1] = col.g * 255; a[i + 2] = col.b * 255;
        }
      }
      x.putImageData(d, 0, 0); res(c.toDataURL());
    };
    img.src = src;
  });
}
function prepTex(t) { t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; return t; }

function b64ToBuf(b64) {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

export async function loadAll(onProgress) {
  const tl = new THREE.TextureLoader();
  const tex = prepTex(await tl.loadAsync(colormap));
  sharedMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0 });
  const etex = prepTex(await tl.loadAsync(await recolorBlueToRed(colormap)));
  enemyMat = new THREE.MeshStandardMaterial({ map: etex, roughness: 0.85, metalness: 0 });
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
export function model(name, enemy = false) {
  const src = cache[name];
  if (!src) throw new Error('Model yok: ' + name);
  const m = src.clone(true);
  if (enemy) m.traverse(o => { if (o.isMesh) o.material = enemyMat; });
  return m;
}
export const modelNames = () => Object.keys(cache);
export const material = () => sharedMat;
