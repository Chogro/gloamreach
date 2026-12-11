// Loot: bases, rarities, affixes, legendaries, icons and tooltips
import { rr, ri, pick, clamp, esc } from './util.js';

export const RARITY = [
  { name: 'Common', color: '#d9d3c4' },
  { name: 'Magic', color: '#7d9bff' },
  { name: 'Rare', color: '#f3d250' },
  { name: 'Legendary', color: '#ff8c22' },
  { name: 'Set', color: '#4fd46b' },
];
export const SLOTS = ['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots', 'ring', 'amulet'];
export const SLOT_NAME = { weapon: 'Weapon', offhand: 'Off-hand', helm: 'Helm', chest: 'Body Armour', gloves: 'Gloves', boots: 'Boots', ring: 'Ring', amulet: 'Amulet' };

const BASES = {
  weapon: [
    { base: 'Shortsword', kind: 'sword', dmg: [4, 8], spd: 1.1, lvl: 1 },
    { base: 'Hatchet', kind: 'axe', dmg: [5, 10], spd: 1.0, lvl: 1 },
    { base: 'Cudgel', kind: 'mace', dmg: [6, 10], spd: 0.95, lvl: 1 },
    { base: 'Arming Sword', kind: 'sword', dmg: [7, 12], spd: 1.05, lvl: 5 },
    { base: 'Bearded Axe', kind: 'axe', dmg: [8, 15], spd: 0.92, lvl: 6 },
    { base: 'Flanged Mace', kind: 'mace', dmg: [10, 15], spd: 0.9, lvl: 7 },
    { base: 'Bastard Sword', kind: 'sword', dmg: [11, 18], spd: 1.0, lvl: 10 },
    { base: 'Reaver Axe', kind: 'axe', dmg: [13, 22], spd: 0.88, lvl: 12 },
    { base: 'Runed Blade', kind: 'sword', dmg: [15, 23], spd: 1.05, lvl: 15 },
  ],
  offhand: [
    { base: 'Ember Focus', kind: 'orb', spell: [2, 4], lvl: 1 },
    { base: 'Hollow Crystal', kind: 'orb', spell: [4, 7], lvl: 6 },
    { base: 'Star Prism', kind: 'orb', spell: [7, 11], lvl: 12 },
  ],
  helm: [{ base: 'Leather Cap', armor: 6, lvl: 1 }, { base: 'Iron Coif', armor: 14, lvl: 5 }, { base: 'Great Helm', armor: 26, lvl: 11 }],
  chest: [{ base: 'Padded Jerkin', armor: 12, lvl: 1 }, { base: 'Ring Mail', armor: 28, lvl: 5 }, { base: 'Plate Hauberk', armor: 50, lvl: 11 }],
  gloves: [{ base: 'Wraps', armor: 4, lvl: 1 }, { base: 'Chain Gloves', armor: 10, lvl: 5 }, { base: 'Gauntlets', armor: 18, lvl: 11 }],
  boots: [{ base: 'Sandals', armor: 4, lvl: 1 }, { base: 'Leather Boots', armor: 10, lvl: 5 }, { base: 'Greaves', armor: 18, lvl: 11 }],
  ring: [{ base: 'Iron Ring', lvl: 1 }, { base: 'Gold Ring', lvl: 6 }],
  amulet: [{ base: 'Bone Charm', lvl: 1 }, { base: 'Jade Amulet', lvl: 6 }],
};

