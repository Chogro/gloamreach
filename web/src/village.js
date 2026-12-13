// Hearthmere grows: an inn, a chapel, the herbalist's hut, a barn, a watchtower and more cottages;
// the stash, the bounty board, cookfires, the fisher's dock, and villagers who keep their own hours
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, rr, ri, pick, clamp, wrapAngle } from './util.js';
import { W, LOC, terrainHeight, groundAt, addCollider, collide, fires } from './world.js';
import { textures, boxGeo } from './textures.js';
import { makeNPC } from './enemies.js';
import { readLore } from './content.js';
import * as fx from './fx.js';
import { openStash, openBoard, openCook, openBrew, showLore } from './panels.js';

const D2R = Math.PI / 180;
const polar = (deg, r) => [Math.cos(deg * D2R) * r, Math.sin(deg * D2R) * r];
const faceCenter = (x, z) => Math.atan2(-x, -z);
// a local offset (lx along the front, lz outwards through the front) to world space
const toWorld = (x, z, rot, lx, lz) => [x + lx * Math.cos(rot) + lz * Math.sin(rot), z - lx * Math.sin(rot) + lz * Math.cos(rot)];
export const torches = []; // light-pool candidates: { x, y, z, I, d, col, night, indoor, follow }
W.torches = torches;

// ---------- static geometry is merged per material, so dozens of buildings cost a handful of draw calls ----------
const batch = new Map();
function bake(group) {
  group.updateMatrixWorld(true);
  group.traverse(o => {
    if (!o.isMesh) return;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    g.applyMatrix4(o.matrixWorld);
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    g.clearGroups();
    let l = batch.get(o.material); if (!l) batch.set(o.material, l = []); l.push(g);
  });
}
function flush(scene) {
  for (const [mat, list] of batch) {
    const m = new THREE.Mesh(mergeGeometries(list), mat);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }
  batch.clear();
}
const add = (parent, geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; parent.add(m); return m; };
const gableRoof = (w, h, depth) => {
  const sh = new THREE.Shape(); sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(0, h); sh.closePath();
  const rg = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: false });
  const uv = rg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.35, uv.getY(i) * 0.35);
  return rg;
};

