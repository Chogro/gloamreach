// Panels for the valley's pastimes: cooking, brewing, the stash, the bounty board, reforging,
// the standing stones, lore, villager talk, the diary and the extra journal pages
import { G, emit, esc, fmt, pick } from './util.js';
import { P, S, lvl, MAT, recalc, save, INV_MAX, BLESS } from './game.js';
import { itemIcon, AFFIX, RARITY } from './items.js';
import { FOOD, cook, burnChance, BREWS, maxBrew, brew, ELIXIR, drinkElixir, HERB, STASH_MAX, toStash, fromStash, bountyState, acceptBounty, turnInBounty, bountyReady, bountyProgress, BY_ID, BOUNTY_MAX,
  reforgeCost, canReforge, reforge, LORE, MAPS, DIARY, tierDone, claimDiary, SHRINES, shrinesFound, loreCount, foodCount, bump } from './content.js';
import { dialog, dialog as dialogUI, openUI, closeUI, hideTip, slotHTML, matsHTML } from './ui.js';
import { sfx } from './audio.js';
import { questOpts } from './quests.js';

const $ = id => document.getElementById(id);
let cur = null;
function openCraft(title, sub, mode, render) {
  if (G.ui && G.ui !== 'craft') for (const id of ['book', 'dialog', 'trade', 'forge']) $(id).classList.add('hidden');
  openUI('craft');
  G.craftMode = mode;
  $('craft').classList.remove('hidden');
  $('craftTitle').textContent = title; $('craftSub').textContent = sub;
  cur = render; rerender();
}
function rerender() { hideTip(); if (cur && G.ui === 'craft') cur($('craftBody')); }
const need = (k, v, mult = 1) => `<i class="${(P.mats[k] || 0) >= v * mult ? '' : 'miss'}">${v} ${esc(MAT[k].name.toLowerCase())} <span class="dim">(${P.mats[k] || 0})</span></i>`;

// ---------- cooking ----------
const STATION = { hearth: 'The inn hearth: food burns less here', fire: 'A campfire', forge: 'The forge fire' };
export function openCook(station = 'fire') {
  openCraft('Cooking', STATION[station], 'cook', body => {
    const L = lvl('cooking');
    const rows = Object.entries(FOOD).map(([k, f]) => {
      const have = P.mats[k] || 0, ok = L >= f.req;
      return `<div class="rrow ${ok ? '' : 'locked'}"><div class="rn"><b>${esc(f.name)}</b><span>from ${esc(MAT[k].name)} · heals ${f.heal} · Cooking ${f.req}${ok ? ` · ${Math.round(burnChance(k, station) * 100)}% burn` : ''}</span></div>
        <div class="rc">${have} raw · ${P.food[k] || 0} cooked</div>
        <div class="rb"><button class="btn sm" data-cook="${k}" data-n="1" ${ok && have ? '' : 'disabled'}>Cook 1</button><button class="btn sm" data-cook="${k}" data-n="999" ${ok && have > 1 ? '' : 'disabled'}>Cook all</button></div></div>`;
    }).join('');
    body.innerHTML = `<p class="dlgtext">Fish from Stillwater Mere and meat from the valley's deer and hares cook here. Cooked food heals over a few seconds: press <kbd>C</kbd> to eat the best fit for your wounds.</p>
      <div class="recipes">${rows}</div><div class="btnrow"><span class="dim">Cooking ${L} · ${foodCount()} meal${foodCount() === 1 ? '' : 's'} carried</span></div>`;
    body.querySelectorAll('[data-cook]').forEach(b => b.addEventListener('click', () => { cook(b.dataset.cook, +b.dataset.n, station); rerender(); }));
  });
}

