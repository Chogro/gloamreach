// The first-person hero: movement, view model, melee, spells, potions, gathering and interaction
import * as THREE from 'three';
import { G, rr, ri, clamp, lerp, emit, on, wrapAngle, smoothstep, after } from './util.js';
import { groundAt, collide, WATER, LOC, W, trees, ores, chests, nearColliders, setTree, setOre, TREE_T, ORE_T } from './world.js';
import { P, S, lvl, addXp } from './game.js';
import { damageEnemy } from './enemies.js';
import { ground, pickup, dropItem, dropGold } from './loot.js';
import { makeItem, rollRarity } from './items.js';
import * as fx from './fx.js';
import { sfx } from './audio.js';
import { eatFood } from './content.js';

export const SPELLS = [
  { key: '1', id: 'firebolt', name: 'Firebolt', cost: 7, res: 'mana', cd: 0.42, desc: 'Hurl a bolt of fire. Also cast with Right Mouse.' },
  { key: '2', id: 'nova', name: 'Frost Nova', cost: 22, res: 'mana', cd: 6, desc: 'Blast of frost around you that damages and slows by 50%.' },
  { key: '3', id: 'slam', name: 'Earthsplitter', cost: 30, res: 'stam', cd: 5, desc: 'Smash the ground, knocking back and damaging foes in front of you.' },
  { key: '4', id: 'mend', name: 'Mend', cost: 30, res: 'mana', cd: 14, desc: 'Restore 40% of your life over 3 seconds.' },
  { key: '5', id: 'storm', name: 'Stormlash', cost: 16, res: 'mana', cd: 1.0, req: 10, desc: 'Lightning that leaps between up to 4 enemies. Needs Sorcery 10.' },
];
export const keys = {};
const pl = {
  pos: new THREE.Vector3(2, 0, 12), vel: new THREE.Vector3(), yaw: 0.165, pitch: -0.05, life: 100, mana: 50, stam: 100,
  onGround: true, dead: false, swim: false, cds: {}, swing: null, swingDir: 1, cast: 0, potCd: 0, hot: [], stamDelay: 0,
  bobT: 0, lastStep: 0, action: null, focus: null, focusLoot: null, target: null, hurtT: 0, oathT: 0, mouseDown: false, rmb: false,
  combatT: 0, lookX: 0, lookY: 0,
};
G.player = pl;
let cam, vm, rArm, lArm, wHold, orb, orbHalo;

// ---------- view model ----------
const metal = () => new THREE.MeshStandardMaterial({ color: 0xc8ced6, metalness: 0.95, roughness: 0.28 });
function weaponMesh(it) {
  const g = new THREE.Group();
  const kind = it ? it.kind : 'fist';
  const leather = new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.9 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xc9a050, metalness: 0.9, roughness: 0.35 });
  const blade = metal();
  if (it && it.rarity === 3) { blade.color.set(0x8a8580); blade.emissive = new THREE.Color(0xff5a10); blade.emissiveIntensity = 0.35; }
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  if (kind === 'sword') {
    const len = it.base === 'Shortsword' ? 0.62 : it.base === 'Arming Sword' ? 0.78 : 0.9;
    const bs = new THREE.Shape(); bs.moveTo(-0.032, 0); bs.lineTo(0.032, 0); bs.lineTo(0.026, len - 0.1); bs.lineTo(0, len); bs.lineTo(-0.026, len - 0.1); bs.closePath();
    const bg = new THREE.ExtrudeGeometry(bs, { depth: 0.01, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 1 });
    add(bg, blade, 0, 0.08, -0.005);
    if (it.rarity === 3) add(new THREE.BoxGeometry(0.012, len * 0.75, 0.024), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 1.6, 0.3) }), 0, 0.08 + len * 0.42, 0);
    add(new THREE.BoxGeometry(0.2, 0.03, 0.04), gold, 0, 0.07, 0);
    add(new THREE.CylinderGeometry(0.019, 0.019, 0.16, 8), leather, 0, -0.02, 0);
    add(new THREE.SphereGeometry(0.03, 8, 6), gold, 0, -0.11, 0);
  } else if (kind === 'axe') {
    add(new THREE.CylinderGeometry(0.02, 0.024, 0.7, 8), new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.8 }), 0, 0.22, 0);
    const s = new THREE.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(0.12, -0.02, 0.2, -0.1); s.quadraticCurveTo(0.24, 0.07, 0.2, 0.24); s.quadraticCurveTo(0.12, 0.14, 0, 0.14); s.closePath();
    add(new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 1 }), blade, 0.01, 0.44, -0.007);
  } else if (kind === 'mace') {
    add(new THREE.CylinderGeometry(0.02, 0.024, 0.6, 8), leather, 0, 0.18, 0);
    add(new THREE.SphereGeometry(0.085, 12, 10), blade, 0, 0.52, 0);
    for (let i = 0; i < 6; i++) { const f = add(new THREE.BoxGeometry(0.02, 0.15, 0.06), blade, Math.cos(i) * 0.07, 0.52, Math.sin(i) * 0.07); f.rotation.y = -i; }
  }
  g.traverse(o => { if (o.isMesh) { o.castShadow = false; } });
  return g;
}
function buildViewmodel() {
  vm = new THREE.Group(); vm.visible = false; cam.add(vm);
  const skin = new THREE.MeshStandardMaterial({ color: 0xc9a07e, roughness: 0.7 });
  const leather = new THREE.MeshStandardMaterial({ color: 0x3d2a1c, roughness: 0.85 });
  const bracer = new THREE.MeshStandardMaterial({ color: 0x5b5048, metalness: 0.6, roughness: 0.5, side: THREE.DoubleSide });
  const arm = side => {
    const a = new THREE.Group(); a.position.set(side * 0.34, -0.34, -0.5); vm.add(a);
    const fore = new THREE.Mesh(new THREE.CapsuleGeometry(0.052, 0.34, 4, 10), leather); fore.rotation.x = Math.PI / 2 - 0.35; fore.position.set(side * 0.03, -0.08, 0.22); a.add(fore);
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.06, 0.16, 10, 1, true), bracer); br.rotation.x = Math.PI / 2 - 0.35; br.position.set(side * 0.025, -0.05, 0.13); a.add(br);
    const fist = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), side > 0 ? leather : skin); fist.scale.set(1, 0.9, 1.2); a.add(fist);
    return a;
  };
  rArm = arm(1); lArm = arm(-1);
  wHold = new THREE.Group(); wHold.rotation.set(-0.95, 0.1, 0.22); wHold.scale.setScalar(0.62); rArm.add(wHold);
  orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.034, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.75, 0.22) }));
  orb.position.set(0.01, 0.09, -0.04); lArm.add(orb);
  orbHalo = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.4, 0.1), transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
  orb.add(orbHalo);
  vm.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.renderOrder = 20; } });
  refreshWeapon();
}
export function refreshWeapon() {
  if (!wHold) return;
  while (wHold.children.length) wHold.remove(wHold.children[0]);
  if (P.eq.weapon) wHold.add(weaponMesh(P.eq.weapon));
  lArm.visible = true;
}

