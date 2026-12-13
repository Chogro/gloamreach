// Creatures of Gloamreach: procedural models, spawning, AI, elites, the Ashen Warden, and village folk
import * as THREE from 'three';
import { G, rr, ri, pick, clamp, lerp, wrapAngle, emit, on, after } from './util.js';
import { LOC, groundAt, terrainHeight, collide, WATER, addCollider, BARROW, CAVE } from './world.js';
import { gainMap } from './content.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';
import { rollDrops, P, nextQuest, combatLevel } from './game.js';
import { dropItem, dropGold, dropGlobe, dropPotion } from './loot.js';

let scene;
const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.8 }, o));
const glow = c => { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(4) }); m.userData.glow = true; return m; };
function mesh(geo, mat, parent, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; if (parent) parent.add(m); return m; }
const cap = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10);

// ---------- builders ----------
export function humanoid(o) {
  o = Object.assign({ skin: 0xc9a183, cloth: 0x5a4a3a, legLen: 1, armLen: 1, bulk: 1, hunch: 0, eye: null, thin: false }, o);
  const g = new THREE.Group(), p = {};
  const skin = M(o.skin, o.skinOpt || {}), cloth = M(o.cloth, o.clothOpt || {}), dark = M(o.dark || 0x2b241e);
  const th = o.thin ? 0.5 : 1;
  const hips = new THREE.Group(); hips.position.y = 0.95 * o.legLen; g.add(hips); p.hips = hips;
  const spine = new THREE.Group(); spine.rotation.x = o.hunch; hips.add(spine); p.spine = spine;
  const torso = mesh(cap(0.24 * o.bulk * th + (o.thin ? 0.02 : 0), 0.42), o.thin ? skin : cloth, spine, 0, 0.45, 0);
  torso.scale.set(1, 1, 0.78);
  if (o.thin) for (let i = 0; i < 4; i++) { const r = mesh(new THREE.TorusGeometry(0.17 - i * 0.012, 0.022, 6, 14), skin, spine, 0, 0.32 + i * 0.1, 0.02); r.rotation.x = Math.PI / 2; r.scale.set(1, 0.75, 1); }
  const head = mesh(new THREE.SphereGeometry(0.19, 16, 12), skin, spine, 0, 0.93, 0.02); p.head = head;
  if (o.thin) { mesh(new THREE.BoxGeometry(0.2, 0.08, 0.12), skin, head, 0, -0.14, 0.06); }
  if (o.eye) { for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(0.035, 8, 6), glow(o.eye), head, s * 0.07, 0.02, 0.16); }
  if (o.hood) { const h = mesh(new THREE.SphereGeometry(0.235, 16, 10, Math.PI / 2 + 0.75, Math.PI * 2 - 1.5, 0, Math.PI * 0.7), cloth, head, 0, 0.03, -0.02); h.scale.set(1, 1.1, 1.1); h.material = cloth.clone(); h.material.side = THREE.DoubleSide; }
  if (o.beard) { const b = mesh(new THREE.ConeGeometry(0.1, 0.3, 10), M(0xe8e4dc), head, 0, -0.17, 0.13); b.rotation.x = Math.PI + 0.3; }
  if (o.hat) { mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.03, 18), M(o.hat), head, 0, 0.12, 0); mesh(new THREE.CylinderGeometry(0.16, 0.19, 0.2, 14), M(o.hat), head, 0, 0.22, 0); }
  for (const s of [-1, 1]) {
    const sh = new THREE.Group(); sh.position.set(s * 0.32 * o.bulk, 0.72, 0); spine.add(sh);
    mesh(cap(0.075 * o.bulk * (o.thin ? 0.55 : 1), 0.5 * o.armLen), o.sleeve === false ? skin : (o.thin ? skin : cloth), sh, 0, -0.3 * o.armLen, 0);
    const hand = mesh(new THREE.SphereGeometry(0.075 * o.bulk, 8, 6), skin, sh, 0, -0.63 * o.armLen, 0.02);
    if (o.claws) for (let k = -1; k <= 1; k++) { const c = mesh(new THREE.ConeGeometry(0.02, 0.18, 5), M(0xd8d0b0), hand, k * 0.04, -0.1, 0.03); c.rotation.x = Math.PI; }
    if (s === 1) p.armR = sh, p.handR = hand; else p.armL = sh, p.handL = hand;
  }
  for (const s of [-1, 1]) {
    const lg = new THREE.Group(); lg.position.set(s * 0.13 * o.bulk, 0, 0); hips.add(lg);
    mesh(cap(0.09 * o.bulk * (o.thin ? 0.6 : 1), 0.6 * o.legLen), o.thin ? skin : dark, lg, 0, -0.44 * o.legLen, 0);
    mesh(new THREE.BoxGeometry(0.13 * o.bulk, 0.08, 0.26), dark, lg, 0, -0.9 * o.legLen, 0.05);
    if (s === 1) p.legR = lg; else p.legL = lg;
  }
  if (o.robe) { const r = mesh(new THREE.CylinderGeometry(0.22, 0.48, 1.0, 14, 1, true), cloth, hips, 0, -0.45, 0); r.material = cloth.clone(); r.material.side = THREE.DoubleSide; }
  return { g, p };
}
function addSword(hand, len = 0.9, mat = M(0xb8bec6, { metalness: 0.85, roughness: 0.35 }), glowMat = null) {
  const s = new THREE.Group(); hand.add(s); s.rotation.x = Math.PI / 2 + 0.2;
  mesh(new THREE.BoxGeometry(0.06, len, 0.016), mat, s, 0, -len / 2 - 0.08, 0);
  mesh(new THREE.BoxGeometry(0.24, 0.04, 0.05), M(0x6b5330, { metalness: 0.6 }), s, 0, -0.08, 0);
  mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.2, 6), M(0x3a2a1a), s, 0, 0.03, 0);
  if (glowMat) mesh(new THREE.BoxGeometry(0.02, len * 0.8, 0.02), glowMat, s, 0, -len / 2 - 0.08, 0.01);
  return s;
}
function buildWolf() {
  const g = new THREE.Group(), p = {};
  const fur = M(0x3e3a36, { roughness: 0.95 }), furD = M(0x26221f, { roughness: 0.95 });
  const body = new THREE.Group(); body.position.y = 0.78; g.add(body); p.body = body;
  const torso = mesh(cap(0.3, 0.8), fur, body); torso.rotation.x = Math.PI / 2;
  const chest = mesh(new THREE.SphereGeometry(0.36, 14, 10), fur, body, 0, 0.06, 0.4); chest.scale.set(1, 1.06, 1.1);
  const mane = mesh(new THREE.SphereGeometry(0.33, 10, 8), furD, body, 0, 0.18, 0.28); mane.scale.set(1.05, 0.8, 1);
  const head = new THREE.Group(); head.position.set(0, 0.24, 0.7); body.add(head); p.head = head;
  const skull = mesh(new THREE.SphereGeometry(0.21, 14, 10), fur, head); skull.scale.set(1, 0.92, 1.12);
  const snout = mesh(new THREE.CylinderGeometry(0.07, 0.12, 0.34, 8), furD, head, 0, -0.05, 0.27); snout.rotation.x = Math.PI / 2;
  const jaw = mesh(new THREE.BoxGeometry(0.12, 0.05, 0.26), furD, head, 0, -0.13, 0.22); p.jaw = jaw;
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.06, 0.17, 5), furD, head, s * 0.1, 0.2, -0.04); ear.rotation.z = -s * 0.2;
    mesh(new THREE.SphereGeometry(0.028, 6, 5), glow(0xffa21a), head, s * 0.09, 0.05, 0.17);
  }
  p.legs = [];
  for (const [lx, lz] of [[-0.17, 0.42], [0.17, 0.42], [-0.17, -0.42], [0.17, -0.42]]) {
    const lg = new THREE.Group(); lg.position.set(lx, -0.05, lz); body.add(lg);
    mesh(cap(0.07, 0.48), fur, lg, 0, -0.32, 0);
    mesh(new THREE.SphereGeometry(0.075, 8, 6), furD, lg, 0, -0.63, 0.03);
    p.legs.push(lg);
  }
  const tail = new THREE.Group(); tail.position.set(0, 0.12, -0.62); body.add(tail); p.tail = tail;
  const tm = mesh(cap(0.075, 0.5), fur, tail, 0, 0, -0.3); tm.rotation.x = -1.1;
  return { g, p };
}
function buildDeer() {
  const g = new THREE.Group(), p = {};
  const hide = M(0x8a6748, { roughness: 0.9 }), dark = M(0x3e2e22), pale = M(0xe2d8c4);
  const body = new THREE.Group(); body.position.y = 1.08; g.add(body); p.body = body; p.bodyY = 1.08;
  const torso = mesh(cap(0.26, 0.8), hide, body); torso.rotation.x = Math.PI / 2;
  const neck = mesh(cap(0.1, 0.42), hide, body, 0, 0.3, 0.48); neck.rotation.x = 0.75;
  const head = new THREE.Group(); head.position.set(0, 0.6, 0.66); body.add(head); p.head = head;
  const skull = mesh(new THREE.SphereGeometry(0.13, 12, 8), hide, head); skull.scale.set(0.85, 0.9, 1.35);
  const snout = mesh(new THREE.CylinderGeometry(0.045, 0.075, 0.2, 8), dark, head, 0, -0.04, 0.17); snout.rotation.x = Math.PI / 2;
  for (const s of [-1, 1]) {
    const ear = mesh(new THREE.ConeGeometry(0.05, 0.17, 5), hide, head, s * 0.1, 0.1, -0.04); ear.rotation.z = -s * 1.0;
    mesh(new THREE.SphereGeometry(0.02, 6, 5), dark, head, s * 0.075, 0.03, 0.1);
  }
  if (Math.random() < 0.5) {
    const ant = M(0xcdbb98, { roughness: 0.7 });
    for (const s of [-1, 1]) {
      const a = mesh(new THREE.CylinderGeometry(0.018, 0.028, 0.42, 5), ant, head, s * 0.07, 0.25, -0.02); a.rotation.z = -s * 0.45;
      const b = mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.2, 5), ant, a, 0, 0.08, 0.06); b.rotation.x = 0.8;
      const c = mesh(new THREE.CylinderGeometry(0.01, 0.016, 0.16, 5), ant, a, s * 0.03, 0.2, 0); c.rotation.z = s * 0.6;
    }
  }
  p.legs = [];
  for (const [lx, lz] of [[-0.13, 0.4], [0.13, 0.4], [-0.13, -0.4], [0.13, -0.4]]) {
    const lg = new THREE.Group(); lg.position.set(lx, -0.08, lz); body.add(lg);
    mesh(cap(0.045, 0.8), hide, lg, 0, -0.47, 0);
    mesh(new THREE.BoxGeometry(0.06, 0.07, 0.08), dark, lg, 0, -0.94, 0.01);
    p.legs.push(lg);
  }
  const tail = new THREE.Group(); tail.position.set(0, 0.12, -0.52); body.add(tail); p.tail = tail;
  mesh(new THREE.SphereGeometry(0.07, 8, 6), pale, tail, 0, 0, -0.04);
  return { g, p };
}
function buildHare() {
  const g = new THREE.Group(), p = {};
  const fur = M(0x8c7a62, { roughness: 0.95 }), pale = M(0xe8e0d0), dark = M(0x2a2018);
  const body = new THREE.Group(); body.position.y = 0.24; g.add(body); p.body = body; p.bodyY = 0.24;
  const torso = mesh(new THREE.SphereGeometry(0.16, 12, 8), fur, body); torso.scale.set(0.9, 0.85, 1.35);
  const head = new THREE.Group(); head.position.set(0, 0.13, 0.2); body.add(head); p.head = head;
  mesh(new THREE.SphereGeometry(0.09, 10, 8), fur, head).scale.set(0.9, 0.9, 1.15);
  for (const s of [-1, 1]) {
    const ear = mesh(cap(0.025, 0.2), fur, head, s * 0.04, 0.17, -0.03); ear.rotation.set(-0.3, 0, -s * 0.15); ear.scale.set(1, 1, 0.5);
    mesh(new THREE.SphereGeometry(0.014, 6, 5), dark, head, s * 0.05, 0.02, 0.07);
  }
  p.legs = [];
  for (const [lx, lz, l] of [[-0.06, 0.12, 0.14], [0.06, 0.12, 0.14], [-0.08, -0.12, 0.2], [0.08, -0.12, 0.2]]) {
    const lg = new THREE.Group(); lg.position.set(lx, -0.06, lz); body.add(lg);
    mesh(cap(0.03, l), fur, lg, 0, -l * 0.5, 0.02);
    p.legs.push(lg);
  }
  const tail = new THREE.Group(); tail.position.set(0, 0.05, -0.2); body.add(tail); p.tail = tail;
  mesh(new THREE.SphereGeometry(0.05, 8, 6), pale, tail);
  return { g, p };
}
function buildGhoul() {
  const r = humanoid({ skin: 0x6f7b5e, cloth: 0x4a3c2c, dark: 0x2e2a22, hunch: 0.55, armLen: 1.3, bulk: 0.95, eye: 0xd8e840, claws: true, sleeve: false });
  r.p.head.scale.set(0.95, 1.05, 1.1);
  return r;
}
function buildSkeleton() {
  const r = humanoid({ skin: 0xd8cfb8, cloth: 0x3a3028, dark: 0xb8ae96, thin: true, eye: 0x58b8ff, bulk: 1 });
  addSword(r.p.handR, 0.85, M(0x8a8680, { metalness: 0.8, roughness: 0.5 }));
  const sh = mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.05, 14), M(0x5a4430, { roughness: 0.7 }), r.p.handL, 0, 0, 0.1); sh.rotation.x = Math.PI / 2;
  return r;
}
function buildWisp() {
  const g = new THREE.Group(), p = {};
  const body = new THREE.Group(); body.position.y = 1.7; g.add(body); p.body = body;
  const core = mesh(new THREE.IcosahedronGeometry(0.26, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2, 0.5) }), body); core.castShadow = false; core.material.userData.glow = true;
  const shell = mesh(new THREE.IcosahedronGeometry(0.5, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.4, 0.08), transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), body); shell.castShadow = false; shell.material.userData.glow = true;
  p.orbs = [];
  for (let i = 0; i < 3; i++) { const o = mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.4, 0.3) }), body); o.material.userData.glow = true; o.castShadow = false; p.orbs.push(o); }
  p.shell = shell;
  return { g, p };
}
function buildBoss() {
  const iron = { metalness: 0.85, roughness: 0.42 };
  const r = humanoid({ skin: 0x2a2624, skinOpt: iron, cloth: 0x3b3632, clothOpt: iron, dark: 0x1c1a18, bulk: 1.25, eye: null });
  const ironM = M(0x45403a, iron), rust = M(0x6a3a22, { roughness: 0.6, metalness: 0.5 });
  const sp = r.p.spine;
  for (const s of [-1, 1]) {
    const pa = mesh(new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), ironM, sp, s * 0.4, 0.78, 0); pa.scale.set(1.1, 0.8, 1); pa.material = ironM.clone(); pa.material.side = THREE.DoubleSide;
    const sp2 = mesh(new THREE.ConeGeometry(0.06, 0.32, 6), rust, pa, 0, 0.2, 0); sp2.rotation.z = -s * 0.4;
  }
  const helm = mesh(new THREE.CylinderGeometry(0.21, 0.23, 0.42, 14), ironM, r.p.head, 0, 0.02, 0);
  mesh(new THREE.BoxGeometry(0.3, 0.03, 0.04), glow(0xff5a10), helm, 0, 0.03, 0.21);
  for (const s of [-1, 1]) { const h = mesh(new THREE.ConeGeometry(0.06, 0.45, 8), M(0xcfc2a8), helm, s * 0.2, 0.25, 0); h.rotation.z = -s * 0.7; }
  const tab = mesh(new THREE.BoxGeometry(0.5, 0.7, 0.05), M(0x5a1a14, { roughness: 0.9 }), r.p.hips, 0, -0.35, 0.2); tab.rotation.x = 0.05;
  addSword(r.p.handR, 1.5, M(0x3a3636, { metalness: 0.9, roughness: 0.3 }), glow(0xff4a08));
  r.g.scale.setScalar(2.1);
  return r;
}

