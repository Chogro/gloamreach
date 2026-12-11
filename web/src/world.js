// The land: terrain, sky, water, grass, forests, village, ruins, ore and chests
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { G, makeNoise, mulberry32, clamp, lerp, smoothstep, wrapAngle } from './util.js';
import { textures, boxGeo } from './textures.js';

export const SIZE = 840, SEG = 280, HALF = SIZE / 2, CELL = SIZE / SEG, GW = SEG + 1, WATER = 0;
export const LOC = {
  village: { x: 0, z: 0, r: 60, name: 'Hearthmere', sub: 'A lantern-lit hamlet at the edge of the wilds' },
  stones: { x: 104, z: -150, r: 16, name: 'The Ninefold Stones', sub: 'Three beasts sleep in the stone' },
  fields: { x: 95, z: 110, r: 55, name: 'Wolfrun Fields', sub: 'Duskfang packs hunt the tall grass' },
  forest: { x: 205, z: 35, r: 80, name: 'The Gloamwood', sub: 'The trees remember older things' },
  lake: { x: 30, z: -180, r: 60, name: 'Stillwater Mere', sub: 'Quiet water, quieter shores' },
  quarry: { x: -150, z: -150, r: 45, name: 'Greystone Quarry', sub: 'Copper, iron and rarer veins' },
  ruins: { x: -215, z: 155, r: 60, name: 'Barrow of Ash', sub: 'Where the Warden keeps his vigil' },
};
const PATHS = [
  [[0, 0], [30, 45], [70, 85], [95, 110]],
  [[95, 110], [140, 85], [175, 50], [205, 35]],
  [[0, 0], [-45, 40], [-100, 85], [-150, 120], [-185, 138]],
  [[0, 0], [-40, -45], [-95, -100], [-150, -150]],
  [[0, 0], [10, -60], [25, -122]],
];

export const H = new Float32Array(GW * GW);
const MASK = new Float32Array(GW * GW);
export const W = { night: 0 };
export const trees = [], ores = [], chests = [], fires = [];
export const flick = [];
// Underground places (the barrow depths, the quarry cave) sit far east of the valley on a flat floor
export const DX = 900, DFLOOR = 10;
export const BARROW = { x: 1200, z: 0 }, CAVE = { x: 1200, z: 400 };

const N1 = makeNoise(1337), N2 = makeNoise(7331), N3 = makeNoise(4242);
function fbm(x, z, o) { let a = 1, f = 1, s = 0, n = 0; for (let i = 0; i < o; i++) { s += a * N1(x * f, z * f); n += a; a *= 0.5; f *= 2.03; } return s / n; }
function ridged(x, z) { let a = 1, f = 1, s = 0, n = 0; for (let i = 0; i < 4; i++) { s += a * (1 - Math.abs(N2(x * f, z * f))); n += a; a *= 0.5; f *= 2.1; } return s / n; }
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
export function pathDist(x, z) {
  let m = 1e9;
  for (const p of PATHS) for (let i = 0; i < p.length - 1; i++) { const d = segDist(x, z, p[i][0], p[i][1], p[i + 1][0], p[i + 1][1]); if (d < m) m = d; }
  return m;
}
const dLoc = (x, z, L) => Math.hypot(x - L.x, z - L.z);
function flat(h, x, z, L, r0, r1, t) { return lerp(t, h, smoothstep(r0, r1, dLoc(x, z, L))); }

function rawHeight(x, z) {
  let h = 4 + fbm(x * 0.0042, z * 0.0042, 5) * 15 + ridged(x * 0.011, z * 0.011) * 4.5;
  h = flat(h, x, z, LOC.village, 56, 96, 3);
  h = flat(h, x, z, LOC.ruins, 48, 80, 9);
  h = flat(h, x, z, LOC.quarry, 26, 48, 5);
  const dl = dLoc(x, z, LOC.lake);
  h = lerp(h, -9 + fbm(x * 0.03, z * 0.03, 2) * 2, 1 - smoothstep(28, 74, dl));
  const dq = dLoc(x, z, LOC.quarry);
  const qa = Math.atan2(z - LOC.quarry.z, x - LOC.quarry.x);
  const gap = smoothstep(0.35, 0.8, Math.abs(wrapAngle(qa - Math.PI / 4)));
  h += Math.max(0, 1 - Math.abs(dq - 47) / 13) * 10 * (0.6 + 0.4 * N3(x * 0.05, z * 0.05)) * gap;
  const pd = pathDist(x, z);
  h = lerp(h, h * 0.85 + 0.6, (1 - smoothstep(2, 7, pd)) * 0.5);
  const r = Math.hypot(x, z), m = smoothstep(285, 385, r);
  h += m * m * (55 + ridged(x * 0.007, z * 0.007) * 95);
  return h;
}

export function terrainHeight(x, z) {
  if (x > DX) return DFLOOR;
  const fx = clamp((x + HALF) / CELL, 0, SEG - 0.0001), fz = clamp((z + HALF) / CELL, 0, SEG - 0.0001);
  const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, i = iz * GW + ix;
  if (tx + tz <= 1) return H[i] + (H[i + 1] - H[i]) * tx + (H[i + GW] - H[i]) * tz;
  const c = H[i + GW + 1];
  return c + (H[i + GW] - c) * (1 - tx) + (H[i + 1] - c) * (1 - tz);
}

// ---------- colliders (spatial hash) ----------
const HC = 16, hash = new Map(), EMPTY = [];
const hk = (ix, iz) => (ix + 512) * 2048 + (iz + 512);
export function addCollider(c) {
  const r = (c.box ? Math.hypot(c.hx, c.hz) : c.r) + 1.2;
  for (let ix = Math.floor((c.x - r) / HC); ix <= Math.floor((c.x + r) / HC); ix++)
    for (let iz = Math.floor((c.z - r) / HC); iz <= Math.floor((c.z + r) / HC); iz++) {
      const k = hk(ix, iz); let a = hash.get(k); if (!a) hash.set(k, a = []); a.push(c);
    }
  return c;
}
export const nearColliders = (x, z) => hash.get(hk(Math.floor(x / HC), Math.floor(z / HC))) || EMPTY;

export function groundAt(x, z, feetY = 1e9) {
  let h = terrainHeight(x, z);
  const l = nearColliders(x, z);
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (!c.walk || c.off || c.top <= h || c.top > feetY + 0.65) continue;
    if (c.box) {
      const dx = x - c.x, dz = z - c.z, lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
      if (Math.abs(lx) <= c.hx && Math.abs(lz) <= c.hz) h = c.top;
    } else if ((x - c.x) ** 2 + (z - c.z) ** 2 < c.r * c.r) h = c.top;
  }
  return h;
}
export function collide(p, r, feetY) {
  const l = nearColliders(p.x, p.z);
  let hit = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c.off || c.top <= feetY + 0.5 || (c.bottom !== undefined && c.bottom > feetY + 1.85)) continue;
    if (c.box) {
      const dx = p.x - c.x, dz = p.z - c.z;
      let lx = dx * c.c - dz * c.s, lz = dx * c.s + dz * c.c;
      const cx = clamp(lx, -c.hx, c.hx), cz = clamp(lz, -c.hz, c.hz);
      const ex = lx - cx, ez = lz - cz, d = Math.hypot(ex, ez);
      if (d >= r) continue;
      if (d > 1e-5) { const k = (r - d) / d; lx += ex * k; lz += ez * k; }
      else { const px = c.hx - Math.abs(lx), pz = c.hz - Math.abs(lz); if (px < pz) lx = Math.sign(lx || 1) * (c.hx + r); else lz = Math.sign(lz || 1) * (c.hz + r); }
      p.x = c.x + lx * c.c + lz * c.s; p.z = c.z - lx * c.s + lz * c.c; hit = true;
    } else {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = r + c.r;
      if (d < m && d > 1e-5) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; hit = true; }
    }
  }
  const rr = p.x > DX ? 0 : Math.hypot(p.x, p.z);
  if (rr > 372) { p.x *= 372 / rr; p.z *= 372 / rr; }
  return hit;
}