// ---------- alchemy ----------
export function openBrew() {
  openCraft("Wren's Cauldron", 'Alchemy', 'brew', body => {
    const L = lvl('alchemy');
    const rows = BREWS.map(b => {
      const n = maxBrew(b), ok = L >= b.req;
      const what = b.id === 'hp' ? 'Restores 55% life over 2.5 s' : b.id === 'mp' ? 'Restores 60% mana over 2.5 s' : ELIXIR[b.id].desc;
      return `<div class="rrow ${ok ? '' : 'locked'}"><div class="rn"><b>${esc(b.name)}</b><span>${esc(what)}</span><span>Alchemy ${b.req} · ${Object.entries(b.need).map(([k, v]) => need(k, v)).join(' + ')}</span></div>
        <div class="rb"><button class="btn sm" data-brew="${b.id}" data-n="1" ${n ? '' : 'disabled'}>Brew 1</button><button class="btn sm" data-brew="${b.id}" data-n="99" ${n > 1 ? '' : 'disabled'}>Brew ${n > 1 ? n : 'all'}</button></div></div>`;
    }).join('');
    const elx = Object.entries(ELIXIR).filter(([k]) => P.elix[k] > 0).map(([k, e]) => `<button class="chip" data-drink="${k}" data-tip="elx:${k}">${esc(e.name)} ×${P.elix[k]} · drink</button>`).join('');
    body.innerHTML = `<p class="dlgtext">The cauldron smells of moss and copper. Herbs grow wild across the valley: glowcaps in the Gloamwood, sunpetals in Wolfrun Fields, bloodmoss by the quarry and the mere, and wraithbloom among the barrow graves.</p>
      <div class="recipes">${rows}</div>${elx ? `<h3>Your elixirs</h3><div class="chips">${elx}</div>` : ''}<div class="btnrow"><span class="dim">Alchemy ${L}</span></div>`;
    body.querySelectorAll('[data-brew]').forEach(b => b.addEventListener('click', () => { brew(b.dataset.brew, +b.dataset.n); rerender(); }));
    body.querySelectorAll('[data-drink]').forEach(b => b.addEventListener('click', () => { drinkElixir(b.dataset.drink); rerender(); }));
  });
}

// ---------- stash ----------
export function openStash() {
  openCraft('Your Stash', 'Items left here are safe, and kept with your save', 'stash', body => {
    let st = '<div class="inv stash">';
    for (let i = 0; i < STASH_MAX; i++) st += slotHTML(P.stash[i], P.stash[i] ? 'st:' + i : '', `data-st="${i}"`);
    st += '</div>';
    let inv = '<div class="inv">';
    for (let i = 0; i < INV_MAX; i++) inv += slotHTML(P.inv[i], P.inv[i] ? 'inv:' + i : '', `data-pk="${i}"`);
    inv += '</div>';
    body.innerHTML = `<div class="hero"><div class="col"><h3>Stash <span class="dim">${P.stash.length}/${STASH_MAX} · click to take</span></h3>${st}</div><div class="col"><h3>Pack <span class="dim">${P.inv.length}/${INV_MAX} · click to store</span></h3>${inv}</div></div>`;
    body.querySelectorAll('[data-st]').forEach(el => el.addEventListener('click', () => { if (P.stash[+el.dataset.st]) { fromStash(+el.dataset.st); rerender(); } }));
    body.querySelectorAll('[data-pk]').forEach(el => el.addEventListener('click', () => { if (P.inv[+el.dataset.pk]) { toStash(+el.dataset.pk); rerender(); } }));
  });
}

// ---------- bounty board ----------
export function openBoard() {
  const B = bountyState();
  openCraft('The Bounty Board', 'Notices posted by the Hearthmere watch', 'board', body => {
    const act = B.active.map((a, i) => {
      const b = BY_ID[a.id], ready = bountyReady(a);
      return `<div class="rrow ${ready ? 'ready' : ''}"><div class="rn"><b>${esc(b.name)}</b><span>${esc(bountyProgress(a))} · reward ${b.gold} gold</span></div>
        <div class="rb"><button class="btn sm" data-turn="${i}" ${ready ? '' : 'disabled'}>${b.bring ? 'Hand over' : 'Claim'}</button></div></div>`;
    }).join('') || '<div class="dim">No bounties taken.</div>';
    const off = B.offers.map(id => {
      const b = BY_ID[id];
      return `<div class="rrow"><div class="rn"><b>${esc(b.name)}</b><span>Reward ${b.gold} gold · ${Object.keys(b.xp).map(k => k[0].toUpperCase() + k.slice(1)).join(', ')} experience</span></div>
        <div class="rb"><button class="btn sm" data-take="${id}" ${B.active.length < BOUNTY_MAX ? '' : 'disabled'}>Take</button></div></div>`;
    }).join('') || '<div class="dim">The board is bare. New notices soon.</div>';
    body.innerHTML = `<h3>Your bounties <span class="dim">${B.active.length}/${BOUNTY_MAX}</span></h3><div class="recipes">${act}</div>
      <h3>Posted notices <span class="dim">new notices in ${Math.max(1, Math.ceil(B.t / 60))} min · ${B.done || 0} completed</span></h3><div class="recipes">${off}</div>`;
    body.querySelectorAll('[data-take]').forEach(b => b.addEventListener('click', () => { acceptBounty(b.dataset.take); rerender(); }));
    body.querySelectorAll('[data-turn]').forEach(b => b.addEventListener('click', () => { turnInBounty(+b.dataset.turn); rerender(); }));
  });
}

