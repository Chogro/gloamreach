// Boot, renderer, post-processing and the main loop
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { G, on, emit, clamp, tickTimers } from './util.js';
import { initDesktop } from './desktop.js';
import { buildWorld, updateWorld, setGrassCount, fires, W } from './world.js';
import { initFx, updateFx, setParticleScale, fire, smoke } from './fx.js';
import { initLoot, updateLoot, ground, removeLoot } from './loot.js';
import { P, S, newGame, loadProfile, localSave, connectCloud, save, wipeSave, QUESTS } from './game.js';
import { initEnemies, updateEnemies, updateNPCs, relevelEnemies } from './enemies.js';
import { initPlayer, updatePlayer, onMouseMove, onMouseDown, onMouseUp, onKey, player as pl, keys, refreshWeapon } from './player.js';
import { initUI, updateHUD, toggleBook, closeUI, openPause, lockPointer, loadSettings, updateQuestTracker, hudVisible } from './ui.js';
import { initAudio, updateAudio, sfx } from './audio.js';
import { buildVillage2, initVillagers, updateVillage } from './village.js';
import { buildValley, updateValley, updateValleyAlways, resetEvents } from './valley.js';
import { buildDungeon, tagOutdoor, updateDungeon } from './dungeon.js';
import { buildQuests, updateQuests } from './quests.js';
import { updateContent } from './content.js';

const $ = id => document.getElementById(id);
const frame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
function progress(txt, k) { $('loadTxt').textContent = txt; $('loadBar').style.width = (k * 100) + '%'; }

let renderer, scene, camera, composer, bloom, grade, clock;
const QUAL = {
  high: { pr: 1.5, shadow: 2048, grass: 85000, bloom: true },
  medium: { pr: 1, shadow: 1024, grass: 48000, bloom: true },
  low: { pr: 0.75, shadow: 0, grass: 20000, bloom: false },
};