// ---------- terrain ----------
const COL = {};
const WCOL = new THREE.Color(0x1d4a63);
function buildTerrain(scene) {
  const tx = textures();
  for (const [k, v] of Object.entries({ grass: 0x4b7a28, grass2: 0x86923f, moss: 0x2f5220, dirt: 0x7b6345, path: 0x8d7652, rock: 0x77726a, rock2: 0x55514c, snow: 0xeef3f6, sand: 0xc2b083, ash: 0x5c564d, mud: 0x463b2c })) COL[k] = new THREE.Color(v);
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) { const h = rawHeight(pos.getX(i), pos.getZ(i)); pos.setY(i, h); H[i] = h; }
  geo.computeVertexNormals();
  const nor = geo.attributes.normal;
  const cols = new Float32Array(pos.count * 3), mapRGB = new Uint8Array(pos.count * 3);
  const tint = new Float32Array(pos.count * 2);
  const c = new THREE.Color(), s = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), h = H[i], slope = 1 - nor.getY(i);
    const n = N3(x * 0.02, z * 0.02) * 0.5 + 0.5, n2 = N2(x * 0.11, z * 0.11) * 0.5 + 0.5;
    const dry = smoothstep(0.45, 0.85, n);
    c.copy(COL.grass).lerp(COL.grass2, dry * 0.8);
    const fo = 1 - smoothstep(40, 125, dLoc(x, z, LOC.forest)); c.lerp(COL.moss, fo * 0.75);
    const ru = 1 - smoothstep(42, 88, dLoc(x, z, LOC.ruins)); c.lerp(COL.ash, ru * 0.85);
    c.lerp(COL.dirt, smoothstep(0.6, 0.9, n2) * 0.25);
    const sandT = 1 - smoothstep(0.3, 1.7, h);
    c.lerp(h < -0.6 ? COL.mud : COL.sand, sandT);
    const pT = 1 - smoothstep(1.3, 3.2, pathDist(x, z) + (n2 - 0.5) * 1.4);
    c.lerp(COL.path, pT * 0.92);
    const vq = 1 - smoothstep(10, 15, dLoc(x, z, LOC.village)); c.lerp(COL.path, vq * 0.7);
    const q = 1 - smoothstep(28, 50, dLoc(x, z, LOC.quarry)); c.lerp(COL.rock, q * 0.55);
    const rockT = Math.max(smoothstep(0.26, 0.46, slope), smoothstep(30, 46, h) * 0.85);
    c.lerp(n2 > 0.5 ? COL.rock : COL.rock2, rockT);
    const snowT = smoothstep(64, 86, h + (n - 0.5) * 16) * (1 - smoothstep(0.25, 0.4, slope));
    c.lerp(COL.snow, snowT);
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    s.copy(c); if (h < WATER) s.lerp(WCOL, clamp(0.6 - h * 0.08, 0, 1)); s.convertLinearToSRGB();
    mapRGB[i * 3] = s.r * 255; mapRGB[i * 3 + 1] = s.g * 255; mapRGB[i * 3 + 2] = s.b * 255;
    MASK[i] = h < 0.9 ? 0 : (1 - rockT) * (1 - sandT) * (1 - pT) * (1 - snowT) * (1 - q * 0.85) * (1 - ru * 0.8) * (1 - vq);
    tint[i * 2] = dry; tint[i * 2 + 1] = Math.max(fo, ru);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  tx.ground.repeat.set(115, 115); tx.groundN.repeat.set(115, 115);
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: tx.ground, normalMap: tx.groundN, normalScale: new THREE.Vector2(1.1, 1.1), roughness: 0.94, metalness: 0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  scene.add(mesh);
  W.mapRGB = mapRGB;
  const data = new Uint16Array(GW * GW * 4), th = THREE.DataUtils.toHalfFloat;
  for (let i = 0; i < GW * GW; i++) {
    data[i * 4] = th(H[i]); data[i * 4 + 1] = th(MASK[i]); data[i * 4 + 2] = th(tint[i * 2]); data[i * 4 + 3] = th(tint[i * 2 + 1]);
  }
  const ht = new THREE.DataTexture(data, GW, GW, THREE.RGBAFormat, THREE.HalfFloatType);
  ht.magFilter = ht.minFilter = THREE.LinearFilter; ht.needsUpdate = true;
  W.heightTex = ht;
}