export function initPlayer(camera) {
  cam = camera;
  buildViewmodel();
  if (P.pos) { pl.pos.set(P.pos[0], 0, P.pos[1]); } else pl.pos.set(2, 0, 12);
  // a hero saved underground wakes at the entrance they took
  if (pl.pos.x > 900) { const e = pl.pos.z > 250 ? W.caveExit : W.barrowExit; if (e) { pl.pos.set(e.x, 0, e.z); pl.yaw = e.yaw; } else pl.pos.set(2, 0, 12); }
  pl.pos.y = groundAt(pl.pos.x, pl.pos.z);
  pl.life = P.life ?? S.maxLife; pl.mana = P.mana ?? S.maxMana; pl.stam = S.maxStam;
  if (!(pl.life > 0)) pl.life = S.maxLife;
}

// ---------- input ----------
export function onMouseMove(e) {
  if (!document.pointerLockElement && !G.freeLook) return;
  if (G.paused || G.ui) return;
  const k = 0.0021 * G.settings.sens;
  pl.yaw -= e.movementX * k;
  pl.pitch -= e.movementY * k * (G.settings.invertY ? -1 : 1);
  pl.pitch = clamp(pl.pitch, -1.5, 1.5);
  pl.lookX += e.movementX * 0.0006; pl.lookY += e.movementY * 0.0006;
}
export function onMouseDown(e) {
  if (G.paused || G.ui || pl.dead) return;
  if (e.button === 0) { pl.mouseDown = true; tryMelee(); }
  if (e.button === 2) { pl.rmb = true; castSpell(0); }
}
export function onMouseUp(e) { if (e.button === 0) pl.mouseDown = false; if (e.button === 2) pl.rmb = false; }
export function onKey(code, down) {
  keys[code] = down;
  if (!down || G.paused || G.ui || pl.dead) return;
  if (code === 'KeyE') interact();
  else if (code === 'KeyF') tryMelee(true);
  else if (code === 'KeyQ') drinkPotion('hp');
  else if (code === 'KeyR') drinkPotion('mp');
  else if (code === 'KeyC') eatFood();
  else if (code === 'Space') jump();
  else if (/^Digit[1-5]$/.test(code)) castSpell(+code[5] - 1);
}

// ---------- helpers ----------
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _t = new THREE.Vector3(), _u = new THREE.Vector3();
function forward(v) { return v.set(-Math.sin(pl.yaw) * Math.cos(pl.pitch), Math.sin(pl.pitch), -Math.cos(pl.yaw) * Math.cos(pl.pitch)); }
const eyeY = () => pl.pos.y + (pl.swim ? 0.9 : 1.65);
function eye(v) { return v.set(pl.pos.x, eyeY(), pl.pos.z); }
function roll(r) { return rr(r[0], r[1]); }
function critRoll(base) { const c = Math.random() * 100 < S.crit; return { amt: base * (c ? S.critMult : 1), crit: c }; }
function gainCombat(dmg, kind) {
  if (kind === 'melee') addXp('melee', dmg * 2);
  else addXp('sorcery', dmg * 2);
  addXp('vitality', dmg * 0.66);
  if (S.leech > 0 && kind === 'melee') pl.life = Math.min(S.maxLife, pl.life + dmg * S.leech);
  pl.combatT = 6;
}
function enemiesInCone(range, cosMax, maxN = 99) {
  const list = [];
  const fx_ = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw);
  for (const e of G.enemies) {
    if (e.dead || !e.g.visible) continue;
    const dx = e.pos.x - pl.pos.x, dz = e.pos.z - pl.pos.z, d = Math.hypot(dx, dz);
    const rr_ = range + e.def.r * e.sizeMul;
    if (d > rr_ || Math.abs(e.pos.y + e.def.h * 0.5 - (pl.pos.y + 1)) > 2.5 + e.def.h * 0.5) continue;
    const c = d < 0.01 ? 1 : (dx * fx_ + dz * fz) / d;
    if (c < cosMax && d > e.def.r * e.sizeMul + 0.6) continue;
    list.push({ e, d });
  }
  return list.sort((a, b) => a.d - b.d).slice(0, maxN).map(o => o.e);
}

