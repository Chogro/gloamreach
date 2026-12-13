// Side quests: errands for the people of Hearthmere, and Elder Maren's story after the Warden falls.
// Each quest is a list of steps done in order, then a report back to whoever gave it.
import * as THREE from 'three';
import { G, on, emit, pick } from './util.js';
import { P, S, combatLevel, addXp, addItem, MAT, save, recalc } from './game.js';
import { makeItem, makeSetItem, makeLegendary, LEGENDARY } from './items.js';
import { LOC, W, groundAt, DX, BARROW, CAVE, WATER, trees, ores, fires } from './world.js';
import { FOOD, ELIXIR, loreCount, LORE, SHRINES, BY_ID, bountyReady } from './content.js';
import { REGIONS } from './enemies.js';
import { QUESTS, nextQuest } from './game.js';
import { fishSpots } from './valley.js';
import { dialog } from './ui.js';
import { sfx } from './audio.js';

const mainDone = id => (P.quests[id] || {}).s === 'done';
export const sqDone = id => (P.sq[id] || {}).s === 'done';

// who gives quests, and how their name appears in a conversation
export const GIVER = {
  elder: ['Elder Maren', 'Hearthmere'], innkeep: ['Tamsin', 'The Drowsy Lantern'], herbalist: ['Wren', 'Herbalist'], fisher: ['Fenn', 'Fisher'],
  captain: ['Captain Hollis', 'Hearthmere watch'], priest: ['Sister Ilse', 'Chapel of the Vigil'], smith: ['Brakka', 'Smith'], merchant: ['Odo', 'Trader'],
  'v:Bree': ['Bree', 'Village child'], 'v:Oswin': ['Oswin', 'Villager'], 'v:Garrick': ['Garrick', 'Villager'],
};
const KILL_NAME = { wolf: 'Duskfangs', ghoul: 'Mire Ghouls', skeleton: 'Bonewalkers', wisp: 'Cinder Wisps', deer: 'Mistdeer', elite: 'champions', any: 'creatures of the night' };

