// KALE SAVUNMASI — Three.js ile kuşatma savunma oyunu (Kenney Castle Kit modelleriyle)
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { loadAll, model } from './assets.js';
import { buildWorld, place, CASTLE, MOAT, WALL_H, setKingLetter, blocked, groundY } from './world.js';
import { figure, animateFigure, enemyFigure, ladderMesh, label } from './units.js';
import { loadChars, charsReady, makeAvatar, OUTFIT_MODELS, OUTFIT_COLORS } from './avatar.js';
import { loadCharKinds, charReady, makeChar } from './chars.js';
import { createEnv } from './env.js';
import { musicStart, setMood, setMusicVolume, musicVolume } from './music.js';
import { NET, ROLES, P_COLORS, hostRoom, joinRoom, leaveRoom } from './net.js';
import { Particles, sfx, audioInit as audioInit0, setMuted, muted, ambience } from './fx.js';
function audioInit() { audioInit0(); musicStart(); }

const $ = id => document.getElementById(id);
const G = 11;               // yerçekimi
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const faceYaw = (dx, dz) => Math.atan2(-dz, dx); // modeller +X yönüne bakıyor
const r2 = v => Math.round(v * 100) / 100;
const v3 = v => [r2(v.x), r2(v.y), r2(v.z)];
let uid = 0;
const TESTSHOT = location.hash.includes('shot');

