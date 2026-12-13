// Underground places: the Barrow of Ash's burial halls (with the Ashen Warden's vigil chamber) and the
// quarry cave. Both are built far east of the valley on a flat floor; stepping inside hides the outdoors.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, emit, after, rr, mulberry32, clamp } from './util.js';
import { W, LOC, DX, DFLOOR, BARROW, CAVE, addCollider, groundAt, terrainHeight, spawnOre, spawnChest } from './world.js';
import { textures, boxGeo } from './textures.js';
import { P, S, save } from './game.js';
import { readLore } from './content.js';
import { showLore } from './panels.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _e = new THREE.Euler();
let scene, outdoor = [], dgroup, cgroup, inited = false;
const torchList = []; // underground fires we animate ourselves
const say = (t, c = '') => emit('msg', t, c);

// ---------- travel ----------
function travel(x, z, yaw, banner, msg) {
  if (G.travelling) return;
  G.travelling = true;
  const f = document.getElementById('fade'); f.classList.add('on');
  sfx('door');
  after(0.45, () => {
    const pl = G.player;
    pl.pos.set(x, groundAt(x, z) + 0.05, z); pl.vel.set(0, 0, 0); pl.yaw = yaw; pl.pitch = -0.04; pl.action = null;
    updateIndoor(true);
    G.travelling = false;
    f.classList.remove('on');
    if (banner) emit('zonebanner', banner);
    if (msg) say(msg);
    save();
  });
}

// ---------- shared builders ----------
let _doorTex;
function doorTex() { // daylight falling down a narrow stair
  if (_doorTex) return _doorTex;
  const c = document.createElement('canvas'); c.width = 64; c.height = 128;
  const k = c.getContext('2d');
  const g = k.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#fff6e0'); g.addColorStop(0.4, '#b8986a'); g.addColorStop(1, '#140d07');
  k.fillStyle = g; k.fillRect(0, 0, 64, 128);
  for (let i = 0; i < 8; i++) { const y = 124 - i * 13; k.fillStyle = `rgba(18,10,4,${0.6 - i * 0.06})`; k.fillRect(0, y, 64, 3); k.fillStyle = `rgba(255,240,210,${0.06 + i * 0.03})`; k.fillRect(0, y - 2, 64, 2); }
  const s = k.createLinearGradient(0, 0, 64, 0); s.addColorStop(0, 'rgba(0,0,0,.7)'); s.addColorStop(0.22, 'rgba(0,0,0,0)'); s.addColorStop(0.78, 'rgba(0,0,0,0)'); s.addColorStop(1, 'rgba(0,0,0,.7)');
  k.fillStyle = s; k.fillRect(0, 0, 64, 128);
  _doorTex = new THREE.CanvasTexture(c); _doorTex.colorSpace = THREE.SRGBColorSpace;
  return _doorTex;
}
const doorMat = (r = 1.3, g = 1.2, b = 1.05) => new THREE.MeshBasicMaterial({ map: doorTex(), color: new THREE.Color(r, g, b) });
function put(list, g, x, y, z, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz); _q.setFromEuler(_e); _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
  g.applyMatrix4(_m); list.push(g); return g;
}
function plane(w, d, uvs) {
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * uvs, uv.getY(i) * d * uvs);
  return g;
}
function sconce(T, x, z, nx, nz, y = DFLOOR + 3.1, col = 0xff8a3a) {
  // a torch on a wall whose inner face is at (x,z) and faces (nx,nz)
  const tx = x + nx * 0.32, tz = z + nz * 0.32, ry = Math.atan2(nx, nz);
  put(T.iron, new THREE.BoxGeometry(0.12, 0.5, 0.12), x + nx * 0.06, y - 0.3, z + nz * 0.06, ry);
  put(T.iron, new THREE.BoxGeometry(0.08, 0.08, 0.4), x + nx * 0.18, y - 0.45, z + nz * 0.18, ry);
  put(T.wood, new THREE.CylinderGeometry(0.05, 0.035, 0.6, 6), tx, y - 0.2, tz, ry);
  put(T.flame, new THREE.SphereGeometry(0.11, 8, 6), tx, y + 0.12, tz, 0, 0, 0, 1, 1.6, 1);
  torchList.push({ x: tx, y: y + 0.12, z: tz, s: 0.38 });
  W.torches.push({ x: tx, y: y + 0.3, z: tz, I: 22, d: 16, col, indoor: true });
}