// ---------- definitions & spawning ----------
export const EDEF = {
  wolf: { name: 'Duskfang', hp: 32, dmg: [3, 6], speed: 7.2, r: 0.7, h: 1.2, range: 1.9, windup: 0.32, cd: 1.15, aggro: 20, build: buildWolf, quad: true },
  ghoul: { name: 'Mire Ghoul', hp: 55, dmg: [5, 9], speed: 4.4, r: 0.55, h: 1.7, range: 2.1, windup: 0.42, cd: 1.35, aggro: 18, build: buildGhoul },
  skeleton: { name: 'Bonewalker', hp: 62, dmg: [7, 12], speed: 4.0, r: 0.5, h: 1.85, range: 2.4, windup: 0.5, cd: 1.5, aggro: 22, build: buildSkeleton },
  wisp: { name: 'Cinder Wisp', hp: 40, dmg: [6, 10], speed: 4.6, r: 0.55, h: 2.4, ranged: true, cd: 2.2, aggro: 24, build: buildWisp, float: true },
  boss: { name: 'The Ashen Warden', hp: 700, dmg: [14, 22], speed: 3.8, r: 1.3, h: 4.2, range: 4.2, windup: 0.75, cd: 2.0, aggro: 26, build: buildBoss, boss: true },
  deer: { name: 'Mistdeer', hp: 38, dmg: [0, 0], speed: 8.4, r: 0.6, h: 1.6, aggro: 15, build: buildDeer, quad: true, passive: true },
  hare: { name: 'Brush Hare', hp: 12, dmg: [0, 0], speed: 7.6, r: 0.3, h: 0.5, aggro: 10, build: buildHare, quad: true, passive: true },
};
const R = LOC.ruins;
export const REGIONS = [
  { type: 'wolf', x: 95, z: 110, r: 40, n: 7, lvl: [1, 3] },
  { type: 'wolf', x: -108, z: -36, r: 22, n: 3, lvl: [1, 2] },
  { type: 'wolf', x: 70, z: -105, r: 30, n: 4, lvl: [2, 4] },
  { type: 'wolf', x: -70, z: 175, r: 38, n: 5, lvl: [3, 5] },
  { type: 'ghoul', x: 205, z: 35, r: 55, n: 9, lvl: [4, 7] },
  { type: 'ghoul', x: -150, z: -150, r: 28, n: 5, lvl: [3, 6] },
  { type: 'skeleton', x: -125, z: 110, r: 20, n: 3, lvl: [4, 6] },
  { type: 'skeleton', x: R.x, z: R.z, r: 36, rmin: 12, n: 11, lvl: [6, 9] },
  { type: 'wisp', x: R.x, z: R.z, r: 30, rmin: 12, n: 4, lvl: [7, 9] },
  // wildlife
  { type: 'deer', x: 150, z: 70, r: 35, n: 4, lvl: 2 },
  { type: 'deer', x: 60, z: -95, r: 30, n: 3, lvl: 2 },
  { type: 'deer', x: -60, z: 115, r: 30, n: 3, lvl: 2 },
  { type: 'hare', x: 70, z: 40, r: 25, n: 4, lvl: 1 },
  { type: 'hare', x: -55, z: -75, r: 25, n: 3, lvl: 1 },
  { type: 'hare', x: 120, z: 150, r: 30, n: 3, lvl: 1 },
  // the restless dead walk the roads after dark
  { type: 'skeleton', x: 60, z: 72, r: 24, n: 3, lvl: [3, 5], night: true },
  { type: 'skeleton', x: -72, z: -72, r: 22, n: 3, lvl: [3, 5], night: true },
  { type: 'ghoul', x: 100, z: -215, r: 22, n: 3, lvl: [4, 6], night: true },
  // the barrow depths
  { type: 'skeleton', x: BARROW.x, z: BARROW.z + 29, box: [8, 10], r: 12, n: 6, lvl: [8, 10], respawn: 300 },
  { type: 'ghoul', x: BARROW.x - 15, z: BARROW.z + 28, box: [2.5, 2.5], r: 4, n: 1, lvl: 9, respawn: 300 },
  { type: 'ghoul', x: BARROW.x, z: BARROW.z + 76, box: [10, 9], r: 12, n: 4, lvl: [9, 11], respawn: 300 },
  { type: 'skeleton', x: BARROW.x, z: BARROW.z + 76, box: [10, 9], r: 12, n: 4, lvl: [9, 11], respawn: 300 },
  { type: 'skeleton', x: BARROW.x + 17, z: BARROW.z + 80, box: [2.5, 2.5], r: 4, n: 2, lvl: 10, respawn: 300 },
  { type: 'wisp', x: BARROW.x, z: BARROW.z + 110, box: [9, 4], r: 10, n: 3, lvl: [10, 11], respawn: 300 },
  { type: 'boss', x: BARROW.x, z: BARROW.z + 124, r: 0.5, n: 1, lvl: 12, respawn: 240 },
  // the quarry cave
  { type: 'ghoul', x: CAVE.x + 32, z: CAVE.z + 22, box: [6, 8], r: 10, n: 4, lvl: [6, 8], respawn: 150 },
  { type: 'ghoul', x: CAVE.x + 16, z: CAVE.z + 18, box: [4, 4], r: 7, n: 2, lvl: [6, 8], respawn: 150 },
];
const ELITE_AFF = ['Frenzied', 'Stonehide', 'Vampiric', 'Molten'];
const ELITE_NAMES = ['Grimjaw', 'Vex', 'Moldark', 'Skarra', 'Thessaly', 'Urgoth', 'Brannoch', 'Ilsk', 'Corvane', 'Hask'];