// Step kinds
//   kill:  { type, n, where?, night? }   type is an enemy kind, 'elite' or 'any'
//   count: { k, n }                      a tally that rises while the step is active (fish caught, meals cooked, shrines prayed at)
//   visit: { at }                        a place from LOC, or 'cave' / 'barrow'
//   find:  { spots: [[x, z]], model }    pick up objects that appear only for this step
//   talk:  { npc, say, take? }           speak with someone, handing over materials if take is set
//   fn:    { check }                     anything else
//   bring: { mats }                      the last step only: carry these back to the giver, who keeps them
export const SQ = [
  // ----- Elder Maren: the story continues -----
  { id: 'm_seam', giver: 'elder', name: 'Embers in the Deep', main: true, pre: () => mainDone('warden'),
    intro: 'The Warden\'s fire is out, yet the quarrymen swear they still smell ash below Greystone. Before they fled, they broke into a hollow beneath the quarry. Go down into the Hollow Seam, clear what you find, and bring me anything that still burns.',
    steps: [
      { t: 'visit', at: 'cave', text: 'Enter the Hollow Seam beneath Greystone Quarry' },
      { t: 'kill', type: 'ghoul', n: 6, where: 'cave', text: 'Slay Mire Ghouls in the Hollow Seam' },
      { t: 'find', model: 'ember', spots: [[CAVE.x + 36, CAVE.z + 39]], text: 'Find the burning coal at the far end of the seam', label: 'Take the coal that will not cool' },
    ],
    done: 'A coal that does not cool. This is the Warden\'s fire, or a splinter of it, and something carried it down there. I fear the Warden was not the only one keeping a vigil.',
    reward: { gold: 400, xp: { melee: 1500, sorcery: 1500, mining: 800 }, item: [14, 2], pp: 1 } },
  { id: 'm_stones', giver: 'elder', name: 'The Ninefold Oath', main: true, pre: () => sqDone('m_seam'),
    intro: 'Sister Ilse says the Ninefold Stones remember the first oath, older than any Warden. Carry the ember to the heartstone and ask the beasts in the stone for their strength. Then speak with Ilse: she will know what it means if they answer.',
    steps: [
      { t: 'visit', at: 'stones', text: 'Carry the ember to the Ninefold Stones' },
      { t: 'fn', check: () => !!P.blessing, at: 'stones', text: 'Take a blessing at the heartstone' },
      { t: 'talk', npc: 'priest', opt: 'The stones answered me', text: 'Tell Sister Ilse what happened at the stones', say: 'The Ox, the Owl and the Hare took the oath before the first watchfire was lit. If they still answer you, then the vigil is not over. It has passed to you. Go and tell Maren; she has waited a long time to hear it.' },
    ],
    done: 'So the stones answer you. Then the vigil passes to you, whether you wished it or not. Wear this. It belonged to the last company of the watch.',
    reward: { gold: 300, xp: { vitality: 2500, defence: 1000 }, set: 12, pp: 1 } },
  { id: 'm_heir', giver: 'elder', name: 'Heir to the Vigil', main: true, pre: () => sqDone('m_stones'),
    intro: 'Every Warden began the same way: one night alone among the graves. Stand a night watch at the Barrow of Ash and break what climbs out. Twelve of the dead between dusk and dawn, and one champion among them. Then read the last page of the old Warden\'s journal, down in his chamber, so you know what you are inheriting.',
    steps: [
      { t: 'kill', type: 'skeleton', n: 12, night: true, text: 'Slay Bonewalkers at night' },
      { t: 'kill', type: 'elite', n: 1, text: 'Slay a champion' },
      { t: 'fn', check: () => !!P.lore.warden3, at: { x: BARROW.x - 8.5, z: BARROW.z + 126 }, text: 'Read the last page of the Warden\'s journal in the vigil chamber' },
    ],
    done: 'Then hear the old words, warden: "I keep the fire so that others may sleep." Hearthmere sleeps tonight because of you. Take this from our oldest vault. It has waited for someone worthy of it.',
    reward: { gold: 900, xp: { melee: 5000, sorcery: 5000, defence: 3000 }, legendary: 16, pp: 1 } },

  // ----- Tamsin at the Drowsy Lantern -----
  { id: 't_stew', giver: 'innkeep', name: 'A Stew for the Lantern',
    intro: 'The Lantern is out of meat, and hungry guards are grumpy guards. Bring me 3 raw venison from the Mistdeer that graze east of the village, and 2 Sunpetals from Wolfrun Fields for flavour.',
    steps: [{ t: 'bring', mats: { venison: 3, sunpetal: 2 }, text: 'Bring venison and Sunpetals to Tamsin' }],
    done: 'Smell that? That is a proper stew. Take a few steaks for the road, on the house.',
    reward: { gold: 60, xp: { cooking: 300, vitality: 200 }, food: { venison: 3 } } },
  { id: 't_supper', giver: 'innkeep', name: 'Supper for the Watch', pre: () => sqDone('t_stew'),
    intro: 'Captain Hollis\'s people stand the night on empty stomachs. Cook six meals of your own, at my hearth or any fire, then tell Hollis there\'s hot food waiting for the night watch.',
    steps: [
      { t: 'count', k: 'cook', n: 6, text: 'Cook meals' },
      { t: 'talk', npc: 'captain', opt: 'Tamsin has supper for the watch', text: 'Tell Captain Hollis about the supper', say: 'Hot food? For the night watch? Tell Tamsin the watch owes her. And you. Ama will cry, she will pretend she is not crying, and Dell will eat hers in one bite.' },
    ],
    done: 'Hollis smiled? He never smiles. Here, for your trouble, and come back hungry.',
    reward: { gold: 150, xp: { cooking: 800 }, pots: { hp: 3 }, pp: 1 } },

  // ----- Wren the herbalist -----
  { id: 'w_roots', giver: 'herbalist', name: 'Roots and Remedies',
    intro: 'My shelves are bare. Glowcaps grow pale under the Gloamwood trees to the east; Sunpetals open in the long grass of Wolfrun Fields. Bring me four of each and I will brew for the whole village.',
    steps: [{ t: 'bring', mats: { glowcap: 4, sunpetal: 4 }, text: 'Bring Glowcaps and Sunpetals to Wren' }],
    done: 'Lovely, and hardly bruised. Here, a few of my draughts. You will need them more than the village will.',
    reward: { gold: 70, xp: { alchemy: 400 }, pots: { hp: 2, mp: 2 } } },
  { id: 'w_fever', giver: 'herbalist', name: 'Marsh Fever', pre: () => sqDone('w_roots'),
    intro: 'Old Oswin has the marsh fever again. Bloodmoss breaks it. It clings to stone near the quarry and the mere, but you need Alchemy 10 to pick it without crushing it. Brew any draught at my cauldron so I know your hands are steady, then take 3 Bloodmoss to Sister Ilse. She is nursing him.',
    steps: [
      { t: 'count', k: 'brew', n: 1, text: 'Brew a draught at Wren\'s cauldron' },
      { t: 'talk', npc: 'priest', take: { bloodmoss: 3 }, opt: 'Bloodmoss from Wren', text: 'Bring 3 Bloodmoss to Sister Ilse', say: 'Bloodmoss! Wren is a marvel. Oswin will be on his feet by morning, grumbling about the soup. Tell her thank you from both of us.' },
    ],
    done: 'Ilse sent word: the fever broke. You have a healer\'s hands, warden. Take this; I brewed it for you.',
    reward: { gold: 120, xp: { alchemy: 900 }, elix: { warding: 1 } } },
  { id: 'w_bloom', giver: 'herbalist', name: 'The Grave Flower', pre: () => sqDone('w_fever'),
    intro: 'Wraithbloom grows only among the barrow graves, and the dead do not like it picked. You will need Alchemy 20 and a steady nerve. Bring me two blooms and I will show you what they are for.',
    steps: [{ t: 'bring', mats: { wraithbloom: 2 }, text: 'Bring Wraithbloom to Wren' }],
    done: 'Still cold. They are always cold. This is the heart of the Elixir of the Arcane; here are two I made earlier. Drink one before something large tries to eat you.',
    reward: { gold: 220, xp: { alchemy: 1800 }, elix: { arcane: 2 }, pp: 1 } },

  // ----- Fenn the fisher -----
  { id: 'f_line', giver: 'fisher', name: 'Learning the Line',
    intro: 'You want to fish? Then fish. Rippling water means something is feeding. Five catches from the shallows and we will talk.',
    steps: [{ t: 'count', k: 'fish', n: 5, text: 'Catch fish in Stillwater Mere' }],
    done: 'Not bad. You hold the rod like a shovel, but not bad. Have some of mine, grilled proper.',
    reward: { gold: 50, xp: { fishing: 400 }, food: { perch: 4 } } },
  { id: 'f_trout', giver: 'fisher', name: 'Silver for the Smokehouse', pre: () => sqDone('f_line'),
    intro: 'Silver Trout take a better hand: Fishing 12. Bring me five raw and I will smoke them for the winter stores.',
    steps: [{ t: 'bring', mats: { trout: 5 }, text: 'Bring 5 Silver Trout to Fenn' }],
    done: 'Fat ones, too. The smokehouse thanks you, and so does my purse.',
    reward: { gold: 140, xp: { fishing: 900, cooking: 300 } } },
  { id: 'f_glimmer', giver: 'fisher', name: 'Light Under the Water', pre: () => sqDone('f_trout'),
    intro: 'Out on the far shore, in the deep water, there is a fish that glows. Glimmerfin. They only bite after dark, and only for someone with Fishing 35. My father caught one. I never have.',
    steps: [{ t: 'count', k: 'glimmer', n: 1, text: 'Catch a Glimmerfin in the deep water at night' }],
    done: 'You did it. You actually did it. Take this. Father always said it brought him luck, and I think it was waiting for someone like you.',
    reward: { gold: 400, xp: { fishing: 3000 }, item: [14, 3, 'ring'], pp: 1 } },

  // ----- Captain Hollis -----
  { id: 'h_patrol', giver: 'captain', name: 'The Long Patrol',
    intro: 'My watch cannot leave the palisade. Walk the old patrol for me: Wolfrun Fields, the Greystone Quarry, and the edge of the Gloamwood. Look, listen, and come back alive.',
    steps: [
      { t: 'visit', at: 'fields', text: 'Walk the patrol: Wolfrun Fields' },
      { t: 'visit', at: 'quarry', text: 'Walk the patrol: Greystone Quarry' },
      { t: 'visit', at: 'forest', text: 'Walk the patrol: the Gloamwood' },
    ],
    done: 'All three, and you are still in one piece. Better than my last recruit. Here is a patroller\'s wage.',
    reward: { gold: 90, xp: { vitality: 600 } } },
  { id: 'h_night', giver: 'captain', name: 'Things That Walk at Night', pre: () => sqDone('h_patrol'),
    intro: 'When the sun goes down, the dead climb out of the barrow and wander the roads. Kill eight of anything that hunts after dark.',
    steps: [{ t: 'kill', type: 'any', n: 8, night: true, text: 'Slay creatures at night' }],
    done: 'Eight fewer things scratching at my palisade. You have the makings of a night watchman.',
    reward: { gold: 220, xp: { melee: 1000, sorcery: 1000, defence: 500 } } },
  { id: 'h_champ', giver: 'captain', name: 'Champions of the Dark', pre: () => sqDone('h_night'),
    intro: 'Some of them are worse than the others: bigger, faster, wrapped in strange fire. Champions, the old watch called them. Kill three and the rest will think twice.',
    steps: [{ t: 'kill', type: 'elite', n: 3, text: 'Slay champions' }],
    done: 'Three champions. The watch will be singing about this, badly. This was my own blade, before my knees went.',
    reward: { gold: 350, xp: { melee: 1500, vitality: 1500 }, item: [13, 2, 'weapon'], pp: 1 } },

  // ----- Sister Ilse -----
  { id: 'i_pilgrim', giver: 'priest', name: 'The Pilgrim\'s Road',
    intro: 'Hidden shrines lie all over the valley, older than the chapel and older than the watch. Find two of them and pray. Ask me if you need hints; I have walked the pilgrim\'s road myself.',
    steps: [{ t: 'count', k: 'shrine', n: 2, text: 'Pray at hidden shrines' }],
    done: 'You feel it too, then: the old powers, still awake. The road has blessed you. So do I.',
    reward: { gold: 100, xp: { vitality: 800, sorcery: 400 } } },
  { id: 'i_words', giver: 'priest', name: 'Words of the Wardens', pre: () => sqDone('i_pilgrim'),
    intro: 'The last Warden kept a journal, and its pages lie in the burial halls beneath the barrow. Read them for me. I want to know what he feared, at the end.',
    steps: [
      { t: 'fn', check: () => !!P.lore.warden1, at: { x: BARROW.x - 12.6, z: BARROW.z + 28.2 }, text: 'Read the Warden\'s journal in the first crypt of the Barrow Depths' },
      { t: 'fn', check: () => !!P.lore.warden2, at: { x: BARROW.x - 14.6, z: BARROW.z + 74 }, text: 'Find the second page in the ossuary crypt' },
    ],
    done: 'He was afraid of forgetting. Not of dying: of forgetting why. Remember for him, warden.',
    reward: { gold: 260, xp: { sorcery: 1500, vitality: 1000 }, pp: 1 } },

  // ----- Brakka the smith -----
  { id: 'b_fuel', giver: 'smith', name: 'Fuel for the Forge',
    intro: 'Forge eats wood like Tamsin\'s guests eat stew. Bring me 8 logs and 6 copper ore and I will make you something while you wait.',
    steps: [{ t: 'bring', mats: { logs: 8, copper: 6 }, text: 'Bring logs and copper to Brakka' }],
    done: 'Good wood, good ore. Here, a little something from the scrap pile. It is better than it looks.',
    reward: { gold: 80, xp: { smithing: 500, woodcutting: 200, mining: 200 }, item: [5, 1] } },
  { id: 'b_edge', giver: 'smith', name: 'A Proper Edge', pre: () => sqDone('b_fuel'),
    intro: 'Talk is cheap. Forge me three pieces at that anvil, anything you like, and let me see your hands.',
    steps: [{ t: 'count', k: 'forge', n: 3, text: 'Forge items at the Hearthmere forge' }],
    done: 'Hm. Not bad. Not good either, but not bad. Keep at it and one day you might be half the smith I am.',
    reward: { gold: 160, xp: { smithing: 1200 }, mats: { iron: 4 } } },
  { id: 'b_star', giver: 'smith', name: 'Starsilver', pre: () => sqDone('b_edge'),
    intro: 'There is starsilver in the deep veins of the Greystone. Mining 30, and a strong back. Bring me four starsilver and six iron, and I will forge you something worthy of a Warden.',
    steps: [{ t: 'bring', mats: { star: 4, iron: 6 }, text: 'Bring starsilver and iron to Brakka' }],
    done: 'Starsilver sings when you strike it. Listen. There. That is your armour singing.',
    reward: { gold: 300, xp: { smithing: 3000, mining: 1500 }, set: 15, pp: 1 } },

  // ----- Odo the trader -----
  { id: 'o_cargo', giver: 'merchant', name: 'Odo\'s Lost Cargo',
    intro: 'Wolves spooked my mule on the north road, and three crates bounced off into the grass of Wolfrun Fields. Find them before someone else does and I will make it worth your while.',
    steps: [{ t: 'find', model: 'crate', spots: [[80, 126], [114, 92], [106, 140]], text: 'Find Odo\'s crates in Wolfrun Fields', label: 'Pick up Odo\'s crate' }],
    done: 'All three! And barely chewed. Here, take your cut, and a couple of draughts from the top crate.',
    reward: { gold: 120, xp: { vitality: 500 }, pots: { hp: 2 } } },
  { id: 'o_hides', giver: 'merchant', name: 'Furs for the Lowlands', pre: () => sqDone('o_cargo'),
    intro: 'The lowland traders pay well for good hides, and better for a matched bale. Bring me five hides and some copper for the buckles.',
    steps: [{ t: 'bring', mats: { hide: 5, copper: 4 }, text: 'Bring hides and copper to Odo' }],
    done: 'A fine bale. The lowlanders will pay double, and I am a fair man, so you get half of double.',
    reward: { gold: 260, xp: { defence: 400, vitality: 400 }, item: [9, 2], pp: 1 } },

  // ----- villagers -----
  { id: 'v_bree', giver: 'v:Bree', name: 'Bree\'s Lucky Stone',
    intro: 'I dropped my lucky stone by the water! The shiny blue one. It was by Fenn\'s dock, on the shore. Please? Mum says I cannot go past the palisade.',
    steps: [{ t: 'find', model: 'stone', spots: 'dock', text: 'Find Bree\'s lucky stone by the dock at Stillwater Mere', label: 'Pick up the shiny blue stone' }],
    done: 'My stone! You found it! Here, you can have my other lucky thing. I found it in the well.',
    reward: { gold: 15, xp: { vitality: 300 }, item: [5, 1, 'ring'] } },
  { id: 'v_oswin', giver: 'v:Oswin', name: 'Oswin\'s Medal', pre: () => mainDone('barrow'),
    intro: 'My brother rode with the last company of the watch. They laid him in the barrow halls with his medal on his chest, before the dead started walking. Bring it home to me. He would not want it down there with them.',
    steps: [{ t: 'find', model: 'medal', spots: [[BARROW.x + 13, BARROW.z + 33]], text: 'Find the medal in the crypt off the first hall of the Barrow Depths', label: 'Take the watchman\'s medal' }],
    done: 'That is it. That is his. I can hear him laughing at me for crying. Take this; he would want a Warden to wear it.',
    reward: { gold: 180, xp: { defence: 1000, vitality: 600 }, item: [10, 2, 'amulet'], pp: 1 } },
  { id: 'v_garrick', giver: 'v:Garrick', name: 'Beams for the Mill',
    intro: 'The mill wheel cracked clean through. Twelve logs would see it mended before the harvest, and I cannot leave the mill to chop them myself.',
    steps: [{ t: 'bring', mats: { logs: 12 }, text: 'Bring 12 logs to Garrick' }],
    done: 'That is good timber. The wheel will turn by tomorrow. Here, the millers\' guild pays its debts.',
    reward: { gold: 110, xp: { woodcutting: 900 } } },
];
export const SQ_BY = Object.fromEntries(SQ.map(q => [q.id, q]));

