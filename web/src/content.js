// The valley's pastimes and their rules: fish and food, herbs and brews, buffs, shrines, lore,
// treasure maps, bounties, the achievement diary, the stash and reforging
import { G, on, emit, ri, pick, clamp } from './util.js';
import { P, S, lvl, addXp, recalc, save, addItem, MAT, SKILLS } from './game.js';
import { makeItem, makeSetItem, makeLegendary, AFFIX, MAGIC_PRE, itemValue, rollRarity, LEGENDARY } from './items.js';
import { sfx } from './audio.js';

export const bump = (k, n = 1) => { P.cnt[k] = (P.cnt[k] || 0) + n; };
const cnt = k => P.cnt[k] || 0;

// ---------- fishing ----------
export const FISH = {
  perch: { req: 1, xp: 28, spot: 'shallows' },
  trout: { req: 12, xp: 55, spot: 'shallows' },
  eel: { req: 20, xp: 90, spot: 'deeps' },
  glimmer: { req: 35, xp: 150, spot: 'deeps', night: true },
};
export function rollCatch(kind) {
  const L = lvl('fishing'), night = (G.night || 0) > 0.5;
  const list = Object.entries(FISH).filter(([, f]) => f.spot === kind && L >= f.req).reverse();
  for (const [k, f] of list) {
    let ch = clamp(0.24 + (L - f.req) * 0.02, 0.16, 0.7);
    if (f.night) ch *= night ? 1.6 : 0.3;
    if (Math.random() < ch) return k;
  }
  return null;
}
export function catchFish(k) {
  P.mats[k]++; addXp('fishing', FISH[k].xp); bump('fish');
  if (k === 'glimmer') bump('glimmer');
  emit('inv'); emit('fished', k);
}

// ---------- food & cooking ----------
export const FOOD = {
  perch: { name: 'Grilled Perch', req: 1, xp: 30, heal: 45 },
  hare: { name: 'Roast Hare', req: 1, xp: 25, heal: 40 },
  trout: { name: 'Smoked Trout', req: 10, xp: 60, heal: 80 },
  venison: { name: 'Venison Steak', req: 15, xp: 75, heal: 100 },
  eel: { name: 'Bog Eel Stew', req: 22, xp: 95, heal: 130 },
  glimmer: { name: 'Glimmerfin Fillet', req: 35, xp: 150, heal: 200 },
};
export const foodCount = () => Object.keys(FOOD).reduce((a, k) => a + (P.food[k] || 0), 0);
export function eatFood(key = null) {
  const pl = G.player;
  if (!pl || pl.dead || (pl.foodCd || 0) > 0) return;
  const have = Object.keys(FOOD).filter(k => (P.food[k] || 0) > 0);
  if (!have.length) { sfx('deny'); emit('msg', 'You have no cooked food. Cook fish or meat at a fire.', 'warn'); return; }
  const missing = S.maxLife - pl.life;
  if (missing < 1) { sfx('deny'); emit('msg', 'You are not hungry.', ''); return; }
  const k = key && P.food[key] > 0 ? key : have.sort((a, b) => Math.abs(FOOD[a].heal - missing) - Math.abs(FOOD[b].heal - missing))[0];
  P.food[k]--; pl.foodCd = 1.2;
  pl.hot.push({ t: 6, per: FOOD[k].heal / 6 });
  sfx('eat'); emit('msg', `You eat the ${FOOD[k].name}.`); emit('inv');
}
export function burnChance(k, station) {
  if (P.flags.diaryAdept) return 0;
  return clamp(0.42 - (lvl('cooking') - FOOD[k].req) * 0.03, 0, 0.42) * (station === 'hearth' ? 0.6 : 1);
}
export function cook(k, n, station) {
  const f = FOOD[k];
  if (lvl('cooking') < f.req) { sfx('deny'); return; }
  n = Math.min(n, P.mats[k] || 0); if (!n) return;
  let ok = 0, burnt = 0;
  const bc = burnChance(k, station);
  for (let i = 0; i < n; i++) { P.mats[k]--; if (Math.random() >= bc) { ok++; addXp('cooking', f.xp); } else burnt++; }
  P.food[k] = (P.food[k] || 0) + ok;
  bump('cook', ok);
  sfx('sizzle');
  emit('msg', `You cook ${ok} ${f.name}${ok === 1 ? '' : 's'}${burnt ? `, and burn ${burnt}` : ''}.`, ok ? '' : 'warn');
  emit('inv'); save();
}