export function initEnemies(sc) {
  scene = sc;
  for (const rg of REGIONS) { rg.alive = 0; rg.queue = []; if (!rg.night) for (let i = 0; i < rg.n; i++) spawn(rg); }
  buildNPCs();
}
function spawnPoint(rg) {
  for (let k = 0; k < 30; k++) {
    const a = rr(0, 6.283), d = rr(rg.rmin || 0, rg.r);
    const x = rg.box ? rg.x + rr(-rg.box[0], rg.box[0]) : rg.x + Math.cos(a) * d, z = rg.box ? rg.z + rr(-rg.box[1], rg.box[1]) : rg.z + Math.sin(a) * d;
    if (terrainHeight(x, z) < 0.6) continue;
    const p = { x, z };
    if (collide(p, 0.8, terrainHeight(x, z))) continue;
    return [x, z];
  }
  return [rg.x, rg.z];
}
export function spawn(rg, at = null, o = {}) {
  const def = EDEF[rg.type];
  const [x, z] = at || spawnPoint(rg);
  const baseLvl = o.lvl || (Array.isArray(rg.lvl) ? ri(rg.lvl[0], rg.lvl[1]) : rg.lvl);
  const lvl = scaledLevel(def, baseLvl, Array.isArray(rg.lvl) ? rg.lvl[1] : baseLvl);
  const { g, p } = def.build();
  const e = {
    type: rg.type, def, lvl, g, p, region: rg, pos: new THREE.Vector3(x, groundAt(x, z), z), yaw: rr(0, 6.28), yawT: 0,
    state: 'idle', idleT: rr(0, 4), t: rr(0, 10), atkT: 0, wind: 0, flash: 0, slowT: 0, kx: 0, kz: 0, walk: 0, dead: false, deadT: 0,
    home: { x: rg.x, z: rg.z, r: rg.r }, elite: null, sizeMul: 1, baseLvl, top: Array.isArray(rg.lvl) ? rg.lvl[1] : baseLvl,
  };
  let hpMul = 1, dmgMul = 1;
  if (o.elite) e.elite = o.elite;
  else if (!def.boss && !def.passive && !at) {
    const roll = Math.random();
    if (roll < 0.035) e.elite = { tier: 2, aff: pickN(ELITE_AFF, 2) };
    else if (roll < 0.11) e.elite = { tier: 1, aff: pickN(ELITE_AFF, 1) };
  }
  if (e.elite) {
    hpMul = e.elite.tier === 2 ? 3.5 : 2.2; dmgMul = e.elite.tier === 2 ? 1.5 : 1.3;
    e.sizeMul = e.elite.tier === 2 ? 1.3 : 1.18;
    if (e.elite.aff.includes('Stonehide')) hpMul *= 1.4;
    e.name = e.elite.tier === 2 ? `${pick(ELITE_NAMES)} the ${e.elite.aff[0]}` : `${e.elite.aff[0]} ${def.name}`;
  } else e.name = rg.night ? 'Restless ' + def.name : def.name;
  if (o.name) e.name = o.name;
  if (o.sizeMul) e.sizeMul *= o.sizeMul;
  e.hpMul = hpMul; e.dmgMul = dmgMul;
  applyLevel(e, lvl);
  e.speed = def.speed * (e.elite && e.elite.aff.includes('Frenzied') ? 1.35 : 1);
  e.cd = def.cd * (e.elite && e.elite.aff.includes('Frenzied') ? 0.7 : 1);
  g.scale.multiplyScalar(e.sizeMul);
  e.mats = [];
  g.traverse(o => { if (o.isMesh && !o.material.userData.glow && o.material.emissive) e.mats.push(o.material); });
  if (e.elite) {
    const col = e.elite.tier === 2 ? [1.6, 1.2, 0.2] : [0.3, 0.5, 1.8];
    e.aura = fx.ring(x, e.pos.y, z, def.r * 1.4 * e.sizeMul, def.r * 1.4 * e.sizeMul, 1e9, col, { alpha: 0.5, hold: true, follow: e.pos });
  }
  if (def.boss) { e.slamT = 6; e.volleyT = 10; e.summoned = 0; e.state = 'idle'; }
  g.position.copy(e.pos);
  scene.add(g);
  G.enemies.push(e);
  rg.alive++;
  return e;
}
// Toughness by level. Health climbs faster than it used to, because a hero's damage grows with both
// weapon and skill. Creatures below your combat level are lifted most of the way up to it, so the
// starting fields stay worth a fight; they still sit a little below you, and wildlife never scales.
function scaledLevel(def, lvl, top) {
  if (def.passive) return lvl;
  const cl = combatLevel();
  if (cl > top) lvl += Math.round((cl - top) * 0.8);
  return Math.min(lvl, 45);
}
function applyLevel(e, lvl) {
  const def = e.def, L = lvl - 1;
  e.lvl = lvl;
  const hpK = def.passive || def.boss ? 1 : 1 + 0.25 * Math.min(1, L / 6), dmgK = def.passive || def.boss ? 1 : 1 + 0.1 * Math.min(1, L / 6);
  e.maxHp = e.hp = Math.round(def.hp * hpK * (1 + 0.3 * L) * (1 + 0.04 * L) * e.hpMul);
  e.dmg = [def.dmg[0] * dmgK * (1 + 0.2 * L) * e.dmgMul, def.dmg[1] * dmgK * (1 + 0.2 * L) * e.dmgMul];
}
// After loading a hero or levelling up: bring creatures that are not yet fighting up to the new level
export function relevelEnemies(all = false) {
  for (const e of G.enemies) {
    if (e.dead || e.def.passive || e.alpha || e.baseLvl == null) continue;
    if (!all && (e.hp < e.maxHp || (e.state !== 'idle' && e.state !== 'wander' && e.state !== 'return'))) continue;
    const lvl = scaledLevel(e.def, e.baseLvl, e.top);
    if (lvl !== e.lvl) applyLevel(e, lvl);
  }
}
on('combatlevel', () => relevelEnemies());
function pickN(a, n) { const c = a.slice(), o = []; while (o.length < n && c.length) o.push(c.splice(Math.floor(Math.random() * c.length), 1)[0]); return o; }