// ---------- melee ----------
function tryMelee(power = false) {
  if (pl.swing || pl.dead) return;
  if (pl.action) cancelAction();
  if (power) {
    if (pl.stam < 25) { sfx('deny'); emit('msg', 'Not enough stamina.', 'warn'); return; }
    pl.stam -= 25; pl.stamDelay = 1;
  }
  const dur = Math.max(0.32, 1 / S.aps) * (power ? 1.5 : 1);
  pl.swing = { t: 0, dur, power, hit: false, dir: pl.swingDir };
  pl.swingDir *= -1;
  sfx(power ? 'heavy' : 'swing');
}
function meleeHit(power) {
  const targets = enemiesInCone(power ? 3.4 : 2.9, power ? 0.3 : 0.5, power ? 99 : 3);
  let any = false;
  for (const e of targets) {
    const { amt, crit } = critRoll(roll(S.wdmg) * S.meleeMult * (power ? 2.3 : 1));
    const kx = e.pos.x - pl.pos.x, kz = e.pos.z - pl.pos.z, kd = Math.hypot(kx, kz) || 1;
    const dealt = damageEnemy(e, amt, { crit, knock: { x: kx / kd * (power ? 9 : 3), z: kz / kd * (power ? 9 : 3) } });
    gainCombat(dealt, 'melee');
    any = true;
    if (S.uniq.thornwhisper) {
      let n = 0;
      for (const o of G.enemies) if (o !== e && !o.dead && n < 2 && o.pos.distanceTo(e.pos) < 7) { n++; fx.arc(_t.set(e.pos.x, e.pos.y + 1, e.pos.z), _u.set(o.pos.x, o.pos.y + 1, o.pos.z)); gainCombat(damageEnemy(o, amt * 0.4, { spell: true }), 'melee'); }
    }
    if (S.uniq.ashbringer) {
      fx.burst(e.pos.x, e.pos.y + 0.4, e.pos.z, 30, [4, 1.4, 0.25], { speed: 4, size: 0.3, flat: true });
      for (const o of G.enemies) if (o !== e && !o.dead && o.pos.distanceTo(e.pos) < 3) gainCombat(damageEnemy(o, amt * 0.5, { spell: true }), 'melee');
    }
    if (crit) sfx('crit'); else sfx('hit');
  }
  if (any) { G.shake = Math.max(G.shake, power ? 0.35 : 0.12); G.hitstop = power ? 0.07 : 0.035; }
  else {
    // strike scenery
    eye(_t); forward(_f);
    const p = _t.addScaledVector(_f, 2.2);
    if (p.y < groundAt(p.x, p.z) + 0.3) { fx.dust(p.x, groundAt(p.x, p.z) + 0.1, p.z, 6); sfx('hit'); }
  }
}

