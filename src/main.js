// KALE SAVUNMASI — Three.js ile kuşatma savunma oyunu (Kenney Castle Kit modelleriyle)
import * as THREE from 'three';
import { loadAll, model } from './assets.js';
import { buildWorld, place, CASTLE, MOAT, WALL_H } from './world.js';
import { Particles, sfx, audioInit, setMuted, muted } from './fx.js';

const $ = id => document.getElementById(id);
const G = 11;               // yerçekimi
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const faceYaw = (dx, dz) => Math.atan2(-dz, dx); // modeller +X yönüne bakıyor

// ---------------- Kurulum ----------------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: location.hash.includes('shot') });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
$('game').appendChild(renderer.domElement);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 400);
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

let W, fx;
const enemies = [], projectiles = [], turrets = [], floaters = [];

// ---------------- Düşman türleri ----------------
const TYPES = {
  ram:       { name: 'Koçbaşı',        model: 'siege-ram',       dead: 'siege-ram-demolished',       hp: 70,  speed: 1.5,  reward: 12, kind: 'melee',  dps: 5,  r: 1.0, h: 0.6 },
  ballista:  { name: 'Balista',        model: 'siege-ballista',  dead: 'siege-ballista-demolished',  hp: 40,  speed: 1.9,  reward: 10, kind: 'ranged', range: 14, reload: 2.6, dmg: 2,  proj: 'bolt', r: 0.8, h: 0.5 },
  catapult:  { name: 'Mancınık',       model: 'siege-catapult',  dead: 'siege-catapult-demolished',  hp: 65,  speed: 1.2,  reward: 18, kind: 'ranged', range: 19, reload: 4.6, dmg: 5,  proj: 'rock', r: 0.9, h: 0.6, arm: 'catapult' },
  tower:     { name: 'Kuşatma Kulesi', model: 'siege-tower',     dead: 'siege-tower-demolished',     hp: 190, speed: 0.75, reward: 30, kind: 'melee',  dps: 9,  r: 1.1, h: 1.3 },
  trebuchet: { name: 'Büyük Mancınık', model: 'siege-trebuchet', dead: 'siege-trebuchet-demolished', hp: 115, speed: 0.6,  reward: 35, kind: 'ranged', range: 27, reload: 7.5, dmg: 11, proj: 'bigrock', r: 1.0, h: 0.9, arm: 'arm' }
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
const S = {
  mode: 'loading', wave: 0, gold: 0, hp: 100, maxHp: 100, kills: 0, score: 0,
  up: {}, queue: [], spawnT: 0, waveActive: false, time: 0,
  bReload: 0, cReload: 0, oilCd: 0, shake: 0, aim: new THREE.Vector3(0, 0, 14), aimValid: true,
  camYaw: 0, camDist: 6.2, mouseL: false, mouseR: false, best: +(localStorage.getItem('kale_best') || 0), speed: 1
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
  o.mesh.position.copy(o.pos); scene.add(o.mesh); o.t = 0; o.prev = o.pos.clone(); projectiles.push(o); return o;
}

function fireBallista() {
  const st = stats();
  if (S.bReload > 0 || !S.aimValid) return;
  const from = W.ballistaPos.clone().add(new THREE.Vector3(0, 0.55, 0));
  const to = S.aim.clone(); to.y = 0.35;
  const dist = from.distanceTo(to), t = Math.max(0.22, dist / 34);
  spawnProj({ kind: 'bolt', owner: 'p', pos: from, vel: solveVel(from, to, t), mesh: makeBolt(1), dmg: st.bDmg, tmax: t + 1.2 });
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
  const st = stats(); S.oilCd = st.oilCd; sfx.splash(); setTimeout(() => sfx.crash(0.5), 150);
  for (let x = -4.5; x <= 4.5; x += 0.75) {
    const p = new THREE.Vector3(x, WALL_H, 0.6);
    fx.emit(p, 3, { color: [0x2a2018, 0x4a3018], speed: 0.3, up: -0.5, gravity: 10, life: 0.5, size: 0.14 });
    setTimeout(() => { fx.fire(new THREE.Vector3(x, 0.3, rand(1, 3.5)), 6); fx.smoke(new THREE.Vector3(x, 0.4, rand(1, 3.5)), 2); }, 300);
  }
  S.oilBurn = 2.5;
  for (const e of enemies) if (e.alive && e.pos.z < 6 && Math.abs(e.pos.x) < 7) damage(e, st.oilDmg, true);
}

// ---------------- Düşmanlar ----------------
function hpBar() {
  const mk = (c, cx) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: c, depthTest: false, transparent: true })); s.center.set(cx, 0.5); s.renderOrder = 10; return s; };
  const g = new THREE.Group(); const bg = mk(0x1a1410, 0.5); bg.scale.set(1.24, 0.16, 1);
  const fg = mk(0xe0412f, 0); fg.position.x = -0.6; fg.scale.set(1.2, 0.1, 1); g.add(bg, fg); g.userData.fg = fg; g.visible = false; return g;
}
function spawnEnemy(type) {
  const T = TYPES[type];
  const ang = rand(-1.0, 1.0), R = rand(44, 50);
  const pos = new THREE.Vector3(Math.sin(ang) * R, 0, Math.cos(ang) * R - 2);
  const obj = new THREE.Group(); obj.position.copy(pos); scene.add(obj);
  const m = model(T.model); obj.add(m);
  const hpMul = 1 + 0.1 * (S.wave - 1) + 0.006 * (S.wave - 1) ** 2;
  const e = { type, T, obj, m, pos: obj.position, hp: T.hp * hpMul, maxHp: T.hp * hpMul, alive: true, state: 'move', reload: rand(0.5, 1.5), vel: new THREE.Vector3(), wobble: rand(0, TAU) };
  e.wheels = []; m.traverse(o => { if (o.name === 'wheel') e.wheels.push(o); });
  e.arm = T.arm ? m.getObjectByName(T.arm) : null; if (e.arm) e.arm.userData.rz = e.arm.rotation.z;
  e.ramNode = m.getObjectByName('ram'); if (e.ramNode) e.ramNode.userData.x0 = e.ramNode.position.x;
  e.bar = hpBar(); e.bar.position.y = T.h * 2 + 0.9; obj.add(e.bar);
  // hedef noktası
  if (type === 'ram') { e.path = [new THREE.Vector3(rand(-0.4, 0.4), 0, 7), new THREE.Vector3(0, 0, MOAT.outer - 0.6)]; }
  else if (type === 'tower') {
    const slots = [-3.6, -2.6, 2.6, 3.6, -4.4, 4.4]; const used = enemies.filter(o => o.alive && o.type === 'tower').map(o => o.slot);
    e.slot = slots.find(s => !used.includes(s)) ?? slots[Math.floor(Math.random() * slots.length)];
    e.path = [new THREE.Vector3(e.slot * 1.6, 0, 9), new THREE.Vector3(e.slot, 0, MOAT.outer + 1.0)];
  } else {
    const dir = pos.clone().sub(new THREE.Vector3(0, 0, -2)).setY(0).normalize();
    const stop = new THREE.Vector3(0, 0, -2).addScaledVector(dir, T.range * rand(0.85, 1));
    stop.z = Math.max(stop.z, MOAT.outer + 3); e.path = [stop];
  }
  const d0 = e.path[0].clone().sub(pos); obj.rotation.y = faceYaw(d0.x, d0.z);
  enemies.push(e); return e;
}

