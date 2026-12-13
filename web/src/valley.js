// The living valley: fishing, herbs, shrines, the Ninefold Stones, buried treasure, cursed chests,
// world events (night wolf raids, wisp swarms), weather, fireflies and the shared torch-light pool
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, rr, ri, pick, clamp, lerp, smoothstep, emit, on, after, mulberry32 } from './util.js';
import { W, LOC, terrainHeight, groundAt, addCollider, pathDist, WATER } from './world.js';
import { boxGeo } from './textures.js';
import { P, S, lvl, addXp, save, combatLevel } from './game.js';
import { rollCatch, catchFish, HERB, SHRINES, useShrine, shrineReady, MAPS, cacheLoot, readLore, bump, gainMap, BY_ID } from './content.js';
import { spawnAt, despawn, spawnAlpha } from './enemies.js';
import { dropItem, dropGold } from './loot.js';
import { makeItem, makeSetItem, rollRarity } from './items.js';
import { openStones, showLore } from './panels.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';

let scene, cam;
const _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const say = (t, c = '') => emit('msg', t, c);

// ---------- fishing ----------
export const fishSpots = [];
let bobber, ringGeo, ringMat;
function addFishSpot(x, z, deep) {
  const ring = new THREE.Mesh(ringGeo, ringMat.clone()); ring.rotation.x = -Math.PI / 2; ring.position.set(x, WATER + 0.03, z);
  scene.add(ring);
  const s = { x, z, y: WATER, deep, ring, ph: rr(0, 3), alive: true, range: 6, dot: 0.25,
    label: () => deep ? (lvl('fishing') >= 20 ? 'Fish the deep water' : 'Deep water (Fishing 20)') : 'Fish the shallows', use: () => startFishing(s) };
  fishSpots.push(s); G.spots.push(s);
}
function buildFishing() {
  ringGeo = new THREE.RingGeometry(0.55, 0.7, 24);
  ringMat = new THREE.MeshBasicMaterial({ color: 0xdfefff, transparent: true, opacity: 0.4, depthWrite: false });
  bobber = new THREE.Group();
  const top = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd8302a, roughness: 0.5 }));
  const bot = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf0ece0, roughness: 0.5 }));
  bobber.add(top, bot); bobber.visible = false; bobber.userData.keep = true; scene.add(bobber);
  const L = LOC.lake;
  const edge = a => { for (let d = 30; d < 100; d += 0.5) { const x = L.x + Math.cos(a) * d, z = L.z + Math.sin(a) * d; if (terrainHeight(x, z) > -0.3) return d; } return 60; };
  const home = Math.atan2(-L.z, -L.x);
  if (W.dock) addFishSpot(W.dock.end.x - W.dock.ux * 1.5, W.dock.end.z - W.dock.uz * 1.5, false);
  for (const off of [-0.55, -0.3, 0.32, 0.6]) { const a = home + off, d = edge(a) - 4; addFishSpot(L.x + Math.cos(a) * d, L.z + Math.sin(a) * d, false); }
  for (const off of [-0.7, -0.25, 0.2, 0.65]) { const a = home + Math.PI + off, d = edge(a) - 4; addFishSpot(L.x + Math.cos(a) * d, L.z + Math.sin(a) * d, true); }
}
function startFishing(s) {
  const pl = G.player;
  if (s.deep && lvl('fishing') < 20) { sfx('deny'); say('The deep water needs Fishing level 20. Practise in the shallows on the near shore.', 'warn'); return; }
  pl.action = { kind: 'fish', label: 'Fishing… (move to stop)', x: pl.pos.x, z: pl.pos.z, ref: s, t: 0, next: rr(2.2, 4.2), dip: 0, custom: fishTick };
  bobber.position.set(s.x + rr(-0.4, 0.4), WATER, s.z + rr(-0.4, 0.4)); bobber.visible = true;
  sfx('splash'); say('You cast your line.');
}
function fishTick(dt, a) {
  a.t += dt; a.next -= dt; a.dip = Math.max(0, a.dip - dt);
  bobber.position.y = WATER - 0.02 + Math.sin(a.t * 2.4) * 0.025 - (a.dip > 0 ? 0.12 : 0);
  if (a.next > 0) return;
  a.next = rr(2.4, 4.4);
  const k = rollCatch(a.ref.deep ? 'deeps' : 'shallows');
  if (!k) { if (Math.random() < 0.4) fx.burst(bobber.position.x, WATER + 0.05, bobber.position.z, 5, [0.7, 0.8, 0.9], { speed: 1, size: 0.08, life: 0.4 }); return; }
  a.dip = 0.35;
  fx.burst(bobber.position.x, WATER + 0.1, bobber.position.z, 18, [0.8, 0.9, 1], { speed: 2.5, size: 0.1, life: 0.6, grav: 8, normal: true });
  catchFish(k); sfx('reel');
  const pl = G.player;
  fx.floatText(`+1 ${({ perch: 'perch', trout: 'trout', eel: 'bog eel', glimmer: 'glimmerfin' })[k]}`, pl.pos.x, pl.pos.y + 1.4, pl.pos.z, 'mat');
  if (k === 'glimmer') say('A Glimmerfin! Its scales light up the water.', 'lvl');
}

