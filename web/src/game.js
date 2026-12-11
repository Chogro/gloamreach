// Character progression: skills, stats, passive tree, inventory, quests and saving
import { G, on, emit, ri, rr, pick, clamp } from './util.js';
import { makeItem, makeLegendary, makeSetItem, addItemStats, rollRarity, SLOTS, SETS } from './items.js';

export const SKILLS = [
  { id: 'melee', name: 'Melee', col: '#e0644a', desc: 'Raises melee damage. Trained by striking foes.' },
  { id: 'sorcery', name: 'Sorcery', col: '#6f98ff', desc: 'Raises spell damage, mana and regeneration. Trained by spell damage.' },
  { id: 'defence', name: 'Defence', col: '#9fb8cc', desc: 'Raises armour and reduces damage taken. Trained by taking hits.' },
  { id: 'vitality', name: 'Vitality', col: '#e2484c', desc: 'Raises maximum life and regeneration. Trained by all combat.' },
  { id: 'woodcutting', name: 'Woodcutting', col: '#7fbf55', desc: 'Chop trees for logs. Ironbark needs level 15.' },
  { id: 'mining', name: 'Mining', col: '#c8ad80', desc: 'Mine ore veins. Iron needs 15, Starsilver needs 30.' },
  { id: 'smithing', name: 'Smithing', col: '#e5a440', desc: 'Forge gear at the Hearthmere forge. Higher levels forge finer items.' },
  { id: 'fishing', name: 'Fishing', col: '#5ab4d8', desc: 'Fish the rippling spots of Stillwater Mere. The far shore holds bigger fish from level 20.' },
  { id: 'cooking', name: 'Cooking', col: '#e07a3a', desc: 'Cook fish and meat at the forge, campfires or the inn hearth. Higher levels burn less.' },
  { id: 'alchemy', name: 'Alchemy', col: '#9ad04a', desc: 'Pick herbs and brew draughts and elixirs at Wren\'s cauldron.' },
];
// Standing-stone blessings: one at a time, chosen at the Ninefold Stones
export const BLESS = {
  ox: { name: 'Stone of the Ox', desc: '+15% Melee Damage and +30 maximum Life', stats: { mdmg: 15, life: 30 } },
  owl: { name: 'Stone of the Owl', desc: '+15% Spell Damage and +25% Mana Regeneration', stats: { sdmg: 15, mregen: 25 } },
  hare: { name: 'Stone of the Hare', desc: '+8% Movement Speed, +4% Critical Strike Chance and +20 Stamina', stats: { ms: 8, crit: 4, stam: 20 } },
};
const XP = [0, 0];
{ let pts = 0; for (let l = 1; l < 100; l++) { pts += Math.floor(l + 300 * Math.pow(2, l / 7)); XP[l + 1] = Math.floor(pts / 4); } }
export const xpFor = L => XP[clamp(L, 1, 99)];
export function levelOf(xp) { let l = 1; while (l < 99 && xp >= XP[l + 1]) l++; return l; }
export const lvl = id => levelOf(P.xp[id] || 0);
export function combatLevel() { return Math.floor(0.25 * (lvl('defence') + lvl('vitality')) + 0.5 * Math.max(lvl('melee'), lvl('sorcery'))); }