let M;
function building(x, z, w, d, hw, o = {}) {
  const rot = o.rot ?? faceCenter(x, z);
  const y = terrainHeight(x, z);
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
  const wall = o.wall || M.plaster, roof = o.roof || M.roof;
  add(g, boxGeo(w + 0.5, 1.2, d + 0.5, 0.4), M.stone, 0, 0.2, 0);
  add(g, boxGeo(w, hw, d, 0.4), wall, 0, 0.8 + hw / 2, 0);
  if (wall !== M.stone) {
    for (const [px, pz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) add(g, boxGeo(0.3, hw, 0.3), M.wood, px, 0.8 + hw / 2, pz);
    add(g, boxGeo(w + 0.1, 0.25, 0.3), M.wood, 0, 0.8 + hw, d / 2);
    add(g, boxGeo(w + 0.1, 0.25, 0.3), M.wood, 0, 0.8 + hw, -d / 2);
    add(g, boxGeo(w + 0.1, 0.22, 0.28), M.wood, 0, 0.8 + hw * 0.5, d / 2 + 0.02);
  }
  add(g, gableRoof(w + 1.4, w * (o.pitch || 0.42), d + 1.2), roof, 0, 0.8 + hw, -(d + 1.2) / 2);
  const dw = o.doorW || 1.3, dh = o.doorH || 2.2, dx = o.doorX ?? w * 0.18;
  add(g, boxGeo(dw, dh, 0.15), M.wood, dx, 0.8 + dh / 2, d / 2 + 0.06);
  const rows = o.rows || [0.62];
  for (const ry of rows) {
    for (const wx of o.winX || [-w * 0.3, w * 0.36]) if (Math.abs(wx - dx) > dw / 2 + 0.6 || ry > 0.62) add(g, new THREE.BoxGeometry(0.9, 0.85, 0.1), M.win, wx, 0.8 + hw * ry, d / 2 + 0.04);
    add(g, new THREE.BoxGeometry(0.1, 0.85, 0.9), M.win, w / 2 + 0.04, 0.8 + hw * ry, 0);
    add(g, new THREE.BoxGeometry(0.1, 0.85, 0.9), M.win, -w / 2 - 0.04, 0.8 + hw * ry, 0);
  }
  if (o.chimney !== false) {
    const cy = 0.8 + hw + w * (o.pitch || 0.42) * 0.7;
    add(g, boxGeo(0.8, 2.6, 0.8), M.stone, w * 0.3, cy, -d * 0.2);
    const [sx, sz] = toWorld(x, z, rot, w * 0.3, -d * 0.2);
    fires.push({ x: sx, y: y + cy + 1.4, z: sz, smoke: true });
  }
  addCollider({ box: true, x, z, hx: (w + 0.5) / 2, hz: (d + 0.5) / 2, c: Math.cos(rot), s: Math.sin(rot), top: 99, bottom: -99 });
  const [doorX, doorZ] = toWorld(x, z, rot, dx, d / 2 + 1.4);
  const h = { x, z, y, rot, w, d, g, door: { x: doorX, z: doorZ } };
  if (o.home !== false) W.houses.push(h);
  return h;
}
function lanternAt(parent, x, y, z, wx, wy, wz) {
  add(parent, new THREE.BoxGeometry(0.3, 0.4, 0.3), M.lantern, x, y, z);
  torches.push({ x: wx, y: wy, z: wz, I: 9, d: 13, col: 0xffb35c, night: true });
}
function lampPost(lx, lz) {
  const y = terrainHeight(lx, lz), rot = faceCenter(lx, lz) + Math.PI / 2;
  const g = new THREE.Group(); g.position.set(lx, y, lz); g.rotation.y = rot;
  add(g, boxGeo(0.2, 3.4, 0.2), M.wood, 0, 1.7, 0);
  add(g, boxGeo(0.9, 0.12, 0.12), M.wood, 0.35, 3.3, 0);
  const [wx, wz] = toWorld(lx, lz, rot, 0.7, 0);
  lanternAt(g, 0.7, 2.95, 0, wx, y + 2.9, wz);
  bake(g);
  addCollider({ x: lx, z: lz, r: 0.25, top: 99 });
}
function campfire(scene, x, z, label = 'Cook at the campfire', station = 'fire') {
  const y = groundAt(x, z);
  const g = new THREE.Group(); g.position.set(x, y, z);
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2; const s = add(g, new THREE.DodecahedronGeometry(0.22, 0), M.stone, Math.cos(a) * 0.75, 0.1, Math.sin(a) * 0.75); s.scale.set(1, 0.7, 1); }
  for (let i = 0; i < 4; i++) { const l = add(g, new THREE.CylinderGeometry(0.07, 0.08, 1.1, 6), M.wood, 0, 0.18, 0, i * 0.8); l.rotation.z = Math.PI / 2 - 0.35; }
  for (const s of [-1, 1]) add(g, boxGeo(0.08, 1.2, 0.08), M.wood, s * 0.95, 0.6, 0);
  add(g, new THREE.CylinderGeometry(0.03, 0.03, 2.1, 5), M.iron, 0, 1.15, 0).rotation.z = Math.PI / 2;
  bake(g);
  fires.push({ x, y: y + 0.3, z, s: 0.55, embers: true });
  torches.push({ x, y: y + 1, z, I: 14, d: 16, col: 0xff8a3a });
  addCollider({ x, z, r: 0.9, top: y + 0.5 });
  G.spots.push({ x, y, z, range: 3, dot: 0.2, label, use: () => openCook(station) });
}

