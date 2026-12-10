// Particles, projectiles, shockwave rings, dynamic lights and floating combat text
import * as THREE from 'three';
import { G, rr, clamp } from './util.js';
import { groundAt } from './world.js';

const MAX = 4096;
class PSys {
  constructor(scene, additive) {
    this.pos = new Float32Array(MAX * 3); this.col = new Float32Array(MAX * 4); this.size = new Float32Array(MAX);
    this.vel = new Float32Array(MAX * 3); this.life = new Float32Array(MAX); this.max = new Float32Array(MAX);
    this.grav = new Float32Array(MAX); this.drag = new Float32Array(MAX); this.s0 = new Float32Array(MAX); this.s1 = new Float32Array(MAX);
    this.a0 = new Float32Array(MAX); this.rgb = new Float32Array(MAX * 3);
    const g = new THREE.BufferGeometry();
    this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage);
    this.aSize = new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.aPos); g.setAttribute('pcol', this.aCol); g.setAttribute('psize', this.aSize);
    this.mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 500 } },
      vertexShader: `attribute float psize; attribute vec4 pcol; varying vec4 vC; uniform float uScale;
        void main(){ vC = pcol; vec4 mv = modelViewMatrix * vec4(position,1.0); float z = -mv.z; vC.a *= smoothstep(0.35, 1.6, z); gl_PointSize = min(psize * uScale / max(0.1, z), 90.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec4 vC; void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); float a = smoothstep(0.5, 0.0, r); a *= a; if (vC.a * a < 0.003) discard; gl_FragColor = vec4(vC.rgb, vC.a * a); }`,
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.pts = new THREE.Points(g, this.mat);
    this.pts.frustumCulled = false;
    this.pts.renderOrder = additive ? 10 : 9;
    scene.add(this.pts);
    this.cur = 0; this.hi = 0;
  }
  spawn(x, y, z, vx, vy, vz, life, s0, s1, r, g, b, a = 1, grav = 0, drag = 0) {
    const i = this.cur; this.cur = (this.cur + 1) % MAX; if (i + 1 > this.hi) this.hi = i + 1;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = this.max[i] = life; this.s0[i] = s0; this.s1[i] = s1;
    this.rgb[i * 3] = r; this.rgb[i * 3 + 1] = g; this.rgb[i * 3 + 2] = b; this.a0[i] = a;
    this.grav[i] = grav; this.drag[i] = drag;
  }
  update(dt) {
    const P = this.pos, V = this.vel, C = this.col;
    for (let i = 0; i < this.hi; i++) {
      if (this.life[i] <= 0) { if (this.size[i] !== 0) this.size[i] = 0; continue; }
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.size[i] = 0; continue; }
      const k = 1 - this.drag[i] * dt;
      V[i * 3 + 1] -= this.grav[i] * dt;
      V[i * 3] *= k; V[i * 3 + 1] *= k; V[i * 3 + 2] *= k;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      const t = 1 - this.life[i] / this.max[i];
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * t;
      const a = this.a0[i] * (t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88);
      C[i * 4] = this.rgb[i * 3]; C[i * 4 + 1] = this.rgb[i * 3 + 1]; C[i * 4 + 2] = this.rgb[i * 3 + 2]; C[i * 4 + 3] = a;
    }
    this.aPos.needsUpdate = this.aCol.needsUpdate = this.aSize.needsUpdate = true;
  }
}

let ADD, NRM, scene;
const lights = [];
export const projectiles = [];
const rings = [];
let ringGeo, discGeo, boltGeo;

export function initFx(sc) {
  scene = sc;
  ADD = new PSys(sc, true); NRM = new PSys(sc, false);
  for (let i = 0; i < 4; i++) { const L = new THREE.PointLight(0xffffff, 0, 14, 1.8); L.userData = { t: 0, life: 1, I: 0, follow: null }; sc.add(L); lights.push(L); }
  ringGeo = new THREE.RingGeometry(0.86, 1, 64).rotateX(-Math.PI / 2);
  discGeo = new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2);
  boltGeo = new THREE.SphereGeometry(1, 14, 10);
}
export function setParticleScale(h, fov) { const s = h / (2 * Math.tan(fov * Math.PI / 360)); ADD.mat.uniforms.uScale.value = s; NRM.mat.uniforms.uScale.value = s; }
export const add = (...a) => ADD.spawn(...a);
export const nrm = (...a) => NRM.spawn(...a);