// ---------- passive tree ----------
export const PT = [];
{
  const node = (x, y, name, stats, kind, theme) => { const n = { id: PT.length, x, y, name, stats, kind, theme, links: [] }; PT.push(n); return n; };
  const link = (a, b) => { a.links.push(b.id); b.links.push(a.id); };
  const start = node(0, 0, 'Wayfarer', {}, 'start', 'start');
  const T = {
    might: { a: -90, s: [{ n: 'Strength', s: { mdmg: 6 } }, { n: 'Celerity', s: { aspd: 4 } }], A: { n: "Butcher's Rhythm", s: { mdmg: 15, aspd: 6 } }, B: { n: 'Sundering Blows', s: { crit: 5, critm: 25 } }, K: { n: 'Blood Rage', s: { leech: 2.5, mdmg: 20, manaPct: -20 } } },
    arcana: { a: 30, s: [{ n: 'Intellect', s: { sdmg: 7 } }, { n: 'Focus', s: { mana: 12 } }], A: { n: 'Kindled Mind', s: { sdmg: 18, mana: 15 } }, B: { n: 'Deep Wells', s: { mana: 40, mregen: 30 } }, K: { n: 'Glass Conduit', s: { sdmg: 40, lifePct: -20 } } },
    fortitude: { a: 150, s: [{ n: 'Toughness', s: { life: 12 } }, { n: 'Plating', s: { armor: 15 } }], A: { n: 'Iron Hide', s: { armor: 60, lifePct: 10 } }, B: { n: 'Second Wind', s: { stam: 30, regen: 2 } }, K: { n: 'Unbroken', s: { dr: 10, ms: -8 } } },
  };
  const mids = {};
  for (const [theme, t] of Object.entries(T)) {
    const a = t.a * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
    const P1 = node(ux * 1.7, uy * 1.7, t.s[0].n, t.s[0].s, 'small', theme);
    const P2 = node(ux * 3.1, uy * 3.1, t.s[1].n, t.s[1].s, 'small', theme);
    const P3 = node(ux * 4.5, uy * 4.5, t.s[0].n, t.s[0].s, 'small', theme);
    const L1 = node(ux * 5.8 + vx * 1.5, uy * 5.8 + vy * 1.5, t.s[0].n, t.s[0].s, 'small', theme);
    const R1 = node(ux * 5.8 - vx * 1.5, uy * 5.8 - vy * 1.5, t.s[1].n, t.s[1].s, 'small', theme);
    const NA = node(ux * 7.1 + vx * 2.0, uy * 7.1 + vy * 2.0, t.A.n, t.A.s, 'notable', theme);
    const NB = node(ux * 7.1 - vx * 2.0, uy * 7.1 - vy * 2.0, t.B.n, t.B.s, 'notable', theme);
    const K = node(ux * 8.6, uy * 8.6, t.K.n, t.K.s, 'key', theme);
    link(start, P1); link(P1, P2); link(P2, P3); link(P3, L1); link(P3, R1); link(L1, NA); link(R1, NB); link(NA, K); link(NB, K);
    mids[theme] = P3;
  }
  const bridge = (x, y, t1, t2) => { const a = (T[t1].a + T[t2].a) / 2 * Math.PI / 180 + (t1 === 'fortitude' ? Math.PI : 0); const n = node(Math.cos(a) * 4.6, Math.sin(a) * 4.6, 'Balance', { life: 6, mana: 6 }, 'small', 'start'); link(n, mids[t1]); link(n, mids[t2]); };
  bridge(0, 0, 'might', 'arcana'); bridge(0, 0, 'arcana', 'fortitude'); bridge(0, 0, 'fortitude', 'might');

  // ----- the outer reaches (v1.2): a ring road joining all three paths, nine wheels and three crossroads -----
  const at = (deg, r) => [Math.cos(deg * Math.PI / 180) * r, Math.sin(deg * Math.PI / 180) * r];
  const O = {
    might: {
      ring: [['Strength', { mdmg: 5 }], ['Celerity', { aspd: 3 }], ['Strength', { mdmg: 5 }], ['Vigour', { stam: 8 }]],
      mid: { sm: [['Keen Edge', { crit: 1.5 }], ['Cruelty', { critm: 8 }]], N: ["Executioner's Mark", { crit: 5, critm: 30 }], K: ["Berserker's Pact", { mdmg: 30, aspd: 10, leech: 1, dr: -10 }] },
      plus: { sm: [['Bloodthirst', { leech: 0.4 }], ['Savagery', { mdmg: 4 }]], N: ['Crimson Feast', { leech: 1.5, lok: 6 }] },
      minus: { sm: [['Quake', { slam: 8 }], ['Endurance', { sregen: 10 }]], N: ["Mountain's Fury", { slam: 30, sregen: 25, stam: 15 }] },
    },
    arcana: {
      ring: [['Intellect', { sdmg: 5 }], ['Focus', { mana: 10 }], ['Intellect', { sdmg: 5 }], ['Clarity', { mregen: 8 }]],
      mid: { sm: [['Static', { shock: 8 }], ['Quickening', { cdr: 1.5 }]], N: ['Tempest Tongue', { shock: 25, cdr: 6 }], K: ['Soul Furnace', { mcost: 40, lifePct: -25 }] },
      plus: { sm: [['Rime', { frost: 8 }], ['Still Mind', { mana: 8 }]], N: ['Heart of Winter', { frost: 30, dr: 3 }] },
      minus: { sm: [['Kindling', { fire: 8 }], ['Heat', { sdmg: 4 }]], N: ['Wildfire', { fire: 30, crit: 3 }] },
    },
    fortitude: {
      ring: [['Toughness', { life: 10 }], ['Plating', { armor: 12 }], ['Toughness', { life: 10 }], ['Recovery', { regen: 0.5 }]],
      mid: { sm: [['Bulwark', { armor: 10 }], ['Spines', { thorns: 3 }]], N: ['Living Fortress', { armor: 60, dr: 4 }], K: ['Iron Penance', { thorns: 20, armor: 80, ms: -6 }] },
      plus: { sm: [['Footwork', { evade: 1.5 }], ['Fleetness', { ms: 2 }]], N: ['Shadow Step', { evade: 6, ms: 5 }] },
      minus: { sm: [['Mending', { heal: 8 }], ['Herb Lore', { potion: 8 }]], N: ['Font of Renewal', { heal: 30, potion: 25, regen: 1 }] },
    },
  };
  const ringNodes = {};
  // a wheel: two spoke nodes out from a ring node, six small nodes in a loop, a notable at the hub
  const wheel = (theme, deg, from, c, key) => {
    const ux = Math.cos(deg * Math.PI / 180), uy = Math.sin(deg * Math.PI / 180), vx = -uy, vy = ux;
    const sm = (i, x, y) => { const [n, st] = c.sm[i % c.sm.length]; return node(x, y, n, st, 'small', theme); };
    const s1 = sm(0, ux * 11.85, uy * 11.85), s2 = sm(1, ux * 13.25, uy * 13.25);
    for (const f of from) link(f, s1);
    link(s1, s2);
    const cx = ux * 16.2, cy = uy * 16.2, R = 1.55, loop = [];
    for (let k = 0; k < 6; k++) { const ph = Math.PI - k * Math.PI / 3; loop.push(sm(k, cx + (Math.cos(ph) * ux + Math.sin(ph) * vx) * R, cy + (Math.cos(ph) * uy + Math.sin(ph) * vy) * R)); }
    for (let k = 0; k < 6; k++) link(loop[k], loop[(k + 1) % 6]);
    link(s2, loop[0]);
    const hub = node(cx, cy, c.N[0], c.N[1], 'notable', theme); link(loop[3], hub);
    if (key) { const [x, y] = [ux * 19.3, uy * 19.3]; const k = node(x, y, c.K[0], c.K[1], 'key', theme); link(loop[3], k); }
  };
  for (const [theme, t] of Object.entries(T)) {
    const o = O[theme], ring = {};
    for (const off of [-48, -36, -24, -12, 12, 24, 36, 48]) {
      const [n, st] = o.ring[(Math.abs(off) / 12 - 1 + (off > 0 ? 0 : 2)) % 4];
      const [x, y] = at(t.a + off, 10.4); ring[off] = node(x, y, n, st, 'small', theme);
    }
    for (const [a, b] of [[-48, -36], [-36, -24], [-24, -12], [12, 24], [24, 36], [36, 48]]) link(ring[a], ring[b]);
    const NA = PT.find(n => n.theme === theme && n.name === t.A.n), NB = PT.find(n => n.theme === theme && n.name === t.B.n);
    link(NA, ring[12]); link(NB, ring[-12]);
    wheel(theme, t.a, [ring[-12], ring[12]], o.mid, true);
    wheel(theme, t.a + 36, [ring[36]], o.plus, false);
    wheel(theme, t.a - 36, [ring[-36]], o.minus, false);
    ringNodes[theme] = ring;
  }
  // three crossroads where the paths meet on the ring road
  const H = [
    ['might', 'arcana', -30, ['Spellsword', { mdmg: 4, sdmg: 4 }], ['Studious', { xpPct: 4 }], ['Runeblade Adept', { mdmg: 12, sdmg: 12, mok: 4 }]],
    ['arcana', 'fortitude', 90, ['Warding', { mana: 6, life: 6 }], ['Fortune', { gold: 8 }], ['Spirit Ward', { dr: 4, mana: 25, life: 25 }]],
    ['fortitude', 'might', 210, ['Juggernaut', { armor: 8, mdmg: 3 }], ['Prospector', { gold: 8 }], ['Unstoppable', { armor: 40, mdmg: 12, stam: 20 }]],
  ];
  for (const [t1, t2, deg, a, b, N] of H) {
    const p = (r, d) => at(deg, r);
    const h0 = node(...p(10.4), a[0], a[1], 'small', 'start'), h1 = node(...p(11.9), a[0], a[1], 'small', 'start');
    const h2 = node(...p(13.4), b[0], b[1], 'small', 'start'), hn = node(...p(14.9), N[0], N[1], 'notable', 'start');
    link(ringNodes[t1][48], h0); link(h0, ringNodes[t2][-48]); link(h0, h1); link(h1, h2); link(h2, hn);
  }
}
export const STAT_TEXT = {
  mdmg: v => `${v}% increased Melee Damage`, sdmg: v => `${v}% increased Spell Damage`, aspd: v => `${v}% increased Attack Speed`,
  crit: v => `+${v}% Critical Strike Chance`, critm: v => `+${v}% Critical Strike Damage`, leech: v => `${v}% of Damage Leeched as Life`,
  manaPct: v => `${v}% maximum Mana`, lifePct: v => `${v > 0 ? '+' : ''}${v}% maximum Life`, mana: v => `+${v} maximum Mana`, life: v => `+${v} maximum Life`,
  mregen: v => `${v}% increased Mana Regeneration`, armor: v => `+${v} Armour`, stam: v => `+${v} maximum Stamina`, regen: v => `Regenerate ${v} Life per second`,
  dr: v => v < 0 ? `${-v}% increased Damage Taken` : `${v}% reduced Damage Taken`, ms: v => `${v}% Movement Speed`,
  cdr: v => `${v}% faster spell cooldowns`, mcost: v => `Spells cost ${v}% less mana`, evade: v => `${v}% chance to evade attacks`,
  thorns: v => `Reflect ${v} damage to melee attackers`, lok: v => `Gain ${v} Life on kill`, mok: v => `Gain ${v} Mana on kill`,
  potion: v => `${v}% stronger draughts`, sregen: v => `${v}% faster Stamina recovery`,
  fire: v => `${v}% increased Firebolt damage`, frost: v => `${v}% increased Frost Nova damage`, shock: v => `${v}% increased Stormlash damage`,
  slam: v => `${v}% increased Earthsplitter damage`, heal: v => `${v}% more healing from Mend`,
  xpPct: v => `${v}% more experience`, gold: v => `${v}% more gold found`,
};
export function passivePoints() { return Math.max(0, combatLevel() - 3) + P.qp - (P.passives.length - 1); }
export function canAllocate(id) {
  if (P.passives.includes(id) || passivePoints() <= 0) return false;
  return PT[id].links.some(l => P.passives.includes(l));
}
export function allocate(id) { if (!canAllocate(id)) return false; P.passives.push(id); recalc(); save(); return true; }
export function resetPassives() { P.passives = [0]; recalc(); save(); }

