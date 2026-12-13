// HUD, menus, dialogue, trading, forging, the passive tree and the map
import { G, on, emit, esc, fmt, clamp, rr, ri, wrapAngle } from './util.js';
import { P, S, SKILLS, lvl, xpFor, combatLevel, PT, STAT_TEXT, passivePoints, canAllocate, allocate, resetPassives, equip, unequip, sellItem, MAT, QUESTS, nextQuest, acceptQuest, turnIn, save, addXp, addItem, compareItem, INV_MAX, recalc } from './game.js';
import { itemIcon, tooltip, RARITY, SLOT_NAME, makeItem, makeLegendary, AFFIX } from './items.js';
import { FOOD, foodCount, ELIXIR, drinkElixir, eatFood, MAPS, SHRINES, bountyProgress, bountyReady, BY_ID, bump } from './content.js';
import { questOpts, sideTarget, activeSQ, objective, sqReady, sideJournalHTML, questTargets } from './quests.js';
import { openTalkExtra, diaryHTML, journalExtraHTML, wireJournalExtra, openReforge, openCook } from './panels.js';
import { LOC, W, GW, SIZE, DX, BARROW, CAVE } from './world.js';
import { SPELLS, player as pl, refreshWeapon, respawn, costOf, cdOf } from './player.js';
import { dropItem } from './loot.js';
import { sfx, setVolumes } from './audio.js';
import * as fx from './fx.js';

const $ = id => document.getElementById(id);
export const IC = {
  food: '<svg viewBox="0 0 48 48"><path d="M6 26c6-10 22-14 34-4-4 2-5 4-5 6s1 4 5 6c-12 10-28 6-34-4z" fill="#c8823a" stroke="#3a2210" stroke-width="2"/><path d="M14 24c4-3 10-4 16-1" stroke="#ffd08a" stroke-width="2" fill="none"/><circle cx="12" cy="27" r="1.6" fill="#2a1408"/></svg>',
  firebolt: '<svg viewBox="0 0 48 48"><defs><radialGradient id="fb" cy=".7"><stop offset="0" stop-color="#fff4b0"/><stop offset=".5" stop-color="#ff9a2a"/><stop offset="1" stop-color="#a8240a"/></radialGradient></defs><path d="M24 4c3 9 13 12 11 25-1 8-6 13-11 13S12 37 13 29c1-6 5-7 5-13 4 3 4 7 4 9 3-6 0-14 2-21z" fill="url(#fb)"/></svg>',
  nova: '<svg viewBox="0 0 48 48"><g stroke="#bfe6ff" stroke-width="3" stroke-linecap="round"><path d="M24 5v38M7.5 14.5l33 19M7.5 33.5l33-19"/><path d="M24 11l-4-4M24 11l4-4M24 37l-4 4M24 37l4 4" stroke-width="2"/></g><circle cx="24" cy="24" r="5" fill="#e8f6ff"/></svg>',
  slam: '<svg viewBox="0 0 48 48"><path d="M14 6h16l-2 14h-12z" fill="#b9a07a" stroke="#3a2c1c" stroke-width="1.5"/><path d="M22 20v8" stroke="#6b4a2c" stroke-width="4"/><path d="M4 40h40M10 40l6-6 4 6 6-8 5 8 5-5 4 5" stroke="#e2c38a" stroke-width="2.5" fill="none"/></svg>',
  mend: '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17" fill="#2b4a1a" stroke="#c9e08a" stroke-width="2"/><path d="M24 13v22M13 24h22" stroke="#f2ffd0" stroke-width="6" stroke-linecap="round"/></svg>',
  storm: '<svg viewBox="0 0 48 48"><path d="M28 3L10 27h11l-4 18 21-26H26z" fill="#9fc8ff" stroke="#e8f2ff" stroke-width="1.5"/></svg>',
  hp: '<svg viewBox="0 0 48 48"><path d="M19 6h10v8c7 3 11 9 11 16 0 9-7 14-16 14S8 39 8 30c0-7 4-13 11-16z" fill="#7a1010" stroke="#d8c8b0" stroke-width="2"/><path d="M11 30c0-4 3-8 6-9" stroke="#ff8a8a" stroke-width="2" fill="none"/><rect x="18" y="3" width="12" height="5" rx="1" fill="#8a6a3a"/></svg>',
  mp: '<svg viewBox="0 0 48 48"><path d="M19 6h10v8c7 3 11 9 11 16 0 9-7 14-16 14S8 39 8 30c0-7 4-13 11-16z" fill="#1a2f8a" stroke="#d8c8b0" stroke-width="2"/><path d="M11 30c0-4 3-8 6-9" stroke="#9ab4ff" stroke-width="2" fill="none"/><rect x="18" y="3" width="12" height="5" rx="1" fill="#8a6a3a"/></svg>',
};
const SKI = {
  melee: '<path d="M38 6l4 4-22 22-4-4z" fill="#d9dde2"/><path d="M12 30l6 6M8 40l6-6" stroke="#c9a44a" stroke-width="4" stroke-linecap="round"/>',
  sorcery: '<path d="M24 4l5 13 14 1-11 9 4 14-12-8-12 8 4-14L5 18l14-1z" fill="#7fa2ff" stroke="#dfe8ff" stroke-width="1.5"/>',
  defence: '<path d="M24 4l16 6v12c0 10-7 17-16 22C15 39 8 32 8 22V10z" fill="#8fa6ba" stroke="#e8eef2" stroke-width="2"/><path d="M24 8v32" stroke="#56687a" stroke-width="3"/>',
  vitality: '<path d="M24 41S6 30 6 17c0-6 5-10 10-10 4 0 7 2 8 5 1-3 4-5 8-5 5 0 10 4 10 10 0 13-18 24-18 24z" fill="#d8383c" stroke="#ffc8c8" stroke-width="1.5"/>',
  woodcutting: '<path d="M12 42L34 12" stroke="#7a5532" stroke-width="5" stroke-linecap="round"/><path d="M28 6c9-1 14 6 12 13l-9-3-4-5z" fill="#cfd6dc" stroke="#555" stroke-width="1"/>',
  mining: '<path d="M14 42L30 18" stroke="#7a5532" stroke-width="5" stroke-linecap="round"/><path d="M10 14c10-8 24-8 30 4-10-4-20-4-30-4z" fill="#b8bec6" stroke="#555" stroke-width="1"/>',
  smithing: '<path d="M8 30h32l-4 6H12z" fill="#7a7e86"/><path d="M14 36h20v6H14z" fill="#55585e"/><path d="M28 8l10 10-4 4-10-10z" fill="#c9a44a"/><path d="M26 16L12 30" stroke="#7a5532" stroke-width="4" stroke-linecap="round"/>',
  fishing: '<path d="M6 26c6-9 20-12 30-4l6-6v20l-6-6C26 38 12 35 6 26z" fill="#5ab4d8" stroke="#dff4ff" stroke-width="1.5"/><circle cx="14" cy="25" r="2" fill="#0b2030"/>',
  cooking: '<path d="M8 22h32v6c0 8-7 14-16 14S8 36 8 28z" fill="#6a6e76" stroke="#d8dce2" stroke-width="1.5"/><path d="M4 22h40" stroke="#d8dce2" stroke-width="3" stroke-linecap="round"/><path d="M18 16c-2-3 2-5 0-9M26 16c-2-3 2-5 0-9" stroke="#e07a3a" stroke-width="2.5" fill="none" stroke-linecap="round"/>',
  alchemy: '<path d="M19 6h10v12l11 18c2 4 0 7-4 7H12c-4 0-6-3-4-7l11-18z" fill="#2a3a18" stroke="#e0f0c0" stroke-width="1.5"/><path d="M12 32h24l3 5c1 2 0 3-2 3H11c-2 0-3-1-2-3z" fill="#9ad04a"/><circle cx="21" cy="28" r="2" fill="#c8ff8a"/>',
};
const skIcon = id => `<svg viewBox="0 0 48 48">${SKI[id]}</svg>`;