// ---------- herbs: one instanced mesh per kind; picked plants shrink away until they regrow ----------
const herbs = [], herbMesh = {};
function plantGeo(kind) {
  const parts = [], col = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); const cc = new THREE.Color(c); for (let i = 0; i < n; i++) { a[i * 3] = cc.r; a[i * 3 + 1] = cc.g; a[i * 3 + 2] = cc.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
  const put = (g, c, x, y, z, rx = 0, rz = 0, s = 1) => { g = g.index ? g.toNonIndexed() : g; _q.setFromEuler(new THREE.Euler(rx, 0, rz)); _m.compose(_v.set(x, y, z), _q, _s.set(s, s, s)); g.applyMatrix4(_m); parts.push(col(g, c)); };
  const rng = mulberry32(kind.length * 31);
  if (kind === 'glowcap') for (let i = 0; i < 5; i++) {
    const x = (rng() - 0.5) * 0.7, z = (rng() - 0.5) * 0.7, h = 0.12 + rng() * 0.2;
    put(new THREE.CylinderGeometry(0.025, 0.035, h, 5), 0xd8e0d0, x, h / 2, z);
    put(new THREE.SphereGeometry(0.09 + rng() * 0.05, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), 0x7fe8ff, x, h, z, 0, 0, 1);
  }
  if (kind === 'sunpetal') for (let i = 0; i < 5; i++) {
    const x = (rng() - 0.5) * 0.7, z = (rng() - 0.5) * 0.7, h = 0.35 + rng() * 0.25;
    put(new THREE.CylinderGeometry(0.012, 0.015, h, 4), 0x4e7a2a, x, h / 2, z);
    for (let k = 0; k < 5; k++) { const a = k / 5 * 6.28; put(new THREE.SphereGeometry(0.05, 5, 4), 0xffd23a, x + Math.cos(a) * 0.05, h, z + Math.sin(a) * 0.05, 0, 0, 0.9); }
    put(new THREE.SphereGeometry(0.03, 5, 4), 0x7a4a1a, x, h + 0.01, z);
  }
  if (kind === 'bloodmoss') {
    put(new THREE.DodecahedronGeometry(0.42, 0), 0x77726a, 0, 0.12, 0, 0, 0, 1);
    for (let i = 0; i < 9; i++) { const a = rng() * 6.28, r = rng() * 0.32; put(new THREE.SphereGeometry(0.1 + rng() * 0.06, 6, 4), 0xa8241e, Math.cos(a) * r, 0.32 + rng() * 0.08, Math.sin(a) * r, 0, 0, 1); }
  }
  if (kind === 'wraithbloom') for (let i = 0; i < 4; i++) {
    const x = (rng() - 0.5) * 0.6, z = (rng() - 0.5) * 0.6, h = 0.4 + rng() * 0.3;
    put(new THREE.CylinderGeometry(0.012, 0.016, h, 4), 0x4a6a6a, x, h / 2, z);
    put(new THREE.ConeGeometry(0.08, 0.16, 6, 1, true), 0xcfe8ff, x, h, z, Math.PI, 0);
  }
  return mergeGeometries(parts);
}
function buildHerbs() {
  const rng = mulberry32(911);
  const place = (kind, cx, cz, r0, r1, n) => {
    for (let k = 0, got = 0; k < 400 && got < n; k++) {
      const a = rng() * 6.28, d = r0 + rng() * (r1 - r0), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
      const y = terrainHeight(x, z); if (y < 0.8 || pathDist(x, z) < 3 || Math.hypot(x, z) < 64) continue;
      if (herbs.some(h => (h.x - x) ** 2 + (h.z - z) ** 2 < 36)) continue;
      herbs.push({ kind, x, z, y: groundAt(x, z), rot: rng() * 6.28, alive: true, respawn: 0 }); got++;
    }
  };
  place('glowcap', LOC.forest.x, LOC.forest.z, 10, 70, 12);
  place('sunpetal', LOC.fields.x, LOC.fields.z, 5, 50, 9);
  place('sunpetal', 40, 80, 0, 30, 4);
  place('bloodmoss', LOC.quarry.x, LOC.quarry.z, 12, 36, 5);
  place('bloodmoss', LOC.lake.x, LOC.lake.z, 76, 92, 4);
  place('wraithbloom', LOC.ruins.x, LOC.ruins.z, 24, 46, 7);
  for (const kind of Object.keys(HERB)) {
    const list = herbs.filter(h => h.kind === kind);
    const glow = kind === 'glowcap' ? 0x2a9ab0 : kind === 'wraithbloom' ? 0x6a8aff : 0;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, emissive: glow, emissiveIntensity: glow ? 0.5 : 0 });
    const im = new THREE.InstancedMesh(plantGeo(kind), mat, list.length);
    im.castShadow = true; im.receiveShadow = true;
    list.forEach((h, i) => { h.idx = i; h.im = im; setHerb(h, true); });
    herbMesh[kind] = { im, mat, glow: !!glow };
    scene.add(im);
    for (const h of list) G.spots.push({ x: h.x, y: h.y, z: h.z, range: 2.4, dot: 0.35, on: () => h.alive,
      label: () => lvl('alchemy') >= HERB[h.kind].req ? `Pick ${HERB[h.kind].name}` : `${HERB[h.kind].name} (Alchemy ${HERB[h.kind].req})`, use: () => pickHerb(h) });
  }
}
function setHerb(h, alive) {
  h.alive = alive;
  _q.setFromAxisAngle(_v.set(0, 1, 0), h.rot);
  _m.compose(_v.set(h.x, h.y, h.z), _q, _s.setScalar(alive ? 1.1 : 0.0001));
  h.im.setMatrixAt(h.idx, _m); h.im.instanceMatrix.needsUpdate = true;
}
function pickHerb(h) {
  const H = HERB[h.kind];
  if (lvl('alchemy') < H.req) { sfx('deny'); say(`You need Alchemy level ${H.req} to pick ${H.name}.`, 'warn'); return; }
  const n = Math.random() < 0.25 + lvl('alchemy') * 0.006 ? 2 : 1;
  P.mats[h.kind] += n; addXp('alchemy', H.xp);
  setHerb(h, false); h.respawn = rr(90, 150);
  sfx('pickup'); fx.floatText(`+${n} ${H.name.toLowerCase()}`, h.x, h.y + 1, h.z, 'mat');
  fx.burst(h.x, h.y + 0.3, h.z, 10, [0.6, 0.9, 0.4], { speed: 1.5, size: 0.08, life: 0.6, normal: true });
  emit('inv');
}