// ---------- profile ----------
export const P = {};
export const S = {};
function freshProfile() {
  const xp = {}; for (const s of SKILLS) xp[s.id] = 0; xp.vitality = XP[10];
  const sword = makeItem(1, 0, 'weapon'); sword.base = sword.name = 'Shortsword'; sword.kind = 'sword'; sword.dmg = [4, 8]; sword.spd = 1.1;
  const focus = makeItem(1, 0, 'offhand'); focus.base = focus.name = 'Ember Focus'; focus.spell = [2, 4];
  const jerk = makeItem(1, 0, 'chest'); jerk.base = jerk.name = 'Padded Jerkin'; jerk.armor = 12;
  return {
    v: 1, t: Date.now(), xp, inv: [], eq: { weapon: sword, offhand: focus, chest: jerk }, gold: 25,
    mats: Object.fromEntries(Object.keys(MAT).map(k => [k, 0])), pots: { hp: 3, mp: 2 }, passives: [0], qp: 0,
    quests: {}, found: { village: true }, kills: {}, pos: null, tod: 0.33, life: null, mana: null, played: 0,
    sq: {}, food: {}, elix: {}, stash: [], buffs: [], blessing: null, shrines: {}, lore: {}, maps: {}, bounty: null,
    diary: { done: {}, claimed: {} }, cnt: {}, flags: {},
  };
}
export function newGame() { for (const k of Object.keys(P)) delete P[k]; Object.assign(P, freshProfile()); recalc(); }
export function loadProfile(data) {
  const f = freshProfile();
  for (const k of Object.keys(P)) delete P[k];
  Object.assign(P, f, data);
  P.xp = Object.assign(f.xp, data.xp || {});
  P.mats = Object.assign(f.mats, data.mats || {});
  P.pots = Object.assign(f.pots, data.pots || {});
  P.inv = (data.inv || []).slice(0, INV_MAX);
  P.diary = Object.assign(f.diary, data.diary || {});
  recalc();
}