// ---------------- Kurulum ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: location.hash.includes('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
$('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 400);
// Grafik kalitesi: 0 Hızlı · 1 Yüksek · 2 Ultra. "Otomatik" FPS'e bakıp kademeyi kendisi seçer.
let composer = null, bloom = null, gtao = null, grade = null;
const QN = ['⚡ Hızlı', '✨ Yüksek', '💎 Ultra'];
const Q = { mode: localStorage.getItem('kale_q2') || 'auto', tier: 1, frames: 0, acc: 0, good: 0, ultraFail: false, cool: 3 };
if (Q.mode !== 'auto') Q.tier = +Q.mode;
const qm = location.hash.match(/q=(\d)/); if (qm) { Q.mode = qm[1]; Q.tier = +qm[1]; }
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, uContrast: { value: 1.07 }, uSat: { value: 1.1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uContrast; uniform float uSat; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(c, c * vec3(0.95, 1.0, 1.07), (1.0 - l) * 0.35);   // gölgeler hafif soğuk
      c = mix(c, c * vec3(1.06, 1.0, 0.93), l * 0.3);            // ışıklar hafif sıcak
      c = (c - 0.5) * uContrast + 0.5;
      c = mix(vec3(l), c, uSat);
      gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
    }`,
};
function setupComposer() {
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 2 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  gtao.output = GTAOPass.OUTPUT.Default; gtao.blendIntensity = 0.9;
  gtao.updateGtaoMaterial({ radius: 0.55, distanceExponent: 1.5, thickness: 1.5, scale: 1.25, samples: 8, distanceFallOff: 1 });
  // etiketler, can çubukları ve saydam yüzeyler ortam gölgesine katılmasın (koyu kutu oluşturuyorlar)
  const ov = gtao._overrideVisibility.bind(gtao);
  gtao._overrideVisibility = function () {
    ov();
    this.scene.traverseVisible(o => { if (o.isSprite || (o.isMesh && o.material && o.material.transparent)) this._visibilityCache.push(o); });
    for (const o of this._visibilityCache) o.visible = false;
  };
  composer.addPass(gtao);
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.45, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  grade = new ShaderPass(GradeShader); composer.addPass(grade);
}
function applyQuality() {
  const t = Q.tier;
  renderer.setPixelRatio(t === 0 ? Math.min(devicePixelRatio, 1) : Math.min(devicePixelRatio, t === 2 ? 1.5 : 1.25));
  renderer.setSize(innerWidth, innerHeight);
  if (t > 0 && !composer) setupComposer();
  if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); gtao.enabled = t === 2; }
  if (W) {
    const ms = [1024, 2048, 2048][t];
    if (W.sun.shadow.mapSize.x !== ms) { W.sun.shadow.mapSize.set(ms, ms); if (W.sun.shadow.map) { W.sun.shadow.map.dispose(); W.sun.shadow.map = null; } }
    for (const c of env.clouds) c.children.forEach(b => (b.castShadow = t > 0));
  }
  const b = $('qualBtn'); if (b) { b.textContent = Q.mode === 'auto' ? '🤖' : QN[t].split(' ')[0]; b.title = 'Grafik: ' + (Q.mode === 'auto' ? 'Otomatik (' + QN[t] + ')' : QN[t]) + ' — tıkla: değiştir'; }
}
// FPS ölçümü: oyun zorlanırsa kalite düşer, rahatsa yükselir
function watchFps(dt) {
  if (Q.mode !== 'auto' || S.mode === 'loading' || document.hidden) return;
  if (Q.cool > 0) { Q.cool -= dt; return; }
  Q.frames++; Q.acc += dt;
  if (Q.acc < 3) return;
  const fps = Q.frames / Q.acc; Q.frames = 0; Q.acc = 0;
  if (fps < 48 && Q.tier > 0) { if (Q.tier === 2) Q.ultraFail = true; Q.tier--; Q.good = 0; Q.cool = 2; applyQuality(); }
  else if (fps > 58 && Q.tier < 2 && !(Q.tier === 1 && Q.ultraFail)) { if (++Q.good >= 3) { Q.tier++; Q.good = 0; Q.cool = 2; applyQuality(); } }
  else Q.good = 0;
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); if (composer) composer.setSize(innerWidth, innerHeight); });

let W, fx, env;
const enemies = [], projectiles = [], turrets = [], floaters = [], soldiers = [];

// ---------------- Düşman türleri ----------------
const TYPES = {
  ram:       { name: 'Koçbaşı',        model: 'siege-ram',       dead: 'siege-ram-demolished',       hp: 70,  speed: 1.5,  reward: 12, crew: 5, kind: 'melee',  dps: 5,  r: 1.0, h: 0.6 },
  ballista:  { name: 'Balista',        model: 'siege-ballista',  dead: 'siege-ballista-demolished',  hp: 40,  speed: 1.9,  reward: 10, crew: 4, kind: 'ranged', range: 14, reload: 2.6, dmg: 2,  proj: 'bolt', r: 0.8, h: 0.5 },
  catapult:  { name: 'Mancınık',       model: 'siege-catapult',  dead: 'siege-catapult-demolished',  hp: 65,  speed: 1.2,  reward: 18, crew: 4, kind: 'ranged', range: 19, reload: 4.6, dmg: 5,  proj: 'rock', r: 0.9, h: 0.6, arm: 'catapult' },
  tower:     { name: 'Kuşatma Kulesi', model: 'siege-tower',     dead: 'siege-tower-demolished',     hp: 190, speed: 0.75, reward: 30, crew: 9, kind: 'melee',  dps: 9,  r: 1.1, h: 1.3 },
  merdiven:  { name: 'Merdivenci',     inf: 'merdiven', hp: 26,  speed: 1.6,  reward: 6,  crew: 3, kind: 'climb',  dps: 2.5, r: 0.3, h: 0.25, barY: 0.8 },
  kalkan:    { name: 'Kalkanlı Er',    inf: 'kalkan',   hp: 55,  speed: 1.2,  reward: 9,  crew: 5, kind: 'melee',  dps: 2,   r: 0.32, h: 0.25, barY: 0.8, armor: 0.6 },
  dokcu:     { name: 'Düşman Okçu',    inf: 'dokcu',    hp: 22,  speed: 1.5,  reward: 7,  crew: 2, kind: 'ranged', range: 12, reload: 2.2, dmg: 1, proj: 'arrow', r: 0.3, h: 0.25, barY: 0.8 },
  zombi:     { name: 'Zombi',          inf: 'zombi', char: 'zombie',  hp: 34, speed: 0.9, reward: 7, crew: 0, kind: 'melee', dps: 2.2, r: 0.3, h: 0.25, barY: 0.95, night: true },
  iskelet:   { name: 'İskelet',        inf: 'iskelet', char: 'skeleton', hp: 24, speed: 1.7, reward: 7, crew: 0, kind: 'melee', dps: 2.6, r: 0.3, h: 0.25, barY: 0.95, night: true },
  boss:      { name: 'Kuşatma Devi',   model: 'siege-tower', dead: 'siege-tower-demolished', hp: 520, speed: 0.36, reward: 260, crew: 5, kind: 'melee', dps: 5, r: 2.0, h: 2.4, barY: 5.6, scale: 1.8, boss: true },
  trebuchet: { name: 'Büyük Mancınık', model: 'siege-trebuchet', dead: 'siege-trebuchet-demolished', hp: 115, speed: 0.6,  reward: 35, crew: 5, kind: 'ranged', range: 27, reload: 7.5, dmg: 11, proj: 'bigrock', r: 1.0, h: 0.9, arm: 'arm' }
};

// ---------------- Oyun durumu ----------------
const UPGRADES = [
  { id: 'bdmg',   name: 'Çelik Uç',          desc: 'Balista hasarı +%30',                 max: 5, cost: l => 50 + 40 * l },
  { id: 'brate',  name: 'Gergin Yay',        desc: 'Balista dolum hızı +%18',             max: 5, cost: l => 50 + 40 * l },
  { id: 'cpow',   name: 'Ağır Taş',          desc: 'Mancınık hasarı +%25, alanı +%15',     max: 5, cost: l => 70 + 50 * l },
  { id: 'crate',  name: 'Güçlü Kol',         desc: 'Mancınık dolum hızı +%18',            max: 4, cost: l => 60 + 45 * l },
  { id: 'turret', name: 'Taret Balistası',   desc: 'Kendi kendine ateş eden balista kur', max: 4, cost: l => 90 + 60 * l },
  { id: 'oil',    name: 'Kaynar Yağ',        desc: 'Q: Surun dibindekileri yakar. Her seviye hasar +%35, bekleme −3 sn', max: 3, cost: l => 110 + 70 * l },
  { id: 'wall',   name: 'Sur Güçlendirme',   desc: 'Maks. dayanıklılık +25',              max: 4, cost: l => 80 + 50 * l },
];
const EQUIP = [
  { id: 'armor', name: 'Demir Zırh',       desc: 'Tüm askerlerin canı +%35',            max: 3, cost: l => 70 + 50 * l },
  { id: 'blade', name: 'Keskin Silahlar',  desc: 'Piyade ve şövalye hasarı +%30',       max: 3, cost: l => 70 + 50 * l },
  { id: 'bow',   name: 'Uzun Yay',         desc: 'Okçu menzili +2, ok hasarı +%30',     max: 2, cost: l => 80 + 60 * l },
];
const GEAR = [
  { id: 'rain', name: 'Ok Yağmuru',   desc: 'R: Nişan alanına ok yağdırır. Her seviye +10 ok, bekleme −3 sn', max: 3, cost: l => 100 + 70 * l },
  { id: 'fire', name: 'Ateşli Oklar', desc: 'Balista okları düşmanı tutuşturur (4 sn yanar, her seviye daha çok)', max: 3, cost: l => 80 + 60 * l },
];
const ITEMS = [
  { id: 'barrel', key: 'B', icon: '🧨', name: 'Barut Fıçısı', desc: 'B: Nişana fırlat; büyük patlama, alan hasarı', cost: 45, max: 5 },
  { id: 'trap',   key: 'G', icon: '🗡️', name: 'Diken Tuzağı', desc: 'G: Nişana kur; üstünden geçeni yavaşlatır ve yaralar', cost: 30, max: 6 },
  { id: 'horn',   key: 'H', icon: '📯', name: 'Savaş Borusu', desc: 'H: 15 sn boyunca askerler ve taretler +%50 hasar', cost: 60, max: 3 },
];
const I = id => S.items[id] || 0;
const hornMul = () => (S.horn > 0 ? 1.5 : 1);
const fireMul = () => (env && env.rain ? 0.5 : 1);
const S = {
  mode: 'loading', wave: 0, gold: 0, hp: 100, maxHp: 100, kills: 0, score: 0,
  up: {}, queue: [], spawnT: 0, waveActive: false, time: 0,
  bReload: 0, cReload: 0, oilCd: 0, shake: 0, aim: new THREE.Vector3(0, 0, 14), aimValid: true,
  camYaw: 0, camDist: 6.2, view: 0, kingHp: 100, kingMax: 100, kingCd: 0, kingSwing: 0, speechCd: 0, kingCalm: 0, tod: 'day', clock: 40, raining: false, boss: null, mission: null, ws: { bal: 0, cat: 0, oil: 0, sold: 0, item: 0, tur: 0, king: 0, rain: 0, lost: 0, dmgTaken: 0, t: 0 }, items: {}, rainCd: 0, horn: 0, timers: [], shopTab: 'savunma', trainQ: [], trainT: 0, king: localStorage.getItem('kale_king') || '', myHp: 100, outfit: (localStorage.getItem('kale_outfit') || '').slice(0, 3), mouseL: false, mouseR: false, best: +(localStorage.getItem('kale_best') || 0), speed: 1
};
const U = id => S.up[id] || 0;
const stats = () => ({
  bDmg: 24 * (1 + 0.3 * U('bdmg')), bRel: 1.05 / (1 + 0.18 * U('brate')),
  cDmg: 42 * (1 + 0.25 * U('cpow')), cRad: 2.2 * (1 + 0.15 * U('cpow')), cRel: 4.2 / (1 + 0.18 * U('crate')),
  oilDmg: 70 * (1 + 0.35 * (U('oil') - 1)), oilCd: 24 - 3 * (U('oil') - 1)
});

// ---------------- Oyuncu silahları ----------------
let pBallista, pCatapult, aimRing, aimRingC, aimLine;
function setupPlayer() {
  pBallista = place(scene, 'siege-ballista', W.ballistaPos.x, W.ballistaPos.y, W.ballistaPos.z, faceYaw(0, 1), 0.85);
  pBallista.userData.arrow = pBallista.getObjectByName('arrow');
  pCatapult = place(scene, 'siege-catapult', W.catapultPos.x, W.catapultPos.y, W.catapultPos.z, faceYaw(0, 1), 1);
  pCatapult.userData.arm = pCatapult.getObjectByName('catapult');
  const ringGeo = new THREE.RingGeometry(0.42, 0.55, 40); ringGeo.rotateX(-Math.PI / 2);
  aimRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9, depthWrite: false }));
  aimRing.renderOrder = 5; scene.add(aimRing);
  const rg2 = new THREE.RingGeometry(0.94, 1, 64); rg2.rotateX(-Math.PI / 2);
  aimRingC = new THREE.Mesh(rg2, new THREE.MeshBasicMaterial({ color: 0xff9a5a, transparent: true, opacity: 0.55, depthWrite: false }));
  aimRingC.renderOrder = 5; scene.add(aimRingC);
  // atış yayı önizlemesi (noktalı)
  const pts = new Float32Array(30 * 3); const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  aimLine = new THREE.Points(lg, new THREE.PointsMaterial({ color: 0xfff3cf, size: 0.09, transparent: true, opacity: 0.7, depthWrite: false }));
  aimLine.frustumCulled = false; scene.add(aimLine);
}

// Balistik: başlangıçtan hedefe t saniyede ulaşan hız
function solveVel(from, to, t) {
  return new THREE.Vector3((to.x - from.x) / t, (to.y - from.y) / t + 0.5 * G * t, (to.z - from.z) / t);
}

// ---------------- Mermiler ----------------
const boltGeo = (() => {
  const g1 = new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6); g1.translate(0, -0.1, 0);
  const g2 = new THREE.ConeGeometry(0.07, 0.22, 6); g2.translate(0, 0.45, 0);
  return [g1, g2];
})();
const woodMat = new THREE.MeshStandardMaterial({ color: 0x9a5a34, roughness: 0.9 });
const steelMat = new THREE.MeshStandardMaterial({ color: 0xc8cfe6, roughness: 0.4, metalness: 0.6 });
const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8a86, roughness: 1, flatShading: true });
const fireRockMat = new THREE.MeshStandardMaterial({ color: 0x5a4a40, emissive: 0xff5a10, emissiveIntensity: 0.6, roughness: 1, flatShading: true });
function makeBolt(s = 1) {
  const g = new THREE.Group();
  const a = new THREE.Mesh(boltGeo[0], woodMat), b = new THREE.Mesh(boltGeo[1], steelMat);
  a.castShadow = b.castShadow = true; g.add(a, b); g.scale.setScalar(s); return g;
}
function makeRock(r, mat = rockMat) { const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), mat); m.castShadow = true; return m; }

const UP = new THREE.Vector3(0, 1, 0);
function spawnProj(o) {
  if (NET.host && NET.started) { const m = o.mesh; NET.ev({ t: 'pj', k: o.kind, o: o.owner, p: v3(o.pos), v: v3(o.vel), tm: r2(o.tmax), f: o.fire ? o.fire : 0, s: o.kind === 'bolt' ? r2(m.scale.x) : o.kind === 'barrel' ? 1 : r2(m.geometry.parameters.radius), mt: m.material === fireRockMat ? 1 : 0, src: o.src, rad: o.rad, big: o.big ? 1 : 0, eid: o.eid }); }
  o.mesh.position.copy(o.pos); scene.add(o.mesh); o.t = 0; o.prev = o.pos.clone(); projectiles.push(o); return o;
}

function fireBallista() {
  const st = stats();
  if (S.bReload > 0 || !S.aimValid) return;
  const from = W.ballistaPos.clone().add(new THREE.Vector3(0, 0.55, 0));
  const to = S.aim.clone(); to.y = 0.35;
  const dist = from.distanceTo(to), t = Math.max(0.22, dist / 34);
  spawnProj({ kind: 'bolt', owner: 'p', pos: from, vel: solveVel(from, to, t), mesh: makeBolt(1), dmg: st.bDmg, tmax: t + 1.2, fire: U('fire'), src: 'bal' });
  S.bReload = st.bRel; sfx.twang();
  if (pBallista.userData.arrow) pBallista.userData.arrow.visible = false;
  S.recoil = 1;
}
function fireCatapult() {
  const st = stats();
  if (S.cReload > 0 || !S.aimValid) return;
  const from = W.catapultPos.clone().add(new THREE.Vector3(0, 1.6, 0.4));
  const to = S.aim.clone(); to.y = 0.2;
  const dist = from.distanceTo(to), t = 1.1 + dist / 22;
  spawnProj({ kind: 'rock', owner: 'p', pos: from, vel: solveVel(from, to, t), mesh: makeRock(0.22 * (1 + 0.1 * U('cpow')), U('cpow') >= 3 ? fireRockMat : rockMat), dmg: st.cDmg, rad: st.cRad, tmax: t + 2, spin: new THREE.Vector3(rand(-5, 5), rand(-5, 5), rand(-5, 5)) });
  S.cReload = st.cRel; sfx.creak(); setTimeout(() => sfx.thud(0.4), 60);
  pCatapult.userData.swing = 1;
}
function fireOil() {
  if (!U('oil') || S.oilCd > 0) return;
  const st = stats(); S.oilCd = st.oilCd; oilFx(); NET.ev({ t: 'oil' });
  for (const e of enemies) if (e.alive && e.pos.z < 6 && Math.abs(e.pos.x) < 7) { damage(e, st.oilDmg * (env.rain ? 0.7 : 1), true, 'oil'); if (e.alive) { e.burn = 3; e.burnDps = 8; } }
}
function oilFx() {
  sfx.splash(); setTimeout(() => sfx.crash(0.5), 150);
  for (let x = -4.5; x <= 4.5; x += 0.75) {
    const p = new THREE.Vector3(x, WALL_H, 0.6);
    fx.emit(p, 3, { color: [0x2a2018, 0x4a3018], speed: 0.3, up: -0.5, gravity: 10, life: 0.5, size: 0.14 });
    setTimeout(() => { fx.fire(new THREE.Vector3(x, 0.3, rand(1, 3.5)), 6); fx.smoke(new THREE.Vector3(x, 0.4, rand(1, 3.5)), 2); }, 300);
  }
  S.oilBurn = 2.5;
}

// ---------------- Savaş eşyaları ----------------
function explode(c, rad, dmg) {
  let bk = 0; if (env.rain) rad *= 0.85;
  fx.blast(c, 1.4); fx.fire(c, 24); fx.debris(c, 34, [0x5a3420, 0x9a5a34, 0x2a2a2a]); fx.sparks(c, 20);
  shockRing(c, rad); S.shake = Math.min(1, S.shake + 0.6); sfx.crash(1); sfx.thud(1);
  for (const e of enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.pos.x - c.x, e.pos.z - c.z) - e.T.r * 0.6;
    if (d < rad) { const was = e.alive; damage(e, dmg * (d < rad * 0.4 ? 1 : 1 - 0.6 * (d - rad * 0.4) / (rad * 0.6)), true, 'item'); if (e.alive) { e.burn = 3; e.burnDps = 6; } else if (was) bk++; }
  }
  if (bk >= 3) unlock('barrel3');
}
function needAim() { if (!S.aimValid) { flashMsg('Oraya nişan alınamaz'); return false; } return true; }
function fireRain() {
  const lvl = U('rain'); if (!lvl) return;
  if (S.rainCd > 0) { flashMsg('Ok yağmuru hazırlanıyor…'); return; }
  if (!needAim()) return;
  S.rainCd = 20 - 3 * (lvl - 1);
  const c = S.aim.clone(), n = 30 + 10 * lvl, R = 3.2;
  shockRing(c, R); sfx.horn();
  for (let i = 0; i < n; i++) S.timers.push({ t: 0.4 + Math.random() * 1.3, fn: () => {
    const a = Math.random() * TAU, r = Math.sqrt(Math.random()) * R;
    const tp = new THREE.Vector3(c.x + Math.cos(a) * r, 0, c.z + Math.sin(a) * r);
    const from = tp.clone().add(new THREE.Vector3(rand(-1.5, 1.5), 13, -7)), tt = 0.9;
    spawnProj({ kind: 'bolt', owner: 'p', pos: from, vel: solveVel(from, tp, tt), mesh: makeBolt(0.45), dmg: 7, tmax: tt + 0.4, src: 'rain', fire: U('fire') >= 2 ? 1 : 0 });
    if (i % 4 === 0) sfx.arrow(0.4);
  } });
}
function useItem(id) {
  if (!I(id)) { flashMsg(ITEMS.find(x => x.id === id).name + ' yok — Cephanelik\'ten al'); return; }
  if (id === 'barrel') {
    if (!needAim()) return;
    const from = W.ballistaPos.clone().add(new THREE.Vector3(0, 0.8, 0)), to = S.aim.clone().setY(0.2);
    const t = 1 + from.distanceTo(to) / 20;
    const mesh = barrelMesh();
    spawnProj({ kind: 'barrel', owner: 'p', pos: from, vel: solveVel(from, to, t), mesh, tmax: t + 2, spin: new THREE.Vector3(rand(-4, 4), rand(-4, 4), rand(-4, 4)) });
    sfx.creak();
  } else if (id === 'trap') {
    if (!needAim()) return;
    if (S.aim.z < MOAT.outer + 0.6 || inMoat(S.aim)) { flashMsg('Tuzak hendeğin dışına kurulmalı'); return; }
    const m = trapMesh(); m.position.copy(S.aim).setY(0.02); scene.add(m);
    traps.push({ id: ++uid, pos: m.position, mesh: m, hp: 170 }); fx.dust(m.position.clone(), 10); sfx.hit(0.6);
  } else if (id === 'horn') {
    S.horn = 15; sfx.horn(); banner('📯 Savaş Borusu!', 'Askerler ve taretler 15 saniye boyunca +%50 hasar');
    for (const so of soldiers) if (so.alive) fx.sparks(so.pos.clone().setY(0.5), 6);
  }
  S.items[id] = I(id) - 1; updateHud();
}
const traps = [];
const trapWood = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 1, flatShading: true });
function trapMesh() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.05, 1.3), trapWood); b.position.y = 0.025; b.receiveShadow = true; g.add(b);
  const cg = new THREE.ConeGeometry(0.06, 0.26, 5);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const c = new THREE.Mesh(cg, steelMat); c.position.set(-0.45 + i * 0.3, 0.16, -0.45 + j * 0.3); c.castShadow = true; g.add(c); }
  return g;
}
function barrelMesh() {
  const g = new THREE.Group();
  const b = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 10), woodMat); b.castShadow = true; g.add(b);
  for (const y of [-0.13, 0.13]) { const r = new THREE.Mesh(new THREE.CylinderGeometry(0.185, 0.185, 0.04, 10), steelMat); r.position.y = y; g.add(r); }
  const f = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.12, 4), woodMat); f.position.y = 0.26; g.add(f);
  return g;
}
function updateTraps(dt) {
  for (let i = traps.length - 1; i >= 0; i--) {
    const tr = traps[i];
    for (const e of enemies) {
      if (!e.alive || Math.hypot(e.pos.x - tr.pos.x, e.pos.z - tr.pos.z) > 0.75 + e.T.r * 0.5) continue;
      e.slow = 0.25; e.trapAcc = (e.trapAcc || 0) + 16 * dt; tr.hp -= 16 * dt;
      if (e.trapAcc >= 6) { damage(e, e.trapAcc, true, 'item'); e.trapAcc = 0; fx.sparks(tr.pos.clone().setY(0.2), 3); }
    }
    if (tr.hp <= 0) { fx.debris(tr.pos.clone().setY(0.2), 14, [0x6b4423, 0xb9c2d6]); scene.remove(tr.mesh); traps.splice(i, 1); }
  }
}

// ---------------- Düşmanlar ----------------
function setBar(b, f) { if (!b) return; f = clamp(f, 0, 1); b.visible = f < 0.999; b.userData.fg.scale.x = 1.2 * f; b.userData.fg.material.color.setHex(f > 0.5 ? 0x5ad04a : f > 0.25 ? 0xf0b030 : 0xff4a35); }
function hpBar() {
  const mk = (c, cx, ro) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: c, depthTest: false, depthWrite: false, transparent: true })); s.center.set(cx, 0.5); s.renderOrder = ro; return s; };
  const g = new THREE.Group(); const bg = mk(0x1a1410, 0.5, 20); bg.scale.set(1.24, 0.16, 1);
  const fg = mk(0xff4a35, 0, 21); fg.position.x = -0.6; fg.scale.set(1.2, 0.1, 1); g.add(bg, fg); g.userData.fg = fg; g.visible = false; return g;
}
// 10 dakikalık gün: ilk 5 dk gündüz, son 5 dk gece
const DAY_LEN = 600;
const todOf = c => { const u = c / DAY_LEN; return u < 0.03 ? 'dusk' : u < 0.47 ? 'day' : u < 0.5 ? 'dusk' : 'night'; };
const BOSS_NAMES = ['Kara Kule', 'Demir Dev', 'Kızıl Hisar', 'Ölüm Kulesi', 'Taş Yiyen', 'Gökdelen Dev'];
function spawnEnemy(type, near) {
  const T = TYPES[type];
  const ang = rand(-1.0, 1.0), R = rand(44, 50);
  const pos = near ? near.clone().add(new THREE.Vector3(rand(-1.5, 1.5), 0, rand(0.5, 2))) : new THREE.Vector3(Math.sin(ang) * R, 0, Math.cos(ang) * R - 2);
  pos.y = 0;
  const obj = new THREE.Group(); obj.position.copy(pos); scene.add(obj);
  let m;
  let av = null;
  if (T.char && charReady(T.char)) { av = makeChar(T.char); av.root.rotation.y = Math.PI / 2; m = new THREE.Group(); m.add(av.root); m.userData.fig = null; }
  else if (T.inf) { const f = enemyFigure(T.char ? 'kalkan' : T.inf); f.rotation.y = Math.PI / 2; m = new THREE.Group(); m.add(f); m.userData.fig = f; }
  else { m = model(T.model, true); if (T.scale) m.scale.setScalar(T.scale); }
  obj.add(m);
  const hpMul = (1 + 0.1 * (S.wave - 1) + 0.006 * (S.wave - 1) ** 2) * (T.boss ? 0.6 + 0.4 * Math.max(0, Math.floor(S.wave / 5) - 1) : 1);
  const e = { id: ++uid, type, T, obj, m, pos: obj.position, hp: T.hp * hpMul, maxHp: T.hp * hpMul, alive: true, state: 'move', reload: rand(0.5, 1.5), vel: new THREE.Vector3(), wobble: rand(0, TAU), special: T.boss ? 16 : 6, av };
  e.wheels = []; if (!T.inf) m.traverse(o => { if (o.name === 'wheel') e.wheels.push(o); });
  e.arm = T.arm ? m.getObjectByName(T.arm) : null; if (e.arm) e.arm.userData.rz = e.arm.rotation.z;
  e.ramNode = T.inf ? null : m.getObjectByName('ram'); if (e.ramNode) e.ramNode.userData.x0 = e.ramNode.position.x;
  e.bar = hpBar(); e.bar.position.y = T.barY ?? T.h * 2 + 0.9; if (T.inf) e.bar.scale.setScalar(0.55); obj.add(e.bar);
  // hedef noktası
  const side = () => (Math.random() < 0.5 ? -1 : 1) * rand(1.6, 4.6);
  if (type === 'ram') e.path = [new THREE.Vector3(rand(-0.4, 0.4), 0, 7), new THREE.Vector3(0, 0, MOAT.outer - 0.6)];
  else if (type === 'boss') { e.name = BOSS_NAMES[Math.max(0, Math.floor(S.wave / 5) - 1) % BOSS_NAMES.length]; e.path = [new THREE.Vector3(rand(-3, 3), 0, 10), new THREE.Vector3(rand(-2.5, 2.5), 0, MOAT.outer + 2.3)]; }
  else if (type === 'tower') {
    const slots = [-3.6, -2.6, 2.6, 3.6, -4.4, 4.4]; const used = enemies.filter(o => o.alive && o.type === 'tower').map(o => o.slot);
    e.slot = slots.find(s => !used.includes(s)) ?? slots[Math.floor(Math.random() * slots.length)];
    e.path = [new THREE.Vector3(e.slot * 1.6, 0, 9), new THREE.Vector3(e.slot, 0, MOAT.outer + 1.0)];
  } else if (type === 'merdiven') { const x = side(); e.slot = x; e.path = [new THREE.Vector3(x * 1.4, 0, 8), new THREE.Vector3(x, 0, MOAT.outer + 0.15), new THREE.Vector3(x, 0, 0.82)]; }
  else if (type === 'kalkan' || T.char) e.path = [new THREE.Vector3(rand(-1.5, 1.5), 0, 7), new THREE.Vector3(rand(-0.4, 0.4), 0, rand(1.0, 2.3))];
  else {
    const dir = pos.clone().sub(new THREE.Vector3(0, 0, -2)).setY(0).normalize();
    const stop = new THREE.Vector3(0, 0, -2).addScaledVector(dir, T.range * rand(0.85, 1));
    stop.z = Math.max(stop.z, MOAT.outer + 3); e.path = [stop];
  }
  const d0 = e.path[0].clone().sub(pos); obj.rotation.y = faceYaw(d0.x, d0.z);
  enemies.push(e);
  if (T.boss) { S.boss = e; sfx.boss(); banner('⚠ ' + e.name, 'Dev bir kuşatma kulesi yaklaşıyor! Askerleri de var.'); }
  return e;
}

const ARMORED = ['bal', 'tur', 'arr', 'rain'];
function damage(e, amt, quiet, src) {
  if (!e.alive) return;
  if (NET.guest) { if (!quiet) { fx.sparks(e.pos.clone().setY(e.pos.y + e.T.h + 0.3), 6); sfx.hit(0.7); } return; }
  if (e.T.armor && ARMORED.includes(src)) { amt *= 1 - e.T.armor; if (!quiet && Math.random() < 0.5) floatText(e.pos.clone().setY(1), '🛡', '#cfd8ff', 0.9); }
  if (src) e.lastSrc = src;
  e.hp -= amt; e.bar.visible = true; e.flash = 0.15;
  e.bar.userData.fg.scale.x = 1.2 * clamp(e.hp / e.maxHp, 0, 1);
  if (!quiet) { fx.sparks(e.pos.clone().setY(e.pos.y + e.T.h + 0.3), 6); sfx.hit(0.7); }
  floatText(e.pos.clone().setY(e.pos.y + (e.T.barY ?? e.T.h * 2 + 0.9) + 0.3), '-' + Math.round(amt), '#ffd9a0', 0.8);
  if (e.hp <= 0) kill(e);
}

function kill(e) {
  e.alive = false; e.state = 'dead'; e.deadT = 0; e.bar.visible = false;
  const T = e.T, c = e.pos.clone().setY(e.pos.y + 0.5);
  if (T.inf) {
    fx.dust(c, 6); fx.emit(c, 6, { color: [0xa8322a, 0x7a1f1a], speed: 1.2, up: 2, gravity: 9, life: 0.6, size: 0.06 }); sfx.hit(0.5);
    if (e.ladder) { e.ladderFall = 1; }
  } else {
    e.obj.remove(e.m); e.m = model(T.dead, true); if (T.scale) e.m.scale.setScalar(T.scale); e.obj.add(e.m);
    fx.debris(c, T.boss ? 80 : 26); fx.dust(c, T.boss ? 50 : 18); fx.smoke(c, T.boss ? 40 : 12); fx.sparks(c, 10);
    if (T.boss) fx.blast(c.clone().setY(1.5), 2.2); else { fx.flash(c, 0.5, 0xffc080); fx.fire(c, 6); }
    if (T.boss) { fx.fire(c, 40); S.shake = 1; for (let i = 1; i < 4; i++) S.timers.push({ t: i * 0.35, fn: () => { const p = c.clone().add(new THREE.Vector3(rand(-1.5, 1.5), rand(0, 2), rand(-1, 1))); fx.fire(p, 20); fx.debris(p, 20); sfx.crash(0.8); } }); }
    sfx.crash(Math.min(1, 0.4 + 12 / (8 + camera.position.distanceTo(e.pos))));
  }
  const reward = Math.round(Math.max(10, T.reward * 1.5) * (1 + 0.06 * (S.wave - 1)));
  if (NET.guest) { if (T.boss) S.boss = null; floatText(e.pos.clone().setY(e.pos.y + (T.barY ?? T.h * 2 + 0.9) + 0.6), '+' + reward + ' altın', '#ffd34d', T.boss ? 2 : 1.4); setTimeout(() => sfx.coin(0.8), 150); return; }
  S.gold += reward; S.kills++; S.score += reward * 10;
  floatText(e.pos.clone().setY(e.pos.y + (T.barY ?? T.h * 2 + 0.9) + 0.6), '+' + reward + ' altın', '#ffd34d', T.boss ? 2 : 1.4);
  setTimeout(() => sfx.coin(0.8), 150);
  onKill(e);
  updateHud();
}

function enemyFire(e) {
  const T = e.T;
  const from = e.pos.clone().setY(T.proj === 'bigrock' || T.proj === 'rock' ? 1.4 : 0.55);
  let to = new THREE.Vector3(rand(-4.6, 4.6), rand(0.4, 1.4), 0.55), victim = null;
  if (T.proj === 'arrow') {
    // yakındaki askere ya da krala nişan alır
    let bd = 9 * 9;
    for (const so of soldiers) if (so.alive) { const d = so.pos.distanceToSquared(e.pos); if (d < bd) { bd = d; victim = so; } }
    if (kingOut() && W.king.position.distanceToSquared(e.pos) < bd) victim = 'king';
    if (victim) to = (victim === 'king' ? W.king.position : victim.pos).clone().setY(0.35);
  }
  if (T.proj === 'bolt' || T.proj === 'arrow') {
    const t = Math.max(0.35, from.distanceTo(to) / (T.proj === 'arrow' ? 16 : 26));
    spawnProj({ kind: 'bolt', owner: 'e', pos: from, vel: solveVel(from, to, t), mesh: makeBolt(T.proj === 'arrow' ? 0.35 : 0.7), dmg: T.dmg, tmax: t, target: to, victim, eid: e.id });
    T.proj === 'arrow' ? sfx.arrow(0.3) : sfx.twang(0.35);
  } else {
    const big = T.proj === 'bigrock', t = (big ? 2.4 : 1.8) + from.distanceTo(to) / 30;
    spawnProj({ kind: 'erock', owner: 'e', pos: from, vel: solveVel(from, to, t), mesh: makeRock(big ? 0.3 : 0.2), dmg: T.dmg, tmax: t, target: to, big, eid: e.id, spin: new THREE.Vector3(rand(-4, 4), rand(-4, 4), rand(-4, 4)) });
    sfx.creak(0.4);
    if (e.arm) e.armSwing = 1;
  }
}

function castleHit(p, dmg, big) {
  if (S.mode !== 'play') return;
  S.hp = Math.max(0, S.hp - dmg); S.ws.dmgTaken += dmg;
  castleFx(p, big); NET.ev({ t: 'ch', p: v3(p), b: big ? 1 : 0 });
  updateHud();
  if (S.hp <= 0) gameOver();
}
function castleFx(p, big) {
  fx.dust(p, big ? 22 : 12); fx.debris(p, big ? 14 : 7, [0xd9b48a, 0xc49a70, 0xa57a55]);
  S.shake = Math.min(1, S.shake + (big ? 0.55 : 0.25)); sfx.thud(big ? 1 : 0.6);
  $('hurt').style.opacity = 0.55; setTimeout(() => ($('hurt').style.opacity = 0), 120);
}

function deadAnim(e, dt) {
  e.deadT += dt;
  if (e.av) { e.av.update(dt, { dead: true }); if (e.deadT > 2.5) e.pos.y -= dt * 0.3; return e.deadT > 4; }
  if (e.T.inf) {
    e.obj.rotation.z = Math.min(Math.PI / 2, (e.obj.rotation.z || 0) + dt * 5);
    if (e.pos.y > 0) e.pos.y = Math.max(0, e.pos.y - dt * 4);
    if (e.ladder && e.deadT > 0.4) { e.ladder.rotation.x = Math.min(1.4, e.ladder.rotation.x + dt * 2); }
    return e.deadT > 3.5;
  }
  if (e.deadT < 3 && Math.random() < dt * 6) fx.smoke(e.pos.clone().setY(0.5), 1);
  if (e.deadT > 6) e.pos.y -= dt * 0.4;
  return e.deadT > 9;
}
function removeEnemy(e) { scene.remove(e.obj); if (e.ladder) scene.remove(e.ladder); }
function plantLadder(e) {
  e.climb = 0; const f = e.m.userData.fig; if (f.userData.carried) f.userData.carried.visible = false;
  e.ladder = ladderMesh(1.55); e.ladder.position.set(e.pos.x, 0, 0.98); e.ladder.rotation.x = -0.3; scene.add(e.ladder); sfx.climb();
}
// makineler toz kaldırır, piyadeler hafif ayak tozu
function enemyTrails(dt) {
  for (const e of enemies) {
    if (!e.alive) continue;
    const lp = e.lastP || (e.lastP = e.pos.clone()), mv = Math.hypot(e.pos.x - lp.x, e.pos.z - lp.z); lp.copy(e.pos);
    if (mv < dt * 0.2 || e.pos.y > 0.1) continue;
    if (!e.T.inf) { if (Math.random() < dt * 7) fx.emit(e.pos.clone().setY(0.08).add(new THREE.Vector3(rand(-0.5, 0.5), 0, rand(-0.5, 0.5)).multiplyScalar(e.T.r)), 1, { soft: true, color: [0xd8c8a8, 0xc8b898], speed: 0.4, up: 0.4, gravity: -0.1, life: 1.4, size: 0.18 * e.T.r, grow: 1.1, drag: 1.5, alpha: 0.45 }); }
    else if (Math.random() < dt * 2) fx.emit(e.pos.clone().setY(0.05), 1, { soft: true, color: 0xd8c8a8, speed: 0.15, up: 0.2, gravity: 0, life: 0.8, size: 0.06, grow: 1, alpha: 0.35 });
  }
}
function updateEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (!e.alive) { if (deadAnim(e, dt)) { removeEnemy(e); enemies.splice(i, 1); } continue; }
    const T = e.T;
    // temas edenler: askerler ya da kral. Makine durur, mürettebat dövüşür.
    let foe = null;
    if (e.pos.y < 0.3) {
      for (const so of soldiers) if (so.alive && Math.hypot(so.pos.x - e.pos.x, so.pos.z - e.pos.z) < T.r + 0.6) { foe = so; break; }
      if (!foe && kingOut() && Math.hypot(W.king.position.x - e.pos.x, W.king.position.z - e.pos.z) < T.r + 0.6) foe = 'king';
    }
    e.engaged = !!foe;
    if (foe === 'king') { S.kingHurt = (S.kingHurt || 0) + T.crew * dt; if (S.kingHurt > 3) { hurtKing(S.kingHurt); S.kingHurt = 0; } }
    else if (foe) { foe.hurt = (foe.hurt || 0) + T.crew * dt; if (foe.hurt > 3) { hurtSoldier(foe, foe.hurt); foe.hurt = 0; } }
    let moving = false, attacking = e.engaged;
    if (e.state === 'move' && e.engaged) { e.vel.set(0, 0, 0); }
    else if (e.state === 'move') {
      const tgt = e.path[0];
      const d = tgt.clone().sub(e.pos).setY(0); const dist = d.length();
      if (dist < 0.15) {
        e.path.shift();
        if (!e.path.length) {
          e.state = 'attack'; e.vel.set(0, 0, 0);
          if (e.type === 'merdiven') plantLadder(e);
        }
        continue;
      }
      const wading = T.inf && inMoat(e.pos);
      const spd = T.speed * (e.slow > 0 ? 0.4 : 1) * (wading ? 0.35 : 1);
      e.vel.copy(d.multiplyScalar(Math.min(spd, dist / dt) / dist));
      // birbirinin içine girmesinler
      for (const o of enemies) {
        if (o === e || !o.alive) continue;
        const dx = e.pos.x - o.pos.x, dz = e.pos.z - o.pos.z, dd = dx * dx + dz * dz, rr = (T.r + o.T.r) * 1.05;
        if (dd < rr * rr && dd > 1e-4) { const k = (rr - Math.sqrt(dd)) * 1.5 / Math.sqrt(dd); e.vel.x += dx * k; e.vel.z += dz * k; }
      }
      e.pos.addScaledVector(e.vel, dt);
      const yaw = faceYaw(e.vel.x, e.vel.z);
      let dy = yaw - e.obj.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      e.obj.rotation.y += dy * Math.min(1, dt * (T.inf ? 8 : 4));
      for (const w of e.wheels) w.rotation.z -= e.vel.length() * dt / 0.22;
      if (T.inf) { e.pos.y = wading ? -0.14 : 0; moving = true; if (wading && Math.random() < dt * 4) fx.splash(e.pos.clone().setY(0.05), 2); }
      else { e.m.position.y = Math.abs(Math.sin(S.time * 7 + e.wobble)) * 0.02; e.m.rotation.x = Math.sin(S.time * 3.5 + e.wobble) * 0.015; }
    } else if (e.state === 'attack') {
      // kaleye dön
      const look = T.kind === 'ranged' ? new THREE.Vector3(0, 0, 0) : new THREE.Vector3(e.pos.x, 0, -1);
      const yaw = faceYaw(look.x - e.pos.x, look.z - e.pos.z);
      let dy = yaw - e.obj.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); e.obj.rotation.y += dy * Math.min(1, dt * 3);
      if (e.engaged) { /* mürettebat dövüşüyor */ }
      else if (e.type === 'merdiven' && e.climb < 1) {
        e.climb = Math.min(1, e.climb + dt / 3.2); moving = true;
        e.pos.y = e.climb * WALL_H; e.pos.z = 0.98 - e.climb * 0.45;
        if (Math.random() < dt * 3) sfx.climb(0.4);
        if (e.climb >= 1) { e.pos.z = 0.3; floatText(e.pos.clone().setY(WALL_H + 0.8), 'Sura çıktı!', '#ff8a7a', 1); }
      } else if (T.kind === 'melee' || T.kind === 'climb') {
        e.reload -= dt; attacking = true;
        if (e.ramNode) e.ramNode.position.x = e.ramNode.userData.x0 + Math.max(0, Math.sin(S.time * 4 + e.wobble)) * 0.35;
        if (e.reload <= 0) {
          e.reload = 1;
          const p = new THREE.Vector3(e.pos.x + rand(-0.3, 0.3), T.kind === 'climb' ? WALL_H : rand(0.3, 0.9), 0.6);
          castleHit(p, T.dps, T.dps > 6);
        }
      } else {
        e.reload -= dt; attacking = e.reload < 0.5;
        if (e.reload <= 0) { e.reload = T.reload * rand(0.85, 1.15); enemyFire(e); }
      }
    }
    // boss özel saldırısı: taş yağmuru + asker indirme
    if (T.boss && e.alive) {
      e.special -= dt;
      if (e.special <= 0) {
        const bt = Math.max(1, Math.floor(S.wave / 5)); // boss kademesi: ilk boss (5. dalga) en yumuşağı
        e.special = Math.max(10, 18 - bt * 1.5);
        for (let k = 0; k < Math.min(3, bt); k++) S.timers.push({ t: k * 0.3, fn: () => { if (!e.alive) return; const from = e.pos.clone().setY(4); const to = new THREE.Vector3(rand(-4.6, 4.6), rand(0.5, 1.3), 0.55); const t = 1.6; spawnProj({ kind: 'erock', owner: 'e', pos: from, vel: solveVel(from, to, t), mesh: makeRock(0.32), dmg: 1 + bt, tmax: t, target: to, big: true, spin: new THREE.Vector3(3, 2, 1) }); sfx.creak(0.6); } });
        for (let k = 0; k < Math.min(3, bt - 1); k++) spawnEnemy(Math.random() < 0.6 ? 'merdiven' : 'kalkan', e.pos); // ilk boss asker indirmez
        floatText(e.pos.clone().setY(6), bt > 1 ? 'Askerler iniyor!' : 'Taş atıyor!', '#ff8a7a', 1.2);
      }
    }
    e.atkFlag = attacking;
    if (e.av) e.av.update(dt, { mv: moving, atk: attacking });
    else if (T.inf) animateFigure(e.m.userData.fig, S.time + e.wobble, moving, attacking);
    if (e.armSwing > 0 && e.arm) {
      e.armSwing = Math.max(0, e.armSwing - dt * 1.4);
      const k = e.armSwing > 0.75 ? (1 - e.armSwing) / 0.25 : e.armSwing / 0.75;
      e.arm.rotation.z = e.arm.userData.rz - k * 1.6;
    }
    if (e.slow > 0) e.slow -= dt;
    if (e.alive && e.burn > 0) {
      e.burn -= dt; e.burnAcc = (e.burnAcc || 0) + e.burnDps * fireMul() * dt;
      if (Math.random() < dt * 14) fx.fire(e.pos.clone().setY(e.pos.y + T.h + rand(0, 0.6)), 1);
      if (e.burnAcc >= 4 || e.burn <= 0) { const a = e.burnAcc; e.burnAcc = 0; damage(e, a, true); }
    }
    if (e.flash > 0) e.flash -= dt;
  }
}

// ---------------- Askerler ----------------
const SOLDIERS = {
  piyade:  { name: 'Piyade',  key: '1', cost: 35, time: 3, hp: 60,  dps: 9,  speed: 1.7, desc: 'Mızraklı; makineleri durdurur' },
  okcu:    { name: 'Okçu',    key: '2', cost: 50, time: 4, hp: 32,  dmg: 8, rate: 1.3, range: 10, speed: 1.6, desc: 'Uzaktan ok atar' },
  sovalye: { name: 'Şövalye', key: '3', cost: 90, time: 6, hp: 170, dps: 20, speed: 2.0, scale: 1.2, desc: 'Ağır zırhlı, güçlü' }
};
const ARMY_MAX = 14;
const armySize = () => soldiers.filter(s => s.alive).length + S.trainQ.length;
function train(kind) {
  const D = SOLDIERS[kind];
  if (S.gold < D.cost) { flashMsg('Yeterli altın yok'); return; }
  if (armySize() >= ARMY_MAX) { flashMsg('Kışla dolu (en fazla ' + ARMY_MAX + ' asker)'); return; }
  S.gold -= D.cost; S.trainQ.push(kind); sfx.coin(0.6); updateHud(); if (S.mode === 'shop') renderShop();
}
function spawnSoldier(kind) {
  const D = SOLDIERS[kind], f = figure(kind);
  f.scale.setScalar(D.scale || 1); f.position.copy(W.barracksDoor); scene.add(f);
  const bar = hpBar(); bar.userData.fg.material.color.set(0x62d65a); bar.scale.setScalar(0.45); bar.position.y = 0.75; f.add(bar);
  const maxHp = D.hp * (1 + 0.35 * U('armor'));
  soldiers.push({ id: ++uid, kind, D, f, pos: f.position, hp: maxHp, maxHp, alive: true, path: W.soldierPath.map(v => v.clone()), cd: Math.random(), acc: 0, bar, t: Math.random() * 10, slot: soldiers.length });
  sfx.click();
  if (soldiers.filter(s => s.alive).length >= ARMY_MAX) unlock('army');
}
function hurtSoldier(so, amt) {
  if (!so.alive) return;
  so.hp -= amt; so.bar.visible = true; so.bar.userData.fg.scale.x = 1.2 * clamp(so.hp / so.maxHp, 0, 1);
  fx.emit(so.pos.clone().setY(0.3), 3, { color: [0xb8302a, 0x8a1f1a], speed: 1, up: 1.5, gravity: 8, life: 0.4, size: 0.05 });
  if (so.hp <= 0) { so.alive = false; so.deadT = 0; so.bar.visible = false; sfx.hit(0.4); if (S.ws) S.ws.lost++; }
}
function rallyPoint(i) { const n = i % 7, r = Math.floor(i / 7); return new THREE.Vector3((n - 3) * 0.75, 0, MOAT.outer + 1.6 + r * 0.8); }
function moveTo(so, target, dt, stopDist = 0.1) {
  const d = target.clone().sub(so.pos).setY(0), L = d.length();
  if (L <= stopDist) return true;
  const step = Math.min(L - stopDist + 0.001, so.D.speed * (S.horn > 0 ? 1.3 : 1) * dt);
  so.pos.addScaledVector(d.multiplyScalar(1 / L), step);
  so.f.rotation.y = Math.atan2(d.x, d.z);
  return false;
}
function updateSoldiers(dt) {
  if (S.trainQ.length) {
    S.trainT += dt;
    if (S.trainT >= SOLDIERS[S.trainQ[0]].time) { S.trainT = 0; spawnSoldier(S.trainQ.shift()); updateHud(); }
  } else S.trainT = 0;
  let idx = 0;
  for (let i = soldiers.length - 1; i >= 0; i--) {
    const so = soldiers[i];
    if (!so.alive) {
      so.deadT += dt; so.f.rotation.x = Math.max(-Math.PI / 2, so.f.rotation.x - dt * 5);
      if (so.deadT > 3) so.pos.y -= dt * 0.3;
      if (so.deadT > 4.5) { scene.remove(so.f); soldiers.splice(i, 1); }
    }
  }
  for (const so of soldiers) {
    if (!so.alive) continue;
    so.t += dt; let moving = false, attacking = false;
    if (so.path.length) {
      moving = true; if (moveTo(so, so.path[0], dt)) so.path.shift();
    } else {
      // en yakın düşman
      let tgt = null, bd = 1e9;
      for (const e of enemies) { if (!e.alive || e.pos.z < MOAT.outer - 1.2) continue; const d = e.pos.distanceToSquared(so.pos); if (d < bd) { bd = d; tgt = e; } }
      if (tgt) {
        const dist = Math.sqrt(bd);
        if (so.kind === 'okcu') {
          const range = so.D.range + 2 * U('bow');
          if (dist > range) { moving = true; moveTo(so, tgt.pos, dt, range * 0.9); }
          else {
            attacking = true; so.f.rotation.y = Math.atan2(tgt.pos.x - so.pos.x, tgt.pos.z - so.pos.z);
            so.cd -= dt;
            if (so.cd <= 0) {
              so.cd = so.D.rate;
              const from = so.pos.clone().setY(0.4), tt = Math.max(0.3, dist / 18);
              const to = tgt.pos.clone().addScaledVector(tgt.vel, tt).setY(tgt.T.h);
              spawnProj({ kind: 'bolt', owner: 'p', pos: from, vel: solveVel(from, to, tt), mesh: makeBolt(0.35), src: 'arr', dmg: so.D.dmg * (1 + 0.3 * U('bow')) * hornMul(), tmax: tt + 1 });
              sfx.arrow(0.35);
            }
          }
        } else {
          const away = so.pos.clone().sub(tgt.pos).setY(0); if (away.lengthSq() < 1e-4) away.set(Math.random() - 0.5, 0, 1);
          const spot = tgt.pos.clone().add(away.setLength(tgt.T.r + 0.35));
          if (!moveTo(so, spot, dt, 0.08)) moving = true;
          else {
            attacking = true; so.f.rotation.y = Math.atan2(tgt.pos.x - so.pos.x, tgt.pos.z - so.pos.z);
            so.acc += so.D.dps * (1 + 0.3 * U('blade')) * hornMul() * dt; so.cd -= dt;
            if (so.cd <= 0) { so.cd = 0.77; if (so.acc > 0) { damage(tgt, so.acc, true, 'sold'); so.acc = 0; fx.sparks(tgt.pos.clone().setY(0.4).addScaledVector(away.normalize(), tgt.T.r * 0.7), 3); if (Math.random() < 0.5) sfx.hit(0.25); } }
          }
        }
      } else if (!moveTo(so, rallyPoint(idx), dt)) moving = true;
      else so.f.rotation.y += (0 - so.f.rotation.y) * Math.min(1, dt * 4);
      idx++;
    }
    // birbirinin içine girmesinler
    for (const o of soldiers) {
      if (o === so || !o.alive) continue;
      const dx = so.pos.x - o.pos.x, dz = so.pos.z - o.pos.z, dd = dx * dx + dz * dz;
      if (dd < 0.12 && dd > 1e-5) { const k = (0.35 - Math.sqrt(dd)) * 2 * dt / Math.sqrt(dd); so.pos.x += dx * k; so.pos.z += dz * k; }
    }
    so.mv = moving; so.atk = attacking; so.pos.y = groundY(so.pos.x, so.pos.z);
    animateFigure(so.f, so.t, moving, attacking);
  }
}
function flashMsg(t) {
  if (NET.replyTo) { if (NET.replyTo.open) NET.replyTo.send({ t: 'msg', s: t }); return; } const el = $('toast'); el.textContent = t; el.classList.add('show'); clearTimeout(flashMsg.t); flashMsg.t = setTimeout(() => el.classList.remove('show'), 1600); sfx.bad && sfx.click(); }

// ---------------- Kral olarak gezme ----------------
const KC = { yaw: Math.PI, t: 0, dist: 3.4, pitch: 0.42 };
const THRONE = new THREE.Vector3(0, 0.12, -7.3);
const kingOut = () => (S.walk && S.walkAsKing) || S.remoteKing;
const KW = () => S.walk && S.walkAsKing;   // bu bilgisayar kralı yürütüyor
// Çok oyunculuda kral rolü olmayan herkes kendi karakteriyle gezer
const meKing = () => !NET.on || !!(NET.me() && NET.me().role === 'kral');
const myRole = () => (NET.on ? (NET.me() && NET.me().role) || 'yok' : 'kral');
const MY = { obj: null, av: null, role: null, label: null };
const walker = () => (S.walkAsKing || !MY.obj ? W.king : MY.obj);
let kingAv = null, kingAvWrap = null;
function setupAvatars() {
  if (!charsReady()) return;
  kingAv = makeAvatar('kral', S.outfit); kingAvWrap = new THREE.Group(); kingAvWrap.add(kingAv.root); kingAvWrap.visible = false; W.king.add(kingAvWrap);
  kingAvWrap.userData.bar = hpBar(); kingAvWrap.userData.bar.scale.setScalar(0.5); kingAvWrap.userData.bar.position.y = 0.88; kingAvWrap.add(kingAvWrap.userData.bar);
}
// tahttaki kral (oturan figür) ↔ sahadaki kral (animasyonlu karakter)
function syncKingVisual(dt) {
  if (!kingAvWrap) return;
  const out = KW() || S.remoteKing;
  kingAvWrap.visible = out; W.king.children[0].visible = !out;
  if (!out) return;
  const want = (KW() ? S.outfit : RK.o) || '';
  if (kingAv.outfit !== want) { kingAvWrap.remove(kingAv.root); kingAv = makeAvatar('kral', want); kingAvWrap.add(kingAv.root); }
  kingAvWrap.scale.setScalar(1 / W.king.scale.x); setBar(kingAvWrap.userData.bar, S.kingHp / S.kingMax);
  const st = KW() ? { mv: S.kingMoving, run: !!(keys.ShiftLeft || keys.ShiftRight), sw: S.kingSwing > 0, wave: S.waveT > 0 } : { mv: !!RK.mv, run: !!RK.run, sw: !!RK.sw, wave: !!RK.wv };
  kingAv.update(dt, st);
}
function makeMyAvatar() {
  const role = myRole();
  if (MY.obj && MY.role === role && MY.of === S.outfit) return;
  let keep = null; if (MY.obj) { keep = MY.obj.position.clone(); keep.ry = MY.obj.rotation.y; scene.remove(MY.obj); }
  MY.role = role; MY.of = S.outfit; MY.obj = new THREE.Group();
  if (keep) { MY.obj.position.copy(keep); MY.obj.rotation.y = keep.ry; }
  if (charsReady()) { MY.av = makeAvatar(role, S.outfit); MY.obj.add(MY.av.root); }
  else { const f = figure(role === 'komutan' ? 'sovalye' : role === 'topcu' ? 'okcu' : 'piyade'); MY.obj.add(f); MY.av = null; }
  MY.label = label(S.myName || S.king, '#bfe8ff'); MY.label.scale.set(1.3, 0.24, 1); MY.label.position.y = 1.0; MY.obj.add(MY.label);
  MY.bar = hpBar(); MY.bar.scale.setScalar(0.5); MY.bar.position.y = 0.88; MY.obj.add(MY.bar);
  scene.add(MY.obj);
}
// diğer oyuncuların karakterleri
const OTHERS = new Map();
function syncOthers(list) {
  const seen = new Set();
  for (const [pid, role, x, z, ry, mv, run, sw, of = '', hp = 100] of list) {
    if (pid === NET.pid) continue; seen.add(pid);
    let o = OTHERS.get(pid);
    if (!o || o.role !== role || o.of !== of) {
      if (o) scene.remove(o.obj);
      const obj = new THREE.Group(), av = charsReady() ? makeAvatar(role, of) : null;
      if (av) obj.add(av.root); else obj.add(figure('piyade'));
      const pl = NET.players.find(p => p.pid === pid), lb = label((pl && pl.name) || 'Oyuncu', '#' + P_COLORS[pid % 4].toString(16).padStart(6, '0'));
      lb.scale.set(1.3, 0.24, 1); lb.position.y = 1.0; obj.add(lb);
      const bar = hpBar(); bar.scale.setScalar(0.5); bar.position.y = 0.88; obj.add(bar); obj.userData.bar = bar;
      obj.position.set(x, groundY(x, z), z); scene.add(obj);
      if (o) { obj.position.copy(o.obj.position); obj.rotation.y = o.obj.rotation.y; }
      o = { obj, av, role, of, lb, name: pl && pl.name, tx: o && o.tx, tz: o && o.tz, try: o && o.try }; OTHERS.set(pid, o);
    }
    const pl = NET.players.find(p => p.pid === pid); if (pl && pl.name !== o.name) { o.name = pl.name; o.lb.userData.set(pl.name); }
    o.tx = x; o.tz = z; o.try = ry; o.st = { mv, run, sw };
    o.hp = hp; setBar(o.obj.userData.bar, hp / 100);
  }
  for (const [pid, o] of OTHERS) if (!seen.has(pid)) { scene.remove(o.obj); OTHERS.delete(pid); }
}
function updateOthers(dt) {
  const a = Math.min(1, dt * 10);
  for (const o of OTHERS.values()) {
    if (o.tx === undefined) continue;
    o.obj.position.x += (o.tx - o.obj.position.x) * a; o.obj.position.z += (o.tz - o.obj.position.z) * a;
    o.obj.position.y = groundY(o.obj.position.x, o.obj.position.z, o.obj.position.y);
    let df = o.try - o.obj.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); o.obj.rotation.y += df * a;
    if (o.av) o.av.update(dt, o.st || {});
  }
}
// kral olmayan oyuncuların listesi (oda sahibi yayınlar)
function avList() {
  const L = [];
  if (S.walk && !S.walkAsKing && MY.obj) L.push([NET.pid, myRole(), r2(MY.obj.position.x), r2(MY.obj.position.z), r2(MY.obj.rotation.y), S.kingMoving ? 1 : 0, keys.ShiftLeft || keys.ShiftRight ? 1 : 0, S.pSwing > 0 ? 1 : 0, S.outfit, Math.round(S.myHp)]);
  if (NET.host) for (const p of NET.players) if (p.pid && p.av && p.av.w) L.push([p.pid, p.role || 'yok', p.av.x, p.av.z, p.av.ry, p.av.mv, p.av.run, p.av.sw, String(p.av.o || '').slice(0, 3), +p.av.hp || 100]);
  return L;
}
// kral olmayanın kılıç darbesi (herkes savaşabilir)
function playerAttack(x, z, ry) {
  const f = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)); let hit = false;
  for (const e of enemies) {
    if (!e.alive || e.pos.y > 0.5) continue;
    const d = new THREE.Vector3(e.pos.x - x, 0, e.pos.z - z), L = d.length();
    if (L < e.T.r + 0.75 && d.normalize().dot(f) > 0.1) { damage(e, 18 * hornMul(), true, 'pl'); hit = true; fx.sparks(e.pos.clone().setY(0.4), 6); }
  }
  if (hit) sfx.clang(); else sfx.swing();
}
// başka bilgisayarın yönettiği kral (çok oyunculu)
const RK = { w: 0, x: 0, z: 0, ry: 0, mv: 0, sw: 0, t: 0 };
function setRemoteKing(st) {
  const k = W.king;
  Object.assign(RK, st);
  if (!st.w) { if (S.remoteKing) { S.remoteKing = false; k.scale.setScalar(1.5); k.position.copy(THRONE); k.rotation.set(0, 0, 0); W.kingLabel.position.set(0, 1.35, -7.3); W.kingLabel.scale.set(2.4, 0.45, 1); } return; }
  if (!S.remoteKing) { S.remoteKing = true; k.scale.setScalar(1.25); W.kingLabel.scale.set(1.3, 0.24, 1); k.position.set(st.x, 0, st.z); }
}
function updateRemoteKing(dt) {
  if (!S.remoteKing || KW()) return;
  const k = W.king, a = Math.min(1, dt * 10); RK.t += dt;
  k.position.x += (RK.x - k.position.x) * a; k.position.z += (RK.z - k.position.z) * a; k.position.y = groundY(k.position.x, k.position.z, k.position.y);
  let df = RK.ry - k.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); k.rotation.y += df * a;
  animateFigure(k, RK.t, !!RK.mv, !!RK.sw);
  if (RK.sw) k.userData.armR.rotation.x = -2.4 + Math.abs(Math.sin(RK.t * 9)) * 2.6; else k.userData.armR.rotation.x = -0.5;
  W.kingLabel.position.set(k.position.x, k.position.y + 1.2, k.position.z);
}
const kingState = () => ({ w: 1, x: r2(W.king.position.x), z: r2(W.king.position.z), ry: r2(W.king.rotation.y), mv: S.kingMoving ? 1 : 0, sw: S.kingSwing > 0 ? 1 : 0, run: keys.ShiftLeft || keys.ShiftRight ? 1 : 0, wv: S.waveT > 0 ? 1 : 0, o: S.outfit });
const myAvState = () => ({ w: 1, x: r2(MY.obj.position.x), z: r2(MY.obj.position.z), ry: r2(MY.obj.rotation.y), mv: S.kingMoving ? 1 : 0, sw: S.pSwing > 0 ? 1 : 0, run: keys.ShiftLeft || keys.ShiftRight ? 1 : 0, o: S.outfit, hp: Math.round(S.myHp) });
function enterWalk() {
  if (S.walk || !(S.mode === 'play' || S.mode === 'shop')) return;
  S.walk = true; S.walkAsKing = meKing(); KC.yaw = 0; KC.face = 0;
  if (!S.walkAsKing) {
    makeMyAvatar(); MY.obj.visible = true;
    const sp = { komutan: [0.5, -1.4], topcu: [2.0, -2.4] }[myRole()] || [-0.8, -3.2];
    MY.obj.position.set(sp[0], 0, sp[1]); MY.obj.rotation.y = 0;
    const home = myHome(); // savaş yokken herkes kendi evinin önünde başlar
    if (home && !(S.mode === 'play' && S.waveActive)) { MY.obj.position.copy(home.door); MY.obj.rotation.y = home.ry; KC.yaw = home.ry; KC.face = home.ry; flashMsg('🏠 Evinin önündesin'); } MY.label.userData.set(S.myName || S.king);
  } else {
    const k = W.king;
    k.scale.setScalar(1.25); k.position.set(0, 0, -6.55); W.kingLabel.scale.set(1.3, 0.24, 1); k.rotation.y = 0;
  }
  if (S.mode === 'shop') showOnly(null);
  $('hud').classList.add('walking'); sfx.click();
  if (S.mode === 'play' && S.waveActive && !NET.on) flashMsg('Kral surlardan indi — balista sahipsiz!');
}
function exitWalk() {
  if (!S.walk) return;
  const wasKing = S.walkAsKing;
  S.walk = false; S.walkAsKing = false;
  $('tailor').classList.remove('show');
  if (wasKing) {
    const k = W.king;
    k.scale.setScalar(1.5); k.position.copy(THRONE); k.rotation.set(0, 0, 0);
    W.kingLabel.position.set(0, 1.35, -7.3); W.kingLabel.scale.set(2.4, 0.45, 1);
  } else if (MY.obj) MY.obj.visible = false;
  $('hud').classList.remove('walking'); $('prompt').classList.remove('show');
  if (NET.guest) NET.send(wasKing ? { t: 'king', w: 0 } : { t: 'av', w: 0 });
  if (S.mode === 'shop') showOnly('shop');
}
function updateKing(dt) {
  const k = walker(), isK = S.walkAsKing; KC.t += dt;
  if (S.pSwing > 0) S.pSwing -= dt; if (S.waveT > 0) S.waveT -= dt;
  const fw = (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0);
  const turn = (keys.KeyA || keys.ArrowLeft ? 1 : 0) - (keys.KeyD || keys.ArrowRight ? 1 : 0);
  KC.yaw += turn * dt * 2.6;
  const spd = (keys.ShiftLeft || keys.ShiftRight ? 3.6 : 1.9) * (fw < 0 ? 0.6 : 1) * fw;
  const dx = Math.sin(KC.yaw) * spd * dt, dz = Math.cos(KC.yaw) * spd * dt;
  if (fw) KC.face = KC.yaw + (fw < 0 ? Math.PI : 0);
  // merdiven/sur yolu: yükseklik farkı çok büyükse geçilmez (basamak yanından tırmanma / yoldan düşme yok)
  const cy = k.position.y, okY = (x, z) => { const gy = groundY(x, z, cy); return gy - cy < 0.35 && cy - gy < 0.45; };
  if (!blocked(k.position.x + dx, k.position.z, 0.12, cy) && okY(k.position.x + dx, k.position.z)) k.position.x += dx;
  if (!blocked(k.position.x, k.position.z + dz, 0.12, cy) && okY(k.position.x, k.position.z + dz)) k.position.z += dz;
  if (KC.face === undefined) KC.face = KC.yaw;
  let df = KC.face - k.rotation.y; df = Math.atan2(Math.sin(df), Math.cos(df)); k.rotation.y += df * Math.min(1, dt * 10);
  S.kingMoving = fw !== 0 || turn !== 0;
  if (fw && Math.random() < dt * (keys.ShiftLeft || keys.ShiftRight ? 9 : 4)) fx.emit(k.position.clone().setY(0.04), 1, { soft: true, color: [0xd8c8a8, 0xc8b898], speed: 0.2, up: 0.25, gravity: 0, life: 0.9, size: 0.07, grow: 1.1, drag: 1.5, alpha: 0.4 });
  if (isK) {
    animateFigure(k, KC.t, S.kingMoving, S.kingSwing > 0);
    if (S.kingSwing > 0) { S.kingSwing -= dt; k.userData.armR.rotation.x = -2.4 + (0.35 - S.kingSwing) / 0.35 * 2.6; } else k.userData.armR.rotation.x = -0.5;
  } else if (MY.av) MY.av.update(dt, { mv: S.kingMoving, run: !!(keys.ShiftLeft || keys.ShiftRight), sw: S.pSwing > 0 });
  if (!isK) { // kral olmayan oyuncunun canı: yakındaki düşmanlar yaralar, uzaklaşınca iyileşir
    let hurt = 0;
    if (S.mode === 'play') for (const e of enemies) if (e.alive && e.pos.y < 0.6) { const d = Math.hypot(e.pos.x - k.position.x, e.pos.z - k.position.z); if (d < e.T.r + 0.45) hurt += (e.T.dps || 2) * 0.7 + (e.T.inf ? 1 : 0); }
    if (hurt) { S.myHp -= hurt * dt; S.myCalm = 0; if (Math.random() < dt * 2) { sfx.hit(0.4); $('hurt').style.opacity = 0.45; setTimeout(() => ($('hurt').style.opacity = 0), 140); } }
    else { S.myCalm = (S.myCalm || 0) + dt; if (S.myCalm > 3) S.myHp = Math.min(100, S.myHp + dt * 4); }
    if (S.myHp <= 0) {
      S.myHp = 100; const h = myHome(), sp = h && !S.waveActive ? h.door : new THREE.Vector3(-0.8, 0, -3.2);
      k.position.copy(sp); flashMsg('💫 Yaralandın! Kaleye taşındın, canın yenilendi'); sfx.bad();
    }
    setBar(MY.bar, S.myHp / 100);
  }
  k.position.y += (groundY(k.position.x, k.position.z, k.position.y) - k.position.y) * Math.min(1, dt * 14);
  if (isK) W.kingLabel.position.set(k.position.x, k.position.y + 1.2, k.position.z);
  // yakındaki yerler
  let tip = '';
  if (!isK) { if (k.position.distanceTo(W.barracksDoor) < 2.2) tip = '1 · 2 · 3 — Kışlada asker yetiştir'; else if (Math.abs(k.position.x) < 1.2 && Math.abs(k.position.z + 45) < 3.5) tip = '⛪ Büyük Meydan'; }
  else if (k.position.distanceTo(new THREE.Vector3(0, 0, -6.9)) < 1.1) tip = 'E — Tahtına otur';
  else if (k.position.distanceTo(W.barracksDoor) < 2.2) tip = '1 · 2 · 3 — Kışlada asker yetiştir';
  else if (Math.abs(k.position.x) < 1 && Math.abs(k.position.z + 21) < 1.6) { tip = 'Meydan — halk seni selamlıyor! (V: nutuk at)'; unlock('plaza'); }
  else { const b = ECO.find(b => k.position.distanceTo(b.pos) < 2.6); if (b) { const l = U(b.id); tip = l >= 3 ? `${b.icon} ${b.name} (en üst seviye) · ${b.desc(l)}` : `E — ${b.icon} ${b.name} ${l ? 'yükselt' : 'kur'} (${b.cost[l]} altın) · ${b.desc(l + 1)}`; } }
  S.nearTailor = k.position.distanceTo(TAILOR) < 2.8;
  if (!S.nearTailor) $('tailor').classList.remove('show');
  if (S.nearTailor && !$('tailor').classList.contains('show')) tip = 'C — 👗 Pazar terzisi: kıyafetini değiştir' + (tip ? ' · ' + tip : '');
  $('prompt').textContent = tip; $('prompt').classList.toggle('show', !!tip);
}
// ---------------- Oyuncu evleri: her oyuncunun şehirde kendi evi ----------------
const myHome = () => W && W.homes ? W.homes[(NET.on ? NET.pid : 0) % W.homes.length] : null;
let homeKey = '';
function updateHomes() {
  if (!W || !W.homes) return;
  const names = W.homes.map((h, i) => { if (!NET.on) return i === 0 ? (S.king || 'Kral') : ''; const p = NET.players.find(q => q.pid % W.homes.length === i); return p ? p.name : ''; });
  const k = names.join('|'); if (k === homeKey) return; homeKey = k;
  W.homes.forEach((h, i) => h.sign.userData.set(names[i] ? `🏠 ${names[i]}'in evi` : '🏠 Boş ev'));
}
// ---------------- Pazar terzisi: kıyafet seçimi (kayıtlı, çok oyunculuda herkese görünür) ----------------
const TAILOR = new THREE.Vector3(6.3, 0, -25.2);
function setOutfit(of) {
  S.outfit = of; localStorage.setItem('kale_outfit', of);
  if (S.walk && !S.walkAsKing) makeMyAvatar();
  renderTailor();
}
function renderTailor() {
  const om = S.outfit ? S.outfit[0] : '', oc = S.outfit ? +S.outfit.slice(1) : -1;
  $('tModels').innerHTML = ''; $('tColors').innerHTML = '';
  for (const [k, name] of OUTFIT_MODELS) { const b = document.createElement('button'); b.textContent = name; b.classList.toggle('on', om === k); b.onclick = () => { sfx.click(); setOutfit(k + Math.max(0, oc)); }; $('tModels').appendChild(b); }
  OUTFIT_COLORS.forEach((c, i) => { const b = document.createElement('button'); b.style.background = '#' + c.toString(16).padStart(6, '0'); b.classList.toggle('on', oc === i); b.onclick = () => { sfx.click(); setOutfit((om || 'k') + i); }; $('tColors').appendChild(b); });
}
function toggleTailor(on = !$('tailor').classList.contains('show')) {
  if (on && !(S.walk && S.nearTailor)) return;
  $('tailor').classList.toggle('show', on); if (on) renderTailor();
}
$('tClose').onclick = () => toggleTailor(false);
$('tReset').onclick = () => { sfx.click(); setOutfit(''); };