const ARMOR_SLOTS = ['helm', 'chest', 'gloves', 'boots'];
export const AFFIX = {
  life: { t: v => `+${v} to maximum Life`, roll: il => ri(6, 12) + il * 3, slots: null },
  mana: { t: v => `+${v} to maximum Mana`, roll: il => ri(5, 10) + il * 2, slots: ['offhand', 'helm', 'ring', 'amulet', 'chest'] },
  armor: { t: v => `+${v} to Armour`, roll: il => ri(5, 12) + il * 3, slots: ARMOR_SLOTS },
  mdmg: { t: v => `+${v}% increased Melee Damage`, roll: il => ri(6, 12) + Math.floor(il * 0.8), slots: ['weapon', 'gloves', 'ring', 'amulet'] },
  sdmg: { t: v => `+${v}% increased Spell Damage`, roll: il => ri(7, 14) + Math.floor(il * 0.9), slots: ['offhand', 'helm', 'ring', 'amulet', 'weapon'] },
  flat: { t: v => `Adds ${v[0]} to ${v[1]} Physical Damage`, roll: il => { const a = ri(1, 3) + Math.floor(il * 0.5); return [a, a + ri(2, 4) + Math.floor(il * 0.5)]; }, slots: ['weapon', 'gloves', 'ring'] },
  crit: { t: v => `+${v}% Critical Strike Chance`, roll: il => ri(2, 5) + Math.floor(il / 6), slots: ['weapon', 'gloves', 'ring', 'amulet', 'helm'] },
  critm: { t: v => `+${v}% Critical Strike Damage`, roll: il => ri(10, 22) + il, slots: ['weapon', 'amulet', 'gloves'] },
  aspd: { t: v => `+${v}% increased Attack Speed`, roll: il => ri(4, 9) + Math.floor(il / 5), slots: ['weapon', 'gloves', 'ring'] },
  ms: { t: v => `+${v}% increased Movement Speed`, roll: il => ri(5, 10) + Math.floor(il / 6), slots: ['boots'] },
  regen: { t: v => `Regenerate ${v} Life per second`, roll: il => +(rr(0.6, 1.4) + il * 0.25).toFixed(1), slots: ['chest', 'helm', 'amulet', 'ring', 'boots'] },
  leech: { t: v => `${v}% of Damage Leeched as Life`, roll: il => +(rr(0.6, 1.4) + il * 0.04).toFixed(1), slots: ['weapon', 'gloves', 'ring', 'amulet'] },
  mregen: { t: v => `+${v}% increased Mana Regeneration`, roll: il => ri(12, 25) + il, slots: ['offhand', 'helm', 'ring', 'amulet'] },
  stam: { t: v => `+${v} to maximum Stamina`, roll: il => ri(8, 16) + il, slots: ['chest', 'boots', 'amulet'] },
  gold: { t: v => `+${v}% more Gold found`, roll: il => ri(8, 20), slots: ['ring', 'amulet', 'gloves'] },
  dr: { t: v => `${v}% reduced Damage Taken`, roll: il => ri(2, 4) + Math.floor(il / 10), slots: ['chest', 'helm'] },
};

export const LEGENDARY = {
  emberheart: { slot: 'offhand', base: 'Ember Focus', kind: 'orb', name: 'Emberheart', spell: [6, 10], fixed: { sdmg: 25 }, power: 'Firebolts explode, burning nearby enemies for 60% of their damage.', flavor: 'It still remembers the forge that birthed it.' },
  wardenoath: { slot: 'chest', base: 'Plate Hauberk', name: "Warden's Oath", armor: 60, fixed: { life: 60, dr: 8 }, power: 'Taking a hit grants 2 seconds of 30% reduced damage taken.', flavor: 'Sworn to guard a door no one should open.' },
  galeborn: { slot: 'boots', base: 'Leather Boots', name: 'Galeborn Treads', armor: 14, fixed: { ms: 20, stam: 30 }, power: 'Sprinting costs no Stamina.', flavor: 'The wind keeps no schedule.' },
  thornwhisper: { slot: 'ring', base: 'Gold Ring', name: 'Thornwhisper', fixed: { crit: 6 }, power: 'Melee hits arc lightning to 2 nearby enemies for 40% damage.', flavor: 'Listen closely and it hums.' },
  ashbringer: { slot: 'weapon', base: 'Runed Blade', kind: 'sword', name: 'Ashbringer', dmg: [18, 28], spd: 1.05, fixed: { mdmg: 30, leech: 2 }, power: 'Melee hits ignite the ground, dealing 50% extra damage around the target.', flavor: 'Forged from the Warden\'s own vigil-fire.' },
  stormcoil: { slot: 'amulet', base: 'Jade Amulet', name: 'Stormcoil', fixed: { sdmg: 20, mana: 40 }, power: 'Stormlash chains to 3 extra enemies.', flavor: 'Thunder, folded small.' },
};

const RARE_A = ['Gloom', 'Dread', 'Storm', 'Ash', 'Grave', 'Rune', 'Blood', 'Ember', 'Hollow', 'Wraith', 'Iron', 'Dusk', 'Bramble', 'Raven', 'Frost'];
const RARE_B = { weapon: ['Bite', 'Edge', 'Song', 'Fang', 'Cleaver', 'Thirst'], offhand: ['Eye', 'Heart', 'Lantern', 'Sphere'], helm: ['Crown', 'Visage', 'Dome', 'Cowl'], chest: ['Shell', 'Hide', 'Mantle', 'Carapace'], gloves: ['Grip', 'Clutch', 'Fist', 'Hold'], boots: ['Stride', 'Tread', 'Track', 'Pace'], ring: ['Loop', 'Coil', 'Circle', 'Band'], amulet: ['Charm', 'Locket', 'Talisman', 'Ward'] };
export const MAGIC_PRE = { life: 'Hale', mana: 'Azure', armor: 'Sturdy', mdmg: 'Cruel', sdmg: 'Arcane', flat: 'Jagged', crit: 'Keen', critm: 'Vicious', aspd: 'Swift', ms: 'Fleet', regen: 'Mending', leech: 'Leeching', mregen: 'Lucid', stam: 'Tireless', gold: 'Gilded', dr: 'Warded' };