export function computeStats(eqOverride) {
  const eq = eqOverride || P.eq;
  const acc = { armor: 0, flat: [0, 0], spellFlat: [0, 0], uniq: {}, life: 0, mana: 0, mdmg: 0, sdmg: 0, crit: 0, critm: 0, aspd: 0, ms: 0, regen: 0, leech: 0, mregen: 0, stam: 0, gold: 0, dr: 0, lifePct: 0, manaPct: 0 };
  for (const s of SLOTS) if (eq[s]) addItemStats(acc, eq[s]);
  if (eq.ring2) addItemStats(acc, eq.ring2);
  for (const id of P.passives || []) { const st = PT[id].stats; for (const k in st) acc[k] = (acc[k] || 0) + st[k]; }
  const addSt = st => { for (const k in st) acc[k] = (acc[k] || 0) + st[k]; };
  for (const b of P.buffs || []) addSt(b.stats);
  if (P.blessing && BLESS[P.blessing]) addSt(BLESS[P.blessing].stats);
  if (P.flags && P.flags.diaryMaster) addSt({ mdmg: 5, sdmg: 5 });
  const sc = setCounts(eq);
  for (const [id, n] of Object.entries(sc)) { if (n >= 2) addSt(SETS[id].b2); if (n >= 4) addSt(SETS[id].b4); }
  const s = {};
  s.maxLife = Math.max(10, Math.round((50 + lvl('vitality') * 7 + acc.life) * (1 + acc.lifePct / 100)));
  s.maxMana = Math.max(10, Math.round((40 + lvl('sorcery') * 3 + acc.mana) * (1 + acc.manaPct / 100)));
  s.maxStam = 100 + acc.stam;
  s.armor = acc.armor + lvl('defence') * 2;
  const w = eq.weapon;
  s.wdmg = w ? [w.dmg[0] + acc.flat[0], w.dmg[1] + acc.flat[1]] : [2 + acc.flat[0], 4 + acc.flat[1]];
  s.aps = (w ? w.spd : 1.2) * 1.6 * (1 + acc.aspd / 100);
  s.meleeMult = (1 + lvl('melee') * 0.04) * (1 + acc.mdmg / 100);
  s.spellMult = (1 + lvl('sorcery') * 0.04) * (1 + acc.sdmg / 100);
  s.spellFlat = acc.spellFlat;
  s.crit = Math.min(75, 5 + acc.crit); s.critMult = 1.6 + acc.critm / 100;
  s.ms = Math.max(0.5, 1 + acc.ms / 100);
  s.regen = 0.4 + lvl('vitality') * 0.04 + acc.regen;
  s.mregen = (2.2 + lvl('sorcery') * 0.06) * (1 + acc.mregen / 100);
  s.leech = acc.leech / 100;
  s.dr = Math.min(0.6, acc.dr / 100 + lvl('defence') * 0.003);
  s.gold = acc.gold / 100;
  s.uniq = acc.uniq;
  s.xpPct = acc.xpPct || 0; s.mf = acc.mf || 0; s.sets = sc;
  const pc = k => (acc[k] || 0) / 100;
  s.cdr = Math.min(0.4, pc('cdr')); s.mcost = Math.min(0.6, pc('mcost')); s.evade = Math.min(0.3, pc('evade'));
  s.thorns = acc.thorns || 0; s.lok = acc.lok || 0; s.mok = acc.mok || 0;
  s.potion = pc('potion'); s.sregen = pc('sregen'); s.fire = pc('fire'); s.frost = pc('frost'); s.shock = pc('shock'); s.slam = pc('slam'); s.heal = pc('heal');
  s.kind = w ? w.kind : 'fist';
  s.dps = (s.wdmg[0] + s.wdmg[1]) / 2 * s.meleeMult * s.aps * (1 + s.crit / 100 * (s.critMult - 1));
  return s;
}
export function recalc() {
  for (const k of Object.keys(S)) delete S[k];
  Object.assign(S, computeStats());
  emit('stats');
}
export function compareItem(it) {
  const eq = Object.assign({}, P.eq);
  eq[it.slot] = it;
  const a = S, b = computeStats(eq);
  const rows = [
    ['Melee DPS', a.dps, b.dps, v => v.toFixed(1)], ['Maximum Life', a.maxLife, b.maxLife, v => Math.round(v)], ['Maximum Mana', a.maxMana, b.maxMana, v => Math.round(v)],
    ['Armour', a.armor, b.armor, v => Math.round(v)], ['Spell Damage', a.spellMult * 100, b.spellMult * 100, v => Math.round(v) + '%'], ['Crit Chance', a.crit, b.crit, v => Math.round(v) + '%'],
    ['Move Speed', a.ms * 100, b.ms * 100, v => Math.round(v) + '%'], ['Life Regen', a.regen, b.regen, v => v.toFixed(1)],
  ];
  return rows.filter(r => Math.abs(r[2] - r[1]) > 0.05).map(r => ({ label: r[0], d: r[2] - r[1], fmt: r[3] }));
}