function damage(e, amt, quiet) {
  if (!e.alive) return;
  e.hp -= amt; e.bar.visible = true; e.flash = 0.15;
  e.bar.userData.fg.scale.x = 1.2 * clamp(e.hp / e.maxHp, 0, 1);
  if (!quiet) { fx.sparks(e.pos.clone().setY(e.T.h + 0.3), 6); sfx.hit(0.7); }
  floatText(e.pos.clone().setY(e.T.h * 2 + 1.2), '-' + Math.round(amt), '#ffd9a0', 0.8);
  if (e.hp <= 0) kill(e);
}

function kill(e) {
  e.alive = false; e.state = 'dead'; e.deadT = 0; e.bar.visible = false;
  e.obj.remove(e.m); e.m = model(e.T.dead); e.obj.add(e.m);
  const c = e.pos.clone().setY(0.6);
  fx.debris(c, 26); fx.dust(c, 18); fx.smoke(c, 12); fx.sparks(c, 10);
  sfx.crash(Math.min(1, 0.4 + 12 / (8 + camera.position.distanceTo(e.pos))));
  const reward = Math.round(e.T.reward * (1 + 0.05 * (S.wave - 1)));
  S.gold += reward; S.kills++; S.score += reward * 10;
  floatText(e.pos.clone().setY(e.T.h * 2 + 1.6), '+' + reward + ' altın', '#ffd34d', 1.4);
  setTimeout(() => sfx.coin(0.8), 150);
  updateHud();
}