// ---------------- Saray muhafızları: şövalye modeli ----------------
const knightGuards = [];
function setupGuards() {
  if (!charReady('knight')) return;
  for (const gd of W.palace.guards) {
    const c = makeChar('knight'); c.root.position.copy(gd.position); c.root.scale.multiplyScalar(1.05); scene.add(c.root);
    gd.visible = false; knightGuards.push(c);
  }
}
// ---------------- Köylüler ----------------
const villagers = [];
function spawnVillagers(n) {
  const cols = [0x8a6a44, 0x6f7f3a, 0x8a3a2e, 0x5a6a8a, 0xa08850, 0x7a4f7a, 0x9a6a3a];
  // ortaçağ kıyafet renkleri (tüccarın koyu takımı yerine)
  const VPAL = {
    farmer: [null, { LightBlue: 0x7a5a3a, Red: 0x8a3a2e }, { LightBlue: 0x5a6a3a, Brown2: 0x6b4a2a }],
    businessman: [{ Suit: 0xa06a3c, White: 0xf0e4c8, Tie: 0xb04a3a, Black: 0x6a4a30 }, { Suit: 0x5a7aaa, White: 0xe8dcc0, Tie: 0xd8a03a, Black: 0x5a4030 }, { Suit: 0xa84a40, White: 0xf4e8d0, Tie: 0x3a7a4a, Black: 0x6a4a30 }],
    woman: [null, { Dress: 0x8a3a5a }, { Dress: 0x3a6a5a }, { Dress: 0xb08a3a }],
  };
  const kinds = ['farmer', 'businessman', 'woman'].filter(charReady);
  for (let i = 0; i < n; i++) {
    const p = W.streets[Math.floor(Math.random() * W.streets.length)];
    let f, c = null;
    if (kinds.length) { const k = kinds[i % kinds.length], pi = Math.floor(i / kinds.length) % VPAL[k].length; c = makeChar(k, VPAL[k][pi], k + pi); f = c.root; f.scale.multiplyScalar(rand(0.92, 1.06)); }
    else { f = figure('koylu', cols[i % cols.length]); f.scale.setScalar(rand(0.9, 1.05)); }
    f.position.copy(p); scene.add(f);
    villagers.push({ f, c, path: [], at: p, wait: rand(0, 3), t: rand(0, 9), spd: rand(0.6, 0.9) });
  }
}
// Sokak ağı: ana cadde (x≈0) ↔ ara caddeler (z sabit) ↔ yan bulvarlar (x sabit)
const CROSS_Z = [-21, -38, -52];
function routeTo(from, to) {
  const path = [], j = () => rand(-0.6, 0.6);
  const nearCross = z => CROSS_Z.reduce((a, b) => (Math.abs(b - z) < Math.abs(a - z) ? b : a));
  // önce ana caddeye çık
  if (from.k === 'cross') path.push(new THREE.Vector3(j(), 0, from.lane + j() * 0.6));
  else if (from.k === 'ave') { const cz = nearCross(from.z); path.push(new THREE.Vector3(from.lane, 0, cz + j() * 0.6), new THREE.Vector3(j(), 0, cz + j() * 0.6)); }
  // ana caddeden hedefe
  if (to.k === 'cross') path.push(new THREE.Vector3(j(), 0, to.lane + j() * 0.6));
  else if (to.k === 'ave') { const cz = nearCross(to.z); path.push(new THREE.Vector3(j(), 0, cz + j() * 0.6), new THREE.Vector3(to.lane, 0, cz + j() * 0.6)); }
  else path.push(new THREE.Vector3(j(), 0, to.z));
  path.push(to.clone()); return avoidObstacles(path, from);
}
// meydan köşkü ve büyük meydan çeşmesi: içinden geçmesinler, etrafından dolaşsınlar
const OBST = [[0, -21, 1.25], [0, -45, 1.95]];
function avoidObstacles(path, start) {
  const out = []; let a = start.clone();
  for (const b0 of path) {
    const b = b0.clone();
    for (const [ox, oz, R] of OBST) { // nokta engelin içindeyse dışarı it
      const dx = b.x - ox, dz = b.z - oz, L = Math.hypot(dx, dz);
      if (L < R + 0.3) { const k = (R + 0.35) / Math.max(L, 0.01); b.x = ox + (L < 0.01 ? R + 0.35 : dx * k); b.z = oz + (L < 0.01 ? 0 : dz * k); }
    }
    for (const [ox, oz, R] of OBST) { // yol engeli kesiyorsa yanından iki ara nokta
      const ux = b.x - a.x, uz = b.z - a.z, LL = ux * ux + uz * uz || 1;
      const t = Math.max(0, Math.min(1, ((ox - a.x) * ux + (oz - a.z) * uz) / LL));
      const cx = a.x + ux * t - ox, cz = a.z + uz * t - oz, d = Math.hypot(cx, cz);
      if (d >= R + 0.2) continue;
      let nx = d > 0.01 ? cx / d : (Math.random() < 0.5 ? 1 : -1), nz = d > 0.01 ? cz / d : 0;
      const side = (p, w) => { let px = (p.x - ox) / (Math.hypot(p.x - ox, p.z - oz) || 1) + nx * w, pz = (p.z - oz) / (Math.hypot(p.x - ox, p.z - oz) || 1) + nz * w; const l = Math.hypot(px, pz) || 1; return new THREE.Vector3(ox + px / l * (R + 0.45), 0, oz + pz / l * (R + 0.45)); };
      out.push(side(a, 1.3), new THREE.Vector3(ox + nx * (R + 0.45), 0, oz + nz * (R + 0.45)), side(b, 1.3));
    }
    out.push(b); a = b;
  }
  return out;
}
function updateVillagers(dt) {
  if ((S.homeT = (S.homeT || 0) - dt) <= 0) { S.homeT = 1; updateHomes(); }
  const cp = camera.position;
  for (const v of villagers) {
    v.t += dt; let moving = false;
    if (v.wait > 0) { v.wait -= dt; }
    else if (!v.path.length) {
      const to = W.streets[Math.floor(Math.random() * W.streets.length)];
      v.path = routeTo(v.at, to); v.at = to;
    } else {
      const d = v.path[0].clone().sub(v.f.position); d.y = 0; const L = d.length();
      if (L < 0.05) { v.path.shift(); if (!v.path.length) v.wait = rand(1, 5); }
      else { v.f.position.addScaledVector(d, Math.min(1, v.spd * dt / L)); v.f.rotation.y = Math.atan2(d.x, d.z); moving = true; }
    }
    // uzaktakiler çizilmesin (performans)
    const far = (v.f.position.x - cp.x) ** 2 + (v.f.position.z - cp.z) ** 2 > 30 * 30;
    v.f.visible = !far; if (far) continue;
    if (v.c) { if (v.cheer > 0) v.cheer -= dt; v.c.update(dt, { mv: moving && !(v.cheer > 0), cheer: v.cheer > 0 }); continue; }
    if (v.cheer > 0) { v.cheer -= dt; v.f.position.y = Math.abs(Math.sin(v.t * 9)) * 0.12; v.f.userData.armL.rotation.x = v.f.userData.armR.rotation.x = -2.6; continue; } else v.f.position.y = 0;
    animateFigure(v.f, v.t, moving, false);
  }
  if (W.windmills) for (const m of W.windmills) m.rotation.z += dt * 0.8;
}