export function flash(color, I, dist, x, y, z, life = 0.3, follow = null) {
  let L = lights[0];
  for (const l of lights) if (l.userData.t < L.userData.t) L = l;
  L.color.set(color); L.distance = dist; L.position.set(x, y, z);
  Object.assign(L.userData, { t: life, life, I, follow });
  L.intensity = I;
  return L;
}

// ----- particle presets -----
export function burst(x, y, z, n, col, opt = {}) {
  const sp = opt.speed ?? 4, life = opt.life ?? 0.6, s = opt.size ?? 0.25;
  for (let i = 0; i < n; i++) {
    const u = rr(-1, 1), t = rr(0, 6.283), r = Math.sqrt(1 - u * u), v = sp * rr(0.3, 1);
    (opt.normal ? NRM : ADD).spawn(x, y, z, Math.cos(t) * r * v, u * v * (opt.flat ? 0.3 : 1) + (opt.up ?? 0), Math.sin(t) * r * v,
      life * rr(0.6, 1.2), s, opt.s1 ?? s * 0.2, col[0], col[1], col[2], opt.alpha ?? 1, opt.grav ?? 4, opt.drag ?? 1.5);
  }
}
export const blood = (x, y, z, col = [0.5, 0.02, 0.02]) => burst(x, y, z, 14, col, { normal: true, speed: 4, grav: 14, size: 0.16, life: 0.6 });
export const sparks = (x, y, z) => burst(x, y, z, 16, [4, 2.4, 0.8], { speed: 7, grav: 12, size: 0.07, life: 0.35 });
export const dust = (x, y, z, n = 10, col = [0.55, 0.5, 0.42]) => burst(x, y, z, n, col, { normal: true, speed: 2, grav: -0.3, size: 0.6, s1: 1.4, life: 1.2, alpha: 0.45, flat: true, drag: 2 });
export const chips = (x, y, z, col) => burst(x, y, z, 10, col, { normal: true, speed: 5, grav: 16, size: 0.1, s1: 0.08, life: 0.6, up: 2 });
export function fire(x, y, z, s = 1, embers = false) {
  ADD.spawn(x + rr(-0.25, 0.25) * s, y, z + rr(-0.25, 0.25) * s, rr(-0.2, 0.2), rr(1.2, 2.2) * s, rr(-0.2, 0.2), rr(0.4, 0.8), 0.7 * s, 0.15 * s, 3.2, 1.1, 0.25, 0.8, -0.5, 0.5);
  if (Math.random() < 0.3) ADD.spawn(x, y + 0.2 * s, z, 0, rr(0.8, 1.4) * s, 0, 0.5, 0.45 * s, 0.1, 4, 2.6, 1.0, 0.8, 0, 0);
  if (embers && Math.random() < 0.15) ADD.spawn(x, y + 0.3, z, rr(-0.6, 0.6), rr(2, 4), rr(-0.6, 0.6), rr(1, 2), 0.06, 0.03, 4, 1.6, 0.3, 1, -0.3, 0.3);
  if (Math.random() < 0.08) NRM.spawn(x, y + 1.2 * s, z, rr(-0.2, 0.2), rr(0.8, 1.2), rr(-0.2, 0.2), rr(2, 3), 0.6 * s, 2.2 * s, 0.12, 0.11, 0.1, 0.35, -0.1, 0.2);
}
export function smoke(x, y, z) { NRM.spawn(x + rr(-0.2, 0.2), y, z + rr(-0.2, 0.2), rr(-0.15, 0.15) + 0.2, rr(0.6, 1), rr(-0.15, 0.15), rr(3, 5), 0.5, 2.6, 0.45, 0.44, 0.42, 0.32, -0.05, 0.1); }
export function heal(x, y, z) { for (let i = 0; i < 3; i++) { const a = rr(0, 6.28), d = rr(0.2, 0.8); ADD.spawn(x + Math.cos(a) * d, y + rr(-0.6, 0.4), z + Math.sin(a) * d, 0, rr(1, 2), 0, 0.9, 0.18, 0.05, 1.6, 2.6, 0.8, 1, 0, 0); } }
export function fireworks(x, y, z) {
  const cols = [[3, 2.2, 0.5], [0.6, 2.2, 3], [2.6, 0.6, 2.4], [0.6, 3, 0.8]];
  const c = G.camera, fx_ = c ? -Math.sin(G.player.yaw) * 5 : 0, fz = c ? -Math.cos(G.player.yaw) * 5 : 0;
  for (let k = 0; k < 4; k++) burst(x + fx_ + rr(-2, 2), y + rr(4, 6), z + fz + rr(-2, 2), 30, cols[k], { speed: 4, grav: 2.5, size: 0.1, life: 1.1, drag: 1.6 });
}
export function arc(a, b, col = [1.6, 2.2, 5]) {
  const n = Math.ceil(a.distanceTo(b) * 3.5);
  let ox = 0, oy = 0, oz = 0;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    ox += rr(-0.25, 0.25); oy += rr(-0.25, 0.25); oz += rr(-0.25, 0.25);
    const k = Math.sin(t * Math.PI);
    const x = a.x + (b.x - a.x) * t + ox * k, y = a.y + (b.y - a.y) * t + oy * k, z = a.z + (b.z - a.z) * t + oz * k;
    ADD.spawn(x, y, z, 0, 0, 0, 0.22, 0.32, 0.1, col[0], col[1], col[2], 1, 0, 0);
    if (Math.random() < 0.25) ADD.spawn(x, y, z, rr(-3, 3), rr(-1, 3), rr(-3, 3), 0.3, 0.06, 0.02, 2, 2.6, 5, 1, 6, 1);
  }
}