// ---------- HUD ----------
const hud = {};
export function initUI() {
  for (const id of ['hud', 'lifeFill', 'lifeTxt', 'manaFill', 'manaTxt', 'stamFill', 'stam', 'bar', 'cbLvl', 'goldTxt', 'cstrip', 'target', 'tName', 'tFill', 'tLvl', 'zone', 'quest', 'xpdrops', 'prompt', 'cross', 'log', 'vign', 'boss', 'bossFill', 'bossName', 'lvlup', 'book', 'dialog', 'tip', 'pause', 'title', 'death', 'resume', 'trade', 'forge', 'craft', 'buffs', 'event', 'fade', 'mmC']) hud[id] = $(id);
  hud.bar.innerHTML = SPELLS.map((s, i) => `<div class="slot" data-sp="${i}" data-tip="sp${i}"><span class="k">${s.key}</span>${IC[s.id]}<div class="cd"></div></div>`).join('') +
    `<div class="sep"></div><div class="slot pot" data-tip="hp"><span class="k">Q</span>${IC.hp}<span class="n" id="hpN"></span><div class="cd"></div></div><div class="slot pot" data-tip="mp"><span class="k">R</span>${IC.mp}<span class="n" id="mpN"></span><div class="cd"></div></div><div class="slot pot" data-tip="food"><span class="k">C</span>${IC.food}<span class="n" id="foodN"></span><div class="cd"></div></div>`;
  hud.slots = [...hud.bar.querySelectorAll('.slot')];
  // compass ticks
  const marks = [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]];
  hud.cmarks = marks.map(([t, d]) => { const el = document.createElement('div'); el.className = 'm' + (t.length > 1 ? ' minor' : ''); el.textContent = t; hud.cstrip.appendChild(el); return { el, b: d * Math.PI / 180 }; });
  hud.cloc = Object.entries(LOC).map(([k, L]) => { const el = document.createElement('div'); el.className = 'm loc'; el.title = L.name; hud.cstrip.appendChild(el); return { el, L, k }; });
  hud.cqs = [];
  hud.cfoes = [];
  bindTips();
  // book tabs
  $('bookTabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { sfx('click'); openBook(b.dataset.tab); } });
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeUI()));
  wireMenus();
}

on('msg', (text, cls = '', rarity) => {
  const el = document.createElement('div');
  el.className = 'ln ' + cls;
  el.textContent = text;
  if (rarity !== undefined && cls === 'loot') el.style.color = RARITY[rarity].color;
  hud.log.appendChild(el);
  while (hud.log.children.length > 7) hud.log.firstChild.remove();
  setTimeout(() => el.classList.add('old'), 9000);
});
on('xp', (id, amt) => {
  if (amt < 1) return;
  const last = hud.xpdrops.lastElementChild;
  if (last && last.dataset.id === id && performance.now() - +last.dataset.t < 250) { last.dataset.v = +last.dataset.v + amt; last.querySelector('b').textContent = '+' + Math.round(+last.dataset.v); return; }
  const el = document.createElement('div'); el.className = 'xpd'; el.dataset.id = id; el.dataset.v = amt; el.dataset.t = performance.now();
  el.innerHTML = `${skIcon(id)}<b>+${Math.round(amt)}</b>`;
  hud.xpdrops.appendChild(el);
  setTimeout(() => el.remove(), 1800);
});
on('levelup', (id, L) => {
  const sk = SKILLS.find(s => s.id === id);
  showBanner(`<div class="lv-ic">${skIcon(id)}</div><div><div class="lv-t">Level up</div><div>Your ${esc(sk.name)} level is now <b>${L}</b>.</div></div>`);
  sfx('level');
  fx.fireworks(pl.pos.x, pl.pos.y, pl.pos.z);
  emit('msg', `${sk.name} is now level ${L}.`, 'lvl');
});
on('combatlevel', L => { emit('msg', `Combat level ${L}. A passive point awaits in your Passive Tree (Tab).`, 'lvl'); });
let bannerT;
function showBanner(html) { hud.lvlup.innerHTML = html; hud.lvlup.classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => hud.lvlup.classList.remove('show'), 3200); }
on('questdone', () => sfx('quest'));
on('quest', () => updateQuestTracker());
on('inv', () => { if (P.bounty && P.bounty.active.some(b => BY_ID[b.id].bring)) updateQuestTracker(); if (G.ui === 'book') renderBook(); if (G.ui === 'trade') renderTrade(); if (G.ui === 'forge') renderForge(); });
on('equip', () => refreshWeapon());
on('stats', () => { if (G.ui === 'book') renderBook(); });
on('hurt', () => { hud.vign.classList.remove('hit'); void hud.vign.offsetWidth; hud.vign.classList.add('hit'); });
on('death', () => { G.ui = 'death'; hud.death.classList.remove('hidden'); document.exitPointerLock?.(); });
on('talk', id => openTalk(id));
on('zonebanner', L => showZone(L));
on('lore', () => { if (G.ui === 'book') renderBook(); });
on('drop', it => dropItem(it, pl.pos.x, pl.pos.z));
let bossRef = null;
on('bossaggro', e => { bossRef = e; });

let zoneT = 0;
function showZone(L) {
  hud.zone.innerHTML = `<div class="zn">${esc(L.name)}</div><div class="zs">${esc(L.sub || '')}</div>`;
  hud.zone.classList.remove('show'); void hud.zone.offsetWidth; hud.zone.classList.add('show');
}

export function updateQuestTracker() {
  const q = QUESTS.find(q => P.quests[q.id] && P.quests[q.id].s !== 'done');
  const bl = (P.bounty ? P.bounty.active : []).map(a => `<div class="qo sm${bountyReady(a) ? ' ready' : ''}">${esc(BY_ID[a.id].name)}: ${esc(bountyReady(a) ? 'return to the board' : bountyProgress(a))}</div>`).join('');
  const sq = activeSQ().sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0)).slice(0, 3);
  const sh = sq.length ? `<div class="qh sm">Tasks</div>${sq.map(t => `<div class="qo sm${sqReady(t) ? ' ready' : ''}">${t.main ? '★ ' : ''}${esc(t.name)}: ${esc(objective(t))}</div>`).join('')}` : '';
  const bh = sh + (bl ? `<div class="qh sm">Bounties</div>${bl}` : '');
  if (!q) { const nq = nextQuest(); hud.quest.innerHTML = (nq ? `<div class="qh">New task</div><div class="qo">Speak with Elder Maren in Hearthmere</div>` : '') + bh; return; }
  const st = P.quests[q.id];
  let obj;
  if (st.s === 'ready') obj = 'Return to Elder Maren';
  else if (q.gather) obj = `Logs ${st.c.logs}/${q.gather.logs} · Ore ${st.c.ore}/${q.gather.ore}`;
  else obj = `Slay ${q.kill === 'boss' ? 'the Ashen Warden' : ({ wolf: 'Duskfangs', ghoul: 'Mire Ghouls', skeleton: 'Bonewalkers' })[q.kill]} ${st.c}/${q.n}`;
  hud.quest.innerHTML = `<div class="qh">${esc(q.name)}</div><div class="qo${st.s === 'ready' ? ' ready' : ''}">${esc(obj)}</div>` + bh;
}