// ---------- shrines, the Ninefold Stones, lore stones and buried treasure ----------
const shrines = [];
let stoneMat;
function buildShrines() {
  stoneMat = new THREE.MeshStandardMaterial({ color: 0x8c877e, roughness: 0.9 });
  for (const s of SHRINES) {
    const y = groundAt(s.x, s.z);
    const g = new THREE.Group(); g.position.set(s.x, y, s.z);
    const base = new THREE.Mesh(boxGeo(2.2, 0.5, 2.2), stoneMat); base.position.y = 0.2; g.add(base);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 1.2, 8), stoneMat); ped.position.y = 1.0; g.add(ped);
    for (const sx of [-0.85, 0.85]) { const p = new THREE.Mesh(boxGeo(0.35, 2.4, 0.35), stoneMat); p.position.set(sx, 1.4, -0.7); g.add(p); }
    const lin = new THREE.Mesh(boxGeo(2.3, 0.3, 0.45), stoneMat); lin.position.set(0, 2.7, -0.7); g.add(lin);
    const col = new THREE.Color(...s.col);
    const crys = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), new THREE.MeshBasicMaterial({ color: col.clone() }));
    crys.position.y = 2.0; g.add(crys);
    g.traverse(o => { if (o.isMesh && o !== crys) { o.castShadow = o.receiveShadow = true; } });
    g.rotation.y = rr(0, 6.28);
    scene.add(g);
    addCollider({ x: s.x, z: s.z, r: 0.6, top: y + 1.6 });
    const sh = { s, g, crys, col, y };
    shrines.push(sh);
    W.torches.push({ x: s.x, y: y + 2, z: s.z, I: 6, d: 9, col: col.getHex(), on: () => shrineReady(s) });
    G.spots.push({ x: s.x, y, z: s.z, range: 3, dot: 0.2, label: () => !(P.shrines[s.id] || {}).found ? 'Touch the strange shrine' : shrineReady(s) ? `Pray at the ${s.name}` : `${s.name} (dormant)`, use: () => useShrine(s) });
  }
  // the heartstone at the centre of the Ninefold Stones, and the tablet beside it
  const C = LOC.stones, y = groundAt(C.x, C.z);
  const g = new THREE.Group(); g.position.set(C.x, y, C.z);
  const alt = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 1.0, 9), stoneMat); alt.position.y = 0.3; g.add(alt);
  const runes = [];
  for (let i = 0; i < 3; i++) {
    const a = i / 3 * 6.28;
    const r = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.3, 0.6) }));
    r.position.set(Math.cos(a) * 0.9, 0.82, Math.sin(a) * 0.9); r.rotation.x = -Math.PI / 2; g.add(r); runes.push(r);
  }
  const tab = new THREE.Mesh(boxGeo(1.2, 1.5, 0.3), stoneMat); tab.position.set(2.6, 0.55, 1.4); tab.rotation.set(-0.15, -0.6, 0); g.add(tab);
  g.traverse(o => { if (o.isMesh && o.material === stoneMat) { o.castShadow = o.receiveShadow = true; } });
  scene.add(g);
  W.heartRunes = runes;
  addCollider({ x: C.x, z: C.z, r: 1.4, top: y + 0.8, walk: true });
  G.spots.push({ x: C.x, y, z: C.z, range: 3.4, dot: 0.2, label: 'Lay your hand on the heartstone', use: () => openStones() });
  G.spots.push({ x: C.x + 2.6, y, z: C.z + 1.4, range: 2.4, dot: 0.3, label: 'Read the carved tablet', use: () => { readLore('stones'); showLore('stones'); } });
  // buried treasure, visible only to someone holding the map
  const dirt = new THREE.MeshStandardMaterial({ color: 0x4a3828, roughness: 1 });
  for (const [id, m] of Object.entries(MAPS)) {
    const my = groundAt(m.x, m.z);
    const mg = new THREE.Group(); mg.position.set(m.x, my, m.z);
    const mound = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), dirt); mound.scale.y = 0.35; mg.add(mound);
    for (const r of [0.7, -0.7]) { const st = new THREE.Mesh(boxGeo(0.07, 0.07, 1.1), W.vM.wood); st.position.y = 0.33; st.rotation.y = r; mg.add(st); }
    mg.visible = false; scene.add(mg);
    m.mesh = mg;
    G.spots.push({ x: m.x, y: my, z: m.z, range: 2.6, dot: 0.2, on: () => P.maps[id] === 1, label: 'Dig here', use: () => dig(id) });
  }
}
function dig(id) {
  const m = MAPS[id]; if (P.maps[id] !== 1 || m.digging) return;
  m.digging = true; sfx('mine'); say('You dig into the loose earth…');
  fx.dust(m.x, groundAt(m.x, m.z) + 0.3, m.z, 16, [0.4, 0.32, 0.24]);
  after(1.1, () => {
    m.digging = false;
    const { items, gold } = cacheLoot(id);
    m.mesh.visible = false;
    for (const it of items) dropItem(it, m.x, m.z);
    dropGold(gold, m.x, m.z);
    sfx('chest'); say(`You unearth a buried cache! (${m.name.replace('Map: ', '')})`, 'quest');
    fx.burst(m.x, groundAt(m.x, m.z) + 0.6, m.z, 30, [3, 2.4, 0.8], { speed: 3, size: 0.12, up: 2 });
  });
}