// ---------- alchemy ----------
export const ELIXIR = {
  might: { name: 'Elixir of Might', desc: '+25% Melee Damage and +10% Attack Speed for 5 minutes', stats: { mdmg: 25, aspd: 10 }, col: '#e0644a' },
  swift: { name: 'Hareswift Draught', desc: '+15% Movement Speed and +40 Stamina for 5 minutes', stats: { ms: 15, stam: 40 }, col: '#9ad04a' },
  warding: { name: 'Stoneskin Tonic', desc: '+80 Armour and 6% reduced Damage Taken for 5 minutes', stats: { armor: 80, dr: 6 }, col: '#9fb8cc' },
  arcane: { name: 'Elixir of the Arcane', desc: '+30% Spell Damage and +40% Mana Regeneration for 5 minutes', stats: { sdmg: 30, mregen: 40 }, col: '#6f98ff' },
};
export const BREWS = [
  { id: 'hp', name: 'Healing Draught', req: 1, xp: 35, need: { glowcap: 2 } },
  { id: 'mp', name: 'Mana Draught', req: 5, xp: 45, need: { sunpetal: 2 } },
  { id: 'might', name: ELIXIR.might.name, req: 12, xp: 85, need: { bloodmoss: 2, glowcap: 1 } },
  { id: 'swift', name: ELIXIR.swift.name, req: 16, xp: 95, need: { sunpetal: 2, hare: 1 } },
  { id: 'warding', name: ELIXIR.warding.name, req: 20, xp: 110, need: { bloodmoss: 2, copper: 2 } },
  { id: 'arcane', name: ELIXIR.arcane.name, req: 26, xp: 140, need: { wraithbloom: 1, sunpetal: 2 } },
];
export const HERB = {
  glowcap: { req: 1, xp: 12, name: 'Glowcap' },
  sunpetal: { req: 1, xp: 14, name: 'Sunpetal' },
  bloodmoss: { req: 10, xp: 26, name: 'Bloodmoss' },
  wraithbloom: { req: 20, xp: 45, name: 'Wraithbloom' },
};
export function maxBrew(b) { return lvl('alchemy') < b.req ? 0 : Math.min(...Object.entries(b.need).map(([k, v]) => Math.floor((P.mats[k] || 0) / v))); }
export function brew(id, n) {
  const b = BREWS.find(x => x.id === id);
  n = Math.min(n, maxBrew(b)); if (!n) { sfx('deny'); return; }
  for (let i = 0; i < n; i++) {
    for (const [k, v] of Object.entries(b.need)) P.mats[k] -= v;
    if (id === 'hp' || id === 'mp') P.pots[id]++; else P.elix[id] = (P.elix[id] || 0) + 1;
    addXp('alchemy', b.xp);
  }
  bump('brew', n); if (id === 'arcane') bump('arcane', n);
  sfx('brew'); emit('msg', `You brew ${n} ${b.name}${n > 1 ? 's' : ''}.`); emit('inv'); save();
}
export function drinkElixir(id) {
  if (!(P.elix[id] > 0)) return;
  P.elix[id]--;
  const E = ELIXIR[id];
  addBuff('elx_' + id, E.name, 300, E.stats, E.col);
  sfx('heal'); emit('msg', `You drink the ${E.name}.`, 'lvl'); emit('inv');
}

