// Loot on the ground: items with rarity beams, gold piles and health globes
import * as THREE from 'three';
import { G, rr, ri, emit, esc } from './util.js';
import { groundAt } from './world.js';
import { RARITY } from './items.js';
import { P, S, addItem } from './game.js';
import { sfx } from './audio.js';
import * as fx from './fx.js';

export const ground = [];
let scene, beamGeo, beamTex, labelsEl, gemGeo, coinGeo, globeGeo;
const RCOL = [0xd9d3c4, 0x5d86ff, 0xffd23a, 0xff7a1a, 0x4fd46b];

export function initLoot(sc) {
  scene = sc;
  labelsEl = document.getElementById('labels');
  const c = document.createElement('canvas'); c.width = 4; c.height = 128;
  const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.6, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
  beamTex = new THREE.CanvasTexture(c);
  beamGeo = new THREE.CylinderGeometry(0.05, 0.22, 1, 12, 1, true); beamGeo.translate(0, 0.5, 0);
  gemGeo = new THREE.OctahedronGeometry(0.22, 0);
  coinGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.04, 12);
  globeGeo = new THREE.SphereGeometry(0.24, 16, 12);
}

function label(text, color) {
  const el = document.createElement('div'); el.className = 'llabel'; el.textContent = text; el.style.color = color;
  labelsEl.appendChild(el); return el;
}
function place(o, x, z) {
  const a = rr(0, 6.28), d = rr(0.4, 1.6);
  o.x = x + Math.cos(a) * d; o.z = z + Math.sin(a) * d; o.y = groundAt(o.x, o.z, 1e9);
  o.vy = rr(3, 5); o.h = 1.2; o.t = 0;
}
export function dropItem(it, x, z) {
  const col = RCOL[it.rarity];
  const g = new THREE.Group();
  const m = new THREE.Mesh(gemGeo, new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: it.rarity === 0 ? 0.2 : 1.4, metalness: 0.3, roughness: 0.3 }));
  m.castShadow = true;
  g.add(m);
  if (it.rarity > 0) {
    const bm = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(it.rarity === 3 ? 1.1 : 0.8), alphaMap: beamTex, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
    const beam = new THREE.Mesh(beamGeo, bm); beam.scale.set(1, it.rarity === 3 ? 26 : it.rarity === 2 ? 14 : 7, 1); beam.position.y = -0.2;
    g.add(beam);
  }
  scene.add(g);
  const o = { type: 'item', item: it, g, spin: m };
  place(o, x, z);
  o.el = label(it.name, RARITY[it.rarity].color);
  ground.push(o);
  if (it.rarity === 3) { sfx('legend'); emit('msg', `A legendary item has dropped: ${it.name}!`, 'loot', 3); }
  return o;
}
export function dropGold(amt, x, z) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xe8b84a, metalness: 1, roughness: 0.25, emissive: 0x3a2400 });
  for (let i = 0; i < Math.min(6, 2 + amt / 8); i++) { const c = new THREE.Mesh(coinGeo, mat); c.position.set(rr(-0.15, 0.15), i * 0.035, rr(-0.15, 0.15)); c.rotation.set(rr(-0.2, 0.2), 0, rr(-0.2, 0.2)); g.add(c); }
  scene.add(g);
  const o = { type: 'gold', amt, g };
  place(o, x, z);
  o.el = label(amt + ' gold', '#e8c060');
  ground.push(o);
}
export function dropGlobe(x, z) {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(globeGeo, new THREE.MeshStandardMaterial({ color: 0x600000, emissive: 0xff1a1a, emissiveIntensity: 1.6, roughness: 0.2 })));
  scene.add(g);
  const o = { type: 'globe', g };
  place(o, x, z);
  ground.push(o);
}
export function dropPotion(kind, x, z) {
  const g = new THREE.Group();
  const col = kind === 'hp' ? 0xff3030 : 0x3a6bff;
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.14, 12, 10), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.7, roughness: 0.1 }));
  const n = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0xccccbb })); n.position.y = 0.16;
  g.add(b, n); scene.add(g);
  const o = { type: 'pot', kind, g };
  place(o, x, z);
  o.el = label(kind === 'hp' ? 'Healing Draught' : 'Mana Draught', '#ffd0d0');
  ground.push(o);
}
export function removeLoot(o) {
  scene.remove(o.g);
  o.g.traverse(m => { if (m.material) m.material.dispose(); });
  if (o.el) o.el.remove();
  const i = ground.indexOf(o); if (i >= 0) ground.splice(i, 1);
}
export function pickup(o) {
  if (o.type === 'item') {
    if (!addItem(o.item)) { sfx('deny'); return false; }
    sfx('pickup');
    emit('msg', `Picked up ${o.item.name}.`, 'loot', o.item.rarity);
    removeLoot(o); return true;
  }
  if (o.type === 'pot') { P.pots[o.kind]++; sfx('pickup'); emit('msg', `Picked up a ${o.kind === 'hp' ? 'Healing' : 'Mana'} Draught.`); removeLoot(o); emit('inv'); return true; }
  return false;
}

const _p = new THREE.Vector3();
export function updateLoot(dt, cam) {
  const pl = G.player, W = innerWidth, H = innerHeight;
  for (let i = ground.length - 1; i >= 0; i--) {
    const o = ground[i];
    o.t += dt;
    if (o.vy !== 0) {
      o.h += o.vy * dt; o.vy -= 14 * dt;
      if (o.h <= 0.35) { o.h = 0.35; o.vy = 0; if (o.type === 'gold') sfx('coin'); }
    }
    const bob = o.vy === 0 ? Math.sin(o.t * 2.5) * 0.06 : 0;
    o.g.position.set(o.x, o.y + o.h + bob, o.z);
    if (o.spin) o.spin.rotation.y += dt * 1.5;
    const d = Math.hypot(pl.pos.x - o.x, pl.pos.z - o.z);
    if (o.vy === 0 && !pl.dead && d < 1.7 && Math.abs(pl.pos.y - o.y) < 2) {
      if (o.type === 'gold') { const a = Math.round(o.amt * (1 + (S.gold || 0))); P.gold += a; sfx('coin'); fx.floatText('+' + a + ' gold', o.x, o.y + 1, o.z, 'gold'); emit('inv'); removeLoot(o); continue; }
      if (o.type === 'globe') { pl.healPct(0.2); fx.heal(pl.pos.x, pl.pos.y + 1, pl.pos.z); sfx('heal'); removeLoot(o); continue; }
    }
    if (o.t > 300 && o.type !== 'item') { removeLoot(o); continue; }
    if (o.el) {
      _p.set(o.x, o.y + o.h + 0.55, o.z).project(cam);
      if (d > 28 || _p.z > 1 || G.paused) { o.el.style.display = 'none'; continue; }
      o.el.style.display = 'block';
      o.el.style.transform = `translate(${(_p.x * 0.5 + 0.5) * W}px,${(-_p.y * 0.5 + 0.5) * H}px) translate(-50%,-100%)`;
      o.el.classList.toggle('near', o === pl.focusLoot);
    }
  }
}