let uid = Date.now() % 1e7;
// Item sets: wear 2 or 4 pieces of one set for its bonuses
export const SETS = {
  vigil: { name: "Lantern-Warden's Vigil", pieces: { helm: 'Vigil Helm', chest: 'Vigil Hauberk', gloves: 'Vigil Gauntlets', boots: 'Vigil Greaves' }, b2: { life: 60, armor: 50 }, b4: { mdmg: 25, dr: 10 } },
  seer: { name: 'Raiment of the Gloam Seer', pieces: { helm: 'Seer Cowl', chest: 'Seer Robe', offhand: 'Seer Lantern', amulet: 'Seer Pendant' }, b2: { sdmg: 25, mana: 40 }, b4: { sdmg: 35, mregen: 50, crit: 5 } },
  stalker: { name: "Duskstalker's Leathers", pieces: { chest: 'Duskstalker Jerkin', gloves: 'Duskstalker Grips', boots: 'Duskstalker Boots', ring: 'Duskstalker Band' }, b2: { ms: 10, aspd: 8 }, b4: { crit: 8, critm: 40, leech: 2 } },
};
export const bonusText = st => Object.entries(st).map(([k, v]) => AFFIX[k].t(v)).join(', ');
export function makeSetItem(ilvl, setId = null, slot = null) {
  setId = setId || pick(Object.keys(SETS));
  const S_ = SETS[setId];
  slot = slot && S_.pieces[slot] ? slot : pick(Object.keys(S_.pieces));
  const it = makeItem(ilvl, 0, slot);
  it.rarity = 4; it.set = setId; it.name = S_.pieces[slot];
  if (it.armor) it.armor = Math.round(it.armor * 1.25);
  const pool = Object.keys(AFFIX).filter(k => !AFFIX[k].slots || AFFIX[k].slots.includes(slot));
  it.affixes = [];
  for (let i = 0, n = ri(2, 3); i < n && pool.length; i++) { const k = pool.splice(Math.floor(Math.random() * pool.length), 1)[0]; it.affixes.push({ k, v: AFFIX[k].roll(it.ilvl + 2) }); }
  it.value = itemValue(it);
  return it;
}
export function rollRarity(bonus = 0) {
  const r = Math.random();
  if (r < 0.012 + bonus * 0.012) return 3;
  if (r < 0.11 + bonus * 0.05) return 2;
  if (r < 0.42 + bonus * 0.1) return 1;
  return 0;
}
export function makeItem(ilvl, rarity, slot = null) {
  ilvl = clamp(Math.round(ilvl), 1, 40);
  if (rarity === 3) {
    const pool = Object.keys(LEGENDARY).filter(k => !slot || LEGENDARY[k].slot === slot);
    if (pool.length) return makeLegendary(pick(pool), ilvl);
    rarity = 2;
  }
  slot = slot || pick(['weapon', 'weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots', 'ring', 'amulet']);
  const options = BASES[slot].filter(b => b.lvl <= ilvl + 1);
  const b = options.length > 2 ? pick(options.slice(-3)) : pick(options);
  const it = { id: ++uid, slot, base: b.base, kind: b.kind || slot, rarity, ilvl, affixes: [] };
  const sc = 1 + ilvl * 0.09;
  if (b.dmg) { it.dmg = [Math.round(b.dmg[0] * sc), Math.round(b.dmg[1] * sc)]; it.spd = b.spd; }
  if (b.spell) it.spell = [Math.round(b.spell[0] * sc), Math.round(b.spell[1] * sc)];
  if (b.armor) it.armor = Math.round(b.armor * (1 + ilvl * 0.12));
  const n = rarity === 0 ? 0 : rarity === 1 ? ri(1, 2) : ri(3, 5);
  const pool = Object.keys(AFFIX).filter(k => !AFFIX[k].slots || AFFIX[k].slots.includes(slot));
  for (let i = 0; i < n && pool.length; i++) {
    const k = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
    it.affixes.push({ k, v: AFFIX[k].roll(ilvl) });
  }
  if (rarity === 2) it.name = pick(RARE_A) + ' ' + pick(RARE_B[slot]);
  else if (rarity === 1) it.name = MAGIC_PRE[it.affixes[0].k] + ' ' + it.base;
  else it.name = it.base;
  it.value = itemValue(it);
  return it;
}
export function makeLegendary(key, ilvl) {
  const L = LEGENDARY[key];
  const sc = 1 + ilvl * 0.05;
  const it = { id: ++uid, slot: L.slot, base: L.base, kind: L.kind || L.slot, rarity: 3, ilvl, name: L.name, uniq: key, affixes: [] };
  if (L.dmg) { it.dmg = [Math.round(L.dmg[0] * sc), Math.round(L.dmg[1] * sc)]; it.spd = L.spd; }
  if (L.spell) it.spell = [Math.round(L.spell[0] * sc), Math.round(L.spell[1] * sc)];
  if (L.armor) it.armor = Math.round(L.armor * sc);
  for (const [k, v] of Object.entries(L.fixed)) it.affixes.push({ k, v });
  const pool = Object.keys(AFFIX).filter(k => !L.fixed[k] && (!AFFIX[k].slots || AFFIX[k].slots.includes(L.slot)));
  const k = pick(pool); it.affixes.push({ k, v: AFFIX[k].roll(ilvl) });
  it.value = itemValue(it);
  return it;
}
export function itemValue(it) { return Math.round((4 + it.ilvl * 2) * [1, 2.5, 5, 14, 10][it.rarity] + it.affixes.length * 3); }