// ---------- the Barrow ----------
const BH = 7.5;
function buildBarrow() {
  const tx = textures(), B = BARROW, F = DFLOOR;
  const stoneM = new THREE.MeshStandardMaterial({ color: 0x8a8278, map: tx.stone, normalMap: tx.stoneN, roughness: 0.92 });
  const floorM = new THREE.MeshStandardMaterial({ color: 0x6e675e, map: tx.stone, normalMap: tx.stoneN, roughness: 0.95 });
  const ceilM = new THREE.MeshStandardMaterial({ color: 0x3a3430, map: tx.stone, normalMap: tx.stoneN, roughness: 1 });
  const pillarM = new THREE.MeshStandardMaterial({ color: 0xa69e90, map: tx.plaster, normalMap: tx.stoneN, roughness: 0.85 });
  const ironM = new THREE.MeshStandardMaterial({ color: 0x2c2a2a, metalness: 0.8, roughness: 0.45 });
  const woodM = new THREE.MeshStandardMaterial({ color: 0x4a3524, map: tx.wood, normalMap: tx.woodN, roughness: 0.85 });
  const boneM = new THREE.MeshStandardMaterial({ color: 0xd8ceb4, roughness: 0.7 });
  const clothM = new THREE.MeshStandardMaterial({ color: 0x5a1a16, roughness: 0.95, side: THREE.DoubleSide });
  const flameM = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.5, 0.45) });
  const emberM = new THREE.MeshStandardMaterial({ color: 0x1a0c06, emissive: 0xff5a10, emissiveIntensity: 0 });
  const T = { stone: [], floor: [], ceil: [], pillar: [], iron: [], wood: [], bone: [], cloth: [], flame: [] };
  const L = (x, z) => [B.x + x, B.z + z];
  const wallBox = (x, z, w, d, h = BH, y = F, list = T.stone, walk = h < 1.4) => {
    const [wx, wz] = L(x, z);
    put(list, boxGeo(w, h, d, 0.3), wx, y + h / 2, wz);
    addCollider({ box: true, x: wx, z: wz, hx: w / 2, hz: d / 2, c: 1, s: 0, top: y + h, bottom: F - 5, walk });
  };
  const segWall = (x0, z0, x1, z1, th = 1, h = BH) => { // any direction; inner face is on the line
    const dx = x1 - x0, dz = z1 - z0, len = Math.hypot(dx, dz), rot = Math.atan2(-dz, dx);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, [wx, wz] = L(cx, cz);
    put(T.stone, boxGeo(len, h, th, 0.3), wx, F + h / 2, wz, rot);
    addCollider({ box: true, x: wx, z: wz, hx: len / 2, hz: th / 2, c: Math.cos(rot), s: Math.sin(rot), top: F + h, bottom: F - 5 });
  };
  // rooms and their walls (openings found where rooms meet)
  const R = [
    { n: 'stair', r: [-2.5, 2.5, -17, -6] }, { n: 'entry', r: [-5, 5, -6, 0] }, { n: 'corA', r: [-2.5, 2.5, 0, 16] },
    { n: 'hall1', r: [-11, 11, 16, 42] }, { n: 'c1L', r: [-19, -11, 24, 32] }, { n: 'c1R', r: [11, 19, 30, 38] },
    { n: 'corB', r: [-2.5, 2.5, 42, 64] }, { n: 'hall2', r: [-13, 13, 64, 88] }, { n: 'c2L', r: [-21, -13, 70, 78] }, { n: 'c2R', r: [13, 21, 74, 82] },
    { n: 'corC', r: [-2.5, 2.5, 88, 102], open: 'z1' },
  ];
  // the minimap's picture of the halls, relative to BARROW
  W.underMap = { rooms: R.map(O => O.r), rings: [[0, 117, 16]], cave: CIRC };
  const inRoom = (x, z) => R.some(O => x > O.r[0] + 0.01 && x < O.r[1] - 0.01 && z > O.r[2] + 0.01 && z < O.r[3] - 0.01);
  const sub = (a0, a1, holes) => {
    let segs = [[a0, a1]];
    for (const [h0, h1] of holes) segs = segs.flatMap(([s0, s1]) => h1 <= s0 || h0 >= s1 ? [[s0, s1]] : [[s0, h0], [h1, s1]].filter(([p, q]) => q - p > 0.05));
    return segs;
  };
  for (const A of R) {
    const [x0, x1, z0, z1] = A.r;
    const edges = [['z0', z0, x0, x1, 0, -1], ['z1', z1, x0, x1, 0, 1], ['x0', x0, z0, z1, -1, 0], ['x1', x1, z0, z1, 1, 0]];
    for (const [nm, line, a0, a1, nx, nz] of edges) {
      if (A.open === nm) continue;
      const holes = [];
      for (const O of R) {
        if (O === A) continue;
        const [ox0, ox1, oz0, oz1] = O.r;
        if (nz && (nz < 0 ? oz1 : oz0) === line) holes.push([Math.max(a0, ox0), Math.min(a1, ox1)]);
        if (nx && (nx < 0 ? ox1 : ox0) === line) holes.push([Math.max(a0, oz0), Math.min(a1, oz1)]);
      }
      for (const [s0, s1] of sub(a0, a1, holes.filter(([p, q]) => q > p))) {
        // stretch a wall past its ends to close corners, unless that would poke into another room
        const e0 = !inRoom(...(nz ? [s0 - 0.5, line + nz * 0.5] : [line + nx * 0.5, s0 - 0.5])) ? 1 : 0;
        const e1 = !inRoom(...(nz ? [s1 + 0.5, line + nz * 0.5] : [line + nx * 0.5, s1 + 0.5])) ? 1 : 0;
        const c = (s0 - e0 + s1 + e1) / 2, len = s1 - s0 + e0 + e1;
        if (nz) wallBox(c, line + nz * 0.5, len, 1);
        else wallBox(line + nx * 0.5, c, 1, len);
      }
    }
  }
  // the vigil chamber: a round hall, open toward corridor C
  const VC = { x: 0, z: 117, r: 16 }, NS = 20;
  for (let i = 1; i < NS; i++) {
    const a0 = -Math.PI / 2 + (i - 0.5) / NS * Math.PI * 2, a1 = a0 + Math.PI * 2 / NS, rr_ = VC.r + 0.5;
    const ext = 0.04;
    segWall(VC.x + Math.cos(a0 - ext) * rr_, VC.z + Math.sin(a0 - ext) * rr_, VC.x + Math.cos(a1 + ext) * rr_, VC.z + Math.sin(a1 + ext) * rr_);
  }
  // floor & ceiling
  { const [cx, cz] = L(0, 58); put(T.floor, plane(48, 154, 0.22), cx, F, cz); put(T.ceil, plane(48, 154, 0.18), cx, F + BH, cz, 0, Math.PI); }
  // stairs up to the surface
  for (let i = 0; i < 10; i++) wallBox(0, -6.5 - i * 1.05, 5, 1.05, 0.42 * (i + 1), F, T.stone, true);
  { const [wx, wz] = L(0, -16.4); const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 3.4), doorMat(1.5, 1.38, 1.15)); glow.position.set(wx, F + 4.2 + 1.7, wz + 0.02); dgroup.add(glow); }
  W.torches.push({ x: B.x, y: F + 5.5, z: B.z - 13, I: 14, d: 14, col: 0xd8e0ff, indoor: true });
  G.spots.push({ x: B.x, y: F, z: B.z - 6.5, range: 3.6, dot: 0.2, label: 'Climb the stair to the surface', use: exitBarrow });
  // pillars in the halls
  const pillar = (x, z, h = BH) => { const [wx, wz] = L(x, z); put(T.pillar, new THREE.CylinderGeometry(0.62, 0.72, h, 12), wx, F + h / 2, wz); put(T.stone, boxGeo(1.7, 0.5, 1.7, 0.3), wx, F + 0.25, wz); put(T.stone, boxGeo(1.7, 0.5, 1.7, 0.3), wx, F + h - 0.25, wz); addCollider({ x: wx, z: wz, r: 0.9, top: F + h }); };
  for (const z of [21, 29, 37]) for (const x of [-6, 6]) pillar(x, z);
  for (const z of [69, 76, 83]) for (const x of [-7, 7]) pillar(x, z);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; pillar(VC.x + Math.cos(a) * 11.5, VC.z + Math.sin(a) * 11.5); }
  // torches along the walls
  for (const z of [3, 11]) { sconce(T, ...L(-2.5, z), 1, 0); sconce(T, ...L(2.5, z + 4), -1, 0); }
  sconce(T, ...L(-5, -3), 1, 0); sconce(T, ...L(5, -3), -1, 0);
  for (const z of [20, 37]) sconce(T, ...L(-11, z), 1, 0);
  for (const z of [19, 26, 40]) sconce(T, ...L(11, z), -1, 0);
  for (const x of [-7, 7]) { sconce(T, ...L(x, 16), 0, 1); sconce(T, ...L(x, 42), 0, -1); }
  for (const z of [46, 56]) { sconce(T, ...L(-2.5, z), 1, 0); sconce(T, ...L(2.5, z + 5), -1, 0); }
  for (const z of [67, 83]) sconce(T, ...L(-13, z), 1, 0);
  for (const z of [68, 86]) sconce(T, ...L(13, z), -1, 0);
  for (const x of [-8, 8]) { sconce(T, ...L(x, 64), 0, 1); sconce(T, ...L(x, 88), 0, -1); }
  sconce(T, ...L(-2.5, 92), 1, 0); sconce(T, ...L(2.5, 97), -1, 0);
  for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + (i + 1.5) / 7.5 * Math.PI * 2 * 0.98; sconce(T, ...L(VC.x + Math.cos(a) * 16, VC.z + Math.sin(a) * 16), -Math.cos(a), -Math.sin(a), DFLOOR + 3.4); }
  for (const [x, z, nx] of [[-19, 28, 1], [19, 34, -1], [-21, 74, 1], [21, 78, -1]]) sconce(T, ...L(x, z), nx, 0, DFLOOR + 2.8, 0xff7a30);
  // crypts: sarcophagi, bone piles, the journals
  const sarc = (x, z, rot) => { const [wx, wz] = L(x, z); put(T.stone, boxGeo(1.2, 0.9, 2.4, 0.4), wx, F + 0.45, wz, rot); put(T.pillar, boxGeo(1.35, 0.22, 2.55, 0.4), wx, F + 1.0, wz, rot); addCollider({ box: true, x: wx, z: wz, hx: 0.68, hz: 1.28, c: Math.cos(rot), s: Math.sin(rot), top: F + 1.1, bottom: F - 2, walk: true }); };
  const rng = mulberry32(777);
  const bones = (x, z, n = 6) => { for (let i = 0; i < n; i++) { const [wx, wz] = L(x + rr(-1, 1), z + rr(-1, 1)); if (rng() < 0.35) put(T.bone, new THREE.SphereGeometry(0.16, 7, 6), wx, F + 0.14, wz, rng() * 6, 0, 0, 1, 0.9, 1.15); else put(T.bone, new THREE.CylinderGeometry(0.04, 0.05, 0.6, 5), wx, F + 0.05, wz, rng() * 6, Math.PI / 2, 0); } };
  sarc(-15, 26, 0); sarc(-15, 30.5, 0); bones(-17.5, 24.5); bones(-12.5, 31);
  sarc(15, 34, Math.PI / 2); bones(17.5, 31.5, 8); bones(13, 36.5);
  sarc(-17, 72, 0); sarc(-17, 76, 0); bones(-19.5, 71, 10); bones(-14.5, 77, 7); bones(-19.5, 77, 9);
  sarc(17, 76, Math.PI / 2); sarc(17, 80, Math.PI / 2); bones(19.5, 78);
  for (let i = 0; i < 10; i++) bones(rr(-9, 9), rr(18, 40), 2);
  for (let i = 0; i < 10; i++) bones(rr(-11, 11), rr(66, 86), 2);
  const lectern = (x, z, rot, id, label) => {
    const [wx, wz] = L(x, z);
    put(T.wood, boxGeo(0.5, 1.1, 0.5, 0.5), wx, F + 0.55, wz, rot);
    put(T.wood, boxGeo(0.8, 0.08, 0.6, 0.5), wx, F + 1.18, wz, rot, -0.35);
    put(T.cloth, boxGeo(0.5, 0.05, 0.38, 0.5), wx, F + 1.23, wz, rot, -0.35);
    addCollider({ x: wx, z: wz, r: 0.45, top: F + 1.25 });
    G.spots.push({ x: wx, y: F + 0.5, z: wz, range: 2.4, dot: 0.3, label, use: () => { readLore(id); showLore(id); } });
  };
  lectern(-12.6, 28.2, Math.PI / 2, 'warden1', 'Read the weathered journal');
  lectern(-14.6, 74, Math.PI / 2, 'warden2', 'Read the bone-pinned pages');
  // banners in the halls
  for (const [x, z, ry] of [[-10.45, 24, Math.PI / 2], [10.45, 25, -Math.PI / 2], [-12.45, 80, Math.PI / 2], [12.45, 70, -Math.PI / 2]]) {
    const [wx, wz] = L(x, z); const g = new THREE.PlaneGeometry(1.6, 3.6, 1, 4); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) * (y < -1.2 ? 0.8 + Math.sin(i) * 0.1 : 1)); }
    put(T.cloth, g, wx, F + 4.4, wz, ry); put(T.iron, new THREE.CylinderGeometry(0.04, 0.04, 2, 5), wx, F + 6.25, wz, ry, 0, Math.PI / 2);
  }
  // the vigil chamber: the Warden's fire, his seat, his last journal and the back stair
  { const [wx, wz] = L(0, 127.5);
    put(T.stone, new THREE.CylinderGeometry(2.2, 2.6, 1.0, 14), wx, F + 0.5, wz);
    put(T.iron, new THREE.CylinderGeometry(1.7, 1.2, 0.7, 14, 1, true), wx, F + 1.35, wz);
    addCollider({ x: wx, z: wz, r: 2.3, top: F + 1.7 });
    torchList.push({ x: wx, y: F + 1.6, z: wz, s: 1.8, big: true });
    W.torches.push({ x: wx, y: F + 3.2, z: wz, I: 55, d: 30, col: 0xff6a20, indoor: true });
    put(T.stone, boxGeo(2.6, 0.6, 2.2, 0.4), ...[wx, F + 0.3, wz + 3.2]);
    put(T.stone, boxGeo(2.6, 3.6, 0.5, 0.4), wx, F + 1.8, wz + 4.2);
    for (const sx of [-1.15, 1.15]) put(T.stone, boxGeo(0.35, 1.3, 2.2, 0.4), wx + sx, F + 1.25, wz + 3.2);
    addCollider({ box: true, x: wx, z: wz + 3.4, hx: 1.3, hz: 1.2, c: 1, s: 0, top: F + 0.6, bottom: F - 2, walk: true });
  }
  lectern(-8.5, 126, -0.7, 'warden3', "Read the Warden's last pages");
  { const a = Math.PI / 4, [wx, wz] = L(VC.x + Math.cos(a) * 15.45, VC.z + Math.sin(a) * 15.45);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 3.6), doorMat());
    glow.position.set(wx, F + 1.8, wz); glow.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a)); dgroup.add(glow); W.vigilDoor = glow;
    const ex = Math.cos(a + Math.PI / 2), ez = Math.sin(a + Math.PI / 2), ix = -Math.cos(a) * 0.3, iz = -Math.sin(a) * 0.3;
    for (const sd of [-1, 1]) put(T.stone, boxGeo(0.5, 4.2, 0.7, 0.3), wx + ex * sd * 1.45 + ix, F + 2.1, wz + ez * sd * 1.45 + iz, glow.rotation.y);
    put(T.stone, boxGeo(3.5, 0.6, 0.8, 0.3), wx + ix, F + 4.0, wz + iz, glow.rotation.y);
    const slab = new THREE.Mesh(boxGeo(2.8, 3.9, 0.5, 0.3), stoneM); slab.position.set(wx - Math.cos(a) * 0.4, F + 1.95, wz - Math.sin(a) * 0.4); slab.rotation.y = glow.rotation.y; dgroup.add(slab); W.vigilSlab = slab;
    const [sx, sz] = L(VC.x + Math.cos(a) * 13.4, VC.z + Math.sin(a) * 13.4);
    G.spots.push({ x: sx, y: F, z: sz, range: 3, dot: 0.25, label: () => P.kills.boss ? 'Take the Warden\'s stair to the surface' : 'A stone slab seals a narrow stair', use: () => {
      if (!P.kills.boss) { sfx('deny'); say('The slab will not move while the Warden keeps his vigil.', 'warn'); return; }
      exitBarrow();
    } });
  }
  // a few chests
  spawnChest(scene, ...L(-17.5, 28), 2, Math.PI / 2);
  spawnChest(scene, ...L(18, 37), 1, -Math.PI * 0.75);
  spawnChest(scene, ...L(18.8, 77.8), 2, -Math.PI / 2);
  spawnChest(scene, ...L(-5, 131), 3, Math.PI * 0.8);
  // traps: three flame vents in corridor B, two spike plates in corridor C
  for (const [i, z] of [48, 53, 58].entries()) {
    const [wx, wz] = L(0, z);
    put(T.iron, boxGeo(5, 0.08, 1.4, 1), wx, F + 0.04, wz);
    for (let k = 0; k < 7; k++) put(T.iron, boxGeo(0.1, 0.1, 1.42, 1), wx - 2.1 + k * 0.7, F + 0.09, wz);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.2), emberM.clone()); glow.rotation.x = -Math.PI / 2; glow.position.set(wx, F + 0.03, wz); dgroup.add(glow);
    traps.push({ kind: 'vent', x: wx, z: wz, ph: i * 1.25, glow, hitT: 0 });
  }
  const spikeGeo = (() => { const ps = []; for (let i = 0; i < 5; i++) for (let k = 0; k < 3; k++) { const g = new THREE.ConeGeometry(0.11, 0.85, 6); g.translate(-1.8 + i * 0.9, 0.42, -0.8 + k * 0.8); ps.push(g); } return mergeGeometries(ps); })();
  for (const z of [92, 97]) {
    const [wx, wz] = L(0, z);
    put(T.iron, boxGeo(4.6, 0.06, 2.6, 1), wx, F + 0.03, wz);
    const sp = new THREE.Mesh(spikeGeo, ironM); sp.position.set(wx, F - 0.9, wz); dgroup.add(sp);
    traps.push({ kind: 'spike', x: wx, z: wz, sp, st: 'idle', t: 0 });
  }
  // merge everything
  const mats = { stone: stoneM, floor: floorM, ceil: ceilM, pillar: pillarM, iron: ironM, wood: woodM, bone: boneM, cloth: clothM, flame: flameM };
  for (const [k, list] of Object.entries(T)) {
    if (!list.length) continue;
    const geos = list.map(g => g.index ? g.toNonIndexed() : g);
    for (const g of geos) { if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a); }
    const mesh = new THREE.Mesh(mergeGeometries(geos), mats[k]);
    mesh.castShadow = false; mesh.receiveShadow = k !== 'flame';
    dgroup.add(mesh);
  }
  W.barrowExit = { x: LOC.ruins.x, z: LOC.ruins.z + 6.5, yaw: Math.PI };
}
function exitBarrow() { const e = W.barrowExit; travel(e.x, e.z, e.yaw, LOC.ruins, 'You climb out into the open air.'); }