// ---------- reforging (Brakka) ----------
let rfSel = -1;
export function openReforge() {
  rfSel = -1;
  openCraft('Reforging', 'Brakka reworks one property of a magic, rare, set or legendary item', 'reforge', body => {
    const it = P.inv[rfSel];
    let inv = '<div class="inv">';
    for (let i = 0; i < INV_MAX; i++) inv += slotHTML(P.inv[i], P.inv[i] ? 'inv:' + i : '', `data-rf="${i}" ${i === rfSel ? 'data-sel="1"' : ''}`);
    inv += '</div>';
    let right = '<div class="dim">Choose an item from your pack.</div>';
    if (it) {
      const c = reforgeCost(it);
      right = `<div class="tt-h" style="color:${RARITY[it.rarity].color}">${esc(it.name)}</div><div class="dim">Item level ${it.ilvl} · costs ${c.iron} iron ore and ${c.gold} gold</div>
        <div class="recipes">${it.affixes.map((a, i) => `<div class="rrow ${canReforge(it, i) ? '' : 'locked'}"><div class="rn"><span>${esc(AFFIX[a.k].t(a.v))}</span></div><div class="rb"><button class="btn sm" data-af="${i}" ${canReforge(it, i) && P.mats.iron >= c.iron && P.gold >= c.gold ? '' : 'disabled'}>Reforge</button></div></div>`).join('') || '<div class="dim">This item has nothing to rework.</div>'}</div>
        ${it.uniq ? '<div class="dim">On a legendary, only its last, random property can be reworked.</div>' : ''}`;
    }
    body.innerHTML = `<p class="dlgtext">"Pick a piece and point at what you don't like. Can't promise what comes out, but it'll be different." The new property is chosen at random and rolled for the item's level.</p>
      <div class="hero"><div class="col"><h3>Pack</h3>${inv}${matsHTML()}</div><div class="col"><h3>Rework</h3>${right}</div></div>`;
    body.querySelectorAll('[data-rf]').forEach(el => el.addEventListener('click', () => { const i = +el.dataset.rf; if (P.inv[i] && P.inv[i].rarity > 0) { rfSel = i; sfx('click'); rerender(); } else if (P.inv[i]) { sfx('deny'); emit('msg', 'Common items have nothing to reforge.', 'warn'); } }));
    body.querySelectorAll('[data-af]').forEach(b => b.addEventListener('click', () => { reforge(P.inv[rfSel], +b.dataset.af); rerender(); }));
  });
}

// ---------- the standing stones ----------
export function openStones() {
  const cur_ = P.blessing ? BLESS[P.blessing].name : null;
  const choose = k => () => {
    if (P.blessing === k) { closeUI(); return; }
    P.blessing = k; recalc(); save(); sfx('legend');
    emit('msg', `The ${BLESS[k].name} walks with you: ${BLESS[k].desc}.`, 'lvl');
    closeUI();
  };
  dialog('The Heartstone', 'The Ninefold Stones', `Three runes are cut into the heartstone: an ox, an owl and a hare. Each glows faintly under your palm. Only one blessing can walk with you at a time; choosing another sends the first back to sleep.${cur_ ? ` You carry the ${cur_}.` : ''}`,
    [...Object.entries(BLESS).map(([k, b]) => [`${b.name}: ${b.desc}${P.blessing === k ? ' (yours)' : ''}`, choose(k)]), ['Leave the stones be', closeUI]]);
}

// ---------- lore ----------
export function showLore(id) { const L = LORE[id]; dialog(L.title, L.where, L.text, [['Close', closeUI]]); }