function enemyFire(e) {
  const T = e.T;
  const from = e.pos.clone().setY(T.proj === 'bolt' ? 0.6 : 1.4);
  const to = new THREE.Vector3(rand(-4.6, 4.6), rand(0.4, 1.4), 0.55);
  if (T.proj === 'bolt') {
    const t = from.distanceTo(to) / 26;
    spawnProj({ kind: 'bolt', owner: 'e', pos: from, vel: solveVel(from, to, t), mesh: makeBolt(0.7), dmg: T.dmg, tmax: t, target: to });
    sfx.twang(0.35);
  } else {
    const big = T.proj === 'bigrock', t = (big ? 2.4 : 1.8) + from.distanceTo(to) / 30;
    spawnProj({ kind: 'erock', owner: 'e', pos: from, vel: solveVel(from, to, t), mesh: makeRock(big ? 0.3 : 0.2), dmg: T.dmg, tmax: t, target: to, big, spin: new THREE.Vector3(rand(-4, 4), rand(-4, 4), rand(-4, 4)) });
    sfx.creak(0.4);
    if (e.arm) e.armSwing = 1;
  }
}

function castleHit(p, dmg, big) {
  if (S.mode !== 'play') return;
  S.hp = Math.max(0, S.hp - dmg);
  fx.dust(p, big ? 22 : 12); fx.debris(p, big ? 14 : 7, [0xd9b48a, 0xc49a70, 0xa57a55]);
  S.shake = Math.min(1, S.shake + (big ? 0.55 : 0.25)); sfx.thud(big ? 1 : 0.6);
  $('hurt').style.opacity = 0.55; setTimeout(() => ($('hurt').style.opacity = 0), 120);
  updateHud();
  if (S.hp <= 0) gameOver();
}