// ---------- xp ----------
export function addXp(id, amt) {
  if (!amt || amt <= 0) return;
  amt = Math.round(amt * (1 + (S.xpPct || 0) / 100) * 10) / 10;
  const before = lvl(id), cbBefore = combatLevel();
  P.xp[id] = (P.xp[id] || 0) + amt;
  emit('xp', id, amt);
  const after = lvl(id);
  if (after > before) {
    emit('levelup', id, after);
    recalc();
    if (combatLevel() > cbBefore) emit('combatlevel', combatLevel());
  }
}

// ---------- inventory ----------
export const INV_MAX = 28;
export function addItem(it) {
  if (P.inv.length >= INV_MAX) { emit('msg', 'Your pack is full.', 'warn'); return false; }
  P.inv.push(it); emit('inv'); return true;
}
export function equip(idx) {
  const it = P.inv[idx]; if (!it) return;
  P.inv.splice(idx, 1);
  const old = P.eq[it.slot];
  P.eq[it.slot] = it;
  if (old) P.inv.splice(idx, 0, old);
  recalc(); emit('inv'); emit('equip');
}
export function unequip(slot) {
  const it = P.eq[slot]; if (!it) return;
  if (P.inv.length >= INV_MAX) { emit('msg', 'Your pack is full.', 'warn'); return; }
  delete P.eq[slot]; P.inv.push(it); recalc(); emit('inv'); emit('equip');
}
export function sellItem(idx) {
  const it = P.inv[idx]; if (!it) return 0;
  P.inv.splice(idx, 1); P.gold += it.value; emit('inv'); return it.value;
}
export const MAT = {
  logs: { name: 'Logs', price: 3, cat: 'ore' }, copper: { name: 'Copper Ore', price: 5, cat: 'ore' }, iron: { name: 'Iron Ore', price: 12, cat: 'ore' }, star: { name: 'Starsilver Ore', price: 30, cat: 'ore' },
  perch: { name: 'Mere Perch', price: 4, cat: 'food' }, trout: { name: 'Silver Trout', price: 9, cat: 'food' }, eel: { name: 'Bog Eel', price: 16, cat: 'food' }, glimmer: { name: 'Glimmerfin', price: 32, cat: 'food' },
  hare: { name: 'Raw Hare', price: 3, cat: 'food' }, venison: { name: 'Raw Venison', price: 8, cat: 'food' },
  glowcap: { name: 'Glowcap', price: 4, cat: 'herb' }, sunpetal: { name: 'Sunpetal', price: 5, cat: 'herb' }, bloodmoss: { name: 'Bloodmoss', price: 9, cat: 'herb' }, wraithbloom: { name: 'Wraithbloom', price: 16, cat: 'herb' },
  hide: { name: 'Hide', price: 6, cat: 'hide' },
};
export function setCounts(eq = P.eq) { const c = {}; for (const s of SLOTS) { const it = eq[s]; if (it && it.set) c[it.set] = (c[it.set] || 0) + 1; } return c; }