// ---------- grass (camera-following instanced field, heights read on GPU) ----------
function buildGrass(scene, count) {
  const S = 96;
  const w = 0.055;
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, -w * 0.7, 0.42, 0.02, w * 0.7, 0.42, 0.02, 0, 1, 0.08], 3));
  g.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4]);
  const off = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) { off[i * 3] = Math.random() * S; off[i * 3 + 1] = Math.random(); off[i * 3 + 2] = Math.random() * S; }
  g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 3));
  g.instanceCount = count;
  const uniforms = Object.assign(THREE.UniformsUtils.clone(THREE.UniformsLib.fog), {
    uTime: { value: 0 }, uCam: { value: new THREE.Vector3() }, uHeight: { value: W.heightTex }, uSize: { value: S },
    uSun: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: new THREE.Vector3(0.3, 0.3, 0.3) }, uSunDir: { value: new THREE.Vector3(0, 1, 0) },
  });
  const mat = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide, fog: true,
    vertexShader: `
      uniform float uTime; uniform vec3 uCam; uniform sampler2D uHeight; uniform float uSize;
      attribute vec3 aOff;
      varying float vH; varying vec3 vCol; varying float vShade;
      #include <common>
      #include <fog_pars_vertex>
      void main(){
        vec2 c = uCam.xz;
        vec2 p = mod(aOff.xz - c + uSize*0.5, uSize) + c - uSize*0.5;
        vec2 uv = ((p + ${HALF.toFixed(1)}) / ${CELL.toFixed(4)} + 0.5) / ${GW.toFixed(1)};
        vec4 hs = texture2D(uHeight, uv);
        float d = length(p - c);
        float fade = (1.0 - smoothstep(uSize*0.30, uSize*0.49, d)) * smoothstep(0.3, 0.62, hs.g);
        float rnd = aOff.y;
        float s = (0.42 + rnd*0.55) * fade;
        float a = rnd * 43.7;
        vec3 v = position; v.y *= s * (0.75 + fract(rnd*7.3)*0.7); v.x *= max(s, 0.001);
        float ca = cos(a), sa = sin(a);
        vec3 r = vec3(v.x*ca - v.z*sa, v.y, v.x*sa + v.z*ca);
        float bend = position.y * position.y;
        float wv = sin(uTime*1.7 + p.x*0.13 + p.y*0.11)*0.6 + sin(uTime*3.3 + p.x*0.5 + p.y*0.3)*0.25;
        r.x += wv * 0.22 * bend * s; r.z += wv * 0.12 * bend * s;
        vec3 world = vec3(p.x, hs.r - 0.03, p.y) + r;
        vec2 dp = world.xz - uCam.xz; float pd = length(dp);
        world.xz += (dp / max(pd, 0.001)) * max(0.0, 1.1 - pd) * 0.7 * bend;
        vH = position.y;
        vec3 base = mix(vec3(0.05,0.11,0.02), vec3(0.18,0.19,0.05), hs.b);
        vec3 tip = mix(vec3(0.17,0.30,0.05), vec3(0.42,0.40,0.14), hs.b);
        tip = mix(tip, vec3(0.09,0.17,0.04), hs.a*0.7);
        vCol = mix(base, tip, position.y) * (0.8 + fract(rnd*13.1)*0.4);
        vShade = 0.55 + 0.45*position.y;
        vec4 mvPosition = viewMatrix * vec4(world, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      uniform vec3 uSun; uniform vec3 uAmb;
      varying float vH; varying vec3 vCol; varying float vShade;
      #include <common>
      #include <fog_pars_fragment>
      void main(){
        vec3 light = uAmb + uSun * vShade * 0.8;
        gl_FragColor = vec4(vCol * light, 1.0);
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.frustumCulled = false;
  scene.add(mesh);
  W.grass = mesh; W.grassU = uniforms;
}

// ---------- sky, sun, stars, water ----------
function buildSky(scene, renderer) {
  const sky = new Sky();
  sky.scale.setScalar(2000);
  scene.add(sky);
  const u = sky.material.uniforms;
  u.turbidity.value = 5.5; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.84;
  W.sky = sky; W.skyU = u;
  const envSky = new Sky(); envSky.material = sky.material; envSky.scale.setScalar(50);
  W.envScene = new THREE.Scene(); W.envScene.add(envSky);
  W.pmrem = new THREE.PMREMGenerator(renderer);
  W.envT = 99;

  const sun = new THREE.DirectionalLight(0xffffff, 3.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera; sc.left = sc.bottom = -70; sc.right = sc.top = 70; sc.near = 1; sc.far = 420;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target);
  W.sun = sun;
  W.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x5d5040, 0.9);
  scene.add(W.hemi);
  scene.fog = new THREE.FogExp2(0xaec3d6, 0.0024);

  const sp = [], rng = mulberry32(5);
  for (let i = 0; i < 1800; i++) {
    const t = rng() * Math.PI * 2, y = rng() * 0.95 + 0.05, r = Math.sqrt(1 - y * y);
    sp.push(Math.cos(t) * r * 1500, y * 1500, Math.sin(t) * r * 1500);
  }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  W.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdde6ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
  W.stars.renderOrder = 2;
  scene.add(W.stars);
  W.dome = new THREE.Mesh(new THREE.SphereGeometry(1600, 32, 16), new THREE.ShaderMaterial({
    uniforms: { uO: { value: 0 } }, side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform float uO; varying vec3 vD; void main(){ float h = clamp(vD.y, 0.0, 1.0); vec3 c = mix(vec3(0.016,0.026,0.058), vec3(0.004,0.007,0.02), pow(h, 0.5)); gl_FragColor = vec4(c, uO); }',
  }));
  W.dome.renderOrder = 1;
  scene.add(W.dome);
  W.moon = new THREE.Mesh(new THREE.SphereGeometry(28, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.3, 2.6), fog: false, transparent: true }));
  W.moon.renderOrder = 3;
  scene.add(W.moon);
}

function buildWater(scene) {
  const tx = textures();
  const wg = new THREE.PlaneGeometry(SIZE, SIZE, 1, 1); wg.rotateX(-Math.PI / 2);
  tx.waterN.repeat.set(70, 70);
  const wm = new THREE.MeshStandardMaterial({ color: 0x163844, roughness: 0.05, metalness: 0.1, normalMap: tx.waterN, normalScale: new THREE.Vector2(0.3, 0.3), transparent: true, opacity: 0.84 });
  const water = new THREE.Mesh(wg, wm);
  water.position.y = WATER;
  water.receiveShadow = true;
  scene.add(water);
  W.water = water; W.waterN = tx.waterN;
}

// ---------- trees & rocks ----------
const windU = { value: 0 };
function windify(mat, amt) {
  mat.onBeforeCompile = sh => {
    sh.uniforms.uTime = windU;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float wph = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;
      #else
        float wph = 0.0;
      #endif
      float wk = max(position.y - 1.6, 0.0) * ${amt.toFixed(3)};
      transformed.x += sin(uTime * 1.5 + wph) * wk;
      transformed.z += cos(uTime * 1.2 + wph * 1.3) * wk * 0.7;`);
  };
}
function lumpy(g, amt, seed) {
  const n = makeNoise(seed), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = n(x * 1.3 + y * 0.7, z * 1.3 - y * 0.5) * amt;
    p.setXYZ(i, x * (1 + k), y + k * 0.5, z * (1 + k));
  }
  g.computeVertexNormals();
  return g;
}
function treeGeos() {
  const ni = g => g.index ? g.toNonIndexed() : g;
  const T = (g, x, y, z) => { g.translate(x, y, z); return g; };
  const pine = lumpy(mergeGeometries([
    ni(T(new THREE.ConeGeometry(1.9, 2.8, 9, 1), 0, 2.6, 0)),
    ni(T(new THREE.ConeGeometry(1.5, 2.4, 9, 1), 0, 3.9, 0)),
    ni(T(new THREE.ConeGeometry(1.05, 2.0, 8, 1), 0, 5.0, 0)),
    ni(T(new THREE.ConeGeometry(0.6, 1.4, 7, 1), 0, 5.9, 0)),
  ]), 0.18, 3);
  const blob = (r, x, y, z) => ni(T(new THREE.IcosahedronGeometry(r, 1), x, y, z));
  const oak = lumpy(mergeGeometries([blob(1.6, 0, 3.9, 0), blob(1.2, 1.0, 3.4, 0.4), blob(1.15, -0.9, 3.6, -0.5), blob(1.05, 0.2, 4.8, 0.2), blob(0.95, -0.3, 3.3, 1.0)]), 0.22, 4);
  const pineTrunk = T(new THREE.CylinderGeometry(0.14, 0.3, 3.2, 7), 0, 1.6, 0);
  const oakTrunk = mergeGeometries([T(new THREE.CylinderGeometry(0.2, 0.38, 3.2, 8), 0, 1.6, 0), T(new THREE.CylinderGeometry(0.08, 0.14, 1.6, 6).rotateZ(-0.9), 0.55, 2.9, 0)]);
  return { pine, oak, pineTrunk, oakTrunk };
}
export const TREE_T = {
  pine: { name: 'Pine', req: 1, xp: 25, logs: [1, 3] },
  oak: { name: 'Oak', req: 1, xp: 30, logs: [1, 3] },
  iron: { name: 'Ironbark', req: 15, xp: 75, logs: [2, 4] },
};
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();
function buildTrees(scene) {
  const tx = textures();
  const tg = treeGeos();
  const rng = mulberry32(77);
  const grid = new Map(), gk = (x, z) => Math.floor(x / 6) * 4096 + Math.floor(z / 6);
  const tooClose = (x, z) => {
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const l = grid.get(gk(x + a * 6, z + b * 6)); if (!l) continue;
      for (const t of l) if ((t.x - x) ** 2 + (t.z - z) ** 2 < 10) return true;
    }
    return false;
  };
  for (let k = 0; k < 26000 && trees.length < 1700; k++) {
    const x = (rng() * 2 - 1) * 365, z = (rng() * 2 - 1) * 365;
    const r = Math.hypot(x, z); if (r > 360) continue;
    const h = terrainHeight(x, z); if (h < 1.2 || h > 52) continue;
    const sl = Math.abs(terrainHeight(x + 2, z) - terrainHeight(x - 2, z)) + Math.abs(terrainHeight(x, z + 2) - terrainHeight(x, z - 2));
    if (sl > 3.2) continue;
    if (r < 66 || dLoc(x, z, LOC.ruins) < 64 || dLoc(x, z, LOC.stones) < 14 || dLoc(x, z, LOC.quarry) < 52 || pathDist(x, z) < 4.5) continue;
    const fo = 1 - smoothstep(45, 125, dLoc(x, z, LOC.forest));
    const cl = N3(x * 0.012, z * 0.012);
    const dens = 0.03 + fo * 0.95 + Math.max(0, cl - 0.2) * 1.1 + smoothstep(250, 330, r) * 0.35;
    if (rng() > dens || tooClose(x, z)) continue;
    const roll = rng();
    const type = fo > 0.4 ? (roll < 0.5 ? 'pine' : roll < 0.84 ? 'oak' : 'iron') : (h > 26 || r > 280 ? (roll < 0.85 ? 'pine' : 'iron') : roll < 0.55 ? 'oak' : roll < 0.93 ? 'pine' : 'iron');
    const t = { x, z, y: h, s: 0.8 + rng() * 0.6, rot: rng() * 6.283, type, alive: true, hp: 0, respawn: 0 };
    trees.push(t);
    const key = gk(x, z); let l = grid.get(key); if (!l) grid.set(key, l = []); l.push(t);
  }
  const barkMat = new THREE.MeshStandardMaterial({ color: 0x7a604a, map: tx.bark, normalMap: tx.barkN, roughness: 0.95 });
  const darkBark = new THREE.MeshStandardMaterial({ color: 0x4a3a32, map: tx.bark, normalMap: tx.barkN, roughness: 0.95 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true });
  windify(leafMat, 0.05);
  const types = {
    pine: { trunk: tg.pineTrunk, leaves: tg.pine, bark: barkMat, col: [0x24481f, 0x2f5a26, 0x1d3d1c] },
    oak: { trunk: tg.oakTrunk, leaves: tg.oak, bark: barkMat, col: [0x3d6b22, 0x4f7d2a, 0x5b7f2a] },
    iron: { trunk: tg.oakTrunk, leaves: tg.oak, bark: darkBark, col: [0xa2431c, 0xb8641f, 0x8c2f1a] },
  };
  W.treeMeshes = {};
  const col = new THREE.Color();
  for (const [name, def] of Object.entries(types)) {
    const list = trees.filter(t => t.type === name);
    const trunk = new THREE.InstancedMesh(def.trunk, def.bark, list.length);
    const leaves = new THREE.InstancedMesh(def.leaves, leafMat, list.length);
    trunk.castShadow = leaves.castShadow = true; trunk.receiveShadow = leaves.receiveShadow = true;
    list.forEach((t, i) => {
      t.idx = i;
      col.setHex(def.col[i % def.col.length]).multiplyScalar(0.85 + Math.random() * 0.3);
      leaves.setColorAt(i, col);
      t.coll = addCollider({ x: t.x, z: t.z, r: 0.42 * t.s, top: t.y + 50, tree: t });
    });
    W.treeMeshes[name] = { trunk, leaves };
    scene.add(trunk, leaves);
    for (const t of list) setTree(t, true);
  }
}
export function setTree(t, alive) {
  t.alive = alive;
  const m = W.treeMeshes[t.type];
  _q.setFromAxisAngle(_v.set(0, 1, 0), t.rot);
  _m.compose(_v.set(t.x, t.y - 0.15, t.z), _q, _s.set(t.s, alive ? t.s : 0.09, t.s));
  m.trunk.setMatrixAt(t.idx, _m);
  _m.compose(_v.set(t.x, t.y - 0.15, t.z), _q, _s.setScalar(alive ? t.s : 0.0001));
  m.leaves.setMatrixAt(t.idx, _m);
  m.trunk.instanceMatrix.needsUpdate = m.leaves.instanceMatrix.needsUpdate = true;
  t.coll.top = alive ? t.y + 50 : t.y + 0.3;
}