// Event and bounty spawns: a throwaway region that never refills
export function spawnAt(type, x, z, o = {}) {
  const rg = o.region || { type, x, z, r: o.r || 14, n: 0, alive: 0, queue: [], event: true, lvl: o.lvl || 3 };
  const e = spawn(rg, [x, z], o);
  if (o.home) e.home = o.home;
  return e;
}
export function despawn(e) {
  if (e.dead) return;
  e.dead = true; e.deadT = 4.9; e.hp = 0; e.g.visible = false;
  e.region.alive--;
  if (e.aura) e.aura.t = e.aura.life;
  fx.burst(e.pos.x, e.pos.y + 1, e.pos.z, 24, [0.45, 0.45, 0.55], { speed: 2, size: 0.5, normal: true, life: 1 });
}
export function spawnAlpha() {
  if (G.enemies.some(e => e.alpha && !e.dead)) return null;
  const x = -70, z = 175, rg = { type: 'wolf', x, z, r: 30, n: 0, alive: 0, queue: [], event: true, lvl: 6 };
  const a = spawn(rg, [x, z], { elite: { tier: 2, aff: ['Frenzied', 'Vampiric'] }, name: 'Greymaw, the Duskfang Alpha', sizeMul: 1.2, lvl: 8 });
  a.alpha = true;
  for (let k = 0; k < 3; k++) spawn(rg, [x + Math.cos(k * 2.1) * 5, z + Math.sin(k * 2.1) * 5], { lvl: 6 });
  return a;
}
const nightMul = () => G.indoor ? 1 : 1 + 0.3 * (G.night || 0);