// ---------- the surface entrance on the dais ----------
function buildBarrowHatch() {
  const R = LOC.ruins, top = terrainHeight(R.x, R.z) + 1.35, tx = textures();
  const stoneM = new THREE.MeshStandardMaterial({ color: 0x8a847a, map: tx.stone, normalMap: tx.stoneN, roughness: 0.92 });
  const g = new THREE.Group(); g.position.set(R.x, top, R.z + 2.4);
  const parts = [];
  for (const [x, z, w, d] of [[0, -1.25, 3.4, 0.4], [0, 1.25, 3.4, 0.4], [-1.5, 0, 0.4, 2.1], [1.5, 0, 0.4, 2.1]]) put(parts, boxGeo(w, 0.28, d, 0.5), x, 0.14, z);
  const rim = new THREE.Mesh(mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p)), stoneM); rim.castShadow = rim.receiveShadow = true; g.add(rim);
  const voidM = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 2.1), new THREE.MeshBasicMaterial({ color: 0x050302 })); voidM.rotation.x = -Math.PI / 2; voidM.position.y = 0.02; g.add(voidM);
  for (let i = 0; i < 3; i++) { const st = new THREE.Mesh(boxGeo(2.5, 0.02, 0.45, 0.5), new THREE.MeshStandardMaterial({ color: new THREE.Color().setScalar(0.5 - i * 0.15), map: tx.stone })); st.position.set(0, 0.03 + i * 0.002, 0.8 - i * 0.48); g.add(st); }
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.9), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.3, 0.06), transparent: true, opacity: 0.6, depthWrite: false })); glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.035, -0.55); g.add(glow);
  const slab = new THREE.Mesh(boxGeo(2.8, 0.3, 2.3, 0.4), stoneM); slab.position.set(2.6, 0.55, 0); slab.rotation.z = 0.32; slab.castShadow = true; g.add(slab);
  scene.add(g);
  addCollider({ box: true, x: R.x + 2.6, z: R.z + 2.4, hx: 1.3, hz: 1.15, c: 1, s: 0, top: top + 0.9, bottom: top - 1, walk: true });
  W.hatchGlow = glow;
  G.spots.push({ x: R.x, y: top, z: R.z + 2.4, range: 3.2, dot: 0.2, label: 'Descend into the Barrow', use: () => travel(BARROW.x, BARROW.z - 3.5, Math.PI, { name: 'The Barrow Depths', sub: 'Halls of the Ashen Vigil' }, 'Cold air and the smell of old smoke rise to meet you.') });
}