export function rockGeo(seed, detail = 1) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const n = makeNoise(seed), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    _v.fromBufferAttribute(p, i);
    const k = 1 + n(_v.x * 1.2 + _v.y, _v.z * 1.2 - _v.y) * 0.3 + n(_v.x * 3, _v.z * 3 + _v.y) * 0.08;
    _v.multiplyScalar(k); _v.y *= 0.72;
    p.setXYZ(i, _v.x, _v.y, _v.z);
  }
  g.computeVertexNormals();
  return g;
}
function buildRocks(scene) {
  const tx = textures();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tx.stone, normalMap: tx.stoneN, roughness: 0.9 });
  const tex2 = tx.stone.clone(); tex2.repeat.set(0.6, 0.6); mat.map = tex2;
  const geos = [rockGeo(1), rockGeo(2), rockGeo(3)];
  const rng = mulberry32(31);
  const lists = [[], [], []];
  for (let k = 0; k < 9000 && lists.flat().length < 420; k++) {
    const x = (rng() * 2 - 1) * 370, z = (rng() * 2 - 1) * 370;
    const r = Math.hypot(x, z); if (r > 372 || r < 64) continue;
    const h = terrainHeight(x, z); if (h < -1) continue;
    const q = 1 - smoothstep(30, 60, dLoc(x, z, LOC.quarry));
    const p = 0.04 + smoothstep(240, 330, r) * 0.5 + q * 0.6 + (1 - smoothstep(50, 90, dLoc(x, z, LOC.ruins))) * 0.2;
    if (rng() > p || pathDist(x, z) < 3.5) continue;
    const s = 0.4 + rng() ** 2 * (r > 280 ? 5 : 2.4);
    let lo = h; for (let a = 0; a < 6.28; a += 1.05) lo = Math.min(lo, terrainHeight(x + Math.cos(a) * s * 0.9, z + Math.sin(a) * s * 0.9));
    if (h - lo > s * 0.9) continue;
    lists[k % 3].push({ x, z, y: lo + s * 0.15, s, rot: rng() * 6.28, sy: 0.6 + rng() * 0.6 });
  }
  const col = new THREE.Color();
  lists.forEach((list, gi) => {
    const im = new THREE.InstancedMesh(geos[gi], mat, list.length);
    im.castShadow = im.receiveShadow = true;
    list.forEach((o, i) => {
      _e.set(rng() * 0.4, o.rot, rng() * 0.4); _q.setFromEuler(_e);
      _m.compose(_v.set(o.x, o.y - o.s * 0.25, o.z), _q, _s.set(o.s, o.s * o.sy, o.s * (0.8 + rng() * 0.4)));
      im.setMatrixAt(i, _m);
      col.setHSL(0.08, 0.06, 0.42 + rng() * 0.2); im.setColorAt(i, col);
      if (o.s > 0.8) addCollider({ x: o.x, z: o.z, r: o.s * 0.8, top: o.y + o.s * o.sy * 0.45, walk: true });
    });
    scene.add(im);
  });
}