// ---------- state ----------
const st = q => P.sq[q.id];
const step = q => q.steps[st(q).i];
const COUNT = { lore: () => loreCount() };
const tally = k => COUNT[k] ? COUNT[k]() : (P.cnt[k] || 0);
const haveMats = m => Object.entries(m).every(([k, v]) => (P.mats[k] || 0) >= v);
export const sqAvailable = q => !P.sq[q.id] && (!q.pre || q.pre());
export const sqActive = q => (P.sq[q.id] || {}).s === 'active';
export function sqReady(q) {
  if (!sqActive(q)) return false;
  const s = st(q); if (s.i >= q.steps.length) return true;
  const sp = q.steps[s.i];
  return s.i === q.steps.length - 1 && sp.t === 'bring' && haveMats(sp.mats);
}
function startStep(q) {
  const s = st(q), sp = q.steps[s.i];
  s.c = 0; s.got = [];
  if (sp && sp.t === 'count') s.base = tally(sp.k);
}
export function acceptSQ(q) {
  if (!sqAvailable(q)) return;
  P.sq[q.id] = { s: 'active', i: 0, c: 0, got: [] };
  startStep(q);
  emit('msg', `Quest started: ${q.name}`, 'quest'); sfx('quest');
  checkSteps(); emit('quest'); save();
}
function advance(q) {
  const s = st(q), sp = q.steps[s.i];
  s.i++;
  if (s.i >= q.steps.length) { emit('msg', `${q.name}: return to ${GIVER[q.giver][0]}.`, 'quest'); sfx('quest'); }
  else { startStep(q); emit('msg', `${q.name}: ${q.steps[s.i].text}.`, 'quest'); if (sp.t !== 'talk') sfx('pickup'); }
  emit('quest'); save();
}
// a step's progress as [have, need]
export function stepCount(q) {
  const s = st(q), sp = q.steps[s.i];
  if (!sp) return [1, 1];
  if (sp.t === 'kill') return [Math.min(sp.n, killsFor(s, s.i)), sp.n];
  if (sp.t === 'count') return [Math.min(sp.n, tally(sp.k) - (s.base || 0)), sp.n];
  if (sp.t === 'find') return [s.got.length, findSpots(q, sp).length];
  return [0, 1];
}
export function objective(q) {
  const s = st(q);
  if (!s || s.s === 'done') return '';
  if (sqReady(q)) return `Return to ${GIVER[q.giver][0]}`;
  const sp = q.steps[s.i];
  if (sp.t === 'bring') return Object.entries(sp.mats).map(([k, v]) => `${MAT[k].name} ${Math.min(P.mats[k] || 0, v)}/${v}`).join(' · ');
  if (sp.t === 'talk' && sp.take) return `${sp.text} (${Object.entries(sp.take).map(([k, v]) => `${MAT[k].name} ${Math.min(P.mats[k] || 0, v)}/${v}`).join(', ')})`;
  const [a, b] = stepCount(q);
  const wait = sp.t === 'kill' && sp.night && !night() ? ' (after dusk)' : '';
  return (b > 1 ? `${sp.text} ${a}/${b}` : sp.text) + wait;
}
const night = () => (G.night || 0) > 0.3;
const killsFor = (s, i) => (s.k && s.k[i] != null) ? s.k[i] : (i === s.i ? s.c || 0 : 0);
const inCave = (x, z) => x > DX && z > 250, inBarrow = (x, z) => x > DX && z <= 250;
function inPlace(at, x, z) {
  if (at === 'cave') return inCave(x, z);
  if (at === 'barrow') return inBarrow(x, z);
  const L = LOC[at]; return !!L && Math.hypot(x - L.x, z - L.z) < L.r * 0.6;
}
function checkSteps() {
  const pl = G.player; if (!pl) return;
  for (const q of SQ) {
    if (!sqActive(q)) continue;
    const s = st(q), sp = q.steps[s.i]; if (!sp) continue;
    let ok = false;
    if (sp.t === 'count') ok = tally(sp.k) - (s.base || 0) >= sp.n;
    else if (sp.t === 'visit') ok = inPlace(sp.at, pl.pos.x, pl.pos.z);
    else if (sp.t === 'fn') { try { ok = !!sp.check(); } catch (e) { } }
    else if (sp.t === 'kill') ok = killsFor(s, s.i) >= sp.n;
    if (ok) advance(q);
  }
}
on('kill', e => {
  if (!e || !e.def) return;
  for (const q of SQ) {
    if (!sqActive(q)) continue;
    const s = st(q);
    let hit = false;
    for (let i = s.i; i < q.steps.length && q.steps[i].t === 'kill'; i++) {
      const sp = q.steps[i];
      const match = sp.type === e.type || (sp.type === 'elite' && e.elite) || (sp.type === 'any' && !e.def.passive);
      const dark = night() || (e.region && e.region.night);
      if (!match || (sp.night && !dark) || (sp.where && !inPlace(sp.where, e.pos.x, e.pos.z))) continue;
      if (!s.k) s.k = {};
      const n = killsFor(s, i);
      if (n < sp.n) { s.k[i] = n + 1; hit = true; }
    }
    if (!hit) continue;
    while (sqActive(q) && s.i < q.steps.length && q.steps[s.i].t === 'kill' && killsFor(s, s.i) >= q.steps[s.i].n) advance(q);
    emit('quest');
  }
});
on('inv', () => { if (SQ.some(q => sqActive(q) && (step(q) || {}).t === 'bring')) emit('quest'); });