// ---------- spells ----------
function payCost(sp) {
  if (pl.cds[sp.id] > 0) return false;
  if (sp.req && lvl('sorcery') < sp.req) { sfx('deny'); emit('msg', `${sp.name} needs Sorcery level ${sp.req}.`, 'warn'); return false; }
  if (sp.res === 'mana' ? pl.mana < costOf(sp) : pl.stam < sp.cost) { sfx('deny'); emit('msg', sp.res === 'mana' ? 'Not enough mana.' : 'Not enough stamina.', 'warn'); return false; }
  return true;
}
export const costOf = sp => sp.res === 'mana' ? Math.round(sp.cost * (1 - (S.mcost || 0))) : sp.cost;
export const cdOf = sp => sp.cd * (1 - (S.cdr || 0));
function spend(sp) {
  if (sp.res === 'mana') pl.mana -= costOf(sp); else { pl.stam -= sp.cost; pl.stamDelay = 1; }
  pl.cds[sp.id] = cdOf(sp); pl.cast = 0.28; pl.combatT = 6;
  if (pl.action) cancelAction();
}
function handPos(v) {
  eye(v); forward(_f);
  _r.set(Math.cos(pl.yaw), 0, -Math.sin(pl.yaw));
  return v.addScaledVector(_f, 0.7).addScaledVector(_r, -0.3).add(_u.set(0, -0.22, 0));
}
function aimPoint(v) {
  if (pl.target && !pl.target.dead) return v.set(pl.target.pos.x, pl.target.pos.y + pl.target.def.h * pl.target.sizeMul * 0.55, pl.target.pos.z);
  eye(v); forward(_f); return v.addScaledVector(_f, 45);
}
const spellDmg = (a, b) => (rr(a, b) + rr(S.spellFlat[0], S.spellFlat[1])) * S.spellMult;
function castSpell(i) {
  const sp = SPELLS[i]; if (!sp || pl.dead || !payCost(sp)) return;
  if (sp.id === 'firebolt') {
    spend(sp);
    const from = handPos(new THREE.Vector3());
    const dir = aimPoint(new THREE.Vector3()).sub(from).normalize();
    const ember = !!S.uniq.emberheart;
    fx.shoot({ pos: from, dir, speed: 38, owner: 'player', col: [6, 2.2, 0.5], size: 0.16, trail: [3.5, 1.2, 0.25], light: 0xff7a2a, lightI: 14, radius: 0.4, life: 2,
      onHit: (hit, p) => {
        fx.burst(p.x, p.y, p.z, ember ? 50 : 26, [4, 1.5, 0.3], { speed: ember ? 7 : 4.5, size: 0.22, life: 0.5 });
        fx.flash(0xff7020, ember ? 30 : 16, 10, p.x, p.y, p.z, 0.25);
        sfx(ember ? 'boom' : 'hit');
        if (hit && hit !== pl) { const { amt, crit } = critRoll(spellDmg(9, 15) * (1 + (S.fire || 0))); gainCombat(damageEnemy(hit, amt, { crit, spell: true }), 'spell'); }
        if (ember) for (const o of G.enemies) if (o !== hit && !o.dead && Math.hypot(o.pos.x - p.x, o.pos.z - p.z) < 3.2) gainCombat(damageEnemy(o, spellDmg(9, 15) * 0.6 * (1 + (S.fire || 0)), { spell: true }), 'spell');
      } });
    sfx('fire');
  } else if (sp.id === 'nova') {
    spend(sp);
    const y = pl.pos.y;
    fx.ring(pl.pos.x, y + 0.1, pl.pos.z, 0.5, 8.5, 0.55, [0.7, 1.8, 3.5]);
    fx.ring(pl.pos.x, y + 0.6, pl.pos.z, 0.5, 7, 0.45, [0.5, 1.2, 2.6]);
    for (let k = 0; k < 90; k++) { const a = k / 90 * 6.283; fx.add(pl.pos.x, y + 0.5 + rr(0, 0.8), pl.pos.z, Math.cos(a) * rr(9, 14), rr(-0.5, 1), Math.sin(a) * rr(9, 14), 0.55, 0.25, 0.05, 1.2, 2.4, 4, 1, 0, 2.5); }
    fx.flash(0x7fc8ff, 30, 16, pl.pos.x, y + 1.5, pl.pos.z, 0.4);
    sfx('frost');
    for (const e of G.enemies) if (!e.dead && e.pos.distanceTo(pl.pos) < 8.5 + e.def.r) { const { amt, crit } = critRoll(spellDmg(8, 14) * (1 + (S.frost || 0))); gainCombat(damageEnemy(e, amt, { crit, spell: true, slow: 3.5 }), 'spell'); }
  } else if (sp.id === 'slam') {
    spend(sp);
    pl.swing = { t: 0, dur: 0.6, power: true, slam: true, hit: false, dir: 1 };
    sfx('heavy');
  } else if (sp.id === 'mend') {
    if (pl.life >= S.maxLife) { sfx('deny'); emit('msg', 'You are already at full health.', 'warn'); return; }
    spend(sp);
    pl.hot.push({ t: 3, per: S.maxLife * 0.4 * (1 + (S.heal || 0)) / 3, fx: true });
    fx.ring(pl.pos.x, pl.pos.y + 0.1, pl.pos.z, 1.5, 0.3, 0.8, [1.6, 2.4, 0.8]);
    sfx('heal');
  } else if (sp.id === 'storm') {
    const first = pl.target && !pl.target.dead ? pl.target : enemiesInCone(26, 0.9, 1)[0];
    if (!first) { sfx('deny'); emit('msg', 'No target in sight.', 'warn'); return; }
    spend(sp);
    const hitSet = new Set([first]);
    let prev = handPos(new THREE.Vector3()), cur = first;
    const n = 4 + (S.uniq.stormcoil ? 3 : 0);
    for (let k = 0; k < n && cur; k++) {
      const to = new THREE.Vector3(cur.pos.x, cur.pos.y + cur.def.h * cur.sizeMul * 0.55, cur.pos.z);
      fx.arc(prev, to);
      fx.burst(to.x, to.y, to.z, 10, [1.6, 2.2, 5], { speed: 5, size: 0.1, life: 0.3 });
      const { amt, crit } = critRoll(spellDmg(11, 18) * (1 - k * 0.1) * (1 + (S.shock || 0)));
      gainCombat(damageEnemy(cur, amt, { crit, spell: true }), 'spell');
      prev = to;
      let best = null, bd = 9;
      for (const o of G.enemies) if (!o.dead && !hitSet.has(o)) { const d = o.pos.distanceTo(cur.pos); if (d < bd) { bd = d; best = o; } }
      cur = best; if (best) hitSet.add(best);
    }
    fx.flash(0x7aa8ff, 26, 14, first.pos.x, first.pos.y + 1.5, first.pos.z, 0.2);
    sfx('zap');
  }
}
function doSlam() {
  forward(_f); _f.y = 0; _f.normalize();
  const cx = pl.pos.x + _f.x * 3, cz = pl.pos.z + _f.z * 3;
  for (let k = 1; k <= 6; k++) {
    const x = pl.pos.x + _f.x * k * 1.2, z = pl.pos.z + _f.z * k * 1.2, y = groundAt(x, z);
    setTimeout(() => { fx.dust(x, y + 0.2, z, 8, [0.5, 0.45, 0.38]); fx.chips(x, y + 0.2, z, [0.4, 0.36, 0.3]); }, k * 30);
  }
  fx.ring(cx, groundAt(cx, cz) + 0.05, cz, 0.5, 5, 0.5, [2.4, 1.6, 0.8]);
  sfx('slam'); G.shake = Math.max(G.shake, 0.6);
  for (const e of enemiesInCone(7, 0.35)) {
    const { amt, crit } = critRoll(roll(S.wdmg) * S.meleeMult * 1.7 * (1 + (S.slam || 0)));
    const kx = e.pos.x - pl.pos.x, kz = e.pos.z - pl.pos.z, kd = Math.hypot(kx, kz) || 1;
    gainCombat(damageEnemy(e, amt, { crit, knock: { x: kx / kd * 12, z: kz / kd * 12 } }), 'melee');
  }
}