function aggro(e, spread = true) {
  if (e.dead) return;
  if (e.def.passive) { e.state = 'flee'; e.fleeT = rr(4, 7); return; }
  const was = e.state;
  if (was === 'chase' || was === 'windup' || was === 'recover' || was === 'cast' || was === 'slam') return;
  e.state = 'chase';
  if (e.type === 'wolf' && Math.random() < 0.6) sfx('growl');
  if (e.def.boss) { sfx('roar'); emit('bossaggro', e); G.shake = Math.max(G.shake, 0.6); }
  if (spread) for (const o of G.enemies) if (o !== e && !o.dead && o.pos.distanceTo(e.pos) < 14) aggro(o, false);
}

export function damageEnemy(e, amt, o = {}) {
  if (e.dead) return 0;
  if (e.elite && e.elite.aff.includes('Stonehide')) amt *= 0.75;
  if (!e.def.passive && !G.indoor) amt /= 1 + 0.25 * (G.night || 0); // night-hardened
  amt = Math.max(1, Math.round(amt));
  e.hp -= amt; e.flash = 0.14;
  const y = e.pos.y + e.def.h * e.sizeMul * 0.75;
  fx.floatText(String(amt), e.pos.x, y, e.pos.z, o.crit ? 'crit' : o.spell ? 'spell' : 'dmg');
  if (!o.silent) {
    if (e.type === 'skeleton' || e.type === 'boss') fx.sparks(e.pos.x, y - 0.4, e.pos.z);
    else if (e.type === 'wisp') fx.burst(e.pos.x, e.pos.y + 1.7, e.pos.z, 10, [4, 1.5, 0.3], { speed: 4, size: 0.12 });
    else fx.blood(e.pos.x, y - 0.4, e.pos.z, e.type === 'ghoul' ? [0.18, 0.25, 0.05] : [0.45, 0.02, 0.02]);
  }
  if (o.knock && !e.def.boss) { e.kx += o.knock.x; e.kz += o.knock.z; }
  if (o.slow) e.slowT = Math.max(e.slowT, o.slow);
  if (e.state !== 'chase' && e.state !== 'windup' && e.state !== 'recover' && e.state !== 'cast' && e.state !== 'slam') { if (e.state === 'return') e.state = 'idle'; aggro(e); }
  if (e.hp <= 0) kill(e);
  return amt;
}

function kill(e) {
  e.dead = true; e.deadT = 0; e.hp = 0;
  for (const m of e.mats) m.emissive.setRGB(0, 0, 0);
  e.region.alive--;
  if (!e.region.event) e.region.queue.push(e.region.respawn ? rr(e.region.respawn * 0.8, e.region.respawn) : rr(35, 60));
  if (e.aura) { e.aura.t = e.aura.life; }
  const x = e.pos.x, z = e.pos.z;
  if (e.def.passive) {
    const got = e.type === 'deer' ? { hide: Math.random() < 0.5 ? 2 : 1, venison: 1 } : { hare: 1, hide: Math.random() < 0.3 ? 1 : 0 };
    const txt = [];
    for (const [k, n] of Object.entries(got)) if (n) { P.mats[k] += n; txt.push(`+${n} ${k === 'hare' ? 'raw hare' : k}`); }
    fx.floatText(txt.join(', '), x, e.pos.y + 1.2, z, 'mat'); sfx('pickup');
    emit('inv'); emit('kill', e);
    return;
  }
  if (e.type === 'wolf' && Math.random() < 0.3) { P.mats.hide++; fx.floatText('+1 hide', x, e.pos.y + 1.2, z, 'mat'); emit('inv'); }
  if (e.elite && e.elite.tier === 2 && Math.random() < 0.1) gainMap();
  for (const it of rollDrops(e)) dropItem(it, x, z);
  const gold = Math.random() < 0.6 || e.elite || e.def.boss ? Math.round(e.lvl * ri(2, 5) * (e.elite ? 3 : 1) * (e.def.boss ? 12 : 1) * (G.indoor ? 1.3 : 1 + 0.5 * (G.night || 0))) : 0;
  if (gold) dropGold(gold, x, z);
  if (Math.random() < 0.16 || e.elite) dropGlobe(x, z);
  if (Math.random() < 0.06) dropPotion(Math.random() < 0.6 ? 'hp' : 'mp', x, z);
  if (e.type === 'wisp') { fx.burst(x, e.pos.y + 1.7, z, 50, [4, 1.6, 0.3], { speed: 6, size: 0.2, life: 0.8 }); fx.flash(0xff7a20, 30, 12, x, e.pos.y + 1.7, z, 0.4); sfx('boom'); e.g.visible = false; }
  if (e.elite && e.elite.aff.includes('Molten')) {
    const t = fx.telegraph(x, z, 4.5, 1.2);
    after(1.2, () => {
      fx.burst(x, e.pos.y + 0.5, z, 80, [4, 1.4, 0.2], { speed: 9, size: 0.3, life: 0.7 }); fx.flash(0xff6a10, 40, 14, x, e.pos.y + 1, z, 0.5); sfx('boom'); G.shake = Math.max(G.shake, 0.4);
      const pl = G.player;
      if (pl && !pl.dead && Math.hypot(pl.pos.x - x, pl.pos.z - z) < 4.5) pl.takeDamage(e.dmg[1] * 1.4 * nightMul(), e, true);
    });
  }
  if (e.def.boss) {
    fx.burst(x, e.pos.y + 3, z, 160, [4, 1.5, 0.3], { speed: 10, size: 0.35, life: 1.6 }); fx.flash(0xff7020, 60, 30, x, e.pos.y + 3, z, 1.5);
    sfx('roar'); G.shake = 1.2;
    emit('msg', 'The Ashen Warden falls. The vigil-fires gutter and die.', 'quest');
  }
  emit('kill', e);
}

