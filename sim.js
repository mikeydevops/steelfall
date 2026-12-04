/* Steelfall battle engine. No DOM, seeded, runs the same in node and in the browser. */
(function (root) {
'use strict';
var SF = root.SF = root.SF || {};
var D = SF.D, T = D.TUNE, W = D.W, H = D.H;
var Sim = SF.Sim = {};

function mkRng(seed) {
  var s = (seed >>> 0) || 1;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    var t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
Sim.mkRng = mkRng;

function clamp(v, a, c) { return v < a ? a : v > c ? c : v; }
function dist(a, c) { var dx = a.x - c.x, dy = a.y - c.y; return Math.sqrt(dx * dx + dy * dy); }
function hyp(x, y) { return Math.sqrt(x * x + y * y); }
function fx(b, o) { if (!b.headless) b.fx.push(o); }
/* has the ship evolved this fitting k times (1 or 2)? */
function fev(b, id, k) { return ((b.fe && b.fe[id]) || 0) >= k; }

function mods(envKey, wxKey, ignore) {
  var e = D.ENVS[envKey], w = D.WEATHER[wxKey];
  ignore = ignore || [];
  var iw = ignore.indexOf(wxKey) >= 0, ie = ignore.indexOf(envKey) >= 0;
  return {
    range: (ie ? Math.max(1, e.range) : e.range) * (iw ? 1 : (w.range || 1)),
    spd: (ie ? 1 : e.spd) * (iw ? 1 : (w.spd || 1)),
    acc: iw ? 1 : (w.acc || 1),
    rate: iw ? 1 : (w.rate || 1),
    dotImmune: iw
  };
}
Sim.mods = mods;

/* ------------------------------------------------------------------ who a trooper is */
/* everything that makes one trooper different from another of the same class, folded into one set of numbers.
   o may carry attr and feats to try out before they are chosen. */
var MULS = { hp: 1, dmg: 1, rate: 1, spd: 1, range: 1, cd: 1, heal: 1, xp: 1, abDmg: 1, abRad: 1, aoe: 1, burn: 1, slowMul: 1, vsBoss: 1, vsStruct: 1, vsShield: 1, taken: 1, live: 1 };
Sim.attrOf = function (tr) {
  var base = D.CLASS_ATTR[tr.cls], out = {};
  D.ATTR_LIST.forEach(function (k) { out[k] = tr.attr && tr.attr[k] !== undefined ? tr.attr[k] : base[k]; });
  return out;
};
Sim.build = function (tr, o) {
  var base = D.CLASS_ATTR[tr.cls], at = (o && o.attr) || Sim.attrOf(tr), P = D.ATTR_PER, out = { acc: 0, crit: 0, critMul: 2, abDur: 0, shells: 0, dr: 0 }, k;
  for (k in MULS) out[k] = 1;
  function d(key) { return at[key] - base[key]; }
  function mix(fx) { for (var f in fx) { if (MULS[f]) out[f] *= fx[f]; else out[f] = (out[f] || 0) + fx[f]; } }
  out.dmg *= 1 + P.mainDmg * d(base.main);
  out.hp *= 1 + P.grtHp * d('grt') + P.strHp * d('str');
  out.acc += P.aimAcc * d('aim');
  out.spd *= 1 + P.agiSpd * d('agi'); out.rate *= 1 + P.agiRate * d('agi');
  out.live *= Math.max(0.3, 1 - P.grtLive * d('grt'));
  out.cd *= Math.max(0.5, 1 - P.witCd * d('wit')); out.heal *= 1 + P.witHeal * d('wit');
  out.taken *= 1 - P.nrvDr * d('nrv');
  (o && o.feats ? o.feats : tr.feats || []).forEach(function (f) { if (D.FEATS[f]) mix(D.FEATS[f].fx); });
  if (D.PERS[tr.pers]) mix(D.PERS[tr.pers].fx);
  if (tr.gear) {
    var gm = {}, ga = {};
    D.GEAR_SLOT_ORDER.forEach(function (s) {
      var it = tr.gear[s], g = it && D.GEAR[it.k], l, f, v, n, i, e;
      if (!g) return;
      l = it.l || 1;
      if (g.sh) { out.shield = (out.shield || 0) + g.sh.base + g.sh.per * (l - 1); out.shWait = g.sh.wait; out.shRegen = g.sh.regen; }
      for (f in g.lv) { v = g.lv[f]; if (MULS[f]) gm[f] = (gm[f] || 1) * (v < 0 ? Math.pow(1 + v, l) : 1 + v * l); else ga[f] = (ga[f] || 0) + v * l; }
      for (n = Math.floor(l / 5), i = 0; i < n; i++) { e = g.evo[Math.min(i, 1)][2]; for (f in e) { if (MULS[f]) gm[f] = (gm[f] || 1) * e[f]; else ga[f] = (ga[f] || 0) + e[f]; } }
    });
    for (k in gm) out[k] *= D.GEAR_FLOOR[k] ? Math.max(D.GEAR_FLOOR[k], gm[k]) : gm[k];
    for (k in ga) out[k] = (out[k] || 0) + ga[k];
  }
  /* up-armor: more health, less damage through, a little slower, and armored from D.UPARMOR.heavyAt */
  if (tr.ua > 0) {
    var U = D.UPARMOR, ul = Math.min(U.max, tr.ua);
    out.hp *= 1 + U.hp * ul; out.taken *= Math.pow(1 - U.taken, ul); out.spd *= 1 - U.spd * ul;
    if (ul >= U.heavyAt) out.heavy = 1;
  }
  out.nerve = at.nrv - (tr.grief > 0 ? 2 : 0);
  return out;
};
/* 'comrade', 'friend', 'rival' or '' for two roster ids */
Sim.bondKey = function (a, b2) { return a < b2 ? a + '-' + b2 : b2 + '-' + a; };
Sim.bondState = function (bonds, a, b2) {
  var n = (bonds && bonds[Sim.bondKey(a, b2)]) || 0, B = D.BOND;
  return n >= B.comrade ? 'comrade' : n >= B.friend ? 'friend' : n <= B.rival ? 'rival' : '';
};
/* what their personality and the people around them are doing to them; worked out twice a second */
function minds(b) {
  var ts = troopers(b), B = D.BOND, i, j, u, o, d, st, near, seen, hurt, pd, pt, best, team, riv;
  for (i = 0; i < ts.length; i++) {
    u = ts[i]; near = 0; seen = 0; hurt = false; pd = 1; pt = u.bd.taken; best = 0; riv = false; u.calm = false;
    for (j = 0; j < ts.length; j++) {
      o = ts[j];
      if (o === u) continue;
      d = dist(u, o);
      if (d < 130) near++;
      if (d < 210) seen++;
      if (d < 150 && o.hp < o.max * 0.5) hurt = true;
      if (d < 200 && o.bd.joker) u.calm = true;
      if (d < B.reach && (st = Sim.bondState(b.bonds, u.tr.id, o.tr.id))) {
        if (st === 'rival') riv = true; else best = Math.max(best, st === 'comrade' ? 2 : 1);
      }
    }
    if (u.bd.joker) u.calm = true;
    team = u.bd.team ? 1.5 : 1;
    if (best) { pd *= 1 + ((best === 2 ? B.comradeDmg : B.friendDmg) - 1) * team; if (best === 2) pt *= 1 - (1 - B.comradeTaken) * team; }
    if (riv) { pd *= B.rivalDmg; pt *= B.rivalTaken; }
    switch ((D.PERS[u.tr.pers] || {}).mind) {
      case 'protector': if (hurt) pt *= 0.86; break;
      case 'showoff': pd *= seen ? 1.09 : 0.95; break;
      case 'loner': pd *= near ? 0.96 : 1.1; break;
      case 'dutiful': if (u.order === 'push') pd *= 0.97; else { pd *= 1.07; pt *= 0.95; } break;
      case 'grim': pd *= b.downed.length ? 1.16 : 0.97; break;
    }
    u.pd = pd; u.pt = pt;
  }
}
/* a squadmate just went down: some lose their nerve for a moment, some harden, a Hothead sees red */
function rattle(b, down) {
  var ts = troopers(b), i, u, c, r, said = false;
  for (i = 0; i < ts.length; i++) {
    u = ts[i];
    if (u === down || dist(u, down) > 300) continue;
    if (!said && D.PERS[u.tr.pers]) { said = true; fx(b, { k: 'say', x: u.x, y: u.y - 30, s: D.PERS[u.tr.pers].lines.down, c: u.c.color }); }
    if (u.bd.fury) { u.furyT = T.furyTime; fx(b, { k: 'text', x: u.x, y: u.y - 18, s: 'FURY', c: '#ff8a5a' }); continue; }
    if (u.bd.steady) continue;
    c = clamp(T.shakeBase - D.ATTR_PER.nrvShake * (u.bd.nerve - 5) - (u.calm ? 0.12 : 0), 0.04, 0.8);
    r = b.rng();
    if (r < c) { u.shakeT = T.shakeTime; b.stats.shaken++; fx(b, { k: 'text', x: u.x, y: u.y - 18, s: 'SHAKEN', c: '#c8a8ff' }); }
    else if (r > 0.8) { u.steelT = T.steelTime; fx(b, { k: 'text', x: u.x, y: u.y - 18, s: 'STEELED', c: '#ffe08a' }); }
  }
}
function foeMul(b, u, tgt) {
  var k = u.bd, m = u.pd;
  if (tgt.kind === 'struct') m *= k.vsStruct; else if (tgt.boss || tgt.max > 260) m *= k.vsBoss;
  if (tgt.shield > 0) m *= k.vsShield;
  if (k.last && u.hp < u.max * 0.35) m *= 1.2;
  if (k.first && b.t - u.born < 20) m *= 1.16;
  if (k.watch && u.order === 'hold') m *= 1.15;
  if (u.steelT > 0) m *= T.steelDmg;
  if (u.furyT > 0) m *= T.furyDmg;
  return m;
}
function ownMul(b, u) {
  var m = u.pt;
  if (u.bd.dugin && u.order === 'hold') m *= 0.87;
  if (u.bd.last && u.hp < u.max * 0.35) m *= 0.9;
  return m;
}

/* ------------------------------------------------------------------ create */
Sim.create = function (spec) {
  var rng = mkRng(spec.seed || 1);
  var env = D.ENVS[spec.env], wx = D.WEATHER[spec.weather], fac = D.FACTIONS[spec.faction];
  var ups = spec.ups || {}, aid = spec.aid || {}, diff = D.DIFF[spec.diff] || D.DIFF.normal;
  var b = {
    spec: spec, rng: rng, t: 0, phase: 'deploy', result: null, landed: false,
    env: spec.env, weather: spec.weather, faction: spec.faction, type: spec.type, tier: spec.tier || 1,
    envd: env, wx: wx, fac: fac, ups: ups, aid: aid, diff: diff, relay: false,
    units: [], proj: [], strikes: [], zones: [], pods: [], fx: [], obst: [], vents: [], camps: [], downed: [], deployed: [],
    cp: aid.battery ? T.cpMax : T.cpStart + 2 * (ups.primed || 0), cpMax: T.cpMax, cd: {},
    supports: (spec.supports || []).slice(), reserves: (spec.reserves || []).slice(), squad: (spec.squad || []).slice(),
    stance: spec.type === 'hold' ? 'hold' : 'advance', anchor: null, extractT: -1, wipeT: -1,
    holdT: 0, wave: 0, waveT: 7, nextId: 1, kills: 0, lost: 0, spotter: false, medic: false, wind: null,
    alive0: 0, enemies: 0, keysLeft: 0, cx: W / 2, cy: H / 2, goal: null, thinkT: 0, ltT: 4, dotT: 1,
    bonds: spec.bonds || {}, boon: spec.boon || {}, mindT: 0, path: false, askClear: spec.askClear !== false, ask: null,
    items: [], survived: 0, waveLive: false, breakT: T.waveFirst, tier0: spec.tier || 1, waveRq: 0,
    prio: (spec.prio || []).filter(function (id, i, a) { return (spec.supports || []).indexOf(id) >= 0 && a.indexOf(id) === i; }),
    cup: spec.cup || {},
    wings: (spec.wings || []).filter(function (w) { return w && w.length; }).map(function (w) { return w.slice(); }), lzs: [],      /* extra pods and the landing zones set so far */
    plan: {}, face: 0, pushN: 0, px: W / 2, py: H / 2,      /* orders given before a trooper is on the ground, and the centre of everyone on Push */
    stats: { calls: 0, took: {}, tookAll: 0, ff: 0, lzCamps: 0, powers: 0, orders: 0, shaken: 0, abil: {}, evac: 0, dmgT: {}, evo: 0 },      /* dmgT: what the squad's side dealt, by damage type */
    kb: {}, callKills: {}, curCall: null,      /* kills by hostile type (faction:key), kills by call-in, and the call-in now hitting */
    fe: spec.fevo || {}, wx0: spec.weather, wxMachine: null, spare: false, landT: 0,      /* fitting evolutions, the zone's own weather, a Weather Machine standing */
    haz: [], debT: 6,      /* spore puffs, lightning towers and gravity wells; the clock to the next falling wreckage */
    evoMul: spec.evo || 1, adapt: spec.adapt || null,      /* how fast hostiles evolve here; the damage type this faction has adapted to */
    W: W, H: H, grown: 0, groundClear: 0, secured: false, timeout: T.timeout, askGrow: spec.grow !== false, rolls: [], rollQ: (spec.d20 || []).slice(), megaUp: 0, megaKills: 0, megaDown: []      /* the field as it stands (it grows when new ground opens), strips opened and cleared, the win banked, the clock */
  };
  if (fev(b, 'uplink', 1)) b.cpMax += D.FIT_NUM.cpCap;      /* Quantum relay */
  /* hostile numbers: the zone's own budget, then difficulty and any Fleet bombardment */
  var everyone = (spec.squad || []).slice();
  b.wings.forEach(function (w) { everyone = everyone.concat(w); });
  b.cmd = D.command(everyone);      /* the senior officer in the pods, from Major up */
  b.cp = clamp(b.cp + (b.boon.cp || 0) + (b.cmd ? b.cmd.cp : 0), 0, b.cpMax);
  b.orbit = spec.orbit || null;      /* the orbital run before this drop (space.js): how the pods go in */
  if (b.orbit) b.cp = clamp(b.cp + (b.orbit.cp || 0), 0, b.cpMax);
  b.fob = spec.fob || null;      /* the company's base on this world (Game.fobSpec): command points at the start, its gun team, scouts, the militia */
  if (b.fob) b.cp = clamp(b.cp + (b.fob.cp || 0), 0, b.cpMax);
  b.budgetMul = diff.budget * (aid.bombard ? T.bombard : 1) * (1 + T.extraPod * (fev(b, 'podbay', 2) ? D.FIT_NUM.extraPod : 1) * (everyone.length - (spec.squad || []).length));      /* extra pods draw a bigger answer */
  b.energyMul = (env.energy || 1) * (wx.energy || 1);
  b.emods = mods(spec.env, spec.weather, fac.ignore);
  b.pmods = mods(spec.env, spec.weather, []);
  b.toxicImmune = fac.ignore.indexOf('toxic') >= 0;
  if (wx.wind) { var wa = rng() * 6.283; b.wind = { x: Math.cos(wa) * wx.wind, y: Math.sin(wa) * wx.wind, a: wa }; }
  b.wind0 = b.wind;

  var tier = b.tier, i, tries, p, ok;
  /* camps */
  var nCamps = spec.type === 'endless' ? 0 : spec.type === 'hold' ? 2 : Math.min(5, 3 + (tier >= 4 ? 1 : 0) + (tier >= 8 ? 1 : 0));
  var pts = [], minD = 340;
  tries = 0;
  while (pts.length < nCamps && tries < 5000) {
    tries++;
    p = { x: 130 + rng() * (W - 260), y: 120 + rng() * (H - 240) };
    ok = true;
    for (i = 0; i < pts.length; i++) if (dist(p, pts[i]) < minD) ok = false;
    if (ok) pts.push(p);
    if (tries % 300 === 0) minD *= 0.9;
  }
  var budget = (T.budgetBase + T.budgetTier * tier + T.budgetThreat * (spec.threat || 0)) * (fac.budget || 1) * { clear: 1, boss: 0.5, demolish: 0.92, hold: 0.3, endless: 0 }[spec.type] * b.budgetMul;
  b.budget = budget;
  b.budget1 = (T.budgetBase + T.budgetTier * tier + T.budgetThreat * (spec.threat || 0)) * (fac.budget || 1) * b.budgetMul;      /* a clear zone's budget, the measure for new ground */
  var nStruct = 0, nKey = 0;
  if (spec.type === 'clear') nStruct = Math.min(pts.length, 1 + Math.floor(tier / 3));
  if (spec.type === 'boss') nStruct = Math.min(pts.length - 1, Math.floor(tier / 4));
  if (spec.type === 'demolish') nKey = Math.min(pts.length, 2 + (tier >= 6 ? 1 : 0));
  for (i = 0; i < pts.length; i++) {
    b.camps.push({ x: pts[i].x, y: pts[i].y, awake: spec.type === 'hold' ? false : false, wakeAt: 1e9 });
    var share = budget / pts.length * (0.8 + 0.4 * rng());
    var s;
    if (spec.type === 'boss' && i === 0) {
      s = makeEnemy(b, fac.boss, pts[i].x, pts[i].y, i);
      if (aid.bombard) { s.hp = s.max = s.max * T.bombardBoss; }
      if (b.evoMul > 1) evolve(b, s, true);
    } else if (i < nKey) {
      s = makeEnemy(b, fac.struct, pts[i].x, pts[i].y, i);
      s.keyT = true; s.hp = s.max = s.max * 1.5; s.spCap = 2;
    } else if (spec.type === 'clear' ? i < nStruct : (spec.type === 'boss' && i <= nStruct)) {
      makeEnemy(b, fac.struct, pts[i].x, pts[i].y, i);
    }
    fillCamp(b, i, share);
  }
  dress(b, 0, 0, W, H, pts, 1);
  return b;
};

/* ------------------------------------------------------------------ a staged scene, for the previews (Game.pvScene)
   A small field with no camps of its own, no hazards, and no win, loss or clock. o.squad: [{ tr, x, y, ord, hp, ab, pw, down }]
   (hp: a share of health; ab and pw: seconds to the ability and to every augment power; down: starts downed).
   o.foes: [{ k, x, y }], asleep in one camp at o.camp until something hits them or a trooper comes near, unless o.awake.
   o.drop: landing zones, one for the squad pod and one for each of o.wings; the pods fall as on a real drop. */
Sim.stage = function (o) {
  var b = Sim.create({ seed: o.seed || 7, env: o.env || 'ash', weather: o.weather || 'clear', faction: o.faction || 'brood', type: 'endless', tier: o.tier || 3,
    ups: o.ups || {}, cup: o.cup || {}, fevo: o.fevo || {}, aid: {}, diff: 'normal', grow: false, askClear: false,
    squad: (o.squad || []).map(function (q) { return q.tr; }), wings: o.wings || [], reserves: o.reserves || [], supports: o.supports || [] });
  var c = o.camp || {}, foes = o.foes || [];
  b.stage = true; b.type = 'stage'; b.timeout = 1e9; b.debT = 1e9;
  b.obst = []; b.vents = []; b.zones = []; b.haz = [];
  b.W = o.w || 720; b.H = o.h || 405; b.cx = b.px = b.W / 2; b.cy = b.py = b.H / 2;
  b.camps = foes.length ? [{ x: c.x || b.W * 0.7, y: c.y || b.H / 2, awake: !!o.awake, wakeAt: 1e9 }] : [];
  foes.forEach(function (f) { if (b.fac.units[f.k]) makeEnemy(b, f.k, f.x, f.y, 0).a = Math.PI; });
  b.cpMax = Math.max(b.cpMax, 30); b.cp = b.cpMax;
  if (o.drop) { o.drop.forEach(function (z) { Sim.deploy(b, z.x, z.y); }); return b; }
  b.phase = 'fight'; b.landed = true; b.landT = 0; b.anchor = { x: o.ax || 110, y: o.ay || b.H / 2 };
  (o.squad || []).forEach(function (q) {
    var u = makeTrooper(b, q.tr, q.x, q.y);
    u.order = q.ord || 'push'; u.own = u.order !== 'push'; u.ax = q.x; u.ay = q.y;
    if (q.hp) u.hp = Math.max(1, Math.round(u.max * q.hp));
    if (q.ab !== undefined) u.ab = q.ab;
    if (q.pw !== undefined && u.augs) u.augs.forEach(function (p) { p.t = q.pw; });
    if (q.down) kill(b, u, null);
  });
  squadInfo(b);
  return b;
};

/* cover and hazards on a stretch of ground: the whole field when the drop starts, or a strip of new ground later.
   frac is its size against a starting field; pts are spots kept clear (the camps, and on new ground the squad) */
function dress(b, x0, y0, x1, y1, pts, frac) {
  var rng = b.rng, env = b.envd, w = x1 - x0, h = y1 - y0, i, n, tries, ok;
  var big = b.env === 'ruins' || b.env === 'wreck';
  var nOb = Math.round((env.cover[0] + Math.floor(rng() * (env.cover[1] - env.cover[0] + 1))) * frac);
  tries = 0; n = 0;
  while (n < nOb && tries < 3000) {
    tries++;
    var o = { x: x0 + 40 + rng() * (w - 80), y: y0 + 40 + rng() * (h - 80), r: (big ? 15 : 11) + rng() * (big ? 13 : 12), v: Math.floor(rng() * 1000) };
    ok = true;
    for (i = 0; i < b.obst.length; i++) if (dist(o, b.obst[i]) < o.r + b.obst[i].r + 28) ok = false;
    for (i = 0; i < pts.length; i++) if (dist(o, pts[i]) < 46 + o.r) ok = false;
    if (ok) { b.obst.push(o); n++; }
  }
  /* hazards */
  if (env.hazard === 'vent') {
    tries = 0; n = 0; var nv = Math.round(6 * frac);
    while (n < nv && tries < 500) {
      tries++;
      var v = { x: x0 + 90 + rng() * (w - 180), y: y0 + 90 + rng() * (h - 180), t: 3 + rng() * 8, every: 7 + rng() * 4 };
      ok = true;
      for (i = 0; i < pts.length; i++) if (dist(v, pts[i]) < 150) ok = false;
      for (i = 0; i < b.vents.length; i++) if (dist(v, b.vents[i]) < 170) ok = false;
      if (ok) { b.vents.push(v); n++; }
    }
  }
  if (env.hazard === 'toxic') {
    tries = 0; n = 0; var nt = Math.round(7 * frac);
    while (n < nt && tries < 500) {
      tries++;
      var z = { x: x0 + 80 + rng() * (w - 160), y: y0 + 80 + rng() * (h - 160), r: 38 + rng() * 26, dps: 7, dtype: 'acid', side: -1, kind: 'toxic', perm: true, t: 0, dur: 1 };
      ok = true;
      for (i = 0; i < b.zones.length; i++) if (dist(z, b.zones[i]) < z.r + b.zones[i].r + 60) ok = false;
      if (frac < 1) for (i = 0; i < pts.length; i++) if (dist(z, pts[i]) < z.r + 70) ok = false;      /* new ground keeps its pools off the camps and the squad */
      if (ok) { b.zones.push(z); n++; }
    }
  }
  /* puffballs and lightning towers go off on a timer; gravity wells pull all the time */
  var hzs = { spore: { n: 6, gap: 170 }, pylon: { n: 5, gap: 200 }, well: { n: 3, gap: 300 } }[env.hazard];
  if (hzs) {
    tries = 0; n = 0; var nh = Math.round(hzs.n * frac);
    while (n < nh && tries < 500) {
      tries++;
      var hz = { k: env.hazard, x: x0 + 100 + rng() * (w - 200), y: y0 + 100 + rng() * (h - 200), t: 2 + rng() * 7, every: 0, r: 0 };
      if (hz.k === 'spore') hz.every = 9 + rng() * 4;
      else if (hz.k === 'pylon') hz.every = 8 + rng() * 3;
      else hz.r = 115 + rng() * 30;
      ok = true;
      for (i = 0; i < pts.length; i++) if (dist(hz, pts[i]) < (hz.r || 60) + 90) ok = false;
      for (i = 0; i < b.haz.length; i++) if (dist(hz, b.haz[i]) < hzs.gap) ok = false;
      if (ok) { b.haz.push(hz); n++; }
    }
  }
}

/* ------------------------------------------------------------------ new ground */
/* a won field can open up, one strip of D.GROW at a time, on the zone types that take ground */
Sim.canGrow = function (b) {
  return (b.type === 'clear' || b.type === 'demolish' || b.type === 'boss') && b.grown < D.GROW.length && b.phase === 'fight' && b.alive0 > 0 && b.extractT < 0;
};
function grow(b) {
  var st = D.GROW[b.grown], rng = b.rng, ox = b.W, oy = b.H, pts = [], minD = 300, tries = 0, p, ok, i, k;
  b.W += st.dx; b.H += st.dy; b.grown++; b.secured = true;
  var x0 = st.dx ? ox : 0, y0 = st.dx ? 0 : oy, x1 = b.W, y1 = b.H;
  while (pts.length < st.camps && tries < 3000) {
    tries++;
    p = { x: x0 + 110 + rng() * (x1 - x0 - 220), y: y0 + 100 + rng() * (y1 - y0 - 200) };
    ok = true;
    for (i = 0; i < pts.length; i++) if (dist(p, pts[i]) < minD) ok = false;
    if (ok) pts.push(p);
    if (tries % 300 === 0) minD *= 0.9;
  }
  /* the nearest camp wakes first; the farthest holds a structure, as a cleared zone's camps do */
  pts.sort(function (q, r) { return hyp(q.x - b.cx, q.y - b.cy) - hyp(r.x - b.cx, r.y - b.cy); });
  /* the d20: T.megaRoll or more sets an elite in the farthest camp to mega evolve when that camp wakes, and a natural 20 one in the camp
     before it too. A Mega's camp holds T.megaCamp of its usual escort. The die always comes off the seeded roll, so a roll forced
     through spec.d20 (for the checks) leaves everything after it the same */
  var r20 = 1 + Math.floor(rng() * 20), roll = b.rollQ.length ? b.rollQ.shift() : r20, MG = D.MEGA[b.faction], ma;
  var megas = !MG ? 0 : Math.min(pts.length, roll >= T.megaTwin ? 2 : roll >= T.megaRoll ? 1 : 0);
  b.rolls.push(roll);
  fx(b, { k: 'd20', x: b.cx, y: b.cy - 86, n: roll, mega: megas });
  var budget = b.budget1 * T.growBudget * (1 + T.growStep * (b.grown - 1));
  for (k = 0; k < pts.length; k++) {
    var ci = b.camps.length, share = budget / pts.length * (0.8 + 0.4 * rng()), mega = k >= pts.length - megas;
    b.camps.push({ x: pts[k].x, y: pts[k].y, awake: false, wakeAt: b.t + T.growWake + k * T.growWakeEvery, ground: b.grown, mega: mega });
    if (k === pts.length - 1) makeEnemy(b, b.fac.struct, pts[k].x, pts[k].y, ci);
    if (mega) { ma = rng() * 6.283; makeEnemy(b, MG.key, clamp(pts[k].x + Math.cos(ma) * 36, 30, b.W - 30), clamp(pts[k].y + Math.sin(ma) * 36, 30, b.H - 30), ci).megaSet = true; share *= T.megaCamp; }
    fillCamp(b, ci, share);
    fx(b, { k: 'ring', x: pts[k].x, y: pts[k].y, r: 90, c: '#ffb347' });
  }
  dress(b, x0, y0, x1, y1, pts.concat(troopers(b)), (x1 - x0) * (y1 - y0) / (W * H));
  b.timeout = Math.max(b.timeout, b.t) + T.growTime;
  b.stats.grown = b.grown;
  fx(b, { k: 'text', x: b.cx, y: b.cy - 40, s: 'NEW GROUND TO THE ' + st.side.toUpperCase(), c: '#ffb347' });
  /* Fleet backs the push the way it backs a beaten wave: command points, and a supply drop beside the squad */
  b.cp = Math.min(b.cpMax, b.cp + T.growCp);
  var sa = rng() * 6.283;
  dropItem(b, clamp(b.cx + Math.cos(sa) * 60, 30, b.W - 30), clamp(b.cy + Math.sin(sa) * 60, 30, b.H - 30), null);
  fx(b, { k: 'text', x: b.cx, y: b.cy - 62, s: '+' + T.growCp + ' CP', c: '#7fe1ff' });
}
/* every hostile is down after a push: field experience for everyone standing; the pay comes in the debrief */
function groundTaken(b) {
  b.groundClear = b.grown;
  for (var i = 0; i < b.units.length; i++) { var u = b.units[i]; if (u.alive && u.kind === 'trooper') fieldXp(b, u, T.fieldWave); }
  fx(b, { k: 'text', x: b.cx, y: b.cy - 40, s: 'NEW GROUND TAKEN', c: '#6fd69a' });
}

function pickUnit(b, left, noCat) {
  var us = b.fac.units, keys = Object.keys(us), tot = 0, list = [], i, d;
  var catOk = !noCat && (b.cats || 0) < (b.tier >= T.catCap2 ? 2 : T.catCap);
  for (i = 0; i < keys.length; i++) {
    d = us[keys[i]];
    if (d.ai === 'struct' || d.boss || !d.w || d.min > b.tier || d.cost > left) continue;
    if (d.evoAura && !catOk) continue;
    list.push(keys[i]); tot += d.w;
  }
  if (!list.length) return null;
  var r = b.rng() * tot;
  for (i = 0; i < list.length; i++) { r -= us[list[i]].w; if (r <= 0) return list[i]; }
  return list[list.length - 1];
}

function fillCamp(b, ci, share) {
  var c = b.camps[ci], guard = 0;
  while (share > 0.9 && guard++ < 60) {
    var k = pickUnit(b, share + 0.5);
    if (!k) break;
    var a = b.rng() * 6.283, rr = 34 + b.rng() * 60;
    makeEnemy(b, k, clamp(c.x + Math.cos(a) * rr, 20, b.W - 20), clamp(c.y + Math.sin(a) * rr, 20, b.H - 20), ci);
    share -= b.fac.units[k].cost;
  }
}

function makeEnemy(b, key, x, y, camp) {
  var d = b.fac.units[key], tier = b.tier;
  var hs = (1 + T.hpTier * (tier - 1)) * (d.boss ? T.bossHp : T.enemyHp), ds = (1 + T.dmgTier * (tier - 1)) * (d.boss ? T.bossDmg : T.enemyDmg) * b.diff.dmg;
  var sh = b.wx.noShield ? 0 : (d.shield || 0) * hs;
  var u = {
    id: b.nextId++, side: 1, kind: d.ai === 'struct' ? 'struct' : 'enemy', key: key, name: d.name, d: d,
    x: x, y: y, hx: x, hy: y, r: d.r, a: b.rng() * 6.283,
    hp: d.hp * hs, max: d.hp * hs, armor: d.armor, shield: sh, shieldMax: sh,
    spd: d.spd, range: d.range, dmg: d.dmg * ds, rate: d.rate, dtype: d.dtype, aoe: d.aoe || 0,
    acc: 0.8, ai: d.ai, melee: d.range > 0 && d.range <= 30, lob: d.lob, cost: d.cost, boss: d.boss, prio: d.prio || 1,
    boom: d.boom ? { dmg: d.boom.dmg * ds, rad: d.boom.rad, dtype: d.boom.dtype } : null,
    cd: b.rng() * 1.5, camp: camp, idle: camp >= 0 && !b.camps[camp].awake, alive: true,
    stun: 0, slowT: 0, markT: 0, tauntT: 0, burnT: 0, burn: 0, hitT: -99,
    spT: d.spawn ? d.spawn.every * (0.4 + b.rng() * 0.6) : 0, spCap: 0, bt: 4 + b.rng() * 5, sp: null
  };
  if (d.specials) u.sp = d.specials.map(function (s) { return { s: s, t: s.cd * (0.5 + b.rng() * 0.5) }; });
  if (d.cone) { u.cone = d.cone; u.burnBase = (d.burn || 4) * ds; u.ds = 1; }      /* a Torchbearer: a cone of fire that leaves its targets burning */
  if (d.evoAura) b.cats = (b.cats || 0) + 1;
  b.units.push(u);
  return u;
}

function makeTrooper(b, tr, x, y) {
  var c = D.CLASSES[tr.cls], trait = D.TRAITS[tr.trait] || {}, ups = b.ups;
  var lv = tr.lvl || 1, bd = Sim.build(tr);
  bd.nerve += b.boon.nerve || 0;
  var hp = c.hp * (1 + T.lvlHp * (lv - 1)) * D.upMul.plate(ups) * (trait.hp || 1) * bd.hp * (b.boon.hp || 1);
  var dm = c.dmg * (1 + T.lvlDmg * (lv - 1)) * D.upMul.arm(ups) * bd.dmg * (b.boon.dmg || 1);
  var u = {
    id: b.nextId++, side: 0, kind: 'trooper', key: tr.cls, cls: tr.cls, c: c, tr: tr, name: tr.name, lvl: lv,
    x: x, y: y, r: c.big ? 15 : 8, a: 0,
    hp: hp, max: hp, armor: bd.heavy ? 'armored' : c.armor, shield: 0, shieldMax: 0,
    spd: c.spd * (trait.spd || 1) * bd.spd, range: c.range * (trait.range || 1) * (c.melee ? 1 : bd.range), dmg: dm, ds: dm / c.dmg,
    rate: c.rate * (trait.rate || 1) * bd.rate, dtype: c.dtype, aoe: (c.aoe || 0) * bd.aoe, acc: clamp(c.acc + bd.acc, 0.3, 1),
    melee: !!c.melee, lob: c.lob, cone: c.cone, dr: c.dr || 0,
    m: mods(b.env, b.weather, trait.ignore), vs: trait.vs === b.faction ? 1.2 : 1,
    cd: 0.3 + b.rng() * 0.5, ab: c.ab.cd * (0.3 + 0.4 * b.rng()), abMax: c.ab.cd * (lv >= 3 ? 0.75 : 1) * bd.cd,
    alive: true, stun: 0, slowT: 0, markT: 0, burnT: 0, burn: 0, buffT: 0, hitT: -99,
    meds: Math.min(T.medCarry, tr.meds || 0), medT: 0, svcT: 0, svc: 0, svcAdd: 0,
    kills: 0, kb: {}, bossKills: 0, evac: false, dealt: 0, healed: 0, revived: 0, revive: tr.cls === 'medic' ? (lv >= 3 ? 1 : 0) + (bd.revive || 0) : 0, retT: 0, tgt: null,
    bd: bd, pd: 1, pt: bd.taken, shakeT: 0, steelT: 0, furyT: 0, calm: false, sw: false, born: b.t,
    order: b.stance === 'hold' ? 'hold' : 'push', own: false, ward: null, go: false, goT: 0,
    off: tr.off || 0, officer: (tr.off || 0) > 0, aug: null, augs: null, wardT: 0, rallyT: 0, rose: false
  };
  /* a shield from the shield slot: it lands full, and comes back after a while out of fire */
  if (bd.shield > 0) { u.shieldMax = u.shield = hp * Math.min(1, bd.shield); u.shWait = Math.max(0.5, bd.shWait || 4); u.shRegen = bd.shRegen || 0.08; }
  /* a second class's ability from cross-training, with the trooper's general feats only, on its own clock */
  if (tr.x2 && D.CLASSES[tr.x2] && tr.x2 !== tr.cls && D.CROSS_NO.indexOf(tr.x2) < 0 && tr.cls !== 'walker') {
    u.c2 = D.CLASSES[tr.x2];
    u.bd2 = Sim.build(tr, { feats: (tr.feats || []).filter(function (f) { return D.FEATS[f] && !D.FEATS[f].cls; }) });
    u.ab2Max = u.c2.ab.cd * T.crossCd * u.bd2.cd; u.ab2 = u.ab2Max * 0.5;
  }
  /* fitting evolutions: Armory I, Plating I and II, the Walker bay */
  var F = D.FIT_NUM;
  if (fev(b, 'arm1', 1)) u.acc = Math.min(1, u.acc + F.acc);
  if (fev(b, 'arm1', 2) && !u.melee) u.range *= F.range;
  if (fev(b, 'plate1', 1)) u.dr = 1 - (1 - u.dr) * F.taken1;
  if (fev(b, 'plate2', 1)) u.dr = 1 - (1 - u.dr) * F.taken2;
  if (fev(b, 'plate2', 2)) { var sh0 = u.max * F.shell; u.shieldMax += sh0; u.shield += sh0; if (!u.shWait) { u.shWait = 4; u.shRegen = 0.08; } }
  if (u.cls === 'walker' && fev(b, 'walker', 1)) u.hp = u.max = u.max * F.walkerHp;
  if (u.cls === 'walker' && fev(b, 'walker', 2)) u.abMax *= F.walkerCd;
  if (b.aid.medevac) { u.hp = u.max = u.max * T.medevacHp; }
  /* everyone carries augments; level and commission decide how many */
  if (tr.aug && tr.aug.length) fitAugments(b, u, tr.aug.slice(0, D.augSlots(lv, u.off)));
  b.units.push(u);
  b.deployed.push(u);
  return u;
}

/* officers only: implants change the trooper for good, powers get their own cooldown clocks */
function fitAugments(b, u, ids) {
  var A = D.AUGMENTS, a;
  u.aug = {}; u.augs = [];
  for (var i = 0; i < ids.length; i++) {
    a = A[ids[i]];
    if (!a || u.aug[ids[i]]) continue;
    u.aug[ids[i]] = a;
    if (a.cd) u.augs.push({ id: ids[i], t: a.cd * (0.25 + 0.3 * b.rng()) });
  }
  if (u.aug.plating) { a = A.plating; u.hp = u.max = u.max * a.hp; u.dr = 1 - (1 - u.dr) * (1 - a.dr); }
  if (u.aug.reflex) { a = A.reflex; u.rate *= a.rate; u.spd *= a.spd; u.abMax *= a.ab; }
  if (u.aug.oracle) { a = A.oracle; u.range *= a.range; u.acc = Math.min(1, u.acc + a.acc); }
  if (u.aug.barrier) addBarrier(u);
}
/* Kinetic Barrier: a shield of its own on top of any from the shield slot, quicker to come back */
function addBarrier(u) {
  var a = D.AUGMENTS.barrier, add = u.max * a.shield;
  u.shieldMax = (u.shieldMax || 0) + add; u.shield = (u.shield || 0) + add;
  u.shWait = u.shWait ? Math.min(u.shWait, a.wait) : a.wait; u.shRegen = Math.max(u.shRegen || 0, a.regen);
}

function awakeNear(b, p, rad) {
  var n = 0, us = b.units;
  for (var i = 0; i < us.length; i++) { var o = us[i]; if (o.alive && o.side === 1 && !o.hidden && !o.idle && dist(p, o) - o.r <= rad) n++; }
  return n;
}

function powerText(b, u, a) { b.stats.powers++; fx(b, { k: 'text', x: u.x, y: u.y - 26, s: a.name, c: a.color }); }

/* runs every step for a trooper who carries augments */
function augStep(b, u, dt, R) {
  var A = D.AUGMENTS, us = b.units, i, j, o, a, p, used, list, best, h;
  if (u.aug.nanite) {
    a = A.nanite;
    for (i = 0; i < us.length; i++) {
      o = us[i];
      if (!o.alive || o.kind !== 'trooper' || o.hp >= o.max || dist(u, o) > a.rad) continue;
      h = Math.min(o.max - o.hp, a.heal * dt); o.hp += h;
      if (o !== u) u.healed += h;
    }
  }
  if (u.aug.regen && u.hp < u.max && b.t - u.hitT > A.regen.wait) u.hp = Math.min(u.max, u.hp + u.max * A.regen.rate * dt);
  /* auras that mark who is in reach until a moment from now: range, ability recharge, turret and Strider rate of fire */
  if (u.aug.overwatch || u.aug.fabricator || u.aug.mechlink) {
    for (i = 0; i < us.length; i++) {
      o = us[i];
      if (!o.alive || o.side !== 0) continue;
      h = dist(u, o);
      if (o.kind === 'trooper') {
        if (u.aug.overwatch && h <= A.overwatch.rad) o.owT = b.t + 0.3;
        if (u.aug.fabricator && h <= A.fabricator.rad) o.fabT = b.t + 0.3;
      }
      if (u.aug.mechlink && h <= A.mechlink.rad && (o.kind === 'turret' || o.cls === 'walker')) o.linkT = b.t + 0.3;
    }
  }
  for (j = 0; j < u.augs.length; j++) {
    p = u.augs[j];
    p.t -= dt;
    if (p.t > 0) continue;
    a = A[p.id]; used = false;
    switch (p.id) {
      case 'arc':
        best = nearest(b, u, 1, a.range, function (e) { return !e.idle; });
        if (best) {
          var from = u, seen = {}, n = 0;
          while (best && n < a.jumps) {
            fx(b, { k: 'tracer', x1: from.x, y1: from.y, x2: best.x, y2: best.y, c: a.color, w: 3, m: 1 });
            fx(b, { k: 'boom', x: best.x, y: best.y, r: 14, c: 'energy' });
            seen[best.id] = 1; n++;
            if (!best.boss && best.kind !== 'struct') best.stun = Math.max(best.stun, a.stun);
            hit(b, u, best, a.dmg * u.ds, 'energy');
            from = best;
            best = nearest(b, from, 1, a.hop, function (e) { return !e.idle && !seen[e.id]; });
          }
          used = true;
        }
        break;
      case 'aegis':
        if (awakeNear(b, u, 340) > 0) {
          list = []; var hurt = false;
          for (i = 0; i < us.length; i++) { o = us[i]; if (o.alive && o.kind === 'trooper' && dist(u, o) <= a.rad) { list.push(o); if (o.hp < o.max * 0.55) hurt = true; } }
          if (hurt) {
            for (i = 0; i < list.length; i++) list[i].wardT = a.dur;
            fx(b, { k: 'ring', x: u.x, y: u.y, r: a.rad, c: a.color }); used = true;
          }
        }
        break;
      case 'rally':
        var heat = awakeNear(b, u, 300);
        if (heat >= 4 || (heat > 0 && b.lost > 0) || nearest(b, u, 1, 320, function (e) { return e.boss && !e.idle; })) {
          for (i = 0; i < us.length; i++) { o = us[i]; if (o.alive && o.kind === 'trooper' && dist(u, o) <= a.rad) { o.rallyT = a.dur; o.slowT = 0; } }
          fx(b, { k: 'ring', x: u.x, y: u.y, r: a.rad, c: a.color }); used = true;
        }
        break;
      case 'oracle':
        list = [];
        for (i = 0; i < us.length; i++) { o = us[i]; if (o.alive && o.side === 1 && !o.hidden && !o.idle && o.markT <= 0 && o.hp > 60 && dist(u, o) - o.r <= R * 1.4) list.push(o); }
        if (list.length) {
          list.sort(function (x, y) { return y.hp - x.hp || x.id - y.id; });
          for (i = 0; i < Math.min(a.marks, list.length); i++) { list[i].markT = a.dur; fx(b, { k: 'mark', x: list[i].x, y: list[i].y }); }
          used = true;
        }
        break;
      case 'gravity':
        best = null; var bn = 2;
        for (i = 0; i < us.length; i++) {
          o = us[i];
          if (!o.alive || o.side !== 1 || o.hidden || o.idle || o.kind !== 'enemy' || o.boss || dist(u, o) > a.range) continue;
          var c = countNear(b, o, 1, a.rad);
          if (c > bn) { bn = c; best = o; }
        }
        if (best) {
          var gx = best.x, gy = best.y;
          for (i = 0; i < us.length; i++) {
            o = us[i];
            if (!o.alive || o.side !== 1 || o.hidden || o.kind !== 'enemy' || o.boss) continue;
            if (hyp(o.x - gx, o.y - gy) > a.rad) continue;
            o.x = gx + (o.x - gx) * 0.3; o.y = gy + (o.y - gy) * 0.3;
            o.slowT = Math.max(o.slowT, a.slow);
            hit(b, u, o, a.dmg * u.ds, 'energy');
          }
          fx(b, { k: 'ring', x: gx, y: gy, r: a.rad, c: a.color });
          fx(b, { k: 'blink', x: gx, y: gy });
          used = true;
        }
        break;
      case 'orbital':      /* the toughest awake hostile in sight with no trooper close to it */
        best = null; h = 0;
        for (i = 0; i < us.length; i++) {
          o = us[i];
          if (!o.alive || o.side !== 1 || o.hidden || o.idle || o.psiT > 0 || dist(u, o) - o.r > R * 1.3) continue;
          if (nearest(b, o, 0, a.clear, isTrooper)) continue;
          if (o.hp + o.shield > h) { h = o.hp + o.shield; best = o; }
        }
        if (best) { strike(b, { k: 'spot', x: best.x, y: best.y, rad: a.rad, dmg: a.dmg * u.ds, delay: 1.2, dur: 0.6, side: 0, ff: 0, src: u }); fx(b, { k: 'mark', x: best.x, y: best.y }); used = true; }
        break;
      case 'plasma':
        if (awakeNear(b, u, a.rad) >= a.need) {
          fx(b, { k: 'ring', x: u.x, y: u.y, r: a.rad, c: a.color }); fx(b, { k: 'boom', x: u.x, y: u.y, r: a.rad * 0.6, c: 'energy' });
          for (i = 0; i < us.length; i++) { o = us[i]; if (o.alive && o.side === 1 && !o.hidden && !o.boss && o.kind !== 'struct' && dist(u, o) - o.r <= a.rad) o.stun = Math.max(o.stun, a.stun); }
          blast(b, u.x, u.y, a.rad, a.dmg * u.ds, 'energy', 0, 0, u);
          used = true;
        }
        break;
      case 'cryo':
        best = null; var cn = a.need - 1;
        for (i = 0; i < us.length; i++) {
          o = us[i];
          if (!o.alive || o.side !== 1 || o.hidden || o.idle || o.kind === 'struct' || dist(u, o) > a.range) continue;
          var cc = countNear(b, o, 1, a.rad);
          if (cc > cn) { cn = cc; best = o; }
        }
        if (best) {
          for (i = 0; i < us.length; i++) {
            o = us[i];
            if (!o.alive || o.side !== 1 || o.hidden || o.kind === 'struct' || dist(best, o) - o.r > a.rad) continue;
            if (!o.boss) o.stun = Math.max(o.stun, a.stun);
            o.slowT = Math.max(o.slowT, a.stun + a.slow);
            hit(b, u, o, a.dmg * u.ds, 'energy');
          }
          fx(b, { k: 'ring', x: best.x, y: best.y, r: a.rad, c: a.color }); fx(b, { k: 'tracer', x1: u.x, y1: u.y, x2: best.x, y2: best.y, c: a.color, w: 2.4, m: 1 });
          used = true;
        }
        break;
      case 'cloak':
        if (u.hp < u.max * a.at && awakeNear(b, u, 220) > 0) {
          u.cloakT = b.t + a.dur;
          for (i = 0; i < us.length; i++) if (us[i].tgt === u && us[i].side === 1) us[i].tgt = null;
          fx(b, { k: 'blink', x: u.x, y: u.y }); used = true;
        }
        break;
      case 'adrenal':
        if (u.hp < u.max * a.at && awakeNear(b, u, 300) > 0) {
          u.hp = Math.min(u.max, u.hp + u.max * a.heal); u.buffT = Math.max(u.buffT, a.dur);
          fx(b, { k: 'text', x: u.x, y: u.y - 14, s: '+' + Math.round(u.max * a.heal), c: '#6fd69a' }); used = true;
        }
        break;
    }
    if (used) { p.t = a.cd; powerText(b, u, a); }
    else p.t = 0.4;
  }
}

function makeTurret(b, x, y, big, owner) {
  var u = {
    id: b.nextId++, side: 0, kind: 'turret', key: big ? 'sentrypod' : 'sentry', name: 'Sentry', owner: owner || null,
    x: x, y: y, r: big ? 12 : 8, a: 0, hp: big ? 170 : 85, max: big ? 170 : 85, armor: 'armored', shield: 0, shieldMax: 0,
    spd: 0, range: big ? 275 : 230, dmg: (big ? 9 : 7) * (owner ? owner.ds * owner.bd.heal : 1), rate: big ? 3.5 : 3, dtype: 'pierce', aoe: 0, acc: 0.85,
    cd: 0.4, life: big ? D.SUPPORT.sentry.life : 20, alive: true, stun: 0, slowT: 0, markT: 0, burnT: 0, burn: 0, buffT: 0, hitT: -99, vs: 1
  };
  u.life0 = u.lifeMax = u.life; u.ext = 0;      /* the first life, and what Engineers have added to it */
  b.units.push(u);
  return u;
}

/* a turret from a pod: the rocket, flame and arc turrets, and the Weather Machine. m: the call-in's power */
function podTurret(b, p) {
  var k = p.tk, t = D.TURRETS[k], s = D.SUPPORT[p.call] || {}, m = p.mul || 1, life = s.life || 40;
  var u = makeTurret(b, p.x, p.y, true, null);
  u.key = k; u.name = t.name; u.call = p.call; u.ds = 1; u.r = 12;
  u.hp = u.max = t.hp * m; u.range = t.range; u.dmg = t.dmg * m; u.rate = t.rate; u.dtype = t.dtype || 'kinetic';
  u.aoe = t.aoe || 0; u.acc = t.acc || 0.85; u.lob = t.lob; u.cone = t.cone;
  if (k === 'rocket') { if (p.e1) u.aoe *= 1.5; if (p.e2) { u.range *= 1.25; u.rate *= 1.4; life *= 1.5; } }      /* Cluster warheads, Seeker racks */
  if (k === 'flame') { u.burnBase = t.burn || 4; u.burnMul = p.e1 ? 2 : 1; if (p.e2) { u.cone *= 1.5; u.hp = u.max = u.max * 1.6; } }      /* Napalm feed, Firewall */
  if (k === 'arc') { u.jumps = t.jumps + (p.e1 ? 2 : 0); u.stunT = p.e2 ? 2 : t.stun; if (p.e2) u.dmg *= 1.4; }      /* Capacitor bank, Overload */
  if (k === 'weather') {      /* the sky clears while it stands; Storm caller, Long cycle */
    u.storm = !!p.e1; u.stT = 1; u.bolt = t.bolt * m;
    if (p.e2) { u.hp = u.max = u.max * 1.6; life *= 1.6; }
    b.wxMachine = u;
    if (b.weather !== 'clear') { setWeather(b, 'clear'); fx(b, { k: 'text', x: u.x, y: u.y - 30, s: 'Sky cleared', c: '#7fe1ff' }); }
  }
  u.life = u.life0 = u.lifeMax = life;
  return u;
}

/* change the weather in the middle of a drop: every penalty, the wind, and each trooper's own share of it */
function setWeather(b, k) {
  var wx = D.WEATHER[k];
  b.weather = k; b.wx = wx;
  b.energyMul = (b.envd.energy || 1) * (wx.energy || 1);
  b.emods = mods(b.env, k, b.fac.ignore); b.pmods = mods(b.env, k, []);
  b.wind = wx.wind ? b.wind0 : null;
  for (var i = 0; i < b.units.length; i++) { var u = b.units[i]; if (u.kind === 'trooper') u.m = mods(b.env, k, (D.TRAITS[u.tr.trait] || {}).ignore); }
}
Sim.setWeather = setWeather;

/* a Drone Rigger's gun drone: a small flying turret that follows its owner */
function makeDrone(b, owner, k) {
  var u = makeTurret(b, owner.x - Math.cos(owner.a) * 10, owner.y - Math.sin(owner.a) * 10, false, owner), bd = owner.bd;
  u.key = 'drone'; u.name = 'Drone'; u.follow = owner; u.slot = k; u.r = 6; u.armor = 'light';
  u.hp = u.max = 60 * (bd.droneHp || 1); u.range = 200; u.rate = 3; u.dmg = 6 * owner.ds * bd.heal;
  u.dtype = bd.arcDrone ? 'energy' : 'kinetic';
  u.life = u.lifeMax = 18 + bd.abDur;
  return u;
}

/* ------------------------------------------------------------------ the Colonial Guard
   The sector garrison's soldiers, dropped by the Colonial Guard call-in: two riflemen and a gunner, a medic with Field medic.
   They stand on the squad's side, so hostiles shoot them too; they hold near their pod (D.SUPPORT.allies.leash), shoot the
   nearest awake hostile, and leave when their time is up. Veterans: half again as tough and as long, 30% harder hitting. */
function makeAlly(b, k, x, y, p) {
  var d = D.ALLIES[k], s = D.SUPPORT.allies, m = (p.mul || 1) * (1 + T.allyTier * (b.tier - 1)), vet = p.e2;
  var hp = d.hp * m * (vet ? 1.5 : 1), life = (p.life || s.life) * (vet ? 1.5 : 1);
  var u = {
    id: b.nextId++, side: 0, kind: 'ally', key: k, name: d.name, d: d, call: p.call || 'allies',
    x: x, y: y, hx: x, hy: y, px: p.x, py: p.y, r: d.r, a: -1.5708, hp: hp, max: hp, armor: d.armor, shield: 0, shieldMax: 0,
    spd: d.spd, range: d.range, dmg: d.dmg * m * (vet ? 1.3 : 1), rate: d.rate, dtype: d.dtype, aoe: 0, acc: d.acc, melee: false,
    heal: d.heal ? d.heal * m : 0, healR: d.healR || 0, leash: p.leash || s.leash, prio: 1, cost: 0,
    cd: 0.4 + b.rng() * 0.6, alive: true, stun: 0, slowT: 0, markT: 0, tauntT: 0, burnT: 0, burn: 0, buffT: 0, hitT: -99, life: life, lifeMax: life
  };
  b.units.push(u);
  return u;
}
function landAllies(b, p) {
  var team = D.ALLY_TEAM.concat(p.e1 ? ['medic'] : []), n = team.length;
  for (var i = 0; i < n; i++) {
    var a = i / n * 6.283 + 0.4;
    makeAlly(b, team[i], clamp(p.x + Math.cos(a) * 30, 14, b.W - 14), clamp(p.y + Math.sin(a) * 30, 14, b.H - 14), p);
  }
  fx(b, { k: 'text', x: p.x, y: p.y - 34, s: 'COLONIAL GUARD', c: '#ffb347' });
}
/* the local militia, from a world whose people are Allied with the company's base there: they come in with the squad,
   hold the landing zone (D.FOB.militiaLeash) and go home when their time is up. Their kills count as 'militia' */
function landMilitia(b, p) {
  var team = D.MILITIA_TEAM, n = team.length;
  for (var i = 0; i < n; i++) {
    var a = i / n * 6.283 + 1.2;
    makeAlly(b, team[i], clamp(p.x + Math.cos(a) * 52, 14, b.W - 14), clamp(p.y + Math.sin(a) * 52, 14, b.H - 14), { x: p.x, y: p.y, call: 'militia', life: D.FOB.militiaLife, leash: D.FOB.militiaLeash });
  }
  fx(b, { k: 'text', x: p.x, y: p.y + 44, s: 'LOCAL MILITIA', c: '#9be37a' });
}
Sim.landMilitia = landMilitia;
Sim.makeAlly = makeAlly;
function allyAI(b, u, dt) {
  u.moving = false; u.healTgt = null;
  var R = effRange(b, u), home = { x: u.px, y: u.py }, far = dist(u, home), i, v, tgt = null, d;
  if (u.heal) {      /* a medic: the most hurt guard or trooper in reach first, then the fight */
    var best = null, br = 0.9;
    for (i = 0; i < b.units.length; i++) {
      v = b.units[i];
      if (!v.alive || v.side !== 0 || (v.kind !== 'trooper' && v.kind !== 'ally') || dist(u, v) > u.healR + 140) continue;
      if (v.hp / v.max < br) { br = v.hp / v.max; best = v; }
    }
    if (best) {
      if (dist(u, best) > u.healR * 0.6 && dist(best, home) < u.leash + 120) moveTo(b, u, best.x, best.y, dt, 1);
      if (dist(u, best) <= u.healR) { best.hp = Math.min(best.max, best.hp + u.heal * dt); u.healTgt = best; }
    }
  }
  tgt = nearest(b, u, 1, R + 160, function (e) { return !e.idle && dist(e, home) < u.leash + R; }) || nearest(b, u, 1, R, null);
  if (tgt) {
    d = dist(u, tgt) - tgt.r;
    if (!u.healTgt && d > R * 0.9 && far < u.leash) moveTo(b, u, tgt.x, tgt.y, dt, 1);
    else if (far > u.leash) moveTo(b, u, home.x, home.y, dt, 1);
    if (d <= R) fire(b, u, tgt);
  } else if (!u.healTgt && hyp(u.hx - u.x, u.hy - u.y) > 6) moveTo(b, u, u.hx, u.hy, dt, 0.7);
}

/* the trooper with the best drop, for mission honors: damage, healing, revives and kills */
Sim.mvp = function (b) {
  var best = null, bs = 0;
  (b.deployed || []).forEach(function (u) { var s = (u.dealt || 0) + 1.5 * (u.healed || 0) + 120 * (u.revived || 0) + 20 * (u.kills || 0); if (s > bs) { bs = s; best = u; } });
  return best;
};

/* ------------------------------------------------------------------ helpers */
function effRange(b, u) {
  if (u.melee) return u.range + u.r;
  var ow = u.owT > b.t ? D.AUGMENTS.overwatch.range : 1;      /* Overwatch Link */
  if (u.cone) return u.range * (b.wx.flame || 1) * ow;
  var m;
  if (u.side === 0) {
    m = u.m ? u.m.range : b.pmods.range;
    if (m < 1 && b.spotter) m = (1 + m) / 2;
  } else m = b.emods.range;
  return u.range * m * ow;
}
Sim.effRange = effRange;

function spdOf(b, u) {
  var m = u.side === 0 ? (u.m ? u.m.spd : b.pmods.spd) : b.emods.spd;
  var s = u.spd * m;
  if (u.slowT > 0) s *= 0.65;
  if (u.inPool) s *= 0.65;
  return s;
}

function moveTo(b, u, x, y, dt, mul) {
  var dx = x - u.x, dy = y - u.y, d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1) return;
  var s = spdOf(b, u) * (mul || 1) * dt;
  if (s > d) s = d;
  u.x += dx / d * s; u.y += dy / d * s;
  u.a = Math.atan2(dy, dx); u.moving = true;
}

function nearest(b, u, side, maxD, pred) {
  var best = null, bd = maxD, us = b.units;
  for (var i = 0; i < us.length; i++) {
    var o = us[i];
    if (!o.alive || o.side !== side || o.hidden || (o.psiT > 0 && u.side === 0)) continue;      /* the squad leaves a dominated hostile alone */
    if (o.cloakT > b.t && u.side === 1) continue;      /* Cloak Field */
    if (pred && !pred(o)) continue;
    var d = dist(u, o) - o.r;
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}
function notStruct(o) { return o.kind !== 'struct'; }
function isTrooper(o) { return o.kind === 'trooper'; }

function countNear(b, p, side, rad) {
  var n = 0, us = b.units;
  for (var i = 0; i < us.length; i++) { var o = us[i]; if (o.alive && o.side === side && !o.hidden && dist(p, o) - o.r <= rad) n++; }
  return n;
}

function troopers(b) {
  var out = [], us = b.units;
  for (var i = 0; i < us.length; i++) if (us[i].alive && us[i].kind === 'trooper') out.push(us[i]);
  return out;
}

function wake(b, ci) {
  var c = b.camps[ci];
  if (!c || c.awake) return;
  c.awake = true;
  for (var i = 0; i < b.units.length; i++) if (b.units[i].camp === ci) { b.units[i].idle = false; if (b.units[i].megaSet) megaEvolve(b, b.units[i]); }
  fx(b, { k: 'alert', x: c.x, y: c.y });
}

function hit(b, src, tgt, dmg, dtype, o) {
  if (!tgt.alive || dmg <= 0) return 0;
  var layer = tgt.shield > 0 ? 'shield' : tgt.armor;
  var m = D.DMG[dtype][layer];
  if (dtype === 'fire') m *= (b.wx.fire || 1);
  if (dtype === 'energy') m *= b.energyMul;
  if (b.adapt && tgt.side === 1 && dtype === b.adapt.t) m *= 1 - b.adapt.cut;      /* the faction has adapted to this damage */
  if (tgt.markT > 0) m *= 1.35;
  if (tgt.dr) m *= (1 - tgt.dr);
  if (o && o.cover && tgt.cover) m *= (1 - T.coverCut);
  if (src && src.vs && tgt.side === 1) m *= src.vs;
  if (src && src.bd && tgt.side === 1) m *= foeMul(b, src, tgt);
  if (tgt.bd) m *= ownMul(b, tgt);
  if (tgt.wardT > 0) m *= 1 - D.AUGMENTS.aegis.cut;
  if (src && src.rallyT > 0) m *= D.AUGMENTS.rally.dmg;
  if (src && src.kind === 'trooper' && tgt.side === 1) {      /* Tungsten cores, Rail rounds */
    if (layer === 'armored' && fev(b, 'arm2', 1)) m *= D.FIT_NUM.armored;
    else if (layer === 'struct' && fev(b, 'arm2', 2)) m *= D.FIT_NUM.struct;
  }
  var amt = dmg * m;
  if (amt <= 0) return 0;
  if (tgt.side === 1 && (src ? src.side === 0 : b.curCall)) b.stats.dmgT[dtype] = (b.stats.dmgT[dtype] || 0) + Math.min(amt, tgt.hp + Math.max(0, tgt.shield || 0));
  if (tgt.kind === 'trooper') {      /* what hurt the squad, for the after-action advice */
    var st = b.stats, key = src && src.side === 1 ? src.key : 'other';
    st.tookAll += amt; st.took[key] = (st.took[key] || 0) + amt;
  }
  if (tgt.shield > 0) {
    tgt.shield -= amt;
    if (tgt.shield < 0) { tgt.hp += tgt.shield * 0.5; tgt.shield = 0; }
  } else tgt.hp -= amt;
  if (!(o && o.quiet)) {
    tgt.hitT = b.t;
    if (tgt.side === 1 && tgt.camp >= 0 && !b.camps[tgt.camp].awake) wake(b, tgt.camp);
  }
  if (src) src.dealt = (src.dealt || 0) + amt;
  if (src && src.aug && src.aug.leech && src.alive && tgt.side === 1) src.hp = Math.min(src.max, src.hp + amt * D.AUGMENTS.leech.leech);      /* Leech Rounds */
  if (tgt.hp <= 0) kill(b, tgt, src);
  else if (tgt.bd && tgt.bd.second && !tgt.sw && tgt.hp < tgt.max * 0.3) {
    tgt.sw = true; tgt.hp = Math.min(tgt.max, tgt.hp + tgt.max * 0.35);
    fx(b, { k: 'text', x: tgt.x, y: tgt.y - 18, s: 'SECOND WIND', c: '#6fd69a' });
  }
  return amt;
}

function kill(b, u, src) {
  if (!u.alive) return;
  if (u.kind === 'trooper' && u.aug && u.aug.phoenix && !u.rose) {
    var px = D.AUGMENTS.phoenix;
    u.rose = true; u.hp = u.max * px.hp; u.burnT = 0; u.stun = 0; u.wardT = Math.max(u.wardT, 2);
    powerText(b, u, px);
    fx(b, { k: 'boom', x: u.x, y: u.y, r: px.rad, c: 'fire' });
    blast(b, u.x, u.y, px.rad, px.dmg * u.ds, 'fire', 0, 0, u);
    return;
  }
  u.alive = false;
  if (u.carry || u.fetch) dropCarry(b, u);
  if (u.side === 1) {
    b.kills++;
    if (u.boss) b.bossName = u.name;
    if (u.mega) { b.megaKills++; b.megaDown.push(u.name); fx(b, { k: 'text', x: u.x, y: u.y - u.r - 14, s: u.name.toUpperCase() + ' DOWN', c: b.fac.accent }); }
    b.cp = Math.min(b.cpMax, b.cp + T.cpKill * (u.cost || 1) * (fev(b, 'uplink', 2) ? D.FIT_NUM.cpKill : 1));      /* Fleet net */
    var who = src && src.owner ? src.owner : src, kk = b.faction + ':' + u.key;
    b.kb[kk] = (b.kb[kk] || 0) + 1;
    if (who && who.kind === 'trooper') {
      who.kills++; who.kb[kk] = (who.kb[kk] || 0) + 1;
      if (u.boss || u.mega) who.bossKills++;
      if (who.alive && who.bd.adren) who.hp = Math.min(who.max, who.hp + who.max * who.bd.adren);
    } else {
      /* not a trooper's kill: a sentry pod's, or the call-in that is hitting right now */
      var by = src && (src.kind === 'turret' || src.kind === 'ally') && !src.owner ? (src.call || 'sentry') : b.curCall;
      if (by) b.callKills[by] = (b.callKills[by] || 0) + 1;
    }
    if (b.type === 'endless' && who && who.kind === 'trooper') fieldXp(b, who, (u.cost || 1) * T.fieldKill);      /* field experience for the killer */
    /* now and then a supply drop, on every kind of mission; a boss always leaves a power core */
    if (b.rng() < (u.boss || u.mega ? 1 : (u.cost || 1) >= 4 ? T.lootElite : T.lootChance)) dropItem(b, u.x, u.y, u.boss || u.mega ? 'core' : null);
    fx(b, { k: 'die', x: u.x, y: u.y, r: u.r, f: b.faction, s: u.kind === 'struct' || u.boss || u.mega });
    if (u.boom) {
      var bm = u.boom;
      fx(b, { k: 'boom', x: u.x, y: u.y, r: bm.rad, c: bm.dtype });
      blast(b, u.x, u.y, bm.rad, bm.dmg * (u.exploded ? 1 : 0.6), bm.dtype, 1, 0, null);
    }
  } else if (u.kind === 'trooper') {
    u.downed = true; b.downed.push(u); b.lost++;
    if (src && src.side === 1 && src.kind === 'enemy' && src.alive && !src.boss) evolve(b, src);
    for (var mk = 0; mk < (u.meds || 0); mk++) dropItem(b, u.x + (mk ? 14 : -14), u.y + 12, 'medkit');      /* a fallen trooper's medipacks fall with them */
    u.meds = 0;
    rattle(b, u);
    fx(b, { k: 'down', x: u.x, y: u.y, name: u.name });
  } else if (u.kind === 'ally') {
    fx(b, { k: 'text', x: u.x, y: u.y - 16, s: u.call === 'militia' ? 'MILITIA DOWN' : 'GUARD DOWN', c: u.call === 'militia' ? '#9be37a' : '#ffb347' });
    fx(b, { k: 'boom', x: u.x, y: u.y, r: 10, c: 'kinetic' });
  } else {
    fx(b, { k: 'boom', x: u.x, y: u.y, r: 22, c: 'explosive' });
  }
}

/* side: who owns the blast. -1 hits everyone. ff: share that lands on the owner's side */
function blast(b, x, y, rad, dmg, dtype, side, ff, src) {
  var us = b.units, n = us.length;
  for (var i = 0; i < n; i++) {
    var o = us[i];
    if (!o.alive || o.hidden) continue;
    var d = hyp(o.x - x, o.y - y) - o.r;
    if (d > rad) continue;
    var mul = (side === -1 || o.side !== side) ? 1 : ff;
    if (mul <= 0) continue;
    var f = d < rad * 0.5 ? 1 : 1 - 0.6 * ((d - rad * 0.5) / (rad * 0.5));
    var got = hit(b, src || null, o, dmg * f * mul, dtype);
    if (side === 0 && o.kind === 'trooper') b.stats.ff += got;      /* your own call-in landing on your own squad */
  }
}

function strike(b, s) { s.t = 0; s.hit = false; b.strikes.push(s); return s; }

function launch(b, u, tx, ty, dmg, rad, dtype, kind) {
  var sc = (b.wx.lobScatter || 0) + 8;
  tx += (b.rng() - 0.5) * 2 * sc; ty += (b.rng() - 0.5) * 2 * sc;
  var d = hyp(tx - u.x, ty - u.y);
  b.proj.push({ x: u.x, y: u.y, sx: u.x, sy: u.y, tx: tx, ty: ty, t: 0, dur: Math.max(0.35, d / 300), dmg: dmg, rad: rad, dtype: dtype, side: u.side, src: u, kind: kind || 'shell' });
}

/* ------------------------------------------------------------------ player actions */
/* one landing zone a call: the first pod's, then each extra pod's. The pods fall together once every one has its zone. */
Sim.deploy = function (b, x, y) {
  if (b.phase !== 'deploy') return false;
  b.lzs.push({ x: clamp(x, 60, b.W - 60), y: clamp(y, 60, b.H - 60) });
  if (b.lzs.length <= b.wings.length) return false;
  b.phase = 'fight';
  var o = b.orbit, k, p;
  if (o && o.scatter) b.lzs = b.lzs.map(function (z) {      /* each pod drifts on its own, up to the scatter */
    var a = b.rng() * 6.283, r = o.scatter * (0.4 + 0.6 * b.rng());
    return { x: clamp(z.x + Math.cos(a) * r, 60, b.W - 60), y: clamp(z.y + Math.sin(a) * r, 60, b.H - 60), mx: z.x, my: z.y };
  });
  for (k = 0; k <= b.wings.length; k++) {
    p = dropPod(b, b.lzs[k].x, b.lzs[k].y, k ? 'wing' : 'squad', k ? b.wings[k - 1] : b.squad);
    p.dur += 0.45 * k + (o ? o.delay || 0 : 0);
    p.pi = k;
    if (o && o.wound && o.wound[k] < 1) p.wound = o.wound[k];
    if (b.lzs[k].mx !== undefined) { p.mx = b.lzs[k].mx; p.my = b.lzs[k].my; }
  }
  return true;
};
Sim.podsLeft = function (b) { return b.phase === 'deploy' ? b.wings.length + 1 - b.lzs.length : 0; };
Sim.resetLZ = function (b) { if (b.phase === 'deploy') b.lzs = []; };

function dropPod(b, x, y, kind, load) {
  if (b.wind) { x += b.wind.x; y += b.wind.y; }
  x = clamp(x, 40, b.W - 40); y = clamp(y, 40, b.H - 40);
  var p = { x: x, y: y, t: 0, dur: T.dropTime, kind: kind, load: load, landed: false, out: 0, outT: 0.35 };
  b.pods.push(p);
  fx(b, { k: 'poddrop', x: x, y: y });
  return p;
}

Sim.canCall = function (b, id) {
  var s = D.SUPPORT[id];
  if (!s || b.supports.indexOf(id) < 0) return 'Not loaded';
  if (b.phase !== 'fight' || !b.landed) return 'Wait for the pod';
  if (b.extractT >= 0) return 'Extracting';
  if (s.cat === 'air' && b.wx.grounded) return 'Grounded by weather';
  if ((b.cd[id] || 0) > 0) return 'Recharging';
  if (b.cp < Sim.cpCost(b, id)) return 'Need ' + Sim.cpCost(b, id) + ' CP';
  if (id === 'weather' && b.wxMachine && b.wxMachine.alive) return 'A Weather Machine is already running';
  if (id === 'weather' && b.wx0 === 'clear' && (b.cup.weather || 0) < D.CUP.evo[0]) return 'The sky is already clear';
  if (id === 'reinforce' && !b.reserves.length) return 'No reserves left';
  if ((id === 'shuttle' || id === 'teleport') && !b.reserves.length && !downedLeft(b)) return 'Nobody to bring in or take out';
  return '';
};

/* what a call-in costs on this drop: Fire director takes one command point off, never under one */
Sim.cpCost = function (b, id) { var c = D.SUPPORT[id].cp; return fev(b, 'slot4', 1) ? Math.max(1, c - 1) : c; };

Sim.scatter = function (b, id) {
  var s = D.SUPPORT[id];
  if (s.exact || fev(b, 'target', 2)) return 0;      /* Laser designator */      /* a shuttle pilot and a teleport lock put it where it is asked */
  var sc = (b.wx.scatter || 0) + (s.cat === 'orbital' ? (b.wx.orbScatter || 0) : 0);
  if (b.spotter) sc *= 0.4;
  sc *= D.upMul.target(b.ups.target || 0);
  return sc;
};

Sim.call = function (b, id, x, y, ang) {
  var why = Sim.canCall(b, id);
  if (why) return why;
  var s = D.SUPPORT[id];
  x = clamp(x, 20, b.W - 20); y = clamp(y, 20, b.H - 20);
  var sc = Sim.scatter(b, id);
  if (sc > 0) { var a = b.rng() * 6.283, rr = b.rng() * sc; x += Math.cos(a) * rr; y += Math.sin(a) * rr; }
  /* the ship's upgrades for this call-in: more power each level, a shorter recharge, and evolutions at levels 3 and 6 */
  var L = b.cup[id] || 0, pw = 1 + D.CUP.per * L, e1 = L >= D.CUP.evo[0], e2 = L >= D.CUP.evo[1];
  var cdm = (fev(b, 'slot4', 2) ? D.FIT_NUM.cdAll : 1) * (fev(b, 'reserve3', 2) && (id === 'reinforce' || id === 'shuttle' || id === 'teleport') ? D.FIT_NUM.resCd : 1);      /* Salvo link, Rapid cycle */
  b.cp -= Sim.cpCost(b, id); b.cd[id] = s.cd * Math.max(D.CUP.cdMin, 1 - D.CUP.cd * L) * cdm; b.stats.calls++;
  if (fev(b, 'primed', 2) && !b.spare && b.cp < 1) { b.spare = true; b.cp += D.FIT_NUM.spare; fx(b, { k: 'text', x: b.cx, y: b.cy - 40, s: 'Spare cell +' + D.FIT_NUM.spare + ' CP', c: '#7fe1ff' }); }
  var delay = (s.delay || 0) + (s.cat === 'air' && !fev(b, 'target', 1) ? (b.wx.airDelay || 0) : 0);      /* Weather radar */
  var ff = T.friendly, p, load, n0 = b.strikes.length, m0 = b.pods.length;
  switch (id) {
    case 'lance':
      strike(b, { k: 'lance', x: x, y: y, rad: s.rad * (e1 ? 1.3 : 1), dmg: s.dmg * pw, delay: delay, dur: 0.6, side: 0, ff: ff });
      if (e2) strike(b, { k: 'lance', x: x, y: y, rad: s.rad * 1.3, dmg: s.dmg * pw * 0.6, delay: delay + 1.5, dur: 0.6, side: 0, ff: ff });
      break;
    case 'barrage': var sh = Math.round(s.shells * (e2 ? 1.5 : 1)); strike(b, { k: 'barrage', x: x, y: y, rad: s.rad, shells: sh, left: sh, next: 0, shellRad: s.shellRad * (e1 ? 1.3 : 1), dmg: s.dmg * pw, delay: delay, dur: s.dur, side: 0, ff: ff }); break;
    case 'ion':     strike(b, { k: 'ion', x: x, y: y, rad: s.rad * (e2 ? 1.35 : 1), dmg: s.dmg * pw, stun: s.stun * (e1 ? 1.5 : 1), delay: delay, dur: 0.6, side: 0, ff: 0.01 }); break;
    case 'strafe':
      strike(b, { k: 'strafe', x: x, y: y, ang: ang || 0, len: s.len * (e1 ? 1.35 : 1), rad: s.rad, dmg: s.dmg * pw, delay: delay, dur: 0.5, i: 0, side: 0, ff: ff, line: 1 });
      if (e2) strike(b, { k: 'strafe', x: x, y: y, ang: ang || 0, len: s.len * 1.35, rad: s.rad, dmg: s.dmg * pw, delay: delay + 1.4, dur: 0.5, i: 0, side: 0, ff: ff, line: 1, again: 1 });
      break;
    case 'napalm':  strike(b, { k: 'napalm', x: x, y: y, ang: ang || 0, len: s.len, rad: s.rad * (e2 ? 1.35 : 1), dmg: s.dmg * pw, dps: s.dps * pw, burn: s.dur * (e1 ? 1.5 : 1), delay: delay, dur: 0.4, side: 0, ff: ff, line: 1 }); break;
    case 'gunship': strike(b, { k: 'gunship', x: x, y: y, rad: s.rad, dmg: s.dmg * pw * (e2 ? 1.3 : 1), boom: e2 ? 40 : 20, delay: delay, dur: s.dur * (e1 ? 1.5 : 1), side: 0, ff: 0, safe: 1, gT: 0, hunt: s.hunt }); break;
    case 'spectre': strike(b, { k: 'spectre', x: x, y: y, rad: s.rad, delay: delay, dur: s.dur * (e1 ? 1.5 : 1), side: 0, ff: 0, safe: 1, gT: 0, bT: 0.5, hT: 1.2, shots: 0, pw: pw, hEvery: e2 ? 2.2 : 3.2, hunt: s.hunt }); break;
    case 'reinforce':
      p = dropPod(b, x, y, 'trooper', [b.reserves.shift()].concat(e1 && b.reserves.length ? [b.reserves.shift()] : []));
      p.ready = e2;
      break;
    case 'sentry':
      dropPod(b, x - (e1 ? 22 : 0), y, 'sentry', []).mul = pw * (e2 ? 1.6 : 1);
      if (e1) dropPod(b, x + 22, y, 'sentry', []).mul = pw * (e2 ? 1.6 : 1);
      break;
    case 'supply':  p = dropPod(b, x, y, 'supply', []); p.mul = pw; p.kit = e1; p.shield = e2; break;
    case 'allies':  p = dropPod(b, x, y, 'allies', []); p.mul = pw; p.e1 = e1; p.e2 = e2; break;
    case 'rocket': case 'flame': case 'arc': case 'weather':
      p = dropPod(b, x, y, 'turret', []); p.tk = s.turret; p.mul = pw; p.e1 = e1; p.e2 = e2;
      break;
    case 'shuttle':
      /* in: reserves step off; out: downed troopers within reach are lifted to the ship; the door gun covers both */
      load = b.reserves.splice(0, Math.min(e2 ? 4 : s.seats, b.reserves.length));
      strike(b, { k: 'shuttle', x: x, y: y, rad: s.rad * (e2 ? 1.5 : 1), gun: s.gun * pw * (e1 ? 2 : 1), gunR: s.gunR, delay: delay, dur: s.dur + (e1 ? 3 : 0), side: 0, ff: 0, safe: 1, gT: 0.4, eT: 0 });
      if (load.length) craft(b, x, y, 'shuttle', load, delay);
      break;
    case 'teleport':
      load = b.reserves.splice(0, Math.min(e2 ? 2 : 1, b.reserves.length));
      strike(b, { k: 'beam', x: x, y: y, rad: s.rad * (e1 ? 2 : 1), delay: delay, dur: 0.4, side: 0, ff: 0, safe: 1 });
      if (load.length) craft(b, x, y, 'beam', load, delay).ready = e2;
      break;
  }
  for (var si = n0; si < b.strikes.length; si++) b.strikes[si].call = id;
  for (var pi = m0; pi < b.pods.length; pi++) b.pods[pi].call = id;
  return '';
};

/* a shuttle or a teleport beam: it sets troopers down without a blast and without drifting on the wind */
function craft(b, x, y, kind, load, dur) {
  var p = { x: x, y: y, t: 0, dur: Math.max(0.1, dur), kind: kind, load: load, landed: false, out: 0, outT: 0.2, soft: true };
  b.pods.push(p);
  return p;
}
/* downed troopers still on the field and not yet taken off it */
function downedLeft(b) { for (var i = 0; i < b.downed.length; i++) if (b.downed[i].downed && !b.downed[i].evac) return true; return false; }
/* a shuttle or a beam takes downed troopers within its reach back to the ship: off the field, and safe from dying */
function evacuate(b, s) {
  var n = 0;
  for (var i = b.downed.length - 1; i >= 0; i--) {
    var u = b.downed[i];
    if (!u.downed || u.evac || dist(u, s) > s.rad) continue;
    u.evac = true; b.downed.splice(i, 1); b.stats.evac++; n++;
    var at = b.units.indexOf(u); if (at >= 0) b.units.splice(at, 1);
    if (s.k === 'beam') fx(b, { k: 'tele', x: u.x, y: u.y, r: u.r, u: u });      /* lifted in a column of light */
    else fx(b, { k: 'tracer', x1: u.x, y1: u.y, x2: s.x, y2: s.y, c: '#7fe1ff', w: 1.5 });
  }
  if (n) fx(b, { k: 'text', x: s.x, y: s.y - 36, s: n + ' taken aboard', c: '#7fe1ff' });
  return n;
}
Sim.downedLeft = downedLeft;

/* one order for the whole squad; it replaces every order given to a single trooper */
Sim.setStance = function (b, s) {
  b.stance = s;
  b.plan = {};
  for (var i = 0; i < b.units.length; i++) {
    var u = b.units[i];
    if (u.kind !== 'trooper') continue;
    u.order = s === 'hold' ? 'hold' : 'push'; u.own = false; u.ward = null; u.go = false;
    if (s === 'hold' && u.alive) { u.ax = u.x; u.ay = u.y; }
  }
};

/* ------------------------------------------------------------------ posts and orders */
/* Troopers are named by their roster id, so an order can be given before the pod has landed.
   Before the landing a post is kept as f (forward) and s (sideways) from the pod, turned by b.face. */
Sim.unitOf = function (b, id) { for (var i = 0; i < b.deployed.length; i++) if (b.deployed[i].tr.id === id) return b.deployed[i]; return null; };
Sim.orderOf = function (b, id) {
  var u = Sim.unitOf(b, id), p = b.plan[id];
  return u ? u.order : (p && p.ord) || (b.stance === 'hold' ? 'hold' : 'push');
};
Sim.wardOf = function (b, id) { var u = Sim.unitOf(b, id), p = b.plan[id]; return u ? u.ward : (p && p.ward !== undefined ? p.ward : null); };
function known(b, id) {
  if (Sim.unitOf(b, id)) return true;
  for (var i = 0; i < b.squad.length; i++) if (b.squad[i].id === id) return true;
  for (i = 0; i < b.reserves.length; i++) if (b.reserves[i].id === id) return true;
  for (i = 0; i < b.wings.length; i++) for (var j = 0; j < b.wings[i].length; j++) if (b.wings[i][j].id === id) return true;
  return false;
}
/* keeps a post on the map and out of a toxic pool */
function safePost(b, x, y) {
  x = clamp(x, 16, b.W - 16); y = clamp(y, 16, b.H - 16);
  for (var i = 0; i < b.zones.length; i++) {
    var z = b.zones[i], d = hyp(x - z.x, y - z.y);
    if (z.kind !== 'toxic' || d >= z.r + 16) continue;
    var dx = d < 1 ? 1 : (x - z.x) / d, dy = d < 1 ? 0 : (y - z.y) / d;
    x = z.x + dx * (z.r + 16); y = z.y + dy * (z.r + 16);
    if (x < 16 || x > b.W - 16) x = clamp(2 * z.x - x, 16, b.W - 16);
    if (y < 16 || y > b.H - 16) y = clamp(2 * z.y - y, 16, b.H - 16);
  }
  return { x: x, y: y };
}
Sim.order = function (b, id, ord, ward) {
  if (!D.ORDERS[ord]) return 'No such order';
  if (b.phase !== 'deploy' && b.phase !== 'fight') return 'The fight is over';
  if (b.extractT >= 0) return 'Extracting';
  if (!known(b, id)) return 'Not on this drop';
  if (ord === 'escort' && (ward === null || ward === undefined || ward === id || !known(b, ward))) return 'Choose another trooper to escort';
  var u = Sim.unitOf(b, id), p = b.plan[id] = b.plan[id] || {};
  if (u && u.downed) return 'That trooper is down';
  p.ord = ord; p.ward = ord === 'escort' ? ward : undefined;
  b.stats.orders++;
  if (!u) return '';
  /* Hold and Screen keep a post that is already set; coming from Push or Escort the post is where the trooper stands */
  if ((ord === 'hold' || ord === 'screen') && u.order !== 'hold' && u.order !== 'screen') { u.ax = u.x; u.ay = u.y; u.go = false; }
  if (ord === 'push' || ord === 'escort') u.go = false;
  u.order = ord; u.own = true; u.ward = ord === 'escort' ? ward : null; u.retT = 0;
  return '';
};
/* in the fight x and y are a point on the map; the trooper walks there and, if it was on Push or Escort, holds it */
Sim.place = function (b, id, x, y) {
  if (b.phase === 'deploy') return Sim.placeFromPod(b, id, x, y);
  var u = Sim.unitOf(b, id);
  if (!u) return known(b, id) ? 'Still in the pod' : 'Not on this drop';
  if (b.phase !== 'fight') return 'The fight is over';
  if (b.extractT >= 0) return 'Extracting';
  if (u.downed) return 'That trooper is down';
  var q = safePost(b, x, y);
  if (u.order !== 'screen') { u.order = 'hold'; u.ward = null; }
  u.own = true; u.ax = q.x; u.ay = q.y; u.go = true; u.goT = 12; u.retT = 0;
  var p = b.plan[id] = b.plan[id] || {};
  p.ord = u.order; p.ward = undefined;
  b.stats.orders++;
  return '';
};
/* before the landing: x and y are an offset from where the pod lands */
Sim.placeFromPod = function (b, id, x, y) {
  var on = false;
  for (var i = 0; i < b.squad.length; i++) if (b.squad[i].id === id) on = true;
  if (!on) return known(b, id) ? 'Troopers outside the first pod stand where their own pod lands' : 'Not on this drop';
  var d = hyp(x, y);
  if (d > D.POST_MAX) { x *= D.POST_MAX / d; y *= D.POST_MAX / d; }
  var c = Math.cos(b.face), s = Math.sin(b.face), p = b.plan[id] = b.plan[id] || {};
  p.f = x * c + y * s; p.s = -x * s + y * c;
  b.stats.orders++;
  return '';
};
/* where a squad trooper will stand if the pod lands at lx, ly */
Sim.planPost = function (b, id, lx, ly) {
  var n = b.squad.length, i = 0, p = b.plan[id];
  if (p && p.f !== undefined) {
    var c = Math.cos(b.face), s = Math.sin(b.face);
    return safePost(b, lx + p.f * c - p.s * s, ly + p.f * s + p.s * c);
  }
  for (i = 0; i < n; i++) if (b.squad[i].id === id) break;
  var a = -1.57 + i / Math.max(1, n) * 6.283;
  return { x: lx + Math.cos(a) * 52, y: ly + Math.sin(a) * 52 };
};
/* the direction a formation faces by default: the nearest camp */
Sim.autoFace = function (b, lx, ly) {
  var best = null, bd = 1e9;
  for (var i = 0; i < b.camps.length; i++) { var d = hyp(b.camps[i].x - lx, b.camps[i].y - ly); if (d < bd) { bd = d; best = b.camps[i]; } }
  return best ? Math.atan2(best.y - ly, best.x - lx) : 0;
};
Sim.formation = function (b, kind) {
  var list = b.squad.slice().sort(function (x, y) { return D.ROW[x.cls] - D.ROW[y.cls] || x.id - y.id; }), n = list.length, i, p;
  function mid(k) { return k === 0 ? 0 : (k % 2 ? -1 : 1) * Math.ceil(k / 2); }      /* 0, -1, 1, -2, 2 ... from the centre out */
  function put(t, f, s) { p = b.plan[t.id] = b.plan[t.id] || {}; p.f = f; p.s = s; }
  if (kind === 'ring') for (i = 0; i < n; i++) { p = b.plan[list[i].id]; if (p) { delete p.f; delete p.s; } }
  else if (kind === 'line') for (i = 0; i < n; i++) put(list[i], 60, (mid(i) + (n % 2 ? 0 : 0.5)) * 46);
  else if (kind === 'wedge') for (i = 0; i < n; i++) put(list[i], 96 - Math.abs(mid(i)) * 42, mid(i) * 46);
  else if (kind === 'ranks') [0, 1, 2].forEach(function (r) {
    var row = list.filter(function (t) { return D.ROW[t.cls] === r; });
    row.forEach(function (t, k) { put(t, [84, 26, -38][r], (mid(k) + (row.length % 2 ? 0 : 0.5)) * 50); });
  });
  else return 'No such formation';
  b.stats.orders++;
  return '';
};
/* the squad's posts and orders in a form the campaign can keep, and the way back */
Sim.savePlan = function (b) {
  var out = {};
  b.squad.forEach(function (t) { var p = b.plan[t.id]; if (p) out[t.id] = { f: p.f, s: p.s, ord: p.ord, ward: p.ward }; });
  return out;
};
Sim.loadPlan = function (b, form) {
  var n = 0;
  b.squad.forEach(function (t) {
    var q = form && form[t.id];
    if (!q) return;
    var p = b.plan[t.id] = {};
    if (typeof q.f === 'number' && typeof q.s === 'number') { p.f = q.f; p.s = q.s; }
    if (D.ORDERS[q.ord] && (q.ord !== 'escort' || (q.ward !== t.id && known(b, q.ward)))) { p.ord = q.ord; p.ward = q.ward; }
    n++;
  });
  return n;
};

Sim.extract = function (b) {
  if (b.phase !== 'fight' || !b.landed || b.extractT >= 0) return false;
  if (b.type === 'endless' && b.survived < T.endlessMin) return false;      /* an endless drop lifts out only after wave 5 */
  b.extractT = T.extractTime;
  Sim.setStance(b, 'hold');
  if (b.anchor) fx(b, { k: 'text', x: b.anchor.x, y: b.anchor.y - 60, s: 'EMERGENCY TELEPORT: LOCKING ON', c: '#d8b8ff', big: true });
  return true;
};

/* ------------------------------------------------------------------ step */
Sim.step = function (b, dt) {
  if (b.phase !== 'fight' || b.ask) return;      /* nothing moves while the squad waits for an answer */
  if (b.headless) b.fx.length = 0; else if (b.fx.length > 600) b.fx.splice(0, b.fx.length - 600);
  b.t += dt;
  var i, u, us = b.units;

  stepPods(b, dt);
  if (b.landed) {
    var relay = b.relay ? D.AUGMENTS.relay : null;
    b.cp = Math.min(b.cpMax, b.cp + T.cpRegen * (b.wx.cp || 1) * D.upMul.uplink(b.ups.uplink || 0) * (b.aid.battery ? T.batteryRegen : 1) * (relay ? relay.cp : 1) * (b.cmd ? b.cmd.regen : 1) *
      (fev(b, 'primed', 1) && b.t - b.landT < D.FIT_NUM.surgeT ? D.FIT_NUM.surge : 1) * dt);      /* Surge cells */
    for (var k in b.cd) if (b.cd[k] > 0) b.cd[k] -= dt * (relay ? relay.cdRate : 1);
  }
  squadInfo(b);
  b.thinkT -= dt;
  if (b.thinkT <= 0) { b.thinkT = 0.25; think(b); }
  stepWorld(b, dt);
  stepStrikes(b, dt);
  stepZones(b, dt);
  if (b.landed) stepEvolve(b, dt);

  for (i = 0; i < us.length; i++) {
    u = us[i];
    if (!u.alive) continue;
    if (u.cd > 0) u.cd -= dt;
    if (u.slowT > 0) u.slowT -= dt;
    if (u.markT > 0) u.markT -= dt;
    if (u.tauntT > 0) u.tauntT -= dt;
    if (u.wardT > 0) u.wardT -= dt;
    if (u.rallyT > 0) u.rallyT -= dt;
    if (u.shakeT > 0) u.shakeT -= dt * (u.calm ? 2 : 1);
    if (u.steelT > 0) u.steelT -= dt;
    if (u.furyT > 0) u.furyT -= dt;
    if (u.burnT > 0) { u.burnT -= dt; hit(b, u.burnBy || null, u, u.burn * dt, 'fire'); if (!u.alive) continue; }
    if (u.shieldMax > 0 && u.shield < u.shieldMax && b.t - u.hitT > (u.shWait || 4)) u.shield = Math.min(u.shieldMax, u.shield + u.shieldMax * (u.shRegen || 0.08) * dt);
    if (u.life !== undefined) { u.life -= dt; if (u.life <= 0) { u.alive = false; if (u.carry || u.fetch) dropCarry(b, u); fx(b, u.kind === 'ally' ? { k: 'telein', x: u.x, y: u.y } : { k: 'boom', x: u.x, y: u.y, r: 14, c: 'kinetic' }); continue; } }
    u.healTgt = null;
    if (u.mega && u.stun > T.megaStun) u.stun = T.megaStun;      /* a Mega shakes off a long stun */
    if (u.stun > 0) { u.stun -= dt; continue; }
    if (u.kind === 'struct') structStep(b, u, dt);
    else if (u.kind === 'turret') turretStep(b, u, dt);
    else if (u.kind === 'ally') allyAI(b, u, dt);
    else if (u.side === 0) trooperAI(b, u, dt);
    else enemyAI(b, u, dt);
  }
  stepProj(b, dt);
  collide(b);
  /* drop the dead, keep downed troopers for the medic */
  var w = 0;
  for (i = 0; i < us.length; i++) { u = us[i]; if (u.alive || u.downed) us[w++] = u; }
  us.length = w;
  check(b, dt);
};

function squadInfo(b) {
  var n = 0, cx = 0, cy = 0, spot = false, med = false, relay = false, us = b.units, pn = 0, px = 0, py = 0, path = false;
  for (var i = 0; i < us.length; i++) {
    var u = us[i];
    if (!u.alive || u.kind !== 'trooper') continue;
    n++; cx += u.x; cy += u.y;
    if (u.order === 'push') { pn++; px += u.x; py += u.y; }
    if (u.c.spotter) spot = true;
    if (u.cls === 'medic') med = true;
    if (u.aug && u.aug.relay) relay = true;
    if (u.bd.path) path = true;
  }
  b.alive0 = n; b.spotter = spot; b.medic = med; b.relay = relay; b.path = path || !!b.boon.path;
  if (n) { b.cx = cx / n; b.cy = cy / n; }
  /* troopers on Push keep together with each other, not with those told to stay behind */
  b.pushN = pn;
  if (pn) { b.px = px / pn; b.py = py / pn; } else { b.px = b.cx; b.py = b.cy; }
}

function think(b) {
  var i, j, us = b.units, u, c;
  if ((b.mindT = !b.mindT)) minds(b);
  /* camps notice the squad */
  if (b.landed) {
    var ag = T.aggro * (b.path ? 0.85 : 1) * (b.wx.aggro && b.fac.ignore.indexOf(b.weather) < 0 ? b.wx.aggro : 1);
    for (i = 0; i < b.camps.length; i++) {
      c = b.camps[i];
      if (c.awake) continue;
      if (b.t >= c.wakeAt) { wake(b, i); continue; }
      for (j = 0; j < us.length; j++) { u = us[j]; if (u.alive && u.side === 0 && dist(u, c) < ag) { wake(b, i); break; } }
    }
  }
  /* where the squad is heading */
  var best = null, bs = 1e9, anyKey = false;
  if (b.type === 'demolish') for (i = 0; i < us.length; i++) if (us[i].alive && us[i].keyT) anyKey = true;
  for (i = 0; i < us.length; i++) {
    u = us[i];
    if (!u.alive || u.side !== 1 || u.hidden) continue;
    var d = hyp(u.x - b.px, u.y - b.py);
    if (u.idle) d += 500;
    if (anyKey && !u.keyT && u.idle) d += 2000;
    if (b.type === 'boss' && u.boss && u.idle) d -= 400;
    if (d < bs) { bs = d; best = u; }
  }
  b.goal = best;
}

function stepPods(b, dt) {
  for (var i = b.pods.length - 1; i >= 0; i--) {
    var p = b.pods[i];
    p.t += dt;
    if (!p.landed && p.t >= p.dur) landPod(b, p);
    if (p.landed && p.out < p.load.length) {
      p.outT -= dt;
      if (p.outT <= 0) {
        p.outT = 0.22;
        var n = Math.max(1, p.load.length), a = -1.57 + p.out / n * 6.283;
        var u = makeTrooper(b, p.load[p.out], p.x + Math.cos(a) * 24, p.y + Math.sin(a) * 24);
        u.a = a;
        if (p.ready) { u.shield = Math.max(u.shield, 60); u.ab = 0; }      /* Combat ready */
        if (p.wound) u.hp = Math.max(1, Math.round(u.max * p.wound));      /* a pod hit in orbit */
        var unl = p.kind === 'squad' || p.kind === 'wing', res = p.kind === 'trooper' || p.kind === 'shuttle' || p.kind === 'beam';
        if (unl && fev(b, 'pod5', 1)) u.shield = Math.max(u.shield, D.FIT_NUM.landShield);      /* Crash webbing */
        if ((unl && fev(b, 'pod5', 2)) || (p.kind === 'wing' && fev(b, 'podbay', 1))) u.ab = 0;      /* Quick release, Pathfinder pods */
        if (res && fev(b, 'reserve3', 1)) { u.shield = Math.max(u.shield, D.FIT_NUM.hotShield); u.ab = 0; }      /* Hot rails */
        if (unl && fev(b, 'pod5', 2)) p.outT *= 0.5;
        u.ax = p.x + Math.cos(a) * 52; u.ay = p.y + Math.sin(a) * 52;
        var pl = b.plan[u.tr.id];
        if (pl) {
          if (pl.ord) { u.order = pl.ord; u.ward = pl.ord === 'escort' ? pl.ward : null; u.own = true; }
          if (pl.f !== undefined && p.kind === 'squad') { var q = Sim.planPost(b, u.tr.id, p.x, p.y); u.ax = q.x; u.ay = q.y; u.go = true; u.goT = 8; u.own = true; }
        }
        p.out++;
        fx(b, { k: 'emerge', x: u.x, y: u.y });
      }
    }
  }
}

function landPod(b, p) {
  p.landed = true;
  if (p.soft) { fx(b, { k: p.kind === 'beam' ? 'telein' : 'emerge', x: p.x, y: p.y }); return; }      /* a shuttle or a beam: no blast, nothing left behind */
  var mul = D.upMul.shockDmg(b.ups.shock || 0), rad = T.podRad * D.upMul.shockRad(b.ups.shock || 0), i, u;
  if (p.kind === 'wing' && fev(b, 'podbay', 1)) mul *= D.FIT_NUM.wingBlast;      /* Pathfinder pods */
  fx(b, { k: 'podhit', x: p.x, y: p.y, r: rad });
  b.curCall = p.call || 'pod';
  blast(b, p.x, p.y, rad, T.podDmg * mul, 'explosive', 0, 0, null);
  b.curCall = null;
  if (fev(b, 'shock', 1)) for (i = 0; i < b.units.length; i++) {      /* Shaped charge, Seismic ram: what lives through it */
    u = b.units[i];
    if (!u.alive || u.side !== 1 || u.hidden || u.kind === 'struct' || dist(u, p) - u.r > rad) continue;
    if (!u.boss) u.stun = Math.max(u.stun, D.FIT_NUM.podStun);
    if (fev(b, 'shock', 2)) u.markT = Math.max(u.markT, D.FIT_NUM.podMark);
  }
  if (fev(b, 'pod5', 2) && (p.kind === 'squad' || p.kind === 'wing')) p.outT *= 0.5;      /* Quick release */
  if (p.mx !== undefined && Math.hypot(p.x - p.mx, p.y - p.my) > 40) fx(b, { k: 'text', x: p.x, y: p.y - 34, s: Math.round(Math.hypot(p.x - p.mx, p.y - p.my)) + ' M OFF THE MARK', c: '#ffb347' });
  if (p.kind === 'squad') {
    b.landed = true; b.anchor = { x: p.x, y: p.y }; b.landT = b.t;
    if (fev(b, 'pod6', 1)) { var hg = makeTurret(b, p.x + 28, p.y + 10, true, null); hg.life = hg.life0 = hg.lifeMax = D.FIT_NUM.hullLife; hg.call = 'hull'; hg.name = 'Hull gun'; }      /* Hull gun */
    b.stats.lzCamps = b.camps.filter(function (c) { return dist(c, p) < T.aggro + 40; }).length;
    var order = b.camps.map(function (c, i) { return { i: i, d: dist(c, p) }; }).sort(function (x, y) { return x.d - y.d; });
    var first = b.type === 'demolish' ? 22 : b.type === 'hold' ? 8 : T.wakeFirst;
    if (b.orbit && b.orbit.wake) first = Math.max(3, first + b.orbit.wake);      /* seen coming from orbit, or not seen at all */
    if (b.fob && b.fob.wake) first += b.fob.wake;      /* local scouts lead the squad in past the sentries */
    var every = b.type === 'demolish' ? 14 : b.type === 'hold' ? 12 : T.wakeEvery;
    order.forEach(function (o, k) { b.camps[o.i].wakeAt = b.t + first + k * every; });
    if (b.fob && b.fob.gun) {      /* a Stronghold's gun team sets up a sentry gun beside the pod, as strong as the tier */
      var bg = makeTurret(b, p.x - 30, p.y + 12, true, null), gm = 1 + T.allyTier * (b.tier - 1);
      bg.life = bg.life0 = bg.lifeMax = D.FOB.gunLife; bg.call = 'fob'; bg.name = 'Base gun'; bg.hp = bg.max = bg.max * gm; bg.dmg *= gm;
    }
    if (b.fob && b.fob.militia) landMilitia(b, p);
  }
  if (p.kind === 'sentry') {
    var tu = makeTurret(b, p.x, p.y, true, null); p.turret = true; tu.call = p.call;
    if (p.mul) { tu.hp = tu.max = tu.max * p.mul; tu.dmg *= p.mul; }
  }
  else if (p.kind === 'turret') { podTurret(b, p); p.turret = true; }
  else b.obst.push({ x: p.x, y: p.y, r: 15, pod: true, v: 0 });
  if (p.kind === 'allies') landAllies(b, p);
  if (p.kind === 'supply') {
    var s = D.SUPPORT.supply;
    for (i = 0; i < b.units.length; i++) {
      u = b.units[i];
      if (u.alive && u.kind === 'trooper' && dist(u, p) <= s.rad) {
        var hl = Math.min(1, s.heal * (p.mul || 1));
        u.hp = Math.min(u.max, u.hp + u.max * hl); u.ab = 0;
        if (p.shield) u.shield = Math.max(u.shield || 0, 60);      /* Shield pack */
        fx(b, { k: 'text', x: u.x, y: u.y - 14, s: '+' + Math.round(u.max * hl), c: '#6fd69a' });
      }
    }
    if (p.kit) { b.cp = Math.min(b.cpMax, b.cp + 2); fx(b, { k: 'text', x: p.x, y: p.y - 30, s: '+2 CP', c: '#7fe1ff' }); }      /* Field kit */
    fx(b, { k: 'ring', x: p.x, y: p.y, r: s.rad, c: '#6fd69a' });
  }
}

function stepWorld(b, dt) {
  var i, wx = b.wx, rng = b.rng;
  if (!b.landed) return;
  if (b.wxMachine && !b.wxMachine.alive) {      /* the Weather Machine fell or ran down */
    var wm = b.wxMachine; b.wxMachine = null;
    if (b.weather !== b.wx0) { setWeather(b, b.wx0); wx = b.wx; fx(b, { k: 'text', x: wm.x, y: wm.y - 30, s: D.WEATHER[b.wx0].name + ' again', c: '#ffb347' }); }
  }
  if (fev(b, 'pod6', 2)) {      /* Med cradle */
    var F = D.FIT_NUM;
    for (i = 0; i < b.pods.length; i++) {
      var pd = b.pods[i];
      if (!pd.landed || (pd.kind !== 'squad' && pd.kind !== 'wing')) continue;
      for (var j = 0; j < b.units.length; j++) { var q = b.units[j]; if (q.alive && q.kind === 'trooper' && q.hp < q.max && dist(q, pd) <= F.cradleRad) q.hp = Math.min(q.max, q.hp + F.cradleHeal * dt); }
    }
  }
  /* lightning */
  if (wx.lightning) {
    b.ltT -= dt;
    if (b.ltT <= 0) {
      b.ltT = wx.lightning * (0.6 + 0.8 * rng());
      var live = b.units.filter(function (u) { return u.alive && !u.hidden; });
      if (live.length) {
        var v = live[Math.floor(rng() * live.length)];
        strike(b, { k: 'bolt', x: v.x + (rng() - 0.5) * 90, y: v.y + (rng() - 0.5) * 90, rad: 36, dmg: 45, dtype: 'energy', delay: 0.9, side: -1, dur: 0 });
      }
    }
  }
  /* corrosive rain */
  if (wx.dot) {
    b.dotT -= dt;
    if (b.dotT <= 0) {
      b.dotT = 1;
      for (i = 0; i < b.units.length; i++) {
        var u = b.units[i];
        if (!u.alive || u.kind === 'struct' || u.cover || u.hidden) continue;
        if (u.side === 1 ? b.emods.dotImmune : (u.m && u.m.dotImmune)) continue;
        hit(b, null, u, wx.dot * (u.side === 0 && b.medic ? 0.5 : 1), 'raw', { quiet: 1 });
      }
    }
  }
  /* lava vents */
  for (i = 0; i < b.vents.length; i++) {
    var ve = b.vents[i];
    ve.t -= dt;
    if (ve.t <= 0) { ve.t = ve.every; strike(b, { k: 'vent', x: ve.x, y: ve.y, rad: 62, dmg: 48, dtype: 'fire', delay: 1.6, side: -1, dur: 0 }); }
  }
  /* puffballs and lightning towers */
  for (i = 0; i < b.haz.length; i++) {
    var hz = b.haz[i];
    if (hz.k === 'well') continue;
    hz.t -= dt;
    if (hz.t > 0) continue;
    hz.t = hz.every;
    if (hz.k === 'spore') strike(b, { k: 'spore', x: hz.x, y: hz.y, rad: 70, dmg: 12, dtype: 'acid', delay: 1.4, side: -1, dur: 0 });
    else strike(b, { k: 'arc', x: hz.x, y: hz.y, rad: 85, dmg: 42, dtype: 'energy', delay: 1.4, side: -1, dur: 0 });
  }
  /* wreckage falling out of orbit, near whoever is fighting */
  if (b.envd.hazard === 'debris') {
    b.debT -= dt;
    if (b.debT <= 0) {
      b.debT = 4.5 + rng() * 4;
      var near = b.units.filter(function (u) { return u.alive && !u.hidden && !u.idle; });
      if (near.length) {
        var dv = near[Math.floor(rng() * near.length)];
        strike(b, { k: 'debris', x: clamp(dv.x + (rng() - 0.5) * 160, 30, b.W - 30), y: clamp(dv.y + (rng() - 0.5) * 160, 30, b.H - 30), rad: 52, dmg: 58, dtype: 'explosive', delay: 2.2, side: -1, dur: 0 });
      }
    }
  }
  /* waves on a hold */
  if (b.type === 'hold') {
    b.holdT += dt;
    b.waveT -= dt;
    if (b.waveT <= 0 && b.holdT < T.holdTime - 8) { b.waveT = T.waveEvery; b.wave++; spawnWave(b); }
  }
  if (b.type === 'endless' && b.landed) endlessStep(b, dt);
  if (b.items.length) stepItems(b, dt);
}

function spawnWave(b) {
  var tw = Math.min(b.tier, T.holdCap);
  var rng = b.rng, base = (T.budgetBase + T.budgetTier * tw + T.budgetThreat * (b.spec.threat || 0)) * (b.fac.budget || 1) * b.budgetMul;
  var left = base * (0.12 + 0.015 * b.wave), guard = 0;
  var side = Math.floor(rng() * 4), t0 = 0.2 + rng() * 0.6;
  while (left > 0.9 && guard++ < 40) {
    var k = pickUnit(b, left + 0.5, true);
    if (!k) break;
    var d = b.fac.units[k];
    if (d.spd === 0 || d.ai === 'artillery' || d.ai === 'sniper') { left -= 0.5; continue; }
    var t = clamp(t0 + (rng() - 0.5) * 0.3, 0.05, 0.95), x, y;
    if (side === 0) { x = t * b.W; y = 14; } else if (side === 1) { x = b.W - 14; y = t * b.H; } else if (side === 2) { x = t * b.W; y = b.H - 14; } else { x = 14; y = t * b.H; }
    var u = makeEnemy(b, k, x, y, -1);
    u.idle = false; u.wv = 1;
    left -= d.cost;
  }
  fx(b, { k: 'wave', side: side, n: b.wave });
}

/* ------------------------------------------------------------------ endless waves */
/* a wave is beaten when nothing it brought is left. The next comes after a breather, or anyway once a wave has run long. */
function endlessStep(b, dt) {
  var e = 0, us = b.units, i;
  for (i = 0; i < us.length; i++) if (us[i].alive && us[i].side === 1) e++;
  if (!b.waveLive) {
    b.breakT -= dt;
    if (b.breakT <= 0) endlessWave(b);
    return;
  }
  b.waveT -= dt;
  if (e === 0) {
    b.waveLive = false; b.breakT = T.waveBreak;
    beatWave(b);
    b.cp = Math.min(b.cpMax, b.cp + 2);
    fx(b, { k: 'text', x: b.cx, y: b.cy - 40, s: 'WAVE ' + b.wave + ' CLEARED', c: '#6fd69a' });
    for (i = 0; i < us.length; i++) if (us[i].alive && us[i].kind === 'trooper') fieldXp(b, us[i], T.fieldWave);
    var a = b.rng() * 6.283;
    dropItem(b, clamp(b.cx + Math.cos(a) * 60, 30, b.W - 30), clamp(b.cy + Math.sin(a) * 60, 30, b.H - 30), null);
  } else if (b.waveT <= 0) { beatWave(b); endlessWave(b); }      /* the squad held through it: the next wave does not wait */
}

function beatWave(b) {
  var was = b.survived;
  b.survived = b.wave;
  /* each wave beaten banks its pay on the spot, at the tier it was fought at; spec.rqMul is 0 in a skirmish */
  if (b.spec.rqMul) {
    var pay = Math.round(D.rewardFor(b.tier, 'clear') * T.endlessPay * b.spec.rqMul);
    b.waveRq += pay;
    fx(b, { k: 'text', x: b.cx, y: b.cy - 84, s: '+' + pay + ' RQ', c: '#ffb347' });
  }
  if (was < T.endlessMin && b.survived >= T.endlessMin) fx(b, { k: 'text', x: b.cx, y: b.cy - 62, s: 'EXTRACTION OPEN', c: '#ffd24a' });
}

function endlessWave(b) {
  var rng = b.rng, n = ++b.wave;
  b.waveLive = true; b.waveT = T.waveForce;
  b.tier = b.tier0 + Math.floor((n - 1) / 3);           /* stronger kinds and tougher hostiles every third wave */
  var base = (T.budgetBase + T.budgetTier * b.tier + T.budgetThreat * (b.spec.threat || 0)) * (b.fac.budget || 1) * b.budgetMul;
  var left = base * (0.22 + 0.06 * n), nSides = n >= 4 ? 2 : 1, s0 = Math.floor(rng() * 4);
  var sides = [s0, (s0 + 1 + Math.floor(rng() * 3)) % 4], at = [0.2 + rng() * 0.6, 0.2 + rng() * 0.6], guard = 0, j = 0, k, d, p;
  while (left > 0.9 && guard++ < 120) {
    k = pickUnit(b, left + 0.5);
    if (!k) break;
    d = b.fac.units[k];
    if (d.spd === 0 || (n < 3 && (d.ai === 'artillery' || d.ai === 'sniper'))) { left -= 0.5; continue; }
    p = edgePoint(b, sides[j % nSides], at[j % nSides]); j++;
    waveScale(makeEnemy(b, k, p.x, p.y, -1), n);
    left -= d.cost;
  }
  if (n % 5 === 0 && b.fac.boss) {
    p = edgePoint(b, sides[0], at[0]);
    var boss = makeEnemy(b, b.fac.boss, p.x, p.y, -1);
    boss.hp = boss.max = boss.max * T.waveBoss;      /* lighter than a Kill order boss: it comes with a full wave */
    waveScale(boss, n);
  }
  for (j = 0; j < nSides; j++) fx(b, { k: 'wave', side: sides[j], n: n });
}

function waveScale(u, n) {
  var hm = 1 + T.waveHp * (n - 1), dm = 1 + T.waveDmg * (n - 1);
  u.wv = 1;
  u.hp *= hm; u.max *= hm; u.shield *= hm; u.shieldMax *= hm; u.dmg *= dm;
  if (u.boom) u.boom.dmg *= dm;
  if (u.burnBase) u.burnBase *= dm;      /* a Torchbearer's burn grows with its fire */
  return u;
}

function edgePoint(b, side, t) {
  t = clamp(t + (b.rng() - 0.5) * 0.3, 0.05, 0.95);
  if (side === 0) return { x: t * b.W, y: 14 };
  if (side === 1) return { x: b.W - 14, y: t * b.H };
  if (side === 2) return { x: t * b.W, y: b.H - 14 };
  return { x: 14, y: t * b.H };
}

/* experience earned inside an endless drop: each field level makes the trooper stronger on the spot, every second one adds a power */
function fieldXp(b, u, n) {
  if (!u.alive) return;
  u.fxp = (u.fxp || 0) + n;
  var need = T.fieldXp * ((u.flvl || 0) + 1);
  while (u.fxp >= need) {
    u.fxp -= need; u.flvl = (u.flvl || 0) + 1;
    /* each level adds the same share of what the trooper landed with, so a long run grows steadily instead of running away */
    var g = T.fieldGain, z = u.f0 = u.f0 || { dmg: u.dmg, ds: u.ds, max: u.max, ab: u.abMax };
    u.dmg += z.dmg * g; u.ds += z.ds * g; u.max += z.max * g; u.hp = Math.min(u.max, u.hp + u.max * 0.3); u.abMax = Math.max(z.ab * 0.6, u.abMax - z.ab * 0.04);
    fx(b, { k: 'text', x: u.x, y: u.y - 30, s: 'LEVEL UP +' + u.flvl, c: '#ffd24a' });
    fx(b, { k: 'ring', x: u.x, y: u.y, r: 34, c: '#ffd24a', snd: 'lvl' });
    if (u.flvl % T.fieldPower === 0) grantAug(b, u);
    need = T.fieldXp * (u.flvl + 1);
  }
}

/* a new power for the rest of the drop, one the trooper does not carry yet */
function grantAug(b, u) {
  var free = D.AUGMENT_ORDER.filter(function (id) { return !(u.aug && u.aug[id]); });
  if (!free.length) return null;
  var id = free[Math.floor(b.rng() * free.length)], a = D.AUGMENTS[id];
  if (!u.aug) { u.aug = {}; u.augs = []; }
  u.aug[id] = a;
  if (a.cd) u.augs.push({ id: id, t: a.cd * 0.25 });
  if (id === 'plating') { u.hp *= a.hp; u.max *= a.hp; u.dr = 1 - (1 - u.dr) * (1 - a.dr); }
  if (id === 'reflex') { u.rate *= a.rate; u.spd *= a.spd; u.abMax *= a.ab; }
  if (id === 'oracle') { u.range *= a.range; u.acc = Math.min(1, u.acc + a.acc); }
  if (id === 'barrier') addBarrier(u);
  powerText(b, u, a);
  (u.found = u.found || []).push(id);
  return id;
}

function dropItem(b, x, y, k) {
  if (!k) {
    var tot = 0, i, r;
    for (i = 0; i < D.ITEM_ORDER.length; i++) tot += D.ITEMS[D.ITEM_ORDER[i]].w;
    r = b.rng() * tot;
    for (i = 0; i < D.ITEM_ORDER.length; i++) { k = D.ITEM_ORDER[i]; r -= D.ITEMS[k].w; if (r <= 0) break; }
  }
  var it = { id: b.nextId++, k: k, x: clamp(x, 20, b.W - 20), y: clamp(y, 20, b.H - 20), t: 0, life: T.itemLife };
  b.items.push(it);
  return it;
}

function stepItems(b, dt) {
  var us = b.units;
  for (var i = b.items.length - 1; i >= 0; i--) {
    var it = b.items[i], best = null, bd = 160, room = it.k === 'medkit', alt = null, ad = 160;
    it.t += dt;
    if (it.t >= it.life) { b.items.splice(i, 1); continue; }
    for (var j = 0; j < us.length; j++) {
      var u = us[j];
      if (!u.alive || u.kind !== 'trooper') continue;
      var d = hyp(u.x - it.x, u.y - it.y);
      /* a medipack goes to someone with room in the pouch first */
      if (room && (u.meds || 0) >= T.medCarry) { if (d < ad) { ad = d; alt = u; } continue; }
      if (d < bd) { bd = d; best = u; }
    }
    if (!best && alt) { best = alt; bd = ad; }
    if (!best) continue;
    if (bd <= 34) { b.items.splice(i, 1); takeItem(b, best, it); continue; }
    var sp = Math.min(1, 70 * dt / bd);
    it.x += (best.x - it.x) * sp; it.y += (best.y - it.y) * sp;
  }
}

function takeItem(b, u, it) {
  var I = D.ITEMS[it.k], us = b.units, j, o;
  b.stats.items = (b.stats.items || 0) + 1;
  fx(b, { k: 'text', x: u.x, y: u.y - 22, s: I.name, c: I.color });
  fx(b, { k: 'ring', x: it.x, y: it.y, r: 40, c: I.color, snd: 'item' });
  if (it.k === 'medkit') {
    if ((u.meds || 0) < T.medCarry) u.meds = (u.meds || 0) + 1;
    else medHeal(b, u);
  } else if (it.k === 'charge') u.buffT = Math.max(u.buffT, 8);
  else if (it.k === 'cell') u.shield = (u.shield || 0) + 60 * (1 + 0.1 * (u.lvl - 1));
  else if (it.k === 'cache') b.cp = Math.min(b.cpMax, b.cp + 2);
  else if (it.k === 'crate') makeTurret(b, it.x, it.y, true, null);
  else if (it.k === 'core') grantAug(b, u);
}

function stepStrikes(b, dt) {
  for (var i = b.strikes.length - 1; i >= 0; i--) {
    var s = b.strikes[i];
    s.t += dt;
    b.curCall = s.call || null;
    if (!s.hit && s.t >= s.delay) { s.hit = true; resolve(b, s); }
    if (s.hit) {
      ongoing(b, s, dt);
      if (s.t >= s.delay + (s.dur || 0)) b.strikes.splice(i, 1);
    }
  }
  b.curCall = null;
}

function resolve(b, s) {
  var i, u, d;
  switch (s.k) {
    case 'shell': case 'vent': case 'nova':
      fx(b, { k: 'boom', x: s.x, y: s.y, r: s.rad, c: s.dtype });
      blast(b, s.x, s.y, s.rad, s.dmg, s.dtype, s.side, s.ff || 0, s.src);
      break;
    case 'bolt': case 'arc':
      fx(b, { k: 'bolt', x: s.x, y: s.y, r: s.rad });
      blast(b, s.x, s.y, s.rad, s.dmg, s.dtype, -1, 0, null);
      break;
    case 'spore':      /* a puffball bursts, and leaves a cloud that burns and slows whoever stays in it */
      fx(b, { k: 'boom', x: s.x, y: s.y, r: s.rad, c: 'acid' });
      blast(b, s.x, s.y, s.rad, s.dmg, s.dtype, -1, 0, null);
      b.zones.push({ x: s.x, y: s.y, r: s.rad, dps: 5, dtype: 'acid', side: -1, kind: 'spore', t: 0, dur: 7 });
      break;
    case 'debris':      /* wreckage out of orbit */
      fx(b, { k: 'boom', x: s.x, y: s.y, r: s.rad, c: 'explosive' });
      blast(b, s.x, s.y, s.rad, s.dmg, s.dtype, -1, 0, null);
      break;
    case 'zap':      /* lightning called by a Weather Machine: it finds only hostiles */
      fx(b, { k: 'bolt', x: s.x, y: s.y, r: s.rad });
      blast(b, s.x, s.y, s.rad, s.dmg, 'energy', 0, 0, null);
      break;
    case 'spot':      /* an Orbital Spotter's lance, credited to the trooper who painted it */
      fx(b, { k: 'beam', x: s.x, y: s.y, r: s.rad });
      blast(b, s.x, s.y, s.rad, s.dmg, 'orbital', 0, 0, s.src);
      break;
    case 'lance':
      fx(b, { k: 'beam', x: s.x, y: s.y, r: s.rad });
      blast(b, s.x, s.y, s.rad, s.dmg, 'orbital', 0, s.ff, null);
      break;
    case 'ion':
      fx(b, { k: 'ion', x: s.x, y: s.y, r: s.rad });
      for (i = 0; i < b.units.length; i++) {
        u = b.units[i];
        if (!u.alive || u.hidden) continue;
        d = dist(u, s) - u.r;
        if (d > s.rad) continue;
        if (u.side === 1) {
          u.shield = 0; u.hitT = b.t;
          var st = b.fac.machine ? s.stun * 1.5 : s.stun;
          if (u.boss) st *= 0.5;
          if (u.kind !== 'struct') u.stun = Math.max(u.stun, st); else u.spT += st;
          hit(b, null, u, s.dmg, 'energy');
        } else if (u.kind === 'trooper') u.stun = Math.max(u.stun, u.c.big ? 3 : 1);
      }
      break;
    case 'napalm':
      var n = 7;
      for (i = 0; i < n; i++) {
        var f = i / (n - 1) - 0.5, px = s.x + Math.cos(s.ang) * s.len * f, py = s.y + Math.sin(s.ang) * s.len * f;
        fx(b, { k: 'boom', x: px, y: py, r: s.rad, c: 'fire' });
        blast(b, px, py, s.rad, s.dmg, 'fire', 0, s.ff, null);
        b.zones.push({ x: px, y: py, r: s.rad, dps: s.dps, dtype: 'fire', side: -1, kind: 'fire', t: 0, dur: s.burn, call: s.call });
      }
      break;
    case 'shuttle':
      fx(b, { k: 'ring', x: s.x, y: s.y, r: s.rad, c: '#7fe1ff' });
      evacuate(b, s);
      break;
    case 'beam':
      fx(b, { k: 'blink', x: s.x, y: s.y }); fx(b, { k: 'ring', x: s.x, y: s.y, r: s.rad, c: '#b07af0' });
      evacuate(b, s);
      break;
  }
}

function ongoing(b, s, dt) {
  var e = s.t - s.delay, rng = b.rng;
  if (s.k === 'barrage') {
    while (s.left > 0 && e >= s.next) {
      s.next += s.dur / s.shells; s.left--;
      var a = rng() * 6.283, rr = Math.sqrt(rng()) * s.rad;
      strike(b, { k: 'shell', x: s.x + Math.cos(a) * rr, y: s.y + Math.sin(a) * rr, rad: s.shellRad, dmg: s.dmg, dtype: 'explosive', delay: 0.45, side: 0, ff: s.ff, dur: 0, sub: 1, call: s.call });
    }
  } else if (s.k === 'strafe') {
    var n = 10;
    while (s.i < n && e >= s.i * (s.dur / n)) {
      var f = s.i / (n - 1) - 0.5, px = s.x + Math.cos(s.ang) * s.len * f, py = s.y + Math.sin(s.ang) * s.len * f;
      fx(b, { k: 'boom', x: px, y: py, r: s.rad, c: 'kinetic' });
      blast(b, px, py, s.rad, s.dmg, 'pierce', 0, s.ff, null);
      s.i++;
    }
  } else if (s.k === 'gunship') {
    hunt(b, s, dt);
    s.gT -= dt;
    if (s.gT <= 0) {
      s.gT = 0.24;
      var o = nearest(b, s, 1, s.rad);
      var gx = s.x + Math.cos(e * 0.9) * 170, gy = s.y + Math.sin(e * 0.9) * 110;
      s.gx = gx; s.gy = gy;
      if (o) {
        fx(b, { k: 'tracer', x1: gx, y1: gy, x2: o.x, y2: o.y, c: '#ffd27a', w: 2, snd: 'gat' });
        hit(b, null, o, s.dmg, 'explosive');
        if (s.boom > 20) fx(b, { k: 'boom', x: o.x, y: o.y, r: s.boom, c: 'explosive' });      /* Rocket pods */
        blast(b, o.x, o.y, s.boom || 20, s.dmg * 0.4, 'explosive', 0, 0, null);
      }
    }
  } else if (s.k === 'spectre') { hunt(b, s, dt); spectreStep(b, s, e, dt); }
  else if (s.k === 'shuttle') {
    s.eT -= dt;
    if (s.eT <= 0) { s.eT = 0.5; evacuate(b, s); }      /* anyone who goes down near it while it waits is lifted too */
    s.gT -= dt;
    if (s.gT <= 0) {
      s.gT = 0.3;
      var so = nearest(b, s, 1, s.gunR, awakeFoe);
      if (so) { fx(b, { k: 'tracer', x1: s.x + 10, y1: s.y - 6, x2: so.x, y2: so.y, c: '#ffd27a', w: 1.5, snd: 'gat' }); hit(b, null, so, s.gun, 'pierce'); }
    }
  }
}

/* the gunships hunt: with nothing awake left inside its circle, the orbit slides toward the nearest awake hostile anywhere on the map */
function hunt(b, s, dt) {
  if (!s.hunt || nearest(b, s, 1, s.rad * 0.85, awakeFoe)) return;
  var o = nearest(b, s, 1, 1e9, awakeFoe);
  if (!o) return;
  var dx = o.x - s.x, dy = o.y - s.y, d = hyp(dx, dy);
  if (d < 1) return;
  var st = Math.min(d, s.hunt * dt);
  s.x = clamp(s.x + dx / d * st, 40, b.W - 40); s.y = clamp(s.y + dy / d * st, 40, b.H - 40);
  s.moved = (s.moved || 0) + st;
}

/* the Spectre: a slow left-hand circle wide of the point, three guns firing down into it */
function spectreStep(b, s, e, dt) {
  var sp = D.SUPPORT.spectre, rng = b.rng, sa = e * 0.42, t;
  s.gx = s.x + Math.cos(sa) * 250; s.gy = s.y + Math.sin(sa) * 160;
  s.gT -= dt; s.bT -= dt; s.hT -= dt;
  if (s.gT <= 0) {      /* 25 mm gatling: a stream on whatever is nearest the point */
    s.gT = 0.12;
    t = nearest(b, s, 1, s.rad);
    if (t) {
      fx(b, { k: 'tracer', x1: s.gx, y1: s.gy, x2: t.x + (rng() - 0.5) * 12, y2: t.y + (rng() - 0.5) * 12, c: '#ffe7a0', w: 1.2, snd: 'gat' });
      hit(b, null, t, sp.gat * (s.pw || 1), 'pierce'); s.shots++;
    }
  }
  if (s.bT <= 0) {      /* 40 mm cannon: the toughest hostile in the circle */
    s.bT = 0.8;
    t = toughest(b, s, s.rad);
    if (t) {
      fx(b, { k: 'tracer', x1: s.gx, y1: s.gy, x2: t.x, y2: t.y, c: '#ffb347', w: 2.6, snd: 'bof' });
      fx(b, { k: 'boom', x: t.x, y: t.y, r: sp.bofRad, c: 'explosive' });
      hit(b, null, t, sp.bof * (s.pw || 1), 'explosive');
      blast(b, t.x, t.y, sp.bofRad, sp.bof * 0.5 * (s.pw || 1), 'explosive', 0, 0, null); s.shots++;
    }
  }
  if (s.hT <= 0) {      /* 105 mm howitzer: the thickest knot of hostiles with no trooper close to it */
    t = knot(b, s, s.rad, sp.clear);
    if (t) {
      s.hT = s.hEvery || 3.2;
      fx(b, { k: 'tracer', x1: s.gx, y1: s.gy, x2: t.x, y2: t.y, c: '#ffffff', w: 3.6, snd: 'how' });
      strike(b, { k: 'shell', x: t.x, y: t.y, rad: sp.howRad, dmg: sp.how * (s.pw || 1), dtype: 'explosive', delay: 0.8, side: 0, ff: T.friendly, dur: 0, sub: 1 });
      s.shots++;
    } else s.hT = 0.5;      /* nothing clear of the squad yet: look again soon */
  }
}

function toughest(b, p, rad) {
  var best = null, bh = 0, us = b.units;
  for (var i = 0; i < us.length; i++) {
    var o = us[i];
    if (!o.alive || o.side !== 1 || o.hidden || o.psiT > 0 || dist(p, o) - o.r > rad) continue;
    if (o.hp + o.shield > bh) { bh = o.hp + o.shield; best = o; }
  }
  return best;
}

function knot(b, p, rad, clear) {
  var best = null, bv = 1.5, us = b.units, i, j, o, q, v, near;
  for (i = 0; i < us.length; i++) {
    o = us[i];
    if (!o.alive || o.side !== 1 || o.hidden || o.psiT > 0 || dist(p, o) > rad) continue;
    near = false;
    for (j = 0; j < us.length; j++) { q = us[j]; if (q.alive && q.kind === 'trooper' && dist(q, o) < clear) { near = true; break; } }
    if (near) continue;
    v = o.kind === 'struct' || o.boss ? 2 : 0;
    for (j = 0; j < us.length; j++) { q = us[j]; if (q.alive && q.side === 1 && !q.hidden && dist(q, o) < 70) v += 1; }
    if (v > bv) { bv = v; best = o; }
  }
  return best;
}

function stepZones(b, dt) {
  var i, j, us = b.units, u, z;
  for (j = 0; j < us.length; j++) us[j].inPool = false;
  for (i = b.zones.length - 1; i >= 0; i--) {
    z = b.zones[i];
    if (!z.perm) { z.t += dt; if (z.t >= z.dur) { b.zones.splice(i, 1); continue; } }
    b.curCall = z.call || null;
    for (j = 0; j < us.length; j++) {
      u = us[j];
      if (!u.alive || u.hidden || u.kind === 'struct') continue;
      if (z.side !== -1 && u.side === z.side) continue;
      if (hyp(u.x - z.x, u.y - z.y) > z.r + u.r * 0.5) continue;
      if (z.kind === 'toxic' || z.kind === 'spore') {
        if (u.side === 1 && (b.toxicImmune || u.idle)) continue;
        if (u.kind === 'turret') continue;
        u.inPool = true; u.pool = z;
        hit(b, null, u, z.dps * dt * (u.side === 0 && b.medic ? 0.5 : 1), z.dtype, { quiet: 1 });
      } else {
        hit(b, z.src || null, u, z.dps * dt, z.dtype);
      }
    }
  }
  b.curCall = null;
  for (i = 0; i < b.haz.length; i++) if (b.haz[i].k === 'well') stepWell(b, b.haz[i], dt);
}

/* a gravity well drags everything that can move toward its core, and crushes what reaches it. Troopers in its
   inner part try to walk out, as they do from a toxic pool. Sleeping camps, structures and turrets stay put. */
function stepWell(b, w, dt) {
  for (var i = 0; i < b.units.length; i++) {
    var u = b.units[i];
    if (!u.alive || u.hidden || u.kind === 'struct' || u.kind === 'turret' || u.idle) continue;
    var dx = w.x - u.x, dy = w.y - u.y, d = Math.sqrt(dx * dx + dy * dy);
    if (d > w.r) continue;
    if (d > 2) { var pull = T.wellPull * (1 - d / w.r) + 6; u.x += dx / d * pull * dt; u.y += dy / d * pull * dt; }
    if (u.side === 0 && d < w.r * 0.6) { u.inPool = true; u.pool = w; }
    if (d < T.wellCore + u.r * 0.5) hit(b, null, u, T.wellDps * dt, 'raw', { quiet: 1 });
  }
}

/* ---- evolving enemies ---- */
/* a hostile left alive changes: tougher, harder hitting, and its faction's trait; T.evoMax times at most.
   quiet: no effect or count, and half the boost, for a boss that arrives already changed */
function evolve(b, u, quiet) {
  var n = (u.evoN || 0) + 1, E = D.EVOLVE[b.faction];
  if (!u.alive || n > T.evoMax || !E) return false;
  var hm = quiet ? 1 + (T.evoHp - 1) * T.evoBoss : T.evoHp, dm = quiet ? 1 + (T.evoDmg - 1) * T.evoBoss : T.evoDmg;
  u.evoN = n; u.evo = 0;
  u.max *= hm; u.hp *= hm;
  u.dmg *= dm; if (u.boom) u.boom.dmg *= dm; if (u.burnBase) u.burnBase *= dm;
  u.spd *= T.evoSpd; u.r += 1.5; u.cost = (u.cost || 1) * 1.5;
  if (E.k === 'regen') u.regen = (u.regen || 0) + E.v;
  else if (E.k === 'plate') u.dr = Math.min(0.5, (u.dr || 0) + E.v);
  else if (E.k === 'shield') { var add = u.max * E.v; u.shieldMax = (u.shieldMax || 0) + add; u.shield = (u.shield || 0) + add; }
  else if (E.k === 'quick') { u.rate *= E.v; u.spd *= E.v2; }
  else if (E.k === 'fury') { u.dmg *= E.v; if (u.boom) u.boom.dmg *= E.v; if (u.burnBase) u.burnBase *= E.v; }
  var nm = u.d.name, pre = n === 1 ? 'Evolved ' : 'Apex ';
  u.name = /^The /.test(nm) ? 'The ' + pre + nm.slice(4) : pre + nm;
  if (!quiet) {
    b.stats.evo++;
    fx(b, { k: 'text', x: u.x, y: u.y - u.r - 12, s: n === 1 ? 'EVOLVED' : 'APEX', c: b.fac.accent });
    fx(b, { k: 'ring', x: u.x, y: u.y, r: u.r + 18, c: b.fac.accent });
  }
  return true;
}
/* mega evolution, past Apex: set by a d20 on a push, it happens when the camp wakes. The elite grows huge, hits harder and splashes,
   carries its faction's trait several times over, shakes off long stuns, and changes no further */
function megaEvolve(b, u) {
  var E = D.EVOLVE[b.faction], M = D.MEGA[b.faction] || {}, hm = (T.megaHp + T.megaHpTier * (b.tier - 1)) * (M.hp || 1), dm = T.megaDmg * (M.dmg || 1), add;
  if (!u.alive || !u.megaSet) return false;
  u.megaSet = false; u.mega = true; u.evoN = T.evoMax + 1; u.evo = 0;
  u.max *= hm; u.hp = u.max;
  u.dmg *= dm; if (u.boom) u.boom.dmg *= dm; if (u.burnBase) u.burnBase *= dm;
  u.spd *= T.megaSpd; u.r *= T.megaSize; u.aoe = Math.max(u.aoe || 0, T.megaAoe);
  u.cost = (u.cost || 1) * 4; u.prio = Math.max(u.prio || 1, 3);
  if (E) {
    if (E.k === 'regen') u.regen = E.v * T.megaTrait;
    else if (E.k === 'plate') u.dr = Math.min(0.5, E.v * T.megaTrait);
    else if (E.k === 'shield' && !b.wx.noShield) { add = u.max * E.v * T.megaTrait; u.shieldMax = (u.shieldMax || 0) + add; u.shield = (u.shield || 0) + add; }
    else if (E.k === 'quick') { u.rate *= 1 + (E.v - 1) * T.megaTrait; u.spd *= 1 + (E.v2 - 1) * T.megaTrait; }
    else if (E.k === 'fury') { add = 1 + (E.v - 1) * T.megaTrait; u.dmg *= add; if (u.boom) u.boom.dmg *= add; if (u.burnBase) u.burnBase *= add; }
  }
  u.name = 'Mega ' + u.d.name;
  b.megaUp++; b.stats.evo++;
  fx(b, { k: 'mega', x: u.x, y: u.y, r: u.r, c: b.fac.accent, s: u.name });
  return true;
}
Sim.megaEvolve = megaEvolve;
Sim.evolve = evolve;
Sim.hit = hit;
Sim._spawnWave = spawnWave; Sim._stepEvolve = stepEvolve;      /* for the checks */

/* awake hostiles count toward their next change, faster on the outer worlds and near a catalyst; evolved Brood regrow */
function stepEvolve(b, dt) {
  var us = b.units, i, j, u, cat = null, rate;
  for (i = 0; i < us.length; i++) { u = us[i]; if (u.alive && u.side === 1 && u.d && u.d.evoAura && !u.idle && !u.hidden) (cat = cat || []).push(u); }
  for (i = 0; i < us.length; i++) {
    u = us[i];
    if (!u.alive || u.side !== 1 || u.kind !== 'enemy') continue;
    if (u.regen && u.hp < u.max && b.t - u.hitT > 2) u.hp = Math.min(u.max, u.hp + u.max * u.regen * dt);
    if (u.idle || u.hidden || u.boss || u.psiT > 0 || (u.evoN || 0) >= T.evoMax) continue;
    rate = b.evoMul * (u.wv || b.type === 'hold' ? T.evoWave : 1);      /* a hold's hostiles, and any that came in a wave, change at a slower pace */
    if (cat) for (j = 0; j < cat.length; j++) if (cat[j] !== u && dist(u, cat[j]) <= cat[j].d.evoAura) { rate *= T.evoAuraMul; break; }
    u.evo = (u.evo || 0) + dt * rate;
    if (u.evo >= T.evoTime * (u.evoN ? T.evoNext : 1)) evolve(b, u);
  }
}

function stepProj(b, dt) {
  for (var i = b.proj.length - 1; i >= 0; i--) {
    var p = b.proj[i];
    p.t += dt;
    var f = Math.min(1, p.t / p.dur);
    p.x = p.sx + (p.tx - p.sx) * f; p.y = p.sy + (p.ty - p.sy) * f;
    if (f >= 1) {
      fx(b, { k: 'boom', x: p.tx, y: p.ty, r: p.rad, c: p.dtype });
      blast(b, p.tx, p.ty, p.rad, p.dmg, p.dtype, p.side, 0, p.src);
      b.proj.splice(i, 1);
    }
  }
}

function collide(b) {
  var us = b.units, ob = b.obst, i, j, u, v, o, dx, dy, d2, d, rr;
  for (i = 0; i < us.length; i++) {
    u = us[i];
    if (!u.alive || u.hidden) continue;
    var fixed = u.kind === 'struct' || u.kind === 'turret';
    u.cover = false;
    for (j = 0; j < ob.length; j++) {
      o = ob[j]; dx = u.x - o.x; dy = u.y - o.y; d2 = dx * dx + dy * dy; rr = u.r + o.r;
      if (d2 < (rr + 16) * (rr + 16)) {
        u.cover = true;
        if (!fixed && d2 < rr * rr) {
          d = Math.sqrt(d2) || 0.01;
          u.x = o.x + dx / d * rr; u.y = o.y + dy / d * rr;
          if (u.moving) { var sg = (u.id & 1) ? 1 : -1; u.x += -dy / d * 0.7 * sg; u.y += dx / d * 0.7 * sg; }
        }
      }
    }
    for (j = i + 1; j < us.length; j++) {
      v = us[j];
      if (!v.alive || v.hidden) continue;
      dx = v.x - u.x; dy = v.y - u.y; d2 = dx * dx + dy * dy; rr = (u.r + v.r) * 0.9;
      if (d2 >= rr * rr) continue;
      d = Math.sqrt(d2);
      if (d < 0.01) { dx = 1; dy = 0; d = 1; }
      var push = (rr - d), vf = v.kind === 'struct' || v.kind === 'turret';
      if (fixed && vf) continue;
      var a = fixed ? 0 : vf ? 1 : 0.5;
      u.x -= dx / d * push * a; u.y -= dy / d * push * a;
      v.x += dx / d * push * (1 - a); v.y += dy / d * push * (1 - a);
    }
    if (!fixed) { u.x = clamp(u.x, 10, b.W - 10); u.y = clamp(u.y, 10, b.H - 10); }
  }
}

/* ------------------------------------------------------------------ shooting */
function fire(b, u, tgt) {
  if (u.cd > 0) return;
  var rateM = u.side === 0 ? (u.m ? u.m.rate : b.pmods.rate) : b.emods.rate;
  var rate = u.rate * rateM * (u.buffT > 0 ? 2 : 1) * (u.shakeT > 0 ? T.shakeRate : 1) * (u.linkT > b.t ? D.AUGMENTS.mechlink.rate : 1);
  if (rate <= 0) return;
  u.cd = 1 / rate;
  var dmg = u.dmg, i, o, bd = u.bd;
  u.a = Math.atan2(tgt.y - u.y, tgt.x - u.x);
  if (bd && bd.crit > 0 && b.rng() < bd.crit) { dmg *= bd.critMul; if (dmg > 24) fx(b, { k: 'text', x: tgt.x, y: tgt.y - tgt.r - 6, s: 'CRIT', c: '#ffd24a' }); }
  if (u.cone) {
    var R = effRange(b, u);
    for (i = 0; i < b.units.length; i++) {
      o = b.units[i];
      if (!o.alive || o.side === u.side || o.hidden) continue;
      var dd = dist(u, o) - o.r;
      if (dd > R) continue;
      var da = Math.atan2(o.y - u.y, o.x - u.x) - u.a;
      while (da > 3.1416) da -= 6.2832;
      while (da < -3.1416) da += 6.2832;
      if (Math.abs(da) > u.cone && dd > 14) continue;
      hit(b, u, o, dmg, 'fire');
      if (o.alive) { o.burn = (u.burnBase || 4) * u.ds * (bd ? bd.burn : 1) * (u.burnMul || 1); o.burnT = 3; o.burnBy = u; }
    }
    fx(b, { k: 'flame', x: u.x, y: u.y, a: u.a, r: R, w: u.cone });
    return;
  }
  if (u.melee) {
    fx(b, { k: 'slash', x: tgt.x, y: tgt.y, side: u.side, big: u.aoe > 0 });
    if (u.aoe) blast(b, tgt.x, tgt.y, u.aoe, dmg * 0.6, u.dtype, u.side, 0, u);
    hit(b, u, tgt, dmg, u.dtype);
    if (bd && bd.maul) for (i = 0; i < b.units.length; i++) { o = b.units[i]; if (o !== tgt && o.alive && o.side === 1 && !o.hidden && dist(o, tgt) - o.r <= bd.maul) hit(b, u, o, dmg * 0.5, u.dtype); }
    return;
  }
  if (u.lob) { launch(b, u, tgt.x, tgt.y, dmg, u.aoe, u.dtype, u.side === 0 ? 'grenade' : (u.dtype === 'acid' ? 'acid' : 'rocket')); return; }
  var accM = u.side === 0 ? (u.m ? u.m.acc : b.pmods.acc) : b.emods.acc;
  var ok = b.rng() < u.acc * accM * (u.shakeT > 0 ? T.shakeAcc : 1);
  if (bd && bd.dbl && b.rng() < bd.dbl) u.cd = Math.min(u.cd, 0.08);
  var ex = tgt.x, ey = tgt.y;
  if (!ok) { ex += (b.rng() - 0.5) * 50; ey += (b.rng() - 0.5) * 50; }
  fx(b, { k: 'tracer', x1: u.x + Math.cos(u.a) * u.r, y1: u.y + Math.sin(u.a) * u.r, x2: ex, y2: ey, c: tracerColor(u), w: u.dmg > 25 ? 2.4 : 1.2, m: 1 });
  if (!ok) return;
  if (u.aoe) blast(b, tgt.x, tgt.y, u.aoe, dmg * 0.5, u.dtype, u.side, 0, u);
  hit(b, u, tgt, dmg, u.dtype, { cover: 1 });
  if (u.aug && u.aug.ricochet && b.rng() < D.AUGMENTS.ricochet.chance) {      /* Ricochet Rounds */
    var ra = D.AUGMENTS.ricochet, ro = nearest(b, tgt, 1, ra.hop, function (e) { return e !== tgt && !e.idle; });
    if (ro) { fx(b, { k: 'tracer', x1: tgt.x, y1: tgt.y, x2: ro.x, y2: ro.y, c: ra.color, w: 1.2, m: 1 }); hit(b, u, ro, dmg * ra.mul, u.dtype); }
  }
  if ((u.c && u.c.slowHit) || (u.d && u.d.slowHit)) tgt.slowT = bd ? bd.slowMul : 1;
  else if (bd && bd.slow) tgt.slowT = Math.max(tgt.slowT, bd.slow);
}
function tracerColor(u) {
  if (u.dtype === 'energy') return u.side === 0 ? '#7fe9ff' : '#c79bff';
  return u.side === 0 ? '#ffe9a8' : '#ff8a6a';
}

/* ------------------------------------------------------------------ troopers */
function dangerVec(b, u) {
  var vx = 0, vy = 0, i, s, d, dx, dy;
  for (i = 0; i < b.strikes.length; i++) {
    s = b.strikes[i];
    if (s.safe || s.k === 'ion') continue;
    if (s.side === 0 && !(s.ff > 0)) continue;
    if (s.hit && !(s.k === 'barrage')) continue;
    if (s.line) {
      var cx = Math.cos(s.ang), cy = Math.sin(s.ang);
      var along = (u.x - s.x) * cx + (u.y - s.y) * cy;
      if (Math.abs(along) > s.len / 2 + s.rad) continue;
      var perp = -(u.x - s.x) * cy + (u.y - s.y) * cx;
      if (Math.abs(perp) > s.rad + 16) continue;
      var sg = perp >= 0 ? 1 : -1;
      vx += -cy * sg; vy += cx * sg;
    } else {
      dx = u.x - s.x; dy = u.y - s.y; d = hyp(dx, dy);
      if (d > s.rad + 16) continue;
      if (d < 1) { dx = (u.id & 1) ? 1 : -1; dy = 0.3; d = 1; }
      vx += dx / d; vy += dy / d;
    }
  }
  for (i = 0; i < b.zones.length; i++) {
    s = b.zones[i];
    if (s.kind !== 'fire' || s.side === 0) continue;
    dx = u.x - s.x; dy = u.y - s.y; d = hyp(dx, dy);
    if (d > s.r + 12) continue;
    if (d < 1) { dx = 1; dy = 0; d = 1; }
    vx += dx / d; vy += dy / d;
  }
  d = hyp(vx, vy);
  if (d < 0.01) return null;
  return { x: vx / d, y: vy / d };
}

/* quiet: a trooper told to stay leaves sleeping hostiles alone, so a post never wakes a camp by itself */
function pickTarget(b, u, R, quiet) {
  var S = R * 1.2 + 50, best = null, bs = -1e9, us = b.units, prio = u.c && u.c.prio;
  for (var i = 0; i < us.length; i++) {
    var o = us[i];
    if (!o.alive || o.side !== 1 || o.hidden || (quiet && o.idle) || o.psiT > 0) continue;
    var d = dist(u, o) - o.r;
    if (d > S) continue;
    var sc = -d;
    if (o.kind === 'struct') sc -= (o.range > 0 ? 120 : 380);
    if (d <= R) { sc += 120; if (prio) sc += o.prio * 300 + (o.boss ? 150 : 0); }
    if (o.idle) sc -= 80;
    if (sc > bs) { bs = sc; best = o; }
  }
  return best;
}

/* the trooper this one escorts, standing or down; null before that trooper has landed */
function wardUnit(b, u) {
  var w = u.ward === null || u.ward === undefined ? null : Sim.unitOf(b, u.ward);
  return w && (w.alive || w.downed) ? w : null;
}
/* Screen looks for the awake hostile nearest the trooper inside the ground around the post, Escort for the one nearest the ward */
function orderTarget(b, u, R, w) {
  var best = null, bs = 1e9, us = b.units, look = u.order === 'screen' ? D.ORDERS.screen.reach : D.ORDERS.escort.look;
  for (var i = 0; i < us.length; i++) {
    var o = us[i];
    if (!o.alive || o.side !== 1 || o.hidden || o.idle || o.kind === 'struct' || o.psiT > 0) continue;
    var d = (u.order === 'screen' ? hyp(o.x - u.ax, o.y - u.ay) : dist(w, o)) - o.r;
    if (d > look) continue;
    var sc = u.order === 'screen' ? dist(u, o) - o.r : d;
    if (sc < bs) { bs = sc; best = o; }
  }
  return best;
}
/* may this trooper leave its place to get at a target? */
function mayReach(b, u, w) {
  if (u.order === 'push') return true;
  if (u.order === 'escort' && w) return dist(u, w) < D.ORDERS.escort.reach;
  return u.ax === undefined || hyp(u.x - u.ax, u.y - u.ay) < (u.order === 'screen' ? D.ORDERS.screen.reach : D.ORDERS.hold.reach);
}
function walkToPost(b, u, dt) {
  u.goT -= dt;
  if (u.goT <= 0 || hyp(u.x - u.ax, u.y - u.ay) <= 10) { u.go = false; return; }
  moveTo(b, u, u.ax, u.ay, dt, 1);
}

function trooperAI(b, u, dt) {
  var R = effRange(b, u);
  u.moving = false;
  var fab = u.fabT > b.t ? D.AUGMENTS.fabricator.ab : 1;      /* Ability Fabricator */
  u.ab -= dt * fab;
  if (u.buffT > 0) u.buffT -= dt;
  if (fev(b, 'plate1', 2) && u.hp < u.max) u.hp = Math.min(u.max, u.hp + D.FIT_NUM.gel * dt);      /* Med gel */
  if (u.aug) augStep(b, u, dt, R);
  var hold = u.order !== 'push', w = u.order === 'escort' ? wardUnit(b, u) : null;
  var av = dangerVec(b, u);
  if (u.ab <= 0) useAbility(b, u, R);
  if (u.c2) { u.ab2 -= dt * fab; if (u.ab2 <= 0) crossAbility(b, u, R); }
  if (u.meds > 0) { u.medT -= dt; if (u.medT <= 0 && medNeed(b, u)) useMed(b, u); }
  if (u.cls === 'engineer') { u.svcT -= dt; if (u.svcT <= 0) serviceTurret(b, u); }
  if (u.cls === 'medic' && !av && !u.go && medicAI(b, u, dt)) return;
  u.retT -= dt;
  var tgt = u.tgt;
  if (!tgt || !tgt.alive || tgt.hidden || u.retT <= 0) {
    tgt = (u.order === 'screen' && u.ax !== undefined) || w ? orderTarget(b, u, R, w) : null;
    if (!tgt) tgt = pickTarget(b, u, R, hold && u.own);
    u.tgt = tgt; u.retT = 0.4 + b.rng() * 0.2;
  }
  if (av) moveTo(b, u, u.x + av.x * 60, u.y + av.y * 60, dt, 1.15);
  else if (u.inPool && u.pool && !(tgt && u.melee)) { moveTo(b, u, u.x + (u.x - u.pool.x), u.y + (u.y - u.pool.y) + 0.5, dt, 1); }
  else if (u.go) walkToPost(b, u, dt);
  else if (w && dist(u, w) > 95 && !(tgt && u.melee && dist(w, tgt) < 120)) moveTo(b, u, w.x, w.y, dt, 1.05);
  if (tgt) {
    var d = dist(u, tgt) - tgt.r;
    if (!av && !u.moving) {
      if (d > R * 0.96) {
        if (mayReach(b, u, w)) moveTo(b, u, tgt.x, tgt.y, dt, 1);
      } else if (u.c.kite) {
        var near = nearest(b, u, 1, u.c.kite, notStruct);
        if (near && !near.idle) moveTo(b, u, u.x + (u.x - near.x), u.y + (u.y - near.y), dt, 0.8);
      }
    }
    if (d <= R) fire(b, u, tgt);
  } else if (!av && !u.moving && !fetchItem(b, u, dt) && !(u.cls === 'engineer' && seekTurret(b, u, dt))) advance(b, u, dt, R, hold);
}

/* with nothing to shoot, a trooper goes for the nearest drop that is safe to reach: no awake hostile beside it, no sleeping
   camp's ring around it, and for a trooper holding a post or guarding a ward, not far from that. One trooper goes for each drop. */
function fetchItem(b, u, dt) {
  if (!b.items.length || !b.landed) return false;
  var best = null, bd = T.fetchReach, i, j, it, d, c, w = u.order === 'escort' ? wardUnit(b, u) : null, post = u.order !== 'push' && u.ax !== undefined;
  for (i = 0; i < b.items.length; i++) {
    it = b.items[i];
    if (it.by && it.by !== u.id && b.t - it.byT < 0.6) continue;
    if (it.drone) continue;      /* a drone is already on its way */
    if (it.k === 'medkit' && (u.meds || 0) >= T.medCarry) continue;
    d = hyp(u.x - it.x, u.y - it.y);
    if (d >= bd) continue;
    if (w ? hyp(w.x - it.x, w.y - it.y) > T.fetchHold * 0.6 : post && hyp(u.ax - it.x, u.ay - it.y) > T.fetchHold) continue;
    if (nearest(b, it, 1, T.fetchSafe, awakeFoe)) continue;
    for (j = 0; j < b.camps.length; j++) { c = b.camps[j]; if (!c.awake && hyp(c.x - it.x, c.y - it.y) < T.aggro + 20) break; }
    if (j < b.camps.length) continue;
    bd = d; best = it;
  }
  if (!best) return false;
  best.by = u.id; best.byT = b.t;
  moveTo(b, u, best.x, best.y, dt, 1.1);
  return true;
}
function awakeFoe(o) { return !o.idle; }

function advance(b, u, dt, R, hold) {
  if (u.order === 'escort') {
    /* stand on the side of the ward that faces the nearest awake hostile */
    var wd = wardUnit(b, u);
    if (wd) {
      var foe = nearest(b, wd, 1, 520, function (e) { return !e.idle; }), ex = wd.x, ey = wd.y;
      if (foe) { var fd = dist(wd, foe) || 1; ex += (foe.x - wd.x) / fd * 38; ey += (foe.y - wd.y) / fd * 38; }
      if (hyp(u.x - ex, u.y - ey) > (foe ? 14 : 48)) moveTo(b, u, ex, ey, dt, 1);
      return;
    }
  }
  if (hold) {
    if (u.ax !== undefined && hyp(u.x - u.ax, u.y - u.ay) > 12) moveTo(b, u, u.ax, u.ay, dt, 1);
    return;
  }
  var g = b.goal;
  if (!g) return;
  var d = dist(u, g) - g.r;
  var want = u.melee ? 0 : R * u.c.stand * 0.9;
  if (d <= want) return;
  if (b.pushN > 1) {
    var dc = hyp(u.x - b.px, u.y - b.py), gc = hyp(g.x - b.px, g.y - b.py);
    if (dc > 140 && d + g.r < gc - 30) return;
  }
  moveTo(b, u, g.x, g.y, dt, 1);
}

/* a Medic given a post of their own, or a ward, only treats troopers that can be healed without leaving it far behind */
function patientInReach(b, u, o) {
  if (!u.own || u.order === 'push') return true;
  var w = u.order === 'escort' ? wardUnit(b, u) : null;
  if (w) return o === w || dist(w, o) < D.ORDERS.escort.reach + 90;
  if (u.ax === undefined) return true;
  return hyp(o.x - u.ax, o.y - u.ay) < D.ORDERS[u.order === 'screen' ? 'screen' : 'hold'].reach + 90;
}

function medicAI(b, u, dt) {
  var i, o, d;
  var dn = null;
  if (u.revive > 0) for (i = 0; i < b.downed.length; i++) {
    o = b.downed[i];
    if (!patientInReach(b, u, o)) continue;
    if (dist(u, o) < 260 && nearest(b, o, 1, 70, notStruct) === null && (!dn || dist(u, o) < dist(u, dn))) dn = o;
  }
  if (dn) {
    d = dist(u, dn);
    if (d > 22) { moveTo(b, u, dn.x, dn.y, dt, 1); u.revT = 0; }
    else {
      u.revT = (u.revT || 0) + dt; u.healTgt = dn;
      if (u.revT >= 2.5) {
        dn.alive = true; dn.downed = false; dn.hp = dn.max * 0.4; dn.stun = 0; dn.burnT = 0;
        b.downed.splice(b.downed.indexOf(dn), 1); b.lost--; u.revive = 0; u.revT = 0; u.revived++;
        fx(b, { k: 'text', x: dn.x, y: dn.y - 16, s: 'REVIVED', c: '#6fd69a' });
        fx(b, { k: 'ring', x: dn.x, y: dn.y, r: 40, c: '#6fd69a' });
      }
    }
    return true;
  }
  var best = null, br = 0.8;
  for (i = 0; i < b.units.length; i++) {
    o = b.units[i];
    if (!o.alive || o.kind !== 'trooper' || o === u) continue;
    if (dist(u, o) > 320 || !patientInReach(b, u, o)) continue;
    var ratio = o.hp / o.max;
    if (ratio < br) { br = ratio; best = o; }
  }
  if (!best) {
    if (u.hp < u.max * 0.6) u.hp = Math.min(u.max, u.hp + u.c.heal * 0.4 * dt);
    return false;
  }
  d = dist(u, best);
  if (d > 120) moveTo(b, u, best.x, best.y, dt, 1);
  if (d <= 170) {
    var h = Math.min(best.max - best.hp, u.c.heal * (1 + 0.06 * (u.lvl - 1)) * u.bd.heal * dt);   /* only health really restored counts toward promotion */
    best.hp += h; u.healed += h; u.healTgt = best;
    u.a = Math.atan2(best.y - u.y, best.x - u.x);
  }
  return true;
}

/* the second class's ability: it runs as that class would run it, at T.crossPow strength off the trooper's own
   damage, with general feats only, and keeps its own clock */
function crossAbility(b, u, R) {
  var c = u.c, bd = u.bd, ds = u.ds, dmg = u.dmg, ab = u.ab, abMax = u.abMax;
  u.c = u.c2; u.bd = u.bd2; u.ds = ds * T.crossPow; u.dmg = u.c2.dmg * u.ds; u.abMax = u.ab2Max;
  useAbility(b, u, R);
  u.ab2 = u.ab;
  u.c = c; u.bd = bd; u.ds = ds; u.dmg = dmg; u.ab = ab; u.abMax = abMax;
}

/* medipacks: carried in a pouch and used by themselves when the carrier, or a squadmate close by, is badly hurt, or at once
   on the player's word (Sim.useMed) */
function medNeed(b, u) {
  if (u.hp < u.max * T.medSelf) return true;
  for (var i = 0; i < b.units.length; i++) { var o = b.units[i]; if (o !== u && o.alive && o.kind === 'trooper' && o.hp < o.max * T.medOther && dist(u, o) <= T.medReach) return true; }
  return false;
}
function useMed(b, u) {
  if (!u.alive || u.downed || !(u.meds > 0)) return false;
  u.meds--; u.medT = 1.5;
  medHeal(b, u);
  b.stats.meds = (b.stats.meds || 0) + 1;
  return true;
}
/* one medipack heals one trooper: the most hurt within reach, the carrier included */
function medHeal(b, u) {
  var I = D.ITEMS.medkit, best = u, j, o;
  for (j = 0; j < b.units.length; j++) { o = b.units[j]; if (o.alive && o.kind === 'trooper' && dist(o, u) <= T.medReach && o.hp / o.max < best.hp / best.max) best = o; }
  best.hp = Math.min(best.max, best.hp + best.max * T.medHeal);
  if (best !== u) fx(b, { k: 'tracer', x1: u.x, y1: u.y, x2: best.x, y2: best.y, c: I.color, w: 1.5 });
  fx(b, { k: 'ring', x: best.x, y: best.y, r: 26, c: I.color });
  fx(b, { k: 'text', x: best.x, y: best.y - 30, s: I.name, c: I.color });
  return best;
}

/* Engineers keep turrets running: a sentry gun in reach that is running down or hurt gets more time and some health back,
   up to T.svcCap times its first life in all. Rigger drones are not turrets for this. */
function needsService(o) {
  return o.alive && o.kind === 'turret' && o.side === 0 && o.key !== 'drone' && o.life0 > 0 && (o.ext || 0) < o.life0 * T.svcCap - 0.01 &&
    (o.life < o.life0 * T.svcAt || o.hp < o.max * T.svcAt);
}
function serviceTurret(b, u) {
  var best = null, i, o;
  for (i = 0; i < b.units.length; i++) { o = b.units[i]; if (needsService(o) && dist(u, o) <= T.svcReach && (!best || o.life < best.life)) best = o; }
  if (!best) { u.svcT = 0.5; return false; }
  var add = Math.min(T.svcAdd, best.life0 * T.svcCap - (best.ext || 0)), col = D.CLASSES.engineer.color;
  best.life += add; best.ext = (best.ext || 0) + add;
  if (best.life > best.lifeMax) best.lifeMax = best.life;
  best.hp = Math.min(best.max, best.hp + best.max * T.svcHp);
  u.svcT = T.svcCd; u.svc++; u.svcAdd += add;
  b.stats.svc = (b.stats.svc || 0) + 1;
  fx(b, { k: 'tracer', x1: u.x, y1: u.y, x2: best.x, y2: best.y, c: col, w: 1.5 });
  fx(b, { k: 'text', x: best.x, y: best.y - 16, s: '+' + Math.round(add) + ' s', c: col });
  return true;
}
/* an Engineer who holds ground (any order but Push) and has nothing to shoot walks over to a turret that needs it, inside the
   reach of a post, and waits by it. On Push the Engineer keeps up with the squad and services only what is in reach. */
function seekTurret(b, u, dt) {
  if (u.order === 'push') return false;
  var best = null, bd = 320, i, o, d;
  for (i = 0; i < b.units.length; i++) {
    o = b.units[i];
    if (!needsService(o) || !patientInReach(b, u, o)) continue;
    d = dist(u, o);
    if (d < bd) { bd = d; best = o; }
  }
  if (!best) return false;
  if (bd <= T.svcReach * 0.7) return true;
  if (nearest(b, best, 1, T.fetchSafe, awakeFoe)) return false;
  moveTo(b, u, best.x, best.y, dt, 1);
  return true;
}

function useAbility(b, u, R) {
  var quiet = u.own && u.order !== 'push', id = u.c.ab.id, used = false, i, j, o, list, tgt = u.tgt && u.tgt.alive && !u.tgt.hidden ? u.tgt : null;
  var inR = tgt && dist(u, tgt) - tgt.r <= R, nm = null, q, k;
  switch (id) {
    case 'frag':
      if (inR && (countNear(b, tgt, 1, 62) >= 2 || tgt.max > 150)) { launch(b, u, tgt.x, tgt.y, 55 * u.ds * u.bd.abDmg, 56, 'explosive', 'grenade'); used = true; }
      break;
    case 'overdrive':
      if (inR) { u.buffT = 4 + u.bd.abDur; used = true; }
      break;
    case 'killshot':
      o = null;
      for (i = 0; i < b.units.length; i++) { var e = b.units[i]; if (e.alive && e.side === 1 && !e.hidden && !(quiet && e.idle) && e.kind !== 'struct' && dist(u, e) - e.r <= R && (!o || e.hp > o.hp)) o = e; }
      if (o) {
        u.a = Math.atan2(o.y - u.y, o.x - u.x);
        fx(b, { k: 'tracer', x1: u.x, y1: u.y, x2: o.x, y2: o.y, c: '#ffffff', w: 3.5, m: 1 });
        hit(b, u, o, u.dmg * 3.2 * u.bd.abDmg, 'pierce'); u.cd = 1.2; used = true;
      }
      break;
    case 'stim':
      var hurt = 0, bad = false;
      list = [];
      for (i = 0; i < b.units.length; i++) { o = b.units[i]; if (o.alive && o.kind === 'trooper' && dist(u, o) <= 150) { list.push(o); if (o.hp < o.max * 0.75) hurt++; if (o.hp < o.max * 0.4) bad = true; } }
      if (hurt >= 2 || bad) {
        for (i = 0; i < list.length; i++) { var h = Math.min(list[i].max - list[i].hp, 32 * u.ds * u.bd.heal); list[i].hp += h; u.healed += h; if (u.bd.stimRally) list[i].rallyT = Math.max(list[i].rallyT, u.bd.stimRally); }
        fx(b, { k: 'ring', x: u.x, y: u.y, r: 150, c: '#6fd69a' }); used = true;
      }
      break;
    case 'sentry':
      if (inR) { makeTurret(b, u.x + Math.cos(u.a) * 22, u.y + Math.sin(u.a) * 22, false, u); if (u.bd.twin) makeTurret(b, u.x - Math.sin(u.a) * 26, u.y + Math.cos(u.a) * 26, false, u); used = true; }
      break;
    case 'inferno':
      if (countNear(b, u, 1, 95) >= 3 || (tgt && dist(u, tgt) - tgt.r < 60 && tgt.max > 120)) {
        b.zones.push({ x: u.x, y: u.y, r: 95 * u.bd.abRad, dps: 20 * u.ds, dtype: 'fire', side: 0, kind: 'fire', t: 0, dur: 5 + u.bd.abDur, src: u });
        fx(b, { k: 'ring', x: u.x, y: u.y, r: 95 * u.bd.abRad, c: '#f0743a' }); used = true;
      }
      break;
    case 'taunt':
      list = [];
      for (i = 0; i < b.units.length; i++) { o = b.units[i]; if (o.alive && o.side === 1 && o.kind === 'enemy' && !o.idle && !o.boss && dist(u, o) <= 175 * u.bd.abRad) list.push(o); }
      if (list.length >= 2) {
        for (i = 0; i < list.length; i++) { list[i].tauntBy = u; list[i].tauntT = 4; }
        u.shield = u.shieldMax > 0 ? Math.max(u.shield, 50 * u.ds * u.bd.abDmg) : 50 * u.ds * u.bd.abDmg;
        /* the shockwave: the maul struck into the ground. Every hostile close by takes a blow and all but bosses and structures
           reel for a moment; troopers are never hurt by it */
        var shockR = 110 * u.bd.abRad;
        for (i = 0; i < b.units.length; i++) { o = b.units[i]; if (o.alive && o.side === 1 && !o.hidden && !o.boss && o.kind !== 'struct' && dist(u, o) - o.r <= shockR) o.stun = Math.max(o.stun, 0.6); }
        blast(b, u.x, u.y, shockR, 45 * u.ds * u.bd.abDmg, 'melee', 0, 0, u);
        fx(b, { k: 'boom', x: u.x, y: u.y, r: shockR * 0.55, c: 'melee' }); fx(b, { k: 'ring', x: u.x, y: u.y, r: shockR, c: '#ffffff' });
        fx(b, { k: 'ring', x: u.x, y: u.y, r: 175 * u.bd.abRad, c: '#b9c4d6' }); used = true;
      }
      break;
    case 'mark':
      for (j = 0; j <= (u.bd.marks || 0); j++) {
      o = null;
      for (i = 0; i < b.units.length; i++) { var m = b.units[i]; if (m.alive && m.side === 1 && !m.hidden && !m.idle && m.markT <= 0 && dist(u, m) - m.r <= R * 1.4 && (!o || m.hp > o.hp)) o = m; }
      if (o && o.hp > 60) { o.markT = (6 + u.bd.abDur) * u.bd.heal; fx(b, { k: 'mark', x: o.x, y: o.y }); used = true; }
      }
      break;
    case 'cluster':
      if (inR) { for (i = 0; i < 3 + u.bd.shells; i++) launch(b, u, tgt.x + (b.rng() - 0.5) * 70, tgt.y + (b.rng() - 0.5) * 70, u.dmg * 0.9, 46 * u.bd.aoe, 'explosive', 'grenade'); used = true; }
      break;
    case 'psi':
      /* Psychic Barrier when squadmates are hurt, Mind Blast on a crowd, otherwise Dominate the strongest hostile in reach */
      list = []; k = 0; var worst = false;
      for (i = 0; i < b.units.length; i++) { o = b.units[i]; if (o.alive && o.kind === 'trooper' && dist(u, o) <= 140) { list.push(o); if (o.hp < o.max * 0.6) k++; if (o.hp < o.max * 0.35) worst = true; } }
      if (k >= 2 || worst) {
        for (i = 0; i < list.length; i++) list[i].wardT = Math.max(list[i].wardT, 4 + u.bd.abDur);
        fx(b, { k: 'ring', x: u.x, y: u.y, r: 140, c: '#d38cff' }); used = true; nm = 'Psychic Barrier';
        break;
      }
      var mr = 70 * u.bd.abRad;
      if (inR && countNear(b, tgt, 1, mr) >= 3) {
        for (i = 0; i < b.units.length; i++) {
          o = b.units[i];
          if (!o.alive || o.side !== 1 || o.hidden || dist(tgt, o) - o.r > mr) continue;
          hit(b, u, o, 28 * u.ds * u.bd.abDmg, 'energy');
          if (o.alive && !o.boss && o.kind !== 'struct') o.stun = Math.max(o.stun, 1.6);
        }
        fx(b, { k: 'ring', x: tgt.x, y: tgt.y, r: mr, c: '#d38cff' }); used = true; nm = 'Mind Blast';
        break;
      }
      o = null;
      for (i = 0; i < b.units.length; i++) {
        q = b.units[i];
        if (q.alive && q.side === 1 && q.kind === 'enemy' && !q.boss && !q.hidden && !q.idle && q.ai !== 'bomber' && !(q.psiT > 0) && q.max >= 90 && dist(u, q) - q.r <= R && (!o || q.max > o.max)) o = q;
      }
      if (o) { o.psiT = 6 + u.bd.abDur; o.tauntT = 0; fx(b, { k: 'ring', x: o.x, y: o.y, r: o.r + 16, c: '#d38cff' }); used = true; nm = 'Dominate'; }
      break;
    case 'drone':
      if (tgt && dist(u, tgt) - tgt.r <= R * 1.3) { for (i = 0; i <= (u.bd.drones || 0); i++) makeDrone(b, u, i); used = true; }
      break;
    case 'jump':
      /* a crowd, or a gunner standing back, inside jump range and not already at arm's length */
      if (quiet) break;
      o = null; k = 0;
      for (i = 0; i < b.units.length; i++) {
        q = b.units[i];
        if (!q.alive || q.side !== 1 || q.hidden || q.idle || q.kind === 'struct' || q.psiT > 0) continue;
        var dq = dist(u, q);
        if (dq < 70 || dq > 260) continue;
        var nq = countNear(b, q, 1, 60) + (q.range > 200 ? 2 : 0);
        if (nq > k) { k = nq; o = q; }
      }
      if (o && k >= 3) {
        var ja = Math.atan2(u.y - o.y, u.x - o.x), lx = clamp(o.x + Math.cos(ja) * (o.r + 14), 14, b.W - 14), ly = clamp(o.y + Math.sin(ja) * (o.r + 14), 14, b.H - 14), lr = 70 * u.bd.abRad;
        fx(b, { k: 'tracer', x1: u.x, y1: u.y, x2: lx, y2: ly, c: '#ff8fb0', w: 2, m: 1 });
        u.x = lx; u.y = ly; u.a = Math.atan2(o.y - ly, o.x - lx);
        fx(b, { k: 'boom', x: lx, y: ly, r: lr, c: 'explosive' });
        for (i = 0; i < b.units.length; i++) {
          q = b.units[i];
          if (!q.alive || q.side !== 1 || q.hidden || dist(u, q) - q.r > lr) continue;
          hit(b, u, q, 30 * u.ds * u.bd.abDmg, 'explosive');
          if (q.alive && !q.boss && q.kind !== 'struct') q.stun = Math.max(q.stun, 1.2 + u.bd.abDur * 0.25);
        }
        used = true;
      }
      break;
    case 'rockets':
      list = [];
      for (i = 0; i < b.units.length; i++) { o = b.units[i]; if (o.alive && o.side === 1 && !o.hidden && !(quiet && o.idle) && dist(u, o) - o.r <= R * 1.2) list.push(o); }
      if (list.length) {
        for (i = 0; i < 4 + u.bd.shells; i++) { o = list[Math.floor(b.rng() * list.length)]; launch(b, u, o.x, o.y, 40 * u.ds, 34, 'explosive', 'rocket'); }
        used = true;
      }
      break;
  }
  if (used) { nm = nm || u.c.ab.name; b.stats.abil[nm] = (b.stats.abil[nm] || 0) + 1; u.ab = u.abMax; fx(b, { k: 'text', x: u.x, y: u.y - 16, s: nm, c: u.c.color }); }
  else u.ab = 0.3;
}

function turretStep(b, u, dt) {
  if (u.key === 'weather') { weatherMast(b, u, dt); return; }
  if (u.follow) {      /* a drone keeps station beside its Rigger, or hangs where it is once the Rigger is down; with nothing to shoot it fetches drops */
    var fo = u.follow, ang = b.t * 1.6 + (u.slot || 0) * 3.1416;
    if (!droneFetch(b, u, dt) && fo.alive) { u.x += (fo.x + Math.cos(ang) * 26 - u.x) * Math.min(1, dt * 4); u.y += (fo.y + Math.sin(ang) * 26 - u.y) * Math.min(1, dt * 4); }
  }
  var R = effRange(b, u);
  var tgt = u.tgt;
  if (!tgt || !tgt.alive || tgt.hidden || dist(u, tgt) - tgt.r > R) { tgt = nearest(b, u, 1, R, notStruct) || nearest(b, u, 1, R); u.tgt = tgt; }
  if (tgt) { if (u.key === 'arc') arcFire(b, u, tgt); else fire(b, u, tgt); }
}

/* the arc turret: one bolt that jumps on through hostiles close together, weaker at each jump, stunning each one */
function arcFire(b, u, tgt) {
  if (u.cd > 0) return;
  var t = D.TURRETS.arc, rate = u.rate * b.pmods.rate * (u.linkT > b.t ? D.AUGMENTS.mechlink.rate : 1);
  u.cd = 1 / rate; u.a = Math.atan2(tgt.y - u.y, tgt.x - u.x);
  var from = u, cur = tgt, seen = {}, n = 0, dmg = u.dmg;
  while (cur && n <= u.jumps) {
    fx(b, { k: 'tracer', x1: from.x, y1: from.y, x2: cur.x, y2: cur.y, c: '#9fe8ff', w: 2.2, m: 1 });
    seen[cur.id] = 1; n++;
    if (!cur.boss && cur.kind !== 'struct') cur.stun = Math.max(cur.stun, u.stunT);
    hit(b, u, cur, dmg, 'energy');
    from = cur; dmg *= t.chain;
    cur = nearest(b, from, 1, t.hop, function (e) { return !seen[e.id] && !e.idle; });
  }
}

/* the Weather Machine: it clears the sky by standing; Storm caller throws lightning at the hostiles around it */
function weatherMast(b, u, dt) {
  if (!u.storm) return;
  u.stT -= dt;
  if (u.stT > 0) return;
  var t = D.TURRETS.weather, list = [], i, o;
  u.stT = t.storm;
  for (i = 0; i < b.units.length; i++) { o = b.units[i]; if (o.alive && o.side === 1 && !o.hidden && !o.idle && dist(u, o) <= t.stormR) list.push(o); }
  if (!list.length) return;
  o = list[Math.floor(b.rng() * list.length)];
  strike(b, { k: 'zap', x: o.x, y: o.y, rad: 36, dmg: u.bolt, delay: 0.6, side: 0, ff: 0, dur: 0, call: 'weather' });
}

/* a drone with nothing to shoot flies out for a drop near its Rigger, carries it back and hands it over */
function droneFetch(b, u, dt) {
  var fo = u.follow, it, i, best, bd, d, to;
  if (!u.carry && !u.fetch) {
    if (!b.items.length || !fo.alive || (u.fetchT || 0) > b.t) return false;
    u.fetchT = b.t + 0.5;
    if (nearest(b, u, 1, effRange(b, u), awakeFoe)) return false;      /* a target comes first */
    best = null; bd = T.droneReach;
    for (i = 0; i < b.items.length; i++) {
      it = b.items[i];
      if (it.drone) continue;
      if (it.k === 'medkit' && (fo.meds || 0) >= T.medCarry) continue;
      d = hyp(fo.x - it.x, fo.y - it.y);
      if (d >= bd || nearest(b, it, 1, T.fetchSafe, awakeFoe)) continue;
      bd = d; best = it;
    }
    if (!best) return false;
    best.drone = u.id; u.fetch = best;
  }
  if (u.fetch) {
    it = u.fetch;
    if (b.items.indexOf(it) < 0) { u.fetch = null; return false; }      /* a trooper took it, or it faded */
    if (droneFly(b, u, it, 10, dt)) return true;
    b.items.splice(b.items.indexOf(it), 1); u.fetch = null; u.carry = it;
    fx(b, { k: 'ring', x: it.x, y: it.y, r: 18, c: D.ITEMS[it.k].color });
  }
  to = fo.alive ? fo : nearest(b, u, 0, 1e9, isTrooper);
  if (!to) { dropCarry(b, u); return false; }
  if (droneFly(b, u, to, 22, dt)) return true;
  it = u.carry; u.carry = null;
  b.stats.droneFetch = (b.stats.droneFetch || 0) + 1;
  takeItem(b, to, it);
  return false;
}
function droneFly(b, u, p, near, dt) {
  var dx = p.x - u.x, dy = p.y - u.y, d = hyp(dx, dy);
  if (d <= near) return false;
  var st = Math.min(d, T.droneSpd * dt);
  u.x += dx / d * st; u.y += dy / d * st; u.a = Math.atan2(dy, dx);
  return true;
}
/* a drone that fades or is shot down lets its drop fall where it is, and frees one it was flying out to */
function dropCarry(b, u) {
  if (u.fetch) { u.fetch.drone = 0; u.fetch = null; }
  var it = u.carry; u.carry = null;
  if (!it) return;
  it.x = u.x; it.y = u.y; it.drone = 0; b.items.push(it);
}

/* ------------------------------------------------------------------ enemies */
function structStep(b, u, dt) {
  var c = u.camp >= 0 ? b.camps[u.camp] : null;
  if (c && !c.awake) return;
  var sp = u.d.spawn;
  if (sp && b.landed) {
    u.spT -= dt;
    if (u.spT <= 0) {
      u.spT = sp.every;
      var n = 0;
      for (var i = 0; i < b.units.length; i++) if (b.units[i].alive && b.units[i].from === u.id) n++;
      if (n < sp.cap + (u.spCap || 0)) {
        var a = b.rng() * 6.283;
        var e = makeEnemy(b, sp.unit, u.x + Math.cos(a) * (u.r + 10), u.y + Math.sin(a) * (u.r + 10), u.camp);
        e.from = u.id; e.idle = false; e.cost = e.cost * 0.4;
        fx(b, { k: 'emerge', x: e.x, y: e.y });
      }
    }
  }
  if (u.range > 0) {
    var tgt = nearest(b, u, 0, effRange(b, u));
    if (tgt) fire(b, u, tgt);
  }
}

function pickTrooper(b, u, R) {
  var list = [];
  for (var i = 0; i < b.units.length; i++) { var o = b.units[i]; if (o.alive && o.side === 0 && !(o.cloakT > b.t) && (R === undefined || dist(u, o) - o.r <= R)) list.push(o); }
  return list.length ? list[Math.floor(b.rng() * list.length)] : null;
}

function enemyAI(b, u, dt) {
  u.moving = false;
  if (u.idle) {
    u.wT = (u.wT || 0) - dt;
    if (u.wT <= 0) { u.wT = 2 + b.rng() * 3; var wa = b.rng() * 6.283, wr = b.rng() * 36; u.wx = u.hx + Math.cos(wa) * wr; u.wy = u.hy + Math.sin(wa) * wr; }
    if (u.spd > 0 && u.wx !== undefined && hyp(u.wx - u.x, u.wy - u.y) > 4) moveTo(b, u, u.wx, u.wy, dt, 0.3);
    return;
  }
  if (u.hidden) {
    u.hT -= dt;
    if (u.hT <= 0) { u.hidden = false; u.x = u.dx; u.y = u.dy; u.cd = 0.5; fx(b, { k: 'burst', x: u.x, y: u.y }); }
    return;
  }
  if (u.psiT > 0) {      /* dominated by a Psychic: it turns on the nearest of its own side */
    u.psiT -= dt;
    var foe = nearest(b, u, 1, 1e9, function (q) { return q !== u && q.kind !== 'struct' && !(q.psiT > 0); }) || nearest(b, u, 1, 1e9, function (q) { return q !== u; });
    if (foe) {
      if (dist(u, foe) - foe.r > Math.max(24, effRange(b, u) * 0.9)) moveTo(b, u, foe.x, foe.y, dt, 1);
      else if (u.cd <= 0) {      /* straight onto the target: its own shells would burst on the squad's side */
        u.cd = 1 / Math.max(0.25, u.rate); u.a = Math.atan2(foe.y - u.y, foe.x - u.x);
        fx(b, { k: 'tracer', x1: u.x, y1: u.y, x2: foe.x, y2: foe.y, c: '#d38cff', w: 1.6, m: 1 });
        hit(b, u, foe, u.dmg * T.psiDmg, D.DMG[u.dtype] ? u.dtype : 'kinetic');
      }
    }
    return;
  }
  var tgt = (u.tauntT > 0 && u.tauntBy && u.tauntBy.alive) ? u.tauntBy : nearest(b, u, 0, 1e9);
  if (!tgt) return;
  var R = effRange(b, u), d = dist(u, tgt) - tgt.r, v, i;
  switch (u.ai) {
    case 'bomber':
      moveTo(b, u, tgt.x, tgt.y, dt, 1);
      if (d < u.r + 5) { u.exploded = true; kill(b, u, null); }
      return;
    case 'burrow':
      u.bt -= dt;
      if (u.bt <= 0 && d > 110) {
        v = pickTrooper(b, u);
        if (v) {
          u.hidden = true; u.hT = 1.2; u.bt = 9;
          u.dx = clamp(v.x + (b.rng() - 0.5) * 40, 14, b.W - 14); u.dy = clamp(v.y + (b.rng() - 0.5) * 40, 14, b.H - 14);
          fx(b, { k: 'dig', x: u.x, y: u.y }); fx(b, { k: 'digwarn', x: u.dx, y: u.dy });
          return;
        }
      }
      break;
    case 'blink':
      u.bt -= dt;
      if (u.bt <= 0 && d > 90) {
        v = pickTrooper(b, u);
        if (v) {
          fx(b, { k: 'blink', x: u.x, y: u.y });
          u.x = clamp(v.x + (b.rng() - 0.5) * 50, 14, b.W - 14); u.y = clamp(v.y + (b.rng() - 0.5) * 50, 14, b.H - 14);
          fx(b, { k: 'blink', x: u.x, y: u.y });
          u.bt = 7; u.cd = 0.6; tgt = v; d = dist(u, tgt) - tgt.r;
        }
      }
      break;
    case 'sniper':
      u.snT = (u.snT || 0) - dt;
      if (!u.sn || !u.sn.alive || u.snT <= 0) { u.sn = pickTrooper(b, u, R); u.snT = 4; }
      if (u.sn && !(u.tauntT > 0)) { tgt = u.sn; d = dist(u, tgt) - tgt.r; }
      break;
    case 'artillery':
      if (d > R) { if (u.spd > 0) moveTo(b, u, tgt.x, tgt.y, dt, 1); return; }
      if (u.cd <= 0) {
        u.cd = 1 / (u.rate * b.emods.rate);
        v = pickTrooper(b, u, R) || tgt;
        u.a = Math.atan2(v.y - u.y, v.x - u.x);
        strike(b, { k: 'shell', x: v.x + (b.rng() - 0.5) * 36, y: v.y + (b.rng() - 0.5) * 36, rad: u.aoe, dmg: u.dmg, dtype: u.dtype, delay: 1.5, side: 1, ff: 0, src: u, dur: 0 });
        fx(b, { k: 'muzzle', x: u.x, y: u.y, a: u.a });
      }
      return;
    case 'catalyst':      /* it hangs back and changes the hostiles around it; it shoots what comes close */
      if (d < R * 0.7 && u.spd > 0) { moveTo(b, u, u.x + (u.x - tgt.x), u.y + (u.y - tgt.y), dt, 0.8); if (d <= R) fire(b, u, tgt); return; }
      break;
    case 'healer':
      var best = null, br = 0.95;
      for (i = 0; i < b.units.length; i++) {
        v = b.units[i];
        if (!v.alive || v.side !== 1 || v.kind !== 'enemy' || v === u || v.hidden) continue;
        if (dist(u, v) > 480) continue;
        var ratio = v.hp / v.max;
        if (ratio < br) { br = ratio; best = v; }
      }
      if (best) {
        var dd = dist(u, best);
        if (dd > 110) moveTo(b, u, best.x, best.y, dt, 1);
        if (dd < 150) { best.hp = Math.min(best.max, best.hp + u.d.heal * dt); u.healTgt = best; }
      } else if (d > 300) moveTo(b, u, tgt.x, tgt.y, dt, 1);
      else if (d < 180) moveTo(b, u, u.x + (u.x - tgt.x), u.y + (u.y - tgt.y), dt, 0.7);
      return;
    case 'boss':
      for (i = 0; i < u.sp.length; i++) {
        u.sp[i].t -= dt;
        if (u.sp[i].t <= 0) { u.sp[i].t = u.sp[i].s.cd; special(b, u, u.sp[i].s, tgt); }
      }
      break;
  }
  if (u.d.aura) {
    for (i = 0; i < b.units.length; i++) {
      v = b.units[i];
      if (v.alive && v.side === 1 && v !== u && v.shieldMax > 0 && v.shield < v.shieldMax && dist(u, v) <= u.d.aura) v.shield = Math.min(v.shieldMax, v.shield + 14 * dt);
    }
  }
  if (d > R * 0.92 && u.spd > 0) moveTo(b, u, tgt.x, tgt.y, dt, 1);
  if (d <= R) fire(b, u, tgt);
}

function special(b, u, s, tgt) {
  var i, v, a, rng = b.rng;
  switch (s.k) {
    case 'spawn':
      var n = 0;
      for (i = 0; i < b.units.length; i++) if (b.units[i].alive && b.units[i].from === u.id) n++;
      for (i = 0; i < s.n && n + i < 9; i++) {
        a = rng() * 6.283;
        var e = makeEnemy(b, s.unit, clamp(u.x + Math.cos(a) * (u.r + 12), 14, b.W - 14), clamp(u.y + Math.sin(a) * (u.r + 12), 14, b.H - 14), -1);
        e.from = u.id; e.idle = false; e.cost = e.cost * 0.4;
        fx(b, { k: 'emerge', x: e.x, y: e.y });
      }
      break;
    case 'volley':
      for (i = 0; i < s.n; i++) { v = pickTrooper(b, u) || tgt; launch(b, u, v.x + (rng() - 0.5) * 30, v.y + (rng() - 0.5) * 30, s.dmg * u.dmg / u.d.dmg, s.rad, s.dtype, s.dtype === 'acid' ? 'acid' : 'rocket'); }
      break;
    case 'mortar':
      for (i = 0; i < s.n; i++) {
        a = rng() * 6.283; var rr = rng() * 90;
        strike(b, { k: 'shell', x: b.cx + Math.cos(a) * rr, y: b.cy + Math.sin(a) * rr, rad: s.rad, dmg: s.dmg * u.dmg / u.d.dmg, dtype: s.dtype, delay: 1.5 + i * 0.25, side: 1, ff: 0, src: u, dur: 0 });
      }
      break;
    case 'nova':
      strike(b, { k: 'nova', x: u.x, y: u.y, rad: s.rad, dmg: s.dmg * u.dmg / u.d.dmg, dtype: s.dtype, delay: 1.3, side: 1, ff: 0, src: u, dur: 0 });
      u.stun = Math.max(u.stun, 1.3);
      break;
    case 'blink':
      v = pickTrooper(b, u);
      if (v) {
        fx(b, { k: 'blink', x: u.x, y: u.y });
        a = rng() * 6.283;
        u.x = clamp(v.x + Math.cos(a) * 130, 40, b.W - 40); u.y = clamp(v.y + Math.sin(a) * 130, 40, b.H - 40);
        fx(b, { k: 'blink', x: u.x, y: u.y });
      }
      break;
  }
}

/* ------------------------------------------------------------------ end states */
function finish(b, r) { b.phase = r; b.result = r; b.endT = b.t; fx(b, { k: 'end', r: r }); }

function check(b, dt) {
  if (!b.landed) return;
  var e = 0, keys = 0, boss = false, us = b.units, i;
  for (i = 0; i < us.length; i++) {
    var u = us[i];
    if (!u.alive || u.side !== 1) continue;
    e++; if (u.keyT) keys++; if (u.boss) boss = true;
  }
  b.enemies = e; b.keysLeft = keys; b.bossAlive = boss;
  if (b.stage) return;      /* a preview: nothing is won or lost, and no clock runs */
  var won = false;
  if (b.grown > 0) won = e === 0;      /* after a push: every hostile on the field, old ground and new */
  else if (b.type === 'clear') won = e === 0;
  else if (b.type === 'boss') {
    /* the boss is dead with hostiles left: ask whether to take the win or clear the field */
    if (!boss && !b.bossDown) { b.bossDown = true; if (e > 0 && b.askClear) b.ask = 'boss'; }
    won = b.bossDown && !b.ask && (!b.clearing || e === 0);
    if (won) b.fieldClear = !!b.clearing && e === 0;
  }
  else if (b.type === 'demolish') won = keys === 0;
  else if (b.type === 'hold') won = b.holdT >= T.holdTime;
  if (won) {
    if (b.grown > b.groundClear) groundTaken(b);
    /* the zone is won: new ground may open beyond it (a marked structure zone can still have hostiles about) */
    if (b.askGrow && Sim.canGrow(b) && (e === 0 || b.type === 'demolish')) { b.secured = true; b.ask = 'grow'; return; }
    return finish(b, 'won');
  }
  /* once the boss is dead, or new ground has opened, the zone is won whatever happens next */
  var held = b.secured || (b.type === 'boss' && b.bossDown);
  if (b.extractT >= 0) {
    b.extractT -= dt;
    if (b.extractT <= 0 && b.alive0 > 0) { b.lifted = true; return finish(b, held || b.type === 'endless' ? 'won' : 'extracted'); }      /* the renderer shows them lifted */
  }
  var pending = false;
  for (i = 0; i < b.pods.length; i++) { var p = b.pods[i]; if (p.out < p.load.length) pending = true; }
  if (b.alive0 === 0 && !pending) {
    if (b.wipeT < 0) {
      if (!['reinforce', 'shuttle', 'teleport'].some(function (q) { return b.supports.indexOf(q) >= 0; }) || !b.reserves.length || b.extractT >= 0) return finish(b, held ? 'won' : 'lost');
      b.wipeT = T.wipeGrace;
    } else { b.wipeT -= dt; if (b.wipeT <= 0) return finish(b, held ? 'won' : 'lost'); }
  } else b.wipeT = -1;
  if (b.t > b.timeout && b.type !== 'endless') finish(b, held ? 'won' : 'lost');
}

/* the answer to a boss zone's question (true clears the field for more), or to new ground (true pushes into it); false takes the win now */
Sim.answer = function (b, clear) {
  if (b.ask === 'grow') { b.ask = null; if (clear && Sim.canGrow(b)) grow(b); else finish(b, 'won'); return; }
  if (b.ask !== 'boss') return;
  b.ask = null; b.clearing = !!clear;
  if (clear) fx(b, { k: 'text', x: b.cx, y: b.cy - 34, s: 'CLEAR THE FIELD', c: '#ffd24a' });
};

/* per trooper results for the debrief */
Sim.report = function (b) {
  return b.deployed.map(function (u) {
    return { id: u.tr.id, kills: u.kills, kb: u.kb || {}, bossKills: u.bossKills || 0, evac: !!u.evac, dealt: Math.round(u.dealt), healed: Math.round(u.healed), revived: u.revived || 0, downed: !!u.downed, flvl: u.flvl || 0, found: u.found || [],
      meds: u.downed ? 0 : u.meds || 0, svc: u.svc || 0, svcAdd: Math.round(u.svcAdd || 0) };
  });
};
/* the player's word: use one of this trooper's medipacks now. Sim.medWhy says why not, or '' */
Sim.medWhy = function (b, u) {
  if (typeof u === 'number') u = Sim.unitOf(b, u);
  if (!u) return 'Not on the field';
  if (!u.alive || u.downed) return 'A trooper who is down cannot use one';
  if (!(u.meds > 0)) return 'No medipack to use';
  if (b.phase !== 'fight') return 'Not now';
  for (var i = 0; i < b.units.length; i++) { var o = b.units[i]; if (o.alive && o.kind === 'trooper' && o.hp < o.max - 0.5 && (o === u || dist(o, u) <= T.medReach)) return ''; }
  return 'Nobody close by is hurt';
};
Sim.useMed = function (b, u) {
  if (typeof u === 'number') u = Sim.unitOf(b, u);
  return !Sim.medWhy(b, u) && useMed(b, u);
};

/* what happened, in a form the campaign can keep and reason about after a failed drop */
Sim.summary = function (b) {
  var st = b.stats, units = b.fac.units, top = Object.keys(st.took).filter(function (k) { return units[k]; })
    .sort(function (x, y) { return st.took[y] - st.took[x] || (x < y ? -1 : 1); }).slice(0, 3)
    .map(function (k) { return { key: k, name: units[k].name, ai: units[k].ai, share: st.tookAll > 0 ? st.took[k] / st.tookAll : 0 }; });
  var boss = null;
  for (var i = 0; i < b.units.length; i++) if (b.units[i].alive && b.units[i].boss) boss = b.units[i];
  return {
    result: b.result, t: Math.round(b.t), kills: b.kills, left: b.enemies, lost: b.lost, sent: b.deployed.length,
    cpEnd: Math.round(b.cp * 10) / 10, calls: st.calls, ff: st.tookAll > 0 ? st.ff / st.tookAll : 0, top: top,
    lzCamps: st.lzCamps, bossHp: boss ? boss.hp / boss.max : -1, keysLeft: b.keysLeft || 0, holdT: Math.round(b.holdT || 0),
    timeout: b.result === 'lost' && b.t > b.timeout, weather: b.weather, grown: b.grown, ground: b.groundClear, rolls: b.rolls.slice(), megas: b.megaUp, megaKills: b.megaKills, powers: st.powers, orders: st.orders,
    squad: b.deployed.map(function (u) { return u.tr.id; }), waves: b.survived || 0
  };
};

/* ------------------------------------------------------------------ automatic fire control */
Sim.suggestLZ = function (b) {
  var best = null, bs = -1e9, x, y, i;
  for (x = 100; x <= b.W - 100; x += 60) for (y = 100; y <= b.H - 100; y += 60) {
    var d1 = 1e9, d2 = 1e9;
    for (i = 0; i < b.camps.length; i++) { var d = hyp(b.camps[i].x - x, b.camps[i].y - y); if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d; }
    var sc = b.type === 'endless' ? -hyp(x - b.W / 2, y - b.H / 2) : b.type === 'hold' ? d1 : -Math.abs(d1 - 290) + 0.35 * Math.min(d2, 700);
    if (b.lzs.length) {
      var wx0 = b.wind ? b.wind.x : 0, wy0 = b.wind ? b.wind.y : 0;
      sc = Math.min(d1, 320) * 0.5 - Math.abs(hyp(b.lzs[0].x + wx0 - x, b.lzs[0].y + wy0 - y) - 210);
      for (var li = 0; li < b.lzs.length; li++) if (hyp(b.lzs[li].x + wx0 - x, b.lzs[li].y + wy0 - y) < 150) sc -= 600;
    }
    for (i = 0; i < b.vents.length; i++) if (hyp(b.vents[i].x - x, b.vents[i].y - y) < 90) sc -= 200;
    for (i = 0; i < b.haz.length; i++) if (hyp(b.haz[i].x - x, b.haz[i].y - y) < (b.haz[i].r || 70) + 30) sc -= 200;
    for (i = 0; i < b.zones.length; i++) if (hyp(b.zones[i].x - x, b.zones[i].y - y) < b.zones[i].r + 30) sc -= 200;
    if (sc > bs) { bs = sc; best = { x: x, y: y }; }
  }
  if (b.wind && best) { best.x -= b.wind.x; best.y -= b.wind.y; }
  return best || { x: b.W / 2, y: b.H / 2 };
};

function clusterValue(b, x, y, rad, ffOn) {
  var v = 0, us = b.units;
  for (var i = 0; i < us.length; i++) {
    var o = us[i];
    if (!o.alive || o.hidden) continue;
    var dd = hyp(o.x - x, o.y - y) - o.r;
    if (dd > rad + (o.side === 0 ? 30 : 0)) continue;
    if (o.side === 1) v += o.kind === 'struct' ? 5 : (o.boss ? 12 : (o.d.cost || 1));
    else if (ffOn && o.kind === 'trooper') v -= 9;
  }
  return v;
}

/* where the ship would put a call-in right now, or null. eager is for a priority call-in: it goes at smaller chances */
function supportAim(b, id, c, eager) {
  var s = D.SUPPORT[id], us = b.units, i, o, best, bv, v;
  if (id === 'reinforce') {
    if (!(eager || b.lost > 0 || b.cp >= 8)) return null;
    o = nearest(b, { x: b.cx, y: b.cy }, 1, 200, function (e) { return !e.idle && !e.boss && e.max < 260; });
    if (o && nearest(b, o, 1, 150, function (e) { return e.boss; })) o = null;
    var px = o ? (o.x + b.cx) / 2 : b.cx + 20, py = o ? (o.y + b.cy) / 2 : b.cy;
    if (b.wind) { px -= b.wind.x; py -= b.wind.y; }
    return { x: px, y: py, a: 0 };
  }
  if (id === 'shuttle' || id === 'teleport') {
    /* the squad's middle or a downed trooper: the spot that reaches the most downed, near the squad and clear of hostiles */
    var dn = b.downed.filter(function (q) { return q.downed && !q.evac; }), reach = s.rad, home = { x: b.cx, y: b.cy }, want = b.reserves.length && (eager || b.lost > 0 || b.cp >= 8);
    if (!dn.length && !want) return null;
    best = null; bv = -1e9;
    [home].concat(dn).forEach(function (q) {
      var got = dn.filter(function (r) { return dist(q, r) <= reach; }).length, far = dist(q, home);
      if (!got && !want) return;
      var sv = got * 3 - countNear(b, q, 1, 140) * (id === 'shuttle' ? 0.6 : 0.3) - far / 250 + (want && far < 120 ? 1 : 0);
      if (sv > bv) { bv = sv; best = q; }
    });
    return best ? { x: best.x, y: best.y, a: 0 } : null;
  }
  if (id === 'supply') return c.mx > 0 && c.hp / c.mx < (eager ? 0.8 : 0.55) ? { x: b.cx - (b.wind ? b.wind.x : 0), y: b.cy - (b.wind ? b.wind.y : 0), a: 0 } : null;
  if (id === 'weather') {      /* bad weather, or a Storm caller with a fight on: set it down in the middle of the squad */
    var storm = (b.cup.weather || 0) >= D.CUP.evo[0];
    if (b.weather === 'clear' && !(storm && c.awake >= (eager ? 1 : 4))) return null;
    return { x: b.cx - (b.wind ? b.wind.x : 0), y: b.cy - (b.wind ? b.wind.y : 0), a: 0 };
  }
  if (id === 'sentry' || s.turret || s.ally) {
    if (!(c.awake >= (eager ? 1 : 4) && b.goal)) return null;
    var gx = b.cx + (b.goal.x - b.cx) * 0.25, gy = b.cy + (b.goal.y - b.cy) * 0.25;
    return { x: gx - (b.wind ? b.wind.x : 0), y: gy - (b.wind ? b.wind.y : 0), a: 0 };
  }
  var rad = s.line ? 70 : s.rad, need = { lance: 6, barrage: 10, ion: 6, strafe: 3.5, napalm: 5, gunship: 8, spectre: 12 }[id] || 5;
  best = null; bv = eager ? Math.max(1.5, need * T.prioNeed) : need;
  for (i = 0; i < us.length; i++) {
    o = us[i];
    if (!o.alive || o.side !== 1 || o.hidden) continue;
    if (o.idle && (c.awake > 0 || (id !== 'lance' && id !== 'barrage'))) continue;
    if (id === 'ion' && !(o.shield > 0 || b.fac.machine)) continue;
    v = clusterValue(b, o.x, o.y, rad, id !== 'gunship' && id !== 'spectre' && id !== 'ion');
    if (o.idle) v *= 0.8;
    if (v > bv) { bv = v; best = o; }
  }
  return best ? { x: best.x, y: best.y, a: Math.atan2(best.y - b.cy, best.x - b.cx) + 1.5708 } : null;
}
/* off recharge and usable, and only short of command points */
function waitsForCp(b, id) {
  var s = D.SUPPORT[id];
  return !((b.cd[id] || 0) > 0) && b.cp < Sim.cpCost(b, id) && b.extractT < 0 && !(s.cat === 'air' && b.wx.grounded) && !(id === 'reinforce' && !b.reserves.length) &&
    !((id === 'shuttle' || id === 'teleport') && !b.reserves.length && !downedLeft(b));
}

/* The ship's fire control. Priority call-ins (b.prio, in the order they were marked) go first, the moment they are ready,
   at smaller chances than usual, and the ship keeps enough command points for the first of them that is off its recharge.
   onlyFirst: fire control is the player's, so the ship calls the priority ones and nothing else. */
Sim.autoSupport = function (b, skill, onlyFirst) {
  if (b.phase !== 'fight' || !b.landed) return;
  if (skill !== undefined && b.rng() > skill) return;
  if (b.alive0 === 0 && b.wipeT < 0) return;          /* the squad is still climbing out of the pod */
  var us = b.units, i, j, id, o, p, keep = 0, first = b.prio || [];
  var c = { hp: 0, mx: 0, awake: 0 };
  for (i = 0; i < us.length; i++) { o = us[i]; if (!o.alive) continue; if (o.kind === 'trooper') { c.hp += o.hp; c.mx += o.max; } else if (o.side === 1 && !o.idle) c.awake++; }
  for (j = 0; j < first.length; j++) {
    id = first[j];
    if (b.supports.indexOf(id) < 0) continue;
    if (Sim.canCall(b, id)) { if (!keep && waitsForCp(b, id)) keep = Sim.cpCost(b, id); continue; }
    p = supportAim(b, id, c, true);
    if (p) { Sim.call(b, id, p.x, p.y, p.a); return; }
    if (!keep) keep = Sim.cpCost(b, id);
  }
  if (onlyFirst) return;
  for (j = 0; j < b.supports.length; j++) {
    id = b.supports[j];
    if (first.indexOf(id) >= 0 || Sim.canCall(b, id) || b.cp - Sim.cpCost(b, id) < keep) continue;
    p = supportAim(b, id, c, false);
    if (p) { Sim.call(b, id, p.x, p.y, p.a); return; }
  }
};
/* mark a call-in as a priority, last in line, or take it off; returns its place in line (1 is first) or 0 */
Sim.setPrio = function (b, id) {
  if (b.supports.indexOf(id) < 0) return 0;
  var at = b.prio.indexOf(id);
  if (at >= 0) { b.prio.splice(at, 1); return 0; }
  b.prio.push(id);
  return b.prio.length;
};

Sim.autoplay = function (spec, opts) {
  opts = opts || {};
  var b = Sim.create(spec);
  b.headless = true;
  var lz, lzGuard = 0;
  while (b.phase === 'deploy' && lzGuard++ < 10) { lz = Sim.suggestLZ(b); Sim.deploy(b, lz.x, lz.y); }
  var dt = 1 / 20, thinkT = 0, guard = 0, cap = spec.type === 'endless' ? 3600 : 700, want = opts.waves === undefined ? T.endlessMin : opts.waves;
  while (b.phase === 'fight' && guard++ < 20 * cap) {
    if (b.ask) Sim.answer(b, b.ask === 'grow' ? b.grown < (opts.grow === true ? D.GROW.length : opts.grow || 0) : !!opts.clearField);      /* opts.grow: true, or how many strips to push into */
    if (b.type === 'endless' && b.survived >= want && b.extractT < 0) Sim.extract(b);
    Sim.step(b, dt);
    thinkT -= dt;
    if (thinkT <= 0 && !opts.noSupport) { thinkT = 0.5; Sim.autoSupport(b, opts.skill, opts.onlyFirst); }
  }
  return b;
};

})(typeof window !== 'undefined' ? window : globalThis);