// ---------- villagers ----------
const RUMOURS = [
  'They say the old Warden still keeps his fire lit, down under the barrow. Some nights you can smell the smoke from the road.',
  'A hunter swears he saw a wolf the size of a pony by the old den, north of the barrow road. Captain Hollis has a notice up for it.',
  'Odd thing about the quarry. Every so often the seams split and fire comes boiling out of them. Wisps, the miners call them.',
  'Fenn says the glimmerfin only rise at night, on the far side of the mere. Brave man, fishing out there in the dark.',
  'There are shrines hidden all over the valley, older than the village. Sister Ilse knows more about them than she lets on.',
  'If you find a chest wrapped in chains, think twice. The cursed ones bite back, but what is inside is worth it, or so I hear.',
  'Nights are worse than they used to be. The dead walk the roads after dark, but the beasts carry better spoils too.',
];
const BARKS = {
  Pell: ['Good soil, this. Shame about the wolves.', 'If you see my goat, she answers to nothing and bites everyone.'],
  Marta: ['Mind the mud by the well. Some of us just swept.', 'Tamsin\'s stew is the only reason I have not left this village.'],
  Oswin: ['When I was young the watchfires burned on every hill. You could read by them at midnight.', 'My knees say rain is coming. My knees are never wrong.'],
  Bree: ['Are you a real warden? Can I hold your sword? Just for a second?', 'I found a shiny rock by the mere! Fenn says it is just a rock.'],
  Garrick: ['Strong back, weak pay. That is farm work.', 'Brakka owes me a hinge. Brakka always owes somebody a hinge.'],
  Ysolde: ['The chapel bell rang by itself last winter. Nobody talks about it.', 'Wren gave me a tonic for my cough. Now I cannot taste anything, but the cough is gone.'],
};
function sellFish() {
  let g = 0; for (const k of ['perch', 'trout', 'eel', 'glimmer']) { g += (P.mats[k] || 0) * MAT[k].price; P.mats[k] = 0; }
  if (!g) { sfx('deny'); emit('msg', 'You have no raw fish to sell.', 'warn'); return; }
  P.gold += g; sfx('coin'); emit('msg', `Fenn buys your catch for ${g} gold.`); emit('inv'); save();
}
export function openTalkExtra(id) {
  const n = G.npcs.find(x => x.id === id);
  const bye = ['Farewell', closeUI];
  const qo = questOpts(id, () => openTalkExtra(id));
  let first = true; // quest choices go on the greeting only, not on the follow-up pages
  const dialog = (a, b, c, o) => { const extra = first ? qo : []; first = false; return dialogUI(a, b, c, [...extra, ...o]); };
  if (id === 'innkeep') return dialog('Tamsin', 'The Drowsy Lantern', 'Welcome in, warden. Cook what you catch on my hearth out front; it burns less than any campfire. And if you are too tired to cook, I keep a pot of roast hare going.',
    [['Cook at the hearth', () => openCook('hearth')], ['Buy 3 Roast Hare (30 gold)', () => { if (P.gold < 30) { sfx('deny'); emit('msg', 'Not enough gold.', 'warn'); return; } P.gold -= 30; P.food.hare = (P.food.hare || 0) + 3; sfx('coin'); emit('msg', 'Tamsin wraps up three roast hares. Press C to eat.'); emit('inv'); openTalkExtra(id); }],
      ['Heard any rumours?', () => dialog('Tamsin', 'The Drowsy Lantern', pick(RUMOURS), [['Another', () => openTalkExtra(id)], bye])], bye]);
  if (id === 'herbalist') return dialog('Wren', 'Herbalist', 'Careful of the cauldron, it bites. Bring me herbs and I will show you how to brew them: draughts for wounds and weariness, and elixirs that make a warden something more.',
    [['Brew at the cauldron', openBrew], ['Where do herbs grow?', () => dialog('Wren', 'Herbalist', LORE.primer.text, [['Back', () => openTalkExtra(id)], bye])], bye]);
  if (id === 'fisher') return dialog('Fenn', 'Fisher', 'The shallows on this side give perch, and trout once you have the knack. The far shore is deep water: bog eels, and the glimmerfin after dark. Do not go out there until your hands know the line.',
    [['Sell my raw fish', () => { sellFish(); openTalkExtra(id); }], ['Read the almanac', () => dialog(LORE.almanac.title, LORE.almanac.where, LORE.almanac.text, [['Back', () => openTalkExtra(id)], bye])], bye]);
  if (id === 'captain') return dialog('Captain Hollis', 'Hearthmere watch', 'The watch is three tired people and a bell. Anything you can do out there, I will pay for. Notices are on the board. And if that bell rings at night, it means wolves: come running.',
    [['See the bounty board', openBoard], bye]);
  if (id === 'priest') {
    const hidden = SHRINES.filter(s => !(P.shrines[s.id] || {}).found);
    return dialog('Sister Ilse', 'Chapel of the Vigil', 'The shrines of the valley were old when the first watchfire was lit. Pray at one and it lends you its strength for a time, then sleeps to gather more.',
      [['Where are the shrines?', () => dialog('Sister Ilse', 'Chapel of the Vigil', hidden.length ? `You have found ${shrinesFound()} of ${SHRINES.length}. ${hidden.map(s => `One lies ${s.hint}.`).join(' ')}` : 'You have found every shrine in the valley. The old powers know your name now.', [['Back', () => openTalkExtra(id)], bye])],
        ['Tell me of the Vigil', () => showLore('vigil')], bye]);
  }
  if (id.startsWith('watch')) return dialog(n ? n.name : 'Watch', 'Night watch', pick(['Keep to the lanterns. The dark is thicker past the palisade.', 'Quiet night so far. I hate quiet nights.', 'If you hear the bell, wolves. Come running.']), [bye]);
  if (id.startsWith('v:')) {
    const name = id.slice(2);
    if (n) n.talkT = 6;
    return dialog(name, 'Hearthmere', Math.random() < 0.5 ? pick(BARKS[name] || RUMOURS) : pick(RUMOURS), [bye]);
  }
}