// ---------- potions & healing ----------
function drinkPotion(kind) {
  if (pl.potCd > 0) return;
  if (P.pots[kind] <= 0) { sfx('deny'); emit('msg', `No ${kind === 'hp' ? 'Healing' : 'Mana'} Draughts left. Odo sells them.`, 'warn'); return; }
  if (kind === 'hp' && pl.life >= S.maxLife) { sfx('deny'); return; }
  if (kind === 'mp' && pl.mana >= S.maxMana) { sfx('deny'); return; }
  P.pots[kind]--; pl.potCd = 1.5;
  const pm = 1 + (S.potion || 0);
  pl.hot.push(kind === 'hp' ? { t: 2.5, per: S.maxLife * 0.55 * pm / 2.5, fx: true } : { t: 2.5, mana: S.maxMana * 0.6 * pm / 2.5 });
  sfx('heal'); emit('inv');
}
pl.healPct = k => { pl.life = Math.min(S.maxLife, pl.life + S.maxLife * k); };

// ---------- taking damage ----------
pl.takeDamage = (raw, src, spell = false) => {
  if (pl.dead || G.paused) return 0;
  if (S.evade > 0 && src && Math.random() < S.evade) { fx.floatText('Evaded', pl.pos.x, pl.pos.y + 1.8, pl.pos.z, 'mat', 0.8); sfx('swing'); return 0; }
  if (S.thorns > 0 && !spell && src && src.hp > 0 && !src.dead) damageEnemy(src, S.thorns, {});
  const elvl = src && src.lvl ? src.lvl : 1;
  let d = raw * (spell ? 1 - S.armor / (S.armor + 160 + 25 * elvl) * 0.5 : 1 - S.armor / (S.armor + 45 + 15 * elvl));
  d *= 1 - S.dr;
  if (pl.oathT > 0) d *= 0.7;
  if (S.uniq.wardenoath) pl.oathT = 2;
  d = Math.max(1, Math.round(d));
  pl.life -= d; pl.hurtT = 0.5; pl.combatT = 6;
  addXp('defence', d * 2.2);
  addXp('vitality', d * 0.4);
  G.shake = Math.max(G.shake, Math.min(0.5, d / S.maxLife * 2));
  sfx('hurt');
  emit('hurt', d, src);
  if (pl.action) cancelAction();
  if (pl.life <= 0) die();
  return d;
};
function die() {
  pl.life = 0; pl.dead = true; pl.swing = null; pl.action = null;
  sfx('death');
  emit('death');
}
on('kill', e => {
  if (pl.dead || (e.def && e.def.passive)) return;
  if (S.lok) pl.life = Math.min(S.maxLife, pl.life + S.lok);
  if (S.mok) pl.mana = Math.min(S.maxMana, pl.mana + S.mok);
});
export function respawn() {
  const lost = Math.floor(P.gold * 0.1);
  P.gold -= lost;
  pl.dead = false; pl.life = S.maxLife; pl.mana = S.maxMana; pl.stam = S.maxStam; pl.hot = [];
  pl.pos.set(2, 0, 12); pl.pos.y = groundAt(2, 12); pl.vel.set(0, 0, 0); pl.yaw = 0.165; pl.pitch = 0;
  for (const e of G.enemies) if (!e.dead && e.state !== 'idle' && e.state !== 'wander') e.state = 'return';
  emit('msg', lost ? `You wake in Hearthmere, ${lost} gold lighter.` : 'You wake in Hearthmere.', 'warn');
}

// ---------- movement ----------
function jump() {
  if (!pl.onGround && !pl.swim) return;
  if (pl.stam < 8) return;
  pl.stam -= 8; pl.stamDelay = 0.6;
  pl.vel.y = pl.swim ? 5 : 7.6; pl.onGround = false;
  sfx('jump');
}
function updateMovement(dt) {
  let ix = 0, iz = 0;
  if (keys.KeyW || keys.ArrowUp) iz -= 1;
  if (keys.KeyS || keys.ArrowDown) iz += 1;
  if (keys.KeyA || keys.ArrowLeft) ix -= 1;
  if (keys.KeyD || keys.ArrowRight) ix += 1;
  const moving = (ix || iz) && !pl.dead;
  const il = Math.hypot(ix, iz) || 1; ix /= il; iz /= il;
  const sprint = moving && (keys.ShiftLeft || keys.ShiftRight) && iz < 0 && pl.stam > 1 && !pl.swim;
  if (sprint && !S.uniq.galeborn) { pl.stam -= 15 * dt; pl.stamDelay = 0.8; }
  let speed = (sprint ? 8.6 : 5.3) * S.ms * (iz > 0 ? 0.75 : 1) * (pl.swim ? 0.55 : 1) * (pl.swing && pl.swing.power ? 0.4 : 1);
  if (pl.action) speed *= 0;
  const s = Math.sin(pl.yaw), c = Math.cos(pl.yaw);
  const wx = (ix * c + iz * s) * speed, wz = (-ix * s + iz * c) * speed;
  const acc = pl.onGround || pl.swim ? 14 : 3;
  pl.vel.x += (wx - pl.vel.x) * Math.min(1, acc * dt);
  pl.vel.z += (wz - pl.vel.z) * Math.min(1, acc * dt);
  pl.vel.y -= (pl.swim ? 8 : 22) * dt;
  pl.pos.x += pl.vel.x * dt; pl.pos.z += pl.vel.z * dt; pl.pos.y += pl.vel.y * dt;
  collide(pl.pos, 0.42, pl.pos.y);
  let g = groundAt(pl.pos.x, pl.pos.z, pl.pos.y);
  const swimFloor = WATER - 1.35;
  pl.swim = g < swimFloor;
  if (pl.swim) g = swimFloor;
  if (pl.pos.y <= g || (pl.onGround && pl.vel.y <= 0 && pl.pos.y - g < 0.5)) {
    if (!pl.onGround && pl.vel.y < -9) { sfx('step'); G.shake = Math.max(G.shake, 0.12); }
    pl.pos.y = g; pl.vel.y = Math.max(0, pl.vel.y); if (pl.swim) pl.vel.y = 0; pl.onGround = true;
  } else pl.onGround = false;
  // head bob & steps
  const hs = Math.hypot(pl.vel.x, pl.vel.z);
  if (pl.onGround && hs > 0.5) {
    pl.bobT += dt * hs * 1.15;
    const st = Math.floor(pl.bobT / Math.PI);
    if (st !== pl.lastStep) { pl.lastStep = st; sfx(pl.swim || g < WATER + 0.1 ? 'splash' : 'step'); }
  }
  // stamina regen
  pl.stamDelay -= dt;
  if (pl.stamDelay <= 0) pl.stam = Math.min(S.maxStam, pl.stam + 26 * (1 + (S.sregen || 0)) * dt);
  pl.stam = Math.max(0, pl.stam);
  pl.sprinting = sprint;
  return { hs, sprint };
}