// ---------- AI ----------
const _d = new THREE.Vector3();
function faceTo(e, x, z, dt, k = 8) { const t = Math.atan2(x - e.pos.x, z - e.pos.z); e.yaw += wrapAngle(t - e.yaw) * Math.min(1, dt * k); }
export function updateEnemies(dt) {
  const pl = G.player;
  for (const rg of REGIONS) {
    if (rg.night) {
      const dark = G.night > 0.62 && !G.indoor;
      if (dark && rg.alive + rg.queue.length < rg.n) rg.queue.push(rr(1, 14));
      if (!dark) {
        rg.queue.length = 0;
        if (G.night < 0.35) for (const e of G.enemies) if (e.region === rg && !e.dead && (e.state === 'idle' || e.state === 'wander' || e.state === 'return')) despawn(e);
      }
    }
    for (let i = rg.queue.length - 1; i >= 0; i--) {
      rg.queue[i] -= dt;
      if (rg.queue[i] <= 0 && Math.hypot(pl.pos.x - rg.x, pl.pos.z - rg.z) > rg.r + 35) { rg.queue.splice(i, 1); spawn(rg); }
    }
  }
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i];
    if (e.dead) {
      e.deadT += dt;
      if (e.type !== 'wisp') {
        const k = Math.min(1, e.deadT * 2.5);
        e.g.rotation.z = (e.def.quad ? 1.5 : 1.45) * k * k;
        if (e.deadT > 3) e.g.position.y = e.pos.y - (e.deadT - 3) * 0.6;
      }
      if (e.deadT > 5) { scene.remove(e.g); e.g.traverse(o => { if (o.material) o.material.dispose(); if (o.geometry) o.geometry.dispose(); }); G.enemies.splice(i, 1); }
      continue;
    }
    updateEnemy(e, dt, pl);
  }
  // separation
  for (let i = 0; i < G.enemies.length; i++) {
    const a = G.enemies[i]; if (a.dead || !a.g.visible) continue;
    for (let j = i + 1; j < G.enemies.length; j++) {
      const b = G.enemies[j]; if (b.dead) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, m = (a.def.r * a.sizeMul + b.def.r * b.sizeMul) * 0.9;
      const d2 = dx * dx + dz * dz;
      if (d2 < m * m && d2 > 1e-6) { const d = Math.sqrt(d2), k = (m - d) / d * 0.5; a.pos.x -= dx * k; a.pos.z -= dz * k; b.pos.x += dx * k; b.pos.z += dz * k; }
    }
  }
}