let hudT = 0;
export function updateHUD(dt) {
  if (!G.started) return;
  const lf = clamp(pl.life / S.maxLife, 0, 1), mf = clamp(pl.mana / S.maxMana, 0, 1);
  hud.lifeFill.style.transform = `translateY(${(1 - lf) * 100}%)`;
  hud.manaFill.style.transform = `translateY(${(1 - mf) * 100}%)`;
  hud.stamFill.style.transform = `scaleX(${clamp(pl.stam / S.maxStam, 0, 1)})`;
  hud.stam.classList.toggle('full', pl.stam >= S.maxStam - 0.5);
  hud.vign.style.setProperty('--low', lf < 0.3 ? (0.3 - lf) / 0.3 : 0);
  // compass
  const heading = -pl.yaw, half = hud.cstrip.clientWidth / 2, span = 1.6;
  const placeM = (el, b) => {
    const rel = wrapAngle(b - heading);
    if (Math.abs(rel) > span) { el.style.display = 'none'; return; }
    el.style.display = 'block'; el.style.left = (half + rel / span * half) + 'px';
    el.style.opacity = 1 - Math.pow(Math.abs(rel) / span, 3);
  };
  for (const m of hud.cmarks) placeM(m.el, m.b);
  for (const m of hud.cloc) {
    if (!P.found[m.k]) { m.el.style.display = 'none'; continue; }
    const d = Math.hypot(m.L.x - pl.pos.x, m.L.z - pl.pos.z);
    if (d < m.L.r * 0.5) { m.el.style.display = 'none'; continue; }
    placeM(m.el, Math.atan2(m.L.x - pl.pos.x, -(m.L.z - pl.pos.z)));
  }
  const qts = questTargets();
  qts.forEach((t, i) => {
    let el = hud.cqs[i]; if (!el) { el = document.createElement('div'); hud.cstrip.appendChild(el); hud.cqs.push(el); }
    if (el.dataset.k !== t.kind) { el.dataset.k = t.kind; el.className = 'm q ' + t.kind; }
    el.title = t.name;
    if (Math.hypot(t.x - pl.pos.x, t.z - pl.pos.z) > 6) placeM(el, Math.atan2(t.x - pl.pos.x, -(t.z - pl.pos.z))); else el.style.display = 'none';
  });
  for (let i = qts.length; i < hud.cqs.length; i++) hud.cqs[i].style.display = 'none';
  mmT -= dt; if (mmT <= 0) { mmT = 0.08; drawMini(); }
  let fi = 0;
  for (const e of G.enemies) {
    if (e.dead || (e.state !== 'chase' && e.state !== 'windup' && e.state !== 'cast' && e.state !== 'slam' && e.state !== 'recover')) continue;
    if (Math.hypot(e.pos.x - pl.pos.x, e.pos.z - pl.pos.z) > 40) continue;
    let el = hud.cfoes[fi]; if (!el) { el = document.createElement('div'); el.className = 'm foe'; hud.cstrip.appendChild(el); hud.cfoes.push(el); }
    placeM(el, Math.atan2(e.pos.x - pl.pos.x, -(e.pos.z - pl.pos.z))); fi++;
  }
  for (let i = fi; i < hud.cfoes.length; i++) hud.cfoes[i].style.display = 'none';
  // target / boss
  const t = pl.target;
  if (bossRef && (bossRef.dead || bossRef.state === 'idle' || bossRef.state === 'return' || Math.hypot(bossRef.pos.x - pl.pos.x, bossRef.pos.z - pl.pos.z) > 55)) bossRef = null;
  hud.boss.classList.toggle('hidden', !bossRef);
  if (bossRef) hud.bossFill.style.transform = `scaleX(${bossRef.hp / bossRef.maxHp})`;
  if (t && t !== bossRef) {
    hud.target.classList.remove('hidden');
    if (hud.target.dataset.id !== String(t.g.id)) { hud.target.dataset.id = t.g.id; hud.tName.textContent = t.name; hud.tName.className = t.elite ? (t.elite.tier === 2 ? 'rare' : 'champ') : ''; hud.tLvl.textContent = 'Level ' + t.lvl + (t.elite ? ' · ' + t.elite.aff.join(', ') : ''); }
    hud.tFill.style.transform = `scaleX(${t.hp / t.maxHp})`;
  } else hud.target.classList.add('hidden');
  // prompt
  const f = pl.focus;
  const ptxt = f && !pl.action ? f.label : pl.action ? (pl.action.label || (pl.action.kind === 'tree' ? 'Chopping… (move to stop)' : 'Mining… (move to stop)')) : '';
  if (hud.prompt.dataset.t !== ptxt) { hud.prompt.dataset.t = ptxt; hud.prompt.innerHTML = ptxt ? (pl.action ? esc(ptxt) : `<kbd>E</kbd> ${esc(ptxt)}`) : ''; }
  hud.cross.classList.toggle('on', !!t || !!f);
  // hotbar
  for (let i = 0; i < SPELLS.length; i++) {
    const sp = SPELLS[i], el = hud.slots[i];
    const cd = Math.max(0, pl.cds[sp.id] || 0) / cdOf(sp);
    el.style.setProperty('--p', cd);
    el.classList.toggle('off', (sp.res === 'mana' ? pl.mana : pl.stam) < costOf(sp) || (!!sp.req && lvl('sorcery') < sp.req));
  }
  hud.slots[SPELLS.length].style.setProperty('--p', Math.max(0, pl.potCd) / 1.5);
  hud.slots[SPELLS.length + 1].style.setProperty('--p', Math.max(0, pl.potCd) / 1.5);
  hud.slots[SPELLS.length + 2].style.setProperty('--p', Math.max(0, pl.foodCd || 0) / 1.2);
  hudT -= dt;
  if (hudT <= 0) {
    hudT = 0.2;
    hud.lifeTxt.textContent = `${Math.ceil(pl.life)} / ${S.maxLife}`;
    hud.manaTxt.textContent = `${Math.floor(pl.mana)} / ${S.maxMana}`;
    $('hpN').textContent = P.pots.hp; $('mpN').textContent = P.pots.mp; $('foodN').textContent = foodCount();
    hud.slots[SPELLS.length + 2].classList.toggle('off', !foodCount());
    hud.buffs.innerHTML = (P.buffs || []).map((b, i) => `<div class="buff" data-tip="buff:${i}" style="--c:${b.col};--k:${Math.max(0, b.t / b.max)}"><span>${esc(b.name.replace(/^(Shrine of |Elixir of (the )?|Stone of the )/, ''))}</span><i>${b.t >= 60 ? Math.ceil(b.t / 60) + 'm' : Math.ceil(b.t) + 's'}</i></div>`).join('');
    const ev = G.event;
    hud.event.classList.toggle('hidden', !ev);
    if (ev) hud.event.innerHTML = `<div class="et">${esc(ev.title)}</div><div class="es">${esc(ev.text(ev))}</div>`;
    const pts = passivePoints();
    hud.cbLvl.innerHTML = `Combat ${combatLevel()}${pts > 0 ? ` · <span class="pts">${pts} passive point${pts > 1 ? 's' : ''} (Tab)</span>` : ''}`;
    hud.goldTxt.textContent = fmt(P.gold) + ' gold';
    // discovery
    for (const [k, L] of Object.entries(LOC)) {
      if (Math.hypot(L.x - pl.pos.x, L.z - pl.pos.z) < L.r * 0.75) {
        if (!P.found[k]) { P.found[k] = true; showZone(L); emit('msg', `Discovered: ${L.name}`, 'lvl'); addXp('vitality', 60); sfx('quest'); save(); }
        if (G.zone !== k) { G.zone = k; if (P.found[k] && G.zoneShown !== k) { G.zoneShown = k; showZone(L); } }
      } else if (G.zone === k && Math.hypot(L.x - pl.pos.x, L.z - pl.pos.z) > L.r) G.zone = null;
    }
  }
}