// ---------- rewards ----------
function rewardText(r) {
  const out = [];
  if (r.gold) out.push(`${r.gold} gold`);
  if (r.item || r.set || r.legendary) out.push(r.legendary ? 'a legendary item' : r.set ? 'a set item' : `a ${['common', 'magic', 'rare', 'legendary'][r.item[1]]} ${r.item[2] ? { ring: 'ring', amulet: 'amulet', weapon: 'weapon' }[r.item[2]] : 'item'}`);
  if (r.food) out.push(Object.entries(r.food).map(([k, n]) => `${n} ${FOOD[k].name}`).join(', '));
  if (r.elix) out.push(Object.entries(r.elix).map(([k, n]) => `${n} ${ELIXIR[k].name}`).join(', '));
  if (r.pots) out.push(`${(r.pots.hp || 0) + (r.pots.mp || 0)} draughts`);
  if (r.mats) out.push(Object.entries(r.mats).map(([k, n]) => `${n} ${MAT[k].name}`).join(', '));
  if (r.pp) out.push('1 passive point');
  return out.join(', ');
}
export function turnInSQ(q) {
  if (!sqReady(q)) { sfx('deny'); return; }
  const s = st(q), last = q.steps[q.steps.length - 1];
  if (last.t === 'bring' && s.i < q.steps.length) for (const [k, v] of Object.entries(last.mats)) P.mats[k] -= v;
  s.s = 'done'; s.i = q.steps.length;
  const r = q.reward;
  P.gold += r.gold || 0;
  for (const [k, v] of Object.entries(r.xp || {})) addXp(k, v);
  for (const [k, v] of Object.entries(r.food || {})) P.food[k] = (P.food[k] || 0) + v;
  for (const [k, v] of Object.entries(r.elix || {})) P.elix[k] = (P.elix[k] || 0) + v;
  for (const [k, v] of Object.entries(r.pots || {})) P.pots[k] += v;
  for (const [k, v] of Object.entries(r.mats || {})) P.mats[k] = (P.mats[k] || 0) + v;
  if (r.pp) P.qp++;
  let it = null;
  if (r.legendary) { const owned = new Set([...Object.values(P.eq), ...P.inv, ...P.stash].filter(Boolean).map(i => i.uniq)); const keys = Object.keys(LEGENDARY).filter(k => !owned.has(k)); it = makeLegendary(pick(keys.length ? keys : Object.keys(LEGENDARY)), r.legendary); }
  else if (r.set) it = makeSetItem(r.set);
  else if (r.item) it = makeItem(r.item[0], r.item[1], r.item[2] || null);
  if (it) { if (!addItem(it)) emit('drop', it); else emit('msg', `Received ${it.name}.`, 'loot', it.rarity); }
  emit('msg', `Quest complete: ${q.name}. ${rewardText(r)}.`, 'quest');
  sfx(r.pp ? 'legend' : 'quest');
  emit('questdone', q); emit('quest'); emit('inv'); recalc(); save();
}