function updateEnemy(e, dt, pl) {
  const dx = pl.pos.x - e.pos.x, dz = pl.pos.z - e.pos.z, d = Math.hypot(dx, dz);
  e.t += dt;
  const engaged = e.state !== 'idle' && e.state !== 'wander';
  if (d > 160 && !engaged) { e.g.visible = false; return; }
  e.g.visible = true;
  e.atkT -= dt; e.flash -= dt; e.slowT -= dt;
  const slow = e.slowT > 0 ? 0.5 : 1;
  const alive = !pl.dead;
  const reach = (e.def.range || 2) * e.sizeMul;
  let mx = 0, mz = 0, spd = 0;
  if ((e.state === 'idle' || e.state === 'wander') && alive && d < e.def.aggro && Math.abs(pl.pos.y - e.pos.y) < 9) aggro(e);
  if (e.raid && (e.state === 'idle' || e.state === 'wander') && alive && d < 75) aggro(e, false);
  switch (e.state) {
    case 'idle':
      e.idleT -= dt;
      if (e.idleT <= 0) { const a = rr(0, 6.28), r = rr(0, e.home.r); e.tx = e.home.x + Math.cos(a) * r; e.tz = e.home.z + Math.sin(a) * r; e.state = 'wander'; if (e.def.boss) { e.tx = e.home.x; e.tz = e.home.z; } }
      break;
    case 'wander': {
      const wx = e.tx - e.pos.x, wz = e.tz - e.pos.z, wd = Math.hypot(wx, wz);
      if (wd < 1 || e.def.boss) { e.state = 'idle'; e.idleT = rr(2, 7); break; }
      mx = wx / wd; mz = wz / wd; spd = e.speed * 0.3;
      break;
    }
    case 'flee': {
      e.fleeT -= dt;
      if (e.fleeT <= 0 && d > 18) { e.state = 'idle'; e.idleT = rr(1, 4); break; }
      const vr = Math.sin(e.t * 1.3 + e.yawT) * 0.6, fx_ = -dx / (d || 1), fz_ = -dz / (d || 1);
      mx = fx_ * Math.cos(vr) - fz_ * Math.sin(vr); mz = fx_ * Math.sin(vr) + fz_ * Math.cos(vr);
      if (Math.hypot(e.pos.x, e.pos.z) > 330) { mx = -e.pos.x / 330; mz = -e.pos.z / 330; }
      spd = e.speed;
      break;
    }
    case 'return': {
      const wx = e.home.x - e.pos.x, wz = e.home.z - e.pos.z, wd = Math.hypot(wx, wz);
      e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.25 * dt);
      if (wd < 3) { e.state = 'idle'; e.idleT = 2; break; }
      mx = wx / wd; mz = wz / wd; spd = e.speed * 1.2;
      break;
    }
    case 'chase': {
      if (!alive || Math.hypot(e.pos.x - e.home.x, e.pos.z - e.home.z) > e.home.r + (e.def.boss ? 30 : 55)) { e.state = 'return'; break; }
      if (e.def.boss) {
        e.slamT -= dt; e.volleyT -= dt;
        if (e.slamT <= 0 && d < 10) { e.state = 'slam'; e.wind = 0; e.slamAt = { x: e.pos.x, z: e.pos.z }; e.tele = fx.telegraph(e.pos.x, e.pos.z, 7.5, 1.3); e.slamT = rr(7, 9); break; }
        if (e.volleyT <= 0 && d > 6) { e.state = 'cast'; e.wind = 0; e.volleyT = rr(8, 11); break; }
        if (!e.summoned && e.hp < e.maxHp * 0.6 || e.summoned === 1 && e.hp < e.maxHp * 0.3) {
          e.summoned++;
          emit('msg', 'The Warden calls his dead to rise!', 'warn'); sfx('roar');
          for (let k = 0; k < 3; k++) { const a = k * 2.1; const s = spawn(REGIONS.find(r => r.type === 'skeleton' && r.rmin), [e.pos.x + Math.cos(a) * 5, e.pos.z + Math.sin(a) * 5]); s.region.alive--; s.region = { alive: 1, queue: [], x: s.pos.x, z: s.pos.z, r: 12 }; s.home = { x: e.home.x, z: e.home.z, r: 30 }; fx.burst(s.pos.x, s.pos.y + 0.5, s.pos.z, 30, [1, 0.5, 0.2], { speed: 3, size: 0.4, normal: true }); aggro(s, false); }
        }
      }
      if (e.def.ranged) {
        faceTo(e, pl.pos.x, pl.pos.z, dt);
        if (d < 8) { mx = -dx / d; mz = -dz / d; spd = e.speed; }
        else if (d > 16) { mx = dx / d; mz = dz / d; spd = e.speed; }
        else { mx = -dz / d * Math.sin(e.t * 0.7); mz = dx / d * Math.sin(e.t * 0.7); spd = e.speed * 0.6; }
        if (e.atkT <= 0 && d < 24) { e.state = 'cast'; e.wind = 0; }
      } else if (d > reach + 0.2) { mx = dx / d; mz = dz / d; spd = e.speed; }
      else { faceTo(e, pl.pos.x, pl.pos.z, dt, 12); if (e.atkT <= 0) { e.state = 'windup'; e.wind = 0; } }
      break;
    }
    case 'windup': {
      faceTo(e, pl.pos.x, pl.pos.z, dt, 5);
      e.wind += dt * slow;
      if (e.wind >= e.def.windup * (e.cd / e.def.cd)) {
        const fwd = Math.atan2(dx, dz);
        if (alive && d < reach + 0.9 && Math.abs(wrapAngle(fwd - e.yaw)) < 1.1 && Math.abs(pl.pos.y - e.pos.y) < 2.5) {
          const dealt = pl.takeDamage(rr(e.dmg[0], e.dmg[1]) * nightMul(), e);
          if (dealt > 0 && e.elite && e.elite.aff.includes('Vampiric')) { e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.05); fx.heal(e.pos.x, e.pos.y + 1, e.pos.z); }
        }
        sfx(e.def.boss ? 'heavy' : 'swing');
        e.state = 'recover'; e.wind = 0; e.atkT = e.cd;
      }
      break;
    }
    case 'recover':
      e.wind += dt;
      if (e.wind > 0.35) e.state = 'chase';
      break;
    case 'cast': {
      faceTo(e, pl.pos.x, pl.pos.z, dt, 10);
      e.wind += dt * slow;
      if (e.wind > 0.55) {
        const n = e.def.boss ? 5 : 1;
        const from = new THREE.Vector3(e.pos.x, e.pos.y + (e.def.boss ? 4.5 : 1.7), e.pos.z);
        for (let k = 0; k < n; k++) {
          const tgt = new THREE.Vector3(pl.pos.x, pl.pos.y + 1.1, pl.pos.z);
          const dir = tgt.sub(from).normalize();
          if (n > 1) dir.applyAxisAngle(_d.set(0, 1, 0), (k - 2) * 0.16);
          fx.shoot({ pos: from, dir, speed: e.def.boss ? 15 : 17, owner: 'enemy', col: [5, 1.6, 0.3], size: e.def.boss ? 0.3 : 0.2, trail: [3, 1, 0.2], light: k === 2 || n === 1 ? 0xff6a20 : null, lightI: 10, radius: 0.35,
            onHit: (hit, p) => { fx.burst(p.x, p.y, p.z, 18, [4, 1.4, 0.2], { speed: 4, size: 0.18 }); if (hit === G.player) hit.takeDamage(rr(e.dmg[0], e.dmg[1]) * (e.def.boss ? 0.6 : 1) * nightMul(), e, true); } });
        }
        sfx('fire');
        e.state = e.def.boss ? 'recover' : 'chase'; e.wind = 0; e.atkT = e.cd * rr(0.8, 1.3);
      }
      break;
    }
    case 'slam': {
      e.wind += dt;
      if (e.wind > 1.3) {
        const { x, z } = e.slamAt;
        fx.ring(x, groundAt(x, z), z, 0.5, 8, 0.6, [3, 1, 0.3]);
        fx.dust(x, groundAt(x, z) + 0.3, z, 40, [0.4, 0.36, 0.32]);
        fx.burst(x, groundAt(x, z) + 0.5, z, 60, [4, 1.3, 0.2], { speed: 8, size: 0.25, flat: true });
        fx.flash(0xff6020, 50, 20, x, groundAt(x, z) + 2, z, 0.5);
        sfx('slam'); G.shake = Math.max(G.shake, 0.9);
        if (alive && Math.hypot(pl.pos.x - x, pl.pos.z - z) < 7.5 && pl.pos.y - groundAt(pl.pos.x, pl.pos.z) < 1.2) pl.takeDamage(rr(e.dmg[0], e.dmg[1]) * 1.7 * nightMul(), e, true);
        e.state = 'recover'; e.wind = -0.4;
      }
      break;
    }
  }
  // movement
  if (spd > 0) {
    const s = spd * slow * dt;
    const nx = e.pos.x + mx * s, nz = e.pos.z + mz * s;
    if (e.def.float || terrainHeight(nx, nz) > WATER - 0.2) { e.pos.x = nx; e.pos.z = nz; }
    faceTo(e, e.pos.x + mx, e.pos.z + mz, dt, 6);
  }
  if (e.kx || e.kz) {
    e.pos.x += e.kx * dt; e.pos.z += e.kz * dt;
    const k = Math.max(0, 1 - dt * 6); e.kx *= k; e.kz *= k; if (Math.abs(e.kx) + Math.abs(e.kz) < 0.05) e.kx = e.kz = 0;
  }
  collide(e.pos, e.def.r * e.sizeMul * 0.8, e.pos.y);
  if (alive) {
    const px = e.pos.x - pl.pos.x, pz = e.pos.z - pl.pos.z, pd = Math.hypot(px, pz), m = e.def.r * e.sizeMul * 0.8 + 0.45;
    if (pd < m && pd > 1e-4) { e.pos.x = pl.pos.x + px / pd * m; e.pos.z = pl.pos.z + pz / pd * m; }
  }
  e.pos.y = groundAt(e.pos.x, e.pos.z, e.pos.y + 0.6);
  e.g.position.copy(e.pos);
  e.g.rotation.y = e.yaw;
  animate(e, spd * slow, dt);
  // hit flash & chill tint
  const f = Math.max(0, e.flash) * 6, c = e.slowT > 0 ? 0.25 : 0;
  if (f > 0 || c > 0 || e.tinted) {
    for (const m of e.mats) m.emissive.setRGB(f * 0.9, f * 0.9 + c * 0.4, f * 0.9 + c);
    e.tinted = f > 0 || c > 0;
  }
}