function updateEnemies(dt) {
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (!e.alive) {
      e.deadT += dt;
      if (e.deadT < 3 && Math.random() < dt * 6) fx.smoke(e.pos.clone().setY(0.5), 1);
      if (e.deadT > 6) e.pos.y -= dt * 0.4;
      if (e.deadT > 9) { scene.remove(e.obj); enemies.splice(i, 1); }
      continue;
    }
    const T = e.T;
    if (e.state === 'move') {
      const tgt = e.path[0];
      const d = tgt.clone().sub(e.pos).setY(0); const dist = d.length();
      if (dist < 0.15) { e.path.shift(); if (!e.path.length) { e.state = 'attack'; e.vel.set(0, 0, 0); } continue; }
      const spd = T.speed * (e.slow > 0 ? 0.4 : 1);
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
      e.obj.rotation.y += dy * Math.min(1, dt * 4);
      for (const w of e.wheels) w.rotation.z -= e.vel.length() * dt / 0.22;
      e.m.position.y = Math.abs(Math.sin(S.time * 7 + e.wobble)) * 0.02;
      e.m.rotation.x = Math.sin(S.time * 3.5 + e.wobble) * 0.015;
    } else if (e.state === 'attack') {
      // kaleye dön
      const look = T.kind === 'melee' ? new THREE.Vector3(e.pos.x, 0, -1) : new THREE.Vector3(0, 0, 0);
      const yaw = faceYaw(look.x - e.pos.x, look.z - e.pos.z);
      let dy = yaw - e.obj.rotation.y; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); e.obj.rotation.y += dy * Math.min(1, dt * 3);
      if (T.kind === 'melee') {
        e.reload -= dt;
        if (e.ramNode) e.ramNode.position.x = e.ramNode.userData.x0 + Math.max(0, Math.sin(S.time * 4 + e.wobble)) * 0.35;
        if (e.reload <= 0) {
          e.reload = 1;
          const p = new THREE.Vector3(e.pos.x + rand(-0.3, 0.3), rand(0.3, 0.9), 0.6);
          castleHit(p, T.dps, T.dps > 6);
        }
      } else {
        e.reload -= dt;
        if (e.reload <= 0) { e.reload = T.reload * rand(0.85, 1.15); enemyFire(e); }
      }
    }
    if (e.armSwing > 0 && e.arm) {
      e.armSwing = Math.max(0, e.armSwing - dt * 1.4);
      const k = e.armSwing > 0.75 ? (1 - e.armSwing) / 0.25 : e.armSwing / 0.75;
      e.arm.rotation.z = e.arm.userData.rz - k * 1.6;
    }
    if (e.slow > 0) e.slow -= dt;
    if (e.flash > 0) e.flash -= dt;
  }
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
    if (t.reload <= 0 && Math.abs(dy) < 0.25) {
      t.reload = 1.7;
      const tt = Math.sqrt(bd) / 26;
      const to = best.pos.clone().addScaledVector(best.vel, tt).setY(best.T.h);
      spawnProj({ kind: 'bolt', owner: 'p', pos: t.pos.clone(), vel: solveVel(t.pos, to, tt), mesh: makeBolt(0.6), dmg: 9 * (1 + 0.15 * (S.wave - 1)) ** 0.5 * 1.4, tmax: tt + 1 });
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
  return outer && !inner && !(ax < 0.75 && zz > 0);
};
function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.t += dt; p.prev.copy(p.pos);
    p.vel.y -= G * dt; p.pos.addScaledVector(p.vel, dt);
    p.mesh.position.copy(p.pos);
    if (p.kind === 'bolt') p.mesh.quaternion.setFromUnitVectors(UP, tmpA.copy(p.vel).normalize());
    else if (p.spin) { p.mesh.rotation.x += p.spin.x * dt; p.mesh.rotation.y += p.spin.y * dt; }
    if (p.mesh.material === fireRockMat || (p.kind === 'rock' && U('cpow') >= 3)) { if (Math.random() < 0.6) fx.fire(p.pos, 1); }
    let done = false;
    if (p.owner === 'p') {
      if (p.kind === 'bolt') {
        for (const e of enemies) {
          if (!e.alive) continue;
          const c = tmpB.copy(e.pos); c.y += e.T.h; const cc = c.clone();
          if (segDist2(cc, p.prev, p.pos) < (e.T.r * 0.95) ** 2) { damage(e, p.dmg); done = true; break; }
        }
        if (!done && p.pos.y <= 0.02) { done = true; inMoat(p.pos) ? (fx.splash(p.pos, 6), sfx.splash(0.3)) : fx.dust(p.pos, 5); }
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
          if (d < p.rad) { damage(e, p.dmg * (d < p.rad * 0.4 ? 1 : 1 - 0.6 * (d - p.rad * 0.4) / (p.rad * 0.6)), true); e.slow = 0.8; }
        }
      }
    } else {
      if (p.t >= p.tmax) { done = true; castleHit(p.target.clone(), p.dmg, p.big); }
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
  for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [L[i], L[j]] = [L[j], L[i]]; }
  // ağır makineler biraz sonra gelsin
  L.sort((a, b) => (a === 'trebuchet' || a === 'tower' ? 1 : 0) - (b === 'trebuchet' || b === 'tower' ? 1 : 0) + rand(-0.6, 0.6));
  return L;
}
function startWave() {
  S.wave++; S.queue = waveList(S.wave); S.spawnT = 1.5; S.waveActive = true;
  S.mode = 'play'; showOnly(null);
  banner(`${S.wave}. DALGA`, waveDesc(S.queue));
  sfx.horn(); updateHud();
}
function waveDesc(q) {
  const c = {}; q.forEach(t => (c[t] = (c[t] || 0) + 1));
  return Object.entries(c).map(([t, n]) => `${n} × ${TYPES[t].name}`).join('  ·  ');
}
function updateWave(dt) {
  if (!S.waveActive) return;
  if (S.queue.length) {
    S.spawnT -= dt;
    if (S.spawnT <= 0) { spawnEnemy(S.queue.shift()); S.spawnT = Math.max(0.9, 3.4 - S.wave * 0.17) * rand(0.6, 1.4); updateHud(); }
  } else if (!enemies.some(e => e.alive)) {
    S.waveActive = false;
    const bonus = 25 + S.wave * 6; S.gold += bonus; S.score += S.wave * 100;
    if (S.wave > S.best) { S.best = S.wave; localStorage.setItem('kale_best', S.best); }
    sfx.fanfare();
    banner('Dalga püskürtüldü!', `+${bonus} altın ödül`);
    S.shopT = 2.4;
  }
}