// ---------- quests ----------
export const QUESTS = [
  { id: 'wolves', name: 'Wolves at the Gate', target: 'fields', kill: 'wolf', n: 6,
    intro: 'The Duskfangs grow bold. Last night they took two of Odo\'s goats from the fold, and tonight it may be a child. Thin the packs in Wolfrun Fields to the north-east. Six should teach them fear.',
    done: 'You smell of wolf and courage both. Take this; my late husband carried it, and it served him well until his luck ran out.', reward: { gold: 60, xp: { melee: 400, vitality: 150 }, item: [3, 1] } },
  { id: 'supplies', name: 'Timber and Stone', target: 'quarry', gather: { logs: 6, ore: 4 },
    intro: 'Our palisade rots and our smith Brakka has gone quiet without ore. Chop six logs from any tree and mine four ore from the Greystone Quarry to the south-west. The forge by the well will take what you gather, if you have a smith\'s patience.',
    done: 'Good, honest work. The forge is yours to use whenever you wish: bring ore and logs and make something worth wearing.', reward: { gold: 80, xp: { woodcutting: 250, mining: 250, smithing: 200 }, item: [4, 1] } },
  { id: 'ghouls', name: 'Rot in the Gloamwood', target: 'forest', kill: 'ghoul', n: 8,
    intro: 'Hunters speak of grey things in the Gloamwood to the east, things that were once men and walk crooked now. Burn them, cut them, I care not which. Eight should quiet the woods.',
    done: 'The hunters will sleep easier. You are becoming a true warden of Hearthmere, whether you wanted the title or not.', reward: { gold: 140, xp: { melee: 900, sorcery: 900 }, item: [6, 2] } },
  { id: 'barrow', name: 'Bones of the Barrow', target: 'ruins', kill: 'skeleton', n: 10,
    intro: 'The Barrow of Ash lies far to the south-west. Something there wakes the dead, and the Bonewalkers wander farther each night. Break ten of them. Beware the floating embers; they burn.',
    done: 'Ten fewer. But the source remains: the old Warden of the barrow, keeping his vigil in the halls beneath the dais. He does not rest because he cannot.', reward: { gold: 220, xp: { melee: 1500, defence: 900 }, item: [9, 2] } },
  { id: 'warden', name: 'The Ashen Warden', target: 'ruins', kill: 'boss', n: 1,
    intro: 'The Warden has withdrawn beneath his barrow. Take the stair on the dais down into the burial halls, past the traps his keepers left, and end him in his vigil chamber. Watch the ground: when the stone glows red beneath you, move, or be crushed.',
    done: 'It is done, then. The embers over the barrow have gone dark. You have earned more than gold, but take it all the same, and this relic from our oldest vault.', reward: { gold: 600, xp: { melee: 4000, sorcery: 4000, vitality: 2000 }, legendary: true } },
];
export function questState(id) { return P.quests[id]; }
export function nextQuest() {
  for (let i = 0; i < QUESTS.length; i++) { const q = QUESTS[i]; if (!P.quests[q.id]) return (i === 0 || (P.quests[QUESTS[i - 1].id] || {}).s === 'done') ? q : null; }
  return null;
}
export function activeQuest() { return QUESTS.find(q => P.quests[q.id] && P.quests[q.id].s !== 'done'); }
export function acceptQuest(q) { P.quests[q.id] = { s: 'active', c: q.gather ? { logs: 0, ore: 0 } : 0 }; emit('quest'); emit('msg', `Quest started: ${q.name}`, 'quest'); save(); }
export function turnIn(q) {
  const st = P.quests[q.id]; if (!st || st.s !== 'ready') return;
  st.s = 'done'; P.qp++;
  const r = q.reward;
  P.gold += r.gold;
  for (const [k, v] of Object.entries(r.xp)) addXp(k, v);
  let it = null;
  if (r.legendary) it = makeLegendary('ashbringer', 14);
  else if (r.item) it = makeItem(r.item[0], r.item[1]);
  if (it) { if (!addItem(it)) emit('drop', it); else emit('msg', `Received ${it.name}.`, 'loot', it.rarity); }
  emit('msg', `Quest complete: ${q.name}. +${r.gold} gold, +1 passive point.`, 'quest');
  emit('questdone', q); emit('quest'); recalc(); save();
}
function progress(fn) {
  for (const q of QUESTS) {
    const st = P.quests[q.id];
    if (!st || st.s !== 'active') continue;
    if (fn(q, st)) {
      const done = q.gather ? st.c.logs >= q.gather.logs && st.c.ore >= q.gather.ore : st.c >= q.n;
      if (done) { st.s = 'ready'; emit('msg', `${q.name}: return to Elder Maren.`, 'quest'); emit('questready', q); }
      emit('quest');
    }
  }
}
on('kill', e => {
  P.kills[e.type] = (P.kills[e.type] || 0) + 1;
  if (e.alpha) P.kills.alpha = (P.kills.alpha || 0) + 1;
  progress((q, st) => { if (q.kill === e.type) { st.c = Math.min(q.n, st.c + 1); return true; } });
});
on('gather', (kind, n) => {
  progress((q, st) => {
    if (!q.gather) return;
    if (kind === 'logs') st.c.logs = Math.min(q.gather.logs, st.c.logs + n);
    else st.c.ore = Math.min(q.gather.ore, st.c.ore + n);
    return true;
  });
});

