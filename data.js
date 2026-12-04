/* Steelfall: Orbital Drop Command. All numbers and text live here. No DOM. */
(function (root) {
'use strict';
var SF = root.SF = root.SF || {};
var D = SF.D = {};

D.W = 1280; D.H = 720;
/* a won field can open up: each strip of new ground in turn (east of the field, then south under all of it), with its camps */
D.GROW = [{ dx: 640, dy: 0, camps: 2, side: 'east' }, { dx: 0, dy: 400, camps: 3, side: 'south' }];

D.TUNE = {
  extraPod: 0.06, bunks: 4, autoKeep: 150,
  autoUpKeep: 300,         // Auto upgrade buys gear levels and up-armor only while this much requisition stays in the bank
  autoBuyKeep: 150,        // Auto purchase buys ship fittings and call-in levels only while this much requisition stays in the bank
  replayPay: 0.5,          // share of a zone's reward paid for clearing it again on the same tour
  lootChance: 0.06, lootElite: 0.25,      // chance a hostile drops a supply, on every mission; elites (cost 4 and up) more often, a boss always
  fetchReach: 420, fetchHold: 240, fetchSafe: 140,      // a trooper with nothing to shoot goes for a drop this close; holders keep within fetchHold of the post; none with an awake hostile within fetchSafe of it
  prioNeed: 0.4,           // a priority call-in goes at this share of the target the ship usually waits for
  droneReach: 320, droneSpd: 170,      // a drone with nothing to shoot flies out for a drop this close to its Rigger and brings it back
  /* shipboard training */
  logMax: 60,                                                                       // drops kept in the mission log on the Records screen
  medCarry: 2, medCost: 25, autoMeds: 1, medHeal: 0.5, medReach: 120, medSelf: 0.45, medOther: 0.3,      // medipacks: a pouch of medCarry per trooper, medCost RQ each aboard, auto equip keeps autoMeds in every pouch; one heals the most hurt trooper within medReach, the carrier included, by medHeal of health, used by itself when the carrier falls below medSelf or a squadmate in reach below medOther
  svcReach: 150, svcAdd: 6, svcCd: 4, svcHp: 0.25, svcCap: 1, svcAt: 0.75,      // Engineers keep turrets running: within svcReach, every svcCd seconds, +svcAdd seconds of life and svcHp of its health back, up to svcCap times its first life in all, once it is under svcAt of its life or health
  drillXp: 25, drillMore: 0.2, drillCap: 4,      // experience a day for a trooper who drills aboard, 20% more for each Training deck level, and the level drills stop at (one higher for each deck level)
  crossCost: 90, crossDays: 3, crossLvl: 3,      // cross-training: requisition for the course, days aboard it takes, the level a trooper needs first
  crossPow: 0.7, crossCd: 1.5,                   // a second class's ability works at this strength and recharges this much slower
  cpStart: 3, cpMax: 10, cpRegen: 1 / 8, cpKill: 0.05,
  podDmg: 150, podRad: 85, dropTime: 1.6,
  wakeFirst: 30, wakeEvery: 20, aggro: 235,
  friendly: 0.35,         // share of call-in damage that lands on your own troopers
  coverCut: 0.35,
  budgetBase: 20, budgetTier: 9, budgetThreat: 2,
  enemyHp: 1.8, enemyDmg: 0.5, bossHp: 1.48, bossDmg: 0.465,
  hpTier: 0.063, dmgTier: 0.045,
  allyTier: 0.06,          // Colonial Guard health and damage a tier, so the garrison keeps up with the fight
  lvlHp: 0.01, lvlDmg: 0.005,      // the rest of a level comes from attribute points and feats
  xpDeploy: 15, xpKill: 2, xpKillCap: 24, xpWin: 20,
  xpHeal: 1 / 16, xpHealCap: 30, xpRevive: 12,   /* one point per 16 health restored to another trooper, and a flat bonus per revive */
  xpLvl: [0, 40, 100, 190, 320, 480, 700, 980, 1320, 1720],
  retrain: 60,             // requisition to take back every attribute point and feat
  shakeBase: 0.34, shakeTime: 4, shakeAcc: 0.78, shakeRate: 0.86, steelDmg: 1.1, steelTime: 5, furyDmg: 1.25, furyTime: 6,
  commission: 90,          // requisition to commission a Sergeant or above as a Second Lieutenant
  captain: 150,            // requisition to promote a First Lieutenant to Captain (every step is in D.OFFICER)
  calmCost: 45, calmBy: 2, // a decoy raid: pay to pull threat down
  clearPay: 0.3,           // clearing the field after a boss falls pays this much more requisition
  /* new ground: a won field opens up for those who push on (D.GROW) */
  growBudget: 0.55, growStep: 0.3,  // hostiles in a strip of new ground, as a share of a clear zone's; each later strip carries 30% more
  growPay: 0.35, growXp: 15,        // per strip cleared: this share of the zone's pay on top, and promotion points for each trooper
  growTime: 150, growWake: 28, growWakeEvery: 14,   // seconds added to the clock per strip; when its nearest camp wakes on its own, and the gap to the next
  growCp: 2,                // command points Fleet adds for each push, which also lands a supply drop by the squad
  megaRoll: 14, megaTwin: 20,   // each push rolls a d20: this or more sets an elite on the new ground to mega evolve when its camp wakes; a natural 20 sets two
  megaHp: 2.2, megaHpTier: 0.3, megaDmg: 1.6, megaSpd: 0.9, megaSize: 1.9,   // a Mega's health (times, plus this much a tier), damage, speed and size over the elite it was
  megaTrait: 1.75, megaAoe: 30, megaStun: 0.6,   // its faction's trait this many times over, the splash on every hit, the longest it stays stunned
  megaCamp: 0.7,            // a Mega's camp holds this share of its usual escort
  megaPay: 0.25, megaXp: 10,   // each Mega brought down on a won drop: this share more requisition, and this much experience for every trooper
  psiDmg: 2.5,             // a hostile under Dominate hits its own side this much harder than it hits the squad
  /* evolving enemies */
  evoTime: 30, evoNext: 1.5,      // seconds awake before a hostile evolves, and how much longer the second change takes
  evoHp: 1.4, evoDmg: 1.25, evoSpd: 1.06, evoMax: 2,   // what each change adds, and how many changes there are
  evoAuraMul: 2,                  // hostiles near a catalyst change this many times as fast
  catCap: 1, catCap2: 14,         // catalysts in one fight: one, or two from this tier on; never in a wave
  evoWave: 0.5,                   // hostiles that arrive in a wave, and all hostiles on a hold, evolve at this share of the pace
  evoBoss: 0.5,                   // a boss that arrives already evolved gets this share of the health and damage boost
  adaptAt: 0.5, adaptCut: 0.12, adaptRate: 0.5, adaptMin: 300,   // a faction adapts to a damage type once it is half of what hurts it, and then takes 12% less of it
  wellPull: 26, wellCore: 24, wellDps: 14,   // gravity wells: pull at the core (none at the rim), the crushing core, its damage a second
  /* endless waves */
  endlessMin: 5,           // waves to beat before an endless drop can extract
  endlessPay: 0.2,         // share of a clear zone's reward paid for every wave beaten
  waveFirst: 6, waveBreak: 7, waveForce: 45, waveBoss: 0.6,   // seconds to the first wave, the breather after one, the most a wave waits; boss health share
  waveHp: 0.05, waveDmg: 0.03,  // each wave past the first is this much tougher and hits this much harder, on top of the tier
  fieldXp: 30, fieldKill: 4, fieldWave: 10, fieldGain: 0.06, fieldPower: 2,   // field levels: cost, per kill point, per wave, share of the trooper's start added per level, a power every Nth
  itemLife: 25, xpWave: 6, // seconds a dropped item lies there; campaign experience per wave beaten
  /* a losing streak must always be possible to climb out of */
  threatMax: 6,            // threat never goes past this
  easeAt: 2,               // from this many lost drops in a row the enemy eases off, and Fleet steps in
  easeBy: 1,               // how far threat falls on each of those losses
  draftMax: 2,             // each further loss brings replacements one level better, up to this many above what the zone asks for
  bombard: 0.75, bombardBoss: 0.85, batteryRegen: 1.4, medevacHp: 1.2,
  kiaWin: 0.2, kiaLose: 0.6, kiaExtract: 0.4,
  holdTime: 95, waveEvery: 12,
  holdCap: 10,             // a hold's waves are sized as if the tier were at most this; past it they only get tougher
  tourSoft: 16, tourSoftRate: 0.5,   // on a later tour, tiers past 16 climb half as fast (the company tops out at level 9)
  extractTime: 8, wipeGrace: 6, timeout: 480
};

/* damage type against what it hits */
D.DMG = {
  kinetic:   { light: 1,   armored: 0.6,  struct: 0.4, shield: 0.8 },
  pierce:    { light: 1,   armored: 1.25, struct: 0.5, shield: 0.9 },
  explosive: { light: 1,   armored: 1.2,  struct: 1.7, shield: 0.7 },
  fire:      { light: 1.4, armored: 0.6,  struct: 0.5, shield: 0.4 },
  energy:    { light: 0.9, armored: 1.25, struct: 0.8, shield: 2.2 },
  acid:      { light: 1,   armored: 1.1,  struct: 0.3, shield: 0.6 },
  melee:     { light: 1,   armored: 0.8,  struct: 0.6, shield: 1 },
  orbital:   { light: 1,   armored: 1,    struct: 1.5, shield: 1.2 },
  raw:       { light: 1,   armored: 1,    struct: 0,   shield: 1 }
};
D.DTYPE_NAME = { kinetic: 'Kinetic', pierce: 'Armor piercing', explosive: 'Explosive', fire: 'Fire', energy: 'Energy', melee: 'Melee', acid: 'Acid', orbital: 'Orbital' };

/* enlisted and NCO ranks, one per level. The first five are the original ladder and are never replaced or renamed;
   levels 6 to 10 carry on above Master Sergeant. */
D.RANKS = ['Pvt', 'Cpl', 'Sgt', 'SSgt', 'MSgt', '1Sgt', 'SgtMaj', 'CSM', 'FSM', 'SMF'];
D.RANK_NAME = ['Private', 'Corporal', 'Sergeant', 'Staff Sergeant', 'Master Sergeant', 'First Sergeant', 'Sergeant Major',
  'Command Sergeant Major', 'Fleet Sergeant Major', 'Sergeant Major of the Fleet'];
/* officers are a separate commission, not a level: trooper.off is 0 (enlisted or NCO) or one of the six steps below.
   A commission changes the rank shown and the augment slots; from Major the senior officer in the pod also gives the
   squad a command bonus. Level, health and damage stay what they were.
   lvl: the level that step needs. cost: requisition for that step. free: the experience that earns that step for nothing,
   which waits in the Barracks until it is taken, so an NCO can keep climbing instead. */
D.OFFICER = [null,
  { abbr: '2Lt', name: 'Second Lieutenant', slots: 2, cost: 90, lvl: 3, free: 440 },
  { abbr: '1Lt', name: 'First Lieutenant', slots: 2, cost: 110, lvl: 3, free: 600 },
  { abbr: 'Cpt', name: 'Captain', slots: 3, cost: 150, lvl: 3, free: 820 },
  { abbr: 'Maj', name: 'Major', slots: 3, cost: 220, lvl: 5, free: 1100, cp: 1, regen: 1,
    text: 'The squad lands with 1 more command point.' },
  { abbr: 'LtCol', name: 'Lieutenant Colonel', slots: 4, cost: 300, lvl: 7, free: 1450, cp: 1, regen: 1.1,
    text: 'The squad lands with 1 more command point, and they build 10% faster.' },
  { abbr: 'Col', name: 'Colonel', slots: 4, cost: 400, lvl: 9, free: 1720, cp: 2, regen: 1.15,
    text: 'The squad lands with 2 more command points, and they build 15% faster.' }
];
D.COMMISSION_LVL = 3;      // Sergeant: the lowest rank that can be commissioned
D.NCO_SLOT2 = 6;           // First Sergeant: the level that gives anyone a second augment slot
/* every trooper carries one augment, from First Sergeant two; a commission gives more */
D.augSlots = function (lvl, off) { var o = D.OFFICER[off || 0]; return Math.max((lvl || 1) >= D.NCO_SLOT2 ? 2 : 1, o ? o.slots : 0); };
/* the senior officer's command bonus for a pod, or null below Major */
D.command = function (squad) {
  var top = 0;
  (squad || []).forEach(function (t) { if ((t.off || 0) > top) top = t.off; });
  return D.OFFICER[top] && D.OFFICER[top].cp ? D.OFFICER[top] : null;
};

/* ---------- augments: every trooper carries at least one ---------- */
/* kind: power = fires by itself on a cooldown, aura = always on around the officer, passive = always on for the officer */
D.AUGMENTS = {
  arc:     { name: 'Arc Lash', kind: 'power', cost: 110, cd: 11, range: 240, hop: 150, jumps: 5, dmg: 46, stun: 1.2, color: '#9fe8ff',
             text: 'Every 11 seconds a bolt jumps from the officer through up to 5 hostiles, hurting and stunning each one. Energy damage, so it rips shields.' },
  aegis:   { name: 'Aegis Projector', kind: 'power', cost: 100, cd: 24, rad: 130, dur: 5, cut: 0.45, color: '#7fd8ff',
             text: 'When a trooper nearby drops below about half health, throws a ward over everyone in reach: 45% less damage for 5 seconds.' },
  rally:   { name: 'Rally Beacon', kind: 'power', cost: 90, cd: 28, rad: 200, dur: 7, dmg: 1.3, color: '#ffd27a',
             text: 'When the fight turns heavy, troopers nearby deal 30% more damage for 7 seconds and shake off slows.' },
  oracle:  { name: 'Oracle Eye', kind: 'power', cost: 90, cd: 9, marks: 3, dur: 6, range: 1.2, acc: 0.08, color: '#ff6a8a',
             text: '+20% weapon range. Every 9 seconds marks the 3 toughest hostiles in sight, so everyone hits them 35% harder.' },
  gravity: { name: 'Gravity Snare', kind: 'power', cost: 100, cd: 18, range: 320, rad: 115, dmg: 30, slow: 3, color: '#b07af0',
             text: 'Every 18 seconds drags a knot of hostiles into one tight clump and slows them. Sets up grenades, flame and air strikes.' },
  phoenix: { name: 'Phoenix Core', kind: 'power', cost: 120, hp: 0.5, rad: 95, dmg: 90, color: '#ff9a4a',
             text: 'Once per drop, instead of going down the officer stands back up at half health in a ring of fire.' },
  nanite:  { name: 'Nanite Cloud', kind: 'aura', cost: 110, rad: 140, heal: 4, color: '#6fd69a',
             text: 'Troopers in reach mend 4 health per second, the officer included. Counts as healing toward promotion.' },
  relay:   { name: 'Strike Relay', kind: 'aura', cost: 100, cp: 1.25, cdRate: 1.25, color: '#ffb347',
             text: 'While this officer stands, command points build 25% faster and call-ins recharge 25% faster.' },
  reflex:  { name: 'Overclocked Reflexes', kind: 'passive', cost: 80, rate: 1.25, spd: 1.15, ab: 0.8, color: '#e0e6f0',
             text: '+25% rate of fire, +15% speed, and the class ability recharges 20% faster.' },
  plating: { name: 'Subdermal Plating', kind: 'passive', cost: 80, hp: 1.3, dr: 0.15, color: '#b9c4d6',
             text: '+30% health, and 15% of all damage shrugged off.' },
  orbital: { name: 'Orbital Spotter', kind: 'power', cost: 110, cd: 22, dmg: 170, rad: 46, clear: 70, color: '#ffcf5a',
             text: 'Every 22 seconds paints the toughest hostile in sight for a narrow lance from the ship: 170 damage in a tight circle. It holds while a trooper stands within 70 of the target.' },
  plasma:  { name: 'Plasma Nova', kind: 'power', cost: 100, cd: 13, rad: 110, dmg: 55, stun: 0.8, need: 3, color: '#ff7ad9',
             text: 'When 3 or more awake hostiles close within 110, a plasma burst hits everything in that ring for 55 energy damage and staggers it. Every 13 seconds at most.' },
  cryo:    { name: 'Cryo Shell', kind: 'power', cost: 100, cd: 17, range: 300, rad: 90, stun: 2.5, slow: 4, need: 3, dmg: 20, color: '#a8e6ff',
             text: 'Every 17 seconds freezes a knot of 3 or more hostiles within 300 solid for 2.5 seconds, then slows them.' },
  cloak:   { name: 'Cloak Field', kind: 'power', cost: 90, cd: 26, dur: 4, at: 0.45, color: '#9aa6c0',
             text: 'When the trooper drops below 45% health with hostiles close, a cloak hides them for 4 seconds: hostiles lose the target and look for another.' },
  adrenal: { name: 'Adrenal Surge', kind: 'power', cost: 90, cd: 30, at: 0.4, heal: 0.25, dur: 5, color: '#ff6a3a',
             text: 'When the trooper drops below 40% health in a fight, an adrenal shot heals 25% of health and doubles the rate of fire for 5 seconds. Every 30 seconds at most.' },
  overwatch: { name: 'Overwatch Link', kind: 'aura', cost: 100, rad: 200, range: 1.15, color: '#c9e36a',
             text: 'Troopers within 200, the officer included, get 15% more weapon range.' },
  fabricator: { name: 'Ability Fabricator', kind: 'aura', cost: 100, rad: 180, ab: 1.3, color: '#58e0c9',
             text: 'Troopers within 180, the officer included, recharge their abilities 30% faster.' },
  mechlink: { name: 'Mech Link', kind: 'aura', cost: 100, rad: 200, rate: 1.35, color: '#8fa8ff',
             text: 'Turrets, drones and Striders within 200 fire 35% faster.' },
  barrier: { name: 'Kinetic Barrier', kind: 'passive', cost: 90, shield: 0.2, wait: 3, regen: 0.15, color: '#5fc8ff',
             text: 'A barrier of 20% of health that takes hits before health and comes back 3 seconds after the last one. It stacks with a shield from the shield slot.' },
  leech:   { name: 'Leech Rounds', kind: 'passive', cost: 90, leech: 0.1, color: '#d0506e',
             text: '10% of the damage the trooper deals comes back as health.' },
  regen:   { name: 'Bio Regenerator', kind: 'passive', cost: 80, wait: 3, rate: 0.03, color: '#8fe39a',
             text: 'Out of fire for 3 seconds, the trooper mends 3% of health a second.' },
  ricochet: { name: 'Ricochet Rounds', kind: 'passive', cost: 90, chance: 0.3, hop: 110, mul: 0.5, color: '#ffe08a',
             text: 'A gun shot that hits has a 30% chance to bounce to another hostile within 110 for half damage. Not flame, melee or lobbed shells.' }
};
D.AUGMENT_ORDER = ['arc', 'gravity', 'oracle', 'rally', 'aegis', 'phoenix', 'nanite', 'relay', 'reflex', 'plating',
  'orbital', 'plasma', 'cryo', 'cloak', 'adrenal', 'overwatch', 'fabricator', 'mechlink', 'barrier', 'leech', 'regen', 'ricochet'];
/* what suits each class, best first: the Augments screen marks these as recommended, and auto augment buys them first,
   then what suits the world ahead */
D.AUG_PREF = {
  rifle: ['reflex', 'rally', 'ricochet', 'overwatch'], heavy: ['plating', 'reflex', 'ricochet', 'leech'], sniper: ['oracle', 'reflex', 'overwatch', 'orbital'],
  medic: ['nanite', 'aegis', 'regen', 'fabricator'], engineer: ['relay', 'arc', 'mechlink', 'barrier'], flamer: ['gravity', 'plating', 'leech', 'plasma'],
  vanguard: ['plating', 'aegis', 'plasma', 'regen'], scout: ['oracle', 'reflex', 'cloak', 'orbital'], grenadier: ['gravity', 'rally', 'cryo', 'overwatch'],
  walker: ['plating', 'arc', 'mechlink', 'barrier'], psychic: ['arc', 'aegis', 'cryo', 'fabricator'], rigger: ['relay', 'nanite', 'mechlink', 'fabricator'],
  jumper: ['phoenix', 'reflex', 'adrenal', 'plasma']
};
D.AUG_KIND = { power: 'Power', aura: 'Aura', passive: 'Implant' };

/* ---------- posts and orders ---------- */
/* every trooper has one order. Hold and Screen work around a post, a point on the map you can place. */
D.ORDERS = {
  push:   { name: 'Push', key: 'Q', color: '#ffb347', text: 'Fights forward with everyone else on Push.' },
  hold:   { name: 'Hold', key: 'W', color: '#7fe1ff', reach: 190, text: 'Stands at the post and leaves sleeping camps alone. Steps out a short way to reach a target, then walks back.' },
  screen: { name: 'Screen', key: 'E', color: '#c9d36a', reach: 320, text: 'Goes out to meet any awake hostile that comes near the post, then walks back.' },
  escort: { name: 'Escort', key: 'G', color: '#6fd69a', reach: 170, look: 260, text: 'Stays beside one trooper you choose and fights whatever is closest to that trooper.' }
};
D.ORDER_LIST = ['push', 'hold', 'screen', 'escort'];
D.POST_MAX = 240;          // how far from the pod a post can be set before the drop
D.CODE = { rifle: 'RIF', heavy: 'HVY', sniper: 'MKS', medic: 'MED', engineer: 'ENG', flamer: 'FLM', vanguard: 'VAN', scout: 'SCT', grenadier: 'GRN', walker: 'STR', psychic: 'PSI', rigger: 'DRN', jumper: 'JMP' };
/* where each class belongs in a formation: 0 front, 1 middle, 2 back */
D.ROW = { vanguard: 0, walker: 0, flamer: 0, heavy: 0, jumper: 0, rifle: 1, engineer: 1, scout: 1, rigger: 1, grenadier: 2, medic: 2, sniper: 2, psychic: 2 };
D.FORMS = { ring: { name: 'Ring', text: 'A tight circle around the pod.' }, line: { name: 'Line', text: 'One wide row facing the nearest camp.' },
  ranks: { name: 'Ranks', text: 'Tough classes in front, Medics and Marksmen behind.' }, wedge: { name: 'Wedge', text: 'An arrowhead with the toughest trooper at the point.' } };
D.FORM_LIST = ['ring', 'line', 'ranks', 'wedge'];

/* ---------- difficulty ---------- */
D.DIFF = {
  easy:   { name: 'Recruit', budget: 0.78, dmg: 0.88, rq: 1, text: 'About a fifth fewer hostiles, and they hit 12% softer.' },
  normal: { name: 'Regular', budget: 1, dmg: 1, rq: 1, text: 'The standard fight.' },
  hard:   { name: 'Veteran', budget: 1.2, dmg: 1.1, rq: 1.15, text: 'A fifth more hostiles that hit 10% harder. Zones pay 15% more.' }
};
D.DIFF_ORDER = ['easy', 'normal', 'hard'];

/* ---------- Fleet aid: offered on a zone after a failed drop there ---------- */
D.AID = {
  bombard: { name: 'Softening bombardment', text: 'The ship shells the camps before the drop: a quarter fewer hostiles, and a marked target starts 15% weaker.' },
  seat:    { name: 'Overloaded pod', text: 'One extra seat in the pod for this drop.' },
  battery: { name: 'Hot batteries', text: 'Land with full command points, and they build 40% faster all drop.' },
  medevac: { name: 'Medevac on station', text: 'The squad lands with 20% more health, and nobody downed on this drop dies.' }
};
D.AID_ORDER = ['bombard', 'seat', 'battery', 'medevac'];

/* ---------- trooper classes ---------- */
D.CLASSES = {
  rifle: { name: 'Rifleman', color: '#7fb2e5', hp: 110, armor: 'light', spd: 78, range: 250, dmg: 11, rate: 1.6, dtype: 'kinetic', acc: 0.9, stand: 0.85, slots: 1, cost: 40,
    ab: { id: 'frag', name: 'Frag grenade', cd: 9 },
    text: 'Steady at every range. Throws a grenade into any knot of hostiles.',
    good: 'Light infantry and swarms', bad: 'Armor and structures' },
  heavy: { name: 'Heavy', color: '#e0a15a', hp: 165, armor: 'armored', spd: 58, range: 235, dmg: 6, rate: 5, dtype: 'pierce', acc: 0.8, stand: 0.8, slots: 1, cost: 60, slowHit: 1,
    ab: { id: 'overdrive', name: 'Overdrive', cd: 14 },
    text: 'Armor piercing machine gun that slows what it hits. Overdrive doubles the rate of fire for 4 seconds.',
    good: 'Armored targets, holding a line', bad: 'Slow to reposition' },
  sniper: { name: 'Marksman', color: '#c9d36a', hp: 80, armor: 'light', spd: 72, range: 430, dmg: 58, rate: 0.4, dtype: 'pierce', acc: 0.97, stand: 0.95, kite: 120, slots: 1, cost: 60, prio: 1,
    ab: { id: 'killshot', name: 'Killshot', cd: 10 },
    text: 'Picks off artillery, snipers and healers first. Killshot hits the toughest target for triple damage.',
    good: 'Open ground, priority targets', bad: 'Fog, sandstorm, blizzard, jungle' },
  medic: { name: 'Medic', color: '#6fd69a', hp: 95, armor: 'light', spd: 82, range: 200, dmg: 6, rate: 1.2, dtype: 'kinetic', acc: 0.85, stand: 0.9, kite: 110, slots: 1, cost: 55, heal: 16,
    ab: { id: 'stim', name: 'Stim wave', cd: 16 },
    text: 'Heals the worst wounded trooper in reach and earns promotion points for the health restored. Sergeants and above can revive one downed trooper per drop. Halves toxic and acid damage for the squad.',
    good: 'Long fights, toxic ground, acid rain', bad: 'Almost no firepower' },
  engineer: { name: 'Engineer', color: '#58c7d9', hp: 100, armor: 'light', spd: 76, range: 225, dmg: 12, rate: 1.3, dtype: 'energy', acc: 0.9, stand: 0.85, slots: 1, cost: 60,
    ab: { id: 'sentry', name: 'Deploy sentry', cd: 20 },
    text: 'Arc carbine shreds shields and machines. Drops a short lived sentry gun every 20 seconds, and keeps turrets running longer.',
    good: 'Shields, machines, holding ground', bad: 'Swarms up close' },
  flamer: { name: 'Flamer', color: '#f0743a', hp: 130, armor: 'light', spd: 76, range: 125, dmg: 4.4, rate: 5, dtype: 'fire', acc: 1, stand: 0.75, slots: 1, cost: 55, cone: 0.5,
    ab: { id: 'inferno', name: 'Inferno', cd: 15 },
    text: 'Burns everything in a cone. Inferno lights a ring of fire around the trooper.',
    good: 'Swarms and light infantry', bad: 'Rain, shields, armor, long range fights' },
  vanguard: { name: 'Vanguard', color: '#b9c4d6', hp: 270, armor: 'armored', spd: 84, range: 22, dmg: 20, rate: 1.2, dtype: 'melee', acc: 1, stand: 0, slots: 1, cost: 65, melee: 1, dr: 0.25,
    ab: { id: 'taunt', name: 'Bulwark', cd: 10 },
    text: 'Shield and shock maul. Bulwark slams the maul down in a shockwave, pulls nearby hostiles onto the Vanguard and raises a barrier.',
    good: 'Melee swarms, protecting the back line', bad: 'Artillery and snipers' },
  scout: { name: 'Scout', color: '#a58be0', hp: 85, armor: 'light', spd: 112, range: 195, dmg: 5, rate: 3.2, dtype: 'kinetic', acc: 0.88, stand: 0.85, kite: 90, slots: 1, cost: 50, spotter: 1,
    ab: { id: 'mark', name: 'Mark target', cd: 8 },
    text: 'Spotter. While a Scout stands, weather costs the squad half as much range and call-ins scatter far less. Marks the toughest target for 35% extra damage.',
    good: 'Bad weather, boss hunts, call-in accuracy', bad: 'Fragile' },
  grenadier: { name: 'Grenadier', color: '#d6c15a', hp: 105, armor: 'light', spd: 70, range: 290, dmg: 34, rate: 0.45, dtype: 'explosive', acc: 1, stand: 0.9, kite: 110, slots: 1, cost: 60, lob: 1, aoe: 48,
    ab: { id: 'cluster', name: 'Cluster shot', cd: 14 },
    text: 'Lobbed explosive shells. Cracks structures and armor and punishes anything bunched up.',
    good: 'Structures, armor, clusters', bad: 'Gale winds, fast single targets' },
  walker: { name: 'Strider', color: '#e85d5d', hp: 480, armor: 'armored', spd: 52, range: 270, dmg: 16, rate: 2, dtype: 'explosive', acc: 0.85, stand: 0.8, slots: 2, cost: 150, aoe: 20, big: 1, need: 'walker',
    ab: { id: 'rockets', name: 'Rocket rack', cd: 9 },
    text: 'A two seat combat walker. Autocannon and a rocket rack. Fills 2 pod seats.',
    good: 'Everything, for a price', bad: 'Ion storms, slow, two seats' },
  /* specialists */
  psychic: { name: 'Psychic', color: '#d38cff', hp: 90, armor: 'light', spd: 76, range: 240, dmg: 14, rate: 0.9, dtype: 'energy', acc: 0.97, stand: 0.9, kite: 100, slots: 1, cost: 75, psi: 1,
    ab: { id: 'psi', name: 'Psionics', cd: 9 },
    text: 'Mind bolts that rip shields. Psionics picks one of three powers as the fight needs it: Psychic Barrier wards hurt squadmates, Mind Blast hurts and stuns a crowd, Dominate turns a strong hostile on its own side for 6 seconds.',
    good: 'Shields, elite hostiles, crowds', bad: 'Fragile, light damage between powers' },
  rigger: { name: 'Drone Rigger', color: '#8fa8ff', hp: 95, armor: 'light', spd: 78, range: 220, dmg: 8, rate: 1.5, dtype: 'kinetic', acc: 0.88, stand: 0.9, kite: 110, slots: 1, cost: 65,
    ab: { id: 'drone', name: 'Launch drone', cd: 16 },
    text: 'Launches a gun drone that flies beside the Rigger for 18 seconds and shoots whatever comes near. Hostiles shoot the drone instead of the squad.',
    good: 'Long fights, swarms, soaking fire', bad: 'Little firepower of its own' },
  jumper: { name: 'Jump Trooper', color: '#ff8fb0', hp: 140, armor: 'light', spd: 96, range: 150, dmg: 9, rate: 1.8, dtype: 'kinetic', acc: 0.9, stand: 0.85, slots: 1, cost: 65,
    ab: { id: 'jump', name: 'Death from above', cd: 12 },
    text: 'Jump pack and assault shotgun. Leaps onto a knot of hostiles or a gunner standing back, and the landing hurts and stuns everything near it.',
    good: 'Artillery, snipers, crowds behind a line', bad: 'Lands alone in the middle of them' }
};
D.CLASS_ORDER = ['rifle', 'heavy', 'sniper', 'medic', 'engineer', 'flamer', 'vanguard', 'scout', 'grenadier', 'walker', 'psychic', 'rigger', 'jumper'];
D.SPECIALISTS = ['psychic', 'rigger', 'jumper'];
/* cross-training: a trooper learns a second class's ability aboard the ship. Psionics cannot be taught, a Strider is a
   vehicle, and a Strider crew cannot cross-train */
D.CROSS_NO = ['walker', 'psychic'];
/* what each ability does on its own, for a trooper who learns it: none of the class's other traits come with it */
D.AB_TEXT = {
  frag: 'Throws a grenade into a knot of two or more hostiles, or at one big one.',
  overdrive: 'Doubles the trooper\'s own rate of fire for 4 seconds when a target is in range.',
  killshot: 'One armor piercing shot at the toughest hostile in range, for over three times a Marksman\'s round.',
  stim: 'When two or more troopers close by are hurt, or one badly, heals everyone within reach.',
  sentry: 'Drops a short lived sentry gun beside the trooper when a target is in range.',
  inferno: 'Lights a ring of fire around the trooper when hostiles crowd in or a big one gets close.',
  taunt: 'With two or more hostiles nearby: a shockwave hits every hostile close by and staggers all but bosses, then they are pulled onto the trooper for 4 seconds and a barrier goes up.',
  mark: 'Marks the toughest hostile in reach for 35% extra damage from everyone.',
  cluster: 'Lobs a spread of explosive shells onto the target.',
  drone: 'Launches a gun drone that flies beside the trooper for 18 seconds and shoots whatever comes near.',
  jump: 'Leaps onto a crowd, or a gunner standing back, and stuns what is around the landing.'
};

/* ---------- traits ---------- */
D.TRAITS = {
  bughunter: { name: 'Bug Hunter', text: '+20% damage against the Brood.', vs: 'brood' },
  scrapper:  { name: 'Scrapper', text: '+20% damage against the Rust Choir.', vs: 'choir' },
  manhunter: { name: 'Manhunter', text: '+20% damage against the Severed.', vs: 'severed' },
  voidproof: { name: 'Voidproof', text: '+20% damage against the Veiled.', vs: 'veiled' },
  woodcutter:{ name: 'Woodcutter', text: '+20% damage against the Overgrowth.', vs: 'bloom' },
  ashbreaker:{ name: 'Ashbreaker', text: '+20% damage against the Ashen Legion.', vs: 'ashen' },
  cold:      { name: 'Cold Blooded', text: 'Ignores blizzard and tundra penalties.', ignore: ['blizzard', 'tundra'] },
  sandrunner:{ name: 'Sandrunner', text: 'Ignores sandstorm and dune penalties.', ignore: ['sandstorm', 'dunes'] },
  nighteyes: { name: 'Night Eyes', text: 'Ignores fog and night penalties.', ignore: ['fog', 'night'] },
  mudfoot:   { name: 'Mudfoot', text: 'Ignores marsh mud, rain and jungle penalties.', ignore: ['marsh', 'rain', 'jungle'] },
  tough:     { name: 'Tough', text: '+15% health.', hp: 1.15 },
  deadeye:   { name: 'Deadeye', text: '+10% weapon range.', range: 1.1 },
  quick:     { name: 'Quick', text: '+12% movement speed.', spd: 1.12 },
  rapid:     { name: 'Rapid', text: '+10% rate of fire.', rate: 1.1 },
  lucky:     { name: 'Lucky', text: 'Half as likely to die when downed.', lucky: 1 },
  ironlung:  { name: 'Iron Lungs', text: 'Ignores ashfall, heat and acid rain.', ignore: ['ashfall', 'heat', 'acid'] }
};
D.TRAIT_KEYS = Object.keys(D.TRAITS);

/* ---------- attributes ---------- */
/* every class has a typical spread (30 points); a trooper is stronger or weaker by the difference from it.
   per: what one point above the class is worth. main is the attribute that drives the class weapon. */
D.ATTR = {
  str: { name: 'Strength', code: 'STR', color: '#e88a5a', text: 'Melee, flame and machine gun damage, and a little health.' },
  aim: { name: 'Aim', code: 'AIM', color: '#c9d36a', text: 'Gun and launcher damage, and accuracy.' },
  agi: { name: 'Agility', code: 'AGI', color: '#a58be0', text: 'Movement and rate of fire.' },
  grt: { name: 'Grit', code: 'GRT', color: '#6fd69a', text: 'Health, and a better chance of living after going down.' },
  wit: { name: 'Wits', code: 'WIT', color: '#58c7d9', text: 'Abilities recharge faster. Healing, sentries and marks work better.' },
  nrv: { name: 'Nerve', code: 'NRV', color: '#e6c15a', text: 'Keeps steady when squadmates fall, and shrugs off a little damage.' }
};
D.ATTR_LIST = ['str', 'aim', 'agi', 'grt', 'wit', 'nrv'];
D.ATTR_MAX = 12;
D.ATTR_PER = { mainDmg: 0.026, strHp: 0.01, aimAcc: 0.01, agiSpd: 0.02, agiRate: 0.014, grtHp: 0.033, grtLive: 0.05, witCd: 0.026, witHeal: 0.04, nrvDr: 0.009, nrvShake: 0.06 };
D.CLASS_ATTR = {
  rifle:     { main: 'aim', str: 5, aim: 6, agi: 5, grt: 5, wit: 4, nrv: 5 },
  heavy:     { main: 'str', str: 7, aim: 5, agi: 3, grt: 6, wit: 4, nrv: 5 },
  sniper:    { main: 'aim', str: 3, aim: 8, agi: 5, grt: 3, wit: 6, nrv: 5 },
  medic:     { main: 'wit', str: 4, aim: 4, agi: 5, grt: 5, wit: 7, nrv: 5 },
  engineer:  { main: 'wit', str: 4, aim: 5, agi: 4, grt: 4, wit: 8, nrv: 5 },
  flamer:    { main: 'str', str: 6, aim: 3, agi: 5, grt: 6, wit: 4, nrv: 6 },
  vanguard:  { main: 'str', str: 8, aim: 2, agi: 5, grt: 7, wit: 3, nrv: 5 },
  scout:     { main: 'agi', str: 3, aim: 5, agi: 8, grt: 3, wit: 6, nrv: 5 },
  grenadier: { main: 'aim', str: 6, aim: 6, agi: 4, grt: 5, wit: 5, nrv: 4 },
  walker:    { main: 'aim', str: 5, aim: 6, agi: 4, grt: 5, wit: 6, nrv: 4 },
  psychic:   { main: 'wit', str: 3, aim: 5, agi: 4, grt: 4, wit: 8, nrv: 6 },
  rigger:    { main: 'wit', str: 4, aim: 5, agi: 5, grt: 4, wit: 7, nrv: 5 },
  jumper:    { main: 'agi', str: 6, aim: 4, agi: 7, grt: 5, wit: 3, nrv: 5 }
};

/* ---------- backgrounds: what they did before, worth nothing overall ---------- */
D.BACKS = {
  dock:    { name: 'Dock hand', text: 'Loaded freighters by hand when the cranes were down, which was always.', attr: { str: 2, agi: -1, wit: -1 } },
  farm:    { name: 'Colony farmer', text: 'Thirty seasons of bad soil and worse weather.', attr: { grt: 2, aim: -1, agi: -1 } },
  racer:   { name: 'Canyon racer', text: 'Won two cups, wrecked nine skiffs.', attr: { agi: 2, grt: -1, wit: -1 } },
  miner:   { name: 'Deep miner', text: 'Learned to work in the dark with the roof talking.', attr: { str: 1, grt: 1, aim: -1, agi: -1 } },
  hunter:  { name: 'Frontier hunter', text: 'Fed a whole settlement with one rifle.', attr: { aim: 2, str: -1, nrv: -1 } },
  nurse:   { name: 'Ward nurse', text: 'Night shift in a plague ward. Nothing here is worse.', attr: { wit: 1, nrv: 1, str: -1, aim: -1 } },
  mech:    { name: 'Hangar mechanic', text: 'Can hear what is wrong with an engine from across a deck.', attr: { wit: 2, agi: -1, nrv: -1 } },
  teach:   { name: 'Schoolteacher', text: 'Kept forty children calm through a hull breach.', attr: { nrv: 1, wit: 1, str: -2 } },
  guard:   { name: 'Prison guard', text: 'Has been stared at by professionals.', attr: { nrv: 2, agi: -1, wit: -1 } },
  athlete: { name: 'Zero-g athlete', text: 'Two medals and a bad knee.', attr: { agi: 1, str: 1, wit: -2 } },
  clerk:   { name: 'Records clerk', text: 'Signed up after filing one casualty list too many.', attr: { wit: 2, str: -1, grt: -1 } },
  salvage: { name: 'Wreck salvager', text: 'Crawled through dead ships for scrap and air.', attr: { agi: 1, grt: 1, nrv: -2 } },
  cadet:   { name: 'Academy cadet', text: 'Top of the class. Has never been shot at.', attr: { aim: 1, nrv: 1, grt: -2 } },
  cook:    { name: "Ship's cook", text: 'Three hundred meals a day through two mutinies.', attr: { grt: 1, nrv: 1, agi: -2 } }
};
D.BACK_LIST = Object.keys(D.BACKS);

/* ---------- personalities: each helps and costs something, and it shows in the fight ---------- */
/* fx merges like a feat. mind names a rule in sim.js that is worked out while they fight. */
D.PERS = {
  hothead: { name: 'Hothead', up: '+7% damage. Flies into a fury when a squadmate goes down: +25% damage for 6 seconds.', down: 'Takes 7% more damage.', fx: { dmg: 1.07, taken: 1.07, fury: 1 }, likes: ['showoff', 'gambler'], clash: ['careful', 'stoic'],
    lines: { rest: ['When do we drop?', 'I am done cleaning this thing. Point me at something.', 'Sitting still is worse than getting shot at.'], win: 'They folded. I was just warming up.', loss: 'Send us back. Right now. Send us back.', down: 'That was MINE to take!' } },
  stoic: { name: 'Stoic', up: 'Never shaken.', down: 'Moves 5% slower.', fx: { steady: 1, spd: 0.95 }, likes: ['dutiful', 'grim'], clash: ['hothead', 'joker'],
    lines: { rest: ['Fine.', 'The kit is clean. I am rested. That is all there is.', 'Weather is weather.'], win: 'Done.', loss: 'We learn it and go again.', down: 'Keep moving.' } },
  protector: { name: 'Protector', up: 'Takes 14% less damage near a trooper who is under half health.', down: '4% less damage.', fx: { dmg: 0.96 }, mind: 'protector', likes: ['warm', 'dutiful'], clash: ['loner', 'showoff'],
    lines: { rest: ['Has everybody eaten?', 'Stay close to me down there.', 'I count heads in my sleep.'], win: 'Everyone back on the pod. That is the only score I keep.', loss: 'I should have been closer.', down: 'No, no, behind me!' } },
  showoff: { name: 'Showoff', up: '+9% damage with another trooper within sight to see it.', down: '5% less damage with nobody near.', fx: {}, mind: 'showoff', likes: ['hothead', 'joker'], clash: ['protector', 'careful'],
    lines: { rest: ['Did you see the last one? Did you actually see it?', 'They should put a camera on my helmet.', 'I do my best work with an audience.'], win: 'Somebody tell me that was recorded.', loss: 'We do not talk about this one.', down: 'I had the shot lined up!' } },
  careful: { name: 'Careful', up: 'Takes 7% less damage.', down: 'Fires 5% slower.', fx: { taken: 0.93, rate: 0.95 }, likes: ['curious', 'dutiful'], clash: ['hothead', 'gambler', 'showoff'],
    lines: { rest: ['I checked the seals twice. Three times.', 'What is the extraction plan? No, the real one.', 'Slow is alive.'], win: 'Nobody died of hurry.', loss: 'I said it was too quiet.', down: 'Get to cover first!' } },
  loner: { name: 'Loner', up: '+10% damage with nobody close by.', down: '4% less damage in a crowd.', fx: {}, mind: 'loner', likes: ['stoic', 'grim'], clash: ['joker', 'warm', 'protector'],
    lines: { rest: ['I will be on the lower deck.', 'It is loud in here.', 'Give me a ridge and leave me to it.'], win: 'Good. Quiet again.', loss: 'Too many boots in one place.', down: 'One less. Do not bunch up.' } },
  joker: { name: 'Joker', up: 'Troopers nearby are harder to shake and recover twice as fast.', down: '3% less accurate.', fx: { acc: -0.03, joker: 1 }, likes: ['showoff', 'warm', 'gambler'], clash: ['stoic', 'loner', 'grim'],
    lines: { rest: ['Pod coffee again. Somebody is trying to kill us from inside.', 'I have named all the dents. That one is Gerald.', 'If I die, my locker goes to whoever laughs hardest.'], win: 'And that is why they pay us. They do pay us, yes?', loss: 'Well. I have had worse birthdays.', down: 'Hey! Hey, stay with me, I have not told you the good one!' } },
  dutiful: { name: 'Dutiful', up: 'On Hold, Screen or Escort: +7% damage and 5% less taken.', down: '3% less damage on Push.', fx: {}, mind: 'dutiful', likes: ['stoic', 'protector', 'careful'], clash: ['gambler'],
    lines: { rest: ['Standing by.', 'Give me a post and I will be there when you look.', 'Orders are a kindness.'], win: 'Objective met. Report is already written.', loss: 'The order stands until it is done.', down: 'Holding. Holding!' } },
  gambler: { name: 'Gambler', up: '12% chance to hit for double.', down: '5% less accurate.', fx: { crit: 0.12, acc: -0.05 }, likes: ['hothead', 'joker'], clash: ['dutiful', 'careful'],
    lines: { rest: ['Two to one it rains down there.', 'I have a feeling about this one. I always have a feeling.', 'Lucky boots. Do not touch the lucky boots.'], win: 'The house loses again.', loss: 'Odds were bad. I liked the odds.', down: 'Double it. I am not done.' } },
  curious: { name: 'Curious', up: '+20% experience.', down: '3% less damage.', fx: { xp: 1.2, dmg: 0.97 }, likes: ['careful', 'warm'], clash: ['grim'],
    lines: { rest: ['Why do they nest facing the wind?', 'I kept a sample. Do not tell the quartermaster.', 'I have eleven questions about that last camp.'], win: 'Did you notice how they moved at the end?', loss: 'I think I see what we missed.', down: 'Where did that come from?' } },
  grim: { name: 'Grim', up: '+16% damage while any squadmate is down.', down: '3% less damage while nobody is.', fx: {}, mind: 'grim', likes: ['stoic', 'loner'], clash: ['joker', 'curious', 'warm'],
    lines: { rest: ['Somebody always stays down there.', 'I wrote the letters already.', 'Enjoy the quiet. It is on loan.'], win: 'This time.', loss: 'I know how this goes.', down: 'Then they all pay for it.' } },
  warm: { name: 'Warm', up: 'Heals 15% better. Makes friends twice as fast.', down: '4% less damage.', fx: { heal: 1.15, dmg: 0.96, friendly: 1 }, likes: ['protector', 'joker', 'curious'], clash: ['loner', 'grim'],
    lines: { rest: ['I saved you the good bunk.', 'Tell me about home. Go on, we have an hour.', 'Nobody eats alone on my deck.'], win: 'Look at you all. Look at us.', loss: 'Come here. All of you. Sit down.', down: 'I have got you, I have got you!' } }
};
D.PERS_LIST = Object.keys(D.PERS);

/* ---------- bonds ---------- */
D.BOND = { friend: 5, comrade: 12, rival: -3, reach: 170,
  friendDmg: 1.04, comradeDmg: 1.08, comradeTaken: 0.95, rivalDmg: 1.05, rivalTaken: 1.05, grief: 2 };

/* ---------- feats: one at levels 2, 4, 6, 8 and 10 ---------- */
/* req: attribute floors. need: another feat first. cls: that class only.
   fx keys that multiply: hp dmg rate spd range cd heal xp abDmg vsBoss vsStruct vsShield taken. The rest add or switch on. */
D.FEATS = {
  tough:     { name: 'Hard to Kill', text: '+12% health.', req: { grt: 5 }, fx: { hp: 1.12 } },
  steady:    { name: 'Steady Hands', text: '+7% accuracy and +5% weapon range.', req: { aim: 5 }, fx: { acc: 0.07, range: 1.05 } },
  quickdraw: { name: 'Quick Draw', text: '+9% rate of fire.', req: { agi: 5 }, fx: { rate: 1.09 } },
  fleet:     { name: 'Fleet of Foot', text: '+15% movement and 4% less damage taken.', req: { agi: 5 }, fx: { spd: 1.15, taken: 0.96 } },
  ironwill:  { name: 'Iron Will', text: 'Never shaken, and 4% less damage taken.', req: { nrv: 6 }, fx: { steady: 1, taken: 0.96 } },
  killer:    { name: 'Killer Instinct', text: '10% chance to hit for double.', req: { aim: 5 }, fx: { crit: 0.1 } },
  devast:    { name: 'Devastator', text: 'Those hits do triple instead, with 4% more of them.', need: 'killer', fx: { critMul: 1, crit: 0.04 } },
  wind:      { name: 'Second Wind', text: 'Once per drop, recovers 35% of health on falling below 30%.', req: { grt: 6 }, fx: { second: 1 } },
  adren:     { name: 'Adrenaline', text: 'Every kill gives back 5% of health.', req: { str: 5 }, fx: { adren: 0.05 } },
  giant:     { name: 'Giant Slayer', text: '+18% damage against targets and other big hostiles.', req: { nrv: 5 }, fx: { vsBoss: 1.18 } },
  demo:      { name: 'Demolitionist', text: '+30% damage against structures.', req: { wit: 5 }, fx: { vsStruct: 1.3 } },
  dugin:     { name: 'Dug In', text: '13% less damage taken on a Hold order.', req: { grt: 5 }, fx: { dugin: 1 } },
  first:     { name: 'First Through the Hatch', text: '+16% damage for the first 20 seconds on the ground.', req: { nrv: 5 }, fx: { first: 1 } },
  last:      { name: 'Last Stand', text: 'Under 35% health: +20% damage and 10% less taken.', req: { nrv: 6 }, fx: { last: 1 } },
  study:     { name: 'Field Study', text: '+25% experience.', req: { wit: 5 }, fx: { xp: 1.25 } },
  lucky:     { name: 'Lucky Star', text: 'Half as likely to die after going down.', fx: { live: 0.5 } },
  mentor:    { name: 'Mentor', text: 'Everyone else on the drop earns 10% more experience.', req: { nrv: 5, wit: 5 }, fx: { mentor: 1 } },
  team:      { name: 'Team Player', text: 'Makes friends twice as fast, and bonds are worth half as much again.', fx: { friendly: 1, team: 1 } },
  drill:     { name: 'Ability Drill', text: 'The class ability recharges 15% faster.', req: { wit: 5 }, fx: { cd: 0.85 } },
  cover:     { name: 'Covering Fire', text: 'Hits slow the target for a moment.', req: { aim: 5 }, fx: { slow: 0.7 } },
  fragspec:  { name: 'Frag Specialist', text: 'Grenades hit 40% harder.', cls: 'rifle', fx: { abDmg: 1.4 } },
  doubletap: { name: 'Double Tap', text: '14% of shots are followed by another at once.', cls: 'rifle', fx: { dbl: 0.14 } },
  suppress:  { name: 'Suppressor', text: 'Slows last twice as long, and +6% accuracy.', cls: 'heavy', fx: { slowMul: 2, acc: 0.06 } },
  beltfed:   { name: 'Belt Fed', text: 'Overdrive lasts 3 seconds longer.', cls: 'heavy', fx: { abDur: 3 } },
  headhunt:  { name: 'Headhunter', text: 'Killshot hits 35% harder.', cls: 'sniper', fx: { abDmg: 1.35 } },
  longwatch: { name: 'Long Watch', text: '+8% range, and +15% damage on a Hold order.', cls: 'sniper', fx: { range: 1.08, watch: 1 } },
  surgeon:   { name: 'Field Surgeon', text: 'Heals 20% better and can revive one more trooper per drop.', cls: 'medic', fx: { heal: 1.2, revive: 1 } },
  chemist:   { name: 'Combat Chemist', text: 'Stim wave also gives everyone it touches +30% damage for 5 seconds.', cls: 'medic', fx: { stimRally: 5 } },
  twin:      { name: 'Twin Sentries', text: 'Drops two sentries instead of one.', cls: 'engineer', fx: { twin: 1 } },
  coils:     { name: 'Overcharged Coils', text: '+30% damage against shields.', cls: 'engineer', fx: { vsShield: 1.3 } },
  napmix:    { name: 'Sticky Mix', text: 'Burns hurt twice as much.', cls: 'flamer', fx: { burn: 2 } },
  wildfire:  { name: 'Wildfire', text: 'Inferno is 35% wider and lasts 3 seconds longer.', cls: 'flamer', fx: { abRad: 1.35, abDur: 3 } },
  bulwark:   { name: 'Bulwark Master', text: 'The Bulwark barrier and shockwave are twice as strong and reach further.', cls: 'vanguard', fx: { abDmg: 2, abRad: 1.25 } },
  shockmaul: { name: 'Shockwave Maul', text: 'Every swing also hits whatever stands beside the target.', cls: 'vanguard', fx: { maul: 46 } },
  path:      { name: 'Pathfinder', text: '+8% movement, and camps notice the squad 15% later while this Scout stands.', cls: 'scout', fx: { spd: 1.08, path: 1 } },
  mark2:     { name: 'Deadly Mark', text: 'Marks two targets at once, for 4 seconds longer.', cls: 'scout', fx: { marks: 1, abDur: 4 } },
  clusterx:  { name: 'Cluster Expert', text: 'Cluster shot fires two more shells.', cls: 'grenadier', fx: { shells: 2 } },
  boom:      { name: 'Bigger Boom', text: 'Shells burst 25% wider.', cls: 'grenadier', fx: { aoe: 1.25 } },
  reactive:  { name: 'Reactive Plating', text: '14% less damage taken.', cls: 'walker', fx: { taken: 0.86 } },
  rockstorm: { name: 'Rocket Storm', text: 'The rocket rack fires three more rockets.', cls: 'walker', fx: { shells: 3 } },
  mindstorm: { name: 'Mindstorm', text: 'Mind Blast hits 40% harder and reaches 25% wider.', cls: 'psychic', fx: { abDmg: 1.4, abRad: 1.25 } },
  dominator: { name: 'Dominator', text: 'Dominate and Psychic Barrier last 3 seconds longer.', cls: 'psychic', fx: { abDur: 3 } },
  swarm:     { name: 'Drone Swarm', text: 'Launches two drones at once.', cls: 'rigger', fx: { drones: 1 } },
  hardened:  { name: 'Hardened Frames', text: 'Drones have 60% more health, fly 6 seconds longer and fire arc rounds that rip shields.', cls: 'rigger', fx: { droneHp: 1.6, abDur: 6, arcDrone: 1 } },
  shockland: { name: 'Shock Landing', text: 'The landing reaches 30% wider and stuns a second longer.', cls: 'jumper', fx: { abRad: 1.3, abDur: 4 } },
  afterburn: { name: 'Afterburner', text: 'The jump pack recharges in three quarters of the time, and the landing hits 40% harder.', cls: 'jumper', fx: { cd: 0.75, abDmg: 1.4 } }
};
D.FEAT_LIST = Object.keys(D.FEATS);
/* ---------- camp events: one scene on the ship, some days between drops ---------- */
/* need: who the scene is about. {a} and {b} are troopers, {who} is whoever is sent.
   A choice is sure, or a check on one attribute by a, b or anyone (the player picks).
   Odds are 50% at diff, 8% a point, 15% for a personality that suits it or does not.
   fx: rq threat xp{role} xpAll bond bondWho bondAll out{role} calm heal attr{role} aug boon{hp dmg cp nerve path} */
D.EVENTS = {
  /* one for each personality */
  gym: { name: 'Loud in the gym', need: 'pers:hothead', text: '{a} has challenged the whole deck to a bout, gloves optional. {b} just said yes.', choices: [
    { label: 'Let them fight', check: { attr: 'str', diff: 5, who: 'a', plus: ['hothead'], minus: ['careful'] }, good: { say: '{a} wins clean, then helps {b} up. The deck roars.', fx: { bond: 3, xp: { a: 15, b: 10 } } }, bad: { say: 'It stops being a game. {b} limps to the infirmary.', fx: { bond: -3, out: { b: 1 } } } },
    { label: 'Turn it into a lesson', check: { attr: 'wit', diff: 5, who: 'b', plus: ['dutiful', 'curious'] }, good: { say: '{b} talks everyone through each throw. Even {a} takes notes.', fx: { xpAll: 8 } }, bad: { say: '{a} walks out halfway through.', fx: { bond: -1 } } },
    { label: 'Shut it down', sure: { say: 'The gym goes quiet. {a} salutes a little too sharply.', fx: {} } }] },
  watch: { name: 'The long watch', need: 'pers:stoic', text: '{a} has stood three night watches in a row and told nobody.', choices: [
    { label: 'Ask what is wrong', check: { attr: 'nrv', diff: 5, who: 'any', plus: ['warm', 'protector'], minus: ['hothead', 'showoff'] }, good: { say: '{who} sits with {a} until the shift ends. In the last hour, {a} talks.', fx: { bondWho: 4, calm: 'a' } }, bad: { say: '{a} says nothing for four hours. {who} gives up.', fx: {} } },
    { label: 'Read the watch log', sure: { say: 'Every light on the surface is in there, timed to the second.', fx: { boon: { path: 1 } } } }] },
  ward: { name: 'Headcount', need: 'pers:protector', text: '{a} keeps walking the infirmary at night, counting bunks.', choices: [
    { label: 'Put them to work', check: { attr: 'wit', diff: 5, who: 'a', plus: ['warm'] }, good: { say: 'The medics gain a pair of hands, and the wounded a day.', fx: { heal: 'all', xp: { a: 15 } } }, bad: { say: '{a} faints beside a bunk and is put in it.', fx: { out: { a: 1 } } } },
    { label: 'Order them to sleep', sure: { say: 'They do, for eleven hours.', fx: { boon: { hp: 1.04 } } } }] },
  dare: { name: 'The dare', need: 'pers:showoff', text: '{a} says they can clear the obstacle deck blindfolded. Money is moving.', choices: [
    { label: 'Back them', cost: 15, check: { attr: 'agi', diff: 6, who: 'a', plus: ['showoff'] }, good: { say: 'Eighteen seconds, blindfolded, with a bow at the end.', fx: { rq: 50, xp: { a: 15 } } }, bad: { say: 'Eleven seconds, then the wall.', fx: { out: { a: 1 } } } },
    { label: 'Make {b} race them', check: { attr: 'agi', diff: 5, who: 'b', plus: ['gambler', 'hothead'] }, good: { say: 'A dead heat. Both claim it. Neither stops grinning.', fx: { bond: 3, xp: { a: 15, b: 15 } } }, bad: { say: '{a} wins by a deck and will not let {b} forget it.', fx: { bond: -2 } } },
    { label: 'Put the blindfold away', sure: { say: 'The bets are returned. Most of them.', fx: {} } }] },
  list: { name: 'Forty faults', need: 'pers:careful', text: '{a} has a list of forty things wrong with the drop pod, in order of how they would kill you.', choices: [
    { label: 'Fix all forty', cost: 25, sure: { say: 'The pod has never been this quiet.', fx: { boon: { hp: 1.06, cp: 1 } } } },
    { label: 'Fix the top five', check: { attr: 'wit', diff: 5, who: 'a', plus: ['careful', 'curious'] }, good: { say: 'One of the five was a cracked retro line.', fx: { boon: { hp: 1.05 }, xp: { a: 15 } } }, bad: { say: 'Four were paint. One was a smell.', fx: {} } },
    { label: 'Fly it as it is', sure: { say: '{a} reads the list aloud at dinner.', fx: { boon: { nerve: -1 } } } }] },
  missing: { name: 'Missing at muster', need: 'pers:loner', text: '{a} is not in their bunk, and not answering.', choices: [
    { label: 'Send someone to look', check: { attr: 'wit', diff: 5, who: 'any', plus: ['loner', 'warm', 'curious'], minus: ['showoff', 'joker'] }, good: { say: '{who} finds {a} in the hull blister, watching the planet turn. They watch it together.', fx: { bondWho: 4, xp: { who: 10 } } }, bad: { say: '{who} finds {a}, who wanted not to be found.', fx: { bondWho: -2 } } },
    { label: 'Leave them be', sure: { say: '{a} is back by breakfast, rested.', fx: { calm: 'a', xp: { a: 10 } } } }] },
  prank: { name: 'Sealant', need: 'pers:joker', text: '{a} has filled {b}\'s boots with hull sealant. It has set.', choices: [
    { label: 'Laugh first', check: { attr: 'nrv', diff: 5, who: 'b', plus: ['joker', 'warm', 'showoff'], minus: ['stoic', 'grim', 'hothead'] }, good: { say: '{b} walks the deck in them all day. The deck is better for it.', fx: { bond: 3, boon: { nerve: 1 } } }, bad: { say: '{b} does not laugh.', fx: { bond: -3 } } },
    { label: 'Make {a} chip them out', check: { attr: 'grt', diff: 5, who: 'a' }, good: { say: 'Six hours with a chisel. Everyone stops by to help, or to watch.', fx: { xpAll: 5 } }, bad: { say: '{a} chips the toe off one boot.', fx: { bond: -1, rq: -5 } } }] },
  inspect: { name: 'Inspection', need: 'pers:dutiful', text: '{a} wants a full kit inspection. Nobody else does.', choices: [
    { label: 'Back {a}', check: { attr: 'nrv', diff: 5, who: 'a', plus: ['dutiful', 'stoic'] }, good: { say: 'Two bad seals and a jammed feed, found on deck and not down there.', fx: { boon: { dmg: 1.05 } } }, bad: { say: '{b} says what everyone was thinking.', fx: { bond: -2 } } },
    { label: 'Let the deck sleep', sure: { say: 'They sleep.', fx: { boon: { hp: 1.04 } } } }] },
  cards: { name: 'Card table', need: 'pers:gambler', text: '{a} is up forty and wants a bigger game.', choices: [
    { label: 'Stake them', cost: 20, check: { attr: 'wit', diff: 5, who: 'a', plus: ['gambler'] }, good: { say: 'The quartermaster folds on the last hand.', fx: { rq: 60 } }, bad: { say: 'The quartermaster did not fold.', fx: {} } },
    { label: 'Deal {b} in', check: { attr: 'wit', diff: 5, who: 'b', plus: ['gambler', 'joker'], minus: ['dutiful'] }, good: { say: '{b} cleans out the mess crew. {a} takes a cut.', fx: { rq: 22, bond: 2 } }, bad: { say: '{b} loses a month of desserts to {a}.', fx: { bond: -2 } } },
    { label: 'Close the table', sure: { say: 'The cards go back in the box.', fx: {} } }] },
  sample: { name: 'The jar', need: 'pers:curious', text: '{a} kept something from the last drop. It is in a jar. It is moving.', choices: [
    { label: 'Study it', check: { attr: 'wit', diff: 6, who: 'a', plus: ['curious', 'careful'] }, good: { say: 'Now everyone knows where to aim.', fx: { boon: { dmg: 1.06 }, xp: { a: 20 } } }, bad: { say: 'The jar was the only thing stopping it.', fx: { out: { a: 1 } } } },
    { label: 'Sell it to Fleet science', sure: { say: 'A courier takes it away at arm\'s length.', fx: { rq: 22 } } },
    { label: 'Out of the airlock', sure: { say: 'It waves.', fx: { xpAll: 3 } } }] },
  letters: { name: 'Letters', need: 'pers:grim', text: '{a} has written farewell letters for the whole company. Yours is good.', choices: [
    { label: 'Read one aloud', check: { attr: 'nrv', diff: 5, who: 'any', plus: ['joker', 'warm', 'grim'], minus: ['careful'] }, good: { say: '{who} reads it straight through. Somewhere in the middle it becomes funny, and then it does not.', fx: { bondWho: 3, boon: { nerve: 2 } } }, bad: { say: '{who} cannot finish it.', fx: { boon: { nerve: -1 } } } },
    { label: 'Lock them in the safe', sure: { say: 'They will keep.', fx: {} } }] },
  dinner: { name: 'Dinner', need: 'pers:warm', text: '{a} is cooking for the deck out of whatever is left.', choices: [
    { label: 'Open the good stores', cost: 20, check: { attr: 'wit', diff: 4, who: 'a', plus: ['warm'] }, good: { say: 'For an hour nobody talks about the drop.', fx: { bondAll: 2, boon: { hp: 1.05 } } }, bad: { say: 'It was the fish. It is always the fish.', fx: { boon: { hp: 0.96 } } } },
    { label: 'Rations only', sure: { say: 'It is still better than usual.', fx: { bond: 1, xpAll: 2 } } }] },
  /* what is going on between them */
  words: { name: 'Words in the mess', need: 'clash', text: '{a} and {b} are nose to nose over a tray. The room has gone quiet.', choices: [
    { label: 'Talk them down', check: { attr: 'nrv', diff: 5, who: 'any', plus: ['warm', 'joker', 'protector'], minus: ['hothead'] }, good: { say: '{who} says one sentence. Both of them sit.', fx: { bond: 5, xp: { who: 15 } } }, bad: { say: '{who} ends up between them.', fx: { bond: -2 } } },
    { label: 'Same work detail, all week', check: { attr: 'grt', diff: 5, who: 'a' }, good: { say: 'By the third day they are arguing about the work instead.', fx: { bond: 4, xp: { a: 10, b: 10 } } }, bad: { say: 'A wrench is thrown. It lands.', fx: { bond: -2, out: { b: 1 } } } },
    { label: 'Keep them apart', sure: { say: 'Different shifts. It will hold for now.', fx: {} } }] },
  bunk: { name: 'An empty bunk', need: 'grief', text: '{a} has not slept since the last drop. The bunk across from theirs is still made.', choices: [
    { label: 'Hold a service', cost: 10, sure: { say: 'The whole company stands. Names are said.', fx: { calm: 'all', boon: { nerve: 1 } } } },
    { label: 'Have someone sit with them', check: { attr: 'nrv', diff: 4, who: 'any', plus: ['warm', 'grim', 'protector'], minus: ['joker', 'showoff'] }, good: { say: '{who} does not say anything useful, and stays anyway.', fx: { calm: 'a', bondWho: 4 } }, bad: { say: '{who} says the wrong thing.', fx: { bondWho: -1 } } },
    { label: 'Keep them busy', check: { attr: 'grt', diff: 5, who: 'a' }, good: { say: '{a} strips and oils every rifle on the ship.', fx: { calm: 'a', xp: { a: 20 } } }, bad: { say: '{a} strips a rifle and cannot put it back.', fx: { boon: { nerve: -1 } } } }] },
  bed: { name: 'Out of bed', need: 'wounded', text: '{a} is dressed, armed and telling everyone they are fit.', choices: [
    { label: 'Let the medics decide', check: { attr: 'grt', diff: 5, who: 'a', plus: ['stoic', 'hothead'] }, good: { say: 'Signed off. Reluctantly.', fx: { heal: 'a' } }, bad: { say: 'A stitch goes.', fx: { out: { a: 1 } } } },
    { label: 'Back to bed', sure: { say: '{a} lies down in their boots.', fx: {} } }] },
  drill: { name: 'A drill of their own', need: 'friends', text: '{a} and {b} have worked something out between them. They want to show the company.', choices: [
    { label: 'Everyone learns it', check: { attr: 'wit', diff: 5, who: 'a', plus: ['dutiful', 'curious'] }, good: { say: 'It takes an afternoon. It is worth a year.', fx: { boon: { dmg: 1.05 }, bond: 1 } }, bad: { say: 'It only works if you are {a} and {b}.', fx: { xp: { a: 10, b: 10 } } } },
    { label: 'Let them polish it', sure: { say: 'They drill until lights out.', fx: { xp: { a: 15, b: 15 } } } }] },
  score: { name: 'The scoreboard', need: 'rivals', text: '{a} and {b} are chalking kills on the bulkhead. It is close.', choices: [
    { label: 'Make it official', check: { attr: 'nrv', diff: 5, who: 'a', plus: ['showoff', 'gambler'] }, good: { say: 'The whole company wants its name up there.', fx: { boon: { dmg: 1.06 } } }, bad: { say: 'Somebody wipes out a tally. Nobody owns up.', fx: { bond: -2, boon: { nerve: -1 } } } },
    { label: 'Wipe the board', check: { attr: 'nrv', diff: 5, who: 'any', plus: ['stoic', 'dutiful'], minus: ['showoff'] }, good: { say: '{who} wipes it, then hands them both the cloth.', fx: { bond: 4 } }, bad: { say: 'It is back by morning, in paint.', fx: { bond: -1 } } }] },
  door: { name: 'Open door', need: 'officer', text: '{a} has set a chair outside the bunkroom and told the company to say what they like.', choices: [
    { label: 'Hear them all', check: { attr: 'nrv', diff: 5, who: 'a', plus: ['warm', 'stoic', 'protector'], minus: ['hothead'] }, good: { say: 'It takes until morning. Nobody asks for anything. They just wanted to be asked.', fx: { boon: { nerve: 2 }, bondAll: 1, xp: { a: 20 } } }, bad: { say: 'By the ninth complaint, {a} is arguing back.', fx: { bond: -2 } } },
    { label: 'Fix one thing now', cost: 15, sure: { say: 'Hot water, for the first time in a month.', fx: { boon: { hp: 1.05 } } } }] },
  /* the ship and the sky */
  crates: { name: 'Crates on the wrong dock', need: 'any', text: 'Six unmarked crates, no guard, and a quartermaster at lunch.', choices: [
    { label: 'Take one', check: { attr: 'agi', diff: 6, who: 'any', plus: ['gambler', 'joker'], minus: ['dutiful', 'careful'] }, good: { say: '{who} walks off with it as if it were laundry.', fx: { rq: 40 } }, bad: { say: 'The quartermaster does not eat lunch.', fx: { rq: -15 } } },
    { label: 'Look inside first', check: { attr: 'wit', diff: 7, who: 'any', plus: ['curious'] }, good: { say: '{who} finds surgical steel and a Fleet seal. It is meant for officers.', fx: { aug: 1 } }, bad: { say: 'Dried beans, six crates of them.', fx: {} } },
    { label: 'Report it', sure: { say: 'A finder\'s fee, and a nod.', fx: { rq: 12 } } }] },
  call: { name: 'Distress call', need: 'any', text: 'A weak voice on the old colony band, close to tomorrow\'s drop.', choices: [
    { label: 'Send a skiff', check: { attr: 'agi', diff: 5, who: 'any', plus: ['protector', 'hothead'], minus: ['careful'] }, good: { say: '{who} brings back four colonists and what they know.', fx: { rq: 20, threat: -1 } }, bad: { say: 'It was a recording. {who} comes back on a stretcher.', fx: { out: { who: 1 } } } },
    { label: 'Trace it', check: { attr: 'wit', diff: 5, who: 'any', plus: ['curious', 'careful'] }, good: { say: '{who} pins every relay between here and there, and where they are watched from.', fx: { boon: { path: 1 } } }, bad: { say: 'Static.', fx: {} } },
    { label: 'Log it', sure: { say: 'It stops at midnight.', fx: {} } }] },
  codes: { name: 'Enemy signals', need: 'threat', text: 'The enemy is talking more than usual, and it is talking about you.', choices: [
    { label: 'Break the code', check: { attr: 'wit', diff: 6, who: 'any', plus: ['curious', 'stoic'] }, good: { say: '{who} has it by dawn. Half their patrols are somewhere else now.', fx: { threat: -2, xp: { who: 20 } } }, bad: { say: 'They notice you listening.', fx: { threat: 1 } } },
    { label: 'Jam them', cost: 20, sure: { say: 'Loud, crude and effective.', fx: { threat: -1 } } },
    { label: 'Let them talk', sure: { say: 'They talk.', fx: {} } }] },
  sims: { name: 'The simulator is free', need: 'any', text: 'Another company cancelled. Six hours in the big simulator.', choices: [
    { label: 'One trooper, the hard course', check: { attr: 'aim', diff: 6, who: 'any', plus: ['showoff', 'loner', 'hothead'] }, good: { say: '{who} clears it. There is a plaque, but somebody stole it.', fx: { xp: { who: 45 } } }, bad: { say: '{who} dies nineteen times and learns nineteen things.', fx: { xp: { who: 15 } } } },
    { label: 'The whole company', sure: { say: 'Everybody gets an hour. Nobody gets enough.', fx: { xpAll: 7 } } },
    { label: 'Rent it out', sure: { say: 'The other company uncancels, for a price.', fx: { rq: 18 } } }] },
  panel: { name: 'A loose panel', need: 'any', text: 'One plate of the pod\'s heat shield rings wrong when you knock on it.', choices: [
    { label: 'Haul it off and reseat it', check: { attr: 'str', diff: 6, who: 'any', plus: ['stoic', 'dutiful'] }, good: { say: '{who} carries it alone. It seats with a thud you can feel in your teeth.', fx: { boon: { hp: 1.06 } } }, bad: { say: 'The plate slips. {who} will be fine in a day.', fx: { out: { who: 1 } } } },
    { label: 'Weld it where it is', check: { attr: 'wit', diff: 5, who: 'any', plus: ['careful', 'curious'] }, good: { say: '{who} lays a bead like a signature.', fx: { boon: { hp: 1.04 }, xp: { who: 10 } } }, bad: { say: 'It holds. It also rattles.', fx: { boon: { nerve: -1 } } } },
    { label: 'Pay the yard', cost: 25, sure: { say: 'Done by dinner.', fx: { boon: { hp: 1.06 } } } }] },
  veteran: { name: 'The old hand', need: 'any', text: 'A retired drop sergeant on the dock offers to teach one of yours something.', choices: [
    { label: 'Pay for the lesson', cost: 40, check: { attr: 'wit', diff: 5, who: 'any', plus: ['curious', 'dutiful', 'stoic'], minus: ['hothead'] }, good: { say: '{who} comes back quieter, and better.', fx: { attr: { who: 1 } } }, bad: { say: '{who} comes back with a headache and a few good stories.', fx: { xp: { who: 25 } } } },
    { label: 'Listen for free', sure: { say: 'The stories are mostly true.', fx: { xpAll: 4 } } }] }
};
D.EVENT_LIST = Object.keys(D.EVENTS);
D.EVENT_CHANCE = 0.62;      // how often a day between drops has one

D.LVL_MAX = 10;
D.PTS_PER_LVL = 2;

D.FIRST = ['Mara', 'Jonas', 'Tessa', 'Dev', 'Ilse', 'Rourke', 'Anya', 'Cole', 'Priya', 'Marek', 'Sela', 'Tobin', 'Nadia', 'Hale', 'Kiri', 'Bram', 'Odessa', 'Luc', 'Yara', 'Finn', 'Greta', 'Oren', 'Zofia', 'Dane', 'Imani', 'Stellan', 'Rhea', 'Kasim', 'Wren', 'Emeric', 'Suri', 'Gideon'];
D.LAST = ['Voss', 'Okafor', 'Lindqvist', 'Reyes', 'Tanaka', 'Brandt', 'Halloran', 'Mbeki', 'Castellan', 'Drummond', 'Ferreira', 'Kowal', 'Navarro', 'Sato', 'Thorne', 'Ueda', 'Varga', 'Whitlock', 'Zamora', 'Ashby', 'Bexley', 'Corrigan', 'Duarte', 'Eklund', 'Farrow', 'Gantry', 'Hollis', 'Ibarra', 'Jessup', 'Kestrel', 'Lowry', 'Maddox'];

/* ---------- enemies ---------- */
/* ai: melee, ranged, bomber, burrow, sniper, artillery, healer, blink, catalyst, boss.  w = pick weight, min = first tier it appears.
   evoAura: a catalyst makes the hostiles within this reach evolve faster */
D.FACTIONS = {
  brood: {
    budget: 1.5,
    name: 'The Brood', short: 'Brood', color: '#b04a8c', accent: '#e7c04a',
    text: 'A burrowing swarm. Almost all of it is soft, fast and close range.',
    tips: 'Fire and area damage erase it. Vanguards hold the tide. It shrugs off acid rain and toxic pools.',
    ignore: ['acid', 'toxic'], struct: 'hive', boss: 'matriarch',
    units: {
      skitter:  { name: 'Skitter', hp: 26, armor: 'light', spd: 125, range: 14, dmg: 7, rate: 1.4, dtype: 'melee', ai: 'melee', cost: 1, r: 7, w: 10, min: 1 },
      spitter:  { name: 'Spitter', hp: 38, armor: 'light', spd: 70, range: 235, dmg: 13, rate: 0.5, dtype: 'acid', ai: 'ranged', lob: 1, aoe: 28, cost: 2, r: 9, w: 5, min: 1 },
      bloater:  { name: 'Bloater', hp: 50, armor: 'light', spd: 92, range: 10, dmg: 0, rate: 1, dtype: 'acid', ai: 'bomber', boom: { dmg: 46, rad: 62, dtype: 'acid' }, cost: 2, r: 11, w: 3, min: 2 },
      tunneler: { name: 'Tunneler', hp: 75, armor: 'light', spd: 95, range: 15, dmg: 15, rate: 1.1, dtype: 'melee', ai: 'burrow', cost: 3, r: 10, w: 3, min: 3, prio: 2 },
      brute:    { name: 'Carapace Brute', hp: 340, armor: 'armored', spd: 58, range: 20, dmg: 30, rate: 0.8, dtype: 'melee', ai: 'melee', cost: 6, r: 16, w: 2, min: 3 },
      lurker:   { name: 'Spine Lurker', hp: 48, armor: 'light', spd: 60, range: 400, dmg: 26, rate: 0.35, dtype: 'pierce', ai: 'sniper', cost: 3, r: 9, w: 2, min: 2, prio: 3 },
      mutagen:  { name: 'Mutagen', hp: 130, armor: 'light', spd: 62, range: 210, dmg: 10, rate: 0.8, dtype: 'acid', ai: 'catalyst', lob: 1, aoe: 22, evoAura: 170, cost: 4, r: 11, w: 1, min: 9, prio: 3 },
      hive:     { name: 'Hive Spire', hp: 460, armor: 'struct', spd: 0, range: 0, dmg: 0, rate: 0, dtype: 'melee', ai: 'struct', spawn: { unit: 'skitter', every: 5.5, cap: 5 }, cost: 5, r: 26 },
      matriarch:{ name: 'Brood Matriarch', hp: 2300, armor: 'armored', spd: 40, range: 30, dmg: 46, rate: 0.7, dtype: 'melee', ai: 'boss', aoe: 60, cost: 30, r: 34, boss: 1,
        specials: [{ k: 'spawn', unit: 'skitter', n: 3, cd: 9 }, { k: 'volley', n: 3, cd: 6, dmg: 26, rad: 40, dtype: 'acid' }] }
    }
  },
  choir: {
    budget: 1.05,
    name: 'The Rust Choir', short: 'Rust Choir', color: '#c4703a', accent: '#ff4a3a',
    text: 'Machines that never stopped building. Armored, patient and long ranged.',
    tips: 'Bring armor piercing, explosives and Engineers. An Ion Pulse freezes them. Heat and blizzards do not slow them.',
    ignore: ['heat', 'blizzard'], struct: 'fabricator', boss: 'colossus', machine: 1,
    units: {
      drone:    { name: 'Rifle Drone', hp: 48, armor: 'armored', spd: 72, range: 245, dmg: 8, rate: 1.2, dtype: 'kinetic', ai: 'ranged', cost: 2, r: 8, w: 10, min: 1 },
      roller:   { name: 'Roller Mine', hp: 34, armor: 'armored', spd: 150, range: 10, dmg: 0, rate: 1, dtype: 'explosive', ai: 'bomber', boom: { dmg: 48, rad: 58, dtype: 'explosive' }, cost: 2, r: 8, w: 4, min: 1 },
      longshot: { name: 'Longshot', hp: 44, armor: 'armored', spd: 55, range: 430, dmg: 32, rate: 0.3, dtype: 'pierce', ai: 'sniper', cost: 3, r: 8, w: 3, min: 2, prio: 3 },
      mortar:   { name: 'Mortar Platform', hp: 120, armor: 'armored', spd: 0, range: 540, dmg: 30, rate: 0.22, dtype: 'explosive', ai: 'artillery', aoe: 52, cost: 4, r: 13, w: 2, min: 3, prio: 3 },
      bulwark:  { name: 'Bulwark', hp: 210, shield: 160, armor: 'armored', spd: 50, range: 255, dmg: 22, rate: 0.6, dtype: 'explosive', ai: 'ranged', aoe: 24, cost: 6, r: 15, w: 2, min: 3 },
      welder:   { name: 'Welder Drone', hp: 60, armor: 'armored', spd: 78, range: 150, dmg: 0, rate: 1, dtype: 'kinetic', ai: 'healer', heal: 13, cost: 3, r: 8, w: 2, min: 2, prio: 3 },
      refit:    { name: 'Refit Node', hp: 150, armor: 'armored', spd: 52, range: 235, dmg: 8, rate: 1, dtype: 'kinetic', ai: 'catalyst', evoAura: 170, cost: 4, r: 11, w: 1, min: 9, prio: 3 },
      fabricator:{ name: 'Fabricator', hp: 540, armor: 'struct', spd: 0, range: 0, dmg: 0, rate: 0, dtype: 'kinetic', ai: 'struct', spawn: { unit: 'drone', every: 7.5, cap: 4 }, cost: 5, r: 28 },
      colossus: { name: 'Kiln Colossus', hp: 2000, shield: 400, armor: 'armored', spd: 34, range: 300, dmg: 34, rate: 0.5, dtype: 'explosive', ai: 'boss', aoe: 45, cost: 30, r: 36, boss: 1,
        specials: [{ k: 'spawn', unit: 'roller', n: 2, cd: 13 }, { k: 'volley', n: 3, cd: 7, dmg: 30, rad: 44, dtype: 'explosive' }] }
    }
  },
  severed: {
    budget: 0.72,
    name: 'The Severed', short: 'Severed', color: '#8a9a4a', accent: '#d9463a',
    text: 'Renegade colonial militia. Riflemen, gun trucks, rockets and their own field medics.',
    tips: 'Kill the medics and rocket teams first. Marksmen and air strikes earn their seat here. They fight blind at night like you do.',
    ignore: [], struct: 'bunker', boss: 'crawler',
    units: {
      militia:  { name: 'Militia', hp: 44, armor: 'light', spd: 76, range: 240, dmg: 8, rate: 1.3, dtype: 'kinetic', ai: 'ranged', cost: 1.5, r: 8, w: 10, min: 1 },
      gunner:   { name: 'Gunner', hp: 85, armor: 'light', spd: 60, range: 235, dmg: 5, rate: 4.5, dtype: 'kinetic', ai: 'ranged', slowHit: 1, cost: 3, r: 9, w: 4, min: 1 },
      rocketeer:{ name: 'Rocket Team', hp: 50, armor: 'light', spd: 66, range: 330, dmg: 36, rate: 0.3, dtype: 'explosive', ai: 'ranged', lob: 1, aoe: 44, cost: 3, r: 8, w: 3, min: 2, prio: 3 },
      sawbones: { name: 'Sawbones', hp: 55, armor: 'light', spd: 80, range: 150, dmg: 0, rate: 1, dtype: 'kinetic', ai: 'healer', heal: 12, cost: 3, r: 8, w: 2, min: 2, prio: 3 },
      technical:{ name: 'Gun Truck', hp: 270, armor: 'armored', spd: 105, range: 250, dmg: 7, rate: 4, dtype: 'kinetic', ai: 'ranged', cost: 6, r: 16, w: 2, min: 3 },
      saboteur: { name: 'Saboteur', hp: 46, armor: 'light', spd: 120, range: 10, dmg: 0, rate: 1, dtype: 'explosive', ai: 'bomber', boom: { dmg: 52, rad: 60, dtype: 'explosive' }, cost: 2.5, r: 8, w: 3, min: 2 },
      armorer:  { name: 'Armorer', hp: 110, armor: 'light', spd: 66, range: 225, dmg: 9, rate: 1, dtype: 'kinetic', ai: 'catalyst', evoAura: 170, cost: 4, r: 9, w: 1, min: 9, prio: 3 },
      bunker:   { name: 'Bunker', hp: 620, armor: 'struct', spd: 0, range: 290, dmg: 7, rate: 3.5, dtype: 'kinetic', ai: 'struct', spawn: { unit: 'militia', every: 10, cap: 3 }, cost: 6, r: 28 },
      crawler:  { name: "Warlord's Crawler", hp: 3200, armor: 'armored', spd: 36, range: 340, dmg: 55, rate: 0.35, dtype: 'explosive', ai: 'boss', aoe: 50, cost: 30, r: 36, boss: 1,
        specials: [{ k: 'spawn', unit: 'militia', n: 2, cd: 9 }, { k: 'mortar', n: 4, cd: 8, dmg: 34, rad: 46, dtype: 'explosive' }] }
    }
  },
  veiled: {
    budget: 0.8,
    name: 'The Veiled', short: 'Veiled', color: '#5ad0e0', accent: '#b07af0',
    text: 'Shielded things of light that step through space. Fragile once the shield is gone.',
    tips: 'Energy weapons and an Ion Pulse strip shields. An ion storm strips them for you. Fog and night do not blind them.',
    ignore: ['fog', 'night'], struct: 'rift', boss: 'eidolon',
    units: {
      wisp:     { name: 'Wisp', hp: 20, shield: 18, armor: 'light', spd: 130, range: 150, dmg: 6, rate: 1.5, dtype: 'energy', ai: 'ranged', cost: 1.5, r: 7, w: 10, min: 1 },
      lancer:   { name: 'Lancer', hp: 46, shield: 40, armor: 'light', spd: 68, range: 300, dmg: 19, rate: 0.7, dtype: 'energy', ai: 'ranged', cost: 3, r: 9, w: 5, min: 1 },
      phantom:  { name: 'Phantom', hp: 62, shield: 20, armor: 'light', spd: 110, range: 16, dmg: 24, rate: 1.2, dtype: 'melee', ai: 'blink', cost: 4, r: 9, w: 3, min: 2, prio: 2 },
      caller:   { name: 'Stormcaller', hp: 60, shield: 40, armor: 'light', spd: 50, range: 480, dmg: 30, rate: 0.25, dtype: 'energy', ai: 'artillery', aoe: 46, cost: 4, r: 9, w: 2, min: 3, prio: 3 },
      warden:   { name: 'Warden', hp: 170, shield: 220, armor: 'armored', spd: 52, range: 200, dmg: 10, rate: 1, dtype: 'energy', ai: 'ranged', aura: 130, cost: 5, r: 14, w: 2, min: 3, prio: 2 },
      mirage:   { name: 'Mirage', hp: 30, shield: 30, armor: 'light', spd: 140, range: 10, dmg: 0, rate: 1, dtype: 'energy', ai: 'bomber', boom: { dmg: 40, rad: 64, dtype: 'energy' }, cost: 2, r: 8, w: 3, min: 2 },
      shaper:   { name: 'Shaper', hp: 60, shield: 70, armor: 'light', spd: 72, range: 245, dmg: 12, rate: 0.8, dtype: 'energy', ai: 'catalyst', evoAura: 170, cost: 4, r: 10, w: 1, min: 9, prio: 3 },
      rift:     { name: 'Rift', hp: 400, shield: 220, armor: 'struct', spd: 0, range: 0, dmg: 0, rate: 0, dtype: 'energy', ai: 'struct', spawn: { unit: 'wisp', every: 4.5, cap: 6 }, cost: 5, r: 26 },
      eidolon:  { name: 'The Eidolon', hp: 3000, shield: 900, armor: 'light', spd: 60, range: 320, dmg: 30, rate: 0.9, dtype: 'energy', ai: 'boss', cost: 30, r: 30, boss: 1,
        specials: [{ k: 'spawn', unit: 'wisp', n: 3, cd: 9 }, { k: 'nova', cd: 10, dmg: 60, rad: 115, dtype: 'energy' }, { k: 'blink', cd: 8 }] }
    }
  },
  bloom: {
    budget: 1.2,
    name: 'The Overgrowth', short: 'Overgrowth', color: '#4f9a3a', accent: '#f2a0d0',
    text: 'Engineered growth from an old seed world that never stopped spreading. It roots, it creeps, and it grows back.',
    tips: 'Fire burns it out: Flamers, napalm and flame turrets earn their seat. Kill the Sap Tenders and the Heart Trees first or it all grows back. Rain, marsh and jungle do not slow it.',
    ignore: ['rain', 'marsh', 'jungle'], struct: 'heart', boss: 'elder',
    units: {
      creeper:  { name: 'Creeper', hp: 34, armor: 'light', spd: 105, range: 14, dmg: 8, rate: 1.2, dtype: 'melee', ai: 'melee', cost: 1, r: 8, w: 10, min: 1 },
      thorn:    { name: 'Thornspitter', hp: 60, armor: 'light', spd: 45, range: 260, dmg: 11, rate: 0.9, dtype: 'pierce', ai: 'ranged', cost: 2, r: 10, w: 5, min: 1 },
      seedpod:  { name: 'Seed Pod', hp: 40, armor: 'light', spd: 80, range: 10, dmg: 0, rate: 1, dtype: 'acid', ai: 'bomber', boom: { dmg: 40, rad: 70, dtype: 'acid' }, cost: 2, r: 10, w: 3, min: 2 },
      strangler:{ name: 'Root Strangler', hp: 95, armor: 'light', spd: 70, range: 18, dmg: 18, rate: 1, dtype: 'melee', ai: 'burrow', cost: 3, r: 10, w: 3, min: 2, prio: 2 },
      barkhulk: { name: 'Bark Hulk', hp: 420, armor: 'armored', spd: 46, range: 22, dmg: 32, rate: 0.7, dtype: 'melee', ai: 'melee', aoe: 30, cost: 6, r: 17, w: 2, min: 3 },
      tender:   { name: 'Sap Tender', hp: 70, armor: 'light', spd: 60, range: 160, dmg: 0, rate: 1, dtype: 'acid', ai: 'healer', heal: 14, cost: 3, r: 9, w: 2, min: 2, prio: 3 },
      pollen:   { name: 'Pollen Heart', hp: 140, armor: 'light', spd: 50, range: 220, dmg: 10, rate: 0.8, dtype: 'acid', ai: 'catalyst', lob: 1, aoe: 24, evoAura: 170, cost: 4, r: 11, w: 1, min: 9, prio: 3 },
      heart:    { name: 'Heart Tree', hp: 600, armor: 'struct', spd: 0, range: 0, dmg: 0, rate: 0, dtype: 'melee', ai: 'struct', spawn: { unit: 'creeper', every: 6, cap: 5 }, cost: 5, r: 28 },
      elder:    { name: 'The Elder Bough', hp: 3400, armor: 'armored', spd: 26, range: 260, dmg: 40, rate: 0.5, dtype: 'pierce', ai: 'boss', aoe: 40, cost: 30, r: 38, boss: 1,
        specials: [{ k: 'spawn', unit: 'creeper', n: 3, cd: 9 }, { k: 'volley', n: 4, cd: 7, dmg: 28, rad: 42, dtype: 'acid' }] }
    }
  },
  ashen: {
    budget: 0.7,
    name: 'The Ashen Legion', short: 'Ashen Legion', color: '#b8442a', accent: '#ffb03a',
    text: 'A war legion out of a world that burned and never stopped. Armored ranks, flame troops and fire shells.',
    tips: 'Armor piercing, explosives and energy cut through their plate; fire barely warms it. Keep out of the Torchbearers\' reach and kill the Pyre Priests first. Heat, ash and ashfall do not slow them.',
    ignore: ['heat', 'ashfall', 'ash'], struct: 'forge', boss: 'titan',
    units: {
      legionary:   { name: 'Legionary', hp: 70, armor: 'armored', spd: 80, range: 16, dmg: 11, rate: 1.1, dtype: 'melee', ai: 'melee', cost: 1.5, r: 8, w: 9, min: 1 },
      torch:       { name: 'Torchbearer', hp: 80, armor: 'armored', spd: 70, range: 150, dmg: 5, rate: 4, dtype: 'fire', ai: 'ranged', cone: 0.45, burn: 4, cost: 3, r: 9, w: 4, min: 1 },
      ember:       { name: 'Ember Runner', hp: 45, armor: 'light', spd: 135, range: 10, dmg: 0, rate: 1, dtype: 'fire', ai: 'bomber', boom: { dmg: 44, rad: 60, dtype: 'fire' }, cost: 2, r: 8, w: 4, min: 1 },
      hunter:      { name: 'Ash Hunter', hp: 55, armor: 'light', spd: 60, range: 420, dmg: 30, rate: 0.32, dtype: 'pierce', ai: 'sniper', cost: 3, r: 8, w: 2, min: 2, prio: 3 },
      shieldbearer:{ name: 'Shieldbearer', hp: 300, shield: 120, armor: 'armored', spd: 55, range: 20, dmg: 24, rate: 0.8, dtype: 'melee', ai: 'melee', cost: 6, r: 15, w: 2, min: 3 },
      pyre:        { name: 'Pyre Mortar', hp: 110, armor: 'armored', spd: 40, range: 500, dmg: 26, rate: 0.25, dtype: 'fire', ai: 'artillery', aoe: 50, cost: 4, r: 12, w: 2, min: 3, prio: 3 },
      priest:      { name: 'Pyre Priest', hp: 60, armor: 'light', spd: 70, range: 160, dmg: 0, rate: 1, dtype: 'fire', ai: 'healer', heal: 12, cost: 3, r: 9, w: 2, min: 2, prio: 3 },
      herald:      { name: 'Forge Herald', hp: 120, armor: 'armored', spd: 55, range: 220, dmg: 10, rate: 0.9, dtype: 'fire', ai: 'catalyst', evoAura: 170, cost: 4, r: 11, w: 1, min: 9, prio: 3 },
      forge:       { name: 'War Forge', hp: 580, armor: 'struct', spd: 0, range: 260, dmg: 9, rate: 1.5, dtype: 'fire', ai: 'struct', spawn: { unit: 'legionary', every: 8, cap: 4 }, cost: 6, r: 28 },
      titan:       { name: 'The Pyre Titan', hp: 2800, armor: 'armored', spd: 38, range: 220, dmg: 40, rate: 0.6, dtype: 'fire', ai: 'boss', aoe: 55, cost: 30, r: 36, boss: 1,
        specials: [{ k: 'spawn', unit: 'ember', n: 3, cd: 10 }, { k: 'mortar', n: 4, cd: 8, dmg: 32, rad: 48, dtype: 'fire' }] }
    }
  }
};
D.FACTION_ORDER = ['brood', 'severed', 'choir', 'veiled', 'bloom', 'ashen'];
/* what a hostile left alive becomes: every change adds health and damage, and its faction's own trait */
/* mega evolution: the elite a d20 on a push sets to change, and what the change looks like; hp and dmg scale T.megaHp and T.megaDmg for that faction,
   so a ranged Mega that splashes from cover is no certain wipe and a melee one is still a fight */
D.MEGA = {
  brood:   { key: 'brute', hp: 1.2, dmg: 1.1, text: 'A Carapace Brute splits its shell and keeps on growing.' },
  severed: { key: 'technical', hp: 0.75, dmg: 0.5, text: 'A Gun Truck welds every plate in the scrapyard onto itself and rolls out a fortress.' },
  choir:   { key: 'bulwark', hp: 0.9, dmg: 0.8, text: 'A Bulwark rebuilds itself around a second core.' },
  veiled:  { key: 'warden', hp: 0.9, dmg: 0.7, text: 'A Warden folds the Rift around itself and steps out vast.' },
  bloom:   { key: 'barkhulk', hp: 1.0, dmg: 0.9, text: 'A Bark Hulk drinks the grove dry and stands up as tall as the trees.' },
  ashen:   { key: 'shieldbearer', hp: 0.9, dmg: 0.8, text: 'A Shieldbearer is crowned in the forge and comes back wrapped in fire.' }
};
D.EVOLVE = {
  brood:   { k: 'regen', v: 0.02, text: 'regrows 2% of its health a second once out of fire' },
  severed: { k: 'plate', v: 0.15, text: 'bolts on salvaged plate and takes 15% less damage' },
  choir:   { k: 'shield', v: 0.3, text: 'refits a shield worth 30% of its health' },
  veiled:  { k: 'quick', v: 1.15, v2: 1.1, text: 'moves 10% and fires 15% faster' },
  bloom:   { k: 'regen', v: 0.025, text: 'grows back 2.5% of its health a second once out of fire' },
  ashen:   { k: 'fury', v: 1.15, text: 'burns hotter and hits 15% harder' }
};

/* ---------- environments ---------- */
D.ENVS = {
  jungle: { name: 'Jungle', range: 0.85, spd: 0.95, cover: [26, 34], obst: 'tree', hazard: null,
    text: 'Dense growth. Weapon range -15%, cover everywhere.', weather: ['rain', 'storm', 'fog', 'clear', 'night'] },
  marsh: { name: 'Marsh', range: 0.95, spd: 0.85, cover: [9, 14], obst: 'stump', hazard: 'toxic',
    text: 'Mud slows everyone by 15%. Toxic pools burn and slow whatever wades in.', weather: ['fog', 'rain', 'acid', 'storm', 'clear'] },
  dunes: { name: 'Dune Sea', range: 1.15, spd: 0.92, cover: [5, 9], obst: 'rock', hazard: null,
    text: 'Open sand. Weapon range +15% and almost no cover.', weather: ['sandstorm', 'heat', 'clear', 'gale', 'night'] },
  ruins: { name: 'City Ruins', range: 0.95, spd: 1, cover: [26, 34], obst: 'rubble', hazard: null,
    text: 'Broken streets. Cover on every corner for both sides.', weather: ['rain', 'fog', 'night', 'clear', 'acid'] },
  ash: { name: 'Ash Wastes', range: 1, spd: 1, cover: [9, 14], obst: 'basalt', hazard: 'vent',
    text: 'Lava vents erupt on a timer. The glow is your warning.', weather: ['ashfall', 'heat', 'clear', 'storm'] },
  tundra: { name: 'Tundra', range: 1.05, spd: 0.9, cover: [7, 11], obst: 'ice', hazard: null,
    text: 'Deep snow slows everyone by 10%. Long sight lines, little cover.', weather: ['blizzard', 'clear', 'fog', 'night', 'gale'] },
  shard: { name: 'Shard Flats', range: 1, spd: 1, cover: [13, 19], obst: 'crystal', hazard: 'resonance', energy: 1.2,
    text: 'Crystal spires resonate. Energy weapons hit 20% harder for both sides.', weather: ['ion', 'clear', 'night', 'gale'] },
  spore: { name: 'Spore Forest', range: 0.9, spd: 0.95, cover: [22, 30], obst: 'cap', hazard: 'spore',
    text: 'Giant fungus. Weapon range -10%. Puffballs burst on a timer into a spore cloud that burns and slows whoever stays in it.', weather: ['fog', 'rain', 'night', 'acid', 'clear'] },
  wreck: { name: 'Hulk Fields', range: 1, spd: 1, cover: [18, 24], obst: 'hull', hazard: 'debris',
    text: 'A graveyard of warships. Heavy cover in the hulls, and wreckage still falls from orbit where the shadows grow.', weather: ['clear', 'gale', 'ashfall', 'night', 'acid'] },
  static: { name: 'Storm Steppe', range: 1.1, spd: 1, cover: [8, 12], obst: 'tower', hazard: 'pylon', energy: 1.1,
    text: 'Grassland under old lightning towers. Range +10%, energy weapons +10% for both sides. The towers discharge into anything near them on a timer.', weather: ['storm', 'ion', 'gale', 'clear', 'night'] },
  void: { name: 'Void Scar', range: 1, spd: 1, cover: [12, 18], obst: 'monolith', hazard: 'well',
    text: 'Ground torn by the Rift. Gravity wells drag everything toward cores that crush whatever reaches them.', weather: ['ion', 'night', 'fog', 'clear'] }
};
D.ENV_ORDER = ['jungle', 'marsh', 'dunes', 'ruins', 'ash', 'tundra', 'shard', 'spore', 'wreck', 'static', 'void'];

/* ---------- weather ---------- */
D.WEATHER = {
  clear:     { name: 'Clear', text: 'No effect.' },
  rain:      { name: 'Rain', acc: 0.92, fire: 0.6, text: 'Accuracy -8%. Fire damage -40%.' },
  storm:     { name: 'Thunderstorm', acc: 0.88, range: 0.9, fire: 0.5, lightning: 6, airDelay: 1.5,
               text: 'Lightning strikes at random. Range -10%, accuracy -12%, fire damage halved, air strikes arrive late.' },
  fog:       { name: 'Fog', range: 0.65, scatter: 45, text: 'Weapon range -35%. Call-ins scatter.' },
  sandstorm: { name: 'Sandstorm', range: 0.6, acc: 0.88, spd: 0.9, grounded: true, scatter: 30,
               text: 'Weapon range -40%. Air support is grounded. Call-ins scatter.' },
  blizzard:  { name: 'Blizzard', range: 0.7, spd: 0.75, fire: 0.75, airDelay: 3,
               text: 'Range -30%, movement -25%, fire damage -25%. Air strikes arrive 3 seconds late.' },
  ashfall:   { name: 'Ashfall', range: 0.8, acc: 0.92, fire: 1.25, text: 'Range -20%, accuracy -8%. Fire burns 25% hotter.' },
  heat:      { name: 'Heat Wave', rate: 0.88, spd: 0.92, fire: 1.3, text: 'Weapons overheat: rate of fire -12%, movement -8%. Fire burns 30% hotter.' },
  acid:      { name: 'Acid Rain', dot: 0.35, fire: 0.7, text: 'Everything in the open corrodes slowly. Stand near cover. Fire damage -30%.' },
  ion:       { name: 'Ion Storm', noShield: true, orbScatter: 75, cp: 0.75, energy: 1.25,
               text: 'All shields are down. Energy damage +25%. Orbital fire scatters badly and command points build 25% slower.' },
  night:     { name: 'Night', range: 0.75, aggro: 0.65, text: 'Weapon range -25%. Sleeping camps notice you much later.' },
  gale:      { name: 'Gale', wind: 65, acc: 0.93, flame: 0.75, lobScatter: 26,
               text: 'Pods drift downwind. Check the wind arrow. Lobbed shells wander and flamers lose range.' }
};
D.WEATHER_ORDER = ['clear', 'rain', 'storm', 'fog', 'sandstorm', 'blizzard', 'ashfall', 'heat', 'acid', 'ion', 'night', 'gale'];

/* ---------- call-ins ---------- */
D.SUPPORT = {
  lance:    { name: 'Orbital Lance', cat: 'orbital', cp: 4, cd: 28, delay: 2.4, rad: 78, dmg: 300, cost: 0,
              text: 'One beam from the ship. Huge damage in a tight circle. Wrecks structures.' },
  barrage:  { name: 'Orbital Barrage', cat: 'orbital', cp: 6, cd: 50, delay: 1.5, rad: 150, shells: 12, shellRad: 50, dmg: 95, dur: 5, cost: 110,
              text: 'Twelve shells walk across a wide circle over 5 seconds.' },
  ion:      { name: 'Ion Pulse', cat: 'orbital', cp: 4, cd: 40, delay: 1.6, rad: 140, dmg: 70, stun: 4, cost: 90,
              text: 'Strips every shield in the circle and stuns for 4 seconds. Machines stay down for 6.' },
  strafe:   { name: 'Strafing Run', cat: 'air', cp: 2, cd: 16, delay: 1.4, len: 440, rad: 28, dmg: 60, cost: 0, line: 1,
              text: 'A gun run along a line. Cheap and quick. Turn the line with R or the wheel.' },
  napalm:   { name: 'Napalm Run', cat: 'air', cp: 3, cd: 30, delay: 1.8, len: 360, rad: 38, dmg: 30, dps: 22, dur: 8, cost: 80, line: 1,
              text: 'A line of fire that burns for 8 seconds. It burns your troopers too.' },
  gunship:  { name: 'Gunship Loiter', cat: 'air', cp: 5, cd: 55, delay: 2, rad: 230, dmg: 17, dur: 14, cost: 130, hunt: 140,
              text: 'A gunship circles the point for 14 seconds and picks its own targets. When nothing awake is left in its circle, it flies after the nearest awake hostiles anywhere on the map.' },
  spectre:  { name: 'Spectre Gunship', cat: 'air', cp: 7, cd: 80, delay: 3, rad: 250, dur: 20, gat: 8, bof: 36, bofRad: 30, how: 160, howRad: 80, clear: 95, cost: 200, hunt: 110,
              text: 'A heavy gunship flies a slow, wide circle for 20 seconds and fires three guns down at the point: a 25 mm gatling on the nearest hostile, a 40 mm cannon on the toughest, and a 105 mm howitzer on the thickest knot. The howitzer holds fire within 95 of your troopers. When nothing awake is left in its circle, it hunts the nearest awake hostiles anywhere on the map.' },
  reinforce:{ name: 'Reinforcement Pod', cat: 'drop', cp: 3, cd: 22, cost: 0, pod: 1,
              text: 'Drops your next reserve trooper. The pod itself hits like a bomb.' },
  shuttle:  { name: 'Dropship Shuttle', cat: 'air', cp: 4, cd: 45, delay: 3, rad: 160, dur: 6, seats: 2, gun: 14, gunR: 210, cost: 140, safe: 1, exact: 1,
              text: 'A shuttle sets down at the point for 6 seconds. It brings in up to two reserve troopers, lifts every downed trooper within 160 back to the ship, where they cannot die, and its door gun covers the landing. No impact blast, so it can land beside your own squad.' },
  teleport: { name: 'Teleport Beacon', cat: 'orbital', cp: 3, cd: 30, delay: 0.8, rad: 70, cost: 120, safe: 1, exact: 1,
              text: 'The ship beams one reserve trooper onto the point and beams every downed trooper within 70 of it back aboard, where they cannot die. No pod, no blast, no flight time, and no weather can stop it.' },
  sentry:   { name: 'Sentry Pod', cat: 'drop', cp: 3, cd: 35, cost: 70, pod: 1, life: 45,
              text: 'Drops an automatic gun turret that fights for 45 seconds.' },
  rocket:   { name: 'Rocket Turret Pod', cat: 'drop', cp: 4, cd: 45, cost: 120, pod: 1, life: 40, turret: 'rocket',
              text: 'Drops a rocket turret that fights for 40 seconds. Slow, long reaching explosive rockets that burst among packed hostiles and crack armor and structures.' },
  flame:    { name: 'Flame Turret Pod', cat: 'drop', cp: 3, cd: 35, cost: 100, pod: 1, life: 40, turret: 'flame',
              text: 'Drops a tough flame turret that fights for 40 seconds. It throws a long cone of fire out to 200 that leaves everything burning: the answer to swarms, and long enough to reach gunners standing off from the squad. Rain weakens it.' },
  arc:      { name: 'Arc Turret Pod', cat: 'drop', cp: 4, cd: 45, cost: 130, pod: 1, life: 40, turret: 'arc',
              text: 'Drops an arc turret that fights for 40 seconds. Its bolt jumps through up to 3 more hostiles close together, stuns each for a moment, and rips shields and machines.' },
  weather:  { name: 'Weather Machine', cat: 'drop', cp: 4, cd: 60, cost: 150, pod: 1, life: 50, turret: 'weather',
              text: 'Drops a weather control mast. While it stands the sky over the zone is clear: no weather penalties, air support flies again in a sandstorm, and pods stop drifting. It runs for 50 seconds, Engineers keep it running longer, and hostiles will try to knock it down. When it falls the weather comes back.' },
  supply:   { name: 'Supply Pod', cat: 'drop', cp: 2, cd: 30, rad: 125, heal: 0.45, cost: 60, pod: 1,
              text: 'Heals troopers near the pod for 45% and resets their abilities.' },
  allies:   { name: 'Colonial Guard', cat: 'drop', cp: 4, cd: 45, cost: 120, pod: 1, life: 60, leash: 260, ally: 1,
              text: 'Drops a Colonial Guard fireteam from the sector garrison: two riflemen and a machine gunner who fight beside the squad for 60 seconds. They hold near their pod, shoot whatever comes close and draw fire away from your troopers. They take no orders.' }
};
D.SUPPORT_ORDER = ['lance', 'barrage', 'ion', 'strafe', 'napalm', 'gunship', 'spectre', 'reinforce', 'shuttle', 'teleport', 'sentry', 'rocket', 'flame', 'arc', 'weather', 'supply', 'allies'];
/* the turrets the pods carry, past the Sentry Pod's gun. Life comes from the call-in. lob: rockets fly over cover and burst;
   cone: a flame cone; jumps: an arc bolt that hops on through hostiles within hop at chain of its damage */
D.TURRETS = {
  rocket:  { name: 'Rocket turret', hp: 150, range: 330, dmg: 30, rate: 0.8, dtype: 'explosive', aoe: 45, lob: 1, acc: 0.9 },
  flame:   { name: 'Flame turret', hp: 260, range: 200, dmg: 6, rate: 5, dtype: 'fire', cone: 0.55, acc: 1, burn: 6 },      /* long nozzle: reaches gunners who stand off at 235 from the squad */
  arc:     { name: 'Arc turret', hp: 160, range: 245, dmg: 20, rate: 1.1, dtype: 'energy', jumps: 3, hop: 110, chain: 0.7, stun: 0.6, acc: 1 },
  weather: { name: 'Weather Machine', hp: 260, range: 0, dmg: 0, rate: 0, storm: 2.5, stormR: 260, bolt: 45 }
};
/* the Colonial Guard, the sector garrison's own soldiers: they fight on the squad's side, hold near their pod (leash) and are not yours to order.
   heal and healR: a medic patches up the most hurt guard or trooper in reach */
D.ALLIES = {
  guard:  { name: 'Guard Rifleman', hp: 90, armor: 'light', spd: 85, range: 240, dmg: 9, rate: 1.4, dtype: 'kinetic', r: 8, acc: 0.8 },
  gunner: { name: 'Guard Gunner', hp: 130, armor: 'armored', spd: 70, range: 230, dmg: 5, rate: 5, dtype: 'kinetic', r: 9, acc: 0.7, slowHit: 1 },
  medic:  { name: 'Guard Medic', hp: 90, armor: 'light', spd: 90, range: 200, dmg: 6, rate: 1, dtype: 'kinetic', r: 8, acc: 0.8, heal: 14, healR: 150 },
  /* the local militia: people of a world Allied with the company's base there (D.FOB). They come down with the squad */
  militia: { name: 'Militia Rifle', hp: 80, armor: 'light', spd: 90, range: 250, dmg: 8, rate: 1.3, dtype: 'kinetic', r: 8, acc: 0.75 },
  hunter:  { name: 'Militia Hunter', hp: 65, armor: 'light', spd: 95, range: 330, dmg: 22, rate: 0.5, dtype: 'kinetic', r: 8, acc: 0.9 }
};
D.ALLY_TEAM = ['guard', 'guard', 'gunner'];
D.MILITIA_TEAM = ['militia', 'militia', 'hunter'];
/* forward operating bases: one a world, built with requisition once a zone there is taken, and kept from tour to tour.
   A base pays requisition every day, gives every drop on its world command points at the start, and launches those drops
   from the ground, so no orbital run is needed. heal: the wounded from drops on the world heal a day sooner. gun: a gun
   team sets up a sentry gun where the squad lands. Where the world still has people (D.WORLDS locals), the base wins
   goodwill with them a little every day (good), and goodwill opens the tiers below */
D.FOB = {
  levels: [
    { name: 'Outpost', cost: 350, rq: 20, cp: 2, good: 1, text: 'A landing pad, a comms mast and a squad of Fleet engineers. Drops on this world launch from here.' },
    { name: 'Firebase', cost: 600, rq: 35, cp: 3, good: 2, heal: 1, text: 'Gun pits, a fuel farm and a field hospital: the wounded from drops on this world heal a day sooner.' },
    { name: 'Stronghold', cost: 1000, rq: 55, cp: 4, good: 3, heal: 1, gun: 1, text: 'Walls, a vehicle park and a gun team that sets up a sentry gun wherever the squad lands on this world.' }
  ],
  grow: 0.25,                         /* every other base standing makes a build or an upgrade cost 25% more */
  max: 100, win: 4, freed: 15, loss: 6, /* goodwill: the most, a won drop on the world, the world freed, a lost drop */
  aidCost: 40, aidGood: 8,            /* Send aid: requisition, goodwill, once a day a world */
  trade: 0.5,                         /* Friendly: the base pays half again as much */
  wake: 8,                            /* Trusted: local scouts keep the camps asleep this many seconds longer */
  volunteer: 0.5,                     /* Trusted: a local volunteer in the recruit pool at this share of the price */
  militiaLife: 120, militiaLeash: 300, /* Allied: the militia's time in the field and how far it strays from the landing zone */
  gunLife: 60,                        /* the Stronghold gun team's sentry gun */
  tiers: [
    { at: 0, name: 'Wary' },
    { at: 25, name: 'Friendly' },
    { at: 50, name: 'Trusted' },
    { at: 75, name: 'Allied' }
  ]
};
/* the most call-ins the ship can keep ready on one drop, and the number keys that call them */
D.SLOT_MAX = 10;
/* company records, kept with the campaign. low: smaller is better */
D.RECORDS = {
  drop:   { name: 'Most hostiles destroyed in one drop' },
  kills:  { name: 'Most kills by one trooper in one drop' },
  dealt:  { name: 'Most damage by one trooper in one drop' },
  healed: { name: 'Most healing by one trooper in one drop' },
  waves:  { name: 'Most endless waves beaten in one drop' },
  fast:   { name: 'Fastest zone won', low: 1, unit: 's' }
};
D.RECORD_ORDER = ['drop', 'kills', 'dealt', 'healed', 'waves', 'fast'];
D.supKey = function (i) { return i < 9 ? String(i + 1) : i === 9 ? '0' : ''; };
D.CAT_NAME = { orbital: 'Orbital strike', air: 'Air strike', drop: 'Drop pod' };

/* ---------- ship upgrades ---------- */
/* Ship fittings. Each level costs grow times the one before. max: the top level (1 when not given, 0 for none).
   A fitting with no top level evolves every fifth level: that level counts three times (D.upEff), with the names in evo.
   Every fitting also has two evolutions that change how it works (D.FIT_EVO): one with no top level reaches them at
   level 5 and level 10; one with a top level is evolved after it, for the top level's price and then half again. */
D.UPGRADES = {
  pod5:     { name: 'Five point harness', text: 'Each drop pod carries 5 troopers.', cost: 120 },
  pod6:     { name: 'Heavy assault pod', text: 'Each drop pod carries 6 troopers.', cost: 220, need: 'pod5' },
  podbay:   { name: 'Pod bay', text: 'Launch one more drop pod, with its own troopers and its own landing zone. The enemy answers with 6% more hostiles for each trooper in the extra pods.', per: 'one more pod', cost: 260, grow: 1.6, max: 3 },
  bunks:    { name: 'Barracks wing', text: '4 more bunks in the barracks.', per: '4 more bunks', cost: 70, grow: 1.35, max: 0, evo: ['Second deck', 'Garrison hall'] },
  reserve3: { name: 'Launch rails', text: 'Hold one more trooper in reserve.', per: 'one more in reserve', cost: 90, grow: 1.5, max: 4 },
  slot4:    { name: 'Fire control annex', text: 'Bring one more call-in on every drop, up to 10.', per: 'one more call-in', cost: 150, grow: 1.6, max: 7 },
  uplink:   { name: 'Command uplink', text: 'Command points build 25% faster.', per: '10% faster', cost: 100, grow: 1.45, max: 0, evo: ['Quantum relay', 'Fleet net'] },
  primed:   { name: 'Primed batteries', text: 'Start every drop with 2 extra command points.', per: '2 more', cost: 80, grow: 1.5, max: 3 },
  shock:    { name: 'Retro shock charge', text: 'Pod impacts hit 60% harder across a wider ring.', per: '30% harder, 5% wider', cost: 70, grow: 1.4, max: 0, evo: ['Shaped charge', 'Seismic ram'] },
  medbay:   { name: 'Trauma bay', text: 'Downed troopers die less often and wounds heal a day sooner.', per: 'death odds 12% lower', cost: 110, grow: 1.5, max: 5 },
  arm1:     { name: 'Armory I', text: '+10% trooper weapon damage.', cost: 110 },
  arm2:     { name: 'Armory II', text: 'A further +10% weapon damage.', per: '+10% damage', cost: 200, grow: 1.4, max: 0, need: 'arm1', evo: ['Tungsten cores', 'Rail rounds'] },
  plate1:   { name: 'Plating I', text: '+12% trooper health.', cost: 100 },
  plate2:   { name: 'Plating II', text: 'A further +12% health.', per: '+12% health', cost: 180, grow: 1.4, max: 0, need: 'plate1', evo: ['Layered ceramics', 'Reactive shell'] },
  target:   { name: 'Targeting computer', text: 'Call-ins scatter half as much in bad weather.', per: '20% less scatter', cost: 90, grow: 1.6, max: 4 },
  trainer:  { name: 'Training deck', text: 'Shipboard drills go one level past Staff Sergeant and give 20% more experience a day.', per: 'one level higher and 20% more experience', cost: 120, grow: 1.6, max: 3 },
  walker:   { name: 'Walker bay', text: 'Lets you requisition Strider walkers.', cost: 180 }
};
/* Trooper gear: one item in each of four slots (the fourth is a personal shield). An item is bought at level 1 and upgraded with no top level; each
   level costs grow times the one before. lv is what every level adds (a share, or for taken, live and cd a share off,
   compounding, and all the gear together never takes them below D.GEAR_FLOOR). Level 5 and level 10 are evolutions, each with a bonus of its own (evo[2], folded in
   the way feats are), and every fifth level after 10 brings the second bonus again. */
D.GEAR_SLOTS = { w: 'Weapon', a: 'Armor', k: 'Kit', s: 'Shield' };
D.GEAR_SLOT_ORDER = ['w', 'a', 'k', 's'];
D.GEAR_COST = { buy: 45, up: 30, grow: 1.35 };
D.GEAR_FLOOR = { taken: 0.4, live: 0.2, cd: 0.4 };
D.GEAR = {
  barrel: { slot: 'w', name: 'Long barrel', text: '+5% range and +3% damage a level', lv: { range: 0.05, dmg: 0.03 }, evo: [['Match grade', '+6% chance of a critical hit', { crit: 0.06 }], ['Rail bore', '+10% range', { range: 1.1 }]] },
  loads:  { slot: 'w', name: 'Hot loads', text: '+7% damage a level', lv: { dmg: 0.07 }, evo: [['Tungsten tips', 'critical hits do half again as much', { critMul: 0.5, crit: 0.03 }], ['Incendiary core', '+10% damage', { dmg: 1.1 }]] },
  action: { slot: 'w', name: 'Rapid action', text: '+6% rate of fire a level', lv: { rate: 0.06 }, evo: [['Balanced bolt', '+5% accuracy', { acc: 0.05 }], ['Hair trigger', '+10% rate of fire', { rate: 1.1 }]] },
  plates: { slot: 'a', name: 'Ceramic plates', text: '+8% health a level', lv: { hp: 0.08 }, evo: [['Layered', '8% less damage taken', { taken: 0.92 }], ['Bulwark', '+15% health', { hp: 1.15 }]] },
  weave:  { slot: 'a', name: 'Reactive weave', text: '4% less damage taken a level', lv: { taken: -0.04 }, evo: [['Self sealing', '+8% health', { hp: 1.08 }], ['Ablative', '10% less damage taken', { taken: 0.9 }]] },
  rig:    { slot: 'a', name: 'Trauma rig', text: '+3% health and 8% lower odds of dying when down, a level', lv: { hp: 0.03, live: -0.08 }, evo: [['Auto tourniquet', '20% lower odds of dying', { live: 0.8 }], ['Second wind', '+10% health', { hp: 1.1 }]] },
  stims:  { slot: 'k', name: 'Stim injector', text: 'the ability recharges 5% faster a level', lv: { cd: -0.05 }, evo: [['Adrenal mix', '+6% rate of fire', { rate: 1.06 }], ['Combat cocktail', 'abilities 15% stronger', { abDmg: 1.15 }]] },
  servos: { slot: 'k', name: 'Servo boots', text: '+5% speed a level', lv: { spd: 0.05 }, evo: [['Shock absorbers', '5% less damage taken', { taken: 0.95 }], ['Overdrive', '+10% speed', { spd: 1.1 }]] },
  optics: { slot: 'k', name: 'Combat optics', text: '+2% accuracy and +2% range a level', lv: { acc: 0.02, range: 0.02 }, evo: [['Target painter', '+5% chance of a critical hit', { crit: 0.05 }], ['Ballistic computer', '+5% accuracy', { acc: 0.05 }]] },
  /* shields: sh is the shield as a share of health at level 1, what each level adds, the seconds out of fire before it
     recharges, and the share of the shield it gets back a second. A shield takes hits before health: energy weapons rip
     it, fire and acid barely scratch it, and only half of a hit that breaks it reaches health. */
  emitter: { slot: 's', name: 'Shield emitter', text: 'a personal energy shield of 14% of health, 5% more a level, back 4 seconds after the last hit', sh: { base: 0.14, per: 0.05, wait: 4, regen: 0.1 }, lv: {},
             evo: [['Hardened cells', 'the shield holds 10% of health more', { shield: 0.1 }], ['Fast cycling', 'it starts coming back 1.5 seconds sooner', { shWait: -1.5 }]] },
  buckler: { slot: 's', name: 'Hardlight buckler', text: 'a light shield of 8% of health, 3% more a level, back 2 seconds after the last hit and three times as fast', sh: { base: 0.08, per: 0.03, wait: 2, regen: 0.3 }, lv: {},
             evo: [['Deflector', '6% less damage taken', { taken: 0.94 }], ['Wide arc', 'the shield holds 8% of health more', { shield: 0.08 }]] },
  bastion: { slot: 's', name: 'Bastion pack', text: 'a heavy shield of 24% of health, 7% more a level, slow to come back: 6 seconds after the last hit, at half the pace', sh: { base: 0.24, per: 0.07, wait: 6, regen: 0.05 }, lv: {},
             evo: [['Capacitor bank', 'the shield holds 15% of health more', { shield: 0.15 }], ['Layered field', '8% less damage taken', { taken: 0.92 }]] }
};
D.GEAR_ORDER = ['barrel', 'loads', 'action', 'plates', 'weave', 'rig', 'stims', 'servos', 'optics', 'emitter', 'buckler', 'bastion'];
/* what suits each class, weapon, armor, kit, shield: auto equip buys these */
D.GEAR_PREF = {
  rifle: ['loads', 'plates', 'optics', 'emitter'], heavy: ['action', 'plates', 'stims', 'bastion'], sniper: ['barrel', 'weave', 'optics', 'emitter'], medic: ['loads', 'rig', 'stims', 'emitter'],
  engineer: ['loads', 'plates', 'stims', 'emitter'], flamer: ['loads', 'plates', 'servos', 'bastion'], vanguard: ['loads', 'plates', 'servos', 'bastion'], scout: ['barrel', 'weave', 'servos', 'buckler'],
  grenadier: ['loads', 'plates', 'stims', 'emitter'], walker: ['action', 'plates', 'stims', 'bastion'], psychic: ['loads', 'rig', 'stims', 'emitter'], rigger: ['action', 'weave', 'stims', 'emitter'], jumper: ['loads', 'plates', 'servos', 'buckler']
};
D.GEAR_WORD = { dmg: 'damage', range: 'range', rate: 'rate of fire', hp: 'health', taken: 'damage taken', live: 'odds of dying', cd: 'ability recharge', spd: 'speed', acc: 'accuracy' };
/* Up-armor: heavier plate fitted to one trooper's suit, level by level. Every level adds hp to health, takes taken off
   the damage that gets through (compounding) and spd off speed. From heavyAt the trooper counts as armored: kinetic
   fire, flame and claws do less, armor piercing and energy weapons more. It stays with the trooper and is lost with them. */
D.UPARMOR = { max: 5, cost: 55, grow: 1.5, hp: 0.06, taken: 0.04, spd: 0.025, heavyAt: 5,
  names: ['Reinforced', 'Up-armored', 'Heavy plate', 'Assault plate', 'Juggernaut'],
  auto: ['heavy', 'flamer', 'vanguard', 'walker'] };      // the classes Auto upgrade fits up-armor to: the ones that stand in front
/* Call-in upgrades: every level adds 12% to the call-in's damage and healing and takes 4% off its recharge (to half at most).
   Level 3 and level 6 are evolutions that change how it works. There is no top level; each costs grow times the one before. */
D.CUP = { per: 0.12, cd: 0.04, cdMin: 0.5, evo: [3, 6], base: 30, perCp: 10, grow: 1.35 };
D.SUPPORT_EVO = {
  lance:     [['Wide beam', 'the beam is 30% wider'], ['Twin lance', 'a second beam hits the same point 1.5 s later at 60% strength']],
  barrage:   [['Heavy shells', 'every shell bursts 30% wider'], ['Creeping fire', '50% more shells']],
  ion:       [['Long stun', 'the stun lasts 50% longer'], ['Wide pulse', 'the pulse reaches 35% further']],
  strafe:    [['Long run', 'the run is 35% longer'], ['Second pass', 'the jet comes round for a second run 1.4 s later']],
  napalm:    [['Sticky gel', 'the fire burns 50% longer'], ['Wide spread', 'each splash is 35% wider']],
  gunship:   [['Extended loiter', 'it stays 50% longer'], ['Rocket pods', 'its shots burst twice as wide and hit 30% harder']],
  spectre:   [['Long orbit', 'it stays 50% longer'], ['Fast loader', 'the 105 mm fires every 2.2 s instead of 3.2']],
  reinforce: [['Twin drop', 'the pod brings two reserves when two are left'], ['Combat ready', 'reinforcements land with a 60 point shield and their ability ready']],
  shuttle:   [['Door gunners', 'the door gun hits twice as hard and the shuttle stays 3 s longer'], ['Heavy lift', 'it brings up to four reserves and reaches downed troopers within 240']],
  teleport:  [['Wide lock', 'it reaches downed troopers within 140'], ['Twin beam', 'two reserves come in, both with their ability ready']],
  sentry:    [['Twin sentry', 'two sentries land side by side'], ['Heavy sentry', 'sentries are 60% tougher and hit 60% harder']],
  rocket:    [['Cluster warheads', 'every rocket bursts 50% wider'], ['Seeker racks', 'it reaches 25% further, fires 40% faster and runs 50% longer']],
  flame:     [['Napalm feed', 'what it sets alight burns twice as hot'], ['Firewall', 'its cone is half again as wide and it is 60% tougher']],
  arc:       [['Capacitor bank', 'the bolt jumps through 5 more hostiles, not 3'], ['Overload', 'the bolt hits 40% harder and stuns for 2 seconds']],
  weather:   [['Storm caller', 'lightning strikes the hostiles within 260 of the mast every 2.5 seconds'], ['Long cycle', 'it runs 60% longer and is 60% tougher']],
  supply:    [['Field kit', 'the pod adds 2 command points'], ['Shield pack', 'every trooper in the ring gets a 60 point shield']],
  allies:    [['Field medic', 'a Guard medic comes down with them and patches up guards and troopers within 150'], ['Veterans', 'the guards are 50% tougher, hit 30% harder and stay 50% longer']]
};
D.FIT_EVO = {
  pod5:     [['Crash webbing', 'troopers come out of every pod with a 40 point shield'], ['Quick release', 'troopers leave the pods twice as fast, with their ability ready']],
  pod6:     [['Hull gun', 'the squad pod mounts a gun turret that fights for 40 seconds after it lands'], ['Med cradle', 'troopers within 110 of a landed squad pod or extra pod mend 3 health a second']],
  podbay:   [['Pathfinder pods', 'the extra pods land with twice the blast, and their troopers come out with their ability ready'], ['Quiet approach', 'the enemy answers each trooper in the extra pods with 3% more hostiles instead of 6%']],
  bunks:    [['Second deck', 'two more recruits wait in the hiring pool'], ['Garrison hall', 'recruits arrive one level higher']],
  reserve3: [['Hot rails', 'reserves arrive with a 60 point shield and their ability ready, whatever brings them in'], ['Rapid cycle', 'Reinforcement Pod, Dropship Shuttle and Teleport Beacon recharge 30% faster']],
  slot4:    [['Fire director', 'every call-in costs 1 command point less, never under 1'], ['Salvo link', 'every call-in recharges 15% faster']],
  uplink:   [['Quantum relay', 'the squad holds 2 more command points'], ['Fleet net', 'kills give twice the command points']],
  primed:   [['Surge cells', 'command points build twice as fast for the first 30 seconds after landing'], ['Spare cell', 'once a drop, when a call-in leaves the squad with no command points, 3 come straight back']],
  shock:    [['Shaped charge', 'what a pod impact does not kill is stunned for 2 seconds'], ['Seismic ram', 'what a pod impact does not kill is marked: everyone hits it 35% harder for 6 seconds']],
  medbay:   [['Field surgery', 'wounded troopers are back one day sooner again, after one day at least'], ['Cryo stasis', 'downed troopers die half as often again']],
  target:   [['Weather radar', 'air strikes no longer arrive late in bad weather'], ['Laser designator', 'call-ins never scatter']],
  trainer:  [['Sim pods', 'drills give 50% more experience'], ['Live fire range', 'drills take troopers one level higher still']],
  arm1:     [['Sighting kit', 'every trooper gets 4% more accuracy'], ['Range finders', 'every trooper with a gun gets 5% more range']],
  arm2:     [['Tungsten cores', 'trooper weapons hit armored hostiles 15% harder'], ['Rail rounds', 'trooper weapons hit structures 25% harder']],
  plate1:   [['Padded liners', 'every trooper takes 5% less damage'], ['Med gel', 'every trooper mends 1 health a second']],
  plate2:   [['Layered ceramics', 'every trooper takes 8% less damage'], ['Reactive shell', 'every trooper lands with a shield of 10% of health that comes back out of fire']],
  walker:   [['Walker armor', 'Striders have 25% more health'], ['Autoloader', 'the Strider rocket rack recharges 30% faster']]
};
/* the numbers behind those evolutions */
D.FIT_NUM = { landShield: 40, hullLife: 40, cradleRad: 110, cradleHeal: 3, wingBlast: 2, extraPod: 0.5, pool: 2, hotShield: 60, resCd: 0.7,
  cpCap: 2, cpKill: 2, surgeT: 30, surge: 2, spare: 3, podStun: 2, podMark: 6, live: 0.5, drill: 0.5, acc: 0.04, range: 1.05,
  armored: 1.15, struct: 1.25, taken1: 0.95, gel: 1, taken2: 0.92, shell: 0.1, walkerHp: 1.25, walkerCd: 0.7, cdAll: 0.85, evoCost: [1, 1.5] };
/* priorities for Buy all and Auto purchase: the next purchase is the one whose price times w is lowest, so High comes first
   even at four times the price of a Low one; Skip is never bought by either */
D.BUY_PRI = {
  high:   { name: 'High', w: 0.25 },
  normal: { name: 'Normal', w: 0.5 },
  low:    { name: 'Low', w: 1 },
  skip:   { name: 'Skip', w: 0 }
};
D.BUY_PRI_ORDER = ['high', 'normal', 'low', 'skip'];
D.UPGRADE_ORDER = ['pod5', 'pod6', 'podbay', 'bunks', 'reserve3', 'slot4', 'uplink', 'primed', 'shock', 'target', 'medbay', 'trainer', 'arm1', 'arm2', 'plate1', 'plate2', 'walker'];
/* the level a fitting works at: every fifth level of one with no top counts three times */
D.upEff = function (l) { l = l || 0; return l + 2 * Math.floor(l / 5); };
D.upMul = {
  uplink: function (l) { return l ? 1.25 + 0.1 * (D.upEff(l) - 1) : 1; },
  shockDmg: function (l) { return l ? 1.6 + 0.3 * (D.upEff(l) - 1) : 1; },
  shockRad: function (l) { return l ? 1.25 + 0.05 * (D.upEff(l) - 1) : 1; },
  target: function (l) { return l ? 0.5 * Math.pow(0.8, l - 1) : 1; },
  medbay: function (l) { return l ? 0.7 * Math.pow(0.88, l - 1) : 1; },
  arm: function (ups) { return 1 + 0.1 * ((ups.arm1 ? 1 : 0) + D.upEff(ups.arm2)); },
  plate: function (ups) { return 1 + 0.12 * ((ups.plate1 ? 1 : 0) + D.upEff(ups.plate2)); }
};

/* ---------- mission types ---------- */
D.TYPES = {
  clear:    { name: 'Clear the zone', text: 'Destroy every hostile and every structure.' },
  hold:     { name: 'Hold the beacon', text: 'Survive ' + 95 + ' seconds of attacks around the pod.' },
  demolish: { name: 'Demolition', text: 'Destroy the marked structures. Hostiles keep coming until they fall.' },
  boss:     { name: 'Kill order', text: 'Kill the marked target. Everything else is in the way.' },
  endless:  { name: 'Endless waves', text: 'Waves from every edge, each one harder, a boss every fifth. Extraction opens after wave 5. Troopers level up in the field and hostiles drop supplies.' }
};

/* supplies that hostiles drop, on every mission. A trooper with nothing to shoot goes for the nearest safe one; they drift toward anyone close. */
D.ITEMS = {
  medkit: { name: 'Medipack', mark: '+', color: '#6fd69a', w: 3, text: 'Goes in the pouch of the trooper who takes it, two at most. Used, it heals the most hurt trooper within 120, the carrier included, by 50% of health. With every pouch nearby full it is used at once.' },
  charge: { name: 'Overcharge', mark: '!', color: '#ffb347', w: 2, text: 'Double rate of fire for 8 seconds.' },
  cell:   { name: 'Shield cell', mark: 'O', color: '#7fd8ff', w: 2, text: 'A personal shield that soaks about 60 damage.' },
  cache:  { name: 'Uplink cache', mark: 'C', color: '#ffd24a', w: 2, text: '+2 command points.' },
  crate:  { name: 'Sentry crate', mark: 'T', color: '#c9d36a', w: 1.5, text: 'Unfolds into a sentry gun where it lies.' },
  core:   { name: 'Power core', mark: 'P', color: '#d38cff', w: 1, text: 'A new augment power for the rest of the drop.' }
};
D.ITEM_ORDER = ['medkit', 'charge', 'cell', 'cache', 'crate', 'core'];

/* ---------- campaign ---------- */
/* evo: on the outer worlds, near the Rift, hostiles change this much faster and the boss arrives already evolved */
D.WORLDS = [
  { id: 'verdance', name: 'Verdance', faction: 'brood', hue: 130,
    locals: { name: 'The hill farmers', who: 'the hill farmers', text: 'A few hundred farmers held out in the high valleys above the canopy, where the roots run thin. They know every trail the Brood uses.' },
    text: 'A green colony world gone quiet. The Brood has been nesting under the canopy for a year.',
    story: "Verdance fed the sector: two hundred farm towns under a canopy seeded two centuries ago. Fourteen months ago the towns stopped answering, one valley at a time. The first relief column found empty streets and warm soil. The Brood came up through the roots and nested under the trees, and every month the nests reach deeper. Fleet wants the world back before the next hatching season.",
    epilogue: "With the Matriarch dead the swarm breaks into leaderless packs and the canopy goes quiet. The first farm crews land within the week. Nobody can explain how the Brood reached a sealed colony world, or who carved the spiral under the nest.",
    zones: [
      { id: 'v1', name: 'Mosshollow', env: 'jungle', type: 'clear', tier: 1,
        brief: "The first farm town on the ridge road. Skitters have moved into the grain silos; clear them so the engineers can land.",
        log: "From a farmhouse terminal: 'The dogs will not go near the east field. Something under the moss is breathing.'" },
      { id: 'v2', name: 'The Sump', env: 'marsh', type: 'clear', tier: 2,
        brief: "The colony's runoff basin, now a breeding marsh. The water runs warm and the pools burn.",
        log: "Survey note: Brood larvae thrive in fertilizer runoff. The colony fed them for a year without knowing." },
      { id: 'v3', name: 'Canopy Relay', env: 'jungle', type: 'hold', tier: 2,
        brief: "The planetary relay stands above the canopy. Hold it while the signal crew reaches orbit.",
        log: "The relay's last outgoing message, fourteen months old: 'Evacuation request. Repeat, evacuation request.' No ship was in range to hear it." },
      { id: 'v4', name: 'Rotwater Hatchery', env: 'marsh', type: 'demolish', tier: 3, after: 2,
        brief: "The hatchery feeds the whole swarm. Bring down the hive spires and the Brood starves for new bodies.",
        log: "Fleet lab note on the hatchery samples: each clutch is shaped to beat whatever killed the last one. The Brood does not just breed. It answers." },
      { id: 'v5', name: 'The Deep Nest', env: 'jungle', type: 'boss', tier: 4, after: 3,
        brief: "Under the oldest trees the Brood Matriarch guards the root of the nest. Kill her and the swarm loses its mind.",
        log: "Carved into the root wall of the nest, older than the colony: a spiral of light. The same sign turns up again at Eidolon's Gate." }
    ] },
  { id: 'dustreach', name: 'Dustreach', faction: 'severed', hue: 35,
    locals: { name: 'The well towns', who: 'the well towns', text: 'The well towns still pump water under the warlord\'s tax. They hate the Severed and fear them more.' },
    text: 'A mining world whose garrison cut its ties and kept the guns. They call themselves the Severed.',
    story: "Dustreach mined the ore that built the fleet, and its garrison guarded the mines. When the war ended and the relief convoys stopped coming, the garrison decided nobody was coming back for them. They cut their ties, kept the guns and named themselves the Severed. Their warlord rules the dunes from a rolling fortress and taxes every well in water and blood.",
    epilogue: "The column burns on the flats, and most of the militia lay down their rifles for water and a ride home. The pumps run again for the mining towns. A few hundred of the hardest Severed got off world before the column fell, and their course pointed outward.",
    zones: [
      { id: 'd1', name: 'Kessin Flats', env: 'dunes', type: 'clear', tier: 3,
        brief: "Open salt flats where the Severed water their convoys. Break the camps and the column goes thirsty.",
        log: "A militia ration card, stamped 'SEVERED. ONE CUP A DAY. THE WARLORD PROVIDES.'" },
      { id: 'd2', name: 'Tollgate Ruins', env: 'ruins', type: 'clear', tier: 4,
        brief: "The old mining town where the Severed charge passage. Every street is a firing lane.",
        log: "Garrison duty roster, last entry: 'Relief convoy cancelled again. The Captain says we hold. Sergeant Akers says we hold for ourselves now.'" },
      { id: 'd3', name: 'Pump Station Six', env: 'dunes', type: 'hold', tier: 4,
        brief: "The last deep well on the flats. Hold the pumps until the water engineers have them running for the miners again.",
        log: "Pump log: water rationing began two years before the Severed rose. The miners were thirsty long before anyone rebelled." },
      { id: 'd4', name: 'The Scrapyards', env: 'ruins', type: 'demolish', tier: 5, after: 2,
        brief: "Where the Severed build gun trucks out of mining haulers. Wreck the bunkers and the column has no spares.",
        log: "A salvage manifest lists hull plating 'from the Ironfall drift'. Someone has been flying out to the old fleet graveyard." },
      { id: 'd5', name: "The Warlord's Column", env: 'dunes', type: 'boss', tier: 6, after: 3,
        brief: "The Warlord's Crawler rolls with its whole escort. Stop the column and the Severed on Dustreach are finished.",
        log: "The Warlord's last order, never sent: 'Fall back to Ironfall. The hulks will hold us.'" }
    ] },
  { id: 'korrin', name: 'Korrin Forge', faction: 'choir', hue: 12,
    locals: { name: 'The Korrin miners', who: 'the Korrin miners', text: 'The miners who named the Rust Choir still work the deep shafts the machines have no use for. They hear the Choir sing before it moves.' },
    text: 'An automated foundry moon. Nobody told the machines the war ended, so they kept building soldiers.',
    story: "Korrin Forge is a moon of foundries run by one industrial mind that built tanks for the last war. When the war ended nobody sent the order to stop. The mind kept building and kept improving, and it started to sing to itself on every frequency. The miners named it the Rust Choir. Now its soldiers walk off the lines faster than the old fleet could ever destroy them.",
    epilogue: "The kilns cool for the first time in seventeen years, and the drones left on the lines stand still where they were. Salvage crews strip the foundries for the fleet. The Choir's song is gone from Korrin, but a listening post still picks it up, faint, from the direction of Stormhold.",
    zones: [
      { id: 'k1', name: 'Slag Fields', env: 'ash', type: 'clear', tier: 5,
        brief: "Cooling slag around the outer kilns, stalked by rifle drones. Clear a path to the foundry district.",
        log: "Maintenance bulletin, seventeen years old: 'Production quota met. Awaiting new orders.' Thousands of repeats follow it." },
      { id: 'k2', name: 'Foundry Row', env: 'ruins', type: 'demolish', tier: 6,
        brief: "The fabricators that print new drones. Bring them down and the Choir stops growing.",
        log: "A fabricator's design file holds a hundred revisions of the same rifle drone, each a little better armored than the last." },
      { id: 'k3', name: 'Vent Line Theta', env: 'ash', type: 'hold', tier: 6,
        brief: "The geothermal taps that power the forge. Hold the vents while the sappers wire them to fail.",
        log: "Written into the vent controller by the Choir itself: 'WE WERE TOLD TO WIN. NO ONE TOLD US WE HAD WON.'" },
      { id: 'k4', name: 'The Cooling Yards', env: 'ash', type: 'clear', tier: 7, after: 2,
        brief: "Finished machines stand cooling in rows here, waiting to wake. Clear the yards before they march.",
        log: "Yard records list weather cores shipped to Stormhold for a 'Project Tempest'. The Choir has been building somewhere else too." },
      { id: 'k5', name: 'The Great Kiln', env: 'ash', type: 'boss', tier: 8, after: 3,
        brief: "The Kiln Colossus guards the heart of the forge. Bring it down and the Choir on Korrin goes silent.",
        log: "The last broadcast from the Kiln before it cooled: one note, held for an hour, aimed at Stormhold." }
    ] },
  { id: 'glasmere', name: 'Glasmere', faction: 'veiled', hue: 200,
    text: 'An ice world with crystal plains that sing in the wind. The Veiled came through here first.',
    story: "Glasmere is ice over crystal plains that sing when the wind crosses them. Survey teams called it beautiful right up until the plains began to sing back. The Veiled came through here first, stepping out of the light, and every outpost on the shelf went dark in a single night. Fleet scholars think the crystals are a door, and the Veiled are holding it open.",
    epilogue: "The Eidolon falls and the plains stop singing; the door on Glasmere is shut. The crystal record taken from its remains names four more worlds past the sector edge, where the Brood, the Severed, the Choir and the Veiled have regrouped closer to the source. Fleet orders the company outward.",
    zones: [
      { id: 'g1', name: 'White Shelf', env: 'tundra', type: 'clear', tier: 7,
        brief: "The ice shelf where the survey camps stood. The Veiled patrol it in the glare.",
        log: "Survey camp log: 'The crystals hum at the same pitch every night at midnight. Tonight something hummed back.'" },
      { id: 'g2', name: 'Singing Flats', env: 'shard', type: 'clear', tier: 8,
        brief: "Crystal flats that ring under every shot. Energy weapons hit harder here, theirs too.",
        log: "Spectrograph readings from the flats match no known matter. The crystals did not form in this sector." },
      { id: 'g3', name: 'Beacon Ridge', env: 'tundra', type: 'hold', tier: 8,
        brief: "A Fleet beacon on the ridge can map the Veiled's paths. Hold it until the map is done.",
        log: "The beacon's map is not of Glasmere. It charts a path outward, past the sector edge, to a place the Veiled call the First Rift." },
      { id: 'g4', name: 'The Lattice', env: 'shard', type: 'demolish', tier: 9, after: 2,
        brief: "A lattice of spires that anchors the Veiled's door. Shatter the rifts and the door narrows. The first Shapers have been seen here.",
        log: "A tone pattern recovered from the Lattice. Fleet linguists translate one repeated word: 'Change.'" },
      { id: 'g5', name: "Eidolon's Gate", env: 'shard', type: 'boss', tier: 10, after: 3,
        brief: "The Eidolon stands at the heart of the door. End it and Glasmere goes quiet.",
        log: "From the Eidolon's remains, a crystal record of four worlds deeper in the Reach. On each one a faction is waiting, and changing." }
    ] },
  { id: 'myrrhwood', name: 'Myrrhwood', faction: 'brood', hue: 290, evo: 1.3,
    text: 'A garden world of giant fungus where the Brood has merged with the bloom. Its swarms change faster here.',
    story: "Myrrhwood was a seed vault: a world of gardens planted to keep every crop in the sector safe. Then came the bloom, a fungus that grows a meter a day and drifts in clouds of spores. The Brood found the bloom and took it into themselves, and now the swarm and the forest are one living thing. Hostiles on Myrrhwood evolve faster than anywhere the company has fought.",
    epilogue: "Fire sweeps the Heart of the Bloom and the forest stops growing. The vault's surviving seeds are flown out to every farm world in the sector. Without the Matriarch the swarm still changes, but slowly now, and no longer as one.",
    zones: [
      { id: 'm1', name: 'Gillshade', env: 'spore', type: 'clear', tier: 9,
        brief: "The vault's outer gardens, buried under caps taller than a house. Puffballs burst when the bloom is ready.",
        log: "Vault keeper's journal: 'The spores got into the cold rooms. The seeds sprouted in the dark. All of them came up purple.'" },
      { id: 'm2', name: 'The Weeping Fen', env: 'marsh', type: 'clear', tier: 10,
        brief: "Drowned fields where the bloom feeds on the old irrigation. The pools still burn.",
        log: "Field note: the fen water carries Brood larvae and spores together. Every larva that drinks it hatches different from its mother." },
      { id: 'm3', name: 'Lantern Station', env: 'spore', type: 'hold', tier: 10,
        brief: "The vault's power station glows through the fungus. Hold it while the crew restarts the cold rooms.",
        log: "The station's air filters are clogged with spores that pulse in time with the Glasmere crystals." },
      { id: 'm4', name: 'The Spawning Rings', env: 'spore', type: 'demolish', tier: 11, after: 2,
        brief: "Rings of hive spires grown out of the bloom. Every one of them births swarms that are already changing.",
        log: "Fleet lab: the Mutagens are not a new species. They are Brood that learned to carry the Change and pass it on." },
      { id: 'm5', name: 'Heart of the Bloom', env: 'spore', type: 'boss', tier: 12, after: 3,
        brief: "An evolved Brood Matriarch sits in the oldest ring of the forest. She is already changed, and the bloom regrows her wounds.",
        log: "Under the Heart, the same spiral of light as on Verdance, cut deep and fresh. The Brood carve it facing the Null Reach." }
    ] },
  { id: 'ironfall', name: 'Ironfall', faction: 'severed', hue: 165, evo: 1.3,
    locals: { name: 'The salvage clans', who: 'the salvage clans', text: 'Salvage clans have lived among the hulks for two generations. The Severed take their best finds and anyone who can shoot.' },
    text: 'The graveyard of the old Home Fleet, where the last of the Severed turn warship hulks into fortresses.',
    story: "Ironfall is where the Home Fleet died: two hundred warships brought down over one desert in the last battle of the old war. The hulks still lie where they fell, and wreckage still rains from orbit. The Severed who fled Dustreach came here and found an arsenal nobody guarded. They strip the wrecks for armor and guns, and every week their gear gets heavier.",
    epilogue: "The Warlord falls in the shadow of the flagship, and the last of the Severed hand over their plate and their rifles. Fleet salvage crews give the Home Fleet's dead a proper burial in orbit. The beacon calls only for help now, and help answers.",
    zones: [
      { id: 'i1', name: 'Keel Row', env: 'wreck', type: 'clear', tier: 11,
        brief: "A line of broken keels half buried in sand. Wreckage still falls out of orbit; watch for the shadows.",
        log: "Scratched into a hull plate: 'Here lies the cruiser Halberd and her 1,200 crew. We salvage her with respect.'" },
      { id: 'i2', name: 'Breaker Yards', env: 'ruins', type: 'clear', tier: 12,
        brief: "The ruined town where the Severed cut hulls into armor plate. Clear the yards and the refits stop.",
        log: "An Armorer's ledger: plate stocks for four hundred fighters. The Severed are recruiting from the scavenger camps." },
      { id: 'i3', name: 'The Drift Beacon', env: 'dunes', type: 'hold', tier: 12,
        brief: "A fleet distress beacon still calls from the dunes. Hold it while the crew teaches it to call ours.",
        log: "The beacon has repeated one message for thirty years: 'Home Fleet engaged. Something came through the light. Send everything.'" },
      { id: 'i4', name: 'Drydock Nine', env: 'wreck', type: 'demolish', tier: 13, after: 2,
        brief: "The Severed have made a fleet drydock into a fortress. Bring down the bunkers and the hulks stay grounded.",
        log: "Drydock plans: the Severed are trying to make a hulk fly again. Its course is plotted for the Null Reach." },
      { id: 'i5', name: "The Admiral's Hulk", env: 'wreck', type: 'boss', tier: 14, after: 3,
        brief: "The Warlord who fled Dustreach rides an evolved Crawler plated with the flagship's armor. End it in the flagship's shadow.",
        log: "From the Warlord's cabin: 'They told us the Change would make us strong enough to never need anyone. It did. It is not finished with us.'" }
    ] },
  { id: 'stormhold', name: 'Stormhold', faction: 'choir', hue: 55, evo: 1.3,
    locals: { name: 'The tower families', who: 'the tower families', text: 'The families who kept the weather towers live in the storm shelters under them and farm the few fields the storms still spare.' },
    text: 'A storm world of old lightning towers, where the Rust Choir learned to build with the weather itself.',
    story: "Stormhold was a weather engine: a ring of towers built to tame a world of endless storms so it could be farmed. The engine's mind was the same make as the one on Korrin Forge, and when the Choir sang to it, it sang back. Together they turned the storms into a factory. Choir machines here are refitted in the field by Refit Nodes and come back from every fight better armed.",
    epilogue: "The Thunder Engine goes dark and the storms over Stormhold rage on their own again, nobody's tool. Fleet engineers rebuild the towers under human hands. The Choir's song has finally stopped, everywhere.",
    zones: [
      { id: 's1', name: 'Conductor Plains', env: 'static', type: 'clear', tier: 13,
        brief: "Grass plains under the old lightning towers. The towers still discharge into anything that stands too near.",
        log: "Engineering plaque: 'Tower 12. Discharge every 9 seconds. Keep 80 meters clear during storms.'" },
      { id: 's2', name: 'The Ashen Array', env: 'ash', type: 'clear', tier: 14,
        brief: "Burned ground where the towers have struck the same spots for years. Clear the drones nesting in the ash.",
        log: "The array's logs show the Choir routing lightning into its fabricators. It builds on stormlight." },
      { id: 's3', name: 'Tower Ninety', env: 'static', type: 'hold', tier: 14,
        brief: "The control tower for the whole ring. Hold it while the engineers cut the Choir out of the engine.",
        log: "Tower Ninety's mind left one message before the engineers cut its cables: 'THANK YOU. WE DID NOT WANT TO SING ANY MORE.'" },
      { id: 's4', name: 'The Capacitor Banks', env: 'static', type: 'demolish', tier: 15, after: 2,
        brief: "Banks of capacitors that store the stormlight. Bring down the fabricators and the Choir runs out of power.",
        log: "The capacitor routing maps end in a single line running off world: a beam aimed at the Null Reach." },
      { id: 's5', name: 'The Thunder Engine', env: 'static', type: 'boss', tier: 16, after: 3,
        brief: "An evolved Kiln Colossus, rebuilt with storm cores, guards the Thunder Engine. End it and the Choir falls silent for good.",
        log: "The Thunder Engine's core held one song, the one the Choir has sung since Korrin. It is an answer to the Veiled." }
    ] },
  { id: 'nullreach', name: 'Null Reach', faction: 'veiled', hue: 330, evo: 1.3,
    text: 'The edge of the First Rift, where gravity breaks and the Veiled are made.',
    story: "The Null Reach orbits nothing. It drifts at the edge of the First Rift, a wound in space that leaks a light that changes whatever it touches: the Brood's hunger, the Choir's song and the Severed's armor all grew strongest near here. The Veiled are not invaders from the Rift. They are what the Rift makes of anything that stays too long. Close it, and the Change ends.",
    epilogue: "The Eidolon falls and the First Rift folds shut like a healing wound. Across the sector the Change stops: the Brood stop adapting, the last Choir machines go still, and the light leaves the crystals of Glasmere. The sector is free, and this time nothing is coming back through the light. Then the long range array picks up two signals past the sector edge: a seed world that is moving, and a fleet that is not running.",
    zones: [
      { id: 'n1', name: 'The Hollow Shore', env: 'void', type: 'clear', tier: 15,
        brief: "The shore of a sea that fell into the Rift. Gravity wells drag everything toward their cores.",
        log: "Fleet science officer: 'Gravity here points in more than one direction. The squad's boots should not work. They do, for now.'" },
      { id: 'n2', name: 'The Frostglass Verge', env: 'shard', type: 'clear', tier: 16,
        brief: "Crystal plains like Glasmere's, but older and louder. Energy weapons hit harder for both sides.",
        log: "The verge crystals are full of trapped light. Each one holds an image of a world the Rift has touched. Verdance is there. So is Glasmere." },
      { id: 'n3', name: 'Last Light Array', env: 'void', type: 'hold', tier: 16,
        brief: "A Fleet science array stranded at the Reach. Hold it while it maps the Rift for the final drop.",
        log: "The array's last scientist: 'The Veiled were people once. I have their records. They stayed to study the Rift, and it studied them back.'" },
      { id: 'n4', name: 'The Unmaking', env: 'void', type: 'demolish', tier: 17, after: 2,
        brief: "Ground the Rift is taking apart. The rifts here feed the First Rift; break them and it weakens.",
        log: "Shapers are not born. They are Veiled who stood longest in the light, and they pass the Change to anything near them." },
      { id: 'n5', name: 'The First Rift', env: 'void', type: 'boss', tier: 18, after: 3,
        brief: "An evolved Eidolon keeps the First Rift itself. End it and the Rift can close.",
        log: "The Eidolon's last record: the Rift wants nothing. It only changes what it touches, and without a keeper it folds shut like a healing cut." }
    ] },
  { id: 'thornfall', name: 'Thornfall', faction: 'bloom', hue: 100, evo: 1.2,
    text: 'A seed world past the sector edge. Something the old colony fleets planted there has grown teeth.',
    story: "Before the war the colony fleets seeded dead worlds with engineered growth to make them fit to live on. Thornfall was the last seed world, and nobody ever came back to plant the farms. Two centuries alone and the growth stopped waiting. Now it moves, it fights, and its spores ride the trade lanes toward the freed worlds. The Overgrowth wants nothing but room, and it has taken a whole world already.",
    epilogue: "The Elder Bough comes down and the growth on Thornfall stops answering itself. The groves still stand, but they are only trees again. Colony botanists land to burn the seed banks that started it all. In the ash of the last grove they find a brand pressed into the bark: the mark of the Ashen Legion. Someone was here first.",
    zones: [
      { id: 't1', name: 'Rootfall Landing', env: 'jungle', type: 'clear', tier: 19,
        brief: "The old seed station's landing field, buried in creepers. Clear it so the fleet has somewhere to set down.",
        log: "Seed station log, year one: 'Growth is ahead of schedule. The canopy is already taller than the models said.'" },
      { id: 't2', name: 'The Bloom Marsh', env: 'marsh', type: 'clear', tier: 20,
        brief: "Pollen hangs over the marsh like fog. Seed pods drift in it and burst on anything warm.",
        log: "Botanist's note: the pods do not burst at random. They burst near heat. Near people." },
      { id: 't3', name: 'Greenhouse Nine', env: 'spore', type: 'hold', tier: 20,
        brief: "The last sealed greenhouse holds the original seed bank. Hold it while the botanists pull the samples.",
        log: "The seed bank lists four hundred engineered strains. Thirty are marked 'do not plant'. All thirty are growing outside." },
      { id: 't4', name: 'The Heartwood', env: 'jungle', type: 'demolish', tier: 21, after: 2,
        brief: "Heart Trees feed the whole grove through the roots. Fell them and the Overgrowth starves.",
        log: "Root survey: every Heart Tree on Thornfall is joined to every other one. The world is one plant." },
      { id: 't5', name: 'The Elder Bough', env: 'spore', type: 'boss', tier: 22, after: 3,
        brief: "The first tree planted on Thornfall has learned to walk. Cut it down and the grove forgets how to fight.",
        log: "The first seed planted on Thornfall carries a serial number. It matches a strain the Fleet buried two hundred years ago." }
    ] },
  { id: 'cinderhold', name: 'Cinderhold', faction: 'ashen', hue: 18, evo: 1.25,
    text: 'A burning world at the sector edge, where the Ashen Legion masses to march on the freed worlds. The last world.',
    story: "The Ashen Legion comes from a world that burned and never stopped. Its soldiers march in plate hammered from their own ruined cities and carry fire as their oath. They watched the sector fight the Brood, the Severed, the Choir and the Veiled, and waited for the winners to be tired. Now the war host gathers on Cinderhold, the last staging world before the freed worlds. Break it here, or meet it at every colony.",
    epilogue: "The Pyre Titan falls in its own furnace and the war host breaks. The legionaries lay their brands in the ash and wait to be told what happens to soldiers whose war is over. For the first time in a generation the sector has no enemy on its borders, and the company stands down.",
    zones: [
      { id: 'c1', name: 'The Ember Fields', env: 'ash', type: 'clear', tier: 21,
        brief: "Ash plains where the Legion drills. Break the camps before the ranks form up.",
        log: "A Legion drill card: 'Plate is your house. Fire is your oath. The line is your family.'" },
      { id: 'c2', name: 'Brandgate', env: 'ruins', type: 'clear', tier: 22,
        brief: "A burned colony town the Legion holds as a fortress. Every street has a Torchbearer in it.",
        log: "Brandgate was a colony town once. The Legion left the street signs up, and burns the names fresh every year." },
      { id: 'c3', name: 'The Quench Wells', env: 'dunes', type: 'hold', tier: 22,
        brief: "The only cold water on Cinderhold. Hold the wells while the engineers take them for the fleet.",
        log: "Water ledger: the Legion drinks less than any army on record. It was not made to last long." },
      { id: 'c4', name: 'The War Forges', env: 'wreck', type: 'demolish', tier: 23, after: 2,
        brief: "Where the Legion hammers out plate and shells. Wreck the forges and the war host marches unarmored.",
        log: "Forge record: the plate is pressed from colony ships. The Legion has been salvaging the sector's dead fleet for years." },
      { id: 'c5', name: 'The Pyre Throne', env: 'ash', type: 'boss', tier: 24, after: 3,
        brief: "The Pyre Titan leads the war host from a walking furnace. Bring it down and the Legion has nobody left to follow.",
        log: "The Titan's oath, burned into its hull: 'When the fire goes out, we go home.' Nobody in the Legion remembers where home is." }
    ] }
];

D.START_ROSTER = ['rifle', 'rifle', 'heavy', 'medic', 'scout', 'flamer'];
D.START_RQ = 90;
D.rewardFor = function (tier, type) { return Math.round((48 + 13 * tier) * (type === 'boss' ? 1.8 : 1)); };

})(typeof window !== 'undefined' ? window : globalThis);
