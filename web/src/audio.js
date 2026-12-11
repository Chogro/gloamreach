// Synthesised sound: effects, wind, birds, crickets and a quiet ambient score
import { G, rr, pick } from './util.js';

let ctx, master, sfxBus, musicBus, ambBus, noiseBuf;
export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
  master = ctx.createGain(); master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.connect(master);
  sfxBus = ctx.createGain(); sfxBus.connect(comp);
  musicBus = ctx.createGain(); musicBus.connect(comp);
  ambBus = ctx.createGain(); ambBus.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  setVolumes();
  startAmbience();
}
export function setVolumes() {
  if (!ctx) return;
  master.gain.value = G.settings.vol;
  musicBus.gain.value = G.settings.music * 0.5;
  ambBus.gain.value = 0.5;
}
const now = () => ctx.currentTime;
function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function noise(t, dur, f0, f1, q, peak, type = 'bandpass', bus = sfxBus) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, peak, dur);
  s.connect(f); f.connect(g); g.connect(bus);
  s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(t, dur, f0, f1, type, peak, bus = sfxBus, a = 0.005) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); env(g, t, a, peak, dur);
  o.connect(g); g.connect(bus); o.start(t); o.stop(t + a + dur + 0.05);
}
const S = {
  swing: () => noise(now(), 0.18, 900, 2600, 1.2, 0.25),
  heavy: () => { noise(now(), 0.3, 500, 1800, 1, 0.35); tone(now(), 0.25, 140, 60, 'sine', 0.2); },
  hit: () => { const t = now(); noise(t, 0.12, 1800, 400, 0.8, 0.45); tone(t, 0.14, 180, 70, 'triangle', 0.35); },
  crit: () => { const t = now(); noise(t, 0.2, 3000, 500, 0.7, 0.5); tone(t, 0.2, 240, 60, 'sawtooth', 0.25); tone(t + 0.02, 0.25, 1400, 900, 'sine', 0.12); },
  hurt: () => { const t = now(); tone(t, 0.18, 220, 110, 'sawtooth', 0.15); noise(t, 0.15, 800, 300, 1, 0.3); },
  fire: () => { const t = now(); noise(t, 0.35, 400, 2000, 0.7, 0.3); tone(t, 0.3, 300, 600, 'sine', 0.06); },
  boom: () => { const t = now(); noise(t, 0.6, 1400, 120, 0.6, 0.5, 'lowpass'); tone(t, 0.5, 120, 40, 'sine', 0.5); },
  frost: () => { const t = now(); for (let i = 0; i < 5; i++) tone(t + i * 0.03, 0.6, 1800 + i * 330, 2600 + i * 200, 'sine', 0.05); noise(t, 0.5, 5000, 2000, 2, 0.2, 'highpass'); },
  slam: () => { const t = now(); tone(t, 0.6, 90, 30, 'sine', 0.8); noise(t, 0.7, 600, 80, 0.5, 0.6, 'lowpass'); },
  zap: () => { const t = now(); for (let i = 0; i < 6; i++) noise(t + i * 0.025, 0.06, 4000, 1500, 3, 0.25); tone(t, 0.25, 900, 120, 'square', 0.08); },
  heal: () => { const t = now(); [523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.07, 0.6, f, f, 'sine', 0.1)); },
  chop: () => { const t = now(); tone(t, 0.08, 300, 120, 'triangle', 0.45); noise(t, 0.09, 1200, 500, 2, 0.35); },
  timber: () => { const t = now(); noise(t, 1.2, 300, 80, 0.5, 0.5, 'lowpass'); tone(t + 0.3, 0.6, 90, 40, 'sine', 0.5); },
  mine: () => { const t = now(); tone(t, 0.25, 2400, 2100, 'square', 0.08); tone(t, 0.3, 1600, 1500, 'triangle', 0.2); noise(t, 0.06, 4000, 2000, 1, 0.3); },
  pickup: () => { const t = now(); tone(t, 0.12, 880, 880, 'triangle', 0.15); tone(t + 0.06, 0.18, 1320, 1320, 'triangle', 0.12); },
  coin: () => { const t = now(); tone(t, 0.1, 2000, 2000, 'square', 0.05); tone(t + 0.05, 0.25, 2600, 2600, 'square', 0.05); },
  legend: () => { const t = now(); [392, 523, 659, 784, 1046].forEach((f, i) => tone(t + i * 0.09, 1.2, f, f, 'triangle', 0.12)); noise(t, 1.5, 6000, 3000, 1, 0.1, 'highpass'); },
  level: () => { const t = now(); [523, 659, 784, 1046, 1318].forEach((f, i) => { tone(t + i * 0.1, 0.9, f, f, 'triangle', 0.16); tone(t + i * 0.1, 0.9, f * 2, f * 2, 'sine', 0.05); }); },
  quest: () => { const t = now(); [392, 494, 587, 784].forEach((f, i) => tone(t + i * 0.16, 1, f, f, 'sine', 0.16)); },
  step: () => noise(now(), 0.07, 700, 250, 1, 0.08, 'lowpass'),
  splash: () => noise(now(), 0.25, 1500, 500, 0.8, 0.12),
  jump: () => noise(now(), 0.12, 500, 300, 1, 0.1),
  click: () => tone(now(), 0.05, 1200, 900, 'triangle', 0.08),
  chest: () => { const t = now(); tone(t, 0.4, 160, 260, 'sawtooth', 0.06); noise(t, 0.3, 600, 1200, 2, 0.15); },
  growl: () => { const t = now(); tone(t, 0.5, 90, 70, 'sawtooth', 0.12); noise(t, 0.5, 300, 200, 4, 0.12); },
  roar: () => { const t = now(); tone(t, 1.4, 70, 40, 'sawtooth', 0.35); noise(t, 1.4, 500, 120, 1.5, 0.4, 'lowpass'); },
  death: () => { const t = now(); tone(t, 1.5, 300, 50, 'sawtooth', 0.2); },
  eat: () => { const t = now(); for (let i = 0; i < 3; i++) noise(t + i * 0.13, 0.07, 1400, 700, 2, 0.12); },
  sizzle: () => { const t = now(); noise(t, 0.9, 5200, 3800, 1.2, 0.14, 'highpass'); noise(t + 0.2, 0.6, 3000, 2500, 2, 0.06); },
  brew: () => { const t = now(); for (let i = 0; i < 6; i++) tone(t + i * 0.09 + Math.random() * 0.04, 0.12, 300 + Math.random() * 300, 700 + Math.random() * 400, 'sine', 0.07); },
  shrine: () => { const t = now(); [330, 415, 494, 659, 830].forEach((f, i) => tone(t + i * 0.12, 1.6, f, f, 'sine', 0.09)); noise(t, 1.6, 7000, 4000, 1, 0.06, 'highpass'); },
  reel: () => { const t = now(); for (let i = 0; i < 8; i++) tone(t + i * 0.04, 0.03, 2400, 2200, 'square', 0.03); noise(t + 0.3, 0.3, 1600, 600, 0.8, 0.16); },
  bell: () => { const t = now(); [392, 784, 1175, 1568].forEach((f, i) => tone(t, 2.6 / (i + 1), f, f * 0.998, 'sine', 0.16 / (i + 1), sfxBus, 0.003)); },
  thunder: () => { const t = now(); noise(t, 3.2, 300, 60, 0.6, 0.7, 'lowpass'); noise(t + 0.15, 1.2, 900, 120, 0.5, 0.35, 'lowpass'); tone(t, 2.4, 55, 30, 'sine', 0.35); },
  curse: () => { const t = now(); tone(t, 1.4, 220, 110, 'sawtooth', 0.1); tone(t, 1.4, 233, 104, 'sawtooth', 0.1); noise(t, 1.2, 400, 1600, 3, 0.15); },
  door: () => { const t = now(); noise(t, 0.6, 300, 120, 1, 0.3, 'lowpass'); tone(t + 0.05, 0.5, 70, 50, 'sine', 0.3); },
  deny: () => { const t = now(); tone(t, 0.12, 200, 180, 'square', 0.08); tone(t + 0.1, 0.15, 150, 140, 'square', 0.08); },
};
export function sfx(name) { if (!ctx || ctx.state !== 'running') return; try { S[name](); } catch (e) { } }