// ---------- ore veins ----------
export const ORE_T = {
  copper: { name: 'Copper Vein', mat: 'copper', req: 1, xp: 30, respawn: 25, col: 0xd07a3c },
  iron: { name: 'Iron Vein', mat: 'iron', req: 15, xp: 70, respawn: 45, col: 0xa8b0bb },
  star: { name: 'Starsilver Vein', mat: 'star', req: 30, xp: 160, respawn: 80, col: 0x8fd8ff },
};
let oreKit = null;
export function spawnOre(scene, x, z, type, y = terrainHeight(x, z), rng = Math.random) {
  if (!oreKit) {
    const tx = textures();
    oreKit = {
      rmat: new THREE.MeshStandardMaterial({ color: 0x8b857d, map: tx.stone, normalMap: tx.stoneN, roughness: 0.9 }),
      cmat: {
        copper: new THREE.MeshStandardMaterial({ color: 0xd07a3c, metalness: 0.85, roughness: 0.35, emissive: 0x2a0f00 }),
        iron: new THREE.MeshStandardMaterial({ color: 0xb8c0cc, metalness: 0.9, roughness: 0.3 }),
        star: new THREE.MeshStandardMaterial({ color: 0x9fe0ff, metalness: 0.4, roughness: 0.15, emissive: 0x4fb8ff, emissiveIntensity: 1.6 }),
      },
      rg: rockGeo(9, 1), cg: new THREE.OctahedronGeometry(0.26, 0),
    };
  }
  const { rmat, cmat, rg, cg } = oreKit;
  const g = new THREE.Group();
  g.position.set(x, y - 0.2, z);
  const rock = new THREE.Mesh(rg, rmat); rock.scale.set(1.3, 1.1, 1.2); rock.castShadow = rock.receiveShadow = true;
  g.add(rock);
  const cr = new THREE.Group();
  for (let k = 0; k < 7; k++) {
    const m = new THREE.Mesh(cg, cmat[type]);
    const a = rng() * 6.28, el = 0.25 + rng() * 0.9;
    m.position.set(Math.cos(a) * Math.cos(el) * 1.15, Math.sin(el) * 0.75 + 0.1, Math.sin(a) * Math.cos(el) * 1.1);
    m.rotation.set(rng() * 3, rng() * 3, rng() * 3);
    m.scale.set(1, 1.6 + rng(), 1).multiplyScalar(0.7 + rng() * 0.6);
    m.castShadow = true;
    cr.add(m);
  }
  g.add(cr);
  scene.add(g);
  addCollider({ x, z, r: 1.25, top: y + 0.8, walk: false });
  const o = { x, z, y, type, g, cr, alive: true, respawn: 0 };
  ores.push(o);
  return o;
}
function buildOres(scene) {
  const rng = mulberry32(55);
  const spots = [];
  const Q = LOC.quarry;
  for (let i = 0; i < 16; i++) { const a = rng() * 6.28, d = 6 + rng() * 26; const roll = rng(); spots.push([Q.x + Math.cos(a) * d, Q.z + Math.sin(a) * d, roll < 0.55 ? 'copper' : roll < 0.9 ? 'iron' : 'star']); }
  for (let i = 0; i < 4; i++) { const a = rng() * 6.28; spots.push([Math.cos(a) * (74 + rng() * 15), Math.sin(a) * (74 + rng() * 15), 'copper']); }
  for (let i = 0; i < 12; i++) { const a = rng() * 6.28, d = 250 + rng() * 45; spots.push([Math.cos(a) * d, Math.sin(a) * d, rng() < 0.55 ? 'iron' : 'star']); }
  for (let i = 0; i < 3; i++) { const a = rng() * 6.28; spots.push([LOC.ruins.x + Math.cos(a) * 52, LOC.ruins.z + Math.sin(a) * 52, 'star']); }
  for (const [x, z, type] of spots) {
    const y = terrainHeight(x, z);
    if (y < 0.5) continue;
    spawnOre(scene, x, z, type, y, rng);
  }
}
export function setOre(o, alive) { o.alive = alive; o.cr.visible = alive; }

// ---------- chests ----------
let chestKit = null;
export function spawnChest(scene, x, z, tier, rot = Math.atan2(-x, -z) + 0.4, o = {}) {
  if (!chestKit) {
    const tx = textures();
    chestKit = {
      wood: new THREE.MeshStandardMaterial({ color: 0x8a6a48, map: tx.wood, normalMap: tx.woodN, roughness: 0.8 }),
      gold: new THREE.MeshStandardMaterial({ color: 0xd8b25a, metalness: 0.9, roughness: 0.3 }),
    };
  }
  const wood = o.wood || chestKit.wood, gold = o.gold || chestKit.gold;
  {
    const g = new THREE.Group();
    const y = groundAt(x, z);
    g.position.set(x, y, z);
    g.rotation.y = rot;
    const base = new THREE.Mesh(boxGeo(1.1, 0.6, 0.7), wood); base.position.y = 0.3;
    const lid = new THREE.Group(); lid.position.set(0, 0.6, -0.35);
    const lm = new THREE.Mesh(boxGeo(1.12, 0.24, 0.72), wood); lm.position.set(0, 0.12, 0.35);
    lid.add(lm);
    for (const bx of [-0.38, 0.38]) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.74), gold); b.position.set(bx, 0.3, 0); g.add(b);
      const lb = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.26, 0.76), gold); lb.position.set(bx, 0.12, 0.35); lid.add(lb);
    }
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.06), gold); lock.position.set(0, 0.52, 0.37); g.add(lock);
    g.add(base, lid);
    g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(g);
    addCollider({ box: true, x, z, hx: 0.6, hz: 0.4, c: Math.cos(g.rotation.y), s: Math.sin(g.rotation.y), top: y + 0.62, walk: true });
    const c = Object.assign({ x, z, y, tier, g, lid, open: false, openT: 0, respawn: 0 }, o.extra || {});
    chests.push(c);
    return c;
  }
}
function buildChests(scene) {
  const R = LOC.ruins;
  const spots = [[R.x - 2, R.z - 3.8, 3], [R.x + 30, R.z + 14, 2], [R.x - 28, R.z - 20, 2], [218, 52, 2], [188, 10, 1], [-160, -138, 1], [62, -142, 1], [112, 128, 1], [-60, 200, 1]];
  for (const [x, z, tier] of spots) spawnChest(scene, x, z, tier);
}