// Sum an item's stats into an accumulator
export function addItemStats(acc, it) {
  if (it.armor) acc.armor += it.armor;
  for (const a of it.affixes) {
    if (a.k === 'flat') { acc.flat[0] += a.v[0]; acc.flat[1] += a.v[1]; }
    else acc[a.k] = (acc[a.k] || 0) + a.v;
  }
  if (it.spell) { acc.spellFlat[0] += it.spell[0]; acc.spellFlat[1] += it.spell[1]; }
  if (it.uniq) acc.uniq[it.uniq] = true;
}

// ---------- icons (inline SVG) ----------
const ICON = {
  sword: '<path d="M44 6 L56 8 L58 20 L26 52 L18 44 Z" fill="url(#m)" stroke="#000" stroke-width="1.5"/><path d="M14 38 L28 52 M10 46 L20 56" stroke="#7a5a30" stroke-width="6" stroke-linecap="round"/><path d="M12 36 L30 54" stroke="#c9a44a" stroke-width="4" stroke-linecap="round"/>',
  axe: '<path d="M18 56 L46 18" stroke="#6b4a2a" stroke-width="6" stroke-linecap="round"/><path d="M38 8 C54 8 60 22 56 34 L46 26 L40 18 Z" fill="url(#m)" stroke="#000" stroke-width="1.5"/>',
  mace: '<path d="M18 56 L40 26" stroke="#6b4a2a" stroke-width="6" stroke-linecap="round"/><circle cx="44" cy="20" r="12" fill="url(#m)" stroke="#000" stroke-width="1.5"/><path d="M44 4v8M44 28v8M28 20h8M52 20h8" stroke="#9aa" stroke-width="3"/>',
  orb: '<circle cx="32" cy="30" r="17" fill="url(#g)" stroke="#000" stroke-width="1.5"/><path d="M20 50 h24 l-4 8 h-16z" fill="#7a5a30"/><circle cx="26" cy="24" r="5" fill="#fff" opacity=".6"/>',
  helm: '<path d="M12 40 C12 16 52 16 52 40 L52 50 L40 50 L40 40 L24 40 L24 50 L12 50 Z" fill="url(#m)" stroke="#000" stroke-width="1.5"/><path d="M32 18 V40" stroke="#000" stroke-width="2" opacity=".4"/>',
  chest: '<path d="M18 10 L26 14 L38 14 L46 10 L56 20 L50 30 L48 56 L16 56 L14 30 L8 20 Z" fill="url(#m)" stroke="#000" stroke-width="1.5"/><path d="M32 16 V56" stroke="#000" opacity=".35" stroke-width="2"/>',
  gloves: '<path d="M20 58 L20 30 L16 22 L22 18 L26 26 L26 10 L32 10 L32 24 L34 8 L40 8 L40 26 L44 12 L50 14 L46 34 L46 58 Z" fill="url(#m)" stroke="#000" stroke-width="1.5"/>',
  boots: '<path d="M22 8 L40 8 L40 38 L56 46 L56 56 L18 56 L18 40 Z" fill="url(#m)" stroke="#000" stroke-width="1.5"/>',
  ring: '<circle cx="32" cy="36" r="15" fill="none" stroke="url(#m)" stroke-width="7"/><path d="M32 12 l7 8 -7 8 -7 -8z" fill="url(#g)" stroke="#000"/>',
  amulet: '<path d="M14 8 Q32 40 50 8" fill="none" stroke="#c9a44a" stroke-width="3"/><path d="M32 30 l11 12 -11 16 -11 -16z" fill="url(#g)" stroke="#000" stroke-width="1.5"/>',
};
const GEM = ['#cfd5dc', '#5d86ff', '#ffd23a', '#ff7a1a', '#4fd46b'];
export function itemIcon(it) {
  const k = it.kind && ICON[it.kind] ? it.kind : it.slot;
  const gem = it.uniq === 'emberheart' ? '#ff6a1a' : it.kind === 'orb' ? '#58c8ff' : GEM[it.rarity];
  const u = "i" + it.id + "_";
  return `<svg viewBox="0 0 64 64"><defs><linearGradient id="${u}m" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${it.rarity === 3 ? '#ffd9a0' : it.rarity === 4 ? '#d8ffd8' : '#e8ecf0'}"/><stop offset="1" stop-color="${it.rarity === 3 ? '#b8641a' : it.rarity === 4 ? '#2f7a3c' : '#6d747c'}"/></linearGradient><radialGradient id="${u}g"><stop offset="0" stop-color="#fff"/><stop offset=".45" stop-color="${gem}"/><stop offset="1" stop-color="#111"/></radialGradient></defs>${ICON[k].split('url(#m)').join(`url(#${u}m)`).split('url(#g)').join(`url(#${u}g)`)}</svg>`;
}

export function avgDmg(it) { return it.dmg ? (it.dmg[0] + it.dmg[1]) / 2 : 0; }
export function tooltip(it, cmp, eq = null) {
  const R = RARITY[it.rarity];
  let h = `<div class="tt-h" style="color:${R.color}">${esc(it.name)}</div><div class="tt-b">${it.rarity >= 2 ? esc(it.base) + ' · ' : ''}${R.name} ${SLOT_NAME[it.slot]}</div>`;
  h += '<div class="tt-s">';
  if (it.dmg) h += `<div>Damage <b>${it.dmg[0]}–${it.dmg[1]}</b></div><div>Attacks per second <b>${(1.6 * it.spd).toFixed(2)}</b></div>`;
  if (it.spell) h += `<div>Adds <b>${it.spell[0]}–${it.spell[1]}</b> spell damage</div>`;
  if (it.armor) h += `<div>Armour <b>${it.armor}</b></div>`;
  h += `<div class="tt-dim">Item level ${it.ilvl}</div></div>`;
  if (it.affixes.length) h += '<div class="tt-a">' + it.affixes.map(a => `<div>${esc(AFFIX[a.k].t(a.v))}</div>`).join('') + '</div>';
  if (it.uniq) { const L = LEGENDARY[it.uniq]; h += `<div class="tt-u">${esc(L.power)}</div><div class="tt-f">${esc(L.flavor)}</div>`; }
  if (it.set) {
    const S_ = SETS[it.set], have = eq ? Object.keys(S_.pieces).filter(s => eq[s] && eq[s].set === it.set).length : 0;
    h += `<div class="tt-set"><div class="sn">${esc(S_.name)} (${have}/4)</div>${Object.entries(S_.pieces).map(([s, n]) => `<div class="${eq && eq[s] && eq[s].set === it.set ? 'on' : ''}">${esc(n)}</div>`).join('')}
      <div class="${have >= 2 ? 'act' : ''}">(2) ${esc(bonusText(S_.b2))}</div><div class="${have >= 4 ? 'act' : ''}">(4) ${esc(bonusText(S_.b4))}</div></div>`;
  }
  if (cmp && cmp.length) h += '<div class="tt-c"><div class="tt-dim">If equipped</div>' + cmp.map(c => `<div class="${c.d > 0 ? 'up' : 'down'}">${c.d > 0 ? '▲' : '▼'} ${esc(c.label)} ${c.d > 0 ? '+' : ''}${c.fmt(c.d)}</div>`).join('') + '</div>';
  h += `<div class="tt-v">Sells for ${it.value} gold</div>`;
  return h;
}