// ---------- loot tables ----------
export function rollDrops(e) {
  const out = [];
  const elite = e.elite ? (e.elite.tier === 2 ? 2 : 1) : 0;
  const isBoss = e.type === 'boss';
  const night = (G.night || 0) > 0.5 ? 1 : 0, mf = (S.mf || 0) + night;
  let n = isBoss ? 4 : elite ? 1 + elite : Math.random() < 0.3 + night * 0.1 ? 1 : 0;
  for (let i = 0; i < n; i++) out.push(makeItem(e.lvl + ri(0, 1), rollRarity((isBoss ? 3 : elite) + mf)));
  if (Math.random() < (isBoss ? 0.5 : elite === 2 ? 0.08 : elite ? 0.025 : 0.003) * (1 + mf * 0.5)) out.push(makeSetItem(e.lvl + ri(0, 2)));
  if (isBoss && !P.found.wardenLeg) { P.found.wardenLeg = true; out.push(makeLegendary(pick(['emberheart', 'wardenoath', 'galeborn', 'thornwhisper', 'stormcoil']), e.lvl)); }
  else if (isBoss && Math.random() < 0.5) out.push(makeItem(e.lvl, 3));
  return out;
}

// ---------- saving ----------
const KEY = 'gloamreach.save.v1';
let db = null, uid = null, saving = false;
export async function connectCloud() {
  try {
    for (let i = 0; i < 30 && !(window.claude && window.claude.use); i++) await new Promise(r => setTimeout(r, 100));
    if (!window.claude || !window.claude.use) return null;
    const [d, u] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    if (!d || !u) return null;
    uid = await u.id();
    if (!uid) return null;
    db = d;
    const snap = await db.collection('data/users/' + uid).doc('save').get();
    return snap.exists ? JSON.parse(JSON.stringify(snap.data().save)) : null;
  } catch (e) { return null; }
}
export function localSave() { try { const s = localStorage.getItem(KEY); return s ? JSON.parse(s) : null; } catch (e) { return null; } }
export function save() {
  if (!G.started) return;
  P.t = Date.now();
  if (G.player) { P.pos = [+G.player.pos.x.toFixed(2), +G.player.pos.z.toFixed(2)]; P.life = Math.round(G.player.life); P.mana = Math.round(G.player.mana); }
  P.tod = G.tod;
  const data = JSON.parse(JSON.stringify(P));
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { }
  if (db && uid && !saving) {
    saving = true;
    db.collection('data/users/' + uid).doc('save').set({ save: data, t: data.t }).catch(() => { }).finally(() => { saving = false; });
  }
}
export function wipeSave() { try { localStorage.removeItem(KEY); } catch (e) { } if (db && uid) db.collection('data/users/' + uid).doc('save').delete().catch(() => { }); }