// ---------- village ----------
function buildVillage(scene) {
  const tx = textures();
  const M = {
    stone: new THREE.MeshStandardMaterial({ color: 0xa49c90, map: tx.stone, normalMap: tx.stoneN, roughness: 0.9 }),
    plaster: new THREE.MeshStandardMaterial({ color: 0xcbbfa6, map: tx.plaster, normalMap: tx.plasterN, roughness: 0.95 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x6b4b33, map: tx.wood, normalMap: tx.woodN, roughness: 0.85 }),
    roof: new THREE.MeshStandardMaterial({ color: 0xc88a72, map: tx.roof, normalMap: tx.roofN, roughness: 0.85 }),
    win: new THREE.MeshStandardMaterial({ color: 0x2a1c10, emissive: 0xffa040, emissiveIntensity: 0.3 }),
    iron: new THREE.MeshStandardMaterial({ color: 0x3a3a3e, metalness: 0.85, roughness: 0.45 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0x8f2f2a, roughness: 0.9, side: THREE.DoubleSide }),
    coal: new THREE.MeshStandardMaterial({ color: 0x220800, emissive: 0xff5a14, emissiveIntensity: 2.4 }),
    lantern: new THREE.MeshStandardMaterial({ color: 0x302010, emissive: 0xffb050, emissiveIntensity: 0.4 }),
  };
  W.winMat = M.win; W.lanternMat = M.lantern; W.vM = M; W.houses = [];
  const add =(parent, geo, mat, x, y, z, ry = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; parent.add(m); return m; };
  const groundY = 3;

  const houses = [[0, 27, 9, 7, 3.2], [97, 28, 8, 6.5, 3], [183, 27, 10, 7, 3.4], [254, 29, 7.5, 6, 3], [320, 28, 8.5, 6.5, 3.1]];
  for (const [deg, rad, w, d, hw] of houses) {
    const a = deg * Math.PI / 180, x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const rot = Math.atan2(-x, -z);
    const g = new THREE.Group(); g.position.set(x, terrainHeight(x, z), z); g.rotation.y = rot;
    add(g, boxGeo(w + 0.5, 1.2, d + 0.5, 0.4), M.stone, 0, 0.2, 0);
    add(g, boxGeo(w, hw, d, 0.4), M.plaster, 0, 0.8 + hw / 2, 0);
    for (const [px, pz] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) add(g, boxGeo(0.3, hw, 0.3), M.wood, px, 0.8 + hw / 2, pz);
    add(g, boxGeo(w + 0.1, 0.25, 0.3), M.wood, 0, 0.8 + hw, d / 2);
    add(g, boxGeo(w + 0.1, 0.25, 0.3), M.wood, 0, 0.8 + hw, -d / 2);
    add(g, boxGeo(w + 0.1, 0.22, 0.28), M.wood, 0, 0.8 + hw * 0.5, d / 2 + 0.02);
    const sh = new THREE.Shape();
    sh.moveTo(-w / 2 - 0.7, 0); sh.lineTo(w / 2 + 0.7, 0); sh.lineTo(0, w * 0.42); sh.closePath();
    const rg = new THREE.ExtrudeGeometry(sh, { depth: d + 1.2, bevelEnabled: false });
    rg.scale(1, 1, 1); const uv = rg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.35, uv.getY(i) * 0.35);
    add(g, rg, M.roof, 0, 0.8 + hw, -(d + 1.2) / 2);
    add(g, boxGeo(1.3, 2.2, 0.15), M.wood, w * 0.18, 0.8 + 1.1, d / 2 + 0.06);
    for (const wx of [-w * 0.3, w * 0.42]) if (Math.abs(wx - w * 0.18) > 1.2) add(g, new THREE.BoxGeometry(0.9, 0.85, 0.1), M.win, wx, 0.8 + hw * 0.62, d / 2 + 0.04);
    add(g, new THREE.BoxGeometry(0.1, 0.85, 0.9), M.win, w / 2 + 0.04, 0.8 + hw * 0.62, 0);
    add(g, new THREE.BoxGeometry(0.1, 0.85, 0.9), M.win, -w / 2 - 0.04, 0.8 + hw * 0.62, 0);
    add(g, boxGeo(0.8, 2.6, 0.8), M.stone, w * 0.3, 0.8 + hw + w * 0.3, -d * 0.2);
    fires.push({ x: 0, y: 0, z: 0, smoke: true, ref: g, lx: w * 0.3, ly: 0.8 + hw + w * 0.3 + 1.4, lz: -d * 0.2 });
    scene.add(g);
    addCollider({ box: true, x, z, hx: (w + 0.5) / 2, hz: (d + 0.5) / 2, c: Math.cos(rot), s: Math.sin(rot), top: 99, bottom: -99 });
    // the door, a step out in front of it, in world space (villagers walk home to it at night)
    const lx = w * 0.18, lz = d / 2 + 1.4;
    W.houses.push({ x, z, rot, door: { x: x + lx * Math.cos(rot) + lz * Math.sin(rot), z: z - lx * Math.sin(rot) + lz * Math.cos(rot) } });
  }
  // well
  {
    const g = new THREE.Group(); g.position.set(0, groundY, 0);
    // one solid stone ring: outer wall, a lipped rim and the inner wall down to the water, so it reads whole from any side
    const prof = [[1.52, -0.1], [1.42, 0.96], [1.46, 1.0], [1.46, 1.08], [1.12, 1.08], [1.12, 1.0], [1.15, 0.96], [1.15, 0.4]].map(([r, y]) => new THREE.Vector2(r, y));
    const ring = new THREE.LatheGeometry(prof, 20);
    const ruv = ring.attributes.uv; for (let i = 0; i < ruv.count; i++) ruv.setXY(i, ruv.getX(i) * 3.6, ruv.getY(i) * 1.1);
    const wellStone = M.stone.clone(); wellStone.side = THREE.DoubleSide;
    add(g, ring, wellStone, 0, 0, 0);
    const wat = new THREE.Mesh(new THREE.CircleGeometry(1.15, 16).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0c2030, roughness: 0.1 })); wat.position.y = 0.5; g.add(wat);
    add(g, boxGeo(0.2, 2.6, 0.2), M.wood, -1.25, 1.3, 0); add(g, boxGeo(0.2, 2.6, 0.2), M.wood, 1.25, 1.3, 0);
    add(g, boxGeo(2.9, 0.18, 0.18), M.wood, 0, 2.5, 0);
    const rs = new THREE.Shape(); rs.moveTo(-1.8, 0); rs.lineTo(1.8, 0); rs.lineTo(0, 1.1); rs.closePath();
    add(g, new THREE.ExtrudeGeometry(rs, { depth: 2.2, bevelEnabled: false }), M.roof, 0, 2.6, -1.1);
    scene.add(g);
    addCollider({ x: 0, z: 0, r: 1.6, top: 99 });
  }
  // forge
  {
    const fx = 15, fz = -2;
    const g = new THREE.Group(); g.position.set(fx, terrainHeight(fx, fz), fz); g.rotation.y = -Math.PI / 2;
    add(g, boxGeo(2.6, 1.0, 1.8), M.stone, 0, 0.5, 0);
    add(g, new THREE.BoxGeometry(2.0, 0.12, 1.3), M.coal, 0, 1.03, 0);
    add(g, boxGeo(1.2, 4.5, 1.0), M.stone, 0, 2.6, -0.6);
    for (const [px, pz] of [[-2.2, -1.6], [2.2, -1.6], [-2.2, 2.6], [2.2, 2.6]]) add(g, boxGeo(0.25, 3.4, 0.25), M.wood, px, 1.7, pz);
    const roof = add(g, boxGeo(5.2, 0.2, 4.9), M.roof, 0, 3.55, 0.5); roof.rotation.x = 0.12;
    add(g, new THREE.BoxGeometry(1.0, 0.25, 0.4), M.iron, 0, 0.95, 1.9);
    add(g, new THREE.BoxGeometry(0.4, 0.6, 0.35), M.iron, 0, 0.5, 1.9);
    add(g, new THREE.BoxGeometry(0.8, 0.12, 0.6), M.iron, 0, 0.15, 1.9);
    add(g, new THREE.CylinderGeometry(0.4, 0.4, 0.5, 12), M.wood, 1.4, 0.25, 1.8);
    scene.add(g);
    addCollider({ box: true, x: fx, z: fz, hx: 1.3, hz: 0.9, c: Math.cos(g.rotation.y), s: Math.sin(g.rotation.y), top: 99 });
    const L = new THREE.PointLight(0xff7a2a, 30, 18, 1.6); L.position.set(fx, terrainHeight(fx, fz) + 1.8, fz); scene.add(L);
    flick.push({ L, base: 30 });
    fires.push({ x: fx, y: terrainHeight(fx, fz) + 1.1, z: fz, s: 0.6, embers: true });
    W.forge = { x: fx + 1.9, z: fz, y: terrainHeight(fx, fz) };
  }
  // market stall
  {
    const sx = -12, sz = 3;
    const g = new THREE.Group(); g.position.set(sx, terrainHeight(sx, sz), sz); g.rotation.y = Math.PI / 2;
    add(g, boxGeo(3.4, 0.9, 1.2), M.wood, 0, 0.45, 0);
    for (const px of [-1.6, 1.6]) for (const pz of [-0.55, 0.55]) add(g, boxGeo(0.14, 2.6, 0.14), M.wood, px, 1.3, pz);
    const cl = add(g, new THREE.PlaneGeometry(3.8, 1.8, 6, 1), M.cloth, 0, 2.55, 0.05); cl.rotation.x = -Math.PI / 2 + 0.25;
    const crate = boxGeo(0.7, 0.6, 0.7);
    add(g, crate, M.wood, -2.3, 0.3, 0.4); add(g, crate, M.wood, -2.3, 0.9, 0.3, 0.4);
    for (let i = 0; i < 6; i++) { const b = add(g, new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshStandardMaterial({ color: [0xc0392b, 0xe7b93c, 0x6aa84f][i % 3], roughness: 0.6 }), -1.2 + i * 0.45, 0.98, 0.1 * (i % 2)); b.castShadow = false; }
    scene.add(g);
    addCollider({ box: true, x: sx, z: sz, hx: 1.7, hz: 0.6, c: Math.cos(g.rotation.y), s: Math.sin(g.rotation.y), top: 99 });
  }
  // lamp posts
  W.lamps = [];
  for (const [lx, lz] of [[7, 9], [-8, -8], [9, -12]]) {
    const y = terrainHeight(lx, lz);
    const g = new THREE.Group(); g.position.set(lx, y, lz);
    add(g, boxGeo(0.2, 3.4, 0.2), M.wood, 0, 1.7, 0);
    add(g, boxGeo(0.9, 0.12, 0.12), M.wood, 0.35, 3.3, 0);
    add(g, new THREE.BoxGeometry(0.34, 0.45, 0.34), M.lantern, 0.7, 2.95, 0);
    scene.add(g);
    addCollider({ x: lx, z: lz, r: 0.25, top: 99 });
    const L = new THREE.PointLight(0xffb35c, 0, 16, 1.7); L.position.set(lx + 0.7, y + 2.9, lz); scene.add(L);
    W.lamps.push(L);
  }
  // fence ring with gaps at the roads
  {
    const posts = [], rails = [];
    const gaps = [56, 138, 228, 280].map(d => d * Math.PI / 180);
    const FR = 58, step = 2.9 / FR, gw = 0.11;
    for (let a = 0; a < Math.PI * 2; a += step) {
      if (gaps.some(gp => Math.abs(wrapAngle(a - gp)) < gw)) continue;
      const x = Math.cos(a) * FR, z = Math.sin(a) * FR;
      posts.push([x, terrainHeight(x, z), z]);
      const a2 = a + step; if (gaps.some(gp => Math.abs(wrapAngle(a2 - gp)) < gw)) continue;
      const x2 = Math.cos(a2) * FR, z2 = Math.sin(a2) * FR;
      rails.push([(x + x2) / 2, (terrainHeight(x, z) + terrainHeight(x2, z2)) / 2, (z + z2) / 2, Math.atan2(-(z2 - z), x2 - x)]);
    }
    const pm = new THREE.InstancedMesh(boxGeo(0.18, 1.4, 0.18), M.wood, posts.length);
    posts.forEach((p, i) => { _m.makeTranslation(p[0], p[1] + 0.55, p[2]); pm.setMatrixAt(i, _m); });
    const rm = new THREE.InstancedMesh(boxGeo(2.95, 0.12, 0.08), M.wood, rails.length * 2);
    rails.forEach((r, i) => {
      _q.setFromAxisAngle(_v.set(0, 1, 0), r[3]);
      for (let k = 0; k < 2; k++) { _m.compose(_v.set(r[0], r[1] + 0.55 + k * 0.5, r[2]), _q, _s.set(1, 1, 1)); rm.setMatrixAt(i * 2 + k, _m); }
    });
    pm.castShadow = rm.castShadow = true;
    scene.add(pm, rm);
  }
}