// ---------- conversation ----------
// Quest choices to add to someone's conversation. With actionable set, only choices that do something
// (a new quest, a report, a delivery), so the trader and the smith still open their shops straight away otherwise.
export function questOpts(npc, back, actionable = false) {
  const [name, sub] = GIVER[npc] || [npc, ''];
  const opts = [];
  for (const q of SQ) {
    if (q.giver === npc) {
      if (sqReady(q)) opts.push([`Report: ${q.name}`, () => dialog(name, sub, q.done, [['Accept your reward', () => { turnInSQ(q); back(); }]])]);
      else if (sqAvailable(q)) opts.push([`${q.main ? '★ ' : ''}New task: ${q.name}`, () => dialog(name, sub, `${q.intro}\n\nReward: ${rewardText(q.reward)}.`, [[`Accept: ${q.name}`, () => { acceptSQ(q); back(); }], ['Not now', back]])]);
      else if (sqActive(q) && !actionable) opts.push([`About ${q.name}`, () => dialog(name, sub, `${q.name}. ${objective(q)}.`, [['Back', back]])]);
    }
    if (sqActive(q)) {
      const sp = step(q);
      if (sp && sp.t === 'talk' && sp.npc === npc) opts.push([`${q.name}: ${sp.opt || 'Speak'}`, () => {
        if (sp.take && !haveMats(sp.take)) { sfx('deny'); emit('msg', `You need ${Object.entries(sp.take).map(([k, v]) => `${v} ${MAT[k].name}`).join(' and ')}.`, 'warn'); return; }
        dialog(name, sub, sp.say, [['Continue', () => { if (sp.take) for (const [k, v] of Object.entries(sp.take)) P.mats[k] -= v; advance(q); emit('inv'); back(); }]]);
      }]);
    }
  }
  return opts;
}
// the mark over someone's head: ? to report back, ! for new work
G.npcMark = id => {
  let mark = '';
  for (const q of SQ) {
    if (q.giver === id && sqReady(q)) return '?';
    if (sqActive(q) && (step(q) || {}).t === 'talk' && step(q).npc === id) mark = '?';
    else if (q.giver === id && sqAvailable(q) && !mark) mark = '!';
  }
  return mark;
};

