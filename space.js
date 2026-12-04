/* Steelfall orbital run: the space fight before a drop into hostile ground.
   The troop carrier runs the enemy picket from the jump point to the drop window with its escort wing, which fights on its own.
   You steer the carrier's lane and fire the ship's systems. How whole the carrier and its pods come through sets how the pods
   go in: on the mark and unseen, or wide, late, hurt and in plain view. Every faction has its own ships and its own trick.
   First the data and a seeded simulation (node runs it for the checks), then the drawing, which only runs in a page. */
(function (root) {
'use strict';
var SF = root.SF = root.SF || {};
var D = SF.D, Sim = SF.Sim;
var Space = SF.Space = {};

/* ------------------------------------------------------------------ data */
var ST = D.ORBIT = {
  H: 600, len: 3600, x0: 160, spd: 72, lane: 175, top: 64, bot: 536,   // the corridor, the route to the drop window, the carrier's pace ahead and across
  hull: 1000, shield: 240, shRegen: 45, shWait: 2.5,                     // the carrier's hull and shield; the shield comes back this fast, this long after a hit
  podHp: 100, podShare: 0.3,                                             // each pod aboard, and the share of a blast's hull damage that reaches one
  pdR: 150, pdDmg: 8, pdRate: 0.15,                                      // the carrier's point defense
  escorts: 4, escHp: 180, escSpd: 215, escDmg: 8, escRate: 0.32, escR: 200, escLeash: 320,
  waveFirst: 2.5, waveEvery: 4.4, wavePts: 3, wavePtsTier: 0.22,       // hostiles ahead: a wave this often, this many ships, more a tier
  hpTier: 0.05, dmgTier: 0.055, tierCap: 18, pwTier: 0.06,               // hostile health and damage a tier; the ship's systems keep up a little
  gunAt: [0.26, 0.52], gunAt5: 0.4, gunAt10: 0.68, gunStay: 16, gunLead: 470,
  capAt: 1250, capX: 280,                                                // the capital ship guards the drop window
  mineBase: 5, mineTier: 0.3, acid: 28, cloudDps: 22,
  hitFighter: 0.62, burnDodge: 0.5,
  capPay: 0.15, capCp: 2, woundMin: 0.45, woundBase: 0.4, emergency: 0.5,
  think: 0.25, step: 1 / 30
};
/* the ship's systems: every one recharges; aim marks the ones that go where you tap */
var ABIL = D.ORBIT_ABIL = {
  flak:    { name: 'Flak burst', cd: 7, aim: 1, rad: 95, dmg: 70, text: 'Bursts where you aim. Shreds boarders, drifters, lances and mines outright, and hurts fighters. Aim it at the carrier to clear what has latched on.' },
  torpedo: { name: 'Torpedo', cd: 10, aim: 1, rad: 55, dmg: 480, spd: 520, text: 'A heavy torpedo that finds the biggest ship near where you aim. For gunships and the capital ship.' },
  shield:  { name: 'Shield surge', cd: 18, dur: 3, text: 'The carrier\'s shield fills past full and it takes half damage for 3 seconds.' },
  burn:    { name: 'Evasive burn', cd: 14, dur: 3, mul: 2.2, text: 'The carrier runs more than twice as fast for 3 seconds, ahead and across the lanes, and fighters miss more.' },
  decoy:   { name: 'Decoy flares', cd: 16, dur: 5, text: 'Flares pull fighters, boarders and lane fire off the carrier for 5 seconds.' },
  wing:    { name: 'Wingmen', cd: 26, dur: 14, n: 2, dmg: 1.25, text: 'Two fighters of the sector patrol join the escort for 14 seconds and hunt whatever is going for the carrier first. They take no orders.' }
};
D.ORBIT_ORDER = ['flak', 'torpedo', 'shield', 'burn', 'decoy', 'wing'];
/* how the pods go in, by the hull left: scatter in metres off the mark, seconds late, command points, and seconds before the camps wake */
D.ORBIT_GRADES = [
  { k: 'clean', at: 0.7, name: 'Clean insertion', scatter: 0, delay: 0, cp: 2, wake: 6, text: 'The pods go in on the mark, and nobody below saw them coming.' },
  { k: 'rough', at: 0.4, name: 'Rough insertion', scatter: 70, delay: 0.6, cp: 0, wake: 0, text: 'The pods drift a little off the mark.' },
  { k: 'off', at: 0.15, name: 'Off course', scatter: 170, delay: 2, cp: -1, wake: -6, text: 'The pods are thrown off the mark and land late, and the enemy saw them coming.' },
  { k: 'shot', at: 0, name: 'Shot up', scatter: 280, delay: 3.5, cp: -2, wake: -10, text: 'The carrier dumps the pods early under fire: they land wide, late and in plain view.' }
];
/* the hostile ships, before the faction and the tier */
var KINDS = {
  fighter: { name: 'Fighter', hp: 55, spd: 165, r: 9, dmg: 5, rate: 0.45, range: 170 },
  latcher: { name: 'Boarder', hp: 32, spd: 98, r: 8, pod: 9, hull: 5 },          // latches on: pod and hull damage a second until shot off
  gunship: { name: 'Gunship', hp: 260, spd: 95, r: 22, band: 36, warn: 1.8, every: 5.5, bandDmg: 130, bands: 1 },
  mine:    { name: 'Mine', hp: 18, r: 10, boom: 90, trig: 44 },
  capital: { name: 'Capital ship', hp: 800, r: 92, band: 34, warn: 2, every: 4.2, bandDmg: 110, bands: 2, launch: 7 }
};
var MUL = { hp: 1, spd: 1, dmg: 1, pod: 1, hull: 1, band: 1, warn: 1, bandDmg: 1, boom: 1, trig: 1 };      /* these scale the base; the rest are set outright */
/* every faction's ships and its trick in orbit */
D.ORBIT_FAC = {
  brood: { name: 'Brood swarm', text: 'Living ships. Void wasps swarm, spore drifters latch on and eat into the pods, a spitter maw leaves acid hanging in the lane it fires down, spore clouds slow and burn the carrier, and the hive leviathan regrows.',
    fighter: { name: 'Void wasp', hp: 1.05, spd: 1.2, dmg: 1.35 }, latcher: { name: 'Spore drifter', n: 1.5, pod: 1.3, hp: 1.2 }, gunship: { name: 'Spitter maw', linger: 3 },
    mine: { name: 'Spore cloud', cloud: 70 }, capital: { name: 'Hive leviathan', regen: 0.015 } },
  severed: { name: 'Severed raiders', text: 'Scrap ships bolted together. Scrap raiders carry plate, boarding skiffs tear at the pods, gun barges rake two lanes at once, scrap mines lie thick, and the salvage dreadnought is armored.',
    fighter: { name: 'Scrap raider', hp: 1.2, spd: 0.9, dr: 0.15 }, latcher: { name: 'Boarding skiff', pod: 1.6 }, gunship: { name: 'Gun barge', bands: 2 },
    mine: { name: 'Scrap mine', n: 1.6 }, capital: { name: 'Salvage dreadnought', dr: 0.3 } },
  choir: { name: 'Rust Choir host', text: 'Machine hymns. Seraph drones refit their shields, psalm lances ram the hull and burst, beam spires hum long and then fire wide and hard, choral mines reach farther, and the cathedral ship hides behind a shield.',
    fighter: { name: 'Seraph drone', shield: 0.25 }, latcher: { name: 'Psalm lance', burst: 50, spd: 1.15, n: 0.8 }, gunship: { name: 'Beam spire', warn: 1.3, band: 1.5, bandDmg: 1.25 },
    mine: { name: 'Choral mine', trig: 1.5, boom: 0.8 }, capital: { name: 'Cathedral ship', shield: 0.35 } },
  veiled: { name: 'Veiled phase fleet', text: 'Crystal ships out of the Rift. Phase darts blink about, rift leeches stay unseen until they are close, shard needles fire down a narrow lane after a short warning, rift mines hide, and the warden spire shifts from one side to the other.',
    fighter: { name: 'Phase dart', blink: 3, dmg: 1.3 }, latcher: { name: 'Rift leech', cloak: 170 }, gunship: { name: 'Shard needle', warn: 0.65, band: 0.65 },
    mine: { name: 'Rift mine', cloak: 130 }, capital: { name: 'Warden spire', blink: 6 } },
  bloom: { name: 'Overgrowth seedfleet', text: 'Grown ships. Thorn darts heal as they fly, root pods come in clusters and grow into the pods, bramble spires leave thorns hanging in the lane they fire down, pollen drifts slow and sting the carrier, and the worldseed regrows and sends out darts more often.',
    fighter: { name: 'Thorn dart', hp: 1.2, regen: 0.04 }, latcher: { name: 'Root pod', n: 1.4, pod: 1.2, hp: 1.4 }, gunship: { name: 'Bramble spire', linger: 2.5 },
    mine: { name: 'Pollen drift', cloud: 60 }, capital: { name: 'Worldseed', regen: 0.02, launch: 5 } },
  ashen: { name: 'Ashen war fleet', text: 'Iron ships that burn. Cinder lancers hit hard behind plate, boarding brands sear into the pods and the hull, furnace barges rake two lanes and leave them burning, ember mines burst hot, and the pyre carrier is armored and launches more often.',
    fighter: { name: 'Cinder lancer', dmg: 1.4, dr: 0.1 }, latcher: { name: 'Boarding brand', pod: 1.4, hull: 1.6 }, gunship: { name: 'Furnace barge', bands: 2, linger: 1.5 },
    mine: { name: 'Ember mine', boom: 1.3 }, capital: { name: 'Pyre carrier', dr: 0.2, launch: 5 } }
};

/* ------------------------------------------------------------------ the run */
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function hyp(x, y) { return Math.sqrt(x * x + y * y); }
function dist(a, b) { return hyp(a.x - b.x, a.y - b.y); }
/* where pod i rides on the carrier, from its centre: the squad pod first, then the extra pods, starboard and port by turns */
function podSlot(i) { return { x: -34 + Math.floor(i / 2) * 24, y: (i % 2 ? -1 : 1) * 22.5 }; }
Space.podSlot = podSlot;
function dmgMul(s) { return 1 + ST.dmgTier * (s.tier - 1); }

/* a hostile ship's numbers: the base, the faction's changes, then the tier */
function statOf(s, k) {
  var base = KINDS[k], f = (D.ORBIT_FAC[s.faction] || {})[k] || {}, o = {}, key, dm = dmgMul(s);
  for (key in base) o[key] = base[key];
  for (key in f) o[key] = MUL[key] && typeof base[key] === 'number' ? base[key] * f[key] : f[key];
  o.hp *= 1 + ST.hpTier * (s.tier - 1);
  ['dmg', 'pod', 'hull', 'bandDmg', 'boom', 'burst'].forEach(function (q) { if (o[q]) o[q] *= dm; });
  return o;
}
Space.stat = function (faction, tier, k) { return statOf({ faction: faction, tier: tier || 1 }, k); };
/* a hostile ship placed by hand: the checks and the debug helper use it */
Space.spawn = function (s, k, x, y) { var u = mkEnemy(s, k, x, y); if (k === 'gunship') { u.ey = y; u.stay = ST.gunStay; u.fireT = 99; } if (k === 'capital') { u.fireT = 99; u.lT = 99; } return u; };

function mk(s, side, k, x, y, o) {
  var u = { id: s.nextId++, side: side, k: k, x: x, y: y, vx: 0, vy: 0, a: side ? Math.PI : 0, alive: true, cd: 0, hidden: false, r: 8 }, key;
  for (key in o) u[key] = o[key];
  s.units.push(u);
  return u;
}
function mkEnemy(s, k, x, y) {
  var o = statOf(s, k), u = mk(s, 1, k, x, y, { hp: o.hp, max: o.hp, r: o.r, o: o, name: o.name, tgt: null, pickT: 0 });
  u.cd = s.rng() * (o.rate || 1);
  if (o.shield) { u.shMax = o.hp * o.shield; u.sh = u.shMax; u.shT = 0; }
  if (o.dr) u.dr = o.dr;
  if (o.cloak) u.hidden = true;
  if (o.blink) u.blT = o.blink * (0.5 + s.rng());
  return u;
}

/* spec: seed, faction, tier, env (the world below, for the drawing), pods (troopers in each pod), auto, idle */
Space.create = function (spec) {
  var rng = Sim.mkRng(((spec.seed || 1) ^ 0x2545f491) >>> 0), i;
  var s = {
    spec: spec, rng: rng, t: 0, phase: 'run', faction: D.ORBIT_FAC[spec.faction] ? spec.faction : 'brood', tier: clamp(spec.tier || 1, 1, ST.tierCap),
    H: ST.H, L: ST.len, units: [], bands: [], torps: [], decoys: [], fx: [], cd: {}, used: {}, nextId: 1,
    waveT: ST.waveFirst, thinkT: 0, gunI: 0, gunAt: [], cap: null, capKilled: false, kills: 0, escLost: 0, taken: 0,
    burnT: 0, surgeT: 0, auto: !!spec.auto, idle: !!spec.idle, noAbil: !!spec.noAbil, apT: 0, dead: false, res: null, by: {}
  };
  s.pw = 1 + ST.pwTier * (s.tier - 1);
  var seats = spec.pods && spec.pods.length ? spec.pods : [4];
  s.car = mk(s, 0, 'carrier', ST.x0, ST.H / 2, { hp: ST.hull, max: ST.hull, sh: ST.shield, shMax: ST.shield, shT: 0, r: 30, ty: ST.H / 2, pdT: 0,
    pods: seats.map(function (n) { return { n: n, hp: ST.podHp, max: ST.podHp }; }) });
  var slots = [[40, -72], [40, 72], [-50, -100], [-50, 100]];
  var eh = ST.escHp * (1 + ST.hpTier * (s.tier - 1));
  for (i = 0; i < ST.escorts; i++) mk(s, 0, 'escort', s.car.x + slots[i % 4][0], s.car.y + slots[i % 4][1], { hp: eh, max: eh, r: 7, slot: slots[i % 4], oa: rng() * 6.283, pickT: 0, tgt: null });
  var at = ST.gunAt.slice();
  if (s.tier >= 5) at.push(ST.gunAt5);
  if (s.tier >= 10) at.push(ST.gunAt10);
  s.gunAt = at.sort().map(function (f) { return s.L * f; });
  var mn = statOf(s, 'mine'), n = Math.round((ST.mineBase + ST.mineTier * (s.tier - 1)) * (mn.n || 1));
  for (i = 0; i < n; i++) mkEnemy(s, 'mine', 800 + rng() * (s.L - 1500), ST.top + rng() * (ST.bot - ST.top));
  return s;
};

/* a wave ahead of the carrier: fighters and boarders, more a tier, more boarders where a faction leans on them */
function wave(s) {
  var c = s.car, rng = s.rng, pts = ST.wavePts + ST.wavePtsTier * (s.tier - 1), pl = Math.min(0.7, 0.4 * (statOf(s, 'latcher').n || 1));
  var x0 = c.x + 820 + rng() * 160, y0 = ST.top + 60 + rng() * (ST.bot - ST.top - 120), n = Math.floor(pts) + (rng() < pts % 1 ? 1 : 0), k;
  for (k = 0; k < n; k++) mkEnemy(s, rng() < pl ? 'latcher' : 'fighter', x0 + rng() * 120, clamp(y0 + (rng() - 0.5) * 160, 20, ST.H - 20));
}

function shoot(s, a, b, dmg, acc) {
  var hit = s.rng() < acc, j = hit ? 0 : 26;
  s.fx.push({ k: 'shot', x1: a.x, y1: a.y, x2: b.x + (s.rng() - 0.5) * j, y2: b.y + (s.rng() - 0.5) * j, side: a.side, pd: a === s.car, id: a.id, tid: b.id });
  if (hit) hurt(s, b, dmg, a, false);
}
/* blast: a lane strike, a burst or a mine, which can reach a pod through the hull */
function hurt(s, u, d, src, blast) {
  if (!u.alive || d <= 0 || u.decoy) return;
  if (u.dr) d *= 1 - u.dr;
  if (u === s.car) {
    if (s.surgeT > 0) d *= 0.5;
    var a = Math.min(u.sh, d);
    u.sh -= a; d -= a; u.shT = ST.shWait;
    if (d > 0) { u.hp = Math.max(0, u.hp - d); s.taken += d; var bk = src ? src.k : 'band'; s.by[bk] = (s.by[bk] || 0) + d; if (blast) podHit(s, d * ST.podShare); if (d > 20) s.fx.push({ k: 'hit', x: u.x + (s.rng() - 0.5) * 80, y: u.y + (s.rng() - 0.5) * 20 }); }
    return;
  }
  if (u.shMax) { var b = Math.min(u.sh, d); u.sh -= b; d -= b; u.shT = 3; }
  u.hp -= d;
  if (u.hp <= 0) die(s, u);
}
function podHit(s, d) {
  var live = s.car.pods.filter(function (p) { return p.hp > 0; });
  if (!live.length) return;
  var p = live[Math.floor(s.rng() * live.length)];
  p.hp = Math.max(0, p.hp - d);
}
function die(s, u) {
  if (!u.alive) return;
  u.alive = false;
  if (u.side === 1) {
    if (u.k !== 'mine') s.kills++;
    if (u === s.cap) { s.capKilled = true; s.fx.push({ k: 'text', x: u.x, y: clamp(u.y, 60, ST.H - 60), s: u.name.toUpperCase() + ' DESTROYED', big: 1 }); }
  } else if (u.k === 'escort') { s.escLost++; s.fx.push({ k: 'text', x: u.x, y: u.y - 16, s: 'ESCORT LOST', c: '#ff8a7a' }); }
  else if (u.k === 'wing') s.fx.push({ k: 'text', x: u.x, y: u.y - 16, s: 'WINGMAN DOWN', c: '#ffb347' });
  s.fx.push({ k: 'die', x: u.x, y: u.y, r: u.r, side: u.side, big: u.k === 'gunship' || u.k === 'capital', cap: u.k === 'capital' });
}
function explode(s, x, y, rad, dmg, kind, shred) {
  var p = { x: x, y: y };
  s.units.forEach(function (u) {
    if (u.side !== 1 || !u.alive || dist(u, p) - u.r > rad) return;
    if (shred && (u.k === 'latcher' || u.k === 'mine')) die(s, u); else hurt(s, u, dmg, s.car, false);
  });
  s.fx.push({ k: 'boom', x: x, y: y, r: rad, c: kind });
}
function inCloud(s, c) {
  for (var i = 0; i < s.units.length; i++) { var u = s.units[i]; if (u.alive && u.k === 'mine' && u.o.cloud && dist(u, c) < u.o.cloud + 20) return true; }
  return false;
}
function steer(u, gx, gy, spd, dt) {
  var dx = gx - u.x, dy = gy - u.y, d = hyp(dx, dy) || 1, k = Math.min(1, dt * 4), m = Math.min(1, d / 40);
  u.vx += (dx / d * spd * m - u.vx) * k; u.vy += (dy / d * spd * m - u.vy) * k;
  u.x += u.vx * dt; u.y += u.vy * dt;
  if (u.vx * u.vx + u.vy * u.vy > 100) u.a = Math.atan2(u.vy, u.vx);
}
function nearestDecoy(s, u) {
  var best = null, bd = 1e9;
  s.decoys.forEach(function (d) { var q = dist(d, u); if (d.alive && q < bd) { bd = q; best = d; } });
  return best;
}

/* point defense: what has latched on first, then boarders, mines in the way, fighters */
function pdTarget(s) {
  var c = s.car, best = null, bs = 1e9;
  s.units.forEach(function (u) {
    if (u.side !== 1 || !u.alive || u.hidden || u.k === 'capital' || (u.o.cloud)) return;
    var d = dist(u, c) - u.r;
    if (d > ST.pdR && !(u.latched >= 0)) return;
    var sc = (u.latched >= 0 ? 0 : u.k === 'latcher' ? 1000 : u.k === 'mine' ? (u.x > c.x ? 2000 : 9000) : u.k === 'fighter' ? 3000 : 4000) + d;
    if (sc < bs) { bs = sc; best = u; }
  });
  return best;
}
/* an escort: whatever is going for the carrier first, then the nearest, the gunships, and the capital ship when nothing else is near */
function escortPick(s, u) {
  var c = s.car, best = null, bs = 1e9;
  s.units.forEach(function (e) {
    if (e.side !== 1 || !e.alive || e.hidden || e.k === 'mine') return;
    var dc = dist(e, c);
    if (e.k === 'capital' ? dc > 950 : dc > ST.escLeash) return;
    var sc = dist(e, u) + (e.k === 'latcher' ? (e.latched >= 0 ? 380 : -160) : e.k === 'fighter' ? (e.tgt === c ? -80 : 0) : e.k === 'gunship' ? 140 : 700);
    if (sc < bs) { bs = sc; best = e; }
  });
  return best;
}
/* an escort, and a wingman of the sector patrol, who flies the same way until its time is up and then jumps out */
function escortStep(s, u, dt) {
  var c = s.car, t;
  if (u.life !== undefined) { u.life -= dt; if (u.life <= 0) { u.alive = false; s.fx.push({ k: 'jump', x: u.x, y: u.y }); return; } }
  u.pickT -= dt;
  if (u.pickT <= 0 || !u.tgt || !u.tgt.alive || u.tgt.hidden) { u.pickT = 0.5; u.tgt = escortPick(s, u); }
  t = u.tgt;
  u.oa += dt * 1.6;
  if (t) steer(u, t.x - 60 + Math.cos(u.oa) * 90, clamp(t.y + Math.sin(u.oa) * 90, 10, ST.H - 10), ST.escSpd, dt);
  else steer(u, c.x + u.slot[0], c.y + u.slot[1], ST.escSpd, dt);
  u.cd -= dt;
  if (t && u.cd <= 0 && dist(u, t) < ST.escR + t.r) { u.cd = ST.escRate; shoot(s, u, t, ST.escDmg * s.pw * (u.dmgM || 1), 0.75); }
}
function enemyPick(s, u) {
  if (s.decoys.length && s.rng() < 0.85) { var d = nearestDecoy(s, u); if (d) return d; }
  if (s.rng() < 0.6) return s.car;
  var best = s.car, bd = 1e9;
  s.units.forEach(function (e) { if ((e.k === 'escort' || e.k === 'wing') && e.alive) { var q = dist(e, u); if (q < bd) { bd = q; best = e; } } });
  return best;
}
/* a lane strike: a warning band across the corridor, then fire down all of it */
function volley(s, u, o) {
  var c = s.car, y = s.decoys.length && s.rng() < 0.5 ? s.decoys[0].y : c.y, ys = [clamp(y, ST.top - 20, ST.bot + 20)], k;
  for (k = 1; k < (o.bands || 1); k++) ys.push(clamp(y + (s.rng() < 0.5 ? -1 : 1) * (o.band * 2 + 40 + s.rng() * 120), ST.top, ST.bot));
  ys.forEach(function (yy) { s.bands.push({ y: yy, h: o.band, warn: o.warn, w0: o.warn, dmg: o.bandDmg, linger: o.linger || 0, life: 0, fired: false, k: u.k, src: u.id }); });
  s.fx.push({ k: 'charge', x: u.x, y: u.y, r: u.r });
}
function enemyStep(s, u, dt) {
  var o = u.o, c = s.car, rng = s.rng, t;
  if (u.shMax) { if (u.shT > 0) u.shT -= dt; else u.sh = Math.min(u.shMax, u.sh + u.shMax * 0.25 * dt); }
  if (o.cloak && !(u.latched >= 0)) u.hidden = dist(u, c) > o.cloak;
  if (o.regen && u.hp < u.max) u.hp = Math.min(u.max, u.hp + u.max * o.regen * dt);
  switch (u.k) {
    case 'fighter':
      u.pickT -= dt;
      if (u.pickT <= 0 || !u.tgt || !u.tgt.alive) { u.pickT = 1; u.tgt = enemyPick(s, u); }
      t = u.tgt;
      if (!t) break;
      if (o.blink) {
        u.blT -= dt;
        if (u.blT <= 0) { u.blT = o.blink * (0.8 + 0.4 * rng()); var ba = rng() * 6.283; s.fx.push({ k: 'blink', x: u.x, y: u.y }); u.x = t.x + Math.cos(ba) * 130; u.y = clamp(t.y + Math.sin(ba) * 130, 20, ST.H - 20); s.fx.push({ k: 'blink', x: u.x, y: u.y }); }
      }
      u.oa = (u.oa === undefined ? rng() * 6.283 : u.oa) + dt * (u.id % 2 ? 1.3 : -1.3);
      steer(u, t.x + Math.cos(u.oa) * 120, clamp(t.y + Math.sin(u.oa) * 90, 10, ST.H - 10), o.spd, dt);
      u.cd -= dt;
      if (u.cd <= 0 && dist(u, t) < o.range + (t.r || 0)) { u.cd = o.rate; if (!t.decoy) shoot(s, u, t, o.dmg, t === c ? ST.hitFighter * (s.burnT > 0 ? ST.burnDodge : 1) : 0.55); }
      break;
    case 'latcher':
      if (u.latched >= 0) {
        var ps = podSlot(u.latched); u.x = c.x + ps.x + u.lx; u.y = c.y + ps.y + u.ly;
        var p = c.pods[u.latched];
        if (p) p.hp = Math.max(0, p.hp - o.pod * dt);
        c.hp = Math.max(0, c.hp - o.hull * dt); s.taken += o.hull * dt; s.by.latched = (s.by.latched || 0) + o.hull * dt;
        break;
      }
      u.pickT -= dt;
      if (u.pickT <= 0 || !u.tgt || !u.tgt.alive) { u.pickT = 0.8; u.tgt = s.decoys.length && rng() < 0.85 ? nearestDecoy(s, u) || c : c; }
      t = u.tgt || c;
      steer(u, t.x + (t === c ? 20 : 0), t.y, o.spd, dt);
      if (dist(u, t) < (t === c ? 30 : 12) + u.r) {
        if (t !== c) { u.alive = false; s.fx.push({ k: 'boom', x: u.x, y: u.y, r: 22 }); break; }      /* it burst on a flare */
        if (o.burst) { u.alive = false; hurt(s, c, o.burst, u, true); s.fx.push({ k: 'boom', x: u.x, y: u.y, r: 40, c: 'burst' }); break; }
        var live = [], q;
        for (q = 0; q < c.pods.length; q++) if (c.pods[q].hp > 0) live.push(q);
        u.latched = live.length ? live[Math.floor(rng() * live.length)] : 0;
        u.lx = (rng() - 0.5) * 10; u.ly = (rng() - 0.5) * 6; u.hidden = false;
        s.fx.push({ k: 'text', x: c.x, y: c.y + 40, s: (o.burst ? '' : 'BOARDED: POD ' + (u.latched + 1)), c: '#ff8a7a' });
      }
      break;
    case 'gunship':
      u.stay -= dt;
      if (u.stay > 0) steer(u, c.x + ST.gunLead, u.ey, o.spd, dt);
      else { u.vx *= 0.98; u.x += u.vx * dt; }
      u.a = Math.atan2(c.y - u.y, c.x - u.x);
      u.fireT -= dt;
      if (u.stay > 0 && u.fireT <= 0 && Math.abs(u.x - c.x) < 700) { u.fireT = o.every; volley(s, u, o); }
      break;
    case 'mine':
      if (o.cloud) { if (dist(u, c) < o.cloud + 20) hurt(s, c, ST.cloudDps * dmgMul(s) * dt, u, false); break; }
      u.y += Math.sin(s.t * 0.7 + u.id) * 6 * dt;
      if (dist(u, c) < o.trig + c.r) {
        u.alive = false;
        hurt(s, c, o.boom, u, true);
        s.units.forEach(function (e) { if ((e.k === 'escort' || e.k === 'wing') && e.alive && dist(e, u) < 70) hurt(s, e, o.boom * 0.5, u, false); });
        s.fx.push({ k: 'boom', x: u.x, y: u.y, r: 60 });
      }
      break;
    case 'capital':
      if (o.blink) { u.blT -= dt; if (u.blT <= 0) { u.blT = o.blink; s.fx.push({ k: 'blink', x: u.x, y: clamp(u.y, 40, ST.H - 40), big: 1 }); u.y = u.y < ST.H / 2 ? ST.H + 6 : -6; s.fx.push({ k: 'blink', x: u.x, y: clamp(u.y, 40, ST.H - 40), big: 1 }); } }
      var arc = c.x > u.x - 1150 && c.x < u.x + 160;
      u.fireT -= dt;
      if (arc && u.fireT <= 0) { u.fireT = o.every; volley(s, u, o); }
      u.lT -= dt;
      if (arc && u.lT <= 0) { u.lT = o.launch; for (var f = 0; f < 2; f++) mkEnemy(s, 'fighter', u.x - 40 - f * 20, clamp(u.y, 40, ST.H - 40)); }
      break;
  }
}
function bandsStep(s, dt) {
  var c = s.car;
  for (var i = s.bands.length - 1; i >= 0; i--) {
    var b = s.bands[i];
    if (!b.fired) {
      b.warn -= dt;
      if (b.warn > 0) continue;
      b.fired = true; b.life = b.linger || 0.3;
      s.fx.push({ k: 'band', y: b.y, h: b.h, acid: !!b.linger, src: b.src });
      s.units.forEach(function (u) { if (u.side === 0 && u.alive && Math.abs(u.y - b.y) < b.h + (u === c ? 14 : 6)) hurt(s, u, b.dmg, null, true); });
    } else {
      b.life -= dt;
      if (b.linger && Math.abs(c.y - b.y) < b.h + 14) hurt(s, c, ST.acid * dmgMul(s) * dt, null, false);
      if (b.life <= 0) s.bands.splice(i, 1);
    }
  }
}
function torpStep(s, dt) {
  var A = ABIL.torpedo;
  for (var i = s.torps.length - 1; i >= 0; i--) {
    var p = s.torps[i];
    p.t += dt;
    if (p.tgt && p.tgt.alive) { p.tx = p.tgt.x; p.ty = clamp(p.tgt.y, -20, ST.H + 20); }
    var dx = p.tx - p.x, dy = p.ty - p.y, d = hyp(dx, dy) || 1, st = A.spd * dt;
    if (d <= st + (p.tgt && p.tgt.alive ? p.tgt.r * 0.6 : 4) || p.t > 3.5) { s.torps.splice(i, 1); explode(s, p.x + dx / d * Math.min(d, st), p.y + dy / d * Math.min(d, st), A.rad, A.dmg * s.pw, 'torpedo'); continue; }
    p.x += dx / d * st; p.y += dy / d * st; p.a = Math.atan2(dy, dx);
  }
}
function decoyStep(s, dt) {
  for (var i = s.decoys.length - 1; i >= 0; i--) {
    var d = s.decoys[i];
    d.t -= dt; d.x += d.vx * dt; d.y += d.vy * dt; d.vy *= 0.98;
    if (d.t <= 0) { d.alive = false; s.decoys.splice(i, 1); }
  }
}

Space.step = function (s, dt) {
  if (s.phase !== 'run') return;
  var c = s.car, i, u, rng = s.rng;
  s.t += dt;
  if (s.fx.length > 300) s.fx.splice(0, s.fx.length - 300);      /* nothing draws them in the checks */
  for (var id in s.cd) if (s.cd[id] > 0) s.cd[id] = Math.max(0, s.cd[id] - dt);
  if (s.burnT > 0) s.burnT -= dt;
  if (s.surgeT > 0) s.surgeT -= dt;
  /* the carrier: always ahead, across the lanes toward where it is steered */
  var burn = s.burnT > 0, slow = inCloud(s, c) ? 0.6 : 1;
  c.vx = ST.spd * (burn ? ABIL.burn.mul : 1) * slow;
  c.x += c.vx * dt;
  var dy = c.ty - c.y, ls = ST.lane * (burn ? 1.8 : 1) * dt;
  c.y += Math.abs(dy) <= ls ? dy : (dy > 0 ? ls : -ls);
  if (c.shT > 0) c.shT -= dt; else if (c.sh < c.shMax) c.sh = Math.min(c.shMax, c.sh + ST.shRegen * dt);
  c.pdT -= dt;
  if (c.pdT <= 0) { c.pdT = ST.pdRate; var pt = pdTarget(s); if (pt) shoot(s, c, pt, ST.pdDmg * s.pw, 0.85); }
  /* what comes at it */
  if (c.x < s.L - 400) { s.waveT -= dt; if (s.waveT <= 0) { wave(s); s.waveT = ST.waveEvery * (0.8 + 0.4 * rng()); } }
  while (s.gunI < s.gunAt.length && c.x >= s.gunAt[s.gunI]) {
    s.gunI++;
    u = mkEnemy(s, 'gunship', c.x + 760, rng() < 0.5 ? 40 : ST.H - 40);
    u.ey = u.y; u.stay = ST.gunStay; u.fireT = 2 + rng();
    s.fx.push({ k: 'text', x: c.x + 300, y: u.y < ST.H / 2 ? 90 : ST.H - 90, s: u.name.toUpperCase() + ' AHEAD', c: '#ff8a7a' });
  }
  if (!s.cap && c.x >= s.L - ST.capAt) {
    u = s.cap = mkEnemy(s, 'capital', s.L - ST.capX, rng() < 0.5 ? -6 : ST.H + 6);
    u.fireT = 2.5; u.lT = 3;
    s.fx.push({ k: 'text', x: c.x + 320, y: ST.H / 2 - 60, s: u.name.toUpperCase() + ' GUARDS THE DROP WINDOW', big: 1, c: '#ff8a7a' });
  }
  for (i = 0; i < s.units.length; i++) {
    u = s.units[i];
    if (!u.alive || u === c) continue;
    if (u.side === 0) escortStep(s, u, dt); else enemyStep(s, u, dt);
  }
  bandsStep(s, dt); torpStep(s, dt); decoyStep(s, dt);
  /* the dead, and what the carrier has left far behind */
  s.units = s.units.filter(function (q) { return q === c || (q.alive && !(q.side === 1 && q.k !== 'capital' && q.x < c.x - 700)); });
  if (s.auto) { s.thinkT -= dt; if (s.thinkT <= 0) { s.thinkT = ST.think; autopilot(s); } }
  if (c.hp <= 0) end(s, true);
  else if (c.x >= s.L) end(s, false);
};

/* the player's hands */
Space.steer = function (s, y) { if (s.phase === 'run') s.car.ty = clamp(y, ST.top, ST.bot); };
Space.canUse = function (s, id) { var A = ABIL[id]; if (!A) return 'No such system'; if (s.phase !== 'run') return 'The run is over'; if ((s.cd[id] || 0) > 0) return 'Recharging'; return ''; };
Space.use = function (s, id, x, y) {
  var why = Space.canUse(s, id), A = ABIL[id], c = s.car, k;
  if (why) return why;
  if (A.aim && (x === undefined || y === undefined)) return 'Choose where';
  s.cd[id] = A.cd; s.used[id] = (s.used[id] || 0) + 1;
  switch (id) {
    case 'flak': explode(s, clamp(x, c.x - 300, c.x + 650), clamp(y, 0, ST.H), A.rad, A.dmg * s.pw, 'flak', true); break;
    case 'torpedo': {
      var best = null, bs = -1;
      s.units.forEach(function (u) { if (u.side !== 1 || !u.alive || u.hidden || u.k === 'mine' || hyp(u.x - x, u.y - y) > 220 + u.r) return; var v = (u.k === 'capital' ? 3e4 : u.k === 'gunship' ? 2e4 : 0) + u.hp; if (v > bs) { bs = v; best = u; } });
      s.torps.push({ x: c.x + 50, y: c.y, tx: x, ty: y, tgt: best, t: 0, a: 0 });
      break;
    }
    case 'shield': c.sh = Math.max(c.sh, c.shMax * 1.5); s.surgeT = A.dur; break;
    case 'burn': s.burnT = A.dur; break;
    case 'wing': {      /* they come up from behind the carrier and take station ahead of it */
      var wh = ST.escHp * (1 + ST.hpTier * (s.tier - 1));
      for (k = 0; k < A.n; k++) { var wy = k % 2 ? 1 : -1; mk(s, 0, 'wing', c.x - 240, clamp(c.y + wy * 110, 20, ST.H - 20), { hp: wh, max: wh, r: 7, slot: [80, wy * 48], oa: s.rng() * 6.283, pickT: 0, tgt: null, life: A.dur, lifeMax: A.dur, dmgM: A.dmg }); }
      s.fx.push({ k: 'text', x: c.x, y: c.y - 62, s: 'WINGMEN INBOUND', c: '#ffb347' });
      break;
    }
    case 'decoy':
      for (k = 0; k < 3; k++) s.decoys.push({ x: c.x - 10, y: c.y + (k - 1) * 30, vx: 25 + k * 5, vy: (k - 1) * 40, t: A.dur, decoy: true, alive: true, r: 6 });
      s.units.forEach(function (u) { if (u.side === 1 && u.alive && !(u.latched >= 0) && dist(u, c) < 450) u.pickT = 0; });
      break;
  }
  s.fx.push({ k: 'use', id: id, x: x === undefined ? c.x : x, y: y === undefined ? c.y : y });
  return '';
};

/* where an aimed system goes when its key is pressed twice: flak at what has latched on, else the thickest knot of hostiles
   near the carrier; a torpedo at the biggest ship in view ahead */
Space.aimFor = function (s, id) {
  var c = s.car, best = null, bs = 0, i, u;
  if (id === 'torpedo') {
    s.units.forEach(function (e) { if (e.side !== 1 || !e.alive || e.hidden || e.k === 'mine' || e.x < c.x - 100 || e.x > c.x + 720) return; var v = (e.k === 'capital' ? 3e4 : e.k === 'gunship' ? 2e4 : 0) + e.hp; if (v > bs) { bs = v; best = e; } });
    return best ? { x: best.x, y: clamp(best.y, 0, ST.H) } : null;
  }
  if (id !== 'flak') return null;
  for (i = 0; i < s.units.length; i++) if (s.units[i].alive && s.units[i].latched >= 0) return { x: c.x, y: c.y + 18 };
  var near = s.units.filter(function (e) { return e.side === 1 && e.alive && !e.hidden && (e.k === 'fighter' || e.k === 'latcher' || (e.k === 'mine' && !e.o.cloud)) && e.x > c.x - 300 && e.x < c.x + 650; });
  for (i = 0; i < near.length; i++) {
    u = near[i];
    var n = near.filter(function (e) { return dist(e, u) < ABIL.flak.rad; }).length * 1000 - dist(u, c);
    if (!best || n > bs) { bs = n; best = u; }
  }
  return best ? { x: best.x, y: best.y } : null;
};

/* the autopilot, for Autopilot and for a run the escort flies: keep out of the lanes about to fire and away from mines, and use the
   ship's systems when they plainly pay */
function autopilot(s) {
  var c = s.car, y, i, b, u, cost, best = c.ty, bc = 1e9;
  for (y = ST.top; y <= ST.bot; y += 12) {
    cost = Math.abs(y - c.y) * 0.04 + Math.abs(y - ST.H / 2) * 0.01;
    for (i = 0; i < s.bands.length; i++) {
      b = s.bands[i];
      if (Math.abs(y - b.y) < b.h + 26) cost += b.fired ? (b.linger ? 60 : 0) : 200;
      else if (!b.fired && (b.y - c.y) * (b.y - y) < 0 && Math.abs(b.y - c.y) / ST.lane + 0.15 > b.warn) cost += 120;      /* crossing it would mean being in it when it fires */
    }
    for (i = 0; i < s.units.length; i++) {
      u = s.units[i];
      if (u.k !== 'mine' || !u.alive || u.hidden || u.x < c.x - 20 || u.x > c.x + 320) continue;
      if (Math.abs(u.y - y) < (u.o.cloud || u.o.trig) + 34) cost += 50;
    }
    if (cost < bc) { bc = cost; best = y; }
  }
  c.ty = best;
  if (s.noAbil || s.t < s.apT) return;
  var used = D.ORBIT_ORDER.reduce(function (a, k) { return a + (s.used[k] || 0); }, 0);
  var near = [], lat = null, at = 0, big = null;
  s.units.forEach(function (e) {
    if (e.side !== 1 || !e.alive || e.hidden) return;
    if (e.latched >= 0) lat = e;
    var d = dist(e, c);
    if (e.k === 'fighter' || e.k === 'latcher') { if (d < 160) near.push(e); if (e.tgt === c && d < 380) at++; }
    if ((e.k === 'gunship' || e.k === 'capital') && e.x > c.x - 150 && e.x < c.x + 760 && (!big || (e.k === 'capital') > (big.k === 'capital'))) big = e;
  });
  if (!s.cd.flak && (lat || near.length >= 4 || near.some(function (e) { return e.k === 'latcher' && dist(e, c) < 90; }))) {
    var fx0 = lat ? lat.x : near.reduce(function (a, e) { return a + e.x; }, 0) / near.length, fy = lat ? lat.y : near.reduce(function (a, e) { return a + e.y; }, 0) / near.length;
    Space.use(s, 'flak', fx0, fy);
  }
  if (!s.cd.torpedo && big) Space.use(s, 'torpedo', big.x, big.y);
  var trapped = s.bands.some(function (q) { var off = Math.abs(c.y - q.y); return !q.fired && off < q.h + 14 && q.warn < (q.h + 14 - off + 4) / ST.lane + 0.1; });
  if (trapped) { if (!s.cd.burn) Space.use(s, 'burn'); else if (!s.cd.shield) Space.use(s, 'shield'); }
  if (!s.cd.shield && c.hp < c.max * 0.55 && c.sh < c.shMax * 0.2 && near.length + at >= 3) Space.use(s, 'shield');
  if (!s.cd.decoy && near.length + at >= 5) Space.use(s, 'decoy');
  if (!s.cd.wing && (near.length + at >= 3 || lat || (big && big.k === 'capital'))) Space.use(s, 'wing');
  if (D.ORBIT_ORDER.reduce(function (a, k) { return a + (s.used[k] || 0); }, 0) > used) s.apT = s.t + 1;
}

function end(s, dead) {
  var c = s.car;
  s.phase = 'done'; s.dead = dead;
  if (dead) { c.hp = 0; c.pods.forEach(function (p) { p.hp = Math.min(p.hp, p.max * ST.emergency); }); }
  s.res = Space.result(s);
  s.fx.push({ k: dead ? 'lost' : 'through' });
}
Space.grade = function (hull) { for (var i = 0; i < D.ORBIT_GRADES.length; i++) if (hull >= D.ORBIT_GRADES[i].at) return D.ORBIT_GRADES[i]; return D.ORBIT_GRADES[D.ORBIT_GRADES.length - 1]; };
/* what the run means for the drop: the sim reads scatter, delay, cp, wake and wound (one health share for each pod's troopers) */
Space.result = function (s) {
  var c = s.car, h = Math.max(0, c.hp) / c.max, G = s.dead ? D.ORBIT_GRADES[D.ORBIT_GRADES.length - 1] : Space.grade(h);
  return {
    k: G.k, name: G.name, text: G.text, hull: Math.round(h * 100), scatter: G.scatter, delay: G.delay, gcp: G.cp, ccp: s.capKilled ? ST.capCp : 0,
    cp: G.cp + (s.capKilled ? ST.capCp : 0), wake: G.wake, dead: s.dead, capital: s.capKilled, capName: (statOf(s, 'capital').name), kills: s.kills, escLost: s.escLost, time: Math.round(s.t),
    pods: c.pods.map(function (p) { return Math.round(100 * p.hp / p.max); }),
    wound: c.pods.map(function (p) { return p.hp >= p.max - 0.5 ? 1 : Math.round(100 * Math.max(ST.woundMin, ST.woundBase + (1 - ST.woundBase) * p.hp / p.max)) / 100; }),
    faction: s.faction, used: Object.assign({}, s.used)
  };
};
/* the run's effects on the drop, one line each */
Space.lines = function (r) {
  var L = [];
  L.push(r.scatter ? 'The pods land up to ' + r.scatter + ' m off the mark' + (r.delay ? ' and ' + r.delay + ' s late' : '') : 'The pods land on the mark');
  if (r.gcp) L.push((r.gcp > 0 ? '+' : '') + r.gcp + ' command point' + (Math.abs(r.gcp) === 1 ? '' : 's') + ' at the drop');
  if (r.wake) L.push(r.wake > 0 ? 'The camps wake ' + r.wake + ' s later: nobody saw you coming' : 'The camps wake ' + (-r.wake) + ' s sooner: they saw you coming');
  (r.wound || []).forEach(function (w, i) { if (w < 1) L.push('Pod ' + (i + 1) + ' was hit: its troopers land at ' + Math.round(w * 100) + '% health'); });
  if (r.capital) L.push(r.capName + ' destroyed: +' + ST.capCp + ' command points, and ' + Math.round(ST.capPay * 100) + '% more pay on a win');
  return L;
};
/* the escort flies the rest of the run */
Space.finish = function (s) {
  s.auto = true;
  while (s.phase === 'run' && s.t < 400) Space.step(s, ST.step);
  if (s.phase === 'run') end(s, false);
  return s;
};
Space.autoplay = function (spec, idle) {
  var s = Space.create(spec);
  s.auto = idle !== true; s.idle = idle === true; if (idle === 'dodge') s.noAbil = true;
  while (s.phase === 'run' && s.t < 400) Space.step(s, ST.step);
  if (s.phase === 'run') end(s, false);
  return s;
};

/* ------------------------------------------------------------------ drawing (a page only) */
var V = SF.SpaceView = {};
var cv = null, g = null, dpr = 1, cw = 0, ch = 0, sc = 1, vw = 1000, camX = 0, camY = 0;
var stars = [], neb = [], parts = [], rings = [], floats = [], tracers = [], flash = 0, shake = 0, time = 0, shotT = 0;
/* the carrier's weapon mounts (its own frame, bow to +x): four point-defense turrets and the flak turret on the spine; rest is where
   each points with nothing to track. ck draws the carrier and escorts larger on a small screen so the mounts stay clear. */
var MOUNTS = [
  { k: 'pd', x: 47, y: -9, rest: -0.45 }, { k: 'pd', x: 47, y: 9, rest: 0.45 },
  { k: 'pd', x: -50, y: -10.5, rest: -2.5 }, { k: 'pd', x: -50, y: 10.5, rest: 2.5 },
  { k: 'flak', x: 17, y: 0, rest: 0 }
];
var mnt = [], esc = {}, hv = {}, ck = 1, ddt = 0.016, tubeFl = 0, decFl = 0;
var ENVC = { jungle: '#3f7a46', marsh: '#55683f', dunes: '#cfae76', ruins: '#7d8086', ash: '#5d5048', tundra: '#dde7f0', shard: '#5a4688', spore: '#6a4a78', wreck: '#8f846e', 'static': '#7f8f52', 'void': '#3a2d58' };
var SKY = { brood: ['#1d0b1f', '#07040a', '#5a1f55'], severed: ['#1f1409', '#080503', '#5a3a1a'], choir: ['#22100a', '#090403', '#6a2a14'], veiled: ['#08202c', '#03080d', '#2a5a7a'], bloom: ['#0e1d0b', '#040803', '#2f5a1f'], ashen: ['#1f0d07', '#080402', '#6a2a10'] };
var LOOK = {
  brood: { body: '#7a2f66', edge: '#e7c04a', glow: '#c8e04a' },
  severed: { body: '#6b6a3f', edge: '#d9463a', glow: '#ffb347' },
  choir: { body: '#8a5a3a', edge: '#ff4a3a', glow: '#ffd27a' },
  veiled: { body: '#2a6a7a', edge: '#b07af0', glow: '#8fe9ff' },
  bloom: { body: '#3e7a2c', edge: '#f2a0d0', glow: '#d4e04a' },
  ashen: { body: '#3a2e2a', edge: '#ffb03a', glow: '#ff6a2a' }
};

V.attach = function (canvas) { cv = canvas; g = cv.getContext('2d'); V.layout(); };
V.layout = function () {
  if (!cv) return;
  dpr = Math.min(2, root.devicePixelRatio || 1);
  cw = cv.clientWidth || 800; ch = cv.clientHeight || 450;
  cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
  sc = Math.min(ch / ST.H, cw / 760);
  vw = cw / sc; camY = -(ch / sc - ST.H) / 2;
  ck = clamp(0.8 / sc, 1, 1.3);
};
V.begin = function (s) {
  var r = Sim.mkRng(((s.spec.seed || 1) ^ 0x7f4a7c15) >>> 0), i, sk = SKY[s.faction] || SKY.brood;
  parts.length = rings.length = floats.length = tracers.length = 0; flash = 0; shake = 0;
  resetMounts(); esc = {}; hv = {}; tubeFl = decFl = 0;
  stars = []; for (i = 0; i < 200; i++) stars.push({ x: r(), y: r(), z: [0.06, 0.2, 0.5][i % 3], s: 0.6 + r() * 1.5, a: 0.3 + r() * 0.7 });
  neb = []; for (i = 0; i < 7; i++) neb.push({ x: r() * 2600, y: r(), r: 160 + r() * 260, c: i % 2 ? sk[2] : '#1a2a4a' });
  V.layout();
};
V.toWorld = function (sx, sy) { return { x: sx / sc + camX, y: sy / sc + camY }; };

function snd(k) { var R = SF.Render; if (R && R.sound) { if (k === 'shot') { if (time - shotT < 0.09) return; shotT = time; } R.sound(k); } }
function spark(x, y, n, cols, spd, life, size) {
  for (var i = 0; i < n && parts.length < 700; i++) {
    var a = Math.random() * 6.283, v = spd * (0.25 + Math.random() * 0.75);
    parts.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, t: 0, life: life * (0.5 + Math.random() * 0.6), size: size * (0.6 + Math.random() * 0.8), c: cols[Math.floor(Math.random() * cols.length)] });
  }
}
function consume(s) {
  var L = LOOK[s.faction] || LOOK.brood;
  for (var i = 0; i < s.fx.length; i++) {
    var f = s.fx[i];
    switch (f.k) {
      case 'shot': {
        var tq = onPod(s, f.tid, f.x2, f.y2), mz = f.pd ? pdFire(s.car, tq.x, tq.y) : !f.side ? escFire(s, f.id, tq.x, tq.y) : hostFire(s, f.id, tq.x, tq.y);
        tracers.push({ x1: mz ? mz.x : f.x1, y1: mz ? mz.y : f.y1, x2: tq.x, y2: tq.y, c: f.side ? L.glow : f.pd ? '#bff4ff' : '#9fd4ff', t: 0 }); snd('shot'); break;
      }
      case 'die':
        spark(f.x, f.y, f.big ? 46 : 12, f.side ? ['#fff3c4', '#ffb347', '#ff6a1a', L.glow] : ['#ffffff', '#8fe9ff', '#5a8cff'], f.big ? 340 : 160, f.big ? 1 : 0.5, f.big ? 4.5 : 2.4);
        rings.push({ x: f.x, y: f.y, r: f.r * (f.big ? 3.5 : 2.4), c: f.side ? '#ffb347' : '#8fe9ff', t: 0, life: 0.45 });
        if (f.big) { shake = Math.max(shake, f.cap ? 18 : 9); flash = Math.max(flash, f.cap ? 0.6 : 0.25); }
        snd(f.big ? 'boom' : 'pop');
        break;
      case 'boom':
        rings.push({ x: f.x, y: f.y, r: f.r, c: f.c === 'flak' ? '#ffd27a' : f.c === 'torpedo' ? '#bff4ff' : '#ffb347', t: 0, life: 0.4, fill: 1 });
        spark(f.x, f.y, f.c === 'flak' ? 30 : 18, f.c === 'flak' ? ['#fff3c4', '#ffd27a', '#ff8a2a'] : f.c === 'torpedo' ? ['#ffffff', '#bff4ff', '#6ad0ff'] : ['#fff3c4', '#ffb347', '#ff6a1a'], f.r * 3, 0.5, 2.8);
        shake = Math.max(shake, f.c === 'torpedo' ? 8 : 4);
        snd('boom');
        break;
      case 'band': if (f.src && hv[f.src]) hv[f.src].fl = 0.35; flash = Math.max(flash, 0.22); shake = Math.max(shake, 7); snd('zap'); break;
      case 'hit': spark(f.x, f.y, 8, ['#ffffff', '#ffb347', '#8a95a5'], 140, 0.5, 2.4); break;
      case 'text': floats.push({ x: f.x, y: f.y, s: f.s, c: f.c || '#ffd24a', t: 0, big: f.big }); break;
      case 'blink': rings.push({ x: f.x, y: f.y, r: f.big ? 120 : 22, c: '#b07af0', t: 0, life: 0.35 }); break;
      case 'jump': rings.push({ x: f.x, y: f.y, r: 26, c: '#ffb347', t: 0, life: 0.35 }); tracers.push({ x1: f.x, y1: f.y, x2: f.x + 260, y2: f.y, c: '#ffd27a', t: 0, w: 2 }); break;
      case 'charge': rings.push({ x: f.x, y: clamp(f.y, 20, ST.H - 20), r: (f.r || 20) * 1.8, c: '#ff5a4a', t: 0, life: 0.8, rev: 1 }); snd('alert'); break;
      case 'use':
        if (f.id === 'flak') { var fz = mountFire(s.car, 4, f.x, f.y, 0.16); tracers.push({ x1: fz.x, y1: fz.y, x2: f.x, y2: f.y, c: '#ffd27a', t: 0, w: 3 }); }
        else if (f.id === 'torpedo') tubeFl = 0.25;
        else if (f.id === 'decoy') decFl = 0.3;
        if (f.id === 'shield') rings.push({ x: f.x, y: f.y, r: 90, c: '#7fe1ff', t: 0, life: 0.5 }); else if (f.id === 'burn') spark(f.x - 60, f.y, 20, ['#fff3c4', '#ffb347'], 220, 0.5, 3); else if (f.id === 'decoy') spark(f.x, f.y, 16, ['#ffffff', '#ffd27a'], 120, 0.6, 2.5); break;
      case 'through': floats.push({ x: s.car.x + 60, y: s.car.y - 60, s: 'DROP WINDOW REACHED', c: '#7fe1ff', t: 0, big: 1 }); break;
      case 'lost': flash = 0.8; shake = 20; spark(s.car.x, s.car.y, 60, ['#fff3c4', '#ffb347', '#ff6a1a'], 360, 1.2, 5); break;
    }
  }
  s.fx.length = 0;
}