// ---------- buffs ----------
export function addBuff(id, name, sec, stats, col = '#d8b25a') {
  P.buffs = (P.buffs || []).filter(b => b.id !== id);
  P.buffs.push({ id, name, t: sec, max: sec, stats, col });
  recalc(); emit('buffs');
}
function tickBuffs(dt) {
  let ch = false;
  for (let i = P.buffs.length - 1; i >= 0; i--) {
    const b = P.buffs[i]; b.t -= dt;
    if (b.t <= 0) { P.buffs.splice(i, 1); ch = true; emit('msg', `${b.name} fades.`, ''); }
  }
  if (ch) { recalc(); emit('buffs'); }
}

// ---------- shrines ----------
export const SHRINES = [
  { id: 'fury', name: 'Shrine of Fury', x: 262, z: 18, stats: { mdmg: 30, sdmg: 30 }, desc: '+30% Melee and Spell Damage', col: [2.6, 0.7, 0.3], hint: 'deep in the Gloamwood, farther east than the hunters go' },
  { id: 'fortune', name: 'Shrine of Fortune', x: -192, z: -198, stats: { gold: 60, mf: 1 }, desc: '+60% Gold found and finer item drops', col: [2.6, 1.9, 0.4], hint: 'on the high ground behind Greystone Quarry' },
  { id: 'swift', name: 'Shrine of Swiftness', x: 150, z: 178, stats: { ms: 20, aspd: 15 }, desc: '+20% Movement Speed and +15% Attack Speed', col: [0.6, 2.6, 1.6], hint: 'at the far northern edge of Wolfrun Fields' },
  { id: 'warding', name: 'Shrine of Warding', x: -262, z: 108, stats: { armor: 80, dr: 15 }, desc: '+80 Armour and 15% reduced Damage Taken', col: [0.6, 1.4, 2.8], hint: 'outside the barrow wall, on its north-western side' },
  { id: 'wisdom', name: 'Shrine of Wisdom', x: 36, z: -258, stats: { xpPct: 50 }, desc: '+50% experience from everything', col: [1.8, 0.9, 2.8], hint: 'on the far southern shore of Stillwater Mere' },
];
export const SHRINE_BUFF = 180, SHRINE_CD = 480;
export const shrineReady = s => (P.played || 0) >= ((P.shrines[s.id] || {}).ready || 0);
export function useShrine(s) {
  const st = P.shrines[s.id] || (P.shrines[s.id] = {});
  if (!st.found) { st.found = true; emit('msg', `You found a hidden shrine: ${s.name}.`, 'lvl'); addXp('vitality', 120); }
  if (!shrineReady(s)) { sfx('deny'); emit('msg', `The ${s.name} is dormant. It will wake in ${Math.ceil((st.ready - P.played) / 60)} minutes.`, 'warn'); save(); return; }
  st.ready = (P.played || 0) + SHRINE_CD;
  addBuff('shrine_' + s.id, s.name, SHRINE_BUFF, s.stats, '#' + s.col.map(c => Math.round(clamp(c / 2.8, 0, 1) * 255).toString(16).padStart(2, '0')).join(''));
  bump('shrine');
  sfx('shrine'); emit('msg', `${s.name}: ${s.desc} for 3 minutes.`, 'lvl'); save();
}
export const shrinesFound = () => SHRINES.filter(s => (P.shrines[s.id] || {}).found).length;