// ---------- cursed chests ----------
const cursed = [];
const CURSED = [
  { x: 232, z: 62, types: ['ghoul', 'ghoul', 'skeleton'], lvl: [5, 8] },
  { x: 40, z: 166, types: ['wolf', 'skeleton', 'wolf'], lvl: [3, 6] },
  { x: -40, z: -246, types: ['skeleton', 'ghoul', 'wisp'], lvl: [5, 8] },
];
function buildCursed() {
  const wood = new THREE.MeshStandardMaterial({ color: 0x2a1c24, roughness: 0.8 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3440, metalness: 0.8, roughness: 0.4 });
  const rune = new THREE.MeshStandardMaterial({ color: 0x200830, emissive: 0xb050ff, emissiveIntensity: 2.2 });
  for (const c of CURSED) {
    const y = groundAt(c.x, c.z);
    const g = new THREE.Group(); g.position.set(c.x, y, c.z); g.rotation.y = rr(0, 6.28);
    const base = new THREE.Mesh(boxGeo(1.3, 0.7, 0.85), wood); base.position.y = 0.35; g.add(base);
    const lid = new THREE.Group(); lid.position.set(0, 0.7, -0.42); g.add(lid);
    const lm = new THREE.Mesh(boxGeo(1.32, 0.28, 0.87), wood); lm.position.set(0, 0.14, 0.42); lid.add(lm);
    for (const bx of [-0.45, 0.45]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.72, 0.9), iron); b.position.set(bx, 0.36, 0); g.add(b); }
    for (const a of [0.6, -0.6]) { const ch = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.035, 5, 18), iron); ch.position.y = 0.45; ch.rotation.set(Math.PI / 2, 0, a); ch.scale.set(1, 0.75, 1); g.add(ch); }
    const sig = new THREE.Mesh(new THREE.CircleGeometry(0.2, 12), rune); sig.position.set(0, 0.42, 0.44); g.add(sig);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    scene.add(g);
    addCollider({ x: c.x, z: c.z, r: 0.8, top: y + 0.9, walk: true });
    const cc = Object.assign(c, { g, lid, y, ready: true, cd: 0, openT: 0, rune });
    cursed.push(cc);
    G.spots.push({ x: c.x, y, z: c.z, range: 2.8, dot: 0.3, on: () => cc.ready, label: 'Open the cursed chest', use: () => startCursed(cc) });
  }
}