// ---------- build ----------
export function buildVillage2(scene) {
  M = W.vM;
  const tx = textures();
  const moss = M.roof.clone(); moss.color.setHex(0x7c8f5a);
  const slate = M.roof.clone(); slate.color.setHex(0x6e7480);
  const plank = M.wood.clone(); plank.color.setHex(0x7b5a3e);
  const hay = new THREE.MeshStandardMaterial({ color: 0xc9a752, roughness: 1 });
  const paper = new THREE.MeshStandardMaterial({ color: 0xe8dcbc, roughness: 1, side: THREE.DoubleSide });
  const bronze = new THREE.MeshStandardMaterial({ color: 0xa8783a, metalness: 0.85, roughness: 0.35 });
  const brewMat = new THREE.MeshStandardMaterial({ color: 0x1a3008, emissive: 0x7aff3a, emissiveIntensity: 1.6, roughness: 0.3 });

  // cottages on the outer ring, doors toward the well
  for (const [deg, r, w, d, hw] of [[338, 48, 8, 6, 3], [77, 47, 7.5, 6, 3], [121, 46, 7.5, 6, 3.1], [198, 47, 8, 6.5, 3], [240, 48, 7.5, 6, 3], [266, 48, 8, 6, 3.2]]) {
    const [x, z] = polar(deg, r); bake(building(x, z, w, d, hw).g);
  }

  // the inn: two storeys, a porch with lanterns, a sign and a cookfire out front
  {
    const [x, z] = polar(12, 47);
    const inn = building(x, z, 13, 8, 5.6, { rows: [0.32, 0.76], winX: [-4.4, -1.6, 4.4], pitch: 0.36, home: false });
    const g = inn.g;
    add(g, boxGeo(13.1, 0.25, 0.3), M.wood, 0, 0.8 + 5.6 * 0.54, 4.02);
    for (const px of [0.6, 4.1]) add(g, boxGeo(0.22, 2.9, 0.22), M.wood, px, 0.8 + 1.45, 6.1);
    const pr = add(g, boxGeo(4.4, 0.16, 2.6), M.roof, 2.35, 0.8 + 2.95, 5.0); pr.rotation.x = 0.2;
    for (const lx of [0.6, 4.1]) { const [wx, wz] = toWorld(x, z, inn.rot, lx, 6.1); lanternAt(g, lx, 0.8 + 2.5, 6.3, wx, inn.y + 3.3, wz); }
    // hanging sign
    const c = document.createElement('canvas'); c.width = 256; c.height = 128;
    const k = c.getContext('2d'); k.fillStyle = '#3a2614'; k.fillRect(0, 0, 256, 128); k.strokeStyle = '#c9a44a'; k.lineWidth = 6; k.strokeRect(6, 6, 244, 116);
    k.fillStyle = '#f0d488'; k.textAlign = 'center'; k.font = 'bold 30px Cinzel, Georgia, serif'; k.fillText('The Drowsy', 128, 54); k.fillText('Lantern', 128, 92);
    const st = new THREE.CanvasTexture(c); st.colorSpace = THREE.SRGBColorSpace;
    const sign = new THREE.Mesh(new THREE.BoxGeometry(2.0, 1.0, 0.08), [plank, plank, plank, plank, new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 }), new THREE.MeshStandardMaterial({ map: st, roughness: 0.8 })]);
    const [sx, sz] = toWorld(x, z, inn.rot, -3.4, 5.0);
    sign.position.set(sx, inn.y + 4.5, sz); sign.rotation.y = inn.rot + Math.PI / 2; sign.castShadow = true; scene.add(sign);
    add(g, boxGeo(0.12, 0.12, 1.3), M.wood, -3.4, 5.1, 4.5);
    for (let i = 0; i < 3; i++) add(g, new THREE.CylinderGeometry(0.4, 0.4, 0.8, 10), plank, 5.6 - i * 0.2, 0.4 + (i === 2 ? 0.8 : 0), 5.0 + (i === 1 ? 0.9 : 0));
    bake(g);
    const [hx, hz] = toWorld(x, z, inn.rot, -4.6, 7.4);
    campfire(scene, hx, hz, 'Cook at the inn hearth', 'hearth');
    const [nx, nz] = toWorld(x, z, inn.rot, -2.0, 6.0);
    makeNPC('innkeep', 'Tamsin', 'Innkeeper · cooking', nx, nz, { skin: 0xe2bc9a, cloth: 0x7a3a2a, bulk: 1.1 }, { yaw: inn.rot });
  }

  // the chapel of the vigil: stone, a bell tower over the door, the rite on a lectern
  {
    const [x, z] = polar(99, 48);
    const ch = building(x, z, 8, 13, 4.8, { wall: M.stone, roof: slate, pitch: 0.62, doorX: 0, doorW: 1.6, doorH: 2.8, chimney: false, home: false, winX: [-2.6, 2.6] });
    const g = ch.g;
    add(g, boxGeo(3.4, 12.8, 3.4, 0.4), M.stone, 0, 6.4, 6.5 - 1.7);
    for (const s of [-1, 1]) add(g, boxGeo(0.12, 1.3, 3.5), M.coal.clone(), s * 1.66, 11.2, 6.5 - 1.7).material.emissiveIntensity = 0;
    const cone = new THREE.ConeGeometry(2.7, 3.6, 4); cone.rotateY(Math.PI / 4);
    add(g, cone, slate, 0, 12.8 + 1.8, 6.5 - 1.7);
    add(g, new THREE.CylinderGeometry(0.5, 0.75, 0.9, 12, 1, true), bronze, 0, 11.3, 6.5 - 1.7);
    add(g, new THREE.CircleGeometry(0.7, 16), M.win, 0, 7.4, 6.5 + 0.03);
    // lectern
    add(g, boxGeo(0.35, 1.0, 0.35), M.wood, 2.8, 0.5, 8.6);
    const top = add(g, boxGeo(0.9, 0.08, 0.6), M.wood, 2.8, 1.05, 8.6); top.rotation.x = -0.35;
    const pg = add(g, new THREE.PlaneGeometry(0.75, 0.5), paper, 2.8, 1.1, 8.6); pg.rotation.x = -Math.PI / 2 + 0.35;
    bake(g);
    const [lx, lz] = toWorld(x, z, ch.rot, 2.8, 8.6);
    addCollider({ x: lx, z: lz, r: 0.4, top: ch.y + 1.2 });
    G.spots.push({ x: lx, y: ch.y, z: lz, range: 2.6, dot: 0.3, label: 'Read the book on the lectern', use: () => { readLore('vigil'); showLore('vigil'); } });
    const [nx, nz] = toWorld(x, z, ch.rot, -2.4, 8.4);
    makeNPC('priest', 'Sister Ilse', 'Keeper of the chapel', nx, nz, { skin: 0xd8b49a, cloth: 0x2e3448, robe: true, hood: true }, { yaw: ch.rot });
  }

  // the herbalist's hut and her cauldron
  {
    const [x, z] = polar(163, 45);
    const hut = building(x, z, 7, 6, 2.8, { roof: moss, home: false });
    const g = hut.g;
    for (let i = 0; i < 5; i++) { const b = add(g, new THREE.ConeGeometry(0.12, 0.45, 6), new THREE.MeshStandardMaterial({ color: [0x6a8a3a, 0x8a6a3a, 0x9a4a6a][i % 3], roughness: 1 }), -2.6 + i * 0.55, 0.8 + 2.4, 3.25); b.rotation.x = Math.PI; }
    add(g, boxGeo(1.1, 0.8, 0.7), plank, -2.8, 0.4, 4.0);
    add(g, boxGeo(0.4, 0.08, 0.3), new THREE.MeshStandardMaterial({ color: 0x5a2a1a, roughness: 0.8 }), -2.8, 0.84, 4.0);
    bake(g);
    const [cx, cz] = toWorld(x, z, hut.rot, 2.0, 5.4);
    const cy = groundAt(cx, cz);
    const cg = new THREE.Group(); cg.position.set(cx, cy, cz);
    const pot = new THREE.LatheGeometry([[0.2, 0.05], [0.55, 0.15], [0.7, 0.45], [0.66, 0.8], [0.6, 0.86], [0.64, 0.9]].map(([r, h]) => new THREE.Vector2(r, h)), 16);
    const potMat = M.iron.clone(); potMat.side = THREE.DoubleSide;
    add(cg, pot, potMat, 0, 0.35, 0);
    const brewTop = add(cg, new THREE.CircleGeometry(0.6, 16), brewMat, 0, 0.35 + 0.78, 0); brewTop.rotation.x = -Math.PI / 2;
    for (let i = 0; i < 3; i++) { const a = i * 2.09; const l = add(cg, boxGeo(0.07, 0.6, 0.07), M.iron, Math.cos(a) * 0.5, 0.3, Math.sin(a) * 0.5); l.rotation.z = Math.cos(a) * 0.2; l.rotation.x = -Math.sin(a) * 0.2; }
    for (let i = 0; i < 4; i++) { const l = add(cg, new THREE.CylinderGeometry(0.05, 0.06, 0.8, 6), M.wood, 0, 0.1, 0, i * 0.8); l.rotation.z = Math.PI / 2; }
    scene.add(cg); cg.traverse(o => { if (o.isMesh) o.castShadow = true; });
    fires.push({ x: cx, y: cy + 0.15, z: cz, s: 0.35 });
    torches.push({ x: cx, y: cy + 1, z: cz, I: 7, d: 10, col: 0x9aff5a });
    W.cauldron = { x: cx, y: cy + 1.1, z: cz };
    addCollider({ x: cx, z: cz, r: 0.75, top: cy + 1.2 });
    G.spots.push({ x: cx, y: cy, z: cz, range: 2.8, dot: 0.2, label: 'Brew at the cauldron', use: () => openBrew() });
    const [bx, bz] = toWorld(x, z, hut.rot, -2.8, 4.0);
    G.spots.push({ x: bx, y: hut.y, z: bz, range: 2.4, dot: 0.3, label: 'Read the herbal primer', use: () => { readLore('primer'); showLore('primer'); } });
    const [nx, nz] = toWorld(x, z, hut.rot, 0.4, 5.6);
    makeNPC('herbalist', 'Wren', 'Herbalist · alchemy', nx, nz, { skin: 0xc9a183, cloth: 0x4a6a3a, hood: true }, { yaw: hut.rot + 0.9, anim: 'stir' });
  }

  // the barn
  {
    const [x, z] = polar(313, 50);
    const barn = building(x, z, 11, 8, 4.4, { wall: plank, doorW: 3.2, doorH: 3.4, doorX: 0, chimney: false, home: false, winX: [-4, 4] });
    const g = barn.g;
    for (const [hx, hz] of [[-3.6, 5.2], [-2.4, 5.6], [3.8, 5.0]]) { const b = add(g, new THREE.CylinderGeometry(0.6, 0.6, 1.1, 12), hay, hx, 0.6, hz); b.rotation.z = Math.PI / 2; }
    add(g, boxGeo(0.9, 0.8, 0.9), plank, 4.9, 0.4, 5.6);
    bake(g);
  }

  // the watchtower
  {
    const [x, z] = polar(254, 47);
    const y = terrainHeight(x, z), rot = faceCenter(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot;
    for (const [px, pz] of [[-1.8, -1.8], [1.8, -1.8], [-1.8, 1.8], [1.8, 1.8]]) add(g, boxGeo(0.35, 10, 0.35), M.wood, px, 5, pz);
    add(g, boxGeo(4.6, 0.3, 4.6), M.wood, 0, 7, 0);
    for (const s of [-1, 1]) { add(g, boxGeo(4.6, 0.9, 0.15), plank, 0, 7.6, s * 2.25); add(g, boxGeo(0.15, 0.9, 4.6), plank, s * 2.25, 7.6, 0); }
    for (const s of [-1, 1]) { const b = add(g, boxGeo(0.15, 5.6, 0.15), M.wood, s * 1.8, 3.6, 0); b.rotation.x = s * 0.62; }
    const cone = new THREE.ConeGeometry(3.6, 2.4, 4); cone.rotateY(Math.PI / 4);
    add(g, cone, M.roof, 0, 10 + 1.2, 0);
    add(g, boxGeo(0.7, 6.8, 0.1), M.wood, 0.9, 3.4, 2.0);
    for (let i = 0; i < 10; i++) add(g, boxGeo(0.7, 0.06, 0.12), M.wood, 0.9, 0.5 + i * 0.65, 2.05);
    const [lx, lz] = toWorld(x, z, rot, 0, 2.4);
    lanternAt(g, 0, 7.9, 2.4, lx, y + 7.9, lz);
    bake(g);
    addCollider({ box: true, x, z, hx: 2.1, hz: 2.1, c: Math.cos(rot), s: Math.sin(rot), top: 99 });
    W.tower = { x: lx, z: lz };
  }

  // more lamp posts along the lanes
  for (const [deg, r] of [[46, 40], [128, 38], [218, 40], [290, 40], [12, 36], [163, 34], [99, 36], [340, 40]]) lampPost(...polar(deg, r));

  // the stash: an iron-bound strongbox by the well
  {
    const sx = -4.4, sz = 9.2, y = terrainHeight(sx, sz), rot = faceCenter(sx, sz);
    const g = new THREE.Group(); g.position.set(sx, y, sz); g.rotation.y = rot;
    add(g, boxGeo(1.5, 0.8, 0.95), plank, 0, 0.4, 0);
    const lid = add(g, new THREE.CylinderGeometry(0.47, 0.47, 1.5, 12, 1, false, 0, Math.PI), plank, 0, 0.8, 0); lid.rotation.z = Math.PI / 2;
    for (const bx of [-0.55, 0, 0.55]) { add(g, new THREE.BoxGeometry(0.08, 0.82, 0.98), M.iron, bx, 0.41, 0); const b = add(g, new THREE.CylinderGeometry(0.5, 0.5, 0.08, 12, 1, false, 0, Math.PI), M.iron, bx, 0.8, 0); b.rotation.z = Math.PI / 2; }
    add(g, new THREE.BoxGeometry(0.22, 0.26, 0.08), bronze, 0, 0.72, 0.5);
    bake(g);
    addCollider({ box: true, x: sx, z: sz, hx: 0.75, hz: 0.5, c: Math.cos(rot), s: Math.sin(rot), top: y + 1.25, walk: true });
    G.spots.push({ x: sx, y, z: sz, range: 2.8, dot: 0.3, label: 'Open your stash', use: () => openStash() });
  }

  // the bounty board
  {
    const bx = 5, bz = -12.5, y = terrainHeight(bx, bz), rot = faceCenter(bx, bz);
    const g = new THREE.Group(); g.position.set(bx, y, bz); g.rotation.y = rot;
    for (const s of [-1, 1]) add(g, boxGeo(0.2, 2.8, 0.2), M.wood, s * 1.3, 1.4, 0);
    add(g, boxGeo(2.6, 1.5, 0.12), plank, 0, 1.65, 0);
    const rf = add(g, boxGeo(3.1, 0.12, 0.8), M.roof, 0, 2.85, 0.05); rf.rotation.x = 0.15;
    for (let i = 0; i < 7; i++) { const p = add(g, new THREE.PlaneGeometry(0.42, 0.55), paper, -0.95 + (i % 4) * 0.62 + (i > 3 ? 0.3 : 0), 1.95 - (i > 3 ? 0.62 : 0), 0.07); p.rotation.z = rr(-0.12, 0.12); }
    bake(g);
    addCollider({ box: true, x: bx, z: bz, hx: 1.4, hz: 0.2, c: Math.cos(rot), s: Math.sin(rot), top: 99 });
    W.board = { x: bx, z: bz };
    G.spots.push({ x: bx, y, z: bz, range: 3, dot: 0.3, label: 'Read the bounty board', use: () => openBoard() });
    const [nx, nz] = toWorld(bx, bz, rot, 2.4, 0.9);
    makeNPC('captain', 'Captain Hollis', 'Watch captain · bounties', nx, nz, { skin: 0xc49a7a, cloth: 0x5a2a22, bulk: 1.15, hat: 0x3a3a40 }, { yaw: rot });
  }

  // the fisher's dock on the north shore of the mere
  {
    const L = LOC.lake, dl = Math.hypot(L.x, L.z), ux = -L.x / dl, uz = -L.z / dl;
    let sd = 40; for (; sd < 95; sd += 0.5) if (terrainHeight(L.x + ux * sd, L.z + uz * sd) > 0.3) break;
    const shx = L.x + ux * sd, shz = L.z + uz * sd;
    const rot = Math.atan2(ux, uz); // local +z points ashore
    const len = 14, top = 0.62;
    const g = new THREE.Group(); g.position.set(shx - ux * (len / 2 - 2), 0, shz - uz * (len / 2 - 2)); g.rotation.y = rot;
    add(g, boxGeo(2.4, 0.16, len, 0.6), plank, 0, top - 0.08, 0);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) add(g, new THREE.CylinderGeometry(0.12, 0.14, 3, 6), M.wood, s * 1.05, top - 1.5, -len / 2 + 0.5 + i * (len - 1) / 4);
    const boat = new THREE.CylinderGeometry(0.85, 0.85, 3.4, 12, 1, true, -Math.PI / 2, Math.PI); boat.rotateX(Math.PI / 2); boat.scale(1, 0.55, 1);
    const bm = plank.clone(); bm.side = THREE.DoubleSide;
    add(g, boat, bm, 2.6, 0.4, -2);
    add(g, boxGeo(1.5, 0.07, 0.35), plank, 2.6, 0.22, -2.2);
    bake(g);
    addCollider({ box: true, x: g.position.x, z: g.position.z, hx: 1.2, hz: len / 2, c: Math.cos(rot), s: Math.sin(rot), top, bottom: -5, walk: true });
    // Fenn's hut beside the dock
    const px = -uz, pz = ux;
    let hx = shx + px * 10 + ux * 5, hz = shz + pz * 10 + uz * 5;
    if (terrainHeight(hx, hz) < 0.6) { hx = shx - px * 10 + ux * 5; hz = shz - pz * 10 + uz * 5; }
    const hut = building(hx, hz, 6, 5, 2.6, { rot: Math.atan2(-ux, -uz) + 0.4, home: false, roof: moss });
    add(hut.g, boxGeo(1.1, 0.8, 0.7), plank, -1.6, 0.4, 3.4);
    add(hut.g, boxGeo(0.4, 0.08, 0.3), new THREE.MeshStandardMaterial({ color: 0x2a3a5a, roughness: 0.8 }), -1.6, 0.84, 3.4);
    for (let i = 0; i < 3; i++) add(hut.g, new THREE.CylinderGeometry(0.02, 0.02, 1.6, 4), M.wood, 3.1, 1.6, -1 + i * 0.6).rotation.x = 0.3;
    bake(hut.g);
    addCollider({ x: toWorld(hx, hz, hut.rot, -1.6, 3.4)[0], z: toWorld(hx, hz, hut.rot, -1.6, 3.4)[1], r: 0.5, top: hut.y + 1.2 });
    const [lx, lz] = toWorld(hx, hz, hut.rot, -1.6, 3.4);
    G.spots.push({ x: lx, y: groundAt(lx, lz), z: lz, range: 2.4, dot: 0.3, label: "Read the fisher's almanac", use: () => { readLore('almanac'); showLore('almanac'); } });
    campfire(scene, shx + px * 4 + ux * 3.5, shz + pz * 4 + uz * 3.5, 'Cook at the campfire');
    const fx_ = shx - ux * 6.5, fz_ = shz - uz * 6.5;
    const fenn = makeNPC('fisher', 'Fenn', 'Fisher', fx_ + px * 0.6, fz_ + pz * 0.6, { skin: 0xd4a888, cloth: 0x3a5a6a, hat: 0x6a5a3a }, { yaw: rot + Math.PI, anim: 'rod' });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, 2.6, 5), M.wood); rod.position.set(0, -0.1, 0.9); rod.rotation.x = 1.0; fenn.p.handR.add(rod);
    W.dock = { x: shx, z: shz, ux, uz, end: { x: shx - ux * (len - 1), z: shz - uz * (len - 1) } };
  }

  // campfires out in the wild
  campfire(scene, 150, 18, 'Cook at the hunters\' campfire');
  campfire(scene, -128, -126, 'Cook at the quarry campfire');
  campfire(scene, -166, 116, 'Cook at the campfire');
  G.spots.push({ x: 151.6, y: groundAt(151.6, 19.6), z: 19.6, range: 2.4, dot: 0.3, label: "Read the hunter's notes", use: () => { readLore('hunter'); showLore('hunter'); } });
  {
    const g = new THREE.Group(); const y = groundAt(151.6, 19.6); g.position.set(151.6, y, 19.6);
    add(g, boxGeo(0.6, 0.35, 0.5), plank, 0, 0.18, 0); const pg = add(g, new THREE.PlaneGeometry(0.4, 0.3), paper, 0, 0.37, 0); pg.rotation.x = -Math.PI / 2;
    bake(g);
  }

  flush(scene);
}