// ---------- lore ----------
export const LORE = {
  vigil: { title: 'The Vigil Rite', where: 'Chapel of the Vigil, Hearthmere', text: 'Light the fire at dusk and do not let it fail before dawn. What walks between the two cannot cross a line of watchfires, and so the march was kept: a fire on every hill, a warden at every fire. When the last warden falls asleep at his post, the dark will remember the way in.' },
  almanac: { title: "A Fisher's Almanac", where: "Fenn's hut, Stillwater Mere", text: 'Perch bite anywhere on the near shore, and trout once your hands learn patience. The deep water on the far side holds bog eels that will take a finger if you let them. Glimmerfin only rise after dark, and only out there. Bring a lantern and say nothing to the water.' },
  primer: { title: "Wren's Herbal Primer", where: "Wren's hut, Hearthmere", text: 'Glowcaps grow pale and bright beneath the Gloamwood trees. Sunpetals open in the long grass of Wolfrun Fields. Bloodmoss clings to stone near the quarry and the mere. Wraithbloom grows only among the barrow graves, and the dead do not like it picked.' },
  stones: { title: 'The Carved Tablet', where: 'The Ninefold Stones', text: 'Three beasts sleep in the stone: the Ox who does not yield, the Owl who sees in the dark, and the Hare who is never where the arrow lands. Lay your hand on the heartstone and one will walk with you. Only one. The others grow jealous.' },
  hunter: { title: "A Hunter's Notes", where: 'Campfire, edge of the Gloamwood', text: 'Tracks by the old den north of the barrow road again. Bigger than any Duskfang I have seen. The others follow it like a lord. Grey along the back, one ear torn. I am calling it Greymaw and I am not going near that den alone.' },
  quarry: { title: "Quarryman's Last Note", where: 'The cave beneath Greystone Quarry', text: 'We broke into the hollow on the third day. The walls are threaded with starsilver, more than the whole quarry has given in ten years. At night it hums. Tomas says it is only the wind in the shaft. There is no wind down here.' },
  warden1: { title: "The Warden's Journal, I", where: 'The Barrow Depths, first crypt', text: 'Forty winters at the last fire. The others are gone: dead, or fled, or simply tired of keeping a watch no one remembers asking for. I will not leave. An oath is a door, and I am its hinge.' },
  warden2: { title: "The Warden's Journal, II", where: 'The Barrow Depths, ossuary crypt', text: 'The cold has reached my hands. I found that if I feed the fire with what the barrow gives me, old bones and older ashes, it burns hotter than wood ever did. The dead do not object. Some of them have started keeping watch with me.' },
  warden3: { title: "The Warden's Journal, III", where: 'The Barrow Depths, the vigil chamber', text: 'I cannot remember the face of the village I swore to guard. Only the fire. Only the door. If someone comes down the stair with a blade, let them be quick, and let them keep the fire after me.' },
};
export function readLore(id) {
  if (!P.lore[id]) { P.lore[id] = 1; addXp('vitality', 50); emit('msg', `Lore discovered: ${LORE[id].title}`, 'lvl'); sfx('quest'); save(); }
  emit('lore', id);
}
export const loreCount = () => Object.keys(LORE).filter(k => P.lore[k]).length;

// ---------- treasure maps ----------
export const MAPS = {
  oak: { name: 'Map: The Leaning Oak', x: 152, z: -46, riddle: 'Between the village and the Gloamwood\'s southern edge stands an oak that leans toward the mere. Dig where its shadow falls at noon.' },
  stones: { name: 'Map: Ten Paces East', x: 119, z: -150, riddle: 'Stand at the heart of the Ninefold Stones and face the sunrise. Walk fifteen paces. The stones keep secrets; the soil keeps better ones.' },
  hawk: { name: "Map: The Foreman's Wages", x: -116, z: -204, riddle: 'The quarry foreman never trusted the bank. He buried his wages on the high rim south of the pit, where the hawks nest, and died before he could spend them.' },
};
export function gainMap(id = null) {
  const pool = Object.keys(MAPS).filter(k => !P.maps[k]);
  if (!pool.length) return false;
  id = id && !P.maps[id] ? id : pick(pool);
  P.maps[id] = 1;
  emit('msg', `You found a treasure map: ${MAPS[id].name}. Read it in your journal (Tab).`, 'quest'); sfx('quest'); save();
  return true;
}
export function cacheLoot(id) {
  P.maps[id] = 2; bump('cache');
  const out = [makeItem(10 + ri(0, 4), 2), makeItem(9 + ri(0, 4), rollRarity(2))];
  out.push(Math.random() < 0.5 ? makeSetItem(11 + ri(0, 3)) : makeItem(12, 3));
  save();
  return { items: out, gold: ri(180, 320) };
}