// ----- rings & telegraphs -----
export function ring(x, y, z, r0, r1, life, col, opt = {}) {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...col), transparent: true, blending: opt.normal ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, opacity: opt.alpha ?? 1, fog: false });
  const m = new THREE.Mesh(opt.disc ? discGeo : ringGeo, mat);
  m.position.set(x, y + 0.08, z);
  m.scale.setScalar(r0);
  m.renderOrder = 8;
  scene.add(m);
  const o = { m, r0, r1, life, t: 0, a: opt.alpha ?? 1, hold: !!opt.hold, follow: opt.follow };
  rings.push(o);
  return o;
}
export function telegraph(x, z, r, time) {
  const y = groundAt(x, z, 1e9);
  const outer = ring(x, y, z, r, r, time, [0.9, 0.08, 0.04], { normal: true, alpha: 0.9, hold: true });
  const fill = ring(x, y, z, 0.1, r, time, [0.7, 0.05, 0.02], { disc: true, normal: true, alpha: 0.35, hold: true });
  return { outer, fill };
}

// ----- projectiles -----
export function shoot(o) {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(...o.col) });
  const m = new THREE.Mesh(boltGeo, mat);
  m.scale.setScalar(o.size ?? 0.18);
  m.position.copy(o.pos);
  scene.add(m);
  const p = Object.assign({ m, life: 2.5, radius: 0.35, t: 0 }, o);
  p.vel = o.dir.clone().multiplyScalar(o.speed);
  if (o.light) p.L = flash(o.light, o.lightI ?? 8, 9, o.pos.x, o.pos.y, o.pos.z, p.life, m);
  projectiles.push(p);
  return p;
}
const _v = new THREE.Vector3();
function updateProjectiles(dt) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    p.t += dt; p.life -= dt;
    if (p.homing && p.target && !p.target.dead) {
      _v.copy(p.target.pos); _v.y += p.target.def.h * 0.6; _v.sub(p.m.position).normalize().multiplyScalar(p.speed);
      p.vel.lerp(_v, Math.min(1, dt * 3));
    }
    p.m.position.addScaledVector(p.vel, dt);
    const q = p.m.position;
    if (p.trail) for (let k = 0; k < 2; k++) ADD.spawn(q.x + rr(-0.06, 0.06), q.y + rr(-0.06, 0.06), q.z + rr(-0.06, 0.06), rr(-0.4, 0.4), rr(-0.2, 0.6), rr(-0.4, 0.4), 0.35, p.trailSize ?? 0.35, 0.05, p.trail[0], p.trail[1], p.trail[2], 1, -1, 1);
    let hit = null;
    if (p.owner === 'player') {
      for (const e of G.enemies) {
        if (e.dead) continue;
        const dy = q.y - (e.pos.y + e.def.h * 0.55);
        if (Math.abs(dy) < e.def.h * 0.6 + p.radius && Math.hypot(q.x - e.pos.x, q.z - e.pos.z) < e.def.r + p.radius) { hit = e; break; }
      }
    } else if (G.player && !G.player.dead) {
      const pl = G.player.pos;
      if (Math.abs(q.y - (pl.y + 1)) < 1.1 && Math.hypot(q.x - pl.x, q.z - pl.z) < 0.55 + p.radius) hit = G.player;
    }
    const ground = groundAt(q.x, q.z, q.y);
    if (hit || q.y < ground + 0.05 || p.life <= 0) {
      if (p.onHit) p.onHit(hit, q.clone());
      scene.remove(p.m); p.m.material.dispose();
      if (p.L && p.L.userData.follow === p.m) { p.L.userData.follow = null; p.L.userData.t = Math.min(p.L.userData.t, 0.25); p.L.userData.life = 0.25; }
      projectiles.splice(i, 1);
    }
  }
}