// ---------- gathering & interaction ----------
function cancelAction() { if (pl.action) emit('msg', 'You stop.', ''); pl.action = null; }
function findFocus() {
  eye(_t); forward(_f);
  const fx2 = -Math.sin(pl.yaw), fz = -Math.cos(pl.yaw);
  let best = null, bs = 1e9;
  const consider = (kind, ref, x, y, z, range, minDot, label) => {
    const dx = x - pl.pos.x, dz = z - pl.pos.z, d = Math.hypot(dx, dz);
    if (d > range || Math.abs(y - pl.pos.y) > 3) return;
    const dot = d < 0.6 ? 1 : (dx * fx2 + dz * fz) / d;
    if (dot < minDot) return;
    const sc = d * (2 - dot);
    if (sc < bs) { bs = sc; best = { kind, ref, label }; }
  };
  for (const o of ground) if ((o.type === 'item' || o.type === 'pot') && o.vy === 0) consider('loot', o, o.x, o.y, o.z, 2.8, 0.1, o.type === 'item' ? `Take ${o.item.name}` : 'Take draught');
  for (const n of G.npcs) if (!n.hidden) consider('npc', n, n.x, n.y, n.z, 3.6, 0.4, `Talk to ${n.name}`);
  for (const s of G.spots) {
    if (Math.abs(s.x - pl.pos.x) > 8 || Math.abs(s.z - pl.pos.z) > 8 || (s.on && !s.on())) continue;
    consider('spot', s, s.x, s.y, s.z, s.range || 3, s.dot ?? 0.3, typeof s.label === 'function' ? s.label() : s.label);
  }
  for (const c of chests) if (!c.open) consider('chest', c, c.x, c.y, c.z, 2.8, 0.4, 'Open chest');
  if (W.forge) consider('forge', W.forge, W.forge.x, W.forge.y, W.forge.z, 3.4, 0.3, 'Use the forge');
  for (const c of nearColliders(pl.pos.x, pl.pos.z)) if (c.tree && c.tree.alive) { const t = c.tree, T = TREE_T[t.type]; consider('tree', t, t.x, t.y, t.z, 2.4 + t.s * 0.5, 0.55, lvl('woodcutting') >= T.req ? `Chop ${T.name}` : `${T.name} (Woodcutting ${T.req})`); }
  for (const o of ores) if (o.alive) { const T = ORE_T[o.type]; consider('ore', o, o.x, o.y, o.z, 3.1, 0.5, lvl('mining') >= T.req ? `Mine ${T.name}` : `${T.name} (Mining ${T.req})`); }
  return best;
}
function interact() {
  const f = pl.focus; if (!f) return;
  if (f.kind === 'loot') pickup(f.ref);
  else if (f.kind === 'npc') emit('talk', f.ref.id);
  else if (f.kind === 'spot') f.ref.use();
  else if (f.kind === 'forge') emit('talk', 'smith');
  else if (f.kind === 'chest') openChest(f.ref);
  else if (f.kind === 'tree' || f.kind === 'ore') {
    const T = f.kind === 'tree' ? TREE_T[f.ref.type] : ORE_T[f.ref.type];
    const sk = f.kind === 'tree' ? 'woodcutting' : 'mining';
    if (lvl(sk) < T.req) { sfx('deny'); emit('msg', `You need ${sk === 'woodcutting' ? 'Woodcutting' : 'Mining'} level ${T.req}.`, 'warn'); return; }
    if (f.kind === 'tree' && !f.ref.hp) f.ref.hp = ri(TREE_T[f.ref.type].logs[0], TREE_T[f.ref.type].logs[1]);
    pl.action = { kind: f.kind, ref: f.ref, t: 0, next: 0.5, x: pl.pos.x, z: pl.pos.z };
    emit('msg', f.kind === 'tree' ? 'You swing at the tree.' : 'You swing your pick at the rock.', '');
  }
}
function openChest(c) {
  c.open = true; c.openT = 0; c.respawn = 360;
  sfx('chest');
  const n = c.tier + ri(0, 1);
  const lv = c.tier === 3 ? 10 : c.tier === 2 ? 7 : 3;
  after(0.4, () => {
    for (let i = 0; i < n; i++) dropItem(makeItem(lv + ri(0, 2), rollRarity(c.tier)), c.x, c.z);
    dropGold(ri(10, 30) * c.tier, c.x, c.z);
    fx.burst(c.x, c.y + 0.8, c.z, 30, [3, 2.4, 0.8], { speed: 3, size: 0.12, up: 2 });
  });
}
function updateAction(dt) {
  const a = pl.action; if (!a) return;
  if (a.custom) { if (Math.hypot(pl.pos.x - a.x, pl.pos.z - a.z) > 0.6) { pl.action = null; return; } a.custom(dt, a); return; }
  if (Math.hypot(pl.pos.x - a.x, pl.pos.z - a.z) > 0.6 || !a.ref.alive) { pl.action = null; return; }
  a.t += dt; a.next -= dt;
  if (a.strike != null) { a.strike -= dt; if (a.strike <= 0) { a.strike = null; gatherStrike(a); } }
  if (a.next > 0) return;
  a.next = 1.15; a.strike = 0.2;
  pl.swing = { t: 0, dur: 0.45, power: false, hit: true, dir: 1, tool: true };
}
function gatherStrike(a) {
  const isTree = a.kind === 'tree';
  const T = isTree ? TREE_T[a.ref.type] : ORE_T[a.ref.type];
  const sk = isTree ? 'woodcutting' : 'mining';
  {
    const px = isTree ? a.ref.x : a.ref.x, pz = a.ref.z, py = a.ref.y + (isTree ? 1.2 : 0.8);
    sfx(isTree ? 'chop' : 'mine');
    if (isTree) fx.chips(px, py, pz, [0.55, 0.4, 0.25]); else { fx.chips(px, py, pz, [0.5, 0.48, 0.45]); fx.sparks(px, py, pz); }
    const chance = clamp(0.38 + (lvl(sk) - T.req) * 0.025, 0.3, 0.92);
    if (Math.random() > chance) return;
    if (isTree) {
      const n = a.ref.type === 'iron' ? 2 : 1;
      P.mats.logs += n; addXp('woodcutting', T.xp); emit('gather', 'logs', n);
      fx.floatText(`+${n} log${n > 1 ? 's' : ''}`, pl.pos.x, eyeY() - 0.3, pl.pos.z, 'mat');
      a.ref.hp--;
      if (a.ref.hp <= 0) { setTree(a.ref, false); a.ref.respawn = rr(40, 70); sfx('timber'); fx.dust(a.ref.x, a.ref.y + 0.5, a.ref.z, 20, [0.4, 0.5, 0.25]); pl.action = null; emit('msg', 'The tree falls.', ''); }
    } else {
      P.mats[T.mat]++; addXp('mining', T.xp); emit('gather', 'ore', 1);
      fx.floatText(`+1 ${a.ref.type === 'star' ? 'starsilver' : a.ref.type}`, pl.pos.x, eyeY() - 0.3, pl.pos.z, 'mat');
      if (Math.random() < 0.45) { setOre(a.ref, false); a.ref.respawn = ORE_T[a.ref.type].respawn; pl.action = null; emit('msg', 'The vein is exhausted.', ''); }
    }
    emit('inv');
  }
}
function updateResources(dt) {
  for (const t of trees) if (!t.alive) { t.respawn -= dt; if (t.respawn <= 0 && Math.hypot(t.x - pl.pos.x, t.z - pl.pos.z) > 6) { t.hp = 0; setTree(t, true); } }
  for (const o of ores) if (!o.alive) { o.respawn -= dt; if (o.respawn <= 0) setOre(o, true); }
  for (const c of chests) {
    if (c.open) {
      c.openT += dt; c.lid.rotation.x = -Math.min(1, c.openT * 2.2) * 1.7;
      c.respawn -= dt;
      if (c.respawn <= 0 && Math.hypot(c.x - pl.pos.x, c.z - pl.pos.z) > 25) { c.open = false; c.lid.rotation.x = 0; }
    }
  }
}