// ---------------- Taretler ----------------
function rebuildTurrets() {
  const spots = [W.frontArchers[0], W.frontArchers[1], W.sideTops[0], W.sideTops[1]];
  while (turrets.length < U('turret')) {
    const p = spots[turrets.length];
    const m = place(scene, 'siege-ballista', p.x, p.y, p.z + (turrets.length < 2 ? -0.05 : 0), faceYaw(0, 1), 0.55);
    fx.dust(p.clone(), 12); fx.sparks(p.clone(), 10);
    turrets.push({ m, pos: p.clone().setY(p.y + 0.35), reload: rand(0.2, 1), arrow: m.getObjectByName('arrow') });
  }
}
function updateTurrets(dt) {
  for (const t of turrets) {
    t.reload -= dt;
    let best = null, bd = 18 * 18;
    for (const e of enemies) { if (!e.alive) continue; const d = e.pos.distanceToSquared(t.pos); if (d < bd) { bd = d; best = e; } }
    if (!best) continue;
    const yaw = faceYaw(best.pos.x - t.pos.x, best.pos.z - t.pos.z);
    let dy = yaw - t.m.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); t.m.rotation.y += dy * Math.min(1, dt * 6);
    if (t.arrow) t.arrow.visible = t.reload < 0.6;
    if (NET.guest) continue;
    if (t.reload <= 0 && Math.abs(dy) < 0.25) {
      t.reload = 1.7;
      const tt = Math.sqrt(bd) / 26;
      const to = best.pos.clone().addScaledVector(best.vel, tt).setY(best.T.h);
      spawnProj({ kind: 'bolt', owner: 'p', pos: t.pos.clone(), vel: solveVel(t.pos, to, tt), mesh: makeBolt(0.6), src: 'tur', dmg: 9 * (1 + 0.15 * (S.wave - 1)) ** 0.5 * 1.4 * hornMul(), tmax: tt + 1 });
      sfx.arrow(0.6);
    }
  }
}

// ---------------- Mermi güncellemesi ----------------
const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3();
function segDist2(p, a, b) { tmpA.subVectors(b, a); const l = tmpA.lengthSq(); let t = l ? tmpB.subVectors(p, a).dot(tmpA) / l : 0; t = clamp(t, 0, 1); return tmpB.copy(a).addScaledVector(tmpA, t).distanceToSquared(p); }
const inMoat = p => {
  const ax = Math.abs(p.x), zz = p.z;
  const outer = ax < 5 + MOAT.outer && zz < MOAT.outer && zz > CASTLE.z0 - MOAT.outer;
  const inner = ax < 5 + MOAT.inner && zz < MOAT.inner && zz > CASTLE.z0 - MOAT.inner;
  return outer && !inner && !(ax < 0.75 && zz > 0) && !(Math.abs(p.x + 2) < 0.75 && zz < CASTLE.z0);
};
function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.t += dt; p.prev.copy(p.pos);
    p.vel.y -= G * dt; p.pos.addScaledVector(p.vel, dt);
    p.mesh.position.copy(p.pos);
    if (p.kind === 'bolt') p.mesh.quaternion.setFromUnitVectors(UP, tmpA.copy(p.vel).normalize());
    else if (p.spin) { p.mesh.rotation.x += p.spin.x * dt; p.mesh.rotation.y += p.spin.y * dt; }
    if (p.fire || p.kind === 'barrel' || p.mesh.material === fireRockMat || (p.kind === 'rock' && U('cpow') >= 3)) { if (Math.random() < 0.7) fx.fire(p.pos, 1); }
    else if ((p.kind === 'rock' || p.kind === 'erock') && Math.random() < 0.5) fx.emit(p.pos, 1, { soft: true, color: [0xb8b0a4, 0xa09888], speed: 0.05, up: 0, gravity: 0, life: 0.6, size: 0.1, grow: 0.8, alpha: 0.35 });
    else if (p.kind === 'bolt' && p.src === 'bal' && Math.random() < 0.6) fx.emit(p.pos, 1, { soft: true, color: 0xf4efe6, speed: 0, up: 0, gravity: 0, life: 0.35, size: 0.035, grow: 0.5, alpha: 0.45 });
    let done = false;
    if (p.owner === 'p') {
      if (p.kind === 'bolt') {
        for (const e of enemies) {
          if (!e.alive) continue;
          const c = tmpB.copy(e.pos); c.y += e.T.h; const cc = c.clone();
          if (segDist2(cc, p.prev, p.pos) < (e.T.r * 0.95) ** 2) { damage(e, p.dmg, false, p.src); if (p.fire && e.alive) { e.burn = 4; e.burnDps = 5 * p.fire; } done = true; break; }
        }
        if (!done && p.pos.y <= 0.02) { done = true; inMoat(p.pos) ? (fx.splash(p.pos, 6), sfx.splash(0.3)) : fx.dust(p.pos, 5); }
      } else if (p.kind === 'barrel' && p.pos.y <= 0.15) {
        done = true; explode(p.pos.clone().setY(0.2), 3.2, 120);
      } else if (p.kind === 'rock' && p.pos.y <= 0.15) {
        done = true;
        const c = p.pos.clone().setY(0.15);
        if (inMoat(c)) { fx.splash(c, 24); sfx.splash(); }
        else { fx.dust(c, 22); fx.debris(c, 10, [0x8d8a86, 0x6f6c68, 0x5a4a3a]); sfx.thud(0.8); }
        if (U('cpow') >= 3) fx.fire(c, 14);
        S.shake = Math.min(1, S.shake + 0.12);
        // halka göstergesi
        shockRing(c, p.rad);
        for (const e of enemies) {
          if (!e.alive) continue;
          const d = Math.hypot(e.pos.x - c.x, e.pos.z - c.z) - e.T.r * 0.6;
          if (d < p.rad) { damage(e, p.dmg * (d < p.rad * 0.4 ? 1 : 1 - 0.6 * (d - p.rad * 0.4) / (p.rad * 0.6)), true, 'cat'); e.slow = 0.8; }
        }
      }
    } else {
      if (p.t >= p.tmax) {
        done = true;
        if (NET.guest) { /* sonuç oda sahibinden gelir */ }
        else if (p.victim === 'king') { if (kingOut() && W.king.position.distanceTo(p.target) < 1.2) hurtKing(5); }
        else if (p.victim) { if (p.victim.alive && p.victim.pos.distanceTo(p.target) < 1.2) hurtSoldier(p.victim, 6); }
        else castleHit(p.target.clone(), p.dmg, p.big);
      }
    }
    if (p.t > p.tmax + 3 || p.pos.y < -2) done = true;
    if (done) { scene.remove(p.mesh); projectiles.splice(i, 1); }
  }
}
const rings = [];
function shockRing(c, r) {
  const g = new THREE.RingGeometry(0.85, 1, 48); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffe0b0, transparent: true, opacity: 0.8, depthWrite: false }));
  m.position.copy(c).setY(0.08); m.userData = { r, t: 0 }; scene.add(m); rings.push(m);
}
function updateRings(dt) {
  for (let i = rings.length - 1; i >= 0; i--) {
    const m = rings[i]; m.userData.t += dt; const k = m.userData.t / 0.45;
    m.scale.setScalar(m.userData.r * (0.3 + 0.7 * Math.min(1, k * 1.4))); m.material.opacity = 0.8 * (1 - k);
    if (k >= 1) { scene.remove(m); m.geometry.dispose(); rings.splice(i, 1); }
  }
}

// ---------------- Yüzen yazılar ----------------
function floatText(pos, text, color, size = 1) {
  const el = document.createElement('div'); el.className = 'float'; el.textContent = text;
  el.style.color = color; el.style.fontSize = (15 * size) + 'px'; $('floats').appendChild(el);
  floaters.push({ el, pos: pos.clone(), t: 0 });
}
const proj = new THREE.Vector3();
function updateFloaters(dt) {
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i]; f.t += dt; f.pos.y += dt * 0.9;
    proj.copy(f.pos).project(camera);
    if (f.t > 1.3 || proj.z > 1) { f.el.remove(); floaters.splice(i, 1); continue; }
    f.el.style.transform = `translate(-50%,-50%) translate(${(proj.x * 0.5 + 0.5) * innerWidth}px,${(-proj.y * 0.5 + 0.5) * innerHeight}px)`;
    f.el.style.opacity = f.t > 0.8 ? (1.3 - f.t) / 0.5 : 1;
  }
}

// ---------------- Dalgalar ----------------
function waveList(n) {
  const L = []; const add = (t, c) => { for (let i = 0; i < c; i++) L.push(t); };
  add('ram', 2 + Math.floor(n * 0.9));
  if (n >= 2) add('ballista', Math.floor((n - 1) * 0.8));
  if (n >= 3) add('catapult', Math.floor((n - 2) * 0.7));
  if (n >= 4) add('tower', Math.floor((n - 2) / 2));
  if (n >= 6) add('trebuchet', Math.floor((n - 4) / 2));
  // piyadeler küçük gruplar halinde
  if (n >= 2) add('merdiven', 2 + Math.floor(n * 0.9));
  if (n >= 3) add('kalkan', Math.floor(n * 0.6));
  if (n >= 4) add('dokcu', Math.floor((n - 2) * 0.6));
  // gece: ölüler kalkar — zombiler ve iskeletler
  if (S.tod === 'night' || S.tod === 'dusk') { add('zombi', 2 + Math.floor(n * 0.7)); if (n >= 2) add('iskelet', 1 + Math.floor(n * 0.5)); }
  for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; }
  // ağır makineler biraz sonra gelsin
  L.sort((a, b) => (a === 'trebuchet' || a === 'tower' ? 1 : 0) - (b === 'trebuchet' || b === 'tower' ? 1 : 0) + rand(-0.6, 0.6));
  if (n % 5 === 0) { L.length = Math.ceil(L.length * 0.7); L.splice(Math.floor(L.length * 0.35), 0, 'boss'); } // boss dalgasında diğer düşmanlar daha az
  return L;
}
function startWave() {
  S.wave++; S.queue = waveList(S.wave); S.spawnT = 1.5; S.waveActive = true;
  S.mode = 'play'; showOnly(null); if (!NET.on) exitWalk(); else if (!S.walk) showOnly(null);
  // gece-gündüz ve hava
  const n = S.wave;
  S.raining = n >= 3 && Math.random() < 0.3; // gece-gündüz artık 10 dakikalık saatten gelir
  ambience.rain = S.raining ? 1 : 0;
  const weather = [S.tod === 'night' ? '🌙 Gece baskını — görüş az' : S.tod === 'dusk' ? '🌇 Akşam' : '', S.raining ? '🌧 Yağmur — ateş zayıf' : ''].filter(Boolean).join(' · ');
  S.ws = { bal: 0, cat: 0, oil: 0, sold: 0, item: 0, tur: 0, king: 0, rain: 0, lost: 0, dmgTaken: 0, t: 0 };
  S.mission = makeMission();
  banner(`${S.wave}. DALGA`, (weather ? weather + '  ·  ' : '') + waveDesc(S.queue));
  netSfx('horn'); updateHud();
}
function waveDesc(q) {
  const c = {}; q.forEach(t => (c[t] = (c[t] || 0) + 1));
  return Object.entries(c).map(([t, n]) => `${n} × ${TYPES[t].name}`).join('  ·  ');
}
function updateWave(dt) {
  if (!S.waveActive) return;
  S.ws.t += dt;
  if (!NET.guest && S.tod === 'night') { S.nightT = (S.nightT || 0) + dt; if (S.nightT > 14) { S.nightT = 0; S.queue.push(Math.random() < 0.6 ? 'zombi' : 'iskelet'); } }
  if (S.queue.length) {
    S.spawnT -= dt;
    if (S.spawnT <= 0) {
      const t = S.queue.shift(); spawnEnemy(t);
      const inf = TYPES[S.queue[0]]?.inf;
      S.spawnT = inf ? rand(0.3, 0.9) : Math.max(0.9, 3.4 - S.wave * 0.17) * rand(0.6, 1.4); updateHud();
    }
  } else if (!enemies.some(e => e.alive)) {
    S.waveActive = false; S.boss = null;
    const bonus = 25 + S.wave * 6; S.gold += bonus; S.score += S.wave * 100;
    if (S.wave > S.best) { S.best = S.wave; localStorage.setItem('kale_best', S.best); }
    const inc = cityIncome(); S.gold += inc;
    finishMission();
    waveAchievements();
    netSfx('fanfare');
    banner('Dalga püskürtüldü!', `+${bonus} altın ödül` + (inc ? `  ·  +${inc} altın şehir geliri` : ''));
    S.shopT = 2.4;
  }
}

// ---------------- Görevler ----------------
function makeMission() {
  const w = S.wave, army = soldiers.filter(s => s.alive).length + S.trainQ.length;
  const pool = [
    { id: 'bal', n: 2 + Math.floor(w / 2), text: n => `Balista ile ${n} düşman yık` },
    { id: 'cat', n: 1 + Math.floor(w / 3), text: n => `Mancınıkla ${n} düşman yık` },
    { id: 'hp', n: 70, text: n => `Dalgayı kale %${n} üstündeyken bitir`, end: true },
    { id: 'fast', n: 70 + w * 10, text: n => `Dalgayı ${n} saniyede bitir`, end: true },
    { id: 'king', n: 1 + Math.floor(w / 6), text: n => `Kral kendi eliyle ${n} düşman yıksın (K)` },
  ];
  if (army >= 2) pool.push({ id: 'sold', n: 2 + Math.floor(w / 3), text: n => `Askerlerin ${n} düşman yıksın` }, { id: 'lost', n: 0, text: () => 'Hiç asker kaybetme', end: true });
  if (U('oil')) pool.push({ id: 'oil', n: 2 + Math.floor(w / 4), text: n => `Kaynar yağla ${n} düşman yık` });
  if (Object.values(S.items).some(v => v > 0) || U('rain')) pool.push({ id: 'item', n: 2 + Math.floor(w / 4), text: n => `Savaş eşyalarıyla ${n} düşman yık` });
  const m = { ...pool[Math.floor(Math.random() * pool.length)] };
  m.reward = 40 + 12 * w; m.done = false; m.label = m.text(m.n);
  return m;
}
function missionProgress() {
  const m = S.mission; if (!m) return '';
  if (m.end) return '';
  return ` (${Math.min(S.ws[m.id], m.n)}/${m.n})`;
}
function completeMission() {
  const m = S.mission; if (!m || m.done) return;
  m.done = true; S.gold += m.reward; life.missions++; saveLife(); sfx.achieve();
  banner('🎯 Görev tamam!', `${m.label}  ·  +${m.reward} altın`);
  if (life.missions >= 5) unlock('mission5');
  updateHud();
}
function checkMission() { const m = S.mission; if (m && !m.done && !m.end && S.ws[m.id] >= m.n) completeMission(); }
function finishMission() {
  const m = S.mission; if (!m || m.done) return;
  const ok = m.id === 'hp' ? S.hp / S.maxHp * 100 >= m.n : m.id === 'fast' ? S.ws.t <= m.n : m.id === 'lost' ? S.ws.lost === 0 : false;
  if (ok) completeMission();
}
function onKill(e) {
  let src = e.lastSrc || 'other'; if (src === 'arr') src = 'sold'; if (src === 'rain') src = 'item';
  if (S.ws) S.ws[src] = (S.ws[src] || 0) + 1;
  life.kills++; if (src === 'king') life.kingKills++;
  if (e.T.boss) { life.bosses++; unlock('boss1'); if (life.bosses >= 3) unlock('boss3'); banner('🏆 ' + e.name + ' yıkıldı!', 'Dev kule çöktü!'); S.boss = null; }
  unlock('first'); if (life.kills >= 50) unlock('kills50'); if (life.kills >= 250) unlock('kills250');
  if (src === 'king') { unlock('kingkill'); if (life.kingKills >= 10) unlock('king10'); }
  if (S.gold >= 1000) unlock('rich');
  saveLife(); checkMission();
}

// ---------------- Başarımlar ve skor tablosu ----------------
const ACH = [
  ['first', '🩸', 'İlk Kan', 'İlk düşmanı yık'],
  ['kills50', '⚔️', 'Kuşatma Kırıcı', 'Toplam 50 düşman yık'],
  ['kills250', '💀', 'Ordu Ezen', 'Toplam 250 düşman yık'],
  ['wave5', '🧱', 'Sağlam Surlar', '5. dalgayı geç'],
  ['wave10', '🏰', 'Demir Kale', '10. dalgayı geç'],
  ['wave20', '👑', 'Efsanevi Kale', '20. dalgayı geç'],
  ['boss1', '🐉', 'Dev Avcısı', 'İlk boss\'u yık'],
  ['boss3', '🔥', 'Devlerin Kâbusu', 'Toplam 3 boss yık'],
  ['army', '🛡️', 'Büyük Ordu', 'Aynı anda 14 askerin olsun'],
  ['kingkill', '🗡️', 'Kılıç Kral', 'Kral kendi eliyle bir düşman yıksın'],
  ['king10', '🦁', 'Savaşçı Kral', 'Kral toplam 10 düşman yıksın'],
  ['plaza', '🎉', 'Halkın Kralı', 'Kral olarak şehir meydanına yürü'],
  ['city', '🏘️', 'Bayındır Şehir', 'Pazar, çiftlik ve madeni kur'],
  ['city3', '💰', 'Altın Çağ', 'Üç binayı da en üst seviyeye çıkar'],
  ['mission5', '🎯', 'Görev Adamı', 'Toplam 5 görev tamamla'],
  ['night', '🌙', 'Gece Bekçisi', 'Bir gece dalgasını geç'],
  ['rain', '🌧️', 'Yağmurda Savaş', 'Yağmurlu bir dalgayı geç'],
  ['rich', '🪙', 'Hazine', '1000 altın biriktir'],
  ['nodmg', '✨', 'Kusursuz Savunma', '2. dalgadan sonra kaleye hiç hasar almadan bir dalga geç'],
  ['barrel3', '🧨', 'Barut Ustası', 'Tek fıçıyla 3 düşman yık'],
];
const achGot = JSON.parse(localStorage.getItem('kale_ach') || '{}');
const life = Object.assign({ kills: 0, bosses: 0, kingKills: 0, missions: 0 }, JSON.parse(localStorage.getItem('kale_life') || '{}'));
function saveLife() { localStorage.setItem('kale_life', JSON.stringify(life)); }
const achQueue = [];
function unlock(id) {
  if (achGot[id]) return;
  const a = ACH.find(x => x[0] === id); if (!a) return;
  achGot[id] = new Date().toLocaleDateString('tr-TR'); localStorage.setItem('kale_ach', JSON.stringify(achGot));
  achQueue.push(a); if (achQueue.length === 1) showAch();
  if (NET.host) NET.ev({ t: 'ach', id });
}
function showAch() {
  const a = achQueue[0]; if (!a) return;
  $('achIcon').textContent = a[1]; $('achName').textContent = a[2]; $('achDesc').textContent = a[3];
  $('ach').classList.add('show'); sfx.achieve();
  setTimeout(() => { $('ach').classList.remove('show'); setTimeout(() => { achQueue.shift(); showAch(); }, 500); }, 3200);
}
function waveAchievements() {
  if (S.wave >= 5) unlock('wave5'); if (S.wave >= 10) unlock('wave10'); if (S.wave >= 20) unlock('wave20');
  if (S.tod === 'night') unlock('night'); if (S.raining) unlock('rain');
  if (S.wave >= 2 && S.ws.dmgTaken === 0) unlock('nodmg');
}
function recordScore() {
  if (S.wave < 1) return;
  const list = JSON.parse(localStorage.getItem('kale_scores') || '[]');
  list.push({ king: S.king, wave: S.wave, score: S.score, kills: S.kills, date: new Date().toLocaleDateString('tr-TR') });
  list.sort((a, b) => b.wave - a.wave || b.score - a.score);
  localStorage.setItem('kale_scores', JSON.stringify(list.slice(0, 10)));
}
function openRecords() {
  const list = JSON.parse(localStorage.getItem('kale_scores') || '[]');
  $('scoreRows').innerHTML = list.length ? list.map((r, i) => `<tr><td>${['🥇', '🥈', '🥉'][i] || i + 1}</td><td>Kral ${r.king}</td><td>${r.wave}. dalga</td><td>${r.score}</td><td>${r.kills}</td><td>${r.date}</td></tr>`).join('') : '<tr><td colspan="6">Henüz kayıt yok — ilk savaşını yap!</td></tr>';
  const got = ACH.filter(a => achGot[a[0]]).length;
  $('achCount').textContent = `${got} / ${ACH.length}`;
  $('achList').innerHTML = ACH.map(a => `<div class="achItem ${achGot[a[0]] ? 'got' : ''}"><span class="ai">${achGot[a[0]] ? a[1] : '🔒'}</span><div><b>${a[2]}</b><small>${a[3]}${achGot[a[0]] ? ' · ' + achGot[a[0]] : ''}</small></div></div>`).join('');
  $('lifeStats').textContent = `Toplam: ${life.kills} düşman · ${life.bosses} boss · kral ${life.kingKills} düşman yıktı · ${life.missions} görev`;
  showOnly('records');
}