// ---------- the diary & journal pages ----------
export function diaryHTML() {
  const tiers = DIARY.map((T, i) => {
    const done = tierDone(i), claimed = !!P.diary.claimed[i], n = T.tasks.filter((t, j) => P.diary.done[i + ':' + j]).length;
    return `<div class="jq diary"><div class="jn">${esc(T.tier)} <span>${n}/${T.tasks.length}</span></div>
      <ul>${T.tasks.map(([t], j) => `<li class="${P.diary.done[i + ':' + j] ? 'ok' : ''}">${esc(t)}</li>`).join('')}</ul>
      <div class="jo">Reward: ${esc(T.reward)}</div>
      ${done ? (claimed ? '<div class="dim">Reward claimed.</div>' : `<button class="btn sm" data-claim="${i}">Claim reward</button>`) : ''}</div>`;
  }).join('');
  const bl = P.blessing ? BLESS[P.blessing] : null;
  return `<div class="journal"><div class="dim">The Gloamreach Diary records what a true warden of the valley has done. Finish a tier to claim its reward. · Blessing: ${bl ? esc(bl.name) : 'none'} · Shrines ${shrinesFound()}/${SHRINES.length} · Lore ${loreCount()}/${Object.keys(LORE).length}</div>${tiers}</div>`;
}
export function journalExtraHTML() {
  const B = P.bounty;
  let h = '';
  if (B && B.active.length) h += `<h3>Bounties</h3>${B.active.map(a => `<div class="jq"><div class="jn">${esc(BY_ID[a.id].name)}${bountyReady(a) ? ' <span>Ready</span>' : ''}</div><div class="jo">${esc(bountyProgress(a))}. ${bountyReady(a) ? 'Return to the bounty board in Hearthmere.' : ''}</div></div>`).join('')}`;
  const maps = Object.entries(MAPS).filter(([k]) => P.maps[k]);
  if (maps.length) h += `<h3>Treasure maps</h3>${maps.map(([k, m]) => `<div class="jq ${P.maps[k] === 2 ? 'done' : ''}"><div class="jn">${esc(m.name)}${P.maps[k] === 2 ? ' <span>Dug up</span>' : ''}</div><div class="jd">${esc(m.riddle)}</div>${P.maps[k] === 1 ? '<div class="jo">The red X on your map marks the area.</div>' : ''}</div>`).join('')}`;
  const lore = Object.entries(LORE).filter(([k]) => P.lore[k]);
  h += `<h3>Lore <span class="dim">${lore.length}/${Object.keys(LORE).length} found</span></h3>${lore.length ? `<div class="chips">${lore.map(([k, l]) => `<button class="chip" data-lore="${k}">${esc(l.title)}</button>`).join('')}</div>` : '<div class="dim">Books, notes and carvings you read are kept here.</div>'}`;
  return h;
}
export function wireJournalExtra(body, rerenderBook) {
  body.querySelectorAll('[data-claim]').forEach(b => b.addEventListener('click', () => { claimDiary(+b.dataset.claim); rerenderBook(); }));
  body.querySelectorAll('[data-lore]').forEach(b => b.addEventListener('click', () => { closeUI(); showLore(b.dataset.lore); }));
}