async function boot() {
  loadSettings();
  progress('Kindling the lanterns…', 0.05);
  await frame();
  const canvas = $('c');
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  } catch (e) {
    progress('Your browser could not start WebGL, which this game needs. Try another browser or enable hardware acceleration.', 0);
    return;
  }
  G.renderer = renderer;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(G.settings.fov, innerWidth / innerHeight, 0.05, 2600);
  scene.add(camera);
  G.scene = scene; G.camera = camera;

  progress('Raising the hills and carving the rivers…', 0.15);
  await frame();
  await buildWorld(scene, renderer, G.settings.quality, async (t, k) => { progress(t, k); await frame(); });
  buildVillage2(scene);
  progress('Stocking the mere and sowing the herbs…', 0.56);
  await frame();
  buildValley(scene, camera);
  tagOutdoor(scene);
  buildDungeon(scene);
  buildQuests(scene);
  progress('Waking the creatures of the wild…', 0.6);
  await frame();
  initFx(scene);
  initLoot(scene);
  newGame();
  initEnemies(scene);
  initVillagers();
  initUI();
  initPlayer(camera);

  // post-processing
  progress('Polishing the starlight…', 0.8);
  await frame();
  const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.5, 0.55, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  grade = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uLow: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform float uTime; uniform float uLow; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){
        vec4 c = texture2D(tDiffuse, vUv);
        float l = dot(c.rgb, vec3(0.299,0.587,0.114));
        c.rgb = mix(vec3(l), c.rgb, 1.08 - uLow*0.7);
        c.rgb = (c.rgb - 0.5) * 1.04 + 0.5;
        vec2 d = vUv - 0.5; float v = smoothstep(0.85, 0.25, length(d * vec2(1.15, 1.0)));
        c.rgb *= mix(0.62, 1.0, v);
        c.rgb += (h(vUv * 917.0 + uTime) - 0.5) * 0.018;
        gl_FragColor = vec4(c.rgb, 1.0);
      }`,
  });
  composer.addPass(grade);
  applyQuality();
  onResize();
  addEventListener('resize', onResize);
  on('settings', () => { applyQuality(); camera.fov = G.settings.fov; camera.updateProjectionMatrix(); });

  bindInput();
  if (location.hostname === 'localhost' || location.search.includes('gltest')) window.__g = { G, P, S, pl, camera, scene, renderer, W, start, keys };
  // first frames to compile shaders
  updateWorld(0, camera, scene);
  titleCamera(0);
  renderer.compile(scene, camera);
  composer.render();
  progress('Ready', 1);
  await frame();
  $('loading').classList.add('hidden');
  showTitle();
  initDesktop(() => save());
  window.addEventListener('beforeunload', () => save());
  clock = new THREE.Clock();
  loop();
}

function applyQuality() {
  const q = QUAL[G.settings.quality] || QUAL.high;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, q.pr));
  composer.setPixelRatio(Math.min(devicePixelRatio || 1, q.pr));
  W.sun.castShadow = q.shadow > 0;
  if (q.shadow && W.sun.shadow.mapSize.x !== q.shadow) { W.sun.shadow.mapSize.set(q.shadow, q.shadow); if (W.sun.shadow.map) { W.sun.shadow.map.dispose(); W.sun.shadow.map = null; } }
  bloom.enabled = q.bloom;
  setGrassCount(q.grass);
  onResize();
}
function onResize() {
  if (!renderer) return;
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  setParticleScale(h * renderer.getPixelRatio(), camera.fov);
}

// ---------- title & start ----------
let cloudSave = null;
function showTitle() {
  $('title').classList.remove('hidden');
  const local = localSave();
  const upd = () => {
    const s = [local, cloudSave].filter(Boolean).sort((a, b) => (b.t || 0) - (a.t || 0))[0];
    const btn = $('btnContinue');
    btn.hidden = !s;
    G.bestSave = s;
    if (s) {
      const lv = Object.values(s.xp || {}).length;
      const done = Object.values(s.quests || {}).filter(q => q.s === 'done').length;
      $('saveNote').textContent = `Saved hero: ${done} of ${QUESTS.length} quests complete · ${Math.round((s.played || 0) / 60)} minutes played`;
    }
  };
  upd();
  connectCloud().then(c => { if (c) { cloudSave = c; upd(); } });
  $('btnNew').onclick = () => { if (G.bestSave && !confirmNew()) return; start(null); };
  $('btnContinue').onclick = () => start(G.bestSave);
  $('btnCtl').onclick = () => $('ctlBox').classList.toggle('hidden');
}
let newArmed = false;
function confirmNew() {
  if (newArmed) return true;
  newArmed = true;
  $('btnNew').textContent = 'Erase saved hero and begin?';
  setTimeout(() => { newArmed = false; $('btnNew').textContent = 'New journey'; }, 4000);
  return false;
}
function start(data) {
  initAudio();
  sfx('quest');
  if (data) { loadProfile(data); G.tod = typeof data.tod === 'number' ? data.tod : 0.33; }
  else { newGame(); G.tod = 0.3; }
  for (const o of ground.slice()) removeLoot(o);
  resetEvents();
  relevelEnemies(true);
  initPlayer(camera);
  pl.dead = false; pl.cds = {}; pl.hot = [];
  if (!data) { pl.life = S.maxLife; pl.mana = S.maxMana; pl.yaw = 0.165; pl.pitch = -0.05; }
  refreshWeapon();
  $('title').classList.add('hidden');
  hudVisible(true);
  G.started = true; G.paused = false; G.ui = null;
  updateQuestTracker();
  emit('msg', data ? 'Welcome back to Gloamreach.' : 'Welcome to Hearthmere. Elder Maren waits by the well (look for the gold marker).', 'quest');
  if (!data) emit('msg', 'Press E to talk, Tab for your hero, skills and map, Esc to pause.');
  lockPointer();
  save();
}
on('abandon', () => {
  wipeSave();
  G.bestSave = null;
  closeUI();
  start(null);
});

// ---------- input ----------
function bindInput() {
  const canvas = $('c');
  addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mousedown', e => {
    if (!G.started || G.ui) return;
    if (!document.pointerLockElement && !G.freeLook) { lockPointer(); return; }
    onMouseDown(e);
  });
  addEventListener('mouseup', onMouseUp);
  addEventListener('contextmenu', e => { if (G.started) e.preventDefault(); });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement) { $('resume').classList.add('hidden'); return; }
    pl.mouseDown = pl.rmb = false;
    for (const k in keys) keys[k] = false;
    if (G.started && !G.ui && !pl.dead) openPause();
  });
  document.addEventListener('pointerlockerror', () => { if (G.started && !G.ui) $('resume').classList.remove('hidden'); });
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (['Tab', 'Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
    if (!G.started) return;
    const c = e.code;
    if (c === 'Escape') { if (G.ui && G.ui !== 'death') closeUI(); else if (!G.ui) openPause(); return; }
    if (G.ui === 'death') return;
    if (e.repeat) { keys[c] = true; return; }
    if (c === 'Tab') { if (!G.ui || G.ui === 'book') toggleBook(); return; }
    if (G.ui === 'dialog' && /^Digit[1-9]$/.test(c)) { const b = document.querySelectorAll('#dlgOpts .opt')[+c[5] - 1]; if (b) b.click(); return; }
    onKey(c, true);
  });
  addEventListener('keyup', e => onKey(e.code, false));
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; pl.mouseDown = pl.rmb = false; });
  document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
  addEventListener('pagehide', () => save());
  setInterval(() => { if (G.started && !pl.dead) save(); }, 30000);
}

// ---------- loop ----------
function titleCamera(dt) {
  const a = G.t * 0.035 + 0.6;
  camera.position.set(Math.cos(a) * 34, 14 + Math.sin(G.t * 0.1) * 2, Math.sin(a) * 34);
  camera.lookAt(0, 5, 0);
}
let frames = 0;
const _v = new THREE.Vector3();
function loop() {
  requestAnimationFrame(loop);
  let dt = Math.min(clock.getDelta(), 0.05);
  G.t += dt;
  frames++;
  const live = G.started && !G.paused;
  if (live) {
    tickTimers(dt);
    updatePlayer(dt);
    camera.updateMatrixWorld(); // labels and health bars project with this frame's view, not the last one
    updateEnemies(dt);
    updateContent(dt);
    updateVillage(dt);
    updateValley(dt);
    updateDungeon(dt);
    updateQuests(dt);
    P.played = (P.played || 0) + dt;
  } else if (!G.started) titleCamera(dt);
  if (G.started) updateLoot(live ? dt : 0, camera);
  updateNPCs(live ? dt : 0, camera);
  updateWorld(dt, camera, scene);
  updateValleyAlways(dt);
  // fires & chimney smoke
  if (live || !G.started) {
    for (const f of fires) {
      if (f.ref) { if (frames < 3) continue; _v.set(f.lx, f.ly, f.lz); f.ref.localToWorld(_v); f.x = _v.x; f.y = _v.y; f.z = _v.z; f.ref = null; }
      const d = camera.position.distanceTo(_v.set(f.x, f.y, f.z));
      if (d > 120) continue;
      if (f.smoke) { if (Math.random() < 0.08) smoke(f.x, f.y, f.z); }
      else { fire(f.x, f.y, f.z, f.s, f.embers); if (d < 60) fire(f.x, f.y, f.z, f.s, false); }
    }
  }
  updateFx(live || !G.started ? dt : 0, camera);
  updateHUD(dt);
  updateAudio(dt, W.night, pl.combatT > 0, G.wet || 0, G.indoor);
  grade.uniforms.uTime.value = G.t % 100;
  grade.uniforms.uLow.value = G.started && !pl.dead ? clamp(1 - pl.life / S.maxLife / 0.3, 0, 1) : pl.dead ? 1 : 0;
  composer.render();
}

boot().catch(e => { console.error(e); progress('Something went wrong while loading: ' + e.message, 0); });