// ---------- the quarry cave ----------
const CIRC = [[0, 0, 5], [3, 8, 4], [7, 14, 4.5], [16, 18, 7], [28, 16, 6], [34, 24, 7], [30, 30, 6], [36, 38, 5], [12, 28, 4.5], [10, 36, 5.5]];
function buildCave() {
  const tx = textures(), C = CAVE, F = DFLOOR, CH = 7;
  const rockM = new THREE.MeshStandardMaterial({ color: 0x9a9284, map: tx.ground, normalMap: tx.groundN, normalScale: new THREE.Vector2(2, 2), roughness: 0.95 });
  const floorM = new THREE.MeshStandardMaterial({ color: 0x4e4840, map: tx.ground, normalMap: tx.groundN, roughness: 1 });
  const ceilM = new THREE.MeshStandardMaterial({ color: 0x302c28, map: tx.stone, normalMap: tx.stoneN, roughness: 1 });
  const rng = mulberry32(2024);
  const rocks = [], ceil = [], crys = [], wood = [], flame = [];
  const rockGeo = (s) => { const g = new THREE.IcosahedronGeometry(1, 1); const p = g.attributes.position; const seed = rng() * 100;
    const map = new Map(); for (let i = 0; i < p.count; i++) { const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!map.has(k)) map.set(k, 0.8 + rng() * 0.4); const f = map.get(k); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f, p.getZ(i) * f); }
    g.computeVertexNormals(); const uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = (p.getX(i) + p.getZ(i)) * s * 0.3; uv[i * 2 + 1] = p.getY(i) * s * 0.3; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g; };
  const inside = (x, z, skip, m = 0.3) => CIRC.some((c, i) => i !== skip && Math.hypot(x - c[0], z - c[1]) < c[2] - m);
  CIRC.forEach(([cx, cz, r], ci) => {
    const n = Math.ceil(r * 2 * Math.PI / 2.0);
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + rng() * 0.2;
      if (inside(cx + Math.cos(a) * (r + 0.4), cz + Math.sin(a) * (r + 0.4), ci, 0)) continue;
      const rs = 1.7 + rng() * 0.9, x = cx + Math.cos(a) * (r + rs * 0.75), z = cz + Math.sin(a) * (r + rs * 0.75);
      if (inside(x, z, -1, 0.8)) continue;
      const wx = C.x + x, wz = C.z + z;
      put(rocks, rockGeo(rs), wx, F + CH * 0.42, wz, rng() * 6, rng() * 0.4, 0, rs, CH * 0.62, rs);
      addCollider({ x: wx, z: wz, r: rs * 0.92, top: F + CH });
    }
    for (let i = 0; i < Math.round(r / 2); i++) { const a = rng() * 6.28, d = rng() * (r - 1), s = 0.3 + rng() * 0.5; put(ceil, new THREE.ConeGeometry(s, 1.2 + rng() * 2, 6), C.x + cx + Math.cos(a) * d, F + CH - 0.6, C.z + cz + Math.sin(a) * d, rng() * 6, Math.PI); }
  });
  // floor, ceiling and a few boulders
  { const g = plane(70, 70, 0.2); put([], g, C.x + 18, F, C.z + 20); const m = new THREE.Mesh(g, floorM); m.receiveShadow = true; cgroup.add(m);
    const c = plane(70, 70, 0.15); put([], c, C.x + 18, F + CH, C.z + 20, 0, Math.PI); cgroup.add(new THREE.Mesh(c, ceilM)); }
  for (const [x, z, s] of [[18, 21, 1.0], [12, 15, 0.7], [31, 25, 1.1], [37, 20, 0.8], [8, 34, 0.9]]) { put(rocks, rockGeo(s), C.x + x, F + s * 0.3, C.z + z, rng() * 6, 0, 0, s, s * 0.7, s); addCollider({ x: C.x + x, z: C.z + z, r: s * 0.9, top: F + s * 0.9, walk: true }); }
  // crystal clusters that light the dark
  const crysM = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.1, 0.9, 2.6) });
  for (const [x, z, col] of [[19, 13, 0x8a7aff], [10, 21, 0x7aa8ff], [38, 41, 0x8a7aff], [6, 40, 0x7aa8ff], [39, 21, 0x9a7aff]]) {
    for (let k = 0; k < 5; k++) { const h = 0.6 + rng() * 1.2; put(crys, new THREE.OctahedronGeometry(0.25, 0), C.x + x + rr(-0.5, 0.5), F + h * 0.4, C.z + z + rr(-0.5, 0.5), rng() * 6, rr(-0.4, 0.4), rr(-0.4, 0.4), 0.8, h * 2, 0.8); }
    W.torches.push({ x: C.x + x, y: F + 1.4, z: C.z + z, I: 20, d: 18, col, indoor: true });
  }
  // the miners' camp at the mouth: a dead fire, a lantern, a broken cart
  { const x = C.x + 2.2, z = C.z + 2.5;
    for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28; put(wood, new THREE.CylinderGeometry(0.06, 0.07, 0.9, 5), x + Math.cos(a) * 0.25, F + 0.12, z + Math.sin(a) * 0.25, a, Math.PI / 2 - 0.2, 0); }
    put(flame, new THREE.SphereGeometry(0.14, 8, 6), C.x - 3, F + 2.6, C.z + 3.2, 0, 0, 0, 1, 1.3, 1);
    put(wood, new THREE.CylinderGeometry(0.04, 0.04, 2.6, 5), C.x - 3, F + 1.3, C.z + 3.4);
    torchList.push({ x: C.x - 3, y: F + 2.6, z: C.z + 3.2, s: 0.25 });
    W.torches.push({ x: C.x - 3, y: F + 2.7, z: C.z + 3.2, I: 16, d: 14, col: 0xffa050, indoor: true });
    put(wood, boxGeo(1.4, 0.6, 2.2, 0.5), C.x + 13, F + 0.7, C.z + 16, 0.5, 0, 0.25); addCollider({ x: C.x + 13, z: C.z + 16, r: 1.1, top: F + 1.1 });
  }
  W.torches.push({ x: C.x, y: F + 4, z: C.z - 4, I: 10, d: 12, col: 0xcfe0ff, indoor: true });
  // miners' lanterns on posts along the tunnels
  for (const [x, z] of [[5, 11], [11, 22], [24, 14], [30, 28], [9, 31], [33, 36]]) {
    put(wood, new THREE.CylinderGeometry(0.06, 0.07, 2.6, 5), C.x + x, F + 1.3, C.z + z);
    put(wood, boxGeo(0.5, 0.06, 0.06, 0.5), C.x + x + 0.22, F + 2.55, C.z + z);
    put(flame, new THREE.SphereGeometry(0.1, 8, 6), C.x + x + 0.42, F + 2.3, C.z + z, 0, 0, 0, 1, 1.3, 1);
    addCollider({ x: C.x + x, z: C.z + z, r: 0.2, top: F + 2.6 });
    W.torches.push({ x: C.x + x + 0.42, y: F + 2.3, z: C.z + z, I: 16, d: 15, col: 0xffa050, indoor: true });
  }
  { const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.2), doorMat(1.25, 1.3, 1.35)); glow.position.set(C.x, F + 1.7, C.z - 5.6); cgroup.add(glow); }
  G.spots.push({ x: C.x, y: F, z: C.z - 3.8, range: 3.4, dot: 0.2, label: 'Leave the cave', use: () => { const e = W.caveExit; travel(e.x, e.z, e.yaw, LOC.quarry, 'You step back into the daylight of the quarry.'); } });
  // ore: rich iron and starsilver seams
  for (const [x, z, t] of [[21, 23, 'iron'], [12, 13, 'iron'], [7, 32, 'iron'], [14, 39, 'star'], [33, 41, 'star'], [24, 12, 'copper'], [39, 27, 'iron']]) spawnOre(scene, C.x + x, C.z + z, t);
  spawnChest(scene, C.x + 37, C.z + 40, 2, Math.atan2(-1, -2));
  // the quarryman's last note, pinned on a crate
  { const x = C.x + 33.5, z = C.z + 41.5; put(wood, boxGeo(0.9, 0.8, 0.9, 0.5), x, F + 0.4, z, 0.4); addCollider({ x, z, r: 0.6, top: F + 0.8 });
    G.spots.push({ x, y: F + 0.4, z, range: 2.4, dot: 0.3, label: "Read the quarryman's note", use: () => { readLore('quarry'); showLore('quarry'); } }); }
  const mk = (list, m) => { if (!list.length) return; const geos = list.map(g => { g = g.index ? g.toNonIndexed() : g; if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; }); const me = new THREE.Mesh(mergeGeometries(geos), m); me.receiveShadow = true; cgroup.add(me); };
  mk(rocks, rockM); mk(ceil, ceilM); mk(crys, crysM);
  mk(wood, new THREE.MeshStandardMaterial({ color: 0x4a3524, map: tx.wood, normalMap: tx.woodN, roughness: 0.85 }));
  mk(flame, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.5) }));
}
// the cave mouth in the quarry's south-west wall
function buildCaveMouth() {
  const Q = LOC.quarry, a = Math.PI * 1.25, d = 36.5;
  const mx = Q.x + Math.cos(a) * d, mz = Q.z + Math.sin(a) * d, y = terrainHeight(mx, mz), tx = textures();
  const face = Math.atan2(-Math.cos(a), -Math.sin(a)); // toward the quarry floor
  const rockM = new THREE.MeshStandardMaterial({ color: 0xa09888, map: tx.ground, normalMap: tx.groundN, normalScale: new THREE.Vector2(2, 2), roughness: 0.92 });
  const g = new THREE.Group(); g.position.set(mx, y - 0.25, mz); g.rotation.y = face;
  const rng = mulberry32(31);
  const parts = [];
  const rock = (x, yy, z, sx, sy, sz) => { const r = new THREE.DodecahedronGeometry(1, 0); put(parts, r, x, yy, z, rng() * 6, rng() * 0.5, rng() * 0.5, sx, sy, sz); };
  rock(-3.1, 1.6, -0.7, 1.5, 2.7, 1.6); rock(3.1, 1.7, -0.7, 1.6, 2.9, 1.6); rock(0, 4.5, -0.9, 3.6, 1.2, 1.8);
  rock(-4.2, 1.2, -1.6, 1.8, 2.2, 2); rock(4.3, 1.4, -1.8, 2, 2.4, 2); rock(0, 3.4, -3.2, 5, 3.4, 2.4);
  const m = new THREE.Mesh(mergeGeometries(parts.map(p => p.index ? p.toNonIndexed() : p)), rockM); m.castShadow = m.receiveShadow = true; g.add(m);
  const dark = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 4.4), new THREE.MeshBasicMaterial({ color: 0x030202 })); dark.position.set(0, 1.6, -1.35); g.add(dark);
  const post = new THREE.MeshStandardMaterial({ color: 0x5a4028, map: tx.wood, roughness: 0.85 });
  for (const sx of [-1.45, 1.45]) { const p = new THREE.Mesh(boxGeo(0.25, 3.2, 0.25), post); p.position.set(sx, 1.6, -0.9); g.add(p); }
  const beam = new THREE.Mesh(boxGeo(3.4, 0.28, 0.3), post); beam.position.set(0, 3.25, -0.9); g.add(beam);
  scene.add(g);
  g.updateMatrixWorld(true);
  for (const [x, z, r] of [[-3.1, -0.7, 1.5], [3.1, -0.7, 1.6], [-4.2, -1.6, 1.8], [4.3, -1.8, 1.9], [0, -2.6, 2.6]]) {
    _v.set(x, 0, z).applyMatrix4(g.matrixWorld); addCollider({ x: _v.x, z: _v.z, r, top: y + 6 });
  }
  const ox = Math.cos(a), oz = Math.sin(a); // outward from the quarry
  W.caveExit = { x: mx - ox * 3.2, z: mz - oz * 3.2, yaw: Math.atan2(ox, oz) };
  W.torches.push({ x: mx - ox * 1.2, y: y + 2.8, z: mz - oz * 1.2, I: 8, d: 10, col: 0xffa050 });
  G.spots.push({ x: mx - ox * 0.6, y, z: mz - oz * 0.6, range: 3.4, dot: 0.2, label: 'Enter the cave', use: () => travel(CAVE.x, CAVE.z + 0.5, Math.PI, { name: 'The Hollow Seam', sub: 'A cave beneath Greystone Quarry' }, 'Your footsteps echo off wet stone.') });
}

