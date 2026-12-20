// WebAudio ile anlık üretilen ortaçağ müziği. mood: 'calm' | 'battle' | 'boss' | 'night'
import { audio } from './fx.js';

// D dorian dizisi (Re–Mi–Fa–Sol–La–Si–Do)
const SCALE = [0, 2, 3, 5, 7, 9, 10];
const ROOT = 146.83; // D3
const freq = (deg, oct = 0) => ROOT * Math.pow(2, (SCALE[((deg % 7) + 7) % 7] + 12 * (oct + Math.floor(deg / 7))) / 12);

let bus = null, drone = null, timer = null, step = 0, nextT = 0, mood = 'calm', vol = 0.5;
let phrase = [];

function makePhrase() {
  // basit, kulakta kalan 16 adımlık melodi: önce yürüyüş, sonra kapanış
  const p = []; let d = Math.floor(Math.random() * 3);
  for (let i = 0; i < 16; i++) {
    if (i % 4 === 3 && Math.random() < 0.5) { p.push(null); continue; }
    d += [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)];
    d = Math.max(-2, Math.min(9, d));
    p.push(i === 15 ? 0 : d);
  }
  return p;
}

function pluck(t, f, dur, gain, type = 'triangle') {
  const { ctx } = audio();
  const o = ctx.createOscillator(), g = ctx.createGain(), flt = ctx.createBiquadFilter();
  o.type = type; o.frequency.value = f; flt.type = 'lowpass'; flt.frequency.setValueAtTime(f * 6, t); flt.frequency.exponentialRampToValueAtTime(f * 1.5, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(flt).connect(g).connect(bus); o.start(t); o.stop(t + dur + 0.05);
}
function drum(t, low, gain) {
  const { ctx, noiseBuf } = audio();
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(low ? 95 : 180, t); o.frequency.exponentialRampToValueAtTime(low ? 42 : 90, t + 0.25);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(bus); o.start(t); o.stop(t + 0.35);
  const n = ctx.createBufferSource(); n.buffer = noiseBuf; const nf = ctx.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = low ? 400 : 2500;
  const ng = ctx.createGain(); ng.gain.setValueAtTime(gain * 0.5, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  n.connect(nf).connect(ng).connect(bus); n.start(t); n.stop(t + 0.15);
}

function schedule() {
  const { ctx } = audio(); if (!ctx) return;
  const bpm = { calm: 84, night: 70, battle: 132, boss: 112 }[mood];
  const sp = 60 / bpm / 2; // sekizlik
  while (nextT < ctx.currentTime + 0.25) {
    const t = nextT, i = step % 16, bar = Math.floor(step / 16);
    if (i === 0 && bar % 2 === 0) phrase = makePhrase();
    const m = mood;
    // melodi
    const deg = phrase[i];
    if (deg !== null && deg !== undefined) {
      const oct = m === 'boss' ? -1 : 0;
      if (m !== 'night' || i % 2 === 0) pluck(t, freq(deg, oct + 1), m === 'battle' ? 0.25 : 0.45, m === 'night' ? 0.05 : 0.08);
      if (m === 'boss' && i % 4 === 0) pluck(t, freq(deg + 2, oct + 1), 0.4, 0.05, 'sawtooth');
    }
    // bas / akor
    if (i % 8 === 0) { const b = [0, 3, 4, 0][bar % 4]; pluck(t, freq(b, -1), sp * 7, 0.07, 'sawtooth'); pluck(t, freq(b + 4, -1), sp * 7, 0.035); }
    // davullar
    if (m === 'battle') { if (i % 4 === 0) drum(t, true, 0.35); if (i % 4 === 2) drum(t, false, 0.15); if (i % 8 === 7) drum(t, false, 0.12); }
    if (m === 'boss') { if (i % 2 === 0) drum(t, true, i % 8 === 0 ? 0.45 : 0.25); }
    if (m === 'calm' && i === 0) drum(t, true, 0.08);
    nextT += sp; step++;
  }
}

export function musicStart() {
  const { ctx, master, reverb } = audio(); if (!ctx || bus) return;
  bus = ctx.createGain(); bus.gain.value = vol * 0.6; bus.connect(master); if (reverb) bus.connect(reverb);
  // gaydaya benzer dron: re ve la
  drone = ctx.createGain(); drone.gain.value = 0.0001; drone.connect(bus);
  for (const f of [ROOT / 2, ROOT * 0.75]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; o.connect(lp).connect(drone); o.start(); }
  nextT = ctx.currentTime + 0.1;
  timer = setInterval(schedule, 80);
  setMood(mood);
}
export function setMood(m) {
  mood = m;
  const { ctx } = audio(); if (!ctx || !drone) return;
  drone.gain.setTargetAtTime({ calm: 0.025, night: 0.03, battle: 0.02, boss: 0.05 }[m], ctx.currentTime, 1);
}
export function setMusicVolume(v) { vol = v; const { ctx } = audio(); if (bus && ctx) bus.gain.setTargetAtTime(v * 0.6, ctx.currentTime, 0.3); }
export const musicVolume = () => vol;