// ---------- quest objects in the world ----------
let objs = [];
function findSpots(q, sp) { return sp.resolved || []; }
function model(kind) {
  const g = new THREE.Group();
  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.8 }, o));
  if (kind === 'crate') {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.6), M(0x8a6238)); b.position.y = 0.3; g.add(b);
    for (const z of [-0.31, 0.31]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.08, 0.03), M(0x4a3420)); s.position.set(0, 0.45, z); g.add(s); const s2 = s.clone(); s2.position.y = 0.15; g.add(s2); }
    g.rotation.y = Math.random() * 3; g.rotation.z = 0.12;
  } else if (kind === 'stone') {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.12, 1), M(0x3a8cff, { emissive: new THREE.Color(0.2, 0.5, 1.6), roughness: 0.2, metalness: 0.3 })); m.position.y = 0.1; g.add(m);
  } else if (kind === 'medal') {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, 16), M(0xd4b06a, { metalness: 0.9, roughness: 0.3, emissive: new THREE.Color(0.4, 0.3, 0.1) })); m.position.y = 0.05; g.add(m);
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.01, 0.3), M(0x7a1a1a)); r.position.set(0, 0.04, -0.2); g.add(r);
  } else if (kind === 'ember') {
    const m = new THREE.Mesh(new THREE.DodecahedronGeometry(0.18, 0), new THREE.MeshStandardMaterial({ color: 0x220a04, emissive: new THREE.Color(4, 1.2, 0.2), roughness: 0.6 })); m.position.y = 0.18; g.add(m);
  }
  // a faint shaft of light so the object can be spotted from a distance
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.35, 5, 10, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.2, 0.5), transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 2.5; g.add(beam); g.userData.beam = beam;
  return g;
}
export function buildQuests(scene) {
  for (const q of SQ) for (const sp of q.steps) {
    if (sp.t !== 'find') continue;
    let pts = sp.spots;
    if (pts === 'dock') {
      // a dry spot on the shore a few steps along from Fenn's dock
      const d = W.dock || { x: 25, z: -122, ux: 0, uz: 1 }; pts = [];
      for (const side of [1, -1]) for (let k = 3; k < 12 && !pts.length; k += 0.5) {
        const x = d.x + d.uz * k * side + d.ux * 1.5, z = d.z - d.ux * k * side + d.uz * 1.5;
        if (groundAt(x, z) > WATER + 0.15) pts.push([x, z]);
      }
      if (!pts.length) pts = [[d.x + 2, d.z + 2]];
    }
    sp.resolved = pts;
    pts.forEach(([x, z], idx) => {
      const g = model(sp.model), y = groundAt(x, z);
      g.position.set(x, y, z); g.visible = false;
      g.userData.keep = true; g.userData.under = x > DX;
      scene.add(g);
      const o = { q, sp, idx, g, x, z };
      objs.push(o);
      G.spots.push({ x, y: y + 0.3, z, range: 2.6, dot: 0.2, on: () => objOn(o), label: sp.label || 'Pick it up', use: () => takeObj(o) });
    });
  }
}
const objOn = o => sqActive(o.q) && step(o.q) === o.sp && !st(o.q).got.includes(o.idx);
function takeObj(o) {
  if (!objOn(o)) return;
  const s = st(o.q); s.got.push(o.idx);
  sfx('pickup');
  const n = o.sp.resolved.length;
  if (s.got.length >= n) advance(o.q);
  else { emit('msg', `${o.q.name}: ${s.got.length} of ${n} found.`, 'quest'); emit('quest'); save(); }
}