// ---------- traps ----------
const traps = [];
function updateTraps(dt) {
  const pl = G.player, near = pl.pos.x > DX && Math.abs(pl.pos.z - BARROW.z - 75) < 40;
  if (!near) return;
  for (const t of traps) {
    const onIt = !pl.dead && Math.abs(pl.pos.z - t.z) < (t.kind === 'vent' ? 0.95 : 1.35) && Math.abs(pl.pos.x - t.x) < 2.6 && pl.pos.y < DFLOOR + 1.2;
    if (t.kind === 'vent') {
      const c = (G.t + t.ph) % 3.6;
      const warn = c > 1.8 && c < 2.4, burn = c >= 2.4;
      t.glow.material.emissiveIntensity = burn ? 3 : warn ? (c - 1.8) / 0.6 * 1.5 : 0.05;
      if (burn) {
        for (let k = 0; k < 5; k++) fx.fire(t.x - 2 + k, DFLOOR + 0.2 + Math.random() * 0.6, t.z + rr(-0.3, 0.3), 1.6, Math.random() < 0.25);
        if (Math.random() < 0.5) fx.burst(t.x + rr(-2, 2), DFLOOR + 0.4, t.z, 2, [4, 1.6, 0.3], { speed: 2, up: 7, size: 0.25, life: 0.45 });
        if (c - dt < 2.4 && Math.abs(pl.pos.z - t.z) < 14) sfx('fire');
        t.hitT -= dt;
        if (onIt && t.hitT <= 0) { t.hitT = 0.6; pl.takeDamage(S.maxLife * 0.07 + 5, { lvl: 9 }, true); }
      } else t.hitT = 0;
    } else {
      if (t.st === 'idle' && onIt) { t.st = 'arm'; t.t = 0.42; sfx('click'); }
      else if (t.st === 'arm' && (t.t -= dt) <= 0) {
        t.st = 'up'; t.t = 1.1; sfx('slam');
        fx.dust(t.x, DFLOOR + 0.2, t.z, 8, [0.5, 0.45, 0.4]);
        if (onIt) pl.takeDamage(S.maxLife * 0.16 + 8, { lvl: 9 });
      } else if (t.st === 'up' && (t.t -= dt) <= 0) { t.st = 'down'; t.t = 1.2; }
      else if (t.st === 'down' && (t.t -= dt) <= 0) t.st = 'idle';
      const target = t.st === 'up' ? DFLOOR : DFLOOR - 0.9;
      t.sp.position.y += (target - t.sp.position.y) * Math.min(1, dt * (t.st === 'up' ? 30 : 4));
    }
  }
}