// ---------- bounties ----------
export const BOUNTIES = [
  { id: 'ghoul10', name: 'Slay 10 Mire Ghouls', kill: 'ghoul', n: 10, gold: 130, xp: { melee: 500, sorcery: 500 } },
  { id: 'wolf12', name: 'Thin the Duskfang packs (12)', kill: 'wolf', n: 12, gold: 90, xp: { melee: 350, sorcery: 350 } },
  { id: 'skel8', name: 'Put 8 Bonewalkers to rest', kill: 'skeleton', n: 8, gold: 170, xp: { melee: 600, defence: 300 } },
  { id: 'wisp6', name: 'Snuff out 6 Cinder Wisps', kill: 'wisp', n: 6, gold: 190, xp: { sorcery: 700 } },
  { id: 'elite3', name: 'Slay 3 champions of any kind', kill: 'elite', n: 3, gold: 240, xp: { vitality: 600 } },
  { id: 'deer5', name: 'Hunt 5 Mistdeer', kill: 'deer', n: 5, gold: 70, xp: { melee: 200 } },
  { id: 'alpha', name: 'Kill Greymaw, the Duskfang alpha', kill: 'alpha', n: 1, gold: 320, xp: { melee: 900, vitality: 400 } },
  { id: 'iron15', name: 'Bring 15 iron ore', bring: { iron: 15 }, gold: 280, xp: { mining: 700 } },
  { id: 'logs20', name: 'Bring 20 logs', bring: { logs: 20 }, gold: 95, xp: { woodcutting: 350 } },
  { id: 'copper12', name: 'Bring 12 copper ore', bring: { copper: 12 }, gold: 85, xp: { mining: 300 } },
  { id: 'trout8', name: 'Bring 8 Silver Trout', bring: { trout: 8 }, gold: 120, xp: { fishing: 450 } },
  { id: 'glow10', name: 'Bring 10 glowcaps', bring: { glowcap: 10 }, gold: 85, xp: { alchemy: 320 } },
  { id: 'hides6', name: 'Bring 6 hides', bring: { hide: 6 }, gold: 80, xp: { vitality: 260, defence: 100 } },
];
export const BY_ID = Object.fromEntries(BOUNTIES.map(b => [b.id, b]));
export const BOUNTY_MAX = 3, BOUNTY_REFRESH = 900;
export function bountyState() {
  if (!P.bounty) P.bounty = { offers: [], active: [], done: 0, t: BOUNTY_REFRESH };
  if (!P.bounty.offers.length) refreshOffers();
  return P.bounty;
}
export function refreshOffers() {
  const B = P.bounty;
  const pool = BOUNTIES.filter(b => !B.active.some(a => a.id === b.id)).sort(() => Math.random() - 0.5);
  B.offers = pool.slice(0, 4).map(b => b.id);
  B.t = BOUNTY_REFRESH;
}
export function acceptBounty(id) {
  const B = bountyState();
  if (B.active.length >= BOUNTY_MAX) { sfx('deny'); emit('msg', `You can hold ${BOUNTY_MAX} bounties at once.`, 'warn'); return; }
  B.active.push({ id, c: 0 }); B.offers = B.offers.filter(o => o !== id);
  emit('msg', `Bounty taken: ${BY_ID[id].name}`, 'quest'); sfx('quest');
  if (id === 'alpha') emit('alphawanted');
  emit('quest'); save();
}
export function bountyReady(a) { const b = BY_ID[a.id]; return b.bring ? Object.entries(b.bring).every(([k, v]) => (P.mats[k] || 0) >= v) : a.c >= b.n; }
export function bountyProgress(a) { const b = BY_ID[a.id]; return b.bring ? Object.entries(b.bring).map(([k, v]) => `${MAT[k].name} ${Math.min(P.mats[k] || 0, v)}/${v}`).join(' · ') : `${a.c}/${b.n}`; }
export function turnInBounty(i) {
  const B = bountyState(), a = B.active[i]; if (!a || !bountyReady(a)) { sfx('deny'); return; }
  const b = BY_ID[a.id];
  if (b.bring) for (const [k, v] of Object.entries(b.bring)) P.mats[k] -= v;
  B.active.splice(i, 1); B.done = (B.done || 0) + 1; bump('bounty');
  P.gold += b.gold;
  for (const [k, v] of Object.entries(b.xp)) addXp(k, v);
  emit('msg', `Bounty complete: ${b.name}. +${b.gold} gold.`, 'quest'); sfx('quest');
  if (Math.random() < 0.45) { const it = makeItem(6 + Math.floor(B.done / 2) + ri(0, 3), Math.random() < 0.3 ? 2 : 1); if (addItem(it)) emit('msg', `The watch adds ${it.name} to your pay.`, 'loot', it.rarity); }
  if (Math.random() < 0.2) gainMap();
  emit('quest'); emit('inv'); save();
}
on('kill', e => {
  if (e.def && e.def.passive) bump('hunt');
  const B = P.bounty; if (!B) return;
  for (const a of B.active) {
    const b = BY_ID[a.id]; if (!b || !b.kill || a.c >= b.n) continue;
    if (b.kill === e.type || (b.kill === 'elite' && e.elite && !e.alpha) || (b.kill === 'alpha' && e.alpha)) {
      a.c++;
      if (a.c >= b.n) { emit('msg', `Bounty ready: ${b.name}. Return to the bounty board.`, 'quest'); sfx('quest'); }
      emit('quest');
    }
  }
});