// ---------------- Kral: can, kılıç, nutuk ----------------
function hurtKing(amt) {
  if (!kingOut() || S.mode !== 'play' || NET.guest) return;
  S.kingHp = Math.max(0, S.kingHp - amt); S.kingCalm = 0;
  fx.emit(W.king.position.clone().setY(0.5), 4, { color: [0xb8302a, 0x8a1f1a], speed: 1, up: 1.5, gravity: 8, life: 0.4, size: 0.05 });
  if (KW()) $('hurt').style.opacity = 0.35; setTimeout(() => ($('hurt').style.opacity = 0), 120);
  if (S.kingHp <= 0) gameOver('king');
}
function kingAttack() {
  if (S.kingCd > 0) return;
  S.kingCd = 0.55; S.kingSwing = 0.35; sfx.swing();
  const k = W.king.position, f = new THREE.Vector3(Math.sin(W.king.rotation.y), 0, Math.cos(W.king.rotation.y));
  let hit = false;
  for (const e of enemies) {
    if (!e.alive || e.pos.y > 0.5) continue;
    const d = e.pos.clone().sub(k).setY(0), L = d.length();
    if (L < e.T.r + 0.75 && d.normalize().dot(f) > 0.1) { damage(e, 30 * hornMul(), true, 'king'); hit = true; fx.sparks(e.pos.clone().setY(0.4), 6); }
  }
  if (hit) sfx.clang();
}
function speech() {
  if (S.speechCd > 0) { flashMsg('Kral sesini dinlendiriyor… ' + Math.ceil(S.speechCd) + ' sn'); return; }
  S.speechCd = 45; S.horn = Math.max(S.horn, 12); S.waveT = 1.6;
  for (const so of soldiers) if (so.alive) { so.hp = Math.min(so.maxHp, so.hp + so.maxHp * 0.4); so.bar.userData.fg.scale.x = 1.2 * so.hp / so.maxHp; fx.sparks(so.pos.clone().setY(0.6), 5); }
  netSfx('cheer'); netSfx('horn');
  banner(`Kral ${S.king} nutuk attı!`, 'Askerler coştu: +%50 hasar, yaralar sarıldı');
}

// ---------------- Kalenin yıpranması ----------------
const dmgVis = [];
function setupDamageVisuals() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.strokeStyle = 'rgba(40,25,15,0.85)'; x.lineCap = 'round';
  const crack = (px, py, a, len, w) => { if (len < 6 || w < 0.5) return; const nx = px + Math.cos(a) * len, ny = py + Math.sin(a) * len; x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke(); crack(nx, ny, a + rand(-0.6, 0.6), len * 0.75, w * 0.75); if (Math.random() < 0.5) crack(nx, ny, a + rand(-1.4, 1.4), len * 0.5, w * 0.6); };
  for (let i = 0; i < 4; i++) crack(64, 64, rand(0, TAU), rand(18, 26), 4);
  const tex = new THREE.CanvasTexture(c);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const xs = [-4.4, -3.6, -2.7, -1.8, 1.8, 2.6, 3.5, 4.3, -3.1, 3.1];
  xs.forEach((px, i) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); const s = rand(0.5, 0.85);
    m.scale.setScalar(s); m.position.set(px + rand(-0.2, 0.2), rand(0.35, 1.0), 0.505); m.rotation.z = rand(0, TAU); m.visible = false; scene.add(m);
    dmgVis.push({ obj: m, th: 0.9 - i * 0.07, kind: 'crack' });
  });
  [-3.9, -2.2, 1.6, 3.2, 4.4].forEach((px, i) => { const r = rockPileMesh(); r.position.set(px, 0, 0.72); r.scale.setScalar(1.3); r.visible = false; scene.add(r); dmgVis.push({ obj: r, th: 0.7 - i * 0.08, kind: 'rubble' }); });
  [-4, -1.6, 2, 3.8].forEach((px, i) => dmgVis.push({ pos: new THREE.Vector3(px, WALL_H + 0.1, 0.1), th: 0.55 - i * 0.05, kind: 'smoke' }));
  [-3, 0.5, 3].forEach((px, i) => dmgVis.push({ pos: new THREE.Vector3(px, WALL_H + 0.05, 0.2), th: 0.3 - i * 0.05, kind: 'fire' }));
}
function rockPileMesh() {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) { const r = rand(0.07, 0.14); const m = new THREE.Mesh(new THREE.DodecahedronGeometry(r, 0), new THREE.MeshStandardMaterial({ color: [0xd9b48a, 0xc49a70, 0xa57a55][i % 3], flatShading: true })); m.position.set(rand(-0.3, 0.3), r * 0.7, rand(-0.15, 0.15)); m.castShadow = true; g.add(m); }
  return g;
}
function updateDamageVisuals(dt) {
  const r = S.mode === 'menu' ? 1 : S.hp / S.maxHp;
  for (const d of dmgVis) {
    const on = r < d.th;
    if (d.obj) d.obj.visible = on;
    else if (on && d.pos.distanceTo(camera.position) > 5 && Math.random() < dt * (d.kind === 'fire' ? 8 : 2)) d.kind === 'fire' ? fx.fire(d.pos, 2) : fx.emit(d.pos, 1, { soft: true, color: [0x6a655f, 0x7f7a74, 0x58534e], speed: 0.3, up: 1.1, gravity: -0.6, life: 3, size: 0.2, grow: 0.6, drag: 1.2, spread: 0.4, alpha: 0.55 });
  }
}

// ---------------- Şehir ekonomisi ----------------
const ECO = [
  { id: 'market', name: 'Pazar', icon: '🏪', pos: new THREE.Vector3(6.3, 0, -25.2), cost: [80, 140, 220], inc: l => 14 * l, desc: l => `Dalga başına +${14 * l} altın` },
  { id: 'farm', name: 'Çiftlik', icon: '🌾', pos: new THREE.Vector3(-11.1, 0, -30.8), cost: [70, 130, 200], inc: l => 9 * l, desc: l => `+${9 * l} altın, dalga sonunda askerler %${15 * l} iyileşir` },
  { id: 'mine', name: 'Maden', icon: '⛏️', pos: new THREE.Vector3(11.1, 0, -30.8), cost: [100, 170, 260], inc: l => 20 * l, desc: l => `Dalga başına +${20 * l} altın` },
];
const ecoObjs = {};
function cityIncome() {
  let t = 0;
  for (const b of ECO) { const l = U(b.id); if (l) t += b.inc(l); }
  const f = U('farm'); if (f) for (const so of soldiers) if (so.alive) so.hp = Math.min(so.maxHp, so.hp + so.maxHp * 0.15 * f);
  return t;
}
function buildEco(b) {
  if (ecoObjs[b.id]) scene.remove(ecoObjs[b.id]);
  const g = new THREE.Group(); g.position.copy(b.pos); scene.add(g); ecoObjs[b.id] = g;
  const l = U(b.id);
  const box = (w, h, d, c, x, y, z, p = g) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color: c, roughness: 0.9, flatShading: true })); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; p.add(m); return m; };
  const lab = label(l ? `${b.icon} ${b.name} · Sv ${l}` : `🏗 ${b.name} yeri`); lab.position.y = 2.6; lab.scale.set(2.6, 0.48, 1); g.add(lab);
  if (!l) {
    box(0.06, 0.7, 0.06, 0x6b4423, 0, 0.35, 0); box(0.6, 0.35, 0.04, 0xc9a46a, 0, 0.62, 0.04);
    for (const [x, z] of [[-1.3, -1], [1.3, -1], [-1.3, 1], [1.3, 1]]) box(0.05, 0.3, 0.05, 0x8a6a44, x, 0.15, z);
    return;
  }
  if (b.id === 'market') {
    const cols = [0xc0392b, 0x3d55c4, 0xe8b830, 0x4f7a3a];
    const n = l === 1 ? 2 : 4;
    for (let i = 0; i < n; i++) {
      const sg = new THREE.Group(); sg.position.set((i % 2 ? 0.9 : -0.9), 0, i < 2 ? -0.7 : 0.9); g.add(sg);
      box(0.9, 0.06, 0.5, 0x8a5a34, 0, 0.36, 0, sg); for (const [x, z] of [[-0.42, -0.22], [0.42, -0.22], [-0.42, 0.22], [0.42, 0.22]]) box(0.04, 0.7, 0.04, 0x5a3420, x, 0.35, z, sg);
      const roof = box(1.0, 0.05, 0.62, cols[i], 0, 0.74, 0, sg); roof.rotation.x = 0.18;
      for (let k = 0; k < 4; k++) { const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshStandardMaterial({ color: [0xd94a2a, 0xe8c830, 0x7ab040, 0xa06030][k] })); ball.position.set(-0.3 + k * 0.2, 0.43, 0); sg.add(ball); }
    }
    if (l >= 2) for (let k = 0; k < 3; k++) box(0.25, 0.25, 0.25, 0x9a6a3a, -1.6 + k * 0.3, 0.125, 1.6);
    if (l >= 3) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.1, 8), new THREE.MeshStandardMaterial({ color: 0xe8b830, flatShading: true })); t.position.set(0, 0.55, 2.4); g.add(t); box(0.03, 1.6, 0.03, 0x5a3420, 0, 0.8, 2.4); }
  } else if (b.id === 'farm') {
    const field = (cx, cz, w, d) => { box(w, 0.04, d, 0x7a5230, cx, 0.02, cz); for (let i = 0; i < 5; i++) box(w * 0.9, 0.08, 0.12, 0x6fae3a, cx, 0.07, cz - d / 2 + 0.25 + i * (d - 0.5) / 4); };
    field(0, 0, 2.6, 1.8);
    for (let i = 0; i < 7; i++) box(0.04, 0.25, 0.04, 0x8a6a44, -1.4 + i * 0.47, 0.12, -1.05);
    if (l >= 2) { field(0, 2.1, 2.6, 1.6); for (const x of [-1.6, 1.6]) { const h = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.35, 8), new THREE.MeshStandardMaterial({ color: 0xe0c060, flatShading: true })); h.position.set(x, 0.17, -1.6); h.castShadow = true; g.add(h); } }
    if (l >= 3) { const barn = place(g, 'tower-square-base-color', 2.4, 0, 0.6, 0, 1.2); place(g, 'tower-square-top-roof', 2.4, 1.01 * 1.2, 0.6, 0, 1.2); barn.position.set(2.4, 0, 0.6); }
  } else if (b.id === 'mine') {
    place(g, 'rocks-large', 0, 0, -0.8, 0.3, 2.2); place(g, 'rocks-large', 1.2, 0, -0.4, 2, 1.4);
    box(0.7, 0.6, 0.2, 0x1a1410, -0.1, 0.3, 0.15); box(0.08, 0.75, 0.08, 0x6b4423, -0.5, 0.37, 0.22); box(0.08, 0.75, 0.08, 0x6b4423, 0.3, 0.37, 0.22); box(0.9, 0.08, 0.1, 0x6b4423, -0.1, 0.76, 0.22);
    if (l >= 2) { for (const x of [-0.3, 0.1]) box(0.04, 0.03, 2.2, 0x4a4e58, x, 0.02, 1.3); const cart = new THREE.Group(); cart.position.set(-0.1, 0, 1.5); g.add(cart); box(0.45, 0.22, 0.6, 0x6b4423, 0, 0.2, 0, cart); for (let k = 0; k < 4; k++) box(0.12, 0.12, 0.12, 0xe8b830, -0.1 + (k % 2) * 0.2, 0.34, -0.12 + Math.floor(k / 2) * 0.24, cart); }
    if (l >= 3) { box(0.08, 1.6, 0.08, 0x6b4423, 1.2, 0.8, 1.0); const arm = box(1.2, 0.07, 0.07, 0x6b4423, 0.8, 1.55, 1.0); for (let k = 0; k < 5; k++) box(0.14, 0.14, 0.14, k % 2 ? 0xe8b830 : 0x8d8a86, -1.3 + k * 0.18, 0.07, 1.2); }
  }
}
function tryBuild() {
  const k = W.king.position;
  const b = ECO.find(b => k.distanceTo(b.pos) < 2.6); if (!b) return false;
  const l = U(b.id); if (l >= 3) { flashMsg(b.name + ' en üst seviyede'); return true; }
  const cost = b.cost[l]; if (S.gold < cost) { flashMsg(`${b.name} için ${cost} altın gerekli`); return true; }
  S.gold -= cost; S.up[b.id] = l + 1; buildEco(b); netSfx('build'); sfx.coin();
  for (let i = 0; i < 3; i++) fx.dust(b.pos.clone().add(new THREE.Vector3(rand(-1, 1), 0.3, rand(-1, 1))), 10);
  banner(`${b.icon} ${b.name} ${l ? 'yükseltildi' : 'kuruldu'}!`, b.desc(l + 1));
  if (ECO.every(x => U(x.id) > 0)) unlock('city'); if (ECO.every(x => U(x.id) >= 3)) unlock('city3');
  updateHud(); saveGame(); return true;
}

// ---------------- Arayüz ----------------
function showOnly(id) { for (const o of ['menu', 'shop', 'over', 'pause', 'records', 'mp']) $(o).classList.toggle('show', o === id); $('hud').classList.toggle('dim', !!id && id !== 'pause'); }
let bannerT = 0;
function netSfx(n) {
  if (n === 'cheer') for (const v of villagers) v.cheer = 2.5;
  sfx[n](); NET.ev({ t: 'sfx', n });
}
function banner(title, sub = '', force) {
  if (NET.guest && !force) return;
  NET.ev({ t: 'ban', a: title, b: sub }); $('bTitle').textContent = title; $('bSub').textContent = sub; $('banner').classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => $('banner').classList.remove('show'), 2800); }
function updateHud() {
  $('wave').textContent = S.wave; $('gold').textContent = S.gold;
  $('left').textContent = S.queue.length + enemies.filter(e => e.alive).length;
  $('hpFill').style.width = (100 * S.hp / S.maxHp) + '%';
  $('hpText').textContent = `${Math.ceil(S.hp)} / ${S.maxHp}`;
  $('hpFill').classList.toggle('low', S.hp / S.maxHp < 0.3);
  $('oilCard').style.display = U('oil') ? '' : 'none';
  $('rainCard').style.display = U('rain') ? '' : 'none';
  for (const it of ITEMS) { const el = $(it.id + 'Card'); el.style.display = I(it.id) ? '' : 'none'; $(it.id + 'N').textContent = '×' + I(it.id); }
  $('hornTag').style.display = S.horn > 0 ? '' : 'none';
  $('armyCount').textContent = `${soldiers.filter(s => s.alive).length} / ${ARMY_MAX}`;
  $('trainQ').textContent = S.trainQ.length ? 'Eğitimde: ' + S.trainQ.map(k => SOLDIERS[k].name).join(', ') : 'Kışla boş';
  for (const b of document.querySelectorAll('[data-train]')) b.disabled = S.gold < SOLDIERS[b.dataset.train].cost || armySize() >= ARMY_MAX;
  updateExtraHud();
}
function updateExtraHud() {
  // can göstergesi: oyun sırasında hep görünür (kralsan kralın canı, değilsen kendi canın)
  const inGame = S.mode === 'play' || S.mode === 'shop', amKing = S.walk ? S.walkAsKing : meKing();
  $('kingHp').style.display = inGame ? '' : 'none';
  if (inGame) {
    const hp = amKing ? S.kingHp / S.kingMax : S.myHp / 100;
    $('kingHpFill').style.width = (100 * clamp(hp, 0, 1)) + '%';
    $('kingHpText').textContent = amKing ? `👑 Kral ${S.king} · ${Math.ceil(S.kingHp)}` : `${(ROLES[myRole()] || { icon: '🧍' }).icon} ${S.myName || S.king} · ${Math.ceil(S.myHp)}`;
  }
  // çok oyunculu: herkesin canı
  const party = $('party');
  if (NET.on && inGame) {
    const king = NET.roleOwner('kral');
    party.style.display = '';
    party.innerHTML = NET.players.map(p => {
      const isK = king && king.pid === p.pid, me = p.pid === NET.pid;
      const hp = isK ? S.kingHp / S.kingMax * 100 : me ? S.myHp : (OTHERS.get(p.pid) ? OTHERS.get(p.pid).hp ?? 100 : 100);
      const col = hp > 50 ? '#5ad04a' : hp > 25 ? '#f0b030' : '#ff4a35';
      return `<div class="pRow"><span>${p.role ? ROLES[p.role].icon : '🧍'} ${esc(p.name)}${me ? ' (sen)' : ''}</span><div class="pBar"><div style="width:${clamp(hp, 0, 100)}%;background:${col}"></div></div><b>${Math.ceil(hp)}</b></div>`;
    }).join('');
  } else party.style.display = 'none';
  const bo = S.boss && S.boss.alive ? S.boss : null;
  $('bossWrap').style.display = bo ? '' : 'none';
  if (bo) { $('bossName').textContent = '☠ ' + bo.name; $('bossFill').style.width = (100 * Math.max(0, bo.hp) / bo.maxHp) + '%'; }
  const m = S.mission;
  $('mission').style.display = m && S.mode === 'play' ? '' : 'none';
  if (m) { $('mission').textContent = (m.done ? '✔ ' : '🎯 ') + m.label + (m.done ? '' : missionProgress()) + ` · ${m.reward}🪙`; $('mission').classList.toggle('done', !!m.done); }
  const half = DAY_LEN / 2, left = S.clock < half ? half - S.clock : DAY_LEN - S.clock, mm = Math.floor(left / 60), ss = String(Math.floor(left % 60)).padStart(2, '0');
  const ph = S.clock < half ? (S.clock < DAY_LEN * 0.03 ? '🌅 Şafak' : S.tod === 'dusk' ? '🌇 Akşam' : '☀ Gündüz') : '🌙 Gece';
  $('todTag').textContent = `${ph} · ${S.clock < half ? 'geceye' : 'sabaha'} ${mm}:${ss}` + (S.raining ? ' · 🌧 Yağmur (ateş zayıf)' : '');
}
function updateWeaponHud() {
  const st = stats();
  $('bBar').style.width = (100 * (1 - S.bReload / st.bRel)) + '%';
  $('cBar').style.width = (100 * (1 - S.cReload / st.cRel)) + '%';
  $('bCard').classList.toggle('ready', S.bReload <= 0); $('cCard').classList.toggle('ready', S.cReload <= 0);
  $('rBar').style.width = (100 * (1 - S.rainCd / (20 - 3 * Math.max(0, U('rain') - 1)))) + '%'; $('rainCard').classList.toggle('ready', S.rainCd <= 0);
  $('trainBar').style.width = S.trainQ.length ? (100 * S.trainT / SOLDIERS[S.trainQ[0]].time) + '%' : '0%';
  if (U('oil')) { $('oBar').style.width = (100 * (1 - S.oilCd / st.oilCd)) + '%'; $('oilCard').classList.toggle('ready', S.oilCd <= 0); }
}
function openShop() {
  S.mode = 'shop'; if (!S.walk && !$('mp').classList.contains('show')) showOnly('shop'); renderShop(); saveGame();
  S.raining = false; ambience.rain = 0; // yağmur dinmiş; saat işlemeye devam eder
}
// ---------------- Kayıt ----------------
const SAVE_KEY = 'kale_save_v1', SERVER_KEY = 'kale_server_v1';
// çok oyunculuda oda sahibinin sunucu ilerlemesi ayrı tutulur (kaybedince o dalgadan devam edilir)
const skey = () => NET.host ? srvKey(CUR_SRV) : SAVE_KEY;
function saveGame() {
  if (NET.guest) return;
  const data = { wave: S.wave, gold: S.gold, hp: S.hp, maxHp: S.maxHp, kills: S.kills, score: S.score, up: S.up,
    items: S.items, clock: S.clock, army: soldiers.filter(s => s.alive).map(s => s.kind).concat(S.trainQ) };
  localStorage.setItem(skey(), JSON.stringify(data));
}
function readSave(k = skey()) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }
function loadGame() {
  const d = readSave(); if (!d) return false;
  resetGame();
  Object.assign(S, { wave: d.wave, gold: d.gold, hp: Math.max(1, d.hp), maxHp: d.maxHp, kills: d.kills, score: d.score, up: d.up || {}, items: d.items || {}, clock: d.clock ?? 40 });
  env.setClock(S.clock / DAY_LEN, false, true);
  rebuildTurrets(); ECO.forEach(buildEco);
  for (const k of d.army || []) { spawnSoldier(k); const so = soldiers[soldiers.length - 1]; so.path = []; so.pos.copy(rallyPoint(soldiers.length - 1)); }
  updateHud(); openShop(); return true;
}
function refreshMenu() {
  const d = readSave();
  $('continueBtn').style.display = d ? '' : 'none';
  if (d) $('continueBtn').textContent = `Devam Et (${d.wave + 1}. dalga)`;
  $('menuBest').textContent = S.best;
}
function applyKing() {
  const raw = ($('kingName').value || '').trim().slice(0, 16);
  S.king = raw || 'Arslan';
  localStorage.setItem('kale_king', S.king);
  const ch = S.king[0].toLocaleUpperCase('tr-TR');
  setKingLetter(ch);
  W.kingLabel.userData.set('Kral ' + S.king);
  $('kingChip').textContent = '👑 Kral ' + S.king;
}
function renderArmyShop() {
  const box = $('shopArmy'); box.innerHTML = '';
  for (const [k, D] of Object.entries(SOLDIERS)) {
    const b = document.createElement('button'); b.className = 'card small';
    b.disabled = S.gold < D.cost || armySize() >= ARMY_MAX;
    b.innerHTML = `<div class="cName">${D.key} · ${D.name}</div><div class="cDesc">${D.desc} · ${D.time} sn</div><div class="cCost">🪙 ${D.cost}</div>`;
    b.onclick = () => { act('train', { k }); saveGame(); };
    box.appendChild(b);
  }
  $('shopArmyCount').textContent = `${armySize()} / ${ARMY_MAX}`;
}
function renderShop() {
  $('shopGold').textContent = S.gold;
  $('nextBtn').disabled = NET.guest; $('nextBtn').innerHTML = NET.guest ? 'Oda sahibi sonraki dalgayı başlatacak…' : `<span id="shopWave">${S.wave + 1}</span>. Dalgayı Başlat ⚔️`;
  $('shopHp').textContent = `${Math.ceil(S.hp)} / ${S.maxHp}`;
  for (const b of document.querySelectorAll('[data-tab]')) b.classList.toggle('on', b.dataset.tab === S.shopTab);
  const list = $('shopList'); list.innerHTML = '';
  $('shopArmyRow').style.display = S.shopTab === 'ordu' ? '' : 'none';
  if (S.shopTab === 'ordu') { renderArmyShop(); }
  const repairCost = 25 + 4 * S.wave;
  const card = (name, desc, lvl, max, cost, can, order) => {
    const d = document.createElement('button'); d.className = 'card';
    const maxed = max && lvl >= max;
    d.disabled = maxed || !can || S.gold < cost;
    d.innerHTML = `<div class="cName">${name}</div><div class="cDesc">${desc}</div>` +
      (max ? `<div class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>` : '<div class="pips"></div>') +
      `<div class="cCost">${maxed ? 'EN ÜST SEVİYE' : '🪙 ' + cost}</div>`;
    d.onclick = () => buy(order);
    list.appendChild(d);
  };
  const upCard = u => card(u.name, u.desc, U(u.id), u.max, u.cost(U(u.id)), true, { b: 'up', id: u.id });
  if (S.shopTab === 'savunma') {
    card('Onarım', 'Surları 30 dayanıklılık onar', 0, 0, repairCost, S.hp < S.maxHp, { b: 'repair' });
    UPGRADES.forEach(upCard);
  } else if (S.shopTab === 'ordu') {
    EQUIP.forEach(upCard);
  } else if (S.shopTab === 'sehir') {
    const tot = ECO.reduce((a, b) => a + (U(b.id) ? b.inc(U(b.id)) : 0), 0);
    const info = document.createElement('div'); info.className = 'cityInfo';
    info.innerHTML = `Şehir binaları her dalga sonunda gelir getirir: şu an <b>${tot} 🪙 / dalga</b>.<br>Kurmak ya da yükseltmek için <b>kral olarak (K)</b> arsaya yürü ve <b>E</b>'ye bas.`;
    list.appendChild(info);
    for (const b of ECO) {
      const l = U(b.id), d = document.createElement('button'); d.className = 'card';
      d.onclick = () => { S.shopTab = 'sehir'; toggleWalk(); };
      d.innerHTML = `<div class="cName">${b.icon} ${b.name}</div><div class="cDesc">${l ? b.desc(l) : 'Henüz kurulmadı'}${l < 3 ? '<br>Sonraki: ' + b.desc(l + 1) : ''}</div><div class="pips">${[0, 1, 2].map(i => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</div><div class="cCost">${l >= 3 ? 'EN ÜST SEVİYE' : '🚶 Kral ile git · 🪙 ' + b.cost[l]}</div>`;
      list.appendChild(d);
    }
  } else {
    GEAR.forEach(upCard);
    for (const it of ITEMS) {
      const d = document.createElement('button'); d.className = 'card';
      const have = I(it.id), full = have >= it.max;
      d.disabled = full || S.gold < it.cost;
      d.innerHTML = `<div class="cName">${it.icon} ${it.name}</div><div class="cDesc">${it.desc}</div><div class="pips">${Array.from({ length: it.max }, (_, i) => `<i class="${i < have ? 'on' : ''}"></i>`).join('')}</div><div class="cCost">${full ? 'ÇANTA DOLU' : '🪙 ' + it.cost + ' · elde ' + have}</div>`;
      d.onclick = () => buy({ b: 'item', id: it.id });
      list.appendChild(d);
    }
  }
}
// Satın alma: çok oyunculuda oda sahibine iletilir, altın ortaktır
function buy(o) {
  if (NET.guest) { NET.send({ t: 'buy', o }); sfx.click(); return; }
  if (applyBuy(o)) { sfx.coin(); if (S.mode === 'shop') renderShop(); updateHud(); saveGame(); }
}
function applyBuy(o) {
  if (o.b === 'repair') {
    const cost = 25 + 4 * S.wave; if (S.hp >= S.maxHp || S.gold < cost) return false;
    S.gold -= cost; S.hp = Math.min(S.maxHp, S.hp + 30); return true;
  }
  if (o.b === 'item') {
    const it = ITEMS.find(x => x.id === o.id); if (!it || S.gold < it.cost || I(it.id) >= it.max) return false;
    S.gold -= it.cost; S.items[it.id] = I(it.id) + 1; return true;
  }
  if (o.b === 'up') {
    const u = [...UPGRADES, ...EQUIP, ...GEAR].find(x => x.id === o.id); if (!u) return false;
    const l = U(u.id), cost = u.cost(l); if (l >= u.max || S.gold < cost) return false;
    S.gold -= cost; S.up[u.id] = l + 1;
    if (u.id === 'wall') { S.maxHp += 25; S.hp += 25; }
    if (u.id === 'turret') rebuildTurrets();
    if (u.id === 'armor') for (const so of soldiers) if (so.alive) { const m = so.D.hp * (1 + 0.35 * U('armor')); so.hp += m - so.maxHp; so.maxHp = m; }
    return true;
  }
  return false;
}
for (const b of document.querySelectorAll('[data-tab]')) b.onclick = () => { S.shopTab = b.dataset.tab; sfx.click(); renderShop(); };
function gameOver(reason) {
  const kingDied = reason === 'king';
  exitWalk(); recordScore();
  S.mode = 'over'; S.overReason = reason || ''; sfx.bad();
  for (let i = 0; i < 6; i++) setTimeout(() => { fx.dust(new THREE.Vector3(rand(-4, 4), 1, 0.5), 20); fx.debris(new THREE.Vector3(rand(-4, 4), 1.2, 0.4), 16, [0xd9b48a, 0xc49a70]); sfx.crash(0.6); }, i * 180);
  if (S.wave - 1 > S.best) { S.best = S.wave - 1; localStorage.setItem('kale_best', S.best); }
  $('overTitle').textContent = kingDied ? 'Kral Düştü!' : 'Kale Düştü!';
  $('overSub').textContent = kingDied ? `Kral ${S.king} savaş meydanında can verdi. Ordu dağıldı.` : `Kral ${S.king}'in surları yıkıldı, düşman avluya girdi.`;
  const sv = !NET.guest && readSave(); $('retryBtn').style.display = sv ? '' : 'none'; if (sv) $('retryBtn').textContent = `${sv.wave + 1}. dalgadan devam`;
  $('againBtn').style.display = NET.guest ? 'none' : ''; $('overMenuBtn').textContent = NET.on ? 'Odadan Ayrıl' : 'Ana Menü';
  $('overWait').style.display = NET.guest ? '' : 'none';
  $('oWave').textContent = S.wave; $('oKills').textContent = S.kills; $('oScore').textContent = S.score; $('oBest').textContent = S.best;
  setTimeout(() => showOnly('over'), 1400);
}
function resetGame() {
  if (W) exitWalk();
  for (const e of enemies) scene.remove(e.obj); enemies.length = 0;
  for (const p of projectiles) scene.remove(p.mesh); projectiles.length = 0;
  for (const t of turrets) scene.remove(t.m); turrets.length = 0;
  for (const so of soldiers) scene.remove(so.f); soldiers.length = 0;
  for (const tr of traps) scene.remove(tr.mesh); traps.length = 0;
  for (const p of projectiles) scene.remove(p.mesh); projectiles.length = 0;
  if (NET.host) NET.gid++;
 Object.assign(S, { kingHp: 100, boss: null, mission: null, tod: 'day', clock: 40, raining: false, speechCd: 0, trainQ: [], trainT: 0, items: {}, rainCd: 0, horn: 0, timers: [],  wave: 0, gold: 60, hp: 100, maxHp: 100, kills: 0, score: 0, up: {}, queue: [], waveActive: false, bReload: 0, cReload: 0, oilCd: 0 });
  if (env) { env.setClock(S.clock / DAY_LEN, false, true); ambience.night = 0; ambience.rain = 0; }
  if (W) ECO.forEach(buildEco);
  updateHud();
}