V.draw = function (s, ui, dt) {
  if (!g) return;
  time += dt; ddt = dt;
  var c = s.car, i, u, sx = 0, sy = 0;
  camX = c.x - vw * 0.3;
  consume(s);
  if (shake > 0.2) { sx = (Math.random() - 0.5) * shake; sy = (Math.random() - 0.5) * shake; }
  shake *= Math.pow(0.02, dt);
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  backdrop(s);
  g.setTransform(dpr * sc, 0, 0, dpr * sc, dpr * (-camX * sc + sx), dpr * (-camY * sc + sy));
  /* the corridor's edges and the drop window */
  g.strokeStyle = 'rgba(127,225,255,0.07)'; g.lineWidth = 1; g.setLineDash([6, 14]);
  g.beginPath(); g.moveTo(camX, ST.top - 20); g.lineTo(camX + vw, ST.top - 20); g.moveTo(camX, ST.bot + 20); g.lineTo(camX + vw, ST.bot + 20); g.stroke();
  if (s.L < camX + vw + 40) {
    g.strokeStyle = 'rgba(127,225,255,0.7)'; g.lineWidth = 2; g.beginPath(); g.moveTo(s.L, 0); g.lineTo(s.L, ST.H); g.stroke();
    label(g, 'DROP WINDOW', s.L, 24, '#7fe1ff', 13);
  }
  g.setLineDash([]);
  drawBands(s);
  for (i = 0; i < s.units.length; i++) { u = s.units[i]; if (u.alive && u.k === 'mine') drawMine(s, u); }
  for (i = 0; i < s.decoys.length; i++) { var d = s.decoys[i]; g.fillStyle = 'rgba(255,220,150,' + (0.4 + 0.3 * Math.sin(time * 30 + i)) + ')'; disc(g, d.x, d.y, 9); g.fillStyle = '#ffffff'; disc(g, d.x, d.y, 3); }
  if (s.cap && s.cap.alive) drawShip(s, s.cap);
  for (i = 0; i < s.units.length; i++) { u = s.units[i]; if (u.alive && u.side === 1 && u.k !== 'mine' && u.k !== 'capital' && !(u.latched >= 0)) drawShip(s, u); }
  for (i = 0; i < s.units.length; i++) { u = s.units[i]; if (u.alive && (u.k === 'escort' || u.k === 'wing')) drawEscort(s, u); }
  drawCarrier(s, c);
  for (i = 0; i < s.units.length; i++) { u = s.units[i]; if (u.alive && u.latched >= 0) drawShip(s, u); }
  for (i = 0; i < s.torps.length; i++) { var p = s.torps[i]; g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.fillStyle = '#dfe8f2'; g.fillRect(-7, -2, 14, 4); g.fillStyle = '#7fe1ff'; disc(g, -9, 0, 3 + Math.random() * 2); g.restore(); }
  /* tracers, sparks, rings */
  g.lineCap = 'round';
  for (i = tracers.length - 1; i >= 0; i--) { var tr = tracers[i]; tr.t += dt; if (tr.t > 0.08) { tracers.splice(i, 1); continue; } g.strokeStyle = tr.c; g.globalAlpha = 1 - tr.t / 0.08; g.lineWidth = tr.w || 1.4; g.beginPath(); g.moveTo(tr.x1, tr.y1); g.lineTo(tr.x2, tr.y2); g.stroke(); }
  g.globalAlpha = 1;
  for (i = parts.length - 1; i >= 0; i--) { var q = parts[i]; q.t += dt; if (q.t > q.life) { parts.splice(i, 1); continue; } q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= 0.96; q.vy *= 0.96; g.globalAlpha = 1 - q.t / q.life; g.fillStyle = q.c; g.fillRect(q.x - q.size / 2, q.y - q.size / 2, q.size, q.size); }
  g.globalAlpha = 1;
  for (i = rings.length - 1; i >= 0; i--) {
    var rg = rings[i]; rg.t += dt;
    if (rg.t > rg.life) { rings.splice(i, 1); continue; }
    var rf = rg.t / rg.life, rr = rg.rev ? rg.r * (1 - rf * 0.7) : rg.r * (0.25 + 0.75 * Math.sqrt(rf));
    g.globalAlpha = 1 - rf; g.strokeStyle = rg.c; g.lineWidth = 2.5; ring(g, rg.x, rg.y, rr);
    if (rg.fill) { g.globalAlpha = (1 - rf) * 0.25; g.fillStyle = rg.c; disc(g, rg.x, rg.y, rr); }
  }
  g.globalAlpha = 1;
  /* where an aimed system will go */
  if (ui && ui.arm && ui.mx !== undefined) {
    var A = ABIL[ui.arm];
    g.strokeStyle = ui.arm === 'flak' ? '#ffd27a' : '#bff4ff'; g.lineWidth = 2; g.setLineDash([5, 5]); ring(g, ui.mx, ui.my, A.rad || 40); g.setLineDash([]);
    g.beginPath(); g.moveTo(ui.mx - 10, ui.my); g.lineTo(ui.mx + 10, ui.my); g.moveTo(ui.mx, ui.my - 10); g.lineTo(ui.mx, ui.my + 10); g.stroke();
  }
  /* floating words */
  g.textAlign = 'center';
  for (i = floats.length - 1; i >= 0; i--) {
    var fl = floats[i]; fl.t += dt;
    if (fl.t > (fl.big ? 2.4 : 1.4)) { floats.splice(i, 1); continue; }
    g.globalAlpha = Math.min(1, 1.6 - 1.6 * fl.t / (fl.big ? 2.4 : 1.4));
    g.font = (fl.big ? '700 18px ' : '600 12px ') + 'system-ui, sans-serif';
    var fx0 = clamp(fl.x, camX + 160, camX + vw - 160);
    g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillText(fl.s, fx0 + 1, fl.y - fl.t * 20 + 1);
    g.fillStyle = fl.c; g.fillText(fl.s, fx0, fl.y - fl.t * 20);
  }
  g.globalAlpha = 1;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (flash > 0.01) { g.fillStyle = 'rgba(255,240,220,' + Math.min(0.6, flash) + ')'; g.fillRect(0, 0, cw, ch); flash *= Math.pow(0.02, dt); }
  if (s.burnT > 0) { g.strokeStyle = 'rgba(255,200,140,0.18)'; g.lineWidth = 1; for (i = 0; i < 14; i++) { var ly = (i * 53 + time * 900) % ch; g.beginPath(); g.moveTo(((i * 97) % cw), ly); g.lineTo(((i * 97) % cw) - 120, ly); g.stroke(); } }
};