// ---------- world events ----------
const lvlNear = (a, b) => clamp(Math.round(combatLevel() * 0.6) + ri(0, 1), a, b);
function startEvent(ev) {
  G.event = ev;
  emit('event', ev);
}
function endEvent(win) {
  const ev = G.event; if (!ev) return;
  for (const e of ev.mobs) if (!e.dead) despawn(e);
  G.event = null;
  if (win && ev.onWin) ev.onWin();
  if (!win && ev.onFail) ev.onFail();
  emit('event', null);
}
function startCursed(c) {
  if (G.event) { sfx('deny'); say('Deal with the trouble at hand first.', 'warn'); return; }
  c.ready = false;
  sfx('curse'); G.shake = Math.max(G.shake, 0.4);
  say('The chains snap taut and the lock burns cold. Something answers the curse!', 'warn');
  fx.ring(c.x, c.y + 0.1, c.z, 0.5, 9, 1.0, [1.4, 0.4, 2.4]);
  startEvent({ kind: 'cursed', title: 'Cursed Chest', c, wave: 0, mobs: [], next: 1.5, x: c.x, z: c.z, leash: 70,
    text: ev => ev.wave ? `Wave ${ev.wave} of 3 · ${ev.mobs.filter(e => !e.dead).length} remain` : 'The curse stirs…',
    onWin: () => openCursed(c), onFail: () => { c.ready = true; say('The curse settles back into the chest, waiting.', ''); } });
}
function cursedWave(ev) {
  ev.wave++;
  const c = ev.c, n = 2 + ev.wave + (ev.wave === 3 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const a = i / n * 6.28 + rr(-0.3, 0.3), d = rr(7, 10);
    const x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
    const type = c.types[(i + ev.wave) % c.types.length];
    const e = spawnAt(type, x, z, { lvl: lvlNear(c.lvl[0], c.lvl[1]), home: { x: c.x, z: c.z, r: 20 }, elite: ev.wave === 3 && i === 0 ? { tier: 1, aff: [pick(['Frenzied', 'Stonehide', 'Vampiric'])] } : null });
    e.raid = true; e.state = 'chase';
    fx.burst(x, e.pos.y + 0.5, z, 30, [1.2, 0.4, 2], { speed: 3, size: 0.4, normal: true });
    ev.mobs.push(e);
  }
  sfx('roar'); say(`The curse calls wave ${ev.wave} of 3!`, 'warn');
}
function openCursed(c) {
  c.cd = 1200; c.openT = 0.01; bump('cursed');
  sfx('legend'); say('The curse breaks. The chest falls open.', 'quest');
  after(0.5, () => {
    const lv = lvlNear(c.lvl[0] + 2, c.lvl[1] + 4);
    for (let i = 0; i < 3; i++) dropItem(makeItem(lv + ri(0, 2), rollRarity(2)), c.x, c.z);
    if (Math.random() < 0.35) dropItem(makeSetItem(lv + 1), c.x, c.z);
    if (Math.random() < 0.25) gainMap();
    dropGold(ri(80, 150), c.x, c.z);
    fx.burst(c.x, c.y + 0.8, c.z, 40, [2, 0.8, 3], { speed: 3, size: 0.14, up: 2 });
  });
}
function startRaid() {
  if (G.event || G.indoor) return;
  const pl = G.player; if (Math.hypot(pl.pos.x, pl.pos.z) > 170) return;
  sfx('bell'); after(0.9, () => sfx('bell')); after(1.8, () => sfx('bell'));
  say('The watch bell rings! Wolves at the palisade. Defend Hearthmere!', 'warn');
  const lv = lvlNear(2, 9), mobs = [];
  const gates = [56, 138, 228, 280].map(d => d * Math.PI / 180);
  for (let i = 0; i < 8; i++) {
    const a = gates[i % 4] + rr(-0.12, 0.12), d = rr(64, 72);
    const e = spawnAt('wolf', Math.cos(a) * d, Math.sin(a) * d, { lvl: lv, home: { x: 0, z: 0, r: 40 }, elite: i === 0 ? { tier: 1, aff: [pick(['Frenzied', 'Vampiric'])] } : null });
    e.raid = true; e.state = 'wander'; e.tx = rr(-12, 12); e.tz = rr(-12, 12);
    mobs.push(e);
  }
  startEvent({ kind: 'raid', title: 'Wolf Raid on Hearthmere', mobs, x: 0, z: 0, leash: 230,
    text: ev => `${ev.mobs.filter(e => !e.dead).length} wolves remain`,
    onWin: () => { const g = 100 + lv * 25; P.gold += g; addXp('vitality', 500); addXp('defence', 300); bump('raid'); sfx('quest'); say(`Captain Hollis: "The pack's broken. Hearthmere owes you." +${g} gold.`, 'quest'); emit('inv'); save(); },
    onFail: () => say('The wolves melt back into the dark.', '') });
}
function startSwarm() {
  const Q = LOC.quarry, mobs = [], lv = lvlNear(4, 9);
  sfx('boom'); G.shake = Math.max(G.shake, 0.5);
  say('The quarry\'s deep seams split. A swarm of Cinder Wisps pours out!', 'warn');
  for (let i = 0; i < 7; i++) {
    const a = rr(0, 6.28), d = rr(4, 18);
    const e = spawnAt('wisp', Q.x + Math.cos(a) * d, Q.z + Math.sin(a) * d, { lvl: lv, home: { x: Q.x, z: Q.z, r: 34 }, elite: i === 0 ? { tier: 1, aff: ['Molten'] } : null });
    e.raid = true; e.state = 'chase';
    fx.burst(e.pos.x, e.pos.y + 1.5, e.pos.z, 30, [4, 1.5, 0.3], { speed: 4, size: 0.2 });
    mobs.push(e);
  }
  startEvent({ kind: 'swarm', title: 'Cinder Wisp Swarm', mobs, x: Q.x, z: Q.z, leash: 150,
    text: ev => `${ev.mobs.filter(e => !e.dead).length} wisps remain`,
    onWin: () => { const pl = G.player; P.mats.star += 2; P.mats.iron += 3; dropItem(makeItem(lv + 2, 2), pl.pos.x, pl.pos.z); dropGold(ri(60, 120), pl.pos.x, pl.pos.z); bump('swarm'); sfx('quest'); say('The swarm gutters out. In the ash you find 2 starsilver and 3 iron ore.', 'quest'); emit('inv'); save(); },
    onFail: () => say('The wisps sink back into the stone.', '') });
}
let wasNight = false, swarmCd = 150, swarmT = 0, alphaT = 3;
function updateEvents(dt) {
  const pl = G.player;
  // dusk: a warning, and maybe a raid
  const nightNow = G.night > 0.6;
  if (nightNow && !wasNight) {
    if (!G.indoor) say('Night falls. The dead stir on the roads, and every beast hunts harder. (Better loot after dark.)', 'warn');
    const ready = (P.quests.wolves || {}).s === 'done';
    if (ready && Math.random() < (P.cnt.raid ? 0.4 : 0.8)) after(rr(10, 25), startRaid);
  }
  wasNight = nightNow;
  // the quarry swarm
  swarmCd -= dt; swarmT -= dt;
  if (swarmT <= 0) {
    swarmT = 5;
    if (!G.event && swarmCd <= 0 && !G.indoor && combatLevel() >= 4 && Math.hypot(pl.pos.x - LOC.quarry.x, pl.pos.z - LOC.quarry.z) < 60 && Math.random() < 0.2) { swarmCd = 600; startSwarm(); }
  }
  // Greymaw prowls while the bounty is open
  if ((alphaT -= dt) <= 0) {
    alphaT = 8;
    const B = P.bounty;
    if (B && B.active.some(a => a.id === 'alpha' && a.c < BY_ID.alpha.n)) spawnAlpha();
  }
  // the running event
  const ev = G.event;
  if (ev) {
    if (Math.hypot(pl.pos.x - ev.x, pl.pos.z - ev.z) > ev.leash || pl.dead) { endEvent(false); return; }
    if (ev.kind === 'cursed') {
      if (ev.mobs.every(e => e.dead)) {
        if (ev.wave >= 3) { endEvent(true); return; }
        if ((ev.next -= dt) <= 0) { ev.next = 2.5; ev.mobs = []; cursedWave(ev); }
      }
    } else if (ev.mobs.every(e => e.dead)) endEvent(true);
  }
  for (const c of cursed) {
    if (c.openT > 0) { c.openT += dt; c.lid.rotation.x = -Math.min(1, c.openT * 2) * 1.7; }
    if (!c.ready && c.cd > 0 && (c.cd -= dt) <= 0) { c.ready = true; c.openT = 0; c.lid.rotation.x = 0; }
    c.rune.emissiveIntensity = c.ready ? 1.6 + Math.sin(G.t * 3) * 0.6 : 0.2;
  }
}
on('alphawanted', () => after(0.5, () => { if (spawnAlpha()) say('Hunters report Greymaw prowling by the old den north of the barrow road.', 'quest'); }));