// ---------- ruins ----------
function buildRuins(scene) {
  const tx = textures();
  const R = LOC.ruins, base = terrainHeight(R.x, R.z);
  const parts = [], rng = mulberry32(404);
  const block = (x, z, w, h, d, rot = 0, y = null, opt = {}) => {
    const gy = y ?? terrainHeight(x, z) - 0.35;
    const g = boxGeo(w, h, d, 0.35);
    _e.set(opt.rx || 0, rot, opt.rz || 0); _q.setFromEuler(_e);
    _m.compose(_v.set(x, gy + h / 2, z), _q, _s.set(1, 1, 1)); g.applyMatrix4(_m); parts.push(g);
    if (opt.collide !== false) addCollider({ box: true, x, z, hx: w / 2, hz: d / 2, c: Math.cos(rot), s: Math.sin(rot), top: gy + h, bottom: opt.bottom ?? gy - 5, walk: !!opt.walk || h < 1.4 });
  };
  const toVillage = Math.atan2(-R.z, -R.x);
  // outer ring wall
  for (let i = 0; i < 30; i++) {
    const a = i / 30 * Math.PI * 2;
    if (Math.abs(wrapAngle(a - toVillage)) < 0.25 || Math.abs(wrapAngle(a - toVillage - Math.PI)) < 0.2) continue;
    if (rng() < 0.18) continue;
    const x = R.x + Math.cos(a) * 42, z = R.z + Math.sin(a) * 42;
    const h = 1.2 + rng() * 3.8;
    block(x, z, 8.6, h, 1.5, -a - Math.PI / 2);
    if (h > 3 && rng() < 0.6) block(x + Math.cos(a + 1.57) * 2.5, z + Math.sin(a + 1.57) * 2.5, 1.6, 1.0, 1.6, -a - Math.PI / 2, terrainHeight(x, z) - 0.35 + h, { collide: false });
  }
  // gate arch toward the village
  for (const side of [-1, 1]) {
    const a = toVillage + side * 0.2;
    block(R.x + Math.cos(a) * 42, R.z + Math.sin(a) * 42, 2.2, 6.5, 2.2, -a - Math.PI / 2);
  }
  {
    const x = R.x + Math.cos(toVillage) * 42, z = R.z + Math.sin(toVillage) * 42;
    block(x, z, 10.6, 1.3, 2.4, -toVillage - Math.PI / 2, terrainHeight(x, z) - 0.35 + 6.4, { bottom: terrainHeight(x, z) + 6 });
    fires.push({ x: R.x + Math.cos(toVillage + 0.2) * 40, y: terrainHeight(x, z) + 6.6, z: R.z + Math.sin(toVillage + 0.2) * 40, s: 0.5 });
    fires.push({ x: R.x + Math.cos(toVillage - 0.2) * 40, y: terrainHeight(x, z) + 6.6, z: R.z + Math.sin(toVillage - 0.2) * 40, s: 0.5 });
  }
  // column ring
  const colGeo = [];
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + 0.1;
    const x = R.x + Math.cos(a) * 23, z = R.z + Math.sin(a) * 23, gy = terrainHeight(x, z) - 0.2;
    const fallen = rng() < 0.2;
    block(x, z, 2.0, 0.6, 2.0, a, gy, { walk: true });
    if (fallen) {
      for (let k = 0; k < 3; k++) {
        const cg = new THREE.CylinderGeometry(0.7, 0.75, 2.2, 12); cg.rotateZ(Math.PI / 2);
        _q.setFromAxisAngle(_v.set(0, 1, 0), a + 0.3); _m.compose(_v.set(x + Math.cos(a + 0.4) * (k * 2.4 + 2.5), gy + 0.6, z + Math.sin(a + 0.4) * (k * 2.4 + 2.5)), _q, _s.set(1, 1, 1));
        cg.applyMatrix4(_m); colGeo.push(cg);
      }
      continue;
    }
    const h = rng() < 0.4 ? 2 + rng() * 3 : 7 + rng() * 2;
    const cg = new THREE.CylinderGeometry(0.68, 0.78, h, 12); cg.translate(x, gy + 0.6 + h / 2, z); colGeo.push(cg);
    if (h > 6) block(x, z, 2.0, 0.6, 2.0, a, gy + 0.6 + h, { collide: false });
    addCollider({ x, z, r: 0.95, top: gy + 0.6 + h });
  }
  // stepped dais
  [[20, 0.45], [15, 0.9], [10, 1.35]].forEach(([s, top]) => block(R.x, R.z, s, top + 0.4, s, 0, base - 0.4, { walk: true }));
  block(R.x, R.z - 2.2, 3.0, 1.1, 1.4, 0, base + 1.35);
  for (const sx of [-3.6, 3.6]) {
    const cg = new THREE.CylinderGeometry(0.35, 0.5, 1.3, 10); cg.translate(R.x + sx, base + 1.35 + 0.65, R.z - 2.2); colGeo.push(cg);
    const bowl = new THREE.CylinderGeometry(0.8, 0.45, 0.45, 12); bowl.translate(R.x + sx, base + 1.35 + 1.5, R.z - 2.2); colGeo.push(bowl);
    addCollider({ x: R.x + sx, z: R.z - 2.2, r: 0.6, top: base + 3.5 });
    fires.push({ x: R.x + sx, y: base + 3.0, z: R.z - 2.2, s: 1.1, embers: true });
    const L = new THREE.PointLight(0xff6a20, 40, 26, 1.5); L.position.set(R.x + sx, base + 3.8, R.z - 2.2); scene.add(L);
    flick.push({ L, base: 40 });
  }
  // gravestones & rubble
  for (let i = 0; i < 34; i++) {
    const a = rng() * 6.28, d = 27 + rng() * 11;
    const x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d;
    block(x, z, 0.75, 1.0 + rng() * 0.6, 0.22, a + (rng() - 0.5) * 0.5, null, { rx: (rng() - 0.5) * 0.35, rz: (rng() - 0.5) * 0.3 });
  }
  for (let i = 0; i < 46; i++) {
    const a = rng() * 6.28, d = 8 + rng() * 44;
    const x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d;
    const s = 0.4 + rng() * 1.1;
    block(x, z, s * 1.4, s * 0.8, s, rng() * 3, null, { rx: (rng() - 0.5) * 0.4, rz: (rng() - 0.5) * 0.4 });
  }
  // standing stones by the mere
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * 6.28, x = LOC.lake.x + 74 + Math.cos(a) * 9, z = LOC.lake.z + 30 + Math.sin(a) * 9;
    block(x, z, 1.3, 3.5 + rng() * 2, 0.8, -a, null, { rx: (rng() - 0.5) * 0.15 });
  }
  const tex = tx.stone.clone(); tex.repeat.set(1, 1);
  const mat = new THREE.MeshStandardMaterial({ color: 0x9a948a, map: tx.stone, normalMap: tx.stoneN, roughness: 0.92 });
  const mesh = new THREE.Mesh(mergeGeometries(parts), mat);
  mesh.castShadow = mesh.receiveShadow = true;
  const cmesh = new THREE.Mesh(mergeGeometries(colGeo), new THREE.MeshStandardMaterial({ color: 0xb2aa9c, map: tx.plaster, normalMap: tx.stoneN, roughness: 0.85 }));
  cmesh.castShadow = cmesh.receiveShadow = true;
  scene.add(mesh, cmesh);
}