// ---------- tooltips ----------
let tipSrc = null;
function bindTips() {
  document.addEventListener('mousemove', e => {
    if (!tipSrc) return;
    const t = hud.tip, w = t.offsetWidth, h = t.offsetHeight;
    let x = e.clientX + 18, y = e.clientY + 14;
    if (x + w > innerWidth - 8) x = e.clientX - w - 18;
    if (y + h > innerHeight - 8) y = innerHeight - h - 8;
    t.style.transform = `translate(${Math.max(8, x)}px,${Math.max(8, y)}px)`;
  });
  document.addEventListener('mouseover', e => {
    const el = e.target.closest('[data-tip]');
    if (!el) { hideTip(); return; }
    const html = tipFor(el.dataset.tip, el);
    if (!html) { hideTip(); return; }
    tipSrc = el; hud.tip.innerHTML = html; hud.tip.classList.remove('hidden');
  });
}
function hideTip() { tipSrc = null; hud.tip.classList.add('hidden'); }
function tipFor(k, el) {
  if (k.startsWith('sp')) { const s = SPELLS[+k.slice(2)]; return `<div class="tt-h">${esc(s.name)}</div><div class="tt-b">Key ${s.key} · ${s.cost} ${s.res === 'mana' ? 'mana' : 'stamina'} · ${s.cd}s cooldown</div><div class="tt-a">${esc(s.desc)}</div>`; }
  if (k === 'hp') return `<div class="tt-h">Healing Draught</div><div class="tt-a">Restores 55% of life over 2.5 seconds. You carry ${P.pots.hp}.</div>`;
  if (k === 'mp') return `<div class="tt-h">Mana Draught</div><div class="tt-a">Restores 60% of mana over 2.5 seconds. You carry ${P.pots.mp}.</div>`;
  if (k === 'food') { const have = Object.entries(FOOD).filter(([f]) => P.food[f] > 0); return `<div class="tt-h">Food</div><div class="tt-a">Press C to eat the meal that best fits your wounds. Food heals over 6 seconds.</div><div class="tt-s">${have.map(([f, d]) => `<div>${esc(d.name)} ×${P.food[f]} <b>heals ${d.heal}</b></div>`).join('') || '<div>No cooked food. Cook fish or meat at a fire.</div>'}</div>`; }
  if (k.startsWith('elx:')) { const e = ELIXIR[k.slice(4)]; return `<div class="tt-h">${esc(e.name)}</div><div class="tt-a">${esc(e.desc)}</div><div class="tt-dim">Click to drink</div>`; }
  if (k.startsWith('fd:')) { const f = FOOD[k.slice(3)]; return `<div class="tt-h">${esc(f.name)}</div><div class="tt-a">Heals ${f.heal} life over 6 seconds. Click or press C to eat.</div>`; }
  if (k.startsWith('buff:')) { const b = P.buffs[+k.slice(5)]; return b ? `<div class="tt-h">${esc(b.name)}</div><div class="tt-a">${Object.entries(b.stats).map(([s, v]) => `<div>${esc(STAT_TEXT[s] ? STAT_TEXT[s](v) : s === 'xpPct' ? `+${v}% experience` : s === 'gold' ? `+${v}% gold found` : s === 'mf' ? 'Finer item drops' : s)}</div>`).join('')}</div><div class="tt-dim">${Math.ceil(b.t)} seconds left</div>` : ''; }
  if (k.startsWith('st:')) { const it = P.stash[+k.slice(3)]; return it ? tooltip(it, compareItem(it), P.eq) + '<div class="tt-dim">Click to take</div>' : ''; }
  if (k.startsWith('inv:')) { const it = P.inv[+k.slice(4)]; return it ? tooltip(it, compareItem(it), P.eq) + `<div class="tt-dim">${G.ui === 'trade' ? 'Click to sell' : G.ui === 'craft' ? (G.craftMode === 'stash' ? 'Click to store' : 'Click to choose') : 'Click to equip · Right-click to drop'}</div>` : ''; }
  if (k.startsWith('eq:')) { const it = P.eq[k.slice(3)]; return it ? tooltip(it, null, P.eq) + '<div class="tt-dim">Click to unequip</div>' : `<div class="tt-h">${SLOT_NAME[k.slice(3)]}</div><div class="tt-dim">Empty</div>`; }
  if (k.startsWith('shop:')) { const it = shop.stock[+k.slice(5)]; return it ? tooltip(it, compareItem(it), P.eq) + `<div class="tt-dim">Buy for ${it.value * 4} gold</div>` : ''; }
  if (k.startsWith('sk:')) {
    const id = k.slice(3), sk = SKILLS.find(s => s.id === id), L = lvl(id), xp = P.xp[id] || 0;
    return `<div class="tt-h">${sk.name} ${L}</div><div class="tt-a">${esc(sk.desc)}</div><div class="tt-s"><div>Experience <b>${fmt(Math.floor(xp))}</b></div>${L < 99 ? `<div>Next level at <b>${fmt(xpFor(L + 1))}</b></div><div>Remaining <b>${fmt(Math.ceil(xpFor(L + 1) - xp))}</b></div>` : ''}</div>`;
  }
  if (k.startsWith('pt:')) {
    const n = PT[+k.slice(3)];
    const lines = Object.entries(n.stats).map(([s, v]) => `<div>${esc(STAT_TEXT[s](v))}</div>`).join('') || '<div>Your journey begins here.</div>';
    const st = P.passives.includes(n.id) ? 'Allocated' : canAllocate(n.id) ? 'Click to allocate' : passivePoints() > 0 ? 'Not connected' : 'No points available';
    return `<div class="tt-h" style="color:${n.kind === 'key' ? '#ff9a3a' : n.kind === 'notable' ? '#f3d250' : '#e8dcc0'}">${esc(n.name)}</div><div class="tt-b">${n.kind === 'key' ? 'Keystone' : n.kind === 'notable' ? 'Notable' : n.kind === 'start' ? 'Start' : 'Passive'}</div><div class="tt-a">${lines}</div><div class="tt-dim">${st}</div>`;
  }
  if (k.startsWith('mat:')) { const m = MAT[k.slice(4)]; const use = { ore: 'Used at the forge.', food: 'Cook it at a fire, or sell it.', herb: 'Brewed at Wren\'s cauldron.', hide: 'Brakka works it into leather armour.' }[m.cat]; return `<div class="tt-h">${m.name}</div><div class="tt-a">${use} Odo buys it for ${m.price} gold each.</div>`; }
  return '';
}