// ---------------- Arayüz ----------------
function showOnly(id) { for (const o of ['menu', 'shop', 'over', 'pause']) $(o).classList.toggle('show', o === id); $('hud').classList.toggle('dim', !!id && id !== 'pause'); }
let bannerT = 0;
function banner(title, sub = '') { $('bTitle').textContent = title; $('bSub').textContent = sub; $('banner').classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => $('banner').classList.remove('show'), 2800); }
function updateHud() {
  $('wave').textContent = S.wave; $('gold').textContent = S.gold;
  $('left').textContent = S.queue.length + enemies.filter(e => e.alive).length;
  $('hpFill').style.width = (100 * S.hp / S.maxHp) + '%';
  $('hpText').textContent = `${Math.ceil(S.hp)} / ${S.maxHp}`;
  $('hpFill').classList.toggle('low', S.hp / S.maxHp < 0.3);
  $('oilCard').style.display = U('oil') ? '' : 'none';
}
function updateWeaponHud() {
  const st = stats();
  $('bBar').style.width = (100 * (1 - S.bReload / st.bRel)) + '%';
  $('cBar').style.width = (100 * (1 - S.cReload / st.cRel)) + '%';
  $('bCard').classList.toggle('ready', S.bReload <= 0); $('cCard').classList.toggle('ready', S.cReload <= 0);
  if (U('oil')) { $('oBar').style.width = (100 * (1 - S.oilCd / st.oilCd)) + '%'; $('oilCard').classList.toggle('ready', S.oilCd <= 0); }
}
function openShop() {
  S.mode = 'shop'; showOnly('shop'); renderShop();
}
function renderShop() {
  $('shopGold').textContent = S.gold; $('shopWave').textContent = S.wave + 1;
  $('shopHp').textContent = `${Math.ceil(S.hp)} / ${S.maxHp}`;
  const list = $('shopList'); list.innerHTML = '';
  const repairCost = 25 + 4 * S.wave;
  const card = (name, desc, lvl, max, cost, can, onBuy) => {
    const d = document.createElement('button'); d.className = 'card';
    const maxed = max && lvl >= max;
    d.disabled = maxed || !can || S.gold < cost;
    d.innerHTML = `<div class="cName">${name}</div><div class="cDesc">${desc}</div>` +
      (max ? `<div class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < lvl ? 'on' : ''}"></i>`).join('')}</div>` : '<div class="pips"></div>') +
      `<div class="cCost">${maxed ? 'EN ÜST SEVİYE' : '🪙 ' + cost}</div>`;
    d.onclick = () => { if (S.gold < cost) return; S.gold -= cost; onBuy(); sfx.coin(); renderShop(); updateHud(); };
    list.appendChild(d);
  };
  card('Onarım', 'Surları 30 dayanıklılık onar', 0, 0, repairCost, S.hp < S.maxHp, () => { S.hp = Math.min(S.maxHp, S.hp + 30); });
  for (const u of UPGRADES) card(u.name, u.desc, U(u.id), u.max, u.cost(U(u.id)), true, () => {
    S.up[u.id] = U(u.id) + 1;
    if (u.id === 'wall') { S.maxHp += 25; S.hp += 25; }
    if (u.id === 'turret') rebuildTurrets();
  });
}
function gameOver() {
  S.mode = 'over'; sfx.bad();
  for (let i = 0; i < 6; i++) setTimeout(() => { fx.dust(new THREE.Vector3(rand(-4, 4), 1, 0.5), 20); fx.debris(new THREE.Vector3(rand(-4, 4), 1.2, 0.4), 16, [0xd9b48a, 0xc49a70]); sfx.crash(0.6); }, i * 180);
  if (S.wave - 1 > S.best) { S.best = S.wave - 1; localStorage.setItem('kale_best', S.best); }
  $('oWave').textContent = S.wave; $('oKills').textContent = S.kills; $('oScore').textContent = S.score; $('oBest').textContent = S.best;
  setTimeout(() => showOnly('over'), 1400);
}
function resetGame() {
  for (const e of enemies) scene.remove(e.obj); enemies.length = 0;
  for (const p of projectiles) scene.remove(p.mesh); projectiles.length = 0;
  for (const t of turrets) scene.remove(t.m); turrets.length = 0;
  Object.assign(S, { wave: 0, gold: 60, hp: 100, maxHp: 100, kills: 0, score: 0, up: {}, queue: [], waveActive: false, bReload: 0, cReload: 0, oilCd: 0 });
  updateHud();
}

// ---------------- Girdi ----------------
const mouse = new THREE.Vector2(0, -0.2), ray = new THREE.Raycaster(), groundPlane = new THREE.Plane(UP, 0);
addEventListener('mousemove', e => { mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); });
renderer.domElement.addEventListener('mousedown', e => {
  audioInit();
  if (S.mode !== 'play') return;
  if (e.button === 0) { S.mouseL = true; fireBallista(); }
  if (e.button === 2) { S.mouseR = true; fireCatapult(); }
});
addEventListener('mouseup', e => { if (e.button === 0) S.mouseL = false; if (e.button === 2) S.mouseR = false; });
addEventListener('contextmenu', e => e.preventDefault());
renderer.domElement.addEventListener('wheel', e => { S.camDist = clamp(S.camDist + Math.sign(e.deltaY) * 0.5, 3, 7.5); }, { passive: true });
const keys = {};
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'KeyQ' && S.mode === 'play') fireOil();
  if (e.code === 'Space' && S.mode === 'play') { fireBallista(); e.preventDefault(); }
  if (e.code === 'KeyF' && S.mode === 'play') fireCatapult();
  if (e.code === 'KeyM') { setMuted(!muted); $('muteBtn').textContent = muted ? '🔇' : '🔊'; }
  if ((e.code === 'KeyP' || e.code === 'Escape') && (S.mode === 'play' || S.mode === 'paused')) togglePause();
  if (e.code === 'Enter' && S.mode === 'shop') $('nextBtn').click();
  if (e.code === 'KeyT' && S.mode === 'play') { S.speed = S.speed === 1 ? 2 : 1; $('speedTag').style.display = S.speed > 1 ? '' : 'none'; }
});
addEventListener('keyup', e => { keys[e.code] = false; });
function togglePause() { if (S.mode === 'play') { S.mode = 'paused'; showOnly('pause'); } else { S.mode = 'play'; showOnly(null); } }

$('playBtn').onclick = () => { audioInit(); sfx.click(); resetGame(); startWave(); };
$('nextBtn').onclick = () => { sfx.click(); startWave(); };
$('againBtn').onclick = () => { sfx.click(); resetGame(); startWave(); };
$('resumeBtn').onclick = () => togglePause();
$('quitBtn').onclick = () => { resetGame(); S.mode = 'menu'; showOnly('menu'); $('menuBest').textContent = S.best; };
$('muteBtn').onclick = () => { setMuted(!muted); $('muteBtn').textContent = muted ? '🔇' : '🔊'; };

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
    camera.position.set(Math.sin(a) * 27, 12, Math.cos(a) * 27 - 5); camera.lookAt(0, 1.5, -5); return;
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
  step(Math.min(clock.getDelta(), 0.05));
  renderer.render(scene, camera);
}
function step(dt) {
  const playing = S.mode === 'play' || S.mode === 'over';
  if (S.mode === 'play') dt *= S.speed;
  S.time += dt;
  if (playing) {
    const st = stats();
    S.bReload = Math.max(0, S.bReload - dt); S.cReload = Math.max(0, S.cReload - dt); S.oilCd = Math.max(0, S.oilCd - dt);
    if (S.mode === 'play') {
      if (S.mouseL || keys.Space) fireBallista();
      if (S.mouseR) fireCatapult();
      updateWave(dt);
      if (S.shopT > 0 && !S.waveActive) { S.shopT -= dt; if (S.shopT <= 0) openShop(); }
    }
    updateEnemies(dt); updateTurrets(dt); updateProjectiles(dt); updateRings(dt);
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
  if (S.mode === 'play' || S.mode === 'shop') updateAim(dt);
  else if (aimRing) aimRing.visible = aimRingC.visible = aimLine.visible = false;
  // su dalgalanması
  for (const w of W.waters) w.position.y = 0.02 + Math.sin(S.time * 1.5) * 0.006;
  fx.update(dt); updateFloaters(dt); updateCamera(dt);
}

// ---------------- Başlat ----------------
loadAll(p => ($('loadBar').style.width = (p * 100) + '%')).then(() => {
  W = buildWorld(scene); fx = new Particles(scene); setupPlayer();
  $('loading').classList.add('hide'); setTimeout(() => $('loading').classList.add('gone'), 700); $('menuBest').textContent = S.best;
  S.mode = 'menu'; showOnly('menu'); resetGame();
  // test/ekran görüntüsü kipi: #shot
  if (location.hash.includes('shot')) {
    resetGame(); startWave(); S.gold = 999; S.up = { turret: 2, oil: 1 }; rebuildTurrets(); updateHud();
    const types = ['ram', 'ballista', 'catapult', 'tower', 'trebuchet'];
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
      if (i % 6 === 0) { const t = enemies.filter(e => e.alive).sort((a, b) => a.pos.z - b.pos.z)[0]; if (t) { updateCamera(0.05); const p = t.pos.clone().setY(0).project(camera); mouse.set(p.x, p.y); updateAim(0.05); fireBallista(); fireCatapult(); } }
      step(0.05);
      if (S.mode === 'shop' && location.hash.includes('cont')) startWave();
    }
    console.log('SIM', JSON.stringify({ wave: S.wave, hp: S.hp, gold: S.gold, kills: S.kills, mode: S.mode, alive: enemies.filter(e => e.alive).length, q: S.queue.length }));
  }
  loop();
}).catch(err => { $('loadText').textContent = 'Yükleme hatası: ' + err.message; console.error(err); });