// ---------- weather ----------
const WX = { kind: 'clear', t: rr(150, 300), rain: 0, fog: 0, thunder: rr(20, 50) };
let rain, rainPos, RAIN_N = 2400;
function buildWeather() {
  const g = new THREE.BufferGeometry();
  rainPos = new Float32Array(RAIN_N * 6);
  for (let i = 0; i < RAIN_N; i++) { const x = rr(-30, 30), y = rr(-12, 16), z = rr(-30, 30); rainPos.set([x, y, z, x + 0.06, y + 0.7, z + 0.03], i * 6); }
  g.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xa8b8cc, transparent: true, opacity: 0, depthWrite: false }));
  rain.frustumCulled = false; rain.visible = false; rain.userData.keep = true; scene.add(rain);
}
function updateWeather(dt) {
  WX.t -= dt;
  if (WX.t <= 0) {
    const r = Math.random(), was = WX.kind;
    WX.kind = r < 0.5 ? 'clear' : r < 0.8 ? 'rain' : 'fog';
    WX.t = rr(150, 360);
    if (WX.kind !== was && !G.indoor) say(WX.kind === 'rain' ? 'Dark clouds roll in. Rain begins to fall.' : WX.kind === 'fog' ? 'A thick fog creeps over the valley.' : 'The sky clears.', '');
  }
  const rt = WX.kind === 'rain' ? 1 : 0, ft = WX.kind === 'fog' ? 1 : (G.night > 0.25 && G.night < 0.6 ? 0.25 : 0);
  WX.rain += (rt - WX.rain) * Math.min(1, dt * 0.07);
  WX.fog += (ft - WX.fog) * Math.min(1, dt * 0.06);
  G.dim = Math.max(WX.rain * 0.9, WX.fog * 0.35);
  G.wet = WX.rain;
  G.fogBoost = WX.fog * 0.009 + WX.rain * 0.0024;
  G.weather = WX.kind;
  // rain streaks follow the camera
  const on_ = WX.rain > 0.03 && !G.indoor;
  rain.visible = on_;
  if (on_) {
    rain.material.opacity = 0.45 * WX.rain;
    rain.position.copy(cam.position);
    const fall = 22 * dt;
    for (let i = 0; i < RAIN_N; i++) {
      const o = i * 6;
      rainPos[o + 1] -= fall; rainPos[o + 4] -= fall; rainPos[o] -= fall * 0.08; rainPos[o + 3] -= fall * 0.08;
      if (rainPos[o + 1] < -12) { const x = rr(-30, 30), y = rr(12, 16), z = rr(-30, 30); rainPos[o] = x; rainPos[o + 1] = y; rainPos[o + 2] = z; rainPos[o + 3] = x + 0.06; rainPos[o + 4] = y + 0.7; rainPos[o + 5] = z + 0.03; }
    }
    rain.geometry.attributes.position.needsUpdate = true;
    if (WX.rain > 0.8 && (WX.thunder -= dt) <= 0) { WX.thunder = rr(25, 60); G.flashT = 0.35; after(rr(0.8, 2.5), () => sfx('thunder')); }
  }
  if (G.flashT > 0) { G.flashT -= dt; G.exposureMul = 1 + Math.max(0, G.flashT) * 4 * (Math.random() < 0.7 ? 1 : 0.3); } else G.exposureMul = 1;
}