function animate(e, spd, dt) {
  const p = e.p;
  e.walk += dt * spd * (e.def.quad ? 1.9 : 2.6);
  const mv = Math.min(1, spd / 2);
  const sw = Math.sin(e.walk);
  if (e.def.quad) {
    p.legs.forEach((l, i) => { l.rotation.x = Math.sin(e.walk + (i === 0 || i === 3 ? 0 : Math.PI)) * (e.type === 'hare' ? 1.1 : 0.8) * mv; });
    p.tail.rotation.x = 0.3 + Math.sin(e.t * 3) * 0.15; p.tail.rotation.y = Math.sin(e.t * 2.2) * 0.3;
    p.body.position.y = (p.bodyY || 0.78) + Math.abs(sw) * (e.type === 'hare' ? 0.12 : 0.06) * mv;
    if (!p.jaw) { p.head.rotation.x = e.state === 'idle' ? Math.max(0, Math.sin(e.t * 0.5)) * 0.9 : 0; return; } // grazing
    let lunge = 0;
    if (e.state === 'windup') lunge = -Math.min(1, e.wind / e.def.windup) * 0.3;
    if (e.state === 'recover') lunge = Math.max(0, 0.35 - e.wind) * 1.4;
    p.body.rotation.x = lunge * 0.5; p.body.position.z = lunge * 0.5;
    p.jaw.rotation.x = e.state === 'windup' || e.state === 'recover' ? 0.4 : 0.05;
    p.head.rotation.y = e.state === 'idle' ? Math.sin(e.t * 0.8) * 0.4 : 0;
    return;
  }
  if (e.type === 'wisp') {
    p.body.position.y = 1.7 + Math.sin(e.t * 2) * 0.2;
    p.orbs.forEach((o, i) => { const a = e.t * 3 + i * 2.09; o.position.set(Math.cos(a) * 0.65, Math.sin(a * 1.3) * 0.25, Math.sin(a) * 0.65); });
    p.shell.scale.setScalar(1 + Math.sin(e.t * 6) * 0.08 + (e.state === 'cast' ? e.wind * 0.8 : 0));
    if (Math.random() < 0.5) fx.fire(e.pos.x, e.pos.y + p.body.position.y - 0.2, e.pos.z, 0.5);
    return;
  }
  // humanoids
  p.legL.rotation.x = sw * 0.7 * mv; p.legR.rotation.x = -sw * 0.7 * mv;
  p.hips.position.y = 0.95 + Math.abs(Math.cos(e.walk)) * 0.04 * mv;
  let ar = sw * 0.5 * mv, al = -sw * 0.5 * mv;
  if (e.state === 'windup') { const k = Math.min(1, e.wind / e.def.windup); ar = -2.7 * k; if (e.type === 'ghoul') al = -2.4 * k; }
  else if (e.state === 'recover') { const k = Math.min(1, Math.max(0, e.wind) / 0.12); ar = lerp(-2.7, -0.3, k); if (e.type === 'ghoul') al = lerp(-2.4, -0.3, k); }
  else if (e.state === 'slam') { const k = Math.min(1, e.wind / 1.0); ar = -3 * k; al = -3 * k; }
  else if (e.state === 'cast') { ar = -1.6; }
  else if (e.state === 'idle') { ar = Math.sin(e.t * 1.3) * 0.05; al = -ar; }
  p.armR.rotation.x = lerp(p.armR.rotation.x, ar, Math.min(1, dt * 18));
  p.armL.rotation.x = lerp(p.armL.rotation.x, al, Math.min(1, dt * 18));
  p.spine.rotation.y = e.state === 'recover' ? -0.3 : 0;
  if (e.def.boss && Math.random() < 0.6) fx.add(e.pos.x + rr(-1, 1), e.pos.y + rr(1, 4), e.pos.z + rr(-1, 1), rr(-0.3, 0.3), rr(0.5, 1.5), rr(-0.3, 0.3), 1.2, 0.08, 0.02, 4, 1.4, 0.2, 1, -0.2, 0.2);
}

// ---------- villagers ----------
export function makeNPC(id, name, title, x, z, o, opt = {}) {
    const { g, p } = humanoid(o);
    const y = groundAt(x, z);
    g.position.set(x, y, z);
    g.rotation.y = opt.yaw ?? Math.atan2(-x, -z);
    if (opt.scale) g.scale.setScalar(opt.scale);
    (scene || G.scene).add(g);
    if (!opt.walker) addCollider({ x, z, r: 0.5, top: y + 3 });
    const el = document.createElement('div'); el.className = 'npclabel'; el.innerHTML = `<b></b><span></span>`;
    el.querySelector('b').textContent = name; el.querySelector('span').textContent = title;
    document.getElementById('labels').appendChild(el);
    const n = Object.assign({ id, name, title, x, z, y, g, p, el, t: rr(0, 5), yaw: g.rotation.y, face: g.rotation.y }, opt);
    G.npcs.push(n);
    return n;
}
export function buildNPCs() {
  const make = makeNPC;
  const elder = make('elder', 'Elder Maren', 'Quest giver', 4, 6.5, { skin: 0xd9b89a, cloth: 0x4a4258, robe: true, beard: true, hood: true });
  const staff = mesh(new THREE.CylinderGeometry(0.03, 0.04, 1.9, 6), M(0x5b4128), elder.p.handR, 0, 0.3, 0.05);
  mesh(new THREE.SphereGeometry(0.07, 8, 6), glow(0x9fd0ff), staff, 0, 0.98, 0);
  make('merchant', 'Odo', 'Trader', -10.4, 3, { skin: 0xe0b896, cloth: 0x3f6a3a, hat: 0x5b4128, bulk: 1.15 });
  make('smith', 'Brakka', 'Smith · use the forge', 17.5, 1.8, { skin: 0xb88a6a, cloth: 0x4b3a2a, bulk: 1.25, sleeve: false });
}
const _np = new THREE.Vector3();
export function updateNPCs(dt, cam) {
  const pl = G.player, W = innerWidth, H = innerHeight;
  for (const n of G.npcs) {
    n.t += dt;
    if (n.hidden) { n.g.visible = false; n.el.style.display = 'none'; continue; }
    n.g.visible = true;
    const d = Math.hypot(pl.pos.x - n.x, pl.pos.z - n.z);
    if (!n.walker) {
      const target = d < 7 ? Math.atan2(pl.pos.x - n.x, pl.pos.z - n.z) : n.face;
      n.yaw += wrapAngle(target - n.yaw) * Math.min(1, dt * 3);
      n.g.rotation.y = n.yaw;
      n.p.spine.rotation.x = Math.sin(n.t * 1.4) * 0.02;
      n.p.armR.rotation.x = n.id === 'smith' ? (Math.sin(n.t * 3) > 0.6 ? -1.6 : -0.6) : n.anim === 'stir' ? -0.9 + Math.sin(n.t * 2.2) * 0.25 : n.anim === 'rod' ? -1.1 : -0.25 + Math.sin(n.t * 0.9) * 0.05;
      if (n.anim === 'stir') n.p.armL.rotation.x = -0.9 + Math.cos(n.t * 2.2) * 0.25;
    }
    _np.set(n.x, n.y + 2.35 * (n.scale || 1), n.z).project(cam);
    if (d > (n.walker ? 14 : 22) || _np.z > 1 || G.paused) { n.el.style.display = 'none'; continue; }
    n.el.style.display = 'block';
    n.el.style.transform = `translate(${(_np.x * 0.5 + 0.5) * W}px,${(-_np.y * 0.5 + 0.5) * H}px) translate(-50%,-100%)`;
    if (n.id === 'elder') {
      const ready = Object.values(P.quests).some(q => q.s === 'ready');
      const avail = !ready && !!nextQuest();
      n.el.dataset.mark = ready ? '?' : avail ? '!' : G.npcMark ? G.npcMark(n.id) : '';
    } else if (G.npcMark) { const m = G.npcMark(n.id); if (n.el.dataset.mark !== m) n.el.dataset.mark = m; }
  }
}