function disc(g2, x, y, r) { g2.beginPath(); g2.arc(x, y, r, 0, 6.2832); g2.fill(); }
function ring(g2, x, y, r) { g2.beginPath(); g2.arc(x, y, r, 0, 6.2832); g2.stroke(); }
function poly(g2, p) { g2.beginPath(); g2.moveTo(p[0], p[1]); for (var i = 2; i < p.length; i += 2) g2.lineTo(p[i], p[i + 1]); g2.closePath(); }
function label(g2, t, x, y, col, size) { g2.font = '700 ' + size + 'px system-ui, sans-serif'; g2.textAlign = 'center'; g2.fillStyle = 'rgba(0,0,0,0.75)'; g2.fillText(t, x + 1, y + 1); g2.fillStyle = col; g2.fillText(t, x, y); }

/* deep space in the faction's colours, the world below growing as the carrier closes, stars at three depths */
function backdrop(s) {
  var sk = SKY[s.faction] || SKY.brood, gr = g.createLinearGradient(0, 0, 0, ch), i, p = clamp((s.car.x - ST.x0) / (s.L - ST.x0), 0, 1);
  gr.addColorStop(0, sk[0]); gr.addColorStop(1, sk[1]);
  g.fillStyle = gr; g.fillRect(0, 0, cw, ch);
  for (i = 0; i < neb.length; i++) {
    var n = neb[i], nx = ((n.x - camX * 0.05 * sc) % 2600 + 2600) % 2600 - 300, ny = n.y * ch, rad = n.r * Math.max(0.6, sc);
    var ng = g.createRadialGradient(nx, ny, 0, nx, ny, rad);
    ng.addColorStop(0, hexA(n.c, 0.22)); ng.addColorStop(1, hexA(n.c, 0));
    g.fillStyle = ng; g.fillRect(nx - rad, ny - rad, rad * 2, rad * 2);
  }
  var span = cw + 40;
  for (i = 0; i < stars.length; i++) {
    var st = stars[i], px = ((st.x * span - camX * st.z * sc) % span + span) % span - 20, py = st.y * ch;
    g.globalAlpha = st.a * (0.75 + 0.25 * Math.sin(time * 2 + i));
    g.fillStyle = st.z > 0.4 ? '#ffffff' : '#9fb4cc';
    g.fillRect(px, py, st.s * (st.z > 0.4 ? 1.4 : 1), st.s * (st.z > 0.4 ? 1.4 : 1));
  }
  g.globalAlpha = 1;
  /* the world below */
  var R = ch * (0.16 + 0.62 * p * p), pcx = cw + R * 0.7 - cw * 0.1 * p, pcy = ch * 0.55, col = ENVC[s.spec.env] || '#5a6a7a';
  g.globalAlpha = 0.6;
  var pg = g.createRadialGradient(pcx - R * 0.45, pcy - R * 0.3, R * 0.1, pcx, pcy, R);
  pg.addColorStop(0, shade(col, 1.25)); pg.addColorStop(0.7, col); pg.addColorStop(1, shade(col, 0.35));
  g.fillStyle = pg; disc(g, pcx, pcy, R);
  g.strokeStyle = hexA('#bfe6ff', 0.35); g.lineWidth = Math.max(2, R * 0.03); ring(g, pcx, pcy, R + g.lineWidth / 2);
  g.globalAlpha = 1;
}
function hexA(h, a) { var n = parseInt(h.slice(1), 16); return 'rgba(' + (n >> 16 & 255) + ',' + (n >> 8 & 255) + ',' + (n & 255) + ',' + a + ')'; }
function shade(h, m) { var n = parseInt(h.slice(1), 16), r = Math.min(255, Math.round((n >> 16 & 255) * m)), gg = Math.min(255, Math.round((n >> 8 & 255) * m)), b = Math.min(255, Math.round((n & 255) * m)); return 'rgb(' + r + ',' + gg + ',' + b + ')'; }