// ---------- the valley diary ----------
const totalLevel = () => SKILLS.reduce((a, s) => a + lvl(s.id), 0);
const maxSet = () => Math.max(0, ...Object.values(S.sets || {}));
export const DIARY = [
  { tier: 'Novice', reward: '400 gold, 3 Healing and 2 Mana Draughts', tasks: [
    ['Catch a fish in Stillwater Mere', () => cnt('fish') >= 1],
    ['Cook a meal', () => cnt('cook') >= 1],
    ['Brew a potion at Wren\'s cauldron', () => cnt('brew') >= 1],
    ['Hunt a deer or hare', () => cnt('hunt') >= 1],
    ['Complete a bounty', () => cnt('bounty') >= 1],
    ['Receive a blessing at the Ninefold Stones', () => !!P.blessing],
    ['Read 3 pieces of lore', () => loreCount() >= 3],
  ] },
  { tier: 'Adept', reward: '1,200 gold, a set item, and your cooking never burns again', tasks: [
    ['Reach Fishing level 20', () => lvl('fishing') >= 20],
    ['Defend Hearthmere from a night wolf raid', () => cnt('raid') >= 1],
    ['Break the curse on a cursed chest', () => cnt('cursed') >= 1],
    ['Dig up a buried treasure', () => cnt('cache') >= 1],
    ['Explore the cave beneath Greystone Quarry', () => !!P.flags.cave],
    ['Slay Greymaw, the Duskfang alpha', () => (P.kills.alpha || 0) >= 1],
    ['Wear two pieces of one item set', () => maxSet() >= 2],
    ['Pray at 3 different hidden shrines', () => shrinesFound() >= 3],
    ['Scatter a Cinder Wisp swarm at the quarry', () => cnt('swarm') >= 1],
  ] },
  { tier: 'Master', reward: '3,000 gold, a legendary item, and +5% damage for good', tasks: [
    ['Slay the Ashen Warden in his vigil chamber', () => (P.kills.boss || 0) >= 1],
    ['Catch a Glimmerfin', () => cnt('glimmer') >= 1],
    ['Brew an Elixir of the Arcane', () => cnt('arcane') >= 1],
    ['Find all 5 hidden shrines', () => shrinesFound() >= 5],
    ['Dig up all 3 buried treasures', () => cnt('cache') >= 3],
    ['Read every piece of lore in the valley', () => loreCount() >= Object.keys(LORE).length],
    ['Wear a full item set', () => maxSet() >= 4],
    ['Complete 15 bounties', () => cnt('bounty') >= 15],
    ['Reach a total level of 200', () => totalLevel() >= 200],
  ] },
];
export const tierDone = i => DIARY[i].tasks.every((t, j) => P.diary.done[i + ':' + j]);
function checkDiary() {
  DIARY.forEach((T, i) => T.tasks.forEach(([text, fn], j) => {
    const k = i + ':' + j;
    if (P.diary.done[k]) return;
    let ok = false; try { ok = fn(); } catch (e) { }
    if (!ok) return;
    P.diary.done[k] = 1;
    emit('msg', `Diary task complete: ${text}`, 'lvl'); sfx('quest');
    if (tierDone(i)) emit('msg', `${T.tier} diary complete! Claim your reward in the Diary (Tab).`, 'quest');
  }));
}
export function claimDiary(i) {
  if (!tierDone(i) || P.diary.claimed[i]) return;
  P.diary.claimed[i] = 1;
  const give = it => { if (!addItem(it)) emit('drop', it); else emit('msg', `Received ${it.name}.`, 'loot', it.rarity); };
  if (i === 0) { P.gold += 400; P.pots.hp += 3; P.pots.mp += 2; }
  if (i === 1) { P.gold += 1200; give(makeSetItem(13)); P.flags.diaryAdept = true; }
  if (i === 2) { P.gold += 3000; give(makeLegendary(pick(Object.keys(LEGENDARY)), 16)); P.flags.diaryMaster = true; }
  sfx('legend'); emit('msg', `${DIARY[i].tier} diary reward claimed: ${DIARY[i].reward}.`, 'quest');
  recalc(); emit('inv'); save();
}