// ---------- panels ----------
export function openUI(name) {
  G.ui = name; G.paused = true;
  pl.mouseDown = pl.rmb = false;
  for (const k in pl) { }
  document.exitPointerLock?.();
  hud.hud.classList.add('dim');
}
export function closeUI() {
  if (G.ui === 'death') return;
  hideTip();
  for (const id of ['book', 'dialog', 'trade', 'forge', 'pause', 'craft']) hud[id].classList.add('hidden');
  G.ui = null; G.paused = false;
  hud.hud.classList.remove('dim');
  lockPointer();
}
export { dialog, hideTip, slotHTML, matsHTML };
export function lockPointer() {
  const c = document.getElementById('c');
  if (G.freeLook) { hud.resume.classList.add('hidden'); return; }
  try {
    const p = c.requestPointerLock();
    if (p && p.catch) p.catch(() => { if (!G.ui) hud.resume.classList.remove('hidden'); });
  } catch (e) { G.freeLook = true; }
  setTimeout(() => { if (!document.pointerLockElement && !G.ui && G.started && !G.freeLook) hud.resume.classList.remove('hidden'); }, 400);
}
// Tab opens the book on the page it was last left on, and closes it from any page.
export function toggleBook() {
  if (G.ui === 'book') { closeUI(); return; }
  if (G.ui) closeUI();
  openBook(bookTab);
}
let bookTab = 'hero';
function openBook(tab) {
  bookTab = tab;
  if (G.ui !== 'book') openUI('book');
  hud.book.classList.remove('hidden');
  document.querySelectorAll('#bookTabs [data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
  renderBook();
}
function renderBook() {
  const body = $('bookBody');
  if (bookTab === 'hero') body.innerHTML = heroHTML();
  else if (bookTab === 'skills') body.innerHTML = skillsHTML();
  else if (bookTab === 'tree') body.innerHTML = treeHTML();
  else if (bookTab === 'journal') body.innerHTML = journalHTML() + journalExtraHTML();
  else if (bookTab === 'diary') body.innerHTML = diaryHTML();
  else if (bookTab === 'map') { body.innerHTML = '<div class="mapwrap"><canvas id="mapC" width="700" height="700"></canvas></div><div class="tt-dim center">Locations appear once discovered. The gold marker shows your current task.</div>'; drawMap($('mapC')); }
  wireBook(body);
  wireJournalExtra(body, renderBook);
}
function slotHTML(it, tip, extra = '') {
  return it ? `<div class="islot r${it.rarity}" data-tip="${tip}" ${extra}>${itemIcon(it)}</div>` : `<div class="islot empty" data-tip="${tip}" ${extra}></div>`;
}
function invGrid(sellMode) {
  let h = '<div class="inv">';
  for (let i = 0; i < INV_MAX; i++) h += slotHTML(P.inv[i], P.inv[i] ? 'inv:' + i : '', `data-inv="${i}"`);
  return h + '</div>';
}
function matsHTML() {
  const mats = Object.entries(MAT).filter(([k, m]) => m.cat === 'ore' || P.mats[k] > 0).map(([k, m]) => `<span data-tip="mat:${k}"><i class="mi ${k} ${m.cat}"></i>${m.name} <b>${P.mats[k]}</b></span>`).join('');
  const food = Object.entries(FOOD).filter(([k]) => P.food[k] > 0).map(([k, f]) => `<span class="use" data-food="${k}" data-tip="fd:${k}"><i class="mi food"></i>${f.name} <b>${P.food[k]}</b></span>`).join('');
  const elx = Object.entries(ELIXIR).filter(([k]) => P.elix[k] > 0).map(([k, e]) => `<span class="use" data-elx="${k}" data-tip="elx:${k}"><i class="mi elx" style="background:${e.col}"></i>${e.name} <b>${P.elix[k]}</b></span>`).join('');
  return `<div class="mats">${mats}${food}${elx}<span><i class="mi hp"></i>Draughts <b>${P.pots.hp}</b>/<b>${P.pots.mp}</b></span><span class="gold"><i class="mi gold"></i><b>${fmt(P.gold)}</b> gold</span></div>`;
}
function heroHTML() {
  const eqs = [['amulet', 'helm', null], ['weapon', 'chest', 'offhand'], ['gloves', 'boots', 'ring']];
  const st = [
    ['Life', `${Math.ceil(pl.life)} / ${S.maxLife}`], ['Mana', `${Math.floor(pl.mana)} / ${S.maxMana}`], ['Stamina', S.maxStam], ['Armour', S.armor],
    ['Melee damage', `${Math.round(S.wdmg[0] * S.meleeMult)}–${Math.round(S.wdmg[1] * S.meleeMult)}`], ['Attacks per second', S.aps.toFixed(2)], ['Melee DPS', S.dps.toFixed(1)],
    ['Spell damage', Math.round(S.spellMult * 100) + '%'], ['Critical chance', S.crit.toFixed(0) + '%'], ['Critical damage', Math.round(S.critMult * 100) + '%'],
    ['Life regeneration', S.regen.toFixed(1) + '/s'], ['Mana regeneration', S.mregen.toFixed(1) + '/s'], ['Movement speed', Math.round(S.ms * 100) + '%'],
    ['Damage reduction', Math.round(S.dr * 100) + '%'], ['Life leech', (S.leech * 100).toFixed(1) + '%'],
    ...[['Evasion', S.evade, v => Math.round(v * 100) + '%'], ['Cooldown recovery', S.cdr, v => '+' + Math.round(v * 100) + '%'], ['Mana cost', S.mcost, v => '−' + Math.round(v * 100) + '%'],
      ['Thorns', S.thorns, v => v], ['Life on kill', S.lok, v => v], ['Mana on kill', S.mok, v => v]].filter(r => r[1] > 0).map(([a, v, fm]) => [a, fm(v)]),
  ];
  return `<div class="hero">
    <div class="col"><h3>Equipment</h3><div class="eqgrid">${eqs.flat().map(s => s ? `<div class="eqc"><div class="eql">${SLOT_NAME[s]}</div>${slotHTML(P.eq[s], 'eq:' + s, `data-eq="${s}"`)}</div>` : '<div></div>').join('')}</div>
      <h3>Attributes</h3><dl class="stats">${st.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl></div>
    <div class="col"><h3>Pack <span class="dim">${P.inv.length}/${INV_MAX}</span></h3>${invGrid()}${matsHTML()}
      <div class="hint">Click an item to equip it. Right-click to drop it. Odo the trader buys anything you don't need. Click food to eat it (or press C) and elixirs to drink them. Spare gear can wait in your stash by the well.</div></div></div>`;
}
function skillsHTML() {
  const total = SKILLS.reduce((a, s) => a + lvl(s.id), 0);
  return `<div class="skhead"><div><span class="big">${combatLevel()}</span> Combat level</div><div><span class="big">${total}</span> Total level</div></div>
  <div class="skgrid">${SKILLS.map(s => { const L = lvl(s.id), xp = P.xp[s.id] || 0, a = xpFor(L), b = xpFor(L + 1), k = L >= 99 ? 1 : (xp - a) / (b - a); return `<div class="sk" data-tip="sk:${s.id}"><div class="ski">${skIcon(s.id)}</div><div class="skn">${s.name}</div><div class="skl">${L}<span>/99</span></div><div class="skb"><i style="width:${(k * 100).toFixed(1)}%;background:${s.col}"></i></div></div>`; }).join('')}</div>
  <div class="hint">Skills rise by doing. Strike to train Melee, cast to train Sorcery, take hits to train Defence. Chop trees and mine veins with E, and forge gear at the Hearthmere forge.</div>`;
}
// the visible part of the tree; kept between renders so allocating a node does not reset the view
const TREE_FIT = { x: -22, y: -22, w: 44 };
const treeView = { ...TREE_FIT };
let tDrag = null, tSvg = null;
const setTreeView = () => { if (tSvg) tSvg.setAttribute('viewBox', `${treeView.x} ${treeView.y} ${treeView.w} ${treeView.w}`); };
addEventListener('pointermove', e => {
  if (!tDrag || !tSvg || !tSvg.isConnected) return;
  const dx = e.clientX - tDrag.x, dy = e.clientY - tDrag.y;
  if (!tDrag.moved && Math.hypot(dx, dy) < 5) return;
  tDrag.moved = true; hideTip();
  const k = treeView.w / tSvg.getBoundingClientRect().width;
  treeView.x = tDrag.vx - dx * k; treeView.y = tDrag.vy - dy * k; setTreeView();
});
addEventListener('pointerup', () => { if (tDrag && tDrag.moved && tSvg) { tSvg.dataset.dragged = '1'; const s_ = tSvg; setTimeout(() => { delete s_.dataset.dragged; }, 0); } tDrag = null; });
function wireTree(body) {
  const svg = body.querySelector('svg.tree'); if (!svg) return;
  tSvg = svg;
  const toTree = (cx, cy) => { const r = svg.getBoundingClientRect(); return [treeView.x + (cx - r.left) / r.width * treeView.w, treeView.y + (cy - r.top) / r.height * treeView.w]; };
  svg.addEventListener('wheel', e => {
    e.preventDefault();
    const [mx, my] = toTree(e.clientX, e.clientY);
    const w = clamp(treeView.w * (e.deltaY > 0 ? 1.15 : 1 / 1.15), 9, 48);
    treeView.x = mx - (mx - treeView.x) * w / treeView.w; treeView.y = my - (my - treeView.y) * w / treeView.w; treeView.w = w;
    setTreeView();
  }, { passive: false });
  svg.addEventListener('pointerdown', e => { if (e.button === 0) tDrag = { x: e.clientX, y: e.clientY, vx: treeView.x, vy: treeView.y, moved: false }; });
  const fit = body.querySelector('#ptFit'); if (fit) fit.addEventListener('click', () => { Object.assign(treeView, TREE_FIT); setTreeView(); sfx('click'); });
}
function treeHTML() {
  const pts = passivePoints();
  const col = { might: '#e0644a', arcana: '#6f98ff', fortitude: '#7fc26a', start: '#d4b06a' };
  let lines = '', nodes = '';
  const seen = new Set();
  for (const n of PT) for (const l of n.links) {
    const k = Math.min(n.id, l) + '-' + Math.max(n.id, l); if (seen.has(k)) continue; seen.add(k);
    const m = PT[l], on = P.passives.includes(n.id) && P.passives.includes(l);
    lines += `<line x1="${n.x}" y1="${n.y}" x2="${m.x}" y2="${m.y}" class="${on ? 'on' : ''}"/>`;
  }
  for (const n of PT) {
    const r = n.kind === 'key' ? 0.75 : n.kind === 'notable' ? 0.58 : n.kind === 'start' ? 0.7 : 0.36;
    const on = P.passives.includes(n.id), can = canAllocate(n.id);
    nodes += `<g class="pn ${on ? 'on' : ''} ${can ? 'can' : ''} ${n.kind}" data-pt="${n.id}" data-tip="pt:${n.id}"><circle cx="${n.x}" cy="${n.y}" r="${r + 0.18}" class="ring" style="stroke:${col[n.theme]}"/><circle cx="${n.x}" cy="${n.y}" r="${r}" class="core" style="${on ? `fill:${col[n.theme]}` : ''}"/></g>`;
  }
  const lab = (t, deg, r, c, cls = 'tl') => `<text x="${(Math.cos(deg * Math.PI / 180) * r).toFixed(2)}" y="${(Math.sin(deg * Math.PI / 180) * r + 0.25).toFixed(2)}" class="${cls}" fill="${c}">${t}</text>`;
  const labels = '<text x="0" y="-20.75" class="tl" fill="#e0644a">Might</text><text x="16.7" y="11.95" class="tl" fill="#6f98ff">Arcana</text><text x="-16.7" y="11.95" class="tl" fill="#7fc26a">Fortitude</text>' +
    lab('Spellsword', -30, 16.3, '#d4b06a', 'tl sm') + lab('Warding', 90, 16.3, '#d4b06a', 'tl sm') + lab('Juggernaut', 210, 16.3, '#d4b06a', 'tl sm');
  const v = treeView;
  return `<div class="treehead"><div><span class="big">${pts}</span> point${pts === 1 ? '' : 's'} to spend</div><div class="dim">Earn points from combat levels and completed quests. Allocate nodes connected to ones you own. Scroll to zoom, drag to move.</div><span class="tbtns"><button class="btn sm" id="ptFit">Show all</button><button class="btn sm" id="ptReset">Reset tree</button></span></div>
  <div class="treewrap"><svg viewBox="${v.x} ${v.y} ${v.w} ${v.w}" class="tree">${labels}${lines}${nodes}</svg></div>`;
}
function journalHTML() {
  const rows = { active: '', done: '' };
  QUESTS.forEach(q => {
    const st = P.quests[q.id];
    if (!st) return;
    const done = st.s === 'done';
    let obj = '';
    if (!done) obj = st.s === 'ready' ? 'Return to Elder Maren for your reward.' : q.gather ? `Gather logs ${st.c.logs}/${q.gather.logs} and ore ${st.c.ore}/${q.gather.ore}.` : `Progress ${st.c}/${q.n}. Head for ${LOC[q.target].name}.`;
    rows[done ? 'done' : 'active'] += `<div class="jq ${done ? 'done' : ''}"><div class="jn">${esc(q.name)}${done ? ' <span>Complete</span>' : ''}</div><div class="jd">${esc(q.intro)}</div>${obj ? `<div class="jo">${esc(obj)}</div>` : ''}</div>`;
  });
  return `<div class="journal">${rows.active || (rows.done ? '' : '<div class="dim">No quests yet. Elder Maren waits by the well in Hearthmere.</div>')}${sideJournalHTML('active')}${rows.done ? `<h3>Completed</h3>${rows.done}` : ''}${sideJournalHTML('done')}</div>`;
}
function wireBook(body) {
  body.querySelectorAll('[data-inv]').forEach(el => {
    el.addEventListener('click', () => { const i = +el.dataset.inv; if (!P.inv[i]) return; sfx('pickup'); equip(i); hideTip(); });
    el.addEventListener('contextmenu', e => { e.preventDefault(); const i = +el.dataset.inv; const it = P.inv[i]; if (!it) return; P.inv.splice(i, 1); dropItem(it, pl.pos.x, pl.pos.z); emit('inv'); hideTip(); });
  });
  body.querySelectorAll('[data-eq]').forEach(el => el.addEventListener('click', () => { if (P.eq[el.dataset.eq]) { sfx('click'); unequip(el.dataset.eq); hideTip(); } }));
  body.querySelectorAll('[data-pt]').forEach(el => el.addEventListener('click', () => { if (el.ownerSVGElement && el.ownerSVGElement.dataset.dragged) return; if (allocate(+el.dataset.pt)) { sfx('level'); renderBook(); } else sfx('deny'); }));
  wireTree(body);
  const rb = body.querySelector('#ptReset'); if (rb) rb.addEventListener('click', () => { resetPassives(); sfx('click'); renderBook(); });
  body.querySelectorAll('[data-food]').forEach(el => el.addEventListener('click', () => { eatFood(el.dataset.food); hideTip(); renderBook(); }));
  body.querySelectorAll('[data-elx]').forEach(el => el.addEventListener('click', () => { drinkElixir(el.dataset.elx); hideTip(); renderBook(); }));
}

// ---------- map ----------
let mapBase = null, mmBase = null;
const QCOL = { main: '#ffd24a', task: '#fff0b8', bounty: '#ff9a4a' };
function mapPicture() {
  if (!mapBase) {
    mapBase = document.createElement('canvas'); mapBase.width = mapBase.height = GW;
    const m = mapBase.getContext('2d'), img = m.createImageData(GW, GW);
    for (let i = 0; i < GW * GW; i++) {
      const x = i % GW, z = (i / GW) | 0;
      const hL = W.mapH ? 0 : 0;
      img.data[i * 4] = W.mapRGB[i * 3]; img.data[i * 4 + 1] = W.mapRGB[i * 3 + 1]; img.data[i * 4 + 2] = W.mapRGB[i * 3 + 2]; img.data[i * 4 + 3] = 255;
    }
    m.putImageData(img, 0, 0);
    mmBase = document.createElement('canvas'); mmBase.width = mmBase.height = GW;
    const mm = mmBase.getContext('2d'); mm.filter = 'sepia(0.35) saturate(0.85) contrast(1.05) brightness(0.9)'; mm.drawImage(mapBase, 0, 0);
  }
  return mapBase;
}
// ---------- minimap ----------
// Turns with you, so whatever is ahead is up. Outdoors it shows the valley; below ground, the halls you are in.
let mmT = 0;
const MM_SPAN = 70; // world units from the centre to the rim
function drawMini() {
  const cv = hud.mmC; if (!cv || !G.started) return;
  const ctx = cv.getContext('2d'), N = cv.width, c = N / 2, k = (c - 3) / MM_SPAN;
  const px = pl.pos.x, pz = pl.pos.z, under = px > DX;
  ctx.clearRect(0, 0, N, N);
  ctx.save();
  ctx.beginPath(); ctx.arc(c, c, c - 3, 0, 7); ctx.clip();
  ctx.fillStyle = under ? '#0c0907' : '#16120d'; ctx.fillRect(0, 0, N, N);
  ctx.translate(c, c); ctx.rotate(pl.yaw);
  const P2 = (x, z) => [(x - px) * k, (z - pz) * k];
  if (!under) {
    mapPicture();
    const u = GW / SIZE, R = MM_SPAN * 1.5;
    ctx.drawImage(mmBase, (px + SIZE / 2 - R) * u, (pz + SIZE / 2 - R) * u, R * 2 * u, R * 2 * u, -R * k, -R * k, R * 2 * k, R * 2 * k);
  } else if (W.underMap) {
    ctx.fillStyle = '#4a3b2a'; ctx.strokeStyle = '#8a7350'; ctx.lineWidth = 1.5;
    if (pz > 250) {
      ctx.beginPath(); for (const [x, z, r] of W.underMap.cave) { const [a, b] = P2(CAVE.x + x, CAVE.z + z); ctx.moveTo(a + r * k, b); ctx.arc(a, b, r * k, 0, 7); }
      ctx.fill();
    } else {
      for (const [x0, x1, z0, z1] of W.underMap.rooms) { const [a, b] = P2(BARROW.x + x0, BARROW.z + z0); ctx.fillRect(a, b, (x1 - x0) * k, (z1 - z0) * k); }
      ctx.beginPath(); for (const [x, z, r] of W.underMap.rings) { const [a, b] = P2(BARROW.x + x, BARROW.z + z); ctx.moveTo(a + r * k, b); ctx.arc(a, b, r * k, 0, 7); } ctx.fill();
    }
  }
  // people: gold ! or ? for anyone with work, pale dots for the rest
  for (const n of G.npcs) {
    if (n.hidden || (n.x > DX) !== under) continue;
    const [a, b] = P2(n.x, n.z); if (a * a + b * b > c * c) continue;
    const mk = n.id === 'elder' ? n.el.dataset.mark : (G.npcMark ? G.npcMark(n.id) : '');
    if (mk) { ctx.save(); ctx.translate(a, b); ctx.rotate(-pl.yaw); ctx.font = '900 15px Cinzel, serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText(mk, 0, 5); ctx.fillStyle = '#ffcf3a'; ctx.fillText(mk, 0, 5); ctx.restore(); }
    else { ctx.fillStyle = '#e8dcbc'; ctx.beginPath(); ctx.arc(a, b, 2.4, 0, 7); ctx.fill(); }
  }
  // creatures: red, champions orange, prey brown
  for (const e of G.enemies) {
    if (e.dead || !e.g.visible) continue;
    const [a, b] = P2(e.pos.x, e.pos.z); if (a * a + b * b > c * c) continue;
    ctx.fillStyle = e.def.passive ? '#a0825a' : e.def.boss ? '#ff3020' : e.elite ? '#ff9a2a' : '#e0402e';
    ctx.beginPath(); ctx.arc(a, b, e.def.boss ? 5 : e.elite ? 3.6 : 2.6, 0, 7); ctx.fill();
  }
  // quest targets; those out of range sit on the rim
  for (const t of questTargets().slice().reverse()) {
    let [a, b] = P2(t.x, t.z); const d = Math.hypot(a, b), lim = c - 11;
    if (d > lim) { a *= lim / d; b *= lim / d; }
    const s_ = t.kind === 'main' ? 6.5 : 5;
    ctx.save(); ctx.translate(a, b); ctx.rotate(-pl.yaw);
    ctx.fillStyle = QCOL[t.kind]; ctx.strokeStyle = '#2a1e06'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -s_); ctx.lineTo(s_ * 0.8, 0); ctx.lineTo(0, s_); ctx.lineTo(-s_ * 0.8, 0); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
  }
  ctx.restore();
  // you, always pointing up
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(c, c - 7); ctx.lineTo(c + 5, c + 6); ctx.lineTo(c, c + 3); ctx.lineTo(c - 5, c + 6); ctx.closePath(); ctx.fill(); ctx.stroke();
  // north on the rim
  const nx = c + Math.sin(pl.yaw) * (c - 10), ny = c - Math.cos(pl.yaw) * (c - 10);
  ctx.font = '700 12px Cinzel, serif'; ctx.textAlign = 'center'; ctx.lineWidth = 3; ctx.strokeStyle = '#000'; ctx.strokeText('N', nx, ny + 4); ctx.fillStyle = '#ffe2a0'; ctx.fillText('N', nx, ny + 4);
}
function drawMap(cv) {
  const ctx = cv.getContext('2d'), N = cv.width;
  mapPicture();
  ctx.fillStyle = '#16120d'; ctx.fillRect(0, 0, N, N);
  ctx.save(); ctx.filter = 'sepia(0.35) saturate(0.85) contrast(1.05)'; ctx.drawImage(mapBase, 0, 0, N, N); ctx.restore();
  const g = ctx.createRadialGradient(N / 2, N / 2, N * 0.35, N / 2, N / 2, N * 0.72); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(20,14,8,0.85)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
  const toM = (x, z) => [(x + SIZE / 2) / SIZE * N, (z + SIZE / 2) / SIZE * N];
  ctx.font = '600 15px Cinzel, serif'; ctx.textAlign = 'center';
  for (const [k, L] of Object.entries(LOC)) {
    if (!P.found[k]) continue;
    const [x, y] = toM(L.x, L.z);
    ctx.fillStyle = 'rgba(15,10,5,0.75)'; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill();
    ctx.fillStyle = '#e8d6a8'; ctx.beginPath(); ctx.arc(x, y, 3.5, 0, 7); ctx.fill();
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(15,10,5,0.85)'; ctx.strokeText(L.name, x, y - 12); ctx.fillText(L.name, x, y - 12);
  }
  for (const s of SHRINES) if ((P.shrines[s.id] || {}).found) {
    const [x, y] = toM(s.x, s.z); ctx.fillStyle = `rgb(${s.col.map(c => Math.round(Math.min(1, c / 2.8) * 255)).join(',')})`; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(x, y - 6); ctx.lineTo(x + 4.5, y); ctx.lineTo(x, y + 6); ctx.lineTo(x - 4.5, y); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  for (const [id, m] of Object.entries(MAPS)) if (P.maps[id] === 1) {
    const [x, y] = toM(m.x + ((id.charCodeAt(0) * 7) % 9 - 4), m.z + ((id.charCodeAt(1) * 5) % 9 - 4));
    ctx.strokeStyle = 'rgba(200,30,20,0.85)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x - 6, y - 6); ctx.lineTo(x + 6, y + 6); ctx.moveTo(x + 6, y - 6); ctx.lineTo(x - 6, y + 6); ctx.stroke();
    ctx.lineWidth = 1.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, 14, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  }
  if (G.event && G.event.x < 900) { const [x, y] = toM(G.event.x, G.event.z); ctx.fillStyle = '#ff5a3a'; ctx.font = '900 20px Cinzel, serif'; ctx.strokeStyle = '#000'; ctx.lineWidth = 3; ctx.strokeText('!', x, y + 7); ctx.fillText('!', x, y + 7); }
  ctx.font = '600 12px Alegreya Sans, sans-serif';
  for (const t of questTargets().slice().reverse()) {
    if (t.x > DX) continue;
    const [x, y] = toM(t.x, t.z), k = t.kind === 'main' ? 9 : 7;
    ctx.fillStyle = QCOL[t.kind]; ctx.strokeStyle = '#2a1e06'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - k); ctx.lineTo(x + k * 0.78, y); ctx.lineTo(x, y + k); ctx.lineTo(x - k * 0.78, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'left'; ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(15,10,5,0.85)'; ctx.strokeText(t.name, x + 10, y + 4); ctx.fillText(t.name, x + 10, y + 4); ctx.textAlign = 'center';
  }
  const [px, py] = toM(pl.pos.x, pl.pos.z);
  ctx.save(); ctx.translate(px, py); ctx.rotate(-pl.yaw);
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.stroke(); ctx.restore();
}

// ---------- dialogue ----------
function dialog(name, title, text, options) {
  if (G.ui && G.ui !== 'dialog') { for (const id of ['book', 'trade', 'forge', 'craft']) hud[id].classList.add('hidden'); G.ui = null; }
  if (G.ui !== 'dialog') openUI('dialog');
  hud.dialog.classList.remove('hidden');
  $('dlgName').textContent = name; $('dlgTitle').textContent = title;
  $('dlgText').textContent = text;
  const o = $('dlgOpts'); o.innerHTML = '';
  options.forEach(([label, fn], i) => {
    const b = document.createElement('button'); b.className = 'opt'; b.innerHTML = `<span>${i + 1}</span>`; b.append(document.createTextNode(label));
    b.addEventListener('click', () => { sfx('click'); fn(); });
    o.appendChild(b);
  });
}
const LORE = 'Gloamreach was a march of watchfires once. The Wardens kept them lit against what walks between dusk and dark. The last Warden swore never to leave his post, and he kept that oath past death. Now his fire calls the dead.';
function openTalk(id) {
  if (id === 'merchant' || id === 'smith') {
    const qo = questOpts(id, () => openTalk(id), true);
    if (!qo.length) { if (id === 'merchant') openTrade(); else openForge(); return; }
    if (id === 'merchant') dialog('Odo', 'Trader', 'Ah, my favourite customer! Buying, selling, or helping an honest trader out of a pickle?', [...qo, ['Let me see your wares', openTrade], ['Farewell', closeUI]]);
    else dialog('Brakka', 'Smith', 'Hm. You again. Want the forge, or want work?', [...qo, ['Use the forge', openForge], ['Farewell', closeUI]]);
    return;
  }
  if (id !== 'elder') { openTalkExtra(id); return; }
  const ready = QUESTS.find(q => P.quests[q.id] && P.quests[q.id].s === 'ready');
  const active = QUESTS.find(q => P.quests[q.id] && P.quests[q.id].s === 'active');
  const nq = nextQuest();
  const opts = [];
  if (ready) {
    dialog('Elder Maren', 'Hearthmere', ready.done, [['Accept your reward', () => { turnIn(ready); updateQuestTracker(); openTalk('elder'); }]]);
    return;
  }
  if (active) {
    const st = P.quests[active.id];
    const prog = active.gather ? `You have gathered ${st.c.logs} of ${active.gather.logs} logs and ${st.c.ore} of ${active.gather.ore} ore.` : `You have slain ${st.c} of ${active.n}.`;
    dialog('Elder Maren', 'Hearthmere', `${active.name}. ${prog} The task waits for you at ${LOC[active.target].name}.`, [['Tell me of Gloamreach', () => dialog('Elder Maren', 'Hearthmere', LORE, [['Farewell', closeUI]])], ['I will see it done', closeUI]]);
    return;
  }
  if (nq) {
    dialog('Elder Maren', 'Hearthmere', nq.intro, [[`Accept: ${nq.name}`, () => { acceptQuest(nq); updateQuestTracker(); closeUI(); }], ['Tell me of Gloamreach', () => dialog('Elder Maren', 'Hearthmere', LORE, [['Back', () => openTalk('elder')]])], ['Not yet', closeUI]]);
    return;
  }
  const qo = questOpts('elder', () => openTalk('elder'));
  dialog('Elder Maren', 'Hearthmere', qo.length ? 'The Warden is gone, but his fire is not, I think. Sit with me a while, warden. There is more to tell.' : 'You have done all I could ask, and more. The roads are yours, warden. Hunt, gather, forge. Odo pays fair for good steel.', [...qo, ['Tell me of Gloamreach', () => dialog('Elder Maren', 'Hearthmere', LORE, [['Back', () => openTalk('elder')]])], ['Farewell', closeUI]]);
}

// ---------- trading ----------
const shop = { stock: [], t: 0 };
function restock() {
  const cl = combatLevel();
  shop.stock = [];
  for (let i = 0; i < 5; i++) shop.stock.push(makeItem(Math.max(2, cl / 2 + ri(-1, 3)), Math.random() < 0.3 ? 2 : 1));
  shop.t = Date.now();
}
function openTrade() {
  if (!shop.stock.length || Date.now() - shop.t > 300000) restock();
  openUI('trade'); hud.trade.classList.remove('hidden');
  renderTrade();
}
function renderTrade() {
  const body = $('tradeBody');
  body.innerHTML = `<div class="hero"><div class="col"><h3>Odo's wares</h3>
    <div class="wares">
      <button class="ware" data-buy="hp">${IC.hp}<div><b>Healing Draught</b><span>20 gold</span></div></button>
      <button class="ware" data-buy="mp">${IC.mp}<div><b>Mana Draught</b><span>20 gold</span></div></button>
      <button class="ware" data-buy="hp5">${IC.hp}<div><b>5 Healing Draughts</b><span>90 gold</span></div></button>
    </div>
    <h3>Curiosities <span class="dim">restocks every 5 minutes</span></h3>
    <div class="inv shop">${shop.stock.map((it, i) => it ? slotHTML(it, 'shop:' + i, `data-shop="${i}"`) : '<div class="islot empty"></div>').join('')}</div>
    <div class="btnrow"><button class="btn sm" id="sellMats">Sell all ore and logs</button><button class="btn sm" id="sellGoods">Sell fish, meat, herbs and hides</button><button class="btn sm" id="sellCommon">Sell all Common items</button></div></div>
    <div class="col"><h3>Your pack <span class="dim">click to sell</span></h3>${invGrid()}${matsHTML()}</div></div>`;
  body.querySelectorAll('[data-buy]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.buy, cost = k === 'hp5' ? 90 : 20;
    if (P.gold < cost) { sfx('deny'); emit('msg', 'Not enough gold.', 'warn'); return; }
    P.gold -= cost; if (k === 'hp5') P.pots.hp += 5; else P.pots[k]++;
    sfx('coin'); renderTrade();
  }));
  body.querySelectorAll('[data-shop]').forEach(b => b.addEventListener('click', () => {
    const i = +b.dataset.shop, it = shop.stock[i]; if (!it) return;
    if (P.gold < it.value * 4) { sfx('deny'); emit('msg', 'Not enough gold.', 'warn'); return; }
    if (!addItem(it)) { sfx('deny'); return; }
    P.gold -= it.value * 4; shop.stock[i] = null; sfx('coin'); hideTip(); renderTrade();
  }));
  body.querySelectorAll('[data-inv]').forEach(el => el.addEventListener('click', () => { const v = sellItem(+el.dataset.inv); if (v) { sfx('coin'); hideTip(); renderTrade(); } }));
  $('sellMats').addEventListener('click', () => {
    let g = 0; for (const [k, m] of Object.entries(MAT)) if (m.cat === 'ore') { g += P.mats[k] * m.price; P.mats[k] = 0; }
    if (g) { P.gold += g; sfx('coin'); emit('msg', `Sold materials for ${g} gold.`); } renderTrade();
  });
  $('sellGoods').addEventListener('click', () => {
    let g = 0; for (const [k, m] of Object.entries(MAT)) if (m.cat !== 'ore') { g += P.mats[k] * m.price; P.mats[k] = 0; }
    if (g) { P.gold += g; sfx('coin'); emit('msg', `Sold goods for ${g} gold.`); } renderTrade();
  });
  $('sellCommon').addEventListener('click', () => {
    let g = 0; P.inv = P.inv.filter(it => { if (it.rarity === 0) { g += it.value; return false; } return true; });
    if (g) { P.gold += g; sfx('coin'); emit('msg', `Sold common items for ${g} gold.`); } renderTrade();
  });
}