// ----- ambience -----
let windGain, windFilter, rainGain;
function startAmbience() {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 400; windFilter.Q.value = 0.6;
  windGain = ctx.createGain(); windGain.gain.value = 0.05;
  s.connect(windFilter); windFilter.connect(windGain); windGain.connect(ambBus); s.start();
  // rain: a second, brighter hiss that fades in with the weather
  const r = ctx.createBufferSource(); r.buffer = noiseBuf; r.loop = true; r.playbackRate.value = 0.83;
  const rf = ctx.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 1400;
  const rf2 = ctx.createBiquadFilter(); rf2.type = 'lowpass'; rf2.frequency.value = 7000;
  rainGain = ctx.createGain(); rainGain.gain.value = 0;
  r.connect(rf); rf.connect(rf2); rf2.connect(rainGain); rainGain.connect(ambBus); r.start();
}
let dripT = 1;
let birdT = 3, cricketT = 2, musicT = 4, chord = 0;
const CHORDS = [[146.8, 174.6, 220, 293.7], [116.5, 146.8, 174.6, 233.1], [130.8, 164.8, 196, 261.6], [110, 146.8, 164.8, 220], [98, 146.8, 196, 246.9]];
export function updateAudio(dt, night, combat, wet = 0, indoor = false) {
  if (!ctx || ctx.state !== 'running') return;
  const t = now();
  windFilter.frequency.setTargetAtTime(indoor ? 180 + Math.sin(t * 0.1) * 40 : 300 + Math.sin(t * 0.13) * 150 + Math.sin(t * 0.31) * 80, t, 0.5);
  windGain.gain.setTargetAtTime(indoor ? 0.035 : 0.04 + Math.sin(t * 0.21) * 0.02 + 0.02 + wet * 0.03, t, 0.5);
  rainGain.gain.setTargetAtTime(indoor ? 0 : wet * 0.11, t, 0.8);
  if (indoor && (dripT -= dt) < 0) { dripT = rr(0.8, 3.5); const f = rr(900, 1800); tone(t, 0.09, f, f * 1.6, 'sine', 0.025, ambBus); }
  birdT -= dt; cricketT -= dt; musicT -= dt;
  if (birdT < 0) {
    birdT = rr(2, 7);
    if (night < 0.5 && G.started && !indoor && wet < 0.4) { const f = rr(2200, 3600), n = 2 + (Math.random() * 4 | 0); for (let i = 0; i < n; i++) tone(t + i * 0.11, 0.08, f, f * rr(1.1, 1.4), 'sine', 0.035, ambBus); }
  }
  if (cricketT < 0) {
    cricketT = rr(0.6, 1.6);
    if (night > 0.5 && !indoor && wet < 0.5) for (let i = 0; i < 3; i++) tone(t + i * 0.05, 0.03, 4400, 4300, 'square', 0.006, ambBus);
  }
  if (musicT < 0) {
    musicT = 9;
    chord = (chord + (Math.random() < 0.7 ? 1 : 2)) % CHORDS.length;
    const c = CHORDS[chord];
    c.forEach((f, i) => {
      const o = ctx.createOscillator(); o.type = i === 0 ? 'sine' : 'triangle';
      o.frequency.value = f * (combat ? 1 : 1);
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 1.003;
      const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 / (i * 0.5 + 1), t + 3); g.gain.linearRampToValueAtTime(0.0001, t + 10);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
      o.connect(lp); o2.connect(lp); lp.connect(g); g.connect(musicBus);
      o.start(t); o2.start(t); o.stop(t + 10.2); o2.stop(t + 10.2);
    });
    if (Math.random() < 0.6) {
      const m = pick(c) * 2; [0, 1.4, 2.4].forEach((d, i) => tone(t + 2 + d, 1.4, m * [1, 1.125, 0.89][i], m * [1, 1.125, 0.89][i], 'sine', 0.025, musicBus, 0.2));
    }
  }
}