// ---------- stash ----------
export const STASH_MAX = 48;
export function toStash(i) {
  const it = P.inv[i]; if (!it) return;
  if (P.stash.length >= STASH_MAX) { sfx('deny'); emit('msg', 'The stash is full.', 'warn'); return; }
  P.inv.splice(i, 1); P.stash.push(it); sfx('pickup'); emit('inv');
}
export function fromStash(i) {
  const it = P.stash[i]; if (!it) return;
  if (!addItem(it)) { sfx('deny'); return; }
  P.stash.splice(i, 1); sfx('pickup');
}

// ---------- reforging ----------
export const reforgeCost = it => ({ iron: 1 + Math.floor(it.ilvl / 8), gold: 15 + it.ilvl * 6 });
export const canReforge = (it, ai) => it.rarity > 0 && (!it.uniq || ai === it.affixes.length - 1);
export function reforge(it, ai) {
  if (!canReforge(it, ai)) { sfx('deny'); return false; }
  const c = reforgeCost(it);
  if (P.mats.iron < c.iron || P.gold < c.gold) { sfx('deny'); emit('msg', `Reforging needs ${c.iron} iron ore and ${c.gold} gold.`, 'warn'); return false; }
  const have = it.affixes.map(a => a.k);
  const pool = Object.keys(AFFIX).filter(k => (!AFFIX[k].slots || AFFIX[k].slots.includes(it.slot)) && !have.includes(k));
  if (!pool.length) return false;
  P.mats.iron -= c.iron; P.gold -= c.gold;
  const k = pick(pool);
  it.affixes[ai] = { k, v: AFFIX[k].roll(it.ilvl) };
  if (it.rarity === 1 && ai === 0) it.name = MAGIC_PRE[k] + ' ' + it.base;
  it.value = itemValue(it);
  addXp('smithing', 40 + it.ilvl * 4);
  sfx('mine'); emit('msg', `Brakka reforges it: ${AFFIX[k].t(it.affixes[ai].v)}.`, 'loot', it.rarity);
  recalc(); emit('inv'); save();
  return true;
}

// ---------- per-frame ----------
let diaryT = 0;
export function updateContent(dt) {
  const pl = G.player;
  if (pl && pl.foodCd > 0) pl.foodCd -= dt;
  tickBuffs(dt);
  const B = P.bounty;
  if (B && (B.t -= dt) <= 0) { refreshOffers(); }
  if ((diaryT -= dt) <= 0) { diaryT = 2; checkDiary(); }
}