// ---------- targeting ----------
function findTarget() {
  eye(_t); forward(_f);
  let best = null, bt = 1e9;
  for (const e of G.enemies) {
    if (e.dead || !e.g.visible) continue;
    _u.set(e.pos.x, e.pos.y + e.def.h * e.sizeMul * 0.55, e.pos.z).sub(_t);
    const t = _u.dot(_f);
    if (t < 0.5 || t > 45) continue;
    const perp = Math.sqrt(Math.max(0, _u.lengthSq() - t * t));
    if (perp < e.def.r * e.sizeMul + 0.35 + t * 0.012 && t < bt) { bt = t; best = e; }
  }
  return best;
}

// ---------- per-frame ----------
const ease = t => t * t * (3 - 2 * t);
export function updatePlayer(dt) {
  if (G.hitstop > 0) { G.hitstop -= dt; dt *= 0.15; }
  for (const k in pl.cds) pl.cds[k] -= dt;
  pl.potCd -= dt; pl.hurtT -= dt; pl.oathT -= dt; pl.combatT -= dt;
  const { hs, sprint } = updateMovement(dt);
  if (!pl.dead) {
    pl.life = Math.min(S.maxLife, pl.life + S.regen * dt * (pl.combatT > 0 ? 1 : 2.5));
    pl.mana = Math.min(S.maxMana, pl.mana + S.mregen * dt);
    for (let i = pl.hot.length - 1; i >= 0; i--) {
      const h = pl.hot[i]; const k = Math.min(dt, h.t); h.t -= dt;
      if (h.per) pl.life = Math.min(S.maxLife, pl.life + h.per * k);
      if (h.mana) pl.mana = Math.min(S.maxMana, pl.mana + h.mana * k);
      if (h.fx && Math.random() < 0.5) fx.heal(pl.pos.x, pl.pos.y + 1, pl.pos.z);
      if (h.t <= 0) pl.hot.splice(i, 1);
    }
    if (pl.mouseDown && !pl.swing && !G.ui) tryMelee();
    if (pl.rmb && !G.ui) castSpell(0);
  }
  // swing
  if (pl.swing) {
    const s = pl.swing;
    s.t += dt;
    const k = s.t / s.dur;
    if (!s.hit && k >= (s.power ? 0.5 : 0.42)) { s.hit = true; if (s.slam) doSlam(); else meleeHit(s.power); }
    if (k >= 1) pl.swing = null;
  }
  updateAction(dt);
  updateResources(dt);
  // focus & target
  pl.focus = pl.dead ? null : findFocus();
  pl.focusLoot = pl.focus && pl.focus.kind === 'loot' ? pl.focus.ref : null;
  pl.target = findTarget();
  // camera
  const bob = pl.onGround && hs > 0.5 ? Math.sin(pl.bobT * 2) * 0.05 * Math.min(1, hs / 5) : 0;
  const sh = G.shake;
  G.shake = Math.max(0, G.shake - dt * 1.8);
  cam.position.set(pl.pos.x + rr(-1, 1) * sh * 0.08, eyeY() + bob + rr(-1, 1) * sh * 0.08 - (pl.dead ? 1.2 : 0), pl.pos.z);
  cam.rotation.set(pl.pitch + (pl.dead ? 0.4 : 0), pl.yaw, pl.dead ? 0.5 : Math.sin(pl.bobT) * 0.004 * Math.min(1, hs / 5), 'YXZ');
  const fov = G.settings.fov + (sprint ? 6 : 0);
  if (Math.abs(cam.fov - fov) > 0.05) { cam.fov = lerp(cam.fov, fov, Math.min(1, dt * 6)); cam.updateProjectionMatrix(); }
  updateViewmodel(dt, hs, bob);
}
function updateViewmodel(dt, hs, bob) {
  vm.visible = !pl.dead;
  pl.lookX *= Math.max(0, 1 - dt * 10); pl.lookY *= Math.max(0, 1 - dt * 10);
  vm.position.set(-pl.lookX * 0.6 + Math.cos(pl.bobT) * 0.012 * Math.min(1, hs / 5), pl.lookY * 0.4 + bob * 0.4 - (pl.sprinting ? 0.05 : 0), 0);
  vm.rotation.set(0, -pl.lookX * 0.8, 0);
  // right arm
  let rx = 0, ry = 0, rz = 0, px = 0.3, py = -0.34, pz = -0.56;
  if (pl.sprinting && !pl.swing) { rx = -0.35; rz = 0.3; py -= 0.06; }
  const s = pl.swing;
  if (s) {
    const k = clamp(s.t / s.dur, 0, 1), d = s.dir;
    if (s.power) {
      if (k < 0.4) { const a = ease(k / 0.4); rx = 1.1 * a; py += 0.18 * a; px -= 0.05 * a; pz += 0.08 * a; }
      else if (k < 0.6) { const a = ease((k - 0.4) / 0.2); rx = lerp(1.1, -1.5, a); py += lerp(0.18, -0.12, a); px -= lerp(0.05, 0.18, a); pz -= 0.15 * a; }
      else { const a = ease((k - 0.6) / 0.4); rx = lerp(-1.5, 0, a); py += lerp(-0.12, 0, a); px -= lerp(0.18, 0, a); pz -= lerp(0.15, 0, a); }
    } else {
      if (k < 0.3) { const a = ease(k / 0.3); rz = d * 0.9 * a; rx = 0.45 * a; px += d * 0.1 * a; py += 0.08 * a; }
      else if (k < 0.55) { const a = ease((k - 0.3) / 0.25); rz = lerp(d * 0.9, -d * 1.3, a); rx = lerp(0.45, -0.8, a); ry = -d * 0.5 * a; px += lerp(d * 0.1, -d * 0.3, a); py += lerp(0.08, -0.05, a); pz -= 0.12 * a; }
      else { const a = ease((k - 0.55) / 0.45); rz = lerp(-d * 1.3, 0, a); rx = lerp(-0.8, 0, a); ry = lerp(-d * 0.5, 0, a); px += lerp(-d * 0.3, 0, a); py += lerp(-0.05, 0, a); pz -= lerp(0.12, 0, a); }
    }
  }
  rArm.position.set(px, py, pz); rArm.rotation.set(rx, ry, rz);
  // left arm / spell hand
  pl.cast -= dt;
  const c = Math.max(0, pl.cast) / 0.28;
  lArm.position.set(-0.33 + c * 0.1, -0.5 + c * 0.22 - (pl.sprinting ? 0.08 : 0), -0.52 - c * 0.22);
  lArm.rotation.set(c * 0.5, -c * 0.3, 0);
  const pulse = 1 + Math.sin(G.t * 5) * 0.12 + c * 0.6;
  orb.scale.setScalar(pulse);
  orb.rotation.y += dt * 2;
}
export { pl as player };