// ---------------- Girdi ----------------
const mouse = new THREE.Vector2(0, -0.2), ray = new THREE.Raycaster(), groundPlane = new THREE.Plane(UP, 0);
addEventListener('mousemove', e => {
  mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  if (S.rDrag && S.walk) { KC.yaw -= e.movementX * 0.0085; KC.pitch = clamp(KC.pitch + e.movementY * 0.0075, -0.25, 1.35); }
});
// ---- Eylemler: tek oyunculuda doğrudan, çok oyunculuda rol kontrolüyle ----
const ACT_ROLE = { bal: 'komutan', oil: 'komutan', cat: 'topcu', rain: 'topcu', barrel: 'topcu', trap: 'topcu', horn: 'topcu', katk: 'kral', speech: 'kral', build: 'kral' };
function canPid(a, pid) {
  const r = ACT_ROLE[a]; if (!r || !NET.on) return true;
  const o = NET.roleOwner(r);
  return o ? o.pid === pid : pid === 0;
}
const can = a => canPid(a, NET.pid);
function roleMsg(a) {
  const r = ACT_ROLE[a], o = NET.roleOwner(r);
  return o ? `${ROLES[r].icon} ${ROLES[r].name} işi — ${o.name} yapıyor` : `${ROLES[r].icon} ${ROLES[r].name} boşta — bu rolü oda sahibi yönetiyor`;
}
function act(a, ex = {}) {
  if (!can(a)) { if (!ex.quiet) flashMsg(roleMsg(a)); return; }
  if (NET.guest) {
    const st = stats();
    if (a === 'bal') { if (S.bReload > 0 || !S.aimValid) return; S.bReload = st.bRel; }
    if (a === 'cat') { if (S.cReload > 0 || !S.aimValid) return; S.cReload = st.cRel; }
    if (a === 'oil') { if (!U('oil') || S.oilCd > 0) return; S.oilCd = st.oilCd; }
    if (a === 'katk') { if (S.kingCd > 0) return; S.kingCd = 0.55; S.kingSwing = 0.35; sfx.swing(); }
    NET.send({ t: 'act', a, aim: [r2(S.aim.x), r2(S.aim.z)], v: S.aimValid, k: ex.k });
    return;
  }
  runAct(a, ex.k);
}
function runAct(a, k) {
  const play = S.mode === 'play';
  if (a === 'bal' && play) fireBallista();
  else if (a === 'cat' && play) fireCatapult();
  else if (a === 'oil' && play) fireOil();
  else if (a === 'rain' && play) fireRain();
  else if ((a === 'barrel' || a === 'trap' || a === 'horn') && play) useItem(a);
  else if (a === 'train' && SOLDIERS[k]) train(k);
  else if (a === 'katk' && play && kingOut()) kingAttack();
  else if (a === 'speech' && play) speech();
  else if (a === 'build' && kingOut()) tryBuild();
  else if (a === 'patk' && play && Array.isArray(k)) playerAttack(+k[0], +k[1], +k[2]);
}
// birincil / ikincil atış role göre
const primary = q => act(can('bal') || !can('cat') ? 'bal' : 'cat', { quiet: q });
const secondary = q => act(can('cat') || !can('bal') ? 'cat' : 'bal', { quiet: q });
function toggleWalk() {
  if (S.walk) { exitWalk(); return; }
  enterWalk();
}

renderer.domElement.addEventListener('mousedown', e => {
  audioInit();
  if (S.walk && e.button === 2) { S.rDrag = true; try { renderer.domElement.requestPointerLock && renderer.domElement.requestPointerLock(); } catch (er) {} return; }
  if (S.walk && e.button === 0 && S.mode === 'play') { if (S.walkAsKing) act('katk'); else if (MY.obj && !(S.pSwing > 0)) { S.pSwing = 0.5; act('patk', { k: [r2(MY.obj.position.x), r2(MY.obj.position.z), r2(MY.obj.rotation.y)] }); } return; }
  if (S.mode !== 'play' || S.walk) return;
  if (e.button === 0) { S.mouseL = true; primary(); }
  if (e.button === 2) { S.mouseR = true; secondary(); }
});
addEventListener('mouseup', e => { if (e.button === 0) S.mouseL = false; if (e.button === 2) { S.mouseR = false; if (S.rDrag && document.pointerLockElement) document.exitPointerLock(); S.rDrag = false; } });
addEventListener('contextmenu', e => e.preventDefault());
renderer.domElement.addEventListener('wheel', e => { if (S.walk) { KC.dist = clamp(KC.dist + Math.sign(e.deltaY) * 0.4, 1.2, 7); return; } S.camDist = clamp(S.camDist + Math.sign(e.deltaY) * 0.5, 3, 7.5); }, { passive: true });
const keys = {};
addEventListener('keydown', e => {
  if (document.activeElement && document.activeElement.tagName === 'INPUT') { if (e.code === 'Enter' && document.activeElement.id === 'mpCode') $('mpJoin').click(); return; }
  keys[e.code] = true;
  if (e.code === 'KeyQ' && S.mode === 'play') act('oil');
  if (S.mode === 'play' && !S.walk) {
    if (e.code === 'KeyR') act('rain');
    if (e.code === 'KeyB') act('barrel');
    if (e.code === 'KeyG') act('trap');
    if (e.code === 'KeyH') act('horn');
  }
  if (e.code === 'Space' && S.mode === 'play' && !S.walk) { primary(); e.preventDefault(); }
  if (e.code === 'KeyF' && S.mode === 'play' && !S.walk) act('cat');
  if (e.code === 'Enter' && S.walk && S.mode === 'shop') return;
  if (e.code === 'KeyM') { setMuted(!muted); $('muteBtn').textContent = muted ? '🔇' : '🔊'; }
  if ((e.code === 'KeyP' || e.code === 'Escape') && NET.on && NET.started) { $('mp').classList.contains('show') ? closeMpPanel() : openMpPanel(); return; }
  if ((e.code === 'KeyP' || e.code === 'Escape') && (S.mode === 'play' || S.mode === 'paused')) togglePause();
  if (e.code === 'Enter' && S.mode === 'shop' && !NET.guest) $('nextBtn').click();
  if ((S.mode === 'play' || S.mode === 'shop') && ['Digit1', 'Digit2', 'Digit3'].includes(e.code)) act('train', { k: ['piyade', 'okcu', 'sovalye'][+e.code.slice(5) - 1] });
  if (e.code === 'KeyC' && S.mode === 'play' && !S.walk) S.view = (S.view + 1) % 2;
  if (e.code === 'KeyK' && (S.mode === 'play' || S.mode === 'shop')) toggleWalk();
  if (e.code === 'KeyC' && S.walk) toggleTailor();
  if (e.code === 'KeyE' && S.walk && S.walkAsKing) {
    if (ECO.some(b => W.king.position.distanceTo(b.pos) < 2.6)) act('build');
    else if (W.king.position.distanceTo(new THREE.Vector3(0, 0, -6.9)) < 1.1) exitWalk();
  }
  if (e.code === 'KeyV' && S.mode === 'play') act('speech');
  if (e.code === 'KeyN') { setMusicVolume(musicVolume() > 0 ? 0 : 0.5); flashMsg(musicVolume() > 0 ? '🎵 Müzik açık' : '🎵 Müzik kapalı'); }
  if (e.code === 'KeyT' && S.mode === 'play' && !NET.on) { S.speed = S.speed === 1 ? 2 : 1; $('speedTag').style.display = S.speed > 1 ? '' : 'none'; }
});
addEventListener('keyup', e => { keys[e.code] = false; });
function togglePause() { if (S.mode === 'play') { S.mode = 'paused'; showOnly('pause'); } else { S.mode = 'play'; showOnly(null); } }

$('playBtn').onclick = () => {
  audioInit(); sfx.click();
  if (readSave() && !confirmNew()) return;
  localStorage.removeItem(SAVE_KEY); applyKing(); resetGame(); startWave();
};
function confirmNew() { const b = $('playBtn'); if (b.dataset.sure) { delete b.dataset.sure; b.textContent = 'Yeni Oyun'; return true; } b.dataset.sure = 1; b.textContent = 'Kayıt silinecek — emin misin?'; setTimeout(() => { delete b.dataset.sure; b.textContent = 'Yeni Oyun'; }, 3000); return false; }
$('continueBtn').onclick = () => { audioInit(); sfx.click(); applyKing(); loadGame(); };
$('retryBtn').onclick = () => { sfx.click(); loadGame(); };
$('nextBtn').onclick = () => { sfx.click(); startWave(); };
$('walkBtn').onclick = () => toggleWalk();
$('recordsBtn').onclick = () => { audioInit(); sfx.click(); openRecords(); };
$('recordsClose').onclick = () => { sfx.click(); showOnly('menu'); };
$('walkHudBtn').onclick = () => toggleWalk();
$('againBtn').onclick = () => { sfx.click(); if (!NET.guest) localStorage.removeItem(skey()); resetGame(); startWave(); };
$('resumeBtn').onclick = () => togglePause();
$('quitBtn').onclick = () => { resetGame(); S.mode = 'menu'; showOnly('menu'); refreshMenu(); };
$('overMenuBtn').onclick = () => { if (NET.on) { leaveMp(); return; } resetGame(); S.mode = 'menu'; showOnly('menu'); refreshMenu(); };
for (const b of document.querySelectorAll('[data-train]')) b.onclick = () => act('train', { k: b.dataset.train });
$('qualBtn').onclick = () => {
  const order = ['auto', '2', '1', '0'], i = order.indexOf(Q.mode);
  Q.mode = order[(i + 1) % order.length]; localStorage.setItem('kale_q2', Q.mode);
  if (Q.mode === 'auto') { Q.tier = 1; Q.ultraFail = false; Q.cool = 3; } else Q.tier = +Q.mode;
  applyQuality(); flashMsg('Grafik: ' + (Q.mode === 'auto' ? '🤖 Otomatik' : QN[Q.tier]));
};
$('muteBtn').onclick = () => { setMuted(!muted); $('muteBtn').textContent = muted ? '🔇' : '🔊'; };

// ---------------- Çok oyunculu ----------------
const MP = { sendT: 0, aimT: 0, kingT: 0, lastShop: '', aims: new Map(), hudT: 0 };
function snapshot() {
  const kst = KW() ? kingState() : S.remoteKing ? { w: 1, x: RK.x, z: RK.z, ry: RK.ry, mv: RK.mv, sw: RK.sw, run: RK.run, wv: RK.wv } : { w: 0 };
  const aims = [];
  if (!S.walk && S.mode === 'play') aims.push([0, r2(S.aim.x), r2(S.aim.z)]);
  for (const p of NET.players) if (p.pid && p.aim) aims.push([p.pid, p.aim[0], p.aim[1]]);
  return {
    t: 's',
    S: { gid: NET.gid, mode: S.mode, reason: S.overReason || '', wave: S.wave, gold: S.gold, hp: r2(S.hp), maxHp: S.maxHp, kills: S.kills, score: S.score, up: S.up, items: S.items,
      wa: S.waveActive, ql: S.queue.length, tod: S.tod, clk: r2(S.clock), rain: S.raining, horn: r2(S.horn), bR: r2(S.bReload), cR: r2(S.cReload), oil: r2(S.oilCd), rCd: r2(S.rainCd),
      tq: S.trainQ, tT: r2(S.trainT), kHp: r2(S.kingHp), mis: S.mission, ws: S.ws, spCd: r2(S.speechCd), king: S.king },
    e: enemies.map(e => [e.id, e.type, r2(e.pos.x), r2(e.pos.y), r2(e.pos.z), r2(e.obj.rotation.y), Math.round(e.hp), Math.round(e.maxHp), e.alive ? 1 : 0, e.state === 'attack' ? 1 : 0, e.atkFlag ? 1 : 0, e.burn > 0 ? 1 : 0]),
    so: soldiers.map(o => [o.id, o.kind, r2(o.pos.x), r2(o.pos.z), r2(o.f.rotation.y), Math.round(o.hp), Math.round(o.maxHp), o.alive ? 1 : 0, o.mv ? 1 : 0, o.atk ? 1 : 0]),
    tr: traps.map(t => [t.id, r2(t.pos.x), r2(t.pos.z)]),
    k: kst, a: aims, av: avList(),
  };
}
function netTick(dt) {
  if (NET.host && NET.started) {
    MP.sendT -= dt;
    if (MP.sendT <= 0 && NET.conns.size) { MP.sendT = 0.1; NET.flush(); NET.broadcast(snapshot()); }
    else NET.flush();
  }
  if (NET.guest) {
    MP.aimT -= dt; MP.kingT -= dt;
    if (MP.aimT <= 0 && S.mode === 'play' && !S.walk) { MP.aimT = 0.1; NET.send({ t: 'aim', x: r2(S.aim.x), z: r2(S.aim.z) }); }
    if (MP.kingT <= 0 && S.walk) { MP.kingT = 0.066; NET.send(S.walkAsKing ? { t: 'king', ...kingState() } : { t: 'av', ...myAvState() }); }
  }
  if (NET.host) syncOthers(avList());
  updateAimMarks();
}
// diğer oyuncuların nişan halkaları
function updateAimMarks() {
  for (const [pid, m] of MP.aims) {
    m.visible = S.mode === 'play' && !!m.userData.on; m.userData.on = false;
    if (m.userData.to) m.position.lerp(m.userData.to, 0.25);
  }
}
function setAimMark(pid, x, z) {
  if (pid === NET.pid) return;
  let m = MP.aims.get(pid);
  if (!m) {
    const g = new THREE.RingGeometry(0.32, 0.44, 32); g.rotateX(-Math.PI / 2);
    m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: P_COLORS[pid % 4], transparent: true, opacity: 0.85, depthWrite: false }));
    m.renderOrder = 5; m.position.set(x, 0.07, z); scene.add(m); MP.aims.set(pid, m);
  }
  m.userData.to = new THREE.Vector3(x, 0.07, z); m.userData.on = true; m.userData.seen = S.time;
}

// ---- Oda sahibi ----
// ---------------- Kalıcı sunucu + arkadaş listesi ----------------
const MAX_PLAYERS = 8;
const rndCode = (n, L = 'ABCDEFGHJKLMNPRSTUVYZ') => Array.from({ length: n }, () => L[Math.floor(Math.random() * L.length)]).join('');
const MY_UID = localStorage.getItem('kale_uid') || (() => { const u = rndCode(6, 'ABCDEFGHJKLMNPRSTUVYZ23456789'); localStorage.setItem('kale_uid', u); return u; })();
const SRV_CODE = localStorage.getItem('kale_srv') || (() => { const c = rndCode(4); localStorage.setItem('kale_srv', c); return c; })();
// Birden çok isimli sunucu: her birinin kendi kodu ve kendi kaydı var
const esc = t => String(t ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SRVS = JSON.parse(localStorage.getItem('kale_srvs') || '[]');
if (!SRVS.length) SRVS.push({ code: SRV_CODE, name: 'Benim Sunucum' });
const saveSrvs = () => localStorage.setItem('kale_srvs', JSON.stringify(SRVS));
const srvKey = sv => sv ? (sv.code === SRV_CODE ? SERVER_KEY : SERVER_KEY + '_' + sv.code) : SERVER_KEY; // ilk sunucu eski kaydı kullanır
let CUR_SRV = SRVS[0];
function renderServers() {
  $('srvRows').innerHTML = SRVS.map((sv, i) => { const d = readSave(srvKey(sv)); return `<div class="srvRow"><b>${esc(sv.name)}</b> <small>kod ${sv.code}${d ? ' · ' + (d.wave + 1) + '. dalga' : ''}</small>
    <span><button class="ghost" data-sopen="${i}">▶ Aç</button> <button class="ghost" data-sren="${i}" title="Yeniden adlandır">✏</button>${SRVS.length > 1 ? ` <button class="ghost" data-sdel="${i}" title="Sil">🗑</button>` : ''}</span></div>`; }).join('');
  for (const b of document.querySelectorAll('[data-sopen]')) b.onclick = () => openServer(SRVS[+b.dataset.sopen]);
  for (const b of document.querySelectorAll('[data-sren]')) b.onclick = () => { const sv = SRVS[+b.dataset.sren]; $('srvName').value = sv.name; $('srvName').focus(); MP.renaming = sv; $('srvAdd').textContent = '✔ Adı kaydet'; };
  for (const b of document.querySelectorAll('[data-sdel]')) b.onclick = () => { const i = +b.dataset.sdel, sv = SRVS[i]; if (MP.delAsk !== sv) { MP.delAsk = sv; mpStatus(`"${sv.name}" silinsin mi? Silmek için 🗑 tuşuna tekrar bas (kaydı da silinir).`, true); return; } localStorage.removeItem(srvKey(sv)); SRVS.splice(i, 1); saveSrvs(); MP.delAsk = null; mpStatus('Sunucu silindi'); renderServers(); };
}
function openServer(sv) {
  sfx.click(); applyKing(); S.myName = S.king; CUR_SRV = sv;
  mpStatus(`"${sv.name}" açılıyor…`); hostRoom(hostHandlers(), sv.code);
}
const FR = { only: localStorage.getItem('kale_fonly') === '1', list: JSON.parse(localStorage.getItem('kale_friends') || '[]') };
const saveFriends = () => { localStorage.setItem('kale_friends', JSON.stringify(FR.list)); localStorage.setItem('kale_fonly', FR.only ? '1' : '0'); };
function addFriend(uid, name) { uid = String(uid || '').trim().toUpperCase(); if (!/^[A-Z0-9]{6}$/.test(uid) || FR.list.some(f => f.uid === uid)) return false; FR.list.push({ uid, name: name || uid }); saveFriends(); return true; }
const joinedList = () => JSON.parse(localStorage.getItem('kale_servers') || '[]').map(x => typeof x === 'string' ? { code: x, name: '' } : x);
function rememberServer(code, name) { const L = joinedList(), old = L.find(x => x.code === code); const nm = name || (old && old.name) || ''; const R = L.filter(x => x.code !== code); R.unshift({ code, name: String(nm).slice(0, 24) }); localStorage.setItem('kale_servers', JSON.stringify(R.slice(0, 8))); }
function renderFriends() {
  $('myUid').textContent = MY_UID; $('fOnly').checked = FR.only; renderServers();
  $('fList').innerHTML = FR.list.length ? FR.list.map((f, i) => `<span class="mpP">${esc(f.name)} <small>${esc(f.uid)}</small> <a data-fdel="${i}" style="cursor:pointer">✖</a></span>`).join('') : '<span class="sub" style="margin:0">Henüz arkadaş yok</span>';
  for (const a of document.querySelectorAll('[data-fdel]')) a.onclick = () => { FR.list.splice(+a.dataset.fdel, 1); saveFriends(); renderFriends(); };
  const L = joinedList();
  $('srvList').innerHTML = L.map(x => `<button class="ghost" data-srv="${esc(x.code)}">↪ ${x.name ? esc(x.name) + ' · ' : ''}${esc(x.code)}</button>`).join('');
  for (const b of document.querySelectorAll('[data-srv]')) b.onclick = () => { $('mpCode').value = b.dataset.srv; $('mpJoin').click(); };
}
function hostHandlers() {
  return {
    open(code) {
      NET.players = [{ pid: 0, name: S.king, role: 'komutan' }];
      MP.next = 1; renderMp(); mpStatus('Oda hazır. Kodu arkadaşlarına gönder.');
      if (location.hash.includes('mphost')) console.log('MP host open ' + code);
    },
    join(conn) {
      if (NET.players.length >= MAX_PLAYERS) { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); return; }
      const pid = MP.next++;
      NET.conns.set(pid, conn); conn.pid = pid;
      const free = ['kral', 'topcu', 'komutan'].find(r => !NET.roleOwner(r)) || null;
      NET.players.push({ pid, name: 'Oyuncu ' + (pid + 1), role: free });
      conn.send({ t: 'welcome', pid });
      lobbyBroadcast();
      sfx.coin(0.5);
    },
    data(conn, m) { if (NET.host) hostMsg(conn, m); },
    close(conn) {
      if (!NET.host || !NET.conns.has(conn.pid)) return;
      const p = NET.players.find(x => x.pid === conn.pid);
      NET.conns.delete(conn.pid); NET.players = NET.players.filter(x => x.pid !== conn.pid);
      if (p && p.role === 'kral') setRemoteKing({ w: 0 });
      const ring = MP.aims.get(conn.pid); if (ring) { scene.remove(ring); MP.aims.delete(conn.pid); }
      if (p) flashMsg(p.name + ' oyundan ayrıldı');
      lobbyBroadcast();
    },
    error(t) { mpStatus(t, true); },
  };
}
function lobbyBroadcast() {
  NET.broadcast({ t: 'lobby', players: NET.players.map(({ pid, name, role }) => ({ pid, name, role })), code: NET.code, started: NET.started, king: S.king, sname: CUR_SRV && CUR_SRV.name });
  renderMp(); updateMpChip();
}
function hostMsg(conn, m) {
  const p = NET.players.find(x => x.pid === conn.pid); if (!p) return;
  if (m.t === 'hello') {
    p.name = String(m.name || '').slice(0, 16) || p.name; p.uid = String(m.uid || '').slice(0, 8);
    // sadece arkadaşlar modu: listede olmayan cihaz giremez
    if (FR.only && !FR.list.some(f => f.uid === p.uid)) { conn.send({ t: 'deny' }); flashMsg(`${p.name} kapıda bekletildi (arkadaş listende yok)`); setTimeout(() => conn.close(), 300); return; }
    lobbyBroadcast(); flashMsg(`${p.name} sunucuya katıldı`);
    if (NET.started) conn.send({ t: 'lobby', players: NET.players, started: true }); // oyun sürerken de girilebilir
  }
  else if (m.t === 'role') { setRole(p, m.r); }
  else if (m.t === 'aim') { p.aim = [m.x, m.z]; }
  else if (m.t === 'king') { if (p.role === 'kral') setRemoteKing(m); }
  else if (m.t === 'av') { p.av = m.w && p.role !== 'kral' ? m : null; }
  else if (m.t === 'act') {
    if (!canPid(m.a, p.pid)) return;
    MP.acts = (MP.acts || 0) + 1;
    const aim = S.aim.clone(), valid = S.aimValid;
    if (m.aim) { S.aim.set(m.aim[0], 0, m.aim[1]); S.aimValid = !!m.v; }
    NET.replyTo = conn;
    try { runAct(m.a, m.k); } finally { NET.replyTo = null; S.aim.copy(aim); S.aimValid = valid; }
  } else if (m.t === 'buy') {
    if (applyBuy(m.o)) { sfx.coin(0.6); if (S.mode === 'shop') renderShop(); updateHud(); }
  }
}
function setRole(p, r) {
  if (r && !ROLES[r]) return;
  if (r && NET.roleOwner(r) && NET.roleOwner(r) !== p) return;
  const was = p.role; p.role = r || null;
  if (was === 'kral' && p.pid !== 0) setRemoteKing({ w: 0 });
  if (p.pid === 0 && S.walk && S.walkAsKing !== meKing()) exitWalk();
  p.av = null;
  lobbyBroadcast();
}