// ---------- forging ----------
const FORGE = [
  { id: 'leather', name: 'Leather', req: 1, cost: { hide: 3, logs: 1 }, il: 4, xp: 40, slots: ['helm', 'chest', 'gloves', 'boots'], bonus: ['ms', 'stam', 'regen'] },
  { id: 'copper', name: 'Copper', req: 1, cost: { copper: 3, logs: 2 }, il: 3, xp: 45 },
  { id: 'iron', name: 'Iron', req: 15, cost: { iron: 3, logs: 3 }, il: 9, xp: 120 },
  { id: 'star', name: 'Starsilver', req: 30, cost: { star: 3, logs: 4 }, il: 16, xp: 280 },
];
const FSLOTS = ['weapon', 'offhand', 'helm', 'chest', 'gloves', 'boots'];
let fSel = { slot: 'weapon', tier: 1 };
function openForge() { openUI('forge'); hud.forge.classList.remove('hidden'); renderForge(); }
function renderForge() {
  const sm = lvl('smithing');
  const body = $('forgeBody');
  const t = FORGE[fSel.tier];
  if (t.slots && !t.slots.includes(fSel.slot)) fSel.slot = t.slots[0];
  const can = sm >= t.req && Object.entries(t.cost).every(([k, v]) => P.mats[k] >= v);
  body.innerHTML = `<p class="dlgtext">Brakka wipes soot from her brow. "Bring metal and wood and I'll keep the fire hot. The hammer is yours." Higher Smithing raises the item level and the chance of magic, rare and legendary work.</p>
  <div class="btnrow" style="margin:0 0 10px"><button class="btn sm" id="goReforge">Reforge an item</button><button class="btn sm" id="goCook">Cook at the forge fire</button></div>
  <h3>Forge a</h3><div class="chips">${FSLOTS.map(s => `<button class="chip ${fSel.slot === s ? 'on' : ''} ${t.slots && !t.slots.includes(s) ? 'locked' : ''}" data-fs="${s}">${SLOT_NAME[s]}</button>`).join('')}</div>
  <h3>From</h3><div class="tiers">${FORGE.map((f, i) => `<button class="tier ${fSel.tier === i ? 'on' : ''} ${sm < f.req ? 'locked' : ''}" data-ft="${i}"><b>${f.name}</b><span>Smithing ${f.req}</span><span>${Object.entries(f.cost).map(([k, v]) => `<i class="${P.mats[k] >= v ? '' : 'miss'}">${v} ${MAT[k].name.split(' ')[0].toLowerCase()}</i>`).join(' · ')}</span><span>Item level ${f.il + Math.floor(sm / 10)}+</span></button>`).join('')}</div>
  ${matsHTML()}
  <div class="btnrow"><button class="btn" id="doForge" ${can ? '' : 'disabled'}>Strike the anvil</button><span class="dim">Smithing ${sm}</span></div>`;
  body.querySelectorAll('[data-fs]').forEach(b => b.addEventListener('click', () => { if (t.slots && !t.slots.includes(b.dataset.fs)) { sfx('deny'); emit('msg', 'Leather makes helms, body armour, gloves and boots.', 'warn'); return; } fSel.slot = b.dataset.fs; sfx('click'); renderForge(); }));
  $('goReforge').addEventListener('click', () => { sfx('click'); openReforge(); });
  $('goCook').addEventListener('click', () => { sfx('click'); openCook('forge'); });
  body.querySelectorAll('[data-ft]').forEach(b => b.addEventListener('click', () => { fSel.tier = +b.dataset.ft; sfx('click'); renderForge(); }));
  $('doForge').addEventListener('click', () => {
    if (P.inv.length >= INV_MAX) { sfx('deny'); emit('msg', 'Your pack is full.', 'warn'); return; }
    for (const [k, v] of Object.entries(t.cost)) P.mats[k] -= v;
    const r = Math.random(), s = sm;
    const rar = r < 0.01 + s * 0.0003 ? 3 : r < 0.12 + s * 0.004 ? 2 : r < 0.6 ? 1 : 0;
    const it = makeItem(t.il + Math.floor(sm / 10) + ri(0, 2), rar, fSel.slot);
    if (t.bonus) {
      it.base = { helm: 'Hide Cap', chest: 'Hide Jerkin', gloves: 'Hide Gloves', boots: 'Hide Boots' }[it.slot];
      if (rar === 0) it.name = it.base; else if (rar === 1) it.name = it.name.split(' ')[0] + ' ' + it.base;
      const k = t.bonus.find(b => !it.affixes.some(a => a.k === b) && AFFIX[b].slots.includes(it.slot)) || t.bonus.find(b => !it.affixes.some(a => a.k === b));
      if (k) it.affixes.push({ k, v: AFFIX[k].roll(it.ilvl) });
    }
    addItem(it); addXp('smithing', t.xp); bump('forge');
    sfx('mine'); setTimeout(() => sfx('mine'), 180); if (rar === 3) sfx('legend');
    emit('msg', `You forge ${it.name}.`, 'loot', it.rarity);
    save(); renderForge();
  });
}