// ---------- where the next step points ----------
// ---------- where each task points ----------
// Every active quest, task and bounty gets a target. Places underground are reached through their entrances,
// so a target below ground points at the stair while you are outside, and the other way round.
const zoneOf = (x, z) => x <= DX ? 'out' : z > 250 ? 'cave' : 'barrow';
const ENTER = { barrow: () => ({ x: LOC.ruins.x, z: LOC.ruins.z + 2.4 }), cave: () => W.caveExit || LOC.quarry };
const LEAVE = { barrow: { x: BARROW.x, z: BARROW.z - 6.5 }, cave: { x: CAVE.x, z: CAVE.z - 3.8 } };
export function route(t) {
  const pl = G.player; if (!t || !pl) return t;
  const pz = zoneOf(pl.pos.x, pl.pos.z), tz = zoneOf(t.x, t.z);
  if (pz === tz) return t;
  return pz !== 'out' ? LEAVE[pz] : ENTER[tz]();
}
function nearest(list) {
  const p = G.player.pos; let best = null, bd = Infinity;
  for (const o of list) { if (!o) continue; const d = Math.hypot(o.x - p.x, o.z - p.z) + (zoneOf(o.x, o.z) === zoneOf(p.x, p.z) ? 0 : 5000); if (d < bd) { bd = d; best = o; } }
  return best ? { x: best.x, z: best.z } : null;
}
const HOSTILE = ['wolf', 'ghoul', 'skeleton', 'wisp'];
export function killTarget(type, nightOnly = false) {
  if (type === 'boss') return { x: BARROW.x, z: BARROW.z + 120 };
  if (type === 'alpha') { const a = G.enemies.find(e => e.alpha && !e.dead); return a ? { x: a.pos.x, z: a.pos.z } : { x: -70, z: 175 }; }
  if (type === 'elite') { const e = nearest(G.enemies.filter(e => e.elite && !e.dead && !e.alpha && e.g.visible).map(e => e.pos)); if (e) return e; }
  const types = type === 'any' || type === 'elite' ? HOSTILE : [type];
  const dark = night() || nightOnly;
  return nearest(REGIONS.filter(r => types.includes(r.type) && (nightOnly ? r.night || r.type === 'skeleton' : !r.night || dark)));
}
const HERB_AT = { glowcap: 'forest', sunpetal: 'fields', bloodmoss: 'quarry', wraithbloom: 'ruins' };
export function matTarget(k) {
  if (k === 'logs') return nearest(trees.filter(t => t.alive && t.x < DX));
  if (k === 'copper' || k === 'iron' || k === 'star') return nearest(ores.filter(o => o.alive && o.type === k)) || LOC.quarry;
  if (HERB_AT[k]) return LOC[HERB_AT[k]];
  if (k === 'perch' || k === 'trout') return nearest(fishSpots.filter(s => !s.deep));
  if (k === 'eel' || k === 'glimmer') return nearest(fishSpots.filter(s => s.deep));
  if (k === 'venison' || k === 'hide') return killTarget('deer');
  if (k === 'hare') return killTarget('hare');
  return null;
}
const npcAt = id => { const n = G.npcs.find(n => n.id === id); return n ? { x: n.x, z: n.z } : null; };
const placeAt = at => typeof at === 'string' ? (at === 'cave' ? { x: CAVE.x, z: CAVE.z } : at === 'barrow' ? { x: BARROW.x, z: BARROW.z } : LOC[at]) : at;
const missing = m => Object.entries(m).find(([k, v]) => (P.mats[k] || 0) < v);
function countTarget(k) {
  if (k === 'fish') return matTarget('perch');
  if (k === 'glimmer') return matTarget('glimmer');
  if (k === 'cook') return nearest([npcAt('innkeep'), W.forge, ...fires.filter(f => !f.ref)]);
  if (k === 'brew') return npcAt('herbalist');
  if (k === 'forge') return W.forge ? { x: W.forge.x, z: W.forge.z } : npcAt('smith');
  if (k === 'shrine') { const left = SHRINES.filter(s => !(P.shrines[s.id] || {}).found); return nearest(left.length ? left : SHRINES); }
  return null;
}
export function sqTarget(q) {
  if (sqReady(q)) return npcAt(q.giver);
  const s = st(q), sp = q.steps[s.i]; if (!sp) return null;
  if (sp.t === 'visit') return placeAt(sp.at);
  if (sp.t === 'find') { const o = objs.find(o => o.sp === sp && objOn(o)); return o ? { x: o.x, z: o.z } : null; }
  if (sp.t === 'talk') return sp.take && missing(sp.take) ? matTarget(missing(sp.take)[0]) : npcAt(sp.npc);
  if (sp.t === 'kill') {
    // the first unfinished kill in the run of kill steps
    for (let i = s.i; i < q.steps.length && q.steps[i].t === 'kill'; i++) { const k = q.steps[i]; if (killsFor(s, i) < k.n) return k.where ? placeAt(k.where) : killTarget(k.type, k.night); }
    return null;
  }
  if (sp.t === 'count') return countTarget(sp.k);
  if (sp.t === 'fn') return sp.at ? placeAt(sp.at) : null;
  if (sp.t === 'bring') { const m = missing(sp.mats); return m ? matTarget(m[0]) : npcAt(q.giver); }
  return null;
}
function mainTarget() {
  const q = QUESTS.find(q => P.quests[q.id] && P.quests[q.id].s !== 'done');
  if (!q) return nextQuest() ? { name: 'Speak with Elder Maren', at: npcAt('elder') } : null;
  const st_ = P.quests[q.id];
  if (st_.s === 'ready') return { name: q.name, at: npcAt('elder') };
  if (q.gather) return { name: q.name, at: st_.c.logs < q.gather.logs ? matTarget('logs') : matTarget('copper') };
  return { name: q.name, at: q.kill === 'boss' ? killTarget('boss') : LOC[q.target] };
}
// [{ x, z, name, kind: 'main' | 'task' | 'bounty' }], already routed through dungeon entrances
let tCache = [], tT = -1;
export function questTargets() {
  if (G.t - tT < 0.25 && tT >= 0) return tCache;
  tT = G.t;
  const out = [];
  const add = (t, name, kind) => { const r = route(t); if (r) out.push({ x: r.x, z: r.z, name, kind, far: r !== t }); };
  const m = mainTarget(); if (m && m.at) add(m.at, m.name, 'main');
  for (const q of SQ) if (sqActive(q)) add(sqTarget(q), q.name, q.main ? 'main' : 'task');
  for (const a of (P.bounty ? P.bounty.active : [])) {
    const b = BY_ID[a.id]; if (!b) continue;
    let t;
    if (bountyReady(a)) t = W.board || npcAt('captain');
    else if (b.bring) { const k = missing(b.bring); t = k ? matTarget(k[0]) : W.board; }
    else t = killTarget(b.kill);
    add(t, b.name, 'bounty');
  }
  tCache = out;
  return out;
}
export function sideTarget() { const t = questTargets().find(t => t.kind !== 'bounty'); return t || null; }
export const activeSQ = () => SQ.filter(sqActive);