/* a lane about to fire: a band that fills toward the shot; then the shot; acid hangs on in a Brood lane */
function drawBands(s) {
  for (var i = 0; i < s.bands.length; i++) {
    var b = s.bands[i], y0 = b.y - b.h, hh = b.h * 2;
    if (!b.fired) {
      var f = 1 - b.warn / b.w0, pulse = 0.5 + 0.5 * Math.sin(time * (10 + 20 * f));
      g.fillStyle = 'rgba(255,60,50,' + (0.07 + 0.08 * pulse) + ')'; g.fillRect(camX, y0, vw, hh);
      g.fillStyle = 'rgba(255,90,70,0.16)'; g.fillRect(camX + vw * (1 - f), y0, vw * f, hh);
      g.strokeStyle = 'rgba(255,90,70,' + (0.5 + 0.4 * pulse) + ')'; g.lineWidth = 1.5; g.setLineDash([10, 8]);
      g.beginPath(); g.moveTo(camX, y0); g.lineTo(camX + vw, y0); g.moveTo(camX, y0 + hh); g.lineTo(camX + vw, y0 + hh); g.stroke(); g.setLineDash([]);
      label(g, 'LANE FIRE ' + Math.max(0, b.warn).toFixed(1) + ' s', camX + 90, b.y + 5, '#ff8a7a', 12);
    } else if (b.linger && b.life > 0.3) {
      g.fillStyle = 'rgba(' + ({ bloom: '220,200,90', ashen: '255,110,40' }[s.faction] || '160,220,60') + ',' + (0.12 + 0.06 * Math.sin(time * 6)) + ')'; g.fillRect(camX, y0, vw, hh);
    } else {
      var a = Math.max(0, b.life / 0.3);
      g.fillStyle = 'rgba(255,230,200,' + 0.55 * a + ')'; g.fillRect(camX, y0, vw, hh);
      g.fillStyle = 'rgba(255,255,255,' + a + ')'; g.fillRect(camX, b.y - 3, vw, 6);
    }
  }
}
function drawMine(s, u) {
  var L = LOOK[s.faction] || LOOK.brood, o = u.o;
  if (o.cloud) {
    var cg = g.createRadialGradient(u.x, u.y, 0, u.x, u.y, o.cloud);
    var pol = s.faction === 'bloom';
    cg.addColorStop(0, pol ? 'rgba(240,220,110,0.42)' : 'rgba(170,200,70,0.42)'); cg.addColorStop(0.7, pol ? 'rgba(242,160,208,0.25)' : 'rgba(140,110,150,0.25)'); cg.addColorStop(1, pol ? 'rgba(242,160,208,0)' : 'rgba(120,70,130,0)');
    g.fillStyle = cg; disc(g, u.x, u.y, o.cloud);
    g.strokeStyle = pol ? 'rgba(242,200,110,0.5)' : 'rgba(200,224,74,0.5)'; g.lineWidth = 1.5; g.setLineDash([4, 7]); ring(g, u.x, u.y, o.cloud * 0.92); g.setLineDash([]);
    g.fillStyle = L.glow;
    for (var sp = 0; sp < 9; sp++) { var sa = sp * 0.7 + time * (0.3 + sp * 0.05) + u.id, sr = o.cloud * (0.2 + 0.08 * sp); disc(g, u.x + Math.cos(sa) * sr, u.y + Math.sin(sa) * sr * 0.8, 2); }
    return;
  }
  g.globalAlpha = u.hidden ? 0.12 + 0.06 * Math.sin(time * 5 + u.id) : 1;
  g.save(); g.translate(u.x, u.y); g.scale(ck, ck); g.rotate(time * 0.6 + u.id);
  var mol = 1.25 / sc / ck;
  g.fillStyle = '#2a2f38'; g.strokeStyle = L.edge; g.lineWidth = mol; g.lineJoin = 'round';
  g.beginPath();
  for (var k = 0; k < 16; k++) { var a = k / 16 * 6.283, r1 = k % 2 ? u.r * 0.95 : u.r * 1.5; if (k) g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); else g.moveTo(Math.cos(a) * r1, Math.sin(a) * r1); }
  g.closePath(); g.fill(); g.stroke();
  g.fillStyle = '#454d5a'; disc(g, 0, 0, u.r * 0.62); g.strokeStyle = hexA(L.edge, 0.7); ring(g, 0, 0, u.r * 0.62);
  g.fillStyle = Math.sin(time * 8 + u.id) > 0 ? '#ff5a4a' : '#5a1a14'; disc(g, 0, 0, u.r * 0.3);
  g.restore();
  if (o.trig && !u.hidden) { g.strokeStyle = 'rgba(255,90,70,0.12)'; ring(g, u.x, u.y, o.trig); }
  g.globalAlpha = 1;
}
/* ---- every hostile ship, in its faction's look (Brood flesh, Severed scrap, Choir rings, Veiled crystal), with its weapons in plain view:
   a fighter's gun turns to what it shoots at and its shots leave from it; a gunship's or capital ship's lane guns glow brighter as their
   lanes count down and flash when they fire; a capital ship's launch bay lights before fighters come out; boarders show their clamps */