// ---------- menus ----------
function wireMenus() {
  $('btnResume').addEventListener('click', () => { sfx('click'); closeUI(); });
  $('btnSave').addEventListener('click', () => { save(); sfx('quest'); emit('msg', 'Game saved.'); $('btnSave').textContent = 'Saved'; setTimeout(() => $('btnSave').textContent = 'Save game', 1200); });
  $('btnRise').addEventListener('click', () => { hud.death.classList.add('hidden'); G.ui = null; respawn(); closeUI(); });
  hud.resume.addEventListener('click', () => { hud.resume.classList.add('hidden'); lockPointer(); });
  const S_ = G.settings;
  const bind = (id, key, fn = v => +v) => {
    const el = $(id); el.value = S_[key];
    if (el.type === 'checkbox') el.checked = S_[key];
    el.addEventListener('input', () => { S_[key] = el.type === 'checkbox' ? el.checked : fn(el.value); setVolumes(); emit('settings'); storeSettings(); });
  };
  bind('setSens', 'sens'); bind('setFov', 'fov'); bind('setVol', 'vol'); bind('setMusic', 'music'); bind('setInv', 'invertY'); bind('setQ', 'quality', v => v);
  $('btnAbandon').addEventListener('click', () => { $('abandonConfirm').classList.toggle('hidden'); });
  $('btnAbandonYes').addEventListener('click', () => emit('abandon'));
}
function storeSettings() { try { localStorage.setItem('gloamreach.settings', JSON.stringify(G.settings)); } catch (e) { } }
export function loadSettings() { try { Object.assign(G.settings, JSON.parse(localStorage.getItem('gloamreach.settings') || '{}')); } catch (e) { } }
export function openPause() {
  if (G.ui || !G.started) return;
  openUI('pause'); hud.pause.classList.remove('hidden');
  $('abandonConfirm').classList.add('hidden');
}
export function hudVisible(v) { hud.hud.classList.toggle('hidden', !v); }