// ---------- each frame ----------
let tick = 0, t = 0;
export function updateQuests(dt) {
  t += dt;
  for (const o of objs) {
    const vis = objOn(o) && o.g.userData.under === !!G.indoor;
    o.g.visible = vis;
    if (vis) { o.g.userData.beam.material.opacity = 0.12 + Math.sin(t * 2.4) * 0.05; if (o.sp.model !== 'crate') o.g.children[0].rotation.y += dt; }
  }
  tick -= dt; if (tick > 0) return; tick = 0.5;
  checkSteps();
}

// ---------- the journal ----------
const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export function sideJournalHTML(part) {
  const act = SQ.filter(sqActive), done = SQ.filter(q => sqDone(q.id));
  const avail = SQ.filter(sqAvailable);
  let h = '';
  if (part === 'done') return done.length ? `<h3>Completed tasks <span class="dim">${done.length}/${SQ.length}</span></h3><div class="chips">${done.map(q => `<span class="chip">${escH(q.name)}</span>`).join('')}</div>` : '';
  if (act.length) h += `<h3>Tasks</h3>${act.map(q => `<div class="jq"><div class="jn">${q.main ? '★ ' : ''}${escH(q.name)}${sqReady(q) ? ' <span>Ready</span>' : ''} <em class="dim">· ${escH(GIVER[q.giver][0])}</em></div><div class="jd">${escH(q.intro)}</div><div class="jo">${escH(objective(q))}.</div></div>`).join('')}`;
  if (avail.length) h += `<div class="dim">People with work for you: ${[...new Set(avail.map(q => GIVER[q.giver][0]))].map(escH).join(', ')}. Look for the ! over their heads.</div>`;
  return h;
}