// ---------- visibility ----------
function updateIndoor(force = false) {
  const ind = G.player.pos.x > DX;
  if (ind === G.indoor && inited && !force) return;
  inited = true; G.indoor = ind;
  for (const o of outdoor) o.visible = !ind;
  dgroup.visible = cgroup.visible = ind;
}
// everything built so far is the outdoors; hide it all underground
export function tagOutdoor(sc) {
  outdoor = sc.children.filter(o => !o.isLight && !o.isCamera && !o.userData.keep);
}

export function buildDungeon(sc) {
  scene = sc;
  dgroup = new THREE.Group(); cgroup = new THREE.Group();
  dgroup.userData.keep = cgroup.userData.keep = true;
  dgroup.visible = cgroup.visible = false;
  scene.add(dgroup, cgroup);
  buildBarrow();
  buildBarrowHatch();
  buildCave();
  buildCaveMouth();
}
let caveT = 0;
export function updateDungeon(dt) {
  const pl = G.player;
  updateIndoor();
  if (G.indoor) {
    for (const t of torchList) {
      const d = Math.abs(t.x - pl.pos.x) + Math.abs(t.z - pl.pos.z);
      if (d > 46) continue;
      fx.fire(t.x, t.y, t.z, t.s, t.big);
      if (t.big && d < 30) fx.fire(t.x + rr(-0.6, 0.6), t.y, t.z + rr(-0.6, 0.6), t.s * 0.8, false);
    }
    if ((caveT -= dt) <= 0) {
      caveT = 1;
      if (!P.flags.cave && pl.pos.z > CAVE.z - 30) { P.flags.cave = 1; say('You have found the Hollow Seam beneath Greystone Quarry.', 'lvl'); save(); }
    }
    updateTraps(dt);
  }
  if (W.vigilSlab) { const open = !!P.kills.boss; W.vigilSlab.visible = !open; W.vigilDoor.visible = open; }
  if (W.hatchGlow) W.hatchGlow.material.opacity = 0.45 + Math.sin(G.t * 2.2) * 0.12;
}