// ---- Katılan oyuncu ----
function guestHandlers() {
  return {
    open() { NET.send({ t: 'hello', name: S.myName, uid: MY_UID }); mpStatus('Odaya bağlandın!'); rememberServer(NET.code); renderMp(); },
    data(m) { guestMsg(m); },
    close() { const was = NET.started, cl = MP.srvClosed; MP.srvClosed = false; leaveMp(); if (cl) { openMpPanel(); mpStatus('🔴 Sunucu sahibi sunucuyu kapattı. Açılınca aynı kodla tekrar katılabilirsin.', true); } else banner('Bağlantı koptu', was ? 'Oda sahibi oyundan ayrıldı' : 'Oda kapandı', true); },
    error(t) { mpStatus(t, true); renderMp(); },
  };
}
function guestMsg(m) {
  if (m.t === 'welcome') { NET.pid = m.pid; }
  else if (m.t === 'closed') { MP.srvClosed = true; }
  else if (m.t === 'full') { mpStatus('Sunucu dolu (en fazla ' + MAX_PLAYERS + ' kişi)', true); }
  else if (m.t === 'deny') { mpStatus('Bu sunucuya yalnızca sahibinin arkadaşları girebilir. Arkadaş kodunu ona gönder: ' + MY_UID, true); }
  else if (m.t === 'lobby') {
    NET.players = m.players; NET.started = m.started;
    if (m.sname && m.sname !== NET.sname) { NET.sname = String(m.sname).slice(0, 24); rememberServer(NET.code, NET.sname); }
    if (S.walk && S.walkAsKing !== meKing()) exitWalk();
    setKingName(m.king); renderMp(); updateMpChip();
  }
  else if (m.t === 's') applySnap(m);
  else if (m.t === 'ev') for (const e of m.l) guestEvent(e);
  else if (m.t === 'msg') flashMsg(m.s);
}
function guestEvent(e) {
  if (e.t === 'pj') {
    const pos = new THREE.Vector3(...e.p), vel = new THREE.Vector3(...e.v);
    const mesh = e.k === 'bolt' ? makeBolt(e.s) : e.k === 'barrel' ? barrelMesh() : makeRock(e.s, e.mt ? fireRockMat : rockMat);
    spawnProj({ kind: e.k, owner: e.o, pos, vel, mesh, tmax: e.tm, fire: e.f, src: e.src, rad: e.rad, big: e.big, dmg: 0, spin: e.k === 'bolt' ? null : new THREE.Vector3(rand(-5, 5), rand(-5, 5), rand(-5, 5)) });
    if (e.o === 'p') {
      if (e.k === 'bolt') { if (e.src === 'bal') { sfx.twang(); S.recoil = 1; if (pBallista.userData.arrow) pBallista.userData.arrow.visible = false; } else if (e.src === 'tur') sfx.arrow(0.6); else if (Math.random() < 0.3) sfx.arrow(0.35); }
      else { sfx.creak(); if (e.k === 'rock') { pCatapult.userData.swing = 1; setTimeout(() => sfx.thud(0.4), 60); } }
    } else {
      if (e.k === 'bolt') e.s < 0.5 ? sfx.arrow(0.3) : sfx.twang(0.35); else sfx.creak(0.4);
      const en = enemies.find(x => x.id === e.eid); if (en && en.arm) en.armSwing = 1;
    }
  }
  else if (e.t === 'ch') castleFx(new THREE.Vector3(...e.p), e.b);
  else if (e.t === 'oil') { oilFx(); }
  else if (e.t === 'ban') banner(e.a, e.b, true);
  else if (e.t === 'sfx') { if (e.n === 'cheer') for (const v of villagers) v.cheer = 2.5; if (sfx[e.n]) sfx[e.n](); }
  else if (e.t === 'ach') unlock(e.id);
}
function setKingName(name) {
  if (!name || name === S.king) return;
  S.king = name; setKingLetter(name[0].toLocaleUpperCase('tr-TR'));
  W.kingLabel.userData.set('Kral ' + name); $('kingChip').textContent = '👑 Kral ' + name;
}
function applySnap(m) {
  const P = m.S;
  if (P.gid !== NET.gid) { NET.gid = P.gid; resetGame(); NET.started = true; if ($('mp').classList.contains('show')) showOnly(null); renderMp(); }
  setKingName(P.king);
  const prevMode = S.mode, prevHp = S.kingHp;
  Object.assign(S, { wave: P.wave, gold: P.gold, hp: P.hp, maxHp: P.maxHp, kills: P.kills, score: P.score, items: P.items, waveActive: P.wa,
    horn: P.horn, rainCd: P.rCd, trainQ: P.tq, trainT: P.tT, kingHp: P.kHp, mission: P.mis, ws: P.ws, speechCd: P.spCd });
  S.bReload = P.bR; S.cReload = P.cR; S.oilCd = P.oil;
  if (S.queue.length !== P.ql) S.queue = new Array(P.ql).fill('ram');
  if (KW() && P.kHp < prevHp - 0.5) { $('hurt').style.opacity = 0.35; setTimeout(() => ($('hurt').style.opacity = 0), 120); }
  // yükseltmeler: taret ve şehir binaları
  const oldUp = S.up; S.up = P.up;
  if (U('turret') > turrets.length) rebuildTurrets();
  for (const b of ECO) if ((oldUp[b.id] || 0) !== U(b.id)) buildEco(b);
  // hava
  if (typeof P.clk === 'number') { let dc = Math.abs(P.clk - S.clock); dc = Math.min(dc, DAY_LEN - dc); if (dc > 1.5) S.clock = P.clk; }
  if (P.rain !== S.raining) { S.raining = P.rain; ambience.rain = S.raining ? 1 : 0; }
  // kip değişimi
  if (P.mode !== prevMode && !(P.mode === 'paused')) {
    if (P.mode === 'play') { S.mode = 'play'; if (!S.walk && !$('mp').classList.contains('show')) showOnly(null); ambience.rain = S.raining ? 1 : 0; }
    else if (P.mode === 'shop') { openShop(); MP.lastShop = ''; }
    else if (P.mode === 'over') gameOver(P.reason);
  }
  // düşmanlar
  const seen = new Set();
  for (const a of m.e) {
    const [id, type, x, y, z, ry, hp, maxHp, alive, st, atk, burn] = a; seen.add(id);
    let e = enemies.find(o => o.id === id);
    if (!e) {
      if (!alive) continue;
      e = spawnEnemy(type); e.id = id; e.pos.set(x, y, z); e.obj.rotation.y = ry;
    }
    e.tx = x; e.ty = y; e.tz = z; e.try = ry; e.hp = hp; e.maxHp = maxHp; e.atkFlag = !!atk; e.burnF = !!burn;
    if (e.alive) {
      e.bar.visible = hp < maxHp; e.bar.userData.fg.scale.x = 1.2 * clamp(hp / maxHp, 0, 1);
      if (st && e.state !== 'attack') { e.state = 'attack'; if (e.type === 'merdiven') plantLadder(e); }
      if (!alive) { e.pos.set(x, y, z); kill(e); }
    }
  }
  for (let i = enemies.length - 1; i >= 0; i--) if (!seen.has(enemies[i].id)) { removeEnemy(enemies[i]); enemies.splice(i, 1); }
  // askerler
  const sSeen = new Set();
  for (const a of m.so) {
    const [id, kind, x, z, ry, hp, maxHp, alive, mv, atk] = a; sSeen.add(id);
    let so = soldiers.find(o => o.id === id);
    if (!so) { if (!alive) continue; so = mirrorSoldier(id, kind); so.pos.set(x, 0, z); }
    so.tx = x; so.tz = z; so.try = ry; so.hp = hp; so.maxHp = maxHp; so.mv = !!mv; so.atk = !!atk;
    so.bar.visible = so.alive && hp < maxHp; so.bar.userData.fg.scale.x = 1.2 * clamp(hp / maxHp, 0, 1);
    if (so.alive && !alive) { so.alive = false; so.deadT = 0; so.bar.visible = false; sfx.hit(0.4); }
  }
  for (let i = soldiers.length - 1; i >= 0; i--) if (!sSeen.has(soldiers[i].id)) { scene.remove(soldiers[i].f); soldiers.splice(i, 1); }
  // tuzaklar
  const tSeen = new Set(m.tr.map(t => t[0]));
  for (let i = traps.length - 1; i >= 0; i--) if (!tSeen.has(traps[i].id)) { fx.debris(traps[i].pos.clone().setY(0.2), 14, [0x6b4423, 0xb9c2d6]); scene.remove(traps[i].mesh); traps.splice(i, 1); }
  for (const [id, x, z] of m.tr) if (!traps.some(t => t.id === id)) { const tm = trapMesh(); tm.position.set(x, 0.02, z); scene.add(tm); traps.push({ id, pos: tm.position, mesh: tm, hp: 1 }); fx.dust(tm.position.clone(), 10); sfx.hit(0.6); }
  // kral
  if (!KW()) setRemoteKing(m.k);
  if (m.av) syncOthers(m.av);
  for (const [pid, x, z] of m.a) setAimMark(pid, x, z);
  // mağaza
  if (S.mode === 'shop') { const key = JSON.stringify([S.gold, S.up, S.items, S.trainQ.length, soldiers.length, Math.round(S.hp)]); if (key !== MP.lastShop) { MP.lastShop = key; if (!S.walk) renderShop(); } }
  if ((MP.hudT -= 1) <= 0) { MP.hudT = 3; updateHud(); }
}
function mirrorSoldier(id, kind) {
  const D = SOLDIERS[kind], f = figure(kind);
  f.scale.setScalar(D.scale || 1); f.position.copy(W.barracksDoor); scene.add(f);
  const bar = hpBar(); bar.userData.fg.material.color.set(0x62d65a); bar.scale.setScalar(0.45); bar.position.y = 0.75; f.add(bar);
  const so = { id, kind, D, f, pos: f.position, hp: D.hp, maxHp: D.hp, alive: true, path: [], cd: 0, acc: 0, bar, t: Math.random() * 10 };
  soldiers.push(so); sfx.click(); return so;
}
function updateEnemiesClient(dt) {
  const a = Math.min(1, dt * 10);
  for (const e of enemies) {
    if (!e.alive) { deadAnim(e, dt); continue; }
    if (e.tx === undefined) continue;
    const ox = e.pos.x, oz = e.pos.z;
    e.pos.x += (e.tx - e.pos.x) * a; e.pos.y += (e.ty - e.pos.y) * a; e.pos.z += (e.tz - e.pos.z) * a;
    let dy = e.try - e.obj.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); e.obj.rotation.y += dy * a;
    const moved = Math.hypot(e.pos.x - ox, e.pos.z - oz), moving = moved > dt * 0.15 || (e.type === 'merdiven' && e.state === 'attack' && e.pos.y > 0.02 && e.pos.y < WALL_H - 0.02);
    for (const w of e.wheels) w.rotation.z -= moved / 0.22;
    if (e.av) e.av.update(dt, { mv: moving, atk: e.atkFlag });
    else if (e.T.inf) animateFigure(e.m.userData.fig, S.time + e.wobble, moving, e.atkFlag);
    else if (moving) { e.m.position.y = Math.abs(Math.sin(S.time * 7 + e.wobble)) * 0.02; }
    if (e.ramNode && e.atkFlag) e.ramNode.position.x = e.ramNode.userData.x0 + Math.max(0, Math.sin(S.time * 4 + e.wobble)) * 0.35;
    if (e.armSwing > 0 && e.arm) {
      e.armSwing = Math.max(0, e.armSwing - dt * 1.4);
      const k = e.armSwing > 0.75 ? (1 - e.armSwing) / 0.25 : e.armSwing / 0.75;
      e.arm.rotation.z = e.arm.userData.rz - k * 1.6;
    }
    if (e.burnF && Math.random() < dt * 14) fx.fire(e.pos.clone().setY(e.pos.y + e.T.h + rand(0, 0.6)), 1);
  }
}
function updateSoldiersClient(dt) {
  const a = Math.min(1, dt * 10);
  for (const so of soldiers) {
    if (!so.alive) { so.deadT += dt; so.f.rotation.x = Math.max(-Math.PI / 2, so.f.rotation.x - dt * 5); if (so.deadT > 3) so.pos.y -= dt * 0.3; continue; }
    if (so.tx === undefined) continue;
    so.t += dt; so.pos.x += (so.tx - so.pos.x) * a; so.pos.z += (so.tz - so.pos.z) * a; so.pos.y = groundY(so.pos.x, so.pos.z);
    let dy = so.try - so.f.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); so.f.rotation.y += dy * a;
    animateFigure(so.f, so.t, so.mv, so.atk);
  }
}

// ---- Oda paneli ----
function mpStatus(t, bad) { const el = $('mpStatus'); el.textContent = t || ''; el.style.color = bad ? '#ff9a8a' : ''; }
function openMpPanel() { showOnly('mp'); renderMp(); }
function closeMpPanel() {
  if (NET.on && NET.started && (S.mode === 'play' || S.mode === 'shop' || S.mode === 'over')) {
    showOnly(S.mode === 'shop' && !S.walk ? 'shop' : S.mode === 'over' ? 'over' : null); if (S.mode === 'shop' && !S.walk) renderShop(); return;
  }
  leaveMp();
}
function renderMp() {
  const inRoom = NET.on; renderFriends();
  $('mpStart').style.display = inRoom ? 'none' : '';
  $('mpRoom').style.display = inRoom ? '' : 'none';
  if (!inRoom) return;
  $('mpCodeShow').textContent = NET.code;
  const me = NET.me();
  $('mpRoles').innerHTML = Object.entries(ROLES).map(([id, r]) => {
    const o = NET.roleOwner(id), mine = o && o.pid === NET.pid;
    return `<button class="card mpRole ${mine ? 'mine' : ''}" data-role="${id}" ${o && !mine ? 'disabled' : ''}><div class="cName">${r.icon} ${r.name}</div><div class="cDesc">${r.desc}</div><div class="cCost">${o ? (mine ? '✔ Sen' : esc(o.name)) : 'Boş — seçmek için tıkla'}</div></button>`;
  }).join('');
  for (const b of document.querySelectorAll('[data-role]')) b.onclick = () => {
    const r = b.dataset.role, cur = me && me.role === r ? null : r;
    sfx.click();
    if (NET.host) setRole(NET.me(), cur); else NET.send({ t: 'role', r: cur });
  };
  $('mpPlayers').innerHTML = NET.players.map(p => `<span class="mpP" style="border-color:#${P_COLORS[p.pid % 4].toString(16).padStart(6, '0')}">${p.pid === 0 ? '🏠 ' : ''}${esc(p.name)}${p.pid === NET.pid ? ' (sen)' : ''} · ${p.role ? ROLES[p.role].icon + ' ' + ROLES[p.role].name : 'rolsüz'}${NET.host && p.uid && !FR.list.some(f => f.uid === p.uid) ? ` <a data-fadd="${p.pid}" style="cursor:pointer">➕ arkadaş</a>` : ''}</span>`).join('');
  for (const a of document.querySelectorAll('[data-fadd]')) a.onclick = () => { const p = NET.players.find(q => q.pid === +a.dataset.fadd); if (p && addFriend(p.uid, p.name)) { sfx.coin(0.5); renderMp(); renderFriends(); } };
  $('mpGo').style.display = NET.host && !NET.started ? '' : 'none';
  $('mpWait').style.display = NET.guest && !NET.started ? '' : 'none';
  $('mpBack').textContent = NET.started ? 'Oyuna Dön' : 'Odadan Ayrıl';
  $('mpLeave').style.display = NET.started && !NET.host ? '' : 'none';
  $('mpClose').style.display = NET.host ? '' : 'none';
  $('mpCodeShow').textContent = (NET.host ? (CUR_SRV ? CUR_SRV.name + ' · ' : '') : (NET.sname ? NET.sname + ' · ' : '')) + NET.code + (NET.host ? ' 🟢 açık' : '');
}
function updateMpChip() {
  const el = $('mpChip'); el.style.display = NET.on ? '' : 'none'; if (!NET.on) return;
  const me = NET.me();
  el.textContent = `👥 ${NET.players.length} · ${me && me.role ? ROLES[me.role].icon + ' ' + ROLES[me.role].name : NET.host ? '🏠 Oda sahibi' : 'rolsüz'}`;
  el.title = NET.players.map(p => p.name + (p.role ? ' — ' + ROLES[p.role].name : '')).join('\n');
}
function leaveMp() {
  const wasOn = NET.on; NET.sname = '';
  leaveRoom();
  for (const m of MP.aims.values()) scene.remove(m); MP.aims.clear();
  syncOthers([]);
  setRemoteKing({ w: 0 });
  updateMpChip();
  if (wasOn) { applyKing(); resetGame(); }
  S.mode = 'menu'; showOnly('menu'); refreshMenu();
}
// Sunucuyu kapat: herkese haber ver, ilerlemeyi sakla, tekrar açılabilir
function closeServer() {
  if (!NET.host) return;
  if (NET.started && !S.waveActive) saveGame(); // dalga ortasındaysa son dalga başı kaydı geçerli kalır
  NET.broadcast({ t: 'closed' });
  setTimeout(() => {
    leaveMp(); openMpPanel();
    mpStatus('🔴 Sunucu kapatıldı. İlerleme kayıtlı — tekrar açmak için sunucunun yanındaki ▶ Aç.');
  }, 300);
}
$('mpClose').onclick = () => { sfx.click(); closeServer(); };
$('mpBtn').onclick = () => { audioInit(); sfx.click(); applyKing(); mpStatus(''); openMpPanel(); };
$('srvAdd').onclick = () => {
  sfx.click(); const nm = $('srvName').value.trim().slice(0, 24);
  if (!nm) { mpStatus('Sunucuya bir isim yaz', true); return; }
  if (MP.renaming) { MP.renaming.name = nm; MP.renaming = null; $('srvAdd').textContent = '➕ Yeni sunucu'; }
  else { if (SRVS.length >= 6) { mpStatus('En fazla 6 sunucu olabilir', true); return; } let c; do c = rndCode(4); while (SRVS.some(x => x.code === c)); SRVS.push({ code: c, name: nm }); }
  $('srvName').value = ''; saveSrvs(); renderServers();
};
$('fOnly').onchange = () => { FR.only = $('fOnly').checked; saveFriends(); };
$('fAdd').onclick = () => { sfx.click(); if (addFriend($('fCode').value, $('fName').value.trim().slice(0, 16))) { $('fCode').value = ''; $('fName').value = ''; renderFriends(); } else mpStatus('Arkadaş kodu 6 karakter olmalı (ör. AB3KZ9)', true); };
$('mpJoin').onclick = () => {
  const code = $('mpCode').value.trim().toUpperCase();
  if (code.length !== 4) { mpStatus('4 harfli oda kodunu yaz', true); return; }
  sfx.click(); applyKing(); S.myName = S.king; mpStatus('Bağlanılıyor…'); joinRoom(code, guestHandlers());
};
$('mpGo').onclick = () => {
  if (!NET.host) return;
  sfx.click(); NET.started = true; if (readSave(skey()) && loadGame()) { showOnly('shop'); flashMsg('Sunucu kaydı yüklendi — ' + (S.wave + 1) + '. dalgadan devam'); } else { resetGame(); startWave(); } lobbyBroadcast();
};
$('mpBack').onclick = () => { sfx.click(); closeMpPanel(); };
$('mpLeave').onclick = () => { sfx.click(); leaveMp(); };
$('mpCopy').onclick = () => { navigator.clipboard?.writeText(NET.code).then(() => mpStatus('Kod kopyalandı: ' + NET.code)); };
$('mpChip').onclick = () => openMpPanel();

// ---------------- Kamera ve nişan ----------------
function updateAim(dt) {
  ray.setFromCamera(mouse, camera);
  const hit = new THREE.Vector3();
  const from = W.ballistaPos;
  let ok = ray.ray.intersectPlane(groundPlane, hit);
  if (!ok) { hit.copy(ray.ray.direction).setY(0).normalize().multiplyScalar(40).add(from).setY(0); }
  const d = hit.clone().sub(from).setY(0);
  const maxR = 40;
  if (d.length() > maxR) hit.copy(from).add(d.setLength(maxR)).setY(0);
  S.aimValid = hit.z > MOAT.inner + 0.3 || Math.abs(hit.x) > 6.5 || hit.z < CASTLE.z0 - 2.5;
  S.aim.copy(hit);
  aimRing.position.set(hit.x, 0.06, hit.z);
  aimRing.material.color.set(S.aimValid ? (S.bReload <= 0 ? 0xffe9a8 : 0x9a8a70) : 0xff4040);
  aimRing.scale.setScalar(1 + Math.sin(S.time * 6) * 0.06);
  const st = stats();
  aimRingC.position.set(hit.x, 0.05, hit.z); aimRingC.scale.setScalar(st.cRad);
  aimRingC.material.opacity = S.cReload <= 0 ? 0.55 : 0.15;
  aimRing.visible = aimRingC.visible = aimLine.visible = S.mode === 'play';
  // balista nişana döner
  const yaw = faceYaw(hit.x - from.x, hit.z - from.z);
  let dy = yaw - pBallista.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); pBallista.rotation.y += dy * Math.min(1, dt * 12);
  // yay önizlemesi
  const a = from.clone().add(new THREE.Vector3(0, 0.55, 0)), b = hit.clone().setY(0.35);
  const t = Math.max(0.22, a.distanceTo(b) / 34), v = solveVel(a, b, t), arr = aimLine.geometry.attributes.position.array;
  for (let i = 0; i < 30; i++) { const tt = t * (0.12 + 0.88 * i / 29); arr[i * 3] = a.x + v.x * tt; arr[i * 3 + 1] = a.y + v.y * tt - 0.5 * G * tt * tt; arr[i * 3 + 2] = a.z + v.z * tt; }
  aimLine.geometry.attributes.position.needsUpdate = true;
  // kamera açısı nişanı yumuşakça takip eder
  const want = clamp(Math.atan2(hit.x - from.x, hit.z - from.z) * 0.45, -0.7, 0.7) + (keys.KeyA ? 0 : 0);
  S.camYaw += (want - S.camYaw) * Math.min(1, dt * 2.2);
}
function updateCamera(dt) {
  const from = W.ballistaPos, yaw = S.camYaw;
  const sin = Math.sin(yaw), cos = Math.cos(yaw), dist = S.camDist;
  if (S.mode === 'menu' || S.mode === 'loading') {
    const a = S.time * 0.08;
    camera.position.set(Math.sin(a) * 40, 19, Math.cos(a) * 40 - 14); camera.lookAt(0, 1, -12); return;
  }
  if (S.walk) {
    // Roblox gibi: açı anında uygulanır, yalnız takip noktası yumuşar
    const k0 = walker().position, sy = Math.sin(KC.yaw), cy = Math.cos(KC.yaw);
    if (!KC.fp || TESTSHOT) KC.fp = k0.clone();
    KC.fp.lerp(k0, Math.min(1, dt * 16)); const k = KC.fp;
    KC.dSm = KC.dSm === undefined || TESTSHOT ? KC.dist : KC.dSm + (KC.dist - KC.dSm) * Math.min(1, dt * 12);
    const hd = KC.dSm * Math.cos(KC.pitch);
    camera.position.set(k.x - sy * hd, Math.max(0.15, k.y + 0.55 + KC.dSm * Math.sin(KC.pitch)), k.z - cy * hd);
    camera.lookAt(k.x + sy * 0.6, k.y + 0.55, k.z + cy * 0.6);
    return;
  }
  if (S.view === 1) {
    const want = new THREE.Vector3(0, 21, -36);
    camera.position.lerp(want, Math.min(1, dt * 3)); camera.lookAt(0, 0, 2);
    return;
  }
  camera.position.set(from.x - sin * dist, from.y + 1.6 + dist * 0.42, from.z - cos * dist);
  camera.lookAt(from.x + sin * 14, 0, from.z + cos * 14);
  if (S.shake > 0) {
    camera.position.x += (Math.random() - 0.5) * S.shake * 0.35; camera.position.y += (Math.random() - 0.5) * S.shake * 0.35;
    S.shake = Math.max(0, S.shake - dt * 2.2);
  }
}