// ---------- fireflies ----------
let flies, flyBase, flyPos, flyCol, FLY_N = 260;
function buildFireflies() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const k = c.getContext('2d'), gr = k.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  k.fillStyle = gr; k.fillRect(0, 0, 32, 32);
  const rng = mulberry32(5150);
  flyBase = []; flyPos = new Float32Array(FLY_N * 3); flyCol = new Float32Array(FLY_N * 3);
  const centers = [[LOC.lake.x, LOC.lake.z + 70, 30], [0, 0, 75], [LOC.forest.x - 40, LOC.forest.z, 45], [LOC.fields.x, LOC.fields.z, 45], [LOC.stones.x, LOC.stones.z, 22]];
  for (let i = 0; i < FLY_N; i++) {
    const [cx, cz, r] = centers[i % centers.length];
    let x, z;
    for (let t = 0; t < 10; t++) { const a = rng() * 6.28, d = Math.sqrt(rng()) * r; x = cx + Math.cos(a) * d; z = cz + Math.sin(a) * d; if (terrainHeight(x, z) > 0.4 && Math.hypot(x, z) > 20) break; }
    flyBase.push([x, Math.max(WATER, terrainHeight(x, z)) + 0.6 + rng() * 2.2, z, rng() * 6.28, 0.5 + rng()]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(flyPos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(flyCol, 3));
  flies = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.6, map: new THREE.CanvasTexture(c), vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  flies.frustumCulled = false; flies.userData.keep = true; scene.add(flies);
}
function updateFireflies() {
  const vis = smoothstep(0.4, 0.8, G.night) * (1 - WX.rain) * (G.indoor ? 0 : 1);
  flies.visible = vis > 0.01;
  if (!flies.visible) return;
  const t = G.t;
  for (let i = 0; i < FLY_N; i++) {
    const b = flyBase[i], p = b[3];
    flyPos[i * 3] = b[0] + Math.sin(t * 0.3 * b[4] + p) * 1.6;
    flyPos[i * 3 + 1] = b[1] + Math.sin(t * 0.7 * b[4] + p * 2) * 0.4;
    flyPos[i * 3 + 2] = b[2] + Math.cos(t * 0.25 * b[4] + p) * 1.6;
    const blink = Math.max(0, Math.sin(t * 1.7 * b[4] + p * 3)) ** 2 * vis;
    flyCol[i * 3] = 2.2 * blink; flyCol[i * 3 + 1] = 2.8 * blink; flyCol[i * 3 + 2] = 0.7 * blink;
  }
  flies.geometry.attributes.position.needsUpdate = true;
  flies.geometry.attributes.color.needsUpdate = true;
}

// ---------- the torch-light pool: a few lights that follow the nearest fires ----------
const POOL = 5, pool = [];
let poolT = 0, picks = [];
function buildPool() {
  for (let i = 0; i < POOL; i++) { const L = new THREE.PointLight(0xffa050, 0, 14, 1.6); L.castShadow = false; scene.add(L); pool.push(L); }
}
function updatePool(dt) {
  const p = cam.position;
  if ((poolT -= dt) <= 0) {
    poolT = 0.25;
    const list = [];
    for (const t of W.torches) {
      if (!!t.indoor !== !!G.indoor) continue;
      if (t.night && G.night < 0.3) continue;
      if (t.on && !t.on()) continue;
      if (t.follow) { if (t.follow.hidden) continue; t.x = t.follow.x; t.y = t.follow.y + 2.1; t.z = t.follow.z; }
      const d = (t.x - p.x) ** 2 + (t.y - p.y) ** 2 + (t.z - p.z) ** 2;
      if (d < (t.d + 30) ** 2) list.push([Math.sqrt(d) / t.d, t]);
    }
    list.sort((a, b) => a[0] - b[0]);
    picks = list.slice(0, POOL).map(a => a[1]);
  }
  for (let i = 0; i < POOL; i++) {
    const L = pool[i], t = picks[i];
    if (!t) { L.intensity = 0; continue; }
    if (t.follow) { t.x = t.follow.x; t.z = t.follow.z; t.y = t.follow.y + 2.1; }
    L.position.set(t.x, t.y, t.z); L.color.setHex(t.col || 0xffa050); L.distance = t.d;
    const k = t.night ? smoothstep(0.3, 0.6, G.night) : 1;
    L.intensity = t.I * k * (0.86 + Math.sin(G.t * 11 + i * 3) * 0.06 + Math.random() * 0.1);
  }
}

// ---------- build & update ----------
export function buildValley(sc, camera) {
  scene = sc; cam = camera;
  buildFishing();
  buildHerbs();
  buildShrines();
  buildCursed();
  buildWeather();
  buildFireflies();
  buildPool();
}
export function updateValley(dt) {
  const pl = G.player;
  if (!pl.action || pl.action.kind !== 'fish') bobber.visible = false;
  for (const s of fishSpots) {
    s.ph += dt * 0.7; const k = s.ph % 1;
    s.ring.scale.setScalar(0.6 + k * 1.6); s.ring.material.opacity = (1 - k) * (s.deep ? 0.5 : 0.38);
    if (Math.random() < dt * 0.6) fx.burst(s.x + rr(-0.5, 0.5), WATER + 0.05, s.z + rr(-0.5, 0.5), 3, [0.8, 0.9, 1], { speed: 0.8, size: 0.06, life: 0.4 });
  }
  for (const h of herbs) if (!h.alive && (h.respawn -= dt) <= 0) setHerb(h, true);
  for (const k in herbMesh) if (herbMesh[k].glow) herbMesh[k].mat.emissiveIntensity = 0.3 + G.night * 1.4;
  for (const sh of shrines) {
    const ready = shrineReady(sh.s);
    sh.crys.rotation.y += dt * (ready ? 1.2 : 0.3);
    sh.crys.position.y = 2.0 + Math.sin(G.t * 1.5 + sh.s.x) * 0.12;
    sh.crys.material.color.copy(sh.col).multiplyScalar(ready ? 1 : 0.15);
  }
  if (W.heartRunes) { const b = P.blessing; W.heartRunes.forEach((r, i) => r.material.color.setRGB(...(b === ['ox', 'owl', 'hare'][i] ? [2.6, 2.0, 0.8] : [0.9, 0.7, 0.35]))); }
  for (const [id, m] of Object.entries(MAPS)) if (m.mesh) m.mesh.visible = P.maps[id] === 1;
  updateEvents(dt);
  updateWeather(dt);
}
// lights, rain and fireflies run even while paused so the scene stays lit
export function updateValleyAlways(dt) { updateFireflies(); updatePool(dt); }
export function resetEvents() { if (G.event) endEvent(false); }
export { startRaid, startSwarm, WX };