// ---------- build & update ----------
export async function buildWorld(scene, renderer, quality, step = async () => {}) {
  buildTerrain(scene); await step('Laying down grass and stone…', 0.3);
  buildSky(scene, renderer);
  buildWater(scene);
  buildTrees(scene); await step('Planting the Gloamwood…', 0.42);
  buildRocks(scene);
  buildOres(scene);
  buildVillage(scene); await step('Building Hearthmere…', 0.5);
  buildRuins(scene);
  buildChests(scene);
  buildGrass(scene, quality === 'low' ? 22000 : quality === 'medium' ? 48000 : 85000);
}
export function setGrassCount(n) { if (W.grass) W.grass.geometry.instanceCount = Math.min(n, W.grass.geometry.attributes.aOff.count); }

const _sd = new THREE.Vector3();
const cDay = new THREE.Color(0x9db3c6), cSet = new THREE.Color(0xd09a78), cNight = new THREE.Color(0x0b1322), cTmp = new THREE.Color();
const hSkyD = new THREE.Color(0xc4dcff), hSkyN = new THREE.Color(0x2a3a66), hGrD = new THREE.Color(0x5d5040), hGrN = new THREE.Color(0x10121a), cGrey = new THREE.Color();
export function updateWorld(dt, cam, scene) {
  const isDay = G.tod > 0.23 && G.tod < 0.77;
  if (!G.paused) G.tod = (G.tod + dt / (isDay ? 960 : 420)) % 1;
  const ang = (G.tod - 0.25) * Math.PI * 2;
  _sd.set(Math.cos(ang), Math.sin(ang), 0.42).normalize();
  const sy = _sd.y;
  const dayF = smoothstep(-0.12, 0.16, sy);
  W.night = 1 - dayF; W.sunDir = _sd; G.night = W.night;
  const dim = G.dim || 0, wet = G.wet || 0; // overcast and rain from the weather
  W.skyU.sunPosition.value.copy(_sd);
  W.skyU.rayleigh.value = lerp(3.0, 1.5, smoothstep(0, 0.5, sy));
  W.skyU.turbidity.value = lerp(9, 5.5, smoothstep(0, 0.5, sy));
  W.sky.position.copy(cam.position);
  const L = W.sun, p = cam.position;
  const px = Math.round(p.x), pz = Math.round(p.z);
  if (sy > -0.04) {
    L.position.set(px + _sd.x * 160, p.y + _sd.y * 160, pz + _sd.z * 160);
    const warm = smoothstep(0, 0.45, sy);
    L.color.setRGB(1, lerp(0.55, 0.95, warm), lerp(0.32, 0.88, warm));
    L.intensity = 3.6 * smoothstep(-0.04, 0.2, sy);
  } else {
    L.position.set(px - _sd.x * 160, p.y - _sd.y * 160, pz - _sd.z * 160);
    L.color.setRGB(0.55, 0.66, 1);
    L.intensity = 0.7 * smoothstep(-0.04, -0.25, sy);
  }
  L.target.position.set(px, p.y, pz);
  L.intensity *= 1 - dim * 0.62;
  W.hemi.intensity = lerp(0.4, 0.55, dayF) * (1 - dim * 0.25);
  scene.environmentIntensity = lerp(0.12, 0.38, dayF) * (1 - dim * 0.4);
  W.hemi.color.lerpColors(hSkyN, hSkyD, dayF);
  W.hemi.groundColor.lerpColors(hGrN, hGrD, dayF);
  const sunset = clamp(1 - Math.abs(sy) / 0.28, 0, 1);
  cTmp.copy(cNight).lerp(cDay, dayF).lerp(cSet, sunset * 0.5 * smoothstep(-0.2, 0, sy));
  if (dim > 0) cTmp.lerp(cGrey.setRGB(0.36, 0.4, 0.44).multiplyScalar(0.25 + dayF * 0.75), dim * 0.7);
  scene.fog.color.copy(cTmp);
  scene.fog.density = lerp(0.0036, 0.00135, dayF) + (G.fogBoost || 0);
  W.stars.material.opacity = W.night * W.night * (1 - dim);
  W.stars.position.copy(p);
  W.dome.position.copy(p); W.dome.material.uniforms.uO.value = smoothstep(0.15, 0.85, W.night) * 0.92;
  W.moon.position.set(p.x - _sd.x * 1400, p.y - _sd.y * 1400, p.z - _sd.z * 1400);
  W.moon.material.opacity = smoothstep(0.2, 0.7, W.night) * (1 - dim * 0.8);
  G.renderer.toneMappingExposure = lerp(1.05, 0.62, dayF) * (G.exposureMul || 1) * (1 - wet * 0.08);
  // below ground: no sky, no sun; torchlight, a faint cold fill and thick dark air
  const inside = !!G.indoor;
  W.sky.visible = W.stars.visible = W.dome.visible = W.moon.visible = !inside;
  if (W.grass) W.grass.visible = !inside;
  if (inside) {
    L.intensity = 0;
    W.hemi.intensity = 0.55; W.hemi.color.setRGB(0.5, 0.46, 0.5); W.hemi.groundColor.setRGB(0.2, 0.14, 0.1);
    scene.environmentIntensity = 0.05;
    scene.fog.color.setRGB(0.02, 0.016, 0.013); scene.fog.density = 0.022;
    G.renderer.toneMappingExposure = 1.0 * (G.exposureMul || 1);
  }
  W.winMat.emissiveIntensity = lerp(0.25, 2.6, W.night);
  W.lanternMat.emissiveIntensity = lerp(0.3, 4, W.night);
  for (const l of W.lamps) l.intensity = W.night * 16;
  for (const f of flick) f.L.intensity = f.base * (0.8 + Math.sin(G.t * 13 + f.base) * 0.08 + Math.random() * 0.14);
  W.waterN.offset.set(G.t * 0.004, G.t * 0.0027);
  windU.value = G.t;
  const gu = W.grassU;
  gu.uTime.value = G.t; gu.uCam.value.copy(p);
  const si = L.intensity / Math.PI * (sy > -0.04 ? 1 : 0.6);
  gu.uSun.value.set(L.color.r * si, L.color.g * si, L.color.b * si);
  const ai = (W.hemi.intensity + scene.environmentIntensity * 2.5) / Math.PI * 1.3;
  gu.uAmb.value.set(W.hemi.color.r * ai, W.hemi.color.g * ai, W.hemi.color.b * ai);
  W.envT += dt;
  if (W.envT > 3 && G.settings.quality !== 'low') {
    W.envT = 0;
    const rt = W.pmrem.fromScene(W.envScene, 0, 0.1, 200);
    if (W.envRT) W.envRT.dispose();
    W.envRT = rt; scene.environment = rt.texture;
  }
}