// ----- floating combat text -----
let numsEl;
const texts = [];
const _p = new THREE.Vector3();
export function floatText(txt, x, y, z, cls = '', life = 1.1) {
  if (!numsEl) numsEl = document.getElementById('nums');
  let o = texts.find(t => t.t <= 0);
  if (!o) { const el = document.createElement('div'); el.className = 'fnum'; numsEl.appendChild(el); o = { el, t: 0 }; texts.push(o); }
  o.el.textContent = txt; o.el.className = 'fnum ' + cls;
  o.x = x + rr(-0.3, 0.3); o.y = y; o.z = z + rr(-0.3, 0.3); o.t = life; o.life = life; o.vx = rr(-0.6, 0.6);
  o.el.style.display = 'block';
}
function updateTexts(dt, cam) {
  const W = innerWidth, Hh = innerHeight;
  for (const o of texts) {
    if (o.t <= 0) continue;
    o.t -= dt;
    if (o.t <= 0) { o.el.style.display = 'none'; continue; }
    const k = 1 - o.t / o.life;
    o.y += dt * (1.6 - k * 1.4); o.x += o.vx * dt;
    _p.set(o.x, o.y, o.z).project(cam);
    if (_p.z > 1) { o.el.style.opacity = 0; continue; }
    o.el.style.transform = `translate(${(_p.x * 0.5 + 0.5) * W}px,${(-_p.y * 0.5 + 0.5) * Hh}px) translate(-50%,-50%) scale(${k < 0.15 ? 0.6 + k * 4 : 1.2 - k * 0.3})`;
    o.el.style.opacity = k > 0.7 ? (1 - k) / 0.3 : 1;
  }
}

export function updateFx(dt, cam) {
  ADD.update(dt); NRM.update(dt);
  updateProjectiles(dt);
  for (const L of lights) {
    const u = L.userData;
    if (u.t <= 0) { L.intensity = 0; continue; }
    u.t -= dt;
    if (u.follow) L.position.copy(u.follow.position);
    L.intensity = u.I * clamp(u.t / Math.min(u.life, 0.3), 0, 1);
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.t += dt;
    const k = Math.min(1, r.t / r.life);
    r.m.scale.setScalar(r.r0 + (r.r1 - r.r0) * (r.hold ? k : 1 - (1 - k) ** 3));
    if (r.follow) r.m.position.set(r.follow.x, r.m.position.y, r.follow.z);
    r.m.material.opacity = r.a * (r.hold ? (0.6 + 0.4 * Math.sin(r.t * 18) * 0.5 + 0.2) : 1 - k);
    if (r.t >= r.life) { scene.remove(r.m); r.m.material.dispose(); rings.splice(i, 1); }
  }
  updateTexts(dt, cam);
}