var FGUN = { brood: { x: 0.72, len: 0.95, w: 0.4 }, severed: { x: 0.05, len: 1.45, w: 0.42 }, choir: { x: 0, len: 1.35, w: 0.5 }, veiled: { x: 0.1, len: 1.4, w: 0.42 }, bloom: { x: 0.55, len: 1.05, w: 0.38 }, ashen: { x: 0.1, len: 1.4, w: 0.44 } };
/* a capital ship's mounts, in its own frame facing the carrier, the corridor side being +y: two lane guns, three lighter turrets */
var CMOUNT = [{ x: 0.55, y: 0.42, len: 0.55, w: 0.2, main: 1 }, { x: -0.05, y: 0.5, len: 0.55, w: 0.2, main: 1 }, { x: 1.0, y: 0.22, len: 0.26, w: 0.1 }, { x: -0.5, y: 0.45, len: 0.26, w: 0.1 }, { x: 0.25, y: 0.6, len: 0.22, w: 0.09 }];
/* how each faction's hull pulls those mounts in, so they sit on the hull: the Choir's rings are round, the Veiled crystal is thin */
var CFIT = { brood: [1, 1], severed: [1, 1], choir: [0.78, 0.78], veiled: [1, 0.55], bloom: [0.9, 0.9], ashen: [1, 1] };
function hstate(u) { return hv[u.id] || (hv[u.id] = { a: u.a || Math.PI, fl: 0, ma: [], lT: 99, bay: 0 }); }
/* how far a ship's lanes have counted down, 0 to 1 */
function charge(s, u) { var m = 0; for (var i = 0; i < s.bands.length; i++) { var b = s.bands[i]; if (b.src === u.id && !b.fired) m = Math.max(m, 1 - b.warn / b.w0); } return m; }
/* a shot at a boarder clamped to a pod lands where the boarder is drawn */
function onPod(s, id, x, y) {
  if (ck === 1 || id == null) return { x: x, y: y };
  for (var i = 0; i < s.units.length; i++) { var u = s.units[i]; if (u.id === id) return u.latched >= 0 ? { x: s.car.x + (x - s.car.x) * ck, y: s.car.y + (y - s.car.y) * ck } : { x: x, y: y }; }
  return { x: x, y: y };
}
function hostFire(s, id, tx, ty) {
  var u = null, i;
  for (i = 0; i < s.units.length; i++) if (s.units[i].id === id && s.units[i].side === 1) { u = s.units[i]; break; }
  if (!u || u.k !== 'fighter') return null;
  var gm = FGUN[s.faction] || FGUN.brood, ua = u.a || 0, st = hstate(u), px = u.x + Math.cos(ua) * gm.x * u.r * ck, py = u.y + Math.sin(ua) * gm.x * u.r * ck, a = Math.atan2(ty - py, tx - px);
  st.a = a; st.fl = 0.06;
  return { x: px + Math.cos(a) * gm.len * u.r * ck, y: py + Math.sin(a) * gm.len * u.r * ck };
}
/* one weapon in a faction's style, drawn from the origin along +x: len long, w wide, glow 0 to 1 as it charges, fl for the muzzle flash */
function weapon(f, L, len, w, glow, fl, ol) {
  var i, ga = g.globalAlpha;
  g.lineWidth = ol;
  if (f === 'brood') {
    g.fillStyle = '#4a1a40'; g.strokeStyle = L.edge;
    poly(g, [0, -w * 0.5, len, -w * 0.28, len, w * 0.28, 0, w * 0.5]); g.fill(); g.stroke();
    g.strokeStyle = hexA(L.edge, 0.55); g.beginPath(); for (i = 1; i < 3; i++) { g.moveTo(len * i / 3, -w * 0.42); g.lineTo(len * i / 3, w * 0.42); } g.stroke();
    g.fillStyle = L.body; g.strokeStyle = L.edge; disc(g, 0, 0, w * 0.62); ring(g, 0, 0, w * 0.62);
    g.fillStyle = hexA(L.glow, 0.45 + 0.55 * glow); disc(g, len, 0, w * (0.3 + 0.3 * glow));
  } else if (f === 'severed') {
    g.fillStyle = '#9a947a'; g.strokeStyle = '#17150c';
    g.fillRect(0, -w * 0.2, len, w * 0.4); g.strokeRect(0, -w * 0.2, len, w * 0.4);
    g.fillStyle = '#5e5a40'; g.fillRect(len - w * 0.55, -w * 0.32, w * 0.55, w * 0.64); g.strokeRect(len - w * 0.55, -w * 0.32, w * 0.55, w * 0.64);
    g.fillStyle = '#4a4a2e'; g.strokeStyle = L.edge; g.fillRect(-w * 0.62, -w * 0.62, w * 1.24, w * 1.24); g.strokeRect(-w * 0.62, -w * 0.62, w * 1.24, w * 1.24);
    g.fillStyle = '#c9c2a0'; disc(g, -w * 0.4, -w * 0.4, w * 0.1); disc(g, -w * 0.4, w * 0.4, w * 0.1); disc(g, w * 0.4, -w * 0.4, w * 0.1); disc(g, w * 0.4, w * 0.4, w * 0.1);
    if (glow > 0) { g.fillStyle = hexA(L.glow, glow); disc(g, len, 0, w * 0.4 * (0.5 + glow)); }
  } else if (f === 'choir') {
    g.fillStyle = '#c99a6a'; g.strokeStyle = '#2a140a';
    for (i = -1; i <= 1; i += 2) { g.fillRect(w * 0.2, i * w * 0.42 - w * 0.13, len - w * 0.2, w * 0.26); g.strokeRect(w * 0.2, i * w * 0.42 - w * 0.13, len - w * 0.2, w * 0.26); }
    g.strokeStyle = hexA(L.glow, 0.35 + 0.65 * glow); g.lineWidth = ol * (1 + 2.5 * glow); g.beginPath(); g.moveTo(w * 0.3, 0); g.lineTo(len * (0.55 + 0.45 * glow), 0); g.stroke(); g.lineWidth = ol;
    g.fillStyle = L.body; g.strokeStyle = L.edge; disc(g, 0, 0, w * 0.5); ring(g, 0, 0, w * 0.5);
  } else if (f === 'bloom') {      /* a tapered green stem with thorns and a pink bud at the tip that opens as it charges */
    g.fillStyle = '#2e5e22'; g.strokeStyle = L.edge;
    poly(g, [0, -w * 0.4, len, -w * 0.22, len, w * 0.22, 0, w * 0.4]); g.fill(); g.stroke();
    g.fillStyle = '#c8d870'; for (i = 1; i <= 2; i++) { var tq = len * i / 3; poly(g, [tq, -w * 0.3, tq - w * 0.32, -w * 0.68, tq - w * 0.12, -w * 0.3]); g.fill(); poly(g, [tq, w * 0.3, tq - w * 0.32, w * 0.68, tq - w * 0.12, w * 0.3]); g.fill(); }
    g.fillStyle = L.body; disc(g, 0, 0, w * 0.6); ring(g, 0, 0, w * 0.6);
    g.fillStyle = hexA(L.edge, 0.6 + 0.4 * glow); disc(g, len, 0, w * (0.3 + 0.25 * glow)); g.fillStyle = hexA(L.glow, 0.4 + 0.6 * glow); disc(g, len, 0, w * 0.14 * (1 + glow));
  } else if (f === 'ashen') {      /* a heavy iron barrel banded with embers that brighten as it charges */
    g.fillStyle = '#4a3a34'; g.strokeStyle = '#120c0a';
    g.fillRect(0, -w * 0.24, len, w * 0.48); g.strokeRect(0, -w * 0.24, len, w * 0.48);
    g.fillStyle = '#2a201c'; g.fillRect(len - w * 0.5, -w * 0.34, w * 0.5, w * 0.68); g.strokeRect(len - w * 0.5, -w * 0.34, w * 0.5, w * 0.68);
    g.fillStyle = hexA(L.glow, 0.35 + 0.65 * glow); for (i = 1; i <= 2; i++) g.fillRect(len * i / 3, -w * 0.24, w * 0.12, w * 0.48);
    g.fillStyle = L.body; g.strokeStyle = L.edge; disc(g, 0, 0, w * 0.62); ring(g, 0, 0, w * 0.62);
    if (glow > 0) { g.fillStyle = hexA(L.glow, glow); disc(g, len, 0, w * 0.4 * (0.5 + glow)); }
  } else {
    g.fillStyle = '#5fb0c4'; g.strokeStyle = L.edge;
    poly(g, [len, 0, len * 0.4, -w * 0.42, 0, 0, len * 0.4, w * 0.42]); g.fill(); g.stroke();
    g.strokeStyle = hexA(L.glow, 0.5 + 0.5 * glow); g.beginPath(); g.moveTo(len * 0.12, 0); g.lineTo(len, 0); g.stroke();
    if (glow > 0) { g.fillStyle = hexA(L.glow, glow); disc(g, len, 0, w * 0.35 * (0.5 + glow)); }
  }
  if (fl > 0) { g.globalAlpha = ga * Math.min(1, fl / 0.06); g.fillStyle = L.glow; disc(g, len + w * 0.6, 0, w * 0.75); g.fillStyle = '#ffffff'; disc(g, len + w * 0.6, 0, w * 0.38); g.globalAlpha = ga; }
}
function drawShip(s, u) {
  var L = LOOK[s.faction] || LOOK.brood, r = u.r, k = u.k, f = s.faction, cap = k === 'capital', big = k === 'gunship' || cap;
  var st = hstate(u), kk = cap ? 1 : ck, ol = 1.25 / sc / kk, ux = u.x, uy = u.y, ua = u.a || 0, ch = big ? charge(s, u) : 0, i;
  if (u.latched >= 0) { ux = s.car.x + (u.x - s.car.x) * ck; uy = s.car.y + (u.y - s.car.y) * ck; }
  st.fl -= ddt;
  if (k === 'fighter') { var tg = u.tgt, want = tg && (tg.alive || tg.decoy) ? Math.atan2(tg.y - u.y, tg.x - u.x) : ua; st.a += angD(want - st.a) * Math.min(1, ddt * 10); }
  g.save(); g.translate(ux, uy); g.lineJoin = 'round';
  if (u.hidden) g.globalAlpha = 0.15 + 0.08 * Math.sin(time * 6 + u.id);
  if (cap) drawCapital(s, u, f, L, r, ol, st, ch);
  else {
    g.scale(kk, kk); g.rotate(ua);
    var gm = FGUN[f] || FGUN.brood, gun = function () { g.save(); g.translate(gm.x * r, 0); g.rotate(st.a - ua); weapon(f, L, gm.len * r, gm.w * r, 0, st.fl, ol); g.restore(); };
    g.fillStyle = L.body; g.strokeStyle = L.edge; g.lineWidth = ol;
    if (f === 'brood') {
      if (k === 'fighter') {
        var flap = Math.sin(time * 24 + u.id) * 0.5;
        g.fillStyle = hexA(L.edge, 0.38);
        g.beginPath(); g.ellipse(-r * 0.15, -r * (0.95 + flap * 0.3), r * 0.95, r * 0.34, -0.35, 0, 6.283); g.fill();
        g.beginPath(); g.ellipse(-r * 0.15, r * (0.95 + flap * 0.3), r * 0.95, r * 0.34, 0.35, 0, 6.283); g.fill();
        g.fillStyle = L.body; g.beginPath(); g.ellipse(-r * 0.95, 0, r * 0.62, r * 0.42, 0, 0, 6.283); g.fill(); g.stroke();
        g.strokeStyle = hexA(L.edge, 0.8); g.beginPath(); for (i = 0; i < 3; i++) { var bx = -r * (0.7 + i * 0.25); g.moveTo(bx, -r * 0.34); g.lineTo(bx, r * 0.34); } g.stroke();
        g.strokeStyle = L.edge; g.beginPath(); g.ellipse(0, 0, r * 0.6, r * 0.48, 0, 0, 6.283); g.fill(); g.stroke();
        g.beginPath(); g.ellipse(r * 0.72, 0, r * 0.36, r * 0.32, 0, 0, 6.283); g.fill(); g.stroke();
        g.fillStyle = L.glow; disc(g, r * 0.88, -r * 0.18, r * 0.09); disc(g, r * 0.88, r * 0.18, r * 0.09);
        gun();
      } else if (k === 'latcher') {
        g.strokeStyle = L.edge; g.lineWidth = ol * 1.5;
        for (i = 0; i < 5; i++) {
          var qa = i / 5 * 6.283 + (u.latched >= 0 ? 0 : time * 0.8), qx = Math.cos(qa), qy = Math.sin(qa), qb = qa + 0.35;
          g.beginPath(); g.moveTo(qx * r * 0.75, qy * r * 0.75); g.quadraticCurveTo(Math.cos(qb) * r * 1.3, Math.sin(qb) * r * 1.3, Math.cos(qa + 0.12) * r * 1.55, Math.sin(qa + 0.12) * r * 1.55); g.stroke();
          g.fillStyle = L.glow; disc(g, Math.cos(qa + 0.12) * r * 1.55, Math.sin(qa + 0.12) * r * 1.55, r * 0.12);
        }
        g.lineWidth = ol; g.fillStyle = L.body; disc(g, 0, 0, r * 0.85); ring(g, 0, 0, r * 0.85);
        g.fillStyle = hexA(L.edge, 0.55); disc(g, -r * 0.25, -r * 0.2, r * 0.18); disc(g, r * 0.2, r * 0.25, r * 0.14); disc(g, r * 0.25, -r * 0.3, r * 0.1);
      } else {
        for (i = -1; i <= 1; i += 2) { g.fillStyle = L.edge; poly(g, [-r * 0.15, i * r * 0.68, -r * 0.75, i * r * 1.2, -r * 0.5, i * r * 0.7]); g.fill(); }
        g.fillStyle = L.body; g.lineWidth = ol * 1.3; g.beginPath(); g.ellipse(-r * 0.1, 0, r * 1.25, r * 0.78, 0, 0, 6.283); g.fill(); g.stroke();
        g.fillStyle = shade(L.body, 1.3); g.lineWidth = ol;
        for (i = 0; i < 5; i++) { g.beginPath(); g.ellipse(-r * 0.95 + i * r * 0.32, 0, r * 0.11, r * 0.58, 0, 0, 6.283); g.fill(); g.stroke(); }
        g.fillStyle = '#1a0614'; g.beginPath(); g.ellipse(r * 0.95, 0, r * 0.36, r * 0.44, 0, 0, 6.283); g.fill(); g.stroke();
        g.fillStyle = hexA(L.glow, 0.25 + 0.75 * Math.max(ch, st.fl > 0 ? 1 : 0)); disc(g, r * 0.98, 0, r * (0.1 + 0.24 * Math.max(ch, st.fl > 0 ? 1 : 0)));
        g.fillStyle = '#f3e6b0'; for (i = -2; i <= 2; i++) { var ta = i * 0.55; poly(g, [r * 0.95 + Math.cos(ta) * r * 0.4, Math.sin(ta) * r * 0.44, r * 0.95 + Math.cos(ta) * r * 0.22, Math.sin(ta) * r * 0.26 - r * 0.05, r * 0.95 + Math.cos(ta) * r * 0.22, Math.sin(ta) * r * 0.26 + r * 0.05]); g.fill(); }
      }
    } else if (f === 'severed') {
      if (k === 'fighter') {
        poly(g, [r * 1.3, 0, r * 0.2, -r * 0.8, -r, -r * 0.9, -r * 0.7, 0, -r, r * 0.9, r * 0.2, r * 0.8]); g.fill(); g.stroke();
        g.fillStyle = '#4a4a2e'; g.fillRect(-r * 0.78, -r * 0.42, r * 0.62, r * 0.84); g.strokeRect(-r * 0.78, -r * 0.42, r * 0.62, r * 0.84);
        g.fillStyle = '#c9c2a0'; disc(g, -r * 0.65, -r * 0.3, r * 0.07); disc(g, -r * 0.65, r * 0.3, r * 0.07); disc(g, -r * 0.28, -r * 0.3, r * 0.07); disc(g, -r * 0.28, r * 0.3, r * 0.07);
        g.fillStyle = L.glow; disc(g, -r * 0.95, -r * 0.55, r * 0.13); disc(g, -r * 0.95, r * 0.55, r * 0.13);
        g.fillStyle = '#e8d9a8'; g.fillRect(r * 0.55, -r * 0.1, r * 0.4, r * 0.2);
        gun();
      } else if (k === 'latcher') {
        g.fillStyle = '#9a947a'; poly(g, [r, -r * 0.5, r * 1.75, 0, r, r * 0.5]); g.fill(); g.stroke();
        g.strokeStyle = '#3a3624'; g.beginPath(); for (i = 1; i < 4; i++) { var dx = r + i * r * 0.18, dh = r * 0.5 * (1 - i * 0.18 / 0.75); g.moveTo(dx, -dh); g.lineTo(dx + r * 0.12, dh); } g.stroke();
        g.strokeStyle = L.edge; g.fillStyle = L.body; poly(g, [r, -r * 0.6, r, r * 0.6, -r, r * 0.8, -r, -r * 0.8]); g.fill(); g.stroke();
        g.strokeStyle = L.glow; g.lineWidth = ol * 1.4; g.beginPath();
        for (i = -1; i <= 1; i += 2) { g.moveTo(r * 0.6, i * r * 0.6); g.lineTo(r * 1.4, i * r); g.lineTo(r * 1.65, i * r * 0.8); g.moveTo(r * 1.4, i * r); g.lineTo(r * 1.55, i * r * 1.2); }
        g.stroke(); g.lineWidth = ol;
        g.fillStyle = '#4a4a2e'; g.fillRect(-r * 0.7, -r * 0.35, r * 0.9, r * 0.7);
      } else {
        poly(g, [r * 1.0, -r * 0.62, r * 1.15, -r * 0.4, r * 1.15, r * 0.4, r * 1.0, r * 0.62, -r * 1.1, r * 0.7, -r * 1.25, r * 0.4, -r * 1.25, -r * 0.4, -r * 1.1, -r * 0.7]); g.fill(); g.stroke();
        g.fillStyle = '#4a4a2e'; g.fillRect(-r * 1.0, -r * 0.55, r * 0.55, r * 1.1); g.strokeRect(-r * 1.0, -r * 0.55, r * 0.55, r * 1.1);
        g.fillStyle = L.edge; g.fillRect(-r * 0.35, -r * 0.66, r * 0.9, r * 0.08); g.fillRect(-r * 0.35, r * 0.58, r * 0.9, r * 0.08);
        g.fillStyle = L.glow; disc(g, -r * 1.25, -r * 0.25, r * 0.1); disc(g, -r * 1.25, r * 0.25, r * 0.1);
        var nb = (u.o && u.o.bands) || 1;
        for (i = 0; i < nb; i++) { g.save(); g.translate(-r * 0.15, nb > 1 ? (i ? 1 : -1) * r * 0.32 : 0); weapon('severed', L, r * 1.35, r * 0.36, ch, st.fl, ol); g.restore(); }
      }
    } else if (f === 'choir') {
      if (k === 'fighter') {
        g.lineWidth = ol * 2; ring(g, 0, 0, r); g.lineWidth = ol;
        g.strokeStyle = hexA(L.edge, 0.6); ring(g, 0, 0, r * 0.7);
        g.strokeStyle = L.edge; g.beginPath();
        for (i = 0; i < 4; i++) { var ca = i * 1.5708 + time * 0.8; g.moveTo(Math.cos(ca) * r, Math.sin(ca) * r); g.lineTo(Math.cos(ca) * r * 1.4, Math.sin(ca) * r * 1.4); }
        g.stroke();
        g.fillStyle = L.glow; disc(g, 0, 0, r * 0.32 + Math.sin(time * 5 + u.id) * r * 0.06);
        gun();
      } else if (k === 'latcher') {
        g.fillStyle = '#c99a6a'; poly(g, [r * 1.6, 0, -r, -r * 0.4, -r * 0.6, 0, -r, r * 0.4]); g.fill(); g.stroke();
        g.fillStyle = L.body; poly(g, [-r * 0.2, -r * 0.18, -r * 0.9, -r * 0.75, -r * 0.6, -r * 0.1]); g.fill(); g.stroke(); poly(g, [-r * 0.2, r * 0.18, -r * 0.9, r * 0.75, -r * 0.6, r * 0.1]); g.fill(); g.stroke();
        g.fillStyle = hexA(L.glow, 0.6 + 0.4 * Math.sin(time * 14 + u.id)); disc(g, r * 1.05, 0, r * 0.3); g.fillStyle = '#ffffff'; disc(g, r * 1.05, 0, r * 0.12);
      } else {
        g.lineWidth = ol * 2.4; ring(g, 0, 0, r * 0.8); g.lineWidth = ol;
        g.fillStyle = L.body; disc(g, 0, 0, r * 0.55); ring(g, 0, 0, r * 0.55);
        for (i = -1; i <= 1; i += 2) { g.fillStyle = '#c99a6a'; poly(g, [r * 0.3, i * r * 0.62, r * 1.05, i * r * 0.75, r * 0.4, i * r * 0.85]); g.fill(); g.stroke(); }
        g.fillStyle = '#c99a6a'; poly(g, [r * 0.45, -r * 0.3, r * 2.0, 0, r * 0.45, r * 0.3]); g.fill(); g.stroke();
        var cg = Math.max(ch, st.fl > 0 ? 1 : 0);
        g.strokeStyle = hexA(L.glow, 0.35 + 0.65 * cg); g.lineWidth = ol * (1 + 2.5 * cg); g.beginPath(); g.moveTo(r * 0.5, 0); g.lineTo(r * 1.95, 0); g.stroke(); g.lineWidth = ol;
        g.fillStyle = hexA(L.glow, 0.5 + 0.5 * cg); disc(g, 0, 0, r * 0.25); disc(g, r * 2.0, 0, r * (0.08 + 0.2 * cg));
      }
      if (u.shMax && u.sh > 0) { g.strokeStyle = 'rgba(255,210,122,' + (0.25 + 0.5 * u.sh / u.shMax) + ')'; g.lineWidth = ol * 1.2; ring(g, 0, 0, r * 1.6); }
    } else if (f === 'bloom') {
      if (k === 'fighter') {      /* a thorn dart: a leaf hull with a midrib, leaf wings swept back, thorns down both edges */
        g.fillStyle = shade(L.body, 1.3);
        for (i = -1; i <= 1; i += 2) { g.beginPath(); g.ellipse(-r * 0.35, i * r * 0.55, r * 0.72, r * 0.26, i * 0.55, 0, 6.283); g.fill(); g.stroke(); }
        g.fillStyle = L.body; g.beginPath(); g.ellipse(0, 0, r * 1.2, r * 0.42, 0, 0, 6.283); g.fill(); g.stroke();
        g.strokeStyle = hexA(L.edge, 0.6); g.beginPath(); g.moveTo(-r * 1.1, 0); g.lineTo(r * 1.1, 0); g.stroke();
        g.fillStyle = '#c8d870'; for (i = -1; i <= 1; i += 2) for (var tj = 0; tj < 3; tj++) { var tx3 = -r * 0.6 + tj * r * 0.5; poly(g, [tx3, i * r * 0.36, tx3 - r * 0.22, i * r * 0.62, tx3 + r * 0.08, i * r * 0.38]); g.fill(); }
        g.fillStyle = L.glow; disc(g, r * 1.1, 0, r * 0.12);
        gun();
      } else if (k === 'latcher') {      /* a root pod: a husk that reaches ahead with roots to take hold */
        g.strokeStyle = '#6a4428'; g.lineWidth = ol * 1.8;
        for (i = 0; i < 4; i++) { var ra3 = -0.9 + i * 0.6 + (u.latched >= 0 ? 0 : Math.sin(time * 3 + i) * 0.12); g.beginPath(); g.moveTo(Math.cos(ra3) * r * 0.6, Math.sin(ra3) * r * 0.6); g.quadraticCurveTo(Math.cos(ra3) * r * 1.2, Math.sin(ra3 + 0.3) * r * 1.2, Math.cos(ra3) * r * 1.65, Math.sin(ra3) * r * 1.4); g.stroke(); g.fillStyle = L.glow; disc(g, Math.cos(ra3) * r * 1.65, Math.sin(ra3) * r * 1.4, r * 0.1); }
        g.lineWidth = ol; g.strokeStyle = L.edge; g.fillStyle = L.body; disc(g, 0, 0, r * 0.85); ring(g, 0, 0, r * 0.85);
        g.fillStyle = shade(L.body, 1.3); disc(g, -r * 0.2, -r * 0.15, r * 0.35);
        g.fillStyle = L.edge; disc(g, r * 0.25, 0, r * 0.2);
      } else {      /* a bramble spire: a thorny spindle with a flower gun at the bow */
        g.lineWidth = ol * 1.3;
        poly(g, [r * 1.3, 0, r * 0.4, -r * 0.5, -r * 1.0, -r * 0.42, -r * 1.4, 0, -r * 1.0, r * 0.42, r * 0.4, r * 0.5]); g.fill(); g.stroke();
        g.lineWidth = ol; g.fillStyle = '#c8d870';
        for (i = 0; i < 4; i++) { var bx2 = -r * 0.9 + i * r * 0.5; poly(g, [bx2, -r * 0.45, bx2 - r * 0.25, -r * 0.85, bx2 + r * 0.12, -r * 0.47]); g.fill(); g.stroke(); poly(g, [bx2, r * 0.45, bx2 - r * 0.25, r * 0.85, bx2 + r * 0.12, r * 0.47]); g.fill(); g.stroke(); }
        g.strokeStyle = hexA(L.edge, 0.6); g.beginPath(); g.moveTo(-r * 1.3, 0); g.lineTo(r * 0.4, 0); g.stroke();
        g.save(); g.translate(r * 0.45, 0); weapon('bloom', L, r * 1.2, r * 0.42, ch, st.fl, ol); g.restore();
      }
    } else if (f === 'ashen') {
      if (k === 'fighter') {      /* a cinder lancer: a heavy arrowhead, an armored spine with an ember seam, two engines */
        poly(g, [r * 1.4, 0, r * 0.1, -r * 0.72, -r * 1.0, -r * 0.8, -r * 0.75, 0, -r * 1.0, r * 0.8, r * 0.1, r * 0.72]); g.fill(); g.stroke();
        g.fillStyle = '#2a201c'; poly(g, [r * 0.7, 0, -r * 0.1, -r * 0.42, -r * 0.6, -r * 0.4, -r * 0.6, r * 0.4, -r * 0.1, r * 0.42]); g.fill(); g.stroke();
        g.strokeStyle = hexA(L.glow, 0.6 + 0.3 * Math.sin(time * 6 + u.id)); g.beginPath(); g.moveTo(-r * 0.55, 0); g.lineTo(r * 0.6, 0); g.stroke();
        g.fillStyle = L.glow; disc(g, -r * 0.95, -r * 0.5, r * 0.13); disc(g, -r * 0.95, r * 0.5, r * 0.13);
        gun();
      } else if (k === 'latcher') {      /* a boarding brand: a wedge pushing a white-hot branding plate */
        g.fillStyle = '#4a3a34'; poly(g, [r * 0.9, -r * 0.75, r * 1.25, -r * 0.75, r * 1.25, r * 0.75, r * 0.9, r * 0.75]); g.fill(); g.stroke();
        g.fillStyle = hexA(L.glow, 0.6 + 0.4 * Math.sin(time * 10 + u.id)); g.fillRect(r * 1.25, -r * 0.6, r * 0.18, r * 1.2);
        g.fillStyle = L.body; poly(g, [r * 0.9, -r * 0.55, r * 0.9, r * 0.55, -r, r * 0.75, -r * 1.1, 0, -r, -r * 0.75]); g.fill(); g.stroke();
        g.fillStyle = L.glow; disc(g, -r * 0.85, 0, r * 0.16);
      } else {      /* a furnace barge: a blocky hull with glowing vents and two furnace guns */
        poly(g, [r * 1.05, -r * 0.6, r * 1.2, -r * 0.35, r * 1.2, r * 0.35, r * 1.05, r * 0.6, -r * 1.15, r * 0.72, -r * 1.3, r * 0.45, -r * 1.3, -r * 0.45, -r * 1.15, -r * 0.72]); g.fill(); g.stroke();
        g.fillStyle = '#2a201c'; g.fillRect(-r * 1.0, -r * 0.5, r * 0.6, r * 1.0); g.strokeRect(-r * 1.0, -r * 0.5, r * 0.6, r * 1.0);
        g.fillStyle = hexA(L.glow, 0.45 + 0.4 * Math.sin(time * 5 + u.id)); for (i = 0; i < 3; i++) g.fillRect(-r * 0.9, -r * 0.35 + i * r * 0.28, r * 0.4, r * 0.1);
        g.fillStyle = L.edge; g.fillRect(-r * 0.3, -r * 0.66, r * 1.0, r * 0.07); g.fillRect(-r * 0.3, r * 0.59, r * 1.0, r * 0.07);
        var nb2 = (u.o && u.o.bands) || 1;
        for (i = 0; i < nb2; i++) { g.save(); g.translate(-r * 0.1, nb2 > 1 ? (i ? 1 : -1) * r * 0.32 : 0); weapon('ashen', L, r * 1.35, r * 0.38, ch, st.fl, ol); g.restore(); }
      }
    } else {
      if (k === 'fighter') {
        poly(g, [r * 1.4, 0, 0, -r * 0.8, -r, 0, 0, r * 0.8]); g.fill(); g.stroke();
        g.strokeStyle = hexA(L.edge, 0.55); g.beginPath(); g.moveTo(r * 1.4, 0); g.lineTo(-r, 0); g.moveTo(0, -r * 0.8); g.lineTo(0, r * 0.8); g.stroke();
        g.fillStyle = hexA(L.glow, 0.7); disc(g, 0, 0, r * 0.22);
        gun();
      } else if (k === 'latcher') {
        g.beginPath(); g.arc(0, 0, r, 0.6, 5.7); g.arc(r * 0.5, 0, r * 0.6, 4.6, 1.7, true); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = L.glow; for (i = -2; i <= 2; i++) { var la = i * 0.42; poly(g, [r * 0.5 + Math.cos(la) * r * 0.6, Math.sin(la) * r * 0.6 - r * 0.07, r * 0.5 + Math.cos(la) * r * 0.85, Math.sin(la) * r * 0.85, r * 0.5 + Math.cos(la) * r * 0.6, Math.sin(la) * r * 0.6 + r * 0.07]); g.fill(); }
      } else {
        for (i = -1; i <= 1; i += 2) { g.fillStyle = shade(L.body, 1.25); poly(g, [r * 0.2, i * r * 0.28, -r * 0.65, i * r * 0.8, -r * 0.45, i * r * 0.22]); g.fill(); g.stroke(); }
        g.fillStyle = L.body; poly(g, [r * 2.0, 0, r * 0.3, -r * 0.36, -r * 1.2, -r * 0.2, -r * 1.4, 0, -r * 1.2, r * 0.2, r * 0.3, r * 0.36]); g.fill(); g.stroke();
        var vg = Math.max(ch, st.fl > 0 ? 1 : 0);
        g.strokeStyle = hexA(L.glow, 0.45 + 0.55 * vg); g.lineWidth = ol * (1 + 2 * vg); g.beginPath(); g.moveTo(-r * 1.2, 0); g.lineTo(r * 1.95, 0); g.stroke(); g.lineWidth = ol;
        g.fillStyle = hexA(L.glow, 0.4 + 0.6 * vg); disc(g, r * 2.0, 0, r * (0.08 + 0.18 * vg));
      }
    }
  }
  g.restore();
  g.globalAlpha = 1;
  if (big || (u.hp < u.max && k === 'fighter')) {
    var w = Math.max(18, r * 2), by = clamp(uy, 20, ST.H - 20) + (cap ? (uy < ST.H / 2 ? r * 0.75 + 12 : -r * 0.75 - 18) : -r * (k === 'gunship' ? 1.4 : 1.6) * kk - 8);
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(ux - w / 2 - 1, by - 1, w + 2, big ? 6 : 4);
    g.fillStyle = '#e0503a'; g.fillRect(ux - w / 2, by, w * Math.max(0, u.hp / u.max), big ? 4 : 2);
    if (u.shMax) { g.fillStyle = '#ffd27a'; g.fillRect(ux - w / 2, by - 3, w * Math.max(0, u.sh / u.shMax), 2); }
    if (big) label(g, u.name.toUpperCase(), ux, by - 6, L.edge, cap ? 14 : 11);
  }
}
/* a capital ship, faced at the carrier with its corridor side as +y (it rides half off the top or bottom edge) */
function drawCapital(s, u, f, L, r, ol, st, ch) {
  var top = u.y < ST.H / 2, sx = -1, sy = top ? 1 : -1, c = s.car, i, m;
  g.scale(sx, sy);
  /* the launch bay lights as the next launch nears, and flashes when fighters come out */
  if (u.lT > st.lT + 0.5) st.bay = 0.6;
  st.lT = u.lT; st.bay -= ddt;
  var bayG = Math.max(clamp(1 - u.lT / 1.5, 0, 1), st.bay > 0 ? 1 : 0);
  g.fillStyle = L.body; g.strokeStyle = L.edge; g.lineWidth = ol * 1.4;
  if (f === 'brood') {
    g.beginPath(); g.ellipse(0, 0, r * 1.35, r * 0.72, 0, 0, 6.283); g.fill(); g.stroke();
    g.fillStyle = shade(L.body, 1.3); g.lineWidth = ol;
    for (i = 0; i < 7; i++) { var rbx = -r * 1.0 + i * r * 0.32, rbh = r * 0.72 * Math.sqrt(Math.max(0, 1 - Math.pow(rbx / (r * 1.35), 2))) * 0.84; g.beginPath(); g.ellipse(rbx, 0, r * 0.1, rbh, 0, 0, 6.283); g.fill(); g.stroke(); }
    g.fillStyle = hexA(L.glow, 0.5); for (i = 0; i < 6; i++) disc(g, -r * 0.9 + i * r * 0.36, r * 0.3 + (i % 2) * r * 0.12, r * 0.04);
  } else if (f === 'severed') {
    poly(g, [r * 1.45, -r * 0.25, r * 1.25, -r * 0.62, -r * 1.2, -r * 0.7, -r * 1.45, -r * 0.35, -r * 1.45, r * 0.35, -r * 1.2, r * 0.7, r * 1.25, r * 0.62, r * 1.45, r * 0.25]); g.fill(); g.stroke();
    g.fillStyle = '#4a4a2e'; g.lineWidth = ol;
    for (i = 0; i < 5; i++) { g.fillRect(-r * 1.1 + i * r * 0.48, r * 0.08, r * 0.4, r * 0.3); g.strokeRect(-r * 1.1 + i * r * 0.48, r * 0.08, r * 0.4, r * 0.3); }
    g.fillStyle = L.edge; g.fillRect(-r * 1.2, r * 0.48, r * 2.3, r * 0.05);
  } else if (f === 'choir') {
    g.lineWidth = ol * 4; ring(g, 0, 0, r * 0.85); g.lineWidth = ol * 2; ring(g, 0, 0, r * 0.6); g.lineWidth = ol;
    g.fillStyle = L.body; disc(g, 0, 0, r * 0.42); ring(g, 0, 0, r * 0.42);
    g.fillStyle = '#c99a6a';
    for (i = 0; i < 4; i++) { var sa = 0.785 + i * 1.5708; g.save(); g.rotate(sa); poly(g, [r * 0.82, -r * 0.08, r * 1.35, 0, r * 0.82, r * 0.08]); g.fill(); g.stroke(); g.restore(); }
    g.fillStyle = hexA(L.glow, 0.6 + 0.3 * Math.sin(time * 3)); disc(g, 0, 0, r * 0.2);
    if (u.shMax && u.sh > 0) { g.strokeStyle = 'rgba(255,210,122,' + (0.25 + 0.5 * u.sh / u.shMax) + ')'; g.lineWidth = ol * 1.5; ring(g, 0, 0, r * 1.6); g.lineWidth = ol; }
  } else if (f === 'bloom') {      /* the Worldseed: a great husk of plates round a pink heart, roots trailing behind */
    g.strokeStyle = '#5a3a22'; g.lineWidth = ol * 3;
    for (i = 0; i < 4; i++) { var rty = (i - 1.5) * r * 0.22, wv2 = Math.sin(time * 1.5 + i) * r * 0.08; g.beginPath(); g.moveTo(-r * 1.2, rty); g.quadraticCurveTo(-r * 1.55, rty + wv2, -r * 1.85, rty * 1.6 + wv2); g.stroke(); }
    g.strokeStyle = L.edge; g.lineWidth = ol * 1.4; g.fillStyle = L.body;
    g.beginPath(); g.ellipse(0, 0, r * 1.4, r * 0.78, 0, 0, 6.283); g.fill(); g.stroke();
    g.fillStyle = shade(L.body, 1.25); g.lineWidth = ol;
    for (i = 0; i < 5; i++) { var pq = -r * 0.9 + i * r * 0.42; g.beginPath(); g.ellipse(pq, 0, r * 0.2, r * 0.78 * Math.sqrt(Math.max(0, 1 - Math.pow(pq / (r * 1.4), 2))) * 0.88, 0, 0, 6.283); g.fill(); g.stroke(); }
    g.fillStyle = hexA(L.edge, 0.5 + 0.3 * Math.sin(time * 2)); disc(g, r * 0.2, 0, r * 0.22);
    g.fillStyle = hexA(L.glow, 0.75); disc(g, r * 0.2, 0, r * 0.08);
  } else if (f === 'ashen') {      /* the Pyre carrier: an iron slab with plate on its back, furnace vents and a flight deck */
    poly(g, [r * 1.5, -r * 0.2, r * 1.3, -r * 0.6, -r * 1.25, -r * 0.68, -r * 1.45, -r * 0.4, -r * 1.45, r * 0.4, -r * 1.25, r * 0.68, r * 1.3, r * 0.6, r * 1.5, r * 0.2]); g.fill(); g.stroke();
    g.fillStyle = '#2a201c'; g.lineWidth = ol;
    for (i = 0; i < 4; i++) { g.fillRect(-r * 1.05 + i * r * 0.55, -r * 0.55, r * 0.45, r * 0.32); g.strokeRect(-r * 1.05 + i * r * 0.55, -r * 0.55, r * 0.45, r * 0.32); }
    g.fillStyle = '#4a3a34'; g.fillRect(-r * 1.2, r * 0.1, r * 2.4, r * 0.1);
    g.fillStyle = hexA(L.glow, 0.5 + 0.4 * Math.sin(time * 4)); for (i = 0; i < 5; i++) g.fillRect(-r * 0.95 + i * r * 0.45, -r * 0.13, r * 0.18, r * 0.08);
    g.fillStyle = L.edge; g.fillRect(-r * 1.25, r * 0.52, r * 2.45, r * 0.04);
  } else {
    g.fillStyle = shade(L.body, 1.2);
    for (i = -1; i <= 1; i += 2) { poly(g, [r * 0.5, i * r * 0.15, -r * 0.6, i * r * 0.85, -r * 0.95, i * r * 0.7, -r * 0.3, i * r * 0.1]); g.fill(); g.stroke(); }
    g.fillStyle = L.body; poly(g, [r * 1.45, 0, 0, -r * 0.55, -r * 1.3, 0, 0, r * 0.55]); g.fill(); g.stroke();
    g.strokeStyle = hexA(L.edge, 0.55); g.lineWidth = ol; g.beginPath(); g.moveTo(r * 1.45, 0); g.lineTo(-r * 1.3, 0); g.moveTo(0, -r * 0.55); g.lineTo(0, r * 0.55); g.moveTo(r * 0.7, -r * 0.28); g.lineTo(-r * 0.65, r * 0.28); g.moveTo(r * 0.7, r * 0.28); g.lineTo(-r * 0.65, -r * 0.28); g.stroke();
    g.fillStyle = hexA(L.glow, 0.6 + 0.3 * Math.sin(time * 4)); disc(g, 0, 0, r * 0.12);
  }
  /* the launch bay */
  g.fillStyle = '#0d0f14'; g.strokeStyle = L.edge; g.lineWidth = ol;
  g.fillRect(-r * 1.05, r * 0.28, r * 0.34, r * 0.16); g.strokeRect(-r * 1.05, r * 0.28, r * 0.34, r * 0.16);
  if (bayG > 0) { g.fillStyle = hexA(L.glow, 0.25 + 0.75 * bayG); g.fillRect(-r * 1.02, r * 0.31, r * 0.28 * Math.max(0.2, bayG), r * 0.1); }
  /* the mounts, each turned toward the carrier in the ship's own frame */
  var fit = CFIT[f] || CFIT.brood;
  for (i = 0; i < CMOUNT.length; i++) {
    m = CMOUNT[i];
    var mx = m.x * fit[0], my = m.y * fit[1], wx = u.x + mx * r * sx, wy = u.y + my * r * sy, la = Math.atan2((c.y - wy) * sy, (c.x - wx) * sx);
    st.ma[i] = st.ma[i] === undefined ? la : st.ma[i] + angD(la - st.ma[i]) * Math.min(1, ddt * 3);
    g.save(); g.translate(mx * r, my * r);
    g.fillStyle = shade(L.body, 0.6); g.strokeStyle = hexA(L.edge, 0.75); g.lineWidth = ol; disc(g, 0, 0, m.w * r * 0.85); ring(g, 0, 0, m.w * r * 0.85);
    g.rotate(st.ma[i]);
    weapon(f, L, m.len * r, m.w * r, m.main ? ch : 0, m.main ? st.fl : 0, ol);
    g.restore();
  }
}
/* an escort gunship: swept wings, a canopy, an amber band and a chin turret on the nose that tracks what it is shooting at */
function drawEscort(s, u) {
  var k = ck, ol = 1.15 / sc / k, ua = u.a || 0, e = esc[u.id], tg = u.tgt, want = ua, i, wg = u.k === 'wing';
  if (!e) e = esc[u.id] = { a: ua, fl: 0 };
  if (tg && tg.alive && !tg.hidden && hyp(tg.x - u.x, tg.y - u.y) < ST.escR + 80) want = Math.atan2(tg.y - u.y, tg.x - u.x);
  e.a += angD(want - e.a) * Math.min(1, ddt * 12); e.fl -= ddt;
  g.save(); g.translate(u.x, u.y); g.scale(k, k); g.rotate(ua); g.lineJoin = 'round';
  var pl = 7 + Math.sin(time * 31 + u.id) * 1.2;
  for (i = -1; i <= 1; i += 2) {
    var eg = g.createLinearGradient(-10.5, 0, -10.5 - pl, 0);
    eg.addColorStop(0, 'rgba(190,232,255,0.95)'); eg.addColorStop(1, 'rgba(90,150,255,0)');
    g.fillStyle = eg; g.beginPath(); g.moveTo(-10.5, i * 2.4 - 1.3); g.lineTo(-10.5 - pl, i * 2.4); g.lineTo(-10.5, i * 2.4 + 1.3); g.closePath(); g.fill();
  }
  g.fillStyle = wg ? '#6b6a48' : '#3d5b82'; g.strokeStyle = wg ? '#ffe0a0' : '#d6e6ff'; g.lineWidth = ol;
  for (i = -1; i <= 1; i += 2) { poly(g, [3, i * 4, -5, i * 11.5, -9.5, i * 11.5, -7.5, i * 4]); g.fill(); g.stroke(); }
  g.fillStyle = '#ffb347'; disc(g, -8, -11.5, 1); disc(g, -8, 11.5, 1);
  g.fillStyle = wg ? '#a8a27a' : '#8fb1da'; poly(g, [15, 0, 6, -4.2, -6, -5, -10.5, -3.2, -10.5, 3.2, -6, 5, 6, 4.2]); g.fill(); g.stroke();
  g.fillStyle = wg ? '#55583a' : '#5d7fa8'; poly(g, [6, -1.4, -8, -2, -8, 2, 6, 1.4]); g.fill();
  g.fillStyle = '#ffb347'; poly(g, [3.6, -4.3, 5.2, -4.1, 5.2, 4.1, 3.6, 4.3]); g.fill();
  g.fillStyle = '#bff4ff'; g.beginPath(); g.ellipse(0, 0, 2.8, 1.5, 0, 0, 6.283); g.fill();
  g.save(); g.translate(8.5, 0); g.rotate(e.a - ua);
  g.fillStyle = '#e6eef8'; g.strokeStyle = '#141b26'; g.lineWidth = ol * 0.8; g.fillRect(1, -1, 10, 2); g.strokeRect(1, -1, 10, 2);
  g.fillStyle = '#2f3b4c'; disc(g, 0, 0, 3.1); g.strokeStyle = '#eaf2fc'; g.lineWidth = ol; ring(g, 0, 0, 3.1); g.fillStyle = '#ffb347'; disc(g, -0.8, 0, 0.9);
  if (e.fl > 0) { g.globalAlpha = Math.min(1, e.fl / 0.06); g.fillStyle = '#fff6d8'; disc(g, 12.5, 0, 2.6); g.globalAlpha = 1; }
  g.restore();
  g.restore();
  if (u.hp < u.max) { var by = u.y - 19 * k; g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(u.x - 10, by, 20, 3); g.fillStyle = '#6fd69a'; g.fillRect(u.x - 10, by, 20 * u.hp / u.max, 3); }
  if (wg && u.lifeMax) { var lby = u.y - 15 * k; g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(u.x - 10, lby, 20, 2); g.fillStyle = '#ffb347'; g.fillRect(u.x - 10, lby, 20 * Math.max(0, u.life / u.lifeMax), 2); }
}
/* a turn the short way round */
function angD(d) { return ((d + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI; }
function resetMounts() { mnt = MOUNTS.map(function (m) { return { a: m.rest, fl: 0 }; }); }
/* where mount i sits in the world, and the tip of its barrels at angle a */
function mountAt(c, i) { var m = MOUNTS[i]; return { x: c.x + m.x * ck, y: c.y + m.y * ck }; }
function mountFire(c, i, tx, ty, fl) {
  if (!mnt.length) resetMounts();
  var p = mountAt(c, i), a = Math.atan2(ty - p.y, tx - p.x), len = (MOUNTS[i].k === 'flak' ? 16 : 10) * ck;
  mnt[i].a = a; mnt[i].fl = fl;
  return { x: p.x + Math.cos(a) * len, y: p.y + Math.sin(a) * len };
}
/* a point-defense shot goes out from the turret nearest its target */
function pdFire(c, tx, ty) {
  var best = 0, bd = 1e9, i, p, d;
  for (i = 0; i < MOUNTS.length; i++) { if (MOUNTS[i].k !== 'pd') continue; p = mountAt(c, i); d = hyp(tx - p.x, ty - p.y); if (d < bd) { bd = d; best = i; } }
  return mountFire(c, best, tx, ty, 0.06);
}
function escFire(s, id, tx, ty) {
  var u = null, i;
  for (i = 0; i < s.units.length; i++) if (s.units[i].id === id && (s.units[i].k === 'escort' || s.units[i].k === 'wing')) { u = s.units[i]; break; }
  if (!u) return null;
  var ua = u.a || 0, e = esc[u.id] || (esc[u.id] = { a: ua, fl: 0 }), px = u.x + Math.cos(ua) * 8.5 * ck, py = u.y + Math.sin(ua) * 8.5 * ck, a = Math.atan2(ty - py, tx - px);
  e.a = a; e.fl = 0.06;
  return { x: px + Math.cos(a) * 12 * ck, y: py + Math.sin(a) * 12 * ck };
}
/* between shots the turrets track the nearest hostile in reach, else go back to rest */
function aimMounts(s, c) {
  if (!mnt.length) resetMounts();
  for (var i = 0; i < MOUNTS.length; i++) {
    var m = MOUNTS[i], st = mnt[i], p = mountAt(c, i), reach = m.k === 'flak' ? 650 : ST.pdR + 40, best = null, bd = reach, j, u, d;
    for (j = 0; j < s.units.length; j++) {
      u = s.units[j];
      if (!u.alive || u.side !== 1 || u.hidden || (u.o && u.o.cloud) || (m.k === 'flak' && u.x < c.x - 40)) continue;
      d = hyp(u.x - p.x, u.y - p.y); if (d < bd) { bd = d; best = u; }
    }
    var want = best ? Math.atan2(best.y - p.y, best.x - p.x) : m.rest;
    st.a += angD(want - st.a) * Math.min(1, ddt * (m.k === 'flak' ? 5 : 12));
    st.fl -= ddt;
  }
  tubeFl -= ddt; decFl -= ddt;
}
/* one weapon mount: a dark barbette, the barrels, the turret housing, a ready light on the flak turret, a muzzle flash after a shot */
function drawMount(s, i, ol) {
  var m = MOUNTS[i], st = mnt[i], big = m.k === 'flak', br = big ? 6.4 : 4.2, bl = big ? 16 : 10;
  g.save(); g.translate(m.x, m.y);
  g.fillStyle = '#20262f'; disc(g, 0, 0, br + 1.3);
  g.rotate(st.a);
  g.fillStyle = '#d3deeb'; g.strokeStyle = '#141920'; g.lineWidth = ol * 0.7;
  if (big) { g.fillRect(2, -3.3, bl - 2, 2.3); g.fillRect(2, 1, bl - 2, 2.3); g.strokeRect(2, -3.3, bl - 2, 2.3); g.strokeRect(2, 1, bl - 2, 2.3); g.fillStyle = '#8a97a8'; g.fillRect(bl - 2.5, -3.8, 2.5, 3.3); g.fillRect(bl - 2.5, 0.5, 2.5, 3.3); }
  else { g.fillRect(1, -1.9, bl - 1, 1.3); g.fillRect(1, 0.6, bl - 1, 1.3); }
  g.strokeStyle = '#e8f1fb'; g.lineWidth = ol;
  if (big) { g.fillStyle = '#8796ab'; poly(g, [-6, -5.6, 3.5, -5.6, 6.6, -2.6, 6.6, 2.6, 3.5, 5.6, -6, 5.6]); g.fill(); g.stroke(); g.fillStyle = '#5c6a7e'; g.fillRect(-4.5, -3.6, 5, 7.2); g.fillStyle = (s.cd.flak || 0) > 0 ? '#5a3a1a' : '#ffb347'; disc(g, -2, 0, 1.3); }
  else { g.fillStyle = '#9fb0c6'; disc(g, 0, 0, br); ring(g, 0, 0, br); g.fillStyle = '#5c6a7e'; disc(g, -1, 0, 1.6); }
  if (st.fl > 0) { g.globalAlpha = Math.min(1, st.fl / 0.06); g.fillStyle = '#fff6d8'; disc(g, bl + 2, big ? -2.2 : -1.2, big ? 3.6 : 2.2); disc(g, bl + 2, big ? 2.2 : 1.2, big ? 3.6 : 2.2); g.globalAlpha = 1; }
  g.restore();
}
/* the carrier, seen from above: engine block and plumes, the hull with its spine, seams and amber edge bands, the troop pods racked
   along both flanks, the bridge, torpedo tubes in the bow, flare launchers at the stern, the weapon mounts, its shield */
function drawCarrier(s, c) {
  var hf = c.hp / c.max, i, k = ck, ol = 1.25 / sc / k, burn = s.burnT > 0;
  if (s.dead) {
    g.globalAlpha = 0.55;
    if (Math.random() < 0.5 && parts.length < 700) parts.push({ x: c.x + (Math.random() - 0.5) * 110 * k, y: c.y + (Math.random() - 0.5) * 24 * k, vx: -20 + Math.random() * 40, vy: -30 - Math.random() * 30, t: 0, life: 0.8, size: 4, c: Math.random() < 0.5 ? '#ffb347' : 'rgba(110,110,120,0.6)' });
  }
  if (Math.abs(c.ty - c.y) > 6) { g.strokeStyle = 'rgba(127,225,255,0.45)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(c.x + 92 * k, c.ty - 8); g.lineTo(c.x + 104 * k, c.ty); g.lineTo(c.x + 92 * k, c.ty + 8); g.stroke(); }
  aimMounts(s, c);
  g.save(); g.translate(c.x, c.y); g.scale(k, k); g.lineJoin = 'round';
  var pl = (burn ? 32 : 14) + Math.sin(time * 23) * (burn ? 4 : 1.5);
  for (i = -1; i <= 1; i++) {
    var eg = g.createLinearGradient(-78, 0, -78 - pl, 0);
    eg.addColorStop(0, burn ? 'rgba(255,238,205,0.98)' : 'rgba(185,228,255,0.95)'); eg.addColorStop(0.45, burn ? 'rgba(255,170,90,0.6)' : 'rgba(110,175,255,0.45)'); eg.addColorStop(1, 'rgba(90,150,255,0)');
    g.fillStyle = eg; g.beginPath(); g.moveTo(-78, i * 8 - 3.2); g.lineTo(-78 - pl, i * 8); g.lineTo(-78, i * 8 + 3.2); g.closePath(); g.fill();
  }
  /* pod racks: a rail along each flank with a clamp to every pod; the squad pod first, then the extra pods, port and starboard by turns */
  var np = c.pods.length, sl = [Math.ceil(np / 2), Math.floor(np / 2)];
  g.strokeStyle = '#8fa1b8'; g.lineWidth = ol;
  for (i = 0; i < 2; i++) if (sl[i]) { var sd = i ? -1 : 1, rx0 = -42, rx1 = -34 + (sl[i] - 1) * 24 + 8; g.fillStyle = '#2b3442'; g.fillRect(rx0, sd > 0 ? 13 : -17, rx1 - rx0, 4); g.strokeRect(rx0, sd > 0 ? 13 : -17, rx1 - rx0, 4); }
  for (i = 0; i < np; i++) {
    var p = c.pods[i], pf = p.hp / p.max, ps = podSlot(i), side = ps.y < 0 ? -1 : 1, px = ps.x, py = ps.y;
    g.strokeStyle = '#141920'; g.lineWidth = ol * 1.6; g.beginPath(); g.moveTo(px, side * 15); g.lineTo(px, py); g.stroke();
    g.fillStyle = pf > 0.7 ? '#6fd69a' : pf > 0.35 ? '#e8c84a' : pf > 0 ? '#ff5a4a' : '#2a2f38';
    g.beginPath(); for (var q = 0; q < 6; q++) { var a = q / 6 * 6.283 + 0.52; if (q) g.lineTo(px + Math.cos(a) * 6.4, py + Math.sin(a) * 6.4); else g.moveTo(px + Math.cos(a) * 6.4, py + Math.sin(a) * 6.4); } g.closePath(); g.fill();
    g.strokeStyle = '#0f141b'; g.lineWidth = ol; g.stroke();
    if (pf > 0) { g.fillStyle = 'rgba(255,255,255,0.35)'; disc(g, px - 1.6, py - 1.6, 1.6); }
  }
  /* hull */
  g.fillStyle = '#4b596c'; g.strokeStyle = '#c6d6e9'; g.lineWidth = ol;
  poly(g, [84, 0, 67, -6, 51, -12, 31, -14.5, -40, -14.5, -61, -12.5, -71, -9.5, -71, 9.5, -61, 12.5, -40, 14.5, 31, 14.5, 51, 12, 67, 6]); g.fill(); g.stroke();
  g.fillStyle = '#323c4a'; g.fillRect(-79, -12.5, 9, 25); g.strokeRect(-79, -12.5, 9, 25);
  for (i = -1; i <= 1; i++) { g.fillStyle = '#161b22'; disc(g, -79, i * 8, 3.3); g.fillStyle = burn ? '#fff1d6' : '#cdeeff'; disc(g, -79, i * 8, 1.7); }
  g.fillStyle = '#7889a0'; poly(g, [76, 0, 61, -3.6, 31, -6.6, -52, -6.6, -63, -4.2, -63, 4.2, -52, 6.6, 31, 6.6, 61, 3.6]); g.fill();
  g.strokeStyle = 'rgba(16,21,28,0.6)'; g.lineWidth = ol * 0.8; g.beginPath();
  [-40, -10, 34].forEach(function (x) { g.moveTo(x, -14); g.lineTo(x, -6.6); g.moveTo(x, 6.6); g.lineTo(x, 14); });
  g.stroke();
  g.fillStyle = '#ffb347'; g.fillRect(-36, -13.4, 62, 1.6); g.fillRect(-36, 11.8, 62, 1.6);
  poly(g, [70, -3.4, 74, -1.4, 74, 1.4, 70, 3.4, 72, 0]); g.fill();
  /* torpedo tubes, lit cyan while a torpedo is ready */
  for (i = -1; i <= 1; i += 2) {
    g.fillStyle = '#10141a'; g.fillRect(56, i * 4.6 - 1.7, 10, 3.4);
    g.fillStyle = tubeFl > 0 ? '#ffffff' : (s.cd.torpedo || 0) > 0 ? '#5a2a24' : '#7fe1ff'; disc(g, 66.5, i * 4.6, 1.4);
  }
  /* flare launchers at the stern */
  for (i = -1; i <= 1; i += 2) { g.fillStyle = '#2b3442'; g.fillRect(-68, i * 9.5 - 2.2, 7, 4.4); g.strokeStyle = '#8fa1b8'; g.lineWidth = ol * 0.8; g.strokeRect(-68, i * 9.5 - 2.2, 7, 4.4); g.fillStyle = decFl > 0 ? '#ffffff' : (s.cd.decoy || 0) > 0 ? '#5a3a1a' : '#ffd27a'; disc(g, -64.5, i * 9.5, 1.1); }
  /* shield emitters, bright while the shield holds */
  var sa = Math.min(1, c.sh / c.shMax);
  for (i = -1; i <= 1; i += 2) { g.fillStyle = sa > 0.02 ? 'rgba(127,225,255,' + (0.55 + 0.45 * sa * (0.7 + 0.3 * Math.sin(time * 6))) + ')' : '#2a3a48'; poly(g, [30, i * 11 - 2.2, 32.2, i * 11, 30, i * 11 + 2.2, 27.8, i * 11]); g.fill(); }
  /* the bridge */
  g.fillStyle = '#3c4858'; g.strokeStyle = '#c6d6e9'; g.lineWidth = ol;
  poly(g, [-6, -6, -2, -3.5, -2, 3.5, -6, 6, -30, 6, -32, 3.5, -32, -3.5, -30, -6]); g.fill(); g.stroke();
  g.fillStyle = '#9fe4ff'; g.fillRect(-5.2, -3.6, 1.8, 7.2);
  g.fillStyle = '#56657a'; g.fillRect(-26, -3, 14, 6);
  g.strokeStyle = '#c6d6e9'; g.lineWidth = ol * 0.8; g.beginPath(); g.moveTo(-32, 0); g.lineTo(-40, 0); g.stroke();
  g.fillStyle = Math.sin(time * 3) > 0.6 ? '#ff5a4a' : '#5a1a14'; disc(g, -40, 0, 1.2);
  for (i = 0; i < MOUNTS.length; i++) drawMount(s, i, ol);
  if (c.sh > 1) { g.strokeStyle = 'rgba(127,225,255,' + (0.2 + 0.45 * sa) + ')'; g.lineWidth = (s.surgeT > 0 ? 3 : 1.6) / k; g.beginPath(); g.ellipse(2, 0, 96, 42, 0, 0, 6.283); g.stroke(); g.fillStyle = 'rgba(127,225,255,' + (0.03 + 0.05 * sa) + ')'; g.fill(); }
  g.restore();
  g.globalAlpha = 1;
  if (hf < 0.6 && Math.random() < (0.6 - hf) && parts.length < 700) parts.push({ x: c.x + (Math.random() - 0.5) * 100 * k, y: c.y + (Math.random() - 0.5) * 20 * k, vx: -40 - Math.random() * 40, vy: (Math.random() - 0.5) * 20, t: 0, life: 0.9, size: 5, c: 'rgba(110,110,120,0.5)' });
}
})(typeof window !== 'undefined' ? window : globalThis);