// ---------- villagers ----------
const WP = [[0, 6.5], [5, 3], [-6, 4], [-8, -4], [3, -7], [-9, 1], [11, 3], [9.5, -7], [-3, 12], [10, 12], [-12, -10],
  ...[48, 56, 140, 218, 287, 340, 12].map(d => polar(d, 36)), ...[30, 160, 300].map(d => polar(d, 18))];
const FOLK = [
  ['Pell', { skin: 0xd9b090, cloth: 0x6a5232, hat: 0xb89a52 }],
  ['Marta', { skin: 0xe6c2a4, cloth: 0x7a2a3a, robe: true }],
  ['Oswin', { skin: 0xd0b098, cloth: 0x4a4a52, beard: true, hunch: 0.25 }],
  ['Bree', { skin: 0xf0cca8, cloth: 0x3a6a8a }, 0.66],
  ['Garrick', { skin: 0xb8906a, cloth: 0x5a3a22, bulk: 1.2, sleeve: false }],
  ['Ysolde', { skin: 0xe0bc9c, cloth: 0x2e4e5e, hood: true, robe: true }],
];
const folk = [];
export function initVillagers() {
  const homes = W.houses.slice().sort(() => Math.random() - 0.5);
  FOLK.forEach(([name, look, scale], i) => {
    const h = homes[i % homes.length];
    const n = makeNPC('v:' + name, name, scale ? 'Village child' : 'Villager', h.door.x, h.door.z, look, { walker: true, scale: scale || 0 });
    if (scale) n.g.scale.setScalar(scale);
    Object.assign(n, { home: h.door, st: 'idle', wait: rr(0, 4), tx: n.x, tz: n.z, stuck: 0, talkT: 0, spd: scale ? 1.9 : 1.35 });
    folk.push(n);
  });
  // two night watchmen who walk the palisade with torches
  for (let i = 0; i < 2; i++) {
    const n = makeNPC('watch' + i, i ? 'Watchman Dell' : 'Watchwoman Ama', 'Night watch', W.tower.x, W.tower.z, { skin: i ? 0xc49a7a : 0xd8b090, cloth: 0x5a2a22, hat: 0x3a3a40 }, { walker: true });
    const torch = new THREE.Group(); n.p.handR.add(torch); torch.position.set(0, -0.05, 0.05); torch.rotation.x = 1.3;
    torch.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 0.7, 6), W.vM.wood));
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.4, 0.6) })); fl.position.y = 0.4; torch.add(fl);
    Object.assign(n, { watch: true, ang: i * Math.PI, st: 'off', hidden: true, flame: fl, spd: 1.5 });
    torches.push({ x: 0, y: 0, z: 0, I: 11, d: 14, col: 0xffa24a, follow: n });
    folk.push(n);
  }
}
const _w = new THREE.Vector3();
function walkAnim(n, spd, dt) {
  n.walk = (n.walk || 0) + dt * spd * 2.8;
  const mv = Math.min(1, spd / 1.1), sw = Math.sin(n.walk);
  n.p.legL.rotation.x = sw * 0.6 * mv; n.p.legR.rotation.x = -sw * 0.6 * mv;
  if (!n.watch) n.p.armR.rotation.x = -sw * 0.4 * mv - 0.05; else n.p.armR.rotation.x = -0.9;
  n.p.armL.rotation.x = sw * 0.4 * mv - 0.05;
  n.p.hips.position.y = 0.95 + Math.abs(Math.cos(n.walk)) * 0.035 * mv;
}
export function updateVillage(dt) {
  const pl = G.player, night = (G.night || 0), raid = G.event && G.event.kind === 'raid';
  for (const n of folk) {
    // when to be out of doors
    if (n.watch) {
      const on = night > 0.5 && !G.indoor;
      if (on && n.hidden) { n.hidden = false; n.x = W.tower.x; n.z = W.tower.z; n.st = 'walk'; }
      if (!on && !n.hidden) { n.hidden = true; }
      if (n.hidden) continue;
      n.ang += dt * n.spd / 52;
      n.tx = Math.cos(n.ang) * 52; n.tz = Math.sin(n.ang) * 52;
    } else {
      const indoors = night > 0.55 || raid;
      if (indoors && n.st !== 'home' && n.st !== 'gohome') { n.st = 'gohome'; n.tx = n.home.x; n.tz = n.home.z; }
      if (n.st === 'home') {
        if (!indoors && (n.wait -= dt) <= 0) { n.hidden = false; n.x = n.home.x; n.z = n.home.z; n.st = 'idle'; n.wait = rr(1, 4); }
        else continue;
      }
    }
    const d2p = Math.hypot(pl.pos.x - n.x, pl.pos.z - n.z);
    if (n.talkT > 0) n.talkT -= dt;
    let spd = 0;
    if (n.st === 'idle') {
      if ((n.wait -= dt) <= 0) { const w = pick(WP); n.tx = w[0] + rr(-1.5, 1.5); n.tz = w[1] + rr(-1.5, 1.5); n.st = 'walk'; n.stuck = 0; }
      const tgt = d2p < 4 ? Math.atan2(pl.pos.x - n.x, pl.pos.z - n.z) : n.yaw;
      n.yaw += wrapAngle(tgt - n.yaw) * Math.min(1, dt * 3);
    } else if (n.talkT <= 0 || n.st === 'gohome') {
      const dx = n.tx - n.x, dz = n.tz - n.z, d = Math.hypot(dx, dz);
      if (d < (n.watch ? 0.2 : 0.7)) {
        if (n.st === 'gohome') { n.st = 'home'; n.hidden = true; n.wait = rr(2, 30); continue; }
        if (!n.watch) { n.st = 'idle'; n.wait = rr(3, 10); }
      } else {
        spd = n.spd * (n.st === 'gohome' && raid ? 2.2 : 1);
        const px = n.x, pz = n.z;
        n.x += dx / d * spd * dt; n.z += dz / d * spd * dt;
        _w.set(n.x, 0, n.z); collide(_w, 0.35, n.y); n.x = _w.x; n.z = _w.z;
        n.yaw += wrapAngle(Math.atan2(dx, dz) - n.yaw) * Math.min(1, dt * 5);
        const moved = Math.hypot(n.x - px, n.z - pz);
        n.stuck = moved < spd * dt * 0.3 ? n.stuck + dt : 0;
        if (n.stuck > 1.5) { n.stuck = 0; if (n.st === 'gohome') { n.st = 'home'; n.hidden = true; n.wait = rr(2, 30); continue; } n.st = 'idle'; n.wait = 0.5; }
      }
    } else {
      n.yaw += wrapAngle(Math.atan2(pl.pos.x - n.x, pl.pos.z - n.z) - n.yaw) * Math.min(1, dt * 4);
    }
    n.y = groundAt(n.x, n.z, n.y + 0.6);
    n.g.position.set(n.x, n.y, n.z);
    n.g.rotation.y = n.yaw;
    walkAnim(n, spd, dt);
    if (n.watch && Math.hypot(pl.pos.x - n.x, pl.pos.z - n.z) < 70 && Math.random() < 0.5) { n.flame.getWorldPosition(_w); fx.fire(_w.x, _w.y, _w.z, 0.22, false); }
  }
}
export function villagerTalk(n) { n.talkT = 6; }