// ---------------- Ana döngü ----------------
const clock = new THREE.Clock();
function loop() {
  requestAnimationFrame(loop);
  const d = clock.getDelta(); watchFps(d);
  step(Math.min(d, 0.05));
  if (Q.tier > 0 && composer) composer.render(); else renderer.render(scene, camera);
}
function step(dt) {
  const playing = S.mode === 'play' || S.mode === 'over';
  // 10 dakikalık gün saati (gerçek zaman): oyun ve dükkânda işler, menü/duraklatmada durur
  if (S.mode === 'play' || S.mode === 'shop') S.clock = (S.clock + dt) % DAY_LEN;
  S.tod = todOf(S.clock); ambience.night = S.tod === 'night' ? 1 : 0;
  env.setClock(S.clock / DAY_LEN, S.raining && S.mode === 'play');
  if (S.mode === 'play' && !NET.on) dt *= S.speed;
  S.time += dt;
  if (playing) {
    const st = stats();
    S.bReload = Math.max(0, S.bReload - dt); S.cReload = Math.max(0, S.cReload - dt); S.oilCd = Math.max(0, S.oilCd - dt);
    S.kingCd = Math.max(0, S.kingCd - dt); S.speechCd = Math.max(0, S.speechCd - dt);
    S.kingCalm += dt; if (!NET.guest && (!kingOut() || S.kingCalm > 4)) S.kingHp = Math.min(S.kingMax, S.kingHp + dt * (kingOut() ? 2 : 6));
    if (S.mode === 'play') {
      if (!S.walk && (S.mouseL || keys.Space)) primary(true);
      if (!S.walk && S.mouseR) secondary(true);
      if (!NET.guest) {
        updateWave(dt);
        if (S.shopT > 0 && !S.waveActive) { S.shopT -= dt; if (S.shopT <= 0) openShop(); }
      }
    }
    S.rainCd = Math.max(0, S.rainCd - dt); S.horn = Math.max(0, S.horn - dt);
    for (let i = S.timers.length - 1; i >= 0; i--) { const tm = S.timers[i]; tm.t -= dt; if (tm.t <= 0) { S.timers.splice(i, 1); tm.fn(); } }
    if (NET.guest) { updateEnemiesClient(dt); updateSoldiersClient(dt); } else { updateEnemies(dt); updateSoldiers(dt); updateTraps(dt); }
    updateTurrets(dt); updateProjectiles(dt); updateRings(dt);
    if (pBallista.userData.arrow) pBallista.userData.arrow.visible = S.bReload < st.bRel * 0.4;
    if (S.recoil > 0) { S.recoil = Math.max(0, S.recoil - dt * 5); pBallista.children[0].position.x = -S.recoil * 0.12; }
    if (pCatapult.userData.swing > 0 && pCatapult.userData.arm) {
      const arm = pCatapult.userData.arm; if (arm.userData.rz === undefined) arm.userData.rz = arm.rotation.z;
      pCatapult.userData.swing = Math.max(0, pCatapult.userData.swing - dt * 1.2);
      const s = pCatapult.userData.swing, k = s > 0.8 ? (1 - s) / 0.2 : s / 0.8;
      arm.rotation.z = arm.userData.rz - k * 1.5;
    }
    if (S.oilBurn > 0) { S.oilBurn -= dt; if (Math.random() < 0.5) fx.fire(new THREE.Vector3(rand(-4.5, 4.5), 0.2, rand(1, 3.5)), 2); }
    updateWeaponHud();
    if (Math.random() < dt * 2) updateHud();
  }
  if ((S.mode === 'play' || S.mode === 'shop') && !S.walk) updateAim(dt);
  else if (aimRing) aimRing.visible = aimRingC.visible = aimLine.visible = false;
  // su dalgalanması
  for (const w of W.waters) w.position.y = 0.055;
  if (S.walk) updateKing(dt);
  updateRemoteKing(dt); syncKingVisual(dt); updateOthers(dt);
  updateVillagers(dt);
  if (NET.on) netTick(dt);
  env.update(dt, camera, fx, S.time); updateDamageVisuals(dt);
  // saray: muhafızlar nefes alır/etrafa bakar, fenerler gece parlar
  if (W.palace) { if (knightGuards.length) knightGuards.forEach(c => c.update(dt)); else W.palace.guards.forEach((gd, i) => animateFigure(gd, S.time + i * 3.1, false, false)); W.palace.glowM.emissiveIntensity = 0.5 + env.torch * 3; }
  if ((S.hudT = (S.hudT || 0) - dt) <= 0) { S.hudT = 0.15; updateExtraHud(); }
  setMood(S.boss && S.boss.alive ? 'boss' : S.waveActive && S.mode === 'play' ? 'battle' : S.tod === 'night' && S.mode === 'play' ? 'night' : 'calm');
  for (const f of W.fires) {
    if (Math.random() < dt * 14) fx.emit(f, 1, { glow: true, color: [0xff7a20, 0xffb030, 0xff4a10], speed: 0.15, up: 0.6, gravity: -1, life: 0.6, size: 0.09, drag: 1, spread: 0.25, grow: -0.5 });
    if (Math.random() < dt * 2.5) fx.emit(f.clone().setY(f.y + 0.4), 1, { soft: true, color: [0x5a554f, 0x6f6a64], speed: 0.1, up: 0.7, gravity: -0.4, life: 3, size: 0.12, grow: 0.8, alpha: 0.35 });
  }
  enemyTrails(dt);
  fx.view(camera, renderer, scene.fog, clamp(W.hemi.intensity / 1.25, 0.28, 1));
  fx.update(dt); updateFloaters(dt); updateCamera(dt);
}

// ---------------- Başlat ----------------
loadAll(p => ($('loadBar').style.width = (p * 100) + '%')).then(() => loadChars().catch(e => console.warn('karakter yüklenemedi', e))).then(() => loadCharKinds().catch(e => console.warn(e))).then(() => {
  W = buildWorld(scene); fx = new Particles(scene); env = createEnv(scene, renderer, W); env.init(); setupDamageVisuals(); ECO.forEach(buildEco); setupPlayer(); spawnVillagers(34); setupAvatars(); setupGuards();
  applyQuality();
  $('loading').classList.add('hide'); setTimeout(() => $('loading').classList.add('gone'), 700); $('menuBest').textContent = S.best;
  S.mode = 'menu'; showOnly('menu'); resetGame();
  $('kingName').value = S.king; applyKing(); refreshMenu();
  if (location.hash.includes('mppanel')) { if (SRVS.length < 2) { SRVS.push({ code: 'TEST', name: 'Hafta sonu sunucusu' }); } openMpPanel(); }
  if (location.hash.includes('mpclose')) { setTimeout(() => closeServer(), 30000); setTimeout(() => console.log('MPH CLOSED ' + JSON.stringify({ on: NET.on, st: $('mpStatus').textContent })), 32000); setTimeout(() => openServer(SRVS[0]), 36000); setTimeout(() => console.log('MPH REOPEN ' + JSON.stringify({ on: NET.on, host: NET.host, code: NET.code })), 42000); }
  // çok oyunculu test kipi: #mphost=KOD / #mpjoin=KOD
  const mh = location.hash.match(/mphost=(\w{4})/), mj = location.hash.match(/mpjoin=(\w{4})/);
  if (mh || mj) {
    S.myName = mh ? 'Ev' : 'Misafir';
    const log = () => console.log((mh ? 'MPH ' : 'MPG ') + JSON.stringify({ on: NET.on, pid: NET.pid, players: NET.players.map(p => p.name + ':' + p.role), mode: S.mode, wave: S.wave, gold: S.gold, hp: Math.round(S.hp), en: enemies.filter(e => e.alive).length, enAll: enemies.length, so: soldiers.length, pj: projectiles.length, acts: MP.acts || 0, kills: S.kills, walk: S.walk, rk: !!S.remoteKing, kpos: [r2(W.king.position.x), r2(W.king.position.z)], up: S.up, items: S.items, kingHp: Math.round(S.kingHp), mis: S.mission && S.mission.label, misEl: $('mission').style.display, wk: S.walkAsKing, my: MY.obj && S.walk ? [r2(MY.obj.position.x), r2(MY.obj.position.z)] : null, oth: OTHERS.size }));
    setInterval(log, 2000);
    if (mh) {
      const h = hostHandlers(), j = h.join; h.join = c => { j(c); setTimeout(() => { if (!NET.started) $('mpGo').click(); }, 1500); };
      hostRoom(h, mh[1]);
      setInterval(() => { if (S.mode === 'shop' && NET.started) { if (!MP.shopWait) MP.shopWait = S.time; if (S.time - MP.shopWait > 3) { MP.shopWait = 0; $('nextBtn').click(); } } }, 500);
      setInterval(() => { for (const e of enemies) if (e.alive && e.pos.z < 30 && Math.random() < 0.3) damage(e, 40, true, 'bal'); }, 1000);
      setInterval(() => { const t = enemies.filter(e => e.alive).sort((a, b) => a.pos.z - b.pos.z)[0]; if (t && !NET.roleOwner('komutan')?.pid) { S.aim.set(t.pos.x, 0, t.pos.z); S.aimValid = true; runAct('bal'); } }, 700);
    } else {
      joinRoom(mj[1], guestHandlers());
      let step2 = 0;
      setInterval(() => {
        if (!NET.started) return; step2++;
        if (step2 === 2) { NET.send({ t: 'role', r: 'topcu' }); }
        if (step2 === 4) { S.aim.set(0, 0, 12); S.aimValid = true; act('barrel'); act('trap'); }
        const nk = location.hash.includes('walknk');
        if (step2 === 5 && !nk) { NET.send({ t: 'role', r: 'kral' }); }
        if (step2 === 7) { toggleWalk(); if (!nk) W.king.position.set(0, 0, 4); else { KC.yaw = Math.PI; keys.KeyW = true; } }
        if (step2 > 7 && S.walk) { const t = enemies.filter(e => e.alive).sort((a, b) => a.pos.distanceTo(W.king.position) - b.pos.distanceTo(W.king.position))[0]; if (t) { W.king.position.lerp(t.pos.clone().setY(0), 0.5); W.king.rotation.y = Math.atan2(t.pos.x - W.king.position.x, t.pos.z - W.king.position.z); act('katk'); } }
        if (step2 > 2 && step2 < 5) { const t = enemies.filter(e => e.alive).sort((a, b) => a.pos.z - b.pos.z)[0]; if (t) { S.aim.set(t.pos.x, 0, t.pos.z); S.aimValid = true; act('cat'); } }
        if (step2 === 3) { buy({ b: 'item', id: 'barrel' }); act('train', { k: 'piyade' }); }
      }, 1000);
    }
  }
  // test/ekran görüntüsü kipi: #shot
  if (location.hash.includes('shot')) {
    resetGame(); startWave(); S.gold = 999; S.up = { turret: 2, oil: 1, rain: 1, fire: 2, armor: 1 }; S.items = { barrel: 3, trap: 2, horn: 1 }; rebuildTurrets(); updateHud();
    for (const k of ['piyade', 'piyade', 'piyade', 'okcu', 'okcu', 'sovalye']) spawnSoldier(k);
    if (location.hash.includes('view')) S.view = 1;
    if (location.hash.includes('wtest')) {
      S.mode = 'shop'; S.waveActive = false; enterWalk(); const log = [];
      if (location.hash.includes('city')) {
        W.king.position.set(0, 0, -6.55); KC.yaw = 0;
        const go = (yaw, n) => { KC.yaw = yaw; keys.KeyW = true; for (let i = 0; i < n; i++) step(0.05); keys.KeyW = false; log.push(W.king.position.x.toFixed(2) + ',' + W.king.position.z.toFixed(2)); };
        go(-Math.PI / 2, 21); go(Math.PI, 60); go(Math.PI / 2, 25); go(Math.PI, 90);
        console.log('CITY ' + log.join(' ')); return;
      }
      keys.KeyW = true;
      for (let i = 0; i < 400; i++) { step(0.05); if (i % 40 === 0) log.push(W.king.position.x.toFixed(2) + ',' + W.king.position.z.toFixed(2)); }
      keys.KeyW = false; KC.yaw = Math.PI; keys.KeyW = true;
      for (let i = 0; i < 700; i++) { step(0.05); if (i % 70 === 0) log.push(W.king.position.x.toFixed(2) + ',' + W.king.position.z.toFixed(2)); }
      console.log('WALK ' + log.join(' '));
    }
    if (location.hash.includes('walk')) { S.mode = 'shop'; S.waveActive = false; S.queue = []; enterWalk(); W.king.position.set(0.4, 0, -19); KC.yaw = Math.PI;
      if (location.hash.includes('plaza2')) { W.king.position.set(-0.6, 0, -18.2); KC.yaw = Math.PI - 0.35; KC.pitch = 0.25; KC.dist = 2.6; }
      if (location.hash.includes('moatcam')) { W.king.position.set(-4, 0, -13.2); KC.yaw = 0.3; KC.pitch = 0.35; KC.dist = 3; }
      if (location.hash.includes('archcam')) { W.king.position.set(0.6, 0, -13.4); KC.yaw = -1.75; KC.pitch = 0.32; KC.dist = 3.4; }
      if (location.hash.includes('archwalk')) { W.king.position.set(-2, 0, -13.4); KC.yaw = 0; KC.pitch = 0.2; KC.dist = 2.4; keys.KeyW = true; }
      if (location.hash.includes('backroad')) { W.king.position.set(0, 0, -45); KC.yaw = Math.PI; KC.pitch = 0.3; KC.dist = 4; }
      if (location.hash.includes('frontroad')) { W.king.position.set(0, 0, 40); KC.yaw = 0; KC.pitch = 0.3; KC.dist = 4; }
      if (location.hash.includes('armory')) { W.king.position.set(-2.6, 0, -16.6); KC.yaw = -Math.PI / 2; KC.pitch = 0.55; KC.dist = 4.5; }
      if (location.hash.includes('citycam')) { W.king.position.set(0.5, 0, -30); KC.yaw = Math.PI; KC.pitch = 0.75; KC.dist = 7; }
      if (location.hash.includes('gatecam')) { W.king.position.set(-0.6, 0, -14.1); KC.yaw = -0.5; KC.pitch = 0.3; KC.dist = 2.4; }
      if (location.hash.includes('citygate')) { W.king.position.set(0.3, 0, -57); KC.yaw = Math.PI - 0.2; KC.pitch = 0.25; KC.dist = 4; }
      if (location.hash.includes('watercam')) { W.king.position.set(-8.9, 0, 1.2); KC.yaw = 2.2; KC.pitch = 0.55; KC.dist = 3.4; }
      if (location.hash.includes('avtest')) { W.king.position.set(0.6, 0, -3.3); W.king.rotation.y = 0; KC.yaw = Math.PI; KC.pitch = 0.12; KC.dist = 2.6; KC.face = 0;
        ['komutan', 'topcu'].forEach((r, i) => { const a = makeAvatar(r); a.root.position.set(-0.6 + i * 0.6, 0, -3.3); scene.add(a.root); const tick = () => { a.update(0.016, { mv: location.hash.includes('avwalk') }); requestAnimationFrame(tick); }; tick(); }); }
      if (location.hash.includes('palacecam')) { W.king.position.set(0.4, 0, -4.6); KC.yaw = Math.PI + 0.3; KC.pitch = 0.3; KC.dist = 3.6; }
      if (location.hash.includes('gatewalk')) { W.king.position.set(-1.9, 0, -6); const lg = []; KC.yaw = Math.PI; keys.KeyW = true; for (let i = 0; i < 160; i++) { step(0.05); if (i % 20 === 0) lg.push(r2(W.king.position.x) + ',' + r2(W.king.position.z)); } keys.KeyW = false; console.log('GATE ' + lg.join(' ')); }
      if (location.hash.includes('backcam')) { W.king.position.set(-1, 0, -16); KC.yaw = 0.15; KC.pitch = 0.45; KC.dist = 9; }
      if (location.hash.includes('chartest')) { W.king.position.set(2.6, 0, 4.2); KC.yaw = -0.35; KC.pitch = 0.25; KC.dist = 3.6; KC.face = 0;
        ['zombi', 'iskelet', 'zombi'].forEach((t, i) => { const e = spawnEnemy(t); e.pos.set(-0.9 + i * 0.9, 0, 6.4); e.path = [e.pos.clone()]; e.obj.rotation.y = faceYaw(0, -1); });
        villagers.slice(0, 6).forEach((v, i) => { v.f.position.set(-2.6 + i * 1.0, 0, 5.0 - (i % 2) * 0.6); v.path = []; v.wait = 99; v.f.rotation.y = Math.PI; }); }
      if (location.hash.includes('homecam')) { W.king.position.set(4.6, 0, -37.4); KC.yaw = 0; KC.pitch = 0.95; KC.dist = 7.5; updateHomes(); }
      if (location.hash.includes('stairtest')) { W.king.position.set(-1.5, 0, -1.5); const lg = []; const go = (yaw, n) => { KC.yaw = yaw; keys.KeyW = true; for (let i = 0; i < n; i++) step(0.05); keys.KeyW = false; lg.push([W.king.position.x, W.king.position.y, W.king.position.z].map(r2).join(',')); };
        go(-Math.PI / 2, 12); go(-Math.PI / 2, 20); go(0, 10); go(Math.PI / 2, 30); go(Math.PI, 10); W.king.position.set(-3, 0, -2.6); go(0, 10); console.log('STAIR ' + lg.join(' | ')); }
      if (location.hash.includes('wallcam')) { W.king.position.set(0, 0, -2.2); KC.yaw = -Math.PI / 2 + 0.5; KC.pitch = 0.55; KC.dist = 5; }
      if (location.hash.includes('tailortest')) { W.king.position.set(6.3, 0, -23.4); KC.yaw = Math.PI; KC.pitch = 0.2; KC.dist = 2.8; KC.face = 0; S.outfit = 'f3'; S.nearTailor = true; toggleTailor(true);
        const a = makeAvatar('komutan', 'b5'); a.root.position.set(5.7, 0, -23.4); scene.add(a.root); const tick = () => { a.update(0.016, {}); requestAnimationFrame(tick); }; tick(); }
      if (location.hash.includes('castlecam')) { W.king.position.set(0, 0, 3); KC.yaw = Math.PI; KC.pitch = 0.42; KC.dist = 14; }
      if (location.hash.includes('keepcam')) { W.king.position.set(0, 0, -2.5); KC.yaw = Math.PI; KC.pitch = 0.85; KC.dist = 7; }
      if (location.hash.includes('yard')) { W.king.position.set(-1.5, 0, -1.6); KC.yaw = -2.4; KC.pitch = 0.7; KC.dist = 5; }
    }
    const types = ['ram', 'ballista', 'merdiven', 'kalkan', 'dokcu', 'catapult', 'tower', 'trebuchet', 'merdiven'];
    const wv = location.hash.match(/wave=(\d+)/); if (wv) { S.wave = +wv[1]; S.up.market = 2; S.up.farm = 1; ECO.forEach(buildEco); }
    const ck = location.hash.match(/clock=(\d+)/); if (ck) S.clock = +ck[1];
    if (location.hash.includes('dusk')) S.clock = 290;
    if (location.hash.includes('night')) S.clock = 420;
    if (location.hash.includes('rain')) S.raining = true;
    env.setClock(S.clock / DAY_LEN, S.raining, true);
    if (location.hash.includes('dmg')) S.hp = S.maxHp * 0.25;
    if (location.hash.includes('boss')) { const b = spawnEnemy('boss'); b.pos.set(0, 0, 14); }
    for (let i = 0; i < 9; i++) { const e = spawnEnemy(types[i % 5]); e.pos.z = rand(8, 26); e.pos.x = rand(-12, 12); }
    if (location.hash.includes('shop')) { S.mode = 'shop'; S.waveActive = false; openShop(); }
    if (location.hash.includes('over')) gameOver();
    mouse.set(0.1, -0.1);
    if (location.hash.includes('auto')) setInterval(() => {
      const t = enemies.filter(e => e.alive).sort((a, b) => a.pos.z - b.pos.z)[0]; if (!t) return;
      t.pos.clone().project(camera); const p = t.pos.clone().setY(0).project(camera); mouse.set(p.x, p.y); fireBallista(); fireCatapult();
    }, 300);
    const m = location.hash.match(/sim=(\d+)/);
    if (m) for (let i = 0; i < +m[1]; i++) {
      if (i === 60 && location.hash.includes('itest')) { fireRain(); useItem('barrel'); S.aim.set(1, 0, 9); useItem('trap'); useItem('horn'); console.log('ITEMS ' + JSON.stringify(S.items) + ' traps=' + traps.length + ' rain=' + S.timers.length); }
      if (i % 6 === 0) { const t = enemies.filter(e => e.alive).sort((a, b) => a.pos.z - b.pos.z)[0]; if (t) { updateCamera(0.05); const p = t.pos.clone().setY(0).project(camera); mouse.set(p.x, p.y); updateAim(0.05); fireBallista(); fireCatapult(); } }
      step(0.05);
      if (S.mode === 'shop' && location.hash.includes('cont')) startWave();
    }
    if (location.hash.includes('recs')) { recordScore(); unlock('wave5'); openRecords(); }
    { let fr = 0; const cnt = () => { fr++; requestAnimationFrame(cnt); }; cnt(); setTimeout(() => { const cnt2 = {}; scene.children.forEach(c => { let n = 0; c.traverseVisible(o => { if (o.isMesh || o.isPoints || o.isLine || o.isSprite) n++; }); const k = c === W.group ? 'world' : villagers.some(v => v.f === c) ? 'vill' : (c.type + (c.name || '')); cnt2[k] = (cnt2[k] || 0) + n; }); let wm = {}; W.group.children.forEach(c => { let n = 0; c.traverseVisible(o => { if (o.isMesh || o.isSprite) n++; }); const k = c.isMesh ? 'mesh' : c.isSprite ? 'sprite' : 'grp'; wm[k] = (wm[k] || 0) + n; }); const why = {}; W.group.traverseVisible(o => { if (!o.isMesh) return; const k = o.matrixAutoUpdate === false ? 'merged' : o.material.transparent ? 'transp' : o.renderOrder ? 'ro' : o.material.vertexColors ? 'vc' : o.isInstancedMesh ? 'inst' : 'other:' + (o.parent && o.parent.parent ? o.parent.parent.type : ''); why[k] = (why[k] || 0) + 1; }); console.log('CNT', JSON.stringify(cnt2), JSON.stringify(wm), JSON.stringify(why)); }, 6000); setTimeout(() => console.log('PERF', JSON.stringify({ frames: fr, calls: renderer.info.render.calls, tris: renderer.info.render.triangles, geos: renderer.info.memory.geometries, cam: [r2(camera.position.x), r2(camera.position.z)] })), 6000); }
    console.log('SIM', JSON.stringify({ kp: [r2(W.king.position.x), r2(W.king.position.z)], cam: [r2(camera.position.x), r2(camera.position.z)], calls: renderer.info.render.calls, tris: renderer.info.render.triangles, wave: S.wave, tod: S.tod, rain: S.raining, mission: S.mission && S.mission.label, mdone: S.mission && S.mission.done, boss: !!S.boss, ach: Object.keys(achGot), life, hp: S.hp, gold: S.gold, kills: S.kills, mode: S.mode, alive: enemies.filter(e => e.alive).length, q: S.queue.length }));
  }
  loop();
}).catch(err => { $('loadText').textContent = 'Yükleme hatası: ' + err.message; console.error(err); });
